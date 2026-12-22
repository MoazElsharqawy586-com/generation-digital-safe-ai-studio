import { Resend } from 'resend';
import { db } from './db.ts';
import { OFFICIAL_SENDER_EMAIL, OFFICIAL_SENDER_NAME } from './newsletterLogic.ts';

export interface ResendDomainInfo {
  id: string;
  name: string;
  status: string;
  region: string;
}

export interface ResendStatusSnapshot {
  sdk: string;
  apiKeyConfigured: boolean;
  connected: boolean;
  permissionScope: 'full_access' | 'sending_only' | 'unconfigured';
  domains: ResendDomainInfo[];
  hasVerifiedDomain: boolean;
  verifiedDomainName: string;
  effectiveFromEmail: string;
  effectiveFromName: string;
  formattedFrom: string;
  replyToEmail: string;
  usingSandboxSender: boolean;
  errorMessage: string;
}

const PUBLIC_FREE_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'icloud.com'
]);

export function getResendApiKey(): string {
  return String(process.env.RESEND_API_KEY || '').trim();
}

export function hasResendApiKey(): boolean {
  return Boolean(getResendApiKey());
}

export function getResendClient(): Resend | null {
  const apiKey = getResendApiKey();
  if (!apiKey) return null;
  return new Resend(apiKey);
}

function isFreeConsumerEmail(email: string): boolean {
  const domain = String(email || '').trim().toLowerCase().split('@')[1] || '';
  return !domain || PUBLIC_FREE_DOMAINS.has(domain);
}

