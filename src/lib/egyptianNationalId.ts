export const EGYPTIAN_GOVERNORATES: Record<string, string> = {
  '01': 'القاهرة',
  '02': 'الإسكندرية',
  '03': 'بورسعيد',
  '04': 'السويس',
  '11': 'دمياط',
  '12': 'الدقهلية',
  '13': 'الشرقية',
  '14': 'القليوبية',
  '15': 'كفر الشيخ',
  '16': 'الغربية',
  '17': 'المنوفية',
  '18': 'البحيرة',
  '19': 'الإسماعيلية',
  '21': 'الجيزة',
  '22': 'بني سويف',
  '23': 'الفيوم',
  '24': 'المنيا',
  '25': 'أسيوط',
  '26': 'سوهاج',
  '27': 'قنا',
  '28': 'أسوان',
  '29': 'الأقصر',
  '31': 'البحر الأحمر',
  '32': 'الوادي الجديد',
  '33': 'مطروح',
  '34': 'شمال سيناء',
  '35': 'جنوب سيناء',
  '88': 'خارج الجمهورية'
};

const AR_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر'
];

export interface ParsedEgyptianNationalId {
  clean: string;
  isValid: boolean;
  errorAr: string;
  birthDateISO: string;
  birthDateAr: string;
  gender: 'ذكر' | 'أنثى' | '';
  age: number | null;
  governorateCode: string;
  governorate: string;
}

export function normalizeArabicDigits(raw: string): string {
  return String(raw || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function parseEgyptianNationalId(raw: string): ParsedEgyptianNationalId {
  const clean = normalizeArabicDigits(raw).replace(/\D/g, '').slice(0, 14);

  if (clean.length < 14) {
    return {
      clean,
      isValid: false,
      errorAr: clean.length > 0 ? 'يجب أن يتكون الرقم القومي من 14 رقمًا' : '',
      birthDateISO: '',
      birthDateAr: '',
      gender: '',
      age: null,
      governorateCode: '',
      governorate: ''
    };
  }

  if (!/^[23]\d{13}$/.test(clean)) {
    return {
      clean,
      isValid: false,
      errorAr: 'الرقم القومي المصري يجب أن يبدأ بـ 2 أو 3 ويتكون من 14 رقمًا',
      birthDateISO: '',
      birthDateAr: '',
      gender: '',
      age: null,
      governorateCode: '',
      governorate: ''
    };
  }

  const century = clean[0] === '2' ? 1900 : 2000;
  const year = century + Number(clean.slice(1, 3));
  const month = Number(clean.slice(3, 5));
  const day = Number(clean.slice(5, 7));
  const governorateCode = clean.slice(7, 9);
  const governorate = EGYPTIAN_GOVERNORATES[governorateCode] || '';

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return {
      clean,
      isValid: false,
      errorAr: 'تاريخ الميلاد داخل الرقم القومي غير صحيح',
      birthDateISO: '',
      birthDateAr: '',
      gender: '',
      age: null,
      governorateCode,
      governorate
    };
  }

  const dt = new Date(Date.UTC(year, month - 1, day));
  const now = new Date();
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day ||
    dt.getTime() > now.getTime()
  ) {
    return {
      clean,
      isValid: false,
      errorAr: 'تاريخ الميلاد داخل الرقم القومي غير صالح',
      birthDateISO: '',
      birthDateAr: '',
      gender: '',
      age: null,
      governorateCode,
      governorate
    };
  }

  if (!governorate) {
    return {
      clean,
      isValid: false,
      errorAr: `كود المحافظة (${governorateCode}) غير مسجل ضمن أكواد المحافظات المصرية`,
      birthDateISO: '',
      birthDateAr: '',
      gender: '',
      age: null,
      governorateCode,
      governorate: ''
    };
  }

  const genderDigit = Number(clean[12]);
  const gender: 'ذكر' | 'أنثى' = genderDigit % 2 === 1 ? 'ذكر' : 'أنثى';
  const birthDateISO = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const birthDateAr = `${day} ${AR_MONTHS[month - 1]} ${year}`;

  let age = now.getFullYear() - year;
  const monthDiff = now.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < day)) {
    age--;
  }

  return {
    clean,
    isValid: true,
    errorAr: '',
    birthDateISO,
    birthDateAr,
    gender,
    age: Math.max(0, age),
    governorateCode,
    governorate
  };
}

export const NATIONAL_ID_FORMAT_OK_AR = 'تم التحقق من صحة تكوين الرقم القومي بنجاح';
export const NATIONAL_ID_FORMAT_OK_EN = 'National ID format validated successfully';

export const NATIONAL_ID_GOV_DISCLAIMER_AR =
  'تم التحقق من صيغة الرقم القومي واستخراج بياناته – لم يتم التحقق من الهوية حكوميًا';
