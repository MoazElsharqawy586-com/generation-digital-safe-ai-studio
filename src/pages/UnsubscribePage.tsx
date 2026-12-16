import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, MailCheck, MailX, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface SubscriberStatusInfo {
  emailMasked: string;
  fullName: string;
  status: string;
  alreadyUnsubscribed: boolean;
}

export const UnsubscribePage: React.FC = () => {
  const { t, navigate } = useApp();
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [subscriber, setSubscriber] = useState<SubscriberStatusInfo | null>(null);
  const [error, setError] = useState('');
  const [doneState, setDoneState] = useState<'unsubscribed' | 'resubscribed' | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tk = (params.get('token') || '').trim();
    setToken(tk);
    if (!tk) {
      setError(t('رابط إلغاء الاشتراك غير صالح أو مفقود.', 'Invalid or missing unsubscribe link.'));
      setLoading(false);
      return;
    }

    fetch(`/api/public/newsletter/unsubscribe?token=${encodeURIComponent(tk)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          throw new Error(d.error || t('تعذر العثور على سجل الاشتراك.', 'Subscriber record not found.'));
        }
        const sub = d?.subscriber || d;
        const rawEmail = String(sub?.email || d?.emailMasked || '');
        const [localPart, domainPart] = rawEmail.split('@');
        const emailMasked = domainPart
          ? `${localPart.slice(0, 2)}${localPart.length > 2 ? '***' : ''}@${domainPart}`
          : rawEmail;
        const alreadyUnsubscribed = String(sub?.status || '') === 'unsubscribed' || Boolean(d?.alreadyUnsubscribed);
        setSubscriber({
          emailMasked,
          fullName: String(sub?.full_name || d?.fullName || ''),
          status: String(sub?.status || d?.status || ''),
          alreadyUnsubscribed
        });
        if (alreadyUnsubscribed) {
          setDoneState('unsubscribed');
          setStatusMessage(
            t('تم إلغاء اشتراك هذا البريد الإلكتروني مسبقًا ولن تصلك رسائل أخرى.', 'This email address is already unsubscribed.')
          );
        }
      })
      .catch((err: any) => {
        setError(err?.message || t('تعذر التحقق من رابط إلغاء الاشتراك.', 'Unable to verify unsubscribe link.'));
      })
      .finally(() => setLoading(false));
  }, [t]);

  const handleConfirmUnsubscribe = async () => {
    if (!token || processing) return;
    setProcessing(true);
    setError('');
    try {
      const res = await fetch('/api/public/newsletter/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(d.error || t('تعذر تنفيذ طلب إلغاء الاشتراك.', 'Failed to process unsubscribe request.'));
        return;
      }
      setDoneState('unsubscribed');
      setStatusMessage(d.message || t('تم إلغاء اشتراكك في النشرة البريدية بنجاح.', 'You have been unsubscribed.'));
      if (subscriber) setSubscriber({ ...subscriber, status: 'unsubscribed', alreadyUnsubscribed: true });
    } catch {
      setError(t('تعذر الاتصال بالخادم.', 'Network error.'));
    } finally {
      setProcessing(false);
    }
  };

  const handleResubscribe = async () => {
    if (!token || processing) return;
    setProcessing(true);
    setError('');
    try {
      const res = await fetch('/api/public/newsletter/resubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(d.error || t('تعذر إعادة تفعيل الاشتراك.', 'Failed to resubscribe.'));
        return;
      }
      setDoneState('resubscribed');
      setStatusMessage(d.message || t('تمت إعادة تفعيل اشتراكك بنجاح.', 'Your subscription has been reactivated.'));
      if (subscriber) setSubscriber({ ...subscriber, status: 'active', alreadyUnsubscribed: false });
    } catch {
      setError(t('تعذر الاتصال بالخادم.', 'Network error.'));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <section className="bg-slate-50 min-h-[70vh] py-16 px-4 flex items-center justify-center">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5 text-center">
        {loading ? (
          <p className="text-sm text-slate-600 py-8">{t('جارٍ التحقق من حالة الاشتراك...', 'Checking subscription status...')}</p>
        ) : error ? (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-950 font-display">{t('تعذر إتمام الطلب', 'Request Error')}</h1>
            <p className="text-sm text-slate-600">{error}</p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-5 py-2.5 bg-[#0a192f] text-white text-sm font-semibold rounded-xl hover:bg-slate-800 transition-colors"
            >
              {t('العودة إلى الرئيسية', 'Return to Homepage')}
            </button>
          </div>
        ) : doneState === 'unsubscribed' ? (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
              <MailX className="w-6 h-6" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">
              {t('تم إلغاء الاشتراك', 'Unsubscribed Successfully')}
            </h1>
            {subscriber?.emailMasked && (
              <p className="text-xs font-mono-num text-slate-500" dir="ltr">
                {subscriber.emailMasked}
              </p>
            )}
            <p className="text-sm text-slate-600 leading-relaxed">{statusMessage}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={processing}
                onClick={handleResubscribe}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t('إعادة الاشتراك مرة أخرى', 'Resubscribe')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="px-5 py-2.5 bg-[#0a192f] hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors"
              >
                {t('العودة للموقع', 'Back to Website')}
              </button>
            </div>
          </div>
        ) : doneState === 'resubscribed' ? (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
              <MailCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">
              {t('تمت إعادة تفعيل الاشتراك', 'Subscription Reactivated')}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">{statusMessage}</p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-xl transition-colors"
            >
              {t('العودة إلى الرئيسية', 'Return to Homepage')}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-950 font-display">
              {t('إلغاء الاشتراك من النشرة البريدية', 'Unsubscribe from Newsletter')}
            </h1>
            {subscriber?.emailMasked && (
              <p className="text-sm font-mono-num text-slate-700 bg-slate-100 inline-block px-3 py-1 rounded-lg" dir="ltr">
                {subscriber.emailMasked}
              </p>
            )}
            <p className="text-sm text-slate-600 leading-relaxed">
              {t(
                'هل تريد تأكيد إيقاف استلام إشعارات الأخبار والدورات والفعاليات الصادرة من مبادرة جيل رقمي آمن على هذا البريد؟',
                'Confirm that you want to stop receiving newsletter updates and announcements from Safe Digital Generation at this email address.'
              )}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={processing}
                onClick={handleConfirmUnsubscribe}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold rounded-xl transition-colors disabled:opacity-60"
              >
                {processing ? t('جارٍ التنفيذ...', 'Processing...') : t('تأكيد إلغاء الاشتراك', 'Confirm Unsubscribe')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="px-5 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl transition-colors"
              >
                {t('الاحتفاظ بالاشتراك والعودة', 'Keep Subscription')}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
