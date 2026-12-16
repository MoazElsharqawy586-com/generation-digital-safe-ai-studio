import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { UPLOADS_DIR, db, recordCardHistory, saveMediaBlob } from './db.ts';
import { broadcastLiveSync } from './liveSync.ts';
import { inspectUploadedMediaBuffer } from './mediaSafety.ts';

/**
 * Strictly hardcoded external published origin to prevent SSRF.
 * Never accept arbitrary user-supplied URLs for server-side mirroring.
 */
export const EXTERNAL_SITE_ORIGIN = 'https://generation-digital-safe.ai.studio';

export const ALLOWED_SITE_SECTIONS = [
  'settings',
  'leadership',
  'committees_full',
  'partners',
  'join_questions',
  'news',
  'events',
  'trainings',
  'projects',
  'gallery',
  'digital_library',
  'card_designs',
  'card_logos',
  'certificates',
  'contact_messages',
] as const;

export type SiteSectionKey = (typeof ALLOWED_SITE_SECTIONS)[number];

interface SectionTableConfig {
  table: string;
  columns: readonly string[];
  naturalKeys: readonly string[];
  orderBy: string;
  limit: number;
  fkChecks?: ReadonlyArray<{ column: string; refTable: string }>;
}

const SECTION_CONFIGS: Record<SiteSectionKey, SectionTableConfig> = {
  settings: {
    table: 'settings',
    columns: ['key', 'value', 'updated_at'],
    naturalKeys: ['key'],
    orderBy: 'key ASC',
    limit: 500,
  },
  committees_full: {
    table: 'committees',
    columns: [
      'slug',
      'name_ar',
      'name_en',
      'logo_url',
      'description_ar',
      'description_en',
      'tasks_ar',
      'tasks_en',
      'head_name',
      'head_title',
      'sort_order',
      'is_active',
      'created_at',
      'deputy_head_name',
      'coordinator_name',
    ],
    naturalKeys: ['slug'],
    orderBy: 'sort_order ASC, id ASC',
    limit: 200,
  },
  leadership: {
    table: 'leadership',
    columns: [
      'name_ar',
      'name_en',
      'role_ar',
      'role_en',
      'tier',
      'committee_id',
      'avatar_url',
      'bio_ar',
      'bio_en',
      'joined_at',
      'sort_order',
      'is_active',
      'governorate',
    ],
    naturalKeys: ['name_ar'],
    orderBy: 'sort_order ASC, id ASC',
    limit: 200,
    fkChecks: [{ column: 'committee_id', refTable: 'committees' }],
  },
  partners: {
    table: 'partners',
    columns: [
      'name_ar',
      'name_en',
      'partner_type',
      'description_ar',
      'description_en',
      'logo_url',
      'website_url',
      'show_in_marquee',
      'marquee_order',
      'is_visible',
      'created_at',
    ],
    naturalKeys: ['name_ar'],
    orderBy: 'marquee_order ASC, id ASC',
    limit: 200,
  },
  join_questions: {
    table: 'join_questions',
    columns: [
      'question_ar',
      'question_en',
      'field_type',
      'options_json',
      'placeholder_ar',
      'is_required',
      'sort_order',
      'is_active',
      'created_at',
    ],
    naturalKeys: ['question_ar'],
    orderBy: 'sort_order ASC, id ASC',
    limit: 200,
  },
  news: {
    table: 'news',
    columns: [
      'slug',
      'title_ar',
      'title_en',
      'excerpt_ar',
      'excerpt_en',
      'content_ar',
      'content_en',
      'cover_image',
      'gallery_json',
      'author_name',
      'category',
      'keywords',
      'committee_id',
      'status',
      'published_at',
      'created_at',
      'updated_at',
      'cover_alt',
      'department_ar',
      'share_image_url',
      'logo_url',
    ],
    naturalKeys: ['slug'],
    orderBy: 'id ASC',
    limit: 300,
    fkChecks: [{ column: 'committee_id', refTable: 'committees' }],
  },
  events: {
    table: 'events',
    columns: [
      'title_ar',
      'title_en',
      'event_type',
      'description_ar',
      'description_en',
      'cover_image',
      'gallery_json',
      'event_date',
      'location',
      'organizer',
      'partners_text',
      'registration_url',
      'status',
      'committee_id',
      'created_at',
      'cover_alt',
      'share_image_url',
      'logo_url',
      'attendance_mode',
      'location_url',
    ],
    naturalKeys: ['title_ar', 'event_date'],
    orderBy: 'id ASC',
    limit: 300,
    fkChecks: [{ column: 'committee_id', refTable: 'committees' }],
  },
  trainings: {
    table: 'trainings',
    columns: [
      'title_ar',
      'title_en',
      'track',
      'trainer_name',
      'description_ar',
      'description_en',
      'cover_image',
      'start_date',
      'hours',
      'delivery_mode',
      'seats_total',
      'seats_taken',
      'external_registration_url',
      'registration_status',
      'created_at',
      'location',
      'location_url',
    ],
    naturalKeys: ['title_ar', 'start_date'],
    orderBy: 'id ASC',
    limit: 300,
  },
  projects: {
    table: 'projects',
    columns: [
      'title_ar',
      'title_en',
      'description_ar',
      'description_en',
      'objectives_ar',
      'objectives_en',
      'target_audience_ar',
      'target_audience_en',
      'cover_image',
      'gallery_json',
      'execution_date',
      'partners_text',
      'results_ar',
      'results_en',
      'status',
      'created_at',
      'cover_alt',
      'share_image_url',
      'logo_url',
      'attendance_mode',
      'location',
      'location_url',
      'external_url',
    ],
    naturalKeys: ['title_ar'],
    orderBy: 'id ASC',
    limit: 300,
  },
  gallery: {
    table: 'gallery',
    columns: [
      'album_id',
      'media_type',
      'title_ar',
      'title_en',
      'url',
      'thumbnail_url',
      'event_date',
      'created_at',
      'caption_ar',
      'alt_text',
      'entity_type',
      'entity_id',
    ],
    naturalKeys: ['url', 'title_ar'],
    orderBy: 'id ASC',
    limit: 400,
    fkChecks: [{ column: 'album_id', refTable: 'gallery_albums' }],
  },
  digital_library: {
    table: 'digital_library',
    columns: [
      'title_ar',
      'title_en',
      'category',
      'description_ar',
      'description_en',
      'file_url',
      'external_url',
      'cover_image',
      'downloads_count',
      'is_published',
      'created_at',
    ],
    naturalKeys: ['title_ar'],
    orderBy: 'id ASC',
    limit: 300,
  },
  card_designs: {
    table: 'card_designs',
    columns: [
      'name',
      'card_type',
      'front_bg',
      'back_bg',
      'accent_color',
      'text_color',
      'orientation',
      'show_expiry',
      'footer_note_ar',
      'is_default',
      'updated_at',
      'header_title_ar',
      'header_title_en',
      'header_subtitle_ar',
      'card_badge_ar',
      'side_slogan_ar',
      'verify_badge_ar',
      'vp_title_ar',
      'vp_names_ar',
      'president_title_ar',
      'president_name_ar',
      'president_signature_url',
      'president_signature_text',
      'stamp_url',
      'show_stamp',
      'stamp_position',
      'whatsapp_number',
      'back_title_ar',
      'back_slogan_ar',
      'extra_rows_json',
      'founder_title_ar',
      'founder_name_ar',
    ],
    naturalKeys: ['name'],
    orderBy: 'id ASC',
    limit: 100,
  },
  card_logos: {
    table: 'card_logos',
    columns: [
      'name',
      'logo_url',
      'side',
      'card_type',
      'x_percent',
      'y_percent',
      'width_px',
      'height_px',
      'sort_order',
      'is_active',
      'created_at',
    ],
    naturalKeys: ['name', 'side'],
    orderBy: 'sort_order ASC, id ASC',
    limit: 100,
  },
  certificates: {
    table: 'certificates',
    columns: [
      'certificate_number',
      'member_id',
      'recipient_name',
      'recipient_email',
      'course_title',
      'issue_date',
      'trainer_name',
      'template_style',
      'status',
      'qr_token',
      'created_at',
      'activity_type',
      'training_id',
      'event_id',
      'hours_count',
      'grade_ar',
      'title_ar',
      'subtitle_ar',
      'body_text_ar',
      'primary_color',
      'accent_color',
    ],
    naturalKeys: ['certificate_number'],
    orderBy: 'id ASC',
    limit: 500,
    fkChecks: [
      { column: 'member_id', refTable: 'members' },
      { column: 'training_id', refTable: 'trainings' },
      { column: 'event_id', refTable: 'events' },
    ],
  },
  contact_messages: {
    table: 'contact_messages',
    columns: ['name', 'email', 'phone', 'subject', 'message', 'status', 'created_at'],
    naturalKeys: ['email', 'created_at', 'subject'],
    orderBy: 'id ASC',
    limit: 400,
  },
};

