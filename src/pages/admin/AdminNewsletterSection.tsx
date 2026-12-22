import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Mail,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users
} from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';

interface NewsletterStats {
  totalSubscribers: number;
  activeSubscribers: number;
  disabledSubscribers: number;
  unsubscribedCount: number;
  totalCampaigns: number;
  totalDeliveries: number;
  totalSent: number;
  totalFailed: number;
}

interface EmailConfigStatus {
  configured: boolean;
  mode: string;
  senderEmail: string;
  senderName: string;
  formattedFrom?: string;
  bulkGuidanceAr?: string;
}

interface SubscriberRow {
  id: number;
  email: string;
  full_name: string;
  status: 'active' | 'disabled' | 'unsubscribed';
  consent_source: string;
  subscribed_at: string;
  unsubscribed_at: string;
  updated_at: string;
}

interface CampaignRow {
  id: number;
  content_key: string;
  content_type: string;
  title_ar: string;
  target_path: string;
  target_url: string;
  total_subscribers: number;
  sent_count: number;
  failed_count: number;
  skipped_count: number;
  status: string;
  transport_provider: string;
  error_summary: string;
  triggered_by: string;
  created_at: string;
  completed_at: string;
}

interface DeliveryRow {
  id: number;
  campaign_id: number;
  subscriber_email: string;
  content_key: string;
  subject: string;
  status: 'sent' | 'failed' | 'pending';
  provider: string;
  error_message: string;
  attempts: number;
  sent_at: string;
  created_at: string;
  campaign_title?: string;
  content_type?: string;
}

const CONTENT_TYPE_LABELS: Record<string, string> = {
  news: 'خبر',
  event: 'فعالية',
  training: 'دورة تدريبية',
  course: 'مساق أكاديمي',
  project: 'مبادرة / مشروع',
  partner: 'شراكة',
  library: 'المكتبة الرقمية',
  announcement: 'إعلان رسمي',
  achievement: 'إنجاز وتكريم',
  volunteering: 'تطوع'
};

const PROVIDER_LABELS: Record<string, string> = {
  gmail_oauth2: 'Gmail API (OAuth2)',
  gmail_smtp: 'Gmail SMTP (App Password)',
  smtp: 'SMTP مخصص',
  resend: 'Resend API',
  brevo: 'Brevo API',
  unconfigured: 'غير مهيأ على الخادم'
};

