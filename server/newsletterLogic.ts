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
  const defaultSenderEmail = OFFICIAL_SENDER_EMAIL;
  const defaultSenderName = OFFICIAL_SENDER_NAME;
  const brevoSenderEmail = String(env.BREVO_SENDER_EMAIL || '').trim() || defaultSenderEmail;
  const brevoSenderName = String(env.BREVO_SENDER_NAME || '').trim() || defaultSenderName;
  const formattedDefaultFrom = String(env.SMTP_FROM || '').trim() || `"${defaultSenderName}" <${defaultSenderEmail}>`;
  const bulkGuidanceAr =
    'يدعم البريد الرسمي generationdigitalsafe@gmail.com الإرسال المباشر عبر Brevo API (المفضل للإرسال الجماعي)، أو عبر Gmail SMTP / Gmail API OAuth2. يجب توثيق عنوان المرسل داخل حساب Brevo (Senders) ويمكن تعيين BREVO_SENDER_EMAIL في حال اختلافه مع بقاء Reply-To على generationdigitalsafe@gmail.com.';

  const preferredProvider = String(env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const hasGmailOAuth = Boolean(
    env.GMAIL_CLIENT_ID?.trim() && env.GMAIL_CLIENT_SECRET?.trim() && env.GMAIL_REFRESH_TOKEN?.trim()
  );
  const hasSmtp = Boolean(env.SMTP_HOST?.trim() && env.SMTP_USER?.trim() && env.SMTP_PASS?.trim());
  const hasGmailAppPass = Boolean(env.GMAIL_APP_PASSWORD?.trim());
  const hasResend = Boolean(env.RESEND_API_KEY?.trim());
  const hasBrevo = Boolean(env.BREVO_API_KEY?.trim());

  const brevoResult: EmailTransportStatus = {
    configured: true,
    mode: 'brevo',
    senderEmail: brevoSenderEmail,
    senderName: brevoSenderName,
    formattedFrom: `"${brevoSenderName}" <${brevoSenderEmail}>`,
    bulkGuidanceAr
  };

  if (preferredProvider === 'brevo' && hasBrevo) {
    return brevoResult;
  }

  if (hasGmailOAuth && preferredProvider !== 'brevo') {
    return {
      configured: true,
      mode: 'gmail_oauth2',
      senderEmail: defaultSenderEmail,
      senderName: defaultSenderName,
      formattedFrom: formattedDefaultFrom,
      bulkGuidanceAr
    };
  }

  if (hasSmtp && preferredProvider !== 'brevo') {
    return {
      configured: true,
      mode: 'smtp',
      senderEmail: defaultSenderEmail,
      senderName: defaultSenderName,
      formattedFrom: formattedDefaultFrom,
      bulkGuidanceAr
    };
  }

  if (hasGmailAppPass && preferredProvider !== 'brevo') {
    return {
      configured: true,
      mode: 'gmail_smtp',
      senderEmail: defaultSenderEmail,
      senderName: defaultSenderName,
      formattedFrom: formattedDefaultFrom,
      bulkGuidanceAr
    };
  }

  if (hasBrevo) {
    return brevoResult;
  }

  if (hasResend) {
    return {
      configured: true,
      mode: 'resend',
      senderEmail: defaultSenderEmail,
      senderName: defaultSenderName,
      formattedFrom: formattedDefaultFrom,
      bulkGuidanceAr
    };
  }

  return {
    configured: false,
    mode: 'unconfigured',
    senderEmail: defaultSenderEmail,
    senderName: defaultSenderName,
    formattedFrom: formattedDefaultFrom,
    bulkGuidanceAr
  };
}

export interface GmailSmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  encryption: 'STARTTLS' | 'SSL/TLS';
  user: string;
  from: string;
}