const SENSITIVE_SETTING_KEY_RE = /(secret|password|private_key|api_key|jwt)/i;

const EDGE_NOISE_RE = /^[\s\u00a0\u1680\u2000-\u200f\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\s\u00a0\u1680\u2000-\u200f\u2028\u2029\u202f\u205f\u3000\ufeff]+$/g;
const INNER_SPACE_RE = /[\s\u00a0]+/g;

function normalizeSqlValue(val: unknown): string | number | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

function cleanKeyEdgeWhitespace(val: string | number | null): string | number | null {
  if (typeof val !== 'string') return val;
  return val.replace(EDGE_NOISE_RE, '');
}

function normalizeNaturalKeyValue(val: unknown): string {
  if (val === undefined || val === null) return '';
  return String(val).replace(EDGE_NOISE_RE, '').replace(INNER_SPACE_RE, ' ');
}

function buildCompositeNaturalKey(
  row: Record<string, unknown>,
  naturalKeys: readonly string[]
): { values: string[]; composite: string; isEmpty: boolean } {
  const values = naturalKeys.map((k) => normalizeNaturalKeyValue(row[k]));
  return {
    values,
    composite: values.map((v) => v.toLowerCase()).join('\u001f'),
    isEmpty: values.every((v) => v === ''),
  };
}

