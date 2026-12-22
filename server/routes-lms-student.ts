import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import QRCode from 'qrcode';
import { getBatch2026PdfUrlForCertNumber } from './batchCertificates2026.ts';
import { resolveStaticBaseUrl } from './seo.ts';
import { db } from './db.ts';
import { findCertificatesByArabicName } from '../src/lib/arabicNormalize.ts';
import {
  type AuthedRequest,
  SESSION_COOKIE_NAME,
  getFreshUserSession,
  logSystemAudit,
  requireAuth,
  signSession,
  verifySession
} from './auth.ts';
import { broadcastLiveSync } from './liveSync.ts';
import {
  LMS_UPLOADS_BASE,
  ensureTraineeForUser,
  generateLmsCode,
  generateNextTraineeNumber,
  pushLmsNotification,
  recalculateAttendancePercent,
  recalculateEnrollmentProgress
} from './lms-db.ts';
import { getActiveMemberForUser, PROGRAM_TYPE_LABELS } from './academy-db.ts';

// Sliding-window in-memory rate limiter for auth & public submissions
const rateBuckets = new Map<string, number[]>();
export function rateLimit(keyPrefix: string, maxReq: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const list = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= maxReq) {
      res.status(429).json({ error: 'تم تجاوز الحد المسموح من المحاولات. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.' });
      return;
    }
    list.push(now);
    rateBuckets.set(key, list);
    next();
  };
}

const SAFE_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const SAFE_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SAFE_DOC_EXT = new Set(['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.jpg', '.jpeg', '.png', '.webp']);
const SAFE_DOC_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg',
  'image/png',
  'image/webp'
]);
const SAFE_VIDEO_EXT = new Set(['.mp4', '.webm']);
const SAFE_VIDEO_MIME = new Set(['video/mp4', 'video/webm']);

export type LmsUploadKind = 'covers' | 'avatars' | 'docs' | 'videos' | 'applications' | 'assignments';

export function createLmsUploader(kind: LmsUploadKind, maxMb: number) {
  const targetDir = path.resolve(LMS_UPLOADS_BASE, kind);
  fs.mkdirSync(targetDir, { recursive: true });
  return multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, targetDir),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        cb(null, `${kind}_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`);
      }
    }),
    limits: { fileSize: maxMb * 1024 * 1024, files: 6 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const mime = (file.mimetype || '').toLowerCase();
      if (kind === 'covers' || kind === 'avatars') {
        if (SAFE_IMAGE_EXT.has(ext) && SAFE_IMAGE_MIME.has(mime)) return cb(null, true);
        return cb(new Error('يُسمح فقط بصور JPG أو PNG أو WebP'));
      }
      if (kind === 'videos') {
        if (SAFE_VIDEO_EXT.has(ext) && SAFE_VIDEO_MIME.has(mime)) return cb(null, true);
        return cb(new Error('يُسمح فقط بملفات فيديو MP4 أو WebM'));
      }
      if (SAFE_DOC_EXT.has(ext) && SAFE_DOC_MIME.has(mime)) return cb(null, true);
      return cb(new Error('نوع الملف غير مدعوم. الأنواع المسموحة: PDF, Word, PowerPoint, JPG, PNG, WebP'));
    }
  });
}

export function safeDeleteUploadedLmsFile(publicUrl: string | null | undefined): void {
  if (!publicUrl || typeof publicUrl !== 'string' || !publicUrl.startsWith('/uploads/lms/')) return;
  const rel = publicUrl.replace(/^\/uploads\/lms\//, '');
  const resolved = path.resolve(LMS_UPLOADS_BASE, rel);
  if (!resolved.startsWith(LMS_UPLOADS_BASE + path.sep)) return;
  try {
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Non-blocking cleanup
  }
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function isSafeHttpOrLocalUrl(raw: unknown): boolean {
  const s = String(raw || '').trim();
  if (!s) return true;
  if (s.startsWith('/') && !s.startsWith('//')) return true;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd || true,
    sameSite: 'none',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    ...(isProd ? { partitioned: true } : {})
  } as any);
}

const avatarUpload = createLmsUploader('avatars', 4);
const applicationUpload = createLmsUploader('applications', 10);
const assignmentUpload = createLmsUploader('assignments', 20);

const router = Router();

// ============================================================================
// 1. PUBLIC COURSES, APPLICATION SUBMISSION, STATUS LOOKUP & CERT VERIFY
// ============================================================================