function sanitizeResendTagValue(val: string): string {
  const cleaned = String(val || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || 'general';
}

export async function resolveResendSenderIdentity(client?: Resend | null): Promise<{
  email: string;
  name: string;
  formattedFrom: string;
  replyTo: string;
  usingSandboxSender: boolean;
  domains: ResendDomainInfo[];
  hasVerifiedDomain: boolean;
  verifiedDomainName: string;
  domainsError: string;
}> {
  const envEmail = String(process.env.RESEND_FROM_EMAIL || '').trim();
  const envName = String(process.env.RESEND_FROM_NAME || '').trim();

  let dbSenderEmail = '';
  let dbSenderName = '';
  try {
    const rows = db
      .prepare("SELECT key, value FROM settings WHERE key IN ('newsletter_sender_email', 'newsletter_sender_name', 'site_name_ar')")
      .all() as { key: string; value: string }[];
    const map = new Map(rows.map((r) => [r.key, r.value]));
    dbSenderEmail = String(map.get('newsletter_sender_email') || '').trim();
    dbSenderName = String(map.get('newsletter_sender_name') || map.get('site_name_ar') || '').trim();
  } catch {
    // ignore if settings table isn't ready
  }

  const name = envName || dbSenderName || OFFICIAL_SENDER_NAME;
  const replyTo = dbSenderEmail || OFFICIAL_SENDER_EMAIL;

  let domains: ResendDomainInfo[] = [];
  let domainsError = '';
  const activeClient = client ?? getResendClient();
  if (activeClient) {
    try {
      const domResp = await activeClient.domains.list();
      if (domResp.error) {
        domainsError = domResp.error.message || 'تعذر قراءة قائمة النطاقات من Resend';
      } else if (Array.isArray(domResp.data?.data)) {
        domains = domResp.data.data.map((d) => ({
          id: String(d.id),
          name: String(d.name),
          status: String(d.status),
          region: String(d.region || '')
        }));
      }
    } catch (err: any) {
      domainsError = err?.message || 'تعذر الاتصال بخدمة Resend';
    }
  }

  const verifiedDomain = domains.find((d) => d.status === 'verified');
  let email = '';
  let usingSandboxSender = false;

  if (envEmail && !isFreeConsumerEmail(envEmail)) {
    email = envEmail;
  } else if (dbSenderEmail && !isFreeConsumerEmail(dbSenderEmail)) {
    email = dbSenderEmail;
  } else if (verifiedDomain?.name) {
    email = `news@${verifiedDomain.name}`;
  } else {
    email = 'onboarding@resend.dev';
    usingSandboxSender = true;
  }

  const safeDisplayName = name.replace(/"/g, '').trim() || OFFICIAL_SENDER_NAME;
  const formattedFrom = `"${safeDisplayName}" <${email}>`;

  return {
    email,
    name: safeDisplayName,
    formattedFrom,
    replyTo,
    usingSandboxSender,
    domains,
    hasVerifiedDomain: Boolean(verifiedDomain),
    verifiedDomainName: verifiedDomain?.name || '',
    domainsError
  };
}

export async function getResendStatusSnapshot(): Promise<ResendStatusSnapshot> {
  const apiKeyConfigured = hasResendApiKey();
  if (!apiKeyConfigured) {
    return {
      sdk: 'resend',
      apiKeyConfigured: false,
      connected: false,
      permissionScope: 'unconfigured',
      domains: [],
      hasVerifiedDomain: false,
      verifiedDomainName: '',
      effectiveFromEmail: 'onboarding@resend.dev',
      effectiveFromName: OFFICIAL_SENDER_NAME,
      formattedFrom: `"${OFFICIAL_SENDER_NAME}" <onboarding@resend.dev>`,
      replyToEmail: OFFICIAL_SENDER_EMAIL,
      usingSandboxSender: true,
      errorMessage: 'لم يتم ضبط المتغير البيئي RESEND_API_KEY في Secrets على الخادم بعد.'
    };
  }

  const client = getResendClient();
  const sender = await resolveResendSenderIdentity(client);
  const isSendingOnly = /restricted to only send emails/i.test(sender.domainsError);
  const connected = Boolean(client && (!sender.domainsError || isSendingOnly));

  return {
    sdk: 'resend',
    apiKeyConfigured: true,
    connected,
    permissionScope: isSendingOnly ? 'sending_only' : 'full_access',
    domains: sender.domains,
    hasVerifiedDomain: sender.hasVerifiedDomain,
    verifiedDomainName: sender.verifiedDomainName,
    effectiveFromEmail: sender.email,
    effectiveFromName: sender.name,
    formattedFrom: sender.formattedFrom,
    replyToEmail: sender.replyTo,
    usingSandboxSender: sender.usingSandboxSender,
    errorMessage: isSendingOnly ? '' : sender.domainsError
  };
}

export async function sendResendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
  category?: string;
  relatedRef?: string;
  scheduledAt?: string;
  idempotencyKey?: string;
}): Promise<{ sent: boolean; scheduled?: boolean; messageId?: string; errorMessage?: string }> {
  const client = getResendClient();
  if (!client) {
    return { sent: false, errorMessage: 'مفتاح RESEND_API_KEY غير مضبوط في Secrets على الخادم.' };
  }

  try {
    const sender = await resolveResendSenderIdentity(client);
    const payload: any = {
      from: sender.formattedFrom,
      to: [params.to],
      replyTo: params.replyTo?.trim() || sender.replyTo || OFFICIAL_SENDER_EMAIL,
      subject: params.subject,
      html: params.html,
      text: params.text,
      tags: [
        { name: 'category', value: sanitizeResendTagValue(params.category || 'newsletter') },
        ...(params.relatedRef
          ? [{ name: 'ref', value: sanitizeResendTagValue(params.relatedRef) }]
          : [])
      ]
    };

    if (params.headers && Object.keys(params.headers).length > 0) {
      payload.headers = params.headers;
    }

    if (params.scheduledAt) {
      payload.scheduledAt = params.scheduledAt;
    }

    const requestOptions = params.idempotencyKey
      ? { idempotencyKey: params.idempotencyKey.slice(0, 256) }
      : undefined;

    const resp = await client.emails.send(payload, requestOptions);

    if (resp.error) {
      const rawMsg = resp.error.message || 'تعذر الإرسال عبر Resend';
      const friendlyMsg =
        /domain is not verified|only send testing emails to your own email address/i.test(rawMsg)
          ? `${rawMsg} — ملاحظة: يتطلب الإرسال لجميع المشتركين عبر Resend توثيق نطاقك (Domain) وضبط RESEND_FROM_EMAIL ببريد تابع للنطاق الموثق.`
          : rawMsg;
      return { sent: false, errorMessage: friendlyMsg };
    }

    const emailId = String(resp.data?.id || '').trim();
    if (!emailId) {
      return { sent: false, errorMessage: 'لم يُرجع خادم Resend معرّف رسالة صالحًا.' };
    }

    return {
      sent: true,
      scheduled: Boolean(params.scheduledAt),
      messageId: emailId
    };
  } catch (err: any) {
    return {
      sent: false,
      errorMessage: err?.message || 'حدث خطأ غير متوقع أثناء الاتصال بخدمة Resend.'
    };
  }
}

export async function fetchResendEmailDeliveryStatus(emailId: string): Promise<{
  ok: boolean;
  lastEvent?: string;
  scheduledAt?: string | null;
  errorMessage?: string;
}> {
  const cleanId = String(emailId || '').trim();
  if (!cleanId) return { ok: false, errorMessage: 'معرف الرسالة غير موجود.' };
  const client = getResendClient();
  if (!client) return { ok: false, errorMessage: 'RESEND_API_KEY غير مضبوط.' };

  try {
    const resp = await client.emails.get(cleanId);
    if (resp.error) {
      return { ok: false, errorMessage: resp.error.message };
    }
    return {
      ok: true,
      lastEvent: String(resp.data?.last_event || ''),
      scheduledAt: resp.data?.scheduled_at || null
    };
  } catch (err: any) {
    return { ok: false, errorMessage: err?.message || 'تعذر الاستعلام عن حالة الرسالة في Resend.' };
  }
}