export function hasGmailAppPassword(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(String(env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim());
}

export function getGmailSmtpConfig(env: Record<string, string | undefined> = process.env): GmailSmtpConfig {
  const rawPort = Number(env.SMTP_PORT || 587);
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 587;
  const secure = port === 465;
  const requireTLS = !secure && port === 587;
  const user = OFFICIAL_SENDER_EMAIL;
  const from = `"${OFFICIAL_SENDER_NAME}" <${OFFICIAL_SENDER_EMAIL}>`;
  return {
    host: 'smtp.gmail.com',
    port,
    secure,
    requireTLS,
    encryption: secure ? 'SSL/TLS' : 'STARTTLS',
    user,
    from
  };
}

export function sanitizeSecretFromText(
  text: unknown,
  env: Record<string, string | undefined> = process.env
): string {
  let out = String(text ?? '');
  const secrets = [
    env.GMAIL_APP_PASSWORD,
    env.GMAIL_APP_PASSWORD ? env.GMAIL_APP_PASSWORD.replace(/\s+/g, '') : '',
    env.SMTP_PASS,
    env.RESEND_API_KEY,
    env.BREVO_API_KEY,
    env.GMAIL_CLIENT_SECRET,
    env.GMAIL_REFRESH_TOKEN
  ]
    .map((s) => String(s || '').trim())
    .filter((s) => s.length >= 4);

  for (const secret of secrets) {
    if (out.includes(secret)) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  return out.slice(0, 500);
}

export function formatSmtpErrorAr(
  err: any,
  env: Record<string, string | undefined> = process.env
): string {
  const rawMsg = sanitizeSecretFromText(err?.response || err?.message || String(err || ''), env);
  const code = String(err?.code || '').toUpperCase();
  const responseCode = Number(err?.responseCode || 0);

  if (code === 'MISSING_SECRET') {
    return 'متغير البيئة GMAIL_APP_PASSWORD غير مضبوط في أسرار الخادم (Server Secrets).';
  }
  if (
    code === 'EAUTH' ||
    responseCode === 535 ||
    responseCode === 534 ||
    /badcredentials|invalid login|username and password not accepted|application-specific password/i.test(rawMsg)
  ) {
    return `فشل تسجيل الدخول إلى Gmail SMTP: تأكد من تفعيل التحقق بخطوتين في حساب ${OFFICIAL_SENDER_EMAIL} واستخدام كلمة مرور تطبيق (App Password) صحيحة من 16 حرفًا في متغير GMAIL_APP_PASSWORD. (${code || responseCode || 'EAUTH'})`;
  }
  if (code === 'ETIMEDOUT' || code === 'ECONNECTION' || code === 'ECONNREFUSED' || code === 'ESOCKET' || code === 'ENOTFOUND') {
    return `تعذر الوصول إلى خادم smtp.gmail.com على المنفذ 587 (STARTTLS): تحقق من اتصال الشبكة أو صلاحيات المنفذ الصادر. (${code})`;
  }
  if (responseCode === 421 || responseCode === 454 || /too many|rate limit|quota/i.test(rawMsg)) {
    return `تم تجاوز حد الإرسال المؤقت أو اليومي لحساب Gmail؛ حاول مجددًا لاحقًا. (${responseCode || code || 'RATE_LIMIT'})`;
  }
  if (code === 'EENVELOPE' || responseCode === 550 || responseCode === 553 || /recipient.*rejected|invalid recipient/i.test(rawMsg)) {
    return `رفض خادم البريد عنوان المستلم: تحقق من صحة البريد الإلكتروني. (${responseCode || code || 'EENVELOPE'})`;
  }
  return rawMsg ? `خطأ في اتصال Gmail SMTP: ${rawMsg}` : 'حدث خطأ غير معروف أثناء الإرسال عبر Gmail SMTP.';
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
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:16px;background:#f8fafc;font-family:'IBM Plex Sans Arabic','Cairo',Arial,sans-serif;color:#0f172a;direction:rtl;">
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
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:16px;background:#f8fafc;font-family:'IBM Plex Sans Arabic','Cairo',Arial,sans-serif;color:#0f172a;direction:rtl;">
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

export function parseListSlugsJson(raw: unknown, fallback: string[] = ['gds-newsletter']): string[] {
  if (Array.isArray(raw)) {
    const cleaned = Array.from(
      new Set(
        raw
          .map((item) => String(item || '').trim().toLowerCase())
          .filter((slug) => /^[a-z0-9_-]{2,64}$/.test(slug))
      )
    );
    return cleaned.length > 0 ? cleaned : fallback;
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parseListSlugsJson(parsed, fallback);
      }
    } catch {
      const split = raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((slug) => /^[a-z0-9_-]{2,64}$/.test(slug));
      if (split.length > 0) return Array.from(new Set(split));
    }
  }
  return fallback;
}

export function sanitizeCampaignHtml(rawHtml: unknown): string {
  let html = String(rawHtml ?? '');
  // Remove dangerous tags completely along with their contents for script/style-less safety
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  html = html.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '');
  html = html.replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '');
  html = html.replace(/<embed\b[^>]*\/?>/gi, '');
  html = html.replace(/<\/?(?:form|input|button|textarea|select|meta|base|link)\b[^>]*>/gi, '');
  // Remove inline event handlers like onclick=..., onload=...
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Neutralize javascript:/vbscript:/data:text/html URLs in href/src
  html = html.replace(
    /((?:href|src)\s*=\s*["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)\s*:[^"']*(["'])/gi,
    '$1#$2'
  );
  return html.trim();
}

