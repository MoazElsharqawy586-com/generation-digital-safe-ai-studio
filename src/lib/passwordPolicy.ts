export type PasswordStrengthLevel = 'weak' | 'medium' | 'strong' | 'very_strong';

export interface PasswordContext {
  nationalId?: string;
  phone?: string;
  email?: string;
}

export interface PasswordRuleResult {
  key: 'length' | 'upper' | 'lower' | 'digit' | 'special' | 'not_common' | 'no_personal_info';
  passed: boolean;
  labelAr: string;
  labelEn: string;
}

export interface PasswordEvaluation {
  valid: boolean;
  score: number; // 0..100
  level: PasswordStrengthLevel;
  labelAr: string;
  labelEn: string;
  rules: PasswordRuleResult[];
  errorsAr: string[];
  errorsEn: string[];
}

function normalizeArabicDigits(raw: string): string {
  return String(raw || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

const COMMON_WEAK_PASSWORDS = new Set([
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  '123456789012',
  'password',
  'password1',
  'password123',
  'password123!',
  'p@ssword',
  'p@ssword123',
  'p@ssw0rd',
  'qwerty',
  'qwerty123',
  'qwerty123!',
  'admin123',
  'admin123!',
  'administrator',
  'welcome123',
  'welcome123!',
  'letmein123',
  'iloveyou',
  'egypt123',
  'egypt123!',
  'cairo123',
  'cairo123!',
  'giza123456',
  'digital123',
  'safedigital',
  '000000000000',
  '111111111111',
  '999999999999',
  'abcdefghijkl',
  'aaaabbbbcccc',
  'abcd1234!@#$'
]);

const COMMON_PATTERNS = [
  /^(?:password|qwerty|admin|welcome|letmein|abc123|123456|egypt|cairo|sdg)/i,
  /(.)\1{4,}/
];

function containsPersonalInfo(password: string, context: PasswordContext): { blocked: boolean; reasonAr: string; reasonEn: string } {
  const lower = normalizeArabicDigits(password).toLowerCase();
  const digitsOnly = lower.replace(/\D/g, '');

  const nid = normalizeArabicDigits(String(context.nationalId || '')).replace(/\D/g, '');
  if (nid.length >= 6) {
    if (digitsOnly.includes(nid) || lower.includes(nid)) {
      return {
        blocked: true,
        reasonAr: 'لا يمكن أن تحتوي كلمة المرور على الرقم القومي.',
        reasonEn: 'Password cannot contain your National ID.'
      };
    }
    for (let i = 0; i <= nid.length - 6; i++) {
      const sub = nid.slice(i, i + 6);
      if (lower.includes(sub)) {
        return {
          blocked: true,
          reasonAr: 'لا يمكن أن تحتوي كلمة المرور على جزء واضح من الرقم القومي.',
          reasonEn: 'Password cannot contain a clear part of your National ID.'
        };
      }
    }
  }

  const phone = normalizeArabicDigits(String(context.phone || '')).replace(/\D/g, '');
  if (phone.length >= 7) {
    const tail7 = phone.slice(-7);
    const tail8 = phone.length >= 8 ? phone.slice(-8) : phone;
    if (lower.includes(phone) || digitsOnly.includes(tail8) || lower.includes(tail7)) {
      return {
        blocked: true,
        reasonAr: 'لا يمكن أن تحتوي كلمة المرور على رقم الهاتف.',
        reasonEn: 'Password cannot contain your phone number.'
      };
    }
  }

  const email = String(context.email || '').trim().toLowerCase();
  if (email.includes('@')) {
    if (lower.includes(email)) {
      return {
        blocked: true,
        reasonAr: 'لا يمكن أن تحتوي كلمة المرور على البريد الإلكتروني.',
        reasonEn: 'Password cannot contain your email address.'
      };
    }
    const localPart = (email.split('@')[0] || '').toLowerCase();
    const cleanedLocal = localPart.replace(/[^a-z0-9]/gi, '');
    const cleanedPassword = lower.replace(/[^a-z0-9]/gi, '');
    if (
      (localPart.length >= 4 && lower.includes(localPart)) ||
      (cleanedLocal.length >= 4 && (lower.includes(cleanedLocal) || cleanedPassword.includes(cleanedLocal)))
    ) {
      return {
        blocked: true,
        reasonAr: 'لا يمكن أن تحتوي كلمة المرور على اسم البريد الإلكتروني.',
        reasonEn: 'Password cannot contain your email username.'
      };
    }
  }

  return { blocked: false, reasonAr: '', reasonEn: '' };
}

function isCommonOrWeak(password: string): boolean {
  const lower = password.trim().toLowerCase();
  if (!lower) return true;
  if (COMMON_WEAK_PASSWORDS.has(lower)) return true;
  const alnum = lower.replace(/[^a-z0-9]/g, '');
  if (COMMON_WEAK_PASSWORDS.has(alnum)) return true;
  if (/^(password|qwerty|admin|welcome|letmein|123456|egypt|cairo)\d*[!@#$%^&*._-]*$/i.test(lower)) {
    return true;
  }
  for (const re of COMMON_PATTERNS) {
    if (re.test(lower) && lower.length < 16) {
      if (/(.)\1{4,}/.test(lower)) return true;
      if (/^(?:password|qwerty|admin|welcome|letmein|abc123|123456)/i.test(lower)) return true;
    }
  }
  // Check long ascending/descending sequences like 123456 or abcdef
  if (/012345|123456|234567|345678|456789|567890|987654|876543|765432|abcdef|bcdefg|fedcba/i.test(lower)) {
    return true;
  }
  return false;
}

export function evaluatePasswordPolicy(password: string, context: PasswordContext = {}): PasswordEvaluation {
  const value = String(password || '');
  const hasLength = value.length >= 8;
  const hasUpper = /[A-Z]/.test(value);
  const hasLower = /[a-z]/.test(value);
  const hasDigit = /\d/.test(value);
  const hasSpecial = /[!@#$%^&*()_\-+=[\]{};:'",.<>?/\\|`~]/.test(value);
  const notCommon = value.length > 0 && !isCommonOrWeak(value);
  const personalCheck = value.length > 0 ? containsPersonalInfo(value, context) : { blocked: false, reasonAr: '', reasonEn: '' };
  const noPersonalInfo = value.length > 0 && !personalCheck.blocked;

  const rules: PasswordRuleResult[] = [
    {
      key: 'length',
      passed: hasLength,
      labelAr: '8 أحرف على الأقل',
      labelEn: 'At least 8 characters'
    },
    {
      key: 'upper',
      passed: hasUpper,
      labelAr: 'حرف إنجليزي كبير واحد على الأقل (A-Z)',
      labelEn: 'At least one uppercase letter (A-Z)'
    },
    {
      key: 'lower',
      passed: hasLower,
      labelAr: 'حرف إنجليزي صغير واحد على الأقل (a-z)',
      labelEn: 'At least one lowercase letter (a-z)'
    },
    {
      key: 'digit',
      passed: hasDigit,
      labelAr: 'رقم واحد على الأقل (0-9)',
      labelEn: 'At least one number (0-9)'
    },
    {
      key: 'special',
      passed: hasSpecial,
      labelAr: 'رمز خاص واحد على الأقل (! @ # $ % ...)',
      labelEn: 'At least one special symbol (! @ # $ % ...)'
    },
    {
      key: 'not_common',
      passed: notCommon,
      labelAr: 'غير شائعة ولا تحتوي على تسلسل سهل',
      labelEn: 'Not a common or predictable password'
    },
    {
      key: 'no_personal_info',
      passed: noPersonalInfo,
      labelAr: 'لا تحتوي على الرقم القومي أو الهاتف أو البريد الإلكتروني',
      labelEn: 'Does not contain National ID, phone, or email'
    }
  ];

  const passedCount = rules.filter((r) => r.passed).length;
  const allPassed = passedCount === rules.length;

  let score = 0;
  if (value.length > 0) {
    score = Math.round((passedCount / rules.length) * 80);
    if (value.length >= 14) score += 10;
    else if (value.length >= 12) score += 5;
    const uniqueChars = new Set(value).size;
    if (uniqueChars >= 10) score += 10;
    else if (uniqueChars >= 7) score += 5;
    if (!notCommon || personalCheck.blocked) {
      score = Math.min(score, 35);
    }
    score = Math.max(0, Math.min(100, score));
  }

  let level: PasswordStrengthLevel = 'weak';
  let labelAr = 'ضعيفة';
  let labelEn = 'Weak';
  if (!allPassed) {
    if (score >= 55 && notCommon && !personalCheck.blocked) {
      level = 'medium';
      labelAr = 'متوسطة';
      labelEn = 'Medium';
    } else {
      level = 'weak';
      labelAr = 'ضعيفة';
      labelEn = 'Weak';
    }
  } else if (value.length >= 14 || score >= 90) {
    level = 'very_strong';
    labelAr = 'قوية جدًا';
    labelEn = 'Very Strong';
  } else {
    level = 'strong';
    labelAr = 'قوية';
    labelEn = 'Strong';
  }

  const errorsAr: string[] = [];
  const errorsEn: string[] = [];
  if (!hasLength) {
    errorsAr.push('كلمة المرور يجب ألا تقل عن 8 أحرف.');
    errorsEn.push('Password must be at least 8 characters long.');
  }
  if (!hasUpper) {
    errorsAr.push('يجب أن تحتوي على حرف إنجليزي كبير واحد على الأقل.');
    errorsEn.push('Must include at least one uppercase letter.');
  }
  if (!hasLower) {
    errorsAr.push('يجب أن تحتوي على حرف إنجليزي صغير واحد على الأقل.');
    errorsEn.push('Must include at least one lowercase letter.');
  }
  if (!hasDigit) {
    errorsAr.push('يجب أن تحتوي على رقم واحد على الأقل.');
    errorsEn.push('Must include at least one digit.');
  }
  if (!hasSpecial) {
    errorsAr.push('يجب أن تحتوي على رمز خاص واحد على الأقل مثل @ أو # أو !.');
    errorsEn.push('Must include at least one special symbol like @, #, or !.');
  }
  if (!notCommon) {
    errorsAr.push('كلمة المرور شائعة أو ضعيفة جدًا، يرجى اختيار كلمة أكثر أمانًا.');
    errorsEn.push('Password is too common or predictable.');
  }
  if (personalCheck.blocked) {
    errorsAr.push(personalCheck.reasonAr);
    errorsEn.push(personalCheck.reasonEn);
  }

  return {
    valid: allPassed,
    score,
    level,
    labelAr,
    labelEn,
    rules,
    errorsAr,
    errorsEn
  };
}
