import { Router, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';
import { GoogleGenAI, Type } from '@google/genai';
import { db, generateSafeCode, generateNextMemberNumber, issueOrUpdateSingleCardForMember, getMediaBlob, saveMediaBlob, UPLOADS_DIR } from './db.ts';
import {
  type AuthedRequest,
  PERMISSION_GROUPS,
  ROLE_PERMISSIONS,
  getAdminCommitteeScope,
  logAudit,
  requireAnyPermission,
  requireAuth,
  requirePermission,
  requireSuperAdmin
} from './auth.ts';
import { resolveBaseUrl, syncPublicSeoFiles } from './seo.ts';
import { broadcastLiveSync } from './liveSync.ts';
import { inspectUploadedMediaBuffer } from './mediaSafety.ts';
import orgRouter from './routes-org.ts';
import {
  getSyncStatus,
  mergeSiteContentSections,
  pullExternalPublicContent,
  readAllSiteContentSnapshot
} from './externalSync.ts';

const router = Router();
router.use(requireAuth);
router.use(orgRouter);

router.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.path.startsWith('/upload')) {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        const seg = req.path.split('/').filter(Boolean)[0] || 'all';
        broadcastLiveSync(seg);
        if (['news', 'events', 'trainings', 'projects', 'committees', 'leadership', 'partners', 'gallery', 'library', 'settings'].includes(seg)) {
          try {
            syncPublicSeoFiles();
          } catch {
            // non-fatal SEO file sync error
          }
        }
      }
    });
  }
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

// Upload any image/document/video from Admin (magic-byte inspected + disk & SQLite blob persistence)
router.post('/upload', (req: AuthedRequest, res: Response) => {
  if (!req.user?.adminRole) {
    res.status(403).json({ error: 'ممنوع' });
    return;
  }
  upload.single('file')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'حجم الملف يتجاوز 15 ميجابايت' : err.message || 'فشل رفع الملف' });
      return;
    }
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'لم يتم إرفاق أي ملف' });
      return;
    }
    const validation = inspectUploadedMediaBuffer(req.file.buffer, req.file.originalname, {
      allowPdf: true,
      allowVideo: true
    });
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const rawFolder = String((req.query.folder as string) || 'images').replace(/[^a-z0-9_-]/gi, '');
    const allowed = ['images', 'logos', 'avatars', 'documents', 'media'];
    const folder = allowed.includes(rawFolder) ? rawFolder : 'images';
    const fname = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}${validation.ext}`;
    const targetDir = path.join(UPLOADS_DIR, folder);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, fname), req.file.buffer);
    saveMediaBlob(`${folder}/${fname}`, validation.mimeType, req.file.buffer);

    const url = `/uploads/${folder}/${fname}`;
    logAudit(req, 'upload_file', 'media', fname, { url, size: req.file.size, mime: validation.mimeType });
    res.json({ url, filename: fname, size: req.file.size, mimetype: validation.mimeType });
  });
});

// Dashboard overview
router.get('/dashboard', requirePermission('dashboard'), (_req: AuthedRequest, res: Response) => {
  const counts = {
    totalMembers: (db.prepare('SELECT COUNT(*) as c FROM members').get() as { c: number }).c,
    activeMembers: (db.prepare("SELECT COUNT(*) as c FROM members WHERE status = 'active'").get() as { c: number }).c,
    pendingApplications: (db.prepare("SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0 AND status IN ('new', 'pending', 'needs_info')").get() as { c: number }).c,
    totalApplications: (db.prepare('SELECT COUNT(*) as c FROM membership_applications').get() as { c: number }).c,
    totalEvents: (db.prepare('SELECT COUNT(*) as c FROM events').get() as { c: number }).c,
    totalTrainings: (db.prepare('SELECT COUNT(*) as c FROM trainings').get() as { c: number }).c,
    totalNews: (db.prepare('SELECT COUNT(*) as c FROM news').get() as { c: number }).c,
    totalCommittees: (db.prepare('SELECT COUNT(*) as c FROM committees').get() as { c: number }).c,
    totalPartners: (db.prepare('SELECT COUNT(*) as c FROM partners').get() as { c: number }).c,
    totalCertificates: (db.prepare('SELECT COUNT(*) as c FROM certificates').get() as { c: number }).c,
    totalCards: (db.prepare('SELECT COUNT(*) as c FROM membership_cards').get() as { c: number }).c,
    totalProjects: (db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number }).c,
    unreadContacts: (db.prepare("SELECT COUNT(*) as c FROM contact_messages WHERE status = 'new'").get() as { c: number }).c
  };

  const recentApplications = db
    .prepare(
      `SELECT a.*, c.name_ar as preferred_committee_name
       FROM membership_applications a
       LEFT JOIN committees c ON c.id = a.preferred_committee_id
       ORDER BY a.created_at DESC LIMIT 6`
    )
    .all();

  const recentLogs = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 10')
    .all();

  const committeeDistribution = db
    .prepare(
      `SELECT c.name_ar, COUNT(m.id) as members_count
       FROM committees c
       LEFT JOIN members m ON m.committee_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order ASC`
    )
    .all();

  res.json({ counts, recentApplications, recentLogs, committeeDistribution });
});

// ==================== APPLICATIONS ====================
function getApplicationStatusLabelAr(status: string): string {
  switch (status) {
    case 'new':
      return 'جديد';
    case 'pending':
      return 'قيد المراجعة';
    case 'accepted':
      return 'مقبول';
    case 'rejected':
      return 'مرفوض';
    case 'needs_info':
      return 'استكمال بيانات';
    default:
      return status || 'قيد المراجعة';
  }
}

function formatCustomAnswersText(jsonStr?: string): string {
  if (!jsonStr) return '';
  try {
    const parsed = JSON.parse(jsonStr);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item) => item && String(item.answer || '').trim() !== '')
        .map((item) => `${item.question_ar || `سؤال #${item.question_id}`}: ${String(item.answer).trim()}`)
        .join(' | ');
    }
    if (parsed && typeof parsed === 'object') {
      return Object.entries(parsed)
        .filter(([, v]) => String(v || '').trim() !== '')
        .map(([k, v]) => `سؤال #${k}: ${String(v).trim()}`)
        .join(' | ');
    }
  } catch {
    return '';
  }
  return '';
}

const VALID_TRACK_STATUSES = new Set(['none', 'pending', 'approved', 'rejected']);

function normalizeTrackStatus(val: unknown, fallback = 'none'): 'none' | 'pending' | 'approved' | 'rejected' {
  const s = String(val || '').trim();
  if (VALID_TRACK_STATUSES.has(s)) return s as 'none' | 'pending' | 'approved' | 'rejected';
  return (VALID_TRACK_STATUSES.has(fallback) ? fallback : 'none') as 'none' | 'pending' | 'approved' | 'rejected';
}

function getTrackStatusLabelAr(status: string, optedIn?: number | boolean): string {
  switch (status) {
    case 'pending':
      return 'قيد المراجعة';
    case 'approved':
      return 'مقبول';
    case 'rejected':
      return 'مرفوض';
    case 'none':
    default:
      return optedIn ? 'قيد المراجعة' : 'غير متقدم';
  }
}

function excelColLetter(colNum: number): string {
  let n = colNum;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
}

function resolveProtectedUploadPath(rawUrl: string, privatePrefix: string, privateFolder: string): {
  resolvedPath?: string;
  errorStatus?: number;
  errorMessage?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { errorStatus: 404, errorMessage: 'الملف غير مرفق' };
  }
  let allowedBase = '';
  let resolvedPath = '';
  let blobRel = '';
  if (trimmed.startsWith(privatePrefix)) {
    const fname = decodeURIComponent(trimmed.split('/').pop() || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(fname)) {
      return { errorStatus: 400, errorMessage: 'اسم الملف غير صالح' };
    }
    allowedBase = path.resolve(UPLOADS_DIR, privateFolder);
    resolvedPath = path.resolve(allowedBase, fname);
    blobRel = `${privateFolder}/${fname}`;
  } else if (trimmed.startsWith('/uploads/')) {
    const rel = trimmed.replace(/^\/uploads\//, '');
    allowedBase = path.resolve(UPLOADS_DIR);
    resolvedPath = path.resolve(allowedBase, rel);
    blobRel = rel;
  } else {
    return { errorStatus: 400, errorMessage: 'رابط الملف غير مدعوم' };
  }

  if (!resolvedPath.startsWith(allowedBase + path.sep)) {
    return { errorStatus: 403, errorMessage: 'مسار غير مصرح به' };
  }
  if (!fs.existsSync(resolvedPath)) {
    const blob = getMediaBlob(blobRel);
    if (blob) {
      try {
        fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
        fs.writeFileSync(resolvedPath, blob.data);
      } catch {
        return { errorStatus: 500, errorMessage: 'تعذر استعادة الملف من قاعدة البيانات' };
      }
    } else {
      return { errorStatus: 404, errorMessage: 'الملف غير موجود على الخادم' };
    }
  }
  return { resolvedPath };
}

function safeExcelValue(val: unknown): string | number {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') return Number.isFinite(val) ? val : '';
  const str = String(val);
  if (/^\s*[=@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

router.get('/applications', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const status = req.query.status ? String(req.query.status).trim() : '';
  const governorate = req.query.governorate ? String(req.query.governorate).trim() : '';
  const committeeId = req.query.committee_id ? Number(req.query.committee_id) : 0;
  const archived = req.query.archived ? String(req.query.archived).trim() : '0';
  const search = req.query.search ? `%${String(req.query.search).trim()}%` : '';
  let sql = `
    SELECT a.*, c1.name_ar as preferred_committee_name, c2.name_ar as assigned_committee_name
    FROM membership_applications a
    LEFT JOIN committees c1 ON c1.id = a.preferred_committee_id
    LEFT JOIN committees c2 ON c2.id = a.assigned_committee_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (archived === '1') {
    sql += ' AND COALESCE(a.is_archived, 0) = 1';
  } else if (archived !== 'all') {
    sql += ' AND COALESCE(a.is_archived, 0) = 0';
  }
  if (status) {
    sql += ' AND a.status = ?';
    params.push(status);
  }
  if (governorate) {
    sql += ' AND trim(a.governorate) = trim(?)';
    params.push(governorate);
  }
  if (committeeId > 0) {
    sql += ' AND COALESCE(a.assigned_committee_id, a.preferred_committee_id) = ?';
    params.push(committeeId);
  }
  if (search) {
    sql += ' AND (a.full_name LIKE ? OR a.national_id_number LIKE ? OR a.application_number LIKE ? OR a.email LIKE ? OR a.phone LIKE ? OR a.whatsapp LIKE ?)';
    params.push(search, search, search, search, search, search);
  }
  sql += ' ORDER BY a.created_at DESC, a.id DESC';
  res.json(db.prepare(sql).all(...params));
});

// Protected ID card photo access (Admin with applications permission ONLY)
router.get('/applications/id-photo/:filename', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const filename = String(req.params.filename || '').trim();
  const check = resolveProtectedUploadPath(`/api/admin/applications/id-photo/${encodeURIComponent(filename)}`, '/api/admin/applications/id-photo/', 'private_ids');
  if (!check.resolvedPath) {
    res.status(check.errorStatus || 404).json({ error: check.errorMessage || 'الصورة غير موجودة' });
    return;
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(check.resolvedPath);
});

router.get('/applications/:id/id-photo/:side', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const side = req.params.side === 'back' ? 'back' : req.params.side === 'front' ? 'front' : '';
  if (!id || !side) {
    res.status(400).json({ error: 'معامل غير صالح' });
    return;
  }
  const row = db
    .prepare('SELECT id, national_id_front_url, national_id_back_url FROM membership_applications WHERE id = ?')
    .get(id) as { id: number; national_id_front_url?: string; national_id_back_url?: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }
  const rawUrl = String(side === 'front' ? row.national_id_front_url || '' : row.national_id_back_url || '').trim();
  const check = resolveProtectedUploadPath(rawUrl, '/api/admin/applications/id-photo/', 'private_ids');
  if (!check.resolvedPath) {
    res.status(check.errorStatus || 404).json({ error: check.errorMessage || 'تعذر عرض صورة البطاقة' });
    return;
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(check.resolvedPath);
});

// Protected Trainer Certificate access (Admin with applications OR members permission)
router.get('/applications/trainer-cert/:filename', requireAnyPermission(['applications', 'members']), (req: AuthedRequest, res: Response) => {
  const filename = String(req.params.filename || '').trim();
  const check = resolveProtectedUploadPath(`/api/admin/applications/trainer-cert/${encodeURIComponent(filename)}`, '/api/admin/applications/trainer-cert/', 'private_certs');
  if (!check.resolvedPath) {
    res.status(check.errorStatus || 404).json({ error: check.errorMessage || 'شهادة اعتماد المدرب غير موجودة' });
    return;
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(check.resolvedPath);
});

router.get('/applications/:id/trainer-certificate', requireAnyPermission(['applications', 'members']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معامل غير صالح' });
    return;
  }
  const row = db
    .prepare('SELECT id, trainer_certificate_url FROM membership_applications WHERE id = ?')
    .get(id) as { id: number; trainer_certificate_url?: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }
  const check = resolveProtectedUploadPath(
    row.trainer_certificate_url || '',
    '/api/admin/applications/trainer-cert/',
    'private_certs'
  );
  if (!check.resolvedPath) {
    res.status(check.errorStatus || 404).json({ error: check.errorMessage || 'تعذر تحميل الشهادة' });
    return;
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(check.resolvedPath);
});

router.get('/members/:id/trainer-certificate', requireAnyPermission(['applications', 'members']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معامل غير صالح' });
    return;
  }
  const member = db
    .prepare('SELECT id, email, national_id_number, trainer_certificate_url FROM members WHERE id = ?')
    .get(id) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  let certUrl = String(member.trainer_certificate_url || '').trim();
  if (!certUrl && (member.email || member.national_id_number)) {
    const appRow = db
      .prepare(
        `SELECT trainer_certificate_url FROM membership_applications
         WHERE (lower(email) = lower(?) AND email != '')
            OR (national_id_number = ? AND national_id_number != '')
         ORDER BY id DESC LIMIT 1`
      )
      .get(member.email || '', member.national_id_number || '') as { trainer_certificate_url?: string } | undefined;
    certUrl = String(appRow?.trainer_certificate_url || '').trim();
  }
  const check = resolveProtectedUploadPath(certUrl, '/api/admin/applications/trainer-cert/', 'private_certs');
  if (!check.resolvedPath) {
    res.status(check.errorStatus || 404).json({ error: check.errorMessage || 'شهادة اعتماد المدرب غير مرفقة' });
    return;
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(check.resolvedPath);
});

// Export ALL applications into formatted Arabic RTL XLSX (4 sheets)
router.get('/applications/export-xlsx', requirePermission('applications'), async (req: AuthedRequest, res: Response) => {
  try {
    const baseUrl = resolveBaseUrl(req);
    const allApps = db
      .prepare(
        `SELECT a.*, c1.name_ar as preferred_committee_name, c2.name_ar as assigned_committee_name
         FROM membership_applications a
         LEFT JOIN committees c1 ON c1.id = a.preferred_committee_id
         LEFT JOIN committees c2 ON c2.id = a.assigned_committee_id
         ORDER BY a.created_at DESC, a.id DESC`
      )
      .all() as any[];

    const acceptedApps = allApps.filter((a) => a.status === 'accepted');
    const underReviewApps = allApps.filter((a) => a.status === 'pending' || a.status === 'new' || a.status === 'needs_info');

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'مبادرة جيل رقمي آمن';
    workbook.lastModifiedBy = req.user?.email || 'admin';
    workbook.created = new Date();
    workbook.modified = new Date();

    const columnsDef = [
      { header: 'رقم الطلب', key: 'application_number', width: 18 },
      { header: 'تاريخ التقديم', key: 'created_at', width: 20 },
      { header: 'الاسم الرباعي', key: 'full_name', width: 28 },
      { header: 'السن', key: 'age', width: 10 },
      { header: 'الرقم القومي', key: 'national_id_number', width: 19 },
      { header: 'الهاتف', key: 'phone', width: 16 },
      { header: 'الواتساب', key: 'whatsapp', width: 16 },
      { header: 'البريد الإلكتروني', key: 'email', width: 28 },
      { header: 'المحافظة', key: 'governorate', width: 16 },
      { header: 'جهة الدراسة', key: 'university_school', width: 24 },
      { header: 'السنة الدراسية', key: 'graduation_year', width: 18 },
      { header: 'اللجنة المختارة', key: 'committee_name', width: 22 },
      { header: 'الخبرات', key: 'experiences', width: 30 },
      { header: 'المهارات', key: 'skills', width: 28 },
      { header: 'سبب الانضمام', key: 'reason', width: 32 },
      { header: 'الأهداف التعليمية', key: 'learning_goals', width: 30 },
      { header: 'الالتزام', key: 'commitment_level', width: 22 },
      { header: 'عدد الساعات الأسبوعية', key: 'availability', width: 22 },
      { header: 'المشاركات السابقة', key: 'previous_initiatives', width: 28 },
      { header: 'التعامل مع الاختلاف', key: 'conflict_handling', width: 30 },
      { header: 'نقاط التميز', key: 'distinctive_qualities', width: 30 },
      { header: 'الاستفسارات', key: 'inquiries_notes', width: 26 },
      { header: 'حالة الطلب', key: 'status_ar', width: 16 },
      { header: 'الملاحظات الإدارية', key: 'admin_notes', width: 30 },
      { header: 'عرفنا بنفسك', key: 'about_yourself', width: 32 },
      { header: 'ماذا تعرف عن المبادرة؟', key: 'about_initiative', width: 30 },
      { header: 'الأسئلة الإضافية', key: 'custom_answers_text', width: 28 },
      { header: 'توفر صورة البطاقة', key: 'id_photo_status', width: 24 },
      { header: 'رابط آمن لصورة البطاقة (للمسؤولين)', key: 'id_photo_secure_links', width: 42 },
      { header: 'التقديم لفريق التدريب', key: 'wants_training_team_ar', width: 20 },
      { header: 'مجال التدريب والتخصص', key: 'training_specialization', width: 26 },
      { header: 'سنوات الخبرة التدريبية', key: 'training_experience_years', width: 20 },
      { header: 'حالة طلب التدريب', key: 'trainer_request_status_ar', width: 18 },
      { header: 'ملاحظات مراجعة التدريب', key: 'trainer_review_notes', width: 26 },
      { header: 'شهادة اعتماد المدرب (رابط آمن)', key: 'trainer_cert_secure_link', width: 42 },
      { header: 'التقديم للهيكل الإداري', key: 'wants_admin_role_ar', width: 20 },
      { header: 'المنصب الإداري المطلوب', key: 'requested_admin_role', width: 24 },
      { header: 'الإدارة أو القسم المطلوب', key: 'requested_admin_department', width: 24 },
      { header: 'محافظة العمل الإداري', key: 'requested_admin_governorate', width: 20 },
      { header: 'الخبرات الإدارية والقيادية', key: 'admin_leadership_experience', width: 32 },
      { header: 'المهارات والقدرات الإدارية', key: 'admin_skills_summary', width: 30 },
      { header: 'سبب الرغبة في المنصب', key: 'admin_role_motivation', width: 30 },
      { header: 'حالة طلب المنصب الإداري', key: 'admin_role_request_status_ar', width: 20 },
      { header: 'المنصب الفعلي المعتمد', key: 'approved_admin_role', width: 24 }
    ];

    const buildAppRow = (a: any) => {
      const hasFront = Boolean(a.national_id_front_url);
      const hasBack = Boolean(a.national_id_back_url);
      const idStatus =
        hasFront && hasBack
          ? 'الوجه الأمامي والخلفي متوفران'
          : hasFront
            ? 'الوجه الأمامي فقط متوفر'
            : hasBack
              ? 'الوجه الخلفي فقط متوفر'
              : 'غير مرفقة';
      const secureLinks: string[] = [];
      if (hasFront) secureLinks.push(`الأمامي: ${baseUrl}/api/admin/applications/${a.id}/id-photo/front`);
      if (hasBack) secureLinks.push(`الخلفي: ${baseUrl}/api/admin/applications/${a.id}/id-photo/back`);
      const trainerCertLink = a.trainer_certificate_url
        ? `${baseUrl}/api/admin/applications/${a.id}/trainer-certificate`
        : 'غير مرفقة';

      return {
        application_number: safeExcelValue(a.application_number),
        created_at: safeExcelValue(a.created_at),
        full_name: safeExcelValue(a.full_name),
        age: safeExcelValue(a.age),
        national_id_number: safeExcelValue(a.national_id_number),
        phone: safeExcelValue(a.phone),
        whatsapp: safeExcelValue(a.whatsapp),
        email: safeExcelValue(a.email),
        governorate: safeExcelValue(a.governorate),
        university_school: safeExcelValue(a.university_school),
        graduation_year: safeExcelValue(a.graduation_year),
        committee_name: safeExcelValue(a.assigned_committee_name || a.preferred_committee_name || ''),
        experiences: safeExcelValue(a.experiences),
        skills: safeExcelValue(a.skills),
        reason: safeExcelValue(a.reason),
        learning_goals: safeExcelValue(a.learning_goals),
        commitment_level: safeExcelValue(a.commitment_level),
        availability: safeExcelValue(a.availability),
        previous_initiatives: safeExcelValue(a.previous_initiatives),
        conflict_handling: safeExcelValue(a.conflict_handling),
        distinctive_qualities: safeExcelValue(a.distinctive_qualities),
        inquiries_notes: safeExcelValue(a.inquiries_notes),
        status_ar: getApplicationStatusLabelAr(a.status),
        admin_notes: safeExcelValue(a.admin_notes),
        about_yourself: safeExcelValue(a.about_yourself),
        about_initiative: safeExcelValue(a.about_initiative),
        custom_answers_text: safeExcelValue(formatCustomAnswersText(a.custom_answers_json)),
        id_photo_status: idStatus,
        id_photo_secure_links: secureLinks.length > 0 ? secureLinks.join(' | ') : 'غير مرفقة',
        wants_training_team_ar: a.wants_training_team ? 'نعم' : 'لا',
        training_specialization: safeExcelValue(a.training_specialization || ''),
        training_experience_years: safeExcelValue(a.training_experience_years || ''),
        trainer_request_status_ar: getTrackStatusLabelAr(a.trainer_request_status, a.wants_training_team),
        trainer_review_notes: safeExcelValue(a.trainer_review_notes || ''),
        trainer_cert_secure_link: safeExcelValue(trainerCertLink),
        wants_admin_role_ar: a.wants_admin_role ? 'نعم' : 'لا',
        requested_admin_role: safeExcelValue(a.requested_admin_role || ''),
        requested_admin_department: safeExcelValue(a.requested_admin_department || ''),
        requested_admin_governorate: safeExcelValue(a.requested_admin_governorate || ''),
        admin_leadership_experience: safeExcelValue(a.admin_leadership_experience || ''),
        admin_skills_summary: safeExcelValue(a.admin_skills_summary || ''),
        admin_role_motivation: safeExcelValue(a.admin_role_motivation || ''),
        admin_role_request_status_ar: getTrackStatusLabelAr(a.admin_role_request_status, a.wants_admin_role),
        approved_admin_role: safeExcelValue(a.approved_admin_role || '')
      };
    };

    const populateApplicationsSheet = (sheetName: string, rows: any[]) => {
      const sheet = workbook.addWorksheet(sheetName, {
        views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
        properties: { defaultRowHeight: 22 }
      });

      sheet.columns = columnsDef.map((c) => ({ header: c.header, key: c.key, width: c.width }));
      const headerRow = sheet.getRow(1);
      headerRow.height = 30;
      headerRow.eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A192F' } };
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF1E293B' } },
          bottom: { style: 'medium', color: { argb: 'FF06B6D4' } },
          left: { style: 'thin', color: { argb: 'FF1E293B' } },
          right: { style: 'thin', color: { argb: 'FF1E293B' } }
        };
      });

      rows.forEach((item, idx) => {
        const mapped = buildAppRow(item);
        const row = sheet.addRow(mapped);
        const isEven = idx % 2 === 1;
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF0F172A' } };
          cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
          };
          if (isEven) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
          }
          // Highlight status column (#23)
          if (colNumber === 23) {
            cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
            if (item.status === 'accepted') {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
              cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF166534' } };
            } else if (item.status === 'rejected') {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
              cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF991B1B' } };
            } else if (item.status === 'pending' || item.status === 'needs_info') {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
              cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF92400E' } };
            } else if (item.status === 'new') {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
              cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF1E40AF' } };
            }
          }
        });
      });

      // Enable AutoFilter on header row across all columns
      sheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: columnsDef.length }
      };

      // Auto-adjust column widths cleanly within sensible bounds
      sheet.columns.forEach((col, cIdx) => {
        const baseWidth = columnsDef[cIdx]?.width || 18;
        let maxLen = String(columnsDef[cIdx]?.header || '').length + 4;
        col.eachCell?.({ includeEmpty: false }, (cell, rNum) => {
          if (rNum === 1) return;
          const len = String(cell.value ?? '').length;
          if (len > maxLen) maxLen = len;
        });
        col.width = Math.max(baseWidth, Math.min(maxLen + 3, 48));
      });
    };

    populateApplicationsSheet('جميع المتقدمين', allApps);
    populateApplicationsSheet('المقبولون', acceptedApps);
    populateApplicationsSheet('قيد المراجعة', underReviewApps);

    // Sheet 4: إحصائيات
    const statsSheet = workbook.addWorksheet('إحصائيات', {
      views: [{ rightToLeft: true }]
    });
    statsSheet.columns = [
      { width: 34 },
      { width: 22 },
      { width: 18 }
    ];

    const titleRow = statsSheet.addRow(['تقرير إحصائيات طلبات الانضمام — مبادرة جيل رقمي آمن', '', '']);
    statsSheet.mergeCells('A1:C1');
    titleRow.height = 32;
    titleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A192F' } };
    titleRow.getCell(1).font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    titleRow.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };

    const metaRow = statsSheet.addRow(['تاريخ وتوقيت التصدير', new Date().toISOString().replace('T', ' ').slice(0, 19), '']);
    metaRow.getCell(1).font = { bold: true };
    metaRow.eachCell((c) => { c.alignment = { horizontal: 'right', vertical: 'middle' }; });
    statsSheet.addRow([]);

    const statusHeader = statsSheet.addRow(['المؤشر / حالة الطلب', 'العدد', 'النسبة']);
    statusHeader.height = 26;
    statusHeader.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    });

    const total = allApps.length;
    const pct = (n: number) => (total > 0 ? `${((n / total) * 100).toFixed(1)}%` : '0%');
    const newCount = allApps.filter((a) => a.status === 'new').length;
    const pendingCount = allApps.filter((a) => a.status === 'pending').length;
    const needsInfoCount = allApps.filter((a) => a.status === 'needs_info').length;
    const acceptedCount = acceptedApps.length;
    const rejectedCount = allApps.filter((a) => a.status === 'rejected').length;
    const withIdPhotosCount = allApps.filter((a) => Boolean(a.national_id_front_url) || Boolean(a.national_id_back_url)).length;
    const trainingApplicantsCount = allApps.filter((a) => Boolean(a.wants_training_team)).length;
    const adminApplicantsCount = allApps.filter((a) => Boolean(a.wants_admin_role)).length;
    const ages = allApps.map((a) => Number(a.age)).filter((n) => Number.isFinite(n) && n > 0 && n < 100);
    const avgAge = ages.length > 0 ? (ages.reduce((s, v) => s + v, 0) / ages.length).toFixed(1) : 'غير متوفر';

    const kpis: [string, string | number, string][] = [
      ['إجمالي المتقدمين', total, '100%'],
      ['جديد', newCount, pct(newCount)],
      ['قيد المراجعة', pendingCount, pct(pendingCount)],
      ['مقبول', acceptedCount, pct(acceptedCount)],
      ['مرفوض', rejectedCount, pct(rejectedCount)],
      ['استكمال بيانات', needsInfoCount, pct(needsInfoCount)],
      ['المتقدمون لفريق التدريب والتأهيل', trainingApplicantsCount, pct(trainingApplicantsCount)],
      ['المتقدمون للهيكل الإداري (نواب – مساعدين)', adminApplicantsCount, pct(adminApplicantsCount)],
      ['أرفقوا صورة البطاقة الشخصية (أمامي/خلفي)', withIdPhotosCount, pct(withIdPhotosCount)],
      ['متوسط السن للمتقدمين', avgAge, '-']
    ];
    for (const k of kpis) {
      const r = statsSheet.addRow(k);
      r.eachCell((c) => {
        c.alignment = { horizontal: 'right', vertical: 'middle' };
        c.border = { bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } } };
      });
    }

    statsSheet.addRow([]);
    const govHeader = statsSheet.addRow(['توزيع المتقدمين حسب المحافظة', 'عدد المتقدمين', 'النسبة']);
    govHeader.height = 24;
    govHeader.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    });
    const govCounts = new Map<string, number>();
    for (const a of allApps) {
      const g = String(a.governorate || '').trim() || 'غير محدد';
      govCounts.set(g, (govCounts.get(g) || 0) + 1);
    }
    for (const [gov, count] of Array.from(govCounts.entries()).sort((a, b) => b[1] - a[1])) {
      const r = statsSheet.addRow([gov, count, pct(count)]);
      r.eachCell((c) => { c.alignment = { horizontal: 'right', vertical: 'middle' }; });
    }

    statsSheet.addRow([]);
    const comHeader = statsSheet.addRow(['توزيع المتقدمين حسب اللجنة المختارة', 'عدد المتقدمين', 'النسبة']);
    comHeader.height = 24;
    comHeader.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    });
    const comCounts = new Map<string, number>();
    for (const a of allApps) {
      const cname = String(a.assigned_committee_name || a.preferred_committee_name || '').trim() || 'غير محدد';
      comCounts.set(cname, (comCounts.get(cname) || 0) + 1);
    }
    for (const [cname, count] of Array.from(comCounts.entries()).sort((a, b) => b[1] - a[1])) {
      const r = statsSheet.addRow([cname, count, pct(count)]);
      r.eachCell((c) => { c.alignment = { horizontal: 'right', vertical: 'middle' }; });
    }

    logAudit(req, 'export_applications_xlsx', 'membership_application', 'all', {
      totalCount: allApps.length,
      acceptedCount: acceptedApps.length,
      underReviewCount: underReviewApps.length
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const dateTag = new Date().toISOString().slice(0, 10);
    const asciiName = `sdg-applications-${dateTag}.xlsx`;
    const utfName = encodeURIComponent(`طلبات-انضمام-جيل-رقمي-آمن-${dateTag}.xlsx`);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${utfName}`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('Error exporting applications XLSX:', err);
    res.status(500).json({ error: 'حدث خطأ أثناء إنشاء ملف Excel' });
  }
});

router.patch('/applications/:id', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const appRow = db.prepare('SELECT * FROM membership_applications WHERE id = ?').get(id) as any;
  if (!appRow) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }

  const b = req.body;
  const { status, assigned_committee_id, position_title, admin_notes, issue_card } = b;
  const nextStatus = status || appRow.status;
  const committeeId =
    assigned_committee_id !== undefined
      ? assigned_committee_id
        ? Number(assigned_committee_id)
        : null
      : appRow.assigned_committee_id || appRow.preferred_committee_id;

  const nextWantsTraining =
    b.wants_training_team !== undefined ? (b.wants_training_team ? 1 : 0) : Number(appRow.wants_training_team || 0);
  const effectiveTrainerCert = String(b.trainer_certificate_url ?? appRow.trainer_certificate_url ?? '').trim();
  const nextTrainerStatus =
    b.trainer_request_status !== undefined
      ? normalizeTrackStatus(b.trainer_request_status, nextWantsTraining ? 'pending' : 'none')
      : normalizeTrackStatus(appRow.trainer_request_status, nextWantsTraining ? 'pending' : 'none');

  if (nextTrainerStatus === 'approved' && !effectiveTrainerCert) {
    res.status(400).json({
      error: 'لا يُسمح باعتماد المتقدم كمدرب قبل إرفاق شهادة اعتماد المدرب والتحقق منها'
    });
    return;
  }

  const nextWantsAdmin =
    b.wants_admin_role !== undefined ? (b.wants_admin_role ? 1 : 0) : Number(appRow.wants_admin_role || 0);
  const nextAdminRoleStatus =
    b.admin_role_request_status !== undefined
      ? normalizeTrackStatus(b.admin_role_request_status, nextWantsAdmin ? 'pending' : 'none')
      : normalizeTrackStatus(appRow.admin_role_request_status, nextWantsAdmin ? 'pending' : 'none');
  const nextApprovedAdminRole =
    b.approved_admin_role !== undefined ? String(b.approved_admin_role || '').trim() : String(appRow.approved_admin_role || '').trim();

  db.prepare(
    `UPDATE membership_applications
     SET full_name = ?, age = ?, phone = ?, whatsapp = ?, email = ?, governorate = ?, area = ?,
         national_id_number = ?, qualification = ?, university_school = ?, major = ?, graduation_year = ?,
         preferred_committee_id = ?, skills = ?, experiences = ?, reason = ?, availability = ?,
         about_yourself = ?, about_initiative = ?, learning_goals = ?, commitment_level = ?,
         previous_initiatives = ?, conflict_handling = ?, distinctive_qualities = ?, inquiries_notes = ?,
         wants_training_team = ?, trainer_certificate_url = ?, training_specialization = ?, training_experience_years = ?,
         trainer_request_status = ?, trainer_review_notes = ?,
         wants_admin_role = ?, requested_admin_role = ?, requested_admin_department = ?, requested_admin_governorate = ?,
         admin_leadership_experience = ?, admin_skills_summary = ?, admin_role_motivation = ?,
         admin_role_request_status = ?, approved_admin_role = ?,
         status = ?, assigned_committee_id = ?, admin_notes = ?, reviewed_by = ?, reviewed_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.full_name ?? appRow.full_name,
    b.age ?? appRow.age ?? '',
    b.phone ?? appRow.phone,
    b.whatsapp ?? appRow.whatsapp,
    b.email ?? appRow.email,
    b.governorate ?? appRow.governorate,
    b.area ?? appRow.area,
    b.national_id_number ?? appRow.national_id_number,
    b.qualification ?? appRow.qualification,
    b.university_school ?? appRow.university_school,
    b.major ?? appRow.major,
    b.graduation_year ?? appRow.graduation_year,
    b.preferred_committee_id !== undefined
      ? b.preferred_committee_id
        ? Number(b.preferred_committee_id)
        : null
      : appRow.preferred_committee_id,
    b.skills ?? appRow.skills,
    b.experiences ?? appRow.experiences,
    b.reason ?? appRow.reason,
    b.availability ?? appRow.availability ?? '',
    b.about_yourself ?? appRow.about_yourself ?? '',
    b.about_initiative ?? appRow.about_initiative ?? '',
    b.learning_goals ?? appRow.learning_goals ?? '',
    b.commitment_level ?? appRow.commitment_level ?? '',
    b.previous_initiatives ?? appRow.previous_initiatives ?? '',
    b.conflict_handling ?? appRow.conflict_handling ?? '',
    b.distinctive_qualities ?? appRow.distinctive_qualities ?? '',
    b.inquiries_notes ?? appRow.inquiries_notes ?? '',
    nextWantsTraining,
    effectiveTrainerCert,
    b.training_specialization ?? appRow.training_specialization ?? '',
    b.training_experience_years ?? appRow.training_experience_years ?? '',
    nextTrainerStatus,
    b.trainer_review_notes ?? appRow.trainer_review_notes ?? '',
    nextWantsAdmin,
    b.requested_admin_role ?? appRow.requested_admin_role ?? '',
    b.requested_admin_department ?? appRow.requested_admin_department ?? '',
    b.requested_admin_governorate ?? appRow.requested_admin_governorate ?? '',
    b.admin_leadership_experience ?? appRow.admin_leadership_experience ?? '',
    b.admin_skills_summary ?? appRow.admin_skills_summary ?? '',
    b.admin_role_motivation ?? appRow.admin_role_motivation ?? '',
    nextAdminRoleStatus,
    nextApprovedAdminRole,
    nextStatus,
    committeeId || null,
    admin_notes ?? appRow.admin_notes,
    req.user?.email || '',
    id
  );

  const savedApp = (db.prepare('SELECT * FROM membership_applications WHERE id = ?').get(id) as any) || appRow;

  const existingMember = db
    .prepare("SELECT * FROM members WHERE lower(email) = lower(?) OR (phone = ? AND phone != '') OR (national_id_number = ? AND national_id_number != '')")
    .get(savedApp.email, savedApp.phone, savedApp.national_id_number || '') as any;

  // Determine explicit approved position: NEVER auto-grant requested_admin_role unless approved
  const resolvedApprovedPosition =
    nextAdminRoleStatus === 'approved' && nextApprovedAdminRole
      ? nextApprovedAdminRole
      : position_title && String(position_title).trim()
        ? String(position_title).trim()
        : existingMember?.position_title || 'عضو عامل';

  let createdMember: any = null;
  let createdCard: any = null;

  if (existingMember) {
    db.prepare(
      `UPDATE members SET
        full_name = ?, age = ?, phone = ?, whatsapp = ?, email = ?, governorate = ?, area = ?,
        national_id_number = ?, qualification = ?, university_school = ?, major = ?, graduation_year = ?,
        committee_id = COALESCE(?, committee_id),
        position_title = ?,
        wants_training_team = ?, trainer_certificate_url = ?, training_specialization = ?, training_experience_years = ?,
        trainer_request_status = ?, trainer_review_notes = ?,
        wants_admin_role = ?, requested_admin_role = ?, requested_admin_department = ?, requested_admin_governorate = ?,
        admin_leadership_experience = ?, admin_skills_summary = ?, admin_role_motivation = ?,
        admin_role_request_status = ?, approved_admin_role = ?
       WHERE id = ?`
    ).run(
      savedApp.full_name,
      savedApp.age || existingMember.age || '',
      savedApp.phone,
      savedApp.whatsapp || existingMember.whatsapp || '',
      savedApp.email,
      savedApp.governorate || existingMember.governorate || '',
      savedApp.area || existingMember.area || '',
      savedApp.national_id_number || existingMember.national_id_number || '',
      savedApp.qualification || existingMember.qualification || '',
      savedApp.university_school || existingMember.university_school || '',
      savedApp.major || existingMember.major || '',
      savedApp.graduation_year || existingMember.graduation_year || '',
      committeeId || null,
      resolvedApprovedPosition,
      savedApp.wants_training_team ? 1 : 0,
      savedApp.trainer_certificate_url || '',
      savedApp.training_specialization || '',
      savedApp.training_experience_years || '',
      savedApp.trainer_request_status || 'none',
      savedApp.trainer_review_notes || '',
      savedApp.wants_admin_role ? 1 : 0,
      savedApp.requested_admin_role || '',
      savedApp.requested_admin_department || '',
      savedApp.requested_admin_governorate || '',
      savedApp.admin_leadership_experience || '',
      savedApp.admin_skills_summary || '',
      savedApp.admin_role_motivation || '',
      savedApp.admin_role_request_status || 'none',
      savedApp.approved_admin_role || '',
      existingMember.id
    );
    createdMember = db.prepare('SELECT * FROM members WHERE id = ?').get(existingMember.id);
  } else if (nextStatus === 'accepted') {
    const matchedUser = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(savedApp.email) as { id: number } | undefined;
    const memberNumber = generateNextMemberNumber();
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const mRes = db
      .prepare(
        `INSERT INTO members (
           user_id, member_number, full_name, age, avatar_url, birth_date, gender, governorate, area,
           phone, whatsapp, email, qualification, university_school, major, graduation_year,
           national_id_number, national_id_front_url, national_id_back_url,
           wants_training_team, trainer_certificate_url, training_specialization, training_experience_years,
           trainer_request_status, trainer_review_notes,
           wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
           admin_leadership_experience, admin_skills_summary, admin_role_motivation,
           admin_role_request_status, approved_admin_role,
           committee_id, position_title, status, joined_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', date('now'), ?)`
      )
      .run(
        matchedUser?.id || null,
        memberNumber,
        savedApp.full_name,
        savedApp.age || '',
        savedApp.avatar_url || '',
        savedApp.birth_date || '',
        savedApp.gender || '',
        savedApp.governorate || '',
        savedApp.area || '',
        savedApp.phone,
        savedApp.whatsapp || '',
        savedApp.email,
        savedApp.qualification || '',
        savedApp.university_school || '',
        savedApp.major || '',
        savedApp.graduation_year || '',
        savedApp.national_id_number || '',
        savedApp.national_id_front_url || '',
        savedApp.national_id_back_url || '',
        savedApp.wants_training_team ? 1 : 0,
        savedApp.trainer_certificate_url || '',
        savedApp.training_specialization || '',
        savedApp.training_experience_years || '',
        savedApp.trainer_request_status || 'none',
        savedApp.trainer_review_notes || '',
        savedApp.wants_admin_role ? 1 : 0,
        savedApp.requested_admin_role || '',
        savedApp.requested_admin_department || '',
        savedApp.requested_admin_governorate || '',
        savedApp.admin_leadership_experience || '',
        savedApp.admin_skills_summary || '',
        savedApp.admin_role_motivation || '',
        savedApp.admin_role_request_status || 'none',
        savedApp.approved_admin_role || '',
        committeeId || null,
        resolvedApprovedPosition,
        expiresAt
      );

    createdMember = db.prepare('SELECT * FROM members WHERE id = ?').get(mRes.lastInsertRowid);

    if (committeeId) {
      db.prepare(
        `INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url)
         VALUES (?, ?, ?, ?, ?)`
      ).run(committeeId, createdMember.id, savedApp.full_name, resolvedApprovedPosition || 'عضو لجنة', savedApp.avatar_url || '');
    }

    if (issue_card !== false) {
      const cardRes = issueOrUpdateSingleCardForMember({
        memberId: createdMember.id,
        expiryDate: expiresAt,
        issuedBy: req.user?.email || '',
        reissue: false
      });
      createdCard = cardRes?.card || null;
    }
  }

  const notifTitle =
    nextStatus === 'accepted'
      ? 'تم قبول طلب العضوية في مبادرة جيل رقمي آمن'
      : nextStatus === 'rejected'
        ? 'تحديث بشأن طلب العضوية'
        : nextStatus === 'needs_info'
          ? 'مطلوب استكمال بيانات طلب العضوية'
          : 'تحديث حالة طلب الانضمام';
  const notifMessage =
    nextStatus === 'accepted'
      ? `تهانينا ${savedApp.full_name}! تم قبول طلبك رقم ${savedApp.application_number}${createdMember ? ` وإصدار رقم العضوية ${createdMember.member_number}` : ''}.`
      : admin_notes || `حالة طلبك (${savedApp.application_number}) أصبحت: ${getApplicationStatusLabelAr(nextStatus)}`;

  db.prepare(
    `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
     VALUES (?, ?, ?, 'application', ?)`
  ).run(savedApp.email, notifTitle, notifMessage, savedApp.application_number);

  logAudit(req, `application_${nextStatus}`, 'membership_application', id, {
    application_number: appRow.application_number,
    previous_status: appRow.status,
    next_status: nextStatus,
    trainer_request_status: savedApp.trainer_request_status,
    admin_role_request_status: savedApp.admin_role_request_status,
    approved_admin_role: savedApp.approved_admin_role,
    committeeId,
    createdMember: createdMember?.member_number
  });

  res.json({ success: true, application: savedApp, member: createdMember, card: createdCard });
});

