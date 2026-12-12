import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { BrandLogo, Committee, JoinQuestion, PartnerItem, SiteStats, UserSession } from '../types';
import { apiFetch, getStoredAuthToken, setStoredAuthToken } from '../lib/authFetch';
import { OFFICIAL_SITE_ORIGIN, trackPageView } from '../lib/analytics';
import { buildRouteSeoMap } from '../lib/seoConfig';
import { getInitialPreloadData } from '../lib/preloadData';

export type Lang = 'ar' | 'en';

interface AppContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (ar: string, en: string) => string;
  currentPath: string;
  navigate: (to: string) => void;
  settings: Record<string, string>;
  committees: Committee[];
  marqueePartners: PartnerItem[];
  brandLogos: BrandLogo[];
  joinQuestions: JoinQuestion[];
  stats: SiteStats;
  user: UserSession | null;
  authLoading: boolean;
  refreshBootstrap: () => Promise<void>;
  refreshUser: () => Promise<void>;
  applyAuthSession: (nextUser: UserSession | null, token?: string | null) => void;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
  liveVersion: number;
}

const defaultStats: SiteStats = {
  membersCount: 0,
  committeesCount: 9,
  trainingsCount: 4,
  eventsCount: 2,
  projectsCount: 2,
  partnersCount: 3,
  certificatesCount: 0
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialPreload = getInitialPreloadData()?.bootstrap;
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('sdg_lang') === 'en' ? 'en' : 'ar'));
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || '/');
  const [settings, setSettings] = useState<Record<string, string>>(() => initialPreload?.settings || {});
  const [committees, setCommittees] = useState<Committee[]>(() => initialPreload?.committees || []);
  const [marqueePartners, setMarqueePartners] = useState<PartnerItem[]>(() => initialPreload?.marqueePartners || []);
  const [brandLogos, setBrandLogos] = useState<BrandLogo[]>(() => initialPreload?.brandLogos || []);
  const [joinQuestions, setJoinQuestions] = useState<JoinQuestion[]>(() => initialPreload?.joinQuestions || []);
  const [stats, setStats] = useState<SiteStats>(() => initialPreload?.stats || defaultStats);
  const [user, setUser] = useState<UserSession | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(() => {
    const p = window.location.pathname || '/';
    return Boolean(getStoredAuthToken()) || p.startsWith('/admin') || p.startsWith('/dashboard') || p.startsWith('/member');
  });
  const [liveVersion, setLiveVersion] = useState(0);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    localStorage.setItem('sdg_lang', next);
    document.documentElement.lang = next;
    document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const applyThemeColors = useCallback((s: Record<string, string>) => {
    const root = document.documentElement;
    if (s.navy_color) root.style.setProperty('--sdg-navy', s.navy_color);
    if (s.primary_color) root.style.setProperty('--sdg-primary', s.primary_color);
    if (s.cyan_color) root.style.setProperty('--sdg-cyan', s.cyan_color);
    if (s.accent_color) root.style.setProperty('--sdg-accent', s.accent_color);
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/public/bootstrap', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setSettings(data.settings || {});
      setCommittees(data.committees || []);
      setMarqueePartners(data.marqueePartners || []);
      setBrandLogos(data.brandLogos || []);
      setJoinQuestions(data.joinQuestions || []);
      setStats(data.stats || defaultStats);
      applyThemeColors(data.settings || {});
    } catch (e) {
      console.error('Bootstrap error:', e);
    }
  }, [applyThemeColors]);

  const applyAuthSession = useCallback((nextUser: UserSession | null, token?: string | null) => {
    if (token !== undefined) {
      setStoredAuthToken(token || null);
    }
    setUser(nextUser);
    setAuthLoading(false);
  }, []);

  const refreshUser = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        if (!data.user) {
          setStoredAuthToken(null);
        }
        setUser(data.user || null);
      } else {
        setStoredAuthToken(null);
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    const snap = getInitialPreloadData();
    if (snap?.bootstrap) {
      applyThemeColors(snap.bootstrap.settings || {});
    } else {
      void refreshBootstrap();
    }

    const p = window.location.pathname || '/';
    const needsImmediateAuth =
      Boolean(getStoredAuthToken()) ||
      p.startsWith('/admin') ||
      p.startsWith('/dashboard') ||
      p.startsWith('/member') ||
      p.startsWith('/login');

    if (needsImmediateAuth) {
      void refreshUser();
      return;
    }

    const authTimer = setTimeout(() => {
      void refreshUser();
    }, 1500);
    return () => clearTimeout(authTimer);
  }, [applyThemeColors, refreshBootstrap, refreshUser]);

  useEffect(() => {
    const onPop = () => setCurrentPath(window.location.pathname || '/');
    const onUnauthorized = () => {
      setUser(null);
      setAuthLoading(false);
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('sdg:unauthorized', onUnauthorized);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('sdg:unauthorized', onUnauthorized);
    };
  }, []);

  const lastServerRevRef = useRef<number | null>(getInitialPreloadData()?.rev ?? null);

  // Cross-tab, cross-device, and cross-session live sync via SSE + BroadcastChannel + revision check
  useEffect(() => {
    let active = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!active) return;
        void refreshBootstrap();
        setLiveVersion((v) => v + 1);
      }, 150);
    };

    const syncRevisionIfChanged = async () => {
      if (!active) return;
      try {
        const res = await fetch('/api/public/live-version', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const rev = Number(data?.rev);
        if (!Number.isFinite(rev) || rev <= 0) return;
        if (lastServerRevRef.current === null) {
          lastServerRevRef.current = rev;
          return;
        }
        if (rev !== lastServerRevRef.current) {
          lastServerRevRef.current = rev;
          scheduleRefresh();
        }
      } catch {
        // ignore transient network glitches
      }
    };

    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let es: EventSource | null = null;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncRevisionIfChanged();
      }
    };

    window.addEventListener('sdg:live-sync', scheduleRefresh);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    let bc: BroadcastChannel | null = null;
    try {
      if ('BroadcastChannel' in window) {
        bc = new BroadcastChannel('sdg_live_sync');
        bc.onmessage = () => scheduleRefresh();
      }
    } catch {
      // Ignore BroadcastChannel restriction
    }

    // Defer live SSE & background polling so critical LCP assets finish uncontended
    const startLiveSyncTimer = setTimeout(() => {
      if (!active) return;
      void syncRevisionIfChanged();

      pollInterval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          void syncRevisionIfChanged();
        }
      }, 6000);

      try {
        if ('EventSource' in window) {
          es = new EventSource('/api/public/live-stream');
          es.addEventListener('connected', (evt: MessageEvent) => {
            try {
              const payload = JSON.parse(evt.data || '{}');
              const rev = Number(payload?.rev);
              if (Number.isFinite(rev) && rev > 0) {
                if (lastServerRevRef.current !== null && rev !== lastServerRevRef.current) {
                  lastServerRevRef.current = rev;
                  scheduleRefresh();
                } else {
                  lastServerRevRef.current = rev;
                }
              }
            } catch {
              // ignore
            }
          });
          es.addEventListener('change', (evt: MessageEvent) => {
            try {
              const payload = JSON.parse(evt.data || '{}');
              const rev = Number(payload?.rev);
              if (Number.isFinite(rev) && rev > 0) {
                lastServerRevRef.current = rev;
              }
            } catch {
              // ignore
            }
            scheduleRefresh();
          });
        }
      } catch {
        // Ignore EventSource errors
      }
    }, 2500);

    return () => {
      active = false;
      clearTimeout(startLiveSyncTimer);
      if (pollInterval) clearInterval(pollInterval);
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener('sdg:live-sync', scheduleRefresh);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
      if (es) {
        try {
          es.close();
        } catch {
          // ignore
        }
      }
    };
  }, [refreshBootstrap]);

  const navigate = useCallback((to: string) => {
    if (to.startsWith('http')) {
      window.open(to, '_blank', 'noopener,noreferrer');
      return;
    }
    const targetUrl = new URL(to, window.location.origin);
    window.history.pushState({}, '', targetUrl.pathname + targetUrl.search);
    setCurrentPath(targetUrl.pathname);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Update SEO metadata on route change
  useEffect(() => {
    const cleanPath = currentPath.replace(/\/+$/, '') || '/';
    const routeMeta = buildRouteSeoMap(settings);
    const baseTitle = routeMeta['/'].titleAr;
    const baseDesc = routeMeta['/'].descAr;

    const match = routeMeta[cleanPath];
    const isDetailRoute =
      cleanPath.startsWith('/news/') || cleanPath.startsWith('/committees/') || /^\/events\/\d+$/.test(cleanPath);
    const isUnknownRoute = !match && !isDetailRoute;

    const resolvedTitle = match
      ? lang === 'ar'
        ? match.titleAr
        : match.titleEn
      : isUnknownRoute
        ? lang === 'ar'
          ? `الصفحة غير موجودة (404) | ${settings.site_name_ar || 'جيل رقمي آمن'}`
          : 'Page Not Found (404) | Safe Digital Generation'
        : baseTitle;

    const resolvedDesc = match
      ? lang === 'ar'
        ? match.descAr
        : match.descEn
      : isUnknownRoute
        ? lang === 'ar'
          ? 'الصفحة التي طلبتها غير متوفرة في موقع مبادرة جيل رقمي آمن.'
          : 'The requested page could not be found.'
        : baseDesc;

    if (!isDetailRoute) {
      document.title = resolvedTitle;
    }

    const rawConfiguredOrigin = (settings.site_url || '').trim().replace(/\/+$/, '');
    const isInternalOrigin = /(localhost|127\.0\.0\.1|ais-dev-|ais-pre-)/i.test(rawConfiguredOrigin);
    const canonicalOrigin = rawConfiguredOrigin && !isInternalOrigin ? rawConfiguredOrigin : OFFICIAL_SITE_ORIGIN;
    const canonicalUrl = `${canonicalOrigin}${cleanPath}`;

    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!match?.noindex && !isUnknownRoute) {
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = canonicalUrl;
    } else if (canonical) {
      canonical.remove();
    }

    const rawFav = (settings.favicon_url || '').trim();
    const isCustomFav = Boolean(rawFav && rawFav !== '/icons/logo-192.png' && !rawFav.includes('FB_IMG_1789831319399_ac126220'));
    if (isCustomFav) {
      const iconLink = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
      if (iconLink) iconLink.href = rawFav;
      const appleIcon = document.querySelector('link[rel="apple-touch-icon"]') as HTMLLinkElement | null;
      if (appleIcon) appleIcon.href = rawFav;
    }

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

    upsertMeta('name', 'robots', match?.noindex || isUnknownRoute ? 'noindex, nofollow' : 'index, follow');

    if (!isDetailRoute) {
      const rawShort = (settings.site_name_ar || 'جيل رقمي آمن').trim();
      const officialBrandName = rawShort.startsWith('مبادرة ') ? rawShort : `مبادرة ${rawShort}`;
      const rawOgImg = settings.og_image_url || settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
      const absOgImg = rawOgImg.startsWith('http') ? rawOgImg : canonicalOrigin + (rawOgImg.startsWith('/') ? rawOgImg : `/${rawOgImg}`);
      upsertMeta('name', 'description', resolvedDesc);
      if (match?.keywordsAr) upsertMeta('name', 'keywords', match.keywordsAr);
      upsertMeta('name', 'application-name', lang === 'ar' ? officialBrandName : 'Safe Digital Generation Initiative');
      upsertMeta('name', 'apple-mobile-web-app-title', lang === 'ar' ? officialBrandName : 'Safe Digital Generation');
      upsertMeta('property', 'og:type', 'website');
      upsertMeta('property', 'og:site_name', lang === 'ar' ? officialBrandName : 'Safe Digital Generation Initiative');
      upsertMeta('property', 'og:title', resolvedTitle);
      upsertMeta('property', 'og:description', resolvedDesc);
      upsertMeta('property', 'og:image', absOgImg);
      upsertMeta('property', 'og:image:secure_url', absOgImg);
      upsertMeta('property', 'og:url', canonicalUrl);
      upsertMeta('name', 'twitter:title', resolvedTitle);
      upsertMeta('name', 'twitter:description', resolvedDesc);
      upsertMeta('name', 'twitter:image', absOgImg);

      if (!match?.noindex && !isUnknownRoute) {
        const breadcrumbItems = [
          {
            '@type': 'ListItem',
            position: 1,
            name: lang === 'ar' ? 'الرئيسية' : 'Home',
            item: `${canonicalOrigin}/`
          }
        ];
        if (match && cleanPath !== '/') {
          breadcrumbItems.push({
            '@type': 'ListItem',
            position: 2,
            name: lang === 'ar' ? match.breadcrumbLabelAr : match.breadcrumbLabelEn,
            item: canonicalUrl
          });
        }
        let ldEl = document.querySelector('script[type="application/ld+json"]') as HTMLScriptElement | null;
        if (!ldEl) {
          ldEl = document.createElement('script');
          ldEl.type = 'application/ld+json';
          document.head.appendChild(ldEl);
        }
        ldEl.textContent = JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Organization',
              '@id': `${canonicalOrigin}/#organization`,
              name: officialBrandName,
              alternateName: [rawShort, settings.site_name_en || 'SAFE DIGITAL GENERATION', 'Safe Digital Generation Initiative'],
              url: `${canonicalOrigin}/`
            },
            {
              '@type': 'WebSite',
              '@id': `${canonicalOrigin}/#website`,
              url: `${canonicalOrigin}/`,
              name: officialBrandName,
              alternateName: [rawShort, settings.site_name_en || 'SAFE DIGITAL GENERATION'],
              publisher: { '@id': `${canonicalOrigin}/#organization` }
            },
            {
              '@type': match?.schemaType || 'WebPage',
              '@id': `${canonicalUrl}#webpage`,
              url: canonicalUrl,
              name: resolvedTitle,
              description: resolvedDesc,
              isPartOf: { '@id': `${canonicalOrigin}/#website` },
              inLanguage: lang
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: breadcrumbItems
            }
          ]
        });
      }

      if (!isUnknownRoute) {
        trackPageView(cleanPath, resolvedTitle);
      }
    }
  }, [currentPath, lang, settings, settings.seo_title, settings.seo_description, settings.about_summary_ar, settings.site_url, settings.favicon_url, settings.logo_url, settings.og_image_url]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredAuthToken(null);
      setUser(null);
      navigate('/');
    }
  }, [navigate]);

  const t = useCallback((ar: string, en: string) => (lang === 'ar' ? ar : en || ar), [lang]);

  const hasPermission = useCallback(
    (perm: string) => {
      if (!user || !user.adminRole) return false;
      const perms = user.permissions || [];
      return perms.includes('*') || perms.includes(perm) || (perm.endsWith(':read') && perms.includes(perm.replace(':read', '')));
    },
    [user]
  );

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        t,
        currentPath,
        navigate,
        settings,
        committees,
        marqueePartners,
        brandLogos,
        joinQuestions,
        stats,
        user,
        authLoading,
        refreshBootstrap,
        refreshUser,
        applyAuthSession,
        logout,
        hasPermission,
        liveVersion
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