function refRowExists(refTable: string, id: unknown): boolean {
  const num = Number(id);
  if (!Number.isFinite(num) || num <= 0) return false;
  try {
    const row = db.prepare(`SELECT 1 FROM ${refTable} WHERE id = ? LIMIT 1`).get(num);
    return Boolean(row);
  } catch {
    return false;
  }
}

/**
 * Safely removes exact duplicate rows (matching by normalized natural key) inside synced
 * CMS content tables, always keeping the earliest row (lowest id) and trimming stray
 * leading/trailing whitespace on its natural-key columns. Never touches members,
 * membership_cards, users, join_applications, or LMS tables.
 */
export function deduplicateSiteContentTables(): { removed: number; trimmed: number; byTable: Record<string, number> } {
  let removed = 0;
  let trimmed = 0;
  const byTable: Record<string, number> = {};

  const run = db.transaction(() => {
    for (const sectionKey of ALLOWED_SITE_SECTIONS) {
      if (sectionKey === 'settings') continue;
      const cfg = SECTION_CONFIGS[sectionKey];
      try {
        const keyCols = cfg.naturalKeys.join(', ');
        const rows = db
          .prepare(`SELECT id, ${keyCols} FROM ${cfg.table} ORDER BY id ASC`)
          .all() as Array<Record<string, unknown>>;

        const seen = new Set<string>();
        const duplicateIds: number[] = [];
        const rowsToTrim: Array<{ id: number; updates: Array<[string, string]> }> = [];

        for (const row of rows) {
          const rowId = Number(row.id);
          if (!Number.isFinite(rowId)) continue;
          const { composite, isEmpty } = buildCompositeNaturalKey(row, cfg.naturalKeys);
          if (isEmpty) continue;

          if (seen.has(composite)) {
            duplicateIds.push(rowId);
            continue;
          }
          seen.add(composite);

          const updates: Array<[string, string]> = [];
          for (const col of cfg.naturalKeys) {
            const raw = row[col];
            if (typeof raw === 'string') {
              const cleaned = raw.replace(EDGE_NOISE_RE, '');
              if (cleaned !== raw && cleaned !== '') {
                updates.push([col, cleaned]);
              }
            }
          }
          if (updates.length > 0) {
            rowsToTrim.push({ id: rowId, updates });
          }
        }

        if (duplicateIds.length > 0) {
          const deleteStmt = db.prepare(`DELETE FROM ${cfg.table} WHERE id = ?`);
          for (const id of duplicateIds) {
            deleteStmt.run(id);
          }
          if (cfg.table === 'partners') {
            try {
              db.prepare('DELETE FROM partner_logos WHERE partner_id IS NOT NULL AND partner_id NOT IN (SELECT id FROM partners)').run();
            } catch {
              // Ignore if partner_logos table does not exist
            }
          }
          removed += duplicateIds.length;
          byTable[cfg.table] = (byTable[cfg.table] || 0) + duplicateIds.length;
        }

        for (const item of rowsToTrim) {
          try {
            const setClause = item.updates.map(([col]) => `${col} = ?`).join(', ');
            const vals = item.updates.map(([, val]) => val);
            db.prepare(`UPDATE ${cfg.table} SET ${setClause} WHERE id = ?`).run(...vals, item.id);
            trimmed++;
          } catch {
            // Skip if a UNIQUE constraint blocks trimming this row
          }
        }
      } catch {
        // Ignore missing/uninitialized optional table
      }
    }
  });

  run();
  if (removed > 0 || trimmed > 0) {
    console.log(
      `[external-sync] Deduplicated synced content tables: -${removed} duplicate rows removed, ${trimmed} keys trimmed`,
      byTable
    );
  }
  return { removed, trimmed, byTable };
}

