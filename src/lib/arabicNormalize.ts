export function normalizeArabicSearchName(raw: string, collapseLongAlif = false): string {
  let s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ');
  // Unify compound "عبد ال..." spacing with "عبدال..." (ASCII \b does not match Arabic letters)
  s = s.replace(/(^|\s)عبد\s+/g, '$1عبد');
  if (collapseLongAlif) {
    s = s.replace(/ا{2,}/g, 'ا');
  }
  return s.trim();
}

export function looksLikeCertificateCode(raw: string): boolean {
  return /^(GD|CERT|SDG-CERT)-/i.test(String(raw || '').trim());
}

export function matchesArabicQuery(target: string, query: string): boolean {
  const qNorm = normalizeArabicSearchName(query, false);
  if (!qNorm) return true;
  const qCollapsed = normalizeArabicSearchName(query, true);
  const tNorm = normalizeArabicSearchName(target, false);
  if (tNorm.includes(qNorm)) return true;
  const tCollapsed = normalizeArabicSearchName(target, true);
  if (tCollapsed.includes(qCollapsed)) return true;
  const tokens = qCollapsed.split(' ').filter(Boolean);
  return tokens.length > 0 && tokens.every((tk) => tCollapsed.includes(tk));
}

export function findCertificatesByArabicName<T extends { recipient_name?: string | null }>(
  certs: T[],
  query: string
): T[] {
  const qNorm = normalizeArabicSearchName(query, false);
  const qCollapsed = normalizeArabicSearchName(query, true);
  if (qNorm.length < 2) return [];

  // 1) Exact normalized Arabic name match
  let matched = certs.filter((c) => normalizeArabicSearchName(c.recipient_name || '', false) === qNorm);
  if (matched.length > 0) return matched;

  // 2) Tolerant match (e.g., عبدالراضي vs عبدالرااضي / عبدالرحمن vs عبد الرحمن)
  matched = certs.filter((c) => normalizeArabicSearchName(c.recipient_name || '', true) === qCollapsed);
  if (matched.length > 0) return matched;

  // 3) Substring or all-tokens match (partial name lookup)
  if (qCollapsed.length >= 3) {
    const tokens = qCollapsed.split(' ').filter(Boolean);
    matched = certs.filter((c) => {
      const nameCollapsed = normalizeArabicSearchName(c.recipient_name || '', true);
      return nameCollapsed.includes(qCollapsed) || tokens.every((tk) => nameCollapsed.includes(tk));
    });
  }
  return matched;
}