router.delete('/applications/:id', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  logAudit(req, 'blocked_hard_delete', 'membership_application', id, {
    reason: 'hard_delete_disabled_use_archive'
  });
  res.status(403).json({
    error: 'الحذف النهائي لطلبات الانضمام معطل لحماية السجلات؛ يمكنك استخدام «الأرشفة» للحفاظ على الطلب وإمكانية استعادته في أي وقت.'
  });
});

router.post('/applications/:id/archive', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, application_number, full_name FROM membership_applications WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }
  const reason = String(req.body?.reason || '').trim();
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  db.prepare(
    `UPDATE membership_applications
     SET is_archived = 1, archived_at = ?, archived_by = ?, archive_reason = ?
     WHERE id = ?`
  ).run(nowStr, req.user?.email || 'admin', reason, id);
  logAudit(req, 'archive_application', 'membership_application', id, {
    application_number: existing.application_number,
    full_name: existing.full_name,
    reason
  });
  res.json({ success: true, message: 'تمت أرشفة الطلب بنجاح مع الحفاظ على كامل بياناته' });
});

router.post('/applications/:id/restore', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, application_number, full_name FROM membership_applications WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }
  db.prepare(
    `UPDATE membership_applications
     SET is_archived = 0, archived_at = '', archived_by = '', archive_reason = ''
     WHERE id = ?`
  ).run(id);
  logAudit(req, 'restore_application', 'membership_application', id, {
    application_number: existing.application_number,
    full_name: existing.full_name
  });
  res.json({ success: true, message: 'تمت استعادة الطلب من الأرشيف بنجاح ✓' });
});

// ==================== JOIN FORM QUESTIONS ====================
router.get('/join-questions', requirePermission('applications'), (_req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM join_questions ORDER BY sort_order ASC, id ASC').all());
});

router.post('/join-questions', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  if (!b.question_ar) {
    res.status(400).json({ error: 'نص السؤال مطلوب' });
    return;
  }
  const opts = Array.isArray(b.options)
    ? JSON.stringify(b.options)
    : typeof b.options_text === 'string'
      ? JSON.stringify(b.options_text.split('\n').map((s: string) => s.trim()).filter(Boolean))
      : '[]';
  const info = db
    .prepare(
      `INSERT INTO join_questions (question_ar, question_en, field_type, options_json, placeholder_ar, is_required, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.question_ar).trim(),
      b.question_en || '',
      b.field_type || 'text',
      opts,
      b.placeholder_ar || '',
      b.is_required ? 1 : 0,
      Number(b.sort_order || 0),
      b.is_active !== false ? 1 : 0
    );
  logAudit(req, 'create', 'join_question', info.lastInsertRowid);
  res.json(db.prepare('SELECT * FROM join_questions WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/join-questions/:id', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM join_questions WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'السؤال غير موجود' });
    return;
  }
  const b = req.body;
  const opts = Array.isArray(b.options)
    ? JSON.stringify(b.options)
    : typeof b.options_text === 'string'
      ? JSON.stringify(b.options_text.split('\n').map((s: string) => s.trim()).filter(Boolean))
      : existing.options_json;
  db.prepare(
    `UPDATE join_questions SET question_ar = ?, question_en = ?, field_type = ?, options_json = ?,
      placeholder_ar = ?, is_required = ?, sort_order = ?, is_active = ? WHERE id = ?`
  ).run(
    b.question_ar ?? existing.question_ar,
    b.question_en ?? existing.question_en,
    b.field_type ?? existing.field_type,
    opts,
    b.placeholder_ar ?? existing.placeholder_ar,
    b.is_required !== undefined ? (b.is_required ? 1 : 0) : existing.is_required,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  logAudit(req, 'update', 'join_question', id);
  res.json(db.prepare('SELECT * FROM join_questions WHERE id = ?').get(id));
});

router.delete('/join-questions/:id', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM join_questions WHERE id = ?').run(id);
  logAudit(req, 'delete', 'join_question', id);
  res.json({ success: true });
});

// ==================== MEMBERS ====================
function getMemberStatusLabelAr(status: string): string {
  switch (status) {
    case 'active':
      return 'مقبول (نشط)';
    case 'suspended':
      return 'موقوف';
    case 'expired':
      return 'منتهي';
    case 'archived':
      return 'مؤرشف';
    default:
      return status || 'غير محدد';
  }
}

function getCardStatusLabelAr(status: string | null | undefined): string {
  if (!status) return 'لم يُصدر بعد';
  switch (status) {
    case 'active':
      return 'فعّال';
    case 'suspended':
      return 'موقوف';
    case 'archived':
      return 'مؤرشف';
    default:
      return status;
  }
}

router.get('/members/stats', requirePermission('members'), (req: AuthedRequest, res: Response) => {
  const scopeId = getAdminCommitteeScope(req.user);
  const scopeWhere = scopeId ? ' AND m.committee_id = ?' : '';
  const scopeParams = scopeId ? [scopeId] : [];

  const totalMembers = (db.prepare(`SELECT COUNT(*) as c FROM members m WHERE m.status != 'archived'${scopeWhere}`).get(...scopeParams) as { c: number }).c;
  const acceptedMembers = (db.prepare(`SELECT COUNT(*) as c FROM members m WHERE m.status = 'active'${scopeWhere}`).get(...scopeParams) as { c: number }).c;
  const nonActiveMembers = (db.prepare(`SELECT COUNT(*) as c FROM members m WHERE m.status NOT IN ('active', 'archived')${scopeWhere}`).get(...scopeParams) as { c: number }).c;
  const archivedMembers = (db.prepare(`SELECT COUNT(*) as c FROM members m WHERE m.status = 'archived'${scopeWhere}`).get(...scopeParams) as { c: number }).c;
  const certifiedTrainersCount = (db.prepare(`SELECT COUNT(*) as c FROM members m WHERE m.status != 'archived' AND (m.is_certified_trainer = 1 OR m.trainer_request_status = 'approved')${scopeWhere}`).get(...scopeParams) as { c: number }).c;
  const leadershipCount = (db.prepare(`SELECT COUNT(*) as c FROM members m WHERE m.status = 'active' AND (m.committee_role IN ('president','vice_president','assistant_president','committee_head','committee_vp','committee_assistant') OR m.position_title LIKE '%رئيس%' OR m.position_title LIKE '%نائب%' OR m.position_title LIKE '%مساعد%')${scopeWhere}`).get(...scopeParams) as { c: number }).c;
  const pendingPhotoReviewCount = (db.prepare(`SELECT COUNT(*) as c FROM members m WHERE m.status != 'archived' AND m.avatar_approval_status = 'pending' AND m.pending_avatar_url != ''${scopeWhere}`).get(...scopeParams) as { c: number }).c;

  const appScopeWhere = scopeId ? ' AND COALESCE(assigned_committee_id, preferred_committee_id) = ?' : '';
  const pendingOrRejectedApps = (
    db
      .prepare(`SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0 AND status IN ('new', 'pending', 'needs_info', 'rejected')${appScopeWhere}`)
      .get(...scopeParams) as { c: number }
  ).c;
  const archivedApplications = (
    db.prepare(`SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 1${appScopeWhere}`).get(...scopeParams) as { c: number }
  ).c;
  const activeCardsCount = (
    db
      .prepare(`SELECT COUNT(*) as c FROM membership_cards mc JOIN members m ON m.id = mc.member_id WHERE mc.status = 'active'${scopeWhere}`)
      .get(...scopeParams) as { c: number }
  ).c;
  const membersWithoutCardCount = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM members m
         WHERE m.status = 'active'${scopeWhere}
           AND NOT EXISTS (SELECT 1 FROM membership_cards mc WHERE mc.member_id = m.id)`
      )
      .get(...scopeParams) as { c: number }
  ).c;

  const committeeBreakdown = db
    .prepare(
      `SELECT c.id, c.slug, c.name_ar, c.sort_order,
              COUNT(CASE WHEN m.status != 'archived' THEN 1 END) as members_count,
              COUNT(CASE WHEN m.status = 'active' AND (m.committee_role IN ('committee_head','committee_vp','committee_assistant') OR m.position_title LIKE '%رئيس%' OR m.position_title LIKE '%نائب%' OR m.position_title LIKE '%مساعد%') THEN 1 END) as leaders_count,
              COUNT(CASE WHEN m.status != 'archived' AND (m.is_certified_trainer = 1 OR m.trainer_request_status = 'approved') THEN 1 END) as trainers_count
       FROM committees c
       LEFT JOIN members m ON m.committee_id = c.id
       ${scopeId ? 'WHERE c.id = ?' : ''}
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all(...scopeParams);

  res.json({
    scopeCommitteeId: scopeId,
    totalMembers,
    acceptedMembers,
    nonActiveMembers,
    archivedMembers,
    archivedApplications,
    pendingOrRejectedApps,
    pendingOrRejectedCount: nonActiveMembers + pendingOrRejectedApps,
    activeCardsCount,
    membersWithoutCardCount,
    certifiedTrainersCount,
    leadershipCount,
    pendingPhotoReviewCount,
    committeeBreakdown
  });
});

// Export 6 Styled Arabic RTL Excel (.xlsx) Institutional Reports
router.get('/members/export-xlsx', requireAnyPermission(['members:export', 'members']), async (req: AuthedRequest, res: Response) => {
  try {
    const baseUrl = resolveBaseUrl(req);
    const scopeId = getAdminCommitteeScope(req.user);
    const reportType = String(req.query.report || 'all').trim();
    const requestedCommitteeId = req.query.committee_id ? Number(req.query.committee_id) : 0;
    const effectiveCommitteeId = scopeId || (requestedCommitteeId > 0 ? requestedCommitteeId : 0);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'مبادرة جيل رقمي آمن';
    workbook.created = new Date();
    const exportTimestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

    const styleBannerHeader = (sheet: ExcelJS.Worksheet, title: string, meta: string, colHeaders: { header: string; key: string; width: number }[]) => {
      const lastCol = excelColLetter(colHeaders.length);
      sheet.columns = colHeaders.map((c) => ({ key: c.key, width: c.width }));
      const r1 = sheet.addRow([title]);
      sheet.mergeCells(`A1:${lastCol}1`);
      r1.height = 30;
      r1.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A192F' } };
      r1.getCell(1).font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
      r1.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };

      const r2 = sheet.addRow([meta]);
      sheet.mergeCells(`A2:${lastCol}2`);
      r2.height = 22;
      r2.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      r2.getCell(1).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
      r2.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };

      const r3 = sheet.addRow(colHeaders.map((c) => c.header));
      r3.height = 28;
      r3.eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF1E293B' } },
          bottom: { style: 'medium', color: { argb: 'FF06B6D4' } },
          left: { style: 'thin', color: { argb: 'FF1E293B' } },
          right: { style: 'thin', color: { argb: 'FF1E293B' } }
        };
      });
      sheet.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: colHeaders.length } };
    };

    const styleDataRow = (row: ExcelJS.Row, idx: number) => {
      const isEven = idx % 2 === 1;
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF0F172A' } };
        cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
        };
        if (isEven) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      });
    };

    const whereMember = effectiveCommitteeId ? 'WHERE m.committee_id = ?' : '';
    const memberParams = effectiveCommitteeId ? [effectiveCommitteeId] : [];
    const allMembers = db
      .prepare(
        `SELECT m.*, c.name_ar as committee_name,
                mc.card_number, mc.issue_date as card_issue_date, mc.expiry_date as card_expiry_date,
                mc.status as card_status
         FROM members m
         LEFT JOIN committees c ON c.id = m.committee_id
         LEFT JOIN membership_cards mc ON mc.member_id = m.id
         ${whereMember}
         ORDER BY CAST(CASE WHEN m.member_number GLOB '[0-9]*' THEN m.member_number ELSE '9999999' END AS INTEGER) ASC, m.id ASC`
      )
      .all(...memberParams) as any[];

    const addMembersWorksheet = (sheetTitle: string, rows: any[], bannerTitle: string) => {
      const sheet = workbook.addWorksheet(sheetTitle, {
        views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
        properties: { defaultRowHeight: 22 }
      });
      const cols = [
        { header: 'مسلسل', key: 'serial', width: 9 },
        { header: 'رقم العضوية', key: 'member_number', width: 15 },
        { header: 'الاسم بالكامل', key: 'full_name', width: 28 },
        { header: 'البريد الإلكتروني', key: 'email', width: 28 },
        { header: 'رقم الهاتف', key: 'phone', width: 17 },
        { header: 'الواتساب', key: 'whatsapp', width: 17 },
        { header: 'المحافظة', key: 'governorate', width: 16 },
        { header: 'اللجنة', key: 'committee_name', width: 24 },
        { header: 'المنصب', key: 'position_title', width: 22 },
        { header: 'حالة العضوية', key: 'member_status_ar', width: 16 },
        { header: 'تاريخ الانضمام', key: 'joined_at', width: 15 },
        { header: 'تاريخ الانتهاء', key: 'expires_at', width: 15 },
        { header: 'حالة الكارنيه', key: 'card_status_ar', width: 15 },
        { header: 'حالة اعتماد الصورة', key: 'photo_status_ar', width: 18 },
        { header: 'مدرب معتمد', key: 'trainer_ar', width: 14 },
        { header: 'رابط الصورة', key: 'avatar_full_url', width: 38 }
      ];
      styleBannerHeader(sheet, bannerTitle, `تاريخ التصدير: ${exportTimestamp}   |   إجمالي السجلات: ${rows.length}`, cols);
      rows.forEach((m, idx) => {
        const rawAvatar = String(m.avatar_url || '').trim();
        const fullAvatarUrl = rawAvatar
          ? rawAvatar.startsWith('http') ? rawAvatar : `${baseUrl}${rawAvatar.startsWith('/') ? rawAvatar : `/${rawAvatar}`}`
          : 'غير متوفرة';
        const r = sheet.addRow({
          serial: idx + 1,
          member_number: safeExcelValue(m.member_number),
          full_name: safeExcelValue(m.full_name),
          email: safeExcelValue(m.email),
          phone: safeExcelValue(m.phone),
          whatsapp: safeExcelValue(m.whatsapp || ''),
          governorate: safeExcelValue(m.governorate || 'غير محدد'),
          committee_name: safeExcelValue(m.committee_name || 'القيادة العليا / عام'),
          position_title: safeExcelValue(m.position_title || 'عضو عامل'),
          member_status_ar: getMemberStatusLabelAr(m.status),
          joined_at: safeExcelValue(m.joined_at || String(m.created_at || '').slice(0, 10)),
          expires_at: safeExcelValue(m.expires_at || 'دائم'),
          card_status_ar: getCardStatusLabelAr(m.card_status),
          photo_status_ar: m.avatar_approval_status === 'pending' ? 'بانتظار الاعتماد' : m.avatar_approval_status === 'rejected' ? 'مرفوضة' : 'معتمدة',
          trainer_ar: m.is_certified_trainer || m.trainer_request_status === 'approved' ? 'نعم' : 'لا',
          avatar_full_url: safeExcelValue(fullAvatarUrl)
        });
        styleDataRow(r, idx);
        const stCell = r.getCell(10);
        stCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: m.status === 'active' ? 'FFDCFCE7' : 'FFFEE2E2' } };
        stCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: m.status === 'active' ? 'FF166534' : 'FF991B1B' } };
      });
    };

    const addSummarySheet = () => {
      const sheet = workbook.addWorksheet('الملخص الإحصائي العام', {
        views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
        properties: { defaultRowHeight: 22 }
      });
      const cols = [
        { header: 'مسلسل', key: 'serial', width: 10 },
        { header: 'اللجنة التخصصية', key: 'name_ar', width: 30 },
        { header: 'رئيس اللجنة', key: 'head_name', width: 26 },
        { header: 'إجمالي الأعضاء', key: 'total', width: 16 },
        { header: 'النشطون', key: 'active', width: 14 },
        { header: 'القيادات باللجنة', key: 'leaders', width: 18 },
        { header: 'المدربون المعتمدون', key: 'trainers', width: 20 },
        { header: 'الكارنيهات السارية', key: 'cards', width: 18 }
      ];
      const rows = db
        .prepare(
          `SELECT c.id, c.name_ar, c.head_name,
                  COUNT(CASE WHEN m.status != 'archived' THEN 1 END) as total,
                  COUNT(CASE WHEN m.status = 'active' THEN 1 END) as active,
                  COUNT(CASE WHEN m.status = 'active' AND (m.committee_role IN ('committee_head','committee_vp','committee_assistant') OR m.position_title LIKE '%رئيس%' OR m.position_title LIKE '%نائب%' OR m.position_title LIKE '%مساعد%') THEN 1 END) as leaders,
                  COUNT(CASE WHEN m.status != 'archived' AND (m.is_certified_trainer = 1 OR m.trainer_request_status = 'approved') THEN 1 END) as trainers,
                  COUNT(CASE WHEN mc.status = 'active' THEN 1 END) as cards
           FROM committees c
           LEFT JOIN members m ON m.committee_id = c.id
           LEFT JOIN membership_cards mc ON mc.member_id = m.id
           ${effectiveCommitteeId ? 'WHERE c.id = ?' : ''}
           GROUP BY c.id
           ORDER BY c.sort_order ASC, c.id ASC`
        )
        .all(...memberParams) as any[];
      styleBannerHeader(
        sheet,
        'التقرير الإحصائي للجان التخصصية العشر — مبادرة جيل رقمي آمن',
        `تاريخ التصدير: ${exportTimestamp}   |   عدد اللجان: ${rows.length}   |   إجمالي أعضاء المبادرة: ${allMembers.filter((m) => m.status !== 'archived').length}`,
        cols
      );
      rows.forEach((c, idx) => {
        const r = sheet.addRow({
          serial: idx + 1,
          name_ar: safeExcelValue(c.name_ar),
          head_name: safeExcelValue(c.head_name || 'لم يُعيَّن بعد'),
          total: Number(c.total || 0),
          active: Number(c.active || 0),
          leaders: Number(c.leaders || 0),
          trainers: Number(c.trainers || 0),
          cards: Number(c.cards || 0)
        });
        styleDataRow(r, idx);
      });
    };

    const addLeadershipSheet = () => {
      const sheet = workbook.addWorksheet('تقرير القيادات والهيكل التنظيمي', {
        views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
        properties: { defaultRowHeight: 22 }
      });
      const leaders = allMembers.filter(
        (m) =>
          m.status !== 'archived' &&
          (['president', 'vice_president', 'assistant_president', 'committee_head', 'committee_vp', 'committee_assistant'].includes(m.committee_role) ||
            /رئيس|نائب|مساعد/.test(String(m.position_title || '')))
      );
      const cols = [
        { header: 'مسلسل', key: 'serial', width: 9 },
        { header: 'رقم العضوية', key: 'member_number', width: 15 },
        { header: 'الاسم بالكامل', key: 'full_name', width: 28 },
        { header: 'النطاق / اللجنة', key: 'committee_name', width: 26 },
        { header: 'المنصب التنظيمي', key: 'position_title', width: 26 },
        { header: 'الهاتف', key: 'phone', width: 18 },
        { header: 'البريد الإلكتروني', key: 'email', width: 28 },
        { header: 'تاريخ الانضمام', key: 'joined_at', width: 16 },
        { header: 'حالة العضوية', key: 'status_ar', width: 16 }
      ];
      styleBannerHeader(
        sheet,
        'تقرير الهيكل القيادي والإداري — مبادرة جيل رقمي آمن',
        `تاريخ التصدير: ${exportTimestamp}   |   إجمالي القيادات النشطة: ${leaders.length}`,
        cols
      );
      leaders.forEach((m, idx) => {
        const r = sheet.addRow({
          serial: idx + 1,
          member_number: safeExcelValue(m.member_number),
          full_name: safeExcelValue(m.full_name),
          committee_name: safeExcelValue(m.committee_name || 'القيادة العليا للمبادرة'),
          position_title: safeExcelValue(m.position_title),
          phone: safeExcelValue(m.phone),
          email: safeExcelValue(m.email),
          joined_at: safeExcelValue(m.joined_at),
          status_ar: getMemberStatusLabelAr(m.status)
        });
        styleDataRow(r, idx);
      });
    };

    const addTrainersSheet = () => {
      const sheet = workbook.addWorksheet('تقرير المدربين المعتمدين', {
        views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
        properties: { defaultRowHeight: 22 }
      });
      const trainers = allMembers.filter(
        (m) => m.status !== 'archived' && (m.is_certified_trainer === 1 || m.wants_training_team === 1 || m.trainer_request_status === 'approved')
      );
      const cols = [
        { header: 'مسلسل', key: 'serial', width: 9 },
        { header: 'رقم العضوية', key: 'member_number', width: 15 },
        { header: 'الاسم بالكامل', key: 'full_name', width: 28 },
        { header: 'اللجنة', key: 'committee_name', width: 24 },
        { header: 'مجال التخصص التدريبي', key: 'spec', width: 28 },
        { header: 'سنوات الخبرة', key: 'years', width: 15 },
        { header: 'جهة اعتماد المدرب', key: 'issuer', width: 26 },
        { header: 'رقم الشهادة', key: 'cert_no', width: 20 },
        { header: 'حالة الاعتماد', key: 'req_status', width: 18 },
        { header: 'رابط الشهادة المحمي', key: 'cert_link', width: 40 }
      ];
      styleBannerHeader(
        sheet,
        'سجل المدربين المعتمدين ولجنة التدريب — مبادرة جيل رقمي آمن',
        `تاريخ التصدير: ${exportTimestamp}   |   إجمالي المدربين: ${trainers.length}`,
        cols
      );
      trainers.forEach((m, idx) => {
        const r = sheet.addRow({
          serial: idx + 1,
          member_number: safeExcelValue(m.member_number),
          full_name: safeExcelValue(m.full_name),
          committee_name: safeExcelValue(m.committee_name || 'عام'),
          spec: safeExcelValue(m.training_specialization || ''),
          years: safeExcelValue(m.training_experience_years || ''),
          issuer: safeExcelValue(m.cert_issuer || ''),
          cert_no: safeExcelValue(m.cert_number || ''),
          req_status: getTrackStatusLabelAr(m.trainer_request_status, 1),
          cert_link: m.trainer_certificate_url ? `${baseUrl}/api/admin/members/${m.id}/trainer-certificate` : 'غير مرفقة'
        });
        styleDataRow(r, idx);
      });
    };

    const addApplicationsSheet = () => {
      const apps = db
        .prepare(
          `SELECT a.*, COALESCE(c2.name_ar, c1.name_ar) as committee_name
           FROM membership_applications a
           LEFT JOIN committees c1 ON c1.id = a.preferred_committee_id
           LEFT JOIN committees c2 ON c2.id = a.assigned_committee_id
           ${effectiveCommitteeId ? 'WHERE COALESCE(a.assigned_committee_id, a.preferred_committee_id) = ?' : ''}
           ORDER BY a.created_at DESC, a.id DESC`
        )
        .all(...memberParams) as any[];
      const sheet = workbook.addWorksheet('تقرير طلبات الانضمام', {
        views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }],
        properties: { defaultRowHeight: 22 }
      });
      const cols = [
        { header: 'رقم الطلب', key: 'application_number', width: 20 },
        { header: 'الاسم بالكامل', key: 'full_name', width: 28 },
        { header: 'البريد الإلكتروني', key: 'email', width: 26 },
        { header: 'رقم الهاتف', key: 'phone', width: 18 },
        { header: 'المحافظة', key: 'governorate', width: 16 },
        { header: 'اللجنة المختارة', key: 'committee_name', width: 24 },
        { header: 'مدرب معتمد', key: 'certified_ar', width: 14 },
        { header: 'جهة ورقم الشهادة', key: 'cert_meta', width: 28 },
        { header: 'تاريخ التقديم', key: 'created_at', width: 20 },
        { header: 'حالة الطلب', key: 'status_ar', width: 18 }
      ];
      styleBannerHeader(
        sheet,
        'سجل طلبات الانضمام والتطوع — مبادرة جيل رقمي آمن',
        `تاريخ التصدير: ${exportTimestamp}   |   إجمالي الطلبات: ${apps.length}`,
        cols
      );
      apps.forEach((a, idx) => {
        const r = sheet.addRow({
          application_number: safeExcelValue(a.application_number),
          full_name: safeExcelValue(a.full_name),
          email: safeExcelValue(a.email),
          phone: safeExcelValue(a.phone),
          governorate: safeExcelValue(a.governorate || 'غير محدد'),
          committee_name: safeExcelValue(a.committee_name || 'عام'),
          certified_ar: a.is_certified_trainer || a.wants_training_team ? 'نعم' : 'لا',
          cert_meta: safeExcelValue([a.cert_issuer, a.cert_number].filter(Boolean).join(' — ') || '—'),
          created_at: safeExcelValue(String(a.created_at || '').slice(0, 19)),
          status_ar: getApplicationStatusLabelAr(a.status)
        });
        styleDataRow(r, idx);
      });
    };

    let filenameTag = 'all-members';
    if (reportType === 'committee') {
      const cName = allMembers[0]?.committee_name || 'اللجنة';
      addMembersWorksheet('أعضاء اللجنة', allMembers, `تقرير أعضاء ${cName} — مبادرة جيل رقمي آمن`);
      addSummarySheet();
      filenameTag = `committee-${effectiveCommitteeId || 'all'}`;
    } else if (reportType === 'leadership') {
      addLeadershipSheet();
      filenameTag = 'leadership-hierarchy';
    } else if (reportType === 'trainers') {
      addTrainersSheet();
      filenameTag = 'certified-trainers';
    } else if (reportType === 'applications') {
      addApplicationsSheet();
      filenameTag = 'membership-applications';
    } else if (reportType === 'summary') {
      addSummarySheet();
      filenameTag = 'executive-summary';
    } else {
      addMembersWorksheet('جميع الأعضاء', allMembers, 'سجل أعضاء مبادرة جيل رقمي آمن — التصدير الكامل للبيانات');
      addSummarySheet();
      addApplicationsSheet();
    }

    logAudit(req, 'export_members_xlsx', 'member', reportType, {
      reportType,
      effectiveCommitteeId,
      totalMembers: allMembers.length
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const dateTag = new Date().toISOString().slice(0, 10);
    const asciiName = `sdg-${filenameTag}-${dateTag}.xlsx`;
    const utfName = encodeURIComponent(`تقرير-جيل-رقمي-آمن-${filenameTag}-${dateTag}.xlsx`);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${utfName}`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('Error exporting members XLSX:', err);
    res.status(500).json({ error: 'حدث خطأ أثناء إنشاء ملف Excel للأعضاء' });
  }
});

