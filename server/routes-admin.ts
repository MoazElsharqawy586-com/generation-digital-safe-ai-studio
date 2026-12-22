import { Router, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';
import { GoogleGenAI, Type } from '@google/genai';
import { db, generateSafeCode, generateNextMemberNumber, issueOrUpdateSingleCardForMember, saveMediaBlob } from './db.ts';
import {
  type AuthedRequest,
  PERMISSION_GROUPS,
  ROLE_PERMISSIONS,
  logAudit,
  requireAnyPermission,
  requireAuth,
  requirePermission,
  requireSuperAdmin
} from './auth.ts';
import { syncPublicSeoFiles } from './seo.ts';
import { broadcastLiveSync } from './liveSync.ts';
import { maskEgyptianNationalId, redactNationalIdFromObject } from './nationalId.ts';
import {
  mimeToExt,
  purgePrivateDocument,
  readPrivateDocumentBuffer,
  signPrivateDocToken
} from './privateDocs.ts';
import { createAdminNotification, publishSiteUpdate, removeSiteUpdateBySource, type SiteUpdateType } from './updates.ts';
import { dispatchUpdateToWhatsappSubscribers, getWhatsappCloudStatus } from './whatsapp.ts';
import {
  addAdminSubscriber,
  createNewsletterList,
  deleteAdminSubscriber,
  deleteManualCampaign,
  deleteNewsletterList,
  dispatchManualCampaign,
  dispatchNewsletterEmail,
  getAdminNewsletterLists,
  getAdminNewsletterOverview,
  getNewsletterSettings,
  previewManualCampaignHtml,
  retryFailedNewsletterDeliveries,
  saveManualCampaignDraft,
  sendManualCampaignTest,
  sendTestNewsPreviewEmail,
  syncAllSubscribersToBrevo,
  syncCampaignDeliveryStats,
  updateAdminSubscriber,
  updateNewsletterList,
  updateNewsletterSettings
} from './newsletter.ts';
import { getBrevoStatusSnapshot, syncBrevoListsWithDb } from './brevo.ts';
import { getResendStatusSnapshot } from './resend.ts';
import { getGmailSmtpStatusSnapshot, verifyGmailSmtpConnection } from './email.ts';
import {
  OFFICIAL_SENDER_EMAIL,
  OFFICIAL_SENDER_NAME,
  buildNewsletterConfirmationEmail,
  isValidEmailAddress,
  normalizeSubscriberEmail,
  resolveSafePublicOrigin
} from './newsletterLogic.ts';
import { resolveStaticBaseUrl } from './seo.ts';
import {
  getSyncStatus,
  mergeSiteContentSections,
  pullExternalPublicContent,
  readAllSiteContentSnapshot
} from './externalSync.ts';

const router = Router();
router.use(requireAuth);

const ALLOWED_UPLOAD_EXT_BY_MIME: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'image/gif': ['.gif'],
  'image/svg+xml': ['.svg'],
  'application/pdf': ['.pdf'],
  'video/mp4': ['.mp4'],
  'video/webm': ['.webm']
};

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const folder = String((req.query.folder as string) || 'images').replace(/[^a-z0-9_-]/gi, '');
    const allowed = ['images', 'logos', 'avatars', 'documents', 'media', 'certificates'];
    const safeFolder = allowed.includes(folder) ? folder : 'images';
    const dest = path.resolve(process.cwd(), 'uploads', safeFolder);
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest, { recursive: true });
    }
    cb(null, dest);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
    const name = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    cb(null, name);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedExts = ALLOWED_UPLOAD_EXT_BY_MIME[file.mimetype];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!allowedExts) {
      cb(new Error('نوع الملف غير مدعوم. الصيغ المسموحة: JPG، JPEG، PNG، WEBP، PDF'));
      return;
    }
    if (ext && !allowedExts.includes(ext)) {
      cb(new Error('امتداد الملف لا يطابق نوعه الفعلي. يرجى التأكد من صيغة الملف'));
      return;
    }
    cb(null, true);
  }
});

// Upload any image/document/video from Admin (saved to disk + persistent DB media store)
router.post('/upload', (req: AuthedRequest, res: Response) => {
  if (!req.user?.adminRole) {
    res.status(403).json({ error: 'ممنوع' });
    return;
  }
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (15 ميجابايت)' });
        return;
      }
      res.status(400).json({ error: err.message || 'فشل رفع الملف' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'لم يتم إرفاق أي ملف' });
      return;
    }
    const folder = path.basename(path.dirname(req.file.path));
    const url = `/uploads/${folder}/${req.file.filename}`;
    try {
      const buf = fs.readFileSync(req.file.path);
      saveMediaBlob({
        publicUrl: url,
        folder,
        filename: req.file.filename,
        mimeType: req.file.mimetype || 'application/octet-stream',
        buffer: buf
      });
    } catch (blobErr) {
      console.error('Persistent media save error:', blobErr);
      res.status(500).json({ error: 'تم الرفع على القرص لكن تعذر حفظ النسخة الدائمة للملف' });
      return;
    }
    logAudit(req, 'upload_file', 'media', req.file.filename, { url, folder, size: req.file.size, mimetype: req.file.mimetype });
    res.json({
      url,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype
    });
  });
});

// Dashboard overview
router.get('/dashboard', requirePermission('dashboard'), (_req: AuthedRequest, res: Response) => {
  let totalTrainees = 0;
  let totalLmsCourses = 0;
  try {
    totalTrainees = (db.prepare('SELECT COUNT(*) as c FROM lms_trainees').get() as { c: number }).c;
    totalLmsCourses = (db.prepare('SELECT COUNT(*) as c FROM trainings WHERE COALESCE(is_archived, 0) = 0').get() as { c: number }).c;
  } catch {
    totalTrainees = 0;
  }

  const counts = {
    totalMembers: (db.prepare("SELECT COUNT(*) as c FROM members WHERE status != 'archived'").get() as { c: number }).c,
    activeMembers: (db.prepare("SELECT COUNT(*) as c FROM members WHERE status = 'active'").get() as { c: number }).c,
    newApplications: (db.prepare("SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0 AND status IN ('new', 'pending')").get() as { c: number }).c,
    underReviewApplications: (db.prepare("SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0 AND status = 'under_review'").get() as { c: number }).c,
    needsInfoApplications: (db.prepare("SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0 AND status = 'needs_info'").get() as { c: number }).c,
    acceptedApplications: (db.prepare("SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0 AND status = 'accepted'").get() as { c: number }).c,
    rejectedApplications: (db.prepare("SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0 AND status = 'rejected'").get() as { c: number }).c,
    pendingApplications: (db.prepare("SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0 AND status IN ('new', 'pending', 'under_review', 'needs_info')").get() as { c: number }).c,
    totalApplications: (db.prepare('SELECT COUNT(*) as c FROM membership_applications WHERE COALESCE(is_archived, 0) = 0').get() as { c: number }).c,
    certifiedTrainers: (db.prepare("SELECT COUNT(*) as c FROM members WHERE status = 'active' AND (is_certified_trainer = 1 OR trainer_request_status = 'approved')").get() as { c: number }).c,
    totalTrainees,
    totalEvents: (db.prepare('SELECT COUNT(*) as c FROM events').get() as { c: number }).c,
    totalTrainings: totalLmsCourses || (db.prepare('SELECT COUNT(*) as c FROM trainings').get() as { c: number }).c,
    totalNews: (db.prepare('SELECT COUNT(*) as c FROM news').get() as { c: number }).c,
    totalCommittees: (db.prepare('SELECT COUNT(*) as c FROM committees WHERE is_active = 1').get() as { c: number }).c,
    totalPartners: (db.prepare('SELECT COUNT(*) as c FROM partners').get() as { c: number }).c,
    totalCertificates: (db.prepare("SELECT COUNT(*) as c FROM certificates WHERE status = 'valid'").get() as { c: number }).c,
    totalCards: (db.prepare("SELECT COUNT(*) as c FROM membership_cards WHERE status != 'archived'").get() as { c: number }).c,
    totalProjects: (db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number }).c,
    unreadContacts: (db.prepare("SELECT COUNT(*) as c FROM contact_messages WHERE status = 'new'").get() as { c: number }).c
  };

  const canFullId = Boolean(
    _req.user?.adminRole === 'super_admin' ||
      _req.user?.permissions?.includes('*') ||
      _req.user?.permissions?.includes('applications:view_national_id')
  );
  const recentApplications = (
    db
      .prepare(
        `SELECT a.*, c.name_ar as preferred_committee_name
         FROM membership_applications a
         LEFT JOIN committees c ON c.id = a.preferred_committee_id
         WHERE COALESCE(a.is_archived, 0) = 0
         ORDER BY a.created_at DESC LIMIT 6`
      )
      .all() as any[]
  ).map((row) => {
    const masked = row.national_id_masked || maskEgyptianNationalId(row.national_id_number || '');
    return {
      ...row,
      national_id_masked: masked,
      national_id_display: canFullId ? row.national_id_number || masked : masked,
      national_id_number: canFullId ? row.national_id_number || '' : '',
      personal_photo_doc_id: '',
      id_front_doc_id: '',
      id_back_doc_id: ''
    };
  });

  const recentLogs = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 12')
    .all();

  const committeeDistribution = db
    .prepare(
      `SELECT c.id, c.slug, c.name_ar,
              COUNT(CASE WHEN m.status = 'active' THEN 1 END) as members_count,
              (SELECT COUNT(*) FROM membership_applications a WHERE COALESCE(a.is_archived, 0) = 0 AND COALESCE(a.assigned_committee_id, a.preferred_committee_id) = c.id) as applications_count
       FROM committees c
       LEFT JOIN members m ON m.committee_id = c.id
       WHERE c.is_active = 1
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all();

  res.json({ counts, recentApplications, recentLogs, committeeDistribution });
});

// ==================== APPLICATIONS ====================
function canViewFullNationalId(req: AuthedRequest): boolean {
  if (!req.user?.adminRole) return false;
  if (req.user.adminRole === 'super_admin') return true;
  const perms = req.user.permissions || [];
  return perms.includes('*') || perms.includes('applications:view_national_id');
}

function canReviewIdentity(req: AuthedRequest): boolean {
  if (!req.user?.adminRole) return false;
  if (req.user.adminRole === 'super_admin') return true;
  const perms = req.user.permissions || [];
  return perms.includes('*') || perms.includes('applications:review_identity');
}

const VALID_DOCS_REVIEW_STATUSES = new Set([
  'unreviewed',
  'under_review',
  'verified',
  'unclear',
  'incomplete',
  'needs_reupload'
]);

function sanitizeApplicationRowForAdmin(row: any, canFullId: boolean, canReviewId: boolean, reviewerUserId: number) {
  const masked = row.national_id_masked || maskEgyptianNationalId(row.national_id_number || '');
  const hasPersonalPhoto = Boolean(row.personal_photo_doc_id);
  const hasIdFront = Boolean(row.id_front_doc_id);
  const hasIdBack = Boolean(row.id_back_doc_id);

  return {
    ...row,
    national_id_masked: masked,
    national_id_display: canFullId ? row.national_id_number || masked : masked,
    national_id_number: canFullId ? row.national_id_number || '' : '',
    can_view_full_id: canFullId,
    can_review_identity: canReviewId,
    has_personal_photo: hasPersonalPhoto,
    has_id_front: hasIdFront,
    has_id_back: hasIdBack,
    docs_review_status: row.docs_review_status || 'unreviewed',
    docs_review_notes: row.docs_review_notes || '',
    docs_reviewed_by: row.docs_reviewed_by || '',
    docs_reviewed_at: row.docs_reviewed_at || '',
    photo_public_consent: Number(row.photo_public_consent || 0) === 1,
    personal_photo_doc_id: '',
    id_front_doc_id: '',
    id_back_doc_id: '',
    personal_photo_view_url:
      canReviewId && hasPersonalPhoto ? `/api/private-docs/${encodeURIComponent(signPrivateDocToken(row.personal_photo_doc_id, reviewerUserId, 300))}` : '',
    id_front_view_url:
      canReviewId && hasIdFront ? `/api/private-docs/${encodeURIComponent(signPrivateDocToken(row.id_front_doc_id, reviewerUserId, 300))}` : '',
    id_back_view_url:
      canReviewId && hasIdBack ? `/api/private-docs/${encodeURIComponent(signPrivateDocToken(row.id_back_doc_id, reviewerUserId, 300))}` : ''
  };
}

router.get('/applications', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const status = req.query.status ? String(req.query.status) : '';
  const committeeId = req.query.committee_id ? Number(req.query.committee_id) : 0;
  const governorate = req.query.governorate ? String(req.query.governorate).trim() : '';
  const search = req.query.search ? `%${String(req.query.search).trim()}%` : '';
  let sql = `
    SELECT a.*, c1.name_ar as preferred_committee_name, c2.name_ar as assigned_committee_name
    FROM membership_applications a
    LEFT JOIN committees c1 ON c1.id = a.preferred_committee_id
    LEFT JOIN committees c2 ON c2.id = a.assigned_committee_id
    WHERE COALESCE(a.is_archived, 0) = 0
  `;
  const params: unknown[] = [];
  if (status) {
    if (status === 'new' || status === 'pending' || status === 'under_review') {
      sql += " AND a.status IN ('new', 'pending', 'under_review')";
    } else {
      sql += ' AND a.status = ?';
      params.push(status);
    }
  }
  if (committeeId) {
    sql += ' AND COALESCE(a.assigned_committee_id, a.preferred_committee_id) = ?';
    params.push(committeeId);
  }
  if (governorate) {
    sql += ' AND a.governorate = ?';
    params.push(governorate);
  }
  if (search) {
    sql += ' AND (a.full_name LIKE ? OR a.application_number LIKE ? OR a.email LIKE ? OR a.phone LIKE ? OR a.whatsapp LIKE ? OR a.governorate LIKE ?)';
    params.push(search, search, search, search, search, search);
  }
  sql += ' ORDER BY a.created_at DESC, a.id DESC';
  const canFullId = canViewFullNationalId(req);
  const canReviewId = canReviewIdentity(req);
  const rows = db.prepare(sql).all(...params) as any[];
  res.json(rows.map((r) => sanitizeApplicationRowForAdmin(r, canFullId, canReviewId, req.user!.userId)));
});

// Independent identity document review update (requires applications:review_identity)
router.patch('/applications/:id/identity-review', (req: AuthedRequest, res: Response) => {
  if (!canReviewIdentity(req)) {
    res.status(403).json({ error: 'ليس لديك صلاحية مراجعة مستندات الهوية الحساسة (applications:review_identity).' });
    return;
  }
  const id = Number(req.params.id);
  const appRow = db.prepare('SELECT * FROM membership_applications WHERE id = ?').get(id) as any;
  if (!appRow) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }

  const nextDocsStatus = String(req.body?.docs_review_status || '').trim();
  if (!VALID_DOCS_REVIEW_STATUSES.has(nextDocsStatus)) {
    res.status(400).json({ error: 'حالة مراجعة المستندات غير صالحة.' });
    return;
  }
  const notes = String(req.body?.docs_review_notes ?? '').trim().slice(0, 1000);
  const actor = req.user?.email || 'admin';

  db.prepare(
    `UPDATE membership_applications
     SET docs_review_status = ?, docs_review_notes = ?, docs_reviewed_by = ?, docs_reviewed_at = datetime('now'), updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextDocsStatus, notes, actor, id);

  if (['unclear', 'incomplete', 'needs_reupload'].includes(nextDocsStatus)) {
    const statusLabelMap: Record<string, string> = {
      unclear: 'صورة غير واضحة',
      incomplete: 'المستندات غير مكتملة',
      needs_reupload: 'تحتاج إلى إعادة رفع'
    };
    db.prepare(
      `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
       VALUES (?, ?, ?, 'application', ?)`
    ).run(
      appRow.email,
      `مطلوب مراجعة مستندات طلب العضوية (${statusLabelMap[nextDocsStatus] || nextDocsStatus})`,
      notes || `حالة مستندات طلبك (${appRow.application_number}): ${statusLabelMap[nextDocsStatus] || nextDocsStatus}.`,
      appRow.application_number
    );
  }

  logAudit(req, 'identity_docs_status_updated', 'membership_application', id, {
    application_number: appRow.application_number,
    previous_docs_status: appRow.docs_review_status || 'unreviewed',
    next_docs_status: nextDocsStatus,
    notes_present: Boolean(notes),
    national_id_masked: appRow.national_id_masked || maskEgyptianNationalId(appRow.national_id_number || '')
  });
  broadcastLiveSync('applications');

  res.json({
    success: true,
    docs_review_status: nextDocsStatus,
    docs_review_notes: notes,
    docs_reviewed_by: actor
  });
});

// Audited retention purge of sensitive National ID card images (keeps personal photo & member record intact)
router.delete('/applications/:id/identity-docs', (req: AuthedRequest, res: Response) => {
  if (!canReviewIdentity(req)) {
    res.status(403).json({ error: 'ليس لديك صلاحية حذف مستندات الهوية الحساسة (applications:review_identity).' });
    return;
  }
  const id = Number(req.params.id);
  const appRow = db.prepare('SELECT * FROM membership_applications WHERE id = ?').get(id) as any;
  if (!appRow) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }

  const actor = req.user?.email || 'admin';
  const purged: string[] = [];
  if (appRow.id_front_doc_id && purgePrivateDocument(appRow.id_front_doc_id, actor)) {
    purged.push('id_front');
  }
  if (appRow.id_back_doc_id && purgePrivateDocument(appRow.id_back_doc_id, actor)) {
    purged.push('id_back');
  }

  db.prepare(
    `UPDATE membership_applications
     SET id_front_doc_id = '', id_back_doc_id = '', updated_at = datetime('now')
     WHERE id = ?`
  ).run(id);

  logAudit(req, 'identity_docs_purged', 'membership_application', id, {
    application_number: appRow.application_number,
    purged_types: purged,
    national_id_masked: appRow.national_id_masked || maskEgyptianNationalId(appRow.national_id_number || '')
  });
  broadcastLiveSync('applications');

  res.json({
    success: true,
    purged,
    message: 'تم حذف صور بطاقة الرقم القومي المشفرة نهائيًا وفق سياسة الاحتفاظ بالبيانات.'
  });
});

