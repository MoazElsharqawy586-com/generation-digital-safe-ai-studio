import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  Award,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  CreditCard,
  Crown,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  KeyRound,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useFirebaseVault } from '../../context/FirebaseVaultContext';
import { exportCsv } from './adminHelpers';
import { apiFetch, extractApiError } from '../../lib/authFetch';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import { ElectronicCardView } from '../../components/ElectronicCardView';
import { SafeImage } from '../../components/SafeImage';
import { SmartFileUploader } from '../../components/SmartFileUploader';
import { ADMIN_STRUCTURE_ROLES, type CardDesign, type CardLogo, type JoinQuestion } from '../../types';

const EGYPT_GOVERNORATES_FILTER = [
  'القاهرة', 'الجيزة', 'الإسكندرية', 'الدقهلية', 'الشرقية', 'المنوفية', 'القليوبية',
  'البحيرة', 'الغربية', 'بور سعيد', 'دمياط', 'الإسماعيلية', 'السويس', 'كفر الشيخ',
  'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان',
  'البحر الأحمر', 'الوادي الجديد', 'مطروح', 'شمال سيناء', 'جنوب سيناء'
];

function getStatusBadge(status: string) {
  switch (status) {
    case 'new':
      return { label: 'جديد', cls: 'bg-blue-50 text-blue-800 border-blue-200' };
    case 'pending':
      return { label: 'قيد المراجعة', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'accepted':
      return { label: 'مقبول', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'rejected':
      return { label: 'مرفوض', cls: 'bg-red-50 text-red-800 border-red-200' };
    case 'needs_info':
      return { label: 'استكمال بيانات', cls: 'bg-purple-50 text-purple-800 border-purple-200' };
    default:
      return { label: status || 'قيد المراجعة', cls: 'bg-slate-50 text-slate-700 border-slate-200' };
  }
}

function getTrackBadge(status?: string, optedIn?: number | boolean) {
  switch (status) {
    case 'approved':
      return { label: 'مقبول', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'rejected':
      return { label: 'مرفوض', cls: 'bg-red-50 text-red-800 border-red-200' };
    case 'pending':
      return { label: 'قيد المراجعة', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    default:
      return optedIn
        ? { label: 'قيد المراجعة', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
        : { label: 'غير متقدم', cls: 'bg-slate-50 text-slate-500 border-slate-200' };
  }
}

export const AdminApplicationsTab: React.FC = () => {
  const { committees, refreshBootstrap, liveVersion } = useApp();
  const { scheduleAutoSync } = useFirebaseVault();
  const [apps, setApps] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [governorateFilter, setGovernorateFilter] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('');
  const [showArchivedApps, setShowArchivedApps] = useState(false);
  const [archiveTargetApp, setArchiveTargetApp] = useState<any>(null);
  const [archiveAppReason, setArchiveAppReason] = useState('');
  const [search, setSearch] = useState('');
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [reviewing, setReviewing] = useState<any>(null);
  const [printingApp, setPrintingApp] = useState<any>(null);
  const [idPhotoBlobs, setIdPhotoBlobs] = useState<{ front?: string; back?: string }>({});
  const [trainerCertBlob, setTrainerCertBlob] = useState<{ url: string; isPdf: boolean } | null>(null);
  const [reviewForm, setReviewForm] = useState({
    full_name: '',
    age: '',
    national_id_number: '',
    phone: '',
    whatsapp: '',
    email: '',
    governorate: '',
    area: '',
    qualification: '',
    university_school: '',
    major: '',
    graduation_year: '',
    preferred_committee_id: '',
    skills: '',
    experiences: '',
    reason: '',
    availability: '',
    about_yourself: '',
    about_initiative: '',
    learning_goals: '',
    commitment_level: '',
    previous_initiatives: '',
    conflict_handling: '',
    distinctive_qualities: '',
    inquiries_notes: '',
    wants_training_team: false,
    training_specialization: '',
    training_experience_years: '',
    trainer_request_status: 'none',
    trainer_review_notes: '',
    wants_admin_role: false,
    requested_admin_role: '',
    requested_admin_department: '',
    requested_admin_governorate: '',
    admin_leadership_experience: '',
    admin_skills_summary: '',
    admin_role_motivation: '',
    admin_role_request_status: 'none',
    approved_admin_role: '',
    status: 'accepted',
    assigned_committee_id: '',
    position_title: 'عضو عامل',
    admin_notes: '',
    issue_card: true
  });

  // Dynamic Join Questions Manager
  const [showQuestions, setShowQuestions] = useState(false);
  const [questions, setQuestions] = useState<JoinQuestion[]>([]);
  const [editingQ, setEditingQ] = useState<JoinQuestion | null>(null);
  const [qForm, setQForm] = useState({ question_ar: '', question_en: '', field_type: 'text', optionsText: '', is_required: false });

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 3000);
  };

  const flashError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 5500);
  };

  const load = async (): Promise<boolean> => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (governorateFilter) qs.set('governorate', governorateFilter);
      if (committeeFilter) qs.set('committee_id', committeeFilter);
      if (search) qs.set('search', search);
      if (showArchivedApps) qs.set('archived', '1');
      const r = await apiFetch(`/api/admin/applications?${qs}`);
      if (!r.ok) {
        flashError(await extractApiError(r, 'تعذر تحميل طلبات الانضمام'));
        return false;
      }
      const d = await r.json();
      setApps(Array.isArray(d) ? d : []);
      return true;
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء تحميل الطلبات');
      return false;
    }
  };

  const loadQuestions = async (): Promise<boolean> => {
    try {
      const r = await apiFetch('/api/admin/join-questions');
      if (!r.ok) {
        flashError(await extractApiError(r, 'تعذر تحميل أسئلة الانضمام'));
        return false;
      }
      const d = await r.json();
      setQuestions(Array.isArray(d) ? d : []);
      return true;
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء تحميل الأسئلة');
      return false;
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter, governorateFilter, committeeFilter, showArchivedApps]);

  useEffect(() => {
    loadQuestions();
  }, []);

  useEffect(() => {
    if (liveVersion > 0 && !reviewing && !editingQ) {
      void load();
      void loadQuestions();
    }
  }, [liveVersion]);

  // Securely fetch protected National ID photos and Trainer Certificate via authenticated apiFetch when viewing/printing
  useEffect(() => {
    let active = true;
    const target = reviewing || printingApp;
    const createdUrls: string[] = [];
    setIdPhotoBlobs({});
    setTrainerCertBlob(null);
    if (!target) return;

    const loadSide = async (side: 'front' | 'back', rawUrl?: string) => {
      if (!rawUrl) return;
      try {
        const endpoint = `/api/admin/applications/${target.id}/id-photo/${side}`;
        const res = await apiFetch(endpoint);
        if (!res.ok) return;
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        createdUrls.push(objUrl);
        if (active) {
          setIdPhotoBlobs((prev) => ({ ...prev, [side]: objUrl }));
        }
      } catch {
        // Ignore if unavailable
      }
    };

    const loadTrainerCert = async (rawUrl?: string) => {
      if (!rawUrl) return;
      try {
        const res = await apiFetch(`/api/admin/applications/${target.id}/trainer-certificate`);
        if (!res.ok) return;
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        createdUrls.push(objUrl);
        if (active) {
          const isPdf = blob.type === 'application/pdf' || rawUrl.toLowerCase().endsWith('.pdf');
          setTrainerCertBlob({ url: objUrl, isPdf });
        }
      } catch {
        // Ignore if unavailable
      }
    };

    void loadSide('front', target.national_id_front_url);
    void loadSide('back', target.national_id_back_url);
    void loadTrainerCert(target.trainer_certificate_url);

    return () => {
      active = false;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [reviewing?.id, printingApp?.id]);

  const handleExportXlsx = async () => {
    setExportingXlsx(true);
    try {
      const res = await apiFetch('/api/admin/applications/export-xlsx');
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر تصدير ملف Excel'));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `طلبات-انضمام-جيل-رقمي-آمن-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash('تم تصدير جميع المتقدمين إلى ملف Excel بنجاح ✓');
    } catch {
      flashError('حدث خطأ أثناء تحميل ملف Excel');
    } finally {
      setExportingXlsx(false);
    }
  };

  const openReviewModal = (a: any) => {
    setReviewing(a);
    setReviewForm({
      full_name: a.full_name || '',
      age: a.age || '',
      national_id_number: a.national_id_number || '',
      phone: a.phone || '',
      whatsapp: a.whatsapp || '',
      email: a.email || '',
      governorate: a.governorate || '',
      area: a.area || '',
      qualification: a.qualification || '',
      university_school: a.university_school || '',
      major: a.major || '',
      graduation_year: a.graduation_year || '',
      preferred_committee_id: String(a.preferred_committee_id || ''),
      skills: a.skills || '',
      experiences: a.experiences || '',
      reason: a.reason || '',
      availability: a.availability || '',
      about_yourself: a.about_yourself || '',
      about_initiative: a.about_initiative || '',
      learning_goals: a.learning_goals || '',
      commitment_level: a.commitment_level || '',
      previous_initiatives: a.previous_initiatives || '',
      conflict_handling: a.conflict_handling || '',
      distinctive_qualities: a.distinctive_qualities || '',
      inquiries_notes: a.inquiries_notes || '',
      wants_training_team: Boolean(a.wants_training_team),
      training_specialization: a.training_specialization || '',
      training_experience_years: a.training_experience_years || '',
      trainer_request_status: a.trainer_request_status || (a.wants_training_team ? 'pending' : 'none'),
      trainer_review_notes: a.trainer_review_notes || '',
      wants_admin_role: Boolean(a.wants_admin_role),
      requested_admin_role: a.requested_admin_role || '',
      requested_admin_department: a.requested_admin_department || '',
      requested_admin_governorate: a.requested_admin_governorate || '',
      admin_leadership_experience: a.admin_leadership_experience || '',
      admin_skills_summary: a.admin_skills_summary || '',
      admin_role_motivation: a.admin_role_motivation || '',
      admin_role_request_status: a.admin_role_request_status || (a.wants_admin_role ? 'pending' : 'none'),
      approved_admin_role: a.approved_admin_role || '',
      status: a.status || 'pending',
      assigned_committee_id: String(a.assigned_committee_id || a.preferred_committee_id || ''),
      position_title: a.approved_admin_role || 'عضو عامل',
      admin_notes: a.admin_notes || '',
      issue_card: true
    });
  };

  const handlePrintApplicant = (appItem: any) => {
    setPrintingApp(appItem);
    setTimeout(() => {
      window.print();
    }, 250);
  };

  const saveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = qForm.optionsText
      .split(/[\n,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const url = editingQ ? `/api/admin/join-questions/${editingQ.id}` : '/api/admin/join-questions';
      const res = await apiFetch(url, {
        method: editingQ ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question_ar: qForm.question_ar,
          question_en: qForm.question_en,
          field_type: qForm.field_type,
          options,
          is_required: qForm.is_required ? 1 : 0,
          is_active: editingQ ? editingQ.is_active : 1,
          sort_order: editingQ ? editingQ.sort_order : questions.length + 1
        })
      });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر حفظ السؤال'));
        return;
      }
      const wasEditing = Boolean(editingQ);
      setEditingQ(null);
      setQForm({ question_ar: '', question_en: '', field_type: 'text', optionsText: '', is_required: false });
      await loadQuestions();
      await refreshBootstrap();
      flash(wasEditing ? 'تم تعديل وحفظ السؤال بنجاح ✓' : 'تمت إضافة وحفظ السؤال الجديد بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء حفظ السؤال');
    }
  };

  const toggleQuestion = async (q: JoinQuestion, patch: Partial<JoinQuestion>) => {
    try {
      const res = await apiFetch(`/api/admin/join-questions/${q.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر تحديث حالة السؤال'));
        return;
      }
      await loadQuestions();
      await refreshBootstrap();
      flash('تم حفظ حالة السؤال ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم');
    }
  };

  const deleteQuestion = async (id: number) => {
    try {
      const res = await apiFetch(`/api/admin/join-questions/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر حذف السؤال'));
        return;
      }
      await loadQuestions();
      await refreshBootstrap();
      flash('تم حذف السؤال بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم');
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    try {
      const res = await apiFetch(`/api/admin/applications/${reviewing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reviewForm)
      });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر حفظ مراجعة الطلب'));
        return;
      }
      setReviewing(null);
      await load();
      await refreshBootstrap();
      scheduleAutoSync();
      flash('تم حفظ تعديل البيانات والقرار بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء حفظ مراجعة الطلب');
    }
  };

  const confirmArchiveApp = async () => {
    if (!archiveTargetApp) return;
    try {
      const res = await apiFetch(`/api/admin/applications/${archiveTargetApp.id}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: archiveAppReason.trim() })
      });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر أرشفة الطلب'));
        return;
      }
      setArchiveTargetApp(null);
      setArchiveAppReason('');
      await load();
      scheduleAutoSync();
      flash('تمت أرشفة الطلب بنجاح مع الحفاظ على كافة بياناته ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء أرشفة الطلب');
    }
  };

  const restoreApp = async (id: number) => {
    try {
      const res = await apiFetch(`/api/admin/applications/${id}/restore`, { method: 'POST' });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر استعادة الطلب من الأرشيف'));
        return;
      }
      await load();
      scheduleAutoSync();
      flash('تمت استعادة الطلب من الأرشيف بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء استعادة الطلب');
    }
  };

  const renderCustomAnswers = (jsonStr?: string) => {
    if (!jsonStr) return null;
    try {
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed)) {
        const items = parsed.filter((item) => item && String(item.answer || '').trim() !== '');
        if (items.length === 0) return null;
        return (
          <div className="pt-2 border-t border-slate-200 space-y-1">
            <p className="font-bold text-slate-900">إجابات الأسئلة الإضافية:</p>
            {items.map((item, idx) => (
              <p key={idx}>
                <strong>{item.question_ar || `سؤال #${item.question_id}`}:</strong> {String(item.answer)}
              </p>
            ))}
          </div>
        );
      }
      const entries = Object.entries(parsed || {}).filter(([, val]) => String(val || '').trim() !== '');
      if (entries.length === 0) return null;
      return (
        <div className="pt-2 border-t border-slate-200 space-y-1">
          <p className="font-bold text-slate-900">إجابات الأسئلة الإضافية:</p>
          {entries.map(([qId, answer]) => {
            const qObj = questions.find((x) => String(x.id) === String(qId));
            return (
              <p key={qId}>
                <strong>{qObj ? qObj.question_ar : `سؤال #${qId}`}:</strong> {String(answer)}
              </p>
            );
          })}
        </div>
      );
    } catch {
      return null;
    }
  };

  const availableGovernorates = Array.from(
    new Set([
      ...EGYPT_GOVERNORATES_FILTER,
      ...apps.map((a) => String(a.governorate || '').trim()).filter(Boolean)
    ])
  );

  const summaryCounts = {
    total: apps.length,
    newCount: apps.filter((a) => a.status === 'new').length,
    pendingCount: apps.filter((a) => a.status === 'pending' || a.status === 'needs_info').length,
    acceptedCount: apps.filter((a) => a.status === 'accepted').length,
    rejectedCount: apps.filter((a) => a.status === 'rejected').length
  };

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
      <AdminSectionSaveBar
        sectionName="إدارة طلبات الانضمام"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          const [aOk, qOk] = await Promise.all([load(), loadQuestions()]);
          await refreshBootstrap();
          if (aOk && qOk) flash('تم حفظ ومزامنة طلبات الانضمام والأسئلة بنجاح ✓');
          return aOk && qOk;
        }}
      />

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <p className="text-[11px] text-slate-500">إجمالي المعروض</p>
          <p className="text-xl font-extrabold font-mono-num text-slate-900">{summaryCounts.total}</p>
        </div>
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3">
          <p className="text-[11px] text-blue-700">جديد</p>
          <p className="text-xl font-extrabold font-mono-num text-blue-800">{summaryCounts.newCount}</p>
        </div>
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
          <p className="text-[11px] text-amber-800">قيد المراجعة</p>
          <p className="text-xl font-extrabold font-mono-num text-amber-900">{summaryCounts.pendingCount}</p>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
          <p className="text-[11px] text-emerald-700">مقبول</p>
          <p className="text-xl font-extrabold font-mono-num text-emerald-800">{summaryCounts.acceptedCount}</p>
        </div>
        <div className="bg-red-50/70 border border-red-200 rounded-xl p-3">
          <p className="text-[11px] text-red-700">مرفوض</p>
          <p className="text-xl font-extrabold font-mono-num text-red-800">{summaryCounts.rejectedCount}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void load(); } }}
            placeholder="بحث بالاسم، الرقم القومي، الهاتف، رقم الطلب..."
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg w-64"
          />
          <button type="button" onClick={load} className="px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg inline-flex items-center gap-1">
            <Search className="w-3.5 h-3.5" /> بحث
          </button>
          <select value={governorateFilter} onChange={(e) => setGovernorateFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
            <option value="">كل المحافظات</option>
            {availableGovernorates.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
            <option value="">كل اللجان</option>
            {committees.map((c) => (
              <option key={c.id} value={c.id}>{c.name_ar}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
            <option value="">جميع الحالات</option>
            <option value="new">جديد</option>
            <option value="pending">قيد المراجعة</option>
            <option value="accepted">مقبول</option>
            <option value="rejected">مرفوض</option>
            <option value="needs_info">استكمال بيانات</option>
          </select>
          <button
            type="button"
            onClick={() => setShowArchivedApps((v) => !v)}
            className={`px-3 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 border ${
              showArchivedApps
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{showArchivedApps ? 'إخفاء الأرشيف' : 'عرض الأرشيف'}</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingXlsx}
            onClick={handleExportXlsx}
            className="px-3.5 py-2 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exportingXlsx ? 'جارٍ إنشاء Excel...' : 'تصدير جميع المتقدمين إلى Excel'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowQuestions((s) => !s)}
            className={`px-3 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 border ${
              showQuestions ? 'bg-blue-700 text-white border-blue-700' : 'border-blue-300 text-blue-800 bg-blue-50 hover:bg-blue-100'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" /> الأسئلة الإضافية ({questions.length})
          </button>
        </div>
      </div>

      {/* Dynamic Join Form Questions Panel */}
      {showQuestions && (
        <div className="bg-white border border-blue-200 rounded-2xl p-5 space-y-5 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-950 font-display">أسئلة استمارة الانضمام الإضافية</h3>
              <p className="text-slate-500 mt-0.5">تظهر هذه الأسئلة مباشرة للراغبين في الانضمام بصفحة التطوع وتصل إجاباتهم مع الطلب.</p>
            </div>
            <button type="button" onClick={() => setShowQuestions(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={saveQuestion} className="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <input
              required
              placeholder="نص السؤال بالعربية *"
              value={qForm.question_ar}
              onChange={(e) => setQForm({ ...qForm, question_ar: e.target.value })}
              className="sm:col-span-5 px-3 py-2 border border-slate-300 rounded-lg bg-white"
            />
            <select
              value={qForm.field_type}
              onChange={(e) => setQForm({ ...qForm, field_type: e.target.value })}
              className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="text">إجابة نصية قصيرة</option>
              <option value="textarea">فقرة نصية طويلة</option>
              <option value="select">قائمة اختيارات (Select)</option>
              <option value="radio">اختيار من متعدد (Radio)</option>
              <option value="yes_no">نعم / لا</option>
              <option value="number">رقم</option>
            </select>
            <label className="sm:col-span-2 flex items-center gap-1.5 font-semibold text-slate-700 px-2">
              <input
                type="checkbox"
                checked={qForm.is_required}
                onChange={(e) => setQForm({ ...qForm, is_required: e.target.checked })}
              />
              <span>سؤال إجباري</span>
            </label>
            <button type="submit" className="sm:col-span-2 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1">
              <Save className="w-3.5 h-3.5" /> {editingQ ? 'حفظ التعديل' : 'حفظ وإضافة السؤال'}
            </button>
            {editingQ && (
              <button
                type="button"
                onClick={() => {
                  setEditingQ(null);
                  setQForm({ question_ar: '', question_en: '', field_type: 'text', optionsText: '', is_required: false });
                }}
                className="sm:col-span-12 px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-700 font-semibold w-fit"
              >
                إلغاء تعديل السؤال
              </button>
            )}
            {(qForm.field_type === 'select' || qForm.field_type === 'radio') && (
              <input
                placeholder="الخيارات مفصولة بفاصلة (مثال: مبتدئ، متوسط، متقدم)"
                value={qForm.optionsText}
                onChange={(e) => setQForm({ ...qForm, optionsText: e.target.value })}
                className="sm:col-span-12 px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
            )}
          </form>

          <div className="divide-y divide-slate-100">
            {questions.length === 0 ? (
              <p className="py-4 text-center text-slate-500">لا توجد أسئلة إضافية مضافة بعد.</p>
            ) : (
              questions.map((q) => (
                <div key={q.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900">
                      {q.question_ar}{' '}
                      {q.is_required ? <span className="text-red-600">*</span> : null}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      النوع: {q.field_type} {q.options_json && q.options_json !== '[]' ? `· الخيارات: ${q.options_json}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(q.is_active)}
                        onChange={(e) => toggleQuestion(q, { is_active: e.target.checked ? 1 : 0 })}
                      />
                      <span>مفعل</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(q.is_required)}
                        onChange={(e) => toggleQuestion(q, { is_required: e.target.checked ? 1 : 0 })}
                      />
                      <span>إجباري</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        let parsedOpts: string[] = [];
                        try {
                          const p = JSON.parse(q.options_json || '[]');
                          if (Array.isArray(p)) parsedOpts = p;
                        } catch {
                          parsedOpts = [];
                        }
                        setEditingQ(q);
                        setQForm({
                          question_ar: q.question_ar || '',
                          question_en: q.question_en || '',
                          field_type: q.field_type || 'text',
                          optionsText: parsedOpts.join('، '),
                          is_required: Boolean(q.is_required)
                        });
                      }}
                      className="text-blue-700 font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> تعديل
                    </button>
                    <button type="button" onClick={() => deleteQuestion(q.id)} className="p-1 text-red-600 hover:bg-red-50 rounded">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-3 px-3 text-start">رقم الطلب / التاريخ</th>
              <th className="py-3 px-3 text-start">الاسم الرباعي / القومي</th>
              <th className="py-3 px-3 text-start">الهاتف / الواتساب / البريد</th>
              <th className="py-3 px-3 text-start">المحافظة / الدراسة</th>
              <th className="py-3 px-3 text-start">اللجنة المختارة</th>
              <th className="py-3 px-3 text-start">الحالة</th>
              <th className="py-3 px-3 text-start">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {apps.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">لا توجد طلبات مطابقة</td>
              </tr>
            ) : (
              apps.map((a) => {
                const st = getStatusBadge(a.status);
                return (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <p className="font-mono-num font-bold text-blue-700">{a.application_number}</p>
                      <p className="text-[11px] font-mono-num text-slate-500">{String(a.created_at || '').slice(0, 16)}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900">{a.full_name} {a.age ? `(${a.age} سنة)` : ''}</p>
                      <p className="text-[11px] font-mono-num text-slate-500">{a.national_id_number || '—'}</p>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">
                      {a.phone}{a.whatsapp && a.whatsapp !== a.phone ? ` / ${a.whatsapp}` : ''}
                      <br />{a.email}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      <p>{a.governorate || '—'}</p>
                      <p className="text-[11px] text-slate-500">{a.university_school || ''}</p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      <p>{a.assigned_committee_name || a.preferred_committee_name || '-'}</p>
                      {(Boolean(a.wants_training_team) || Boolean(a.wants_admin_role)) && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {Boolean(a.wants_training_team) && (
                            <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold border ${getTrackBadge(a.trainer_request_status, true).cls}`}>
                              مدرب: {getTrackBadge(a.trainer_request_status, true).label}
                            </span>
                          )}
                          {Boolean(a.wants_admin_role) && (
                            <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold border ${getTrackBadge(a.admin_role_request_status, true).cls}`}>
                              {a.requested_admin_role || 'طلب إداري'}: {getTrackBadge(a.admin_role_request_status, true).label}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${st.cls}`}>
                          {st.label}
                        </span>
                        {Boolean(a.is_archived) && (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-50 text-amber-800 border-amber-200">
                            مؤرشف
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openReviewModal(a)}
                          className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded-md font-semibold inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" /> التفاصيل والمراجعة
                        </button>
                        <button
                          type="button"
                          title="طباعة بيانات المتقدم"
                          onClick={() => handlePrintApplicant(a)}
                          className="p-1.5 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-md"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {Boolean(a.is_archived) ? (
                          <button
                            type="button"
                            onClick={() => void restoreApp(a.id)}
                            title="استعادة الطلب من الأرشيف"
                            className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                          >
                            <ArchiveRestore className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setArchiveTargetApp(a);
                              setArchiveAppReason('');
                            }}
                            title="أرشفة الطلب بدلًا من الحذف النهائي"
                            className="p-1.5 text-amber-700 hover:bg-amber-50 border border-amber-200 rounded-md"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {archiveTargetApp && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold font-display text-slate-950">تأكيد أرشفة الطلب</h3>
              <button type="button" onClick={() => setArchiveTargetApp(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <p className="text-slate-700 leading-relaxed">
              الحذف النهائي لطلبات الانضمام معطّل لحماية البيانات. سيتم نقل طلب{' '}
              <strong>{archiveTargetApp.full_name}</strong> ({archiveTargetApp.application_number}) إلى الأرشيف مع إمكانية استعادته في أي وقت.
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">سبب الأرشفة (اختياري)</label>
              <input
                value={archiveAppReason}
                onChange={(e) => setArchiveAppReason(e.target.value)}
                placeholder="مثال: طلب مكرر / مؤجل..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveTargetApp(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void confirmArchiveApp()}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold inline-flex items-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5" /> تأكيد الأرشفة
              </button>
            </div>
          </div>
        </div>
      )}

      {reviewing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 space-y-5 border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold font-display text-slate-950">بيانات ومراجعة طلب الانضمام: {reviewing.full_name}</h3>
                <p className="text-xs text-slate-500 font-mono-num">
                  رقم الطلب: {reviewing.application_number} · تاريخ التقديم: {reviewing.created_at}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePrintApplicant(reviewing)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 text-slate-800 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> طباعة بيانات المتقدم
                </button>
                <button type="button" onClick={() => setReviewing(null)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
            </div>

            {/* Full 20-Question Structured Readout + Protected ID Photos */}
            <div className="bg-slate-50 rounded-xl p-4 text-xs space-y-3 text-slate-800 border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <p><strong>الاسم الرباعي:</strong> {reviewing.full_name}</p>
                <p><strong>السن:</strong> <span className="font-mono-num">{reviewing.age || '—'}</span></p>
                <p><strong>الرقم القومي:</strong> <span className="font-mono-num">{reviewing.national_id_number || '—'}</span></p>
                <p><strong>الهاتف:</strong> <span className="font-mono-num">{reviewing.phone}</span></p>
                <p><strong>الواتساب:</strong> <span className="font-mono-num">{reviewing.whatsapp || '—'}</span></p>
                <p><strong>البريد الإلكتروني:</strong> {reviewing.email}</p>
                <p><strong>المحافظة:</strong> {reviewing.governorate || '—'}</p>
                <p><strong>جهة الدراسة:</strong> {reviewing.university_school || '—'}</p>
                <p><strong>السنة الدراسية:</strong> {reviewing.graduation_year || '—'}</p>
                <p><strong>اللجنة المختارة:</strong> {reviewing.assigned_committee_name || reviewing.preferred_committee_name || '—'}</p>
                <p><strong>الالتزام بالمهام:</strong> {reviewing.commitment_level || '—'}</p>
                <p><strong>الساعات الأسبوعية:</strong> {reviewing.availability || '—'}</p>
              </div>

              <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <p><strong>1. عرفنا بنفسك:</strong><br />{reviewing.about_yourself || '—'}</p>
                <p><strong>2. سبب الانضمام للمبادرة:</strong><br />{reviewing.reason || '—'}</p>
                <p><strong>3. ماذا تعرف عن المبادرة؟</strong><br />{reviewing.about_initiative || '—'}</p>
                <p><strong>4. ما الذي ترغب في تعلمه؟</strong><br />{reviewing.learning_goals || '—'}</p>
                <p><strong>6. الخبرة السابقة في المجال:</strong><br />{reviewing.experiences || '—'}</p>
                <p><strong>7. المهارات المضافة للمبادرة:</strong><br />{reviewing.skills || '—'}</p>
                <p><strong>10. المشاركات في مبادرات أخرى:</strong><br />{reviewing.previous_initiatives || '—'}</p>
                <p><strong>11. التعامل مع اختلاف وجهات النظر:</strong><br />{reviewing.conflict_handling || '—'}</p>
                <p><strong>12. نقاط التميز عن بقية المتقدمين:</strong><br />{reviewing.distinctive_qualities || '—'}</p>
                <p><strong>13. استفسارات أو إضافات:</strong><br />{reviewing.inquiries_notes || 'لا يوجد'}</p>
              </div>

              {(reviewing.national_id_front_url || reviewing.national_id_back_url) ? (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <p className="font-bold text-slate-900">صور البطاقة الشخصية (عرض مصرح للمسؤولين فقط):</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {reviewing.national_id_front_url && (
                      <div className="space-y-1">
                        <span className="text-[11px] text-slate-500">الوجه الأمامي</span>
                        {idPhotoBlobs.front ? (
                          <img src={idPhotoBlobs.front} alt="وجه البطاقة الأمامي" className="w-full h-36 object-cover rounded-lg border border-slate-200" />
                        ) : (
                          <div className="h-24 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-500">جارٍ التحميل الآمن...</div>
                        )}
                      </div>
                    )}
                    {reviewing.national_id_back_url && (
                      <div className="space-y-1">
                        <span className="text-[11px] text-slate-500">الوجه الخلفي</span>
                        {idPhotoBlobs.back ? (
                          <img src={idPhotoBlobs.back} alt="وجه البطاقة الخلفي" className="w-full h-36 object-cover rounded-lg border border-slate-200" />
                        ) : (
                          <div className="h-24 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-500">جارٍ التحميل الآمن...</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="pt-2 border-t border-slate-200 text-amber-800 font-semibold">
                  ملاحظة: لم يرفع المتقدم صور البطاقة الشخصية حتى الآن (سيتم استكمالها قبل استلام الكارنيه).
                </p>
              )}

              {renderCustomAnswers(reviewing.custom_answers_json)}

              {Boolean(reviewing.wants_training_team) && (
                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4 text-blue-700" />
                      <span>قسم التدريب والتأهيل (طلب انضمام لفريق التدريب):</span>
                    </p>
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${getTrackBadge(reviewing.trainer_request_status, true).cls}`}>
                      {getTrackBadge(reviewing.trainer_request_status, true).label}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white border border-slate-200 rounded-lg p-3">
                    <p><strong>مجال التدريب والتخصص:</strong> {reviewing.training_specialization || '—'}</p>
                    <p><strong>سنوات الخبرة التدريبية:</strong> {reviewing.training_experience_years || '—'}</p>
                  </div>
                  {reviewing.trainer_certificate_url ? (
                    <div className="bg-white border border-blue-200 rounded-lg p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-amber-600" /> شهادة اعتماد المدرب المرفقة
                        </span>
                        {trainerCertBlob && (
                          <a
                            href={trainerCertBlob.url}
                            download={`trainer-cert-${reviewing.application_number}${trainerCertBlob.isPdf ? '.pdf' : '.jpg'}`}
                            className="px-2.5 py-1 text-[11px] font-bold bg-blue-700 text-white rounded-md inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" /> تحميل الشهادة للمراجعة
                          </a>
                        )}
                      </div>
                      {trainerCertBlob ? (
                        trainerCertBlob.isPdf ? (
                          <iframe
                            src={trainerCertBlob.url}
                            title="شهادة اعتماد المدرب"
                            className="w-full h-56 rounded-lg border border-slate-200"
                          />
                        ) : (
                          <img
                            src={trainerCertBlob.url}
                            alt="شهادة اعتماد المدرب"
                            className="max-h-56 rounded-lg border border-slate-200 object-contain"
                          />
                        )
                      ) : (
                        <p className="text-slate-500">جارٍ التحميل الآمن للشهادة...</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-red-700 font-semibold">تنبيه: لم يرفق المتقدم شهادة اعتماد المدرب بعد (لا يُسمح بالاعتماد بدونها).</p>
                  )}
                </div>
              )}

              {Boolean(reviewing.wants_admin_role) && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                      <Briefcase className="w-4 h-4 text-blue-700" />
                      <span>قسم الهيكل الإداري (نواب – مساعدين):</span>
                    </p>
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${getTrackBadge(reviewing.admin_role_request_status, true).cls}`}>
                      {getTrackBadge(reviewing.admin_role_request_status, true).label}
                    </span>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <p><strong>المنصب الإداري المطلوب:</strong> {reviewing.requested_admin_role || '—'}</p>
                      <p><strong>الإدارة / القسم المطلوب:</strong> {reviewing.requested_admin_department || '—'}</p>
                      <p><strong>المحافظة:</strong> {reviewing.requested_admin_governorate || '—'}</p>
                    </div>
                    <p><strong>الخبرات الإدارية والقيادية:</strong><br />{reviewing.admin_leadership_experience || '—'}</p>
                    <p><strong>نبذة عن المهارات والقدرات:</strong><br />{reviewing.admin_skills_summary || '—'}</p>
                    <p><strong>سبب الرغبة في تولي المنصب:</strong><br />{reviewing.admin_role_motivation || '—'}</p>
                    {reviewing.approved_admin_role && (
                      <p className="text-emerald-800 font-bold"><strong>المنصب الفعلي المعتمد:</strong> {reviewing.approved_admin_role}</p>
                    )}
                  </div>
                </div>
              )}

              {reviewing.cv_url && (
                <a href={reviewing.cv_url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline inline-block pt-1">
                  عرض السيرة الذاتية المرفقة
                </a>
              )}
            </div>

            <form onSubmit={submitReview} className="space-y-4 text-xs">
              {errorMsg && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg font-semibold">{errorMsg}</div>
              )}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <p className="font-bold text-slate-900">تعديل بيانات المتقدم</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">الاسم الرباعي *</label>
                    <input required value={reviewForm.full_name} onChange={(e) => setReviewForm({ ...reviewForm, full_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">السن</label>
                    <input value={reviewForm.age} onChange={(e) => setReviewForm({ ...reviewForm, age: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">الرقم القومي</label>
                    <input inputMode="numeric" maxLength={14} value={reviewForm.national_id_number} onChange={(e) => setReviewForm({ ...reviewForm, national_id_number: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">رقم الهاتف</label>
                    <input value={reviewForm.phone} onChange={(e) => setReviewForm({ ...reviewForm, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">رقم الواتساب</label>
                    <input value={reviewForm.whatsapp} onChange={(e) => setReviewForm({ ...reviewForm, whatsapp: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">البريد الإلكتروني</label>
                    <input type="email" value={reviewForm.email} onChange={(e) => setReviewForm({ ...reviewForm, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">المحافظة</label>
                    <input value={reviewForm.governorate} onChange={(e) => setReviewForm({ ...reviewForm, governorate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">الجامعة / المدرسة</label>
                    <input value={reviewForm.university_school} onChange={(e) => setReviewForm({ ...reviewForm, university_school: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">الفرقة / السنة الدراسية</label>
                    <input value={reviewForm.graduation_year} onChange={(e) => setReviewForm({ ...reviewForm, graduation_year: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">اللجنة المرغوبة</label>
                    <select value={reviewForm.preferred_committee_id} onChange={(e) => setReviewForm({ ...reviewForm, preferred_committee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="">-- اختر اللجنة --</option>
                      {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">الالتزام</label>
                    <input value={reviewForm.commitment_level} onChange={(e) => setReviewForm({ ...reviewForm, commitment_level: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">الساعات الأسبوعية</label>
                    <input value={reviewForm.availability} onChange={(e) => setReviewForm({ ...reviewForm, availability: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">المهارات</label>
                    <input value={reviewForm.skills} onChange={(e) => setReviewForm({ ...reviewForm, skills: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">الخبرات</label>
                    <input value={reviewForm.experiences} onChange={(e) => setReviewForm({ ...reviewForm, experiences: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">سبب الانضمام</label>
                  <textarea rows={2} value={reviewForm.reason} onChange={(e) => setReviewForm({ ...reviewForm, reason: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                </div>
              </div>

              {(reviewForm.wants_training_team || reviewForm.wants_admin_role) && (
                <div className="bg-blue-50/50 border border-blue-200 rounded-xl p-4 space-y-4">
                  <p className="font-bold text-slate-950">قرارات مراجعة التدريب والهيكل الإداري</p>

                  {reviewForm.wants_training_team && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-slate-200 rounded-lg p-3">
                      <div>
                        <label className="block font-semibold mb-1">قرار طلب التدريب</label>
                        <select
                          value={reviewForm.trainer_request_status}
                          onChange={(e) => setReviewForm({ ...reviewForm, trainer_request_status: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="pending">قيد المراجعة</option>
                          <option value="approved">مقبول (مدرب معتمد بعد التحقق)</option>
                          <option value="rejected">مرفوض</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold mb-1">ملاحظات مراجعة شهادة المدرب</label>
                        <input
                          value={reviewForm.trainer_review_notes}
                          onChange={(e) => setReviewForm({ ...reviewForm, trainer_review_notes: e.target.value })}
                          placeholder="تم التحقق من الشهادة / سبب الرفض أو الملاحظة..."
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {reviewForm.wants_admin_role && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white border border-slate-200 rounded-lg p-3">
                      <div>
                        <label className="block font-semibold mb-1">قرار طلب المنصب الإداري</label>
                        <select
                          value={reviewForm.admin_role_request_status}
                          onChange={(e) => {
                            const val = e.target.value;
                            setReviewForm((prev) => {
                              const nextRole =
                                val === 'approved' && !prev.approved_admin_role
                                  ? prev.requested_admin_role
                                  : prev.approved_admin_role;
                              return {
                                ...prev,
                                admin_role_request_status: val,
                                approved_admin_role: nextRole,
                                position_title: val === 'approved' && nextRole ? nextRole : prev.position_title
                              };
                            });
                          }}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="pending">قيد المراجعة</option>
                          <option value="approved">مقبول (اعتماد المنصب)</option>
                          <option value="rejected">مرفوض (يستمر كعضو عامل)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">المنصب الفعلي المعتمد للعضو</label>
                        <input
                          list="sdg-approved-admin-roles"
                          value={reviewForm.approved_admin_role}
                          onChange={(e) => {
                            const v = e.target.value;
                            setReviewForm((prev) => ({
                              ...prev,
                              approved_admin_role: v,
                              position_title: prev.admin_role_request_status === 'approved' && v ? v : prev.position_title
                            }));
                          }}
                          placeholder="مثال: نائب مسؤول إدارة / عضو عامل"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        />
                        <datalist id="sdg-approved-admin-roles">
                          {ADMIN_STRUCTURE_ROLES.map((r) => (
                            <option key={r} value={r} />
                          ))}
                          <option value="مدرب معتمد" />
                          <option value="عضو عامل" />
                        </datalist>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">حالة طلب العضوية</label>
                  <select value={reviewForm.status} onChange={(e) => setReviewForm({ ...reviewForm, status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="new">جديد</option>
                    <option value="pending">قيد المراجعة</option>
                    <option value="accepted">مقبول (تفعيل العضوية)</option>
                    <option value="rejected">مرفوض</option>
                    <option value="needs_info">طلب استكمال البيانات</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">اللجنة المعينة</label>
                  <select value={reviewForm.assigned_committee_id} onChange={(e) => setReviewForm({ ...reviewForm, assigned_committee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="">-- اختر اللجنة --</option>
                    {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">المسمى / المنصب النهائي</label>
                  <input list="sdg-position-presets" value={reviewForm.position_title} onChange={(e) => setReviewForm({ ...reviewForm, position_title: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  <datalist id="sdg-position-presets">
                    <option value="عضو عامل" />
                    <option value="مدرب معتمد" />
                    {ADMIN_STRUCTURE_ROLES.map((r) => (
                      <option key={r} value={r} />
                    ))}
                    <option value="عضو لجنة" />
                    <option value="منسق عام لجنة" />
                    <option value="نائب رئيس لجنة" />
                    <option value="رئيس لجنة" />
                    <option value="منسق عام محافظة" />
                    <option value="نائب منسق عام محافظة" />
                  </datalist>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">ملاحظات الإدارة (تصل للمتقدم عند الاستعلام)</label>
                <textarea rows={2} value={reviewForm.admin_notes} onChange={(e) => setReviewForm({ ...reviewForm, admin_notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              {reviewForm.status === 'accepted' && (
                <label className="flex items-center gap-2 font-semibold text-slate-800">
                  <input type="checkbox" checked={reviewForm.issue_card} onChange={(e) => setReviewForm({ ...reviewForm, issue_card: e.target.checked })} />
                  <span>إصدار رقم عضوية وكارنيه إلكتروني مع QR Code تلقائيًا</span>
                </label>
              )}
              <button type="submit" className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Check className="w-4 h-4" /> حفظ البيانات والقرار
              </button>
            </form>
          </div>
        </div>
      )}
      </div>

      {/* Dedicated A4 Print View for Selected Applicant (hidden on screen, active on print) */}
      {printingApp && (
        <div className="hidden print:block print-area print-document text-slate-950 text-xs space-y-4" dir="rtl">
          <div className="border-b-2 border-slate-900 pb-3 flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold">استمارة طلب الانضمام — مبادرة جيل رقمي آمن</h1>
              <p className="text-slate-600 mt-0.5">
                رقم الطلب: <strong className="font-mono-num">{printingApp.application_number}</strong> · تاريخ التقديم: <span className="font-mono-num">{printingApp.created_at}</span>
              </p>
            </div>
            <div className="text-end">
              <span className="px-3 py-1 border border-slate-400 rounded-md font-bold">
                الحالة: {getStatusBadge(printingApp.status).label}
              </span>
            </div>
          </div>

          <div className="border border-slate-300 rounded-lg p-3 space-y-2">
            <h2 className="font-bold text-sm border-b border-slate-200 pb-1">البيانات الشخصية والدراسية</h2>
            <div className="grid grid-cols-3 gap-2">
              <p><strong>الاسم الرباعي:</strong> {printingApp.full_name}</p>
              <p><strong>السن:</strong> {printingApp.age || '—'}</p>
              <p><strong>الرقم القومي:</strong> <span className="font-mono-num">{printingApp.national_id_number || '—'}</span></p>
              <p><strong>الهاتف:</strong> <span className="font-mono-num">{printingApp.phone}</span></p>
              <p><strong>الواتساب:</strong> <span className="font-mono-num">{printingApp.whatsapp || '—'}</span></p>
              <p><strong>البريد الإلكتروني:</strong> {printingApp.email}</p>
              <p><strong>المحافظة:</strong> {printingApp.governorate || '—'}</p>
              <p><strong>جهة الدراسة:</strong> {printingApp.university_school || '—'}</p>
              <p><strong>السنة الدراسية:</strong> {printingApp.graduation_year || '—'}</p>
              <p><strong>اللجنة المختارة:</strong> {printingApp.assigned_committee_name || printingApp.preferred_committee_name || '—'}</p>
              <p><strong>الالتزام:</strong> {printingApp.commitment_level || '—'}</p>
              <p><strong>الساعات الأسبوعية:</strong> {printingApp.availability || '—'}</p>
            </div>
          </div>

          <div className="border border-slate-300 rounded-lg p-3 space-y-2">
            <h2 className="font-bold text-sm border-b border-slate-200 pb-1">إجابات أسئلة التقييم</h2>
            <p><strong>1. عرفنا بنفسك:</strong> {printingApp.about_yourself || '—'}</p>
            <p><strong>2. سبب الانضمام إلى المبادرة:</strong> {printingApp.reason || '—'}</p>
            <p><strong>3. ماذا تعرف عن المبادرة؟</strong> {printingApp.about_initiative || '—'}</p>
            <p><strong>4. ما الذي ترغب في تعلمه؟</strong> {printingApp.learning_goals || '—'}</p>
            <p><strong>6. الخبرة السابقة في المجال المختار:</strong> {printingApp.experiences || '—'}</p>
            <p><strong>7. المهارات المضافة للمبادرة:</strong> {printingApp.skills || '—'}</p>
            <p><strong>10. المشاركات السابقة في مبادرات أخرى:</strong> {printingApp.previous_initiatives || '—'}</p>
            <p><strong>11. التعامل مع اختلاف وجهات النظر:</strong> {printingApp.conflict_handling || '—'}</p>
            <p><strong>12. ما الذي يميز المتقدم:</strong> {printingApp.distinctive_qualities || '—'}</p>
            <p><strong>13. استفسارات أو إضافات:</strong> {printingApp.inquiries_notes || 'لا يوجد'}</p>
          </div>

          {Boolean(printingApp.wants_training_team) && (
            <div className="border border-slate-300 rounded-lg p-3 space-y-1.5">
              <h2 className="font-bold text-sm border-b border-slate-200 pb-1">قسم التدريب والتأهيل</h2>
              <p><strong>مجال التدريب والتخصص:</strong> {printingApp.training_specialization || '—'}</p>
              <p><strong>سنوات الخبرة التدريبية:</strong> {printingApp.training_experience_years || '—'}</p>
              <p><strong>شهادة اعتماد المدرب:</strong> {printingApp.trainer_certificate_url ? 'مرفقة للتحقق' : 'غير مرفقة'}</p>
              <p><strong>حالة الطلب:</strong> {getTrackBadge(printingApp.trainer_request_status, true).label}</p>
            </div>
          )}

          {Boolean(printingApp.wants_admin_role) && (
            <div className="border border-slate-300 rounded-lg p-3 space-y-1.5">
              <h2 className="font-bold text-sm border-b border-slate-200 pb-1">قسم الهيكل الإداري (نواب – مساعدين)</h2>
              <p><strong>المنصب المطلوب:</strong> {printingApp.requested_admin_role || '—'} · <strong>الإدارة/القسم:</strong> {printingApp.requested_admin_department || '—'} · <strong>المحافظة:</strong> {printingApp.requested_admin_governorate || '—'}</p>
              <p><strong>الخبرات الإدارية والقيادية:</strong> {printingApp.admin_leadership_experience || '—'}</p>
              <p><strong>المهارات والقدرات:</strong> {printingApp.admin_skills_summary || '—'}</p>
              <p><strong>سبب الرغبة في تولي المنصب:</strong> {printingApp.admin_role_motivation || '—'}</p>
              <p><strong>حالة الطلب:</strong> {getTrackBadge(printingApp.admin_role_request_status, true).label}{printingApp.approved_admin_role ? ` (المنصب المعتمد: ${printingApp.approved_admin_role})` : ''}</p>
            </div>
          )}

          {printingApp.admin_notes && (
            <div className="border border-slate-300 rounded-lg p-3">
              <strong>الملاحظات الإدارية:</strong> {printingApp.admin_notes}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const AdminMembersTab: React.FC = () => {
  const { committees, hasPermission, refreshBootstrap, liveVersion, user } = useApp();
  const {
    firebaseUser,
    cloudMeta,
    syncing: cloudSyncing,
    restoring: cloudRestoring,
    lastMessage: cloudNotice,
    lastError: cloudError,
    connectGoogleVault,
    disconnectGoogleVault,
    syncSnapshotToCloud,
    restoreFromCloudVault,
    scheduleAutoSync
  } = useFirebaseVault();
  const canCreateMember = hasPermission('members:create');
  const canEditMember = hasPermission('members:edit');
  const canDeleteMember = hasPermission('members:delete');
  const canReviewPhoto = hasPermission('members:photo_review') || canEditMember;
  const canExportXlsx = hasPermission('members:export') || hasPermission('members');
  const isCommitteeScoped = user?.scopeType === 'committee' && Boolean(user.committeeId);

  const [members, setMembers] = useState<any[]>([]);
  const [stats, setStats] = useState<{
    totalMembers: number;
    acceptedMembers: number;
    pendingOrRejectedCount: number;
    activeCardsCount: number;
    membersWithoutCardCount: number;
    archivedMembers: number;
    certifiedTrainersCount?: number;
    leadershipCount?: number;
    pendingPhotoReviewCount?: number;
    committeeBreakdown?: { id: number; name_ar: string; slug: string; members_count: number }[];
  }>({
    totalMembers: 0,
    acceptedMembers: 0,
    pendingOrRejectedCount: 0,
    activeCardsCount: 0,
    membersWithoutCardCount: 0,
    archivedMembers: 0,
    certifiedTrainersCount: 0,
    leadershipCount: 0,
    pendingPhotoReviewCount: 0,
    committeeBreakdown: []
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState(isCommitteeScoped && user?.committeeId ? String(user.committeeId) : '');
  const [photoStatusFilter, setPhotoStatusFilter] = useState('');
  const [positionFilter, setPositionFilter] = useState('');
  const [sortBy, setSortBy] = useState<'created_at' | 'member_number' | 'full_name' | 'joined_at' | 'status' | 'committee_name'>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<number>(1);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkTargetCommitteeId, setBulkTargetCommitteeId] = useState('');
  const [showPhotoQueue, setShowPhotoQueue] = useState(false);
  const [photoQueue, setPhotoQueue] = useState<any[]>([]);
  const [photoRejectNotes, setPhotoRejectNotes] = useState<Record<number, string>>({});
  const [photoReviewBusyId, setPhotoReviewBusyId] = useState<number | null>(null);
  const [fullProfileData, setFullProfileData] = useState<any>(null);
  const [fullProfileTab, setFullProfileTab] = useState<'profile' | 'positions' | 'logs' | 'cards'>('profile');
  const [trainerReviewNotes, setTrainerReviewNotes] = useState('');
  const [trainerReviewBusy, setTrainerReviewBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [importingXlsx, setImportingXlsx] = useState(false);
  const [issuingBulk, setIssuingBulk] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<number | null>(null);
  const [previewMember, setPreviewMember] = useState<any>(null);
  const [reissueConfirmMember, setReissueConfirmMember] = useState<any>(null);
  const [archiveConfirmMember, setArchiveConfirmMember] = useState<any>(null);
  const [archiveMemberReason, setArchiveMemberReason] = useState('');
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [submittingRestore, setSubmittingRestore] = useState(false);
  const [restoreForm, setRestoreForm] = useState({
    member_number: '000005',
    card_number: '',
    full_name: '',
    phone: '',
    whatsapp: '',
    email: '',
    national_id_number: '',
    governorate: '',
    committee_id: '',
    position_title: 'عضو عامل',
    joined_at: new Date().toISOString().slice(0, 10),
    issue_date: new Date().toISOString().slice(0, 10),
    no_expiry: false,
    expires_at: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    wants_training_team: false,
    training_specialization: '',
    training_experience_years: '',
    wants_admin_role: false,
    requested_admin_role: '',
    restore_notes: 'استعادة عضو مسجل مسبقًا برقم العضوية والكارنيه الأصلي'
  });
  const [cardDesignMeta, setCardDesignMeta] = useState<{ design: CardDesign | null; logos: CardLogo[] }>({
    design: null,
    logos: []
  });
  const [memberCertBlob, setMemberCertBlob] = useState<{ url: string; isPdf: boolean } | null>(null);
  const [form, setForm] = useState({
    member_number: '',
    full_name: '',
    national_id_number: '',
    email: '',
    phone: '',
    whatsapp: '',
    governorate: '',
    area: '',
    qualification: '',
    university_school: '',
    major: '',
    graduation_year: '',
    committee_id: '',
    position_title: 'عضو عامل',
    avatar_url: '',
    status: 'active',
    expires_at: '',
    no_expiry: false,
    wants_training_team: false,
    trainer_certificate_url: '',
    training_specialization: '',
    training_experience_years: '',
    trainer_request_status: 'none',
    trainer_review_notes: '',
    wants_admin_role: false,
    requested_admin_role: '',
    requested_admin_department: '',
    requested_admin_governorate: '',
    admin_leadership_experience: '',
    admin_skills_summary: '',
    admin_role_motivation: '',
    admin_role_request_status: 'none',
    approved_admin_role: ''
  });

  // Member password activation modal state
  const [pwdModalMember, setPwdModalMember] = useState<any>(null);
  const [pwdInput, setPwdInput] = useState('');
  const [pwdResult, setPwdResult] = useState<{ email: string; password: string; message: string } | null>(null);
  const [pwdError, setPwdError] = useState('');

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const flashError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 5500);
  };

  const loadStats = async () => {
    try {
      const r = await apiFetch('/api/admin/members/stats');
      if (r.ok) {
        const d = await r.json();
        setStats(d);
      }
    } catch {
      // Non-blocking stats refresh
    }
  };

  const loadCardDesignMeta = async () => {
    try {
      const r = await apiFetch('/api/admin/cards');
      if (r.ok) {
        const d = await r.json();
        const designs = Array.isArray(d.designs) ? (d.designs as Array<CardDesign & { is_default?: number }>) : [];
        const activeDesign = designs.find((x) => x.is_default) || designs[0] || null;
        setCardDesignMeta({ design: activeDesign, logos: Array.isArray(d.logos) ? d.logos : [] });
      }
    } catch {
      // Handled gracefully when previewing
    }
  };

  const loadPhotoQueue = async () => {
    try {
      const r = await apiFetch('/api/admin/members/photo-queue');
      if (r.ok) {
        const d = await r.json();
        setPhotoQueue(Array.isArray(d) ? d : []);
      }
    } catch {
      // ignore
    }
  };

  const load = async (): Promise<boolean> => {
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (statusFilter) qs.set('status', statusFilter);
      if (committeeFilter) qs.set('committee_id', committeeFilter);
      if (photoStatusFilter) qs.set('photo_status', photoStatusFilter);
      if (positionFilter) qs.set('position_filter', positionFilter);
      qs.set('sort_by', sortBy);
      qs.set('sort_dir', sortDir);
      const r = await apiFetch(`/api/admin/members?${qs}`);
      if (!r.ok) {
        flashError(await extractApiError(r, 'تعذر تحميل قائمة الأعضاء'));
        return false;
      }
      const d = await r.json();
      setMembers(Array.isArray(d) ? d : []);
      setPage(1);
      setSelectedIds([]);
      void loadStats();
      if (showPhotoQueue || canReviewPhoto) void loadPhotoQueue();
      return true;
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء تحميل الأعضاء');
      return false;
    }
  };

  useEffect(() => {
    void load();
  }, [statusFilter, committeeFilter, photoStatusFilter, positionFilter, sortBy, sortDir]);

  useEffect(() => {
    void loadCardDesignMeta();
  }, []);

  useEffect(() => {
    if (liveVersion > 0 && !modalOpen && !pwdModalMember && !previewMember && !reissueConfirmMember && !fullProfileData) {
      void load();
    }
  }, [liveVersion]);

  useEffect(() => {
    let active = true;
    let objUrl = '';
    setMemberCertBlob(null);
    if (!modalOpen || !editing?.id || !editing?.trainer_certificate_url) return;
    const loadMemberCert = async () => {
      try {
        const res = await apiFetch(`/api/admin/members/${editing.id}/trainer-certificate`);
        if (!res.ok) return;
        const blob = await res.blob();
        objUrl = URL.createObjectURL(blob);
        if (active) {
          const isPdf = blob.type === 'application/pdf' || String(editing.trainer_certificate_url).toLowerCase().endsWith('.pdf');
          setMemberCertBlob({ url: objUrl, isPdf });
        }
      } catch {
        // Ignore if unavailable
      }
    };
    void loadMemberCert();
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [modalOpen, editing?.id]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      member_number: '',
      full_name: '',
      national_id_number: '',
      email: '',
      phone: '',
      whatsapp: '',
      governorate: '',
      area: '',
      qualification: '',
      university_school: '',
      major: '',
      graduation_year: '',
      committee_id: '',
      position_title: 'عضو عامل',
      avatar_url: '',
      status: 'active',
      expires_at: '',
      no_expiry: false,
      wants_training_team: false,
      trainer_certificate_url: '',
      training_specialization: '',
      training_experience_years: '',
      trainer_request_status: 'none',
      trainer_review_notes: '',
      wants_admin_role: false,
      requested_admin_role: '',
      requested_admin_department: '',
      requested_admin_governorate: '',
      admin_leadership_experience: '',
      admin_skills_summary: '',
      admin_role_motivation: '',
      admin_role_request_status: 'none',
      approved_admin_role: ''
    });
    setModalOpen(true);
  };

  const openEdit = (m: any) => {
    setEditing(m);
    setForm({
      member_number: m.member_number || '',
      full_name: m.full_name || '',
      national_id_number: m.national_id_number || '',
      email: m.email || '',
      phone: m.phone || '',
      whatsapp: m.whatsapp || '',
      governorate: m.governorate || '',
      area: m.area || '',
      qualification: m.qualification || '',
      university_school: m.university_school || '',
      major: m.major || '',
      graduation_year: m.graduation_year || '',
      committee_id: String(m.committee_id || ''),
      position_title: m.position_title || 'عضو عامل',
      avatar_url: m.avatar_url || '',
      status: m.status || 'active',
      expires_at: m.expires_at || '',
      no_expiry: !m.expires_at,
      wants_training_team: Boolean(m.wants_training_team),
      trainer_certificate_url: m.trainer_certificate_url || '',
      training_specialization: m.training_specialization || '',
      training_experience_years: m.training_experience_years || '',
      trainer_request_status: m.trainer_request_status || (m.wants_training_team ? 'pending' : 'none'),
      trainer_review_notes: m.trainer_review_notes || '',
      wants_admin_role: Boolean(m.wants_admin_role),
      requested_admin_role: m.requested_admin_role || '',
      requested_admin_department: m.requested_admin_department || '',
      requested_admin_governorate: m.requested_admin_governorate || '',
      admin_leadership_experience: m.admin_leadership_experience || '',
      admin_skills_summary: m.admin_skills_summary || '',
      admin_role_motivation: m.admin_role_motivation || '',
      admin_role_request_status: m.admin_role_request_status || (m.wants_admin_role ? 'pending' : 'none'),
      approved_admin_role: m.approved_admin_role || ''
    });
    setModalOpen(true);
  };

  const saveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `/api/admin/members/${editing.id}` : '/api/admin/members';
      const method = editing ? 'PATCH' : 'POST';
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, expires_at: form.no_expiry ? '' : form.expires_at })
      });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر حفظ بيانات العضو'));
        return;
      }
      setModalOpen(false);
      await load();
      await refreshBootstrap();
      scheduleAutoSync();
      flash(editing ? 'تم حفظ تعديلات بيانات العضو بنجاح ✓' : 'تمت إضافة وحفظ العضو بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء حفظ بيانات العضو');
    }
  };

  const issueCardForMember = async (m: any) => {
    if (busyMemberId === m.id) return;
    setBusyMemberId(m.id);
    const isPermanent = !m.expires_at || (String(m.position_title || '').includes('رئيس المبادرة') && !String(m.position_title || '').includes('نائب'));
    try {
      const res = await apiFetch('/api/admin/cards/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ member_id: m.id, no_expiry: isPermanent, expiry_date: isPermanent ? '' : m.expires_at })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashError(data.error || 'تعذر إصدار الكارنيه');
        return;
      }
      await load();
      scheduleAutoSync();
      flash(data.message || `تم إصدار وحفظ كارنيه العضو ${m.full_name} بنجاح ✓`);
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء إصدار الكارنيه');
    } finally {
      setBusyMemberId(null);
    }
  };

  const confirmReissueCard = async () => {
    if (!reissueConfirmMember || busyMemberId === reissueConfirmMember.id) return;
    const m = reissueConfirmMember;
    setBusyMemberId(m.id);
    try {
      const res = await apiFetch(`/api/admin/members/${m.id}/reissue-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ design_id: cardDesignMeta.design?.id || undefined })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashError(data.error || 'تعذر إعادة إصدار الكارنيه');
        return;
      }
      setReissueConfirmMember(null);
      await load();
      scheduleAutoSync();
      flash(data.message || `تمت إعادة إصدار كارنيه العضو ${m.full_name} بنجاح دون تكرار ✓`);
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء إعادة إصدار الكارنيه');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleBulkIssueCards = async () => {
    if (issuingBulk) return;
    setIssuingBulk(true);
    try {
      const res = await apiFetch('/api/admin/members/issue-bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ design_id: cardDesignMeta.design?.id || undefined })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashError(data.error || 'تعذر تنفيذ الإصدار الجماعي');
        return;
      }
      await load();
      scheduleAutoSync();
      flash(data.message || 'تم تنفيذ الإصدار الجماعي للكارنيهات بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء الإصدار الجماعي');
    } finally {
      setIssuingBulk(false);
    }
  };

  const handleExportMembersXlsx = async (reportType: 'all' | 'committee' | 'leadership' | 'trainers' | 'applications' | 'summary' = 'all') => {
    if (exportingXlsx) return;
    setExportingXlsx(true);
    try {
      const qs = new URLSearchParams({ report: reportType });
      if (committeeFilter) qs.set('committee_id', committeeFilter);
      const res = await apiFetch(`/api/admin/members/export-xlsx?${qs}`);
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر تصدير ملف Excel للأعضاء'));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `تقرير-جيل-رقمي-آمن-${reportType}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash(`تم تنزيل تقرير Excel (${reportType}) بنجاح ✓`);
    } catch {
      flashError('حدث خطأ أثناء تحميل ملف Excel');
    } finally {
      setExportingXlsx(false);
    }
  };

  const handlePhotoReview = async (memberId: number, decision: 'approve' | 'reject') => {
    setPhotoReviewBusyId(memberId);
    try {
      const res = await apiFetch(`/api/admin/members/${memberId}/photo-review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, notes: (photoRejectNotes[memberId] || '').trim() })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashError(d.error || 'تعذر تنفيذ مراجعة الصورة');
        return;
      }
      flash(d.message || 'تم تحديث حالة الصورة بنجاح ✓');
      await load();
      await loadPhotoQueue();
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء مراجعة الصورة');
    } finally {
      setPhotoReviewBusyId(null);
    }
  };

  const openFullProfile = async (memberId: number) => {
    try {
      const r = await apiFetch(`/api/admin/members/${memberId}/full-profile`);
      if (!r.ok) {
        flashError(await extractApiError(r, 'تعذر فتح الملف الشامل للعضو'));
        return;
      }
      const d = await r.json();
      setFullProfileData(d);
      setFullProfileTab('profile');
      setTrainerReviewNotes(d?.member?.trainer_review_notes || '');
    } catch {
      flashError('تعذر الاتصال بالخادم');
    }
  };

  const handleTrainerAccreditationDecision = async (memberId: number, decision: 'approved' | 'rejected') => {
    setTrainerReviewBusy(true);
    try {
      const res = await apiFetch(`/api/admin/members/${memberId}/trainer-review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, notes: trainerReviewNotes.trim() })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashError(d.error || 'تعذر تحديث اعتماد المدرب');
        return;
      }
      flash(decision === 'approved' ? 'تم اعتماد العضو كمدرب معتمد بنجاح ✓' : 'تم تحديث حالة شهادة المدرب');
      await openFullProfile(memberId);
      await load();
    } catch {
      flashError('تعذر الاتصال بالخادم');
    } finally {
      setTrainerReviewBusy(false);
    }
  };

  const runBulkAction = async (action: 'activate' | 'suspend' | 'archive' | 'issue_cards' | 'transfer_committee') => {
    if (selectedIds.length === 0 || bulkBusy) return;
    if (action === 'transfer_committee' && !bulkTargetCommitteeId) {
      flashError('يرجى اختيار اللجنة المستهدفة قبل تنفيذ النقل الجماعي');
      return;
    }
    setBulkBusy(true);
    try {
      const res = await apiFetch('/api/admin/members/bulk-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          member_ids: selectedIds,
          committee_id: action === 'transfer_committee' ? Number(bulkTargetCommitteeId) : undefined
        })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashError(d.error || 'تعذر تنفيذ الإجراء الجماعي');
        return;
      }
      flash(d.message || 'تم تنفيذ الإجراء الجماعي بنجاح ✓');
      await load();
      await refreshBootstrap();
    } catch {
      flashError('تعذر الاتصال بالخادم');
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const handleImportXlsx = async (file?: File) => {
    if (!file || importingXlsx) return;
    setImportingXlsx(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch('/api/admin/recovery/import-xlsx', {
        method: 'POST',
        body: fd
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashError(d.error || 'تعذر استيراد ملف الأعضاء');
        return;
      }
      await load();
      await refreshBootstrap();
      scheduleAutoSync();
      flash(d.message || 'تمت استعادة البيانات من ملف Excel/CSV بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء استيراد الملف');
    } finally {
      setImportingXlsx(false);
    }
  };

  const submitRestoreMissingMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRestore) return;
    setSubmittingRestore(true);
    try {
      const res = await apiFetch('/api/admin/recovery/restore-member', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(restoreForm)
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashError(d.error || 'تعذر استعادة سجل العضو');
        return;
      }
      setRestoreModalOpen(false);
      await load();
      await refreshBootstrap();
      scheduleAutoSync();
      flash(d.message || 'تمت استعادة سجل العضو وكارنيه بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء استعادة العضو');
    } finally {
      setSubmittingRestore(false);
    }
  };

  const openMemberCardPreview = async (m: any) => {
    if (!cardDesignMeta.design) {
      await loadCardDesignMeta();
    }
    setPreviewMember(m);
  };

  const confirmArchiveMember = async () => {
    if (!archiveConfirmMember) return;
    try {
      const res = await apiFetch(`/api/admin/members/${archiveConfirmMember.id}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: archiveMemberReason.trim() })
      });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر أرشفة العضو'));
        return;
      }
      setArchiveConfirmMember(null);
      setArchiveMemberReason('');
      await load();
      await refreshBootstrap();
      scheduleAutoSync();
      flash('تمت أرشفة العضو وكارنيه مع إمكانية استعادته في أي وقت ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء أرشفة العضو');
    }
  };

  const restoreMember = async (id: number) => {
    try {
      const res = await apiFetch(`/api/admin/members/${id}/restore`, { method: 'POST' });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر استعادة العضو من الأرشيف'));
        return;
      }
      await load();
      await refreshBootstrap();
      scheduleAutoSync();
      flash('تمت استعادة العضو وكارنيه من الأرشيف بنجاح ✓');
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء استعادة العضو');
    }
  };

  const activateMemberPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdModalMember) return;
    setPwdError('');
    setPwdResult(null);
    try {
      const res = await apiFetch(`/api/admin/members/${pwdModalMember.id}/activate-account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwdInput.trim() || undefined })
      });
      const d = await res.json();
      if (!res.ok) {
        setPwdError(d.error || 'تعذر تفعيل الحساب');
        return;
      }
      setPwdResult(d);
      await load();
      flash('تم حفظ وتفعيل كلمة مرور العضو بنجاح ✓');
    } catch {
      setPwdError('تعذر الاتصال بالخادم');
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="إدارة الأعضاء والكروت"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          const ok = await load();
          await refreshBootstrap();
          if (ok) flash('تم حفظ ومزامنة بيانات الأعضاء والكروت بنجاح ✓');
          return ok;
        }}
      />

      {/* Live Membership & Card KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold text-slate-500">إجمالي الأعضاء</p>
          <p className="text-xl font-bold text-slate-950 font-mono-num tabular-nums mt-1">{stats.totalMembers}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold text-emerald-700">النشطون المقبولون</p>
          <p className="text-xl font-bold text-emerald-700 font-mono-num tabular-nums mt-1">{stats.acceptedMembers}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold text-blue-700">الكارنيهات الفعالة</p>
          <p className="text-xl font-bold text-blue-700 font-mono-num tabular-nums mt-1">{stats.activeCardsCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold text-indigo-700">القيادات والمناصب</p>
          <p className="text-xl font-bold text-indigo-700 font-mono-num tabular-nums mt-1">{stats.leadershipCount ?? 0}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold text-slate-700">المدربون المعتمدون</p>
          <p className="text-xl font-bold text-slate-900 font-mono-num tabular-nums mt-1">{stats.certifiedTrainersCount ?? 0}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowPhotoQueue((v) => !v)}
          className={`text-start rounded-xl p-3.5 border transition-colors ${
            (stats.pendingPhotoReviewCount ?? 0) > 0
              ? 'bg-amber-50 border-amber-300 hover:bg-amber-100/70'
              : 'bg-white border-slate-200 hover:border-blue-400'
          }`}
        >
          <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1">
            <Camera className="w-3.5 h-3.5" /> صور بانتظار الاعتماد
          </p>
          <p className="text-xl font-bold text-amber-800 font-mono-num tabular-nums mt-1">
            {stats.pendingPhotoReviewCount ?? photoQueue.filter((q) => q.avatar_approval_status === 'pending').length}
          </p>
        </button>
      </div>

      {/* 10-Committee Breakdown Bar */}
      {!isCommitteeScoped && Array.isArray(stats.committeeBreakdown) && stats.committeeBreakdown.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-bold text-slate-700 me-1">توزيع اللجان العشر:</span>
          <button
            type="button"
            onClick={() => setCommitteeFilter('')}
            className={`px-2.5 py-1 rounded-lg border font-semibold whitespace-nowrap ${
              committeeFilter === '' ? 'bg-slate-900 border-slate-900 text-white' : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            الكل
          </button>
          {stats.committeeBreakdown.map((cb) => (
            <button
              key={cb.id}
              type="button"
              onClick={() => setCommitteeFilter(committeeFilter === String(cb.id) ? '' : String(cb.id))}
              className={`px-2.5 py-1 rounded-lg border font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${
                committeeFilter === String(cb.id)
                  ? 'bg-blue-700 border-blue-700 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400'
              }`}
            >
              <span>{cb.name_ar}</span>
              <span className="font-mono-num tabular-nums opacity-80">({cb.members_count})</span>
            </button>
          ))}
        </div>
      )}

      {/* Pending Photo Review Queue */}
      {showPhotoQueue && canReviewPhoto && (
        <div className="bg-white border border-amber-300 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-bold text-slate-950 font-display">قائمة مراجعة واعتماد الصور الشخصية الجديدة ({photoQueue.length})</h4>
              <p className="text-slate-500">لا تتغير صورة العضو على الكارنيه الرسمي إلا عند الضغط على «اعتماد الصورة».</p>
            </div>
            <button type="button" onClick={() => setShowPhotoQueue(false)} className="text-slate-500 hover:text-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>

          {photoQueue.length === 0 ? (
            <p className="py-4 text-center text-slate-500">لا توجد صور معلقة للمراجعة حاليًا</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {photoQueue.map((item) => (
                <div key={item.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-950">{item.full_name}</p>
                      <p className="font-mono-num text-[11px] text-slate-500">
                        {item.member_number} · {item.committee_name || 'عام'}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                        item.avatar_approval_status === 'rejected'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.avatar_approval_status === 'rejected' ? 'مرفوضة سابقًا' : 'قيد المراجعة'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="bg-white border border-slate-200 rounded-lg p-2 space-y-1">
                      <p className="text-[10px] text-slate-500 font-semibold">الحالية بالكارنيه</p>
                      <div className="w-20 h-24 mx-auto rounded overflow-hidden border border-slate-100">
                        <SafeImage src={item.avatar_url} alt={item.full_name} fallbackTitle={item.full_name} className="w-full h-full object-cover" />
                      </div>
                    </div>
                    <div className="bg-white border border-amber-300 rounded-lg p-2 space-y-1">
                      <p className="text-[10px] text-amber-800 font-semibold">الصورة المرفوعة الجديدة</p>
                      <div className="w-20 h-24 mx-auto rounded overflow-hidden border border-slate-100">
                        {item.pending_avatar_url ? (
                          <img src={item.pending_avatar_url} alt="الصورة الجديدة" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">—</div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={photoRejectNotes[item.id] ?? item.avatar_review_notes ?? ''}
                      onChange={(e) => setPhotoRejectNotes((p) => ({ ...p, [item.id]: e.target.value }))}
                      placeholder="ملاحظة المراجعة (عند الرفض أو الاعتماد)..."
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                    {item.pending_avatar_url && (
                      <button
                        type="button"
                        disabled={photoReviewBusyId === item.id}
                        onClick={() => void handlePhotoReview(item.id, 'approve')}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold whitespace-nowrap disabled:opacity-50"
                      >
                        اعتماد الصورة
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={photoReviewBusyId === item.id}
                      onClick={() => void handlePhotoReview(item.id, 'reject')}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold whitespace-nowrap disabled:opacity-50"
                    >
                      رفض
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Firebase Cloud Vault Sync Bar */}
      <div className="bg-slate-950 text-white border border-slate-800 rounded-2xl p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4" />
            </div>
            <div>
              <p className="font-bold text-white flex flex-wrap items-center gap-2">
                <span>الخزنة السحابية الدائمة للعضوية والكارنيهات (Firebase Firestore)</span>
                {firebaseUser ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-mono-num">
                    مزامنة دائمة نشطة (الخارجي ⇄ الداخلي) · {firebaseUser.email}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    غير متصل بعد (الموقعان غير مربوطين بالسحابة)
                  </span>
                )}
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {firebaseUser
                  ? cloudMeta
                    ? `محفوظ بالسحابة: ${cloudMeta.membersCount} عضو · ${cloudMeta.cardsCount} كارنيه · ${cloudMeta.applicationsCount} طلب · آخر مزامنة: ${cloudMeta.updatedAtText || 'الآن'} (تحديث تلقائي مستمر)`
                    : 'الحساب متصل وتعمل المزامنة التلقائية الدائمة؛ أي تسجيل من الموقع الخارجي أو تعديل داخلي يُحفظ فورًا.'
                  : 'سجّل الدخول بحساب جوجل الإداري لتفعيل المزامنة الدائمة بين الموقع الخارجي والداخلي وحفظ طلبات الانضمام والكارنيهات تلقائيًا.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!firebaseUser ? (
              <button
                type="button"
                onClick={() => void connectGoogleVault()}
                className="px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-xl font-bold inline-flex items-center gap-1.5"
              >
                <Cloud className="w-3.5 h-3.5" /> ربط الخزنة السحابية (Google)
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={cloudSyncing || cloudRestoring}
                  onClick={() => void syncSnapshotToCloud(false)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>{cloudSyncing ? 'جارٍ الرفع...' : 'مزامنة إلى السحابة الآن'}</span>
                </button>
                <button
                  type="button"
                  disabled={cloudSyncing || cloudRestoring}
                  onClick={() => void restoreFromCloudVault(false, true).then(() => load())}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  <span>{cloudRestoring ? 'جارٍ الاستعادة...' : 'مزامنة واستعادة من السحابة'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void disconnectGoogleVault()}
                  className="px-2.5 py-1.5 border border-slate-700 text-slate-300 hover:text-white rounded-lg inline-flex items-center gap-1"
                  title="فصل حساب السحابة"
                >
                  <LogOut className="w-3.5 h-3.5" /> فصل
                </button>
              </>
            )}
          </div>
        </div>
        {cloudNotice && (
          <div className="p-2.5 bg-emerald-950/70 border border-emerald-700 text-emerald-200 rounded-lg font-semibold">
            {cloudNotice}
          </div>
        )}
        {cloudError && (
          <div className="p-2.5 bg-red-950/70 border border-red-700 text-red-200 rounded-lg font-semibold">
            {cloudError}
          </div>
        )}
      </div>

      {/* Filters, 6 Excel Reports & Prominent Admin Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void load();
                }
              }}
              placeholder="بحث بالاسم، العضوية، البريد أو الهاتف..."
              className="px-3 py-2 border border-slate-300 rounded-lg w-56"
            />
            <button type="button" onClick={() => void load()} className="px-3 py-2 font-semibold bg-slate-900 text-white rounded-lg whitespace-nowrap">
              بحث
            </button>
            {!isCommitteeScoped && (
              <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="">كل اللجان (10)</option>
                {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
              </select>
            )}
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="">كل الحالات النشطة</option>
              <option value="active">نشط (مقبول)</option>
              <option value="suspended">موقوف</option>
              <option value="expired">منتهي</option>
              <option value="archived">المؤرشفون (الأرشيف {stats.archivedMembers ? `— ${stats.archivedMembers}` : ''})</option>
            </select>
            <select value={positionFilter} onChange={(e) => setPositionFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="">كل المناصب</option>
              <option value="leadership">القيادات (رئيس / نائب / مساعد)</option>
              <option value="head">رؤساء اللجان والمبادرة</option>
              <option value="trainer">المدربون المعتمدون</option>
            </select>
            <select value={photoStatusFilter} onChange={(e) => setPhotoStatusFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="">حالة الصورة: الكل</option>
              <option value="pending">صور بانتظار المراجعة</option>
              <option value="rejected">صور مرفوضة</option>
              <option value="approved">صور معتمدة</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canCreateMember && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const nums = members
                      .map((x) => Number(String(x.member_number || '').replace(/\D/g, '')))
                      .filter((n) => Number.isFinite(n) && n > 0);
                    let nextMissing = 5;
                    while (nums.includes(nextMissing) && nextMissing < 999999) nextMissing++;
                    setRestoreForm((prev) => ({
                      ...prev,
                      member_number: String(nextMissing).padStart(6, '0'),
                      card_number: '',
                      full_name: '',
                      phone: '',
                      whatsapp: '',
                      email: '',
                      national_id_number: ''
                    }));
                    setRestoreModalOpen(true);
                  }}
                  className="px-3 py-2 font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" /> استعادة عضو برقم محدد
                </button>
                <label className="px-3 py-2 font-bold border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{importingXlsx ? 'جارٍ الاستيراد...' : 'استيراد Excel / CSV'}</span>
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    disabled={importingXlsx}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleImportXlsx(f);
                    }}
                  />
                </label>
              </>
            )}
            {canEditMember && (
              <button
                type="button"
                disabled={issuingBulk}
                onClick={handleBulkIssueCards}
                className="px-3.5 py-2 font-bold bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{issuingBulk ? 'جارٍ الإصدار...' : 'إصدار جماعي للكارنيهات'}</span>
              </button>
            )}
            <button type="button" onClick={() => exportCsv('members.csv', members)} className="px-3 py-2 border border-slate-300 rounded-lg inline-flex items-center gap-1 whitespace-nowrap">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            {canCreateMember && (
              <button type="button" onClick={openAdd} className="px-3 py-2 font-semibold bg-blue-700 text-white rounded-lg inline-flex items-center gap-1 whitespace-nowrap">
                <Plus className="w-3.5 h-3.5" /> إضافة عضو
              </button>
            )}
          </div>
        </div>

        {/* 6 Styled Arabic RTL Excel Reports Bar */}
        {canExportXlsx && (
          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-slate-700 inline-flex items-center gap-1 me-1">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> تقارير Excel المعتمدة:
            </span>
            {[
              { id: 'all', label: 'التقرير الكامل للأعضاء' },
              { id: 'committee', label: 'تقرير اللجنة المحددة' },
              { id: 'leadership', label: 'تقرير القيادات والمناصب' },
              { id: 'trainers', label: 'تقرير المدربين المعتمدين' },
              { id: 'applications', label: 'تقرير طلبات الانضمام' },
              { id: 'summary', label: 'الملخص الإحصائي للجان العشر' }
            ].map((rep) => (
              <button
                key={rep.id}
                type="button"
                disabled={exportingXlsx}
                onClick={() => void handleExportMembersXlsx(rep.id as any)}
                className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 font-semibold whitespace-nowrap disabled:opacity-50"
              >
                {rep.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bulk Selection Action Bar */}
      {selectedIds.length > 0 && canEditMember && (
        <div className="bg-slate-900 text-white rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold font-mono-num tabular-nums">تم تحديد {selectedIds.length} عضو</span>
            <button type="button" onClick={() => setSelectedIds([])} className="text-slate-300 hover:text-white underline">
              إلغاء التحديد
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={bulkBusy} onClick={() => void runBulkAction('activate')} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 rounded-lg font-semibold whitespace-nowrap">
              تفعيل
            </button>
            <button type="button" disabled={bulkBusy} onClick={() => void runBulkAction('suspend')} className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 rounded-lg font-semibold whitespace-nowrap">
              إيقاف
            </button>
            <button type="button" disabled={bulkBusy} onClick={() => void runBulkAction('issue_cards')} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded-lg font-semibold whitespace-nowrap">
              إصدار كارنيهات
            </button>
            <button type="button" disabled={bulkBusy} onClick={() => void runBulkAction('archive')} className="px-3 py-1.5 bg-red-600 hover:bg-red-500 rounded-lg font-semibold whitespace-nowrap">
              أرشفة المحددين
            </button>
            {!isCommitteeScoped && (
              <div className="flex items-center gap-1.5 border-s border-slate-700 ps-2">
                <select
                  value={bulkTargetCommitteeId}
                  onChange={(e) => setBulkTargetCommitteeId(e.target.value)}
                  className="px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white"
                >
                  <option value="">-- نقل إلى لجنة --</option>
                  {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                </select>
                <button
                  type="button"
                  disabled={bulkBusy || !bulkTargetCommitteeId}
                  onClick={() => void runBulkAction('transfer_committee')}
                  className="px-3 py-1.5 bg-cyan-500 text-slate-950 rounded-lg font-bold whitespace-nowrap disabled:opacity-40"
                >
                  نقل
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 14-Column Institutional RTL Members Table */}
      {(() => {
        const effectiveSize = pageSize === 0 ? Math.max(1, members.length) : pageSize;
        const totalPages = Math.max(1, Math.ceil(members.length / effectiveSize));
        const safePage = Math.min(page, totalPages);
        const startIdx = (safePage - 1) * effectiveSize;
        const pagedMembers = pageSize === 0 ? members : members.slice(startIdx, startIdx + effectiveSize);
        const allPageSelected = pagedMembers.length > 0 && pagedMembers.every((m) => selectedIds.includes(m.id));

        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-start">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 whitespace-nowrap">
                  <tr>
                    <th className="py-2.5 px-2.5 text-start">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={allPageSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(Array.from(new Set([...selectedIds, ...pagedMembers.map((x) => x.id)])));
                            } else {
                              setSelectedIds(selectedIds.filter((id) => !pagedMembers.some((x) => x.id === id)));
                            }
                          }}
                        />
                        <span>#</span>
                      </div>
                    </th>
                    <th className="py-2.5 px-2 text-start">الصورة</th>
                    <th className="py-2.5 px-2.5 text-start">
                      <button type="button" onClick={() => toggleSort('member_number')} className="inline-flex items-center gap-1 font-semibold hover:text-slate-950">
                        <span>رقم العضوية</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2.5 text-start">
                      <button type="button" onClick={() => toggleSort('full_name')} className="inline-flex items-center gap-1 font-semibold hover:text-slate-950">
                        <span>الاسم</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2.5 text-start">البريد الإلكتروني</th>
                    <th className="py-2.5 px-2.5 text-start">الهاتف</th>
                    <th className="py-2.5 px-2.5 text-start">
                      <button type="button" onClick={() => toggleSort('committee_name')} className="inline-flex items-center gap-1 font-semibold hover:text-slate-950">
                        <span>اللجنة</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2.5 text-start">المنصب / الدور</th>
                    <th className="py-2.5 px-2.5 text-start">
                      <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 font-semibold hover:text-slate-950">
                        <span>الحالة</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2.5 text-start">
                      <button type="button" onClick={() => toggleSort('joined_at')} className="inline-flex items-center gap-1 font-semibold hover:text-slate-950">
                        <span>تاريخ الانضمام</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2.5 text-start">تاريخ الانتهاء</th>
                    <th className="py-2.5 px-2.5 text-start">الكارنيه</th>
                    <th className="py-2.5 px-2.5 text-start">حالة الصورة</th>
                    <th className="py-2.5 px-2.5 text-start">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedMembers.length === 0 ? (
                    <tr><td colSpan={14} className="py-8 text-center text-slate-500">لا يوجد أعضاء مطابقون للمعايير المحددة</td></tr>
                  ) : (
                    pagedMembers.map((m, idx) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-2.5 font-mono-num tabular-nums text-slate-500 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(m.id)}
                              onChange={(e) =>
                                setSelectedIds((prev) =>
                                  e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                                )
                              }
                            />
                            <span>{startIdx + idx + 1}</span>
                          </div>
                        </td>
                        <td className="py-2 px-2">
                          <div className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                            <SafeImage src={m.avatar_url} alt={m.full_name} fallbackTitle={m.full_name} className="w-full h-full object-cover" />
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 font-mono-num tabular-nums font-bold text-blue-700 whitespace-nowrap">
                          <button type="button" onClick={() => void openFullProfile(m.id)} className="hover:underline">
                            {m.member_number}
                          </button>
                        </td>
                        <td className="py-2.5 px-2.5 font-semibold text-slate-900 whitespace-nowrap">
                          <button type="button" onClick={() => void openFullProfile(m.id)} className="hover:text-blue-700 text-start">
                            {m.full_name}
                          </button>
                        </td>
                        <td className="py-2.5 px-2.5 font-mono-num text-[11px] text-slate-600 whitespace-nowrap">{m.email || '—'}</td>
                        <td className="py-2.5 px-2.5 font-mono-num tabular-nums text-slate-700 whitespace-nowrap">{m.phone || '—'}</td>
                        <td className="py-2.5 px-2.5 text-slate-700 whitespace-nowrap">{m.committee_name || 'عام'}</td>
                        <td className="py-2.5 px-2.5 text-slate-800 font-medium whitespace-nowrap">
                          <span>{m.position_title}</span>
                          {(m.is_certified_trainer === 1 || m.trainer_request_status === 'approved') && (
                            <span className="ms-1 text-[10px] text-emerald-700 font-bold">(مدرب)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 font-semibold whitespace-nowrap">
                          <span
                            className={
                              m.status === 'active'
                                ? 'text-emerald-700'
                                : m.status === 'archived'
                                  ? 'text-slate-600'
                                  : 'text-amber-700'
                            }
                          >
                            {m.status === 'active'
                              ? 'نشط'
                              : m.status === 'suspended'
                                ? 'موقوف'
                                : m.status === 'archived'
                                  ? 'مؤرشف'
                                  : 'منتهي'}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 font-mono-num tabular-nums text-slate-500 whitespace-nowrap">{m.joined_at || '—'}</td>
                        <td className="py-2.5 px-2.5 font-mono-num tabular-nums text-slate-500 whitespace-nowrap">{m.expires_at || 'دائم'}</td>
                        <td className="py-2.5 px-2.5 font-mono-num tabular-nums whitespace-nowrap">
                          {m.card_number ? (
                            <span className={`font-bold ${m.card_status === 'active' ? 'text-emerald-700' : 'text-amber-700'}`}>
                              {m.card_number}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-sans">لم يُصدر</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          {m.avatar_approval_status === 'pending' && m.pending_avatar_url ? (
                            <button
                              type="button"
                              onClick={() => setShowPhotoQueue(true)}
                              className="text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded font-bold text-[10px]"
                            >
                              صورة معلقة
                            </button>
                          ) : m.avatar_approval_status === 'rejected' ? (
                            <span className="text-red-700 text-[10px] font-bold">مرفوضة</span>
                          ) : m.avatar_url ? (
                            <span className="text-emerald-700 text-[10px] font-semibold">معتمدة</span>
                          ) : (
                            <span className="text-slate-400 text-[10px]">بدون صورة</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openFullProfile(m.id)}
                              className="px-2 py-1 border border-slate-200 hover:border-blue-500 text-slate-700 rounded font-semibold"
                              title="عرض الملف الكامل والسجل"
                            >
                              الملف
                            </button>
                            {m.status === 'archived' ? (
                              canEditMember && (
                                <button
                                  type="button"
                                  onClick={() => void restoreMember(m.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold"
                                >
                                  <ArchiveRestore className="w-3 h-3" /> استعادة
                                </button>
                              )
                            ) : (
                              <>
                                {m.card_number ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void openMemberCardPreview(m)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                                    >
                                      <Eye className="w-3 h-3" /> الكارنيه
                                    </button>
                                    {canEditMember && (
                                      <button
                                        type="button"
                                        disabled={busyMemberId === m.id}
                                        onClick={() => setReissueConfirmMember(m)}
                                        className="p-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 disabled:opacity-50"
                                        title="إعادة إصدار الكارنيه"
                                      >
                                        <RefreshCw className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyMemberId === m.id}
                                    onClick={() => void issueCardForMember(m)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-700 text-white font-semibold disabled:opacity-50"
                                  >
                                    <CreditCard className="w-3 h-3" /> إصدار
                                  </button>
                                )}
                                {canEditMember && (
                                  <>
                                    <button type="button" onClick={() => openEdit(m)} className="px-2 py-1 text-blue-700 font-semibold hover:underline">
                                      تعديل
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPwdModalMember(m);
                                        setPwdInput('');
                                        setPwdResult(null);
                                        setPwdError('');
                                      }}
                                      className={`p-1 rounded ${m.has_account ? 'text-emerald-700 hover:bg-emerald-50' : 'text-slate-500 hover:bg-slate-100'}`}
                                      title="تعيين / تفعيل كلمة المرور"
                                    >
                                      <KeyRound className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                {(canDeleteMember || canEditMember) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setArchiveConfirmMember(m);
                                      setArchiveMemberReason('');
                                    }}
                                    className="p-1 text-amber-700 hover:bg-amber-50 rounded"
                                    title="أرشفة العضو"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-600 font-mono-num tabular-nums">
                <span>إجمالي النتائج: {members.length}</span>
                <span>·</span>
                <span>عرض:</span>
                {[25, 50, 100, 0].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => {
                      setPageSize(sz);
                      setPage(1);
                    }}
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      pageSize === sz ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {sz === 0 ? 'الكل' : sz}
                  </button>
                ))}
              </div>
              {pageSize > 0 && totalPages > 1 && (
                <div className="flex items-center gap-2 font-mono-num tabular-nums">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 border border-slate-300 bg-white rounded disabled:opacity-40"
                  >
                    السابق
                  </button>
                  <span>صفحة {safePage} من {totalPages}</span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 border border-slate-300 bg-white rounded disabled:opacity-40"
                  >
                    التالي
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Archive Member Confirmation Modal (Replaces Hard Delete) */}
      {archiveConfirmMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold font-display text-slate-950">تأكيد أرشفة العضو</h3>
              <button type="button" onClick={() => setArchiveConfirmMember(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <p className="text-slate-700 leading-relaxed">
              الحذف النهائي للأعضاء معطّل لحماية البيانات وأرقام العضوية والكارنيهات. عند أرشفة العضو{' '}
              <strong>{archiveConfirmMember.full_name}</strong> (رقم{' '}
              <span className="font-mono-num font-bold text-blue-700">{archiveConfirmMember.member_number}</span>) سيتم نقله إلى تبويب الأرشيف مع الاحتفاظ بجميع سجلاته.
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">سبب الأرشفة (اختياري)</label>
              <input
                value={archiveMemberReason}
                onChange={(e) => setArchiveMemberReason(e.target.value)}
                placeholder="مثال: تجميد عضوية مؤقت..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveConfirmMember(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void confirmArchiveMember()}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold inline-flex items-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5" /> تأكيد الأرشفة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Missing Member Exact-Number Restore Modal */}
      {restoreModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 border border-slate-200 max-h-[92vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold font-display text-slate-950">استعادة عضو مفقود برقم العضوية والكارنيه الأصلي</h3>
                <p className="text-slate-500 mt-0.5">
                  يُدخل العضو بنفس رقم عضويته وكارنيه وتاريخ إصداره الأصلي دون المساس بالأعضاء الحاليين.
                </p>
              </div>
              <button type="button" onClick={() => setRestoreModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={submitRestoreMissingMember} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">رقم العضوية الأصلي *</span>
                  <input
                    required
                    value={restoreForm.member_number}
                    onChange={(e) => setRestoreForm({ ...restoreForm, member_number: e.target.value })}
                    placeholder="مثال: 000005"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">رقم الكارنيه (اتركه فارغًا للمطابقة)</span>
                  <input
                    value={restoreForm.card_number}
                    onChange={(e) => setRestoreForm({ ...restoreForm, card_number: e.target.value })}
                    placeholder="يُستخدم رقم العضوية تلقائيًا"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">الاسم بالكامل *</span>
                  <input
                    required
                    value={restoreForm.full_name}
                    onChange={(e) => setRestoreForm({ ...restoreForm, full_name: e.target.value })}
                    placeholder="الاسم الرباعي للعضو"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">رقم الهاتف</span>
                  <input
                    value={restoreForm.phone}
                    onChange={(e) => setRestoreForm({ ...restoreForm, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">البريد الإلكتروني</span>
                  <input
                    type="email"
                    value={restoreForm.email}
                    onChange={(e) => setRestoreForm({ ...restoreForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">الرقم القومي</span>
                  <input
                    maxLength={14}
                    value={restoreForm.national_id_number}
                    onChange={(e) => setRestoreForm({ ...restoreForm, national_id_number: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">المحافظة</span>
                  <input
                    value={restoreForm.governorate}
                    onChange={(e) => setRestoreForm({ ...restoreForm, governorate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">اللجنة</span>
                  <select
                    value={restoreForm.committee_id}
                    onChange={(e) => setRestoreForm({ ...restoreForm, committee_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- اختر اللجنة --</option>
                    {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">المنصب / الصفة</span>
                  <input
                    list="sdg-position-presets-members"
                    value={restoreForm.position_title}
                    onChange={(e) => setRestoreForm({ ...restoreForm, position_title: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">تاريخ التسجيل الأصلي</span>
                  <input
                    type="date"
                    value={restoreForm.joined_at}
                    onChange={(e) => setRestoreForm({ ...restoreForm, joined_at: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">تاريخ إصدار الكارنيه</span>
                  <input
                    type="date"
                    value={restoreForm.issue_date}
                    onChange={(e) => setRestoreForm({ ...restoreForm, issue_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
                <div className="space-y-1">
                  <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={restoreForm.no_expiry}
                      onChange={(e) => setRestoreForm({ ...restoreForm, no_expiry: e.target.checked })}
                    />
                    <span>كارنيه دائم (بدون انتهاء)</span>
                  </label>
                  {!restoreForm.no_expiry && (
                    <input
                      type="date"
                      value={restoreForm.expires_at}
                      onChange={(e) => setRestoreForm({ ...restoreForm, expires_at: e.target.value })}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-2 font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={restoreForm.wants_training_team}
                    onChange={(e) => setRestoreForm({ ...restoreForm, wants_training_team: e.target.checked })}
                  />
                  <span>متقدم لفريق التدريب</span>
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={restoreForm.wants_admin_role}
                    onChange={(e) => setRestoreForm({ ...restoreForm, wants_admin_role: e.target.checked })}
                  />
                  <span>متقدم لمنصب بالهيكل الإداري</span>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">ملاحظة الاستعادة (تُسجل في سجل العمليات)</span>
                <input
                  value={restoreForm.restore_notes}
                  onChange={(e) => setRestoreForm({ ...restoreForm, restore_notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestoreModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submittingRestore}
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{submittingRestore ? 'جارٍ الاستعادة...' : 'استعادة العضو وإصدار كارنيه'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unified Member Card Preview Modal (1 Front + 1 Back + PDF/PNG/Print) */}
      {previewMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-6xl w-full p-5 sm:p-6 space-y-4 border border-slate-200 max-h-[94vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 no-print">
              <div>
                <h3 className="text-base font-bold font-display text-slate-950">
                  معاينة الكارنيه الموحد — {previewMember.full_name}
                </h3>
                <p className="text-xs text-slate-500 font-mono-num">
                  رقم العضوية: {previewMember.member_number} · رقم الكارنيه: {previewMember.card_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMember(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cardDesignMeta.design ? (
              <ElectronicCardView
                member={{
                  full_name: previewMember.full_name,
                  full_name_en: previewMember.full_name_en,
                  member_number: previewMember.member_number,
                  national_id_number: previewMember.national_id_number,
                  card_number: previewMember.card_number || previewMember.member_number,
                  committee_name: previewMember.committee_name || 'عام',
                  position_title: previewMember.position_title || 'عضو عامل',
                  governorate: previewMember.governorate || '',
                  avatar_url: previewMember.avatar_url || '',
                  issue_date: previewMember.card_issue_date || previewMember.joined_at || new Date().toISOString().slice(0, 10),
                  expiry_date: previewMember.card_expiry_date ?? previewMember.expires_at ?? '',
                  card_status: previewMember.card_status || 'active'
                }}
                design={cardDesignMeta.design}
                logos={cardDesignMeta.logos}
                qrDataUrl=""
                allowDownload={true}
              />
            ) : (
              <div className="py-10 text-center text-xs text-slate-500">جارٍ تحميل بيانات التصميم والشعارات...</div>
            )}
          </div>
        </div>
      )}

      {/* Explicit Reissue Confirmation Modal */}
      {reissueConfirmMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold font-display text-slate-950">تأكيد إعادة إصدار الكارنيه</h3>
              <button type="button" onClick={() => setReissueConfirmMember(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <p className="text-slate-700 leading-relaxed">
              هل تريد تأكيد <strong>إعادة إصدار كارنيه العضو ({reissueConfirmMember.full_name})</strong>؟
              سيتم تحديث تاريخ الإصدار والتصميم ورمز التحقق QR على نفس الكارنيه رقم{' '}
              <span className="font-mono-num font-bold text-blue-700">{reissueConfirmMember.card_number}</span>{' '}
              دون إنشاء أي نسخة مكررة في قاعدة البيانات.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReissueConfirmMember(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busyMemberId === reissueConfirmMember.id}
                onClick={() => void confirmReissueCard()}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{busyMemberId === reissueConfirmMember.id ? 'جارٍ إعادة الإصدار...' : 'تأكيد إعادة الإصدار'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-display">{editing ? 'تعديل بيانات العضو' : 'إضافة عضو جديد'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={saveMember} className="space-y-3 text-xs">
              {errorMsg && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg font-semibold">{errorMsg}</div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="الاسم بالكامل *" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="رقم العضوية (تلقائي إذا تُرك فارغًا)" value={form.member_number} onChange={(e) => setForm({ ...form, member_number: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="الرقم القومي (14 رقمًا)" inputMode="numeric" maxLength={14} value={form.national_id_number} onChange={(e) => setForm({ ...form, national_id_number: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
                <input placeholder="المحافظة" value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <input placeholder="المنطقة / المركز" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="البريد الإلكتروني" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="رقم الهاتف" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
                <input placeholder="رقم الواتساب" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
                <input placeholder="المؤهل" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="الجامعة / المدرسة" value={form.university_school} onChange={(e) => setForm({ ...form, university_school: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="التخصص" value={form.major} onChange={(e) => setForm({ ...form, major: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="سنة التخرج" value={form.graduation_year} onChange={(e) => setForm({ ...form, graduation_year: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select value={form.committee_id} onChange={(e) => setForm({ ...form, committee_id: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg">
                  <option value="">-- اللجنة --</option>
                  {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                </select>
                <input list="sdg-position-presets-members" placeholder="المنصب (منسق عام محافظة / رئيس لجنة...)" value={form.position_title} onChange={(e) => setForm({ ...form, position_title: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <datalist id="sdg-position-presets-members">
                  <option value="رئيس المبادرة" />
                  <option value="نائب رئيس المبادرة" />
                  <option value="عضو عامل" />
                  <option value="عضو لجنة" />
                  <option value="منسق عام لجنة" />
                  <option value="نائب رئيس لجنة" />
                  <option value="رئيس لجنة" />
                  <option value="منسق عام محافظة" />
                  <option value="نائب منسق عام محافظة" />
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg">
                  <option value="active">نشط</option>
                  <option value="suspended">موقوف</option>
                  <option value="expired">منتهي</option>
                </select>
                <div className="space-y-1">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.no_expiry}
                      onChange={(e) => setForm({ ...form, no_expiry: e.target.checked, expires_at: e.target.checked ? '' : form.expires_at })}
                    />
                    <span>بدون تاريخ انتهاء (دائم)</span>
                  </label>
                  {!form.no_expiry && (
                    <input type="date" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg" />
                  )}
                </div>
              </div>
              <SmartFileUploader
                label="الصورة الشخصية للعضو (تُجهز تلقائيًا للكارنيه)"
                accept="image"
                enableCrop
                cameraFacing="user"
                useAuth
                uploadUrl="/api/admin/upload?folder=avatars"
                value={form.avatar_url}
                onUploaded={(url) => setForm((prev) => ({ ...prev, avatar_url: url }))}
                onRemove={() => setForm((prev) => ({ ...prev, avatar_url: '' }))}
              />
              {editing && (form.wants_training_team || form.wants_admin_role) && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                  <p className="font-bold text-slate-900">مراجعة واعتماد طلبات التدريب والهيكل الإداري</p>

                  {form.wants_training_team && (
                    <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 inline-flex items-center gap-1">
                          <GraduationCap className="w-3.5 h-3.5 text-blue-700" /> طلب الانضمام لفريق التدريب
                        </span>
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${getTrackBadge(form.trainer_request_status, true).cls}`}>
                          {getTrackBadge(form.trainer_request_status, true).label}
                        </span>
                      </div>
                      <p className="text-slate-700">
                        <strong>التخصص:</strong> {form.training_specialization || '—'} · <strong>الخبرة:</strong> {form.training_experience_years || '—'}
                      </p>
                      {memberCertBlob && (
                        <div className="space-y-1.5">
                          <a
                            href={memberCertBlob.url}
                            download={`member-${form.member_number}-trainer-cert${memberCertBlob.isPdf ? '.pdf' : '.jpg'}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-700 text-white rounded-md font-semibold text-[11px]"
                          >
                            <FileText className="w-3 h-3" /> تحميل / عرض شهادة اعتماد المدرب
                          </a>
                          {!memberCertBlob.isPdf && (
                            <img src={memberCertBlob.url} alt="شهادة اعتماد المدرب" className="max-h-40 rounded-lg border border-slate-200 object-contain" />
                          )}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <select
                          value={form.trainer_request_status}
                          onChange={(e) => setForm({ ...form, trainer_request_status: e.target.value })}
                          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="pending">قيد المراجعة</option>
                          <option value="approved">مقبول (اعتماد كمدرب)</option>
                          <option value="rejected">مرفوض</option>
                        </select>
                        <input
                          placeholder="ملاحظات مراجعة التدريب"
                          value={form.trainer_review_notes}
                          onChange={(e) => setForm({ ...form, trainer_review_notes: e.target.value })}
                          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {form.wants_admin_role && (
                    <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 inline-flex items-center gap-1">
                          <Briefcase className="w-3.5 h-3.5 text-blue-700" /> طلب الهيكل الإداري ({form.requested_admin_role || '—'})
                        </span>
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${getTrackBadge(form.admin_role_request_status, true).cls}`}>
                          {getTrackBadge(form.admin_role_request_status, true).label}
                        </span>
                      </div>
                      <p className="text-slate-700">
                        <strong>الإدارة/القسم:</strong> {form.requested_admin_department || '—'} · <strong>المحافظة:</strong> {form.requested_admin_governorate || '—'}
                      </p>
                      <p className="text-slate-600"><strong>الخبرات القيادية:</strong> {form.admin_leadership_experience || '—'}</p>
                      <p className="text-slate-600"><strong>المهارات:</strong> {form.admin_skills_summary || '—'}</p>
                      <p className="text-slate-600"><strong>سبب التقديم:</strong> {form.admin_role_motivation || '—'}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <select
                          value={form.admin_role_request_status}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm((prev) => {
                              const nextRole = val === 'approved' && !prev.approved_admin_role ? prev.requested_admin_role : prev.approved_admin_role;
                              return {
                                ...prev,
                                admin_role_request_status: val,
                                approved_admin_role: nextRole,
                                position_title: val === 'approved' && nextRole ? nextRole : prev.position_title
                              };
                            });
                          }}
                          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="pending">قيد المراجعة</option>
                          <option value="approved">مقبول (اعتماد المنصب الإداري)</option>
                          <option value="rejected">مرفوض</option>
                        </select>
                        <input
                          list="sdg-position-presets-members"
                          placeholder="المنصب الفعلي المعتمد"
                          value={form.approved_admin_role}
                          onChange={(e) => {
                            const v = e.target.value;
                            setForm((prev) => ({
                              ...prev,
                              approved_admin_role: v,
                              position_title: prev.admin_role_request_status === 'approved' && v ? v : prev.position_title
                            }));
                          }}
                          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Save className="w-4 h-4" /> حفظ بيانات العضو
              </button>
            </form>
          </div>
        </div>
      )}

      {pwdModalMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-display">تفعيل / تعيين كلمة مرور العضو</h3>
              <button type="button" onClick={() => setPwdModalMember(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <p className="font-bold text-slate-900">{pwdModalMember.full_name}</p>
              <p className="font-mono-num">{pwdModalMember.email || 'لا يوجد بريد إلكتروني مسجل'}</p>
            </div>

            {pwdError && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{pwdError}</div>}

            {pwdResult ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3 text-xs text-emerald-900">
                <p className="font-bold">{pwdResult.message}</p>
                <div className="bg-white border border-emerald-200 rounded-lg p-3 space-y-1 font-mono-num">
                  <p>البريد: {pwdResult.email}</p>
                  <p>كلمة المرور: <strong>{pwdResult.password}</strong></p>
                </div>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(`البريد: ${pwdResult.email}\nكلمة المرور: ${pwdResult.password}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 text-white rounded-lg font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" /> نسخ بيانات الدخول
                </button>
              </div>
            ) : (
              <form onSubmit={activateMemberPassword} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">كلمة المرور الجديدة (اتركها فارغة للتوليد التلقائي)</label>
                  <input
                    type="text"
                    value={pwdInput}
                    onChange={(e) => setPwdInput(e.target.value)}
                    placeholder="مثال: SafeGen2026 (8 أحرف على الأقل أو فارغ)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <button type="submit" className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold">
                  تفعيل وحفظ كلمة المرور
                </button>
              </form>
            )}
          </div>
        </div>
      )}
      {/* Full Member Profile, Trainer Accreditation & Audit History Modal */}
      {fullProfileData?.member && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 space-y-4 border border-slate-200 max-h-[92vh] overflow-y-auto text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                  <SafeImage src={fullProfileData.member.avatar_url} alt={fullProfileData.member.full_name} fallbackTitle={fullProfileData.member.full_name} className="w-full h-full object-cover" />
                </div>
                <div>
                  <h3 className="text-base font-bold font-display text-slate-950">{fullProfileData.member.full_name}</h3>
                  <p className="font-mono-num text-slate-500">
                    {fullProfileData.member.member_number} · {fullProfileData.member.committee_name || 'عام'} · {fullProfileData.member.position_title}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setFullProfileData(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2.5">
              {[
                { id: 'profile', label: 'البيانات والاعتماد التدريبي' },
                { id: 'positions', label: `سجل المناصب (${fullProfileData.assignmentsHistory?.length || 0})` },
                { id: 'logs', label: `تعديلات التواصل (${fullProfileData.profileLogs?.length || 0})` },
                { id: 'cards', label: `سجل الكارنيه (${fullProfileData.cardHistory?.length || 0})` }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFullProfileTab(t.id as any)}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    fullProfileTab === t.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {fullProfileTab === 'profile' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <div><p className="text-slate-500">البريد</p><p className="font-mono-num font-semibold">{fullProfileData.member.email || '—'}</p></div>
                  <div><p className="text-slate-500">الهاتف</p><p className="font-mono-num font-semibold">{fullProfileData.member.phone || '—'}</p></div>
                  <div><p className="text-slate-500">الواتساب</p><p className="font-mono-num font-semibold">{fullProfileData.member.whatsapp || '—'}</p></div>
                  <div><p className="text-slate-500">المحافظة</p><p className="font-semibold">{fullProfileData.member.governorate || '—'} {fullProfileData.member.area ? `(${fullProfileData.member.area})` : ''}</p></div>
                  <div><p className="text-slate-500">الجامعة / المؤهل</p><p className="font-semibold">{fullProfileData.member.university_school || fullProfileData.member.qualification || '—'}</p></div>
                  <div><p className="text-slate-500">التخصص</p><p className="font-semibold">{fullProfileData.member.major || '—'}</p></div>
                  <div><p className="text-slate-500">تاريخ الانضمام</p><p className="font-mono-num font-semibold">{fullProfileData.member.joined_at || '—'}</p></div>
                  <div><p className="text-slate-500">رقم الكارنيه</p><p className="font-mono-num font-bold text-blue-700">{fullProfileData.card?.card_number || 'غير مُصدر'}</p></div>
                </div>

                {(fullProfileData.member.is_certified_trainer === 1 || fullProfileData.member.wants_training_team === 1 || fullProfileData.member.trainer_certificate_url) && (
                  <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-slate-950 flex items-center gap-1.5">
                        <Award className="w-4 h-4 text-blue-700" /> بيانات اعتماد المدرب المعتمد
                      </h4>
                      <span className={`px-2 py-0.5 rounded font-bold text-[11px] border ${getTrackBadge(fullProfileData.member.trainer_request_status, true).cls}`}>
                        {getTrackBadge(fullProfileData.member.trainer_request_status, true).label}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div><p className="text-slate-500">التخصص التدريبي</p><p className="font-semibold">{fullProfileData.member.training_specialization || '—'}</p></div>
                      <div><p className="text-slate-500">سنوات الخبرة</p><p className="font-semibold">{fullProfileData.member.training_experience_years || '—'}</p></div>
                      <div><p className="text-slate-500">جهة الاعتماد</p><p className="font-semibold">{fullProfileData.member.cert_issuer || '—'}</p></div>
                      <div><p className="text-slate-500">رقم الشهادة</p><p className="font-mono-num font-semibold">{fullProfileData.member.cert_number || '—'}</p></div>
                    </div>
                    {canEditMember && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          value={trainerReviewNotes}
                          onChange={(e) => setTrainerReviewNotes(e.target.value)}
                          placeholder="ملاحظات مراجعة شهادة المدرب..."
                          className="flex-1 min-w-[200px] px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                        <button
                          type="button"
                          disabled={trainerReviewBusy}
                          onClick={() => void handleTrainerAccreditationDecision(fullProfileData.member.id, 'approved')}
                          className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold disabled:opacity-50"
                        >
                          اعتماد كمدرب
                        </button>
                        <button
                          type="button"
                          disabled={trainerReviewBusy}
                          onClick={() => void handleTrainerAccreditationDecision(fullProfileData.member.id, 'rejected')}
                          className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold disabled:opacity-50"
                        >
                          رفض الاعتماد
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {fullProfileTab === 'positions' && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {!fullProfileData.assignmentsHistory?.length ? (
                  <p className="p-6 text-center text-slate-400">لا يوجد سجل مناصب إضافي</p>
                ) : (
                  fullProfileData.assignmentsHistory.map((h: any) => (
                    <div key={h.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900">{h.position_title} — {h.committee_name || 'القيادة العليا'}</p>
                        <p className="text-slate-500">{h.notes} · بواسطة {h.assigned_by}</p>
                      </div>
                      <span className="font-mono-num text-slate-600 whitespace-nowrap">
                        {h.started_at} {h.is_current ? '· حالي' : `← ${h.ended_at || ''}`}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {fullProfileTab === 'logs' && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {!fullProfileData.profileLogs?.length ? (
                  <p className="p-6 text-center text-slate-400">لم تُسجَّل تعديلات على ملف التواصل</p>
                ) : (
                  fullProfileData.profileLogs.map((l: any) => (
                    <div key={l.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900">{l.field_name}</p>
                        <p className="text-slate-600 font-mono-num">{l.old_value} ← {l.new_value}</p>
                      </div>
                      <span className="font-mono-num text-slate-400 whitespace-nowrap">{l.actor_email} · {String(l.created_at || '').slice(0, 16)}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {fullProfileTab === 'cards' && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {!fullProfileData.cardHistory?.length ? (
                  <p className="p-6 text-center text-slate-400">لا يوجد سجل أحداث للكارنيه بعد</p>
                ) : (
                  fullProfileData.cardHistory.map((ch: any) => (
                    <div key={ch.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900">{ch.details_ar || ch.event_type}</p>
                        <p className="text-slate-500 font-mono-num">كارنيه #{ch.card_number} · بواسطة {ch.actor_email}</p>
                      </div>
                      <span className="font-mono-num text-slate-400 whitespace-nowrap">{String(ch.created_at || '').slice(0, 16)}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
