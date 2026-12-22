export type RssContentKind = 'news' | 'announcement' | 'training' | 'event' | 'project' | 'update';

export interface RssFeedCandidate {
  idKey: string;
  kind: RssContentKind;
  categoryAr: string;
  title: string;
  description: string;
  pathOrUrl: string;
  imageUrl?: string;
  publishedAt: string;
  authorName?: string;
  isPublished: boolean;
}

export interface NormalizedRssItem {
  idKey: string;
  kind: RssContentKind;
  categoryAr: string;
  title: string;
  description: string;
  htmlContent: string;
  link: string;
  guid: string;
  imageUrl: string;
  imageMime: string;
  pubDateRfc822: string;
  timestampMs: number;
  authorName: string;
}

export interface RssFeedDocumentInput {
  siteName: string;
  siteDescription: string;
  baseUrl: string;
  feedUrl: string;
  logoUrl?: string;
  items: NormalizedRssItem[];
  buildDate?: Date;
}

export function stripXmlControlChars(input: string): string {
  // Remove XML 1.0 illegal control characters while preserving tab, LF, CR
  return String(input || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

export function escapeXml(input: string): string {
  return stripXmlControlChars(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeHtml(input: string): string {
  return stripXmlControlChars(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function wrapCdata(input: string): string {
  const safe = stripXmlControlChars(input).replace(/]]>/g, ']]]]><![CDATA[>');
  return `<![CDATA[${safe}]]>`;
}

export function normalizeShortDescription(rawText: string, maxLength = 360): string {
  const plain = stripXmlControlChars(rawText)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1).trim()}…`;
}

export function parseTimestampMs(rawDate: string | undefined | null, fallbackMs = Date.now()): number {
  const raw = String(rawDate || '').trim();
  if (!raw) return fallbackMs;

  // Handle SQLite UTC format "YYYY-MM-DD HH:MM:SS" explicitly as UTC
  const sqliteUtcMatch = raw.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})$/);
  const normalized = sqliteUtcMatch ? `${sqliteUtcMatch[1]}T${sqliteUtcMatch[2]}Z` : raw;

  const parsed = Date.parse(normalized);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  return fallbackMs;
}

export function formatRfc822Date(rawDate: string | undefined | null, fallbackDate: Date = new Date()): string {
  const ms = parseTimestampMs(rawDate, fallbackDate.getTime());
  return new Date(ms).toUTCString();
}

export function guessRssImageMime(url: string): string {
  const clean = String(url || '').toLowerCase().split('?')[0].split('#')[0];
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

export function toAbsoluteRssLink(pathOrUrl: string, baseUrl: string): string {
  const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
  const raw = String(pathOrUrl || '').trim();
  if (!raw) return cleanBase || '/';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${cleanBase}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

export function toAbsoluteRssImageUrl(rawImageUrl: string | undefined | null, baseUrl: string): string {
  const cleaned = String(rawImageUrl || '')
    .trim()
    .replace('/src/assets/images/', '/assets/images/');
  if (!cleaned || /^data:/i.test(cleaned) || /^blob:/i.test(cleaned)) {
    return '';
  }
  return toAbsoluteRssLink(cleaned, baseUrl);
}

export function isInternalOrLocalHost(host: string): boolean {
  const clean = String(host || '').trim().toLowerCase();
  if (!clean) return true;
  return /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$|ais-dev-|ais-pre-|\.europe-west\d*\.run\.app/i.test(clean);
}

export function normalizeRssFeedItems(
  candidates: RssFeedCandidate[],
  baseUrl: string,
  limit = 50
): NormalizedRssItem[] {
  const nowMs = Date.now();
  const seenKeys = new Set<string>();
  const seenLinks = new Set<string>();
  const normalized: NormalizedRssItem[] = [];

  for (const item of candidates) {
    if (!item || item.isPublished !== true) continue;
    const title = stripXmlControlChars(item.title).replace(/\s+/g, ' ').trim();
    if (!title) continue;

    const dedupKey = String(item.idKey || '').trim();
    if (dedupKey && seenKeys.has(dedupKey)) continue;

    const link = toAbsoluteRssLink(item.pathOrUrl, baseUrl);
    if (!link) continue;
    if (seenLinks.has(link)) continue;

    if (dedupKey) seenKeys.add(dedupKey);
    seenLinks.add(link);

    const description = normalizeShortDescription(item.description || title, 360) || title;
    const imageUrl = toAbsoluteRssImageUrl(item.imageUrl, baseUrl);
    const imageMime = imageUrl ? guessRssImageMime(imageUrl) : '';
    const timestampMs = parseTimestampMs(item.publishedAt, nowMs);
    const pubDateRfc822 = new Date(timestampMs).toUTCString();
    const categoryAr = stripXmlControlChars(item.categoryAr || 'أخبار المبادرة').trim() || 'أخبار المبادرة';
    const authorName = stripXmlControlChars(item.authorName || 'مبادرة جيل رقمي آمن').trim() || 'مبادرة جيل رقمي آمن';

    const imageBlock = imageUrl
      ? `<p><img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" style="max-width:100%;height:auto;border-radius:10px;" /></p>`
      : '';
    const htmlContent = `<div dir="rtl" lang="ar" style="font-family:Arial,sans-serif;line-height:1.7;">${imageBlock}<p>${escapeHtml(description)}</p><p><a href="${escapeHtml(link)}">عرض التفاصيل الكاملة</a></p></div>`;

    normalized.push({
      idKey: dedupKey || link,
      kind: item.kind,
      categoryAr,
      title,
      description,
      htmlContent,
      link,
      guid: link,
      imageUrl,
      imageMime,
      pubDateRfc822,
      timestampMs,
      authorName
    });
  }

  normalized.sort((a, b) => b.timestampMs - a.timestampMs);
  return normalized.slice(0, Math.max(1, limit));
}

export function buildRss2Xml(input: RssFeedDocumentInput): string {
  const cleanBase = String(input.baseUrl || '').trim().replace(/\/+$/, '');
  const cleanFeedUrl = String(input.feedUrl || `${cleanBase}/rss.xml`).trim();
  const buildDate = input.buildDate || (input.items[0] ? new Date(input.items[0].timestampMs) : new Date());
  const siteName = stripXmlControlChars(input.siteName || 'مبادرة جيل رقمي آمن').trim() || 'مبادرة جيل رقمي آمن';
  const siteDescription =
    normalizeShortDescription(
      input.siteDescription ||
        'الموجز الرسمي لأحدث الأخبار والإعلانات والدورات التدريبية والفعاليات في مبادرة جيل رقمي آمن.',
      400
    ) || siteName;
  const logoUrl = toAbsoluteRssImageUrl(input.logoUrl, cleanBase);

  const channelImageXml = logoUrl
    ? `    <image>
      <url>${escapeXml(logoUrl)}</url>
      <title>${escapeXml(siteName)}</title>
      <link>${escapeXml(cleanBase || '/')}</link>
    </image>\n`
    : '';

  const itemsXml = input.items
    .map((item) => {
      const mediaXml = item.imageUrl
        ? `      <enclosure url="${escapeXml(item.imageUrl)}" length="0" type="${escapeXml(item.imageMime)}" />
      <media:content url="${escapeXml(item.imageUrl)}" medium="image" type="${escapeXml(item.imageMime)}" />`
        : '';

      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="true">${escapeXml(item.guid)}</guid>
      <category>${escapeXml(item.categoryAr)}</category>
      <pubDate>${escapeXml(item.pubDateRfc822)}</pubDate>
      <description>${escapeXml(item.description)}</description>
      <content:encoded>${wrapCdata(item.htmlContent)}</content:encoded>
${mediaXml ? `${mediaXml}\n` : ''}    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeXml(siteName)}</title>
    <link>${escapeXml(cleanBase || '/')}</link>
    <description>${escapeXml(siteDescription)}</description>
    <language>ar</language>
    <lastBuildDate>${escapeXml(buildDate.toUTCString())}</lastBuildDate>
    <ttl>15</ttl>
    <atom:link href="${escapeXml(cleanFeedUrl)}" rel="self" type="application/rss+xml" />
${channelImageXml}${itemsXml ? `${itemsXml}\n` : ''}  </channel>
</rss>
`;
}