router.get('/members', requirePermission('members'), (req: AuthedRequest, res: Response) => {
  const scopeId = getAdminCommitteeScope(req.user);
  const search = req.query.search ? `%${String(req.query.search).trim()}%` : '';
  const status = req.query.status ? String(req.query.status).trim() : '';
  const committeeId = scopeId || (req.query.committee_id ? Number(req.query.committee_id) : 0);
  const includeArchived = req.query.include_archived === '1';
  const photoStatus = req.query.photo_status ? String(req.query.photo_status).trim() : '';
  const positionFilter = req.query.position_filter ? String(req.query.position_filter).trim() : '';

  const sortMap: Record<string, string> = {
    member_number: "CAST(CASE WHEN m.member_number GLOB '[0-9]*' THEN m.member_number ELSE '9999999' END AS INTEGER)",
    full_name: 'm.full_name',
    joined_at: 'm.joined_at',
    created_at: 'm.created_at',
    status: 'm.status',
    committee_name: 'c.name_ar'
  };
  const sortCol = sortMap[String(req.query.sort_by || '')] || 'm.created_at';
  const sortDir = String(req.query.sort_dir || '').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  let sql = `
    SELECT m.*, c.name_ar as committee_name, c.slug as committee_slug,
      (CASE WHEN m.user_id IS NOT NULL OR EXISTS(SELECT 1 FROM users u WHERE lower(u.email) = lower(m.email) AND m.email != '') THEN 1 ELSE 0 END) as has_account,
      mc.id as card_id,
      mc.card_number as card_number,
      mc.status as card_status,
      mc.issue_date as card_issue_date,
      mc.expiry_date as card_expiry_date,
      mc.design_id as card_design_id
    FROM members m
    LEFT JOIN committees c ON c.id = m.committee_id
    LEFT JOIN membership_cards mc ON mc.member_id = m.id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (search) {
    sql += ' AND (m.full_name LIKE ? OR m.member_number LIKE ? OR m.email LIKE ? OR m.phone LIKE ?)';
    params.push(search, search, search, search);
  }
  if (status) {
    sql += ' AND m.status = ?';
    params.push(status);
  } else if (!includeArchived) {
    sql += " AND m.status != 'archived'";
  }
  if (committeeId) {
    sql += ' AND m.committee_id = ?';
    params.push(committeeId);
  }
  if (photoStatus) {
    sql += ' AND m.avatar_approval_status = ?';
    params.push(photoStatus);
  }
  if (positionFilter === 'leadership') {
    sql += " AND (m.committee_role IN ('president','vice_president','assistant_president','committee_head','committee_vp','committee_assistant') OR m.position_title LIKE '%رئيس%' OR m.position_title LIKE '%نائب%' OR m.position_title LIKE '%مساعد%')";
  } else if (positionFilter === 'head') {
    sql += " AND (m.committee_role IN ('president','committee_head') OR m.position_title = 'رئيس اللجنة' OR m.position_title = 'رئيس لجنة' OR m.position_title = 'رئيس المبادرة')";
  } else if (positionFilter === 'trainer') {
    sql += " AND (m.is_certified_trainer = 1 OR m.trainer_request_status = 'approved')";
  }

  sql += ` ORDER BY ${sortCol} ${sortDir}, m.id DESC`;
  res.json(db.prepare(sql).all(...params));
});

router.post('/members', requirePermission('members:create'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  if (!b.full_name) {
    res.status(400).json({ error: 'الاسم مطلوب' });
    return;
  }
  const memberNumber = (b.member_number && String(b.member_number).trim()) || generateNextMemberNumber();
  const isNoExpiry = Boolean(b.no_expiry) || String(b.position_title || '').includes('رئيس المبادرة');
  const expiresAt = isNoExpiry
    ? ''
    : b.expires_at || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const info = db
    .prepare(
      `INSERT INTO members (
        member_number, full_name, full_name_en, avatar_url, birth_date, gender, governorate, area,
        phone, whatsapp, email, national_id_number, qualification, university_school, major, graduation_year,
        committee_id, position_title, status, joined_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      memberNumber,
      b.full_name,
      b.full_name_en || '',
      b.avatar_url || '',
      b.birth_date || '',
      b.gender || '',
      b.governorate || '',
      b.area || '',
      b.phone || '',
      b.whatsapp || '',
      b.email || '',
      b.national_id_number || '',
      b.qualification || '',
      b.university_school || '',
      b.major || '',
      b.graduation_year || '',
      b.committee_id ? Number(b.committee_id) : null,
      b.position_title || 'عضو عامل',
      b.status || 'active',
      b.joined_at || new Date().toISOString().slice(0, 10),
      expiresAt
    );

  if (b.committee_id) {
    db.prepare(
      `INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url)
       VALUES (?, ?, ?, ?, ?)`
    ).run(Number(b.committee_id), info.lastInsertRowid, b.full_name, b.position_title || 'عضو لجنة', b.avatar_url || '');
  }

  logAudit(req, 'create', 'member', info.lastInsertRowid, { memberNumber });
  res.json(db.prepare('SELECT * FROM members WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/members/:id', requirePermission('members:edit'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const b = req.body;
  const nextMemberNumber =
    b.member_number && String(b.member_number).trim()
      ? String(b.member_number).trim()
      : existing.member_number;

  const nextWantsTraining =
    b.wants_training_team !== undefined ? (b.wants_training_team ? 1 : 0) : Number(existing.wants_training_team || 0);
  const effectiveTrainerCert = String(b.trainer_certificate_url ?? existing.trainer_certificate_url ?? '').trim();
  const nextTrainerStatus =
    b.trainer_request_status !== undefined
      ? normalizeTrackStatus(b.trainer_request_status, nextWantsTraining ? 'pending' : 'none')
      : normalizeTrackStatus(existing.trainer_request_status, nextWantsTraining ? 'pending' : 'none');

  if (nextTrainerStatus === 'approved' && !effectiveTrainerCert) {
    res.status(400).json({
      error: 'لا يُسمح باعتماد العضو كمدرب بدون وجود شهادة اعتماد مدرب معتمد مرفقة'
    });
    return;
  }

  const nextWantsAdmin =
    b.wants_admin_role !== undefined ? (b.wants_admin_role ? 1 : 0) : Number(existing.wants_admin_role || 0);
  const nextAdminRoleStatus =
    b.admin_role_request_status !== undefined
      ? normalizeTrackStatus(b.admin_role_request_status, nextWantsAdmin ? 'pending' : 'none')
      : normalizeTrackStatus(existing.admin_role_request_status, nextWantsAdmin ? 'pending' : 'none');
  const nextApprovedAdminRole =
    b.approved_admin_role !== undefined ? String(b.approved_admin_role || '').trim() : String(existing.approved_admin_role || '').trim();

  // Apply approved_admin_role to position_title when admin approves the role and position wasn't customized differently
  let nextPositionTitle = b.position_title !== undefined ? String(b.position_title).trim() : existing.position_title;
  if (
    nextAdminRoleStatus === 'approved' &&
    nextApprovedAdminRole &&
    (b.position_title === undefined || b.position_title === existing.position_title || !nextPositionTitle || nextPositionTitle === 'عضو عامل')
  ) {
    nextPositionTitle = nextApprovedAdminRole;
  }

  db.prepare(
    `UPDATE members SET
      member_number = ?, full_name = ?, full_name_en = ?, avatar_url = ?, birth_date = ?, gender = ?, governorate = ?, area = ?,
      phone = ?, whatsapp = ?, email = ?, national_id_number = ?, qualification = ?, university_school = ?, major = ?, graduation_year = ?,
      committee_id = ?, position_title = ?, status = ?, renewed_at = ?, expires_at = ?,
      wants_training_team = ?, trainer_certificate_url = ?, training_specialization = ?, training_experience_years = ?,
      trainer_request_status = ?, trainer_review_notes = ?,
      wants_admin_role = ?, requested_admin_role = ?, requested_admin_department = ?, requested_admin_governorate = ?,
      admin_leadership_experience = ?, admin_skills_summary = ?, admin_role_motivation = ?,
      admin_role_request_status = ?, approved_admin_role = ?
     WHERE id = ?`
  ).run(
    nextMemberNumber,
    b.full_name ?? existing.full_name,
    b.full_name_en ?? existing.full_name_en,
    b.avatar_url ?? existing.avatar_url,
    b.birth_date ?? existing.birth_date,
    b.gender ?? existing.gender,
    b.governorate ?? existing.governorate,
    b.area ?? existing.area,
    b.phone ?? existing.phone,
    b.whatsapp ?? existing.whatsapp,
    b.email ?? existing.email,
    b.national_id_number ?? existing.national_id_number,
    b.qualification ?? existing.qualification,
    b.university_school ?? existing.university_school,
    b.major ?? existing.major,
    b.graduation_year ?? existing.graduation_year,
    b.committee_id !== undefined ? (b.committee_id ? Number(b.committee_id) : null) : existing.committee_id,
    nextPositionTitle || 'عضو عامل',
    b.status ?? existing.status,
    b.renewed_at ?? existing.renewed_at,
    b.expires_at ?? existing.expires_at,
    nextWantsTraining,
    effectiveTrainerCert,
    b.training_specialization ?? existing.training_specialization ?? '',
    b.training_experience_years ?? existing.training_experience_years ?? '',
    nextTrainerStatus,
    b.trainer_review_notes ?? existing.trainer_review_notes ?? '',
    nextWantsAdmin,
    b.requested_admin_role ?? existing.requested_admin_role ?? '',
    b.requested_admin_department ?? existing.requested_admin_department ?? '',
    b.requested_admin_governorate ?? existing.requested_admin_governorate ?? '',
    b.admin_leadership_experience ?? existing.admin_leadership_experience ?? '',
    b.admin_skills_summary ?? existing.admin_skills_summary ?? '',
    b.admin_role_motivation ?? existing.admin_role_motivation ?? '',
    nextAdminRoleStatus,
    nextApprovedAdminRole,
    id
  );

  // Sync training/admin-role review back to matching membership application record if linked
  if (existing.email || existing.national_id_number) {
    db.prepare(
      `UPDATE membership_applications
       SET wants_training_team = ?, trainer_certificate_url = ?, training_specialization = ?, training_experience_years = ?,
           trainer_request_status = ?, trainer_review_notes = ?,
           wants_admin_role = ?, requested_admin_role = ?, requested_admin_department = ?, requested_admin_governorate = ?,
           admin_leadership_experience = ?, admin_skills_summary = ?, admin_role_motivation = ?,
           admin_role_request_status = ?, approved_admin_role = ?
       WHERE (lower(email) = lower(?) AND email != '')
          OR (national_id_number = ? AND national_id_number != '')`
    ).run(
      nextWantsTraining,
      effectiveTrainerCert,
      b.training_specialization ?? existing.training_specialization ?? '',
      b.training_experience_years ?? existing.training_experience_years ?? '',
      nextTrainerStatus,
      b.trainer_review_notes ?? existing.trainer_review_notes ?? '',
      nextWantsAdmin,
      b.requested_admin_role ?? existing.requested_admin_role ?? '',
      b.requested_admin_department ?? existing.requested_admin_department ?? '',
      b.requested_admin_governorate ?? existing.requested_admin_governorate ?? '',
      b.admin_leadership_experience ?? existing.admin_leadership_experience ?? '',
      b.admin_skills_summary ?? existing.admin_skills_summary ?? '',
      b.admin_role_motivation ?? existing.admin_role_motivation ?? '',
      nextAdminRoleStatus,
      nextApprovedAdminRole,
      existing.email || '',
      existing.national_id_number || ''
    );
  }

  logAudit(req, 'update', 'member', id, {
    status: b.status,
    trainer_request_status: nextTrainerStatus,
    admin_role_request_status: nextAdminRoleStatus,
    approved_admin_role: nextApprovedAdminRole
  });
  res.json(db.prepare('SELECT * FROM members WHERE id = ?').get(id));
});

router.delete('/members/:id', requirePermission('members:delete'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  logAudit(req, 'blocked_hard_delete', 'member', id, {
    reason: 'hard_delete_disabled_use_archive'
  });
  res.status(403).json({
    error: 'الحذف النهائي للأعضاء معطل لحماية السجلات وأرقام العضوية؛ استخدم «أرشفة العضو» لحفظ سجله وإمكانية استعادته لاحقًا.'
  });
});

router.post('/members/:id/archive', requireAnyPermission(['members:edit', 'members:delete']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, member_number, full_name, status FROM members WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const reason = String(req.body?.reason || '').trim();
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  db.transaction(() => {
    db.prepare(
      `UPDATE members
       SET status = 'archived', archived_at = ?, archived_by = ?, archive_reason = ?
       WHERE id = ?`
    ).run(nowStr, req.user?.email || 'admin', reason, id);
    db.prepare(
      `UPDATE membership_cards
       SET status = 'archived', archived_at = ?, archived_by = ?, archive_reason = ?
       WHERE member_id = ?`
    ).run(nowStr, req.user?.email || 'admin', reason, id);
  })();
  logAudit(req, 'archive_member', 'member', id, {
    member_number: existing.member_number,
    full_name: existing.full_name,
    previous_status: existing.status,
    reason
  });
  res.json({ success: true, message: `تمت أرشفة العضو ${existing.full_name} (${existing.member_number}) مع الحفاظ على رقمه وكارنيه.` });
});

router.post('/members/:id/restore', requireAnyPermission(['members:edit', 'members:delete']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, member_number, full_name, status FROM members WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  db.transaction(() => {
    db.prepare(
      `UPDATE members
       SET status = 'active', archived_at = '', archived_by = '', archive_reason = ''
       WHERE id = ?`
    ).run(id);
    db.prepare(
      `UPDATE membership_cards
       SET status = 'active', archived_at = '', archived_by = '', archive_reason = ''
       WHERE member_id = ? AND status = 'archived'`
    ).run(id);
  })();
  logAudit(req, 'restore_member', 'member', id, {
    member_number: existing.member_number,
    full_name: existing.full_name
  });
  res.json({ success: true, message: `تمت استعادة العضو ${existing.full_name} (${existing.member_number}) وتفعيل كارنيه بنجاح ✓` });
});

router.post('/members/:id/activate-account', requirePermission('members:edit'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const email = String(req.body.email || member.email || '').trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: 'يجب توفر بريد إلكتروني للعضو لتفعيل حسابه' });
    return;
  }
  let plainPassword = String(req.body.password || '').trim();
  if (!plainPassword) {
    plainPassword = `SDG@${crypto.randomBytes(4).toString('hex')}`;
  }
  if (plainPassword.length < 8) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
    return;
  }

  const hash = bcrypt.hashSync(plainPassword, 12);
  let targetUserId = member.user_id as number | null;
  const existingUser = targetUserId
    ? (db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as any)
    : (db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email) as any);

  if (existingUser) {
    db.prepare("UPDATE users SET password_hash = ?, status = 'active' WHERE id = ?").run(hash, existingUser.id);
    targetUserId = existingUser.id;
  } else {
    const uRes = db
      .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'member', 'active')")
      .run(member.full_name, email, hash);
    targetUserId = Number(uRes.lastInsertRowid);
  }

  db.prepare('UPDATE members SET user_id = ?, email = ? WHERE id = ?').run(targetUserId, email, id);
  logAudit(req, 'activate_member_account', 'member', id, { email });
  res.json({ success: true, email, password: plainPassword, user_id: targetUserId });
});

router.post('/members/:id/reissue-card', requireAnyPermission(['members:edit', 'cards']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف العضو غير صالح' });
    return;
  }
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(id) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const b = req.body || {};
  const result = issueOrUpdateSingleCardForMember({
    memberId: member.id,
    designId: b.design_id ? Number(b.design_id) : undefined,
    expiryDate: b.expiry_date,
    noExpiry: b.no_expiry,
    issuedBy: req.user?.email || '',
    reissue: true
  });
  if (!result) {
    res.status(404).json({ error: 'تعذر إعادة إصدار الكارنيه' });
    return;
  }
  logAudit(req, 'reissue_card', 'membership_card', result.card.id, {
    member_id: member.id,
    member_number: member.member_number,
    card_number: result.card.card_number
  });
  res.json({ success: true, ...result });
});

router.post('/members/issue-bulk', requireAnyPermission(['members:edit', 'cards']), (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const designId = b.design_id ? Number(b.design_id) : undefined;
  const updateExistingDesign = Boolean(b.update_existing_design);
  const targetMemberIds = Array.isArray(b.member_ids)
    ? b.member_ids.map((n: unknown) => Number(n)).filter((n: number) => Number.isInteger(n) && n > 0)
    : null;

  const targetMembers = targetMemberIds && targetMemberIds.length > 0
    ? (db
        .prepare(`SELECT * FROM members WHERE id IN (${targetMemberIds.map(() => '?').join(',')})`)
        .all(...targetMemberIds) as any[])
    : (db.prepare("SELECT * FROM members WHERE status = 'active' ORDER BY id ASC").all() as any[]);

  let issuedCount = 0;
  let existingUpdatedCount = 0;
  let skippedCount = 0;

  const runBulk = db.transaction(() => {
    for (const m of targetMembers) {
      const hasCard = db.prepare('SELECT id FROM membership_cards WHERE member_id = ? LIMIT 1').get(m.id);
      if (hasCard && !updateExistingDesign) {
        skippedCount++;
        continue;
      }
      const r = issueOrUpdateSingleCardForMember({
        memberId: m.id,
        designId,
        issuedBy: req.user?.email || '',
        reissue: false
      });
      if (!r) continue;
      if (r.created) issuedCount++;
      else if (r.updatedDesign) existingUpdatedCount++;
    }
  });
  runBulk();

  logAudit(req, 'bulk_issue_cards', 'membership_card', 'bulk', {
    issuedCount,
    existingUpdatedCount,
    skippedCount,
    totalEvaluated: targetMembers.length
  });

  res.json({
    success: true,
    issuedCount,
    existingUpdatedCount,
    skippedCount,
    totalProcessed: targetMembers.length,
    message:
      issuedCount > 0
        ? `تم إصدار ${issuedCount} كارنيه جديد بنجاح${existingUpdatedCount > 0 ? ` وتحديث تصميم ${existingUpdatedCount} كارنيه حالي` : ''} دون أي تكرار.`
        : existingUpdatedCount > 0
          ? `جميع الأعضاء لديهم كارنيهات مسبقة؛ تم تحديث تصميم ${existingUpdatedCount} كارنيه في مكانه دون تكرار.`
          : 'جميع الأعضاء النشطين لديهم كارنيهات صادرة بالفعل (لا توجد نسخ ناقصة).'
  });
});

