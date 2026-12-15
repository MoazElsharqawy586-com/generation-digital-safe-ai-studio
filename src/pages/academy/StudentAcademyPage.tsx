import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  History,
  Home,
  Radio,
  Users,
  Video
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';
import { StudentPortalShell } from '../lms/StudentPortalLayout';
import { CourseCoverVisual } from '../lms/StudentCoursesPage';
import { deliveryModeLabel } from '../../lib/lmsTypes';

type AcademyTab =
  | 'home'
  | 'live'
  | 'upcoming'
  | 'past'
  | 'enrolled'
  | 'available'
  | 'materials'
  | 'certificates'
  | 'attendance';

function formatDt(val?: string | null): string {
  if (!val) return '—';
  return String(val).replace('T', ' ').slice(0, 16);
}

function formatDurationMinutes(seconds?: number): string {
  const s = Number(seconds || 0);
  if (s <= 0) return 'أقل من دقيقة';
  return `${Math.max(1, Math.round(s / 60))} دقيقة`;
}

function attendanceLabel(status?: string): { text: string; cls: string } {
  switch (status) {
    case 'present':
      return { text: 'حاضر', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    case 'partial':
      return { text: 'حضور جزئي', cls: 'text-amber-700 bg-amber-50 border-amber-200' };
    case 'late':
      return { text: 'متأخر', cls: 'text-amber-700 bg-amber-50 border-amber-200' };
    case 'excused':
      return { text: 'بعذر', cls: 'text-sky-700 bg-sky-50 border-sky-200' };
    default:
      return { text: 'غائب', cls: 'text-rose-700 bg-rose-50 border-rose-200' };
  }
}

export const StudentAcademyPage: React.FC = () => {
  const { navigate, user, liveVersion } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<AcademyTab>('home');

  const loadOverview = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch('/api/academy/student/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل بيانات الأكاديمية التدريبية');
      setData(json);
      setError('');
    } catch (e: any) {
      setError(e.message || 'تعذر الاتصال بالخادم');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadOverview();
    const timer = setInterval(loadOverview, 30000);
    return () => clearInterval(timer);
  }, [loadOverview, liveVersion]);

  const tabs: Array<{ id: AcademyTab; label: string; count?: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'الرئيسية', icon: Home },
    { id: 'live', label: 'المحاضرات المباشرة الآن', count: (data?.liveLectures || []).length, icon: Radio },
    { id: 'upcoming', label: 'المحاضرات القادمة', count: (data?.upcomingLectures || []).length, icon: Calendar },
    { id: 'past', label: 'المحاضرات السابقة', count: (data?.pastLectures || []).length, icon: History },
    { id: 'enrolled', label: 'الدورات المسجل بها', count: (data?.enrollments || []).length, icon: BookOpen },
    { id: 'available', label: 'البرامج والدورات المتاحة', count: (data?.availableCourses || []).length, icon: GraduationCap },
    { id: 'materials', label: 'المواد والمرفقات', count: (data?.materials || []).length, icon: FileText },
    { id: 'certificates', label: 'الشهادات المكتسبة', count: (data?.certificates || []).length, icon: Award },
    { id: 'attendance', label: 'سجل الحضور', count: (data?.attendanceLogs || []).length, icon: ClipboardCheck }
  ];

  const renderLectureCard = (lec: any, mode: 'live' | 'upcoming' | 'past') => (
    <div
      key={lec.id}
      className={`bg-white border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-shadow hover:shadow-sm ${
        mode === 'live' ? 'border-blue-600 ring-1 ring-blue-600/20' : 'border-slate-200'
      }`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-blue-700 truncate">{lec.course_title}</p>
            <h3 className="text-base font-bold text-slate-950 leading-snug">{lec.title_ar}</h3>
          </div>
          {mode === 'live' ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 shrink-0 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
              مباشر الآن
            </span>
          ) : mode === 'upcoming' ? (
            <span className="text-xs font-semibold text-blue-700 shrink-0 whitespace-nowrap">قادمة</span>
          ) : (
            <span className="text-xs font-medium text-slate-500 shrink-0 whitespace-nowrap">منتهية</span>
          )}
        </div>

        {lec.description_ar && <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{lec.description_ar}</p>}

        <div className="flex items-center gap-2.5 pt-1">
          {lec.instructor_avatar ? (
            <img
              src={lec.instructor_avatar}
              alt={lec.instructor_name}
              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#0a192f] text-[#e6c473] flex items-center justify-center text-xs font-bold shrink-0">
              {String(lec.instructor_name || 'م').slice(0, 1)}
            </div>
          )}
          <div className="min-w-0 text-xs">
            <p className="font-semibold text-slate-900 truncate">{lec.instructor_name || 'محاضر المبادرة'}</p>
            <p className="text-slate-500 font-mono-num truncate">
              {formatDt(lec.scheduled_start)} · {lec.duration_minutes || 60} دقيقة
            </p>
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3 text-slate-600 font-mono-num">
          {mode === 'live' && (
            <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
              <Users className="w-3.5 h-3.5" />
              {lec.active_participants || 0} متصل
            </span>
          )}
          {lec.my_attendance_count > 0 && (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              تم الحضور
            </span>
          )}
        </div>

        {mode === 'live' ? (
          <button
            type="button"
            onClick={() => navigate(`/academy/room/${lec.id}`)}
            className="px-4 py-2 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Video className="w-4 h-4 text-[#e6c473]" />
            دخول القاعة المباشرة
          </button>
        ) : mode === 'upcoming' ? (
          <button
            type="button"
            onClick={() => navigate(`/academy/room/${lec.id}`)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 hover:border-blue-700 text-slate-800 font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5" />
            معاينة القاعة
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveTab('materials')}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium whitespace-nowrap"
          >
            المواد والمرفقات ({lec.materials_count || 0})
          </button>
        )}
      </div>
    </div>
  );

  return (
    <StudentPortalShell title="الأكاديمية التدريبية المباشرة">
      <div className="space-y-6" dir="rtl">
        {/* Executive Navy + Royal Blue + Gold Hero */}
        <section className="rounded-2xl bg-gradient-to-l from-[#0a192f] via-[#13294b] to-[#1e3a8a] text-white p-6 sm:p-7 border border-slate-800 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-semibold text-[#e6c473] tracking-wide">مبادرة جيل رقمي آمن · SAFE DIGITAL GENERATION</p>
              <h1 className="text-xl sm:text-2xl font-display font-bold">الأكاديمية التدريبية التفاعلية</h1>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                منصة البث المباشر والقاعات التفاعلية بالصوت والصورة ومشاركة الشاشة، مع رصد تلقائي للحضور والمواد التدريبية والشهادات المعتمدة.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {data?.isHost && (
                <button
                  type="button"
                  onClick={() => navigate('/instructor')}
                  className="px-4 py-2.5 rounded-xl bg-[#c89b3c] hover:bg-[#b5892e] text-slate-950 text-xs font-bold whitespace-nowrap"
                >
                  لوحة تحكم المحاضر
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/member/academy')}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold whitespace-nowrap"
              >
                أكاديميتي ببوابة العضو
              </button>
              <button
                type="button"
                onClick={() => navigate('/courses')}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold whitespace-nowrap"
              >
                استعراض جميع البرامج
              </button>
            </div>
          </div>

          {(data?.liveLectures || []).length > 0 && (
            <div className="mt-5 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400 animate-pulse shrink-0" />
                <span className="font-bold text-[#e6c473]">محاضرة مباشرة الآن:</span>
                <span className="font-semibold text-white">{data.liveLectures[0].title_ar}</span>
                <span className="text-xs text-sky-200">({data.liveLectures[0].course_title})</span>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/academy/room/${data.liveLectures[0].id}`)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Video className="w-4 h-4 text-[#e6c473]" />
                انضم للقاعة الآن
              </button>
            </div>
          )}
        </section>

        {/* Sub-Navigation Strip */}
        <div className="bg-white border border-slate-200 rounded-2xl p-2 flex gap-1.5 overflow-x-auto">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active ? 'bg-[#0a192f] text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#c89b3c]' : 'text-blue-700'}`} />
                <span>{t.label}</span>
                {typeof t.count === 'number' && t.count > 0 && (
                  <span className={`font-mono-num text-[11px] ${active ? 'text-[#e6c473]' : 'text-slate-500'}`}>
                    ({t.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            جارٍ تحميل بيانات الأكاديمية التدريبية...
          </div>
        ) : error ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-sm text-rose-800">{error}</div>
        ) : activeTab === 'home' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">محاضرات مباشرة الآن</p>
                <p className="text-2xl font-bold text-blue-700 font-mono-num mt-1">{(data.liveLectures || []).length}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">الدورات المسجل بها</p>
                <p className="text-2xl font-bold text-[#0a192f] font-mono-num mt-1">{(data.enrollments || []).length}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">سجل حضور المحاضرات</p>
                <p className="text-2xl font-bold text-sky-700 font-mono-num mt-1">{(data.attendanceLogs || []).length}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">الشهادات المكتسبة</p>
                <p className="text-2xl font-bold text-[#c89b3c] font-mono-num mt-1">{(data.certificates || []).length}</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
                  <Radio className="w-4 h-4 text-blue-700" />
                  المحاضرات المباشرة الآن
                </h2>
                <button type="button" onClick={() => setActiveTab('live')} className="text-xs font-semibold text-blue-700 hover:underline">
                  عرض الكل
                </button>
              </div>
              {(data.liveLectures || []).length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600">
                  لا توجد محاضرات مباشرة في هذه اللحظة. راجع جدول المحاضرات القادمة بالأسفل.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.liveLectures.map((l: any) => renderLectureCard(l, 'live'))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-700" />
                  المحاضرات القادمة المجدولة
                </h2>
                <button type="button" onClick={() => setActiveTab('upcoming')} className="text-xs font-semibold text-blue-700 hover:underline">
                  عرض الكل
                </button>
              </div>
              {(data.upcomingLectures || []).length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600">
                  لا توجد محاضرات مجدولة قادمة حالياً في دوراتك المسجلة.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.upcomingLectures.slice(0, 4).map((l: any) => renderLectureCard(l, 'upcoming'))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#0a192f]" />
                  دوراتي في الأكاديمية
                </h2>
                <button type="button" onClick={() => setActiveTab('enrolled')} className="text-xs font-semibold text-blue-700 hover:underline">
                  كل الدورات ({(data.enrollments || []).length})
                </button>
              </div>
              {(data.enrollments || []).length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">لم يتم تسجيلك في دورات تدريبية بعد. تصفح البرامج المتاحة للتسجيل.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('available')}
                    className="px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-semibold"
                  >
                    استعراض البرامج المتاحة
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.enrollments.slice(0, 4).map((c: any) => (
                    <div key={c.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                      <div className="h-36 bg-[#0a192f]">
                        <CourseCoverVisual src={c.cover_image} title={c.title_ar} className="w-full h-full object-cover" />
                      </div>
                      <div className="p-4 flex-1 flex flex-col space-y-2">
                        <h3 className="font-bold text-slate-950 text-sm line-clamp-1">{c.title_ar}</h3>
                        <p className="text-xs text-slate-500">
                          {deliveryModeLabel(c.delivery_mode, 'ar')} · {c.lectures_count || 0} محاضرات · حضور {Math.round(c.attendance_percent || 0)}%
                        </p>
                        <button
                          type="button"
                          onClick={() => navigate(`/student-portal/courses/${c.course_id}`)}
                          className="mt-auto pt-2 text-xs font-bold text-blue-700 hover:underline text-start"
                        >
                          الدخول لمحتوى الدورة والمنهج ←
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'live' ? (
          (data.liveLectures || []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <Radio className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-bold text-slate-900">لا توجد قاعات بث مباشر مفتوحة الآن</p>
              <p className="text-xs text-slate-500">سيظهر هنا زر دخول القاعة فور بدء المحاضر البث المباشر لأي من دوراتك.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.liveLectures.map((l: any) => renderLectureCard(l, 'live'))}
            </div>
          )
        ) : activeTab === 'upcoming' ? (
          (data.upcomingLectures || []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              لا توجد محاضرات قادمة مجدولة حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.upcomingLectures.map((l: any) => renderLectureCard(l, 'upcoming'))}
            </div>
          )
        ) : activeTab === 'past' ? (
          (data.pastLectures || []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              لا توجد محاضرات منتهية في دوراتك بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.pastLectures.map((l: any) => renderLectureCard(l, 'past'))}
            </div>
          )
        ) : activeTab === 'enrolled' ? (
          (data.enrollments || []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">لا توجد دورات مسجل بها حالياً.</p>
              <button type="button" onClick={() => setActiveTab('available')} className="px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-semibold">
                تصفح البرامج المتاحة
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {data.enrollments.map((c: any) => (
                <div key={c.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  <div className="h-44 bg-[#0a192f]">
                    <CourseCoverVisual src={c.cover_image} title={c.title_ar} className="w-full h-full object-cover" />
                  </div>
                  <div className="p-5 flex-1 flex flex-col space-y-3">
                    <h3 className="font-bold text-slate-950">{c.title_ar}</h3>
                    <p className="text-xs text-slate-500">
                      المدرب: {c.trainer_name || 'فريق التدريب'} · الإنجاز {Math.round(c.progress_percent || 0)}% · الحضور {Math.round(c.attendance_percent || 0)}%
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate(`/student-portal/courses/${c.course_id}`)}
                      className="mt-auto w-full py-2.5 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-xs font-semibold"
                    >
                      فتح صفحة الدورة
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : activeTab === 'available' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {(data.availableCourses || []).map((c: any) => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                <div className="h-40 bg-[#0a192f]">
                  <CourseCoverVisual src={c.cover_image} title={c.title_ar} className="w-full h-full object-cover" />
                </div>
                <div className="p-4 flex-1 flex flex-col space-y-2.5">
                  <h3 className="font-bold text-slate-950 text-sm line-clamp-2">{c.title_ar}</h3>
                  <p className="text-xs text-slate-500">
                    {deliveryModeLabel(c.delivery_mode, 'ar')} · {c.hours || 0} ساعة · {c.enrolled_count || 0} متدرب
                  </p>
                  <div className="mt-auto pt-2 flex gap-2">
                    {c.is_enrolled ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/student-portal/courses/${c.id}`)}
                        className="w-full py-2 rounded-xl bg-[#0a192f] text-white text-xs font-semibold"
                      >
                        مسجل بالفعل — فتح الدورة
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate(`/courses/${c.id}/register`)}
                        className="w-full py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                      >
                        التسجيل في البرنامج
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'materials' ? (
          (data.materials || []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              لا توجد مواد أو مرفقات تدريبية منشورة لدوراتك حالياً.
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {data.materials.map((m: any) => (
                <div key={`${m.id}_${m.file_url}`} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-slate-950 text-sm">{m.title_ar}</p>
                    <p className="text-xs text-slate-500">
                      {m.course_title}{m.lecture_title ? ` · ${m.lecture_title}` : ''}
                    </p>
                  </div>
                  <a
                    href={m.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0a192f] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-700" />
                    تحميل الملف
                  </a>
                </div>
              ))}
            </div>
          )
        ) : activeTab === 'certificates' ? (
          (data.certificates || []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              لم تصدر شهادات تدريبية لحسابك بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {data.certificates.map((cert: any) => (
                <div key={cert.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  {cert.certificate_image_url && (
                    <div className="bg-slate-100 border-b border-slate-200 p-3">
                      {String(cert.certificate_image_url).toLowerCase().endsWith('.pdf') ? (
                        <div className="py-8 text-center text-xs text-slate-600">ملف شهادة معتمد بصيغة PDF</div>
                      ) : (
                        <img
                          src={cert.certificate_image_url}
                          alt={cert.training_title_snapshot || cert.course_title}
                          className="w-full h-48 object-contain rounded-lg bg-white"
                        />
                      )}
                    </div>
                  )}
                  <div className="p-4 flex-1 flex flex-col space-y-2">
                    <h3 className="font-bold text-slate-950 text-sm">{cert.training_title_snapshot || cert.course_title}</h3>
                    <p className="text-xs text-slate-500 font-mono-num">
                      كود التحقق: {cert.verification_code || cert.certificate_code} · الإصدار: {cert.issue_date}
                    </p>
                    <div className="mt-auto pt-2 flex flex-wrap gap-2">
                      {cert.certificate_image_url && (
                        <a
                          href={cert.certificate_image_url}
                          download
                          target="_blank"
                          rel="noreferrer"
                          className="px-3.5 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5 text-[#c89b3c]" />
                          تحميل الشهادة
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/verify-certificate?code=${encodeURIComponent(cert.verification_code || cert.certificate_code || '')}`)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        التحقق الرقمي
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">الدورة التدريبية</th>
                  <th className="px-4 py-3 text-start">المحاضرة</th>
                  <th className="px-4 py-3 text-start">وقت الدخول</th>
                  <th className="px-4 py-3 text-start">وقت الخروج</th>
                  <th className="px-4 py-3 text-start">مدة البقاء</th>
                  <th className="px-4 py-3 text-start">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.attendanceLogs || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      لا توجد سجلات حضور محاضرات مباشرة مسجلة لحسابك حتى الآن.
                    </td>
                  </tr>
                ) : (
                  data.attendanceLogs.map((a: any) => {
                    const st = attendanceLabel(a.attendance_status);
                    return (
                      <tr key={a.id}>
                        <td className="px-4 py-3 font-semibold text-slate-900">{a.course_title}</td>
                        <td className="px-4 py-3 text-slate-700">{a.lecture_title}</td>
                        <td className="px-4 py-3 font-mono-num text-slate-600">{formatDt(a.joined_at)}</td>
                        <td className="px-4 py-3 font-mono-num text-slate-600">{a.left_at ? formatDt(a.left_at) : 'ما زال متصلًا'}</td>
                        <td className="px-4 py-3 font-mono-num text-slate-700">{formatDurationMinutes(a.duration_seconds)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-block px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${st.cls}`}>
                            {st.text}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </StudentPortalShell>
  );
};