export function readAllSiteContentSnapshot(): Record<SiteSectionKey, Record<string, unknown>[]> {
  const result = {} as Record<SiteSectionKey, Record<string, unknown>[]>;
  for (const key of ALLOWED_SITE_SECTIONS) {
    const cfg = SECTION_CONFIGS[key];
    try {
      const colList = cfg.columns.join(', ');
      const scanCap = Math.max(cfg.limit * 10, 2500);
      const rows = db
        .prepare(`SELECT ${colList} FROM ${cfg.table} ORDER BY ${cfg.orderBy} LIMIT ?`)
        .all(scanCap) as Record<string, unknown>[];

      const deduped: Record<string, unknown>[] = [];
      const seen = new Set<string>();
      for (const row of rows) {
        if (key === 'settings') {
          if (typeof row.key !== 'string' || row.key.trim() === '' || SENSITIVE_SETTING_KEY_RE.test(row.key)) {
            continue;
          }
        }
        const { composite, isEmpty } = buildCompositeNaturalKey(row, cfg.naturalKeys);
        if (!isEmpty) {
          if (seen.has(composite)) continue;
          seen.add(composite);
        }
        const cleanedRow: Record<string, unknown> = { ...row };
        for (const nk of cfg.naturalKeys) {
          if (typeof cleanedRow[nk] === 'string') {
            cleanedRow[nk] = (cleanedRow[nk] as string).replace(EDGE_NOISE_RE, '');
          }
        }
        deduped.push(cleanedRow);
        if (deduped.length >= cfg.limit) break;
      }
      result[key] = deduped;
    } catch {
      result[key] = [];
    }
  }
  return result;
}

export interface SiteContentMergeSummary {
  added: number;
  updated: number;
  skipped: number;
  details: Record<string, { added: number; updated: number }>;
}

export function mergeSiteContentSections(
  siteContent: Record<string, unknown>,
  mergeUpdates: boolean
): SiteContentMergeSummary {
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const details: Record<string, { added: number; updated: number }> = {};

  if (!siteContent || typeof siteContent !== 'object') {
    return { added, updated, skipped, details };
  }

  // Merge committees_full first so committee_id foreign keys match smoothly
  const orderedKeys: SiteSectionKey[] = [
    'committees_full',
    ...ALLOWED_SITE_SECTIONS.filter((k) => k !== 'committees_full'),
  ];

  for (const sectionKey of orderedKeys) {
    const rawRows = siteContent[sectionKey];
    if (!Array.isArray(rawRows) || rawRows.length === 0) continue;

    const cfg = SECTION_CONFIGS[sectionKey];
    const hasRowId = sectionKey !== 'settings';
    let secAdded = 0;
    let secUpdated = 0;

    // Load existing rows once keyed by normalized natural key (handles Arabic/Unicode edge whitespace)
    const selectCols = hasRowId ? `id, ${cfg.columns.join(', ')}` : cfg.columns.join(', ');
    const existingRows = db
      .prepare(`SELECT ${selectCols} FROM ${cfg.table} ORDER BY ${cfg.orderBy}`)
      .all() as Record<string, unknown>[];
    const existingByKey = new Map<string, Record<string, unknown>>();
    for (const ex of existingRows) {
      const { composite, isEmpty } = buildCompositeNaturalKey(ex, cfg.naturalKeys);
      if (!isEmpty && !existingByKey.has(composite)) {
        existingByKey.set(composite, ex);
      }
    }

    const updateCols = cfg.columns.filter((c) => !cfg.naturalKeys.includes(c));
    const seenIncomingKeys = new Set<string>();
    const rawScanCap = Math.max(cfg.limit * 50, 10000);
    let processedUnique = 0;

    for (const rawRow of rawRows.slice(0, rawScanCap)) {
      if (!rawRow || typeof rawRow !== 'object') continue;
      const row = rawRow as Record<string, unknown>;

      if (sectionKey === 'settings') {
        const settingKey = normalizeNaturalKeyValue(row.key);
        if (!settingKey || SENSITIVE_SETTING_KEY_RE.test(settingKey)) {
          skipped++;
          continue;
        }
      }

      const { composite, isEmpty } = buildCompositeNaturalKey(row, cfg.naturalKeys);
      if (isEmpty) {
        skipped++;
        continue;
      }
      if (seenIncomingKeys.has(composite)) {
        skipped++;
        continue;
      }
      seenIncomingKeys.add(composite);
      processedUnique++;
      if (processedUnique > cfg.limit) break;

      const sanitized: Record<string, string | number | null> = {};
      for (const col of cfg.columns) {
        if (col in row) {
          let val = normalizeSqlValue(row[col]);
          if (cfg.naturalKeys.includes(col)) {
            val = cleanKeyEdgeWhitespace(val);
          }
          if (cfg.fkChecks && val !== null) {
            const fk = cfg.fkChecks.find((f) => f.column === col);
            if (fk && !refRowExists(fk.refTable, val)) {
              val = null;
            }
          }
          sanitized[col] = val;
        }
      }

      try {
        const existing = existingByKey.get(composite);
        if (!existing) {
          const insertCols = cfg.columns.filter((c) => c in sanitized);
          if (insertCols.length === 0) {
            skipped++;
            continue;
          }
          const placeholders = insertCols.map(() => '?').join(', ');
          const values = insertCols.map((c) => sanitized[c]);
          const info = db
            .prepare(`INSERT INTO ${cfg.table} (${insertCols.join(', ')}) VALUES (${placeholders})`)
            .run(...values);
          existingByKey.set(
            composite,
            hasRowId ? { id: Number(info.lastInsertRowid), ...sanitized } : { ...sanitized }
          );
          secAdded++;
          added++;
        } else {
          // Include natural-key column if the stored row still carries trailing/leading whitespace
          const keyColsToTrim = cfg.naturalKeys.filter((k) => {
            if (!(k in sanitized) || typeof existing[k] !== 'string' || typeof sanitized[k] !== 'string') {
              return false;
            }
            return sanitized[k] !== '' && existing[k] !== sanitized[k];
          });

          const dataChangedCols =
            mergeUpdates && updateCols.length > 0
              ? updateCols.filter((c) => {
                  if (!(c in sanitized)) return false;
                  const incVal = sanitized[c];
                  const curVal = normalizeSqlValue(existing[c]);
                  if (incVal === null && curVal !== null) return false;
                  const incStr = String(incVal ?? '').trim();
                  const curStr = String(curVal ?? '').trim();
                  if (sectionKey === 'partners' && c === 'website_url' && curStr !== '' && (incStr === '' || incStr === '#')) {
                    return false;
                  }
                  if (
                    sectionKey === 'settings' &&
                    c === 'value' &&
                    ['umbrella_website_url', 'ministry_website_url', 'site_url', 'location_url'].includes(String(existing.key || ''))
                  ) {
                    if (curStr !== '' && (incStr === '' || incStr === '/' || incStr === '#')) return false;
                    if (String(existing.key || '') === 'site_url' && (incStr.includes('ais-dev-') || incStr.includes('ais-pre-'))) {
                      return false;
                    }
                  }
                  return String(incVal ?? '') !== String(curVal ?? '');
                })
              : [];

          const changedCols = [...keyColsToTrim, ...dataChangedCols];
          if (changedCols.length === 0) {
            skipped++;
            continue;
          }

          const setClause = changedCols.map((c) => `${c} = ?`).join(', ');
          if (hasRowId) {
            db.prepare(`UPDATE ${cfg.table} SET ${setClause} WHERE id = ?`).run(
              ...changedCols.map((c) => sanitized[c]),
              existing.id
            );
          } else {
            db.prepare(`UPDATE ${cfg.table} SET ${setClause} WHERE key = ?`).run(
              ...changedCols.map((c) => sanitized[c]),
              existing.key
            );
          }
          for (const c of changedCols) {
            existing[c] = sanitized[c];
          }
          secUpdated++;
          updated++;
        }
      } catch {
        skipped++;
      }
    }

    if (secAdded > 0 || secUpdated > 0) {
      details[sectionKey] = { added: secAdded, updated: secUpdated };
    }
  }

  return { added, updated, skipped, details };
}

