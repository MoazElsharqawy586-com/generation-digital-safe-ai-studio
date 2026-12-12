import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CheckSquare, Copy, Database, Download, Edit3, KeyRound, Lock, Plus, RefreshCw, Save, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadAdminFile } from './adminHelpers';
import { apiFetch, extractApiError } from '../../lib/authFetch';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';

export const AdminContactsTab: React.FC = () => {
  const { liveVersion } = useApp();
  const [list, setList] = useState<any[]>([]);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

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

  const load = async (): Promise<boolean> => {
    try {
      const r = await apiFetch('/api/admin/contacts');
      if (!r.ok) {
        flashError(await extractApiError(r, 'تعذر تحميل الرسائل'));
        return false;
      }
      const d = await r.json();
      setList(Array.isArray(d) ? d : []);
      return true;
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء تحميل الرسائل');
      return false;
    }
  };
  useEffect(() => { load(); }, [liveVersion]);

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="الرسائل والشكاوى"
        notice={notice}
        error={errorMsg}
        onSave={async () => {
          const ok = await load();
          if (ok) flash('تم حفظ ومزامنة حالة الرسائل بنجاح ✓');
          return ok;
        }}
      />
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h3 className="text-base font-bold font-display">رسائل تواصل معنا ({list.length})</h3>
        <div className="divide-y divide-slate-100 text-xs">
          {list.length === 0 ? <p className="py-6 text-center text-slate-500">لا توجد رسائل واردة بعد</p> : list.map((m) => (
            <div key={m.id} className="py-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-950">{m.name} — {m.subject}</span>
                <div className="flex items-center gap-2">
                  <select
                    value={m.status}
                    onChange={async (e) => {
                      try {
                        const res = await apiFetch(`/api/admin/contacts/${m.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: e.target.value }) });
                        if (!res.ok) {
                          flashError(await extractApiError(res, 'تعذر تحديث حالة الرسالة'));
                          return;
                        }
                        await load();
                        flash('تم حفظ حالة الرسالة بنجاح ✓');
                      } catch {
                        flashError('تعذر الاتصال بالخادم');
                      }
                    }}
                    className="px-2 py-1 border border-slate-200 rounded"
                  >
                    <option value="new">جديدة</option>
                    <option value="replied">تم الرد</option>
                    <option value="archived">مؤرشفة</option>
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiFetch(`/api/admin/contacts/${m.id}`, { method: 'DELETE' });
                        if (!res.ok) {
                          flashError(await extractApiError(res, 'تعذر حذف الرسالة'));
                          return;
                        }
                        await load();
                        flash('تم حذف الرسالة بنجاح ✓');
                      } catch {
                        flashError('تعذر الاتصال بالخادم');
                      }
                    }}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                    title="حذف الرسالة"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-slate-500 font-mono-num">{m.email} · {m.phone}</p>
              <p className="text-slate-700 leading-relaxed">{m.message}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const AdminSettingsTab: React.FC = () => {
  const { refreshBootstrap, user, liveVersion, hasPermission } = useApp();
  const [form, setForm] = useState<Record<string, string>>({});
  const formRef = useRef<Record<string, string>>({});
  const lastServerSnapshotRef = useRef('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');
  const [backupError, setBackupError] = useState('');
  const [dbIntegrity, setDbIntegrity] = useState<any>(null);
  const [dbBackupBusy, setDbBackupBusy] = useState(false);

  const canDbProtect = hasPermission('db:protection') || user?.adminRole === 'super_admin' || user?.adminRole === 'president';

  const loadDbIntegrity = async () => {
    if (!canDbProtect) return;
    try {
      const r = await apiFetch('/api/admin/system/db-integrity');
      if (r.ok) setDbIntegrity(await r.json());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  const flashError = (msg: string) => {
    setSaved(false);
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 5500);
  };

  const loadSettings = async (onlyIfClean = false) => {
    try {
      const r = await apiFetch('/api/admin/settings');
      if (!r.ok) {
        flashError(await extractApiError(r, 'تعذر تحميل الإعدادات الحالية'));
        return;
      }
      const d = (await r.json()) || {};
      const snap = JSON.stringify(d);
      if (onlyIfClean && JSON.stringify(formRef.current) !== lastServerSnapshotRef.current) {
        return;
      }
      lastServerSnapshotRef.current = snap;
      setForm(d);
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء تحميل الإعدادات');
    }
  };

  useEffect(() => {
    void loadSettings(false);
    void loadDbIntegrity();
  }, []);

  useEffect(() => {
    if (liveVersion > 0 && !saving) {
      void loadSettings(true);
    }
  }, [liveVersion]);

  const persistSettings = async (): Promise<boolean> => {
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      if (!res.ok) {
        flashError(await extractApiError(res, 'تعذر حفظ الإعدادات'));
        return false;
      }
      lastServerSnapshotRef.current = JSON.stringify(form);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      await refreshBootstrap();
      return true;
    } catch {
      flashError('تعذر الاتصال بالخادم أثناء حفظ الإعدادات');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    setBackupNotice('');
    setBackupError('');
    try {
      const res = await apiFetch('/api/admin/backup-export');
      if (!res.ok) {
        setBackupError(await extractApiError(res, 'تعذر تصدير النسخة الاحتياطية'));
        return;
      }
      const payload = await res.json();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sdg-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupNotice('تم تنزيل ملف البيانات الكاملة بنجاح ✓ يمكنك استيراده مباشرة في المعاينة أو الموقع الآخر.');
    } catch {
      setBackupError('تعذر الاتصال بالخادم أثناء تصدير النسخة الاحتياطية');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackup = async (file?: File) => {
    if (!file) return;
    setBackupBusy(true);
    setBackupNotice('');
    setBackupError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || parsed.format !== 'sdg-platform-backup-v1' || !parsed.tables) {
        setBackupError('ملف النسخة الاحتياطية غير صالح أو بصيغة غير مدعومة.');
        return;
      }
      const res = await apiFetch('/api/admin/backup-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed)
      });
      if (!res.ok) {
        setBackupError(await extractApiError(res, 'تعذر استيراد ملف البيانات'));
        return;
      }
      const result = await res.json();
      await loadSettings(false);
      await refreshBootstrap();
      const totalImported = Object.values((result?.importedCounts || result?.imported || {}) as Record<string, number>).reduce((acc, n) => acc + Number(n || 0), 0);
      setBackupNotice(`تمت استعادة ومزامنة جميع البيانات بنجاح (${totalImported} سجل) ✓ وتم تحديث المعاينة والموقع تلقائيًا.`);
    } catch {
      setBackupError('تعذر قراءة ملف JSON أو استيراده. تأكد من اختيار ملف نسخة احتياطية سليم.');
    } finally {
      setBackupBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistSettings();
  };

  const handleUploadSettingImage = async (
    field: string,
    folder: 'avatars' | 'documents' | 'images' | 'logos' | 'media',
    file?: File
  ) => {
    if (!file) return;
    try {
      const url = await uploadAdminFile(file, folder);
      setForm((prev) => ({ ...prev, [field]: url }));
    } catch (err: any) {
      flashError(err?.message || 'تعذر رفع الصورة');
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="إعدادات الموقع والهوية البصرية"
        notice={saved ? 'تم حفظ جميع الإعدادات وتحديث الموقع بنجاح ✓' : ''}
        error={errorMsg}
        onSave={persistSettings}
        saving={saving}
        saveLabel="حفظ الإعدادات"
      />
      <form onSubmit={save} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-950 font-display">إعدادات الموقع والهوية البصرية و SEO</h3>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-700 text-white rounded-xl font-semibold disabled:opacity-60">
            <Save className="w-4 h-4" /> {saved ? 'تم الحفظ ✓' : 'حفظ الإعدادات'}
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl font-bold">
            {errorMsg}
          </div>
        )}

        {/* Membership Auto Card Toggle */}
        <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between gap-4">
          <div>
            <p className="font-bold text-slate-950">إصدار الكارنيه الإلكتروني فور التقديم</p>
            <p className="text-slate-600 mt-0.5">عند التفعيل، يحصل المتقدم في صفحة الانضمام على رقم العضوية والكارنيه الإلكتروني فور إرسال الطلب.</p>
          </div>
          <label className="inline-flex items-center gap-2 font-bold text-blue-800 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={form.auto_issue_card_on_apply !== '0'}
              onChange={(e) => setForm({ ...form, auto_issue_card_on_apply: e.target.checked ? '1' : '0' })}
            />
            <span>مفعل</span>
          </label>
        </div>

        {/* Colors */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-slate-100 pb-5">
          <label className="space-y-1 block"><span>الكحلي الداكن</span><input type="color" value={form.navy_color || '#0a192f'} onChange={(e) => setForm({ ...form, navy_color: e.target.value })} className="w-full h-9 rounded border" /></label>
          <label className="space-y-1 block"><span>الأزرق التقني الرئيسي</span><input type="color" value={form.primary_color || '#1d4ed8'} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} className="w-full h-9 rounded border" /></label>
          <label className="space-y-1 block"><span>السماوي</span><input type="color" value={form.cyan_color || '#06b6d4'} onChange={(e) => setForm({ ...form, cyan_color: e.target.value })} className="w-full h-9 rounded border" /></label>
          <label className="space-y-1 block"><span>لون مساعد</span><input type="color" value={form.accent_color || '#0ea5e9'} onChange={(e) => setForm({ ...form, accent_color: e.target.value })} className="w-full h-9 rounded border" /></label>
        </div>

        {/* Logos & Hero */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-300 rounded-xl p-3 cursor-pointer hover:bg-slate-50">
              <img src={form.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg'} alt="شعار المبادرة" className="w-12 h-12 object-contain rounded" />
              <span className="inline-flex items-center gap-1 font-semibold"><Upload className="w-3.5 h-3.5 text-blue-700" /> شعار جيل رقمي آمن</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadSettingImage('logo_url', 'logos', e.target.files?.[0])} />
            </label>
            <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-300 rounded-xl p-3 cursor-pointer hover:bg-slate-50">
              <img src={form.umbrella_logo_url || '/assets/aistudio/FB_IMG_1790438684231_64912c2d.jpg'} alt="شعار حكاية وطن" className="w-12 h-12 object-contain rounded" />
              <span className="inline-flex items-center gap-1 font-semibold"><Upload className="w-3.5 h-3.5 text-blue-700" /> شعار اتحاد حكاية وطن</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadSettingImage('umbrella_logo_url', 'logos', e.target.files?.[0])} />
            </label>
            <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-300 rounded-xl p-3 cursor-pointer hover:bg-slate-50">
              <img src={form.ministry_logo_url || '/assets/aistudio/FB_IMG_1792797530698_77e851bd.jpg'} alt="شعار وزارة التضامن" className="w-12 h-12 object-contain rounded" />
              <span className="inline-flex items-center gap-1 font-semibold"><Upload className="w-3.5 h-3.5 text-blue-700" /> شعار وزارة التضامن</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadSettingImage('ministry_logo_url', 'logos', e.target.files?.[0])} />
            </label>
            <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-300 rounded-xl p-3 cursor-pointer hover:bg-slate-50">
              {form.hero_image_url ? (
                <img src={form.hero_image_url} alt="صورة الواجهة" className="w-20 h-12 object-cover rounded" />
              ) : (
                <Upload className="w-6 h-6 text-blue-700" />
              )}
              <span className="font-semibold">تغيير صورة الواجهة (Hero)</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadSettingImage('hero_image_url', 'images', e.target.files?.[0])} />
            </label>
          </div>
          <p className="text-[11px] text-slate-500">
            لإدارة الأيقونة (Favicon)، صورة المشاركة الاجتماعية (Open Graph)، وشعارات الجهات الشريكة وترتيبها، استخدم تبويب <strong>إدارة الشعارات والهوية البصرية</strong>.
          </p>
        </div>

        {/* Texts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label className="block font-semibold mb-1">اسم المبادرة (عربي)</label><input value={form.site_name_ar || ''} onChange={(e) => setForm({ ...form, site_name_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">الشعار اللفظي (Slogan)</label><input value={form.site_slogan_ar || ''} onChange={(e) => setForm({ ...form, site_slogan_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div className="sm:col-span-2"><label className="block font-semibold mb-1">نص المظلة الرسمية</label><input value={form.umbrella_text_ar || ''} onChange={(e) => setForm({ ...form, umbrella_text_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div className="sm:col-span-2"><label className="block font-semibold mb-1">نبذة من نحن</label><textarea rows={2} value={form.about_summary_ar || ''} onChange={(e) => setForm({ ...form, about_summary_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">الرؤية</label><textarea rows={2} value={form.vision_ar || ''} onChange={(e) => setForm({ ...form, vision_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">الرسالة</label><textarea rows={2} value={form.mission_ar || ''} onChange={(e) => setForm({ ...form, mission_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
        </div>

        {/* Contact & Social & Official Links */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
          <div><label className="block font-semibold mb-1">البريد الإلكتروني الرسمي</label><input value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">رقم الهاتف والواتساب الرسمي (يظهر في الموقع)</label><input dir="ltr" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" /></div>
          <div>
            <label className="block font-semibold mb-1">رابط الموقع الرسمي لوزارة التضامن الاجتماعي</label>
            <input dir="ltr" placeholder="https://www.moss.gov.eg" value={form.ministry_website_url || ''} onChange={(e) => setForm({ ...form, ministry_website_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          </div>
          <div>
            <label className="block font-semibold mb-1">رابط الموقع الرسمي لاتحاد حكاية وطن (اختياري)</label>
            <input dir="ltr" placeholder="https://..." value={form.umbrella_website_url || ''} onChange={(e) => setForm({ ...form, umbrella_website_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          </div>
          <div><label className="block font-semibold mb-1">رابط Facebook</label><input dir="ltr" value={form.facebook_url || ''} onChange={(e) => setForm({ ...form, facebook_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">رابط Instagram</label><input dir="ltr" value={form.instagram_url || ''} onChange={(e) => setForm({ ...form, instagram_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">رابط TikTok</label><input dir="ltr" value={form.tiktok_url || ''} onChange={(e) => setForm({ ...form, tiktok_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">رابط YouTube (اختياري)</label><input dir="ltr" placeholder="https://youtube.com/..." value={form.youtube_url || ''} onChange={(e) => setForm({ ...form, youtube_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">رابط Telegram (اختياري)</label><input dir="ltr" placeholder="https://t.me/..." value={form.telegram_url || ''} onChange={(e) => setForm({ ...form, telegram_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">رابط X / Twitter (اختياري)</label><input dir="ltr" placeholder="https://x.com/..." value={form.x_url || ''} onChange={(e) => setForm({ ...form, x_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="block font-semibold mb-1">رابط LinkedIn (اختياري)</label><input dir="ltr" placeholder="https://linkedin.com/..." value={form.linkedin_url || ''} onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div>
            <label className="block font-semibold mb-1">رابط اللوكيشن على خرائط جوجل (Google Maps Link)</label>
            <input dir="ltr" placeholder="https://maps.app.goo.gl/7YnZ5SLon7hEydpo8" value={form.location_url || ''} onChange={(e) => setForm({ ...form, location_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          </div>
          <div>
            <label className="block font-semibold mb-1">العنوان / اسم المقر (اختياري)</label>
            <input placeholder="مثال: مقر المبادرة - القاهرة" value={form.location_address || ''} onChange={(e) => setForm({ ...form, location_address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div><label className="block font-semibold mb-1">عنوان SEO الرئيسي</label><input value={form.seo_title || ''} onChange={(e) => setForm({ ...form, seo_title: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div className="sm:col-span-2"><label className="block font-semibold mb-1">وصف SEO (Meta Description)</label><input value={form.seo_description || ''} onChange={(e) => setForm({ ...form, seo_description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div className="sm:col-span-2"><label className="block font-semibold mb-1">الدومين الرسمي للموقع (اختياري لروابط Sitemap و Canonical — يُكتشف تلقائيًا عند تركه فارغًا)</label><input dir="ltr" placeholder="https://your-domain.com" value={form.site_url || ''} onChange={(e) => setForm({ ...form, site_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num" /></div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
          {saved ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-bold">
              <CheckCircle2 className="w-4 h-4" /> تم حفظ جميع الإعدادات بنجاح ✓
            </span>
          ) : (
            <span className="text-slate-500">تأكد من الضغط على حفظ بعد أي تعديل</span>
          )}
          <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold disabled:opacity-60">
            <Save className="w-4 h-4" /> حفظ جميع الإعدادات
          </button>
        </div>
      </form>

      {user?.adminRole === 'super_admin' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-900 text-cyan-300 flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-950 font-display">
                  نسخ احتياطي ومزامنة البيانات الكاملة (نقل بين الموقع والمعاينة)
                </h3>
                <p className="text-slate-600 leading-relaxed max-w-2xl">
                  يمكنك تنزيل ملف يحتوي على جميع القيادات والأعضاء والكارنيهات والأخبار والفعاليات والتدريبات والشركاء والشهادات والإعدادات من بيئة، ثم استيراده هنا بنقرة واحدة دون إعادة إدخال البيانات من الصفر (مع استبعاد كلمات المرور وسجلات الأمان تلقائيًا).
                </p>
              </div>
            </div>
          </div>

          {backupNotice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl font-bold">
              {backupNotice}
            </div>
          )}
          {backupError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl font-bold">
              {backupError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold disabled:opacity-60"
            >
              <Download className="w-4 h-4 text-cyan-300" />
              <span>{backupBusy ? 'جارٍ التجهيز...' : 'تنزيل نسخة البيانات الكاملة (.json)'}</span>
            </button>

            <label className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{backupBusy ? 'جارٍ الاستيراد...' : 'استيراد / استعادة ملف البيانات (.json)'}</span>
              <input
                type="file"
                accept="application/json,.json"
                disabled={backupBusy}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleImportBackup(file);
                }}
              />
            </label>
          </div>
        </div>
      )}

      {canDbProtect && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-950 font-display">مركز حماية قاعدة البيانات والنسخ الاحتياطي الموثق</h3>
                <p className="text-slate-600 mt-0.5">
                  فحص سلامة قاعدة البيانات SQLite، تأكيد بقاء بيانات المؤسسين والأعضاء والوسائط المضمنة، وإنشاء نسخة احتياطية فورية بـ VACUUM INTO قبل أي نشر.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={dbBackupBusy}
              onClick={async () => {
                setDbBackupBusy(true);
                setBackupError('');
                setBackupNotice('');
                try {
                  const res = await apiFetch('/api/admin/system/create-backup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ label: 'pre_publish_verified' })
                  });
                  const d = await res.json().catch(() => ({}));
                  if (!res.ok) {
                    setBackupError(d.error || 'تعذر إنشاء النسخة الاحتياطية');
                    return;
                  }
                  setBackupNotice(d.message || 'تم إنشاء النسخة الاحتياطية الموثقة بنجاح ✓');
                  await loadDbIntegrity();
                } catch {
                  setBackupError('تعذر الاتصال بالخادم');
                } finally {
                  setDbBackupBusy(false);
                }
              }}
              className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              <span>{dbBackupBusy ? 'جارٍ الإنشاء والفحص...' : 'إنشاء نسخة احتياطية موثقة (.db)'}</span>
            </button>
          </div>

          {dbIntegrity && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">فحص PRAGMA</p>
                  <p className={`font-bold text-sm mt-0.5 ${dbIntegrity.integrityOk ? 'text-emerald-700' : 'text-red-700'}`}>
                    {dbIntegrity.integrityOk ? 'سليمة (OK)' : dbIntegrity.integrityResult}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">حجم القاعدة</p>
                  <p className="font-bold font-mono-num tabular-nums text-sm mt-0.5">{(Number(dbIntegrity.dbSizeBytes || 0) / 1024).toFixed(1)} KB</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">الأعضاء / الكارنيهات</p>
                  <p className="font-bold font-mono-num tabular-nums text-sm mt-0.5">{dbIntegrity.counts.members} / {dbIntegrity.counts.cards}</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">اللجان النشطة</p>
                  <p className="font-bold font-mono-num tabular-nums text-sm mt-0.5">{dbIntegrity.counts.committees}</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">المرفقات المحمية DB</p>
                  <p className="font-bold font-mono-num tabular-nums text-sm mt-0.5">{dbIntegrity.counts.mediaBlobs} ملف</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">سجلات المؤسسين</p>
                  <p className="font-bold font-mono-num tabular-nums text-sm mt-0.5 text-emerald-700">{dbIntegrity.foundersCount} / 4</p>
                </div>
              </div>

              {Array.isArray(dbIntegrity.backups) && dbIntegrity.backups.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-800">
                    النسخ الاحتياطية المحفوظة ({dbIntegrity.backups.length})
                  </div>
                  <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                    {dbIntegrity.backups.map((b: any) => (
                      <div key={b.filename} className="px-4 py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono-num font-semibold text-slate-900 truncate">{b.filename}</p>
                          <p className="font-mono-num text-[11px] text-slate-500">
                            {(Number(b.sizeBytes || 0) / 1024).toFixed(1)} KB · {String(b.updatedAt || '').slice(0, 19).replace('T', ' ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const r = await apiFetch(`/api/admin/system/backups/${encodeURIComponent(b.filename)}`);
                              if (!r.ok) return;
                              const blob = await r.blob();
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = b.filename;
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              URL.revokeObjectURL(url);
                            } catch {
                              // ignore
                            }
                          }}
                          className="px-3 py-1 border border-slate-300 hover:border-blue-600 rounded-lg font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" /> تنزيل
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface PermissionGroup {
  id: string;
  title_ar: string;
  items: { key: string; label_ar: string }[];
}

export const AdminUsersRbacTab: React.FC = () => {
  const { user, hasPermission, liveVersion, committees } = useApp();
  const [admins, setAdmins] = useState<any[]>([]);
  const [permissionGroups, setPermissionGroups] = useState<PermissionGroup[]>([]);
  const [roleDefaults, setRoleDefaults] = useState<Record<string, string[]>>({});
  const [form, setForm] = useState({ name: '', email: '', password: '', admin_role: 'admin', title_ar: '', committee_id: '' });
  const [err, setErr] = useState('');
  const [okMsg, setOkMsg] = useState('');
  const [pwdEdit, setPwdEdit] = useState<{ user_id: number; name: string; password: string } | null>(null);
  const [editingAdmin, setEditingAdmin] = useState<{
    user_id: number;
    name: string;
    email: string;
    title_ar: string;
    admin_role: string;
    status: string;
    committee_id: string;
    scope_type: string;
  } | null>(null);
  const [permModal, setPermModal] = useState<{
    user_id: number;
    name: string;
    email: string;
    admin_role: string;
    perms: string[];
  } | null>(null);
  const [savingPerms, setSavingPerms] = useState(false);
  const [resetRequests, setResetRequests] = useState<any[]>([]);
  const [issuedResetCode, setIssuedResetCode] = useState<{ code: string; email: string; userName?: string; expiresAt: string } | null>(null);
  const [issuingUserId, setIssuingUserId] = useState<number | null>(null);
  const [issuingResetId, setIssuingResetId] = useState<number | null>(null);

  const isSuperAdmin = user?.adminRole === 'super_admin';
  const canCreateAdmin = hasPermission('admins:create');
  const canEditAdmin = hasPermission('admins:edit');
  const canDeleteAdmin = hasPermission('admins:delete');

  const load = async (): Promise<boolean> => {
    try {
      const r = await apiFetch('/api/admin/admins');
      if (!r.ok) {
        setErr(await extractApiError(r, 'تعذر تحميل قائمة المشرفين'));
        return false;
      }
      const d = await r.json();
      setAdmins(d.admins || []);
      if (Array.isArray(d.permissionGroups)) setPermissionGroups(d.permissionGroups);
      if (d.roleDefaults) setRoleDefaults(d.roleDefaults);

      if (user?.adminRole === 'super_admin') {
        try {
          const rr = await apiFetch('/api/admin/password-resets');
          if (rr.ok) {
            const rd = await rr.json();
            setResetRequests(Array.isArray(rd.resets) ? rd.resets : []);
          }
        } catch {
          // ignore secondary fetch error
        }
      }
      return true;
    } catch {
      setErr('تعذر الاتصال بالخادم أثناء تحميل المشرفين');
      return false;
    }
  };
  useEffect(() => {
    load();
  }, [isSuperAdmin]);

  useEffect(() => {
    if (liveVersion > 0 && !permModal && !editingAdmin && !pwdEdit) {
      void load();
    }
  }, [liveVersion]);

  const handleIssueResetForUser = async (targetUserId: number) => {
    setIssuingUserId(targetUserId);
    setErr('');
    setOkMsg('');
    try {
      const res = await apiFetch(`/api/admin/users/${targetUserId}/issue-reset-code`, { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر إصدار رمز الاستعادة');
      setIssuedResetCode({
        code: d.code,
        email: d.email,
        userName: d.userName,
        expiresAt: d.expiresAt
      });
      setOkMsg(`تم إصدار رمز استعادة مؤقت للحساب (${d.email}) بنجاح ✓`);
      void load();
    } catch (e: any) {
      setErr(e?.message || 'تعذر إصدار رمز الاستعادة');
    } finally {
      setIssuingUserId(null);
    }
  };

  const handleIssueResetForRequest = async (resetId: number) => {
    setIssuingResetId(resetId);
    setErr('');
    setOkMsg('');
    try {
      const res = await apiFetch(`/api/admin/password-resets/${resetId}/issue-code`, { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر إصدار رمز الاستعادة');
      setIssuedResetCode({
        code: d.code,
        email: d.email,
        expiresAt: d.expiresAt
      });
      setOkMsg(`تم توليد رمز استعادة جديد للبريد (${d.email}) بنجاح ✓`);
      void load();
    } catch (e: any) {
      setErr(e?.message || 'تعذر إصدار رمز الاستعادة');
    } finally {
      setIssuingResetId(null);
    }
  };

  const roleLabels: Record<string, string> = {
    super_admin: 'Super Admin — المدير العام',
    president: 'رئيس المبادرة (صلاحيات عليا)',
    vice_president: 'نائب رئيس المبادرة',
    assistant_president: 'مساعد رئيس المبادرة',
    admin: 'Admin — مدير تنفيذي',
    committee_head: 'رئيس لجنة (نطاق لجنة محددة)',
    committee_vp: 'نائب رئيس لجنة (نطاق لجنة محددة)',
    committee_assistant: 'مساعد رئيس لجنة (نطاق لجنة محددة)',
    membership_manager: 'مسؤول العضوية والكارنيهات',
    media_manager: 'مسؤول الإعلام',
    training_manager: 'مسؤول التدريب',
    committee_manager: 'مسؤول اللجان',
    content_editor: 'محرر محتوى'
  };
  const isCommitteeRole = (role: string) => ['committee_head', 'committee_vp', 'committee_assistant'].includes(role);

  const allowedRoleEntries = Object.entries(roleLabels).filter(
    ([k]) => k !== 'super_admin' || isSuperAdmin
  );

  const parseAdminPerms = (a: any): string[] => {
    if (a.admin_role === 'super_admin') return ['*'];
    try {
      const parsed = JSON.parse(a.permissions_json || '[]');
      if (Array.isArray(parsed)) return parsed.filter((p: string) => p !== '__granular__');
    } catch {
      // ignore
    }
    return roleDefaults[a.admin_role] || [];
  };

  const openPermModal = (a: any) => {
    setPermModal({
      user_id: a.user_id,
      name: a.name,
      email: a.email,
      admin_role: a.admin_role,
      perms: parseAdminPerms(a)
    });
  };

  const togglePermKey = (key: string) => {
    if (!permModal) return;
    const exists = permModal.perms.includes(key);
    const next = exists ? permModal.perms.filter((p) => p !== key) : [...permModal.perms, key];
    setPermModal({ ...permModal, perms: next });
  };

  const savePermissions = async () => {
    if (!permModal) return;
    setSavingPerms(true);
    setErr('');
    setOkMsg('');
    try {
      const res = await apiFetch(`/api/admin/admins/${permModal.user_id}/permissions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: permModal.perms })
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'تعذر حفظ الصلاحيات');
      setOkMsg(`تم تحديث الصلاحيات التفصيلية لحساب (${permModal.name}) بنجاح.`);
      setPermModal(null);
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSavingPerms(false);
    }
  };

  const allPermKeys = permissionGroups.flatMap((g) => g.items.map((i) => i.key));

  return (
    <div className="space-y-6">
      <AdminSectionSaveBar
        sectionName="إدارة المشرفين والصلاحيات"
        notice={okMsg}
        error={err}
        onSave={async () => {
          setErr('');
          const ok = await load();
          if (ok) setOkMsg('تم حفظ ومزامنة بيانات المشرفين والصلاحيات بنجاح ✓');
          return ok;
        }}
      />

      {/* Super Admin Governance Banner */}
      <div className={`rounded-2xl p-5 border flex flex-wrap items-center justify-between gap-4 text-xs ${isSuperAdmin ? 'bg-slate-950 text-white border-slate-800' : 'bg-amber-50 text-amber-900 border-amber-200'}`}>
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isSuperAdmin ? 'bg-cyan-500/20 text-cyan-300' : 'bg-amber-100 text-amber-700'}`}>
            {isSuperAdmin ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold font-display">
              {isSuperAdmin ? 'مركز إدارة الصلاحيات للمسؤول الرئيسي (Super Admin)' : 'إدارة المشرفين والصلاحيات'}
            </h3>
            <p className={isSuperAdmin ? 'text-slate-300' : 'text-amber-800'}>
              {isSuperAdmin
                ? 'يمكنك بصفتك المسؤول الرئيسي منح أو سحب صلاحيات إضافة/تعديل المستخدمين والأعضاء وصلاحيات إضافة/تعديل المسؤولين الآخرين لكل مشرف بدقة عبر زر «إدارة الصلاحيات».'
                : 'منح أو سحب الصلاحيات التفصيلية مقتصر على المسؤول الرئيسي (Super Admin) فقط.'}
            </p>
          </div>
        </div>
      </div>

      {canCreateAdmin && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setErr('');
            setOkMsg('');
            const res = await apiFetch('/api/admin/admins', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...form,
                committee_id: form.committee_id ? Number(form.committee_id) : null,
                scope_type: isCommitteeRole(form.admin_role) ? 'committee' : 'global'
              })
            });
            const d = await res.json();
            if (!res.ok) setErr(d.error || 'تعذر الإنشاء');
            else {
              setOkMsg(d.promoted ? 'تمت ترقية الحساب المسجل مسبقًا إلى مشرف بنجاح.' : 'تم إنشاء حساب المشرف الجديد بنجاح.');
              setForm({ name: '', email: '', password: '', admin_role: 'admin', title_ar: '', committee_id: '' });
              load();
            }
          }}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs"
        >
          <div>
            <h3 className="text-base font-bold text-slate-950 font-display">إضافة مشرف جديد أو ترقية عضو للإدارة (RBAC)</h3>
            <p className="text-slate-500 mt-0.5">
              أدخل بريدًا جديدًا لإنشاء حساب مشرف، أو أدخل بريد عضو مسجل مسبقًا لترقيته وتحديد صلاحياته ونطاق لجنته.
            </p>
          </div>
          {err && <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg">{err}</div>}
          {okMsg && <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg">{okMsg}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <input required placeholder="الاسم" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
            <input required type="email" placeholder="البريد الإلكتروني" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
            <input type="password" minLength={8} placeholder="كلمة المرور (8+ أو فارغة للترقية)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
            <select value={form.admin_role} onChange={(e) => setForm({ ...form, admin_role: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
              {allowedRoleEntries.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select
              required={isCommitteeRole(form.admin_role)}
              disabled={!isCommitteeRole(form.admin_role)}
              value={form.committee_id}
              onChange={(e) => setForm({ ...form, committee_id: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:opacity-50"
            >
              <option value="">{isCommitteeRole(form.admin_role) ? '-- اختر اللجنة المسؤولة * --' : 'نطاق عام للمبادرة'}</option>
              {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
            </select>
            <button type="submit" className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1">
              <Save className="w-3.5 h-3.5" /> حفظ وإضافة
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">الاسم والبريد</th>
              <th className="py-2.5 px-3 text-start">الدور الرئيسي</th>
              <th className="py-2.5 px-3 text-start">صلاحيات المستخدمين والمسؤولين</th>
              <th className="py-2.5 px-3 text-start">الحالة</th>
              <th className="py-2.5 px-3 text-start">الإجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {admins.map((a) => {
              const perms = parseAdminPerms(a);
              const isTargetSuper = a.admin_role === 'super_admin';
              const hasAdminCreateEdit = isTargetSuper || perms.includes('admins:create') || perms.includes('admins:edit');
              const hasMemberCreateEdit = isTargetSuper || perms.includes('members:create') || perms.includes('members:edit');

              return (
                <tr key={a.user_id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-3">
                    <p className="font-bold text-slate-950">{a.name}</p>
                    <p className="font-mono-num text-[11px] text-slate-500">{a.email}</p>
                    {a.committee_name && (
                      <p className="text-[11px] text-blue-700 font-semibold mt-0.5">نطاق: {a.committee_name}</p>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <select
                      value={a.admin_role}
                      disabled={!canEditAdmin || (isTargetSuper && !isSuperAdmin)}
                      onChange={async (e) => {
                        setErr('');
                        setOkMsg('');
                        try {
                          const res = await apiFetch(`/api/admin/admins/${a.user_id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ admin_role: e.target.value, committee_id: a.committee_id || null })
                          });
                          if (!res.ok) {
                            setErr(await extractApiError(res, 'تعذر تعديل الدور'));
                            return;
                          }
                          setOkMsg(`تم تحديث دور (${a.name}) بنجاح ✓`);
                          load();
                        } catch {
                          setErr('تعذر الاتصال بالخادم');
                        }
                      }}
                      className="px-2 py-1 border border-slate-200 rounded disabled:opacity-60"
                    >
                      {Object.entries(roleLabels).map(([k, v]) => (
                        <option key={k} value={k} disabled={k === 'super_admin' && !isSuperAdmin}>{v}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-3">
                    {isTargetSuper ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 text-cyan-300 font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5" /> جميع الصلاحيات (*)
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded font-semibold ${hasMemberCreateEdit ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-500'}`}>
                          {hasMemberCreateEdit ? 'إدارة الأعضاء ✓' : 'الأعضاء مقيد'}
                        </span>
                        <span className={`px-2 py-0.5 rounded font-semibold ${hasAdminCreateEdit ? 'bg-blue-50 text-blue-800 border border-blue-200' : 'bg-slate-100 text-slate-500'}`}>
                          {hasAdminCreateEdit ? 'إدارة المسؤولين ✓' : 'المسؤولون مقيد'}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono-num">({perms.length} صلاحية)</span>
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <button
                      type="button"
                      disabled={!canEditAdmin || (isTargetSuper && !isSuperAdmin)}
                      onClick={async () => {
                        setErr('');
                        setOkMsg('');
                        try {
                          const res = await apiFetch(`/api/admin/admins/${a.user_id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ status: a.status === 'active' ? 'suspended' : 'active' })
                          });
                          if (!res.ok) {
                            setErr(await extractApiError(res, 'تعذر تغيير حالة المشرف'));
                            return;
                          }
                          setOkMsg(`تم تحديث حالة (${a.name}) بنجاح ✓`);
                          load();
                        } catch {
                          setErr('تعذر الاتصال بالخادم');
                        }
                      }}
                      className={`font-semibold ${a.status === 'active' ? 'text-emerald-700' : 'text-red-600'} disabled:opacity-50`}
                    >
                      {a.status === 'active' ? 'نشط' : 'موقوف'}
                    </button>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {isSuperAdmin && !isTargetSuper && (
                        <button
                          type="button"
                          onClick={() => openPermModal(a)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md font-semibold"
                        >
                          <CheckSquare className="w-3.5 h-3.5 text-cyan-300" /> إدارة الصلاحيات
                        </button>
                      )}
                      {canEditAdmin && (!isTargetSuper || isSuperAdmin) && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingAdmin({
                                user_id: a.user_id,
                                name: a.name || '',
                                email: a.email || '',
                                title_ar: a.title_ar || '',
                                admin_role: a.admin_role || 'admin',
                                status: a.status || 'active',
                                committee_id: a.committee_id ? String(a.committee_id) : '',
                                scope_type: a.scope_type || 'global'
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 border border-blue-200 bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100 font-semibold"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> تعديل بيانات
                          </button>
                          <button
                            type="button"
                            onClick={() => setPwdEdit({ user_id: a.user_id, name: a.name, password: '' })}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 rounded-md text-slate-700 hover:text-blue-700 font-semibold"
                          >
                            <KeyRound className="w-3.5 h-3.5" /> كلمة المرور
                          </button>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              disabled={issuingUserId === a.user_id}
                              onClick={() => void handleIssueResetForUser(a.user_id)}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md hover:bg-emerald-100 font-semibold disabled:opacity-60"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{issuingUserId === a.user_id ? 'جارٍ...' : 'رمز استعادة'}</span>
                            </button>
                          )}
                        </>
                      )}
                      {canDeleteAdmin && !isTargetSuper && (
                        <button
                          type="button"
                          onClick={async () => {
                            setErr('');
                            setOkMsg('');
                            try {
                              const res = await apiFetch(`/api/admin/admins/${a.user_id}`, { method: 'DELETE' });
                              if (!res.ok) {
                                setErr(await extractApiError(res, 'تعذر حذف المشرف'));
                                return;
                              }
                              setOkMsg('تم حذف المشرف بنجاح ✓');
                              load();
                            } catch {
                              setErr('تعذر الاتصال بالخادم');
                            }
                          }}
                          className="p-1 text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Password Reset Requests & Code Issuance (Super Admin Only) */}
      {isSuperAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-950 font-display flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-700" />
                <span>طلبات استرجاع كلمات المرور وإصدار الرموز المؤقتة</span>
              </h3>
              <p className="text-slate-500 mt-0.5">
                أصدر رمز استعادة مؤقت (صالح لمدة 60 دقيقة) لأي حساب طلب استرجاع كلمة المرور أو مباشرة من جدول المشرفين أعلاه.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> تحديث الطلبات
            </button>
          </div>

          {issuedResetCode && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-bold text-emerald-950">
                  تم إصدار رمز الاستعادة المؤقت للحساب: <span className="font-mono-num">{issuedResetCode.email}</span>
                </p>
                <p className="text-emerald-800">
                  الرمز: <strong className="font-mono-num text-sm tracking-wider bg-white px-2.5 py-0.5 rounded border border-emerald-300 select-all">{issuedResetCode.code}</strong>
                  {' '}· صالح حتى <span className="font-mono-num">{String(issuedResetCode.expiresAt).slice(0, 16).replace('T', ' ')}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(issuedResetCode.code);
                    setOkMsg(`تم نسخ الرمز (${issuedResetCode.code}) إلى الحافظة ✓`);
                  }}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" /> نسخ الرمز
                </button>
                <button
                  type="button"
                  onClick={() => setIssuedResetCode(null)}
                  className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-start">المستخدم</th>
                  <th className="py-2 px-3 text-start">البريد الإلكتروني</th>
                  <th className="py-2 px-3 text-start">الحالة</th>
                  <th className="py-2 px-3 text-start">تاريخ الطلب</th>
                  <th className="py-2 px-3 text-start">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {resetRequests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      لا توجد طلبات استرجاع كلمات مرور مسجلة حتى الآن.
                    </td>
                  </tr>
                ) : (
                  resetRequests.map((reqItem) => {
                    const isUsed = Boolean(reqItem.used_at);
                    const isExpired = !isUsed && new Date(reqItem.expires_at).getTime() < Date.now();
                    return (
                      <tr key={reqItem.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{reqItem.user_name || '—'}</td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-700">{reqItem.email}</td>
                        <td className="py-2.5 px-3">
                          {isUsed ? (
                            <span className="px-2 py-0.5 rounded border border-slate-200 bg-slate-100 text-slate-600 font-semibold">تم الاستخدام / الاستبدال</span>
                          ) : isExpired ? (
                            <span className="px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 font-semibold">منتهي الصلاحية</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold">بانتظار الاستخدام</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-500">{reqItem.created_at}</td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            disabled={issuingResetId === reqItem.id}
                            onClick={() => void handleIssueResetForRequest(reqItem.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md font-semibold disabled:opacity-60"
                          >
                            <KeyRound className="w-3 h-3 text-cyan-300" />
                            <span>{issuingResetId === reqItem.id ? 'جارٍ الإصدار...' : 'إصدار رمز مؤقت'}</span>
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
      )}

      {/* Granular Permissions Management Modal (Super Admin Only) */}
      {permModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-5 border border-slate-200 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-bold font-display text-slate-950">
                  إدارة صلاحيات الحساب: {permModal.name}
                </h3>
                <p className="text-slate-500 font-mono-num mt-0.5">
                  {permModal.email} · {roleLabels[permModal.admin_role] || permModal.admin_role}
                </p>
              </div>
              <button type="button" onClick={() => setPermModal(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            {err && <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg font-semibold">{err}</div>}

            {/* Quick Bulk Helpers */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPermModal({ ...permModal, perms: allPermKeys })}
                className="px-3 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 rounded-lg font-semibold hover:bg-blue-100"
              >
                منح جميع الصلاحيات
              </button>
              <button
                type="button"
                onClick={() =>
                  setPermModal({
                    ...permModal,
                    perms: roleDefaults[permModal.admin_role] || []
                  })
                }
                className="px-3 py-1.5 bg-slate-100 text-slate-800 border border-slate-200 rounded-lg font-semibold hover:bg-slate-200"
              >
                استعادة افتراضيات الدور
              </button>
              <button
                type="button"
                onClick={() =>
                  setPermModal({
                    ...permModal,
                    perms: permModal.perms.filter(
                      (p) => !p.startsWith('admins') && p !== 'members:create' && p !== 'members:edit' && p !== 'members:delete'
                    )
                  })
                }
                className="px-3 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg font-semibold hover:bg-red-100"
              >
                سحب صلاحيات إضافة/تعديل المستخدمين والمسؤولين
              </button>
            </div>

            {/* Permission Groups Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {permissionGroups.map((group) => {
                const isHighlight = group.id === 'admins_group' || group.id === 'members_group';
                return (
                  <div
                    key={group.id}
                    className={`rounded-xl p-4 border space-y-2.5 ${
                      isHighlight ? 'bg-blue-50/50 border-blue-200' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <h4 className="font-bold text-slate-950 flex items-center justify-between">
                      <span>{group.title_ar}</span>
                      {isHighlight && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-700 text-white">صلاحيات حساسة</span>
                      )}
                    </h4>
                    <div className="space-y-2">
                      {group.items.map((item) => {
                        const checked = permModal.perms.includes(item.key);
                        return (
                          <label
                            key={item.key}
                            className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-3 py-2 cursor-pointer hover:border-blue-400"
                          >
                            <span className="font-medium text-slate-800">{item.label_ar}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePermKey(item.key)}
                              className="w-4 h-4 accent-blue-700"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPermModal(null)}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={savePermissions}
                className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold inline-flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{savingPerms ? 'جارٍ الحفظ...' : 'حفظ واعتماد الصلاحيات'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {pwdEdit && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 border border-slate-200 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold font-display">تغيير كلمة مرور المشرف: {pwdEdit.name}</h3>
              <button type="button" onClick={() => setPwdEdit(null)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErr('');
                try {
                  const res = await apiFetch(`/api/admin/admins/${pwdEdit.user_id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ password: pwdEdit.password })
                  });
                  if (res.ok) {
                    setPwdEdit(null);
                    setOkMsg('تم تحديث كلمة مرور المشرف بنجاح.');
                  } else {
                    setErr(await extractApiError(res, 'تعذر تغيير كلمة المرور'));
                  }
                } catch {
                  setErr('تعذر الاتصال بالخادم');
                }
              }}
              className="space-y-3"
            >
              {err && <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg font-semibold">{err}</div>}
              <input
                required
                type="password"
                minLength={8}
                placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)"
                value={pwdEdit.password}
                onChange={(e) => setPwdEdit({ ...pwdEdit, password: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold">حفظ كلمة المرور</button>
            </form>
          </div>
        </div>
      )}

      {editingAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold font-display">تعديل بيانات المشرف: {editingAdmin.name}</h3>
              <button type="button" onClick={() => setEditingAdmin(null)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErr('');
                try {
                  const res = await apiFetch(`/api/admin/admins/${editingAdmin.user_id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ...editingAdmin,
                      committee_id: editingAdmin.committee_id ? Number(editingAdmin.committee_id) : null,
                      scope_type: isCommitteeRole(editingAdmin.admin_role) ? 'committee' : 'global'
                    })
                  });
                  if (!res.ok) {
                    setErr(await extractApiError(res, 'تعذر حفظ تعديل البيانات'));
                    return;
                  }
                  setEditingAdmin(null);
                  setOkMsg(`تم حفظ تعديلات بيانات المشرف (${editingAdmin.name}) بنجاح ✓`);
                  load();
                } catch {
                  setErr('تعذر الاتصال بالخادم');
                }
              }}
              className="space-y-3"
            >
              {err && <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg font-semibold">{err}</div>}
              <div>
                <label className="block font-semibold mb-1">الاسم بالكامل *</label>
                <input required value={editingAdmin.name} onChange={(e) => setEditingAdmin({ ...editingAdmin, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold mb-1">البريد الإلكتروني *</label>
                <input required type="email" value={editingAdmin.email} onChange={(e) => setEditingAdmin({ ...editingAdmin, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold mb-1">المسمى الوظيفي / اللقب</label>
                <input value={editingAdmin.title_ar} onChange={(e) => setEditingAdmin({ ...editingAdmin, title_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">الدور الرئيسي</label>
                  <select
                    value={editingAdmin.admin_role}
                    disabled={editingAdmin.admin_role === 'super_admin' && !isSuperAdmin}
                    onChange={(e) => setEditingAdmin({ ...editingAdmin, admin_role: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {allowedRoleEntries.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">الحالة</label>
                  <select value={editingAdmin.status} onChange={(e) => setEditingAdmin({ ...editingAdmin, status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="active">نشط</option>
                    <option value="suspended">موقوف</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">اللجنة المرتبطة (لأدوار اللجان)</label>
                <select
                  required={isCommitteeRole(editingAdmin.admin_role)}
                  value={editingAdmin.committee_id}
                  onChange={(e) => setEditingAdmin({ ...editingAdmin, committee_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">نطاق عام على مستوى المبادرة</option>
                  {committees.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                </select>
              </div>
              <button type="submit" className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Save className="w-4 h-4" /> حفظ التعديلات
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const AUDIT_ACTION_LABELS: Record<string, { label: string; cls: string }> = {
  public_application_auto_issued: { label: 'تسجيل تلقائي وإصدار كارنيه', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  public_application_submitted: { label: 'تقديم طلب انضمام جديد', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  archive_member: { label: 'أرشفة عضو', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  restore_member: { label: 'استعادة عضو من الأرشيف', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  archive_application: { label: 'أرشفة طلب انضمام', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  restore_application: { label: 'استعادة طلب انضمام', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  archive_card: { label: 'أرشفة كارنيه', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  restore_card: { label: 'استعادة كارنيه من الأرشيف', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  blocked_hard_delete: { label: 'منع حذف نهائي (حماية السجلات)', cls: 'bg-red-50 text-red-800 border-red-200' },
  restore_missing_member: { label: 'استعادة عضو مفقود برقم محدد', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  cloud_vault_hydrate: { label: 'استعادة ومزامنة من السحابة', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  import_members_xlsx_recovery: { label: 'استيراد أعضاء من Excel/CSV', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  reissue_card: { label: 'إعادة إصدار كارنيه', cls: 'bg-purple-50 text-purple-800 border-purple-200' },
  issue_single_card: { label: 'إصدار كارنيه لعضو', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  application_accepted: { label: 'قبول طلب عضوية', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  application_rejected: { label: 'رفض طلب عضوية', cls: 'bg-red-50 text-red-800 border-red-200' },
  export_members_xlsx: { label: 'تصدير سجل الأعضاء Excel', cls: 'bg-slate-100 text-slate-800 border-slate-200' },
  founder_google_account_activated: { label: 'تفعيل حساب مؤسس عبر جوجل', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  google_verified_password_reset: { label: 'إعادة تعيين كلمة المرور عبر جوجل', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  google_verified_login: { label: 'دخول موثق بحساب جوجل', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  request_password_reset: { label: 'طلب استرجاع كلمة المرور', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  reset_password_with_code: { label: 'استعادة كلمة المرور برمز مؤقت', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  issue_password_reset_code: { label: 'إصدار رمز استعادة مؤقت', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
};

function formatAuditDetails(raw: string): string {
  if (!raw || raw === '{}') return '—';
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return raw;
    return Object.entries(parsed)
      .filter(([, v]) => v !== '' && v !== null && v !== undefined)
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(' · ') || '—';
  } catch {
    return raw;
  }
}

export const AdminAuditLogsTab: React.FC = () => {
  const { liveVersion } = useApp();
  const [logs, setLogs] = useState<any[]>([]);
  const [entityFilter, setEntityFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const load = async (): Promise<boolean> => {
    try {
      const qs = new URLSearchParams();
      if (entityFilter) qs.set('entity_type', entityFilter);
      if (actionFilter) qs.set('action', actionFilter);
      if (search.trim()) qs.set('search', search.trim());
      qs.set('limit', '250');
      const r = await apiFetch(`/api/admin/audit-logs?${qs}`);
      if (!r.ok) {
        setErrorMsg(await extractApiError(r, 'تعذر تحميل سجل النشاط'));
        return false;
      }
      const d = await r.json();
      setLogs(Array.isArray(d) ? d : []);
      setErrorMsg('');
      return true;
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم أثناء تحميل سجل النشاط');
      return false;
    }
  };

  useEffect(() => {
    void load();
  }, [liveVersion, entityFilter, actionFilter]);

  return (
    <div className="space-y-4">
      <AdminSectionSaveBar
        sectionName="سجل النشاط والمراجعة الدائم"
        notice={notice}
        error={errorMsg}
        saveLabel="تحديث السجل"
        onSave={async () => {
          const ok = await load();
          if (ok) {
            setNotice('تم تحديث سجل العمليات بنجاح ✓');
            setTimeout(() => setNotice(''), 3000);
          }
          return ok;
        }}
      />

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-2 text-xs">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void load();
            }
          }}
          placeholder="بحث بالبريد، رقم العضوية، الإجراء، أو التفاصيل..."
          className="px-3 py-2 border border-slate-300 rounded-lg w-64"
        />
        <button
          type="button"
          onClick={() => void load()}
          className="px-3.5 py-2 bg-slate-900 text-white rounded-lg font-semibold"
        >
          بحث
        </button>
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
        >
          <option value="">كل السجلات</option>
          <option value="member">الأعضاء</option>
          <option value="membership_application">طلبات الانضمام</option>
          <option value="membership_card">الكارنيهات</option>
          <option value="system">النظام والاستعادة</option>
          <option value="admin">المشرفون</option>
        </select>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
        >
          <option value="">كل الإجراءات</option>
          <option value="public_application_auto_issued">تسجيل وإصدار تلقائي</option>
          <option value="archive_member">أرشفة عضو</option>
          <option value="restore_member">استعادة عضو</option>
          <option value="archive_application">أرشفة طلب</option>
          <option value="archive_card">أرشفة كارنيه</option>
          <option value="blocked_hard_delete">محاولات حذف محجوبة</option>
          <option value="restore_missing_member">استعادة عضو برقم محدد</option>
          <option value="cloud_vault_hydrate">مزامنة واستعادة سحابية</option>
          <option value="import_members_xlsx_recovery">استيراد Excel/CSV</option>
        </select>
        <span className="ms-auto text-slate-500 font-mono-num">عدد السجلات: {logs.length}</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">الفاعل / البريد</th>
              <th className="py-2.5 px-3 text-start">الإجراء</th>
              <th className="py-2.5 px-3 text-start">الكيان</th>
              <th className="py-2.5 px-3 text-start">التفاصيل</th>
              <th className="py-2.5 px-3 text-start">IP</th>
              <th className="py-2.5 px-3 text-start">التاريخ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  لا توجد سجلات مطابقة لمعايير البحث الحالية.
                </td>
              </tr>
            ) : (
              logs.map((l) => {
                const meta = AUDIT_ACTION_LABELS[l.action];
                const formatted = formatAuditDetails(l.details_json);
                const isExpanded = expandedId === l.id;
                return (
                  <tr key={l.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-2.5 px-3 font-mono-num text-slate-800">{l.admin_email}</td>
                    <td className="py-2.5 px-3">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta?.cls || 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                        {meta?.label || l.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-700">{l.entity_type} #{l.entity_id}</td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-sm">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : l.id)}
                        className={`text-start font-mono-num ${isExpanded ? 'whitespace-normal break-words' : 'truncate block max-w-sm hover:text-blue-700'}`}
                        title="اضغط لعرض التفاصيل كاملة"
                      >
                        {formatted}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-400">{l.ip_address || '—'}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-500 whitespace-nowrap">{l.created_at}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