export function stripHtmlToText(html: unknown): string {
  return String(html ?? '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildManualNewsletterEmail(params: {
  subject: string;
  previewText?: string;
  bodyHtml: string;
  siteOrigin: string;
  unsubscribeToken: string;
  subscriberName?: string;
  logoUrl?: string;
  bannerImageUrl?: string;
  ctaText?: string;
  ctaUrl?: string;
  senderEmail?: string;
  senderName?: string;
}): {
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl: string;
} {
  const origin = resolveSafePublicOrigin(params.siteOrigin);
  const unsubscribeUrl = buildUnsubscribeUrl(origin, params.unsubscribeToken || 'preview');
  const senderEmail = String(params.senderEmail || OFFICIAL_SENDER_EMAIL).trim();
  const senderName = String(params.senderName || OFFICIAL_SENDER_NAME).trim();
  const cleanSubject = String(params.subject || 'نشرة بريدية من مبادرة جيل رقمي آمن').trim();
  const cleanPreview = String(params.previewText || '').trim();
  const resolvedLogo = toAbsoluteAssetUrl(params.logoUrl, origin);
  const resolvedBanner = toAbsoluteAssetUrl(params.bannerImageUrl, origin);
  const safeBody = sanitizeCampaignHtml(params.bodyHtml);
  const safeCtaText = String(params.ctaText || '').trim();
  const rawCtaUrl = String(params.ctaUrl || '').trim();
  const safeCtaUrl =
    rawCtaUrl && /^https?:\/\//i.test(rawCtaUrl)
      ? rawCtaUrl
      : rawCtaUrl.startsWith('/')
        ? `${origin}${rawCtaUrl}`
        : '';

  const previewSpan = cleanPreview
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escEmailHtml(cleanPreview)}</div>`
    : '';

  const greetingBlock = params.subscriberName?.trim()
    ? `<p style="margin:0 0 14px;font-size:15px;color:#334155;">أهلًا أ/ <strong>${escEmailHtml(params.subscriberName.trim())}</strong>،</p>`
    : '';

  const logoBlock = resolvedLogo
    ? `<img src="${escEmailHtml(resolvedLogo)}" alt="${escEmailHtml(senderName)}" style="height:44px;width:44px;border-radius:10px;object-fit:cover;border:1px solid rgba(255,255,255,0.2);" />`
    : '';

  const bannerBlock = resolvedBanner
    ? `<div style="margin:0 0 20px;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
         <img src="${escEmailHtml(resolvedBanner)}" alt="${escEmailHtml(cleanSubject)}" style="display:block;width:100%;max-height:320px;object-fit:cover;" />
       </div>`
    : '';

  const ctaBlock =
    safeCtaText && safeCtaUrl
      ? `<div style="margin:24px 0 8px;">
           <a href="${escEmailHtml(safeCtaUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:10px;font-size:14px;">${escEmailHtml(safeCtaText)}</a>
         </div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escEmailHtml(cleanSubject)}</title>
</head>
<body style="margin:0;padding:24px 12px;background:#f8fafc;font-family:'IBM Plex Sans Arabic','Cairo',Arial,sans-serif;color:#0f172a;direction:rtl;">
  ${previewSpan}
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,0.05);">
    <div style="background:#0a192f;color:#ffffff;padding:22px 26px;display:flex;align-items:center;gap:14px;">
      ${logoBlock}
      <div>
        <p style="margin:0 0 4px;font-size:12px;color:#38bdf8;font-weight:700;">${escEmailHtml(senderName)} | SAFE DIGITAL GENERATION</p>
        <h1 style="margin:0;font-size:20px;line-height:1.45;color:#ffffff;">${escEmailHtml(cleanSubject)}</h1>
      </div>
    </div>
    <div style="padding:26px;font-size:15px;line-height:1.85;color:#1e293b;">
      ${greetingBlock}
      ${bannerBlock}
      <div style="word-break:break-word;">${safeBody || '<p>لا يوجد محتوى نصي.</p>'}</div>
      ${ctaBlock}
    </div>
    <div style="padding:18px 26px;background:#f1f5f9;border-top:1px solid #e2e8f0;font-size:12px;color:#475569;line-height:1.75;">
      <p style="margin:0 0 6px;">مرسل من المنصة الرسمية لـ <strong>${escEmailHtml(senderName)}</strong> (${escEmailHtml(senderEmail)})</p>
      <p style="margin:0;">لا ترغب في تلقي النشرات البريدية مستقبلًا؟ <a href="${escEmailHtml(unsubscribeUrl)}" style="color:#1d4ed8;font-weight:700;">إلغاء الاشتراك بضغطة واحدة</a></p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    cleanSubject,
    cleanPreview ? cleanPreview : '',
    '',
    stripHtmlToText(safeBody),
    safeCtaText && safeCtaUrl ? `${safeCtaText}: ${safeCtaUrl}` : '',
    '',
    `${senderName} (${senderEmail})`,
    `إلغاء الاشتراك: ${unsubscribeUrl}`
  ]
    .filter(Boolean)
    .join('\n');

  return { subject: cleanSubject, html, text, unsubscribeUrl };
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
