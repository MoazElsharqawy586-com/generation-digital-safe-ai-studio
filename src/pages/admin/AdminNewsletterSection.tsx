import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Code2,
  Copy,
  Edit3,
  Eye,
  FilePlus2,
  FolderKanban,
  Image as ImageIcon,
  Link2,
  ListChecks,
  Mail,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Webhook,
  X
} from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import { uploadAdminFile } from './adminHelpers';

type SubSectionId =
  | 'overview'
  | 'compose'
  | 'subscribers'
  | 'lists'
  | 'auto_publish'
  | 'campaigns'
  | 'reports'
  | 'settings';

interface NewsletterStats {
  totalSubscribers: number;
  activeSubscribers: number;
  disabledSubscribers: number;
  unsubscribedCount: number;
  totalCampaigns: number;
  scheduledCampaigns: number;
  draftCampaigns: number;
  totalDeliveries: number;
  totalSent: number;
  totalFailed: number;
  totalDelivered: number;
  totalBounced: number;
  totalOpened: number;
  totalClicked: number;
  openRate: number;
  clickRate: number;
}

interface ResendDomainInfo {
  id: string;
  name: string;
  status: string;
  region: string;
}

interface ResendStatusSnapshot {
  sdk: string;
  apiKeyConfigured: boolean;
  connected: boolean;
  permissionScope?: 'full_access' | 'sending_only' | 'unconfigured';
  domains: ResendDomainInfo[];
  hasVerifiedDomain: boolean;
  verifiedDomainName: string;
  effectiveFromEmail: string;
  effectiveFromName: string;
  formattedFrom: string;
  replyToEmail: string;
  usingSandboxSender: boolean;
  errorMessage: string;
}

interface BrevoStatusSnapshot {
  sdk: string;
  apiKeyConfigured: boolean;
  connected: boolean;
  accountEmail: string;
  companyName: string;
  planType: string;
  remainingCredits: number | null;
  senders: { id: number; name: string; email: string; active: boolean }[];
  configuredSenderEmail: string;
  configuredSenderName: string;
  verifiedSenderAvailable: boolean;
  configuredSenderVerified: boolean;
  listsCount: number;
  errorMessage: string;
}

interface PublishedNewsChoice {
  id: number;
  title_ar: string;
  slug: string;
  created_at: string;
}

interface GmailSmtpStatusSnapshot {
  library: 'nodemailer';
  host: string;
  port: number;
  encryption: 'STARTTLS' | 'SSL/TLS';
  user: string;
  fromFormatted: string;
  passwordConfigured: boolean;
  ready: boolean;
  errorMessage: string;
}

interface NewsletterSettings {
  provider: 'auto' | 'gmail_smtp' | 'resend' | 'brevo';
  autoPublishEnabled: boolean;
  autoNewsEnabled: boolean;
  autoEventsEnabled: boolean;
  autoListSlug: string;
  senderName: string;
  senderEmail: string;
}

interface NewsletterListRow {
  id: number;
  slug: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  brevo_list_id: number | null;
  brevo_folder_id: number | null;
  is_system: number;
  is_public: number;
  is_active: number;
  subscriber_count: number;
}

interface SubscriberRow {
  id: number;
  email: string;
  full_name: string;
  list_slugs: string[];
  status: 'active' | 'disabled' | 'unsubscribed';
  consent_source: string;
  brevo_contact_id: string;
  last_synced_at: string;
  bounce_count: number;
  last_event_type: string;
  subscribed_at: string;
  unsubscribed_at: string;
}

interface CampaignRow {
  id: number;
  content_key: string;
  content_type: string;
  campaign_mode: 'auto' | 'manual';
  title_ar: string;
  subject: string;
  preview_text: string;
  html_content: string;
  summary_ar: string;
  image_url: string;
  target_path: string;
  target_url: string;
  list_slugs: string[];
  brevo_campaign_id: number | null;
  scheduled_at: string;
  total_subscribers: number;
  sent_count: number;
  failed_count: number;
  skipped_count: number;
  delivered_count: number;
  bounced_count: number;
  opened_count: number;
  clicked_count: number;
  unsubscribed_count: number;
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
  delivered_at: string;
  opened_at: string;
  clicked_at: string;
  bounced_at: string;
  unsubscribed_at: string;
  last_webhook_event: string;
  created_at: string;
  campaign_title?: string;
}

interface WebhookEventRow {
  id: number;
  event_type: string;
  email: string;
  brevo_message_id: string;
  campaign_id: number | null;
  subject: string;
  reason: string;
  link_url: string;
  event_at: string;
  created_at: string;
}