export const AdminNewsletterSection: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<NewsletterStats>({
    totalSubscribers: 0,
    activeSubscribers: 0,
    disabledSubscribers: 0,
    unsubscribedCount: 0,
    totalCampaigns: 0,
    totalDeliveries: 0,
    totalSent: 0,
    totalFailed: 0
  });
  const [emailConfig, setEmailConfig] = useState<EmailConfigStatus>({
    configured: false,
    mode: 'unconfigured',
    senderEmail: 'generationdigitalsafe@gmail.com',
    senderName: 'مبادرة جيل رقمي آمن'
  });
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);

  const [subSearch, setSubSearch] = useState('');
  const [subFilter, setSubFilter] = useState<'all' | 'active' | 'disabled' | 'unsubscribed'>('all');
  const [activeLogTab, setActiveLogTab] = useState<'campaigns' | 'deliveries'>('deliveries');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'sent' | 'failed'>('all');

  const [notice, setNotice] = useState('');
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [retryingKey, setRetryingKey] = useState<string | null>(null);
  const [testEmail, setTestEmail] = useState('generationdigitalsafe@gmail.com');
  const [sendingTest, setSendingTest] = useState(false);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3500);
  };

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/newsletter/overview');
      if (!res.ok) return;
      const d = await res.json();
      if (d?.stats) setStats(d.stats);
      if (d?.emailConfig) setEmailConfig(d.emailConfig);
      setSubscribers(Array.isArray(d?.subscribers) ? d.subscribers : []);
      setCampaigns(Array.isArray(d?.campaigns) ? d.campaigns : []);
      setDeliveries(Array.isArray(d?.deliveries) ? d.deliveries : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleToggleStatus = async (sub: SubscriberRow) => {
    const nextStatus = sub.status === 'active' ? 'disabled' : 'active';
    const res = await apiFetch(`/api/admin/newsletter/subscribers/${sub.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus })
    });
    if (res.ok) {
      flash(nextStatus === 'active' ? `تم تفعيل اشتراك ${sub.email}` : `تم تعطيل اشتراك ${sub.email}`);
      await loadOverview();
    } else {
      setActionMsg({ ok: false, text: 'تعذر تحديث حالة المشترك.' });
    }
  };

  const handleDeleteSubscriber = async (sub: SubscriberRow) => {
    const res = await apiFetch(`/api/admin/newsletter/subscribers/${sub.id}`, { method: 'DELETE' });
    if (res.ok) {
      flash(`تم حذف المشترك ${sub.email} من قاعدة البيانات.`);
      await loadOverview();
    } else {
      setActionMsg({ ok: false, text: 'تعذر حذف المشترك.' });
    }
  };

  const handleRetryFailed = async (opts?: { campaignId?: number; deliveryId?: number; key?: string }) => {
    const key = opts?.key || 'all';
    setRetryingKey(key);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/retry-failed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaign_id: opts?.campaignId,
          delivery_id: opts?.deliveryId
        })
      });
      const d = await res.json().catch(() => ({}));
      setActionMsg({
        ok: Boolean(res.ok && d.sentCount > 0 && d.failedCount === 0),
        text: d.message || (res.ok ? 'تم تنفيذ إعادة المحاولة.' : 'تعذر إعادة المحاولة.')
      });
      await loadOverview();
    } finally {
      setRetryingKey(null);
    }
  };

  const handleTestDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmail.trim() || sendingTest) return;
    setSendingTest(true);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/test-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient_email: testEmail.trim() })
      });
      const d = await res.json().catch(() => ({}));
      setActionMsg({
        ok: Boolean(d?.ok),
        text: d?.message || d?.error || 'تعذر إرسال رسالة الاختبار.'
      });
    } finally {
      setSendingTest(false);
    }
  };

  const filteredSubscribers = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subscribers.filter((s) => {
      if (subFilter !== 'all' && s.status !== subFilter) return false;
      if (!q) return true;
      return s.email.toLowerCase().includes(q) || (s.full_name || '').toLowerCase().includes(q);
    });
  }, [subscribers, subFilter, subSearch]);

  const filteredDeliveries = useMemo(() => {
    return deliveries.filter((d) => (deliveryFilter === 'all' ? true : d.status === deliveryFilter));
  }, [deliveries, deliveryFilter]);

  return (
    <div className="space-y-6 text-xs">
      <AdminSectionSaveBar
        sectionName="النشرة البريدية والإرسال التلقائي"
        notice={notice}
        onSave={async () => {
          await loadOverview();
          flash('تم تحديث بيانات المشتركين وسجلات الإرسال ✓');
        }}
      />

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span>إجمالي المشتركين</span>
            <Users className="w-4 h-4 text-blue-700" />
          </div>
          <p className="text-2xl font-extrabold text-slate-950 font-mono-num">{stats.totalSubscribers}</p>
          <p className="text-[11px] text-slate-500">
            نشط: <span className="font-mono-num font-bold text-emerald-700">{stats.activeSubscribers}</span> · معطل/ملغى:{' '}
            <span className="font-mono-num font-bold">{stats.disabledSubscribers + stats.unsubscribedCount}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span>حملات النشر التلقائي</span>
            <Mail className="w-4 h-4 text-indigo-700" />
          </div>
          <p className="text-2xl font-extrabold text-slate-950 font-mono-num">{stats.totalCampaigns}</p>
          <p className="text-[11px] text-slate-500">رسالة واحدة عند أول نشر فقط</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span>رسائل مرسلة بنجاح</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 font-mono-num">{stats.totalSent}</p>
          <p className="text-[11px] text-slate-500">بدون تكرار لنفس المحتوى</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span>رسائل فاشلة</span>
            <AlertTriangle className={`w-4 h-4 ${stats.totalFailed > 0 ? 'text-rose-600' : 'text-slate-400'}`} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className={`text-2xl font-extrabold font-mono-num ${stats.totalFailed > 0 ? 'text-rose-700' : 'text-slate-950'}`}>
              {stats.totalFailed}
            </p>
            {stats.totalFailed > 0 && (
              <button
                type="button"
                disabled={retryingKey !== null}
                onClick={() => handleRetryFailed({ key: 'all' })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-[11px] disabled:opacity-50 whitespace-nowrap"
              >
                <RotateCw className={`w-3.5 h-3.5 ${retryingKey === 'all' ? 'animate-spin' : ''}`} />
                <span>إعادة محاولة الكل</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Official Sender & Server Transport Configuration Status */}
      <div
        className={`rounded-2xl border p-5 space-y-4 ${
          emailConfig.configured ? 'bg-emerald-50/70 border-emerald-200' : 'bg-amber-50/80 border-amber-200'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2">
              {emailConfig.configured ? (
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
              )}
              <h3 className="text-sm font-bold text-slate-950 font-display">
                البريد الرسمي للإرسال: {emailConfig.senderName}{' '}
                <span className="font-mono-num text-blue-800" dir="ltr">
                  &lt;{emailConfig.senderEmail}&gt;
                </span>
              </h3>
            </div>
            <p className="text-slate-700 leading-relaxed">
              <strong>الوسيلة النشطة على الخادم:</strong>{' '}
              <span className="font-semibold">{PROVIDER_LABELS[emailConfig.mode] || emailConfig.mode}</span>
              {emailConfig.configured ? (
                <span> — جميع مفاتيح الاتصال محفوظة على الخادم فقط ولا تُكشف للواجهة الأمامية.</span>
              ) : (
                <span>
                  {' '}
                  — لم تُضبط بيانات الاعتماد البريدية في متغيرات بيئة الخادم بعد؛ عند نشر أي محتوى الآن يتم تسجيل الحملة
                  وحفظ الرسائل المعلقة كـ «فاشلة» لإعادة إرسالها فور ضبط <span className="font-mono-num">GMAIL_APP_PASSWORD</span> أو{' '}
                  <span className="font-mono-num">GMAIL_REFRESH_TOKEN</span> أو مزود موثوق مثل <span className="font-mono-num">BREVO_API_KEY</span>.
                </span>
              )}
            </p>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              <strong>توصية الإرسال الجماعي الموثوق:</strong> يفرض Gmail العادي حدًا يوميًا للإرسال عبر SMTP، لذلك يُوصى بالإرسال عبر{' '}
              <strong>Brevo API</strong> (<span className="font-mono-num">BREVO_API_KEY</span>) بعد توثيق المرسل{' '}
              <span className="font-mono-num">generationdigitalsafe@gmail.com</span> داخل لوحة Brevo، أو تعيين{' '}
              <span className="font-mono-num">BREVO_SENDER_EMAIL</span> لعنوان موثق مع بقاء الردود على البريد الرسمي.
            </p>
          </div>

          <form onSubmit={handleTestDispatch} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2 shrink-0 w-full lg:w-80">
            <label htmlFor="admin-nl-test-email" className="block font-bold text-slate-900">
              اختبار الإرسال الفعلي من الخادم
            </label>
            <div className="flex gap-2">
              <input
                id="admin-nl-test-email"
                type="email"
                dir="ltr"
                required
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
              <button
                type="submit"
                disabled={sendingTest}
                className="inline-flex items-center gap-1 px-3 py-2 bg-[#0a192f] hover:bg-slate-800 text-white font-semibold rounded-lg disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingTest ? 'جارٍ الإرسال...' : 'اختبار'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {actionMsg && (
        <div
          className={`p-4 rounded-xl border font-semibold ${
            actionMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {/* Subscribers List */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-950 font-display">
              قائمة المشتركين في النشرة البريدية ({filteredSubscribers.length})
            </h3>
            <p className="text-slate-500">إدارة التفعيل والتعطيل والحذف مع منع تسجيل نفس البريد مرتين.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="بحث بالبريد أو الاسم..."
                className="ps-8 pe-3 py-2 border border-slate-300 rounded-xl w-52"
              />
            </div>
            <select
              aria-label="تصفية المشتركين حسب الحالة"
              value={subFilter}
              onChange={(e) => setSubFilter(e.target.value as any)}
              className="px-3 py-2 border border-slate-300 rounded-xl bg-white"
            >
              <option value="all">كل الحالات</option>
              <option value="active">نشط فقط</option>
              <option value="disabled">معطل إداريًا</option>
              <option value="unsubscribed">ألغى الاشتراك</option>
            </select>
            <button
              type="button"
              onClick={loadOverview}
              className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700"
              title="تحديث القائمة"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center text-slate-500">جارٍ تحميل البيانات...</p>
        ) : filteredSubscribers.length === 0 ? (
          <p className="py-8 text-center text-slate-500">لا يوجد مشتركون مطابقون حاليًا.</p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-start border-collapse">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold text-start">البريد الإلكتروني</th>
                  <th className="py-3 px-4 font-semibold text-start">الاسم</th>
                  <th className="py-3 px-4 font-semibold text-start">الحالة</th>
                  <th className="py-3 px-4 font-semibold text-start">المصدر</th>
                  <th className="py-3 px-4 font-semibold text-start">تاريخ الاشتراك</th>
                  <th className="py-3 px-4 font-semibold text-end">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubscribers.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num font-semibold text-slate-900" dir="ltr">
                      {sub.email}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{sub.full_name || '—'}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold ${
                          sub.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700'
                            : sub.status === 'disabled'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {sub.status === 'active' ? 'نشط' : sub.status === 'disabled' ? 'معطل' : 'ألغى الاشتراك'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-slate-500">{sub.consent_source || 'website'}</td>
                    <td className="py-3 px-4 font-mono-num text-slate-500">{String(sub.subscribed_at || '').slice(0, 16)}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(sub)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold ${
                            sub.status === 'active'
                              ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                              : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {sub.status === 'active' ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          <span>{sub.status === 'active' ? 'تعطيل' : 'تفعيل'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSubscriber(sub)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                          title="حذف المشترك نهائيًا"
                        >
                          <Trash2 className="w-4 h-4" />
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

      {/* Campaigns & Delivery Logs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveLogTab('deliveries')}
              className={`px-3.5 py-2 rounded-xl font-bold transition-colors ${
                activeLogTab === 'deliveries' ? 'bg-[#0a192f] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              سجل الرسائل التفصيلي ({deliveries.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveLogTab('campaigns')}
              className={`px-3.5 py-2 rounded-xl font-bold transition-colors ${
                activeLogTab === 'campaigns' ? 'bg-[#0a192f] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              سجل حملات النشر التلقائي ({campaigns.length})
            </button>
          </div>

          {activeLogTab === 'deliveries' && (
            <select
              aria-label="تصفية سجل الرسائل"
              value={deliveryFilter}
              onChange={(e) => setDeliveryFilter(e.target.value as any)}
              className="px-3 py-2 border border-slate-300 rounded-xl bg-white"
            >
              <option value="all">كل حالات الإرسال</option>
              <option value="sent">الناجحة فقط</option>
              <option value="failed">الفاشلة فقط</option>
            </select>
          )}
        </div>

        {activeLogTab === 'deliveries' ? (
          filteredDeliveries.length === 0 ? (
            <p className="py-8 text-center text-slate-500">لا توجد رسائل مسجلة في السجل حتى الآن.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-start border-collapse">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold text-start">المستلم</th>
                    <th className="py-3 px-4 font-semibold text-start">العنوان / المحتوى</th>
                    <th className="py-3 px-4 font-semibold text-start">الحالة</th>
                    <th className="py-3 px-4 font-semibold text-start">المزود والمحاولات</th>
                    <th className="py-3 px-4 font-semibold text-start">التفاصيل / الخطأ</th>
                    <th className="py-3 px-4 font-semibold text-end">إعادة المحاولة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDeliveries.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num text-slate-900" dir="ltr">
                        {d.subscriber_email}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900 line-clamp-1">{d.campaign_title || d.subject}</p>
                        <p className="text-[11px] font-mono-num text-slate-500">{d.content_key}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-semibold ${
                            d.status === 'sent'
                              ? 'bg-emerald-50 text-emerald-700'
                              : d.status === 'failed'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {d.status === 'sent' ? 'تم الإرسال' : d.status === 'failed' ? 'فشل' : 'معلق'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono-num text-slate-600">
                        {d.provider} ({d.attempts})
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-xs">
                        {d.status === 'sent' ? (
                          <span className="font-mono-num text-emerald-700">{String(d.sent_at || d.created_at).slice(0, 16)}</span>
                        ) : (
                          <span className="text-rose-700 line-clamp-2">{d.error_message || '—'}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-end">
                        {d.status === 'failed' ? (
                          <button
                            type="button"
                            disabled={retryingKey !== null}
                            onClick={() => handleRetryFailed({ deliveryId: d.id, key: `del-${d.id}` })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-semibold disabled:opacity-50"
                          >
                            <RotateCw className={`w-3 h-3 ${retryingKey === `del-${d.id}` ? 'animate-spin' : ''}`} />
                            <span>إعادة</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : campaigns.length === 0 ? (
          <p className="py-8 text-center text-slate-500">لم تُطلق أي حملات نشر تلقائي بعد.</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {campaigns.map((c) => (
              <div key={c.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                      {CONTENT_TYPE_LABELS[c.content_type] || c.content_type}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        c.status === 'sent'
                          ? 'bg-emerald-50 text-emerald-700'
                          : c.status === 'partial'
                            ? 'bg-amber-50 text-amber-800'
                            : c.status === 'no_recipients'
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {c.status}
                    </span>
                    <span className="font-mono-num text-slate-400">{String(c.created_at || '').slice(0, 16)}</span>
                  </div>
                  <p className="font-bold text-sm text-slate-950 truncate">{c.title_ar}</p>
                  <p className="text-slate-500 font-mono-num">
                    المستهدفون: {c.total_subscribers} · تم الإرسال: {c.sent_count} · فشل: {c.failed_count} · تخطي:{' '}
                    {c.skipped_count}
                  </p>
                  {c.error_summary && <p className="text-rose-700">{c.error_summary}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {c.target_url && (
                    <a
                      href={c.target_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold"
                    >
                      <span>عرض الرابط</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {c.failed_count > 0 && (
                    <button
                      type="button"
                      disabled={retryingKey !== null}
                      onClick={() => handleRetryFailed({ campaignId: c.id, key: `camp-${c.id}` })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${retryingKey === `camp-${c.id}` ? 'animate-spin' : ''}`} />
                      <span>إعادة الفاشلة ({c.failed_count})</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
