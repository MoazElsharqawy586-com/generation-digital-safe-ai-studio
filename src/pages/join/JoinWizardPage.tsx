import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  HeartHandshake,
  IdCard,
  Info,
  Layers,
  Lock,
  MapPin,
  Phone,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  EGYPTIAN_GOVERNORATES,
  EGYPTIAN_GOVERNORATES_EN,
  NATIONAL_ID_FORMAT_OK_AR,
  NATIONAL_ID_FORMAT_OK_EN,
  NATIONAL_ID_GOV_DISCLAIMER_AR,
  NATIONAL_ID_GOV_DISCLAIMER_EN,
  getNationalIdErrorEn,
  isValidEgyptianPhone,
  maskEgyptianNationalId,
  normalizeArabicDigits,
  parseEgyptianNationalId,
  sanitizeDraftForStorage
} from '../../lib/egyptianNationalId';
import { apiFetch } from '../../lib/authFetch';
import { trackEvent } from '../../lib/analytics';
import { pushPublicJoinToCloudInbox } from '../../lib/cloudPublicSync';
import { evaluatePasswordPolicy } from '../../lib/passwordPolicy';
import { StrongPasswordField } from '../../components/StrongPasswordField';
import { IdentityUploadField, type UploadedPrivateDoc } from '../../components/IdentityUploadField';

const DRAFT_STORAGE_KEY = 'sdg_join_draft_v2';
const TOTAL_STEPS = 7;

const PRIMARY_COMMITTEE_SLUGS = new Set([
  'media',
  'public-relations',
  'marketing',
  'training-education',
  'technology',
  'human-resources',
  'research-development'
]);

interface CheckIdResponse {
  valid: boolean;
  errorAr?: string;
  formatMessageAr?: string;
  disclaimerAr?: string;
  verificationStatus?: string;
  governmentVerified?: boolean;
  national_id_masked?: string;
  accountStatus?: 'new' | 'active_member' | 'pending_application' | 'needs_info' | 'rejected' | 'incomplete_account' | null;
  messageAr?: string;
  canProceed?: boolean;
  canComplete?: boolean;
  applicationNumberMasked?: string;
  conflicts?: { field: string; messageAr: string }[];
}

interface WizardFormState {
  full_name: string;
  national_id_number: string;
  marital_status: string;
  password: string;
  confirm_password: string;
  photo_public_consent: boolean;
  phone: string;
  whatsapp: string;
  same_as_phone: boolean;
  email: string;
  governorate: string;
  area: string;
  detailed_address: string;
  education_status: string;
  qualification: string;
  university_school: string;
  major: string;
  academic_year: string;
  graduation_year: string;
  current_job: string;
  employer: string;
  preferred_committee_id: string;
  interests: string;
  experiences: string;
  skills: string;
  volunteer_activities: string;
  community_participations: string;
  training_courses: string;
  portfolio_url: string;
  cv_url: string;
  join_motivation: string;
  expected_contribution: string;
  weekly_hours: string;
  can_commit: string;
  additional_notes: string;
  privacy_consent: boolean;
  data_accuracy_declaration: boolean;
}

