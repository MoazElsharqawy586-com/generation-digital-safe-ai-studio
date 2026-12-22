import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  MapPin,
  Search,
  Share2,
  ShieldCheck,
  Upload,
  Users
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SafeImage } from '../../components/SafeImage';
import { CourseCoverVisual } from '../../components/CourseCoverVisual';
import { CertificateView } from '../../components/CertificateView';
import { buildWhatsappShareHref } from '../../lib/shareUtils';
import { apiFetch } from '../../lib/authFetch';
import { OFFICIAL_SITE_ORIGIN, trackEvent, trackPageView } from '../../lib/analytics';

const TRACK_LABELS: Record<string, string> = {
  cybersecurity: 'الأمن السيبراني',
  programming: 'البرمجة',
  ai: 'الذكاء الاصطناعي',
  digital_transformation: 'التحول الرقمي',
  digital_safety: 'السلامة الرقمية',
  anti_cyber_violence: 'مكافحة العنف الرقمي',
  job_market: 'مهارات سوق العمل',
  design_media: 'التصميم والميديا',
  entrepreneurship: 'ريادة الأعمال'
};

export const PublicTrainingCatalogPage: React.FC = () => {
  const { t, lang, navigate, liveVersion, settings } = useApp();
  const [courses, setCourses] = useState<any[]>([]);
  const [track, setTrack] = useState('all');
  const [mode, setMode] = useState('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (track !== 'all') params.set('track', track);
    if (mode !== 'all') params.set('mode', mode);
    if (q.trim()) params.set('q', q.trim());
    fetch(`/api/lms/public/courses?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setCourses(Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : []))
      .finally(() => setLoading(false));
  }, [track, mode, q, liveVersion]);

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-[#0a192f] text-white py-14 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <p className="text-xs font-semibold text-cyan-400">
              {t('أكاديمية جيل رقمي آمن — نظام إدارة التعلم', 'Safe Digital Generation Training Academy')}
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold font-display">
              {t('البرامج والدورات التدريبية المعتمدة', 'Accredited Training Programs & Courses')}
            </h1>
            <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
              {t(
                'تصفح الدورات المتاحة، قدّم طلب الالتحاق الإلكتروني، وتابع دروسك واختباراتك وشهاداتك الموثقة من بوابة المتدرب.',
                'Browse accredited courses, apply online, and access lessons, exams, and verified certificates via the Trainee Portal.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href="/registration-status"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/registration-status');
                }
              }}
              className="px-4 py-2.5 text-xs sm:text-sm font-medium border border-slate-700 hover:border-cyan-400 text-slate-200 rounded-xl transition-colors"
            >
              {t('متابعة حالة طلب تدريب', 'Track Application')}
            </a>
            <a
              href="/student-portal"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/student-portal');
                }
              }}
              className="px-5 py-2.5 text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-colors"
            >
              {t('بوابة المتدرب LMS', 'Trainee Portal')}
            </a>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-3 start-3.5" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('ابحث بعنوان الدورة أو المدرب أو الموضوع...', 'Search courses by title or instructor...')}
              className="w-full ps-10 pe-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
            />
          </div>
          <select
            value={track}
            onChange={(e) => setTrack(e.target.value)}
            className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
          >
            <option value="all">{t('جميع المسارات التدريبية', 'All Tracks')}</option>
            {Object.entries(TRACK_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
          >
            <option value="all">{t('جميع أنماط الحضور', 'All Modes')}</option>
            <option value="online">{t('أونلاين', 'Online')}</option>
            <option value="onsite">{t('حضوري / أوفلاين', 'Onsite')}</option>
            <option value="hybrid">{t('هجين (حضوري + أونلاين)', 'Hybrid')}</option>
          </select>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            {t('جارٍ تحميل الدورات المتاحة...', 'Loading courses...')}
          </div>
        ) : courses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            {t('لا توجد دورات مطابقة لمعايير البحث الحالية.', 'No courses match your filters.')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {courses.map((c) => (
              <article key={c.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-blue-400 transition-colors">
                <div>
                  <CourseCoverVisual
                    src={c.cover_image}
                    title={c.title_ar}
                    track={c.track}
                    hours={c.hours}
                    className="aspect-[16/9]"
                  />
                  <div className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-blue-700">{TRACK_LABELS[c.track] || c.track}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{c.hours} {t('ساعة', 'hrs')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{c.delivery_mode === 'online' ? 'أونلاين' : c.delivery_mode === 'onsite' ? 'حضوري' : 'هجين'}</span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-950 font-display">{t(c.title_ar, c.title_en)}</h2>
                    <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed">
                      {c.summary_ar || c.description_ar}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-1">
                      {c.trainer_name && (
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="w-3.5 h-3.5 text-blue-700" /> {c.trainer_name}
                        </span>
                      )}
                      {c.modules_count > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <BookOpen className="w-3.5 h-3.5 text-slate-400" /> {c.modules_count} وحدات / {c.lessons_count} درس
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="px-5 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <a
                    href={`/courses/${c.id}`}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        navigate(`/courses/${c.id}`);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                  >
                    <span>{t('المنهج والتفاصيل', 'Course Details')}</span>
                    <ArrowIcon className="w-3.5 h-3.5" />
                  </a>
                  <div className="flex items-center gap-2">
                    <a
                      href={buildWhatsappShareHref(c.title_ar, `/courses/${c.id}`, settings.site_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'training', item_id: String(c.id) })}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{t('واتساب', 'WhatsApp')}</span>
                    </a>
                    {c.registration_status === 'open' ? (
                      <a
                        href={`/courses/${c.id}/register`}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                            e.preventDefault();
                            navigate(`/courses/${c.id}/register`);
                          }
                        }}
                        className="px-4 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl transition-colors"
                      >
                        {t('التسجيل في الدورة', 'Register Now')}
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400 font-semibold">{t('التسجيل مغلق', 'Closed')}</span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const PublicCourseDetailPage: React.FC<{ courseId: number }> = ({ courseId }) => {
  const { t, navigate, liveVersion, settings } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/lms/public/courses/${courseId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setData(d);
        if (d?.course) {
          const course = d.course;
          const siteTitle = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
          const pageTitle = `${course.title_ar} | ${siteTitle}`;
          const pageDesc = (course.summary_ar || course.description_ar || settings.seo_description || course.title_ar).replace(/\s+/g, ' ').trim().slice(0, 165);
          const rawSiteUrl = (settings.site_url || '').trim().replace(/\/+$/, '');
          const isInternal = /(localhost|127\.0\.0\.1|ais-dev-|ais-pre-)/i.test(rawSiteUrl);
          const canonicalOrigin = rawSiteUrl && !isInternal ? rawSiteUrl : OFFICIAL_SITE_ORIGIN;
          const canonicalUrl = `${canonicalOrigin}/courses/${course.id}`;
          document.title = pageTitle;
          const canonicalEl = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
          if (canonicalEl) canonicalEl.href = canonicalUrl;
          const rawImg = course.cover_image || settings.og_image_url || settings.logo_url || '';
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
          updateMeta('name', 'description', pageDesc);
          updateMeta('name', 'robots', 'index, follow');
          updateMeta('property', 'og:title', pageTitle);
          updateMeta('property', 'og:description', pageDesc);
          updateMeta('property', 'og:url', canonicalUrl);
          updateMeta('name', 'twitter:title', pageTitle);
          updateMeta('name', 'twitter:description', pageDesc);
          if (fullImg) {
            updateMeta('property', 'og:image', fullImg);
            updateMeta('property', 'og:image:secure_url', fullImg);
            updateMeta('name', 'twitter:image', fullImg);
          }
          trackPageView(`/courses/${course.id}`, pageTitle);
        }
      })
      .finally(() => setLoading(false));
  }, [courseId, liveVersion, settings]);

  if (loading) {
    return <div className="max-w-5xl mx-auto px-4 py-20 text-center text-slate-500">{t('جارٍ تحميل تفاصيل الدورة...', 'Loading course...')}</div>;
  }
  if (!data?.course) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-slate-600">{t('الدورة غير موجودة أو غير منشورة حاليًا', 'Course not found')}</p>
        <a
          href="/courses"
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              navigate('/courses');
            }
          }}
          className="inline-block px-4 py-2 bg-blue-700 text-white rounded-xl text-sm"
        >
          {t('العودة إلى دليل الدورات', 'Back to Courses')}
        </a>
      </div>
    );
  }

  const c = data.course;
  const syllabus: any[] = data.modules || data.syllabus || [];
  const days: any[] = data.days || [];
  const lectures: any[] = data.lectures || [];
  const instructors: any[] = data.instructors || (data.instructor ? [data.instructor] : []);

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-[#0a192f] text-white py-12 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <a
              href="/courses"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/courses');
                }
              }}
              className="inline-block text-xs text-cyan-300 hover:underline"
            >
              {t('← العودة إلى الدورات والبرامج التدريبية', '← Back to Training Catalog')}
            </a>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#e6c473] font-bold">
              <span>{data.program_type_label || c.program_type_label || 'برنامج تدريبي'}</span>
              {c.days_count ? <span>· {c.days_count} أيام تدريبية</span> : null}
            </div>
            <h1 className="text-2xl sm:text-4xl font-bold font-display">{t(c.title_ar, c.title_en)}</h1>
            <p className="text-slate-300 text-sm sm:text-base leading-relaxed">{c.summary_ar || c.description_ar}</p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 pt-1">
              <span className="inline-flex items-center gap-1 font-mono-num"><Clock className="w-4 h-4 text-cyan-400" /> {c.hours} {t('ساعة تدريبية', 'hours')}</span>
              {c.start_date && <span className="inline-flex items-center gap-1 font-mono-num"><Calendar className="w-4 h-4 text-cyan-400" /> {c.start_date}{c.end_date ? ` → ${c.end_date}` : ''}</span>}
              <span className="inline-flex items-center gap-1"><Users className="w-4 h-4 text-cyan-400" /> {c.seats_taken} / {c.seats_total} {t('مقعد', 'seats')}</span>
              {c.location && <span className="inline-flex items-center gap-1"><MapPin className="w-4 h-4 text-rose-400" /> {c.location}</span>}
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              {c.registration_status === 'open' && (
                <a
                  href={`/courses/${c.id}/register`}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate(`/courses/${c.id}/register`);
                    }
                  }}
                  className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl transition-colors"
                >
                  {t('التسجيل في البرنامج (للأعضاء)', 'Apply for Program')}
                </a>
              )}
              <a
                href="/member/academy"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate('/member/academy');
                  }
                }}
                className="px-5 py-3 border border-slate-600 hover:border-cyan-400 text-slate-100 text-sm font-medium rounded-xl transition-colors"
              >
                {t('أكاديميتي ببوابة العضو', 'Member My Academy')}
              </a>
              <a
                href="/student-portal"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate('/student-portal');
                  }
                }}
                className="px-5 py-3 border border-slate-600 hover:border-cyan-400 text-slate-100 text-sm font-medium rounded-xl transition-colors"
              >
                {t('دخول المتدربين المسجلين', 'Enrolled Trainee Login')}
              </a>
              <a
                href={buildWhatsappShareHref(c.title_ar, `/courses/${c.id}`, settings.site_url)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'training', item_id: String(c.id) })}
                className="inline-flex items-center gap-1.5 px-4 py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>{t('مشاركة واتساب', 'WhatsApp Share')}</span>
              </a>
            </div>
          </div>
          <div className="lg:col-span-4 rounded-2xl overflow-hidden border border-slate-700 bg-slate-900">
            <CourseCoverVisual
              src={c.cover_image}
              title={c.title_ar}
              track={c.track}
              hours={c.hours}
              className="aspect-[16/10]"
            />
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h2 className="text-lg font-bold text-slate-950 font-display">{t('وصف البرنامج وأهدافه', 'Overview & Objectives')}</h2>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{c.description_ar}</p>
            {c.objectives_ar && (
              <div className="pt-3 border-t border-slate-100">
                <h3 className="text-sm font-bold text-slate-900 mb-1.5">{t('الأهداف التعليمية', 'Learning Objectives')}</h3>
                <p className="text-sm text-slate-600 whitespace-pre-line">{c.objectives_ar}</p>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-950 font-display">
              {t('المنهج والوحدات التدريبية', 'Curriculum & Modules')} ({syllabus.length})
            </h2>
            {syllabus.length === 0 ? (
              <p className="text-sm text-slate-500 whitespace-pre-line">
                {c.syllabus_ar || t('سيتم نشر خطة الوحدات والدروس التفصيلية للدارسين داخل بوابة المتدرب.', 'Detailed modules are available inside the Trainee Portal.')}
              </p>
            ) : (
              <div className="space-y-3">
                {syllabus.map((mod, idx) => (
                  <div key={mod.id} className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">
                        <span className="font-mono-num text-blue-700 me-2">{String(idx + 1).padStart(2, '0')}</span>
                        {mod.title_ar}
                      </span>
                      <span className="text-xs text-slate-500 font-mono-num">{mod.lessons?.length || 0} دروس</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {(mod.lessons || []).map((ls: any) => (
                        <div key={ls.id} className="px-4 py-2.5 flex items-center justify-between text-xs text-slate-700">
                          <span>{ls.title_ar}</span>
                          <span className="font-mono-num text-slate-400">{ls.duration_minutes} د</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {(days.length > 0 || lectures.length > 0) && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-slate-950 font-display">الجدول الزمني والأيام والمحاضرات المباشرة</h2>
              {days.length > 0 && (
                <div className="space-y-2">
                  {days.map((d) => (
                    <div key={d.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#0a192f]">اليوم {d.day_number}: {d.title_ar}</span>
                        {d.description_ar && <p className="text-slate-600 mt-0.5">{d.description_ar}</p>}
                      </div>
                      {d.day_date && <span className="font-mono-num text-slate-500">{d.day_date}</span>}
                    </div>
                  ))}
                </div>
              )}
              {lectures.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {lectures.map((lec) => (
                    <div key={lec.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">{lec.title_ar}</p>
                        <p className="text-slate-500 font-mono-num">
                          {lec.day_number ? `اليوم ${lec.day_number} · ` : ''}{lec.instructor_name} · {lec.scheduled_start ? String(lec.scheduled_start).replace('T', ' ').slice(0, 16) : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/academy/room/${lec.id}`)}
                        className="px-3 py-1.5 rounded-lg bg-[#0a192f] text-white font-semibold"
                      >
                        دخول القاعة
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <aside className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-sm">
            <h3 className="font-bold text-slate-950 font-display">{t('متطلبات الاجتياز والشهادة', 'Completion Criteria')}</h3>
            <div className="space-y-2 text-xs text-slate-600">
              <p className="flex justify-between"><span>{t('الحد الأدنى للحضور:', 'Min Attendance:')}</span><strong className="font-mono-num">{c.min_attendance_percent ?? 75}%</strong></p>
              <p className="flex justify-between"><span>{t('درجة النجاح بالاختبار:', 'Pass Score:')}</span><strong className="font-mono-num">{c.pass_score_percent ?? 60}%</strong></p>
              <p className="flex justify-between"><span>{t('نوع الشهادة:', 'Certificate:')}</span><strong>{t('معتمدة بـ QR تحقق', 'Verified QR Certificate')}</strong></p>
            </div>
            {c.prerequisites_ar && (
              <div className="pt-3 border-t border-slate-100 text-xs">
                <p className="font-bold text-slate-900 mb-1">{t('المتطلبات المسبقة:', 'Prerequisites:')}</p>
                <p className="text-slate-600">{c.prerequisites_ar}</p>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h3 className="font-bold text-slate-950 font-display text-sm">{t('هيئة التدريب والإشراف', 'Instructors')}</h3>
            {instructors.length > 0 ? (
              instructors.map((inst) => (
                <div key={inst.id} className="flex items-center gap-3">
                  <SafeImage src={inst.avatar_url} alt={inst.full_name} fallbackTitle={inst.full_name} className="w-11 h-11 rounded-full object-cover border border-slate-200" />
                  <div>
                    <p className="text-sm font-bold text-slate-900">{inst.full_name}</p>
                    <p className="text-xs text-blue-700">{inst.title_ar}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-700 font-semibold">{c.trainer_name || t('لجنة التدريب والتأهيل', 'Training Committee')}</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export const PublicCourseRegisterPage: React.FC<{ courseId: number }> = ({ courseId }) => {
  const { t, navigate, user } = useApp();
  const [courseData, setCourseData] = useState<any>(null);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    whatsapp: '',
    governorate: '',
    qualification: '',
    organization: '',
    specialization: '',
    member_number: '',
    motivation: '',
    password: ''
  });
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState('');
  const [requiresMembershipErr, setRequiresMembershipErr] = useState(false);
  const [uploadingKey, setUploadingKey] = useState('');

  useEffect(() => {
    fetch(`/api/lms/public/courses/${courseId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCourseData(d));
  }, [courseId]);

  useEffect(() => {
    if (user) {
      setForm((p) => ({
        ...p,
        full_name: p.full_name || user.name || '',
        email: p.email || user.email || ''
      }));
    }
  }, [user]);

  const uploadFieldFile = async (file: File, key: string) => {
    setUploadingKey(key);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/lms/public/upload', { method: 'POST', body: fd });
      const d = await res.json();
      if (res.ok && d.url) {
        setCustomAnswers((prev) => ({ ...prev, [key]: d.url }));
      }
    } finally {
      setUploadingKey('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErr('');
    setRequiresMembershipErr(false);
    try {
      const res = await apiFetch(`/api/lms/public/courses/${courseId}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, custom_answers: customAnswers })
      });
      const d = await res.json();
      if (!res.ok) {
        if (d.requiresActiveMembership || res.status === 403) {
          setRequiresMembershipErr(true);
        }
        setErr(d.error || 'تعذر إرسال طلب التسجيل');
      } else {
        trackEvent('training_enroll', { training_id: courseId });
        setResult(d);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const course = courseData?.course;
  const formFields: any[] = courseData?.formFields || [];

  return (
    <div className="bg-slate-50 min-h-screen py-12">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-6">
        <button type="button" onClick={() => navigate(`/courses/${courseId}`)} className="text-sm font-semibold text-blue-700 hover:underline">
          {t('← العودة إلى تفاصيل الدورة', '← Back to Course')}
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <p className="text-xs font-semibold text-blue-700">{t('طلب التحاق ببرنامج تدريبي', 'Course Enrollment Application')}</p>
            <h1 className="text-2xl font-bold text-slate-950 font-display mt-1">{course?.title_ar || '...'}</h1>
          </div>

          {result ? (
            <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-4">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-base">
                <CheckCircle2 className="w-6 h-6 shrink-0" />
                <span>{result.message}</span>
              </div>
              <p className="text-sm text-emerald-900">
                رقم متابعة الطلب: <strong className="font-mono-num">{result.application_number}</strong>
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate(`/registration-status?code=${encodeURIComponent(result.application_number)}`)}
                  className="px-4 py-2 bg-emerald-700 text-white rounded-xl text-xs font-semibold"
                >
                  متابعة حالة الطلب
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/courses')}
                  className="px-4 py-2 border border-emerald-300 text-emerald-900 rounded-xl text-xs font-semibold"
                >
                  العودة إلى الدورات
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-sm">
              {err && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl font-semibold text-xs space-y-2">
                  <p>{err}</p>
                  {requiresMembershipErr && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button type="button" onClick={() => navigate('/login')} className="px-3 py-1.5 rounded-lg bg-[#0a192f] text-white">
                        تسجيل الدخول بحساب العضو
                      </button>
                      <button type="button" onClick={() => navigate('/join')} className="px-3 py-1.5 rounded-lg bg-blue-700 text-white">
                        طلب عضوية بالمبادرة
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم الكامل *</label>
                  <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">البريد الإلكتروني *</label>
                  <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">رقم الهاتف *</label>
                  <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">رقم واتساب</label>
                  <input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">المحافظة</label>
                  <input value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">المؤهل / التخصص</label>
                  <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">الجهة / الجامعة / المدرسة</label>
                  <input value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">رقم عضوية المبادرة (إن وجد)</label>
                  <input value={form.member_number} onChange={(e) => setForm({ ...form, member_number: e.target.value })} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">كلمة مرور حساب المتدرب (اختياري — 8 أحرف على الأقل)</label>
                <input type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="للدخول لاحقًا إلى بوابة المتدرب" className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
              </div>

              {formFields.map((f) => {
                let opts: string[] = [];
                try {
                  opts = JSON.parse(f.options_json || '[]');
                } catch {
                  opts = [];
                }
                return (
                  <div key={f.id}>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {f.label_ar} {f.is_required ? '*' : ''}
                    </label>
                    {f.field_type === 'textarea' ? (
                      <textarea
                        rows={2}
                        required={Boolean(f.is_required)}
                        value={customAnswers[f.field_key] || ''}
                        onChange={(e) => setCustomAnswers({ ...customAnswers, [f.field_key]: e.target.value })}
                        className="w-full px-3.5 py-2 border border-slate-300 rounded-xl"
                      />
                    ) : f.field_type === 'select' ? (
                      <select
                        required={Boolean(f.is_required)}
                        value={customAnswers[f.field_key] || ''}
                        onChange={(e) => setCustomAnswers({ ...customAnswers, [f.field_key]: e.target.value })}
                        className="w-full px-3.5 py-2 border border-slate-300 rounded-xl bg-white"
                      >
                        <option value="">-- اختر --</option>
                        {opts.map((o, i) => <option key={i} value={o}>{o}</option>)}
                      </select>
                    ) : f.field_type === 'file' ? (
                      <label className="flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50 text-xs">
                        <Upload className="w-4 h-4 text-blue-700" />
                        <span>{customAnswers[f.field_key] ? 'تم رفع الملف ✓' : uploadingKey === f.field_key ? 'جارٍ الرفع...' : 'رفع مرفق'}</span>
                        <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && uploadFieldFile(e.target.files[0], f.field_key)} />
                      </label>
                    ) : (
                      <input
                        required={Boolean(f.is_required)}
                        value={customAnswers[f.field_key] || ''}
                        onChange={(e) => setCustomAnswers({ ...customAnswers, [f.field_key]: e.target.value })}
                        className="w-full px-3.5 py-2 border border-slate-300 rounded-xl"
                      />
                    )}
                  </div>
                );
              })}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الدافع للالتحاق بالبرنامج التدريبي</label>
                <textarea rows={3} value={form.motivation} onChange={(e) => setForm({ ...form, motivation: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>

              <button
                type="submit"
                disabled={submitting || Boolean(uploadingKey)}
                className="w-full py-3 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-xl transition-colors"
              >
                {submitting ? 'جارٍ إرسال الطلب...' : 'إرسال طلب التسجيل للمراجعة'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export const RegistrationStatusPage: React.FC = () => {
  const { navigate } = useApp();
  const initialCode = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('code') || '' : '';
  const [code, setCode] = useState(initialCode);
  const [phone, setPhone] = useState('');
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState('');

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setResult(null);
    const res = await fetch(`/api/lms/public/registration-status?code=${encodeURIComponent(code)}&phone=${encodeURIComponent(phone)}`);
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'لم يتم العثور على الطلب');
    else setResult(d.application);
  };

  return (
    <div className="bg-slate-50 min-h-screen py-14">
      <div className="max-w-xl mx-auto px-4 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <h1 className="text-2xl font-bold text-slate-950 font-display">متابعة حالة التسجيل التدريبي</h1>
          <form onSubmit={handleCheck} className="space-y-3 text-sm">
            <input required placeholder="رقم الطلب (مثال: LMS-XXXXXX)" value={code} onChange={(e) => setCode(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl font-mono-num" />
            <input required placeholder="رقم الهاتف أو البريد الإلكتروني المسجل" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl" />
            <button type="submit" className="w-full py-2.5 bg-[#0a192f] hover:bg-blue-800 text-white font-semibold rounded-xl">استعلام عن الطلب</button>
          </form>
          {err && <p className="text-sm text-rose-600 font-semibold">{err}</p>}
          {result && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-sm">
              <p className="font-bold text-slate-950">{result.full_name}</p>
              <p className="text-blue-700 font-semibold">{result.course_title}</p>
              <p>الحالة الحالية: <strong>{result.status}</strong></p>
              {result.trainee_number && <p className="font-mono-num text-emerald-700 font-bold">رقم القيد: {result.trainee_number}</p>}
              {result.admin_notes && <p className="text-xs text-slate-600">{result.admin_notes}</p>}
              {result.status === 'accepted' && (
                <button type="button" onClick={() => navigate('/student-portal')} className="mt-2 px-4 py-2 bg-blue-700 text-white rounded-xl text-xs font-semibold">
                  الدخول إلى بوابة المتدرب
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const VerifyCertificatePage: React.FC = () => {
  const initialCode = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('code') || '' : '';
  const [code, setCode] = useState(initialCode);
  const [data, setData] = useState<any>(null);
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const verify = async (target: string) => {
    const trimmed = target.trim();
    if (!trimmed) return;
    setLoading(true);
    setErr('');
    setData(null);
    setMatches([]);
    try {
      const res = await fetch(`/api/lms/public/verify-certificate/${encodeURIComponent(trimmed)}`);
      const d = await res.json();
      if (!res.ok) setErr(d.error || 'الشهادة غير موجودة');
      else if (d.multiple && Array.isArray(d.matches)) setMatches(d.matches);
      else setData(d);
    } catch {
      setErr('تعذر الاتصال بخادم التحقق، يرجى المحاولة مرة أخرى');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode) verify(initialCode);
  }, [initialCode]);

  return (
    <div className="bg-slate-50 min-h-screen py-14">
      <div className="max-w-2xl mx-auto px-4 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <Award className="w-6 h-6 text-[#13A89E]" />
            <h1 className="text-2xl font-bold text-[#0B2545] font-display">التحقق من صحة الشهادات المعتمدة</h1>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) verify(code);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              required
              placeholder="أدخل رقم الشهادة (GD-2026-001) أو اسم صاحب الشهادة"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="flex-1 px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-mono-num focus:border-[#13A89E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-[#0B2545] hover:bg-[#13A89E] disabled:opacity-60 text-white rounded-xl text-sm font-semibold transition-colors"
            >
              {loading ? 'جارٍ البحث...' : 'تحقق'}
            </button>
          </form>

          {err && <p className="text-sm text-rose-600 font-semibold">{err}</p>}

          {matches.length > 0 && (
            <div className="space-y-3">
              <p className="text-sm font-bold text-[#0B2545]">
                تم العثور على {matches.length} شهادات مطابقة — اختر الشهادة لعرضها:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {matches.map((m) => (
                  <button
                    key={m.certificate_number}
                    type="button"
                    onClick={() => {
                      setCode(m.certificate_number);
                      verify(m.certificate_number);
                    }}
                    className="text-start p-4 rounded-xl border border-slate-200 hover:border-[#13A89E] hover:bg-[#13A89E]/5 transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-[#0B2545]">{m.recipient_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                          m.valid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {m.statusLabel}
                      </span>
                    </div>
                    <p className="text-xs font-mono-num font-bold text-[#0E877F]">{m.certificate_number}</p>
                    <p className="text-xs text-slate-600 line-clamp-1">{m.course_title}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {data?.certificate && (
            <div className="space-y-4">
              <div className={`border rounded-2xl p-4 flex items-center justify-between gap-3 ${data.valid ? 'border-emerald-200 bg-emerald-50/70' : 'border-rose-200 bg-rose-50/70'}`}>
                <p className={`inline-flex items-center gap-1.5 font-bold text-sm ${data.valid ? 'text-emerald-800' : 'text-rose-800'}`}>
                  <ShieldCheck className="w-5 h-5" />
                  <span>{data.valid ? 'شهادة رسمية صالحة وموثقة ✓' : 'هذه الشهادة موقوفة أو ملغاة'}</span>
                </p>
                <span className={`px-3 py-1 rounded-lg text-xs font-bold ${data.valid ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>
                  {data.valid ? 'سارية' : 'موقوفة'}
                </span>
              </div>
              <CertificateView cert={data.certificate} qrDataUrl={data.qrDataUrl || ''} compactActions={!data.valid} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
