import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, CreditCard, GraduationCap, LogOut, QrCode, Search, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ElectronicCardView } from '../components/ElectronicCardView';
import { CertificateView } from '../components/CertificateView';
import { MyAcademyTab } from '../components/MyAcademyTab';
import { apiFetch } from '../lib/authFetch';
import { authFetch, signInWithGoogle } from '../lib/firebase';
import { normalizeArabicDigits, parseEgyptianNationalId, type ParsedEgyptianNationalId } from '../lib/egyptianNationalId';
import { trackEvent } from '../lib/analytics';

export const VerifyPage: React.FC = () => {
  const { t, navigate } = useApp();
  const [mode, setMode] = useState<'card' | 'cert' | 'nid' | 'trainer'>('cert');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cardRes, setCardRes] = useState<any>(null);
  const [certRes, setCertRes] = useState<any>(null);
  const [trainerRes, setTrainerRes] = useState<any>(null);
  const [nidCivil, setNidCivil] = useState<ParsedEgyptianNationalId | null>(null);
  const [multiMatches, setMultiMatches] = useState<any[]>([]);

  const runVerify = async (type: 'card' | 'cert' | 'nid' | 'trainer', code: string, keepMatches = false) => {
    const normalized = normalizeArabicDigits(code).trim();
    if (!normalized) return;
    setLoading(true);
    setError('');
    setCardRes(null);
    setCertRes(null);
    setTrainerRes(null);
    setNidCivil(null);
    if (!keepMatches) setMultiMatches([]);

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
      const url =
        type === 'card'
          ? `/api/public/verify/card/${encodeURIComponent(normalized)}`
          : type === 'trainer'
            ? `/api/public/trainers/verify/${encodeURIComponent(normalized)}`
            : `/api/public/verify/certificate/${encodeURIComponent(normalized)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'غير موجود');
      if (type === 'card') setCardRes(data);
      else if (type === 'trainer') setTrainerRes(data);
      else setCertRes(data);
      if (Array.isArray(data.matches) && data.matches.length > 1) {
        setMultiMatches(data.matches);
      }
      trackEvent('verify_lookup', { mode: type, found: true });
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
    const cert = params.get('cert') || params.get('code');
    const name = params.get('name');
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
    } else if (cert || name) {
      const val = cert || name || '';
      setMode('cert');
      setQuery(val);
      runVerify('cert', val);
    }
  }, []);

  const switchMode = (nextMode: 'card' | 'cert' | 'nid' | 'trainer') => {
    setMode(nextMode);
    setError('');
    setNidCivil(null);
    setMultiMatches([]);
    if (nextMode !== 'card') setCardRes(null);
    if (nextMode !== 'cert') setCertRes(null);
    if (nextMode !== 'trainer') setTrainerRes(null);
  };

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <div className="inline-flex items-center gap-2 text-cyan-400 text-xs font-semibold">
            <QrCode className="w-4 h-4" />
            <span>{t('نظام التوثيق والتحقق الرقمي', 'QR Digital Verification')}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('التحقق بالاسم أو الرقم من الشهادات والعضوية', 'Verify Certificates & Membership by Name or Code')}</h1>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => switchMode('cert')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border ${
                mode === 'cert' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>{t('التحقق من الشهادة (بالاسم أو الرقم)', 'Verify Certificate (Name or Code)')}</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('card')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border ${
                mode === 'card' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              <span>{t('التحقق من كارنيه العضوية', 'Verify Membership Card')}</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('nid')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border ${
                mode === 'nid' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>{t('التحقق من الرقم القومي', 'Verify National ID')}</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('trainer')}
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
                    ? t('أدخل الاسم أو رقم العضوية (000001) أو رقم الكارنيه أو الرقم القومي', 'Enter Name, Member No., Card No., or National ID')
                    : mode === 'trainer'
                      ? t('أدخل اسم المدرب أو رقمه المعتمد (TRN-2026-...)', 'Enter Trainer Name or Number (TRN-2026-...)')
                      : t('أدخل الاسم الكامل (مثال: محمد حسين) أو رقم الشهادة (GD-2026-001)', 'Enter Full Name or Certificate No. (GD-2026-001)')
              }
              className="flex-1 px-4 py-3 text-sm border border-slate-300 rounded-xl"
            />
            <button type="submit" disabled={loading} className="px-6 py-3 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl inline-flex items-center justify-center gap-2">
              <Search className="w-4 h-4" />
              <span>{loading ? t('جارٍ التحقق...', 'Checking...') : mode === 'nid' ? t('فحص وتحقق', 'Inspect & Verify') : t('تحقق الآن', 'Verify')}</span>
            </button>
          </form>

          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span>{error}</span>
              </div>
              {mode === 'card' && query.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('cert');
                    runVerify('cert', query);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  {t('البحث بالاسم في الشهادات', 'Search in Certificates')}
                </button>
              )}
            </div>
          )}

          {multiMatches.length > 1 && (
            <div className="border border-slate-200 rounded-xl bg-slate-50/80 p-4 space-y-2.5">
              <p className="text-xs font-bold text-slate-700">
                {t(`تم العثور على ${multiMatches.length} نتائج مطابقة — اختر الاسم لعرض الوثيقة:`, `Found ${multiMatches.length} matching records — select a name:`)}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {multiMatches.map((m) => {
                  const itemCode = m.certificate_number || m.card_number || m.trainer_number;
                  const itemName = m.recipient_name || m.full_name;
                  const activeCode =
                    certRes?.certificate?.certificate_number ||
                    cardRes?.card?.card_number ||
                    trainerRes?.trainer?.trainer_number;
                  const isActive = itemCode && activeCode === itemCode;
                  return (
                    <button
                      key={itemCode}
                      type="button"
                      onClick={() => runVerify(mode, itemCode, true)}
                      className={`text-start px-3.5 py-2.5 rounded-lg border text-xs transition ${
                        isActive
                          ? 'bg-blue-700 text-white border-blue-700 font-semibold'
                          : 'bg-white text-slate-800 border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      <div className="font-bold">{itemName}</div>
                      <div className={`mt-0.5 font-mono-num ${isActive ? 'text-blue-100' : 'text-slate-500'}`}>
                        {itemCode}
                      </div>
                    </button>
                  );
                })}
              </div>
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
  const { user, t, navigate, logout } = useApp();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'card' | 'certificates' | 'academy'>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    apiFetch('/api/member/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProfile(d))
      .finally(() => setLoading(false));
  }, [user]);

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
          <div className="flex items-center gap-2">
            {user.adminRole && (
              <button type="button" onClick={() => navigate('/admin')} className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg">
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
                    <h2 className="text-lg font-bold text-slate-950 font-display">{t('الكارنيه الإلكتروني الرسمي', 'Official Electronic Membership Card')}</h2>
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
    </div>
  );
};


