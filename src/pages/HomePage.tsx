import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Cpu,
  ExternalLink,
  GraduationCap,
  Layers,
  Lock,
  MapPin,
  ShieldCheck,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/SafeImage';
import { PartnerMarquee } from '../components/PartnerMarquee';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { normalizeExternalUrl } from '../lib/url';
import { trackEvent } from '../lib/analytics';
import { getInitialPreloadData } from '../lib/preloadData';
import type { EventItem, GalleryItem, NewsItem, ProjectItem, TrainingItem } from '../types';

export const HomePage: React.FC = () => {
  const { t, lang, navigate, settings, stats, committees, liveVersion } = useApp();
  const [homeData, setHomeData] = useState<{
    news: NewsItem[];
    events: EventItem[];
    trainings: TrainingItem[];
    projects: ProjectItem[];
    gallery: GalleryItem[];
  }>(() => {
    const preloaded = getInitialPreloadData()?.home;
    return preloaded
      ? {
          news: preloaded.news || [],
          events: preloaded.events || [],
          trainings: preloaded.trainings || [],
          projects: preloaded.projects || [],
          gallery: preloaded.gallery || []
        }
      : { news: [], events: [], trainings: [], projects: [], gallery: [] };
  });
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);

  useEffect(() => {
    if (liveVersion === 0 && getInitialPreloadData()?.home) return;
    fetch('/api/public/home', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setHomeData(d))
      .catch(() => {});
  }, [liveVersion]);

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  let goalsList: { title_ar: string; title_en: string }[] = [];
  try {
    goalsList = JSON.parse(settings.goals_json || '[]');
  } catch {
    goalsList = [];
  }

  const workFields = [
    {
      icon: ShieldCheck,
      title_ar: 'الأمن السيبراني وحماية البيانات',
      title_en: 'Cybersecurity & Data Protection',
      desc_ar: 'توعية عملية لحماية الحسابات والشبكات ومواجهة الاختراق والتصيد الإلكتروني.',
      desc_en: 'Practical awareness to secure accounts and networks against cyber threats.'
    },
    {
      icon: Lock,
      title_ar: 'مكافحة العنف والتنمر الرقمي',
      title_en: 'Anti-Cyberbullying & Online Safety',
      desc_ar: 'برامج حماية للنشء والشباب والأسر للتصدي للابتزاز والتنمر الإلكتروني.',
      desc_en: 'Protection programs empowering youth and families against cyberbullying and harassment.'
    },
    {
      icon: Cpu,
      title_ar: 'الذكاء الاصطناعي والتقنيات الحديثة',
      title_en: 'AI Literacy & Emerging Tech',
      desc_ar: 'توظيف أدوات الذكاء الاصطناعي بمسؤولية والوعي بمخاطر التزييف العميق.',
      desc_en: 'Responsible adoption of AI tools and resilience against deepfake risks.'
    },
    {
      icon: Layers,
      title_ar: 'تعلم البرمجة وبناء المشروعات',
      title_en: 'Coding & Software Innovation',
      desc_ar: 'مسارات تدريبية تأسيسية ومتقدمة في البرمجة وتطوير التطبيقات الآمنة.',
      desc_en: 'Foundational and advanced engineering tracks in secure software development.'
    },
    {
      icon: Users,
      title_ar: 'المواطنة الرقمية والقيادة الشبابية',
      title_en: 'Digital Citizenship & Youth Leadership',
      desc_ar: 'إعداد سفراء وعي رقمي بالجامعات ومراكز الشباب عبر 10 لجان متخصصة.',
      desc_en: 'Preparing digital ambassadors across universities and youth centers via 10 committees.'
    },
    {
      icon: BookOpen,
      title_ar: 'التأهيل الرقمي لسوق العمل',
      title_en: 'Digital Workforce Readiness',
      desc_ar: 'تنمية المهارات التقنية والمهنية وريادة الأعمال لتأهيل الشباب لسوق العمل.',
      desc_en: 'Equipping youth with market-ready technical skills and digital entrepreneurship.'
    }
  ];

  const heroImage = settings.hero_image_url || '/assets/aistudio/IMG-20261120-WA0035_1__3493a441.jpg';
  const homeLogo = settings.home_logo_url || settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';

  const featuredNews = homeData.news[0];
  const secondaryNews = homeData.news.slice(1, 3);

  const kpiCards = [
    {
      value: stats.committeesCount,
      label: t('لجان تخصصية فعالة', 'Specialized Committees'),
      note: t('هيكل مؤسسي متكامل', 'Integrated Governance'),
      path: '/committees'
    },
    {
      value: stats.trainingsCount,
      label: t('برامج ومسارات تدريبية', 'Training Tracks'),
      note: t('أونلاين وحضوري وهجين', 'Online & Onsite Tracks'),
      path: '/trainings'
    },
    {
      value: stats.eventsCount + stats.projectsCount,
      label: t('فعاليات ومشروعات مجتمعية', 'Events & Projects'),
      note: t('أنشطة توعوية وميدانية', 'Field & Digital Impact'),
      path: '/events'
    },
    {
      value: stats.membersCount || stats.partnersCount,
      label: stats.membersCount > 0 ? t('أعضاء معتمدون بالمنصة', 'Verified Members') : t('جهات رسمية وشريكة', 'Official Partners'),
      note: t('توثيق رقمي برمز QR', 'QR Verified Registry'),
      path: stats.membersCount > 0 ? '/verify' : '/partners'
    }
  ];

  return (
    <div>
      {/* 1. Architectural Tech Hero Section */}
      <section
        className="relative bg-[#0a192f] text-white overflow-hidden border-b border-slate-800"
        style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}
      >
        <div className="sdg-tech-grid absolute inset-0 opacity-60 pointer-events-none" aria-hidden="true" />
        <div className="sdg-hero-glow absolute inset-0 pointer-events-none" aria-hidden="true" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6 sdg-reveal">
              <p className="text-xs sm:text-sm font-medium text-sky-300 leading-relaxed max-w-2xl">
                {t(
                  settings.umbrella_text_ar ||
                    'تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي',
                  settings.umbrella_text_en ||
                    'Under Hikayat Watan Community Development Union — Reg. No. 1279/2025, Ministry of Social Solidarity'
                )}
              </p>

              <h1
                className="font-display font-extrabold tracking-tight text-white leading-[1.18] max-w-2xl"
                style={{ fontSize: 'clamp(2.1rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                <span className="block text-sm sm:text-base font-bold text-sky-400 tracking-wide mb-2.5">
                  {t('مبادرة جيل رقمي آمن | SAFE DIGITAL GENERATION', 'SAFE DIGITAL GENERATION')}
                </span>
                {t(settings.site_slogan_ar || 'معًا لمستقبل رقمي آمن', settings.site_slogan_en || 'Together for a Safe Digital Future')}
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
                {t(
                  settings.about_summary_ar ||
                    'مبادرة جيل رقمي آمن في مصر هي منصة شبابية متخصصة في التوعية الرقمية، الأمن الرقمي والسلامة الرقمية، وتعزيز الثقافة الرقمية وتمكين الشباب رقمياً عبر التدريب على التكنولوجيا والبرمجة والذكاء الاصطناعي والأمن السيبراني.',
                  settings.about_summary_en ||
                    'Safe Digital Generation is a youth tech initiative advancing digital safety awareness, combating cyber violence, and empowering youth in coding, AI, and cybersecurity.'
                )}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="/join"
                  onClick={(e) => {
                    e.preventDefault();
                    trackEvent('join_cta', { placement: 'hero' });
                    navigate('/join');
                  }}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white rounded-xl transition-all hover:opacity-95 shadow-sm whitespace-nowrap"
                  style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}
                >
                  <span>{t('انضم إلى المبادرة الآن', 'Join the Initiative')}</span>
                  <ArrowIcon className="w-4 h-4" />
                </a>
                <a
                  href="/trainings"
                  onClick={(e) => {
                    e.preventDefault();
                    trackEvent('trainings_cta', { placement: 'hero' });
                    navigate('/trainings');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-3.5 text-sm font-medium text-slate-100 border border-slate-700 hover:border-sky-400 hover:text-white rounded-xl transition-colors whitespace-nowrap"
                >
                  <span>{t('استكشف البرامج التدريبية', 'Explore Training Tracks')}</span>
                </a>
                <a
                  href="/verify"
                  onClick={(e) => {
                    e.preventDefault();
                    trackEvent('verify_cta', { placement: 'hero' });
                    navigate('/verify');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-3.5 text-sm font-medium text-sky-300 hover:text-white transition-colors whitespace-nowrap"
                >
                  <span>{t('التحقق من الكارنيه والشهادة', 'Verify Card / Certificate')}</span>
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-slate-700/80 shadow-2xl bg-[#040d21]">
                <div className="relative aspect-[1078/430] w-full bg-[#040d21]">
                  <SafeImage
                    priority
                    width={1078}
                    height={430}
                    src={heroImage}
                    alt={t('مبادرة جيل رقمي آمن للتوعية بالأمن الرقمي والذكاء الاصطناعي في مصر', 'Safe Digital Generation Youth')}
                    fallbackTitle="جيل رقمي آمن"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="px-4 py-3 bg-[#061124] border-t border-slate-800/90 flex items-center justify-between gap-3 text-xs text-slate-100">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={homeLogo}
                      alt={settings.site_name_ar ? `شعار ${settings.site_name_ar}` : 'شعار مبادرة جيل رقمي آمن'}
                      width={28}
                      height={28}
                      loading="eager"
                      decoding="sync"
                      className="w-7 h-7 object-contain rounded-md bg-white p-0.5 shrink-0"
                    />
                    <span className="font-semibold tracking-wide truncate">{t('جيل رقمي آمن — SAFE DIGITAL GENERATION', 'SAFE DIGITAL GENERATION')}</span>
                  </div>
                  <span className="font-mono-num text-sky-300 font-semibold shrink-0">{t('إشهار 1279 / 2025', 'Reg. 1279 / 2025')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Continuous Horizontal Partner Marquee */}
      <PartnerMarquee />

      {/* 3. Live Achievement Statistics Bar with Animated Counters */}
      <section className="bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
            {kpiCards.map((item, idx) => (
              <a
                key={idx}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.path);
                }}
                className="group bg-white border border-slate-200 hover:border-blue-500 rounded-2xl p-5 transition-colors flex flex-col justify-between"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-3xl sm:text-4xl font-extrabold text-slate-950 tracking-tight">
                    <AnimatedCounter value={item.value} />
                  </p>
                  <span className="font-mono-num text-xs font-semibold text-blue-700 opacity-75 group-hover:opacity-100">
                    0{idx + 1}
                  </span>
                </div>
                <div className="mt-3">
                  <p className="text-sm font-bold text-slate-900 group-hover:text-blue-700 transition-colors">{item.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{item.note}</p>
                </div>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Strategic Work Fields & Core Capabilities */}
      <section className="bg-white sdg-tech-grid-light py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold text-blue-700 mb-2">{t('محاور العمل الاستراتيجية', 'Strategic Work Fields')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">
                {t('مجالات عمل مبادرة جيل رقمي آمن', 'Core Work Fields of the Initiative')}
              </h2>
            </div>
            <a
              href="/about"
              onClick={(e) => {
                e.preventDefault();
                navigate('/about');
              }}
              className="text-sm font-semibold text-blue-700 hover:underline inline-flex items-center gap-1.5"
            >
              <span>{t('اقرأ المزيد عن رسالتنا', 'Read about our mission')}</span>
              <ArrowIcon className="w-4 h-4" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {workFields.map((f, idx) => {
              const Icon = f.icon;
              return (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 rounded-2xl p-6 hover:border-blue-500 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-5">
                      <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <span className="font-mono-num text-xs font-semibold text-slate-400">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-950 font-display mb-2">{t(f.title_ar, f.title_en)}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{t(f.desc_ar, f.desc_en)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Initiative Goals (12 Goals Numbered Matrix) */}
      <section className="bg-slate-50 py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold text-blue-700 mb-2">{t('الأهداف الرسمية', 'Official Objectives')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">
                {t('أهداف مبادرة جيل رقمي آمن', 'Initiative Goals')}
              </h2>
            </div>
            <a
              href="/goals"
              onClick={(e) => {
                e.preventDefault();
                navigate('/goals');
              }}
              className="text-sm font-semibold text-blue-700 hover:underline inline-flex items-center gap-1.5"
            >
              <span>{t('عرض صفحة الأهداف الكاملة', 'View full goals')}</span>
              <ArrowIcon className="w-4 h-4" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {goalsList.slice(0, 12).map((goal, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200 hover:border-blue-400 rounded-xl p-4 flex items-start gap-3 transition-colors"
              >
                <span className="font-mono-num text-xs font-bold text-blue-700 pt-0.5 shrink-0">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <p className="text-sm font-semibold text-slate-900 leading-snug">{t(goal.title_ar, goal.title_en)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Latest News — Editorial Featured + Secondary Cards */}
      <section className="bg-white py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold text-blue-700 mb-2">{t('المركز الإعلامي', 'Media Center')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">{t('أحدث الأخبار والبيانات', 'Latest News & Updates')}</h2>
            </div>
            <a
              href="/news"
              onClick={(e) => {
                e.preventDefault();
                navigate('/news');
              }}
              className="text-sm font-semibold text-blue-700 hover:underline inline-flex items-center gap-1.5"
            >
              <span>{t('جميع الأخبار', 'All News')}</span>
              <ArrowIcon className="w-4 h-4" />
            </a>
          </div>

          {!featuredNews ? (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
              {t('لا توجد أخبار أو مقالات منشورة حاليًا — ستظهر هنا فور نشرها من لوحة الإدارة.', 'No news articles published right now.')}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <article className="lg:col-span-6 group border border-slate-200 rounded-2xl overflow-hidden bg-white hover:border-blue-400 transition-colors flex flex-col">
                <a
                  href={`/news/${featuredNews.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/news/${featuredNews.slug}`);
                  }}
                  className="flex flex-col flex-1"
                >
                  <div className="aspect-[16/10] overflow-hidden bg-slate-100 relative">
                    <SafeImage
                      src={featuredNews.cover_image}
                      alt={featuredNews.cover_alt || t(featuredNews.title_ar, featuredNews.title_en)}
                      width={800}
                      height={500}
                      fallbackTitle={featuredNews.title_ar}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                    {featuredNews.logo_url && (
                      <div className="absolute top-3 end-3 bg-white/95 p-1 rounded-lg border border-slate-200 shadow-sm">
                        <img
                          src={featuredNews.logo_url}
                          alt={`شعار ${featuredNews.department_ar || featuredNews.title_ar}`}
                          width={32}
                          height={32}
                          loading="lazy"
                          decoding="async"
                          className="w-8 h-8 object-contain rounded"
                        />
                      </div>
                    )}
                  </div>
                  <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-2.5">
                        <span className="font-semibold text-blue-700">{featuredNews.category}</span>
                        {featuredNews.department_ar && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{featuredNews.department_ar}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{(featuredNews.published_at || '').slice(0, 10)}</span>
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold text-slate-950 font-display leading-snug group-hover:text-blue-700 transition-colors">
                        {t(featuredNews.title_ar, featuredNews.title_en)}
                      </h3>
                      <p className="text-sm text-slate-600 mt-2.5 line-clamp-3 leading-relaxed">
                        {t(featuredNews.excerpt_ar, featuredNews.excerpt_en)}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1.5">
                      {t('قراءة التفاصيل الكاملة', 'Read full article')}
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </a>
              </article>

              <div className="lg:col-span-6 flex flex-col gap-6">
                {secondaryNews.map((item) => (
                  <article
                    key={item.id}
                    className="group flex-1 border border-slate-200 rounded-2xl overflow-hidden bg-white hover:border-blue-400 transition-colors"
                  >
                    <a
                      href={`/news/${item.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/news/${item.slug}`);
                      }}
                      className="grid grid-cols-1 sm:grid-cols-12 h-full"
                    >
                      <div className="sm:col-span-5 aspect-[4/3] sm:aspect-auto bg-slate-100 relative overflow-hidden">
                        <SafeImage
                          src={item.cover_image}
                          alt={item.cover_alt || t(item.title_ar, item.title_en)}
                          width={400}
                          height={300}
                          fallbackTitle={item.title_ar}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                        {item.logo_url && (
                          <div className="absolute top-2 end-2 bg-white/95 p-1 rounded-lg border border-slate-200 shadow-sm">
                            <img
                              src={item.logo_url}
                              alt={`شعار ${item.department_ar || item.title_ar}`}
                              width={24}
                              height={24}
                              loading="lazy"
                              decoding="async"
                              className="w-6 h-6 object-contain rounded"
                            />
                          </div>
                        )}
                      </div>
                      <div className="sm:col-span-7 p-5 flex flex-col justify-between space-y-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-2">
                            <span className="font-semibold text-blue-700">{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{(item.published_at || '').slice(0, 10)}</span>
                          </div>
                          <h3 className="text-base font-bold text-slate-950 font-display leading-snug group-hover:text-blue-700 transition-colors">
                            {t(item.title_ar, item.title_en)}
                          </h3>
                          <p className="text-sm text-slate-600 mt-2 line-clamp-2">{t(item.excerpt_ar, item.excerpt_en)}</p>
                        </div>
                        <span className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1">
                          {t('قراءة التفاصيل', 'Read more')}
                          <ArrowIcon className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </a>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 7. Trainings & Upcoming Events Split */}
      <section className="bg-slate-50 py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-10">
          {/* Training Programs */}
          <div>
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-xs font-semibold text-blue-700 mb-1">{t('التأهيل وبناء القدرات', 'Capacity Building')}</p>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">{t('البرامج التدريبية', 'Training Programs')}</h2>
              </div>
              <a
                href="/trainings"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/trainings');
                }}
                className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
              >
                <span>{t('عرض الكل', 'View all')}</span>
                <ArrowIcon className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="space-y-4">
              {homeData.trainings.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
                  {t('لا توجد برامج تدريبية منشورة حاليًا.', 'No training programs published right now.')}
                </div>
              ) : (
                homeData.trainings.slice(0, 3).map((tr) => (
                <div
                  key={tr.id}
                  onClick={() => navigate('/trainings')}
                  className="cursor-pointer bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-4 flex items-center gap-4 transition-colors"
                >
                  <div className="w-20 h-16 rounded-xl overflow-hidden shrink-0 bg-slate-100 border border-slate-200">
                    <SafeImage src={tr.cover_image} alt={tr.title_ar} width={80} height={64} fallbackTitle={tr.title_ar} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-1">
                      <GraduationCap className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                      <span className="font-mono-num">{tr.hours} {t('ساعة تدريبية', 'hrs')}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {tr.delivery_mode === 'online'
                          ? t('أونلاين', 'Online')
                          : tr.delivery_mode === 'onsite'
                            ? t('حضوري / أوفلاين', 'Offline')
                            : t('هجين', 'Hybrid')}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-950 truncate">
                      <a
                        href="/trainings"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          navigate('/trainings');
                        }}
                        className="hover:text-blue-700"
                      >
                        {t(tr.title_ar, tr.title_en)}
                      </a>
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-600">
                      <span className="truncate">{tr.trainer_name}</span>
                      {tr.location && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-slate-600 truncate">
                            <MapPin className="w-3 h-3 text-rose-600 shrink-0" aria-hidden="true" />
                            <span>{tr.location}</span>
                          </span>
                        </>
                      )}
                      {normalizeExternalUrl(tr.location_url) && (
                        <a
                          href={normalizeExternalUrl(tr.location_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-rose-700 hover:underline font-semibold shrink-0"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>{t('اللوكيشن', 'Map')}</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
                ))
              )}
            </div>
          </div>

          {/* Upcoming Events */}
          <div>
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-xs font-semibold text-blue-700 mb-1">{t('التفاعل الميداني', 'Field Engagement')}</p>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">{t('الأنشطة والفعاليات', 'Events & Activities')}</h2>
              </div>
              <a
                href="/events"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/events');
                }}
                className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
              >
                <span>{t('عرض الكل', 'View all')}</span>
                <ArrowIcon className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="space-y-4">
              {homeData.events.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
                  {t('لا توجد أنشطة أو فعاليات منشورة حاليًا.', 'No upcoming events published right now.')}
                </div>
              ) : (
                homeData.events.slice(0, 3).map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => navigate(`/events/${ev.id}`)}
                  className="cursor-pointer bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-4 flex items-center gap-4 transition-colors"
                >
                  <div className="w-20 h-16 rounded-xl overflow-hidden shrink-0 bg-slate-100 border border-slate-200">
                    <SafeImage src={ev.cover_image} alt={ev.title_ar} width={80} height={64} fallbackTitle={ev.title_ar} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-1">
                      <Calendar className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                      <span className="font-mono-num">{ev.event_date}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {ev.attendance_mode === 'online'
                          ? t('أونلاين', 'Online')
                          : ev.attendance_mode === 'hybrid'
                            ? t('هجين', 'Hybrid')
                            : t('حضوري', 'Onsite')}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-950 truncate">
                      <a
                        href={`/events/${ev.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          navigate(`/events/${ev.id}`);
                        }}
                        className="hover:text-blue-700"
                      >
                        {t(ev.title_ar, ev.title_en)}
                      </a>
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-600">
                      {ev.location && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 text-rose-600 shrink-0" aria-hidden="true" />
                          <span className="truncate">{ev.location}</span>
                        </span>
                      )}
                      {normalizeExternalUrl(ev.location_url) && (
                        <a
                          href={normalizeExternalUrl(ev.location_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-rose-700 hover:underline font-semibold shrink-0"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>{t('اللوكيشن', 'Map')}</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 8. Projects & 9 Specialized Committees Directory */}
      <section className="bg-white py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
          <div>
            <div className="flex items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-semibold text-blue-700 mb-1">{t('الأثر المجتمعي', 'Community Impact')}</p>
                <h2 className="text-2xl font-bold text-slate-950 font-display">{t('المشروعات', 'Projects')}</h2>
              </div>
              <a
                href="/projects"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/projects');
                }}
                className="text-sm font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
              >
                <span>{t('عرض المشروعات', 'View Projects')}</span>
                <ArrowIcon className="w-4 h-4" />
              </a>
            </div>

            {homeData.projects.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
                {t('لا توجد مشروعات منشورة حاليًا.', 'No projects published right now.')}
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {homeData.projects.slice(0, 2).map((p) => (
                <div
                  key={p.id}
                  className="border border-slate-200 hover:border-blue-400 rounded-2xl overflow-hidden bg-white grid grid-cols-1 sm:grid-cols-5 transition-colors"
                >
                  <div className="sm:col-span-2 aspect-[4/3] sm:aspect-auto relative bg-slate-100">
                    <SafeImage
                      src={p.cover_image}
                      alt={p.cover_alt || p.title_ar}
                      width={400}
                      height={300}
                      fallbackTitle={p.title_ar}
                      className="w-full h-full object-cover"
                    />
                    {p.logo_url && (
                      <div className="absolute top-2.5 end-2.5 bg-white/95 p-1 rounded-lg border border-slate-200 shadow-sm">
                        <img
                          src={p.logo_url}
                          alt={`شعار ${p.title_ar}`}
                          width={28}
                          height={28}
                          loading="lazy"
                          decoding="async"
                          className="w-7 h-7 object-contain rounded"
                        />
                      </div>
                    )}
                  </div>
                  <div className="sm:col-span-3 p-5 flex flex-col justify-between space-y-3">
                    <div>
                      <p className="text-xs text-slate-600 mb-1.5 font-mono-num">{p.execution_date}</p>
                      <h3 className="text-base font-bold text-slate-950 font-display">{t(p.title_ar, p.title_en)}</h3>
                      <p className="text-sm text-slate-600 mt-2 line-clamp-3 leading-relaxed">
                        {t(p.description_ar, p.description_en)}
                      </p>
                    </div>
                    <a
                      href="/projects"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate('/projects');
                      }}
                      className="text-xs font-semibold text-blue-700 hover:underline self-start inline-flex items-center gap-1"
                    >
                      <span>{t('تفاصيل المشروع', 'Project details')}</span>
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>

          {/* 9 Committees Directory Grid */}
          <div>
            <div className="flex items-end justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-semibold text-blue-700 mb-1">{t('الهيكل التنظيمي', 'Organizational Structure')}</p>
                <h2 className="text-2xl font-bold text-slate-950 font-display">{t('اللجان المتخصصة بالمبادرة', 'Specialized Committees')}</h2>
              </div>
              <a
                href="/committees"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/committees');
                }}
                className="text-sm font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
              >
                <span>{t('استعراض اللجان', 'Explore Committees')}</span>
                <ArrowIcon className="w-4 h-4" />
              </a>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {committees.slice(0, 9).map((c, idx) => (
                <a
                  key={c.id}
                  href={`/committees/${c.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/committees/${c.slug}`);
                  }}
                  className="group text-start border border-slate-200 hover:border-blue-500 bg-white rounded-2xl p-5 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <span className="font-mono-num text-[11px] font-bold text-blue-700 block">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <h3 className="text-sm font-bold text-slate-950 font-display group-hover:text-blue-700 transition-colors">
                      {t(c.name_ar, c.name_en)}
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{t(c.description_ar, c.description_en)}</p>
                  </div>
                  <ArrowIcon className="w-4 h-4 text-slate-500 group-hover:text-blue-700 shrink-0 mt-1 transition-colors" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 9. Visual Archive Gallery Preview + Accessible Modal Lightbox */}
      {homeData.gallery.length > 0 && (
        <section className="bg-slate-50 py-16 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-semibold text-blue-700 mb-1">{t('التوثيق البصري', 'Visual Archive')}</p>
                <h2 className="text-2xl font-bold text-slate-950 font-display">{t('معرض الصور والفعاليات', 'Photo & Media Gallery')}</h2>
              </div>
              <a
                href="/gallery"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/gallery');
                }}
                className="text-sm font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
              >
                <span>{t('المعرض الكامل', 'Full Gallery')}</span>
                <ArrowIcon className="w-4 h-4" />
              </a>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {homeData.gallery.slice(0, 4).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setLightboxItem(g)}
                  aria-label={t(`معاينة: ${g.title_ar}`, `Preview: ${g.title_en || g.title_ar}`)}
                  className="group relative aspect-[4/3] rounded-2xl overflow-hidden border border-slate-200 bg-slate-200 text-start"
                >
                  <SafeImage
                    src={g.thumbnail_url || g.url}
                    alt={g.alt_text || g.title_ar}
                    width={400}
                    height={300}
                    fallbackTitle={g.title_ar}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3.5">
                    <span className="text-xs font-medium text-white line-clamp-1">{t(g.title_ar, g.title_en)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 10. Institutional Join & Official Channels CTA Band */}
      <section
        className="relative bg-[#0a192f] text-white py-16 overflow-hidden"
        style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}
      >
        <div className="sdg-tech-grid absolute inset-0 opacity-45 pointer-events-none" aria-hidden="true" />
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <h2 className="text-2xl sm:text-3xl font-bold font-display">
            {t('كن جزءًا من صناعة مستقبل رقمي آمن', 'Be Part of Building a Safe Digital Future')}
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
            {t(
              'انضم كمتطوع أو عضو فعال في إحدى لجان المبادرة، أو تابع قنواتنا الرسمية للمشاركة في الفعاليات والبرامج التدريبية المجانية.',
              'Join as an active member or volunteer across our 9 specialized committees, and follow our official channels.'
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href="/join"
              onClick={(e) => {
                e.preventDefault();
                trackEvent('join_cta', { placement: 'footer_banner' });
                navigate('/join');
              }}
              className="px-6 py-3.5 text-sm font-semibold text-white rounded-xl transition-opacity hover:opacity-95 whitespace-nowrap"
              style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}
            >
              {t('تقديم طلب العضوية والتطوع', 'Apply for Membership')}
            </a>
            <a
              href={settings.facebook_url || 'https://www.facebook.com/generation.digital.safe'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('outbound_click', { label: 'home_facebook' })}
              className="px-4 py-3.5 text-sm font-medium text-slate-200 border border-slate-700 hover:border-sky-400 hover:text-white rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>Facebook</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a
              href={settings.instagram_url || 'https://www.instagram.com/generation.digital.safe/'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('outbound_click', { label: 'home_instagram' })}
              className="px-4 py-3.5 text-sm font-medium text-slate-200 border border-slate-700 hover:border-sky-400 hover:text-white rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>Instagram</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a
              href={settings.tiktok_url || 'https://www.tiktok.com/@generation.digital.safe'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('outbound_click', { label: 'home_tiktok' })}
              className="px-4 py-3.5 text-sm font-medium text-slate-200 border border-slate-700 hover:border-sky-400 hover:text-white rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>TikTok</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Lightbox Modal (Images & Videos) */}
      {lightboxItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4" onClick={() => setLightboxItem(null)}>
          <div className="max-w-4xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 text-white">
              <span className="text-sm font-semibold">{t(lightboxItem.title_ar, lightboxItem.title_en)}</span>
              <button type="button" onClick={() => setLightboxItem(null)} aria-label={t('إغلاق المعاينة', 'Close')} className="p-1.5 text-slate-200 hover:text-white rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-hidden flex items-center justify-center bg-black">
              {lightboxItem.media_type === 'video' ? (
                <video src={lightboxItem.url} controls autoPlay className="max-h-[75vh] w-full object-contain" />
              ) : (
                <SafeImage src={lightboxItem.url} alt={lightboxItem.alt_text || lightboxItem.title_ar} className="max-h-[75vh] w-auto object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
