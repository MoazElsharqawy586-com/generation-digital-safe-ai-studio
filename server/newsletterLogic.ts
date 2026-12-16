export const OFFICIAL_SENDER_EMAIL = 'generationdigitalsafe@gmail.com';
export const OFFICIAL_SENDER_NAME = 'مبادرة جيل رقمي آمن';

export type EmailTransportMode = 'gmail_oauth2' | 'gmail_smtp' | 'smtp' | 'resend' | 'brevo' | 'unconfigured';

export interface EmailTransportStatus {
  configured: boolean;
  mode: EmailTransportMode;
  senderEmail: string;
  senderName: string;
  formattedFrom: string;
  bulkGuidanceAr: string;
}

export function normalizeSubscriberEmail(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const normalized = normalizeSubscriberEmail(email);
  if (!normalized || normalized.length > 180) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
    normalized
  );
}

export function escEmailHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function detectEmailTransportStatus(env: Record<string, string | undefined> = process.env): EmailTransportStatus {
  const senderEmail = OFFICIAL_SENDER_EMAIL;
  const senderName = OFFICIAL_SENDER_NAME;
  const formattedFrom = String(env.SMTP_FROM || '').trim() || `"${senderName}" <${senderEmail}>`;
  const bulkGuidanceAr =
    'يدعم البريد الرسمي generationdigitalsafe@gmail.com الإرسال المباشر عبر Gmail SMTP أو Gmail API OAuth2 (بحد أقصى يومي قرابة 500 رسالة في حسابات Gmail العادية). وعند نمو قائمة المشتركين لأكثر من ذلك، يُنصح بربط مزود إرسال بريدي موثوق مثل Brevo أو Resend أو Amazon SES مع التحقق من عنوان المرسل الرسمي generationdigitalsafe@gmail.com لضمان وصول الرسائل دون حظر.';

  const hasGmailOAuth = Boolean(
    env.GMAIL_CLIENT_ID?.trim() && env.GMAIL_CLIENT_SECRET?.trim() && env.GMAIL_REFRESH_TOKEN?.trim()
  );
  if (hasGmailOAuth) {
    return {
      configured: true,
      mode: 'gmail_oauth2',
      senderEmail,
      senderName,
      formattedFrom,
      bulkGuidanceAr
    };
  }

  const hasSmtp = Boolean(env.SMTP_HOST?.trim() && env.SMTP_USER?.trim() && env.SMTP_PASS?.trim());
  if (hasSmtp) {
    return {
      configured: true,
      mode: 'smtp',
      senderEmail,
      senderName,
      formattedFrom,
      bulkGuidanceAr
    };
  }

  const hasGmailAppPass = Boolean(env.GMAIL_APP_PASSWORD?.trim());
  if (hasGmailAppPass) {
    return {
      configured: true,
      mode: 'gmail_smtp',
      senderEmail,
      senderName,
      formattedFrom,
      bulkGuidanceAr
    };
  }

  const hasResend = Boolean(env.RESEND_API_KEY?.trim());
  if (hasResend) {
    return {
      configured: true,
      mode: 'resend',
      senderEmail,
      senderName,
      formattedFrom,
      bulkGuidanceAr
    };
  }

  const hasBrevo = Boolean(env.BREVO_API_KEY?.trim());
  if (hasBrevo) {
    return {
      configured: true,
      mode: 'brevo',
      senderEmail,
      senderName,
      formattedFrom,
      bulkGuidanceAr
    };
  }

  return {
    configured: false,
    mode: 'unconfigured',
    senderEmail,
    senderName,
    formattedFrom,
    bulkGuidanceAr
  };
}

export function resolveSafePublicOrigin(rawOrigin?: string): string {
  const cleaned = String(rawOrigin || '').trim().replace(/\/+$/, '');
  if (!cleaned || /(localhost|127\.0\.0\.1|0\.0\.0\.0|ais-dev-|ais-pre-)/i.test(cleaned)) {
    return 'https://generation-digital-safe.ai.studio';
  }
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return 'https://generation-digital-safe.ai.studio';
}

export function toAbsoluteAssetUrl(rawUrl: string | undefined | null, origin: string): string {
  const cleaned = String(rawUrl || '').trim().replace('/src/assets/images/', '/assets/images/');
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return `${origin.replace(/\/+$/, '')}${cleaned.startsWith('/') ? cleaned : `/${cleaned}`}`;
}

export function getContentTypeLabelAr(contentType: string): string {
  const map: Record<string, string> = {
    news: 'خبر جديد',
    training: 'دورة تدريبية جديدة',
    event: 'فعالية جديدة',
    announcement: 'إعلان رسمي',
    project: 'مشروع ومبادرة جديدة',
    achievement: 'إنجاز ومشروع',
    partner: 'شراكة جديدة',
    committee: 'لجنة وفريق عمل',
    library: 'إصدار بالمكتبة الرقمية',
    volunteering: 'فرصة تطوع وعضوية'
  };
  return map[contentType] || 'تحديث جديد من المبادرة';
}