router.get('/applications/:id/logs', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = String(Number(req.params.id));
  const appRow = db
    .prepare('SELECT id, application_number FROM membership_applications WHERE id = ?')
    .get(Number(req.params.id)) as { id: number; application_number: string } | undefined;
  if (!appRow) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }
  const rows = db
    .prepare(
      `SELECT id, admin_email, action, entity_type, entity_id, details_json, created_at
       FROM audit_logs
       WHERE entity_type = 'membership_application' AND entity_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 50`
    )
    .all(id) as any[];

  const safeLogs = rows.map((row) => {
    let details: Record<string, unknown> = {};
    try {
      details = redactNationalIdFromObject(JSON.parse(row.details_json || '{}'));
    } catch {
      details = {};
    }
    return {
      id: row.id,
      actor: row.admin_email,
      action: row.action,
      details,
      created_at: row.created_at
    };
  });
  res.json(safeLogs);
});

router.get('/applications/export-xlsx', requirePermission('applications'), async (req: AuthedRequest, res: Response) => {
  try {
    const status = req.query.status ? String(req.query.status) : '';
    const committeeId = req.query.committee_id ? Number(req.query.committee_id) : 0;
    const governorate = req.query.governorate ? String(req.query.governorate).trim() : '';
    let sql = `
      SELECT a.*, c1.name_ar as preferred_committee_name, c2.name_ar as assigned_committee_name
      FROM membership_applications a
      LEFT JOIN committees c1 ON c1.id = a.preferred_committee_id
      LEFT JOIN committees c2 ON c2.id = a.assigned_committee_id
      WHERE COALESCE(a.is_archived, 0) = 0
    `;
    const params: unknown[] = [];
    if (status) {
      if (status === 'new' || status === 'pending' || status === 'under_review') {
        sql += " AND a.status IN ('new', 'pending', 'under_review')";
      } else {
        sql += ' AND a.status = ?';
        params.push(status);
      }
    }
    if (committeeId) {
      sql += ' AND COALESCE(a.assigned_committee_id, a.preferred_committee_id) = ?';
      params.push(committeeId);
    }
    if (governorate) {
      sql += ' AND a.governorate = ?';
      params.push(governorate);
    }
    sql += ' ORDER BY a.created_at DESC, a.id DESC';
    const canFullId = canViewFullNationalId(req);
    const rows = db.prepare(sql).all(...params) as any[];

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Safe Digital Generation Platform';
    const ws = wb.addWorksheet('طلبات الانضمام', { views: [{ rightToLeft: true }] });
    ws.columns = [
      { header: 'رقم الطلب', key: 'application_number', width: 18 },
      { header: 'الحالة', key: 'status_label', width: 16 },
      { header: 'الاسم الكامل', key: 'full_name', width: 28 },
      { header: 'الرقم القومي', key: 'national_id_export', width: 18 },
      { header: 'محافظة الميلاد', key: 'birth_governorate', width: 16 },
      { header: 'السن', key: 'age', width: 10 },
      { header: 'النوع', key: 'gender', width: 10 },
      { header: 'رقم الواتساب', key: 'whatsapp', width: 18 },
      { header: 'رقم الهاتف', key: 'phone', width: 18 },
      { header: 'البريد الإلكتروني', key: 'email', width: 28 },
      { header: 'المحافظة الحالية', key: 'governorate', width: 16 },
      { header: 'المدينة / المنطقة', key: 'area', width: 18 },
      { header: 'العنوان التفصيلي', key: 'detailed_address', width: 28 },
      { header: 'الحالة التعليمية', key: 'education_status', width: 18 },
      { header: 'الجامعة / المدرسة', key: 'university_school', width: 24 },
      { header: 'التخصص', key: 'major', width: 20 },
      { header: 'الوظيفة الحالية', key: 'current_job', width: 20 },
      { header: 'جهة العمل', key: 'employer', width: 20 },
      { header: 'اللجنة المختارة', key: 'preferred_committee_name', width: 26 },
      { header: 'اللجنة المعتمدة', key: 'assigned_committee_name', width: 26 },
      { header: 'المهارات', key: 'skills', width: 26 },
      { header: 'الخبرات السابقة', key: 'experiences', width: 28 },
      { header: 'الأنشطة التطوعية', key: 'volunteer_activities', width: 26 },
      { header: 'الدورات التدريبية', key: 'training_courses', width: 26 },
      { header: 'رابط الأعمال', key: 'portfolio_url', width: 26 },
      { header: 'دوافع الانضمام', key: 'join_motivation', width: 32 },
      { header: 'ما يمكن تقديمه', key: 'expected_contribution', width: 30 },
      { header: 'ساعات التطوع الأسبوعية', key: 'weekly_hours', width: 18 },
      { header: 'سبب الرفض', key: 'rejection_reason', width: 24 },
      { header: 'ملاحظات الإدارة', key: 'admin_notes', width: 26 },
      { header: 'تاريخ التقديم', key: 'created_at', width: 20 }
    ];

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2545' } };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

    const statusLabels: Record<string, string> = {
      new: 'قيد المراجعة',
      pending: 'قيد المراجعة',
      under_review: 'قيد المراجعة',
      needs_info: 'مطلوب استكمال',
      accepted: 'مقبول',
      rejected: 'مرفوض'
    };

    for (const r of rows) {
      const masked = r.national_id_masked || maskEgyptianNationalId(r.national_id_number || '');
      ws.addRow({
        ...r,
        national_id_export: canFullId ? r.national_id_number || masked : masked,
        status_label: statusLabels[r.status] || r.status,
        academic_year: r.academic_year || r.qualification || '',
        is_certified_trainer: r.is_certified_trainer ? 'نعم' : 'لا'
      });
    }

    logAudit(req, 'export_applications_xlsx', 'membership_application', 'bulk', {
      count: rows.length,
      full_national_id_exported: canFullId
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="sdg-applications.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('export applications xlsx error:', err);
    res.status(500).json({ error: 'تعذر تصدير ملف Excel' });
  }
});

router.patch('/applications/:id', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const appRow = db.prepare('SELECT * FROM membership_applications WHERE id = ?').get(id) as any;
  if (!appRow) {
    res.status(404).json({ error: 'الطلب غير موجود' });
    return;
  }

  const b = req.body || {};
  const { status, assigned_committee_id, position_title, admin_notes, issue_card } = b;
  const nextStatus = status || appRow.status;
  const rejectionReason = String(b.rejection_reason ?? appRow.rejection_reason ?? '').trim();

  if (nextStatus === 'rejected' && !rejectionReason) {
    res.status(400).json({ error: 'يرجى إدخال سبب واضح لرفض الطلب.' });
    return;
  }

  const committeeId =
    assigned_committee_id !== undefined
      ? assigned_committee_id
        ? Number(assigned_committee_id)
        : null
      : appRow.assigned_committee_id || appRow.preferred_committee_id;

  const canFullId = canViewFullNationalId(req);
  const nextNationalId = canFullId && b.national_id_number !== undefined && String(b.national_id_number).trim()
    ? String(b.national_id_number).trim()
    : appRow.national_id_number;
  const nextMaskedId = maskEgyptianNationalId(nextNationalId || '') || appRow.national_id_masked || '';

  const actor = req.user?.email || 'admin';
  const nextTrainerStatus = b.trainer_request_status ?? appRow.trainer_request_status ?? 'none';

  db.prepare(
    `UPDATE membership_applications
     SET full_name = ?, phone = ?, whatsapp = ?, email = ?, governorate = ?, area = ?, age = ?,
         national_id_number = ?, national_id_masked = ?, qualification = ?, university_school = ?, major = ?, academic_year = ?, graduation_year = ?,
         preferred_committee_id = ?, skills = ?, experiences = ?, reason = ?,
         trainer_request_status = ?, trainer_review_notes = ?,
         status = ?, assigned_committee_id = ?, admin_notes = ?, rejection_reason = ?,
         reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.full_name ?? appRow.full_name,
    b.phone ?? appRow.phone,
    b.whatsapp ?? appRow.whatsapp,
    b.email ?? appRow.email,
    b.governorate ?? appRow.governorate,
    b.area ?? appRow.area,
    b.age ?? appRow.age ?? '',
    nextNationalId,
    nextMaskedId,
    b.qualification ?? appRow.qualification,
    b.university_school ?? appRow.university_school,
    b.major ?? appRow.major,
    b.academic_year ?? appRow.academic_year ?? '',
    b.graduation_year ?? appRow.graduation_year,
    b.preferred_committee_id !== undefined
      ? b.preferred_committee_id
        ? Number(b.preferred_committee_id)
        : null
      : appRow.preferred_committee_id,
    b.skills ?? appRow.skills,
    b.experiences ?? appRow.experiences,
    b.reason ?? appRow.reason,
    nextTrainerStatus,
    b.trainer_review_notes ?? appRow.trainer_review_notes ?? '',
    nextStatus,
    committeeId || null,
    admin_notes ?? appRow.admin_notes,
    nextStatus === 'rejected' ? rejectionReason : '',
    actor,
    id
  );

  const savedApp = (db.prepare('SELECT * FROM membership_applications WHERE id = ?').get(id) as any) || appRow;

  let createdMember: any = null;
  let createdCard: any = null;

  if (nextStatus === 'accepted') {
    const existingMember = db
      .prepare("SELECT * FROM members WHERE lower(email) = lower(?) OR (phone = ? AND phone != '') OR (national_id_number = ? AND national_id_number != '')")
      .get(savedApp.email, savedApp.phone, savedApp.national_id_number || '__none__') as any;

    if (!existingMember) {
      const matchedUser = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(savedApp.email) as { id: number } | undefined;
      const memberNumber = generateNextMemberNumber();
      const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const safePosition = position_title || 'عضو عامل';
      const trainerApproved = nextTrainerStatus === 'approved' ? 1 : 0;

      // Materialize ONLY the approved personal photo for the member profile/card (NEVER copy ID front/back!)
      let resolvedMemberAvatarUrl = savedApp.avatar_url || '';
      if (!resolvedMemberAvatarUrl && savedApp.personal_photo_doc_id) {
        try {
          const loadedPhoto = readPrivateDocumentBuffer(savedApp.personal_photo_doc_id);
          if (loadedPhoto) {
            const ext = mimeToExt(loadedPhoto.meta.mime_type);
            const filename = `member_${memberNumber}_${crypto.randomBytes(4).toString('hex')}${ext}`;
            const avatarDir = path.resolve(process.cwd(), 'uploads', 'avatars');
            if (!fs.existsSync(avatarDir)) fs.mkdirSync(avatarDir, { recursive: true });
            const outPath = path.resolve(avatarDir, filename);
            if (outPath.startsWith(avatarDir + path.sep)) {
              fs.writeFileSync(outPath, loadedPhoto.buffer);
              resolvedMemberAvatarUrl = `/uploads/avatars/${filename}`;
              saveMediaBlob({
                publicUrl: resolvedMemberAvatarUrl,
                folder: 'avatars',
                filename,
                mimeType: loadedPhoto.meta.mime_type,
                buffer: loadedPhoto.buffer
              });
            }
          }
        } catch (photoErr) {
          console.warn('Materialize approved personal photo notice:', photoErr instanceof Error ? photoErr.message : 'unknown');
        }
      }

      // Approval creates a regular Member record ONLY — NEVER automatic admin RBAC
      const mRes = db
        .prepare(
          `INSERT INTO members (
             user_id, member_number, full_name, avatar_url, personal_photo_doc_id, photo_public_consent,
             birth_date, gender, age, birth_governorate, marital_status,
             governorate, area, detailed_address, phone, whatsapp, email,
             education_status, qualification, university_school, major, academic_year, graduation_year, current_job, employer,
             national_id_number, national_id_masked, national_id_front_url, national_id_back_url,
             self_intro, join_motivation, learning_goals, experiences, skills, weekly_hours, unique_strength,
             is_certified_trainer, trainer_request_status, trainer_certificate_url, trainer_review_notes,
             cert_issuer, cert_number, training_specialization,
             committee_id, position_title, status, joined_at, expires_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', date('now'), ?)`
        )
        .run(
          matchedUser?.id || null,
          memberNumber,
          savedApp.full_name,
          resolvedMemberAvatarUrl,
          savedApp.personal_photo_doc_id || '',
          Number(savedApp.photo_public_consent || 0),
          savedApp.birth_date || '',
          savedApp.gender || '',
          savedApp.age || '',
          savedApp.birth_governorate || '',
          savedApp.marital_status || '',
          savedApp.governorate || '',
          savedApp.area || '',
          savedApp.detailed_address || '',
          savedApp.phone,
          savedApp.whatsapp || '',
          savedApp.email,
          savedApp.education_status || '',
          savedApp.qualification || savedApp.academic_year || '',
          savedApp.university_school || '',
          savedApp.major || '',
          savedApp.academic_year || '',
          savedApp.graduation_year || '',
          savedApp.current_job || '',
          savedApp.employer || '',
          savedApp.national_id_number || '',
          savedApp.national_id_masked || maskEgyptianNationalId(savedApp.national_id_number || ''),
          savedApp.self_intro || '',
          savedApp.join_motivation || '',
          savedApp.learning_goals || '',
          savedApp.experiences || savedApp.committee_experience || '',
          savedApp.skills || '',
          savedApp.weekly_hours || '',
          savedApp.unique_strength || '',
          trainerApproved,
          savedApp.trainer_request_status || 'none',
          savedApp.trainer_certificate_url || '',
          savedApp.trainer_review_notes || '',
          savedApp.cert_issuer || '',
          savedApp.cert_number || '',
          savedApp.training_specialization || '',
          committeeId || null,
          safePosition,
          expiresAt
        );

      createdMember = db.prepare('SELECT * FROM members WHERE id = ?').get(mRes.lastInsertRowid);

      if (savedApp.personal_photo_doc_id) {
        db.prepare('UPDATE private_documents SET member_id = ? WHERE id = ?').run(createdMember.id, savedApp.personal_photo_doc_id);
      }

      db.prepare(
        `INSERT INTO member_profile_logs (member_id, field_name, old_value, new_value, actor_email, actor_role)
         VALUES (?, 'membership_approved', ?, ?, ?, ?)`
      ).run(createdMember.id, savedApp.application_number, memberNumber, actor, req.user?.adminRole || 'admin');

      if (committeeId) {
        db.prepare(
          `INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url)
           VALUES (?, ?, ?, ?, ?)`
        ).run(committeeId, createdMember.id, savedApp.full_name, safePosition || 'عضو لجنة', resolvedMemberAvatarUrl);
      }

      if (issue_card !== false) {
        const resCard = issueOrUpdateSingleCardForMember({ memberId: createdMember.id, issuedBy: actor, expiryDate: expiresAt });
        createdCard = resCard?.card || null;
      }
    }
  }

  const notifTitle =
    nextStatus === 'accepted'
      ? 'تم قبول طلب العضوية في مبادرة جيل رقمي آمن'
      : nextStatus === 'rejected'
        ? 'تحديث بشأن طلب العضوية'
        : nextStatus === 'under_review'
          ? 'طلبك قيد المراجعة'
          : 'مطلوب استكمال بيانات طلب العضوية';
  const notifMessage =
    nextStatus === 'accepted'
      ? `تهانينا ${savedApp.full_name}! تم قبول طلبك رقم ${savedApp.application_number}${createdMember ? ` وإصدار رقم العضوية ${createdMember.member_number}` : ''}.`
      : nextStatus === 'rejected'
        ? `نأسف لعدم قبول طلبك رقم ${savedApp.application_number}. السبب: ${rejectionReason}`
        : admin_notes || `حالة طلبك (${savedApp.application_number}) أصبحت: ${nextStatus}`;

  db.prepare(
    `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
     VALUES (?, ?, ?, 'application', ?)`
  ).run(savedApp.email, notifTitle, notifMessage, savedApp.application_number);

  // Never store raw National ID in audit logs
  logAudit(req, `application_${nextStatus}`, 'membership_application', id, {
    application_number: appRow.application_number,
    previous_status: appRow.status,
    next_status: nextStatus,
    committeeId,
    rejection_reason: nextStatus === 'rejected' ? rejectionReason : undefined,
    admin_notes: admin_notes ? String(admin_notes).slice(0, 300) : undefined,
    national_id_masked: nextMaskedId,
    createdMember: createdMember?.member_number
  });
  broadcastLiveSync('applications');

  res.json({
    success: true,
    member: createdMember ? { ...createdMember, national_id_number: canFullId ? createdMember.national_id_number : '' } : null,
    card: createdCard
  });
});

