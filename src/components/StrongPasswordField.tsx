import { useMemo, useState } from 'react';
import { Check, Eye, EyeOff, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { evaluatePasswordPolicy, type PasswordContext } from '../lib/passwordPolicy';

interface StrongPasswordFieldProps {
  password: string;
  confirmPassword: string;
  onPasswordChange: (val: string) => void;
  onConfirmPasswordChange: (val: string) => void;
  context?: PasswordContext;
  lang?: 'ar' | 'en';
  required?: boolean;
  passwordLabel?: string;
  confirmLabel?: string;
  idPrefix?: string;
}

export function StrongPasswordField({
  password,
  confirmPassword,
  onPasswordChange,
  onConfirmPasswordChange,
  context,
  lang = 'ar',
  required = true,
  passwordLabel,
  confirmLabel,
  idPrefix = 'pw'
}: StrongPasswordFieldProps) {
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const isAr = lang === 'ar';

  const evalResult = useMemo(
    () => evaluatePasswordPolicy(password, context || {}),
    [password, context?.nationalId, context?.phone, context?.email]
  );

  const hasConfirm = confirmPassword.length > 0;
  const passwordsMatch = hasConfirm && password === confirmPassword;

  const strengthColorClass =
    evalResult.level === 'very_strong'
      ? 'bg-emerald-600'
      : evalResult.level === 'strong'
        ? 'bg-[#13A89E]'
        : evalResult.level === 'medium'
          ? 'bg-sky-500'
          : 'bg-rose-500';

  const strengthBadgeClass =
    evalResult.level === 'very_strong'
      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
      : evalResult.level === 'strong'
        ? 'text-[#0E877F] bg-[#13A89E]/10 border-[#13A89E]/30'
        : evalResult.level === 'medium'
          ? 'text-sky-800 bg-sky-50 border-sky-200'
          : 'text-rose-700 bg-rose-50 border-rose-200';

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 md:p-5">
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <div className="flex items-center gap-2 text-[#0B2545] font-extrabold text-sm">
          {evalResult.valid ? (
            <ShieldCheck className="w-4 h-4 text-[#13A89E]" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-[#0B2545]" />
          )}
          <span>{isAr ? 'إنشاء كلمة مرور قوية لحسابك' : 'Create a Strong Account Password'}</span>
        </div>
        {password.length > 0 && (
          <span className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full border ${strengthBadgeClass}`}>
            {isAr ? `القوة: ${evalResult.labelAr}` : `Strength: ${evalResult.labelEn}`}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 space-y-3.5">
          <div>
            <label htmlFor={`${idPrefix}-input`} className="block text-sm font-bold text-[#0B2545] mb-1.5">
              {passwordLabel || (isAr ? 'كلمة المرور' : 'Password')}
              {required && <span className="text-rose-600 mr-1">*</span>}
            </label>
            <div className="relative">
              <input
                id={`${idPrefix}-input`}
                type={showPw ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                required={required}
                value={password}
                onChange={(e) => onPasswordChange(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 pe-11 text-sm text-[#0B2545] font-mono outline-none focus:border-[#13A89E] focus:ring-2 focus:ring-[#13A89E]/20 transition"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                aria-label={isAr ? (showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور') : showPw ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 end-0 px-3 flex items-center text-slate-500 hover:text-[#0B2545] transition"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Live strength bar */}
            <div className="mt-2">
              <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${password.length ? strengthColorClass : 'bg-transparent'}`}
                  style={{ width: `${password.length ? Math.max(12, evalResult.score) : 0}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mt-1">
                <span>{isAr ? 'ضعيفة' : 'Weak'}</span>
                <span>{isAr ? 'متوسطة' : 'Medium'}</span>
                <span>{isAr ? 'قوية' : 'Strong'}</span>
                <span>{isAr ? 'قوية جدًا' : 'Very Strong'}</span>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor={`${idPrefix}-confirm`} className="block text-sm font-bold text-[#0B2545] mb-1.5">
              {confirmLabel || (isAr ? 'تأكيد كلمة المرور' : 'Confirm Password')}
              {required && <span className="text-rose-600 mr-1">*</span>}
            </label>
            <div className="relative">
              <input
                id={`${idPrefix}-confirm`}
                type={showConfirm ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                required={required}
                value={confirmPassword}
                onChange={(e) => onConfirmPasswordChange(e.target.value)}
                placeholder="••••••••••••"
                className={`w-full rounded-xl border bg-white px-4 py-3 pe-11 text-sm text-[#0B2545] font-mono outline-none transition ${
                  hasConfirm
                    ? passwordsMatch
                      ? 'border-emerald-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200'
                      : 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                    : 'border-slate-300 focus:border-[#13A89E] focus:ring-2 focus:ring-[#13A89E]/20'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((s) => !s)}
                aria-label={isAr ? (showConfirm ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور') : showConfirm ? 'Hide confirmation' : 'Show confirmation'}
                className="absolute inset-y-0 end-0 px-3 flex items-center text-slate-500 hover:text-[#0B2545] transition"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {hasConfirm && (
              <p className={`text-xs font-bold mt-1.5 flex items-center gap-1 ${passwordsMatch ? 'text-emerald-700' : 'text-rose-600'}`}>
                {passwordsMatch ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{isAr ? 'كلمتا المرور متطابقتان' : 'Passwords match'}</span>
                  </>
                ) : (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>{isAr ? 'كلمتا المرور غير متطابقتين' : 'Passwords do not match'}</span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Checklist beside the password field */}
        <div className="lg:col-span-5 rounded-xl bg-white border border-slate-200 p-3.5">
          <p className="text-xs font-extrabold text-[#0B2545] mb-2">
            {isAr ? 'شروط كلمة المرور الآمنة:' : 'Password Security Requirements:'}
          </p>
          <ul className="space-y-1.5">
            {evalResult.rules.map((rule) => (
              <li
                key={rule.key}
                className={`flex items-start gap-2 text-xs font-semibold transition-colors ${
                  rule.passed ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                <span
                  className={`mt-0.5 shrink-0 w-4 h-4 rounded-full flex items-center justify-center ${
                    rule.passed ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-400'
                  }`}
                >
                  {rule.passed ? <Check className="w-3 h-3" strokeWidth={3} /> : <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />}
                </span>
                <span>{isAr ? rule.labelAr : rule.labelEn}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
