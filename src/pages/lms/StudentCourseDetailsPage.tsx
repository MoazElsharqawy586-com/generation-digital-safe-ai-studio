import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Pin,
  Play,
  PlayCircle,
  QrCode,
  Star,
  Upload,
  User,
  Video
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, extractApiError } from '../../lib/authFetch';
import {
  deliveryModeLabel,
  getEmbedVideoUrl,
  levelLabel,
  portalStatusLabel,
  splitLines
} from '../../lib/lmsTypes';
import { StudentPortalShell } from '../../components/lms/StudentPortalShell';
import { CourseCoverVisual } from './StudentCoursesPage';

type DetailTab = 'overview' | 'curriculum' | 'assignments' | 'exams' | 'announcements' | 'schedule';

export const StudentCourseDetailsPage: React.FC<{ courseId?: number }> = ({ courseId }) => {
  const { t, lang, navigate } = useApp();
  const [resolvedId, setResolvedId] = useState<number>(courseId || 0);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<DetailTab>(() => {
    const sp = new URLSearchParams(window.location.search);
    const tab = sp.get('tab') as DetailTab | null;
    if (tab && ['overview', 'curriculum', 'assignments', 'exams', 'announcements', 'schedule'].includes(tab)) {
      return tab;
    }
    return 'overview';
  });

  // Curriculum player state
  const [openModules, setOpenModules] = useState<Record<number, boolean>>({});
  const [activeLessonId, setActiveLessonId] = useState<number | null>(null);
  const [savingProgress, setSavingProgress] = useState(false);
  const lastWatchPingRef = useRef<number>(0);

  // Assignment submission state
  const [submittingAssignId, setSubmittingAssignId] = useState<number | null>(null);
  const [assignAnswer, setAssignAnswer] = useState('');
  const [assignFile, setAssignFile] = useState<File | null>(null);
  const [assignMsg, setAssignMsg] = useState('');
  const [assignErr, setAssignErr] = useState('');

  // Exam runner state
  const [runningExam, setRunningExam] = useState<any>(null);
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({});
  const [examSecondsLeft, setExamSecondsLeft] = useState<number>(0);
  const [examSubmitting, setExamSubmitting] = useState(false);
  const [examResultMsg, setExamResultMsg] = useState('');

  // Attendance QR check-in & interactive calendar state
  const [qrInput, setQrInput] = useState('');
  const [qrMsg, setQrMsg] = useState('');
  const [qrErr, setQrErr] = useState('');
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string>('');

  // If rendered via /student-portal/lessons without an ID, auto-open first active enrolled course
  useEffect(() => {
    if (courseId && courseId > 0) {
      setResolvedId(courseId);
      return;
    }
    apiFetch('/api/lms/student/courses?status=active&pageSize=1')
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        const first = res?.items?.[0];
        if (first?.course_id) {
          setResolvedId(Number(first.course_id));
          setActiveTab('curriculum');
        } else {
          setLoading(false);
        }
      })
      .catch(() => setLoading(false));
  }, [courseId]);

  const loadCourse = useCallback(async () => {
    if (!resolvedId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/lms/student/courses/${resolvedId}`);
      if (!res.ok) {
        setError(await extractApiError(res, 'تعذر تحميل تفاصيل الدورة'));
        return;
      }
      const json = await res.json();
      setData(json);
      const mods: any[] = json.modules || [];
      const expanded: Record<number, boolean> = {};
      mods.forEach((m, idx) => {
        expanded[m.id] = idx < 2;
      });
      setOpenModules((prev) => (Object.keys(prev).length > 0 ? prev : expanded));

      const flatLessons = mods.flatMap((m) => m.lessons || []);
      const lastId = Number(json.enrollment?.last_lesson_id || 0);
      const preferred = flatLessons.find((l: any) => l.id === lastId) || flatLessons.find((l: any) => !l.locked) || flatLessons[0];
      if (preferred) {
        setActiveLessonId((prev) => prev || preferred.id);
      }
    } finally {
      setLoading(false);
    }
  }, [resolvedId]);

  useEffect(() => {
    void loadCourse();
  }, [loadCourse]);

  // Countdown timer when taking an exam
  useEffect(() => {
    if (!runningExam || examSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setExamSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [runningExam, examSecondsLeft]);

  const allLessons = useMemo(() => {
    return (data?.modules || []).flatMap((m: any) => m.lessons || []);
  }, [data]);

  const activeLesson = useMemo(() => {
    return allLessons.find((l: any) => l.id === activeLessonId) || allLessons[0] || null;
  }, [allLessons, activeLessonId]);

  const toggleLessonComplete = async (lesson: any) => {
    if (!lesson || !data?.hasAccess) return;
    setSavingProgress(true);
    try {
      const res = await apiFetch(`/api/lms/student/lessons/${lesson.id}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_completed: !lesson.is_completed })
      });
      if (res.ok) {
        await loadCourse();
      }
    } finally {
      setSavingProgress(false);
    }
  };

  const handleVideoTimeUpdate = (lessonId: number, currentTime: number) => {
    const now = Date.now();
    if (now - lastWatchPingRef.current < 15000 || !data?.hasAccess) return;
    lastWatchPingRef.current = now;
    void apiFetch(`/api/lms/student/lessons/${lessonId}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ watched_delta_seconds: 15, last_position_seconds: Math.round(currentTime) })
    });
  };

  const handleSubmitAssignment = async (assignmentId: number) => {
    setAssignErr('');
    setAssignMsg('');
    const fd = new FormData();
    fd.append('answer_text', assignAnswer);
    if (assignFile) fd.append('file', assignFile);
    const res = await apiFetch(`/api/lms/student/assignments/${assignmentId}/submit`, {
      method: 'POST',
      body: fd
    });
    if (!res.ok) {
      setAssignErr(await extractApiError(res, 'تعذر تسليم التكليف'));
      return;
    }
    const json = await res.json();
    setAssignMsg(json.message || 'تم تسليم التكليف بنجاح ✓');
    setSubmittingAssignId(null);
    setAssignAnswer('');
    setAssignFile(null);
    await loadCourse();
  };

  const handleStartExam = async (examId: number) => {
    setExamResultMsg('');
    const res = await apiFetch(`/api/lms/student/exams/${examId}/start`, { method: 'POST' });
    if (!res.ok) {
      setExamResultMsg(await extractApiError(res, 'تعذر بدء الاختبار'));
      return;
    }
    const json = await res.json();
    setRunningExam(json);
    setExamAnswers(json.attempt?.answers || {});
    setExamSecondsLeft(Math.max(60, Number(json.exam?.duration_minutes || 30) * 60));
  };

  const handleSubmitExam = async () => {
    if (!runningExam) return;
    setExamSubmitting(true);
    try {
      const res = await apiFetch(`/api/lms/student/exams/${runningExam.exam.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempt_id: runningExam.attempt.id, answers: examAnswers })
      });
      const json = await res.json().catch(() => ({}));
      setExamResultMsg(json.message || json.error || 'تم تسليم الاختبار');
      setRunningExam(null);
      await loadCourse();
    } finally {
      setExamSubmitting(false);
    }
  };

  const handleQrCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setQrErr('');
    setQrMsg('');
    const res = await apiFetch('/api/lms/student/attendance/check-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_token: qrInput })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setQrErr(json.error || 'رمز الحضور غير صالح');
      return;
    }
    setQrMsg(json.message || 'تم تسجيل الحضور ✓');
    setQrInput('');
    await loadCourse();
  };

  // Interactive month calendar math
  const calendarDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [calMonth]);

  const scheduleByDay = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const ev of data?.schedule || []) {
      const iso = String(ev.date || '').slice(0, 10);
      if (!iso) continue;
      map.set(iso, [...(map.get(iso) || []), ev]);
    }
    return map;
  }, [data]);

  const BackArrow = lang === 'ar' ? ArrowRight : ArrowLeft;
  const course = data?.course;
  const summary = data?.progressSummary || {
    progressPercent: 0,
    totalLessons: 0,
    completedLessons: 0,
    remainingLessons: 0,
    totalAssignments: 0,
    completedAssignments: 0,
    totalExams: 0,
    avgExamScore: null,
    attendancePercent: 0
  };

  const tabs: Array<{ key: DetailTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
    { key: 'overview', label: t('نظرة عامة والبرنامج', 'Program Overview'), icon: BookOpen },
    { key: 'curriculum', label: t('المنهج والدروس', 'Curriculum'), icon: PlayCircle, count: summary.totalLessons },
    { key: 'assignments', label: t('التكليفات والمهام', 'Assignments'), icon: FileSpreadsheet, count: summary.totalAssignments },
    { key: 'exams', label: t('الاختبارات', 'Exams'), icon: ClipboardCheck, count: summary.totalExams },
    { key: 'announcements', label: t('الإعلانات', 'Announcements'), icon: Bell, count: (data?.announcements || []).length },
    { key: 'schedule', label: t('المواعيد والحضور', 'Schedule & Attendance'), icon: Calendar, count: (data?.schedule || []).length }
  ];

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <StudentPortalShell
      activeKey="course-detail"
      titleAr={course?.title_ar || 'تفاصيل الدورة التدريبية'}
      titleEn={course?.title_en || course?.title_ar || 'Course Details'}
      subtitleAr={course?.organizer_ar || 'مبادرة جيل رقمي آمن'}
      actions={
        <button
          type="button"
          onClick={() => navigate('/student-portal/my-courses')}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:border-blue-500 rounded-lg inline-flex items-center gap-1.5"
        >
          <BackArrow className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('عودة لدوراتي', 'My Courses')}</span>
        </button>
      }
    >
      {() => {
        if (loading) {
          return <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">{t('جارٍ تحميل مساحة الدورة...', 'Loading course workspace...')}</div>;
        }
        if (!resolvedId || !course) {
          return (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center max-w-xl mx-auto space-y-4">
              <p className="text-base font-display font-bold text-slate-900">
                {error || t('لا توجد دورة جارية لفتح الدروس حالياً', 'No Active Course Selected')}
              </p>
              <button
                type="button"
                onClick={() => navigate('/student-portal/my-courses')}
                className="px-5 py-2.5 bg-[#0a192f] text-white text-sm font-semibold rounded-xl"
              >
                {t('الانتقال إلى دوراتي', 'Go to My Courses')}
              </button>
            </div>
          );
        }

        const embedUrl = getEmbedVideoUrl(activeLesson?.video_url);
        const pct = Math.min(100, Math.max(0, Math.round(Number(summary.progressPercent || 0))));
        const objectives = splitLines(course.objectives_ar);
        const syllabus = splitLines(course.syllabus_ar);
        const filteredSchedule = selectedDay ? scheduleByDay.get(selectedDay) || [] : data.schedule || [];

        return (
          <div className="space-y-6">
            {/* Executive Course Summary Strip */}
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-12">
                <div className="lg:col-span-4">
                  <CourseCoverVisual src={course.cover_image} title={course.title_ar} className="w-full h-56 lg:h-full min-h-[220px]" />
                </div>
                <div className="lg:col-span-8 p-6 sm:p-7 flex flex-col justify-between gap-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-blue-700">
                        {data.enrollment
                          ? portalStatusLabel(data.enrollment.status, lang)
                          : data.application
                            ? portalStatusLabel(data.application.status, lang)
                            : t('معاينة البرنامج', 'Preview')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{levelLabel(course.level, lang)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{deliveryModeLabel(course.delivery_mode, lang)}</span>
                      {course.track && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{course.track}</span>
                        </>
                      )}
                    </div>

                    <h2 className="text-xl sm:text-2xl font-display font-extrabold text-slate-950 leading-snug">
                      {lang === 'en' && course.title_en ? course.title_en : course.title_ar}
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {course.summary_ar || course.description_ar}
                    </p>

                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <dt className="text-slate-500">{t('المدرب', 'Instructor')}</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5 truncate">{course.trainer_name || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">{t('المدة / الساعات', 'Duration')}</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5">
                          {course.duration_text || `${course.hours || 0} ${t('ساعة', 'hrs')}`}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">{t('عدد الجلسات', 'Sessions')}</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5 font-mono-num">
                          {course.sessions_count || summary.totalLessons || 0}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">{t('تاريخ البداية', 'Start Date')}</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5 font-mono-num">{course.start_date || '—'}</dd>
                      </div>
                    </dl>
                  </div>

                  {data.hasAccess ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-100">
                      <div className="flex-1 max-w-md space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-600">
                            {t('نسبة الإنجاز الكلية', 'Overall Progress')} ({summary.completedLessons}/{summary.totalLessons})
                          </span>
                          <span className="font-mono-num font-bold text-[#0a192f]">{pct}%</span>
                        </div>
                        <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${pct >= 100 ? 'bg-emerald-600' : 'bg-blue-700'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {data.certificate && (
                          <button
                            type="button"
                            onClick={() => navigate('/student-portal/certificates')}
                            className="px-3.5 py-2 text-xs font-semibold text-emerald-800 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 rounded-xl inline-flex items-center gap-1.5"
                          >
                            <Award className="w-4 h-4" />
                            <span>{t('عرض الشهادة', 'Certificate')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveTab('curriculum')}
                          className="px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0a192f] hover:bg-blue-800 rounded-xl inline-flex items-center gap-2 transition-colors"
                        >
                          <PlayCircle className="w-4 h-4" />
                          <span>{pct > 0 ? t('متابعة التعلم', 'Continue Learning') : t('بدء المنهج', 'Start Curriculum')}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
                      <p className="text-xs text-slate-600 flex items-center gap-2">
                        <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>
                          {data.application
                            ? t(
                                `طلبك رقم ${data.application.application_number} (${portalStatusLabel(data.application.status, 'ar')}). يفتح المحتوى الكامل فور القبول.`,
                                `Application ${data.application.application_number} (${data.application.status}). Full content unlocks once accepted.`
                              )
                            : t('المحتوى المقيد متاح للمقبولين فقط. يمكنك استعراض الدروس المجانية أو التقديم الآن.', 'Restricted lessons require admission approval.')}
                        </span>
                      </p>
                      {!data.application && course.registration_status === 'open' && (
                        <button
                          type="button"
                          onClick={() => navigate(`/courses/${course.id}/register`)}
                          className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shrink-0"
                        >
                          {t('التقدم للالتحاق', 'Apply Now')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Workspace Tabs */}
              <div className="border-t border-slate-200 px-4 sm:px-6 bg-slate-50/70 flex items-center gap-1 overflow-x-auto">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={`px-3.5 py-3.5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors ${
                        active
                          ? 'border-blue-700 text-[#0a192f]'
                          : 'border-transparent text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{tab.label}</span>
                      {typeof tab.count === 'number' && tab.count > 0 && (
                        <span className="text-[11px] font-mono-num text-slate-400">({tab.count})</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* TAB 1: OVERVIEW & PROGRESS */}
            {activeTab === 'overview' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 space-y-6">
                  {course.description_ar && (
                    <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                      <h3 className="text-base font-display font-bold text-slate-950">{t('عن البرنامج التدريبي', 'About This Program')}</h3>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{course.description_ar}</p>
                    </section>
                  )}

                  {objectives.length > 0 && (
                    <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                      <h3 className="text-base font-display font-bold text-slate-950">{t('أهداف البرنامج', 'Learning Objectives')}</h3>
                      <ul className="space-y-2.5 text-sm text-slate-700">
                        {objectives.map((obj, idx) => (
                          <li key={idx} className="flex items-start gap-2.5">
                            <CheckCircle2 className="w-4 h-4 text-blue-700 mt-1 shrink-0" />
                            <span>{obj}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {syllabus.length > 0 && (
                    <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                      <h3 className="text-base font-display font-bold text-slate-950">{t('محاور التدريب الرئيسية', 'Key Program Modules')}</h3>
                      <ol className="space-y-2.5 text-sm text-slate-700">
                        {syllabus.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-3 pb-2.5 border-b border-slate-100 last:border-0 last:pb-0">
                            <span className="font-mono-num text-xs font-bold text-blue-700 mt-0.5">{String(idx + 1).padStart(2, '0')}.</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ol>
                    </section>
                  )}

                  {(course.pass_requirements_ar || course.target_audience_ar) && (
                    <section className="bg-white border border-slate-200 rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                      {course.target_audience_ar && (
                        <div className="space-y-2">
                          <h4 className="text-sm font-display font-bold text-slate-950">{t('الفئة المستهدفة', 'Target Audience')}</h4>
                          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">{course.target_audience_ar}</p>
                        </div>
                      )}
                      <div className="space-y-2">
                        <h4 className="text-sm font-display font-bold text-slate-950">{t('متطلبات الاجتياز والشهادة', 'Completion Requirements')}</h4>
                        <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                          {course.pass_requirements_ar ||
                            t(
                              `إتمام الدروس التدريبية، تحقيق نسبة حضور لا تقل عن ${course.min_attendance_percent ?? 75}%، واجتياز الاختبارات بنسبة ${course.pass_score_percent ?? 60}% على الأقل.`,
                              `Complete lessons, reach ${course.min_attendance_percent ?? 75}% attendance, and score at least ${course.pass_score_percent ?? 60}% on assessments.`
                            )}
                        </p>
                      </div>
                    </section>
                  )}

                  {data.hasAccess && <CourseEvaluationCard courseId={resolvedId} t={t} />}
                </div>

                {/* Progress Breakdown Sidebar */}
                <aside className="lg:col-span-4 space-y-5">
                  <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                    <h3 className="text-sm font-display font-bold text-slate-950">{t('ملخص تقدمك في الدورة', 'Your Progress Breakdown')}</h3>
                    <div className="text-center py-3 border-b border-slate-100">
                      <p className="text-4xl font-display font-extrabold font-mono-num text-[#0a192f]">{pct}%</p>
                      <p className="text-xs text-slate-500 mt-1">{t('معدل الإنجاز الحالي', 'Current Completion')}</p>
                    </div>
                    <dl className="space-y-3 text-sm">
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-600">{t('الدروس المكتملة', 'Completed Lessons')}</dt>
                        <dd className="font-mono-num font-bold text-emerald-700">{summary.completedLessons}</dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-600">{t('الدروس المتبقية', 'Remaining Lessons')}</dt>
                        <dd className="font-mono-num font-bold text-slate-900">{summary.remainingLessons}</dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-600">{t('التكليفات المسلمة', 'Submitted Assignments')}</dt>
                        <dd className="font-mono-num font-bold text-slate-900">
                          {summary.completedAssignments}/{summary.totalAssignments}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-600">{t('نسبة الحضور', 'Attendance Rate')}</dt>
                        <dd className="font-mono-num font-bold text-blue-700">{summary.attendancePercent}%</dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-600">{t('متوسط الاختبارات', 'Average Exam Score')}</dt>
                        <dd className="font-mono-num font-bold text-slate-900">
                          {summary.avgExamScore !== null ? `${summary.avgExamScore}%` : '—'}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                    <h3 className="text-sm font-display font-bold text-slate-950">{t('المدرب المسؤول', 'Program Instructor')}</h3>
                    <div className="flex items-center gap-3">
                      {data.instructor?.avatar_url ? (
                        <img src={data.instructor.avatar_url} alt={course.trainer_name} className="w-12 h-12 rounded-full object-cover border border-slate-200" />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-slate-100 text-[#0a192f] flex items-center justify-center shrink-0">
                          <User className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-950 truncate">{data.instructor?.full_name || course.trainer_name || 'هيئة التدريب'}</p>
                        <p className="text-xs text-slate-500 truncate">{data.instructor?.title_ar || course.organizer_ar}</p>
                      </div>
                    </div>
                    {data.instructor?.qualifications && (
                      <p className="text-xs text-slate-600 leading-relaxed pt-2 border-t border-slate-100">{data.instructor.qualifications}</p>
                    )}
                    {data.hasAccess && course.meeting_url && (
                      <a
                        href={course.meeting_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 w-full py-2.5 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl inline-flex items-center justify-center gap-2"
                      >
                        <Video className="w-4 h-4" />
                        <span>{t('دخول قاعة المحاضرات المباشرة', 'Join Live Classroom')}</span>
                      </a>
                    )}
                  </section>
                </aside>
              </div>
            )}

            {/* TAB 2: CURRICULUM & LESSON PLAYER */}
            {activeTab === 'curriculum' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Modules Sidebar */}
                <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-sm font-display font-bold text-slate-950">{t('محتوى المنهج التدريبي', 'Course Curriculum')}</h3>
                    <span className="text-xs font-mono-num text-slate-500">
                      {summary.completedLessons}/{summary.totalLessons}
                    </span>
                  </div>
                  {(data.modules || []).length === 0 ? (
                    <p className="p-6 text-xs text-slate-500 text-center">
                      {t('لم تتم إضافة وحدات أو دروس لهذه الدورة بعد.', 'No modules or lessons have been published yet.')}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {(data.modules || []).map((mod: any, mIdx: number) => {
                        const isOpen = openModules[mod.id] ?? true;
                        const modDone = (mod.lessons || []).filter((l: any) => l.is_completed).length;
                        return (
                          <div key={mod.id}>
                            <button
                              type="button"
                              onClick={() => setOpenModules((p) => ({ ...p, [mod.id]: !isOpen }))}
                              className="w-full px-4 py-3.5 bg-slate-50/80 hover:bg-slate-100/80 flex items-center justify-between gap-2 text-start"
                            >
                              <div className="min-w-0">
                                <p className="text-[11px] font-mono-num font-semibold text-blue-700">
                                  {t(`الوحدة ${mIdx + 1}`, `Module ${mIdx + 1}`)} · {modDone}/{(mod.lessons || []).length}
                                </p>
                                <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">{mod.title_ar}</p>
                              </div>
                              <ChevronDown className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {isOpen && (
                              <div className="divide-y divide-slate-100">
                                {(mod.lessons || []).map((lesson: any) => {
                                  const selected = activeLesson?.id === lesson.id;
                                  return (
                                    <button
                                      key={lesson.id}
                                      type="button"
                                      onClick={() => setActiveLessonId(lesson.id)}
                                      className={`w-full px-4 py-3 flex items-start gap-2.5 text-start transition-colors ${
                                        selected ? 'bg-blue-50 text-[#0a192f]' : 'hover:bg-slate-50 text-slate-700'
                                      }`}
                                    >
                                      {lesson.locked ? (
                                        <Lock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                                      ) : lesson.is_completed ? (
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                                      ) : (
                                        <Play className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <p className={`text-xs leading-snug ${selected ? 'font-bold' : 'font-medium'}`}>{lesson.title_ar}</p>
                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                          {lesson.duration_minutes ? `${lesson.duration_minutes} ${t('دقيقة', 'min')}` : lesson.lesson_type}
                                          {lesson.is_free_preview ? ` · ${t('معاينة مجانية', 'Free preview')}` : ''}
                                        </p>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </aside>

                {/* Active Lesson Viewport */}
                <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  {!activeLesson ? (
                    <div className="p-12 text-center text-sm text-slate-500">
                      {t('اختر درساً من قائمة المنهج للبدء.', 'Select a lesson from the curriculum to begin.')}
                    </div>
                  ) : activeLesson.locked ? (
                    <div className="p-12 text-center space-y-3">
                      <Lock className="w-10 h-10 text-slate-400 mx-auto" />
                      <h3 className="text-lg font-display font-bold text-slate-900">{activeLesson.title_ar}</h3>
                      <p className="text-sm text-slate-600 max-w-md mx-auto">
                        {t('هذا الدرس مقيد للمتدربين المقبولين في البرنامج فقط.', 'This lesson is locked until your enrollment is approved.')}
                      </p>
                    </div>
                  ) : (
                    <div>
                      {activeLesson.video_url && (
                        <div className="bg-slate-950 aspect-video w-full">
                          {embedUrl ? (
                            <iframe
                              src={embedUrl}
                              title={activeLesson.title_ar}
                              className="w-full h-full border-0"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          ) : (
                            <video
                              key={activeLesson.id}
                              src={activeLesson.video_url}
                              controls
                              className="w-full h-full"
                              onTimeUpdate={(e) => handleVideoTimeUpdate(activeLesson.id, e.currentTarget.currentTime)}
                            />
                          )}
                        </div>
                      )}

                      <div className="p-6 space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="space-y-1">
                            <p className="text-xs text-slate-500">
                              {activeLesson.scheduled_at && <span className="font-mono-num">{activeLesson.scheduled_at} · </span>}
                              {activeLesson.duration_minutes ? `${activeLesson.duration_minutes} ${t('دقيقة', 'minutes')}` : ''}
                              {activeLesson.watched_seconds > 0
                                ? ` · ${t('تمت مشاهدة', 'Watched')} ${Math.ceil(activeLesson.watched_seconds / 60)} ${t('د', 'm')}`
                                : ''}
                            </p>
                            <h3 className="text-xl font-display font-bold text-slate-950">{activeLesson.title_ar}</h3>
                          </div>
                          {data.hasAccess && (
                            <button
                              type="button"
                              disabled={savingProgress}
                              onClick={() => void toggleLessonComplete(activeLesson)}
                              className={`px-4 py-2 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                                activeLesson.is_completed
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-[#0a192f] hover:bg-blue-800 text-white'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>
                                {activeLesson.is_completed ? t('مكتمل ✓ (اضغط للإلغاء)', 'Completed ✓') : t('تحديد الدرس كمكتمل', 'Mark as Complete')}
                              </span>
                            </button>
                          )}
                        </div>

                        {activeLesson.meeting_url && (
                          <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <p className="text-xs font-bold text-sky-950">{t('محاضرة مباشرة أونلاين', 'Live Online Session')}</p>
                              <p className="text-xs text-sky-800 mt-0.5">{activeLesson.scheduled_at || t('اضغط للانضمام إلى قاعة الاجتماع', 'Click to enter live meeting room')}</p>
                            </div>
                            <a
                              href={activeLesson.meeting_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg inline-flex items-center gap-1.5 shrink-0"
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span>{t('انضم للمحاضرة', 'Join Live')}</span>
                            </a>
                          </div>
                        )}

                        {activeLesson.summary_ar && <p className="text-sm font-medium text-slate-700">{activeLesson.summary_ar}</p>}
                        {activeLesson.content_ar && (
                          <div className="text-sm text-slate-700 leading-loose whitespace-pre-line border-t border-slate-100 pt-4">
                            {activeLesson.content_ar}
                          </div>
                        )}

                        {(activeLesson.attachments || []).length > 0 && (
                          <div className="border-t border-slate-100 pt-4 space-y-2.5">
                            <h4 className="text-xs font-bold text-slate-900">{t('الملفات والمواد التعليمية المرفقة', 'Attachments & Materials')}</h4>
                            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                              {activeLesson.attachments.map((att: any) => (
                                <div key={att.id} className="px-4 py-3 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                                    <span className="text-xs sm:text-sm font-medium text-slate-800 truncate">{att.title_ar}</span>
                                  </div>
                                  {att.allow_download ? (
                                    <a
                                      href={att.file_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      download
                                      className="px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1 shrink-0"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>{t('تحميل', 'Download')}</span>
                                    </a>
                                  ) : (
                                    <a
                                      href={att.file_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-xs font-semibold text-slate-600 hover:text-blue-700 shrink-0"
                                    >
                                      {t('عرض', 'View')}
                                    </a>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 3: ASSIGNMENTS */}
            {activeTab === 'assignments' && (
              <div className="space-y-4">
                {assignMsg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm">{assignMsg}</div>}
                {assignErr && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm">{assignErr}</div>}

                {(data.assignments || []).length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                    {t('لا توجد تكليفات مطلوبة في هذه الدورة حالياً.', 'No assignments published for this course yet.')}
                  </div>
                ) : (
                  (data.assignments || []).map((a: any) => {
                    const sub = a.submission;
                    const canSubmit = data.hasAccess && (!sub || a.allow_resubmit || sub.status === 'returned');
                    return (
                      <article key={a.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-xs text-slate-500">
                              <span className={sub?.status === 'graded' ? 'text-emerald-700 font-semibold' : sub?.status === 'returned' ? 'text-amber-700 font-semibold' : sub ? 'text-blue-700 font-semibold' : 'text-slate-600 font-semibold'}>
                                {sub?.status === 'graded'
                                  ? t('تم التقييم', 'Graded')
                                  : sub?.status === 'returned'
                                    ? t('مُعاد للتعديل', 'Returned for Revision')
                                    : sub
                                      ? t('تم التسليم — بانتظار المراجعة', 'Submitted')
                                      : t('لم يُسلّم بعد', 'Pending Submission')}
                              </span>
                              {a.due_at && ` · ${t('موعد التسليم:', 'Due:')} ${a.due_at}`}
                              {` · ${t('الدرجة القصوى:', 'Max score:')} ${a.max_score}`}
                            </p>
                            <h3 className="text-base sm:text-lg font-display font-bold text-slate-950">{a.title_ar}</h3>
                          </div>
                          {sub?.score !== null && sub?.score !== undefined && (
                            <p className="text-lg font-mono-num font-extrabold text-emerald-700 shrink-0">
                              {sub.score} / {a.max_score}
                            </p>
                          )}
                        </div>

                        {a.description_ar && <p className="text-sm text-slate-700">{a.description_ar}</p>}
                        {a.instructions_ar && <p className="text-xs text-slate-600 whitespace-pre-line bg-slate-50 p-3.5 rounded-xl border border-slate-100">{a.instructions_ar}</p>}

                        <div className="flex flex-wrap items-center gap-3">
                          {a.attachment_url && (
                            <a
                              href={a.attachment_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-2 text-xs font-semibold text-blue-700 border border-blue-200 bg-blue-50/50 rounded-xl inline-flex items-center gap-1.5"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{a.attachment_name || t('تحميل ملف التعليمات', 'Download Handout')}</span>
                            </a>
                          )}
                          {canSubmit && submittingAssignId !== a.id && (
                            <button
                              type="button"
                              onClick={() => {
                                setSubmittingAssignId(a.id);
                                setAssignAnswer(sub?.answer_text || '');
                                setAssignFile(null);
                              }}
                              className="px-4 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl inline-flex items-center gap-1.5"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>{sub ? t('إعادة تسليم الإجابة', 'Resubmit') : t('رفع وتسليم الإجابة', 'Submit Assignment')}</span>
                            </button>
                          )}
                        </div>

                        {sub && (
                          <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                            <p>{t('آخر تسليم:', 'Last submitted:')} <span className="font-mono-num">{sub.submitted_at}</span></p>
                            {sub.file_url && (
                              <a href={sub.file_url} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline inline-flex items-center gap-1">
                                <FileText className="w-3.5 h-3.5" />
                                <span>{sub.file_name || t('الملف المرفق', 'Uploaded file')}</span>
                              </a>
                            )}
                            {sub.feedback_ar && (
                              <p className="text-slate-800 pt-1">
                                <strong>{t('ملاحظات المدرب:', 'Instructor feedback:')}</strong> {sub.feedback_ar}
                              </p>
                            )}
                          </div>
                        )}

                        {submittingAssignId === a.id && (
                          <div className="pt-4 border-t border-slate-200 space-y-3">
                            <textarea
                              rows={4}
                              value={assignAnswer}
                              onChange={(e) => setAssignAnswer(e.target.value)}
                              placeholder={t('اكتب إجابتك أو ملاحظات التسليم هنا...', 'Write your answer or notes here...')}
                              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                            />
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp"
                              onChange={(e) => setAssignFile(e.target.files?.[0] || null)}
                              className="block w-full text-xs text-slate-600"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleSubmitAssignment(a.id)}
                                className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl"
                              >
                                {t('تأكيد التسليم', 'Confirm Submission')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSubmittingAssignId(null)}
                                className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-xl"
                              >
                                {t('إلغاء', 'Cancel')}
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB 4: EXAMS & INTERACTIVE RUNNER */}
            {activeTab === 'exams' && (
              <div className="space-y-4">
                {examResultMsg && (
                  <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 text-sm font-medium">{examResultMsg}</div>
                )}

                {runningExam ? (
                  <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
                    <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
                      <div>
                        <h3 className="text-lg font-display font-bold text-slate-950">{runningExam.exam.title_ar}</h3>
                        <p className="text-xs text-slate-500">
                          {t(`المحاولة رقم ${runningExam.attempt.attempt_number}`, `Attempt #${runningExam.attempt.attempt_number}`)} · {runningExam.questions.length} {t('سؤال', 'questions')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0a192f] text-white font-mono-num text-sm font-bold">
                        <Clock className="w-4 h-4 text-sky-300" />
                        <span>{formatTimer(examSecondsLeft)}</span>
                      </div>
                    </div>

                    <div className="space-y-6">
                      {runningExam.questions.map((q: any, idx: number) => (
                        <div key={q.id} className="pb-5 border-b border-slate-100 last:border-0 space-y-3">
                          <p className="text-sm font-bold text-slate-900">
                            <span className="font-mono-num text-blue-700">{idx + 1}. </span>
                            {q.question_text}
                            <span className="text-xs font-normal text-slate-500"> ({q.points} {t('درجة', 'pts')})</span>
                          </p>
                          {(q.question_type === 'mcq' || q.question_type === 'true_false') ? (
                            <div className="space-y-2">
                              {(q.options || []).map((opt: string) => (
                                <label
                                  key={opt}
                                  className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer text-sm ${
                                    examAnswers[String(q.id)] === opt ? 'border-blue-600 bg-blue-50/60 font-semibold text-slate-950' : 'border-slate-200 hover:bg-slate-50'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`q_${q.id}`}
                                    checked={examAnswers[String(q.id)] === opt}
                                    onChange={() => setExamAnswers((p) => ({ ...p, [String(q.id)]: opt }))}
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <textarea
                              rows={q.question_type === 'essay' ? 5 : 2}
                              value={examAnswers[String(q.id)] || ''}
                              onChange={(e) => setExamAnswers((p) => ({ ...p, [String(q.id)]: e.target.value }))}
                              placeholder={t('اكتب إجابتك هنا...', 'Write your answer here...')}
                              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => setRunningExam(null)}
                        className="px-4 py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 rounded-xl"
                      >
                        {t('إغلاق مؤقت', 'Exit')}
                      </button>
                      <button
                        type="button"
                        disabled={examSubmitting}
                        onClick={() => void handleSubmitExam()}
                        className="px-6 py-2.5 text-xs sm:text-sm font-semibold bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white rounded-xl"
                      >
                        {examSubmitting ? t('جارٍ التسليم...', 'Submitting...') : t('تسليم الاختبار', 'Submit Exam')}
                      </button>
                    </div>
                  </section>
                ) : (data.exams || []).length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                    {t('لا توجد اختبارات منشورة في هذه الدورة حالياً.', 'No exams published for this course yet.')}
                  </div>
                ) : (
                  (data.exams || []).map((ex: any) => {
                    const submitted = (ex.attempts || []).filter((a: any) => a.status !== 'in_progress');
                    const remaining = Math.max(0, Number(ex.max_attempts || 1) - submitted.length);
                    return (
                      <article key={ex.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-xs text-slate-500">
                              {ex.question_count} {t('سؤال', 'questions')} · {ex.duration_minutes} {t('دقيقة', 'min')} · {t('النجاح:', 'Pass:')} {ex.pass_score}% · {t('محاولات متبقية:', 'Attempts left:')} {remaining}
                              {ex.scheduled_at ? ` · ${ex.scheduled_at}` : ''}
                            </p>
                            <h3 className="text-base sm:text-lg font-display font-bold text-slate-950">{ex.title_ar}</h3>
                            {ex.description_ar && <p className="text-xs text-slate-600">{ex.description_ar}</p>}
                          </div>
                          {data.hasAccess && remaining > 0 && ex.question_count > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleStartExam(ex.id)}
                              className="px-4 py-2.5 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl shrink-0"
                            >
                              {t('بدء الاختبار', 'Start Exam')}
                            </button>
                          )}
                        </div>
                        {submitted.length > 0 && (
                          <div className="overflow-x-auto border-t border-slate-100 pt-3">
                            <table className="w-full text-xs text-start">
                              <thead className="text-slate-500 border-b border-slate-100">
                                <tr>
                                  <th className="py-2 font-medium text-start">{t('المحاولة', 'Attempt')}</th>
                                  <th className="py-2 font-medium text-start">{t('تاريخ التسليم', 'Submitted')}</th>
                                  <th className="py-2 font-medium text-start">{t('الدرجة', 'Score')}</th>
                                  <th className="py-2 font-medium text-start">{t('الحالة', 'Result')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {submitted.map((at: any) => (
                                  <tr key={at.id}>
                                    <td className="py-2 font-mono-num">#{at.attempt_number}</td>
                                    <td className="py-2 font-mono-num text-slate-600">{at.submitted_at}</td>
                                    <td className="py-2 font-mono-num font-bold">
                                      {at.total_score !== null ? `${at.total_score}/${at.max_score} (${at.percentage}%)` : t('قيد الإعلان', 'Hidden')}
                                    </td>
                                    <td className="py-2 font-semibold">
                                      {at.status === 'pending_review' ? (
                                        <span className="text-amber-700">{t('بانتظار التصحيح', 'Pending grading')}</span>
                                      ) : at.passed ? (
                                        <span className="text-emerald-700">{t('ناجح', 'Passed')}</span>
                                      ) : (
                                        <span className="text-red-700">{t('لم يجتز', 'Not passed')}</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB 5: ANNOUNCEMENTS */}
            {activeTab === 'announcements' && (
              <div className="space-y-4">
                {(data.announcements || []).length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                    {t('لا توجد إعلانات لهذه الدورة حالياً.', 'No announcements posted yet.')}
                  </div>
                ) : (
                  (data.announcements || []).map((an: any) => (
                    <article key={an.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        {Boolean(an.is_pinned) && <Pin className="w-3.5 h-3.5 text-blue-700" />}
                        <span className="font-semibold text-slate-700">{an.author_name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{String(an.created_at || '').slice(0, 16)}</span>
                        {an.priority === 'urgent' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-red-700 font-semibold">{t('عاجل', 'Urgent')}</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-display font-bold text-slate-950">{an.title_ar}</h3>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{an.body_ar}</p>
                    </article>
                  ))
                )}
              </div>
            )}

            {/* TAB 6: INTERACTIVE SCHEDULE CALENDAR & ATTENDANCE */}
            {activeTab === 'schedule' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-display font-bold text-slate-950">
                      {calMonth.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', { month: 'long', year: 'numeric' })}
                    </h3>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                      >
                        {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                      >
                        {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
                    {(lang === 'ar' ? ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']).map((d) => (
                      <div key={d} className="py-1">{d}</div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {calendarDays.map((cell, i) => {
                      if (!cell) return <div key={`empty-${i}`} className="h-9" />;
                      const hasEv = scheduleByDay.has(cell.iso);
                      const isSel = selectedDay === cell.iso;
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          onClick={() => setSelectedDay(isSel ? '' : cell.iso)}
                          className={`h-9 rounded-lg text-xs font-mono-num relative flex items-center justify-center transition-colors ${
                            isSel
                              ? 'bg-[#0a192f] text-white font-bold'
                              : hasEv
                                ? 'bg-blue-50 text-blue-800 font-bold hover:bg-blue-100'
                                : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {cell.day}
                          {hasEv && !isSel && <span className="w-1.5 h-1.5 rounded-full bg-blue-700 absolute bottom-1" />}
                        </button>
                      );
                    })}
                  </div>
                  {selectedDay && (
                    <button type="button" onClick={() => setSelectedDay('')} className="text-xs text-blue-700 hover:underline">
                      {t('عرض جميع المواعيد', 'Show all dates')}
                    </button>
                  )}

                  {data.hasAccess && (
                    <form onSubmit={handleQrCheckIn} className="pt-4 border-t border-slate-200 space-y-2.5">
                      <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 text-blue-700" />
                        <span>{t('تسجيل الحضور السريع (رمز QR)', 'Quick QR Attendance Check-In')}</span>
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={qrInput}
                          onChange={(e) => setQrInput(e.target.value)}
                          placeholder="ATT-1-XXXXXXXX"
                          className="flex-1 px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-xl"
                        />
                        <button type="submit" className="px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl">
                          {t('تسجيل', 'Check In')}
                        </button>
                      </div>
                      {qrMsg && <p className="text-xs text-emerald-700 font-medium">{qrMsg}</p>}
                      {qrErr && <p className="text-xs text-red-600 font-medium">{qrErr}</p>}
                    </form>
                  )}
                </section>

                <div className="lg:col-span-7 space-y-5">
                  <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                    <h3 className="text-sm font-display font-bold text-slate-950">
                      {selectedDay ? `${t('مواعيد يوم', 'Schedule for')} ${selectedDay}` : t('المواعيد والجدول التدريبي', 'Upcoming Training Schedule')}
                    </h3>
                    {filteredSchedule.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">{t('لا توجد مواعيد مجدولة في هذا النطاق.', 'No scheduled items.')}</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {filteredSchedule.map((ev: any) => (
                          <div key={ev.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">{ev.title}</p>
                              <p className="text-xs text-slate-500 font-mono-num">{ev.date} · {ev.meta}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {data.hasAccess && (data.attendanceSessions || []).length > 0 && (
                    <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-display font-bold text-slate-950">{t('سجل الحضور والغياب', 'Attendance Record')}</h3>
                        <span className="text-xs font-mono-num font-bold text-blue-700">{summary.attendancePercent}%</span>
                      </div>
                      <div className="divide-y divide-slate-100 text-xs">
                        {data.attendanceSessions.map((s: any) => (
                          <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <p className="font-semibold text-slate-900">{s.title_ar}</p>
                              <p className="text-slate-500 font-mono-num">{s.session_date}</p>
                            </div>
                            <span className={s.attendance_status === 'present' ? 'text-emerald-700 font-semibold' : s.attendance_status === 'late' ? 'text-amber-700 font-semibold' : s.attendance_status === 'absent' ? 'text-red-700 font-semibold' : 'text-slate-500'}>
                              {s.attendance_status === 'present'
                                ? t('حاضر', 'Present')
                                : s.attendance_status === 'late'
                                  ? t('متأخر', 'Late')
                                  : s.attendance_status === 'absent'
                                    ? t('غائب', 'Absent')
                                    : t('لم يُسجّل', 'Unmarked')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      }}
    </StudentPortalShell>
  );
};

const CourseEvaluationCard: React.FC<{
  courseId: number;
  t: (ar: string, en: string) => string;
}> = ({ courseId, t }) => {
  const [rating, setRating] = useState<number>(5);
  const [instructorRating, setInstructorRating] = useState<number>(5);
  const [contentRating, setContentRating] = useState<number>(5);
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (!courseId) return;
    apiFetch(`/api/lms/public/courses/${courseId}/evaluations`)
      .then((r) => r.json())
      .catch(() => {});
  }, [courseId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) return;
    setSubmitting(true);
    setSavedMsg('');
    setErrMsg('');
    try {
      const res = await apiFetch(`/api/lms/student/courses/${courseId}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating,
          instructor_rating: instructorRating,
          content_rating: contentRating,
          feedback_ar: feedback.trim()
        })
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || t('تعذر حفظ التقييم', 'Failed to save evaluation'));
      setSavedMsg(d.message || t('تم حفظ تقييمك للدورة التدريبية بنجاح.', 'Evaluation submitted successfully.'));
    } catch (err: any) {
      setErrMsg(err?.message || t('تعذر إرسال التقييم', 'Failed to submit evaluation'));
    } finally {
      setSubmitting(false);
    }
  };

  const renderStarPicker = (value: number, onChange: (n: number) => void, label: string) => (
    <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      <div className="flex items-center gap-1" dir="ltr">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-label={`${label} ${n}`}
            className="p-0.5 transition-transform hover:scale-110"
          >
            <Star
              className={`w-4 h-4 ${
                n <= value ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
      <div>
        <h2 className="text-base font-display font-bold text-slate-950">
          {t('تقييم البرنامج التدريبي والمدرب', 'Evaluate Course & Instructor')}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {t('يساعدنا رأيك على تطوير جودة المحتوى التدريبي وبرامج المبادرة.', 'Your feedback helps us continuously improve our training quality.')}
        </p>
      </div>

      {savedMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800">
          {savedMsg}
        </div>
      )}
      {errMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
          {errMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {renderStarPicker(rating, setRating, t('التقييم العام للدورة', 'Overall Rating'))}
          {renderStarPicker(instructorRating, setInstructorRating, t('تقييم أداء المدرب', 'Instructor Rating'))}
          {renderStarPicker(contentRating, setContentRating, t('جودة المحتوى العلمي', 'Content Quality'))}
        </div>

        <textarea
          rows={3}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder={t('اكتب ملاحظاتك أو مقترحاتك حول الدورة التدريبية (اختياري)...', 'Write your comments or suggestions (optional)...')}
          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60"
          >
            {submitting ? t('جارٍ الحفظ...', 'Saving...') : t('إرسال التقييم', 'Submit Evaluation')}
          </button>
        </div>
      </form>
    </section>
  );
};
