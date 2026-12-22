import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Cpu,
  ExternalLink,
  FlaskConical,
  Globe,
  GraduationCap,
  Handshake,
  Layers,
  Lock,
  Megaphone,
  Palette,
  PenTool,
  Presentation,
  QrCode,
  Share2,
  ShieldCheck,
  Target,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/SafeImage';
import { PartnerMarquee } from '../components/PartnerMarquee';
import { NewsletterSubscribeSection } from '../components/NewsletterSubscribeSection';
import {
  applyItemSeoMeta,
  buildFacebookShareHref,
  buildWhatsappShareHref,
  getUpdateSharePath
} from '../components/LiveUpdatesWidget';
import { normalizeExternalUrl } from '../lib/url';
import { trackEvent } from '../lib/analytics';
import { deduplicateUpdates, formatDateISO } from '../lib/dateFormat';
import type { EventItem, GalleryItem, NewsItem, ProjectItem, SiteUpdateItem, TrainingItem } from '../types';

function renderHomeCommitteeIcon(iconKey?: string) {
  switch (iconKey) {
    case 'users':
      return Users;
    case 'calendar-check':
      return Calendar;
    case 'graduation-cap':
      return GraduationCap;
    case 'cpu':
      return Cpu;
    case 'handshake':
      return Handshake;
    case 'palette':
      return Palette;
    case 'megaphone':
      return Megaphone;
    case 'clipboard-check':
      return ClipboardCheck;
    case 'flask-conical':
      return FlaskConical;
    case 'camera':
      return Camera;
    case 'building-2':
      return Building2;
    case 'presentation':
      return Presentation;
    case 'pen-tool':
      return PenTool;
    default:
      return ShieldCheck;
  }
}

interface BatchCertSummaryItem {
  certificateNumber: string;
  recipientName: string;
  verifyUrl: string;
  pdfUrl?: string;
}

