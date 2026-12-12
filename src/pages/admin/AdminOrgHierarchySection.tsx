import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Crown,
  History,
  Megaphone,
  Pin,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  Users
} from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { SafeImage } from '../../components/SafeImage';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import { useApp } from '../../context/AppContext';

export const AdminOrgHierarchyTab: React.FC = () => {
  const { user } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [err, setErr] = useState('');

  const [assignForm, setAssignForm] = useState({
    member_id: '',
    role_key: 'committee_member',
    committee_id: '',
    position_title: '',
    notes: '',
    grant_admin_role: ''
  });
  const [savingAssign, setSavingAssign] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/org/hierarchy');
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAssign(true);
    setErr('');
    setNotice('');
    try {
      const res = await apiFetch('/api/admin/org/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          member_id: Number(assignForm.member_id),
          role_key: assignForm.role_key,
          committee_id: assignForm.committee_id ? Number(assignForm.committee_id) : null,
          position_title: assignForm.position_title,
          notes: assignForm.notes,
          grant_admin_role: assignForm.grant_admin_role
        })
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'تعذر حفظ التعيين التنظيمي');
      } else {
        setNotice(d.message || 'تم تحديث التعيين التنظيمي بنجاح ✓');
        setAssignForm({
          member_id: '',
          role_key: 'committee_member',
          committee_id: '',
          position_title: '',
          notes: '',
          grant_admin_role: ''
        });
        await load();
      }
    } finally {
      setSavingAssign(false);
    }
  };

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-slate-500">جارٍ تحميل الهيكل الإداري والتنظيمي...</div>;
  }

  const exec = data?.initiativeLeadership || { president: [], vice_presidents: [], assistants: [] };
  const committees: any[] = data?.committees || [];
  const activeMembers: any[] = data?.activeMembers || [];
  const history: any[] = data?.history || [];
  const isCommitteeScoped =
    assignForm.role_key === 'committee_head' ||
    assignForm.role_key === 'committee_vp' ||
    assignForm.role_key === 'committee_assistant' ||
    assignForm.role_key === 'committee_member';

  return (
    <div className="space-y-6 text-xs">
      <AdminSectionSaveBar
        sectionName="الهيكل التنظيمي والتعيينات القيادية"
        notice={notice}
        saveLabel="تحديث الهيكل المباشر"
        onSave={async () => {
          await load();
          setNotice('تم تحديث بيانات الهيكل الإداري بنجاح ✓');
          setTimeout(() => setNotice(''), 3000);
        }}
      />

      {err && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl font-semibold">{err}</div>}

      {/* Executive Tiers Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: 'رئيس المبادرة', list: exec.president || [], icon: Crown, tone: 'text-amber-700 bg-amber-50' },
          { title: 'نواب رئيس المبادرة', list: exec.vice_presidents || [], icon: Shield, tone: 'text-blue-700 bg-blue-50' },
          { title: 'مساعدو رئيس المبادرة', list: exec.assistants || [], icon: UserCheck, tone: 'text-cyan-700 bg-cyan-50' }
        ].map((tier, idx) => {
          const Icon = tier.icon;
          return (
            <div key={idx} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <span className={`w-7 h-7 rounded-lg inline-flex items-center justify-center ${tier.tone}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  {tier.title}
                </span>
                <span className="font-mono-num text-slate-500 font-bold">{tier.list.length}</span>
              </div>
              {tier.list.length === 0 ? (
                <p className="text-slate-400">لا يوجد معينون في هذه الفئة بعد.</p>
              ) : (
                <div className="space-y-2">
                  {tier.list.map((m: any) => (
                    <div key={m.id} className="flex items-center gap-2.5">
                      <SafeImage src={m.avatar_url} alt={m.full_name} fallbackTitle={m.full_name} className="w-8 h-8 rounded-full object-cover border border-slate-200" />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{m.full_name}</p>
                        <p className="text-[11px] text-slate-500 truncate">{m.position_title}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Assign / Promote / Transfer Form */}
      <form onSubmit={handleAssign} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-bold text-slate-950 font-display">تعيين / ترقية / نقل عضو في الهيكل التنظيمي</h3>
          <span className="text-slate-500 font-mono-num">إجمالي الأعضاء النشطين: {data?.totalActiveMembers ?? 0}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">اختر العضو المعتمد *</label>
            <select
              required
              value={assignForm.member_id}
              onChange={(e) => setAssignForm({ ...assignForm, member_id: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
            >
              <option value="">-- اختر العضو --</option>
              {activeMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.member_number} — {m.full_name} ({m.committee_name || 'إدارة عليا'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">المستوى والدور التنظيمي *</label>
            <select
              value={assignForm.role_key}
              onChange={(e) => setAssignForm({ ...assignForm, role_key: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
            >
              <option value="president">رئيس المبادرة</option>
              <option value="vice_president">نائب رئيس المبادرة</option>
              <option value="assistant_president">مساعد رئيس المبادرة</option>
              <option value="committee_head">رئيس لجنة</option>
              <option value="committee_vp">نائب رئيس لجنة</option>
              <option value="committee_assistant">مساعد رئيس لجنة</option>
              <option value="committee_member">عضو لجنة</option>
            </select>
          </div>

          {isCommitteeScoped && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">اللجنة التابع لها *</label>
              <select
                required={isCommitteeScoped}
                value={assignForm.committee_id}
                onChange={(e) => setAssignForm({ ...assignForm, committee_id: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
              >
                <option value="">-- اختر اللجنة --</option>
                {committees.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_ar}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">المسمى الوظيفي الظاهر (اختياري)</label>
            <input
              placeholder="مثال: رئيس لجنة التدريب"
              value={assignForm.position_title}
              onChange={(e) => setAssignForm({ ...assignForm, position_title: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </div>

          {user?.adminRole === 'super_admin' && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ترقية صلاحيات الإدارة (Super Admin فقط)</label>
              <select
                value={assignForm.grant_admin_role}
                onChange={(e) => setAssignForm({ ...assignForm, grant_admin_role: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
              >
                <option value="">بدون تعديل صلاحيات لوحة التحكم</option>
                <option value="vice_president">نائب رئيس المبادرة (صلاحيات عليا)</option>
                <option value="assistant_president">مساعد رئيس المبادرة</option>
                <option value="committee_head">رئيس لجنة (نطاق لجنته)</option>
                <option value="committee_vp">نائب رئيس لجنة (نطاق لجنته)</option>
                <option value="membership_manager">مدير العضوية والموارد البشرية</option>
              </select>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">ملاحظات القرار الإداري</label>
            <input
              placeholder="سبب التعيين أو الترقية..."
              value={assignForm.notes}
              onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingAssign}
            className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{savingAssign ? 'جارٍ التنفيذ...' : 'اعتماد وتوثيق التعيين'}</span>
          </button>
        </div>
      </form>

      {/* Committees Structure Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {committees.map((c) => (
          <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-950 text-sm flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-700" />
                <span>{c.name_ar}</span>
              </h4>
              <span className="font-mono-num text-slate-500">{c.membersCount ?? 0} عضو</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
              <div>
                <p className="text-slate-400">رئيس اللجنة</p>
                <p className="font-bold text-slate-900 truncate">{c.head?.full_name || c.head_name || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">النواب</p>
                <p className="font-semibold text-slate-800 truncate">
                  {c.vps?.length ? c.vps.map((v: any) => v.full_name).join('، ') : c.deputy_head_name || '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">المساعدون</p>
                <p className="font-semibold text-slate-800 truncate">
                  {c.assistants?.length ? c.assistants.map((a: any) => a.full_name).join('، ') : c.coordinator_name || '—'}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Role Assignments Audit History */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2 font-bold text-slate-900">
          <History className="w-4 h-4 text-blue-700" />
          <span>سجل التعيينات والترقيات التنظيمية ({history.length})</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-start">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2 px-3 text-start">العضو</th>
                <th className="py-2 px-3 text-start">المسمى / الدور</th>
                <th className="py-2 px-3 text-start">اللجنة</th>
                <th className="py-2 px-3 text-start">الحالة</th>
                <th className="py-2 px-3 text-start">بواسطة</th>
                <th className="py-2 px-3 text-start">التاريخ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    لا توجد قرارات تعيين مسجلة حتى الآن.
                  </td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 px-3 font-semibold text-slate-900">
                      {h.member_name} <span className="font-mono-num text-slate-400">({h.member_number})</span>
                    </td>
                    <td className="py-2 px-3 text-blue-700 font-semibold">{h.position_title}</td>
                    <td className="py-2 px-3">{h.committee_name || 'الإدارة العليا'}</td>
                    <td className="py-2 px-3">{h.is_current ? 'حالي' : 'سابق'}</td>
                    <td className="py-2 px-3 font-mono-num text-slate-500">{h.assigned_by}</td>
                    <td className="py-2 px-3 font-mono-num text-slate-500">{h.started_at}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const AdminCommitteesWorkspaceTab: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [selectedCommitteeId, setSelectedCommitteeId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [annForm, setAnnForm] = useState({ title_ar: '', body_ar: '', is_pinned: false });
  const [posting, setPosting] = useState(false);

  const load = async (cid?: string) => {
    setLoading(true);
    try {
      const q = cid ? `?committee_id=${encodeURIComponent(cid)}` : '';
      const res = await apiFetch(`/api/admin/committee-workspace${q}`);
      if (res.ok) {
        const d = await res.json();
        setData(d);
        if (d.committee?.id && !cid) {
          setSelectedCommitteeId(String(d.committee.id));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.committee?.id) return;
    setPosting(true);
    try {
      const res = await apiFetch('/api/admin/committee-workspace/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...annForm, committee_id: data.committee.id })
      });
      if (res.ok) {
        setAnnForm({ title_ar: '', body_ar: '', is_pinned: false });
        setNotice('تم نشر التعميم الداخلي للجنة بنجاح ✓');
        await load(String(data.committee.id));
      }
    } finally {
      setPosting(false);
    }
  };

  const updateMemberRole = async (memberId: number, committee_role: string) => {
    const res = await apiFetch(`/api/admin/committee-workspace/members/${memberId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ committee_role })
    });
    if (res.ok) {
      setNotice('تم تحديث دور العضو داخل اللجنة ✓');
      await load(String(data?.committee?.id || ''));
    }
  };

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-slate-500">جارٍ تحميل مساحة عمل اللجنة...</div>;
  }

  const committeesList: any[] = data?.committeesList || [];
  const committee = data?.committee;
  const stats = data?.stats || {};

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <Building2 className="w-5 h-5 text-blue-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-950 font-display">{committee?.name_ar || 'مساحة عمل اللجنة'}</h3>
            <p className="text-slate-500">{data?.isScoped ? 'وصول مقيد لنطاق لجنتك التخصصية' : 'إدارة جميع اللجان وفرق العمل'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!data?.isScoped && committeesList.length > 0 && (
            <select
              value={selectedCommitteeId}
              onChange={(e) => {
                setSelectedCommitteeId(e.target.value);
                load(e.target.value);
              }}
              className="px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold"
            >
              {committeesList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_ar}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => load(selectedCommitteeId)}
            className="px-3 py-2 border border-slate-300 rounded-xl hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> تحديث
          </button>
        </div>
      </div>

      {notice && <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl font-semibold">{notice}</div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'الأعضاء المعتمدون', val: stats.membersCount ?? 0 },
          { label: 'طلبات اللجنة المعلقة', val: stats.pendingAppsCount ?? 0 },
          { label: 'فعاليات اللجنة', val: stats.eventsCount ?? 0 },
          { label: 'التعميمات الداخلية', val: stats.announcementsCount ?? 0 }
        ].map((k, i) => (
          <div key={i} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-slate-500">{k.label}</p>
            <p className="text-2xl font-extrabold font-mono-num text-slate-950 mt-1">{k.val}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Members Table */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-700" />
            <span>أعضاء اللجنة ({data?.members?.length || 0})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3 text-start">الاسم</th>
                  <th className="py-2 px-3 text-start">المحافظة</th>
                  <th className="py-2 px-3 text-start">الدور باللجنة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.members || []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-slate-400">
                      لا يوجد أعضاء معينون لهذه اللجنة حتى الآن.
                    </td>
                  </tr>
                ) : (
                  data.members.map((m: any) => (
                    <tr key={m.id}>
                      <td className="py-2 px-3">
                        <p className="font-bold text-slate-900">{m.full_name}</p>
                        <p className="text-[11px] font-mono-num text-slate-500">{m.member_number} · {m.phone}</p>
                      </td>
                      <td className="py-2 px-3">{m.governorate || '—'}</td>
                      <td className="py-2 px-3">
                        <select
                          value={m.committee_role || 'committee_member'}
                          onChange={(e) => updateMemberRole(m.id, e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="committee_head">رئيس اللجنة</option>
                          <option value="committee_vp">نائب رئيس اللجنة</option>
                          <option value="committee_assistant">مساعد رئيس اللجنة</option>
                          <option value="committee_member">عضو لجنة</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Announcements Board */}
        <div className="lg:col-span-5 space-y-4">
          <form onSubmit={createAnnouncement} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h4 className="font-bold text-slate-950 flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-blue-700" />
              <span>نشر تعميم أو تكليف داخلي</span>
            </h4>
            <input
              required
              placeholder="عنوان التعميم أو المهمة"
              value={annForm.title_ar}
              onChange={(e) => setAnnForm({ ...annForm, title_ar: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
            <textarea
              required
              rows={3}
              placeholder="تفاصيل التعميم وتكليفات الأعضاء..."
              value={annForm.body_ar}
              onChange={(e) => setAnnForm({ ...annForm, body_ar: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={annForm.is_pinned}
                  onChange={(e) => setAnnForm({ ...annForm, is_pinned: e.target.checked })}
                />
                <span>تثبيت في الأعلى</span>
              </label>
              <button
                type="submit"
                disabled={posting}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> نشر
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            {(data?.announcements || []).map((a: any) => (
              <div key={a.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-slate-950 flex items-center gap-1">
                    {a.is_pinned === 1 && <Pin className="w-3.5 h-3.5 text-amber-600" />}
                    <span>{a.title_ar}</span>
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/committee-workspace/announcements/${a.id}`, { method: 'DELETE' });
                      load(selectedCommitteeId);
                    }}
                    className="text-rose-600 hover:text-rose-800"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-slate-600 whitespace-pre-line">{a.body_ar}</p>
                <p className="text-[11px] text-slate-400 font-mono-num">
                  {a.author_name} · {String(a.created_at || '').slice(0, 16)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