router.get('/public/courses', (req: Request, res: Response) => {
  const search = String(req.query.q || '').trim().toLowerCase();
  const mode = String(req.query.mode || '').trim();
  const level = String(req.query.level || '').trim();
  const status = String(req.query.status || '').trim();
  const track = String(req.query.track || '').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(24, Math.max(4, Number(req.query.pageSize) || 9));

  const where: string[] = ['COALESCE(t.is_archived, 0) = 0', 'COALESCE(t.is_published, 1) = 1'];
  const params: unknown[] = [];

  if (search) {
    where.push(
      `(lower(t.title_ar) LIKE ? OR lower(COALESCE(t.title_en,'')) LIKE ? OR lower(COALESCE(t.summary_ar,'')) LIKE ? OR lower(COALESCE(t.trainer_name,'')) LIKE ? OR lower(COALESCE(t.track,'')) LIKE ?)`
    );
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }
  if (mode && mode !== 'all') {
    where.push(`t.delivery_mode = ?`);
    params.push(mode);
  }
  if (level && level !== 'all') {
    where.push(`COALESCE(t.level, 'beginner') = ?`);
    params.push(level);
  }
  if (status && status !== 'all') {
    where.push(`t.registration_status = ?`);
    params.push(status);
  }
  if (track && track !== 'all') {
    where.push(`t.track = ?`);
    params.push(track);
  }

  const whereSql = where.join(' AND ');
  const total = Number(
    (db.prepare(`SELECT COUNT(*) as c FROM trainings t WHERE ${whereSql}`).get(...params) as { c: number })?.c || 0
  );
  const rows = db
    .prepare(
      `SELECT t.*,
         (SELECT COUNT(*) FROM lms_modules m WHERE m.course_id = t.id AND m.is_published = 1) as modules_count,
         (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id AND l.is_published = 1) as lessons_count,
         (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status IN ('active','completed')) as enrolled_count
       FROM trainings t
       WHERE ${whereSql}
       ORDER BY t.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, (page - 1) * pageSize);

  const tracks = db
    .prepare(
      `SELECT DISTINCT track FROM trainings
       WHERE COALESCE(is_archived, 0) = 0 AND COALESCE(is_published, 1) = 1 AND track != ''
       ORDER BY track ASC`
    )
    .all()
    .map((r: any) => r.track);

  res.json({
    items: rows,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    tracks
  });
});

router.get('/public/courses/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'معرف الدورة غير صالح' });
    return;
  }
  const course = db
    .prepare(
      `SELECT t.*,
         (SELECT COUNT(*) FROM lms_modules m WHERE m.course_id = t.id AND m.is_published = 1) as modules_count,
         (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id AND l.is_published = 1) as lessons_count,
         (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status IN ('active','completed')) as enrolled_count
       FROM trainings t
       WHERE t.id = ? AND COALESCE(t.is_archived, 0) = 0 AND COALESCE(t.is_published, 1) = 1`
    )
    .get(id) as any;

  if (!course) {
    res.status(404).json({ error: 'الدورة التدريبية غير موجودة أو غير منشورة' });
    return;
  }

  // Hide direct meeting_url from public unauthenticated view
  const safeCourse = { ...course, meeting_url: '' };

  const formFields = db
    .prepare(
      `SELECT id, field_key, label_ar, label_en, field_type, placeholder_ar, options_json, is_required, max_file_mb, sort_order
       FROM lms_course_form_fields
       WHERE course_id = ? AND is_active = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all(id)
    .map((f: any) => ({ ...f, options: safeJsonParse<string[]>(f.options_json, []) }));

  const modules = db
    .prepare(
      `SELECT id, title_ar, title_en, description_ar, sort_order
       FROM lms_modules
       WHERE course_id = ? AND is_published = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all(id) as any[];

  const lessons = db
    .prepare(
      `SELECT id, module_id, title_ar, title_en, lesson_type, summary_ar, duration_minutes, is_free_preview, sort_order,
         CASE WHEN is_free_preview = 1 THEN video_url ELSE '' END as video_url,
         CASE WHEN is_free_preview = 1 THEN content_ar ELSE '' END as content_ar
       FROM lms_lessons
       WHERE course_id = ? AND is_published = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all(id) as any[];

  const groupedModules = modules.map((m) => ({
    ...m,
    lessons: lessons.filter((l) => l.module_id === m.id)
  }));

  const instructor = course.instructor_id
    ? db
        .prepare(`SELECT id, full_name, title_ar, specialization, qualifications, experience_summary, avatar_url FROM lms_instructors WHERE id = ? AND is_active = 1`)
        .get(course.instructor_id)
    : null;

  const days = db.prepare(`SELECT * FROM academy_program_days WHERE course_id = ? ORDER BY day_number ASC, id ASC`).all(id);
  const lectures = db
    .prepare(
      `SELECT l.id, l.course_id, l.title_ar, l.description_ar, l.day_number, l.day_id,
              l.scheduled_start, l.scheduled_end, l.duration_minutes, l.status,
              COALESCE(i.full_name, t.trainer_name, 'محاضر المبادرة') as instructor_name
       FROM academy_lectures l
       JOIN trainings t ON t.id = l.course_id
       LEFT JOIN lms_instructors i ON i.id = COALESCE(l.instructor_id, t.instructor_id)
       WHERE l.course_id = ?
       ORDER BY l.day_number ASC, COALESCE(NULLIF(l.scheduled_start, ''), l.created_at) ASC`
    )
    .all(id);

  res.json({
    course: {
      ...safeCourse,
      program_type_label: PROGRAM_TYPE_LABELS[safeCourse.program_type || 'course'] || 'برنامج تدريبي'
    },
    formFields,
    modules: groupedModules,
    instructor,
    days,
    lectures
  });
});

router.post(
  '/public/courses/:id/apply',
  rateLimit('lms_apply', 15, 15 * 60 * 1000),
  (req: Request, res: Response) => {
    applicationUpload.array('files', 6)(req, res, (uploadErr: any) => {
      if (uploadErr) {
        res.status(400).json({ error: uploadErr.message || 'تعذر رفع المستندات المرفقة' });
        return;
      }

      const courseId = Number(req.params.id);
      const course = db
        .prepare(`SELECT * FROM trainings WHERE id = ? AND COALESCE(is_archived, 0) = 0 AND COALESCE(is_published, 1) = 1`)
        .get(courseId) as any;

      if (!course) {
        res.status(404).json({ error: 'الدورة غير متاحة للتقديم حالياً' });
        return;
      }
      if (course.registration_status === 'closed' || course.registration_status === 'completed') {
        res.status(400).json({ error: 'تم إغلاق باب التسجيل في هذه الدورة' });
        return;
      }
      if (course.registration_deadline) {
        const deadline = new Date(`${course.registration_deadline}T23:59:59`);
        if (!Number.isNaN(deadline.getTime()) && Date.now() > deadline.getTime()) {
          res.status(400).json({ error: 'انتهى آخر موعد للتقديم في هذه الدورة' });
          return;
        }
      }

      // Check optional authenticated session (cryptographically verified)
      let authedUser: ReturnType<typeof getFreshUserSession> = null;
      const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : undefined;
      const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
      const verified = verifySession(bearer || cookieToken);
      if (verified?.userId) {
        authedUser = getFreshUserSession(verified.userId);
      }

      const b = req.body || {};
      const fullName = String(b.full_name || '').trim();
      const email = String(b.email || '').trim().toLowerCase();
      const phone = String(b.phone || '').trim();
      const whatsapp = String(b.whatsapp || phone).trim();
      const nationalId = String(b.national_id || '').trim();
      const gender = String(b.gender || '').trim();
      const birthDate = String(b.birth_date || '').trim();
      const age = String(b.age || '').trim();
      const governorate = String(b.governorate || '').trim();
      const qualification = String(b.qualification || '').trim();
      const jobTitle = String(b.job_title || '').trim();
      const organization = String(b.organization || '').trim();
      const specialization = String(b.specialization || '').trim();
      const experiences = String(b.experiences || '').trim();
      const motivation = String(b.motivation || '').trim();
      const memberNumber = String(b.member_number || '').trim();
      const agreedTerms = b.agreed_terms === true || b.agreed_terms === 'true' || b.agreed_terms === '1' || b.agreed_terms === 1;

      if (!fullName || fullName.length < 3) {
        res.status(400).json({ error: 'يرجى إدخال الاسم الكامل بشكل صحيح' });
        return;
      }
      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
        return;
      }
      if (!phone || phone.length < 8) {
        res.status(400).json({ error: 'يرجى إدخال رقم هاتف صحيح' });
        return;
      }
      if (!agreedTerms) {
        res.status(400).json({ error: 'يجب الموافقة على سياسة الخصوصية وشروط المشاركة' });
        return;
      }

      // Strict active initiative membership verification when members_only (default) or allow_public_registration=0
      const requiresActiveMember = Number(course.members_only ?? 1) === 1 || Number(course.allow_public_registration ?? 1) === 0;
      let linkedMemberId: number | null = null;
      if (requiresActiveMember) {
        if (!authedUser) {
          res.status(403).json({
            error: 'التسجيل في برامج ومعسكرات الأكاديمية متاح لأعضاء مبادرة جيل رقمي آمن المعتمدين فقط. يرجى تسجيل الدخول بحساب العضوية أولاً.',
            requiresActiveMembership: true
          });
          return;
        }
        const { member: activeMem, isActiveMember } = getActiveMemberForUser(authedUser.userId, authedUser.email);
        if (!isActiveMember || !activeMem) {
          res.status(403).json({
            error: 'حسابك غير مرتبط بعضوية نشطة معتمدة في المبادرة. التسجيل مقتصر على الأعضاء المعتمدين فقط.',
            requiresActiveMembership: true
          });
          return;
        }
        linkedMemberId = Number(activeMem.id);
      }

      // Prevent duplicate registration in the same course
      const duplicate = db
        .prepare(
          `SELECT id, application_number, status FROM training_registrations
           WHERE training_id = ? AND (lower(email) = lower(?) OR (phone != '' AND phone = ?) OR (? != '' AND national_id = ?))
           LIMIT 1`
        )
        .get(courseId, email, phone, nationalId, nationalId) as any;

      if (duplicate) {
        res.status(409).json({
          error: `تم تسجيل طلب سابق بنفس البيانات في هذه الدورة برقم (${duplicate.application_number || duplicate.id}).`,
          application_number: duplicate.application_number || String(duplicate.id)
        });
        return;
      }

      const customAnswers =
        typeof b.custom_answers === 'string'
          ? safeJsonParse<Record<string, unknown>>(b.custom_answers, {})
          : typeof b.custom_answers === 'object' && b.custom_answers
            ? b.custom_answers
            : {};

      const uploadedFiles = Array.isArray(req.files)
        ? (req.files as Express.Multer.File[]).map((f) => ({
            field: f.fieldname,
            original_name: f.originalname,
            file_url: `/uploads/lms/applications/${f.filename}`,
            mime: f.mimetype,
            size: f.size
          }))
        : [];

      // Validate required custom fields
      const fields = db
        .prepare(`SELECT * FROM lms_course_form_fields WHERE course_id = ? AND is_active = 1 AND is_required = 1`)
        .all(courseId) as any[];
      for (const f of fields) {
        if (f.field_type === 'file') {
          if (uploadedFiles.length === 0 && !customAnswers[f.field_key]) {
            res.status(400).json({ error: `يرجى إرفاق المستند المطلوب: ${f.label_ar}` });
            return;
          }
        } else {
          const val = String(customAnswers[f.field_key] ?? '').trim();
          if (!val) {
            res.status(400).json({ error: `يرجى استكمال الحقل الإجباري: ${f.label_ar}` });
            return;
          }
        }
      }

      const appNumber = generateLmsCode('TRN');
      const trainee = authedUser ? ensureTraineeForUser(authedUser.userId) : null;

      const info = db
        .prepare(
          `INSERT INTO training_registrations (
             training_id, application_number, user_id, trainee_id, full_name, email, phone, whatsapp,
             national_id, gender, birth_date, age, governorate, qualification, job_title, organization,
             specialization, experiences, motivation, member_number, custom_answers_json, attachments_json,
             agreed_terms, status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'new')`
        )
        .run(
          courseId,
          appNumber,
          authedUser?.userId || null,
          trainee?.id || null,
          fullName,
          email,
          phone,
          whatsapp,
          nationalId,
          gender,
          birthDate,
          age,
          governorate,
          qualification,
          jobTitle,
          organization,
          specialization,
          experiences,
          motivation,
          memberNumber,
          JSON.stringify(customAnswers),
          JSON.stringify(uploadedFiles)
        );

      const regId = Number(info.lastInsertRowid);
      db.prepare(
        `INSERT INTO lms_application_logs (registration_id, old_status, new_status, note, actor_email)
         VALUES (?, '', 'new', 'تم استلام طلب الالتحاق الإلكتروني بنجاح', ?)`
      ).run(regId, email);

      // In-platform notifications (no fake external email claims)
      if (authedUser) {
        pushLmsNotification({
          userId: authedUser.userId,
          targetEmail: email,
          courseId,
          titleAr: `تم استلام طلب التحاقك: ${course.title_ar}`,
          messageAr: `رقم الطلب الخاص بك هو ${appNumber}. سنقوم بإشعارك داخل البوابة فور مراجعة الطلب.`,
          category: 'application',
          actionUrl: '/student-portal/my-courses',
          refType: 'training_registration',
          refId: regId
        });
      }
      pushLmsNotification({
        targetRole: 'training_manager',
        courseId,
        titleAr: `طلب التحاق جديد (${appNumber})`,
        messageAr: `تقدّم ${fullName} للالتحاق ببرنامج "${course.title_ar}".`,
        category: 'application',
        actionUrl: '/admin/lms',
        refType: 'training_registration',
        refId: regId
      });

      broadcastLiveSync('trainings');
      res.status(201).json({
        success: true,
        application_number: appNumber,
        registration_id: regId,
        status: 'new',
        message: `تم إرسال طلب الالتحاق بنجاح. رقم الطلب الخاص بك: ${appNumber}`
      });
    });
  }
);

router.get('/public/registration-status', rateLimit('lms_status', 30, 10 * 60 * 1000), (req: Request, res: Response) => {
  const code = String(req.query.code || '').trim();
  const contact = String(req.query.contact || '').trim().toLowerCase();
  if (!code || !contact) {
    res.status(400).json({ error: 'يرجى إدخال رقم الطلب مع البريد الإلكتروني أو رقم الهاتف' });
    return;
  }

  const row = db
    .prepare(
      `SELECT r.id, r.application_number, r.full_name, r.status, r.rejection_reason, r.created_at, r.reviewed_at,
              t.id as course_id, t.title_ar as course_title, t.start_date, t.end_date, t.delivery_mode, t.cover_image
       FROM training_registrations r
       JOIN trainings t ON t.id = r.training_id
       WHERE (upper(r.application_number) = upper(?) OR CAST(r.id AS TEXT) = ?)
         AND (lower(r.email) = ? OR r.phone = ?)
       LIMIT 1`
    )
    .get(code, code, contact, contact) as any;

  if (!row) {
    res.status(404).json({ error: 'لم يتم العثور على طلب مطابق لهذه البيانات. تأكد من رقم الطلب ووسيلة التواصل.' });
    return;
  }

  const timeline = db
    .prepare(
      `SELECT old_status, new_status, note, created_at
       FROM lms_application_logs
       WHERE registration_id = ?
       ORDER BY id ASC`
    )
    .all(row.id);

  res.json({ application: row, timeline });
});

router.get('/public/verify-certificate/:code', rateLimit('lms_cert_verify', 40, 10 * 60 * 1000), async (req: Request, res: Response) => {
  const code = decodeURIComponent(String(req.params.code || '')).trim();
  if (!code || code.length > 120) {
    res.status(400).json({ error: 'يرجى إدخال رقم شهادة صحيح' });
    return;
  }

  const baseSelect = `
    SELECT id, certificate_number, recipient_name, course_title, issue_date, trainer_name,
           template_style, status, qr_token, hours_count, grade_ar, title_ar, subtitle_ar,
           body_text_ar, primary_color, accent_color, revoked_at, revocation_reason, status_reason,
           verified_count, COALESCE(is_published, 1) as is_published,
           activity_type, program_type, official_signer_name, official_signer_title,
           certificate_image_url, certificate_image_mime,
           training_title_snapshot, training_date_snapshot, organizer_snapshot
    FROM certificates
  `;

  let cert = db
    .prepare(`${baseSelect} WHERE upper(certificate_number) = upper(?) OR lower(qr_token) = lower(?) LIMIT 1`)
    .get(code, code) as any;

  if (!cert) {
    const allCerts = db.prepare(`${baseSelect} ORDER BY certificate_number ASC`).all() as any[];
    const matched = findCertificatesByArabicName(allCerts, code);
    if (matched.length === 1) {
      cert = matched[0];
    } else if (matched.length > 1) {
      const matches = matched.map((c) => {
        const isValid = c.status === 'active' || c.status === 'valid';
        return {
          certificate_number: c.certificate_number,
          recipient_name: c.recipient_name,
          course_title: c.course_title,
          issue_date: c.issue_date,
          valid: isValid,
          statusLabel: isValid ? 'سارية' : c.status === 'revoked' ? 'ملغاة / مسحوبة' : 'موقوفة'
        };
      });
      res.json({ valid: true, multiple: true, query: code, matches });
      return;
    }
  }

  if (!cert) {
    res.status(404).json({ valid: false, error: 'الشهادة غير موجودة — تأكد من رقم الشهادة أو الاسم الكامل' });
    return;
  }

  db.prepare(`UPDATE certificates SET verified_count = COALESCE(verified_count, 0) + 1 WHERE id = ?`).run(cert.id);

  const rawOrigin = `${req.protocol}://${req.get('host')}`;
  const origin = /(localhost|127\.0\.0\.1|0\.0\.0\.0)/i.test(rawOrigin) ? resolveStaticBaseUrl() : rawOrigin;
  const verifyUrl = `${origin}/verify-certificate?code=${encodeURIComponent(cert.certificate_number)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 180, margin: 1 }).catch(() => '');
  const pdfUrl = getBatch2026PdfUrlForCertNumber(cert.certificate_number);

  res.json({
    valid: cert.status === 'active' || cert.status === 'valid',
    revoked: cert.status === 'revoked',
    qrDataUrl,
    verifyUrl,
    certificate: {
      ...cert,
      verified_count: Number(cert.verified_count || 0) + 1,
      verifyUrl,
      qrDataUrl,
      pdf_url: pdfUrl || undefined
    }
  });
});

// ============================================================================
// 2. TRAINEE AUTH (REGISTER WITH OPTIONAL MEMBER LINKING, LOGIN, RESET)
// ============================================================================

router.post('/auth/register', rateLimit('lms_register', 10, 15 * 60 * 1000), async (req: Request, res: Response) => {
  const b = req.body || {};
  const fullName = String(b.full_name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const phone = String(b.phone || '').trim();
  const whatsapp = String(b.whatsapp || phone).trim();
  const governorate = String(b.governorate || '').trim();
  const qualification = String(b.qualification || '').trim();
  const jobTitle = String(b.job_title || '').trim();
  const specialization = String(b.specialization || '').trim();
  const memberNumber = String(b.member_number || '').trim();

  if (!fullName || fullName.length < 3) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل)' });
    return;
  }
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل' });
    return;
  }

  const existingUser = db.prepare(`SELECT id FROM users WHERE lower(email) = lower(?)`).get(email);
  if (existingUser) {
    res.status(409).json({ error: 'يوجد حساب مسجل بهذا البريد الإلكتروني بالفعل. يمكنك تسجيل الدخول مباشرة.' });
    return;
  }

  let linkedMember: any = null;
  if (memberNumber) {
    const m = db
      .prepare(`SELECT id, user_id, member_number, full_name, status FROM members WHERE upper(member_number) = upper(?) LIMIT 1`)
      .get(memberNumber) as any;
    if (!m) {
      res.status(400).json({ error: `رقم العضوية (${memberNumber}) غير موجود في سجل أعضاء المبادرة` });
      return;
    }
    if (m.user_id) {
      res.status(409).json({ error: `رقم العضوية (${memberNumber}) مرتبط بالفعل بحساب آخر. يرجى تسجيل الدخول بحسابك.` });
      return;
    }
    linkedMember = m;
  } else {
    linkedMember =
      db
        .prepare(`SELECT id, user_id, member_number, full_name FROM members WHERE lower(email) = lower(?) AND user_id IS NULL LIMIT 1`)
        .get(email) || null;
  }

  const hash = await bcrypt.hash(password, 12);

  const created = db.transaction(() => {
    const uInfo = db
      .prepare(`INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'student', 'active')`)
      .run(fullName, email, hash);
    const userId = Number(uInfo.lastInsertRowid);

    // Link pre-existing trainee created from an accepted course application if any
    const preTrainee = db
      .prepare(`SELECT id FROM lms_trainees WHERE lower(email) = lower(?) AND user_id IS NULL LIMIT 1`)
      .get(email) as { id: number } | undefined;

    let traineeId: number;
    if (preTrainee) {
      db.prepare(
        `UPDATE lms_trainees
         SET user_id = ?, member_id = COALESCE(member_id, ?), full_name = ?, phone = CASE WHEN ? != '' THEN ? ELSE phone END,
             whatsapp = CASE WHEN ? != '' THEN ? ELSE whatsapp END,
             governorate = CASE WHEN ? != '' THEN ? ELSE governorate END,
             qualification = CASE WHEN ? != '' THEN ? ELSE qualification END,
             job_title = CASE WHEN ? != '' THEN ? ELSE job_title END,
             specialization = CASE WHEN ? != '' THEN ? ELSE specialization END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        userId,
        linkedMember?.id || null,
        fullName,
        phone,
        phone,
        whatsapp,
        whatsapp,
        governorate,
        governorate,
        qualification,
        qualification,
        jobTitle,
        jobTitle,
        specialization,
        specialization,
        preTrainee.id
      );
      traineeId = preTrainee.id;
      db.prepare(`UPDATE lms_enrollments SET user_id = ? WHERE trainee_id = ?`).run(userId, traineeId);
      db.prepare(`UPDATE training_registrations SET user_id = ? WHERE trainee_id = ? OR lower(email) = lower(?)`).run(
        userId,
        traineeId,
        email
      );
    } else {
      const traineeNumber = generateNextTraineeNumber();
      const tInfo = db
        .prepare(
          `INSERT INTO lms_trainees (user_id, member_id, trainee_number, full_name, email, phone, whatsapp, governorate, qualification, job_title, specialization)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          linkedMember?.id || null,
          traineeNumber,
          fullName,
          email,
          phone,
          whatsapp,
          governorate,
          qualification,
          jobTitle,
          specialization
        );
      traineeId = Number(tInfo.lastInsertRowid);
      db.prepare(`UPDATE training_registrations SET user_id = ?, trainee_id = ? WHERE lower(email) = lower(?) AND user_id IS NULL`).run(
        userId,
        traineeId,
        email
      );
    }

    if (linkedMember?.id) {
      db.prepare(`UPDATE members SET user_id = ? WHERE id = ? AND user_id IS NULL`).run(userId, linkedMember.id);
    }

    return { userId, traineeId };
  })();

  pushLmsNotification({
    userId: created.userId,
    targetEmail: email,
    titleAr: 'مرحباً بك في بوابة المتدرب — مبادرة جيل رقمي آمن',
    messageAr: linkedMember
      ? `تم إنشاء حسابك التدريبي وربطه تلقائياً بعضويتك رقم ${linkedMember.member_number}.`
      : 'تم إنشاء حسابك التدريبي بنجاح. يمكنك استعراض البرامج التدريبية المتاحة والتقديم عليها الآن.',
    category: 'system',
    actionUrl: '/training'
  });

  logSystemAudit('lms_student_register', 'lms_trainee', created.traineeId, email, {
    linkedMemberNumber: linkedMember?.member_number || null
  });

  const session = getFreshUserSession(created.userId);
  if (!session) {
    res.status(500).json({ error: 'تعذر تفعيل الجلسة' });
    return;
  }
  const token = signSession({
    userId: session.userId,
    email: session.email,
    name: session.name,
    role: session.role,
    adminRole: session.adminRole,
    permissions: session.permissions
  });
  setSessionCookie(res, token);
  res.status(201).json({
    success: true,
    token,
    user: session,
    linkedMemberNumber: linkedMember?.member_number || null
  });
});

router.post('/auth/login', rateLimit('lms_login', 20, 15 * 60 * 1000), async (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) {
    res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' });
    return;
  }
  const user = db.prepare(`SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1`).get(email) as any;
  if (!user || user.status !== 'active') {
    res.status(401).json({ error: 'بيانات الدخول غير صحيحة أو الحساب غير نشط' });
    return;
  }
  const ok = await bcrypt.compare(password, String(user.password_hash || ''));
  if (!ok) {
    res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
    return;
  }
  ensureTraineeForUser(user.id);
  const session = getFreshUserSession(user.id);
  if (!session) {
    res.status(401).json({ error: 'تعذر تحميل الجلسة' });
    return;
  }
  const token = signSession({
    userId: session.userId,
    email: session.email,
    name: session.name,
    role: session.role,
    adminRole: session.adminRole,
    permissions: session.permissions
  });
  setSessionCookie(res, token);
  res.json({ success: true, token, user: session });
});

router.post('/auth/forgot-password', rateLimit('lms_forgot', 8, 15 * 60 * 1000), (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني المرتبط بحسابك' });
    return;
  }
  const user = db.prepare(`SELECT id, email, name FROM users WHERE lower(email) = lower(?) AND status = 'active' LIMIT 1`).get(email) as any;
  if (user) {
    const rawToken = crypto.randomBytes(16).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO lms_password_resets (user_id, email, token_hash, expires_at, requested_ip)
       VALUES (?, ?, ?, ?, ?)`
    ).run(user.id, user.email, tokenHash, expiresAt, String(req.ip || ''));

    pushLmsNotification({
      targetRole: 'super_admin',
      titleAr: 'طلب استعادة كلمة مرور',
      messageAr: `طلب المستخدم ${user.name} (${user.email}) رمز استعادة كلمة مرور. يمكنك إصدار رمز مؤقت من لوحة إدارة التدريب (قسم الإعدادات).`,
      category: 'security',
      actionUrl: '/admin/lms'
    });
  }
  // Honest message: no SMTP provider is configured yet, so don't claim an email was sent
  res.json({
    success: true,
    emailDeliveryConfigured: false,
    message:
      'تم تسجيل طلب استعادة كلمة المرور. نظراً لعدم تفعيل خدمة البريد الإلكتروني الآلي حالياً، يرجى التواصل مع إدارة التدريب لاستلام رمز الاستعادة المؤقت ثم إدخاله في نموذج التعيين أدناه.'
  });
});