export const HomePage: React.FC = () => {
  const { t, lang, navigate, settings, stats, committees, liveVersion } = useApp();
  const [homeData, setHomeData] = useState<{
    news: NewsItem[];
    events: EventItem[];
    trainings: TrainingItem[];
    projects: ProjectItem[];
    gallery: GalleryItem[];
    updates: SiteUpdateItem[];
  }>({ news: [], events: [], trainings: [], projects: [], gallery: [], updates: [] });
  const [certs, setCerts] = useState<BatchCertSummaryItem[]>([]);
  const [certDate, setCertDate] = useState('2026-12-19');
  const [certWorkshopTitle, setCertWorkshopTitle] = useState(
    'مهارات التواصل الفعّال، وتطوير الذات، والتخطيط للأهداف وصناعة التأثير'
  );
  const [showAllCerts, setShowAllCerts] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);

  useEffect(() => {
    applyItemSeoMeta({
      title: 'مبادرة جيل رقمي آمن — معًا لمستقبل رقمي آمن | SAFE DIGITAL GENERATION',
      description:
        'المنصة الرسمية لمبادرة جيل رقمي آمن في مصر والجيزة لنشر ثقافة الأمان الرقمي والأمن السيبراني والتوعية الرقمية والذكاء الاصطناعي الآمن وتمكين الشباب.',
      path: '/',
      image: '/assets/images/hero_digital_safety_1795097420204.jpg',
      type: 'website',
      siteUrl: settings.site_url,
      keywords:
        'جيل رقمي آمن, الأمان الرقمي, الأمن السيبراني, التوعية الرقمية, الذكاء الاصطناعي الآمن, الشباب, الجيزة, مصر'
    });
  }, [settings.site_url]);

  useEffect(() => {
    fetch('/api/public/home')
      .then((r) => r.json())
      .then((d) =>
        setHomeData({
          news: Array.isArray(d?.news) ? d.news : [],
          events: Array.isArray(d?.events) ? d.events : [],
          trainings: Array.isArray(d?.trainings) ? d.trainings : [],
          projects: Array.isArray(d?.projects) ? d.projects : [],
          gallery: Array.isArray(d?.gallery) ? d.gallery : [],
          updates: Array.isArray(d?.updates) ? d.updates : []
        })
      )
      .catch(() => {});

    fetch('/api/public/certificates-batch-2026')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.items)) setCerts(d.items);
        if (d?.meta?.issueDate) setCertDate(formatDateISO(d.meta.issueDate));
        if (d?.meta?.workshopTitleAr) setCertWorkshopTitle(d.meta.workshopTitleAr);
      })
      .catch(() => {});
  }, [liveVersion]);

  const uniqueUpdates = useMemo(() => deduplicateUpdates(homeData.updates), [homeData.updates]);

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  const navClick = (path: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      navigate(path);
    }
  };

  let goalsList: { title_ar: string; title_en: string }[] = [];
  try {
    goalsList = JSON.parse(settings.goals_json || '[]');
  } catch {
    goalsList = [];
  }

  let tracksList: { slug?: string; title_ar: string; title_en: string; desc_ar?: string }[] = [];
  try {
    tracksList = JSON.parse(settings.tracks_json || '[]');
  } catch {
    tracksList = [];
  }

  const defaultTracks = [
    {
      icon: ShieldCheck,
      title_ar: 'الأمن السيبراني وحماية البيانات',
      title_en: 'Cybersecurity & Data Protection',
      desc_ar: 'توعية عملية لحماية الحسابات والشبكات ومواجهة الاختراق والتصيد الإلكتروني.'
    },
    {
      icon: Cpu,
      title_ar: 'الذكاء الاصطناعي الآمن والأخلاقي',
      title_en: 'Safe & Ethical AI',
      desc_ar: 'توظيف أدوات الذكاء الاصطناعي بمسؤولية والوعي بمخاطر التزييف العميق والاحتيال.'
    },
    {
      icon: Layers,
      title_ar: 'البرمجة وتطوير التطبيقات',
      title_en: 'Coding & App Development',
      desc_ar: 'مسارات تطبيقية لتعلم لغات البرمجة وبناء حلول تقنية آمنة وموثوقة.'
    },
    {
      icon: Globe,
      title_ar: 'السلامة والمواطنة الرقمية',
      title_en: 'Digital Safety & Citizenship',
      desc_ar: 'ترسيخ الاستخدام الآمن والأخلاقي للإنترنت عبر المدارس والجامعات ومراكز الشباب.'
    },
    {
      icon: Lock,
      title_ar: 'مكافحة العنف والتنمر الإلكتروني',
      title_en: 'Anti-Cyberbullying & Online Safety',
      desc_ar: 'حملات حماية للنشء والأسر للتصدي للابتزاز الرقمي والتنمر الإلكتروني.'
    },
    {
      icon: GraduationCap,
      title_ar: 'التدريب والتأهيل المهني',
      title_en: 'Training & Vocational Qualification',
      desc_ar: 'برامج تدريبية معتمدة تؤهل الشباب بالمهارات التقنية والقيادية المطلوبة.'
    },
    {
      icon: BookOpen,
      title_ar: 'ريادة الأعمال وسوق العمل الرقمي',
      title_en: 'Digital Entrepreneurship & Careers',
      desc_ar: 'دعم المبادرات الشبابية ومشاريع التحول الرقمي لفتح آفاق مهنية حقيقية.'
    }
  ];

  const resolvedTracks =
    tracksList.length > 0
      ? tracksList.slice(0, 6).map((tr, i) => ({
          icon: defaultTracks[i % defaultTracks.length].icon,
          title_ar: tr.title_ar,
          title_en: tr.title_en,
          desc_ar: tr.desc_ar || defaultTracks[i % defaultTracks.length].desc_ar
        }))
      : defaultTracks.slice(0, 6);

  // Strictly filter out zero-value counters (count > 0 only!)
  const visibleStats = [
    { value: Number(committees.length || stats.committeesCount || 0), label: t('لجنة وفريق عمل تخصصي', 'Committees & Teams') },
    { value: Number(certs.length || 0), label: t('شهادة معتمدة وموثّقة', 'Verified Certificates') },
    { value: Number(stats.membersCount || 0), label: t('عضو معتمد', 'Active Members') },
    { value: Number(stats.trainingsCount || 0), label: t('برامج تدريبية', 'Training Programs') },
    { value: Number(stats.traineesCount || 0), label: t('متدرب مسجل', 'Registered Trainees') },
    { value: Number(stats.certifiedTrainersCount || 0), label: t('مدرب معتمد', 'Certified Trainers') },
    { value: Number((stats.eventsCount || 0) + (stats.projectsCount || 0)), label: t('فعاليات ومشروعات', 'Events & Projects') }
  ].filter((item) => item.value > 0);

  const heroImage = settings.hero_image_url || '/assets/images/hero_digital_safety_1795097420204.jpg';
  const sloganAr = settings.site_slogan_ar || 'معًا لمستقبل رقمي آمن';
  const sloganEn = settings.site_slogan_en || 'Together for a Safe Digital Future';
  const siteNameAr = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
  const visibleCerts = showAllCerts ? certs : certs.slice(0, 6);

  const resolveNewsCover = (cover?: string) => {
    const clean = String(cover || '').trim();
    if (clean && !clean.startsWith('/uploads/images/179778') && !clean.includes('media_cover_')) return clean;
    return '';
  };

  return (
    <div className="bg-white">
      {/* 1. Official Institutional Hero Section (EXACTLY 2 CTA Buttons) */}
      <section className="bg-[#0B2545] text-white border-b-4 border-[#13A89E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-3">
                <a
                  href={normalizeExternalUrl(settings.umbrella_website_url) || 'https://hekayetwatan.net'}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('outbound_click', { label: 'hero_umbrella_federation' })}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 border border-[#13A89E]/50 text-xs sm:text-sm font-bold text-white hover:bg-white/15 hover:border-[#5EEAD4] transition-colors leading-snug"
                >
                  <ShieldCheck className="w-4 h-4 text-[#5EEAD4] shrink-0" aria-hidden="true" />
                  <span>
                    {t(
                      'تحت مظلة الاتحاد النوعي حكاية وطن — إشهار رقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي',
                      'Under Hikayat Watan Union — Reg. No. 1279/2025, Ministry of Social Solidarity'
                    )}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#5EEAD4] shrink-0" aria-hidden="true" />
                </a>
                <p className="text-xs sm:text-sm font-bold text-[#5EEAD4]">
                  {t('مبادرة جيل رقمي آمن · SAFE DIGITAL GENERATION', 'Safe Digital Generation Initiative')}
                </p>
              </div>

              <h1
                className="font-display font-extrabold tracking-tight text-white leading-[1.2] max-w-2xl"
                style={{ fontSize: 'clamp(2.15rem, 4vw, 3.5rem)' }}
              >
                {t(sloganAr, sloganEn)}
              </h1>

              <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
                {t(
                  'منصة مؤسسية وطنية لتعزيز الأمان الرقمي والأمن السيبراني، ونشر التوعية بالذكاء الاصطناعي الآمن، وتأهيل الشباب بالمهارات التقنية والقيادية في الجيزة ومختلف محافظات مصر.',
                  'An institutional youth platform advancing cybersecurity awareness, safe AI adoption, and practical technical qualification across Giza and Egypt.'
                )}
              </p>

              {/* Exactly 2 buttons: Primary Join + Secondary Training Academy */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="/join"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      trackEvent('join_cta', { placement: 'hero' });
                      navigate('/join');
                    }
                  }}
                  className="inline-flex items-center gap-2 px-7 py-3.5 text-sm font-bold text-white bg-[#13A89E] hover:bg-[#0E877F] rounded-lg transition-colors whitespace-nowrap shadow-sm"
                >
                  <span>{t('انضم للمبادرة', 'Join the Initiative')}</span>
                  <ArrowIcon className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href="/courses"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      trackEvent('courses_cta', { placement: 'hero' });
                      navigate('/courses');
                    }
                  }}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white border border-white/35 hover:border-[#13A89E] hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
                >
                  <GraduationCap className="w-4 h-4" aria-hidden="true" />
                  <span>{t('أكاديمية التدريب', 'Training Academy')}</span>
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="h-full min-h-[290px] rounded-xl overflow-hidden border border-white/15 bg-[#0B2545] relative">
                <SafeImage
                  src={heroImage}
                  alt={t('شباب مبادرة جيل رقمي آمن في فعاليات التوعية الرقمية', 'Safe Digital Generation Youth Awareness')}
                  fallbackTitle={siteNameAr}
                  width={1280}
                  height={720}
                  loading="eager"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B2545]/85 via-[#0B2545]/15 to-transparent" />
                <div className="absolute bottom-4 inset-x-4 flex items-center justify-between gap-3 text-xs text-slate-100">
                  <span className="font-semibold">{t(`${siteNameAr} — الجيزة، مصر`, `${siteNameAr} — Giza, Egypt`)}</span>
                  <span className="font-mono-num text-[#5EEAD4] font-semibold">{t('إشهار 1279 / 2025', 'Reg. 1279 / 2025')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Official Umbrella & Partner Marquee */}
      <PartnerMarquee />

      {/* 2. Who We Are: Vision & Mission */}
      <section className="bg-white py-16 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-bold text-[#13A89E]">{t('الهوية المؤسسية', 'Institutional Profile')}</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display">
              {t('من نحن: الرؤية والرسالة', 'Who We Are: Vision & Mission')}
            </h2>
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
              {t(
                settings.about_summary_ar ||
                  'تعمل مبادرة «جيل رقمي آمن» تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) على بناء منظومة متكاملة تجمع بين التوعية المجتمعية والتدريب التقني المتخصص والتمكين القيادي للشباب.',
                settings.about_summary_en ||
                  'Operating under Hikayat Watan Community Development Union, Safe Digital Generation integrates community awareness, technical training, and youth leadership.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            <article className="border border-gray-200 rounded-xl p-6 sm:p-8 bg-[#F3F4F6] flex flex-col gap-3">
              <div className="w-11 h-11 rounded-lg bg-[#0B2545] text-[#5EEAD4] flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold text-[#0B2545] font-display">{t('الرؤية', 'Our Vision')}</h3>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                {t(
                  settings.vision_ar ||
                    'بناء جيل مصري وعربي واعٍ وآمن رقميًا، قادر على توظيف التكنولوجيا الحديثة والذكاء الاصطناعي والأمن السيبراني لخدمة التنمية المستدامة وحماية المجتمع.',
                  settings.vision_en ||
                    'Building a digitally aware and secure generation harnessing cybersecurity, AI, and modern technology for sustainable development.'
                )}
              </p>
            </article>

            <article className="border border-gray-200 rounded-xl p-6 sm:p-8 bg-[#F3F4F6] flex flex-col gap-3">
              <div className="w-11 h-11 rounded-lg bg-[#13A89E] text-white flex items-center justify-center shrink-0">
                <Target className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold text-[#0B2545] font-display">{t('الرسالة', 'Our Mission')}</h3>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                {t(
                  settings.mission_ar ||
                    'نشر ثقافة الأمان الرقمي ومكافحة العنف والابتزاز الإلكتروني، وتقديم برامج تدريبية تطبيقية في الأمن السيبراني والبرمجة والذكاء الاصطناعي بالشراكة مع المؤسسات الوطنية.',
                  settings.mission_en ||
                    'Spreading digital safety culture, combating cyber violence, and delivering applied training programs in partnership with national institutions.'
                )}
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 3. Impact & Statistics (Hides any 0 counters conditionally!) */}
      {visibleStats.length > 0 && (
        <section className="bg-[#F3F4F6] border-b border-gray-200 py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#13A89E]">{t('مؤشرات الأداء والأثر', 'Impact Metrics')}</p>
                <h2 className="text-xl sm:text-2xl font-bold text-[#0B2545] font-display">
                  {t('الأثر والإحصائيات الفعلية', 'Verified Impact & Statistics')}
                </h2>
              </div>
              <p className="text-xs text-slate-600">
                {t('بيانات محدثة مباشرة من قاعدة بيانات المبادرة', 'Live figures from the official database')}
              </p>
            </div>
            <div
              className={`grid grid-cols-2 ${
                visibleStats.length >= 4 ? 'md:grid-cols-4' : visibleStats.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
              } gap-4`}
            >
              {visibleStats.map((item, idx) => (
                <div key={idx} className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6">
                  <p className="text-3xl font-extrabold text-[#0B2545] font-mono-num">{item.value}</p>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1.5 font-medium">{item.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. Certificates & Achievements Section (ALL 22 preserved and highlighted!) */}
      <section id="achievements" className="bg-white py-16 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-bold text-[#13A89E]">
                {t('التوثيق والاعتماد الرسمي', 'Official Accreditation')}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display">
                {t('الشهادات والإنجازات المعتمدة', 'Verified Certificates & Achievements')}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {t(
                  `عرض رسمي موثّق لجميع الشهادات الصادرة عن المبادرة والمسجلة بقاعدة البيانات مع إمكانية التحقق الإلكتروني الفوري عبر رمز QR (${certs.length} شهادة معتمدة).`,
                  `Official archive displaying all ${certs.length} verified certificates registered in our database with instant QR verification.`
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href="/verify-certificate"
                onClick={navClick('/verify-certificate')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white text-xs font-bold whitespace-nowrap"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>{t('التحقق بالرقم أو QR', 'Verify by Code / QR')}</span>
              </a>
              <a
                href="/achievements"
                onClick={navClick('/achievements')}
                className="inline-flex items-center gap-1 text-sm font-bold text-[#13A89E] hover:text-[#0B2545] whitespace-nowrap"
              >
                <span>{t('عرض السجل الكامل', 'View Full Archive')}</span>
                <ArrowIcon className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </div>

          {certs.length > 0 && (
            <div className="bg-[#F3F4F6] border border-gray-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-300/70">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-bold text-[#0B2545]">{t('ورشة تدريبية معتمدة', 'Accredited Workshop')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{certDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num font-bold text-[#13A89E]">{certs.length} {t('شهادة', 'certificates')}</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-[#0B2545] font-display">{certWorkshopTitle}</h3>
                </div>
                <a
                  href="/certificates-2026"
                  onClick={navClick('/certificates-2026')}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B2545] hover:text-[#13A89E] underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  <Award className="w-4 h-4 text-[#13A89E]" aria-hidden="true" />
                  <span>{t('بوابة تحميل الشهادات', 'Downloads Portal')}</span>
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
                {visibleCerts.map((cert) => (
                  <article
                    key={cert.certificateNumber}
                    className="bg-white border border-gray-200 hover:border-[#13A89E] rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-mono-num font-bold text-[#0B2545]">{cert.certificateNumber}</span>
                        <span className="font-mono-num">{certDate}</span>
                      </div>
                      <h4 className="text-sm sm:text-base font-bold text-[#0B2545] font-display leading-snug">
                        {cert.recipientName}
                      </h4>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-gray-100 text-xs">
                      <span className="inline-flex items-center gap-1 text-[#0E877F] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('موثّقة', 'Verified')}</span>
                      </span>
                      <a
                        href={`/verify-certificate?code=${encodeURIComponent(cert.certificateNumber)}`}
                        onClick={navClick(`/verify-certificate?code=${encodeURIComponent(cert.certificateNumber)}`)}
                        className="inline-flex items-center gap-1 font-bold text-[#0B2545] hover:text-[#13A89E]"
                      >
                        <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('تحقق عبر QR', 'Verify QR')}</span>
                      </a>
                    </div>
                  </article>
                ))}
              </div>

              {certs.length > 6 && (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAllCerts((v) => !v)}
                    className="px-5 py-2.5 rounded-lg bg-white border border-gray-300 hover:border-[#0B2545] text-[#0B2545] text-xs font-bold transition-colors"
                  >
                    {showAllCerts
                      ? t('عرض ملخص الشهادات', 'Show Summary')
                      : t(`عرض جميع الشهادات (${certs.length} شهادة)`, `Show All ${certs.length} Certificates`)}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 5. Strategic Tracks & Objectives (Uniform Card Heights) */}
      <section className="bg-[#F3F4F6] py-16 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {/* Tracks */}
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#13A89E] mb-1.5">{t('مجالات العمل الرئيسية', 'Core Program Tracks')}</p>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display">
                  {t('المسارات الاستراتيجية للمبادرة', 'Strategic Initiative Tracks')}
                </h2>
              </div>
              <a
                href="/safe-ai"
                onClick={navClick('/safe-ai')}
                className="text-sm font-bold text-[#0B2545] hover:text-[#13A89E] inline-flex items-center gap-1.5"
              >
                <span>{t('الذكاء الاصطناعي في خدمة الأمان الرقمي', 'Safe & Ethical AI')}</span>
                <ArrowIcon className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
              {resolvedTracks.map((f, idx) => {
                const Icon = f.icon;
                return (
                  <article
                    key={idx}
                    className="border border-gray-200 rounded-xl p-6 bg-white hover:border-[#13A89E] transition-colors flex flex-col h-full justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="w-10 h-10 rounded-lg bg-[#0B2545] text-[#5EEAD4] flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <span className="font-mono-num text-xs font-bold text-slate-500">{String(idx + 1).padStart(2, '0')}</span>
                      </div>
                      <h3 className="text-base font-bold text-[#0B2545] font-display leading-snug">{t(f.title_ar, f.title_en)}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{f.desc_ar}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Goals */}
          {goalsList.length > 0 && (
            <div className="space-y-6 pt-4 border-t border-gray-300/70">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <h2 className="text-xl sm:text-2xl font-bold text-[#0B2545] font-display">
                  {t('الأهداف الاستراتيجية', 'Strategic Objectives')}
                </h2>
                <a
                  href="/goals"
                  onClick={navClick('/goals')}
                  className="text-sm font-semibold text-[#13A89E] hover:text-[#0B2545] inline-flex items-center gap-1"
                >
                  <span>{t('عرض صفحة الأهداف الكاملة', 'View Full Goals')}</span>
                  <ArrowIcon className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
                {goalsList.slice(0, 8).map((goal, idx) => (
                  <div key={idx} className="bg-white border border-gray-200 rounded-xl p-4 flex items-start gap-3 h-full">
                    <span className="font-mono-num text-xs font-bold text-[#13A89E] pt-0.5 shrink-0">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <p className="text-sm font-semibold text-[#0B2545] leading-snug">{t(goal.title_ar, goal.title_en)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 6. All 13 Committees & Teams (Standardized names, hides 0 member counts!) */}
      <section className="bg-white py-16 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-[#13A89E] mb-1">{t('الهيكل التنفيذي والتخصصي', 'Executive & Specialized Units')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display">
                {t('اللجان وفرق العمل (13 لجنة وفريق)', 'Committees & Teams (13 Units)')}
              </h2>
            </div>
            <div className="flex items-center gap-4">
              <a
                href="/org-structure"
                onClick={navClick('/org-structure')}
                className="text-sm font-semibold text-slate-700 hover:text-[#0B2545] hover:underline"
              >
                {t('الهيكل التنظيمي', 'Org Structure')}
              </a>
              <a
                href="/committees"
                onClick={navClick('/committees')}
                className="text-sm font-bold text-[#13A89E] hover:text-[#0B2545] inline-flex items-center gap-1"
              >
                <span>{t('عرض كافة اللجان', 'Explore All 13')}</span>
                <ArrowIcon className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
            {committees.map((c, idx) => {
              const Icon = renderHomeCommitteeIcon(c.icon_key);
              const memberCount = Number(c.members_count || 0);
              const unitLabel =
                c.unit_type === 'admin_structure' || c.unit_type === 'structure'
                  ? t('وحدة قيادية وتنفيذية', 'Executive Unit')
                  : c.unit_type === 'team'
                    ? t('فريق تخصصي', 'Specialized Team')
                    : t('لجنة تخصصية', 'Committee');

              return (
                <a
                  key={c.id}
                  href={`/committees/${encodeURIComponent(c.slug)}`}
                  onClick={navClick(`/committees/${c.slug}`)}
                  className="text-start border border-gray-200 hover:border-[#13A89E] bg-[#F3F4F6]/60 hover:bg-white rounded-xl p-5 transition-colors flex items-start justify-between gap-3 h-full"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <Icon className="w-4 h-4 text-[#13A89E] shrink-0" aria-hidden="true" />
                      <span className="font-mono-num font-semibold">{String(idx + 1).padStart(2, '0')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{unitLabel}</span>
                      {memberCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num font-semibold text-[#0B2545]">
                            {memberCount} {t('عضو', 'members')}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-[#0B2545] font-display">{t(c.name_ar, c.name_en)}</h3>
                    <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 leading-relaxed">{t(c.description_ar, c.description_en)}</p>
                  </div>
                  <ArrowIcon className="w-4 h-4 text-slate-400 shrink-0 mt-1" aria-hidden="true" />
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. Media Center & Latest Updates (Deduplicated, YYYY-MM-DD, no blue placeholders!) */}
      <section id="latest-updates" className="bg-[#F3F4F6] py-16 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {/* Latest News */}
          {homeData.news.length > 0 && (
            <div className="space-y-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-[#13A89E] mb-1">{t('المركز الإعلامي', 'Media Center')}</p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display">
                    {t('أحدث الأخبار والبيانات', 'Latest News & Releases')}
                  </h2>
                </div>
                <a
                  href="/news"
                  onClick={navClick('/news')}
                  className="text-sm font-bold text-[#0B2545] hover:text-[#13A89E] inline-flex items-center gap-1"
                >
                  <span>{t('جميع الأخبار', 'All News')}</span>
                  <ArrowIcon className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
                {homeData.news.slice(0, 3).map((item) => (
                  <article
                    key={item.id}
                    className="group border border-gray-200 rounded-xl overflow-hidden bg-white hover:border-[#13A89E] transition-colors flex flex-col h-full"
                  >
                    <a
                      href={`/news/${encodeURIComponent(item.slug)}`}
                      onClick={navClick(`/news/${item.slug}`)}
                      className="flex flex-col flex-1"
                    >
                      <div className="aspect-[4/3] overflow-hidden bg-[#0B2545]">
                        <SafeImage
                          src={resolveNewsCover(item.cover_image)}
                          alt={item.cover_alt || t(item.title_ar, item.title_en)}
                          fallbackTitle={item.title_ar}
                          width={800}
                          height={600}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                        />
                      </div>
                      <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                            <span className="font-semibold text-[#13A89E]">{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{formatDateISO(item.published_at)}</span>
                          </div>
                          <h3 className="text-base font-bold text-[#0B2545] font-display leading-snug group-hover:text-[#13A89E] transition-colors">
                            {t(item.title_ar, item.title_en)}
                          </h3>
                          {item.excerpt_ar && (
                            <p className="text-sm text-slate-600 line-clamp-2">{t(item.excerpt_ar, item.excerpt_en)}</p>
                          )}
                        </div>
                        <span className="text-xs font-bold text-[#0B2545] inline-flex items-center gap-1">
                          <span>{t('قراءة التفاصيل', 'Read more')}</span>
                          <ArrowIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </a>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* Deduplicated Live Updates */}
          {uniqueUpdates.length > 0 && (
            <div className="space-y-6 pt-4 border-t border-gray-300/70">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-[#13A89E] mb-1">{t('سجل التحديثات الموحد', 'Verified Activity Feed')}</p>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#0B2545] font-display">
                    {t('آخر تحديثات المبادرة', 'Latest Initiative Updates')}
                  </h2>
                </div>
                <a
                  href="/news-and-events"
                  onClick={navClick('/news-and-events')}
                  className="text-sm font-bold text-[#13A89E] hover:text-[#0B2545] inline-flex items-center gap-1"
                >
                  <span>{t('كافة المستجدات', 'All Updates')}</span>
                  <ArrowIcon className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
                {uniqueUpdates.slice(0, 6).map((item) => {
                  const title = t(item.title_ar, item.title_en);
                  const summary = t(item.summary_ar, item.summary_en);
                  const sharePath = getUpdateSharePath(item);
                  const waHref = buildWhatsappShareHref(title, sharePath, settings.site_url);
                  return (
                    <article
                      key={item.id}
                      className="bg-white border border-gray-200 hover:border-[#13A89E] rounded-xl overflow-hidden flex flex-col justify-between transition-colors h-full"
                    >
                      <div>
                        <div className="aspect-[16/9] bg-[#0B2545] overflow-hidden">
                          <SafeImage
                            src={item.image_url && !item.image_url.includes('media_cover_') ? item.image_url : ''}
                            alt={title}
                            fallbackTitle={title}
                            width={800}
                            height={450}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-5 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                            <span className="font-bold text-[#13A89E]">{item.badge_ar}</span>
                            <span className="font-mono-num">{formatDateISO(item.published_at)}</span>
                          </div>
                          <h3 className="text-base font-bold text-[#0B2545] font-display leading-snug line-clamp-2">
                            {title}
                          </h3>
                          {summary && (
                            <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">{summary}</p>
                          )}
                        </div>
                      </div>
                      <div className="px-5 py-3 bg-[#F3F4F6]/60 border-t border-gray-100 flex items-center justify-between gap-2 text-xs">
                        <a
                          href={item.target_url || '/'}
                          onClick={item.target_url && !item.target_url.startsWith('http') ? navClick(item.target_url) : undefined}
                          className="inline-flex items-center gap-1 font-bold text-[#0B2545] hover:text-[#13A89E]"
                        >
                          <span>{t('عرض التفاصيل', 'View Details')}</span>
                          <ArrowIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => trackEvent('share', { method: 'whatsapp', content_type: item.update_type, item_id: String(item.id) })}
                          className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#13A89E]"
                        >
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('مشاركة', 'Share')}</span>
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* Trainings & Events Preview */}
          {(homeData.trainings.length > 0 || homeData.events.length > 0) && (
            <div className={`grid grid-cols-1 ${homeData.trainings.length > 0 && homeData.events.length > 0 ? 'lg:grid-cols-2' : ''} gap-8 pt-4 border-t border-gray-300/70`}>
              {homeData.trainings.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-[#0B2545] font-display">{t('البرامج التدريبية', 'Training Programs')}</h2>
                    <a href="/courses" onClick={navClick('/courses')} className="text-xs font-bold text-[#13A89E] hover:underline">
                      {t('عرض الكل', 'View all')}
                    </a>
                  </div>
                  <div className="space-y-3">
                    {homeData.trainings.slice(0, 3).map((tr) => (
                      <a
                        key={tr.id}
                        href={`/courses/${tr.id}`}
                        onClick={navClick(`/courses/${tr.id}`)}
                        className="bg-white border border-gray-200 hover:border-[#13A89E] rounded-xl p-4 flex items-center gap-4 transition-colors"
                      >
                        <div className="w-20 h-16 rounded-lg overflow-hidden shrink-0 bg-[#0B2545]">
                          <SafeImage
                            src={tr.cover_image && !tr.cover_image.includes('media_cover_') ? tr.cover_image : ''}
                            alt={tr.title_ar}
                            fallbackTitle={tr.title_ar}
                            width={160}
                            height={128}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-600 mb-1">
                            <span className="font-mono-num">{tr.hours} {t('ساعة', 'hrs')}</span>
                            {tr.start_date && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{formatDateISO(tr.start_date)}</span>
                              </>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-[#0B2545] truncate">{t(tr.title_ar, tr.title_en)}</h3>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {homeData.events.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-[#0B2545] font-display">{t('الفعاليات والأنشطة', 'Events & Activities')}</h2>
                    <a href="/events" onClick={navClick('/events')} className="text-xs font-bold text-[#13A89E] hover:underline">
                      {t('عرض الكل', 'View all')}
                    </a>
                  </div>
                  <div className="space-y-3">
                    {homeData.events.slice(0, 3).map((ev) => (
                      <a
                        key={ev.id}
                        href={`/events/${ev.id}`}
                        onClick={navClick(`/events/${ev.id}`)}
                        className="bg-white border border-gray-200 hover:border-[#13A89E] rounded-xl p-4 flex items-center gap-4 transition-colors"
                      >
                        <div className="w-20 h-16 rounded-lg overflow-hidden shrink-0 bg-[#0B2545]">
                          <SafeImage
                            src={ev.cover_image && !ev.cover_image.includes('media_cover_') ? ev.cover_image : ''}
                            alt={ev.title_ar}
                            fallbackTitle={ev.title_ar}
                            width={160}
                            height={128}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-600 mb-1">
                            <span className="font-mono-num">{formatDateISO(ev.event_date)}</span>
                            {ev.location && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{ev.location}</span>
                              </>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-[#0B2545] truncate">{t(ev.title_ar, ev.title_en)}</h3>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Gallery Preview */}
          {homeData.gallery.length > 0 && (
            <div className="space-y-5 pt-4 border-t border-gray-300/70">
              <div className="flex items-end justify-between gap-4">
                <h2 className="text-xl font-bold text-[#0B2545] font-display">{t('معرض الصور والفيديوهات', 'Photo & Video Gallery')}</h2>
                <a href="/gallery" onClick={navClick('/gallery')} className="text-xs font-bold text-[#13A89E] hover:underline">
                  {t('المعرض الكامل', 'Full Gallery')}
                </a>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {homeData.gallery.slice(0, 4).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setLightboxItem(g)}
                    className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-gray-200 bg-[#0B2545] text-start"
                  >
                    <SafeImage
                      src={g.thumbnail_url || g.url}
                      alt={g.title_ar}
                      fallbackTitle={g.title_ar}
                      width={640}
                      height={480}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <NewsletterSubscribeSection consentSource="homepage_newsletter" />

      {/* Lightbox */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-[#0B2545]/90 flex items-center justify-center p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#0B2545] rounded-xl overflow-hidden border border-white/20"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/15 text-white">
              <span className="text-sm font-semibold truncate">{t(lightboxItem.title_ar, lightboxItem.title_en)}</span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buildWhatsappShareHref(lightboxItem.title_ar, `/gallery/${lightboxItem.id}`, settings.site_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs px-2.5 py-1 bg-[#13A89E] hover:bg-[#0E877F] rounded-md font-semibold inline-flex items-center gap-1"
                >
                  <Share2 className="w-3 h-3" aria-hidden="true" />
                  <span>{t('واتساب', 'WhatsApp')}</span>
                </a>
                <a
                  href={buildFacebookShareHref(`/gallery/${lightboxItem.id}`, settings.site_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs px-2.5 py-1 bg-white/15 hover:bg-white/25 rounded-md font-semibold"
                >
                  Facebook
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  aria-label={t('إغلاق', 'Close')}
                  className="p-1 text-slate-300 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="max-h-[75vh] overflow-hidden flex items-center justify-center bg-black">
              <SafeImage src={lightboxItem.url} alt={lightboxItem.title_ar} className="max-h-[75vh] w-auto object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