const SUB_TABS: { id: SubSectionId; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'overview', label: 'نظرة عامة', icon: BarChart3 },
  { id: 'compose', label: 'إنشاء نشرة بريدية', icon: FilePlus2 },
  { id: 'subscribers', label: 'إدارة المشتركين', icon: Users },
  { id: 'lists', label: 'القوائم البريدية', icon: ListChecks },
  { id: 'auto_publish', label: 'النشر التلقائي', icon: Sparkles },
  { id: 'campaigns', label: 'الحملات السابقة', icon: FolderKanban },
  { id: 'reports', label: 'تقارير الإرسال', icon: Activity },
  { id: 'settings', label: 'إعدادات البريد (SMTP / Resend / Brevo)', icon: Settings }
];

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  sent: { label: 'تم الإرسال', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  scheduled: { label: 'مجدولة', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  pending: { label: 'مجدولة بالسحابة', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  draft: { label: 'مسودة', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  sending: { label: 'جاري الإرسال', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  partial: { label: 'مكتمل جزئيًا', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  failed: { label: 'فشل الإرسال', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  unconfigured: { label: 'مزود البريد غير مهيأ', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
  no_subscribers: { label: 'بدون مشتركين', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
};

export const AdminNewsletterSection: React.FC = () => {
  const [subTab, setSubTab] = useState<SubSectionId>('overview');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<NewsletterStats>({
    totalSubscribers: 0,
    activeSubscribers: 0,
    disabledSubscribers: 0,
    unsubscribedCount: 0,
    totalCampaigns: 0,
    scheduledCampaigns: 0,
    draftCampaigns: 0,
    totalDeliveries: 0,
    totalSent: 0,
    totalFailed: 0,
    totalDelivered: 0,
    totalBounced: 0,
    totalOpened: 0,
    totalClicked: 0,
    openRate: 0,
    clickRate: 0
  });
  const [gmailSmtpStatus, setGmailSmtpStatus] = useState<GmailSmtpStatusSnapshot | null>(null);
  const [verifyingSmtp, setVerifyingSmtp] = useState(false);
  const [smtpVerifyResult, setSmtpVerifyResult] = useState<{ ok: boolean; message: string; latencyMs?: number } | null>(null);
  const [smtpTestEmail, setSmtpTestEmail] = useState('generationdigitalsafe@gmail.com');
  const [sendingSmtpTest, setSendingSmtpTest] = useState(false);
  const [resendStatus, setResendStatus] = useState<ResendStatusSnapshot | null>(null);
  const [brevoStatus, setBrevoStatus] = useState<BrevoStatusSnapshot | null>(null);
  const [resendWebhookTokenProtected, setResendWebhookTokenProtected] = useState(false);
  const [webhookTokenProtected, setWebhookTokenProtected] = useState(false);
  const [settings, setSettings] = useState<NewsletterSettings>({
    provider: 'auto',
    autoPublishEnabled: true,
    autoNewsEnabled: true,
    autoEventsEnabled: true,
    autoListSlug: 'gds-newsletter',
    senderName: 'مبادرة جيل رقمي آمن',
    senderEmail: 'generationdigitalsafe@gmail.com'
  });
  const [lists, setLists] = useState<NewsletterListRow[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEventRow[]>([]);
  const [publishedNewsChoices, setPublishedNewsChoices] = useState<PublishedNewsChoice[]>([]);
  const [testNewsEmail, setTestNewsEmail] = useState('generationdigitalsafe@gmail.com');
  const [testNewsId, setTestNewsId] = useState<string>('');
  const [sendingTestNews, setSendingTestNews] = useState(false);

  const [notice, setNotice] = useState('');
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Composer State
  const [editingCampaignId, setEditingCampaignId] = useState<number | null>(null);
  const [compTitle, setCompTitle] = useState('');
  const [compSubject, setCompSubject] = useState('');
  const [compPreheader, setCompPreheader] = useState('');
  const [compHtml, setCompHtml] = useState(
    '<h2>أهلًا بكم في نشرة مبادرة جيل رقمي آمن</h2>\n<p>يسرنا مشاركتكم أحدث المستجدات والبرامج التدريبية وورش العمل في مجال الأمن الرقمي والذكاء الاصطناعي.</p>\n<ul>\n  <li>تحديثات البرامج التدريبية القادمة.</li>\n  <li>فعاليات التوعية بالمدارس والجامعات.</li>\n</ul>'
  );
  const [compBanner, setCompBanner] = useState('');
  const [compCtaText, setCompCtaText] = useState('استكشف البرامج والأنشطة');
  const [compCtaUrl, setCompCtaUrl] = useState('/news-and-events');
  const [compIncludeLogo, setCompIncludeLogo] = useState(true);
  const [compListSlugs, setCompListSlugs] = useState<string[]>(['gds-newsletter']);
  const [compScheduledAt, setCompScheduledAt] = useState('');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [compTestEmail, setCompTestEmail] = useState('generationdigitalsafe@gmail.com');
  const [sendingTest, setSendingTest] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [confirmSendModal, setConfirmSendModal] = useState(false);
  const [dispatchingCampaign, setDispatchingCampaign] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Subscribers Filter & Add Form
  const [subSearch, setSubSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | 'active' | 'disabled' | 'unsubscribed'>('all');
  const [subListFilter, setSubListFilter] = useState<string>('all');
  const [newSubEmail, setNewSubEmail] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubLists, setNewSubLists] = useState<string[]>(['gds-newsletter']);
  const [syncingSubscribers, setSyncingSubscribers] = useState(false);

  // Mailing List Add Form
  const [newListNameAr, setNewListNameAr] = useState('');
  const [newListNameEn, setNewListNameEn] = useState('');
  const [newListDesc, setNewListDesc] = useState('');
  const [newListPublic, setNewListPublic] = useState(true);
  const [syncingLists, setSyncingLists] = useState(false);

  // Campaigns & Reports State
  const [campFilter, setCampFilter] = useState<'all' | 'manual' | 'auto' | 'scheduled'>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'sent' | 'failed'>('all');
  const [retryingKey, setRetryingKey] = useState<string | null>(null);
  const [inspectPreviewHtml, setInspectPreviewHtml] = useState<{ title: string; html: string } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3500);
  };

  const loadOverview = useCallback(async (live = true) => {
    try {
      const res = await apiFetch(`/api/admin/newsletter/overview?live=${live ? '1' : '0'}`);
      if (!res.ok) return;
      const d = await res.json();
      if (d?.stats) setStats(d.stats);
      if (d?.gmailSmtpStatus) setGmailSmtpStatus(d.gmailSmtpStatus);
      if (d?.resendStatus) setResendStatus(d.resendStatus);
      if (d?.brevoStatus) setBrevoStatus(d.brevoStatus);
      setResendWebhookTokenProtected(Boolean(d?.resendWebhookTokenProtected));
      setWebhookTokenProtected(Boolean(d?.webhookTokenProtected));
      if (d?.settings) setSettings({ provider: 'auto', ...d.settings });
      setLists(Array.isArray(d?.lists) ? d.lists : []);
      setSubscribers(Array.isArray(d?.subscribers) ? d.subscribers : []);
      setCampaigns(Array.isArray(d?.campaigns) ? d.campaigns : []);
      setDeliveries(Array.isArray(d?.deliveries) ? d.deliveries : []);
      setWebhookEvents(Array.isArray(d?.webhookEvents) ? d.webhookEvents : []);
      setPublishedNewsChoices(Array.isArray(d?.publishedNewsChoices) ? d.publishedNewsChoices : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview(true);
  }, [loadOverview]);

  const refreshPreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const res = await apiFetch('/api/admin/newsletter/preview-render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: compSubject || compTitle || 'نشرة مبادرة جيل رقمي آمن',
          preview_text: compPreheader,
          html_content: compHtml,
          image_url: compBanner,
          cta_text: compCtaText,
          cta_url: compCtaUrl,
          include_logo: compIncludeLogo
        })
      });
      if (res.ok) {
        const d = await res.json();
        setPreviewHtml(d.html || '');
      }
    } finally {
      setPreviewLoading(false);
    }
  }, [compSubject, compTitle, compPreheader, compHtml, compBanner, compCtaText, compCtaUrl, compIncludeLogo]);

  useEffect(() => {
    if (subTab === 'compose') {
      const tId = window.setTimeout(() => {
        void refreshPreview();
      }, 280);
      return () => window.clearTimeout(tId);
    }
  }, [subTab, refreshPreview]);

  const listNameBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of lists) {
      map.set(l.slug, l.name_ar || l.name_en || l.slug);
    }
    return map;
  }, [lists]);

  const estimatedComposeRecipients = useMemo(() => {
    const selected = new Set(compListSlugs);
    return subscribers.filter(
      (s) => s.status === 'active' && (s.list_slugs || ['gds-newsletter']).some((slug) => selected.has(slug))
    ).length;
  }, [subscribers, compListSlugs]);

  const handleSaveDraft = async (): Promise<number | null> => {
    if (!compSubject.trim() && !compTitle.trim()) {
      setActionMsg({ ok: false, text: 'يرجى إدخال عنوان الرسالة البريدية أولًا.' });
      return null;
    }
    setSavingDraft(true);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingCampaignId || undefined,
          title_ar: compTitle || compSubject,
          subject: compSubject || compTitle,
          preview_text: compPreheader,
          html_content: compHtml,
          image_url: compBanner,
          cta_text: compCtaText,
          cta_url: compCtaUrl,
          list_slugs: compListSlugs,
          scheduled_at: compScheduledAt ? new Date(compScheduledAt).toISOString() : ''
        })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionMsg({ ok: false, text: d?.error || 'تعذر حفظ مسودة الحملة.' });
        return null;
      }
      const savedId = Number(d?.campaign?.id || 0) || null;
      if (savedId) setEditingCampaignId(savedId);
      flash(compScheduledAt ? 'تم حفظ الحملة في وضع الجدولة ✓' : 'تم حفظ مسودة النشرة البريدية ✓');
      await loadOverview(false);
      return savedId;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSendCampaignTest = async () => {
    if (!compTestEmail.trim()) return;
    setSendingTest(true);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/campaigns/send-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient_email: compTestEmail.trim(),
          subject: compSubject || compTitle || 'رسالة اختبار',
          preview_text: compPreheader,
          html_content: compHtml,
          image_url: compBanner,
          cta_text: compCtaText,
          cta_url: compCtaUrl
        })
      });
      const d = await res.json().catch(() => ({}));
      setActionMsg({ ok: Boolean(d?.ok), text: d?.message || d?.error || 'تعذر إرسال الرسالة التجريبية.' });
    } finally {
      setSendingTest(false);
    }
  };

  const handleSendTestNewsPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testNewsEmail.trim()) return;
    setSendingTestNews(true);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/test-news', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient_email: testNewsEmail.trim(),
          news_id: testNewsId ? Number(testNewsId) : undefined
        })
      });
      const d = await res.json().catch(() => ({}));
      setActionMsg({
        ok: Boolean(d?.ok),
        text: d?.message || d?.error || 'تعذر إرسال الخبر التجريبي.'
      });
    } finally {
      setSendingTestNews(false);
    }
  };

  const handleVerifyGmailSmtp = async () => {
    setVerifyingSmtp(true);
    setSmtpVerifyResult(null);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/smtp-verify', { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      const ok = Boolean(d?.ok);
      const message = d?.message || d?.errorMessage || 'تعذر التحقق من الاتصال بخادم Gmail SMTP.';
      setSmtpVerifyResult({ ok, message, latencyMs: d?.latencyMs });
      setActionMsg({ ok, text: message });
      if (d?.host) {
        setGmailSmtpStatus({
          library: 'nodemailer',
          host: d.host,
          port: d.port,
          encryption: d.encryption,
          user: d.user,
          fromFormatted: d.fromFormatted,
          passwordConfigured: Boolean(d.passwordConfigured),
          ready: ok,
          errorMessage: ok ? '' : message
        });
      }
    } finally {
      setVerifyingSmtp(false);
    }
  };

  const handleSendGmailSmtpTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smtpTestEmail.trim()) return;
    setSendingSmtpTest(true);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/test-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient_email: smtpTestEmail.trim(),
          provider: 'gmail_smtp'
        })
      });
      const d = await res.json().catch(() => ({}));
      setActionMsg({
        ok: Boolean(d?.ok),
        text: d?.message || d?.error || 'تعذر إرسال البريد التجريبي عبر Gmail SMTP.'
      });
      await loadOverview(false);
    } finally {
      setSendingSmtpTest(false);
    }
  };

  const handleConfirmDispatch = async () => {
    setDispatchingCampaign(true);
    setActionMsg(null);
    try {
      const targetId = await handleSaveDraft();
      if (!targetId) {
        setConfirmSendModal(false);
        return;
      }
      const res = await apiFetch(`/api/admin/newsletter/campaigns/${targetId}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmed: true,
          scheduled_at: compScheduledAt ? new Date(compScheduledAt).toISOString() : undefined
        })
      });
      const d = await res.json().catch(() => ({}));
      setConfirmSendModal(false);
      setActionMsg({
        ok: Boolean(d?.ok),
        text: d?.message || d?.error || 'تعذر تنفيذ إرسال الحملة.'
      });
      if (d?.ok) {
        setEditingCampaignId(null);
        setSubTab('campaigns');
      }
      await loadOverview(false);
    } finally {
      setDispatchingCampaign(false);
    }
  };

  const handleInsertSnippet = (snippet: string) => {
    setCompHtml((prev) => `${prev.trimEnd()}\n${snippet}`);
  };

  const handleUploadBannerOrInline = async (file: File, target: 'banner' | 'inline') => {
    setUploadingImage(true);
    try {
      const url = await uploadAdminFile(file, 'images');
      if (target === 'banner') {
        setCompBanner(url);
        flash('تم رفع صورة الغلاف وربطها بالنشرة ✓');
      } else {
        handleInsertSnippet(
          `<div style="margin:16px 0;"><img src="${url}" alt="صورة النشرة" style="max-width:100%;border-radius:12px;" /></div>`
        );
        flash('تم رفع وإدراج الصورة داخل محتوى HTML ✓');
      }
    } catch (err: any) {
      setActionMsg({ ok: false, text: err?.message || 'تعذر رفع الصورة.' });
    } finally {
      setUploadingImage(false);
    }
  };

  const handleAddSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubEmail.trim()) return;
    setActionMsg(null);
    const res = await apiFetch('/api/admin/newsletter/subscribers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: newSubEmail.trim(),
        full_name: newSubName.trim(),
        list_slugs: newSubLists
      })
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setNewSubEmail('');
      setNewSubName('');
      flash(d?.updatedExisting ? 'تم تحديث قوائم المشترك ✓' : 'تمت إضافة المشترك ومزامنته مع Brevo ✓');
      await loadOverview(false);
    } else {
      setActionMsg({ ok: false, text: d?.error || 'تعذر إضافة المشترك.' });
    }
  };

  const handleToggleSubStatus = async (sub: SubscriberRow) => {
    const nextStatus = sub.status === 'active' ? 'disabled' : 'active';
    const res = await apiFetch(`/api/admin/newsletter/subscribers/${sub.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus })
    });
    if (res.ok) {
      flash(nextStatus === 'active' ? `تم تفعيل ${sub.email}` : `تم تعطيل ${sub.email}`);
      await loadOverview(false);
    }
  };

  const handleDeleteSubscriber = async (sub: SubscriberRow) => {
    const res = await apiFetch(`/api/admin/newsletter/subscribers/${sub.id}`, { method: 'DELETE' });
    if (res.ok) {
      flash(`تم حذف المشترك ${sub.email}`);
      await loadOverview(false);
    }
  };

  const handleSyncAllSubscribers = async () => {
    setSyncingSubscribers(true);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/subscribers/sync', { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      setActionMsg({
        ok: Boolean(d?.ok),
        text: d?.ok
          ? `تمت مزامنة ${d.syncedCount} مشترك مع Brevo بنجاح ✓`
          : d?.errorMessage || 'تعذر مزامنة المشتركين مع Brevo.'
      });
      await loadOverview(false);
    } finally {
      setSyncingSubscribers(false);
    }
  };

  const handleSyncLists = async () => {
    setSyncingLists(true);
    setActionMsg(null);
    try {
      const res = await apiFetch('/api/admin/newsletter/lists/sync', { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      setActionMsg({
        ok: Boolean(d?.ok),
        text: d?.ok
          ? `تمت مزامنة ${d.syncedCount} قائمة بريدية مع Brevo بنجاح ✓`
          : d?.errorMessage || 'تعذر مزامنة القوائم مع Brevo.'
      });
      await loadOverview(false);
    } finally {
      setSyncingLists(false);
    }
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListNameAr.trim()) return;
    const res = await apiFetch('/api/admin/newsletter/lists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name_ar: newListNameAr.trim(),
        name_en: newListNameEn.trim(),
        description_ar: newListDesc.trim(),
        is_public: newListPublic
      })
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setNewListNameAr('');
      setNewListNameEn('');
      setNewListDesc('');
      flash('تم إنشاء القائمة البريدية بنجاح ✓');
      await loadOverview(false);
    } else {
      setActionMsg({ ok: false, text: d?.error || 'تعذر إنشاء القائمة.' });
    }
  };

  const handleSaveSettings = async (patch?: Partial<NewsletterSettings>) => {
    setSavingSettings(true);
    setActionMsg(null);
    const payload = { ...settings, ...patch };
    setSettings(payload);
    try {
      const res = await apiFetch('/api/admin/newsletter/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const updated = await res.json();
        setSettings(updated);
        flash('تم حفظ إعدادات النشر البريدي بنجاح ✓');
        await loadOverview(true);
      } else {
        setActionMsg({ ok: false, text: 'تعذر حفظ الإعدادات.' });
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRetryFailed = async (opts?: { campaignId?: number; deliveryId?: number; key?: string }) => {
    setRetryingKey(opts?.key || 'all');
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
        text: d?.message || 'تمت إعادة المحاولة.'
      });
      await loadOverview(false);
    } finally {
      setRetryingKey(null);
    }
  };

  const handleSyncCampaignStats = async (campaignId: number) => {
    const res = await apiFetch(`/api/admin/newsletter/campaigns/${campaignId}/sync-stats`, { method: 'POST' });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      flash(d?.note || 'تم تحديث إحصائيات الحملة من Brevo ✓');
      await loadOverview(false);
    } else {
      setActionMsg({ ok: false, text: d?.error || 'تعذر مزامنة الإحصائيات.' });
    }
  };

  const handleEditCampaignInComposer = (c: CampaignRow) => {
    setEditingCampaignId(c.id);
    setCompTitle(c.title_ar || '');
    setCompSubject(c.subject || c.title_ar || '');
    setCompPreheader(c.preview_text || '');
    setCompHtml(c.html_content || `<p>${c.summary_ar || c.title_ar}</p>`);
    setCompBanner(c.image_url || '');
    setCompCtaText(c.summary_ar || 'عرض التفاصيل');
    setCompCtaUrl(c.target_path || '/');
    setCompListSlugs(c.list_slugs?.length ? c.list_slugs : ['gds-newsletter']);
    setCompScheduledAt(c.scheduled_at ? c.scheduled_at.slice(0, 16) : '');
    setSubTab('compose');
  };

  const filteredSubscribers = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subscribers.filter((s) => {
      if (subStatusFilter !== 'all' && s.status !== subStatusFilter) return false;
      if (subListFilter !== 'all' && !(s.list_slugs || []).includes(subListFilter)) return false;
      if (!q) return true;
      return s.email.toLowerCase().includes(q) || (s.full_name || '').toLowerCase().includes(q);
    });
  }, [subscribers, subStatusFilter, subListFilter, subSearch]);

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      if (campFilter === 'all') return true;
      if (campFilter === 'scheduled') return c.status === 'scheduled';
      return c.campaign_mode === campFilter;
    });
  }, [campaigns, campFilter]);

  const filteredDeliveries = useMemo(() => {
    return deliveries.filter((d) => (deliveryFilter === 'all' ? true : d.status === deliveryFilter));
  }, [deliveries, deliveryFilter]);

  const resendWebhookEndpointUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/resend` : 'https://generation-digital-safe.ai.studio/api/webhooks/resend';

  const webhookEndpointUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/brevo` : 'https://generation-digital-safe.ai.studio/api/webhooks/brevo';

  return (
    <div className="space-y-6 text-xs" dir="rtl">
      <AdminSectionSaveBar
        sectionName="نظام النشر البريدي الاحترافي (Gmail SMTP / Resend / Brevo)"
        notice={notice}
        onSave={async () => {
          await loadOverview(true);
          flash('تم تحديث جميع بيانات النشر البريدي وحالة Gmail SMTP و Resend و Brevo ✓');
        }}
      />

      {/* Top Sub-Navigation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 flex flex-wrap gap-1.5">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-bold transition-colors ${
                active ? 'bg-[#0a192f] text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {actionMsg && (
        <div
          className={`p-4 rounded-xl border font-semibold flex items-center justify-between gap-3 ${
            actionMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <span>{actionMsg.text}</span>
          <button type="button" onClick={() => setActionMsg(null)} className="text-slate-500 hover:text-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ==================== 1. OVERVIEW ==================== */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          {/* Gmail SMTP + Resend + Brevo Connection Banner */}
          <div
            className={`rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
              gmailSmtpStatus?.passwordConfigured || resendStatus?.connected || brevoStatus?.connected
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-amber-50/80 border-amber-200'
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {gmailSmtpStatus?.passwordConfigured || resendStatus?.connected || brevoStatus?.connected ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
                )}
                <h3 className="text-sm font-bold text-slate-950 font-display">
                  {gmailSmtpStatus?.passwordConfigured
                    ? `Gmail SMTP مهيأ عبر Nodemailer (${gmailSmtpStatus.user})`
                    : resendStatus?.connected
                      ? `Resend متصل ونشط (${resendStatus.effectiveFromEmail})`
                      : brevoStatus?.connected
                        ? `Brevo متصل ونشط (${brevoStatus.accountEmail || brevoStatus.companyName})`
                        : 'بانتظار ضبط GMAIL_APP_PASSWORD (أو RESEND_API_KEY / BREVO_API_KEY) في أسرار الخادم'}
                </h3>
                <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700">
                  المزود المختار:{' '}
                  {settings.provider === 'gmail_smtp'
                    ? 'Gmail SMTP (Nodemailer)'
                    : settings.provider === 'resend'
                      ? 'Resend فقط'
                      : settings.provider === 'brevo'
                        ? 'Brevo فقط'
                        : 'تلقائي (Gmail SMTP أولًا)'}
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed">
                {gmailSmtpStatus?.passwordConfigured ? (
                  <>
                    خادم الإرسال: <span className="font-mono-num" dir="ltr">{gmailSmtpStatus.host}:{gmailSmtpStatus.port} ({gmailSmtpStatus.encryption})</span> · البريد:{' '}
                    <span className="font-mono-num" dir="ltr">{gmailSmtpStatus.user}</span> · كلمة المرور تُقرأ من{' '}
                    <span className="font-mono-num">GMAIL_APP_PASSWORD</span> على الخادم فقط.
                  </>
                ) : resendStatus?.connected ? (
                  <>
                    المرسل الفعّال في Resend: <span className="font-mono-num" dir="ltr">{resendStatus.formattedFrom}</span> · لتفعيل الإرسال المباشر عبر{' '}
                    <span className="font-mono-num" dir="ltr">generationdigitalsafe@gmail.com</span> أضف <span className="font-mono-num">GMAIL_APP_PASSWORD</span> في Secrets على الخادم.
                  </>
                ) : (
                  'أضف متغير البيئة GMAIL_APP_PASSWORD في أسرار الخادم (Server Secrets) لتفعيل الإرسال المباشر عبر smtp.gmail.com (المنفذ 587 - STARTTLS).'
                )}
              </p>
              {(resendStatus?.connected || brevoStatus?.connected) && gmailSmtpStatus?.passwordConfigured && (
                <p className="text-[11px] text-slate-600">
                  مزودات إضافية جاهزة:{' '}
                  {resendStatus?.connected ? `Resend (${resendStatus.effectiveFromEmail})` : ''}
                  {resendStatus?.connected && brevoStatus?.connected ? ' · ' : ''}
                  {brevoStatus?.connected ? `Brevo (${brevoStatus.accountEmail || brevoStatus.configuredSenderEmail})` : ''}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                disabled={verifyingSmtp}
                onClick={() => void handleVerifyGmailSmtp()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${verifyingSmtp ? 'animate-spin' : ''}`} />
                <span>{verifyingSmtp ? 'جارٍ الاختبار...' : 'اختبار اتصال SMTP'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingCampaignId(null);
                  setSubTab('compose');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0a192f] hover:bg-slate-800 text-white font-bold"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>إنشاء نشرة بريدية</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('settings')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold"
              >
                <Settings className="w-4 h-4" />
                <span>إعدادات البريد</span>
              </button>
            </div>
          </div>

          {/* Safe Single Test News Preview Card */}
          <form onSubmit={handleSendTestNewsPreview} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-950 font-display">اختبار إرسال خبر تجريبي (رسالة معاينة فردية آمنة)</h3>
                <p className="text-slate-600">
                  يرسل نموذج خبر مصوّر إلى بريد واحد فقط للتحقق من الربط والتصميم عبر المزود النشط — <strong>لا يرسل للمشتركين مطلقًا</strong>.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="email"
                required
                dir="ltr"
                value={testNewsEmail}
                onChange={(e) => setTestNewsEmail(e.target.value)}
                placeholder="بريد الاختبار (مثل: admin@example.com)"
                className="md:col-span-5 px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
              />
              <select
                value={testNewsId}
                onChange={(e) => setTestNewsId(e.target.value)}
                className="md:col-span-5 px-3 py-2 border border-slate-300 rounded-xl bg-white"
              >
                <option value="">أحدث خبر منشور (أو خبر تجريبي افتراضي)</option>
                {publishedNewsChoices.map((n) => (
                  <option key={n.id} value={String(n.id)}>
                    {n.title_ar}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={sendingTestNews}
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingTestNews ? 'جارٍ الإرسال...' : 'إرسال خبر تجريبي'}</span>
              </button>
            </div>
          </form>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-500">
                <span>المشتركون النشطون</span>
                <Users className="w-4 h-4 text-blue-700" />
              </div>
              <p className="text-2xl font-extrabold text-slate-950 font-mono-num">{stats.activeSubscribers}</p>
              <p className="text-[11px] text-slate-500">من إجمالي {stats.totalSubscribers} سجل</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-500">
                <span>إجمالي الحملات</span>
                <Mail className="w-4 h-4 text-indigo-700" />
              </div>
              <p className="text-2xl font-extrabold text-slate-950 font-mono-num">{stats.totalCampaigns}</p>
              <p className="text-[11px] text-slate-500">
                مجدولة: {stats.scheduledCampaigns} · مسودات: {stats.draftCampaigns}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-500">
                <span>الرسائل المرسلة بنجاح</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-2xl font-extrabold text-emerald-700 font-mono-num">{stats.totalSent}</p>
              <p className="text-[11px] text-slate-500">فاشلة: {stats.totalFailed}</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-500">
                <span>التفاعل (فتح / نقر)</span>
                <BarChart3 className="w-4 h-4 text-cyan-700" />
              </div>
              <p className="text-2xl font-extrabold text-slate-950 font-mono-num">{stats.openRate}%</p>
              <p className="text-[11px] text-slate-500">
                فتح: {stats.totalOpened} · نقر: {stats.totalClicked}
              </p>
            </div>
          </div>

          {/* Quick Lists & Recent Campaigns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-950">القوائم البريدية النشطة ({lists.length})</h3>
                <button type="button" onClick={() => setSubTab('lists')} className="text-blue-700 font-semibold hover:underline">
                  إدارة القوائم
                </button>
              </div>
              <div className="space-y-2">
                {lists.map((l) => (
                  <div key={l.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <p className="font-bold text-slate-900">{l.name_ar}</p>
                      <p className="text-[11px] font-mono-num text-slate-500">
                        {l.name_en} {l.brevo_list_id ? `· Brevo #${l.brevo_list_id}` : '· محلي'}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono-num font-bold text-blue-700">
                      {l.subscriber_count} مشترك
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-950">أحدث الحملات والنشرات</h3>
                <button type="button" onClick={() => setSubTab('campaigns')} className="text-blue-700 font-semibold hover:underline">
                  عرض الكل
                </button>
              </div>
              {campaigns.length === 0 ? (
                <p className="py-6 text-center text-slate-500">لم يتم إنشاء حملات بعد.</p>
              ) : (
                <div className="space-y-2">
                  {campaigns.slice(0, 5).map((c) => {
                    const badge = STATUS_BADGE[c.status] || { label: c.status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
                    return (
                      <div key={c.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">{c.subject || c.title_ar}</p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {c.campaign_mode === 'manual' ? 'نشر يدوي' : 'نشر تلقائي'} · إرسال: {c.sent_count}/{c.total_subscribers}
                          </p>
                        </div>
                        <span className={`px-2 py-0.5 rounded border font-semibold shrink-0 ${badge.cls}`}>{badge.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 2. COMPOSE MANUAL NEWSLETTER ==================== */}
      {subTab === 'compose' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Editor Pane */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-950 font-display">
                  {editingCampaignId ? `تعديل النشرة البريدية (#${editingCampaignId})` : 'إنشاء نشرة بريدية جديدة'}
                </h3>
                <p className="text-slate-500">محرر بريد متكامل مع المعاينة الفورية، الإرسال التجريبي، والجدولة.</p>
              </div>
              {editingCampaignId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCampaignId(null);
                    setCompTitle('');
                    setCompSubject('');
                    setCompPreheader('');
                    setCompScheduledAt('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold"
                >
                  حملة جديدة
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-800 mb-1">اسم الحملة الداخلي</label>
                <input
                  value={compTitle}
                  onChange={(e) => setCompTitle(e.target.value)}
                  placeholder="مثال: نشرة ديسمبر — فعاليات الأمن الرقمي"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">عنوان الرسالة (Subject) *</label>
                <input
                  required
                  value={compSubject}
                  onChange={(e) => setCompSubject(e.target.value)}
                  placeholder="العنوان الذي يظهر في صندوق الوارد"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-800 mb-1">النص التمهيدي (Preheader)</label>
              <input
                value={compPreheader}
                onChange={(e) => setCompPreheader(e.target.value)}
                placeholder="جملة قصيرة تظهر بجانب العنوان في بريد المستلم قبل فتح الرسالة"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>

            {/* Banner Image & Logo */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-blue-700" />
                  <span>الصورة الرئيسية والشعار</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={compIncludeLogo}
                    onChange={(e) => setCompIncludeLogo(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>تضمين شعار المبادرة الرسمي في الترويسة</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  dir="ltr"
                  value={compBanner}
                  onChange={(e) => setCompBanner(e.target.value)}
                  placeholder="رابط صورة الغلاف (https://... أو /assets/...)"
                  className="flex-1 min-w-[200px] px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono-num"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImage ? 'جارٍ الرفع...' : 'رفع صورة غلاف'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingImage}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadBannerOrInline(f, 'banner');
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            {/* HTML Toolbar & Content */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <Code2 className="w-4 h-4 text-indigo-700" />
                  <span>محتوى الرسالة (HTML) *</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleInsertSnippet('<h3>عنوان فرعي جديد</h3>')}
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold"
                  >
                    + عنوان فرعي
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleInsertSnippet(
                        '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px;margin:14px 0;"><strong>تنويه هام:</strong> أضف نص الملاحظة هنا.</div>'
                      )
                    }
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold"
                  >
                    + صندوق إبراز
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleInsertSnippet(
                        '<p><a href="https://generation-digital-safe.ai.studio" style="color:#1d4ed8;font-weight:700;">اضغط هنا لزيارة المنصة</a></p>'
                      )
                    }
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold"
                  >
                    + رابط نصي
                  </button>
                  <label className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold cursor-pointer">
                    + إدراج صورة
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadBannerOrInline(f, 'inline');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
              <textarea
                rows={10}
                value={compHtml}
                onChange={(e) => setCompHtml(e.target.value)}
                dir="auto"
                className="w-full px-3.5 py-3 border border-slate-300 rounded-xl font-mono text-xs leading-relaxed"
                placeholder="<h2>مرحبًا بكم...</h2><p>اكتب محتوى النشرة البريدية هنا...</p>"
              />
            </div>

            {/* CTA Button */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <label className="block font-bold text-slate-800 mb-1 inline-flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5 text-blue-700" /> نص زر الإجراء (CTA)
                </label>
                <input
                  value={compCtaText}
                  onChange={(e) => setCompCtaText(e.target.value)}
                  placeholder="مثال: سجل في الورشة الآن"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">رابط الزر (URL أو مسار داخلي)</label>
                <input
                  dir="ltr"
                  value={compCtaUrl}
                  onChange={(e) => setCompCtaUrl(e.target.value)}
                  placeholder="/courses أو https://..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono-num"
                />
              </div>
            </div>

            {/* Target Lists & Scheduling */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block font-bold text-slate-900">اختيار قوائم المستلمين *</label>
                <div className="space-y-1.5">
                  {lists.map((l) => {
                    const checked = compListSlugs.includes(l.slug);
                    return (
                      <label
                        key={l.slug}
                        className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${
                          checked ? 'bg-blue-50 border-blue-300' : 'bg-white border-slate-200'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-semibold text-slate-800">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCompListSlugs((prev) =>
                                prev.includes(l.slug) ? prev.filter((x) => x !== l.slug) : [...prev, l.slug]
                              )
                            }
                            className="rounded border-slate-300 text-blue-700"
                          />
                          <span>{l.name_ar}</span>
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-500">{l.subscriber_count} نشط</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-bold text-slate-900 mb-1 inline-flex items-center gap-1.5">
                    <CalendarClock className="w-4 h-4 text-indigo-700" />
                    <span>جدولة موعد الإرسال (اختياري)</span>
                  </label>
                  <input
                    type="datetime-local"
                    dir="ltr"
                    value={compScheduledAt}
                    onChange={(e) => setCompScheduledAt(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    اتركه فارغًا للإرسال الفوري. عند تفعيل Resend أو Brevo يتم تنفيذ الجدولة على خوادمهم السحابية (موصى به لأن استضافة Cloud Run تدخل في وضع السكون عند عدم النشاط).
                  </p>
                </div>

                {/* Test Send */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block font-bold text-slate-900">إرسال رسالة تجريبية قبل النشر</label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      dir="ltr"
                      value={compTestEmail}
                      onChange={(e) => setCompTestEmail(e.target.value)}
                      placeholder="test@example.com"
                      className="flex-1 min-w-0 px-2.5 py-2 bg-white border border-slate-300 rounded-lg font-mono-num"
                    />
                    <button
                      type="button"
                      disabled={sendingTest}
                      onClick={handleSendCampaignTest}
                      className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold disabled:opacity-50 whitespace-nowrap"
                    >
                      {sendingTest ? 'جارٍ الإرسال...' : 'إرسال تجريبي'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
              <div className="text-slate-600 font-semibold">
                المستلمون المقدّرون: <span className="font-mono-num text-blue-700">{estimatedComposeRecipients}</span> مشترك نشط
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => void handleSaveDraft()}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold disabled:opacity-50"
                >
                  {savingDraft ? 'جارٍ الحفظ...' : 'حفظ كمسودة'}
                </button>
                <button
                  type="button"
                  disabled={compListSlugs.length === 0 || dispatchingCampaign}
                  onClick={() => setConfirmSendModal(true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{compScheduledAt ? 'جدولة الإرسال' : 'مراجعة وتأكيد الإرسال'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Live Preview Pane */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 sticky top-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-950 inline-flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-blue-700" />
                <span>معاينة الرسالة قبل الإرسال</span>
              </h4>
              <button
                type="button"
                onClick={() => void refreshPreview()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${previewLoading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            </div>
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
              <iframe
                title="معاينة النشرة البريدية"
                sandbox=""
                srcDoc={previewHtml}
                className="w-full h-[640px] bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== 3. SUBSCRIBERS MANAGEMENT ==================== */}
      {subTab === 'subscribers' && (
        <div className="space-y-5">
          {/* Add Subscriber Card */}
          <form onSubmit={handleAddSubscriber} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-sm text-slate-950 inline-flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-blue-700" />
                <span>إضافة مشترك جديد أو تحديث قوائمه</span>
              </h3>
              <button
                type="button"
                disabled={syncingSubscribers}
                onClick={handleSyncAllSubscribers}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingSubscribers ? 'animate-spin' : ''}`} />
                <span>{syncingSubscribers ? 'جارٍ المزامنة مع Brevo...' : 'مزامنة الكل مع Brevo'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                placeholder="الاسم الكامل"
                className="md:col-span-3 px-3 py-2 border border-slate-300 rounded-xl"
              />
              <input
                type="email"
                required
                dir="ltr"
                value={newSubEmail}
                onChange={(e) => setNewSubEmail(e.target.value)}
                placeholder="email@example.com"
                className="md:col-span-4 px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
              />
              <div className="md:col-span-3 flex flex-wrap gap-1.5 items-center">
                {lists.map((l) => (
                  <label
                    key={l.slug}
                    className={`px-2 py-1 rounded-lg border text-[11px] cursor-pointer font-semibold ${
                      newSubLists.includes(l.slug) ? 'bg-blue-50 border-blue-300 text-blue-800' : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={newSubLists.includes(l.slug)}
                      onChange={() =>
                        setNewSubLists((prev) =>
                          prev.includes(l.slug) ? prev.filter((x) => x !== l.slug) : [...prev, l.slug]
                        )
                      }
                    />
                    {l.name_en || l.name_ar}
                  </label>
                ))}
              </div>
              <button
                type="submit"
                className="md:col-span-2 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold"
              >
                حفظ المشترك
              </button>
            </div>
          </form>

          {/* Subscribers Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-950 font-display">
                سجل المشتركين ({filteredSubscribers.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                  <input
                    value={subSearch}
                    onChange={(e) => setSubSearch(e.target.value)}
                    placeholder="بحث بالبريد أو الاسم..."
                    className="ps-8 pe-3 py-2 border border-slate-300 rounded-xl w-48"
                  />
                </div>
                <select
                  aria-label="تصفية حسب القائمة"
                  value={subListFilter}
                  onChange={(e) => setSubListFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="all">كل القوائم</option>
                  {lists.map((l) => (
                    <option key={l.slug} value={l.slug}>
                      {l.name_ar}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="تصفية حسب الحالة"
                  value={subStatusFilter}
                  onChange={(e) => setSubStatusFilter(e.target.value as any)}
                  className="px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="all">كل الحالات</option>
                  <option value="active">نشط فقط</option>
                  <option value="disabled">معطل</option>
                  <option value="unsubscribed">ألغى الاشتراك</option>
                </select>
              </div>
            </div>

            {loading ? (
              <p className="py-8 text-center text-slate-500">جارٍ التحميل...</p>
            ) : filteredSubscribers.length === 0 ? (
              <p className="py-8 text-center text-slate-500">لا يوجد مشتركون مطابقون للبحث.</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-start border-collapse">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 font-semibold text-start">البريد الإلكتروني</th>
                      <th className="py-3 px-4 font-semibold text-start">الاسم</th>
                      <th className="py-3 px-4 font-semibold text-start">القوائم المشترك بها</th>
                      <th className="py-3 px-4 font-semibold text-start">الحالة</th>
                      <th className="py-3 px-4 font-semibold text-start">مزامنة Brevo</th>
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
                          <div className="flex flex-wrap gap-1">
                            {(sub.list_slugs || ['gds-newsletter']).map((slug) => (
                              <span key={slug} className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-[11px] font-semibold">
                                {listNameBySlug.get(slug) || slug}
                              </span>
                            ))}
                          </div>
                        </td>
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
                        <td className="py-3 px-4 font-mono-num text-[11px] text-slate-500">
                          {sub.brevo_contact_id ? `#${sub.brevo_contact_id}` : sub.last_synced_at ? 'متزامن' : 'محلي فقط'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleSubStatus(sub)}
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
                              onClick={() => void handleDeleteSubscriber(sub)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                              title="حذف المشترك"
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
        </div>
      )}

      {/* ==================== 4. MAILING LISTS MANAGEMENT ==================== */}
      {subTab === 'lists' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-950 font-display">إدارة القوائم البريدية والتصنيفات</h3>
              <p className="text-slate-500">
                تشمل القوائم الرسمية المعتمدة (GDS Newsletter, GDS Members, GDS Trainers, GDS Volunteers) مع إمكانية إضافة قوائم مخصصة.
              </p>
            </div>
            <button
              type="button"
              disabled={syncingLists}
              onClick={handleSyncLists}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0a192f] hover:bg-slate-800 text-white font-bold disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncingLists ? 'animate-spin' : ''}`} />
              <span>{syncingLists ? 'جارٍ المزامنة...' : 'مزامنة القوائم مع Brevo'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {lists.map((l) => (
              <div key={l.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-sm text-slate-950">{l.name_ar}</h4>
                    <p className="font-mono-num text-[11px] text-slate-500">
                      {l.name_en} ({l.slug})
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 font-mono-num font-bold">
                    {l.subscriber_count} مشترك
                  </span>
                </div>
                {l.description_ar && <p className="text-slate-600">{l.description_ar}</p>}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                  <span className="text-slate-500 font-mono-num">
                    {l.brevo_list_id ? `Brevo List ID: #${l.brevo_list_id}` : 'غير مربوطة بـ Brevo بعد'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className={l.is_public ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                      {l.is_public ? 'ظاهرة بنموذج الاشتراك' : 'داخلية فقط'}
                    </span>
                    {l.is_system === 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await apiFetch(`/api/admin/newsletter/lists/${l.id}`, { method: 'DELETE' });
                          if (r.ok) {
                            flash('تم حذف القائمة بنجاح ✓');
                            await loadOverview(false);
                          }
                        }}
                        className="text-rose-600 hover:underline font-semibold"
                      >
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateList} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h4 className="font-bold text-slate-950 inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-blue-700" />
              <span>إنشاء قائمة بريدية جديدة</span>
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                required
                value={newListNameAr}
                onChange={(e) => setNewListNameAr(e.target.value)}
                placeholder="اسم القائمة بالعربية *"
                className="px-3 py-2 border border-slate-300 rounded-xl"
              />
              <input
                dir="ltr"
                value={newListNameEn}
                onChange={(e) => setNewListNameEn(e.target.value)}
                placeholder="English Name (e.g. GDS Partners)"
                className="px-3 py-2 border border-slate-300 rounded-xl"
              />
              <input
                value={newListDesc}
                onChange={(e) => setNewListDesc(e.target.value)}
                placeholder="وصف مختصر يظهر للمشتركين"
                className="px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={newListPublic}
                  onChange={(e) => setNewListPublic(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>إظهار هذه القائمة للمستخدمين في نموذج الاشتراك بالموقع</span>
              </label>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold">
                إضافة القائمة
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== 5. AUTO-PUBLISHING ==================== */}
      {subTab === 'auto_publish' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="space-y-1 border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-950 font-display">إعدادات النشر البريدي التلقائي للأخبار والفعاليات</h3>
              <p className="text-slate-500">
                عند نشر خبر جديد أو فعالية منشورة لأول مرة (أو تحديد خيار الإرسال في شاشة الخبر/الفعالية)، تُجهّز رسالة تتضمن العنوان والصورة والملخص والرابط دون إرسال المسودات ودون تكرار.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoPublishEnabled}
                  onChange={(e) => setSettings({ ...settings, autoPublishEnabled: e.target.checked })}
                  className="mt-1 rounded border-slate-300 text-blue-700"
                />
                <div>
                  <p className="font-bold text-slate-950">تفعيل المحرك التلقائي للنشر البريدي</p>
                  <p className="text-slate-600 mt-0.5">التحكم العام في السماح بالإرسال التلقائي فور النشر الأول للمحتوى.</p>
                </div>
              </label>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                <label className="block font-bold text-slate-950">القائمة المستهدفة افتراضيًا للنشر التلقائي</label>
                <select
                  value={settings.autoListSlug}
                  onChange={(e) => setSettings({ ...settings, autoListSlug: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold"
                >
                  {lists.map((l) => (
                    <option key={l.slug} value={l.slug}>
                      {l.name_ar} ({l.subscriber_count} مشترك)
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoNewsEnabled}
                  onChange={(e) => setSettings({ ...settings, autoNewsEnabled: e.target.checked })}
                  className="mt-1 rounded border-slate-300 text-blue-700"
                />
                <div>
                  <p className="font-bold text-slate-950">إرسال الأخبار الجديدة المنشورة تلقائيًا</p>
                  <p className="text-slate-500 mt-0.5">لا يتم إرسال المسودات أو الأخبار المخفية مطلقًا.</p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoEventsEnabled}
                  onChange={(e) => setSettings({ ...settings, autoEventsEnabled: e.target.checked })}
                  className="mt-1 rounded border-slate-300 text-blue-700"
                />
                <div>
                  <p className="font-bold text-slate-950">إرسال الفعاليات والورش الجديدة تلقائيًا</p>
                  <p className="text-slate-500 mt-0.5">يتضمن تفاصيل الفعالية ورابط الصفحة والصورة الرسمية.</p>
                </div>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSaveSettings()}
                className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold disabled:opacity-50"
              >
                {savingSettings ? 'جارٍ الحفظ...' : 'حفظ إعدادات النشر التلقائي'}
              </button>
            </div>
          </div>

          {/* Recent Auto Campaigns */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h4 className="font-bold text-sm text-slate-950">سجل عمليات النشر التلقائي الأخيرة</h4>
            {campaigns.filter((c) => c.campaign_mode === 'auto').length === 0 ? (
              <p className="py-6 text-center text-slate-500">لم يتم تسجيل عمليات إرسال تلقائي بعد.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {campaigns
                  .filter((c) => c.campaign_mode === 'auto')
                  .slice(0, 15)
                  .map((c) => {
                    const badge = STATUS_BADGE[c.status] || { label: c.status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
                    return (
                      <div key={c.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900">{c.title_ar}</p>
                          <p className="text-[11px] font-mono-num text-slate-500">
                            {c.content_key} · {String(c.created_at).slice(0, 16)} · مرسل: {c.sent_count} / {c.total_subscribers}
                          </p>
                        </div>
                        <span className={`px-2 py-0.5 rounded border font-semibold ${badge.cls}`}>{badge.label}</span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 6. PAST & SCHEDULED CAMPAIGNS ==================== */}
      {subTab === 'campaigns' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-slate-950 font-display">الحملات البريدية والنشرات السابقة ({filteredCampaigns.length})</h3>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'الكل' },
                { id: 'manual', label: 'حملات يدوية' },
                { id: 'auto', label: 'نشر تلقائي' },
                { id: 'scheduled', label: 'مجدولة' }
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCampFilter(f.id as any)}
                  className={`px-3 py-1.5 rounded-xl font-semibold ${
                    campFilter === f.id ? 'bg-[#0a192f] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredCampaigns.length === 0 ? (
            <p className="py-8 text-center text-slate-500">لا توجد حملات مطابقة حاليًا.</p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
              {filteredCampaigns.map((c) => {
                const badge = STATUS_BADGE[c.status] || { label: c.status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
                return (
                  <div key={c.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold">
                          {c.campaign_mode === 'manual' ? 'نشرة يدوية' : `تلقائي (${c.content_type})`}
                        </span>
                        <span className={`px-2 py-0.5 rounded border font-semibold ${badge.cls}`}>{badge.label}</span>
                        {(c.list_slugs || []).map((slug) => (
                          <span key={slug} className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-semibold">
                            {listNameBySlug.get(slug) || slug}
                          </span>
                        ))}
                        <span className="font-mono-num text-slate-400">{String(c.created_at || '').slice(0, 16)}</span>
                      </div>
                      <p className="font-bold text-sm text-slate-950 truncate">{c.subject || c.title_ar}</p>
                      <p className="text-slate-600 font-mono-num">
                        المستهدفون: {c.total_subscribers} · مرسل: {c.sent_count} · واصل: {c.delivered_count} · فتح: {c.opened_count} · نقر: {c.clicked_count} · فشل: {c.failed_count}
                      </p>
                      {c.scheduled_at && (
                        <p className="text-indigo-700 font-semibold">موعد الجدولة: {new Date(c.scheduled_at).toLocaleString('ar-EG')}</p>
                      )}
                      {c.error_summary && <p className="text-rose-700">{c.error_summary}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {c.html_content && (
                        <button
                          type="button"
                          onClick={() => setInspectPreviewHtml({ title: c.subject || c.title_ar, html: c.html_content })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" /> معاينة
                        </button>
                      )}
                      {c.campaign_mode === 'manual' && ['draft', 'scheduled', 'failed', 'unconfigured'].includes(c.status) && (
                        <button
                          type="button"
                          onClick={() => handleEditCampaignInComposer(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> تحرير / إرسال
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSyncCampaignStats(c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> تحديث الإحصائيات
                      </button>
                      {c.failed_count > 0 && (
                        <button
                          type="button"
                          disabled={retryingKey !== null}
                          onClick={() => void handleRetryFailed({ campaignId: c.id, key: `camp-${c.id}` })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
                        >
                          <RotateCw className={`w-3.5 h-3.5 ${retryingKey === `camp-${c.id}` ? 'animate-spin' : ''}`} />
                          <span>إعادة الفاشلة ({c.failed_count})</span>
                        </button>
                      )}
                      {['draft', 'scheduled', 'failed', 'unconfigured', 'no_subscribers'].includes(c.status) && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await apiFetch(`/api/admin/newsletter/campaigns/${c.id}`, { method: 'DELETE' });
                            if (res.ok) {
                              flash('تم حذف المسودة بنجاح ✓');
                              await loadOverview(false);
                            }
                          }}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                          title="حذف الحملة"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 7. DELIVERY REPORTS & WEBHOOKS ==================== */}
      {subTab === 'reports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-slate-500">إجمالي المرسل</p>
              <p className="text-2xl font-extrabold text-slate-950 font-mono-num">{stats.totalSent}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-slate-500">تم التسليم (Delivered)</p>
              <p className="text-2xl font-extrabold text-emerald-700 font-mono-num">{stats.totalDelivered}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-slate-500">نسبة الفتح (Open Rate)</p>
              <p className="text-2xl font-extrabold text-blue-700 font-mono-num">{stats.openRate}%</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-slate-500">نسبة النقر (Click Rate)</p>
              <p className="text-2xl font-extrabold text-indigo-700 font-mono-num">{stats.clickRate}%</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-slate-500">مرتد / فشل (Bounce/Fail)</p>
              <p className="text-2xl font-extrabold text-rose-700 font-mono-num">{stats.totalBounced + stats.totalFailed}</p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-950">سجل التسليم الفردي ({filteredDeliveries.length})</h3>
              <div className="flex gap-2">
                {stats.totalFailed > 0 && (
                  <button
                    type="button"
                    disabled={retryingKey !== null}
                    onClick={() => void handleRetryFailed({ key: 'all' })}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                  >
                    <RotateCw className={`w-3.5 h-3.5 ${retryingKey === 'all' ? 'animate-spin' : ''}`} />
                    <span>إعادة محاولة الفاشلة ({stats.totalFailed})</span>
                  </button>
                )}
                <select
                  value={deliveryFilter}
                  onChange={(e) => setDeliveryFilter(e.target.value as any)}
                  className="px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="all">كل الرسائل</option>
                  <option value="sent">الناجحة</option>
                  <option value="failed">الفاشلة</option>
                </select>
              </div>
            </div>

            {filteredDeliveries.length === 0 ? (
              <p className="py-6 text-center text-slate-500">لا توجد سجلات تسليم بعد.</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-start border-collapse">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 text-start">المستلم</th>
                      <th className="py-3 px-4 text-start">الحملة / الموضوع</th>
                      <th className="py-3 px-4 text-start">الحالة</th>
                      <th className="py-3 px-4 text-start">أحداث التفاعل</th>
                      <th className="py-3 px-4 text-end">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDeliveries.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2.5 px-4 font-mono-num" dir="ltr">
                          {d.subscriber_email}
                        </td>
                        <td className="py-2.5 px-4">
                          <p className="font-bold text-slate-900">{d.campaign_title || d.subject}</p>
                          <p className="text-[11px] font-mono-num text-slate-500">{d.provider}</p>
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              d.status === 'sent'
                                ? 'bg-emerald-50 text-emerald-700'
                                : d.status === 'pending'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {d.status === 'sent' ? 'مرسلة' : d.status === 'pending' ? 'مجدولة بالسحابة' : 'فاشلة'}
                          </span>
                          {d.error_message && <p className="text-[11px] text-rose-700 mt-0.5">{d.error_message}</p>}
                        </td>
                        <td className="py-2.5 px-4 text-[11px] space-x-1 space-x-reverse">
                          {d.delivered_at && <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">وصلت</span>}
                          {d.opened_at && <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">فُتحت</span>}
                          {d.clicked_at && <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">نُقرت</span>}
                          {d.bounced_at && <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">مرتدة</span>}
                          {!d.delivered_at && !d.opened_at && !d.bounced_at && (
                            <span className="text-slate-400">{d.last_webhook_event || '—'}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-end">
                          {d.status === 'failed' ? (
                            <button
                              type="button"
                              onClick={() => void handleRetryFailed({ deliveryId: d.id, key: `del-${d.id}` })}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 font-semibold"
                            >
                              إعادة
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h3 className="font-bold text-sm text-slate-950 inline-flex items-center gap-1.5">
              <Webhook className="w-4 h-4 text-blue-700" />
              <span>أحداث التتبع المباشرة (Resend &amp; Brevo Webhooks — {webhookEvents.length})</span>
            </h3>
            {webhookEvents.length === 0 ? (
              <p className="py-4 text-slate-500">لم تصل أحداث Webhook من Resend أو Brevo بعد.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {webhookEvents.slice(0, 30).map((ev) => (
                  <div key={ev.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-mono-num font-bold">{ev.event_type}</span>
                      <span className="font-mono-num text-slate-800" dir="ltr">
                        {ev.email}
                      </span>
                      {ev.reason && <span className="text-rose-700">{ev.reason}</span>}
                    </div>
                    <span className="font-mono-num text-slate-400">{String(ev.event_at || ev.created_at).slice(0, 19)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 8. GMAIL SMTP / RESEND / BREVO SETTINGS ==================== */}
      {subTab === 'settings' && (
        <div className="space-y-5">
          {/* Provider Priority Selector */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-950 font-display">اختيار مزود الإرسال الافتراضي</h3>
                <p className="text-slate-500">اختر أولوية الإرسال عبر Gmail SMTP (Nodemailer) أو Resend أو Brevo مع الحفاظ على التوافق الكامل مع بيانات النظام.</p>
              </div>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSaveSettings({ provider: settings.provider })}
                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold disabled:opacity-50"
              >
                {savingSettings ? 'جارٍ الحفظ...' : 'حفظ مزود الإرسال'}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  id: 'auto' as const,
                  title: 'تلقائي (Gmail SMTP أولًا)',
                  desc: 'يستخدم Gmail SMTP عند توفر GMAIL_APP_PASSWORD، ثم ينتقل تلقائيًا إلى Resend أو Brevo.'
                },
                {
                  id: 'gmail_smtp' as const,
                  title: 'Gmail SMTP (Nodemailer)',
                  desc: 'الإرسال المباشر عبر smtp.gmail.com (منفذ 587 STARTTLS) من البريد الرسمي للمبادرة.'
                },
                {
                  id: 'resend' as const,
                  title: 'Resend فقط',
                  desc: 'اعتماد مكتبة Resend الرسمية في جميع رسائل الأخبار والفعاليات والحملات.'
                },
                {
                  id: 'brevo' as const,
                  title: 'Brevo فقط',
                  desc: 'اعتماد @getbrevo/brevo في جميع الرسائل والحملات والقوائم.'
                }
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`p-4 rounded-xl border cursor-pointer space-y-1 transition-colors ${
                    settings.provider === opt.id ? 'bg-blue-50 border-blue-400' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="newsletter_provider"
                      checked={settings.provider === opt.id}
                      onChange={() => setSettings({ ...settings, provider: opt.id })}
                    />
                    <span className="font-bold text-slate-950">{opt.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{opt.desc}</p>
                </label>
              ))}
            </div>
          </div>

          {/* Gmail SMTP (Nodemailer) Diagnostics Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-950 font-display">إعدادات Gmail SMTP (عبر Nodemailer)</h3>
                <p className="text-slate-500">
                  تُقرأ كلمة مرور التطبيق <span className="font-mono-num">GMAIL_APP_PASSWORD</span> حصريًا من أسرار الخادم (Server Secrets) ولا تُحفظ في قاعدة البيانات أو تُعرض بالمتصفح.
                </p>
              </div>
              <button
                type="button"
                disabled={verifyingSmtp}
                onClick={() => void handleVerifyGmailSmtp()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0a192f] hover:bg-slate-800 text-white font-bold disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifyingSmtp ? 'animate-spin' : ''}`} />
                <span>{verifyingSmtp ? 'جارٍ اختبار الاتصال...' : 'اختبار الاتصال بـ SMTP'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">الخادم والمنفذ والتشفير</p>
                <p className="font-bold text-sm text-slate-950 font-mono-num" dir="ltr">
                  {gmailSmtpStatus?.host || 'smtp.gmail.com'}:{gmailSmtpStatus?.port || 587} ({gmailSmtpStatus?.encryption || 'STARTTLS'})
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">البريد الرسمي للمرسل</p>
                <p className="font-bold text-sm text-slate-950 font-mono-num" dir="ltr">
                  {gmailSmtpStatus?.user || 'generationdigitalsafe@gmail.com'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">كلمة المرور (GMAIL_APP_PASSWORD)</p>
                <p className={`font-bold text-sm ${gmailSmtpStatus?.passwordConfigured ? 'text-emerald-700' : 'text-amber-800'}`}>
                  {gmailSmtpStatus?.passwordConfigured ? 'مُضافة في أسرار الخادم ✓' : 'غير مضبوطة بعد في Secrets'}
                </p>
              </div>
            </div>

            {smtpVerifyResult && (
              <div
                className={`p-3.5 rounded-xl border font-semibold ${
                  smtpVerifyResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {smtpVerifyResult.message}
                {typeof smtpVerifyResult.latencyMs === 'number' && (
                  <span className="font-mono-num text-[11px] opacity-80 ms-2">({smtpVerifyResult.latencyMs}ms)</span>
                )}
              </div>
            )}

            {!smtpVerifyResult && gmailSmtpStatus?.errorMessage && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-semibold">
                {gmailSmtpStatus.errorMessage}
              </div>
            )}

            <form onSubmit={handleSendGmailSmtpTest} className="pt-2 border-t border-slate-200 space-y-2">
              <label className="block font-bold text-slate-900">إرسال بريد تجريبي مباشر عبر Gmail SMTP</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={smtpTestEmail}
                  onChange={(e) => setSmtpTestEmail(e.target.value)}
                  placeholder="generationdigitalsafe@gmail.com"
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
                />
                <button
                  type="submit"
                  disabled={sendingSmtpTest}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingSmtpTest ? 'جارٍ الإرسال...' : 'إرسال بريد تجريبي (SMTP)'}</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                ملاحظة: حسابات Gmail الشخصية تسمح بحد يومي يقارب 500 رسالة؛ فعّل التحقق بخطوتين وأنشئ كلمة مرور تطبيق (App Password) وضعها في متغير البيئة <span className="font-mono-num">GMAIL_APP_PASSWORD</span> على الخادم.
              </p>
            </form>
          </div>

          {/* Resend Integration Diagnostics */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-950 font-display">حالة الربط المباشر مع Resend (Official Node SDK)</h3>
                <p className="text-slate-500">
                  يُقرأ المفتاح <span className="font-mono-num">RESEND_API_KEY</span> حصريًا من أسرار الخادم (Server Secrets) ولا يُحفظ في قاعدة البيانات أو يُعرض بالمتصفح.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadOverview(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-semibold"
              >
                <RefreshCw className="w-3.5 h-3.5" /> فحص Resend الآن
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">حالة المفتاح (RESEND_API_KEY)</p>
                <p className={`font-bold text-sm ${resendStatus?.apiKeyConfigured ? 'text-emerald-700' : 'text-amber-800'}`}>
                  {resendStatus?.apiKeyConfigured
                    ? resendStatus.permissionScope === 'sending_only'
                      ? 'مُفعّل (صلاحية الإرسال Sending Only) ✓'
                      : 'مُضاف ومُفعّل على الخادم ✓'
                    : 'غير مضبوط بعد في Secrets'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">عنوان المرسل الفعّال (From)</p>
                <p className="font-bold text-sm text-slate-950 font-mono-num" dir="ltr">
                  {resendStatus?.effectiveFromEmail || 'onboarding@resend.dev'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">النطاقات المسجلة في Resend</p>
                <p className="font-bold text-sm text-slate-950 font-mono-num">
                  {resendStatus?.hasVerifiedDomain
                    ? `${resendStatus.verifiedDomainName} (موثق ✓)`
                    : resendStatus?.permissionScope === 'sending_only'
                      ? 'مفتاح إرسال فقط (اضبط RESEND_FROM_EMAIL للنطاق الموثق)'
                      : `${resendStatus?.domains?.length || 0} نطاق (وضع الاختبار)`}
                </p>
              </div>
            </div>

            {resendStatus?.usingSandboxSender && (
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-slate-800 leading-relaxed">
                <strong>ملاحظة الإرسال في Resend:</strong> عندما لا يكون هناك نطاق مخصص موثق (أو <span className="font-mono-num">RESEND_FROM_EMAIL</span> مضبوطًا على نطاق غير مجاني)، يرسل الخادم عبر{' '}
                <span className="font-mono-num" dir="ltr">onboarding@resend.dev</span> مع توجيه الردود إلى{' '}
                <span className="font-mono-num" dir="ltr">{resendStatus.replyToEmail}</span>. الإرسال عبر نطاق الاختبار مقيد في Resend ببريد صاحب الحساب فقط حتى إضافة وتوثيق نطاق رسمي.
              </div>
            )}

            {resendStatus?.errorMessage && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-semibold">
                {resendStatus.errorMessage}
              </div>
            )}

            {resendStatus?.domains && resendStatus.domains.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {resendStatus.domains.map((dom) => (
                  <div key={dom.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                    <span className="font-mono-num font-bold text-slate-900" dir="ltr">{dom.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        dom.status === 'verified' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {dom.status}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 space-y-2 border-t border-slate-200">
              <p className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                <Webhook className="w-4 h-4 text-blue-700" />
                <span>رابط استقبال تقارير Resend Webhook</span>
              </p>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  dir="ltr"
                  value={resendWebhookEndpointUrl}
                  className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono-num text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(resendWebhookEndpointUrl);
                    flash('تم نسخ رابط Resend Webhook ✓');
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" /> نسخ
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                حالة الحماية (RESEND_WEBHOOK_TOKEN):{' '}
                <strong className={resendWebhookTokenProtected ? 'text-emerald-700' : 'text-amber-800'}>
                  {resendWebhookTokenProtected ? 'مفعلة ✓ (مرر ?token= أو x-resend-webhook-token)' : 'اختيارية — يوصى بضبط RESEND_WEBHOOK_TOKEN في Secrets'}
                </strong>
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-950 font-display">حالة الاتصال بحساب Brevo (@getbrevo/brevo)</h3>
                <p className="text-slate-500">
                  يُحفظ مفتاح <span className="font-mono-num">BREVO_API_KEY</span> داخل متغيرات البيئة (Secrets) على الخادم فقط ولا يُخزن في قاعدة البيانات أو يُعرض في المتصفح.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadOverview(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-semibold"
              >
                <RefreshCw className="w-3.5 h-3.5" /> فحص الاتصال الآن
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">حالة المفتاح (BREVO_API_KEY)</p>
                <p className={`font-bold text-sm ${brevoStatus?.apiKeyConfigured ? 'text-emerald-700' : 'text-amber-800'}`}>
                  {brevoStatus?.apiKeyConfigured ? 'مُضاف ومُفعّل على الخادم ✓' : 'غير مضبوط بعد في البيئة'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">حساب Brevo المتصل</p>
                <p className="font-bold text-sm text-slate-950 font-mono-num" dir="ltr">
                  {brevoStatus?.connected ? brevoStatus.accountEmail : '—'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">المرسلين المعتمدين في Brevo</p>
                <p className="font-bold text-sm text-slate-950 font-mono-num">{brevoStatus?.senders?.length || 0} مرسل</p>
              </div>
            </div>

            {brevoStatus?.errorMessage && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-semibold">
                {brevoStatus.errorMessage}
              </div>
            )}

            {brevoStatus?.senders && brevoStatus.senders.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-bold text-slate-900">عناوين الإرسال المسجلة في Brevo</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {brevoStatus.senders.map((s) => (
                    <div key={s.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{s.name}</p>
                        <p className="font-mono-num text-slate-600" dir="ltr">
                          {s.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSettings({ ...settings, senderName: s.name, senderEmail: s.email })}
                        className={`px-2.5 py-1 rounded-lg font-semibold ${
                          s.active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {s.active ? 'استخدام هذا المرسل' : 'غير مفعل'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sender Identity Form */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block font-bold text-slate-800 mb-1">اسم المرسل الافتراضي</label>
                <input
                  value={settings.senderName}
                  onChange={(e) => setSettings({ ...settings, senderName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">بريد المرسل المعتمد في Brevo</label>
                <input
                  type="email"
                  dir="ltr"
                  value={settings.senderEmail}
                  onChange={(e) => setSettings({ ...settings, senderEmail: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSaveSettings()}
                className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold"
              >
                {savingSettings ? 'جارٍ الحفظ...' : 'حفظ هوية المرسل'}
              </button>
            </div>
          </div>

          {/* Webhook Endpoint Box */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h4 className="font-bold text-sm text-slate-950 inline-flex items-center gap-1.5">
              <Webhook className="w-4 h-4 text-blue-700" />
              <span>رابط استقبال تقارير Brevo Webhook</span>
            </h4>
            <p className="text-slate-600">
              أضف هذا الرابط داخل لوحة Brevo تحت قسم <strong>Transactional &amp; Marketing Webhooks</strong> لتتبع الوصول والفتح والنقر والارتداد وإلغاء الاشتراك تلقائيًا:
            </p>
            <div className="flex items-center gap-2">
              <input
                readOnly
                dir="ltr"
                value={webhookEndpointUrl}
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono-num text-slate-800"
              />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(webhookEndpointUrl);
                  flash('تم نسخ رابط Webhook ✓');
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-semibold"
              >
                <Copy className="w-3.5 h-3.5" /> نسخ
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              حالة الحماية برمز التحقق (BREVO_WEBHOOK_TOKEN):{' '}
              <strong className={webhookTokenProtected ? 'text-emerald-700' : 'text-amber-800'}>
                {webhookTokenProtected ? 'مفعلة ✓ (مرر ?token= أو x-brevo-webhook-token)' : 'اختيارية — يوصى بضبط BREVO_WEBHOOK_TOKEN في Secrets'}
              </strong>
            </p>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM FINAL DISPATCH MODAL ==================== */}
      {confirmSendModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-950">تأكيد الإرسال النهائي للنشرة البريدية</h3>
              <button type="button" onClick={() => setConfirmSendModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2 text-slate-700 leading-relaxed">
              <p>
                <strong>عنوان الرسالة:</strong> {compSubject || compTitle}
              </p>
              <p>
                <strong>القوائم المستهدفة:</strong>{' '}
                {compListSlugs.map((s) => listNameBySlug.get(s) || s).join('، ')}
              </p>
              <p>
                <strong>عدد المستلمين النشطين:</strong>{' '}
                <span className="font-mono-num font-bold text-blue-700">{estimatedComposeRecipients}</span> مشترك
              </p>
              {compScheduledAt && (
                <p className="text-indigo-700 font-semibold">
                  <strong>سيتم الجدولة لتاريخ:</strong> {new Date(compScheduledAt).toLocaleString('ar-EG')}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmSendModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700"
              >
                تراجع ومراجعة
              </button>
              <button
                type="button"
                disabled={dispatchingCampaign}
                onClick={() => void handleConfirmDispatch()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{dispatchingCampaign ? 'جارٍ التنفيذ...' : compScheduledAt ? 'تأكيد الجدولة الآن' : 'تأكيد الإرسال النهائي'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CAMPAIGN HTML PREVIEW MODAL ==================== */}
      {inspectPreviewHtml && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm text-slate-950">{inspectPreviewHtml.title}</h4>
              <button type="button" onClick={() => setInspectPreviewHtml(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <iframe
              title="معاينة محتوى الحملة"
              sandbox=""
              srcDoc={inspectPreviewHtml.html}
              className="w-full h-[520px] border border-slate-200 rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
