import { BrevoClient, BrevoError } from '@getbrevo/brevo';
import { db } from './db.ts';
import { OFFICIAL_SENDER_EMAIL, OFFICIAL_SENDER_NAME } from './newsletterLogic.ts';

export interface BrevoSenderInfo {
  id: number;
  name: string;
  email: string;
  active: boolean;
}

export interface BrevoStatusSnapshot {
  sdk: string;
  apiKeyConfigured: boolean;
  connected: boolean;
  accountEmail: string;
  companyName: string;
  planType: string;
  remainingCredits: number | null;
  senders: BrevoSenderInfo[];
  configuredSenderEmail: string;
  configuredSenderName: string;
  verifiedSenderAvailable: boolean;
  configuredSenderVerified: boolean;
  listsCount: number;
  errorMessage: string;
}

export function getBrevoApiKey(): string {
  return String(process.env.BREVO_API_KEY || '').trim();
}

export function hasBrevoApiKey(): boolean {
  return Boolean(getBrevoApiKey());
}

export function getBrevoClient(): BrevoClient | null {
  const apiKey = getBrevoApiKey();
  if (!apiKey) return null;
  return new BrevoClient({
    apiKey,
    timeoutInSeconds: 25,
    maxRetries: 2
  });
}

export function resolveBrevoSenderIdentity(): { email: string; name: string } {
  const envEmail = String(process.env.BREVO_SENDER_EMAIL || '').trim();
  const envName = String(process.env.BREVO_SENDER_NAME || '').trim();
  let dbEmail = '';
  let dbName = '';
  try {
    const rows = db
      .prepare("SELECT key, value FROM settings WHERE key IN ('newsletter_sender_email', 'newsletter_sender_name', 'site_name_ar')")
      .all() as { key: string; value: string }[];
    const map = new Map(rows.map((r) => [r.key, r.value]));
    dbEmail = String(map.get('newsletter_sender_email') || '').trim();
    dbName = String(map.get('newsletter_sender_name') || map.get('site_name_ar') || '').trim();
  } catch {
    // fallback if DB not ready
  }
  return {
    email: envEmail || dbEmail || OFFICIAL_SENDER_EMAIL,
    name: envName || dbName || OFFICIAL_SENDER_NAME
  };
}

export function formatBrevoError(err: unknown): string {
  if (err instanceof BrevoError) {
    const body = err.body as any;
    const apiMsg =
      typeof body?.message === 'string'
        ? body.message
        : typeof body?.error === 'string'
          ? body.error
          : err.message;
    if (err.statusCode === 401) {
      return 'مفتاح Brevo API غير صالح أو تم إلغاؤه (401 Unauthorized). تحقق من BREVO_API_KEY في متغيرات البيئة.';
    }
    if (err.statusCode === 402) {
      return 'رصيد الإرسال في حساب Brevo غير كافٍ أو تم بلوغ الحد الأقصى للخطة (402).';
    }
    if (err.statusCode === 429) {
      return 'تم تجاوز حد الطلبات المؤقت في Brevo (429 Rate Limit). يرجى المحاولة بعد قليل.';
    }
    return `خطأ من Brevo (${err.statusCode || 'API'}): ${apiMsg || 'تعذر تنفيذ الطلب'}`;
  }
  return err instanceof Error ? err.message : String(err || 'خطأ غير متوقع في الاتصال بـ Brevo');
}

