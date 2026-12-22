import type express from 'express';
import { db } from './db.ts';
import { getSettingsMap, resolveBaseUrl } from './seo.ts';
import {
  buildRss2Xml,
  isInternalOrLocalHost,
  normalizeRssFeedItems,
  type RssContentKind,
  type RssFeedCandidate
} from './rssLogic.ts';

const UNPUBLISHED_STATUSES = new Set([
  'draft',
  'unpublished',
  'hidden',
  'cancelled',
  'canceled',
  'archived',
  'deleted',
  'inactive',
  'pending',
  'rejected'
]);

function isStatusPublished(rawStatus: unknown): boolean {
  const normalized = String(rawStatus ?? '').trim().toLowerCase();
  if (!normalized) return true;
  return !UNPUBLISHED_STATUSES.has(normalized);
}

export function resolveRssBaseUrl(req?: express.Request): string {
  if (req) {
    const rawHost = String(req.get('x-forwarded-host') || req.get('host') || '')
      .split(',')[0]
      .trim();
    if (rawHost && !isInternalOrLocalHost(rawHost)) {
      const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const proto = rawProto === 'http' ? 'http' : 'https';
      return `${proto}://${rawHost}`.replace(/\/+$/, '');
    }
  }
  return resolveBaseUrl(req);
}