router.post('/auth/reset-password', rateLimit('lms_reset', 12, 15 * 60 * 1000), async (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.new_password || '');
  if (!email || !token || newPassword.length < 8) {
    res.status(400).json({ error: 'يرجى إدخال البريد والرمز المؤقت وكلمة مرور جديدة لا تقل عن 8 أحرف' });
    return;
  }
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db
    .prepare(
      `SELECT * FROM lms_password_resets
       WHERE lower(email) = lower(?) AND token_hash = ? AND (used_at IS NULL OR used_at = '')
       ORDER BY id DESC LIMIT 1`
    )
    .get(email, tokenHash) as any;

  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'رمز الاستعادة غير صالح أو منتهي الصلاحية' });
    return;
  }

  const hash = await bcrypt.hash(newPassword, 12);
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hash, row.user_id);
  db.prepare(`UPDATE lms_password_resets SET used_at = datetime('now') WHERE id = ?`).run(row.id);
  logSystemAudit(email, 'lms_password_reset', 'user', row.user_id);
  res.json({ success: true, message: 'تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.' });
});

// ============================================================================
// 3. AUTHENTICATED STUDENT PORTAL ROUTES (/api/lms/student/*)
// ============================================================================

function getEnrichedTrainee(userId: number) {
  const trainee = ensureTraineeForUser(userId);
  if (!trainee) return null;
  const member = trainee.member_id
    ? (db
        .prepare(`SELECT id, member_number, full_name, position_title, status, committee_id FROM members WHERE id = ?`)
        .get(trainee.member_id) as any)
    : null;
  const instructor = db
    .prepare(`SELECT id, title_ar, is_active FROM lms_instructors WHERE user_id = ? AND is_active = 1`)
    .get(userId) as any;
  return {
    ...trainee,
    member_number: member?.member_number || '',
    member_status: member?.status || '',
    member_position: member?.position_title || '',
    is_instructor: Boolean(instructor)
  };
}

