import crypto from 'crypto';
import { db } from './db.ts';
import { getGmailSmtpStatusSnapshot, hasGmailAppPassword, sendTransactionalEmail } from './email.ts';
import {
  fetchBrevoCampaignReport,
  getBrevoStatusSnapshot,
  hasBrevoApiKey,
  removeSubscriberFromBrevo,
  resolveBrevoSenderIdentity,
  sendBrevoTransactionalEmail,
  syncBrevoListsWithDb,
  syncSubscriberToBrevo,
  createBrevoCampaign,
  resolveBrevoListIdsForSlugs
} from './brevo.ts';
import {
  fetchResendEmailDeliveryStatus,
  getResendStatusSnapshot,
  hasResendApiKey,
  resolveResendSenderIdentity,
  sendResendTransactionalEmail
} from './resend.ts';
import { resolveStaticBaseUrl } from './seo.ts';
import {
  OFFICIAL_SENDER_EMAIL,
  OFFICIAL_SENDER_NAME,
  buildManualNewsletterEmail,
  buildNewsletterCampaignEmail,
  buildNewsletterConfirmationEmail,
  detectEmailTransportStatus,
  isValidEmailAddress,
  normalizeSubscriberEmail,
  parseListSlugsJson,
  resolveSafePublicOrigin,
  runCampaignDispatch,
  sanitizeCampaignHtml,
  type CampaignDispatchStore
} from './newsletterLogic.ts';

function generateUnsubscribeToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function getCanonicalSiteOrigin(): string {
  return resolveSafePublicOrigin(resolveStaticBaseUrl());
}

function getPrimaryLogoPath(): string {
  try {
    const row = db
      .prepare("SELECT value FROM settings WHERE key IN ('main_logo_url', 'logo_url') AND value != '' LIMIT 1")
      .get() as { value?: string } | undefined;
    return row?.value || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
  } catch {
    return '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
  }
}

export type NewsletterProviderMode = 'auto' | 'gmail_smtp' | 'resend' | 'brevo';

export interface NewsletterSettings {
  provider: NewsletterProviderMode;
  autoPublishEnabled: boolean;
  autoNewsEnabled: boolean;
  autoEventsEnabled: boolean;
  autoListSlug: string;
  senderName: string;
  senderEmail: string;
}

export function resolveActiveNewsletterProvider(preferred?: string): 'gmail_smtp' | 'resend' | 'brevo' | 'smtp' {
  const mode = String(preferred || '').trim().toLowerCase();
  if (mode === 'gmail_smtp') return 'gmail_smtp';
  if (mode === 'brevo') return 'brevo';
  if (mode === 'resend') return 'resend';
  if (hasGmailAppPassword()) return 'gmail_smtp';
  if (hasResendApiKey()) return 'resend';
  if (hasBrevoApiKey()) return 'brevo';
  return 'smtp';
}

export function getNewsletterSettings(): NewsletterSettings {
  const sender = resolveBrevoSenderIdentity();
  try {
    const rows = db
      .prepare(
        `SELECT key, value FROM settings WHERE key IN (
          'newsletter_provider',
          'newsletter_auto_publish_enabled',
          'newsletter_auto_news_enabled',
          'newsletter_auto_events_enabled',
          'newsletter_auto_list_slug',
          'newsletter_sender_name',
          'newsletter_sender_email'
        )`
      )
      .all() as { key: string; value: string }[];
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const rawProvider = String(map.get('newsletter_provider') || 'auto').trim().toLowerCase();
    const provider: NewsletterProviderMode =
      rawProvider === 'gmail_smtp' || rawProvider === 'resend' || rawProvider === 'brevo'
        ? rawProvider
        : 'auto';
    return {
      provider,
      autoPublishEnabled: (map.get('newsletter_auto_publish_enabled') ?? '1') === '1',
      autoNewsEnabled: (map.get('newsletter_auto_news_enabled') ?? '1') === '1',
      autoEventsEnabled: (map.get('newsletter_auto_events_enabled') ?? '1') === '1',
      autoListSlug: String(map.get('newsletter_auto_list_slug') || 'gds-newsletter').trim() || 'gds-newsletter',
      senderName: String(map.get('newsletter_sender_name') || sender.name).trim() || OFFICIAL_SENDER_NAME,
      senderEmail: String(map.get('newsletter_sender_email') || sender.email).trim() || OFFICIAL_SENDER_EMAIL
    };
  } catch {
    return {
      provider: 'auto',
      autoPublishEnabled: true,
      autoNewsEnabled: true,
      autoEventsEnabled: true,
      autoListSlug: 'gds-newsletter',
      senderName: sender.name,
      senderEmail: sender.email
    };
  }
}

export function updateNewsletterSettings(patch: Partial<NewsletterSettings>): NewsletterSettings {
  const upsert = db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  if (
    patch.provider === 'auto' ||
    patch.provider === 'gmail_smtp' ||
    patch.provider === 'resend' ||
    patch.provider === 'brevo'
  ) {
    upsert.run('newsletter_provider', patch.provider);
  }
  if (typeof patch.autoPublishEnabled === 'boolean') {
    upsert.run('newsletter_auto_publish_enabled', patch.autoPublishEnabled ? '1' : '0');
  }
  if (typeof patch.autoNewsEnabled === 'boolean') {
    upsert.run('newsletter_auto_news_enabled', patch.autoNewsEnabled ? '1' : '0');
  }
  if (typeof patch.autoEventsEnabled === 'boolean') {
    upsert.run('newsletter_auto_events_enabled', patch.autoEventsEnabled ? '1' : '0');
  }
  if (typeof patch.autoListSlug === 'string' && patch.autoListSlug.trim()) {
    const cleanSlug = patch.autoListSlug.trim().toLowerCase();
    const exists = db.prepare('SELECT slug FROM newsletter_lists WHERE slug = ? AND is_active = 1').get(cleanSlug);
    if (exists) {
      upsert.run('newsletter_auto_list_slug', cleanSlug);
    }
  }
  if (typeof patch.senderName === 'string' && patch.senderName.trim()) {
    upsert.run('newsletter_sender_name', patch.senderName.trim().slice(0, 120));
  }
  if (typeof patch.senderEmail === 'string' && isValidEmailAddress(patch.senderEmail)) {
    upsert.run('newsletter_sender_email', normalizeSubscriberEmail(patch.senderEmail));
  }
  return getNewsletterSettings();
}

