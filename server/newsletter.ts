import crypto from 'crypto';
import { db } from './db.ts';
import { sendTransactionalEmail } from './email.ts';
import { resolveStaticBaseUrl } from './seo.ts';
import {
  OFFICIAL_SENDER_EMAIL,
  buildNewsletterCampaignEmail,
  buildNewsletterConfirmationEmail,
  detectEmailTransportStatus,
  isValidEmailAddress,
  normalizeSubscriberEmail,
  resolveSafePublicOrigin,
  runCampaignDispatch,
  type CampaignDispatchStore
} from './newsletterLogic.ts';

function generateUnsubscribeToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function getCanonicalSiteOrigin(): string {
  return resolveSafePublicOrigin(resolveStaticBaseUrl());
}

function createSqliteCampaignStore(): CampaignDispatchStore {
  return {
    hasCampaign(contentKey: string): boolean {
      const existing = db.prepare('SELECT id FROM newsletter_campaigns WHERE content_key = ? LIMIT 1').get(contentKey);
      return Boolean(existing);
    },
    createCampaign(input): number | null {
      const info = db
        .prepare(
          `INSERT OR IGNORE INTO newsletter_campaigns (
            content_key, content_type, title_ar, summary_ar, image_url,
            target_path, target_url, total_subscribers, status, triggered_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sending', ?)`
        )
        .run(
          input.contentKey,
          input.contentType,
          input.titleAr,
          input.summaryAr,
          input.imageUrl,
          input.targetPath,
          input.targetUrl,
          input.totalSubscribers,
          input.triggeredBy
        );
      if (Number(info.changes) === 0) return null;
      return Number(info.lastInsertRowid);
    },
    getDeliveryStatus(contentKey: string, email: string): string | null {
      const row = db
        .prepare('SELECT status FROM newsletter_deliveries WHERE content_key = ? AND subscriber_email = ? LIMIT 1')
        .get(contentKey, email) as { status?: string } | undefined;
      return row?.status || null;
    },
    upsertDelivery(input): void {
      db.prepare(
        `INSERT INTO newsletter_deliveries (
           campaign_id, subscriber_id, subscriber_email, content_key, subject,
           status, provider, provider_message_id, error_message, attempts, sent_at, updated_at
         ) VALUES (
           ?, ?, ?, ?, ?,
           ?, ?, ?, ?, 1,
           CASE WHEN ? = 'sent' THEN datetime('now') ELSE '' END,
           datetime('now')
         )
         ON CONFLICT(content_key, subscriber_email) DO UPDATE SET
           subject = excluded.subject,
           status = excluded.status,
           provider = excluded.provider,
           provider_message_id = excluded.provider_message_id,
           error_message = excluded.error_message,
           attempts = newsletter_deliveries.attempts + 1,
           sent_at = CASE WHEN excluded.status = 'sent' THEN datetime('now') ELSE newsletter_deliveries.sent_at END,
           updated_at = datetime('now')`
      ).run(
        input.campaignId,
        input.subscriberId,
        input.subscriberEmail,
        input.contentKey,
        input.subject,
        input.status,
        input.provider,
        input.providerMessageId,
        input.errorMessage,
        input.status
      );
    },
    finalizeCampaign(campaignId, summary): void {
      db.prepare(
        `UPDATE newsletter_campaigns
         SET total_subscribers = ?,
             sent_count = ?,
             failed_count = ?,
             skipped_count = ?,
             status = ?,
             transport_provider = ?,
             error_summary = ?,
             completed_at = datetime('now')
         WHERE id = ?`
      ).run(
        summary.totalSubscribers,
        summary.sentCount,
        summary.failedCount,
        summary.skippedCount,
        summary.status,
        summary.transportProvider,
        summary.errorSummary,
        campaignId
      );
    }
  };
}