router.get('/student/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.userId;
  const trainee = getEnrichedTrainee(userId);
  if (!trainee) {
    res.status(404).json({ error: 'ملف المتدرب غير موجود' });
    return;
  }

  const enrollments = db
    .prepare(
      `SELECT e.*, t.title_ar, t.title_en, t.summary_ar, t.cover_image, t.trainer_name,
              t.start_date, t.end_date, t.duration_text, t.hours, t.delivery_mode, t.level, t.track,
              (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id AND l.is_published = 1) as total_lessons,
              (SELECT COUNT(*) FROM lms_lesson_progress lp WHERE lp.enrollment_id = e.id AND lp.is_completed = 1) as completed_lessons,
              (SELECT l2.title_ar FROM lms_lessons l2 WHERE l2.id = e.last_lesson_id) as last_lesson_title
       FROM lms_enrollments e
       JOIN trainings t ON t.id = e.course_id
       WHERE e.trainee_id = ?
       ORDER BY COALESCE(NULLIF(e.last_accessed_at, ''), e.enrolled_at) DESC`
    )
    .all(trainee.id) as any[];

  const applications = db
    .prepare(
      `SELECT r.id, r.training_id, r.application_number, r.status, r.rejection_reason, r.created_at,
              t.title_ar, t.cover_image, t.start_date, t.trainer_name, t.delivery_mode
       FROM training_registrations r
       JOIN trainings t ON t.id = r.training_id
       WHERE r.trainee_id = ? OR r.user_id = ? OR lower(r.email) = lower(?)
       ORDER BY r.id DESC`
    )
    .all(trainee.id, userId, trainee.email) as any[];

  const courseIds = enrollments.map((e) => Number(e.course_id));
  const inClause = courseIds.length > 0 ? courseIds.map(() => '?').join(',') : '-1';

  const upcomingLessons =
    courseIds.length > 0
      ? db
          .prepare(
            `SELECT l.id, l.course_id, l.title_ar, l.scheduled_at, l.lesson_type, l.meeting_url, t.title_ar as course_title
             FROM lms_lessons l
             JOIN trainings t ON t.id = l.course_id
             WHERE l.course_id IN (${inClause}) AND l.is_published = 1 AND l.scheduled_at != ''
             ORDER BY l.scheduled_at ASC
             LIMIT 10`
          )
          .all(...courseIds)
      : [];

  const upcomingAssignments =
    courseIds.length > 0
      ? db
          .prepare(
            `SELECT a.id, a.course_id, a.title_ar, a.due_at, a.max_score, t.title_ar as course_title,
                    (SELECT s.status FROM lms_assignment_submissions s WHERE s.assignment_id = a.id AND s.trainee_id = ? ORDER BY s.id DESC LIMIT 1) as submission_status
             FROM lms_assignments a
             JOIN trainings t ON t.id = a.course_id
             WHERE a.course_id IN (${inClause}) AND a.is_published = 1
             ORDER BY CASE WHEN a.due_at = '' THEN 1 ELSE 0 END, a.due_at ASC
             LIMIT 8`
          )
          .all(trainee.id, ...courseIds)
      : [];

  const upcomingExams =
    courseIds.length > 0
      ? db
          .prepare(
            `SELECT ex.id, ex.course_id, ex.title_ar, ex.scheduled_at, ex.due_at, ex.duration_minutes, ex.pass_score, ex.max_attempts,
                    t.title_ar as course_title,
                    (SELECT COUNT(*) FROM lms_exam_attempts ea WHERE ea.exam_id = ex.id AND ea.trainee_id = ? AND ea.status != 'in_progress') as attempts_used,
                    (SELECT MAX(ea.percentage) FROM lms_exam_attempts ea WHERE ea.exam_id = ex.id AND ea.trainee_id = ? AND ea.status = 'graded') as best_percentage
             FROM lms_exams ex
             JOIN trainings t ON t.id = ex.course_id
             WHERE ex.course_id IN (${inClause}) AND ex.is_published = 1
             ORDER BY CASE WHEN ex.scheduled_at = '' THEN 1 ELSE 0 END, ex.scheduled_at ASC
             LIMIT 8`
          )
          .all(trainee.id, trainee.id, ...courseIds)
      : [];

  const announcements = db
    .prepare(
      `SELECT an.*, t.title_ar as course_title
       FROM lms_announcements an
       LEFT JOIN trainings t ON t.id = an.course_id
       WHERE an.course_id IS NULL ${courseIds.length > 0 ? `OR an.course_id IN (${inClause})` : ''}
       ORDER BY an.is_pinned DESC, an.id DESC
       LIMIT 6`
    )
    .all(...(courseIds.length > 0 ? courseIds : []));

  const unreadNotifications = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM notifications
           WHERE (user_id = ? OR (target_email != '' AND lower(target_email) = lower(?))) AND is_read = 0`
        )
        .get(userId, trainee.email) as { c: number }
    )?.c || 0
  );

  const certificatesCount = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM certificates
           WHERE (trainee_id = ? OR user_id = ? OR lower(recipient_email) = lower(?) ${trainee.member_id ? 'OR member_id = ?' : ''})
             AND status != 'revoked'`
        )
        .get(...(trainee.member_id ? [trainee.id, userId, trainee.email, trainee.member_id] : [trainee.id, userId, trainee.email])) as { c: number }
    )?.c || 0
  );

  const availableCoursesCount = Number(
    (
      db
        .prepare(`SELECT COUNT(*) as c FROM trainings WHERE COALESCE(is_archived,0) = 0 AND COALESCE(is_published,1) = 1 AND registration_status = 'open'`)
        .get() as { c: number }
    )?.c || 0
  );

  const recentProgress = db
    .prepare(
      `SELECT lp.updated_at, lp.is_completed, l.title_ar as lesson_title, t.title_ar as course_title, t.id as course_id
       FROM lms_lesson_progress lp
       JOIN lms_enrollments e ON e.id = lp.enrollment_id
       JOIN lms_lessons l ON l.id = lp.lesson_id
       JOIN trainings t ON t.id = l.course_id
       WHERE e.trainee_id = ?
       ORDER BY lp.updated_at DESC
       LIMIT 8`
    )
    .all(trainee.id);

  const avgProgress =
    enrollments.length > 0
      ? Math.round(enrollments.reduce((acc, e) => acc + Number(e.progress_percent || 0), 0) / enrollments.length)
      : 0;

  res.json({
    trainee,
    stats: {
      enrolled: enrollments.length,
      active: enrollments.filter((e) => e.status === 'active').length,
      completed: enrollments.filter((e) => e.status === 'completed').length,
      pendingApplications: applications.filter((a) => ['new', 'pending', 'waitlist'].includes(a.status)).length,
      availableCourses: availableCoursesCount,
      certificates: certificatesCount,
      unreadNotifications,
      avgProgress
    },
    enrollments,
    applications,
    upcomingLessons,
    upcomingAssignments,
    upcomingExams,
    announcements,
    recentProgress
  });
});

