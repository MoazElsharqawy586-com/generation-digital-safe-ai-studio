import fs from 'fs';
import path from 'path';
import type express from 'express';
import { db } from './db.ts';

export const OFFICIAL_SITE_ORIGIN = 'https://generation-digital-safe.ai.studio';

export function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const out: Record<string, string> = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

function normalizeOrigin(raw: string | undefined | null): string {
  const val = String(raw || '').trim().replace(/\/+$/, '');
  if (!val) return '';
  if (!/^https?:\/\/[^/\s]+$/i.test(val)) {
    try {
      const parsed = new URL(val);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      return '';
    }
  }
  return val;
}

function isInternalOrLocalOrigin(origin: string): boolean {
  if (!origin) return true;
  return /(^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)|ais-dev-|ais-pre-|\.europe-west\d*\.run\.app)/i.test(origin);
}

export function resolveStaticBaseUrl(): string {
  const settings = getSettingsMap();
  const configured = normalizeOrigin(settings.site_url || process.env.CANONICAL_URL);
  if (configured && !isInternalOrLocalOrigin(configured)) return configured;
  return OFFICIAL_SITE_ORIGIN;
}

export function resolveBaseUrl(req?: express.Request): string {
  const settings = getSettingsMap();
  const configured = normalizeOrigin(settings.site_url || process.env.CANONICAL_URL);
  if (configured && !isInternalOrLocalOrigin(configured)) return configured;

  if (req) {
    const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    if (host && !/(^localhost|^127\.0\.0\.1|^0\.0\.0\.0|ais-dev-|ais-pre-|\.run\.app)/i.test(host)) {
      const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const proto = rawProto === 'http' ? 'http' : 'https';
      return `${proto}://${host}`.replace(/\/+$/, '');
    }
  }

  return OFFICIAL_SITE_ORIGIN;
}

export function toPublicUrl(rawUrl: string | undefined | null, baseUrl: string): string {
  const cleaned = String(rawUrl || '').trim().replace('/src/assets/images/', '/assets/images/');
  if (!cleaned) return `${baseUrl}/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg`;
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return `${baseUrl}${cleaned.startsWith('/') ? cleaned : `/${cleaned}`}`;
}

