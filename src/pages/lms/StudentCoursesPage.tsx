import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  LayoutGrid,
  List,
  PlayCircle,
  Search,
  User
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';
import { deliveryModeLabel, portalStatusLabel } from '../../lib/lmsTypes';
import { StudentPortalShell } from '../../components/lms/StudentPortalShell';

interface PortalCourseItem {
  enrollment_id?: number;
  registration_id?: number;
  course_id: number;
  portal_status: string;
  progress_percent: number;
  attendance_percent: number;
  last_lesson_id?: number;
  last_lesson_title?: string;
  enrolled_at?: string;
  title_ar: string;
  title_en?: string;
  summary_ar?: string;
  description_ar?: string;
  cover_image?: string;
  trainer_name?: string;
  organizer_ar?: string;
  start_date?: string;
  end_date?: string;
  duration_text?: string;
  hours?: number;
  sessions_count?: number;
  delivery_mode?: string;
  level?: string;
  track?: string;
  modules_count?: number;
  total_lessons?: number;
  completed_lessons?: number;
  total_assignments?: number;
  total_exams?: number;
  is_enrolled: number;
  application_number?: string;
  rejection_reason?: string;
}

const statusTextColor = (status: string) => {
  if (status === 'completed') return 'text-emerald-700 font-semibold';
  if (status === 'active' || status === 'accepted') return 'text-blue-700 font-semibold';
  if (status === 'waitlist') return 'text-amber-700 font-semibold';
  if (status === 'rejected') return 'text-red-700 font-semibold';
  return 'text-slate-600 font-semibold';
};

export const CourseCoverVisual: React.FC<{ src?: string; title: string; className?: string }> = ({
  src,
  title,
  className = 'w-full h-44'
}) => {
  if (src) {
    return (
      <img
        src={src}
        alt={title}
        loading="lazy"
        className={`${className} object-cover bg-slate-200`}
      />
    );
  }
  return (
    <div
      className={`${className} bg-[#0a192f] relative overflow-hidden flex flex-col justify-end p-5 text-white`}
      style={{
        backgroundImage:
          'linear-gradient(135deg, #0a192f 0%, #102a52 60%, #1d4ed8 100%)'
      }}
    >
      <div
        className="absolute inset-0 opacity-10 pointer-events-none"
        style={{
          backgroundImage:
            'repeating-linear-gradient(45deg, #ffffff 0, #ffffff 1px, transparent 1px, transparent 18px)'
        }}
      />
      <p className="relative z-10 text-[10px] tracking-widest uppercase text-sky-300 font-mono-num">
        SAFE DIGITAL GENERATION
      </p>
      <p className="relative z-10 text-base font-display font-bold leading-snug line-clamp-2 mt-1">
        {title}
      </p>
    </div>
  );
};