// ==================== CARDS, DESIGNS & FLEXIBLE LOGOS ====================
router.get('/cards', requireAnyPermission(['cards', 'members']), (req: AuthedRequest, res: Response) => {
  const status = req.query.status ? String(req.query.status).trim() : '';
  const includeArchived = req.query.include_archived === '1';
  let sql = `
    SELECT mc.*, m.full_name, m.member_number, m.national_id_number, m.governorate, m.avatar_url, m.position_title, m.committee_id, c.name_ar as committee_name
    FROM membership_cards mc
    JOIN members m ON m.id = mc.member_id
    LEFT JOIN committees c ON c.id = m.committee_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (status) {
    sql += ' AND mc.status = ?';
    params.push(status);
  } else if (!includeArchived) {
    sql += " AND mc.status != 'archived'";
  }
  sql += ' ORDER BY mc.created_at DESC, mc.id DESC';
  const cards = db.prepare(sql).all(...params);
  const designs = db.prepare('SELECT * FROM card_designs ORDER BY id ASC').all();
  const logos = db.prepare('SELECT * FROM card_logos ORDER BY sort_order ASC, id ASC').all();
  res.json({ cards, designs, logos });
});

router.post('/cards/issue', requireAnyPermission(['cards', 'members:edit']), (req: AuthedRequest, res: Response) => {
  const { member_id, design_id, expiry_date, no_expiry, reissue } = req.body;
  const result = issueOrUpdateSingleCardForMember({
    memberId: Number(member_id),
    designId: design_id ? Number(design_id) : undefined,
    expiryDate: expiry_date,
    noExpiry: no_expiry,
    issuedBy: req.user?.email || '',
    reissue: Boolean(reissue)
  });
  if (!result) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  logAudit(req, result.created ? 'issue_card' : result.reissued ? 'reissue_card' : 'update_card_design', 'membership_card', result.card.id, {
    cardNumber: result.card.card_number,
    member_id: Number(member_id),
    created: result.created,
    reissued: result.reissued
  });
  res.json({
    ...result.card,
    created: result.created,
    updatedDesign: result.updatedDesign,
    reissued: result.reissued,
    message: result.message
  });
});

router.post('/cards/issue-leadership', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const fullName = String(b.full_name || '').trim();
  if (!fullName) {
    res.status(400).json({ error: 'الاسم الكامل مطلوب لإصدار الكارنيه القيادي' });
    return;
  }

  const positionTitle = String(b.position_title || 'رئيس المبادرة').trim();
  const isPresidentRole = positionTitle.includes('رئيس المبادرة') && !positionTitle.includes('نائب');
  const isNoExpiry = b.no_expiry !== undefined ? Boolean(b.no_expiry) : isPresidentRole;
  const expiryDate = isNoExpiry
    ? ''
    : String(b.expiry_date || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));

  const nationalId = String(b.national_id_number || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
  const email = String(b.email || '').trim().toLowerCase();
  const phone = String(b.phone || '').trim();

  let member =
    (nationalId ? (db.prepare('SELECT * FROM members WHERE national_id_number = ? LIMIT 1').get(nationalId) as any) : null) ||
    (email ? (db.prepare('SELECT * FROM members WHERE lower(email) = lower(?) LIMIT 1').get(email) as any) : null) ||
    (db.prepare('SELECT * FROM members WHERE trim(full_name) = ? LIMIT 1').get(fullName) as any);

  if (!member) {
    const memberNumber = (b.member_number && String(b.member_number).trim()) || generateNextMemberNumber();
    const mRes = db
      .prepare(
        `INSERT INTO members (
          member_number, full_name, avatar_url, governorate, phone, email, national_id_number,
          committee_id, position_title, status, joined_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', date('now'), ?)`
      )
      .run(
        memberNumber,
        fullName,
        b.avatar_url || '',
        b.governorate || '',
        phone,
        email,
        nationalId,
        b.committee_id ? Number(b.committee_id) : null,
        positionTitle,
        expiryDate
      );
    member = db.prepare('SELECT * FROM members WHERE id = ?').get(mRes.lastInsertRowid);
  } else {
    db.prepare(
      `UPDATE members SET
        full_name = ?,
        avatar_url = COALESCE(NULLIF(?, ''), avatar_url),
        governorate = COALESCE(NULLIF(?, ''), governorate),
        phone = COALESCE(NULLIF(?, ''), phone),
        email = COALESCE(NULLIF(?, ''), email),
        national_id_number = COALESCE(NULLIF(?, ''), national_id_number),
        position_title = ?,
        status = 'active',
        expires_at = ?
       WHERE id = ?`
    ).run(
      fullName,
      b.avatar_url || '',
      b.governorate || '',
      phone,
      email,
      nationalId,
      positionTitle,
      expiryDate,
      member.id
    );
    member = db.prepare('SELECT * FROM members WHERE id = ?').get(member.id);
  }

  const designId = b.design_id ? Number(b.design_id) : 1;
  const cardRes = issueOrUpdateSingleCardForMember({
    memberId: member.id,
    designId,
    expiryDate,
    noExpiry: isNoExpiry,
    issuedBy: req.user?.email || '',
    reissue: Boolean(b.reissue)
  });

  const card = db
    .prepare(
      `SELECT mc.*, m.full_name, m.member_number, m.national_id_number, m.governorate, m.avatar_url, m.position_title, m.committee_id, c.name_ar as committee_name
       FROM membership_cards mc
       JOIN members m ON m.id = mc.member_id
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE mc.id = ?`
    )
    .get(cardRes!.card.id);

  logAudit(req, 'issue_leadership_card', 'membership_card', cardRes!.card.id, {
    cardNumber: cardRes!.card.card_number,
    fullName,
    positionTitle,
    no_expiry: isNoExpiry,
    created: cardRes!.created
  });

  res.status(cardRes!.created ? 201 : 200).json({
    card,
    member,
    created: cardRes!.created,
    updatedDesign: cardRes!.updatedDesign,
    message: cardRes!.message
  });
});

router.patch('/cards/:id', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف الكارنيه غير صالح' });
    return;
  }
  const existing = db.prepare('SELECT * FROM membership_cards WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الكارنيه غير موجود' });
    return;
  }
  const b = req.body || {};
  const { status, expiry_date, issue_date, card_number, design_id } = b;
  const nextCardNumber =
    card_number !== undefined && String(card_number).trim() ? String(card_number).trim() : existing.card_number;
  if (nextCardNumber !== existing.card_number) {
    const dup = db.prepare('SELECT id FROM membership_cards WHERE card_number = ? AND id != ?').get(nextCardNumber, id);
    if (dup) {
      res.status(400).json({ error: 'رقم الكارنيه مستخدم بالفعل لعضو آخر' });
      return;
    }
  }
  const nextDesignId = design_id !== undefined && Number.isFinite(Number(design_id)) ? Number(design_id) : existing.design_id;
  db.prepare(
    'UPDATE membership_cards SET card_number = ?, issue_date = ?, status = ?, expiry_date = ?, design_id = ? WHERE id = ?'
  ).run(
    nextCardNumber,
    issue_date !== undefined && String(issue_date).trim() ? String(issue_date).trim() : existing.issue_date,
    status ?? existing.status,
    expiry_date !== undefined ? String(expiry_date) : existing.expiry_date,
    nextDesignId,
    id
  );

  // Also allow updating cardholder member profile fields directly when edited from the Cards section
  if (
    existing.member_id &&
    (b.full_name !== undefined ||
      b.position_title !== undefined ||
      b.national_id_number !== undefined ||
      b.governorate !== undefined ||
      b.committee_id !== undefined ||
      b.avatar_url !== undefined)
  ) {
    const memberRow = db.prepare('SELECT * FROM members WHERE id = ?').get(existing.member_id) as any;
    if (memberRow) {
      const nextFullName =
        b.full_name !== undefined && String(b.full_name).trim() ? String(b.full_name).trim() : memberRow.full_name;
      const nextPosition =
        b.position_title !== undefined && String(b.position_title).trim()
          ? String(b.position_title).trim()
          : memberRow.position_title;
      db.prepare(
        `UPDATE members SET full_name = ?, position_title = ?, national_id_number = ?, governorate = ?, committee_id = ?, avatar_url = ? WHERE id = ?`
      ).run(
        nextFullName,
        nextPosition,
        b.national_id_number !== undefined ? String(b.national_id_number).trim() : memberRow.national_id_number,
        b.governorate !== undefined ? String(b.governorate).trim() : memberRow.governorate,
        b.committee_id !== undefined ? (b.committee_id ? Number(b.committee_id) : null) : memberRow.committee_id,
        b.avatar_url !== undefined ? String(b.avatar_url) : memberRow.avatar_url,
        memberRow.id
      );
    }
  }

  logAudit(req, 'update', 'membership_card', id, { status, expiry_date, card_number: nextCardNumber });
  const updated = db
    .prepare(
      `SELECT mc.*, m.full_name, m.member_number, m.national_id_number, m.governorate, m.avatar_url, m.position_title, m.committee_id, c.name_ar as committee_name
       FROM membership_cards mc
       JOIN members m ON m.id = mc.member_id
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE mc.id = ?`
    )
    .get(id);
  res.json(updated);
});

router.delete('/cards/:id', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف الكارنيه غير صالح' });
    return;
  }
  logAudit(req, 'blocked_hard_delete', 'membership_card', id, {
    reason: 'hard_delete_disabled_use_archive'
  });
  res.status(403).json({
    error: 'الحذف النهائي للكارنيهات معطل لحماية السجلات؛ يمكنك إيقاف الكارنيه أو أرشفته فقط.'
  });
});

router.post('/cards/:id/archive', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, card_number, member_id FROM membership_cards WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الكارنيه غير موجود' });
    return;
  }
  const reason = String(req.body?.reason || '').trim();
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  db.prepare(
    `UPDATE membership_cards
     SET status = 'archived', archived_at = ?, archived_by = ?, archive_reason = ?
     WHERE id = ?`
  ).run(nowStr, req.user?.email || 'admin', reason, id);
  logAudit(req, 'archive_card', 'membership_card', id, { card_number: existing.card_number, reason });
  res.json({ success: true, message: 'تمت أرشفة الكارنيه بنجاح مع حفظ رقمه ورمز التحقق' });
});

router.post('/cards/:id/restore', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, card_number FROM membership_cards WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الكارنيه غير موجود' });
    return;
  }
  db.prepare(
    `UPDATE membership_cards
     SET status = 'active', archived_at = '', archived_by = '', archive_reason = ''
     WHERE id = ?`
  ).run(id);
  logAudit(req, 'restore_card', 'membership_card', id, { card_number: existing.card_number });
  res.json({ success: true, message: 'تمت استعادة الكارنيه وتفعيله بنجاح ✓' });
});

router.patch('/card-designs/:id', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف التصميم غير صالح' });
    return;
  }
  const existing = db.prepare('SELECT * FROM card_designs WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'التصميم غير موجود' });
    return;
  }
  const b = req.body;
  const extraRowsJson =
    b.extra_rows_json !== undefined
      ? typeof b.extra_rows_json === 'string'
        ? b.extra_rows_json
        : JSON.stringify(b.extra_rows_json)
      : existing.extra_rows_json || '[]';

  db.prepare(
    `UPDATE card_designs SET
      name = ?, card_type = ?, front_bg = ?, back_bg = ?, accent_color = ?, text_color = ?,
      orientation = ?, show_expiry = ?, footer_note_ar = ?,
      header_title_ar = ?, header_title_en = ?, header_subtitle_ar = ?, card_badge_ar = ?,
      side_slogan_ar = ?, verify_badge_ar = ?, vp_title_ar = ?, vp_names_ar = ?,
      president_title_ar = ?, president_name_ar = ?, president_signature_url = ?, president_signature_text = ?,
      stamp_url = ?, show_stamp = ?, stamp_position = ?, whatsapp_number = ?,
      back_title_ar = ?, back_slogan_ar = ?, founder_title_ar = ?, founder_name_ar = ?,
      extra_rows_json = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.name ?? existing.name,
    b.card_type ?? existing.card_type,
    b.front_bg ?? existing.front_bg,
    b.back_bg ?? existing.back_bg,
    b.accent_color ?? existing.accent_color,
    b.text_color ?? existing.text_color,
    b.orientation ?? existing.orientation,
    b.show_expiry !== undefined ? (b.show_expiry ? 1 : 0) : existing.show_expiry,
    b.footer_note_ar ?? existing.footer_note_ar,
    b.header_title_ar ?? existing.header_title_ar ?? 'جيل رقمي آمن',
    b.header_title_en ?? existing.header_title_en ?? 'SAFE DIGITAL GENERATION',
    b.header_subtitle_ar ?? existing.header_subtitle_ar ?? 'معًا لمستقبل رقمي آمن',
    b.card_badge_ar ?? existing.card_badge_ar ?? 'كارنيه عضوية',
    b.side_slogan_ar ?? existing.side_slogan_ar ?? 'جيل واعٍ .. مجتمع أكثر أماناً',
    b.verify_badge_ar ?? existing.verify_badge_ar ?? 'تحقق من صحة الكارنيه',
    b.vp_title_ar ?? existing.vp_title_ar ?? 'نائب رئيس المبادرة',
    b.vp_names_ar ?? existing.vp_names_ar ?? 'د. داليا نصار\nأ. أحمد نصار\nأ. أماني عبد الفتاح',
    b.president_title_ar ?? existing.president_title_ar ?? 'رئيس المبادرة',
    b.president_name_ar ?? existing.president_name_ar ?? 'أ. معاذ الشرقاوي',
    b.president_signature_url ?? existing.president_signature_url ?? '',
    b.president_signature_text ?? existing.president_signature_text ?? '',
    b.stamp_url !== undefined ? b.stamp_url : existing.stamp_url ?? '/assets/aistudio/file_000000006a4c820a8bb98e0bc0a1a48d_248264a5.png',
    b.show_stamp !== undefined ? (b.show_stamp ? 1 : 0) : existing.show_stamp ?? 0,
    b.stamp_position ?? existing.stamp_position ?? 'over_signature',
    b.whatsapp_number !== undefined ? String(b.whatsapp_number) : existing.whatsapp_number ?? '01277714301',
    b.back_title_ar ?? existing.back_title_ar ?? 'شركاء النجاح والشراكات المؤسسية',
    b.back_slogan_ar ?? existing.back_slogan_ar ?? 'معاً لمستقبل رقمي آمن',
    b.founder_title_ar ?? existing.founder_title_ar ?? 'مؤسس المبادرة',
    b.founder_name_ar ?? existing.founder_name_ar ?? 'م / معاذ محمود الشرقاوي',
    extraRowsJson,
    id
  );
  logAudit(req, 'update', 'card_design', id, b);
  res.json(db.prepare('SELECT * FROM card_designs WHERE id = ?').get(id));
});

router.post('/card-logos', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  if (!b.name || !b.logo_url) {
    res.status(400).json({ error: 'اسم الشعار ورابطه مطلوبان' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO card_logos (name, logo_url, side, card_type, x_percent, y_percent, width_px, height_px, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.name,
      b.logo_url,
      b.side || 'front',
      b.card_type || 'all',
      Number(b.x_percent ?? 10),
      Number(b.y_percent ?? 8),
      Number(b.width_px ?? 42),
      Number(b.height_px ?? 42),
      Number(b.sort_order ?? 10),
      b.is_active !== false ? 1 : 0
    );
  logAudit(req, 'create', 'card_logo', info.lastInsertRowid, { name: b.name, side: b.side });
  res.json(db.prepare('SELECT * FROM card_logos WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/card-logos/:id', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرف الشعار غير صالح' });
    return;
  }
  const existing = db.prepare('SELECT * FROM card_logos WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الشعار غير موجود' });
    return;
  }
  const b = req.body || {};
  const nextX = b.x_percent !== undefined && Number.isFinite(Number(b.x_percent)) ? Number(b.x_percent) : existing.x_percent;
  const nextY = b.y_percent !== undefined && Number.isFinite(Number(b.y_percent)) ? Number(b.y_percent) : existing.y_percent;
  const nextW = b.width_px !== undefined && Number.isFinite(Number(b.width_px)) ? Number(b.width_px) : existing.width_px;
  const nextH = b.height_px !== undefined && Number.isFinite(Number(b.height_px)) ? Number(b.height_px) : existing.height_px;
  const nextSort = b.sort_order !== undefined && Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : existing.sort_order;
  db.prepare(
    `UPDATE card_logos SET
      name = ?, logo_url = ?, side = ?, card_type = ?, x_percent = ?, y_percent = ?,
      width_px = ?, height_px = ?, sort_order = ?, is_active = ?
     WHERE id = ?`
  ).run(
    b.name !== undefined && String(b.name).trim() ? String(b.name).trim() : existing.name,
    b.logo_url !== undefined && String(b.logo_url).trim() ? String(b.logo_url).trim() : existing.logo_url,
    b.side ?? existing.side,
    b.card_type ?? existing.card_type,
    nextX,
    nextY,
    nextW,
    nextH,
    nextSort,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  logAudit(req, 'update', 'card_logo', id, b);
  res.json(db.prepare('SELECT * FROM card_logos WHERE id = ?').get(id));
});

router.delete('/card-logos/:id', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM card_logos WHERE id = ?').run(id);
  logAudit(req, 'delete', 'card_logo', id);
  res.json({ success: true });
});

// ==================== LEADERSHIP ====================
router.get('/leadership', requirePermission('leadership'), (_req: AuthedRequest, res: Response) => {
  res.json(
    db
      .prepare(
        `SELECT l.*, c.name_ar as committee_name
         FROM leadership l LEFT JOIN committees c ON c.id = l.committee_id
         ORDER BY l.sort_order ASC, l.id ASC`
      )
      .all()
  );
});

router.post('/leadership', requirePermission('leadership'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const info = db
    .prepare(
      `INSERT INTO leadership (name_ar, name_en, role_ar, role_en, tier, committee_id, governorate, avatar_url, bio_ar, bio_en, joined_at, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.name_ar,
      b.name_en || '',
      b.role_ar,
      b.role_en || '',
      b.tier || 'board',
      b.committee_id ? Number(b.committee_id) : null,
      b.governorate || '',
      b.avatar_url || '',
      b.bio_ar || '',
      b.bio_en || '',
      b.joined_at || new Date().toISOString().slice(0, 10),
      Number(b.sort_order ?? 0),
      b.is_active !== false ? 1 : 0
    );
  logAudit(req, 'create', 'leadership', info.lastInsertRowid, { name_ar: b.name_ar });
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM leadership WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/leadership/:id', requirePermission('leadership'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM leadership WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'غير موجود' });
    return;
  }
  const b = req.body;
  db.prepare(
    `UPDATE leadership SET name_ar = ?, name_en = ?, role_ar = ?, role_en = ?, tier = ?, committee_id = ?, governorate = ?,
      avatar_url = ?, bio_ar = ?, bio_en = ?, joined_at = ?, sort_order = ?, is_active = ? WHERE id = ?`
  ).run(
    b.name_ar ?? existing.name_ar,
    b.name_en ?? existing.name_en,
    b.role_ar ?? existing.role_ar,
    b.role_en ?? existing.role_en,
    b.tier ?? existing.tier,
    b.committee_id !== undefined ? (b.committee_id ? Number(b.committee_id) : null) : existing.committee_id,
    b.governorate ?? existing.governorate ?? '',
    b.avatar_url ?? existing.avatar_url,
    b.bio_ar ?? existing.bio_ar,
    b.bio_en ?? existing.bio_en,
    b.joined_at ?? existing.joined_at,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  logAudit(req, 'update', 'leadership', id);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM leadership WHERE id = ?').get(id));
});