export async function getBrevoStatusSnapshot(): Promise<BrevoStatusSnapshot> {
  const sender = resolveBrevoSenderIdentity();
  const apiKeyConfigured = hasBrevoApiKey();

  const localListsCount = (() => {
    try {
      return (db.prepare('SELECT COUNT(*) as c FROM newsletter_lists WHERE is_active = 1').get() as { c: number }).c;
    } catch {
      return 0;
    }
  })();

  if (!apiKeyConfigured) {
    return {
      sdk: '@getbrevo/brevo',
      apiKeyConfigured: false,
      connected: false,
      accountEmail: '',
      companyName: '',
      planType: '',
      remainingCredits: null,
      senders: [],
      configuredSenderEmail: sender.email,
      configuredSenderName: sender.name,
      verifiedSenderAvailable: false,
      configuredSenderVerified: false,
      listsCount: localListsCount,
      errorMessage: 'لم يتم ضبط المتغير البيئي BREVO_API_KEY على الخادم بعد.'
    };
  }

  const client = getBrevoClient();
  if (!client) {
    return {
      sdk: '@getbrevo/brevo',
      apiKeyConfigured: false,
      connected: false,
      accountEmail: '',
      companyName: '',
      planType: '',
      remainingCredits: null,
      senders: [],
      configuredSenderEmail: sender.email,
      configuredSenderName: sender.name,
      verifiedSenderAvailable: false,
      configuredSenderVerified: false,
      listsCount: localListsCount,
      errorMessage: 'تعذر تهيئة عميل Brevo.'
    };
  }

  try {
    const [account, sendersResp] = await Promise.all([
      client.account.getAccount(),
      client.senders.getSenders().catch(() => ({ senders: [] }))
    ]);

    const senders: BrevoSenderInfo[] = (sendersResp?.senders || []).map((s) => ({
      id: Number(s.id),
      name: String(s.name || ''),
      email: String(s.email || ''),
      active: Boolean(s.active)
    }));

    const emailPlan = Array.isArray(account?.plan)
      ? account.plan.find((p) => p.type !== 'sms') || account.plan[0]
      : undefined;

    const activeSenders = senders.filter((s) => s.active);
    const configuredVerified = activeSenders.some(
      (s) => s.email.trim().toLowerCase() === sender.email.trim().toLowerCase()
    );

    return {
      sdk: '@getbrevo/brevo',
      apiKeyConfigured: true,
      connected: true,
      accountEmail: String(account?.email || ''),
      companyName: String(account?.companyName || ''),
      planType: String(emailPlan?.type || ''),
      remainingCredits: typeof emailPlan?.credits === 'number' ? emailPlan.credits : null,
      senders,
      configuredSenderEmail: sender.email,
      configuredSenderName: sender.name,
      verifiedSenderAvailable: activeSenders.length > 0,
      configuredSenderVerified: configuredVerified,
      listsCount: localListsCount,
      errorMessage: ''
    };
  } catch (err) {
    return {
      sdk: '@getbrevo/brevo',
      apiKeyConfigured: true,
      connected: false,
      accountEmail: '',
      companyName: '',
      planType: '',
      remainingCredits: null,
      senders: [],
      configuredSenderEmail: sender.email,
      configuredSenderName: sender.name,
      verifiedSenderAvailable: false,
      configuredSenderVerified: false,
      listsCount: localListsCount,
      errorMessage: formatBrevoError(err)
    };
  }
}

export async function ensureBrevoFolderId(client: BrevoClient): Promise<number> {
  const existing = await client.contacts.getFolders({ limit: 50 }).catch(() => ({ folders: [] }));
  const folders = existing?.folders || [];
  const preferred = folders.find(
    (f) => String(f.name || '').toLowerCase().includes('safe digital') || String(f.name || '').includes('جيل رقمي')
  );
  if (preferred?.id) return Number(preferred.id);

  try {
    const created = await client.contacts.createFolder({ name: 'Safe Digital Generation' });
    if (created?.id) return Number(created.id);
  } catch {
    // Fall back to first folder in account if folder limit reached
  }

  if (folders[0]?.id) return Number(folders[0].id);
  return 1;
}

