import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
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
  MapPin,
  Megaphone,
  MessageCircle,
  Palette,
  PenTool,
  Presentation,
  Share2,
  ShieldCheck,
  Target,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/SafeImage';
import { PartnerMarquee } from '../components/PartnerMarquee';
import {
  buildFacebookShareHref,
  buildWhatsappShareHref,
  getUpdateSharePath
} from '../components/LiveUpdatesWidget';
import { normalizeExternalUrl } from '../lib/url';
import { trackEvent } from '../lib/analytics';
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
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waForm, setWaForm] = useState({ full_name: '', phone: '', consent_given: false });
  const [waResult, setWaResult] = useState<{ ok?: boolean; msg?: string } | null>(null);
  const [waSubmitting, setWaSubmitting] = useState(false);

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
  }, [liveVersion]);

  const handleWhatsappSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaSubmitting(true);
    setWaResult(null);
    try {
      const res = await fetch('/api/public/whatsapp/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: waForm.full_name,
          phone: waForm.phone,
          consent_given: waForm.consent_given,
          consent_source: 'homepage_updates_section'
        })
      });
      const d = await res.json();
      if (!res.ok) {
        setWaResult({ ok: false, msg: d.error || t('تعذر إتمام الاشتراك', 'Subscription failed') });
      } else {
        setWaResult({ ok: true, msg: d.message });
        setWaForm({ full_name: '', phone: '', consent_given: false });
      }
    } catch {
      setWaResult({ ok: false, msg: t('تعذر الاتصال بالخادم', 'Network error') });
    } finally {
      setWaSubmitting(false);
    }
  };

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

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
      icon: Layers,
      title_ar: 'البرمجة وتطوير التطبيقات',
      title_en: 'Coding & App Development',
      desc_ar: 'مسارات تطبيقية لتعلم لغات البرمجة وبناء حلول تقنية آمنة وموثوقة.'
    },
    {
      icon: Cpu,
      title_ar: 'الذكاء الاصطناعي وتقنيات المستقبل',
      title_en: 'Artificial Intelligence & Future Tech',
      desc_ar: 'توظيف أدوات الذكاء الاصطناعي بمسؤولية والوعي بمخاطر التزييف العميق.'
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
      ? tracksList.slice(0, 7).map((tr, i) => ({
          icon: defaultTracks[i % defaultTracks.length].icon,
          title_ar: tr.title_ar,
          title_en: tr.title_en,
          desc_ar: tr.desc_ar || defaultTracks[i % defaultTracks.length].desc_ar
        }))
      : defaultTracks;

  const heroImage = settings.hero_image_url || '/assets/images/hero_digital_safety_1795097420204.jpg';
  const homeLogo = settings.home_logo_url || settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
  const sloganAr = settings.site_slogan_ar || 'معًا لمستقبل رقمي آمن';
  const sloganEn = settings.site_slogan_en || 'Together for a Safe Digital Future';
  const siteNameAr = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
  const siteNameEn = settings.site_name_en || 'SAFE DIGITAL GENERATION';

  return (
    <div>
      {/* 1. Institutional Hero Section + Identity & Slogan */}
      <section className="relative bg-slate-950 text-white overflow-hidden" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="flex items-center gap-3">
                <img
                  src={homeLogo}
                  alt={siteNameAr}
                  className="w-12 h-12 rounded-xl object-contain bg-white p-1 border border-slate-700 shrink-0"
                />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold tracking-wide text-amber-300">
                    {t(`${siteNameAr} · ${siteNameEn}`, siteNameEn)}
                  </p>
                  <p className="text-xs sm:text-sm text-sky-300 leading-snug">
                    {t(
                      settings.umbrella_text_ar ||
                        'تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — إشهار رقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي',
                      settings.umbrella_text_en ||
                        'Under Hikayat Watan Community Development Union — Reg. No. 1279/2025, Ministry of Social Solidarity'
                    )}
                  </p>
                </div>
              </div>

              <h1
                className="font-display font-extrabold tracking-tight text-white leading-[1.18] max-w-2xl"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
              >
                {t(sloganAr, sloganEn)}
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
                {t(
                  settings.about_summary_ar ||
                    'مبادرة جيل رقمي آمن هي منصة شبابية مؤسسية وتقنية تعمل على نشر الوعي بالأمن السيبراني والسلامة الرقمية، مكافحة العنف الإلكتروني، وتمكين الشباب في البرمجة والذكاء الاصطناعي.',
                  settings.about_summary_en ||
                    'Safe Digital Generation is an institutional youth technology platform advancing cybersecurity awareness, combating cyber violence, and qualifying youth in coding and AI.'
                )}
              </p>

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
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white rounded-xl transition-colors whitespace-nowrap"
                  style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}
                >
                  <span>{t('انضم إلى المبادرة الآن', 'Join the Initiative')}</span>
                  <ArrowIcon className="w-4 h-4" />
                </a>
                <a
                  href="/trainers/join"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      trackEvent('trainer_join_cta', { placement: 'hero' });
                      navigate('/trainers/join');
                    }
                  }}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-amber-200 border border-amber-400/50 hover:border-amber-300 hover:bg-amber-400/10 rounded-xl transition-colors whitespace-nowrap"
                >
                  <span>{t('انضم إلى فريق المدربين المعتمدين', 'Certified Trainers Team')}</span>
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
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-100 border border-slate-700 hover:border-sky-400 rounded-xl transition-colors whitespace-nowrap"
                >
                  <span>{t('أكاديمية التدريب والدورات', 'Training Academy')}</span>
                </a>
                <a
                  href="/committees"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      trackEvent('committees_cta', { placement: 'hero' });
                      navigate('/committees');
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-sky-300 hover:text-sky-200 transition-colors whitespace-nowrap"
                >
                  <span>{t('اللجان وفرق العمل (13)', 'Committees & Teams (13)')}</span>
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="h-full min-h-[300px] rounded-2xl overflow-hidden border border-slate-800 shadow-2xl relative">
                <SafeImage
                  src={heroImage}
                  alt={t('شباب مبادرة جيل رقمي آمن', 'Safe Digital Generation Youth')}
                  fallbackTitle={siteNameAr}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
                <div className="absolute bottom-4 inset-x-4 flex items-center justify-between gap-3 text-xs text-slate-200">
                  <span className="font-semibold">{t(`${siteNameAr} — ${sloganAr}`, `${siteNameEn} — ${sloganEn}`)}</span>
                  <span className="font-mono-num text-amber-300">{t('إشهار 1279 / 2025', 'Reg. 1279 / 2025')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Continuous Horizontal Partner Marquee */}
      <PartnerMarquee />

      {/* 3. Real Database Achievement Statistics */}
      <section className="bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { value: stats.committeesCount || 13, label: t('لجان وفرق عمل', 'Committees & Teams') },
              { value: stats.membersCount, label: t('عضو معتمد', 'Active Members') },
              { value: stats.trainingsCount, label: t('برامج تدريبية', 'Training Programs') },
              { value: stats.traineesCount ?? 0, label: t('متدرب مسجل', 'Registered Trainees') },
              { value: stats.certifiedTrainersCount ?? 0, label: t('مدرب معتمد', 'Certified Trainers') },
              { value: stats.eventsCount + stats.projectsCount, label: t('فعاليات ومشروعات', 'Events & Projects') }
            ].map((item, idx) => (
              <div key={idx} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                <p className="text-2xl sm:text-3xl font-extrabold text-slate-950 font-mono-num">{item.value}</p>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3B. Live Initiative Updates Section («آخر تحديثات المبادرة») */}
      {homeData.updates.length > 0 && (
        <section id="latest-updates" className="bg-white py-16 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-blue-700 mb-1 inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{t('متابعة حية وفورية لأنشطة المبادرة', 'Real-Time Initiative Feed')}</span>
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">
                  {t('آخر تحديثات المبادرة', 'Latest Initiative Updates')}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setWaModalOpen((v) => !v);
                    setWaResult(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t('اشترك في تنبيهات واتساب', 'WhatsApp Alerts')}</span>
                </button>
                <a
                  href="/news-and-events"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate('/news-and-events');
                    }
                  }}
                  className="text-sm font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>{t('كافة المستجدات', 'All Updates')}</span>
                  <ArrowIcon className="w-4 h-4" />
                </a>
              </div>
            </div>

            {waModalOpen && (
              <div id="whatsapp-alerts" className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
                      <Bell className="w-4 h-4 text-emerald-700" />
                      <span>{t('الاشتراك في تنبيهات واتساب الرسمية لمبادرة جيل رقمي آمن', 'Subscribe to Official WhatsApp Updates')}</span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      {t(
                        'يصلك تنبيه فوري عند نشر خبر أو فعالية أو دورة تدريبية أو إعلان رسمي جديد بعد موافقتك.',
                        'Receive immediate official notifications whenever new news, events, or training courses are published.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWaModalOpen(false)}
                    className="p-1 text-slate-500 hover:text-slate-900"
                    aria-label={t('إغلاق', 'Close')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {waResult && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                      waResult.ok
                        ? 'bg-white border-emerald-300 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {waResult.ok && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />}
                    <span>{waResult.msg}</span>
                  </div>
                )}

                <form onSubmit={handleWhatsappSubscribe} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start text-xs">
                  <input
                    placeholder={t('الاسم (اختياري)', 'Name (optional)')}
                    value={waForm.full_name}
                    onChange={(e) => setWaForm({ ...waForm, full_name: e.target.value })}
                    className="md:col-span-3 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl"
                  />
                  <input
                    required
                    dir="ltr"
                    placeholder="01XXXXXXXXX / +201XXXXXXXXX"
                    value={waForm.phone}
                    onChange={(e) => setWaForm({ ...waForm, phone: e.target.value })}
                    className="md:col-span-3 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl font-mono-num"
                  />
                  <label className="md:col-span-4 flex items-start gap-2 bg-white border border-slate-200 rounded-xl p-2.5 cursor-pointer text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      required
                      checked={waForm.consent_given}
                      onChange={(e) => setWaForm({ ...waForm, consent_given: e.target.checked })}
                      className="mt-0.5"
                    />
                    <span>
                      {t(
                        'أوافق على تلقي التحديثات الرسمية عبر واتساب مع إمكانية الإلغاء في أي وقت.',
                        'I opt in to receive official WhatsApp updates.'
                      )}
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={waSubmitting}
                    className="md:col-span-2 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-colors"
                  >
                    {waSubmitting ? t('جارٍ الحفظ...', 'Saving...') : t('تأكيد الاشتراك', 'Subscribe')}
                  </button>
                </form>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {homeData.updates.slice(0, 6).map((item) => {
                const title = t(item.title_ar, item.title_en);
                const summary = t(item.summary_ar, item.summary_en);
                const sharePath = getUpdateSharePath(item);
                const waHref = buildWhatsappShareHref(title, sharePath, settings.site_url);
                return (
                  <article
                    key={item.id}
                    className="bg-slate-50/70 border border-slate-200 hover:border-blue-400 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors"
                  >
                    <div>
                      {item.image_url && (
                        <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                          <SafeImage
                            src={item.image_url}
                            alt={title}
                            fallbackTitle={title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="p-5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                            {item.badge_ar}
                          </span>
                          <span className="text-slate-500 font-mono-num">
                            {String(item.published_at || '').slice(0, 10)}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-950 font-display leading-snug line-clamp-2">
                          {title}
                        </h3>
                        {summary && (
                          <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">{summary}</p>
                        )}
                      </div>
                    </div>
                    <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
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
                            navigate(item.target_url);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline"
                      >
                        <span>{t('عرض التفاصيل', 'View Details')}</span>
                        <ArrowIcon className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackEvent('share', { method: 'whatsapp', content_type: item.update_type, item_id: String(item.id) })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>{t('مشاركة واتساب', 'Share')}</span>
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 4. Definition, Vision & Mission */}
      <section className="bg-white py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold text-blue-700">{t('الهوية المؤسسية للمبادرة', 'Institutional Profile')}</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">
              {t('من نحن: الرؤية والرسالة', 'Who We Are: Vision & Mission')}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {t(
                settings.about_summary_ar ||
                  'تعمل مبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن على بناء منظومة متكاملة تجمع بين التوعية المجتمعية، التدريب التقني المتخصص، والتمكين القيادي للشباب عبر محافظات الجمهورية.',
                settings.about_summary_en ||
                  'Operating under Hikayat Watan Community Development Union, Safe Digital Generation combines community awareness, technical training, and youth leadership across Egypt.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-2xl p-6 sm:p-8 bg-slate-50/60 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#0a192f] text-amber-300 flex items-center justify-center">
                <Compass className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-950 font-display">{t('الرؤية المؤسسية', 'Our Vision')}</h3>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                {t(
                  settings.vision_ar ||
                    'بناء جيل عربي واعٍ وآمن رقميًا، قادر على توظيف التكنولوجيا الحديثة والذكاء الاصطناعي والأمن السيبراني لخدمة التنمية المستدامة وحماية المجتمع.',
                  settings.vision_en ||
                    'Building a digitally aware and secure generation capable of harnessing cybersecurity, AI, and modern technology for sustainable community development.'
                )}
              </p>
            </div>

            <div className="border border-slate-200 rounded-2xl p-6 sm:p-8 bg-slate-50/60 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-blue-700 text-white flex items-center justify-center">
                <Target className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-950 font-display">{t('الرسالة', 'Our Mission')}</h3>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                {t(
                  settings.mission_ar ||
                    'نشر ثقافة الأمان الرقمي، مكافحة العنف والابتزاز الإلكتروني، وتقديم برامج تدريبية وتأهيلية تطبيقية في البرمجة والأمن السيبراني والذكاء الاصطناعي بالشراكة مع المؤسسات الوطنية.',
                  settings.mission_en ||
                    'Spreading digital safety culture, combating cyber violence, and delivering applied training programs in coding, cybersecurity, and AI in partnership with national institutions.'
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Seven Initiative Tracks */}
      <section className="bg-slate-50 py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold text-blue-700 mb-2">{t('مجالات ومسارات العمل', 'Core Program Tracks')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">
                {t('مسارات مبادرة جيل رقمي آمن', 'Seven Strategic Initiative Tracks')}
              </h2>
            </div>
            <a
              href="/courses"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/courses');
                }
              }}
              className="text-sm font-medium text-blue-700 hover:underline inline-flex items-center gap-1.5"
            >
              <span>{t('استعراض الدورات بالمسارات', 'Browse Academy Courses')}</span>
              <ArrowIcon className="w-4 h-4" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {resolvedTracks.map((f, idx) => {
              const Icon = f.icon;
              return (
                <div
                  key={idx}
                  className={`border border-slate-200 rounded-2xl p-6 bg-white hover:border-blue-400 transition-colors ${
                    idx === 6 ? 'md:col-span-2 lg:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4' : ''
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="font-mono-num text-xs font-bold text-slate-400">{String(idx + 1).padStart(2, '0')}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-950 font-display">{t(f.title_ar, f.title_en)}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{f.desc_ar}</p>
                  </div>
                  {idx === 6 && (
                    <a
                      href="/join"
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          navigate('/join');
                        }
                      }}
                      className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0a192f] hover:bg-blue-800 rounded-xl whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      {t('انضم لمسارك الآن', 'Join Your Track')}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. 12 Strategic Goals */}
      <section className="bg-white py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold text-blue-700 mb-2">{t('الأهداف الرسمية', 'Strategic Objectives')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">
                {t('الأهداف الاستراتيجية للمبادرة', 'Initiative Strategic Goals')}
              </h2>
            </div>
            <a
              href="/goals"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/goals');
                }
              }}
              className="text-sm font-medium text-blue-700 hover:underline inline-flex items-center gap-1.5"
            >
              <span>{t('عرض صفحة الأهداف الكاملة', 'View Full Goals')}</span>
              <ArrowIcon className="w-4 h-4" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {goalsList.slice(0, 12).map((goal, idx) => (
              <div key={idx} className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <span className="font-mono-num text-xs font-bold text-blue-700 pt-0.5">{String(idx + 1).padStart(2, '0')}.</span>
                <p className="text-sm font-semibold text-slate-900 leading-snug">{t(goal.title_ar, goal.title_en)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. All 13 Committees & Teams */}
      <section className="bg-slate-50 py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-semibold text-blue-700 mb-1">{t('الهيكل التنفيذي والتخصصي', 'Executive & Specialized Units')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">
                {t('اللجان وفرق العمل (13 لجنة وفريق)', 'Committees & Teams (13 Units)')}
              </h2>
            </div>
            <div className="flex items-center gap-4">
              <a
                href="/org-structure"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate('/org-structure');
                  }
                }}
                className="text-sm font-medium text-slate-700 hover:text-blue-700 hover:underline"
              >
                {t('الهيكل التنظيمي', 'Org Structure')}
              </a>
              <a
                href="/committees"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate('/committees');
                  }
                }}
                className="text-sm font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
              >
                <span>{t('عرض كافة التفاصيل', 'Explore All 13')}</span>
                <ArrowIcon className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {committees.map((c, idx) => {
              const Icon = renderHomeCommitteeIcon(c.icon_key);
              return (
                <a
                  key={c.id}
                  href={`/committees/${encodeURIComponent(c.slug)}`}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate(`/committees/${c.slug}`);
                    }
                  }}
                  className="text-start border border-slate-200 hover:border-blue-500 bg-white rounded-xl p-5 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Icon className="w-4 h-4 text-blue-700 shrink-0" />
                      <span className="font-mono-num">{String(idx + 1).padStart(2, '0')}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {c.unit_type === 'structure'
                          ? t('هيكل قيادي', 'Executive')
                          : c.unit_type === 'team'
                            ? t('فريق تخصصي', 'Team')
                            : t('لجنة تخصصية', 'Committee')}
                      </span>
                      {typeof c.members_count === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{c.members_count} {t('عضو', 'members')}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-950 font-display">{t(c.name_ar, c.name_en)}</h3>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{t(c.description_ar, c.description_en)}</p>
                  </div>
                  <ArrowIcon className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. Training & Qualification + Trainee Portal Banner */}
      <section className="bg-white py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          {/* Dark Navy Trainee Portal Feature Band */}
          <div className="bg-[#0a192f] text-white rounded-2xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-3">
              <p className="text-xs font-semibold text-amber-300">{t('بوابة التدريب والتعليم الإلكتروني', 'Training & LMS Portal')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold font-display">
                {t('أكاديمية التدريب وبوابة المتدربين', 'Training Academy & Trainee Portal')}
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
                {t(
                  'سجل في الدورات التدريبية المعتمدة، تابع الدروس والوحدات الدراسية، أدِّ الاختبارات وسلّم التكليفات، وسجّل الحضور بالـ QR للحصول على شهادتك الموثقة.',
                  'Enroll in certified training courses, watch lessons, complete assignments and exams, check in via QR, and earn verified digital certificates.'
                )}
              </p>
            </div>
            <div className="lg:col-span-4 flex flex-wrap lg:flex-col gap-3">
              <a
                href="/student-portal"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate('/student-portal');
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-colors whitespace-nowrap"
              >
                <GraduationCap className="w-4 h-4" />
                <span>{t('دخول بوابة المتدرب', 'Open Trainee Portal')}</span>
              </a>
              <div className="flex items-center gap-2">
                <a
                  href="/courses"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate('/courses');
                    }
                  }}
                  className="flex-1 text-center px-4 py-2.5 text-xs font-medium border border-slate-700 hover:border-sky-400 text-slate-200 rounded-xl whitespace-nowrap"
                >
                  {t('كتالوج الدورات', 'Course Catalog')}
                </a>
                <a
                  href="/verify-certificate"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate('/verify-certificate');
                    }
                  }}
                  className="flex-1 text-center px-4 py-2.5 text-xs font-medium border border-slate-700 hover:border-amber-400 text-amber-300 rounded-xl whitespace-nowrap"
                >
                  {t('تحقق من شهادة', 'Verify Certificate')}
                </a>
              </div>
            </div>
          </div>

          {/* Trainings & Events */}
          {(homeData.trainings.length > 0 || homeData.events.length > 0) && (
            <div className={`grid grid-cols-1 ${homeData.trainings.length > 0 && homeData.events.length > 0 ? 'lg:grid-cols-2' : ''} gap-10`}>
              {/* Training Programs */}
              {homeData.trainings.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">{t('أحدث البرامج التدريبية', 'Training Programs')}</h2>
                    <a
                      href="/courses"
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          navigate('/courses');
                        }
                      }}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      {t('عرض الكل', 'View all')}
                    </a>
                  </div>
                  <div className={homeData.events.length > 0 ? 'space-y-4' : 'grid grid-cols-1 md:grid-cols-3 gap-4'}>
                    {homeData.trainings.slice(0, 3).map((tr) => (
                      <a
                        key={tr.id}
                        href={`/courses/${tr.id}`}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                            e.preventDefault();
                            navigate(`/courses/${tr.id}`);
                          }
                        }}
                        className="bg-slate-50/50 border border-slate-200 hover:border-blue-400 rounded-xl p-4 flex items-center gap-4 transition-colors"
                      >
                        <div className="w-20 h-16 rounded-lg overflow-hidden shrink-0 bg-slate-100">
                          <SafeImage src={tr.cover_image} alt={tr.title_ar} fallbackTitle={tr.title_ar} className="w-full h-full object-cover" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                            <GraduationCap className="w-3.5 h-3.5 text-blue-700" />
                            <span className="font-mono-num">{tr.hours} {t('ساعة', 'hrs')}</span>
                            <span aria-hidden="true">·</span>
                            <span>{tr.delivery_mode === 'online' ? t('أونلاين', 'Online') : tr.delivery_mode === 'onsite' ? t('حضوري', 'Onsite') : t('هجين', 'Hybrid')}</span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 truncate">{t(tr.title_ar, tr.title_en)}</h3>
                          <p className="text-xs text-slate-600 mt-0.5 truncate">{tr.trainer_name}</p>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Upcoming Events */}
              {homeData.events.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">{t('الأنشطة والفعاليات', 'Events & Activities')}</h2>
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
                      {t('عرض الكل', 'View all')}
                    </a>
                  </div>
                  <div className="space-y-4">
                    {homeData.events.slice(0, 3).map((ev) => (
                      <a
                        key={ev.id}
                        href={`/events/${ev.id}`}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                            e.preventDefault();
                            navigate(`/events/${ev.id}`);
                          }
                        }}
                        className="bg-slate-50/50 border border-slate-200 hover:border-blue-400 rounded-xl p-4 flex items-center gap-4 transition-colors"
                      >
                        <div className="w-20 h-16 rounded-lg overflow-hidden shrink-0 bg-slate-100">
                          <SafeImage src={ev.cover_image} alt={ev.title_ar} fallbackTitle={ev.title_ar} className="w-full h-full object-cover" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                            <Calendar className="w-3.5 h-3.5 text-blue-700" />
                            <span className="font-mono-num">{ev.event_date}</span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 truncate">{t(ev.title_ar, ev.title_en)}</h3>
                          {ev.location && (
                            <p className="text-xs text-slate-600 mt-0.5 inline-flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </p>
                          )}
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 9. Latest News & Projects */}
      {(homeData.news.length > 0 || homeData.projects.length > 0) && (
        <section className="bg-slate-50 py-16 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
            {/* News */}
            {homeData.news.length > 0 && (
              <div>
                <div className="flex items-end justify-between gap-4 mb-8">
                  <div>
                    <p className="text-xs font-semibold text-blue-700 mb-1">{t('المركز الإعلامي', 'Media Center')}</p>
                    <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">{t('أحدث الأخبار والبيانات', 'Latest News & Updates')}</h2>
                  </div>
                  <a
                    href="/news"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        navigate('/news');
                      }
                    }}
                    className="text-sm font-medium text-blue-700 hover:underline inline-flex items-center gap-1.5"
                  >
                    <span>{t('جميع الأخبار', 'All News')}</span>
                    <ArrowIcon className="w-4 h-4" />
                  </a>
                </div>

                {homeData.news.length === 1 ? (
                  homeData.news.slice(0, 1).map((item) => (
                    <article
                      key={item.id}
                      className="group border border-slate-200 rounded-2xl overflow-hidden bg-white hover:border-blue-400 transition-colors"
                    >
                      <a
                        href={`/news/${encodeURIComponent(item.slug)}`}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                            e.preventDefault();
                            navigate(`/news/${item.slug}`);
                          }
                        }}
                        className="grid grid-cols-1 lg:grid-cols-12"
                      >
                        <div className="lg:col-span-5 aspect-[16/10] lg:aspect-auto overflow-hidden bg-slate-100 relative">
                          <SafeImage
                            src={item.cover_image}
                            alt={item.cover_alt || t(item.title_ar, item.title_en)}
                            fallbackTitle={item.title_ar}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                          />
                        </div>
                        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-4">
                          <div className="space-y-3">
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
                            <h3 className="text-xl sm:text-2xl font-bold text-slate-950 font-display leading-snug group-hover:text-blue-700 transition-colors">
                              {t(item.title_ar, item.title_en)}
                            </h3>
                            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">{t(item.excerpt_ar, item.excerpt_en)}</p>
                          </div>
                          <span className="text-sm font-semibold text-blue-700 inline-flex items-center gap-1.5">
                            {t('قراءة التفاصيل', 'Read more')}
                            <ArrowIcon className="w-4 h-4" />
                          </span>
                        </div>
                      </a>
                    </article>
                  ))
                ) : (
                  <div className={`grid grid-cols-1 ${homeData.news.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-6`}>
                    {homeData.news.slice(0, 3).map((item) => (
                      <article
                        key={item.id}
                        className="group border border-slate-200 rounded-2xl overflow-hidden bg-white hover:border-blue-400 transition-colors flex flex-col"
                      >
                        <a
                          href={`/news/${encodeURIComponent(item.slug)}`}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                              e.preventDefault();
                              navigate(`/news/${item.slug}`);
                            }
                          }}
                          className="flex flex-col flex-1"
                        >
                          <div className="aspect-[4/3] overflow-hidden bg-slate-100 relative">
                            <SafeImage
                              src={item.cover_image}
                              alt={item.cover_alt || t(item.title_ar, item.title_en)}
                              fallbackTitle={item.title_ar}
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                            />
                          </div>
                          <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
                                <span>{item.category}</span>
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
                )}
              </div>
            )}

            {/* Projects */}
            {homeData.projects.length > 0 && (
              <div>
                <div className="flex items-end justify-between gap-4 mb-8">
                  <div>
                    <p className="text-xs font-semibold text-blue-700 mb-1">{t('الأثر المجتمعي', 'Community Impact')}</p>
                    <h2 className="text-2xl font-bold text-slate-950 font-display">{t('المبادرات والمشروعات', 'Initiatives & Projects')}</h2>
                  </div>
                  <a
                    href="/projects"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        navigate('/projects');
                      }
                    }}
                    className="text-sm font-medium text-blue-700 hover:underline"
                  >
                    {t('عرض كافة المشروعات', 'View Projects')}
                  </a>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {homeData.projects.slice(0, 2).map((p) => (
                    <div key={p.id} className="border border-slate-200 rounded-2xl overflow-hidden bg-white grid grid-cols-1 sm:grid-cols-5">
                      <div className="sm:col-span-2 aspect-[4/3] sm:aspect-auto relative">
                        <SafeImage src={p.cover_image} alt={p.cover_alt || p.title_ar} fallbackTitle={p.title_ar} className="w-full h-full object-cover" />
                      </div>
                      <div className="sm:col-span-3 p-5 flex flex-col justify-between space-y-3">
                        <div>
                          <p className="text-xs text-slate-500 mb-1 font-mono-num">{p.execution_date}</p>
                          <h3 className="text-base font-bold text-slate-950 font-display">{t(p.title_ar, p.title_en)}</h3>
                          <p className="text-sm text-slate-600 mt-2 line-clamp-3">{t(p.description_ar, p.description_en)}</p>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <a
                            href={`/projects/${p.id}`}
                            onClick={(e) => {
                              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                e.preventDefault();
                                navigate(`/projects/${p.id}`);
                              }
                            }}
                            className="text-xs font-semibold text-blue-700 hover:underline"
                          >
                            {t('تفاصيل المشروع', 'Project details')}
                          </a>
                          <a
                            href={buildWhatsappShareHref(p.title_ar, `/projects/${p.id}`, settings.site_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'project', item_id: String(p.id) })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
                          >
                            <Share2 className="w-3 h-3" />
                            <span>{t('واتساب', 'WhatsApp')}</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 10. Media Gallery Preview */}
      {homeData.gallery.length > 0 && (
        <section className="bg-white py-16 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-semibold text-blue-700 mb-1">{t('التوثيق البصري', 'Visual Archive')}</p>
                <h2 className="text-2xl font-bold text-slate-950 font-display">{t('معرض الصور والفيديوهات', 'Photo & Video Gallery')}</h2>
              </div>
              <a
                href="/gallery"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate('/gallery');
                  }
                }}
                className="text-sm font-medium text-blue-700 hover:underline"
              >
                {t('المعرض الكامل', 'Full Gallery')}
              </a>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {homeData.gallery.slice(0, 4).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setLightboxItem(g)}
                  className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-200 text-start"
                >
                  <SafeImage src={g.thumbnail_url || g.url} alt={g.title_ar} fallbackTitle={g.title_ar} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3">
                    <span className="text-xs font-medium text-white line-clamp-1">{t(g.title_ar, g.title_en)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 11. Join & Official Social Channels CTA */}
      <section className="bg-slate-950 text-white py-16" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
            <Award className="w-4 h-4" />
            <span>{t('انضم إلى مجتمع مبادرة جيل رقمي آمن', 'Join the Safe Digital Generation Community')}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold font-display">{t('كن جزءًا من صناعة مستقبل رقمي آمن', 'Be Part of Building a Safe Digital Future')}</h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto">
            {t(
              'سجل طلب انضمامك في إحدى اللجان الـ 13 وفرق العمل التخصصية، أو تابع القنوات الرسمية للمبادرة للمشاركة في المبادرات والبرامج التدريبية.',
              'Submit your membership application to join one of our 13 committees & teams, or follow our official channels.'
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href="/join"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  trackEvent('join_cta', { placement: 'footer_banner' });
                  navigate('/join');
                }
              }}
              className="px-6 py-3 text-sm font-semibold text-white rounded-xl transition-colors"
              style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}
            >
              {t('تقديم طلب الانضمام والتطوع', 'Apply for Membership')}
            </a>
            <a
              href="/trainers/join"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  trackEvent('trainer_join_cta', { placement: 'footer_banner' });
                  navigate('/trainers/join');
                }
              }}
              className="px-6 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors"
            >
              {t('انضم إلى فريق المدربين المعتمدين', 'Apply as Certified Trainer')}
            </a>
            <a
              href="/verify"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/verify');
                }
              }}
              className="px-5 py-3 text-sm font-medium text-amber-300 border border-amber-500/40 hover:border-amber-300 rounded-xl transition-colors"
            >
              {t('التحقق من الكارنيه أو الشهادة', 'Verify Card / Certificate')}
            </a>
            <a
              href={normalizeExternalUrl(settings.facebook_url) || 'https://www.facebook.com/generation.digital.safe'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('outbound_click', { label: 'home_facebook' })}
              className="px-4 py-3 text-sm font-medium text-slate-200 border border-slate-700 hover:border-cyan-400 rounded-xl inline-flex items-center gap-1.5"
            >
              <span>Facebook</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={normalizeExternalUrl(settings.instagram_url) || 'https://www.instagram.com/generation.digital.safe/'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('outbound_click', { label: 'home_instagram' })}
              className="px-4 py-3 text-sm font-medium text-slate-200 border border-slate-700 hover:border-cyan-400 rounded-xl inline-flex items-center gap-1.5"
            >
              <span>Instagram</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={normalizeExternalUrl(settings.tiktok_url) || 'https://www.tiktok.com/@generation.digital.safe'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('outbound_click', { label: 'home_tiktok' })}
              className="px-4 py-3 text-sm font-medium text-slate-200 border border-slate-700 hover:border-cyan-400 rounded-xl inline-flex items-center gap-1.5"
            >
              <span>TikTok</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* Lightbox */}
      {lightboxItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4" onClick={() => setLightboxItem(null)}>
          <div className="max-w-4xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 text-white">
              <span className="text-sm font-semibold truncate">{t(lightboxItem.title_ar, lightboxItem.title_en)}</span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buildWhatsappShareHref(lightboxItem.title_ar, `/gallery/${lightboxItem.id}`, settings.site_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'gallery', item_id: String(lightboxItem.id) })}
                  className="text-xs px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 rounded-md font-semibold inline-flex items-center gap-1"
                >
                  <Share2 className="w-3 h-3" />
                  <span>{t('واتساب', 'WhatsApp')}</span>
                </a>
                <a
                  href={buildFacebookShareHref(`/gallery/${lightboxItem.id}`, settings.site_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('share', { method: 'facebook', content_type: 'gallery', item_id: String(lightboxItem.id) })}
                  className="text-xs px-2.5 py-1 bg-blue-600 hover:bg-blue-500 rounded-md font-semibold"
                >
                  Facebook
                </a>
                <button type="button" onClick={() => setLightboxItem(null)} className="p-1 text-slate-400 hover:text-white">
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
