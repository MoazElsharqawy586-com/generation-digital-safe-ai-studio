import { db } from './db.ts';

export interface WhatsappCloudStatus {
  configured: boolean;
  hasToken: boolean;
  hasPhoneNumberId: boolean;
  apiVersion: string;
}

export function normalizeWhatsappE164(raw: string): string {
  const digitsOnly = String(raw || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\d+]/g, '')
    .trim();

  if (!digitsOnly) return '';

  let cleaned = digitsOnly;
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  if (cleaned.startsWith('+')) {
    const rest = cleaned.slice(1).replace(/\D/g, '');
    return rest ? `+${rest}` : '';
  }

  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';

  // Egyptian local mobile format: 01XXXXXXXXX -> +201XXXXXXXXX
  if (/^01[0125]\d{8}$/.test(digits)) {
    return `+20${digits.slice(1)}`;
  }
  if (/^201[0125]\d{8}$/.test(digits)) {
    return `+${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  return '';
}

export function getWhatsappCloudStatus(): WhatsappCloudStatus {
  const token = String(process.env.WHATSAPP_CLOUD_ACCESS_TOKEN || '').trim();
  const phoneNumberId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const apiVersion = String(process.env.WHATSAPP_API_VERSION || 'v21.0').trim() || 'v21.0';
  const hasToken = Boolean(token);
  const hasPhoneNumberId = Boolean(phoneNumberId);
  return {
    configured: hasToken && hasPhoneNumberId,
    hasToken,
    hasPhoneNumberId,
    apiVersion
  };
}

export async function dispatchUpdateToWhatsappSubscribers(params: {
  updateId: number;
  actorEmail?: string;
}): Promise<{
  status: 'sent' | 'partial' | 'failed' | 'unconfigured' | 'no_subscribers';
  targetCount: number;
  sentCount: number;
  failedCount: number;
  message: string;
}> {
  const { updateId, actorEmail = 'admin' } = params;
  const updateRow = db.prepare('SELECT * FROM site_updates WHERE id = ?').get(updateId) as any;
  if (!updateRow) {
    return {
      status: 'failed',
      targetCount: 0,
      sentCount: 0,
      failedCount: 0,
      message: 'التحديث المطلوب غير موجود.'
    };
  }

  const subscribers = db
    .prepare('SELECT id, full_name, phone FROM whatsapp_subscribers WHERE is_active = 1 AND consent_given = 1')
    .all() as { id: number; full_name: string; phone: string }[];

  const targetCount = subscribers.length;
  if (targetCount === 0) {
    db.prepare(
      `INSERT INTO whatsapp_dispatch_logs (update_id, target_count, sent_count, failed_count, status, error_message, actor_email)
       VALUES (?, 0, 0, 0, 'no_subscribers', 'لا يوجد مشتركون نشطون', ?)`
    ).run(updateId, actorEmail);
    return {
      status: 'no_subscribers',
      targetCount: 0,
      sentCount: 0,
      failedCount: 0,
      message: 'لا يوجد مشتركون نشطون في قائمة تنبيهات واتساب حاليًا.'
    };
  }

  const cloudStatus = getWhatsappCloudStatus();
  if (!cloudStatus.configured) {
    const errMsg = 'مفاتيح WhatsApp Business Cloud API غير مفعلة في متغيرات البيئة (WHATSAPP_CLOUD_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID).';
    db.prepare(
      `INSERT INTO whatsapp_dispatch_logs (update_id, target_count, sent_count, failed_count, status, error_message, actor_email)
       VALUES (?, ?, 0, ?, 'unconfigured', ?, ?)`
    ).run(updateId, targetCount, targetCount, errMsg, actorEmail);
    return {
      status: 'unconfigured',
      targetCount,
      sentCount: 0,
      failedCount: targetCount,
      message: errMsg
    };
  }

  const token = String(process.env.WHATSAPP_CLOUD_ACCESS_TOKEN || '').trim();
  const phoneNumberId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const endpoint = `https://graph.facebook.com/${cloudStatus.apiVersion}/${phoneNumberId}/messages`;

  const bodyText = [
    `📢 *${updateRow.title_ar}*`,
    updateRow.summary_ar ? String(updateRow.summary_ar).trim() : '',
    updateRow.target_url ? `🔗 التفاصيل: ${updateRow.target_url}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 1000);

  let sentCount = 0;
  let failedCount = 0;
  let lastError = '';

  for (const sub of subscribers) {
    const recipient = String(sub.phone || '').replace(/[^\d]/g, '');
    if (!recipient) {
      failedCount += 1;
      continue;
    }
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: {
            preview_url: true,
            body: bodyText
          }
        })
      });
      if (resp.ok) {
        sentCount += 1;
      } else {
        failedCount += 1;
        const errData = await resp.text().catch(() => '');
        lastError = errData.slice(0, 300) || `HTTP ${resp.status}`;
      }
    } catch (err: any) {
      failedCount += 1;
      lastError = String(err?.message || 'Network error').slice(0, 300);
    }
  }

  const status: 'sent' | 'partial' | 'failed' =
    sentCount === targetCount ? 'sent' : sentCount > 0 ? 'partial' : 'failed';

  db.prepare(
    `INSERT INTO whatsapp_dispatch_logs (update_id, target_count, sent_count, failed_count, status, error_message, actor_email)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(updateId, targetCount, sentCount, failedCount, status, lastError, actorEmail);

  return {
    status,
    targetCount,
    sentCount,
    failedCount,
    message:
      status === 'sent'
        ? `تم إرسال التنبيه بنجاح إلى ${sentCount} مشترك عبر WhatsApp Cloud API ✓`
        : status === 'partial'
          ? `تم الإرسال إلى ${sentCount} من أصل ${targetCount} مشترك (تعذر إرسال ${failedCount}).`
          : `تعذر إرسال التنبيه عبر WhatsApp Cloud API: ${lastError || 'خطأ غير معروف'}`
  };
}
