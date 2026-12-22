import React, { useEffect, useState } from 'react';
import { Award, Edit3, MapPin, Plus, Save, Trash2, Upload, Users, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { adminRequest, uploadAdminFile } from './adminHelpers';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';

const LEADERSHIP_TIER_LABELS: Record<string, string> = {
  president: 'رئيس المبادرة',
  vice_president: 'نائب رئيس المبادرة',
  board: 'عضو مجلس إدارة',
  governorate_coordinator: 'منسق عام محافظة',
  deputy_governorate_coordinator: 'نائب منسق عام محافظة',
  committee_coordinator: 'منسق عام لجنة',
  committee_head: 'رئيس لجنة',
  deputy_committee_head: 'نائب رئيس لجنة',
  committee_member: 'عضو لجنة'
};

export const AdminLeadershipTab: React.FC = () => {
  const { committees, refreshBootstrap } = useApp();
  const [items, setItems] = useState<any[]>([]);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState({ name_ar: '', name_en: '', role_ar: '', role_en: '', tier: 'board', committee_id: '', governorate: '', avatar_url: '', bio_ar: '', joined_at: '', sort_order: 0, is_active: true });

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
    try {
      const d = await adminRequest('/api/admin/leadership');
      setItems(Array.isArray(d) ? d : []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل القيادات');
    }
  };
  useEffect(() => { load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `/api/admin/leadership/${editing.id}` : '/api/admin/leadership';
      await adminRequest(url, { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      setModal(false);
      await load();
      await refreshBootstrap();
      flash(editing ? 'تم حفظ تعديلات القيادي بنجاح ✓' : 'تمت إضافة وحفظ القيادي بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ بيانات القيادي');
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="قيادات المبادرة"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          await load();
          await refreshBootstrap();
          flash('تم حفظ ومزامنة قائمة القيادات بنجاح ✓');
        }}
      />

      <div className="flex justify-between items-center bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-bold text-slate-900">إدارة قيادات المبادرة ({items.length})</h3>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({ name_ar: '', name_en: '', role_ar: '', role_en: '', tier: 'board', committee_id: '', governorate: '', avatar_url: '', bio_ar: '', joined_at: '', sort_order: items.length + 1, is_active: true });
            setModal(true);
          }}
          className="px-3.5 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> إضافة قيادي
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((l) => (
          <div key={l.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <img src={l.avatar_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg'} alt={l.name_ar} className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0" />
              <div className="min-w-0">
                <p className="font-bold text-slate-900 truncate">{l.name_ar}</p>
                <p className="text-blue-700 truncate">{l.role_ar}</p>
                <p className="text-slate-400 truncate">
                  {LEADERSHIP_TIER_LABELS[l.tier] || l.tier}
                  {l.governorate ? ` · ${l.governorate}` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditing(l);
                  setForm({
                    ...l,
                    name_en: l.name_en || '',
                    role_en: l.role_en || '',
                    committee_id: String(l.committee_id || ''),
                    governorate: l.governorate || '',
                    sort_order: Number(l.sort_order ?? 0),
                    is_active: l.is_active !== 0
                  });
                  setModal(true);
                }}
                className="text-blue-700 font-semibold hover:underline"
              >
                تعديل
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await adminRequest(`/api/admin/leadership/${l.id}`, { method: 'DELETE' });
                    await load();
                    await refreshBootstrap();
                    flash('تم حذف القيادي بنجاح ✓');
                  } catch (err: any) {
                    flashError(err?.message || 'تعذر حذف القيادي');
                  }
                }}
                className="text-red-600 hover:underline"
              >
                حذف
              </button>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">{editing ? 'تعديل بيانات القيادي' : 'إضافة قيادي جديد'}</h3>
              <button type="button" onClick={() => setModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={save} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="الاسم بالعربية *" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="الاسم بالإنجليزية (اختياري)" value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="المنصب بالعربية *" value={form.role_ar} onChange={(e) => setForm({ ...form, role_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="المنصب بالإنجليزية (اختياري)" value={form.role_en} onChange={(e) => setForm({ ...form, role_en: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="president">رئيس المبادرة</option>
                  <option value="vice_president">نائب رئيس المبادرة</option>
                  <option value="board">عضو مجلس إدارة</option>
                  <option value="governorate_coordinator">منسق عام محافظة</option>
                  <option value="deputy_governorate_coordinator">نائب منسق عام محافظة</option>
                  <option value="committee_coordinator">منسق عام لجنة</option>
                  <option value="committee_head">رئيس لجنة</option>
                  <option value="deputy_committee_head">نائب رئيس لجنة</option>
                  <option value="committee_member">عضو لجنة</option>
                </select>
                <input placeholder="المحافظة (مثال: القاهرة)" value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <select value={form.committee_id} onChange={(e) => setForm({ ...form, committee_id: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="">-- بدون لجنة محددة --</option>
                  {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                </select>
              </div>
              <textarea rows={2} placeholder="نبذة مختصرة" value={form.bio_ar} onChange={(e) => setForm({ ...form, bio_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="grid grid-cols-3 gap-3 items-center">
                <input type="date" value={form.joined_at} onChange={(e) => setForm({ ...form, joined_at: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input type="number" placeholder="الترتيب" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
                <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                  <span>ظاهر بالموقع</span>
                </label>
              </div>
              <label className="flex items-center justify-center gap-1.5 border border-dashed border-slate-300 rounded-lg cursor-pointer py-2">
                <Upload className="w-3.5 h-3.5 text-blue-700" />
                <span>{form.avatar_url ? 'تم رفع الصورة ✓' : 'رفع الصورة الشخصية'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, avatar_url: await uploadAdminFile(f, 'avatars') }); }} />
              </label>
              <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Save className="w-4 h-4" /> حفظ بيانات القيادي
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminCommitteesTab: React.FC = () => {
  const { refreshBootstrap } = useApp();
  const [committees, setCommittees] = useState<any[]>([]);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState({ name_ar: '', name_en: '', slug: '', description_ar: '', head_name: '', deputy_head_name: '', coordinator_name: '', tasksText: '', logo_url: '', sort_order: 10, is_active: true });
  const [memberAdd, setMemberAdd] = useState<{ id?: number; committeeId: number; person_name: string; role_title: string; is_head: boolean } | null>(null);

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
    try {
      const d = await adminRequest('/api/admin/committees');
      setCommittees(Array.isArray(d) ? d : []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل اللجان');
    }
  };
  useEffect(() => { load(); }, []);

  const saveCommittee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        tasks_ar: form.tasksText.split('\n').map((s) => s.trim()).filter(Boolean)
      };
      const url = editing ? `/api/admin/committees/${editing.id}` : '/api/admin/committees';
      await adminRequest(url, { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      setModal(false);
      await load();
      await refreshBootstrap();
      flash(editing ? 'تم حفظ تعديلات اللجنة بنجاح ✓' : 'تمت إضافة وحفظ اللجنة بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ بيانات اللجنة');
    }
  };

  const saveCommitteeMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberAdd) return;
    try {
      if (memberAdd.id) {
        await adminRequest(`/api/admin/committee-members/${memberAdd.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            committee_id: memberAdd.committeeId,
            person_name: memberAdd.person_name,
            role_title: memberAdd.role_title,
            is_head: memberAdd.is_head
          })
        });
        flash('تم حفظ تعديل بيانات عضو اللجنة بنجاح ✓');
      } else {
        await adminRequest(`/api/admin/committees/${memberAdd.committeeId}/members`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(memberAdd)
        });
        flash('تمت إضافة وحفظ عضو اللجنة بنجاح ✓');
      }
      setMemberAdd(null);
      await load();
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ عضو اللجنة');
    }
  };

  const moveMember = async (cmId: number, newCommitteeId: number) => {
    try {
      await adminRequest(`/api/admin/committee-members/${cmId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ committee_id: newCommitteeId })
      });
      await load();
      flash('تم نقل العضو وحفظ التعديل بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر نقل العضو');
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="اللجان التخصصية"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          await load();
          await refreshBootstrap();
          flash('تم حفظ ومزامنة اللجان والأعضاء بنجاح ✓');
        }}
      />

      <div className="flex justify-between items-center bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-bold text-slate-900">إدارة اللجان المتخصصة ({committees.length})</h3>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({ name_ar: '', name_en: '', slug: '', description_ar: '', head_name: '', deputy_head_name: '', coordinator_name: '', tasksText: '', logo_url: '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg', sort_order: committees.length + 1, is_active: true });
            setModal(true);
          }}
          className="px-3.5 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> إضافة لجنة جديدة
        </button>
      </div>

      <div className="space-y-4">
        {committees.map((c) => (
          <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-slate-950 font-display">{c.name_ar}</h4>
                <p className="text-xs text-slate-500">
                  رئيس اللجنة: {c.head_name || '-'}
                  {c.deputy_head_name ? ` · نائب الرئيس: ${c.deputy_head_name}` : ''}
                  {c.coordinator_name ? ` · منسق اللجنة: ${c.coordinator_name}` : ''}
                  {` · عدد الأعضاء: ${c.members?.length || 0}`}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setMemberAdd({ committeeId: c.id, person_name: '', role_title: 'عضو لجنة', is_head: false })}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg font-semibold"
                >
                  + عضو للجنة
                </button>
                <button
                  type="button"
                  onClick={() => {
                    let tasks: string[] = [];
                    try { tasks = JSON.parse(c.tasks_ar || '[]'); } catch { tasks = []; }
                    setEditing(c);
                    setForm({
                      name_ar: c.name_ar,
                      name_en: c.name_en,
                      slug: c.slug,
                      description_ar: c.description_ar,
                      head_name: c.head_name || '',
                      deputy_head_name: c.deputy_head_name || '',
                      coordinator_name: c.coordinator_name || '',
                      tasksText: tasks.join('\n'),
                      logo_url: c.logo_url,
                      sort_order: Number(c.sort_order ?? 10),
                      is_active: c.is_active !== 0
                    });
                    setModal(true);
                  }}
                  className="px-3 py-1.5 bg-blue-700 text-white rounded-lg font-semibold"
                >
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await adminRequest(`/api/admin/committees/${c.id}`, { method: 'DELETE' });
                      await load();
                      await refreshBootstrap();
                      flash('تم حذف اللجنة بنجاح ✓');
                    } catch (err: any) {
                      flashError(err?.message || 'تعذر حذف اللجنة');
                    }
                  }}
                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {c.members?.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                {c.members.map((m: any) => (
                  <div key={m.id} className="p-2.5 bg-slate-50 rounded-lg flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{m.person_name}</p>
                      <p className="text-[11px] text-slate-500">{m.role_title}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <select
                        value={c.id}
                        onChange={(e) => moveMember(m.id, Number(e.target.value))}
                        className="px-1.5 py-1 border border-slate-200 rounded text-[11px] bg-white max-w-[100px]"
                        title="نقل إلى لجنة أخرى"
                      >
                        {committees.map((other) => <option key={other.id} value={other.id}>{other.name_ar}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setMemberAdd({
                            id: m.id,
                            committeeId: c.id,
                            person_name: m.person_name || '',
                            role_title: m.role_title || 'عضو لجنة',
                            is_head: Boolean(m.is_head)
                          })
                        }
                        className="text-blue-700 p-1 hover:bg-blue-50 rounded"
                        title="تعديل عضو اللجنة"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await adminRequest(`/api/admin/committee-members/${m.id}`, { method: 'DELETE' });
                            await load();
                            flash('تم حذف عضو اللجنة بنجاح ✓');
                          } catch (err: any) {
                            flashError(err?.message || 'تعذر حذف عضو اللجنة');
                          }
                        }}
                        className="text-red-600 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">{editing ? 'تعديل اللجنة' : 'إضافة لجنة جديدة'}</h3>
              <button type="button" onClick={() => setModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveCommittee} className="space-y-3 text-xs">
              <input required placeholder="اسم اللجنة بالعربية" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="الاسم بالإنجليزية" value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="اسم رئيس اللجنة" value={form.head_name} onChange={(e) => setForm({ ...form, head_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="نائب رئيس اللجنة" value={form.deputy_head_name} onChange={(e) => setForm({ ...form, deputy_head_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="منسق عام اللجنة" value={form.coordinator_name} onChange={(e) => setForm({ ...form, coordinator_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input type="number" placeholder="ترتيب الظهور" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                  <span>اللجنة مفعلة</span>
                </label>
              </div>
              <textarea rows={2} placeholder="تعريف اللجنة" value={form.description_ar} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <textarea rows={4} placeholder="مهام اللجنة (مهمة في كل سطر)" value={form.tasksText} onChange={(e) => setForm({ ...form, tasksText: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <label className="flex items-center justify-center gap-2 border border-dashed border-slate-300 rounded-lg py-2 cursor-pointer">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>{form.logo_url ? 'تغيير شعار اللجنة' : 'رفع شعار اللجنة'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, logo_url: await uploadAdminFile(f, 'logos') }); }} />
              </label>
              <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Save className="w-4 h-4" /> حفظ بيانات اللجنة
              </button>
            </form>
          </div>
        </div>
      )}

      {memberAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">{memberAdd.id ? 'تعديل عضو اللجنة' : 'إضافة عضو للجنة'}</h3>
              <button type="button" onClick={() => setMemberAdd(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveCommitteeMember} className="space-y-3 text-xs">
              <input required placeholder="الاسم" value={memberAdd.person_name} onChange={(e) => setMemberAdd({ ...memberAdd, person_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input placeholder="المسمى داخل اللجنة" value={memberAdd.role_title} onChange={(e) => setMemberAdd({ ...memberAdd, role_title: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <select value={memberAdd.committeeId} onChange={(e) => setMemberAdd({ ...memberAdd, committeeId: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                {committees.map((other) => <option key={other.id} value={other.id}>{other.name_ar}</option>)}
              </select>
              <label className="flex items-center gap-2"><input type="checkbox" checked={memberAdd.is_head} onChange={(e) => setMemberAdd({ ...memberAdd, is_head: e.target.checked })} /><span>تعيين كرئيس للجنة</span></label>
              <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Save className="w-4 h-4" /> {memberAdd.id ? 'حفظ التعديلات' : 'حفظ وإضافة'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

interface MediaGalleryEntry {
  url: string;
  alt?: string;
  caption?: string;
}

function parseGalleryEntries(raw: unknown): MediaGalleryEntry[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) =>
        typeof item === 'string'
          ? { url: item, alt: '', caption: '' }
          : { url: String(item?.url || ''), alt: String(item?.alt || ''), caption: String(item?.caption || '') }
      )
      .filter((x) => x.url);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return parseGalleryEntries(parsed);
    } catch {
      return [];
    }
  }
  return [];
}

const EntityMediaEditor: React.FC<{
  coverImage: string;
  coverAlt: string;
  shareImageUrl: string;
  logoUrl: string;
  gallery: MediaGalleryEntry[];
  brandLogos: { id: number; title_ar: string; logo_url: string }[];
  onChange: (patch: {
    cover_image?: string;
    cover_alt?: string;
    share_image_url?: string;
    logo_url?: string;
    gallery?: MediaGalleryEntry[];
  }) => void;
}> = ({ coverImage, coverAlt, shareImageUrl, logoUrl, gallery, brandLogos, onChange }) => {
  return (
    <div className="space-y-4 p-4 bg-slate-50 border border-slate-200 rounded-xl">
      <p className="font-bold text-slate-900">إدارة الصور والشعار الخاص بالمحتوى</p>

      {/* Main Cover */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center bg-white border border-slate-200 rounded-xl p-3">
        <div className="sm:col-span-4 aspect-[16/10] bg-slate-100 rounded-lg overflow-hidden border border-slate-200 flex items-center justify-center">
          {coverImage ? (
            <img src={coverImage} alt={coverAlt || 'الصورة الرئيسية'} className="w-full h-full object-cover" />
          ) : (
            <span className="text-[11px] text-slate-400">لا توجد صورة رئيسية</span>
          )}
        </div>
        <div className="sm:col-span-8 space-y-2">
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-700 text-white rounded-lg cursor-pointer font-semibold">
              <Upload className="w-3.5 h-3.5" />
              <span>{coverImage ? 'استبدال الصورة الرئيسية' : 'رفع الصورة الرئيسية'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) onChange({ cover_image: await uploadAdminFile(f, 'images') });
                }}
              />
            </label>
            {coverImage && (
              <button
                type="button"
                onClick={() => onChange({ cover_image: '' })}
                className="px-3 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg font-semibold"
              >
                حذف الصورة
              </button>
            )}
          </div>
          <input
            placeholder="النص البديل للصورة الرئيسية (Alt Text) لمحركات البحث..."
            value={coverAlt}
            onChange={(e) => onChange({ cover_alt: e.target.value })}
            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
          />
        </div>
      </div>

      {/* Custom Share Image & Per-Article/Initiative Logo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
          <p className="font-semibold text-slate-800">شعار مخصص للخبر / المبادرة (اختياري)</p>
          <select
            value={logoUrl}
            onChange={(e) => onChange({ logo_url: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="">-- استخدام الشعار الافتراضي للمبادرة --</option>
            {brandLogos.map((bl) => (
              <option key={bl.id} value={bl.logo_url}>
                {bl.title_ar}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 text-blue-700 font-semibold cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>أو رفع شعار مخصص</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) onChange({ logo_url: await uploadAdminFile(f, 'logos') });
              }}
            />
          </label>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
          <p className="font-semibold text-slate-800">صورة المشاركة المخصصة (OG Image) اختياري</p>
          <div className="flex items-center gap-2">
            <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 font-semibold text-slate-700">
              <Upload className="w-3.5 h-3.5 text-blue-700" />
              <span>{shareImageUrl ? 'تغيير صورة المشاركة ✓' : 'رفع صورة مشاركة مخصصة'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) onChange({ share_image_url: await uploadAdminFile(f, 'images') });
                }}
              />
            </label>
            {shareImageUrl && (
              <button type="button" onClick={() => onChange({ share_image_url: '' })} className="text-red-600 px-2 py-1">
                حذف
              </button>
            )}
          </div>
          <p className="text-[10px] text-slate-500">إذا تُرك فارغًا تُستخدم الصورة الرئيسية تلقائيًا عند المشاركة على واتساب وفيسبوك.</p>
        </div>
      </div>

      {/* Additional Multi-Images Gallery */}
      <div className="space-y-2.5 pt-2 border-t border-slate-200">
        <div className="flex items-center justify-between">
          <p className="font-semibold text-slate-800">صور إضافية داخل المقال / المبادرة ({gallery.length})</p>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg cursor-pointer font-semibold">
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة صور من الجهاز</span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={async (e) => {
                const files = Array.from(e.target.files || []);
                if (!files.length) return;
                const uploaded: MediaGalleryEntry[] = [];
                for (const file of files) {
                  const url = await uploadAdminFile(file, 'images');
                  uploaded.push({ url, alt: '', caption: '' });
                }
                onChange({ gallery: [...gallery, ...uploaded] });
              }}
            />
          </label>
        </div>

        {gallery.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {gallery.map((g, idx) => (
              <div key={`${g.url}-${idx}`} className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center gap-2.5">
                  <img src={g.url} alt={g.alt || `صورة ${idx + 1}`} className="w-16 h-12 rounded object-cover border shrink-0" />
                  <div className="flex-1 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChange({ cover_image: g.url, cover_alt: g.alt || coverAlt })}
                      className="px-2 py-1 bg-blue-50 text-blue-700 rounded font-semibold text-[10px]"
                    >
                      تعيين كرئيسية
                    </button>
                    <label className="px-2 py-1 bg-slate-100 text-slate-700 rounded font-semibold text-[10px] cursor-pointer">
                      استبدال
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await uploadAdminFile(f, 'images');
                          const copy = [...gallery];
                          copy[idx] = { ...copy[idx], url };
                          onChange({ gallery: copy });
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onChange({ gallery: gallery.filter((_, i) => i !== idx) })}
                      className="px-2 py-1 bg-red-50 text-red-600 rounded font-semibold text-[10px]"
                    >
                      حذف
                    </button>
                  </div>
                </div>
                <input
                  placeholder="وصف / تعليق الصورة (Caption)"
                  value={g.caption || ''}
                  onChange={(e) => {
                    const copy = [...gallery];
                    copy[idx] = { ...copy[idx], caption: e.target.value };
                    onChange({ gallery: copy });
                  }}
                  className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded"
                />
                <input
                  placeholder="النص البديل (Alt Text)"
                  value={g.alt || ''}
                  onChange={(e) => {
                    const copy = [...gallery];
                    copy[idx] = { ...copy[idx], alt: e.target.value };
                    onChange({ gallery: copy });
                  }}
                  className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const AdminNewsTab: React.FC = () => {
  const { brandLogos } = useApp();
  const [items, setItems] = useState<any[]>([]);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState<any>({
    title_ar: '',
    excerpt_ar: '',
    content_ar: '',
    cover_image: '',
    cover_alt: '',
    share_image_url: '',
    logo_url: '',
    author_name: 'المكتب الإعلامي',
    department_ar: 'مبادرة جيل رقمي آمن',
    category: 'أخبار المبادرة',
    keywords: '',
    published_at: new Date().toISOString().slice(0, 10),
    status: 'published',
    send_newsletter_email: true,
    gallery: [] as MediaGalleryEntry[]
  });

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
    try {
      const d = await adminRequest('/api/admin/news');
      setItems(Array.isArray(d) ? d : []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل الأخبار');
    }
  };
  useEffect(() => {
    load();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `/api/admin/news/${editing.id}` : '/api/admin/news';
      await adminRequest(url, {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      setModal(false);
      await load();
      flash(editing ? 'تم حفظ تعديلات الخبر بنجاح ✓' : 'تم نشر وحفظ الخبر بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ الخبر');
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="الأخبار والمقالات"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          await load();
          flash('تم حفظ ومزامنة الأخبار بنجاح ✓');
        }}
      />

      <div className="flex justify-between items-center bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-bold text-slate-900">إدارة الأخبار والمقالات ({items.length})</h3>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({
              title_ar: '',
              excerpt_ar: '',
              content_ar: '',
              cover_image: '',
              cover_alt: '',
              share_image_url: '',
              logo_url: '',
              author_name: 'المكتب الإعلامي',
              department_ar: 'مبادرة جيل رقمي آمن',
              category: 'أخبار المبادرة',
              keywords: '',
              published_at: new Date().toISOString().slice(0, 10),
              status: 'published',
              send_newsletter_email: true,
              gallery: []
            });
            setModal(true);
          }}
          className="px-3.5 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> إضافة خبر
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">الصورة</th>
              <th className="py-2.5 px-3 text-start">العنوان</th>
              <th className="py-2.5 px-3 text-start">الجهة / القسم</th>
              <th className="py-2.5 px-3 text-start">الحالة</th>
              <th className="py-2.5 px-3 text-start">التاريخ</th>
              <th className="py-2.5 px-3 text-start">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((n) => (
              <tr key={n.id}>
                <td className="py-2 px-3">
                  {n.cover_image ? (
                    <img src={n.cover_image} alt={n.cover_alt || n.title_ar} className="w-12 h-9 object-cover rounded border" />
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 font-semibold text-slate-900">{n.title_ar}</td>
                <td className="py-2.5 px-3 text-slate-600">{n.department_ar || n.category}</td>
                <td className="py-2.5 px-3">{n.status === 'published' ? 'منشور' : n.status === 'draft' ? 'مسودة' : 'مخفي'}</td>
                <td className="py-2.5 px-3 font-mono-num">{(n.published_at || '').slice(0, 10)}</td>
                <td className="py-2.5 px-3 flex items-center gap-2">
                  <a href={`/news/${n.slug}`} target="_blank" rel="noopener noreferrer" className="text-slate-600 hover:underline">
                    معاينة
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(n);
                      setForm({
                        ...n,
                        published_at: (n.published_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
                        cover_alt: n.cover_alt || '',
                        department_ar: n.department_ar || '',
                        share_image_url: n.share_image_url || '',
                        logo_url: n.logo_url || '',
                        send_newsletter_email: n.status !== 'published',
                        gallery: parseGalleryEntries(n.gallery_json)
                      });
                      setModal(true);
                    }}
                    className="text-blue-700 font-semibold hover:underline"
                  >
                    تعديل
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await adminRequest(`/api/admin/news/${n.id}`, { method: 'DELETE' });
                        await load();
                        flash('تم حذف الخبر بنجاح ✓');
                      } catch (err: any) {
                        flashError(err?.message || 'تعذر حذف الخبر');
                      }
                    }}
                    className="text-red-600 hover:underline"
                  >
                    حذف
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">{editing ? 'تعديل خبر' : 'نشر خبر جديد'}</h3>
              <button type="button" onClick={() => setModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={save} className="space-y-3 text-xs">
              <input
                required
                placeholder="عنوان الخبر"
                value={form.title_ar}
                onChange={(e) => setForm({ ...form, title_ar: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                placeholder="وصف مختصر للخبر (يظهر عند مشاركة الرابط عبر واتساب وفيسبوك وتيليجرام)"
                value={form.excerpt_ar}
                onChange={(e) => setForm({ ...form, excerpt_ar: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <textarea
                required
                rows={5}
                placeholder="محتوى الخبر الكامل"
                value={form.content_ar}
                onChange={(e) => setForm({ ...form, content_ar: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <input
                  placeholder="اسم الجهة / القسم"
                  value={form.department_ar || ''}
                  onChange={(e) => setForm({ ...form, department_ar: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  placeholder="التصنيف"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  placeholder="الكاتب / المحرر"
                  value={form.author_name}
                  onChange={(e) => setForm({ ...form, author_name: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="date"
                  value={(form.published_at || '').slice(0, 10)}
                  onChange={(e) => setForm({ ...form, published_at: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="published">منشور</option>
                  <option value="draft">مسودة</option>
                  <option value="hidden">مخفي</option>
                </select>
                <input
                  placeholder="كلمات مفتاحية"
                  value={form.keywords || ''}
                  onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <EntityMediaEditor
                coverImage={form.cover_image || ''}
                coverAlt={form.cover_alt || ''}
                shareImageUrl={form.share_image_url || ''}
                logoUrl={form.logo_url || ''}
                gallery={Array.isArray(form.gallery) ? form.gallery : []}
                brandLogos={brandLogos}
                onChange={(patch) => setForm((prev: any) => ({ ...prev, ...patch }))}
              />

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200 bg-blue-50/70 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.send_newsletter_email) && form.status === 'published'}
                  disabled={form.status !== 'published'}
                  onChange={(e) => setForm({ ...form, send_newsletter_email: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="block text-slate-950">إرسال الخبر إلى المشتركين بالبريد الإلكتروني</strong>
                  <span className="text-[11px] text-slate-600">
                    {form.status === 'published'
                      ? 'سيُرسل إشعار بريدي مرة واحدة فقط عند النشر (ولن يُرسل مكررًا لنفس الخبر لاحقًا).'
                      : 'لن يتم الإرسال لأن حالة الخبر حاليًا مسودة أو مخفي.'}
                  </span>
                </span>
              </label>

              <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold">
                حفظ الخبر
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminEventsTab: React.FC = () => {
  const { brandLogos, settings } = useApp();
  const defaultMapUrl = settings.location_url || 'https://maps.app.goo.gl/7YnZ5SLon7hEydpo8';
  const [items, setItems] = useState<any[]>([]);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [regs, setRegs] = useState<{ eventId: number; title: string; list: any[] } | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState<any>({
    title_ar: '',
    title_en: '',
    event_type: 'workshop',
    description_ar: '',
    cover_image: '',
    cover_alt: '',
    share_image_url: '',
    logo_url: '',
    event_date: '',
    attendance_mode: 'onsite',
    location: '',
    location_url: '',
    registration_url: '',
    organizer: 'مبادرة جيل رقمي آمن',
    partners_text: '',
    status: 'upcoming',
    send_newsletter_email: true,
    gallery: []
  });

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
    try {
      const d = await adminRequest('/api/admin/events');
      setItems(Array.isArray(d) ? d : []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل الفعاليات');
    }
  };
  useEffect(() => {
    load();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `/api/admin/events/${editing.id}` : '/api/admin/events';
      await adminRequest(url, { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      setModal(false);
      await load();
      flash(editing ? 'تم حفظ تعديلات النشاط بنجاح ✓' : 'تمت إضافة وحفظ النشاط بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ النشاط');
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="الأنشطة والفعاليات"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          await load();
          flash('تم حفظ ومزامنة الأنشطة بنجاح ✓');
        }}
      />

      <div className="flex justify-between items-center bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-bold text-slate-900">إدارة الأنشطة والفعاليات ({items.length})</h3>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({
              title_ar: '',
              title_en: '',
              event_type: 'workshop',
              description_ar: '',
              cover_image: '',
              cover_alt: '',
              share_image_url: '',
              logo_url: '',
              event_date: '',
              attendance_mode: 'onsite',
              location: '',
              location_url: '',
              registration_url: '',
              organizer: 'مبادرة جيل رقمي آمن',
              partners_text: '',
              status: 'upcoming',
              send_newsletter_email: true,
              gallery: []
            });
            setModal(true);
          }}
          className="px-3.5 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> إضافة نشاط
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((ev) => (
          <div key={ev.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
            <div className="flex justify-between items-start gap-2">
              <div className="flex items-center gap-3 min-w-0">
                {ev.cover_image && <img src={ev.cover_image} alt={ev.cover_alt || ev.title_ar} className="w-14 h-11 rounded object-cover border shrink-0" />}
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-slate-950 truncate">{ev.title_ar}</h4>
                  <p className="text-slate-500 font-mono-num truncate">
                    {ev.event_date} · {ev.location || (ev.attendance_mode === 'online' ? 'أونلاين' : 'حضوري')}
                  </p>
                  {ev.location_url && (
                    <p className="text-[11px] text-rose-700 truncate inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" /> لوكيشن مضاف ✓
                    </p>
                  )}
                </div>
              </div>
              <span className="font-semibold text-blue-700 shrink-0">{ev.status}</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const list = await adminRequest(`/api/admin/events/${ev.id}/registrations`);
                    setRegs({ eventId: ev.id, title: ev.title_ar, list: Array.isArray(list) ? list : [] });
                  } catch (err: any) {
                    flashError(err?.message || 'تعذر تحميل المسجلين');
                  }
                }}
                className="inline-flex items-center gap-1 text-slate-700 hover:underline font-semibold"
              >
                <Users className="w-3.5 h-3.5" /> المسجلون ({ev.registrations_count || 0})
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                    onClick={() => {
                      setEditing(ev);
                      setForm({
                        ...ev,
                        title_en: ev.title_en || '',
                        attendance_mode: ev.attendance_mode || 'onsite',
                        location_url: ev.location_url || '',
                        registration_url: ev.registration_url || '',
                        organizer: ev.organizer || '',
                        partners_text: ev.partners_text || '',
                        cover_alt: ev.cover_alt || '',
                        share_image_url: ev.share_image_url || '',
                        logo_url: ev.logo_url || '',
                        send_newsletter_email: ev.status === 'cancelled',
                        gallery: parseGalleryEntries(ev.gallery_json)
                      });
                      setModal(true);
                    }}
                  className="text-blue-700 font-semibold"
                >
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await adminRequest(`/api/admin/events/${ev.id}`, { method: 'DELETE' });
                      await load();
                      flash('تم حذف النشاط بنجاح ✓');
                    } catch (err: any) {
                      flashError(err?.message || 'تعذر حذف النشاط');
                    }
                  }}
                  className="text-red-600"
                >
                  حذف
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">{editing ? 'تعديل نشاط' : 'إضافة نشاط جديد'}</h3>
              <button type="button" onClick={() => setModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={save} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="عنوان النشاط *" value={form.title_ar} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="العنوان بالإنجليزية (اختياري)" value={form.title_en || ''} onChange={(e) => setForm({ ...form, title_en: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select value={form.event_type} onChange={(e) => setForm({ ...form, event_type: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg">
                  <option value="workshop">ورشة عمل</option>
                  <option value="seminar">ندوة</option>
                  <option value="conference">مؤتمر</option>
                  <option value="campaign">حملة توعوية</option>
                  <option value="competition">مسابقة</option>
                  <option value="community">مبادرة مجتمعية</option>
                </select>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg">
                  <option value="upcoming">قادم</option>
                  <option value="ongoing">جاري</option>
                  <option value="completed">منتهي</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="التاريخ والوقت (مثال: 2026-12-12 10:00)" value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <select value={form.attendance_mode || 'onsite'} onChange={(e) => setForm({ ...form, attendance_mode: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold">
                  <option value="onsite">حضوري / أوفلاين (Offline)</option>
                  <option value="online">أونلاين (Online)</option>
                  <option value="hybrid">هجين (حضوري + أونلاين)</option>
                </select>
              </div>
              <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-xl space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-600" />
                    <span>المكان واللوكيشن والرابط {form.attendance_mode !== 'online' ? '(للفعاليات الأوفلاين / الهجينة)' : '(اختياري)'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, location_url: defaultMapUrl })}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-semibold"
                  >
                    إدراج لوكيشن المبادرة الافتراضي
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    placeholder="المكان / العنوان (مثال: مقر المبادرة / قاعة المؤتمرات)"
                    value={form.location || ''}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    dir="ltr"
                    placeholder="رابط اللوكيشن (Google Maps Link)"
                    value={form.location_url || ''}
                    onChange={(e) => setForm({ ...form, location_url: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                  />
                </div>
                <input
                  dir="ltr"
                  placeholder="رابط إضافي للفعالية / التسجيل / البث (Link) اختياري"
                  value={form.registration_url || ''}
                  onChange={(e) => setForm({ ...form, registration_url: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="الجهة المنظمة" value={form.organizer || ''} onChange={(e) => setForm({ ...form, organizer: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="الشركاء المشاركون" value={form.partners_text || ''} onChange={(e) => setForm({ ...form, partners_text: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <textarea required rows={3} placeholder="وصف النشاط" value={form.description_ar} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />

              <EntityMediaEditor
                coverImage={form.cover_image || ''}
                coverAlt={form.cover_alt || ''}
                shareImageUrl={form.share_image_url || ''}
                logoUrl={form.logo_url || ''}
                gallery={Array.isArray(form.gallery) ? form.gallery : []}
                brandLogos={brandLogos}
                onChange={(patch) => setForm((prev: any) => ({ ...prev, ...patch }))}
              />

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-blue-200 bg-blue-50/70 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.send_newsletter_email) && form.status !== 'cancelled'}
                  disabled={form.status === 'cancelled'}
                  onChange={(e) => setForm({ ...form, send_newsletter_email: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="block text-slate-950">إرسال الفعالية إلى المشتركين بالبريد الإلكتروني</strong>
                  <span className="text-[11px] text-slate-600">
                    سيتم إرسال دعوة بريدية مصورة لمرة واحدة للمشتركين دون تكرار.
                  </span>
                </span>
              </label>

              <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Save className="w-4 h-4" /> حفظ النشاط
              </button>
            </form>
          </div>
        </div>
      )}

      {regs && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">المسجلون في: {regs.title}</h3>
              <button type="button" onClick={() => setRegs(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            {regs.list.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const data = await adminRequest('/api/admin/certificates/award-from-program', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ source_type: 'event', source_id: regs.eventId })
                    });
                    flash(`تم منح ${data.count} شهادة لمشاركي الورشة/الفعالية بنجاح ✓`);
                    setRegs(null);
                  } catch (err: any) {
                    flashError(err?.message || 'تعذر منح الشهادات');
                  }
                }}
                className="w-full py-2 px-3 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Award className="w-4 h-4" /> منح شهادات لجميع المشاركين في هذه الورشة/الفعالية
              </button>
            )}
            {regs.list.length === 0 ? (
              <p className="text-xs text-slate-500">لا يوجد مسجلون بعد</p>
            ) : (
              regs.list.map((r) => (
                <div key={r.id} className="p-2.5 border border-slate-200 rounded-lg text-xs">
                  <p className="font-bold">{r.full_name}</p>
                  <p className="font-mono-num text-slate-600">
                    {r.phone} · {r.email}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminTrainingsProjectsTab: React.FC<{ mode: 'trainings' | 'projects' }> = ({ mode }) => {
  const { brandLogos, settings } = useApp();
  const defaultMapUrl = settings.location_url || 'https://maps.app.goo.gl/7YnZ5SLon7hEydpo8';
  const [items, setItems] = useState<any[]>([]);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [traineesModal, setTraineesModal] = useState<{ trainingId: number; title: string; list: any[] } | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState<any>({});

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

  const endpoint = mode === 'trainings' ? '/api/admin/trainings' : '/api/admin/projects';
  const load = async () => {
    try {
      const d = await adminRequest(endpoint);
      setItems(Array.isArray(d) ? d : []);
    } catch (err: any) {
      flashError(err?.message || 'تعذر تحميل البيانات');
    }
  };
  useEffect(() => {
    load();
  }, [mode]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `${endpoint}/${editing.id}` : endpoint;
      await adminRequest(url, { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      setModal(false);
      await load();
      flash(editing ? 'تم حفظ التعديلات بنجاح ✓' : 'تمت الإضافة والحفظ بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'تعذر حفظ التعديلات');
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName={mode === 'trainings' ? 'البرامج التدريبية' : 'المبادرات والمشروعات'}
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          await load();
          flash('تم حفظ ومزامنة البيانات بنجاح ✓');
        }}
      />

      <div className="flex justify-between items-center bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-bold text-slate-900">
          {mode === 'trainings' ? 'إدارة البرامج التدريبية' : 'إدارة المبادرات والمشروعات'} ({items.length})
        </h3>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm(
              mode === 'trainings'
                ? { title_ar: '', track: 'cybersecurity', trainer_name: '', description_ar: '', cover_image: '', start_date: '', hours: 16, delivery_mode: 'hybrid', location: '', location_url: '', seats_total: 50, external_registration_url: '', registration_status: 'open' }
                : { title_ar: '', description_ar: '', objectives_ar: '', target_audience_ar: '', cover_image: '', cover_alt: '', share_image_url: '', logo_url: '', execution_date: '2026', attendance_mode: 'onsite', location: '', location_url: '', external_url: '', partners_text: '', results_ar: '', status: 'active', gallery: [] }
            );
            setModal(true);
          }}
          className="px-3.5 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> {mode === 'trainings' ? 'إضافة دورة' : 'إضافة مشروع / مبادرة'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((item) => (
          <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
            <div className="flex items-start gap-3">
              {item.cover_image && <img src={item.cover_image} alt={item.cover_alt || item.title_ar} className="w-16 h-12 rounded object-cover border shrink-0" />}
              <div className="min-w-0 flex-1">
                <h4 className="font-bold text-sm text-slate-950 truncate">{item.title_ar}</h4>
                <p className="text-slate-600 line-clamp-2 mt-0.5">{item.description_ar}</p>
                {(item.location || item.location_url) && (
                  <p className="text-[11px] text-rose-700 truncate mt-1 inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 shrink-0" /> {item.location || 'لوكيشن مضاف ✓'}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              {mode === 'trainings' ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const list = await adminRequest(`/api/admin/trainings/${item.id}/registrations`);
                      setTraineesModal({ trainingId: item.id, title: item.title_ar, list: Array.isArray(list) ? list : [] });
                    } catch (err: any) {
                      flashError(err?.message || 'تعذر تحميل المتدربين');
                    }
                  }}
                  className="text-slate-700 font-semibold hover:underline"
                >
                  المتدربون ({item.seats_taken}/{item.seats_total})
                </button>
              ) : (
                <span className="text-slate-500 font-mono-num">{item.execution_date}</span>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(item);
                    setForm({
                      ...item,
                      attendance_mode: item.attendance_mode || 'onsite',
                      location: item.location || '',
                      location_url: item.location_url || '',
                      external_url: item.external_url || '',
                      external_registration_url: item.external_registration_url || '',
                      cover_alt: item.cover_alt || '',
                      share_image_url: item.share_image_url || '',
                      logo_url: item.logo_url || '',
                      gallery: parseGalleryEntries(item.gallery_json)
                    });
                    setModal(true);
                  }}
                  className="text-blue-700 font-semibold"
                >
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await adminRequest(`${endpoint}/${item.id}`, { method: 'DELETE' });
                      await load();
                      flash('تم الحذف بنجاح ✓');
                    } catch (err: any) {
                      flashError(err?.message || 'تعذر حذف العنصر');
                    }
                  }}
                  className="text-red-600"
                >
                  حذف
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold">{editing ? 'تعديل البيانات' : 'إضافة جديد'}</h3>
              <button type="button" onClick={() => setModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={save} className="space-y-3 text-xs">
              <input required placeholder="العنوان" value={form.title_ar || ''} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              {mode === 'trainings' ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <select value={form.track} onChange={(e) => setForm({ ...form, track: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg">
                      <option value="cybersecurity">الأمن السيبراني</option>
                      <option value="programming">البرمجة</option>
                      <option value="ai">الذكاء الاصطناعي</option>
                      <option value="digital_transformation">التحول الرقمي</option>
                      <option value="digital_safety">السلامة الرقمية</option>
                      <option value="anti_cyber_violence">مكافحة العنف الرقمي</option>
                      <option value="job_market">مهارات سوق العمل</option>
                      <option value="design_media">التصميم والميديا</option>
                      <option value="entrepreneurship">ريادة الأعمال</option>
                    </select>
                    <input placeholder="اسم المدرب" value={form.trainer_name || ''} onChange={(e) => setForm({ ...form, trainer_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input type="date" value={form.start_date || ''} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                    <input type="number" placeholder="الساعات" value={form.hours || 12} onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                    <input type="number" placeholder="المقاعد" value={form.seats_total || 50} onChange={(e) => setForm({ ...form, seats_total: Number(e.target.value) })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <select value={form.delivery_mode} onChange={(e) => setForm({ ...form, delivery_mode: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold">
                      <option value="online">أونلاين (Online)</option>
                      <option value="onsite">حضوري / أوفلاين (Offline)</option>
                      <option value="hybrid">هجين (حضوري + أونلاين)</option>
                    </select>
                    <select value={form.registration_status} onChange={(e) => setForm({ ...form, registration_status: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg">
                      <option value="open">التسجيل مفتوح</option>
                      <option value="closed">التسجيل مغلق</option>
                    </select>
                  </div>
                  <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-rose-600" />
                        <span>المكان واللوكيشن {form.delivery_mode !== 'online' ? '(للتدريب أو الكورس الأوفلاين / الهجين)' : '(اختياري)'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, location_url: defaultMapUrl })}
                        className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-semibold"
                      >
                        إدراج لوكيشن المبادرة الافتراضي
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        placeholder="مكان انعقاد التدريب / الكورس"
                        value={form.location || ''}
                        onChange={(e) => setForm({ ...form, location: e.target.value })}
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        dir="ltr"
                        placeholder="رابط اللوكيشن (Google Maps Link)"
                        value={form.location_url || ''}
                        onChange={(e) => setForm({ ...form, location_url: e.target.value })}
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                      />
                    </div>
                    <input dir="ltr" placeholder="رابط الكورس / التسجيل الخارجي (Link) اختياري" value={form.external_registration_url || ''} onChange={(e) => setForm({ ...form, external_registration_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num" />
                  </div>
                  <textarea required rows={3} placeholder="الوصف" value={form.description_ar || ''} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  <label className="flex items-center justify-center gap-2 border border-dashed border-slate-300 rounded-lg py-2 cursor-pointer">
                    <Upload className="w-4 h-4 text-blue-700" />
                    <span>{form.cover_image ? 'تم رفع الصورة ✓' : 'رفع صورة الغلاف'}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, cover_image: await uploadAdminFile(f, 'images') }); }} />
                  </label>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input placeholder="تاريخ التنفيذ / السنة" value={form.execution_date || ''} onChange={(e) => setForm({ ...form, execution_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                    <input placeholder="الشركاء الداعمون" value={form.partners_text || ''} onChange={(e) => setForm({ ...form, partners_text: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                    <select value={form.attendance_mode || 'onsite'} onChange={(e) => setForm({ ...form, attendance_mode: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold">
                      <option value="onsite">حضوري / أوفلاين (Offline)</option>
                      <option value="online">أونلاين (Online)</option>
                      <option value="hybrid">هجين</option>
                    </select>
                    <select value={form.status || 'active'} onChange={(e) => setForm({ ...form, status: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="active">نشط</option>
                      <option value="completed">مكتمل</option>
                    </select>
                  </div>
                  <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-rose-600" />
                        <span>المكان واللوكيشن والرابط {form.attendance_mode !== 'online' ? '(للأنشطة الأوفلاين / الميدانية)' : '(اختياري)'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, location_url: defaultMapUrl })}
                        className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-semibold"
                      >
                        إدراج لوكيشن المبادرة الافتراضي
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        placeholder="مكان التنفيذ (مثال: مقر المبادرة / المحافظة)"
                        value={form.location || ''}
                        onChange={(e) => setForm({ ...form, location: e.target.value })}
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        dir="ltr"
                        placeholder="رابط اللوكيشن (Google Maps Link)"
                        value={form.location_url || ''}
                        onChange={(e) => setForm({ ...form, location_url: e.target.value })}
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                      />
                    </div>
                    <input
                      dir="ltr"
                      placeholder="رابط المبادرة / المشروع / التسجيل (Link) اختياري"
                      value={form.external_url || ''}
                      onChange={(e) => setForm({ ...form, external_url: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                    />
                  </div>
                  <input placeholder="الأهداف" value={form.objectives_ar || ''} onChange={(e) => setForm({ ...form, objectives_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  <input placeholder="الفئة المستهدفة" value={form.target_audience_ar || ''} onChange={(e) => setForm({ ...form, target_audience_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  <input placeholder="النتائج" value={form.results_ar || ''} onChange={(e) => setForm({ ...form, results_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  <textarea required rows={3} placeholder="الوصف" value={form.description_ar || ''} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                  <EntityMediaEditor
                    coverImage={form.cover_image || ''}
                    coverAlt={form.cover_alt || ''}
                    shareImageUrl={form.share_image_url || ''}
                    logoUrl={form.logo_url || ''}
                    gallery={Array.isArray(form.gallery) ? form.gallery : []}
                    brandLogos={brandLogos}
                    onChange={(patch) => setForm((prev: any) => ({ ...prev, ...patch }))}
                  />
                </>
              )}
              <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Save className="w-4 h-4" /> حفظ التغييرات
              </button>
            </form>
          </div>
        </div>
      )}

      {traineesModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center"><h3 className="font-bold text-sm">متدربو: {traineesModal.title}</h3><button type="button" onClick={() => setTraineesModal(null)}><X className="w-5 h-5" /></button></div>
            {traineesModal.list.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const data = await adminRequest('/api/admin/certificates/award-from-program', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ source_type: 'training', source_id: traineesModal.trainingId, only_completed: false })
                    });
                    flash(`تم منح ${data.count} شهادة للمتدربين بنجاح ✓`);
                    setTraineesModal(null);
                  } catch (err: any) {
                    flashError(err?.message || 'تعذر منح الشهادات');
                  }
                }}
                className="w-full py-2 px-3 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Award className="w-4 h-4" /> إصدار ومنح شهادات إتمام التدريب للمتدربين
              </button>
            )}
            {traineesModal.list.length === 0 ? <p className="text-xs text-slate-500">لا يوجد متدربون مسجلون بعد</p> : traineesModal.list.map((tr) => (
              <div key={tr.id} className="p-2.5 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold">{tr.full_name}</p>
                  <p className="font-mono-num text-slate-500">{tr.phone} · {tr.email}</p>
                </div>
                <select
                  value={tr.status}
                  onChange={async (e) => {
                    try {
                      await adminRequest(`/api/admin/training-registrations/${tr.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: e.target.value })
                      });
                      setTraineesModal((prev) => prev ? { ...prev, list: prev.list.map((x) => x.id === tr.id ? { ...x, status: e.target.value } : x) } : null);
                    } catch (err: any) {
                      flashError(err?.message || 'تعذر تحديث حالة المتدرب');
                    }
                  }}
                  className="px-2 py-1 border border-slate-200 rounded"
                >
                  <option value="pending">قيد الانتظار</option>
                  <option value="confirmed">مقبول</option>
                  <option value="completed">أتم الدورة</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