export function collectPublishedRssCandidates(limitPerTable = 60): RssFeedCandidate[] {
  const candidates: RssFeedCandidate[] = [];

  // 1. News & Official Announcements from `news` (strictly status = 'published')
  const newsRows = db
    .prepare(
      `SELECT id, slug, title_ar, excerpt_ar, content_ar, cover_image, share_image_url,
              category, author_name, status, published_at, created_at, updated_at
       FROM news
       WHERE LOWER(COALESCE(status, 'draft')) = 'published'
       ORDER BY COALESCE(NULLIF(published_at, ''), created_at) DESC, id DESC
       LIMIT ?`
    )
    .all(limitPerTable) as any[];

  for (const row of newsRows) {
    const slug = String(row.slug || '').trim();
    if (!slug) continue;
    const isAnnouncement = String(row.category || '').includes('إعلان');
    candidates.push({
      idKey: `news:${row.id}`,
      kind: isAnnouncement ? 'announcement' : 'news',
      categoryAr: String(row.category || (isAnnouncement ? 'إعلانات رسمية' : 'أخبار المبادرة')).trim(),
      title: String(row.title_ar || ''),
      description: String(row.excerpt_ar || row.content_ar || row.title_ar || ''),
      pathOrUrl: `/news/${encodeURIComponent(slug)}`,
      imageUrl: String(row.share_image_url || row.cover_image || ''),
      publishedAt: String(row.published_at || row.created_at || row.updated_at || ''),
      authorName: String(row.author_name || 'المكتب الإعلامي — مبادرة جيل رقمي آمن'),
      isPublished: String(row.status || '').trim().toLowerCase() === 'published'
    });
  }

  // 2. Trainings / Academy Courses (`trainings`: strictly published and not archived/draft/hidden)
  const trainingRows = db
    .prepare(
      `SELECT id, title_ar, summary_ar, description_ar, cover_image, trainer_name, organizer_ar,
              program_type, program_status, is_published, is_archived, created_at, updated_at, start_date
       FROM trainings
       WHERE COALESCE(is_published, 1) = 1
         AND COALESCE(is_archived, 0) = 0
         AND LOWER(COALESCE(program_status, 'upcoming')) NOT IN ('draft', 'unpublished', 'hidden', 'cancelled', 'canceled', 'archived')
       ORDER BY created_at DESC, id DESC
       LIMIT ?`
    )
    .all(limitPerTable) as any[];

  for (const row of trainingRows) {
    const isPublished =
      Number(row.is_published ?? 1) === 1 &&
      Number(row.is_archived ?? 0) === 0 &&
      isStatusPublished(row.program_status || 'upcoming');
    candidates.push({
      idKey: `training:${row.id}`,
      kind: 'training',
      categoryAr: row.program_type === 'diploma' ? 'دبلومات تدريبية' : 'دورات تدريبية',
      title: String(row.title_ar || ''),
      description: String(row.summary_ar || row.description_ar || row.title_ar || ''),
      pathOrUrl: `/courses/${row.id}`,
      imageUrl: String(row.cover_image || ''),
      publishedAt: String(row.created_at || row.updated_at || row.start_date || ''),
      authorName: String(row.trainer_name || row.organizer_ar || 'أكاديمية مبادرة جيل رقمي آمن'),
      isPublished
    });
  }

  // 3. Events (`events`: strictly excludes draft/hidden/unpublished/cancelled/archived)
  const eventRows = db
    .prepare(
      `SELECT id, title_ar, description_ar, cover_image, share_image_url, event_date, location, organizer, status, created_at
       FROM events
       WHERE LOWER(COALESCE(status, 'upcoming')) NOT IN ('draft', 'unpublished', 'hidden', 'cancelled', 'canceled', 'archived')
       ORDER BY created_at DESC, id DESC
       LIMIT ?`
    )
    .all(limitPerTable) as any[];

  for (const row of eventRows) {
    const fallbackDesc = [row.event_date ? `التاريخ: ${row.event_date}` : '', row.location ? `المكان: ${row.location}` : '']
      .filter(Boolean)
      .join(' — ');
    candidates.push({
      idKey: `event:${row.id}`,
      kind: 'event',
      categoryAr: 'الأنشطة والفعاليات',
      title: String(row.title_ar || ''),
      description: String(row.description_ar || fallbackDesc || row.title_ar || ''),
      pathOrUrl: `/events/${row.id}`,
      imageUrl: String(row.share_image_url || row.cover_image || ''),
      publishedAt: String(row.created_at || row.event_date || ''),
      authorName: String(row.organizer || 'مبادرة جيل رقمي آمن'),
      isPublished: isStatusPublished(row.status || 'upcoming')
    });
  }

  // 4. Projects / Initiatives (`projects`: excludes draft/hidden/cancelled/archived)
  const projectRows = db
    .prepare(
      `SELECT id, title_ar, description_ar, results_ar, cover_image, share_image_url, execution_date, status, created_at
       FROM projects
       WHERE LOWER(COALESCE(status, 'active')) NOT IN ('draft', 'unpublished', 'hidden', 'cancelled', 'canceled', 'archived')
       ORDER BY created_at DESC, id DESC
       LIMIT ?`
    )
    .all(limitPerTable) as any[];

  for (const row of projectRows) {
    candidates.push({
      idKey: `project:${row.id}`,
      kind: 'project',
      categoryAr: 'المشروعات والمبادرات',
      title: String(row.title_ar || ''),
      description: String(row.results_ar || row.description_ar || row.title_ar || ''),
      pathOrUrl: `/projects/${row.id}`,
      imageUrl: String(row.share_image_url || row.cover_image || ''),
      publishedAt: String(row.created_at || row.execution_date || ''),
      authorName: 'مبادرة جيل رقمي آمن',
      isPublished: isStatusPublished(row.status || 'active')
    });
  }

  // 5. Direct Announcements & Manual Updates (`site_updates`: only published manual announcements/updates, excluding orphaned mirrored keys and static partners/committees)
  const manualUpdateRows = db
    .prepare(
      `SELECT id, source_key, update_type, badge_ar, title_ar, summary_ar, image_url, target_url, is_published, published_at, created_at
       FROM site_updates
       WHERE is_published = 1
         AND update_type IN ('announcement', 'achievement', 'volunteering', 'news', 'event', 'training', 'library')
         AND source_key NOT LIKE 'news:%'
         AND source_key NOT LIKE 'training:%'
         AND source_key NOT LIKE 'event:%'
         AND source_key NOT LIKE 'project:%'
         AND source_key NOT LIKE 'committee:%'
         AND source_key NOT LIKE 'partner:%'
       ORDER BY COALESCE(NULLIF(published_at, ''), created_at) DESC, id DESC
       LIMIT ?`
    )
    .all(limitPerTable) as any[];

  const typeToKind: Record<string, RssContentKind> = {
    announcement: 'announcement',
    achievement: 'project',
    volunteering: 'announcement',
    news: 'news',
    event: 'event',
    training: 'training',
    library: 'update'
  };

  for (const row of manualUpdateRows) {
    const targetUrl = String(row.target_url || '').trim();
    const resolvedPath = targetUrl && targetUrl !== '/' ? targetUrl : `/updates/${row.id}`;
    candidates.push({
      idKey: String(row.source_key || `update:${row.id}`),
      kind: typeToKind[String(row.update_type || '')] || 'announcement',
      categoryAr: String(row.badge_ar || 'إعلانات وتحديثات').trim(),
      title: String(row.title_ar || ''),
      description: String(row.summary_ar || row.title_ar || ''),
      pathOrUrl: resolvedPath,
      imageUrl: String(row.image_url || ''),
      publishedAt: String(row.published_at || row.created_at || ''),
      authorName: 'مبادرة جيل رقمي آمن',
      isPublished: Number(row.is_published) === 1
    });
  }

  return candidates;
}

export function buildPublicRssFeedXml(req?: express.Request, limit = 50): { xml: string; baseUrl: string; itemCount: number } {
  const settings = getSettingsMap();
  const baseUrl = resolveRssBaseUrl(req);
  const requestPath = String(req?.path || '/rss.xml').trim() || '/rss.xml';
  const feedUrl = `${baseUrl}${requestPath.startsWith('/feed') ? '/feed.xml' : '/rss.xml'}`;

  const candidates = collectPublishedRssCandidates(limit);
  const items = normalizeRssFeedItems(candidates, baseUrl, limit);

  const xml = buildRss2Xml({
    siteName: settings.site_name_ar || 'مبادرة جيل رقمي آمن',
    siteDescription:
      settings.seo_description ||
      settings.about_summary_ar ||
      'الموجز الإخباري الرسمي لمبادرة جيل رقمي آمن — أحدث الأخبار والإعلانات والدورات التدريبية والفعاليات.',
    baseUrl,
    feedUrl,
    logoUrl: settings.logo_url || settings.og_image_url || '/icons/logo-512.png',
    items
  });

  return { xml, baseUrl, itemCount: items.length };
}
