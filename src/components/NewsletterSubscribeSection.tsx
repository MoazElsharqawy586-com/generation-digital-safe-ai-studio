import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail, AlertCircle, Send, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { trackEvent } from '../lib/analytics';

interface NewsletterSubscribeSectionProps {
  compact?: boolean;
  consentSource?: string;
}

interface PublicNewsletterList {
  slug: string;
  name_ar: string;
  name_en?: string;
  description_ar?: string;
}

export const NewsletterSubscribeSection: React.FC<NewsletterSubscribeSectionProps> = ({
  compact = false,
  consentSource = 'homepage_newsletter'
}) => {
  const { t, lang } = useApp();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [selectedLists, setSelectedLists] = useState<string[]>(['gds-newsletter']);
  const [consentGiven, setConsentGiven] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    type: 'success' | 'duplicate' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/public/newsletter/lists')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!mounted || !Array.isArray(data) || data.length === 0) return;
        const allSlugs = Array.from(
          new Set(
            data
              .map((item: PublicNewsletterList) => String(item.slug || '').trim())
              .filter(Boolean)
          )
        );
        if (allSlugs.length > 0) {
          setSelectedLists(allSlugs);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const listsToSubscribe = selectedLists.length > 0 ? selectedLists : ['gds-newsletter'];
    setSubmitting(true);
    setResult(null);

    try {
      const res = await fetch('/api/public/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim(),
          list_slugs: listsToSubscribe,
          consent_given: consentGiven,
          consent_source: consentSource
        })
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 409) {
        setResult({
          type: 'duplicate',
          message:
            data.error ||
            t(
              'هذا البريد الإلكتروني مشترك بالفعل في النشرة البريدية.',
              'This email address is already subscribed to the newsletter.'
            )
        });
        return;
      }

      if (!res.ok) {
        setResult({
          type: 'error',
          message:
            data.error ||
            t('تعذر إتمام الاشتراك، يرجى التحقق من البيانات المدخلة.', 'Unable to complete subscription. Please check your details.')
        });
        return;
      }

      trackEvent('newsletter_subscribe', { source: consentSource, lists: listsToSubscribe.join(',') });
      setResult({
        type: 'success',
        message:
          data.message ||
          t(
            'تم تسجيل اشتراكك في النشرة البريدية بنجاح!',
            'Your subscription to the newsletter has been confirmed!'
          ),
        detail: data.confirmationSent
          ? t(
              'تم إرسال رسالة تأكيد إلى بريدك الإلكتروني تحتوي على رابط إلغاء الاشتراك.',
              'A confirmation email has been sent to your inbox with an unsubscribe link.'
            )
          : undefined
      });
      setFullName('');
      setEmail('');
      setConsentGiven(false);
    } catch {
      setResult({
        type: 'error',
        message: t('تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى.', 'Network error. Please try again.')
      });
    } finally {
      setSubmitting(false);
    }
  };

  const wrapperClass = compact
    ? 'bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm'
    : 'bg-slate-50 border-t border-b border-slate-200 py-16';

  const cardClass = compact
    ? 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-start'
    : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8';

  const innerBox = compact
    ? ''
    : 'bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center';

  const formContent = (
    <>
      <div className="lg:col-span-5 space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-[#13A89E]">
          <Mail className="w-4 h-4 shrink-0" />
          <span>{t('التواصل البريدي الرسمي للمبادرة', 'Official Initiative Mailing List')}</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display leading-snug">
          {t('اشترك في النشرة البريدية', 'Subscribe to the Newsletter')}
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          {t(
            'احصل عبر بريدك الإلكتروني على أحدث الأخبار، الدورات التدريبية، الفعاليات، والمبادرات الجديدة فور نشرها.',
            'Receive all initiative news, trainings, events, and updates directly in your inbox.'
          )}
        </p>
        <div className="pt-1 flex items-start gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>
            {t(
              'نحترم خصوصيتك بالكامل — اشتراك بموافقتك الصريحة مع إمكانية إلغاء الاشتراك بنقرة واحدة في أي وقت.',
              'We respect your privacy — explicit consent only, and you can unsubscribe with one click anytime.'
            )}
          </span>
        </div>
      </div>

      <div className="lg:col-span-7">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate={false}>
          {result && (
            <div
              role="status"
              aria-live="polite"
              className={`p-4 rounded-xl border text-xs sm:text-sm space-y-1 ${
                result.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : result.type === 'duplicate'
                    ? 'bg-amber-50 border-amber-200 text-amber-950'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <p className="font-bold flex items-start gap-2">
                {result.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{result.message}</span>
              </p>
              {result.detail && <p className="text-xs opacity-90 ps-6">{result.detail}</p>}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-5">
              <label htmlFor={`nl-name-${consentSource}`} className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('الاسم الكامل', 'Full Name')}
              </label>
              <input
                id={`nl-name-${consentSource}`}
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t('الاسم الكامل أو اللقب', 'Your name')}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 focus:bg-white border border-slate-300 focus:border-blue-600 focus:outline-none rounded-xl transition-colors"
              />
            </div>

            <div className="sm:col-span-7">
              <label htmlFor={`nl-email-${consentSource}`} className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('البريد الإلكتروني *', 'Email Address *')}
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id={`nl-email-${consentSource}`}
                  type="email"
                  required
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 focus:bg-white border border-slate-300 focus:border-blue-600 focus:outline-none rounded-xl font-mono-num transition-colors"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#0B2545] hover:bg-[#13315C] rounded-xl transition-colors shrink-0 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>{submitting ? t('جارٍ الاشتراك...', 'Subscribing...') : t('اشترك الآن', 'Subscribe Now')}</span>
                </button>
              </div>
            </div>
          </div>

          <label
            htmlFor={`nl-consent-${consentSource}`}
            className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer select-none pt-1"
          >
            <input
              id={`nl-consent-${consentSource}`}
              type="checkbox"
              required
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-[#13A89E] focus:ring-[#13A89E]"
            />
            <span className="leading-relaxed">
              {lang === 'ar'
                ? 'أوافق صراحةً على استقبال الرسائل والنشرات البريدية من مبادرة جيل رقمي آمن على بريدي الإلكتروني، مع إمكانية إلغاء الاشتراك في أي وقت.'
                : 'I explicitly consent to receive newsletters and official email updates from Safe Digital Generation, and understand I can unsubscribe at any time.'}
            </span>
          </label>
        </form>
      </div>
    </>
  );

  if (compact) {
    return (
      <section id="newsletter-subscribe" aria-label={t('اشترك في النشرة البريدية', 'Subscribe to the Newsletter')} className={wrapperClass}>
        <div className={cardClass}>{formContent}</div>
      </section>
    );
  }

  return (
    <section id="newsletter-subscribe" aria-label={t('اشترك في النشرة البريدية', 'Subscribe to the Newsletter')} className={wrapperClass}>
      <div className={cardClass}>
        <div className={innerBox}>{formContent}</div>
      </div>
    </section>
  );
};
