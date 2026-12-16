import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Search,
  ShieldCheck,
  Trash2,
  Upload
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EGYPTIAN_GOVERNORATES, parseEgyptianNationalId } from '../lib/egyptianNationalId';
import { trackEvent } from '../lib/analytics';

export const TRAINER_SPECIALIZATIONS_LIST = [
  'الأمن السيبراني والأمن الرقمي',
  'الذكاء الاصطناعي',
  'البرمجة وتطوير البرمجيات',
  'تصميم الجرافيك',
  'التصميم الرقمي',
  'التسويق الإلكتروني',
  'صناعة المحتوى والإعلام الرقمي',
  'المهارات الرقمية',
  'التحول الرقمي',
  'ريادة الأعمال التكنولوجية',
  'مهارات الحاسب الآلي',
  'السلامة الرقمية والتوعية الإلكترونية',
  'تخصصات أخرى'
] as const;

export const TrainerJoinPage: React.FC = () => {
  const { t, lang, navigate } = useApp();
  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  const [viewMode, setViewMode] = useState<'apply' | 'track'>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('tab') === 'track') return 'track';
    }
    return 'apply';
  });

  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    application_number: string;
    status: string;
    message: string;
  } | null>(null);

  const [uploadedCertNames, setUploadedCertNames] = useState<{ url: string; name: string }[]>([]);
  const [uploadedFileLabels, setUploadedFileLabels] = useState<Record<string, string>>({});

  const [form, setForm] = useState({
    full_name: '',
    birth_date: '',
    national_id_number: '',
    governorate: '',
    address: '',
    phone: '',
    whatsapp: '',
    email: '',
    qualification: '',
    academic_specialization: '',
    university_institution: '',
    academic_degree: '',
    current_job: '',
    main_specialization: '',
    additional_specializations: [] as string[],
    years_of_experience: '',
    worked_as_trainer_before: 'نعم',
    previous_training_entities: '',
    target_age_groups: '',
    trainees_count: '',
    training_experience_desc: '',
    has_tot_certificate: 'لا',
    has_professional_certs: 'لا',
    cv_file_url: '',
    qualification_file_url: '',
    certificates_urls: [] as string[],
    tot_certificate_url: '',
    portfolio_url: '',
    proposed_program_title: '',
    proposed_program_desc: '',
    training_objectives: '',
    proposed_hours: '',
    program_target_audience: '',
    delivery_mode: 'هجين',
    declaration_accuracy: false,
    declaration_review: false,
    declaration_standards: false,
    directory_consent: true
  });

  // Tracker state
  const [trackCode, setTrackCode] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackResult, setTrackResult] = useState<any>(null);
  const [trackError, setTrackError] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const p = new URLSearchParams(window.location.search);
    if (p.get('tab') === 'track') setViewMode('track');
  }, []);

  const parsedNid = parseEgyptianNationalId(form.national_id_number);

  const handleNationalIdChange = (raw: string) => {
    const parsed = parseEgyptianNationalId(raw);
    setForm((prev) => ({
      ...prev,
      national_id_number: parsed.clean,
      ...(parsed.isValid
        ? {
            birth_date: prev.birth_date || parsed.birthDateISO,
            governorate: prev.governorate || parsed.governorate
          }
        : {})
    }));
  };

  const toggleAdditionalSpecialization = (spec: string) => {
    setForm((prev) => {
      const exists = prev.additional_specializations.includes(spec);
      return {
        ...prev,
        additional_specializations: exists
          ? prev.additional_specializations.filter((s) => s !== spec)
          : [...prev.additional_specializations, spec]
      };
    });
  };

  const uploadPrivateFile = async (
    file: File,
    field: 'cv_file_url' | 'qualification_file_url' | 'tot_certificate_url' | 'certificates_urls'
  ) => {
    setUploadingField(field);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/public/trainers/upload', {
        method: 'POST',
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل رفع الملف');

      if (field === 'certificates_urls') {
        setForm((prev) => ({
          ...prev,
          certificates_urls: [...prev.certificates_urls, data.url]
        }));
        setUploadedCertNames((prev) => [...prev, { url: data.url, name: file.name }]);
      } else {
        setForm((prev) => ({ ...prev, [field]: data.url }));
        setUploadedFileLabels((prev) => ({ ...prev, [field]: file.name }));
      }
    } catch (e: any) {
      setError(e.message || 'تعذر رفع المستند');
    } finally {
      setUploadingField(null);
    }
  };

  const removeCertificateFile = (url: string) => {
    setForm((prev) => ({
      ...prev,
      certificates_urls: prev.certificates_urls.filter((u) => u !== url)
    }));
    setUploadedCertNames((prev) => prev.filter((item) => item.url !== url));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!parsedNid.isValid) {
      setError(
        t(
          'يرجى إدخال الرقم القومي المصري الصحيح المكون من 14 رقمًا.',
          'Please enter a valid 14-digit Egyptian National ID.'
        )
      );
      return;
    }

    if (!form.cv_file_url) {
      setError(t('يرجى رفع ملف السيرة الذاتية بصيغة PDF.', 'Please upload your CV as a PDF file.'));
      return;
    }

    if (!form.qualification_file_url) {
      setError(t('يرجى رفع صورة أو ملف المؤهل الدراسي.', 'Please upload your qualification document.'));
      return;
    }

    if (!form.declaration_accuracy || !form.declaration_review || !form.declaration_standards) {
      setError(
        t(
          'يجب الموافقة على الإقرارات والتعهدات المهنية الثلاثة في نهاية الاستمارة قبل الإرسال.',
          'Please accept all three declarations before submitting.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/trainers/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إرسال طلب المدرب');

      trackEvent('sign_up', {
        method: 'certified_trainer_form',
        specialization: form.main_specialization,
        application_number: data.application_number
      });
      setResult(data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      setError(e.message || 'حدث خطأ أثناء إرسال الاستمارة');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackResult(null);
    const res = await fetch(
      `/api/public/trainers/status?code=${encodeURIComponent(trackCode)}&phone=${encodeURIComponent(trackPhone)}`
    );
    const data = await res.json();
    if (!res.ok) {
      setTrackError(data.error || t('لم يتم العثور على طلب مدرب مطابق', 'Application not found'));
    } else {
      setTrackResult(data);
    }
  };

  const statusText = (s?: string) => {
    const map: Record<string, string> = {
      new: t('طلب جديد — قيد الفرز الأولي', 'New Request'),
      under_review: t('قيد المراجعة من لجنة الاعتماد', 'Under Review'),
      needs_info: t('مطلوب استكمال بيانات أو مستندات', 'Additional Info Needed'),
      interview: t('مقابلة أو تقييم فني', 'Interview / Technical Assessment'),
      preliminary_approval: t('قبول مبدئي', 'Preliminary Approval'),
      approved: t('مدرب معتمد', 'Approved Certified Trainer'),
      rejected: t('مرفوض', 'Rejected')
    };
    return map[s || ''] || t('طلب جديد', 'New Request');
  };

  const inputCls =
    'w-full px-4 py-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600';
  const labelCls = 'block text-sm font-bold text-slate-900 mb-2';

  return (
    <div className="bg-slate-50 min-h-screen">
      {/* Header Banner */}
      <section className="text-white py-14 border-b border-slate-800" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-300">
            <GraduationCap className="w-4 h-4" />
            <span>{t('هيئة التدريب والاعتماد — مبادرة جيل رقمي آمن', 'Certified Trainers Portal — Safe Digital Generation')}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold font-display leading-snug">
            {t(
              'استمارة التسجيل للانضمام إلى فريق المدربين المعتمدين',
              'Certified Trainers Team Registration Form'
            )}
          </h1>
          <p className="text-slate-300 max-w-3xl leading-relaxed text-sm sm:text-base">
            {t(
              'تفتح مبادرة جيل رقمي آمن باب التسجيل للمتخصصين والخبراء وأصحاب الكفاءات الراغبين في الانضمام إلى فريق المدربين، والمساهمة في تقديم البرامج التدريبية وورش العمل في مجالات التكنولوجيا والأمن الرقمي والذكاء الاصطناعي والبرمجة والتصميم والمهارات الرقمية.',
              'Safe Digital Generation welcomes specialists and experienced professionals to apply to join the Certified Trainers Team and contribute to workshops and training programs across cybersecurity, AI, programming, digital design, and digital skills.'
            )}
          </p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        {/* Dual Portal Access Links */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/join"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/join');
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-slate-300 text-slate-700 hover:border-blue-600 hover:text-blue-700 rounded-xl transition-colors"
            >
              <span>{t('انضم إلى مبادرة جيل رقمي آمن', 'Join Safe Digital Generation')}</span>
            </a>
            <span
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-xl"
              style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}
            >
              <GraduationCap className="w-4 h-4 text-cyan-300" />
              <span>{t('انضم إلى فريق المدربين المعتمدين', 'Join Certified Trainers Team')}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'apply' ? 'track' : 'apply'))}
            className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1.5 self-start sm:self-center"
          >
            <Search className="w-3.5 h-3.5" />
            <span>
              {viewMode === 'apply'
                ? t('متابعة حالة طلب مدرب سابق', 'Track Existing Trainer Application')
                : t('العودة لاستمارة التقديم', 'Back to Application Form')}
            </span>
          </button>
        </div>

        {viewMode === 'track' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-slate-950 font-display">
                {t('الاستعلام عن حالة طلب الانضمام لفريق المدربين', 'Check Trainer Application Status')}
              </h2>
              <p className="text-xs text-slate-500">
                {t(
                  'أدخل الرقم المرجعي للطلب ورقم الهاتف المسجل به للاطلاع على حالة المراجعة والاعتماد.',
                  'Enter your application reference code and registered phone number.'
                )}
              </p>
            </div>
            <form onSubmit={handleTrack} className="space-y-4">
              <div>
                <label className={labelCls}>{t('رقم طلب المدرب (مثال: TRN-APP-2026-...)', 'Trainer Application Number')}</label>
                <input
                  required
                  placeholder="TRN-APP-2026-XXXXXX"
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value)}
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className={labelCls}>{t('رقم الهاتف المسجل بالطلب', 'Registered Phone Number')}</label>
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
                <span>{t('استعلام عن الحالة', 'Check Status')}</span>
              </button>
            </form>

            {trackError && <p className="text-sm text-rose-700 font-medium">{trackError}</p>}

            {trackResult && (
              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-950">{trackResult.application.full_name}</span>
                  <span className="font-mono-num text-xs font-semibold text-blue-700">
                    {trackResult.application.application_number}
                  </span>
                </div>
                <p className="text-sm">
                  {t('الحالة الحالية:', 'Current Status:')}{' '}
                  <strong className="text-[#0a192f]">{statusText(trackResult.application.status)}</strong>
                </p>
                <p className="text-xs text-slate-600">
                  {t('التخصص الرئيسي:', 'Primary Specialization:')}{' '}
                  <strong>{trackResult.application.main_specialization}</strong>
                </p>
                {trackResult.application.admin_notes && (
                  <p className="text-sm text-slate-700 bg-white border border-slate-200 p-3 rounded-lg">
                    {trackResult.application.admin_notes}
                  </p>
                )}
                {trackResult.trainerProfile && (
                  <div className="pt-2 border-t border-slate-200 space-y-2 text-xs">
                    <p className="font-bold text-emerald-800">
                      {t('تم الاعتماد بنجاح! رقم المدرب:', 'Approved! Trainer Number:')}{' '}
                      <span className="font-mono-num">{trackResult.trainerProfile.trainer_number}</span>
                    </p>
                    <p className="text-slate-600">{trackResult.trainerProfile.accrediting_body}</p>
                    <button
                      type="button"
                      onClick={() => navigate(`/verify?trainer=${encodeURIComponent(trackResult.trainerProfile.trainer_number)}`)}
                      className="px-4 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>{t('عرض بطاقة الاعتماد الإلكترونية', 'View Trainer Verification Card')}</span>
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
              {t('تم استلام طلب الانضمام إلى فريق المدربين بنجاح', 'Trainer Application Received')}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl mx-auto">{result.message}</p>

            <div className="space-y-3 max-w-md mx-auto">
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-3">
                <p className="text-[11px] text-slate-500">{t('الرقم المرجعي لطلب المدرب', 'Trainer Application Reference')}</p>
                <p className="text-lg font-extrabold font-mono-num text-[#0a192f] select-all">{result.application_number}</p>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-3">
                <p className="text-[11px] text-blue-700">{t('الحالة الحالية للطلب', 'Current Status')}</p>
                <p className="text-sm font-bold text-blue-900 mt-0.5">
                  {t('طلب جديد — بانتظار المراجعة والاعتماد المؤسسي', 'New Request — Pending Review & Accreditation')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setTrackCode(result.application_number);
                  setTrackPhone(form.phone);
                  setViewMode('track');
                }}
                className="px-6 py-2.5 text-xs font-semibold bg-[#0a192f] hover:bg-slate-800 text-white rounded-xl"
              >
                {t('متابعة حالة الطلب الآن', 'Track Status Now')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="px-5 py-2.5 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-xl"
              >
                {t('العودة للرئيسية', 'Back to Home')}
              </button>
            </div>
          </div>
        ) : (
          /* STRICT SINGLE-COLUMN VERTICAL FORM — ALL 37 QUESTIONS SEQUENTIALLY TOP TO BOTTOM */
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            {error && (
              <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 text-sm rounded-xl flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                {t(
                  'ملاحظة مؤسسية: جميع المستندات المرفوعة والبيانات الشخصية محمية ومقصورة على لجنة الاعتماد والتدريب بالمبادرة فقط، ولا يتم اعتماد المدرب إلا بعد المراجعة واجتياز التقييم.',
                  'All uploaded credentials and personal information are protected for Accreditation Committee review only.'
                )}
              </span>
            </div>

            {/* 1. الاسم الرباعي */}
            <div>
              <label className={labelCls}>
                1. {t('الاسم الرباعي', 'Full Name (4 parts)')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder={t('اكتب الاسم الرباعي كاملًا باللغة العربية', 'Enter your full legal name')}
                className={inputCls}
              />
            </div>

            {/* 2. تاريخ الميلاد */}
            <div>
              <label className={labelCls}>
                2. {t('تاريخ الميلاد', 'Date of Birth')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="date"
                value={form.birth_date}
                onChange={(e) => setForm({ ...form, birth_date: e.target.value })}
                className={`${inputCls} font-mono-num`}
              />
            </div>

            {/* 3. الرقم القومي */}
            <div>
              <label className={labelCls}>
                3. {t('الرقم القومي (14 رقمًا)', 'Egyptian National ID (14 digits)')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                inputMode="numeric"
                maxLength={14}
                value={form.national_id_number}
                onChange={(e) => handleNationalIdChange(e.target.value)}
                placeholder="14-digit National ID"
                className={`${inputCls} font-mono-num`}
              />
              {form.national_id_number.length > 0 && form.national_id_number.length === 14 && !parsedNid.isValid && (
                <p className="text-xs text-rose-600 mt-1.5">{parsedNid.errorAr || t('الرقم القومي غير صالح', 'Invalid National ID')}</p>
              )}
            </div>

            {/* 4. المحافظة */}
            <div>
              <label className={labelCls}>
                4. {t('المحافظة', 'Governorate')} <span className="text-rose-600">*</span>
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

            {/* 5. العنوان */}
            <div>
              <label className={labelCls}>
                5. {t('العنوان التفصيلي', 'Full Address')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder={t('المركز / الحي / الشارع', 'District / City / Street')}
                className={inputCls}
              />
            </div>

            {/* 6. رقم الهاتف */}
            <div>
              <label className={labelCls}>
                6. {t('رقم الهاتف', 'Phone Number')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                inputMode="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="01XXXXXXXXX"
                className={`${inputCls} font-mono-num`}
              />
            </div>

            {/* 7. رقم واتساب */}
            <div>
              <label className={labelCls}>
                7. {t('رقم واتساب', 'WhatsApp Number')} <span className="text-rose-600">*</span>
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

            {/* 8. البريد الإلكتروني */}
            <div>
              <label className={labelCls}>
                8. {t('البريد الإلكتروني الرسمي للمتابعة', 'Email Address')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="trainer@example.com"
                className={inputCls}
              />
            </div>

            {/* 9. المؤهل الدراسي */}
            <div>
              <label className={labelCls}>
                9. {t('المؤهل الدراسي', 'Academic Qualification')} <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('-- اختر المؤهل الدراسي --', '-- Select Qualification --')}</option>
                <option value="بكالوريوس / ليسانس">{t('بكالوريوس / ليسانس', 'Bachelor Degree')}</option>
                <option value="دبلوم دراسات عليا">{t('دبلوم دراسات عليا', 'Postgraduate Diploma')}</option>
                <option value="ماجستير">{t('ماجستير', 'Master Degree')}</option>
                <option value="دكتوراه">{t('دكتوراه', 'PhD / Doctorate')}</option>
                <option value="مؤهل فوق متوسط / متوسط">{t('مؤهل فوق متوسط / متوسط', 'Technical Diploma')}</option>
                <option value="طالب جامعي (سنوات نهائية)">{t('طالب جامعي (سنوات نهائية)', 'Senior Undergraduate Student')}</option>
              </select>
            </div>

            {/* 10. التخصص الدراسي */}
            <div>
              <label className={labelCls}>
                10. {t('التخصص الدراسي', 'Academic Major / Specialization')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.academic_specialization}
                onChange={(e) => setForm({ ...form, academic_specialization: e.target.value })}
                placeholder={t('مثال: علوم الحاسب، هندسة البرمجيات، نظم المعلومات...', 'e.g. Computer Science, Software Engineering...')}
                className={inputCls}
              />
            </div>

            {/* 11. الجامعة أو المؤسسة التعليمية */}
            <div>
              <label className={labelCls}>
                11. {t('الجامعة أو المؤسسة التعليمية', 'University or Educational Institution')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.university_institution}
                onChange={(e) => setForm({ ...form, university_institution: e.target.value })}
                placeholder={t('اسم الجامعة أو الأكاديمية أو المعهد', 'University or institution name')}
                className={inputCls}
              />
            </div>

            {/* 12. الدرجة العلمية */}
            <div>
              <label className={labelCls}>
                12. {t('الدرجة العلمية', 'Academic Degree / Rank')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.academic_degree}
                onChange={(e) => setForm({ ...form, academic_degree: e.target.value })}
                placeholder={t('مثال: بكالوريوس / ماجستير / دكتوراه / أستاذ مساعد...', 'e.g. B.Sc., M.Sc., Ph.D.')}
                className={inputCls}
              />
            </div>

            {/* 13. الوظيفة الحالية */}
            <div>
              <label className={labelCls}>
                13. {t('الوظيفة الحالية', 'Current Job / Title')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.current_job}
                onChange={(e) => setForm({ ...form, current_job: e.target.value })}
                placeholder={t('المسمى الوظيفي الحالي وجهة العمل', 'Current role and organization')}
                className={inputCls}
              />
            </div>

            {/* 14. التخصص التدريبي الرئيسي */}
            <div>
              <label className={labelCls}>
                14. {t('التخصص التدريبي الرئيسي (اختيار واحد)', 'Primary Training Specialization (Single Choice)')}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.main_specialization}
                onChange={(e) => setForm({ ...form, main_specialization: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('-- اختر التخصص التدريبي الرئيسي --', '-- Select Primary Specialization --')}</option>
                {TRAINER_SPECIALIZATIONS_LIST.map((spec) => (
                  <option key={spec} value={spec}>
                    {spec}
                  </option>
                ))}
              </select>
            </div>

            {/* 15. التخصصات التدريبية الإضافية */}
            <div>
              <label className={labelCls}>
                15. {t('التخصصات التدريبية الإضافية (يمكن اختيار أكثر من تخصص)', 'Additional Training Specializations (Multi-Select)')}
              </label>
              <div className="space-y-2.5 p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                {TRAINER_SPECIALIZATIONS_LIST.map((spec) => (
                  <label key={spec} className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.additional_specializations.includes(spec)}
                      onChange={() => toggleAdditionalSpecialization(spec)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>{spec}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 16. عدد سنوات الخبرة */}
            <div>
              <label className={labelCls}>
                16. {t('عدد سنوات الخبرة', 'Years of Experience')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="number"
                min={0}
                max={60}
                value={form.years_of_experience}
                onChange={(e) => setForm({ ...form, years_of_experience: e.target.value })}
                placeholder="3"
                className={`${inputCls} font-mono-num`}
              />
            </div>

            {/* 17. هل سبق لك العمل كمدرب؟ */}
            <div>
              <label className={labelCls}>
                17. {t('هل سبق لك العمل كمدرب؟', 'Have you worked as a trainer before?')} <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.worked_as_trainer_before}
                onChange={(e) => setForm({ ...form, worked_as_trainer_before: e.target.value })}
                className={inputCls}
              >
                <option value="نعم">{t('نعم', 'Yes')}</option>
                <option value="لا">{t('لا', 'No')}</option>
              </select>
            </div>

            {/* 18. الجهات التي سبق لك التدريب بها */}
            <div>
              <label className={labelCls}>
                18. {t('الجهات التي سبق لك التدريب بها', 'Organizations/Institutions Where You Previously Trained')}
              </label>
              <textarea
                rows={2}
                value={form.previous_training_entities}
                onChange={(e) => setForm({ ...form, previous_training_entities: e.target.value })}
                placeholder={t('اذكر الجامعات أو المراكز أو المؤسسات أو المبادرات (إن وجدت)', 'List universities, centers, or initiatives if any')}
                className={inputCls}
              />
            </div>

            {/* 19. الفئات العمرية التي تستطيع تدريبها */}
            <div>
              <label className={labelCls}>
                19. {t('الفئات العمرية التي تستطيع تدريبها', 'Target Age Groups You Can Train')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.target_age_groups}
                onChange={(e) => setForm({ ...form, target_age_groups: e.target.value })}
                placeholder={t('مثال: الأطفال (9-14 سنة)، الشباب والطلاب (15-28 سنة)، أولياء الأمور...', 'e.g. Kids, Youth, University Students, Adults')}
                className={inputCls}
              />
            </div>

            {/* 20. عدد المتدربين الذين سبق تدريبهم */}
            <div>
              <label className={labelCls}>
                20. {t('عدد المتدربين الذين سبق تدريبهم تقريبًا', 'Approximate Number of Trainees Previously Trained')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="number"
                min={0}
                value={form.trainees_count}
                onChange={(e) => setForm({ ...form, trainees_count: e.target.value })}
                placeholder="150"
                className={`${inputCls} font-mono-num`}
              />
            </div>

            {/* 21. وصف الخبرة التدريبية */}
            <div>
              <label className={labelCls}>
                21. {t('وصف الخبرة التدريبية والمهنية', 'Description of Training & Professional Experience')} <span className="text-rose-600">*</span>
              </label>
              <textarea
                required
                rows={4}
                value={form.training_experience_desc}
                onChange={(e) => setForm({ ...form, training_experience_desc: e.target.value })}
                placeholder={t('لخّص مسيرتك التدريبية وأبرز الموضوعات وورش العمل التي قدمتها', 'Summarize your training background and delivered workshops')}
                className={inputCls}
              />
            </div>

            {/* 22. هل تمتلك شهادة إعداد مدربين TOT؟ */}
            <div>
              <label className={labelCls}>
                22. {t('هل تمتلك شهادة إعداد مدربين TOT؟', 'Do you hold a TOT (Training of Trainers) certificate?')} <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.has_tot_certificate}
                onChange={(e) => setForm({ ...form, has_tot_certificate: e.target.value })}
                className={inputCls}
              >
                <option value="نعم">{t('نعم', 'Yes')}</option>
                <option value="لا">{t('لا', 'No')}</option>
              </select>
            </div>

            {/* 23. هل تمتلك شهادات اعتماد مهني؟ */}
            <div>
              <label className={labelCls}>
                23. {t('هل تمتلك شهادات اعتماد مهني في تخصصك؟', 'Do you hold professional certifications in your field?')} <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.has_professional_certs}
                onChange={(e) => setForm({ ...form, has_professional_certs: e.target.value })}
                className={inputCls}
              >
                <option value="نعم">{t('نعم', 'Yes')}</option>
                <option value="لا">{t('لا', 'No')}</option>
              </select>
            </div>

            {/* 24. رفع السيرة الذاتية PDF */}
            <div>
              <label className={labelCls}>
                24. {t('رفع السيرة الذاتية (PDF فقط)', 'Upload CV / Resume (PDF Only)')} <span className="text-rose-600">*</span>
              </label>
              <label className="w-full flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-medium border border-dashed border-slate-300 bg-slate-50 rounded-xl cursor-pointer hover:bg-blue-50/40">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>
                  {uploadingField === 'cv_file_url'
                    ? t('جارٍ رفع السيرة الذاتية...', 'Uploading CV...')
                    : form.cv_file_url
                      ? `${t('تم رفع السيرة الذاتية ✓', 'CV Uploaded ✓')} (${uploadedFileLabels.cv_file_url || 'PDF'})`
                      : t('اختر ملف السيرة الذاتية PDF', 'Choose PDF File')}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && uploadPrivateFile(e.target.files[0], 'cv_file_url')}
                />
              </label>
            </div>

            {/* 25. رفع صورة المؤهل الدراسي */}
            <div>
              <label className={labelCls}>
                25. {t('رفع صورة المؤهل الدراسي (صورة أو PDF)', 'Upload Academic Qualification (Image or PDF)')} <span className="text-rose-600">*</span>
              </label>
              <label className="w-full flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-medium border border-dashed border-slate-300 bg-slate-50 rounded-xl cursor-pointer hover:bg-blue-50/40">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>
                  {uploadingField === 'qualification_file_url'
                    ? t('جارٍ رفع المؤهل الدراسي...', 'Uploading Qualification...')
                    : form.qualification_file_url
                      ? `${t('تم رفع المؤهل الدراسي ✓', 'Qualification Uploaded ✓')} (${uploadedFileLabels.qualification_file_url || ''})`
                      : t('اختر صورة أو ملف المؤهل الدراسي', 'Choose Qualification File')}
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && uploadPrivateFile(e.target.files[0], 'qualification_file_url')}
                />
              </label>
            </div>

            {/* 26. رفع الشهادات التدريبية والمهنية */}
            <div>
              <label className={labelCls}>
                26. {t('رفع الشهادات التدريبية والمهنية (يمكن رفع أكثر من ملف)', 'Upload Training & Professional Certificates (Multiple files allowed)')}
              </label>
              <label className="w-full flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-medium border border-dashed border-slate-300 bg-slate-50 rounded-xl cursor-pointer hover:bg-blue-50/40">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>
                  {uploadingField === 'certificates_urls'
                    ? t('جارٍ رفع الشهادة...', 'Uploading Certificate...')
                    : t('إرفاق شهادة تدريبية أو مهنية (صورة أو PDF)', 'Add Training / Professional Certificate')}
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadPrivateFile(f, 'certificates_urls');
                    e.target.value = '';
                  }}
                />
              </label>
              {uploadedCertNames.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {uploadedCertNames.map((item, idx) => (
                    <div
                      key={item.url}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900"
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>{idx + 1}. {item.name}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => removeCertificateFile(item.url)}
                        className="text-rose-600 hover:text-rose-800 p-1"
                        title={t('حذف الملف', 'Remove')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 27. رفع شهادة TOT إن وجدت */}
            <div>
              <label className={labelCls}>
                27. {t('رفع شهادة إعداد المدربين TOT إن وجدت (اختياري)', 'Upload TOT Certificate if Available (Optional)')}
              </label>
              <label className="w-full flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-medium border border-dashed border-slate-300 bg-slate-50 rounded-xl cursor-pointer hover:bg-blue-50/40">
                <Upload className="w-4 h-4 text-blue-700" />
                <span>
                  {uploadingField === 'tot_certificate_url'
                    ? t('جارٍ رفع شهادة TOT...', 'Uploading TOT...')
                    : form.tot_certificate_url
                      ? `${t('تم رفع شهادة TOT ✓', 'TOT Uploaded ✓')} (${uploadedFileLabels.tot_certificate_url || ''})`
                      : t('اختر ملف شهادة TOT (صورة أو PDF)', 'Choose TOT File')}
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && uploadPrivateFile(e.target.files[0], 'tot_certificate_url')}
                />
              </label>
            </div>

            {/* 28. رابط نماذج الأعمال أو المحاضرات السابقة إن وجد */}
            <div>
              <label className={labelCls}>
                28. {t('رابط نماذج الأعمال أو المحاضرات السابقة إن وجد (اختياري)', 'Portfolio / Previous Lectures Link (Optional)')}
              </label>
              <input
                type="url"
                value={form.portfolio_url}
                onChange={(e) => setForm({ ...form, portfolio_url: e.target.value })}
                placeholder="https://..."
                className={inputCls}
              />
            </div>

            {/* 29. عنوان البرنامج التدريبي الذي ترغب في تقديمه */}
            <div>
              <label className={labelCls}>
                29. {t('عنوان البرنامج التدريبي الذي ترغب في تقديمه بالمبادرة', 'Proposed Training Program Title')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.proposed_program_title}
                onChange={(e) => setForm({ ...form, proposed_program_title: e.target.value })}
                placeholder={t('اكتب عنوان الورشة أو الدورة المقترحة', 'Enter proposed course or workshop title')}
                className={inputCls}
              />
            </div>

            {/* 30. وصف البرنامج التدريبي */}
            <div>
              <label className={labelCls}>
                30. {t('وصف البرنامج التدريبي ومحتواه', 'Proposed Training Program Description')} <span className="text-rose-600">*</span>
              </label>
              <textarea
                required
                rows={4}
                value={form.proposed_program_desc}
                onChange={(e) => setForm({ ...form, proposed_program_desc: e.target.value })}
                placeholder={t('اشرح المحاور الأساسية والمنهجية العملية للبرنامج', 'Describe main modules and practical methodology')}
                className={inputCls}
              />
            </div>

            {/* 31. الأهداف التدريبية */}
            <div>
              <label className={labelCls}>
                31. {t('الأهداف التدريبية والمخرجات المتوقعة', 'Training Objectives & Expected Outcomes')} <span className="text-rose-600">*</span>
              </label>
              <textarea
                required
                rows={3}
                value={form.training_objectives}
                onChange={(e) => setForm({ ...form, training_objectives: e.target.value })}
                placeholder={t('ما المهارات التي سيكتسبها المتدربون بنهاية البرنامج؟', 'What skills will trainees gain?')}
                className={inputCls}
              />
            </div>

            {/* 32. عدد الساعات التدريبية المقترحة */}
            <div>
              <label className={labelCls}>
                32. {t('عدد الساعات التدريبية المقترحة', 'Proposed Training Hours')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="number"
                min={1}
                max={500}
                value={form.proposed_hours}
                onChange={(e) => setForm({ ...form, proposed_hours: e.target.value })}
                placeholder="12"
                className={`${inputCls} font-mono-num`}
              />
            </div>

            {/* 33. الفئة المستهدفة من البرنامج */}
            <div>
              <label className={labelCls}>
                33. {t('الفئة المستهدفة من البرنامج', 'Target Audience of the Program')} <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={form.program_target_audience}
                onChange={(e) => setForm({ ...form, program_target_audience: e.target.value })}
                placeholder={t('مثال: طلاب الجامعات، الخريجين، المعلمين، أولياء الأمور...', 'e.g. University students, graduates, teachers...')}
                className={inputCls}
              />
            </div>

            {/* 34. أسلوب التدريب */}
            <div>
              <label className={labelCls}>
                34. {t('أسلوب التدريب المفضل', 'Training Delivery Mode')} <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.delivery_mode}
                onChange={(e) => setForm({ ...form, delivery_mode: e.target.value })}
                className={inputCls}
              >
                <option value="حضوري">{t('حضوري (ميداني / قاعات)', 'Onsite (In-Person)')}</option>
                <option value="أونلاين">{t('أونلاين (تفاعلي عن بُعد)', 'Online (Live Remote)')}</option>
                <option value="هجين">{t('هجين (حضوري وأونلاين)', 'Hybrid (Onsite & Online)')}</option>
              </select>
            </div>

            {/* 35. إقرار بصحة البيانات والمستندات */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <label className="flex items-start gap-3 cursor-pointer text-sm text-slate-900">
                <input
                  required
                  type="checkbox"
                  checked={form.declaration_accuracy}
                  onChange={(e) => setForm({ ...form, declaration_accuracy: e.target.checked })}
                  className="w-4 h-4 mt-1 rounded border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="font-bold">35.</strong>{' '}
                  {t(
                    'أقرّ بأن جميع البيانات المدخلة والمستندات والشهادات المرفوعة صحيحة ودقيقة وتقع على مسؤوليتي الكاملة.',
                    'I declare that all submitted details, documents, and certificates are true and accurate.'
                  )}{' '}
                  <span className="text-rose-600">*</span>
                </span>
              </label>
            </div>

            {/* 36. الموافقة على مراجعة المؤهلات والخبرات والشهادات */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <label className="flex items-start gap-3 cursor-pointer text-sm text-slate-900">
                <input
                  required
                  type="checkbox"
                  checked={form.declaration_review}
                  onChange={(e) => setForm({ ...form, declaration_review: e.target.checked })}
                  className="w-4 h-4 mt-1 rounded border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="font-bold">36.</strong>{' '}
                  {t(
                    'أوافق على قيام لجنة الاعتماد والتدريب بالمبادرة بمراجعة وفحص مؤهلاتي وخبراتي وشهاداتي وإجراء مقابلة أو تقييم فني قبل الاعتماد.',
                    'I consent to qualification, experience, and certificate verification and technical assessment by the initiative committee.'
                  )}{' '}
                  <span className="text-rose-600">*</span>
                </span>
              </label>
            </div>

            {/* 37. الموافقة على الالتزام بالمعايير المهنية للمبادرة */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <label className="flex items-start gap-3 cursor-pointer text-sm text-slate-900">
                <input
                  required
                  type="checkbox"
                  checked={form.declaration_standards}
                  onChange={(e) => setForm({ ...form, declaration_standards: e.target.checked })}
                  className="w-4 h-4 mt-1 rounded border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="font-bold">37.</strong>{' '}
                  {t(
                    'أتعهد بالالتزام الكامل بالمعايير المهنية والأخلاقية وميثاق التدريب المعتمد لمبادرة جيل رقمي آمن عند اعتماد الطلب.',
                    'I commit to adhering to all professional and ethical training standards of Safe Digital Generation.'
                  )}{' '}
                  <span className="text-rose-600">*</span>
                </span>
              </label>
            </div>

            {/* Optional Public Directory Opt-In */}
            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/50">
              <label className="flex items-start gap-3 cursor-pointer text-xs sm:text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={form.directory_consent}
                  onChange={(e) => setForm({ ...form, directory_consent: e.target.checked })}
                  className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700"
                />
                <span>
                  {t(
                    'أوافق على نشر اسمي وتخصصي التدريبي وسنوات الخبرة في الدليل العام للمدربين المعتمدين بالموقع بعد إتمام الاعتماد الرسمي (اختياري — لا تُنشر أي مستندات أو أرقام هوية).',
                    'Optional: Consent to list my name, specialization, and experience in the public Certified Trainers Directory once approved (no documents or private IDs are ever published).'
                  )}
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting || Boolean(uploadingField)}
              className="w-full py-3.5 px-6 text-sm font-bold text-white rounded-xl transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2"
              style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {submitting
                  ? t('جارٍ إرسال استمارة المدرب...', 'Submitting Application...')
                  : t('إرسال طلب التسجيل في فريق المدربين المعتمدين', 'Submit Certified Trainer Application')}
              </span>
              <ArrowIcon className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
