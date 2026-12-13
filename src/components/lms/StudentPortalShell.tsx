import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  ClipboardCheck,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  Home,
  KeyRound,
  LogOut,
  Menu,
  Shield,
  User,
  UserCheck,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, extractApiError } from '../../lib/authFetch';
import { EGYPT_GOVERNORATES, type LmsTraineeProfile } from '../../lib/lmsTypes';

interface StudentPortalShellProps {
  activeKey:
    | 'home'
    | 'my-courses'
    | 'exams'
    | 'assignments'
    | 'notifications'
    | 'certificates'
    | 'profile'
    | 'course-detail';
  titleAr: string;
  titleEn?: string;
  subtitleAr?: string;
  subtitleEn?: string;
  actions?: React.ReactNode;
  children: (ctx: { trainee: LmsTraineeProfile | null; reloadProfile: () => void }) => React.ReactNode;
}

const TraineeAuthGate: React.FC<{ onSuccess: () => void }> = ({ onSuccess }) => {
  const { settings, t, lang, setLang, navigate, applyAuthSession } = useApp();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [qualification, setQualification] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [memberNumber, setMemberNumber] = useState('');

  // Reset state
  const [resetRequested, setResetRequested] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const logoUrl = settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch('/api/lms/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      if (!res.ok) {
        setError(await extractApiError(res, 'تعذر تسجيل الدخول'));
        return;
      }
      const data = await res.json();
      applyAuthSession(data.user, data.token);
      onSuccess();
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch('/api/lms/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          phone,
          governorate,
          qualification,
          job_title: jobTitle,
          specialization,
          member_number: memberNumber
        })
      });
      if (!res.ok) {
        setError(await extractApiError(res, 'تعذر إنشاء الحساب التدريبي'));
        return;
      }
      const data = await res.json();
      applyAuthSession(data.user, data.token);
      onSuccess();
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/api/lms/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'تعذر تسجيل طلب الاستعادة');
        return;
      }
      setResetRequested(true);
      setNotice(data.message || 'تم تسجيل الطلب.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/api/lms/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, token: resetToken, new_password: newPassword })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'تعذر تحديث كلمة المرور');
        return;
      }
      setNotice(data.message || 'تم تحديث كلمة المرور بنجاح.');
      setMode('login');
      setPassword('');
      setResetToken('');
      setNewPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col lg:flex-row" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {/* Brand Executive Panel */}
      <aside className="lg:w-[44%] bg-[#0a192f] text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-15 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, #38bdf8 0%, transparent 45%), radial-gradient(circle at 80% 85%, #1d4ed8 0%, transparent 50%)'
          }}
        />
        <div className="relative z-10 flex items-center justify-between">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="flex items-center gap-3"
          >
            <img
              src={logoUrl}
              alt="شعار مبادرة جيل رقمي آمن"
              className="w-11 h-11 rounded-xl bg-white p-0.5 object-contain border border-white/20"
            />
            <div>
              <p className="font-display font-bold text-base leading-tight">
                {t('مبادرة جيل رقمي آمن', 'Safe Digital Generation')}
              </p>
              <p className="text-[11px] text-sky-300 font-medium">
                {t('أكاديمية التدريب وبوابة المتدرب', 'Training Academy & Trainee Portal')}
              </p>
            </div>
          </a>
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            className="px-3 py-1.5 text-xs font-medium text-slate-200 border border-white/15 rounded-lg hover:bg-white/10 inline-flex items-center gap-1.5"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>
        </div>

        <div className="relative z-10 my-12 space-y-5 max-w-md">
          <p className="text-xs font-semibold tracking-wider text-sky-300 uppercase">
            {t('منصة التعليم الإلكتروني المعتمدة', 'Official E-Learning Platform')}
          </p>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold leading-tight text-white">
            {t('بوابة المتدرب لإدارة رحلتك التدريبية', 'Your Unified Trainee Portal')}
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            {t(
              'تابع برامجك التدريبية المقبولة، شاهد المحاضرات والدروس بالترتيب، سلّم التكليفات، خض الاختبارات الإلكترونية، وحمّل شهاداتك الموثقة برمز QR من مكان واحد.',
              'Access your enrolled programs, watch structured lessons, submit assignments, complete exams, and download QR-verified certificates in one portal.'
            )}
          </p>
          <div className="pt-4 border-t border-white/10 grid grid-cols-2 gap-4 text-xs text-slate-300">
            <div>
              <p className="font-bold text-white text-sm">{t('منهج منظم', 'Structured LMS')}</p>
              <p className="mt-0.5 text-slate-400">{t('وحدات ودروس وتتبع تقدم فوري', 'Modules, lessons & live progress')}</p>
            </div>
            <div>
              <p className="font-bold text-white text-sm">{t('ربط بالعضوية', 'Membership Sync')}</p>
              <p className="mt-0.5 text-slate-400">{t('دون إنشاء حسابات أو عضويات مكررة', 'Links existing initiative IDs cleanly')}</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-4 text-xs text-slate-300 border-t border-white/10 pt-5">
          <button type="button" onClick={() => navigate('/training')} className="hover:text-white underline-offset-4 hover:underline">
            {t('استعراض البرامج المتاحة', 'Browse Training Programs')}
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => navigate('/registration-status')} className="hover:text-white underline-offset-4 hover:underline">
            {t('الاستعلام عن طلب التحاق', 'Track Application')}
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => navigate('/verify-certificate')} className="hover:text-white underline-offset-4 hover:underline">
            {t('التحقق من شهادة', 'Verify Certificate')}
          </button>
        </div>
      </aside>

      {/* Auth Form Area */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setNotice('');
              }}
              className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                mode === 'login' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('تسجيل الدخول', 'Sign In')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setNotice('');
              }}
              className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                mode === 'register' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('إنشاء حساب متدرب', 'Create Account')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('forgot');
                setError('');
                setNotice('');
              }}
              className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                mode === 'forgot' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('استعادة كلمة المرور', 'Reset Password')}
            </button>
          </div>

          {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm">{error}</div>}
          {notice && <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs sm:text-sm leading-relaxed">{notice}</div>}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-xl font-display font-bold text-slate-950">{t('مرحباً بعودتك', 'Welcome Back')}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {t('سجّل الدخول ببريدك الإلكتروني للوصول إلى دوراتك وبرامجك.', 'Sign in with your email and password to access your portal.')}
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">{t('البريد الإلكتروني', 'Email Address')}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">{t('كلمة المرور', 'Password')}</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-[#0a192f] hover:bg-blue-900 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                {busy ? t('جارٍ الدخول...', 'Signing in...') : t('دخول إلى بوابة المتدرب', 'Enter Trainee Portal')}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h2 className="text-xl font-display font-bold text-slate-950">{t('إنشاء حساب تدريبي جديد', 'Create Trainee Account')}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {t(
                    'إذا كنت عضواً مسجلاً بالمبادرة، أدخل رقم عضويتك لربط حسابك مباشرة دون تكرار العضوية.',
                    'Existing initiative members may enter their membership number to link their account.'
                  )}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('الاسم الكامل *', 'Full Name *')}</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('البريد الإلكتروني *', 'Email *')}</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('رقم الهاتف *', 'Phone *')}</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('كلمة المرور (8 أحرف+) *', 'Password (8+ chars) *')}</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('رقم عضوية المبادرة (اختياري)', 'Member ID (optional)')}</label>
                  <input
                    type="text"
                    value={memberNumber}
                    onChange={(e) => setMemberNumber(e.target.value)}
                    placeholder="000001"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl font-mono-num focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('المحافظة', 'Governorate')}</label>
                  <select
                    value={governorate}
                    onChange={(e) => setGovernorate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-blue-700"
                  >
                    <option value="">{t('اختر المحافظة', 'Select')}</option>
                    {EGYPT_GOVERNORATES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('المؤهل الدراسي', 'Qualification')}</label>
                  <input
                    type="text"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('التخصص', 'Specialization')}</label>
                  <input
                    type="text"
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('الوظيفة / الدراسة', 'Role / Occupation')}</label>
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                {busy ? t('جارٍ إنشاء الحساب...', 'Creating account...') : t('إنشاء الحساب التدريبي', 'Create Trainee Account')}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <div className="space-y-4">
              <form onSubmit={handleForgot} className="space-y-3">
                <h2 className="text-lg font-display font-bold text-slate-950 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-blue-700" />
                  <span>{t('طلب استعادة كلمة المرور', 'Request Password Reset')}</span>
                </h2>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('البريد الإلكتروني المسجل', 'Registered email address')}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-[#0a192f] hover:bg-blue-900 text-white text-xs sm:text-sm font-semibold rounded-xl"
                >
                  {t('تسجيل طلب الاستعادة', 'Submit Reset Request')}
                </button>
              </form>

              <form onSubmit={handleReset} className="space-y-3 pt-4 border-t border-slate-200">
                <p className="text-xs font-semibold text-slate-700">
                  {resetRequested
                    ? t('أدخل رمز الاستعادة المؤقت الصادر من إدارة التدريب:', 'Enter your temporary reset code:')
                    : t('لديك رمز استعادة مؤقت بالفعل؟ عيّن كلمة مرور جديدة:', 'Already have a reset code? Set a new password:')}
                </p>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="RST-2026-XXXXXX"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl font-mono-num"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('كلمة المرور الجديدة (8 أحرف على الأقل)', 'New password (min 8 chars)')}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold rounded-xl"
                >
                  {t('تحديث كلمة المرور', 'Update Password')}
                </button>
              </form>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <button type="button" onClick={() => navigate('/')} className="hover:text-slate-900">
              {t('العودة للرئيسية', 'Back to Website')}
            </button>
            <button type="button" onClick={() => navigate('/admin/lms')} className="hover:text-blue-700">
              {t('دخول إدارة التدريب', 'LMS Admin')}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

export const StudentPortalShell: React.FC<StudentPortalShellProps> = ({
  activeKey,
  titleAr,
  titleEn,
  subtitleAr,
  subtitleEn,
  actions,
  children
}) => {
  const { user, authLoading, logout, navigate, settings, lang, setLang, t } = useApp();
  const [trainee, setTrainee] = useState<LmsTraineeProfile | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!user) {
      setTrainee(null);
      return;
    }
    let cancelled = false;
    apiFetch('/api/lms/student/dashboard')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.trainee) {
          setTrainee(data.trainee);
          setUnreadCount(Number(data.stats?.unreadNotifications || 0));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, reloadTick]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        {t('جارٍ التحقق من الجلسة...', 'Verifying session...')}
      </div>
    );
  }

  if (!user) {
    return <TraineeAuthGate onSuccess={() => setReloadTick((n) => n + 1)} />;
  }

  const logoUrl = settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
  const displayName = trainee?.full_name || user.name;
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p: string) => p[0])
    .join('');

  const navItems = [
    { key: 'home', label: t('الصفحة الرئيسية', 'Dashboard'), icon: Home, path: '/student-portal' },
    { key: 'my-courses', label: t('دوراتي', 'My Courses'), icon: BookOpen, path: '/student-portal/my-courses' },
    { key: 'catalog', label: t('البرامج التدريبية المتاحة', 'Available Programs'), icon: Compass, path: '/training' },
    { key: 'exams', label: t('الاختبارات', 'Exams'), icon: ClipboardCheck, path: '/student-portal/exams' },
    { key: 'assignments', label: t('التكليفات', 'Assignments'), icon: FileSpreadsheet, path: '/student-portal/assignments' },
    { key: 'notifications', label: t('الإعلانات والتنبيهات', 'Announcements & Alerts'), icon: Bell, path: '/student-portal/notifications', count: unreadCount },
    { key: 'certificates', label: t('الشهادات', 'Certificates'), icon: Award, path: '/student-portal/certificates' },
    { key: 'profile', label: t('الملف الشخصي', 'Profile'), icon: User, path: '/student-portal/profile' }
  ];

  const go = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  const SidebarBody = (
    <div className="flex flex-col h-full bg-[#0a192f] text-slate-200">
      {/* Brand */}
      <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
        <a
          href="/student-portal"
          onClick={(e) => {
            e.preventDefault();
            go('/student-portal');
          }}
          className="flex items-center gap-2.5 min-w-0"
        >
          <img
            src={logoUrl}
            alt="مبادرة جيل رقمي آمن"
            className="w-9 h-9 rounded-lg bg-white p-0.5 object-contain border border-white/15 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-display font-bold text-white truncate">{t('بوابة المتدرب', 'Trainee Portal')}</p>
            <p className="text-[11px] text-sky-300 truncate">{t('مبادرة جيل رقمي آمن', 'Safe Digital Generation')}</p>
          </div>
        </a>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg"
          aria-label="إغلاق القائمة"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Trainee Profile Summary */}
      <div className="px-5 py-4 border-b border-white/10 flex items-center gap-3">
        {trainee?.avatar_url ? (
          <img src={trainee.avatar_url} alt={displayName} className="w-11 h-11 rounded-full object-cover border border-sky-400/40 shrink-0" />
        ) : (
          <div className="w-11 h-11 rounded-full bg-blue-800/80 border border-sky-400/30 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
            {initials || 'م'}
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">{displayName}</p>
          <p className="text-[11px] text-sky-300 font-mono-num truncate">
            {trainee?.trainee_number || t('متدرب مسجل', 'Trainee')}
            {trainee?.member_number ? ` · #${trainee.member_number}` : ''}
          </p>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label={t('قائمة بوابة المتدرب', 'Trainee navigation')}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeKey === item.key || (activeKey === 'course-detail' && item.key === 'my-courses');
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => go(item.path)}
              className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors text-start ${
                isActive ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span className="text-[11px] font-mono-num font-bold text-sky-200">{item.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Role Shortcuts & Logout */}
      <div className="p-3 border-t border-white/10 space-y-1.5 shrink-0">
        {(trainee?.is_instructor || user.role === 'instructor') && (
          <button
            type="button"
            onClick={() => go('/instructor')}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-sky-200 hover:bg-white/8 rounded-lg"
          >
            <span className="flex items-center gap-2">
              <GraduationCap className="w-3.5 h-3.5" />
              <span>{t('بوابة المدرب', 'Instructor Portal')}</span>
            </span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}
        {user.adminRole && (
          <button
            type="button"
            onClick={() => go('/admin/lms')}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-sky-200 hover:bg-white/8 rounded-lg"
          >
            <span className="flex items-center gap-2">
              <Shield className="w-3.5 h-3.5" />
              <span>{t('لوحة إدارة التدريب (LMS)', 'LMS Admin Console')}</span>
            </span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}
        {trainee?.member_number && (
          <button
            type="button"
            onClick={() => go('/member')}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/8 rounded-lg"
          >
            <span className="flex items-center gap-2">
              <UserCheck className="w-3.5 h-3.5" />
              <span>{t('بطاقة العضوية', 'Membership Card')}</span>
            </span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => go('/')}
          className="w-full flex items-center justify-between px-3 py-2 text-xs text-slate-300 border border-white/10 hover:bg-white/8 rounded-lg"
        >
          <span>{t('الموقع الرسمي للمبادرة', 'Official Website')}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/10 rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t('تسجيل الخروج', 'Sign Out')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 sticky top-0 h-screen border-e border-slate-800">{SidebarBody}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{SidebarBody}</div>
          <button
            type="button"
            className="flex-1 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
            aria-label="إغلاق"
          />
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-display font-bold text-slate-950 truncate">
                {t(titleAr, titleEn || titleAr)}
              </h1>
              {(subtitleAr || subtitleEn) && (
                <p className="hidden sm:block text-xs text-slate-500 truncate">{t(subtitleAr || '', subtitleEn || subtitleAr || '')}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {actions}
            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:border-blue-500 rounded-lg inline-flex items-center gap-1"
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>
            <button
              type="button"
              onClick={() => go('/student-portal/notifications')}
              className="relative p-2 text-slate-700 border border-slate-200 hover:border-blue-500 rounded-lg"
              aria-label={t('التنبيهات', 'Notifications')}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 w-4 h-4 rounded-full bg-blue-700 text-white text-[10px] font-mono-num font-bold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => go('/student-portal/profile')}
              className="hidden md:flex items-center gap-2 ps-2 pe-3 py-1 rounded-lg border border-slate-200 hover:border-blue-500 transition-colors"
            >
              {trainee?.avatar_url ? (
                <img src={trainee.avatar_url} alt={displayName} className="w-7 h-7 rounded-full object-cover" />
              ) : (
                <span className="w-7 h-7 rounded-full bg-[#0a192f] text-white text-[11px] font-bold flex items-center justify-center">
                  {initials || 'م'}
                </span>
              )}
              <span className="text-xs font-semibold text-slate-800 max-w-[130px] truncate">{displayName}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children({ trainee, reloadProfile: () => setReloadTick((n) => n + 1) })}
        </main>
      </div>
    </div>
  );
};