router.get('/student/courses', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.userId;
  const trainee = getEnrichedTrainee(userId);
  if (!trainee) {
    res.status(404).json({ error: 'ملف المتدرب غير موجود' });
    return;
  }

  const filter = String(req.query.status || 'all').trim();
  const mode = String(req.query.mode || 'all').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(24, Math.max(4, Number(req.query.pageSize) || 6));

  const enrollments = db
    .prepare(
      `SELECT e.id as enrollment_id, e.course_id, e.status as portal_status, e.progress_percent,
              e.last_lesson_id, e.last_accessed_at, e.enrolled_at, e.completed_at, e.attendance_percent, e.final_score,
              t.title_ar, t.title_en, t.summary_ar, t.description_ar, t.cover_image, t.trainer_name,
              t.organizer_ar, t.start_date, t.end_date, t.duration_text, t.hours, t.sessions_count,
              t.delivery_mode, t.level, t.track, t.location,
              (SELECT COUNT(*) FROM lms_modules m WHERE m.course_id = t.id AND m.is_published = 1) as modules_count,
              (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id AND l.is_published = 1) as total_lessons,
              (SELECT COUNT(*) FROM lms_lesson_progress lp WHERE lp.enrollment_id = e.id AND lp.is_completed = 1) as completed_lessons,
              (SELECT COUNT(*) FROM lms_assignments a WHERE a.course_id = t.id AND a.is_published = 1) as total_assignments,
              (SELECT COUNT(*) FROM lms_exams ex WHERE ex.course_id = t.id AND ex.is_published = 1) as total_exams,
              (SELECT l2.title_ar FROM lms_lessons l2 WHERE l2.id = e.last_lesson_id) as last_lesson_title,
              1 as is_enrolled, '' as application_number, '' as rejection_reason
       FROM lms_enrollments e
       JOIN trainings t ON t.id = e.course_id
       WHERE e.trainee_id = ?
       ORDER BY e.id DESC`
    )
    .all(trainee.id) as any[];

  const enrolledCourseIds = new Set(enrollments.map((e) => Number(e.course_id)));

  const pendingApps = (
    db
      .prepare(
        `SELECT r.id as registration_id, r.training_id as course_id, r.status as portal_status,
                r.application_number, r.rejection_reason, r.created_at as enrolled_at,
                t.title_ar, t.title_en, t.summary_ar, t.description_ar, t.cover_image, t.trainer_name,
                t.organizer_ar, t.start_date, t.end_date, t.duration_text, t.hours, t.sessions_count,
                t.delivery_mode, t.level, t.track, t.location,
                (SELECT COUNT(*) FROM lms_modules m WHERE m.course_id = t.id AND m.is_published = 1) as modules_count,
                (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id AND l.is_published = 1) as total_lessons,
                0 as completed_lessons, 0 as progress_percent, 0 as attendance_percent,
                0 as is_enrolled
         FROM training_registrations r
         JOIN trainings t ON t.id = r.training_id
         WHERE (r.trainee_id = ? OR r.user_id = ? OR lower(r.email) = lower(?))
         ORDER BY r.id DESC`
      )
      .all(trainee.id, userId, trainee.email) as any[]
  ).filter((a) => !enrolledCourseIds.has(Number(a.course_id)));

  const allItems = [...enrollments, ...pendingApps];

  const counts = {
    all: allItems.length,
    active: enrollments.filter((i) => i.portal_status === 'active').length,
    completed: enrollments.filter((i) => i.portal_status === 'completed').length,
    pending: pendingApps.filter((i) => i.portal_status === 'new' || i.portal_status === 'pending').length,
    waitlist: pendingApps.filter((i) => i.portal_status === 'waitlist').length,
    rejected: pendingApps.filter((i) => i.portal_status === 'rejected').length
  };

  const filtered = allItems.filter((item) => {
    if (filter === 'active' && !(item.is_enrolled && item.portal_status === 'active')) return false;
    if (filter === 'completed' && !(item.is_enrolled && item.portal_status === 'completed')) return false;
    if (filter === 'pending' && !(!item.is_enrolled && ['new', 'pending'].includes(item.portal_status))) return false;
    if (filter === 'waitlist' && item.portal_status !== 'waitlist') return false;
    if (filter === 'rejected' && item.portal_status !== 'rejected') return false;
    if (mode !== 'all' && item.delivery_mode !== mode) return false;
    if (q) {
      const hay = `${item.title_ar} ${item.title_en || ''} ${item.summary_ar || ''} ${item.trainer_name || ''} ${item.track || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const items = filtered.slice((page - 1) * pageSize, page * pageSize);

  res.json({
    items,
    counts,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize))
  });
});

router.get('/student/courses/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.userId;
  const courseId = Number(req.params.id);
  const trainee = getEnrichedTrainee(userId);
  if (!trainee || !Number.isFinite(courseId) || courseId <= 0) {
    res.status(400).json({ error: 'معرف الدورة غير صالح' });
    return;
  }

  const course = db.prepare(`SELECT * FROM trainings WHERE id = ?`).get(courseId) as any;
  if (!course) {
    res.status(404).json({ error: 'الدورة التدريبية غير موجودة' });
    return;
  }

  const enrollment = db
    .prepare(`SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? LIMIT 1`)
    .get(courseId, trainee.id) as any;

  const isStaff =
    Boolean(req.user?.adminRole) ||
    Boolean(
      db
        .prepare(
          `SELECT 1 FROM lms_course_instructors ci
           JOIN lms_instructors i ON i.id = ci.instructor_id
           WHERE ci.course_id = ? AND i.user_id = ?`
        )
        .get(courseId, userId)
    );

  const hasAccess = Boolean(enrollment && ['active', 'completed'].includes(enrollment.status)) || isStaff;

  const modules = db
    .prepare(
      `SELECT * FROM lms_modules
       WHERE course_id = ? ${isStaff ? '' : 'AND is_published = 1'}
       ORDER BY sort_order ASC, id ASC`
    )
    .all(courseId) as any[];

  const rawLessons = db
    .prepare(
      `SELECT * FROM lms_lessons
       WHERE course_id = ? ${isStaff ? '' : 'AND is_published = 1'}
       ORDER BY sort_order ASC, id ASC`
    )
    .all(courseId) as any[];

  const progressRows = enrollment
    ? (db.prepare(`SELECT * FROM lms_lesson_progress WHERE enrollment_id = ?`).all(enrollment.id) as any[])
    : [];
  const progressMap = new Map<number, any>(progressRows.map((p) => [Number(p.lesson_id), p]));

  const attachments = hasAccess
    ? (db.prepare(`SELECT * FROM lms_lesson_attachments WHERE course_id = ? ORDER BY id ASC`).all(courseId) as any[])
    : [];

  const lessons = rawLessons.map((l) => {
    const canView = hasAccess || Number(l.is_free_preview) === 1;
    const prog = progressMap.get(Number(l.id));
    return {
      ...l,
      locked: !canView,
      video_url: canView ? l.video_url : '',
      meeting_url: canView ? l.meeting_url : '',
      content_ar: canView ? l.content_ar : '',
      is_completed: Boolean(prog?.is_completed),
      watched_seconds: Number(prog?.watched_seconds || 0),
      last_position_seconds: Number(prog?.last_position_seconds || 0),
      attachments: canView ? attachments.filter((a) => Number(a.lesson_id) === Number(l.id)) : []
    };
  });

  const groupedModules = modules.map((m) => ({
    ...m,
    lessons: lessons.filter((l) => Number(l.module_id) === Number(m.id))
  }));

  const assignments = hasAccess
    ? (db
        .prepare(`SELECT * FROM lms_assignments WHERE course_id = ? AND is_published = 1 ORDER BY CASE WHEN due_at = '' THEN 1 ELSE 0 END, due_at ASC`)
        .all(courseId) as any[]
      ).map((a) => {
        const latestSubmission = db
          .prepare(`SELECT * FROM lms_assignment_submissions WHERE assignment_id = ? AND trainee_id = ? ORDER BY id DESC LIMIT 1`)
          .get(a.id, trainee.id);
        return { ...a, submission: latestSubmission || null };
      })
    : [];

  const exams = hasAccess
    ? (db
        .prepare(`SELECT * FROM lms_exams WHERE course_id = ? AND is_published = 1 ORDER BY CASE WHEN scheduled_at = '' THEN 1 ELSE 0 END, scheduled_at ASC`)
        .all(courseId) as any[]
      ).map((ex) => {
        const questionCount = Number(
          (db.prepare(`SELECT COUNT(*) as c FROM lms_exam_questions WHERE exam_id = ?`).get(ex.id) as { c: number })?.c || 0
        );
        const attempts = db
          .prepare(
            `SELECT id, attempt_number, total_score, max_score, percentage, passed, status, started_at, submitted_at, graded_at
             FROM lms_exam_attempts
             WHERE exam_id = ? AND trainee_id = ?
             ORDER BY attempt_number DESC`
          )
          .all(ex.id, trainee.id) as any[];
        const safeAttempts = attempts.map((at) =>
          ex.show_results_immediately || at.status === 'graded'
            ? at
            : { ...at, total_score: null, percentage: null, passed: null }
        );
        return { ...ex, question_count: questionCount, attempts: safeAttempts };
      })
    : [];

  const announcements = hasAccess
    ? db
        .prepare(`SELECT * FROM lms_announcements WHERE course_id = ? ORDER BY is_pinned DESC, id DESC LIMIT 30`)
        .all(courseId)
    : [];

  const attendanceSessions = hasAccess
    ? (db
        .prepare(`SELECT id, title_ar, session_date, session_mode, is_open FROM lms_attendance_sessions WHERE course_id = ? ORDER BY session_date DESC`)
        .all(courseId) as any[]
      ).map((s) => {
        const rec = db
          .prepare(`SELECT status, checked_in_at, note FROM lms_attendance_records WHERE session_id = ? AND trainee_id = ?`)
          .get(s.id, trainee.id) as any;
        return { ...s, attendance_status: rec?.status || 'unmarked', checked_in_at: rec?.checked_in_at || '', note: rec?.note || '' };
      })
    : [];

  const schedule: Array<{ id: string; type: 'lesson' | 'assignment' | 'exam' | 'session'; title: string; date: string; meta: string; refId: number }> = [];
  for (const l of lessons) {
    if (l.scheduled_at) {
      schedule.push({ id: `lesson-${l.id}`, type: 'lesson', title: l.title_ar, date: l.scheduled_at, meta: `${l.duration_minutes || 0} دقيقة`, refId: l.id });
    }
  }
  for (const s of attendanceSessions) {
    if (s.session_date) {
      schedule.push({ id: `session-${s.id}`, type: 'session', title: s.title_ar, date: s.session_date, meta: s.session_mode, refId: s.id });
    }
  }
  for (const a of assignments) {
    if (a.due_at) {
      schedule.push({ id: `assign-${a.id}`, type: 'assignment', title: `تسليم: ${a.title_ar}`, date: a.due_at, meta: `${a.max_score} درجة`, refId: a.id });
    }
  }
  for (const ex of exams) {
    if (ex.scheduled_at || ex.due_at) {
      schedule.push({ id: `exam-${ex.id}`, type: 'exam', title: `اختبار: ${ex.title_ar}`, date: ex.scheduled_at || ex.due_at, meta: `${ex.duration_minutes} دقيقة`, refId: ex.id });
    }
  }
  schedule.sort((a, b) => a.date.localeCompare(b.date));

  const totalLessons = lessons.length;
  const completedLessons = lessons.filter((l) => l.is_completed).length;
  const completedAssignments = assignments.filter((a) => a.submission && ['submitted', 'graded'].includes(a.submission.status)).length;
  const gradedExamPercentages = exams
    .flatMap((ex) => ex.attempts)
    .filter((at: any) => at.status === 'graded' && at.percentage !== null)
    .map((at: any) => Number(at.percentage));
  const avgExamScore =
    gradedExamPercentages.length > 0
      ? Math.round(gradedExamPercentages.reduce((a, b) => a + b, 0) / gradedExamPercentages.length)
      : null;

  const certificate = db
    .prepare(`SELECT * FROM certificates WHERE training_id = ? AND (trainee_id = ? OR user_id = ?) AND status != 'revoked' LIMIT 1`)
    .get(courseId, trainee.id, userId);

  const instructor = course.instructor_id
    ? db
        .prepare(`SELECT id, full_name, title_ar, specialization, qualifications, experience_summary, avatar_url FROM lms_instructors WHERE id = ?`)
        .get(course.instructor_id)
    : null;

  const application = !enrollment
    ? db
        .prepare(`SELECT id, application_number, status, rejection_reason, created_at FROM training_registrations WHERE training_id = ? AND (trainee_id = ? OR user_id = ? OR lower(email) = lower(?)) LIMIT 1`)
        .get(courseId, trainee.id, userId, trainee.email)
    : null;

  res.json({
    course: hasAccess ? course : { ...course, meeting_url: '' },
    hasAccess,
    enrollment: enrollment || null,
    application: application || null,
    instructor,
    certificate: certificate || null,
    progressSummary: {
      progressPercent: enrollment ? Number(enrollment.progress_percent || 0) : 0,
      totalLessons,
      completedLessons,
      remainingLessons: Math.max(0, totalLessons - completedLessons),
      totalAssignments: assignments.length,
      completedAssignments,
      totalExams: exams.length,
      avgExamScore,
      attendancePercent: enrollment ? Number(enrollment.attendance_percent || 0) : 0
    },
    modules: groupedModules,
    assignments,
    exams,
    announcements,
    attendanceSessions,
    schedule
  });
});

router.post('/student/lessons/:lessonId/progress', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.userId;
  const lessonId = Number(req.params.lessonId);
  const trainee = ensureTraineeForUser(userId);
  const lesson = db.prepare(`SELECT id, course_id FROM lms_lessons WHERE id = ?`).get(lessonId) as { id: number; course_id: number } | undefined;
  if (!trainee || !lesson) {
    res.status(404).json({ error: 'الدرس غير موجود' });
    return;
  }

  const enrollment = db
    .prepare(`SELECT id, status FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? AND status IN ('active','completed')`)
    .get(lesson.course_id, trainee.id) as { id: number; status: string } | undefined;

  if (!enrollment) {
    res.status(403).json({ error: 'يجب أن تكون مقبولاً في الدورة لحفظ التقدم' });
    return;
  }

  const existing = db
    .prepare(`SELECT * FROM lms_lesson_progress WHERE enrollment_id = ? AND lesson_id = ?`)
    .get(enrollment.id, lessonId) as any;

  const isCompleted =
    req.body?.is_completed !== undefined ? (req.body.is_completed ? 1 : 0) : Number(existing?.is_completed || 0);
  const deltaSeconds = Math.max(0, Math.min(3600, Number(req.body?.watched_delta_seconds) || 0));
  const watchedSeconds = Number(existing?.watched_seconds || 0) + deltaSeconds;
  const lastPosition =
    req.body?.last_position_seconds !== undefined
      ? Math.max(0, Number(req.body.last_position_seconds) || 0)
      : Number(existing?.last_position_seconds || 0);

  if (existing) {
    db.prepare(
      `UPDATE lms_lesson_progress
       SET is_completed = ?, watched_seconds = ?, last_position_seconds = ?,
           completed_at = CASE WHEN ? = 1 AND (completed_at IS NULL OR completed_at = '') THEN datetime('now') ELSE completed_at END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(isCompleted, watchedSeconds, lastPosition, isCompleted, existing.id);
  } else {
    db.prepare(
      `INSERT INTO lms_lesson_progress (enrollment_id, lesson_id, user_id, is_completed, watched_seconds, last_position_seconds, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? = 1 THEN datetime('now') ELSE '' END)`
    ).run(enrollment.id, lessonId, userId, isCompleted, watchedSeconds, lastPosition, isCompleted);
  }

  db.prepare(`UPDATE lms_enrollments SET last_lesson_id = ?, last_accessed_at = datetime('now') WHERE id = ?`).run(
    lessonId,
    enrollment.id
  );

  const summary = recalculateEnrollmentProgress(enrollment.id);
  res.json({ success: true, ...summary, is_completed: Boolean(isCompleted), watched_seconds: watchedSeconds });
});

router.post('/student/attendance/check-in', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = ensureTraineeForUser(req.user!.userId);
  const qrToken = String(req.body?.qr_token || '').trim();
  if (!trainee || !qrToken) {
    res.status(400).json({ error: 'يرجى إدخال رمز الحضور (QR)' });
    return;
  }
  const session = db
    .prepare(`SELECT * FROM lms_attendance_sessions WHERE qr_token = ? LIMIT 1`)
    .get(qrToken) as any;
  if (!session || !session.is_open) {
    res.status(400).json({ error: 'رمز الحضور غير صالح أو تم إغلاق الجلسة' });
    return;
  }
  const enrollment = db
    .prepare(`SELECT id FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? AND status IN ('active','completed')`)
    .get(session.course_id, trainee.id);
  if (!enrollment) {
    res.status(403).json({ error: 'أنت غير مسجل في الدورة المرتبطة بهذه الجلسة' });
    return;
  }
  db.prepare(
    `INSERT INTO lms_attendance_records (session_id, course_id, trainee_id, status, recorded_by)
     VALUES (?, ?, ?, 'present', 'qr_self_checkin')
     ON CONFLICT(session_id, trainee_id) DO UPDATE SET status = 'present', checked_in_at = datetime('now')`
  ).run(session.id, session.course_id, trainee.id);

  const attendancePercent = recalculateAttendancePercent(session.course_id, trainee.id);
  res.json({ success: true, attendancePercent, message: `تم تسجيل حضورك في "${session.title_ar}" بنجاح ✓` });
});

