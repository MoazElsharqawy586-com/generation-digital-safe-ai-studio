/**
 * Formats any date string (DD/MM/YYYY, YYYY-MM-DD HH:mm:ss, ISO string, etc.)
 * into the unified institutional format: YYYY-MM-DD.
 */
export function formatDateISO(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';

  // Already YYYY-MM-DD or starts with YYYY-MM-DD
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // DD/MM/YYYY or D/M/YYYY
  const dmyMatch = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    return `${dmyMatch[3]}-${mm}-${dd}`;
  }

  // Fallback Date parse
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return value.slice(0, 10);
}

/**
 * Deduplicates site updates strictly by unique ID and normalized (type, title, YYYY-MM-DD date).
 */
export function deduplicateUpdates<
  T extends { id?: number | string; update_type?: string; title_ar?: string; published_at?: string; target_url?: string }
>(items: T[]): T[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    const idKey = item.id !== undefined && item.id !== null ? String(item.id) : '';
    if (idKey && seenIds.has(idKey)) continue;

    const normalizedTitle = String(item.title_ar || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const dateKey = formatDateISO(item.published_at);
    const semanticKey = `${item.update_type || ''}|${normalizedTitle}|${dateKey}`;

    if (normalizedTitle && seenKeys.has(semanticKey)) continue;

    if (idKey) seenIds.add(idKey);
    if (normalizedTitle) seenKeys.add(semanticKey);
    result.push(item);
  }

  return result;
}
