import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  GraduationCap,
  Play,
  Plus,
  Radio,
  Shield,
  Square,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Video
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';

type SubTab =
  | 'overview'
  | 'lectures'
  | 'courses'
  | 'instructors'
  | 'trainees'
  | 'attendance'
  | 'materials'
  | 'certificates';

function formatDt(v?: string | null): string {
  if (!v) return '—';
  return String(v).replace('T', ' ').slice(0, 16);
}

export const AdminAcademySection: React.FC = () => {
  const { navigate } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<SubTab>('overview');
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [uploading, setUploading] = useState(false);

  // Forms
  const [lecForm, setLecForm] = useState({
    course_id: '',
    instructor_id: '',
    title_ar: '',
    description_ar: '',
    scheduled_start: '',
    duration_minutes: '60',
    allow_trainee_mic: true,
    allow_trainee_camera: true,
    allow_trainee_screenshare: false,
    allow_chat: true,
    allow_qa: true,
    start_immediately: false
  });

  const [courseForm, setCourseForm] = useState({
    title_ar: '',
    track: 'cybersecurity',
    trainer_name: '',
    instructor_id: '',
    delivery_mode: 'online',
    hours: '12',
    start_date: ''
  });

  const [instForm, setInstForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    title_ar: 'مدرب معتمد',
    specialization: '',
    password: ''
  });

  const [enrollForm, setEnrollForm] = useState({ trainee_id: '', course_id: '' });
  const [matForm, setMatForm] = useState({ course_id: '', lecture_id: '', title_ar: '', description_ar: '' });
  const [attCourseFilter, setAttCourseFilter] = useState<string>('');
  const [attLectureFilter, setAttLectureFilter] = useState<string>('');

  const flash = (msg: string, isErr = false) => {
    if (isErr) {
      setErrMsg(msg);
      setNotice('');
    } else {
      setNotice(msg);
      setErrMsg('');
    }
  };

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch('/api/academy/admin/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل بيانات إدارة الأكاديمية');
      setData(json);
      if ((json.courses || []).length > 0 && !lecForm.course_id) {
        setLecForm((p) => ({ ...p, course_id: String(json.courses[0].id) }));
      }
      if ((json.courses || []).length > 0 && !matForm.course_id) {
        setMatForm((p) => ({ ...p, course_id: String(json.courses[0].id) }));
      }
      if ((json.courses || []).length > 0 && !enrollForm.course_id) {
        setEnrollForm((p) => ({ ...p, course_id: String(json.courses[0].id) }));
      }
      if ((json.trainees || []).length > 0 && !enrollForm.trainee_id) {
        setEnrollForm((p) => ({ ...p, trainee_id: String(json.trainees[0].id) }));
      }
    } catch (e: any) {
      setErrMsg(e.message);
    } finally {
      setLoading(false);
    }
  }, [lecForm.course_id, matForm.course_id, enrollForm.course_id, enrollForm.trainee_id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const exportAttendanceExcel = async () => {
    try {
      const params = new URLSearchParams();
      if (attCourseFilter) params.set('courseId', attCourseFilter);
      if (attLectureFilter) params.set('lectureId', attLectureFilter);
      const res = await apiFetch(`/api/academy/admin/attendance/export.xlsx?${params.toString()}`);
      if (!res.ok) throw new Error('تعذر تصدير ملف الحضور');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `academy-attendance-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash('تم تصدير سجل الحضور بصيغة Excel بنجاح');
    } catch (e: any) {
      flash(e.message, true);
    }
  };

  if (loading) {
    return <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">جارٍ تحميل إدارة الأكاديمية...</div>;
  }

  const inputCls = 'w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-[#064E3B]';
  const stats = data?.stats || {};

  const subTabs: Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'النظرة العامة', icon: Radio },
    { id: 'lectures', label: 'جدولة القاعات والبث المباشر', icon: Video },
    { id: 'courses', label: 'الدورات التدريبية', icon: BookOpen },
    { id: 'instructors', label: 'المحاضرون وصلاحياتهم', icon: Shield },
    { id: 'trainees', label: 'المتدربون والإلحاق', icon: Users },
    { id: 'attendance', label: 'متابعة الحضور وتصدير Excel', icon: ClipboardCheck },
    { id: 'materials', label: 'المواد التدريبية', icon: FileText },
    { id: 'certificates', label: 'الشهادات', icon: Award }
  ];

  const filteredAttendance = (data?.attendanceLogs || []).filter((a: any) => {
    if (attCourseFilter && String(a.course_id) !== attCourseFilter) return false;
    if (attLectureFilter && String(a.lecture_id) !== attLectureFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-l from-[#022C22] to-[#064E3B] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-amber-300">قسم الأكاديمية الإلكترونية المباشرة</p>
          <h2 className="text-xl font-bold font-display">إدارة الأكاديمية التدريبية وقاعات البث</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/student-portal/academy')}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
          >
            معاينة بوابة الأكاديمية للمتدرب
          </button>
          <button
            type="button"
            onClick={() => navigate('/instructor')}
            className="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold"
          >
            بوابة المحاضر
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 flex gap-1.5 overflow-x-auto">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-[#064E3B] text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-amber-300' : 'text-[#064E3B]'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {notice && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-sm">{notice}</div>}
      {errMsg && <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 text-sm">{errMsg}</div>}

      {tab === 'overview' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'قاعات مباشرة الآن', value: stats.liveNowCount || 0, cls: 'text-emerald-700' },
              { label: 'إجمالي المحاضرات', value: stats.lecturesCount || 0, cls: 'text-slate-950' },
              { label: 'الدورات التدريبية', value: stats.coursesCount || 0, cls: 'text-blue-700' },
              { label: 'المحاضرون المعتمدون', value: stats.instructorsCount || 0, cls: 'text-[#064E3B]' },
              { label: 'المتدربون المسجلون', value: stats.traineesCount || 0, cls: 'text-slate-950' },
              { label: 'سجلات الحضور المرصودة', value: stats.attendanceCount || 0, cls: 'text-emerald-700' },
              { label: 'المواد والمرفقات', value: stats.materialsCount || 0, cls: 'text-slate-800' },
              { label: 'الشهادات الصادرة', value: stats.certificatesCount || 0, cls: 'text-amber-600' }
            ].map((k) => (
              <div key={k.label} className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">{k.label}</p>
                <p className={`text-2xl font-bold font-mono-num mt-1 ${k.cls}`}>{k.value}</p>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-950 text-sm">المحاضرات والقاعات الحالية والمجدولة</h3>
              <button type="button" onClick={() => setTab('lectures')} className="text-xs font-bold text-[#064E3B] hover:underline">
                إدارة الجدولة والقاعات
              </button>
            </div>
            {(data?.lectures || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4">لا توجد محاضرات مجدولة بعد. انتقل إلى «جدولة القاعات والبث المباشر» لإنشاء أول محاضرة.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.lectures.slice(0, 8).map((l: any) => (
                  <div key={l.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-bold text-slate-950">{l.title_ar}</p>
                      <p className="text-xs text-slate-500 font-mono-num">
                        {l.course_title} · المحاضر: {l.instructor_name} · {formatDt(l.scheduled_start)} · حضور مسجل: {l.attendance_count || 0}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                          l.status === 'live'
                            ? 'bg-emerald-100 text-emerald-800'
                            : l.status === 'scheduled'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {l.status === 'live' ? `مباشر (${l.active_participants || 0})` : l.status === 'scheduled' ? 'مجدولة' : 'منتهية'}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/academy/room/${l.id}`)}
                        className="px-3 py-1.5 rounded-lg bg-[#064E3B] text-white text-xs font-semibold"
                      >
                        دخول القاعة
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'lectures' ? (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await apiFetch('/api/academy/lectures', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...lecForm,
                  course_id: Number(lecForm.course_id),
                  instructor_id: lecForm.instructor_id ? Number(lecForm.instructor_id) : undefined,
                  duration_minutes: Number(lecForm.duration_minutes)
                })
              });
              const d = await res.json();
              if (!res.ok) {
                flash(d.error || 'تعذر جدولة المحاضرة', true);
                return;
              }
              setLecForm((p) => ({ ...p, title_ar: '', description_ar: '', scheduled_start: '', start_immediately: false }));
              flash('تم إنشاء المحاضرة وجدولتها في الأكاديمية بنجاح');
              loadData();
            }}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-950 flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#064E3B]" />
              جدولة محاضرة مباشرة جديدة
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                required
                value={lecForm.course_id}
                onChange={(e) => setLecForm({ ...lecForm, course_id: e.target.value })}
                className={inputCls}
              >
                <option value="">اختر الدورة التدريبية...</option>
                {(data?.courses || []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.title_ar}</option>
                ))}
              </select>
              <select
                value={lecForm.instructor_id}
                onChange={(e) => setLecForm({ ...lecForm, instructor_id: e.target.value })}
                className={inputCls}
              >
                <option value="">محاضر الدورة الافتراضي</option>
                {(data?.instructors || []).map((i: any) => (
                  <option key={i.id} value={i.id}>{i.full_name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="عنوان المحاضرة المباشرة"
                value={lecForm.title_ar}
                onChange={(e) => setLecForm({ ...lecForm, title_ar: e.target.value })}
                className={inputCls}
              />
              <input
                type="datetime-local"
                value={lecForm.scheduled_start}
                onChange={(e) => setLecForm({ ...lecForm, scheduled_start: e.target.value })}
                className={inputCls}
              />
              <input
                type="number"
                min={10}
                max={480}
                placeholder="المدة بالدقائق"
                value={lecForm.duration_minutes}
                onChange={(e) => setLecForm({ ...lecForm, duration_minutes: e.target.value })}
                className={inputCls}
              />
              <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lecForm.start_immediately}
                  onChange={(e) => setLecForm({ ...lecForm, start_immediately: e.target.checked })}
                />
                <span>فتح القاعة وبثها مباشر الآن</span>
              </label>
            </div>
            <textarea
              rows={2}
              placeholder="وصف موجز لمحاور المحاضرة..."
              value={lecForm.description_ar}
              onChange={(e) => setLecForm({ ...lecForm, description_ar: e.target.value })}
              className={inputCls}
            />
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={lecForm.allow_trainee_mic} onChange={(e) => setLecForm({ ...lecForm, allow_trainee_mic: e.target.checked })} />
                <span>سماح الميكروفون للمتدربين</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={lecForm.allow_trainee_camera} onChange={(e) => setLecForm({ ...lecForm, allow_trainee_camera: e.target.checked })} />
                <span>سماح الكاميرا للمتدربين</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={lecForm.allow_trainee_screenshare} onChange={(e) => setLecForm({ ...lecForm, allow_trainee_screenshare: e.target.checked })} />
                <span>سماح مشاركة الشاشة للمتدربين</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={lecForm.allow_chat} onChange={(e) => setLecForm({ ...lecForm, allow_chat: e.target.checked })} />
                <span>تفعيل المحادثة</span>
              </label>
            </div>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#064E3B] hover:bg-[#022C22] text-white text-sm font-bold">
              حفظ وجدولة المحاضرة
            </button>
          </form>

          {/* Lectures Management Table */}
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {(data?.lectures || []).map((l: any) => (
              <div key={l.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="font-bold text-slate-950 text-sm">{l.title_ar}</p>
                  <p className="text-xs text-slate-500 font-mono-num">
                    {l.course_title} · المحاضر: {l.instructor_name} · {formatDt(l.scheduled_start)} · رمز القاعة: {l.room_code}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    متدربو الشاشة: {l.allow_trainee_screenshare ? 'مسموح' : 'مقيد للمحاضر'} · حضور مرصود: {l.attendance_count || 0} · أسئلة: {l.questions_count || 0}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {l.status === 'scheduled' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/academy/lectures/${l.id}/start`, { method: 'POST' });
                        flash('تم تشغيل القاعة وبث المحاضرة مباشرة');
                        loadData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" /> بدء البث
                    </button>
                  )}
                  {l.status === 'live' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/academy/lectures/${l.id}/end`, { method: 'POST' });
                        flash('تم إنهاء الاجتماع وإغلاق سجل الحضور');
                        loadData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Square className="w-3.5 h-3.5" /> إنهاء الاجتماع
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(`/academy/room/${l.id}`)}
                    className="px-3 py-1.5 rounded-lg bg-[#064E3B] text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Video className="w-3.5 h-3.5 text-amber-300" /> دخول القاعة
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/academy/lectures/${l.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ allow_trainee_screenshare: !l.allow_trainee_screenshare })
                      });
                      flash('تم تحديث صلاحية مشاركة الشاشة');
                      loadData();
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold"
                  >
                    {l.allow_trainee_screenshare ? 'تقييد الشاشة' : 'إتاحة الشاشة'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch(`/api/academy/admin/lectures/${l.id}`, { method: 'DELETE' });
                      const d = await res.json();
                      flash(d.message || 'تمت معالجة المحاضرة بنجاح');
                      loadData();
                    }}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                    title="إلغاء / حذف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'courses' ? (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await apiFetch('/api/lms/admin/courses', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...courseForm,
                  hours: Number(courseForm.hours || 12),
                  instructor_id: courseForm.instructor_id ? Number(courseForm.instructor_id) : undefined
                })
              });
              const d = await res.json();
              if (!res.ok) {
                flash(d.error || 'تعذر إنشاء الدورة', true);
                return;
              }
              setCourseForm({ title_ar: '', track: 'cybersecurity', trainer_name: '', instructor_id: '', delivery_mode: 'online', hours: '12', start_date: '' });
              flash('تمت إضافة الدورة التدريبية إلى الأكاديمية');
              loadData();
            }}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-950">إنشاء دورة تدريبية جديدة</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input type="text" required placeholder="اسم الدورة التدريبية" value={courseForm.title_ar} onChange={(e) => setCourseForm({ ...courseForm, title_ar: e.target.value })} className={inputCls} />
              <select value={courseForm.instructor_id} onChange={(e) => setCourseForm({ ...courseForm, instructor_id: e.target.value })} className={inputCls}>
                <option value="">اختر المحاضر المسؤول...</option>
                {(data?.instructors || []).map((i: any) => (
                  <option key={i.id} value={i.id}>{i.full_name}</option>
                ))}
              </select>
              <select value={courseForm.delivery_mode} onChange={(e) => setCourseForm({ ...courseForm, delivery_mode: e.target.value })} className={inputCls}>
                <option value="online">عن بُعد (مباشر)</option>
                <option value="hybrid">مدمج (حضوري + مباشر)</option>
                <option value="in_person">حضوري</option>
              </select>
              <input type="text" placeholder="اسم المدرب الظاهر" value={courseForm.trainer_name} onChange={(e) => setCourseForm({ ...courseForm, trainer_name: e.target.value })} className={inputCls} />
              <input type="number" placeholder="الساعات التدريبية" value={courseForm.hours} onChange={(e) => setCourseForm({ ...courseForm, hours: e.target.value })} className={inputCls} />
              <input type="date" value={courseForm.start_date} onChange={(e) => setCourseForm({ ...courseForm, start_date: e.target.value })} className={inputCls} />
            </div>
            <button type="submit" className="px-5 py-2 rounded-xl bg-[#064E3B] text-white text-sm font-bold">إنشاء الدورة</button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(data?.courses || []).map((c: any) => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <h4 className="font-bold text-slate-950 text-sm">{c.title_ar}</h4>
                <p className="text-xs text-slate-500">
                  {c.trainer_name || 'غير محدد'} · {c.enrolled_count || 0} متدرب · {c.lectures_count || 0} محاضرات
                </p>
                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLecForm((p) => ({ ...p, course_id: String(c.id) }));
                      setTab('lectures');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#064E3B] text-white text-xs font-semibold"
                  >
                    جدولة محاضرة
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/courses/${c.id}`)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold"
                  >
                    عرض الصفحة
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'instructors' ? (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await apiFetch('/api/lms/admin/instructors', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(instForm)
              });
              const d = await res.json();
              if (!res.ok) {
                flash(d.error || 'تعذر إضافة المحاضر', true);
                return;
              }
              setInstForm({ full_name: '', email: '', phone: '', title_ar: 'مدرب معتمد', specialization: '', password: '' });
              flash('تمت إضافة المحاضر وتفعيل صلاحياته');
              loadData();
            }}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-950">إضافة محاضر جديد للأكاديمية</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input type="text" required placeholder="الاسم الكامل للمحاضر" value={instForm.full_name} onChange={(e) => setInstForm({ ...instForm, full_name: e.target.value })} className={inputCls} />
              <input type="email" required placeholder="البريد الإلكتروني" value={instForm.email} onChange={(e) => setInstForm({ ...instForm, email: e.target.value })} className={inputCls} />
              <input type="password" placeholder="كلمة المرور (8+ أحرف للحساب الجديد)" value={instForm.password} onChange={(e) => setInstForm({ ...instForm, password: e.target.value })} className={inputCls} />
              <input type="text" placeholder="المسمى (مثال: خبير أمن سيبراني)" value={instForm.title_ar} onChange={(e) => setInstForm({ ...instForm, title_ar: e.target.value })} className={inputCls} />
              <input type="text" placeholder="التخصص" value={instForm.specialization} onChange={(e) => setInstForm({ ...instForm, specialization: e.target.value })} className={inputCls} />
              <input type="text" placeholder="رقم الهاتف" value={instForm.phone} onChange={(e) => setInstForm({ ...instForm, phone: e.target.value })} className={inputCls} />
            </div>
            <button type="submit" className="px-5 py-2 rounded-xl bg-[#064E3B] text-white text-sm font-bold">إضافة المحاضر</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">المحاضر</th>
                  <th className="px-4 py-3 text-start">البريد</th>
                  <th className="px-4 py-3 text-start">البث المباشر</th>
                  <th className="px-4 py-3 text-start">إتاحة مشاركة الشاشة</th>
                  <th className="px-4 py-3 text-start">إدارة المحتوى والدرجات</th>
                  <th className="px-4 py-3 text-start">التفعيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.instructors || []).map((i: any) => (
                  <tr key={i.id}>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {i.full_name}
                      <p className="text-[11px] font-normal text-slate-500">{i.assigned_courses || i.title_ar}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 font-mono-num">{i.email}</td>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={Boolean(i.can_host_live ?? 1)}
                        onChange={async (e) => {
                          await apiFetch(`/api/academy/admin/instructors/${i.id}/permissions`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ can_host_live: e.target.checked })
                          });
                          flash('تم تحديث صلاحية البث المباشر');
                          loadData();
                        }}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={Boolean(i.can_allow_screenshare ?? 1)}
                        onChange={async (e) => {
                          await apiFetch(`/api/academy/admin/instructors/${i.id}/permissions`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ can_allow_screenshare: e.target.checked })
                          });
                          flash('تم تحديث صلاحية مشاركة الشاشة');
                          loadData();
                        }}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={Boolean(i.can_manage_content)}
                        onChange={async (e) => {
                          await apiFetch(`/api/academy/admin/instructors/${i.id}/permissions`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ can_manage_content: e.target.checked, can_grade: e.target.checked })
                          });
                          flash('تم تحديث صلاحيات المحتوى');
                          loadData();
                        }}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/academy/admin/instructors/${i.id}/permissions`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ is_active: !i.is_active })
                          });
                          loadData();
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                          i.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {i.is_active ? 'نشط' : 'موقوف'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'trainees' ? (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!enrollForm.course_id || !enrollForm.trainee_id) return;
              const res = await apiFetch(`/api/lms/admin/courses/${enrollForm.course_id}/enroll`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ trainee_id: Number(enrollForm.trainee_id) })
              });
              if (res.ok) {
                flash('تم إلحاق المتدرب بالدورة التدريبية بنجاح');
                loadData();
              } else {
                const d = await res.json();
                flash(d.error || 'تعذر إلحاق المتدرب', true);
              }
            }}
            className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center gap-3"
          >
            <UserPlus className="w-5 h-5 text-[#064E3B] shrink-0" />
            <select value={enrollForm.trainee_id} onChange={(e) => setEnrollForm({ ...enrollForm, trainee_id: e.target.value })} className={`flex-1 min-w-[200px] ${inputCls}`}>
              {(data?.trainees || []).map((t: any) => (
                <option key={t.id} value={t.id}>{t.full_name} ({t.email})</option>
              ))}
            </select>
            <select value={enrollForm.course_id} onChange={(e) => setEnrollForm({ ...enrollForm, course_id: e.target.value })} className={`flex-1 min-w-[200px] ${inputCls}`}>
              {(data?.courses || []).map((c: any) => (
                <option key={c.id} value={c.id}>{c.title_ar}</option>
              ))}
            </select>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#064E3B] text-white text-xs font-bold shrink-0">
              إلحاق بالدورة
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">رقم المتدرب</th>
                  <th className="px-4 py-3 text-start">الاسم</th>
                  <th className="px-4 py-3 text-start">البريد الإلكتروني</th>
                  <th className="px-4 py-3 text-start">الدورات المسجلة</th>
                  <th className="px-4 py-3 text-start">مرات الحضور المباشر</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.trainees || []).map((t: any) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-mono-num text-xs">{t.member_number || t.trainee_number}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{t.full_name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{t.email}</td>
                    <td className="px-4 py-3 font-mono-num">{t.enrollments_count || 0}</td>
                    <td className="px-4 py-3 font-mono-num text-emerald-700 font-bold">{t.live_present_count || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'attendance' ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select value={attCourseFilter} onChange={(e) => setAttCourseFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl">
                <option value="">كل الدورات التدريبية</option>
                {(data?.courses || []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.title_ar}</option>
                ))}
              </select>
              <select value={attLectureFilter} onChange={(e) => setAttLectureFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl">
                <option value="">كل المحاضرات</option>
                {(data?.lectures || []).map((l: any) => (
                  <option key={l.id} value={l.id}>{l.title_ar}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={exportAttendanceExcel}
              className="px-4 py-2 rounded-xl bg-[#064E3B] hover:bg-[#022C22] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4 text-amber-300" />
              تصدير تقرير الحضور Excel (.xlsx)
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">المتدرب / المشارك</th>
                  <th className="px-4 py-3 text-start">الدورة والمحاضرة</th>
                  <th className="px-4 py-3 text-start">الدخول</th>
                  <th className="px-4 py-3 text-start">الخروج</th>
                  <th className="px-4 py-3 text-start">المدة</th>
                  <th className="px-4 py-3 text-start">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAttendance.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">لا توجد سجلات حضور مطابقة.</td>
                  </tr>
                ) : (
                  filteredAttendance.map((a: any) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{a.participant_name}</p>
                        <p className="text-[11px] text-slate-500 font-mono-num">{a.participant_identifier} · {a.participant_email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">{a.lecture_title}</p>
                        <p className="text-[11px] text-slate-500">{a.course_title}</p>
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs">{formatDt(a.joined_at)}</td>
                      <td className="px-4 py-3 font-mono-num text-xs">{a.left_at ? formatDt(a.left_at) : 'متصل الآن'}</td>
                      <td className="px-4 py-3 font-mono-num text-xs">{Math.max(1, Math.round(Number(a.duration_seconds || 0) / 60))} د</td>
                      <td className="px-4 py-3">
                        <select
                          value={a.attendance_status}
                          onChange={async (e) => {
                            await apiFetch(`/api/academy/attendance/${a.id}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ attendance_status: e.target.value })
                            });
                            flash('تم تحديث حالة الحضور');
                            loadData();
                          }}
                          className="px-2 py-1 text-xs border border-slate-200 rounded-lg"
                        >
                          <option value="present">حاضر</option>
                          <option value="partial">حضور جزئي</option>
                          <option value="late">متأخر</option>
                          <option value="excused">بعذر</option>
                          <option value="absent">غائب</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'materials' ? (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-950">رفع مادة أو مرفق تدريبي لدورة / محاضرة</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select value={matForm.course_id} onChange={(e) => setMatForm({ ...matForm, course_id: e.target.value })} className={inputCls}>
                {(data?.courses || []).map((c: any) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
              </select>
              <select value={matForm.lecture_id} onChange={(e) => setMatForm({ ...matForm, lecture_id: e.target.value })} className={inputCls}>
                <option value="">عام لكل الدورة</option>
                {(data?.lectures || []).filter((l: any) => !matForm.course_id || String(l.course_id) === matForm.course_id).map((l: any) => (
                  <option key={l.id} value={l.id}>{l.title_ar}</option>
                ))}
              </select>
              <input type="text" placeholder="عنوان المادة أو الملف" value={matForm.title_ar} onChange={(e) => setMatForm({ ...matForm, title_ar: e.target.value })} className={inputCls} />
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#064E3B] text-white text-xs font-bold cursor-pointer">
              <Upload className="w-4 h-4 text-amber-300" />
              <span>{uploading ? 'جارٍ رفع الملف...' : 'اختيار ورفع ملف تدريبي'}</span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.xlsx,.zip,.png,.jpg,.jpeg"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file || !matForm.course_id) return;
                  setUploading(true);
                  try {
                    const fd = new FormData();
                    fd.append('file', file);
                    const upRes = await apiFetch('/api/lms/admin/upload/docs', { method: 'POST', body: fd });
                    const up = await upRes.json();
                    if (!upRes.ok) throw new Error(up.error || 'تعذر رفع الملف');
                    const saveRes = await apiFetch('/api/academy/materials', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        course_id: Number(matForm.course_id),
                        lecture_id: matForm.lecture_id ? Number(matForm.lecture_id) : null,
                        title_ar: matForm.title_ar || up.file_name,
                        file_url: up.url,
                        file_name: up.file_name,
                        file_type: up.file_type,
                        file_size: up.file_size
                      })
                    });
                    if (!saveRes.ok) throw new Error('تعذر ربط المادة بالدورة');
                    setMatForm((p) => ({ ...p, title_ar: '', lecture_id: '' }));
                    flash('تم رفع المادة التدريبية ونشرها للمتدربين');
                    loadData();
                  } catch (err: any) {
                    flash(err.message, true);
                  } finally {
                    setUploading(false);
                  }
                }}
              />
            </label>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {(data?.materials || []).map((m: any) => (
              <div key={m.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-bold text-slate-900">{m.title_ar}</p>
                  <p className="text-xs text-slate-500">{m.course_title}{m.lecture_title ? ` · ${m.lecture_title}` : ''} · رفع بواسطة: {m.uploaded_by}</p>
                </div>
                <div className="flex items-center gap-3">
                  <a href={m.file_url} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#064E3B] hover:underline">
                    تحميل
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/academy/materials/${m.id}`, { method: 'DELETE' });
                      flash('تم حذف المادة');
                      loadData();
                    }}
                    className="text-rose-600 text-xs"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-start">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start">كود الشهادة</th>
                <th className="px-4 py-3 text-start">الحاصل على الشهادة</th>
                <th className="px-4 py-3 text-start">الدورة التدريبية</th>
                <th className="px-4 py-3 text-start">تاريخ الإصدار</th>
                <th className="px-4 py-3 text-start">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.certificates || []).map((c: any) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-mono-num text-xs">{c.verification_code || c.certificate_code}</td>
                  <td className="px-4 py-3 font-bold text-slate-900">{c.recipient_name}</td>
                  <td className="px-4 py-3 text-slate-700">{c.linked_course_title || c.training_title_snapshot || c.course_title}</td>
                  <td className="px-4 py-3 font-mono-num text-xs">{c.issue_date}</td>
                  <td className="px-4 py-3 text-xs font-semibold text-emerald-700">{c.status === 'valid' ? 'سارية ومعتمدة' : c.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