export interface ExternalSyncStatus {
  externalOrigin: string;
  isPreview: boolean;
  inFlight: boolean;
  lastPullAt: string | null;
  lastPullAdded: number;
  lastPullUpdated: number;
  lastPullError: string | null;
}

export function isPreviewRuntime(): boolean {
  if (process.env.NODE_ENV === 'production') {
    const appUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (!appUrl || appUrl === EXTERNAL_SITE_ORIGIN) return false;
  }
  return true;
}

const syncStatus: ExternalSyncStatus = {
  externalOrigin: EXTERNAL_SITE_ORIGIN,
  isPreview: isPreviewRuntime(),
  inFlight: false,
  lastPullAt: null,
  lastPullAdded: 0,
  lastPullUpdated: 0,
  lastPullError: null,
};

export function getSyncStatus(): ExternalSyncStatus {
  return { ...syncStatus, isPreview: isPreviewRuntime() };
}

type AllowedPublicPath =
  | '/api/public/bootstrap'
  | '/api/public/home'
  | '/api/public/news'
  | '/api/public/events'
  | '/api/public/trainings'
  | '/api/public/projects'
  | '/api/public/gallery'
  | '/api/public/library'
  | '/api/public/partners'
  | '/api/public/leadership'
  | '/api/public/committees';