export function buildUnsubscribeUrl(origin: string, unsubscribeToken: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
}

export function buildNewsletterConfirmationEmail(params: {
  recipientEmail: string;
  fullName?: string;
  siteOrigin: string;
  unsubscribeToken: string;
}): {
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl: string;
} {
  const origin = params.siteOrigin.replace(/\/+$/, '');
  const unsubscribeUrl = buildUnsubscribeUrl(origin, params.unsubscribeToken);
  const greeting = params.fullName?.trim()
    ? `أهلًا أ/ <strong>${escEmailHtml(params.fullName.trim())}</strong>،`
    : 'أهلًا بكم في مجتمع مبادرة جيل رقمي آمن،';

  const subject = `تأكيد الاشتراك في النشرة البريدية — ${OFFICIAL_SENDER_NAME}`;
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:'IBM Plex Sans Arabic','Cairo',Arial,sans-serif;color:#0f172a;direction:rtl;">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:#0a192f;color:#ffffff;padding:24px 28px;">
      <p style="margin:0 0 6px;font-size:12px;color:#38bdf8;font-weight:700;">مبادرة جيل رقمي آمن | SAFE DIGITAL GENERATION</p>
      <h1 style="margin:0;font-size:20px;line-height:1.4;">تم تأكيد اشتراكك في النشرة البريدية الرسمية</h1>
    </div>
    <div style="padding:26px 28px;font-size:15px;line-height:1.85;color:#1e293b;">
      <p style="margin-top:0;">${greeting}</p>
      <p>تم تسجيل بريدك الإلكتروني (<strong>${escEmailHtml(params.recipientEmail)}</strong>) بنجاح في النشرة البريدية الرسمية لمبادرة جيل رقمي آمن.</p>
      <p>سيصلك إشعار فوري من البريد الرسمي للمبادرة (<span dir="ltr">${OFFICIAL_SENDER_EMAIL}</span>) فور نشر أي من المستجدات التالية لأول مرة:</p>
      <ul style="padding-right:20px;margin:12px 0;">
        <li>الأخبار والبيانات الرسمية للمبادرة.</li>
        <li>الدورات التدريبية والبرامج التأهيلية الجديدة.</li>
        <li>الفعاليات والندوات والمشروعات المجتمعية.</li>
        <li>الإعلانات والفرص التطوعية وإصدارات المكتبة الرقمية.</li>
      </ul>
      <div style="margin:22px 0;">
        <a href="${escEmailHtml(origin)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:10px;font-size:14px;">زيارة الموقع الرسمي للمبادرة</a>
      </div>
    </div>
    <div style="padding:18px 28px;background:#f1f5f9;border-top:1px solid #e2e8f0;font-size:12px;color:#475569;line-height:1.7;">
      <p style="margin:0 0 6px;">مرسل من: <strong>${OFFICIAL_SENDER_NAME}</strong> (${OFFICIAL_SENDER_EMAIL})</p>
      <p style="margin:0;">تم إرسال هذه الرسالة بناءً على موافقتك على الاشتراك. يمكنك <a href="${escEmailHtml(unsubscribeUrl)}" style="color:#1d4ed8;font-weight:700;">إلغاء الاشتراك في أي وقت بالضغط هنا</a>.</p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `${OFFICIAL_SENDER_NAME} (${OFFICIAL_SENDER_EMAIL})`,
    '',
    `تم تأكيد اشتراك بريدك (${params.recipientEmail}) في النشرة البريدية الرسمية لمبادرة جيل رقمي آمن.`,
    'سيصلك إشعار تلقائي عند نشر الأخبار، الدورات التدريبية، الفعاليات، والإعلانات الجديدة.',
    '',
    `زيارة الموقع: ${origin}`,
    `لإلغاء الاشتراك في أي وقت: ${unsubscribeUrl}`
  ].join('\n');

  return { subject, html, text, unsubscribeUrl };
}

