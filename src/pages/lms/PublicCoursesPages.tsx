import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  GraduationCap,
  Lock,
  MapPin,
  PlayCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Upload,
  User,
  Users,
  Video,
  XCircle
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';
import {
  EGYPT_GOVERNORATES,
  type LmsCourse,
  type LmsFormField,
  deliveryModeLabel,
  downloadCertificatePdf,
  getEmbedVideoUrl,
  levelLabel,
  portalStatusLabel,
  regStatusLabel,
  splitLines
} from '../../lib/lmsTypes';
import { CourseCoverVisual } from './StudentCoursesPage';

function statusTextColor(status?: string): string {
  if (status === 'open' || status === 'accepted' || status === 'completed') return 'text-emerald-700';
  if (status === 'upcoming' || status === 'pending' || status === 'new') return 'text-blue-700';
  if (status === 'waitlist') return 'text-amber-700';
  if (status === 'closed' || status === 'rejected' || status === 'revoked') return 'text-rose-700';
  return 'text-slate-600';
}

// ============================================================================
// 1. PUBLIC TRAINING CATALOG PAGE (/training & /courses)
// ============================================================================
export const PublicTrainingCatalogPage: React.FC = () => {
  const { lang, t, navigate } = useApp();
  const [items, setItems] = useState<LmsCourse[]>([]);
  const [tracks, setTracks] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [mode, setMode] = useState('all');
  const [level, setLevel] = useState('all');
  const [status, setStatus] = useState('all');
  const [track, setTrack] = useState('all');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({
      page: String(page),
      pageSize: '9',
      ...(q.trim() ? { q: q.trim() } : {}),
      ...(mode !== 'all' ? { mode } : {}),
      ...(level !== 'all' ? { level } : {}),
      ...(status !== 'all' ? { status } : {}),
      ...(track !== 'all' ? { track } : {})
    });
    apiFetch(`/api/lms/public/courses?${params.toString()}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t('تعذر تحميل البرامج التدريبية', 'Failed to load courses'));
        if (!active) return;
        setItems(data.items || []);
        setTracks(data.tracks || []);
        setTotal(Number(data.total || 0));
        setTotalPages(Math.max(1, Number(data.totalPages || 1)));
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, q, mode, level, status, track, t]);

  const resetFilters = () => {
    setQ('');
    setMode('all');
    setLevel('all');
    setStatus('all');
    setTrack('all');
    setPage(1);
  };

  const hasFilters = Boolean(q.trim() || mode !== 'all' || level !== 'all' || status !== 'all' || track !== 'all');
  const BackArrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="bg-slate-50 min-h-screen">
      {/* Executive Hero Band */}
      <section className="bg-[#0a192f] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-8">
            <div className="max-w-3xl space-y-4">
              <p className="text-xs font-semibold tracking-wide text-sky-300 uppercase">
                {t('أكاديمية التدريب والتأهيل الرقمي · مبادرة جيل رقمي آمن', 'Training & Qualification Portal · Safe Digital Generation')}
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-display font-bold leading-tight text-white">
                {t('البرامج والدورات التدريبية المتاحة', 'Available Training Programs & Courses')}
              </h1>
              <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-2xl">
                {t(
                  'تصفح البرامج التدريبية المعتمدة داخل مبادرة جيل رقمي آمن، راجع شروط التقديم والمنهج الدراسي لكل دورة، وقدّم إلكترونياً لمتابعة رحلتك التدريبية عبر بوابة المتدرب.',
                  'Explore official Safe Digital Generation programs, review eligibility and curriculum outlines, apply online, and track your learning journey in the Trainee Portal.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href="/student-portal"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/student-portal');
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
              >
                <GraduationCap className="w-4 h-4" />
                <span>{t('دخول بوابة المتدرب', 'Trainee Portal')}</span>
              </a>
              <a
                href="/registration-status"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/registration-status');
                }}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-600 hover:border-slate-400 text-slate-100 text-sm font-medium transition-colors"
              >
                <Search className="w-4 h-4" />
                <span>{t('الاستعلام عن طلب', 'Track Application')}</span>
              </a>
              <a
                href="/verify-certificate"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/verify-certificate');
                }}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-medium transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t('التحقق من شهادة', 'Verify Certificate')}</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-10">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder={t('ابحث باسم الدورة أو المدرب أو المجال...', 'Search by title, trainer, or track...')}
                className="w-full ps-10 pe-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600 bg-slate-50/60 focus:bg-white"
              />
            </div>

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:border-blue-600"
              aria-label={t('حالة التسجيل', 'Registration Status')}
            >
              <option value="all">{t('كل حالات التسجيل', 'All Statuses')}</option>
              <option value="open">{t('مفتوح للتقديم', 'Open')}</option>
              <option value="upcoming">{t('قريباً', 'Upcoming')}</option>
              <option value="closed">{t('مغلق', 'Closed')}</option>
              <option value="completed">{t('منتهية', 'Completed')}</option>
            </select>

            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:border-blue-600"
              aria-label={t('نظام التدريب', 'Delivery Mode')}
            >
              <option value="all">{t('كل أنظمة التدريب', 'All Modes')}</option>
              <option value="online">{t('أونلاين (عن بُعد)', 'Online')}</option>
              <option value="onsite">{t('حضوري', 'In-Person')}</option>
              <option value="hybrid">{t('هجين', 'Hybrid')}</option>
            </select>

            <select
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:border-blue-600"
              aria-label={t('المستوى', 'Level')}
            >
              <option value="all">{t('كل المستويات', 'All Levels')}</option>
              <option value="beginner">{t('تأسيسي / مبتدئ', 'Foundational')}</option>
              <option value="intermediate">{t('متوسط', 'Intermediate')}</option>
              <option value="advanced">{t('متقدم', 'Advanced')}</option>
              <option value="executive">{t('قيادي / تنفيذي', 'Executive')}</option>
            </select>

            <select
              value={track}
              onChange={(e) => {
                setTrack(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:border-blue-600"
              aria-label={t('المسار التدريبي', 'Track')}
            >
              <option value="all">{t('كل المسارات', 'All Tracks')}</option>
              {tracks.map((tr) => (
                <option key={tr} value={tr}>
                  {tr}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 mt-3.5 pt-3 border-t border-slate-100 text-xs text-slate-500">
            <span>
              {t(`إجمالي البرامج المعروضة: ${total}`, `Showing ${total} program${total === 1 ? '' : 's'}`)}
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-blue-700 hover:text-blue-900 font-semibold"
              >
                {t('إعادة ضبط الفلاتر', 'Reset filters')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Catalog Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm mb-6">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="bg-white border border-slate-200 rounded-2xl overflow-hidden animate-pulse">
                <div className="h-48 bg-slate-200" />
                <div className="p-5 space-y-3">
                  <div className="h-4 bg-slate-200 rounded w-1/3" />
                  <div className="h-5 bg-slate-200 rounded w-4/5" />
                  <div className="h-4 bg-slate-100 rounded w-full" />
                  <div className="h-10 bg-slate-100 rounded-xl mt-4" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center max-w-2xl mx-auto space-y-4">
            <BookOpen className="w-10 h-10 text-slate-400 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900 font-display">
              {hasFilters
                ? t('لا توجد برامج مطابقة لخيارات البحث الحالية', 'No programs match your current filters')
                : t('لا توجد برامج تدريبية منشورة حالياً', 'No published training programs yet')}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {hasFilters
                ? t('جرّب تعديل كلمات البحث أو مسح الفلاتر لاستعراض جميع الدورات المتاحة.', 'Try clearing filters or using broader keywords.')
                : t(
                    'ستظهر البرامج التدريبية المعتمدة هنا فور نشرها من لوحة إدارة التدريب. إذا كنت مسجلاً مسبقاً يمكنك الدخول إلى بوابة المتدرب مباشرة.',
                    'Published programs will appear here as soon as they are released by the training administration.'
                  )}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {hasFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
                >
                  {t('عرض الكل', 'Show All')}
                </button>
              ) : (
                <a
                  href="/student-portal"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/student-portal');
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#0a192f] hover:bg-slate-800 text-white text-sm font-semibold"
                >
                  {t('الانتقال لبوابة المتدرب', 'Go to Trainee Portal')}
                </a>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((course) => {
                const title = lang === 'en' && course.title_en ? course.title_en : course.title_ar;
                const summary =
                  (lang === 'en' && course.summary_en ? course.summary_en : course.summary_ar) ||
                  course.description_ar ||
                  '';
                const seatsTotal = Number(course.seats_total || 0);
                const seatsTaken = Number(course.seats_taken || course.enrolled_count || 0);
                const seatsLeft = seatsTotal > 0 ? Math.max(0, seatsTotal - seatsTaken) : null;
                const canApply = course.registration_status === 'open';

                return (
                  <article
                    key={course.id}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
                  >
                    <a
                      href={`/courses/${course.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/courses/${course.id}`);
                      }}
                      className="block h-48 overflow-hidden bg-[#0a192f]"
                    >
                      <CourseCoverVisual
                        src={course.cover_image}
                        title={title}
                        className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
                      />
                    </a>

                    <div className="p-5 flex-1 flex flex-col">
                      <div className="flex items-center justify-between gap-2 text-xs mb-2">
                        <span className="font-semibold text-blue-700 truncate">
                          {course.track || t('برنامج تدريبي', 'Training Program')}
                        </span>
                        <span className={`inline-flex items-center font-semibold shrink-0 ${statusTextColor(course.registration_status)}`}>
                          {regStatusLabel(course.registration_status, lang)}
                        </span>
                      </div>

                      <h2 className="text-lg font-display font-bold text-slate-950 leading-snug mb-2 line-clamp-2">
                        <a
                          href={`/courses/${course.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(`/courses/${course.id}`);
                          }}
                          className="hover:text-blue-700 transition-colors"
                        >
                          {title}
                        </a>
                      </h2>

                      {summary && (
                        <p className="text-sm text-slate-600 leading-relaxed line-clamp-2 mb-4">
                          {summary}
                        </p>
                      )}

                      <dl className="mt-auto pt-3.5 border-t border-slate-100 space-y-2 text-xs text-slate-600">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="inline-flex items-center gap-1.5 text-slate-500">
                            <User className="w-3.5 h-3.5" />
                            <span>{t('المدرب', 'Trainer')}</span>
                          </dt>
                          <dd className="font-medium text-slate-900 truncate max-w-[60%]">
                            {course.trainer_name || t('هيئة التدريب المعتمدة', 'Certified Faculty')}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <dt className="inline-flex items-center gap-1.5 text-slate-500">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>{t('البداية', 'Starts')}</span>
                          </dt>
                          <dd className="font-medium text-slate-900 font-mono-num">
                            {course.start_date || t('يُحدد لاحقاً', 'TBA')}
                          </dd>
                        </div>

                        <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-slate-500 pt-1">
                          <span>{deliveryModeLabel(course.delivery_mode, lang)}</span>
                          <span>·</span>
                          <span>{levelLabel(course.level, lang)}</span>
                          {course.hours ? (
                            <>
                              <span>·</span>
                              <span className="font-mono-num">
                                {course.hours} {t('ساعة', 'hrs')}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </dl>

                      <div className="grid grid-cols-2 gap-2.5 mt-5">
                        <a
                          href={`/courses/${course.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(`/courses/${course.id}`);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 hover:border-slate-400 text-slate-800 text-xs font-semibold transition-colors"
                        >
                          <span>{t('تفاصيل الدورة', 'Details')}</span>
                        </a>
                        {canApply ? (
                          <a
                            href={`/courses/${course.id}/register`}
                            onClick={(e) => {
                              e.preventDefault();
                              navigate(`/courses/${course.id}/register`);
                            }}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                          >
                            <span>{t('التقدم الآن', 'Apply Now')}</span>
                            <BackArrow className="w-3.5 h-3.5" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center justify-center px-3 py-2.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-medium">
                            {regStatusLabel(course.registration_status, lang)}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-10">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 disabled:opacity-40 hover:border-slate-400"
                >
                  {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                  <span>{t('السابق', 'Previous')}</span>
                </button>
                <span className="px-4 py-2 text-sm text-slate-600 font-mono-num">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 disabled:opacity-40 hover:border-slate-400"
                >
                  <span>{t('التالي', 'Next')}</span>
                  {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};

// ============================================================================
// 2. PUBLIC COURSE DETAIL PAGE (/courses/:id)
// ============================================================================
export const PublicCourseDetailPage: React.FC<{ courseId: number }> = ({ courseId }) => {
  const { lang, t, navigate } = useApp();
  const [course, setCourse] = useState<LmsCourse | null>(null);
  const [modules, setModules] = useState<any[]>([]);
  const [instructor, setInstructor] = useState<any>(null);
  const [previewLesson, setPreviewLesson] = useState<any>(null);
  const [evalSummary, setEvalSummary] = useState<{
    total_count: number;
    avg_rating: number;
    avg_instructor_rating: number;
    avg_content_rating: number;
  } | null>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiFetch(`/api/lms/public/courses/${courseId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t('تعذر تحميل تفاصيل الدورة', 'Course not found'));
        if (!active) return;
        setCourse(data.course);
        setModules(data.modules || []);
        setInstructor(data.instructor || null);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    apiFetch(`/api/lms/public/courses/${courseId}/evaluations`)
      .then((r) => (r.ok ? r.json() : null))
      .then((ev) => {
        if (!active || !ev) return;
        if (ev.summary) setEvalSummary(ev.summary);
        if (Array.isArray(ev.reviews)) setReviews(ev.reviews);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [courseId, t]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-sm text-slate-600">
        {t('جارٍ تحميل تفاصيل البرنامج التدريبي...', 'Loading program details...')}
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900 font-display">{error || t('الدورة غير موجودة', 'Course not found')}</h1>
        <button
          type="button"
          onClick={() => navigate('/training')}
          className="px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold"
        >
          {t('العودة لدليل الدورات', 'Back to Training Catalog')}
        </button>
      </div>
    );
  }

  const title = lang === 'en' && course.title_en ? course.title_en : course.title_ar;
  const objectives = splitLines(course.objectives_ar);
  const syllabus = splitLines(course.syllabus_ar);
  const audience = splitLines(course.target_audience_ar);
  const prerequisites = splitLines(course.prerequisites_ar);
  const qualifications = splitLines(course.qualifications_ar);
  const requiredDocs = splitLines(course.required_docs_ar);
  const passReqs = splitLines(course.pass_requirements_ar);
  const seatsTotal = Number(course.seats_total || 0);
  const seatsTaken = Number(course.seats_taken || course.enrolled_count || 0);
  const seatsLeft = seatsTotal > 0 ? Math.max(0, seatsTotal - seatsTaken) : null;
  const canApply = course.registration_status === 'open';
  const embedPreview = previewLesson ? getEmbedVideoUrl(previewLesson.video_url) : null;

  return (
    <div className="bg-slate-50 min-h-screen pb-16">
      {/* Top Hero */}
      <section className="bg-[#0a192f] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="flex items-center gap-2 text-xs text-slate-300 mb-5">
            <a
              href="/training"
              onClick={(e) => {
                e.preventDefault();
                navigate('/training');
              }}
              className="hover:text-white transition-colors"
            >
              {t('البرامج التدريبية', 'Training Catalog')}
            </a>
            <span>/</span>
            <span className="text-sky-300 truncate">{title}</span>
          </div>

          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-semibold text-sky-300 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{course.organizer_ar || t('مبادرة جيل رقمي آمن', 'Safe Digital Generation')}</span>
              {course.track && (
                <>
                  <span>·</span>
                  <span>{course.track}</span>
                </>
              )}
              <span>·</span>
              <span>{levelLabel(course.level, lang)}</span>
              <span>·</span>
              <span>{regStatusLabel(course.registration_status, lang)}</span>
            </p>
            <h1 className="text-2xl sm:text-4xl font-display font-bold leading-tight text-white">
              {title}
            </h1>
            {course.summary_ar && (
              <p className="text-slate-300 text-base leading-relaxed">
                {lang === 'en' && course.summary_en ? course.summary_en : course.summary_ar}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Column */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="aspect-[16/9] bg-[#0a192f]">
              <CourseCoverVisual
                src={course.cover_image}
                title={title}
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          {course.description_ar && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h2 className="text-lg font-display font-bold text-slate-950">
                {t('نبذة عن البرنامج التدريبي', 'Program Overview')}
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {lang === 'en' && course.description_en ? course.description_en : course.description_ar}
              </p>
            </section>
          )}

          {objectives.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h2 className="text-lg font-display font-bold text-slate-950">
                {t('أهداف البرنامج', 'Program Objectives')}
              </h2>
              <ul className="space-y-2.5 text-sm text-slate-700">
                {objectives.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {syllabus.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h2 className="text-lg font-display font-bold text-slate-950">
                {t('محاور التدريب الرئيسية', 'Key Training Topics')}
              </h2>
              <ol className="space-y-2 text-sm text-slate-700 list-decimal list-inside">
                {syllabus.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Curriculum Outline */}
          {modules.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-display font-bold text-slate-950">
                  {t('المنهج التدريبي والوحدات', 'Curriculum Outline')}
                </h2>
                <span className="text-xs text-slate-500 font-mono-num">
                  {t(`${modules.length} وحدات · ${course.lessons_count || 0} درس`, `${modules.length} modules · ${course.lessons_count || 0} lessons`)}
                </span>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {modules.map((mod, mIdx) => (
                  <div key={mod.id} className="bg-white">
                    <div className="px-4 py-3 bg-slate-50 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-blue-700 font-mono-num">
                          {t(`الوحدة ${mIdx + 1}`, `Module ${mIdx + 1}`)}
                        </p>
                        <h3 className="text-sm font-bold text-slate-900">{mod.title_ar}</h3>
                      </div>
                      <span className="text-xs text-slate-500 font-mono-num shrink-0">
                        {t(`${(mod.lessons || []).length} درس`, `${(mod.lessons || []).length} lessons`)}
                      </span>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {(mod.lessons || []).map((les: any) => (
                        <li key={les.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {les.is_free_preview ? (
                              <PlayCircle className="w-4 h-4 text-blue-700 shrink-0" />
                            ) : (
                              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className="text-slate-800 truncate">{les.title_ar}</span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 text-xs">
                            {les.duration_minutes ? (
                              <span className="text-slate-500 font-mono-num">
                                {les.duration_minutes} {t('د', 'm')}
                              </span>
                            ) : null}
                            {les.is_free_preview ? (
                              <button
                                type="button"
                                onClick={() => setPreviewLesson(les)}
                                className="text-blue-700 hover:underline font-semibold"
                              >
                                {t('معاينة', 'Preview')}
                              </button>
                            ) : (
                              <span className="text-slate-400">{t('للمقبولين', 'Enrolled')}</span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Eligibility, Requirements, Docs */}
          {(audience.length > 0 || prerequisites.length > 0 || qualifications.length > 0 || requiredDocs.length > 0 || passReqs.length > 0) && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              {audience.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-950">{t('الفئة المستهدفة', 'Target Audience')}</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                    {audience.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
              )}
              {qualifications.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-950">{t('شروط التقديم والمؤهلات', 'Eligibility & Qualifications')}</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                    {qualifications.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
              )}
              {prerequisites.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-950">{t('المتطلبات المسبقة', 'Prerequisites')}</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                    {prerequisites.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
              )}
              {requiredDocs.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-slate-950">{t('المستندات المطلوبة', 'Required Documents')}</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                    {requiredDocs.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
              )}
              {passReqs.length > 0 && (
                <div className="space-y-2 md:col-span-2 pt-3 border-t border-slate-100">
                  <h3 className="text-sm font-bold text-slate-950">{t('متطلبات الاجتياز والشهادة', 'Completion & Certification')}</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                    {passReqs.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Instructor Card */}
          {(instructor || course.trainer_name) && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h2 className="text-lg font-display font-bold text-slate-950">{t('المدرب المسؤول', 'Lead Instructor')}</h2>
              <div className="flex items-start gap-4">
                {instructor?.avatar_url ? (
                  <img
                    src={instructor.avatar_url}
                    alt={instructor.full_name}
                    className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-[#0a192f] text-white flex items-center justify-center shrink-0">
                    <User className="w-7 h-7 text-sky-300" />
                  </div>
                )}
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-950">
                    {instructor?.full_name || course.trainer_name}
                  </h3>
                  {(instructor?.title_ar || instructor?.specialization) && (
                    <p className="text-xs font-medium text-blue-700">
                      {[instructor.title_ar, instructor.specialization].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {instructor?.qualifications && (
                    <p className="text-sm text-slate-600">{instructor.qualifications}</p>
                  )}
                  {instructor?.experience_summary && (
                    <p className="text-sm text-slate-600 leading-relaxed">{instructor.experience_summary}</p>
                  )}
                </div>
              </div>
            </section>
          )}
          {/* Course Evaluations & Trainee Feedback */}
          {evalSummary && evalSummary.total_count > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-950">
                    {t('تقييمات المتدربين', 'Trainee Evaluations')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {t(`بناءً على ${evalSummary.total_count} تقييم معتمد من المتدربين`, `Based on ${evalSummary.total_count} verified evaluations`)}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                    <span className="text-base font-extrabold text-slate-950 tabular-nums">{evalSummary.avg_rating}</span>
                    <span className="text-slate-500">/ 5</span>
                  </div>
                  <div className="hidden sm:flex items-center gap-3 text-slate-600 tabular-nums">
                    <span>{t('المدرب:', 'Instructor:')} <strong className="text-slate-950">{evalSummary.avg_instructor_rating}</strong></span>
                    <span>{t('المحتوى:', 'Content:')} <strong className="text-slate-950">{evalSummary.avg_content_rating}</strong></span>
                  </div>
                </div>
              </div>

              {reviews.length > 0 && (
                <div className="divide-y divide-slate-100">
                  {reviews.map((rev: any) => (
                    <div key={rev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-bold text-slate-900">{rev.trainee_name || t('متدرب بالمبادرة', 'Trainee')}</span>
                        <div className="flex items-center gap-0.5" dir="ltr">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-3.5 h-3.5 ${n <= Number(rev.rating || 0) ? 'fill-amber-400 text-amber-500' : 'text-slate-200'}`}
                            />
                          ))}
                        </div>
                      </div>
                      {rev.feedback_ar && (
                        <p className="text-sm text-slate-700 leading-relaxed">{rev.feedback_ar}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Sticky Sidebar */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">{t('حالة التقديم', 'Status')}</span>
              <span className={`inline-flex items-center text-sm font-bold ${statusTextColor(course.registration_status)}`}>
                {regStatusLabel(course.registration_status, lang)}
              </span>
            </div>

            {Number(course.allow_public_registration ?? 1) === 0 && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                {t('هذا البرنامج مخصص لأعضاء مبادرة جيل رقمي آمن المعتمدين فقط.', 'Restricted to verified initiative members.')}
              </p>
            )}

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 inline-flex items-center gap-2"><Calendar className="w-4 h-4" />{t('تاريخ البداية', 'Start Date')}</dt>
                <dd className="font-semibold text-slate-900 font-mono-num">{course.start_date || '—'}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 inline-flex items-center gap-2"><Calendar className="w-4 h-4" />{t('تاريخ النهاية', 'End Date')}</dt>
                <dd className="font-semibold text-slate-900 font-mono-num">{course.end_date || '—'}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 inline-flex items-center gap-2"><Clock className="w-4 h-4" />{t('المدة / الساعات', 'Duration')}</dt>
                <dd className="font-semibold text-slate-900">
                  {[course.duration_text, course.hours ? `${course.hours} ${t('ساعة', 'hrs')}` : ''].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 inline-flex items-center gap-2"><Video className="w-4 h-4" />{t('نظام التدريب', 'Mode')}</dt>
                <dd className="font-semibold text-slate-900">{deliveryModeLabel(course.delivery_mode, lang)}</dd>
              </div>
              {course.location && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 inline-flex items-center gap-2"><MapPin className="w-4 h-4" />{t('المقر', 'Location')}</dt>
                  <dd className="font-semibold text-slate-900 text-end">{course.location}</dd>
                </div>
              )}
              {course.sessions_count ? (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 inline-flex items-center gap-2"><BookOpen className="w-4 h-4" />{t('عدد الجلسات', 'Sessions')}</dt>
                  <dd className="font-semibold text-slate-900 font-mono-num">{course.sessions_count}</dd>
                </div>
              ) : null}
              {course.registration_deadline && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 inline-flex items-center gap-2"><Clock className="w-4 h-4" />{t('آخر موعد للتقديم', 'Deadline')}</dt>
                  <dd className="font-semibold text-rose-700 font-mono-num">{course.registration_deadline}</dd>
                </div>
              )}
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 inline-flex items-center gap-2"><Award className="w-4 h-4" />{t('درجة الاجتياز', 'Pass Score')}</dt>
                <dd className="font-semibold text-slate-900 font-mono-num">
                  {course.pass_score_percent || 60}% · {t('حضور', 'Attendance')} {course.min_attendance_percent || 70}%
                </dd>
              </div>
            </dl>

            <div className="space-y-2.5 pt-2">
              {canApply ? (
                <a
                  href={`/courses/${course.id}/register`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/courses/${course.id}/register`);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
                >
                  <span>{t('التقدم الآن للبرنامج', 'Apply Now')}</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full px-5 py-3 rounded-xl bg-slate-100 text-slate-500 text-sm font-semibold cursor-not-allowed"
                >
                  {regStatusLabel(course.registration_status, lang)}
                </button>
              )}

              <a
                href="/student-portal"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/student-portal');
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:border-slate-400 text-slate-800 text-xs font-semibold transition-colors"
              >
                <GraduationCap className="w-4 h-4" />
                <span>{t('مقبول بالفعل؟ ادخل بوابة المتدرب', 'Already enrolled? Open Portal')}</span>
              </a>
            </div>
          </div>
        </aside>
      </div>

      {/* Free Preview Modal */}
      {previewLesson && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4" onClick={() => setPreviewLesson(null)}>
          <div className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden border border-slate-200" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-blue-700">{t('معاينة مجانية', 'Free Preview')}</p>
                <h3 className="text-base font-bold text-slate-950">{previewLesson.title_ar}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewLesson(null)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200"
              >
                {t('إغلاق', 'Close')}
              </button>
            </div>
            <div className="p-5 space-y-4">
              {embedPreview ? (
                <iframe
                  src={embedPreview}
                  title={previewLesson.title_ar}
                  className="w-full aspect-video rounded-xl border border-slate-200"
                  allowFullScreen
                />
              ) : previewLesson.video_url && previewLesson.video_url.startsWith('/uploads/') ? (
                <video src={previewLesson.video_url} controls className="w-full aspect-video rounded-xl bg-black" />
              ) : null}
              {previewLesson.content_ar && (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{previewLesson.content_ar}</p>
              )}
              {!previewLesson.video_url && !previewLesson.content_ar && (
                <p className="text-sm text-slate-500 text-center py-6">{previewLesson.summary_ar || t('لا يوجد محتوى معاينة إضافي لهذا الدرس.', 'No preview body available.')}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. PUBLIC COURSE REGISTRATION PAGE (/courses/:id/register)
// ============================================================================
export const PublicCourseRegisterPage: React.FC<{ courseId: number }> = ({ courseId }) => {
  const { lang, t, navigate, user } = useApp();
  const [course, setCourse] = useState<LmsCourse | null>(null);
  const [formFields, setFormFields] = useState<LmsFormField[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedCode, setSubmittedCode] = useState('');

  const [form, setForm] = useState({
    full_name: user?.name || '',
    national_id: '',
    gender: '',
    birth_date: '',
    age: '',
    phone: '',
    whatsapp: '',
    email: user?.email || '',
    governorate: '',
    qualification: '',
    job_title: '',
    organization: '',
    specialization: '',
    experiences: '',
    motivation: '',
    member_number: '',
    agreed_terms: false
  });
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);

  useEffect(() => {
    let active = true;
    apiFetch(`/api/lms/public/courses/${courseId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t('تعذر تحميل استمارة التقديم', 'Unable to load form'));
        if (!active) return;
        setCourse(data.course);
        setFormFields(data.formFields || []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [courseId, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        fd.append(k, typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v));
      });
      fd.append('custom_answers', JSON.stringify(customAnswers));
      files.forEach((file) => fd.append('files', file));

      const res = await apiFetch(`/api/lms/public/courses/${courseId}/apply`, {
        method: 'POST',
        body: fd
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('تعذر إرسال الطلب', 'Submission failed'));
      }
      setSubmittedCode(data.application_number || String(data.registration_id));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-600">
        {t('جارٍ تجهيز استمارة الالتحاق...', 'Preparing application form...')}
      </div>
    );
  }

  if (!course) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">{error || t('الدورة غير متاحة', 'Course unavailable')}</h1>
        <button
          type="button"
          onClick={() => navigate('/training')}
          className="px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold"
        >
          {t('العودة للبرامج', 'Back to Catalog')}
        </button>
      </div>
    );
  }

  if (submittedCode) {
    return (
      <section className="max-w-2xl mx-auto px-4 py-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-display font-bold text-slate-950">
            {t('تم استلام طلب الالتحاق بنجاح', 'Application Submitted Successfully')}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {t(
              `تم تسجيل طلبك للالتحاق ببرنامج "${course.title_ar}". يرجى الاحتفاظ برقم الطلب التالي لمتابعة حالة المراجعة والقبول.`,
              `Your application for "${course.title_en || course.title_ar}" has been recorded. Keep your tracking code below.`
            )}
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded-xl py-4 px-6">
            <p className="text-xs text-slate-500 mb-1">{t('رقم متابعة الطلب', 'Application Tracking Number')}</p>
            <p className="text-2xl font-mono-num font-bold text-[#0a192f] select-all">{submittedCode}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/registration-status`)}
              className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
            >
              {t('الاستعلام عن حالة الطلب', 'Track Status')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/student-portal')}
              className="px-5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-400 text-slate-800 text-sm font-semibold"
            >
              {t('فتح بوابة المتدرب', 'Open Trainee Portal')}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const inputCls =
    'w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-600';

  return (
    <div className="bg-slate-50 min-h-screen pb-16">
      <section className="bg-[#0a192f] text-white border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-2">
          <a
            href={`/courses/${course.id}`}
            onClick={(e) => {
              e.preventDefault();
              navigate(`/courses/${course.id}`);
            }}
            className="text-xs text-sky-300 hover:underline inline-block"
          >
            {t('← العودة لتفاصيل الدورة', '← Back to Course Details')}
          </a>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">
            {t('استمارة الالتحاق بالبرنامج التدريبي', 'Program Application Form')}
          </h1>
          <p className="text-sm text-slate-300">
            {lang === 'en' && course.title_en ? course.title_en : course.title_ar}
            {course.start_date ? ` · ${t('يبدأ في', 'Starts')} ${course.start_date}` : ''}
          </p>
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 mt-8">
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-8">
          {error && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
              {error}
            </div>
          )}

          {/* Base Personal Info */}
          <div className="space-y-4">
            <h2 className="text-base font-display font-bold text-slate-950 pb-2 border-b border-slate-100">
              {t('أولاً: البيانات الشخصية والتواصل', '1. Personal & Contact Information')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('الاسم رباعي بالكامل', 'Full Name')} <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('البريد الإلكتروني', 'Email Address')} <span className="text-rose-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('رقم الهاتف', 'Phone Number')} <span className="text-rose-600">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('رقم واتساب', 'WhatsApp Number')}
                </label>
                <input
                  type="tel"
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('الرقم القومي', 'National ID')}
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={form.national_id}
                  onChange={(e) => setForm({ ...form, national_id: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('النوع', 'Gender')}
                </label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className={inputCls}
                >
                  <option value="">{t('اختر...', 'Select...')}</option>
                  <option value="ذكر">{t('ذكر', 'Male')}</option>
                  <option value="أنثى">{t('أنثى', 'Female')}</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('تاريخ الميلاد', 'Birth Date')}
                  </label>
                  <input
                    type="date"
                    value={form.birth_date}
                    onChange={(e) => setForm({ ...form, birth_date: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('السن', 'Age')}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={99}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('المحافظة', 'Governorate')}
                </label>
                <select
                  value={form.governorate}
                  onChange={(e) => setForm({ ...form, governorate: e.target.value })}
                  className={inputCls}
                >
                  <option value="">{t('اختر المحافظة...', 'Select governorate...')}</option>
                  {EGYPT_GOVERNORATES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t(
                    Number(course.allow_public_registration ?? 1) === 0
                      ? 'رقم عضوية مبادرة جيل رقمي آمن (إلزامي)'
                      : 'رقم عضوية مبادرة جيل رقمي آمن (إن وجد)',
                    'Initiative Membership Number'
                  )}
                  {Number(course.allow_public_registration ?? 1) === 0 && <span className="text-rose-600"> *</span>}
                </label>
                <input
                  type="text"
                  required={Number(course.allow_public_registration ?? 1) === 0}
                  placeholder="000001"
                  value={form.member_number}
                  onChange={(e) => setForm({ ...form, member_number: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* Academic & Professional */}
          <div className="space-y-4">
            <h2 className="text-base font-display font-bold text-slate-950 pb-2 border-b border-slate-100">
              {t('ثانياً: المؤهلات العلمية والخبرة العملية', '2. Academic & Professional Background')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('المؤهل الدراسي', 'Qualification')}</label>
                <input type="text" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('التخصص', 'Specialization')}</label>
                <input type="text" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('الوظيفة الحالية', 'Job Title')}</label>
                <input type="text" value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('جهة العمل / الجامعة', 'Organization / University')}</label>
                <input type="text" value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} className={inputCls} />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('الخبرات السابقة', 'Previous Experience')}</label>
                <textarea rows={3} value={form.experiences} onChange={(e) => setForm({ ...form, experiences: e.target.value })} className={inputCls} />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('سبب الرغبة في الالتحاق بالبرنامج', 'Motivation for Applying')}</label>
                <textarea rows={3} value={form.motivation} onChange={(e) => setForm({ ...form, motivation: e.target.value })} className={inputCls} />
              </div>
            </div>
          </div>

          {/* Dynamic Course Custom Form Fields */}
          {formFields.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-base font-display font-bold text-slate-950 pb-2 border-b border-slate-100">
                {t('ثالثاً: بيانات إضافية خاصة بهذا البرنامج', '3. Program-Specific Questions')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {formFields.map((field) => {
                  const val = customAnswers[field.field_key] || '';
                  const setVal = (next: string) => setCustomAnswers((prev) => ({ ...prev, [field.field_key]: next }));
                  const label = lang === 'en' && field.label_en ? field.label_en : field.label_ar;
                  const fullSpan = field.field_type === 'textarea' || field.field_type === 'radio' || field.field_type === 'checkbox';

                  return (
                    <div key={field.id} className={fullSpan ? 'md:col-span-2' : ''}>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {label} {field.is_required ? <span className="text-rose-600">*</span> : null}
                      </label>
                      {field.field_type === 'textarea' ? (
                        <textarea
                          rows={3}
                          required={Boolean(field.is_required)}
                          placeholder={field.placeholder_ar || ''}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          className={inputCls}
                        />
                      ) : field.field_type === 'select' ? (
                        <select
                          required={Boolean(field.is_required)}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          className={inputCls}
                        >
                          <option value="">{t('اختر...', 'Select...')}</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : field.field_type === 'radio' ? (
                        <div className="flex flex-wrap gap-4 pt-1">
                          {(field.options || []).map((opt) => (
                            <label key={opt} className="inline-flex items-center gap-2 text-sm text-slate-700">
                              <input
                                type="radio"
                                name={`cf_${field.field_key}`}
                                required={Boolean(field.is_required)}
                                checked={val === opt}
                                onChange={() => setVal(opt)}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      ) : field.field_type === 'checkbox' ? (
                        <label className="inline-flex items-center gap-2 text-sm text-slate-700 pt-1">
                          <input
                            type="checkbox"
                            required={Boolean(field.is_required)}
                            checked={val === 'نعم'}
                            onChange={(e) => setVal(e.target.checked ? 'نعم' : '')}
                          />
                          <span>{field.placeholder_ar || t('نعم / أوافق', 'Yes')}</span>
                        </label>
                      ) : field.field_type === 'file' ? (
                        <p className="text-xs text-slate-500">
                          {t(`يرجى إرفاق هذا المستند في خانة المرفقات بالأسفل (الحد الأقصى ${field.max_file_mb || 10} ميجابايت).`, `Attach this file in the attachments section below (max ${field.max_file_mb || 10} MB).`)}
                        </p>
                      ) : (
                        <input
                          type={field.field_type}
                          required={Boolean(field.is_required)}
                          placeholder={field.placeholder_ar || ''}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          className={inputCls}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Attachments */}
          <div className="space-y-3">
            <h2 className="text-base font-display font-bold text-slate-950 pb-2 border-b border-slate-100">
              {t('المستندات والمرفقات (اختياري ما لم يُطلب أعلاه)', 'Supporting Documents')}
            </h2>
            <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-6 cursor-pointer bg-slate-50/70 transition-colors">
              <Upload className="w-6 h-6 text-slate-400" />
              <span className="text-sm font-medium text-slate-700">
                {t('اختر حتى 6 ملفات (PDF، صور، Word — بحد أقصى 10 ميجابايت للملف)', 'Select up to 6 files (PDF, images, Word — max 10 MB each)')}
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 6))}
                className="hidden"
              />
            </label>
            {files.length > 0 && (
              <ul className="space-y-1.5 text-xs text-slate-700">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="inline-flex items-center gap-2 truncate">
                      <FileText className="w-3.5 h-3.5 text-blue-700" />
                      {f.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-rose-600 hover:underline shrink-0"
                    >
                      {t('إزالة', 'Remove')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Consent */}
          <div className="pt-2 border-t border-slate-100 space-y-4">
            <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={form.agreed_terms}
                onChange={(e) => setForm({ ...form, agreed_terms: e.target.checked })}
                className="mt-1"
              />
              <span>
                {t(
                  'أقرّ بصحة جميع البيانات والمستندات المقدمة، وأوافق على سياسة الخصوصية وشروط المشاركة المعتمدة في مبادرة جيل رقمي آمن. كما أتفهم أن التقديم لا يُعد قبولاً نهائياً إلا بعد مراجعة إدارة التدريب.',
                  'I certify that all submitted information is accurate and agree to the privacy policy and training guidelines of Safe Digital Generation.'
                )}
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => navigate(`/courses/${course.id}`)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:border-slate-400"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-7 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {submitting ? t('جارٍ إرسال الطلب...', 'Submitting...') : t('إرسال طلب الالتحاق', 'Submit Application')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 4. REGISTRATION STATUS TRACKER (/registration-status)
// ============================================================================
export const RegistrationStatusPage: React.FC = () => {
  const { lang, t, navigate } = useApp();
  const [code, setCode] = useState('');
  const [contact, setContact] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ application: any; timeline: any[] } | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const qs = new URLSearchParams({ code: code.trim(), contact: contact.trim() });
      const res = await apiFetch(`/api/lms/public/registration-status?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر العثور على الطلب', 'Application not found'));
      setResult(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-14 space-y-8">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold text-blue-700">
          {t('مبادرة جيل رقمي آمن · إدارة القبول والتسجيل', 'Safe Digital Generation · Admissions')}
        </p>
        <h1 className="text-3xl font-display font-bold text-slate-950">
          {t('الاستعلام عن حالة طلب التدريب', 'Track Training Application Status')}
        </h1>
        <p className="text-sm text-slate-600">
          {t('أدخل رقم الطلب مع البريد الإلكتروني أو رقم الهاتف المسجل به لمتابعة حالة المراجعة.', 'Enter your application code together with your registered email or phone number.')}
        </p>
      </div>

      <form onSubmit={handleLookup} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('رقم الطلب', 'Application Code')}</label>
            <input
              type="text"
              required
              placeholder="TRN-2026-XXXXXX"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('البريد الإلكتروني أو الهاتف', 'Email or Phone')}</label>
            <input
              type="text"
              required
              placeholder="name@example.com"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#0a192f] hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-60"
        >
          {loading ? t('جارٍ البحث...', 'Checking...') : t('استعلام الآن', 'Check Status')}
        </button>
      </form>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
          {error}
        </div>
      )}

      {result && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <p className="text-xs font-mono-num text-slate-500">{result.application.application_number}</p>
              <h2 className="text-xl font-display font-bold text-slate-950">{result.application.course_title}</h2>
              <p className="text-sm text-slate-600">{result.application.full_name}</p>
            </div>
            <span className={`inline-flex items-center text-sm font-bold ${statusTextColor(result.application.status)}`}>
              {portalStatusLabel(result.application.status, lang)}
            </span>
          </div>

          {result.application.rejection_reason && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-sm text-rose-900">
              <strong className="block mb-1">{t('ملاحظة لجنة المراجعة:', 'Review Note:')}</strong>
              {result.application.rejection_reason}
            </div>
          )}

          {result.application.status === 'accepted' && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-emerald-900 font-medium">
                {t('مبارك! تم قبولك في البرنامج ويمكنك الدخول إلى بوابة المتدرب لمتابعة الدروس.', 'Congratulations! You have been accepted. Access your course in the Trainee Portal.')}
              </p>
              <button
                type="button"
                onClick={() => navigate('/student-portal')}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                {t('دخول بوابة المتدرب', 'Open Portal')}
              </button>
            </div>
          )}

          {result.timeline.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">{t('السجل الزمني للطلب', 'Application Timeline')}</h3>
              <ol className="space-y-3 border-s border-slate-200 ps-4">
                {result.timeline.map((ev, i) => (
                  <li key={i} className="space-y-0.5 text-sm">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className={`font-bold ${statusTextColor(ev.new_status)}`}>
                        {portalStatusLabel(ev.new_status, lang)}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 font-mono-num">{String(ev.created_at || '').slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    {ev.note && <p className="text-slate-700">{ev.note}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 5. PUBLIC CERTIFICATE VERIFICATION PAGE (/verify-certificate)
// ============================================================================
export const VerifyCertificatePage: React.FC = () => {
  const { t } = useApp();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<{ valid: boolean; revoked: boolean; certificate: any } | null>(null);

  const verify = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    setData(null);
    try {
      const res = await apiFetch(`/api/lms/public/verify-certificate/${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t('الشهادة غير موجودة', 'Certificate not found'));
      setData(json);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get('code');
    if (initial) {
      setCode(initial);
      verify(initial);
    }
  }, []);

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-14 space-y-8">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold text-blue-700">
          {t('نظام التوثيق الإلكتروني · مبادرة جيل رقمي آمن', 'Official Verification · Safe Digital Generation')}
        </p>
        <h1 className="text-3xl font-display font-bold text-slate-950">
          {t('التحقق من صحة الشهادات التدريبية', 'Verify Training Certificate')}
        </h1>
        <p className="text-sm text-slate-600">
          {t('أدخل رقم الشهادة أو رمز التحقق المطبوع عليها للتأكد من صحتها وسريانها مباشرة من قاعدة البيانات.', 'Enter the certificate number or QR token to verify authenticity directly.')}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          verify(code);
        }}
        className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          required
          placeholder="SDG-CERT-2026-XXXXX"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="flex-1 px-4 py-2.5 text-sm border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:border-blue-600"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold disabled:opacity-60 shrink-0"
        >
          {loading ? t('جارٍ التحقق...', 'Verifying...') : t('تحقق من الشهادة', 'Verify')}
        </button>
      </form>

      {error && (
        <div className="bg-white border border-rose-200 rounded-2xl p-6 flex items-start gap-3 text-rose-800">
          <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-bold mb-0.5">{t('تعذر توثيق الشهادة', 'Certificate Not Verified')}</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {data?.certificate && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              {data.valid ? (
                <ShieldCheck className="w-8 h-8 text-emerald-600 shrink-0" />
              ) : (
                <ShieldAlert className="w-8 h-8 text-rose-600 shrink-0" />
              )}
              <div>
                <p className={`text-sm font-bold ${data.valid ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {data.valid
                    ? t('شهادة معتمدة وصحيحة', 'Valid & Verified Certificate')
                    : data.revoked
                      ? t('شهادة ملغاة / مسحوبة', 'Revoked Certificate')
                      : t('شهادة غير سارية', 'Inactive Certificate')}
                </p>
                <p className="text-xs text-slate-500 font-mono-num">{data.certificate.certificate_number}</p>
              </div>
            </div>
            {data.certificate.qrDataUrl && (
              <img
                src={data.certificate.qrDataUrl}
                alt="QR"
                className="w-24 h-24 border border-slate-200 rounded-xl p-1"
              />
            )}
          </div>

          {data.revoked && data.certificate.revocation_reason && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-sm text-rose-900">
              <strong>{t('سبب الإلغاء:', 'Revocation Reason:')} </strong>
              {data.certificate.revocation_reason}
            </div>
          )}

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">{t('اسم الحاصل على الشهادة', 'Recipient')}</dt>
              <dd className="font-bold text-slate-950 mt-0.5">{data.certificate.recipient_name}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('البرنامج التدريبي', 'Training Program')}</dt>
              <dd className="font-bold text-slate-950 mt-0.5">{data.certificate.course_title}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('المدرب المسؤول', 'Instructor')}</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{data.certificate.trainer_name || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('تاريخ الإصدار', 'Issue Date')}</dt>
              <dd className="font-medium text-slate-900 font-mono-num mt-0.5">{data.certificate.issue_date || '—'}</dd>
            </div>
            {data.certificate.hours_count ? (
              <div>
                <dt className="text-xs text-slate-500">{t('عدد الساعات التدريبية', 'Hours')}</dt>
                <dd className="font-medium text-slate-900 font-mono-num mt-0.5">{data.certificate.hours_count}</dd>
              </div>
            ) : null}
            {data.certificate.grade_ar ? (
              <div>
                <dt className="text-xs text-slate-500">{t('التقدير', 'Grade')}</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{data.certificate.grade_ar}</dd>
              </div>
            ) : null}
          </dl>

          {data.valid && (
            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => downloadCertificatePdf(data.certificate)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0a192f] hover:bg-slate-800 text-white text-sm font-semibold"
              >
                <Download className="w-4 h-4" />
                <span>{t('تحميل نسخة PDF', 'Download PDF')}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