export function getPublicNewsletterLists() {
  return db
    .prepare(
      `SELECT slug, name_ar, name_en, description_ar, is_system
       FROM newsletter_lists
       WHERE is_active = 1 AND is_public = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all();
}

export function getAdminNewsletterLists() {
  const lists = db
    .prepare(
      `SELECT id, slug, name_ar, name_en, description_ar, brevo_list_id, brevo_folder_id,
              is_system, is_public, is_active, sort_order, created_at, updated_at
       FROM newsletter_lists
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as any[];

  const activeSubscribers = db
    .prepare("SELECT list_ids_json FROM newsletter_subscribers WHERE status = 'active'")
    .all() as { list_ids_json: string }[];

  const countMap = new Map<string, number>();
  for (const sub of activeSubscribers) {
    const slugs = parseListSlugsJson(sub.list_ids_json);
    for (const s of slugs) {
      countMap.set(s, (countMap.get(s) || 0) + 1);
    }
  }

  return lists.map((l) => ({
    ...l,
    subscriber_count: countMap.get(l.slug) || 0
  }));
}

function validateActiveListSlugs(requestedSlugs?: unknown): string[] {
  const activeLists = db
    .prepare('SELECT slug FROM newsletter_lists WHERE is_active = 1')
    .all() as { slug: string }[];
  const validSet = new Set(activeLists.map((l) => l.slug));
  const parsed = parseListSlugsJson(requestedSlugs, ['gds-newsletter']).filter((s) => validSet.has(s));
  if (parsed.length > 0) return parsed;
  return validSet.has('gds-newsletter') ? ['gds-newsletter'] : Array.from(validSet).slice(0, 1);
}

export async function createNewsletterList(params: {
  nameAr: string;
  nameEn?: string;
  descriptionAr?: string;
  slug?: string;
  isPublic?: boolean;
}) {
  const nameAr = String(params.nameAr || '').trim().slice(0, 120);
  if (!nameAr) {
    return { ok: false, statusCode: 400, error: 'اسم القائمة البريدية بالعربية مطلوب.' };
  }
  const rawSlug = String(params.slug || params.nameEn || `list-${Date.now()}`)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slug = rawSlug && rawSlug.length >= 2 ? rawSlug.slice(0, 50) : `list-${Date.now()}`;

  const dup = db.prepare('SELECT id FROM newsletter_lists WHERE slug = ? LIMIT 1').get(slug);
  if (dup) {
    return { ok: false, statusCode: 409, error: 'معرّف القائمة (Slug) مستخدم بالفعل.' };
  }

  const maxSort = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM newsletter_lists').get() as { m: number };
  const info = db
    .prepare(
      `INSERT INTO newsletter_lists (slug, name_ar, name_en, description_ar, is_system, is_public, is_active, sort_order)
       VALUES (?, ?, ?, ?, 0, ?, 1, ?)`
    )
    .run(
      slug,
      nameAr,
      String(params.nameEn || nameAr).trim().slice(0, 120),
      String(params.descriptionAr || '').trim().slice(0, 300),
      params.isPublic === false ? 0 : 1,
      Number(maxSort?.m || 0) + 1
    );

  if (hasBrevoApiKey()) {
    await syncBrevoListsWithDb().catch(() => {});
  }

  const created = db.prepare('SELECT * FROM newsletter_lists WHERE id = ?').get(info.lastInsertRowid);
  return { ok: true, statusCode: 201, list: created };
}

export function updateNewsletterList(
  id: number,
  params: {
    nameAr?: string;
    nameEn?: string;
    descriptionAr?: string;
    isPublic?: boolean;
    isActive?: boolean;
  }
) {
  const existing = db.prepare('SELECT * FROM newsletter_lists WHERE id = ? LIMIT 1').get(id) as any;
  if (!existing) {
    return { ok: false, statusCode: 404, error: 'القائمة غير موجودة.' };
  }
  db.prepare(
    `UPDATE newsletter_lists
     SET name_ar = ?,
         name_en = ?,
         description_ar = ?,
         is_public = ?,
         is_active = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    typeof params.nameAr === 'string' && params.nameAr.trim() ? params.nameAr.trim().slice(0, 120) : existing.name_ar,
    typeof params.nameEn === 'string' ? params.nameEn.trim().slice(0, 120) : existing.name_en,
    typeof params.descriptionAr === 'string' ? params.descriptionAr.trim().slice(0, 300) : existing.description_ar,
    typeof params.isPublic === 'boolean' ? (params.isPublic ? 1 : 0) : existing.is_public,
    existing.is_system === 1 ? 1 : typeof params.isActive === 'boolean' ? (params.isActive ? 1 : 0) : existing.is_active,
    id
  );
  return { ok: true, statusCode: 200, list: db.prepare('SELECT * FROM newsletter_lists WHERE id = ?').get(id) };
}

export function deleteNewsletterList(id: number) {
  const existing = db.prepare('SELECT * FROM newsletter_lists WHERE id = ? LIMIT 1').get(id) as any;
  if (!existing) {
    return { ok: false, statusCode: 404, error: 'القائمة غير موجودة.' };
  }
  if (Number(existing.is_system) === 1) {
    return { ok: false, statusCode: 400, error: 'لا يمكن حذف القوائم الأساسية للنظام.' };
  }
  db.prepare('DELETE FROM newsletter_lists WHERE id = ?').run(id);
  return { ok: true, statusCode: 200 };
}

export async function dispatchNewsletterEmail(params: {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
  category: string;
  relatedRef: string;
  unsubscribeUrl?: string;
  scheduledAt?: string;
  idempotencyKey?: string;
  forceProvider?: 'gmail_smtp' | 'resend' | 'brevo' | 'smtp';
}): Promise<{ sent: boolean; scheduled?: boolean; deliveryStatus: string; provider: string; messageId?: string; errorMessage?: string }> {
  const settings = getNewsletterSettings();
  const activeProvider = params.forceProvider || resolveActiveNewsletterProvider(settings.provider);

  const listHeaders = params.unsubscribeUrl
    ? {
        'List-Unsubscribe': `<${params.unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      }
    : undefined;

  if (activeProvider === 'resend') {
    const res = await sendResendTransactionalEmail({
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
      replyTo: settings.senderEmail || OFFICIAL_SENDER_EMAIL,
      headers: listHeaders,
      category: params.category,
      relatedRef: params.relatedRef,
      scheduledAt: params.scheduledAt,
      idempotencyKey: params.idempotencyKey
    });
    const statusLabel = res.sent ? (res.scheduled ? 'scheduled' : 'sent') : 'failed';
    try {
      db.prepare(
        `INSERT INTO email_logs (recipient_email, subject, body_preview, category, related_ref, delivery_status, error_message)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        params.to,
        params.subject,
        params.text.slice(0, 600),
        params.category,
        params.relatedRef,
        statusLabel,
        res.errorMessage || ''
      );
    } catch {
      // ignore log insert issue
    }
    return {
      sent: res.sent,
      scheduled: res.scheduled,
      deliveryStatus: statusLabel,
      provider: 'resend',
      messageId: res.messageId,
      errorMessage: res.errorMessage
    };
  }

  if (activeProvider === 'brevo') {
    const res = await sendBrevoTransactionalEmail({
      to: params.to,
      toName: params.toName,
      subject: params.subject,
      htmlContent: params.html,
      textContent: params.text,
      replyTo: settings.senderEmail || resolveBrevoSenderIdentity().email,
      tags: params.category ? [params.category] : undefined
    });
    try {
      db.prepare(
        `INSERT INTO email_logs (recipient_email, subject, body_preview, category, related_ref, delivery_status, error_message)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        params.to,
        params.subject,
        params.text.slice(0, 600),
        params.category,
        params.relatedRef,
        res.sent ? 'sent' : 'failed',
        res.errorMessage || ''
      );
    } catch {
      // ignore log insert issue
    }
    return {
      sent: res.sent,
      deliveryStatus: res.sent ? 'sent' : 'failed',
      provider: 'brevo',
      messageId: res.messageId,
      errorMessage: res.errorMessage
    };
  }

  return sendTransactionalEmail({
    to: params.to,
    subject: params.subject,
    html: params.html,
    text: params.text,
    category: params.category,
    relatedRef: params.relatedRef,
    replyTo: settings.senderEmail || OFFICIAL_SENDER_EMAIL,
    headers: listHeaders,
    forceProvider: activeProvider === 'gmail_smtp' ? 'gmail_smtp' : undefined
  });
}

function createSqliteCampaignStore(extra?: {
  campaignMode?: 'auto' | 'manual';
  subject?: string;
  previewText?: string;
  htmlContent?: string;
  listSlugs?: string[];
  senderEmail?: string;
  senderName?: string;
}): CampaignDispatchStore {
  return {
    hasCampaign(contentKey: string): boolean {
      const existing = db.prepare('SELECT id FROM newsletter_campaigns WHERE content_key = ? LIMIT 1').get(contentKey);
      return Boolean(existing);
    },
    createCampaign(input): number | null {
      const sender = resolveBrevoSenderIdentity();
      const info = db
        .prepare(
          `INSERT OR IGNORE INTO newsletter_campaigns (
            content_key, content_type, campaign_mode, title_ar, subject, preview_text, html_content,
            summary_ar, image_url, target_path, target_url, list_ids_json,
            sender_email, sender_name, total_subscribers, status, triggered_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sending', ?)`
        )
        .run(
          input.contentKey,
          input.contentType,
          extra?.campaignMode || 'auto',
          input.titleAr,
          extra?.subject || input.titleAr,
          extra?.previewText || '',
          extra?.htmlContent || '',
          input.summaryAr,
          input.imageUrl,
          input.targetPath,
          input.targetUrl,
          JSON.stringify(extra?.listSlugs || ['gds-newsletter']),
          extra?.senderEmail || sender.email,
          extra?.senderName || sender.name,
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
  listSlugs?: unknown;
}): Promise<{
  ok: boolean;
  statusCode: number;
  duplicate?: boolean;
  reactivated?: boolean;
  confirmationSent?: boolean;
  deliveryStatus?: string;
  provider?: string;
  brevoSynced?: boolean;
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
  const targetListSlugs = validateActiveListSlugs(params.listSlugs);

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

  const token = generateUnsubscribeToken();
  let reactivated = false;

  if (existing) {
    reactivated = true;
    db.prepare(
      `UPDATE newsletter_subscribers
       SET status = 'active',
           full_name = CASE WHEN ? != '' THEN ? ELSE full_name END,
           list_ids_json = ?,
           consent_given = 1,
           consent_source = ?,
           unsubscribe_token = ?,
           unsubscribed_at = '',
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(fullName, fullName, JSON.stringify(targetListSlugs), consentSource, token, existing.id);
  } else {
    db.prepare(
      `INSERT INTO newsletter_subscribers (
         email, full_name, list_ids_json, status, consent_given, consent_source, unsubscribe_token
       ) VALUES (?, ?, ?, 'active', 1, ?, ?)`
    ).run(email, fullName, JSON.stringify(targetListSlugs), consentSource, token);
  }

  const subscriber = db
    .prepare(
      'SELECT id, email, full_name, list_ids_json, status, consent_source, brevo_contact_id, subscribed_at FROM newsletter_subscribers WHERE email = ?'
    )
    .get(email) as any;

  let brevoSynced = false;
  if (hasBrevoApiKey() && subscriber) {
    const syncRes = await syncSubscriberToBrevo({
      id: subscriber.id,
      email: subscriber.email,
      fullName: subscriber.full_name,
      status: 'active',
      listSlugs: targetListSlugs
    }).catch(() => ({ synced: false }));
    brevoSynced = Boolean(syncRes.synced);
  }

  const siteOrigin = getCanonicalSiteOrigin();
  const confirmationDoc = buildNewsletterConfirmationEmail({
    recipientEmail: email,
    fullName: fullName || existing?.full_name || '',
    siteOrigin,
    unsubscribeToken: token
  });

  const emailRes = await dispatchNewsletterEmail({
    to: email,
    toName: fullName || existing?.full_name || '',
    subject: confirmationDoc.subject,
    html: confirmationDoc.html,
    text: confirmationDoc.text,
    category: 'newsletter_confirmation',
    relatedRef: `subscriber:${email}`,
    unsubscribeUrl: confirmationDoc.unsubscribeUrl
  });

  const baseSuccessMsg = reactivated
    ? 'تمت إعادة تفعيل اشتراكك في النشرة البريدية بنجاح.'
    : 'تم تسجيل اشتراكك في النشرة البريدية بنجاح.';

  const settings = getNewsletterSettings();
  const activeProv = resolveActiveNewsletterProvider(settings.provider);
  const displaySender =
    activeProv === 'gmail_smtp'
      ? OFFICIAL_SENDER_EMAIL
      : activeProv === 'resend' && hasResendApiKey()
        ? (await resolveResendSenderIdentity()).email
        : settings.senderEmail || OFFICIAL_SENDER_EMAIL;

  const deliveryNote = emailRes.sent
    ? `تم إرسال رسالة تأكيد الاشتراك إلى بريدك الإلكتروني من ${displaySender}.`
    : `تم حفظ اشتراكك في القائمة المختارة، وستبدأ باستلام الرسائل فور تفعيل مزود الإرسال (${displaySender}).`;

  return {
    ok: true,
    statusCode: reactivated ? 200 : 201,
    reactivated,
    confirmationSent: emailRes.sent,
    deliveryStatus: emailRes.deliveryStatus,
    provider: emailRes.provider,
    brevoSynced,
    message: `${baseSuccessMsg} ${deliveryNote}`,
    subscriber: {
      ...subscriber,
      list_slugs: targetListSlugs
    }
  };
}

export async function addAdminSubscriber(params: {
  email: string;
  fullName?: string;
  listSlugs?: unknown;
  status?: 'active' | 'disabled' | 'unsubscribed';
}) {
  const email = normalizeSubscriberEmail(params.email);
  if (!isValidEmailAddress(email)) {
    return { ok: false, statusCode: 400, error: 'البريد الإلكتروني غير صحيح.' };
  }
  const fullName = String(params.fullName || '').trim().slice(0, 120);
  const status = params.status === 'disabled' || params.status === 'unsubscribed' ? params.status : 'active';
  const targetLists = validateActiveListSlugs(params.listSlugs);

  const existing = db.prepare('SELECT * FROM newsletter_subscribers WHERE email = ? LIMIT 1').get(email) as any;
  if (existing) {
    const mergedLists = Array.from(new Set([...parseListSlugsJson(existing.list_ids_json), ...targetLists]));
    db.prepare(
      `UPDATE newsletter_subscribers
       SET full_name = CASE WHEN ? != '' THEN ? ELSE full_name END,
           list_ids_json = ?,
           status = ?,
           consent_given = 1,
           unsubscribed_at = CASE WHEN ? = 'active' THEN '' ELSE unsubscribed_at END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(fullName, fullName, JSON.stringify(mergedLists), status, status, existing.id);
    if (hasBrevoApiKey()) {
      await syncSubscriberToBrevo({
        id: existing.id,
        email,
        fullName: fullName || existing.full_name,
        status,
        listSlugs: mergedLists
      }).catch(() => {});
    }
    const updated = db.prepare('SELECT * FROM newsletter_subscribers WHERE id = ?').get(existing.id) as any;
    return { ok: true, statusCode: 200, updatedExisting: true, subscriber: { ...updated, list_slugs: mergedLists } };
  }

  const token = generateUnsubscribeToken();
  const info = db
    .prepare(
      `INSERT INTO newsletter_subscribers (email, full_name, list_ids_json, status, consent_given, consent_source, unsubscribe_token)
       VALUES (?, ?, ?, ?, 1, 'admin_added', ?)`
    )
    .run(email, fullName, JSON.stringify(targetLists), status, token);

  const subId = Number(info.lastInsertRowid);
  if (hasBrevoApiKey()) {
    await syncSubscriberToBrevo({
      id: subId,
      email,
      fullName,
      status,
      listSlugs: targetLists
    }).catch(() => {});
  }

  const created = db.prepare('SELECT * FROM newsletter_subscribers WHERE id = ?').get(subId) as any;
  return { ok: true, statusCode: 201, subscriber: { ...created, list_slugs: targetLists } };
}

export async function updateAdminSubscriber(
  id: number,
  params: { fullName?: string; status?: string; listSlugs?: unknown }
) {
  const existing = db.prepare('SELECT * FROM newsletter_subscribers WHERE id = ? LIMIT 1').get(id) as any;
  if (!existing) {
    return { ok: false, statusCode: 404, error: 'المشترك غير موجود.' };
  }
  const nextStatus =
    params.status === 'disabled'
      ? 'disabled'
      : params.status === 'unsubscribed'
        ? 'unsubscribed'
        : params.status === 'active'
          ? 'active'
          : existing.status;

  const nextLists =
    params.listSlugs !== undefined
      ? validateActiveListSlugs(params.listSlugs)
      : parseListSlugsJson(existing.list_ids_json);

  const nextName = typeof params.fullName === 'string' ? params.fullName.trim().slice(0, 120) : existing.full_name;

  db.prepare(
    `UPDATE newsletter_subscribers
     SET full_name = ?,
         status = ?,
         list_ids_json = ?,
         unsubscribed_at = CASE WHEN ? = 'active' THEN '' ELSE datetime('now') END,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextName, nextStatus, JSON.stringify(nextLists), nextStatus, id);

  if (hasBrevoApiKey()) {
    await syncSubscriberToBrevo({
      id,
      email: existing.email,
      fullName: nextName,
      status: nextStatus,
      listSlugs: nextLists
    }).catch(() => {});
  }

  const updated = db.prepare('SELECT * FROM newsletter_subscribers WHERE id = ?').get(id) as any;
  return { ok: true, statusCode: 200, subscriber: { ...updated, list_slugs: nextLists } };
}

export async function deleteAdminSubscriber(id: number) {
  const existing = db.prepare('SELECT email FROM newsletter_subscribers WHERE id = ? LIMIT 1').get(id) as any;
  if (!existing) {
    return { ok: false, statusCode: 404, error: 'المشترك غير موجود.' };
  }
  if (hasBrevoApiKey()) {
    await removeSubscriberFromBrevo(existing.email).catch(() => {});
  }
  db.prepare('DELETE FROM newsletter_subscribers WHERE id = ?').run(id);
  return { ok: true, statusCode: 200, email: existing.email };
}

export async function syncAllSubscribersToBrevo(): Promise<{
  ok: boolean;
  totalProcessed: number;
  syncedCount: number;
  failedCount: number;
  errorMessage?: string;
}> {
  if (!hasBrevoApiKey()) {
    return {
      ok: false,
      totalProcessed: 0,
      syncedCount: 0,
      failedCount: 0,
      errorMessage: 'مفتاح BREVO_API_KEY غير مضبوط على الخادم.'
    };
  }

  await syncBrevoListsWithDb().catch(() => {});

  const rows = db
    .prepare('SELECT id, email, full_name, status, list_ids_json FROM newsletter_subscribers ORDER BY id ASC LIMIT 500')
    .all() as any[];

  let syncedCount = 0;
  let failedCount = 0;
  let lastErr = '';

  for (const r of rows) {
    const res = await syncSubscriberToBrevo({
      id: r.id,
      email: r.email,
      fullName: r.full_name,
      status: r.status,
      listSlugs: parseListSlugsJson(r.list_ids_json)
    });
    if (res.synced) syncedCount++;
    else {
      failedCount++;
      lastErr = res.errorMessage || lastErr;
    }
  }

  return {
    ok: failedCount === 0,
    totalProcessed: rows.length,
    syncedCount,
    failedCount,
    errorMessage: lastErr || undefined
  };
}

export function getSubscriberByUnsubscribeToken(token: string) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;
  return db
    .prepare('SELECT id, email, full_name, status, subscribed_at, unsubscribed_at FROM newsletter_subscribers WHERE unsubscribe_token = ? LIMIT 1')
    .get(cleanToken) as any | undefined;
}

export async function unsubscribeSubscriberByToken(token: string): Promise<{
  ok: boolean;
  statusCode: number;
  message?: string;
  error?: string;
  email?: string;
}> {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, statusCode: 400, error: 'رمز إلغاء الاشتراك غير صالح أو مفقود.' };
  }
  const existing = db
    .prepare('SELECT id, email, full_name, list_ids_json, status FROM newsletter_subscribers WHERE unsubscribe_token = ? LIMIT 1')
    .get(cleanToken) as any | undefined;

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

  if (hasBrevoApiKey()) {
    await syncSubscriberToBrevo({
      id: existing.id,
      email: existing.email,
      fullName: existing.full_name,
      status: 'unsubscribed',
      listSlugs: parseListSlugsJson(existing.list_ids_json)
    }).catch(() => {});
  }

  return {
    ok: true,
    statusCode: 200,
    email: existing.email,
    message: 'تم إلغاء اشتراكك من النشرة البريدية لمبادرة جيل رقمي آمن بنجاح. يمكنك إعادة الاشتراك في أي وقت.'
  };
}

export async function resubscribeSubscriberByToken(token: string): Promise<{
  ok: boolean;
  statusCode: number;
  message?: string;
  error?: string;
  email?: string;
}> {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, statusCode: 400, error: 'الرمز مطلوب لإعادة الاشتراك.' };
  }
  const existing = db
    .prepare('SELECT id, email, full_name, list_ids_json FROM newsletter_subscribers WHERE unsubscribe_token = ? LIMIT 1')
    .get(cleanToken) as any | undefined;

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

  if (hasBrevoApiKey()) {
    await syncSubscriberToBrevo({
      id: existing.id,
      email: existing.email,
      fullName: existing.full_name,
      status: 'active',
      listSlugs: parseListSlugsJson(existing.list_ids_json)
    }).catch(() => {});
  }

  return {
    ok: true,
    statusCode: 200,
    email: existing.email,
    message: 'تمت إعادة تفعيل اشتراكك في النشرة البريدية بنجاح.'
  };
}

function getActiveSubscribersForLists(listSlugs: string[]) {
  const targetSet = new Set(listSlugs.length ? listSlugs : ['gds-newsletter']);
  const activeRows = db
    .prepare(
      `SELECT id, email, full_name, list_ids_json, unsubscribe_token
       FROM newsletter_subscribers
       WHERE status = 'active' AND consent_given = 1
       ORDER BY id ASC`
    )
    .all() as { id: number; email: string; full_name: string; list_ids_json: string; unsubscribe_token: string }[];

  return activeRows.filter((row) => {
    const subLists = parseListSlugsJson(row.list_ids_json);
    return subLists.some((s) => targetSet.has(s));
  });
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
  explicitEditorOptIn?: boolean;
}) {
  if (!params.isPublished || !params.titleAr?.trim()) {
    return { triggered: false, reason: 'not_published', sentCount: 0, failedCount: 0, skippedCount: 0 };
  }

  if (params.explicitEditorOptIn === false) {
    return { triggered: false, reason: 'opted_out_in_editor', sentCount: 0, failedCount: 0, skippedCount: 0 };
  }

  const settings = getNewsletterSettings();
  if (params.explicitEditorOptIn !== true) {
    if (!settings.autoPublishEnabled) {
      return { triggered: false, reason: 'auto_publish_disabled', sentCount: 0, failedCount: 0, skippedCount: 0 };
    }
    if ((params.contentType === 'news' || params.contentType === 'announcement') && !settings.autoNewsEnabled) {
      return { triggered: false, reason: 'auto_news_disabled', sentCount: 0, failedCount: 0, skippedCount: 0 };
    }
    if (params.contentType === 'event' && !settings.autoEventsEnabled) {
      return { triggered: false, reason: 'auto_events_disabled', sentCount: 0, failedCount: 0, skippedCount: 0 };
    }
  }

  const targetListSlugs = [settings.autoListSlug || 'gds-newsletter'];
  const matchingSubscribers = getActiveSubscribersForLists(targetListSlugs);
  const store = createSqliteCampaignStore({
    campaignMode: 'auto',
    listSlugs: targetListSlugs,
    senderEmail: settings.senderEmail,
    senderName: settings.senderName
  });
  const siteOrigin = getCanonicalSiteOrigin();

  return runCampaignDispatch({
    store,
    recipients: matchingSubscribers.map((r) => ({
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
      const res = await dispatchNewsletterEmail({
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        category: 'newsletter_auto',
        relatedRef: params.contentKey,
        unsubscribeUrl: payload.unsubscribeUrl,
        idempotencyKey: `${params.contentKey}:${payload.to}`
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

export function previewManualCampaignHtml(params: {
  subject: string;
  previewText?: string;
  htmlContent: string;
  bannerImageUrl?: string;
  ctaText?: string;
  ctaUrl?: string;
  includeLogo?: boolean;
}) {
  const settings = getNewsletterSettings();
  const siteOrigin = getCanonicalSiteOrigin();
  const doc = buildManualNewsletterEmail({
    subject: params.subject,
    previewText: params.previewText,
    bodyHtml: params.htmlContent,
    siteOrigin,
    unsubscribeToken: 'preview-subscriber',
    subscriberName: 'عضو المبادرة',
    logoUrl: params.includeLogo !== false ? getPrimaryLogoPath() : '',
    bannerImageUrl: params.bannerImageUrl,
    ctaText: params.ctaText,
    ctaUrl: params.ctaUrl,
    senderEmail: settings.senderEmail,
    senderName: settings.senderName
  });
  return doc;
}

export function saveManualCampaignDraft(params: {
  id?: number;
  titleAr: string;
  subject: string;
  previewText?: string;
  htmlContent: string;
  bannerImageUrl?: string;
  ctaText?: string;
  ctaUrl?: string;
  listSlugs?: unknown;
  scheduledAt?: string;
  actorEmail?: string;
}) {
  const subject = String(params.subject || params.titleAr || '').trim().slice(0, 200);
  const titleAr = String(params.titleAr || subject).trim().slice(0, 200);
  if (!subject) {
    return { ok: false, statusCode: 400, error: 'عنوان الرسالة البريدية مطلوب.' };
  }
  const safeHtml = sanitizeCampaignHtml(params.htmlContent);
  if (!safeHtml) {
    return { ok: false, statusCode: 400, error: 'محتوى النشرة البريدية مطلوب.' };
  }
  const previewText = String(params.previewText || '').trim().slice(0, 220);
  const bannerImageUrl = String(params.bannerImageUrl || '').trim();
  const ctaText = String(params.ctaText || '').trim().slice(0, 80);
  const ctaUrl = String(params.ctaUrl || '').trim().slice(0, 300);
  const listSlugs = validateActiveListSlugs(params.listSlugs);
  const scheduledAt = String(params.scheduledAt || '').trim();
  const settings = getNewsletterSettings();
  const nextStatus = scheduledAt ? 'scheduled' : 'draft';

  if (params.id) {
    const existing = db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ? LIMIT 1').get(params.id) as any;
    if (!existing) {
      return { ok: false, statusCode: 404, error: 'الحملة غير موجودة.' };
    }
    if (!['draft', 'scheduled', 'failed', 'unconfigured'].includes(existing.status)) {
      return { ok: false, statusCode: 400, error: 'لا يمكن تعديل حملة تم إرسالها بالفعل.' };
    }
    db.prepare(
      `UPDATE newsletter_campaigns
       SET title_ar = ?,
           subject = ?,
           preview_text = ?,
           html_content = ?,
           image_url = ?,
           target_path = ?,
           summary_ar = ?,
           list_ids_json = ?,
           scheduled_at = ?,
           status = ?,
           sender_email = ?,
           sender_name = ?
       WHERE id = ?`
    ).run(
      titleAr,
      subject,
      previewText,
      safeHtml,
      bannerImageUrl,
      ctaUrl || '/',
      ctaText,
      JSON.stringify(listSlugs),
      scheduledAt,
      nextStatus,
      settings.senderEmail,
      settings.senderName,
      params.id
    );
    const updated = db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ?').get(params.id);
    return { ok: true, statusCode: 200, campaign: updated };
  }

  const contentKey = `manual:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`;
  const matchingCount = getActiveSubscribersForLists(listSlugs).length;
  const info = db
    .prepare(
      `INSERT INTO newsletter_campaigns (
        content_key, content_type, campaign_mode, title_ar, subject, preview_text, html_content,
        summary_ar, image_url, target_path, target_url, list_ids_json, scheduled_at,
        sender_email, sender_name, total_subscribers, status, triggered_by
      ) VALUES (?, 'manual', 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      contentKey,
      titleAr,
      subject,
      previewText,
      safeHtml,
      ctaText,
      bannerImageUrl,
      ctaUrl || '/',
      ctaUrl || getCanonicalSiteOrigin(),
      JSON.stringify(listSlugs),
      scheduledAt,
      settings.senderEmail,
      settings.senderName,
      matchingCount,
      nextStatus,
      params.actorEmail || 'admin_manual'
    );

  const created = db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ?').get(info.lastInsertRowid);
  return { ok: true, statusCode: 201, campaign: created };
}

export async function sendManualCampaignTest(params: {
  recipientEmail: string;
  subject: string;
  previewText?: string;
  htmlContent: string;
  bannerImageUrl?: string;
  ctaText?: string;
  ctaUrl?: string;
  forceProvider?: 'gmail_smtp' | 'resend' | 'brevo';
}) {
  const email = normalizeSubscriberEmail(params.recipientEmail);
  if (!isValidEmailAddress(email)) {
    return { ok: false, statusCode: 400, error: 'يرجى إدخال بريد إلكتروني صحيح لإرسال الرسالة التجريبية.' };
  }
  const rendered = previewManualCampaignHtml({
    subject: params.subject,
    previewText: params.previewText,
    htmlContent: params.htmlContent,
    bannerImageUrl: params.bannerImageUrl,
    ctaText: params.ctaText,
    ctaUrl: params.ctaUrl
  });

  const outcome = await dispatchNewsletterEmail({
    to: email,
    subject: `[اختبار النشرة] ${rendered.subject}`,
    html: rendered.html,
    text: rendered.text,
    category: 'newsletter_campaign_test',
    relatedRef: 'manual_test',
    unsubscribeUrl: rendered.unsubscribeUrl,
    forceProvider: params.forceProvider
  });

  return {
    ok: outcome.sent,
    statusCode: outcome.sent ? 200 : 400,
    provider: outcome.provider,
    messageId: outcome.messageId,
    message: outcome.sent
      ? `تم إرسال الرسالة التجريبية بنجاح إلى ${email} عبر (${outcome.provider}) ✓`
      : outcome.errorMessage || 'تعذر إرسال الرسالة التجريبية؛ تأكد من ضبط GMAIL_APP_PASSWORD أو RESEND_API_KEY أو BREVO_API_KEY على الخادم.'
  };
}

export async function sendTestNewsPreviewEmail(params: {
  newsId?: number;
  titleAr?: string;
  summaryAr?: string;
  imageUrl?: string;
  targetPathOrUrl?: string;
  recipientEmail: string;
  forceProvider?: 'gmail_smtp' | 'resend' | 'brevo';
}) {
  const email = normalizeSubscriberEmail(params.recipientEmail);
  if (!isValidEmailAddress(email)) {
    return { ok: false, statusCode: 400, error: 'يرجى إدخال بريد إلكتروني صحيح لإرسال الخبر التجريبي.' };
  }

  let titleAr = String(params.titleAr || '').trim();
  let summaryAr = String(params.summaryAr || '').trim();
  let imageUrl = String(params.imageUrl || '').trim();
  let targetPathOrUrl = String(params.targetPathOrUrl || '').trim();

  if (!titleAr && params.newsId) {
    const row = db
      .prepare('SELECT id, slug, title_ar, excerpt_ar, content_ar, cover_image, share_image_url FROM news WHERE id = ? LIMIT 1')
      .get(Number(params.newsId)) as any | undefined;
    if (row) {
      titleAr = String(row.title_ar || '').trim();
      summaryAr = String(row.excerpt_ar || row.content_ar || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);
      imageUrl = String(row.cover_image || row.share_image_url || '').trim();
      targetPathOrUrl = row.slug ? `/news/${row.slug}` : `/news/${row.id}`;
    }
  }

  if (!titleAr) {
    const latest = db
      .prepare("SELECT id, slug, title_ar, excerpt_ar, content_ar, cover_image, share_image_url FROM news WHERE status = 'published' ORDER BY id DESC LIMIT 1")
      .get() as any | undefined;
    if (latest) {
      titleAr = String(latest.title_ar || '').trim();
      summaryAr = String(latest.excerpt_ar || latest.content_ar || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);
      imageUrl = String(latest.cover_image || latest.share_image_url || '').trim();
      targetPathOrUrl = latest.slug ? `/news/${latest.slug}` : `/news/${latest.id}`;
    }
  }

  if (!titleAr) {
    titleAr = 'خبر تجريبي: انطلاق برامج التوعية بالأمن الرقمي والذكاء الاصطناعي الآمن';
    summaryAr =
      'رسالة معاينة للتأكد من جاهزية نظام النشر البريدي التلقائي ووصول تنسيق الأخبار المصوّر بشكل سليم على الهواتف والحواسيب.';
    imageUrl = getPrimaryLogoPath();
    targetPathOrUrl = '/news-and-events';
  }

  const siteOrigin = getCanonicalSiteOrigin();
  const doc = buildNewsletterCampaignEmail({
    contentType: 'news',
    badgeAr: 'خبر تجريبي (معاينة)',
    titleAr,
    summaryAr,
    imageUrl: imageUrl || getPrimaryLogoPath(),
    targetPathOrUrl: targetPathOrUrl || '/news-and-events',
    siteOrigin,
    unsubscribeToken: 'test-news-preview',
    subscriberName: 'فريق المبادرة'
  });

  const outcome = await dispatchNewsletterEmail({
    to: email,
    subject: `[اختبار خبر] ${doc.subject}`,
    html: doc.html,
    text: doc.text,
    category: 'newsletter_test_news',
    relatedRef: `test_news:${params.newsId || 'sample'}`,
    unsubscribeUrl: doc.unsubscribeUrl,
    forceProvider: params.forceProvider
  });

  return {
    ok: outcome.sent,
    statusCode: outcome.sent ? 200 : 400,
    provider: outcome.provider,
    messageId: outcome.messageId,
    subject: doc.subject,
    message: outcome.sent
      ? `تم إرسال نموذج الخبر التجريبي بنجاح إلى ${email} عبر (${outcome.provider}) ✓`
      : outcome.errorMessage || 'تعذر إرسال الخبر التجريبي؛ تحقق من إعداد GMAIL_APP_PASSWORD أو RESEND_API_KEY على الخادم.'
  };
}

export async function dispatchManualCampaign(params: {
  campaignId: number;
  confirmed: boolean;
  scheduledAt?: string;
  actorEmail?: string;
}) {
  if (!params.confirmed) {
    return { ok: false, statusCode: 400, error: 'يتطلب إرسال الحملة تأكيدًا نهائيًا صريحًا قبل البدء.' };
  }
  const campaign = db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ? LIMIT 1').get(params.campaignId) as any;
  if (!campaign) {
    return { ok: false, statusCode: 404, error: 'الحملة غير موجودة.' };
  }
  if (campaign.status === 'sent') {
    return { ok: false, statusCode: 400, error: 'تم إرسال هذه الحملة مسبقًا بالفعل.' };
  }

  const listSlugs = parseListSlugsJson(campaign.list_ids_json);
  const recipients = getActiveSubscribersForLists(listSlugs);
  const siteOrigin = getCanonicalSiteOrigin();
  const settings = getNewsletterSettings();
  const activeProvider = resolveActiveNewsletterProvider(settings.provider);
  const scheduledAt = String(params.scheduledAt ?? campaign.scheduled_at ?? '').trim();

  // If scheduled for the future (> 90 seconds ahead), prefer Resend cloud scheduling, or Brevo scheduled campaign
  if (scheduledAt) {
    const parsedDate = new Date(scheduledAt);
    if (Number.isNaN(parsedDate.getTime())) {
      return { ok: false, statusCode: 400, error: 'صيغة موعد الجدولة غير صالحة.' };
    }
    if (parsedDate.getTime() > Date.now() + 90 * 1000) {
      if (recipients.length === 0) {
        return { ok: false, statusCode: 400, error: 'لا يوجد مشتركون نشطون في القوائم المحددة لهذه الحملة.' };
      }

      if (activeProvider === 'resend') {
        if (!hasResendApiKey()) {
          return {
            ok: false,
            statusCode: 400,
            error: 'تعذر جدولة الحملة: متغير RESEND_API_KEY غير مضبوط على الخادم.'
          };
        }
        let scheduledCount = 0;
        let failedCount = 0;
        let lastErr = '';

        for (const r of recipients) {
          const email = normalizeSubscriberEmail(r.email);
          if (!isValidEmailAddress(email)) continue;

          const doc = buildManualNewsletterEmail({
            subject: campaign.subject || campaign.title_ar,
            previewText: campaign.preview_text,
            bodyHtml: campaign.html_content,
            siteOrigin,
            unsubscribeToken: r.unsubscribe_token,
            subscriberName: r.full_name,
            logoUrl: getPrimaryLogoPath(),
            bannerImageUrl: campaign.image_url,
            ctaText: campaign.summary_ar,
            ctaUrl: campaign.target_path && campaign.target_path !== '/' ? campaign.target_path : '',
            senderEmail: settings.senderEmail,
            senderName: settings.senderName
          });

          const outcome = await dispatchNewsletterEmail({
            to: email,
            toName: r.full_name,
            subject: doc.subject,
            html: doc.html,
            text: doc.text,
            category: 'newsletter_manual_scheduled',
            relatedRef: campaign.content_key,
            unsubscribeUrl: doc.unsubscribeUrl,
            scheduledAt: parsedDate.toISOString(),
            idempotencyKey: `${campaign.content_key}:sched:${email}`
          });

          if (outcome.sent) {
            scheduledCount++;
            db.prepare(
              `INSERT INTO newsletter_deliveries (
                 campaign_id, subscriber_id, subscriber_email, content_key, subject,
                 status, provider, provider_message_id, last_webhook_event, error_message, attempts, updated_at
               ) VALUES (?, ?, ?, ?, ?, 'pending', 'resend', ?, 'scheduled', '', 1, datetime('now'))
               ON CONFLICT(content_key, subscriber_email) DO UPDATE SET
                 status = 'pending',
                 provider = 'resend',
                 provider_message_id = excluded.provider_message_id,
                 last_webhook_event = 'scheduled',
                 error_message = '',
                 attempts = newsletter_deliveries.attempts + 1,
                 updated_at = datetime('now')`
            ).run(campaign.id, r.id, email, campaign.content_key, doc.subject, outcome.messageId || '');
          } else {
            failedCount++;
            lastErr = outcome.errorMessage || lastErr;
            db.prepare(
              `INSERT INTO newsletter_deliveries (
                 campaign_id, subscriber_id, subscriber_email, content_key, subject,
                 status, provider, provider_message_id, error_message, attempts, updated_at
               ) VALUES (?, ?, ?, ?, ?, 'failed', 'resend', '', ?, 1, datetime('now'))
               ON CONFLICT(content_key, subscriber_email) DO UPDATE SET
                 status = 'failed',
                 provider = 'resend',
                 error_message = excluded.error_message,
                 attempts = newsletter_deliveries.attempts + 1,
                 updated_at = datetime('now')`
            ).run(campaign.id, r.id, email, campaign.content_key, doc.subject, outcome.errorMessage || 'تعذر الجدولة عبر Resend');
          }
        }

        if (scheduledCount === 0) {
          db.prepare(
            `UPDATE newsletter_campaigns
             SET status = 'failed',
                 scheduled_at = ?,
                 total_subscribers = ?,
                 failed_count = ?,
                 transport_provider = 'resend',
                 error_summary = ?
             WHERE id = ?`
          ).run(parsedDate.toISOString(), recipients.length, failedCount, lastErr || 'تعذر الجدولة عبر Resend', campaign.id);
          return {
            ok: false,
            statusCode: 400,
            error: lastErr || 'تعذر جدولة الحملة على Resend.'
          };
        }

        db.prepare(
          `UPDATE newsletter_campaigns
           SET status = 'scheduled',
               scheduled_at = ?,
               total_subscribers = ?,
               failed_count = ?,
               transport_provider = 'resend',
               error_summary = ?
           WHERE id = ?`
        ).run(parsedDate.toISOString(), recipients.length, failedCount, lastErr, campaign.id);

        const updated = db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ?').get(campaign.id);
        return {
          ok: true,
          statusCode: 200,
          scheduled: true,
          campaign: updated,
          message: `تمت جدولة إرسال الحملة سحابيًا على Resend لعدد ${scheduledCount} مشترك في موعد ${parsedDate.toLocaleString('ar-EG')} ✓`
        };
      }

      const rendered = buildManualNewsletterEmail({
        subject: campaign.subject || campaign.title_ar,
        previewText: campaign.preview_text,
        bodyHtml: campaign.html_content,
        siteOrigin,
        unsubscribeToken: '{{contact.UNSUB_TOKEN}}',
        logoUrl: getPrimaryLogoPath(),
        bannerImageUrl: campaign.image_url,
        ctaText: campaign.summary_ar,
        ctaUrl: campaign.target_path !== '/' ? campaign.target_path : '',
        senderEmail: settings.senderEmail,
        senderName: settings.senderName
      });

      let brevoCampaignId: number | null = null;
      const providerUsed = hasBrevoApiKey() ? 'brevo' : 'local_schedule';
      let errorSummary = '';

      if (hasBrevoApiKey()) {
        await syncBrevoListsWithDb().catch(() => {});
        const brevoListIds = await resolveBrevoListIdsForSlugs(listSlugs);
        for (const sub of recipients) {
          await syncSubscriberToBrevo({
            id: sub.id,
            email: sub.email,
            fullName: sub.full_name,
            status: 'active',
            listSlugs: parseListSlugsJson(sub.list_ids_json)
          }).catch(() => {});
        }
        const brevoRes = await createBrevoCampaign({
          name: campaign.title_ar,
          subject: campaign.subject || campaign.title_ar,
          previewText: campaign.preview_text || '',
          htmlContent: rendered.html,
          listIds: brevoListIds,
          scheduledAt: parsedDate.toISOString(),
          tag: `gds_camp_${campaign.id}`
        });
        if (!brevoRes.ok) {
          db.prepare(
            `UPDATE newsletter_campaigns
             SET status = 'failed', error_summary = ?, scheduled_at = ?, transport_provider = 'brevo'
             WHERE id = ?`
          ).run(brevoRes.errorMessage || 'تعذر جدولة الحملة في Brevo', parsedDate.toISOString(), campaign.id);
          return {
            ok: false,
            statusCode: 400,
            error: brevoRes.errorMessage || 'تعذر جدولة الحملة على Brevo.'
          };
        }
        brevoCampaignId = brevoRes.brevoCampaignId || null;
      } else {
        errorSummary = 'مجدولة محليًا فقط — على استضافة Cloud Run يُنصح بضبط RESEND_API_KEY أو BREVO_API_KEY للجدولة السحابية لأن الحاوية قد تتوقف مؤقتًا عند الخمول.';
      }

      db.prepare(
        `UPDATE newsletter_campaigns
         SET status = 'scheduled',
             scheduled_at = ?,
             total_subscribers = ?,
             brevo_campaign_id = COALESCE(?, brevo_campaign_id),
             transport_provider = ?,
             error_summary = ?
         WHERE id = ?`
      ).run(parsedDate.toISOString(), recipients.length, brevoCampaignId, providerUsed, errorSummary, campaign.id);

      const updated = db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ?').get(campaign.id);
      return {
        ok: true,
        statusCode: 200,
        scheduled: true,
        campaign: updated,
        message: brevoCampaignId
          ? `تمت جدولة الحملة بنجاح على Brevo (#${brevoCampaignId}) لموعد ${parsedDate.toLocaleString('ar-EG')}.`
          : `تم حفظ الحملة كمجدولة (${parsedDate.toLocaleString('ar-EG')}). يرجى ضبط RESEND_API_KEY أو BREVO_API_KEY لتنفيذ الجدولة السحابية الموثوقة.`
      };
    }
  }

  if (recipients.length === 0) {
    db.prepare(
      `UPDATE newsletter_campaigns
       SET status = 'no_subscribers',
           total_subscribers = 0,
           error_summary = 'لا يوجد مشتركون نشطون في القوائم البريدية المحددة.',
           completed_at = datetime('now')
       WHERE id = ?`
    ).run(campaign.id);
    return {
      ok: false,
      statusCode: 400,
      error: 'لا يوجد مشتركون نشطون في القوائم المحددة لهذه الحملة.'
    };
  }

  db.prepare(`UPDATE newsletter_campaigns SET status = 'sending', total_subscribers = ? WHERE id = ?`).run(
    recipients.length,
    campaign.id
  );

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let providerUsed = '';
  let lastError = '';

  for (const r of recipients) {
    const email = normalizeSubscriberEmail(r.email);
    if (!isValidEmailAddress(email)) {
      skippedCount++;
      continue;
    }

    const existingDelivery = db
      .prepare('SELECT status FROM newsletter_deliveries WHERE content_key = ? AND subscriber_email = ? LIMIT 1')
      .get(campaign.content_key, email) as { status?: string } | undefined;
    if (existingDelivery?.status === 'sent') {
      skippedCount++;
      continue;
    }

    const doc = buildManualNewsletterEmail({
      subject: campaign.subject || campaign.title_ar,
      previewText: campaign.preview_text,
      bodyHtml: campaign.html_content,
      siteOrigin,
      unsubscribeToken: r.unsubscribe_token,
      subscriberName: r.full_name,
      logoUrl: getPrimaryLogoPath(),
      bannerImageUrl: campaign.image_url,
      ctaText: campaign.summary_ar,
      ctaUrl: campaign.target_path && campaign.target_path !== '/' ? campaign.target_path : '',
      senderEmail: settings.senderEmail,
      senderName: settings.senderName
    });

    const outcome = await dispatchNewsletterEmail({
      to: email,
      toName: r.full_name,
      subject: doc.subject,
      html: doc.html,
      text: doc.text,
      category: 'newsletter_manual',
      relatedRef: campaign.content_key,
      unsubscribeUrl: doc.unsubscribeUrl,
      idempotencyKey: `${campaign.content_key}:${email}`
    });

    providerUsed = outcome.provider || providerUsed;
    if (outcome.sent) {
      sentCount++;
      db.prepare(
        `INSERT INTO newsletter_deliveries (
           campaign_id, subscriber_id, subscriber_email, content_key, subject,
           status, provider, provider_message_id, error_message, attempts, sent_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'sent', ?, ?, '', 1, datetime('now'), datetime('now'))
         ON CONFLICT(content_key, subscriber_email) DO UPDATE SET
           status = 'sent',
           provider = excluded.provider,
           provider_message_id = excluded.provider_message_id,
           error_message = '',
           attempts = newsletter_deliveries.attempts + 1,
           sent_at = datetime('now'),
           updated_at = datetime('now')`
      ).run(campaign.id, r.id, email, campaign.content_key, doc.subject, outcome.provider, outcome.messageId || '');
    } else {
      failedCount++;
      lastError = outcome.errorMessage || lastError;
      db.prepare(
        `INSERT INTO newsletter_deliveries (
           campaign_id, subscriber_id, subscriber_email, content_key, subject,
           status, provider, provider_message_id, error_message, attempts, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'failed', ?, '', ?, 1, datetime('now'))
         ON CONFLICT(content_key, subscriber_email) DO UPDATE SET
           status = 'failed',
           provider = excluded.provider,
           error_message = excluded.error_message,
           attempts = newsletter_deliveries.attempts + 1,
           updated_at = datetime('now')`
      ).run(campaign.id, r.id, email, campaign.content_key, doc.subject, outcome.provider, outcome.errorMessage || 'تعذر الإرسال');
    }
  }

  const finalStatus =
    failedCount === 0 && sentCount > 0
      ? 'sent'
      : sentCount > 0
        ? 'partial'
        : providerUsed === 'unconfigured' ||
            (!hasGmailAppPassword() && !hasResendApiKey() && !hasBrevoApiKey() && !detectEmailTransportStatus().configured)
          ? 'unconfigured'
          : 'failed';

  db.prepare(
    `UPDATE newsletter_campaigns
     SET total_subscribers = ?,
         sent_count = ?,
         failed_count = ?,
         skipped_count = ?,
         status = ?,
         transport_provider = ?,
         error_summary = ?,
         triggered_by = COALESCE(NULLIF(triggered_by, ''), ?),
         completed_at = datetime('now')
     WHERE id = ?`
  ).run(
    recipients.length,
    sentCount,
    failedCount,
    skippedCount,
    finalStatus,
    providerUsed,
    lastError,
    params.actorEmail || 'admin_manual',
    campaign.id
  );

  const updated = db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ?').get(campaign.id);
  return {
    ok: sentCount > 0,
    statusCode: sentCount > 0 ? 200 : 400,
    campaign: updated,
    sentCount,
    failedCount,
    skippedCount,
    message:
      sentCount > 0 && failedCount === 0
        ? `تم إرسال الحملة البريدية بنجاح إلى ${sentCount} مشترك عبر (${providerUsed || activeProvider}) ✓`
        : sentCount > 0
          ? `تم إرسال ${sentCount} رسالة وتعذر إرسال ${failedCount} رسالة.`
          : lastError || 'تعذر إرسال الحملة؛ يرجى التحقق من إعدادات GMAIL_APP_PASSWORD أو Resend / Brevo API.'
  };
}

export function deleteManualCampaign(id: number) {
  const existing = db.prepare('SELECT id, status FROM newsletter_campaigns WHERE id = ? LIMIT 1').get(id) as any;
  if (!existing) {
    return { ok: false, statusCode: 404, error: 'الحملة غير موجودة.' };
  }
  if (!['draft', 'scheduled', 'failed', 'unconfigured', 'no_subscribers'].includes(existing.status)) {
    return { ok: false, statusCode: 400, error: 'لا يمكن حذف سجل حملة تم إرسالها حفاظًا على سجل التقارير.' };
  }
  db.prepare('DELETE FROM newsletter_campaigns WHERE id = ?').run(id);
  return { ok: true, statusCode: 200 };
}

export async function syncCampaignStatsFromBrevo(campaignId: number) {
  const campaign = db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ? LIMIT 1').get(campaignId) as any;
  if (!campaign) {
    return { ok: false, statusCode: 404, error: 'الحملة غير موجودة.' };
  }

  let syncedResendCount = 0;
  if (hasResendApiKey()) {
    const resendDeliveries = db
      .prepare(
        `SELECT id, provider_message_id, subscriber_email
         FROM newsletter_deliveries
         WHERE campaign_id = ? AND provider = 'resend' AND provider_message_id != ''
         ORDER BY id DESC LIMIT 80`
      )
      .all(campaignId) as { id: number; provider_message_id: string; subscriber_email: string }[];

    for (const d of resendDeliveries) {
      const check = await fetchResendEmailDeliveryStatus(d.provider_message_id);
      if (!check.ok || !check.lastEvent) continue;
      syncedResendCount++;
      const ev = check.lastEvent.toLowerCase();
      if (ev === 'delivered') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'sent',
               sent_at = COALESCE(NULLIF(sent_at, ''), datetime('now')),
               delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(`resend:${ev}`, d.id);
      } else if (ev === 'opened') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'sent',
               sent_at = COALESCE(NULLIF(sent_at, ''), datetime('now')),
               delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               opened_at = COALESCE(NULLIF(opened_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(`resend:${ev}`, d.id);
      } else if (ev === 'clicked') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'sent',
               sent_at = COALESCE(NULLIF(sent_at, ''), datetime('now')),
               delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               opened_at = COALESCE(NULLIF(opened_at, ''), datetime('now')),
               clicked_at = COALESCE(NULLIF(clicked_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(`resend:${ev}`, d.id);
      } else if (ev === 'sent') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'sent',
               sent_at = COALESCE(NULLIF(sent_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(`resend:${ev}`, d.id);
      } else if (['bounced', 'complained', 'failed', 'canceled'].includes(ev)) {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'failed',
               bounced_at = COALESCE(NULLIF(bounced_at, ''), datetime('now')),
               bounce_type = ?,
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(ev, `resend:${ev}`, d.id);
      } else {
        db.prepare(`UPDATE newsletter_deliveries SET last_webhook_event = ?, updated_at = datetime('now') WHERE id = ?`).run(
          `resend:${ev}`,
          d.id
        );
      }
    }
  }

  if (!campaign.brevo_campaign_id) {
    recalculateCampaignCounts(campaignId);
    return {
      ok: true,
      statusCode: 200,
      syncedResendCount,
      campaign: db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ?').get(campaignId),
      note:
        syncedResendCount > 0
          ? `تم تحديث حالات التوصيل لـ ${syncedResendCount} رسالة مباشرة عبر Resend ✓`
          : 'تم تحديث الإحصائيات من سجل التتبع والـ Webhook المحلي.'
    };
  }

  const rep = await fetchBrevoCampaignReport(Number(campaign.brevo_campaign_id));
  if (!rep.ok || !rep.stats) {
    recalculateCampaignCounts(campaignId);
    return { ok: false, statusCode: 400, error: rep.errorMessage || 'تعذر جلب إحصائيات Brevo.' };
  }
  db.prepare(
    `UPDATE newsletter_campaigns
     SET sent_count = MAX(sent_count, ?),
         delivered_count = ?,
         bounced_count = ?,
         opened_count = ?,
         clicked_count = ?,
         unsubscribed_count = ?,
         status = CASE WHEN ? = 'sent' THEN 'sent' ELSE status END
     WHERE id = ?`
  ).run(
    rep.stats.sent,
    rep.stats.delivered,
    rep.stats.bounced,
    rep.stats.opened,
    rep.stats.clicked,
    rep.stats.unsubscribed,
    rep.status || '',
    campaignId
  );
  return {
    ok: true,
    statusCode: 200,
    campaign: db.prepare('SELECT * FROM newsletter_campaigns WHERE id = ?').get(campaignId)
  };
}

export const syncCampaignDeliveryStats = syncCampaignStatsFromBrevo;

function recalculateCampaignCounts(campaignId: number) {
  const counts = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent_count,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
         SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_count,
         SUM(CASE WHEN delivered_at != '' THEN 1 ELSE 0 END) as delivered_count,
         SUM(CASE WHEN bounced_at != '' THEN 1 ELSE 0 END) as bounced_count,
         SUM(CASE WHEN opened_at != '' THEN 1 ELSE 0 END) as opened_count,
         SUM(CASE WHEN clicked_at != '' THEN 1 ELSE 0 END) as clicked_count,
         SUM(CASE WHEN unsubscribed_at != '' THEN 1 ELSE 0 END) as unsubscribed_count
       FROM newsletter_deliveries
       WHERE campaign_id = ?`
    )
    .get(campaignId) as any;

  const sentCount = Number(counts?.sent_count || 0);
  const failedCount = Number(counts?.failed_count || 0);
  const pendingCount = Number(counts?.pending_count || 0);
  const transportStatus = detectEmailTransportStatus();
  const existing = db.prepare('SELECT status FROM newsletter_campaigns WHERE id = ?').get(campaignId) as any;
  const nextStatus =
    existing?.status === 'scheduled' && sentCount === 0 && (pendingCount > 0 || failedCount === 0)
      ? 'scheduled'
      : failedCount === 0 && sentCount > 0
        ? 'sent'
        : sentCount > 0
          ? 'partial'
          : !transportStatus.configured && !hasResendApiKey() && !hasBrevoApiKey()
            ? 'unconfigured'
            : 'failed';

  db.prepare(
    `UPDATE newsletter_campaigns
     SET sent_count = ?,
         failed_count = ?,
         delivered_count = MAX(delivered_count, ?),
         bounced_count = MAX(bounced_count, ?),
         opened_count = MAX(opened_count, ?),
         clicked_count = MAX(clicked_count, ?),
         unsubscribed_count = MAX(unsubscribed_count, ?),
         status = ?,
         completed_at = COALESCE(NULLIF(completed_at, ''), datetime('now'))
     WHERE id = ?`
  ).run(
    sentCount,
    failedCount,
    Number(counts?.delivered_count || 0),
    Number(counts?.bounced_count || 0),
    Number(counts?.opened_count || 0),
    Number(counts?.clicked_count || 0),
    Number(counts?.unsubscribed_count || 0),
    nextStatus,
    campaignId
  );
}

export function processResendWebhookPayload(payload: unknown): { processed: number } {
  const events = Array.isArray(payload) ? payload : [payload];
  let processed = 0;

  for (const item of events) {
    if (!item || typeof item !== 'object') continue;
    const ev = item as Record<string, any>;
    const rawType = String(ev.type || ev.event || '').trim().toLowerCase();
    if (!rawType) continue;

    const normType = rawType.replace(/^email\./, '');
    const data = ev.data && typeof ev.data === 'object' ? (ev.data as Record<string, any>) : ev;
    const emailId = String(data.email_id || ev.email_id || ev.emailId || '').trim();
    const toList = Array.isArray(data.to) ? data.to : data.to ? [data.to] : ev.email ? [ev.email] : [];
    const email = normalizeSubscriberEmail(toList[0] || '');
    const subject = String(data.subject || ev.subject || '').trim().slice(0, 240);
    const bounceType = String(data.bounce?.type || '').trim();
    const reason = String(data.bounce?.message || data.failed?.reason || data.reason || '').trim().slice(0, 400);
    const linkUrl = String(data.click?.link || ev.link || '').trim().slice(0, 500);
    const eventAt = String(ev.created_at || data.created_at || new Date().toISOString()).trim();

    let delivery: any | undefined;
    if (emailId) {
      delivery = db.prepare('SELECT * FROM newsletter_deliveries WHERE provider_message_id = ? LIMIT 1').get(emailId);
    }
    if (!delivery && email) {
      delivery = db
        .prepare("SELECT * FROM newsletter_deliveries WHERE subscriber_email = ? AND provider = 'resend' ORDER BY id DESC LIMIT 1")
        .get(email);
    }
    if (!delivery && email) {
      delivery = db.prepare('SELECT * FROM newsletter_deliveries WHERE subscriber_email = ? ORDER BY id DESC LIMIT 1').get(email);
    }

    const campaignId = delivery?.campaign_id ? Number(delivery.campaign_id) : null;

    db.prepare(
      `INSERT INTO newsletter_webhook_events (
         event_type, email, brevo_message_id, brevo_campaign_id, campaign_id,
         subject, reason, link_url, payload_json, event_at
       ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
    ).run(
      rawType,
      email,
      emailId,
      campaignId,
      subject,
      reason,
      linkUrl,
      JSON.stringify(ev).slice(0, 4000),
      eventAt
    );

    if (delivery) {
      if (normType === 'sent') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'sent',
               sent_at = COALESCE(NULLIF(sent_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(rawType, delivery.id);
      } else if (normType === 'delivered') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'sent',
               sent_at = COALESCE(NULLIF(sent_at, ''), datetime('now')),
               delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(rawType, delivery.id);
      } else if (normType === 'opened') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'sent',
               sent_at = COALESCE(NULLIF(sent_at, ''), datetime('now')),
               delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               opened_at = COALESCE(NULLIF(opened_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(rawType, delivery.id);
      } else if (normType === 'clicked') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'sent',
               sent_at = COALESCE(NULLIF(sent_at, ''), datetime('now')),
               delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               opened_at = COALESCE(NULLIF(opened_at, ''), datetime('now')),
               clicked_at = COALESCE(NULLIF(clicked_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(rawType, delivery.id);
      } else if (['bounced', 'complained', 'failed'].includes(normType)) {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'failed',
               bounced_at = COALESCE(NULLIF(bounced_at, ''), datetime('now')),
               bounce_type = ?,
               error_message = COALESCE(NULLIF(?, ''), error_message),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(normType, reason, rawType, delivery.id);
      } else {
        db.prepare(`UPDATE newsletter_deliveries SET last_webhook_event = ?, updated_at = datetime('now') WHERE id = ?`).run(
          rawType,
          delivery.id
        );
      }
    }

    if (campaignId) {
      recalculateCampaignCounts(campaignId);
    }

    if (email && isValidEmailAddress(email)) {
      const permanentBounce = normType === 'bounced' && (!bounceType || /permanent|hard/i.test(bounceType));
      if (normType === 'complained' || permanentBounce) {
        db.prepare(
          `UPDATE newsletter_subscribers
           SET status = 'unsubscribed',
               bounce_count = bounce_count + CASE WHEN ? = 'bounced' THEN 1 ELSE 0 END,
               last_event_type = ?,
               unsubscribed_at = COALESCE(NULLIF(unsubscribed_at, ''), datetime('now')),
               updated_at = datetime('now')
           WHERE email = ?`
        ).run(normType, rawType, email);
      } else {
        db.prepare(
          `UPDATE newsletter_subscribers
           SET last_event_type = ?,
               bounce_count = bounce_count + CASE WHEN ? = 'bounced' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE email = ?`
        ).run(rawType, normType, email);
      }
    }

    processed++;
  }

  return { processed };
}

export function processBrevoWebhookPayload(payload: unknown): { processed: number } {
  const events = Array.isArray(payload) ? payload : [payload];
  let processed = 0;

  for (const item of events) {
    if (!item || typeof item !== 'object') continue;
    const ev = item as Record<string, any>;
    const eventType = String(ev.event || ev.type || '').trim().toLowerCase();
    const email = normalizeSubscriberEmail(ev.email || '');
    if (!eventType) continue;

    const messageId = String(ev['message-id'] || ev.messageId || '').trim();
    const brevoCampaignId = ev.camp_id ? Number(ev.camp_id) : null;
    const subject = String(ev.subject || '').trim().slice(0, 240);
    const reason = String(ev.reason || ev.tag || '').trim().slice(0, 400);
    const linkUrl = String(ev.link || '').trim().slice(0, 500);
    const eventAt = String(ev.date || (ev.ts_event ? new Date(Number(ev.ts_event) * 1000).toISOString() : '')).trim();

    let delivery: any | undefined;
    if (messageId) {
      delivery = db
        .prepare('SELECT * FROM newsletter_deliveries WHERE provider_message_id = ? LIMIT 1')
        .get(messageId);
    }
    if (!delivery && brevoCampaignId && email) {
      delivery = db
        .prepare(
          `SELECT d.* FROM newsletter_deliveries d
           JOIN newsletter_campaigns c ON c.id = d.campaign_id
           WHERE c.brevo_campaign_id = ? AND d.subscriber_email = ?
           ORDER BY d.id DESC LIMIT 1`
        )
        .get(brevoCampaignId, email);
    }
    if (!delivery && email) {
      delivery = db
        .prepare('SELECT * FROM newsletter_deliveries WHERE subscriber_email = ? ORDER BY id DESC LIMIT 1')
        .get(email);
    }

    const campaignId = delivery?.campaign_id
      ? Number(delivery.campaign_id)
      : brevoCampaignId
        ? ((db.prepare('SELECT id FROM newsletter_campaigns WHERE brevo_campaign_id = ? LIMIT 1').get(brevoCampaignId) as any)?.id || null)
        : null;

    db.prepare(
      `INSERT INTO newsletter_webhook_events (
         event_type, email, brevo_message_id, brevo_campaign_id, campaign_id,
         subject, reason, link_url, payload_json, event_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      eventType,
      email,
      messageId,
      brevoCampaignId,
      campaignId,
      subject,
      reason,
      linkUrl,
      JSON.stringify(ev).slice(0, 4000),
      eventAt || new Date().toISOString()
    );

    if (delivery) {
      if (eventType === 'delivered') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(eventType, delivery.id);
      } else if (eventType === 'opened' || eventType === 'unique_opened' || eventType === 'proxy_open') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               opened_at = COALESCE(NULLIF(opened_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(eventType, delivery.id);
      } else if (eventType === 'click') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET delivered_at = COALESCE(NULLIF(delivered_at, ''), datetime('now')),
               opened_at = COALESCE(NULLIF(opened_at, ''), datetime('now')),
               clicked_at = COALESCE(NULLIF(clicked_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(eventType, delivery.id);
      } else if (['hard_bounce', 'soft_bounce', 'blocked', 'invalid_email', 'error'].includes(eventType)) {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET status = 'failed',
               bounced_at = COALESCE(NULLIF(bounced_at, ''), datetime('now')),
               bounce_type = ?,
               error_message = COALESCE(NULLIF(?, ''), error_message),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(eventType, reason, eventType, delivery.id);
      } else if (eventType === 'unsubscribed' || eventType === 'spam') {
        db.prepare(
          `UPDATE newsletter_deliveries
           SET unsubscribed_at = COALESCE(NULLIF(unsubscribed_at, ''), datetime('now')),
               last_webhook_event = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(eventType, delivery.id);
      }
    }

    if (campaignId) {
      recalculateCampaignCounts(campaignId);
    }

    if (email && isValidEmailAddress(email)) {
      if (['unsubscribed', 'spam', 'hard_bounce', 'invalid_email'].includes(eventType)) {
        db.prepare(
          `UPDATE newsletter_subscribers
           SET status = 'unsubscribed',
               bounce_count = bounce_count + CASE WHEN ? IN ('hard_bounce', 'invalid_email') THEN 1 ELSE 0 END,
               last_event_type = ?,
               unsubscribed_at = COALESCE(NULLIF(unsubscribed_at, ''), datetime('now')),
               updated_at = datetime('now')
           WHERE email = ?`
        ).run(eventType, eventType, email);
      } else {
        db.prepare(
          `UPDATE newsletter_subscribers
           SET last_event_type = ?,
               bounce_count = bounce_count + CASE WHEN ? = 'soft_bounce' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE email = ?`
        ).run(eventType, eventType, email);
      }
    }

    processed++;
  }

  return { processed };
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
  const configured = hasGmailAppPassword() || hasResendApiKey() || hasBrevoApiKey() || transportStatus.configured;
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
              c.content_type, c.campaign_mode, c.title_ar, c.subject as camp_subject, c.preview_text, c.html_content,
              c.summary_ar, c.image_url, c.target_path,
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
      transportConfigured: configured,
      message: 'لا توجد رسائل فاشلة تحتاج إلى إعادة محاولة حاليًا.'
    };
  }

  const siteOrigin = getCanonicalSiteOrigin();
  const settings = getNewsletterSettings();
  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const touchedCampaignIds = new Set<number>();

  for (const row of rows) {
    touchedCampaignIds.add(Number(row.campaign_id));
    if (row.sub_status && row.sub_status !== 'active') {
      skippedCount++;
      continue;
    }

    const emailDoc =
      row.campaign_mode === 'manual' && row.html_content
        ? buildManualNewsletterEmail({
            subject: row.camp_subject || row.title_ar,
            previewText: row.preview_text,
            bodyHtml: row.html_content,
            siteOrigin,
            unsubscribeToken: row.sub_token || 'invalid',
            subscriberName: row.sub_name || '',
            logoUrl: getPrimaryLogoPath(),
            bannerImageUrl: row.image_url,
            ctaText: row.summary_ar,
            ctaUrl: row.target_path && row.target_path !== '/' ? row.target_path : '',
            senderEmail: settings.senderEmail,
            senderName: settings.senderName
          })
        : buildNewsletterCampaignEmail({
            contentType: row.content_type,
            titleAr: row.title_ar,
            summaryAr: row.summary_ar,
            imageUrl: row.image_url,
            targetPathOrUrl: row.target_path || '/',
            siteOrigin,
            unsubscribeToken: row.sub_token || 'invalid',
            subscriberName: row.sub_name || ''
          });

    const outcome = await dispatchNewsletterEmail({
      to: row.subscriber_email,
      toName: row.sub_name || '',
      subject: emailDoc.subject,
      html: emailDoc.html,
      text: emailDoc.text,
      category: 'newsletter_retry',
      relatedRef: row.content_key,
      unsubscribeUrl: row.sub_token ? emailDoc.unsubscribeUrl : undefined,
      idempotencyKey: `${row.content_key}:retry:${row.subscriber_email}:${Number(row.attempts || 1) + 1}`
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
    transportConfigured: configured,
    message:
      sentCount > 0 && failedCount === 0
        ? `تمت إعادة إرسال جميع الرسائل الفاشلة (${sentCount}) بنجاح ✓`
        : sentCount > 0
          ? `نجحت إعادة إرسال ${sentCount} رسالة، وتعذر إرسال ${failedCount} رسالة.`
          : configured
            ? `تعذرت إعادة إرسال ${failedCount} رسالة — راجع تفاصيل الخطأ في السجل.`
            : 'يرجى ضبط GMAIL_APP_PASSWORD أو RESEND_API_KEY أو BREVO_API_KEY على الخادم ثم إعادة المحاولة.'
  };
}

export async function getAdminNewsletterOverview(opts?: { includeBrevoLive?: boolean }) {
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

  const campaignAgg = db
    .prepare(
      `SELECT
         COUNT(*) as totalCampaigns,
         SUM(CASE WHEN status = 'scheduled' THEN 1 ELSE 0 END) as scheduledCampaigns,
         SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) as draftCampaigns,
         SUM(delivered_count) as totalDelivered,
         SUM(bounced_count) as totalBounced,
         SUM(opened_count) as totalOpened,
         SUM(clicked_count) as totalClicked
       FROM newsletter_campaigns`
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

  const rawSubscribers = db
    .prepare(
      `SELECT id, email, full_name, list_ids_json, status, consent_source, brevo_contact_id,
              last_synced_at, bounce_count, last_event_type, subscribed_at, unsubscribed_at, updated_at
       FROM newsletter_subscribers
       ORDER BY id DESC
       LIMIT 400`
    )
    .all() as any[];

  const subscribers = rawSubscribers.map((s) => ({
    ...s,
    list_slugs: parseListSlugsJson(s.list_ids_json)
  }));

  const rawCampaigns = db
    .prepare(
      `SELECT id, content_key, content_type, campaign_mode, title_ar, subject, preview_text,
              html_content, summary_ar, image_url, target_path, target_url, list_ids_json,
              brevo_campaign_id, scheduled_at, total_subscribers, sent_count, failed_count, skipped_count,
              delivered_count, bounced_count, opened_count, clicked_count, unsubscribed_count,
              sender_email, sender_name, status, transport_provider, error_summary, triggered_by,
              created_at, completed_at
       FROM newsletter_campaigns
       ORDER BY id DESC
       LIMIT 150`
    )
    .all() as any[];

  const campaigns = rawCampaigns.map((c) => ({
    ...c,
    list_slugs: parseListSlugsJson(c.list_ids_json)
  }));

  const deliveries = db
    .prepare(
      `SELECT d.id, d.campaign_id, d.subscriber_email, d.content_key, d.subject,
              d.status, d.provider, d.provider_message_id, d.error_message, d.attempts,
              d.sent_at, d.delivered_at, d.bounced_at, d.opened_at, d.clicked_at,
              d.unsubscribed_at, d.last_webhook_event, d.created_at,
              c.title_ar as campaign_title, c.content_type, c.campaign_mode
       FROM newsletter_deliveries d
       LEFT JOIN newsletter_campaigns c ON c.id = d.campaign_id
       ORDER BY d.id DESC
       LIMIT 250`
    )
    .all();

  const webhookEvents = db
    .prepare(
      `SELECT id, event_type, email, brevo_message_id, brevo_campaign_id, campaign_id,
              subject, reason, link_url, event_at, created_at
       FROM newsletter_webhook_events
       ORDER BY id DESC
       LIMIT 120`
    )
    .all();

  const publishedNewsChoices = db
    .prepare("SELECT id, title_ar, slug, created_at FROM news WHERE status = 'published' ORDER BY id DESC LIMIT 15")
    .all();

  const totalSent = Number(deliveryStats?.totalSent || 0);
  const totalDelivered = Number(campaignAgg?.totalDelivered || 0);
  const totalOpened = Number(campaignAgg?.totalOpened || 0);
  const totalClicked = Number(campaignAgg?.totalClicked || 0);
  const denominator = totalDelivered > 0 ? totalDelivered : totalSent;

  const resendStatus =
    opts?.includeBrevoLive !== false
      ? await getResendStatusSnapshot()
      : {
          sdk: 'resend',
          apiKeyConfigured: hasResendApiKey(),
          connected: hasResendApiKey(),
          permissionScope: hasResendApiKey() ? 'full_access' : 'unconfigured',
          domains: [],
          hasVerifiedDomain: false,
          verifiedDomainName: '',
          effectiveFromEmail: 'onboarding@resend.dev',
          effectiveFromName: OFFICIAL_SENDER_NAME,
          formattedFrom: `"${OFFICIAL_SENDER_NAME}" <onboarding@resend.dev>`,
          replyToEmail: OFFICIAL_SENDER_EMAIL,
          usingSandboxSender: true,
          errorMessage: ''
        };

  const brevoStatus =
    opts?.includeBrevoLive !== false
      ? await getBrevoStatusSnapshot()
      : {
          sdk: '@getbrevo/brevo',
          apiKeyConfigured: hasBrevoApiKey(),
          connected: false,
          accountEmail: '',
          companyName: '',
          planType: '',
          remainingCredits: null,
          senders: [],
          configuredSenderEmail: resolveBrevoSenderIdentity().email,
          configuredSenderName: resolveBrevoSenderIdentity().name,
          verifiedSenderAvailable: false,
          configuredSenderVerified: false,
          listsCount: 0,
          errorMessage: ''
        };

  return {
    stats: {
      totalSubscribers: Number(counts?.totalSubscribers || 0),
      activeSubscribers: Number(counts?.activeSubscribers || 0),
      disabledSubscribers: Number(counts?.disabledSubscribers || 0),
      unsubscribedCount: Number(counts?.unsubscribedCount || 0),
      totalCampaigns: Number(campaignAgg?.totalCampaigns || 0),
      scheduledCampaigns: Number(campaignAgg?.scheduledCampaigns || 0),
      draftCampaigns: Number(campaignAgg?.draftCampaigns || 0),
      totalDeliveries: Number(deliveryStats?.totalDeliveries || 0),
      totalSent,
      totalFailed: Number(deliveryStats?.totalFailed || 0),
      totalDelivered,
      totalBounced: Number(campaignAgg?.totalBounced || 0),
      totalOpened,
      totalClicked,
      openRate: denominator > 0 ? Math.round((totalOpened / denominator) * 1000) / 10 : 0,
      clickRate: denominator > 0 ? Math.round((totalClicked / denominator) * 1000) / 10 : 0
    },
    gmailSmtpStatus: getGmailSmtpStatusSnapshot(),
    resendStatus,
    brevoStatus,
    resendWebhookTokenProtected: Boolean(String(process.env.RESEND_WEBHOOK_TOKEN || '').trim()),
    webhookTokenProtected: Boolean(String(process.env.BREVO_WEBHOOK_TOKEN || '').trim()),
    emailConfig: detectEmailTransportStatus(),
    settings: getNewsletterSettings(),
    lists: getAdminNewsletterLists(),
    subscribers,
    campaigns,
    deliveries,
    webhookEvents,
    publishedNewsChoices
  };
}
