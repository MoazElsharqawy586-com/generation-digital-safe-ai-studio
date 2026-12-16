import React, { useEffect, useState } from 'react';
import { BookOpen, Calendar, CheckCircle2, Copy, Download, ExternalLink, Film, Image as ImageIcon, MapPin, Search, Share2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/SafeImage';
import {
  applyItemSeoMeta,
  buildFacebookShareHref,
  buildShareUrl,
  buildTelegramShareHref,
  buildWhatsappShareHref,
  resolveGalleryItemImage
} from '../lib/shareUtils';
import { NewsletterSubscribeSection } from '../components/NewsletterSubscribeSection';
import { OFFICIAL_SITE_ORIGIN, trackEvent, trackPageView } from '../lib/analytics';
import type { AlbumItem, EventItem, GalleryItem, LibraryItem, NewsItem, SiteUpdateItem } from '../types';

interface NormalizedGalleryItem {
  url: string;
  alt: string;
  caption: string;
}

function normalizeGallery(raw?: string): NormalizedGalleryItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (typeof item === 'string') return { url: item, alt: '', caption: '' };
        if (item && typeof item === 'object' && item.url) {
          return {
            url: String(item.url),
            alt: String(item.alt || ''),
            caption: String(item.caption || '')
          };
        }
        return null;
      })
      .filter((x): x is NormalizedGalleryItem => Boolean(x && x.url));
  } catch {
    return [];
  }
}