export function guessImageMime(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escHtmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateIso(raw: string | undefined | null, fallback: string): string {
  const s = String(raw || '').trim();
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return fallback;
  return match[1] > fallback ? fallback : match[1];
}

function getMaxDate(sql: string, fallback: string): string {
  try {
    const row = db.prepare(sql).get() as { d?: string } | undefined;
    return formatDateIso(row?.d, fallback);
  } catch {
    return fallback;
  }
}

export function buildRobotsTxt(baseUrl: string): string {
  const cleanOrigin = (baseUrl || OFFICIAL_SITE_ORIGIN).replace(/\/+$/, '');
  return `User-agent: *
Allow: /

# منع أرشفة مسارات الإدارة والواجهات الخاصة
Disallow: /admin/
Disallow: /dashboard/
Disallow: /api/
Disallow: /login/

Sitemap: ${cleanOrigin}/sitemap.xml
`;
}

export function buildSitemapIndexXml(baseUrl: string): string {
  const cleanOrigin = (baseUrl || OFFICIAL_SITE_ORIGIN).replace(/\/+$/, '');
  const today = new Date().toISOString().slice(0, 10);
  const newsLastMod = getMaxDate("SELECT MAX(COALESCE(updated_at, published_at)) as d FROM news WHERE status = 'published'", today);
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${escapeXml(`${cleanOrigin}/sitemap.xml`)}</loc>
    <lastmod>${escapeXml(newsLastMod)}</lastmod>
  </sitemap>
</sitemapindex>
`;
}

export function buildSitemapXml(baseUrl: string): string {
  const cleanOrigin = (baseUrl || OFFICIAL_SITE_ORIGIN).replace(/\/+$/, '');
  const routes: { path: string; lastmod: string; changefreq: string; priority: string }[] = [
    { path: '/', lastmod: '2026-12-21', changefreq: 'daily', priority: '1.0' },
    { path: '/about', lastmod: '2026-12-21', changefreq: 'monthly', priority: '0.8' },
    { path: '/ai-safety', lastmod: '2026-12-21', changefreq: 'weekly', priority: '0.9' },
    { path: '/academy', lastmod: '2026-12-21', changefreq: 'weekly', priority: '0.9' },
    { path: '/certificates', lastmod: '2026-12-21', changefreq: 'weekly', priority: '0.8' },
    { path: '/teams', lastmod: '2026-12-21', changefreq: 'weekly', priority: '0.8' },
    { path: '/media-center', lastmod: '2026-12-21', changefreq: 'weekly', priority: '0.8' },
    { path: '/join', lastmod: '2026-12-21', changefreq: 'monthly', priority: '0.8' },
    { path: '/contact', lastmod: '2026-12-21', changefreq: 'monthly', priority: '0.7' }
  ];

  const urlNodes = routes.map(
    (r) =>
      `  <url>\n    <loc>${escapeXml(`${cleanOrigin}${r.path}`)}</loc>\n    <lastmod>${escapeXml(r.lastmod)}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes.join('\n')}
</urlset>
`;
}

export function buildSsrFallbackHtml(
  cleanPath: string,
  pageHeading: string,
  pageDesc: string,
  settings: Record<string, string>
): string {
  const siteNameAr = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
  const siteNameEn = settings.site_name_en || 'SAFE DIGITAL GENERATION';
  const slogan = settings.site_slogan_ar || 'معًا لمستقبل رقمي آمن';
  const logoSrc = settings.home_logo_url || settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';

  const navLinks: { href: string; label: string }[] = [
    { href: '/', label: 'الرئيسية' },
    { href: '/about', label: 'عن المبادرة' },
    { href: '/courses', label: 'الأكاديمية الرقمية' },
    { href: '/safe-ai', label: 'الذكاء الاصطناعي الآمن' },
    { href: '/achievements', label: 'الشهادات والإنجازات' },
    { href: '/news-and-events', label: 'المركز الإعلامي' },
    { href: '/committees', label: 'اللجان (13)' },
    { href: '/contact', label: 'تواصل معنا' }
  ];

  const renderCard = (title: string, subtitle: string, href?: string, badge?: string) => `
    <article class="sdg-ssr-card">
      ${badge ? `<span class="sdg-ssr-badge">${escHtmlText(badge)}</span>` : ''}
      <h3>${href ? `<a href="${escHtmlText(href)}">${escHtmlText(title)}</a>` : escHtmlText(title)}</h3>
      ${subtitle ? `<p>${escHtmlText(subtitle)}</p>` : ''}
      ${href ? `<a class="sdg-ssr-more" href="${escHtmlText(href)}">عرض التفاصيل ←</a>` : ''}
    </article>`;

  let bodySections = '';

  try {
    const newsMatch = cleanPath.match(/^\/news\/([^/]+)$/);
    const committeeMatch = cleanPath.match(/^\/committees\/([^/]+)$/);
    const eventMatch = cleanPath.match(/^\/events\/(\d+)$/);
    const courseMatch = cleanPath.match(/^\/(?:courses|trainings)\/(\d+)$/);
    const projectMatch = cleanPath.match(/^\/projects\/(\d+)$/);
    const galleryMatch = cleanPath.match(/^\/gallery\/(\d+)$/);
    const partnerMatch = cleanPath.match(/^\/partners\/(\d+)$/);
    const libraryMatch = cleanPath.match(/^\/library\/(\d+)$/);
    const updateMatch = cleanPath.match(/^\/updates\/(\d+)$/);

    if (newsMatch) {
      let slug = newsMatch[1];
      try {
        slug = decodeURIComponent(slug);
      } catch {
        // fallback raw slug
      }
      const item = db.prepare("SELECT * FROM news WHERE slug = ? AND status = 'published'").get(slug) as any;
      if (item) {
        bodySections = `
          <article class="sdg-ssr-panel">
            <h2>${escHtmlText(item.title_ar)}</h2>
            <p class="sdg-ssr-meta">${escHtmlText(item.category || '')} · ${escHtmlText((item.published_at || '').slice(0, 10))} · ${escHtmlText(item.department_ar || siteNameAr)}</p>
            ${item.excerpt_ar ? `<p class="sdg-ssr-lead">${escHtmlText(item.excerpt_ar)}</p>` : ''}
            <div class="sdg-ssr-prose">${escHtmlText(item.content_ar || '')}</div>
            <p class="sdg-ssr-back"><a href="/news">العودة إلى أرشيف الأخبار</a></p>
          </article>`;
      }
    } else if (committeeMatch) {
      let slug = committeeMatch[1];
      try {
        slug = decodeURIComponent(slug);
      } catch {
        // fallback raw slug
      }
      const com = db.prepare('SELECT * FROM committees WHERE slug = ? AND is_active = 1').get(slug) as any;
      if (com) {
        bodySections = `
          <section class="sdg-ssr-panel">
            <h2>نبذة عن ${escHtmlText(com.name_ar)}</h2>
            <p class="sdg-ssr-lead">${escHtmlText(com.description_ar || '')}</p>
            ${com.head_name ? `<p class="sdg-ssr-meta">${escHtmlText(com.head_title || 'رئيس اللجنة')}: ${escHtmlText(com.head_name)}</p>` : ''}
            ${com.deputy_head_name ? `<p class="sdg-ssr-meta">نائب رئيس اللجنة: ${escHtmlText(com.deputy_head_name)}</p>` : ''}
            ${com.coordinator_name ? `<p class="sdg-ssr-meta">منسق اللجنة: ${escHtmlText(com.coordinator_name)}</p>` : ''}
            <div class="sdg-ssr-actions">
              <a class="sdg-ssr-btn sdg-ssr-btn-primary" href="/join?committee=${com.id}">التقديم للانضمام إلى ${escHtmlText(com.name_ar)}</a>
              <a class="sdg-ssr-btn sdg-ssr-btn-outline" href="/committees">جميع اللجان وفرق العمل</a>
            </div>
          </section>`;
      }
    } else if (eventMatch) {
      const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(Number(eventMatch[1])) as any;
      if (ev) {
        bodySections = `
          <article class="sdg-ssr-panel">
            <h2>تفاصيل الفعالية</h2>
            <p class="sdg-ssr-meta">التاريخ: ${escHtmlText(ev.event_date || '')} · المكان: ${escHtmlText(ev.location || '')}</p>
            <div class="sdg-ssr-prose">${escHtmlText(ev.description_ar || '')}</div>
            <p class="sdg-ssr-back"><a href="/events">جميع الأنشطة والفعاليات</a></p>
          </article>`;
      }
    } else if (courseMatch) {
      const course = db
        .prepare('SELECT * FROM trainings WHERE id = ? AND COALESCE(is_archived, 0) = 0 AND COALESCE(is_published, 1) = 1')
        .get(Number(courseMatch[1])) as any;
      if (course) {
        bodySections = `
          <article class="sdg-ssr-panel">
            <h2>وصف الدورة التدريبية والأهداف</h2>
            <p class="sdg-ssr-meta">المدرب: ${escHtmlText(course.trainer_name || siteNameAr)} · الساعات التدريبية: ${escHtmlText(String(course.hours || 12))}</p>
            <div class="sdg-ssr-prose">${escHtmlText(course.description_ar || course.summary_ar || '')}</div>
            ${course.objectives_ar ? `<h3>الأهداف التعليمية</h3><div class="sdg-ssr-prose">${escHtmlText(course.objectives_ar)}</div>` : ''}
            <p class="sdg-ssr-back"><a href="/courses">تصفح جميع الدورات التدريبية</a></p>
          </article>`;
      }
    } else if (projectMatch) {
      const pr = db.prepare('SELECT * FROM projects WHERE id = ?').get(Number(projectMatch[1])) as any;
      if (pr) {
        bodySections = `
          <article class="sdg-ssr-panel">
            ${pr.cover_image ? `<img src="${escHtmlText(pr.cover_image)}" alt="${escHtmlText(pr.title_ar)}" style="max-width:100%;border-radius:12px;margin-bottom:16px" />` : ''}
            <h2>${escHtmlText(pr.title_ar)}</h2>
            <p class="sdg-ssr-meta">${escHtmlText(pr.execution_date || '')} ${pr.location ? `· ${escHtmlText(pr.location)}` : ''}</p>
            <div class="sdg-ssr-prose">${escHtmlText(pr.description_ar || '')}</div>
            ${pr.results_ar ? `<p class="sdg-ssr-meta">النتائج: ${escHtmlText(pr.results_ar)}</p>` : ''}
            <p class="sdg-ssr-back"><a href="/projects">جميع المبادرات والمشروعات</a></p>
          </article>`;
      }
    } else if (galleryMatch) {
      const gRow = db.prepare('SELECT * FROM gallery WHERE id = ?').get(Number(galleryMatch[1])) as any;
      if (gRow) {
        const previewImg = gRow.thumbnail_url || gRow.url || '';
        bodySections = `
          <article class="sdg-ssr-panel">
            ${previewImg ? `<img src="${escHtmlText(previewImg)}" alt="${escHtmlText(gRow.alt_text || gRow.title_ar)}" style="max-width:100%;border-radius:12px;margin-bottom:16px" />` : ''}
            <h2>${escHtmlText(gRow.title_ar)}</h2>
            ${gRow.caption_ar ? `<div class="sdg-ssr-prose">${escHtmlText(gRow.caption_ar)}</div>` : ''}
            <p class="sdg-ssr-back"><a href="/gallery">معرض الصور والفيديوهات</a></p>
          </article>`;
      }
    } else if (partnerMatch) {
      const pRow = db.prepare('SELECT * FROM partners WHERE id = ? AND is_visible = 1').get(Number(partnerMatch[1])) as any;
      if (pRow) {
        bodySections = `
          <article class="sdg-ssr-panel">
            ${pRow.logo_url ? `<img src="${escHtmlText(pRow.logo_url)}" alt="${escHtmlText(pRow.name_ar)}" style="max-height:120px;border-radius:12px;margin-bottom:16px" />` : ''}
            <h2>${escHtmlText(pRow.name_ar)}</h2>
            <div class="sdg-ssr-prose">${escHtmlText(pRow.description_ar || '')}</div>
            <p class="sdg-ssr-back"><a href="/partners">جميع شركاء النجاح</a></p>
          </article>`;
      }
    } else if (libraryMatch) {
      const libRow = db.prepare('SELECT * FROM digital_library WHERE id = ? AND is_published = 1').get(Number(libraryMatch[1])) as any;
      if (libRow) {
        bodySections = `
          <article class="sdg-ssr-panel">
            ${libRow.cover_image ? `<img src="${escHtmlText(libRow.cover_image)}" alt="${escHtmlText(libRow.title_ar)}" style="max-width:100%;border-radius:12px;margin-bottom:16px" />` : ''}
            <h2>${escHtmlText(libRow.title_ar)}</h2>
            <div class="sdg-ssr-prose">${escHtmlText(libRow.description_ar || '')}</div>
            <p class="sdg-ssr-back"><a href="/library">العودة إلى المكتبة الرقمية</a></p>
          </article>`;
      }
    } else if (updateMatch) {
      const upd = db.prepare('SELECT * FROM site_updates WHERE id = ? AND is_published = 1').get(Number(updateMatch[1])) as any;
      if (upd) {
        bodySections = `
          <article class="sdg-ssr-panel">
            ${upd.image_url ? `<img src="${escHtmlText(upd.image_url)}" alt="${escHtmlText(upd.title_ar)}" style="max-width:100%;border-radius:12px;margin-bottom:16px" />` : ''}
            <h2>${escHtmlText(upd.title_ar)}</h2>
            <div class="sdg-ssr-prose">${escHtmlText(upd.summary_ar || '')}</div>
            <p class="sdg-ssr-back"><a href="${escHtmlText(upd.target_url || '/news-and-events')}">الانتقال للتفاصيل الكاملة</a></p>
          </article>`;
      }
    } else if (cleanPath === '/committees' || cleanPath === '/teams') {
      const rows = db.prepare('SELECT slug, name_ar, description_ar FROM committees WHERE is_active = 1 ORDER BY sort_order ASC').all() as any[];
      bodySections = `<section class="sdg-ssr-section"><h2>اللجان وفرق العمل المتخصصة</h2><div class="sdg-ssr-grid">${rows
        .map((c) => renderCard(c.name_ar, c.description_ar || '', `/committees/${encodeURIComponent(c.slug)}`, 'لجنة تخصصية'))
        .join('')}</div></section>`;
    } else if (cleanPath === '/news' || cleanPath === '/news-and-events' || cleanPath === '/media-center') {
      const rows = db.prepare("SELECT slug, title_ar, excerpt_ar, category FROM news WHERE status = 'published' ORDER BY published_at DESC LIMIT 12").all() as any[];
      const evRows =
        cleanPath === '/news-and-events' || cleanPath === '/media-center'
          ? (db.prepare('SELECT id, title_ar, event_date, location FROM events ORDER BY event_date DESC LIMIT 9').all() as any[])
          : [];
      bodySections = `<section class="sdg-ssr-section"><h2>أحدث الأخبار والبيانات</h2><div class="sdg-ssr-grid">${rows
        .map((n) => renderCard(n.title_ar, n.excerpt_ar || '', `/news/${encodeURIComponent(n.slug)}`, n.category || 'أخبار'))
        .join('')}</div></section>${
        evRows.length > 0
          ? `<section class="sdg-ssr-section"><h2>الأنشطة والفعاليات</h2><div class="sdg-ssr-grid">${evRows
              .map((e) => renderCard(e.title_ar, `${e.event_date || ''} ${e.location ? `· ${e.location}` : ''}`, `/events/${e.id}`, 'فعالية'))
              .join('')}</div></section>`
          : ''
      }`;
    } else if (cleanPath === '/events') {
      const rows = db.prepare('SELECT id, title_ar, event_date, location FROM events ORDER BY event_date DESC LIMIT 12').all() as any[];
      bodySections = `<section class="sdg-ssr-section"><h2>جدول الأنشطة والفعاليات</h2><div class="sdg-ssr-grid">${rows
        .map((e) => renderCard(e.title_ar, `${e.event_date || ''}${e.location ? ` — ${e.location}` : ''}`, `/events/${e.id}`, 'فعالية'))
        .join('')}</div></section>`;
    } else if (cleanPath === '/leadership' || cleanPath === '/org-structure' || cleanPath === '/deputies' || cleanPath === '/assistants') {
      const rows = db.prepare('SELECT id, name_ar, role_ar, governorate FROM leadership WHERE is_active = 1 ORDER BY sort_order ASC LIMIT 12').all() as any[];
      const comRows = db.prepare('SELECT slug, name_ar, head_name FROM committees WHERE is_active = 1 ORDER BY sort_order ASC').all() as any[];
      bodySections = `
        <section class="sdg-ssr-section">
          <h2>القيادة العليا والهيكل الإداري</h2>
          <div class="sdg-ssr-grid">${rows
            .map((l) => renderCard(l.name_ar, `${l.role_ar}${l.governorate ? ` (${l.governorate})` : ''}`, `/leadership/${l.id}`, 'القيادة'))
            .join('')}</div>
        </section>
        <section class="sdg-ssr-section">
          <h2>اللجان التخصصية في الهيكل التنظيمي</h2>
          <div class="sdg-ssr-grid">${comRows
            .map((c) => renderCard(c.name_ar, c.head_name ? `رئيس اللجنة: ${c.head_name}` : '', `/committees/${encodeURIComponent(c.slug)}`, 'لجنة'))
            .join('')}</div>
        </section>`;
    } else if (cleanPath === '/courses' || cleanPath === '/training' || cleanPath === '/trainings' || cleanPath === '/academy') {
      const rows = db
        .prepare('SELECT id, title_ar, description_ar, summary_ar FROM trainings WHERE COALESCE(is_archived, 0) = 0 AND COALESCE(is_published, 1) = 1 ORDER BY created_at DESC LIMIT 12')
        .all() as any[];
      bodySections = `<section class="sdg-ssr-section"><h2>الدورات والبرامج التدريبية المتاحة</h2><div class="sdg-ssr-grid">${rows
        .map((t) => renderCard(t.title_ar, t.summary_ar || t.description_ar || '', `/courses/${t.id}`, 'برنامج تدريبي'))
        .join('')}</div></section>`;
    } else if (cleanPath === '/projects') {
      const rows = db.prepare('SELECT id, title_ar, description_ar FROM projects ORDER BY created_at DESC LIMIT 12').all() as any[];
      bodySections = `<section class="sdg-ssr-section"><h2>المشروعات التنموية والرقمية</h2><div class="sdg-ssr-grid">${rows
        .map((p) => renderCard(p.title_ar, p.description_ar || '', `/projects/${p.id}`, 'مشروع'))
        .join('')}</div></section>`;
    } else if (cleanPath === '/partners') {
      const rows = db.prepare('SELECT id, name_ar, description_ar FROM partners WHERE is_visible = 1 ORDER BY marquee_order ASC').all() as any[];
      bodySections = `<section class="sdg-ssr-section"><h2>المظلة الرسمية والشركاء</h2><div class="sdg-ssr-grid">${rows
        .map((p) => renderCard(p.name_ar, p.description_ar || '', `/partners/${p.id}`, 'شريك استراتيجي'))
        .join('')}</div></section>`;
    } else if (cleanPath === '/library') {
      const rows = db.prepare('SELECT id, title_ar, description_ar FROM digital_library WHERE is_published = 1 ORDER BY created_at DESC').all() as any[];
      bodySections = `<section class="sdg-ssr-section"><h2>الأدلة والمواد التوعوية</h2><div class="sdg-ssr-grid">${rows
        .map((d) => renderCard(d.title_ar, d.description_ar || '', `/library/${d.id}`, 'المكتبة الرقمية'))
        .join('')}</div></section>`;
    } else if (cleanPath === '/about') {
      bodySections = `
        <section class="sdg-ssr-grid">
          <div class="sdg-ssr-panel">
            <h2>الرؤية والرسالة</h2>
            <p class="sdg-ssr-lead">${escHtmlText(settings.vision_ar || pageDesc)}</p>
            <p class="sdg-ssr-prose">${escHtmlText(settings.mission_ar || '')}</p>
          </div>
          <div class="sdg-ssr-panel">
            <h2>المظلة الرسمية</h2>
            <p class="sdg-ssr-prose">${escHtmlText(settings.umbrella_text_ar || 'تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي.')}</p>
          </div>
        </section>`;
    } else if (cleanPath === '/goals') {
      let goals: { title_ar?: string }[] = [];
      try {
        goals = JSON.parse(settings.goals_json || '[]');
      } catch {
        goals = [];
      }
      bodySections = `<section class="sdg-ssr-section"><h2>الأهداف الاستراتيجية لمبادرة جيل رقمي آمن</h2><div class="sdg-ssr-grid">${goals
        .map((g, i) => renderCard(g.title_ar || '', '', undefined, `هدف ${i + 1}`))
        .join('')}</div></section>`;
    } else if (cleanPath === '/verify' || cleanPath === '/verify-certificate') {
      bodySections = `
        <section class="sdg-ssr-panel">
          <h2>خدمة التحقق الإلكتروني الفوري</h2>
          <p class="sdg-ssr-lead">تحقق من موثوقية كارنيه العضوية أو الشهادات التدريبية المعتمدة عبر الرقم المرجعي أو مسح رمز QR.</p>
          <div class="sdg-ssr-actions">
            <a class="sdg-ssr-btn sdg-ssr-btn-primary" href="/verify">التحقق من كارنيه العضوية</a>
            <a class="sdg-ssr-btn sdg-ssr-btn-outline" href="/verify-certificate">التحقق من الشهادات التدريبية</a>
          </div>
        </section>`;
    } else if (cleanPath === '/safe-ai' || cleanPath === '/ai-safety') {
      bodySections = `
        <section class="sdg-ssr-panel">
          <h2>الذكاء الاصطناعي في خدمة الأمان الرقمي</h2>
          <p class="sdg-ssr-lead">محور استراتيجي داخل مبادرة جيل رقمي آمن يركز على الاستخدام الآمن والأخلاقي للذكاء الاصطناعي في مواجهة التزييف العميق (Deepfakes)، وكشف الاحتيال الإلكتروني، وحماية خصوصية البيانات للشباب في الجيزة ومصر.</p>
        </section>
        <section class="sdg-ssr-section">
          <h2>الأهداف الاستراتيجية للذكاء الاصطناعي الآمن</h2>
          <div class="sdg-ssr-grid">
            ${renderCard('التحقق من المحتوى الرقمي', 'تنمية مهارات كشف الصور والفيديوهات والصوتيات المولدة بالذكاء الاصطناعي والتزييف العميق.', undefined, 'هدف 1')}
            ${renderCard('رصد الاحتيال الإلكتروني', 'التعريف بأساليب الهندسة الاجتماعية والتصيد المدعومة بالذكاء الاصطناعي وطرق الوقاية منها.', undefined, 'هدف 2')}
            ${renderCard('حماية الخصوصية والبيانات', 'تعزيز ثقافة عدم مشاركة البيانات الشخصية أو الحساسة مع الأدوات والمنصات غير الموثوقة.', undefined, 'هدف 3')}
            ${renderCard('الأخلاقيات والابتكار المسؤول', 'توظيف تقنيات الذكاء الاصطناعي في التوعية الرقمية والمشاريع المجتمعية بمسؤولية وأمان.', undefined, 'هدف 4')}
          </div>
        </section>
        <section class="sdg-ssr-section">
          <h2>المسارات التعليمية والتطبيقية</h2>
          <div class="sdg-ssr-grid">
            ${renderCard('المسار التأسيسي', 'مبادئ الذكاء الاصطناعي الآمن والأخلاقيات الرقمية وأساسيات التعامل مع الأدوات الذكية.', '/courses', 'مسار 1')}
            ${renderCard('مسار الأمان والتحقق', 'تطبيقات عملية في كشف التزييف العميق والرسائل الاحتيالية وحماية الهوية الرقمية.', '/courses', 'مسار 2')}
            ${renderCard('مسار التطبيق والإنتاج', 'بناء مبادرات ومحتوى توعوي وأدوات تعليمية مسؤولة تخدم المجتمع والشباب.', '/join', 'مسار 3')}
          </div>
        </section>`;
    } else if (cleanPath === '/achievements' || cleanPath === '/certificates') {
      const certs = db
        .prepare("SELECT certificate_number, recipient_name, course_title, issue_date FROM certificates WHERE COALESCE(is_published, 1) = 1 AND status != 'revoked' ORDER BY certificate_number ASC LIMIT 50")
        .all() as any[];
      const toIso = (raw: string) => {
        const s = String(raw || '').trim();
        const dmy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
        return s.slice(0, 10);
      };
      bodySections = `
        <section class="sdg-ssr-panel">
          <h2>الشهادات والإنجازات الموثقة (${certs.length} شهادة)</h2>
          <p class="sdg-ssr-lead">سجل رسمي موثق لجميع شهادات الشكر والتقدير المعتمدة الصادرة عن مبادرة جيل رقمي آمن مع إمكانية التحقق الفوري عبر رمز QR.</p>
          <div class="sdg-ssr-actions">
            <a class="sdg-ssr-btn sdg-ssr-btn-primary" href="/certificates-2026">أرشيف دفعة 2026 (22 شهادة)</a>
            <a class="sdg-ssr-btn sdg-ssr-btn-outline" href="/verify-certificate">بوابة التحقق الرقمي</a>
          </div>
        </section>
        <section class="sdg-ssr-section">
          <h2>قائمة الشهادات المعتمدة</h2>
          <div class="sdg-ssr-grid">${certs
            .map((c) => renderCard(c.recipient_name, `${c.course_title || ''} · ${toIso(c.issue_date)}`, `/verify-certificate?code=${encodeURIComponent(c.certificate_number)}`, c.certificate_number))
            .join('')}</div>
        </section>`;
    } else if (cleanPath === '/certificates-2026') {
      bodySections = `
        <section class="sdg-ssr-panel">
          <h2>شهادات شكر وتقدير — ورشة 2026-12-19 (22 شهادة)</h2>
          <p class="sdg-ssr-lead">مهارات التواصل الفعّال، وتطوير الذات، والتخطيط للأهداف وصناعة التأثير — أرقام الشهادات من GD-2026-001 إلى GD-2026-022.</p>
          <div class="sdg-ssr-actions">
            <a class="sdg-ssr-btn sdg-ssr-btn-primary" href="/downloads/certificates-gd-2026/GD-2026-ALL-22-CERTIFICATES.pdf">تحميل الملف المجمع (PDF)</a>
            <a class="sdg-ssr-btn sdg-ssr-btn-outline" href="/downloads/certificates-gd-2026/GD-2026-CERTIFICATES-REGISTRY.xlsx">تحميل سجل Excel</a>
          </div>
        </section>`;
    } else if (cleanPath === '/privacy-policy') {
      bodySections = `
        <section class="sdg-ssr-panel">
          <h2>سياسة الخصوصية وحماية البيانات</h2>
          <p class="sdg-ssr-lead">تلتزم مبادرة جيل رقمي آمن بحماية خصوصية الزوار والمتطوعين والمتدربين وعدم مشاركة بياناتهم الشخصية مع أي جهة خارجية دون موافقة رسمية أو مقتضى قانوني.</p>
          <p class="sdg-ssr-meta">للاستفسارات الخاصة بالخصوصية: ${escHtmlText(settings.email || 'generationdigitalsafe@gmail.com')} · ${escHtmlText(settings.phone || '01277714301')}</p>
        </section>`;
    } else if (cleanPath === '/terms') {
      bodySections = `
        <section class="sdg-ssr-panel">
          <h2>الشروط والأحكام</h2>
          <p class="sdg-ssr-lead">ينظم هذا المستند ضوابط استخدام المنصة الرسمية لمبادرة جيل رقمي آمن والأكاديمية الرقمية وخدمات التحقق من العضويات والشهادات المعتمدة.</p>
          <p class="sdg-ssr-meta">للتواصل الرسمي: ${escHtmlText(settings.email || 'generationdigitalsafe@gmail.com')} · ${escHtmlText(settings.phone || '01277714301')}</p>
        </section>`;
    } else {
      const latestNews = db.prepare("SELECT slug, title_ar, excerpt_ar, category FROM news WHERE status = 'published' ORDER BY published_at DESC LIMIT 3").all() as any[];
      const latestCourses = db
        .prepare('SELECT id, title_ar, summary_ar FROM trainings WHERE COALESCE(is_archived, 0) = 0 AND COALESCE(is_published, 1) = 1 ORDER BY id DESC LIMIT 3')
        .all() as any[];
      const latestComs = db.prepare('SELECT slug, name_ar, description_ar FROM committees WHERE is_active = 1 ORDER BY sort_order ASC LIMIT 6').all() as any[];

      bodySections = `
        <section class="sdg-ssr-panel">
          <h2>عن المبادرة والمظلة الرسمية</h2>
          <p class="sdg-ssr-lead">${escHtmlText(settings.about_summary_ar || pageDesc)}</p>
          <p class="sdg-ssr-meta">تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي.</p>
        </section>
        ${
          latestNews.length > 0
            ? `<section class="sdg-ssr-section"><h2>أحدث الأخبار والبيانات</h2><div class="sdg-ssr-grid">${latestNews
                .map((n) => renderCard(n.title_ar, n.excerpt_ar || '', `/news/${encodeURIComponent(n.slug)}`, n.category || 'أخبار المبادرة'))
                .join('')}</div></section>`
            : ''
        }
        ${
          latestCourses.length > 0
            ? `<section class="sdg-ssr-section"><h2>أحدث الدورات التدريبية</h2><div class="sdg-ssr-grid">${latestCourses
                .map((c) => renderCard(c.title_ar, c.summary_ar || '', `/courses/${c.id}`, 'الأكاديمية'))
                .join('')}</div></section>`
            : ''
        }
        ${
          latestComs.length > 0
            ? `<section class="sdg-ssr-section"><h2>اللجان وفرق العمل التخصصية</h2><div class="sdg-ssr-grid">${latestComs
                .map((c) => renderCard(c.name_ar, c.description_ar || '', `/committees/${encodeURIComponent(c.slug)}`, 'لجنة'))
                .join('')}</div></section>`
            : ''
        }`;
    }
  } catch {
    bodySections = '';
  }

  return `<style>
    .sdg-ssr-root{direction:rtl;font-family:'IBM Plex Sans Arabic','Cairo','Tajawal',system-ui,sans-serif;background:#F3F4F6;color:#111827;min-height:100vh;display:flex;flex-direction:column}
    .sdg-ssr-nav{background:#ffffff;border-bottom:1px solid #e5e7eb;padding:12px 20px}
    .sdg-ssr-nav-inner{max-width:1280px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px}
    .sdg-ssr-brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:#0B2545}
    .sdg-ssr-brand img{width:40px;height:40px;border-radius:10px;object-fit:contain;border:1px solid #e5e7eb;background:#fff}
    .sdg-ssr-brand strong{display:block;font-size:15px;font-weight:800}
    .sdg-ssr-brand span{display:block;font-size:11px;color:#475569}
    .sdg-ssr-links{display:flex;flex-wrap:wrap;gap:10px;list-style:none;margin:0;padding:0}
    .sdg-ssr-links a{text-decoration:none;color:#334155;font-size:13px;font-weight:600;padding:6px 10px;border-radius:8px}
    .sdg-ssr-links a:hover{background:#F3F4F6;color:#0B2545}
    .sdg-ssr-hero{background:#0B2545;color:#ffffff;padding:44px 20px;border-bottom:3px solid #13A89E}
    .sdg-ssr-hero-inner{max-width:1280px;margin:0 auto}
    .sdg-ssr-umbrella{font-size:12px;color:#5eead4;font-weight:600;margin:0 0 10px}
    .sdg-ssr-hero h1{margin:0 0 12px;font-family:'Cairo','Tajawal',sans-serif;font-size:clamp(26px,3.6vw,42px);font-weight:800;line-height:1.25;color:#ffffff}
    .sdg-ssr-hero p{margin:0;max-width:760px;font-size:15px;line-height:1.75;color:#e2e8f0}
    .sdg-ssr-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
    .sdg-ssr-btn{display:inline-block;padding:10px 18px;border-radius:10px;font-size:13px;font-weight:700;text-decoration:none}
    .sdg-ssr-btn-primary{background:#13A89E;color:#ffffff}
    .sdg-ssr-btn-outline{border:1px solid #13A89E;color:#ffffff}
    .sdg-ssr-main{max-width:1280px;width:100%;margin:0 auto;padding:32px 20px;flex:1;box-sizing:border-box;display:flex;flex-direction:column;gap:28px}
    .sdg-ssr-section h2,.sdg-ssr-panel h2{margin:0 0 14px;font-family:'Cairo','Tajawal',sans-serif;font-size:20px;font-weight:800;color:#0B2545}
    .sdg-ssr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}
    .sdg-ssr-card,.sdg-ssr-panel{background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:20px}
    .sdg-ssr-badge{display:inline-block;font-size:11px;font-weight:700;color:#0B2545;background:#e6f7f6;padding:3px 10px;border-radius:6px;margin-bottom:8px}
    .sdg-ssr-card h3{margin:0 0 8px;font-size:16px;font-weight:700;color:#0B2545}
    .sdg-ssr-card h3 a{text-decoration:none;color:inherit}
    .sdg-ssr-card p{margin:0 0 12px;font-size:13px;line-height:1.65;color:#475569}
    .sdg-ssr-more{font-size:12px;font-weight:700;color:#13A89E;text-decoration:none}
    .sdg-ssr-meta{font-size:13px;color:#475569;margin:0 0 10px}
    .sdg-ssr-lead{font-size:15px;line-height:1.8;color:#1e293b;margin:0 0 12px}
    .sdg-ssr-prose{font-size:14px;line-height:1.85;color:#334155;white-space:pre-line}
    .sdg-ssr-back{margin:16px 0 0}
    .sdg-ssr-back a{color:#13A89E;font-size:13px;font-weight:700;text-decoration:none}
    .sdg-ssr-footer{background:#0B2545;color:#e2e8f0;padding:24px 20px;font-size:13px;border-top:3px solid #13A89E}
    .sdg-ssr-footer-inner{max-width:1280px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px}
    .sdg-ssr-footer a{color:#5eead4;text-decoration:none}
  </style>
  <div class="sdg-ssr-root" dir="rtl" lang="ar">
    <header class="sdg-ssr-nav">
      <div class="sdg-ssr-nav-inner">
        <a class="sdg-ssr-brand" href="/">
          <img src="${escHtmlText(logoSrc)}" alt="${escHtmlText(siteNameAr)}" />
          <div>
            <strong>${escHtmlText(siteNameAr)}</strong>
            <span>${escHtmlText(siteNameEn)} · ${escHtmlText(slogan)}</span>
          </div>
        </a>
        <nav aria-label="التنقل الرئيسي">
          <ul class="sdg-ssr-links">
            ${navLinks.map((lnk) => `<li><a href="${escHtmlText(lnk.href)}">${escHtmlText(lnk.label)}</a></li>`).join('')}
          </ul>
        </nav>
      </div>
    </header>
    <section class="sdg-ssr-hero">
      <div class="sdg-ssr-hero-inner">
        <p class="sdg-ssr-umbrella">${escHtmlText(settings.umbrella_text_ar || 'تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — إشهار رقم 1279 لسنة 2025')}</p>
        <h1>${escHtmlText(pageHeading)}</h1>
        <p>${escHtmlText(pageDesc)}</p>
        <div class="sdg-ssr-actions">
          <a class="sdg-ssr-btn sdg-ssr-btn-primary" href="/join">انضم إلى المبادرة الآن</a>
          <a class="sdg-ssr-btn sdg-ssr-btn-outline" href="/courses">أكاديمية التدريب والدورات</a>
        </div>
      </div>
    </section>
    <main class="sdg-ssr-main">
      ${bodySections}
    </main>
    <footer class="sdg-ssr-footer">
      <div class="sdg-ssr-footer-inner">
        <span>${escHtmlText(siteNameAr)} · ${escHtmlText(settings.email || 'generationdigitalsafe@gmail.com')} · ${escHtmlText(settings.phone || '01277714301')}</span>
        <span><a href="/sitemap.xml">خريطة الموقع XML</a> · <a href="/robots.txt">robots.txt</a></span>
      </div>
    </footer>
  </div>`;
}

export function syncPublicSeoFiles(explicitBaseUrl?: string): { baseUrl: string; sitemapPath: string; robotsPath: string } {
  const candidate = normalizeOrigin(explicitBaseUrl);
  const baseUrl = candidate && !isInternalOrLocalOrigin(candidate) ? candidate : resolveStaticBaseUrl();
  const sitemapXml = buildSitemapXml(baseUrl);
  const sitemapIndexXml = buildSitemapIndexXml(baseUrl);
  const robotsTxt = buildRobotsTxt(baseUrl);

  const publicDir = path.resolve(process.cwd(), 'public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  const publicSitemap = path.join(publicDir, 'sitemap.xml');
  const publicSitemapIndex = path.join(publicDir, 'sitemap_index.xml');
  const publicRobots = path.join(publicDir, 'robots.txt');
  fs.writeFileSync(publicSitemap, sitemapXml, 'utf8');
  fs.writeFileSync(publicSitemapIndex, sitemapIndexXml, 'utf8');
  fs.writeFileSync(publicRobots, robotsTxt, 'utf8');

  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');
    fs.writeFileSync(path.join(distDir, 'sitemap_index.xml'), sitemapIndexXml, 'utf8');
    fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');
  }

  return { baseUrl, sitemapPath: publicSitemap, robotsPath: publicRobots };
}
