import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Megaphone,
  MessageCircle,
  Send,
  Trash2,
  Upload,
  Users
} from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { useApp } from '../../context/AppContext';
import { uploadAdminFile } from './adminHelpers';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import type { AdminNotificationItem, SiteUpdateItem, WhatsappStatusInfo } from '../../types';

const REF_TYPE_LABELS: Record<string, { label: string; cls: string }> = {
  application: { label: 'طلب انضمام', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  partnership_request: { label: 'طلب شراكة', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  cooperation_request: { label: 'طلب تعاون', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  volunteer_request: { label: 'طلب تطوع', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  contact_message: { label: 'رسالة تواصل', cls: 'bg-slate-100 text-slate-700 border-slate-300' }
};

export const AdminNotificationsBell: React.FC<{ onJump: (tab: string) => void }> = ({ onJump }) => {
  const { liveVersion } = useApp();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AdminNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/notifications');
      if (!res.ok) return;
      const d = await res.json();
      setItems(Array.isArray(d?.items) ? d.items : []);
      setUnreadCount(Number(d?.unreadCount || 0));
    } catch {
      // ignore network glitches
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, liveVersion]);

  const markRead = async (item: AdminNotificationItem) => {
    if (Number(item.is_read) === 0) {
      await apiFetch(`/api/admin/notifications/${item.id}/read`, { method: 'PATCH' });
      await load();
    }
    setOpen(false);
    if (item.link_tab) {
      onJump(item.link_tab);
    } else if (item.ref_type === 'application') {
      onJump('applications');
    } else {
      onJump('contacts');
    }
  };

  const markAllRead = async () => {
    await apiFetch('/api/admin/notifications/read-all', { method: 'POST' });
    await load();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="الإشعارات الإدارية الخاصة"
        className="relative inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-blue-400 text-slate-800 text-xs font-bold shadow-sm transition-colors"
      >
        <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-blue-700' : 'text-slate-500'}`} />
        <span className="hidden sm:inline">الإشعارات الإدارية</span>
        {unreadCount > 0 && (
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-mono-num flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute end-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3 bg-[#0a192f] text-white flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold">تنبيهات الإدارة الخاصة (RBAC)</p>
              <p className="text-[11px] text-cyan-300">طلبات الانضمام، الشراكات، التطوع، والتواصل</p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>قراءة الكل</span>
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">لا توجد إشعارات إدارية حاليًا.</p>
            ) : (
              items.map((item) => {
                const badge = REF_TYPE_LABELS[item.ref_type] || REF_TYPE_LABELS.contact_message;
                const isUnread = Number(item.is_read) === 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => markRead(item)}
                    className={`w-full text-start p-3.5 hover:bg-slate-50 transition-colors flex flex-col gap-1 ${
                      isUnread ? 'bg-blue-50/50' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono-num">
                        {String(item.created_at || '').slice(0, 16)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isUnread && <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />}
                      <p className="text-xs font-bold text-slate-950 truncate">{item.title}</p>
                    </div>
                    {item.body && <p className="text-[11px] text-slate-600 line-clamp-2">{item.body}</p>}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminUpdatesWhatsappTab: React.FC = () => {
  const { refreshBootstrap } = useApp();
  const [items, setItems] = useState<SiteUpdateItem[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [subscribers, setSubscribers] = useState<any[]>([]);
  const [waStatus, setWaStatus] = useState<WhatsappStatusInfo>({
    configured: false,
    hasToken: false,
    hasPhoneNumberId: false,
    apiVersion: 'v21.0'
  });
  const [notice, setNotice] = useState('');
  const [dispatchNotice, setDispatchNotice] = useState<{ ok?: boolean; msg: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    update_type: 'announcement',
    badge_ar: '',
    title_ar: '',
    summary_ar: '',
    target_url: '/news-and-events',
    image_url: '',
    send_whatsapp: false
  });

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const load = useCallback(async () => {
    const [updRes, subRes] = await Promise.all([
      apiFetch('/api/admin/updates'),
      apiFetch('/api/admin/whatsapp/subscribers').catch(() => null)
    ]);
    if (updRes.ok) {
      const d = await updRes.json();
      setItems(Array.isArray(d?.items) ? d.items : []);
      setLogs(Array.isArray(d?.logs) ? d.logs : []);
      if (d?.whatsappStatus) setWaStatus(d.whatsappStatus);
    }
    if (subRes && subRes.ok) {
      const subs = await subRes.json();
      setSubscribers(Array.isArray(subs) ? subs : []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title_ar.trim()) return;
    setSubmitting(true);
    setDispatchNotice(null);
    try {
      const res = await apiFetch('/api/admin/updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const d = await res.json();
      if (!res.ok) {
        flash(d.error || 'تعذر نشر التحديث');
      } else {
        setForm({
          update_type: 'announcement',
          badge_ar: '',
          title_ar: '',
          summary_ar: '',
          target_url: '/news-and-events',
          image_url: '',
          send_whatsapp: false
        });
        flash('تم نشر التحديث المباشر في الرئيسية ونافذة «تابع جديد المبادرة» بنجاح ✓');
        if (d.whatsappDispatch) {
          setDispatchNotice({
            ok: d.whatsappDispatch.status === 'sent',
            msg: d.whatsappDispatch.message || 'تم تسجيل محاولة الإرسال'
          });
        }
        await load();
        await refreshBootstrap();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePublish = async (item: SiteUpdateItem) => {
    await apiFetch(`/api/admin/updates/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_published: Number(item.is_published) === 1 ? 0 : 1 })
    });
    flash('تم تحديث حالة الظهور بنجاح ✓');
    await load();
    await refreshBootstrap();
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/admin/updates/${id}`, { method: 'DELETE' });
    flash('تم حذف التحديث بنجاح ✓');
    await load();
    await refreshBootstrap();
  };

  const handleSendWhatsapp = async (updateId: number) => {
    setDispatchNotice(null);
    const res = await apiFetch(`/api/admin/updates/${updateId}/send-whatsapp`, { method: 'POST' });
    const d = await res.json();
    setDispatchNotice({
      ok: d.status === 'sent',
      msg: d.message || (res.ok ? 'تمت العملية' : 'تعذر الإرسال')
    });
    await load();
  };

  const activeSubs = subscribers.filter((s) => Number(s.is_active) === 1);

  return (
    <div className="space-y-6">
      <AdminSectionSaveBar
        sectionName="التحديثات المباشرة و WhatsApp Cloud API"
        notice={notice}
        onSave={async () => {
          await load();
          flash('تمت مزامنة التحديثات وسجلات واتساب بنجاح ✓');
        }}
      />

      {/* Real WhatsApp Business Cloud API Status Card */}
      <div
        className={`rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          waStatus.configured
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-amber-50/80 border-amber-200'
        }`}
      >
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center gap-2">
            {waStatus.configured ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
            )}
            <h3 className="text-sm font-bold text-slate-950 font-display">
              حالة الربط مع Meta WhatsApp Business Cloud API ({waStatus.apiVersion})
            </h3>
          </div>
          {waStatus.configured ? (
            <p className="text-emerald-900">
              الربط مفعل على الخادم (Phone ID: <span className="font-mono-num">{waStatus.phoneNumberIdMasked}</span>) وجاهز لإرسال التنبيهات الرسمية للمشتركين الموافقين.
            </p>
          ) : (
            <p className="text-amber-950 leading-relaxed">
              <strong>غير مهيأ حاليًا على الخادم:</strong> أزرار المشاركة الفورية عبر WhatsApp تعمل مباشرة للزوار، بينما يتطلب الإرسال التلقائي الجماعي تعيين متغيرات البيئة <span className="font-mono-num">WHATSAPP_CLOUD_ACCESS_TOKEN</span> و <span className="font-mono-num">WHATSAPP_PHONE_NUMBER_ID</span> في إعدادات الخادم. لا يتم ادّعاء إرسال وهمي عند غيابها.
            </p>
          )}
        </div>
        <div className="flex items-center gap-4 shrink-0 text-xs bg-white border border-slate-200 rounded-xl px-4 py-3">
          <Users className="w-4 h-4 text-emerald-700" />
          <div>
            <p className="text-slate-500">المشتركون الموافقون (Opt-in)</p>
            <p className="text-base font-extrabold text-slate-950 font-mono-num">{activeSubs.length}</p>
          </div>
        </div>
      </div>

      {dispatchNotice && (
        <div
          className={`p-4 rounded-xl border text-xs font-semibold ${
            dispatchNotice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          {dispatchNotice.msg}
        </div>
      )}

      {/* Composer for Manual Announcements / Achievements / Volunteering */}
      <form onSubmit={handlePublish} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Megaphone className="w-4 h-4 text-blue-700" />
          <h3 className="text-base font-bold text-slate-950 font-display">
            نشر إعلان رسمي / إنجاز وتكريم / فتح باب تطوع في التحديثات المباشرة
          </h3>
        </div>
        <p className="text-slate-500">
          ملاحظة: الأخبار، الفعاليات، الدورات التدريبية، الشركاء، اللجان، والمكتبة الرقمية تُضاف تلقائيًا لجدول التحديثات المباشرة بمجرد نشرها من أقسامها، وهذه اللوحة لنشر الإعلانات والتكريمات والتحديثات الفورية وإدارة البث.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block font-semibold mb-1">تصنيف التحديث</label>
            <select
              value={form.update_type}
              onChange={(e) => setForm({ ...form, update_type: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
            >
              <option value="announcement">إعلان رسمي</option>
              <option value="achievement">إنجاز وتكريم</option>
              <option value="volunteering">فتح باب التطوع / الانضمام</option>
              <option value="news">خبر عاجل</option>
              <option value="event">فعالية</option>
              <option value="training">دورة تدريبية</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">شارة العرض (اختياري)</label>
            <input
              placeholder="مثال: بيان هام / تكريم / تطوع"
              value={form.badge_ar}
              onChange={(e) => setForm({ ...form, badge_ar: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">رابط التفاصيل عند الضغط</label>
            <input
              dir="ltr"
              placeholder="/news-and-events or /join"
              value={form.target_url}
              onChange={(e) => setForm({ ...form, target_url: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-semibold mb-1">عنوان التحديث *</label>
            <input
              required
              placeholder="اكتب عنوان الإعلان أو الإنجاز الرسمي..."
              value={form.title_ar}
              onChange={(e) => setForm({ ...form, title_ar: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">صورة مرفقة (اختياري)</label>
            <label className="flex items-center justify-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50">
              <Upload className="w-4 h-4 text-blue-700" />
              <span>{form.image_url ? 'تم رفع الصورة ✓' : 'رفع صورة التحديث'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setForm({ ...form, image_url: await uploadAdminFile(f, 'images') });
                }}
              />
            </label>
          </div>
          <div className="md:col-span-3">
            <label className="block font-semibold mb-1">الوصف المختصر</label>
            <textarea
              rows={2}
              placeholder="ملخص واضح يظهر في الصفحة الرئيسية ونافذة «تابع جديد المبادرة»..."
              value={form.summary_ar}
              onChange={(e) => setForm({ ...form, summary_ar: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-semibold">
            <input
              type="checkbox"
              checked={form.send_whatsapp}
              onChange={(e) => setForm({ ...form, send_whatsapp: e.target.checked })}
            />
            <span>محاولة إرسال تنبيه للمشتركين عبر WhatsApp Cloud API فور النشر</span>
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'جارٍ النشر...' : 'نشر في التحديثات المباشرة'}</span>
          </button>
        </div>
      </form>

      {/* Published Feed Management */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
        <h3 className="text-base font-bold text-slate-950 font-display">
          سجل التحديثات المنشورة ({items.length})
        </h3>
        <div className="divide-y divide-slate-100">
          {items.length === 0 ? (
            <p className="py-6 text-center text-slate-500">لا توجد تحديثات منشورة بعد</p>
          ) : (
            items.map((item) => (
              <div key={item.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                      {item.badge_ar}
                    </span>
                    <span className="font-mono-num text-slate-400">{String(item.published_at || '').slice(0, 16)}</span>
                    <span className={`font-bold ${Number(item.is_published) === 1 ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {Number(item.is_published) === 1 ? 'منشور بالموقع' : 'مخفي'}
                    </span>
                  </div>
                  <p className="font-bold text-sm text-slate-950 truncate">{item.title_ar}</p>
                  {item.summary_ar && <p className="text-slate-600 line-clamp-1">{item.summary_ar}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSendWhatsapp(item.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold"
                    title="إرسال للمشتركين عبر WhatsApp Cloud API"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>بث واتساب</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(item)}
                    className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                    title={Number(item.is_published) === 1 ? 'إخفاء من العرض' : 'إظهار بالموقع'}
                  >
                    {Number(item.is_published) === 1 ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
                    title="حذف التحديث"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Dispatch Logs & Subscribers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-950 font-display">
            المشتركون في تنبيهات واتساب ({subscribers.length})
          </h3>
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {subscribers.length === 0 ? (
              <p className="py-6 text-center text-slate-500">لا يوجد مشتركون مسجلون بعد.</p>
            ) : (
              subscribers.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">{s.full_name}</p>
                    <p className="font-mono-num text-slate-500" dir="ltr">+{s.phone}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded font-semibold ${Number(s.is_active) === 1 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {Number(s.is_active) === 1 ? 'نشط' : 'ملغى'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-950 font-display">
            سجل محاولات الإرسال عبر WhatsApp Cloud API ({logs.length})
          </h3>
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {logs.length === 0 ? (
              <p className="py-6 text-center text-slate-500">لا توجد عمليات بث مسجلة بعد.</p>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">{l.update_title || `#${l.update_id}`}</span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        l.status === 'sent'
                          ? 'bg-emerald-50 text-emerald-700'
                          : l.status === 'unconfigured'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {l.status}
                    </span>
                  </div>
                  <p className="text-slate-500 font-mono-num">
                    الهدف: {l.recipient_count} · تم: {l.sent_count} · فشل: {l.failed_count}
                  </p>
                  {l.error_message && <p className="text-rose-700">{l.error_message}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
