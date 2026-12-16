import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Lock,
  Mail,
  MapPin,
  Phone,
  Search,
  Share2,
  ShieldCheck,
  Upload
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
import { apiFetch } from '../lib/authFetch';
import type { PartnerItem } from '../types';
import { EGYPTIAN_GOVERNORATES, parseEgyptianNationalId } from '../lib/egyptianNationalId';
import { trackEvent } from '../lib/analytics';
import { pushPublicJoinToCloudInbox } from '../lib/cloudPublicSync';
import { InitiativeGoogleMap } from '../components/InitiativeGoogleMap';

export const JoinPage: React.FC = () => {
  const { committees, joinQuestions, currentPath, t, navigate } = useApp();
  const [tab, setTab] = useState<'apply' | 'track'>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('tab') === 'track') return 'track';
    }
    return 'apply';
  });
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    application_number: string;
    status: string;
    message: string;
  } | null>(null);
  const [error, setError] = useState('');
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    age: '',
    whatsapp: '',
    phone: '',
    email: '',
    governorate: '',
    area: '',
    gender: 'ذكر',
    national_id_number: '',
    birth_date: '',
    password: '',
    avatar_url: '',
    university_school: '',
    academic_year: '',
    qualification: 'طالب جامعي',
    major: '',
    preferred_committee_id: '',
    desired_admin_role: '',
    interests: '',
    self_intro: '',
    join_motivation: '',
    initiative_impression: '',
    learning_goals: '',
    committee_experience: '',
    skills: '',
    can_commit: 'نعم، ألتزم بالكامل',
    weekly_hours: '5 - 10 ساعات أسبوعيًا',
    prev_entity_experience: '',
    conflict_handling: '',
    unique_strength: '',
    inquiries: '',
    national_id_front_url: '',
    national_id_back_url: '',
    cv_url: ''
  });

  // Sync URL ?committee= and ?tab=track
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'track') {
      setTab('track');
    }
    const cParam = (params.get('committee') || '').trim();
    if (cParam && committees.length > 0) {
      const matched = committees.find(
        (c) => String(c.id) === cParam || c.slug.toLowerCase() === cParam.toLowerCase()
      );
      if (matched) {
        setForm((prev) => ({
          ...prev,
          preferred_committee_id: String(matched.id)
        }));
      }
    }
  }, [currentPath, committees]);

  const parsedNationalId = parseEgyptianNationalId(form.national_id_number);
  const selectedCommittee = committees.find((c) => String(c.id) === String(form.preferred_committee_id));
  const isPhotographyCommittee = Boolean(
    selectedCommittee && (selectedCommittee.slug === 'photography' || selectedCommittee.requires_governorate === 'الجيزة')
  );
  const isAdminStructureCommittee = Boolean(
    selectedCommittee && (selectedCommittee.slug === 'administrative-structure' || selectedCommittee.is_admin_structure === 1)
  );

  // Tracker state
  const [trackCode, setTrackCode] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackResult, setTrackResult] = useState<any>(null);
  const [trackError, setTrackError] = useState('');

  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [zoomImage, setZoomImage] = useState<string | null>(null);

  const uploadFile = async (
    file: File,
    field: 'avatar_url' | 'cv_url' | 'national_id_front_url' | 'national_id_back_url'
  ) => {
    setUploadingField(field);
    setError('');
    if (file.type.startsWith('image/')) {
      const localUrl = URL.createObjectURL(file);
      setPreviewUrls((prev) => ({ ...prev, [field]: localUrl }));
    }
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/public/upload-application-file', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل رفع الملف');
      setForm((f) => ({ ...f, [field]: data.url }));
    } catch (e: any) {
      setError(e.message);
      setPreviewUrls((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    } finally {
      setUploadingField(null);
    }
  };

  const handleNationalIdChange = (raw: string) => {
    const parsed = parseEgyptianNationalId(raw);
    setForm((prev) => ({
      ...prev,
      national_id_number: parsed.clean,
      ...(parsed.isValid
        ? {
            birth_date: parsed.birthDateISO,
            gender: parsed.gender,
            age: parsed.age !== null ? String(parsed.age) : prev.age,
            governorate: prev.governorate || parsed.governorate
          }
        : {})
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (form.national_id_number.trim() && !parsedNationalId.isValid) {
      setError(
        t(
          'الرقم القومي المدخل غير صحيح، تأكد من كتابة 14 رقمًا صحيحًا أو اتركه فارغًا إن كنت لا ترغب في إدخاله الآن.',
          'Invalid 14-digit National ID. Fix it or leave empty if optional.'
        )
      );
      return;
    }

    if (form.password.trim() && form.password.length < 8) {
      setError(
        t('كلمة المرور اختيارية، ولكن عند إدخالها يجب أن تكون 8 أحرف على الأقل.', 'Password must be at least 8 characters if entered.')
      );
      return;
    }

    if (isPhotographyCommittee) {
      const govNorm = form.governorate.trim().toLowerCase();
      if (!govNorm.includes('الجيزة') && !govNorm.includes('الجيزه') && !govNorm.includes('جيزة') && !govNorm.includes('جيزه') && !govNorm.includes('giza')) {
        setError(
          t(
            'شرط الانضمام إلى لجنة التصوير أن تكون المحافظة المختارة هي (محافظة الجيزة فقط).',
            'Photography Committee requires governorate to be Giza only.'
          )
        );
        return;
      }
    }

    for (const q of joinQuestions) {
      if (q.is_required && !String(customAnswers[String(q.id)] || '').trim()) {
        setError(
          t(`يرجى الإجابة على السؤال المطلوب: ${q.question_ar}`, `Please answer required question: ${q.question_en || q.question_ar}`)
        );
        return;
      }
    }

    const structuredCustomAnswers = joinQuestions
      .map((q) => ({
        question_id: q.id,
        question_ar: q.question_ar,
        answer: String(customAnswers[String(q.id)] || '').trim()
      }))
      .filter((item) => item.answer !== '');

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        phone: form.phone.trim() || form.whatsapp.trim(),
        whatsapp: form.whatsapp.trim() || form.phone.trim(),
        reason: form.join_motivation,
        experiences: form.prev_entity_experience,
        availability: form.weekly_hours,
        birth_date: parsedNationalId.birthDateISO || form.birth_date,
        gender: parsedNationalId.gender || form.gender,
        age: form.age || (parsedNationalId.age !== null ? String(parsedNationalId.age) : ''),
        is_certified_trainer: false,
        custom_answers: structuredCustomAnswers
      };
      const res = await fetch('/api/public/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إرسال الطلب');

      void pushPublicJoinToCloudInbox({
        ...payload,
        application_number: data.application_number,
        status: data.status || 'new',
        committee_name: selectedCommittee?.name_ar || ''
      });

      trackEvent('sign_up', {
        method: 'membership_form',
        committee_id: form.preferred_committee_id,
        application_number: data.application_number
      });
      setResult(data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackResult(null);
    const res = await fetch(
      `/api/public/applications/status?code=${encodeURIComponent(trackCode)}&phone=${encodeURIComponent(trackPhone)}`
    );
    const data = await res.json();
    if (!res.ok) {
      trackEvent('application_track', { found: false });
      setTrackError(data.error || 'لم يتم العثور على الطلب');
    } else {
      trackEvent('application_track', { found: true, status: data.application?.status || 'unknown' });
      setTrackResult(data);
    }
  };

  const statusText = (s?: string) => {
    if (s === 'accepted') return t('مقبول ومعتمد', 'Accepted');
    if (s === 'rejected') return t('مرفوض', 'Rejected');
    if (s === 'needs_info') return t('مطلوب استكمال بيانات', 'More Info Needed');
    if (s === 'under_review') return t('قيد المراجعة من الإدارة', 'Under Review');
    return t('جديد — في انتظار المراجعة', 'New — Pending Review');
  };

  const statusColor = (s?: string) => {
    if (s === 'accepted') return 'text-emerald-700';
    if (s === 'rejected') return 'text-rose-700';
    if (s === 'needs_info') return 'text-amber-700';
    return 'text-blue-700';
  };

  const inputCls =
    'w-full px-4 py-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600';
  const labelCls = 'block text-sm font-bold text-slate-900 mb-2';

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="text-white py-14 border-b border-slate-800" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-sky-300">{t('بوابة الانضمام والتطوع للأعضاء', 'Official Membership & Volunteering Portal')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">
            {t('استمارة الانضمام إلى مبادرة جيل رقمي آمن', 'Join Safe Digital Generation Initiative')}
          </h1>
          <p className="text-slate-300 max-w-2xl leading-relaxed text-sm sm:text-base">
            {t(
              'استمارة مخصصة للأعضاء والمتطوعين الراغبين في المشاركة بأنشطة ولجان مبادرة جيل رقمي آمن. أجب عن الأسئلة التالية بالتتابع ثم أرسل طلبك للمراجعة.',
              'Dedicated application for members and volunteers wishing to join Safe Digital Generation activities and committees.'
            )}
          </p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        {/* Dual Portal Access Links */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-xl"
              style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}
            >
              <span>{t('انضم إلى مبادرة جيل رقمي آمن', 'Join Safe Digital Generation')}</span>
            </span>
            <a
              href="/trainers/join"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/trainers/join');
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 rounded-xl transition-colors"
            >
              <GraduationCap className="w-4 h-4" />
              <span>{t('انضم إلى فريق المدربين المعتمدين', 'Join Certified Trainers Team')}</span>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab((cur) => (cur === 'apply' ? 'track' : 'apply'))}
              className="text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{tab === 'apply' ? t('متابعة طلب سابق', 'Track Application') : t('العودة للاستمارة', 'Back to Form')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/committees')}
              className="text-slate-700 hover:text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{t('اللجان الـ 13', '13 Committees')}</span>
            </button>
          </div>
        </div>

        {tab === 'track' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-slate-950 font-display">{t('الاستعلام عن حالة طلب الانضمام', 'Check Application Status')}</h2>
              <p className="text-xs text-slate-500">
                {t('أدخل رقم الطلب المرجعي ورقم الهاتف أو الواتساب المسجل به.', 'Enter your application number and registered phone/WhatsApp.')}
              </p>
            </div>
            <form onSubmit={handleTrack} className="space-y-4">
              <div>
                <label className={labelCls}>{t('رقم الطلب المرجعي (مثال: APP-2026-...)', 'Application Number')}</label>
                <input
                  required
                  placeholder="APP-2026-XXXXXX"
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className={labelCls}>{t('رقم الهاتف / الواتساب المسجل بالطلب', 'Registered Phone')}</label>
                <input
                  required
                  placeholder="01XXXXXXXXX"
                  value={trackPhone}
                  onChange={(e) => setTrackPhone(e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl inline-flex items-center justify-center gap-2"
              >
                <Search className="w-4 h-4" />
                <span>{t('استعلام عن الحالة', 'Search')}</span>
              </button>
            </form>

            {trackError && <p className="text-sm text-rose-700 font-medium">{trackError}</p>}
            {trackResult && (
              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-950">{trackResult.application.full_name}</span>
                  <span className="font-mono-num text-xs font-semibold text-blue-700">{trackResult.application.application_number}</span>
                </div>
                <p className="text-sm">
                  {t('الحالة الحالية:', 'Status:')}{' '}
                  <strong className={statusColor(trackResult.application.status)}>{statusText(trackResult.application.status)}</strong>
                </p>
                {trackResult.application.assigned_committee_name && (
                  <p className="text-sm text-slate-600">
                    {t('اللجنة المعتمدة:', 'Assigned Committee:')} <strong>{trackResult.application.assigned_committee_name}</strong>
                  </p>
                )}
                {trackResult.application.admin_notes && (
                  <p className="text-sm text-slate-700 bg-white border border-slate-200 p-3 rounded-lg">
                    {trackResult.application.admin_notes}
                  </p>
                )}
                {trackResult.application.status === 'accepted' && trackResult.memberCard?.card_number && (
                  <div className="pt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/verify?card=${trackResult.memberCard.card_number}`)}
                      className="px-4 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg"
                    >
                      {t('عرض وتحميل الكارنيه الإلكتروني الرسمي', 'View & Download Electronic Card')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/member')}
                      className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded-lg"
                    >
                      {t('الدخول لبوابة العضو', 'Member Portal')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : result ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
              <ClipboardCheck className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-slate-950 font-display">
              {t('تم استلام طلب الانضمام بنجاح', 'Application Received Successfully')}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl mx-auto">{result.message}</p>

            <div className="space-y-3 max-w-md mx-auto">
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-3">
                <p className="text-[11px] text-slate-500">{t('الرقم المرجعي للطلب', 'Application Reference')}</p>
                <p className="text-lg font-extrabold font-mono-num text-[#0a192f] select-all">{result.application_number}</p>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-3">
                <p className="text-[11px] text-blue-700">{t('حالة الاعتماد الحالية', 'Approval Status')}</p>
                <p className="text-sm font-bold text-blue-900 mt-1">{t('بانتظار مراجعة واعتماد الإدارة', 'Pending Admin Review')}</p>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setTrackCode(result.application_number);
                  setTrackPhone(form.whatsapp || form.phone);
                  setTab('track');
                }}
                className="px-6 py-2.5 text-xs font-semibold bg-[#0a192f] hover:bg-slate-800 text-white rounded-xl"
              >
                {t('متابعة حالة الطلب الآن', 'Track Application Status')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="px-5 py-2.5 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-xl"
              >
                {t('العودة للرئيسية', 'Return Home')}
              </button>
            </div>
          </div>
        ) : (
          /* STRICT SINGLE-COLUMN VERTICAL FORM — NO SECTIONS, NO GRIDS, NO TABS, NO TRAINER OPTIONS */
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            {error && (
              <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 text-sm rounded-xl flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className={labelCls}>
                {t('الاسم الرباعي بالكامل', 'Full Name')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder={t('اكتب اسمك الرباعي باللغة العربية', 'Full legal name')}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('السن (اختياري)', 'Age (Optional)')}</label>
              <input
                type="number"
                min={12}
                max={80}
                value={form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })}
                placeholder="21"
                className={`${inputCls} font-mono-num`}
              />
            </div>

            <div>
              <label className={labelCls}>
                {t('رقم الواتساب', 'WhatsApp Number')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                inputMode="tel"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                placeholder="01XXXXXXXXX"
                className={`${inputCls} font-mono-num`}
              />
            </div>

            <div>
              <label className={labelCls}>{t('رقم الهاتف (إن اختلف عن الواتساب — اختياري)', 'Phone Number (Optional)')}</label>
              <input
                inputMode="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="01XXXXXXXXX"
                className={`${inputCls} font-mono-num`}
              />
            </div>

            <div>
              <label className={labelCls}>
                {t('البريد الإلكتروني', 'Email Address')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@example.com"
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>
                {t('المحافظة', 'Governorate')} <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.governorate}
                onChange={(e) => setForm({ ...form, governorate: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('-- اختر المحافظة --', '-- Select Governorate --')}</option>
                {Object.values(EGYPTIAN_GOVERNORATES).map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelCls}>{t('المركز / المدينة (اختياري)', 'District / City (Optional)')}</label>
              <input
                value={form.area}
                onChange={(e) => setForm({ ...form, area: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('النوع', 'Gender')}</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className={inputCls}
              >
                <option value="ذكر">{t('ذكر', 'Male')}</option>
                <option value="أنثى">{t('أنثى', 'Female')}</option>
              </select>
            </div>

            <div>
              <label className={labelCls}>
                {t('الرقم القومي (اختياري — 14 رقمًا)', 'National ID (Optional — 14 digits)')}
              </label>
              <input
                inputMode="numeric"
                maxLength={14}
                value={form.national_id_number}
                onChange={(e) => handleNationalIdChange(e.target.value)}
                placeholder="14-digit National ID"
                className={`${inputCls} font-mono-num`}
              />
              {parsedNationalId.clean.length > 0 && parsedNationalId.clean.length === 14 && !parsedNationalId.isValid && (
                <p className="text-xs text-rose-600 mt-1">{parsedNationalId.errorAr || t('الرقم القومي غير صالح', 'Invalid National ID')}</p>
              )}
            </div>

            <div>
              <label className={labelCls}>
                {t('كلمة مرور لحسابك (اختياري — 8 أحرف على الأقل)', 'Account Password (Optional — 8+ chars)')}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={t('للدخول إلى بوابة العضو بعد الاعتماد', 'For Member Portal access after approval')}
                  className={`${inputCls} pe-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t('إخفاء كلمة المرور', 'Hide') : t('إظهار كلمة المرور', 'Show')}
                  className="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className={labelCls}>
                {t('الصورة الشخصية (للكارنيه عند الاعتماد — اختياري)', 'Personal Photo (Optional)')}
              </label>
              <label className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium border border-dashed border-slate-300 bg-slate-50 rounded-xl cursor-pointer hover:bg-slate-100">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>
                  {form.avatar_url
                    ? t('تم رفع الصورة ✓', 'Uploaded ✓')
                    : uploadingField === 'avatar_url'
                      ? t('جارٍ الرفع...', 'Uploading...')
                      : t('اختيار صورة شخصية', 'Choose Photo')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0], 'avatar_url')}
                />
              </label>
              {(form.avatar_url || previewUrls.avatar_url) && (
                <div className="flex items-center gap-3 pt-2">
                  <img
                    src={form.avatar_url || previewUrls.avatar_url}
                    alt="معاينة الصورة"
                    onClick={() => setZoomImage(form.avatar_url || previewUrls.avatar_url)}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 cursor-zoom-in"
                  />
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, avatar_url: '' }))}
                    className="text-xs text-rose-600 hover:underline"
                  >
                    {t('إزالة الصورة', 'Remove')}
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className={labelCls}>{t('المؤهل الدراسي', 'Qualification')}</label>
              <select
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                className={inputCls}
              >
                <option value="طالب ثانوي / ما قبل جامعي">{t('طالب ثانوي / ما قبل جامعي', 'High School Student')}</option>
                <option value="طالب جامعي">{t('طالب جامعي', 'University Student')}</option>
                <option value="خريج / بكالوريوس أو ليسانس">{t('خريج / بكالوريوس أو ليسانس', 'Graduate / Bachelor')}</option>
                <option value="دراسات عليا (ماجستير / دكتوراه)">{t('دراسات عليا (ماجستير / دكتوراه)', 'Postgraduate')}</option>
                <option value="أخرى">{t('أخرى', 'Other')}</option>
              </select>
            </div>

            <div>
              <label className={labelCls}>{t('الجامعة / المدرسة / المعهد (اختياري)', 'University / School (Optional)')}</label>
              <input
                value={form.university_school}
                onChange={(e) => setForm({ ...form, university_school: e.target.value })}
                placeholder={t('مثال: جامعة أسيوط / جامعة القاهرة', 'University or School name')}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('السنة الدراسية / المرحلة (اختياري)', 'Academic Year / Stage (Optional)')}</label>
              <input
                value={form.academic_year}
                onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                placeholder={t('مثال: الفرقة الثالثة / خريج', 'e.g. Year 3 / Graduate')}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('التخصص / الكلية (اختياري)', 'Major / Faculty (Optional)')}</label>
              <input
                value={form.major}
                onChange={(e) => setForm({ ...form, major: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>
                {t('اللجنة أو الفريق الذي ترغب في الانضمام إليه', 'Preferred Committee / Team')} <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.preferred_committee_id}
                onChange={(e) => setForm({ ...form, preferred_committee_id: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('-- اختر اللجنة أو الفريق --', '-- Select Committee or Team --')}</option>
                {committees.map((c) => (
                  <option key={c.id} value={c.id}>
                    {t(c.name_ar, c.name_en)}
                  </option>
                ))}
              </select>
              {selectedCommittee && (
                <div className="mt-2 p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5 text-xs text-slate-700">
                  <p className="font-bold text-slate-950">{t(selectedCommittee.name_ar, selectedCommittee.name_en)}</p>
                  {selectedCommittee.description_ar && <p className="leading-relaxed">{t(selectedCommittee.description_ar, selectedCommittee.description_en)}</p>}
                </div>
              )}
              {isPhotographyCommittee && (
                <div className="mt-2 p-4 rounded-xl border border-amber-300 bg-amber-50/70 text-xs text-amber-950 flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{t('شرط الانضمام: محافظة الجيزة فقط', 'Photography Committee Requirement: Giza Only')}</p>
                    <p className="mt-0.5">
                      {t(
                        'يُشترط للانضمام إلى لجنة التصوير والتوثيق الفوتوغرافي أن يكون المتقدم من محافظة الجيزة فقط لتغطية الفعاليات الميدانية.',
                        'Applicants for the Photography Committee must reside in Giza Governorate only.'
                      )}
                    </p>
                  </div>
                </div>
              )}
              {isAdminStructureCommittee && (
                <div className="mt-2 p-4 rounded-xl border border-blue-200 bg-blue-50/70 space-y-2 text-xs text-slate-800">
                  <div className="flex items-start gap-2">
                    <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <p>
                      {t(
                        'ضوابط التقديم على الهيكل الإداري: التقديم لا يمنح صلاحيات إدارة تلقائيًا؛ بل يخضع لمقابلة ومراجعة قيادية واعتماد رسمي.',
                        'Applying to the administrative structure does not grant automatic dashboard access; roles require leadership review.'
                      )}
                    </p>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {t('الدور الإداري / التنسيقي المقترح (اختياري)', 'Desired Administrative Role')}
                    </label>
                    <input
                      value={form.desired_admin_role}
                      onChange={(e) => setForm({ ...form, desired_admin_role: e.target.value })}
                      placeholder={t('مثال: منسق عمليات، مسؤول متابعة لجان...', 'e.g. Operations Coordinator...')}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={labelCls}>{t('المجالات التقنية والتوعوية المهتم بها (اختياري)', 'Areas of Interest (Optional)')}</label>
              <input
                value={form.interests}
                onChange={(e) => setForm({ ...form, interests: e.target.value })}
                placeholder={t('الأمن السيبراني، الذكاء الاصطناعي، الميديا، التنظيم...', 'Cybersecurity, AI, Media...')}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>
                {t('عرّفنا بنفسك وبأبرز نقاط قوتك بإيجاز', 'Tell us briefly about yourself')} <span className="text-rose-600">*</span>
              </label>
              <textarea
                required
                rows={3}
                value={form.self_intro}
                onChange={(e) => setForm({ ...form, self_intro: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>
                {t('لماذا ترغب في الانضمام إلى مبادرة جيل رقمي آمن؟', 'Why do you want to join Safe Digital Generation?')}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <textarea
                required
                rows={3}
                value={form.join_motivation}
                onChange={(e) => setForm({ ...form, join_motivation: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('ما رأيك في المبادرة وأنشطتها؟ (اختياري)', 'What is your impression of the initiative?')}</label>
              <textarea
                rows={2}
                value={form.initiative_impression}
                onChange={(e) => setForm({ ...form, initiative_impression: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('ما الذي تتوقع تعلمه واكتسابه من تجربتك معنا؟ (اختياري)', 'What do you expect to learn?')}</label>
              <textarea
                rows={2}
                value={form.learning_goals}
                onChange={(e) => setForm({ ...form, learning_goals: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('ما خبرتك أو معرفتك باللجنة التي اخترتها؟ (اختياري)', 'Your experience in the selected committee')}</label>
              <textarea
                rows={2}
                value={form.committee_experience}
                onChange={(e) => setForm({ ...form, committee_experience: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('المهارات التقنية والشخصية (اختياري)', 'Technical & Soft Skills (Optional)')}</label>
              <textarea
                rows={2}
                value={form.skills}
                onChange={(e) => setForm({ ...form, skills: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('هل تستطيع الالتزام بالعمل التطوعي ومواعيد المهام؟', 'Can you commit to volunteering responsibilities?')}</label>
              <select
                value={form.can_commit}
                onChange={(e) => setForm({ ...form, can_commit: e.target.value })}
                className={inputCls}
              >
                <option value="نعم، ألتزم بالكامل">{t('نعم، ألتزم بالكامل', 'Yes, fully committed')}</option>
                <option value="نعم، مع مراعاة أوقات الدراسة/العمل">{t('نعم، مع مراعاة أوقات الدراسة/العمل', 'Yes, around study/work hours')}</option>
                <option value="تطوع مرن بالمهام المحددة">{t('تطوع مرن بالمهام المحددة', 'Flexible task-based volunteering')}</option>
              </select>
            </div>

            <div>
              <label className={labelCls}>{t('عدد الساعات المتاحة أسبوعيًا للعمل بالمبادرة', 'Weekly available hours')}</label>
              <select
                value={form.weekly_hours}
                onChange={(e) => setForm({ ...form, weekly_hours: e.target.value })}
                className={inputCls}
              >
                <option value="2 - 4 ساعات أسبوعيًا">{t('2 - 4 ساعات أسبوعيًا', '2 - 4 hrs/week')}</option>
                <option value="5 - 10 ساعات أسبوعيًا">{t('5 - 10 ساعات أسبوعيًا', '5 - 10 hrs/week')}</option>
                <option value="10 - 15 ساعة أسبوعيًا">{t('10 - 15 ساعة أسبوعيًا', '10 - 15 hrs/week')}</option>
                <option value="أكثر من 15 ساعة أسبوعيًا">{t('أكثر من 15 ساعة أسبوعيًا', '15+ hrs/week')}</option>
              </select>
            </div>

            <div>
              <label className={labelCls}>{t('خبراتك السابقة في كيانات أو أنشطة شبابية/تطوعية (اختياري)', 'Previous volunteer or student entity experience')}</label>
              <textarea
                rows={2}
                value={form.prev_entity_experience}
                onChange={(e) => setForm({ ...form, prev_entity_experience: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('كيف تتعامل مع الخلافات أو ضغط العمل داخل الفريق؟ (اختياري)', 'How do you handle team conflicts or work pressure?')}</label>
              <textarea
                rows={2}
                value={form.conflict_handling}
                onChange={(e) => setForm({ ...form, conflict_handling: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('ما الذي يميزك عن غيرك ويجعلك إضافة حقيقية؟ (اختياري)', 'What distinguishes you as a candidate?')}</label>
              <input
                value={form.unique_strength}
                onChange={(e) => setForm({ ...form, unique_strength: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('استفسارات أو ملاحظات إضافية (اختياري)', 'Inquiries or Notes (Optional)')}</label>
              <input
                value={form.inquiries}
                onChange={(e) => setForm({ ...form, inquiries: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{t('صورة البطاقة — الوجه الأمامي (اختياري)', 'National ID — Front (Optional)')}</label>
              <label className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium border border-dashed border-slate-300 bg-slate-50 rounded-xl cursor-pointer hover:bg-slate-100">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>
                  {form.national_id_front_url
                    ? t('تم رفع الوجه الأمامي ✓', 'Uploaded ✓')
                    : uploadingField === 'national_id_front_url'
                      ? t('جارٍ الرفع...', 'Uploading...')
                      : t('رفع الوجه الأمامي', 'Upload Front')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0], 'national_id_front_url')}
                />
              </label>
              {(form.national_id_front_url || previewUrls.national_id_front_url) && (
                <img
                  src={form.national_id_front_url || previewUrls.national_id_front_url}
                  alt="معاينة الوجه الأمامي"
                  onClick={() => setZoomImage(form.national_id_front_url || previewUrls.national_id_front_url)}
                  className="mt-2 h-28 w-44 object-cover rounded-lg border border-slate-200 cursor-zoom-in"
                />
              )}
            </div>

            <div>
              <label className={labelCls}>{t('صورة البطاقة — الوجه الخلفي (اختياري)', 'National ID — Back (Optional)')}</label>
              <label className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium border border-dashed border-slate-300 bg-slate-50 rounded-xl cursor-pointer hover:bg-slate-100">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>
                  {form.national_id_back_url
                    ? t('تم رفع الوجه الخلفي ✓', 'Uploaded ✓')
                    : uploadingField === 'national_id_back_url'
                      ? t('جارٍ الرفع...', 'Uploading...')
                      : t('رفع الوجه الخلفي', 'Upload Back')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0], 'national_id_back_url')}
                />
              </label>
              {(form.national_id_back_url || previewUrls.national_id_back_url) && (
                <img
                  src={form.national_id_back_url || previewUrls.national_id_back_url}
                  alt="معاينة الوجه الخلفي"
                  onClick={() => setZoomImage(form.national_id_back_url || previewUrls.national_id_back_url)}
                  className="mt-2 h-28 w-44 object-cover rounded-lg border border-slate-200 cursor-zoom-in"
                />
              )}
            </div>

            <div>
              <label className={labelCls}>{t('السيرة الذاتية (PDF — اختياري)', 'CV / Resume (Optional PDF)')}</label>
              <label className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium border border-dashed border-slate-300 bg-slate-50 rounded-xl cursor-pointer hover:bg-slate-100">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>{form.cv_url ? t('تم إرفاق السيرة الذاتية ✓', 'CV Attached ✓') : t('رفع ملف PDF', 'Upload PDF')}</span>
                <input type="file" accept=".pdf" className="hidden" onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0], 'cv_url')} />
              </label>
            </div>

            {joinQuestions.map((q) => {
              let opts: string[] = [];
              try {
                opts = JSON.parse(q.options_json || '[]');
              } catch {
                opts = [];
              }
              const qKey = String(q.id);
              const val = customAnswers[qKey] || '';
              return (
                <div key={q.id}>
                  <label className={labelCls}>
                    {t(q.question_ar, q.question_en || q.question_ar)}
                    {q.is_required ? <span className="text-rose-600"> *</span> : null}
                  </label>
                  {q.field_type === 'textarea' ? (
                    <textarea
                      rows={3}
                      required={Boolean(q.is_required)}
                      value={val}
                      onChange={(e) => setCustomAnswers({ ...customAnswers, [qKey]: e.target.value })}
                      className={inputCls}
                    />
                  ) : q.field_type === 'select' ? (
                    <select
                      required={Boolean(q.is_required)}
                      value={val}
                      onChange={(e) => setCustomAnswers({ ...customAnswers, [qKey]: e.target.value })}
                      className={inputCls}
                    >
                      <option value="">{t('-- اختر إجابة --', '-- Select --')}</option>
                      {opts.map((opt, idx) => (
                        <option key={idx} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : q.field_type === 'yes_no' ? (
                    <select
                      required={Boolean(q.is_required)}
                      value={val}
                      onChange={(e) => setCustomAnswers({ ...customAnswers, [qKey]: e.target.value })}
                      className={inputCls}
                    >
                      <option value="">{t('-- اختر --', '-- Choose --')}</option>
                      <option value="نعم">{t('نعم', 'Yes')}</option>
                      <option value="لا">{t('لا', 'No')}</option>
                    </select>
                  ) : q.field_type === 'radio' ? (
                    <div className="space-y-2 pt-1">
                      {opts.map((opt, idx) => (
                        <label key={idx} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                          <input
                            type="radio"
                            name={`jq_${q.id}`}
                            required={Boolean(q.is_required)}
                            checked={val === opt}
                            onChange={() => setCustomAnswers({ ...customAnswers, [qKey]: opt })}
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <input
                      type={q.field_type === 'number' ? 'number' : 'text'}
                      required={Boolean(q.is_required)}
                      value={val}
                      onChange={(e) => setCustomAnswers({ ...customAnswers, [qKey]: e.target.value })}
                      className={inputCls}
                    />
                  )}
                </div>
              );
            })}

            {zoomImage && (
              <div
                onClick={() => setZoomImage(null)}
                className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4 cursor-zoom-out"
              >
                <img src={zoomImage} alt="معاينة الصورة" className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl border border-white/20" />
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 space-y-4">
              <p className="text-xs text-slate-500">
                {t(
                  'بإرسال الطلب، أنت تقرّ بصحة البيانات وتخضع طلبات الانضمام لاعتماد الإدارة المختصة قبل إصدار العضوية.',
                  'By submitting, you confirm all details are accurate and understand admission requires official review.'
                )}
              </p>
              <button
                type="submit"
                disabled={submitting || Boolean(uploadingField)}
                className="w-full py-3.5 px-6 text-sm font-bold text-white rounded-xl transition-colors disabled:opacity-50"
                style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}
              >
                {submitting ? t('جارٍ إرسال الطلب...', 'Submitting...') : t('إرسال طلب الانضمام للمراجعة', 'Submit Application for Review')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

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