// Exams (list, start with optional shuffle & hidden answers, submit with auto-grade)
router.get('/student/exams', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = ensureTraineeForUser(req.user!.userId);
  if (!trainee) return res.json({ items: [] });
  const rows = db
    .prepare(
      `SELECT ex.*, t.title_ar as course_title,
              (SELECT COUNT(*) FROM lms_exam_questions q WHERE q.exam_id = ex.id) as question_count
       FROM lms_exams ex
       JOIN lms_enrollments e ON e.course_id = ex.course_id AND e.trainee_id = ? AND e.status IN ('active','completed')
       JOIN trainings t ON t.id = ex.course_id
       WHERE ex.is_published = 1
       ORDER BY ex.id DESC`
    )
    .all(trainee.id) as any[];

  const items = rows.map((ex) => {
    const attempts = db
      .prepare(
        `SELECT id, attempt_number, total_score, max_score, percentage, passed, status, started_at, submitted_at
         FROM lms_exam_attempts
         WHERE exam_id = ? AND trainee_id = ?
         ORDER BY attempt_number DESC`
      )
      .all(ex.id, trainee.id);
    return { ...ex, attempts };
  });
  res.json({ items });
});

router.post('/student/exams/:examId/start', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.userId;
  const examId = Number(req.params.examId);
  const trainee = ensureTraineeForUser(userId);
  const exam = db.prepare(`SELECT * FROM lms_exams WHERE id = ? AND is_published = 1`).get(examId) as any;
  if (!trainee || !exam) {
    res.status(404).json({ error: 'الاختبار غير موجود' });
    return;
  }
  const enrollment = db
    .prepare(`SELECT id FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? AND status IN ('active','completed')`)
    .get(exam.course_id, trainee.id);
  if (!enrollment) {
    res.status(403).json({ error: 'غير مصرح لك بدخول هذا الاختبار قبل القبول في الدورة' });
    return;
  }

  const submittedCount = Number(
    (
      db
        .prepare(`SELECT COUNT(*) as c FROM lms_exam_attempts WHERE exam_id = ? AND trainee_id = ? AND status != 'in_progress'`)
        .get(examId, trainee.id) as { c: number }
    )?.c || 0
  );
  if (submittedCount >= Number(exam.max_attempts || 1)) {
    res.status(400).json({ error: 'لقد استنفدت الحد الأقصى لعدد المحاولات المسموحة في هذا الاختبار' });
    return;
  }

  // Resume active in_progress attempt if any
  let attempt = db
    .prepare(`SELECT * FROM lms_exam_attempts WHERE exam_id = ? AND trainee_id = ? AND status = 'in_progress' ORDER BY id DESC LIMIT 1`)
    .get(examId, trainee.id) as any;

  let questions = db
    .prepare(`SELECT id, question_type, question_text, options_json, points, sort_order FROM lms_exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC`)
    .all(examId) as any[];

  if (!attempt) {
    let order = questions.map((q) => Number(q.id));
    if (Number(exam.shuffle_questions) === 1) {
      order = order.sort(() => Math.random() - 0.5);
    }
    const maxScore = questions.reduce((sum, q) => sum + Number(q.points || 1), 0);
    const info = db
      .prepare(
        `INSERT INTO lms_exam_attempts (exam_id, course_id, trainee_id, user_id, attempt_number, question_order_json, max_score, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress')`
      )
      .run(examId, exam.course_id, trainee.id, userId, submittedCount + 1, JSON.stringify(order), maxScore);
    attempt = db.prepare(`SELECT * FROM lms_exam_attempts WHERE id = ?`).get(Number(info.lastInsertRowid));
  }

  const savedOrder = safeJsonParse<number[]>(attempt.question_order_json, []);
  if (savedOrder.length > 0) {
    const qMap = new Map(questions.map((q) => [Number(q.id), q]));
    questions = savedOrder.map((id) => qMap.get(id)).filter(Boolean);
  }

  res.json({
    attempt: {
      id: attempt.id,
      attempt_number: attempt.attempt_number,
      started_at: attempt.started_at,
      answers: safeJsonParse<Record<string, string>>(attempt.answers_json, {})
    },
    exam: {
      id: exam.id,
      title_ar: exam.title_ar,
      description_ar: exam.description_ar,
      duration_minutes: exam.duration_minutes,
      pass_score: exam.pass_score,
      max_attempts: exam.max_attempts
    },
    questions: questions.map((q) => ({
      id: q.id,
      question_type: q.question_type,
      question_text: q.question_text,
      options: safeJsonParse<string[]>(q.options_json, []),
      points: q.points
    }))
  });
});