export const StudentCoursesPage: React.FC = () => {
  const { t, lang, navigate } = useApp();
  const [items, setItems] = useState<PortalCourseItem[]>([]);
  const [counts, setCounts] = useState({ all: 0, active: 0, completed: 0, pending: 0, waitlist: 0, rejected: 0 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        mode: modeFilter,
        q: query,
        page: String(page),
        pageSize: '6'
      });
      const res = await apiFetch(`/api/lms/student/courses?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
        setCounts(data.counts || { all: 0, active: 0, completed: 0, pending: 0, waitlist: 0, rejected: 0 });
        setTotalPages(Number(data.totalPages || 1));
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, modeFilter, query, page]);

  useEffect(() => {
    void loadCourses();
  }, [loadCourses]);

  const tabs = [
    { key: 'all', label: t('الكل', 'All'), count: counts.all },
    { key: 'active', label: t('الجارية', 'In Progress'), count: counts.active },
    { key: 'completed', label: t('المكتملة', 'Completed'), count: counts.completed },
    { key: 'pending', label: t('طلبات قيد المراجعة', 'Pending Review'), count: counts.pending },
    { key: 'waitlist', label: t('قائمة الانتظار', 'Waitlist'), count: counts.waitlist }
  ];

  const DirArrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <StudentPortalShell
      activeKey="my-courses"
      titleAr="دوراتي وبرامجي التدريبية"
      titleEn="My Training Programs"
      subtitleAr="إدارة الدورات المقبول بها، متابعة نسب التقدم، وحالة طلبات الالتحاق"
      subtitleEn="Track active programs, learning progress, and pending applications"
      actions={
        <button
          type="button"
          onClick={() => navigate('/training')}
          className="px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Compass className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('البرامج المتاحة', 'Browse Programs')}</span>
        </button>
      }
    >
      {() => (
        <div className="space-y-6">
          {/* Status Tabs + Search/Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
              {tabs.map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.key);
                      setPage(1);
                    }}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-1.5 ${
                      active ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono-num text-[11px] text-slate-400">({tab.count})</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder={t('ابحث باسم البرنامج أو المدرب أو التخصص...', 'Search by course title, trainer, or track...')}
                  className="w-full ps-10 pe-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={modeFilter}
                  onChange={(e) => {
                    setModeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl bg-white text-slate-700 focus:outline-none focus:border-blue-600"
                  aria-label={t('نظام التدريب', 'Delivery mode')}
                >
                  <option value="all">{t('كل أنظمة التدريب', 'All Formats')}</option>
                  <option value="online">{t('أونلاين', 'Online')}</option>
                  <option value="onsite">{t('حضوري', 'In-Person')}</option>
                  <option value="hybrid">{t('هجين', 'Hybrid')}</option>
                </select>

                <div className="flex items-center p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`p-1.5 rounded-md ${viewMode === 'grid' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}
                    aria-label={t('عرض شبكي', 'Grid view')}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`p-1.5 rounded-md ${viewMode === 'list' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}
                    aria-label={t('عرض قائمة', 'List view')}
                  >
                    <List className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Courses Listing */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="bg-white border border-slate-200 rounded-2xl overflow-hidden animate-pulse">
                  <div className="h-44 bg-slate-200" />
                  <div className="p-5 space-y-3">
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-full" />
                    <div className="h-2 bg-slate-100 rounded w-full mt-4" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 sm:p-14 text-center max-w-2xl mx-auto space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-[#0a192f] flex items-center justify-center mx-auto">
                <BookOpen className="w-7 h-7" />
              </div>
              <h2 className="text-lg sm:text-xl font-display font-bold text-slate-950">
                {statusFilter === 'all' && !query
                  ? t('لا توجد دورات مسجلة في حسابك حالياً', 'No Courses in Your Account Yet')
                  : t('لا توجد نتائج مطابقة لخيارات البحث', 'No Matching Courses Found')}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
                {t(
                  'تصفح البرامج التدريبية المتاحة للتقديم من مبادرة جيل رقمي آمن وقدّم طلب التحاقك الإلكتروني؛ وعند القبول ستظهر الدورة هنا بكامل منهجها ومواعيدها.',
                  'Explore open training programs from Safe Digital Generation and submit your application. Accepted programs appear here automatically.'
                )}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/training')}
                  className="px-5 py-2.5 bg-[#0a192f] hover:bg-blue-900 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors"
                >
                  <span>{t('استكشاف البرامج المتاحة', 'Explore Available Programs')}</span>
                  <DirArrow className="w-4 h-4" />
                </button>
                {(statusFilter !== 'all' || query || modeFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      setModeFilter('all');
                      setQuery('');
                    }}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50"
                  >
                    {t('إعادة ضبط الفلاتر', 'Reset Filters')}
                  </button>
                )}
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {items.map((item) => {
                const pct = Math.min(100, Math.max(0, Math.round(Number(item.progress_percent || 0))));
                const isEnrolled = Boolean(item.is_enrolled);
                const title = lang === 'en' && item.title_en ? item.title_en : item.title_ar;
                return (
                  <article
                    key={`${item.course_id}-${item.enrollment_id || item.registration_id}`}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-blue-300 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        navigate(isEnrolled ? `/student-portal/courses/${item.course_id}` : `/courses/${item.course_id}`)
                      }
                      className="block w-full text-start overflow-hidden"
                    >
                      <CourseCoverVisual src={item.cover_image} title={title} className="w-full h-44 hover:scale-[1.02] transition-transform duration-300" />
                    </button>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span className={statusTextColor(item.portal_status)}>
                            {portalStatusLabel(item.portal_status, lang)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{deliveryModeLabel(item.delivery_mode, lang)}</span>
                          {item.track && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{item.track}</span>
                            </>
                          )}
                        </div>

                        <h2 className="text-base font-display font-bold text-slate-950 leading-snug line-clamp-2">
                          {title}
                        </h2>

                        {(item.summary_ar || item.description_ar) && (
                          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                            {item.summary_ar || item.description_ar}
                          </p>
                        )}

                        <div className="pt-1 space-y-1 text-xs text-slate-600">
                          {item.trainer_name && (
                            <p className="flex items-center gap-2 truncate">
                              <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{item.trainer_name}</span>
                            </p>
                          )}
                          <p className="flex items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-mono-num">
                              {item.start_date || t('يُحدد لاحقاً', 'TBA')}
                              {item.end_date ? ` — ${item.end_date}` : ''}
                            </span>
                          </p>
                          {(item.duration_text || Number(item.hours) > 0) && (
                            <p className="flex items-center gap-2">
                              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>
                                {item.duration_text || `${item.hours} ${t('ساعة تدريبية', 'hours')}`}
                                {Number(item.total_lessons) > 0 ? ` · ${item.total_lessons} ${t('درس', 'lessons')}` : ''}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="space-y-3 pt-3 border-t border-slate-100">
                        {isEnrolled ? (
                          <>
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-600 font-medium">
                                  {t('نسبة التقدم', 'Progress')}
                                  {Number(item.total_lessons) > 0
                                    ? ` (${item.completed_lessons || 0}/${item.total_lessons})`
                                    : ''}
                                </span>
                                <span className="font-mono-num font-bold text-[#0a192f]">{pct}%</span>
                              </div>
                              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    pct >= 100 ? 'bg-emerald-600' : 'bg-blue-700'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              {item.last_lesson_title && (
                                <p className="text-[11px] text-slate-500 truncate">
                                  {t('آخر درس:', 'Last lesson:')} {item.last_lesson_title}
                                </p>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => navigate(`/student-portal/courses/${item.course_id}`)}
                                className="py-2 px-3 text-xs font-semibold text-slate-800 border border-slate-200 hover:border-blue-500 rounded-xl transition-colors"
                              >
                                {t('عرض التفاصيل', 'Details')}
                              </button>
                              <button
                                type="button"
                                onClick={() => navigate(`/student-portal/courses/${item.course_id}?tab=curriculum`)}
                                className="py-2 px-3 text-xs font-semibold text-white bg-[#0a192f] hover:bg-blue-800 rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <PlayCircle className="w-3.5 h-3.5" />
                                <span>{pct > 0 ? t('متابعة الدورة', 'Continue') : t('بدء الدورة', 'Start')}</span>
                              </button>
                            </div>
                          </>
                        ) : (
                          <div className="space-y-2.5">
                            <p className="text-xs text-slate-500 font-mono-num">
                              {t('رقم الطلب:', 'Application #')} {item.application_number || item.registration_id}
                            </p>
                            {item.rejection_reason && (
                              <p className="text-xs text-red-700 line-clamp-2">{item.rejection_reason}</p>
                            )}
                            <button
                              type="button"
                              onClick={() => navigate(`/courses/${item.course_id}`)}
                              className="w-full py-2 px-3 text-xs font-semibold text-slate-800 border border-slate-200 hover:border-blue-500 rounded-xl"
                            >
                              {t('عرض تفاصيل البرنامج', 'View Program Details')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
              {items.map((item) => {
                const pct = Math.min(100, Math.max(0, Math.round(Number(item.progress_percent || 0))));
                const isEnrolled = Boolean(item.is_enrolled);
                const title = lang === 'en' && item.title_en ? item.title_en : item.title_ar;
                return (
                  <article
                    key={`${item.course_id}-${item.enrollment_id || item.registration_id}`}
                    className="p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center gap-5 hover:bg-slate-50/70 transition-colors"
                  >
                    <CourseCoverVisual src={item.cover_image} title={title} className="w-full md:w-52 h-32 rounded-xl shrink-0" />
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className={statusTextColor(item.portal_status)}>
                          {portalStatusLabel(item.portal_status, lang)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{deliveryModeLabel(item.delivery_mode, lang)}</span>
                        {item.trainer_name && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.trainer_name}</span>
                          </>
                        )}
                        {item.start_date && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{item.start_date}</span>
                          </>
                        )}
                      </div>
                      <h2 className="text-base font-display font-bold text-slate-950">{title}</h2>
                      {(item.summary_ar || item.description_ar) && (
                        <p className="text-xs text-slate-600 line-clamp-2">{item.summary_ar || item.description_ar}</p>
                      )}
                      {isEnrolled && (
                        <div className="flex items-center gap-3 pt-1 max-w-md">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-600' : 'bg-blue-700'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono-num font-bold text-slate-900">{pct}%</span>
                        </div>
                      )}
                    </div>
                    <div className="flex md:flex-col gap-2 shrink-0 md:w-40">
                      {isEnrolled ? (
                        <>
                          <button
                            type="button"
                            onClick={() => navigate(`/student-portal/courses/${item.course_id}?tab=curriculum`)}
                            className="flex-1 py-2 px-3 text-xs font-semibold text-white bg-[#0a192f] hover:bg-blue-800 rounded-xl inline-flex items-center justify-center gap-1.5"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>{t('متابعة الدورة', 'Continue')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/student-portal/courses/${item.course_id}`)}
                            className="flex-1 py-2 px-3 text-xs font-semibold text-slate-800 border border-slate-200 hover:border-blue-500 rounded-xl"
                          >
                            {t('عرض التفاصيل', 'Details')}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate(`/courses/${item.course_id}`)}
                          className="flex-1 py-2 px-3 text-xs font-semibold text-slate-800 border border-slate-200 hover:border-blue-500 rounded-xl"
                        >
                          {t('تفاصيل البرنامج', 'Details')}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500 font-mono-num">
                {t(`صفحة ${page} من ${totalPages}`, `Page ${page} of ${totalPages}`)}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 hover:border-blue-500"
                  aria-label={t('السابق', 'Previous')}
                >
                  {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 hover:border-blue-500"
                  aria-label={t('التالي', 'Next')}
                >
                  {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </StudentPortalShell>
  );
};