export function buildNewsletterCampaignEmail(params: {
  contentType: string;
  badgeAr?: string;
  titleAr: string;
  summaryAr?: string;
  imageUrl?: string;
  targetPathOrUrl: string;
  siteOrigin: string;
  unsubscribeToken: string;
  subscriberName?: string;
}): {
  subject: string;
  html: string;
  text: string;
  detailsUrl: string;
  resolvedImageUrl: string;
  unsubscribeUrl: string;
} {
  const origin = params.siteOrigin.replace(/\/+$/, '');
  const rawTarget = String(params.targetPathOrUrl || '/').trim() || '/';
  const detailsUrl = /^https?:\/\//i.test(rawTarget)
    ? rawTarget
    : `${origin}${rawTarget.startsWith('/') ? rawTarget : `/${rawTarget}`}`;
  const resolvedImageUrl = toAbsoluteAssetUrl(params.imageUrl, origin);
  const unsubscribeUrl = buildUnsubscribeUrl(origin, params.unsubscribeToken);
  const badge = String(params.badgeAr || getContentTypeLabelAr(params.contentType)).trim();
  const cleanTitle = String(params.titleAr || '').trim();
  const cleanSummary = String(params.summaryAr || '')
    .replace(/\s+/g, ' ')
    .trim();

  const subject = `${badge}: ${cleanTitle} — ${OFFICIAL_SENDER_NAME}`;
  const greetingHtml = params.subscriberName?.trim()
    ? `<p style="margin:0 0 12px;color:#334155;">مرحبًا أ/ <strong>${escEmailHtml(params.subscriberName.trim())}</strong>،</p>`
    : '';

  const imageBlock = resolvedImageUrl
    ? `<div style="margin:0 0 20px;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;background:#f1f5f9;">
         <img src="${escEmailHtml(resolvedImageUrl)}" alt="${escEmailHtml(cleanTitle)}" style="display:block;width:100%;max-height:300px;object-fit:cover;" />
       </div>`
    : '';

  const summaryBlock = cleanSummary
    ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.8;color:#334155;">${escEmailHtml(cleanSummary)}</p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:'IBM Plex Sans Arabic','Cairo',Arial,sans-serif;color:#0f172a;direction:rtl;">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:#0a192f;color:#ffffff;padding:22px 28px;">
      <p style="margin:0 0 6px;font-size:12px;color:#38bdf8;font-weight:700;">${escEmailHtml(OFFICIAL_SENDER_NAME)} · ${escEmailHtml(badge)}</p>
      <h1 style="margin:0;font-size:20px;line-height:1.45;">${escEmailHtml(cleanTitle)}</h1>
    </div>
    <div style="padding:26px 28px;font-size:15px;line-height:1.8;color:#1e293b;">
      ${greetingHtml}
      ${imageBlock}
      ${summaryBlock}
      <div style="margin-top:8px;">
        <a href="${escEmailHtml(detailsUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:10px;font-size:14px;">عرض التفاصيل</a>
      </div>
    </div>
    <div style="padding:18px 28px;background:#f1f5f9;border-top:1px solid #e2e8f0;font-size:12px;color:#475569;line-height:1.7;">
      <p style="margin:0 0 6px;">تم إرسال هذا الإشعار التلقائي من البريد الرسمي: <strong>${OFFICIAL_SENDER_NAME}</strong> (${OFFICIAL_SENDER_EMAIL})</p>
      <p style="margin:0;">لا ترغب في تلقي رسائل النشرة البريدية مستقبلًا؟ <a href="${escEmailHtml(unsubscribeUrl)}" style="color:#1d4ed8;font-weight:700;">إلغاء الاشتراك</a></p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `${OFFICIAL_SENDER_NAME} — ${badge}`,
    cleanTitle,
    '',
    cleanSummary,
    '',
    `عرض التفاصيل: ${detailsUrl}`,
    resolvedImageUrl ? `الصورة: ${resolvedImageUrl}` : '',
    `لإلغاء الاشتراك في أي وقت: ${unsubscribeUrl}`
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text, detailsUrl, resolvedImageUrl, unsubscribeUrl };
}

export interface CampaignDispatchRecipient {
  id: number | null;
  email: string;
  fullName: string;
  unsubscribeToken: string;
}

export interface CampaignDispatchStore {
  hasCampaign(contentKey: string): boolean;
  createCampaign(input: {
    contentKey: string;
    contentType: string;
    titleAr: string;
    summaryAr: string;
    imageUrl: string;
    targetPath: string;
    targetUrl: string;
    totalSubscribers: number;
    triggeredBy: string;
  }): number | null;
  getDeliveryStatus(contentKey: string, email: string): string | null;
  upsertDelivery(input: {
    campaignId: number;
    subscriberId: number | null;
    subscriberEmail: string;
    contentKey: string;
    subject: string;
    status: 'sent' | 'failed';
    provider: string;
    providerMessageId: string;
    errorMessage: string;
  }): void;
  finalizeCampaign(
    campaignId: number,
    summary: {
      totalSubscribers: number;
      sentCount: number;
      failedCount: number;
      skippedCount: number;
      status: string;
      transportProvider: string;
      errorSummary: string;
    }
  ): void;
}