router.post('/student/exams/:examId/submit', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.userId;
  const examId = Number(req.params.examId);
  const trainee = ensureTraineeForUser(userId);
  const attemptId = Number(req.body?.attempt_id);
  const answers: Record<string, string> = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};

  if (!trainee || !attemptId) {
    res.status(400).json({ error: 'بيانات المحاولة غير مكتملة' });
    return;
  }

  const attempt = db
    .prepare(`SELECT * FROM lms_exam_attempts WHERE id = ? AND exam_id = ? AND trainee_id = ? AND status = 'in_progress'`)
    .get(attemptId, examId, trainee.id) as any;
  if (!attempt) {
    res.status(400).json({ error: 'المحاولة غير موجودة أو تم تسليمها مسبقاً' });
    return;
  }

  const exam = db.prepare(`SELECT * FROM lms_exams WHERE id = ?`).get(examId) as any;
  const questions = db.prepare(`SELECT * FROM lms_exam_questions WHERE exam_id = ?`).all(examId) as any[];

  let autoScore = 0;
  let maxScore = 0;
  let needsManual = false;

  for (const q of questions) {
    const pts = Number(q.points || 1);
    maxScore += pts;
    const given = String(answers[String(q.id)] ?? '').trim();
    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      if (given.toLowerCase() === String(q.correct_answer || '').trim().toLowerCase()) {
        autoScore += pts;
      }
    } else if (q.question_type === 'short' && String(q.correct_answer || '').trim()) {
      if (given.toLowerCase() === String(q.correct_answer || '').trim().toLowerCase()) {
        autoScore += pts;
      } else {
        needsManual = true;
      }
    } else {
      needsManual = true;
    }
  }

  const percentage = maxScore > 0 ? Math.round((autoScore / maxScore) * 100) : 0;
  const status = needsManual ? 'pending_review' : 'graded';
  const passed = !needsManual && percentage >= Number(exam.pass_score || 60) ? 1 : 0;

  db.prepare(
    `UPDATE lms_exam_attempts
     SET answers_json = ?, auto_score = ?, total_score = ?, max_score = ?, percentage = ?, passed = ?, status = ?, submitted_at = datetime('now'),
         graded_at = CASE WHEN ? = 'graded' THEN datetime('now') ELSE '' END
     WHERE id = ?`
  ).run(JSON.stringify(answers), autoScore, autoScore, maxScore, percentage, passed, status, status, attempt.id);

  if (status === 'graded') {
    db.prepare(`UPDATE lms_enrollments SET final_score = MAX(COALESCE(final_score, 0), ?) WHERE course_id = ? AND trainee_id = ?`).run(
      percentage,
      exam.course_id,
      trainee.id
    );
    if (exam.show_results_immediately) {
      pushLmsNotification({
        userId,
        targetEmail: trainee.email,
        courseId: exam.course_id,
        titleAr: `نتيجة اختبار: ${exam.title_ar}`,
        messageAr: `حصلت على ${autoScore}/${maxScore} (${percentage}%) — ${passed ? 'ناجح' : 'لم تجتز درجة النجاح'}.`,
        category: 'exam',
        actionUrl: `/student-portal/courses/${exam.course_id}`
      });
    }
  }

  res.json({
    success: true,
    status,
    showResults: Boolean(exam.show_results_immediately),
    total_score: exam.show_results_immediately ? autoScore : null,
    max_score: maxScore,
    percentage: exam.show_results_immediately ? percentage : null,
    passed: exam.show_results_immediately && status === 'graded' ? Boolean(passed) : null,
    message: needsManual
      ? 'تم تسليم الاختبار بنجاح. الأسئلة المقالية بانتظار تصحيح المدرب.'
      : exam.show_results_immediately
        ? `تم تسليم الاختبار وتصحيحه تلقائياً: ${autoScore}/${maxScore} (${percentage}%)`
        : 'تم تسليم الاختبار بنجاح وسيتم إعلان النتيجة من قبل المدرب.'
  });
});

// Assignments (list & submit with file)
router.get('/student/assignments', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = ensureTraineeForUser(req.user!.userId);
  if (!trainee) return res.json({ items: [] });
  const rows = db
    .prepare(
      `SELECT a.*, t.title_ar as course_title
       FROM lms_assignments a
       JOIN lms_enrollments e ON e.course_id = a.course_id AND e.trainee_id = ? AND e.status IN ('active','completed')
       JOIN trainings t ON t.id = a.course_id
       WHERE a.is_published = 1
       ORDER BY CASE WHEN a.due_at = '' THEN 1 ELSE 0 END, a.due_at ASC`
    )
    .all(trainee.id) as any[];

  const items = rows.map((a) => ({
    ...a,
    submission:
      db
        .prepare(`SELECT * FROM lms_assignment_submissions WHERE assignment_id = ? AND trainee_id = ? ORDER BY id DESC LIMIT 1`)
        .get(a.id, trainee.id) || null
  }));
  res.json({ items });
});

router.post('/student/assignments/:assignmentId/submit', requireAuth, (req: AuthedRequest, res: Response) => {
  assignmentUpload.single('file')(req, res, (uploadErr: any) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || 'تعذر رفع ملف الإجابة' });
      return;
    }
    const userId = req.user!.userId;
    const assignmentId = Number(req.params.assignmentId);
    const trainee = ensureTraineeForUser(userId);
    const assignment = db.prepare(`SELECT * FROM lms_assignments WHERE id = ? AND is_published = 1`).get(assignmentId) as any;
    if (!trainee || !assignment) {
      res.status(404).json({ error: 'التكليف غير موجود' });
      return;
    }
    const enrollment = db
      .prepare(`SELECT id FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? AND status IN ('active','completed')`)
      .get(assignment.course_id, trainee.id);
    if (!enrollment) {
      res.status(403).json({ error: 'يجب أن تكون مقبولاً في الدورة لتسليم التكليف' });
      return;
    }

    const prev = db
      .prepare(`SELECT * FROM lms_assignment_submissions WHERE assignment_id = ? AND trainee_id = ? ORDER BY id DESC LIMIT 1`)
      .get(assignmentId, trainee.id) as any;
    if (prev && !assignment.allow_resubmit && prev.status !== 'returned') {
      res.status(400).json({ error: 'تم تسليم هذا التكليف مسبقاً ولا يُسمح بإعادة التسليم' });
      return;
    }

    const answerText = String(req.body?.answer_text || '').trim();
    const file = req.file as Express.Multer.File | undefined;
    if (!answerText && !file) {
      res.status(400).json({ error: 'يرجى كتابة إجابة أو إرفاق ملف التكليف' });
      return;
    }

    const fileUrl = file ? `/uploads/lms/assignments/${file.filename}` : prev?.file_url || '';
    const fileName = file ? file.originalname : prev?.file_name || '';

    db.prepare(
      `INSERT INTO lms_assignment_submissions (assignment_id, course_id, trainee_id, user_id, answer_text, file_url, file_name, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted')`
    ).run(assignmentId, assignment.course_id, trainee.id, userId, answerText, fileUrl, fileName);

    res.status(201).json({ success: true, message: 'تم تسليم التكليف بنجاح ✓' });
  });
});

