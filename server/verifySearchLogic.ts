export interface VerificationMatchFields {
  name?: string | null;
  codes?: Array<string | null | undefined>;
}

export interface RankedVerificationMatch<T> {
  record: T;
  score: number;
  matchType: 'exact_code' | 'exact_name' | 'partial_name';
}

export function normalizeArabicDigits(input: string): string {
  return String(input || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function normalizeArabicForSearch(input: string): string {
  let s = normalizeArabicDigits(input).trim().toLowerCase();
  if (!s) return '';

  // Remove Arabic diacritics / tashkeel and tatweel
  s = s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640]/g, '');

  // Unify Arabic letter variants
  s = s
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');

  // Remove punctuation separators in names while keeping words intact
  s = s.replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();

  // Normalize "عبد ال..." / "عبد ..." compounds ("عبد الرحمن" == "عبدالرحمن", "عبد الحكم" == "عبدالحكم")
  s = s.replace(/(^|\s)عبد\s+/g, '$1عبد');

  // Collapse repeated alef typo (e.g. "عبدالرااضي" == "عبدالراضي")
  s = s.replace(/ا{2,}/g, 'ا');

  return s.replace(/\s+/g, ' ').trim();
}

export function normalizeCodeForSearch(input: string): string {
  return normalizeArabicDigits(input).trim().toLowerCase();
}

export function rankVerificationMatches<T>(
  records: T[],
  rawQuery: string,
  getFields: (record: T) => VerificationMatchFields,
  options?: { minNameLength?: number; limit?: number }
): RankedVerificationMatch<T>[] {
  const minNameLength = options?.minNameLength ?? 2;
  const limit = options?.limit ?? 25;

  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) return [];

  const normCodeQuery = normalizeCodeForSearch(trimmed);
  const normNameQuery = normalizeArabicForSearch(trimmed);
  const queryTokens = normNameQuery.split(' ').filter(Boolean);

  const ranked: RankedVerificationMatch<T>[] = [];

  for (const record of records) {
    const fields = getFields(record);
    const codes = (fields.codes || [])
      .map((c) => normalizeCodeForSearch(String(c || '')))
      .filter(Boolean);

    // 1. Exact code / QR / member number / card number match
    if (normCodeQuery && codes.includes(normCodeQuery)) {
      ranked.push({ record, score: 100, matchType: 'exact_code' });
      continue;
    }

    // 2. Arabic/Unicode name matching
    if (!normNameQuery || normNameQuery.length < minNameLength) continue;
    const normName = normalizeArabicForSearch(String(fields.name || ''));
    if (!normName) continue;

    if (normName === normNameQuery) {
      ranked.push({ record, score: 95, matchType: 'exact_name' });
      continue;
    }

    if (normName.startsWith(normNameQuery)) {
      ranked.push({ record, score: 85, matchType: 'partial_name' });
      continue;
    }

    // Match all tokens anywhere inside the name (handles skipping middle names)
    if (queryTokens.length > 0 && queryTokens.every((tok) => normName.includes(tok))) {
      ranked.push({ record, score: 75, matchType: 'partial_name' });
      continue;
    }

    if (normName.includes(normNameQuery)) {
      ranked.push({ record, score: 65, matchType: 'partial_name' });
    }
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aName = String(getFields(a.record).name || '');
    const bName = String(getFields(b.record).name || '');
    return aName.localeCompare(bName, 'ar');
  });

  return ranked.slice(0, Math.max(1, limit));
}