export const NATIONAL_ID_GOV_DISCLAIMER_EN =
  'National ID format verified and data extracted — identity has not been government-verified';

export const EGYPTIAN_GOVERNORATES_EN: Record<string, string> = {
  '01': 'Cairo',
  '02': 'Alexandria',
  '03': 'Port Said',
  '04': 'Suez',
  '11': 'Damietta',
  '12': 'Dakahlia',
  '13': 'Sharqia',
  '14': 'Qalyubia',
  '15': 'Kafr El Sheikh',
  '16': 'Gharbia',
  '17': 'Monufia',
  '18': 'Beheira',
  '19': 'Ismailia',
  '21': 'Giza',
  '22': 'Beni Suef',
  '23': 'Fayoum',
  '24': 'Minya',
  '25': 'Asyut',
  '26': 'Sohag',
  '27': 'Qena',
  '28': 'Aswan',
  '29': 'Luxor',
  '31': 'Red Sea',
  '32': 'New Valley',
  '33': 'Matrouh',
  '34': 'North Sinai',
  '35': 'South Sinai',
  '88': 'Outside Egypt'
};

export function maskEgyptianNationalId(raw: string): string {
  const clean = normalizeArabicDigits(raw).replace(/\D/g, '');
  if (!clean) return '';
  if (clean.length <= 5) return '*'.repeat(clean.length);
  return `${clean.slice(0, 3)}${'*'.repeat(Math.max(clean.length - 5, 4))}${clean.slice(-2)}`;
}

export interface NationalIdConflict {
  field: 'gender' | 'birth_date';
  messageAr: string;
  messageEn: string;
}

export function detectNationalIdConflicts(
  parsed: ParsedEgyptianNationalId,
  supplied: { gender?: string; birthDate?: string }
): NationalIdConflict[] {
  if (!parsed.isValid) return [];
  const conflicts: NationalIdConflict[] = [];

  const g = String(supplied.gender || '').trim().toLowerCase();
  if (g) {
    const normalizedGender =
      g === 'male' || g === 'm' || g === 'ذكر'
        ? 'ذكر'
        : g === 'female' || g === 'f' || g === 'أنثى' || g === 'انثى'
          ? 'أنثى'
          : '';
    if (normalizedGender && normalizedGender !== parsed.gender) {
      conflicts.push({
        field: 'gender',
        messageAr: `النوع المُدخل (${normalizedGender}) لا يتطابق مع النوع المستخرج من الرقم القومي (${parsed.gender}).`,
        messageEn: `Supplied gender does not match the gender extracted from the National ID.`
      });
    }
  }

  const bd = normalizeArabicDigits(String(supplied.birthDate || '').trim());
  if (bd && /^\d{4}-\d{2}-\d{2}$/.test(bd) && bd !== parsed.birthDateISO) {
    conflicts.push({
      field: 'birth_date',
      messageAr: `تاريخ الميلاد المُدخل (${bd}) لا يتطابق مع تاريخ الميلاد المستخرج من الرقم القومي (${parsed.birthDateISO}).`,
      messageEn: `Supplied birth date (${bd}) does not match the birth date extracted from the National ID (${parsed.birthDateISO}).`
    });
  }

  return conflicts;
}

export function getNationalIdErrorEn(clean: string, parsed: ParsedEgyptianNationalId): string {
  if (parsed.isValid) return '';
  if (clean.length === 0) return '';
  if (clean.length < 14) return 'National ID must be exactly 14 digits.';
  if (!/^[23]\d{13}$/.test(clean)) return 'Egyptian National ID must start with 2 or 3 and be 14 digits.';
  if (!parsed.governorate && parsed.governorateCode && !EGYPTIAN_GOVERNORATES[parsed.governorateCode]) {
    return `Governorate code (${parsed.governorateCode}) is not a valid Egyptian governorate code.`;
  }
  return 'Birth date embedded in the National ID is invalid.';
}

export function sanitizeDraftForStorage<T extends Record<string, unknown>>(draft: T): Partial<T> {
  const forbiddenKeys = new Set([
    'national_id_number',
    'nationalIdNumber',
    'password',
    'confirm_password',
    'confirmPassword',
    'national_id_front_url',
    'national_id_back_url',
    'nationalIdFrontUrl',
    'nationalIdBackUrl',
    'personal_photo_doc_id',
    'personal_photo_upload_token',
    'id_front_doc_id',
    'id_front_upload_token',
    'id_back_doc_id',
    'id_back_upload_token',
    'avatar_url'
  ]);
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(draft)) {
    if (!forbiddenKeys.has(key)) {
      safe[key] = value;
    }
  }
  return safe as Partial<T>;
}

export function isValidEgyptianPhone(raw: string): boolean {
  const clean = normalizeArabicDigits(raw).replace(/[\s\-()]/g, '');
  return /^(?:\+?20)?0?1[0125]\d{8}$/.test(clean);
}

