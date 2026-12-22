import React, { useEffect, useState } from 'react';
import { Check, Cloud, Copy, Download, Edit3, HelpCircle, History, KeyRound, Lock, Plus, RefreshCw, Save, Search, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useFirebaseVault } from '../../context/FirebaseVaultContext';
import { adminRequest, exportCsv, uploadAdminFile } from './adminHelpers';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import type { JoinQuestion } from '../../types';

export const AdminApplicationsTab: React.FC = () => {
  const { committees, refreshBootstrap } = useApp();
  const { firebaseUser, restoring, connectGoogleVault, restoreFromCloudVault, lastError: cloudError, lastMessage: cloudMessage } = useFirebaseVault();
  const [apps, setApps] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [reviewing, setReviewing] = useState<any>(null);
  const [appLogs, setAppLogs] = useState<any[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [docsReviewForm, setDocsReviewForm] = useState({ docs_review_status: 'unreviewed', docs_review_notes: '' });
  const [docsSaving, setDocsSaving] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [reviewForm, setReviewForm] = useState({
    full_name: '',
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
    status: 'accepted',
    assigned_committee_id: '',
    position_title: 'عضو عامل',
    admin_notes: '',
    rejection_reason: '',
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
    setTimeout(() => setErrorMsg(''), 5000);
  };

  const load = async () => {
    const qs = new URLSearchParams();
    if (statusFilter) qs.set('status', statusFilter);
    if (committeeFilter) qs.set('committee_id', committeeFilter);
    if (search) qs.set('search', search);
    try {
      const d = await adminRequest(`/api/admin/applications?${qs}`);
      setApps(Array.isArray(d) ? d : []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل طلبات الانضمام');
    }
  };

  const loadQuestions = async () => {
    try {
      const d = await adminRequest('/api/admin/join-questions');
      setQuestions(Array.isArray(d) ? d : []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل الأسئلة الإضافية');
    }
  };

  const loadAppLogs = async (appId: number) => {
    setLogsLoading(true);
    setAppLogs([]);
    try {
      const d = await adminRequest(`/api/admin/applications/${appId}/logs`);
      setAppLogs(Array.isArray(d) ? d : []);
    } catch {
      setAppLogs([]);
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter, committeeFilter]);

  useEffect(() => {
    loadQuestions();
  }, []);

  // Auto-refresh when live SSE announces new/hydrated applications
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/public/live-stream');
      es.addEventListener('sync', (evt: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(evt.data || '{}'));
          if (!parsed.scope || parsed.scope === 'applications' || parsed.scope === 'all') {
            void load();
          }
        } catch {
          void load();
        }
      });
    } catch {
      // ignore SSE errors
    }
    return () => {
      try {
        es?.close();
      } catch {
        // ignore close errors
      }
    };
  }, [statusFilter, committeeFilter, search]);

  const saveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = qForm.optionsText
      .split(/[\n,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const url = editingQ ? `/api/admin/join-questions/${editingQ.id}` : '/api/admin/join-questions';
    try {
      await adminRequest(url, {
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
      setEditingQ(null);
      setQForm({ question_ar: '', question_en: '', field_type: 'text', optionsText: '', is_required: false });
      await loadQuestions();
      await refreshBootstrap();
      flash(editingQ ? 'تم تعديل وحفظ السؤال بنجاح ✓' : 'تمت إضافة وحفظ السؤال الجديد بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ السؤال');
    }
  };

  const toggleQuestion = async (q: JoinQuestion, patch: Partial<JoinQuestion>) => {
    try {
      await adminRequest(`/api/admin/join-questions/${q.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      await loadQuestions();
      await refreshBootstrap();
      flash('تم حفظ حالة السؤال ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحديث حالة السؤال');
    }
  };

  const deleteQuestion = async (id: number) => {
    try {
      await adminRequest(`/api/admin/join-questions/${id}`, { method: 'DELETE' });
      await loadQuestions();
      await refreshBootstrap();
      flash('تم حذف السؤال بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حذف السؤال');
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    if (reviewForm.status === 'rejected' && !reviewForm.rejection_reason.trim()) {
      flashError('يرجى إدخال سبب واضح لرفض الطلب قبل الحفظ.');
      return;
    }
    try {
      const payload: Record<string, unknown> = { ...reviewForm };
      if (!reviewing.can_view_full_id) {
        delete payload.national_id_number;
      }
      await adminRequest(`/api/admin/applications/${reviewing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      setReviewing(null);
      await load();
      flash('تم حفظ تعديل البيانات والقرار بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ قرار المراجعة');
    }
  };

  const saveIdentityReview = async () => {
    if (!reviewing) return;
    setDocsSaving(true);
    try {
      await adminRequest(`/api/admin/applications/${reviewing.id}/identity-review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(docsReviewForm)
      });
      setReviewing((prev: any) =>
        prev
          ? {
              ...prev,
              docs_review_status: docsReviewForm.docs_review_status,
              docs_review_notes: docsReviewForm.docs_review_notes
            }
          : prev
      );
      await load();
      await loadAppLogs(reviewing.id);
      flash('تم حفظ حالة مراجعة الهوية والمستندات بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ حالة مراجعة المستندات');
    } finally {
      setDocsSaving(false);
    }
  };

  const purgeIdentityDocs = async () => {
    if (!reviewing) return;
    setDocsSaving(true);
    try {
      const res = await adminRequest(`/api/admin/applications/${reviewing.id}/identity-docs`, {
        method: 'DELETE'
      });
      setConfirmPurge(false);
      setReviewing((prev: any) =>
        prev
          ? {
              ...prev,
              has_id_front: false,
              has_id_back: false,
              id_front_view_url: '',
              id_back_view_url: ''
            }
          : prev
      );
      await load();
      await loadAppLogs(reviewing.id);
      flash(res?.message || 'تم حذف صور بطاقة الرقم القومي نهائيًا وفق سياسة الاحتفاظ.');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حذف صور البطاقة.');
    } finally {
      setDocsSaving(false);
    }
  };

  const removeApp = async (id: number) => {
    try {
      await adminRequest(`/api/admin/applications/${id}`, { method: 'DELETE' });
      await load();
      flash('تم حذف الطلب بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حذف الطلب');
    }
  };

  const renderCustomAnswers = (jsonStr?: string) => {
    if (!jsonStr) return null;
    try {
      const parsed = JSON.parse(jsonStr);
      const list: { key: string; label: string; answer: string }[] = Array.isArray(parsed)
        ? parsed.map((item: any, idx: number) => ({
            key: String(item.question_id || idx),
            label: String(item.question_ar || `سؤال #${item.question_id}`),
            answer: String(item.answer || '')
          }))
        : Object.entries(parsed || {}).map(([qId, answer]) => {
            const qObj = questions.find((x) => String(x.id) === String(qId));
            return { key: qId, label: qObj ? qObj.question_ar : `سؤال #${qId}`, answer: String(answer || '') };
          });
      const nonEmpty = list.filter((e) => e.answer.trim() !== '');
      if (nonEmpty.length === 0) return null;
      return (
        <div className="pt-2 border-t border-slate-200 space-y-1">
          <p className="font-bold text-slate-900">إجابات الأسئلة الإضافية:</p>
          {nonEmpty.map((item) => (
            <p key={item.key}>
              <strong>{item.label}:</strong> {item.answer}
            </p>
          ))}
        </div>
      );
    } catch {
      return null;
    }
  };

  const safeExportCsv = () => {
    const sanitized = apps.map((a) => ({
      application_number: a.application_number,
      status: a.status,
      full_name: a.full_name,
      national_id: a.can_view_full_id ? a.national_id_display : a.national_id_masked,
      birth_governorate: a.birth_governorate || '',
      age: a.age || '',
      gender: a.gender || '',
      phone: a.phone,
      whatsapp: a.whatsapp,
      email: a.email,
      governorate: a.governorate,
      area: a.area,
      committee: a.assigned_committee_name || a.preferred_committee_name || '',
      education_status: a.education_status || a.qualification || '',
      university_school: a.university_school || '',
      current_job: a.current_job || '',
      rejection_reason: a.rejection_reason || '',
      created_at: a.created_at
    }));
    exportCsv('applications.csv', sanitized);
  };

  const statusLabel = (s: string) => {
    if (s === 'accepted') return { text: 'مقبول', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    if (s === 'rejected') return { text: 'مرفوض', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
    if (s === 'needs_info') return { text: 'استكمال بيانات', cls: 'bg-sky-100 text-sky-900 border-sky-200' };
    return { text: 'قيد المراجعة', cls: 'bg-teal-50 text-[#0E877F] border-[#13A89E]/30' };
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="طلبات العضوية والانضمام"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          await load();
          await loadQuestions();
          await refreshBootstrap();
          flash('تم حفظ ومزامنة طلبات العضوية والأسئلة بنجاح ✓');
        }}
      />

      {/* Cloud Sync Banner for applications submitted on the live published site */}
      <div className="bg-[#0B2545]/5 border border-[#13A89E]/40 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5 min-w-0">
          <Cloud className="w-4 h-4 text-[#0E877F] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold text-[#0B2545]">
              {firebaseUser
                ? `مزامنة طلبات الانضمام مع الموقع المنشور مفعّلة (${firebaseUser.email})`
                : 'هل قدّم أعضاء عبر الموقع المنشور (generation-digital-safe.ai.studio)؟'}
            </p>
            <p className="text-slate-600 leading-relaxed">
              {firebaseUser
                ? 'تُجلب الطلبات الجديدة من السحابة تلقائيًا؛ ويمكنك الضغط على زر المزامنة الآن لتحديث القائمة فورًا.'
                : 'قاعدة بيانات المعاينة منفصلة عن الموقع المنشور. اربط حساب Google الإداري لسحب طلبات الانضمام المسجّلة عبر السحابة فورًا.'}
            </p>
            {cloudError && <p className="text-rose-700 font-bold">{cloudError}</p>}
            {cloudMessage && !cloudError && <p className="text-emerald-700 font-bold">{cloudMessage}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!firebaseUser ? (
            <button
              type="button"
              onClick={async () => {
                await connectGoogleVault();
                await restoreFromCloudVault(false, true);
                await load();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#13A89E] hover:bg-[#0E877F] text-white rounded-lg font-bold transition"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>سحب الطلبات عبر Google</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={restoring}
              onClick={async () => {
                await restoreFromCloudVault(false, true);
                await load();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B2545] hover:bg-[#13325b] text-white rounded-lg font-bold transition disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${restoring ? 'animate-spin' : ''}`} />
              <span>{restoring ? 'جارٍ سحب الطلبات...' : 'مزامنة الطلبات الآن'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="بحث بالاسم، رقم الطلب، الهاتف..."
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg w-56"
          />
          <button type="button" onClick={load} className="px-3 py-2 text-xs font-semibold bg-[#0B2545] text-white rounded-lg inline-flex items-center gap-1">
            <Search className="w-3.5 h-3.5" /> بحث
          </button>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg">
            <option value="">جميع الحالات</option>
            <option value="under_review">قيد المراجعة</option>
            <option value="accepted">مقبول</option>
            <option value="needs_info">استكمال بيانات</option>
            <option value="rejected">مرفوض</option>
          </select>
          <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg">
            <option value="">جميع اللجان</option>
            {committees.map((c) => (
              <option key={c.id} value={c.id}>{c.name_ar}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowQuestions((s) => !s)}
            className={`px-3 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 border ${
              showQuestions ? 'bg-[#0B2545] text-white border-[#0B2545]' : 'border-slate-300 text-[#0B2545] bg-slate-50 hover:bg-slate-100'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" /> إدارة الأسئلة الإضافية ({questions.length})
          </button>
          <button type="button" onClick={safeExportCsv} className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg inline-flex items-center gap-1.5 hover:bg-slate-50">
            <Download className="w-3.5 h-3.5" /> تصدير CSV
          </button>
          <a
            href={`/api/admin/applications/export-xlsx?${new URLSearchParams({
              ...(statusFilter ? { status: statusFilter } : {}),
              ...(committeeFilter ? { committee_id: committeeFilter } : {})
            }).toString()}`}
            className="px-3 py-2 text-xs font-semibold bg-[#13A89E] text-white rounded-lg inline-flex items-center gap-1.5 hover:bg-[#0E877F]"
          >
            <Download className="w-3.5 h-3.5" /> تصدير Excel
          </a>
        </div>
      </div>

      {/* Dynamic Join Form Questions Panel */}
      {showQuestions && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B2545] font-display">أسئلة استمارة الانضمام الإضافية</h3>
              <p className="text-slate-500 mt-0.5">تظهر هذه الأسئلة مباشرة للراغبين في الانضمام وتصل إجاباتهم مع الطلب.</p>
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
            <button type="submit" className="sm:col-span-2 px-3 py-2 bg-[#0B2545] hover:bg-[#13315C] text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1">
              <Save className="w-3.5 h-3.5" /> {editingQ ? 'حفظ التعديل' : 'إضافة السؤال'}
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
                      className="text-[#0B2545] font-semibold hover:underline inline-flex items-center gap-1"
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
              <th className="py-3 px-3 text-start">الرقم القومي</th>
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
                <td colSpan={8} className="py-8 text-center text-slate-500">لا توجد طلبات مطابقة</td>
              </tr>
            ) : (
              apps.map((a) => {
                const st = statusLabel(a.status);
                return (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono-num font-bold text-[#0B2545]">{a.application_number}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{a.full_name}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono-num text-slate-800 block">{a.national_id_display || a.national_id_masked || '-'}</span>
                      <span className="text-[10px] text-slate-500">تحقق صيغة فقط</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">{a.phone}<br />{a.email}</td>
                    <td className="py-2.5 px-3 text-slate-600">{a.governorate}</td>
                    <td className="py-2.5 px-3 text-slate-700">{a.assigned_committee_name || a.preferred_committee_name || '-'}</td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${st.cls}`}>{st.text}</span>
                    </td>
                    <td className="py-2.5 px-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewing(a);
                          setReviewForm({
                            full_name: a.full_name || '',
                            national_id_number: a.can_view_full_id ? (a.national_id_number || '') : '',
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
                            reason: a.reason || a.join_motivation || '',
                            status: a.status === 'pending' || a.status === 'new' ? 'under_review' : a.status,
                            assigned_committee_id: String(a.assigned_committee_id || a.preferred_committee_id || ''),
                            position_title: 'عضو عامل',
                            admin_notes: a.admin_notes || '',
                            rejection_reason: a.rejection_reason || '',
                            issue_card: true
                          });
                          setDocsReviewForm({
                            docs_review_status: a.docs_review_status || 'unreviewed',
                            docs_review_notes: a.docs_review_notes || ''
                          });
                          setConfirmPurge(false);
                          void loadAppLogs(a.id);
                        }}
                        className="px-2.5 py-1 bg-[#0B2545] text-white rounded-md font-semibold hover:bg-[#13315C]"
                      >
                        مراجعة
                      </button>
                      <button type="button" onClick={() => removeApp(a.id)} className="p-1 text-red-600 hover:bg-red-50 rounded-md">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {reviewing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-4 border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold font-display text-[#0B2545]">
                  مراجعة طلب العضوية: {reviewing.full_name}
                </h3>
                <p className="text-[11px] font-mono-num text-slate-500 mt-0.5">
                  {reviewing.application_number} · تاريخ التقديم: {String(reviewing.created_at || '').slice(0, 16)}
                </p>
              </div>
              <button type="button" onClick={() => setReviewing(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            {/* National ID verification & extracted summary */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-emerald-900 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  الرقم القومي: <span className="font-mono-num">{reviewing.national_id_display || reviewing.national_id_masked || '-'}</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-bold text-slate-700">
                  {reviewing.can_view_full_id ? 'عرض كامل (مصرح)' : 'مقنّع حسب الصلاحية'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white rounded-lg p-2.5 border border-emerald-100">
                <div><span className="text-slate-500 block text-[10px]">تاريخ الميلاد</span><strong>{reviewing.birth_date || '-'}</strong></div>
                <div><span className="text-slate-500 block text-[10px]">السن</span><strong>{reviewing.age || '-'}</strong></div>
                <div><span className="text-slate-500 block text-[10px]">النوع</span><strong>{reviewing.gender || '-'}</strong></div>
                <div><span className="text-slate-500 block text-[10px]">محافظة الميلاد</span><strong>{reviewing.birth_governorate || '-'}</strong></div>
              </div>
              <p className="text-[11px] text-slate-600">
                تم التحقق من صيغة الرقم القومي واستخراج بياناته – لم يتم التحقق من الهوية حكوميًا.
              </p>
            </div>

            {/* Dedicated Identity & Documents Review Section */}
            <div className="rounded-xl border border-[#0B2545]/20 bg-white overflow-hidden">
              <div className="px-4 py-3 bg-[#0B2545] text-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold text-sm">
                  <Lock className="w-4 h-4 text-[#13A89E]" />
                  <span>مراجعة الهوية والمستندات</span>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 text-teal-100">
                  {reviewing.docs_review_status === 'verified'
                    ? 'مستندات سليمة'
                    : reviewing.docs_review_status === 'under_review'
                      ? 'قيد المراجعة'
                      : reviewing.docs_review_status === 'unclear'
                        ? 'صورة غير واضحة'
                        : reviewing.docs_review_status === 'incomplete'
                          ? 'المستندات غير مكتملة'
                          : reviewing.docs_review_status === 'needs_reupload'
                            ? 'تحتاج إلى إعادة رفع'
                            : 'لم تتم المراجعة'}
                </span>
              </div>

              <div className="p-4 space-y-4 text-xs">
                {!reviewing.can_review_identity ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700 flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[#0B2545] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold text-[#0B2545]">المستندات الحساسة محمية بصلاحية مستقلة</p>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        لا يمتلك حسابك صلاحية <code className="font-mono bg-white border border-slate-200 px-1 rounded">applications:review_identity</code> المطلوبة لعرض صور بطاقة الرقم القومي أو الصورة الشخصية المشفرة.
                        حالة الإرفاق: صورة شخصية ({reviewing.has_personal_photo ? 'مرفقة' : 'غير مرفقة'}) · وجه أمامي ({reviewing.has_id_front ? 'مرفقة' : 'غير مرفقة'}) · وجه خلفي ({reviewing.has_id_back ? 'مرفقة' : 'غير مرفقة'}).
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                        <p className="font-bold text-[#0B2545] text-[11px]">الصورة الشخصية</p>
                        {reviewing.personal_photo_view_url ? (
                          <a href={reviewing.personal_photo_view_url} target="_blank" rel="noopener noreferrer" className="block rounded-lg overflow-hidden border border-slate-200 bg-white h-36">
                            <img src={reviewing.personal_photo_view_url} alt="الصورة الشخصية" className="w-full h-full object-contain" />
                          </a>
                        ) : (
                          <div className="h-36 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-400 text-[11px]">
                            غير متوفرة
                          </div>
                        )}
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                        <p className="font-bold text-[#0B2545] text-[11px]">الوجه الأمامي للبطاقة</p>
                        {reviewing.id_front_view_url ? (
                          <a href={reviewing.id_front_view_url} target="_blank" rel="noopener noreferrer" className="block rounded-lg overflow-hidden border border-slate-200 bg-white h-36">
                            <img src={reviewing.id_front_view_url} alt="الوجه الأمامي للبطاقة" className="w-full h-full object-contain" />
                          </a>
                        ) : (
                          <div className="h-36 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-400 text-[11px]">
                            {reviewing.has_id_front ? 'انتهت صلاحية الرابط — أعد فتح الطلب' : 'غير متوفرة / محذوفة'}
                          </div>
                        )}
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                        <p className="font-bold text-[#0B2545] text-[11px]">الوجه الخلفي للبطاقة</p>
                        {reviewing.id_back_view_url ? (
                          <a href={reviewing.id_back_view_url} target="_blank" rel="noopener noreferrer" className="block rounded-lg overflow-hidden border border-slate-200 bg-white h-36">
                            <img src={reviewing.id_back_view_url} alt="الوجه الخلفي للبطاقة" className="w-full h-full object-contain" />
                          </a>
                        ) : (
                          <div className="h-36 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-400 text-[11px]">
                            {reviewing.has_id_back ? 'انتهت صلاحية الرابط — أعد فتح الطلب' : 'غير متوفرة / محذوفة'}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span><strong>الاسم المسجل:</strong> {reviewing.full_name}</span>
                      <span><strong>موافقة النشر العام للصورة الشخصية:</strong> {reviewing.photo_public_consent ? 'نعم' : 'لا (للكارنيه وملف العضو فقط)'}</span>
                      <span className="text-[#0E877F] font-bold">كل عملية عرض تُسجّل تلقائيًا في سجل التدقيق</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block font-bold text-[#0B2545] mb-1">حالة مراجعة المستندات</label>
                        <select
                          value={docsReviewForm.docs_review_status}
                          onChange={(e) => setDocsReviewForm((p) => ({ ...p, docs_review_status: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="unreviewed">لم تتم المراجعة</option>
                          <option value="under_review">قيد المراجعة</option>
                          <option value="verified">مستندات سليمة</option>
                          <option value="unclear">صورة غير واضحة</option>
                          <option value="incomplete">المستندات غير مكتملة</option>
                          <option value="needs_reupload">تحتاج إلى إعادة رفع</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-[#0B2545] mb-1">ملاحظات مراجعة المستندات</label>
                        <input
                          value={docsReviewForm.docs_review_notes}
                          onChange={(e) => setDocsReviewForm((p) => ({ ...p, docs_review_notes: e.target.value }))}
                          placeholder="مثال: الوجه الخلفي غير واضح — يُرجى إعادة التصوير"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={docsSaving}
                        onClick={saveIdentityReview}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#13A89E] hover:bg-[#0E877F] text-white font-bold disabled:opacity-60"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{docsSaving ? 'جارٍ الحفظ...' : 'حفظ حالة مراجعة المستندات'}</span>
                      </button>

                      {(reviewing.has_id_front || reviewing.has_id_back) && (
                        confirmPurge ? (
                          <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                            <span className="text-[11px] font-bold text-rose-800">تأكيد الحذف النهائي لصور البطاقة؟</span>
                            <button
                              type="button"
                              disabled={docsSaving}
                              onClick={purgeIdentityDocs}
                              className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold text-[11px]"
                            >
                              نعم، احذف
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmPurge(false)}
                              className="px-2 py-1 rounded bg-white border border-slate-300 text-slate-700 font-bold text-[11px]"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmPurge(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-bold hover:bg-rose-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف صور البطاقة نهائيًا (سياسة الاحتفاظ)</span>
                          </button>
                        )
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Extended Step 1-6 Application Summary */}
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 text-xs space-y-2 text-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {reviewing.marital_status && <p><strong>الحالة الاجتماعية:</strong> {reviewing.marital_status}</p>}
                {reviewing.detailed_address && <p><strong>العنوان التفصيلي:</strong> {reviewing.detailed_address}</p>}
                {reviewing.education_status && <p><strong>الحالة التعليمية:</strong> {reviewing.education_status}</p>}
                {reviewing.current_job && <p><strong>الوظيفة الحالية:</strong> {reviewing.current_job}</p>}
                {reviewing.employer && <p><strong>جهة العمل:</strong> {reviewing.employer}</p>}
                {reviewing.weekly_hours && <p><strong>الساعات الأسبوعية:</strong> {reviewing.weekly_hours}</p>}
                {reviewing.interests && <p><strong>اهتمامات إضافية:</strong> {reviewing.interests}</p>}
              </div>
              {reviewing.volunteer_activities && <p><strong>الأنشطة التطوعية:</strong> {reviewing.volunteer_activities}</p>}
              {reviewing.community_participations && <p><strong>المشاركات المجتمعية:</strong> {reviewing.community_participations}</p>}
              {reviewing.training_courses && <p><strong>الدورات التدريبية:</strong> {reviewing.training_courses}</p>}
              {reviewing.expected_contribution && <p><strong>المساهمة المتوقعة:</strong> {reviewing.expected_contribution}</p>}
              {reviewing.additional_notes && <p><strong>ملاحظات المتقدم:</strong> {reviewing.additional_notes}</p>}
              {reviewing.portfolio_url && (
                <p>
                  <strong>رابط الأعمال:</strong>{' '}
                  <a href={reviewing.portfolio_url} target="_blank" rel="noopener noreferrer" className="text-[#13A89E] underline">
                    {reviewing.portfolio_url}
                  </a>
                </p>
              )}
              {reviewing.cv_url && (
                <a href={reviewing.cv_url} target="_blank" rel="noopener noreferrer" className="text-[#0B2545] font-bold underline inline-block pt-1">
                  عرض السيرة الذاتية المرفقة
                </a>
              )}
              {renderCustomAnswers(reviewing.custom_answers_json)}
              <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-3 text-[11px] text-slate-600">
                <span>الموافقة على الخصوصية: {reviewing.privacy_consent ? '✓ نعم' : '—'}</span>
                <span>الإقرار بصحة البيانات: {reviewing.data_accuracy_declaration ? '✓ نعم' : '—'}</span>
              </div>
            </div>

            <form onSubmit={submitReview} className="space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <p className="font-bold text-slate-900">تعديل بيانات المتقدم</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">الاسم الكامل *</label>
                    <input required value={reviewForm.full_name} onChange={(e) => setReviewForm({ ...reviewForm, full_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">الرقم القومي</label>
                    {reviewing.can_view_full_id ? (
                      <input inputMode="numeric" maxLength={14} value={reviewForm.national_id_number} onChange={(e) => setReviewForm({ ...reviewForm, national_id_number: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num" />
                    ) : (
                      <input disabled value={reviewing.national_id_masked || 'مقنّع'} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-100 text-slate-500 font-mono-num" />
                    )}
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">القرار</label>
                  <select value={reviewForm.status} onChange={(e) => setReviewForm({ ...reviewForm, status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="under_review">قيد المراجعة</option>
                    <option value="accepted">قبول العضوية وتفعيل الملف</option>
                    <option value="needs_info">طلب استكمال البيانات</option>
                    <option value="rejected">رفض الطلب</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">اللجنة المعينة</label>
                  <select value={reviewForm.assigned_committee_id} onChange={(e) => setReviewForm({ ...reviewForm, assigned_committee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="">-- اختر اللجنة --</option>
                    {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                  </select>
                </div>
              </div>

              {reviewForm.status === 'rejected' && (
                <div>
                  <label className="block font-bold text-rose-700 mb-1">سبب الرفض (إلزامي) *</label>
                  <textarea
                    required
                    rows={2}
                    placeholder="اكتب سببًا واضحًا ومهنيًا لرفض الطلب..."
                    value={reviewForm.rejection_reason}
                    onChange={(e) => setReviewForm({ ...reviewForm, rejection_reason: e.target.value })}
                    className="w-full px-3 py-2 border border-rose-300 rounded-lg bg-rose-50/30"
                  />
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

              <button type="submit" className="w-full py-2.5 bg-[#0B2545] hover:bg-[#13315C] text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Check className="w-4 h-4" /> حفظ البيانات والقرار
              </button>
            </form>

            {/* Audit History Log */}
            <div className="border-t border-slate-200 pt-4 space-y-2 text-xs">
              <p className="font-bold text-[#0B2545] flex items-center gap-1.5">
                <History className="w-4 h-4 text-[#13A89E]" />
                سجل الإجراءات والتعديلات على هذا الطلب
              </p>
              {logsLoading ? (
                <p className="text-slate-500">جارٍ تحميل السجل...</p>
              ) : appLogs.length === 0 ? (
                <p className="text-slate-500">لا توجد إجراءات مسجلة بعد.</p>
              ) : (
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50">
                  {appLogs.map((log) => (
                    <div key={log.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#0B2545]">{log.action}</span>
                        <span className="text-slate-500 mx-1.5">·</span>
                        <span className="text-slate-700">{log.actor}</span>
                      </div>
                      <span className="font-mono-num text-[11px] text-slate-500">{log.created_at}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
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
  const [members, setMembers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [modalError, setModalError] = useState('');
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

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 3000);
  };

  const flashError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 5000);
  };

  const load = async () => {
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (statusFilter) qs.set('status', statusFilter);
    if (committeeFilter) qs.set('committee_id', committeeFilter);
    try {
      const d = await adminRequest(`/api/admin/members?${qs}`);
      setMembers(Array.isArray(d) ? d : []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل بيانات الأعضاء');
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter, committeeFilter]);

  const openAdd = () => {
    setEditing(null);
    setModalError('');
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
    setModalError('');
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
    setModalError('');
    const url = editing ? `/api/admin/members/${editing.id}` : '/api/admin/members';
    const method = editing ? 'PATCH' : 'POST';
    try {
      await adminRequest(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, expires_at: form.no_expiry ? '' : form.expires_at })
      });
      setModalOpen(false);
      await load();
      flash(editing ? 'تم حفظ تعديلات بيانات العضو بنجاح ✓' : 'تمت إضافة وحفظ العضو بنجاح ✓');
    } catch (err: any) {
      setModalError(err?.message || 'تعذر حفظ بيانات العضو');
    }
  };

  const issueCardForMember = async (m: any) => {
    const isPermanent = !m.expires_at || (String(m.position_title || '').includes('رئيس المبادرة') && !String(m.position_title || '').includes('نائب'));
    try {
      await adminRequest('/api/admin/cards/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ member_id: m.id, no_expiry: isPermanent, expiry_date: isPermanent ? '' : m.expires_at })
      });
      await load();
      flash(`تم إصدار وحفظ كارنيه العضو ${m.full_name} بنجاح ✓`);
    } catch (err: any) {
      flashError(err?.message || 'تعذر إصدار الكارنيه');
    }
  };

  const deleteMember = async (id: number) => {
    try {
      await adminRequest(`/api/admin/members/${id}`, { method: 'DELETE' });
      await load();
      flash('تم حذف العضو بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حذف العضو');
    }
  };

  const activateMemberPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdModalMember) return;
    setPwdError('');
    setPwdResult(null);
    try {
      const d = await adminRequest(`/api/admin/members/${pwdModalMember.id}/activate-account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwdInput.trim() || undefined })
      });
      setPwdResult(d);
      await load();
      flash('تم حفظ وتفعيل كلمة مرور العضو بنجاح ✓');
    } catch (err: any) {
      setPwdError(err?.message || 'تعذر تفعيل الحساب');
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="إدارة الأعضاء"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          await load();
          flash('تم حفظ ومزامنة بيانات الأعضاء بنجاح ✓');
        }}
      />

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث بالاسم أو رقم العضوية..." className="px-3 py-2 text-xs border border-slate-300 rounded-lg w-52" />
          <button type="button" onClick={load} className="px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg">بحث</button>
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
        <div className="flex items-center gap-2">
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
                <tr key={m.id}>
                  <td className="py-2.5 px-3 font-mono-num font-bold text-blue-700">{m.member_number}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">
                    {m.full_name}
                    <p className="text-[11px] font-normal font-mono-num text-slate-500">{m.email}</p>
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
                  <td className="py-2.5 px-3 flex items-center gap-2">
                    {canEditMember && (
                      <button type="button" onClick={() => openEdit(m)} className="text-blue-700 font-semibold hover:underline">تعديل</button>
                    )}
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-display">{editing ? 'تعديل بيانات العضو' : 'إضافة عضو جديد'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={saveMember} className="space-y-3 text-xs">
              {modalError && <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg font-semibold">{modalError}</div>}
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
              <label className="flex items-center justify-center gap-2 py-2 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>{form.avatar_url ? 'تم رفع الصورة ✓' : 'رفع صورة العضو'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setForm({ ...form, avatar_url: await uploadAdminFile(file, 'avatars') });
                }} />
              </label>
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
    </div>
  );
};
