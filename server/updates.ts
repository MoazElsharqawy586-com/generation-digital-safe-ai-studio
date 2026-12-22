import { db } from './db.ts';
import { broadcastLiveSync } from './liveSync.ts';
import { triggerAutoNewsletterOnFirstPublish } from './newsletter.ts';

export type SiteUpdateType =
  | 'news'
  | 'partner'
  | 'event'
  | 'training'
  | 'announcement'
  | 'achievement'
  | 'committee'
  | 'library'
  | 'volunteering';

const DEFAULT_BADGES_AR: Record<SiteUpdateType, string> = {
  news: 'خبر جديد',
  partner: 'شراكة جديدة',
  event: 'فعالية',
  training: 'دورة تدريبية',
  announcement: 'إعلان رسمي',
  achievement: 'إنجاز وتكريم',
  committee: 'لجنة وفريق عمل',
  library: 'المكتبة الرقمية',
  volunteering: 'فرصة تطوع وعضوية'
};

export function publishSiteUpdate(params: {
  sourceKey: string;
  updateType: SiteUpdateType;
  badgeAr?: string;
  titleAr: string;
  titleEn?: string;
  summaryAr?: string;
  summaryEn?: string;
  imageUrl?: string;
  targetUrl?: string;
  isPublished?: boolean;
  publishedAt?: string;
  notifySubscribers?: boolean;
  explicitNewsletterSend?: boolean;
  triggeredBy?: string;
}): any {
  const titleAr = String(params.titleAr || '').trim();
  if (!titleAr) return null;

  const badgeAr = String(params.badgeAr || DEFAULT_BADGES_AR[params.updateType] || 'تحديث').trim();
  const published = params.isPublished !== false ? 1 : 0;
  const publishedAt = String(params.publishedAt || new Date().toISOString());
  const summaryAr = String(params.summaryAr || '').replace(/\s+/g, ' ').trim().slice(0, 260);
  const summaryEn = String(params.summaryEn || '').replace(/\s+/g, ' ').trim().slice(0, 260);
  const targetUrl = String(params.targetUrl || '/').trim() || '/';
  const imageUrl = String(params.imageUrl || '').trim();

  const existingBefore = db
    .prepare('SELECT id, is_published FROM site_updates WHERE source_key = ? LIMIT 1')
    .get(params.sourceKey) as { id: number; is_published: number } | undefined;

  db.prepare(
    `INSERT INTO site_updates (
       source_key, update_type, badge_ar, title_ar, title_en,
       summary_ar, summary_en, image_url, target_url, is_published, published_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(source_key) DO UPDATE SET
       update_type = excluded.update_type,
       badge_ar = excluded.badge_ar,
       title_ar = excluded.title_ar,
       title_en = excluded.title_en,
       summary_ar = excluded.summary_ar,
       summary_en = excluded.summary_en,
       image_url = excluded.image_url,
       target_url = excluded.target_url,
       is_published = excluded.is_published,
       published_at = excluded.published_at,
       updated_at = datetime('now')`
  ).run(
    params.sourceKey,
    params.updateType,
    badgeAr,
    titleAr,
    String(params.titleEn || '').trim(),
    summaryAr,
    summaryEn,
    imageUrl,
    targetUrl,
    published,
    publishedAt
  );

  broadcastLiveSync('updates');

  // Dispatch email newsletter ONLY for published items, never drafts, and deduplicated by content_key
  const isFirstPublishTransition = !existingBefore || Number(existingBefore.is_published) === 0;
  const shouldDispatch =
    published === 1 &&
    (params.explicitNewsletterSend === true ||
      (params.explicitNewsletterSend === undefined && params.notifySubscribers === true && isFirstPublishTransition));

  if (shouldDispatch) {
    void triggerAutoNewsletterOnFirstPublish({
      contentKey: params.sourceKey,
      contentType: params.updateType,
      badgeAr,
      titleAr,
      summaryAr,
      imageUrl,
      targetUrl,
      isPublished: true,
      explicitEditorOptIn: params.explicitNewsletterSend,
      triggeredBy: params.triggeredBy || 'auto_publish'
    }).catch((err) => {
      console.error('Auto newsletter dispatch error:', err);
    });
  }

  return db.prepare('SELECT * FROM site_updates WHERE source_key = ?').get(params.sourceKey);
}

export function removeSiteUpdateBySource(sourceKey: string): void {
  const existing = db.prepare('SELECT id FROM site_updates WHERE source_key = ?').get(sourceKey);
  if (!existing) return;
  db.prepare('DELETE FROM site_updates WHERE source_key = ?').run(sourceKey);
  broadcastLiveSync('updates');
}

export function createAdminNotification(params: {
  targetRole?: string;
  targetEmail?: string;
  titleAr: string;
  messageAr: string;
  refType: string;
  refId: string;
  linkTab?: string;
  linkUrl?: string;
  dedupKey?: string;
}): boolean {
  const dedupKey = String(params.dedupKey || '').trim();
  if (dedupKey) {
    const existing = db.prepare('SELECT id FROM notifications WHERE dedup_key = ? LIMIT 1').get(dedupKey);
    if (existing) return false;
  }

  db.prepare(
    `INSERT INTO notifications (
       target_email, target_role, title_ar, message_ar, ref_type, ref_id, link_tab, link_url, dedup_key
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    String(params.targetEmail || '').trim().toLowerCase(),
    String(params.targetRole || 'admin_inbox').trim(),
    String(params.titleAr || '').trim(),
    String(params.messageAr || '').trim(),
    String(params.refType || '').trim(),
    String(params.refId || '').trim(),
    String(params.linkTab || '').trim(),
    String(params.linkUrl || '').trim(),
    dedupKey
  );

  broadcastLiveSync('admin_notifications');
  return true;
}
