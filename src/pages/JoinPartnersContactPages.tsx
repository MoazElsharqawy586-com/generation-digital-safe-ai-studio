import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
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
import { buildWhatsappShareHref } from '../components/LiveUpdatesWidget';
import { normalizeExternalUrl } from '../lib/url';
import { apiFetch } from '../lib/authFetch';
import type { PartnerItem } from '../types';
import { EGYPTIAN_GOVERNORATES, parseEgyptianNationalId } from '../lib/egyptianNationalId';
import { trackEvent } from '../lib/analytics';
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
    avatar_url: '',
    national_id_number: '',
    national_id_front_url: '',
    national_id_back_url: '',
    birth_date: '',
    gender: 'ذكر',
    age: '',
    governorate: '',
    area: '',
    phone: '',
    whatsapp: '',
    email: '',
    password: '',
    qualification: 'طالب جامعي',
    university_school: '',
    academic_year: '',
    major: '',
    graduation_year: '',
    preferred_committee_id: '',
    desired_admin_role: '',
    self_intro: '',
    join_motivation: '',
    initiative_impression: '',
    learning_goals: '',
    committee_experience: '',
    experiences: '',
    skills: '',
    interests: '',
    can_commit: 'نعم، ألتزم بالكامل',
    weekly_hours: '5 - 10 ساعات أسبوعيًا',
    prev_entity_experience: '',
    conflict_handling: '',
    unique_strength: '',
    inquiries: '',
    reason: '',
    availability: '5 - 10 ساعات أسبوعيًا',
    cv_url: '',
    is_certified_trainer: false,
    trainer_certificate_url: '',
    cert_issuer: '',
    cert_number: '',
    training_specialization: ''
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
          preferred_committee_id: String(matched.id),
          is_certified_trainer:
            matched.slug === 'training-education' || matched.requires_trainer_cert === 1
              ? true
              : prev.is_certified_trainer
        }));
      }
    }
  }, [currentPath, committees]);

  const parsedNationalId = parseEgyptianNationalId(form.national_id_number);
  const selectedCommittee = committees.find((c) => String(c.id) === String(form.preferred_committee_id));
  const isPhotographyCommittee = Boolean(
    selectedCommittee && (selectedCommittee.slug === 'photography' || selectedCommittee.requires_governorate === 'الجيزة')
  );
  const isTrainingCommittee = Boolean(
    selectedCommittee && (selectedCommittee.slug === 'training-education' || selectedCommittee.requires_trainer_cert === 1)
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
    field: 'avatar_url' | 'cv_url' | 'national_id_front_url' | 'national_id_back_url' | 'trainer_certificate_url'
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

  const handleCommitteeSelect = (committeeId: string) => {
    const cObj = committees.find((c) => String(c.id) === committeeId);
    const isTrainerComm = Boolean(cObj && (cObj.slug === 'training-education' || cObj.requires_trainer_cert === 1));
    setForm((prev) => ({
      ...prev,
      preferred_committee_id: committeeId,
      is_certified_trainer: isTrainerComm ? true : prev.is_certified_trainer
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

    if (isTrainingCommittee && !form.trainer_certificate_url && !form.cert_issuer.trim()) {
      setError(
        t(
          'للانضمام إلى لجنة التدريب والتأهيل، يُشترط أن تكون مدربًا معتمدًا وإرفاق شهادة الاعتماد أو اسم الجهة المانحة للمراجعة.',
          'Training Committee requires attaching your trainer certificate or issuer details.'
        )
      );
      return;
    }

    // Validate required dynamic custom questions cleanly before sending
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
        reason: form.join_motivation || form.reason,
        experiences: form.prev_entity_experience || form.experiences,
        availability: form.weekly_hours || form.availability,
        birth_date: parsedNationalId.birthDateISO || form.birth_date,
        gender: parsedNationalId.gender || form.gender,
        age: form.age || (parsedNationalId.age !== null ? String(parsedNationalId.age) : ''),
        is_certified_trainer: isTrainingCommittee || form.is_certified_trainer,
        custom_answers: structuredCustomAnswers
      };
      const res = await fetch('/api/public/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إرسال الطلب');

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
    'w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600';

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="text-white py-14 border-b border-slate-800" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-sky-300">{t('بوابة الانضمام والتطوع المعتمدة', 'Official Membership & Volunteering Portal')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">
            {t('استمارة الانضمام إلى مبادرة جيل رقمي آمن', 'Join Safe Digital Generation Initiative')}
          </h1>
          <p className="text-slate-300 max-w-2xl leading-relaxed text-sm sm:text-base">
            {t(
              'املأ استمارة الانضمام الرسمية واختر اللجنة أو الفريق المناسب لمهاراتك. تخضع جميع الطلبات للمراجعة والاعتماد المؤسسي قبل إصدار العضوية والكارنيه الإلكتروني.',
              'Complete the official membership application and choose your preferred committee. All applications undergo institutional review prior to official approval and ID issuance.'
            )}
          </p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex gap-2 p-1 bg-white border border-slate-200 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setTab('apply')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === 'apply' ? 'bg-[#0a192f] text-white' : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {t('تقديم طلب انضمام جديد', 'New Application')}
            </button>
            <button
              type="button"
              onClick={() => setTab('track')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === 'track' ? 'bg-[#0a192f] text-white' : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {t('متابعة حالة طلب سابق', 'Track Application')}
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/committees')}
            className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            <span>{t('استعراض مهام وشروط اللجان الـ 13', 'View all 13 Committees & Conditions')}</span>
          </button>
        </div>

        {tab === 'track' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 max-w-2xl">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-slate-950 font-display">{t('الاستعلام عن حالة طلب الانضمام', 'Check Application Status')}</h2>
              <p className="text-xs text-slate-500">
                {t('أدخل رقم الطلب المرجعي ورقم الهاتف أو الواتساب المسجل به.', 'Enter your application number and registered phone/WhatsApp.')}
              </p>
            </div>
            <form onSubmit={handleTrack} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                required
                placeholder={t('رقم الطلب (مثال: APP-2026-...)', 'Application Number')}
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-num"
              />
              <input
                required
                placeholder={t('رقم الهاتف / الواتساب المسجل بالطلب', 'Registered Phone')}
                value={trackPhone}
                onChange={(e) => setTrackPhone(e.target.value)}
                className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-num"
              />
              <button
                type="submit"
                className="sm:col-span-2 py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl inline-flex items-center justify-center gap-2"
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
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 text-center space-y-5 max-w-2xl mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
              <ClipboardCheck className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-slate-950 font-display">
              {t('تم استلام طلب الانضمام بنجاح', 'Application Received Successfully')}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl mx-auto">{result.message}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 max-w-lg mx-auto">
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-3">
                <p className="text-[11px] text-slate-500">{t('الرقم المرجعي للطلب', 'Application Reference')}</p>
                <p className="text-lg font-extrabold font-mono-num text-[#0a192f] select-all">{result.application_number}</p>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-3">
                <p className="text-[11px] text-blue-700">{t('حالة الاعتماد الحالية', 'Approval Status')}</p>
                <p className="text-sm font-bold text-blue-900 mt-1">{t('بانتظار مراجعة واعتماد الإدارة', 'Pending Admin Review')}</p>
              </div>
            </div>

            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              {t(
                'ملاحظة مؤسسية: لا يتم تفعيل العضوية أو إصدار الكارنيه الإلكتروني إلا بعد مراجعة البيانات والبت فيها من إدارة المبادرة، ويمكنك المتابعة بالرقم المرجعي أعلاه.',
                'Institutional note: Official membership and electronic ID cards are issued strictly after admin review and approval.'
              )}
            </p>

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
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-9">
            {error && (
              <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 text-sm rounded-xl flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Section 1: Basic Personal & Contact Data */}
            <div className="space-y-5">
              <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                {t('1. البيانات الشخصية والتواصل', '1. Personal & Contact Information')}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="sm:col-span-2 lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('السن', 'Age')}
                  </label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('رقم الهاتف (إن اختلف عن الواتساب)', 'Phone Number')}
                  </label>
                  <input
                    inputMode="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="01XXXXXXXXX"
                    className={`${inputCls} font-mono-num`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('المركز / المدينة', 'District / City')}
                  </label>
                  <input
                    value={form.area}
                    onChange={(e) => setForm({ ...form, area: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('النوع', 'Gender')}
                  </label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className={inputCls}
                  >
                    <option value="ذكر">{t('ذكر', 'Male')}</option>
                    <option value="أنثى">{t('أنثى', 'Female')}</option>
                  </select>
                </div>
              </div>

              {/* Optional National ID + Auto extraction */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('كلمة مرور لحسابك (اختياري 8+ أحرف)', 'Account Password (Optional 8+ chars)')}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        minLength={8}
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                        placeholder={t('للدخول لبوابة العضو عند الاعتماد', 'For Member Portal access after approval')}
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('الصورة الشخصية (للكارنيه عند الاعتماد)', 'Personal Photo (Optional)')}
                    </label>
                    <label className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium border border-dashed border-slate-300 bg-white rounded-xl cursor-pointer hover:bg-slate-50">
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
                  </div>
                </div>
                {(form.avatar_url || previewUrls.avatar_url) && (
                  <div className="flex items-center gap-3 pt-1">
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
            </div>

            {/* Section 2: Educational Data */}
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                {t('2. البيانات التعليمية والأكاديمية', '2. Educational Details')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('الجامعة / المدرسة / المعهد', 'University / School')}
                  </label>
                  <input
                    value={form.university_school}
                    onChange={(e) => setForm({ ...form, university_school: e.target.value })}
                    placeholder={t('مثال: جامعة أسيوط / جامعة القاهرة', 'University or School name')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('السنة الدراسية / المرحلة', 'Academic Year / Stage')}
                  </label>
                  <input
                    value={form.academic_year}
                    onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                    placeholder={t('مثال: الفرقة الثالثة / خريج', 'e.g. Year 3 / Graduate')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('المؤهل', 'Qualification')}</label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('التخصص / الكلية', 'Major / Faculty')}</label>
                  <input
                    value={form.major}
                    onChange={(e) => setForm({ ...form, major: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Committee Selection & Conditional Rules */}
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                {t('3. اختيار اللجنة أو الفريق التطوعي', '3. Committee or Team Selection')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('اللجنة أو الفريق الذي ترغب بالانضمام إليه', 'Preferred Committee / Team')} <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={form.preferred_committee_id}
                    onChange={(e) => handleCommitteeSelect(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">{t('-- اختر اللجنة أو الفريق --', '-- Select Committee or Team --')}</option>
                    {committees.map((c) => (
                      <option key={c.id} value={c.id}>
                        {t(c.name_ar, c.name_en)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('المجالات التقنية والتوعوية المهتم بها', 'Areas of Interest')}
                  </label>
                  <input
                    value={form.interests}
                    onChange={(e) => setForm({ ...form, interests: e.target.value })}
                    placeholder={t('الأمن السيبراني، الذكاء الاصطناعي، الميديا، التنظيم...', 'Cybersecurity, AI, Media...')}
                    className={inputCls}
                  />
                </div>
              </div>

              {selectedCommittee && (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs text-slate-700">
                  <p className="font-bold text-slate-950">{t(selectedCommittee.name_ar, selectedCommittee.name_en)}</p>
                  {selectedCommittee.description_ar && <p className="leading-relaxed">{t(selectedCommittee.description_ar, selectedCommittee.description_en)}</p>}
                </div>
              )}

              {/* Condition A: Photography Committee (Giza) */}
              {isPhotographyCommittee && (
                <div className="p-4 rounded-xl border border-amber-300 bg-amber-50/70 text-xs text-amber-950 flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{t('شرط الانضمام: محافظة الجيزة فقط', 'Photography Committee Location Requirement: Giza Only')}</p>
                    <p className="mt-0.5">
                      {t(
                        'يُشترط للانضمام إلى لجنة التصوير والتوثيق الفوتوغرافي أن يكون المتقدم من محافظة الجيزة فقط لتغطية الفعاليات الميدانية.',
                        'Applicants for the Photography Committee must reside in Giza Governorate only.'
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Condition B: Administrative Structure Notice */}
              {isAdminStructureCommittee && (
                <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70 space-y-3 text-xs text-slate-800">
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-slate-950">{t('ضوابط التقديم على الهيكل الإداري', 'Administrative Structure Governance')}</p>
                      <p className="text-slate-600 mt-0.5">
                        {t(
                          'التقديم على الهيكل الإداري لا يمنح صلاحيات إدارة أو لوحة تحكم تلقائيًا؛ بل يخضع لمقابلة ومراجعة قيادية واعتماد رسمي.',
                          'Applying to the administrative structure does not grant automatic dashboard access; roles require leadership review and formal approval.'
                        )}
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {t('الدور الإداري / التنسيقي المقترح', 'Desired Administrative Role')}
                    </label>
                    <input
                      value={form.desired_admin_role}
                      onChange={(e) => setForm({ ...form, desired_admin_role: e.target.value })}
                      placeholder={t('مثال: منسق عمليات، مسؤول متابعة لجان، تنسيق محافظات...', 'e.g. Operations Coordinator...')}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}

              {/* Condition C: Training & Education Committee — Certified Trainer Proof */}
              <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-5 h-5 text-blue-700" />
                    <div>
                      <p className="text-sm font-bold text-slate-950">
                        {isTrainingCommittee
                          ? t('شروط لجنة التدريب والتأهيل (إثبات مدرب معتمد) *', 'Training Committee: Certified Trainer Verification *')
                          : t('هل أنت مدرب معتمد؟ (اختياري)', 'Are you a Certified Trainer? (Optional)')}
                      </p>
                      <p className="text-xs text-slate-500">
                        {isTrainingCommittee
                          ? t(
                              'يُشترط إرفاق شهادة اعتماد المدرب أو بيانات الجهة المانحة لاعتمادك ضمن هيئة التدريب.',
                              'Attach your trainer certificate or accrediting body details for review.'
                            )
                          : t('إذا كانت لديك شهادة تدريب TOT أو اعتماد تدريبي، يمكنك إضافتها هنا.', 'If you hold a trainer certification, add it here.')}
                      </p>
                    </div>
                  </div>
                  {!isTrainingCommittee && (
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-blue-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.is_certified_trainer}
                        onChange={(e) => setForm({ ...form, is_certified_trainer: e.target.checked })}
                      />
                      <span>{t('نعم، أنا مدرب معتمد', 'Yes, Certified Trainer')}</span>
                    </label>
                  )}
                </div>

                {(isTrainingCommittee || form.is_certified_trainer) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t('الجهة المانحة للاعتماد', 'Certifying Body')} {isTrainingCommittee && <span className="text-rose-600">*</span>}
                      </label>
                      <input
                        value={form.cert_issuer}
                        onChange={(e) => setForm({ ...form, cert_issuer: e.target.value })}
                        placeholder={t('مثال: الأكاديمية الوطنية / هيئة حكومية / TOT', 'Issuer Name')}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t('رقم شهادة الاعتماد', 'Certificate Number')}
                      </label>
                      <input
                        value={form.cert_number}
                        onChange={(e) => setForm({ ...form, cert_number: e.target.value })}
                        className={`${inputCls} font-mono-num`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t('التخصص التدريبي', 'Training Specialization')}
                      </label>
                      <input
                        value={form.training_specialization}
                        onChange={(e) => setForm({ ...form, training_specialization: e.target.value })}
                        placeholder={t('أمن سيبراني، ذكاء اصطناعي، برمجة...', 'Cybersecurity, AI...')}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t('إرفاق شهادة الاعتماد (صورة أو PDF)', 'Trainer Certificate File')}
                      </label>
                      <label className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium border border-dashed border-blue-300 bg-white rounded-xl cursor-pointer hover:bg-blue-50/50">
                        <Upload className="w-4 h-4 text-blue-700" />
                        <span>
                          {form.trainer_certificate_url
                            ? t('تم رفع الشهادة ✓', 'Certificate Uploaded ✓')
                            : uploadingField === 'trainer_certificate_url'
                              ? t('جارٍ الرفع...', 'Uploading...')
                              : t('رفع الشهادة', 'Upload Certificate')}
                        </span>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0], 'trainer_certificate_url')}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Section 4: Original Google Form Evaluation Questions */}
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                {t('4. أسئلة التعريف والدافع والتقييم', '4. Introduction, Motivation & Fit')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('عرّفنا بنفسك وبأبرز نقاط قوتك بإيجاز *', 'Tell us briefly about yourself *')}
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={form.self_intro}
                    onChange={(e) => setForm({ ...form, self_intro: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('لماذا ترغب في الانضمام إلى مبادرة جيل رقمي آمن؟ *', 'Why do you want to join Safe Digital Generation? *')}
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={form.join_motivation}
                    onChange={(e) => setForm({ ...form, join_motivation: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('ما رأيك في المبادرة وأنشطتها؟', 'What is your impression of the initiative?')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.initiative_impression}
                    onChange={(e) => setForm({ ...form, initiative_impression: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('ما الذي تتوقع تعلمه واكتسابه من تجربتك معنا؟', 'What do you expect to learn?')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.learning_goals}
                    onChange={(e) => setForm({ ...form, learning_goals: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('ما خبرتك أو معرفتك باللجنة التي اخترتها؟', 'Your experience in the selected committee')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.committee_experience}
                    onChange={(e) => setForm({ ...form, committee_experience: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('المهارات التقنية والشخصية', 'Technical & Soft Skills')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.skills}
                    onChange={(e) => setForm({ ...form, skills: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* Section 5: Commitment, Teamwork & Previous Experience */}
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                {t('5. الالتزام والعمل الجماعي والخبرات السابقة', '5. Commitment, Teamwork & Experience')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('هل تستطيع الالتزام بالعمل التطوعي ومواعيد المهام؟', 'Can you commit to volunteering responsibilities?')}
                  </label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('عدد الساعات المتاحة أسبوعيًا للعمل بالمبادرة', 'Weekly available hours')}
                  </label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('خبراتك السابقة في كيانات أو أنشطة شبابية/تطوعية', 'Previous volunteer or student entity experience')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.prev_entity_experience}
                    onChange={(e) => setForm({ ...form, prev_entity_experience: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('كيف تتعامل مع الخلافات أو ضغط العمل داخل الفريق؟', 'How do you handle team conflicts or work pressure?')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.conflict_handling}
                    onChange={(e) => setForm({ ...form, conflict_handling: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('ما الذي يميزك عن غيرك ويجعلك إضافة حقيقية؟', 'What distinguishes you as a candidate?')}
                  </label>
                  <input
                    value={form.unique_strength}
                    onChange={(e) => setForm({ ...form, unique_strength: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('استفسارات أو ملاحظات إضافية (اختياري)', 'Inquiries or Notes (Optional)')}
                  </label>
                  <input
                    value={form.inquiries}
                    onChange={(e) => setForm({ ...form, inquiries: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* Section 6: Optional ID & CV */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <h2 className="text-lg font-bold text-slate-950 font-display">
                  {t('6. المرفقات والمستندات (اختياري عند التقديم)', '6. Attachments & ID Verification (Optional)')}
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('محمية للإدارة فقط', 'Admin protected')}</span>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('صورة البطاقة — الوجه الأمامي (اختياري)', 'National ID — Front (Optional)')}
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50">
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
                      className="mt-2 h-24 w-full object-cover rounded-lg border border-slate-200 cursor-zoom-in"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('صورة البطاقة — الوجه الخلفي (اختياري)', 'National ID — Back (Optional)')}
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50">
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
                      className="mt-2 h-24 w-full object-cover rounded-lg border border-slate-200 cursor-zoom-in"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('السيرة الذاتية (PDF اختياري)', 'CV / Resume (Optional PDF)')}
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50">
                    <Upload className="w-4 h-4 text-blue-700" />
                    <span>{form.cv_url ? t('تم إرفاق السيرة الذاتية ✓', 'CV Attached ✓') : t('رفع ملف PDF', 'Upload PDF')}</span>
                    <input type="file" accept=".pdf" className="hidden" onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0], 'cv_url')} />
                  </label>
                </div>
              </div>
            </div>

            {zoomImage && (
              <div
                onClick={() => setZoomImage(null)}
                className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4 cursor-zoom-out"
              >
                <img src={zoomImage} alt="معاينة الصورة" className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl border border-white/20" />
              </div>
            )}

            {/* Section 7: Dynamic Join Questions */}
            {joinQuestions.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                  {t('7. أسئلة التقييم الإضافية من الإدارة', '7. Additional Evaluation Questions')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                      <div key={q.id} className={q.field_type === 'textarea' ? 'sm:col-span-2' : ''}>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {t(q.question_ar, q.question_en || q.question_ar)}
                          {q.is_required ? ' *' : ''}
                        </label>
                        {q.field_type === 'textarea' ? (
                          <textarea
                            rows={2}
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
                          <div className="flex flex-wrap gap-3 pt-1">
                            {opts.map((opt, idx) => (
                              <label key={idx} className="inline-flex items-center gap-1.5 text-sm text-slate-700 cursor-pointer">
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
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-xs text-slate-500">
                {t(
                  'بإرسال الطلب، أنت تقرّ بصحة البيانات وتخضع طلبات الانضمام لاعتماد الإدارة المختصة قبل إصدار العضوية.',
                  'By submitting, you confirm all details are accurate and understand admission requires official review.'
                )}
              </p>
              <button
                type="submit"
                disabled={submitting || Boolean(uploadingField)}
                className="px-8 py-3 text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-50 shrink-0"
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

export const PartnersPage: React.FC = () => {
  const { t, navigate, settings, liveVersion } = useApp();
  const [partners, setPartners] = useState<PartnerItem[]>([]);

  useEffect(() => {
    fetch('/api/public/partners')
      .then((r) => r.json())
      .then((d) => setPartners(Array.isArray(d) ? d : []));
  }, [liveVersion]);

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-cyan-400">{t('الجهات الرسمية والداعمة', 'Official Umbrella & Partners')}</p>
            <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('شركاء المبادرة والداعمون', 'Partners & Supporters')}</h1>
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

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-3 gap-6">
        {partners.map((p) => {
          const siteUrl = p.website_url && p.website_url !== '/' && p.website_url !== '#'
            ? /^https?:\/\//i.test(p.website_url.trim())
              ? p.website_url.trim()
              : `https://${p.website_url.trim()}`
            : '';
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
                  <h2 className="text-lg font-bold text-slate-950 font-display mt-1">{t(p.name_ar, p.name_en)}</h2>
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
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors"
                  >
                    <span>{t('زيارة الموقع الرسمي', 'Official Website')}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <a
                  href={buildWhatsappShareHref(p.name_ar, '/partners', settings.site_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('share', { method: 'whatsapp', content_type: 'partner', item_id: String(p.id) })}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('واتساب', 'WhatsApp')}</span>
                </a>
              </div>
            </div>
          );
        })}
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
