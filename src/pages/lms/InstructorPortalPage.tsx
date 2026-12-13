import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  GraduationCap,
  LogOut,
  Megaphone,
  Plus,
  QrCode,
  Trash2,
  Upload,
  Users,
  Video,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';
import { type LmsCourse, deliveryModeLabel } from '../../lib/lmsTypes';
import { CourseCoverVisual } from './StudentCoursesPage';
import { InstructorLiveSection } from '../academy/InstructorLiveSection';

type TabKey = 'live-academy' | 'courses' | 'curriculum' | 'exams' | 'assignments' | 'attendance' | 'trainees' | 'announcements';

export const InstructorPortalPage: React.FC = () => {
  const { user, logout, navigate, settings } = useApp();
  const [instructor, setInstructor] = useState<any>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0);
  const [courseData, setCourseData] = useState<any>(null);
  const [tab, setTab] = useState<TabKey>('courses');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Quick forms
  const [modTitle, setModTitle] = useState('');
  const [lessonForm, setLessonForm] = useState({
    module_id: '',
    title_ar: '',
    lesson_type: 'video',
    duration_minutes: '30',
    scheduled_at: '',
    video_url: '',
    meeting_url: '',
    content_ar: '',
    is_free_preview: false
  });
  const [attUploadLessonId, setAttUploadLessonId] = useState<number>(0);
  const [attTitle, setAttTitle] = useState('');
  const [uploading, setUploading] = useState(false);

  const [examForm, setExamForm] = useState({
    title_ar: '',
    description_ar: '',
    scheduled_at: '',
    duration_minutes: '30',
    pass_score: '60',
    max_attempts: '1',
    shuffle_questions: true
  });
  const [qExamId, setQExamId] = useState<number>(0);
  const [qForm, setQForm] = useState({
    question_type: 'mcq',
    question_text: '',
    options_text: '',
    correct_answer: '',
    points: '1'
  });

  const [assignForm, setAssignForm] = useState({
    title_ar: '',
    description_ar: '',
    instructions_ar: '',
    due_at: '',
    max_score: '100',
    allow_resubmit: true
  });

  const [sessionForm, setSessionForm] = useState({
    title_ar: '',
    session_date: new Date().toISOString().slice(0, 10),
    session_mode: 'online'
  });
  const [activeSessionModal, setActiveSessionModal] = useState<{ session: any; records: any[] } | null>(null);

  const [annForm, setAnnForm] = useState({ title_ar: '', body_ar: '', priority: 'normal', is_pinned: false });
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { score: string; feedback: string }>>({});

  const flash = (msg: string, isErr = false) => {
    if (isErr) {
      setErrMsg(msg);
      setNotice('');
    } else {
      setNotice(msg);
      setErrMsg('');
    }
  };

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setAuthError('');
    try {
      const res = await apiFetch('/api/lms/instructor/dashboard');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'يجب تسجيل الدخول بحساب مدرب معتمد');
      setInstructor(data.instructor);
      setCourses(data.courses || []);
      if ((data.courses || []).length > 0 && !selectedCourseId) {
        setSelectedCourseId(data.courses[0].id);
      }
    } catch (e: any) {
      setAuthError(e.message);
    } finally {
      setLoading(false);
    }
  }, [selectedCourseId]);

  const loadCourseFull = useCallback(async (cid: number) => {
    if (!cid) {
      setCourseData(null);
      return;
    }
    try {
      const res = await apiFetch(`/api/lms/manage/courses/${cid}/full`);
      const data = await res.json();
      if (res.ok) setCourseData(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (selectedCourseId) loadCourseFull(selectedCourseId);
  }, [selectedCourseId, loadCourseFull]);

  const uploadFile = async (kind: 'docs' | 'videos', file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch(`/api/lms/admin/upload/${kind}`, { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر رفع الملف');
      return data;
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600" dir="rtl">
        جارٍ تحميل بوابة المدرب...
      </div>
    );
  }

  if (authError || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <GraduationCap className="w-10 h-10 text-[#0a192f] mx-auto" />
          <h1 className="text-xl font-display font-bold text-slate-950">بوابة المدربين — مبادرة جيل رقمي آمن</h1>
          <p className="text-sm text-slate-600">{authError || 'يرجى تسجيل الدخول بحساب مدرب معتمد للوصول إلى الدورات المسندة.'}</p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/student-portal')}
              className="px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold"
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium"
            >
              الموقع الرئيسي
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'live-academy', label: 'المحاضرات المباشرة والقاعات', icon: Video },
    { id: 'courses', label: 'الدورات المسندة', icon: BookOpen },
    { id: 'curriculum', label: 'المنهج والملفات', icon: FileText },
    { id: 'exams', label: 'الاختبارات والتصحيح', icon: ClipboardCheck },
    { id: 'assignments', label: 'التكليفات والمراجعة', icon: FileCheck2 },
    { id: 'attendance', label: 'الحضور والغياب (QR)', icon: QrCode },
    { id: 'trainees', label: 'تقدم المتدربين', icon: Users },
    { id: 'announcements', label: 'إعلانات الدورة', icon: Megaphone }
  ];

  const inputCls = 'w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-600';
  const logoUrl = settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';

  const openSessionRecords = async (sessionId: number) => {
    const res = await apiFetch(`/api/lms/manage/attendance-sessions/${sessionId}/records`);
    const data = await res.json();
    if (res.ok) setActiveSessionModal(data);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900" dir="rtl">
      {/* Sidebar */}
      <aside className="w-64 bg-[#0a192f] text-slate-100 hidden lg:flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-800 flex items-center gap-3">
          <img src={logoUrl} alt="مبادرة جيل رقمي آمن" className="w-9 h-9 rounded-lg object-cover bg-white" />
          <div className="min-w-0">
            <p className="text-sm font-display font-bold truncate">بوابة المدرب</p>
            <p className="text-[11px] text-sky-300 truncate">{instructor?.full_name || user.name}</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
                  active ? 'bg-blue-700 text-white font-semibold' : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1.5 text-xs">
          {user.adminRole && (
            <button
              type="button"
              onClick={() => navigate('/admin/lms')}
              className="w-full py-2 px-3 rounded-lg border border-slate-700 text-sky-300 hover:bg-slate-800 text-start"
            >
              لوحة إدارة التدريب (LMS)
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/student-portal')}
            className="w-full py-2 px-3 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 text-start"
          >
            بوابة المتدرب
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full py-2 px-3 rounded-lg text-rose-300 hover:bg-rose-950/50 inline-flex items-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-display font-bold text-slate-950">
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
            <p className="text-xs text-slate-500">مبادرة جيل رقمي آمن · إدارة الدورات المسندة للمدرب</p>
          </div>
          {courses.length > 0 && (
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(Number(e.target.value))}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 font-medium max-w-xs"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title_ar}</option>
              ))}
            </select>
          )}
        </header>

        {/* Mobile Nav */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-3 py-2 flex gap-1.5 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap ${
                tab === item.id ? 'bg-[#0a192f] text-white font-semibold' : 'text-slate-700 bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="p-4 sm:p-6 space-y-6 max-w-6xl w-full mx-auto">
          {notice && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm">{notice}</div>}
          {errMsg && <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-sm">{errMsg}</div>}

          {tab === 'live-academy' ? (
            <InstructorLiveSection selectedCourseId={selectedCourseId || undefined} />
          ) : courses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
              <BookOpen className="w-9 h-9 text-slate-400 mx-auto" />
              <h2 className="text-lg font-bold text-slate-900">لا توجد دورات مسندة إليك حالياً</h2>
              <p className="text-sm text-slate-600">تواصل مع إدارة التدريب لإسناد البرامج التدريبية لحسابك.</p>
            </div>
          ) : tab === 'courses' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {courses.map((c: LmsCourse & { pending_submissions?: number; pending_exams?: number }) => (
                <div key={c.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  <div className="h-40 bg-[#0a192f]">
                    <CourseCoverVisual src={c.cover_image} title={c.title_ar} className="w-full h-full object-cover" />
                  </div>
                  <div className="p-4 flex-1 flex flex-col space-y-3">
                    <h3 className="font-bold text-slate-950 line-clamp-2">{c.title_ar}</h3>
                    <p className="text-xs text-slate-500">
                      {deliveryModeLabel(c.delivery_mode, 'ar')} · {c.enrolled_count || 0} متدرب · {c.lessons_count || 0} درس
                    </p>
                    <p className="text-xs text-slate-600">
                      تسليمات بانتظار التقييم: <strong className="font-mono-num">{c.pending_submissions || 0}</strong> · اختبارات مقالية: <strong className="font-mono-num">{c.pending_exams || 0}</strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCourseId(c.id);
                        setTab('curriculum');
                      }}
                      className="mt-auto w-full py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                    >
                      إدارة الدورة
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : !courseData ? (
            <div className="text-sm text-slate-500 py-10 text-center">جارٍ تحميل بيانات الدورة...</div>
          ) : tab === 'curriculum' ? (
            <div className="space-y-6">
              {/* Add Module */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch(`/api/lms/manage/courses/${selectedCourseId}/modules`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title_ar: modTitle })
                  });
                  if (res.ok) {
                    setModTitle('');
                    flash('تمت إضافة الوحدة التدريبية');
                    loadCourseFull(selectedCourseId);
                  } else {
                    const d = await res.json();
                    flash(d.error || 'تعذرت الإضافة', true);
                  }
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row gap-3"
              >
                <input
                  type="text"
                  required
                  placeholder="عنوان وحدة تدريبية جديدة..."
                  value={modTitle}
                  onChange={(e) => setModTitle(e.target.value)}
                  className={inputCls}
                />
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#0a192f] text-white text-sm font-semibold shrink-0 inline-flex items-center gap-1.5">
                  <Plus className="w-4 h-4" />إضافة وحدة
                </button>
              </form>

              {/* Add Lesson */}
              {(courseData.modules || []).length > 0 && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await apiFetch(`/api/lms/manage/courses/${selectedCourseId}/lessons`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ ...lessonForm, module_id: Number(lessonForm.module_id || courseData.modules[0].id) })
                    });
                    if (res.ok) {
                      setLessonForm({ module_id: '', title_ar: '', lesson_type: 'video', duration_minutes: '30', scheduled_at: '', video_url: '', meeting_url: '', content_ar: '', is_free_preview: false });
                      flash('تمت إضافة الدرس بنجاح');
                      loadCourseFull(selectedCourseId);
                    } else {
                      const d = await res.json();
                      flash(d.error || 'تعذر حفظ الدرس', true);
                    }
                  }}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                >
                  <h2 className="text-sm font-bold text-slate-950">إضافة درس جديد</h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <select
                      value={lessonForm.module_id || courseData.modules[0]?.id || ''}
                      onChange={(e) => setLessonForm({ ...lessonForm, module_id: e.target.value })}
                      className={inputCls}
                    >
                      {courseData.modules.map((m: any) => <option key={m.id} value={m.id}>{m.title_ar}</option>)}
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="عنوان الدرس"
                      value={lessonForm.title_ar}
                      onChange={(e) => setLessonForm({ ...lessonForm, title_ar: e.target.value })}
                      className={inputCls}
                    />
                    <select
                      value={lessonForm.lesson_type}
                      onChange={(e) => setLessonForm({ ...lessonForm, lesson_type: e.target.value })}
                      className={inputCls}
                    >
                      <option value="video">فيديو مسجل</option>
                      <option value="live">محاضرة مباشرة</option>
                      <option value="reading">محتوى قرائي</option>
                      <option value="file">ملف تعليمي</option>
                    </select>
                    <input
                      type="url"
                      placeholder="رابط فيديو (YouTube/Vimeo) أو ارفع بالأسفل"
                      value={lessonForm.video_url}
                      onChange={(e) => setLessonForm({ ...lessonForm, video_url: e.target.value })}
                      className={inputCls}
                    />
                    <input
                      type="url"
                      placeholder="رابط المحاضرة المباشرة (Zoom/Meet)"
                      value={lessonForm.meeting_url}
                      onChange={(e) => setLessonForm({ ...lessonForm, meeting_url: e.target.value })}
                      className={inputCls}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input type="number" placeholder="المدة (د)" value={lessonForm.duration_minutes} onChange={(e) => setLessonForm({ ...lessonForm, duration_minutes: e.target.value })} className={inputCls} />
                      <input type="datetime-local" value={lessonForm.scheduled_at} onChange={(e) => setLessonForm({ ...lessonForm, scheduled_at: e.target.value })} className={inputCls} />
                    </div>
                  </div>
                  <textarea rows={2} placeholder="وصف أو نص الدرس..." value={lessonForm.content_ar} onChange={(e) => setLessonForm({ ...lessonForm, content_ar: e.target.value })} className={inputCls} />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-blue-700 font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? 'جارٍ الرفع...' : 'رفع ملف فيديو MP4/WebM'}</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const up = await uploadFile('videos', file);
                            setLessonForm((p) => ({ ...p, video_url: up.url }));
                            flash('تم رفع الفيديو بنجاح');
                          } catch (err: any) {
                            flash(err.message, true);
                          }
                        }}
                      />
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={lessonForm.is_free_preview} onChange={(e) => setLessonForm({ ...lessonForm, is_free_preview: e.target.checked })} />
                      <span>معاينة مجانية للزوار</span>
                    </label>
                    <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">حفظ الدرس</button>
                  </div>
                </form>
              )}

              {/* Existing Modules & Lessons */}
              <div className="space-y-4">
                {(courseData.modules || []).map((mod: any) => (
                  <div key={mod.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="font-bold text-slate-900 text-sm">{mod.title_ar}</h3>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/lms/manage/modules/${mod.id}`, { method: 'DELETE' });
                          loadCourseFull(selectedCourseId);
                        }}
                        className="text-xs text-rose-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />حذف الوحدة
                      </button>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {(mod.lessons || []).map((l: any) => (
                        <li key={l.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                          <div>
                            <p className="font-medium text-slate-900">{l.title_ar}</p>
                            <p className="text-xs text-slate-500">
                              {l.lesson_type} · {l.duration_minutes || 0} دقيقة · {(l.attachments || []).length} مرفقات
                            </p>
                          </div>
                          <div className="flex items-center gap-3 text-xs">
                            <button
                              type="button"
                              onClick={() => setAttUploadLessonId(attUploadLessonId === l.id ? 0 : l.id)}
                              className="text-blue-700 hover:underline font-semibold"
                            >
                              إرفاق ملف
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/lms/manage/lessons/${l.id}`, { method: 'DELETE' });
                                loadCourseFull(selectedCourseId);
                              }}
                              className="text-rose-600 hover:underline"
                            >
                              حذف
                            </button>
                          </div>
                          {attUploadLessonId === l.id && (
                            <div className="w-full pt-2 mt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                placeholder="عنوان المرفق (مثال: العرض التقديمي PDF)"
                                value={attTitle}
                                onChange={(e) => setAttTitle(e.target.value)}
                                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                              />
                              <label className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer">
                                {uploading ? 'جارٍ الرفع...' : 'رفع ملف'}
                                <input
                                  type="file"
                                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xlsx,.zip"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    try {
                                      const up = await uploadFile('docs', file);
                                      await apiFetch(`/api/lms/manage/lessons/${l.id}/attachments`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                          title_ar: attTitle || up.file_name,
                                          file_url: up.url,
                                          file_name: up.file_name,
                                          file_type: up.mime,
                                          file_size: up.size
                                        })
                                      });
                                      setAttTitle('');
                                      setAttUploadLessonId(0);
                                      flash('تم إرفاق الملف بالدرس');
                                      loadCourseFull(selectedCourseId);
                                    } catch (err: any) {
                                      flash(err.message, true);
                                    }
                                  }}
                                />
                              </label>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === 'exams' ? (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch(`/api/lms/manage/courses/${selectedCourseId}/exams`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(examForm)
                  });
                  if (res.ok) {
                    setExamForm({ title_ar: '', description_ar: '', scheduled_at: '', duration_minutes: '30', pass_score: '60', max_attempts: '1', shuffle_questions: true });
                    flash('تم إنشاء الاختبار وإشعار المتدربين');
                    loadCourseFull(selectedCourseId);
                  }
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-sm font-bold text-slate-950">إنشاء اختبار جديد</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input type="text" required placeholder="عنوان الاختبار" value={examForm.title_ar} onChange={(e) => setExamForm({ ...examForm, title_ar: e.target.value })} className={inputCls} />
                  <input type="datetime-local" value={examForm.scheduled_at} onChange={(e) => setExamForm({ ...examForm, scheduled_at: e.target.value })} className={inputCls} />
                  <div className="grid grid-cols-3 gap-2">
                    <input type="number" placeholder="دقيقة" value={examForm.duration_minutes} onChange={(e) => setExamForm({ ...examForm, duration_minutes: e.target.value })} className={inputCls} />
                    <input type="number" placeholder="نجاح%" value={examForm.pass_score} onChange={(e) => setExamForm({ ...examForm, pass_score: e.target.value })} className={inputCls} />
                    <input type="number" placeholder="محاولات" value={examForm.max_attempts} onChange={(e) => setExamForm({ ...examForm, max_attempts: e.target.value })} className={inputCls} />
                  </div>
                </div>
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">نشر الاختبار</button>
              </form>

              {(courseData.exams || []).map((ex: any) => (
                <div key={ex.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-950">{ex.title_ar}</h3>
                      <p className="text-xs text-slate-500 font-mono-num">
                        {ex.duration_minutes} دقيقة · نجاح {ex.pass_score}% · {(ex.questions || []).length} سؤال
                      </p>
                    </div>
                    <button type="button" onClick={() => setQExamId(qExamId === ex.id ? 0 : ex.id)} className="text-xs font-semibold text-blue-700 hover:underline">
                      + إضافة سؤال
                    </button>
                  </div>
                  {qExamId === ex.id && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const res = await apiFetch(`/api/lms/manage/exams/${ex.id}/questions`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(qForm)
                        });
                        if (res.ok) {
                          setQForm({ question_type: 'mcq', question_text: '', options_text: '', correct_answer: '', points: '1' });
                          flash('تمت إضافة السؤال');
                          loadCourseFull(selectedCourseId);
                        }
                      }}
                      className="pt-3 border-t border-slate-100 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select value={qForm.question_type} onChange={(e) => setQForm({ ...qForm, question_type: e.target.value })} className={inputCls}>
                          <option value="mcq">اختيار من متعدد</option>
                          <option value="true_false">صح / خطأ</option>
                          <option value="short">إجابة قصيرة</option>
                          <option value="essay">سؤال مقالي</option>
                        </select>
                        <input type="text" placeholder="الإجابة الصحيحة (للتصحيح التلقائي)" value={qForm.correct_answer} onChange={(e) => setQForm({ ...qForm, correct_answer: e.target.value })} className={inputCls} />
                        <input type="number" step="0.5" placeholder="الدرجة" value={qForm.points} onChange={(e) => setQForm({ ...qForm, points: e.target.value })} className={inputCls} />
                      </div>
                      <input type="text" required placeholder="نص السؤال..." value={qForm.question_text} onChange={(e) => setQForm({ ...qForm, question_text: e.target.value })} className={inputCls} />
                      {qForm.question_type === 'mcq' && (
                        <textarea rows={3} placeholder="خيارات الإجابة (خيار واحد في كل سطر)" value={qForm.options_text} onChange={(e) => setQForm({ ...qForm, options_text: e.target.value })} className={inputCls} />
                      )}
                      <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0a192f] text-white text-xs font-semibold">حفظ السؤال</button>
                    </form>
                  )}
                </div>
              ))}

              {/* Essay attempts pending grading */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-950">محاولات الاختبارات والتصحيح المقالي</h2>
                {(courseData.attempts || []).length === 0 ? (
                  <p className="text-xs text-slate-500">لا توجد محاولات مسجلة بعد.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {courseData.attempts.map((a: any) => {
                      const key = `att_${a.id}`;
                      const draft = gradeDrafts[key] || { score: String(a.manual_score || 0), feedback: '' };
                      return (
                        <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                          <div>
                            <p className="font-semibold text-slate-900">{a.trainee_name} · <span className="text-xs text-slate-500 font-mono-num">{a.trainee_number}</span></p>
                            <p className="text-xs text-slate-600">{a.exam_title} · الحالة: {a.status === 'pending_review' ? 'بانتظار التصحيح' : `${a.total_score}/${a.max_score} (${a.percentage}%)`}</p>
                          </div>
                          {a.status === 'pending_review' && (
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                step="0.5"
                                placeholder="الدرجة المقالية"
                                value={draft.score}
                                onChange={(e) => setGradeDrafts({ ...gradeDrafts, [key]: { ...draft, score: e.target.value } })}
                                className="w-28 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/lms/manage/attempts/${a.id}/grade`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ manual_score: Number(draft.score) })
                                  });
                                  flash('تم اعتماد درجة الاختبار');
                                  loadCourseFull(selectedCourseId);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                              >
                                اعتماد
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'assignments' ? (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch(`/api/lms/manage/courses/${selectedCourseId}/assignments`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(assignForm)
                  });
                  if (res.ok) {
                    setAssignForm({ title_ar: '', description_ar: '', instructions_ar: '', due_at: '', max_score: '100', allow_resubmit: true });
                    flash('تم إضافة التكليف بنجاح');
                    loadCourseFull(selectedCourseId);
                  }
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-sm font-bold text-slate-950">إنشاء تكليف / مهمة جديدة</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input type="text" required placeholder="اسم التكليف" value={assignForm.title_ar} onChange={(e) => setAssignForm({ ...assignForm, title_ar: e.target.value })} className={inputCls} />
                  <input type="datetime-local" value={assignForm.due_at} onChange={(e) => setAssignForm({ ...assignForm, due_at: e.target.value })} className={inputCls} />
                  <input type="number" placeholder="الدرجة النهائية" value={assignForm.max_score} onChange={(e) => setAssignForm({ ...assignForm, max_score: e.target.value })} className={inputCls} />
                </div>
                <textarea rows={2} placeholder="وصف المهمة والمطلوب..." value={assignForm.description_ar} onChange={(e) => setAssignForm({ ...assignForm, description_ar: e.target.value })} className={inputCls} />
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">نشر التكليف</button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-950">تسليمات المتدربين ({(courseData.submissions || []).length})</h2>
                {(courseData.submissions || []).length === 0 ? (
                  <p className="text-xs text-slate-500">لا توجد تسليمات حتى الآن.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {courseData.submissions.map((s: any) => {
                      const key = `sub_${s.id}`;
                      const draft = gradeDrafts[key] || { score: String(s.score ?? ''), feedback: s.feedback_ar || '' };
                      return (
                        <div key={s.id} className="py-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <div>
                              <p className="font-semibold text-slate-950">{s.trainee_name} · {s.assignment_title}</p>
                              <p className="text-xs text-slate-500">الحالة: {s.status} {s.score != null ? `· الدرجة: ${s.score}/${s.max_score}` : ''}</p>
                            </div>
                            {s.file_url && (
                              <a href={s.file_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-blue-700 hover:underline">
                                تحميل ملف الإجابة
                              </a>
                            )}
                          </div>
                          {s.text_answer && <p className="text-xs text-slate-700 bg-slate-50 rounded-lg p-2.5">{s.text_answer}</p>}
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="number"
                              placeholder={`الدرجة / ${s.max_score}`}
                              value={draft.score}
                              onChange={(e) => setGradeDrafts({ ...gradeDrafts, [key]: { ...draft, score: e.target.value } })}
                              className="w-28 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                            />
                            <input
                              type="text"
                              placeholder="ملاحظات المدرب..."
                              value={draft.feedback}
                              onChange={(e) => setGradeDrafts({ ...gradeDrafts, [key]: { ...draft, feedback: e.target.value } })}
                              className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/lms/manage/submissions/${s.id}/grade`, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ status: 'graded', score: Number(draft.score), feedback_ar: draft.feedback })
                                });
                                flash('تم حفظ التقييم');
                                loadCourseFull(selectedCourseId);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                            >
                              تقييم
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/lms/manage/submissions/${s.id}/grade`, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ status: 'returned', feedback_ar: draft.feedback })
                                });
                                flash('تمت إعادة التكليف للتعديل');
                                loadCourseFull(selectedCourseId);
                              }}
                              className="px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 text-xs font-semibold"
                            >
                              إعادة للتعديل
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'attendance' ? (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch(`/api/lms/manage/courses/${selectedCourseId}/attendance-sessions`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(sessionForm)
                  });
                  const d = await res.json();
                  if (res.ok) {
                    setSessionForm({ title_ar: '', session_date: new Date().toISOString().slice(0, 10), session_mode: 'online' });
                    flash('تم فتح جلسة حضور جديدة وتوليد رمز QR');
                    loadCourseFull(selectedCourseId);
                    openSessionRecords(d.id);
                  }
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-4 gap-3"
              >
                <input type="text" required placeholder="عنوان الجلسة (مثال: المحاضرة الثالثة)" value={sessionForm.title_ar} onChange={(e) => setSessionForm({ ...sessionForm, title_ar: e.target.value })} className={`md:col-span-2 ${inputCls}`} />
                <input type="date" value={sessionForm.session_date} onChange={(e) => setSessionForm({ ...sessionForm, session_date: e.target.value })} className={inputCls} />
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">إنشاء جلسة QR</button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {(courseData.sessions || []).length === 0 ? (
                  <p className="p-6 text-sm text-slate-500 text-center">لا توجد جلسات حضور مسجلة لهذه الدورة.</p>
                ) : (
                  courseData.sessions.map((s: any) => (
                    <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900 text-sm">{s.title_ar}</p>
                        <p className="text-xs text-slate-500 font-mono-num">
                          <Calendar className="w-3.5 h-3.5 inline me-1" />{s.session_date} · رمز التحضير: {s.qr_token} · حضور: {s.present_count || 0}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openSessionRecords(s.id)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 hover:border-blue-600 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <QrCode className="w-4 h-4 text-blue-700" />كشف الحضور وQR
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : tab === 'trainees' ? (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
              <table className="w-full text-sm text-start">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start">رقم المتدرب</th>
                    <th className="px-4 py-3 text-start">الاسم</th>
                    <th className="px-4 py-3 text-start">البريد</th>
                    <th className="px-4 py-3 text-start">نسبة الإنجاز</th>
                    <th className="px-4 py-3 text-start">الحضور</th>
                    <th className="px-4 py-3 text-start">الدرجة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(courseData.enrollments || []).map((e: any) => (
                    <tr key={e.id}>
                      <td className="px-4 py-3 font-mono-num text-xs">{e.trainee_number}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{e.full_name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{e.email}</td>
                      <td className="px-4 py-3 font-mono-num">{Math.round(e.progress_percent || 0)}%</td>
                      <td className="px-4 py-3 font-mono-num">{Math.round(e.attendance_percent || 0)}%</td>
                      <td className="px-4 py-3 font-mono-num">{e.final_score != null ? `${e.final_score}%` : '—'}</td>
                    </tr>
                  ))}
                  {(courseData.enrollments || []).length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">لا يوجد متدربون مسجلون في هذه الدورة بعد.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-5">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch('/api/lms/manage/announcements', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...annForm, course_id: selectedCourseId })
                  });
                  if (res.ok) {
                    setAnnForm({ title_ar: '', body_ar: '', priority: 'normal', is_pinned: false });
                    flash('تم نشر الإعلان وإرساله لإشعارات المتدربين');
                    loadCourseFull(selectedCourseId);
                  }
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-sm font-bold text-slate-950">إرسال إعلان لمتدربي الدورة</h2>
                <input type="text" required placeholder="عنوان الإعلان" value={annForm.title_ar} onChange={(e) => setAnnForm({ ...annForm, title_ar: e.target.value })} className={inputCls} />
                <textarea rows={3} required placeholder="نص الإعلان أو التحديث..." value={annForm.body_ar} onChange={(e) => setAnnForm({ ...annForm, body_ar: e.target.value })} className={inputCls} />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <select value={annForm.priority} onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-lg">
                    <option value="normal">عادي</option>
                    <option value="important">مهم</option>
                    <option value="urgent">عاجل</option>
                  </select>
                  <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">نشر الإعلان</button>
                </div>
              </form>
              <div className="space-y-3">
                {(courseData.announcements || []).map((a: any) => (
                  <div key={a.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-bold text-slate-950 text-sm">{a.title_ar}</span>
                      <span className="font-mono-num">{String(a.created_at || '').slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="text-sm text-slate-700 whitespace-pre-line">{a.body_ar}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Attendance QR & Checklist Modal */}
      {activeSessionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setActiveSessionModal(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-slate-950">{activeSessionModal.session.title_ar}</h3>
                <p className="text-xs text-slate-500 font-mono-num">{activeSessionModal.session.qr_token}</p>
              </div>
              <button type="button" onClick={() => setActiveSessionModal(null)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            {activeSessionModal.session.qrDataUrl && (
              <div className="text-center">
                <img src={activeSessionModal.session.qrDataUrl} alt="Attendance QR" className="w-44 h-44 mx-auto border border-slate-200 rounded-xl p-2" />
              </div>
            )}
            <div className="divide-y divide-slate-100">
              {activeSessionModal.records.map((r, idx) => (
                <div key={r.trainee_id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <span>{r.full_name} <span className="text-xs text-slate-400 font-mono-num">({r.trainee_number})</span></span>
                  <select
                    value={r.status}
                    onChange={(e) => {
                      const next = [...activeSessionModal.records];
                      next[idx] = { ...r, status: e.target.value };
                      setActiveSessionModal({ ...activeSessionModal, records: next });
                    }}
                    className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="present">حاضر</option>
                    <option value="late">متأخر</option>
                    <option value="absent">غائب</option>
                    <option value="excused">بعذر</option>
                  </select>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={async () => {
                await apiFetch(`/api/lms/manage/attendance-sessions/${activeSessionModal.session.id}/mark`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ entries: activeSessionModal.records })
                });
                flash('تم حفظ كشف الحضور');
                setActiveSessionModal(null);
                loadCourseFull(selectedCourseId);
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />حفظ الحضور
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
