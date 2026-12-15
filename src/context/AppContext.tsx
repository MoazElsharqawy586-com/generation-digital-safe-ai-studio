import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { BrandLogo, Committee, JoinQuestion, PartnerItem, SiteStats, UserSession } from '../types';
import { apiFetch, setStoredAuthToken } from '../lib/authFetch';
import { OFFICIAL_SITE_ORIGIN, trackPageView } from '../lib/analytics';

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
  liveVersion: number;
  refreshBootstrap: () => Promise<void>;
  refreshUser: () => Promise<void>;
  applyAuthSession: (nextUser: UserSession | null, token?: string | null) => void;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
}

const defaultStats: SiteStats = {
  membersCount: 0,
  committeesCount: 13,
  trainingsCount: 4,
  eventsCount: 2,
  projectsCount: 2,
  partnersCount: 3,
  certificatesCount: 0,
  certifiedTrainersCount: 0,
  traineesCount: 0
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('sdg_lang') === 'en' ? 'en' : 'ar'));
  const [currentPath, setCurrentPath] = useState<string>(() => {
    const p = (window.location.pathname || '/').replace(/\/{2,}/g, '/');
    return p === '/index.html' || p === '/index.htm' ? '/' : p || '/';
  });
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [marqueePartners, setMarqueePartners] = useState<PartnerItem[]>([]);
  const [brandLogos, setBrandLogos] = useState<BrandLogo[]>([]);
  const [joinQuestions, setJoinQuestions] = useState<JoinQuestion[]>([]);
  const [stats, setStats] = useState<SiteStats>(defaultStats);
  const [user, setUser] = useState<UserSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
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
      const res = await fetch('/api/public/bootstrap');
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
    refreshBootstrap();
    refreshUser();
  }, [refreshBootstrap, refreshUser]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && /Googlebot|Google-InspectionTool|bingbot|Slurp|DuckDuckBot|Baiduspider|YandexBot/i.test(navigator.userAgent)) {
      return;
    }
    let es: EventSource | null = null;
    let retryTimer: number | null = null;
    let cancelled = false;
    let lastHandledRev = 0;

    const handleSyncPayload = (rawData: string) => {
      try {
        const payload = JSON.parse(rawData);
        if (!payload) return;
        const rev = Number(payload.rev || 0);
        if (rev > 0 && rev <= lastHandledRev) return;
        if (rev > 0) lastHandledRev = rev;
        if (payload.type === 'invalidate' || payload.type === 'sync' || payload.scope) {
          setLiveVersion((v) => v + 1);
          refreshBootstrap();
        }
      } catch {
        // ignore keepalive parse errors
      }
    };

    const connect = () => {
      if (cancelled) return;
      try {
        es = new EventSource('/api/public/live-stream');
        es.onmessage = (evt) => handleSyncPayload(evt.data);
        es.addEventListener('change', (evt) => handleSyncPayload((evt as MessageEvent).data));
        es.onerror = () => {
          es?.close();
          if (!cancelled) {
            retryTimer = window.setTimeout(connect, 5000);
          }
        };
      } catch {
        // ignore in SSR or restricted contexts
      }
    };

    connect();
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      es?.close();
    };
  }, [refreshBootstrap]);

  useEffect(() => {
    const onPop = () => setCurrentPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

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
    const rawCleanPath = currentPath.replace(/\/+$/, '') || '/';
    const canonicalPathAliases: Record<string, string> = {
      '/deputies': '/leadership',
      '/assistants': '/leadership',
      '/training': '/courses'
    };
    const cleanPath = canonicalPathAliases[rawCleanPath] || rawCleanPath;
    const baseTitle = settings.seo_title || 'مبادرة جيل رقمي آمن — معًا لمستقبل رقمي آمن';
    const baseDesc =
      settings.seo_description ||
      'المنصة الرسمية لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن (1279 لسنة 2025) بوزارة التضامن الاجتماعي.';

    const routeMeta: Record<string, { titleAr: string; titleEn: string; descAr: string; descEn: string; noindex?: boolean }> = {
      '/': {
        titleAr: baseTitle,
        titleEn: 'Safe Digital Generation — Together for a Safe Digital Future',
        descAr: baseDesc,
        descEn: 'Official platform of Safe Digital Generation initiative for cybersecurity, AI, programming, and youth digital safety.'
      },
      '/about': {
        titleAr: 'من نحن | مبادرة جيل رقمي آمن',
        titleEn: 'About Us | Safe Digital Generation',
        descAr: settings.about_summary_ar || 'تعرف على مبادرة جيل رقمي آمن ورؤيتها ورسالتها تحت مظلة الاتحاد النوعي حكاية وطن المشهر برقم 1279 لسنة 2025.',
        descEn: 'Learn about Safe Digital Generation initiative, its vision, mission, and institutional umbrella.'
      },
      '/goals': {
        titleAr: 'أهداف المبادرة | مبادرة جيل رقمي آمن',
        titleEn: 'Initiative Goals | Safe Digital Generation',
        descAr: 'الأهداف الاستراتيجية لمبادرة جيل رقمي آمن في التوعية بالأمن الرقمي، البرمجة، الذكاء الاصطناعي، والمواطنة الرقمية.',
        descEn: 'Strategic goals of Safe Digital Generation in digital safety, coding, AI literacy, and digital citizenship.'
      },
      '/leadership': {
        titleAr: 'قيادات المبادرة والهيكل التنظيمي | مبادرة جيل رقمي آمن',
        titleEn: 'Leadership | Safe Digital Generation',
        descAr: 'تعرف على القيادات التنفيذية ومجلس الإدارة ورؤساء اللجان التخصصية في مبادرة جيل رقمي آمن.',
        descEn: 'Meet the executive leadership, board members, and specialized committee heads.'
      },
      '/org-structure': {
        titleAr: 'الهيكل الإداري والتنظيمي | مبادرة جيل رقمي آمن',
        titleEn: 'Organizational Structure | Safe Digital Generation',
        descAr: 'التسلسل القيادي والهيكل التنظيمي الرسمي لمبادرة جيل رقمي آمن: الإدارة العليا واللجان الـ 13 وفرق العمل.',
        descEn: 'Executive organizational hierarchy across Safe Digital Generation leadership and 13 committees & teams.'
      },
      '/committees': {
        titleAr: 'اللجان وفرق العمل | مبادرة جيل رقمي آمن',
        titleEn: 'Committees & Teams | Safe Digital Generation',
        descAr: 'استكشف اللجان التخصصية وفرق العمل الـ 13 في مبادرة جيل رقمي آمن ومهامها وشروط الانضمام لكل لجنة.',
        descEn: 'Explore all 13 specialized committees and teams of Safe Digital Generation.'
      },
      '/events': {
        titleAr: 'الأنشطة والفعاليات | مبادرة جيل رقمي آمن',
        titleEn: 'Events & Activities | Safe Digital Generation',
        descAr: 'جدول الندوات وورش العمل والمؤتمرات والحملات التوعوية لمبادرة جيل رقمي آمن وسجل حضورك الآن.',
        descEn: 'Schedule of seminars, workshops, conferences, and awareness campaigns by Safe Digital Generation.'
      },
      '/news-and-events': {
        titleAr: 'الأخبار والأنشطة والفعاليات | مبادرة جيل رقمي آمن',
        titleEn: 'News & Events | Safe Digital Generation',
        descAr: 'تابع أحدث أخبار وبيانات مبادرة جيل رقمي آمن والفعاليات والأنشطة القادمة في مختلف المحافظات.',
        descEn: 'Follow the latest news, announcements, and upcoming events from Safe Digital Generation.'
      },
      '/trainings': {
        titleAr: 'البرامج التدريبية المتخصصة | مبادرة جيل رقمي آمن',
        titleEn: 'Training Programs | Safe Digital Generation',
        descAr: 'دورات ومسارات تدريبية مجانية في الأمن السيبراني والبرمجة والذكاء الاصطناعي بشهادات إلكترونية معتمدة.',
        descEn: 'Free specialized training tracks in cybersecurity, programming, and AI with verified certificates.'
      },
      '/courses': {
        titleAr: 'أكاديمية التدريب والدورات المعتمدة | مبادرة جيل رقمي آمن',
        titleEn: 'Training Academy & Courses | Safe Digital Generation',
        descAr: 'تصفح الدورات التدريبية المعتمدة داخل مبادرة جيل رقمي آمن وسجل إلكترونياً لمتابعة رحلتك التدريبية.',
        descEn: 'Browse official courses, apply online, and track your learning in the Trainee Portal.'
      },
      '/registration-status': {
        titleAr: 'الاستعلام عن حالة طلب التدريب | مبادرة جيل رقمي آمن',
        titleEn: 'Course Application Status | Safe Digital Generation',
        descAr: 'استعلم عن حالة طلب الالتحاق بالدورات التدريبية داخل مبادرة جيل رقمي آمن.',
        descEn: 'Track your training enrollment status at Safe Digital Generation.',
        noindex: true
      },
      '/verify-certificate': {
        titleAr: 'التحقق من الشهادات | مبادرة جيل رقمي آمن',
        titleEn: 'Verify Training Certificate | Safe Digital Generation',
        descAr: 'تحقق من صحة وموثوقية الشهادات التدريبية الصادرة عن مبادرة جيل رقمي آمن.',
        descEn: 'Verify official training certificates issued by Safe Digital Generation.'
      },
      '/news': {
        titleAr: 'الأخبار والبيانات الإعلامية | مبادرة جيل رقمي آمن',
        titleEn: 'News & Updates | Safe Digital Generation',
        descAr: 'المركز الإعلامي والتغطيات الإخبارية والبيانات الرسمية لمبادرة جيل رقمي آمن.',
        descEn: 'Official media center, news coverage, and press statements from Safe Digital Generation.'
      },
      '/projects': {
        titleAr: 'المبادرات والمشروعات المجتمعية | مبادرة جيل رقمي آمن',
        titleEn: 'Projects | Safe Digital Generation',
        descAr: 'المشروعات التنموية والرقمية لمبادرة جيل رقمي آمن في الجامعات والمدارس والمجتمع المدني.',
        descEn: 'Community and technological projects led by Safe Digital Generation across Egypt.'
      },
      '/gallery': {
        titleAr: 'معرض الصور والفيديوهات | مبادرة جيل رقمي آمن',
        titleEn: 'Media Gallery | Safe Digital Generation',
        descAr: 'التوثيق البصري والصور والفيديوهات لفعاليات وورش عمل ومشاركات مبادرة جيل رقمي آمن.',
        descEn: 'Photo and video documentation of Safe Digital Generation events and workshops.'
      },
      '/join': {
        titleAr: 'العضوية والتطوع | مبادرة جيل رقمي آمن',
        titleEn: 'Join & Volunteer | Safe Digital Generation',
        descAr: 'قدّم طلب الانضمام والتطوع في مبادرة جيل رقمي آمن وتابع حالة طلبك واعتماد عضويتك إلكترونيًا.',
        descEn: 'Apply for membership and volunteering at Safe Digital Generation.'
      },
      '/partners': {
        titleAr: 'شركاؤنا والمظلة الرسمية | مبادرة جيل رقمي آمن',
        titleEn: 'Partners | Safe Digital Generation',
        descAr: 'الجهات الرسمية والشركاء والداعمون لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن.',
        descEn: 'Official partners, institutions, and supporters of Safe Digital Generation.'
      },
      '/library': {
        titleAr: 'المكتبة الرقمية والأدلة التوعوية | مبادرة جيل رقمي آمن',
        titleEn: 'Digital Library | Safe Digital Generation',
        descAr: 'أدلة السلامة الرقمية، مكافحة التنمر الإلكتروني، ومصادر تعلم البرمجة والذكاء الاصطناعي للشباب.',
        descEn: 'Digital safety guides, anti-cyberbullying toolkits, and tech learning resources.'
      },
      '/contact': {
        titleAr: 'تواصل معنا | مبادرة جيل رقمي آمن',
        titleEn: 'Contact Us | Safe Digital Generation',
        descAr: 'تواصل مع إدارة مبادرة جيل رقمي آمن للاستفسارات والشراكات المؤسسية والتعاون التدريبي.',
        descEn: 'Contact Safe Digital Generation for inquiries, partnerships, and training collaborations.'
      },
      '/verify': {
        titleAr: 'التحقق من العضوية والشهادات | مبادرة جيل رقمي آمن',
        titleEn: 'Verify Card & Certificate | Safe Digital Generation',
        descAr: 'بوابة التحقق الرقمي الفوري من صحة كارنيه العضوية والشهادات الصادرة عن مبادرة جيل رقمي آمن.',
        descEn: 'Instant digital verification portal for membership cards and training certificates.'
      },
      '/student-portal': {
        titleAr: 'بوابة المتدرب | مبادرة جيل رقمي آمن',
        titleEn: 'Trainee Portal | Safe Digital Generation',
        descAr: baseDesc,
        descEn: baseDesc,
        noindex: true
      },
      '/instructor': {
        titleAr: 'بوابة المدرب | مبادرة جيل رقمي آمن',
        titleEn: 'Instructor Portal | Safe Digital Generation',
        descAr: baseDesc,
        descEn: baseDesc,
        noindex: true
      },
      '/member': {
        titleAr: 'بوابة العضو والكارنيه الإلكتروني | مبادرة جيل رقمي آمن',
        titleEn: 'Member Portal | Safe Digital Generation',
        descAr: baseDesc,
        descEn: baseDesc,
        noindex: true
      },
      '/member/academy': {
        titleAr: 'أكاديميتي التدريبية | مبادرة جيل رقمي آمن',
        titleEn: 'Member Academy | Safe Digital Generation',
        descAr: baseDesc,
        descEn: baseDesc,
        noindex: true
      },
      '/my-certificates': {
        titleAr: 'شهاداتي التدريبية | مبادرة جيل رقمي آمن',
        titleEn: 'My Certificates | Safe Digital Generation',
        descAr: baseDesc,
        descEn: baseDesc,
        noindex: true
      },
      '/admin': {
        titleAr: 'لوحة الإدارة | مبادرة جيل رقمي آمن',
        titleEn: 'Admin Dashboard | Safe Digital Generation',
        descAr: baseDesc,
        descEn: baseDesc,
        noindex: true
      },
      '/dashboard': {
        titleAr: 'لوحة التحكم | مبادرة جيل رقمي آمن',
        titleEn: 'Dashboard | Safe Digital Generation',
        descAr: baseDesc,
        descEn: baseDesc,
        noindex: true
      },
      '/login': {
        titleAr: 'تسجيل الدخول | مبادرة جيل رقمي آمن',
        titleEn: 'Login | Safe Digital Generation',
        descAr: baseDesc,
        descEn: baseDesc,
        noindex: true
      }
    };

    const isPortalRoute =
      cleanPath.startsWith('/student-portal') ||
      cleanPath.startsWith('/instructor') ||
      cleanPath.startsWith('/admin') ||
      cleanPath.startsWith('/academy') ||
      /^\/courses\/\d+\/(register|apply)$/.test(cleanPath);
    const isDetailRoute =
      cleanPath.startsWith('/news/') ||
      cleanPath.startsWith('/committees/') ||
      /^\/events\/\d+$/.test(cleanPath) ||
      /^\/courses\/\d+$/.test(cleanPath);
    const match =
      routeMeta[cleanPath] ||
      (isPortalRoute
        ? {
            titleAr: /^\/courses\/\d+\/(register|apply)$/.test(cleanPath)
              ? 'التسجيل في البرنامج التدريبي | مبادرة جيل رقمي آمن'
              : 'بوابة التدريب | مبادرة جيل رقمي آمن',
            titleEn: 'Training Portal | Safe Digital Generation',
            descAr: baseDesc,
            descEn: baseDesc,
            noindex: true
          }
        : undefined);
    const resolvedTitle = match ? (lang === 'ar' ? match.titleAr : match.titleEn) : baseTitle;
    const resolvedDesc = match ? (lang === 'ar' ? match.descAr : match.descEn) : baseDesc;

    if (!isDetailRoute) {
      document.title = resolvedTitle;
    }

    const rawConfiguredOrigin = (settings.site_url || '').trim().replace(/\/+$/, '');
    const isInternalOrigin = /(localhost|127\.0\.0\.1|ais-dev-|ais-pre-)/i.test(rawConfiguredOrigin);
    const canonicalOrigin = rawConfiguredOrigin && !isInternalOrigin ? rawConfiguredOrigin : OFFICIAL_SITE_ORIGIN;
    const canonicalUrl = `${canonicalOrigin}${cleanPath}`;

    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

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

    const isNoindex = match ? Boolean(match.noindex) : !isDetailRoute;
    upsertMeta('name', 'robots', isNoindex ? 'noindex, nofollow' : 'index, follow');

    if (!isDetailRoute) {
      const rawOgImg = settings.og_image_url || settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
      const absOgImg = rawOgImg.startsWith('http') ? rawOgImg : canonicalOrigin + (rawOgImg.startsWith('/') ? rawOgImg : `/${rawOgImg}`);
      upsertMeta('name', 'description', resolvedDesc);
      upsertMeta('property', 'og:type', 'website');
      upsertMeta('property', 'og:site_name', 'جيل رقمي آمن | SAFE DIGITAL GENERATION');
      upsertMeta('property', 'og:title', resolvedTitle);
      upsertMeta('property', 'og:description', resolvedDesc);
      upsertMeta('property', 'og:image', absOgImg);
      upsertMeta('property', 'og:image:secure_url', absOgImg);
      upsertMeta('property', 'og:url', canonicalUrl);
      upsertMeta('name', 'twitter:title', resolvedTitle);
      upsertMeta('name', 'twitter:description', resolvedDesc);
      upsertMeta('name', 'twitter:image', absOgImg);

      trackPageView(cleanPath, resolvedTitle);
    }
  }, [currentPath, lang, settings.seo_title, settings.seo_description, settings.about_summary_ar, settings.site_url, settings.favicon_url, settings.logo_url, settings.og_image_url]);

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
        liveVersion,
        refreshBootstrap,
        refreshUser,
        applyAuthSession,
        logout,
        hasPermission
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