router.delete('/leadership/:id', requirePermission('leadership'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM leadership WHERE id = ?').run(id);
  logAudit(req, 'delete', 'leadership', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

// ==================== COMMITTEES ====================
router.get('/committees', requirePermission('committees'), (_req: AuthedRequest, res: Response) => {
  const list = db.prepare('SELECT * FROM committees ORDER BY sort_order ASC, id ASC').all() as any[];
  const membersStmt = db.prepare('SELECT * FROM committee_members WHERE committee_id = ? ORDER BY is_head DESC, id ASC');
  res.json(list.map((c) => ({ ...c, members: membersStmt.all(c.id) })));
});

router.post('/committees', requirePermission('committees'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const slug = b.slug || `committee-${Date.now()}`;
  const info = db
    .prepare(
      `INSERT INTO committees (slug, name_ar, name_en, logo_url, description_ar, description_en, tasks_ar, head_name, head_title, deputy_head_name, coordinator_name, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      slug,
      b.name_ar,
      b.name_en || '',
      b.logo_url || '',
      b.description_ar || '',
      b.description_en || '',
      Array.isArray(b.tasks_ar) ? JSON.stringify(b.tasks_ar) : b.tasks_ar || '[]',
      b.head_name || '',
      b.head_title || 'رئيس اللجنة',
      b.deputy_head_name || '',
      b.coordinator_name || '',
      Number(b.sort_order ?? 10),
      b.is_active !== false ? 1 : 0
    );
  logAudit(req, 'create', 'committee', info.lastInsertRowid, { name_ar: b.name_ar });
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM committees WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/committees/:id', requirePermission('committees'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM committees WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'اللجنة غير موجودة' });
    return;
  }
  const b = req.body;
  db.prepare(
    `UPDATE committees SET name_ar = ?, name_en = ?, logo_url = ?, description_ar = ?, description_en = ?,
      tasks_ar = ?, head_name = ?, head_title = ?, deputy_head_name = ?, coordinator_name = ?, sort_order = ?, is_active = ? WHERE id = ?`
  ).run(
    b.name_ar ?? existing.name_ar,
    b.name_en ?? existing.name_en,
    b.logo_url ?? existing.logo_url,
    b.description_ar ?? existing.description_ar,
    b.description_en ?? existing.description_en,
    b.tasks_ar !== undefined ? (Array.isArray(b.tasks_ar) ? JSON.stringify(b.tasks_ar) : b.tasks_ar) : existing.tasks_ar,
    b.head_name ?? existing.head_name,
    b.head_title ?? existing.head_title,
    b.deputy_head_name ?? existing.deputy_head_name ?? '',
    b.coordinator_name ?? existing.coordinator_name ?? '',
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  logAudit(req, 'update', 'committee', id);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM committees WHERE id = ?').get(id));
});

router.delete('/committees/:id', requirePermission('committees'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM committees WHERE id = ?').run(id);
  logAudit(req, 'delete', 'committee', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

router.post('/committees/:id/members', requirePermission('committees'), (req: AuthedRequest, res: Response) => {
  const committeeId = Number(req.params.id);
  const b = req.body;
  const info = db
    .prepare(
      `INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url, bio, is_head)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(committeeId, b.member_id ? Number(b.member_id) : null, b.person_name, b.role_title || 'عضو لجنة', b.avatar_url || '', b.bio || '', b.is_head ? 1 : 0);
  if (b.is_head) {
    db.prepare('UPDATE committees SET head_name = ?, head_title = ? WHERE id = ?').run(b.person_name, b.role_title || 'رئيس اللجنة', committeeId);
  }
  logAudit(req, 'add_committee_member', 'committee_member', info.lastInsertRowid, { committeeId });
  res.json(db.prepare('SELECT * FROM committee_members WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/committee-members/:cmId', requirePermission('committees'), (req: AuthedRequest, res: Response) => {
  const cmId = Number(req.params.cmId);
  const existing = db.prepare('SELECT * FROM committee_members WHERE id = ?').get(cmId) as any;
  if (!existing) {
    res.status(404).json({ error: 'غير موجود' });
    return;
  }
  const b = req.body;
  const nextCommitteeId = b.committee_id ? Number(b.committee_id) : existing.committee_id;
  const nextName = b.person_name !== undefined ? String(b.person_name).trim() : existing.person_name;
  const nextRole = b.role_title !== undefined ? String(b.role_title).trim() : existing.role_title;
  const nextIsHead = b.is_head !== undefined ? (b.is_head ? 1 : 0) : existing.is_head;
  db.prepare('UPDATE committee_members SET committee_id = ?, person_name = ?, role_title = ?, is_head = ? WHERE id = ?').run(
    nextCommitteeId,
    nextName,
    nextRole,
    nextIsHead,
    cmId
  );
  if (nextIsHead) {
    db.prepare('UPDATE committees SET head_name = ?, head_title = ? WHERE id = ?').run(nextName, nextRole || 'رئيس اللجنة', nextCommitteeId);
  }
  if (existing.member_id && (b.committee_id || b.role_title)) {
    db.prepare('UPDATE members SET committee_id = ?, position_title = ? WHERE id = ?').run(nextCommitteeId, nextRole, existing.member_id);
  }
  logAudit(req, 'update', 'committee_member', cmId, b);
  res.json(db.prepare('SELECT * FROM committee_members WHERE id = ?').get(cmId));
});

router.delete('/committee-members/:cmId', requirePermission('committees'), (req: AuthedRequest, res: Response) => {
  const cmId = Number(req.params.cmId);
  db.prepare('DELETE FROM committee_members WHERE id = ?').run(cmId);
  logAudit(req, 'delete', 'committee_member', cmId);
  res.json({ success: true });
});

// ==================== NEWS ====================
router.get('/news', requirePermission('news'), (_req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM news ORDER BY published_at DESC, id DESC').all());
});

router.post('/news', requirePermission('news'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const slugBase =
    (b.slug || b.title_en || `news-${Date.now()}`)
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06FF-]+/gi, '-')
      .replace(/^-|-$/g, '') || `news-${Date.now()}`;
  const slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
  const galleryValue = Array.isArray(b.gallery) ? JSON.stringify(b.gallery) : typeof b.gallery_json === 'string' ? b.gallery_json : '[]';
  const info = db
    .prepare(
      `INSERT INTO news (slug, title_ar, title_en, excerpt_ar, excerpt_en, content_ar, content_en, cover_image, cover_alt, gallery_json, author_name, department_ar, category, keywords, share_image_url, logo_url, committee_id, status, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      slug,
      b.title_ar,
      b.title_en || '',
      b.excerpt_ar || '',
      b.excerpt_en || '',
      b.content_ar,
      b.content_en || '',
      b.cover_image || '',
      b.cover_alt || '',
      galleryValue,
      b.author_name || req.user?.name || 'المكتب الإعلامي',
      b.department_ar || 'مبادرة جيل رقمي آمن',
      b.category || 'أخبار المبادرة',
      b.keywords || '',
      b.share_image_url || '',
      b.logo_url || '',
      b.committee_id ? Number(b.committee_id) : null,
      b.status || 'published',
      b.published_at || new Date().toISOString()
    );
  logAudit(req, 'create', 'news', info.lastInsertRowid, { slug });
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM news WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/news/:id', requirePermission('news'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM news WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الخبر غير موجود' });
    return;
  }
  const b = req.body;
  const nextGalleryJson =
    b.gallery !== undefined
      ? JSON.stringify(Array.isArray(b.gallery) ? b.gallery : [])
      : b.gallery_json !== undefined
        ? String(b.gallery_json)
        : existing.gallery_json;
  db.prepare(
    `UPDATE news SET title_ar = ?, title_en = ?, excerpt_ar = ?, excerpt_en = ?, content_ar = ?, content_en = ?,
      cover_image = ?, cover_alt = ?, gallery_json = ?, author_name = ?, department_ar = ?, category = ?, keywords = ?,
      share_image_url = ?, logo_url = ?, committee_id = ?, status = ?, published_at = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.excerpt_ar ?? existing.excerpt_ar,
    b.excerpt_en ?? existing.excerpt_en,
    b.content_ar ?? existing.content_ar,
    b.content_en ?? existing.content_en,
    b.cover_image ?? existing.cover_image,
    b.cover_alt ?? existing.cover_alt,
    nextGalleryJson,
    b.author_name ?? existing.author_name,
    b.department_ar ?? existing.department_ar,
    b.category ?? existing.category,
    b.keywords ?? existing.keywords,
    b.share_image_url ?? existing.share_image_url,
    b.logo_url ?? existing.logo_url,
    b.committee_id !== undefined ? (b.committee_id ? Number(b.committee_id) : null) : existing.committee_id,
    b.status ?? existing.status,
    b.published_at ?? existing.published_at,
    id
  );
  logAudit(req, 'update', 'news', id);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM news WHERE id = ?').get(id));
});

router.delete('/news/:id', requirePermission('news'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM news WHERE id = ?').run(id);
  logAudit(req, 'delete', 'news', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

// ==================== EVENTS ====================
router.get('/events', requirePermission('events'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id = e.id) as registrations_count
       FROM events e ORDER BY e.event_date DESC`
    )
    .all();
  res.json(rows);
});

router.post('/events', requirePermission('events'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const galleryValue = Array.isArray(b.gallery) ? JSON.stringify(b.gallery) : typeof b.gallery_json === 'string' ? b.gallery_json : '[]';
  const info = db
    .prepare(
      `INSERT INTO events (title_ar, title_en, event_type, description_ar, description_en, cover_image, cover_alt, gallery_json, event_date, attendance_mode, location, location_url, organizer, partners_text, registration_url, share_image_url, logo_url, status, committee_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.title_ar,
      b.title_en || '',
      b.event_type || 'workshop',
      b.description_ar || '',
      b.description_en || '',
      b.cover_image || '',
      b.cover_alt || '',
      galleryValue,
      b.event_date,
      b.attendance_mode || 'onsite',
      b.location || '',
      b.location_url || '',
      b.organizer || 'مبادرة جيل رقمي آمن',
      b.partners_text || '',
      b.registration_url || '',
      b.share_image_url || '',
      b.logo_url || '',
      b.status || 'upcoming',
      b.committee_id ? Number(b.committee_id) : null
    );
  logAudit(req, 'create', 'event', info.lastInsertRowid);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM events WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/events/:id', requirePermission('events'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'النشاط غير موجود' });
    return;
  }
  const b = req.body;
  const nextGalleryJson =
    b.gallery !== undefined
      ? JSON.stringify(Array.isArray(b.gallery) ? b.gallery : [])
      : b.gallery_json !== undefined
        ? String(b.gallery_json)
        : existing.gallery_json;
  db.prepare(
    `UPDATE events SET title_ar = ?, title_en = ?, event_type = ?, description_ar = ?, description_en = ?,
      cover_image = ?, cover_alt = ?, gallery_json = ?, event_date = ?, attendance_mode = ?, location = ?, location_url = ?, organizer = ?, partners_text = ?, registration_url = ?, share_image_url = ?, logo_url = ?, status = ?, committee_id = ?
     WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.event_type ?? existing.event_type,
    b.description_ar ?? existing.description_ar,
    b.description_en ?? existing.description_en,
    b.cover_image ?? existing.cover_image,
    b.cover_alt ?? existing.cover_alt,
    nextGalleryJson,
    b.event_date ?? existing.event_date,
    b.attendance_mode ?? existing.attendance_mode ?? 'onsite',
    b.location ?? existing.location,
    b.location_url ?? existing.location_url ?? '',
    b.organizer ?? existing.organizer,
    b.partners_text ?? existing.partners_text,
    b.registration_url ?? existing.registration_url,
    b.share_image_url ?? existing.share_image_url,
    b.logo_url ?? existing.logo_url,
    b.status ?? existing.status,
    b.committee_id !== undefined ? (b.committee_id ? Number(b.committee_id) : null) : existing.committee_id,
    id
  );
  logAudit(req, 'update', 'event', id);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM events WHERE id = ?').get(id));
});

router.delete('/events/:id', requirePermission('events'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM events WHERE id = ?').run(id);
  logAudit(req, 'delete', 'event', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

router.get('/events/:id/registrations', requirePermission('events'), (req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM event_registrations WHERE event_id = ? ORDER BY created_at DESC').all(Number(req.params.id)));
});

// ==================== TRAININGS ====================
router.get('/trainings', requirePermission('trainings'), (_req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM trainings ORDER BY created_at DESC').all());
});

router.post('/trainings', requirePermission('trainings'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const info = db
    .prepare(
      `INSERT INTO trainings (title_ar, title_en, track, trainer_name, description_ar, description_en, cover_image, start_date, hours, delivery_mode, location, location_url, seats_total, external_registration_url, registration_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.title_ar,
      b.title_en || '',
      b.track || 'cybersecurity',
      b.trainer_name || '',
      b.description_ar || '',
      b.description_en || '',
      b.cover_image || '',
      b.start_date || '',
      Number(b.hours ?? 12),
      b.delivery_mode || 'hybrid',
      b.location || '',
      b.location_url || '',
      Number(b.seats_total ?? 0),
      b.external_registration_url || '',
      b.registration_status || 'open'
    );
  logAudit(req, 'create', 'training', info.lastInsertRowid);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM trainings WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/trainings/:id', requirePermission('trainings'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM trainings WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الدورة غير موجودة' });
    return;
  }
  const b = req.body;
  db.prepare(
    `UPDATE trainings SET title_ar = ?, title_en = ?, track = ?, trainer_name = ?, description_ar = ?, description_en = ?,
      cover_image = ?, start_date = ?, hours = ?, delivery_mode = ?, location = ?, location_url = ?, seats_total = ?, external_registration_url = ?, registration_status = ?
     WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.track ?? existing.track,
    b.trainer_name ?? existing.trainer_name,
    b.description_ar ?? existing.description_ar,
    b.description_en ?? existing.description_en,
    b.cover_image ?? existing.cover_image,
    b.start_date ?? existing.start_date,
    b.hours !== undefined ? Number(b.hours) : existing.hours,
    b.delivery_mode ?? existing.delivery_mode,
    b.location ?? existing.location ?? '',
    b.location_url ?? existing.location_url ?? '',
    b.seats_total !== undefined ? Number(b.seats_total) : existing.seats_total,
    b.external_registration_url ?? existing.external_registration_url,
    b.registration_status ?? existing.registration_status,
    id
  );
  logAudit(req, 'update', 'training', id);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM trainings WHERE id = ?').get(id));
});

router.delete('/trainings/:id', requirePermission('trainings'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM trainings WHERE id = ?').run(id);
  logAudit(req, 'delete', 'training', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

router.get('/trainings/:id/registrations', requirePermission('trainings'), (req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM training_registrations WHERE training_id = ? ORDER BY created_at DESC').all(Number(req.params.id)));
});

router.patch('/training-registrations/:regId', requirePermission('trainings'), (req: AuthedRequest, res: Response) => {
  const regId = Number(req.params.regId);
  db.prepare('UPDATE training_registrations SET status = ? WHERE id = ?').run(req.body.status, regId);
  logAudit(req, 'update', 'training_registration', regId, { status: req.body.status });
  res.json({ success: true });
});

// ==================== PROJECTS ====================
router.get('/projects', requirePermission('projects'), (_req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all());
});

router.post('/projects', requirePermission('projects'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const galleryValue = Array.isArray(b.gallery) ? JSON.stringify(b.gallery) : typeof b.gallery_json === 'string' ? b.gallery_json : '[]';
  const info = db
    .prepare(
      `INSERT INTO projects (title_ar, title_en, description_ar, description_en, objectives_ar, target_audience_ar, cover_image, cover_alt, gallery_json, execution_date, partners_text, results_ar, attendance_mode, location, location_url, external_url, share_image_url, logo_url, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.title_ar,
      b.title_en || '',
      b.description_ar || '',
      b.description_en || '',
      b.objectives_ar || '',
      b.target_audience_ar || '',
      b.cover_image || '',
      b.cover_alt || '',
      galleryValue,
      b.execution_date || '',
      b.partners_text || '',
      b.results_ar || '',
      b.attendance_mode || 'onsite',
      b.location || '',
      b.location_url || '',
      b.external_url || '',
      b.share_image_url || '',
      b.logo_url || '',
      b.status || 'active'
    );
  logAudit(req, 'create', 'project', info.lastInsertRowid);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM projects WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/projects/:id', requirePermission('projects'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'المشروع غير موجود' });
    return;
  }
  const b = req.body;
  const nextGalleryJson =
    b.gallery !== undefined
      ? JSON.stringify(Array.isArray(b.gallery) ? b.gallery : [])
      : b.gallery_json !== undefined
        ? String(b.gallery_json)
        : existing.gallery_json;
  db.prepare(
    `UPDATE projects SET title_ar = ?, title_en = ?, description_ar = ?, description_en = ?, objectives_ar = ?,
      target_audience_ar = ?, cover_image = ?, cover_alt = ?, gallery_json = ?, execution_date = ?, partners_text = ?, results_ar = ?, attendance_mode = ?, location = ?, location_url = ?, external_url = ?, share_image_url = ?, logo_url = ?, status = ? WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.description_ar ?? existing.description_ar,
    b.description_en ?? existing.description_en,
    b.objectives_ar ?? existing.objectives_ar,
    b.target_audience_ar ?? existing.target_audience_ar,
    b.cover_image ?? existing.cover_image,
    b.cover_alt ?? existing.cover_alt,
    nextGalleryJson,
    b.execution_date ?? existing.execution_date,
    b.partners_text ?? existing.partners_text,
    b.results_ar ?? existing.results_ar,
    b.attendance_mode ?? existing.attendance_mode ?? 'onsite',
    b.location ?? existing.location ?? '',
    b.location_url ?? existing.location_url ?? '',
    b.external_url ?? existing.external_url ?? '',
    b.share_image_url ?? existing.share_image_url,
    b.logo_url ?? existing.logo_url,
    b.status ?? existing.status,
    id
  );
  logAudit(req, 'update', 'project', id);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM projects WHERE id = ?').get(id));
});

router.delete('/projects/:id', requirePermission('projects'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  logAudit(req, 'delete', 'project', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

// ==================== PARTNERS & MARQUEE ====================
router.get('/partners', requirePermission('partners'), (_req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM partners ORDER BY marquee_order ASC, id ASC').all());
});

function normalizePartnerWebsiteUrl(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s || s === '/' || s === '#') return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return `https:${s}`;
  if (s.includes('.') && !s.startsWith('/')) return `https://${s}`;
  return s;
}

router.post('/partners', requirePermission('partners'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const cleanNameAr = String(b.name_ar ?? '').trim();
  const cleanNameEn = String(b.name_en ?? '').trim();
  const cleanUrl = normalizePartnerWebsiteUrl(b.website_url);
  const info = db
    .prepare(
      `INSERT INTO partners (name_ar, name_en, partner_type, description_ar, description_en, logo_url, website_url, show_in_marquee, marquee_order, is_visible)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      cleanNameAr,
      cleanNameEn,
      b.partner_type || 'partner',
      b.description_ar || '',
      b.description_en || '',
      b.logo_url,
      cleanUrl,
      b.show_in_marquee !== false ? 1 : 0,
      Number(b.marquee_order ?? 10),
      b.is_visible !== false ? 1 : 0
    );
  db.prepare('INSERT INTO partner_logos (partner_id, label, logo_url, sort_order) VALUES (?, ?, ?, ?)').run(
    info.lastInsertRowid,
    cleanNameAr,
    b.logo_url,
    Number(b.marquee_order ?? 10)
  );
  logAudit(req, 'create', 'partner', info.lastInsertRowid, { name_ar: cleanNameAr, website_url: cleanUrl });
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM partners WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/partners/:id', requirePermission('partners'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM partners WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الشريك غير موجود' });
    return;
  }
  const b = req.body;
  const nextWebsiteUrl = b.website_url !== undefined ? normalizePartnerWebsiteUrl(b.website_url) : existing.website_url;
  const nextNameAr = b.name_ar !== undefined ? String(b.name_ar).trim() : existing.name_ar;
  const nextNameEn = b.name_en !== undefined ? String(b.name_en).trim() : existing.name_en;
  const nextLogoUrl = b.logo_url ?? existing.logo_url;
  const nextOrder = b.marquee_order !== undefined ? Number(b.marquee_order) : existing.marquee_order;

  db.prepare(
    `UPDATE partners SET name_ar = ?, name_en = ?, partner_type = ?, description_ar = ?, description_en = ?,
      logo_url = ?, website_url = ?, show_in_marquee = ?, marquee_order = ?, is_visible = ? WHERE id = ?`
  ).run(
    nextNameAr,
    nextNameEn,
    b.partner_type ?? existing.partner_type,
    b.description_ar ?? existing.description_ar,
    b.description_en ?? existing.description_en,
    nextLogoUrl,
    nextWebsiteUrl,
    b.show_in_marquee !== undefined ? (b.show_in_marquee ? 1 : 0) : existing.show_in_marquee,
    nextOrder,
    b.is_visible !== undefined ? (b.is_visible ? 1 : 0) : existing.is_visible,
    id
  );
  db.prepare('UPDATE partner_logos SET label = ?, logo_url = ?, sort_order = ? WHERE partner_id = ?').run(
    nextNameAr,
    nextLogoUrl,
    nextOrder,
    id
  );
  logAudit(req, 'update', 'partner', id, b);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM partners WHERE id = ?').get(id));
});

router.delete('/partners/:id', requirePermission('partners'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM partners WHERE id = ?').run(id);
  logAudit(req, 'delete', 'partner', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

router.patch('/marquee-settings', requirePermission('partners'), (req: AuthedRequest, res: Response) => {
  const { marquee_enabled, marquee_speed, marquee_direction, marquee_color_mode } = req.body;
  const upsert = db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))");
  if (marquee_enabled !== undefined) upsert.run('marquee_enabled', String(Boolean(marquee_enabled)));
  if (marquee_speed !== undefined) upsert.run('marquee_speed', String(Math.max(8, Math.min(120, Number(marquee_speed)))));
  if (marquee_direction !== undefined) upsert.run('marquee_direction', marquee_direction === 'ltr' ? 'ltr' : 'rtl');
  if (marquee_color_mode !== undefined) upsert.run('marquee_color_mode', marquee_color_mode === 'white' ? 'white' : 'color');
  logAudit(req, 'update_marquee', 'settings', 'marquee', req.body);
  res.json({ success: true });
});

// ==================== MEDIA / ALBUMS & GALLERY ====================
router.get('/media', requirePermission('media'), (_req: AuthedRequest, res: Response) => {
  const albums = db.prepare('SELECT * FROM albums ORDER BY created_at DESC').all();
  const items = db
    .prepare(
      `SELECT g.*, a.title_ar as album_title
       FROM gallery g LEFT JOIN albums a ON a.id = g.album_id
       ORDER BY g.created_at DESC, g.id DESC`
    )
    .all();
  const newsEntities = db.prepare('SELECT id, title_ar, cover_image FROM news ORDER BY id DESC').all();
  const projectEntities = db.prepare('SELECT id, title_ar, cover_image FROM projects ORDER BY id DESC').all();
  const eventEntities = db.prepare('SELECT id, title_ar, cover_image FROM events ORDER BY id DESC').all();
  res.json({ albums, items, entities: { news: newsEntities, projects: projectEntities, events: eventEntities } });
});

router.post('/albums', requirePermission('media'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const info = db
    .prepare('INSERT INTO albums (title_ar, title_en, category, description_ar, cover_image) VALUES (?, ?, ?, ?, ?)')
    .run(b.title_ar, b.title_en || '', b.category || 'events', b.description_ar || '', b.cover_image || '');
  logAudit(req, 'create', 'album', info.lastInsertRowid);
  res.json(db.prepare('SELECT * FROM albums WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/albums/:id', requirePermission('media'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الألبوم غير موجود' });
    return;
  }
  const b = req.body;
  db.prepare('UPDATE albums SET title_ar = ?, title_en = ?, category = ?, description_ar = ?, cover_image = ? WHERE id = ?').run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.category ?? existing.category,
    b.description_ar ?? existing.description_ar,
    b.cover_image ?? existing.cover_image,
    id
  );
  logAudit(req, 'update', 'album', id);
  res.json(db.prepare('SELECT * FROM albums WHERE id = ?').get(id));
});

router.delete('/albums/:id', requirePermission('media'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM albums WHERE id = ?').run(id);
  logAudit(req, 'delete', 'album', id);
  res.json({ success: true });
});

router.post('/gallery', requirePermission('media'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const entityType = ['news', 'project', 'event'].includes(String(b.entity_type)) ? String(b.entity_type) : 'none';
  const entityId = entityType !== 'none' && b.entity_id ? Number(b.entity_id) : null;
  const info = db
    .prepare(
      `INSERT INTO gallery (album_id, media_type, title_ar, title_en, url, thumbnail_url, event_date, caption_ar, alt_text, entity_type, entity_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.album_id ? Number(b.album_id) : null,
      b.media_type || 'image',
      b.title_ar,
      b.title_en || '',
      b.url,
      b.thumbnail_url || b.url,
      b.event_date || new Date().toISOString().slice(0, 10),
      b.caption_ar || '',
      b.alt_text || b.title_ar || '',
      entityType,
      entityId
    );
  logAudit(req, 'create', 'gallery', info.lastInsertRowid);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM gallery WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/gallery/:id', requirePermission('media'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM gallery WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'العنصر غير موجود' });
    return;
  }
  const b = req.body;
  const entityType =
    b.entity_type !== undefined
      ? ['news', 'project', 'event'].includes(String(b.entity_type))
        ? String(b.entity_type)
        : 'none'
      : existing.entity_type || 'none';
  const entityId =
    entityType === 'none'
      ? null
      : b.entity_id !== undefined
        ? b.entity_id
          ? Number(b.entity_id)
          : null
        : existing.entity_id;

  db.prepare(
    `UPDATE gallery SET album_id = ?, media_type = ?, title_ar = ?, title_en = ?, url = ?, thumbnail_url = ?,
      event_date = ?, caption_ar = ?, alt_text = ?, entity_type = ?, entity_id = ? WHERE id = ?`
  ).run(
    b.album_id !== undefined ? (b.album_id ? Number(b.album_id) : null) : existing.album_id,
    b.media_type ?? existing.media_type,
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.url ?? existing.url,
    b.thumbnail_url ?? (b.url || existing.thumbnail_url),
    b.event_date ?? existing.event_date,
    b.caption_ar ?? existing.caption_ar,
    b.alt_text ?? existing.alt_text,
    entityType,
    entityId,
    id
  );
  logAudit(req, 'update', 'gallery', id);
  res.json(db.prepare('SELECT * FROM gallery WHERE id = ?').get(id));
});

router.post('/gallery/:id/set-cover', requirePermission('media'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const item = db.prepare('SELECT * FROM gallery WHERE id = ?').get(id) as any;
  if (!item) {
    res.status(404).json({ error: 'العنصر غير موجود' });
    return;
  }
  const targetType = String(req.body.entity_type || item.entity_type || '');
  const targetId = Number(req.body.entity_id || item.entity_id || 0);
  if (!targetId || !['news', 'project', 'event'].includes(targetType)) {
    res.status(400).json({ error: 'اختر الخبر أو المبادرة أو الفعالية لتعيين الصورة الرئيسية لها' });
    return;
  }
  const table = targetType === 'news' ? 'news' : targetType === 'project' ? 'projects' : 'events';
  db.prepare(`UPDATE ${table} SET cover_image = ?, cover_alt = ? WHERE id = ?`).run(
    item.url,
    item.alt_text || item.title_ar || '',
    targetId
  );
  db.prepare('UPDATE gallery SET entity_type = ?, entity_id = ? WHERE id = ?').run(targetType, targetId, id);
  logAudit(req, 'set_entity_cover', targetType, targetId, { galleryId: id, url: item.url });
  res.json({ success: true, entity_type: targetType, entity_id: targetId, cover_image: item.url });
});

router.delete('/gallery/:id', requirePermission('media'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM gallery WHERE id = ?').run(id);
  logAudit(req, 'delete', 'gallery', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

// ==================== BRAND LOGOS & VISUAL IDENTITY ====================
const LOGO_SLOT_MAP: Record<string, string> = {
  main: 'logo_url',
  favicon: 'favicon_url',
  og_share: 'og_image_url',
  home: 'home_logo_url',
  umbrella: 'umbrella_logo_url',
  ministry: 'ministry_logo_url'
};

router.get('/brand-logos', requireAnyPermission(['logos', 'settings']), (_req: AuthedRequest, res: Response) => {
  const logos = db.prepare('SELECT * FROM brand_logos ORDER BY sort_order ASC, id ASC').all();
  const rows = db.prepare("SELECT key, value FROM settings WHERE key IN ('logo_url', 'favicon_url', 'og_image_url', 'home_logo_url', 'umbrella_logo_url', 'ministry_logo_url')").all() as { key: string; value: string }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ logos, settings });
});

router.post('/brand-logos', requireAnyPermission(['logos', 'settings']), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  if (!b.title_ar || !b.logo_url) {
    res.status(400).json({ error: 'عنوان الشعار وملف الصورة مطلوبان' });
    return;
  }
  const roleKey = String(b.role_key || 'partner');
  const info = db
    .prepare(
      `INSERT INTO brand_logos (title_ar, title_en, role_key, logo_url, alt_text, placement, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.title_ar,
      b.title_en || '',
      roleKey,
      b.logo_url,
      b.alt_text || b.title_ar,
      b.placement || 'general',
      Number(b.sort_order ?? 10),
      b.is_active !== false ? 1 : 0
    );

  if (b.assign_slot && LOGO_SLOT_MAP[String(b.assign_slot)]) {
    db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))").run(
      LOGO_SLOT_MAP[String(b.assign_slot)],
      b.logo_url
    );
  }
  logAudit(req, 'create', 'brand_logo', info.lastInsertRowid, { title_ar: b.title_ar, roleKey });
  res.json(db.prepare('SELECT * FROM brand_logos WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/brand-logos/:id', requireAnyPermission(['logos', 'settings']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM brand_logos WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الشعار غير موجود' });
    return;
  }
  const b = req.body;
  db.prepare(
    `UPDATE brand_logos SET title_ar = ?, title_en = ?, role_key = ?, logo_url = ?, alt_text = ?, placement = ?, sort_order = ?, is_active = ? WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.role_key ?? existing.role_key,
    b.logo_url ?? existing.logo_url,
    b.alt_text ?? existing.alt_text,
    b.placement ?? existing.placement,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );

  // Keep synced setting up to date if url changed and this logo was active for that slot
  const nextUrl = b.logo_url ?? existing.logo_url;
  const nextRole = b.role_key ?? existing.role_key;
  if (LOGO_SLOT_MAP[nextRole] && existing.logo_url && nextUrl !== existing.logo_url) {
    const cur = db.prepare('SELECT value FROM settings WHERE key = ?').get(LOGO_SLOT_MAP[nextRole]) as { value: string } | undefined;
    if (!cur || cur.value === existing.logo_url) {
      db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))").run(
        LOGO_SLOT_MAP[nextRole],
        nextUrl
      );
    }
  }

  logAudit(req, 'update', 'brand_logo', id);
  res.json(db.prepare('SELECT * FROM brand_logos WHERE id = ?').get(id));
});

router.post('/brand-logos/:id/assign', requireAnyPermission(['logos', 'settings']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const slot = String(req.body.slot || '');
  const settingKey = LOGO_SLOT_MAP[slot];
  if (!settingKey) {
    res.status(400).json({ error: 'موضع التعيين غير صالح' });
    return;
  }
  const existing = db.prepare('SELECT * FROM brand_logos WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الشعار غير موجود' });
    return;
  }
  db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))").run(
    settingKey,
    existing.logo_url
  );
  logAudit(req, 'assign_logo_slot', 'settings', settingKey, { brandLogoId: id, logo_url: existing.logo_url });
  syncPublicSeoFiles();
  res.json({ success: true, slot, settingKey, logo_url: existing.logo_url });
});

router.put('/brand-logos/quick-settings', requireAnyPermission(['logos', 'settings']), (req: AuthedRequest, res: Response) => {
  const allowedKeys = new Set(['logo_url', 'favicon_url', 'og_image_url', 'home_logo_url', 'umbrella_logo_url', 'ministry_logo_url']);
  const upsert = db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))");
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(req.body || {})) {
      if (allowedKeys.has(k) && typeof v === 'string') {
        upsert.run(k, v);
      }
    }
  });
  tx();
  logAudit(req, 'update_brand_slots', 'settings', 'brand_logos', req.body || {});
  syncPublicSeoFiles();
  res.json({ success: true });
});

router.delete('/brand-logos/:id', requireAnyPermission(['logos', 'settings']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM brand_logos WHERE id = ?').run(id);
  logAudit(req, 'delete', 'brand_logo', id);
  res.json({ success: true });
});

// ==================== CERTIFICATES & AI CERTIFICATE STUDIO ====================
router.get('/certificates', requirePermission('certificates'), (req: AuthedRequest, res: Response) => {
  const q = req.query.search ? `%${String(req.query.search).trim()}%` : '';
  if (q) {
    res.json(
      db
        .prepare(
          `SELECT * FROM certificates
           WHERE certificate_number LIKE ? OR recipient_name LIKE ? OR course_title LIKE ? OR recipient_email LIKE ?
           ORDER BY created_at DESC, id DESC`
        )
        .all(q, q, q, q)
    );
    return;
  }
  res.json(db.prepare('SELECT * FROM certificates ORDER BY created_at DESC, id DESC').all());
});

router.get('/certificates/options', requirePermission('certificates'), (_req: AuthedRequest, res: Response) => {
  const members = db
    .prepare(
      `SELECT m.id, m.member_number, m.full_name, m.email, m.governorate, m.position_title, c.name_ar as committee_name
       FROM members m
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE m.status = 'active'
       ORDER BY m.id DESC`
    )
    .all();
  const trainings = db
    .prepare('SELECT id, title_ar, track, trainer_name, hours, start_date, registration_status FROM trainings ORDER BY created_at DESC')
    .all();
  const events = db
    .prepare('SELECT id, title_ar, event_type, event_date, organizer, location, status FROM events ORDER BY event_date DESC')
    .all();
  res.json({ members, trainings, events });
});

router.get('/certificates/program-registrants', requirePermission('certificates'), (req: AuthedRequest, res: Response) => {
  const sourceType = String(req.query.source_type || '');
  const sourceId = Number(req.query.source_id || 0);
  if (!sourceId || (sourceType !== 'training' && sourceType !== 'event')) {
    res.status(400).json({ error: 'حدد البرنامج التدريبي أو الورشة/الفعالية أولاً' });
    return;
  }

  if (sourceType === 'training') {
    const rows = db
      .prepare('SELECT * FROM training_registrations WHERE training_id = ? ORDER BY created_at DESC')
      .all(sourceId) as any[];
    const enriched = rows.map((r) => {
      const matchedMember =
        (r.member_number
          ? (db.prepare('SELECT id, member_number, full_name, email FROM members WHERE member_number = ? LIMIT 1').get(r.member_number) as any)
          : null) ||
        (r.email
          ? (db.prepare('SELECT id, member_number, full_name, email FROM members WHERE lower(email) = lower(?) LIMIT 1').get(r.email) as any)
          : null);
      const existingCert = db
        .prepare(
          `SELECT id, certificate_number FROM certificates
           WHERE training_id = ? AND status = 'valid'
             AND ((member_id IS NOT NULL AND member_id = ?) OR (recipient_email != '' AND lower(recipient_email) = lower(?)) OR trim(recipient_name) = trim(?))
           LIMIT 1`
        )
        .get(sourceId, matchedMember?.id || -1, r.email || '', r.full_name || '') as any;
      return {
        ...r,
        member_id: matchedMember?.id || null,
        matched_member_number: matchedMember?.member_number || r.member_number || '',
        already_certified: Boolean(existingCert),
        certificate_number: existingCert?.certificate_number || null
      };
    });
    res.json(enriched);
    return;
  }

  const rows = db
    .prepare('SELECT * FROM event_registrations WHERE event_id = ? ORDER BY created_at DESC')
    .all(sourceId) as any[];
  const enriched = rows.map((r) => {
    const matchedMember = r.email
      ? (db.prepare('SELECT id, member_number, full_name, email FROM members WHERE lower(email) = lower(?) LIMIT 1').get(r.email) as any)
      : null;
    const existingCert = db
      .prepare(
        `SELECT id, certificate_number FROM certificates
         WHERE event_id = ? AND status = 'valid'
           AND ((member_id IS NOT NULL AND member_id = ?) OR (recipient_email != '' AND lower(recipient_email) = lower(?)) OR trim(recipient_name) = trim(?))
         LIMIT 1`
      )
      .get(sourceId, matchedMember?.id || -1, r.email || '', r.full_name || '') as any;
    return {
      ...r,
      status: 'confirmed',
      member_id: matchedMember?.id || null,
      matched_member_number: matchedMember?.member_number || '',
      already_certified: Boolean(existingCert),
      certificate_number: existingCert?.certificate_number || null
    };
  });
  res.json(enriched);
});

