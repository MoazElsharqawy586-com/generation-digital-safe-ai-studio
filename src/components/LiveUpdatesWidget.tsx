import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Calendar, CheckCircle2, ExternalLink, MessageCircle, Share2, Sparkles, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from './SafeImage';
import { OFFICIAL_SITE_ORIGIN, trackEvent, trackPageView } from '../lib/analytics';
import { deduplicateUpdates, formatDateISO } from '../lib/dateFormat';
import type { SiteUpdateItem, SiteUpdateType } from '../types';

const SEEN_STORAGE_KEY = 'sdg_seen_updates_v1';

const UPDATE_TYPE_BADGES: Record<string, { ar: string; en: string; cls: string }> = {
  news: { ar: 'خبر', en: 'News', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  partner: { ar: 'شراكة', en: 'Partner', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  event: { ar: 'فعالية', en: 'Event', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  training: { ar: 'تدريب', en: 'Training', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  announcement: { ar: 'إعلان رسمي', en: 'Announcement', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  achievement: { ar: 'إنجاز وتكريم', en: 'Achievement', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
  committee: { ar: 'لجنة / فريق', en: 'Committee', cls: 'bg-slate-100 text-slate-800 border-slate-300' },
  library: { ar: 'المكتبة الرقمية', en: 'Library', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
  volunteering: { ar: 'تطوع وانضمام', en: 'Volunteering', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
};

export function resolveCanonicalOrigin(configuredSiteUrl?: string): string {
  const rawSiteUrl = (configuredSiteUrl || '').trim().replace(/\/+$/, '');
  const isInternal = /(localhost|127\.0\.0\.1|ais-dev-|ais-pre-)/i.test(rawSiteUrl);
  return rawSiteUrl && !isInternal ? rawSiteUrl : OFFICIAL_SITE_ORIGIN;
}

export function buildShareUrl(targetPath: string, configuredSiteUrl?: string): string {
  const origin = resolveCanonicalOrigin(configuredSiteUrl);
  return targetPath.startsWith('http')
    ? targetPath
    : `${origin}${targetPath.startsWith('/') ? targetPath : `/${targetPath}`}`;
}

export function buildWhatsappShareHref(title: string, targetPath: string, configuredSiteUrl?: string): string {
  const fullUrl = buildShareUrl(targetPath, configuredSiteUrl);
  return `https://wa.me/?text=${encodeURIComponent(`${title}\n${fullUrl}`)}`;
}

export function buildFacebookShareHref(targetPath: string, configuredSiteUrl?: string): string {
  const fullUrl = buildShareUrl(targetPath, configuredSiteUrl);
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(fullUrl)}`;
}

export function buildTelegramShareHref(title: string, targetPath: string, configuredSiteUrl?: string): string {
  const fullUrl = buildShareUrl(targetPath, configuredSiteUrl);
  return `https://t.me/share/url?url=${encodeURIComponent(fullUrl)}&text=${encodeURIComponent(title)}`;
}

export function extractYoutubeThumbnail(url?: string): string {
  const u = (url || '').trim();
  if (!u) return '';
  const m = u.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i);
  return m ? `https://img.youtube.com/vi/${m[1]}/hqdefault.jpg` : '';
}

export function resolveGalleryItemImage(item?: { media_type?: string; thumbnail_url?: string; url?: string } | null): string {
  if (!item) return '';
  const thumb = (item.thumbnail_url || '').trim();
  if (thumb && !/\.(mp4|webm|ogg|mov)(\?|$)/i.test(thumb)) return thumb;
  const ytThumb = extractYoutubeThumbnail(item.url);
  if (ytThumb) return ytThumb;
  const url = (item.url || '').trim();
  if (item.media_type === 'video' || /\.(mp4|webm|ogg|mov)(\?|$)/i.test(url)) return '';
  return url;
}

export function getUpdateSharePath(item: Pick<SiteUpdateItem, 'id' | 'target_url'>): string {
  const target = (item.target_url || '').trim();
  const isSpecificTarget =
    /^\/news\/[^/]+$/i.test(target) ||
    /^\/events\/\d+$/i.test(target) ||
    /^\/courses\/\d+$/i.test(target) ||
    /^\/trainings\/\d+$/i.test(target) ||
    /^\/projects\/\d+$/i.test(target) ||
    /^\/gallery\/\d+$/i.test(target) ||
    /^\/partners\/\d+$/i.test(target) ||
    /^\/library\/\d+$/i.test(target) ||
    /^\/committees\/[^/]+$/i.test(target) ||
    /^\/leadership\/\d+$/i.test(target) ||
    /^\/updates\/\d+$/i.test(target);
  if (isSpecificTarget) return target;
  return `/updates/${item.id}`;
}

export function applyItemSeoMeta(opts: {
  title: string;
  description: string;
  path: string;
  image?: string;
  type?: 'website' | 'article';
  siteUrl?: string;
  fallbackImage?: string;
  keywords?: string;
}): void {
  const origin = resolveCanonicalOrigin(opts.siteUrl);
  const canonicalUrl = buildShareUrl(opts.path, opts.siteUrl);
  const rawImg = (opts.image || '').trim() || (opts.fallbackImage || '').trim();
  const fullImg = rawImg
    ? rawImg.startsWith('http')
      ? rawImg
      : `${origin}${rawImg.startsWith('/') ? rawImg : `/${rawImg}`}`
    : '';
  const cleanDesc = (opts.description || opts.title).replace(/\s+/g, ' ').trim().slice(0, 165);

  document.title = opts.title;

  let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = canonicalUrl;

  const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
    if (!content) return;
    let el = document.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  upsertMeta('name', 'description', cleanDesc);
  if (opts.keywords) upsertMeta('name', 'keywords', opts.keywords);
  upsertMeta('name', 'robots', 'index, follow');
  upsertMeta('property', 'og:type', opts.type || 'article');
  upsertMeta('property', 'og:title', opts.title);
  upsertMeta('property', 'og:description', cleanDesc);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('name', 'twitter:title', opts.title);
  upsertMeta('name', 'twitter:description', cleanDesc);
  if (fullImg) {
    upsertMeta('property', 'og:image', fullImg);
    upsertMeta('property', 'og:image:secure_url', fullImg);
    upsertMeta('name', 'twitter:image', fullImg);
  }
  trackPageView(opts.path, opts.title);
}

export const LiveUpdatesWidget: React.FC = () => {
  const { t, lang, navigate, liveVersion, currentPath, settings } = useApp();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SiteUpdateItem[]>([]);
  const [filterType, setFilterType] = useState<string>('all');
  const [seenIds, setSeenIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(SEEN_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(Number).filter(Boolean) : [];
    } catch {
      return [];
    }
  });
  const [liveToast, setLiveToast] = useState<SiteUpdateItem | null>(null);
  const [showSubscribe, setShowSubscribe] = useState(false);
  const [subForm, setSubForm] = useState({ full_name: '', phone: '', consent_given: false });
  const [subStatus, setSubStatus] = useState<{ ok?: boolean; msg?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const shouldHide =
    currentPath.startsWith('/admin') ||
    currentPath.startsWith('/dashboard') ||
    currentPath.startsWith('/academy/room/');

  useEffect(() => {
    if (shouldHide) return;
    let active = true;
    fetch('/api/public/updates?limit=12')
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => {
        if (!active) return;
        const rawItems: SiteUpdateItem[] = Array.isArray(d?.items) ? d.items : [];
        const nextItems = deduplicateUpdates(rawItems);
        setItems((prev) => {
          if (prev.length > 0 && nextItems.length > 0 && nextItems[0].id !== prev[0].id) {
            setLiveToast(nextItems[0]);
            window.setTimeout(() => setLiveToast(null), 6000);
          }
          return nextItems;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [liveVersion, shouldHide]);

  const unreadCount = useMemo(() => {
    if (items.length === 0) return 0;
    return items.filter((item) => !seenIds.includes(item.id)).length;
  }, [items, seenIds]);

  const markVisibleSeen = () => {
    const merged = Array.from(new Set([...seenIds, ...items.map((i) => i.id)])).slice(-60);
    setSeenIds(merged);
    try {
      localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage quota errors
    }
  };

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setLiveToast(null);
      markVisibleSeen();
      trackEvent('open_live_updates_widget', { count: items.length });
    }
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubStatus(null);
    try {
      const res = await fetch('/api/public/whatsapp/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: subForm.full_name,
          phone: subForm.phone,
          consent_given: subForm.consent_given,
          consent_source: 'floating_updates_widget'
        })
      });
      const d = await res.json();
      if (!res.ok) {
        setSubStatus({ ok: false, msg: d.error || t('تعذر إتمام الاشتراك', 'Subscription failed') });
      } else {
        setSubStatus({ ok: true, msg: d.message });
        setSubForm({ full_name: '', phone: '', consent_given: false });
      }
    } catch {
      setSubStatus({ ok: false, msg: t('تعذر الاتصال بالخادم', 'Network error') });
    } finally {
      setSubmitting(false);
    }
  };

  if (shouldHide) return null;

  const filteredItems =
    filterType === 'all' ? items : items.filter((item) => item.update_type === filterType);

  const availableTypes = Array.from(new Set(items.map((i) => i.update_type))) as SiteUpdateType[];

  return (
    <div
      className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2.5"
      aria-label={t('تابع جديد المبادرة', 'Follow Initiative Updates')}
    >
      {/* New Live Update Toast */}
      {liveToast && !open && (
        <button
          type="button"
          onClick={handleToggle}
          className="max-w-[280px] sm:max-w-xs text-start bg-white border border-blue-200 shadow-xl rounded-2xl p-3 flex items-start gap-2.5 hover:border-blue-400 transition-colors"
        >
          <span className="w-7 h-7 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold text-blue-700">
              {t('تحديث جديد مباشر', 'New Live Update')}
            </span>
            <span className="block text-xs font-semibold text-slate-900 line-clamp-2">
              {t(liveToast.title_ar, liveToast.title_en)}
            </span>
          </span>
        </button>
      )}

      {/* Expandable Floating Updates Drawer */}
      {open && (
        <div className="w-[calc(100vw-2rem)] sm:w-[400px] max-h-[76vh] bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
          <div className="bg-[#0a192f] text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-bold font-display truncate">
                  {t('تابع جديد المبادرة', 'Latest Initiative Updates')}
                </h2>
                <p className="text-[11px] text-cyan-300 truncate">
                  {t('تحديثات مباشرة للأخبار والدورات والفعاليات', 'Live feed for news, courses & events')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('إغلاق نافذة التحديثات', 'Close updates panel')}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Filter Pills */}
          {availableTypes.length > 1 && (
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => setFilterType('all')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border whitespace-nowrap ${
                  filterType === 'all'
                    ? 'bg-[#0a192f] text-white border-[#0a192f]'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {t('الكل', 'All')}
              </button>
              {availableTypes.map((typeKey) => {
                const meta = UPDATE_TYPE_BADGES[typeKey] || UPDATE_TYPE_BADGES.announcement;
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onClick={() => setFilterType(typeKey)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border whitespace-nowrap ${
                      filterType === typeKey
                        ? 'bg-[#0a192f] text-white border-[#0a192f]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {lang === 'ar' ? meta.ar : meta.en}
                  </button>
                );
              })}
            </div>
          )}

          {/* Body: Updates Feed or WhatsApp Opt-in */}
          {showSubscribe ? (
            <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-950 font-display">
                  {t('تنبيهات واتساب الرسمية', 'Official WhatsApp Alerts')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSubscribe(false)}
                  className="text-blue-700 font-semibold hover:underline"
                >
                  {t('العودة للتحديثات', 'Back to updates')}
                </button>
              </div>
              <p className="text-slate-600 leading-relaxed">
                {t(
                  'سجّل رقم واتساب لاستلام إشعارات أخبار المبادرة والدورات التدريبية والفعاليات فور نشرها.',
                  'Subscribe with your WhatsApp number to receive official initiative announcements and training alerts.'
                )}
              </p>
              {subStatus && (
                <div
                  className={`p-3 rounded-xl border ${
                    subStatus.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <p className="font-semibold flex items-start gap-1.5">
                    {subStatus.ok && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                    <span>{subStatus.msg}</span>
                  </p>
                </div>
              )}
              <form onSubmit={handleSubscribe} className="space-y-2.5">
                <input
                  placeholder={t('الاسم (اختياري)', 'Your name (optional)')}
                  value={subForm.full_name}
                  onChange={(e) => setSubForm({ ...subForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
                <input
                  required
                  dir="ltr"
                  placeholder="01XXXXXXXXX or +201XXXXXXXXX"
                  value={subForm.phone}
                  onChange={(e) => setSubForm({ ...subForm, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
                />
                <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={subForm.consent_given}
                    onChange={(e) => setSubForm({ ...subForm, consent_given: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>
                    {t(
                      'أوافق على استلام إشعارات وتحديثات مبادرة جيل رقمي آمن عبر واتساب ويمكنني إلغاء الاشتراك في أي وقت.',
                      'I consent to receive official Safe Digital Generation updates via WhatsApp.'
                    )}
                  </span>
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-colors"
                >
                  {submitting ? t('جارٍ الحفظ...', 'Saving...') : t('تفعيل الاشتراك', 'Subscribe to Alerts')}
                </button>
              </form>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
              {filteredItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {t('لا توجد تحديثات منشورة حاليًا.', 'No published updates right now.')}
                </div>
              ) : (
                filteredItems.map((item) => {
                  const badgeMeta = UPDATE_TYPE_BADGES[item.update_type] || UPDATE_TYPE_BADGES.announcement;
                  const title = t(item.title_ar, item.title_en);
                  const summary = t(item.summary_ar, item.summary_en);
                  const sharePath = getUpdateSharePath(item);
                  const waHref = buildWhatsappShareHref(title, sharePath, settings.site_url);
                  return (
                    <div key={item.id} className="p-3.5 hover:bg-slate-50/80 transition-colors space-y-2">
                      <div className="flex items-start gap-3">
                        {item.image_url ? (
                          <div className="w-14 h-14 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                            <SafeImage
                              src={item.image_url}
                              alt={title}
                              fallbackTitle={title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : null}
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className={`px-2 py-0.5 rounded-md border font-semibold ${badgeMeta.cls}`}>
                              {item.badge_ar || (lang === 'ar' ? badgeMeta.ar : badgeMeta.en)}
                            </span>
                            <span className="text-slate-400 font-mono-num inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {formatDateISO(item.published_at)}
                            </span>
                          </div>
                          <h3 className="text-xs sm:text-sm font-bold text-slate-950 leading-snug line-clamp-2">
                            {title}
                          </h3>
                          {summary && (
                            <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">{summary}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <a
                          href={item.target_url || '/'}
                          onClick={(e) => {
                            if (
                              item.target_url &&
                              !item.target_url.startsWith('http') &&
                              !e.metaKey &&
                              !e.ctrlKey &&
                              !e.shiftKey &&
                              !e.altKey
                            ) {
                              e.preventDefault();
                              setOpen(false);
                              navigate(item.target_url);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                        >
                          <span>{t('عرض التفاصيل', 'View Details')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => trackEvent('share', { method: 'whatsapp', content_type: item.update_type, item_id: String(item.id) })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
                        >
                          <Share2 className="w-3 h-3" />
                          <span>{t('مشاركة واتساب', 'WhatsApp')}</span>
                        </a>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Footer Bar */}
          <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px] shrink-0">
            <button
              type="button"
              onClick={() => setShowSubscribe((v) => !v)}
              className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{t('اشترك في تنبيهات واتساب', 'WhatsApp Alerts')}</span>
            </button>
            <a
              href="/news-and-events"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  setOpen(false);
                  navigate('/news-and-events');
                }
              }}
              className="font-semibold text-blue-700 hover:underline"
            >
              {t('المركز الإعلامي ←', 'Media Center →')}
            </a>
          </div>
        </div>
      )}

      {/* Floating Toggle Pill (Symmetrical Opposite Corner to FloatingSocialStack) */}
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-label={open ? t('إغلاق نافذة الجديد', 'Close latest updates') : t('تابع جديد المبادرة', 'Latest Initiative Updates')}
        className={`relative inline-flex items-center gap-2 rounded-full px-3.5 py-2.5 shadow-xl border font-bold text-xs text-white transition-all hover:scale-105 ${
          open
            ? 'bg-slate-900 hover:bg-slate-800 border-slate-600'
            : 'bg-[#0a192f] hover:bg-blue-900 border-cyan-400/60'
        }`}
      >
        {open ? <X className="w-4 h-4 shrink-0" /> : <Bell className="w-4 h-4 text-amber-300 shrink-0" />}
        <span>{open ? t('إغلاق', 'Close') : t('تابع جديد المبادرة', 'Latest Updates')}</span>
        {unreadCount > 0 && !open && (
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-emerald-500 text-white text-[11px] font-mono-num font-extrabold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  );
};
