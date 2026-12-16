import { OFFICIAL_SITE_ORIGIN, trackPageView } from './analytics';
import type { SiteUpdateItem } from '../types';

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