export async function syncBrevoListsWithDb(): Promise<{
  ok: boolean;
  syncedCount: number;
  lists: any[];
  errorMessage?: string;
}> {
  const localLists = db
    .prepare('SELECT * FROM newsletter_lists WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as any[];

  const client = getBrevoClient();
  if (!client) {
    return {
      ok: false,
      syncedCount: 0,
      lists: localLists,
      errorMessage: 'مفتاح BREVO_API_KEY غير مضبوط؛ القوائم محفوظة محليًا حتى يتم تفعيل الربط.'
    };
  }

  try {
    const folderId = await ensureBrevoFolderId(client);
    const remoteResp = await client.contacts.getLists({ limit: 50 }).catch(() => ({ lists: [] }));
    const remoteLists = remoteResp?.lists || [];
    let syncedCount = 0;

    for (const row of localLists) {
      const targetName = String(row.name_en || row.name_ar || row.slug).trim();
      let remoteMatch = row.brevo_list_id
        ? remoteLists.find((r) => Number(r.id) === Number(row.brevo_list_id))
        : undefined;
      if (!remoteMatch) {
        remoteMatch = remoteLists.find(
          (r) =>
            String(r.name || '').trim().toLowerCase() === targetName.toLowerCase() ||
            String(r.name || '').trim().toLowerCase() === String(row.name_ar || '').trim().toLowerCase()
        );
      }

      if (remoteMatch?.id) {
        db.prepare(
          `UPDATE newsletter_lists
           SET brevo_list_id = ?, brevo_folder_id = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(Number(remoteMatch.id), Number(remoteMatch.folderId || folderId), row.id);
        syncedCount++;
      } else {
        const created = await client.contacts.createList({
          name: targetName,
          folderId
        });
        if (created?.id) {
          db.prepare(
            `UPDATE newsletter_lists
             SET brevo_list_id = ?, brevo_folder_id = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(Number(created.id), folderId, row.id);
          syncedCount++;
        }
      }
    }

    const updated = db
      .prepare('SELECT * FROM newsletter_lists WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
      .all() as any[];

    return { ok: true, syncedCount, lists: updated };
  } catch (err) {
    return {
      ok: false,
      syncedCount: 0,
      lists: localLists,
      errorMessage: formatBrevoError(err)
    };
  }
}

export async function ensureBrevoListForSlug(slug: string): Promise<number | null> {
  const row = db.prepare('SELECT * FROM newsletter_lists WHERE slug = ? LIMIT 1').get(slug) as any;
  if (!row) return null;
  if (row.brevo_list_id && Number(row.brevo_list_id) > 0) return Number(row.brevo_list_id);
  const syncRes = await syncBrevoListsWithDb();
  if (!syncRes.ok) return null;
  const refreshed = db.prepare('SELECT brevo_list_id FROM newsletter_lists WHERE slug = ? LIMIT 1').get(slug) as any;
  return refreshed?.brevo_list_id ? Number(refreshed.brevo_list_id) : null;
}

export async function resolveBrevoListIdsForSlugs(listSlugs: string[]): Promise<number[]> {
  if (!hasBrevoApiKey()) return [];
  const uniqueSlugs = Array.from(new Set(listSlugs.map((s) => String(s || '').trim()).filter(Boolean)));
  if (uniqueSlugs.length === 0) return [];

  const placeholders = uniqueSlugs.map(() => '?').join(',');
  let rows = db
    .prepare(`SELECT slug, brevo_list_id FROM newsletter_lists WHERE slug IN (${placeholders}) AND is_active = 1`)
    .all(...uniqueSlugs) as { slug: string; brevo_list_id: number | null }[];

  if (rows.some((r) => !r.brevo_list_id)) {
    await syncBrevoListsWithDb();
    rows = db
      .prepare(`SELECT slug, brevo_list_id FROM newsletter_lists WHERE slug IN (${placeholders}) AND is_active = 1`)
      .all(...uniqueSlugs) as { slug: string; brevo_list_id: number | null }[];
  }

  return Array.from(new Set(rows.map((r) => Number(r.brevo_list_id || 0)).filter((id) => id > 0)));
}

export async function syncSubscriberToBrevo(params: {
  id: number;
  email: string;
  fullName?: string;
  status: string;
  listSlugs: string[];
}): Promise<{ synced: boolean; brevoContactId?: string; errorMessage?: string }> {
  const client = getBrevoClient();
  if (!client) {
    return { synced: false, errorMessage: 'BREVO_API_KEY غير مضبوط' };
  }

  try {
    const targetListIds = await resolveBrevoListIdsForSlugs(params.listSlugs);
    const allLists = db
      .prepare('SELECT slug, brevo_list_id FROM newsletter_lists WHERE brevo_list_id IS NOT NULL')
      .all() as { slug: string; brevo_list_id: number }[];

    const unlinkListIds = allLists
      .filter((l) => l.brevo_list_id > 0 && !targetListIds.includes(Number(l.brevo_list_id)))
      .map((l) => Number(l.brevo_list_id));

    const cleanName = String(params.fullName || '').trim();
    const parts = cleanName.split(/\s+/).filter(Boolean);
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ');
    const blacklisted = params.status !== 'active';

    const attributes: Record<string, string> = {};
    if (firstName) attributes.FIRSTNAME = firstName;
    if (lastName) attributes.LASTNAME = lastName;

    let brevoContactId = '';
    try {
      const created = await client.contacts.createContact({
        email: params.email,
        ext_id: `gds_sub_${params.id}`,
        attributes: Object.keys(attributes).length ? attributes : undefined,
        listIds: targetListIds.length ? targetListIds : undefined,
        emailBlacklisted: blacklisted,
        updateEnabled: true
      });
      if (created?.id) brevoContactId = String(created.id);
    } catch (innerErr) {
      // If custom attribute doesn't exist yet on Brevo account, retry cleanly without attributes
      if (innerErr instanceof BrevoError && innerErr.statusCode === 400) {
        const retry = await client.contacts.createContact({
          email: params.email,
          ext_id: `gds_sub_${params.id}`,
          listIds: targetListIds.length ? targetListIds : undefined,
          emailBlacklisted: blacklisted,
          updateEnabled: true
        });
        if (retry?.id) brevoContactId = String(retry.id);
      } else {
        throw innerErr;
      }
    }

    // Ensure unlinked lists are removed on existing contact updates
    if (unlinkListIds.length > 0) {
      await client.contacts
        .updateContact({
          identifier: params.email,
          identifierType: 'email_id',
          unlinkListIds,
          emailBlacklisted: blacklisted
        })
        .catch(() => {});
    }

    db.prepare(
      `UPDATE newsletter_subscribers
       SET brevo_contact_id = CASE WHEN ? != '' THEN ? ELSE brevo_contact_id END,
           last_synced_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(brevoContactId, brevoContactId, params.id);

    return { synced: true, brevoContactId };
  } catch (err) {
    return { synced: false, errorMessage: formatBrevoError(err) };
  }
}

export async function removeSubscriberFromBrevo(email: string): Promise<{ removed: boolean; errorMessage?: string }> {
  const client = getBrevoClient();
  if (!client) return { removed: false };
  try {
    await client.contacts.deleteContact({
      identifier: email,
      identifierType: 'email_id'
    });
    return { removed: true };
  } catch (err) {
    if (err instanceof BrevoError && err.statusCode === 404) {
      return { removed: true };
    }
    return { removed: false, errorMessage: formatBrevoError(err) };
  }
}

export async function sendBrevoTransactionalEmail(params: {
  to: string;
  toName?: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
  replyTo?: string;
  tags?: string[];
}): Promise<{ sent: boolean; messageId?: string; errorMessage?: string }> {
  const client = getBrevoClient();
  if (!client) {
    return { sent: false, errorMessage: 'مفتاح BREVO_API_KEY غير مضبوط على الخادم.' };
  }
  const sender = resolveBrevoSenderIdentity();
  try {
    const resp = await client.transactionalEmails.sendTransacEmail({
      sender: { email: sender.email, name: sender.name },
      to: [{ email: params.to, ...(params.toName ? { name: params.toName } : {}) }],
      replyTo: { email: params.replyTo || sender.email, name: sender.name },
      subject: params.subject,
      htmlContent: params.htmlContent,
      ...(params.textContent ? { textContent: params.textContent } : {}),
      ...(params.tags?.length ? { tags: params.tags } : {})
    });
    const messageId = resp?.messageId || resp?.messageIds?.[0] || '';
    return { sent: true, messageId };
  } catch (err) {
    return { sent: false, errorMessage: formatBrevoError(err) };
  }
}

export async function createBrevoCampaign(params: {
  name: string;
  subject: string;
  previewText?: string;
  htmlContent: string;
  listIds: number[];
  scheduledAt?: string;
  tag?: string;
}): Promise<{ ok: boolean; brevoCampaignId?: number; errorMessage?: string }> {
  const client = getBrevoClient();
  if (!client) return { ok: false, errorMessage: 'مفتاح BREVO_API_KEY غير مضبوط.' };
  if (!params.listIds.length) {
    return { ok: false, errorMessage: 'يرجى ربط ومزامنة قائمة بريدية واحدة على الأقل في Brevo قبل إنشاء الحملة.' };
  }

  const sender = resolveBrevoSenderIdentity();
  try {
    const created = await client.emailCampaigns.createEmailCampaign({
      name: params.name.slice(0, 120),
      subject: params.subject.slice(0, 200),
      ...(params.previewText ? { previewText: params.previewText.slice(0, 160) } : {}),
      htmlContent: params.htmlContent,
      sender: { name: sender.name, email: sender.email },
      replyTo: sender.email,
      recipients: { listIds: params.listIds },
      ...(params.scheduledAt ? { scheduledAt: params.scheduledAt } : {}),
      ...(params.tag ? { tag: params.tag.slice(0, 50) } : {}),
      mirrorActive: true
    });
    return { ok: true, brevoCampaignId: Number(created.id) };
  } catch (err) {
    return { ok: false, errorMessage: formatBrevoError(err) };
  }
}

export async function sendBrevoCampaignNowById(brevoCampaignId: number): Promise<{ ok: boolean; errorMessage?: string }> {
  const client = getBrevoClient();
  if (!client) return { ok: false, errorMessage: 'مفتاح BREVO_API_KEY غير مضبوط.' };
  try {
    await client.emailCampaigns.sendEmailCampaignNow({ campaignId: brevoCampaignId });
    return { ok: true };
  } catch (err) {
    return { ok: false, errorMessage: formatBrevoError(err) };
  }
}

export async function sendBrevoCampaignTestById(
  brevoCampaignId: number,
  emails: string[]
): Promise<{ ok: boolean; errorMessage?: string }> {
  const client = getBrevoClient();
  if (!client) return { ok: false, errorMessage: 'مفتاح BREVO_API_KEY غير مضبوط.' };
  try {
    await client.emailCampaigns.sendTestEmail({
      campaignId: brevoCampaignId,
      body: { emailTo: emails }
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, errorMessage: formatBrevoError(err) };
  }
}

export async function fetchBrevoCampaignReport(brevoCampaignId: number): Promise<{
  ok: boolean;
  status?: string;
  stats?: {
    sent: number;
    delivered: number;
    bounced: number;
    opened: number;
    clicked: number;
    unsubscribed: number;
    opensRate: number;
  };
  errorMessage?: string;
}> {
  const client = getBrevoClient();
  if (!client) return { ok: false, errorMessage: 'مفتاح BREVO_API_KEY غير مضبوط.' };
  try {
    const camp = await client.emailCampaigns.getEmailCampaign({
      campaignId: brevoCampaignId,
      statistics: 'globalStats'
    });
    const g = camp?.statistics?.globalStats;
    return {
      ok: true,
      status: String(camp?.status || ''),
      stats: {
        sent: Number(g?.sent || 0),
        delivered: Number(g?.delivered || 0),
        bounced: Number(g?.hardBounces || 0) + Number(g?.softBounces || 0),
        opened: Number(g?.uniqueViews || g?.viewed || 0),
        clicked: Number(g?.clickers || g?.uniqueClicks || 0),
        unsubscribed: Number(g?.unsubscriptions || 0),
        opensRate: Number(g?.opensRate || 0)
      }
    };
  } catch (err) {
    return { ok: false, errorMessage: formatBrevoError(err) };
  }
}