async function fetchExternalJson(endpoint: AllowedPublicPath, timeoutMs = 7000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${EXTERNAL_SITE_ORIGIN}${endpoint}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache, no-store',
        Pragma: 'no-cache',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function asRowArray(input: unknown, nestedKey?: string): Record<string, unknown>[] {
  if (Array.isArray(input)) return input as Record<string, unknown>[];
  if (nestedKey && input && typeof input === 'object' && Array.isArray((input as Record<string, unknown>)[nestedKey])) {
    return (input as Record<string, unknown>)[nestedKey] as Record<string, unknown>[];
  }
  return [];
}

/**
 * Safely fetches public read-only endpoints from the hardcoded published external site
 * (https://generation-digital-safe.ai.studio) and merges new (and optionally updated) public
 * records without deleting local rows or modifying existing founding members (000001-000004)
 * or local membership card designs.
 */
export async function pullExternalPublicContent(mergeUpdates = true): Promise<SiteContentMergeSummary & { ok: boolean; error?: string }> {
  if (syncStatus.inFlight) {
    return { ok: true, added: 0, updated: 0, skipped: 0, details: {} };
  }
  syncStatus.inFlight = true;
  try {
    const [
      bootstrap,
      home,
      newsRes,
      eventsRes,
      trainingsRes,
      projectsRes,
      galleryRes,
      libraryRes,
      partnersRes,
      leadershipRes,
      committeesRes,
    ] = await Promise.all([
      fetchExternalJson('/api/public/bootstrap'),
      fetchExternalJson('/api/public/home'),
      fetchExternalJson('/api/public/news'),
      fetchExternalJson('/api/public/events'),
      fetchExternalJson('/api/public/trainings'),
      fetchExternalJson('/api/public/projects'),
      fetchExternalJson('/api/public/gallery'),
      fetchExternalJson('/api/public/library'),
      fetchExternalJson('/api/public/partners'),
      fetchExternalJson('/api/public/leadership'),
      fetchExternalJson('/api/public/committees'),
    ]);

    if (!bootstrap && !home) {
      const errMsg = 'تعذر الوصول مؤقتًا إلى الموقع الخارجي لجلب المحتوى العام.';
      syncStatus.lastPullAt = new Date().toISOString();
      syncStatus.lastPullError = errMsg;
      return { ok: false, added: 0, updated: 0, skipped: 0, details: {}, error: errMsg };
    }

    const collected: Record<string, Record<string, unknown>[]> = {};

    const committeeRows =
      asRowArray(committeesRes, 'items').length > 0
        ? asRowArray(committeesRes, 'items')
        : asRowArray(bootstrap?.committees);
    if (committeeRows.length > 0) {
      collected.committees_full = committeeRows;
    }

    if (bootstrap && typeof bootstrap === 'object') {
      if (Array.isArray(bootstrap.joinQuestions)) {
        collected.join_questions = bootstrap.joinQuestions;
      }
      if (bootstrap.settings && typeof bootstrap.settings === 'object' && !Array.isArray(bootstrap.settings)) {
        collected.settings = Object.entries(bootstrap.settings as Record<string, unknown>)
          .filter(([k]) => !SENSITIVE_SETTING_KEY_RE.test(k))
          .map(([key, value]) => ({
            key,
            value: value === null || value === undefined ? '' : String(value),
          }));
      }
    }

    const newsRows = asRowArray(newsRes, 'items').length > 0 ? asRowArray(newsRes, 'items') : asRowArray(home?.news);
    const eventRows = asRowArray(eventsRes, 'items').length > 0 ? asRowArray(eventsRes, 'items') : asRowArray(home?.events);
    const trainingRows = asRowArray(trainingsRes, 'items').length > 0 ? asRowArray(trainingsRes, 'items') : asRowArray(home?.trainings);
    const projectRows = asRowArray(projectsRes, 'items').length > 0 ? asRowArray(projectsRes, 'items') : asRowArray(home?.projects);
    const galleryItems = asRowArray(galleryRes, 'items');
    const galleryFallback = asRowArray(home?.gallery);
    const galleryRows = galleryItems.length > 0 ? galleryItems : galleryFallback;
    const libraryRows = asRowArray(libraryRes, 'items');
    const partnerRows = asRowArray(partnersRes, 'items').length > 0 ? asRowArray(partnersRes, 'items') : asRowArray(home?.partners);
    const leadershipRows = asRowArray(leadershipRes, 'items').length > 0 ? asRowArray(leadershipRes, 'items') : asRowArray(home?.leadership);

    if (leadershipRows.length > 0) collected.leadership = leadershipRows;
    if (partnerRows.length > 0) collected.partners = partnerRows;
    if (newsRows.length > 0) collected.news = newsRows;
    if (eventRows.length > 0) collected.events = eventRows;
    if (trainingRows.length > 0) collected.trainings = trainingRows;
    if (projectRows.length > 0) collected.projects = projectRows;
    if (galleryRows.length > 0) collected.gallery = galleryRows;
    if (libraryRows.length > 0) collected.digital_library = libraryRows;

    const summary = db.transaction(() => mergeSiteContentSections(collected, mergeUpdates))();

    // Also mirror newly issued public membership cards (000005+) from the published site in Preview mode
    const cardsMirrored = await syncExternalPublicCardsIncremental();

    syncStatus.lastPullAt = new Date().toISOString();
    syncStatus.lastPullAdded = summary.added + cardsMirrored.added;
    syncStatus.lastPullUpdated = summary.updated + cardsMirrored.updated;
    syncStatus.lastPullError = null;

    if (summary.added > 0 || summary.updated > 0 || cardsMirrored.added > 0 || cardsMirrored.updated > 0) {
      broadcastLiveSync('all');
      console.log(
        `[external-sync] Synced public content from ${EXTERNAL_SITE_ORIGIN}: +${summary.added} content, +${cardsMirrored.added} cards`
      );
    }

    return {
      ok: true,
      ...summary,
      added: summary.added + cardsMirrored.added,
      updated: summary.updated + cardsMirrored.updated,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'External public sync failed';
    syncStatus.lastPullAt = new Date().toISOString();
    syncStatus.lastPullError = errMsg;
    return { ok: false, added: 0, updated: 0, skipped: 0, details: {}, error: errMsg };
  } finally {
    syncStatus.inFlight = false;
  }
}

async function mirrorExternalUploadToLocal(relUrl: string): Promise<void> {
  const clean = String(relUrl || '').trim();
  if (!clean.startsWith('/uploads/')) return;
  const relPath = clean.replace(/^\/uploads\//, '').replace(/\.\./g, '');
  if (!relPath || relPath.includes('private_ids') || relPath.includes('private_certs')) return;
  const targetPath = path.resolve(UPLOADS_DIR, relPath);
  if (!targetPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) return;
  if (fs.existsSync(targetPath)) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${EXTERNAL_SITE_ORIGIN}${clean}`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return;
    const buf = Buffer.from(await res.arrayBuffer());
    const checked = inspectUploadedMediaBuffer(buf, path.basename(relPath), { allowPdf: false, allowVideo: false });
    if (!checked.ok) return;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, buf);
    saveMediaBlob({
      publicUrl: clean,
      folder: relPath.split('/')[0] || 'images',
      filename: path.basename(relPath),
      mimeType: checked.mimeType,
      buffer: buf
    });
  } catch {
    // Non-fatal: SafeImage / proxy handles fallback dynamically
  } finally {
    clearTimeout(timer);
  }
}

export async function upsertPublicExternalMemberCard(card: Record<string, unknown>): Promise<'added' | 'updated' | 'skipped'> {
  const memberNumber = String(card.member_number || '').trim();
  const cardNumber = String(card.card_number || memberNumber).trim();
  const fullName = String(card.full_name || '').trim();
  if (!memberNumber || !cardNumber || !fullName) return 'skipped';
  // Protect founding members (000001-000004) from any automated overwrite
  if (['000001', '000002', '000003', '000004'].includes(memberNumber)) return 'skipped';

  const avatarUrl = String(card.avatar_url || '').trim();
  if (avatarUrl.startsWith('/uploads/')) {
    await mirrorExternalUploadToLocal(avatarUrl);
  }

  const committeeName = String(card.committee_name || '').trim();
  const committeeRow = committeeName
    ? (db.prepare('SELECT id FROM committees WHERE name_ar = ? LIMIT 1').get(committeeName) as { id: number } | undefined)
    : undefined;
  const committeeId = committeeRow?.id || null;
  const positionTitle = String(card.position_title || 'عضو عامل').trim() || 'عضو عامل';
  const memberStatus = String(card.member_status || 'active').trim() || 'active';
  const cardStatus = String(card.card_status || 'active').trim() || 'active';
  const issueDate = String(card.issue_date || new Date().toISOString().slice(0, 10)).trim();
  const expiryDate = String(card.expiry_date || '').trim();
  const governorate = String(card.governorate || '').trim();
  const fullNameEn = String(card.full_name_en || '').trim();

  return db.transaction((): 'added' | 'updated' | 'skipped' => {
    const existingMember = db
      .prepare('SELECT * FROM members WHERE upper(member_number) = upper(?) LIMIT 1')
      .get(memberNumber) as any;

    let memberId: number;
    let action: 'added' | 'updated' | 'skipped' = 'skipped';

    if (!existingMember) {
      const ins = db
        .prepare(
          `INSERT INTO members (
            member_number, full_name, full_name_en, avatar_url, governorate,
            committee_id, position_title, status, joined_at, expires_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(memberNumber, fullName, fullNameEn, avatarUrl, governorate, committeeId, positionTitle, memberStatus, issueDate, expiryDate);
      memberId = Number(ins.lastInsertRowid);
      if (committeeId) {
        db.prepare('INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url) VALUES (?, ?, ?, ?, ?)').run(
          committeeId,
          memberId,
          fullName,
          positionTitle,
          avatarUrl
        );
      }
      action = 'added';
    } else {
      memberId = Number(existingMember.id);
      const existingCard = db
        .prepare('SELECT issued_by FROM membership_cards WHERE member_id = ? ORDER BY id DESC LIMIT 1')
        .get(memberId) as { issued_by?: string } | undefined;
      if (existingCard?.issued_by === 'external_live_sync') {
        if (
          existingMember.full_name !== fullName ||
          String(existingMember.avatar_url || '') !== avatarUrl ||
          String(existingMember.governorate || '') !== governorate ||
          Number(existingMember.committee_id || 0) !== Number(committeeId || 0) ||
          existingMember.position_title !== positionTitle ||
          existingMember.status !== memberStatus
        ) {
          db.prepare(
            `UPDATE members
             SET full_name = ?, full_name_en = ?, avatar_url = ?, governorate = ?,
                 committee_id = ?, position_title = ?, status = ?, expires_at = ?
             WHERE id = ?`
          ).run(fullName, fullNameEn, avatarUrl, governorate, committeeId, positionTitle, memberStatus, expiryDate, memberId);
          action = 'updated';
        }
      }
    }

    const existingCard = db
      .prepare('SELECT * FROM membership_cards WHERE member_id = ? OR upper(card_number) = upper(?) LIMIT 1')
      .get(memberId, cardNumber) as any;

    if (!existingCard) {
      const defaultDesign = db.prepare('SELECT id FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get() as { id: number } | undefined;
      const insCard = db
        .prepare(
          `INSERT INTO membership_cards (member_id, card_number, design_id, issue_date, expiry_date, status, qr_token, issued_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'external_live_sync')`
        )
        .run(memberId, cardNumber, defaultDesign?.id || 1, issueDate, expiryDate, cardStatus, crypto.randomBytes(12).toString('hex'));
      recordCardHistory(
        Number(insCard.lastInsertRowid),
        memberId,
        cardNumber,
        'issued',
        'مزامنة تلقائية للكارنيه المعتمد من الموقع الرسمي المنشور',
        'external_live_sync'
      );
      if (action === 'skipped') action = 'added';
    }

    return action;
  })();
}

export async function syncExternalPublicCardsIncremental(): Promise<{ added: number; updated: number }> {
  let added = 0;
  let updated = 0;
  let consecutiveMisses = 0;
  // Scan sequential numbers starting at 000005 up to +120 beyond current max numeric member_number
  const maxRow = db
    .prepare(
      `SELECT MAX(CAST(CASE WHEN member_number GLOB '[0-9]*' THEN member_number ELSE '4' END AS INTEGER)) as maxNum
       FROM members`
    )
    .get() as { maxNum?: number } | undefined;
  const maxScan = Math.max(5, Number(maxRow?.maxNum || 4)) + 40;

  for (let num = 5; num <= maxScan; num++) {
    const code = String(num).padStart(6, '0');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`${EXTERNAL_SITE_ORIGIN}/api/public/verify/card/${code}`, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) {
        consecutiveMisses++;
        if (consecutiveMisses >= 3) break;
        continue;
      }
      const data = await res.json();
      if (!data?.card?.member_number) {
        consecutiveMisses++;
        if (consecutiveMisses >= 3) break;
        continue;
      }
      consecutiveMisses = 0;
      const result = await upsertPublicExternalMemberCard(data.card);
      if (result === 'added') added++;
      else if (result === 'updated') updated++;
    } catch {
      consecutiveMisses++;
      if (consecutiveMisses >= 3) break;
    } finally {
      clearTimeout(timer);
    }
  }
  return { added, updated };
}