router.post('/certificates/ai-generate', requirePermission('certificates'), async (req: AuthedRequest, res: Response) => {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    res.status(500).json({
      error: 'مفتاح الذكاء الاصطناعي (GEMINI_API_KEY) غير متاح حاليًا. يرجى التأكد من إعداده في لوحة الأسرار (Settings > Secrets).'
    });
    return;
  }

  const b = req.body || {};
  const promptText = String(b.prompt || '').trim();
  const activityType = String(b.activity_type || 'training').trim();
  const programTitle = String(b.program_title || '').trim();
  const trainerName = String(b.trainer_name || '').trim();
  const hoursCount = Number(b.hours_count || 0);
  const stylePreference = String(b.style_preference || '').trim();

  if (!promptText && !programTitle) {
    res.status(400).json({ error: 'يرجى كتابة وصف للشهادة أو اختيار اسم التدريب/الورشة/الدوري' });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

    const activityLabels: Record<string, string> = {
      training: 'برنامج تدريبي متخصص',
      workshop: 'ورشة عمل تطبيقية',
      periodic: 'دورة / دوري توعوي ومنافسة رقمية',
      honor: 'تكريم ومشاركة مجتمعية'
    };

    const userPrompt = [
      `نوع الفعالية: ${activityLabels[activityType] || activityType}`,
      programTitle ? `اسم التدريب/الورشة/الدوري: ${programTitle}` : '',
      trainerName ? `المدرب / الجهة المشرفة: ${trainerName}` : '',
      hoursCount > 0 ? `عدد الساعات التدريبية: ${hoursCount}` : '',
      stylePreference ? `الطابع البصري المطلوب: ${stylePreference}` : '',
      promptText ? `تفاصيل ووصف المطلوب: ${promptText}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: userPrompt,
      config: {
        systemInstruction:
          'أنت خبير تصميم وصياغة شهادات رسمية لمبادرة "جيل رقمي آمن" (تحت مظلة الاتحاد النوعي حكاية وطن المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي). أنشئ محتوى شهادة عربية احترافية ورصينة ومناسبة للتدريبات وورش العمل والدوريات الرقمية. اختر template_style من القيم المسموحة فقط: official_navy أو cyber_cyan أو royal_gold أو emerald_honor، وألوان hex متناسقة وواضحة للطباعة.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title_ar: {
              type: Type.STRING,
              description: 'عنوان الشهادة الرئيسي بالعربية (مثل: شهادة إتمام وتقدير رسمية أو شهادة اجتياز ورشة عمل).'
            },
            subtitle_ar: {
              type: Type.STRING,
              description: 'شارة أو عنوان فرعي مختصر للشهادة (مثل: SAFE DIGITAL GENERATION — اعتماد تدريبي).'
            },
            course_title: {
              type: Type.STRING,
              description: 'اسم التدريب أو الورشة أو الدوري بصياغة رسمية واضحة.'
            },
            body_text_ar: {
              type: Type.STRING,
              description: 'نص الشهادة الرسمي الذي يسبق اسم البرنامج أو يصف الإنجاز بعبارة احترافية موجزة (جملة إلى جملتين).'
            },
            suggested_hours: {
              type: Type.INTEGER,
              description: 'عدد الساعات التدريبية المقترح (رقم صحيح، 0 إذا لم يكن مناسبًا).'
            },
            suggested_grade: {
              type: Type.STRING,
              description: 'التقدير المقترح بالعربية (مثل: امتياز، اجتياز بنجاح، مشاركة فعالة).'
            },
            template_style: {
              type: Type.STRING,
              description: 'أحد القيم: official_navy, cyber_cyan, royal_gold, emerald_honor'
            },
            primary_color: {
              type: Type.STRING,
              description: 'كود لون أساسي داكن بصيغة hex مثل #0A192F أو #064E3B أو #78350F.'
            },
            accent_color: {
              type: Type.STRING,
              description: 'كود لون تمييزي بصيغة hex مثل #06B6D4 أو #D97706 أو #10B981.'
            }
          },
          required: ['title_ar', 'subtitle_ar', 'course_title', 'body_text_ar', 'suggested_hours', 'suggested_grade', 'template_style', 'primary_color', 'accent_color']
        }
      }
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'لم يُرجع نموذج الذكاء الاصطناعي استجابة صالحة. يرجى المحاولة مرة أخرى.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    const allowedStyles = ['official_navy', 'cyber_cyan', 'royal_gold', 'emerald_honor'];
    const safeStyle = allowedStyles.includes(parsed.template_style) ? parsed.template_style : 'official_navy';
    res.json({
      ...parsed,
      template_style: safeStyle
    });
  } catch (err: any) {
    const statusCode = Number(err?.status || err?.code || 500);
    const msg = String(err?.message || 'حدث خطأ أثناء الاتصال بخدمة الذكاء الاصطناعي');
    if (statusCode === 400 || statusCode === 403 || /API_KEY|PERMISSION_DENIED/i.test(msg)) {
      res.status(400).json({ error: 'مفتاح Gemini API غير صالح أو يفتقر للصلاحية. راجع الإعداد في Settings > Secrets.' });
      return;
    }
    if (statusCode === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
      res.status(429).json({ error: 'تم استهلاك الحد المسموح للطلبات حاليًا. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.' });
      return;
    }
    res.status(500).json({ error: `تعذر توليد الشهادة بالذكاء الاصطناعي: ${msg}` });
  }
});

function insertSingleCertificate(params: {
  member_id: number | null;
  recipient_name: string;
  recipient_email: string;
  course_title: string;
  issue_date: string;
  trainer_name: string;
  template_style: string;
  activity_type: string;
  training_id: number | null;
  event_id: number | null;
  hours_count: number;
  grade_ar: string;
  title_ar: string;
  subtitle_ar: string;
  body_text_ar: string;
  primary_color: string;
  accent_color: string;
}) {
  const certNumber = generateSafeCode('CERT');
  const qrToken = crypto.randomBytes(10).toString('hex');
  const info = db
    .prepare(
      `INSERT INTO certificates (
         certificate_number, member_id, recipient_name, recipient_email, course_title,
         issue_date, trainer_name, template_style, activity_type, training_id, event_id,
         hours_count, grade_ar, title_ar, subtitle_ar, body_text_ar, primary_color, accent_color,
         status, qr_token
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?)`
    )
    .run(
      certNumber,
      params.member_id,
      params.recipient_name,
      params.recipient_email,
      params.course_title,
      params.issue_date,
      params.trainer_name,
      params.template_style,
      params.activity_type,
      params.training_id,
      params.event_id,
      params.hours_count,
      params.grade_ar,
      params.title_ar,
      params.subtitle_ar,
      params.body_text_ar,
      params.primary_color,
      params.accent_color,
      qrToken
    );

  if (params.recipient_email) {
    db.prepare(
      `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
       VALUES (?, ?, ?, 'certificate', ?)`
    ).run(
      params.recipient_email,
      'شهادة إلكترونية جديدة معتمدة',
      `تم إصدار شهادة "${params.course_title}" برقم ${certNumber}. يمكنك عرضها وتحميلها من بوابة العضو.`,
      certNumber
    );
  }

  return db.prepare('SELECT * FROM certificates WHERE id = ?').get(info.lastInsertRowid) as any;
}

router.post('/certificates', requirePermission('certificates'), (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const courseTitle = String(b.course_title || '').trim();
  if (!courseTitle) {
    res.status(400).json({ error: 'اسم التدريب أو الورشة أو الدوري مطلوب لإصدار الشهادة' });
    return;
  }

  const basePayload = {
    course_title: courseTitle,
    issue_date: String(b.issue_date || new Date().toISOString().slice(0, 10)),
    trainer_name: String(b.trainer_name || 'إدارة التدريب والتثقيف'),
    template_style: String(b.template_style || 'official_navy'),
    activity_type: String(b.activity_type || 'training'),
    training_id: b.training_id ? Number(b.training_id) : null,
    event_id: b.event_id ? Number(b.event_id) : null,
    hours_count: Number(b.hours_count || 0),
    grade_ar: String(b.grade_ar || ''),
    title_ar: String(b.title_ar || 'شهادة إتمام وتقدير رسمية'),
    subtitle_ar: String(b.subtitle_ar || ''),
    body_text_ar: String(b.body_text_ar || ''),
    primary_color: String(b.primary_color || '#0A192F'),
    accent_color: String(b.accent_color || '#06B6D4')
  };

  const memberIds: number[] = Array.isArray(b.member_ids)
    ? b.member_ids.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
    : b.member_id
      ? [Number(b.member_id)]
      : [];

  if (memberIds.length > 0) {
    const created: any[] = [];
    for (const mId of memberIds) {
      const m = db.prepare('SELECT id, full_name, email FROM members WHERE id = ?').get(mId) as any;
      if (!m) continue;
      const row = insertSingleCertificate({
        ...basePayload,
        member_id: m.id,
        recipient_name: m.full_name,
        recipient_email: m.email || ''
      });
      created.push(row);
    }
    if (created.length === 0) {
      res.status(404).json({ error: 'لم يتم العثور على الأعضاء المحددين' });
      return;
    }
    logAudit(req, 'create_bulk', 'certificate', created.map((c) => c.certificate_number).join(','), {
      count: created.length,
      course_title: courseTitle
    });
    res.json({ ...created[0], created, count: created.length });
    return;
  }

  const recipientName = String(b.recipient_name || '').trim();
  if (!recipientName) {
    res.status(400).json({ error: 'يرجى اختيار عضو واحد على الأقل أو كتابة اسم المستفيد' });
    return;
  }

  const recipientEmail = String(b.recipient_email || '').trim().toLowerCase();
  const matchedMember = recipientEmail
    ? (db.prepare('SELECT id FROM members WHERE lower(email) = lower(?) LIMIT 1').get(recipientEmail) as any)
    : null;

  const created = insertSingleCertificate({
    ...basePayload,
    member_id: matchedMember?.id || null,
    recipient_name: recipientName,
    recipient_email: recipientEmail
  });
  logAudit(req, 'create', 'certificate', created.id, { certNumber: created.certificate_number, recipient_name: recipientName });
  res.json({ ...created, created: [created], count: 1 });
});

router.post('/certificates/award-from-program', requirePermission('certificates'), (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const sourceType = String(b.source_type || '');
  const sourceId = Number(b.source_id || 0);
  if (!sourceId || (sourceType !== 'training' && sourceType !== 'event')) {
    res.status(400).json({ error: 'حدد التدريب أو الورشة/الفعالية أولاً' });
    return;
  }

  const program =
    sourceType === 'training'
      ? (db.prepare('SELECT * FROM trainings WHERE id = ?').get(sourceId) as any)
      : (db.prepare('SELECT * FROM events WHERE id = ?').get(sourceId) as any);

  if (!program) {
    res.status(404).json({ error: 'البرنامج أو الورشة غير موجودة' });
    return;
  }

  const selectedRegIds: number[] = Array.isArray(b.registration_ids)
    ? b.registration_ids.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
    : [];

  let registrations =
    sourceType === 'training'
      ? (db.prepare('SELECT * FROM training_registrations WHERE training_id = ?').all(sourceId) as any[])
      : (db.prepare('SELECT * FROM event_registrations WHERE event_id = ?').all(sourceId) as any[]);

  if (selectedRegIds.length > 0) {
    registrations = registrations.filter((r) => selectedRegIds.includes(Number(r.id)));
  } else if (sourceType === 'training' && b.only_completed) {
    registrations = registrations.filter((r) => r.status === 'completed' || r.status === 'confirmed');
  }

  if (registrations.length === 0) {
    res.status(400).json({ error: 'لا يوجد مشاركون مطابقون لإصدار الشهادات لهم' });
    return;
  }

  const defaultActivityType =
    b.activity_type ||
    (sourceType === 'training'
      ? 'training'
      : program.event_type === 'competition'
        ? 'periodic'
        : 'workshop');

  const basePayload = {
    course_title: String(b.course_title || program.title_ar),
    issue_date: String(b.issue_date || new Date().toISOString().slice(0, 10)),
    trainer_name: String(b.trainer_name || program.trainer_name || program.organizer || 'إدارة التدريب والتثقيف'),
    template_style: String(b.template_style || 'official_navy'),
    activity_type: String(defaultActivityType),
    training_id: sourceType === 'training' ? sourceId : null,
    event_id: sourceType === 'event' ? sourceId : null,
    hours_count: Number(b.hours_count ?? program.hours ?? 0),
    grade_ar: String(b.grade_ar || ''),
    title_ar: String(
      b.title_ar ||
        (defaultActivityType === 'workshop'
          ? 'شهادة حضور ومشاركة في ورشة عمل'
          : defaultActivityType === 'periodic'
            ? 'شهادة تقدير ومشاركة في الدوري التوعوي'
            : 'شهادة إتمام برنامج تدريبي')
    ),
    subtitle_ar: String(b.subtitle_ar || ''),
    body_text_ar: String(b.body_text_ar || ''),
    primary_color: String(b.primary_color || '#0A192F'),
    accent_color: String(b.accent_color || '#06B6D4')
  };

  const created: any[] = [];
  let skipped = 0;

  for (const reg of registrations) {
    const matchedMember =
      (reg.member_number
        ? (db.prepare('SELECT id, full_name, email FROM members WHERE member_number = ? LIMIT 1').get(reg.member_number) as any)
        : null) ||
      (reg.email
        ? (db.prepare('SELECT id, full_name, email FROM members WHERE lower(email) = lower(?) LIMIT 1').get(reg.email) as any)
        : null);

    const dup =
      sourceType === 'training'
        ? db
            .prepare(
              `SELECT id FROM certificates WHERE training_id = ? AND status = 'valid'
               AND ((member_id IS NOT NULL AND member_id = ?) OR (recipient_email != '' AND lower(recipient_email) = lower(?)) OR trim(recipient_name) = trim(?))
               LIMIT 1`
            )
            .get(sourceId, matchedMember?.id || -1, reg.email || '', reg.full_name || '')
        : db
            .prepare(
              `SELECT id FROM certificates WHERE event_id = ? AND status = 'valid'
               AND ((member_id IS NOT NULL AND member_id = ?) OR (recipient_email != '' AND lower(recipient_email) = lower(?)) OR trim(recipient_name) = trim(?))
               LIMIT 1`
            )
            .get(sourceId, matchedMember?.id || -1, reg.email || '', reg.full_name || '');

    if (dup) {
      skipped++;
      continue;
    }

    const row = insertSingleCertificate({
      ...basePayload,
      member_id: matchedMember?.id || null,
      recipient_name: matchedMember?.full_name || reg.full_name,
      recipient_email: matchedMember?.email || reg.email || ''
    });
    created.push(row);

    if (sourceType === 'training' && reg.status !== 'completed') {
      db.prepare("UPDATE training_registrations SET status = 'completed' WHERE id = ?").run(reg.id);
    }
  }

  logAudit(req, 'award_from_program', 'certificate', `${sourceType}:${sourceId}`, {
    count: created.length,
    skipped
  });

  res.json({ created, count: created.length, skipped });
});

router.patch('/certificates/:id', requirePermission('certificates'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM certificates WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الشهادة غير موجودة' });
    return;
  }
  const b = req.body;
  db.prepare(
    `UPDATE certificates SET
      recipient_name = ?, recipient_email = ?, course_title = ?, issue_date = ?, trainer_name = ?,
      status = ?, template_style = ?, activity_type = ?, hours_count = ?, grade_ar = ?,
      title_ar = ?, subtitle_ar = ?, body_text_ar = ?, primary_color = ?, accent_color = ?
     WHERE id = ?`
  ).run(
    b.recipient_name ?? existing.recipient_name,
    b.recipient_email ?? existing.recipient_email,
    b.course_title ?? existing.course_title,
    b.issue_date ?? existing.issue_date,
    b.trainer_name ?? existing.trainer_name,
    b.status ?? existing.status,
    b.template_style ?? existing.template_style,
    b.activity_type ?? existing.activity_type ?? 'training',
    b.hours_count !== undefined ? Number(b.hours_count) : Number(existing.hours_count || 0),
    b.grade_ar ?? existing.grade_ar ?? '',
    b.title_ar ?? existing.title_ar ?? 'شهادة إتمام وتقدير رسمية',
    b.subtitle_ar ?? existing.subtitle_ar ?? '',
    b.body_text_ar ?? existing.body_text_ar ?? '',
    b.primary_color ?? existing.primary_color ?? '#0A192F',
    b.accent_color ?? existing.accent_color ?? '#06B6D4',
    id
  );
  logAudit(req, 'update', 'certificate', id, req.body);
  res.json(db.prepare('SELECT * FROM certificates WHERE id = ?').get(id));
});

router.delete('/certificates/:id', requirePermission('certificates'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM certificates WHERE id = ?').run(id);
  logAudit(req, 'delete', 'certificate', id);
  res.json({ success: true });
});

// ==================== DIGITAL LIBRARY ====================
router.get('/library', requirePermission('library'), (_req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM digital_library ORDER BY created_at DESC').all());
});

router.post('/library', requirePermission('library'), (req: AuthedRequest, res: Response) => {
  const b = req.body;
  const info = db
    .prepare(
      `INSERT INTO digital_library (title_ar, title_en, category, description_ar, description_en, file_url, external_url, cover_image, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.title_ar,
      b.title_en || '',
      b.category || 'pdf_guide',
      b.description_ar || '',
      b.description_en || '',
      b.file_url || '',
      b.external_url || '',
      b.cover_image || '',
      b.is_published !== false ? 1 : 0
    );
  logAudit(req, 'create', 'digital_library', info.lastInsertRowid);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM digital_library WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/library/:id', requirePermission('library'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM digital_library WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'غير موجود' });
    return;
  }
  const b = req.body;
  db.prepare(
    `UPDATE digital_library SET title_ar = ?, title_en = ?, category = ?, description_ar = ?, description_en = ?,
      file_url = ?, external_url = ?, cover_image = ?, is_published = ? WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.category ?? existing.category,
    b.description_ar ?? existing.description_ar,
    b.description_en ?? existing.description_en,
    b.file_url ?? existing.file_url,
    b.external_url ?? existing.external_url,
    b.cover_image ?? existing.cover_image,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    id
  );
  logAudit(req, 'update', 'digital_library', id);
  syncPublicSeoFiles();
  res.json(db.prepare('SELECT * FROM digital_library WHERE id = ?').get(id));
});

router.delete('/library/:id', requirePermission('library'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM digital_library WHERE id = ?').run(id);
  logAudit(req, 'delete', 'digital_library', id);
  syncPublicSeoFiles();
  res.json({ success: true });
});

// ==================== CONTACTS ====================
router.get('/contacts', requirePermission('contacts'), (_req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM contact_messages ORDER BY created_at DESC').all());
});

router.patch('/contacts/:id', requirePermission('contacts'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('UPDATE contact_messages SET status = ? WHERE id = ?').run(req.body.status || 'replied', id);
  logAudit(req, 'update', 'contact_message', id, { status: req.body.status });
  res.json({ success: true });
});

router.delete('/contacts/:id', requirePermission('contacts'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM contact_messages WHERE id = ?').run(id);
  logAudit(req, 'delete', 'contact_message', id);
  res.json({ success: true });
});

// ==================== SETTINGS ====================
router.get('/settings', requirePermission('settings'), (_req: AuthedRequest, res: Response) => {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  res.json(map);
});

router.put('/settings', requirePermission('settings'), (req: AuthedRequest, res: Response) => {
  const entries = Object.entries(req.body || {});
  const upsert = db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))");
  const tx = db.transaction(() => {
    for (const [k, v] of entries) {
      upsert.run(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  });
  tx();
  logAudit(req, 'update_settings', 'settings', 'global', { keys: entries.map(([k]) => k) });
  syncPublicSeoFiles();
  res.json({ success: true });
});

// ==================== USERS & RBAC ADMINS ====================
router.get('/admins', requirePermission('admins'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT u.id as user_id, u.name, u.email, u.status, u.created_at,
              a.id as admin_id, a.role as admin_role, a.title_ar, a.permissions_json,
              a.committee_id, a.scope_type, c.name_ar as committee_name
       FROM admins a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN committees c ON c.id = a.committee_id
       ORDER BY a.id ASC`
    )
    .all();
  res.json({
    admins: rows,
    roles: Object.keys(ROLE_PERMISSIONS),
    permissionGroups: PERMISSION_GROUPS,
    roleDefaults: ROLE_PERMISSIONS
  });
});

router.post('/admins', requirePermission('admins:create'), (req: AuthedRequest, res: Response) => {
  const { name, email, password, admin_role, title_ar, permissions, committee_id, scope_type } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) {
    res.status(400).json({ error: 'البريد الإلكتروني مطلوب' });
    return;
  }
  const roleKey = ROLE_PERMISSIONS[admin_role] ? admin_role : 'content_editor';
  if ((roleKey === 'super_admin' || roleKey === 'president') && req.user?.adminRole !== 'super_admin') {
    res.status(403).json({ error: 'تعيين مدير عام أو رئيس مبادرة مسموح للمدير العام فقط' });
    return;
  }

  const isCommitteeScopedRole = ['committee_head', 'committee_vp', 'committee_assistant'].includes(roleKey) || scope_type === 'committee';
  const resolvedCommitteeId = isCommitteeScopedRole && committee_id ? Number(committee_id) : null;
  if (['committee_head', 'committee_vp', 'committee_assistant'].includes(roleKey) && !resolvedCommitteeId) {
    res.status(400).json({ error: 'يرجى تحديد اللجنة المرتبطة بهذا الدور الإداري' });
    return;
  }
  const resolvedScopeType = resolvedCommitteeId ? 'committee' : 'global';

  let initialPerms = ROLE_PERMISSIONS[roleKey];
  if (Array.isArray(permissions) && req.user?.adminRole === 'super_admin') {
    initialPerms = permissions.filter((p) => typeof p === 'string');
  } else if (req.user?.adminRole !== 'super_admin') {
    initialPerms = initialPerms.filter((p) => !p.startsWith('admins'));
  }

  const existing = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(normalizedEmail) as any;
  if (existing) {
    const existingAdmin = db.prepare('SELECT * FROM admins WHERE user_id = ?').get(existing.id) as any;
    if (existingAdmin) {
      res.status(400).json({ error: 'هذا البريد مضاف بالفعل في قائمة الإدارة' });
      return;
    }
    if (password && String(password).length >= 8) {
      db.prepare('UPDATE users SET password_hash = ?, role = ?, name = COALESCE(?, name), status = ? WHERE id = ?').run(
        bcrypt.hashSync(String(password), 12),
        roleKey,
        name ? String(name).trim() : null,
        'active',
        existing.id
      );
    } else {
      db.prepare('UPDATE users SET role = ?, name = COALESCE(?, name), status = ? WHERE id = ?').run(
        roleKey,
        name ? String(name).trim() : null,
        'active',
        existing.id
      );
    }
    db.prepare('INSERT INTO admins (user_id, role, permissions_json, title_ar, committee_id, scope_type) VALUES (?, ?, ?, ?, ?, ?)').run(
      existing.id,
      roleKey,
      JSON.stringify(initialPerms),
      title_ar || roleKey,
      resolvedCommitteeId,
      resolvedScopeType
    );
    logAudit(req, 'promote_admin', 'admin', existing.id, { email: normalizedEmail, role: roleKey, committee_id: resolvedCommitteeId });
    res.json({ success: true, user_id: existing.id, promoted: true });
    return;
  }

  if (!name || !password || String(password).length < 8) {
    res.status(400).json({ error: 'الاسم وكلمة مرور (8 أحرف على الأقل) مطلوبة للحساب الجديد' });
    return;
  }
  const hash = bcrypt.hashSync(String(password), 12);
  const u = db
    .prepare('INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)')
    .run(String(name).trim(), normalizedEmail, hash, roleKey, 'active');
  db.prepare('INSERT INTO admins (user_id, role, permissions_json, title_ar, committee_id, scope_type) VALUES (?, ?, ?, ?, ?, ?)').run(
    u.lastInsertRowid,
    roleKey,
    JSON.stringify(initialPerms),
    title_ar || roleKey,
    resolvedCommitteeId,
    resolvedScopeType
  );
  logAudit(req, 'create_admin', 'admin', u.lastInsertRowid, { email: normalizedEmail, role: roleKey, committee_id: resolvedCommitteeId });
  res.json({ success: true, user_id: u.lastInsertRowid });
});

router.patch('/admins/:userId', requirePermission('admins:edit'), (req: AuthedRequest, res: Response) => {
  const userId = Number(req.params.userId);
  const targetAdmin = db.prepare('SELECT role, committee_id, scope_type FROM admins WHERE user_id = ?').get(userId) as
    | { role: string; committee_id: number | null; scope_type: string }
    | undefined;
  const { admin_role, status, title_ar, password, name, email, committee_id, scope_type } = req.body;
  if ((targetAdmin?.role === 'super_admin' || admin_role === 'super_admin') && req.user?.adminRole !== 'super_admin') {
    res.status(403).json({ error: 'تعديل حساب المدير العام مقتصر على المدير العام فقط' });
    return;
  }
  if (name) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(name).trim(), userId);
  }
  if (email && String(email).trim()) {
    const cleanEmail = String(email).trim().toLowerCase();
    const conflict = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?) AND id != ?').get(cleanEmail, userId);
    if (conflict) {
      res.status(400).json({ error: 'البريد الإلكتروني مستخدم لحساب آخر بالفعل' });
      return;
    }
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(cleanEmail, userId);
  }
  if (title_ar !== undefined) {
    db.prepare('UPDATE admins SET title_ar = ? WHERE user_id = ?').run(String(title_ar).trim(), userId);
  }

  const nextRole = admin_role && ROLE_PERMISSIONS[admin_role] ? admin_role : targetAdmin?.role || 'content_editor';
  const nextCommitteeId =
    committee_id !== undefined
      ? committee_id
        ? Number(committee_id)
        : null
      : targetAdmin?.committee_id ?? null;
  if (['committee_head', 'committee_vp', 'committee_assistant'].includes(nextRole) && !nextCommitteeId) {
    res.status(400).json({ error: 'يرجى تحديد اللجنة المرتبطة بهذا الدور الإداري' });
    return;
  }
  const nextScopeType =
    scope_type === 'committee' || (['committee_head', 'committee_vp', 'committee_assistant'].includes(nextRole) && nextCommitteeId)
      ? 'committee'
      : 'global';

  if (admin_role && ROLE_PERMISSIONS[admin_role]) {
    let nextPerms = ROLE_PERMISSIONS[admin_role];
    if (req.user?.adminRole !== 'super_admin') {
      nextPerms = nextPerms.filter((p) => !p.startsWith('admins'));
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(admin_role, userId);
    db.prepare('UPDATE admins SET role = ?, permissions_json = ?, title_ar = COALESCE(?, title_ar), committee_id = ?, scope_type = ? WHERE user_id = ?').run(
      admin_role,
      JSON.stringify(nextPerms),
      title_ar ?? null,
      nextScopeType === 'committee' ? nextCommitteeId : null,
      nextScopeType,
      userId
    );
  } else if (committee_id !== undefined || scope_type !== undefined) {
    db.prepare('UPDATE admins SET committee_id = ?, scope_type = ? WHERE user_id = ?').run(
      nextScopeType === 'committee' ? nextCommitteeId : null,
      nextScopeType,
      userId
    );
  }

  if (status) {
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, userId);
  }
  if (password && String(password).length >= 8) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(password), 12), userId);
  }
  logAudit(req, 'update_admin', 'admin', userId, { admin_role, status, email, committee_id: nextCommitteeId });
  res.json({ success: true });
});

// Exclusive Super Admin Granular Permission Control
router.patch('/admins/:userId/permissions', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
  const userId = Number(req.params.userId);
  const targetAdmin = db.prepare('SELECT id, role FROM admins WHERE user_id = ?').get(userId) as { id: number; role: string } | undefined;
  if (!targetAdmin) {
    res.status(404).json({ error: 'حساب المشرف غير موجود' });
    return;
  }
  if (targetAdmin.role === 'super_admin') {
    res.status(400).json({ error: 'يمتلك المسؤول الرئيسي كافة الصلاحيات بشكل دائم' });
    return;
  }
  const rawPerms = Array.isArray(req.body.permissions) ? req.body.permissions : [];
  const validKeys = new Set<string>(PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key)));
  validKeys.add('committees:read');
  validKeys.add('events:read');
  validKeys.add('members:read');

  const cleaned = Array.from(new Set(rawPerms.filter((p: unknown) => typeof p === 'string' && validKeys.has(p))));
  // Include marker so empty permission set stays intentionally empty instead of falling back
  const toSave = cleaned.length > 0 ? cleaned : ['__granular__'];

  db.prepare('UPDATE admins SET permissions_json = ? WHERE user_id = ?').run(JSON.stringify(toSave), userId);
  logAudit(req, 'update_permissions', 'admin', userId, { permissions: cleaned });
  res.json({ success: true, permissions: cleaned });
});

