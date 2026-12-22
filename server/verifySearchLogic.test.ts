import test from 'node:test';
import assert from 'node:assert/strict';
import { GD_2026_CERTIFICATES } from './seedGdCertificates.ts';
import { normalizeArabicForSearch, rankVerificationMatches } from './verifySearchLogic.ts';

test('normalizeArabicForSearch unifies hamzas, taa marbuta, alef maksura, diacritics, compounds, and repeated alef', () => {
  assert.equal(normalizeArabicForSearch('أَسْمَاء صلاح'), 'اسماء صلاح');
  assert.equal(normalizeArabicForSearch('رقيه عمرو عيسى عبدالراضي'), normalizeArabicForSearch('رقية عمرو عيسى عبدالرااضي'));
  assert.equal(normalizeArabicForSearch('عبد الرحمن فرج الله'), normalizeArabicForSearch('عبدالرحمن فرج الله'));
  assert.equal(normalizeArabicForSearch('عمرو خالد عبدالحكم نصر'), normalizeArabicForSearch('عمرو خالد عبد الحكم نصر'));
  assert.equal(normalizeArabicForSearch('مروه محمود مرسي'), normalizeArabicForSearch('مروة محمود مرسي'));
});

test('rankVerificationMatches finds all 22 GD-2026 certificates by code and exact normalized name', () => {
  assert.equal(GD_2026_CERTIFICATES.length, 22);
  for (const entry of GD_2026_CERTIFICATES) {
    const byCode = rankVerificationMatches(GD_2026_CERTIFICATES, entry.certificate_number, (r) => ({
      name: r.recipient_name,
      codes: [r.certificate_number]
    }));
    assert.equal(byCode.length, 1);
    assert.equal(byCode[0].matchType, 'exact_code');
    assert.equal(byCode[0].record.certificate_number, entry.certificate_number);

    const byName = rankVerificationMatches(GD_2026_CERTIFICATES, entry.recipient_name, (r) => ({
      name: r.recipient_name,
      codes: [r.certificate_number]
    }));
    assert.equal(byName[0].matchType, 'exact_name');
    assert.equal(byName[0].record.certificate_number, entry.certificate_number);
  }
});

test('rankVerificationMatches supports Arabic spelling variants, partial names, and multi-match disambiguation', () => {
  const bySpellingVariant = rankVerificationMatches(GD_2026_CERTIFICATES, 'رقيه عمرو عيسى عبدالراضي', (r) => ({
    name: r.recipient_name,
    codes: [r.certificate_number]
  }));
  assert.equal(bySpellingVariant[0].record.certificate_number, 'GD-2026-001');
  assert.equal(bySpellingVariant[0].matchType, 'exact_name');

  const byCompoundVariant = rankVerificationMatches(GD_2026_CERTIFICATES, 'عبد الرحمن فرج الله', (r) => ({
    name: r.recipient_name,
    codes: [r.certificate_number]
  }));
  assert.equal(byCompoundVariant[0].record.certificate_number, 'GD-2026-017');

  const byPartial = rankVerificationMatches(GD_2026_CERTIFICATES, 'فاطمة موسى', (r) => ({
    name: r.recipient_name,
    codes: [r.certificate_number]
  }));
  assert.equal(byPartial[0].record.certificate_number, 'GD-2026-004');
  assert.equal(byPartial[0].matchType, 'partial_name');

  const multiAmira = rankVerificationMatches(GD_2026_CERTIFICATES, 'أميرة', (r) => ({
    name: r.recipient_name,
    codes: [r.certificate_number]
  }));
  assert.deepEqual(
    multiAmira.map((m) => m.record.certificate_number).sort(),
    ['GD-2026-010', 'GD-2026-015']
  );

  const singleChar = rankVerificationMatches(GD_2026_CERTIFICATES, 'م', (r) => ({
    name: r.recipient_name,
    codes: [r.certificate_number]
  }));
  assert.equal(singleChar.length, 0);
});