// Certificates, Notifications, Announcements & Profile
router.get('/student/certificates', requireAuth, async (req: AuthedRequest, res: Response) => {
  const userId = req.user!.userId;
  const trainee = getEnrichedTrainee(userId);
  if (!trainee) return res.json({ items: [] });

  const rows = db
    .prepare(
      `SELECT * FROM certificates
       WHERE trainee_id = ? OR user_id = ? OR (recipient_email != '' AND lower(recipient_email) = lower(?))
       ${trainee.member_id ? 'OR member_id = ?' : ''}
       ORDER BY id DESC`
    )
    .all(...(trainee.member_id ? [trainee.id, userId, trainee.email, trainee.member_id] : [trainee.id, userId, trainee.email])) as any[];

  const origin = `${req.protocol}://${req.get('host')}`;
  const items = await Promise.all(
    rows.map(async (c) => {
      const verifyUrl = `${origin}/verify-certificate?code=${encodeURIComponent(c.certificate_number)}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 160, margin: 1 }).catch(() => '');
      return { ...c, verifyUrl, qrDataUrl };
    })
  );
  res.json({ items });
});

router.get('/student/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.user!.userId;
  const trainee = ensureTraineeForUser(userId);
  const notifications = db
    .prepare(
      `SELECT * FROM notifications
       WHERE user_id = ? OR (target_email != '' AND lower(target_email) = lower(?))
       ORDER BY id DESC LIMIT 60`
    )
    .all(userId, trainee?.email || req.user!.email);

  const courseIds = trainee
    ? (db.prepare(`SELECT course_id FROM lms_enrollments WHERE trainee_id = ?`).all(trainee.id) as Array<{ course_id: number }>).map(
        (r) => r.course_id
      )
    : [];
  const inClause = courseIds.length > 0 ? courseIds.map(() => '?').join(',') : '-1';
  const announcements = db
    .prepare(
      `SELECT an.*, t.title_ar as course_title
       FROM lms_announcements an
       LEFT JOIN trainings t ON t.id = an.course_id
       WHERE an.course_id IS NULL ${courseIds.length > 0 ? `OR an.course_id IN (${inClause})` : ''}
       ORDER BY an.is_pinned DESC, an.id DESC LIMIT 40`
    )
    .all(...(courseIds.length > 0 ? courseIds : []));

  res.json({ notifications, announcements });
});

router.patch('/student/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id = ? OR lower(target_email) = lower(?))`).run(
    id,
    req.user!.userId,
    req.user!.email
  );
  res.json({ success: true });
});

router.post('/student/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? OR lower(target_email) = lower(?)`).run(
    req.user!.userId,
    req.user!.email
  );
  res.json({ success: true });
});

router.get('/student/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = getEnrichedTrainee(req.user!.userId);
  if (!trainee) {
    res.status(404).json({ error: 'ملف المتدرب غير موجود' });
    return;
  }
  res.json({ trainee });
});

router.patch('/student/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = ensureTraineeForUser(req.user!.userId);
  if (!trainee) {
    res.status(404).json({ error: 'ملف المتدرب غير موجود' });
    return;
  }
  const b = req.body || {};
  const fullName = String(b.full_name ?? trainee.full_name).trim();
  if (fullName.length < 3) {
    res.status(400).json({ error: 'الاسم الكامل يجب ألا يقل عن 3 أحرف' });
    return;
  }
  db.prepare(
    `UPDATE lms_trainees
     SET full_name = ?, phone = ?, whatsapp = ?, governorate = ?, gender = ?, birth_date = ?,
         qualification = ?, job_title = ?, organization = ?, specialization = ?, bio = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    fullName,
    String(b.phone ?? trainee.phone ?? '').trim(),
    String(b.whatsapp ?? trainee.whatsapp ?? '').trim(),
    String(b.governorate ?? trainee.governorate ?? '').trim(),
    String(b.gender ?? trainee.gender ?? '').trim(),
    String(b.birth_date ?? trainee.birth_date ?? '').trim(),
    String(b.qualification ?? trainee.qualification ?? '').trim(),
    String(b.job_title ?? trainee.job_title ?? '').trim(),
    String(b.organization ?? trainee.organization ?? '').trim(),
    String(b.specialization ?? trainee.specialization ?? '').trim(),
    String(b.bio ?? trainee.bio ?? '').trim(),
    trainee.id
  );
  db.prepare(`UPDATE users SET name = ? WHERE id = ?`).run(fullName, req.user!.userId);
  res.json({ success: true, trainee: getEnrichedTrainee(req.user!.userId), message: 'تم حفظ بيانات الملف الشخصي بنجاح ✓' });
});

router.post('/student/profile/avatar', requireAuth, (req: AuthedRequest, res: Response) => {
  avatarUpload.single('avatar')(req, res, (err: any) => {
    if (err || !req.file) {
      res.status(400).json({ error: err?.message || 'يرجى اختيار صورة بصيغة JPG أو PNG أو WebP' });
      return;
    }
    const trainee = ensureTraineeForUser(req.user!.userId);
    if (!trainee) {
      res.status(404).json({ error: 'ملف المتدرب غير موجود' });
      return;
    }
    safeDeleteUploadedLmsFile(trainee.avatar_url);
    const url = `/uploads/lms/avatars/${req.file.filename}`;
    db.prepare(`UPDATE lms_trainees SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?`).run(url, trainee.id);
    db.prepare(`UPDATE users SET avatar_url = ? WHERE id = ?`).run(url, req.user!.userId);
    res.json({ success: true, avatar_url: url, message: 'تم تحديث الصورة الشخصية ✓' });
  });
});

router.post('/student/profile/link-member', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = ensureTraineeForUser(req.user!.userId);
  const memberNumber = String(req.body?.member_number || '').trim();
  if (!trainee || !memberNumber) {
    res.status(400).json({ error: 'يرجى إدخال رقم العضوية' });
    return;
  }
  const member = db
    .prepare(`SELECT id, user_id, member_number, status FROM members WHERE upper(member_number) = upper(?) LIMIT 1`)
    .get(memberNumber) as any;
  if (!member) {
    res.status(404).json({ error: 'رقم العضوية غير مسجل في المبادرة' });
    return;
  }
  if (member.user_id && Number(member.user_id) !== req.user!.userId) {
    res.status(409).json({ error: 'هذا الرقم مرتبط بحساب آخر بالفعل' });
    return;
  }
  db.prepare(`UPDATE lms_trainees SET member_id = ?, updated_at = datetime('now') WHERE id = ?`).run(member.id, trainee.id);
  db.prepare(`UPDATE members SET user_id = ? WHERE id = ?`).run(req.user!.userId, member.id);
  res.json({ success: true, trainee: getEnrichedTrainee(req.user!.userId), message: `تم ربط حسابك بعضوية المبادرة رقم ${member.member_number} بنجاح ✓` });
});

// ============================================================================
// 8. COURSE EVALUATIONS (PUBLIC SUMMARY + ENROLLED TRAINEE RATING)
// ============================================================================

router.get('/public/courses/:id/evaluations', (req: Request, res: Response) => {
  const courseId = Number(req.params.id);
  if (!Number.isInteger(courseId) || courseId <= 0) {
    res.status(400).json({ error: 'معرف الدورة غير صالح' });
    return;
  }
  const summary = db
    .prepare(
      `SELECT COUNT(*) as total_count,
              ROUND(COALESCE(AVG(rating), 0), 1) as avg_rating,
              ROUND(COALESCE(AVG(instructor_rating), 0), 1) as avg_instructor_rating,
              ROUND(COALESCE(AVG(content_rating), 0), 1) as avg_content_rating
       FROM lms_course_evaluations
       WHERE course_id = ?`
    )
    .get(courseId) as any;

  const reviews = db
    .prepare(
      `SELECT e.id, e.rating, e.instructor_rating, e.content_rating, e.feedback_ar, e.created_at,
              t.full_name as trainee_name, t.avatar_url
       FROM lms_course_evaluations e
       JOIN lms_trainees t ON t.id = e.trainee_id
       WHERE e.course_id = ?
       ORDER BY e.created_at DESC
       LIMIT 30`
    )
    .all(courseId);

  res.json({ summary, reviews });
});

router.post('/student/courses/:id/evaluate', requireAuth, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const trainee = ensureTraineeForUser(req.user!.userId);
  if (!trainee) {
    res.status(404).json({ error: 'ملف المتدرب غير موجود' });
    return;
  }
  const enrolled = db
    .prepare(`SELECT id FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? LIMIT 1`)
    .get(courseId, trainee.id);
  if (!enrolled) {
    res.status(403).json({ error: 'يمكن فقط للمتدربين المسجلين في الدورة إرسال التقييم' });
    return;
  }
  const rating = Math.min(5, Math.max(1, Number(req.body?.rating || 5)));
  const instructorRating = Math.min(5, Math.max(1, Number(req.body?.instructor_rating || rating)));
  const contentRating = Math.min(5, Math.max(1, Number(req.body?.content_rating || rating)));
  const feedbackAr = String(req.body?.feedback_ar || '').trim().slice(0, 1000);

  db.prepare(
    `INSERT INTO lms_course_evaluations (course_id, trainee_id, user_id, rating, instructor_rating, content_rating, feedback_ar)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(course_id, trainee_id) DO UPDATE SET
       rating = excluded.rating,
       instructor_rating = excluded.instructor_rating,
       content_rating = excluded.content_rating,
       feedback_ar = excluded.feedback_ar,
       created_at = datetime('now')`
  ).run(courseId, trainee.id, req.user!.userId, rating, instructorRating, contentRating, feedbackAr);

  res.json({ success: true, message: 'تم حفظ تقييمك للدورة التدريبية بنجاح ✓' });
});

export default router;

