import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Mail,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';
import { adminRequest } from './adminHelpers';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import { TRAINER_SPECIALIZATIONS_LIST } from '../TrainerJoinPage';

interface TrainerApplication {
  id: number;
  application_number: string;
  full_name: string;
  birth_date: string;
  national_id_number: string;
  governorate: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  qualification: string;
  academic_specialization: string;
  university_institution: string;
  academic_degree: string;
  current_job: string;
  main_specialization: string;
  additional_specializations: string[];
  years_of_experience: string;
  worked_as_trainer_before: string;
  previous_training_entities: string;
  target_age_groups: string;
  trainees_count: string;
  training_experience_desc: string;
  has_tot_certificate: string;
  has_professional_certs: string;
  cv_file_url: string;
  qualification_file_url: string;
  certificates_urls: string[];
  tot_certificate_url: string;
  portfolio_url: string;
  proposed_program_title: string;
  proposed_program_desc: string;
  training_objectives: string;
  proposed_hours: string;
  program_target_audience: string;
  delivery_mode: string;
  declaration_accuracy: number;
  declaration_review: number;
  declaration_standards: number;
  directory_consent: number;
  status: string;
  status_label?: string;
  admin_notes?: string;
  interview_notes?: string;
  evaluation_score?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  trainer_number?: string;
  card_number?: string;
  qr_token?: string;
  accrediting_body?: string;
  is_listed_in_directory?: number;
  created_at: string;
}

interface TrainerProfile {
  id: number;
  application_id: number;
  trainer_number: string;
  card_number: string;
  qr_token: string;
  full_name: string;
  email: string;
  phone: string;
  whatsapp: string;
  governorate: string;
  qualification: string;
  academic_degree: string;
  current_job: string;
  main_specialization: string;
  additional_specializations: string[];
  years_of_experience: string;
  bio: string;
  proposed_program_title: string;
  accrediting_body: string;
  status: 'approved' | 'suspended' | 'inactive';
  directory_consent: number;
  is_listed_in_directory: number;
  approved_by?: string;
  approved_at: string;
}

interface TrainerStats {
  total: number;
  approvedProfilesCount: number;
  byStatus: Record<string, number>;
  byGovernorate: Record<string, number>;
  bySpecialization: Record<string, number>;
  smtpConfigured: boolean;
}

interface StatusLog {
  id: number;
  old_status: string;
  new_status: string;
  notes: string;
  interview_notes: string;
  evaluation_score: string;
  actor_email: string;
  created_at: string;
}

interface EmailLog {
  id: number;
  recipient_email: string;
  subject: string;
  category: string;
  related_ref: string;
  delivery_status: string;
  error_message: string;
  created_at: string;
}

