import React, { useEffect, useRef, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  ArrowRight,
  Award,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  Megaphone,
  Phone,
  QrCode,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { auth, googleProvider } from '../firebase';
import { ElectronicCardView } from '../components/ElectronicCardView';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { CertificateView } from '../components/CertificateView';
import { SmartFileUploader } from '../components/SmartFileUploader';
import { SafeImage } from '../components/SafeImage';
import { apiFetch, extractApiError } from '../lib/authFetch';
import { normalizeArabicDigits, parseEgyptianNationalId, type ParsedEgyptianNationalId } from '../lib/egyptianNationalId';
import { trackEvent } from '../lib/analytics';
import { lookupPublicCardInCloud } from '../lib/cloudPublicSync';

export const VerifyPage: React.FC = () => {
  const { t, navigate, liveVersion } = useApp();
  const [mode, setMode] = useState<'card' | 'cert' | 'nid'>('card');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cardRes, setCardRes] = useState<any>(null);
  const [certRes, setCertRes] = useState<any>(null);
  const [nidCivil, setNidCivil] = useState<ParsedEgyptianNationalId | null>(null);
  const lastLookupRef = useRef<{ type: 'card' | 'cert' | 'nid'; code: string } | null>(null);

  const runVerify = async (type: 'card' | 'cert' | 'nid', code: string, silent = false) => {
    const normalized = normalizeArabicDigits(code).trim();
    if (!normalized) return;
    lastLookupRef.current = { type, code: normalized };
    if (!silent) {
      setLoading(true);
      setError('');
      setCardRes(null);
      setCertRes(null);
      setNidCivil(null);
    }

    if (type === 'nid') {
      const parsed = parseEgyptianNationalId(normalized);
      setNidCivil(parsed);
      if (!parsed.isValid) {
        setError(parsed.errorAr || t('يرجى إدخال رقم قومي مصري صحيح مكون من 14 رقمًا.', 'Please enter a valid 14-digit Egyptian National ID.'));
        trackEvent('verify_lookup', { mode: 'nid', found: false, civil_valid: false });
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/public/verify/card/${encodeURIComponent(parsed.clean)}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          setCardRes(data);
          trackEvent('verify_lookup', { mode: 'nid', found: true, civil_valid: true });
        } else {
          setCardRes(null);
          trackEvent('verify_lookup', { mode: 'nid', found: false, civil_valid: true });
        }
      } catch {
        trackEvent('verify_lookup', { mode: 'nid', found: false, civil_valid: true });
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const url = type === 'card' ? `/api/public/verify/card/${encodeURIComponent(normalized)}` : `/api/public/verify/certificate/${encodeURIComponent(normalized)}`;
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        if (type === 'card') {
          const cloudMatch = await lookupPublicCardInCloud(normalized);
          if (cloudMatch) {
            setCardRes(cloudMatch);
            setCertRes(null);
            setError('');
            trackEvent('verify_lookup', { mode: type, found: true, source: 'cloud_index' });
            return;
          }
        }
        throw new Error(data.error || 'غير موجود');
      }
      if (type === 'card') {
        setCardRes(data);
        setCertRes(null);
      } else {
        setCertRes(data);
        setCardRes(null);
      }
      setError('');
      trackEvent('verify_lookup', { mode: type, found: true });
    } catch (e: any) {
      setCardRes(null);
      setCertRes(null);
      trackEvent('verify_lookup', { mode: type, found: false });
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nid = params.get('nid');
    const card = params.get('card') || params.get('token') || params.get('member');
    const cert = params.get('cert');
    if (nid) {
      setMode('nid');
      setQuery(nid);
      runVerify('nid', nid);
    } else if (card) {
      setMode('card');
      setQuery(card);
      runVerify('card', card);
    } else if (cert) {
      setMode('cert');
      setQuery(cert);
      runVerify('cert', cert);
    }
  }, []);

  useEffect(() => {
    if (liveVersion > 0 && lastLookupRef.current) {
      void runVerify(lastLookupRef.current.type, lastLookupRef.current.code, true);
    }
  }, [liveVersion]);

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="relative overflow-hidden bg-[#0a192f] sdg-tech-grid text-white py-14 border-b border-slate-800" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <Breadcrumbs items={[{ label: t('التحقق الرقمي', 'Verify') }]} />
          <div className="inline-flex items-center gap-2 text-cyan-400 text-xs font-semibold">
            <QrCode className="w-4 h-4" />
            <span>{t('نظام التوثيق والتحقق الرقمي', 'QR Digital Verification')}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('التحقق من صحة العضوية والشهادات والرقم القومي', 'Verify Cards, Certificates & National ID')}</h1>
          <p className="text-slate-300 max-w-2xl">
            {t('بوابة التحقق الفوري من صلاحية الكارنيه الإلكتروني والشهادات الصادرة عن مبادرة جيل رقمي آمن عبر رمز QR أو رقم العضوية.', 'Instant digital verification for official Safe Digital Generation membership cards and certificates.')}
          </p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('card');
                setError('');
                setNidCivil(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border ${
                mode === 'card' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              <span>{t('التحقق من كارنيه العضوية', 'Verify Membership Card')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('nid');
                setError('');
                setCertRes(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border ${
                mode === 'nid' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>{t('التحقق من الرقم القومي', 'Verify National ID')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('cert');
                setError('');
                setNidCivil(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border ${
                mode === 'cert' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>{t('التحقق من الشهادة الإلكترونية', 'Verify Certificate')}</span>
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runVerify(mode, query);
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <input
              required
              aria-label={
                mode === 'nid'
                  ? t('الرقم القومي المصري المكون من 14 رقمًا', '14-digit Egyptian National ID')
                  : mode === 'card'
                    ? t('رقم العضوية أو رقم الكارنيه أو الرقم القومي', 'Member, Card, or National ID Number')
                    : t('رقم الشهادة الإلكترونية', 'Certificate Number')
              }
              inputMode={mode === 'nid' ? 'numeric' : undefined}
              maxLength={mode === 'nid' ? 14 : undefined}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === 'nid'
                  ? t('أدخل الرقم القومي المصري المكون من 14 رقمًا لفحصه والتحقق من العضوية', 'Enter 14-digit Egyptian National ID')
                  : mode === 'card'
                    ? t('أدخل رقم العضوية (000001) أو رقم الكارنيه (CARD-...) أو الرقم القومي (14 رقمًا)', 'Enter Member No. (000001), Card No., or National ID')
                    : t('أدخل رقم الشهادة (CERT-...)', 'Enter Certificate Number')
              }
              className="flex-1 px-4 py-3 text-sm border border-slate-300 rounded-xl font-mono-num"
            />
            <button type="submit" disabled={loading} className="px-6 py-3 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl inline-flex items-center justify-center gap-2">
              <Search className="w-4 h-4" />
              <span>{loading ? t('جارٍ التحقق...', 'Checking...') : mode === 'nid' ? t('فحص وتحقق', 'Inspect & Verify') : t('تحقق الآن', 'Verify')}</span>
            </button>
          </form>

          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Egyptian National ID Civil Verification Unit Output */}
        {mode === 'nid' && nidCivil?.isValid && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-950 font-display">{t('وحدة فحص وتحقق الرقم القومي', 'National ID Verification Unit')}</h2>
                  <p className="text-xs text-slate-600 font-mono-num">{nidCivil.clean}</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                {t('رقم قومي مصري صحيح (14 رقمًا)', 'Valid Egyptian National ID (14 digits)')}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 p-4">
              <div>
                <p className="text-xs text-slate-600 mb-1">{t('تاريخ الميلاد', 'Birth Date')}</p>
                <p className="text-sm sm:text-base font-bold text-slate-900">{nidCivil.birthDateAr}</p>
              </div>
              <div>
                <p className="text-xs text-slate-600 mb-1">{t('النوع', 'Gender')}</p>
                <p className="text-sm sm:text-base font-bold text-slate-900">{nidCivil.gender}</p>
              </div>
              <div>
                <p className="text-xs text-slate-600 mb-1">{t('السن', 'Age')}</p>
                <p className="text-sm sm:text-base font-bold text-slate-900 font-mono-num">{nidCivil.age} {t('سنة', 'yrs')}</p>
              </div>
              <div>
                <p className="text-xs text-slate-600 mb-1">{t('محافظة الميلاد', 'Birth Governorate')}</p>
                <p className="text-sm sm:text-base font-bold text-slate-900">
                  {nidCivil.governorate} <span className="text-xs font-mono-num text-slate-600">({nidCivil.governorateCode})</span>
                </p>
              </div>
            </div>

            {!cardRes && (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
                <span>{t('الرقم القومي صحيح مدنيًا، ولا يوجد له كارنيه عضوية نشط مسجل بالمبادرة حاليًا.', 'National ID is civilly valid, with no active initiative card registered under this ID.')}</span>
                <a
                  href="/join"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/join');
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold"
                >
                  {t('التقديم على العضوية الآن', 'Apply for Membership')}
                </a>
              </div>
            )}
          </div>
        )}

        {cardRes && (
          <div className="space-y-6">
            <div className={`p-4 rounded-xl border flex items-center gap-3 text-sm font-semibold ${cardRes.valid ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>
                {cardRes.valid
                  ? !cardRes.card.expiry_date
                    ? t(`عضوية قيادية موثقة وسارية (دائمة بدون تاريخ انتهاء) — ${cardRes.card.full_name}`, `Verified Permanent Leadership Card — ${cardRes.card.full_name}`)
                    : t(`عضوية موثقة وسارية — ${cardRes.card.full_name}`, `Verified Active Membership — ${cardRes.card.full_name}`)
                  : t('هذه البطاقة موقوفة أو منتهية الصلاحية', 'This membership card is suspended or expired')}
              </span>
            </div>
            <ElectronicCardView
              member={cardRes.card}
              design={cardRes.design}
              logos={cardRes.logos}
              qrDataUrl={cardRes.qrDataUrl}
              allowDownload={cardRes.valid}
            />
          </div>
        )}

        {certRes && (
          <div className="space-y-6">
            <div className={`p-4 rounded-xl border flex items-center gap-3 text-sm font-semibold ${certRes.valid ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>
                {certRes.valid
                  ? t(`شهادة معتمدة وصحيحة — صادرة باسم ${certRes.certificate.recipient_name}`, `Verified Valid Certificate — ${certRes.certificate.recipient_name}`)
                  : t('هذه الشهادة ملغاة', 'This certificate has been revoked')}
              </span>
            </div>
            <CertificateView cert={certRes.certificate} qrDataUrl={certRes.qrDataUrl} />
          </div>
        )}
      </div>
    </div>
  );
};

const PROFILE_FIELD_LABELS: Record<string, string> = {
  phone: 'رقم الهاتف',
  whatsapp: 'رقم الواتساب',
  governorate: 'المحافظة',
  area: 'المركز / المنطقة',
  qualification: 'المؤهل التعليمي',
  university_school: 'الجامعة / المدرسة',
  major: 'التخصص',
  graduation_year: 'الفرقة / سنة التخرج',
  pending_avatar_url: 'رفع صورة شخصية جديدة',
  pending_avatar_rejected: 'ملاحظة مراجعة الصورة',
  avatar_url: 'اعتماد الصورة الشخصية على الكارنيه'
};

export const MemberPortalPage: React.FC = () => {
  const { user, t, navigate, logout, liveVersion } = useApp();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [contactForm, setContactForm] = useState({
    phone: '',
    whatsapp: '',
    governorate: '',
    area: '',
    qualification: '',
    university_school: '',
    major: '',
    graduation_year: ''
  });
  const [savingContact, setSavingContact] = useState(false);
  const [contactNotice, setContactNotice] = useState('');
  const [contactError, setContactError] = useState('');
  const [photoNotice, setPhotoNotice] = useState('');

  const loadProfile = async () => {
    try {
      const r = await apiFetch('/api/member/profile');
      const d = r.ok ? await r.json() : null;
      setProfile(d);
      if (d?.member) {
        setContactForm({
          phone: d.member.phone || '',
          whatsapp: d.member.whatsapp || '',
          governorate: d.member.governorate || '',
          area: d.member.area || '',
          qualification: d.member.qualification || '',
          university_school: d.member.university_school || '',
          major: d.member.major || '',
          graduation_year: d.member.graduation_year || ''
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    void loadProfile();
  }, [user, liveVersion]);

  const saveContactProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    setContactNotice('');
    setContactError('');
    try {
      const res = await apiFetch('/api/member/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm)
      });
      if (!res.ok) {
        setContactError(await extractApiError(res, 'تعذر حفظ تعديلات البيانات'));
        return;
      }
      const d = await res.json();
      setContactNotice(d.message || 'تم حفظ تعديلات بيانات التواصل بنجاح ✓');
      await loadProfile();
      setTimeout(() => setContactNotice(''), 4500);
    } catch {
      setContactError('تعذر الاتصال بالخادم أثناء الحفظ');
    } finally {
      setSavingContact(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-slate-600">{t('يرجى تسجيل الدخول لعرض بوابة العضو والكارنيه الإلكتروني.', 'Please login to view your Member Portal.')}</p>
        <button type="button" onClick={() => navigate('/login')} className="px-5 py-2.5 bg-blue-700 text-white rounded-xl text-sm font-semibold">
          {t('تسجيل الدخول', 'Login')}
        </button>
      </div>
    );
  }

  const m = profile?.member;

  return (
    <div className="bg-slate-50 min-h-screen py-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-7">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center overflow-hidden border border-slate-200">
              {m?.avatar_url ? (
                <SafeImage src={m.avatar_url} alt={user.name} fallbackTitle={user.name} className="w-full h-full object-cover" />
              ) : (
                <UserCheck className="w-6 h-6" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-950 font-display">{m?.full_name || user.name}</h1>
              <p className="text-xs text-slate-600 font-mono-num">
                {user.email}
                {m?.member_number ? ` · رقم العضوية: ${m.member_number}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {user.adminRole && (
              <button type="button" onClick={() => navigate('/admin')} className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg whitespace-nowrap">
                {t('فتح لوحة الإدارة', 'Open Admin')}
              </button>
            )}
            <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap">
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('تسجيل الخروج', 'Logout')}</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-12 text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>
        ) : !m ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
            <h2 className="text-lg font-bold text-slate-900">{t('حسابك غير مرتبط بملف عضوية معتمد بعد', 'No active membership profile linked yet')}</h2>
            <p className="text-sm text-slate-600">{t('إذا قدمت طلب عضوية بنفس البريد الإلكتروني، سيظهر كارنيهك الإلكتروني هنا تلقائيًا بمجرد موافقة الإدارة.', 'Once your application with this email is approved, your electronic card will appear here automatically.')}</p>
            <button type="button" onClick={() => navigate('/join')} className="px-5 py-2.5 bg-blue-700 text-white rounded-xl text-sm font-semibold">
              {t('تقديم أو متابعة طلب العضوية', 'Apply or Track Application')}
            </button>
          </div>
        ) : (
          <div className="space-y-7">
            {/* Approved Governance Summary (Read-Only) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-700" />
                  <span>{t('البيانات التنظيمية المعتمدة (للقراءة فقط)', 'Approved Institutional Governance (Read-Only)')}</span>
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Lock className="w-3.5 h-3.5" /> تُدار وتُعدَّل من الإدارة العليا فقط
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">رقم العضوية الرسمي</p>
                  <p className="font-bold text-blue-700 font-mono-num text-base mt-0.5 tabular-nums">{m.member_number}</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">اللجنة التنظيمية</p>
                  <p className="font-bold text-slate-950 text-sm mt-0.5">{m.committee_name || 'القيادة العليا / عام'}</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">المنصب / الصفة المعتمدة</p>
                  <p className="font-bold text-slate-950 text-sm mt-0.5">{m.position_title || 'عضو عامل'}</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-slate-500">حالة العضوية والصلاحية</p>
                  <p className={`font-bold text-sm mt-0.5 ${m.status === 'active' ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {m.status === 'active' ? 'نشط ومعتمد' : m.status === 'suspended' ? 'موقوف مؤقتًا' : m.status === 'archived' ? 'مؤرشف' : 'منتهي'}
                    <span className="text-slate-500 font-mono-num text-[11px] block">
                      {m.expires_at ? `حتى ${m.expires_at}` : 'سارية (دائمة)'}
                    </span>
                  </p>
                </div>
              </div>

              {(m.committee_head_name || m.committee_deputy_head_name || m.committee_coordinator_name) && (
                <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs border-t border-slate-100">
                  {m.committee_head_name && (
                    <div>
                      <span className="text-slate-500">رئيس اللجنة: </span>
                      <strong className="text-slate-900">{m.committee_head_name}</strong>
                    </div>
                  )}
                  {m.committee_deputy_head_name && (
                    <div>
                      <span className="text-slate-500">نائب رئيس اللجنة: </span>
                      <strong className="text-slate-900">{m.committee_deputy_head_name}</strong>
                    </div>
                  )}
                  {m.committee_coordinator_name && (
                    <div>
                      <span className="text-slate-500">مساعدو رئيس اللجنة: </span>
                      <strong className="text-slate-900">{m.committee_coordinator_name}</strong>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Official Electronic Card */}
            {profile.cardData && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                <h2 className="text-lg font-bold text-slate-950 font-display">{t('الكارنيه الإلكتروني الرسمي', 'Official Electronic Membership Card')}</h2>
                <ElectronicCardView
                  member={{
                    ...m,
                    card_number: profile.cardData.card.card_number,
                    issue_date: profile.cardData.card.issue_date,
                    expiry_date: profile.cardData.card.expiry_date,
                    card_status: profile.cardData.card.status
                  }}
                  design={profile.cardData.design}
                  logos={profile.cardData.logos}
                  qrDataUrl={profile.cardData.qrDataUrl}
                />
              </div>
            )}

            {/* Photo Update (Pending Approval) + Contact-Only Self-Service */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Contact & Academic Update Form */}
              <form onSubmit={saveContactProfile} className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
                <div className="border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
                    <Phone className="w-4 h-4 text-blue-700" />
                    <span>تحديث بيانات التواصل والدراسة</span>
                  </h2>
                  <p className="text-slate-500 mt-0.5">
                    يُسمح بتعديل بيانات التواصل والعنوان والدراسة فقط مع تسجيل كل تعديل في سجل التدقيق.
                  </p>
                </div>

                {contactNotice && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl font-semibold">
                    {contactNotice}
                  </div>
                )}
                {contactError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl font-semibold">
                    {contactError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">رقم الهاتف *</label>
                    <input
                      required
                      dir="ltr"
                      value={contactForm.phone}
                      onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">رقم الواتساب</label>
                    <input
                      dir="ltr"
                      value={contactForm.whatsapp}
                      onChange={(e) => setContactForm((f) => ({ ...f, whatsapp: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">المحافظة</label>
                    <input
                      value={contactForm.governorate}
                      onChange={(e) => setContactForm((f) => ({ ...f, governorate: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">المركز / المنطقة</label>
                    <input
                      value={contactForm.area}
                      onChange={(e) => setContactForm((f) => ({ ...f, area: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">المؤهل التعليمي</label>
                    <input
                      value={contactForm.qualification}
                      onChange={(e) => setContactForm((f) => ({ ...f, qualification: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">الجامعة / المدرسة</label>
                    <input
                      value={contactForm.university_school}
                      onChange={(e) => setContactForm((f) => ({ ...f, university_school: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">التخصص / الكلية</label>
                    <input
                      value={contactForm.major}
                      onChange={(e) => setContactForm((f) => ({ ...f, major: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">الفرقة / سنة التخرج</label>
                    <input
                      value={contactForm.graduation_year}
                      onChange={(e) => setContactForm((f) => ({ ...f, graduation_year: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingContact}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingContact ? 'جارٍ الحفظ...' : 'حفظ تعديلات بيانات التواصل'}</span>
                  </button>
                </div>
              </form>

              {/* Pending Card Photo Upload Panel */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
                <div className="border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold text-slate-950 font-display">تحديث الصورة الشخصية للكارنيه</h2>
                  <p className="text-slate-500 mt-0.5">
                    لا تتغير الصورة الظاهرة على الكارنيه الرسمي إلا بعد مراجعة واعتماد الإدارة.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-center space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-600">الصورة المعتمدة حاليًا</p>
                    <div className="w-20 h-24 mx-auto rounded-lg overflow-hidden border border-slate-200 bg-white">
                      <SafeImage src={m.avatar_url} alt={m.full_name} fallbackTitle={m.full_name} className="w-full h-full object-cover" />
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-center space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-600">حالة آخر صورة مرفوعة</p>
                    {m.pending_avatar_url ? (
                      <div className="space-y-1">
                        <div className="w-20 h-20 mx-auto rounded-lg overflow-hidden border border-amber-300 bg-white">
                          <img src={m.pending_avatar_url} alt="الصورة المعلقة" className="w-full h-full object-cover" />
                        </div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-bold text-[10px] ${
                            m.avatar_approval_status === 'rejected'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {m.avatar_approval_status === 'rejected' ? 'مرفوضة — أعد الرفع' : 'بانتظار مراجعة الإدارة'}
                        </span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 py-6">لا توجد صورة معلقة حاليًا</p>
                    )}
                  </div>
                </div>

                {m.avatar_review_notes && (
                  <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-[11px]">
                    <strong>ملاحظة المراجعة:</strong> {m.avatar_review_notes}
                  </div>
                )}
                {photoNotice && (
                  <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold">
                    {photoNotice}
                  </div>
                )}

                <SmartFileUploader
                  label="رفع أو التقاط صورة شخصية جديدة"
                  hint="يمكنك قص وتدوير الصورة قبل الإرسال ليظهر وجهك بوضوح على الكارنيه."
                  accept="image"
                  enableCrop
                  cameraFacing="user"
                  useAuth
                  uploadUrl="/api/member/photo"
                  value={m.pending_avatar_url || ''}
                  onUploaded={() => {
                    setPhotoNotice('تم إرسال صورتك الجديدة للمراجعة الإدارية بنجاح ✓');
                    void loadProfile();
                  }}
                />
              </div>
            </div>

            {/* Committee Announcements & Notifications */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {profile.committeeAnnouncements?.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                  <h2 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-blue-700" />
                    <span>توجيهات وإعلانات اللجنة ({m.committee_name})</span>
                  </h2>
                  <div className="space-y-2.5">
                    {profile.committeeAnnouncements.map((ann: any) => (
                      <div key={ann.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-bold text-slate-950">{ann.title_ar}</p>
                          <span className="font-mono-num text-[11px] text-slate-500">{String(ann.created_at || '').slice(0, 10)}</span>
                        </div>
                        <p className="text-slate-700 leading-relaxed">{ann.body_ar}</p>
                        <p className="text-[11px] text-slate-500">بواسطة: {ann.author_name}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {profile.notifications?.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                  <h2 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
                    <Bell className="w-4 h-4 text-blue-700" />
                    <span>{t('الإشعارات', 'Notifications')}</span>
                  </h2>
                  <div className="space-y-2.5 max-h-80 overflow-y-auto">
                    {profile.notifications.map((n: any) => (
                      <div key={n.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-slate-900">{n.title_ar}</p>
                          <span className="font-mono-num text-[10px] text-slate-400">{String(n.created_at || '').slice(0, 10)}</span>
                        </div>
                        <p className="text-slate-600">{n.message_ar}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {profile.certificates?.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-950 font-display flex items-center gap-2">
                    <Award className="w-5 h-5 text-blue-700" />
                    <span>{t(`شهاداتي المعتمدة (${profile.certificates.length})`, `My Verified Certificates (${profile.certificates.length})`)}</span>
                  </h2>
                </div>
                <div className="space-y-8">
                  {profile.certificates.map((cert: any) => (
                    <div key={cert.id} className="space-y-3 border-t border-slate-100 pt-6 first:border-t-0 first:pt-0">
                      <CertificateView cert={cert} qrDataUrl={cert.qrDataUrl || ''} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Audit History: Contact Updates + Card Issuance */}
            {(profile.profileLogs?.length > 0 || profile.cardHistory?.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {profile.profileLogs?.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                    <h2 className="text-sm font-bold text-slate-950 font-display flex items-center gap-2">
                      <History className="w-4 h-4 text-blue-700" />
                      <span>سجل تحديثات الملف الشخصي</span>
                    </h2>
                    <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
                      {profile.profileLogs.map((log: any, idx: number) => (
                        <div key={idx} className="py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800">{PROFILE_FIELD_LABELS[log.field_name] || log.field_name}</p>
                            <p className="text-[11px] text-slate-500 truncate font-mono-num">
                              {log.old_value ? `${log.old_value} ← ` : ''}{log.new_value}
                            </p>
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono-num shrink-0">{String(log.created_at || '').slice(0, 16)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {profile.cardHistory?.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                    <h2 className="text-sm font-bold text-slate-950 font-display flex items-center gap-2">
                      <Clock className="w-4 h-4 text-blue-700" />
                      <span>سجل إصدار وتحديثات الكارنيه</span>
                    </h2>
                    <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
                      {profile.cardHistory.map((h: any, idx: number) => (
                        <div key={idx} className="py-2 flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-800">{h.details_ar || h.event_type}</p>
                            <p className="text-[11px] text-slate-500 font-mono-num">كارنيه #{h.card_number}</p>
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono-num shrink-0">{String(h.created_at || '').slice(0, 16)}</span>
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
    </div>
  );
};

export const LoginPage: React.FC = () => {
  const { t, applyAuthSession, navigate } = useApp();
  const [mode, setMode] = useState<'login' | 'bootstrap' | 'recover'>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('recover') === '1') {
      return 'recover';
    }
    return 'login';
  });
  const [recoverTab, setRecoverTab] = useState<'google' | 'member' | 'email' | 'code'>('google');
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [officialEmail, setOfficialEmail] = useState('generationdigitalsafe@gmail.com');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [googleRecover, setGoogleRecover] = useState({
    newPassword: '',
    confirmPassword: '',
    targetEmail: ''
  });
  const [memberRecover, setMemberRecover] = useState({
    email: '',
    identifier: '',
    password: '',
    confirmPassword: ''
  });
  const [emailRecover, setEmailRecover] = useState({
    identifier: '',
    verifyValue: '',
    result: null as null | {
      fullName: string;
      memberNumber: string | null;
      cardNumber: string | null;
      hasEmail: boolean;
      verified: boolean;
      maskedEmail: string;
      email?: string;
      needsVaultSync?: boolean;
      message: string;
    }
  });
  const [codeRecover, setCodeRecover] = useState({
    email: '',
    code: '',
    newPassword: '',
    confirmPassword: '',
    requestSentMsg: ''
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch('/api/auth/setup-status')
      .then((r) => r.json())
      .then((d) => {
        if (d.needsAdminSetup) {
          setNeedsAdminSetup(true);
          setOfficialEmail(d.officialAdminEmail || 'generationdigitalsafe@gmail.com');
        }
      })
      .catch(() => {});
  }, []);

  const redirectAfterAuth = (userObj: any) => {
    if (userObj?.adminRole) {
      navigate('/admin');
    } else {
      navigate('/member');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const endpoint = mode === 'bootstrap' ? '/api/auth/bootstrap-admin' : '/api/auth/login';
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشلت العملية');
      applyAuthSession(data.user || null, data.token || null);
      redirectAfterAuth(data.user);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async (action: 'login' | 'reset_password') => {
    setError('');
    setNotice('');
    if (action === 'reset_password') {
      if (googleRecover.newPassword.length < 8) {
        setError('كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.');
        return;
      }
      if (googleRecover.newPassword !== googleRecover.confirmPassword) {
        setError('كلمتا المرور غير متطابقتين.');
        return;
      }
    }

    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch('/api/auth/google-recover-or-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_token: idToken,
          action,
          new_password: action === 'reset_password' ? googleRecover.newPassword : '',
          target_email: action === 'reset_password' ? googleRecover.targetEmail : ''
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر التحقق من حساب جوجل');
      applyAuthSession(data.user || null, data.token || null);
      redirectAfterAuth(data.user);
    } catch (e: any) {
      const code = String(e?.code || '');
      if (code === 'auth/popup-closed-by-user') {
        setError('تم إغلاق نافذة تسجيل الدخول بحساب جوجل قبل إتمام التحقق.');
      } else if (code === 'auth/popup-blocked') {
        setError('حظر المتصفح نافذة التحقق من جوجل؛ يرجى السماح بالنوافذ المنبثقة لهذا الموقع وإعادة المحاولة.');
      } else {
        setError(e?.message || 'تعذر إتمام المصادقة بحساب جوجل');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleMemberRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (memberRecover.password.length < 8) {
      setError('كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.');
      return;
    }
    if (memberRecover.password !== memberRecover.confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/activate-member-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: memberRecover.email.trim(),
          identifier: normalizeArabicDigits(memberRecover.identifier).trim(),
          password: memberRecover.password
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر استرجاع حساب العضو');
      applyAuthSession(data.user || null, data.token || null);
      redirectAfterAuth(data.user);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: codeRecover.email.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تسجيل طلب الاستعادة');
      setCodeRecover((prev) => ({ ...prev, requestSentMsg: data.message || 'تم تسجيل طلب الاستعادة.' }));
      setNotice(data.message || 'تم تسجيل طلب الاستعادة بنجاح.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (codeRecover.newPassword.length < 8) {
      setError('كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.');
      return;
    }
    if (codeRecover.newPassword !== codeRecover.confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: codeRecover.email.trim(),
          code: codeRecover.code.trim(),
          new_password: codeRecover.newPassword
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'رمز الاستعادة غير صحيح أو منتهي الصلاحية');
      applyAuthSession(data.user || null, data.token || null);
      redirectAfterAuth(data.user);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/recover-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: emailRecover.identifier.trim(),
          verify_value: emailRecover.verifyValue.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر العثور على سجل مطابق');
      setEmailRecover((prev) => ({ ...prev, result: data }));
    } catch (e: any) {
      setEmailRecover((prev) => ({ ...prev, result: null }));
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-slate-50 min-h-[80vh] flex items-center justify-center px-4 py-12">
      <div className={`${mode === 'recover' ? 'max-w-lg' : 'max-w-md'} w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm`}>
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-slate-950 font-display">
            {mode === 'bootstrap'
              ? t('تفعيل حساب المدير العام الأول', 'Activate Super Admin Account')
              : mode === 'recover'
                ? t('استرجاع وتعيين كلمة المرور', 'Password Recovery & Reset')
                : t('تسجيل الدخول إلى المنصة', 'Platform Login')}
          </h1>
          <p className="text-xs text-slate-600">{t('مبادرة جيل رقمي آمن — SAFE DIGITAL GENERATION', 'Safe Digital Generation Initiative')}</p>
        </div>

        {needsAdminSetup && mode === 'login' && (
          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 space-y-2">
            <p className="font-semibold">{t('تهيئة المنصة لأول مرة:', 'First-time Platform Setup:')}</p>
            <p>{t('لم يتم إنشاء حساب المدير العام بعد. يمكنك تفعيل البريد الإداري الرسمي وتعيين كلمة المرور الخاصة بك الآن.', 'No Super Admin exists yet. Activate the official admin email now.')}</p>
            <button
              type="button"
              onClick={() => {
                setMode('bootstrap');
                setForm({ name: 'المدير العام — جيل رقمي آمن', email: officialEmail, password: '' });
              }}
              className="px-3 py-1.5 bg-blue-700 text-white rounded-lg font-semibold"
            >
              {t('تفعيل حساب المدير العام', 'Activate Super Admin')}
            </button>
          </div>
        )}

        {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl leading-relaxed">{error}</div>}
        {notice && <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl leading-relaxed">{notice}</div>}

        {mode === 'recover' ? (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 leading-relaxed flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <p>
                {t(
                  'تُحفظ كلمات المرور بتشفير أمني غير قابل للعكس لحماية الحسابات؛ يمكنك هنا تعيين كلمة مرور جديدة فوراً عبر التحقق الموثق.',
                  'Passwords are one-way encrypted for account security. Verify your identity below to set a brand-new password immediately.'
                )}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => { setRecoverTab('google'); setError(''); setNotice(''); }}
                className={`py-2 px-2 rounded-lg font-bold transition ${recoverTab === 'google' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {t('حساب جوجل', 'Google Auth')}
              </button>
              <button
                type="button"
                onClick={() => { setRecoverTab('member'); setError(''); setNotice(''); }}
                className={`py-2 px-2 rounded-lg font-bold transition ${recoverTab === 'member' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {t('بيانات العضوية', 'Member Info')}
              </button>
              <button
                type="button"
                onClick={() => { setRecoverTab('email'); setError(''); setNotice(''); }}
                className={`py-2 px-2 rounded-lg font-bold transition ${recoverTab === 'email' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {t('استرجاع الإيميل', 'Find Email')}
              </button>
              <button
                type="button"
                onClick={() => { setRecoverTab('code'); setError(''); setNotice(''); }}
                className={`py-2 px-2 rounded-lg font-bold transition ${recoverTab === 'code' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {t('رمز الاستعادة', 'Reset Code')}
              </button>
            </div>

            {recoverTab === 'google' && (
              <div className="space-y-3 border border-slate-200 rounded-xl p-4">
                <p className="text-slate-600 leading-relaxed">
                  {t(
                    'موصى به للمؤسس والإدارة والأعضاء: أدخل كلمة المرور الجديدة ثم اضغط زر التحقق بحساب جوجل لاعتمادها وتفعيل حسابك فوراً.',
                    'Recommended for founders, admins & members: enter a new password then verify your Google account.'
                  )}
                </p>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('كلمة المرور الجديدة (8 أحرف على الأقل) *', 'New Password (8+ chars) *')}</label>
                  <input
                    type="password"
                    minLength={8}
                    value={googleRecover.newPassword}
                    onChange={(e) => setGoogleRecover({ ...googleRecover, newPassword: e.target.value })}
                    placeholder="********"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('تأكيد كلمة المرور الجديدة *', 'Confirm New Password *')}</label>
                  <input
                    type="password"
                    minLength={8}
                    value={googleRecover.confirmPassword}
                    onChange={(e) => setGoogleRecover({ ...googleRecover, confirmPassword: e.target.value })}
                    placeholder="********"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('الحساب المستهدف (اختياري للإدارة)', 'Target Account (Optional for Admin)')}</label>
                  <select
                    value={googleRecover.targetEmail}
                    onChange={(e) => setGoogleRecover({ ...googleRecover, targetEmail: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="">{t('الحساب المطابق لبريد جوجل مباشرة (تلقائي)', 'Match my signed-in Google email (Auto)')}</option>
                    <option value="generationdigitalsafe@gmail.com">generationdigitalsafe@gmail.com (البريد الرسمي للمبادرة)</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleGoogleAuth('reset_password')}
                  className="w-full py-2.5 bg-slate-950 hover:bg-slate-900 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 text-cyan-300" />
                  <span>{loading ? t('جارٍ التحقق...', 'Verifying...') : t('التحقق بحساب جوجل وتعيين كلمة المرور', 'Verify with Google & Set Password')}</span>
                </button>
              </div>
            )}

            {recoverTab === 'member' && (
              <form onSubmit={handleMemberRecover} className="space-y-3 border border-slate-200 rounded-xl p-4">
                <p className="text-slate-600 leading-relaxed">
                  {t(
                    'للأعضاء المسجلين: أدخل البريد الإلكتروني المسجل مع رقم الهاتف أو رقم العضوية أو رقم الطلب لإعادة تعيين كلمة المرور.',
                    'For registered members: enter your registered email plus phone, member number, or application number.'
                  )}
                </p>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('البريد الإلكتروني المسجل *', 'Registered Email *')}</label>
                  <input
                    required
                    type="email"
                    value={memberRecover.email}
                    onChange={(e) => setMemberRecover({ ...memberRecover, email: e.target.value })}
                    placeholder="member@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('رقم الهاتف أو رقم العضوية أو رقم الطلب *', 'Phone / Member # / Application # *')}</label>
                  <input
                    required
                    value={memberRecover.identifier}
                    onChange={(e) => setMemberRecover({ ...memberRecover, identifier: e.target.value })}
                    placeholder="010... أو 000005"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">{t('كلمة المرور الجديدة *', 'New Password *')}</label>
                    <input
                      required
                      type="password"
                      minLength={8}
                      value={memberRecover.password}
                      onChange={(e) => setMemberRecover({ ...memberRecover, password: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">{t('تأكيد كلمة المرور *', 'Confirm *')}</label>
                    <input
                      required
                      type="password"
                      minLength={8}
                      value={memberRecover.confirmPassword}
                      onChange={(e) => setMemberRecover({ ...memberRecover, confirmPassword: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold disabled:opacity-60"
                >
                  {loading ? t('جارٍ التحقق...', 'Processing...') : t('تفعيل / استرجاع حساب العضو', 'Recover Member Account')}
                </button>
              </form>
            )}

            {recoverTab === 'email' && (
              <div className="space-y-3 border border-slate-200 rounded-xl p-4">
                <p className="text-slate-600 leading-relaxed">
                  {t(
                    'إذا نسيت البريد الإلكتروني المسجل به: أدخل رقم العضوية أو الكارنيه (مثل 000005) مع رقم الهاتف أو الرقم القومي المسجل لإظهار الإيميل المستخدم بالكامل.',
                    'Forgot your registered email? Enter your Member/Card # (e.g. 000005) and Phone or National ID to reveal your email.'
                  )}
                </p>
                <form onSubmit={handleEmailLookup} className="space-y-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">{t('رقم العضوية أو الكارنيه أو رقم الطلب *', 'Member / Card / Application # *')}</label>
                    <input
                      required
                      value={emailRecover.identifier}
                      onChange={(e) => setEmailRecover({ ...emailRecover, identifier: e.target.value })}
                      placeholder="مثال: 000005 أو 000006"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">{t('رقم الهاتف أو الرقم القومي للتحقق (اختياري)', 'Registered Phone or National ID (Optional Verification)')}</label>
                    <input
                      value={emailRecover.verifyValue}
                      onChange={(e) => setEmailRecover({ ...emailRecover, verifyValue: e.target.value })}
                      placeholder="010... أو الرقم القومي لإظهار البريد كاملاً"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{loading ? t('جارٍ البحث...', 'Searching...') : t('استرجاع الإيميل المستخدم', 'Lookup Registered Email')}</span>
                  </button>
                </form>

                {emailRecover.result && (
                  <div className={`p-3.5 rounded-xl border space-y-2 ${emailRecover.result.hasEmail ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-amber-50 border-amber-200 text-amber-950'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">{emailRecover.result.fullName || 'عضو مسجل'}</span>
                      {emailRecover.result.memberNumber && (
                        <span className="font-mono-num text-[11px] bg-white px-2 py-0.5 rounded border border-slate-200">
                          رقم العضوية: {emailRecover.result.memberNumber}
                        </span>
                      )}
                    </div>
                    <p className="leading-relaxed">{emailRecover.result.message}</p>
                    {emailRecover.result.hasEmail && (
                      <div className="bg-white border border-emerald-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono-num font-bold text-slate-900">
                          {emailRecover.result.verified && emailRecover.result.email
                            ? emailRecover.result.email
                            : emailRecover.result.maskedEmail}
                        </span>
                        {emailRecover.result.verified && emailRecover.result.email && (
                          <button
                            type="button"
                            onClick={() => {
                              const resolved = emailRecover.result?.email || '';
                              setMemberRecover((p) => ({ ...p, email: resolved, identifier: emailRecover.result?.memberNumber || emailRecover.identifier }));
                              setCodeRecover((p) => ({ ...p, email: resolved }));
                              setRecoverTab('member');
                            }}
                            className="px-2.5 py-1 bg-blue-700 text-white rounded-md font-semibold"
                          >
                            استعادة كلمة المرور بهذا الإيميل
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {recoverTab === 'code' && (
              <div className="space-y-3">
                <form onSubmit={handleRequestCode} className="space-y-2.5 border border-slate-200 rounded-xl p-4">
                  <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <MailCheck className="w-4 h-4 text-blue-700" />
                    <span>{t('1. طلب رمز استعادة مؤقت من الإدارة العليا', '1. Request Temporary Reset Code')}</span>
                  </h3>
                  <div className="flex gap-2">
                    <input
                      required
                      type="email"
                      value={codeRecover.email}
                      onChange={(e) => setCodeRecover({ ...codeRecover, email: e.target.value })}
                      placeholder="name@example.com"
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="px-3.5 py-2 bg-slate-900 text-white rounded-xl font-semibold whitespace-nowrap"
                    >
                      {t('إرسال الطلب', 'Request Code')}
                    </button>
                  </div>
                  {codeRecover.requestSentMsg && (
                    <p className="text-[11px] text-slate-600 leading-relaxed">{codeRecover.requestSentMsg}</p>
                  )}
                </form>

                <form onSubmit={handleResetWithCode} className="space-y-2.5 border border-slate-200 rounded-xl p-4">
                  <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-blue-700" />
                    <span>{t('2. إدخال الرمز المؤقت وتعيين كلمة المرور', '2. Enter Code & Set Password')}</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t('البريد الإلكتروني *', 'Email *')}</label>
                      <input
                        required
                        type="email"
                        value={codeRecover.email}
                        onChange={(e) => setCodeRecover({ ...codeRecover, email: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t('رمز الاستعادة المؤقت *', 'Temporary Code *')}</label>
                      <input
                        required
                        value={codeRecover.code}
                        onChange={(e) => setCodeRecover({ ...codeRecover, code: e.target.value.toUpperCase() })}
                        placeholder="مثال: A1B2C3D4E5"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num uppercase"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t('كلمة المرور الجديدة *', 'New Password *')}</label>
                      <input
                        required
                        type="password"
                        minLength={8}
                        value={codeRecover.newPassword}
                        onChange={(e) => setCodeRecover({ ...codeRecover, newPassword: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">{t('تأكيد كلمة المرور *', 'Confirm *')}</label>
                      <input
                        required
                        type="password"
                        minLength={8}
                        value={codeRecover.confirmPassword}
                        onChange={(e) => setCodeRecover({ ...codeRecover, confirmPassword: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold disabled:opacity-60"
                  >
                    {loading ? t('جارٍ التعيين...', 'Applying...') : t('تعيين كلمة المرور والدخول', 'Reset Password & Sign In')}
                  </button>
                </form>
              </div>
            )}

            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); setNotice(''); }}
              className="w-full py-2 border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50 font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>{t('العودة إلى تسجيل الدخول', 'Back to Login')}</span>
            </button>
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'bootstrap' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('الاسم الكامل', 'Full Name')}</label>
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('البريد الإلكتروني', 'Email')}</label>
                <input
                  required
                  type="email"
                  readOnly={mode === 'bootstrap'}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder={mode === 'bootstrap' ? officialEmail : 'name@example.com'}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl read-only:bg-slate-100"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">{t('كلمة المرور', 'Password')}</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setNotice('');
                        setMode('recover');
                        setRecoverTab('google');
                        if (form.email) {
                          setMemberRecover((p) => ({ ...p, email: form.email }));
                          setCodeRecover((p) => ({ ...p, email: form.email }));
                        }
                      }}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      {t('نسيت كلمة المرور؟', 'Forgot password?')}
                    </button>
                  )}
                </div>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="********"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                />
              </div>

              <button type="submit" disabled={loading} className="w-full py-3 text-sm font-semibold text-white rounded-xl disabled:opacity-60" style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}>
                {loading
                  ? t('جارٍ التنفيذ...', 'Processing...')
                  : mode === 'bootstrap'
                    ? t('إنشاء وتفعيل حساب المدير العام', 'Create & Activate Super Admin')
                    : t('دخول', 'Sign In')}
              </button>
            </form>

            {mode === 'login' && (
              <div className="space-y-3">
                <div className="relative flex items-center justify-center">
                  <div className="border-t border-slate-200 w-full" />
                  <span className="bg-white px-3 text-[11px] text-slate-400 whitespace-nowrap">{t('أو التحقق المباشر', 'Or Quick Auth')}</span>
                  <div className="border-t border-slate-200 w-full" />
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleGoogleAuth('login')}
                  className="w-full py-2.5 px-4 border border-slate-300 hover:bg-slate-50 rounded-xl text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                  <span>{t('الدخول بحساب جوجل الموثق (Google)', 'Sign in with Verified Google Account')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('recover');
                    setRecoverTab('google');
                    if (form.email) {
                      setMemberRecover((p) => ({ ...p, email: form.email }));
                      setCodeRecover((p) => ({ ...p, email: form.email }));
                    }
                  }}
                  className="w-full py-2 px-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-blue-700" />
                  <span>{t('استرجاع كلمة المرور أو تعيين كلمة مرور جديدة', 'Recover / Reset Password')}</span>
                </button>
              </div>
            )}

            {mode !== 'bootstrap' && (
              <div className="pt-3 border-t border-slate-100 text-center space-y-1.5">
                <p className="text-xs text-slate-600">{t('عضو جديد وتريد الانضمام للمبادرة؟', 'New applicant looking to join?')}</p>
                <button
                  type="button"
                  onClick={() => navigate('/join')}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline"
                >
                  {t('قدّم طلب الانضمام وأنشئ كلمة المرور الآن', 'Submit membership application & create password')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
