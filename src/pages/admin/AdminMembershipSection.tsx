import React, { useEffect, useState } from 'react';
import { Award, Check, CheckCircle2, Copy, CreditCard, Download, Edit3, Eye, EyeOff, FileSpreadsheet, FileText, GraduationCap, HelpCircle, History, KeyRound, Plus, Save, Search, ShieldAlert, Trash2, Upload, UserCircle, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { exportCsv, uploadAdminFileWithMeta, validateAdminUploadFile } from './adminHelpers';
import { apiFetch } from '../../lib/authFetch';
import { EGYPTIAN_GOVERNORATES } from '../../lib/egyptianNationalId';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import { ElectronicCardView } from '../../components/ElectronicCardView';
import { CertificateView } from '../../components/CertificateView';
import type { JoinQuestion } from '../../types';

async function downloadAuthenticatedXlsx(url: string, filename: string) {
  const res = await apiFetch(url);
  if (!res.ok) {
    throw new Error('تعذر تصدير ملف Excel');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export const AdminApplicationsTab: React.FC = () => {
  const { committees, refreshBootstrap } = useApp();
  const [apps, setApps] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('');
  const [governorateFilter, setGovernorateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [reviewing, setReviewing] = useState<any>(null);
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
    academic_year: '',
    university_school: '',
    major: '',
    graduation_year: '',
    preferred_committee_id: '',
    skills: '',
    experiences: '',
    reason: '',
    status: 'accepted',
    assigned_committee_id: '',
    position_title: 'عضو عامل',
    admin_notes: '',
    trainer_request_status: 'none',
    trainer_review_notes: '',
    issue_card: true
  });

  // Dynamic Join Questions Manager
  const [showQuestions, setShowQuestions] = useState(false);
  const [questions, setQuestions] = useState<JoinQuestion[]>([]);
  const [editingQ, setEditingQ] = useState<JoinQuestion | null>(null);
  const [qForm, setQForm] = useState({ question_ar: '', question_en: '', field_type: 'text', optionsText: '', is_required: false });

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3000);
  };

  const buildFilterQs = () => {
    const qs = new URLSearchParams();
    if (statusFilter) qs.set('status', statusFilter);
    if (committeeFilter) qs.set('committee_id', committeeFilter);
    if (governorateFilter) qs.set('governorate', governorateFilter);
    if (search) qs.set('search', search);
    return qs.toString();
  };

  const load = () => {
    const qs = buildFilterQs();
    return apiFetch(`/api/admin/applications?${qs}`)
      .then((r) => r.json())
      .then((d) => setApps(Array.isArray(d) ? d : []));
  };

  const loadQuestions = () => {
    return apiFetch('/api/admin/join-questions')
      .then((r) => r.json())
      .then((d) => setQuestions(Array.isArray(d) ? d : []));
  };

  useEffect(() => {
    load();
  }, [statusFilter, committeeFilter, governorateFilter]);

  useEffect(() => {
    loadQuestions();
  }, []);

  const saveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = qForm.optionsText
      .split(/[\n,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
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
    if (res.ok) {
      setEditingQ(null);
      setQForm({ question_ar: '', question_en: '', field_type: 'text', optionsText: '', is_required: false });
      await loadQuestions();
      await refreshBootstrap();
      flash(editingQ ? 'تم تعديل وحفظ السؤال بنجاح ✓' : 'تمت إضافة وحفظ السؤال الجديد بنجاح ✓');
    }
  };

  const toggleQuestion = async (q: JoinQuestion, patch: Partial<JoinQuestion>) => {
    await apiFetch(`/api/admin/join-questions/${q.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    });
    await loadQuestions();
    await refreshBootstrap();
    flash('تم حفظ حالة السؤال ✓');
  };

  const deleteQuestion = async (id: number) => {
    await apiFetch(`/api/admin/join-questions/${id}`, { method: 'DELETE' });
    await loadQuestions();
    await refreshBootstrap();
    flash('تم حذف السؤال بنجاح ✓');
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    await apiFetch(`/api/admin/applications/${reviewing.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reviewForm)
    });
    setReviewing(null);
    await load();
    flash('تم حفظ تعديل البيانات والقرار بنجاح ✓');
  };

  const removeApp = async (id: number) => {
    await apiFetch(`/api/admin/applications/${id}`, { method: 'DELETE' });
    await load();
    flash('تم حذف الطلب بنجاح ✓');
  };

  const renderCustomAnswers = (jsonStr?: string) => {
    if (!jsonStr) return null;
    try {
      const parsed = JSON.parse(jsonStr);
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

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="طلبات العضوية والانضمام"
        notice={notice}
        onSave={async () => {
          await load();
          await loadQuestions();
          await refreshBootstrap();
          flash('تم حفظ ومزامنة طلبات العضوية والأسئلة بنجاح ✓');
        }}
      />

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم، رقم الطلب، الهاتف..."
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg w-52"
          />
          <button type="button" onClick={load} className="px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg inline-flex items-center gap-1">
            <Search className="w-3.5 h-3.5" /> بحث
          </button>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg">
            <option value="">جميع الحالات (5)</option>
            <option value="new">جديد</option>
            <option value="under_review">قيد المراجعة</option>
            <option value="needs_info">مطلوب استكمال بيانات</option>
            <option value="accepted">مقبول</option>
            <option value="rejected">مرفوض</option>
          </select>
          <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg">
            <option value="">كل اللجان (13)</option>
            {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
          </select>
          <select value={governorateFilter} onChange={(e) => setGovernorateFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg">
            <option value="">كل المحافظات</option>
            {Object.values(EGYPTIAN_GOVERNORATES).map((gov) => <option key={gov} value={gov}>{gov}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowQuestions((s) => !s)}
            className={`px-3 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 border ${
              showQuestions ? 'bg-blue-700 text-white border-blue-700' : 'border-blue-300 text-blue-800 bg-blue-50 hover:bg-blue-100'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" /> إدارة أسئلة الاستمارة ({questions.length})
          </button>
          <button
            type="button"
            disabled={exportingXlsx}
            onClick={async () => {
              setExportingXlsx(true);
              try {
                await downloadAuthenticatedXlsx(`/api/admin/applications/export-xlsx?${buildFilterQs()}`, 'sdg-applications.xlsx');
                flash('تم تصدير ملف Excel بنجاح ✓');
              } catch (err: any) {
                flash(err?.message || 'تعذر تصدير Excel');
              } finally {
                setExportingXlsx(false);
              }
            }}
            className="px-3 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> {exportingXlsx ? 'جارٍ التصدير...' : 'تصدير Excel'}
          </button>
          <button type="button" onClick={() => exportCsv('applications.csv', apps)} className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg inline-flex items-center gap-1.5 hover:bg-slate-50">
            <Download className="w-3.5 h-3.5" /> CSV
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
              <th className="py-3 px-3 text-start">رقم الطلب</th>
              <th className="py-3 px-3 text-start">المتقدم</th>
              <th className="py-3 px-3 text-start">الهاتف / البريد</th>
              <th className="py-3 px-3 text-start">المحافظة</th>
              <th className="py-3 px-3 text-start">اللجنة المرغوبة</th>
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
              apps.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-mono-num font-bold text-blue-700">{a.application_number}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{a.full_name}</td>
                  <td className="py-2.5 px-3 font-mono-num text-slate-600">{a.phone}<br />{a.email}</td>
                  <td className="py-2.5 px-3 text-slate-600">{a.governorate}</td>
                  <td className="py-2.5 px-3 text-slate-700">{a.preferred_committee_name || '-'}</td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={
                      a.status === 'accepted'
                        ? 'text-emerald-700'
                        : a.status === 'rejected'
                          ? 'text-rose-600'
                          : a.status === 'under_review'
                            ? 'text-amber-700'
                            : a.status === 'needs_info'
                              ? 'text-sky-700'
                              : 'text-blue-700'
                    }>
                      {a.status === 'accepted'
                        ? 'مقبول'
                        : a.status === 'rejected'
                          ? 'مرفوض'
                          : a.status === 'under_review'
                            ? 'قيد المراجعة'
                            : a.status === 'needs_info'
                              ? 'مطلوب استكمال'
                              : 'جديد'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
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
                          academic_year: a.academic_year || a.qualification || '',
                          university_school: a.university_school || '',
                          major: a.major || '',
                          graduation_year: a.graduation_year || '',
                          preferred_committee_id: String(a.preferred_committee_id || ''),
                          skills: a.skills || '',
                          experiences: a.experiences || '',
                          reason: a.reason || '',
                          status: a.status === 'pending' || a.status === 'new' ? 'accepted' : a.status,
                          assigned_committee_id: String(a.assigned_committee_id || a.preferred_committee_id || ''),
                          position_title: 'عضو عامل',
                          admin_notes: a.admin_notes || '',
                          trainer_request_status: a.trainer_request_status || (a.is_certified_trainer ? 'pending' : 'none'),
                          trainer_review_notes: a.trainer_review_notes || '',
                          issue_card: true
                        });
                      }}
                      className="px-2.5 py-1 bg-blue-700 text-white rounded-md font-semibold"
                    >
                      تعديل ومراجعة
                    </button>
                    <button type="button" onClick={() => removeApp(a.id)} className="p-1 text-red-600 hover:bg-red-50 rounded-md">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {reviewing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-4 border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold font-display text-slate-950">تعديل ومراجعة طلب العضوية: {reviewing.full_name}</h3>
                <p className="text-[11px] font-mono-num text-slate-500">{reviewing.application_number} · {reviewing.created_at}</p>
              </div>
              <button type="button" onClick={() => setReviewing(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            {/* Google Form Full Narrative Answers */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2.5 text-slate-700">
              <p className="font-bold text-slate-950 text-sm">إجابات استمارة الانضمام الكاملة</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {reviewing.age && <p><strong>السن:</strong> <span className="font-mono-num">{reviewing.age}</span></p>}
                {reviewing.academic_year && <p><strong>السنة الدراسية / المؤهل:</strong> {reviewing.academic_year}</p>}
                {reviewing.desired_admin_role && (
                  <p className="sm:col-span-2 text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
                    <strong>الدور الإداري المطلوب (الهيكل الإداري):</strong> {reviewing.desired_admin_role}
                  </p>
                )}
                {reviewing.can_commit && <p><strong>الالتزام بالمبادرة:</strong> {reviewing.can_commit}</p>}
                {reviewing.weekly_hours && <p><strong>الساعات الأسبوعية المتاحة:</strong> {reviewing.weekly_hours}</p>}
              </div>
              {reviewing.self_intro && <p><strong>عرفنا بنفسك:</strong> {reviewing.self_intro}</p>}
              {reviewing.join_motivation && <p><strong>لماذا تريد الانضمام للمبادرة؟</strong> {reviewing.join_motivation}</p>}
              {reviewing.initiative_impression && <p><strong>رأيك في مبادرة جيل رقمي آمن:</strong> {reviewing.initiative_impression}</p>}
              {reviewing.learning_goals && <p><strong>ما تتوقع تعلمه أو الاستفادة منه:</strong> {reviewing.learning_goals}</p>}
              {reviewing.committee_experience && <p><strong>خبرتك في اللجنة المختارة:</strong> {reviewing.committee_experience}</p>}
              {reviewing.prev_entity_experience && <p><strong>الخبرات السابقة في كيانات أو فرق أخرى:</strong> {reviewing.prev_entity_experience}</p>}
              {reviewing.conflict_handling && <p><strong>أسلوب التعامل مع الخلافات والعمل الجماعي:</strong> {reviewing.conflict_handling}</p>}
              {reviewing.unique_strength && <p><strong>ما يميز المتقدم عن الآخرين:</strong> {reviewing.unique_strength}</p>}
              {reviewing.inquiries && <p><strong>أسئلة أو استفسارات المتقدم:</strong> {reviewing.inquiries}</p>}

              {(reviewing.national_id_front_url || reviewing.national_id_back_url) && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <p className="font-bold text-slate-900">صور البطاقة الشخصية:</p>
                  <div className="grid grid-cols-2 gap-3">
                    {reviewing.national_id_front_url && (
                      <a href={reviewing.national_id_front_url} target="_blank" rel="noopener noreferrer" className="block space-y-1">
                        <span className="text-[11px] text-slate-500">الوجه الأمامي (اضغط للتكبير)</span>
                        <img src={reviewing.national_id_front_url} alt="وجه البطاقة الأمامي" className="w-full h-28 object-cover rounded-lg border border-slate-200" />
                      </a>
                    )}
                    {reviewing.national_id_back_url && (
                      <a href={reviewing.national_id_back_url} target="_blank" rel="noopener noreferrer" className="block space-y-1">
                        <span className="text-[11px] text-slate-500">الوجه الخلفي (اضغط للتكبير)</span>
                        <img src={reviewing.national_id_back_url} alt="وجه البطاقة الخلفي" className="w-full h-28 object-cover rounded-lg border border-slate-200" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {renderCustomAnswers(reviewing.custom_answers_json)}

              {reviewing.cv_url && (
                <a href={reviewing.cv_url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline inline-block pt-1 font-semibold">
                  عرض السيرة الذاتية المرفقة
                </a>
              )}
            </div>

            {/* Certified Trainer Proof Section */}
            {(Boolean(reviewing.is_certified_trainer) || reviewing.trainer_certificate_url || reviewing.cert_issuer || reviewing.training_specialization) && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs space-y-2.5 text-amber-950">
                <p className="font-bold text-sm">ملف اعتماد المدرب (لجنة التدريب والتثقيف)</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <p><strong>جهة الاعتماد:</strong> {reviewing.cert_issuer || '—'}</p>
                  <p><strong>رقم الشهادة:</strong> <span className="font-mono-num">{reviewing.cert_number || '—'}</span></p>
                  <p><strong>التخصص التدريبي:</strong> {reviewing.training_specialization || '—'}</p>
                </div>
                {reviewing.trainer_certificate_url && (
                  <div>
                    <a
                      href={reviewing.trainer_certificate_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 rounded-lg font-semibold text-blue-700 hover:underline"
                    >
                      عرض شهادة المدرب المعتمد المرفقة
                    </a>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={submitReview} className="space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <p className="font-bold text-slate-900">تعديل بيانات المتقدم</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">الاسم الكامل *</label>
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
                    <label className="block font-semibold mb-1">المنطقة / المركز</label>
                    <input value={reviewForm.area} onChange={(e) => setReviewForm({ ...reviewForm, area: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">المؤهل / السنة الدراسية</label>
                    <input value={reviewForm.academic_year || reviewForm.qualification} onChange={(e) => setReviewForm({ ...reviewForm, academic_year: e.target.value, qualification: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">الجامعة / المدرسة</label>
                    <input value={reviewForm.university_school} onChange={(e) => setReviewForm({ ...reviewForm, university_school: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">التخصص</label>
                    <input value={reviewForm.major} onChange={(e) => setReviewForm({ ...reviewForm, major: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">سنة التخرج</label>
                    <input value={reviewForm.graduation_year} onChange={(e) => setReviewForm({ ...reviewForm, graduation_year: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">اللجنة المرغوبة</label>
                    <select value={reviewForm.preferred_committee_id} onChange={(e) => setReviewForm({ ...reviewForm, preferred_committee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="">-- اختر اللجنة --</option>
                      {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">المهارات</label>
                  <input value={reviewForm.skills} onChange={(e) => setReviewForm({ ...reviewForm, skills: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">الخبرات</label>
                  <input value={reviewForm.experiences} onChange={(e) => setReviewForm({ ...reviewForm, experiences: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">سبب الانضمام</label>
                  <textarea rows={2} value={reviewForm.reason} onChange={(e) => setReviewForm({ ...reviewForm, reason: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">قرار العضوية</label>
                  <select value={reviewForm.status} onChange={(e) => setReviewForm({ ...reviewForm, status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="accepted">قبول العضوية وتفعيل الملف</option>
                    <option value="under_review">قيد المراجعة التفصيلية</option>
                    <option value="needs_info">طلب استكمال البيانات</option>
                    <option value="rejected">رفض الطلب</option>
                    <option value="new">إعادة لحالة جديد</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">اللجنة المعينة</label>
                  <select value={reviewForm.assigned_committee_id} onChange={(e) => setReviewForm({ ...reviewForm, assigned_committee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="">-- اختر اللجنة --</option>
                    {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">المسمى / المنصب</label>
                  <input list="sdg-position-presets" value={reviewForm.position_title} onChange={(e) => setReviewForm({ ...reviewForm, position_title: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  <datalist id="sdg-position-presets">
                    <option value="عضو عامل" />
                    <option value="عضو لجنة" />
                    <option value="مدرب معتمد" />
                    <option value="منسق عام لجنة" />
                    <option value="نائب رئيس لجنة" />
                    <option value="رئيس لجنة" />
                    <option value="منسق عام محافظة" />
                    <option value="نائب منسق عام محافظة" />
                  </datalist>
                </div>
                <div>
                  <label className="block font-semibold mb-1">قرار اعتماد المدرب</label>
                  <select value={reviewForm.trainer_request_status} onChange={(e) => setReviewForm({ ...reviewForm, trainer_request_status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="none">لا يوجد طلب مدرب</option>
                    <option value="pending">بانتظار مراجعة الاعتماد</option>
                    <option value="approved">اعتماد كمدرب بالمبادرة</option>
                    <option value="rejected">رفض اعتماد المدرب</option>
                  </select>
                </div>
              </div>

              {(Boolean(reviewing.is_certified_trainer) || reviewForm.trainer_request_status !== 'none') && (
                <div>
                  <label className="block font-semibold mb-1">ملاحظات مراجعة اعتماد المدرب</label>
                  <input value={reviewForm.trainer_review_notes} onChange={(e) => setReviewForm({ ...reviewForm, trainer_review_notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              )}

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
  );
};

export const AdminMembersTab: React.FC = () => {
  const { committees, hasPermission } = useApp();
  const canCreateMember = hasPermission('members:create');
  const canEditMember = hasPermission('members:edit');
  const canDeleteMember = hasPermission('members:delete');
  const canManageCards = hasPermission('cards');
  const canManageCerts = hasPermission('certificates');

  const [members, setMembers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingModalAvatarFile, setPendingModalAvatarFile] = useState<File | null>(null);
  const [pendingModalAvatarPreview, setPendingModalAvatarPreview] = useState('');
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
    no_expiry: false
  });

  // Member password activation modal state
  const [pwdModalMember, setPwdModalMember] = useState<any>(null);
  const [pwdInput, setPwdInput] = useState('');
  const [pwdResult, setPwdResult] = useState<{ email: string; password: string; message: string } | null>(null);
  const [pwdError, setPwdError] = useState('');

  // Member edit history logs modal state
  const [logsModalMember, setLogsModalMember] = useState<any>(null);
  const [memberLogs, setMemberLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [exportingMembersXlsx, setExportingMembersXlsx] = useState(false);

  // Unified Member Profile Modal State
  const [profileMemberId, setProfileMemberId] = useState<number | null>(null);
  const [profileData, setProfileData] = useState<any | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileTab, setProfileTab] = useState<'details' | 'card' | 'certificates' | 'logs'>('details');
  const [profileNotice, setProfileNotice] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileForm, setProfileForm] = useState<any>({});
  const [profilePendingAvatarFile, setProfilePendingAvatarFile] = useState<File | null>(null);
  const [profilePendingAvatarPreview, setProfilePendingAvatarPreview] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [cardSuspendReason, setCardSuspendReason] = useState('');
  const [issuingProfileCard, setIssuingProfileCard] = useState(false);
  const [profileCertForm, setProfileCertForm] = useState({
    training_id: '',
    certificate_image_url: '',
    certificate_image_mime: '',
    certificate_file_name: '',
    issue_date: new Date().toISOString().slice(0, 10),
    is_published: true
  });
  const [profileCertPendingFile, setProfileCertPendingFile] = useState<File | null>(null);
  const [profileCertPreviewUrl, setProfileCertPreviewUrl] = useState('');
  const [profileCertPreviewMime, setProfileCertPreviewMime] = useState('');
  const [issuingProfileCert, setIssuingProfileCert] = useState(false);
  const [previewCertModal, setPreviewCertModal] = useState<any | null>(null);
  const [suspendCertModal, setSuspendCertModal] = useState<{ id: number; reason: string } | null>(null);

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const flashError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 5000);
  };

  const flashProfileNotice = (msg: string) => {
    setProfileError('');
    setProfileNotice(msg);
    setTimeout(() => setProfileNotice(''), 4000);
  };

  const flashProfileError = (msg: string) => {
    setProfileNotice('');
    setProfileError(msg);
    setTimeout(() => setProfileError(''), 5000);
  };

  const openLogsModal = async (m: any) => {
    setLogsModalMember(m);
    setMemberLogs([]);
    setLoadingLogs(true);
    try {
      const res = await apiFetch(`/api/admin/members/${m.id}/logs`);
      const d = await res.json();
      setMemberLogs(Array.isArray(d) ? d : []);
    } finally {
      setLoadingLogs(false);
    }
  };

  const load = () => {
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (statusFilter) qs.set('status', statusFilter);
    if (committeeFilter) qs.set('committee_id', committeeFilter);
    return apiFetch(`/api/admin/members?${qs}`)
      .then((r) => r.json())
      .then((d) => setMembers(Array.isArray(d) ? d : []));
  };

  useEffect(() => {
    load();
  }, [statusFilter, committeeFilter]);

  const openMemberProfile = async (memberId: number, keepTab = false) => {
    setProfileMemberId(memberId);
    if (!keepTab) setProfileTab('details');
    setProfileLoading(true);
    setProfileError('');
    try {
      const res = await apiFetch(`/api/admin/members/${memberId}/full`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل ملف العضو');
      setProfileData(data);
      const m = data.member || {};
      setProfileForm({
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
        no_expiry: !m.expires_at
      });
      setProfilePendingAvatarFile(null);
      setProfilePendingAvatarPreview('');
      setCardSuspendReason(data.activeCard?.suspend_reason || '');
    } catch (err: any) {
      flashProfileError(err?.message || 'تعذر فتح ملف العضو');
    } finally {
      setProfileLoading(false);
    }
  };

  const openAdd = () => {
    setEditing(null);
    setPendingModalAvatarFile(null);
    setPendingModalAvatarPreview('');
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
      no_expiry: false
    });
    setModalOpen(true);
  };

  const openEdit = (m: any) => {
    setEditing(m);
    setPendingModalAvatarFile(null);
    setPendingModalAvatarPreview('');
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
      no_expiry: !m.expires_at
    });
    setModalOpen(true);
  };

  const saveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let avatarUrl = form.avatar_url;
      if (pendingModalAvatarFile) {
        const meta = await uploadAdminFileWithMeta(pendingModalAvatarFile, 'avatars');
        avatarUrl = meta.url;
      }
      const url = editing ? `/api/admin/members/${editing.id}` : '/api/admin/members';
      const method = editing ? 'PATCH' : 'POST';
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, avatar_url: avatarUrl, expires_at: form.no_expiry ? '' : form.expires_at })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'تعذر حفظ بيانات العضو');
      }
      setModalOpen(false);
      setPendingModalAvatarFile(null);
      setPendingModalAvatarPreview('');
      await load();
      flash(editing ? 'تم حفظ تعديلات بيانات العضو بنجاح ✓' : 'تمت إضافة وحفظ العضو بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'حدث خطأ أثناء حفظ العضو');
    }
  };

  const saveProfileDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileData?.member?.id) return;
    setSavingProfile(true);
    try {
      let avatarUrl = profileForm.avatar_url || '';
      if (profilePendingAvatarFile) {
        const meta = await uploadAdminFileWithMeta(profilePendingAvatarFile, 'avatars');
        avatarUrl = meta.url;
      }
      const res = await apiFetch(`/api/admin/members/${profileData.member.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...profileForm,
          avatar_url: avatarUrl,
          expires_at: profileForm.no_expiry ? '' : profileForm.expires_at
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'تعذر حفظ بيانات العضو');
      }
      await Promise.all([openMemberProfile(profileData.member.id, true), load()]);
      flashProfileNotice('تم حفظ بيانات العضو والصورة الشخصية بنجاح ✓');
    } catch (err: any) {
      flashProfileError(err?.message || 'تعذر حفظ تعديلات العضو');
    } finally {
      setSavingProfile(false);
    }
  };

  const issueCardForMember = async (m: any, reloadProfile = false) => {
    setIssuingProfileCard(true);
    try {
      const isPermanent = !m.expires_at || (String(m.position_title || '').includes('رئيس المبادرة') && !String(m.position_title || '').includes('نائب'));
      const res = await apiFetch('/api/admin/cards/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          member_id: m.id,
          no_expiry: isPermanent,
          expiry_date: isPermanent ? '' : m.expires_at,
          design_id: profileData?.designs?.[0]?.id || 1
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'تعذر إصدار الكارنيه');
      }
      await load();
      if (reloadProfile && m.id) {
        await openMemberProfile(m.id, true);
        flashProfileNotice('تم إصدار الكارنيه الرسمي الجديد وأرشفة النسخ السابقة ✓');
      } else {
        flash(`تم إصدار وحفظ الكارنيه الرسمي الجديد للعضو ${m.full_name} بنجاح ✓`);
      }
    } catch (err: any) {
      if (reloadProfile) flashProfileError(err?.message || 'تعذر إصدار الكارنيه');
      else flashError(err?.message || 'تعذر إصدار الكارنيه');
    } finally {
      setIssuingProfileCard(false);
    }
  };

  const toggleProfileCardStatus = async (card: any, nextStatus: 'active' | 'suspended') => {
    const res = await apiFetch(`/api/admin/cards/${card.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: nextStatus,
        suspend_reason: nextStatus === 'suspended' ? cardSuspendReason.trim() || 'إيقاف إداري من ملف العضو' : ''
      })
    });
    if (res.ok && profileData?.member?.id) {
      await openMemberProfile(profileData.member.id, true);
      flashProfileNotice(nextStatus === 'suspended' ? 'تم إيقاف الكارنيه وتسجيل السبب ✓' : 'تمت إعادة تفعيل الكارنيه ✓');
    } else {
      flashProfileError('تعذر تحديث حالة الكارنيه');
    }
  };

  const issueTrainingCertForProfileMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileData?.member?.id) return;
    if (!profileCertForm.training_id) {
      flashProfileError('اختر التدريب الذي اجتازه العضو أولاً');
      return;
    }
    setIssuingProfileCert(true);
    try {
      let certImageUrl = profileCertForm.certificate_image_url;
      let certImageMime = profileCertForm.certificate_image_mime;
      let certFileName = profileCertForm.certificate_file_name;

      if (profileCertPendingFile) {
        const meta = await uploadAdminFileWithMeta(profileCertPendingFile, 'certificates');
        certImageUrl = meta.url;
        certImageMime = meta.mimetype;
        certFileName = meta.originalName || meta.filename;
      }

      if (!certImageUrl) {
        flashProfileError('يرجى رفع صورة أو ملف PDF للشهادة الخاصة بهذا التدريب قبل الإصدار');
        return;
      }

      const res = await apiFetch('/api/admin/certificates/issue-for-training', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          training_id: Number(profileCertForm.training_id),
          member_ids: [profileData.member.id],
          certificate_image_url: certImageUrl,
          certificate_image_mime: certImageMime,
          certificate_file_name: certFileName,
          issue_date: profileCertForm.issue_date,
          is_published: profileCertForm.is_published,
          skip_existing: false
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر إصدار الشهادة للعضو');
      }
      setProfileCertPendingFile(null);
      setProfileCertPreviewUrl('');
      setProfileCertPreviewMime('');
      await openMemberProfile(profileData.member.id, true);
      flashProfileNotice('تم إصدار وربط الشهادة التدريبية بحساب العضو بنجاح ✓');
    } catch (err: any) {
      flashProfileError(err?.message || 'تعذر إصدار الشهادة');
    } finally {
      setIssuingProfileCert(false);
    }
  };

  const deleteMember = async (id: number) => {
    await apiFetch(`/api/admin/members/${id}`, { method: 'DELETE' });
    await load();
    flash('تم تنفيذ الإجراء بنجاح ✓');
  };

  const activateMemberPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdModalMember) return;
    setPwdError('');
    setPwdResult(null);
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
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="إدارة الأعضاء"
        notice={notice}
        onSave={async () => {
          await load();
          flash('تم حفظ ومزامنة بيانات الأعضاء بنجاح ✓');
        }}
      />

      {errorMsg && (
        <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-4 py-3 rounded-xl">
          {errorMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                load();
              }
            }}
            placeholder="بحث بالاسم أو رقم العضوية..."
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg w-56"
          />
          <button type="button" onClick={load} className="px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg inline-flex items-center gap-1">
            <Search className="w-3.5 h-3.5" /> بحث
          </button>
          <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg">
            <option value="">كل اللجان</option>
            {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg">
            <option value="">كل الحالات</option>
            <option value="active">نشط</option>
            <option value="suspended">موقوف</option>
            <option value="expired">منتهي</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingMembersXlsx}
            onClick={async () => {
              setExportingMembersXlsx(true);
              try {
                const qs = new URLSearchParams();
                if (statusFilter) qs.set('status', statusFilter);
                if (committeeFilter) qs.set('committee_id', committeeFilter);
                await downloadAuthenticatedXlsx(`/api/admin/members/export-xlsx?${qs}`, 'sdg-members.xlsx');
                flash('تم تصدير قائمة الأعضاء بصيغة Excel بنجاح ✓');
              } catch (err: any) {
                flashError(err?.message || 'تعذر تصدير Excel');
              } finally {
                setExportingMembersXlsx(false);
              }
            }}
            className="px-3 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg inline-flex items-center gap-1 disabled:opacity-60"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> {exportingMembersXlsx ? 'جارٍ التصدير...' : 'تصدير Excel'}
          </button>
          <button type="button" onClick={() => exportCsv('members.csv', members)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          {canCreateMember && (
            <button type="button" onClick={openAdd} className="px-3 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> إضافة عضو
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-3 px-3 text-start">رقم العضوية</th>
              <th className="py-3 px-3 text-start">الاسم</th>
              <th className="py-3 px-3 text-start">اللجنة والمنصب</th>
              <th className="py-3 px-3 text-start">الكارنيه</th>
              <th className="py-3 px-3 text-start">حساب الدخول</th>
              <th className="py-3 px-3 text-start">الحالة</th>
              <th className="py-3 px-3 text-start">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-slate-500">لا يوجد أعضاء مسجلون بعد</td></tr>
            ) : (
              members.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-3 font-mono-num font-bold text-blue-700">{m.member_number}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">
                    <div className="flex items-center gap-2">
                      {m.avatar_url ? (
                        <img src={m.avatar_url} alt={m.full_name} className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0" />
                      ) : (
                        <UserCircle className="w-7 h-7 text-slate-300 shrink-0" />
                      )}
                      <div>
                        <p>{m.full_name}</p>
                        <p className="text-[11px] font-normal font-mono-num text-slate-500">{m.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">{m.committee_name || 'عام'} · {m.position_title}</td>
                  <td className="py-2.5 px-3 font-mono-num">
                    {m.card_number ? (
                      <span className="text-emerald-700 font-semibold">{m.card_number}</span>
                    ) : (
                      <button type="button" onClick={() => issueCardForMember(m)} className="text-blue-700 underline">إصدار كارنيه</button>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    {canEditMember ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPwdModalMember(m);
                          setPwdInput('');
                          setPwdResult(null);
                          setPwdError('');
                        }}
                        className={`inline-flex items-center gap-1 font-semibold hover:underline ${m.has_account ? 'text-emerald-700' : 'text-blue-700'}`}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{m.has_account ? 'تعيين كلمة مرور' : 'تفعيل كلمة مرور'}</span>
                      </button>
                    ) : (
                      <span className="text-slate-400">{m.has_account ? 'مفعل' : 'غير مفعل'}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">{m.status === 'active' ? 'نشط' : m.status === 'suspended' ? 'موقوف' : 'منتهي'}</td>
                  <td className="py-2.5 px-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openMemberProfile(m.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded-md font-bold"
                    >
                      <UserCircle className="w-3.5 h-3.5" /> ملف العضو
                    </button>
                    {canEditMember && (
                      <button type="button" onClick={() => openEdit(m)} className="text-blue-700 font-semibold hover:underline">تعديل سريع</button>
                    )}
                    <button
                      type="button"
                      onClick={() => openLogsModal(m)}
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-blue-700 font-medium"
                    >
                      <History className="w-3.5 h-3.5" /> السجل
                    </button>
                    {canDeleteMember && (
                      <button type="button" onClick={() => deleteMember(m.id)} className="text-red-600 hover:underline">حذف</button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Unified Member Profile Modal */}
      {profileMemberId !== null && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl max-w-5xl w-full border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden shadow-2xl text-xs">
            {/* Header */}
            <div className="bg-slate-950 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                {profileData?.member?.avatar_url ? (
                  <img
                    src={profileData.member.avatar_url}
                    alt={profileData.member.full_name}
                    className="w-12 h-12 rounded-xl object-cover border-2 border-cyan-400/60 bg-white shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center shrink-0">
                    <UserCircle className="w-7 h-7 text-slate-300" />
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold font-display">
                    {profileData?.member?.full_name || 'ملف العضو'}
                  </h3>
                  <p className="text-[11px] text-cyan-300 font-mono-num">
                    عضوية #{profileData?.member?.member_number || '...'} · {profileData?.member?.committee_name || 'عام'} · {profileData?.member?.position_title || 'عضو عامل'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileMemberId(null);
                  setProfileData(null);
                }}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sub-Tabs */}
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-2.5 flex flex-wrap gap-2 shrink-0">
              {[
                { id: 'details', label: 'البيانات والصورة الشخصية', icon: Edit3 },
                { id: 'card', label: 'الكارنيه الرسمي الجديد', icon: CreditCard },
                { id: 'certificates', label: `الشهادات والتدريبات (${profileData?.certificates?.length || 0})`, icon: Award },
                { id: 'logs', label: 'سجل التعديلات والكارنيهات', icon: History }
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setProfileTab(t.id as any)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-bold border transition-colors ${
                      profileTab === t.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {profileNotice && (
                <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-4 py-2.5 rounded-xl">
                  {profileNotice}
                </div>
              )}
              {profileError && (
                <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-4 py-2.5 rounded-xl">
                  {profileError}
                </div>
              )}

              {profileLoading || !profileData ? (
                <p className="py-12 text-center text-slate-500">جارٍ تحميل بيانات العضو الكاملة...</p>
              ) : (
                <>
                  {/* TAB 1: MEMBER DETAILS & AVATAR UPLOAD WITH PREVIEW BEFORE SAVE */}
                  {profileTab === 'details' && (
                    <form onSubmit={saveProfileDetails} className="space-y-4">
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-4">
                        <div className="w-20 h-20 rounded-xl border border-slate-300 bg-white overflow-hidden flex items-center justify-center shrink-0">
                          {profilePendingAvatarPreview || profileForm.avatar_url ? (
                            <img
                              src={profilePendingAvatarPreview || profileForm.avatar_url}
                              alt="الصورة الشخصية"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <UserCircle className="w-10 h-10 text-slate-300" />
                          )}
                        </div>
                        <div className="space-y-1.5 flex-1 min-w-[200px]">
                          <p className="font-bold text-slate-900">الصورة الشخصية للعضو (تظهر على الكارنيه الرسمي)</p>
                          <p className="text-[11px] text-slate-500">
                            {profilePendingAvatarFile
                              ? `معاينة قبل الحفظ: ${profilePendingAvatarFile.name}`
                              : 'ارفع صورة شخصية بصيغة JPG أو PNG بوضوح مناسب للكارنيه.'}
                          </p>
                          {canEditMember && (
                            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-dashed border-blue-400 bg-white hover:bg-blue-50 rounded-lg cursor-pointer font-bold text-blue-800">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{profileForm.avatar_url || profilePendingAvatarPreview ? 'تغيير / استبدال الصورة' : 'رفع صورة شخصية'}</span>
                              <input
                                type="file"
                                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  try {
                                    validateAdminUploadFile(f);
                                    setProfilePendingAvatarFile(f);
                                    setProfilePendingAvatarPreview(URL.createObjectURL(f));
                                    setProfileError('');
                                  } catch (err: any) {
                                    flashProfileError(err?.message || 'صيغة الصورة غير مدعومة');
                                  }
                                }}
                              />
                            </label>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">الاسم الكامل *</span>
                          <input disabled={!canEditMember} required value={profileForm.full_name || ''} onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100" />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">رقم العضوية</span>
                          <input disabled={!canEditMember} value={profileForm.member_number || ''} onChange={(e) => setProfileForm({ ...profileForm, member_number: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100" />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">الرقم القومي</span>
                          <input disabled={!canEditMember} maxLength={14} value={profileForm.national_id_number || ''} onChange={(e) => setProfileForm({ ...profileForm, national_id_number: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100" />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">البريد الإلكتروني</span>
                          <input disabled={!canEditMember} value={profileForm.email || ''} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100" />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">الهاتف</span>
                          <input disabled={!canEditMember} value={profileForm.phone || ''} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100" />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">الواتساب</span>
                          <input disabled={!canEditMember} value={profileForm.whatsapp || ''} onChange={(e) => setProfileForm({ ...profileForm, whatsapp: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100" />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">المحافظة</span>
                          <input disabled={!canEditMember} value={profileForm.governorate || ''} onChange={(e) => setProfileForm({ ...profileForm, governorate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100" />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">اللجنة</span>
                          <select disabled={!canEditMember} value={profileForm.committee_id || ''} onChange={(e) => setProfileForm({ ...profileForm, committee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100">
                            <option value="">-- عام --</option>
                            {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">المنصب</span>
                          <input disabled={!canEditMember} value={profileForm.position_title || ''} onChange={(e) => setProfileForm({ ...profileForm, position_title: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100" />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">حالة العضوية</span>
                          <select disabled={!canEditMember} value={profileForm.status || 'active'} onChange={(e) => setProfileForm({ ...profileForm, status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100">
                            <option value="active">نشط</option>
                            <option value="suspended">موقوف</option>
                            <option value="expired">منتهي</option>
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="font-semibold text-slate-700">الجامعة / المؤهل</span>
                          <input disabled={!canEditMember} value={profileForm.university_school || profileForm.qualification || ''} onChange={(e) => setProfileForm({ ...profileForm, university_school: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100" />
                        </label>
                        <div className="space-y-1">
                          <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer pt-1">
                            <input
                              disabled={!canEditMember}
                              type="checkbox"
                              checked={Boolean(profileForm.no_expiry)}
                              onChange={(e) => setProfileForm({ ...profileForm, no_expiry: e.target.checked, expires_at: e.target.checked ? '' : profileForm.expires_at })}
                            />
                            <span>عضوية دائمة (بدون انتهاء)</span>
                          </label>
                          {!profileForm.no_expiry && (
                            <input disabled={!canEditMember} type="date" value={profileForm.expires_at || ''} onChange={(e) => setProfileForm({ ...profileForm, expires_at: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100" />
                          )}
                        </div>
                      </div>

                      {canEditMember && (
                        <button type="submit" disabled={savingProfile} className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-50">
                          <Save className="w-4 h-4" /> {savingProfile ? 'جارٍ الحفظ...' : 'حفظ تعديلات ملف العضو'}
                        </button>
                      )}
                    </form>
                  )}

                  {/* TAB 2: OFFICIAL V2 CARD MANAGEMENT */}
                  {profileTab === 'card' && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                        <div>
                          <p className="font-bold text-slate-950">حالة الكارنيه الرسمي الجديد</p>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {profileData.activeCard && Number(profileData.activeCard.card_version || 1) >= 2
                              ? `الكارنيه النشط الحالي: ${profileData.activeCard.card_number} (${profileData.activeCard.status === 'active' ? 'ساري' : 'موقوف'})`
                              : 'لا يوجد كارنيه نشط بالتصميم الرسمي الجديد v2 لهذا العضو حاليًا.'}
                            {Array.isArray(profileData.cards) && profileData.cards.filter((c: any) => c.status === 'archived').length > 0
                              ? ` · محفوظ بالأرشيف (${profileData.cards.filter((c: any) => c.status === 'archived').length} نسخة سابقة)`
                              : ''}
                          </p>
                        </div>
                        {canManageCards && (
                          <button
                            type="button"
                            disabled={issuingProfileCard}
                            onClick={() => issueCardForMember(profileData.member, true)}
                            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <CreditCard className="w-4 h-4" />
                            <span>
                              {issuingProfileCard
                                ? 'جارٍ الإصدار...'
                                : profileData.activeCard && Number(profileData.activeCard.card_version || 1) >= 2
                                  ? 'إصدار / تجديد النسخة الرسمية الجديدة'
                                  : 'اعتماد وإصدار الكارنيه الرسمي الجديد'}
                            </span>
                          </button>
                        )}
                      </div>

                      {profileData.activeCard && Number(profileData.activeCard.card_version || 1) >= 2 ? (
                        <div className="space-y-4">
                          <div className="flex justify-center">
                            <ElectronicCardView
                              member={{
                                full_name: profileData.member.full_name,
                                member_number: profileData.member.member_number,
                                national_id_number: profileData.member.national_id_number || '',
                                card_number: profileData.activeCard.card_number,
                                committee_name: profileData.member.committee_name || 'عام',
                                position_title: profileData.member.position_title || 'عضو عامل',
                                governorate: profileData.member.governorate || '',
                                avatar_url: profileData.member.avatar_url || '',
                                issue_date: profileData.activeCard.issue_date,
                                expiry_date: profileData.activeCard.expiry_date || ''
                              }}
                              design={profileData.designs?.[0]}
                              logos={profileData.cardLogos || []}
                              qrDataUrl=""
                              allowDownload={true}
                            />
                          </div>

                          {canManageCards && (
                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                              <input
                                value={cardSuspendReason}
                                onChange={(e) => setCardSuspendReason(e.target.value)}
                                placeholder="سبب الإيقاف (اختياري عند الإيقاف)..."
                                className="flex-1 min-w-[220px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
                              />
                              {profileData.activeCard.status === 'active' ? (
                                <button
                                  type="button"
                                  onClick={() => toggleProfileCardStatus(profileData.activeCard, 'suspended')}
                                  className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-bold inline-flex items-center gap-1.5"
                                >
                                  <ShieldAlert className="w-4 h-4" /> إيقاف الكارنيه
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => toggleProfileCardStatus(profileData.activeCard, 'active')}
                                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold inline-flex items-center gap-1.5"
                                >
                                  <CheckCircle2 className="w-4 h-4" /> إعادة تفعيل الكارنيه
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="border border-dashed border-slate-300 rounded-2xl p-8 text-center text-slate-600">
                          لن يظهر الكارنيه القديم في بوابة العضو. اضغط "اعتماد وإصدار الكارنيه الرسمي الجديد" لإصدار النسخة الرسمية المعتمدة وتفعيلها للعضو.
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: CERTIFICATES & TRAININGS LINKED TO MEMBER */}
                  {profileTab === 'certificates' && (
                    <div className="space-y-6">
                      {canManageCerts && (
                        <form onSubmit={issueTrainingCertForProfileMember} className="bg-blue-50/60 border border-blue-200 rounded-xl p-4 space-y-3">
                          <p className="font-bold text-slate-950 flex items-center gap-1.5">
                            <GraduationCap className="w-4 h-4 text-blue-700" />
                            <span>ربط ومنح شهادة تدريبية لهذا العضو</span>
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <select
                              required
                              value={profileCertForm.training_id}
                              onChange={(e) => {
                                const tid = e.target.value;
                                const tr = (profileData.trainings || []).find((x: any) => String(x.id) === tid);
                                setProfileCertPendingFile(null);
                                setProfileCertPreviewUrl(tr?.certificate_image_url || '');
                                setProfileCertPreviewMime(tr?.certificate_image_mime || '');
                                setProfileCertForm((prev) => ({
                                  ...prev,
                                  training_id: tid,
                                  certificate_image_url: tr?.certificate_image_url || '',
                                  certificate_image_mime: tr?.certificate_image_mime || '',
                                  certificate_file_name: tr?.certificate_file_name || ''
                                }));
                              }}
                              className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                            >
                              <option value="">-- اختر التدريب الذي اجتازه العضو --</option>
                              {(profileData.trainings || []).map((t: any) => (
                                <option key={t.id} value={t.id}>
                                  {t.title_ar} ({t.start_date || '—'}) {t.certificate_image_url ? '✓ صورة جاهزة' : ''}
                                </option>
                              ))}
                            </select>
                            <input
                              type="date"
                              value={profileCertForm.issue_date}
                              onChange={(e) => setProfileCertForm((p) => ({ ...p, issue_date: e.target.value }))}
                              className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-dashed border-blue-400 bg-white rounded-lg cursor-pointer font-semibold text-blue-800">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{profileCertPreviewUrl ? 'استبدال صورة/ملف الشهادة' : 'رفع صورة/PDF الشهادة الخاصة بالتدريب'}</span>
                              <input
                                type="file"
                                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  try {
                                    validateAdminUploadFile(f);
                                    setProfileCertPendingFile(f);
                                    setProfileCertPreviewUrl(URL.createObjectURL(f));
                                    setProfileCertPreviewMime(f.type || (f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png'));
                                  } catch (err: any) {
                                    flashProfileError(err?.message || 'صيغة غير مدعومة');
                                  }
                                }}
                              />
                            </label>
                            <label className="flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={profileCertForm.is_published}
                                onChange={(e) => setProfileCertForm((p) => ({ ...p, is_published: e.target.checked }))}
                              />
                              <span>نشر الشهادة فورًا للعضو</span>
                            </label>
                            <button
                              type="submit"
                              disabled={issuingProfileCert}
                              className="ms-auto px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                            >
                              <Award className="w-3.5 h-3.5" />
                              <span>{issuingProfileCert ? 'جارٍ الإصدار...' : 'إصدار الشهادة للعضو'}</span>
                            </button>
                          </div>

                          {profileCertPreviewUrl && (
                            <div className="bg-white border border-blue-200 rounded-lg p-3">
                              {profileCertPreviewMime.includes('pdf') || /\.pdf(\?|$)/i.test(profileCertPreviewUrl) ? (
                                <p className="font-bold text-slate-800 flex items-center gap-1.5">
                                  <FileText className="w-4 h-4 text-rose-600" /> ملف PDF مرفق وجاهز للمعاينة والإصدار
                                </p>
                              ) : (
                                <img src={profileCertPreviewUrl} alt="معاينة الشهادة" className="max-h-40 mx-auto object-contain rounded" />
                              )}
                            </div>
                          )}
                        </form>
                      )}

                      <div className="space-y-3">
                        <h4 className="font-bold text-slate-950">الشهادات المسجلة لهذا العضو ({(profileData.certificates || []).length})</h4>
                        {(profileData.certificates || []).length === 0 ? (
                          <p className="py-6 text-center text-slate-500 border border-slate-200 rounded-xl">
                            لا توجد شهادات مسجلة لهذا العضو حتى الآن.
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
                            {(profileData.certificates || []).map((cert: any) => {
                              const isPublished = Number(cert.is_published ?? 1) === 1;
                              return (
                                <div key={cert.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                                  <div className="space-y-0.5">
                                    <p className="font-bold text-slate-900">
                                      {cert.training_title_snapshot || cert.course_title}{' '}
                                      <span className="font-mono-num text-blue-700">({cert.certificate_number})</span>
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {cert.organizer_snapshot || cert.trainer_name} · <span className="font-mono-num">{cert.training_date_snapshot || cert.issue_date}</span>
                                    </p>
                                    <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                                      <span className={cert.status === 'valid' ? 'text-emerald-700' : 'text-rose-700'}>
                                        {cert.status === 'valid' ? 'سارية' : `موقوفة (${cert.status_reason || 'بدون سبب'})`}
                                      </span>
                                      <span className="text-slate-300">|</span>
                                      <span className={isPublished ? 'text-blue-700' : 'text-amber-700'}>
                                        {isPublished ? 'منشورة' : 'مخفية'}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button type="button" onClick={() => setPreviewCertModal(cert)} className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded-md font-semibold text-blue-700">
                                      <Eye className="w-3.5 h-3.5" /> معاينة
                                    </button>
                                    {canManageCerts && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await apiFetch(`/api/admin/certificates/${cert.id}`, {
                                              method: 'PATCH',
                                              headers: { 'Content-Type': 'application/json' },
                                              body: JSON.stringify({ is_published: isPublished ? 0 : 1 })
                                            });
                                            openMemberProfile(profileData.member.id, true);
                                          }}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded-md font-semibold text-slate-700"
                                        >
                                          {isPublished ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                          <span>{isPublished ? 'إخفاء' : 'نشر'}</span>
                                        </button>
                                        {cert.status === 'valid' ? (
                                          <button
                                            type="button"
                                            onClick={() => setSuspendCertModal({ id: cert.id, reason: '' })}
                                            className="px-2.5 py-1 border border-rose-200 bg-rose-50 text-rose-700 rounded-md font-semibold"
                                          >
                                            إيقاف
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              await apiFetch(`/api/admin/certificates/${cert.id}`, {
                                                method: 'PATCH',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({ status: 'valid', status_reason: '' })
                                              });
                                              openMemberProfile(profileData.member.id, true);
                                            }}
                                            className="px-2.5 py-1 border border-emerald-200 bg-emerald-50 text-emerald-700 rounded-md font-semibold"
                                          >
                                            تفعيل
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 4: PROFILE & CARD AUDIT LOGS */}
                  {profileTab === 'logs' && (
                    <div className="space-y-5">
                      <div>
                        <h4 className="font-bold text-slate-950 mb-2">سجل إصدارات وأرشفة الكارنيهات ({(profileData.cardHistory || []).length})</h4>
                        {(profileData.cardHistory || []).length === 0 ? (
                          <p className="text-slate-500 border border-slate-200 rounded-xl p-4 text-center">لا توجد حركات مسجلة للكارنيهات بعد.</p>
                        ) : (
                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-xs text-start">
                              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <tr>
                                  <th className="py-2 px-3 text-start">رقم الكارنيه</th>
                                  <th className="py-2 px-3 text-start">الإجراء</th>
                                  <th className="py-2 px-3 text-start">الإصدار</th>
                                  <th className="py-2 px-3 text-start">المسؤول</th>
                                  <th className="py-2 px-3 text-start">التاريخ</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {(profileData.cardHistory || []).map((ch: any) => (
                                  <tr key={ch.id}>
                                    <td className="py-2 px-3 font-mono-num font-bold text-blue-700">{ch.card_number}</td>
                                    <td className="py-2 px-3">{ch.action} {ch.reason ? `(${ch.reason})` : ''}</td>
                                    <td className="py-2 px-3 font-mono-num">v{ch.card_version || 2}</td>
                                    <td className="py-2 px-3 font-mono-num">{ch.actor_email}</td>
                                    <td className="py-2 px-3 font-mono-num text-slate-500">{ch.created_at}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      <div>
                        <h4 className="font-bold text-slate-950 mb-2">سجل تعديلات ملف العضو ({(profileData.logs || []).length})</h4>
                        {(profileData.logs || []).length === 0 ? (
                          <p className="text-slate-500 border border-slate-200 rounded-xl p-4 text-center">لا توجد تعديلات مسجلة بعد.</p>
                        ) : (
                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-xs text-start">
                              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <tr>
                                  <th className="py-2 px-3 text-start">الحقل</th>
                                  <th className="py-2 px-3 text-start">القيمة السابقة</th>
                                  <th className="py-2 px-3 text-start">القيمة الجديدة</th>
                                  <th className="py-2 px-3 text-start">المشرف</th>
                                  <th className="py-2 px-3 text-start">التوقيت</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {(profileData.logs || []).map((log: any) => (
                                  <tr key={log.id}>
                                    <td className="py-2 px-3 font-semibold text-slate-900">{log.field_name}</td>
                                    <td className="py-2 px-3 text-slate-500">{log.old_value || '—'}</td>
                                    <td className="py-2 px-3 font-semibold text-blue-800">{log.new_value || '—'}</td>
                                    <td className="py-2 px-3 font-mono-num text-slate-600">{log.actor_email}</td>
                                    <td className="py-2 px-3 font-mono-num text-slate-500">{log.created_at}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {previewCertModal && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-5 space-y-3 border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-sm font-bold text-slate-950">معاينة الشهادة ({previewCertModal.certificate_number})</h4>
              <button type="button" onClick={() => setPreviewCertModal(null)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <CertificateView cert={previewCertModal} qrDataUrl="" />
          </div>
        </div>
      )}

      {suspendCertModal && (
        <div className="fixed inset-0 z-[60] bg-slate-950/65 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch(`/api/admin/certificates/${suspendCertModal.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: 'suspended', status_reason: suspendCertModal.reason.trim() || 'إيقاف إداري' })
              });
              setSuspendCertModal(null);
              if (profileData?.member?.id) openMemberProfile(profileData.member.id, true);
              flashProfileNotice('تم إيقاف الشهادة وتسجيل السبب ✓');
            }}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 text-xs"
          >
            <h4 className="text-sm font-bold text-slate-950">تأكيد إيقاف الشهادة</h4>
            <textarea
              required
              rows={3}
              placeholder="سبب الإيقاف (يُحفظ في سجل العمليات)..."
              value={suspendCertModal.reason}
              onChange={(e) => setSuspendCertModal({ ...suspendCertModal, reason: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSuspendCertModal(null)} className="px-4 py-2 border border-slate-300 rounded-lg">إلغاء</button>
              <button type="submit" className="px-4 py-2 bg-rose-700 text-white rounded-lg font-bold">إيقاف</button>
            </div>
          </form>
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
              <div className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                {(pendingModalAvatarPreview || form.avatar_url) && (
                  <img
                    src={pendingModalAvatarPreview || form.avatar_url}
                    alt="معاينة الصورة"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-300 shrink-0"
                  />
                )}
                <label className="flex-1 flex items-center justify-center gap-2 py-2 border border-dashed border-slate-300 bg-white rounded-lg cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-blue-700" />
                  <span>{pendingModalAvatarFile ? `جاهزة للحفظ: ${pendingModalAvatarFile.name}` : form.avatar_url ? 'تغيير صورة العضو ✓' : 'رفع صورة العضو'}</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        validateAdminUploadFile(file);
                        setPendingModalAvatarFile(file);
                        setPendingModalAvatarPreview(URL.createObjectURL(file));
                      } catch (err: any) {
                        flashError(err?.message || 'نوع الصورة غير مدعوم');
                      }
                    }}
                  />
                </label>
              </div>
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

      {logsModalMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 border border-slate-200 max-h-[85vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold font-display text-slate-950">سجل التعديلات: {logsModalMember.full_name}</h3>
                <p className="font-mono-num text-[11px] text-slate-500">{logsModalMember.member_number}</p>
              </div>
              <button type="button" onClick={() => setLogsModalMember(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            {loadingLogs ? (
              <p className="py-6 text-center text-slate-500">جارٍ تحميل سجل التعديلات...</p>
            ) : memberLogs.length === 0 ? (
              <p className="py-6 text-center text-slate-500">لا توجد تعديلات مسجلة لهذا العضو بعد.</p>
            ) : (
              <table className="w-full text-xs text-start">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2 text-start">الحقل</th>
                    <th className="py-2 px-2 text-start">القيمة السابقة</th>
                    <th className="py-2 px-2 text-start">القيمة الجديدة</th>
                    <th className="py-2 px-2 text-start">المشرف</th>
                    <th className="py-2 px-2 text-start">التوقيت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {memberLogs.map((log: any) => (
                    <tr key={log.id}>
                      <td className="py-2 px-2 font-semibold text-slate-900">{log.field_name}</td>
                      <td className="py-2 px-2 text-slate-500">{log.old_value || '—'}</td>
                      <td className="py-2 px-2 font-semibold text-blue-800">{log.new_value || '—'}</td>
                      <td className="py-2 px-2 font-mono-num text-slate-600">{log.actor_email}</td>
                      <td className="py-2 px-2 font-mono-num text-slate-500">{log.created_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
