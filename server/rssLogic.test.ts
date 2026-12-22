import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRss2Xml,
  escapeXml,
  formatRfc822Date,
  guessRssImageMime,
  normalizeRssFeedItems,
  toAbsoluteRssImageUrl,
  wrapCdata
} from './rssLogic.ts';

test('escapeXml escapes XML reserved entities and removes control characters', () => {
  const dirty = 'خبر <عاجل> & "تحديث" \'مهم\'\u0000\u0007';
  assert.equal(escapeXml(dirty), 'خبر &lt;عاجل&gt; &amp; &quot;تحديث&quot; &apos;مهم&apos;');
});

test('wrapCdata safely splits nested CDATA closing sequence', () => {
  const wrapped = wrapCdata('قبل ]]> بعد');
  assert.equal(wrapped, '<![CDATA[قبل ]]]]><![CDATA[> بعد]]>');
});

test('formatRfc822Date converts SQLite UTC timestamps and ISO dates into valid RFC-822 GMT strings', () => {
  const rfcFromSqlite = formatRfc822Date('2026-12-15 20:24:04');
  assert.equal(rfcFromSqlite, 'Tue, 15 Dec 2026 20:24:04 GMT');

  const rfcFromIso = formatRfc822Date('2026-11-10T10:00:00Z');
  assert.equal(rfcFromIso, 'Tue, 10 Nov 2026 10:00:00 GMT');
});

test('toAbsoluteRssImageUrl resolves asset URLs and ignores data/empty images', () => {
  const base = 'https://generation-digital-safe.ai.studio';
  assert.equal(
    toAbsoluteRssImageUrl('/src/assets/images/hero_digital_safety_1795097420204.jpg', base),
    'https://generation-digital-safe.ai.studio/assets/images/hero_digital_safety_1795097420204.jpg'
  );
  assert.equal(toAbsoluteRssImageUrl('data:image/png;base64,AAA', base), '');
  assert.equal(toAbsoluteRssImageUrl('', base), '');
  assert.equal(guessRssImageMime('https://example.com/photo.webp?v=1'), 'image/webp');
});

test('normalizeRssFeedItems excludes drafts/unpublished items, deduplicates, and sorts newest first', () => {
  const base = 'https://generation-digital-safe.ai.studio';
  const items = normalizeRssFeedItems(
    [
      {
        idKey: 'news:draft-1',
        kind: 'news',
        categoryAr: 'أخبار',
        title: 'خبر مسودة يجب أن يختفي',
        description: 'محتوى غير منشور',
        pathOrUrl: '/news/draft-1',
        publishedAt: '2026-12-16T22:00:00Z',
        isPublished: false
      },
      {
        idKey: 'news:1',
        kind: 'news',
        categoryAr: 'أخبار',
        title: 'انطلاق المنصة',
        description: 'وصف الخبر الأول',
        pathOrUrl: '/news/launch',
        imageUrl: '/assets/images/hero.jpg',
        publishedAt: '2026-11-10T10:00:00Z',
        isPublished: true
      },
      {
        idKey: 'news:1-dup',
        kind: 'news',
        categoryAr: 'أخبار',
        title: 'نسخة مكررة',
        description: 'لن تظهر',
        pathOrUrl: '/news/launch',
        publishedAt: '2026-12-17T00:00:00Z',
        isPublished: true
      },
      {
        idKey: 'event:5',
        kind: 'event',
        categoryAr: 'فعاليات',
        title: 'ندوة الأمن السيبراني',
        description: 'فعالية تفاعلية جديدة',
        pathOrUrl: '/events/5',
        publishedAt: '2026-12-16T18:00:00Z',
        isPublished: true
      }
    ],
    base
  );

  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'ندوة الأمن السيبراني');
  assert.equal(items[0].imageUrl, '');
  assert.equal(items[1].title, 'انطلاق المنصة');
  assert.equal(items[1].imageUrl, 'https://generation-digital-safe.ai.studio/assets/images/hero.jpg');
});

test('buildRss2Xml outputs valid Brevo-compatible RSS 2.0 XML with enclosure and media:content only when image exists', () => {
  const base = 'https://generation-digital-safe.ai.studio';
  const items = normalizeRssFeedItems(
    [
      {
        idKey: 'news:10',
        kind: 'news',
        categoryAr: 'أخبار المبادرة',
        title: 'إطلاق مبادرة توعوية جديدة & هامة',
        description: 'تفاصيل المبادرة الجديدة للشباب في المحافظات.',
        pathOrUrl: '/news/new-campaign',
        imageUrl: '/assets/images/hero_digital_safety_1795097420204.jpg',
        publishedAt: '2026-12-16T15:00:00Z',
        isPublished: true
      },
      {
        idKey: 'training:13',
        kind: 'training',
        categoryAr: 'دورات تدريبية',
        title: 'دورة بدون صورة',
        description: 'وصف الدورة التدريبية.',
        pathOrUrl: '/courses/13',
        publishedAt: '2026-12-15T12:00:00Z',
        isPublished: true
      }
    ],
    base
  );

  const xml = buildRss2Xml({
    siteName: 'مبادرة جيل رقمي آمن',
    siteDescription: 'المنصة الرسمية لمبادرة جيل رقمي آمن',
    baseUrl: base,
    feedUrl: `${base}/rss.xml`,
    logoUrl: '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg',
    items,
    buildDate: new Date('2026-12-16T15:00:00Z')
  });

  assert.match(xml, /<rss version="2\.0"/);
  assert.match(xml, /xmlns:media="http:\/\/search\.yahoo\.com\/mrss\/"/);
  assert.match(xml, /<atom:link href="https:\/\/generation-digital-safe\.ai\.studio\/rss\.xml" rel="self" type="application\/rss\+xml" \/>/);
  assert.match(xml, /<title>إطلاق مبادرة توعوية جديدة &amp; هامة<\/title>/);
  assert.match(xml, /<enclosure url="https:\/\/generation-digital-safe\.ai\.studio\/assets\/images\/hero_digital_safety_1795097420204\.jpg" length="0" type="image\/jpeg" \/>/);
  assert.match(xml, /<media:content url="https:\/\/generation-digital-safe\.ai\.studio\/assets\/images\/hero_digital_safety_1795097420204\.jpg" medium="image" type="image\/jpeg" \/>/);
  assert.doesNotMatch(xml, /<enclosure url=""/);
});