export const LoginPage: React.FC = () => {
  const { t, applyAuthSession, navigate } = useApp();
  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [officialEmail, setOfficialEmail] = useState('generationdigitalsafe@gmail.com');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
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
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-slate-950 font-display">
            {mode === 'bootstrap'
              ? t('تفعيل حساب المدير العام الأول', 'Activate Super Admin Account')
              : t('تسجيل الدخول إلى المنصة', 'Platform Login')}
          </h1>
          <p className="text-xs text-slate-500">{t('مبادرة جيل رقمي آمن — SAFE DIGITAL GENERATION', 'Safe Digital Generation Initiative')}</p>
        </div>

        {needsAdminSetup && mode !== 'bootstrap' && (
          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 space-y-2">
            <p className="font-semibold">{t('تهيئة المنصة لأول مرة:', 'First-time Platform Setup:')}</p>
            <p>{t('لم يتم إنشاء حساب المدير العام بعد. يمكنك تفعيل البريد الإداري الرسمي وتعيين كلمة المرور الخاصة بك الآن.', 'No Super Admin exists yet. Activate the official admin email now.')}</p>
            <button
              type="button"
              onClick={() => {
                setMode('bootstrap');
                setForm({ name: 'المدير العام — مبادرة جيل رقمي آمن', email: officialEmail, password: '' });
              }}
              className="px-3 py-1.5 bg-blue-700 text-white rounded-lg font-semibold"
            >
              {t('تفعيل حساب المدير العام', 'Activate Super Admin')}
            </button>
          </div>
        )}

        {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{error}</div>}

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
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t('كلمة المرور', 'Password')}</label>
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

          <button type="submit" disabled={loading} className="w-full py-3 text-sm font-semibold text-white rounded-xl" style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}>
            {loading
              ? t('جارٍ التنفيذ...', 'Processing...')
              : mode === 'bootstrap'
                ? t('إنشاء وتفعيل حساب المدير العام', 'Create & Activate Super Admin')
                : t('دخول', 'Sign In')}
          </button>
        </form>

        {mode !== 'bootstrap' && (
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
              className="w-full py-2.5 px-4 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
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
              <span>{t('تسجيل الدخول بحساب Google', 'Continue with Google')}</span>
            </button>

            <div className="pt-2 border-t border-slate-100 text-center space-y-1.5">
              <p className="text-xs text-slate-500">{t('عضو جديد وتريد الانضمام للمبادرة؟', 'New applicant looking to join?')}</p>
            <button
              type="button"
              onClick={() => navigate('/join')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline"
            >
              {t('قدّم طلب الانضمام وأنشئ كلمة المرور الآن', 'Submit membership application & create password')}
            </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