router.delete('/applications/:id', requirePermission('applications'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT application_number, personal_photo_doc_id, id_front_doc_id, id_back_doc_id FROM membership_applications WHERE id = ?')
    .get(id) as
    | { application_number: string; personal_photo_doc_id?: string; id_front_doc_id?: string; id_back_doc_id?: string }
    | undefined;
  if (existing) {
    const actor = req.user?.email || 'admin';
    for (const docId of [existing.personal_photo_doc_id, existing.id_front_doc_id, existing.id_back_doc_id]) {
      if (docId) purgePrivateDocument(docId, actor);
    }
  }
  db.prepare('DELETE FROM membership_applications WHERE id = ?').run(id);
  logAudit(req, 'delete', 'membership_application', id, { application_number: existing?.application_number });
  res.json({ success: true });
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
router.get('/members', requirePermission('members'), (req: AuthedRequest, res: Response) => {
  const search = req.query.search ? `%${String(req.query.search).trim()}%` : '';
  const status = req.query.status ? String(req.query.status) : '';
  const committeeId = req.query.committee_id ? Number(req.query.committee_id) : 0;
  let sql = `
    SELECT m.*, c.name_ar as committee_name,
      (CASE WHEN m.user_id IS NOT NULL OR EXISTS(SELECT 1 FROM users u WHERE lower(u.email) = lower(m.email) AND m.email != '') THEN 1 ELSE 0 END) as has_account,
      (SELECT card_number FROM membership_cards mc WHERE mc.member_id = m.id ORDER BY mc.id DESC LIMIT 1) as card_number,
      (SELECT status FROM membership_cards mc WHERE mc.member_id = m.id ORDER BY mc.id DESC LIMIT 1) as card_status
    FROM members m
    LEFT JOIN committees c ON c.id = m.committee_id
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
  }
  if (committeeId) {
    sql += ' AND m.committee_id = ?';
    params.push(committeeId);
  }
  sql += ' ORDER BY m.created_at DESC';
  res.json(db.prepare(sql).all(...params));
});

router.get(['/members/export-xlsx', '/members/export-excel'], requirePermission('members'), async (req: AuthedRequest, res: Response) => {
  try {
    const committeeId = req.query.committee_id ? Number(req.query.committee_id) : 0;
    const status = req.query.status ? String(req.query.status) : '';
    let sql = `
      SELECT m.*, c.name_ar as committee_name,
             (SELECT card_number FROM membership_cards mc WHERE mc.member_id = m.id ORDER BY mc.id DESC LIMIT 1) as card_number
      FROM members m
      LEFT JOIN committees c ON c.id = m.committee_id
      WHERE m.status != 'archived'
    `;
    const params: unknown[] = [];
    if (committeeId) {
      sql += ' AND m.committee_id = ?';
      params.push(committeeId);
    }
    if (status) {
      sql += ' AND m.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY m.id ASC';
    const rows = db.prepare(sql).all(...params) as any[];

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Safe Digital Generation Platform';
    const ws = wb.addWorksheet('الأعضاء المعتمدون', { views: [{ rightToLeft: true }] });
    ws.columns = [
      { header: 'رقم العضوية', key: 'member_number', width: 16 },
      { header: 'الاسم الكامل', key: 'full_name', width: 28 },
      { header: 'الصفة / المنصب', key: 'position_title', width: 22 },
      { header: 'اللجنة', key: 'committee_name', width: 26 },
      { header: 'المحافظة', key: 'governorate', width: 16 },
      { header: 'الهاتف', key: 'phone', width: 18 },
      { header: 'الواتساب', key: 'whatsapp', width: 18 },
      { header: 'البريد الإلكتروني', key: 'email', width: 28 },
      { header: 'الجامعة / المدرسة', key: 'university_school', width: 24 },
      { header: 'السنة الدراسية / المؤهل', key: 'academic_year', width: 22 },
      { header: 'رقم الكارنيه', key: 'card_number', width: 20 },
      { header: 'مدرب معتمد؟', key: 'is_certified_trainer', width: 14 },
      { header: 'الحالة', key: 'status', width: 14 },
      { header: 'تاريخ الانضمام', key: 'joined_at', width: 16 },
      { header: 'تاريخ الانتهاء', key: 'expires_at', width: 16 }
    ];

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A192F' } };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

    for (const r of rows) {
      ws.addRow({
        ...r,
        academic_year: r.academic_year || r.qualification || '',
        is_certified_trainer: r.is_certified_trainer ? 'نعم' : 'لا'
      });
    }

    logAudit(req, 'export_members_xlsx', 'member', 'bulk', { count: rows.length, committeeId });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="sdg-members.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('export members xlsx error:', err);
    res.status(500).json({ error: 'تعذر تصدير قائمة الأعضاء Excel' });
  }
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
  const existingObj = existing as Record<string, any>;
  const trackedFields: [string, unknown][] = [
    ['full_name', b.full_name ?? existing.full_name],
    ['governorate', b.governorate ?? existing.governorate],
    ['phone', b.phone ?? existing.phone],
    ['email', b.email ?? existing.email],
    ['committee_id', b.committee_id !== undefined ? (b.committee_id ? Number(b.committee_id) : null) : existing.committee_id],
    ['position_title', b.position_title ?? existing.position_title],
    ['status', b.status ?? existing.status]
  ];
  const insertLog = db.prepare(
    `INSERT INTO member_profile_logs (member_id, field_name, old_value, new_value, actor_email, actor_role)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const [field, nextVal] of trackedFields) {
    const oldStr = String(existingObj[field] ?? '');
    const newStr = String(nextVal ?? '');
    if (oldStr !== newStr) {
      insertLog.run(id, field, oldStr, newStr, req.user?.email || 'admin', req.user?.adminRole || 'admin');
    }
  }

  db.prepare(
    `UPDATE members SET
      member_number = ?, full_name = ?, full_name_en = ?, avatar_url = ?, birth_date = ?, gender = ?, governorate = ?, area = ?,
      phone = ?, whatsapp = ?, email = ?, national_id_number = ?, qualification = ?, university_school = ?, major = ?, graduation_year = ?,
      committee_id = ?, position_title = ?, status = ?, renewed_at = ?, expires_at = ?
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
    b.position_title ?? existing.position_title,
    b.status ?? existing.status,
    b.renewed_at ?? existing.renewed_at,
    b.expires_at ?? existing.expires_at,
    id
  );
  logAudit(req, 'update', 'member', id, { status: b.status });
  broadcastLiveSync('members');
  res.json(db.prepare('SELECT * FROM members WHERE id = ?').get(id));
});

router.get('/members/:id/logs', requirePermission('members'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const logs = db.prepare('SELECT * FROM member_profile_logs WHERE member_id = ? ORDER BY id DESC LIMIT 100').all(id);
  res.json(logs);
});

router.get('/members/:id/full', requirePermission('members'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const member = db
    .prepare(
      `SELECT m.*, c.name_ar as committee_name
       FROM members m
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE m.id = ?`
    )
    .get(id) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const cards = db
    .prepare('SELECT * FROM membership_cards WHERE member_id = ? ORDER BY id DESC')
    .all(id) as any[];
  const activeCard = cards.find((c) => c.status !== 'archived' && Number(c.card_version || 1) >= 2) || cards.find((c) => c.status !== 'archived') || null;
  const cardHistory = db
    .prepare('SELECT * FROM card_issuance_history WHERE member_id = ? ORDER BY id DESC LIMIT 50')
    .all(id);
  const certificates = db
    .prepare(
      `SELECT cert.*, t.title_ar as linked_training_title, t.start_date as linked_training_date, t.organizer_ar as linked_training_organizer
       FROM certificates cert
       LEFT JOIN trainings t ON t.id = cert.training_id
       WHERE cert.member_id = ? OR (cert.recipient_email != '' AND lower(cert.recipient_email) = lower(?))
       ORDER BY cert.issue_date DESC, cert.id DESC`
    )
    .all(id, member.email || '');
  const trainings = db
    .prepare('SELECT id, title_ar, organizer_ar, start_date, hours, certificate_image_url, certificate_image_mime, certificate_file_name FROM trainings ORDER BY created_at DESC')
    .all();
  const logs = db.prepare('SELECT * FROM member_profile_logs WHERE member_id = ? ORDER BY id DESC LIMIT 100').all(id);
  const designs = db.prepare('SELECT * FROM card_designs ORDER BY is_default DESC, id ASC').all();
  const cardLogos = db.prepare('SELECT * FROM card_logos WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all();

  res.json({ member, activeCard, cards, cardHistory, certificates, trainings, logs, designs, cardLogos });
});

router.delete('/members/:id', requirePermission('members:delete'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM members WHERE id = ?').run(id);
  logAudit(req, 'delete', 'member', id);
  res.json({ success: true });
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

// ==================== CARDS, DESIGNS & FLEXIBLE LOGOS ====================
router.get('/cards', requirePermission('cards'), (_req: AuthedRequest, res: Response) => {
  const cards = db
    .prepare(
      `SELECT mc.*, m.full_name, m.member_number, m.national_id_number, m.governorate, m.avatar_url, m.position_title, c.name_ar as committee_name
       FROM membership_cards mc
       JOIN members m ON m.id = mc.member_id
       LEFT JOIN committees c ON c.id = m.committee_id
       ORDER BY mc.created_at DESC`
    )
    .all();
  const designs = db.prepare('SELECT * FROM card_designs ORDER BY id ASC').all();
  const logos = db.prepare('SELECT * FROM card_logos ORDER BY sort_order ASC, id ASC').all();
  res.json({ cards, designs, logos });
});

router.post('/cards/issue', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const { member_id, design_id, expiry_date, no_expiry } = req.body;
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(Number(member_id)) as any;
  if (!member) {
    res.status(404).json({ error: 'العضو غير موجود' });
    return;
  }
  const isPresident = String(member.position_title || '').includes('رئيس المبادرة') && !String(member.position_title || '').includes('نائب');
  const isPermanent = Boolean(no_expiry) || (expiry_date === '' && isPresident);
  const exp = isPermanent
    ? ''
    : expiry_date !== undefined
      ? String(expiry_date)
      : member.expires_at || (isPresident ? '' : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));

  const issued = issueOrUpdateSingleCardForMember({
    memberId: member.id,
    issuedBy: req.user?.email || 'admin',
    designId: design_id ? Number(design_id) : 1,
    expiryDate: exp,
    reissue: true,
    archiveReason: 'إصدار الكارنيه الرسمي الجديد v2'
  });

  if (!issued) {
    res.status(500).json({ error: 'تعذر إصدار الكارنيه' });
    return;
  }

  logAudit(req, 'issue_card', 'membership_card', issued.card.id, {
    cardNumber: issued.card.card_number,
    member_id,
    no_expiry: isPermanent,
    template_version: 'official_v2'
  });
  res.json(issued.card);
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
  const issued = issueOrUpdateSingleCardForMember({
    memberId: member.id,
    issuedBy: req.user?.email || 'admin',
    designId,
    expiryDate,
    reissue: true,
    archiveReason: 'إصدار كارنيه قيادي رسمي v2'
  });

  if (!issued) {
    res.status(500).json({ error: 'تعذر إصدار الكارنيه القيادي' });
    return;
  }

  const card = db
    .prepare(
      `SELECT mc.*, m.full_name, m.member_number, m.national_id_number, m.governorate, m.avatar_url, m.position_title, c.name_ar as committee_name
       FROM membership_cards mc
       JOIN members m ON m.id = mc.member_id
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE mc.id = ?`
    )
    .get(issued.card.id);

  logAudit(req, 'issue_leadership_card', 'membership_card', issued.card.id, {
    cardNumber: issued.card.card_number,
    fullName,
    positionTitle,
    no_expiry: isNoExpiry
  });

  res.status(201).json({ card, member });
});

router.patch('/cards/:id', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM membership_cards WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الكارنيه غير موجود' });
    return;
  }
  const b = req.body;
  const { status, expiry_date, issue_date, card_number, design_id, suspend_reason } = b;
  const nextStatus = status ?? existing.status;
  const nextSuspendReason =
    suspend_reason !== undefined
      ? String(suspend_reason).trim()
      : nextStatus === 'active'
        ? ''
        : existing.suspend_reason || '';

  db.prepare(
    `UPDATE membership_cards
     SET card_number = ?, issue_date = ?, status = ?, expiry_date = ?, design_id = ?, suspend_reason = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    card_number !== undefined && String(card_number).trim() ? String(card_number).trim() : existing.card_number,
    issue_date !== undefined && String(issue_date).trim() ? String(issue_date).trim() : existing.issue_date,
    nextStatus,
    expiry_date !== undefined ? String(expiry_date) : existing.expiry_date,
    design_id !== undefined ? Number(design_id) : existing.design_id,
    nextSuspendReason,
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
      db.prepare(
        `UPDATE members SET full_name = ?, position_title = ?, national_id_number = ?, governorate = ?, committee_id = ?, avatar_url = ? WHERE id = ?`
      ).run(
        b.full_name !== undefined ? String(b.full_name).trim() : memberRow.full_name,
        b.position_title !== undefined ? String(b.position_title).trim() : memberRow.position_title,
        b.national_id_number !== undefined ? String(b.national_id_number).trim() : memberRow.national_id_number,
        b.governorate !== undefined ? String(b.governorate).trim() : memberRow.governorate,
        b.committee_id !== undefined ? (b.committee_id ? Number(b.committee_id) : null) : memberRow.committee_id,
        b.avatar_url !== undefined ? String(b.avatar_url) : memberRow.avatar_url,
        memberRow.id
      );
    }
  }

  logAudit(req, 'update', 'membership_card', id, { status: nextStatus, suspend_reason: nextSuspendReason, expiry_date, card_number });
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
  db.prepare('DELETE FROM membership_cards WHERE id = ?').run(id);
  logAudit(req, 'delete', 'membership_card', id);
  res.json({ success: true });
});

