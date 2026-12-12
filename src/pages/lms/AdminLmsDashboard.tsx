import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  FileCheck2,
  GraduationCap,
  Megaphone,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  Upload,
  UserPlus,
  Users
} from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { AdminSectionSaveBar } from '../admin/AdminSectionSaveBar';
import { CourseCoverVisual } from './StudentCoursesPage';

export const AdminLmsDashboard: React.FC = () => {
  const [subTab, setSubTab] = useState<'overview' | 'courses' | 'applications' | 'trainees' | 'instructors' | 'studio'>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [trainees, setTrainees] = useState<any[]>([]);
  const [instructors, setInstructors] = useState<any[]>([]);
  const [notice, setNotice] = useState('');
  const [err, setErr] = useState('');

  // Studio selected course
  const [studioId, setStudioId] = useState<number | null>(null);
  const [studio, setStudio] = useState<any>(null);
  const [studioTab, setStudioTab] = useState<'curriculum' | 'exams' | 'assignments' | 'attendance' | 'announcements' | 'enrollments'>('curriculum');

  // Forms
  const [newCourse, setNewCourse] = useState({
    title_ar: '',
    track: 'cybersecurity',
    trainer_name: '',
    hours: '16',
    delivery_mode: 'hybrid',
    start_date: '',
    seats_total: '60',
    description_ar: '',
    cover_image: ''
  });
  const [newInst, setNewInst] = useState({ full_name: '', email: '', phone: '', specialization: '', password: '' });
  const [newTrainee, setNewTrainee] = useState({ full_name: '', email: '', phone: '', governorate: '', course_id: '' });
  const [modTitle, setModTitle] = useState('');
  const [lessonForms, setLessonForms] = useState<Record<number, { title_ar: string; video_url: string; duration_minutes: string; content_ar: string }>>({});
  const [examForm, setExamForm] = useState({ title_ar: '', duration_minutes: '30', pass_score: '60', max_attempts: '2' });
  const [qForms, setQForms] = useState<Record<number, { question_text: string; question_type: string; options: string; correct_answer: string; points: string }>>({});
  const [assForm, setAssForm] = useState({ title_ar: '', description_ar: '', max_score: '100' });
  const [attForm, setAttForm] = useState({ title_ar: '', session_date: new Date().toISOString().slice(0, 10), session_mode: 'online' });
  const [activeQrSession, setActiveQrSession] = useState<any>(null);
  const [annForm, setAnnForm] = useState({ title_ar: '', body_ar: '' });

  const loadAll = async () => {
    const [ov, cs, apps, trs, insts] = await Promise.all([
      apiFetch('/api/lms/admin/overview').then((r) => (r.ok ? r.json() : null)),
      apiFetch('/api/lms/admin/courses').then((r) => (r.ok ? r.json() : [])),
      apiFetch('/api/lms/admin/applications').then((r) => (r.ok ? r.json() : [])),
      apiFetch('/api/lms/admin/trainees').then((r) => (r.ok ? r.json() : [])),
      apiFetch('/api/lms/admin/instructors').then((r) => (r.ok ? r.json() : []))
    ]);
    if (ov) setOverview(ov);
    setCourses(Array.isArray(cs) ? cs : []);
    setApplications(Array.isArray(apps) ? apps : []);
    setTrainees(Array.isArray(trs) ? trs : []);
    setInstructors(Array.isArray(insts) ? insts : []);
  };

  const loadStudio = async (courseId: number) => {
    setStudioId(courseId);
    setSubTab('studio');
    const res = await apiFetch(`/api/lms/admin/courses/${courseId}/full`);
    if (res.ok) {
      setStudio(await res.json());
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    setErr('');
    setTimeout(() => setNotice(''), 3500);
  };

  const handleUploadCourseCover = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch('/api/lms/admin/upload', { method: 'POST', body: fd });
    const d = await res.json();
    if (res.ok && d.url) setNewCourse((p) => ({ ...p, cover_image: d.url }));
  };

  const createCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/lms/admin/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newCourse)
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'تعذر إنشاء الدورة');
      return;
    }
    setNewCourse({ title_ar: '', track: 'cybersecurity', trainer_name: '', hours: '16', delivery_mode: 'hybrid', start_date: '', seats_total: '60', description_ar: '', cover_image: '' });
    flash('تم إنشاء الدورة التدريبية ونشرها بنجاح ✓');
    await loadAll();
  };

  const reviewApplication = async (id: number, status: string) => {
    const res = await apiFetch(`/api/lms/admin/applications/${id}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    const d = await res.json();
    if (res.ok) {
      flash(d.message || 'تم تحديث حالة الطلب ✓');
      await loadAll();
    } else {
      setErr(d.error || 'تعذر تحديث حالة الطلب');
    }
  };

  const kpis = overview?.kpis || {};

  return (
    <div className="space-y-6 text-xs">
      <AdminSectionSaveBar
        sectionName="أكاديمية التدريب LMS"
        notice={notice}
        saveLabel="تحديث بيانات الأكاديمية"
        onSave={async () => {
          await loadAll();
          if (studioId) await loadStudio(studioId);
          flash('تم تحديث بيانات نظام التدريب بنجاح ✓');
        }}
      />

      {err && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-semibold">{err}</div>}

      {/* Top Navigation Pills */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-2xl p-2">
        {(
          [
            ['overview', 'نظرة عامة LMS', BookOpen],
            ['courses', `الدورات (${courses.length})`, GraduationCap],
            ['applications', `طلبات الالتحاق (${applications.length})`, ClipboardList],
            ['trainees', `المتدربون (${trainees.length})`, Users],
            ['instructors', `المدربون (${instructors.length})`, UserPlus]
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`px-3.5 py-2 rounded-xl font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === k ? 'bg-[#0a192f] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
        {studio && (
          <button
            type="button"
            onClick={() => setSubTab('studio')}
            className={`px-3.5 py-2 rounded-xl font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'studio' ? 'bg-blue-700 text-white' : 'bg-blue-50 text-blue-800'
            }`}
          >
            <span>استوديو الدورة: {studio.course.title_ar}</span>
          </button>
        )}
      </div>

      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'الدورات التدريبية', val: kpis.coursesCount ?? 0 },
              { label: 'المتدربون المقيدون', val: kpis.traineesCount ?? 0 },
              { label: 'طلبات قيد المراجعة', val: kpis.pendingApplicationsCount ?? 0 },
              { label: 'الشهادات الصادرة', val: kpis.certificatesCount ?? 0 }
            ].map((k, i) => (
              <div key={i} className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-slate-500">{k.label}</p>
                <p className="text-2xl font-extrabold font-mono-num text-slate-950 mt-1">{k.val}</p>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-950 font-display">أحدث طلبات التسجيل التدريبية</h3>
            <div className="divide-y divide-slate-100">
              {(overview?.recentApplications || []).length === 0 ? (
                <p className="py-4 text-slate-400">لا توجد طلبات تسجيل حديثة.</p>
              ) : (
                overview.recentApplications.map((a: any) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{a.full_name}</p>
                      <p className="text-slate-500">{a.course_title} · <span className="font-mono-num">{a.application_number}</span></p>
                    </div>
                    <span className="font-semibold text-blue-700">{a.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'courses' && (
        <div className="space-y-6">
          <form onSubmit={createCourse} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-950 font-display">إضافة دورة تدريبية جديدة</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input required placeholder="عنوان الدورة التدريبية *" value={newCourse.title_ar} onChange={(e) => setNewCourse({ ...newCourse, title_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
              <select value={newCourse.track} onChange={(e) => setNewCourse({ ...newCourse, track: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl bg-white">
                <option value="cybersecurity">الأمن السيبراني</option>
                <option value="programming">البرمجة</option>
                <option value="ai">الذكاء الاصطناعي</option>
                <option value="digital_safety">السلامة الرقمية</option>
                <option value="digital_transformation">التحول الرقمي</option>
                <option value="job_market">مهارات سوق العمل</option>
              </select>
              <input placeholder="اسم المدرب الرئيسي" value={newCourse.trainer_name} onChange={(e) => setNewCourse({ ...newCourse, trainer_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
              <input type="number" placeholder="الساعات" value={newCourse.hours} onChange={(e) => setNewCourse({ ...newCourse, hours: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
              <select value={newCourse.delivery_mode} onChange={(e) => setNewCourse({ ...newCourse, delivery_mode: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl bg-white">
                <option value="hybrid">هجين</option>
                <option value="online">أونلاين</option>
                <option value="onsite">حضوري</option>
              </select>
              <input type="date" value={newCourse.start_date} onChange={(e) => setNewCourse({ ...newCourse, start_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
              <input type="number" placeholder="عدد المقاعد" value={newCourse.seats_total} onChange={(e) => setNewCourse({ ...newCourse, seats_total: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
              <label className="flex items-center justify-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>{newCourse.cover_image ? 'تم رفع الغلاف ✓' : 'رفع صورة الغلاف'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleUploadCourseCover(e.target.files[0])} />
              </label>
            </div>
            <textarea rows={2} placeholder="الوصف التفصيلي للبرنامج التدريبي..." value={newCourse.description_ar} onChange={(e) => setNewCourse({ ...newCourse, description_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
            <button type="submit" className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> إنشاء الدورة
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {courses.map((c) => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between">
                <div>
                  <CourseCoverVisual
                    src={c.cover_image}
                    title={c.title_ar}
                    track={c.track}
                    hours={c.hours}
                    className="h-40 w-full"
                  />
                  <div className="p-5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-base font-bold text-slate-950 font-display">{c.title_ar}</h4>
                      <span className="font-mono-num text-slate-400">#{c.id}</span>
                    </div>
                    <p className="text-slate-600 line-clamp-2">{c.description_ar}</p>
                    <p className="font-mono-num text-slate-500">
                      {c.modules_count ?? 0} وحدات · {c.lessons_count ?? 0} دروس · {c.enrollments_count ?? 0} متدرب · {c.pending_apps_count ?? 0} طلب جديد
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => loadStudio(c.id)}
                    className="px-4 py-2 bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl font-semibold"
                  >
                    إدارة المنهج والاختبارات والدارسين
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const nextStatus = c.registration_status === 'open' ? 'closed' : 'open';
                        const res = await apiFetch(`/api/lms/admin/courses/${c.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ registration_status: nextStatus })
                        });
                        if (res.ok) {
                          flash(nextStatus === 'open' ? 'تم فتح التسجيل في الدورة ✓' : 'تم إغلاق التسجيل في الدورة');
                          loadAll();
                        }
                      }}
                      className={`px-3 py-2 border rounded-xl font-semibold ${
                        c.registration_status === 'open'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {c.registration_status === 'open' ? 'التسجيل مفتوح' : 'التسجيل مغلق'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiFetch(`/api/lms/admin/courses/${c.id}/export.xlsx`);
                        if (!res.ok) {
                          setErr('تعذر تحميل ملف Excel للدورة');
                          return;
                        }
                        const blob = await res.blob();
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `course_${c.id}_report.xlsx`;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(url);
                      }}
                      className="px-3 py-2 border border-slate-300 rounded-xl font-semibold inline-flex items-center gap-1 hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" /> Excel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/lms/admin/courses/${c.id}`, { method: 'DELETE' });
                        loadAll();
                      }}
                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl"
                      title="أرشفة الدورة"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'applications' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-start">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 text-start">رقم الطلب</th>
                <th className="py-2.5 px-3 text-start">المتقدم</th>
                <th className="py-2.5 px-3 text-start">الدورة</th>
                <th className="py-2.5 px-3 text-start">الحالة</th>
                <th className="py-2.5 px-3 text-start">إجراء القبول / المراجعة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {applications.map((app) => (
                <tr key={app.id}>
                  <td className="py-2.5 px-3 font-mono-num font-bold">{app.application_number || `#${app.id}`}</td>
                  <td className="py-2.5 px-3">
                    <p className="font-bold text-slate-900">{app.full_name}</p>
                    <p className="font-mono-num text-slate-500">{app.email} · {app.phone}</p>
                  </td>
                  <td className="py-2.5 px-3">{app.course_title}</td>
                  <td className="py-2.5 px-3 font-bold text-blue-700">{app.status}</td>
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => reviewApplication(app.id, 'accepted')}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
                      >
                        قبول وتفعيل القيد
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewApplication(app.id, 'waitlist')}
                        className="px-2.5 py-1 bg-amber-100 text-amber-800 rounded-lg font-semibold"
                      >
                        انتظار
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewApplication(app.id, 'rejected')}
                        className="px-2.5 py-1 bg-rose-100 text-rose-700 rounded-lg font-semibold"
                      >
                        رفض
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'trainees' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await apiFetch('/api/lms/admin/trainees', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newTrainee)
              });
              if (res.ok) {
                setNewTrainee({ full_name: '', email: '', phone: '', governorate: '', course_id: '' });
                flash('تم إضافة المتدرب بنجاح ✓');
                loadAll();
              }
            }}
            className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
          >
            <input required placeholder="اسم المتدرب *" value={newTrainee.full_name} onChange={(e) => setNewTrainee({ ...newTrainee, full_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <input required type="email" placeholder="البريد الإلكتروني *" value={newTrainee.email} onChange={(e) => setNewTrainee({ ...newTrainee, email: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <input placeholder="الهاتف" value={newTrainee.phone} onChange={(e) => setNewTrainee({ ...newTrainee, phone: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <input placeholder="المحافظة" value={newTrainee.governorate} onChange={(e) => setNewTrainee({ ...newTrainee, governorate: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <select value={newTrainee.course_id} onChange={(e) => setNewTrainee({ ...newTrainee, course_id: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl bg-white">
              <option value="">قيد في دورة (اختياري)</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
            </select>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-xl font-semibold">إضافة متدرب</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 text-start">رقم القيد</th>
                  <th className="py-2.5 px-3 text-start">الاسم</th>
                  <th className="py-2.5 px-3 text-start">البريد / الهاتف</th>
                  <th className="py-2.5 px-3 text-start">الدورات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trainees.map((tr) => (
                  <tr key={tr.id}>
                    <td className="py-2 px-3 font-mono-num font-bold text-blue-700">{tr.trainee_number}</td>
                    <td className="py-2 px-3 font-semibold">{tr.full_name}</td>
                    <td className="py-2 px-3 font-mono-num text-slate-500">{tr.email} · {tr.phone}</td>
                    <td className="py-2 px-3 font-mono-num">{tr.enrollments_count ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'instructors' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await apiFetch('/api/lms/admin/instructors', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newInst)
              });
              if (res.ok) {
                setNewInst({ full_name: '', email: '', phone: '', specialization: '', password: '' });
                flash('تم إضافة المدرب بنجاح ✓');
                loadAll();
              }
            }}
            className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-6 gap-3"
          >
            <input required placeholder="اسم المدرب *" value={newInst.full_name} onChange={(e) => setNewInst({ ...newInst, full_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <input required type="email" placeholder="البريد الإلكتروني *" value={newInst.email} onChange={(e) => setNewInst({ ...newInst, email: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <input placeholder="الهاتف" value={newInst.phone} onChange={(e) => setNewInst({ ...newInst, phone: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <input placeholder="التخصص" value={newInst.specialization} onChange={(e) => setNewInst({ ...newInst, specialization: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <input type="password" minLength={8} placeholder="كلمة مرور البوابة" value={newInst.password} onChange={(e) => setNewInst({ ...newInst, password: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-xl font-semibold">إضافة مدرب</button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {instructors.map((inst) => (
              <div key={inst.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5">
                <p className="font-bold text-slate-950 text-sm">{inst.full_name}</p>
                <p className="text-blue-700 font-semibold">{inst.specialization || inst.title_ar}</p>
                <p className="font-mono-num text-slate-500">{inst.email}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'studio' && studio && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CourseCoverVisual
                src={studio.course.cover_image}
                title={studio.course.title_ar}
                track={studio.course.track}
                hours={studio.course.hours}
                className="w-20 h-14 rounded-xl shrink-0"
                compact
              />
              <div>
                <h3 className="text-base font-bold text-slate-950 font-display">{studio.course.title_ar}</h3>
                <p className="text-slate-500 font-mono-num">المقيدون: {studio.enrollments?.length || 0} · الوحدات: {studio.modules?.length || 0}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['curriculum', 'المنهج والدروس'],
                  ['exams', 'الاختبارات'],
                  ['assignments', 'الواجبات'],
                  ['attendance', 'الحضور QR'],
                  ['announcements', 'الإعلانات'],
                  ['enrollments', 'المتدربون والشهادات']
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStudioTab(k)}
                  className={`px-3 py-1.5 rounded-xl font-semibold ${studioTab === k ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {studioTab === 'curriculum' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 flex gap-2">
                <input placeholder="عنوان وحدة دراسية جديدة..." value={modTitle} onChange={(e) => setModTitle(e.target.value)} className="flex-1 px-3 py-2 border border-slate-300 rounded-xl" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!modTitle.trim()) return;
                    await apiFetch(`/api/lms/admin/courses/${studio.course.id}/modules`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ title_ar: modTitle })
                    });
                    setModTitle('');
                    loadStudio(studio.course.id);
                  }}
                  className="px-4 py-2 bg-blue-700 text-white rounded-xl font-semibold"
                >
                  إضافة وحدة
                </button>
              </div>

              {(studio.modules || []).map((mod: any) => {
                const lf = lessonForms[mod.id] || { title_ar: '', video_url: '', duration_minutes: '25', content_ar: '' };
                return (
                  <div key={mod.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <h4 className="font-bold text-slate-950 text-sm">{mod.title_ar}</h4>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/lms/admin/modules/${mod.id}`, { method: 'DELETE' });
                          loadStudio(studio.course.id);
                        }}
                        className="text-rose-600"
                      >
                        حذف الوحدة
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {(mod.lessons || []).map((ls: any) => (
                        <div key={ls.id} className="p-2.5 bg-slate-50 rounded-xl flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{ls.title_ar}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/lms/admin/lessons/${ls.id}`, { method: 'DELETE' });
                              loadStudio(studio.course.id);
                            }}
                            className="text-rose-600"
                          >
                            حذف
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                      <input placeholder="عنوان درس جديد *" value={lf.title_ar} onChange={(e) => setLessonForms({ ...lessonForms, [mod.id]: { ...lf, title_ar: e.target.value } })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                      <input placeholder="رابط الفيديو / التسجيل" value={lf.video_url} onChange={(e) => setLessonForms({ ...lessonForms, [mod.id]: { ...lf, video_url: e.target.value } })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                      <input placeholder="ملخص / محتوى الدرس" value={lf.content_ar} onChange={(e) => setLessonForms({ ...lessonForms, [mod.id]: { ...lf, content_ar: e.target.value } })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!lf.title_ar.trim()) return;
                          await apiFetch(`/api/lms/admin/modules/${mod.id}/lessons`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(lf)
                          });
                          setLessonForms({ ...lessonForms, [mod.id]: { title_ar: '', video_url: '', duration_minutes: '25', content_ar: '' } });
                          loadStudio(studio.course.id);
                        }}
                        className="px-4 py-2 bg-[#0a192f] text-white rounded-xl font-semibold"
                      >
                        إضافة درس
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {studioTab === 'exams' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input placeholder="عنوان الاختبار" value={examForm.title_ar} onChange={(e) => setExamForm({ ...examForm, title_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                <input type="number" placeholder="المدة بالدقائق" value={examForm.duration_minutes} onChange={(e) => setExamForm({ ...examForm, duration_minutes: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                <input type="number" placeholder="درجة النجاح %" value={examForm.pass_score} onChange={(e) => setExamForm({ ...examForm, pass_score: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!examForm.title_ar.trim()) return;
                    await apiFetch(`/api/lms/admin/courses/${studio.course.id}/exams`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(examForm)
                    });
                    setExamForm({ title_ar: '', duration_minutes: '30', pass_score: '60', max_attempts: '2' });
                    loadStudio(studio.course.id);
                  }}
                  className="px-4 py-2 bg-blue-700 text-white rounded-xl font-semibold"
                >
                  إنشاء اختبار
                </button>
              </div>
              {(studio.exams || []).map((ex: any) => {
                const qf = qForms[ex.id] || { question_text: '', question_type: 'mcq', options: 'الخيار الأول, الخيار الثاني, الخيار الثالث', correct_answer: 'الخيار الأول', points: '5' };
                return (
                  <div key={ex.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-slate-950 text-sm">{ex.title_ar} ({ex.questions?.length || 0} أسئلة)</h4>
                      <span className="font-mono-num text-slate-500">محاولات: {ex.attempts_count}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                      <input placeholder="نص السؤال *" value={qf.question_text} onChange={(e) => setQForms({ ...qForms, [ex.id]: { ...qf, question_text: e.target.value } })} className="px-3 py-2 border border-slate-300 rounded-xl sm:col-span-2" />
                      <input placeholder="الخيارات (مفصولة بفاصلة ,)" value={qf.options} onChange={(e) => setQForms({ ...qForms, [ex.id]: { ...qf, options: e.target.value } })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                      <input placeholder="الإجابة الصحيحة" value={qf.correct_answer} onChange={(e) => setQForms({ ...qForms, [ex.id]: { ...qf, correct_answer: e.target.value } })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!qf.question_text.trim()) return;
                        await apiFetch(`/api/lms/admin/exams/${ex.id}/questions`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            question_text: qf.question_text,
                            question_type: qf.question_type,
                            options: qf.options.split(',').map((s) => s.trim()).filter(Boolean),
                            correct_answer: qf.correct_answer.trim(),
                            points: Number(qf.points || 5)
                          })
                        });
                        loadStudio(studio.course.id);
                      }}
                      className="px-4 py-2 bg-[#0a192f] text-white rounded-xl font-semibold"
                    >
                      إضافة سؤال للاختبار
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {studioTab === 'assignments' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input placeholder="عنوان الواجب" value={assForm.title_ar} onChange={(e) => setAssForm({ ...assForm, title_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                <input placeholder="وصف المطلوب" value={assForm.description_ar} onChange={(e) => setAssForm({ ...assForm, description_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl sm:col-span-2" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!assForm.title_ar.trim()) return;
                    await apiFetch(`/api/lms/admin/courses/${studio.course.id}/assignments`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(assForm)
                    });
                    setAssForm({ title_ar: '', description_ar: '', max_score: '100' });
                    loadStudio(studio.course.id);
                  }}
                  className="px-4 py-2 bg-blue-700 text-white rounded-xl font-semibold"
                >
                  إضافة واجب
                </button>
              </div>
              {(studio.assignments || []).map((a: any) => (
                <div key={a.id} className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-900">{a.title_ar}</p>
                    <p className="text-slate-500">التسليمات: {a.submissions_count}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/lms/admin/assignments/${a.id}`, { method: 'DELETE' });
                      loadStudio(studio.course.id);
                    }}
                    className="text-rose-600"
                  >
                    حذف
                  </button>
                </div>
              ))}
            </div>
          )}

          {studioTab === 'attendance' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input placeholder="عنوان الجلسة" value={attForm.title_ar} onChange={(e) => setAttForm({ ...attForm, title_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                <input type="date" value={attForm.session_date} onChange={(e) => setAttForm({ ...attForm, session_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl" />
                <select value={attForm.session_mode} onChange={(e) => setAttForm({ ...attForm, session_mode: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-xl bg-white">
                  <option value="online">أونلاين</option>
                  <option value="onsite">حضوري</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiFetch(`/api/lms/admin/courses/${studio.course.id}/attendance-sessions`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(attForm)
                    });
                    if (res.ok) {
                      setActiveQrSession(await res.json());
                      loadStudio(studio.course.id);
                    }
                  }}
                  className="px-4 py-2 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1"
                >
                  <QrCode className="w-4 h-4" /> توليد QR حضور
                </button>
              </div>
              {activeQrSession && (
                <div className="bg-white border border-blue-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-bold text-slate-950 text-sm">{activeQrSession.title_ar}</p>
                    <p className="font-mono-num text-blue-700 font-bold text-lg mt-1">{activeQrSession.qr_token}</p>
                  </div>
                  {activeQrSession.qrDataUrl && <img src={activeQrSession.qrDataUrl} alt="Attendance QR" className="w-28 h-28 border border-slate-200 rounded-xl" />}
                </div>
              )}
              {(studio.attendanceSessions || []).map((s: any) => (
                <div key={s.id} className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-900">{s.title_ar}</p>
                    <p className="font-mono-num text-slate-500">{s.session_date} · رمز: {s.qr_token} · الحضور: {s.present_count}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {studioTab === 'announcements' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <input placeholder="عنوان الإعلان" value={annForm.title_ar} onChange={(e) => setAnnForm({ ...annForm, title_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                <textarea rows={2} placeholder="نص الإعلان للمتدربين..." value={annForm.body_ar} onChange={(e) => setAnnForm({ ...annForm, body_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!annForm.title_ar.trim()) return;
                    await apiFetch(`/api/lms/admin/courses/${studio.course.id}/announcements`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(annForm)
                    });
                    setAnnForm({ title_ar: '', body_ar: '' });
                    loadStudio(studio.course.id);
                  }}
                  className="px-4 py-2 bg-blue-700 text-white rounded-xl font-semibold"
                >
                  نشر الإعلان
                </button>
              </div>
              {(studio.announcements || []).map((a: any) => (
                <div key={a.id} className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="font-bold text-slate-900">{a.title_ar}</p>
                  <p className="text-slate-600 mt-1">{a.body_ar}</p>
                </div>
              ))}
            </div>
          )}

          {studioTab === 'enrollments' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-950 text-sm">المتدربون المقيدون ({studio.enrollments?.length || 0})</h4>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiFetch(`/api/lms/admin/courses/${studio.course.id}/issue-certificates`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({})
                    });
                    const d = await res.json();
                    if (res.ok) flash(`تم إصدار ${d.count} شهادة موثقة لمتدربي الدورة ✓`);
                  }}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-semibold inline-flex items-center gap-1.5"
                >
                  <Award className="w-4 h-4" /> إصدار الشهادات للمجتازين
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {(studio.enrollments || []).map((e: any) => (
                  <div key={e.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-slate-900">{e.full_name} <span className="font-mono-num text-blue-700">({e.trainee_number})</span></p>
                      <p className="font-mono-num text-slate-500">{e.email} · {e.phone}</p>
                    </div>
                    <p className="font-mono-num font-bold text-slate-700">تقدم {Math.round(e.progress_percent || 0)}% · حضور {Math.round(e.attendance_percent || 0)}%</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
