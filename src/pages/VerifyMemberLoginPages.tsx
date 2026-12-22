import React, { useEffect, useRef, useState } from 'react';
import { Award, Camera, CheckCircle2, CreditCard, GraduationCap, KeyRound, LogOut, QrCode, Search, ShieldAlert, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ElectronicCardView } from '../components/ElectronicCardView';
import { CertificateView } from '../components/CertificateView';
import { MyAcademyTab } from '../components/MyAcademyTab';
import { StrongPasswordField } from '../components/StrongPasswordField';
import { ImageCropperModal } from '../components/ImageCropperModal';
import { apiFetch } from '../lib/authFetch';
import { authFetch, OFFICIAL_APP_NAME, OFFICIAL_SUPPORT_EMAIL, signInWithGoogle } from '../lib/firebase';
import { normalizeArabicDigits, parseEgyptianNationalId, type ParsedEgyptianNationalId } from '../lib/egyptianNationalId';
import { evaluatePasswordPolicy } from '../lib/passwordPolicy';
import { looksLikeCertificateCode } from '../lib/arabicNormalize';
import { trackEvent } from '../lib/analytics';

export const VerifyPage: React.FC = () => {
  const { t, navigate } = useApp();
  const [mode, setMode] = useState<'card' | 'cert' | 'nid' | 'trainer'>('card');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cardRes, setCardRes] = useState<any>(null);
  const [certRes, setCertRes] = useState<any>(null);
  const [certMatches, setCertMatches] = useState<any[]>([]);
  const [trainerRes, setTrainerRes] = useState<any>(null);
  const [nidCivil, setNidCivil] = useState<ParsedEgyptianNationalId | null>(null);

  const runVerify = async (type: 'card' | 'cert' | 'nid' | 'trainer', code: string) => {
    const normalized = normalizeArabicDigits(code).trim();
    if (!normalized) return;
    setLoading(true);
    setError('');
    setCardRes(null);
    setCertRes(null);
    setCertMatches([]);
    setTrainerRes(null);
    setNidCivil(null);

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
        const res = await fetch(`/api/public/verify/card/${encodeURIComponent(parsed.clean)}`);
        if (res.ok) {
          const data = await res.json();
          setCardRes(data);
          trackEvent('verify_lookup', { mode: 'nid', found: true, civil_valid: true });
        } else {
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
      // Auto-route certificate codes entered on the default card tab
      const effectiveType: 'card' | 'cert' | 'trainer' =
        type === 'card' && looksLikeCertificateCode(normalized) ? 'cert' : type;

      const url =
        effectiveType === 'card'
          ? `/api/public/verify/card/${encodeURIComponent(normalized)}`
          : effectiveType === 'trainer'
            ? `/api/public/trainers/verify/${encodeURIComponent(normalized)}`
            : `/api/public/verify/certificate/${encodeURIComponent(normalized)}`;
      const res = await fetch(url);
      const data = await res.json();

      // If card lookup misses on a non-numeric query (e.g. Arabic name), auto-fallback to certificates
      if (!res.ok && effectiveType === 'card' && !/^\d+$/.test(normalized)) {
        const certResFallback = await fetch(`/api/public/verify/certificate/${encodeURIComponent(normalized)}`);
        if (certResFallback.ok) {
          const certData = await certResFallback.json();
          setMode('cert');
          if (certData.multiple && Array.isArray(certData.matches)) setCertMatches(certData.matches);
          else setCertRes(certData);
          trackEvent('verify_lookup', { mode: 'cert', found: true, auto_fallback: true });
          return;
        }
      }

      if (!res.ok) throw new Error(data.error || 'غير موجود');
      if (effectiveType !== type) setMode(effectiveType);
      if (effectiveType === 'card') setCardRes(data);
      else if (effectiveType === 'trainer') setTrainerRes(data);
      else if (data.multiple && Array.isArray(data.matches)) setCertMatches(data.matches);
      else setCertRes(data);
      trackEvent('verify_lookup', { mode: effectiveType, found: true });
    } catch (e: any) {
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
    const trainer = params.get('trainer');
    if (trainer) {
      setMode('trainer');
      setQuery(trainer);
      runVerify('trainer', trainer);
    } else if (nid) {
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

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <div className="inline-flex items-center gap-2 text-cyan-400 text-xs font-semibold">
            <QrCode className="w-4 h-4" />
            <span>{t('نظام التوثيق والتحقق الرقمي', 'QR Digital Verification')}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('التحقق من صحة العضوية والشهادات والرقم القومي', 'Verify Cards, Certificates & National ID')}</h1>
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
                setCertRes(null);
                setCertMatches([]);
                setTrainerRes(null);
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
                setCertMatches([]);
                setTrainerRes(null);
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
                setCardRes(null);
                setTrainerRes(null);
                setCertMatches([]);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border ${
                mode === 'cert' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>{t('التحقق من الشهادة الإلكترونية', 'Verify Certificate')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('trainer');
                setError('');
                setNidCivil(null);
                setCardRes(null);
                setCertRes(null);
                setCertMatches([]);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border ${
                mode === 'trainer' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>{t('التحقق من بطاقة مدرب معتمد', 'Verify Certified Trainer')}</span>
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
              inputMode={mode === 'nid' ? 'numeric' : undefined}
              maxLength={mode === 'nid' ? 14 : undefined}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === 'nid'
                  ? t('أدخل الرقم القومي المصري المكون من 14 رقمًا لفحصه والتحقق من العضوية', 'Enter 14-digit Egyptian National ID')
                  : mode === 'card'
                    ? t('أدخل رقم العضوية، الكارنيه، الرقم القومي، أو رقم/اسم صاحب الشهادة', 'Enter Member No., Card No., National ID, or Certificate No./Name')
                    : mode === 'trainer'
                      ? t('أدخل رقم المدرب المعتمد (TRN-2026-...) أو رقم البطاقة (TRN-CARD-...)', 'Enter Certified Trainer No. (TRN-2026-...) or Card No.')
                      : t('أدخل رقم الشهادة (GD-2026-001) أو اسم صاحب الشهادة', 'Enter Certificate Number (GD-2026-001) or Recipient Name')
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
                  <p className="text-xs text-slate-500 font-mono-num">{nidCivil.clean}</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                {t('رقم قومي مصري صحيح (14 رقمًا)', 'Valid Egyptian National ID (14 digits)')}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 p-4">
              <div>
                <p className="text-xs text-slate-500 mb-1">{t('تاريخ الميلاد', 'Birth Date')}</p>
                <p className="text-sm sm:text-base font-bold text-slate-900">{nidCivil.birthDateAr}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">{t('النوع', 'Gender')}</p>
                <p className="text-sm sm:text-base font-bold text-slate-900">{nidCivil.gender}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">{t('السن', 'Age')}</p>
                <p className="text-sm sm:text-base font-bold text-slate-900 font-mono-num">{nidCivil.age} {t('سنة', 'yrs')}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">{t('محافظة الميلاد', 'Birth Governorate')}</p>
                <p className="text-sm sm:text-base font-bold text-slate-900">
                  {nidCivil.governorate} <span className="text-xs font-mono-num text-slate-500">({nidCivil.governorateCode})</span>
                </p>
              </div>
            </div>

            {!cardRes && (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
                <span>{t('الرقم القومي صحيح مدنيًا، ولا يوجد له كارنيه عضوية نشط مسجل بالمبادرة حاليًا.', 'National ID is civilly valid, with no active initiative card registered under this ID.')}</span>
                <a
                  href="/join"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate('/join');
                    }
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
            <div
              className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm font-semibold ${
                cardRes.valid
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : cardRes.isLegacy
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-3">
                {cardRes.valid ? <ShieldCheck className="w-5 h-5 shrink-0" /> : <ShieldAlert className="w-5 h-5 shrink-0" />}
                <div>
                  <p>
                    {cardRes.valid
                      ? !cardRes.card.expiry_date
                        ? t(`عضوية قيادية موثقة وسارية (دائمة) — ${cardRes.card.full_name}`, `Verified Permanent Leadership Card — ${cardRes.card.full_name}`)
                        : t(`عضوية موثقة وسارية — ${cardRes.card.full_name}`, `Verified Active Membership — ${cardRes.card.full_name}`)
                      : cardRes.isLegacy
                        ? t('نسخة كارنيه قديمة مؤرشفة — تم استبدالها بالتصميم الرسمي الجديد عند اعتماد الإدارة', 'Archived legacy card version')
                        : t(`الوثيقة موقوفة حاليًا — ${cardRes.card.full_name}`, `Membership card suspended — ${cardRes.card.full_name}`)}
                  </p>
                  {cardRes.card?.suspend_reason && !cardRes.valid && (
                    <p className="text-xs font-normal mt-0.5">سبب الإيقاف: {cardRes.card.suspend_reason}</p>
                  )}
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-bold shrink-0 ${
                  cardRes.valid ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                }`}
              >
                الحالة: {cardRes.statusLabel || (cardRes.valid ? 'سارية' : 'موقوفة')}
              </span>
            </div>
            {!cardRes.isLegacy && (
              <ElectronicCardView
                member={cardRes.card}
                design={cardRes.design}
                logos={cardRes.logos}
                qrDataUrl={cardRes.qrDataUrl}
                allowDownload={cardRes.valid}
              />
            )}
          </div>
        )}

        {certMatches.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0B2545] font-display">
                {t(`تم العثور على ${certMatches.length} شهادات مطابقة — اختر الشهادة لعرضها`, `Found ${certMatches.length} matching certificates — select one to view`)}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {certMatches.map((m) => (
                <button
                  key={m.certificate_number}
                  type="button"
                  onClick={() => {
                    setQuery(m.certificate_number);
                    runVerify('cert', m.certificate_number);
                  }}
                  className="text-start p-4 rounded-xl border border-slate-200 hover:border-[#13A89E] hover:bg-[#13A89E]/5 transition space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-[#0B2545]">{m.recipient_name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                        m.valid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {m.statusLabel}
                    </span>
                  </div>
                  <p className="text-xs font-mono-num font-bold text-[#0E877F]">{m.certificate_number}</p>
                  <p className="text-xs text-slate-600 line-clamp-1">{m.course_title}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {certRes && (
          <div className="space-y-6">
            <div
              className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm font-semibold ${
                certRes.valid ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <div>
                  <p>
                    {certRes.valid
                      ? t(`شهادة تدريبية معتمدة وسارية — صادرة باسم ${certRes.certificate.recipient_name}`, `Verified Valid Certificate — ${certRes.certificate.recipient_name}`)
                      : t('هذه الشهادة موقوفة أو غير منشورة حاليًا', 'This certificate is currently suspended or unpublished')}
                  </p>
                  {certRes.certificate?.status_reason && !certRes.valid && (
                    <p className="text-xs font-normal mt-0.5">سبب الإيقاف: {certRes.certificate.status_reason}</p>
                  )}
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-bold shrink-0 ${
                  certRes.valid ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                }`}
              >
                الحالة: {certRes.statusLabel || (certRes.valid ? 'سارية' : 'موقوفة')}
              </span>
            </div>
            <CertificateView cert={certRes.certificate} qrDataUrl={certRes.qrDataUrl} compactActions={!certRes.valid} />
          </div>
        )}

        {trainerRes && trainerRes.trainer && (
          <div className="space-y-5">
            <div
              className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm font-semibold ${
                trainerRes.valid ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-3">
                {trainerRes.valid ? <ShieldCheck className="w-5 h-5 shrink-0" /> : <ShieldAlert className="w-5 h-5 shrink-0" />}
                <p>
                  {trainerRes.valid
                    ? t(`مدرب معتمد ساري الصلاحية — ${trainerRes.trainer.full_name}`, `Verified Certified Trainer — ${trainerRes.trainer.full_name}`)
                    : t(`اعتماد المدرب غير نشط حاليًا — ${trainerRes.trainer.full_name}`, `Trainer accreditation inactive — ${trainerRes.trainer.full_name}`)}
                </p>
              </div>
              <span className={`px-3 py-1 rounded-lg text-xs font-bold shrink-0 ${trainerRes.valid ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>
                {trainerRes.statusLabel}
              </span>
            </div>

            <div className="bg-[#0a192f] text-white rounded-2xl p-6 sm:p-8 border border-slate-800 shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="space-y-3 flex-1">
                <div className="inline-flex items-center gap-2 text-cyan-400 text-xs font-bold">
                  <GraduationCap className="w-4 h-4" />
                  <span>{t('البطاقة الإلكترونية للمدرب المعتمد', 'Certified Trainer Electronic Card')}</span>
                </div>
                <h2 className="text-2xl font-bold font-display">{trainerRes.trainer.full_name}</h2>
                <p className="text-sm text-sky-200 font-semibold">{trainerRes.trainer.main_specialization}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 text-xs">
                  <div>
                    <p className="text-slate-400">{t('رقم المدرب', 'Trainer No.')}</p>
                    <p className="font-mono-num font-bold text-cyan-300 mt-0.5">{trainerRes.trainer.trainer_number}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">{t('رقم البطاقة', 'Card No.')}</p>
                    <p className="font-mono-num font-bold mt-0.5">{trainerRes.trainer.card_number}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">{t('المحافظة', 'Governorate')}</p>
                    <p className="font-semibold mt-0.5">{trainerRes.trainer.governorate}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">{t('سنوات الخبرة', 'Experience')}</p>
                    <p className="font-mono-num font-semibold mt-0.5">{trainerRes.trainer.years_of_experience} {t('سنوات', 'yrs')}</p>
                  </div>
                </div>
                <p className="text-xs text-slate-300 border-t border-white/10 pt-3">
                  {t('جهة الاعتماد:', 'Accrediting Body:')} {trainerRes.trainer.accrediting_body}
                </p>
              </div>
              {trainerRes.qrDataUrl && (
                <div className="bg-white p-2.5 rounded-xl shrink-0">
                  <img src={trainerRes.qrDataUrl} alt="Trainer QR Verification" className="w-28 h-28" />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const MemberPortalPage: React.FC<{ initialTab?: 'card' | 'certificates' | 'academy' }> = ({ initialTab = 'card' }) => {
  const { user, lang, t, navigate, logout } = useApp();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'card' | 'certificates' | 'academy'>(initialTab);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingCropAvatar, setPendingCropAvatar] = useState<File | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showPwModal, setShowPwModal] = useState(false);
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwNotice, setPwNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadProfile = () => {
    if (!user) {
      setLoading(false);
      return;
    }
    apiFetch('/api/member/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProfile(d))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    loadProfile();
  }, [user]);

  const handleUploadCroppedAvatar = async (croppedFile: File) => {
    setAvatarBusy(true);
    setAvatarNotice(null);
    try {
      const fd = new FormData();
      fd.append('file', croppedFile);
      const res = await apiFetch('/api/member/request-avatar-change', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'تعذر إرسال طلب تغيير الصورة.');
      setAvatarNotice({ type: 'ok', text: data.message || 'تم إرسال طلب تغيير الصورة للمراجعة.' });
      loadProfile();
    } catch (e: any) {
      setAvatarNotice({ type: 'err', text: e?.message || 'حدث خطأ أثناء رفع الصورة.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwNotice(null);
    const pwEval = evaluatePasswordPolicy(pwForm.new_password, {
      phone: profile?.member?.phone || '',
      email: user?.email || ''
    });
    if (!pwEval.valid) {
      setPwNotice({ type: 'err', text: pwEval.errorsAr[0] });
      return;
    }
    if (pwForm.new_password !== pwForm.confirm_password) {
      setPwNotice({ type: 'err', text: 'كلمتا المرور غير متطابقتين.' });
      return;
    }
    setPwBusy(true);
    try {
      const res = await apiFetch('/api/member/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pwForm)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث كلمة المرور.');
      setPwNotice({ type: 'ok', text: data.message || 'تم تغيير كلمة المرور بنجاح.' });
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
    } catch (err: any) {
      setPwNotice({ type: 'err', text: err?.message || 'حدث خطأ.' });
    } finally {
      setPwBusy(false);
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

  const certificates: any[] = profile?.certificates || [];

  return (
    <div className="bg-slate-50 min-h-screen py-10">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <UserCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-950 font-display">{user.name}</h1>
              <p className="text-xs text-slate-500 font-mono-num">{user.email}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPwNotice(null);
                setShowPwModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[#13A89E] text-[#0E877F] bg-[#13A89E]/5 rounded-lg hover:bg-[#13A89E]/15 transition"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{t('تغيير كلمة المرور', 'Change Password')}</span>
            </button>
            {user.adminRole && (
              <button type="button" onClick={() => navigate('/admin')} className="px-4 py-2 text-xs font-semibold bg-[#0B2545] text-white rounded-lg">
                {t('فتح لوحة الإدارة', 'Open Admin')}
              </button>
            )}
            <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50">
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('تسجيل الخروج', 'Logout')}</span>
            </button>
          </div>
        </div>

        {/* Portal Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('card')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
              tab === 'card' ? 'bg-[#071f4b] text-white border-[#071f4b]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>{t('الكارنيه الإلكتروني والملف', 'Membership Card & Profile')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('certificates')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
              tab === 'certificates' ? 'bg-[#071f4b] text-white border-[#071f4b]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>{t(`شهاداتي التدريبية (${certificates.length})`, `My Training Certificates (${certificates.length})`)}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('academy')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
              tab === 'academy' ? 'bg-[#071f4b] text-white border-[#071f4b]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>{t('أكاديميتي التدريبية', 'My Academy')}</span>
          </button>
        </div>

        {loading ? (
          <div className="text-center py-12 text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>
        ) : tab === 'academy' ? (
          <MyAcademyTab />
        ) : !profile?.member ? (
          <div className="space-y-6">
            {tab === 'certificates' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 space-y-6">
                <h2 className="text-lg font-bold text-slate-950 font-display flex items-center gap-2">
                  <Award className="w-5 h-5 text-blue-700" />
                  <span>{t('شهاداتي التدريبية', 'My Training Certificates')}</span>
                </h2>
                {certificates.length === 0 ? (
                  <p className="text-sm text-slate-600 text-center py-8 bg-slate-50 border border-dashed border-slate-200 rounded-xl">
                    لا توجد شهادات تدريبية معتمدة مسجلة لحسابك حتى الآن.
                  </p>
                ) : (
                  <div className="space-y-8">
                    {certificates.map((cert: any) => (
                      <div key={cert.id} className="space-y-3 border-t border-slate-100 pt-6 first:border-t-0 first:pt-0">
                        <CertificateView cert={cert} qrDataUrl={cert.qrDataUrl || ''} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                <h2 className="text-lg font-bold text-slate-900">{t('حسابك غير مرتبط بملف عضوية معتمد بعد', 'No active membership profile linked yet')}</h2>
                <p className="text-sm text-slate-600">{t('إذا قدمت طلب عضوية بنفس البريد الإلكتروني، سيظهر كارنيهك الإلكتروني هنا تلقائيًا بمجرد موافقة الإدارة.', 'Once your application with this email is approved, your electronic card will appear here automatically.')}</p>
                <button type="button" onClick={() => navigate('/join')} className="px-5 py-2.5 bg-blue-700 text-white rounded-xl text-sm font-semibold">
                  {t('تقديم أو متابعة طلب العضوية', 'Apply or Track Application')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {tab === 'card' && (
              <>
                {profile.cardData ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-lg font-bold text-[#0B2545] font-display">{t('الكارنيه الإلكتروني الرسمي', 'Official Electronic Membership Card')}</h2>
                      <div className="flex items-center gap-2">
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            if (!/\.(jpe?g|png|webp)$/i.test(f.name) || f.size > 5 * 1024 * 1024) {
                              setAvatarNotice({ type: 'err', text: 'يُسمح فقط بصور JPG أو JPEG أو PNG أو WebP وبحد أقصى 5 ميجابايت.' });
                              return;
                            }
                            setPendingCropAvatar(f);
                          }}
                        />
                        <button
                          type="button"
                          disabled={avatarBusy}
                          onClick={() => avatarInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#13A89E] bg-[#13A89E]/10 hover:bg-[#13A89E]/20 text-[#0E877F] text-xs font-bold transition disabled:opacity-60"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>{avatarBusy ? t('جاري الرفع...', 'Uploading...') : t('طلب تغيير الصورة الشخصية', 'Request Photo Change')}</span>
                        </button>
                      </div>
                    </div>
                    {avatarNotice && (
                      <div className={`p-3 rounded-xl text-xs font-bold border ${avatarNotice.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                        {avatarNotice.text}
                      </div>
                    )}
                    {profile.member.avatar_approval_status === 'pending' && profile.member.pending_avatar_url && (
                      <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-semibold flex items-center gap-3">
                        <img src={profile.member.pending_avatar_url} alt="" className="w-10 h-10 rounded-lg object-cover border border-sky-200" />
                        <span>{t('لديك طلب تغيير صورة شخصية قيد مراجعة الإدارة. لن تتغير صورة الكارنيه إلا بعد الاعتماد.', 'Your photo change request is pending admin approval.')}</span>
                      </div>
                    )}
                    <ElectronicCardView
                      member={{
                        ...profile.member,
                        card_number: profile.cardData.card.card_number,
                        issue_date: profile.cardData.card.issue_date,
                        expiry_date: profile.cardData.card.expiry_date,
                        card_status: profile.cardData.card.status
                      }}
                      design={profile.cardData.design}
                      logos={profile.cardData.logos}
                      qrDataUrl={profile.cardData.qrDataUrl}
                      allowDownload={profile.cardData.card.status === 'active'}
                    />
                  </div>
                ) : profile.hasLegacyArchivedCard ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 space-y-2 text-sm text-amber-900">
                    <p className="font-bold">تم إيقاف عرض التصميم القديم للكارنيهات رسميًا</p>
                    <p className="text-xs leading-relaxed">
                      بيانات كارنيهك السابق محفوظة بالأرشيف، وسيظهر هنا الكارنيه بالتصميم الرسمي الجديد فور اعتماده وإصداره من الإدارة.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600 text-center">
                    لم يتم إصدار الكارنيه الرسمي الجديد لملفك حتى الآن.
                  </div>
                )}

                {profile.notifications?.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                    <h2 className="text-lg font-bold text-slate-950 font-display">{t('الإشعارات', 'Notifications')}</h2>
                    {profile.notifications.map((n: any) => (
                      <div key={n.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                        <p className="font-semibold text-slate-900">{n.title_ar}</p>
                        <p className="text-slate-600 text-xs mt-0.5">{n.message_ar}</p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === 'certificates' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-950 font-display flex items-center gap-2">
                    <Award className="w-5 h-5 text-blue-700" />
                    <span>{t(`شهاداتي التدريبية (${certificates.length})`, `My Training Certificates (${certificates.length})`)}</span>
                  </h2>
                </div>
                {certificates.length === 0 ? (
                  <div className="py-12 px-4 text-center bg-slate-50 border border-dashed border-slate-200 rounded-xl text-sm font-semibold text-slate-600">
                    لا توجد شهادات تدريبية معتمدة مسجلة لحسابك حتى الآن.
                  </div>
                ) : (
                  <div className="space-y-8">
                    {certificates.map((cert: any) => (
                      <div key={cert.id} className="space-y-3 border-t border-slate-100 pt-6 first:border-t-0 first:pt-0">
                        <CertificateView cert={cert} qrDataUrl={cert.qrDataUrl || ''} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {pendingCropAvatar && (
        <ImageCropperModal
          file={pendingCropAvatar}
          lang={lang}
          onCancel={() => setPendingCropAvatar(null)}
          onConfirm={(cropped) => {
            setPendingCropAvatar(null);
            void handleUploadCroppedAvatar(cropped);
          }}
        />
      )}

      {showPwModal && (
        <div className="fixed inset-0 z-50 bg-[#0B2545]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 bg-[#0B2545] text-white flex items-center justify-between">
              <h3 className="font-extrabold text-base flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#13A89E]" />
                <span>{t('تغيير كلمة المرور', 'Change Password')}</span>
              </h3>
              <button type="button" onClick={() => setShowPwModal(false)} className="p-1.5 rounded-lg text-slate-200 hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="p-5 space-y-4 overflow-y-auto">
              {pwNotice && (
                <div className={`p-3 rounded-xl text-xs font-bold border ${pwNotice.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                  {pwNotice.text}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-[#0B2545] mb-1.5">{t('كلمة المرور الحالية', 'Current Password')}</label>
                <input
                  type="password"
                  required
                  value={pwForm.current_password}
                  onChange={(e) => setPwForm((p) => ({ ...p, current_password: e.target.value }))}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <StrongPasswordField
                password={pwForm.new_password}
                confirmPassword={pwForm.confirm_password}
                onPasswordChange={(val) => setPwForm((p) => ({ ...p, new_password: val }))}
                onConfirmPasswordChange={(val) => setPwForm((p) => ({ ...p, confirm_password: val }))}
                context={{
                  phone: profile?.member?.phone || '',
                  email: user?.email || ''
                }}
                lang={lang}
                passwordLabel={t('كلمة المرور الجديدة', 'New Password')}
                confirmLabel={t('تأكيد كلمة المرور الجديدة', 'Confirm New Password')}
                idPrefix="member-change-pw"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowPwModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700">
                  {t('إغلاق', 'Close')}
                </button>
                <button type="submit" disabled={pwBusy} className="px-5 py-2 rounded-xl bg-[#13A89E] hover:bg-[#0E877F] text-white text-xs font-extrabold disabled:opacity-60">
                  {pwBusy ? t('جاري الحفظ...', 'Saving...') : t('حفظ كلمة المرور الجديدة', 'Save New Password')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};


export const LoginPage: React.FC = () => {
  const { lang, t, applyAuthSession, navigate, settings } = useApp();
  const initialResetToken =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('reset_token') || '' : '';
  const [mode, setMode] = useState<'login' | 'bootstrap' | 'forgot' | 'reset'>(initialResetToken ? 'reset' : 'login');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [officialEmail, setOfficialEmail] = useState(OFFICIAL_SUPPORT_EMAIL);
  const logoSrc = settings?.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
  const supportEmail = settings?.support_email || settings?.email || officialEmail || OFFICIAL_SUPPORT_EMAIL;
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm_password: '' });
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setInfoMsg('');
    try {
      if (mode === 'forgot') {
        const res = await apiFetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: form.email })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر إرسال رابط الاستعادة.');
        setInfoMsg(data.message || 'إذا كان البريد مسجلًا سيتم إرسال رابط الاستعادة.');
        return;
      }
      if (mode === 'reset') {
        if (form.password !== form.confirm_password) {
          throw new Error('كلمتا المرور غير متطابقتين.');
        }
        const pwEval = evaluatePasswordPolicy(form.password, { email: form.email });
        if (!pwEval.valid) {
          throw new Error(pwEval.errorsAr[0]);
        }
        const res = await apiFetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: resetToken,
            password: form.password,
            confirm_password: form.confirm_password
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'فشل إعادة تعيين كلمة المرور.');
        setInfoMsg(data.message || 'تم تحديث كلمة المرور بنجاح.');
        setForm((p) => ({ ...p, password: '', confirm_password: '' }));
        setResetToken('');
        setMode('login');
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/login');
        }
        return;
      }
      const endpoint = mode === 'bootstrap' ? '/api/auth/bootstrap-admin' : '/api/auth/login';
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشلت العملية');
      applyAuthSession(data.user || null, data.token || null);
      if (data.user?.adminRole) {
        navigate('/admin');
      } else {
        navigate('/member');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithGoogle();
      const res = await authFetch('/api/auth/firebase-sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('فشل تسجيل الدخول بحساب Google', 'Google sign-in failed'));
      applyAuthSession(data.user || null, data.token || null);
      if (data.user?.adminRole) {
        navigate('/admin');
      } else {
        navigate('/member');
      }
    } catch (e: any) {
      if (e?.code === 'auth/popup-closed-by-user') {
        setError(t('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.', 'Sign-in popup was closed before completing.'));
      } else {
        setError(e?.message || t('تعذر تسجيل الدخول عبر Google', 'Could not sign in with Google'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-slate-50 min-h-[80vh] flex items-center justify-center px-4 py-12">
      <div className={`${mode === 'reset' || mode === 'bootstrap' ? 'max-w-xl' : 'max-w-md'} w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm`}>
        <div className="text-center space-y-3">
          <div className="mx-auto w-20 h-20 rounded-2xl border-2 border-[#13A89E]/40 bg-white p-1.5 shadow-sm flex items-center justify-center overflow-hidden">
            <img
              src={logoSrc}
              alt={OFFICIAL_APP_NAME}
              className="w-full h-full object-contain rounded-xl"
            />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-extrabold tracking-wide text-[#0E877F]">
              {OFFICIAL_APP_NAME}
            </p>
            <h1 className="text-2xl font-bold text-[#0B2545] font-display">
              {mode === 'bootstrap'
                ? t('تفعيل حساب المدير العام الأول', 'Activate Super Admin Account')
                : mode === 'forgot'
                  ? t('استعادة كلمة المرور', 'Forgot Password')
                  : mode === 'reset'
                    ? t('تعيين كلمة مرور جديدة', 'Reset Password')
                    : t('تسجيل الدخول إلى المنصة', 'Platform Login')}
            </h1>
            <p className="text-[11px] text-slate-500">
              {t('البوابة الرقمية الرسمية للأعضاء والإدارة', 'Official Digital Portal for Members & Administration')}
            </p>
          </div>
        </div>

        {needsAdminSetup && mode === 'login' && (
          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 space-y-2">
            <p className="font-semibold">{t('تهيئة المنصة لأول مرة:', 'First-time Platform Setup:')}</p>
            <p>{t('لم يتم إنشاء حساب المدير العام بعد. يمكنك تفعيل البريد الإداري الرسمي وتعيين كلمة المرور الخاصة بك الآن.', 'No Super Admin exists yet. Activate the official admin email now.')}</p>
            <button
              type="button"
              onClick={() => {
                setMode('bootstrap');
                setForm({ name: 'المدير العام — مبادرة جيل رقمي آمن', email: officialEmail, password: '', confirm_password: '' });
              }}
              className="px-3 py-1.5 bg-[#0B2545] text-white rounded-lg font-semibold"
            >
              {t('تفعيل حساب المدير العام', 'Activate Super Admin')}
            </button>
          </div>
        )}

        {error && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold rounded-xl">{error}</div>}
        {infoMsg && <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl">{infoMsg}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'bootstrap' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('الاسم الكامل', 'Full Name')}</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl" />
            </div>
          )}
          {mode !== 'reset' && (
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
          )}

          {mode === 'login' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">{t('كلمة المرور', 'Password')}</label>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfoMsg('');
                    setMode('forgot');
                  }}
                  className="text-[11px] font-bold text-[#13A89E] hover:underline"
                >
                  {t('نسيت كلمة المرور؟', 'Forgot password?')}
                </button>
              </div>
              <input
                required
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="********"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
              />
            </div>
          )}

          {(mode === 'bootstrap' || mode === 'reset') && (
            <StrongPasswordField
              password={form.password}
              confirmPassword={form.confirm_password}
              onPasswordChange={(val) => setForm((p) => ({ ...p, password: val }))}
              onConfirmPasswordChange={(val) => setForm((p) => ({ ...p, confirm_password: val }))}
              context={{ email: form.email }}
              lang={lang}
              idPrefix="auth-pw"
            />
          )}

          <button type="submit" disabled={loading} className="w-full py-3 text-sm font-extrabold text-white rounded-xl bg-[#0B2545] hover:bg-[#13325b] transition disabled:opacity-60">
            {loading
              ? t('جارٍ التنفيذ...', 'Processing...')
              : mode === 'bootstrap'
                ? t('إنشاء وتفعيل حساب المدير العام', 'Create & Activate Super Admin')
                : mode === 'forgot'
                  ? t('إرسال رابط الاستعادة الآمن', 'Send Reset Link')
                  : mode === 'reset'
                    ? t('حفظ كلمة المرور الجديدة', 'Save New Password')
                    : t('دخول', 'Sign In')}
          </button>

          {(mode === 'forgot' || mode === 'reset') && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setInfoMsg('');
                setMode('login');
              }}
              className="w-full py-2 text-xs font-bold text-[#0B2545] hover:underline"
            >
              {t('العودة إلى تسجيل الدخول', 'Back to Sign In')}
            </button>
          )}
        </form>

        {mode === 'login' && (
          <div className="space-y-4">
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink-0 mx-3 text-[11px] font-semibold text-slate-400">
                {t('أو', 'OR')}
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 text-sm font-semibold text-[#0B2545] bg-white hover:bg-slate-50 border border-slate-300 rounded-xl inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>{t('المتابعة باستخدام حساب Google', 'Continue with Google')}</span>
            </button>
            <p className="text-[11px] text-slate-500 text-center leading-relaxed">
              {t(
                'تتم المصادقة عبر خدمة تسجيل الدخول الرسمية بحساب Google الخاصة بمبادرة جيل رقمي آمن.',
                'Authentication is handled through the official Google sign-in service for Safe Digital Generation.'
              )}
            </p>

            <div className="pt-3 border-t border-slate-100 text-center space-y-1.5">
              <p className="text-xs text-slate-500">{t('عضو جديد وتريد الانضمام للمبادرة؟', 'New applicant looking to join?')}</p>
              <button
                type="button"
                onClick={() => navigate('/join')}
                className="text-xs font-semibold text-[#0E877F] hover:text-[#0B2545] hover:underline"
              >
                {t('قدّم طلب الانضمام وأنشئ كلمة المرور الآن', 'Submit membership application & create password')}
              </button>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 text-center">
          <p className="text-[11px] text-slate-500">
            {t('للدعم الفني واستعادة الحسابات:', 'Official Support & Account Recovery:')}{' '}
            <a
              href={`mailto:${supportEmail}`}
              className="font-semibold text-[#0B2545] hover:text-[#0E877F] hover:underline"
              dir="ltr"
            >
              {supportEmail}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
};
