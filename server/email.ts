import nodemailer from 'nodemailer';
import { db } from './db.ts';
import { sendBrevoTransactionalEmail } from './brevo.ts';
import { sendResendTransactionalEmail } from './resend.ts';
import {
  OFFICIAL_SENDER_EMAIL,
  OFFICIAL_SENDER_NAME,
  detectEmailTransportStatus,
  formatSmtpErrorAr,
  getGmailSmtpConfig,
  hasGmailAppPassword,
  sanitizeSecretFromText,
  type EmailTransportMode
} from './newsletterLogic.ts';

export { hasGmailAppPassword, getGmailSmtpConfig, sanitizeSecretFromText, formatSmtpErrorAr };

function escHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailSendOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
  category?: string;
  relatedRef?: string;
  replyTo?: string;
  headers?: Record<string, string>;
  forceProvider?: 'gmail_smtp' | 'smtp' | 'resend' | 'brevo';
}

export interface EmailSendResult {
  sent: boolean;
  deliveryStatus: 'sent' | 'logged_unconfigured' | 'failed';
  provider: EmailTransportMode;
  messageId?: string;
  errorMessage?: string;
}

export interface GmailSmtpStatusSnapshot {
  library: 'nodemailer';
  host: string;
  port: number;
  encryption: 'STARTTLS' | 'SSL/TLS';
  user: string;
  fromFormatted: string;
  passwordConfigured: boolean;
  ready: boolean;
  errorMessage: string;
}

export interface GmailSmtpVerifyResult extends GmailSmtpStatusSnapshot {
  ok: boolean;
  latencyMs?: number;
  errorCode?: string;
  message: string;
}

function createGmailSmtpTransporter() {
  const cfg = getGmailSmtpConfig();
  const pass = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim();
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    requireTLS: cfg.requireTLS,
    auth: {
      user: cfg.user,
      pass
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000
  });
}

export function getGmailSmtpStatusSnapshot(): GmailSmtpStatusSnapshot {
  const cfg = getGmailSmtpConfig();
  const passwordConfigured = hasGmailAppPassword();
  return {
    library: 'nodemailer',
    host: cfg.host,
    port: cfg.port,
    encryption: cfg.encryption,
    user: cfg.user,
    fromFormatted: cfg.from,
    passwordConfigured,
    ready: passwordConfigured,
    errorMessage: passwordConfigured
      ? ''
      : 'متغير البيئة GMAIL_APP_PASSWORD غير مضبوط في أسرار الخادم (Server Secrets).'
  };
}

export async function verifyGmailSmtpConnection(): Promise<GmailSmtpVerifyResult> {
  const status = getGmailSmtpStatusSnapshot();
  if (!status.passwordConfigured) {
    return {
      ...status,
      ok: false,
      errorCode: 'MISSING_SECRET',
      message: status.errorMessage
    };
  }
  const startedAt = Date.now();
  try {
    const transporter = createGmailSmtpTransporter();
    await transporter.verify();
    return {
      ...status,
      ok: true,
      latencyMs: Date.now() - startedAt,
      message: `تم الاتصال بنجاح بخادم ${status.host} (المنفذ ${status.port} - ${status.encryption}) والتحقق من حساب ${status.user} ✓`
    };
  } catch (err: any) {
    const errMsg = formatSmtpErrorAr(err);
    const errorCode = String(err?.code || err?.responseCode || 'SMTP_ERROR');
    console.error('Gmail SMTP verify error:', errorCode, errMsg);
    return {
      ...status,
      ok: false,
      ready: false,
      latencyMs: Date.now() - startedAt,
      errorCode,
      errorMessage: errMsg,
      message: errMsg
    };
  }
}

export function isSmtpConfigured(): boolean {
  return detectEmailTransportStatus().configured;
}