export const NewsPage: React.FC<{ slug?: string }> = ({ slug }) => {
  const { t, navigate, settings, liveVersion } = useApp();
  const [list, setList] = useState<NewsItem[]>([]);
  const [article, setArticle] = useState<NewsItem | null>(null);
  const [category, setCategory] = useState('all');
  const [copied, setCopied] = useState(false);
  const [articleLightbox, setArticleLightbox] = useState<NormalizedGalleryItem | null>(null);

  useEffect(() => {
    if (slug) {
      fetch(`/api/public/news/${encodeURIComponent(slug)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: NewsItem | null) => {
          setArticle(d);
          if (d) {
            const siteTitle = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
            const pageTitle = `${d.title_ar} | ${siteTitle}`;
            const pageDesc = (d.excerpt_ar || d.content_ar || d.title_ar || '').replace(/\s+/g, ' ').trim().slice(0, 165);
            const rawSiteUrl = (settings.site_url || '').trim().replace(/\/+$/, '');
            const isInternal = /(localhost|127\.0\.0\.1|ais-dev-|ais-pre-)/i.test(rawSiteUrl);
            const canonicalOrigin = rawSiteUrl && !isInternal ? rawSiteUrl : OFFICIAL_SITE_ORIGIN;
            const canonicalUrl = `${canonicalOrigin}/news/${encodeURIComponent(d.slug)}`;
            document.title = pageTitle;
            const rawImg =
              d.share_image_url ||
              d.cover_image ||
              normalizeGallery(d.gallery_json)[0]?.url ||
              d.logo_url ||
              settings.og_image_url ||
              settings.logo_url ||
              '';
            const fullImg = rawImg ? (rawImg.startsWith('http') ? rawImg : `${canonicalOrigin}${rawImg.startsWith('/') ? rawImg : `/${rawImg}`}`) : '';
            const updateMeta = (attr: 'name' | 'property', key: string, content: string) => {
              if (!content) return;
              let el = document.querySelector(`meta[${attr}="${key}"]`);
              if (!el) {
                el = document.createElement('meta');
                el.setAttribute(attr, key);
                document.head.appendChild(el);
              }
              el.setAttribute('content', content);
            };
            const canonicalEl = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
            if (canonicalEl) canonicalEl.href = canonicalUrl;
            updateMeta('name', 'description', pageDesc);
            if (d.keywords) updateMeta('name', 'keywords', d.keywords);
            updateMeta('name', 'robots', 'index, follow');
            updateMeta('property', 'og:title', pageTitle);
            updateMeta('property', 'og:description', pageDesc);
            updateMeta('property', 'og:type', 'article');
            updateMeta('property', 'og:url', canonicalUrl);
            updateMeta('name', 'twitter:title', pageTitle);
            updateMeta('name', 'twitter:description', pageDesc);
            if (fullImg) {
              updateMeta('property', 'og:image', fullImg);
              updateMeta('property', 'og:image:secure_url', fullImg);
              updateMeta('name', 'twitter:image', fullImg);
            }
            trackPageView(`/news/${encodeURIComponent(d.slug)}`, pageTitle);
            trackEvent('news_view', { article_slug: d.slug, category: d.category || '' });
          }
        });
    } else {
      fetch('/api/public/news')
        .then((r) => r.json())
        .then((d) => setList(Array.isArray(d) ? d : []));
    }
  }, [slug, settings, liveVersion]);

  if (slug) {
    if (!article) {
      return (
        <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
          <p className="text-slate-600">{t('جارٍ التحميل أو الخبر غير موجود...', 'Loading or article not found...')}</p>
          <a
            href="/news"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                navigate('/news');
              }
            }}
            className="inline-block px-4 py-2 bg-blue-700 text-white rounded-lg text-sm"
          >
            {t('العودة للأخبار', 'Back to News')}
          </a>
        </div>
      );
    }

    const rawSiteUrl = (settings.site_url || '').trim().replace(/\/+$/, '');
    const isInternalOrigin = /(localhost|127\.0\.0\.1|ais-dev-|ais-pre-)/i.test(rawSiteUrl);
    const shareOrigin = rawSiteUrl && !isInternalOrigin ? rawSiteUrl : OFFICIAL_SITE_ORIGIN;
    const shareUrl = `${shareOrigin}/news/${encodeURIComponent(article.slug)}`;
    const shareTitle = article.title_ar;
    const extraGallery = normalizeGallery(article.gallery_json);

    const copyLink = () => {
      navigator.clipboard?.writeText(shareUrl);
      trackEvent('share', { method: 'copy_link', content_type: 'news', item_id: article.slug });
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    };

    return (
      <article className="bg-slate-50 min-h-screen py-10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8">
          <a
            href="/news"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                navigate('/news');
              }
            }}
            className="inline-block text-sm font-medium text-blue-700 hover:underline"
          >
            {t('← العودة إلى جميع الأخبار', '← Back to all news')}
          </a>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {article.cover_image && (
              <div className="aspect-[16/9] bg-slate-100 relative">
                <SafeImage
                  src={article.cover_image}
                  alt={article.cover_alt || article.title_ar}
                  fallbackTitle={article.title_ar}
                  className="w-full h-full object-cover"
                />
                {article.logo_url && (
                  <div className="absolute top-4 end-4 bg-white/95 p-1.5 rounded-xl border border-slate-200 shadow-sm">
                    <img src={article.logo_url} alt={article.department_ar || article.title_ar} className="w-12 h-12 object-contain rounded-lg" />
                  </div>
                )}
              </div>
            )}

            <div className="p-6 sm:p-10 space-y-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-blue-700">{article.category}</span>
                {article.department_ar && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-700">{article.department_ar}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{(article.published_at || '').slice(0, 10)}</span>
                <span aria-hidden="true">·</span>
                <span>{t('بقلم:', 'By:')} {article.author_name}</span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-bold text-slate-950 font-display leading-snug">
                {t(article.title_ar, article.title_en)}
              </h1>

              {article.excerpt_ar && (
                <p className="text-base sm:text-lg text-slate-600 leading-relaxed border-b border-slate-200 pb-6">
                  {t(article.excerpt_ar, article.excerpt_en)}
                </p>
              )}

              <div className="text-slate-800 leading-loose whitespace-pre-line text-base">
                {t(article.content_ar, article.content_en)}
              </div>

              {extraGallery.length > 0 && (
                <div className="space-y-3 pt-4">
                  <h2 className="text-sm font-bold text-slate-900">{t('صور إضافية للخبر', 'Additional Photos')}</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                    {extraGallery.map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setArticleLightbox(img)}
                        className="text-start rounded-xl overflow-hidden border border-slate-200 bg-slate-50 hover:border-blue-400 transition-colors flex flex-col"
                      >
                        <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                          <SafeImage src={img.url} alt={img.alt || `${article.title_ar} ${i + 1}`} className="w-full h-full object-cover" />
                        </div>
                        {img.caption && <p className="p-2.5 text-xs text-slate-600 leading-snug">{img.caption}</p>}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {article.keywords && (
                <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
                  <span>{t('الكلمات المفتاحية:', 'Keywords:')}</span> {article.keywords}
                </div>
              )}

              {/* Social Share Row (Facebook, WhatsApp, Telegram, Copy) */}
              <div className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <span className="text-sm font-semibold text-slate-800 inline-flex items-center gap-1.5">
                  <Share2 className="w-4 h-4 text-blue-700" />
                  <span>{t('مشاركة الخبر', 'Share Article')}</span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('share', { method: 'facebook', content_type: 'news', item_id: article.slug })}
                    className="px-3 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded-lg"
                  >
                    Facebook
                  </a>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`${shareTitle}\n${shareUrl}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'news', item_id: article.slug })}
                    className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg"
                  >
                    WhatsApp
                  </a>
                  <a
                    href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareTitle)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('share', { method: 'telegram', content_type: 'news', item_id: article.slug })}
                    className="px-3 py-1.5 text-xs font-semibold bg-sky-600 text-white rounded-lg"
                  >
                    Telegram
                  </a>
                  <button
                    type="button"
                    onClick={copyLink}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copied ? t('تم النسخ', 'Copied') : t('نسخ الرابط', 'Copy Link')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {articleLightbox && (
          <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4" onClick={() => setArticleLightbox(null)}>
            <div className="max-w-4xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 text-white">
                <span className="text-sm font-semibold">{articleLightbox.caption || articleLightbox.alt || article.title_ar}</span>
                <button type="button" onClick={() => setArticleLightbox(null)} className="p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
              </div>
              <div className="bg-black flex items-center justify-center max-h-[75vh]">
                <SafeImage src={articleLightbox.url} alt={articleLightbox.alt || article.title_ar} className="max-h-[75vh] w-auto object-contain" />
              </div>
            </div>
          </div>
        )}
      </article>
    );
  }

  const categories = ['all', ...Array.from(new Set(list.map((n) => n.category).filter(Boolean)))];
  const filtered = category === 'all' ? list : list.filter((n) => n.category === category);

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-cyan-400">{t('التغطيات والبيانات الرسمية', 'Official Press & Updates')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('أخبار مبادرة جيل رقمي آمن', 'Initiative News')}</h1>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border ${
                category === cat ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {cat === 'all' ? t('جميع التصنيفات', 'All') : cat}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
            <p className="text-base font-semibold text-slate-900">{t('لا توجد أخبار مطابقة حاليًا', 'No matching news articles right now')}</p>
            <p className="text-sm text-slate-500">{t('ستظهر الأخبار والبيانات الرسمية هنا فور نشرها.', 'Official news and announcements will appear here once published.')}</p>
          </div>
        ) : (
          <div className={`grid grid-cols-1 ${filtered.length === 1 ? 'md:grid-cols-1 max-w-2xl' : filtered.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-6`}>
            {filtered.map((item) => (
              <article
                key={item.id}
                className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors"
              >
                <a
                  href={`/news/${encodeURIComponent(item.slug)}`}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate(`/news/${item.slug}`);
                    }
                  }}
                  className="flex flex-col flex-1 group"
                >
                  <div className="aspect-[4/3] bg-slate-100 relative">
                    <SafeImage src={item.cover_image} alt={item.cover_alt || item.title_ar} fallbackTitle={item.title_ar} className="w-full h-full object-cover" />
                    {item.logo_url && (
                      <div className="absolute top-2.5 end-2.5 bg-white/95 p-1 rounded-lg border border-slate-200 shadow-sm">
                        <img src={item.logo_url} alt={item.department_ar || item.title_ar} className="w-8 h-8 object-contain rounded" />
                      </div>
                    )}
                  </div>
                  <div className="p-5 pb-3 space-y-2.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-blue-700">{item.category}</span>
                      {item.department_ar && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.department_ar}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{(item.published_at || '').slice(0, 10)}</span>
                    </div>
                    <h2 className="text-base font-bold text-slate-950 font-display leading-snug group-hover:text-blue-700 transition-colors">
                      {t(item.title_ar, item.title_en)}
                    </h2>
                    <p className="text-sm text-slate-600 line-clamp-2">{t(item.excerpt_ar, item.excerpt_en)}</p>
                  </div>
                </a>
                <div className="px-5 pb-4 pt-2 flex items-center justify-between gap-2">
                  <a
                    href={`/news/${encodeURIComponent(item.slug)}`}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        navigate(`/news/${item.slug}`);
                      }
                    }}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    {t('قراءة الخبر ←', 'Read more →')}
                  </a>
                  <a
                    href={buildWhatsappShareHref(item.title_ar, `/news/${encodeURIComponent(item.slug)}`, settings.site_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'news', item_id: item.slug })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>{t('واتساب', 'WhatsApp')}</span>
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const GalleryPage: React.FC<{ itemId?: number }> = ({ itemId }) => {
  const { t, navigate, settings, liveVersion } = useApp();
  const [albums, setAlbums] = useState<AlbumItem[]>([]);
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [activeAlbum, setActiveAlbum] = useState<number | 'all'>('all');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video'>('all');
  const [lightbox, setLightbox] = useState<GalleryItem | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const requestedId =
    itemId ||
    (typeof window !== 'undefined'
      ? Number(new URLSearchParams(window.location.search).get('item') || new URLSearchParams(window.location.search).get('id') || 0)
      : 0);

  useEffect(() => {
    fetch('/api/public/gallery')
      .then((r) => r.json())
      .then((d) => {
        const nextItems: GalleryItem[] = d.items || [];
        setAlbums(d.albums || []);
        setItems(nextItems);
        if (requestedId > 0) {
          const found = nextItems.find((x) => x.id === requestedId);
          if (found) setLightbox(found);
        }
      });
  }, [requestedId, liveVersion]);

  useEffect(() => {
    if (!lightbox) return;
    const siteTitle = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
    const itemTitle = lightbox.title_ar || lightbox.title_en || siteTitle;
    const itemImg = resolveGalleryItemImage(lightbox) || settings.og_image_url || settings.logo_url || '';
    applyItemSeoMeta({
      title: `${itemTitle} | ${siteTitle}`,
      description: lightbox.caption_ar || lightbox.alt_text || itemTitle,
      path: `/gallery/${lightbox.id}`,
      image: itemImg,
      type: 'article',
      siteUrl: settings.site_url
    });
  }, [lightbox, settings.site_name_ar, settings.site_url, settings.og_image_url, settings.logo_url]);

  const filtered = items.filter((i) => {
    const albumOk = activeAlbum === 'all' || i.album_id === activeAlbum;
    const typeOk = mediaFilter === 'all' || (mediaFilter === 'video' ? i.media_type === 'video' : i.media_type !== 'video');
    return albumOk && typeOk;
  });

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-cyan-400">{t('الأرشيف المرئي', 'Visual Archive')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('معرض الصور والفيديوهات', 'Photo & Video Gallery')}</h1>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveAlbum('all')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border ${
                activeAlbum === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {t('جميع الألبومات', 'All Albums')}
            </button>
            {albums.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setActiveAlbum(a.id)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg border ${
                  activeAlbum === a.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {t(a.title_ar, a.title_en)}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
            {(
              [
                ['all', t('الكل', 'All')],
                ['image', t('معرض الصور', 'Photos')],
                ['video', t('معرض الفيديوهات', 'Videos')]
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMediaFilter(k)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                  mediaFilter === k ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
            <p className="text-base font-semibold text-slate-900">{t('لا توجد صور أو فيديوهات منشورة حاليًا', 'No published photos or videos right now')}</p>
            <p className="text-sm text-slate-500">{t('سيتم نشر الألبومات والتوثيق المرئي للفعاليات والأنشطة هنا فور إضافتها.', 'Visual documentation and albums will appear here once published.')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((item) => (
              <div
                key={item.id}
                onClick={() => setLightbox(item)}
                className="cursor-pointer group bg-white border border-slate-200 rounded-2xl overflow-hidden hover:border-blue-400 transition-colors"
              >
                <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                  <SafeImage src={item.thumbnail_url || item.url} alt={item.alt_text || item.title_ar} fallbackTitle={item.title_ar} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  <div className="absolute top-3 end-3 p-1.5 rounded-lg bg-slate-950/70 text-white">
                    {item.media_type === 'video' ? <Film className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                  </div>
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 truncate">{t(item.title_ar, item.title_en)}</h3>
                    <span className="text-xs text-slate-400 font-mono-num shrink-0">{item.event_date}</span>
                  </div>
                  {item.caption_ar && <p className="text-xs text-slate-500 line-clamp-2">{item.caption_ar}</p>}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                    <a
                      href={buildWhatsappShareHref(item.title_ar, `/gallery/${item.id}`, settings.site_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'gallery', item_id: String(item.id) })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>{t('واتساب', 'WhatsApp')}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const url = buildShareUrl(`/gallery/${item.id}`, settings.site_url);
                        navigator.clipboard?.writeText(url);
                        trackEvent('share', { method: 'copy_link', content_type: 'gallery', item_id: String(item.id) });
                        setCopiedId(item.id);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{copiedId === item.id ? t('تم النسخ', 'Copied') : t('نسخ الرابط', 'Copy Link')}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => {
            setLightbox(null);
            if (requestedId > 0) navigate('/gallery');
          }}
        >
          <div className="max-w-4xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 text-white">
              <div className="min-w-0">
                <span className="text-sm font-semibold block truncate">{t(lightbox.title_ar, lightbox.title_en)}</span>
                {lightbox.caption_ar && <span className="text-xs text-slate-400 block truncate">{lightbox.caption_ar}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={buildWhatsappShareHref(lightbox.title_ar, `/gallery/${lightbox.id}`, settings.site_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'gallery', item_id: String(lightbox.id) })}
                  className="text-xs px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 rounded-md font-semibold"
                >
                  {t('واتساب', 'WhatsApp')}
                </a>
                <a
                  href={buildFacebookShareHref(`/gallery/${lightbox.id}`, settings.site_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('share', { method: 'facebook', content_type: 'gallery', item_id: String(lightbox.id) })}
                  className="text-xs px-2.5 py-1 bg-blue-600 hover:bg-blue-500 rounded-md font-semibold"
                >
                  Facebook
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const url = buildShareUrl(`/gallery/${lightbox.id}`, settings.site_url);
                    navigator.clipboard?.writeText(url);
                    trackEvent('share', { method: 'copy_link', content_type: 'gallery', item_id: String(lightbox.id) });
                    setCopiedId(lightbox.id);
                    setTimeout(() => setCopiedId(null), 1800);
                  }}
                  className="text-xs px-2.5 py-1 bg-slate-700 hover:bg-slate-600 rounded-md font-semibold"
                >
                  {copiedId === lightbox.id ? t('تم النسخ', 'Copied') : t('نسخ الرابط', 'Copy')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLightbox(null);
                    if (requestedId > 0) navigate('/gallery');
                  }}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75vh]">
              {lightbox.media_type === 'video' ? (
                lightbox.url.includes('youtube') || lightbox.url.includes('youtu.be') ? (
                  <a href={lightbox.url} target="_blank" rel="noopener noreferrer" className="p-10 text-cyan-400 underline">
                    {t('فتح الفيديو', 'Open Video')}
                  </a>
                ) : (
                  <video src={lightbox.url} controls className="max-h-[75vh] w-full" />
                )
              ) : (
                <SafeImage src={lightbox.url} alt={lightbox.alt_text || lightbox.title_ar} className="max-h-[75vh] w-auto object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const LibraryPage: React.FC<{ itemId?: number }> = ({ itemId }) => {
  const { t, navigate, settings, liveVersion } = useApp();
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [cat, setCat] = useState('all');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const requestedId =
    itemId ||
    (typeof window !== 'undefined'
      ? Number(new URLSearchParams(window.location.search).get('item') || new URLSearchParams(window.location.search).get('id') || 0)
      : 0);

  useEffect(() => {
    fetch('/api/public/library')
      .then((r) => r.json())
      .then((d) => setItems(Array.isArray(d) ? d : []));
  }, [liveVersion]);

  const focusedItem = requestedId > 0 ? items.find((x) => x.id === requestedId) || null : null;

  useEffect(() => {
    if (!focusedItem) return;
    const siteTitle = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
    applyItemSeoMeta({
      title: `${focusedItem.title_ar} | ${siteTitle}`,
      description: focusedItem.description_ar || focusedItem.description_en || focusedItem.title_ar,
      path: `/library/${focusedItem.id}`,
      image: focusedItem.cover_image || settings.og_image_url || settings.logo_url || '',
      type: 'article',
      siteUrl: settings.site_url
    });
  }, [focusedItem, settings.site_name_ar, settings.site_url, settings.og_image_url, settings.logo_url]);

  const cats = [
    ['all', t('الكل', 'All')],
    ['pdf_guide', t('ملفات PDF وأدلة', 'PDF Guides')],
    ['awareness_kit', t('حقائب توعوية', 'Awareness Kits')],
    ['training_material', t('مواد تدريبية', 'Training Materials')],
    ['ebook', t('كتب إلكترونية', 'E-Books')],
    ['useful_link', t('روابط مفيدة', 'Useful Links')],
    ['educational_video', t('فيديوهات تعليمية', 'Educational Videos')],
    ['security_tool', t('أدوات الأمن الرقمي', 'Digital Security Tools')]
  ];

  const filtered = focusedItem ? [focusedItem] : cat === 'all' ? items : items.filter((i) => i.category === cat);

  const handleOpen = async (item: LibraryItem) => {
    await fetch(`/api/public/library/${item.id}/download`, { method: 'POST' });
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, downloads_count: x.downloads_count + 1 } : x)));
    const target = item.file_url || item.external_url;
    if (target) window.open(target, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-cyan-400">{t('المعرفة المفتوحة والأدلة التوعوية', 'Open Knowledge Base')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">
            {focusedItem ? t(focusedItem.title_ar, focusedItem.title_en) : t('المكتبة الرقمية', 'Digital Library')}
          </h1>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {focusedItem && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-blue-200 rounded-xl px-4 py-3 text-sm">
            <span className="font-semibold text-slate-900">{t('عرض المادة المحددة من المكتبة الرقمية', 'Viewing selected digital library item')}</span>
            <a
              href="/library"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/library');
                }
              }}
              className="text-blue-700 font-bold hover:underline"
            >
              {t('← عرض جميع مواد المكتبة', '← View all library resources')}
            </a>
          </div>
        )}

        {!focusedItem && (
          <div className="flex flex-wrap gap-2">
            {cats.map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCat(k)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  cat === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
            <p className="text-base font-semibold text-slate-900">{t('لا توجد مقالات أو أدلة منشورة حاليًا', 'No articles or guides published right now')}</p>
            <p className="text-sm text-slate-500">{t('ستتوفر الأدلة التوعوية والمقالات والمواد التدريبية هنا فور نشرها.', 'Awareness guides, articles, and resources will appear here once published.')}</p>
          </div>
        ) : (
          <div className={focusedItem ? 'max-w-2xl mx-auto' : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'}>
            {filtered.map((item) => (
              <div key={item.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between">
                <div>
                  {item.cover_image && (
                    <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                      <SafeImage src={item.cover_image} alt={item.title_ar} fallbackTitle={item.title_ar} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="p-6 pb-3 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5 text-blue-700 font-semibold">
                        <BookOpen className="w-4 h-4" />
                        {cats.find(([k]) => k === item.category)?.[1] || item.category}
                      </span>
                      <span className="font-mono-num">{item.downloads_count} {t('استخدام', 'uses')}</span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-950 font-display">{t(item.title_ar, item.title_en)}</h2>
                    <p className="text-sm text-slate-600 leading-relaxed">{t(item.description_ar, item.description_en)}</p>
                  </div>
                </div>
                <div className="p-6 pt-3 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => handleOpen(item)}
                    className="inline-flex items-center justify-center gap-2 w-full py-2.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl transition-colors"
                  >
                    {item.file_url ? <Download className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />}
                    <span>{item.file_url ? t('تحميل الملف', 'Download File') : t('فتح المورد', 'Open Resource')}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <a
                      href={buildWhatsappShareHref(item.title_ar, `/library/${item.id}`, settings.site_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'library', item_id: String(item.id) })}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{t('واتساب', 'WhatsApp')}</span>
                    </a>
                    <a
                      href={buildFacebookShareHref(`/library/${item.id}`, settings.site_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackEvent('share', { method: 'facebook', content_type: 'library', item_id: String(item.id) })}
                      className="inline-flex items-center justify-center px-3 py-2 text-xs font-semibold bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 rounded-xl transition-colors"
                    >
                      Facebook
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const url = buildShareUrl(`/library/${item.id}`, settings.site_url);
                        navigator.clipboard?.writeText(url);
                        trackEvent('share', { method: 'copy_link', content_type: 'library', item_id: String(item.id) });
                        setCopiedId(item.id);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedId === item.id ? t('تم النسخ', 'Copied') : t('نسخ', 'Copy')}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const NewsAndEventsPage: React.FC = () => {
  const { t, navigate, settings, liveVersion } = useApp();
  const [news, setNews] = useState<NewsItem[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [tab, setTab] = useState<'all' | 'news' | 'events'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [regForm, setRegForm] = useState({ full_name: '', email: '', phone: '', governorate: '', notes: '' });
  const [regMsg, setRegMsg] = useState('');

  useEffect(() => {
    Promise.all([
      fetch('/api/public/news').then((r) => (r.ok ? r.json() : [])),
      fetch('/api/public/events').then((r) => (r.ok ? r.json() : []))
    ])
      .then(([nData, eData]) => {
        setNews(Array.isArray(nData) ? nData : []);
        setEvents(Array.isArray(eData) ? eData : []);
      })
      .finally(() => setLoading(false));
  }, [liveVersion]);

  const q = search.trim().toLowerCase();
  const filteredNews = news.filter(
    (n) => !q || n.title_ar?.toLowerCase().includes(q) || n.excerpt_ar?.toLowerCase().includes(q) || n.category?.toLowerCase().includes(q)
  );
  const filteredEvents = events.filter(
    (e) => !q || e.title_ar?.toLowerCase().includes(q) || e.description_ar?.toLowerCase().includes(q) || e.location?.toLowerCase().includes(q)
  );

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    const res = await fetch(`/api/public/events/${selectedEvent.id}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regForm)
    });
    const data = await res.json();
    if (res.ok) {
      trackEvent('event_register', { event_id: selectedEvent.id, source: 'news_and_events' });
      setRegMsg(data.message);
      setRegForm({ full_name: '', email: '', phone: '', governorate: '', notes: '' });
    } else {
      setRegMsg(data.error || 'تعذر التسجيل');
    }
  };

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-cyan-400">{t('المركز الإعلامي والأنشطة الميدانية', 'Media Center & Field Activities')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('الأخبار والأنشطة والفعاليات', 'News, Activities & Events')}</h1>
          <p className="text-slate-300 max-w-2xl text-sm sm:text-base">
            {t(
              'تابع أحدث بيانات وأخبار مبادرة جيل رقمي آمن، إلى جانب الورش والندوات والفعاليات القادمة وإمكانية تسجيل الحضور مباشرة.',
              'Follow the latest initiative news, announcements, and upcoming workshops and community events.'
            )}
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
            {(
              [
                ['all', t('الكل', 'All')],
                ['news', t(`الأخبار (${filteredNews.length})`, `News (${filteredNews.length})`)],
                ['events', t(`الأنشطة والفعاليات (${filteredEvents.length})`, `Events (${filteredEvents.length})`)]
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  tab === key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('بحث في الأخبار والفعاليات...', 'Search news & events...')}
              className="w-full ps-9 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-slate-500 text-sm">{t('جارٍ التحميل...', 'Loading...')}</div>
        ) : (
          <div className="space-y-12">
            {(tab === 'all' || tab === 'events') && (
              <section className="space-y-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">{t('الأنشطة والفعاليات', 'Activities & Events')}</h2>
                  <a
                    href="/events"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        navigate('/events');
                      }
                    }}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    {t('عرض صفحة الفعاليات المستقلة', 'Standalone Events View')}
                  </a>
                </div>

                {filteredEvents.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">{t('لا توجد فعاليات مطابقة حاليًا.', 'No matching events right now.')}</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {filteredEvents.map((ev) => (
                      <div key={ev.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                        <div className="aspect-[16/9] bg-slate-100 relative">
                          <SafeImage src={ev.cover_image} alt={ev.cover_alt || ev.title_ar} fallbackTitle={ev.title_ar} className="w-full h-full object-cover" />
                          {ev.logo_url && (
                            <div className="absolute top-3 end-3 bg-white/95 p-1 rounded-lg border border-slate-200 shadow-sm">
                              <img src={ev.logo_url} alt={ev.title_ar} className="w-8 h-8 object-contain rounded" />
                            </div>
                          )}
                        </div>
                        <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-mono-num inline-flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-blue-700" /> {ev.event_date}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-blue-700" /> {ev.location}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-blue-700">
                                {ev.status === 'upcoming' ? t('قادم', 'Upcoming') : ev.status === 'ongoing' ? t('جاري', 'Ongoing') : t('منتهي', 'Completed')}
                              </span>
                            </div>
                            <h3 className="text-lg font-bold text-slate-950 font-display">{t(ev.title_ar, ev.title_en)}</h3>
                            <p className="text-sm text-slate-600 leading-relaxed">{t(ev.description_ar, ev.description_en)}</p>
                          </div>
                          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-slate-500">{ev.organizer}</span>
                            <div className="flex items-center gap-2">
                              <a
                                href={buildWhatsappShareHref(ev.title_ar, `/events/${ev.id}`, settings.site_url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'event', item_id: String(ev.id) })}
                                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                <span>{t('واتساب', 'WhatsApp')}</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedEvent(ev);
                                  setRegMsg('');
                                }}
                                className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
                              >
                                {t('سجل حضورك الآن', 'Register Now')}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {(tab === 'all' || tab === 'news') && (
              <section className="space-y-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">{t('الأخبار والبيانات الرسمية', 'News & Press Releases')}</h2>
                  <a
                    href="/news"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        navigate('/news');
                      }
                    }}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    {t('أرشيف الأخبار بالتصنيفات', 'News Archive')}
                  </a>
                </div>

                {filteredNews.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">{t('لا توجد أخبار منشورة مطابقة حاليًا.', 'No matching news articles right now.')}</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {filteredNews.map((item) => (
                      <article
                        key={item.id}
                        className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors"
                      >
                        <a
                          href={`/news/${encodeURIComponent(item.slug)}`}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                              e.preventDefault();
                              navigate(`/news/${item.slug}`);
                            }
                          }}
                          className="flex flex-col flex-1 group"
                        >
                          <div className="aspect-[4/3] bg-slate-100 relative">
                            <SafeImage src={item.cover_image} alt={item.cover_alt || item.title_ar} fallbackTitle={item.title_ar} className="w-full h-full object-cover" />
                            {item.logo_url && (
                              <div className="absolute top-2.5 end-2.5 bg-white/95 p-1 rounded-lg border border-slate-200 shadow-sm">
                                <img src={item.logo_url} alt={item.department_ar || item.title_ar} className="w-8 h-8 object-contain rounded" />
                              </div>
                            )}
                          </div>
                          <div className="p-5 pb-3 space-y-2.5 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-semibold text-blue-700">{item.category}</span>
                              {item.department_ar && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.department_ar}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">{(item.published_at || '').slice(0, 10)}</span>
                            </div>
                            <h3 className="text-base font-bold text-slate-950 font-display leading-snug group-hover:text-blue-700 transition-colors">
                              {t(item.title_ar, item.title_en)}
                            </h3>
                            <p className="text-sm text-slate-600 line-clamp-2">{t(item.excerpt_ar, item.excerpt_en)}</p>
                          </div>
                        </a>
                        <div className="px-5 pb-4 pt-2 flex items-center justify-between gap-2">
                          <a
                            href={`/news/${encodeURIComponent(item.slug)}`}
                            onClick={(e) => {
                              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                e.preventDefault();
                                navigate(`/news/${item.slug}`);
                              }
                            }}
                            className="text-xs font-semibold text-blue-700 hover:underline"
                          >
                            {t('قراءة الخبر ←', 'Read more →')}
                          </a>
                          <a
                            href={buildWhatsappShareHref(item.title_ar, `/news/${encodeURIComponent(item.slug)}`, settings.site_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'news', item_id: item.slug })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
                          >
                            <Share2 className="w-3 h-3" />
                            <span>{t('واتساب', 'WhatsApp')}</span>
                          </a>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        <div className="pt-4">
          <NewsletterSubscribeSection compact consentSource="media_center_newsletter" />
        </div>
      </div>

      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold font-display text-slate-950">{t('التسجيل في الفعالية', 'Event Registration')}</h3>
              <button type="button" onClick={() => setSelectedEvent(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-medium text-blue-700">{selectedEvent.title_ar}</p>
            {regMsg ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>{regMsg}</span>
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <input required placeholder={t('الاسم بالكامل', 'Full Name')} value={regForm.full_name} onChange={(e) => setRegForm({ ...regForm, full_name: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
                <input required type="email" placeholder={t('البريد الإلكتروني', 'Email')} value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
                <input required placeholder={t('رقم الهاتف / واتساب', 'Phone / WhatsApp')} value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
                <input placeholder={t('المحافظة', 'Governorate')} value={regForm.governorate} onChange={(e) => setRegForm({ ...regForm, governorate: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
                <button type="submit" className="w-full py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl">
                  {t('تأكيد التسجيل', 'Confirm Registration')}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const UpdateDetailPage: React.FC<{ updateId: number }> = ({ updateId }) => {
  const { t, navigate, settings, liveVersion } = useApp();
  const [item, setItem] = useState<SiteUpdateItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/public/updates/${updateId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: SiteUpdateItem | null) => {
        setItem(d);
        if (d) {
          const siteTitle = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
          applyItemSeoMeta({
            title: `${d.title_ar} | ${siteTitle}`,
            description: d.summary_ar || d.summary_en || d.title_ar,
            path: `/updates/${d.id}`,
            image: d.image_url || settings.og_image_url || settings.logo_url || '',
            type: 'article',
            siteUrl: settings.site_url
          });
        }
      })
      .finally(() => setLoading(false));
  }, [updateId, settings.site_name_ar, settings.site_url, settings.og_image_url, settings.logo_url, liveVersion]);

  if (loading) {
    return <div className="max-w-4xl mx-auto px-4 py-20 text-center text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>;
  }

  if (!item) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-slate-600">{t('التحديث غير موجود', 'Update not found')}</p>
        <a
          href="/news-and-events"
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              navigate('/news-and-events');
            }
          }}
          className="inline-block px-4 py-2 bg-blue-700 text-white rounded-lg text-sm"
        >
          {t('العودة إلى المركز الإعلامي', 'Back to Media Center')}
        </a>
      </div>
    );
  }

  const title = t(item.title_ar, item.title_en);
  const summary = t(item.summary_ar, item.summary_en);
  const sharePath = `/updates/${item.id}`;
  const shareUrl = buildShareUrl(sharePath, settings.site_url);

  return (
    <div className="bg-slate-50 min-h-screen py-10">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
        <a
          href="/"
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              navigate('/');
            }
          }}
          className="inline-block text-sm font-medium text-blue-700 hover:underline"
        >
          {t('← العودة إلى الصفحة الرئيسية', '← Back to Homepage')}
        </a>

        <article className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {item.image_url && (
            <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
              <SafeImage src={item.image_url} alt={title} fallbackTitle={title} className="w-full h-full object-cover" />
            </div>
          )}
          <div className="p-6 sm:p-10 space-y-5">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                {item.badge_ar || t('تحديث رسمي', 'Official Update')}
              </span>
              <span className="font-mono-num inline-flex items-center gap-1">
                <Calendar className="w-4 h-4 text-blue-700" />
                {String(item.published_at || '').slice(0, 10)}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display leading-snug">{title}</h1>
            {summary && <p className="text-slate-700 leading-relaxed whitespace-pre-line">{summary}</p>}

            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center gap-3">
              {item.target_url && item.target_url !== sharePath && (
                <a
                  href={item.target_url}
                  onClick={(e) => {
                    if (!item.target_url.startsWith('http') && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate(item.target_url);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl"
                >
                  <span>{t('فتح القسم المرتبط', 'Open Related Section')}</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <a
                href={buildWhatsappShareHref(item.title_ar, sharePath, settings.site_url)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('share', { method: 'whatsapp', content_type: item.update_type, item_id: String(item.id) })}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl"
              >
                <Share2 className="w-4 h-4" />
                <span>{t('واتساب', 'WhatsApp')}</span>
              </a>
              <a
                href={buildFacebookShareHref(sharePath, settings.site_url)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('share', { method: 'facebook', content_type: item.update_type, item_id: String(item.id) })}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 rounded-xl"
              >
                Facebook
              </a>
              <a
                href={buildTelegramShareHref(item.title_ar, sharePath, settings.site_url)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('share', { method: 'telegram', content_type: item.update_type, item_id: String(item.id) })}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 rounded-xl"
              >
                Telegram
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(shareUrl);
                  trackEvent('share', { method: 'copy_link', content_type: item.update_type, item_id: String(item.id) });
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl"
              >
                <Copy className="w-4 h-4" />
                <span>{copied ? t('تم النسخ', 'Copied') : t('نسخ الرابط', 'Copy Link')}</span>
              </button>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
};