export async function subscribeToNewsletter(params: {
  email: string;
  fullName?: string;
  consentGiven: boolean;
  consentSource?: string;
}): Promise<{
  ok: boolean;
  statusCode: number;
  duplicate?: boolean;
  reactivated?: boolean;
  confirmationSent?: boolean;
  deliveryStatus?: string;
  message?: string;
  error?: string;
  subscriber?: any;
}> {
  if (!params.consentGiven) {
    return {
      ok: false,
      statusCode: 400,
      error: 'يرجى تأكيد الموافقة على استلام النشرة البريدية من مبادرة جيل رقمي آمن.'
    };
  }

  const email = normalizeSubscriberEmail(params.email);
  if (!isValidEmailAddress(email)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'يرجى إدخال عنوان بريد إلكتروني صحيح.'
    };
  }

  const fullName = String(params.fullName || '').trim().slice(0, 120);
  const consentSource = String(params.consentSource || 'homepage_newsletter').trim().slice(0, 60) || 'homepage_newsletter';

  const existing = db
    .prepare('SELECT * FROM newsletter_subscribers WHERE email = ? LIMIT 1')
    .get(email) as any | undefined;

  if (existing && existing.status === 'active') {
    return {
      ok: false,
      statusCode: 409,
      duplicate: true,
      error: 'هذا البريد الإلكتروني مشترك بالفعل في النشرة البريدية.'
    };
  }

  let token = generateUnsubscribeToken();
  let reactivated = false;

  if (existing) {
    reactivated = true;
    db.prepare(
      `UPDATE newsletter_subscribers
       SET status = 'active',
           full_name = CASE WHEN ? != '' THEN ? ELSE full_name END,
           consent_given = 1,
           consent_source = ?,
           unsubscribe_token = ?,
           unsubscribed_at = '',
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(fullName, fullName, consentSource, token, existing.id);
  } else {
    db.prepare(
      `INSERT INTO newsletter_subscribers (
         email, full_name, status, consent_given, consent_source, unsubscribe_token
       ) VALUES (?, ?, 'active', 1, ?, ?)`
    ).run(email, fullName, consentSource, token);
  }

  const subscriber = db
    .prepare('SELECT id, email, full_name, status, consent_source, subscribed_at FROM newsletter_subscribers WHERE email = ?')
    .get(email);

  const siteOrigin = getCanonicalSiteOrigin();
  const confirmationDoc = buildNewsletterConfirmationEmail({
    recipientEmail: email,
    fullName: fullName || existing?.full_name || '',
    siteOrigin,
    unsubscribeToken: token
  });

  const emailRes = await sendTransactionalEmail({
    to: email,
    subject: confirmationDoc.subject,
    html: confirmationDoc.html,
    text: confirmationDoc.text,
    category: 'newsletter_confirmation',
    relatedRef: `subscriber:${email}`,
    replyTo: OFFICIAL_SENDER_EMAIL,
    headers: {
      'List-Unsubscribe': `<${confirmationDoc.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    }
  });

  const baseSuccessMsg = reactivated
    ? 'تمت إعادة تفعيل اشتراكك في النشرة البريدية بنجاح.'
    : 'تم تسجيل اشتراكك في النشرة البريدية بنجاح.';

  const deliveryNote = emailRes.sent
    ? `تم إرسال رسالة تأكيد الاشتراك إلى بريدك الإلكتروني من ${OFFICIAL_SENDER_EMAIL}.`
    : `تم حفظ اشتراكك في قاعدة البيانات، وستبدأ باستلام الإشعارات الرسمية فور تفعيل إعدادات خادم الإرسال البريدي (${OFFICIAL_SENDER_EMAIL}).`;

  return {
    ok: true,
    statusCode: reactivated ? 200 : 201,
    reactivated,
    confirmationSent: emailRes.sent,
    deliveryStatus: emailRes.deliveryStatus,
    message: `${baseSuccessMsg} ${deliveryNote}`,
    subscriber
  };
}

export function getSubscriberByUnsubscribeToken(token: string) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;
  return db
    .prepare('SELECT id, email, full_name, status, subscribed_at, unsubscribed_at FROM newsletter_subscribers WHERE unsubscribe_token = ? LIMIT 1')
    .get(cleanToken) as any | undefined;
}

