import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Award,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Database,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Film,
  GraduationCap,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Megaphone,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';
import {
  type LmsCourse,
  type LmsFormField,
  deliveryModeLabel,
  levelLabel,
  portalStatusLabel,
  regStatusLabel
} from '../../lib/lmsTypes';
import { CourseCoverVisual } from './StudentCoursesPage';

type SectionId =
  | 'overview'
  | 'courses'
  | 'covers'
  | 'applications'
  | 'enrollments'
  | 'trainees'
  | 'instructors'
  | 'curriculum'
  | 'files'
  | 'exams'
  | 'assignments'
  | 'attendance'
  | 'grading'
  | 'certificates'
  | 'announcements'
  | 'reports'
  | 'settings';

const EMPTY_COURSE: Record<string, any> = {
  title_ar: '',
  title_en: '',
  track: 'التوعية الرقمية',
  level: 'beginner',
  trainer_name: '',
  instructor_id: '',
  organizer_ar: 'مبادرة جيل رقمي آمن',
  summary_ar: '',
  summary_en: '',
  description_ar: '',
  description_en: '',
  objectives_ar: '',
  syllabus_ar: '',
  target_audience_ar: '',
  prerequisites_ar: '',
  qualifications_ar: '',
  required_docs_ar: '',
  pass_requirements_ar: '',
  cover_image: '',
  start_date: '',
  end_date: '',
  duration_text: '',
  hours: 0,
  sessions_count: 0,
  delivery_mode: 'online',
  location: '',
  meeting_url: '',
  registration_deadline: '',
  seats_total: 0,
  registration_status: 'open',
  is_published: true,
  allow_public_registration: true,
  min_attendance_percent: 75,
  pass_score_percent: 60
};

async function downloadAuthedFile(url: string, filename: string) {
  const res = await apiFetch(url);
  if (!res.ok) throw new Error('تعذر تحميل الملف');
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objUrl);
}