export async function runCampaignDispatch(params: {
  store: CampaignDispatchStore;
  recipients: CampaignDispatchRecipient[];
  contentKey: string;
  contentType: string;
  badgeAr?: string;
  titleAr: string;
  summaryAr?: string;
  imageUrl?: string;
  targetPathOrUrl: string;
  siteOrigin: string;
  triggeredBy?: string;
  sendEmail: (payload: {
    to: string;
    subject: string;
    html: string;
    text: string;
    unsubscribeUrl: string;
  }) => Promise<{ sent: boolean; provider: string; messageId?: string; errorMessage?: string }>;
}): Promise<{
  triggered: boolean;
  reason?: string;
  campaignId?: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
}> {
  if (params.store.hasCampaign(params.contentKey)) {
    return { triggered: false, reason: 'already_dispatched_for_content', sentCount: 0, failedCount: 0, skippedCount: 0 };
  }

  const origin = resolveSafePublicOrigin(params.siteOrigin);
  const sampleEmail = buildNewsletterCampaignEmail({
    contentType: params.contentType,
    badgeAr: params.badgeAr,
    titleAr: params.titleAr,
    summaryAr: params.summaryAr,
    imageUrl: params.imageUrl,
    targetPathOrUrl: params.targetPathOrUrl,
    siteOrigin: origin,
    unsubscribeToken: 'preview'
  });

  const campaignId = params.store.createCampaign({
    contentKey: params.contentKey,
    contentType: params.contentType,
    titleAr: params.titleAr,
    summaryAr: params.summaryAr || '',
    imageUrl: sampleEmail.resolvedImageUrl,
    targetPath: params.targetPathOrUrl,
    targetUrl: sampleEmail.detailsUrl,
    totalSubscribers: params.recipients.length,
    triggeredBy: params.triggeredBy || 'auto_publish'
  });

  if (!campaignId) {
    return { triggered: false, reason: 'already_dispatched_for_content', sentCount: 0, failedCount: 0, skippedCount: 0 };
  }

  if (params.recipients.length === 0) {
    params.store.finalizeCampaign(campaignId, {
      totalSubscribers: 0,
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      status: 'no_subscribers',
      transportProvider: '',
      errorSummary: 'لا يوجد مشتركون نشطون في النشرة البريدية وقت النشر'
    });
    return { triggered: true, campaignId, sentCount: 0, failedCount: 0, skippedCount: 0 };
  }

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let providerUsed = '';
  let lastError = '';

  for (const recipient of params.recipients) {
    const email = normalizeSubscriberEmail(recipient.email);
    if (!isValidEmailAddress(email)) {
      skippedCount++;
      continue;
    }

    // Strict per-recipient idempotency guard: never send the same content twice to the same subscriber
    if (params.store.getDeliveryStatus(params.contentKey, email) === 'sent') {
      skippedCount++;
      continue;
    }

    const emailDoc = buildNewsletterCampaignEmail({
      contentType: params.contentType,
      badgeAr: params.badgeAr,
      titleAr: params.titleAr,
      summaryAr: params.summaryAr,
      imageUrl: params.imageUrl,
      targetPathOrUrl: params.targetPathOrUrl,
      siteOrigin: origin,
      unsubscribeToken: recipient.unsubscribeToken,
      subscriberName: recipient.fullName
    });

    const outcome = await params.sendEmail({
      to: email,
      subject: emailDoc.subject,
      html: emailDoc.html,
      text: emailDoc.text,
      unsubscribeUrl: emailDoc.unsubscribeUrl
    });

    providerUsed = outcome.provider || providerUsed;
    if (outcome.sent) {
      sentCount++;
      params.store.upsertDelivery({
        campaignId,
        subscriberId: recipient.id,
        subscriberEmail: email,
        contentKey: params.contentKey,
        subject: emailDoc.subject,
        status: 'sent',
        provider: outcome.provider,
        providerMessageId: outcome.messageId || '',
        errorMessage: ''
      });
    } else {
      failedCount++;
      lastError = outcome.errorMessage || lastError;
      params.store.upsertDelivery({
        campaignId,
        subscriberId: recipient.id,
        subscriberEmail: email,
        contentKey: params.contentKey,
        subject: emailDoc.subject,
        status: 'failed',
        provider: outcome.provider,
        providerMessageId: '',
        errorMessage: outcome.errorMessage || 'تعذر الإرسال البريدي'
      });
    }
  }

  const finalStatus =
    failedCount === 0 && sentCount > 0
      ? 'sent'
      : sentCount > 0
        ? 'partial'
        : providerUsed === 'unconfigured'
          ? 'unconfigured'
          : 'failed';

  params.store.finalizeCampaign(campaignId, {
    totalSubscribers: params.recipients.length,
    sentCount,
    failedCount,
    skippedCount,
    status: finalStatus,
    transportProvider: providerUsed,
    errorSummary: lastError
  });

  return { triggered: true, campaignId, sentCount, failedCount, skippedCount };
}
