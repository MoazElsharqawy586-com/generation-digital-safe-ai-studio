import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Briefcase,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/SafeImage';
import { SmartFileUploader } from '../components/SmartFileUploader';
import { ElectronicCardView } from '../components/ElectronicCardView';
import { normalizeExternalUrl } from '../lib/url';
import { apiFetch } from '../lib/authFetch';
import { ADMIN_STRUCTURE_ROLES, EGYPT_GOVERNORATES_LIST, type PartnerItem } from '../types';
import { parseEgyptianNationalId } from '../lib/egyptianNationalId';
import { trackEvent } from '../lib/analytics';
import { pushPublicJoinToCloudInbox } from '../lib/cloudPublicSync';

export const JoinPage: React.FC = () => {
  const { committees, joinQuestions, t, navigate, applyAuthSession } = useApp();
  const [tab, setTab] = useState<'apply' | 'track'>('apply');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    application_number: string;
    message: string;
    member_number?: string;
    card_number?: string;
    wants_training_team?: boolean;
    trainer_request_status?: string;
    wants_admin_role?: boolean;
    admin_role_request_status?: string;
    requested_admin_role?: string;
    cardData?: any;
  } | null>(null);
  const [error, setError] = useState('');
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    age: '',
    avatar_url: '',
    national_id_number: '',
    national_id_front_url: '',
    national_id_back_url: '',
    birth_date: '',
    gender: 'ذكر',
    governorate: '',
    area: '',
    phone: '',
    whatsapp: '',
    email: '',
    password: '',
    qualification: 'طالب جامعي',
    university_school: '',
    major: '',
    graduation_year: '',
    about_yourself: '',
    reason: '',
    about_initiative: '',
    learning_goals: '',
    preferred_committee_id: '',
    experiences: '',
    skills: '',
    commitment_level: 'نعم، ألتزم تمامًا بالمهام والمواعيد',
    availability: '5 - 10 ساعات أسبوعيًا',
    previous_initiatives: '',
    conflict_handling: '',
    distinctive_qualities: '',
    inquiries_notes: '',
    interests: '',
    cv_url: '',
    wants_training_team: false,
    is_certified_trainer: '' as '' | 'yes' | 'no',
    cert_issuer: '',
    cert_number: '',
    trainer_certificate_url: '',
    training_specialization: '',
    training_experience_years: '',
    wants_admin_role: false,
    requested_admin_role: '',
    requested_admin_department: '',
    requested_admin_governorate: '',
    admin_leadership_experience: '',
    admin_skills_summary: '',
    admin_role_motivation: ''
  });

  const parsedNationalId = parseEgyptianNationalId(form.national_id_number);
  const selectedCommittee = committees.find((c) => String(c.id) === String(form.preferred_committee_id));
  const isTrainingCommittee = Boolean(
    selectedCommittee && (selectedCommittee.slug === 'training' || selectedCommittee.name_ar.trim() === 'لجنة التدريب')
  );
  const trainingEduCommittee = committees.find(
    (c) => c.slug === 'training-education' || c.name_ar.includes('التدريب والتثقيف')
  );

  // Tracker state
  const [trackCode, setTrackCode] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackResult, setTrackResult] = useState<any>(null);
  const [trackError, setTrackError] = useState('');

  const [zoomImage, setZoomImage] = useState<string | null>(null);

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

    if (!form.full_name.trim()) {
      setError(t('يرجى إدخال الاسم الرباعي بالكامل.', 'Please enter your full name.'));
      return;
    }

    if (!parsedNationalId.isValid) {
      setError(t('يرجى إدخال رقم قومي مصري صحيح مكون من 14 رقمًا.', 'Please enter a valid 14-digit Egyptian National ID.'));
      return;
    }

    if (form.password.length < 8) {
      setError(t('كلمة المرور إلزامية ويجب أن تتكون من 8 أحرف على الأقل.', 'Password must be at least 8 characters long.'));
      return;
    }

    if (!form.preferred_committee_id) {
      setError(t('يرجى اختيار اللجنة أو المجال الذي ترغب في الانضمام إليه.', 'Please select your preferred committee or field.'));
      return;
    }

    if (isTrainingCommittee) {
      if (form.is_certified_trainer !== 'yes') {
        setError(
          t(
            'الانضمام إلى «لجنة التدريب» مقتصر على المدربين المعتمدين فقط. يمكنك الضغط على «التحويل إلى لجنة التدريب والتثقيف» في حال عدم وجود شهادة اعتماد مدرب.',
            'The Training Committee is strictly for certified trainers. Switch to Training & Education Committee instead.'
          )
        );
        return;
      }
      if (!form.training_specialization.trim() || !form.training_experience_years.trim() || !form.cert_issuer.trim() || !form.cert_number.trim() || !form.trainer_certificate_url) {
        setError(
          t(
            'يرجى استيفاء جميع بيانات المدرب المعتمد (التخصص، سنوات الخبرة، جهة الاعتماد، رقم الشهادة، وإرفاق صورة أو ملف PDF للشهادة).',
            'Please fill all certified trainer details and upload your accreditation certificate.'
          )
        );
        return;
      }
    }

    if (form.wants_training_team) {
      if (!form.trainer_certificate_url) {
        setError(t('يشترط إرفاق شهادة اعتماد مدرب معتمد (PDF أو صورة) للتقديم في فريق التدريب.', 'Please upload your Certified Trainer certificate (PDF or image) to apply for the Training Team.'));
        return;
      }
      if (!form.training_specialization.trim()) {
        setError(t('يرجى تحديد مجال التدريب والتخصص.', 'Please enter your training specialization.'));
        return;
      }
      if (!form.training_experience_years.trim()) {
        setError(t('يرجى تحديد سنوات الخبرة التدريبية.', 'Please enter your years of training experience.'));
        return;
      }
    }

    if (form.wants_admin_role) {
      if (
        !form.requested_admin_role.trim() ||
        !form.requested_admin_department.trim() ||
        !form.requested_admin_governorate.trim() ||
        !form.admin_leadership_experience.trim() ||
        !form.admin_skills_summary.trim() ||
        !form.admin_role_motivation.trim()
      ) {
        setError(t('يرجى استيفاء جميع حقول قسم الهيكل الإداري المطلوبة.', 'Please complete all required fields in the Administrative Structure section.'));
        return;
      }
    }

    // Validate required dynamic custom questions cleanly before sending
    for (const q of joinQuestions) {
      if (q.is_required && !String(customAnswers[String(q.id)] || '').trim()) {
        setError(t(`يرجى الإجابة على السؤال المطلوب: ${q.question_ar}`, `Please answer required question: ${q.question_en || q.question_ar}`));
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
        wants_training_team: isTrainingCommittee ? true : form.wants_training_team,
        is_certified_trainer: isTrainingCommittee ? 'yes' : form.is_certified_trainer,
        birth_date: parsedNationalId.birthDateISO || form.birth_date,
        gender: parsedNationalId.gender || form.gender,
        custom_answers: structuredCustomAnswers
      };
      const res = await fetch('/api/public/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إرسال الطلب');
      if (data.user && data.token) {
        applyAuthSession(data.user, data.token);
      }
      trackEvent('sign_up', {
        method: 'membership_form',
        committee_id: form.preferred_committee_id,
        application_number: data.application_number
      });
      void pushPublicJoinToCloudInbox({
        ...payload,
        ...(data.cloudSubmission || {}),
        application_number: data.application_number,
        member_number: data.member_number || '',
        card_number: data.card_number || '',
      });
      setResult(data);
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
    const res = await fetch(`/api/public/applications/status?code=${encodeURIComponent(trackCode)}&phone=${encodeURIComponent(trackPhone)}`);
    const data = await res.json();
    if (!res.ok) {
      trackEvent('application_track', { found: false });
      setTrackError(data.error || 'لم يتم العثور على الطلب');
    } else {
      trackEvent('application_track', { found: true, status: data.application?.status || 'unknown' });
      setTrackResult(data);
    }
  };

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-cyan-400">{t('بوابة الانضمام والتطوع', 'Membership & Volunteer Portal')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('انضم إلى مبادرة جيل رقمي آمن', 'Join Safe Digital Generation')}</h1>
          <p className="text-slate-300 max-w-2xl">
            {t('املأ استمارة العضوية والتطوع الإلكترونية وأدخل الرقم القومي الصحيح (14 رقمًا) واختر اللجنة المناسبة، مع إمكانية رفع صور البطاقة الشخصية الآن أو استكمالها لاحقًا قبل استلام كارنيه العضوية.', 'Complete the electronic membership form, enter your valid 14-digit National ID, and select your preferred committee. National ID photos are optional now and required before receiving your membership card.')}
          </p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex gap-2 p-1 bg-white border border-slate-200 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setTab('apply')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg ${tab === 'apply' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
          >
            {t('تقديم طلب جديد', 'New Application')}
          </button>
          <button
            type="button"
            onClick={() => setTab('track')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg ${tab === 'track' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
          >
            {t('متابعة حالة طلب سابق', 'Track Application')}
          </button>
        </div>

        {tab === 'track' ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 max-w-2xl">
            <h2 className="text-xl font-bold text-slate-950 font-display">{t('الاستعلام عن حالة الطلب', 'Check Application Status')}</h2>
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
                placeholder={t('رقم الهاتف المسجل بالطلب', 'Registered Phone')}
                value={trackPhone}
                onChange={(e) => setTrackPhone(e.target.value)}
                className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl font-mono-num"
              />
              <button type="submit" className="sm:col-span-2 py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl inline-flex items-center justify-center gap-2">
                <Search className="w-4 h-4" />
                <span>{t('استعلام', 'Search')}</span>
              </button>
            </form>

            {trackError && <p className="text-sm text-red-600">{trackError}</p>}
            {trackResult && (
              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-950">{trackResult.application.full_name}</span>
                  <span className="font-mono-num text-xs font-semibold text-blue-700">{trackResult.application.application_number}</span>
                </div>
                <p className="text-sm">
                  {t('الحالة:', 'Status:')}{' '}
                  <strong className={trackResult.application.status === 'accepted' ? 'text-emerald-700' : trackResult.application.status === 'rejected' ? 'text-red-700' : 'text-amber-700'}>
                    {trackResult.application.status === 'accepted'
                      ? t('مقبول', 'Accepted')
                      : trackResult.application.status === 'rejected'
                        ? t('مرفوض', 'Rejected')
                        : trackResult.application.status === 'needs_info'
                          ? t('مطلوب استكمال بيانات', 'More Info Needed')
                          : t('قيد المراجعة', 'Pending Review')}
                  </strong>
                </p>
                {trackResult.application.assigned_committee_name && (
                  <p className="text-sm text-slate-600">{t('اللجنة:', 'Committee:')} {trackResult.application.assigned_committee_name}</p>
                )}
                {Boolean(trackResult.application.wants_training_team) && (
                  <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                    <p className="font-bold text-slate-900">
                      {t('طلب الانضمام لفريق التدريب والتأهيل:', 'Training Team Request:')}{' '}
                      <span
                        className={
                          trackResult.application.trainer_request_status === 'approved'
                            ? 'text-emerald-700'
                            : trackResult.application.trainer_request_status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }
                      >
                        {trackResult.application.trainer_request_status === 'approved'
                          ? t('مقبول ومعتمد كمدرب', 'Approved')
                          : trackResult.application.trainer_request_status === 'rejected'
                            ? t('مرفوض', 'Rejected')
                            : t('قيد مراجعة الشهادة من الإدارة', 'Pending Certificate Verification')}
                      </span>
                    </p>
                    {trackResult.application.training_specialization && (
                      <p className="text-slate-600">{t('التخصص:', 'Specialization:')} {trackResult.application.training_specialization}</p>
                    )}
                    {trackResult.application.trainer_review_notes && (
                      <p className="text-slate-600">{t('ملاحظة:', 'Note:')} {trackResult.application.trainer_review_notes}</p>
                    )}
                  </div>
                )}
                {Boolean(trackResult.application.wants_admin_role) && (
                  <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                    <p className="font-bold text-slate-900">
                      {t('طلب المنصب الإداري:', 'Administrative Role Request:')}{' '}
                      <span
                        className={
                          trackResult.application.admin_role_request_status === 'approved'
                            ? 'text-emerald-700'
                            : trackResult.application.admin_role_request_status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }
                      >
                        {trackResult.application.admin_role_request_status === 'approved'
                          ? t('مقبول', 'Approved')
                          : trackResult.application.admin_role_request_status === 'rejected'
                            ? t('مرفوض', 'Rejected')
                            : t('قيد المراجعة من الإدارة العليا', 'Pending Upper Management Review')}
                      </span>
                    </p>
                    <p className="text-slate-600">
                      {t('المنصب المطلوب:', 'Requested Role:')} {trackResult.application.requested_admin_role}
                      {trackResult.application.approved_admin_role ? ` · ${t('المنصب المعتمد:', 'Approved Role:')} ${trackResult.application.approved_admin_role}` : ''}
                    </p>
                  </div>
                )}
                {trackResult.application.admin_notes && (
                  <p className="text-sm text-slate-700 bg-white border border-slate-200 p-3 rounded-lg">{trackResult.application.admin_notes}</p>
                )}
                {trackResult.memberCard?.card_number && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/verify?card=${trackResult.memberCard.card_number}`)}
                      className="px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg"
                    >
                      {t('عرض وتحميل الكارنيه الإلكتروني', 'View & Download Electronic Card')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : result ? (
          <div className="space-y-8">
            <div className="bg-white border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h2 className="text-2xl font-bold text-slate-950 font-display">
                {result.cardData ? t('تم تسجيل طلبك وإصدار الكارنيه الإلكتروني بنجاح!', 'Application Approved & Electronic Card Issued!') : t('تم تسجيل طلبك بنجاح!', 'Application Submitted!')}
              </h2>
              <p className="text-sm text-slate-600 max-w-xl mx-auto">{result.message}</p>

              <div className="flex flex-wrap justify-center gap-4 pt-2">
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-3">
                  <p className="text-[11px] text-slate-500">{t('رقم الطلب', 'Application No.')}</p>
                  <p className="text-lg font-extrabold font-mono-num text-slate-900">{result.application_number}</p>
                </div>
                {result.member_number && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-3">
                    <p className="text-[11px] text-blue-700">{t('رقم العضوية الرسمي', 'Member Number')}</p>
                    <p className="text-lg font-extrabold font-mono-num text-blue-800">{result.member_number}</p>
                  </div>
                )}
                {result.card_number && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-3">
                    <p className="text-[11px] text-emerald-700">{t('رقم الكارنيه الإلكتروني', 'Card Number')}</p>
                    <p className="text-lg font-extrabold font-mono-num text-emerald-800">{result.card_number}</p>
                  </div>
                )}
              </div>

              {(result.wants_training_team || result.wants_admin_role) && (
                <div className="max-w-2xl mx-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-start pt-1">
                  {result.wants_training_team && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4 text-amber-700" />
                        <span>{t('طلب فريق التدريب والتأهيل: قيد المراجعة', 'Training Team Request: Under Review')}</span>
                      </p>
                      <p className="text-amber-900 leading-relaxed">
                        {t('سيتم فحص شهادة اعتماد المدرب المرفقة والتحقق منها من قِبل الإدارة قبل اعتماد صفة المدرب.', 'Your uploaded trainer certificate will be verified by Administration before granting trainer status.')}
                      </p>
                    </div>
                  )}
                  {result.wants_admin_role && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-950 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <Briefcase className="w-4 h-4 text-blue-700" />
                        <span>{t(`طلب الهيكل الإداري (${result.requested_admin_role}): قيد المراجعة`, `Admin Role Request: Under Review`)}</span>
                      </p>
                      <p className="text-blue-900 leading-relaxed">
                        {t('تم تسجيل عضويتك المبدئية بصفة (عضو عامل)، وسيُراجع طلبك الإداري وتُعتمد الصفة الرسمية من الإدارة العليا.', 'Your initial membership is active as a General Member; administrative appointments are strictly decided after Upper Management review.')}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Official WhatsApp Group — rendered strictly after successful submission */}
              <div className="mt-4 max-w-2xl mx-auto rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 sm:p-6 text-center space-y-4">
                <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-emerald-600 text-white mx-auto">
                  <MessageCircle className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-sm sm:text-base font-bold text-slate-900 leading-relaxed">
                  {t(
                    'تم استلام طلب انضمامك بنجاح إلى مبادرة جيل رقمي آمن. لاستكمال متابعة إجراءات الانضمام، يرجى الانضمام إلى جروب واتساب الرسمي للمبادرة.',
                    'Your application to Safe Digital Generation has been received successfully. To complete the membership follow-up procedures, please join the official initiative WhatsApp group.'
                  )}
                </p>
                <div>
                  <a
                    href="https://chat.whatsapp.com/KyaUJdcfQ3S97DWUmnBJna?s=cl&p=a&iam=2"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    <span>{t('الانضمام إلى جروب واتساب الرسمي للمبادرة', 'Join Official Initiative WhatsApp Group')}</span>
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 leading-relaxed text-start flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {t(
                      'إجراءات استلام الكارنيه: صورة البطاقة الشخصية (الوجه الأمامي والخلفي) مطلوبة قبل استلام كارنيه العضوية؛ وفي حال عدم إرفاقها أثناء التقديم يمكنك استكمال إرسالها لاحقًا عبر وسيلة التواصل المعتمدة في جروب واتساب الرسمي.',
                      'Card Issuance Notice: Front and back National ID photos are required before receiving your membership card. If not uploaded during submission, you may submit them later through the approved communication channel.'
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Immediate Electronic Membership Card */}
            {result.cardData && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-5 h-5 text-blue-700" />
                    <h3 className="text-lg font-bold text-slate-950 font-display">{t('الكارنيه الإلكتروني الرسمي الخاص بك', 'Your Official Electronic Card')}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/verify?card=${result.cardData.card.card_number}`)}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    {t('فتح رابط التحقق العام', 'Public Verify Link')}
                  </button>
                </div>

                <ElectronicCardView
                  member={{
                    ...result.cardData.card,
                    ...(result.cardData.member || {}),
                    card_number: result.cardData.card.card_number,
                    issue_date: result.cardData.card.issue_date,
                    expiry_date: result.cardData.card.expiry_date,
                    card_status: result.cardData.card.status
                  }}
                  design={result.cardData.design}
                  logos={result.cardData.logos}
                  qrDataUrl={result.cardData.qrDataUrl}
                  allowDownload={true}
                />
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/member')}
                className="px-6 py-2.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl"
              >
                {t('الدخول إلى بوابة العضو الآن', 'Go to Member Portal')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrackCode(result.application_number);
                  setTrackPhone(form.phone);
                  setTab('track');
                }}
                className="px-5 py-2.5 text-xs font-semibold bg-slate-900 text-white rounded-xl"
              >
                {t('متابعة حالة الطلب', 'Track Status')}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-8">
            {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl">{error}</div>}

            {/* Section 1: Personal & Academic Data */}
            <div className="space-y-5">
              <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                {t('1. البيانات الشخصية والدراسية', '1. Personal & Academic Information')}
              </h2>

              {/* Full Name (Quadruple Name) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('الاسم الرباعي', 'Full Name (4 parts)')} <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder={t('اكتب الاسم الرباعي كاملًا كما هو مدون في البطاقة', 'Enter your full four-part name')}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                />
              </div>

              {/* Egyptian National ID + Auto-Extracted Summary Box */}
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-bold text-slate-900 mb-1.5">
                    {t('الرقم القومي (إجباري — 14 رقمًا)', 'National ID (Required — 14 digits)')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    inputMode="numeric"
                    maxLength={14}
                    value={form.national_id_number}
                    onChange={(e) => handleNationalIdChange(e.target.value)}
                    placeholder={t('أدخل الرقم القومي المكون من 14 رقمًا', 'Enter your 14-digit National ID')}
                    className="w-full px-4 py-3 text-base border border-slate-300 rounded-xl font-mono-num bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">
                      {parsedNationalId.clean.length === 14
                        ? t('14 رقمًا ✓', '14 digits ✓')
                        : `${parsedNationalId.clean.length} / 14 ${t('رقمًا', 'digits')}`}
                    </span>
                    {parsedNationalId.clean.length === 14 && !parsedNationalId.isValid && (
                      <span className="text-red-600 font-semibold">
                        {parsedNationalId.errorAr || t('الرقم القومي غير صالح، تأكد من كتابة 14 رقمًا صحيحًا', 'Invalid Egyptian National ID')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 p-4 sm:p-5 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">{t('تاريخ الميلاد', 'Birth Date')}</p>
                      <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                        {parsedNationalId.isValid ? parsedNationalId.birthDateAr : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 mb-1">{t('النوع', 'Gender')}</p>
                      <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                        {parsedNationalId.isValid ? parsedNationalId.gender : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 mb-1">{t('السن', 'Age')}</p>
                      <p className="text-sm sm:text-base font-bold text-slate-900 font-mono-num leading-snug">
                        {parsedNationalId.isValid && parsedNationalId.age !== null ? parsedNationalId.age : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 mb-1">{t('محافظة الميلاد', 'Birth Governorate')}</p>
                      <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                        {parsedNationalId.isValid && parsedNationalId.governorate ? parsedNationalId.governorate : '—'}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">
                    {t('يتم استخراج تاريخ الميلاد والنوع والسن ومحافظة الميلاد تلقائيًا من الرقم القومي.', 'Birth date, gender, age, and governorate are automatically extracted from the National ID.')}
                  </p>
                </div>
              </div>

              {/* Contact, Age, Academic & Account Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('السن', 'Age')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    inputMode="numeric"
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    placeholder={t('مثال: 20', 'e.g., 20')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('رقم الهاتف', 'Phone Number')} <span className="text-red-500">*</span>
                  </label>
                  <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01xxxxxxxxx" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('رقم الواتساب', 'WhatsApp Number')} <span className="text-red-500">*</span>
                  </label>
                  <input required value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="01xxxxxxxxx" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('البريد الإلكتروني', 'Email')} <span className="text-red-500">*</span>
                  </label>
                  <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@example.com" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('المحافظة', 'Governorate')} <span className="text-red-500">*</span>
                  </label>
                  <input required value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl" placeholder={t('القاهرة، الجيزة، الإسكندرية...', 'Cairo, Giza...')} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('المركز / المنطقة', 'District / Area')}</label>
                  <input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('الجامعة أو المدرسة', 'University or School')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    value={form.university_school}
                    onChange={(e) => setForm({ ...form, university_school: e.target.value })}
                    placeholder={t('اسم الجامعة / المعهد / المدرسة', 'University / School name')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('الفرقة أو السنة الدراسية', 'Academic Year / Grade')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    value={form.graduation_year}
                    onChange={(e) => setForm({ ...form, graduation_year: e.target.value })}
                    placeholder={t('مثال: الفرقة الثانية / الصف الثالث الثانوي / خريج', 'e.g., Year 2 / Graduate')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('كلمة المرور (للدخول لحسابك)', 'Account Password')} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      minLength={8}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder={t('8 أحرف على الأقل', 'At least 8 characters')}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl pe-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? t('إخفاء كلمة المرور', 'Hide password') : t('إظهار كلمة المرور', 'Show password')}
                      className="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('المؤهل / المرحلة التعليمية', 'Qualification')}</label>
                  <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('التخصص / الكلية', 'Major / Faculty')}</label>
                  <input value={form.major} onChange={(e) => setForm({ ...form, major: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl" />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <SmartFileUploader
                    label={t('الصورة الشخصية (للكارنيه الإلكتروني)', 'Personal Photo (For ID Card)')}
                    hint={t('صورة شخصية واضحة — يمكنك الاختيار من الهاتف أو التقاط صورة مباشرة مع قص وتدوير تلقائي.', 'Clear portrait photo — choose from gallery or capture via camera with crop & rotate.')}
                    accept="image"
                    value={form.avatar_url}
                    uploadUrl="/api/public/upload-application-file"
                    enableCrop
                    cameraFacing="user"
                    onUploaded={(url) => setForm((f) => ({ ...f, avatar_url: url }))}
                    onRemove={() => setForm((f) => ({ ...f, avatar_url: '' }))}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: National ID Photos (Optional on submission, securely protected) */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <h2 className="text-lg font-bold text-slate-950 font-display">
                  {t('2. صورة البطاقة الشخصية (اختيارية الآن)', '2. National ID Photos (Optional Now)')}
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('محمية ومشفرة للإدارة فقط', 'Protected')}</span>
                </span>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs sm:text-sm text-slate-800 leading-relaxed flex items-start gap-2.5">
                <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <strong className="text-slate-950">{t('إجراءات إصدار واستلام الكارنيه:', 'Membership Card Issuance Procedure:')}</strong>{' '}
                  {t(
                    'رفع صورة البطاقة الشخصية اختياري ولا يُشترط لإرسال طلب الانضمام الآن، لكن صورة البطاقة الشخصية (الوجه الأمامي والخلفي) مطلوبة قبل استلام كارنيه العضوية، ويمكن استكمال إرسالها لاحقًا عبر وسيلة التواصل المعتمدة.',
                    'Uploading National ID photos is optional and not required to submit your application now. However, front and back photos of your National ID are required before receiving your membership card, and can be submitted later via the approved communication channel.'
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 border border-slate-200 rounded-xl bg-slate-50/50">
                  <SmartFileUploader
                    label={t('صورة البطاقة — الوجه الأمامي (اختياري)', 'National ID — Front Side (Optional)')}
                    accept="image"
                    value={form.national_id_front_url}
                    uploadUrl="/api/public/upload-application-file?kind=id_card"
                    cameraFacing="environment"
                    onUploaded={(url) => setForm((f) => ({ ...f, national_id_front_url: url }))}
                    onRemove={() => setForm((f) => ({ ...f, national_id_front_url: '' }))}
                  />
                </div>
                <div className="p-3.5 border border-slate-200 rounded-xl bg-slate-50/50">
                  <SmartFileUploader
                    label={t('صورة البطاقة — الوجه الخلفي (اختياري)', 'National ID — Back Side (Optional)')}
                    accept="image"
                    value={form.national_id_back_url}
                    uploadUrl="/api/public/upload-application-file?kind=id_card"
                    cameraFacing="environment"
                    onUploaded={(url) => setForm((f) => ({ ...f, national_id_back_url: url }))}
                    onRemove={() => setForm((f) => ({ ...f, national_id_back_url: '' }))}
                  />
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

            {/* Section 3: 13 Evaluation Questions */}
            <div className="space-y-5">
              <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                {t('3. أسئلة التقييم والانضمام لمبادرة جيل رقمي آمن', '3. Evaluation & Membership Questions')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('1. عرفنا بنفسك في عدة سطور.', '1. Introduce yourself in a few lines.')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.about_yourself}
                    onChange={(e) => setForm({ ...form, about_yourself: e.target.value })}
                    placeholder={t('تحدث بإيجاز عن دراستك واهتماماتك وشغفك التقني والمجتمعي...', 'Tell us briefly about your background and interests...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('2. لماذا ترغب في الانضمام إلى المبادرة؟', '2. Why do you want to join the initiative?')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    placeholder={t('اذكر الدافع الرئيسي وراء رغبتك في الانضمام لمبادرة جيل رقمي آمن...', 'What motivates you to join Safe Digital Generation?')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('3. ماذا تعرف عن المبادرة؟', '3. What do you know about the initiative?')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.about_initiative}
                    onChange={(e) => setForm({ ...form, about_initiative: e.target.value })}
                    placeholder={t('اذكر ما تعرفه عن أهداف مبادرة جيل رقمي آمن وأنشطتها...', 'Share what you know about our mission and activities...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('4. ما الذي ترغب في تعلمه؟', '4. What do you hope to learn?')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.learning_goals}
                    onChange={(e) => setForm({ ...form, learning_goals: e.target.value })}
                    placeholder={t('الأمن السيبراني، البرمجة، الذكاء الاصطناعي، المهارات القيادية...', 'Cybersecurity, coding, AI, leadership skills...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('5. ما اللجنة أو المجال الذي ترغب في الانضمام إليه؟', '5. Which committee or field do you want to join?')} <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={form.preferred_committee_id}
                    onChange={(e) => {
                      const val = e.target.value;
                      const nextC = committees.find((c) => String(c.id) === val);
                      const isNextTraining = Boolean(nextC && (nextC.slug === 'training' || nextC.name_ar.trim() === 'لجنة التدريب'));
                      setForm((prev) => ({
                        ...prev,
                        preferred_committee_id: val,
                        is_certified_trainer: isNextTraining ? prev.is_certified_trainer : '',
                        wants_training_team: isNextTraining ? true : prev.wants_training_team
                      }));
                    }}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="">{t('-- اختر اللجنة المناسبة --', '-- Select Committee --')}</option>
                    {committees.map((c) => (
                      <option key={c.id} value={c.id}>
                        {t(c.name_ar, c.name_en)}
                        {c.slug === 'training' ? ' (يشترط مدرب معتمد)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('مجالات الاهتمام التكنولوجي', 'Areas of Tech Interest')}</label>
                  <input value={form.interests} onChange={(e) => setForm({ ...form, interests: e.target.value })} className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl" placeholder={t('الأمن السيبراني، البرمجة، الميديا، التنظيم...', 'Cybersecurity, Coding, Media...')} />
                </div>

                {/* Certified Trainer Conditional Gate for 10th Committee: لجنة التدريب */}
                {isTrainingCommittee && (
                  <div className="sm:col-span-2 rounded-2xl border border-blue-200 bg-blue-50/50 p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-slate-950 font-display flex items-center gap-2">
                          <Award className="w-4 h-4 text-blue-700" />
                          <span>بوابة الانضمام إلى «لجنة التدريب» (للمدربين المعتمدين فقط)</span>
                        </h3>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          تختص <strong>لجنة التدريب</strong> بالمدربين المعتمدين لتقديم البرامج التدريبية، وهي مستقلة تمامًا عن <strong>لجنة التدريب والتثقيف</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-bold text-slate-900">هل أنت مدرب معتمد؟ <span className="text-red-600">*</span></p>
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, is_certified_trainer: 'yes', wants_training_team: true }))}
                          className={`px-4 py-2 rounded-xl border text-xs font-bold transition-colors ${
                            form.is_certified_trainer === 'yes'
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          نعم، أنا مدرب معتمد وأمتلك شهادة اعتماد
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, is_certified_trainer: 'no' }))}
                          className={`px-4 py-2 rounded-xl border text-xs font-bold transition-colors ${
                            form.is_certified_trainer === 'no'
                              ? 'bg-red-700 border-red-700 text-white'
                              : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          لا، لست مدربًا معتمدًا حاليًا
                        </button>
                      </div>
                    </div>

                    {form.is_certified_trainer === 'no' && (
                      <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-3 text-xs text-red-900">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                          <div className="space-y-1 leading-relaxed">
                            <p className="font-bold">عذرًا، الانضمام إلى «لجنة التدريب» مقتصر على المدربين المعتمدين فقط.</p>
                            <p>يمكنك التسجيل مباشرة في <strong>لجنة التدريب والتثقيف</strong> للمشاركة في إعداد الحقائب والتنظيم التوعوي وبناء المهارات التدريبية.</p>
                          </div>
                        </div>
                        {trainingEduCommittee && (
                          <button
                            type="button"
                            onClick={() =>
                              setForm((f) => ({
                                ...f,
                                preferred_committee_id: String(trainingEduCommittee.id),
                                is_certified_trainer: '',
                                wants_training_team: false
                              }))
                            }
                            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold inline-flex items-center gap-1.5"
                          >
                            التحويل مباشرة إلى لجنة التدريب والتثقيف
                          </button>
                        )}
                      </div>
                    )}

                    {form.is_certified_trainer === 'yes' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white border border-blue-200 rounded-xl p-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-800 mb-1">
                            مجال التخصص التدريبي <span className="text-red-500">*</span>
                          </label>
                          <input
                            required
                            list="sdg-training-specializations"
                            value={form.training_specialization}
                            onChange={(e) => setForm({ ...form, training_specialization: e.target.value })}
                            placeholder="مثال: الأمن السيبراني، الذكاء الاصطناعي، TOT..."
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-800 mb-1">
                            سنوات الخبرة التدريبية <span className="text-red-500">*</span>
                          </label>
                          <input
                            required
                            list="sdg-training-experience-years"
                            value={form.training_experience_years}
                            onChange={(e) => setForm({ ...form, training_experience_years: e.target.value })}
                            placeholder="مثال: 3 - 5 سنوات"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-800 mb-1">
                            جهة اعتماد المدرب <span className="text-red-500">*</span>
                          </label>
                          <input
                            required
                            value={form.cert_issuer}
                            onChange={(e) => setForm((f) => ({ ...f, cert_issuer: e.target.value }))}
                            placeholder="اسم الجهة أو الأكاديمية المعتمدة..."
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-800 mb-1">
                            رقم شهادة الاعتماد <span className="text-red-500">*</span>
                          </label>
                          <input
                            required
                            value={form.cert_number}
                            onChange={(e) => setForm((f) => ({ ...f, cert_number: e.target.value }))}
                            placeholder="الرقم المرجعي للشهادة..."
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <SmartFileUploader
                            label="صورة أو ملف PDF لشهادة اعتماد المدرب"
                            hint="يتم حفظ الشهادة بأمان لمراجعتها واعتمادها من الإدارة."
                            accept="image_or_pdf"
                            required
                            value={form.trainer_certificate_url}
                            uploadUrl="/api/public/upload-application-file?kind=trainer_cert"
                            onUploaded={(url) => setForm((f) => ({ ...f, trainer_certificate_url: url }))}
                            onRemove={() => setForm((f) => ({ ...f, trainer_certificate_url: '' }))}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('6. هل لديك خبرة سابقة في المجال المختار؟ اشرح.', '6. Do you have prior experience in the chosen field? Explain.')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.experiences}
                    onChange={(e) => setForm({ ...form, experiences: e.target.value })}
                    placeholder={t('اذكر خبراتك أو أعمالك السابقة أو اكتب (لا توجد خبرة سابقة وأرغب في التعلم)...', 'Describe previous experience or state none if beginner...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('7. ما المهارات التي تستطيع إضافتها للمبادرة؟', '7. What skills can you contribute to the initiative?')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.skills}
                    onChange={(e) => setForm({ ...form, skills: e.target.value })}
                    placeholder={t('مهارات تقنية، تصميم، كتابة محتوى، تواصل، تنظيم فعاليات...', 'Technical, design, communication, event planning...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('8. هل تستطيع الالتزام بالمهام والمواعيد؟', '8. Can you commit to tasks and deadlines?')} <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={form.commitment_level}
                    onChange={(e) => setForm({ ...form, commitment_level: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="نعم، ألتزم تمامًا بالمهام والمواعيد">{t('نعم، ألتزم تمامًا بالمهام والمواعيد', 'Yes, fully committed')}</option>
                    <option value="نعم، مع التنسيق المسبق حول أوقات الدراسة أو العمل">{t('نعم، مع التنسيق المسبق حول أوقات الدراسة أو العمل', 'Yes, with advance scheduling around study/work')}</option>
                    <option value="ألتزم وفق طبيعة المهام المتاحة">{t('ألتزم وفق طبيعة المهام المتاحة', 'Depends on task scope')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('9. كم ساعة تستطيع تخصيصها أسبوعيًا؟', '9. How many hours per week can you dedicate?')} <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={form.availability}
                    onChange={(e) => setForm({ ...form, availability: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="أقل من 5 ساعات أسبوعيًا">{t('أقل من 5 ساعات أسبوعيًا', 'Less than 5 hours/week')}</option>
                    <option value="5 - 10 ساعات أسبوعيًا">{t('5 - 10 ساعات أسبوعيًا', '5 - 10 hours/week')}</option>
                    <option value="10 - 15 ساعة أسبوعيًا">{t('10 - 15 ساعة أسبوعيًا', '10 - 15 hours/week')}</option>
                    <option value="أكثر من 15 ساعة أسبوعيًا">{t('أكثر من 15 ساعة أسبوعيًا', 'More than 15 hours/week')}</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('10. هل شاركت في مبادرات أو كيانات أخرى؟', '10. Have you participated in other initiatives or organizations?')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={form.previous_initiatives}
                    onChange={(e) => setForm({ ...form, previous_initiatives: e.target.value })}
                    placeholder={t('اذكر أسماء الكيانات أو الأنشطة الطلابية ودورك بها، أو اكتب (لا، هذه أول مشاركة)...', 'List any student clubs/volunteering roles or write None...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('11. كيف تتعامل مع اختلاف وجهات النظر؟', '11. How do you handle differing opinions?')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.conflict_handling}
                    onChange={(e) => setForm({ ...form, conflict_handling: e.target.value })}
                    placeholder={t('اشرح أسلوبك في النقاش والعمل الجماعي وحل الخلافات...', 'Explain your approach to teamwork and constructive disagreement...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('12. ما الذي يميزك عن بقية المتقدمين؟', '12. What distinguishes you from other applicants?')} <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={form.distinctive_qualities}
                    onChange={(e) => setForm({ ...form, distinctive_qualities: e.target.value })}
                    placeholder={t('اذكر أبرز نقاط القوة والشغف والمسؤولية التي تضيفها للفريق...', 'Highlight your key strengths and unique value...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('13. هل لديك استفسار أو إضافة؟ (اختياري)', '13. Any questions or additional notes? (Optional)')}
                  </label>
                  <textarea
                    rows={2}
                    value={form.inquiries_notes}
                    onChange={(e) => setForm({ ...form, inquiries_notes: e.target.value })}
                    placeholder={t('اكتب أي استفسار أو ملاحظة إضافية لفريق القبول...', 'Write any question or additional note...')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <SmartFileUploader
                    label={t('السيرة الذاتية (PDF اختياري)', 'CV / Resume (Optional PDF)')}
                    accept="image_or_pdf"
                    value={form.cv_url}
                    uploadUrl="/api/public/upload-application-file"
                    onUploaded={(url) => setForm((f) => ({ ...f, cv_url: url }))}
                    onRemove={() => setForm((f) => ({ ...f, cv_url: '' }))}
                  />
                </div>
              </div>
            </div>

            {/* Section 4 (Optional): Training & Qualification */}
            {!isTrainingCommittee && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <h2 className="text-lg font-bold text-slate-950 font-display flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-blue-700" aria-hidden="true" />
                  <span>{t('4. قسم التدريب والتأهيل (اختياري)', '4. Training & Qualification (Optional)')}</span>
                </h2>
                <span className="text-[11px] font-semibold text-slate-600">
                  {t('للراغبين في الانضمام لفريق التدريب', 'For Training Team Applicants')}
                </span>
              </div>

              <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-50 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={form.wants_training_team}
                  onChange={(e) => setForm((f) => ({ ...f, wants_training_team: e.target.checked }))}
                  className="mt-1 w-4 h-4 accent-blue-700 rounded"
                />
                <div className="space-y-1">
                  <span className="block text-sm font-bold text-slate-950">
                    {t('أرغب في التقديم للانضمام إلى فريق التدريب والتأهيل بالمبادرة', 'I would like to apply to join the initiative Training Team')}
                  </span>
                  <span className="block text-xs text-slate-600 leading-relaxed">
                    {t('هذا المسار اختياري تمامًا؛ إذا كنت تتقدم للعضوية العامة فقط يمكنك تخطي هذا القسم.', 'This track is completely optional; standard applicants may skip this section.')}
                  </span>
                </div>
              </label>

              {form.wants_training_team && (
                <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 space-y-5">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 leading-relaxed flex items-start gap-2.5">
                    <Award className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-bold">
                        {t('شروط الانضمام لفريق التدريب:', 'Training Team Requirements:')}
                      </p>
                      <p>
                        {t(
                          'يشترط للمتقدم للعمل كمدرب أن يكون حاصلًا على شهادة اعتماد مدرب معتمد (Certified Trainer) من جهة تدريبية معترف بها. ولا يُسمح باعتماد المتقدم كمدرب قبل مراجعة الشهادة والتحقق منها رسميًا من الإدارة.',
                          'Applicants wishing to serve as trainers must hold a Certified Trainer certificate from a recognized training organization. Trainer status is only granted after Administrative review and verification.'
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <SmartFileUploader
                        label={t('شهادة اعتماد المدرب (Certified Trainer — PDF أو صورة)', 'Certified Trainer Certificate (PDF or Image)')}
                        accept="image_or_pdf"
                        required
                        value={form.trainer_certificate_url}
                        uploadUrl="/api/public/upload-application-file?kind=trainer_cert"
                        onUploaded={(url) => setForm((f) => ({ ...f, trainer_certificate_url: url }))}
                        onRemove={() => setForm((f) => ({ ...f, trainer_certificate_url: '' }))}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t('مجال التدريب والتخصص', 'Training Field & Specialization')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        required={form.wants_training_team}
                        list="sdg-training-specializations"
                        value={form.training_specialization}
                        onChange={(e) => setForm({ ...form, training_specialization: e.target.value })}
                        placeholder={t('مثال: الأمن السيبراني، التوعية الرقمية، الذكاء الاصطناعي...', 'e.g., Cybersecurity, Digital Literacy, AI...')}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                      <datalist id="sdg-training-specializations">
                        <option value="الأمن السيبراني وحماية البيانات" />
                        <option value="التوعية الرقمية وحماية النشء" />
                        <option value="الذكاء الاصطناعي والتقنيات الحديثة" />
                        <option value="البرمجة وتطوير التطبيقات" />
                        <option value="المهارات القيادية والتنمية البشرية" />
                        <option value="الإعلام الرقمي وصناعة المحتوى" />
                        <option value="تدريب المدربين (TOT)" />
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t('سنوات الخبرة التدريبية', 'Years of Training Experience')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        required={form.wants_training_team}
                        list="sdg-training-experience-years"
                        value={form.training_experience_years}
                        onChange={(e) => setForm({ ...form, training_experience_years: e.target.value })}
                        placeholder={t('مثال: 3 سنوات / أكثر من 5 سنوات', 'e.g., 3 years')}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                      <datalist id="sdg-training-experience-years">
                        <option value="أقل من سنة" />
                        <option value="1 - 2 سنة" />
                        <option value="3 - 5 سنوات" />
                        <option value="أكثر من 5 سنوات" />
                      </datalist>
                    </div>
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Section 5 (Optional): Administrative Structure (Deputies - Assistants) */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <h2 className="text-lg font-bold text-slate-950 font-display flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-blue-700" aria-hidden="true" />
                  <span>{t('5. قسم الهيكل الإداري (نواب – مساعدين) (اختياري)', '5. Administrative Structure (Deputies & Assistants) (Optional)')}</span>
                </h2>
                <span className="text-[11px] font-semibold text-slate-600">
                  {t('للمناصب الإدارية والقيادية', 'For Administrative Roles')}
                </span>
              </div>

              <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-50 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={form.wants_admin_role}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm((f) => ({
                      ...f,
                      wants_admin_role: checked,
                      requested_admin_governorate: checked && !f.requested_admin_governorate ? f.governorate : f.requested_admin_governorate
                    }));
                  }}
                  className="mt-1 w-4 h-4 accent-blue-700 rounded"
                />
                <div className="space-y-1">
                  <span className="block text-sm font-bold text-slate-950">
                    {t('أرغب في التقديم لتولي مسؤولية إدارية ضمن الهيكل الإداري للمبادرة', 'I would like to apply for an administrative role within the initiative')}
                  </span>
                  <span className="block text-xs text-slate-600 leading-relaxed">
                    {t(
                      'يشمل: نائب رئيس المبادرة، مساعد رئيس المبادرة، نواب ومساعدو مسؤولي الإدارات، ومسؤولون ونواب ومساعدون على مستوى المحافظات عند الحاجة (اختياري).',
                      'Includes Deputy/Assistant President, Deputy/Assistant Department Heads, and Governorate Coordinators/Deputies/Assistants (Optional).'
                    )}
                  </span>
                </div>
              </label>

              {form.wants_admin_role && (
                <div className="rounded-2xl border border-slate-300 bg-slate-50/70 p-5 space-y-5">
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs sm:text-sm text-blue-950 leading-relaxed flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>
                      {t(
                        'تنويه تنظيمي: لا يتم منح أي منصب إداري تلقائيًا عند تسجيل الاستمارة، ويُعرض طلبك على الإدارة العليا للمراجعة والاعتماد وتحديد الصفة الإدارية النهائية.',
                        'Governance Notice: No administrative role is granted automatically upon registration; requests are evaluated and approved solely by Upper Management.'
                      )}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t('المنصب الإداري المطلوب', 'Requested Administrative Role')} <span className="text-red-500">*</span>
                      </label>
                      <select
                        required={form.wants_admin_role}
                        value={form.requested_admin_role}
                        onChange={(e) => setForm({ ...form, requested_admin_role: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      >
                        <option value="">{t('-- اختر المنصب المطلوب --', '-- Select Role --')}</option>
                        {ADMIN_STRUCTURE_ROLES.map((role) => (
                          <option key={role} value={role}>{role}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t('الإدارة أو القسم المراد العمل به', 'Target Department / Unit')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        required={form.wants_admin_role}
                        list="sdg-admin-departments"
                        value={form.requested_admin_department}
                        onChange={(e) => setForm({ ...form, requested_admin_department: e.target.value })}
                        placeholder={t('اختر أو اكتب الإدارة / القسم...', 'Department or committee...')}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                      <datalist id="sdg-admin-departments">
                        <option value="القيادة والإدارة التنفيذية للمبادرة" />
                        <option value="إدارة التدريب والتأهيل" />
                        <option value="إدارة اللجان والمحافظات" />
                        <option value="إدارة التنظيم والفعاليات" />
                        <option value="إدارة الموارد البشرية وشؤون الأعضاء" />
                        <option value="إدارة الإعلام والعلاقات العامة" />
                        <option value="إدارة الأمن السيبراني والتقنية" />
                        {committees.map((c) => (
                          <option key={c.id} value={c.name_ar} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t('المحافظة', 'Governorate')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        required={form.wants_admin_role}
                        list="sdg-admin-governorates"
                        value={form.requested_admin_governorate}
                        onChange={(e) => setForm({ ...form, requested_admin_governorate: e.target.value })}
                        placeholder={t('اختر المحافظة...', 'Select governorate...')}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                      <datalist id="sdg-admin-governorates">
                        <option value="القيادة المركزية (على مستوى الجمهورية)" />
                        {EGYPT_GOVERNORATES_LIST.map((gov) => (
                          <option key={gov} value={gov} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t('الخبرات الإدارية والقيادية', 'Administrative & Leadership Experience')} <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        rows={3}
                        required={form.wants_admin_role}
                        value={form.admin_leadership_experience}
                        onChange={(e) => setForm({ ...form, admin_leadership_experience: e.target.value })}
                        placeholder={t('اذكر المناصب والخبرات القيادية أو التنسيق الإداري في كيانات أو فرق عمل سابقة...', 'Describe previous administrative or leadership roles...')}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t('نبذة عن المهارات والقدرات', 'Skills & Capabilities Summary')} <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        rows={3}
                        required={form.wants_admin_role}
                        value={form.admin_skills_summary}
                        onChange={(e) => setForm({ ...form, admin_skills_summary: e.target.value })}
                        placeholder={t('الإدارة التنظيمية، التخطيط الاستراتيجي، قيادة الفرق، حل المشكلات...', 'Team leadership, coordination, strategic planning...')}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t('سبب الرغبة في تولي المنصب', 'Motivation for Requesting the Role')} <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        rows={3}
                        required={form.wants_admin_role}
                        value={form.admin_role_motivation}
                        onChange={(e) => setForm({ ...form, admin_role_motivation: e.target.value })}
                        placeholder={t('اشرح رؤيتك وما الذي تسعى لتحقيقه وتطويره داخل المبادرة من خلال هذا المنصب...', 'Explain your vision and goals for this role...')}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Section 6: Admin-Managed Dynamic Join Questions */}
            {joinQuestions.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-slate-950 font-display border-b border-slate-200 pb-2">
                  {t('6. أسئلة إضافية', '6. Additional Questions')}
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
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                          />
                        ) : q.field_type === 'select' ? (
                          <select
                            required={Boolean(q.is_required)}
                            value={val}
                            onChange={(e) => setCustomAnswers({ ...customAnswers, [qKey]: e.target.value })}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                          >
                            <option value="">{t('-- اختر إجابة --', '-- Select --')}</option>
                            {opts.map((opt, idx) => (
                              <option key={idx} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : q.field_type === 'yes_no' ? (
                          <select
                            required={Boolean(q.is_required)}
                            value={val}
                            onChange={(e) => setCustomAnswers({ ...customAnswers, [qKey]: e.target.value })}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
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
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <button
                type="submit"
                disabled={submitting || (isTrainingCommittee && form.is_certified_trainer === 'no')}
                className="w-full sm:w-auto px-8 py-3 text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-50"
                style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}
              >
                {submitting ? t('جارٍ إرسال الطلب وإصدار الكارنيه...', 'Submitting...') : t('إرسال طلب العضوية وإصدار الكارنيه', 'Submit Application & Get Card')}
              </button>
              {isTrainingCommittee && form.is_certified_trainer === 'no' && (
                <p className="text-xs font-semibold text-red-700">
                  {t(
                    'يرجى اختيار «التحويل مباشرة إلى لجنة التدريب والتثقيف» أعلاه للمتابعة وإرسال الطلب.',
                    'Please click Switch to Training & Education Committee above to proceed.'
                  )}
                </p>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export const PartnersPage: React.FC = () => {
  const { t } = useApp();
  const [partners, setPartners] = useState<PartnerItem[]>([]);

  useEffect(() => {
    fetch('/api/public/partners')
      .then((r) => r.json())
      .then((d) => setPartners(Array.isArray(d) ? d : []));
  }, []);

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-slate-950 text-white py-14" style={{ backgroundColor: 'var(--sdg-navy, #0a192f)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-xs font-semibold text-cyan-400">{t('الجهات الرسمية والداعمة', 'Official Umbrella & Partners')}</p>
          <h1 className="text-3xl sm:text-4xl font-bold font-display">{t('شركاء المبادرة والداعمون', 'Partners & Supporters')}</h1>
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
              {siteUrl && (
                <a
                  href={siteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('outbound_click', { label: `partner:${p.name_ar}`, url: siteUrl })}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors"
                >
                  <span>{t('زيارة الموقع الرسمي', 'Official Website')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { settings, t } = useApp();
  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: '', message: '' });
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
      trackEvent('generate_lead', { form_type: 'contact' });
      setSent(data.message);
      setForm({ name: '', email: '', phone: '', subject: '', message: '' });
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
                <span>Facebook — جيل رقمي آمن</span>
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
      </div>
    </div>
  );
};