/**
 * Maintains a real-time SSE relay + lightweight 20-second fallback polling loop in preview
 * runtimes so anything added or edited on https://generation-digital-safe.ai.studio mirrors
 * automatically into this preview and broadcasts live refreshes to open browser tabs.
 */
export function startExternalLiveSyncBridge(): () => void {
  if (!isPreviewRuntime()) {
    return () => {};
  }

  let stopped = false;
  let activeController: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 3000;

  const schedulePull = () => {
    if (stopped) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void pullExternalPublicContent(true);
    }, 350);
    debounceTimer.unref?.();
  };

  const connectSse = async () => {
    if (stopped) return;
    const controller = new AbortController();
    activeController = controller;
    try {
      const res = await fetch(`${EXTERNAL_SITE_ORIGIN}/api/public/live-stream`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
        signal: controller.signal,
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('text/event-stream') || !res.body) {
        throw new Error(`SSE unavailable (${res.status})`);
      }

      backoffMs = 3000;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() || '';
        for (const frame of frames) {
          if (/^event:\s*(?:sync|change)\b/m.test(frame)) {
            schedulePull();
          }
        }
      }
    } catch {
      // Transient drop/timeout; reconnect with backoff while polling timer covers the gap
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
      if (!stopped) {
        const wait = backoffMs;
        backoffMs = Math.min(30000, Math.round(backoffMs * 1.6));
        reconnectTimer = setTimeout(() => {
          void connectSse();
        }, wait);
        reconnectTimer.unref?.();
      }
    }
  };

  // Immediate startup sync + real-time SSE relay + 20s fallback poll
  void pullExternalPublicContent(true);
  void connectSse();
  const pollTimer = setInterval(() => {
    if (!stopped) {
      void pullExternalPublicContent(true);
    }
  }, 20 * 1000);
  pollTimer.unref?.();

  return () => {
    stopped = true;
    clearInterval(pollTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (debounceTimer) clearTimeout(debounceTimer);
    try {
      activeController?.abort();
    } catch {
      // Ignore abort errors
    }
  };
}