router.patch('/card-designs/:id', requirePermission('cards'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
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
      founder_label_ar = ?, founder_name_ar = ?, template_version = ?,
      stamp_url = ?, show_stamp = ?, stamp_position = ?, whatsapp_number = ?,
      back_title_ar = ?, back_slogan_ar = ?,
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
    b.header_subtitle_ar ?? existing.header_subtitle_ar ?? 'معاً لمستقبل رقمي آمن',
    b.card_badge_ar ?? existing.card_badge_ar ?? 'كارنيه عضوية',
    b.side_slogan_ar ?? existing.side_slogan_ar ?? 'جيل واع .. مجتمع أكثر أماناً',
    b.verify_badge_ar ?? existing.verify_badge_ar ?? 'تحقق من صحة الكارنيه',
    b.vp_title_ar ?? existing.vp_title_ar ?? 'نائب رئيس المبادرة',
    b.vp_names_ar ?? existing.vp_names_ar ?? 'أ. أحمد نصار\nأ. أماني عبد الفتاح\nد. داليا نصار',
    b.president_title_ar ?? existing.president_title_ar ?? 'رئيس المبادرة',
    b.president_name_ar ?? existing.president_name_ar ?? 'م. معاذ محمود الشرقاوي',
    b.president_signature_url ?? existing.president_signature_url ?? '',
    b.president_signature_text ?? existing.president_signature_text ?? '',
    b.founder_label_ar ?? existing.founder_label_ar ?? 'مؤسس المبادرة',
    b.founder_name_ar ?? existing.founder_name_ar ?? 'م / معاذ محمود الشرقاوي',
    'official_v2',
    b.stamp_url !== undefined ? b.stamp_url : existing.stamp_url ?? '/assets/aistudio/file_000000006a4c820a8bb98e0bc0a1a48d_248264a5.png',
    b.show_stamp !== undefined ? (b.show_stamp ? 1 : 0) : existing.show_stamp ?? 0,
    b.stamp_position ?? existing.stamp_position ?? 'over_signature',
    b.whatsapp_number !== undefined ? String(b.whatsapp_number) : existing.whatsapp_number ?? '01277714301',
    b.back_title_ar ?? existing.back_title_ar ?? 'شركاء النجاح والشراكات المؤسسية',
    b.back_slogan_ar ?? existing.back_slogan_ar ?? 'معاً لمستقبل رقمي آمن',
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
  const existing = db.prepare('SELECT * FROM card_logos WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الشعار غير موجود' });
    return;
  }
  const b = req.body;
  db.prepare(
    `UPDATE card_logos SET
      name = ?, logo_url = ?, side = ?, card_type = ?, x_percent = ?, y_percent = ?,
      width_px = ?, height_px = ?, sort_order = ?, is_active = ?
     WHERE id = ?`
  ).run(
    b.name ?? existing.name,
    b.logo_url ?? existing.logo_url,
    b.side ?? existing.side,
    b.card_type ?? existing.card_type,
    b.x_percent !== undefined ? Number(b.x_percent) : existing.x_percent,
    b.y_percent !== undefined ? Number(b.y_percent) : existing.y_percent,
    b.width_px !== undefined ? Number(b.width_px) : existing.width_px,
    b.height_px !== undefined ? Number(b.height_px) : existing.height_px,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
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
  const createdCommittee = db.prepare('SELECT * FROM committees WHERE id = ?').get(info.lastInsertRowid) as any;
  publishSiteUpdate({
    sourceKey: `committee:${createdCommittee.id}`,
    updateType: 'committee',
    badgeAr: 'لجنة / فريق عمل جديد',
    titleAr: createdCommittee.name_ar,
    titleEn: createdCommittee.name_en || '',
    summaryAr: createdCommittee.description_ar || '',
    summaryEn: createdCommittee.description_en || '',
    imageUrl: createdCommittee.logo_url || '',
    targetUrl: `/committees/${encodeURIComponent(createdCommittee.slug)}`,
    isPublished: Number(createdCommittee.is_active ?? 1) === 1,
    notifySubscribers: Number(createdCommittee.is_active ?? 1) === 1,
    triggeredBy: req.user?.email || 'auto_committee_create'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('committees');
  res.json(createdCommittee);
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
  const updatedCommittee = db.prepare('SELECT * FROM committees WHERE id = ?').get(id) as any;
  publishSiteUpdate({
    sourceKey: `committee:${id}`,
    updateType: 'committee',
    badgeAr: 'تحديث لجنة',
    titleAr: updatedCommittee.name_ar,
    titleEn: updatedCommittee.name_en || '',
    summaryAr: updatedCommittee.description_ar || '',
    summaryEn: updatedCommittee.description_en || '',
    imageUrl: updatedCommittee.logo_url || '',
    targetUrl: `/committees/${encodeURIComponent(updatedCommittee.slug)}`,
    isPublished: Number(updatedCommittee.is_active ?? 1) === 1,
    notifySubscribers: Number(existing.is_active ?? 0) === 0 && Number(updatedCommittee.is_active ?? 0) === 1,
    triggeredBy: req.user?.email || 'auto_committee_publish'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('committees');
  res.json(updatedCommittee);
});

router.delete('/committees/:id', requirePermission('committees'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM committees WHERE id = ?').run(id);
  removeSiteUpdateBySource(`committee:${id}`);
  logAudit(req, 'delete', 'committee', id);
  syncPublicSeoFiles();
  broadcastLiveSync('committees');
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
  const createdNews = db.prepare('SELECT * FROM news WHERE id = ?').get(info.lastInsertRowid) as any;
  const newsType: SiteUpdateType = String(createdNews.category || '').includes('إعلان') ? 'announcement' : 'news';
  publishSiteUpdate({
    sourceKey: `news:${createdNews.id}`,
    updateType: newsType,
    badgeAr: createdNews.category || (newsType === 'announcement' ? 'إعلان رسمي' : 'خبر جديد'),
    titleAr: createdNews.title_ar,
    titleEn: createdNews.title_en || '',
    summaryAr: createdNews.excerpt_ar || createdNews.content_ar || '',
    summaryEn: createdNews.excerpt_en || '',
    imageUrl: createdNews.share_image_url || createdNews.cover_image || '',
    targetUrl: `/news/${encodeURIComponent(createdNews.slug)}`,
    isPublished: createdNews.status === 'published',
    notifySubscribers: createdNews.status === 'published',
    explicitNewsletterSend: typeof b.send_newsletter_email === 'boolean' ? b.send_newsletter_email : undefined,
    triggeredBy: req.user?.email || 'auto_news_create'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('news');
  res.json(createdNews);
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
  const updatedNews = db.prepare('SELECT * FROM news WHERE id = ?').get(id) as any;
  const newsType: SiteUpdateType = String(updatedNews.category || '').includes('إعلان') ? 'announcement' : 'news';
  publishSiteUpdate({
    sourceKey: `news:${id}`,
    updateType: newsType,
    badgeAr: updatedNews.category || (newsType === 'announcement' ? 'إعلان رسمي' : 'خبر جديد'),
    titleAr: updatedNews.title_ar,
    titleEn: updatedNews.title_en || '',
    summaryAr: updatedNews.excerpt_ar || updatedNews.content_ar || '',
    summaryEn: updatedNews.excerpt_en || '',
    imageUrl: updatedNews.share_image_url || updatedNews.cover_image || '',
    targetUrl: `/news/${encodeURIComponent(updatedNews.slug)}`,
    isPublished: updatedNews.status === 'published',
    publishedAt: updatedNews.published_at || new Date().toISOString(),
    notifySubscribers: existing.status !== 'published' && updatedNews.status === 'published',
    explicitNewsletterSend: typeof b.send_newsletter_email === 'boolean' ? b.send_newsletter_email : undefined,
    triggeredBy: req.user?.email || 'auto_news_publish'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('news');
  res.json(updatedNews);
});

router.delete('/news/:id', requirePermission('news'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM news WHERE id = ?').run(id);
  removeSiteUpdateBySource(`news:${id}`);
  logAudit(req, 'delete', 'news', id);
  syncPublicSeoFiles();
  broadcastLiveSync('news');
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
  const createdEvent = db.prepare('SELECT * FROM events WHERE id = ?').get(info.lastInsertRowid) as any;
  publishSiteUpdate({
    sourceKey: `event:${createdEvent.id}`,
    updateType: 'event',
    badgeAr: 'فعالية جديدة',
    titleAr: createdEvent.title_ar,
    titleEn: createdEvent.title_en || '',
    summaryAr: createdEvent.description_ar || '',
    summaryEn: createdEvent.description_en || '',
    imageUrl: createdEvent.share_image_url || createdEvent.cover_image || '',
    targetUrl: `/events/${createdEvent.id}`,
    isPublished: createdEvent.status !== 'cancelled',
    notifySubscribers: createdEvent.status !== 'cancelled',
    explicitNewsletterSend: typeof b.send_newsletter_email === 'boolean' ? b.send_newsletter_email : undefined,
    triggeredBy: req.user?.email || 'auto_event_create'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('events');
  res.json(createdEvent);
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
  const updatedEvent = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as any;
  publishSiteUpdate({
    sourceKey: `event:${id}`,
    updateType: 'event',
    badgeAr: 'تحديث فعالية',
    titleAr: updatedEvent.title_ar,
    titleEn: updatedEvent.title_en || '',
    summaryAr: updatedEvent.description_ar || '',
    summaryEn: updatedEvent.description_en || '',
    imageUrl: updatedEvent.share_image_url || updatedEvent.cover_image || '',
    targetUrl: `/events/${id}`,
    isPublished: updatedEvent.status !== 'cancelled',
    notifySubscribers: existing.status === 'cancelled' && updatedEvent.status !== 'cancelled',
    explicitNewsletterSend: typeof b.send_newsletter_email === 'boolean' ? b.send_newsletter_email : undefined,
    triggeredBy: req.user?.email || 'auto_event_publish'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('events');
  res.json(updatedEvent);
});

router.delete('/events/:id', requirePermission('events'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM events WHERE id = ?').run(id);
  removeSiteUpdateBySource(`event:${id}`);
  logAudit(req, 'delete', 'event', id);
  syncPublicSeoFiles();
  broadcastLiveSync('events');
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
  const certUrl = String(b.certificate_image_url || '').trim();
  const info = db
    .prepare(
      `INSERT INTO trainings (
        title_ar, title_en, track, trainer_name, organizer_ar, description_ar, description_en,
        cover_image, start_date, hours, delivery_mode, location, location_url, seats_total,
        external_registration_url, registration_status,
        certificate_image_url, certificate_image_mime, certificate_file_name, certificate_uploaded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.title_ar,
      b.title_en || '',
      b.track || 'cybersecurity',
      b.trainer_name || '',
      b.organizer_ar || 'مبادرة جيل رقمي آمن',
      b.description_ar || '',
      b.description_en || '',
      b.cover_image || '',
      b.start_date || '',
      Number(b.hours ?? 12),
      b.delivery_mode || 'hybrid',
      b.location || '',
      b.location_url || '',
      Number(b.seats_total ?? 50),
      b.external_registration_url || '',
      b.registration_status || 'open',
      certUrl,
      b.certificate_image_mime || '',
      b.certificate_file_name || '',
      certUrl ? new Date().toISOString() : ''
    );
  logAudit(req, 'create', 'training', info.lastInsertRowid, { title_ar: b.title_ar, has_certificate_template: Boolean(certUrl) });
  const createdTr = db.prepare('SELECT * FROM trainings WHERE id = ?').get(info.lastInsertRowid) as any;
  publishSiteUpdate({
    sourceKey: `training:${createdTr.id}`,
    updateType: 'training',
    badgeAr: 'دورة تدريبية جديدة',
    titleAr: createdTr.title_ar,
    titleEn: createdTr.title_en || '',
    summaryAr: createdTr.description_ar || '',
    summaryEn: createdTr.description_en || '',
    imageUrl: createdTr.cover_image || '',
    targetUrl: `/courses/${createdTr.id}`,
    isPublished: true,
    notifySubscribers: true,
    triggeredBy: req.user?.email || 'auto_training_create'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('trainings');
  res.json(createdTr);
});

router.patch('/trainings/:id', requirePermission('trainings'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM trainings WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الدورة غير موجودة' });
    return;
  }
  const b = req.body;
  const nextCertUrl = b.certificate_image_url !== undefined ? String(b.certificate_image_url || '').trim() : existing.certificate_image_url || '';
  const certUploadedAt =
    b.certificate_image_url !== undefined && nextCertUrl !== (existing.certificate_image_url || '')
      ? nextCertUrl
        ? new Date().toISOString()
        : ''
      : existing.certificate_uploaded_at || '';

  db.prepare(
    `UPDATE trainings SET
      title_ar = ?, title_en = ?, track = ?, trainer_name = ?, organizer_ar = ?, description_ar = ?, description_en = ?,
      cover_image = ?, start_date = ?, hours = ?, delivery_mode = ?, location = ?, location_url = ?, seats_total = ?,
      external_registration_url = ?, registration_status = ?,
      certificate_image_url = ?, certificate_image_mime = ?, certificate_file_name = ?, certificate_uploaded_at = ?
     WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.track ?? existing.track,
    b.trainer_name ?? existing.trainer_name,
    b.organizer_ar ?? existing.organizer_ar ?? 'مبادرة جيل رقمي آمن',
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
    nextCertUrl,
    b.certificate_image_mime !== undefined ? String(b.certificate_image_mime || '') : existing.certificate_image_mime || '',
    b.certificate_file_name !== undefined ? String(b.certificate_file_name || '') : existing.certificate_file_name || '',
    certUploadedAt,
    id
  );
  logAudit(req, 'update', 'training', id);
  const updatedTr = db.prepare('SELECT * FROM trainings WHERE id = ?').get(id) as any;
  publishSiteUpdate({
    sourceKey: `training:${id}`,
    updateType: 'training',
    badgeAr: 'تحديث دورة تدريبية',
    titleAr: updatedTr.title_ar,
    titleEn: updatedTr.title_en || '',
    summaryAr: updatedTr.description_ar || '',
    summaryEn: updatedTr.description_en || '',
    imageUrl: updatedTr.cover_image || '',
    targetUrl: `/courses/${id}`,
    isPublished: Number(updatedTr.is_published ?? 1) === 1 && Number(updatedTr.is_archived ?? 0) === 0,
    notifySubscribers:
      (Number(existing.is_published ?? 0) === 0 || Number(existing.is_archived ?? 0) === 1) &&
      Number(updatedTr.is_published ?? 1) === 1 &&
      Number(updatedTr.is_archived ?? 0) === 0,
    triggeredBy: req.user?.email || 'auto_training_publish'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('trainings');
  res.json(updatedTr);
});

router.post('/trainings/:id/certificate-template', requireAnyPermission(['certificates', 'trainings']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM trainings WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'التدريب غير موجود' });
    return;
  }
  const b = req.body || {};
  const certUrl = String(b.certificate_image_url || '').trim();
  const certMime = String(b.certificate_image_mime || '').trim();
  const fileName = String(b.certificate_file_name || '').trim();
  if (!certUrl) {
    res.status(400).json({ error: 'يرجى رفع صورة أو ملف PDF للشهادة التدريبية أولاً' });
    return;
  }
  db.prepare(
    `UPDATE trainings
     SET certificate_image_url = ?, certificate_image_mime = ?, certificate_file_name = ?, certificate_uploaded_at = datetime('now')
     WHERE id = ?`
  ).run(certUrl, certMime, fileName, id);

  if (b.sync_existing_certificates) {
    db.prepare(
      `UPDATE certificates
       SET certificate_image_url = ?, certificate_image_mime = ?, updated_by = ?, updated_at = datetime('now')
       WHERE training_id = ?`
    ).run(certUrl, certMime, req.user?.email || 'admin', id);
  }

  logAudit(req, 'upload_training_certificate_template', 'training', id, {
    certificate_image_url: certUrl,
    certificate_image_mime: certMime,
    sync_existing_certificates: Boolean(b.sync_existing_certificates)
  });
  res.json(db.prepare('SELECT * FROM trainings WHERE id = ?').get(id));
});

router.get('/certificate-templates', requireAnyPermission(['certificates', 'trainings']), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM certificates c WHERE c.training_id = t.id) as issued_certificates_count,
              (SELECT COUNT(*) FROM certificates c WHERE c.training_id = t.id AND c.status = 'valid' AND COALESCE(c.is_published, 1) = 1) as active_certificates_count
       FROM trainings t
       ORDER BY t.created_at DESC`
    )
    .all();
  res.json(rows);
});

router.delete('/trainings/:id', requirePermission('trainings'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM trainings WHERE id = ?').run(id);
  removeSiteUpdateBySource(`training:${id}`);
  logAudit(req, 'delete', 'training', id);
  syncPublicSeoFiles();
  broadcastLiveSync('trainings');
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
  const createdProject = db.prepare('SELECT * FROM projects WHERE id = ?').get(info.lastInsertRowid) as any;
  publishSiteUpdate({
    sourceKey: `project:${createdProject.id}`,
    updateType: 'achievement',
    badgeAr: 'إنجاز ومشروع جديد',
    titleAr: createdProject.title_ar,
    titleEn: createdProject.title_en || '',
    summaryAr: createdProject.results_ar || createdProject.description_ar || '',
    summaryEn: createdProject.description_en || '',
    imageUrl: createdProject.share_image_url || createdProject.cover_image || '',
    targetUrl: `/projects/${createdProject.id}`,
    isPublished: createdProject.status !== 'draft' && createdProject.status !== 'archived',
    notifySubscribers: createdProject.status !== 'draft' && createdProject.status !== 'archived',
    triggeredBy: req.user?.email || 'auto_project_create'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('projects');
  res.json(createdProject);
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
  const updatedProject = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as any;
  publishSiteUpdate({
    sourceKey: `project:${id}`,
    updateType: 'achievement',
    badgeAr: 'تحديث مشروع وإنجاز',
    titleAr: updatedProject.title_ar,
    titleEn: updatedProject.title_en || '',
    summaryAr: updatedProject.results_ar || updatedProject.description_ar || '',
    summaryEn: updatedProject.description_en || '',
    imageUrl: updatedProject.share_image_url || updatedProject.cover_image || '',
    targetUrl: `/projects/${id}`,
    isPublished: updatedProject.status !== 'draft' && updatedProject.status !== 'archived',
    notifySubscribers:
      (existing.status === 'draft' || existing.status === 'archived') &&
      updatedProject.status !== 'draft' &&
      updatedProject.status !== 'archived',
    triggeredBy: req.user?.email || 'auto_project_publish'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('projects');
  res.json(updatedProject);
});

router.delete('/projects/:id', requirePermission('projects'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  removeSiteUpdateBySource(`project:${id}`);
  logAudit(req, 'delete', 'project', id);
  syncPublicSeoFiles();
  broadcastLiveSync('projects');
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
  const cleanUrl = normalizePartnerWebsiteUrl(b.website_url);
  const info = db
    .prepare(
      `INSERT INTO partners (name_ar, name_en, partner_type, description_ar, description_en, logo_url, website_url, show_in_marquee, marquee_order, is_visible)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.name_ar,
      b.name_en || '',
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
    b.name_ar,
    b.logo_url,
    Number(b.marquee_order ?? 10)
  );
  logAudit(req, 'create', 'partner', info.lastInsertRowid, { name_ar: b.name_ar, website_url: cleanUrl });
  const createdPartner = db.prepare('SELECT * FROM partners WHERE id = ?').get(info.lastInsertRowid) as any;
  publishSiteUpdate({
    sourceKey: `partner:${createdPartner.id}`,
    updateType: 'partner',
    badgeAr: 'شراكة جديدة',
    titleAr: createdPartner.name_ar,
    titleEn: createdPartner.name_en || '',
    summaryAr: createdPartner.description_ar || `انضمام ${createdPartner.name_ar} إلى منظومة شركاء النجاح بمبادرة جيل رقمي آمن.`,
    summaryEn: createdPartner.description_en || '',
    imageUrl: createdPartner.logo_url || '',
    targetUrl: `/partners/${createdPartner.id}`,
    isPublished: Number(createdPartner.is_visible ?? 1) === 1,
    notifySubscribers: Number(createdPartner.is_visible ?? 1) === 1,
    triggeredBy: req.user?.email || 'auto_partner_create'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('partners');
  res.json(createdPartner);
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
  const nextNameAr = b.name_ar ?? existing.name_ar;
  const nextLogoUrl = b.logo_url ?? existing.logo_url;
  const nextOrder = b.marquee_order !== undefined ? Number(b.marquee_order) : existing.marquee_order;

  db.prepare(
    `UPDATE partners SET name_ar = ?, name_en = ?, partner_type = ?, description_ar = ?, description_en = ?,
      logo_url = ?, website_url = ?, show_in_marquee = ?, marquee_order = ?, is_visible = ? WHERE id = ?`
  ).run(
    nextNameAr,
    b.name_en ?? existing.name_en,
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
  const updatedPartner = db.prepare('SELECT * FROM partners WHERE id = ?').get(id) as any;
  publishSiteUpdate({
    sourceKey: `partner:${id}`,
    updateType: 'partner',
    badgeAr: 'تحديث شراكة',
    titleAr: updatedPartner.name_ar,
    titleEn: updatedPartner.name_en || '',
    summaryAr: updatedPartner.description_ar || `شراكة مؤسسية مع ${updatedPartner.name_ar}`,
    summaryEn: updatedPartner.description_en || '',
    imageUrl: updatedPartner.logo_url || '',
    targetUrl: `/partners/${id}`,
    isPublished: Number(updatedPartner.is_visible ?? 1) === 1,
    notifySubscribers: Number(existing.is_visible ?? 0) === 0 && Number(updatedPartner.is_visible ?? 0) === 1,
    triggeredBy: req.user?.email || 'auto_partner_publish'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('partners');
  res.json(updatedPartner);
});

router.delete('/partners/:id', requirePermission('partners'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM partners WHERE id = ?').run(id);
  removeSiteUpdateBySource(`partner:${id}`);
  logAudit(req, 'delete', 'partner', id);
  syncPublicSeoFiles();
  broadcastLiveSync('partners');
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
      `SELECT m.id, m.member_number, m.full_name, m.email, m.governorate, m.position_title, m.avatar_url, c.name_ar as committee_name
       FROM members m
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE m.status != 'archived'
       ORDER BY m.id DESC`
    )
    .all();
  const trainings = db
    .prepare(
      `SELECT id, title_ar, organizer_ar, track, trainer_name, hours, start_date, registration_status,
              certificate_image_url, certificate_image_mime, certificate_file_name, certificate_uploaded_at
       FROM trainings ORDER BY created_at DESC`
    )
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
  certificate_image_url?: string;
  certificate_image_mime?: string;
  training_title_snapshot?: string;
  training_date_snapshot?: string;
  organizer_snapshot?: string;
  status_reason?: string;
  is_published?: number;
  updated_by?: string;
}) {
  const certNumber = generateSafeCode('CERT');
  const qrToken = crypto.randomBytes(10).toString('hex');
  const info = db
    .prepare(
      `INSERT INTO certificates (
         certificate_number, member_id, recipient_name, recipient_email, course_title,
         issue_date, trainer_name, template_style, activity_type, training_id, event_id,
         hours_count, grade_ar, title_ar, subtitle_ar, body_text_ar, primary_color, accent_color,
         certificate_image_url, certificate_image_mime, training_title_snapshot, training_date_snapshot, organizer_snapshot,
         status_reason, is_published, updated_by, updated_at,
         status, qr_token
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), 'valid', ?)`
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
      params.certificate_image_url || '',
      params.certificate_image_mime || '',
      params.training_title_snapshot || params.course_title,
      params.training_date_snapshot || params.issue_date,
      params.organizer_snapshot || params.trainer_name || 'مبادرة جيل رقمي آمن',
      params.status_reason || '',
      params.is_published !== undefined ? Number(params.is_published) : 1,
      params.updated_by || 'admin',
      qrToken
    );

  if (params.recipient_email && (params.is_published === undefined || Number(params.is_published) === 1)) {
    db.prepare(
      `INSERT INTO notifications (target_email, title_ar, message_ar, ref_type, ref_id)
       VALUES (?, ?, ?, 'certificate', ?)`
    ).run(
      params.recipient_email,
      'شهادة تدريبية جديدة معتمدة',
      `تم إصدار شهادة "${params.course_title}" برقم ${certNumber}. يمكنك عرضها وتحميلها من صفحة شهاداتي التدريبية.`,
      certNumber
    );
  }

  return db.prepare('SELECT * FROM certificates WHERE id = ?').get(info.lastInsertRowid) as any;
}

router.post('/certificates/issue-for-training', requirePermission('certificates'), (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const trainingId = Number(b.training_id || 0);
  if (!trainingId) {
    res.status(400).json({ error: 'يرجى تحديد التدريب أولاً' });
    return;
  }
  const training = db.prepare('SELECT * FROM trainings WHERE id = ?').get(trainingId) as any;
  if (!training) {
    res.status(404).json({ error: 'التدريب المحدد غير موجود' });
    return;
  }

  const memberIds: number[] = Array.isArray(b.member_ids)
    ? b.member_ids.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
    : [];
  if (memberIds.length === 0) {
    res.status(400).json({ error: 'يرجى اختيار عضو واحد على الأقل ممن اجتازوا التدريب' });
    return;
  }

  const certImageUrl = String(b.certificate_image_url || training.certificate_image_url || '').trim();
  const certImageMime = String(b.certificate_image_mime || training.certificate_image_mime || '').trim();
  if (!certImageUrl) {
    res.status(400).json({ error: 'يرجى رفع صورة أو ملف الشهادة التدريبية الرسمية أولاً قبل الإصدار' });
    return;
  }

  // Save the uploaded file as the training's official template if it wasn't saved yet or requested
  if (b.certificate_image_url && b.certificate_image_url !== training.certificate_image_url) {
    db.prepare(
      `UPDATE trainings
       SET certificate_image_url = ?, certificate_image_mime = ?, certificate_file_name = COALESCE(NULLIF(?, ''), certificate_file_name), certificate_uploaded_at = datetime('now')
       WHERE id = ?`
    ).run(certImageUrl, certImageMime, String(b.certificate_file_name || ''), trainingId);
  }

  const skipExisting = b.skip_existing !== false;
  const isPublished = b.is_published !== false ? 1 : 0;
  const issueDate = String(b.issue_date || new Date().toISOString().slice(0, 10));
  const created: any[] = [];
  let skipped = 0;

  for (const mId of memberIds) {
    const m = db.prepare('SELECT id, member_number, full_name, email FROM members WHERE id = ?').get(mId) as any;
    if (!m) continue;

    if (skipExisting) {
      const dup = db
        .prepare("SELECT id FROM certificates WHERE training_id = ? AND member_id = ? AND status = 'valid' LIMIT 1")
        .get(trainingId, m.id);
      if (dup) {
        skipped++;
        continue;
      }
    }

    const row = insertSingleCertificate({
      member_id: m.id,
      recipient_name: m.full_name,
      recipient_email: m.email || '',
      course_title: String(b.course_title || training.title_ar),
      issue_date: issueDate,
      trainer_name: String(b.trainer_name || training.trainer_name || training.organizer_ar || 'مبادرة جيل رقمي آمن'),
      template_style: certImageUrl ? 'uploaded_image' : 'official_navy',
      activity_type: 'training',
      training_id: trainingId,
      event_id: null,
      hours_count: Number(b.hours_count ?? training.hours ?? 0),
      grade_ar: String(b.grade_ar || ''),
      title_ar: String(b.title_ar || 'شهادة إتمام برنامج تدريبي'),
      subtitle_ar: '',
      body_text_ar: '',
      primary_color: '#062056',
      accent_color: '#D4AF37',
      certificate_image_url: certImageUrl,
      certificate_image_mime: certImageMime,
      training_title_snapshot: training.title_ar,
      training_date_snapshot: String(b.training_date_snapshot || training.start_date || issueDate),
      organizer_snapshot: String(b.organizer_snapshot || training.organizer_ar || 'مبادرة جيل رقمي آمن'),
      is_published: isPublished,
      updated_by: req.user?.email || 'admin'
    });
    created.push(row);
  }

  if (created.length === 0 && skipped === 0) {
    res.status(404).json({ error: 'لم يتم العثور على الأعضاء المحددين' });
    return;
  }

  logAudit(req, 'issue_training_certificates', 'certificate', `training:${trainingId}`, {
    training_id: trainingId,
    count: created.length,
    skipped,
    is_published: isPublished,
    certificate_image_url: certImageUrl
  });

  res.json({ created, count: created.length, skipped });
});

router.post('/certificates', requirePermission('certificates'), (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const trainingId = b.training_id ? Number(b.training_id) : null;
  const linkedTraining = trainingId ? (db.prepare('SELECT * FROM trainings WHERE id = ?').get(trainingId) as any) : null;
  const courseTitle = String(b.course_title || linkedTraining?.title_ar || '').trim();
  if (!courseTitle) {
    res.status(400).json({ error: 'اسم التدريب أو الورشة أو الدوري مطلوب لإصدار الشهادة' });
    return;
  }

  const certImageUrl = String(b.certificate_image_url || linkedTraining?.certificate_image_url || '').trim();
  const certImageMime = String(b.certificate_image_mime || linkedTraining?.certificate_image_mime || '').trim();

  const basePayload = {
    course_title: courseTitle,
    issue_date: String(b.issue_date || new Date().toISOString().slice(0, 10)),
    trainer_name: String(b.trainer_name || linkedTraining?.trainer_name || linkedTraining?.organizer_ar || 'إدارة التدريب والتثقيف'),
    template_style: certImageUrl ? 'uploaded_image' : String(b.template_style || 'official_navy'),
    activity_type: String(b.activity_type || 'training'),
    training_id: trainingId,
    event_id: b.event_id ? Number(b.event_id) : null,
    hours_count: Number(b.hours_count ?? linkedTraining?.hours ?? 0),
    grade_ar: String(b.grade_ar || ''),
    title_ar: String(b.title_ar || 'شهادة إتمام وتقدير رسمية'),
    subtitle_ar: String(b.subtitle_ar || ''),
    body_text_ar: String(b.body_text_ar || ''),
    primary_color: String(b.primary_color || '#0A192F'),
    accent_color: String(b.accent_color || '#06B6D4'),
    certificate_image_url: certImageUrl,
    certificate_image_mime: certImageMime,
    training_title_snapshot: linkedTraining?.title_ar || courseTitle,
    training_date_snapshot: String(b.training_date_snapshot || linkedTraining?.start_date || b.issue_date || new Date().toISOString().slice(0, 10)),
    organizer_snapshot: String(b.organizer_snapshot || linkedTraining?.organizer_ar || 'مبادرة جيل رقمي آمن'),
    is_published: b.is_published !== undefined ? (b.is_published ? 1 : 0) : 1,
    updated_by: req.user?.email || 'admin'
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
    if (basePayload.activity_type === 'honor') {
      publishSiteUpdate({
        sourceKey: `honor-bulk:${Date.now()}:${created[0].id}`,
        updateType: 'achievement',
        badgeAr: 'إنجاز وتكريم',
        titleAr: `تكريم واعتماد ${created.length} مشاركين في ${courseTitle}`,
        summaryAr: `إصدار شهادات تقدير وتكريم رسمية للمتميزين ضمن فعاليات مبادرة جيل رقمي آمن.`,
        imageUrl: certImageUrl || '',
        targetUrl: '/verify-certificate',
        isPublished: basePayload.is_published === 1,
        notifySubscribers: basePayload.is_published === 1,
        triggeredBy: req.user?.email || 'auto_honor_bulk'
      });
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
  if (basePayload.activity_type === 'honor') {
    publishSiteUpdate({
      sourceKey: `honor:${created.id}`,
      updateType: 'achievement',
      badgeAr: 'إنجاز وتكريم',
      titleAr: `تكريم رسمي: ${courseTitle}`,
      summaryAr: `توثيق تكريم وشهادة تقدير رسمية في مبادرة جيل رقمي آمن (${created.certificate_number}).`,
      imageUrl: certImageUrl || '',
      targetUrl: '/verify-certificate',
      isPublished: basePayload.is_published === 1,
      notifySubscribers: basePayload.is_published === 1,
      triggeredBy: req.user?.email || 'auto_honor_create'
    });
  }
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

  const certImageUrl = String(b.certificate_image_url || program.certificate_image_url || '').trim();
  const certImageMime = String(b.certificate_image_mime || program.certificate_image_mime || '').trim();

  const basePayload = {
    course_title: String(b.course_title || program.title_ar),
    issue_date: String(b.issue_date || new Date().toISOString().slice(0, 10)),
    trainer_name: String(b.trainer_name || program.trainer_name || program.organizer_ar || program.organizer || 'إدارة التدريب والتثقيف'),
    template_style: certImageUrl ? 'uploaded_image' : String(b.template_style || 'official_navy'),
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
    accent_color: String(b.accent_color || '#06B6D4'),
    certificate_image_url: certImageUrl,
    certificate_image_mime: certImageMime,
    training_title_snapshot: program.title_ar,
    training_date_snapshot: String(program.start_date || program.event_date || b.issue_date || new Date().toISOString().slice(0, 10)),
    organizer_snapshot: String(program.organizer_ar || program.organizer || 'مبادرة جيل رقمي آمن'),
    is_published: b.is_published !== undefined ? (b.is_published ? 1 : 0) : 1,
    updated_by: req.user?.email || 'admin'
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
  const nextStatus = b.status ?? existing.status;
  const nextReason =
    b.status_reason !== undefined
      ? String(b.status_reason).trim()
      : nextStatus === 'valid'
        ? ''
        : existing.status_reason || '';

  db.prepare(
    `UPDATE certificates SET
      recipient_name = ?, recipient_email = ?, course_title = ?, issue_date = ?, trainer_name = ?,
      status = ?, status_reason = ?, is_published = ?,
      template_style = ?, activity_type = ?, hours_count = ?, grade_ar = ?,
      title_ar = ?, subtitle_ar = ?, body_text_ar = ?, primary_color = ?, accent_color = ?,
      certificate_image_url = ?, certificate_image_mime = ?,
      training_title_snapshot = ?, training_date_snapshot = ?, organizer_snapshot = ?,
      updated_by = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.recipient_name ?? existing.recipient_name,
    b.recipient_email ?? existing.recipient_email,
    b.course_title ?? existing.course_title,
    b.issue_date ?? existing.issue_date,
    b.trainer_name ?? existing.trainer_name,
    nextStatus,
    nextReason,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published ?? 1,
    b.template_style ?? existing.template_style,
    b.activity_type ?? existing.activity_type ?? 'training',
    b.hours_count !== undefined ? Number(b.hours_count) : Number(existing.hours_count || 0),
    b.grade_ar ?? existing.grade_ar ?? '',
    b.title_ar ?? existing.title_ar ?? 'شهادة إتمام وتقدير رسمية',
    b.subtitle_ar ?? existing.subtitle_ar ?? '',
    b.body_text_ar ?? existing.body_text_ar ?? '',
    b.primary_color ?? existing.primary_color ?? '#0A192F',
    b.accent_color ?? existing.accent_color ?? '#06B6D4',
    b.certificate_image_url !== undefined ? String(b.certificate_image_url || '') : existing.certificate_image_url || '',
    b.certificate_image_mime !== undefined ? String(b.certificate_image_mime || '') : existing.certificate_image_mime || '',
    b.training_title_snapshot ?? existing.training_title_snapshot ?? existing.course_title,
    b.training_date_snapshot ?? existing.training_date_snapshot ?? existing.issue_date,
    b.organizer_snapshot ?? existing.organizer_snapshot ?? 'مبادرة جيل رقمي آمن',
    req.user?.email || 'admin',
    id
  );
  const actionName =
    nextStatus !== existing.status
      ? nextStatus === 'suspended'
        ? 'suspend_certificate'
        : nextStatus === 'valid'
          ? 'reactivate_certificate'
          : 'update_certificate_status'
      : b.is_published !== undefined && Number(b.is_published) !== Number(existing.is_published ?? 1)
        ? b.is_published
          ? 'publish_certificate'
          : 'hide_certificate'
        : 'update';
  logAudit(req, actionName, 'certificate', id, req.body);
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
  const createdLib = db.prepare('SELECT * FROM digital_library WHERE id = ?').get(info.lastInsertRowid) as any;
  publishSiteUpdate({
    sourceKey: `library:${createdLib.id}`,
    updateType: 'library',
    badgeAr: 'إصدار جديد بالمكتبة',
    titleAr: createdLib.title_ar,
    titleEn: createdLib.title_en || '',
    summaryAr: createdLib.description_ar || '',
    summaryEn: createdLib.description_en || '',
    imageUrl: createdLib.cover_image || '',
    targetUrl: `/library/${createdLib.id}`,
    isPublished: Number(createdLib.is_published ?? 1) === 1,
    notifySubscribers: Number(createdLib.is_published ?? 1) === 1,
    triggeredBy: req.user?.email || 'auto_library_create'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('library');
  res.json(createdLib);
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
  const updatedLib = db.prepare('SELECT * FROM digital_library WHERE id = ?').get(id) as any;
  publishSiteUpdate({
    sourceKey: `library:${id}`,
    updateType: 'library',
    badgeAr: 'تحديث المكتبة الرقمية',
    titleAr: updatedLib.title_ar,
    titleEn: updatedLib.title_en || '',
    summaryAr: updatedLib.description_ar || '',
    summaryEn: updatedLib.description_en || '',
    imageUrl: updatedLib.cover_image || '',
    targetUrl: `/library/${id}`,
    isPublished: Number(updatedLib.is_published ?? 1) === 1,
    notifySubscribers: Number(existing.is_published ?? 0) === 0 && Number(updatedLib.is_published ?? 0) === 1,
    triggeredBy: req.user?.email || 'auto_library_publish'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('library');
  res.json(updatedLib);
});

router.delete('/library/:id', requirePermission('library'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM digital_library WHERE id = ?').run(id);
  removeSiteUpdateBySource(`library:${id}`);
  logAudit(req, 'delete', 'digital_library', id);
  syncPublicSeoFiles();
  broadcastLiveSync('library');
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
  const body = req.body || {};
  const prevVol = (db.prepare("SELECT value FROM settings WHERE key = 'volunteering_open'").get() as { value?: string } | undefined)?.value;
  const prevJoin = (db.prepare("SELECT value FROM settings WHERE key = 'join_open'").get() as { value?: string } | undefined)?.value;

  const entries = Object.entries(body);
  const upsert = db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))");
  const tx = db.transaction(() => {
    for (const [k, v] of entries) {
      upsert.run(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  });
  tx();

  const nextVol = body.volunteering_open !== undefined ? String(body.volunteering_open) : prevVol;
  const nextJoin = body.join_open !== undefined ? String(body.join_open) : prevJoin;
  if ((body.volunteering_open !== undefined && nextVol === '1' && prevVol !== '1') || (body.join_open !== undefined && nextJoin === '1' && prevJoin !== '1')) {
    publishSiteUpdate({
      sourceKey: `volunteering:open:${new Date().toISOString().slice(0, 10)}`,
      updateType: 'volunteering',
      badgeAr: 'فتح باب التطوع والعضوية',
      titleAr: 'فتح باب التطوع والانضمام إلى لجان مبادرة جيل رقمي آمن',
      summaryAr: 'يمكنكم الآن التقديم الإلكتروني للانضمام إلى اللجان التخصصية وفرق العمل عبر بوابة العضوية والتطوع.',
      targetUrl: '/join',
      isPublished: true,
      notifySubscribers: true,
      triggeredBy: req.user?.email || 'auto_volunteering_open'
    });
  }

  logAudit(req, 'update_settings', 'settings', 'global', { keys: entries.map(([k]) => k) });
  syncPublicSeoFiles();
  broadcastLiveSync('settings');
  res.json({ success: true });
});

// ==================== USERS & RBAC ADMINS ====================
router.get('/admins', requirePermission('admins'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT u.id as user_id, u.name, u.email, u.status, u.created_at, a.id as admin_id, a.role as admin_role, a.title_ar, a.permissions_json
       FROM admins a JOIN users u ON u.id = a.user_id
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
  const { name, email, password, admin_role, title_ar, permissions } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) {
    res.status(400).json({ error: 'البريد الإلكتروني مطلوب' });
    return;
  }
  const roleKey = ROLE_PERMISSIONS[admin_role] ? admin_role : 'content_editor';
  if (roleKey === 'super_admin' && req.user?.adminRole !== 'super_admin') {
    res.status(403).json({ error: 'تعيين مدير عام مسموح للمدير العام فقط' });
    return;
  }

  let initialPerms = ROLE_PERMISSIONS[roleKey];
  if (Array.isArray(permissions) && req.user?.adminRole === 'super_admin') {
    initialPerms = permissions.filter((p) => typeof p === 'string');
  } else if (req.user?.adminRole !== 'super_admin') {
    // Non-super-admin cannot grant admin management permissions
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
    db.prepare('INSERT INTO admins (user_id, role, permissions_json, title_ar) VALUES (?, ?, ?, ?)').run(
      existing.id,
      roleKey,
      JSON.stringify(initialPerms),
      title_ar || roleKey
    );
    logAudit(req, 'promote_admin', 'admin', existing.id, { email: normalizedEmail, role: roleKey });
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
  db.prepare('INSERT INTO admins (user_id, role, permissions_json, title_ar) VALUES (?, ?, ?, ?)').run(
    u.lastInsertRowid,
    roleKey,
    JSON.stringify(initialPerms),
    title_ar || roleKey
  );
  logAudit(req, 'create_admin', 'admin', u.lastInsertRowid, { email: normalizedEmail, role: roleKey });
  res.json({ success: true, user_id: u.lastInsertRowid });
});

router.patch('/admins/:userId', requirePermission('admins:edit'), (req: AuthedRequest, res: Response) => {
  const userId = Number(req.params.userId);
  const targetAdmin = db.prepare('SELECT role FROM admins WHERE user_id = ?').get(userId) as { role: string } | undefined;
  const { admin_role, status, title_ar, password, name, email } = req.body;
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
  if (admin_role && ROLE_PERMISSIONS[admin_role]) {
    let nextPerms = ROLE_PERMISSIONS[admin_role];
    if (req.user?.adminRole !== 'super_admin') {
      nextPerms = nextPerms.filter((p) => !p.startsWith('admins'));
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(admin_role, userId);
    db.prepare('UPDATE admins SET role = ?, permissions_json = ?, title_ar = COALESCE(?, title_ar) WHERE user_id = ?').run(
      admin_role,
      JSON.stringify(nextPerms),
      title_ar ?? null,
      userId
    );
  }
  if (status) {
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, userId);
  }
  if (password && String(password).length >= 8) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(password), 12), userId);
  }
  logAudit(req, 'update_admin', 'admin', userId, { admin_role, status, email });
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

// ==================== ADMIN NOTIFICATIONS (RBAC SCOPED) ====================
function getAllowedNotificationRefTypes(req: AuthedRequest): string[] | null {
  if (!req.user?.adminRole) return [];
  const perms = req.user.permissions || [];
  if (req.user.adminRole === 'super_admin' || perms.includes('*')) return null;

  const allowed: string[] = [];
  if (perms.includes('applications') || perms.includes('applications:read')) {
    allowed.push('application');
  }
  if (perms.includes('contacts') || perms.includes('contacts:read')) {
    allowed.push('contact_message', 'partnership_request', 'volunteer_request', 'cooperation_request');
  }
  return allowed;
}

router.get('/notifications', (req: AuthedRequest, res: Response) => {
  if (!req.user?.adminRole) {
    res.status(403).json({ error: 'ممنوع' });
    return;
  }
  const allowedRefs = getAllowedNotificationRefTypes(req);
  if (allowedRefs !== null && allowedRefs.length === 0) {
    res.json({ items: [], unreadCount: 0 });
    return;
  }

  let rows: any[];
  if (allowedRefs === null) {
    rows = db
      .prepare(
        `SELECT * FROM notifications
         WHERE target_role IN ('membership_manager', 'contacts_manager', 'admin_inbox')
            OR ref_type IN ('application', 'contact_message', 'partnership_request', 'volunteer_request', 'cooperation_request')
         ORDER BY id DESC LIMIT 40`
      )
      .all();
  } else {
    const placeholders = allowedRefs.map(() => '?').join(',');
    rows = db
      .prepare(`SELECT * FROM notifications WHERE ref_type IN (${placeholders}) ORDER BY id DESC LIMIT 40`)
      .all(...allowedRefs);
  }
  const unreadCount = rows.filter((r) => Number(r.is_read) === 0).length;
  res.json({ items: rows, unreadCount });
});

router.patch('/notifications/:id/read', (req: AuthedRequest, res: Response) => {
  if (!req.user?.adminRole) {
    res.status(403).json({ error: 'ممنوع' });
    return;
  }
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) as any;
  if (!row) {
    res.status(404).json({ error: 'الإشعار غير موجود' });
    return;
  }
  const allowedRefs = getAllowedNotificationRefTypes(req);
  if (allowedRefs !== null && !allowedRefs.includes(String(row.ref_type || ''))) {
    res.status(403).json({ error: 'ليس لديك صلاحية لهذا الإشعار' });
    return;
  }
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
  res.json({ success: true });
});

router.post('/notifications/read-all', (req: AuthedRequest, res: Response) => {
  if (!req.user?.adminRole) {
    res.status(403).json({ error: 'ممنوع' });
    return;
  }
  const allowedRefs = getAllowedNotificationRefTypes(req);
  if (allowedRefs === null) {
    db.prepare(
      `UPDATE notifications SET is_read = 1
       WHERE target_role IN ('membership_manager', 'contacts_manager', 'admin_inbox')
          OR ref_type IN ('application', 'contact_message', 'partnership_request', 'volunteer_request', 'cooperation_request')`
    ).run();
  } else if (allowedRefs.length > 0) {
    const placeholders = allowedRefs.map(() => '?').join(',');
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE ref_type IN (${placeholders})`).run(...allowedRefs);
  }
  res.json({ success: true });
});

// ==================== LIVE UPDATES, ANNOUNCEMENTS & WHATSAPP CLOUD API ====================
router.get('/updates', requireAnyPermission(['news', 'settings', 'dashboard']), (_req: AuthedRequest, res: Response) => {
  const items = db.prepare('SELECT * FROM site_updates ORDER BY published_at DESC, id DESC LIMIT 60').all();
  const logs = db
    .prepare(
      `SELECT l.*, u.title_ar as update_title
       FROM whatsapp_dispatch_logs l
       LEFT JOIN site_updates u ON u.id = l.update_id
       ORDER BY l.id DESC LIMIT 20`
    )
    .all();
  res.json({ items, logs, whatsappStatus: getWhatsappCloudStatus() });
});

router.post('/updates', requireAnyPermission(['news', 'settings']), async (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const titleAr = String(b.title_ar || '').trim();
  if (!titleAr) {
    res.status(400).json({ error: 'عنوان التحديث أو الإعلان مطلوب' });
    return;
  }
  const allowedTypes: SiteUpdateType[] = [
    'announcement',
    'achievement',
    'volunteering',
    'news',
    'event',
    'training',
    'partner',
    'committee',
    'library'
  ];
  const updateType: SiteUpdateType = allowedTypes.includes(b.update_type) ? b.update_type : 'announcement';
  const sourceKey = `manual:${updateType}:${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;

  const created = publishSiteUpdate({
    sourceKey,
    updateType,
    badgeAr: String(b.badge_ar || '').trim() || undefined,
    titleAr,
    titleEn: String(b.title_en || ''),
    summaryAr: String(b.summary_ar || ''),
    summaryEn: String(b.summary_en || ''),
    imageUrl: String(b.image_url || ''),
    targetUrl: String(b.target_url || '/news-and-events'),
    isPublished: b.is_published !== false,
    notifySubscribers: b.is_published !== false,
    triggeredBy: req.user?.email || 'manual_announcement'
  });

  let whatsappDispatch: any = null;
  if (b.send_whatsapp && created?.id) {
    whatsappDispatch = await dispatchUpdateToWhatsappSubscribers({
      updateId: Number(created.id),
      actorEmail: req.user?.email || 'admin'
    });
  }

  logAudit(req, 'create', 'site_update', created?.id || sourceKey, { updateType, titleAr });
  res.status(201).json({ item: created, whatsappDispatch });
});

router.patch('/updates/:id', requireAnyPermission(['news', 'settings']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM site_updates WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'التحديث غير موجود' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE site_updates
     SET title_ar = ?, title_en = ?, summary_ar = ?, summary_en = ?, badge_ar = ?, image_url = ?, target_url = ?, is_published = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.summary_ar ?? existing.summary_ar,
    b.summary_en ?? existing.summary_en,
    b.badge_ar ?? existing.badge_ar,
    b.image_url ?? existing.image_url,
    b.target_url ?? existing.target_url,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    id
  );
  broadcastLiveSync('updates');
  logAudit(req, 'update', 'site_update', id);
  res.json(db.prepare('SELECT * FROM site_updates WHERE id = ?').get(id));
});

router.delete('/updates/:id', requireAnyPermission(['news', 'settings']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM site_updates WHERE id = ?').run(id);
  broadcastLiveSync('updates');
  logAudit(req, 'delete', 'site_update', id);
  res.json({ success: true });
});

router.get('/whatsapp/status', requireAnyPermission(['news', 'settings', 'contacts']), (_req: AuthedRequest, res: Response) => {
  const status = getWhatsappCloudStatus();
  const activeSubscribersCount = (db.prepare('SELECT COUNT(*) as c FROM whatsapp_subscribers WHERE is_active = 1 AND consent_given = 1').get() as { c: number }).c;
  const totalSubscribersCount = (db.prepare('SELECT COUNT(*) as c FROM whatsapp_subscribers').get() as { c: number }).c;
  const logs = db
    .prepare(
      `SELECT l.*, u.title_ar as update_title
       FROM whatsapp_dispatch_logs l
       LEFT JOIN site_updates u ON u.id = l.update_id
       ORDER BY l.id DESC LIMIT 20`
    )
    .all();
  res.json({ status, activeSubscribersCount, totalSubscribersCount, logs });
});

router.get('/whatsapp/subscribers', requireAnyPermission(['contacts', 'settings']), (_req: AuthedRequest, res: Response) => {
  const items = db.prepare('SELECT id, full_name, phone, consent_source, is_active, created_at FROM whatsapp_subscribers ORDER BY id DESC LIMIT 100').all();
  res.json(items);
});

router.post('/updates/:id/send-whatsapp', requireAnyPermission(['news', 'settings']), async (req: AuthedRequest, res: Response) => {
  const updateId = Number(req.params.id);
  const result = await dispatchUpdateToWhatsappSubscribers({
    updateId,
    actorEmail: req.user?.email || 'admin'
  });
  logAudit(req, 'whatsapp_dispatch', 'site_update', updateId, result);
  res.json(result);
});

// ==================== EMAIL NEWSLETTER & BREVO PUBLISHING SYSTEM ====================
router.get('/newsletter/overview', requireAnyPermission(['news', 'contacts', 'settings', 'dashboard']), async (req: AuthedRequest, res: Response) => {
  const includeBrevoLive = req.query.live !== '0';
  res.json(await getAdminNewsletterOverview({ includeBrevoLive }));
});

router.get('/newsletter/smtp-status', requireAnyPermission(['news', 'contacts', 'settings', 'dashboard']), (_req: AuthedRequest, res: Response) => {
  res.json(getGmailSmtpStatusSnapshot());
});

router.post('/newsletter/smtp-verify', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  try {
    const result = await verifyGmailSmtpConnection();
    logAudit(req, 'verify_gmail_smtp', 'newsletter_settings', 'smtp.gmail.com', {
      ok: result.ok,
      errorCode: result.errorCode || ''
    });
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err: any) {
    console.error('SMTP verify route error:', err);
    res.status(500).json({ ok: false, message: 'تعذر إجراء اختبار الاتصال بخادم Gmail SMTP.' });
  }
});

router.get('/newsletter/resend-status', requireAnyPermission(['news', 'contacts', 'settings', 'dashboard']), async (_req: AuthedRequest, res: Response) => {
  res.json(await getResendStatusSnapshot());
});

router.get('/newsletter/brevo-status', requireAnyPermission(['news', 'contacts', 'settings', 'dashboard']), async (_req: AuthedRequest, res: Response) => {
  res.json(await getBrevoStatusSnapshot());
});

router.get('/newsletter/lists', requireAnyPermission(['news', 'contacts', 'settings']), (_req: AuthedRequest, res: Response) => {
  res.json(getAdminNewsletterLists());
});

router.post('/newsletter/lists', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const result = await createNewsletterList({
    nameAr: String(req.body?.name_ar || ''),
    nameEn: String(req.body?.name_en || ''),
    descriptionAr: String(req.body?.description_ar || ''),
    slug: String(req.body?.slug || ''),
    isPublic: req.body?.is_public !== false && req.body?.is_public !== 0
  });
  if (result.ok) {
    logAudit(req, 'create_newsletter_list', 'newsletter_list', (result.list as any)?.id || '', { name_ar: req.body?.name_ar });
  }
  res.status(result.statusCode).json(result);
});

router.patch('/newsletter/lists/:id', requireAnyPermission(['news', 'contacts', 'settings']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const result = updateNewsletterList(id, {
    nameAr: req.body?.name_ar,
    nameEn: req.body?.name_en,
    descriptionAr: req.body?.description_ar,
    isPublic: typeof req.body?.is_public === 'boolean' ? req.body.is_public : undefined,
    isActive: typeof req.body?.is_active === 'boolean' ? req.body.is_active : undefined
  });
  if (result.ok) {
    logAudit(req, 'update_newsletter_list', 'newsletter_list', id);
  }
  res.status(result.statusCode).json(result);
});

router.delete('/newsletter/lists/:id', requireAnyPermission(['news', 'contacts', 'settings']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const result = deleteNewsletterList(id);
  if (result.ok) {
    logAudit(req, 'delete_newsletter_list', 'newsletter_list', id);
  }
  res.status(result.statusCode).json(result);
});

router.post('/newsletter/lists/sync', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const result = await syncBrevoListsWithDb();
  logAudit(req, 'sync_brevo_lists', 'newsletter_list', 'all', { ok: result.ok, syncedCount: result.syncedCount });
  res.status(result.ok ? 200 : 400).json(result);
});

router.get('/newsletter/settings', requireAnyPermission(['news', 'contacts', 'settings']), (_req: AuthedRequest, res: Response) => {
  res.json(getNewsletterSettings());
});

router.patch('/newsletter/settings', requireAnyPermission(['news', 'contacts', 'settings']), (req: AuthedRequest, res: Response) => {
  const updated = updateNewsletterSettings({
    provider:
      req.body?.provider === 'auto' ||
      req.body?.provider === 'gmail_smtp' ||
      req.body?.provider === 'resend' ||
      req.body?.provider === 'brevo'
        ? req.body.provider
        : undefined,
    autoPublishEnabled: typeof req.body?.autoPublishEnabled === 'boolean' ? req.body.autoPublishEnabled : undefined,
    autoNewsEnabled: typeof req.body?.autoNewsEnabled === 'boolean' ? req.body.autoNewsEnabled : undefined,
    autoEventsEnabled: typeof req.body?.autoEventsEnabled === 'boolean' ? req.body.autoEventsEnabled : undefined,
    autoListSlug: typeof req.body?.autoListSlug === 'string' ? req.body.autoListSlug : undefined,
    senderName: typeof req.body?.senderName === 'string' ? req.body.senderName : undefined,
    senderEmail: typeof req.body?.senderEmail === 'string' ? req.body.senderEmail : undefined
  });
  logAudit(req, 'update_newsletter_settings', 'newsletter_settings', 'global', { ...updated });
  res.json(updated);
});

router.post('/newsletter/subscribers', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const result = await addAdminSubscriber({
    email: String(req.body?.email || ''),
    fullName: String(req.body?.full_name || ''),
    listSlugs: req.body?.list_slugs,
    status: req.body?.status
  });
  if (result.ok) {
    logAudit(req, 'add_newsletter_subscriber', 'newsletter_subscriber', (result.subscriber as any)?.id || '', { email: req.body?.email });
  }
  res.status(result.statusCode).json(result);
});

router.post('/newsletter/subscribers/sync', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const result = await syncAllSubscribersToBrevo();
  logAudit(req, 'sync_brevo_subscribers', 'newsletter_subscriber', 'all', result);
  res.status(result.ok ? 200 : 400).json(result);
});

router.patch('/newsletter/subscribers/:id', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const result = await updateAdminSubscriber(id, {
    fullName: typeof req.body?.full_name === 'string' ? req.body.full_name : undefined,
    status: typeof req.body?.status === 'string' ? req.body.status : undefined,
    listSlugs: req.body?.list_slugs
  });
  if (result.ok) {
    logAudit(req, 'update_newsletter_subscriber', 'newsletter_subscriber', id, { status: req.body?.status });
    res.json(result.subscriber);
    return;
  }
  res.status(result.statusCode).json({ error: result.error });
});

router.delete('/newsletter/subscribers/:id', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const result = await deleteAdminSubscriber(id);
  if (result.ok) {
    logAudit(req, 'delete_newsletter_subscriber', 'newsletter_subscriber', id, { email: result.email });
    res.json({ success: true });
    return;
  }
  res.status(result.statusCode).json({ error: result.error });
});

router.post('/newsletter/preview-render', requireAnyPermission(['news', 'contacts', 'settings']), (req: AuthedRequest, res: Response) => {
  const doc = previewManualCampaignHtml({
    subject: String(req.body?.subject || ''),
    previewText: String(req.body?.preview_text || ''),
    htmlContent: String(req.body?.html_content || ''),
    bannerImageUrl: String(req.body?.image_url || ''),
    ctaText: String(req.body?.cta_text || ''),
    ctaUrl: String(req.body?.cta_url || ''),
    includeLogo: req.body?.include_logo !== false
  });
  res.json({ ok: true, ...doc });
});

router.post('/newsletter/campaigns', requireAnyPermission(['news', 'contacts', 'settings']), (req: AuthedRequest, res: Response) => {
  const result = saveManualCampaignDraft({
    id: req.body?.id ? Number(req.body.id) : undefined,
    titleAr: String(req.body?.title_ar || req.body?.subject || ''),
    subject: String(req.body?.subject || ''),
    previewText: String(req.body?.preview_text || ''),
    htmlContent: String(req.body?.html_content || ''),
    bannerImageUrl: String(req.body?.image_url || ''),
    ctaText: String(req.body?.cta_text || ''),
    ctaUrl: String(req.body?.cta_url || ''),
    listSlugs: req.body?.list_slugs,
    scheduledAt: String(req.body?.scheduled_at || ''),
    actorEmail: req.user?.email || 'admin'
  });
  if (result.ok) {
    logAudit(req, 'save_newsletter_campaign', 'newsletter_campaign', (result.campaign as any)?.id || '', { subject: req.body?.subject });
  }
  res.status(result.statusCode).json(result);
});

router.post('/newsletter/campaigns/send-test', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const rawProv = String(req.body?.provider || '').trim().toLowerCase();
  const forceProvider =
    rawProv === 'gmail_smtp' || rawProv === 'resend' || rawProv === 'brevo'
      ? (rawProv as 'gmail_smtp' | 'resend' | 'brevo')
      : undefined;
  const result = await sendManualCampaignTest({
    recipientEmail: String(req.body?.recipient_email || req.user?.email || ''),
    subject: String(req.body?.subject || ''),
    previewText: String(req.body?.preview_text || ''),
    htmlContent: String(req.body?.html_content || ''),
    bannerImageUrl: String(req.body?.image_url || ''),
    ctaText: String(req.body?.cta_text || ''),
    ctaUrl: String(req.body?.cta_url || ''),
    forceProvider
  });
  logAudit(req, 'send_test_campaign_email', 'newsletter', req.body?.recipient_email || '', { ok: result.ok, provider: result.provider });
  res.status(result.statusCode).json(result);
});

router.post('/newsletter/campaigns/:id/send', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const campaignId = Number(req.params.id);
  const result = await dispatchManualCampaign({
    campaignId,
    confirmed: req.body?.confirmed === true,
    scheduledAt: typeof req.body?.scheduled_at === 'string' ? req.body.scheduled_at : undefined,
    actorEmail: req.user?.email || 'admin'
  });
  logAudit(req, 'dispatch_newsletter_campaign', 'newsletter_campaign', campaignId, { ok: result.ok, scheduled: (result as any).scheduled });
  res.status(result.statusCode).json(result);
});

router.post('/newsletter/campaigns/:id/sync-stats', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const campaignId = Number(req.params.id);
  const result = await syncCampaignDeliveryStats(campaignId);
  res.status(result.statusCode).json(result);
});

router.delete('/newsletter/campaigns/:id', requireAnyPermission(['news', 'contacts', 'settings']), (req: AuthedRequest, res: Response) => {
  const campaignId = Number(req.params.id);
  const result = deleteManualCampaign(campaignId);
  if (result.ok) {
    logAudit(req, 'delete_newsletter_campaign', 'newsletter_campaign', campaignId);
  }
  res.status(result.statusCode).json(result);
});

router.post('/newsletter/retry-failed', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  const campaignId = req.body?.campaign_id ? Number(req.body.campaign_id) : undefined;
  const deliveryId = req.body?.delivery_id ? Number(req.body.delivery_id) : undefined;
  const result = await retryFailedNewsletterDeliveries({ campaignId, deliveryId });
  logAudit(req, 'retry_failed_newsletter', 'newsletter', campaignId || deliveryId || 'all', result);
  res.json(result);
});

router.post('/newsletter/test-news', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  try {
    const rawProv = String(req.body?.provider || '').trim().toLowerCase();
    const forceProvider =
      rawProv === 'gmail_smtp' || rawProv === 'resend' || rawProv === 'brevo'
        ? (rawProv as 'gmail_smtp' | 'resend' | 'brevo')
        : undefined;
    const result = await sendTestNewsPreviewEmail({
      newsId: req.body?.news_id ? Number(req.body.news_id) : undefined,
      titleAr: typeof req.body?.title_ar === 'string' ? req.body.title_ar : undefined,
      summaryAr: typeof req.body?.summary_ar === 'string' ? req.body.summary_ar : undefined,
      imageUrl: typeof req.body?.image_url === 'string' ? req.body.image_url : undefined,
      targetPathOrUrl: typeof req.body?.target_url === 'string' ? req.body.target_url : undefined,
      recipientEmail: String(req.body?.recipient_email || req.user?.email || OFFICIAL_SENDER_EMAIL),
      forceProvider
    });
    logAudit(req, 'send_test_news_preview_email', 'newsletter', req.body?.recipient_email || '', {
      ok: result.ok,
      provider: result.provider,
      messageId: result.messageId
    });
    res.status(result.statusCode).json(result);
  } catch (err: any) {
    console.error('Newsletter test-news error:', err);
    res.status(500).json({ ok: false, error: err?.message || 'تعذر إرسال الخبر التجريبي.' });
  }
});

router.post('/newsletter/test-dispatch', requireAnyPermission(['news', 'contacts', 'settings']), async (req: AuthedRequest, res: Response) => {
  try {
    const rawEmail = req.body?.recipient_email || req.user?.email || OFFICIAL_SENDER_EMAIL;
    const targetEmail = normalizeSubscriberEmail(rawEmail);
    if (!isValidEmailAddress(targetEmail)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح للاختبار' });
      return;
    }
    const rawProv = String(req.body?.provider || '').trim().toLowerCase();
    const forceProvider =
      rawProv === 'gmail_smtp' || rawProv === 'resend' || rawProv === 'brevo'
        ? (rawProv as 'gmail_smtp' | 'resend' | 'brevo')
        : undefined;
    const siteOrigin = resolveSafePublicOrigin(resolveStaticBaseUrl());
    const doc = buildNewsletterConfirmationEmail({
      recipientEmail: targetEmail,
      fullName: req.user?.name || OFFICIAL_SENDER_NAME,
      siteOrigin,
      unsubscribeToken: 'admin-test-preview'
    });
    const outcome = await dispatchNewsletterEmail({
      to: targetEmail,
      subject: `[اختبار الإرسال] ${doc.subject}`,
      html: doc.html,
      text: doc.text,
      category: 'newsletter_test',
      relatedRef: 'admin_test',
      unsubscribeUrl: doc.unsubscribeUrl,
      forceProvider
    });
    logAudit(req, 'test_newsletter_email', 'newsletter', targetEmail, { sent: outcome.sent, provider: outcome.provider });
    res.status(outcome.sent ? 200 : 400).json({
      ok: outcome.sent,
      provider: outcome.provider,
      deliveryStatus: outcome.deliveryStatus,
      messageId: outcome.messageId,
      message: outcome.sent
        ? `تم إرسال رسالة الاختبار بنجاح إلى ${targetEmail} عبر (${outcome.provider}) ✓`
        : outcome.errorMessage || 'تعذر إرسال رسالة الاختبار؛ تحقق من إعدادات البريد في الخادم.'
    });
  } catch (err: any) {
    console.error('Newsletter test-dispatch error:', err);
    res.status(500).json({ ok: false, error: err?.message || 'تعذر إرسال رسالة الاختبار.' });
  }
});

// ==================== AUDIT LOGS ====================
router.get('/audit-logs', requirePermission('audit'), (_req: AuthedRequest, res: Response) => {
  res.json(db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200').all());
});

// ==================== WORKSPACE STATUS & SNAPSHOT SYNC ====================
const SNAPSHOT_CONTENT_TABLES = [
  'settings',
  'brand_logos',
  'committees',
  'leadership',
  'committee_members',
  'news',
  'events',
  'trainings',
  'projects',
  'partners',
  'albums',
  'gallery',
  'digital_library',
  'join_questions',
  'card_designs',
  'card_logos',
  'certificates'
] as const;

const SNAPSHOT_MEMBER_TABLES = ['members', 'membership_cards'] as const;

router.get('/workspace-status', requireAnyPermission(['dashboard', 'settings']), (req: AuthedRequest, res: Response) => {
  const lastAudit = db.prepare('SELECT action, entity_type, admin_email, created_at FROM audit_logs ORDER BY id DESC LIMIT 1').get() || null;
  const auditCount = (db.prepare('SELECT COUNT(*) as c FROM audit_logs').get() as { c: number }).c;
  const counts = {
    members: (db.prepare('SELECT COUNT(*) as c FROM members').get() as { c: number }).c,
    applications: (db.prepare('SELECT COUNT(*) as c FROM membership_applications').get() as { c: number }).c,
    leadership: (db.prepare('SELECT COUNT(*) as c FROM leadership').get() as { c: number }).c,
    committees: (db.prepare('SELECT COUNT(*) as c FROM committees').get() as { c: number }).c,
    news: (db.prepare('SELECT COUNT(*) as c FROM news').get() as { c: number }).c,
    events: (db.prepare('SELECT COUNT(*) as c FROM events').get() as { c: number }).c,
    trainings: (db.prepare('SELECT COUNT(*) as c FROM trainings').get() as { c: number }).c,
    projects: (db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number }).c,
    partners: (db.prepare('SELECT COUNT(*) as c FROM partners').get() as { c: number }).c,
    certificates: (db.prepare('SELECT COUNT(*) as c FROM certificates').get() as { c: number }).c,
    brandLogos: (db.prepare('SELECT COUNT(*) as c FROM brand_logos').get() as { c: number }).c,
    settings: (db.prepare('SELECT COUNT(*) as c FROM settings').get() as { c: number }).c
  };
  res.json({
    host: req.get('host') || '',
    auditCount,
    lastAudit,
    counts
  });
});

router.get('/workspace-snapshot', requirePermission('settings'), (req: AuthedRequest, res: Response) => {
  const includeFiles = req.query.includeFiles !== '0';
  const includeMembers = req.query.includeMembers !== '0';
  const tables: Record<string, any[]> = {};

  for (const tbl of SNAPSHOT_CONTENT_TABLES) {
    tables[tbl] = db.prepare(`SELECT * FROM ${tbl}`).all();
  }
  if (includeMembers) {
    for (const tbl of SNAPSHOT_MEMBER_TABLES) {
      tables[tbl] = db.prepare(`SELECT * FROM ${tbl}`).all();
    }
  }

  const uploaded_files: { relPath: string; base64: string }[] = [];
  if (includeFiles) {
    const allowedFolders = ['images', 'logos', 'avatars', 'documents', 'media'];
    let totalBytes = 0;
    const MAX_TOTAL_BYTES = 15 * 1024 * 1024;
    for (const folder of allowedFolders) {
      const dir = path.resolve(process.cwd(), 'uploads', folder);
      if (!fs.existsSync(dir)) continue;
      for (const fileName of fs.readdirSync(dir)) {
        const fullPath = path.join(dir, fileName);
        try {
          const stat = fs.statSync(fullPath);
          if (!stat.isFile() || stat.size > 3 * 1024 * 1024) continue;
          if (totalBytes + stat.size > MAX_TOTAL_BYTES) break;
          totalBytes += stat.size;
          uploaded_files.push({
            relPath: `/uploads/${folder}/${fileName}`,
            base64: fs.readFileSync(fullPath).toString('base64')
          });
        } catch {
          // ignore unreadable file
        }
      }
    }
  }

  res.json({
    version: 1,
    exported_at: new Date().toISOString(),
    source_host: req.get('host') || '',
    tables,
    uploaded_files
  });
});

router.post('/workspace-snapshot/import', requirePermission('settings'), (req: AuthedRequest, res: Response) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || !body.tables || typeof body.tables !== 'object') {
    res.status(400).json({ error: 'صيغة ملف النسخة الاحتياطية غير صالحة' });
    return;
  }

  const allowedFolders = new Set(['images', 'logos', 'avatars', 'documents', 'media']);
  let restoredFiles = 0;
  if (Array.isArray(body.uploaded_files)) {
    for (const f of body.uploaded_files) {
      if (!f || typeof f.relPath !== 'string' || typeof f.base64 !== 'string') continue;
      const parts = f.relPath.replace(/^\/+/, '').split('/');
      if (parts.length !== 3 || parts[0] !== 'uploads' || !allowedFolders.has(parts[1])) continue;
      const safeName = path.basename(parts[2]).replace(/[^a-zA-Z0-9._-]/g, '_');
      if (!safeName || safeName === '.' || safeName === '..') continue;
      const targetDir = path.resolve(process.cwd(), 'uploads', parts[1]);
      if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, safeName), Buffer.from(f.base64, 'base64'));
      restoredFiles++;
    }
  }

  const importedTables: string[] = [];
  const allAllowedTables = [...SNAPSHOT_CONTENT_TABLES, ...SNAPSHOT_MEMBER_TABLES];
  const validUserIds = new Set<number>(
    (db.prepare('SELECT id FROM users').all() as { id: number }[]).map((u) => Number(u.id))
  );

  db.pragma('foreign_keys = OFF');
  try {
    const tx = db.transaction(() => {
      for (const tbl of allAllowedTables) {
        const rows = body.tables[tbl];
        if (!Array.isArray(rows)) continue;

        if (tbl === 'settings') {
          const upsert = db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))");
          for (const r of rows) {
            if (r && typeof r.key === 'string') {
              upsert.run(r.key, String(r.value ?? ''));
            }
          }
          importedTables.push(tbl);
          continue;
        }

        const tableCols = (db.prepare(`PRAGMA table_info(${tbl})`).all() as { name: string }[]).map((c) => c.name);
        if (tableCols.length === 0) continue;

        db.prepare(`DELETE FROM ${tbl}`).run();
        for (const r of rows) {
          if (!r || typeof r !== 'object') continue;
          const cols = tableCols.filter((c) => Object.prototype.hasOwnProperty.call(r, c));
          if (cols.length === 0) continue;
          const placeholders = cols.map(() => '?').join(', ');
          const values = cols.map((c) => {
            if ((tbl === 'members' || tbl === 'committee_members') && c === 'user_id' && r[c] != null) {
              return validUserIds.has(Number(r[c])) ? Number(r[c]) : null;
            }
            return r[c];
          });
          db.prepare(`INSERT OR REPLACE INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})`).run(...values);
        }
        importedTables.push(tbl);
      }
    });
    tx();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  logAudit(req, 'import_workspace_snapshot', 'system', 'snapshot', {
    source_host: body.source_host || '',
    importedTables,
    restoredFiles
  });
  syncPublicSeoFiles();
  res.json({ success: true, importedTables, restoredFiles });
});

// ==================== EXTERNAL LIVE SYNC & FIRESTORE CLOUD VAULT RECOVERY ====================
router.get('/sync/external-status', requireAnyPermission(['dashboard', 'settings']), (_req: AuthedRequest, res: Response) => {
  res.json(getSyncStatus());
});

router.post('/sync/pull-external-public', requireAnyPermission(['dashboard', 'settings']), async (req: AuthedRequest, res: Response) => {
  const mergeUpdates = req.body?.mergeUpdates !== false;
  const summary = await pullExternalPublicContent(mergeUpdates);
  const status = getSyncStatus();
  if (!summary.ok) {
    res.status(502).json({
      ...summary,
      status,
      message: summary.error || 'تعذر الاتصال بالموقع الخارجي حاليًا'
    });
    return;
  }
  if (summary.added > 0 || summary.updated > 0) {
    syncPublicSeoFiles();
  }
  res.json({
    ...summary,
    status,
    message:
      summary.added > 0 || summary.updated > 0
        ? `تمت مزامنة الموقع الخارجي بنجاح (+${summary.added} جديد، ${summary.updated} محدث) ✓`
        : 'المعاينة محدثة بالكامل ومتطابقة مع الموقع الخارجي ✓'
  });
});

router.get('/recovery/snapshot', requireAnyPermission(['dashboard', 'settings']), (_req: AuthedRequest, res: Response) => {
  const committees = db.prepare('SELECT * FROM committees ORDER BY sort_order ASC, id ASC LIMIT 500').all();
  const members = db
    .prepare(
      `SELECT m.*, c.name_ar as committee_name
       FROM members m
       LEFT JOIN committees c ON c.id = m.committee_id
       ORDER BY m.id ASC LIMIT 500`
    )
    .all();
  const cards = db
    .prepare(
      `SELECT mc.*, m.member_number
       FROM membership_cards mc
       LEFT JOIN members m ON m.id = mc.member_id
       ORDER BY mc.id ASC LIMIT 500`
    )
    .all();
  const applications = db.prepare('SELECT * FROM membership_applications ORDER BY id DESC LIMIT 500').all();
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 500').all();
  const siteContent = readAllSiteContentSnapshot();

  res.json({
    committees,
    members,
    cards,
    applications,
    auditLogs,
    siteContent
  });
});

router.post('/recovery/hydrate', requireAnyPermission(['dashboard', 'settings', 'applications', 'members']), (req: AuthedRequest, res: Response) => {
  const body = req.body || {};
  const mergeUpdates = Boolean(body.mergeUpdates);
  const incomingCommittees: any[] = Array.isArray(body.committees) ? body.committees : [];
  const incomingMembers: any[] = Array.isArray(body.members) ? body.members : [];
  const incomingCards: any[] = Array.isArray(body.cards) ? body.cards : [];
  const incomingApps: any[] = Array.isArray(body.applications) ? body.applications : [];
  const incomingInbox: any[] = Array.isArray(body.inboxSubmissions) ? body.inboxSubmissions : [];
  const incomingSiteContent: Record<string, unknown> =
    body.siteContent && typeof body.siteContent === 'object' ? body.siteContent : {};

  let restoredCommittees = 0;
  let restoredMembers = 0;
  let restoredCards = 0;
  let restoredApps = 0;
  let restoredContent = 0;
  let updatedRecords = 0;
  const newlyHydratedNotifs: Array<{ appNumber: string; fullName: string; committeeName?: string }> = [];

  const runHydrate = db.transaction(() => {
    // 1. Committees
    for (const c of incomingCommittees) {
      const slug = String(c?.slug || '').trim();
      const nameAr = String(c?.nameAr ?? c?.name_ar ?? '').trim();
      if (!slug || !nameAr) continue;
      const existing = db.prepare('SELECT id FROM committees WHERE slug = ? LIMIT 1').get(slug);
      if (!existing) {
        db.prepare(
          `INSERT INTO committees (slug, name_ar, name_en, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          slug,
          nameAr,
          String(c.nameEn ?? c.name_en ?? ''),
          Number(c.sortOrder ?? c.sort_order ?? 0),
          c.isActive === false || c.is_active === 0 ? 0 : 1
        );
        restoredCommittees++;
      }
    }

    // 2. Members (never overwrite founding members 000001-000004)
    for (const m of incomingMembers) {
      const memberNumber = String(m?.memberNumber ?? m?.member_number ?? '').trim();
      const fullName = String(m?.fullName ?? m?.full_name ?? '').trim();
      if (!memberNumber || !fullName) continue;
      const existing = db.prepare('SELECT id FROM members WHERE upper(member_number) = upper(?) LIMIT 1').get(memberNumber) as
        | { id: number }
        | undefined;
      let committeeId: number | null = Number(m.committeeId ?? m.committee_id) || null;
      if (committeeId && !db.prepare('SELECT id FROM committees WHERE id = ?').get(committeeId)) {
        committeeId = null;
      }
      if (!committeeId && (m.committeeName || m.committee_name)) {
        const comRow = db
          .prepare('SELECT id FROM committees WHERE name_ar = ? LIMIT 1')
          .get(String(m.committeeName ?? m.committee_name).trim()) as { id: number } | undefined;
        if (comRow) committeeId = comRow.id;
      }

      if (!existing) {
        db.prepare(
          `INSERT INTO members (
            member_number, full_name, full_name_en, avatar_url, governorate, area,
            phone, whatsapp, email, national_id_number, qualification, university_school,
            major, graduation_year, committee_id, position_title, status, joined_at, expires_at,
            is_certified_trainer, training_specialization, trainer_request_status, trainer_review_notes,
            approved_admin_role, archived_at, archived_by, archive_reason, age
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          memberNumber,
          fullName,
          String(m.fullNameEn ?? m.full_name_en ?? ''),
          String(m.avatarUrl ?? m.avatar_url ?? ''),
          String(m.governorate ?? ''),
          String(m.area ?? ''),
          String(m.phone ?? ''),
          String(m.whatsapp ?? ''),
          String(m.email ?? ''),
          String(m.nationalIdNumber ?? m.national_id_number ?? ''),
          String(m.qualification ?? ''),
          String(m.universitySchool ?? m.university_school ?? ''),
          String(m.major ?? ''),
          String(m.graduationYear ?? m.graduation_year ?? ''),
          committeeId,
          String(m.positionTitle ?? m.position_title ?? 'عضو عامل'),
          String(m.status ?? 'active'),
          String(m.joinedAt ?? m.joined_at ?? new Date().toISOString().slice(0, 10)),
          String(m.expiresAt ?? m.expires_at ?? ''),
          m.wantsTrainingTeam || m.is_certified_trainer ? 1 : 0,
          String(m.trainingSpecialization ?? m.training_specialization ?? ''),
          String(m.trainerRequestStatus ?? m.trainer_request_status ?? 'none'),
          String(m.trainerReviewNotes ?? m.trainer_review_notes ?? ''),
          String(m.approvedAdminRole ?? m.approved_admin_role ?? ''),
          String(m.archivedAt ?? m.archived_at ?? ''),
          String(m.archivedBy ?? m.archived_by ?? ''),
          String(m.archiveReason ?? m.archive_reason ?? ''),
          String(m.age ?? '')
        );
        restoredMembers++;
      } else if (mergeUpdates && !['000001', '000002', '000003', '000004'].includes(memberNumber)) {
        db.prepare(
          `UPDATE members
           SET full_name = ?, full_name_en = ?, governorate = ?, area = ?,
               phone = COALESCE(NULLIF(?, ''), phone), whatsapp = COALESCE(NULLIF(?, ''), whatsapp),
               email = COALESCE(NULLIF(?, ''), email), committee_id = COALESCE(?, committee_id),
               position_title = ?, status = ?, expires_at = ?
           WHERE id = ?`
        ).run(
          fullName,
          String(m.fullNameEn ?? m.full_name_en ?? ''),
          String(m.governorate ?? ''),
          String(m.area ?? ''),
          String(m.phone ?? ''),
          String(m.whatsapp ?? ''),
          String(m.email ?? ''),
          committeeId,
          String(m.positionTitle ?? m.position_title ?? 'عضو عامل'),
          String(m.status ?? 'active'),
          String(m.expiresAt ?? m.expires_at ?? ''),
          existing.id
        );
        updatedRecords++;
      }
    }

    // 3. Cards
    const defaultDesign = db.prepare('SELECT id FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get() as { id: number } | undefined;
    for (const card of incomingCards) {
      const cardNumber = String(card?.cardNumber ?? card?.card_number ?? '').trim();
      const memberNumber = String(card?.memberNumber ?? card?.member_number ?? '').trim();
      if (!cardNumber || !memberNumber) continue;
      const memberRow = db.prepare('SELECT id FROM members WHERE upper(member_number) = upper(?) LIMIT 1').get(memberNumber) as
        | { id: number }
        | undefined;
      if (!memberRow) continue;
      const existingCard = db
        .prepare('SELECT id FROM membership_cards WHERE upper(card_number) = upper(?) OR member_id = ? LIMIT 1')
        .get(cardNumber, memberRow.id) as { id: number } | undefined;
      let designId = Number(card.designId ?? card.design_id) || defaultDesign?.id || 1;
      if (!db.prepare('SELECT id FROM card_designs WHERE id = ?').get(designId)) {
        designId = defaultDesign?.id || 1;
      }

      if (!existingCard) {
        db.prepare(
          `INSERT INTO membership_cards (member_id, card_number, design_id, issue_date, expiry_date, status, qr_token, issued_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          memberRow.id,
          cardNumber,
          designId,
          String(card.issueDate ?? card.issue_date ?? new Date().toISOString().slice(0, 10)),
          String(card.expiryDate ?? card.expiry_date ?? ''),
          String(card.status ?? 'active'),
          String(card.qrToken ?? card.qr_token ?? crypto.randomBytes(12).toString('hex')),
          String(card.issuedBy ?? card.issued_by ?? 'cloud_vault_sync')
        );
        restoredCards++;
      } else if (mergeUpdates && !['000001', '000002', '000003', '000004'].includes(memberNumber)) {
        db.prepare('UPDATE membership_cards SET status = ?, expiry_date = ? WHERE id = ?').run(
          String(card.status ?? 'active'),
          String(card.expiryDate ?? card.expiry_date ?? ''),
          existingCard.id
        );
        updatedRecords++;
      }
    }

    // 4. Applications & Real-Time Public Join Inbox
    const seenAppNumbers = new Set<string>();
    const allAppsToHydrate = [...incomingApps, ...incomingInbox];
    for (const a of allAppsToHydrate) {
      try {
        const appNumber = String(a?.applicationNumber ?? a?.application_number ?? '').trim();
        const fullName = String(a?.fullName ?? a?.full_name ?? '').trim();
        if (!appNumber || !fullName) continue;
        const appKey = appNumber.toUpperCase();
        if (seenAppNumbers.has(appKey)) continue;
        seenAppNumbers.add(appKey);

        const existingApp = db
          .prepare('SELECT id, status FROM membership_applications WHERE upper(application_number) = upper(?) LIMIT 1')
          .get(appNumber) as { id: number; status: string } | undefined;

        let prefComId: number | null = Number(a.preferredCommitteeId ?? a.preferred_committee_id) || null;
        if (prefComId && !db.prepare('SELECT id FROM committees WHERE id = ?').get(prefComId)) {
          prefComId = null;
        }
        if (!prefComId && (a.committeeName || a.committee_name)) {
          const comRow = db
            .prepare('SELECT id FROM committees WHERE name_ar = ? LIMIT 1')
            .get(String(a.committeeName ?? a.committee_name).trim()) as { id: number } | undefined;
          if (comRow) prefComId = comRow.id;
        }
        let assignComId: number | null = Number(a.assignedCommitteeId ?? a.assigned_committee_id) || null;
        if (assignComId && !db.prepare('SELECT id FROM committees WHERE id = ?').get(assignComId)) {
          assignComId = null;
        }

        const rawStatus = String(a.status ?? 'new').trim() || 'new';
        const rawNid = String(a.nationalIdNumber ?? a.national_id_number ?? '').trim();
        const explicitMaskedNid = String(a.nationalIdMasked ?? a.national_id_masked ?? '').trim();
        const isMaskedNid = rawNid.includes('*');
        const safeRawNid = isMaskedNid ? '' : rawNid;
        const safeMaskedNid =
          explicitMaskedNid ||
          (isMaskedNid ? rawNid : rawNid.length === 14 ? `${rawNid.slice(0, 3)}*********${rawNid.slice(-2)}` : '');

        if (!existingApp) {
          // Avoid colliding with idx_membership_apps_active_nid when two applicants share a non-empty raw ID
          let nidForInsert = safeRawNid;
          if (nidForInsert && rawStatus !== 'rejected') {
            const nidTaken = db
              .prepare("SELECT id FROM membership_applications WHERE national_id_number = ? AND COALESCE(is_archived, 0) = 0 AND status != 'rejected' LIMIT 1")
              .get(nidForInsert);
            if (nidTaken) {
              nidForInsert = '';
            }
          }
          db.prepare(
            `INSERT INTO membership_applications (
              application_number, full_name, age, governorate, area, phone, whatsapp, email,
              national_id_number, national_id_masked, qualification, university_school, major, graduation_year,
              preferred_committee_id, assigned_committee_id, experiences, skills, reason, availability,
              self_intro, initiative_impression, learning_goals, can_commit,
              prev_entity_experience, conflict_handling, unique_strength, inquiries,
              is_certified_trainer, training_specialization, trainer_request_status, trainer_review_notes,
              desired_admin_role, status, admin_notes, reviewed_by, reviewed_at,
              is_archived, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            appNumber,
            fullName,
            String(a.age ?? ''),
            String(a.governorate ?? ''),
            String(a.area ?? ''),
            String(a.phone ?? ''),
            String(a.whatsapp ?? ''),
            String(a.email ?? ''),
            nidForInsert,
            safeMaskedNid,
            String(a.qualification ?? ''),
            String(a.universitySchool ?? a.university_school ?? ''),
            String(a.major ?? ''),
            String(a.graduationYear ?? a.graduation_year ?? ''),
            prefComId,
            assignComId,
            String(a.experiences ?? ''),
            String(a.skills ?? ''),
            String(a.reason ?? ''),
            String(a.availability ?? ''),
            String(a.aboutYourself ?? a.self_intro ?? ''),
            String(a.aboutInitiative ?? a.initiative_impression ?? ''),
            String(a.learningGoals ?? a.learning_goals ?? ''),
            String(a.commitmentLevel ?? a.can_commit ?? 'نعم'),
            String(a.previousInitiatives ?? a.prev_entity_experience ?? ''),
            String(a.conflictHandling ?? a.conflict_handling ?? ''),
            String(a.distinctiveQualities ?? a.unique_strength ?? ''),
            String(a.inquiriesNotes ?? a.inquiries ?? ''),
            a.wantsTrainingTeam || a.is_certified_trainer ? 1 : 0,
            String(a.trainingSpecialization ?? a.training_specialization ?? ''),
            String(a.trainerRequestStatus ?? a.trainer_request_status ?? 'none'),
            String(a.trainerReviewNotes ?? a.trainer_review_notes ?? ''),
            String(a.requestedAdminRole ?? a.desired_admin_role ?? ''),
            rawStatus,
            String(a.adminNotes ?? a.admin_notes ?? ''),
            String(a.reviewedBy ?? a.reviewed_by ?? ''),
            String(a.reviewedAt ?? a.reviewed_at ?? ''),
            a.isArchived || a.is_archived ? 1 : 0,
            String(a.createdAtStr ?? a.created_at ?? new Date().toISOString().replace('T', ' ').slice(0, 19))
          );
          restoredApps++;
          if (rawStatus === 'new' || rawStatus === 'pending' || rawStatus === 'under_review') {
            newlyHydratedNotifs.push({
              appNumber,
              fullName,
              committeeName: String(a.committeeName ?? a.committee_name ?? '')
            });
          }
        } else if (mergeUpdates && a.status && existingApp.status !== rawStatus) {
          db.prepare(
            `UPDATE membership_applications
             SET status = ?, assigned_committee_id = COALESCE(?, assigned_committee_id),
                 admin_notes = COALESCE(NULLIF(?, ''), admin_notes),
                 reviewed_by = COALESCE(NULLIF(?, ''), reviewed_by),
                 reviewed_at = COALESCE(NULLIF(?, ''), reviewed_at),
                 is_archived = ?
             WHERE id = ?`
          ).run(
            rawStatus,
            assignComId,
            String(a.adminNotes ?? a.admin_notes ?? ''),
            String(a.reviewedBy ?? a.reviewed_by ?? ''),
            String(a.reviewedAt ?? a.reviewed_at ?? ''),
            a.isArchived || a.is_archived ? 1 : 0,
            existingApp.id
          );
          updatedRecords++;
        }
      } catch (rowErr) {
        console.warn('hydrate application row skipped:', rowErr instanceof Error ? rowErr.message : 'unknown');
      }
    }

    // 5. CMS Site Content Sections
    if (Object.keys(incomingSiteContent).length > 0) {
      const merged = mergeSiteContentSections(incomingSiteContent, mergeUpdates);
      restoredContent += merged.added;
      updatedRecords += merged.updated;
    }
  });

  runHydrate();

  for (const item of newlyHydratedNotifs) {
    createAdminNotification({
      targetRole: 'membership_manager',
      titleAr: 'طلب انضمام جديد تمت مزامنته من الموقع الخارجي',
      messageAr: `تقدم ${item.fullName} بطلب انضمام رقم ${item.appNumber}${item.committeeName ? ` — ${item.committeeName}` : ''}`,
      refType: 'application',
      refId: item.appNumber,
      linkTab: 'applications',
      linkUrl: '/admin?tab=applications',
      dedupKey: `application:${item.appNumber}`
    });
  }

  const totalChanged = restoredCommittees + restoredMembers + restoredCards + restoredApps + restoredContent + updatedRecords;
  if (totalChanged > 0) {
    syncPublicSeoFiles();
    broadcastLiveSync('all');
  }

  res.json({
    ok: true,
    restoredCommittees,
    restoredMembers,
    restoredCards,
    restoredApps,
    restoredContent,
    updatedRecords,
    message:
      totalChanged > 0
        ? `تمت المزامنة السحابية بنجاح (+${restoredApps} طلبات، +${restoredMembers} أعضاء، +${restoredContent} محتوى) ✓`
        : 'البيانات محدثة ومتطابقة بالكامل مع السحابة ✓'
  });
});

export default router;