export function unsubscribeSubscriberByToken(token: string): {
  ok: boolean;
  statusCode: number;
  message?: string;
  error?: string;
  email?: string;
} {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, statusCode: 400, error: 'رمز إلغاء الاشتراك غير صالح أو مفقود.' };
  }
  const existing = db
    .prepare('SELECT id, email, status FROM newsletter_subscribers WHERE unsubscribe_token = ? LIMIT 1')
    .get(cleanToken) as { id: number; email: string; status: string } | undefined;

  if (!existing) {
    return { ok: false, statusCode: 404, error: 'رابط إلغاء الاشتراك غير صالح أو لم يعد نشطًا.' };
  }

  if (existing.status !== 'unsubscribed') {
    db.prepare(
      `UPDATE newsletter_subscribers
       SET status = 'unsubscribed',
           unsubscribed_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(existing.id);
  }

  return {
    ok: true,
    statusCode: 200,
    email: existing.email,
    message: 'تم إلغاء اشتراكك من النشرة البريدية لمبادرة جيل رقمي آمن بنجاح. يمكنك إعادة الاشتراك في أي وقت.'
  };
}

export function resubscribeSubscriberByToken(token: string): {
  ok: boolean;
  statusCode: number;
  message?: string;
  error?: string;
  email?: string;
} {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, statusCode: 400, error: 'الرمز مطلوب لإعادة الاشتراك.' };
  }
  const existing = db
    .prepare('SELECT id, email FROM newsletter_subscribers WHERE unsubscribe_token = ? LIMIT 1')
    .get(cleanToken) as { id: number; email: string } | undefined;

  if (!existing) {
    return { ok: false, statusCode: 404, error: 'السجل غير موجود.' };
  }

  db.prepare(
    `UPDATE newsletter_subscribers
     SET status = 'active',
         consent_given = 1,
         unsubscribed_at = '',
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(existing.id);

  return {
    ok: true,
    statusCode: 200,
    email: existing.email,
    message: 'تمت إعادة تفعيل اشتراكك في النشرة البريدية بنجاح.'
  };
}

export async function triggerAutoNewsletterOnFirstPublish(params: {
  contentKey: string;
  contentType: string;
  badgeAr?: string;
  titleAr: string;
  summaryAr?: string;
  imageUrl?: string;
  targetUrl: string;
  isPublished: boolean;
  triggeredBy?: string;
}) {
  if (!params.isPublished || !params.titleAr?.trim()) {
    return { triggered: false, reason: 'not_published', sentCount: 0, failedCount: 0, skippedCount: 0 };
  }

  const activeRows = db
    .prepare(
      `SELECT id, email, full_name, unsubscribe_token
       FROM newsletter_subscribers
       WHERE status = 'active' AND consent_given = 1
       ORDER BY id ASC`
    )
    .all() as { id: number; email: string; full_name: string; unsubscribe_token: string }[];

  const store = createSqliteCampaignStore();
  const siteOrigin = getCanonicalSiteOrigin();

  return runCampaignDispatch({
    store,
    recipients: activeRows.map((r) => ({
      id: r.id,
      email: r.email,
      fullName: r.full_name || '',
      unsubscribeToken: r.unsubscribe_token
    })),
    contentKey: params.contentKey,
    contentType: params.contentType,
    badgeAr: params.badgeAr,
    titleAr: params.titleAr,
    summaryAr: params.summaryAr,
    imageUrl: params.imageUrl,
    targetPathOrUrl: params.targetUrl,
    siteOrigin,
    triggeredBy: params.triggeredBy || 'auto_publish',
    sendEmail: async (payload) => {
      const res = await sendTransactionalEmail({
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        category: 'newsletter_auto',
        relatedRef: params.contentKey,
        replyTo: OFFICIAL_SENDER_EMAIL,
        headers: {
          'List-Unsubscribe': `<${payload.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
        }
      });
      return {
        sent: res.sent,
        provider: res.provider,
        messageId: res.messageId,
        errorMessage: res.errorMessage
      };
    }
  });
}

function recalculateCampaignCounts(campaignId: number) {
  const counts = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent_count,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count
       FROM newsletter_deliveries
       WHERE campaign_id = ?`
    )
    .get(campaignId) as { total: number; sent_count: number; failed_count: number };

  const sentCount = Number(counts?.sent_count || 0);
  const failedCount = Number(counts?.failed_count || 0);
  const transportStatus = detectEmailTransportStatus();
  const nextStatus =
    failedCount === 0 && sentCount > 0
      ? 'sent'
      : sentCount > 0
        ? 'partial'
        : !transportStatus.configured
          ? 'unconfigured'
          : 'failed';

  db.prepare(
    `UPDATE newsletter_campaigns
     SET sent_count = ?,
         failed_count = ?,
         status = ?,
         completed_at = datetime('now')
     WHERE id = ?`
  ).run(sentCount, failedCount, nextStatus, campaignId);
}

export async function retryFailedNewsletterDeliveries(opts?: {
  campaignId?: number;
  deliveryId?: number;
}): Promise<{
  attemptedCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  transportConfigured: boolean;
  message: string;
}> {
  const transportStatus = detectEmailTransportStatus();
  const conditions = ["d.status = 'failed'"];
  const params: any[] = [];
  if (opts?.campaignId) {
    conditions.push('d.campaign_id = ?');
    params.push(Number(opts.campaignId));
  }
  if (opts?.deliveryId) {
    conditions.push('d.id = ?');
    params.push(Number(opts.deliveryId));
  }

  const rows = db
    .prepare(
      `SELECT d.*,
              c.content_type, c.title_ar, c.summary_ar, c.image_url, c.target_path,
              s.id as sub_id, s.full_name as sub_name, s.status as sub_status, s.unsubscribe_token as sub_token
       FROM newsletter_deliveries d
       JOIN newsletter_campaigns c ON c.id = d.campaign_id
       LEFT JOIN newsletter_subscribers s ON s.email = d.subscriber_email
       WHERE ${conditions.join(' AND ')}
       ORDER BY d.id ASC
       LIMIT 300`
    )
    .all(...params) as any[];

  if (rows.length === 0) {
    return {
      attemptedCount: 0,
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      transportConfigured: transportStatus.configured,
      message: 'لا توجد رسائل فاشلة تحتاج إلى إعادة محاولة حاليًا.'
    };
  }

  const siteOrigin = getCanonicalSiteOrigin();
  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const touchedCampaignIds = new Set<number>();

  for (const row of rows) {
    touchedCampaignIds.add(Number(row.campaign_id));

    // Only retry if subscriber is still active
    if (row.sub_status && row.sub_status !== 'active') {
      skippedCount++;
      continue;
    }

    const emailDoc = buildNewsletterCampaignEmail({
      contentType: row.content_type,
      titleAr: row.title_ar,
      summaryAr: row.summary_ar,
      imageUrl: row.image_url,
      targetPathOrUrl: row.target_path || '/',
      siteOrigin,
      unsubscribeToken: row.sub_token || 'invalid',
      subscriberName: row.sub_name || ''
    });

    const outcome = await sendTransactionalEmail({
      to: row.subscriber_email,
      subject: emailDoc.subject,
      html: emailDoc.html,
      text: emailDoc.text,
      category: 'newsletter_retry',
      relatedRef: row.content_key,
      replyTo: OFFICIAL_SENDER_EMAIL,
      headers: row.sub_token
        ? {
            'List-Unsubscribe': `<${emailDoc.unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
          }
        : undefined
    });

    if (outcome.sent) {
      sentCount++;
      db.prepare(
        `UPDATE newsletter_deliveries
         SET status = 'sent',
             provider = ?,
             provider_message_id = ?,
             error_message = '',
             attempts = attempts + 1,
             sent_at = datetime('now'),
             updated_at = datetime('now')
         WHERE id = ? AND status != 'sent'`
      ).run(outcome.provider, outcome.messageId || '', row.id);
    } else {
      failedCount++;
      db.prepare(
        `UPDATE newsletter_deliveries
         SET status = 'failed',
             provider = ?,
             error_message = ?,
             attempts = attempts + 1,
             updated_at = datetime('now')
         WHERE id = ? AND status != 'sent'`
      ).run(outcome.provider, outcome.errorMessage || 'فشلت إعادة الإرسال', row.id);
    }
  }

  for (const cid of touchedCampaignIds) {
    recalculateCampaignCounts(cid);
  }

  return {
    attemptedCount: rows.length,
    sentCount,
    failedCount,
    skippedCount,
    transportConfigured: transportStatus.configured,
    message:
      sentCount > 0 && failedCount === 0
        ? `تمت إعادة إرسال جميع الرسائل الفاشلة (${sentCount}) بنجاح ✓`
        : sentCount > 0
          ? `نجحت إعادة إرسال ${sentCount} رسالة، وتعذر إرسال ${failedCount} رسالة.`
          : transportStatus.configured
            ? `تعذرت إعادة إرسال ${failedCount} رسالة — راجع تفاصيل الخطأ في السجل.`
            : 'إعدادات الإرسال البريدي (SMTP / Gmail API / مزود الإرسال) غير مهيأة بعد على الخادم؛ يرجى إضافتها ثم إعادة المحاولة.'
  };
}

export function getAdminNewsletterOverview() {
  const counts = db
    .prepare(
      `SELECT
         COUNT(*) as totalSubscribers,
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as activeSubscribers,
         SUM(CASE WHEN status = 'disabled' THEN 1 ELSE 0 END) as disabledSubscribers,
         SUM(CASE WHEN status = 'unsubscribed' THEN 1 ELSE 0 END) as unsubscribedCount
       FROM newsletter_subscribers`
    )
    .get() as any;

  const deliveryStats = db
    .prepare(
      `SELECT
         COUNT(*) as totalDeliveries,
         SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as totalSent,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as totalFailed
       FROM newsletter_deliveries`
    )
    .get() as any;

  const campaignStats = db.prepare('SELECT COUNT(*) as totalCampaigns FROM newsletter_campaigns').get() as any;

  const subscribers = db
    .prepare(
      `SELECT id, email, full_name, status, consent_source, subscribed_at, unsubscribed_at, updated_at
       FROM newsletter_subscribers
       ORDER BY id DESC
       LIMIT 300`
    )
    .all();

  const campaigns = db
    .prepare(
      `SELECT id, content_key, content_type, title_ar, target_path, target_url,
              total_subscribers, sent_count, failed_count, skipped_count,
              status, transport_provider, error_summary, triggered_by, created_at, completed_at
       FROM newsletter_campaigns
       ORDER BY id DESC
       LIMIT 100`
    )
    .all();

  const deliveries = db
    .prepare(
      `SELECT d.id, d.campaign_id, d.subscriber_email, d.content_key, d.subject,
              d.status, d.provider, d.error_message, d.attempts, d.sent_at, d.created_at,
              c.title_ar as campaign_title, c.content_type
       FROM newsletter_deliveries d
       LEFT JOIN newsletter_campaigns c ON c.id = d.campaign_id
       ORDER BY d.id DESC
       LIMIT 200`
    )
    .all();

  return {
    stats: {
      totalSubscribers: Number(counts?.totalSubscribers || 0),
      activeSubscribers: Number(counts?.activeSubscribers || 0),
      disabledSubscribers: Number(counts?.disabledSubscribers || 0),
      unsubscribedCount: Number(counts?.unsubscribedCount || 0),
      totalCampaigns: Number(campaignStats?.totalCampaigns || 0),
      totalDeliveries: Number(deliveryStats?.totalDeliveries || 0),
      totalSent: Number(deliveryStats?.totalSent || 0),
      totalFailed: Number(deliveryStats?.totalFailed || 0)
    },
    emailConfig: detectEmailTransportStatus(),
    subscribers,
    campaigns,
    deliveries
  };
}
