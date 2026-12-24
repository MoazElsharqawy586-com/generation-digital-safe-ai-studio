import nodemailer from 'nodemailer';
import { db } from './db.ts';
import {
  OFFICIAL_SENDER_EMAIL,
  OFFICIAL_SENDER_NAME,
  detectEmailTransportStatus,
  getGmailSmtpConfig,
  hasGmailAppPassword,
  type EmailTransportMode
} from './newsletterLogic.ts';

export { hasGmailAppPassword };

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
  forceProvider?: EmailTransportMode;
}

export interface EmailSendResult {
  sent: boolean;
  deliveryStatus: 'sent' | 'logged_unconfigured' | 'failed';
  provider: EmailTransportMode;
  messageId?: string;
  errorMessage?: string;
}

export function isSmtpConfigured(): boolean {
  return detectEmailTransportStatus().configured;
}

export function getGmailSmtpStatusSnapshot() {
  const cfg = getGmailSmtpConfig();
  const appPasswordConfigured = hasGmailAppPassword();
  return {
    configured: appPasswordConfigured,
    appPasswordConfigured,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    requireTLS: cfg.requireTLS,
    encryption: cfg.encryption,
    user: cfg.user,
    from: cfg.from,
    senderEmail: OFFICIAL_SENDER_EMAIL,
    senderName: OFFICIAL_SENDER_NAME
  };
}

export function getOfficialAdminAlertEmail(): string {
  if (process.env.ADMIN_ALERT_EMAIL?.trim()) {
    return process.env.ADMIN_ALERT_EMAIL.trim();
  }
  try {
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
      opts.errorMessage || ''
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
      errorMessage: 'Invalid recipient email'
    };
  }

  const category = opts.category || 'general';
  const relatedRef = opts.relatedRef || '';
  const detectedStatus = detectEmailTransportStatus();
  const transportStatus =
    opts.forceProvider === 'gmail_smtp'
      ? {
          ...detectedStatus,
          configured: hasGmailAppPassword(),
          mode: (hasGmailAppPassword() ? 'gmail_smtp' : 'unconfigured') as EmailTransportMode,
          senderEmail: OFFICIAL_SENDER_EMAIL,
          senderName: OFFICIAL_SENDER_NAME,
          formattedFrom: getGmailSmtpConfig().from
        }
      : detectedStatus;
  const fromAddress = transportStatus.formattedFrom;
  const replyTo = opts.replyTo?.trim() || OFFICIAL_SENDER_EMAIL;

  if (!transportStatus.configured) {
    const unconfiguredMsg =
      opts.forceProvider === 'gmail_smtp'
        ? 'متغير البيئة GMAIL_APP_PASSWORD غير مضبوط في أسرار الخادم (Server Secrets).'
        : 'إعدادات خادم البريد (SMTP / Gmail API OAuth2 / GMAIL_APP_PASSWORD / RESEND_API_KEY / BREVO_API_KEY) غير مهيأة في متغيرات البيئة على الخادم.';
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

    if (transportStatus.mode === 'gmail_oauth2') {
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
    } else if (transportStatus.mode === 'smtp' || transportStatus.mode === 'gmail_smtp') {
      const gmailCfg = transportStatus.mode === 'gmail_smtp' ? getGmailSmtpConfig() : null;
      const host = gmailCfg ? gmailCfg.host : process.env.SMTP_HOST!.trim();
      const port = gmailCfg ? gmailCfg.port : Number(process.env.SMTP_PORT || 587);
      const secure = gmailCfg
        ? gmailCfg.secure
        : process.env.SMTP_SECURE === 'true' ||
          process.env.SMTP_SECURE === '1' ||
          port === 465;
      const user = gmailCfg ? gmailCfg.user : process.env.SMTP_USER?.trim() || OFFICIAL_SENDER_EMAIL;
      const pass = gmailCfg
        ? String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim()
        : process.env.SMTP_PASS!.trim();

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass }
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
    } else if (transportStatus.mode === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromAddress,
          reply_to: replyTo,
          to: [recipient],
          subject: opts.subject,
          html: opts.html,
          text: opts.text,
          headers: opts.headers
        })
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || `Resend HTTP ${res.status}`);
      }
      messageId = String(data?.id || '');
    } else if (transportStatus.mode === 'brevo') {
      const brevoPayload: Record<string, any> = {
        sender: {
          name: transportStatus.senderName || OFFICIAL_SENDER_NAME,
          email: transportStatus.senderEmail || OFFICIAL_SENDER_EMAIL
        },
        replyTo: {
          name: OFFICIAL_SENDER_NAME,
          email: replyTo
        },
        to: [{ email: recipient }],
        subject: opts.subject,
        htmlContent: opts.html,
        textContent: opts.text
      };
      if (opts.headers && Object.keys(opts.headers).length > 0) {
        brevoPayload.headers = opts.headers;
      }

      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'api-key': process.env.BREVO_API_KEY!.trim(),
          'content-type': 'application/json'
        },
        body: JSON.stringify(brevoPayload)
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = [data?.code, data?.message].filter(Boolean).join(': ');
        throw new Error(detail ? `Brevo HTTP ${res.status} (${detail})` : `Brevo HTTP ${res.status}`);
      }
      messageId = String(data?.messageId || '');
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
      provider: transportStatus.mode,
      messageId
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Email dispatch error';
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
      provider: transportStatus.mode,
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
      هذا البريد مرسل تلقائيًا من المنصة الرسمية لمبادرة جيل رقمي آمن — لجنة الاعتماد والتدريب.
    </div>
  </div>
</body>
</html>`;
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
