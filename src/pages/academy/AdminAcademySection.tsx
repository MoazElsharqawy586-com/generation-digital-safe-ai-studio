import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Inbox,
  MessageSquare,
  Play,
  Plus,
  Radio,
  Shield,
  ShieldAlert,
  Square,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Video,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';

type SubTab =
  | 'overview'
  | 'lectures'
  | 'courses'
  | 'registrations'
  | 'comments'
  | 'instructors'
  | 'trainees'
  | 'attendance'
  | 'materials'
  | 'certificates';

const PROGRAM_TYPE_LABELS: Record<string, string> = {
  course: 'دورة تدريبية',
  camp: 'معسكر تدريبي',
  workshop: 'ورشة عمل',
  program: 'برنامج تدريبي',
  seminar: 'ندوة',
  meetup: 'لقاء تدريبي'
};

function formatDt(v?: string | null): string {
  if (!v) return '—';
  return String(v).replace('T', ' ').slice(0, 16);
}

export const AdminAcademySection: React.FC = () => {
  const { navigate, liveVersion } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<SubTab>('overview');
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [uploading, setUploading] = useState(false);

  // Lecture Form
  const [lecForm, setLecForm] = useState({
    course_id: '',
    instructor_id: '',
    title_ar: '',
    description_ar: '',
    day_number: '1',
    scheduled_start: '',
    duration_minutes: '60',
    allow_trainee_mic: true,
    allow_trainee_camera: true,
    allow_trainee_screenshare: false,
    allow_chat: true,
    allow_qa: true,
    allow_all_members: true,
    start_immediately: false
  });

  // Program / Course Form (Create & Edit)
  const emptyCourseForm = {
    id: 0,
    title_ar: '',
    track: 'cybersecurity',
    program_type: 'course',
    program_status: 'upcoming',
    days_count: '1',
    trainer_name: '',
    instructor_id: '',
    delivery_mode: 'online',
    hours: '12',
    start_date: '',
    end_date: '',
    members_only: true,
    min_attendance_percent: '75',
    pass_score_percent: '60',
    certificate_template_url: '',
    official_signer_name: 'م. معاذ محمود الشرقاوي',
    official_signer_title: 'مؤسس ورئيس مبادرة جيل رقمي آمن',
    signature_url: '',
    stamp_url: '',
    auto_issue_certificate: false
  };
  const [courseForm, setCourseForm] = useState(emptyCourseForm);

  // Multi-day Program Schedule Drawer
  const [daysModalCourse, setDaysModalCourse] = useState<any>(null);
  const [courseDays, setCourseDays] = useState<any[]>([]);
  const [dayForm, setDayForm] = useState({ day_number: '1', day_date: '', title_ar: '', description_ar: '' });

  // Instructor Form
  const [instForm, setInstForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    title_ar: 'مدرب معتمد',
    specialization: '',
    password: ''
  });

  // Enroll & Materials & Attendance filters
  const [enrollForm, setEnrollForm] = useState({ trainee_id: '', course_id: '' });
  const [matForm, setMatForm] = useState({ course_id: '', lecture_id: '', title_ar: '', description_ar: '' });
  const [attCourseFilter, setAttCourseFilter] = useState<string>('');
  const [attLectureFilter, setAttLectureFilter] = useState<string>('');

  // Registrations Review Tab
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [regCourseFilter, setRegCourseFilter] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState('');
  const [regNotes, setRegNotes] = useState<Record<number, string>>({});

  // Archived Comments & Q&A Tab
  const [archivedComments, setArchivedComments] = useState<any[]>([]);
  const [commentFilters, setCommentFilters] = useState({
    courseId: '',
    lectureId: '',
    programType: 'all',
    searchName: '',
    searchIdentifier: '',
    dateFrom: '',
    dateTo: '',
    status: 'all'
  });
  const [commentAnswerDrafts, setCommentAnswerDrafts] = useState<Record<number, string>>({});

  // Certificate Eligibility, Issuance & Revocation
  const [certCourseId, setCertCourseId] = useState('');
  const [eligibilityData, setEligibilityData] = useState<any>(null);
  const [loadingEligibility, setLoadingEligibility] = useState(false);
  const [revokeModalCert, setRevokeModalCert] = useState<any>(null);
  const [revokeReason, setRevokeReason] = useState('');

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
      if ((json.courses || []).length > 0) {
        const firstId = String(json.courses[0].id);
        setLecForm((p) => (p.course_id ? p : { ...p, course_id: firstId }));
        setMatForm((p) => (p.course_id ? p : { ...p, course_id: firstId }));
        setEnrollForm((p) => (p.course_id ? p : { ...p, course_id: firstId }));
        setCertCourseId((p) => p || firstId);
      }
      if ((json.trainees || []).length > 0) {
        setEnrollForm((p) => (p.trainee_id ? p : { ...p, trainee_id: String(json.trainees[0].id) }));
      }
    } catch (e: any) {
      setErrMsg(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, liveVersion]);

  const loadRegistrations = useCallback(async () => {
    const params = new URLSearchParams();
    if (regCourseFilter) params.set('courseId', regCourseFilter);
    if (regStatusFilter) params.set('status', regStatusFilter);
    const res = await apiFetch(`/api/academy/admin/registrations?${params.toString()}`);
    if (res.ok) setRegistrations(await res.json());
  }, [regCourseFilter, regStatusFilter]);

  const loadArchivedComments = useCallback(async () => {
    const params = new URLSearchParams();
    if (commentFilters.courseId) params.set('courseId', commentFilters.courseId);
    if (commentFilters.lectureId) params.set('lectureId', commentFilters.lectureId);
    if (commentFilters.programType !== 'all') params.set('programType', commentFilters.programType);
    if (commentFilters.searchName.trim()) params.set('searchName', commentFilters.searchName.trim());
    if (commentFilters.searchIdentifier.trim()) params.set('searchIdentifier', commentFilters.searchIdentifier.trim());
    if (commentFilters.dateFrom) params.set('dateFrom', commentFilters.dateFrom);
    if (commentFilters.dateTo) params.set('dateTo', commentFilters.dateTo);
    if (commentFilters.status !== 'all') params.set('status', commentFilters.status);
    const res = await apiFetch(`/api/academy/admin/comments?${params.toString()}`);
    if (res.ok) setArchivedComments(await res.json());
  }, [commentFilters]);

  useEffect(() => {
    if (tab === 'registrations') loadRegistrations();
  }, [tab, loadRegistrations]);

  useEffect(() => {
    if (tab === 'comments') loadArchivedComments();
  }, [tab, loadArchivedComments]);

  const loadDaysForCourse = async (course: any) => {
    setDaysModalCourse(course);
    const res = await apiFetch(`/api/academy/admin/programs/${course.id}/days`);
    if (res.ok) {
      const list = await res.json();
      setCourseDays(list);
      setDayForm({ day_number: String(list.length + 1), day_date: '', title_ar: '', description_ar: '' });
    }
  };

  const uploadAdminImageAsset = async (file: File, targetField: 'certificate_template_url' | 'signature_url' | 'stamp_url') => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch('/api/lms/admin/upload/docs', { method: 'POST', body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر رفع الصورة');
      setCourseForm((p) => ({ ...p, [targetField]: d.url }));
      flash('تم رفع الملف بنجاح');
    } catch (e: any) {
      flash(e.message, true);
    } finally {
      setUploading(false);
    }
  };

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

  const exportCommentsExcel = async () => {
    try {
      const params = new URLSearchParams();
      if (commentFilters.courseId) params.set('courseId', commentFilters.courseId);
      if (commentFilters.lectureId) params.set('lectureId', commentFilters.lectureId);
      if (commentFilters.programType !== 'all') params.set('programType', commentFilters.programType);
      if (commentFilters.searchName.trim()) params.set('searchName', commentFilters.searchName.trim());
      if (commentFilters.searchIdentifier.trim()) params.set('searchIdentifier', commentFilters.searchIdentifier.trim());
      if (commentFilters.dateFrom) params.set('dateFrom', commentFilters.dateFrom);
      if (commentFilters.dateTo) params.set('dateTo', commentFilters.dateTo);
      if (commentFilters.status !== 'all') params.set('status', commentFilters.status);
      const res = await apiFetch(`/api/academy/admin/comments/export.xlsx?${params.toString()}`);
      if (!res.ok) throw new Error('تعذر تصدير أرشيف التعليقات');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `academy-comments-archive-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash('تم تصدير أرشيف الأسئلة والتعليقات بصيغة Excel بنجاح');
    } catch (e: any) {
      flash(e.message, true);
    }
  };

  const inspectProgramEligibility = async (courseIdStr: string) => {
    if (!courseIdStr) return;
    setLoadingEligibility(true);
    try {
      const res = await apiFetch(`/api/academy/admin/programs/${courseIdStr}/certificate-eligibility`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر فحص الأهلية');
      setEligibilityData(d);
    } catch (e: any) {
      flash(e.message, true);
    } finally {
      setLoadingEligibility(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
        جارٍ تحميل إدارة الأكاديمية...
      </div>
    );
  }

  const inputCls = 'w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-700';
  const stats = data?.stats || {};

  const subTabs: Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'النظرة العامة', icon: Radio },
    { id: 'lectures', label: 'القاعات والبث المباشر', icon: Video },
    { id: 'courses', label: 'البرامج والأيام والشهادة', icon: BookOpen },
    { id: 'registrations', label: 'طلبات التسجيل', icon: Inbox },
    { id: 'comments', label: 'أرشيف الأسئلة والتعليقات', icon: MessageSquare },
    { id: 'instructors', label: 'المحاضرون وصلاحياتهم', icon: Shield },
    { id: 'trainees', label: 'المتدربون والإلحاق', icon: Users },
    { id: 'attendance', label: 'الحضور وتصدير Excel', icon: ClipboardCheck },
    { id: 'materials', label: 'المواد التدريبية', icon: FileText },
    { id: 'certificates', label: 'الأهلية والشهادات', icon: Award }
  ];

  const filteredAttendance = (data?.attendanceLogs || []).filter((a: any) => {
    if (attCourseFilter && String(a.course_id) !== attCourseFilter) return false;
    if (attLectureFilter && String(a.lecture_id) !== attLectureFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6" dir="rtl">
      {/* Executive Header Banner */}
      <div className="rounded-2xl bg-gradient-to-l from-[#0a192f] via-[#13294b] to-[#1e3a8a] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#e6c473]">قسم الأكاديمية الإلكترونية المباشرة · مبادرة جيل رقمي آمن</p>
          <h2 className="text-xl font-bold font-display">إدارة الأكاديمية التدريبية وقاعات البث والشهادات</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/member/academy')}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
          >
            أكاديميتي (بوابة العضو)
          </button>
          <button
            type="button"
            onClick={() => navigate('/instructor')}
            className="px-3.5 py-2 rounded-xl bg-[#c89b3c] hover:bg-[#b5892e] text-slate-950 text-xs font-bold"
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
                active ? 'bg-[#0a192f] text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#c89b3c]' : 'text-blue-700'}`} />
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
              { label: 'قاعات مباشرة الآن', value: stats.liveNowCount || 0, cls: 'text-blue-700' },
              { label: 'إجمالي المحاضرات', value: stats.lecturesCount || 0, cls: 'text-[#0a192f]' },
              { label: 'البرامج التدريبية', value: stats.coursesCount || 0, cls: 'text-blue-700' },
              { label: 'المحاضرون المعتمدون', value: stats.instructorsCount || 0, cls: 'text-[#0a192f]' },
              { label: 'المتدربون المسجلون', value: stats.traineesCount || 0, cls: 'text-slate-950' },
              { label: 'سجلات الحضور المرصودة', value: stats.attendanceCount || 0, cls: 'text-sky-700' },
              { label: 'المواد والمرفقات', value: stats.materialsCount || 0, cls: 'text-slate-800' },
              { label: 'الشهادات الصادرة', value: stats.certificatesCount || 0, cls: 'text-[#c89b3c]' }
            ].map((k) => (
              <div key={k.label} className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">{k.label}</p>
                <p className={`text-2xl font-bold font-mono-num mt-1 ${k.cls}`}>{k.value}</p>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#0a192f] text-sm">المحاضرات والقاعات الحالية والمجدولة</h3>
              <button type="button" onClick={() => setTab('lectures')} className="text-xs font-bold text-blue-700 hover:underline">
                إدارة الجدولة والقاعات
              </button>
            </div>
            {(data?.lectures || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4">لا توجد محاضرات مجدولة بعد. انتقل إلى «القاعات والبث المباشر» لإنشاء أول محاضرة.</p>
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
                            ? 'bg-blue-100 text-blue-800'
                            : l.status === 'scheduled'
                              ? 'bg-sky-50 text-sky-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {l.status === 'live' ? `مباشر (${l.active_participants || 0})` : l.status === 'scheduled' ? 'مجدولة' : 'منتهية'}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/academy/room/${l.id}`)}
                        className="px-3 py-1.5 rounded-lg bg-[#0a192f] text-white text-xs font-semibold"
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
                  day_number: Number(lecForm.day_number || 1),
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
            <h3 className="text-sm font-bold text-[#0a192f] flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-700" />
              جدولة محاضرة مباشرة جديدة
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                required
                value={lecForm.course_id}
                onChange={(e) => setLecForm({ ...lecForm, course_id: e.target.value })}
                className={inputCls}
              >
                <option value="">اختر البرنامج التدريبي...</option>
                {(data?.courses || []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.title_ar}</option>
                ))}
              </select>
              <select
                value={lecForm.instructor_id}
                onChange={(e) => setLecForm({ ...lecForm, instructor_id: e.target.value })}
                className={inputCls}
              >
                <option value="">محاضر البرنامج الافتراضي</option>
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
                type="number"
                min={1}
                max={180}
                placeholder="اليوم التدريبي (مثال: 1)"
                value={lecForm.day_number}
                onChange={(e) => setLecForm({ ...lecForm, day_number: e.target.value })}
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
            </div>
            <textarea
              rows={2}
              placeholder="وصف موجز لمحاور المحاضرة..."
              value={lecForm.description_ar}
              onChange={(e) => setLecForm({ ...lecForm, description_ar: e.target.value })}
              className={inputCls}
            />
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-bold text-[#0a192f]">
                <input
                  type="checkbox"
                  checked={lecForm.start_immediately}
                  onChange={(e) => setLecForm({ ...lecForm, start_immediately: e.target.checked })}
                />
                <span>فتح القاعة وبثها مباشر الآن</span>
              </label>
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
                <span>تفعيل الأسئلة والتعليقات</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-blue-800">
                <input type="checkbox" checked={lecForm.allow_all_members} onChange={(e) => setLecForm({ ...lecForm, allow_all_members: e.target.checked })} />
                <span>إتاحة الجلسة لجميع الأعضاء المعتمدين</span>
              </label>
            </div>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-sm font-bold">
              حفظ وجدولة المحاضرة
            </button>
          </form>

          {/* Lectures Table */}
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {(data?.lectures || []).map((l: any) => (
              <div key={l.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="font-bold text-slate-950 text-sm">
                    {l.title_ar} {l.day_number ? <span className="text-xs font-normal text-blue-700">· اليوم {l.day_number}</span> : null}
                  </p>
                  <p className="text-xs text-slate-500 font-mono-num">
                    {l.course_title} · المحاضر: {l.instructor_name} · {formatDt(l.scheduled_start)} · رمز القاعة: {l.room_code}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    شاشة المتدربين: {l.allow_trainee_screenshare ? 'مسموحة' : 'مقيدة للمحاضر'} · حضور: {l.attendance_count || 0} · مشاركات: {l.questions_count || 0}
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
                      className="px-3 py-1.5 rounded-lg bg-blue-700 text-white font-semibold inline-flex items-center gap-1"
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
                    className="px-3 py-1.5 rounded-lg bg-[#0a192f] text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Video className="w-3.5 h-3.5 text-[#c89b3c]" /> دخول القاعة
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
              const isEdit = Boolean(courseForm.id);
              const url = isEdit ? `/api/lms/admin/courses/${courseForm.id}` : '/api/lms/admin/courses';
              const res = await apiFetch(url, {
                method: isEdit ? 'PATCH' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...courseForm,
                  hours: Number(courseForm.hours || 12),
                  days_count: Math.max(1, Number(courseForm.days_count || 1)),
                  min_attendance_percent: Number(courseForm.min_attendance_percent || 75),
                  pass_score_percent: Number(courseForm.pass_score_percent || 60),
                  instructor_id: courseForm.instructor_id ? Number(courseForm.instructor_id) : undefined
                })
              });
              const d = await res.json();
              if (!res.ok) {
                flash(d.error || 'تعذر حفظ البرنامج التدريبي', true);
                return;
              }
              setCourseForm(emptyCourseForm);
              flash(isEdit ? 'تم تحديث بيانات البرنامج وقالب الشهادة بنجاح' : 'تمت إضافة البرنامج التدريبي إلى الأكاديمية');
              loadData();
            }}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0a192f]">
                {courseForm.id ? `تعديل البرنامج: ${courseForm.title_ar}` : 'إنشاء برنامج / دورة / معسكر / ورشة جديدة'}
              </h3>
              {courseForm.id > 0 && (
                <button type="button" onClick={() => setCourseForm(emptyCourseForm)} className="text-xs font-bold text-slate-500">
                  إلغاء التعديل
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input type="text" required placeholder="اسم البرنامج أو الدورة" value={courseForm.title_ar} onChange={(e) => setCourseForm({ ...courseForm, title_ar: e.target.value })} className={inputCls} />
              <select value={courseForm.program_type} onChange={(e) => setCourseForm({ ...courseForm, program_type: e.target.value })} className={inputCls}>
                {Object.entries(PROGRAM_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <select value={courseForm.program_status} onChange={(e) => setCourseForm({ ...courseForm, program_status: e.target.value })} className={inputCls}>
                <option value="upcoming">قادم (upcoming)</option>
                <option value="active">نشط حالياً (active)</option>
                <option value="completed">منتهٍ ومؤهل للشهادات (completed)</option>
              </select>
              <select value={courseForm.instructor_id} onChange={(e) => setCourseForm({ ...courseForm, instructor_id: e.target.value })} className={inputCls}>
                <option value="">اختر المحاضر المسؤول...</option>
                {(data?.instructors || []).map((i: any) => (
                  <option key={i.id} value={i.id}>{i.full_name}</option>
                ))}
              </select>
              <select value={courseForm.delivery_mode} onChange={(e) => setCourseForm({ ...courseForm, delivery_mode: e.target.value })} className={inputCls}>
                <option value="online">عن بُعد (مباشر)</option>
                <option value="hybrid">مدمج (حضوري + مباشر)</option>
                <option value="onsite">حضوري</option>
              </select>
              <input type="text" placeholder="اسم المدرب الظاهر" value={courseForm.trainer_name} onChange={(e) => setCourseForm({ ...courseForm, trainer_name: e.target.value })} className={inputCls} />
              <input type="number" min={1} placeholder="عدد الأيام" value={courseForm.days_count} onChange={(e) => setCourseForm({ ...courseForm, days_count: e.target.value })} className={inputCls} />
              <input type="number" min={1} placeholder="الساعات التدريبية" value={courseForm.hours} onChange={(e) => setCourseForm({ ...courseForm, hours: e.target.value })} className={inputCls} />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" title="تاريخ البداية" value={courseForm.start_date} onChange={(e) => setCourseForm({ ...courseForm, start_date: e.target.value })} className={inputCls} />
                <input type="date" title="تاريخ النهاية" value={courseForm.end_date} onChange={(e) => setCourseForm({ ...courseForm, end_date: e.target.value })} className={inputCls} />
              </div>
              <input type="number" min={0} max={100} placeholder="نسبة الحضور المطلوبة (%)" value={courseForm.min_attendance_percent} onChange={(e) => setCourseForm({ ...courseForm, min_attendance_percent: e.target.value })} className={inputCls} />
              <input type="number" min={0} max={100} placeholder="نسبة نجاح الاختبار (%)" value={courseForm.pass_score_percent} onChange={(e) => setCourseForm({ ...courseForm, pass_score_percent: e.target.value })} className={inputCls} />
              <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer">
                <input type="checkbox" checked={courseForm.members_only} onChange={(e) => setCourseForm({ ...courseForm, members_only: e.target.checked })} />
                <span>قصر التسجيل على الأعضاء المعتمدين</span>
              </label>
            </div>

            {/* Certificate Design & Signatory Customization per Program */}
            <div className="border-t border-slate-100 pt-4 space-y-3">
              <p className="text-xs font-bold text-[#0a192f]">إعدادات تصميم الشهادة والاعتماد الرسمي لهذا البرنامج</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input type="text" placeholder="اسم الموقّع الرسمي (مثال: م. معاذ محمود الشرقاوي)" value={courseForm.official_signer_name} onChange={(e) => setCourseForm({ ...courseForm, official_signer_name: e.target.value })} className={inputCls} />
                <input type="text" placeholder="الصفة الوظيفية للموقّع" value={courseForm.official_signer_title} onChange={(e) => setCourseForm({ ...courseForm, official_signer_title: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {[
                  { key: 'certificate_template_url' as const, label: 'قالب/خلفية الشهادة (PNG/JPG)' },
                  { key: 'signature_url' as const, label: 'صورة التوقيع (PNG شفاف)' },
                  { key: 'stamp_url' as const, label: 'صورة الختم الرسمي (PNG شفاف)' }
                ].map((asset) => (
                  <div key={asset.key} className="border border-slate-200 rounded-xl p-3 space-y-2">
                    <p className="font-semibold text-slate-700">{asset.label}</p>
                    <div className="flex gap-2 items-center">
                      <label className="px-3 py-1.5 rounded-lg bg-[#0a192f] text-white font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0">
                        <Upload className="w-3.5 h-3.5 text-[#c89b3c]" />
                        <span>{uploading ? 'رفع...' : 'رفع ملف'}</span>
                        <input
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp"
                          className="hidden"
                          onChange={(e) => e.target.files?.[0] && uploadAdminImageAsset(e.target.files[0], asset.key)}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="أو رابط مباشر..."
                        value={(courseForm as any)[asset.key]}
                        onChange={(e) => setCourseForm({ ...courseForm, [asset.key]: e.target.value })}
                        className="flex-1 min-w-0 px-2 py-1 border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-sm font-bold">
              {courseForm.id ? 'حفظ تعديلات البرنامج والشهادة' : 'إنشاء البرنامج التدريبي'}
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(data?.courses || []).map((c: any) => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 flex flex-col justify-between">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-blue-700">{PROGRAM_TYPE_LABELS[c.program_type || 'course'] || 'برنامج'}</span>
                    <span className="font-mono-num text-slate-500">{c.days_count || 1} أيام · {c.hours || 0} س</span>
                  </div>
                  <h4 className="font-bold text-slate-950 text-sm">{c.title_ar}</h4>
                  <p className="text-xs text-slate-500">
                    {c.trainer_name || 'غير محدد'} · {c.enrolled_count || 0} مسجل · {c.lectures_count || 0} محاضرات
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono-num">
                    الحالة: {c.program_status || 'upcoming'} {c.end_date ? `· ينتهي ${c.end_date}` : ''}
                  </p>
                </div>
                <div className="pt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCourseForm({
                        ...emptyCourseForm,
                        ...c,
                        id: c.id,
                        days_count: String(c.days_count || 1),
                        hours: String(c.hours || 12),
                        instructor_id: c.instructor_id ? String(c.instructor_id) : '',
                        min_attendance_percent: String(c.min_attendance_percent ?? 75),
                        pass_score_percent: String(c.pass_score_percent ?? 60),
                        members_only: c.members_only !== 0,
                        auto_issue_certificate: Boolean(c.auto_issue_certificate)
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#0a192f] text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> تعديل / شهادة
                  </button>
                  <button
                    type="button"
                    onClick={() => loadDaysForCourse(c)}
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Calendar className="w-3.5 h-3.5" /> الأيام
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLecForm((p) => ({ ...p, course_id: String(c.id) }));
                      setTab('lectures');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold"
                  >
                    محاضرة
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'registrations' ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
            <select value={regCourseFilter} onChange={(e) => setRegCourseFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl">
              <option value="">كل البرامج التدريبية</option>
              {(data?.courses || []).map((c: any) => (
                <option key={c.id} value={c.id}>{c.title_ar}</option>
              ))}
            </select>
            <select value={regStatusFilter} onChange={(e) => setRegStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl">
              <option value="">كل الحالات</option>
              <option value="pending">قيد المراجعة</option>
              <option value="accepted">مقبول</option>
              <option value="rejected">مرفوض</option>
            </select>
            <button type="button" onClick={loadRegistrations} className="px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-bold">
              تحديث القائمة
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">العضو المتقدم</th>
                  <th className="px-4 py-3 text-start">رقم العضوية</th>
                  <th className="px-4 py-3 text-start">البرنامج</th>
                  <th className="px-4 py-3 text-start">الحالة</th>
                  <th className="px-4 py-3 text-start">ملاحظة ومراجعة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registrations.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">لا توجد طلبات تسجيل مطابقة.</td>
                  </tr>
                ) : (
                  registrations.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{r.full_name}</p>
                        <p className="text-[11px] text-slate-500 font-mono-num">{r.email} · {r.application_number}</p>
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs font-bold text-blue-800">
                        {r.verified_member_number || r.member_number || 'غير مربوط'}
                      </td>
                      <td className="px-4 py-3 text-xs">{r.course_title}</td>
                      <td className="px-4 py-3 text-xs font-bold">
                        {r.status === 'accepted' ? (
                          <span className="text-emerald-700">مقبول</span>
                        ) : r.status === 'rejected' ? (
                          <span className="text-rose-700">مرفوض</span>
                        ) : (
                          <span className="text-amber-700">قيد المراجعة</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="ملاحظة / سبب الرفض..."
                            value={regNotes[r.id] || ''}
                            onChange={(e) => setRegNotes((p) => ({ ...p, [r.id]: e.target.value }))}
                            className="px-2 py-1 text-xs border border-slate-200 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await apiFetch(`/api/academy/admin/registrations/${r.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ status: 'accepted', admin_notes: regNotes[r.id] || '' })
                              });
                              if (res.ok) {
                                flash(`تم قبول تسجيل ${r.full_name} وإدراجه بالبرنامج`);
                                loadRegistrations();
                                loadData();
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-700 text-white text-xs font-bold"
                          >
                            قبول
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await apiFetch(`/api/academy/admin/registrations/${r.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ status: 'rejected', rejection_reason: regNotes[r.id] || 'لم يتم استيفاء شروط التسجيل' })
                              });
                              if (res.ok) {
                                flash(`تم رفض طلب ${r.full_name}`);
                                loadRegistrations();
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold"
                          >
                            رفض
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'comments' ? (
        <div className="space-y-4">
          {/* Archive Filter Bar + Excel Export */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[#0a192f]">أرشيف الأسئلة والتعليقات المحفوظ لجميع المحاضرات</h3>
              <button
                type="button"
                onClick={exportCommentsExcel}
                className="px-4 py-2 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#c89b3c]" />
                تصدير Excel (.xlsx)
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <select value={commentFilters.courseId} onChange={(e) => setCommentFilters((p) => ({ ...p, courseId: e.target.value }))} className={inputCls}>
                <option value="">كل البرامج والدورات</option>
                {(data?.courses || []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.title_ar}</option>
                ))}
              </select>
              <select value={commentFilters.lectureId} onChange={(e) => setCommentFilters((p) => ({ ...p, lectureId: e.target.value }))} className={inputCls}>
                <option value="">كل المحاضرات</option>
                {(data?.lectures || []).map((l: any) => (
                  <option key={l.id} value={l.id}>{l.title_ar}</option>
                ))}
              </select>
              <select value={commentFilters.programType} onChange={(e) => setCommentFilters((p) => ({ ...p, programType: e.target.value }))} className={inputCls}>
                <option value="all">كل أنواع البرامج</option>
                {Object.entries(PROGRAM_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <select value={commentFilters.status} onChange={(e) => setCommentFilters((p) => ({ ...p, status: e.target.value }))} className={inputCls}>
                <option value="all">كل الحالات</option>
                <option value="published">منشور</option>
                <option value="answered">تمت الإجابة</option>
                <option value="deleted">محذوف من الإدارة</option>
              </select>
              <input type="text" placeholder="بحث باسم العضو..." value={commentFilters.searchName} onChange={(e) => setCommentFilters((p) => ({ ...p, searchName: e.target.value }))} className={inputCls} />
              <input type="text" placeholder="بحث بالرقم التعريفي / العضوية..." value={commentFilters.searchIdentifier} onChange={(e) => setCommentFilters((p) => ({ ...p, searchIdentifier: e.target.value }))} className={inputCls} />
              <input type="date" title="من تاريخ" value={commentFilters.dateFrom} onChange={(e) => setCommentFilters((p) => ({ ...p, dateFrom: e.target.value }))} className={inputCls} />
              <input type="date" title="إلى تاريخ" value={commentFilters.dateTo} onChange={(e) => setCommentFilters((p) => ({ ...p, dateTo: e.target.value }))} className={inputCls} />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-3 text-start">#</th>
                  <th className="px-3 py-3 text-start">العضو / التعريفي</th>
                  <th className="px-3 py-3 text-start">التدريب والمحاضرة</th>
                  <th className="px-3 py-3 text-start">النص الكامل</th>
                  <th className="px-3 py-3 text-start">النوع والرد</th>
                  <th className="px-3 py-3 text-start">التاريخ والوقت</th>
                  <th className="px-3 py-3 text-start">الحالة وإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {archivedComments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">لا توجد تعليقات أو أسئلة مطابقة للتصفية الحالية.</td>
                  </tr>
                ) : (
                  archivedComments.map((c, idx) => (
                    <tr key={c.id} className={c.is_deleted ? 'bg-rose-50/40' : ''}>
                      <td className="px-3 py-3 font-mono-num">{idx + 1}</td>
                      <td className="px-3 py-3">
                        <p className="font-bold text-slate-900">{c.sender_name}</p>
                        <p className="font-mono-num text-[11px] text-blue-700">{c.participant_identifier || '—'}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-800">{c.course_title}</p>
                        <p className="text-[11px] text-slate-500">{c.lecture_title} · {c.instructor_name}</p>
                      </td>
                      <td className="px-3 py-3 max-w-xs">
                        <p className="whitespace-pre-wrap text-slate-800 leading-relaxed">{c.body}</p>
                      </td>
                      <td className="px-3 py-3 space-y-1">
                        <span className={`font-bold ${c.message_type === 'question' ? 'text-amber-700' : 'text-blue-700'}`}>
                          {c.message_type === 'question' ? 'سؤال' : 'تعليق'}
                        </span>
                        {c.answer_text ? (
                          <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-1.5">
                            {c.answer_text}
                          </p>
                        ) : !c.is_deleted ? (
                          <div className="flex gap-1">
                            <input
                              type="text"
                              placeholder="رد..."
                              value={commentAnswerDrafts[c.id] || ''}
                              onChange={(e) => setCommentAnswerDrafts((p) => ({ ...p, [c.id]: e.target.value }))}
                              className="w-28 px-2 py-1 border border-slate-200 rounded"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const ans = (commentAnswerDrafts[c.id] || '').trim();
                                if (!ans) return;
                                await apiFetch(`/api/academy/messages/${c.id}/answer`, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ answer_text: ans })
                                });
                                setCommentAnswerDrafts((p) => ({ ...p, [c.id]: '' }));
                                flash('تم حفظ الرد');
                                loadArchivedComments();
                              }}
                              className="px-2 py-1 rounded bg-[#0a192f] text-white font-bold"
                            >
                              رد
                            </button>
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 font-mono-num text-[11px] text-slate-600">
                        <div>{c.resolved_sent_date}</div>
                        <div>{c.resolved_sent_time}</div>
                      </td>
                      <td className="px-3 py-3 space-y-1">
                        <div className="font-bold">
                          {c.is_deleted ? (
                            <span className="text-rose-700">محذوف من الإدارة</span>
                          ) : c.is_answered ? (
                            <span className="text-emerald-700">تمت الإجابة</span>
                          ) : (
                            <span className="text-blue-700">منشور</span>
                          )}
                        </div>
                        {!c.is_deleted && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/academy/comments/${c.id}`, { method: 'DELETE' });
                              flash('تم حذف المشاركة من القاعة مع الإبقاء عليها في الأرشيف');
                              loadArchivedComments();
                            }}
                            className="text-rose-600 hover:underline font-semibold"
                          >
                            حذف من القاعة
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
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
            <h3 className="text-sm font-bold text-[#0a192f]">إضافة محاضر جديد للأكاديمية</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input type="text" required placeholder="الاسم الكامل للمحاضر" value={instForm.full_name} onChange={(e) => setInstForm({ ...instForm, full_name: e.target.value })} className={inputCls} />
              <input type="email" required placeholder="البريد الإلكتروني" value={instForm.email} onChange={(e) => setInstForm({ ...instForm, email: e.target.value })} className={inputCls} />
              <input type="password" placeholder="كلمة المرور (8+ أحرف للحساب الجديد)" value={instForm.password} onChange={(e) => setInstForm({ ...instForm, password: e.target.value })} className={inputCls} />
              <input type="text" placeholder="المسمى (مثال: خبير أمن سيبراني)" value={instForm.title_ar} onChange={(e) => setInstForm({ ...instForm, title_ar: e.target.value })} className={inputCls} />
              <input type="text" placeholder="التخصص" value={instForm.specialization} onChange={(e) => setInstForm({ ...instForm, specialization: e.target.value })} className={inputCls} />
              <input type="text" placeholder="رقم الهاتف" value={instForm.phone} onChange={(e) => setInstForm({ ...instForm, phone: e.target.value })} className={inputCls} />
            </div>
            <button type="submit" className="px-5 py-2 rounded-xl bg-[#0a192f] text-white text-sm font-bold">إضافة المحاضر</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">المحاضر</th>
                  <th className="px-4 py-3 text-start">البريد</th>
                  <th className="px-4 py-3 text-start">البث المباشر</th>
                  <th className="px-4 py-3 text-start">إتاحة مشاركة الشاشة</th>
                  <th className="px-4 py-3 text-start">المحتوى والدرجات</th>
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
                          i.is_active ? 'bg-blue-100 text-blue-800' : 'bg-rose-100 text-rose-800'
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
                flash('تم إلحاق المتدرب بالبرنامج التدريبي بنجاح');
                loadData();
              } else {
                const d = await res.json();
                flash(d.error || 'تعذر إلحاق المتدرب', true);
              }
            }}
            className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center gap-3"
          >
            <UserPlus className="w-5 h-5 text-blue-700 shrink-0" />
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
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-bold shrink-0">
              إلحاق بالبرنامج
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">رقم العضوية / القيد</th>
                  <th className="px-4 py-3 text-start">الاسم</th>
                  <th className="px-4 py-3 text-start">البريد الإلكتروني</th>
                  <th className="px-4 py-3 text-start">البرامج المسجلة</th>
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
                    <td className="px-4 py-3 font-mono-num text-blue-700 font-bold">{t.live_present_count || 0}</td>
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
                <option value="">كل البرامج التدريبية</option>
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
              className="px-4 py-2 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4 text-[#c89b3c]" />
              تصدير تقرير الحضور Excel (.xlsx)
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">المشارك</th>
                  <th className="px-4 py-3 text-start">البرنامج والمحاضرة</th>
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
            <h3 className="text-sm font-bold text-[#0a192f]">رفع مادة أو مرفق تدريبي</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select value={matForm.course_id} onChange={(e) => setMatForm({ ...matForm, course_id: e.target.value })} className={inputCls}>
                {(data?.courses || []).map((c: any) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
              </select>
              <select value={matForm.lecture_id} onChange={(e) => setMatForm({ ...matForm, lecture_id: e.target.value })} className={inputCls}>
                <option value="">عام لكل البرنامج</option>
                {(data?.lectures || []).filter((l: any) => !matForm.course_id || String(l.course_id) === matForm.course_id).map((l: any) => (
                  <option key={l.id} value={l.id}>{l.title_ar}</option>
                ))}
              </select>
              <input type="text" placeholder="عنوان المادة أو الملف" value={matForm.title_ar} onChange={(e) => setMatForm({ ...matForm, title_ar: e.target.value })} className={inputCls} />
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-bold cursor-pointer">
              <Upload className="w-4 h-4 text-[#c89b3c]" />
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
                    if (!saveRes.ok) throw new Error('تعذر ربط المادة بالبرنامج');
                    setMatForm((p) => ({ ...p, title_ar: '', lecture_id: '' }));
                    flash('تم رفع المادة التدريبية ونشرها للأعضاء');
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
                  <a href={m.file_url} target="_blank" rel="noreferrer" className="text-xs font-bold text-blue-700 hover:underline">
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
        /* Certificates Eligibility, Issuance & Revocation Tab */
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0a192f]">فحص أهلية وإصدار شهادات إتمام البرامج (شهادة واحدة لكل عضو)</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  لا تصدر الشهادة إلا بعد انتهاء البرنامج واستيفاء نسبة الحضور والاختبار وعدم وجود شهادة سارية سابقة.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={certCourseId} onChange={(e) => setCertCourseId(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl">
                  {(data?.courses || []).map((c: any) => (
                    <option key={c.id} value={c.id}>{c.title_ar}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => inspectProgramEligibility(certCourseId)}
                  className="px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-bold"
                >
                  {loadingEligibility ? 'جارٍ الفحص...' : 'فحص الأهلية'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!certCourseId) return;
                    const res = await apiFetch(`/api/academy/admin/programs/${certCourseId}/certificates/issue`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({})
                    });
                    const d = await res.json();
                    if (!res.ok) {
                      flash(d.error || 'تعذر إصدار الشهادات', true);
                      return;
                    }
                    flash(`تم إصدار ${d.count} شهادة للمستحقين (تخطي ${d.skipped?.length || 0})`);
                    inspectProgramEligibility(certCourseId);
                    loadData();
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold"
                >
                  إصدار للمستحقين الآن
                </button>
              </div>
            </div>

            {eligibilityData?.list && (
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 text-start">المتدرب / العضو</th>
                      <th className="px-3 py-2.5 text-start">الحضور</th>
                      <th className="px-3 py-2.5 text-start">انتهاء البرنامج</th>
                      <th className="px-3 py-2.5 text-start">الاختبار</th>
                      <th className="px-3 py-2.5 text-start">الأهلية</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {eligibilityData.list.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-slate-500">لا يوجد متدربون مسجلون في هذا البرنامج بعد.</td>
                      </tr>
                    ) : (
                      eligibilityData.list.map((row: any) => (
                        <tr key={row.trainee_id}>
                          <td className="px-3 py-2.5 font-bold text-slate-900">
                            {row.full_name}
                            <div className="font-mono-num text-[11px] font-normal text-slate-500">{row.member_number || row.trainee_number}</div>
                          </td>
                          <td className="px-3 py-2.5 font-mono-num">{row.actualAttendance}% / {row.minAttendance}%</td>
                          <td className="px-3 py-2.5">{row.programEnded ? 'منتهٍ ✓' : 'مستمر'}</td>
                          <td className="px-3 py-2.5">{row.examsOk ? 'مجتاز ✓' : 'غير مكتمل'}</td>
                          <td className="px-3 py-2.5">
                            {row.alreadyIssued ? (
                              <span className="text-blue-700 font-bold">صدرت ({row.existingCertificate?.certificate_number})</span>
                            ) : row.eligible ? (
                              <span className="text-emerald-700 font-bold inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> مستحق للإصدار</span>
                            ) : (
                              <span className="text-rose-700">{(row.reasons || []).join(' · ')}</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">كود الشهادة</th>
                  <th className="px-4 py-3 text-start">الحاصل على الشهادة</th>
                  <th className="px-4 py-3 text-start">البرنامج التدريبي</th>
                  <th className="px-4 py-3 text-start">تاريخ الإصدار</th>
                  <th className="px-4 py-3 text-start">الحالة وإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.certificates || []).map((c: any) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-mono-num text-xs">{c.certificate_number || c.verification_code || c.certificate_code}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{c.recipient_name}</td>
                    <td className="px-4 py-3 text-slate-700">{c.linked_course_title || c.training_title_snapshot || c.course_title}</td>
                    <td className="px-4 py-3 font-mono-num text-xs">{c.issue_date}</td>
                    <td className="px-4 py-3 text-xs">
                      {c.status === 'valid' ? (
                        <div className="flex items-center gap-3">
                          <span className="font-semibold text-emerald-700">سارية ومعتمدة</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRevokeModalCert(c);
                              setRevokeReason('');
                            }}
                            className="text-rose-600 font-bold hover:underline"
                          >
                            سحب / إلغاء
                          </button>
                        </div>
                      ) : (
                        <div className="text-rose-700 font-semibold">
                          ملغاة / مسحوبة {c.revocation_reason || c.status_reason ? `(${c.revocation_reason || c.status_reason})` : ''}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Multi-day Program Days Schedule Modal */}
      {daysModalCourse && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setDaysModalCourse(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-[#0a192f]">جدول الأيام التدريبية: {daysModalCourse.title_ar}</h3>
                <p className="text-xs text-slate-500">أضف أيام البرنامج أو المعسكر لربط المحاضرات المباشرة بها</p>
              </div>
              <button type="button" onClick={() => setDaysModalCourse(null)} className="text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch(`/api/academy/admin/programs/${daysModalCourse.id}/days`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...dayForm, day_number: Number(dayForm.day_number || 1) })
                });
                if (res.ok) {
                  await loadDaysForCourse(daysModalCourse);
                  loadData();
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
            >
              <input type="number" min={1} required placeholder="رقم اليوم" value={dayForm.day_number} onChange={(e) => setDayForm({ ...dayForm, day_number: e.target.value })} className={inputCls} />
              <input type="date" value={dayForm.day_date} onChange={(e) => setDayForm({ ...dayForm, day_date: e.target.value })} className={inputCls} />
              <input type="text" required placeholder="عنوان اليوم التدريبي" value={dayForm.title_ar} onChange={(e) => setDayForm({ ...dayForm, title_ar: e.target.value })} className={`${inputCls} sm:col-span-2`} />
              <input type="text" placeholder="وصف محاور اليوم (اختياري)" value={dayForm.description_ar} onChange={(e) => setDayForm({ ...dayForm, description_ar: e.target.value })} className={`${inputCls} sm:col-span-3`} />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#0a192f] text-white font-bold">
                إضافة اليوم
              </button>
            </form>

            <div className="divide-y divide-slate-100 text-xs">
              {courseDays.length === 0 ? (
                <p className="py-6 text-center text-slate-500">لم تُضف أيام محددة بعد.</p>
              ) : (
                courseDays.map((d) => (
                  <div key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">
                        اليوم {d.day_number}: {d.title_ar} {d.day_date ? `(${d.day_date})` : ''}
                      </p>
                      {d.description_ar && <p className="text-slate-500">{d.description_ar}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/academy/admin/days/${d.id}`, { method: 'DELETE' });
                        loadDaysForCourse(daysModalCourse);
                      }}
                      className="text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Revoke Certificate Modal */}
      {revokeModalCert && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setRevokeModalCert(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
              <ShieldAlert className="w-5 h-5" />
              <span>سحب وإلغاء الشهادة المعتمدة</span>
            </div>
            <p className="text-xs text-slate-600">
              الشهادة: <strong className="font-mono-num">{revokeModalCert.certificate_number}</strong> · باسم <strong>{revokeModalCert.recipient_name}</strong>
            </p>
            <textarea
              rows={3}
              required
              placeholder="اكتب سبب السحب أو الإلغاء (سيظهر عند التحقق عبر رمز QR)..."
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              className={inputCls}
            />
            <div className="flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setRevokeModalCert(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700">
                إلغاء
              </button>
              <button
                type="button"
                disabled={!revokeReason.trim()}
                onClick={async () => {
                  const res = await apiFetch(`/api/academy/admin/certificates/${revokeModalCert.id}/revoke`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ reason: revokeReason.trim() })
                  });
                  if (res.ok) {
                    setRevokeModalCert(null);
                    flash('تم سحب الشهادة وتحديث حالة التحقق العام');
                    loadData();
                  } else {
                    const d = await res.json();
                    flash(d.error || 'تعذر سحب الشهادة', true);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold disabled:opacity-40"
              >
                تأكيد السحب والإلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