router.delete('/admins/:userId', requirePermission('admins:delete'), (req: AuthedRequest, res: Response) => {
  const userId = Number(req.params.userId);
  const targetAdmin = db.prepare('SELECT role FROM admins WHERE user_id = ?').get(userId) as { role: string } | undefined;
  if (targetAdmin?.role === 'super_admin' && req.user?.adminRole !== 'super_admin') {
    res.status(403).json({ error: 'حذف المدير العام مقتصر على المدير العام فقط' });
    return;
  }
  if (req.user?.userId === userId) {
    res.status(400).json({ error: 'لا يمكنك حذف حسابك الحالي' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  logAudit(req, 'delete_admin', 'admin', userId);
  res.json({ success: true });
});

// ==================== PASSWORD RECOVERY MANAGEMENT (SUPER ADMIN) ====================
router.get('/password-resets', requireSuperAdmin, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT r.id, r.user_id, r.email, r.expires_at, r.used_at, r.created_at,
              u.name as user_name, u.role as user_role
       FROM platform_password_resets r
       LEFT JOIN users u ON u.id = r.user_id
       ORDER BY r.id DESC LIMIT 40`
    )
    .all();
  res.json({ resets: rows });
});

router.post('/users/:userId/issue-reset-code', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
  const userId = Number(req.params.userId);
  const target = db.prepare('SELECT id, name, email FROM users WHERE id = ? LIMIT 1').get(userId) as
    | { id: number; name: string; email: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'حساب المستخدم غير موجود' });
    return;
  }
  const rawCode = crypto.randomBytes(5).toString('hex').toUpperCase();
  const tokenHash = crypto.createHash('sha256').update(rawCode).digest('hex');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  db.transaction(() => {
    db.prepare("UPDATE platform_password_resets SET used_at = datetime('now') WHERE user_id = ? AND (used_at IS NULL OR used_at = '')").run(
      target.id
    );
    db.prepare(
      `INSERT INTO platform_password_resets (user_id, email, token_hash, expires_at, requested_ip)
       VALUES (?, ?, ?, ?, ?)`
    ).run(target.id, target.email, tokenHash, expiresAt, req.ip || '');
  })();

  logAudit(req, 'issue_password_reset_code', 'user', target.id, { email: target.email });
  res.json({
    success: true,
    code: rawCode,
    email: target.email,
    userName: target.name,
    expiresAt
  });
});

router.post('/password-resets/:id/issue-code', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
  const resetId = Number(req.params.id);
  const reqRow = db.prepare('SELECT * FROM platform_password_resets WHERE id = ?').get(resetId) as any;
  if (!reqRow || !reqRow.user_id) {
    res.status(404).json({ error: 'طلب الاستعادة غير موجود' });
    return;
  }
  const rawCode = crypto.randomBytes(5).toString('hex').toUpperCase();
  const tokenHash = crypto.createHash('sha256').update(rawCode).digest('hex');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  db.transaction(() => {
    db.prepare("UPDATE platform_password_resets SET used_at = datetime('now') WHERE user_id = ? AND (used_at IS NULL OR used_at = '')").run(
      reqRow.user_id
    );
    db.prepare(
      `INSERT INTO platform_password_resets (user_id, email, token_hash, expires_at, requested_ip)
       VALUES (?, ?, ?, ?, ?)`
    ).run(reqRow.user_id, reqRow.email, tokenHash, expiresAt, req.ip || '');
  })();

  logAudit(req, 'issue_password_reset_code', 'user', reqRow.user_id, { email: reqRow.email });
  res.json({
    success: true,
    code: rawCode,
    email: reqRow.email,
    expiresAt
  });
});

// ==================== AUDIT LOGS ====================
router.get('/audit-logs', requirePermission('audit'), (req: AuthedRequest, res: Response) => {
  const entityType = req.query.entity_type ? String(req.query.entity_type).trim() : '';
  const action = req.query.action ? String(req.query.action).trim() : '';
  const search = req.query.search ? `%${String(req.query.search).trim()}%` : '';
  const limitRaw = Number(req.query.limit || 300);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 && limitRaw <= 1000 ? Math.floor(limitRaw) : 300;

  let sql = 'SELECT * FROM audit_logs WHERE 1=1';
  const params: unknown[] = [];
  if (entityType) {
    sql += ' AND entity_type = ?';
    params.push(entityType);
  }
  if (action) {
    sql += ' AND action LIKE ?';
    params.push(`%${action}%`);
  }
  if (search) {
    sql += ' AND (admin_email LIKE ? OR action LIKE ? OR entity_type LIKE ? OR entity_id LIKE ? OR details_json LIKE ?)';
    params.push(search, search, search, search, search);
  }
  sql += ' ORDER BY id DESC LIMIT ?';
  params.push(limit);
  res.json(db.prepare(sql).all(...params));
});

// ==================== FULL PLATFORM BACKUP & CROSS-ENVIRONMENT SYNC ====================
const BACKUP_TABLES_ORDER: { name: string; columns: string[] }[] = [
  { name: 'settings', columns: ['key', 'value', 'updated_at'] },
  {
    name: 'committees',
    columns: [
      'id', 'slug', 'name_ar', 'name_en', 'logo_url', 'description_ar', 'description_en',
      'tasks_ar', 'tasks_en', 'head_name', 'head_title', 'deputy_head_name', 'coordinator_name',
      'sort_order', 'is_active', 'created_at'
    ]
  },
  {
    name: 'members',
    columns: [
      'id', 'user_id', 'member_number', 'full_name', 'full_name_en', 'age', 'avatar_url', 'birth_date',
      'gender', 'governorate', 'area', 'phone', 'whatsapp', 'email', 'qualification',
      'university_school', 'major', 'graduation_year', 'national_id_number',
      'national_id_front_url', 'national_id_back_url', 'committee_id', 'position_title',
      'status', 'joined_at', 'renewed_at', 'expires_at',
      'wants_training_team', 'trainer_certificate_url', 'training_specialization', 'training_experience_years',
      'trainer_request_status', 'trainer_review_notes',
      'wants_admin_role', 'requested_admin_role', 'requested_admin_department', 'requested_admin_governorate',
      'admin_leadership_experience', 'admin_skills_summary', 'admin_role_motivation',
      'admin_role_request_status', 'approved_admin_role',
      'archived_at', 'archived_by', 'archive_reason', 'created_at'
    ]
  },
  {
    name: 'committee_members',
    columns: ['id', 'committee_id', 'member_id', 'person_name', 'role_title', 'avatar_url', 'bio', 'joined_at', 'is_head']
  },
  {
    name: 'leadership',
    columns: [
      'id', 'name_ar', 'name_en', 'role_ar', 'role_en', 'tier', 'committee_id', 'governorate',
      'avatar_url', 'bio_ar', 'bio_en', 'joined_at', 'sort_order', 'is_active'
    ]
  },
  {
    name: 'membership_applications',
    columns: [
      'id', 'application_number', 'full_name', 'age', 'avatar_url', 'birth_date', 'gender', 'governorate',
      'area', 'phone', 'whatsapp', 'email', 'qualification', 'university_school', 'major',
      'graduation_year', 'experiences', 'skills', 'interests', 'preferred_committee_id',
      'assigned_committee_id', 'reason', 'availability', 'cv_url', 'national_id_number',
      'national_id_front_url', 'national_id_back_url',
      'about_yourself', 'about_initiative', 'learning_goals', 'commitment_level',
      'previous_initiatives', 'conflict_handling', 'distinctive_qualities', 'inquiries_notes',
      'wants_training_team', 'trainer_certificate_url', 'training_specialization', 'training_experience_years',
      'trainer_request_status', 'trainer_review_notes',
      'wants_admin_role', 'requested_admin_role', 'requested_admin_department', 'requested_admin_governorate',
      'admin_leadership_experience', 'admin_skills_summary', 'admin_role_motivation',
      'admin_role_request_status', 'approved_admin_role',
      'custom_answers_json', 'status', 'admin_notes', 'reviewed_by', 'reviewed_at',
      'is_archived', 'archived_at', 'archived_by', 'archive_reason', 'created_at'
    ]
  },
  {
    name: 'join_questions',
    columns: ['id', 'question_ar', 'question_en', 'field_type', 'options_json', 'placeholder_ar', 'is_required', 'sort_order', 'is_active', 'created_at']
  },
  {
    name: 'card_designs',
    columns: [
      'id', 'name', 'card_type', 'front_bg', 'back_bg', 'accent_color', 'text_color',
      'orientation', 'show_expiry', 'footer_note_ar', 'header_title_ar', 'header_title_en',
      'header_subtitle_ar', 'card_badge_ar', 'side_slogan_ar', 'verify_badge_ar', 'vp_title_ar',
      'vp_names_ar', 'president_title_ar', 'president_name_ar', 'president_signature_url',
      'president_signature_text', 'stamp_url', 'show_stamp', 'stamp_position', 'whatsapp_number',
      'back_title_ar', 'back_slogan_ar', 'founder_title_ar', 'founder_name_ar', 'extra_rows_json', 'is_default', 'updated_at'
    ]
  },
  {
    name: 'card_logos',
    columns: ['id', 'name', 'logo_url', 'side', 'card_type', 'x_percent', 'y_percent', 'width_px', 'height_px', 'sort_order', 'is_active', 'created_at']
  },
  {
    name: 'membership_cards',
    columns: ['id', 'member_id', 'card_number', 'design_id', 'issue_date', 'expiry_date', 'status', 'qr_token', 'issued_by', 'archived_at', 'archived_by', 'archive_reason', 'created_at']
  },
  {
    name: 'partners',
    columns: ['id', 'name_ar', 'name_en', 'partner_type', 'description_ar', 'description_en', 'logo_url', 'website_url', 'show_in_marquee', 'marquee_order', 'is_visible', 'created_at']
  },
  {
    name: 'partner_logos',
    columns: ['id', 'partner_id', 'label', 'logo_url', 'variant', 'sort_order', 'is_active']
  },
  {
    name: 'brand_logos',
    columns: ['id', 'title_ar', 'title_en', 'role_key', 'logo_url', 'alt_text', 'placement', 'sort_order', 'is_active', 'created_at']
  },
  {
    name: 'news',
    columns: [
      'id', 'slug', 'title_ar', 'title_en', 'excerpt_ar', 'excerpt_en', 'content_ar', 'content_en',
      'cover_image', 'cover_alt', 'gallery_json', 'author_name', 'department_ar', 'category',
      'keywords', 'share_image_url', 'logo_url', 'committee_id', 'status', 'published_at', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'events',
    columns: [
      'id', 'title_ar', 'title_en', 'event_type', 'description_ar', 'description_en', 'cover_image',
      'cover_alt', 'gallery_json', 'share_image_url', 'logo_url', 'event_date', 'attendance_mode',
      'location', 'location_url', 'organizer', 'partners_text', 'registration_url', 'status',
      'committee_id', 'created_at'
    ]
  },
  {
    name: 'event_registrations',
    columns: ['id', 'event_id', 'full_name', 'email', 'phone', 'governorate', 'notes', 'created_at']
  },
  {
    name: 'trainings',
    columns: [
      'id', 'title_ar', 'title_en', 'track', 'trainer_name', 'description_ar', 'description_en',
      'cover_image', 'start_date', 'hours', 'delivery_mode', 'location', 'location_url',
      'seats_total', 'seats_taken', 'external_registration_url', 'registration_status', 'created_at'
    ]
  },
  {
    name: 'training_registrations',
    columns: ['id', 'training_id', 'full_name', 'email', 'phone', 'governorate', 'member_number', 'status', 'created_at']
  },
  {
    name: 'projects',
    columns: [
      'id', 'title_ar', 'title_en', 'description_ar', 'description_en', 'objectives_ar', 'objectives_en',
      'target_audience_ar', 'target_audience_en', 'cover_image', 'cover_alt', 'gallery_json',
      'share_image_url', 'logo_url', 'execution_date', 'attendance_mode', 'location', 'location_url',
      'external_url', 'partners_text', 'results_ar', 'results_en', 'status', 'created_at'
    ]
  },
  {
    name: 'albums',
    columns: ['id', 'title_ar', 'title_en', 'category', 'description_ar', 'cover_image', 'created_at']
  },
  {
    name: 'gallery',
    columns: ['id', 'album_id', 'media_type', 'title_ar', 'title_en', 'caption_ar', 'alt_text', 'url', 'thumbnail_url', 'event_date', 'entity_type', 'entity_id', 'created_at']
  },
  {
    name: 'digital_library',
    columns: ['id', 'title_ar', 'title_en', 'category', 'description_ar', 'description_en', 'file_url', 'external_url', 'cover_image', 'downloads_count', 'is_published', 'created_at']
  },
  {
    name: 'certificates',
    columns: [
      'id', 'certificate_number', 'member_id', 'recipient_name', 'recipient_email', 'course_title',
      'activity_type', 'training_id', 'event_id', 'hours_count', 'grade_ar', 'title_ar', 'subtitle_ar',
      'body_text_ar', 'primary_color', 'accent_color', 'issue_date', 'trainer_name',
      'template_style', 'status', 'qr_token', 'created_at'
    ]
  },
  {
    name: 'contact_messages',
    columns: ['id', 'name', 'email', 'phone', 'subject', 'message', 'status', 'created_at']
  },
  {
    name: 'notifications',
    columns: ['id', 'target_email', 'target_role', 'title_ar', 'message_ar', 'ref_type', 'ref_id', 'is_read', 'created_at']
  }
];

router.get('/backup-export', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const spec of BACKUP_TABLES_ORDER) {
    const colList = spec.columns.join(', ');
    const rows = db.prepare(`SELECT ${colList} FROM ${spec.name}`).all() as Record<string, unknown>[];
    if (spec.name === 'members') {
      // Never leak internal user_id mappings
      tables[spec.name] = rows.map((r) => ({ ...r, user_id: null }));
    } else {
      tables[spec.name] = rows;
    }
  }
  logAudit(req, 'export_backup', 'system', 'full');
  res.json({
    format: 'sdg-platform-backup-v1',
    exported_at: new Date().toISOString(),
    tables
  });
});

router.post('/backup-import', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
  const payload = req.body;
  if (!payload || typeof payload !== 'object' || payload.format !== 'sdg-platform-backup-v1' || !payload.tables || typeof payload.tables !== 'object') {
    res.status(400).json({ error: 'ملف النسخة الاحتياطية غير صالح أو غير متوافق' });
    return;
  }

  const incomingTables = payload.tables as Record<string, unknown>;
  const importedCounts: Record<string, number> = {};

  try {
    const importTx = db.transaction(() => {
      // Clear tables in reverse dependency order (children first).
      // Authentication tables (users, admins, audit_logs) are intentionally preserved.
      for (let i = BACKUP_TABLES_ORDER.length - 1; i >= 0; i--) {
        const spec = BACKUP_TABLES_ORDER[i];
        db.prepare(`DELETE FROM ${spec.name}`).run();
      }

      const committeeIds = new Set<number>();
      const memberIds = new Set<number>();
      const designIds = new Set<number>();
      const partnerIds = new Set<number>();
      const eventIds = new Set<number>();
      const trainingIds = new Set<number>();
      const albumIds = new Set<number>();

      for (const spec of BACKUP_TABLES_ORDER) {
        const rawRows = incomingTables[spec.name];
        const rows = Array.isArray(rawRows) ? rawRows : [];
        const placeholders = spec.columns.map(() => '?').join(', ');
        const stmt = db.prepare(`INSERT INTO ${spec.name} (${spec.columns.join(', ')}) VALUES (${placeholders})`);

        let count = 0;
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          const r = { ...(row as Record<string, unknown>) };

          if (spec.name === 'members') {
            const email = String(r.email || '').trim().toLowerCase();
            if (email) {
              const matchedUser = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email) as { id: number } | undefined;
              r.user_id = matchedUser?.id || null;
            } else {
              r.user_id = null;
            }
            if (r.committee_id !== null && r.committee_id !== undefined && !committeeIds.has(Number(r.committee_id))) {
              r.committee_id = null;
            }
          }

          if (spec.name === 'leadership' || spec.name === 'news' || spec.name === 'events') {
            if (r.committee_id !== null && r.committee_id !== undefined && !committeeIds.has(Number(r.committee_id))) {
              r.committee_id = null;
            }
          }

          if (spec.name === 'membership_applications') {
            if (r.preferred_committee_id !== null && r.preferred_committee_id !== undefined && !committeeIds.has(Number(r.preferred_committee_id))) {
              r.preferred_committee_id = null;
            }
            if (r.assigned_committee_id !== null && r.assigned_committee_id !== undefined && !committeeIds.has(Number(r.assigned_committee_id))) {
              r.assigned_committee_id = null;
            }
          }

          if (spec.name === 'committee_members') {
            if (!committeeIds.has(Number(r.committee_id))) continue;
            if (r.member_id !== null && r.member_id !== undefined && !memberIds.has(Number(r.member_id))) {
              r.member_id = null;
            }
          }

          if (spec.name === 'membership_cards') {
            if (!memberIds.has(Number(r.member_id))) continue;
            if (r.design_id !== null && r.design_id !== undefined && !designIds.has(Number(r.design_id))) {
              r.design_id = null;
            }
          }

          if (spec.name === 'partner_logos' && !partnerIds.has(Number(r.partner_id))) continue;
          if (spec.name === 'event_registrations' && !eventIds.has(Number(r.event_id))) continue;
          if (spec.name === 'training_registrations' && !trainingIds.has(Number(r.training_id))) continue;
          if (spec.name === 'gallery' && r.album_id !== null && r.album_id !== undefined && !albumIds.has(Number(r.album_id))) {
            r.album_id = null;
          }
          if (spec.name === 'certificates' && r.member_id !== null && r.member_id !== undefined && !memberIds.has(Number(r.member_id))) {
            r.member_id = null;
          }

          const values = spec.columns.map((col) => {
            const v = r[col];
            return v === undefined ? null : v;
          });
          const resInsert = stmt.run(...values);
          const insertedId = Number(r.id ?? resInsert.lastInsertRowid);
          if (spec.name === 'committees') committeeIds.add(insertedId);
          if (spec.name === 'members') memberIds.add(insertedId);
          if (spec.name === 'card_designs') designIds.add(insertedId);
          if (spec.name === 'partners') partnerIds.add(insertedId);
          if (spec.name === 'events') eventIds.add(insertedId);
          if (spec.name === 'trainings') trainingIds.add(insertedId);
          if (spec.name === 'albums') albumIds.add(insertedId);
          count++;
        }
        importedCounts[spec.name] = count;
      }

      // Guarantee one-time migration flags remain marked so subsequent restarts never re-seed over restored data
      const markFlag = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
      markFlag.run('migration_seed_official_leadership_v1', '1');
      markFlag.run('migration_ministry_website_v1', '1');
      markFlag.run('migration_card_stamp_hidden_v1', '1');
    });

    importTx();
  } catch (err: any) {
    console.error('Error importing backup:', err);
    res.status(400).json({ error: `تعذر استيراد ملف البيانات: ${err?.message || 'صيغة غير صالحة'}` });
    return;
  }

  logAudit(req, 'import_backup', 'system', 'full', { importedCounts });
  syncPublicSeoFiles();
  broadcastLiveSync('all');
  res.json({ success: true, importedCounts });
});

// ==================== RECOVERY, CLOUD VAULT SYNC & EXCEL IMPORT ====================
const recoveryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

router.get('/recovery/snapshot', requireAnyPermission(['members', 'cards', 'applications', 'settings']), (_req: AuthedRequest, res: Response) => {
  const committees = db.prepare('SELECT id, slug, name_ar, name_en, sort_order, is_active FROM committees ORDER BY id ASC').all();
  const members = db
    .prepare(
      `SELECT m.*, c.name_ar as committee_name
       FROM members m
       LEFT JOIN committees c ON c.id = m.committee_id
       ORDER BY m.id ASC`
    )
    .all()
    .map((m: any) => ({ ...m, user_id: null }));
  const cards = db
    .prepare(
      `SELECT mc.*, m.member_number
       FROM membership_cards mc
       JOIN members m ON m.id = mc.member_id
       ORDER BY mc.id ASC`
    )
    .all();
  const applications = db.prepare('SELECT * FROM membership_applications ORDER BY id ASC').all();
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 400').all();
  const siteContent = readAllSiteContentSnapshot();

  res.json({
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    committees,
    members,
    cards,
    applications,
    auditLogs,
    siteContent,
    externalSync: getSyncStatus()
  });
});

router.post('/sync/pull-external-public', requireAnyPermission(['settings', 'members']), async (req: AuthedRequest, res: Response) => {
  const mergeUpdates = Boolean(req.body?.mergeUpdates);
  const result = await pullExternalPublicContent(mergeUpdates);
  if (result.added > 0 || result.updated > 0) {
    logAudit(req, 'external_public_sync', 'system', 'generation-digital-safe.ai.studio', {
      added: result.added,
      updated: result.updated,
      details: result.details
    });
  }
  res.status(result.ok ? 200 : 502).json({
    ...result,
    status: getSyncStatus(),
    message: !result.ok
      ? result.error || 'تعذر جلب المحتوى العام من الموقع الخارجي.'
      : result.added > 0 || result.updated > 0
        ? `تم جلب ${result.added} عنصر جديد وتحديث ${result.updated} عنصر من الموقع الخارجي ✓`
        : 'المحتوى العام متطابق بالكامل مع الموقع الخارجي (generation-digital-safe.ai.studio) ✓'
  });
});

router.post('/recovery/restore-member', requireAnyPermission(['members:create', 'members:edit']), (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const fullName = String(b.full_name || '').trim();
  if (!fullName) {
    res.status(400).json({ error: 'الاسم الكامل مطلوب لاستعادة العضو' });
    return;
  }
  const rawMemberNum = String(b.member_number || '').trim();
  const memberNumber = rawMemberNum
    ? /^\d+$/.test(rawMemberNum) && rawMemberNum.length <= 6
      ? rawMemberNum.padStart(6, '0')
      : rawMemberNum
    : generateNextMemberNumber();

  const existingMember = db.prepare('SELECT id, full_name FROM members WHERE upper(member_number) = upper(?)').get(memberNumber) as any;
  if (existingMember) {
    res.status(409).json({
      error: `رقم العضوية ${memberNumber} مسجل مسبقًا باسم (${existingMember.full_name}) ولا يمكن استبداله أو تكراره لحماية البيانات.`
    });
    return;
  }

  const cardNumber = String(b.card_number || '').trim() || memberNumber;
  const existingCard = db.prepare('SELECT id FROM membership_cards WHERE upper(card_number) = upper(?)').get(cardNumber);
  if (existingCard) {
    res.status(409).json({
      error: `رقم الكارنيه ${cardNumber} مستخدم مسبقًا؛ اختر رقم كارنيه مطابقًا للعضو المستعاد أو رقمًا غير مستخدم.`
    });
    return;
  }

  const normalizedPhone = String(b.phone || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const normalizedWhatsapp = String(b.whatsapp || normalizedPhone).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const normalizedEmail = String(b.email || '').trim().toLowerCase();
  const normalizedNationalId = String(b.national_id_number || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
  const joinedAt = String(b.joined_at || '').trim() || new Date().toISOString().slice(0, 10);
  const issueDate = String(b.issue_date || '').trim() || joinedAt;
  const isNoExpiry = Boolean(b.no_expiry);
  const expiresAt = isNoExpiry
    ? ''
    : String(b.expires_at || '').trim() || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const positionTitle = String(b.position_title || 'عضو عامل').trim() || 'عضو عامل';
  const committeeId = b.committee_id ? Number(b.committee_id) : null;
  const memberStatus = ['active', 'suspended', 'expired'].includes(String(b.status)) ? String(b.status) : 'active';

  const result = db.transaction(() => {
    const mRes = db
      .prepare(
        `INSERT INTO members (
          member_number, full_name, full_name_en, age, avatar_url, governorate, area,
          phone, whatsapp, email, national_id_number, qualification, university_school, major, graduation_year,
          committee_id, position_title, status, joined_at, expires_at,
          wants_training_team, training_specialization, training_experience_years, trainer_request_status,
          wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
          admin_leadership_experience, admin_skills_summary, admin_role_motivation, admin_role_request_status, approved_admin_role
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        memberNumber,
        fullName,
        String(b.full_name_en || '').trim(),
        String(b.age || '').trim(),
        String(b.avatar_url || '').trim(),
        String(b.governorate || '').trim(),
        String(b.area || '').trim(),
        normalizedPhone,
        normalizedWhatsapp,
        normalizedEmail,
        normalizedNationalId,
        String(b.qualification || '').trim(),
        String(b.university_school || '').trim(),
        String(b.major || '').trim(),
        String(b.graduation_year || '').trim(),
        committeeId,
        positionTitle,
        memberStatus,
        joinedAt,
        expiresAt,
        b.wants_training_team ? 1 : 0,
        String(b.training_specialization || '').trim(),
        String(b.training_experience_years || '').trim(),
        b.wants_training_team ? String(b.trainer_request_status || 'pending') : 'none',
        b.wants_admin_role ? 1 : 0,
        String(b.requested_admin_role || '').trim(),
        String(b.requested_admin_department || '').trim(),
        String(b.requested_admin_governorate || '').trim(),
        String(b.admin_leadership_experience || '').trim(),
        String(b.admin_skills_summary || '').trim(),
        String(b.admin_role_motivation || '').trim(),
        b.wants_admin_role ? String(b.admin_role_request_status || 'pending') : 'none',
        String(b.approved_admin_role || '').trim()
      );

    const memberId = Number(mRes.lastInsertRowid);
    if (committeeId) {
      db.prepare(
        `INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url)
         VALUES (?, ?, ?, ?, ?)`
      ).run(committeeId, memberId, fullName, positionTitle, String(b.avatar_url || '').trim());
    }

    const defaultDesign = db.prepare('SELECT id FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get() as { id: number } | undefined;
    const qrToken = String(b.qr_token || '').trim() || crypto.randomBytes(12).toString('hex');
    db.prepare(
      `INSERT INTO membership_cards (member_id, card_number, design_id, issue_date, expiry_date, status, qr_token, issued_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      memberId,
      cardNumber,
      defaultDesign?.id || 1,
      issueDate,
      expiresAt,
      memberStatus === 'active' ? 'active' : 'suspended',
      qrToken,
      `recovery:${req.user?.email || 'admin'}`
    );

    let createdAppNumber = '';
    if (b.create_application !== false) {
      const appNum = String(b.application_number || '').trim() || `REC-${memberNumber}`;
      const appExists = db.prepare('SELECT 1 FROM membership_applications WHERE upper(application_number) = upper(?)').get(appNum);
      if (!appExists) {
        createdAppNumber = appNum;
        db.prepare(
          `INSERT INTO membership_applications (
            application_number, full_name, age, governorate, area, phone, whatsapp, email,
            national_id_number, qualification, university_school, major, graduation_year,
            preferred_committee_id, assigned_committee_id, reason, skills, experiences,
            wants_training_team, training_specialization, training_experience_years, trainer_request_status,
            wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
            admin_leadership_experience, admin_skills_summary, admin_role_motivation, admin_role_request_status, approved_admin_role,
            status, admin_notes, reviewed_by, reviewed_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'accepted', ?, ?, datetime('now'), ?)`
        ).run(
          appNum,
          fullName,
          String(b.age || '').trim(),
          String(b.governorate || '').trim(),
          String(b.area || '').trim(),
          normalizedPhone,
          normalizedWhatsapp,
          normalizedEmail,
          normalizedNationalId,
          String(b.qualification || '').trim(),
          String(b.university_school || '').trim(),
          String(b.major || '').trim(),
          String(b.graduation_year || '').trim(),
          committeeId,
          committeeId,
          String(b.reason || 'سجل مستعاد إداريًا').trim(),
          String(b.skills || '').trim(),
          String(b.experiences || '').trim(),
          b.wants_training_team ? 1 : 0,
          String(b.training_specialization || '').trim(),
          String(b.training_experience_years || '').trim(),
          b.wants_training_team ? String(b.trainer_request_status || 'pending') : 'none',
          b.wants_admin_role ? 1 : 0,
          String(b.requested_admin_role || '').trim(),
          String(b.requested_admin_department || '').trim(),
          String(b.requested_admin_governorate || '').trim(),
          String(b.admin_leadership_experience || '').trim(),
          String(b.admin_skills_summary || '').trim(),
          String(b.admin_role_motivation || '').trim(),
          b.wants_admin_role ? String(b.admin_role_request_status || 'pending') : 'none',
          String(b.approved_admin_role || '').trim(),
          String(b.restore_notes || 'تمت استعادة سجل العضو وكارنيه برقم العضوية الأصلي').trim(),
          req.user?.email || 'admin',
          `${joinedAt} 00:00:00`
        );
      }
    }

    return { memberId, createdAppNumber };
  })();

  logAudit(req, 'restore_missing_member', 'member', result.memberId, {
    member_number: memberNumber,
    card_number: cardNumber,
    application_number: result.createdAppNumber,
    full_name: fullName,
    joined_at: joinedAt,
    issue_date: issueDate
  });

  res.status(201).json({
    success: true,
    member: db.prepare('SELECT * FROM members WHERE id = ?').get(result.memberId),
    card_number: cardNumber,
    application_number: result.createdAppNumber,
    message: `تمت استعادة العضو (${fullName}) برقم عضوية ${memberNumber} وكارنيه ${cardNumber} بنجاح ✓`
  });
});

router.post('/recovery/hydrate', requireAnyPermission(['members:create', 'members:edit', 'settings']), (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const incomingMembers = Array.isArray(b.members) ? b.members : [];
  const incomingCards = Array.isArray(b.cards) ? b.cards : [];
  const incomingApps = Array.isArray(b.applications) ? b.applications : [];
  const incomingCommittees = Array.isArray(b.committees) ? b.committees : [];
  const incomingInbox = Array.isArray(b.inboxSubmissions) ? b.inboxSubmissions : [];
  const incomingSiteContent =
    b.siteContent && typeof b.siteContent === 'object' && !Array.isArray(b.siteContent)
      ? (b.siteContent as Record<string, unknown>)
      : null;
  const mergeUpdates = Boolean(b.mergeUpdates);
  const source = String(b.source || 'firestore_vault').trim();

  let restoredMembers = 0;
  let restoredCards = 0;
  let restoredApps = 0;
  let restoredContent = 0;
  let updatedRecords = 0;
  let skippedExisting = 0;

  db.transaction(() => {
    // Map committee slug/name -> local committee id
    const localCommittees = db.prepare('SELECT id, slug, name_ar FROM committees').all() as { id: number; slug: string; name_ar: string }[];
    const committeeIdMap = new Map<number, number>();
    for (const ic of incomingCommittees) {
      const match = localCommittees.find(
        (c) =>
          (ic.slug && c.slug === ic.slug) ||
          (ic.nameAr && c.name_ar === ic.nameAr) ||
          (ic.name_ar && c.name_ar === ic.name_ar)
      );
      if (match && Number(ic.committeeId || ic.id)) {
        committeeIdMap.set(Number(ic.committeeId || ic.id), match.id);
      }
    }
    const resolveCommitteeId = (rawId: unknown, rawName?: unknown): number | null => {
      const n = Number(rawId);
      if (Number.isFinite(n) && n > 0) {
        if (committeeIdMap.has(n)) return committeeIdMap.get(n)!;
        if (localCommittees.some((c) => c.id === n)) return n;
      }
      if (rawName) {
        const byName = localCommittees.find((c) => c.name_ar === String(rawName).trim());
        if (byName) return byName.id;
      }
      return null;
    };

    for (const m of incomingMembers) {
      const memberNumber = String(m.memberNumber || m.member_number || '').trim();
      const fullName = String(m.fullName || m.full_name || '').trim();
      if (!memberNumber || !fullName) continue;

      const exists = db.prepare('SELECT * FROM members WHERE upper(member_number) = upper(?)').get(memberNumber) as any;
      if (exists) {
        const incomingEmail = String(m.email || '').trim().toLowerCase();
        const incomingPhone = String(m.phone || '').trim();
        const incomingWhatsapp = String(m.whatsapp || '').trim();
        const incomingNid = String(m.nationalIdNumber || m.national_id_number || '').trim();
        const incomingGov = String(m.governorate || '').trim();
        const incomingArea = String(m.area || '').trim();
        const incomingQual = String(m.qualification || '').trim();
        const incomingUniv = String(m.universitySchool || m.university_school || '').trim();
        const incomingMajor = String(m.major || '').trim();
        const incomingGrad = String(m.graduationYear || m.graduation_year || '').trim();
        const incomingAvatar = String(m.avatarUrl || m.avatar_url || '').trim();
        const incomingCommId = resolveCommitteeId(m.committeeId ?? m.committee_id, m.committeeName ?? m.committee_name);

        if (mergeUpdates) {
          const nextStatus = String(m.status || exists.status || 'active');
          const nextPosition = String(m.positionTitle || m.position_title || exists.position_title || 'عضو عامل');
          const nextArchivedAt = String(m.archivedAt ?? m.archived_at ?? '');
          const nextArchivedBy = String(m.archivedBy ?? m.archived_by ?? '');
          const nextArchiveReason = String(m.archiveReason ?? m.archive_reason ?? '');
          const nextTrainerStatus = String(m.trainerRequestStatus || m.trainer_request_status || exists.trainer_request_status || 'none');
          const nextAdminStatus = String(m.adminRoleRequestStatus || m.admin_role_request_status || exists.admin_role_request_status || 'none');
          const nextApprovedRole = String(m.approvedAdminRole || m.approved_admin_role || exists.approved_admin_role || '');
          const nextExpires = String(m.expiresAt ?? m.expires_at ?? exists.expires_at ?? '');
          const nextPhone = String(exists.phone || incomingPhone).trim();
          const nextWhatsapp = String(exists.whatsapp || incomingWhatsapp).trim();
          const nextEmail = String(exists.email || incomingEmail).trim().toLowerCase();
          const nextNationalId = String(exists.national_id_number || incomingNid).trim();
          const nextGov = String(exists.governorate || incomingGov).trim();
          const nextArea = String(exists.area || incomingArea).trim();
          const nextAvatar = String(exists.avatar_url || incomingAvatar).trim();
          const nextCommitteeId = exists.committee_id || incomingCommId;
          const matchedUser = !exists.user_id && nextEmail
            ? (db.prepare('SELECT id FROM users WHERE lower(email) = lower(?) LIMIT 1').get(nextEmail) as { id: number } | undefined)
            : undefined;
          if (
            exists.full_name !== fullName ||
            exists.status !== nextStatus ||
            exists.position_title !== nextPosition ||
            String(exists.archived_at || '') !== nextArchivedAt ||
            String(exists.trainer_request_status || 'none') !== nextTrainerStatus ||
            String(exists.admin_role_request_status || 'none') !== nextAdminStatus ||
            String(exists.approved_admin_role || '') !== nextApprovedRole ||
            String(exists.expires_at || '') !== nextExpires ||
            String(exists.phone || '') !== nextPhone ||
            String(exists.email || '') !== nextEmail ||
            String(exists.national_id_number || '') !== nextNationalId ||
            String(exists.avatar_url || '') !== nextAvatar ||
            Boolean(matchedUser)
          ) {
            db.prepare(
              `UPDATE members
               SET full_name = ?, position_title = ?, status = ?, expires_at = ?,
                   trainer_request_status = ?, admin_role_request_status = ?, approved_admin_role = ?,
                   archived_at = ?, archived_by = ?, archive_reason = ?,
                   phone = ?, whatsapp = ?, email = ?, national_id_number = ?,
                   governorate = ?, area = ?, avatar_url = ?, committee_id = COALESCE(committee_id, ?),
                   user_id = COALESCE(user_id, ?)
               WHERE id = ?`
            ).run(
              fullName,
              nextPosition,
              nextStatus,
              nextExpires,
              nextTrainerStatus,
              nextAdminStatus,
              nextApprovedRole,
              nextArchivedAt,
              nextArchivedBy,
              nextArchiveReason,
              nextPhone,
              nextWhatsapp,
              nextEmail,
              nextNationalId,
              nextGov,
              nextArea,
              nextAvatar,
              nextCommitteeId,
              matchedUser?.id || null,
              exists.id
            );
            updatedRecords++;
          } else {
            skippedExisting++;
          }
        } else {
          // Even when mergeUpdates=false, safely backfill empty PII/profile fields (e.g. email/phone after public card sync)
          const fillEmail = !exists.email && incomingEmail ? incomingEmail : null;
          const fillPhone = !exists.phone && incomingPhone ? incomingPhone : null;
          const fillWhatsapp = !exists.whatsapp && incomingWhatsapp ? incomingWhatsapp : null;
          const fillNid = !exists.national_id_number && incomingNid ? incomingNid : null;
          const fillGov = !exists.governorate && incomingGov ? incomingGov : null;
          const fillArea = !exists.area && incomingArea ? incomingArea : null;
          const fillQual = !exists.qualification && incomingQual ? incomingQual : null;
          const fillUniv = !exists.university_school && incomingUniv ? incomingUniv : null;
          const fillMajor = !exists.major && incomingMajor ? incomingMajor : null;
          const fillGrad = !exists.graduation_year && incomingGrad ? incomingGrad : null;
          const fillAvatar = !exists.avatar_url && incomingAvatar ? incomingAvatar : null;
          const fillComm = !exists.committee_id && incomingCommId ? incomingCommId : null;
          const resolvedEmailForUser = fillEmail || String(exists.email || '').trim().toLowerCase();
          const matchedUser = !exists.user_id && resolvedEmailForUser
            ? (db.prepare('SELECT id FROM users WHERE lower(email) = lower(?) LIMIT 1').get(resolvedEmailForUser) as { id: number } | undefined)
            : undefined;

          if (fillEmail || fillPhone || fillWhatsapp || fillNid || fillGov || fillArea || fillQual || fillUniv || fillMajor || fillGrad || fillAvatar || fillComm || matchedUser) {
            db.prepare(
              `UPDATE members
               SET email = COALESCE(NULLIF(email, ''), ?),
                   phone = COALESCE(NULLIF(phone, ''), ?),
                   whatsapp = COALESCE(NULLIF(whatsapp, ''), ?),
                   national_id_number = COALESCE(NULLIF(national_id_number, ''), ?),
                   governorate = COALESCE(NULLIF(governorate, ''), ?),
                   area = COALESCE(NULLIF(area, ''), ?),
                   qualification = COALESCE(NULLIF(qualification, ''), ?),
                   university_school = COALESCE(NULLIF(university_school, ''), ?),
                   major = COALESCE(NULLIF(major, ''), ?),
                   graduation_year = COALESCE(NULLIF(graduation_year, ''), ?),
                   avatar_url = COALESCE(NULLIF(avatar_url, ''), ?),
                   committee_id = COALESCE(committee_id, ?),
                   user_id = COALESCE(user_id, ?)
               WHERE id = ?`
            ).run(
              fillEmail || '',
              fillPhone || '',
              fillWhatsapp || '',
              fillNid || '',
              fillGov || '',
              fillArea || '',
              fillQual || '',
              fillUniv || '',
              fillMajor || '',
              fillGrad || '',
              fillAvatar || '',
              fillComm,
              matchedUser?.id || null,
              exists.id
            );
            updatedRecords++;
          } else {
            skippedExisting++;
          }
        }
        continue;
      }

      const email = String(m.email || '').trim().toLowerCase();
      const matchedUser = email
        ? (db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email) as { id: number } | undefined)
        : undefined;
      const resolvedCommitteeId = resolveCommitteeId(m.committeeId ?? m.committee_id, m.committeeName ?? m.committee_name);

      db.prepare(
        `INSERT INTO members (
          user_id, member_number, full_name, full_name_en, age, avatar_url, governorate, area,
          phone, whatsapp, email, national_id_number, qualification, university_school, major, graduation_year,
          committee_id, position_title, status, joined_at, expires_at,
          wants_training_team, training_specialization, training_experience_years, trainer_request_status, trainer_review_notes,
          wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
          admin_leadership_experience, admin_skills_summary, admin_role_motivation, admin_role_request_status, approved_admin_role,
          archived_at, archived_by, archive_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        matchedUser?.id || null,
        memberNumber,
        fullName,
        String(m.fullNameEn || m.full_name_en || ''),
        String(m.age || ''),
        String(m.avatarUrl || m.avatar_url || ''),
        String(m.governorate || ''),
        String(m.area || ''),
        String(m.phone || ''),
        String(m.whatsapp || ''),
        email,
        String(m.nationalIdNumber || m.national_id_number || ''),
        String(m.qualification || ''),
        String(m.universitySchool || m.university_school || ''),
        String(m.major || ''),
        String(m.graduationYear || m.graduation_year || ''),
        resolvedCommitteeId,
        String(m.positionTitle || m.position_title || 'عضو عامل'),
        String(m.status || 'active'),
        String(m.joinedAt || m.joined_at || new Date().toISOString().slice(0, 10)),
        String(m.expiresAt || m.expires_at || ''),
        m.wantsTrainingTeam || m.wants_training_team ? 1 : 0,
        String(m.trainingSpecialization || m.training_specialization || ''),
        String(m.trainingExperienceYears || m.training_experience_years || ''),
        String(m.trainerRequestStatus || m.trainer_request_status || 'none'),
        String(m.trainerReviewNotes || m.trainer_review_notes || ''),
        m.wantsAdminRole || m.wants_admin_role ? 1 : 0,
        String(m.requestedAdminRole || m.requested_admin_role || ''),
        String(m.requestedAdminDepartment || m.requested_admin_department || ''),
        String(m.requestedAdminGovernorate || m.requested_admin_governorate || ''),
        String(m.adminLeadershipExperience || m.admin_leadership_experience || ''),
        String(m.adminSkillsSummary || m.admin_skills_summary || ''),
        String(m.adminRoleMotivation || m.admin_role_motivation || ''),
        String(m.adminRoleRequestStatus || m.admin_role_request_status || 'none'),
        String(m.approvedAdminRole || m.approved_admin_role || ''),
        String(m.archivedAt || m.archived_at || ''),
        String(m.archivedBy || m.archived_by || ''),
        String(m.archiveReason || m.archive_reason || '')
      );
      restoredMembers++;
    }

    const defaultDesign = db.prepare('SELECT id FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get() as { id: number } | undefined;
    for (const c of incomingCards) {
      const cardNumber = String(c.cardNumber || c.card_number || '').trim();
      const memberNumber = String(c.memberNumber || c.member_number || '').trim();
      if (!cardNumber || !memberNumber) continue;

      const memberRow = db.prepare('SELECT id FROM members WHERE upper(member_number) = upper(?)').get(memberNumber) as { id: number } | undefined;
      if (!memberRow) continue;

      const cardExists = db
        .prepare('SELECT * FROM membership_cards WHERE member_id = ? OR upper(card_number) = upper(?)')
        .get(memberRow.id, cardNumber) as any;
      if (cardExists) {
        if (mergeUpdates) {
          const nextCardStatus = String(c.status || cardExists.status || 'active');
          const nextExpiry = String(c.expiryDate ?? c.expiry_date ?? cardExists.expiry_date ?? '');
          const nextArchivedAt = String(c.archivedAt ?? c.archived_at ?? '');
          const nextArchivedBy = String(c.archivedBy ?? c.archived_by ?? '');
          const nextArchiveReason = String(c.archiveReason ?? c.archive_reason ?? '');
          if (
            cardExists.status !== nextCardStatus ||
            String(cardExists.expiry_date || '') !== nextExpiry ||
            String(cardExists.archived_at || '') !== nextArchivedAt
          ) {
            db.prepare(
              `UPDATE membership_cards
               SET status = ?, expiry_date = ?, archived_at = ?, archived_by = ?, archive_reason = ?
               WHERE id = ?`
            ).run(nextCardStatus, nextExpiry, nextArchivedAt, nextArchivedBy, nextArchiveReason, cardExists.id);
            updatedRecords++;
          }
        }
        continue;
      }

      db.prepare(
        `INSERT INTO membership_cards (
          member_id, card_number, design_id, issue_date, expiry_date, status, qr_token, issued_by,
          archived_at, archived_by, archive_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        memberRow.id,
        cardNumber,
        defaultDesign?.id || 1,
        String(c.issueDate || c.issue_date || new Date().toISOString().slice(0, 10)),
        String(c.expiryDate || c.expiry_date || ''),
        String(c.status || 'active'),
        String(c.qrToken || c.qr_token || crypto.randomBytes(12).toString('hex')),
        String(c.issuedBy || c.issued_by || source),
        String(c.archivedAt || c.archived_at || ''),
        String(c.archivedBy || c.archived_by || ''),
        String(c.archiveReason || c.archive_reason || '')
      );
      restoredCards++;
    }

    for (const a of incomingApps) {
      const appNumber = String(a.applicationNumber || a.application_number || '').trim();
      const fullName = String(a.fullName || a.full_name || '').trim();
      if (!appNumber || !fullName) continue;

      const exists = db.prepare('SELECT * FROM membership_applications WHERE upper(application_number) = upper(?)').get(appNumber) as any;
      if (exists) {
        if (mergeUpdates) {
          const nextStatus = String(a.status || exists.status || 'pending');
          const nextIsArchived = a.isArchived || a.is_archived ? 1 : 0;
          const nextArchivedAt = String(a.archivedAt ?? a.archived_at ?? '');
          const nextArchivedBy = String(a.archivedBy ?? a.archived_by ?? '');
          const nextArchiveReason = String(a.archiveReason ?? a.archive_reason ?? '');
          const nextNotes = String(a.adminNotes ?? a.admin_notes ?? exists.admin_notes ?? '');
          if (
            exists.status !== nextStatus ||
            Number(exists.is_archived || 0) !== nextIsArchived ||
            String(exists.archived_at || '') !== nextArchivedAt ||
            String(exists.admin_notes || '') !== nextNotes
          ) {
            db.prepare(
              `UPDATE membership_applications
               SET status = ?, admin_notes = ?, is_archived = ?, archived_at = ?, archived_by = ?, archive_reason = ?
               WHERE id = ?`
            ).run(nextStatus, nextNotes, nextIsArchived, nextArchivedAt, nextArchivedBy, nextArchiveReason, exists.id);
            updatedRecords++;
          }
        }
        continue;
      }

      const prefId = resolveCommitteeId(a.preferredCommitteeId ?? a.preferred_committee_id);
      const assignId = resolveCommitteeId(a.assignedCommitteeId ?? a.assigned_committee_id) ?? prefId;

      db.prepare(
        `INSERT INTO membership_applications (
          application_number, full_name, age, governorate, area, phone, whatsapp, email,
          national_id_number, qualification, university_school, major, graduation_year,
          preferred_committee_id, assigned_committee_id, experiences, skills, reason, availability,
          about_yourself, about_initiative, learning_goals, commitment_level,
          previous_initiatives, conflict_handling, distinctive_qualities, inquiries_notes,
          wants_training_team, training_specialization, training_experience_years, trainer_request_status, trainer_review_notes,
          wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
          admin_leadership_experience, admin_skills_summary, admin_role_motivation, admin_role_request_status, approved_admin_role,
          status, admin_notes, reviewed_by, reviewed_at, created_at,
          is_archived, archived_at, archived_by, archive_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        appNumber,
        fullName,
        String(a.age || ''),
        String(a.governorate || ''),
        String(a.area || ''),
        String(a.phone || ''),
        String(a.whatsapp || ''),
        String(a.email || ''),
        String(a.nationalIdNumber || a.national_id_number || ''),
        String(a.qualification || ''),
        String(a.universitySchool || a.university_school || ''),
        String(a.major || ''),
        String(a.graduationYear || a.graduation_year || ''),
        prefId,
        assignId,
        String(a.experiences || ''),
        String(a.skills || ''),
        String(a.reason || ''),
        String(a.availability || ''),
        String(a.aboutYourself || a.about_yourself || ''),
        String(a.aboutInitiative || a.about_initiative || ''),
        String(a.learningGoals || a.learning_goals || ''),
        String(a.commitmentLevel || a.commitment_level || ''),
        String(a.previousInitiatives || a.previous_initiatives || ''),
        String(a.conflictHandling || a.conflict_handling || ''),
        String(a.distinctiveQualities || a.distinctive_qualities || ''),
        String(a.inquiriesNotes || a.inquiries_notes || ''),
        a.wantsTrainingTeam || a.wants_training_team ? 1 : 0,
        String(a.trainingSpecialization || a.training_specialization || ''),
        String(a.trainingExperienceYears || a.training_experience_years || ''),
        String(a.trainerRequestStatus || a.trainer_request_status || 'none'),
        String(a.trainerReviewNotes || a.trainer_review_notes || ''),
        a.wantsAdminRole || a.wants_admin_role ? 1 : 0,
        String(a.requestedAdminRole || a.requested_admin_role || ''),
        String(a.requestedAdminDepartment || a.requested_admin_department || ''),
        String(a.requestedAdminGovernorate || a.requested_admin_governorate || ''),
        String(a.adminLeadershipExperience || a.admin_leadership_experience || ''),
        String(a.adminSkillsSummary || a.admin_skills_summary || ''),
        String(a.adminRoleMotivation || a.admin_role_motivation || ''),
        String(a.adminRoleRequestStatus || a.admin_role_request_status || 'none'),
        String(a.approvedAdminRole || a.approved_admin_role || ''),
        String(a.status || 'pending'),
        String(a.adminNotes || a.admin_notes || ''),
        String(a.reviewedBy || a.reviewed_by || ''),
        String(a.reviewedAt || a.reviewed_at || ''),
        String(a.createdAtStr || a.created_at || new Date().toISOString().replace('T', ' ').slice(0, 19)),
        a.isArchived || a.is_archived ? 1 : 0,
        String(a.archivedAt || a.archived_at || ''),
        String(a.archivedBy || a.archived_by || ''),
        String(a.archiveReason || a.archive_reason || '')
      );
      restoredApps++;
    }

    // 4. Ingest public_join_inbox submissions submitted on external/internal /join
    for (const sub of incomingInbox) {
      const appNumber = String(sub.applicationNumber || sub.application_number || '').trim();
      const fullName = String(sub.fullName || sub.full_name || '').trim();
      if (!appNumber || !fullName) continue;

      const prefId = resolveCommitteeId(sub.preferredCommitteeId ?? sub.preferred_committee_id, sub.committeeName ?? sub.committee_name);
      const appExists = db.prepare('SELECT id FROM membership_applications WHERE upper(application_number) = upper(?)').get(appNumber);
      if (!appExists) {
        db.prepare(
          `INSERT INTO membership_applications (
            application_number, full_name, age, governorate, area, phone, whatsapp, email,
            national_id_number, qualification, university_school, major, graduation_year,
            preferred_committee_id, assigned_committee_id, experiences, skills, reason, availability,
            about_yourself, about_initiative, learning_goals, commitment_level,
            previous_initiatives, conflict_handling, distinctive_qualities, inquiries_notes,
            wants_training_team, training_specialization, training_experience_years, trainer_request_status,
            wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
            admin_leadership_experience, admin_skills_summary, admin_role_motivation, admin_role_request_status,
            status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          appNumber,
          fullName,
          String(sub.age || ''),
          String(sub.governorate || ''),
          String(sub.area || ''),
          String(sub.phone || ''),
          String(sub.whatsapp || ''),
          String(sub.email || ''),
          String(sub.nationalIdNumber || sub.national_id_number || ''),
          String(sub.qualification || ''),
          String(sub.universitySchool || sub.university_school || ''),
          String(sub.major || ''),
          String(sub.graduationYear || sub.graduation_year || ''),
          prefId,
          sub.status === 'accepted' ? prefId : null,
          String(sub.experiences || ''),
          String(sub.skills || ''),
          String(sub.reason || ''),
          String(sub.availability || ''),
          String(sub.aboutYourself || sub.about_yourself || ''),
          String(sub.aboutInitiative || sub.about_initiative || ''),
          String(sub.learningGoals || sub.learning_goals || ''),
          String(sub.commitmentLevel || sub.commitment_level || ''),
          String(sub.previousInitiatives || sub.previous_initiatives || ''),
          String(sub.conflictHandling || sub.conflict_handling || ''),
          String(sub.distinctiveQualities || sub.distinctive_qualities || ''),
          String(sub.inquiriesNotes || sub.inquiries_notes || ''),
          sub.wantsTrainingTeam ? 1 : 0,
          String(sub.trainingSpecialization || ''),
          String(sub.trainingExperienceYears || ''),
          String(sub.trainerRequestStatus || 'none'),
          sub.wantsAdminRole ? 1 : 0,
          String(sub.requestedAdminRole || ''),
          String(sub.requestedAdminDepartment || ''),
          String(sub.requestedAdminGovernorate || ''),
          String(sub.adminLeadershipExperience || ''),
          String(sub.adminSkillsSummary || ''),
          String(sub.adminRoleMotivation || ''),
          String(sub.adminRoleRequestStatus || 'none'),
          String(sub.status || 'new'),
          String(sub.createdAtStr || new Date().toISOString().replace('T', ' ').slice(0, 19))
        );
        restoredApps++;
        db.prepare(
          `INSERT INTO notifications (target_role, title_ar, message_ar, ref_type, ref_id)
           VALUES ('membership_manager', 'طلب مزامنة من الموقع الخارجي', ?, 'application', ?)`
        ).run(`تمت مزامنة طلب ${fullName} (${appNumber}) من السحابة تلقائيًا`, appNumber);
      }

      const memberNumber = String(sub.memberNumber || sub.member_number || '').trim();
      const cardNumber = String(sub.cardNumber || sub.card_number || '').trim();
      if (memberNumber) {
        let memberRow = db.prepare('SELECT * FROM members WHERE upper(member_number) = upper(?)').get(memberNumber) as any;
        if (memberRow) {
          const subEmail = String(sub.email || '').trim().toLowerCase();
          const subPhone = String(sub.phone || '').trim();
          const subWhatsapp = String(sub.whatsapp || '').trim();
          const subNid = String(sub.nationalIdNumber || sub.national_id_number || '').trim();
          const subGov = String(sub.governorate || '').trim();
          const subArea = String(sub.area || '').trim();
          if (
            (!memberRow.email && subEmail) ||
            (!memberRow.phone && subPhone) ||
            (!memberRow.whatsapp && subWhatsapp) ||
            (!memberRow.national_id_number && subNid) ||
            (!memberRow.governorate && subGov) ||
            (!memberRow.area && subArea)
          ) {
            db.prepare(
              `UPDATE members
               SET email = COALESCE(NULLIF(email, ''), ?),
                   phone = COALESCE(NULLIF(phone, ''), ?),
                   whatsapp = COALESCE(NULLIF(whatsapp, ''), ?),
                   national_id_number = COALESCE(NULLIF(national_id_number, ''), ?),
                   governorate = COALESCE(NULLIF(governorate, ''), ?),
                   area = COALESCE(NULLIF(area, ''), ?)
               WHERE id = ?`
            ).run(subEmail, subPhone, subWhatsapp, subNid, subGov, subArea, memberRow.id);
            updatedRecords++;
          }
        } else {
          const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const mRes = db.prepare(
            `INSERT INTO members (
              member_number, full_name, age, governorate, area, phone, whatsapp, email,
              qualification, university_school, major, graduation_year, national_id_number,
              wants_training_team, training_specialization, training_experience_years, trainer_request_status,
              wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
              admin_leadership_experience, admin_skills_summary, admin_role_motivation, admin_role_request_status,
              committee_id, position_title, status, joined_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'عضو عامل', 'active', ?, ?)`
          ).run(
            memberNumber,
            fullName,
            String(sub.age || ''),
            String(sub.governorate || ''),
            String(sub.area || ''),
            String(sub.phone || ''),
            String(sub.whatsapp || ''),
            String(sub.email || '').trim().toLowerCase(),
            String(sub.qualification || ''),
            String(sub.universitySchool || ''),
            String(sub.major || ''),
            String(sub.graduationYear || ''),
            String(sub.nationalIdNumber || ''),
            sub.wantsTrainingTeam ? 1 : 0,
            String(sub.trainingSpecialization || ''),
            String(sub.trainingExperienceYears || ''),
            String(sub.trainerRequestStatus || 'none'),
            sub.wantsAdminRole ? 1 : 0,
            String(sub.requestedAdminRole || ''),
            String(sub.requestedAdminDepartment || ''),
            String(sub.requestedAdminGovernorate || ''),
            String(sub.adminLeadershipExperience || ''),
            String(sub.adminSkillsSummary || ''),
            String(sub.adminRoleMotivation || ''),
            String(sub.adminRoleRequestStatus || 'none'),
            prefId,
            String(sub.createdAtStr || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
            expiresAt
          );
          memberRow = { id: Number(mRes.lastInsertRowid) };
          if (prefId) {
            db.prepare('INSERT INTO committee_members (committee_id, member_id, person_name, role_title) VALUES (?, ?, ?, ?)')
              .run(prefId, memberRow.id, fullName, 'عضو لجنة');
          }
          restoredMembers++;
        }

        if (cardNumber && memberRow) {
          const cardExists = db
            .prepare('SELECT id FROM membership_cards WHERE member_id = ? OR upper(card_number) = upper(?)')
            .get(memberRow.id, cardNumber);
          if (!cardExists) {
            db.prepare(
              `INSERT INTO membership_cards (member_id, card_number, design_id, issue_date, expiry_date, status, qr_token, issued_by)
               VALUES (?, ?, ?, ?, ?, 'active', ?, 'cloud_join_sync')`
            ).run(
              memberRow.id,
              cardNumber,
              defaultDesign?.id || 1,
              String(sub.createdAtStr || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
              new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
              String(sub.qrToken || crypto.randomBytes(12).toString('hex'))
            );
            restoredCards++;
          }
        }
      }
    }

    if (incomingSiteContent) {
      const cmsSummary = mergeSiteContentSections(incomingSiteContent, mergeUpdates);
      restoredContent += cmsSummary.added;
      updatedRecords += cmsSummary.updated;
      skippedExisting += cmsSummary.skipped;
    }
  })();

  const totalChanged = restoredMembers + restoredCards + restoredApps + restoredContent + updatedRecords;
  if (totalChanged > 0) {
    logAudit(req, 'cloud_vault_hydrate', 'system', source, {
      restoredMembers,
      restoredCards,
      restoredApps,
      restoredContent,
      updatedRecords,
      skippedExisting
    });
    broadcastLiveSync('all');
  }

  res.json({
    success: true,
    restoredMembers,
    restoredCards,
    restoredApps,
    restoredContent,
    updatedRecords,
    skippedExisting,
    message:
      totalChanged > 0
        ? `تمت مزامنة ${restoredMembers} عضو و ${restoredCards} كارنيه و ${restoredApps} طلب و ${restoredContent} عنصر محتوى (${updatedRecords} تحديث) بنجاح ✓`
        : 'جميع السجلات والمحتوى متطابقان بالكامل مع السحابة.'
  });
});

router.post('/recovery/import-xlsx', requireAnyPermission(['members:create', 'members:edit']), (req: AuthedRequest, res: Response) => {
  recoveryUpload.single('file')(req, res, async (err) => {
    if (err || !req.file) {
      res.status(400).json({ error: err?.message || 'يرجى اختيار ملف Excel (.xlsx) أو CSV صالح' });
      return;
    }

    try {
      const ext = path.extname(req.file.originalname).toLowerCase();
      const rawRows: Record<string, string>[] = [];

      if (ext === '.csv') {
        const text = req.file.buffer.toString('utf8').replace(/^\uFEFF/, '');
        const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
        if (lines.length < 2) {
          res.status(400).json({ error: 'ملف CSV فارغ أو لا يحتوي على صفوف بيانات' });
          return;
        }
        const splitCsv = (line: string) => {
          const out: string[] = [];
          let cur = '';
          let inQ = false;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
              inQ = !inQ;
            } else if (ch === ',' && !inQ) {
              out.push(cur.trim());
              cur = '';
            } else {
              cur += ch;
            }
          }
          out.push(cur.trim());
          return out;
        };
        const headers = splitCsv(lines[0]);
        for (let i = 1; i < lines.length; i++) {
          const vals = splitCsv(lines[i]);
          const obj: Record<string, string> = {};
          headers.forEach((h, idx) => {
            if (h) obj[h] = vals[idx] || '';
          });
          rawRows.push(obj);
        }
      } else {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(req.file.buffer as any);
        const sheet = workbook.getWorksheet('جميع الأعضاء') || workbook.worksheets[0];
        if (!sheet) {
          res.status(400).json({ error: 'لم يتم العثور على ورقة بيانات في ملف Excel' });
          return;
        }
        // Detect header row (row 1 or row 3 in our formatted export)
        let headerRowNum = 1;
        for (let r = 1; r <= Math.min(5, sheet.rowCount); r++) {
          const vals = (sheet.getRow(r).values as unknown[]).map((v) => String(v || '').trim());
          if (vals.some((v) => v.includes('الاسم') || v.includes('رقم العضوية') || v.toLowerCase().includes('full_name'))) {
            headerRowNum = r;
            break;
          }
        }
        const headerRow = sheet.getRow(headerRowNum);
        const headers: string[] = [];
        headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          headers[colNumber] = String(cell.value ?? '').trim();
        });

        for (let r = headerRowNum + 1; r <= sheet.rowCount; r++) {
          const row = sheet.getRow(r);
          const obj: Record<string, string> = {};
          let nonEmpty = false;
          row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
            const key = headers[colNumber];
            const val = cell.value && typeof cell.value === 'object' && 'text' in cell.value
              ? String((cell.value as any).text || '')
              : String(cell.value ?? '');
            if (key && val.trim()) {
              obj[key] = val.trim().replace(/^'/, '');
              nonEmpty = true;
            }
          });
          if (nonEmpty) rawRows.push(obj);
        }
      }

      const pick = (row: Record<string, string>, keys: string[]) => {
        for (const k of keys) {
          if (row[k] !== undefined && String(row[k]).trim() !== '') return String(row[k]).trim();
        }
        return '';
      };

      const committees = db.prepare('SELECT id, name_ar FROM committees').all() as { id: number; name_ar: string }[];
      const defaultDesign = db.prepare('SELECT id FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get() as { id: number } | undefined;

      let restoredCount = 0;
      let skippedCount = 0;
      const errors: string[] = [];

      db.transaction(() => {
        for (let i = 0; i < rawRows.length; i++) {
          const row = rawRows[i];
          const fullName = pick(row, ['الاسم بالكامل', 'الاسم الرباعي', 'الاسم', 'full_name', 'fullName']);
          if (!fullName) continue;

          const rawMemberNum = pick(row, ['رقم العضوية', 'member_number', 'memberNumber']);
          const memberNumber = rawMemberNum
            ? /^\d+$/.test(rawMemberNum) && rawMemberNum.length <= 6
              ? rawMemberNum.padStart(6, '0')
              : rawMemberNum
            : generateNextMemberNumber();
          const email = pick(row, ['البريد الإلكتروني', 'email']).toLowerCase();

          const dup = db
            .prepare("SELECT id FROM members WHERE upper(member_number) = upper(?) OR (lower(email) = lower(?) AND ? != '')")
            .get(memberNumber, email, email);
          if (dup) {
            skippedCount++;
            continue;
          }

          const committeeName = pick(row, ['اللجنة أو الأمانة', 'اللجنة المختارة', 'اللجنة', 'committee_name']);
          const matchedCommittee = committees.find((c) => c.name_ar === committeeName);
          const phone = pick(row, ['رقم الهاتف', 'الهاتف', 'phone']).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
          const governorate = pick(row, ['المحافظة', 'governorate']).replace('غير محدد', '');
          const positionTitle = pick(row, ['المنصب', 'المسمى', 'position_title']) || 'عضو عامل';
          const joinedAt = pick(row, ['تاريخ التسجيل', 'joined_at']) || new Date().toISOString().slice(0, 10);
          const issueDate = pick(row, ['تاريخ إصدار الكارنيه', 'issue_date']).replace('لم يُصدر بعد', '') || joinedAt;
          const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

          const mRes = db
            .prepare(
              `INSERT INTO members (
                member_number, full_name, email, phone, governorate, committee_id, position_title, status, joined_at, expires_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
            )
            .run(memberNumber, fullName, email, phone, governorate, matchedCommittee?.id || null, positionTitle, joinedAt, expiresAt);

          const cardNum = memberNumber;
          const cardDup = db.prepare('SELECT 1 FROM membership_cards WHERE upper(card_number) = upper(?)').get(cardNum);
          const resolvedCardNum = cardDup ? generateSafeCode('CARD') : cardNum;
          db.prepare(
            `INSERT INTO membership_cards (member_id, card_number, design_id, issue_date, expiry_date, status, qr_token, issued_by)
             VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`
          ).run(
            mRes.lastInsertRowid,
            resolvedCardNum,
            defaultDesign?.id || 1,
            issueDate,
            expiresAt,
            crypto.randomBytes(12).toString('hex'),
            `xlsx_import:${req.user?.email || 'admin'}`
          );
          restoredCount++;
        }
      })();

      logAudit(req, 'import_members_xlsx_recovery', 'member', 'xlsx', {
        filename: req.file.originalname,
        restoredCount,
        skippedCount
      });
      broadcastLiveSync('members');

      res.json({
        success: true,
        restoredCount,
        skippedCount,
        errors,
        message: `تم استيراد واستعادة ${restoredCount} عضو بنجاح${skippedCount > 0 ? ` (وتخطي ${skippedCount} سجل موجود مسبقًا دون استبداله)` : ''} ✓`
      });
    } catch (parseErr: any) {
      console.error('Excel/CSV import error:', parseErr);
      res.status(400).json({ error: `تعذر قراءة الملف: ${parseErr?.message || 'صيغة غير مدعومة'}` });
    }
  });
});

export default router;
