import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Building2,
  Crown,
  FileSpreadsheet,
  History,
  Megaphone,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, extractApiError } from '../../lib/authFetch';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import { SafeImage } from '../../components/SafeImage';

export const AdminOrgHierarchyTab: React.FC = () => {
  const { liveVersion } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Assign / Promote / Replace Modal
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    member_id: '',
    scope_type: 'committee' as 'initiative' | 'committee',
    committee_id: '',
    role_key: 'committee_head',
    custom_position_title: '',
    notes: '',
    replace_existing_head: false
  });
  const [conflictHolder, setConflictHolder] = useState<{ full_name: string; member_number: string; position_title: string; message: string } | null>(null);
  const [savingAssign, setSavingAssign] = useState(false);

  // Transfer Committee Modal
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    member_id: '',
    to_committee_id: '',
    new_role_key: 'committee_member',
    notes: ''
  });
  const [savingTransfer, setSavingTransfer] = useState(false);

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const load = async (): Promise<boolean> => {
    try {
      const r = await apiFetch('/api/admin/org/overview');
      if (!r.ok) {
        setErrorMsg(await extractApiError(r, 'تعذر تحميل الهيكل التنظيمي'));
        return false;
      }
      const d = await r.json();
      setData(d);
      setErrorMsg('');
      return true;
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم أثناء تحميل الهيكل التنظيمي');
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [liveVersion]);

  const openQuickAssign = (committeeId: number, roleKey: string, scopeType: 'initiative' | 'committee' = 'committee') => {
    setConflictHolder(null);
    setAssignForm({
      member_id: '',
      scope_type: scopeType,
      committee_id: committeeId ? String(committeeId) : '',
      role_key: roleKey,
      custom_position_title: '',
      notes: '',
      replace_existing_head: false
    });
    setAssignModalOpen(true);
  };

  const submitAssign = async (e: React.FormEvent, forceReplace = false) => {
    e.preventDefault();
    setSavingAssign(true);
    setErrorMsg('');
    try {
      const res = await apiFetch('/api/admin/org/assign-position', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          member_id: Number(assignForm.member_id),
          scope_type: assignForm.scope_type,
          committee_id: assignForm.scope_type === 'committee' ? Number(assignForm.committee_id) : null,
          role_key: assignForm.role_key,
          custom_position_title: assignForm.custom_position_title.trim(),
          notes: assignForm.notes.trim(),
          replace_existing_head: forceReplace || assignForm.replace_existing_head
        })
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && body.currentHolder) {
        setConflictHolder({
          ...body.currentHolder,
          message: body.error
        });
        return;
      }
      if (!res.ok) {
        setErrorMsg(body.error || 'تعذر حفظ التعيين');
        return;
      }
      setAssignModalOpen(false);
      setConflictHolder(null);
      await load();
      flash(body.message || 'تم اعتماد التعيين التنظيمي بنجاح ✓');
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم');
    } finally {
      setSavingAssign(false);
    }
  };

  const submitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTransfer(true);
    setErrorMsg('');
    try {
      const res = await apiFetch('/api/admin/org/transfer-committee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          member_id: Number(transferForm.member_id),
          to_committee_id: Number(transferForm.to_committee_id),
          new_role_key: transferForm.new_role_key,
          notes: transferForm.notes.trim()
        })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(body.error || 'تعذر نقل العضو');
        return;
      }
      setTransferModalOpen(false);
      await load();
      flash(body.message || 'تم نقل العضو إلى اللجنة المستهدفة بنجاح ✓');
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم');
    } finally {
      setSavingTransfer(false);
    }
  };

  if (loading && !data) {
    return <div className="py-12 text-center text-xs text-slate-500">جارٍ تحميل الهيكل التنظيمي والقيادي...</div>;
  }

  const isUpperAdmin = Boolean(data?.isUpperAdmin);
  const initLead = data?.initiativeLeadership || { president: [], vice_presidents: [], assistants: [] };
  const committees: any[] = Array.isArray(data?.committees) ? data.committees : [];
  const activeMembers: any[] = Array.isArray(data?.activeMembers) ? data.activeMembers : [];
  const recentHistory: any[] = Array.isArray(data?.recentHistory) ? data.recentHistory : [];

  return (
    <div className="space-y-6">
      <AdminSectionSaveBar
        sectionName="الهيكل التنظيمي والمناصب واللجان العشر"
        notice={notice}
        error={errorMsg}
        saveLabel="تحديث الهيكل"
        onSave={async () => {
          const ok = await load();
          if (ok) flash('تم تحديث بيانات الهيكل التنظيمي بنجاح ✓');
          return ok;
        }}
      />

      {/* Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <h3 className="text-sm font-bold text-slate-950 font-display">الحوكمة والهيكل الإداري للمبادرة واللجان العشر</h3>
          <p className="text-slate-500 mt-0.5">
            {isUpperAdmin
              ? 'رئيس واحد لكل لجنة وللمبادرة مع إمكانية تعيين أكثر من نائب ومساعد ونقل الأعضاء بين اللجان.'
              : 'عرض الهيكل التنظيمي (تغيير المناصب ونقل الأعضاء مقتصر على الإدارة العليا فقط).'}
          </p>
        </div>
        {isUpperAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openQuickAssign(committees[0]?.id || 0, 'committee_head', 'committee')}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Crown className="w-3.5 h-3.5" /> تعيين / ترقية منصب
            </button>
            <button
              type="button"
              onClick={() => {
                setTransferForm({
                  member_id: '',
                  to_committee_id: committees[0]?.id ? String(committees[0].id) : '',
                  new_role_key: 'committee_member',
                  notes: ''
                });
                setTransferModalOpen(true);
              }}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> نقل عضو بين اللجان
            </button>
          </div>
        )}
      </div>

      {/* Initiative Top Leadership */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h4 className="text-sm font-bold text-slate-950 font-display flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <span>القيادة العليا للمبادرة (المستوى المركزي)</span>
          </h4>
          {isUpperAdmin && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openQuickAssign(0, 'vice_president', 'initiative')}
                className="px-3 py-1.5 border border-slate-300 hover:border-blue-600 text-slate-800 rounded-lg font-semibold whitespace-nowrap"
              >
                + تعيين نائب رئيس المبادرة
              </button>
              <button
                type="button"
                onClick={() => openQuickAssign(0, 'assistant_president', 'initiative')}
                className="px-3 py-1.5 border border-slate-300 hover:border-blue-600 text-slate-800 rounded-lg font-semibold whitespace-nowrap"
              >
                + تعيين مساعد رئيس المبادرة
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-2">
            <p className="font-bold text-slate-700">رئيس المبادرة (مقعد واحد)</p>
            {initLead.president.length === 0 ? (
              <p className="text-slate-400">لم يُعيَّن رئيس مبادرة نشط في جدول الأعضاء</p>
            ) : (
              initLead.president.map((p: any) => (
                <div key={p.id} className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-lg p-2.5">
                  <SafeImage src={p.avatar_url} alt={p.full_name} fallbackTitle={p.full_name} className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-bold text-slate-950 truncate">{p.full_name}</p>
                    <p className="text-[11px] text-blue-700 font-mono-num tabular-nums">{p.member_number} · {p.position_title}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-2">
            <p className="font-bold text-slate-700">نواب رئيس المبادرة ({initLead.vice_presidents.length})</p>
            {initLead.vice_presidents.length === 0 ? (
              <p className="text-slate-400">لا يوجد نواب مسجلون حاليًا</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {initLead.vice_presidents.map((p: any) => (
                  <div key={p.id} className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">{p.full_name}</span>
                    <span className="font-mono-num text-[11px] text-slate-500 tabular-nums shrink-0">{p.member_number}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-2">
            <p className="font-bold text-slate-700">مساعدو رئيس المبادرة ({initLead.assistants.length})</p>
            {initLead.assistants.length === 0 ? (
              <p className="text-slate-400">لا يوجد مساعدون مسجلون حاليًا</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {initLead.assistants.map((p: any) => (
                  <div key={p.id} className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">{p.full_name}</span>
                    <span className="font-mono-num text-[11px] text-slate-500 tabular-nums shrink-0">{p.member_number}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 10 Committees Hierarchy Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {committees.map((c) => (
          <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
                  <h4 className="text-sm font-bold text-slate-950 font-display">{c.name_ar}</h4>
                </div>
                {c.slug === 'training' && (
                  <p className="text-[11px] text-amber-700 font-semibold mt-0.5">يشترط اعتماد شهادة المدرب المعتمد</p>
                )}
              </div>
              <div className="text-end font-mono-num tabular-nums text-[11px] text-slate-600 shrink-0">
                <span className="font-bold text-slate-900">{c.totalCount}</span> عضو ·{' '}
                <span className="font-bold text-blue-700">{c.trainersCount}</span> مدرب
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100">
                <span className="text-slate-500">رئيس اللجنة:</span>
                <div className="flex items-center gap-2">
                  {c.head ? (
                    <span className="font-bold text-slate-950">
                      {c.head.full_name} <span className="font-mono-num text-slate-400">({c.head.member_number})</span>
                    </span>
                  ) : (
                    <span className="text-amber-700 font-semibold">شاغر</span>
                  )}
                  {isUpperAdmin && (
                    <button
                      type="button"
                      onClick={() => openQuickAssign(c.id, 'committee_head', 'committee')}
                      className="text-blue-700 hover:underline font-semibold whitespace-nowrap"
                    >
                      {c.head ? 'تبديل' : 'تعيين'}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-start justify-between gap-2 py-1.5 border-b border-slate-100">
                <span className="text-slate-500 shrink-0">نواب الرئيس ({c.vps.length}):</span>
                <div className="text-end">
                  {c.vps.length > 0 ? (
                    <span className="text-slate-800 font-medium">{c.vps.map((v: any) => v.full_name).join(' ، ')}</span>
                  ) : (
                    <span className="text-slate-400">لا يوجد</span>
                  )}
                  {isUpperAdmin && (
                    <button
                      type="button"
                      onClick={() => openQuickAssign(c.id, 'committee_vp', 'committee')}
                      className="ms-2 text-blue-700 hover:underline font-semibold"
                    >
                      + إضافة
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-start justify-between gap-2 py-1.5">
                <span className="text-slate-500 shrink-0">المساعدون ({c.assistants.length}):</span>
                <div className="text-end">
                  {c.assistants.length > 0 ? (
                    <span className="text-slate-800 font-medium">{c.assistants.map((a: any) => a.full_name).join(' ، ')}</span>
                  ) : (
                    <span className="text-slate-400">لا يوجد</span>
                  )}
                  {isUpperAdmin && (
                    <button
                      type="button"
                      onClick={() => openQuickAssign(c.id, 'committee_assistant', 'committee')}
                      className="ms-2 text-blue-700 hover:underline font-semibold"
                    >
                      + إضافة
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Assignments History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h4 className="font-bold text-slate-950 font-display flex items-center gap-2">
            <History className="w-4 h-4 text-blue-700" />
            <span>سجل التعيينات والترقيات والتنقلات التنظيمية</span>
          </h4>
          <span className="font-mono-num text-slate-500 tabular-nums">{recentHistory.length} سجل</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-start">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 text-start">العضو</th>
                <th className="py-2.5 px-3 text-start">النطاق / اللجنة</th>
                <th className="py-2.5 px-3 text-start">المنصب المسجل</th>
                <th className="py-2.5 px-3 text-start">نوع الحركة</th>
                <th className="py-2.5 px-3 text-start">بواسطة</th>
                <th className="py-2.5 px-3 text-start">التاريخ والحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentHistory.length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-center text-slate-400">لا توجد حركات تنظيمية مسجلة بعد</td></tr>
              ) : (
                recentHistory.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                      {h.full_name} <span className="font-mono-num text-slate-400 text-[11px]">({h.member_number})</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{h.committee_name || 'القيادة العليا للمبادرة'}</td>
                    <td className="py-2.5 px-3 font-semibold text-blue-800">{h.position_title}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {h.action_type === 'transfer'
                        ? 'نقل لجنة'
                        : h.action_type === 'demotion'
                          ? 'انتهاء تكليف / استبدال'
                          : h.action_type === 'promotion'
                            ? 'ترقية وتكليف'
                            : 'تعيين'}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-500">{h.assigned_by}</td>
                    <td className="py-2.5 px-3 font-mono-num tabular-nums text-slate-600 whitespace-nowrap">
                      {h.started_at} · {h.is_current ? <span className="text-emerald-700 font-bold">سارٍ</span> : `انتهى ${h.ended_at || ''}`}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Assign Position Modal */}
      {assignModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold font-display text-slate-950">تعيين / ترقية منصب تنظيمي</h3>
              <button type="button" onClick={() => setAssignModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            {conflictHolder && (
              <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-2.5">
                <p className="font-bold">تنبيه: يوجد شاغل حالي للمنصب (رئيس واحد مسموح فقط)</p>
                <p>{conflictHolder.message}</p>
                <button
                  type="button"
                  disabled={savingAssign}
                  onClick={(e) => void submitAssign(e as any, true)}
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-bold"
                >
                  تأكيد استبدال {conflictHolder.full_name} وتعيين العضو المختار
                </button>
              </div>
            )}
            <form onSubmit={(e) => void submitAssign(e, false)} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">اختر العضو *</label>
                <select
                  required
                  value={assignForm.member_id}
                  onChange={(e) => {
                    setConflictHolder(null);
                    setAssignForm((f) => ({ ...f, member_id: e.target.value }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- اختر العضو --</option>
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.member_number} — {m.full_name} ({m.committee_name || 'عام'} / {m.position_title})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">النطاق *</label>
                  <select
                    value={assignForm.scope_type}
                    onChange={(e) => {
                      const nextScope = e.target.value === 'initiative' ? 'initiative' : 'committee';
                      setConflictHolder(null);
                      setAssignForm((f) => ({
                        ...f,
                        scope_type: nextScope,
                        role_key: nextScope === 'initiative' ? 'vice_president' : 'committee_head'
                      }));
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="committee">داخل لجنة متخصصة</option>
                    <option value="initiative">القيادة العليا للمبادرة</option>
                  </select>
                </div>
                {assignForm.scope_type === 'committee' ? (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">اللجنة *</label>
                    <select
                      required
                      value={assignForm.committee_id}
                      onChange={(e) => {
                        setConflictHolder(null);
                        setAssignForm((f) => ({ ...f, committee_id: e.target.value }));
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- اختر اللجنة --</option>
                      {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                    </select>
                  </div>
                ) : (
                  <div className="flex items-end pb-2 text-slate-500">نطاق مركزي على مستوى المبادرة</div>
                )}
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">المنصب التنظيمي *</label>
                <select
                  value={assignForm.role_key}
                  onChange={(e) => {
                    setConflictHolder(null);
                    setAssignForm((f) => ({ ...f, role_key: e.target.value }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {assignForm.scope_type === 'initiative' ? (
                    <>
                      <option value="president">رئيس المبادرة (مقعد واحد فقط)</option>
                      <option value="vice_president">نائب رئيس المبادرة</option>
                      <option value="assistant_president">مساعد رئيس المبادرة</option>
                    </>
                  ) : (
                    <>
                      <option value="committee_head">رئيس اللجنة (مقعد واحد فقط لكل لجنة)</option>
                      <option value="committee_vp">نائب رئيس اللجنة (متاح أكثر من نائب)</option>
                      <option value="committee_assistant">مساعد رئيس اللجنة (متاح أكثر من مساعد)</option>
                      <option value="committee_member">عضو لجنة</option>
                    </>
                  )}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">مسمى مخصص للكارنيه (اختياري)</label>
                <input
                  value={assignForm.custom_position_title}
                  onChange={(e) => setAssignForm((f) => ({ ...f, custom_position_title: e.target.value }))}
                  placeholder="اتركه فارغًا لاستخدام المسمى القياسي..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ملاحظات القرار الإداري (اختياري)</label>
                <input
                  value={assignForm.notes}
                  onChange={(e) => setAssignForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="قرار إداري أو سبب التكليف..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAssignModalOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700">إلغاء</button>
                <button type="submit" disabled={savingAssign} className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-bold disabled:opacity-60">
                  {savingAssign ? 'جارٍ الاعتماد...' : 'اعتماد وتنفيذ التعيين'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Member Committee Modal */}
      {transferModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold font-display text-slate-950">نقل عضو إلى لجنة أخرى</h3>
              <button type="button" onClick={() => setTransferModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={submitTransfer} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">العضو المراد نقله *</label>
                <select
                  required
                  value={transferForm.member_id}
                  onChange={(e) => setTransferForm((f) => ({ ...f, member_id: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- اختر العضو --</option>
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.member_number} — {m.full_name} ({m.committee_name || 'عام'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">اللجنة المستهدفة *</label>
                <select
                  required
                  value={transferForm.to_committee_id}
                  onChange={(e) => setTransferForm((f) => ({ ...f, to_committee_id: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- اختر اللجنة --</option>
                  {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الصفة في اللجنة الجديدة</label>
                <select
                  value={transferForm.new_role_key}
                  onChange={(e) => setTransferForm((f) => ({ ...f, new_role_key: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="committee_member">عضو لجنة</option>
                  <option value="committee_assistant">مساعد رئيس اللجنة</option>
                  <option value="committee_vp">نائب رئيس اللجنة</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">سبب النقل (اختياري)</label>
                <input
                  value={transferForm.notes}
                  onChange={(e) => setTransferForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setTransferModalOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700">إلغاء</button>
                <button type="submit" disabled={savingTransfer} className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold disabled:opacity-60">
                  {savingTransfer ? 'جارٍ النقل...' : 'تأكيد النقل التنظيمي'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminCommitteesWorkspaceTab: React.FC = () => {
  const { user, committees, liveVersion } = useApp();
  const isCommitteeScoped = user?.scopeType === 'committee' && Boolean(user.committeeId);
  const [selectedId, setSelectedId] = useState<number>(() =>
    user?.committeeId ? Number(user.committeeId) : Number(committees[0]?.id || 1)
  );
  const [workspace, setWorkspace] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [annForm, setAnnForm] = useState({ title_ar: '', body_ar: '', is_pinned: false });
  const [postingAnn, setPostingAnn] = useState(false);

  useEffect(() => {
    if (isCommitteeScoped && user?.committeeId) {
      setSelectedId(Number(user.committeeId));
    } else if (!selectedId && committees[0]?.id) {
      setSelectedId(Number(committees[0].id));
    }
  }, [user?.committeeId, committees]);

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const loadWorkspace = async (cid = selectedId): Promise<boolean> => {
    if (!cid) return false;
    setLoading(true);
    try {
      const r = await apiFetch(`/api/admin/committees/${cid}/workspace`);
      if (!r.ok) {
        setErrorMsg(await extractApiError(r, 'تعذر تحميل مساحة عمل اللجنة'));
        return false;
      }
      setWorkspace(await r.json());
      setErrorMsg('');
      return true;
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم أثناء تحميل اللجنة');
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedId) void loadWorkspace(selectedId);
  }, [selectedId, liveVersion]);

  const downloadCommitteeExcel = async () => {
    try {
      const r = await apiFetch(`/api/admin/members/export-xlsx?report=committee&committee_id=${selectedId}`);
      if (!r.ok) {
        setErrorMsg(await extractApiError(r, 'تعذر تصدير تقرير اللجنة'));
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `committee-${selectedId}-report.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash('تم تنزيل تقرير اللجنة بصيغة Excel بنجاح ✓');
    } catch {
      setErrorMsg('تعذر تحميل ملف Excel');
    }
  };

  const postAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostingAnn(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/admin/committees/${selectedId}/announcements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(annForm)
      });
      if (!res.ok) {
        setErrorMsg(await extractApiError(res, 'تعذر نشر التوجيه'));
        return;
      }
      setAnnForm({ title_ar: '', body_ar: '', is_pinned: false });
      await loadWorkspace(selectedId);
      flash('تم نشر توجيه اللجنة بنجاح ✓');
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم');
    } finally {
      setPostingAnn(false);
    }
  };

  const availableCommittees = isCommitteeScoped
    ? committees.filter((c) => Number(c.id) === Number(user?.committeeId))
    : committees;

  return (
    <div className="space-y-5">
      <AdminSectionSaveBar
        sectionName={`مساحة عمل اللجان التخصصية${workspace?.committee?.name_ar ? ` — ${workspace.committee.name_ar}` : ''}`}
        notice={notice}
        error={errorMsg}
        saveLabel="تحديث مساحة اللجنة"
        onSave={async () => {
          const ok = await loadWorkspace(selectedId);
          if (ok) flash('تم تحديث بيانات مساحة اللجنة بنجاح ✓');
          return ok;
        }}
      />

      {/* Committee Switcher Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {availableCommittees.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(Number(c.id))}
              className={`px-3 py-1.5 rounded-lg font-semibold border whitespace-nowrap transition-colors ${
                Number(selectedId) === Number(c.id)
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-blue-500'
              }`}
            >
              {c.name_ar}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void downloadCommitteeExcel()}
          className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" /> تصدير تقرير اللجنة Excel
        </button>
      </div>

      {loading && !workspace ? (
        <div className="py-12 text-center text-xs text-slate-500">جارٍ تحميل بيانات اللجنة...</div>
      ) : workspace ? (
        <>
          {/* Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold text-slate-500">إجمالي الأعضاء</p>
              <p className="text-2xl font-bold text-slate-950 font-mono-num tabular-nums mt-1">{workspace.stats.total}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold text-emerald-700">النشطون</p>
              <p className="text-2xl font-bold text-emerald-700 font-mono-num tabular-nums mt-1">{workspace.stats.active}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold text-blue-700">قيادات اللجنة</p>
              <p className="text-2xl font-bold text-blue-700 font-mono-num tabular-nums mt-1">{workspace.stats.leaders}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold text-indigo-700">المدربون المعتمدون</p>
              <p className="text-2xl font-bold text-indigo-700 font-mono-num tabular-nums mt-1">{workspace.stats.trainers}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold text-amber-800">طلبات معلقة باللجنة</p>
              <p className="text-2xl font-bold text-amber-700 font-mono-num tabular-nums mt-1">{workspace.stats.pendingApps}</p>
            </div>
          </div>

          {/* Committee Leadership + Members */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h4 className="font-bold text-slate-950 font-display flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <Crown className="w-4 h-4 text-blue-700" />
                <span>القيادة التنظيمية للجنة</span>
              </h4>
              <div className="space-y-3">
                <div>
                  <p className="text-slate-500 mb-1">رئيس اللجنة</p>
                  {workspace.head ? (
                    <div className="p-2.5 border border-slate-200 rounded-lg bg-slate-50 flex items-center gap-2.5">
                      <SafeImage src={workspace.head.avatar_url} alt={workspace.head.full_name} fallbackTitle={workspace.head.full_name} className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-950 truncate">{workspace.head.full_name}</p>
                        <p className="text-[11px] font-mono-num text-blue-700">{workspace.head.member_number}</p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-amber-700 font-semibold">لم يُعيَّن رئيس لجنة بعد</p>
                  )}
                </div>

                <div>
                  <p className="text-slate-500 mb-1">نواب رئيس اللجنة ({workspace.vps.length})</p>
                  {workspace.vps.length === 0 ? (
                    <p className="text-slate-400">لا يوجد</p>
                  ) : (
                    <div className="space-y-1.5">
                      {workspace.vps.map((v: any) => (
                        <div key={v.id} className="px-2.5 py-2 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{v.full_name}</span>
                          <span className="font-mono-num text-slate-500">{v.member_number}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-slate-500 mb-1">مساعدو رئيس اللجنة ({workspace.assistants.length})</p>
                  {workspace.assistants.length === 0 ? (
                    <p className="text-slate-400">لا يوجد</p>
                  ) : (
                    <div className="space-y-1.5">
                      {workspace.assistants.map((a: any) => (
                        <div key={a.id} className="px-2.5 py-2 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{a.full_name}</span>
                          <span className="font-mono-num text-slate-500">{a.member_number}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Committee Announcements Panel */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h4 className="font-bold text-slate-950 font-display flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <Megaphone className="w-4 h-4 text-blue-700" />
                <span>التوجيهات والإعلانات الداخلية للجنة</span>
              </h4>
              <form onSubmit={postAnnouncement} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pb-3 border-b border-slate-100">
                <input
                  required
                  value={annForm.title_ar}
                  onChange={(e) => setAnnForm((f) => ({ ...f, title_ar: e.target.value }))}
                  placeholder="عنوان التوجيه أو الإعلان..."
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  value={annForm.body_ar}
                  onChange={(e) => setAnnForm((f) => ({ ...f, body_ar: e.target.value }))}
                  placeholder="نص التوجيه لأعضاء اللجنة..."
                  className="px-3 py-2 border border-slate-300 rounded-lg sm:col-span-2"
                />
                <label className="inline-flex items-center gap-1.5 text-slate-700 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annForm.is_pinned}
                    onChange={(e) => setAnnForm((f) => ({ ...f, is_pinned: e.target.checked }))}
                  />
                  <span>تثبيت في الأعلى</span>
                </label>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={postingAnn}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> نشر لأعضاء اللجنة
                  </button>
                </div>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {workspace.announcements.length === 0 ? (
                  <p className="text-slate-400 text-center py-6">لا توجد توجيهات منشورة لهذه اللجنة بعد</p>
                ) : (
                  workspace.announcements.map((ann: any) => (
                    <div key={ann.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-950">
                          {ann.is_pinned ? '★ ' : ''}
                          {ann.title_ar}
                        </p>
                        <p className="text-slate-700">{ann.body_ar}</p>
                        <p className="text-[11px] text-slate-400 font-mono-num">{ann.author_name} · {String(ann.created_at || '').slice(0, 16)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/committees/${selectedId}/announcements/${ann.id}`, { method: 'DELETE' });
                          void loadWorkspace(selectedId);
                        }}
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                        title="حذف التوجيه"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Committee Roster Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-bold text-slate-950 font-display flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-700" />
                <span>أعضاء {workspace.committee.name_ar}</span>
              </h4>
              {workspace.trainers.length > 0 && (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                  <Award className="w-3.5 h-3.5" /> {workspace.trainers.length} مدرب معتمد
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 text-start">رقم العضوية</th>
                    <th className="py-2.5 px-3 text-start">الاسم</th>
                    <th className="py-2.5 px-3 text-start">المنصب باللجنة</th>
                    <th className="py-2.5 px-3 text-start">التخصص التدريبي / الشهادة</th>
                    <th className="py-2.5 px-3 text-start">الهاتف / البريد</th>
                    <th className="py-2.5 px-3 text-start">الكارنيه</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...(workspace.head ? [workspace.head] : []), ...workspace.vps, ...workspace.assistants, ...workspace.regularMembers].length === 0 ? (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-400">لا يوجد أعضاء مسجلون في هذه اللجنة بعد</td></tr>
                  ) : (
                    [...(workspace.head ? [workspace.head] : []), ...workspace.vps, ...workspace.assistants, ...workspace.regularMembers].map((m: any) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono-num tabular-nums font-bold text-blue-700">{m.member_number}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{m.full_name}</td>
                        <td className="py-2.5 px-3 text-slate-700">{m.position_title}</td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {m.is_certified_trainer || m.trainer_request_status === 'approved' ? (
                            <span>{m.training_specialization || 'مدرب'} {m.cert_issuer ? `(${m.cert_issuer})` : ''}</span>
                          ) : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-500">
                          {m.phone || '—'} · {m.email || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-700">{m.card_number || 'غير مُصدر'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Committee Recent Applications */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-bold text-slate-950 font-display flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-700" />
                <span>أحدث طلبات الانضمام الموجهة لهذه اللجنة</span>
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 text-start">رقم الطلب</th>
                    <th className="py-2.5 px-3 text-start">الاسم</th>
                    <th className="py-2.5 px-3 text-start">المحافظة</th>
                    <th className="py-2.5 px-3 text-start">الهاتف / البريد</th>
                    <th className="py-2.5 px-3 text-start">اعتماد المدرب</th>
                    <th className="py-2.5 px-3 text-start">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workspace.recentApplications.length === 0 ? (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-400">لا توجد طلبات مسجلة لهذه اللجنة</td></tr>
                  ) : (
                    workspace.recentApplications.map((a: any) => (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono-num text-blue-700 font-semibold">{a.application_number}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{a.full_name}</td>
                        <td className="py-2.5 px-3 text-slate-600">{a.governorate || '—'}</td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-500">{a.phone} · {a.email}</td>
                        <td className="py-2.5 px-3 text-slate-700">{a.is_certified_trainer ? a.cert_issuer || 'مدرب معتمد' : '—'}</td>
                        <td className="py-2.5 px-3 font-semibold">{a.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