export const AdminLmsDashboard: React.FC = () => {
  const { user, logout, navigate, settings } = useApp();
  const [section, setSection] = useState<SectionId>('overview');
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [uploading, setUploading] = useState(false);

  // Core data
  const [overview, setOverview] = useState<{ stats: any; perCourse: any[] } | null>(null);
  const [courses, setCourses] = useState<LmsCourse[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [applications, setApplications] = useState<any[]>([]);
  const [appFilterCourse, setAppFilterCourse] = useState('0');
  const [appFilterStatus, setAppFilterStatus] = useState('all');
  const [appSearch, setAppSearch] = useState('');
  const [inspectApp, setInspectApp] = useState<{ app: any; logs: any[] } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [decisionNotes, setDecisionNotes] = useState('');

  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [manualEnroll, setManualEnroll] = useState({ course_id: '', trainee_id: '' });
  const [trainees, setTrainees] = useState<any[]>([]);
  const [traineeSearch, setTraineeSearch] = useState('');
  const [instructors, setInstructors] = useState<any[]>([]);
  const [instForm, setInstForm] = useState({
    full_name: '',
    email: '',
    password: '',
    phone: '',
    title_ar: 'مدرب معتمد',
    specialization: '',
    qualifications: '',
    experience_summary: '',
    avatar_url: '',
    course_id: ''
  });

  // Course create/edit modal & Form builder modal
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
  const [courseForm, setCourseForm] = useState<Record<string, any>>(EMPTY_COURSE);

  const [formBuilderCourse, setFormBuilderCourse] = useState<LmsCourse | null>(null);
  const [formFields, setFormFields] = useState<LmsFormField[]>([]);
  const [newField, setNewField] = useState({
    label_ar: '',
    field_type: 'text',
    placeholder_ar: '',
    options_text: '',
    is_required: false,
    max_file_mb: 5
  });

  // Course-scoped management (curriculum, files, exams, assignments, attendance, grading)
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0);
  const [courseFull, setCourseFull] = useState<any>(null);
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
  const [fileForm, setFileForm] = useState({ lesson_id: '', title_ar: '', allow_download: true });
  const [examForm, setExamForm] = useState({
    title_ar: '',
    description_ar: '',
    scheduled_at: '',
    due_at: '',
    duration_minutes: '30',
    pass_score: '60',
    max_attempts: '1',
    shuffle_questions: true,
    show_results_immediately: true
  });
  const [qExamId, setQExamId] = useState<number>(0);
  const [qForm, setQForm] = useState({ question_type: 'mcq', question_text: '', options_text: '', correct_answer: '', points: '1' });
  const [assignForm, setAssignForm] = useState({
    title_ar: '',
    description_ar: '',
    instructions_ar: '',
    attachment_url: '',
    attachment_name: '',
    due_at: '',
    max_score: '100',
    allow_resubmit: true
  });
  const [sessionForm, setSessionForm] = useState({
    title_ar: '',
    session_date: new Date().toISOString().slice(0, 10),
    session_mode: 'online'
  });
  const [sessionModal, setSessionModal] = useState<{ session: any; records: any[] } | null>(null);
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { score: string; feedback: string }>>({});

  // Certificates, announcements, settings
  const [certs, setCerts] = useState<any[]>([]);
  const [certForm, setCertForm] = useState({ course_id: '', trainee_id: '', grade_ar: 'ممتاز', override_duplicate: false, override_reason: '' });
  const [revokeTarget, setRevokeTarget] = useState<any>(null);
  const [revokeReason, setRevokeReason] = useState('');

  const [annForm, setAnnForm] = useState({ course_id: '', title_ar: '', body_ar: '', priority: 'normal', is_pinned: false });
  const [resetEmail, setResetEmail] = useState('');
  const [issuedReset, setIssuedReset] = useState<{ token: string; expires_at: string } | null>(null);
  const [backups, setBackups] = useState<Array<{ name: string; size: number; created_at: string }>>([]);

  const flash = (msg: string, isErr = false) => {
    if (isErr) {
      setErrMsg(msg);
      setNotice('');
    } else {
      setNotice(msg);
      setErrMsg('');
    }
  };

  const uploadLmsFile = async (kind: 'covers' | 'docs' | 'videos' | 'avatars', file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch(`/api/lms/admin/upload/${kind}`, { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر رفع الملف');
      return data as { url: string; file_name: string; mime: string; size: number };
    } finally {
      setUploading(false);
    }
  };

  const loadCourses = useCallback(async () => {
    const res = await apiFetch(`/api/lms/admin/courses?archived=${showArchived ? '1' : '0'}`);
    if (res.ok) {
      const d = await res.json();
      const list = d.items || [];
      setCourses(list);
      if (list.length > 0 && !selectedCourseId) setSelectedCourseId(list[0].id);
    }
  }, [showArchived, selectedCourseId]);

  const loadOverview = useCallback(async () => {
    const res = await apiFetch('/api/lms/admin/overview');
    if (res.ok) setOverview(await res.json());
  }, []);

  const loadApplications = useCallback(async () => {
    const qs = new URLSearchParams({
      ...(appFilterCourse !== '0' ? { course_id: appFilterCourse } : {}),
      ...(appFilterStatus !== 'all' ? { status: appFilterStatus } : {}),
      ...(appSearch.trim() ? { q: appSearch.trim() } : {})
    });
    const res = await apiFetch(`/api/lms/admin/applications?${qs.toString()}`);
    if (res.ok) setApplications((await res.json()).items || []);
  }, [appFilterCourse, appFilterStatus, appSearch]);

  const loadTrainees = useCallback(async () => {
    const qs = traineeSearch.trim() ? `?q=${encodeURIComponent(traineeSearch.trim())}` : '';
    const res = await apiFetch(`/api/lms/admin/trainees${qs}`);
    if (res.ok) setTrainees((await res.json()).items || []);
  }, [traineeSearch]);

  const loadEnrollments = useCallback(async () => {
    const res = await apiFetch('/api/lms/admin/enrollments');
    if (res.ok) setEnrollments((await res.json()).items || []);
  }, []);

  const loadInstructors = useCallback(async () => {
    const res = await apiFetch('/api/lms/admin/instructors');
    if (res.ok) setInstructors((await res.json()).items || []);
  }, []);

  const loadCerts = useCallback(async () => {
    const res = await apiFetch('/api/lms/admin/certificates');
    if (res.ok) setCerts((await res.json()).items || []);
  }, []);

  const loadBackups = useCallback(async () => {
    const res = await apiFetch('/api/lms/admin/backups');
    if (res.ok) setBackups((await res.json()).items || []);
  }, []);

  const loadCourseFull = useCallback(async (cid: number) => {
    if (!cid) {
      setCourseFull(null);
      return;
    }
    const res = await apiFetch(`/api/lms/manage/courses/${cid}/full`);
    if (res.ok) setCourseFull(await res.json());
  }, []);

  useEffect(() => {
    if (!user?.adminRole) return;
    loadOverview();
    loadCourses();
    loadInstructors();
  }, [user, loadOverview, loadCourses, loadInstructors]);

  useEffect(() => {
    if (!user?.adminRole) return;
    if (section === 'applications') loadApplications();
    if (section === 'trainees' || section === 'enrollments' || section === 'certificates') loadTrainees();
    if (section === 'enrollments') loadEnrollments();
    if (section === 'certificates') loadCerts();
    if (section === 'settings') loadBackups();
    if (['curriculum', 'files', 'exams', 'assignments', 'attendance', 'grading'].includes(section) && selectedCourseId) {
      loadCourseFull(selectedCourseId);
    }
  }, [section, user, selectedCourseId, loadApplications, loadTrainees, loadEnrollments, loadCerts, loadBackups, loadCourseFull]);

  if (!user || !user.adminRole) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <Shield className="w-10 h-10 text-[#0a192f] mx-auto" />
          <h1 className="text-xl font-display font-bold text-slate-950">لوحة إدارة التدريب (LMS)</h1>
          <p className="text-sm text-slate-600">
            هذه الصفحة مخصصة لإدارة مبادرة جيل رقمي آمن ومسؤولي التدريب فقط. يرجى تسجيل الدخول بحساب إداري.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button type="button" onClick={() => navigate('/admin')} className="px-5 py-2.5 rounded-xl bg-[#0a192f] text-white text-sm font-semibold">
              تسجيل دخول الإدارة
            </button>
            <button type="button" onClick={() => navigate('/student-portal')} className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium">
              بوابة المتدرب
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navGroups: Array<{ title: string; items: Array<{ id: SectionId; label: string; icon: React.ComponentType<{ className?: string }> }> }> = [
    {
      title: 'المتابعة',
      items: [
        { id: 'overview', label: 'الإحصائيات', icon: LayoutDashboard },
        { id: 'reports', label: 'التقارير والتصدير', icon: BarChart3 }
      ]
    },
    {
      title: 'البرامج والقبول',
      items: [
        { id: 'courses', label: 'إدارة الدورات', icon: BookOpen },
        { id: 'covers', label: 'صور الدورات', icon: ImageIcon },
        { id: 'applications', label: 'طلبات الالتحاق', icon: Inbox },
        { id: 'enrollments', label: 'إدارة التسجيلات', icon: UserCheck }
      ]
    },
    {
      title: 'الأفراد',
      items: [
        { id: 'trainees', label: 'إدارة المتدربين', icon: Users },
        { id: 'instructors', label: 'إدارة المدربين', icon: GraduationCap }
      ]
    },
    {
      title: 'المحتوى والتقييم',
      items: [
        { id: 'curriculum', label: 'الوحدات والدروس', icon: ListChecks },
        { id: 'files', label: 'الفيديوهات والملفات', icon: Film },
        { id: 'exams', label: 'الاختبارات', icon: ClipboardCheck },
        { id: 'assignments', label: 'الواجبات والمشروعات', icon: FileCheck2 },
        { id: 'attendance', label: 'الحضور والغياب', icon: QrCode },
        { id: 'grading', label: 'النتائج والتقييمات', icon: FileText }
      ]
    },
    {
      title: 'الشهادات والنظام',
      items: [
        { id: 'certificates', label: 'الشهادات', icon: Award },
        { id: 'announcements', label: 'الإشعارات والإعلانات', icon: Megaphone },
        { id: 'settings', label: 'إعدادات والنسخ الاحتياطي', icon: Settings }
      ]
    }
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const inputCls = 'w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-600';
  const logoUrl = settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
  const flatLessons: Array<{ id: number; title_ar: string; module_title: string; attachments: any[]; video_url?: string }> = (courseFull?.modules || []).flatMap(
    (m: any) => (m.lessons || []).map((l: any) => ({ ...l, module_title: m.title_ar }))
  );

  const openCreateCourse = () => {
    setEditingCourseId(null);
    setCourseForm(EMPTY_COURSE);
    setCourseModalOpen(true);
  };

  const openEditCourse = (c: LmsCourse) => {
    setEditingCourseId(c.id);
    setCourseForm({
      ...EMPTY_COURSE,
      ...c,
      instructor_id: c.instructor_id || '',
      is_published: Boolean(c.is_published ?? 1),
      allow_public_registration: Boolean(c.allow_public_registration ?? 1)
    });
    setCourseModalOpen(true);
  };

  const saveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingCourseId ? `/api/lms/admin/courses/${editingCourseId}` : '/api/lms/admin/courses';
    const method = editingCourseId ? 'PATCH' : 'POST';
    const res = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(courseForm)
    });
    const d = await res.json();
    if (!res.ok) return flash(d.error || 'تعذر حفظ الدورة', true);
    setCourseModalOpen(false);
    flash(editingCourseId ? 'تم تحديث بيانات الدورة بنجاح' : 'تم إنشاء الدورة التدريبية بنجاح');
    await loadCourses();
    loadOverview();
  };

  const openFormBuilder = async (c: LmsCourse) => {
    setFormBuilderCourse(c);
    const res = await apiFetch(`/api/lms/admin/courses/${c.id}/form-fields`);
    if (res.ok) setFormFields((await res.json()).items || []);
  };

  const openInspectApp = async (app: any) => {
    setDecisionReason(app.rejection_reason || '');
    setDecisionNotes(app.admin_notes || '');
    const res = await apiFetch(`/api/lms/admin/applications/${app.id}/logs`);
    const logs = res.ok ? (await res.json()).items || [] : [];
    setInspectApp({ app, logs });
  };

  const submitAppDecision = async (status: string) => {
    if (!inspectApp) return;
    const res = await apiFetch(`/api/lms/admin/applications/${inspectApp.app.id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, rejection_reason: decisionReason, admin_notes: decisionNotes })
    });
    const d = await res.json();
    if (!res.ok) return flash(d.error || 'تعذر تنفيذ القرار', true);
    flash(status === 'accepted' ? 'تم قبول المتقدم وإضافته تلقائياً إلى بوابة المتدرب' : 'تم تحديث حالة الطلب بنجاح');
    setInspectApp(null);
    loadApplications();
    loadOverview();
  };

  const openSessionModal = async (sessionId: number) => {
    const res = await apiFetch(`/api/lms/manage/attendance-sessions/${sessionId}/records`);
    if (res.ok) setSessionModal(await res.json());
  };

  const coursePickerBar = (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        <BookOpen className="w-4 h-4 text-blue-700" />
        <span>الدورة المحددة:</span>
      </div>
      {courses.length === 0 ? (
        <button type="button" onClick={openCreateCourse} className="text-xs font-semibold text-blue-700 hover:underline">
          + أنشئ دورة تدريبية أولاً
        </button>
      ) : (
        <select
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(Number(e.target.value))}
          className="px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 font-medium min-w-[260px]"
        >
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.title_ar}</option>
          ))}
        </select>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900" dir="rtl">
      {/* Sidebar */}
      <aside className="w-64 bg-[#0a192f] text-slate-100 hidden lg:flex flex-col shrink-0 print:hidden">
        <div className="p-4 border-b border-slate-800 flex items-center gap-3">
          <img src={logoUrl} alt="مبادرة جيل رقمي آمن" className="w-9 h-9 rounded-lg object-cover bg-white" />
          <div className="min-w-0">
            <p className="text-sm font-display font-bold truncate">إدارة التدريب LMS</p>
            <p className="text-[11px] text-sky-300 truncate">مبادرة جيل رقمي آمن</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-4">
          {navGroups.map((grp) => (
            <div key={grp.title} className="space-y-1">
              <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{grp.title}</p>
              {grp.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] transition-colors ${
                      active ? 'bg-blue-700 text-white font-semibold' : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1.5 text-xs">
          <button type="button" onClick={() => navigate('/admin')} className="w-full py-2 px-3 rounded-lg border border-slate-700 text-sky-300 hover:bg-slate-800 flex items-center justify-between">
            <span>لوحة الإدارة الرئيسية</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => navigate('/training')} className="w-full py-2 px-3 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-between">
            <span>دليل الدورات العام</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => navigate('/student-portal')} className="w-full py-2 px-3 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-between">
            <span>بوابة المتدرب</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={logout} className="w-full py-2 px-3 rounded-lg text-rose-300 hover:bg-rose-950/50 inline-flex items-center gap-2">
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-lg font-display font-bold text-slate-950">
              {allNavItems.find((i) => i.id === section)?.label}
            </h1>
            <p className="text-xs text-slate-500">{user.name} · {user.email}</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={openCreateCourse} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold">
              <Plus className="w-4 h-4" />دورة تدريبية جديدة
            </button>
          </div>
        </header>

        {/* Mobile Nav */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-3 py-2 flex gap-1.5 overflow-x-auto print:hidden">
          {allNavItems.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => setSection(i.id)}
              className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap ${section === i.id ? 'bg-[#0a192f] text-white font-semibold' : 'bg-slate-100 text-slate-700'}`}
            >
              {i.label}
            </button>
          ))}
        </div>

        <main className="p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
          {notice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm flex items-center justify-between print:hidden">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice('')}><X className="w-4 h-4" /></button>
            </div>
          )}
          {errMsg && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-sm flex items-center justify-between print:hidden">
              <span>{errMsg}</span>
              <button type="button" onClick={() => setErrMsg('')}><X className="w-4 h-4" /></button>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'البرامج النشطة', value: overview?.stats?.totalCourses ?? 0, sub: `${overview?.stats?.openCourses ?? 0} مفتوحة للتقديم` },
                  { label: 'إجمالي الطلبات', value: overview?.stats?.appCounts?.total ?? 0, sub: `${(overview?.stats?.appCounts?.new ?? 0) + (overview?.stats?.appCounts?.pending ?? 0)} قيد المراجعة` },
                  { label: 'المتدربون المسجلون', value: overview?.stats?.totalTrainees ?? 0, sub: `${overview?.stats?.totalEnrollments ?? 0} التحاق فعال` },
                  { label: 'نسبة الإكمال', value: `${overview?.stats?.completionRate ?? 0}%`, sub: `${overview?.stats?.certificatesCount ?? 0} شهادة صادرة` },
                  { label: 'المدربون المعتمدون', value: overview?.stats?.totalInstructors ?? 0, sub: 'هيئة التدريب' },
                  { label: 'متوسط الحضور', value: `${overview?.stats?.avgAttendance ?? 0}%`, sub: 'عبر جميع الجلسات' },
                  { label: 'نسبة نجاح الاختبارات', value: `${overview?.stats?.passRate ?? 0}%`, sub: `متوسط الدرجات ${overview?.stats?.avgScore ?? 0}%` },
                  { label: 'الطلبات المقبولة', value: overview?.stats?.appCounts?.accepted ?? 0, sub: `انتظار: ${overview?.stats?.appCounts?.waitlist ?? 0}` }
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-slate-200 rounded-2xl p-5">
                    <p className="text-xs text-slate-500">{k.label}</p>
                    <p className="text-2xl font-display font-bold text-[#0a192f] font-mono-num mt-1">{k.value}</p>
                    <p className="text-[11px] text-slate-500 mt-1">{k.sub}</p>
                  </div>
                ))}
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h2 className="text-base font-display font-bold text-slate-950">أداء الدورات التدريبية</h2>
                {(overview?.perCourse || []).length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">لا توجد دورات مسجلة بعد. ابدأ بإنشاء أول دورة تدريبية من الزر العلوي.</p>
                ) : (
                  <div className="space-y-4">
                    {overview!.perCourse.map((c: any) => (
                      <div key={c.id} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="font-semibold text-slate-900">{c.title_ar}</span>
                          <span className="text-xs text-slate-500 font-mono-num">
                            طلبات: {c.applications_count} · مسجلون: {c.enrolled_count} · متوسط الإنجاز: {c.avg_progress}% · شهادات: {c.certs_count}
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-700 rounded-full transition-all" style={{ width: `${Math.min(100, Number(c.avg_progress || 0))}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. COURSES */}
          {section === 'courses' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
                  <span>عرض الدورات المؤرشفة أيضاً</span>
                </label>
                <span className="text-xs text-slate-500 font-mono-num">العدد: {courses.length}</span>
              </div>

              {courses.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
                  <BookOpen className="w-9 h-9 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800">لا توجد دورات تدريبية مسجلة</p>
                  <button type="button" onClick={openCreateCourse} className="px-5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold">
                    إنشاء أول دورة
                  </button>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                      <tr>
                        <th className="px-4 py-3 text-start">الدورة</th>
                        <th className="px-4 py-3 text-start">النظام / المستوى</th>
                        <th className="px-4 py-3 text-start">التواريخ</th>
                        <th className="px-4 py-3 text-start">الحالة</th>
                        <th className="px-4 py-3 text-start">الطلبات / المسجلون</th>
                        <th className="px-4 py-3 text-start">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {courses.map((c) => (
                        <tr key={c.id} className={c.is_archived ? 'bg-slate-50/70 opacity-75' : ''}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3 min-w-[220px]">
                              <div className="w-14 h-10 rounded-lg overflow-hidden bg-[#0a192f] shrink-0">
                                <CourseCoverVisual src={c.cover_image} title={c.title_ar} className="w-full h-full object-cover" />
                              </div>
                              <div>
                                <p className="font-bold text-slate-950">{c.title_ar}</p>
                                <p className="text-xs text-slate-500">{c.track} · {c.trainer_name || 'بدون مدرب'}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {deliveryModeLabel(c.delivery_mode, 'ar')} · {levelLabel(c.level, 'ar')}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 font-mono-num">
                            {c.start_date || '—'} {c.end_date ? `→ ${c.end_date}` : ''}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            {c.is_archived ? 'مؤرشفة' : `${regStatusLabel(c.registration_status, 'ar')}${c.is_published ? '' : ' (مخفية)'}`}
                          </td>
                          <td className="px-4 py-3 text-xs font-mono-num">
                            {c.applications_count || 0} / {c.enrolled_count || 0}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <button type="button" onClick={() => openEditCourse(c)} className="text-blue-700 hover:underline inline-flex items-center gap-1"><Edit3 className="w-3.5 h-3.5" />تعديل</button>
                              <button type="button" onClick={() => openFormBuilder(c)} className="text-slate-700 hover:underline inline-flex items-center gap-1"><SlidersHorizontal className="w-3.5 h-3.5" />الاستمارة ({c.form_fields_count || 0})</button>
                              <button type="button" onClick={() => { setSelectedCourseId(c.id); setSection('curriculum'); }} className="text-slate-700 hover:underline">المنهج</button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/lms/admin/courses/${c.id}/archive`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ archived: !c.is_archived })
                                  });
                                  flash(c.is_archived ? 'تمت استعادة الدورة' : 'تمت أرشفة الدورة');
                                  loadCourses();
                                }}
                                className="text-amber-700 hover:underline inline-flex items-center gap-1"
                              >
                                {c.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                                {c.is_archived ? 'استعادة' : 'أرشفة'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 3. COVERS */}
          {section === 'covers' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {courses.map((c) => (
                <div key={c.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="h-44 bg-[#0a192f]">
                    <CourseCoverVisual src={c.cover_image} title={c.title_ar} className="w-full h-full object-cover" />
                  </div>
                  <div className="p-4 space-y-3">
                    <p className="font-bold text-sm text-slate-950 truncate">{c.title_ar}</p>
                    <div className="flex items-center gap-2">
                      <label className="flex-1 text-center py-2 px-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer">
                        {uploading ? 'جارٍ الرفع...' : c.cover_image ? 'استبدال الصورة' : 'رفع صورة غلاف'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              const up = await uploadLmsFile('covers', file);
                              await apiFetch(`/api/lms/admin/courses/${c.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ cover_image: up.url })
                              });
                              flash('تم تحديث صورة غلاف الدورة');
                              loadCourses();
                            } catch (err: any) {
                              flash(err.message, true);
                            }
                          }}
                        />
                      </label>
                      {c.cover_image && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/lms/admin/courses/${c.id}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ cover_image: '' })
                            });
                            flash('تمت إزالة صورة الغلاف');
                            loadCourses();
                          }}
                          className="py-2 px-3 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {courses.length === 0 && <p className="text-sm text-slate-500 col-span-full text-center py-10">لا توجد دورات حالياً.</p>}
            </div>
          )}

          {/* 4. APPLICATIONS */}
          {section === 'applications' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
                <input
                  type="search"
                  placeholder="بحث بالاسم، البريد، الهاتف، رقم الطلب..."
                  value={appSearch}
                  onChange={(e) => setAppSearch(e.target.value)}
                  className={inputCls}
                />
                <select value={appFilterCourse} onChange={(e) => setAppFilterCourse(e.target.value)} className={inputCls}>
                  <option value="0">كل الدورات</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
                </select>
                <select value={appFilterStatus} onChange={(e) => setAppFilterStatus(e.target.value)} className={inputCls}>
                  <option value="all">كل الحالات</option>
                  <option value="new">طلب جديد</option>
                  <option value="pending">قيد المراجعة</option>
                  <option value="accepted">مقبول</option>
                  <option value="waitlist">قائمة انتظار</option>
                  <option value="rejected">مرفوض</option>
                </select>
                <button
                  type="button"
                  onClick={() => downloadAuthedFile(`/api/lms/admin/export/applications.xlsx?course_id=${appFilterCourse}`, 'lms-applications.xlsx').catch((e) => flash(e.message, true))}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  <FileSpreadsheet className="w-4 h-4" />تصدير Excel
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start">رقم الطلب</th>
                      <th className="px-4 py-3 text-start">المتقدم</th>
                      <th className="px-4 py-3 text-start">الدورة</th>
                      <th className="px-4 py-3 text-start">الحالة</th>
                      <th className="px-4 py-3 text-start">التاريخ</th>
                      <th className="px-4 py-3 text-start">مراجعة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {applications.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-3 font-mono-num text-xs">{a.application_number || a.id}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-950">{a.full_name}</p>
                          <p className="text-xs text-slate-500">{a.email} · {a.phone}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">{a.course_title}</td>
                        <td className="px-4 py-3 text-xs font-semibold">{portalStatusLabel(a.status, 'ar')}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 font-mono-num">{String(a.created_at || '').slice(0, 10)}</td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => openInspectApp(a)} className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5" />عرض واتخاذ قرار
                          </button>
                        </td>
                      </tr>
                    ))}
                    {applications.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">لا توجد طلبات التحاق مطابقة.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. ENROLLMENTS */}
          {section === 'enrollments' && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch('/api/lms/admin/enrollments', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(manualEnroll)
                  });
                  const d = await res.json();
                  if (!res.ok) return flash(d.error || 'تعذر التسجيل', true);
                  flash('تم إلحاق المتدرب بالدورة بنجاح');
                  loadEnrollments();
                }}
                className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3"
              >
                <select required value={manualEnroll.course_id} onChange={(e) => setManualEnroll({ ...manualEnroll, course_id: e.target.value })} className={inputCls}>
                  <option value="">اختر الدورة التدريبية...</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
                </select>
                <select required value={manualEnroll.trainee_id} onChange={(e) => setManualEnroll({ ...manualEnroll, trainee_id: e.target.value })} className={inputCls}>
                  <option value="">اختر المتدرب...</option>
                  {trainees.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.trainee_number})</option>)}
                </select>
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">إلحاق يدوي بالدورة</button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start">رقم المتدرب</th>
                      <th className="px-4 py-3 text-start">الاسم</th>
                      <th className="px-4 py-3 text-start">الدورة</th>
                      <th className="px-4 py-3 text-start">الإنجاز</th>
                      <th className="px-4 py-3 text-start">الحضور</th>
                      <th className="px-4 py-3 text-start">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {enrollments.map((e) => (
                      <tr key={e.id}>
                        <td className="px-4 py-3 font-mono-num text-xs">{e.trainee_number}</td>
                        <td className="px-4 py-3 font-semibold">{e.full_name}</td>
                        <td className="px-4 py-3 text-xs">{e.course_title}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{Math.round(e.progress_percent || 0)}%</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{Math.round(e.attendance_percent || 0)}%</td>
                        <td className="px-4 py-3 text-xs font-semibold">{portalStatusLabel(e.status, 'ar')}</td>
                      </tr>
                    ))}
                    {enrollments.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">لا توجد تسجيلات فعّالة بعد.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. TRAINEES */}
          {section === 'trainees' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="search"
                  placeholder="بحث باسم المتدرب، البريد، رقم المتدرب، رقم العضوية..."
                  value={traineeSearch}
                  onChange={(e) => setTraineeSearch(e.target.value)}
                  className="flex-1 min-w-[240px] max-w-md px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                />
                <button
                  type="button"
                  onClick={() => downloadAuthedFile('/api/lms/admin/export/trainees.xlsx', 'lms-trainees.xlsx').catch((e) => flash(e.message, true))}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold"
                >
                  <FileSpreadsheet className="w-4 h-4" />تصدير Excel
                </button>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start">رقم المتدرب</th>
                      <th className="px-4 py-3 text-start">الاسم</th>
                      <th className="px-4 py-3 text-start">التواصل</th>
                      <th className="px-4 py-3 text-start">العضوية</th>
                      <th className="px-4 py-3 text-start">الدورات</th>
                      <th className="px-4 py-3 text-start">الإنجاز</th>
                      <th className="px-4 py-3 text-start">الشهادات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trainees.map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-3 font-mono-num text-xs">{t.trainee_number}</td>
                        <td className="px-4 py-3 font-semibold">{t.full_name}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{t.email}{t.phone ? ` · ${t.phone}` : ''}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{t.member_number || '—'}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{t.courses_count || 0}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{t.avg_progress || 0}%</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{t.certs_count || 0}</td>
                      </tr>
                    ))}
                    {trainees.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">لا يوجد متدربون مسجلون بعد.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. INSTRUCTORS */}
          {section === 'instructors' && (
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
                  if (!res.ok) return flash(d.error || 'تعذر إضافة المدرب', true);
                  setInstForm({ full_name: '', email: '', password: '', phone: '', title_ar: 'مدرب معتمد', specialization: '', qualifications: '', experience_summary: '', avatar_url: '', course_id: '' });
                  flash('تم إنشاء حساب المدرب بنجاح');
                  loadInstructors();
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-sm font-bold text-slate-950">إضافة مدرب جديد</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input type="text" required placeholder="الاسم الكامل" value={instForm.full_name} onChange={(e) => setInstForm({ ...instForm, full_name: e.target.value })} className={inputCls} />
                  <input type="email" required placeholder="البريد الإلكتروني" value={instForm.email} onChange={(e) => setInstForm({ ...instForm, email: e.target.value })} className={inputCls} />
                  <input type="password" placeholder="كلمة المرور (8 أحرف للحساب الجديد)" value={instForm.password} onChange={(e) => setInstForm({ ...instForm, password: e.target.value })} className={inputCls} />
                  <input type="text" placeholder="المسمى (مثال: خبير أمن سيبراني)" value={instForm.title_ar} onChange={(e) => setInstForm({ ...instForm, title_ar: e.target.value })} className={inputCls} />
                  <input type="text" placeholder="التخصص" value={instForm.specialization} onChange={(e) => setInstForm({ ...instForm, specialization: e.target.value })} className={inputCls} />
                  <select value={instForm.course_id} onChange={(e) => setInstForm({ ...instForm, course_id: e.target.value })} className={inputCls}>
                    <option value="">إسناد لدورة (اختياري)...</option>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
                  </select>
                </div>
                <textarea rows={2} placeholder="المؤهلات والخبرة..." value={instForm.experience_summary} onChange={(e) => setInstForm({ ...instForm, experience_summary: e.target.value })} className={inputCls} />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="text-xs font-semibold text-blue-700 cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{instForm.avatar_url ? 'تم رفع الصورة ✓' : 'رفع صورة شخصية للمدرب'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const up = await uploadLmsFile('avatars', f);
                          setInstForm((p) => ({ ...p, avatar_url: up.url }));
                        } catch (err: any) {
                          flash(err.message, true);
                        }
                      }}
                    />
                  </label>
                  <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">حفظ المدرب</button>
                </div>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {instructors.map((i) => (
                  <div key={i.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      {i.avatar_url ? (
                        <img src={i.avatar_url} alt={i.full_name} className="w-12 h-12 rounded-xl object-cover border border-slate-200" />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#0a192f] text-sky-300 flex items-center justify-center font-bold">{String(i.full_name || 'م').slice(0, 1)}</div>
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-slate-950 truncate">{i.full_name}</p>
                        <p className="text-xs text-slate-500 truncate">{i.title_ar} · {i.courses_count || 0} دورات</p>
                      </div>
                    </div>
                    <select
                      defaultValue=""
                      onChange={async (e) => {
                        const cid = Number(e.target.value);
                        if (!cid) return;
                        await apiFetch(`/api/lms/admin/instructors/${i.id}/assign`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ course_id: cid })
                        });
                        flash('تم إسناد الدورة للمدرب');
                        e.target.value = '';
                        loadInstructors();
                        loadCourses();
                      }}
                      className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="">+ إسناد دورة للمدرب...</option>
                      {courses.map((c) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. CURRICULUM */}
          {section === 'curriculum' && (
            <div className="space-y-5">
              {coursePickerBar}
              {selectedCourseId > 0 && courseFull && (
                <>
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
                        flash('تمت إضافة الوحدة');
                        loadCourseFull(selectedCourseId);
                      }
                    }}
                    className="bg-white border border-slate-200 rounded-2xl p-4 flex gap-3"
                  >
                    <input type="text" required placeholder="عنوان وحدة تدريبية جديدة..." value={modTitle} onChange={(e) => setModTitle(e.target.value)} className={inputCls} />
                    <button type="submit" className="px-5 py-2 rounded-xl bg-[#0a192f] text-white text-sm font-semibold shrink-0">إضافة وحدة</button>
                  </form>

                  {(courseFull.modules || []).length > 0 && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const res = await apiFetch(`/api/lms/manage/courses/${selectedCourseId}/lessons`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ ...lessonForm, module_id: Number(lessonForm.module_id || courseFull.modules[0].id) })
                        });
                        const d = await res.json();
                        if (!res.ok) return flash(d.error || 'تعذر حفظ الدرس', true);
                        setLessonForm({ module_id: '', title_ar: '', lesson_type: 'video', duration_minutes: '30', scheduled_at: '', video_url: '', meeting_url: '', content_ar: '', is_free_preview: false });
                        flash('تمت إضافة الدرس بنجاح');
                        loadCourseFull(selectedCourseId);
                      }}
                      className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                    >
                      <h2 className="text-sm font-bold text-slate-950">إضافة درس</h2>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <select value={lessonForm.module_id || courseFull.modules[0]?.id || ''} onChange={(e) => setLessonForm({ ...lessonForm, module_id: e.target.value })} className={inputCls}>
                          {courseFull.modules.map((m: any) => <option key={m.id} value={m.id}>{m.title_ar}</option>)}
                        </select>
                        <input type="text" required placeholder="عنوان الدرس" value={lessonForm.title_ar} onChange={(e) => setLessonForm({ ...lessonForm, title_ar: e.target.value })} className={inputCls} />
                        <select value={lessonForm.lesson_type} onChange={(e) => setLessonForm({ ...lessonForm, lesson_type: e.target.value })} className={inputCls}>
                          <option value="video">فيديو</option>
                          <option value="live">محاضرة مباشرة</option>
                          <option value="reading">درس قرائي</option>
                          <option value="file">ملف</option>
                        </select>
                        <input type="url" placeholder="رابط فيديو (YouTube/Vimeo)" value={lessonForm.video_url} onChange={(e) => setLessonForm({ ...lessonForm, video_url: e.target.value })} className={inputCls} />
                        <input type="url" placeholder="رابط Zoom / Meet" value={lessonForm.meeting_url} onChange={(e) => setLessonForm({ ...lessonForm, meeting_url: e.target.value })} className={inputCls} />
                        <div className="grid grid-cols-2 gap-2">
                          <input type="number" placeholder="دقيقة" value={lessonForm.duration_minutes} onChange={(e) => setLessonForm({ ...lessonForm, duration_minutes: e.target.value })} className={inputCls} />
                          <input type="datetime-local" value={lessonForm.scheduled_at} onChange={(e) => setLessonForm({ ...lessonForm, scheduled_at: e.target.value })} className={inputCls} />
                        </div>
                      </div>
                      <textarea rows={2} placeholder="محتوى / ملخص الدرس..." value={lessonForm.content_ar} onChange={(e) => setLessonForm({ ...lessonForm, content_ar: e.target.value })} className={inputCls} />
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                          <input type="checkbox" checked={lessonForm.is_free_preview} onChange={(e) => setLessonForm({ ...lessonForm, is_free_preview: e.target.checked })} />
                          <span>معاينة مجانية في صفحة الدورة العامة</span>
                        </label>
                        <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">حفظ الدرس</button>
                      </div>
                    </form>
                  )}

                  <div className="space-y-3">
                    {(courseFull.modules || []).map((m: any) => (
                      <div key={m.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                          <span className="font-bold text-sm">{m.title_ar}</span>
                          <button type="button" onClick={async () => { await apiFetch(`/api/lms/manage/modules/${m.id}`, { method: 'DELETE' }); loadCourseFull(selectedCourseId); }} className="text-xs text-rose-600 hover:underline">حذف الوحدة</button>
                        </div>
                        <ul className="divide-y divide-slate-100">
                          {(m.lessons || []).map((l: any) => (
                            <li key={l.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                              <span>{l.title_ar} <span className="text-xs text-slate-400">· {l.lesson_type} · {l.duration_minutes || 0}د</span></span>
                              <button type="button" onClick={async () => { await apiFetch(`/api/lms/manage/lessons/${l.id}`, { method: 'DELETE' }); loadCourseFull(selectedCourseId); }} className="text-xs text-rose-600 hover:underline">حذف</button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* 9. FILES & VIDEOS */}
          {section === 'files' && (
            <div className="space-y-5">
              {coursePickerBar}
              {selectedCourseId > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <h2 className="text-sm font-bold text-slate-950">رفع ملف تعليمي (PDF / Word / PowerPoint) وربطه بدرس</h2>
                  {flatLessons.length === 0 ? (
                    <p className="text-xs text-slate-500">أضف وحدة ودرساً واحداً على الأقل في قسم «الوحدات والدروس» أولاً.</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                      <select value={fileForm.lesson_id || flatLessons[0]?.id || ''} onChange={(e) => setFileForm({ ...fileForm, lesson_id: e.target.value })} className={inputCls}>
                        {flatLessons.map((l) => <option key={l.id} value={l.id}>{l.module_title} — {l.title_ar}</option>)}
                      </select>
                      <input type="text" placeholder="عنوان الملف (مثال: الحقيبة التدريبية)" value={fileForm.title_ar} onChange={(e) => setFileForm({ ...fileForm, title_ar: e.target.value })} className={inputCls} />
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 text-xs">
                          <input type="checkbox" checked={fileForm.allow_download} onChange={(e) => setFileForm({ ...fileForm, allow_download: e.target.checked })} />
                          <span>السماح بالتحميل</span>
                        </label>
                        <label className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold cursor-pointer">
                          {uploading ? 'جارٍ الرفع...' : 'اختيار ورفع'}
                          <input
                            type="file"
                            accept=".pdf,.doc,.docx,.ppt,.pptx,.xlsx,.zip,.mp4,.webm"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const isVid = file.type.startsWith('video/');
                                const up = await uploadLmsFile(isVid ? 'videos' : 'docs', file);
                                const targetLessonId = Number(fileForm.lesson_id || flatLessons[0].id);
                                await apiFetch(`/api/lms/manage/lessons/${targetLessonId}/attachments`, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    title_ar: fileForm.title_ar || up.file_name,
                                    file_url: up.url,
                                    file_name: up.file_name,
                                    file_type: up.mime,
                                    file_size: up.size,
                                    allow_download: fileForm.allow_download
                                  })
                                });
                                setFileForm({ ...fileForm, title_ar: '' });
                                flash('تم رفع الملف وربطه بالدرس بنجاح');
                                loadCourseFull(selectedCourseId);
                              } catch (err: any) {
                                flash(err.message, true);
                              }
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="pt-4 border-t border-slate-100 divide-y divide-slate-100">
                    {flatLessons.flatMap((l) => (l.attachments || []).map((a) => ({ ...a, lesson_title: l.title_ar }))).map((a) => (
                      <div key={a.id} className="py-2.5 flex items-center justify-between text-xs">
                        <span><strong>{a.title_ar}</strong> · {a.lesson_title} · {a.allow_download ? 'قابل للتحميل' : 'للعرض فقط'}</span>
                        <a href={a.file_url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline font-semibold">فتح</a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 10. EXAMS */}
          {section === 'exams' && (
            <div className="space-y-5">
              {coursePickerBar}
              {selectedCourseId > 0 && courseFull && (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await apiFetch(`/api/lms/manage/courses/${selectedCourseId}/exams`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(examForm)
                      });
                      if (res.ok) {
                        setExamForm({ title_ar: '', description_ar: '', scheduled_at: '', due_at: '', duration_minutes: '30', pass_score: '60', max_attempts: '1', shuffle_questions: true, show_results_immediately: true });
                        flash('تم إنشاء الاختبار');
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
                        <input type="number" placeholder="المدة" value={examForm.duration_minutes} onChange={(e) => setExamForm({ ...examForm, duration_minutes: e.target.value })} className={inputCls} />
                        <input type="number" placeholder="نجاح%" value={examForm.pass_score} onChange={(e) => setExamForm({ ...examForm, pass_score: e.target.value })} className={inputCls} />
                        <input type="number" placeholder="محاولات" value={examForm.max_attempts} onChange={(e) => setExamForm({ ...examForm, max_attempts: e.target.value })} className={inputCls} />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-5 text-xs">
                      <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={examForm.shuffle_questions} onChange={(e) => setExamForm({ ...examForm, shuffle_questions: e.target.checked })} />خلط الأسئلة عشوائياً</label>
                      <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={examForm.show_results_immediately} onChange={(e) => setExamForm({ ...examForm, show_results_immediately: e.target.checked })} />إظهار النتيجة فوراً</label>
                    </div>
                    <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">حفظ ونشر الاختبار</button>
                  </form>

                  {(courseFull.exams || []).map((ex: any) => (
                    <div key={ex.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-950">{ex.title_ar}</p>
                          <p className="text-xs text-slate-500 font-mono-num">{ex.duration_minutes} دقيقة · نجاح {ex.pass_score}% · {(ex.questions || []).length} سؤال</p>
                        </div>
                        <button type="button" onClick={() => setQExamId(qExamId === ex.id ? 0 : ex.id)} className="text-xs font-semibold text-blue-700 hover:underline">+ إضافة سؤال</button>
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
                              <option value="essay">مقالي</option>
                            </select>
                            <input type="text" placeholder="الإجابة الصحيحة" value={qForm.correct_answer} onChange={(e) => setQForm({ ...qForm, correct_answer: e.target.value })} className={inputCls} />
                            <input type="number" step="0.5" placeholder="الدرجة" value={qForm.points} onChange={(e) => setQForm({ ...qForm, points: e.target.value })} className={inputCls} />
                          </div>
                          <input type="text" required placeholder="نص السؤال..." value={qForm.question_text} onChange={(e) => setQForm({ ...qForm, question_text: e.target.value })} className={inputCls} />
                          {qForm.question_type === 'mcq' && (
                            <textarea rows={3} placeholder="خيار في كل سطر..." value={qForm.options_text} onChange={(e) => setQForm({ ...qForm, options_text: e.target.value })} className={inputCls} />
                          )}
                          <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0a192f] text-white text-xs font-semibold">حفظ وإضافة سؤال آخر</button>
                        </form>
                      )}
                      {(ex.questions || []).length > 0 && (
                        <ol className="pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-700">
                          {ex.questions.map((q: any, qIdx: number) => (
                            <li key={q.id} className="flex items-start justify-between gap-2 bg-slate-50 rounded-lg px-3 py-2">
                              <span>
                                <strong className="text-slate-900">{qIdx + 1}.</strong> {q.question_text}
                              </span>
                              <span className="text-slate-500 font-mono-num shrink-0">{q.points} د</span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {/* 11. ASSIGNMENTS */}
          {section === 'assignments' && (
            <div className="space-y-5">
              {coursePickerBar}
              {selectedCourseId > 0 && courseFull && (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await apiFetch(`/api/lms/manage/courses/${selectedCourseId}/assignments`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(assignForm)
                      });
                      if (res.ok) {
                        setAssignForm({ title_ar: '', description_ar: '', instructions_ar: '', attachment_url: '', attachment_name: '', due_at: '', max_score: '100', allow_resubmit: true });
                        flash('تم نشر التكليف بنجاح');
                        loadCourseFull(selectedCourseId);
                      }
                    }}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                  >
                    <h2 className="text-sm font-bold text-slate-950">إنشاء تكليف / مشروع</h2>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <input type="text" required placeholder="اسم التكليف" value={assignForm.title_ar} onChange={(e) => setAssignForm({ ...assignForm, title_ar: e.target.value })} className={inputCls} />
                      <input type="datetime-local" value={assignForm.due_at} onChange={(e) => setAssignForm({ ...assignForm, due_at: e.target.value })} className={inputCls} />
                      <input type="number" placeholder="الدرجة" value={assignForm.max_score} onChange={(e) => setAssignForm({ ...assignForm, max_score: e.target.value })} className={inputCls} />
                    </div>
                    <textarea rows={2} placeholder="الوصف والتعليمات..." value={assignForm.description_ar} onChange={(e) => setAssignForm({ ...assignForm, description_ar: e.target.value })} className={inputCls} />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="text-xs font-semibold text-blue-700 cursor-pointer inline-flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{assignForm.attachment_name || 'إرفاق ملف مساعد (اختياري)'}</span>
                        <input
                          type="file"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const up = await uploadLmsFile('docs', f);
                            setAssignForm((p) => ({ ...p, attachment_url: up.url, attachment_name: up.file_name }));
                          }}
                        />
                      </label>
                      <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">نشر التكليف</button>
                    </div>
                  </form>

                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                    {(courseFull.assignments || []).map((a: any) => (
                      <div key={a.id} className="p-4 flex items-center justify-between text-sm">
                        <div>
                          <p className="font-bold text-slate-950">{a.title_ar}</p>
                          <p className="text-xs text-slate-500">الموعد: {a.due_at || 'مفتوح'} · الدرجة: {a.max_score}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* 12. ATTENDANCE */}
          {section === 'attendance' && (
            <div className="space-y-5">
              {coursePickerBar}
              {selectedCourseId > 0 && courseFull && (
                <>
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
                        flash('تم فتح الجلسة وتوليد رمز QR');
                        loadCourseFull(selectedCourseId);
                        openSessionModal(d.id);
                      }
                    }}
                    className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3"
                  >
                    <input type="text" required placeholder="عنوان الجلسة" value={sessionForm.title_ar} onChange={(e) => setSessionForm({ ...sessionForm, title_ar: e.target.value })} className={`md:col-span-2 ${inputCls}`} />
                    <input type="date" value={sessionForm.session_date} onChange={(e) => setSessionForm({ ...sessionForm, session_date: e.target.value })} className={inputCls} />
                    <button type="submit" className="px-4 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">إنشاء جلسة QR</button>
                  </form>

                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                    {(courseFull.sessions || []).map((s: any) => (
                      <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                        <div>
                          <p className="font-bold text-slate-950">{s.title_ar}</p>
                          <p className="text-xs text-slate-500 font-mono-num">{s.session_date} · {s.qr_token} · حضور: {s.present_count || 0}</p>
                        </div>
                        <button type="button" onClick={() => openSessionModal(s.id)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:border-blue-600 inline-flex items-center gap-1.5">
                          <QrCode className="w-4 h-4 text-blue-700" />كشف الحضور وQR
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* 13. GRADING */}
          {section === 'grading' && (
            <div className="space-y-5">
              {coursePickerBar}
              {selectedCourseId > 0 && courseFull && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <h2 className="text-sm font-bold text-slate-950">تسليمات التكليفات</h2>
                    {(courseFull.submissions || []).length === 0 ? (
                      <p className="text-xs text-slate-500">لا توجد تسليمات.</p>
                    ) : (
                      courseFull.submissions.map((s: any) => {
                        const key = `s_${s.id}`;
                        const draft = gradeDrafts[key] || { score: String(s.score ?? ''), feedback: s.feedback_ar || '' };
                        return (
                          <div key={s.id} className="py-3 border-b border-slate-100 space-y-2 text-xs">
                            <div className="flex justify-between">
                              <strong>{s.trainee_name} · {s.assignment_title}</strong>
                              {s.file_url && <a href={s.file_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">الملف</a>}
                            </div>
                            <div className="flex gap-2">
                              <input type="number" placeholder={`/${s.max_score}`} value={draft.score} onChange={(e) => setGradeDrafts({ ...gradeDrafts, [key]: { ...draft, score: e.target.value } })} className="w-20 px-2 py-1 border border-slate-200 rounded-lg" />
                              <input type="text" placeholder="ملاحظات" value={draft.feedback} onChange={(e) => setGradeDrafts({ ...gradeDrafts, [key]: { ...draft, feedback: e.target.value } })} className="flex-1 px-2 py-1 border border-slate-200 rounded-lg" />
                              <button type="button" onClick={async () => { await apiFetch(`/api/lms/manage/submissions/${s.id}/grade`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'graded', score: Number(draft.score), feedback_ar: draft.feedback }) }); flash('تم التقييم'); loadCourseFull(selectedCourseId); }} className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold">حفظ</button>
                              <button type="button" onClick={async () => { await apiFetch(`/api/lms/manage/submissions/${s.id}/grade`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'returned', feedback_ar: draft.feedback }) }); flash('أُعيد للتعديل'); loadCourseFull(selectedCourseId); }} className="px-2.5 py-1 rounded-lg border border-amber-300 text-amber-800">إعادة</button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <h2 className="text-sm font-bold text-slate-950">نتائج الاختبارات والمقالي</h2>
                    {(courseFull.attempts || []).length === 0 ? (
                      <p className="text-xs text-slate-500">لا توجد محاولات.</p>
                    ) : (
                      courseFull.attempts.map((a: any) => {
                        const key = `a_${a.id}`;
                        const draft = gradeDrafts[key] || { score: String(a.manual_score || 0), feedback: '' };
                        return (
                          <div key={a.id} className="py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div>
                              <strong>{a.trainee_name}</strong> · {a.exam_title}
                              <p className="text-slate-500">{a.status === 'pending_review' ? 'بانتظار التصحيح المقالي' : `${a.total_score}/${a.max_score} (${a.percentage}%)`}</p>
                            </div>
                            {a.status === 'pending_review' && (
                              <div className="flex gap-2">
                                <input type="number" step="0.5" value={draft.score} onChange={(e) => setGradeDrafts({ ...gradeDrafts, [key]: { ...draft, score: e.target.value } })} className="w-20 px-2 py-1 border border-slate-200 rounded-lg" />
                                <button type="button" onClick={async () => { await apiFetch(`/api/lms/manage/attempts/${a.id}/grade`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ manual_score: Number(draft.score) }) }); flash('تم التصحيح'); loadCourseFull(selectedCourseId); }} className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold">اعتماد</button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 14. CERTIFICATES */}
          {section === 'certificates' && (
            <div className="space-y-5">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch('/api/lms/admin/certificates/issue', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(certForm)
                  });
                  const d = await res.json();
                  if (!res.ok) return flash(d.error || 'تعذر إصدار الشهادة', true);
                  setCertForm({ course_id: '', trainee_id: '', grade_ar: 'ممتاز', override_duplicate: false, override_reason: '' });
                  flash(`تم إصدار الشهادة بنجاح برقم ${d.certificate_number}`);
                  loadCerts();
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-sm font-bold text-slate-950">إصدار شهادة إتمام برنامج تدريبي</h2>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <select required value={certForm.course_id} onChange={(e) => setCertForm({ ...certForm, course_id: e.target.value })} className={inputCls}>
                    <option value="">اختر الدورة...</option>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
                  </select>
                  <select required value={certForm.trainee_id} onChange={(e) => setCertForm({ ...certForm, trainee_id: e.target.value })} className={inputCls}>
                    <option value="">اختر المتدرب...</option>
                    {trainees.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.trainee_number})</option>)}
                  </select>
                  <input type="text" placeholder="التقدير" value={certForm.grade_ar} onChange={(e) => setCertForm({ ...certForm, grade_ar: e.target.value })} className={inputCls} />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">إصدار الشهادة</button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={certForm.override_duplicate} onChange={(e) => setCertForm({ ...certForm, override_duplicate: e.target.checked })} />
                    <span>إصدار نسخة بديلة (تجاوز منع التكرار)</span>
                  </label>
                  {certForm.override_duplicate && (
                    <input type="text" required placeholder="المبرر الإداري الإجباري..." value={certForm.override_reason} onChange={(e) => setCertForm({ ...certForm, override_reason: e.target.value })} className="flex-1 min-w-[220px] px-3 py-1.5 border border-slate-200 rounded-lg" />
                  )}
                </div>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start">رقم الشهادة</th>
                      <th className="px-4 py-3 text-start">الاسم</th>
                      <th className="px-4 py-3 text-start">البرنامج</th>
                      <th className="px-4 py-3 text-start">التاريخ</th>
                      <th className="px-4 py-3 text-start">الحالة</th>
                      <th className="px-4 py-3 text-start">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {certs.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-mono-num text-xs">{c.certificate_number}</td>
                        <td className="px-4 py-3 font-semibold">{c.recipient_name}</td>
                        <td className="px-4 py-3 text-xs">{c.course_title}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{c.issue_date}</td>
                        <td className={`px-4 py-3 text-xs font-semibold ${c.status === 'revoked' ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {c.status === 'revoked' ? 'ملغاة' : 'سارية'}
                        </td>
                        <td className="px-4 py-3 text-xs flex items-center gap-3">
                          <a href={`/verify-certificate?code=${encodeURIComponent(c.certificate_number)}`} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">تحقق</a>
                          {c.status !== 'revoked' && (
                            <button type="button" onClick={() => { setRevokeTarget(c); setRevokeReason(''); }} className="text-rose-600 hover:underline">إلغاء</button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {certs.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">لا توجد شهادات صادرة بعد.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 15. ANNOUNCEMENTS */}
          {section === 'announcements' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch('/api/lms/manage/announcements', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...annForm, course_id: annForm.course_id ? Number(annForm.course_id) : null })
                });
                const d = await res.json();
                if (!res.ok) return flash(d.error || 'تعذر نشر الإعلان', true);
                setAnnForm({ course_id: '', title_ar: '', body_ar: '', priority: 'normal', is_pinned: false });
                flash('تم نشر الإعلان وإرساله إلى مركز إشعارات المتدربين داخل المنصة');
              }}
              className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl space-y-4"
            >
              <h2 className="text-base font-bold text-slate-950">نشر إعلان أو تنبيه تدريبي</h2>
              <select value={annForm.course_id} onChange={(e) => setAnnForm({ ...annForm, course_id: e.target.value })} className={inputCls}>
                <option value="">إعلان عام لجميع المتدربين</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title_ar}</option>)}
              </select>
              <input type="text" required placeholder="عنوان الإعلان" value={annForm.title_ar} onChange={(e) => setAnnForm({ ...annForm, title_ar: e.target.value })} className={inputCls} />
              <textarea rows={4} required placeholder="تفاصيل الإعلان أو التنبيه..." value={annForm.body_ar} onChange={(e) => setAnnForm({ ...annForm, body_ar: e.target.value })} className={inputCls} />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs">
                  <select value={annForm.priority} onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value })} className="px-3 py-1.5 border border-slate-200 rounded-lg">
                    <option value="normal">أولوية عادية</option>
                    <option value="important">مهم</option>
                    <option value="urgent">عاجل</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={annForm.is_pinned} onChange={(e) => setAnnForm({ ...annForm, is_pinned: e.target.checked })} />
                    <span>تثبيت في الأعلى</span>
                  </label>
                </div>
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">نشر الإعلان</button>
              </div>
            </form>
          )}

          {/* 16. REPORTS */}
          {section === 'reports' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 print:hidden">
                <button type="button" onClick={() => downloadAuthedFile('/api/lms/admin/export/applications.xlsx', 'lms-applications.xlsx')} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold"><Download className="w-4 h-4" />تصدير الطلبات (Excel)</button>
                <button type="button" onClick={() => downloadAuthedFile('/api/lms/admin/export/trainees.xlsx', 'lms-trainees.xlsx')} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold"><Download className="w-4 h-4" />تصدير المتدربين (Excel)</button>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold"><Printer className="w-4 h-4" />طباعة / حفظ PDF</button>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start">البرنامج</th>
                      <th className="px-4 py-3 text-start">الحالة</th>
                      <th className="px-4 py-3 text-start">الطلبات</th>
                      <th className="px-4 py-3 text-start">المسجلون</th>
                      <th className="px-4 py-3 text-start">المكتملون</th>
                      <th className="px-4 py-3 text-start">متوسط الإنجاز</th>
                      <th className="px-4 py-3 text-start">الشهادات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(overview?.perCourse || []).map((c: any) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-semibold">{c.title_ar}</td>
                        <td className="px-4 py-3 text-xs">{regStatusLabel(c.registration_status, 'ar')}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{c.applications_count}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{c.enrolled_count}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{c.completed_count}</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{c.avg_progress}%</td>
                        <td className="px-4 py-3 font-mono-num text-xs">{c.certs_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 17. SETTINGS & BACKUPS */}
          {section === 'settings' && (
            <div className="space-y-6 max-w-3xl">
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-sm text-amber-950 space-y-1">
                <p className="font-bold">تنبيه حول الإشعارات الخارجية (البريد الإلكتروني وواتساب)</p>
                <p className="text-xs leading-relaxed">
                  لم يتم ربط مزود SMTP أو WhatsApp Business API بعد في إعدادات البيئة الحالية. جميع الإشعارات والتنبيهات تُحفظ وتظهر بشكل فوري داخل بوابة المتدرب ومركز الإشعارات.
                </p>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch('/api/lms/admin/users/issue-reset-token', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: resetEmail })
                  });
                  const d = await res.json();
                  if (!res.ok) return flash(d.error || 'تعذر توليد الرمز', true);
                  setIssuedReset({ token: d.token, expires_at: d.expires_at });
                  flash('تم توليد رمز استعادة كلمة مرور مؤقت صالح لمدة ساعتين');
                }}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="text-sm font-bold text-slate-950 inline-flex items-center gap-2"><KeyRound className="w-4 h-4 text-blue-700" />توليد رمز استعادة كلمة مرور مؤقت</h2>
                <div className="flex gap-2">
                  <input type="email" required placeholder="البريد الإلكتروني للمستخدم" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} className={inputCls} />
                  <button type="submit" className="px-5 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-semibold shrink-0">توليد الرمز</button>
                </div>
                {issuedReset && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                    <p>رمز الاستعادة (يُسلّم لصاحب الحساب لاستخدامه في صفحة الدخول):</p>
                    <p className="font-mono-num font-bold text-base text-slate-950 select-all">{issuedReset.token}</p>
                    <p className="text-slate-500">ينتهي في: {issuedReset.expires_at.slice(0, 16).replace('T', ' ')}</p>
                  </div>
                )}
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-950 inline-flex items-center gap-2"><Database className="w-4 h-4 text-blue-700" />النسخ الاحتياطية لقاعدة البيانات</h2>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch('/api/lms/admin/backups/create', { method: 'POST' });
                      const d = await res.json();
                      if (res.ok) {
                        flash(`تم إنشاء نسخة احتياطية: ${d.name}`);
                        loadBackups();
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold"
                  >
                    إنشاء نسخة الآن
                  </button>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {backups.map((b) => (
                    <div key={b.name} className="py-2.5 flex items-center justify-between">
                      <span className="font-mono-num font-medium text-slate-900">{b.name}</span>
                      <span className="text-slate-500 font-mono-num">{(b.size / 1024).toFixed(1)} KB · {b.created_at.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* COURSE CREATE / EDIT MODAL */}
      {courseModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setCourseModalOpen(false)}>
          <form onSubmit={saveCourse} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-lg font-display font-bold text-slate-950">{editingCourseId ? 'تعديل بيانات الدورة' : 'إنشاء دورة تدريبية جديدة'}</h2>
              <button type="button" onClick={() => setCourseModalOpen(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <input type="text" required placeholder="اسم الدورة (بالعربية) *" value={courseForm.title_ar} onChange={(e) => setCourseForm({ ...courseForm, title_ar: e.target.value })} className={inputCls} />
              <input type="text" placeholder="Course Title (English)" value={courseForm.title_en} onChange={(e) => setCourseForm({ ...courseForm, title_en: e.target.value })} className={inputCls} />
              <input type="text" placeholder="المجال / المسار" value={courseForm.track} onChange={(e) => setCourseForm({ ...courseForm, track: e.target.value })} className={inputCls} />
              <select value={courseForm.level} onChange={(e) => setCourseForm({ ...courseForm, level: e.target.value })} className={inputCls}>
                <option value="beginner">تأسيسي / مبتدئ</option>
                <option value="intermediate">متوسط</option>
                <option value="advanced">متقدم</option>
                <option value="executive">قيادي / تنفيذي</option>
              </select>
              <input type="text" placeholder="اسم المدرب" value={courseForm.trainer_name} onChange={(e) => setCourseForm({ ...courseForm, trainer_name: e.target.value })} className={inputCls} />
              <select value={courseForm.instructor_id} onChange={(e) => setCourseForm({ ...courseForm, instructor_id: e.target.value })} className={inputCls}>
                <option value="">ربط بحساب مدرب (اختياري)...</option>
                {instructors.map((i) => <option key={i.id} value={i.id}>{i.full_name}</option>)}
              </select>
              <input type="text" placeholder="الجهة المنظمة" value={courseForm.organizer_ar} onChange={(e) => setCourseForm({ ...courseForm, organizer_ar: e.target.value })} className={inputCls} />
              <select value={courseForm.delivery_mode} onChange={(e) => setCourseForm({ ...courseForm, delivery_mode: e.target.value })} className={inputCls}>
                <option value="online">أونلاين (عن بُعد)</option>
                <option value="onsite">حضوري</option>
                <option value="hybrid">هجين</option>
              </select>
              <input type="text" placeholder="المقر / المكان (إن وجد)" value={courseForm.location} onChange={(e) => setCourseForm({ ...courseForm, location: e.target.value })} className={inputCls} />
              <input type="url" placeholder="رابط المحاضرة المباشرة (Zoom/Meet)" value={courseForm.meeting_url} onChange={(e) => setCourseForm({ ...courseForm, meeting_url: e.target.value })} className={inputCls} />
              <div><label className="text-[11px] text-slate-500">تاريخ البداية</label><input type="date" value={courseForm.start_date} onChange={(e) => setCourseForm({ ...courseForm, start_date: e.target.value })} className={inputCls} /></div>
              <div><label className="text-[11px] text-slate-500">تاريخ النهاية</label><input type="date" value={courseForm.end_date} onChange={(e) => setCourseForm({ ...courseForm, end_date: e.target.value })} className={inputCls} /></div>
              <div><label className="text-[11px] text-slate-500">آخر موعد للتقديم</label><input type="date" value={courseForm.registration_deadline} onChange={(e) => setCourseForm({ ...courseForm, registration_deadline: e.target.value })} className={inputCls} /></div>
              <select value={courseForm.registration_status} onChange={(e) => setCourseForm({ ...courseForm, registration_status: e.target.value })} className={`${inputCls} self-end`}>
                <option value="open">مفتوح للتقديم</option>
                <option value="upcoming">قريباً</option>
                <option value="closed">مغلق</option>
                <option value="completed">منتهية</option>
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input type="text" placeholder="المدة (4 أسابيع)" value={courseForm.duration_text} onChange={(e) => setCourseForm({ ...courseForm, duration_text: e.target.value })} className={inputCls} />
              <input type="number" placeholder="الساعات" value={courseForm.hours} onChange={(e) => setCourseForm({ ...courseForm, hours: e.target.value })} className={inputCls} />
              <input type="number" placeholder="الجلسات" value={courseForm.sessions_count} onChange={(e) => setCourseForm({ ...courseForm, sessions_count: e.target.value })} className={inputCls} />
              <input type="number" placeholder="المقاعد" value={courseForm.seats_total} onChange={(e) => setCourseForm({ ...courseForm, seats_total: e.target.value })} className={inputCls} />
              <input type="number" placeholder="درجة النجاح%" value={courseForm.pass_score_percent} onChange={(e) => setCourseForm({ ...courseForm, pass_score_percent: e.target.value })} className={inputCls} />
            </div>

            {/* Cover Upload */}
            <div className="border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-4">
              <div className="w-28 h-16 rounded-lg overflow-hidden bg-[#0a192f] shrink-0">
                <CourseCoverVisual src={courseForm.cover_image} title={courseForm.title_ar || 'دورة'} className="w-full h-full object-cover" />
              </div>
              <label className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer">
                {uploading ? 'جارٍ الرفع...' : 'رفع صورة غلاف مستقلة'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const up = await uploadLmsFile('covers', f);
                    setCourseForm((p) => ({ ...p, cover_image: up.url }));
                  }}
                />
              </label>
              {courseForm.cover_image && (
                <button type="button" onClick={() => setCourseForm((p) => ({ ...p, cover_image: '' }))} className="text-xs text-rose-600 hover:underline">إزالة الصورة</button>
              )}
            </div>

            <textarea rows={2} placeholder="وصف مختصر يظهر في البطاقة..." value={courseForm.summary_ar} onChange={(e) => setCourseForm({ ...courseForm, summary_ar: e.target.value })} className={inputCls} />
            <textarea rows={3} placeholder="الوصف التفصيلي للدورة..." value={courseForm.description_ar} onChange={(e) => setCourseForm({ ...courseForm, description_ar: e.target.value })} className={inputCls} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <textarea rows={2} placeholder="أهداف البرنامج (سطر لكل هدف)" value={courseForm.objectives_ar} onChange={(e) => setCourseForm({ ...courseForm, objectives_ar: e.target.value })} className={inputCls} />
              <textarea rows={2} placeholder="محاور التدريب (سطر لكل محور)" value={courseForm.syllabus_ar} onChange={(e) => setCourseForm({ ...courseForm, syllabus_ar: e.target.value })} className={inputCls} />
              <textarea rows={2} placeholder="الفئة المستهدفة" value={courseForm.target_audience_ar} onChange={(e) => setCourseForm({ ...courseForm, target_audience_ar: e.target.value })} className={inputCls} />
              <textarea rows={2} placeholder="شروط التقديم والمؤهلات" value={courseForm.qualifications_ar} onChange={(e) => setCourseForm({ ...courseForm, qualifications_ar: e.target.value })} className={inputCls} />
              <textarea rows={2} placeholder="المستندات المطلوبة" value={courseForm.required_docs_ar} onChange={(e) => setCourseForm({ ...courseForm, required_docs_ar: e.target.value })} className={inputCls} />
              <textarea rows={2} placeholder="متطلبات الاجتياز والشهادة" value={courseForm.pass_requirements_ar} onChange={(e) => setCourseForm({ ...courseForm, pass_requirements_ar: e.target.value })} className={inputCls} />
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs pt-2">
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(courseForm.is_published)} onChange={(e) => setCourseForm({ ...courseForm, is_published: e.target.checked })} />منشورة في الموقع العام</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(courseForm.allow_public_registration)} onChange={(e) => setCourseForm({ ...courseForm, allow_public_registration: e.target.checked })} />التقديم متاح للجميع (أو أوقفه لأعضاء المبادرة فقط)</label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setCourseModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">إلغاء</button>
              <button type="submit" className="px-6 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold">حفظ الدورة</button>
            </div>
          </form>
        </div>
      )}

      {/* DYNAMIC FORM BUILDER MODAL */}
      {formBuilderCourse && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setFormBuilderCourse(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-bold text-slate-950">منشئ استمارة التقديم الديناميكية</h2>
                <p className="text-xs text-slate-500">{formBuilderCourse.title_ar}</p>
              </div>
              <button type="button" onClick={() => setFormBuilderCourse(null)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch(`/api/lms/admin/courses/${formBuilderCourse.id}/form-fields`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(newField)
                });
                if (res.ok) {
                  setNewField({ label_ar: '', field_type: 'text', placeholder_ar: '', options_text: '', is_required: false, max_file_mb: 5 });
                  openFormBuilder(formBuilderCourse);
                  loadCourses();
                }
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input type="text" required placeholder="عنوان الحقل الجديد" value={newField.label_ar} onChange={(e) => setNewField({ ...newField, label_ar: e.target.value })} className={inputCls} />
                <select value={newField.field_type} onChange={(e) => setNewField({ ...newField, field_type: e.target.value })} className={inputCls}>
                  <option value="text">نص قصير</option>
                  <option value="textarea">نص طويل</option>
                  <option value="number">رقم</option>
                  <option value="date">تاريخ</option>
                  <option value="select">قائمة منسدلة</option>
                  <option value="radio">اختيار واحد</option>
                  <option value="checkbox">خانة اختيار</option>
                  <option value="file">طلب مرفق/ملف</option>
                  <option value="url">رابط إلكتروني</option>
                </select>
              </div>
              {['select', 'radio'].includes(newField.field_type) && (
                <input type="text" placeholder="الخيارات مفصولة بفاصلة (,)" value={newField.options_text} onChange={(e) => setNewField({ ...newField, options_text: e.target.value })} className={inputCls} />
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={newField.is_required} onChange={(e) => setNewField({ ...newField, is_required: e.target.checked })} />
                  <span>حقل إجباري</span>
                </label>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-blue-700 text-white font-semibold">+ إضافة الحقل</button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 text-sm">
              {formFields.map((f) => (
                <div key={f.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">{f.label_ar} {f.is_required ? <span className="text-rose-600">*</span> : null}</p>
                    <p className="text-xs text-slate-500">{f.field_type}{(f.options || []).length > 0 ? ` · ${f.options.join(' / ')}` : ''}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/lms/admin/form-fields/${f.id}`, { method: 'DELETE' });
                      openFormBuilder(formBuilderCourse);
                      loadCourses();
                    }}
                    className="text-xs text-rose-600 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />حذف
                  </button>
                </div>
              ))}
              {formFields.length === 0 && <p className="text-xs text-slate-500 py-4 text-center">لا توجد حقول إضافية مخصصة لهذه الدورة (تظهر الحقول الأساسية فقط).</p>}
            </div>
          </div>
        </div>
      )}

      {/* APPLICATION INSPECT & DECISION MODAL */}
      {inspectApp && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setInspectApp(null)}>
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-xs font-mono-num text-slate-500">{inspectApp.app.application_number}</p>
                <h2 className="text-lg font-bold text-slate-950">{inspectApp.app.full_name}</h2>
                <p className="text-xs text-blue-700">{inspectApp.app.course_title}</p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button type="button" onClick={() => window.print()} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold inline-flex items-center gap-1"><Printer className="w-3.5 h-3.5" />طباعة</button>
                <button type="button" onClick={() => setInspectApp(null)}><X className="w-5 h-5 text-slate-500" /></button>
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {[
                ['البريد', inspectApp.app.email],
                ['الهاتف', inspectApp.app.phone],
                ['واتساب', inspectApp.app.whatsapp],
                ['الرقم القومي', inspectApp.app.national_id],
                ['المحافظة', inspectApp.app.governorate],
                ['المؤهل', inspectApp.app.qualification],
                ['التخصص', inspectApp.app.specialization],
                ['الوظيفة', inspectApp.app.job_title],
                ['جهة العمل', inspectApp.app.organization],
                ['رقم العضوية', inspectApp.app.member_number]
              ].filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="bg-slate-50 rounded-lg p-2.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">{v}</dd>
                </div>
              ))}
            </dl>

            {inspectApp.app.motivation && (
              <div className="text-xs space-y-1">
                <p className="font-bold text-slate-700">سبب الرغبة في الالتحاق:</p>
                <p className="bg-slate-50 rounded-lg p-3 text-slate-700 whitespace-pre-line">{inspectApp.app.motivation}</p>
              </div>
            )}

            {Object.keys(inspectApp.app.custom_answers || {}).length > 0 && (
              <div className="text-xs space-y-1.5">
                <p className="font-bold text-slate-700">إجابات الحقول الإضافية:</p>
                {Object.entries(inspectApp.app.custom_answers).map(([k, v]) => (
                  <div key={k} className="bg-slate-50 rounded-lg p-2.5 flex justify-between gap-3">
                    <span className="text-slate-500">{k}</span>
                    <span className="font-medium text-slate-900">{String(v)}</span>
                  </div>
                ))}
              </div>
            )}

            {(inspectApp.app.attachments || []).length > 0 && (
              <div className="text-xs space-y-1">
                <p className="font-bold text-slate-700">المستندات المرفقة:</p>
                <div className="flex flex-wrap gap-2">
                  {inspectApp.app.attachments.map((att: any, idx: number) => (
                    <a key={idx} href={att.file_url} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg border border-slate-200 text-blue-700 hover:underline">
                      {att.original_name || `مرفق ${idx + 1}`}
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-slate-200 pt-4 space-y-3 print:hidden">
              <textarea rows={2} placeholder="ملاحظة إدارية داخلية..." value={decisionNotes} onChange={(e) => setDecisionNotes(e.target.value)} className={inputCls} />
              <input type="text" placeholder="سبب الرفض (إجباري عند اختيار رفض فقط)..." value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} className={inputCls} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => submitAppDecision('accepted')} className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">قبول وتسجيل تلقائي</button>
                <button type="button" onClick={() => submitAppDecision('pending')} className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold">قيد المراجعة</button>
                <button type="button" onClick={() => submitAppDecision('waitlist')} className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold">قائمة انتظار</button>
                <button type="button" onClick={() => submitAppDecision('rejected')} className="px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold">رفض الطلب</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ATTENDANCE SESSION QR MODAL */}
      {sessionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setSessionModal(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-slate-950">{sessionModal.session.title_ar}</h3>
                <p className="text-xs font-mono-num text-slate-500">{sessionModal.session.qr_token}</p>
              </div>
              <button type="button" onClick={() => setSessionModal(null)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            {sessionModal.session.qrDataUrl && (
              <img src={sessionModal.session.qrDataUrl} alt="QR" className="w-44 h-44 mx-auto border border-slate-200 rounded-xl p-2" />
            )}
            <div className="divide-y divide-slate-100">
              {sessionModal.records.map((r, idx) => (
                <div key={r.trainee_id} className="py-2 flex items-center justify-between text-sm">
                  <span>{r.full_name} <span className="text-xs text-slate-400 font-mono-num">({r.trainee_number})</span></span>
                  <select
                    value={r.status}
                    onChange={(e) => {
                      const next = [...sessionModal.records];
                      next[idx] = { ...r, status: e.target.value };
                      setSessionModal({ ...sessionModal, records: next });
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
                await apiFetch(`/api/lms/manage/attendance-sessions/${sessionModal.session.id}/mark`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ entries: sessionModal.records })
                });
                flash('تم حفظ كشف الحضور');
                setSessionModal(null);
                loadCourseFull(selectedCourseId);
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold"
            >
              حفظ كشف الحضور
            </button>
          </div>
        </div>
      )}

      {/* REVOKE CERTIFICATE MODAL */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setRevokeTarget(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-slate-950">إلغاء الشهادة ({revokeTarget.certificate_number})</h3>
            <textarea rows={3} required placeholder="يرجى توضيح سبب إلغاء الشهادة..." value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} className={inputCls} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRevokeTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs">تراجع</button>
              <button
                type="button"
                onClick={async () => {
                  const res = await apiFetch(`/api/lms/admin/certificates/${revokeTarget.id}/revoke`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ reason: revokeReason })
                  });
                  const d = await res.json();
                  if (!res.ok) return flash(d.error || 'تعذر الإلغاء', true);
                  setRevokeTarget(null);
                  flash('تم إلغاء الشهادة وتوثيق السبب');
                  loadCerts();
                }}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold"
              >
                تأكيد الإلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
