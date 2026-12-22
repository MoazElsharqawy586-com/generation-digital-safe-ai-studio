import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  Share2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/SafeImage';
import {
  applyItemSeoMeta,
  buildFacebookShareHref,
  buildShareUrl,
  buildWhatsappShareHref
} from '../lib/shareUtils';
import { normalizeExternalUrl } from '../lib/url';
import type { PartnerItem } from '../types';
import { trackEvent } from '../lib/analytics';
import { InitiativeGoogleMap } from '../components/InitiativeGoogleMap';

export { JoinWizardPage as JoinPage } from './join/JoinWizardPage';

export const PartnersPage: React.FC<{ partnerId?: number }> = ({ partnerId }) => {
  const { t, navigate, settings, liveVersion } = useApp();
  const [partners, setPartners] = useState<PartnerItem[]>([]);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const requestedId =
    partnerId ||
    (typeof window !== 'undefined'
      ? Number(new URLSearchParams(window.location.search).get('partner') || new URLSearchParams(window.location.search).get('id') || 0)
      : 0);

  useEffect(() => {
    fetch('/api/public/partners')
      .then((r) => r.json())
      .then((d) => setPartners(Array.isArray(d) ? d : []));
  }, [liveVersion]);

  const focusedPartner = requestedId > 0 ? partners.find((x) => x.id === requestedId) || null : null;

  useEffect(() => {
    if (!focusedPartner) return;
    const siteTitle = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
    applyItemSeoMeta({
      title: `${focusedPartner.name_ar} | ${siteTitle}`,
      description: focusedPartner.description_ar || focusedPartner.description_en || focusedPartner.name_ar,
      path: `/partners/${focusedPartner.id}`,
      image: focusedPartner.logo_url || settings.og_image_url || settings.logo_url || '',
      type: 'article',
      siteUrl: settings.site_url
    });
  }, [focusedPartner, settings.site_name_ar, settings.site_url, settings.og_image_url, settings.logo_url]);

  const displayedPartners = focusedPartner ? [focusedPartner] : partners;

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-cyan-400">{t('الجهات الرسمية والداعمة', 'Official Umbrella & Partners')}</p>
            <h1 className="text-3xl sm:text-4xl font-bold font-display">
              {focusedPartner ? t(focusedPartner.name_ar, focusedPartner.name_en) : t('شركاء المبادرة والداعمون', 'Partners & Supporters')}
            </h1>
          </div>
          <a
            href="/contact?type=partnership"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                navigate('/contact?type=partnership');
              }
            }}
            className="px-5 py-2.5 text-xs sm:text-sm font-semibold bg-blue-700 hover:bg-blue-600 text-white rounded-xl transition-colors self-start sm:self-auto"
          >
            {t('تقديم طلب شراكة أو تعاون', 'Submit Partnership Request')}
          </a>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        {focusedPartner && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-blue-200 rounded-xl px-4 py-3 text-sm">
            <span className="font-semibold text-slate-900">{t('عرض الشريك المحدد', 'Viewing selected partner')}</span>
            <a
              href="/partners"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/partners');
                }
              }}
              className="text-blue-700 font-bold hover:underline"
            >
              {t('← عرض جميع الشركاء', '← View all partners')}
            </a>
          </div>
        )}

        <div className={focusedPartner ? 'max-w-xl mx-auto' : 'grid grid-cols-1 md:grid-cols-3 gap-6'}>
          {displayedPartners.map((p) => {
            const rawPartnerSite =
              p.website_url && p.website_url.trim() !== '' && p.website_url.trim() !== '/' && p.website_url.trim() !== '#'
                ? p.website_url.trim()
                : /حكاية وطن|الاتحاد النوعي|hikayat/i.test(`${p.name_ar} ${p.name_en}`)
                  ? settings.umbrella_website_url || 'https://hekayetwatan.net'
                  : /التضامن|solidarity/i.test(`${p.name_ar} ${p.name_en}`)
                    ? settings.ministry_website_url || 'https://www.moss.gov.eg'
                    : '';
            const siteUrl = rawPartnerSite && rawPartnerSite !== '/' && rawPartnerSite !== '#'
              ? /^https?:\/\//i.test(rawPartnerSite)
                ? rawPartnerSite
                : `https://${rawPartnerSite}`
              : '';
            const sharePath = `/partners/${p.id}`;
            return (
              <div key={p.id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-4">
                  {siteUrl ? (
                    <a
                      href={siteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackEvent('outbound_click', { label: `partner:${p.name_ar}`, url: siteUrl })}
                      className="h-28 flex items-center justify-center bg-slate-50 hover:bg-blue-50/40 rounded-xl p-3 border border-slate-100 hover:border-blue-300 transition-colors"
                    >
                      <SafeImage src={p.logo_url} alt={p.name_ar} className="max-h-24 w-auto object-contain" />
                    </a>
                  ) : (
                    <div className="h-28 flex items-center justify-center bg-slate-50 rounded-xl p-3 border border-slate-100">
                      <SafeImage src={p.logo_url} alt={p.name_ar} className="max-h-24 w-auto object-contain" />
                    </div>
                  )}
                  <div>
                    <span className="text-xs font-semibold text-blue-700">
                      {p.partner_type === 'umbrella' ? t('المظلة الرسمية', 'Official Umbrella') : p.partner_type === 'government' ? t('جهة حكومية مشرفة', 'Government Body') : t('شريك استراتيجي', 'Partner')}
                    </span>
                    <h2 className="text-lg font-bold text-slate-950 font-display mt-1">
                      <a
                        href={sharePath}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                            e.preventDefault();
                            navigate(sharePath);
                          }
                        }}
                        className="hover:text-blue-700 transition-colors"
                      >
                        {t(p.name_ar, p.name_en)}
                      </a>
                    </h2>
                    <p className="text-sm text-slate-600 mt-2 leading-relaxed">{t(p.description_ar, p.description_en)}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {siteUrl && (
                    <a
                      href={siteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackEvent('outbound_click', { label: `partner:${p.name_ar}`, url: siteUrl })}
                      className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors"
                    >
                      <span>{t('زيارة الموقع الرسمي', 'Official Website')}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <a
                    href={buildWhatsappShareHref(p.name_ar, sharePath, settings.site_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'partner', item_id: String(p.id) })}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{t('واتساب', 'WhatsApp')}</span>
                  </a>
                  <a
                    href={buildFacebookShareHref(sharePath, settings.site_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('share', { method: 'facebook', content_type: 'partner', item_id: String(p.id) })}
                    className="inline-flex items-center justify-center px-3 py-2 text-xs font-semibold bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 rounded-xl transition-colors"
                  >
                    Facebook
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      const url = buildShareUrl(sharePath, settings.site_url);
                      navigator.clipboard?.writeText(url);
                      trackEvent('share', { method: 'copy_link', content_type: 'partner', item_id: String(p.id) });
                      setCopiedId(p.id);
                      setTimeout(() => setCopiedId(null), 1800);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedId === p.id ? t('تم النسخ', 'Copied') : t('نسخ', 'Copy')}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { settings, t } = useApp();
  const initialType = (() => {
    if (typeof window === 'undefined') return 'contact';
    const q = new URLSearchParams(window.location.search).get('type') || '';
    return ['partnership', 'cooperation', 'volunteer', 'contact'].includes(q) ? q : 'contact';
  })();
  const [form, setForm] = useState({ name: '', email: '', phone: '', request_type: initialType, subject: '', message: '' });
  const [sent, setSent] = useState('');
  const [err, setErr] = useState('');

  const email = settings.email || 'generationdigitalsafe@gmail.com';
  const phone = settings.phone || '01277714301';
  const locationUrl = normalizeExternalUrl(settings.location_url ?? 'https://maps.app.goo.gl/7YnZ5SLon7hEydpo8');
  const locationAddress = (settings.location_address || '').trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const res = await fetch('/api/public/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    const data = await res.json();
    if (res.ok) {
      trackEvent('generate_lead', { form_type: form.request_type || 'contact' });
      setSent(data.message);
      setForm({ name: '', email: '', phone: '', request_type: 'contact', subject: '', message: '' });
    } else {
      setErr(data.error || 'تعذر الإرسال');
    }
  };

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-cyan-400">{t('قنوات التواصل الرسمية', 'Official Channels')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('تواصل معنا', 'Contact Us')}</h1>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-950 font-display">{t('بيانات التواصل المباشر', 'Direct Contact Info')}</h2>
            <a href={`mailto:${email}`} className="flex items-center gap-3 text-sm text-slate-700 hover:text-blue-700">
              <Mail className="w-5 h-5 text-blue-700 shrink-0" />
              <span className="font-mono-num">{email}</span>
            </a>
            <a href={`tel:${phone}`} className="flex items-center gap-3 text-sm text-slate-700 hover:text-blue-700">
              <Phone className="w-5 h-5 text-blue-700 shrink-0" />
              <span className="font-mono-num" dir="ltr">{phone}</span>
            </a>
            <a
              href={`https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '20')}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('outbound_click', { label: 'contact_whatsapp' })}
              className="flex items-center justify-between gap-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 font-semibold text-sm transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <svg viewBox="0 0 24 24" className="w-5 h-5 text-emerald-600 shrink-0 fill-current" aria-hidden="true">
                  <path d="M12.03 2C6.5 2 2 6.46 2 11.96c0 1.77.47 3.5 1.36 5.02L2 22l5.17-1.35a10.04 10.04 0 0 0 4.86 1.24h.01c5.52 0 10.02-4.46 10.02-9.96A9.93 9.93 0 0 0 12.03 2Zm5.83 14.12c-.25.7-1.44 1.33-1.99 1.41-.51.08-1.15.11-1.86-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37.2 0 .39 0 .56.01.18.01.42-.07.66.5.25.6.85 2.07.92 2.22.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.18-.31.4-.45.54-.15.15-.3.31-.13.61.17.3.77 1.27 1.65 2.05 1.13 1.01 2.09 1.32 2.39 1.47.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.13.08.74-.17 1.44Z" />
                </svg>
                <span>{t('تواصل مباشر عبر واتساب', 'Chat on WhatsApp')}</span>
              </span>
              <span className="font-mono-num font-bold" dir="ltr">{phone}</span>
            </a>
            {locationUrl && (
              <a
                href={locationUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('outbound_click', { label: 'contact_google_maps', url: locationUrl })}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 hover:bg-rose-100 font-semibold text-sm transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <MapPin className="w-5 h-5 text-rose-600 shrink-0" />
                  <span className="truncate">{locationAddress || t('موقعنا على خرائط جوجل', 'Our Location on Google Maps')}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold shrink-0">
                  <span>{t('فتح الخريطة', 'Open Map')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </span>
              </a>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h3 className="text-base font-bold text-slate-950 font-display">{t('منصات التواصل الاجتماعي', 'Social Media')}</h3>
            <div className="flex flex-col gap-2 text-sm">
              <a
                href={settings.facebook_url || 'https://www.facebook.com/generation.digital.safe'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('outbound_click', { label: 'contact_facebook' })}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-blue-400"
              >
                <span>Facebook — مبادرة جيل رقمي آمن</span>
                <ExternalLink className="w-4 h-4 text-blue-700" />
              </a>
              <a
                href={settings.instagram_url || 'https://www.instagram.com/generation.digital.safe/'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('outbound_click', { label: 'contact_instagram' })}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-blue-400"
              >
                <span>Instagram — @generation.digital.safe</span>
                <ExternalLink className="w-4 h-4 text-blue-700" />
              </a>
              <a
                href={settings.tiktok_url || 'https://www.tiktok.com/@generation.digital.safe'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackEvent('outbound_click', { label: 'contact_tiktok' })}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-blue-400"
              >
                <span>TikTok — @generation.digital.safe</span>
                <ExternalLink className="w-4 h-4 text-blue-700" />
              </a>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <h2 className="text-xl font-bold text-slate-950 font-display mb-4">{t('أرسل رسالة لإدارة المبادرة', 'Send a Message')}</h2>
          {sent ? (
            <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{sent}</span>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {err && <p className="text-sm text-red-600">{err}</p>}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('نوع الطلب أو الرسالة *', 'Request Type *')}
                </label>
                <select
                  value={form.request_type}
                  onChange={(e) => setForm({ ...form, request_type: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  <option value="contact">{t('رسالة تواصل أو استفسار عام', 'General Inquiry / Contact')}</option>
                  <option value="partnership">{t('طلب شراكة مؤسسية', 'Institutional Partnership Request')}</option>
                  <option value="cooperation">{t('طلب تعاون تدريبي أو مجتمعي', 'Cooperation Request')}</option>
                  <option value="volunteer">{t('طلب تطوع أو مبادرة شبابية', 'Volunteering Inquiry')}</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input required placeholder={t('الاسم *', 'Name *')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
                <input required type="email" placeholder={t('البريد الإلكتروني *', 'Email *')} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input placeholder={t('رقم الهاتف', 'Phone')} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
                <input required placeholder={t('موضوع الرسالة *', 'Subject *')} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
              </div>
              <textarea required rows={4} placeholder={t('نص الرسالة *', 'Message *')} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
              <button type="submit" className="px-6 py-3 text-sm font-semibold text-white rounded-xl" style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}>
                {t('إرسال الرسالة', 'Send Message')}
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-12">
          <InitiativeGoogleMap locationUrl={locationUrl} locationAddress={locationAddress} />
        </div>
      </div>
    </div>
  );
};