const STATUS_OPTIONS = [
  { value: 'new', label: 'طلب جديد', badge: 'bg-sky-100 text-sky-800 border-sky-200' },
  { value: 'under_review', label: 'قيد المراجعة', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'needs_info', label: 'مطلوب استكمال بيانات', badge: 'bg-orange-100 text-orange-800 border-orange-200' },
  { value: 'interview', label: 'مقابلة أو تقييم فني', badge: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  { value: 'preliminary_approval', label: 'قبول مبدئي', badge: 'bg-cyan-100 text-cyan-800 border-cyan-200' },
  { value: 'approved', label: 'معتمد', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: 'rejected', label: 'مرفوض', badge: 'bg-rose-100 text-rose-800 border-rose-200' }
];

function getStatusMeta(status: string) {
  return STATUS_OPTIONS.find((s) => s.value === status) || {
    value: status,
    label: status,
    badge: 'bg-slate-100 text-slate-700 border-slate-200'
  };
}

const DEFAULT_ACCREDITING_BODY = 'لجنة الاعتماد والتدريب — مبادرة جيل رقمي آمن';

export const AdminTrainersSection: React.FC = () => {
  const { refreshBootstrap } = useApp();
  const [subTab, setSubTab] = useState<'applications' | 'profiles' | 'emails'>('applications');

  const [applications, setApplications] = useState<TrainerApplication[]>([]);
  const [profiles, setProfiles] = useState<TrainerProfile[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);
  const [stats, setStats] = useState<TrainerStats>({
    total: 0,
    approvedProfilesCount: 0,
    byStatus: {},
    byGovernorate: {},
    bySpecialization: {},
    smtpConfigured: false
  });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [govFilter, setGovFilter] = useState('all');
  const [specFilter, setSpecFilter] = useState('all');

  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Detail & decision modal state
  const [selectedApp, setSelectedApp] = useState<TrainerApplication | null>(null);
  const [selectedLogs, setSelectedLogs] = useState<StatusLog[]>([]);
  const [selectedEmails, setSelectedEmails] = useState<EmailLog[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [decisionSaving, setDecisionSaving] = useState(false);
  const [decisionForm, setDecisionForm] = useState({
    status: 'under_review',
    evaluation_score: '',
    interview_notes: '',
    admin_notes: '',
    accrediting_body: DEFAULT_ACCREDITING_BODY,
    is_listed_in_directory: true,
    send_notification_email: true
  });

  // Electronic Trainer Card modal state
  const [cardPreview, setCardPreview] = useState<{
    full_name: string;
    trainer_number: string;
    card_number: string;
    main_specialization: string;
    governorate: string;
    accrediting_body: string;
    approved_at?: string;
    status?: string;
  } | null>(null);

  // Private attachment secure previewer (via authenticated Blob fetch — no public exposure, no window.open)
  const [filePreview, setFilePreview] = useState<{
    title: string;
    filename: string;
    blobUrl: string;
    mimeType: string;
  } | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
  };

  const flashError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
  };

  const closeFilePreview = () => {
    if (filePreview?.blobUrl) {
      URL.revokeObjectURL(filePreview.blobUrl);
    }
    setFilePreview(null);
  };

  useEffect(() => {
    return () => {
      if (filePreview?.blobUrl) {
        URL.revokeObjectURL(filePreview.blobUrl);
      }
    };
  }, [filePreview]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (govFilter !== 'all') qs.set('governorate', govFilter);
      if (specFilter !== 'all') qs.set('specialization', specFilter);

      const [appsData, profilesData, emailsData] = await Promise.all([
        adminRequest<{ applications: TrainerApplication[]; stats: TrainerStats }>(
          `/api/admin/trainers/applications?${qs.toString()}`
        ),
        adminRequest<TrainerProfile[]>('/api/admin/trainers/profiles'),
        adminRequest<{ logs: EmailLog[]; smtpConfigured: boolean }>('/api/admin/trainers/email-logs')
      ]);

      setApplications(appsData.applications || []);
      if (appsData.stats) setStats(appsData.stats);
      setProfiles(Array.isArray(profilesData) ? profilesData : []);
      setEmailLogs(emailsData.logs || []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل بيانات المدربين المعتمدين');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, govFilter, specFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openApplicationDetail = async (appId: number) => {
    setDetailLoading(true);
    try {
      const data = await adminRequest<{
        application: TrainerApplication;
        logs: StatusLog[];
        emails: EmailLog[];
      }>(`/api/admin/trainers/applications/${appId}`);
      const app = data.application;
      setSelectedApp(app);
      setSelectedLogs(data.logs || []);
      setSelectedEmails(data.emails || []);
      setDecisionForm({
        status: app.status || 'under_review',
        evaluation_score: app.evaluation_score || '',
        interview_notes: app.interview_notes || '',
        admin_notes: app.admin_notes || '',
        accrediting_body: app.accrediting_body || DEFAULT_ACCREDITING_BODY,
        is_listed_in_directory: app.is_listed_in_directory !== undefined ? Boolean(app.is_listed_in_directory) : Boolean(app.directory_consent),
        send_notification_email: true
      });
    } catch (err: any) {
      flashError(err?.message || 'تعذر فتح تفاصيل طلب المدرب');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleOpenSecureFile = async (fileUrl: string, title: string, downloadOnly = false) => {
    if (!fileUrl) return;
    setFileLoading(true);
    try {
      const res = await apiFetch(fileUrl);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `تعذر فتح المستند (${res.status})`);
      }
      const blob = await res.blob();
      const mimeType = blob.type || res.headers.get('Content-Type') || 'application/octet-stream';
      const filename = fileUrl.split('/').pop() || 'trainer-document';
      const blobUrl = URL.createObjectURL(blob);

      if (downloadOnly) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      } else {
        if (filePreview?.blobUrl) URL.revokeObjectURL(filePreview.blobUrl);
        setFilePreview({ title, filename, blobUrl, mimeType });
      }
    } catch (err: any) {
      flashError(err?.message || 'تعذر عرض المستند المرفق');
    } finally {
      setFileLoading(false);
    }
  };

  const handleExportExcel = async () => {
    setExportingXlsx(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (govFilter !== 'all') qs.set('governorate', govFilter);
      const res = await apiFetch(`/api/admin/trainers/export.xlsx?${qs.toString()}`);
      if (!res.ok) {
        throw new Error(`فشل تصدير ملف Excel (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sdg-certified-trainers.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      flash('تم تصدير بيانات المدربين إلى ملف Excel (.xlsx) بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر تصدير ملف Excel');
    } finally {
      setExportingXlsx(false);
    }
  };

  const submitStatusUpdate = async (overrideStatus?: string) => {
    if (!selectedApp) return;
    const nextStatus = overrideStatus || decisionForm.status;
    setDecisionSaving(true);
    try {
      const res = await adminRequest<{
        success: boolean;
        status: string;
        status_label: string;
        trainerProfile?: TrainerProfile | null;
        emailResult?: { sent: boolean; deliveryStatus: string };
      }>(`/api/admin/trainers/applications/${selectedApp.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...decisionForm,
          status: nextStatus
        })
      });

      await openApplicationDetail(selectedApp.id);
      await loadAll();
      await refreshBootstrap();

      const emailNote =
        res.emailResult?.deliveryStatus === 'sent'
          ? 'تم إرسال إشعار بريدي للمتقدم بنجاح.'
          : res.emailResult?.deliveryStatus === 'logged_unconfigured'
            ? 'تم تسجيل الإشعار في سجل البريد (بانتظار ضبط إعدادات SMTP).'
            : '';

      if (res.trainerProfile) {
        setCardPreview({
          full_name: res.trainerProfile.full_name,
          trainer_number: res.trainerProfile.trainer_number,
          card_number: res.trainerProfile.card_number,
          main_specialization: res.trainerProfile.main_specialization,
          governorate: res.trainerProfile.governorate,
          accrediting_body: res.trainerProfile.accrediting_body,
          approved_at: res.trainerProfile.approved_at,
          status: res.trainerProfile.status
        });
      }

      flash(`تم تحديث حالة طلب المدرب إلى «${res.status_label}» بنجاح. ${emailNote}`);
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ قرار الاعتماد');
    } finally {
      setDecisionSaving(false);
    }
  };

  const updateProfile = async (profile: TrainerProfile, patch: Partial<TrainerProfile>) => {
    try {
      await adminRequest(`/api/admin/trainers/profiles/${profile.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      await loadAll();
      await refreshBootstrap();
      flash(`تم تحديث ملف المدرب المعتمد (${profile.trainer_number}) بنجاح ✓`);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحديث ملف المدرب');
    }
  };

  const copyVerifyLink = (trainerNumber: string) => {
    const link = `${window.location.origin}/verify?trainer=${encodeURIComponent(trainerNumber)}`;
    navigator.clipboard?.writeText(link).catch(() => {});
    flash(`تم نسخ رابط التحقق الإلكتروني للمدرب (${trainerNumber})`);
  };

  const availableGovs = useMemo(() => {
    const set = new Set<string>(Object.keys(stats.byGovernorate || {}));
    for (const a of applications) {
      if (a.governorate) set.add(a.governorate);
    }
    return Array.from(set).sort();
  }, [stats.byGovernorate, applications]);

  return (
    <div className="space-y-5" dir="rtl">
      <AdminSectionSaveBar
        sectionName="إدارة فريق المدربين المعتمدين والاعتماد الإلكتروني"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          await loadAll();
          await refreshBootstrap();
          flash('تمت مزامنة سجل المدربين المعتمدين بنجاح ✓');
        }}
      />

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500 font-medium">إجمالي الطلبات</p>
          <p className="text-2xl font-bold text-slate-950 font-mono-num mt-1">{stats.total || 0}</p>
        </div>
        <div className="bg-white border border-sky-200 rounded-xl p-3.5">
          <p className="text-[11px] text-sky-700 font-medium">طلبات جديدة</p>
          <p className="text-2xl font-bold text-sky-900 font-mono-num mt-1">{stats.byStatus?.new || 0}</p>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-3.5">
          <p className="text-[11px] text-amber-700 font-medium">مراجعة ومقابلة</p>
          <p className="text-2xl font-bold text-amber-900 font-mono-num mt-1">
            {(stats.byStatus?.under_review || 0) + (stats.byStatus?.interview || 0) + (stats.byStatus?.preliminary_approval || 0)}
          </p>
        </div>
        <div className="bg-white border border-orange-200 rounded-xl p-3.5">
          <p className="text-[11px] text-orange-700 font-medium">استكمال بيانات</p>
          <p className="text-2xl font-bold text-orange-900 font-mono-num mt-1">{stats.byStatus?.needs_info || 0}</p>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-3.5">
          <p className="text-[11px] text-emerald-700 font-medium">مدربون معتمدون</p>
          <p className="text-2xl font-bold text-emerald-900 font-mono-num mt-1">{stats.approvedProfilesCount || 0}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500 font-medium">خدمة البريد (SMTP)</p>
          <p className={`text-xs font-bold mt-2 ${stats.smtpConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
            {stats.smtpConfigured ? 'مفعّلة وجاهزة للإرسال' : 'وضع التسجيل (بانتظار SMTP)'}
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('applications')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'applications' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>طلبات المدربين ({applications.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('profiles')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'profiles' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>المدربون المعتمدون والبطاقات ({profiles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('emails')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'emails' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>سجل البريد والإحصائيات ({emailLogs.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg inline-flex items-center gap-1.5 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            disabled={exportingXlsx}
            className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{exportingXlsx ? 'جارٍ التصدير...' : 'تصدير Excel (.xlsx)'}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: Applications List */}
      {subTab === 'applications' && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالاسم، رقم الطلب، الهاتف، التخصص أو عنوان البرنامج..."
                className="w-full pr-9 pl-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">جميع الحالات</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <select
              value={govFilter}
              onChange={(e) => setGovFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">جميع المحافظات</option>
              {availableGovs.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <select
              value={specFilter}
              onChange={(e) => setSpecFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white max-w-[220px]"
            >
              <option value="all">جميع التخصصات</option>
              {TRAINER_SPECIALIZATIONS_LIST.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="p-3 font-semibold">رقم الطلب</th>
                    <th className="p-3 font-semibold">اسم المتقدم</th>
                    <th className="p-3 font-semibold">التخصص الرئيسي</th>
                    <th className="p-3 font-semibold">المحافظة والهاتف</th>
                    <th className="p-3 font-semibold">الخبرة و TOT</th>
                    <th className="p-3 font-semibold">الحالة</th>
                    <th className="p-3 font-semibold">تاريخ التقديم</th>
                    <th className="p-3 font-semibold text-center">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-500">
                        جارٍ تحميل طلبات المدربين...
                      </td>
                    </tr>
                  ) : applications.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-500">
                        لا توجد طلبات مدربين مطابقة لمعايير البحث الحالية.
                      </td>
                    </tr>
                  ) : (
                    applications.map((app) => {
                      const sm = getStatusMeta(app.status);
                      return (
                        <tr key={app.id} className="hover:bg-slate-50 transition-colors">
                          <td className="p-3 font-mono-num font-bold text-slate-900 whitespace-nowrap">
                            <div>{app.application_number}</div>
                            {app.trainer_number && (
                              <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px]">
                                {app.trainer_number}
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <p className="font-bold text-slate-900">{app.full_name}</p>
                            <p className="text-[11px] text-slate-500">{app.email}</p>
                          </td>
                          <td className="p-3">
                            <p className="font-semibold text-slate-800">{app.main_specialization}</p>
                            <p className="text-[11px] text-slate-500 truncate max-w-[200px]" title={app.proposed_program_title}>
                              {app.proposed_program_title}
                            </p>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <p className="font-medium text-slate-800">{app.governorate}</p>
                            <p className="text-[11px] text-slate-500 font-mono-num" dir="ltr">
                              {app.phone}
                            </p>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <p className="text-slate-800">{app.years_of_experience} سنوات</p>
                            <p className="text-[11px] text-slate-500">TOT: {app.has_tot_certificate}</p>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <span className={`inline-block px-2.5 py-1 rounded-md border text-[11px] font-bold ${sm.badge}`}>
                              {sm.label}
                            </span>
                          </td>
                          <td className="p-3 font-mono-num text-[11px] text-slate-600 whitespace-nowrap">
                            {(app.created_at || '').slice(0, 10)}
                          </td>
                          <td className="p-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void openApplicationDetail(app.id)}
                              className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>مراجعة / اعتماد</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Approved Certified Trainers & Cards */}
      {subTab === 'profiles' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-emerald-950 text-white">
                <tr>
                  <th className="p-3 font-semibold">رقم المدرب / البطاقة</th>
                  <th className="p-3 font-semibold">المدرب المعتمد</th>
                  <th className="p-3 font-semibold">التخصص الرئيسي</th>
                  <th className="p-3 font-semibold">المحافظة</th>
                  <th className="p-3 font-semibold">جهة الاعتماد</th>
                  <th className="p-3 font-semibold">الظهور بالدليل</th>
                  <th className="p-3 font-semibold">الحالة</th>
                  <th className="p-3 font-semibold text-center">إجراءات البطاقة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profiles.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-500">
                      لا يوجد مدربون معتمدون بعد. يتم إنشاء ملف المدرب وبطاقته الإلكترونية تلقائيًا فور اعتماد الطلب من قائمة «طلبات المدربين».
                    </td>
                  </tr>
                ) : (
                  profiles.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono-num whitespace-nowrap">
                        <p className="font-bold text-emerald-800">{p.trainer_number}</p>
                        <p className="text-[11px] text-slate-500">{p.card_number}</p>
                      </td>
                      <td className="p-3">
                        <p className="font-bold text-slate-900">{p.full_name}</p>
                        <p className="text-[11px] text-slate-500">{p.email}</p>
                      </td>
                      <td className="p-3 font-medium text-slate-800">{p.main_specialization}</td>
                      <td className="p-3 whitespace-nowrap">{p.governorate}</td>
                      <td className="p-3 text-[11px] text-slate-700 max-w-[200px]">{p.accrediting_body}</td>
                      <td className="p-3 whitespace-nowrap">
                        {p.directory_consent ? (
                          <button
                            type="button"
                            onClick={() => void updateProfile(p, { is_listed_in_directory: p.is_listed_in_directory ? 0 : 1 })}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                              p.is_listed_in_directory
                                ? 'bg-blue-50 text-blue-800 border-blue-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {p.is_listed_in_directory ? 'ظاهر بالدليل' : 'مخفي من الدليل'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">لم يوافق المتقدم</span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <select
                          value={p.status}
                          onChange={(e) => void updateProfile(p, { status: e.target.value as any })}
                          className={`px-2 py-1 rounded-md border text-[11px] font-bold ${
                            p.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : p.status === 'suspended'
                                ? 'bg-rose-50 text-rose-800 border-rose-300'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                          }`}
                        >
                          <option value="approved">معتمد</option>
                          <option value="suspended">موقوف</option>
                          <option value="inactive">غير نشط</option>
                        </select>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setCardPreview({
                                full_name: p.full_name,
                                trainer_number: p.trainer_number,
                                card_number: p.card_number,
                                main_specialization: p.main_specialization,
                                governorate: p.governorate,
                                accrediting_body: p.accrediting_body,
                                approved_at: p.approved_at,
                                status: p.status
                              })
                            }
                            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>عرض البطاقة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => copyVerifyLink(p.trainer_number)}
                            title="نسخ رابط التحقق الرسمي"
                            className="p-1.5 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100"
                          >
                            <Copy className="w-3.5 h-3.5" />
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
      )}

      {/* TAB 3: Email Dispatch Audit & Statistics */}
      {subTab === 'emails' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-950 font-display">توزيع الطلبات حسب التخصص الرئيسي</h3>
              <div className="space-y-2 text-xs">
                {Object.entries(stats.bySpecialization || {}).length === 0 ? (
                  <p className="text-slate-500">لا توجد بيانات تخصصات بعد.</p>
                ) : (
                  Object.entries(stats.bySpecialization)
                    .sort((a, b) => b[1] - a[1])
                    .map(([spec, count]) => (
                      <div key={spec} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                        <span className="text-slate-800 font-medium">{spec}</span>
                        <span className="font-mono-num font-bold text-blue-700">{count}</span>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-950 font-display">توزيع الطلبات حسب المحافظة</h3>
              <div className="space-y-2 text-xs max-h-64 overflow-y-auto">
                {Object.entries(stats.byGovernorate || {}).length === 0 ? (
                  <p className="text-slate-500">لا توجد بيانات محافظات بعد.</p>
                ) : (
                  Object.entries(stats.byGovernorate)
                    .sort((a, b) => b[1] - a[1])
                    .map(([gov, count]) => (
                      <div key={gov} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                        <span className="text-slate-800 font-medium">{gov}</span>
                        <span className="font-mono-num font-bold text-slate-900">{count}</span>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-950 font-display">سجل رسائل البريد الإلكتروني التلقائية للمدربين</h3>
              <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md ${stats.smtpConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                {stats.smtpConfigured ? 'SMTP مفعّل' : 'SMTP غير مضبوط (وضع الأرشفة في السجل)'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="p-3 font-semibold">التاريخ</th>
                    <th className="p-3 font-semibold">المستلم</th>
                    <th className="p-3 font-semibold">الموضوع</th>
                    <th className="p-3 font-semibold">المرجع</th>
                    <th className="p-3 font-semibold">حالة الإرسال</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {emailLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-500">
                        لا توجد رسائل مسجلة بعد.
                      </td>
                    </tr>
                  ) : (
                    emailLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono-num text-[11px] text-slate-600 whitespace-nowrap">{log.created_at}</td>
                        <td className="p-3 font-mono-num text-slate-800">{log.recipient_email}</td>
                        <td className="p-3 font-medium text-slate-900">{log.subject}</td>
                        <td className="p-3 font-mono-num text-slate-700">{log.related_ref}</td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              log.delivery_status === 'sent'
                                ? 'bg-emerald-100 text-emerald-800'
                                : log.delivery_status === 'failed'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {log.delivery_status === 'sent'
                              ? 'تم الإرسال'
                              : log.delivery_status === 'failed'
                                ? 'فشل الإرسال'
                                : 'مسجل بالسجل'}
                          </span>
                          {log.error_message && <p className="text-[10px] text-rose-600 mt-0.5">{log.error_message}</p>}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DETAIL & DECISION MODAL */}
      {(selectedApp || detailLoading) && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="bg-slate-950 text-white px-5 py-4 flex items-center justify-between gap-4 shrink-0">
              <div>
                <p className="text-xs text-cyan-400 font-mono-num">{selectedApp?.application_number || '...'}</p>
                <h2 className="text-base sm:text-lg font-bold font-display">
                  {detailLoading ? 'جارٍ تحميل ملف المتقدم...' : `ملف مراجعة المدرب: ${selectedApp?.full_name}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedApp && !detailLoading && (
              <div className="flex-1 overflow-y-auto p-5 space-y-6 text-xs">
                {/* Approval badge if already accredited */}
                {selectedApp.trainer_number && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                      <div>
                        <p className="font-bold text-emerald-950">
                          مدرب معتمد برقم <span className="font-mono-num">{selectedApp.trainer_number}</span>
                        </p>
                        <p className="text-[11px] text-emerald-800">
                          رقم البطاقة الإلكترونية: <span className="font-mono-num font-semibold">{selectedApp.card_number}</span> — جهة الاعتماد: {selectedApp.accrediting_body || DEFAULT_ACCREDITING_BODY}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCardPreview({
                          full_name: selectedApp.full_name,
                          trainer_number: selectedApp.trainer_number || '',
                          card_number: selectedApp.card_number || '',
                          main_specialization: selectedApp.main_specialization,
                          governorate: selectedApp.governorate,
                          accrediting_body: selectedApp.accrediting_body || DEFAULT_ACCREDITING_BODY,
                          approved_at: selectedApp.reviewed_at,
                          status: 'approved'
                        })
                      }
                      className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold inline-flex items-center gap-1.5"
                    >
                      <QrCode className="w-4 h-4" />
                      <span>معاينة البطاقة الإلكترونية</span>
                    </button>
                  </div>
                )}

                {/* Complete 37-Field Data Display */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-slate-50">
                    <h3 className="font-bold text-sm text-slate-950 border-b border-slate-200 pb-2">البيانات الشخصية والأكاديمية</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <p><strong>1. الاسم الكامل:</strong> {selectedApp.full_name}</p>
                      <p><strong>2. تاريخ الميلاد:</strong> <span className="font-mono-num">{selectedApp.birth_date}</span></p>
                      <p><strong>3. الرقم القومي:</strong> <span className="font-mono-num">{selectedApp.national_id_number}</span></p>
                      <p><strong>4. المحافظة:</strong> {selectedApp.governorate}</p>
                      <p className="sm:col-span-2"><strong>5. العنوان بالتفصيل:</strong> {selectedApp.address}</p>
                      <p><strong>6. رقم الهاتف:</strong> <span className="font-mono-num" dir="ltr">{selectedApp.phone}</span></p>
                      <p><strong>7. رقم واتساب:</strong> <span className="font-mono-num" dir="ltr">{selectedApp.whatsapp}</span></p>
                      <p className="sm:col-span-2"><strong>8. البريد الإلكتروني:</strong> {selectedApp.email}</p>
                      <p><strong>9. المؤهل الدراسي:</strong> {selectedApp.qualification}</p>
                      <p><strong>10. التخصص الدراسي:</strong> {selectedApp.academic_specialization}</p>
                      <p><strong>11. الجامعة / المؤسسة:</strong> {selectedApp.university_institution}</p>
                      <p><strong>12. الدرجة العلمية:</strong> {selectedApp.academic_degree}</p>
                      <p className="sm:col-span-2"><strong>13. الوظيفة الحالية:</strong> {selectedApp.current_job}</p>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-slate-50">
                    <h3 className="font-bold text-sm text-slate-950 border-b border-slate-200 pb-2">الخبرة والتخصص التدريبي</h3>
                    <div className="space-y-2">
                      <p><strong>14. التخصص التدريبي الرئيسي:</strong> {selectedApp.main_specialization}</p>
                      <p>
                        <strong>15. التخصصات التدريبية الإضافية:</strong>{' '}
                        {selectedApp.additional_specializations?.length
                          ? selectedApp.additional_specializations.join('، ')
                          : 'لا يوجد'}
                      </p>
                      <p><strong>16. سنوات الخبرة:</strong> {selectedApp.years_of_experience}</p>
                      <p><strong>17. سبق العمل كمدرب:</strong> {selectedApp.worked_as_trainer_before}</p>
                      <p><strong>18. الجهات أو المنصات السابقة:</strong> {selectedApp.previous_training_entities || '—'}</p>
                      <p><strong>19. الفئات العمرية المستهدفة:</strong> {selectedApp.target_age_groups || '—'}</p>
                      <p><strong>20. عدد المتدربين السابقين:</strong> {selectedApp.trainees_count || '—'}</p>
                      <p><strong>21. نبذة عن الخبرة التدريبية:</strong> {selectedApp.training_experience_desc}</p>
                      <p><strong>22. شهادة TOT:</strong> {selectedApp.has_tot_certificate} | <strong>23. شهادات مهنية:</strong> {selectedApp.has_professional_certs}</p>
                    </div>
                  </div>
                </div>

                {/* Proposed Training Program + Private Attachments */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                    <h3 className="font-bold text-sm text-slate-950 border-b border-slate-200 pb-2">مقترح البرنامج التدريبي (29–34)</h3>
                    <p><strong>29. عنوان البرنامج المقترح:</strong> {selectedApp.proposed_program_title}</p>
                    <p><strong>30. وصف البرنامج ومحاوره:</strong> {selectedApp.proposed_program_desc}</p>
                    <p><strong>31. الأهداف التدريبية:</strong> {selectedApp.training_objectives}</p>
                    <div className="flex flex-wrap gap-4 pt-1">
                      <p><strong>32. الساعات المقترحة:</strong> {selectedApp.proposed_hours}</p>
                      <p><strong>33. الفئة المستهدفة:</strong> {selectedApp.program_target_audience}</p>
                      <p><strong>34. أسلوب التدريب:</strong> {selectedApp.delivery_mode}</p>
                    </div>
                    <p className="pt-1 text-[11px] text-slate-600">
                      <strong>موافقة الدليل العام (37):</strong> {selectedApp.directory_consent ? 'نعم (وافق على الظهور عند الاعتماد)' : 'لا (يفضل الخصوصية)'}
                    </p>
                  </div>

                  {/* Private Uploaded Documents */}
                  <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-3">
                    <h3 className="font-bold text-sm text-slate-950 border-b border-blue-100 pb-2 flex items-center justify-between">
                      <span>المستندات والمرفقات الخاصة (24–28)</span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 bg-blue-100 text-blue-800 rounded">محمية ومقصورة على الإدارة</span>
                    </h3>
                    <div className="space-y-2">
                      {[
                        { label: '24. السيرة الذاتية (CV)', url: selectedApp.cv_file_url },
                        { label: '25. صورة المؤهل الدراسي', url: selectedApp.qualification_file_url },
                        { label: '27. شهادة تدريب المدربين (TOT)', url: selectedApp.tot_certificate_url },
                        ...(selectedApp.certificates_urls || []).map((u, idx) => ({
                          label: `26. شهادة تدريبية / مهنية (${idx + 1})`,
                          url: u
                        }))
                      ]
                        .filter((item) => Boolean(item.url))
                        .map((item, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                            <span className="font-semibold text-slate-800">{item.label}</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={fileLoading}
                                onClick={() => void handleOpenSecureFile(item.url, item.label, false)}
                                className="px-2.5 py-1 bg-slate-900 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" /> عرض
                              </button>
                              <button
                                type="button"
                                disabled={fileLoading}
                                onClick={() => void handleOpenSecureFile(item.url, item.label, true)}
                                className="px-2.5 py-1 border border-slate-300 bg-white text-slate-700 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Download className="w-3 h-3" /> تنزيل
                              </button>
                            </div>
                          </div>
                        ))}
                      {selectedApp.portfolio_url && (
                        <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                          <span className="font-semibold text-slate-800">28. رابط نماذج الأعمال</span>
                          <a
                            href={selectedApp.portfolio_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 bg-blue-700 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            فتح الرابط <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Review, Interview Notes & Accreditation Decision Panel */}
                <div className="border-2 border-slate-900 rounded-2xl p-4 sm:p-5 bg-slate-50 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-950 font-display flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-blue-700" />
                      <span>قرار لجنة الاعتماد والتدريب والتقييم الفني</span>
                    </h3>
                    {selectedApp.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={decisionSaving}
                        onClick={() => void submitStatusUpdate('approved')}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>اعتماد المدرب الآن وإصدار البطاقة الإلكترونية</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">حالة الطلب</label>
                      <select
                        value={decisionForm.status}
                        onChange={(e) => setDecisionForm({ ...decisionForm, status: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        {STATUS_OPTIONS.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">درجة التقييم الفني (مثال: 90/100)</label>
                      <input
                        value={decisionForm.evaluation_score}
                        onChange={(e) => setDecisionForm({ ...decisionForm, evaluation_score: e.target.value })}
                        placeholder="مثال: 92 / 100"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">جهة الاعتماد الرسمية</label>
                      <input
                        value={decisionForm.accrediting_body}
                        onChange={(e) => setDecisionForm({ ...decisionForm, accrediting_body: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">ملاحظات المقابلة / التقييم الفني</label>
                      <textarea
                        rows={2}
                        value={decisionForm.interview_notes}
                        onChange={(e) => setDecisionForm({ ...decisionForm, interview_notes: e.target.value })}
                        placeholder="تفاصيل المقابلة أو تقييم الأداء التدريبي..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">ملاحظات الإدارة (تُرسل في البريد عند تغيير الحالة)</label>
                      <textarea
                        rows={2}
                        value={decisionForm.admin_notes}
                        onChange={(e) => setDecisionForm({ ...decisionForm, admin_notes: e.target.value })}
                        placeholder="أسباب القرار أو المستندات المطلوب استكمالها..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={decisionForm.send_notification_email}
                          onChange={(e) => setDecisionForm({ ...decisionForm, send_notification_email: e.target.checked })}
                        />
                        <span>إرسال إشعار بريد إلكتروني تلقائي للمتقدم</span>
                      </label>
                      {selectedApp.directory_consent === 1 && (
                        <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={decisionForm.is_listed_in_directory}
                            onChange={(e) => setDecisionForm({ ...decisionForm, is_listed_in_directory: e.target.checked })}
                          />
                          <span>إدراج في دليل المدربين العام بعد الاعتماد</span>
                        </label>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={decisionSaving}
                      onClick={() => void submitStatusUpdate()}
                      className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold disabled:opacity-60"
                    >
                      {decisionSaving ? 'جارٍ الحفظ والإرسال...' : 'حفظ القرار والتحديث'}
                    </button>
                  </div>
                </div>

                {/* History Logs */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                    <h4 className="font-bold text-slate-900">سجل مراحل المراجعة ({selectedLogs.length})</h4>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {selectedLogs.map((lg) => (
                        <div key={lg.id} className="p-2 bg-slate-50 rounded-lg border border-slate-100 text-[11px]">
                          <p className="font-bold text-slate-900">
                            {lg.old_status ? `${getStatusMeta(lg.old_status).label} ← ` : ''}
                            {getStatusMeta(lg.new_status).label}
                          </p>
                          {lg.notes && <p className="text-slate-700 mt-0.5">{lg.notes}</p>}
                          <p className="text-[10px] text-slate-500 mt-0.5 font-mono-num">
                            {lg.actor_email} · {lg.created_at}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                    <h4 className="font-bold text-slate-900">إشعارات البريد الخاصة بالطلب ({selectedEmails.length})</h4>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {selectedEmails.length === 0 ? (
                        <p className="text-slate-500">لم تُرسل رسائل لهذا الطلب بعد.</p>
                      ) : (
                        selectedEmails.map((em) => (
                          <div key={em.id} className="p-2 bg-slate-50 rounded-lg border border-slate-100 text-[11px]">
                            <p className="font-bold text-slate-900">{em.subject}</p>
                            <p className="text-slate-600">{em.recipient_email} — {em.delivery_status}</p>
                            <p className="text-[10px] text-slate-500 font-mono-num">{em.created_at}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRIVATE DOCUMENT PREVIEW MODAL */}
      {filePreview && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold">{filePreview.title}</p>
                <p className="text-[11px] text-slate-300 font-mono-num">{filePreview.filename}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={filePreview.blobUrl}
                  download={filePreview.filename}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> تنزيل الملف
                </a>
                <button
                  type="button"
                  onClick={closeFilePreview}
                  className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 overflow-auto flex items-center justify-center p-3">
              {filePreview.mimeType.startsWith('image/') ? (
                <img src={filePreview.blobUrl} alt={filePreview.title} className="max-w-full max-h-full object-contain rounded-lg shadow" />
              ) : (
                <iframe src={filePreview.blobUrl} title={filePreview.title} className="w-full h-full rounded-lg border border-slate-300 bg-white" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ELECTRONIC CERTIFIED TRAINER CARD PREVIEW MODAL */}
      {cardPreview && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0a192f] text-white p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-cyan-400 text-xs font-bold">
                    <GraduationCap className="w-4 h-4" />
                    <span>بطاقة مدرب معتمد إلكترونية</span>
                  </div>
                  <h3 className="text-xl font-bold font-display">{cardPreview.full_name}</h3>
                  <p className="text-xs text-sky-200">{cardPreview.main_specialization}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCardPreview(null)}
                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-white/5 border border-white/10 rounded-xl p-3.5 text-xs">
                <div>
                  <p className="text-slate-400 text-[10px]">رقم المدرب المعتمد</p>
                  <p className="font-mono-num font-bold text-cyan-300 text-sm">{cardPreview.trainer_number}</p>
                </div>
                <div>
                  <p className="text-slate-400 text-[10px]">رقم البطاقة</p>
                  <p className="font-mono-num font-bold text-white">{cardPreview.card_number}</p>
                </div>
                <div>
                  <p className="text-slate-400 text-[10px]">المحافظة</p>
                  <p className="font-semibold text-white">{cardPreview.governorate}</p>
                </div>
                <div>
                  <p className="text-slate-400 text-[10px]">الحالة</p>
                  <p className="font-bold text-emerald-400">{cardPreview.status === 'approved' ? 'معتمد وسارٍ' : cardPreview.status}</p>
                </div>
              </div>

              <div className="text-[11px] text-slate-300 border-t border-white/10 pt-3 flex items-start gap-2">
                <BookOpen className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <span>جهة الاعتماد: {cardPreview.accrediting_body}</span>
              </div>
            </div>

            <div className="p-4 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => copyVerifyLink(cardPreview.trainer_number)}
                className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>نسخ رابط التحقق (/verify?trainer=...)</span>
              </button>
              <button
                type="button"
                onClick={() => setCardPreview(null)}
                className="px-3.5 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700 hover:bg-white"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