export function getOfficialAdminAlertEmail(): string {
  if (process.env.ADMIN_ALERT_EMAIL?.trim()) {
    return process.env.ADMIN_ALERT_EMAIL.trim();
  }
  try {
    const adminRow = db
      .prepare("SELECT value FROM settings WHERE key = 'admin_notification_email'")
      .get() as { value?: string } | undefined;
    if (adminRow?.value?.trim()) return adminRow.value.trim();
    const row = db.prepare("SELECT value FROM settings WHERE key = 'email'").get() as { value?: string } | undefined;
    if (row?.value?.trim()) return row.value.trim();
  } catch {
    // ignore fallback
  }
  return OFFICIAL_SENDER_EMAIL;
}

export function getOfficialSupportEmail(): string {
  try {
    const supportRow = db
      .prepare("SELECT value FROM settings WHERE key = 'support_email'")
      .get() as { value?: string } | undefined;
    if (supportRow?.value?.trim()) return supportRow.value.trim();
    const row = db.prepare("SELECT value FROM settings WHERE key = 'email'").get() as { value?: string } | undefined;
    if (row?.value?.trim()) return row.value.trim();
  } catch {
    // ignore fallback
  }
  return OFFICIAL_SENDER_EMAIL;
}

function recordEmailLog(opts: {
  recipientEmail: string;
  subject: string;
  bodyPreview: string;
  category: string;
  relatedRef: string;
  deliveryStatus: string;
  errorMessage?: string;
}) {
  try {
    db.prepare(
      `INSERT INTO email_logs (
        recipient_email, subject, body_preview, category, related_ref, delivery_status, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      opts.recipientEmail,
      opts.subject,
      opts.bodyPreview.slice(0, 600),
      opts.category,
      opts.relatedRef,
      opts.deliveryStatus,
      sanitizeSecretFromText(opts.errorMessage || '')
    );
  } catch (err) {
    console.error('email_logs write error:', err);
  }
}

export async function sendTransactionalEmail(opts: EmailSendOptions): Promise<EmailSendResult> {
  const recipient = String(opts.to || '').trim().toLowerCase();
  if (!recipient || !recipient.includes('@')) {
    return {
      sent: false,
      deliveryStatus: 'failed',
      provider: 'unconfigured',
      errorMessage: 'عنوان البريد الإلكتروني للمستلم غير صحيح.'
    };
  }

  const category = opts.category || 'general';
  const relatedRef = opts.relatedRef || '';
  const transportStatus = detectEmailTransportStatus();
  const effectiveMode: EmailTransportMode = opts.forceProvider || transportStatus.mode;
  const fromAddress =
    effectiveMode === 'gmail_smtp' ? getGmailSmtpConfig().from : transportStatus.formattedFrom;
  const replyTo = opts.replyTo?.trim() || OFFICIAL_SENDER_EMAIL;

  if (effectiveMode === 'gmail_smtp' && !hasGmailAppPassword()) {
    const missingMsg = formatSmtpErrorAr({ code: 'MISSING_SECRET' });
    recordEmailLog({
      recipientEmail: recipient,
      subject: opts.subject,
      bodyPreview: opts.text,
      category,
      relatedRef,
      deliveryStatus: 'failed',
      errorMessage: missingMsg
    });
    return {
      sent: false,
      deliveryStatus: 'failed',
      provider: 'gmail_smtp',
      errorMessage: missingMsg
    };
  }

  if (!opts.forceProvider && !transportStatus.configured) {
    const unconfiguredMsg =
      'إعدادات خادم البريد (GMAIL_APP_PASSWORD / SMTP / Gmail API OAuth2 / RESEND_API_KEY / BREVO_API_KEY) غير مهيأة في متغيرات البيئة على الخادم.';
    recordEmailLog({
      recipientEmail: recipient,
      subject: opts.subject,
      bodyPreview: opts.text,
      category,
      relatedRef,
      deliveryStatus: 'logged_unconfigured',
      errorMessage: unconfiguredMsg
    });
    return {
      sent: false,
      deliveryStatus: 'logged_unconfigured',
      provider: 'unconfigured',
      errorMessage: unconfiguredMsg
    };
  }

  try {
    let messageId = '';

    if (effectiveMode === 'gmail_oauth2') {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          type: 'OAuth2',
          user: process.env.SMTP_USER?.trim() || OFFICIAL_SENDER_EMAIL,
          clientId: process.env.GMAIL_CLIENT_ID!.trim(),
          clientSecret: process.env.GMAIL_CLIENT_SECRET!.trim(),
          refreshToken: process.env.GMAIL_REFRESH_TOKEN!.trim()
        }
      });
      const info = await transporter.sendMail({
        from: fromAddress,
        replyTo,
        to: recipient,
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
        headers: opts.headers
      });
      messageId = String(info?.messageId || '');
    } else if (effectiveMode === 'gmail_smtp') {
      const transporter = createGmailSmtpTransporter();
      const info = await transporter.sendMail({
        from: fromAddress,
        replyTo,
        to: recipient,
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
        headers: opts.headers
      });
      messageId = String(info?.messageId || '');
    } else if (effectiveMode === 'smtp') {
      const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
      const port = Number(process.env.SMTP_PORT || 587);
      const secure =
        process.env.SMTP_SECURE === 'true' ||
        process.env.SMTP_SECURE === '1' ||
        port === 465;
      const user = process.env.SMTP_USER?.trim() || OFFICIAL_SENDER_EMAIL;
      const pass = String(process.env.SMTP_PASS || '').trim();
      if (!pass) {
        throw new Error('متغير SMTP_PASS غير مضبوط في متغيرات البيئة على الخادم.');
      }

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        requireTLS: !secure && port === 587,
        auth: { user, pass },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 20000
      });

      const info = await transporter.sendMail({
        from: fromAddress,
        replyTo,
        to: recipient,
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
        headers: opts.headers
      });
      messageId = String(info?.messageId || '');
    } else if (effectiveMode === 'resend') {
      const resendRes = await sendResendTransactionalEmail({
        to: recipient,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
        replyTo,
        headers: opts.headers,
        category,
        relatedRef
      });
      if (!resendRes.sent) {
        throw new Error(resendRes.errorMessage || 'تعذر الإرسال عبر Resend');
      }
      messageId = String(resendRes.messageId || '');
    } else if (effectiveMode === 'brevo') {
      const brevoRes = await sendBrevoTransactionalEmail({
        to: recipient,
        subject: opts.subject,
        htmlContent: opts.html,
        textContent: opts.text,
        replyTo,
        tags: category ? [category] : undefined
      });
      if (!brevoRes.sent) {
        throw new Error(brevoRes.errorMessage || 'تعذر الإرسال عبر Brevo');
      }
      messageId = String(brevoRes.messageId || '');
    }

    recordEmailLog({
      recipientEmail: recipient,
      subject: opts.subject,
      bodyPreview: opts.text,
      category,
      relatedRef,
      deliveryStatus: 'sent'
    });
    return {
      sent: true,
      deliveryStatus: 'sent',
      provider: effectiveMode,
      messageId
    };
  } catch (err: any) {
    const errMsg =
      effectiveMode === 'gmail_smtp' || effectiveMode === 'smtp'
        ? formatSmtpErrorAr(err)
        : sanitizeSecretFromText(err?.message || 'Email dispatch error');
    console.error('Email dispatch error:', errMsg);
    recordEmailLog({
      recipientEmail: recipient,
      subject: opts.subject,
      bodyPreview: opts.text,
      category,
      relatedRef,
      deliveryStatus: 'failed',
      errorMessage: errMsg
    });
    return {
      sent: false,
      deliveryStatus: 'failed',
      provider: effectiveMode,
      errorMessage: errMsg
    };
  }
}

function wrapRtlEmailHtml(title: string, contentHtml: string): string {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:'IBM Plex Sans Arabic','Cairo',Arial,sans-serif;color:#0f172a;direction:rtl;">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:#0a192f;color:#ffffff;padding:24px 28px;">
      <p style="margin:0 0 6px;font-size:12px;color:#38bdf8;font-weight:700;">مبادرة جيل رقمي آمن | SAFE DIGITAL GENERATION</p>
      <h1 style="margin:0;font-size:20px;line-height:1.4;">${escHtml(title)}</h1>
    </div>
    <div style="padding:26px 28px;font-size:15px;line-height:1.8;color:#1e293b;">
      ${contentHtml}
    </div>
    <div style="padding:16px 28px;background:#f1f5f9;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
      هذا البريد مرسل تلقائيًا من المنصة الرسمية لمبادرة جيل رقمي آمن — SAFE DIGITAL GENERATION.<br />
      للدعم والتواصل الرسمي: <a href="mailto:${escHtml(getOfficialSupportEmail())}" style="color:#0E877F;text-decoration:none;font-weight:700;">${escHtml(getOfficialSupportEmail())}</a>
    </div>
  </div>
</body>
</html>`;
}

export async function sendMembershipApplicationAdminNotification(params: {
  applicationNumber: string;
  applicantName: string;
  applicantEmail: string;
  governorate: string;
  committeeName?: string;
  nationalIdMasked: string;
  idVerificationStatus: string;
}): Promise<EmailSendResult> {
  const adminEmail = getOfficialAdminAlertEmail();
  const supportEmail = getOfficialSupportEmail();
  const subject = `طلب انضمام جديد: ${params.applicationNumber}`;
  const html = wrapRtlEmailHtml(
    'طلب انضمام / عضوية جديد للمراجعة',
    `<p>تم تسجيل طلب انضمام جديد على منصة مبادرة جيل رقمي آمن — SAFE DIGITAL GENERATION:</p>
     <ul style="padding-right:18px;margin:14px 0;">
       <li><strong>رقم الطلب:</strong> ${escHtml(params.applicationNumber)}</li>
       <li><strong>الاسم الكامل:</strong> ${escHtml(params.applicantName)}</li>
       <li><strong>البريد الإلكتروني:</strong> ${escHtml(params.applicantEmail)}</li>
       <li><strong>المحافظة:</strong> ${escHtml(params.governorate || '—')}</li>
       <li><strong>اللجنة المفضلة:</strong> ${escHtml(params.committeeName || '—')}</li>
       <li><strong>الرقم القومي (مخفي جزئيًا):</strong> <span dir="ltr">${escHtml(params.nationalIdMasked)}</span></li>
       <li><strong>حالة فحص الهوية المبدئي:</strong> ${escHtml(params.idVerificationStatus)}</li>
     </ul>
     <p style="font-size:13px;color:#475569;">لا يتضمن هذا التنبيه أي بيانات حساسة كاملة أو كلمات مرور أو صور مستندات. يرجى مراجعة الطلب والصور المشفرة من لوحة الإدارة داخل قسم الطلبات ومراجعة الهوية.</p>`
  );
  const text = `طلب انضمام جديد رقم ${params.applicationNumber} — الاسم: ${params.applicantName} — البريد: ${params.applicantEmail} — المحافظة: ${params.governorate || '-'} — اللجنة: ${params.committeeName || '-'} — الرقم القومي المخفي: ${params.nationalIdMasked}. يرجى المراجعة من لوحة الإدارة.`;

  return sendTransactionalEmail({
    to: adminEmail,
    replyTo: supportEmail,
    subject,
    html,
    text,
    category: 'membership_application_admin_alert',
    relatedRef: params.applicationNumber
  });
}

export async function sendTrainerApplicationReceivedEmails(params: {
  applicantName: string;
  applicantEmail: string;
  applicationNumber: string;
  mainSpecialization: string;
  governorate: string;
  phone: string;
  proposedProgramTitle: string;
}): Promise<void> {
  const applicantSubject = `تأكيد استلام طلب الانضمام لفريق المدربين (${params.applicationNumber}) — مبادرة جيل رقمي آمن`;
  const applicantHtml = wrapRtlEmailHtml(
    'تم استلام طلب الانضمام لفريق المدربين المعتمدين',
    `<p>أهلًا أ/ <strong>${escHtml(params.applicantName)}</strong>،</p>
     <p>تم استلام طلبكم للانضمام إلى فريق المدربين المعتمدين بمبادرة جيل رقمي آمن بنجاح، وحُفظ برقم مرجعي:</p>
     <p style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:12px 16px;font-weight:700;color:#0a192f;text-align:center;">
       ${escHtml(params.applicationNumber)}
     </p>
     <p><strong>التخصص التدريبي الرئيسي:</strong> ${escHtml(params.mainSpecialization)}</p>
     <p><strong>الحالة الحالية:</strong> طلب جديد (بانتظار مراجعة لجنة الاعتماد والتدريب).</p>
     <p>سيتم فحص المؤهلات والخبرات والمستندات المرفقة، وإشعاركم بالبريد الإلكتروني بكل تحديث يطرأ على حالة الطلب.</p>`
  );
  const applicantText = `أهلًا ${params.applicantName}، تم استلام طلبكم للانضمام لفريق المدربين برقم مرجعي ${params.applicationNumber} في تخصص ${params.mainSpecialization}. الحالة الحالية: طلب جديد قيد المراجعة.`;

  await sendTransactionalEmail({
    to: params.applicantEmail,
    subject: applicantSubject,
    html: applicantHtml,
    text: applicantText,
    category: 'trainer_application_received',
    relatedRef: params.applicationNumber
  });

  const adminEmail = getOfficialAdminAlertEmail();
  const adminSubject = `طلب مدرب جديد: ${params.applicantName} (${params.applicationNumber})`;
  const adminHtml = wrapRtlEmailHtml(
    'تنبيه إداري: طلب انضمام جديد لفريق المدربين',
    `<p>تقدم مدرب جديد بطلب للانضمام إلى فريق المدربين المعتمدين:</p>
     <ul style="padding-right:18px;">
       <li><strong>الاسم:</strong> ${escHtml(params.applicantName)}</li>
       <li><strong>الرقم المرجعي:</strong> ${escHtml(params.applicationNumber)}</li>
       <li><strong>التخصص الرئيسي:</strong> ${escHtml(params.mainSpecialization)}</li>
       <li><strong>المحافظة:</strong> ${escHtml(params.governorate)}</li>
       <li><strong>الهاتف:</strong> ${escHtml(params.phone)}</li>
       <li><strong>البريد:</strong> ${escHtml(params.applicantEmail)}</li>
       <li><strong>البرنامج المقترح:</strong> ${escHtml(params.proposedProgramTitle)}</li>
     </ul>
     <p>يرجى الدخول إلى لوحة الإدارة ← قسم «إدارة المدربين» لمراجعة الطلب والمستندات.</p>`
  );
  const adminText = `طلب مدرب جديد رقم ${params.applicationNumber}: ${params.applicantName} — التخصص: ${params.mainSpecialization} — المحافظة: ${params.governorate} — الهاتف: ${params.phone}.`;

  await sendTransactionalEmail({
    to: adminEmail,
    subject: adminSubject,
    html: adminHtml,
    text: adminText,
    category: 'trainer_admin_alert',
    relatedRef: params.applicationNumber
  });
}

const STATUS_LABELS_AR: Record<string, string> = {
  new: 'طلب جديد',
  under_review: 'قيد المراجعة',
  needs_info: 'مطلوب استكمال بيانات',
  interview: 'مقابلة أو تقييم فني',
  preliminary_approval: 'قبول مبدئي',
  approved: 'معتمد',
  rejected: 'مرفوض'
};

export async function sendTrainerStatusUpdateEmail(params: {
  applicantName: string;
  applicantEmail: string;
  applicationNumber: string;
  newStatus: string;
  adminNotes?: string;
  interviewNotes?: string;
  trainerNumber?: string;
  cardNumber?: string;
  accreditingBody?: string;
}): Promise<EmailSendResult> {
  const statusLabel = STATUS_LABELS_AR[params.newStatus] || params.newStatus;
  let subject = `تحديث حالة طلب المدرب (${params.applicationNumber}): ${statusLabel}`;
  let extraBlock = '';

  if (params.newStatus === 'approved' && params.trainerNumber) {
    subject = `مبارك! تم اعتمادكم ضمن فريق المدربين المعتمدين (${params.trainerNumber}) — مبادرة جيل رقمي آمن`;
    extraBlock = `
      <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:16px;margin:14px 0;">
        <p style="margin:0 0 8px;font-weight:700;color:#065f46;">بيانات الاعتماد الإلكتروني:</p>
        <p style="margin:4px 0;"><strong>رقم المدرب المعتمد:</strong> ${escHtml(params.trainerNumber)}</p>
        ${params.cardNumber ? `<p style="margin:4px 0;"><strong>رقم بطاقة المدرب:</strong> ${escHtml(params.cardNumber)}</p>` : ''}
        <p style="margin:4px 0;"><strong>جهة الاعتماد:</strong> ${escHtml(params.accreditingBody || 'لجنة الاعتماد والتدريب — مبادرة جيل رقمي آمن')}</p>
      </div>`;
  } else if (params.newStatus === 'needs_info') {
    subject = `مطلوب استكمال بيانات طلب المدرب (${params.applicationNumber}) — مبادرة جيل رقمي آمن`;
  } else if (params.newStatus === 'interview') {
    subject = `دعوة لمقابلة وتقييم فني — طلب المدرب (${params.applicationNumber})`;
  }

  const notesHtml = params.adminNotes?.trim()
    ? `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:14px;margin-top:12px;">
         <p style="margin:0 0 6px;font-weight:700;">ملاحظات / تعليمات لجنة المراجعة:</p>
         <p style="margin:0;white-space:pre-line;">${escHtml(params.adminNotes)}</p>
       </div>`
    : '';

  const interviewHtml = params.interviewNotes?.trim()
    ? `<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px;margin-top:12px;">
         <p style="margin:0 0 6px;font-weight:700;color:#1e3a8a;">تفاصيل المقابلة / التقييم الفني:</p>
         <p style="margin:0;white-space:pre-line;">${escHtml(params.interviewNotes)}</p>
       </div>`
    : '';

  const html = wrapRtlEmailHtml(
    `تحديث حالة طلب المدرب — ${statusLabel}`,
    `<p>أهلًا أ/ <strong>${escHtml(params.applicantName)}</strong>،</p>
     <p>تم تحديث حالة طلبكم للانضمام إلى فريق المدربين المعتمدين رقم <strong>${escHtml(params.applicationNumber)}</strong> إلى:</p>
     <p style="font-size:17px;font-weight:800;color:#0a192f;">${escHtml(statusLabel)}</p>
     ${extraBlock}
     ${notesHtml}
     ${interviewHtml}`
  );

  const text = `أهلًا ${params.applicantName}، تم تحديث حالة طلب المدرب (${params.applicationNumber}) إلى: ${statusLabel}.${
    params.trainerNumber ? ` رقم المدرب: ${params.trainerNumber}.` : ''
  }${params.adminNotes ? ` ملاحظات: ${params.adminNotes}` : ''}`;

  return sendTransactionalEmail({
    to: params.applicantEmail,
    subject,
    html,
    text,
    category: `trainer_status_${params.newStatus}`,
    relatedRef: params.applicationNumber
  });
}