const INITIAL_FORM: WizardFormState = {
  full_name: '',
  national_id_number: '',
  marital_status: '',
  password: '',
  confirm_password: '',
  photo_public_consent: false,
  phone: '',
  whatsapp: '',
  same_as_phone: true,
  email: '',
  governorate: '',
  area: '',
  detailed_address: '',
  education_status: 'طالب جامعي',
  qualification: 'طالب جامعي',
  university_school: '',
  major: '',
  academic_year: '',
  graduation_year: '',
  current_job: '',
  employer: '',
  preferred_committee_id: '',
  interests: '',
  experiences: '',
  skills: '',
  volunteer_activities: '',
  community_participations: '',
  training_courses: '',
  portfolio_url: '',
  cv_url: '',
  join_motivation: '',
  expected_contribution: '',
  weekly_hours: '5 - 10 ساعات أسبوعيًا',
  can_commit: 'نعم، ألتزم بالكامل',
  additional_notes: '',
  privacy_consent: false,
  data_accuracy_declaration: false
};

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sdg-${crypto.randomUUID()}`;
  }
  return `sdg-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export const JoinWizardPage: React.FC = () => {
  const { committees, joinQuestions, lang, setLang, t, navigate } = useApp();
  const isAr = lang === 'ar';

  const [tab, setTab] = useState<'apply' | 'track'>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('tab') === 'track') return 'track';
    }
    return 'apply';
  });

  const [step, setStep] = useState<number>(1);
  const [form, setForm] = useState<WizardFormState>(INITIAL_FORM);
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [personalPhotoDoc, setPersonalPhotoDoc] = useState<UploadedPrivateDoc | null>(null);
  const [idFrontDoc, setIdFrontDoc] = useState<UploadedPrivateDoc | null>(null);
  const [idBackDoc, setIdBackDoc] = useState<UploadedPrivateDoc | null>(null);
  const [stepError, setStepError] = useState('');
  const [draftNotice, setDraftNotice] = useState('');
  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const topRef = useRef<HTMLDivElement | null>(null);

  const [idCheckLoading, setIdCheckLoading] = useState(false);
  const [idCheckResult, setIdCheckResult] = useState<CheckIdResponse | null>(null);

  const [result, setResult] = useState<{
    application_number: string;
    national_id_masked?: string;
    status: string;
    message: string;
  } | null>(null);

  // Status Tracker state
  const [trackCode, setTrackCode] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackData, setTrackData] = useState<{ application: any; memberCard: any } | null>(null);
  const [completeSaving, setCompleteSaving] = useState(false);
  const [completeMsg, setCompleteMsg] = useState('');
  const [completeForm, setCompleteForm] = useState({
    detailed_address: '',
    education_status: '',
    university_school: '',
    major: '',
    current_job: '',
    employer: '',
    experiences: '',
    skills: '',
    volunteer_activities: '',
    community_participations: '',
    training_courses: '',
    portfolio_url: '',
    join_motivation: '',
    expected_contribution: '',
    weekly_hours: '',
    additional_notes: ''
  });

  // Load sanitized draft on mount (never contains National ID or password)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.form) {
          const safe = sanitizeDraftForStorage(parsed.form);
          setForm((prev) => ({
            ...prev,
            ...safe,
            national_id_number: '',
            password: '',
            confirm_password: '',
            privacy_consent: false,
            data_accuracy_declaration: false
          }));
          if (parsed.customAnswers && typeof parsed.customAnswers === 'object') {
            setCustomAnswers(parsed.customAnswers);
          }
          if (typeof parsed.step === 'number' && parsed.step >= 1 && parsed.step <= TOTAL_STEPS) {
            setStep(Math.min(parsed.step, TOTAL_STEPS));
          }
          setHasSavedDraft(true);
        }
      }
    } catch {
      // ignore corrupted draft
    }
  }, []);

  // Sync URL ?tab=track & ?committee=
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'track') setTab('track');
    const cParam = params.get('committee');
    if (cParam && committees.length > 0) {
      const match = committees.find((c) => c.slug === cParam || String(c.id) === cParam);
      if (match) {
        setForm((prev) => ({ ...prev, preferred_committee_id: String(match.id) }));
      }
    }
  }, [committees]);

  // Instant National ID parsing (client-side)
  const parsedNid = useMemo(() => parseEgyptianNationalId(form.national_id_number), [form.national_id_number]);
  const nidErrorText = isAr ? parsedNid.errorAr : getNationalIdErrorEn(parsedNid.clean, parsedNid);

  // Backend duplicate check when 14-digit National ID is valid
  useEffect(() => {
    if (!parsedNid.isValid) {
      setIdCheckResult(null);
      setIdCheckLoading(false);
      return;
    }
    let cancelled = false;
    setIdCheckLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/public/applications/check-id', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            national_id_number: parsedNid.clean,
            email: form.email || undefined,
            phone: form.phone || undefined,
            whatsapp: form.same_as_phone ? form.phone || undefined : form.whatsapp || undefined
          })
        });
        const data = await res.json();
        if (!cancelled) {
          setIdCheckResult(data);
        }
      } catch {
        if (!cancelled) setIdCheckResult(null);
      } finally {
        if (!cancelled) setIdCheckLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [parsedNid.clean, parsedNid.isValid]);

  const selectedCommittee = useMemo(
    () => committees.find((c) => String(c.id) === String(form.preferred_committee_id)),
    [committees, form.preferred_committee_id]
  );

  const isPhotographyCommittee = Boolean(
    selectedCommittee && (selectedCommittee.slug === 'photography' || selectedCommittee.requires_governorate === 'الجيزة')
  );

  const isGizaSelected = useMemo(() => {
    const g = form.governorate.toLowerCase();
    return g.includes('الجيزة') || g.includes('الجيزه') || g.includes('جيزة') || g.includes('جيزه') || g.includes('giza');
  }, [form.governorate]);

  const primaryCommittees = useMemo(
    () => committees.filter((c) => PRIMARY_COMMITTEE_SLUGS.has(c.slug)),
    [committees]
  );
  const otherCommittees = useMemo(
    () => committees.filter((c) => !PRIMARY_COMMITTEE_SLUGS.has(c.slug)),
    [committees]
  );

  const activeQuestions = useMemo(() => joinQuestions.filter((q) => q.is_active === 1), [joinQuestions]);

  const stepsMeta = useMemo(
    () => [
      { id: 1, title: t('البيانات الشخصية', 'Personal Data'), icon: User },
      { id: 2, title: t('بيانات التواصل', 'Contact Info'), icon: Phone },
      { id: 3, title: t('التعليم والعمل', 'Education & Work'), icon: GraduationCap },
      { id: 4, title: t('اختيار اللجنة', 'Committee'), icon: Layers },
      { id: 5, title: t('الخبرات والمهارات', 'Experience & Skills'), icon: Briefcase },
      { id: 6, title: t('دوافع الانضمام', 'Motivation'), icon: HeartHandshake },
      { id: 7, title: t('المراجعة والإقرار', 'Review & Submit'), icon: ClipboardCheck }
    ],
    [lang]
  );

  const completionPercent = Math.round((step / TOTAL_STEPS) * 100);

  const scrollToTop = () => {
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Save draft WITHOUT National ID, password, or ID images
  const saveDraft = (silent = false) => {
    if (typeof window === 'undefined') return;
    try {
      const safeForm = sanitizeDraftForStorage(form as unknown as Record<string, unknown>);
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          savedAt: new Date().toISOString(),
          step,
          form: safeForm,
          customAnswers
        })
      );
      setHasSavedDraft(true);
      if (!silent) {
        setDraftNotice(
          t(
            'تم حفظ تقدمك بأمان (بدون حفظ الرقم القومي أو كلمة المرور على جهازك). يمكنك استكمال الطلب لاحقًا.',
            'Progress saved safely (National ID and password are NOT stored on your device).'
          )
        );
        setTimeout(() => setDraftNotice(''), 4500);
      }
    } catch {
      // ignore storage quota issues
    }
  };

  const clearDraft = () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
    setHasSavedDraft(false);
    setForm(INITIAL_FORM);
    setCustomAnswers({});
    setPersonalPhotoDoc(null);
    setIdFrontDoc(null);
    setIdBackDoc(null);
    setStep(1);
    setStepError('');
    setIdCheckResult(null);
    setIdempotencyKey(generateIdempotencyKey());
    setDraftNotice(t('تم مسح المسودة وإعادة تعيين النموذج.', 'Draft cleared and form reset.'));
    setTimeout(() => setDraftNotice(''), 3000);
  };

  const validateStep = (targetStep: number): string => {
    if (targetStep === 1) {
      if (!form.full_name.trim() || form.full_name.trim().split(/\s+/).filter(Boolean).length < 2) {
        return t('يرجى إدخال الاسم بالكامل كما هو في البطاقة الشخصية.', 'Please enter your full name as shown on your ID.');
      }
      if (!parsedNid.isValid) {
        return nidErrorText || t('يرجى إدخال رقم قومي مصري صحيح مكون من 14 رقمًا.', 'Please enter a valid 14-digit Egyptian National ID.');
      }
      if (idCheckResult && idCheckResult.canProceed === false) {
        return idCheckResult.messageAr || t('لا يمكن متابعة الطلب بهذا الرقم القومي حاليًا.', 'Cannot proceed with this National ID.');
      }
      if (!personalPhotoDoc) {
        return t('يرجى رفع صورة شخصية واضحة لوجهك (مطلوبة لإتمام الطلب والكارنيه).', 'Please upload a clear personal photo (required).');
      }
      if (!idFrontDoc) {
        return t('يرجى رفع صورة الوجه الأمامي لبطاقة الرقم القومي.', 'Please upload the front image of your National ID card.');
      }
      if (!idBackDoc) {
        return t('يرجى رفع صورة الوجه الخلفي لبطاقة الرقم القومي.', 'Please upload the back image of your National ID card.');
      }
    }
    if (targetStep === 2) {
      const phoneClean = normalizeArabicDigits(form.phone).replace(/[\s\-()]/g, '');
      if (!phoneClean || !isValidEgyptianPhone(phoneClean)) {
        return t('يرجى إدخال رقم هاتف مصري صحيح (مثال: 01012345678).', 'Please enter a valid Egyptian phone number.');
      }
      const waClean = form.same_as_phone ? phoneClean : normalizeArabicDigits(form.whatsapp).replace(/[\s\-()]/g, '');
      if (!waClean || !isValidEgyptianPhone(waClean)) {
        return t('يرجى إدخال رقم واتساب مصري صحيح.', 'Please enter a valid Egyptian WhatsApp number.');
      }
      if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
        return t('يرجى إدخال بريد إلكتروني صحيح.', 'Please enter a valid email address.');
      }
      if (!form.governorate.trim()) {
        return t('يرجى اختيار المحافظة الحالية.', 'Please select your current governorate.');
      }
      if (!form.area.trim()) {
        return t('يرجى إدخال المدينة أو المنطقة.', 'Please enter your city or area.');
      }
      const pwEval = evaluatePasswordPolicy(form.password, {
        nationalId: parsedNid.clean,
        phone: phoneClean,
        email: form.email.trim().toLowerCase()
      });
      if (!form.password) {
        return t('إنشاء كلمة مرور قوية إلزامي لإكمال التسجيل.', 'Creating a strong password is required.');
      }
      if (!pwEval.valid) {
        return isAr ? pwEval.errorsAr[0] : pwEval.errorsEn[0];
      }
      if (form.password !== form.confirm_password) {
        return t('كلمتا المرور غير متطابقتين.', 'Passwords do not match.');
      }
    }
    if (targetStep === 3) {
      if (!form.education_status.trim()) {
        return t('يرجى اختيار الحالة التعليمية.', 'Please select your education status.');
      }
    }
    if (targetStep === 4) {
      if (!form.preferred_committee_id) {
        return t('يرجى اختيار اللجنة التي ترغب في الانضمام إليها.', 'Please select a preferred committee.');
      }
      if (isPhotographyCommittee && !isGizaSelected) {
        return t(
          'شرط الانضمام إلى لجنة التصوير أن يكون المتقدم من محافظة الجيزة فقط. يمكنك تغيير المحافظة أو اختيار لجنة أخرى.',
          'Photography Committee requires Giza Governorate residence only.'
        );
      }
      for (const rq of activeQuestions.filter((q) => q.is_required === 1)) {
        if (!String(customAnswers[String(rq.id)] || '').trim()) {
          return `${t('يرجى الإجابة على السؤال المطلوب:', 'Please answer the required question:')} ${t(rq.question_ar, rq.question_en || rq.question_ar)}`;
        }
      }
    }
    if (targetStep === 5) {
      if (form.portfolio_url.trim() && !/^https?:\/\/\S+$/i.test(form.portfolio_url.trim())) {
        return t('رابط معرض الأعمال أو الحساب الشخصي يجب أن يبدأ بـ https:// أو http://.', 'Portfolio URL must start with https:// or http://.');
      }
    }
    if (targetStep === 6) {
      if (!form.join_motivation.trim() || form.join_motivation.trim().length < 10) {
        return t('يرجى كتابة دافع انضمامك للمبادرة (10 أحرف على الأقل).', 'Please share why you want to join (at least 10 characters).');
      }
    }
    if (targetStep === 7) {
      if (!form.privacy_consent) {
        return t('يجب الموافقة على سياسة الخصوصية قبل إرسال الطلب.', 'You must accept the Privacy Policy before submitting.');
      }
      if (!form.data_accuracy_declaration) {
        return t('يجب الإقرار بصحة جميع البيانات المُدخلة قبل إرسال الطلب.', 'You must declare that all entered data is accurate.');
      }
    }
    return '';
  };

  const handleNext = () => {
    const err = validateStep(step);
    if (err) {
      setStepError(err);
      return;
    }
    setStepError('');
    saveDraft(true);
    setStep((s) => Math.min(TOTAL_STEPS, s + 1));
    scrollToTop();
  };

  const handlePrev = () => {
    setStepError('');
    setStep((s) => Math.max(1, s - 1));
    scrollToTop();
  };

  const handleJumpToStep = (target: number) => {
    if (target === step) return;
    if (target < step) {
      setStepError('');
      setStep(target);
      scrollToTop();
      return;
    }
    // Validate sequential steps up to target - 1
    for (let s = step; s < target; s++) {
      const err = validateStep(s);
      if (err) {
        setStep(s);
        setStepError(err);
        scrollToTop();
        return;
      }
    }
    setStepError('');
    setStep(target);
    scrollToTop();
  };

  const handleCvUpload = async (file: File) => {
    setUploadingCv(true);
    setStepError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/public/upload-application-file', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('فشل رفع الملف', 'Upload failed'));
      setForm((prev) => ({ ...prev, cv_url: data.url }));
    } catch (err: any) {
      setStepError(err?.message || t('تعذر رفع السيرة الذاتية', 'Could not upload CV'));
    } finally {
      setUploadingCv(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    for (let s = 1; s <= TOTAL_STEPS; s++) {
      const err = validateStep(s);
      if (err) {
        setStep(s);
        setStepError(err);
        scrollToTop();
        return;
      }
    }
    setSubmitting(true);
    setStepError('');

    try {
      const phoneFinal = normalizeArabicDigits(form.phone).replace(/[\s\-()]/g, '');
      const waFinal = form.same_as_phone ? phoneFinal : normalizeArabicDigits(form.whatsapp).replace(/[\s\-()]/g, '');

      const payload = {
        full_name: form.full_name.trim(),
        national_id_number: parsedNid.clean,
        marital_status: form.marital_status,
        password: form.password,
        confirm_password: form.confirm_password,
        photo_public_consent: form.photo_public_consent,
        personal_photo_doc_id: personalPhotoDoc?.docId || '',
        personal_photo_upload_token: personalPhotoDoc?.uploadToken || '',
        id_front_doc_id: idFrontDoc?.docId || '',
        id_front_upload_token: idFrontDoc?.uploadToken || '',
        id_back_doc_id: idBackDoc?.docId || '',
        id_back_upload_token: idBackDoc?.uploadToken || '',
        phone: phoneFinal,
        whatsapp: waFinal,
        email: form.email.trim().toLowerCase(),
        governorate: form.governorate,
        area: form.area.trim(),
        detailed_address: form.detailed_address.trim(),
        education_status: form.education_status,
        qualification: form.qualification || form.education_status,
        university_school: form.university_school.trim(),
        major: form.major.trim(),
        academic_year: form.academic_year.trim(),
        graduation_year: form.graduation_year.trim(),
        current_job: form.current_job.trim(),
        employer: form.employer.trim(),
        preferred_committee_id: form.preferred_committee_id ? Number(form.preferred_committee_id) : null,
        interests: form.interests.trim(),
        experiences: form.experiences.trim(),
        skills: form.skills.trim(),
        volunteer_activities: form.volunteer_activities.trim(),
        community_participations: form.community_participations.trim(),
        training_courses: form.training_courses.trim(),
        portfolio_url: form.portfolio_url.trim(),
        cv_url: form.cv_url,
        join_motivation: form.join_motivation.trim(),
        reason: form.join_motivation.trim(),
        expected_contribution: form.expected_contribution.trim(),
        weekly_hours: form.weekly_hours,
        availability: form.weekly_hours,
        can_commit: form.can_commit,
        additional_notes: form.additional_notes.trim(),
        inquiries: form.additional_notes.trim(),
        privacy_consent: form.privacy_consent,
        data_accuracy_declaration: form.data_accuracy_declaration,
        submission_idempotency_key: idempotencyKey,
        custom_answers: Object.entries(customAnswers)
          .filter(([, v]) => String(v).trim() !== '')
          .map(([k, v]) => ({ question_id: Number(k), answer: String(v).trim() }))
      };

      const res = await apiFetch('/api/public/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.conflicts?.length) {
          setStep(1);
        }
        throw new Error(data.error || t('تعذر إرسال الطلب، يرجى المحاولة مرة أخرى.', 'Could not submit application.'));
      }

      // Mirror sanitized copy ONLY (zero passwords, zero ID images/doc IDs, masked National ID only)
      void pushPublicJoinToCloudInbox({
        ...payload,
        password: '',
        confirm_password: '',
        personal_photo_doc_id: '',
        personal_photo_upload_token: '',
        id_front_doc_id: '',
        id_front_upload_token: '',
        id_back_doc_id: '',
        id_back_upload_token: '',
        national_id_number: '',
        application_number: data.application_number,
        committee_name: selectedCommittee?.name_ar || '',
        status: data.status || 'under_review'
      });

      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
      setHasSavedDraft(false);
      setResult({
        application_number: data.application_number,
        national_id_masked: data.national_id_masked || maskEgyptianNationalId(parsedNid.clean),
        status: data.status || 'under_review',
        message: data.message
      });
      trackEvent('membership_application_submitted', {
        committee_id: payload.preferred_committee_id,
        governorate: payload.governorate
      });
      scrollToTop();
    } catch (err: any) {
      setStepError(err?.message || t('حدث خطأ أثناء إرسال الطلب.', 'An error occurred while submitting.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackLoading(true);
    setTrackError('');
    setTrackData(null);
    setCompleteMsg('');
    try {
      const res = await fetch(
        `/api/public/applications/status?code=${encodeURIComponent(trackCode.trim())}&phone=${encodeURIComponent(trackPhone.trim())}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('لم يتم العثور على طلب مطابق', 'No matching application found'));
      setTrackData(data);
      const a = data.application || {};
      setCompleteForm({
        detailed_address: a.detailed_address || '',
        education_status: a.education_status || '',
        university_school: a.university_school || '',
        major: a.major || '',
        current_job: a.current_job || '',
        employer: a.employer || '',
        experiences: a.experiences || '',
        skills: a.skills || '',
        volunteer_activities: a.volunteer_activities || '',
        community_participations: a.community_participations || '',
        training_courses: a.training_courses || '',
        portfolio_url: a.portfolio_url || '',
        join_motivation: a.join_motivation || '',
        expected_contribution: a.expected_contribution || '',
        weekly_hours: a.weekly_hours || '',
        additional_notes: a.additional_notes || ''
      });
    } catch (err: any) {
      setTrackError(err?.message || t('تعذر الاستعلام عن الطلب', 'Could not check status'));
    } finally {
      setTrackLoading(false);
    }
  };

  const handleCompleteSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackData?.application) return;
    setCompleteSaving(true);
    setTrackError('');
    setCompleteMsg('');
    try {
      const res = await fetch('/api/public/applications/complete', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          application_number: trackData.application.application_number,
          phone: trackPhone.trim(),
          ...completeForm
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('تعذر إرسال البيانات المستكملة', 'Could not update application'));
      setCompleteMsg(data.message || t('تم إرسال البيانات بنجاح', 'Updated successfully'));
      setTrackData((prev) =>
        prev ? { ...prev, application: { ...prev.application, status: 'under_review', ...completeForm } } : prev
      );
    } catch (err: any) {
      setTrackError(err?.message || t('حدث خطأ', 'Error occurred'));
    } finally {
      setCompleteSaving(false);
    }
  };

  const inputCls =
    'w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#13A89E]/40 focus:border-[#13A89E] transition';
  const labelCls = 'block text-xs font-bold text-[#0B2545] mb-1.5';

  const statusBadgeMeta = (st: string) => {
    if (st === 'accepted') return { label: t('مقبول', 'Accepted'), cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    if (st === 'rejected') return { label: t('مرفوض', 'Rejected'), cls: 'bg-rose-100 text-rose-800 border-rose-200' };
    if (st === 'needs_info') return { label: t('مطلوب استكمال البيانات', 'Action Needed'), cls: 'bg-sky-100 text-sky-900 border-sky-200' };
    return { label: t('قيد المراجعة', 'Under Review'), cls: 'bg-teal-50 text-[#0E877F] border-[#13A89E]/30' };
  };

  const renderCommitteeCard = (c: typeof committees[number]) => {
    const selected = String(form.preferred_committee_id) === String(c.id);
    const isPhoto = c.slug === 'photography' || c.requires_governorate === 'الجيزة';
    return (
      <button
        key={c.id}
        type="button"
        onClick={() => setForm((prev) => ({ ...prev, preferred_committee_id: String(c.id) }))}
        className={`text-start p-4 rounded-xl border-2 transition-all flex flex-col gap-1.5 ${
          selected
            ? 'border-[#13A89E] bg-[#13A89E]/5 shadow-sm ring-1 ring-[#13A89E]/30'
            : 'border-slate-200 bg-white hover:border-[#0B2545]/40'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <span className={`font-bold text-sm ${selected ? 'text-[#0B2545]' : 'text-slate-900'}`}>
            {t(c.name_ar, c.name_en || c.name_ar)}
          </span>
          <span
            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
              selected ? 'bg-[#13A89E] border-[#13A89E] text-white' : 'border-slate-300'
            }`}
          >
            {selected && <Check className="w-3 h-3" />}
          </span>
        </div>
        {c.description_ar && (
          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
            {t(c.description_ar, c.description_en || c.description_ar)}
          </p>
        )}
        {isPhoto && (
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#0B2545] bg-[#F3F4F6] border border-slate-300 rounded-md px-2 py-0.5 w-fit">
            <MapPin className="w-3 h-3 text-[#13A89E]" />
            {t('محافظة الجيزة فقط', 'Giza Governorate only')}
          </span>
        )}
      </button>
    );
  };

  return (
    <div ref={topRef} className="min-h-screen bg-[#F3F4F6] pb-16">
      {/* Official Hero Header */}
      <section className="bg-[#0B2545] text-white pt-10 pb-14 border-b-4 border-[#13A89E]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-200 border border-[#13A89E]/40 bg-[#13A89E]/10 px-3 py-1 rounded-full">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t('مبادرة جيل رقمي آمن — نظام العضويات والانضمام الرسمي', 'Safe Digital Generation — Official Membership System')}</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold font-display tracking-tight">
                {t('انضم إلى فريق المبادرة', 'Join the Initiative Team')}
              </h1>
              <p className="text-sm sm:text-base text-slate-200 max-w-2xl leading-relaxed">
                {t(
                  'نموذج انضمام مؤسسي مكوّن من 7 مراحل واضحة، مزوّد بتحقق فوري من صيغة الرقم القومي المصري وحفظ آمن لمسودة التقديم.',
                  'A structured 7-step membership form with instant Egyptian National ID format validation and privacy-safe draft saving.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLang(isAr ? 'en' : 'ar')}
              className="px-4 py-2 text-xs font-bold rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 transition shrink-0"
            >
              {isAr ? 'English' : 'العربية'}
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTab('apply')}
              className={`px-5 py-2.5 rounded-xl text-sm font-bold transition inline-flex items-center gap-2 ${
                tab === 'apply'
                  ? 'bg-[#13A89E] text-white shadow-sm'
                  : 'bg-white/10 text-slate-100 hover:bg-white/20'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              {t('تقديم طلب انضمام', 'Submit Application')}
            </button>
            <button
              type="button"
              onClick={() => setTab('track')}
              className={`px-5 py-2.5 rounded-xl text-sm font-bold transition inline-flex items-center gap-2 ${
                tab === 'track'
                  ? 'bg-[#13A89E] text-white shadow-sm'
                  : 'bg-white/10 text-slate-100 hover:bg-white/20'
              }`}
            >
              <Search className="w-4 h-4" />
              {t('متابعة حالة طلب', 'Track Application')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/trainers/join')}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-white/25 text-teal-100 hover:bg-white/10 transition inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t('هل أنت مدرب معتمد؟ قدّم عبر بوابة المدربين', 'Certified Trainer? Apply via Trainers Portal')}
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 -mt-6">
        {tab === 'apply' ? (
          result ? (
            /* ==================== SUCCESS SCREEN ==================== */
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-10 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h2 className="text-2xl font-extrabold text-[#0B2545] font-display">
                {t('تم استلام طلب الانضمام بنجاح', 'Application Received Successfully')}
              </h2>
              <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">{result.message}</p>

              <div className="max-w-md mx-auto bg-[#F3F4F6] border border-slate-200 rounded-2xl p-5 space-y-3">
                <p className="text-xs font-bold text-slate-500">{t('رقم طلبك المرجعي', 'Your Reference Number')}</p>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-2xl font-black font-mono-num text-[#0B2545] tracking-wide">
                    {result.application_number}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(result.application_number);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="p-2 rounded-lg bg-white border border-slate-200 text-[#0B2545] hover:bg-slate-50"
                    title={t('نسخ رقم الطلب', 'Copy application number')}
                  >
                    {copiedCode ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-teal-50 text-[#0E877F] border border-[#13A89E]/30">
                    {t('الحالة: قيد المراجعة', 'Status: Under Review')}
                  </span>
                  {result.national_id_masked && (
                    <span className="px-3 py-1 rounded-full text-xs font-mono-num bg-white text-slate-700 border border-slate-200">
                      {result.national_id_masked}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-200">
                  {t(NATIONAL_ID_GOV_DISCLAIMER_AR, NATIONAL_ID_GOV_DISCLAIMER_EN)}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setTrackCode(result.application_number);
                    setTrackPhone(normalizeArabicDigits(form.phone).replace(/[\s\-()]/g, ''));
                    setResult(null);
                    setTab('track');
                  }}
                  className="px-6 py-2.5 rounded-xl bg-[#0B2545] hover:bg-[#13315C] text-white text-sm font-bold inline-flex items-center gap-2"
                >
                  <Search className="w-4 h-4" />
                  {t('متابعة حالة الطلب الآن', 'Track This Application')}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="px-6 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0B2545] text-sm font-bold"
                >
                  {t('العودة للصفحة الرئيسية', 'Back to Home')}
                </button>
              </div>
            </div>
          ) : (
            /* ==================== 7-STEP WIZARD ==================== */
            <div className="space-y-4">
              {/* Progress Indicator */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#13A89E]">
                      {isAr
                        ? `المرحلة ${step} من ${TOTAL_STEPS}`
                        : `Step ${step} of ${TOTAL_STEPS}`}
                    </p>
                    <h2 className="text-base sm:text-lg font-extrabold text-[#0B2545] font-display">
                      {stepsMeta[step - 1].title}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-[#0B2545] text-white text-xs font-bold font-mono-num">
                      {completionPercent}%
                    </span>
                    <button
                      type="button"
                      onClick={() => saveDraft(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-[#0B2545] hover:bg-[#F3F4F6] inline-flex items-center gap-1"
                    >
                      <Save className="w-3.5 h-3.5 text-[#13A89E]" />
                      {t('حفظ التقدم', 'Save Draft')}
                    </button>
                    {hasSavedDraft && (
                      <button
                        type="button"
                        onClick={clearDraft}
                        className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-xs font-bold text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1"
                        title={t('مسح المسودة المحفوظة', 'Clear saved draft')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{t('مسح المسودة', 'Clear')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2.5 rounded-full bg-[#F3F4F6] overflow-hidden border border-slate-200">
                  <div
                    className="h-full bg-gradient-to-l from-[#13A89E] to-[#0B2545] transition-all duration-300"
                    style={{ width: `${completionPercent}%` }}
                  />
                </div>

                {/* Step Chips */}
                <div className="grid grid-cols-7 gap-1.5">
                  {stepsMeta.map((sm) => {
                    const Icon = sm.icon;
                    const active = step === sm.id;
                    const done = step > sm.id;
                    return (
                      <button
                        key={sm.id}
                        type="button"
                        onClick={() => handleJumpToStep(sm.id)}
                        className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl border text-center transition ${
                          active
                            ? 'bg-[#0B2545] border-[#0B2545] text-white'
                            : done
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-center">
                          {done ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                        </div>
                        <span className="hidden md:block text-[10px] font-bold leading-tight truncate w-full">
                          {sm.title}
                        </span>
                        <span className="md:hidden text-[10px] font-bold font-mono-num">{sm.id}</span>
                      </button>
                    );
                  })}
                </div>

                {hasSavedDraft && !draftNotice && step > 1 && (
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <BookmarkCheck className="w-3.5 h-3.5 text-[#13A89E]" />
                    {t(
                      'تم استرجاع مسودتك المحفوظة. لدواعي الأمان، لا يتم حفظ الرقم القومي أو كلمة المرور على الجهاز — يرجى إعادة إدخال الرقم القومي في المرحلة الأولى عند الإرسال.',
                      'Saved draft restored. For your privacy, National ID and password are never saved on your device.'
                    )}
                  </p>
                )}

                {draftNotice && (
                  <div className="p-3 rounded-xl bg-teal-50 border border-[#13A89E]/40 text-[#0B2545] text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#13A89E] shrink-0" />
                    <span>{draftNotice}</span>
                  </div>
                )}
              </div>

              {/* Wizard Form Card */}
              <form
                onSubmit={handleSubmit}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-8 space-y-6"
                noValidate
              >
                {stepError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <span>{stepError}</span>
                  </div>
                )}

                {/* ============ STEP 1: PERSONAL DATA ============ */}
                {step === 1 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-lg font-extrabold text-[#0B2545] flex items-center gap-2">
                        <User className="w-5 h-5 text-[#13A89E]" />
                        {t('المرحلة الأولى: البيانات الشخصية', 'Step 1: Personal Data')}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {t(
                          'أدخل اسمك والرقم القومي المصري لاستخراج تاريخ الميلاد والسن والنوع ومحافظة الميلاد تلقائيًا.',
                          'Enter your full name and 14-digit Egyptian National ID to auto-extract your birth details.'
                        )}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="md:col-span-2">
                        <label className={labelCls}>
                          {t('الاسم بالكامل كما هو بالبطاقة', 'Full Name (as on National ID)')}{' '}
                          <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={form.full_name}
                          onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
                          placeholder={t('مثال: أحمد محمد علي محمود', 'e.g. Ahmed Mohamed Ali')}
                          className={inputCls}
                          autoComplete="name"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className={labelCls}>
                          {t('الرقم القومي المصري (14 رقمًا)', 'Egyptian National ID (14 digits)')}{' '}
                          <span className="text-rose-600">*</span>
                        </label>
                        <div className="relative">
                          <IdCard className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
                          <input
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            maxLength={14}
                            value={form.national_id_number}
                            onChange={(e) => {
                              const cleaned = normalizeArabicDigits(e.target.value).replace(/\D/g, '').slice(0, 14);
                              setForm((p) => ({ ...p, national_id_number: cleaned }));
                            }}
                            placeholder="29901012101234"
                            className={`${inputCls} ps-10 font-mono-num tracking-widest ${
                              form.national_id_number.length === 14
                                ? parsedNid.isValid
                                  ? 'border-emerald-500 ring-2 ring-emerald-200 bg-emerald-50/20'
                                  : 'border-rose-400 ring-2 ring-rose-100 bg-rose-50/20'
                                : ''
                            }`}
                          />
                          <span className="absolute top-1/2 -translate-y-1/2 end-3.5 text-[11px] font-mono-num text-slate-400">
                            {form.national_id_number.length}/14
                          </span>
                        </div>
                        {form.national_id_number.length > 0 && !parsedNid.isValid && (
                          <p className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{nidErrorText}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* INSTANT GREEN VALIDATION + EXTRACTED DATA TABLE */}
                    {parsedNid.isValid && (
                      <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/70 p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-sm">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                            <span>{t(NATIONAL_ID_FORMAT_OK_AR, NATIONAL_ID_FORMAT_OK_EN)}</span>
                          </div>
                          {idCheckLoading && (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              {t('جارٍ التحقق من عدم التكرار...', 'Checking duplicates...')}
                            </span>
                          )}
                        </div>

                        {/* Responsive 4-column read-only extracted data table */}
                        <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white">
                          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-emerald-100 text-center">
                            <div className="p-3">
                              <div className="text-[11px] font-bold text-slate-500 flex items-center justify-center gap-1 mb-1">
                                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                                {t('تاريخ الميلاد', 'Birth Date')}
                              </div>
                              <p className="text-xs sm:text-sm font-extrabold text-[#0B2545] font-mono-num">
                                {parsedNid.birthDateISO}
                              </p>
                              <p className="text-[10px] text-slate-500">{parsedNid.birthDateAr}</p>
                            </div>
                            <div className="p-3">
                              <div className="text-[11px] font-bold text-slate-500 mb-1">
                                {t('السن (تلقائي)', 'Age (auto)')}
                              </div>
                              <p className="text-sm font-extrabold text-[#0B2545] font-mono-num">
                                {parsedNid.age} {t('سنة', 'yrs')}
                              </p>
                            </div>
                            <div className="p-3">
                              <div className="text-[11px] font-bold text-slate-500 mb-1">
                                {t('النوع (تلقائي)', 'Gender (auto)')}
                              </div>
                              <p className="text-sm font-extrabold text-[#0B2545]">
                                {parsedNid.gender === 'ذكر' ? t('ذكر', 'Male') : t('أنثى', 'Female')}
                              </p>
                            </div>
                            <div className="p-3">
                              <div className="text-[11px] font-bold text-slate-500 flex items-center justify-center gap-1 mb-1">
                                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                                {t('محافظة الميلاد', 'Birth Governorate')}
                              </div>
                              <p className="text-sm font-extrabold text-[#0B2545]">
                                {isAr
                                  ? parsedNid.governorate
                                  : EGYPTIAN_GOVERNORATES_EN[parsedNid.governorateCode] || parsedNid.governorate}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Mandatory Official-vs-Format Separation Notice */}
                        <div className="flex items-start gap-2 text-xs text-slate-700 bg-white/80 border border-emerald-200 rounded-xl px-3 py-2.5">
                          <Info className="w-4 h-4 text-[#0B2545] shrink-0 mt-0.5" />
                          <span className="font-semibold">
                            {t(NATIONAL_ID_GOV_DISCLAIMER_AR, NATIONAL_ID_GOV_DISCLAIMER_EN)}
                          </span>
                        </div>

                        {/* Live 5-state duplicate status notice */}
                        {idCheckResult && idCheckResult.accountStatus && idCheckResult.accountStatus !== 'new' && (
                          <div
                            className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
                              idCheckResult.canProceed === false
                                ? 'bg-rose-50 border-rose-300 text-rose-900'
                                : 'bg-sky-50 border-sky-300 text-sky-950'
                            }`}
                          >
                            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                            <div className="space-y-1.5">
                              <p className="font-bold">{idCheckResult.messageAr}</p>
                              {idCheckResult.canComplete && (
                                <button
                                  type="button"
                                  onClick={() => setTab('track')}
                                  className="px-3 py-1.5 rounded-lg bg-[#0B2545] text-white font-bold text-xs inline-flex items-center gap-1"
                                >
                                  <Search className="w-3.5 h-3.5" />
                                  {t('الانتقال لاستكمال الطلب', 'Go to Complete Application')}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="pt-1">
                      <label className={labelCls}>
                        {t('الحالة الاجتماعية (اختياري)', 'Marital Status (Optional)')}
                      </label>
                      <select
                        value={form.marital_status}
                        onChange={(e) => setForm((p) => ({ ...p, marital_status: e.target.value }))}
                        className={`${inputCls} max-w-sm`}
                      >
                        <option value="">{t('-- غير محدد --', '-- Not specified --')}</option>
                        <option value="أعزب / عزباء">{t('أعزب / عزباء', 'Single')}</option>
                        <option value="متزوج / متزوجة">{t('متزوج / متزوجة', 'Married')}</option>
                        <option value="أخرى">{t('أخرى', 'Other')}</option>
                      </select>
                    </div>

                    {/* Personal Photo Section (Mandatory with Interactive Cropper) */}
                    <div className="pt-3 border-t border-slate-200 space-y-3">
                      <div>
                        <h4 className="text-base font-extrabold text-[#0B2545] flex items-center gap-2">
                          <User className="w-4 h-4 text-[#13A89E]" />
                          {t('الصورة الشخصية للعضوية والكارنيه', 'Personal Photo for Profile & Membership Card')}
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t(
                            'صورة واضحة للوجه بدون فلاتر — تُستخدم داخل ملف العضو والكارنيه الإلكتروني بعد القبول ولا تُنشر علنًا دون موافقتك.',
                            'Clear face photo — used inside your member profile and card after approval, never published without consent.'
                          )}
                        </p>
                      </div>

                      <IdentityUploadField
                        docType="personal_photo"
                        labelAr="الصورة الشخصية"
                        labelEn="Personal Photo"
                        hintAr="JPG / JPEG / PNG / WebP — الحد الأقصى 5MB — يمكنك القص وضبط الموضع قبل الحفظ"
                        hintEn="JPG / JPEG / PNG / WebP — Max 5MB — crop and zoom before saving"
                        lang={lang}
                        cameraFacing="user"
                        enableCropper
                        required
                        value={personalPhotoDoc}
                        onChange={setPersonalPhotoDoc}
                      />

                      <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={form.photo_public_consent}
                          onChange={(e) => setForm((p) => ({ ...p, photo_public_consent: e.target.checked }))}
                          className="mt-0.5 accent-[#13A89E] w-4 h-4 shrink-0"
                        />
                        <span>
                          {t(
                            'أوافق اختياريًا على إمكانية عرض صورتي الشخصية ضمن دليل الأعضاء العام أو أخبار المبادرة بعد قبولي (إلزاميًا تُستخدم فقط داخل الكارنيه وملف العضو).',
                            'Optional: I consent to displaying my personal photo in public member directories after acceptance.'
                          )}
                        </span>
                      </label>
                    </div>

                    {/* Mandatory National ID Card Images Section */}
                    <div className="pt-4 border-t border-slate-200 space-y-3">
                      <div className="rounded-xl bg-[#0B2545] text-white p-4">
                        <div className="flex items-center gap-2 font-extrabold text-sm sm:text-base">
                          <Lock className="w-4 h-4 text-[#13A89E] shrink-0" />
                          <span>{t('صور بطاقة الرقم القومي – مستندات إثبات الهوية', 'National ID Card Images – Identity Verification')}</span>
                        </div>
                        <p className="text-xs text-slate-200 mt-1.5 leading-relaxed">
                          {t(
                            'تُرفع صور البطاقة في مساحة تخزين خاصة ومشفرة بالكامل (AES-256-GCM) ولا يمكن الوصول إليها برابط عام أو تضمينها في الكارنيه أو QR. لا تُرسل لأي خدمة ذكاء اصطناعي خارجية، ولا يطلع عليها سوى المسؤولين المخولين بصلاحية مستقلة، وتُحذف نهائيًا بعد انتهاء الغرض القانوني للمراجعة.',
                            'ID card images are stored encrypted in private storage, never accessible via public links, never placed on cards or QR codes, never sent to external AI services, and deleted once verification purposes conclude.'
                          )}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <IdentityUploadField
                          docType="id_front"
                          labelAr="صورة الوجه الأمامي للبطاقة"
                          labelEn="National ID – Front Side"
                          hintAr="التقط صورة واضحة لكامل الوجه الأمامي للبطاقة في إضاءة جيدة"
                          hintEn="Capture a clear photo of the full front side of your ID card"
                          lang={lang}
                          cameraFacing="environment"
                          required
                          value={idFrontDoc}
                          onChange={setIdFrontDoc}
                        />

                        <IdentityUploadField
                          docType="id_back"
                          labelAr="صورة الوجه الخلفي للبطاقة"
                          labelEn="National ID – Back Side"
                          hintAr="التقط صورة واضحة لكامل الوجه الخلفي للبطاقة بدون انعكاس"
                          hintEn="Capture a clear photo of the full back side of your ID card"
                          lang={lang}
                          cameraFacing="environment"
                          required
                          value={idBackDoc}
                          onChange={setIdBackDoc}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ============ STEP 2: CONTACT DATA ============ */}
                {step === 2 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-lg font-extrabold text-[#0B2545] flex items-center gap-2">
                        <Phone className="w-5 h-5 text-[#13A89E]" />
                        {t('المرحلة الثانية: بيانات التواصل', 'Step 2: Contact Information')}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {t(
                          'تُستخدم هذه البيانات للتواصل معك بشأن مقابلة الانضمام ومتابعة حالة الطلب.',
                          'Used to contact you regarding your interview and application status.'
                        )}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className={labelCls}>
                          {t('رقم الهاتف الأساسي', 'Primary Phone')} <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="tel"
                          dir="ltr"
                          value={form.phone}
                          onChange={(e) => {
                            const v = normalizeArabicDigits(e.target.value);
                            setForm((p) => ({ ...p, phone: v, whatsapp: p.same_as_phone ? v : p.whatsapp }));
                          }}
                          placeholder="01012345678"
                          className={`${inputCls} font-mono-num`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-bold text-[#0B2545]">
                            {t('رقم الواتساب', 'WhatsApp Number')} <span className="text-rose-600">*</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.same_as_phone}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  same_as_phone: e.target.checked,
                                  whatsapp: e.target.checked ? p.phone : p.whatsapp
                                }))
                              }
                            />
                            {t('نفس الهاتف', 'Same as phone')}
                          </label>
                        </div>
                        <input
                          type="tel"
                          dir="ltr"
                          disabled={form.same_as_phone}
                          value={form.same_as_phone ? form.phone : form.whatsapp}
                          onChange={(e) => setForm((p) => ({ ...p, whatsapp: normalizeArabicDigits(e.target.value) }))}
                          placeholder="01012345678"
                          className={`${inputCls} font-mono-num disabled:bg-slate-100 disabled:text-slate-500`}
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className={labelCls}>
                          {t('البريد الإلكتروني', 'Email Address')} <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="email"
                          dir="ltr"
                          value={form.email}
                          onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                          placeholder="name@example.com"
                          className={inputCls}
                          autoComplete="email"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <StrongPasswordField
                          password={form.password}
                          confirmPassword={form.confirm_password}
                          onPasswordChange={(val) => setForm((p) => ({ ...p, password: val }))}
                          onConfirmPasswordChange={(val) => setForm((p) => ({ ...p, confirm_password: val }))}
                          context={{
                            nationalId: parsedNid.clean,
                            phone: normalizeArabicDigits(form.phone).replace(/[\s\-()]/g, ''),
                            email: form.email.trim().toLowerCase()
                          }}
                          lang={lang}
                          required
                          idPrefix="join-pw"
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('المحافظة الحالية', 'Current Governorate')} <span className="text-rose-600">*</span>
                        </label>
                        <select
                          value={form.governorate}
                          onChange={(e) => setForm((p) => ({ ...p, governorate: e.target.value }))}
                          className={inputCls}
                        >
                          <option value="">{t('-- اختر المحافظة --', '-- Select Governorate --')}</option>
                          {Object.entries(EGYPTIAN_GOVERNORATES)
                            .filter(([code]) => code !== '88')
                            .map(([code, govAr]) => (
                              <option key={code} value={govAr}>
                                {isAr ? govAr : EGYPTIAN_GOVERNORATES_EN[code] || govAr}
                              </option>
                            ))}
                        </select>
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('المدينة / المنطقة', 'City / Area')} <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={form.area}
                          onChange={(e) => setForm((p) => ({ ...p, area: e.target.value }))}
                          placeholder={t('مثال: حدائق أكتوبر', 'e.g. October Gardens')}
                          className={inputCls}
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className={labelCls}>
                          {t('العنوان التفصيلي (اختياري)', 'Detailed Address (Optional)')}
                        </label>
                        <input
                          type="text"
                          value={form.detailed_address}
                          onChange={(e) => setForm((p) => ({ ...p, detailed_address: e.target.value }))}
                          placeholder={t('الحي / الشارع / علامة مميزة', 'District / Street / Landmark')}
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ============ STEP 3: EDUCATION & WORK ============ */}
                {step === 3 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-lg font-extrabold text-[#0B2545] flex items-center gap-2">
                        <GraduationCap className="w-5 h-5 text-[#13A89E]" />
                        {t('المرحلة الثالثة: البيانات التعليمية والوظيفية', 'Step 3: Education & Work')}
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className={labelCls}>
                          {t('الحالة التعليمية', 'Education Status')} <span className="text-rose-600">*</span>
                        </label>
                        <select
                          value={form.education_status}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, education_status: e.target.value, qualification: e.target.value }))
                          }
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
                        <label className={labelCls}>
                          {t('المؤهل / الدرجة العلمية', 'Qualification')}
                        </label>
                        <input
                          type="text"
                          value={form.qualification}
                          onChange={(e) => setForm((p) => ({ ...p, qualification: e.target.value }))}
                          placeholder={t('مثال: بكالوريوس حاسبات ومعلومات', 'e.g. B.Sc. Computer Science')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('الجامعة / المؤسسة التعليمية', 'University / Institution')}
                        </label>
                        <input
                          type="text"
                          value={form.university_school}
                          onChange={(e) => setForm((p) => ({ ...p, university_school: e.target.value }))}
                          placeholder={t('مثال: جامعة القاهرة', 'e.g. Cairo University')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('التخصص / الكلية', 'Major / Faculty')}
                        </label>
                        <input
                          type="text"
                          value={form.major}
                          onChange={(e) => setForm((p) => ({ ...p, major: e.target.value }))}
                          placeholder={t('مثال: الأمن السيبراني / الإعلام / التربية', 'e.g. Cybersecurity / Media')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('الوظيفة الحالية (إن وجدت)', 'Current Job (if any)')}
                        </label>
                        <input
                          type="text"
                          value={form.current_job}
                          onChange={(e) => setForm((p) => ({ ...p, current_job: e.target.value }))}
                          placeholder={t('مثال: مطور برمجيات / مدرب', 'e.g. Software Developer')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('جهة العمل (إن وجدت)', 'Employer (if any)')}
                        </label>
                        <input
                          type="text"
                          value={form.employer}
                          onChange={(e) => setForm((p) => ({ ...p, employer: e.target.value }))}
                          placeholder={t('اسم الشركة أو الجهة', 'Company or organization')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('السنة الدراسية / المرحلة (اختياري)', 'Academic Year (Optional)')}
                        </label>
                        <input
                          type="text"
                          value={form.academic_year}
                          onChange={(e) => setForm((p) => ({ ...p, academic_year: e.target.value }))}
                          placeholder={t('مثال: الفرقة الثالثة', 'e.g. 3rd Year')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('سنة التخرج (اختياري)', 'Graduation Year (Optional)')}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={form.graduation_year}
                          onChange={(e) => setForm((p) => ({ ...p, graduation_year: normalizeArabicDigits(e.target.value).replace(/\D/g, '').slice(0, 4) }))}
                          placeholder="2026"
                          className={`${inputCls} font-mono-num`}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ============ STEP 4: COMMITTEE SELECTION ============ */}
                {step === 4 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-lg font-extrabold text-[#0B2545] flex items-center gap-2">
                        <Layers className="w-5 h-5 text-[#13A89E]" />
                        {t('المرحلة الرابعة: اختيار اللجنة', 'Step 4: Select Your Committee')}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {t(
                          'اختر اللجنة الأساسية التي تناسب مهاراتك واهتماماتك.',
                          'Choose the primary committee that matches your skills and interests.'
                        )}
                      </p>
                    </div>

                    {primaryCommittees.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-bold text-[#0B2545]">
                          {t('اللجان الرئيسية', 'Core Committees')}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {primaryCommittees.map(renderCommitteeCard)}
                        </div>
                      </div>
                    )}

                    {otherCommittees.length > 0 && (
                      <div className="space-y-2.5 pt-2">
                        <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-[#13A89E]" />
                          {t('لجان ومسارات تخصصية إضافية', 'Additional Specialized Committees')}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {otherCommittees.map(renderCommitteeCard)}
                        </div>
                      </div>
                    )}

                    {isPhotographyCommittee && !isGizaSelected && (
                      <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
                        <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {t(
                            'شرط الانضمام إلى لجنة التصوير أن يكون المتقدم من محافظة الجيزة فقط. المحافظة المحددة حاليًا هي: ',
                            'Photography Committee requires Giza Governorate only. Current selection: '
                          )}
                          {form.governorate || t('غير محددة', 'Not selected')}.
                        </span>
                      </div>
                    )}

                    <div>
                      <label className={labelCls}>
                        {t('اهتمامات إضافية أو لجنة ثانية مقترحة (اختياري)', 'Additional Interests (Optional)')}
                      </label>
                      <input
                        type="text"
                        value={form.interests}
                        onChange={(e) => setForm((p) => ({ ...p, interests: e.target.value }))}
                        placeholder={t('مثال: إنتاج محتوى توعوي، الذكاء الاصطناعي الآمن، تنظيم فعاليات...', 'e.g. Awareness content, AI safety, events...')}
                        className={inputCls}
                      />
                    </div>

                    {/* Dynamic DB join_questions preserved */}
                    {activeQuestions.length > 0 && (
                      <div className="space-y-3 pt-3 border-t border-slate-100">
                        <p className="text-xs font-bold text-[#0B2545]">
                          {t('أسئلة إضافية من إدارة المبادرة', 'Additional Questions')}
                        </p>
                        {activeQuestions.map((q) => {
                          let opts: string[] = [];
                          try {
                            const parsed = JSON.parse(q.options_json || '[]');
                            if (Array.isArray(parsed)) opts = parsed;
                          } catch {
                            opts = [];
                          }
                          const qVal = customAnswers[String(q.id)] || '';
                          return (
                            <div key={q.id}>
                              <label className={labelCls}>
                                {t(q.question_ar, q.question_en || q.question_ar)}{' '}
                                {q.is_required === 1 && <span className="text-rose-600">*</span>}
                              </label>
                              {q.field_type === 'textarea' ? (
                                <textarea
                                  rows={3}
                                  value={qVal}
                                  onChange={(e) => setCustomAnswers((p) => ({ ...p, [String(q.id)]: e.target.value }))}
                                  className={inputCls}
                                />
                              ) : q.field_type === 'select' ? (
                                <select
                                  value={qVal}
                                  onChange={(e) => setCustomAnswers((p) => ({ ...p, [String(q.id)]: e.target.value }))}
                                  className={inputCls}
                                >
                                  <option value="">{t('-- اختر --', '-- Select --')}</option>
                                  {opts.map((o) => (
                                    <option key={o} value={o}>{o}</option>
                                  ))}
                                </select>
                              ) : q.field_type === 'yes_no' ? (
                                <div className="flex items-center gap-4 text-sm">
                                  {['نعم', 'لا'].map((o) => (
                                    <label key={o} className="inline-flex items-center gap-1.5 cursor-pointer">
                                      <input
                                        type="radio"
                                        name={`cq_${q.id}`}
                                        checked={qVal === o}
                                        onChange={() => setCustomAnswers((p) => ({ ...p, [String(q.id)]: o }))}
                                      />
                                      {o}
                                    </label>
                                  ))}
                                </div>
                              ) : q.field_type === 'radio' ? (
                                <div className="flex flex-wrap gap-3 text-sm">
                                  {opts.map((o) => (
                                    <label key={o} className="inline-flex items-center gap-1.5 cursor-pointer">
                                      <input
                                        type="radio"
                                        name={`cq_${q.id}`}
                                        checked={qVal === o}
                                        onChange={() => setCustomAnswers((p) => ({ ...p, [String(q.id)]: o }))}
                                      />
                                      {o}
                                    </label>
                                  ))}
                                </div>
                              ) : (
                                <input
                                  type={q.field_type === 'number' ? 'number' : 'text'}
                                  value={qVal}
                                  onChange={(e) => setCustomAnswers((p) => ({ ...p, [String(q.id)]: e.target.value }))}
                                  className={inputCls}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ============ STEP 5: EXPERIENCE & SKILLS ============ */}
                {step === 5 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-lg font-extrabold text-[#0B2545] flex items-center gap-2">
                        <Briefcase className="w-5 h-5 text-[#13A89E]" />
                        {t('المرحلة الخامسة: الخبرات والمهارات', 'Step 5: Experience & Skills')}
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="md:col-span-2">
                        <label className={labelCls}>{t('الخبرات السابقة', 'Previous Experiences')}</label>
                        <textarea
                          rows={3}
                          value={form.experiences}
                          onChange={(e) => setForm((p) => ({ ...p, experiences: e.target.value }))}
                          placeholder={t('اذكر أبرز الخبرات العملية أو الدراسية ذات الصلة...', 'Briefly list relevant experience...')}
                          className={inputCls}
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className={labelCls}>{t('المهارات الشخصية والتقنية', 'Skills')}</label>
                        <textarea
                          rows={2}
                          value={form.skills}
                          onChange={(e) => setForm((p) => ({ ...p, skills: e.target.value }))}
                          placeholder={t('مثال: التصميم، الكتابة، البرمجة، الإلقاء، إدارة الفرق...', 'e.g. Design, writing, coding, public speaking...')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>{t('الأنشطة التطوعية السابقة', 'Volunteering Activities')}</label>
                        <textarea
                          rows={2}
                          value={form.volunteer_activities}
                          onChange={(e) => setForm((p) => ({ ...p, volunteer_activities: e.target.value }))}
                          placeholder={t('المبادرات أو الأنشطة التي شاركت بها...', 'Previous initiatives...')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>{t('المشاركات المجتمعية', 'Community Participations')}</label>
                        <textarea
                          rows={2}
                          value={form.community_participations}
                          onChange={(e) => setForm((p) => ({ ...p, community_participations: e.target.value }))}
                          placeholder={t('ندوات، حملات توعية، فعاليات...', 'Seminars, campaigns, events...')}
                          className={inputCls}
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className={labelCls}>{t('الدورات التدريبية والشهادات', 'Training Courses')}</label>
                        <textarea
                          rows={2}
                          value={form.training_courses}
                          onChange={(e) => setForm((p) => ({ ...p, training_courses: e.target.value }))}
                          placeholder={t('أهم الدورات أو البرامج التدريبية التي أتممتها...', 'Key completed courses...')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('رابط معرض الأعمال أو الحساب المهني (اختياري)', 'Portfolio / LinkedIn URL (Optional)')}
                        </label>
                        <input
                          type="url"
                          dir="ltr"
                          value={form.portfolio_url}
                          onChange={(e) => setForm((p) => ({ ...p, portfolio_url: e.target.value }))}
                          placeholder="https://..."
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('السيرة الذاتية PDF أو صورة (اختياري)', 'CV Upload (Optional)')}
                        </label>
                        <label className="flex items-center justify-center gap-2 px-3 py-2.5 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer hover:border-[#13A89E] hover:bg-[#13A89E]/5 text-xs font-bold text-[#0B2545] transition">
                          <Upload className="w-4 h-4 text-[#13A89E]" />
                          <span>
                            {uploadingCv
                              ? t('جارٍ الرفع...', 'Uploading...')
                              : form.cv_url
                                ? t('تم رفع الملف ✓ (اضغط للاستبدال)', 'File uploaded ✓ (replace)')
                                : t('اختر ملفًا (PDF / صورة بحد أقصى 8MB)', 'Choose file (max 8MB)')}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void handleCvUpload(file);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* ============ STEP 6: MOTIVATION ============ */}
                {step === 6 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-lg font-extrabold text-[#0B2545] flex items-center gap-2">
                        <HeartHandshake className="w-5 h-5 text-[#13A89E]" />
                        {t('المرحلة السادسة: دوافع الانضمام', 'Step 6: Motivation')}
                      </h3>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className={labelCls}>
                          {t('لماذا ترغب في الانضمام إلى مبادرة جيل رقمي آمن؟', 'Why do you want to join Safe Digital Generation?')}{' '}
                          <span className="text-rose-600">*</span>
                        </label>
                        <textarea
                          rows={3}
                          value={form.join_motivation}
                          onChange={(e) => setForm((p) => ({ ...p, join_motivation: e.target.value }))}
                          placeholder={t('اكتب دوافعك وأهدافك من الانضمام...', 'Share your motivation and goals...')}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('ما الذي يمكنك تقديمه للمبادرة؟', 'What can you contribute to the initiative?')}
                        </label>
                        <textarea
                          rows={3}
                          value={form.expected_contribution}
                          onChange={(e) => setForm((p) => ({ ...p, expected_contribution: e.target.value }))}
                          placeholder={t('اذكر الأفكار أو الجهود التي يمكنك المساهمة بها...', 'How can you add value?')}
                          className={inputCls}
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className={labelCls}>
                            {t('عدد ساعات التطوع المتاحة أسبوعيًا', 'Available Weekly Volunteer Hours')}
                          </label>
                          <select
                            value={form.weekly_hours}
                            onChange={(e) => setForm((p) => ({ ...p, weekly_hours: e.target.value }))}
                            className={inputCls}
                          >
                            <option value="2 - 4 ساعات أسبوعيًا">{t('2 - 4 ساعات أسبوعيًا', '2 - 4 hrs / week')}</option>
                            <option value="5 - 10 ساعات أسبوعيًا">{t('5 - 10 ساعات أسبوعيًا', '5 - 10 hrs / week')}</option>
                            <option value="10 - 15 ساعة أسبوعيًا">{t('10 - 15 ساعة أسبوعيًا', '10 - 15 hrs / week')}</option>
                            <option value="أكثر من 15 ساعة أسبوعيًا">{t('أكثر من 15 ساعة أسبوعيًا', '15+ hrs / week')}</option>
                          </select>
                        </div>

                        <div>
                          <label className={labelCls}>
                            {t('مدى الالتزام بالمهام والاجتماعات', 'Commitment Level')}
                          </label>
                          <select
                            value={form.can_commit}
                            onChange={(e) => setForm((p) => ({ ...p, can_commit: e.target.value }))}
                            className={inputCls}
                          >
                            <option value="نعم، ألتزم بالكامل">{t('نعم، ألتزم بالكامل', 'Yes, fully committed')}</option>
                            <option value="ألتزم جزئيًا حسب الدراسة/العمل">{t('ألتزم جزئيًا حسب الدراسة/العمل', 'Partially, around study/work')}</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className={labelCls}>
                          {t('ملاحظات أو استفسارات أخرى (اختياري)', 'Other Notes or Questions (Optional)')}
                        </label>
                        <textarea
                          rows={2}
                          value={form.additional_notes}
                          onChange={(e) => setForm((p) => ({ ...p, additional_notes: e.target.value }))}
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ============ STEP 7: REVIEW & DECLARATIONS ============ */}
                {step === 7 && (
                  <div className="space-y-5">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-lg font-extrabold text-[#0B2545] flex items-center gap-2">
                        <ClipboardCheck className="w-5 h-5 text-[#13A89E]" />
                        {t('المرحلة السابعة: المراجعة والإقرار', 'Step 7: Review & Submit')}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {t(
                          'راجع بياناتك بدقة قبل الإرسال. يمكنك الضغط على «تعديل» للرجوع إلى أي مرحلة.',
                          'Please review your information carefully before submitting.'
                        )}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                          <span className="font-extrabold text-[#0B2545]">{t('البيانات الشخصية', 'Personal Data')}</span>
                          <button type="button" onClick={() => setStep(1)} className="text-[#13A89E] font-bold inline-flex items-center gap-1 hover:underline">
                            <Edit3 className="w-3 h-3" /> {t('تعديل', 'Edit')}
                          </button>
                        </div>
                        <p><strong>{t('الاسم:', 'Name:')}</strong> {form.full_name}</p>
                        <p><strong>{t('الرقم القومي:', 'National ID:')}</strong> <span className="font-mono-num">{maskEgyptianNationalId(parsedNid.clean)}</span></p>
                        <p><strong>{t('تاريخ الميلاد / السن:', 'Birth / Age:')}</strong> <span className="font-mono-num">{parsedNid.birthDateISO}</span> ({parsedNid.age} {t('سنة', 'yrs')})</p>
                        <p><strong>{t('النوع:', 'Gender:')}</strong> {parsedNid.gender}</p>
                        <p><strong>{t('محافظة الميلاد:', 'Birth Gov:')}</strong> {parsedNid.governorate}</p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${personalPhotoDoc ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                            {personalPhotoDoc ? t('الصورة الشخصية: جاهزة', 'Photo: Ready') : t('الصورة الشخصية: مفقودة', 'Photo: Missing')}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${idFrontDoc && idBackDoc ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                            {idFrontDoc && idBackDoc ? t('صور البطاقة: جاهزة ومشفرة', 'ID Card: Ready & Encrypted') : t('صور البطاقة: غير مكتملة', 'ID Card: Incomplete')}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                          <span className="font-extrabold text-[#0B2545]">{t('بيانات التواصل', 'Contact Info')}</span>
                          <button type="button" onClick={() => setStep(2)} className="text-[#13A89E] font-bold inline-flex items-center gap-1 hover:underline">
                            <Edit3 className="w-3 h-3" /> {t('تعديل', 'Edit')}
                          </button>
                        </div>
                        <p><strong>{t('الهاتف:', 'Phone:')}</strong> <span className="font-mono-num">{form.phone}</span></p>
                        <p><strong>{t('الواتساب:', 'WhatsApp:')}</strong> <span className="font-mono-num">{form.same_as_phone ? form.phone : form.whatsapp}</span></p>
                        <p><strong>{t('البريد:', 'Email:')}</strong> {form.email}</p>
                        <p><strong>{t('الإقامة:', 'Location:')}</strong> {form.governorate} — {form.area}</p>
                      </div>

                      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                          <span className="font-extrabold text-[#0B2545]">{t('التعليم والعمل', 'Education & Work')}</span>
                          <button type="button" onClick={() => setStep(3)} className="text-[#13A89E] font-bold inline-flex items-center gap-1 hover:underline">
                            <Edit3 className="w-3 h-3" /> {t('تعديل', 'Edit')}
                          </button>
                        </div>
                        <p><strong>{t('الحالة:', 'Status:')}</strong> {form.education_status}</p>
                        {form.university_school && <p><strong>{t('الجامعة/المؤسسة:', 'Institution:')}</strong> {form.university_school}</p>}
                        {form.major && <p><strong>{t('التخصص:', 'Major:')}</strong> {form.major}</p>}
                        {form.current_job && <p><strong>{t('الوظيفة:', 'Job:')}</strong> {form.current_job}</p>}
                      </div>

                      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                          <span className="font-extrabold text-[#0B2545]">{t('اللجنة المختارة', 'Selected Committee')}</span>
                          <button type="button" onClick={() => setStep(4)} className="text-[#13A89E] font-bold inline-flex items-center gap-1 hover:underline">
                            <Edit3 className="w-3 h-3" /> {t('تعديل', 'Edit')}
                          </button>
                        </div>
                        <p className="font-bold text-[#0B2545]">
                          {selectedCommittee ? t(selectedCommittee.name_ar, selectedCommittee.name_en || selectedCommittee.name_ar) : '-'}
                        </p>
                        {form.interests && <p><strong>{t('اهتمامات إضافية:', 'Interests:')}</strong> {form.interests}</p>}
                        <p><strong>{t('الساعات الأسبوعية:', 'Weekly Hours:')}</strong> {form.weekly_hours}</p>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-1.5">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                        <span className="font-extrabold text-[#0B2545]">{t('الخبرات والدوافع', 'Experience & Motivation')}</span>
                        <button type="button" onClick={() => setStep(6)} className="text-[#13A89E] font-bold inline-flex items-center gap-1 hover:underline">
                          <Edit3 className="w-3 h-3" /> {t('تعديل', 'Edit')}
                        </button>
                      </div>
                      {form.skills && <p><strong>{t('المهارات:', 'Skills:')}</strong> {form.skills}</p>}
                      <p><strong>{t('دافع الانضمام:', 'Motivation:')}</strong> {form.join_motivation}</p>
                      {form.expected_contribution && <p><strong>{t('المساهمة المتوقعة:', 'Contribution:')}</strong> {form.expected_contribution}</p>}
                    </div>

                    {/* Legal & Privacy Consent Checkboxes */}
                    <div className="space-y-3 pt-2 border-t border-slate-200">
                      <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-[#F3F4F6]/60 cursor-pointer text-xs sm:text-sm">
                        <input
                          type="checkbox"
                          checked={form.privacy_consent}
                          onChange={(e) => setForm((p) => ({ ...p, privacy_consent: e.target.checked }))}
                          className="mt-1 accent-[#13A89E] w-4 h-4 shrink-0"
                        />
                        <span className="text-slate-800 leading-relaxed">
                          {t('أوافق على ', 'I agree to the ')}
                          <a
                            href="/privacy-policy"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-[#0B2545] underline decoration-[#13A89E]"
                          >
                            {t('سياسة الخصوصية وحماية البيانات', 'Privacy Policy')}
                          </a>
                          {t(
                            ' وأفهم أن بياناتي تُستخدم فقط لأغراض مراجعة طلب العضوية داخل مبادرة جيل رقمي آمن.',
                            ' and understand my data is used solely to review my membership application.'
                          )}
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-[#F3F4F6]/60 cursor-pointer text-xs sm:text-sm">
                        <input
                          type="checkbox"
                          checked={form.data_accuracy_declaration}
                          onChange={(e) => setForm((p) => ({ ...p, data_accuracy_declaration: e.target.checked }))}
                          className="mt-1 accent-[#13A89E] w-4 h-4 shrink-0"
                        />
                        <span className="text-slate-800 leading-relaxed">
                          {t(
                            'أُقر بأن جميع البيانات المُدخلة في هذا النموذج صحيحة ودقيقة وتخصني شخصيًا.',
                            'I declare that all information provided in this application is accurate and belongs to me.'
                          )}
                        </span>
                      </label>
                    </div>
                  </div>
                )}

                {/* ============ NAVIGATION FOOTER ============ */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={handlePrev}
                    disabled={step === 1}
                    className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-[#0B2545] text-sm font-bold inline-flex items-center gap-2 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isAr ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
                    {t('السابق', 'Previous')}
                  </button>

                  {step < TOTAL_STEPS ? (
                    <button
                      type="button"
                      onClick={handleNext}
                      className="px-6 py-2.5 rounded-xl bg-[#0B2545] hover:bg-[#13315C] text-white text-sm font-bold inline-flex items-center gap-2 transition"
                    >
                      {t('التالي', 'Next')}
                      {isAr ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-7 py-3 rounded-xl bg-[#13A89E] hover:bg-[#0E877F] text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm disabled:opacity-60 transition"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {submitting ? t('جارٍ إرسال الطلب...', 'Submitting...') : t('إرسال طلب الانضمام', 'Submit Application')}
                    </button>
                  )}
                </div>
              </form>
            </div>
          )
        ) : (
          /* ==================== APPLICATION TRACKER TAB ==================== */
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-xl font-extrabold text-[#0B2545] font-display flex items-center gap-2">
                <Search className="w-5 h-5 text-[#13A89E]" />
                {t('متابعة حالة طلب الانضمام', 'Track Application Status')}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {t(
                  'أدخل رقم الطلب المرجعي ورقم الهاتف المسجل للاستعلام عن حالة طلبك أو استكمال البيانات المطلوبة.',
                  'Enter your application number and phone number to check status or complete missing info.'
                )}
              </p>
            </div>

            <form onSubmit={handleTrack} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <input
                required
                dir="ltr"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="APP-XXXXXX"
                className={`${inputCls} sm:col-span-5 font-mono-num`}
              />
              <input
                required
                dir="ltr"
                value={trackPhone}
                onChange={(e) => setTrackPhone(e.target.value)}
                placeholder="01012345678"
                className={`${inputCls} sm:col-span-4 font-mono-num`}
              />
              <button
                type="submit"
                disabled={trackLoading}
                className="sm:col-span-3 px-4 py-2.5 rounded-xl bg-[#0B2545] hover:bg-[#13315C] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Search className="w-4 h-4" />
                {trackLoading ? t('جارٍ البحث...', 'Checking...') : t('استعلام', 'Check')}
              </button>
            </form>

            {trackError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{trackError}</span>
              </div>
            )}

            {completeMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{completeMsg}</span>
              </div>
            )}

            {trackData?.application && (
              <div className="space-y-4 border border-slate-200 rounded-2xl p-5 bg-[#F3F4F6]/60">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono-num text-slate-500">{trackData.application.application_number}</p>
                    <h3 className="text-lg font-extrabold text-[#0B2545]">{trackData.application.full_name}</h3>
                  </div>
                  <span
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${statusBadgeMeta(trackData.application.status).cls}`}
                  >
                    {statusBadgeMeta(trackData.application.status).label}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white rounded-xl border border-slate-200 p-4">
                  <div>
                    <span className="text-slate-500 block">{t('اللجنة:', 'Committee:')}</span>
                    <strong className="text-[#0B2545]">{trackData.application.assigned_committee_name || '-'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{t('الرقم القومي (مقنّع):', 'National ID (masked):')}</span>
                    <strong className="text-[#0B2545] font-mono-num">{trackData.application.national_id_masked || '-'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">{t('تاريخ التقديم:', 'Submitted:')}</span>
                    <strong className="text-[#0B2545] font-mono-num">{String(trackData.application.created_at || '').slice(0, 10)}</strong>
                  </div>
                </div>

                {trackData.application.status === 'rejected' && trackData.application.rejection_reason && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
                    <strong>{t('سبب الرفض:', 'Reason:')}</strong> {trackData.application.rejection_reason}
                  </div>
                )}

                {trackData.application.admin_notes && (
                  <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800">
                    <strong>{t('ملاحظات الإدارة:', 'Admin Notes:')}</strong> {trackData.application.admin_notes}
                  </div>
                )}

                {trackData.memberCard?.card_number && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-emerald-900">
                        {t('تم إصدار عضويتك والكارنيه الإلكتروني!', 'Your membership and ID card are active!')}
                      </p>
                      <p className="text-emerald-800 font-mono-num mt-0.5">
                        {trackData.memberCard.member_number} · {trackData.memberCard.card_number}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/verify?card=${encodeURIComponent(trackData.memberCard.card_number)}`)}
                      className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-bold"
                    >
                      {t('عرض الكارنيه', 'View Card')}
                    </button>
                  </div>
                )}

                {/* Resume / Complete Form for needs_info */}
                {trackData.application.status === 'needs_info' && (
                  <form onSubmit={handleCompleteSubmission} className="space-y-4 bg-white rounded-xl border border-sky-200 p-5">
                    <div className="flex items-center gap-2 text-sky-900 font-extrabold text-sm">
                      <RotateCcw className="w-4 h-4 text-[#13A89E]" />
                      {t('استكمال البيانات المطلوبة', 'Complete Requested Information')}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className={labelCls}>{t('العنوان التفصيلي', 'Detailed Address')}</label>
                        <input
                          value={completeForm.detailed_address}
                          onChange={(e) => setCompleteForm((p) => ({ ...p, detailed_address: e.target.value }))}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>{t('الجامعة / المؤسسة', 'University / Institution')}</label>
                        <input
                          value={completeForm.university_school}
                          onChange={(e) => setCompleteForm((p) => ({ ...p, university_school: e.target.value }))}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>{t('المهارات', 'Skills')}</label>
                        <textarea
                          rows={2}
                          value={completeForm.skills}
                          onChange={(e) => setCompleteForm((p) => ({ ...p, skills: e.target.value }))}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>{t('الخبرات السابقة', 'Experiences')}</label>
                        <textarea
                          rows={2}
                          value={completeForm.experiences}
                          onChange={(e) => setCompleteForm((p) => ({ ...p, experiences: e.target.value }))}
                          className={inputCls}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className={labelCls}>{t('ملاحظات أو تفاصيل إضافية', 'Additional Details')}</label>
                        <textarea
                          rows={2}
                          value={completeForm.additional_notes}
                          onChange={(e) => setCompleteForm((p) => ({ ...p, additional_notes: e.target.value }))}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={completeSaving}
                      className="px-5 py-2.5 rounded-xl bg-[#13A89E] hover:bg-[#0E877F] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
                    >
                      <FileText className="w-4 h-4" />
                      {completeSaving ? t('جارٍ الإرسال...', 'Saving...') : t('إرسال البيانات المستكملة', 'Resubmit Application')}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
