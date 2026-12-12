import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CheckCheck,
  ClipboardCheck,
  Compass,
  Download,
  FileSpreadsheet,
  Link2,
  PlayCircle,
  Printer,
  Upload
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, extractApiError } from '../../lib/authFetch';
import {
  EGYPT_GOVERNORATES,
  deliveryModeLabel,
  downloadCertificatePdf,
  portalStatusLabel
} from '../../lib/lmsTypes';
import { StudentPortalShell } from '../../components/lms/StudentPortalShell';
import { CourseCoverVisual } from './StudentCoursesPage';

// ============================================================================
// 1. STUDENT PORTAL HOME DASHBOARD (/student-portal)
// ============================================================================

export const StudentDashboardHome: React.FC = () => {
  const { t, lang, navigate } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/lms/student/dashboard')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setData(json))
      .finally(() => setLoading(false));
  }, []);

  const DirArrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <StudentPortalShell
      activeKey="home"
      titleAr="الصفحة الرئيسية"
      titleEn="Trainee Dashboard"
      subtitleAr="ملخص نشاطك التدريبي، الدورات الجارية، والمواعيد القادمة"
      subtitleEn="Overview of your active courses, deadlines, and recent milestones"
    >
      {({ trainee }) => {
        if (loading) {
          return <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">{t('جارٍ تحميل لوحة المتدرب...', 'Loading dashboard...')}</div>;
        }
        const stats = data?.stats || {
          enrolled: 0,
          active: 0,
          completed: 0,
          pendingApplications: 0,
          availableCourses: 0,
          certificates: 0,
          unreadNotifications: 0,
          avgProgress: 0
        };
        const enrollments: any[] = data?.enrollments || [];
        const announcements: any[] = data?.announcements || [];
        const upcomingLessons: any[] = data?.upcomingLessons || [];
        const upcomingAssignments: any[] = data?.upcomingAssignments || [];
        const recentProgress: any[] = data?.recentProgress || [];

        return (
          <div className="space-y-6">
            {/* Executive Welcome Banner */}
            <section className="bg-[#0a192f] text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-mono-num text-sky-300">
                  {trainee?.trainee_number || 'TRAINEE'}
                  {trainee?.member_number ? ` · ${t('رقم العضوية:', 'Member ID:')} ${trainee.member_number}` : ''}
                </p>
                <h2 className="text-2xl sm:text-3xl font-display font-extrabold">
                  {t(`مرحباً، ${trainee?.full_name || ''}`, `Welcome, ${trainee?.full_name || ''}`)}
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {enrollments.length > 0
                    ? t(
                        `لديك ${stats.active} دورة جارية بنسبة إنجاز متوسطة ${stats.avgProgress}%. واصل التعلم من آخر نقطة وصلت إليها.`,
                        `You have ${stats.active} active course(s) with an average completion rate of ${stats.avgProgress}%.`
                      )
                    : t(
                        'حسابك التدريبي جاهز. استكشف البرامج التدريبية المتاحة من مبادرة جيل رقمي آمن وقدّم طلب الالتحاق الإلكتروني.',
                        'Your trainee account is active. Browse open Safe Digital Generation training programs to apply.'
                      )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate('/student-portal/my-courses')}
                  className="px-4 py-2.5 text-xs sm:text-sm font-semibold bg-white text-[#0a192f] hover:bg-sky-50 rounded-xl inline-flex items-center gap-2"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>{t('دوراتي', 'My Courses')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/training')}
                  className="px-4 py-2.5 text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-xl inline-flex items-center gap-2"
                >
                  <Compass className="w-4 h-4" />
                  <span>{t('البرامج المتاحة', 'Browse Programs')}</span>
                </button>
              </div>
            </section>

            {/* Real KPI Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: t('الدورات المسجل بها', 'Enrolled Courses'), value: stats.enrolled, sub: `${stats.active} ${t('جارية', 'active')} · ${stats.completed} ${t('مكتملة', 'done')}`, path: '/student-portal/my-courses' },
                { label: t('متوسط الإنجاز', 'Average Progress'), value: `${stats.avgProgress}%`, sub: t('عبر جميع برامجك', 'Across active courses'), path: '/student-portal/my-courses' },
                { label: t('طلبات قيد المتابعة', 'Pending Applications'), value: stats.pendingApplications, sub: `${stats.availableCourses} ${t('برنامج متاح', 'open programs')}`, path: '/student-portal/my-courses' },
                { label: t('الشهادات الصادرة', 'Certificates Issued'), value: stats.certificates, sub: t('موثقة برمز QR', 'QR-verified PDF'), path: '/student-portal/certificates' }
              ].map((kpi) => (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={() => navigate(kpi.path)}
                  className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 text-start transition-colors"
                >
                  <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                  <p className="text-2xl sm:text-3xl font-display font-extrabold font-mono-num text-slate-950 mt-2">{kpi.value}</p>
                  <p className="text-[11px] text-slate-500 mt-1">{kpi.sub}</p>
                </button>
              ))}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Active Courses Continue List */}
              <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-display font-bold text-slate-950">{t('استئناف التعلم', 'Continue Learning')}</h3>
                  <button
                    type="button"
                    onClick={() => navigate('/student-portal/my-courses')}
                    className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                  >
                    <span>{t('عرض الكل', 'View all')}</span>
                    <DirArrow className="w-3.5 h-3.5" />
                  </button>
                </div>

                {enrollments.length === 0 ? (
                  <div className="py-10 text-center space-y-3 border border-dashed border-slate-200 rounded-xl">
                    <p className="text-sm font-medium text-slate-700">{t('لم يتم تسجيلك في أي دورة تدريبية بعد.', 'No enrolled courses yet.')}</p>
                    <button
                      type="button"
                      onClick={() => navigate('/training')}
                      className="px-4 py-2 text-xs font-semibold bg-[#0a192f] text-white rounded-xl"
                    >
                      {t('تصفح الدورات المتاحة للتقديم', 'Explore Open Programs')}
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {enrollments.slice(0, 4).map((e) => {
                      const pct = Math.round(Number(e.progress_percent || 0));
                      return (
                        <div key={e.id} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center gap-4">
                          <CourseCoverVisual src={e.cover_image} title={e.title_ar} className="w-full sm:w-32 h-20 rounded-xl shrink-0" />
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <p className="text-xs text-slate-500">
                              <span className="font-semibold text-blue-700">{portalStatusLabel(e.status, lang)}</span>
                              {' · '}
                              {deliveryModeLabel(e.delivery_mode, lang)}
                              {e.trainer_name ? ` · ${e.trainer_name}` : ''}
                            </p>
                            <h4 className="text-sm font-display font-bold text-slate-950 truncate">{e.title_ar}</h4>
                            {e.last_lesson_title && (
                              <p className="text-[11px] text-slate-500 truncate">
                                {t('آخر درس:', 'Last watched:')} {e.last_lesson_title}
                              </p>
                            )}
                            <div className="flex items-center gap-2.5 max-w-sm">
                              <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full bg-blue-700 rounded-full" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-[11px] font-mono-num font-bold text-slate-800">{pct}%</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/student-portal/courses/${e.course_id}?tab=curriculum`)}
                            className="px-3.5 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>{t('متابعة', 'Resume')}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {recentProgress.length > 0 && (
                  <div className="pt-5 border-t border-slate-200 space-y-2.5">
                    <h4 className="text-xs font-bold text-slate-700">{t('سجل الأنشطة التدريبية الأخيرة', 'Recent Learning Activity')}</h4>
                    <div className="divide-y divide-slate-100 text-xs">
                      {recentProgress.slice(0, 5).map((rp, i) => (
                        <div key={i} className="py-2 flex items-center justify-between gap-3">
                          <span className="text-slate-700 truncate">
                            {rp.is_completed ? t('أتممت درس', 'Completed') : t('شاهدت درس', 'Viewed')}: <strong>{rp.lesson_title}</strong> ({rp.course_title})
                          </span>
                          <span className="font-mono-num text-slate-400 shrink-0">{String(rp.updated_at || '').slice(0, 10)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Right Column: Schedule, Pending Tasks, Announcements */}
              <aside className="lg:col-span-4 space-y-5">
                <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-display font-bold text-slate-950 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-700" />
                    <span>{t('جدول المحاضرات القادمة', 'Upcoming Sessions')}</span>
                  </h3>
                  {upcomingLessons.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('لا توجد محاضرات مجدولة حالياً.', 'No upcoming sessions.')}</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {upcomingLessons.slice(0, 4).map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => navigate(`/student-portal/courses/${l.course_id}?tab=curriculum`)}
                          className="w-full py-2.5 text-start hover:text-blue-700"
                        >
                          <p className="font-semibold text-slate-900 truncate">{l.title_ar}</p>
                          <p className="text-slate-500 truncate">{l.course_title} · <span className="font-mono-num">{l.scheduled_at}</span></p>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-display font-bold text-slate-950 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-blue-700" />
                    <span>{t('التكليفات المطلوبة', 'Pending Assignments')}</span>
                  </h3>
                  {upcomingAssignments.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('لا توجد تكليفات مطلوبة حالياً.', 'No pending assignments.')}</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {upcomingAssignments.slice(0, 4).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => navigate(`/student-portal/courses/${a.course_id}?tab=assignments`)}
                          className="w-full py-2.5 text-start"
                        >
                          <p className="font-semibold text-slate-900 truncate">{a.title_ar}</p>
                          <p className="text-slate-500 truncate">{a.course_title} {a.due_at ? `· ${a.due_at}` : ''}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-display font-bold text-slate-950 flex items-center gap-2">
                    <Bell className="w-4 h-4 text-blue-700" />
                    <span>{t('أحدث الإعلانات', 'Latest Announcements')}</span>
                  </h3>
                  {announcements.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('لا توجد إعلانات جديدة.', 'No announcements yet.')}</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {announcements.slice(0, 4).map((an) => (
                        <div key={an.id} className="py-2.5">
                          <p className="font-semibold text-slate-900 line-clamp-1">{an.title_ar}</p>
                          <p className="text-slate-500 line-clamp-2 mt-0.5">{an.body_ar}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </aside>
            </div>
          </div>
        );
      }}
    </StudentPortalShell>
  );
};

// ============================================================================
// 2. ALL EXAMS (/student-portal/exams)
// ============================================================================

export const StudentAllExamsPage: React.FC = () => {
  const { t, navigate } = useApp();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/lms/student/exams')
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <StudentPortalShell activeKey="exams" titleAr="الاختبارات والتقييمات" titleEn="Exams & Assessments" subtitleAr="جميع الاختبارات القادمة ونتائج محاولاتك عبر دوراتك">
      {() =>
        loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
            <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">{t('لا توجد اختبارات متاحة حالياً', 'No Exams Available')}</p>
            <p className="text-xs text-slate-500">{t('ستظهر اختبارات برامجك المقبول بها هنا فور نشرها من المدرب.', 'Published course exams appear here.')}</p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="p-4 text-start font-semibold">{t('الاختبار', 'Exam')}</th>
                  <th className="p-4 text-start font-semibold">{t('البرنامج', 'Course')}</th>
                  <th className="p-4 text-start font-semibold">{t('المدة / الأسئلة', 'Duration')}</th>
                  <th className="p-4 text-start font-semibold">{t('أفضل نتيجة', 'Best Score')}</th>
                  <th className="p-4 text-start font-semibold">{t('إجراء', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {items.map((ex) => {
                  const latest = ex.attempts?.[0];
                  return (
                    <tr key={ex.id} className="hover:bg-slate-50/70">
                      <td className="p-4 font-semibold text-slate-950">{ex.title_ar}</td>
                      <td className="p-4 text-slate-600">{ex.course_title}</td>
                      <td className="p-4 text-slate-600 font-mono-num">{ex.duration_minutes} {t('د', 'm')} · {ex.question_count} {t('س', 'Q')}</td>
                      <td className="p-4 font-mono-num font-bold">
                        {latest?.status === 'graded' ? (
                          <span className={latest.passed ? 'text-emerald-700' : 'text-red-700'}>{latest.percentage}%</span>
                        ) : latest ? (
                          <span className="text-amber-700">{t('قيد التصحيح', 'Pending')}</span>
                        ) : '—'}
                      </td>
                      <td className="p-4">
                        <button
                          type="button"
                          onClick={() => navigate(`/student-portal/courses/${ex.course_id}?tab=exams`)}
                          className="px-3.5 py-1.5 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-lg"
                        >
                          {t('فتح الاختبار', 'Open')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      }
    </StudentPortalShell>
  );
};

// ============================================================================
// 3. ALL ASSIGNMENTS (/student-portal/assignments)
// ============================================================================

export const StudentAllAssignmentsPage: React.FC = () => {
  const { t, navigate } = useApp();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/lms/student/assignments')
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <StudentPortalShell activeKey="assignments" titleAr="التكليفات والمشروعات" titleEn="Assignments & Projects" subtitleAr="متابعة مواعيد التسليم ودرجات وملاحظات المدربين">
      {() =>
        loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
            <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">{t('لا توجد تكليفات مطلوبة حالياً', 'No Assignments Yet')}</p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="p-4 text-start font-semibold">{t('التكليف', 'Assignment')}</th>
                  <th className="p-4 text-start font-semibold">{t('البرنامج', 'Course')}</th>
                  <th className="p-4 text-start font-semibold">{t('موعد التسليم', 'Due Date')}</th>
                  <th className="p-4 text-start font-semibold">{t('الحالة / الدرجة', 'Status')}</th>
                  <th className="p-4 text-start font-semibold">{t('إجراء', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {items.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="p-4 font-semibold text-slate-950">{a.title_ar}</td>
                    <td className="p-4 text-slate-600">{a.course_title}</td>
                    <td className="p-4 font-mono-num text-slate-600">{a.due_at || '—'}</td>
                    <td className="p-4 text-xs font-semibold">
                      {a.submission?.status === 'graded' ? (
                        <span className="text-emerald-700 font-mono-num">{a.submission.score}/{a.max_score}</span>
                      ) : a.submission?.status === 'returned' ? (
                        <span className="text-amber-700">{t('مُعاد للتعديل', 'Returned')}</span>
                      ) : a.submission ? (
                        <span className="text-blue-700">{t('تم التسليم', 'Submitted')}</span>
                      ) : (
                        <span className="text-slate-500">{t('مطلوب التسليم', 'Pending')}</span>
                      )}
                    </td>
                    <td className="p-4">
                      <button
                        type="button"
                        onClick={() => navigate(`/student-portal/courses/${a.course_id}?tab=assignments`)}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-lg"
                      >
                        {t('فتح التكليف', 'Open')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    </StudentPortalShell>
  );
};

// ============================================================================
// 4. CERTIFICATES (/student-portal/certificates)
// ============================================================================

export const StudentCertificatesPage: React.FC = () => {
  const { t, navigate } = useApp();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/lms/student/certificates')
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <StudentPortalShell activeKey="certificates" titleAr="شهاداتي الإلكترونية" titleEn="My Certificates" subtitleAr="شهادات إتمام البرامج التدريبية الموثقة برمز QR">
      {() =>
        loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
            <Award className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">{t('لا توجد شهادات صادرة لحسابك حالياً', 'No Certificates Issued Yet')}</p>
            <p className="text-xs text-slate-500">{t('بعد إتمام متطلبات أي دورة وإصدار شهادتها من الإدارة ستظهر هنا للتحميل والطباعة.', 'Completed course certificates will appear here for PDF download.')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {items.map((c) => {
              const revoked = c.status === 'revoked';
              return (
                <article key={c.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className={`text-xs font-semibold ${revoked ? 'text-red-700' : 'text-emerald-700'}`}>
                        {revoked ? t('ملغاة', 'Revoked') : t('شهادة سارية ومعتمدة', 'Verified & Active')}
                        {' · '}
                        <span className="font-mono-num text-slate-500">{c.certificate_number}</span>
                      </p>
                      <h3 className="text-base font-display font-bold text-slate-950">{c.course_title}</h3>
                      <p className="text-xs text-slate-600">
                        {c.recipient_name} {c.hours_count ? `· ${c.hours_count} ${t('ساعة', 'hrs')}` : ''} {c.issue_date ? `· ${c.issue_date}` : ''}
                      </p>
                    </div>
                    {c.qrDataUrl && (
                      <img src={c.qrDataUrl} alt="QR" className="w-16 h-16 border border-slate-200 rounded-lg p-1 shrink-0" />
                    )}
                  </div>
                  {revoked && c.revocation_reason && <p className="text-xs text-red-700">{c.revocation_reason}</p>}
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                    {!revoked && (
                      <button
                        type="button"
                        onClick={() => void downloadCertificatePdf(c)}
                        className="px-3.5 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t('تحميل PDF', 'Download PDF')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-xl inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{t('طباعة', 'Print')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/verify-certificate?code=${encodeURIComponent(c.certificate_number)}`)}
                      className="px-3 py-2 text-xs font-medium text-blue-700 hover:underline"
                    >
                      {t('صفحة التحقق', 'Verify Link')}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      }
    </StudentPortalShell>
  );
};

// ============================================================================
// 5. NOTIFICATIONS & ANNOUNCEMENTS (/student-portal/notifications)
// ============================================================================

export const StudentNotificationsPage: React.FC = () => {
  const { t, navigate } = useApp();
  const [notifs, setNotifs] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/lms/student/notifications');
      if (res.ok) {
        const d = await res.json();
        setNotifs(d.notifications || []);
        setAnnouncements(d.announcements || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const markAllRead = async (reloadProfile: () => void) => {
    await apiFetch('/api/lms/student/notifications/read-all', { method: 'POST' });
    await load();
    reloadProfile();
  };

  return (
    <StudentPortalShell activeKey="notifications" titleAr="الإعلانات والتنبيهات" titleEn="Announcements & Notifications">
      {({ reloadProfile }) =>
        loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-display font-bold text-slate-950">{t('الإشعارات الشخصية', 'Personal Notifications')}</h2>
                {notifs.some((n) => !n.is_read) && (
                  <button
                    type="button"
                    onClick={() => void markAllRead(reloadProfile)}
                    className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>{t('تحديد الكل كمقروء', 'Mark all read')}</span>
                  </button>
                )}
              </div>
              {notifs.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">{t('لا توجد إشعارات حالياً.', 'No notifications yet.')}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {notifs.map((n) => (
                    <div
                      key={n.id}
                      onClick={async () => {
                        if (!n.is_read) {
                          await apiFetch(`/api/lms/student/notifications/${n.id}/read`, { method: 'PATCH' });
                          reloadProfile();
                        }
                        if (n.action_url) navigate(n.action_url);
                      }}
                      className={`py-3.5 cursor-pointer transition-colors ${!n.is_read ? 'bg-blue-50/40 -mx-3 px-3 rounded-xl' : ''}`}
                    >
                      <p className="text-xs text-slate-400 font-mono-num">{String(n.created_at || '').slice(0, 16)}</p>
                      <p className="text-sm font-bold text-slate-950 mt-0.5">{n.title_ar}</p>
                      <p className="text-xs text-slate-600 mt-1">{n.message_ar}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-display font-bold text-slate-950">{t('إعلانات البرامج والإدارة', 'Course Announcements')}</h2>
              {announcements.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">{t('لا توجد إعلانات عامة أو خاصة بدوراتك.', 'No announcements yet.')}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {announcements.map((an) => (
                    <article key={an.id} className="py-3.5 space-y-1">
                      <p className="text-xs text-slate-500">
                        {an.course_title || t('إعلان عام', 'General')} · {an.author_name}
                      </p>
                      <h3 className="text-sm font-bold text-slate-950">{an.title_ar}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">{an.body_ar}</p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )
      }
    </StudentPortalShell>
  );
};

// ============================================================================
// 6. PROFILE & MEMBERSHIP LINKING (/student-portal/profile)
// ============================================================================

export const StudentProfilePage: React.FC = () => {
  const { t } = useApp();
  const [form, setForm] = useState<any>({});
  const [memberInput, setMemberInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    apiFetch('/api/lms/student/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.trainee) setForm(d.trainee);
      });
  }, []);

  const saveProfile = async (e: React.FormEvent, reloadProfile: () => void) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiFetch('/api/lms/student/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      if (!res.ok) {
        setErr(await extractApiError(res, 'تعذر حفظ التعديلات'));
        return;
      }
      const d = await res.json();
      if (d.trainee) setForm(d.trainee);
      setMsg(d.message || 'تم الحفظ ✓');
      reloadProfile();
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file: File, reloadProfile: () => void) => {
    const fd = new FormData();
    fd.append('avatar', file);
    const res = await apiFetch('/api/lms/student/profile/avatar', { method: 'POST', body: fd });
    if (res.ok) {
      const d = await res.json();
      setForm((p: any) => ({ ...p, avatar_url: d.avatar_url }));
      setMsg(d.message || 'تم تحديث الصورة ✓');
      reloadProfile();
    } else {
      setErr(await extractApiError(res, 'تعذر رفع الصورة'));
    }
  };

  const linkMember = async (e: React.FormEvent, reloadProfile: () => void) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const res = await apiFetch('/api/lms/student/profile/link-member', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ member_number: memberInput })
    });
    if (!res.ok) {
      setErr(await extractApiError(res, 'تعذر ربط العضوية'));
      return;
    }
    const d = await res.json();
    if (d.trainee) setForm(d.trainee);
    setMemberInput('');
    setMsg(d.message || 'تم الربط ✓');
    reloadProfile();
  };

  return (
    <StudentPortalShell activeKey="profile" titleAr="الملف الشخصي" titleEn="My Profile" subtitleAr="بيانات المتدرب، الصورة الشخصية، والربط بعضوية المبادرة">
      {({ reloadProfile }) => (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <aside className="lg:col-span-4 space-y-5">
            <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
              {form.avatar_url ? (
                <img src={form.avatar_url} alt={form.full_name} className="w-24 h-24 rounded-full object-cover mx-auto border-2 border-slate-200" />
              ) : (
                <div className="w-24 h-24 rounded-full bg-[#0a192f] text-white text-2xl font-display font-bold flex items-center justify-center mx-auto">
                  {String(form.full_name || 'م').slice(0, 1)}
                </div>
              )}
              <div>
                <h2 className="text-base font-display font-bold text-slate-950">{form.full_name}</h2>
                <p className="text-xs text-slate-500 font-mono-num">{form.email}</p>
                <p className="text-xs text-blue-700 font-mono-num font-semibold mt-1">
                  {t('رقم المتدرب:', 'Trainee ID:')} {form.trainee_number || '—'}
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:border-blue-500 rounded-xl cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{t('تغيير الصورة الشخصية', 'Upload Photo')}</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadAvatar(f, reloadProfile);
                  }}
                />
              </label>
            </section>

            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-950 flex items-center gap-2">
                <Link2 className="w-4 h-4 text-blue-700" />
                <span>{t('عضوية مبادرة جيل رقمي آمن', 'Initiative Membership')}</span>
              </h3>
              {form.member_number ? (
                <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-1">
                  <p className="font-bold">{t('الحساب مرتبط بعضوية معتمدة ✓', 'Linked to Verified Membership ✓')}</p>
                  <p className="font-mono-num">{t('رقم العضوية:', 'Member #')} {form.member_number}</p>
                  {form.member_position && <p>{form.member_position}</p>}
                </div>
              ) : (
                <form onSubmit={(e) => void linkMember(e, reloadProfile)} className="space-y-2.5">
                  <p className="text-xs text-slate-600">
                    {t('إذا كنت عضواً بالمبادرة أدخل رقم عضويتك لربطه دون تكرار العضوية.', 'Enter your initiative membership ID to link your account.')}
                  </p>
                  <input
                    type="text"
                    required
                    value={memberInput}
                    onChange={(e) => setMemberInput(e.target.value)}
                    placeholder="000001"
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-xl"
                  />
                  <button type="submit" className="w-full py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl">
                    {t('ربط العضوية الآن', 'Link Membership')}
                  </button>
                </form>
              )}
            </section>
          </aside>

          <form onSubmit={(e) => void saveProfile(e, reloadProfile)} className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-display font-bold text-slate-950">{t('البيانات الشخصية والأكاديمية', 'Personal & Academic Info')}</h2>
            {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{msg}</div>}
            {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{err}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('الاسم الكامل', 'Full Name')}</label>
                <input value={form.full_name || ''} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('الهاتف', 'Phone')}</label>
                <input value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('واتساب', 'WhatsApp')}</label>
                <input value={form.whatsapp || ''} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('المحافظة', 'Governorate')}</label>
                <select value={form.governorate || ''} onChange={(e) => setForm({ ...form, governorate: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl bg-white">
                  <option value="">{t('اختر', 'Select')}</option>
                  {EGYPT_GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('تاريخ الميلاد', 'Birth Date')}</label>
                <input type="date" value={form.birth_date || ''} onChange={(e) => setForm({ ...form, birth_date: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('المؤهل الدراسي', 'Qualification')}</label>
                <input value={form.qualification || ''} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('التخصص', 'Specialization')}</label>
                <input value={form.specialization || ''} onChange={(e) => setForm({ ...form, specialization: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('الوظيفة', 'Job Title')}</label>
                <input value={form.job_title || ''} onChange={(e) => setForm({ ...form, job_title: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('جهة العمل / الجامعة', 'Organization')}</label>
                <input value={form.organization || ''} onChange={(e) => setForm({ ...form, organization: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('نبذة مختصرة', 'Short Bio')}</label>
                <textarea rows={3} value={form.bio || ''} onChange={(e) => setForm({ ...form, bio: e.target.value })} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl" />
              </div>
            </div>
            <button type="submit" disabled={saving} className="px-6 py-2.5 text-sm font-semibold bg-[#0a192f] hover:bg-blue-800 disabled:opacity-60 text-white rounded-xl">
              {saving ? t('جارٍ الحفظ...', 'Saving...') : t('حفظ التعديلات', 'Save Changes')}
            </button>
          </form>
        </div>
      )}
    </StudentPortalShell>
  );
};
