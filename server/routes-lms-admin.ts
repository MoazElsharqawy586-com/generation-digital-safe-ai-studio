import { Router, type NextFunction, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import ExcelJS from 'exceljs';
import { db, generateSafeCode, saveMediaBlob } from './db.ts';
import { type AuthedRequest, logAudit, requireAuth } from './auth.ts';
import { broadcastLiveSync } from './liveSync.ts';
import { resolveBaseUrl, syncPublicSeoFiles } from './seo.ts';
import { issueEligibleCertificatesForProgram } from './academy-db.ts';
import { publishSiteUpdate, removeSiteUpdateBySource } from './updates.ts';

const lmsAdminRouter = Router();

const lmsUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = path.resolve(process.cwd(), 'uploads', 'library');
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
      cb(null, `lms_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
    }
  }),
  limits: { fileSize: 50 * 1024 * 1024 }
});

function hasFullLmsPermission(req: AuthedRequest): boolean {
  if (!req.user) return false;
  if (req.user.adminRole === 'super_admin' || req.user.permissions.includes('*')) return true;
  return req.user.permissions.includes('trainings') || req.user.permissions.includes('lms');
}

function getInstructorForUser(userId: number) {
  return db.prepare('SELECT * FROM lms_instructors WHERE user_id = ? AND is_active = 1').get(userId) as any;
}

function canManageCourse(req: AuthedRequest, courseId: number): { ok: boolean; instructor?: any } {
  if (hasFullLmsPermission(req)) return { ok: true };
  if (!req.user) return { ok: false };
  const inst = getInstructorForUser(req.user.userId);
  if (!inst) return { ok: false };
  const assigned = db
    .prepare(
      `SELECT 1 FROM lms_course_instructors WHERE course_id = ? AND instructor_id = ?
       UNION SELECT 1 FROM trainings WHERE id = ? AND instructor_id = ?`
    )
    .get(courseId, inst.id, courseId, inst.id);
  return { ok: Boolean(assigned), instructor: inst };
}

function requireLmsAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول أولاً' });
    return;
  }
  if (!hasFullLmsPermission(req)) {
    res.status(403).json({ error: 'ليس لديك صلاحية إدارة نظام التدريب LMS' });
    return;
  }
  next();
}

function requireLmsAdminOrInstructor(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول أولاً' });
    return;
  }
  if (hasFullLmsPermission(req) || getInstructorForUser(req.user.userId)) {
    next();
    return;
  }
  res.status(403).json({ error: 'هذه الصلاحية متاحة لإدارة التدريب والمدربين المعتمدين فقط' });
}

function generateNextTraineeNumber(): string {
  const year = new Date().getFullYear();
  const rows = db.prepare('SELECT trainee_number FROM lms_trainees ORDER BY id DESC LIMIT 100').all() as { trainee_number: string }[];
  let maxSeq = 0;
  for (const r of rows) {
    const m = String(r.trainee_number || '').match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (n > maxSeq) maxSeq = n;
    }
  }
  return `TRN-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

function generateCertificateNumber(): string {
  const year = new Date().getFullYear();
  return `SDG-CERT-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

// ==================== LMS FILE UPLOAD ====================
const handleLmsUpload = (req: AuthedRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'لم يتم اختيار ملف صالح للرفع' });
    return;
  }
  const url = `/uploads/library/${req.file.filename}`;
  saveMediaBlob({
    publicUrl: url,
    folder: 'library',
    filename: req.file.filename,
    mimeType: req.file.mimetype,
    buffer: fs.readFileSync(req.file.path)
  });
  res.json({
    url,
    file_name: req.file.originalname,
    file_type: req.file.mimetype,
    file_size: req.file.size,
    mime: req.file.mimetype,
    size: req.file.size
  });
};

lmsAdminRouter.post('/admin/upload', requireAuth, requireLmsAdminOrInstructor, lmsUpload.single('file'), handleLmsUpload);
lmsAdminRouter.post('/admin/upload/:kind', requireAuth, requireLmsAdminOrInstructor, lmsUpload.single('file'), handleLmsUpload);

// ==================== OVERVIEW ====================
lmsAdminRouter.get('/admin/overview', requireAuth, requireLmsAdmin, (_req: AuthedRequest, res: Response) => {
  const coursesCount = (db.prepare('SELECT COUNT(*) c FROM trainings WHERE COALESCE(is_archived, 0) = 0').get() as any).c;
  const publishedCoursesCount = (
    db.prepare('SELECT COUNT(*) c FROM trainings WHERE COALESCE(is_archived, 0) = 0 AND COALESCE(is_published, 1) = 1').get() as any
  ).c;
  const traineesCount = (db.prepare('SELECT COUNT(*) c FROM lms_trainees').get() as any).c;
  const instructorsCount = (db.prepare('SELECT COUNT(*) c FROM lms_instructors WHERE is_active = 1').get() as any).c;
  const pendingApplicationsCount = (
    db.prepare("SELECT COUNT(*) c FROM training_registrations WHERE status IN ('pending', 'under_review', 'waitlist')").get() as any
  ).c;
  const activeEnrollmentsCount = (db.prepare("SELECT COUNT(*) c FROM lms_enrollments WHERE status = 'active'").get() as any).c;
  const examsCount = (db.prepare('SELECT COUNT(*) c FROM lms_exams').get() as any).c;
  const assignmentsCount = (db.prepare('SELECT COUNT(*) c FROM lms_assignments').get() as any).c;
  const certificatesCount = (db.prepare("SELECT COUNT(*) c FROM certificates WHERE status = 'valid'").get() as any).c;

  const recentApplications = db
    .prepare(
      `SELECT r.*, t.title_ar as course_title
       FROM training_registrations r
       LEFT JOIN trainings t ON t.id = r.training_id
       ORDER BY r.id DESC LIMIT 12`
    )
    .all();

  const recentEnrollments = db
    .prepare(
      `SELECT e.*, tr.full_name as trainee_name, tr.trainee_number, t.title_ar as course_title
       FROM lms_enrollments e
       JOIN lms_trainees tr ON tr.id = e.trainee_id
       JOIN trainings t ON t.id = e.course_id
       ORDER BY e.id DESC LIMIT 12`
    )
    .all();

  res.json({
    kpis: {
      coursesCount,
      publishedCoursesCount,
      traineesCount,
      instructorsCount,
      pendingApplicationsCount,
      activeEnrollmentsCount,
      examsCount,
      assignmentsCount,
      certificatesCount
    },
    recentApplications,
    recentEnrollments
  });
});

// ==================== COURSES CRUD & FULL WORKSPACE ====================
lmsAdminRouter.get('/admin/courses', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const includeArchived = req.query.include_archived === '1';
  const rows = db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM lms_modules m WHERE m.course_id = t.id) as modules_count,
              (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id) as lessons_count,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id) as enrollments_count,
              (SELECT COUNT(*) FROM training_registrations r WHERE r.training_id = t.id AND r.status IN ('pending', 'under_review')) as pending_apps_count
       FROM trainings t
       ${includeArchived ? '' : 'WHERE COALESCE(t.is_archived, 0) = 0'}
       ORDER BY t.id DESC`
    )
    .all() as any[];

  const instStmt = db.prepare(
    `SELECT i.id, i.full_name, i.email, i.title_ar, ci.role
     FROM lms_course_instructors ci
     JOIN lms_instructors i ON i.id = ci.instructor_id
     WHERE ci.course_id = ?`
  );

  res.json(rows.map((r) => ({ ...r, instructors: instStmt.all(r.id) })));
});

lmsAdminRouter.post('/admin/courses', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  if (!b.title_ar || !String(b.title_ar).trim()) {
    res.status(400).json({ error: 'عنوان الدورة التدريبية مطلوب' });
    return;
  }
  const slugBase = String(b.slug || b.title_en || `course-${Date.now()}`)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '');
  const slug = `${slugBase || 'course'}-${crypto.randomBytes(2).toString('hex')}`;

  const info = db
    .prepare(
      `INSERT INTO trainings (
        slug, title_ar, title_en, track, trainer_name, description_ar, description_en,
        summary_ar, summary_en, objectives_ar, objectives_en, syllabus_ar, target_audience_ar,
        prerequisites_ar, qualifications_ar, required_docs_ar, pass_requirements_ar, organizer_ar,
        level, duration_text, sessions_count, days_count, program_type, program_status, members_only,
        certificate_template_url, official_signer_name, official_signer_title, signature_url, stamp_url, auto_issue_certificate,
        cover_image, start_date, end_date, registration_deadline,
        hours, delivery_mode, location, location_url, meeting_url, seats_total, external_registration_url,
        registration_status, is_published, allow_public_registration, min_attendance_percent, pass_score_percent, instructor_id, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
    )
    .run(
      slug,
      String(b.title_ar).trim(),
      String(b.title_en || ''),
      String(b.track || 'cybersecurity'),
      String(b.trainer_name || ''),
      String(b.description_ar || b.summary_ar || ''),
      String(b.description_en || ''),
      String(b.summary_ar || ''),
      String(b.summary_en || ''),
      String(b.objectives_ar || ''),
      String(b.objectives_en || ''),
      String(b.syllabus_ar || ''),
      String(b.target_audience_ar || ''),
      String(b.prerequisites_ar || ''),
      String(b.qualifications_ar || ''),
      String(b.required_docs_ar || ''),
      String(b.pass_requirements_ar || ''),
      String(b.organizer_ar || 'مبادرة جيل رقمي آمن'),
      String(b.level || 'beginner'),
      String(b.duration_text || ''),
      Number(b.sessions_count || 0),
      Math.max(1, Number(b.days_count || 1)),
      String(b.program_type || 'course'),
      String(b.program_status || 'upcoming'),
      b.members_only === false || b.members_only === 0 ? 0 : 1,
      String(b.certificate_template_url || b.certificate_image_url || ''),
      String(b.official_signer_name || 'م. معاذ محمود الشرقاوي'),
      String(b.official_signer_title || 'مؤسس ورئيس مبادرة جيل رقمي آمن'),
      String(b.signature_url || ''),
      String(b.stamp_url || ''),
      b.auto_issue_certificate ? 1 : 0,
      String(b.cover_image || ''),
      String(b.start_date || ''),
      String(b.end_date || ''),
      String(b.registration_deadline || ''),
      Number(b.hours ?? 12),
      String(b.delivery_mode || 'hybrid'),
      String(b.location || ''),
      String(b.location_url || ''),
      String(b.meeting_url || ''),
      Number(b.seats_total ?? 50),
      String(b.external_registration_url || ''),
      String(b.registration_status || 'open'),
      b.is_published !== false ? 1 : 0,
      b.allow_public_registration !== false ? 1 : 0,
      Number(b.min_attendance_percent ?? 75),
      Number(b.pass_score_percent ?? 60),
      b.instructor_id ? Number(b.instructor_id) : null
    );

  const courseId = Number(info.lastInsertRowid);
  if (b.instructor_id) {
    db.prepare('INSERT OR IGNORE INTO lms_course_instructors (course_id, instructor_id, role) VALUES (?, ?, ?)').run(
      courseId,
      Number(b.instructor_id),
      'lead'
    );
  }
  logAudit(req, 'create', 'lms_course', courseId, { title_ar: b.title_ar });
  const createdCourse = db.prepare('SELECT * FROM trainings WHERE id = ?').get(courseId) as any;
  publishSiteUpdate({
    sourceKey: `training:${courseId}`,
    updateType: 'training',
    badgeAr: 'دورة تدريبية جديدة',
    titleAr: createdCourse.title_ar,
    titleEn: createdCourse.title_en || '',
    summaryAr: createdCourse.summary_ar || createdCourse.description_ar || '',
    summaryEn: createdCourse.description_en || '',
    imageUrl: createdCourse.cover_image || '',
    targetUrl: `/courses/${courseId}`,
    isPublished: Number(createdCourse.is_published ?? 1) === 1 && Number(createdCourse.is_archived ?? 0) === 0,
    notifySubscribers: Number(createdCourse.is_published ?? 1) === 1 && Number(createdCourse.is_archived ?? 0) === 0,
    triggeredBy: req.user?.email || 'auto_lms_create'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('trainings');
  res.status(201).json(createdCourse);
});

lmsAdminRouter.patch('/admin/courses/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const access = canManageCourse(req, id);
  if (!access.ok) {
    res.status(403).json({ error: 'ليس لديك صلاحية تعديل هذه الدورة' });
    return;
  }
  const existing = db.prepare('SELECT * FROM trainings WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الدورة غير موجودة' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE trainings SET
      title_ar = ?, title_en = ?, track = ?, trainer_name = ?, description_ar = ?, description_en = ?,
      summary_ar = ?, summary_en = ?, objectives_ar = ?, objectives_en = ?, syllabus_ar = ?,
      target_audience_ar = ?, prerequisites_ar = ?, qualifications_ar = ?, required_docs_ar = ?,
      pass_requirements_ar = ?, organizer_ar = ?, level = ?, duration_text = ?, sessions_count = ?,
      days_count = ?, program_type = ?, program_status = ?, members_only = ?,
      certificate_template_url = ?, official_signer_name = ?, official_signer_title = ?,
      signature_url = ?, stamp_url = ?, auto_issue_certificate = ?,
      cover_image = ?, start_date = ?, end_date = ?, registration_deadline = ?, hours = ?,
      delivery_mode = ?, location = ?, location_url = ?, meeting_url = ?, seats_total = ?,
      external_registration_url = ?, registration_status = ?, is_published = ?, is_archived = ?,
      allow_public_registration = ?, min_attendance_percent = ?, pass_score_percent = ?,
      instructor_id = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.track ?? existing.track,
    b.trainer_name ?? existing.trainer_name,
    b.description_ar ?? existing.description_ar,
    b.description_en ?? existing.description_en,
    b.summary_ar ?? existing.summary_ar ?? '',
    b.summary_en ?? existing.summary_en ?? '',
    b.objectives_ar ?? existing.objectives_ar ?? '',
    b.objectives_en ?? existing.objectives_en ?? '',
    b.syllabus_ar ?? existing.syllabus_ar ?? '',
    b.target_audience_ar ?? existing.target_audience_ar ?? '',
    b.prerequisites_ar ?? existing.prerequisites_ar ?? '',
    b.qualifications_ar ?? existing.qualifications_ar ?? '',
    b.required_docs_ar ?? existing.required_docs_ar ?? '',
    b.pass_requirements_ar ?? existing.pass_requirements_ar ?? '',
    b.organizer_ar ?? existing.organizer_ar ?? 'مبادرة جيل رقمي آمن',
    b.level ?? existing.level ?? 'beginner',
    b.duration_text ?? existing.duration_text ?? '',
    b.sessions_count !== undefined ? Number(b.sessions_count) : Number(existing.sessions_count || 0),
    b.days_count !== undefined ? Math.max(1, Number(b.days_count)) : Math.max(1, Number(existing.days_count || 1)),
    b.program_type ?? existing.program_type ?? 'course',
    b.program_status ?? existing.program_status ?? 'upcoming',
    b.members_only !== undefined ? (b.members_only ? 1 : 0) : existing.members_only ?? 1,
    b.certificate_template_url ?? existing.certificate_template_url ?? '',
    b.official_signer_name ?? existing.official_signer_name ?? 'م. معاذ محمود الشرقاوي',
    b.official_signer_title ?? existing.official_signer_title ?? 'مؤسس ورئيس مبادرة جيل رقمي آمن',
    b.signature_url ?? existing.signature_url ?? '',
    b.stamp_url ?? existing.stamp_url ?? '',
    b.auto_issue_certificate !== undefined ? (b.auto_issue_certificate ? 1 : 0) : existing.auto_issue_certificate ?? 0,
    b.cover_image ?? existing.cover_image,
    b.start_date ?? existing.start_date,
    b.end_date ?? existing.end_date ?? '',
    b.registration_deadline ?? existing.registration_deadline ?? '',
    b.hours !== undefined ? Number(b.hours) : existing.hours,
    b.delivery_mode ?? existing.delivery_mode,
    b.location ?? existing.location ?? '',
    b.location_url ?? existing.location_url ?? '',
    b.meeting_url ?? existing.meeting_url ?? '',
    b.seats_total !== undefined ? Number(b.seats_total) : existing.seats_total,
    b.external_registration_url ?? existing.external_registration_url,
    b.registration_status ?? existing.registration_status,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published ?? 1,
    b.is_archived !== undefined ? (b.is_archived ? 1 : 0) : existing.is_archived ?? 0,
    b.allow_public_registration !== undefined ? (b.allow_public_registration ? 1 : 0) : existing.allow_public_registration ?? 1,
    b.min_attendance_percent !== undefined ? Number(b.min_attendance_percent) : existing.min_attendance_percent ?? 75,
    b.pass_score_percent !== undefined ? Number(b.pass_score_percent) : existing.pass_score_percent ?? 60,
    b.instructor_id !== undefined ? (b.instructor_id ? Number(b.instructor_id) : null) : existing.instructor_id,
    id
  );
  logAudit(req, 'update', 'lms_course', id);
  const updatedCourse = db.prepare('SELECT * FROM trainings WHERE id = ?').get(id) as any;
  publishSiteUpdate({
    sourceKey: `training:${id}`,
    updateType: 'training',
    badgeAr: 'تحديث دورة تدريبية',
    titleAr: updatedCourse.title_ar,
    titleEn: updatedCourse.title_en || '',
    summaryAr: updatedCourse.summary_ar || updatedCourse.description_ar || '',
    summaryEn: updatedCourse.description_en || '',
    imageUrl: updatedCourse.cover_image || '',
    targetUrl: `/courses/${id}`,
    isPublished: Number(updatedCourse.is_published ?? 1) === 1 && Number(updatedCourse.is_archived ?? 0) === 0,
    notifySubscribers:
      (Number(existing.is_published ?? 0) === 0 || Number(existing.is_archived ?? 0) === 1) &&
      Number(updatedCourse.is_published ?? 1) === 1 &&
      Number(updatedCourse.is_archived ?? 0) === 0,
    triggeredBy: req.user?.email || 'auto_lms_publish'
  });
  syncPublicSeoFiles();
  broadcastLiveSync('trainings');
  res.json(updatedCourse);
});

lmsAdminRouter.delete('/admin/courses/:id', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const hard = req.query.hard === '1';
  if (hard) {
    db.prepare('DELETE FROM trainings WHERE id = ?').run(id);
  } else {
    db.prepare("UPDATE trainings SET is_archived = 1, is_published = 0, registration_status = 'closed', updated_at = datetime('now') WHERE id = ?").run(id);
  }
  removeSiteUpdateBySource(`training:${id}`);
  logAudit(req, hard ? 'delete' : 'archive', 'lms_course', id);
  syncPublicSeoFiles();
  broadcastLiveSync('trainings');
  res.json({ success: true });
});

lmsAdminRouter.get(['/admin/courses/:id/full', '/manage/courses/:id/full'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const access = canManageCourse(req, courseId);
  if (!access.ok) {
    res.status(403).json({ error: 'ليس لديك صلاحية الوصول لهذه الدورة' });
    return;
  }
  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(courseId) as any;
  if (!course) {
    res.status(404).json({ error: 'الدورة غير موجودة' });
    return;
  }

  const modules = db.prepare('SELECT * FROM lms_modules WHERE course_id = ? ORDER BY sort_order ASC, id ASC').all(courseId) as any[];
  const lessons = db.prepare('SELECT * FROM lms_lessons WHERE course_id = ? ORDER BY sort_order ASC, id ASC').all(courseId) as any[];
  const attachments = db.prepare('SELECT * FROM lms_lesson_attachments WHERE course_id = ? ORDER BY id ASC').all(courseId) as any[];

  const enrichedModules = modules.map((m) => ({
    ...m,
    lessons: lessons
      .filter((l) => Number(l.module_id) === Number(m.id))
      .map((l) => ({
        ...l,
        attachments: attachments.filter((a) => Number(a.lesson_id) === Number(l.id))
      }))
  }));

  const formFields = db
    .prepare('SELECT * FROM lms_course_form_fields WHERE course_id = ? ORDER BY sort_order ASC, id ASC')
    .all(courseId);

  const instructors = db
    .prepare(
      `SELECT i.*, ci.role as course_role
       FROM lms_course_instructors ci
       JOIN lms_instructors i ON i.id = ci.instructor_id
       WHERE ci.course_id = ?`
    )
    .all(courseId);

  const enrollments = db
    .prepare(
      `SELECT e.*, tr.trainee_number, tr.full_name, tr.email, tr.phone, tr.governorate
       FROM lms_enrollments e
       JOIN lms_trainees tr ON tr.id = e.trainee_id
       WHERE e.course_id = ?
       ORDER BY e.id DESC`
    )
    .all(courseId);

  const applications = db
    .prepare('SELECT * FROM training_registrations WHERE training_id = ? ORDER BY id DESC')
    .all(courseId);

  const exams = db.prepare('SELECT * FROM lms_exams WHERE course_id = ? ORDER BY id DESC').all(courseId) as any[];
  const qStmt = db.prepare('SELECT * FROM lms_exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC');
  const attemptsCountStmt = db.prepare('SELECT COUNT(*) c FROM lms_exam_attempts WHERE exam_id = ?');
  const enrichedExams = exams.map((ex) => ({
    ...ex,
    questions: qStmt.all(ex.id),
    attempts_count: (attemptsCountStmt.get(ex.id) as any).c
  }));

  const attempts = db
    .prepare(
      `SELECT a.*, ex.title_ar as exam_title, tr.full_name as trainee_name, tr.trainee_number
       FROM lms_exam_attempts a
       JOIN lms_exams ex ON ex.id = a.exam_id
       JOIN lms_trainees tr ON tr.id = a.trainee_id
       WHERE a.course_id = ?
       ORDER BY a.id DESC`
    )
    .all(courseId);

  const assignments = db
    .prepare(
      `SELECT a.*, (SELECT COUNT(*) FROM lms_assignment_submissions s WHERE s.assignment_id = a.id) as submissions_count
       FROM lms_assignments a WHERE a.course_id = ? ORDER BY a.id DESC`
    )
    .all(courseId);

  const submissions = db
    .prepare(
      `SELECT s.*, asg.title_ar as assignment_title, asg.max_score, tr.full_name as trainee_name, tr.trainee_number
       FROM lms_assignment_submissions s
       JOIN lms_assignments asg ON asg.id = s.assignment_id
       JOIN lms_trainees tr ON tr.id = s.trainee_id
       WHERE s.course_id = ?
       ORDER BY s.id DESC`
    )
    .all(courseId);

  const attendanceSessions = db
    .prepare(
      `SELECT s.*, (SELECT COUNT(*) FROM lms_attendance_records ar WHERE ar.session_id = s.id AND ar.status = 'present') as present_count
       FROM lms_attendance_sessions s WHERE s.course_id = ? ORDER BY s.session_date DESC, s.id DESC`
    )
    .all(courseId);

  const announcements = db
    .prepare('SELECT * FROM lms_announcements WHERE course_id = ? ORDER BY is_pinned DESC, id DESC')
    .all(courseId);

  const evaluations = db
    .prepare(
      `SELECT ev.*, tr.full_name as trainee_name
       FROM lms_course_evaluations ev
       JOIN lms_trainees tr ON tr.id = ev.trainee_id
       WHERE ev.course_id = ? ORDER BY ev.id DESC`
    )
    .all(courseId);

  res.json({
    course,
    modules: enrichedModules,
    formFields,
    instructors,
    enrollments,
    applications,
    exams: enrichedExams,
    attempts,
    assignments,
    submissions,
    attendanceSessions,
    sessions: attendanceSessions,
    announcements,
    evaluations
  });
});

// ==================== MODULES, LESSONS, ATTACHMENTS & FORM BUILDER ====================
lmsAdminRouter.post(['/admin/courses/:courseId/modules', '/manage/courses/:courseId/modules'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req, courseId).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const info = db
    .prepare('INSERT INTO lms_modules (course_id, title_ar, title_en, description_ar, sort_order, is_published) VALUES (?, ?, ?, ?, ?, ?)')
    .run(courseId, String(b.title_ar || 'وحدة تدريبية'), String(b.title_en || ''), String(b.description_ar || ''), Number(b.sort_order ?? 0), b.is_published !== false ? 1 : 0);
  res.status(201).json(db.prepare('SELECT * FROM lms_modules WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.patch('/admin/modules/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lms_modules WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الوحدة غير موجودة' });
    return;
  }
  if (!canManageCourse(req, existing.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  db.prepare('UPDATE lms_modules SET title_ar = ?, title_en = ?, description_ar = ?, sort_order = ?, is_published = ? WHERE id = ?').run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.description_ar ?? existing.description_ar,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    id
  );
  res.json(db.prepare('SELECT * FROM lms_modules WHERE id = ?').get(id));
});

lmsAdminRouter.delete(['/admin/modules/:id', '/manage/modules/:id'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lms_modules WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الوحدة غير موجودة' });
    return;
  }
  if (!canManageCourse(req, existing.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('DELETE FROM lms_modules WHERE id = ?').run(id);
  res.json({ success: true });
});

lmsAdminRouter.post('/manage/courses/:courseId/lessons', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req, courseId).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const moduleId = Number(b.module_id || 0);
  const mod = moduleId
    ? (db.prepare('SELECT * FROM lms_modules WHERE id = ? AND course_id = ?').get(moduleId, courseId) as any)
    : (db.prepare('SELECT * FROM lms_modules WHERE course_id = ? ORDER BY sort_order ASC, id ASC LIMIT 1').get(courseId) as any);
  if (!mod) {
    res.status(404).json({ error: 'الوحدة غير موجودة داخل هذه الدورة' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO lms_lessons (course_id, module_id, title_ar, title_en, lesson_type, summary_ar, content_ar, video_url, meeting_url, scheduled_at, duration_minutes, is_free_preview, is_published, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      courseId,
      mod.id,
      String(b.title_ar || 'درس جديد'),
      String(b.title_en || ''),
      String(b.lesson_type || 'video'),
      String(b.summary_ar || ''),
      String(b.content_ar || ''),
      String(b.video_url || ''),
      String(b.meeting_url || ''),
      String(b.scheduled_at || ''),
      Number(b.duration_minutes ?? 20),
      b.is_free_preview ? 1 : 0,
      b.is_published !== false ? 1 : 0,
      Number(b.sort_order ?? 0)
    );
  res.status(201).json(db.prepare('SELECT * FROM lms_lessons WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.post('/admin/modules/:moduleId/lessons', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const moduleId = Number(req.params.moduleId);
  const mod = db.prepare('SELECT * FROM lms_modules WHERE id = ?').get(moduleId) as any;
  if (!mod) {
    res.status(404).json({ error: 'الوحدة غير موجودة' });
    return;
  }
  if (!canManageCourse(req, mod.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const info = db
    .prepare(
      `INSERT INTO lms_lessons (course_id, module_id, title_ar, title_en, lesson_type, summary_ar, content_ar, video_url, meeting_url, scheduled_at, duration_minutes, is_free_preview, is_published, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      mod.course_id,
      moduleId,
      String(b.title_ar || 'درس جديد'),
      String(b.title_en || ''),
      String(b.lesson_type || 'video'),
      String(b.summary_ar || ''),
      String(b.content_ar || ''),
      String(b.video_url || ''),
      String(b.meeting_url || ''),
      String(b.scheduled_at || ''),
      Number(b.duration_minutes ?? 20),
      b.is_free_preview ? 1 : 0,
      b.is_published !== false ? 1 : 0,
      Number(b.sort_order ?? 0)
    );
  res.status(201).json(db.prepare('SELECT * FROM lms_lessons WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.patch('/admin/lessons/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lms_lessons WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الدرس غير موجود' });
    return;
  }
  if (!canManageCourse(req, existing.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE lms_lessons SET title_ar = ?, title_en = ?, lesson_type = ?, summary_ar = ?, content_ar = ?,
      video_url = ?, meeting_url = ?, scheduled_at = ?, duration_minutes = ?, is_free_preview = ?, is_published = ?, sort_order = ?
     WHERE id = ?`
  ).run(
    b.title_ar ?? existing.title_ar,
    b.title_en ?? existing.title_en,
    b.lesson_type ?? existing.lesson_type,
    b.summary_ar ?? existing.summary_ar,
    b.content_ar ?? existing.content_ar,
    b.video_url ?? existing.video_url,
    b.meeting_url ?? existing.meeting_url,
    b.scheduled_at ?? existing.scheduled_at,
    b.duration_minutes !== undefined ? Number(b.duration_minutes) : existing.duration_minutes,
    b.is_free_preview !== undefined ? (b.is_free_preview ? 1 : 0) : existing.is_free_preview,
    b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published,
    b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
    id
  );
  res.json(db.prepare('SELECT * FROM lms_lessons WHERE id = ?').get(id));
});

lmsAdminRouter.delete(['/admin/lessons/:id', '/manage/lessons/:id'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lms_lessons WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'الدرس غير موجود' });
    return;
  }
  if (!canManageCourse(req, existing.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('DELETE FROM lms_lessons WHERE id = ?').run(id);
  res.json({ success: true });
});

lmsAdminRouter.post(['/admin/lessons/:lessonId/attachments', '/manage/lessons/:lessonId/attachments'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const lessonId = Number(req.params.lessonId);
  const lesson = db.prepare('SELECT * FROM lms_lessons WHERE id = ?').get(lessonId) as any;
  if (!lesson) {
    res.status(404).json({ error: 'الدرس غير موجود' });
    return;
  }
  if (!canManageCourse(req, lesson.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const info = db
    .prepare(
      `INSERT INTO lms_lesson_attachments (lesson_id, course_id, title_ar, file_url, file_name, file_type, file_size, allow_download)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      lessonId,
      lesson.course_id,
      String(b.title_ar || b.file_name || 'ملف مرفق'),
      String(b.file_url || ''),
      String(b.file_name || ''),
      String(b.file_type || ''),
      Number(b.file_size || 0),
      b.allow_download !== false ? 1 : 0
    );
  res.status(201).json(db.prepare('SELECT * FROM lms_lesson_attachments WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.delete('/admin/attachments/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lms_lesson_attachments WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'المرفق غير موجود' });
    return;
  }
  if (!canManageCourse(req, existing.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('DELETE FROM lms_lesson_attachments WHERE id = ?').run(id);
  res.json({ success: true });
});

lmsAdminRouter.put('/admin/courses/:courseId/form-fields', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  const fields = Array.isArray(req.body?.fields) ? req.body.fields : [];
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM lms_course_form_fields WHERE course_id = ?').run(courseId);
    const ins = db.prepare(
      `INSERT INTO lms_course_form_fields (course_id, field_key, label_ar, label_en, field_type, placeholder_ar, options_json, is_required, max_file_mb, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    fields.forEach((f: any, idx: number) => {
      ins.run(
        courseId,
        String(f.field_key || `field_${idx + 1}`),
        String(f.label_ar || `سؤال ${idx + 1}`),
        String(f.label_en || ''),
        String(f.field_type || 'text'),
        String(f.placeholder_ar || ''),
        Array.isArray(f.options) ? JSON.stringify(f.options) : String(f.options_json || '[]'),
        f.is_required ? 1 : 0,
        Number(f.max_file_mb || 5),
        Number(f.sort_order ?? idx),
        f.is_active !== false ? 1 : 0
      );
    });
  });
  tx();
  res.json(db.prepare('SELECT * FROM lms_course_form_fields WHERE course_id = ? ORDER BY sort_order ASC, id ASC').all(courseId));
});

// ==================== INSTRUCTORS MANAGEMENT ====================
lmsAdminRouter.get('/admin/instructors', requireAuth, requireLmsAdmin, (_req: AuthedRequest, res: Response) => {
  const list = db
    .prepare(
      `SELECT i.*,
              (SELECT COUNT(*) FROM lms_course_instructors ci WHERE ci.instructor_id = i.id) as courses_count
       FROM lms_instructors i ORDER BY i.id DESC`
    )
    .all();
  res.json(list);
});

lmsAdminRouter.post('/admin/instructors', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const fullName = String(b.full_name || '').trim();
  if (!fullName || !email) {
    res.status(400).json({ error: 'اسم المدرب وبريده الإلكتروني مطلوبان' });
    return;
  }

  let userRow = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email) as any;
  if (!userRow && b.password && String(b.password).length >= 8) {
    const hash = bcrypt.hashSync(String(b.password), 12);
    const u = db
      .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'instructor', 'active')")
      .run(fullName, email, hash);
    userRow = { id: Number(u.lastInsertRowid) };
  }

  const info = db
    .prepare(
      `INSERT INTO lms_instructors (user_id, full_name, email, phone, title_ar, specialization, qualifications, experience_summary, avatar_url, can_manage_content, can_manage_exams, can_grade, can_manage_attendance, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userRow?.id || null,
      fullName,
      email,
      String(b.phone || ''),
      String(b.title_ar || 'مدرب معتمد'),
      String(b.specialization || ''),
      String(b.qualifications || ''),
      String(b.experience_summary || ''),
      String(b.avatar_url || ''),
      b.can_manage_content !== false ? 1 : 0,
      b.can_manage_exams !== false ? 1 : 0,
      b.can_grade !== false ? 1 : 0,
      b.can_manage_attendance !== false ? 1 : 0,
      b.is_active !== false ? 1 : 0
    );
  logAudit(req, 'create', 'lms_instructor', info.lastInsertRowid, { email });
  res.status(201).json(db.prepare('SELECT * FROM lms_instructors WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.patch('/admin/instructors/:id', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lms_instructors WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'المدرب غير موجود' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE lms_instructors SET
      full_name = ?, phone = ?, title_ar = ?, specialization = ?, qualifications = ?,
      experience_summary = ?, avatar_url = ?, can_manage_content = ?, can_manage_exams = ?,
      can_grade = ?, can_manage_attendance = ?, is_active = ?
     WHERE id = ?`
  ).run(
    b.full_name ?? existing.full_name,
    b.phone ?? existing.phone,
    b.title_ar ?? existing.title_ar,
    b.specialization ?? existing.specialization,
    b.qualifications ?? existing.qualifications,
    b.experience_summary ?? existing.experience_summary,
    b.avatar_url ?? existing.avatar_url,
    b.can_manage_content !== undefined ? (b.can_manage_content ? 1 : 0) : existing.can_manage_content,
    b.can_manage_exams !== undefined ? (b.can_manage_exams ? 1 : 0) : existing.can_manage_exams,
    b.can_grade !== undefined ? (b.can_grade ? 1 : 0) : existing.can_grade,
    b.can_manage_attendance !== undefined ? (b.can_manage_attendance ? 1 : 0) : existing.can_manage_attendance,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  if (b.password && String(b.password).length >= 8 && existing.user_id) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(b.password), 12), existing.user_id);
  }
  res.json(db.prepare('SELECT * FROM lms_instructors WHERE id = ?').get(id));
});

lmsAdminRouter.delete('/admin/instructors/:id', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  db.prepare('DELETE FROM lms_instructors WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
});

lmsAdminRouter.put('/admin/courses/:courseId/instructors', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  const ids: number[] = Array.isArray(req.body?.instructor_ids) ? req.body.instructor_ids.map(Number).filter(Boolean) : [];
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM lms_course_instructors WHERE course_id = ?').run(courseId);
    const ins = db.prepare('INSERT OR IGNORE INTO lms_course_instructors (course_id, instructor_id, role) VALUES (?, ?, ?)');
    ids.forEach((instId, idx) => ins.run(courseId, instId, idx === 0 ? 'lead' : 'co_instructor'));
    if (ids[0]) {
      const lead = db.prepare('SELECT full_name FROM lms_instructors WHERE id = ?').get(ids[0]) as any;
      db.prepare('UPDATE trainings SET instructor_id = ?, trainer_name = COALESCE(?, trainer_name) WHERE id = ?').run(
        ids[0],
        lead?.full_name || null,
        courseId
      );
    }
  });
  tx();
  res.json({ success: true });
});

// ==================== APPLICATIONS APPROVAL GATE ====================
lmsAdminRouter.get('/admin/applications', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const courseId = req.query.course_id ? Number(req.query.course_id) : null;
  const status = String(req.query.status || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  let sql = `
    SELECT r.*, t.title_ar as course_title
    FROM training_registrations r
    LEFT JOIN trainings t ON t.id = r.training_id
    WHERE 1=1
  `;
  const params: any[] = [];
  if (courseId) {
    sql += ' AND r.training_id = ?';
    params.push(courseId);
  }
  if (status && status !== 'all') {
    sql += ' AND r.status = ?';
    params.push(status);
  }
  if (q) {
    sql += ' AND (lower(r.full_name) LIKE ? OR lower(r.email) LIKE ? OR r.phone LIKE ? OR lower(r.application_number) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ' ORDER BY r.id DESC LIMIT 300';
  res.json(db.prepare(sql).all(...params));
});

lmsAdminRouter.patch('/admin/applications/:id/review', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const reg = db.prepare('SELECT * FROM training_registrations WHERE id = ?').get(id) as any;
  if (!reg) {
    res.status(404).json({ error: 'طلب التسجيل غير موجود' });
    return;
  }
  const b = req.body || {};
  const nextStatus = String(b.status || reg.status);
  const allowed = new Set(['pending', 'under_review', 'accepted', 'rejected', 'waitlist', 'confirmed', 'completed']);
  if (!allowed.has(nextStatus)) {
    res.status(400).json({ error: 'حالة غير صالحة' });
    return;
  }

  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(reg.training_id) as any;
  let createdTrainee: any = null;
  let tempPassword: string | null = null;

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE training_registrations
       SET status = ?, admin_notes = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextStatus,
      String(b.admin_notes ?? reg.admin_notes ?? ''),
      String(b.rejection_reason ?? reg.rejection_reason ?? ''),
      req.user?.email || 'admin',
      id
    );

    db.prepare(
      'INSERT INTO lms_application_logs (registration_id, old_status, new_status, note, actor_email) VALUES (?, ?, ?, ?, ?)'
    ).run(id, reg.status, nextStatus, String(b.admin_notes || b.rejection_reason || ''), req.user?.email || 'admin');

    if (nextStatus === 'accepted' || nextStatus === 'confirmed') {
      const email = String(reg.email || '').trim().toLowerCase();
      let user = email ? (db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email) as any) : null;
      if (!user && email) {
        const rawPwd = String(b.initial_password || reg.phone || 'SafeDigital@2026');
        tempPassword = rawPwd;
        const hash = bcrypt.hashSync(rawPwd, 12);
        const uInfo = db
          .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'student', 'active')")
          .run(reg.full_name, email, hash);
        user = { id: Number(uInfo.lastInsertRowid), email };
      }

      let trainee =
        (user?.id ? (db.prepare('SELECT * FROM lms_trainees WHERE user_id = ?').get(user.id) as any) : null) ||
        (email ? (db.prepare('SELECT * FROM lms_trainees WHERE lower(email) = lower(?)').get(email) as any) : null);

      if (!trainee) {
        const matchedMember = reg.member_number
          ? (db.prepare('SELECT id FROM members WHERE member_number = ?').get(reg.member_number) as any)
          : email
            ? (db.prepare('SELECT id FROM members WHERE lower(email) = lower(?)').get(email) as any)
            : null;
        const traineeNumber = generateNextTraineeNumber();
        const tInfo = db
          .prepare(
            `INSERT INTO lms_trainees (user_id, member_id, trainee_number, full_name, email, phone, whatsapp, governorate, gender, birth_date, qualification, job_title, organization, specialization, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
          )
          .run(
            user?.id || null,
            matchedMember?.id || null,
            traineeNumber,
            reg.full_name,
            email,
            reg.phone || '',
            reg.whatsapp || '',
            reg.governorate || '',
            reg.gender || '',
            reg.birth_date || '',
            reg.qualification || '',
            reg.job_title || '',
            reg.organization || '',
            reg.specialization || ''
          );
        trainee = db.prepare('SELECT * FROM lms_trainees WHERE id = ?').get(tInfo.lastInsertRowid);
      } else if (user?.id && !trainee.user_id) {
        db.prepare('UPDATE lms_trainees SET user_id = ? WHERE id = ?').run(user.id, trainee.id);
      }

      createdTrainee = trainee;
      db.prepare('UPDATE training_registrations SET user_id = ?, trainee_id = ? WHERE id = ?').run(user?.id || null, trainee.id, id);

      const existingEnr = db
        .prepare('SELECT id FROM lms_enrollments WHERE course_id = ? AND trainee_id = ?')
        .get(reg.training_id, trainee.id);
      if (!existingEnr) {
        db.prepare(
          `INSERT INTO lms_enrollments (course_id, trainee_id, user_id, registration_id, status)
           VALUES (?, ?, ?, ?, 'active')`
        ).run(reg.training_id, trainee.id, user?.id || null, id);
        db.prepare('UPDATE trainings SET seats_taken = (SELECT COUNT(*) FROM lms_enrollments WHERE course_id = ?) WHERE id = ?').run(
          reg.training_id,
          reg.training_id
        );
      }

      if (email) {
        db.prepare(
          `INSERT INTO notifications (target_email, user_id, course_id, title_ar, message_ar, ref_type, ref_id, action_url, category)
           VALUES (?, ?, ?, ?, ?, 'lms_course', ?, ?, 'lms')`
        ).run(
          email,
          user?.id || null,
          reg.training_id,
          `تم قبولك في الدورة: ${course?.title_ar || ''}`,
          `تم اعتماد التحاقك بنجاح (${trainee.trainee_number}). يمكنك الآن الدخول إلى بوابة المتدرب ومتابعة الدروس.`,
          String(reg.training_id),
          `/student-portal/courses/${reg.training_id}`
        );
      }
    }
  });

  tx();
  logAudit(req, 'review_lms_application', 'training_registration', id, { status: nextStatus });
  broadcastLiveSync('trainings');
  res.json({
    success: true,
    trainee: createdTrainee,
    tempPassword,
    message: nextStatus === 'accepted' ? 'تم قبول المتقدم وتفعيل قيده في الدورة بنجاح ✓' : 'تم تحديث حالة الطلب بنجاح ✓'
  });
});

// ==================== TRAINEES & ENROLLMENTS ====================
lmsAdminRouter.get('/admin/trainees', requireAuth, requireLmsAdmin, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT tr.*,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.trainee_id = tr.id) as enrollments_count
       FROM lms_trainees tr ORDER BY tr.id DESC`
    )
    .all();
  res.json(rows);
});

lmsAdminRouter.post('/admin/trainees', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const fullName = String(b.full_name || '').trim();
  if (!fullName || !email) {
    res.status(400).json({ error: 'الاسم والبريد الإلكتروني مطلوبان' });
    return;
  }

  let user = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email) as any;
  if (!user) {
    const hash = bcrypt.hashSync(String(b.password || b.phone || 'SafeDigital@2026'), 12);
    const uInfo = db
      .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'student', 'active')")
      .run(fullName, email, hash);
    user = { id: Number(uInfo.lastInsertRowid) };
  }

  const traineeNumber = generateNextTraineeNumber();
  const info = db
    .prepare(
      `INSERT INTO lms_trainees (user_id, trainee_number, full_name, email, phone, whatsapp, governorate, qualification, organization, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
    )
    .run(
      user.id,
      traineeNumber,
      fullName,
      email,
      String(b.phone || ''),
      String(b.whatsapp || ''),
      String(b.governorate || ''),
      String(b.qualification || ''),
      String(b.organization || '')
    );

  if (b.course_id) {
    db.prepare('INSERT OR IGNORE INTO lms_enrollments (course_id, trainee_id, user_id, status) VALUES (?, ?, ?, ?)').run(
      Number(b.course_id),
      info.lastInsertRowid,
      user.id,
      'active'
    );
  }
  res.status(201).json(db.prepare('SELECT * FROM lms_trainees WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.patch('/admin/trainees/:id', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lms_trainees WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'المتدرب غير موجود' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE lms_trainees SET full_name = ?, phone = ?, governorate = ?, qualification = ?, organization = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    b.full_name ?? existing.full_name,
    b.phone ?? existing.phone,
    b.governorate ?? existing.governorate,
    b.qualification ?? existing.qualification,
    b.organization ?? existing.organization,
    b.status ?? existing.status,
    id
  );
  if (b.password && String(b.password).length >= 8 && existing.user_id) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(b.password), 12), existing.user_id);
  }
  res.json(db.prepare('SELECT * FROM lms_trainees WHERE id = ?').get(id));
});

lmsAdminRouter.post('/admin/courses/:courseId/enroll', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  const traineeId = Number(req.body?.trainee_id || 0);
  const trainee = db.prepare('SELECT * FROM lms_trainees WHERE id = ?').get(traineeId) as any;
  if (!trainee) {
    res.status(404).json({ error: 'المتدرب غير موجود' });
    return;
  }
  db.prepare("INSERT OR IGNORE INTO lms_enrollments (course_id, trainee_id, user_id, status) VALUES (?, ?, ?, 'active')").run(
    courseId,
    traineeId,
    trainee.user_id || null
  );
  db.prepare('UPDATE trainings SET seats_taken = (SELECT COUNT(*) FROM lms_enrollments WHERE course_id = ?) WHERE id = ?').run(
    courseId,
    courseId
  );
  res.json({ success: true });
});

// ==================== EXAMS & QUESTIONS ====================
lmsAdminRouter.post(['/admin/courses/:courseId/exams', '/manage/courses/:courseId/exams'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req, courseId).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const info = db
    .prepare(
      `INSERT INTO lms_exams (course_id, title_ar, description_ar, exam_type, scheduled_at, due_at, duration_minutes, pass_score, max_attempts, shuffle_questions, show_results_immediately, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      courseId,
      String(b.title_ar || 'اختبار تدريبي'),
      String(b.description_ar || ''),
      String(b.exam_type || 'quiz'),
      String(b.scheduled_at || ''),
      String(b.due_at || ''),
      Number(b.duration_minutes ?? 30),
      Number(b.pass_score ?? 60),
      Number(b.max_attempts ?? 1),
      b.shuffle_questions ? 1 : 0,
      b.show_results_immediately !== false ? 1 : 0,
      b.is_published !== false ? 1 : 0
    );
  res.status(201).json(db.prepare('SELECT * FROM lms_exams WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.delete('/admin/exams/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM lms_exams WHERE id = ?').get(id) as any;
  if (!ex || !canManageCourse(req, ex.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('DELETE FROM lms_exams WHERE id = ?').run(id);
  res.json({ success: true });
});

lmsAdminRouter.post(['/admin/exams/:examId/questions', '/manage/exams/:examId/questions'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const examId = Number(req.params.examId);
  const ex = db.prepare('SELECT * FROM lms_exams WHERE id = ?').get(examId) as any;
  if (!ex || !canManageCourse(req, ex.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const parsedOptions = Array.isArray(b.options)
    ? JSON.stringify(b.options)
    : typeof b.options_text === 'string' && b.options_text.trim()
      ? JSON.stringify(
          b.options_text
            .split(/\r?\n/)
            .map((s: string) => s.trim())
            .filter(Boolean)
        )
      : String(b.options_json || '[]');
  const info = db
    .prepare(
      `INSERT INTO lms_exam_questions (exam_id, question_type, question_text, options_json, correct_answer, points, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      examId,
      String(b.question_type || 'mcq'),
      String(b.question_text || ''),
      parsedOptions,
      String(b.correct_answer || ''),
      Number(b.points ?? 1),
      Number(b.sort_order ?? 0)
    );
  res.status(201).json(db.prepare('SELECT * FROM lms_exam_questions WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.delete('/admin/exam-questions/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const q = db
    .prepare('SELECT q.*, e.course_id FROM lms_exam_questions q JOIN lms_exams e ON e.id = q.exam_id WHERE q.id = ?')
    .get(id) as any;
  if (!q || !canManageCourse(req, q.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('DELETE FROM lms_exam_questions WHERE id = ?').run(id);
  res.json({ success: true });
});

lmsAdminRouter.get('/admin/exams/:examId/attempts', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const examId = Number(req.params.examId);
  const ex = db.prepare('SELECT * FROM lms_exams WHERE id = ?').get(examId) as any;
  if (!ex || !canManageCourse(req, ex.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const rows = db
    .prepare(
      `SELECT a.*, tr.full_name as trainee_name, tr.trainee_number
       FROM lms_exam_attempts a
       JOIN lms_trainees tr ON tr.id = a.trainee_id
       WHERE a.exam_id = ? ORDER BY a.id DESC`
    )
    .all(examId);
  res.json(rows);
});

const handleGradeAttempt = (req: AuthedRequest, res: Response) => {
  const attemptId = Number(req.params.attemptId);
  const att = db.prepare('SELECT * FROM lms_exam_attempts WHERE id = ?').get(attemptId) as any;
  if (!att || !canManageCourse(req, att.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const ex = db.prepare('SELECT * FROM lms_exams WHERE id = ?').get(att.exam_id) as any;
  const manualScore = Number(req.body?.manual_score ?? att.manual_score ?? 0);
  const totalScore = Number(att.auto_score || 0) + manualScore;
  const maxScore = Number(att.max_score || 100);
  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;
  const passed = percentage >= Number(ex?.pass_score ?? 60) ? 1 : 0;

  db.prepare(
    `UPDATE lms_exam_attempts
     SET manual_score = ?, total_score = ?, percentage = ?, passed = ?, status = 'graded', graded_by = ?, graded_at = datetime('now')
     WHERE id = ?`
  ).run(manualScore, totalScore, percentage, passed, req.user?.email || 'admin', attemptId);
  res.json(db.prepare('SELECT * FROM lms_exam_attempts WHERE id = ?').get(attemptId));
};

lmsAdminRouter.patch('/admin/exam-attempts/:attemptId/grade', requireAuth, requireLmsAdminOrInstructor, handleGradeAttempt);
lmsAdminRouter.post('/manage/attempts/:attemptId/grade', requireAuth, requireLmsAdminOrInstructor, handleGradeAttempt);

// ==================== ASSIGNMENTS ====================
lmsAdminRouter.post(['/admin/courses/:courseId/assignments', '/manage/courses/:courseId/assignments'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req, courseId).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const info = db
    .prepare(
      `INSERT INTO lms_assignments (course_id, module_id, title_ar, description_ar, instructions_ar, attachment_url, attachment_name, due_at, max_score, allow_resubmit, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      courseId,
      b.module_id ? Number(b.module_id) : null,
      String(b.title_ar || 'واجب عملي'),
      String(b.description_ar || ''),
      String(b.instructions_ar || ''),
      String(b.attachment_url || ''),
      String(b.attachment_name || ''),
      String(b.due_at || ''),
      Number(b.max_score ?? 100),
      b.allow_resubmit !== false ? 1 : 0,
      b.is_published !== false ? 1 : 0
    );
  res.status(201).json(db.prepare('SELECT * FROM lms_assignments WHERE id = ?').get(info.lastInsertRowid));
});

lmsAdminRouter.delete('/admin/assignments/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const a = db.prepare('SELECT * FROM lms_assignments WHERE id = ?').get(id) as any;
  if (!a || !canManageCourse(req, a.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('DELETE FROM lms_assignments WHERE id = ?').run(id);
  res.json({ success: true });
});

lmsAdminRouter.get('/admin/assignments/:assignmentId/submissions', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const assignmentId = Number(req.params.assignmentId);
  const a = db.prepare('SELECT * FROM lms_assignments WHERE id = ?').get(assignmentId) as any;
  if (!a || !canManageCourse(req, a.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const rows = db
    .prepare(
      `SELECT s.*, tr.full_name as trainee_name, tr.trainee_number
       FROM lms_assignment_submissions s
       JOIN lms_trainees tr ON tr.id = s.trainee_id
       WHERE s.assignment_id = ? ORDER BY s.id DESC`
    )
    .all(assignmentId);
  res.json(rows);
});

const handleGradeSubmission = (req: AuthedRequest, res: Response) => {
  const submissionId = Number(req.params.submissionId);
  const sub = db.prepare('SELECT * FROM lms_assignment_submissions WHERE id = ?').get(submissionId) as any;
  if (!sub || !canManageCourse(req, sub.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const status = b.status === 'returned' ? 'returned' : 'graded';
  const nextScore = b.score !== undefined && b.score !== null && b.score !== '' ? Number(b.score) : sub.score;
  db.prepare(
    `UPDATE lms_assignment_submissions
     SET score = ?, feedback_ar = ?, status = ?, graded_by = ?, graded_at = datetime('now')
     WHERE id = ?`
  ).run(nextScore ?? null, String(b.feedback_ar || ''), status, req.user?.email || 'admin', submissionId);
  res.json(db.prepare('SELECT * FROM lms_assignment_submissions WHERE id = ?').get(submissionId));
};

lmsAdminRouter.patch('/admin/submissions/:submissionId/grade', requireAuth, requireLmsAdminOrInstructor, handleGradeSubmission);
lmsAdminRouter.post('/manage/submissions/:submissionId/grade', requireAuth, requireLmsAdminOrInstructor, handleGradeSubmission);

// ==================== ATTENDANCE & QR ====================
lmsAdminRouter.post(['/admin/courses/:courseId/attendance-sessions', '/manage/courses/:courseId/attendance-sessions'], requireAuth, requireLmsAdminOrInstructor, async (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req, courseId).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const qrToken = generateSafeCode('ATT');
  const info = db
    .prepare(
      `INSERT INTO lms_attendance_sessions (course_id, lesson_id, title_ar, session_date, session_mode, qr_token, is_open, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(
      courseId,
      b.lesson_id ? Number(b.lesson_id) : null,
      String(b.title_ar || 'جلسة حضور'),
      String(b.session_date || new Date().toISOString().slice(0, 10)),
      String(b.session_mode || 'online'),
      qrToken,
      req.user?.email || 'admin'
    );
  const session = db.prepare('SELECT * FROM lms_attendance_sessions WHERE id = ?').get(info.lastInsertRowid) as any;
  const qrDataUrl = await QRCode.toDataURL(qrToken, { width: 220, margin: 1 });
  res.status(201).json({ ...session, qrDataUrl });
});

lmsAdminRouter.patch('/admin/attendance-sessions/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const sess = db.prepare('SELECT * FROM lms_attendance_sessions WHERE id = ?').get(id) as any;
  if (!sess || !canManageCourse(req, sess.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('UPDATE lms_attendance_sessions SET is_open = ? WHERE id = ?').run(req.body?.is_open ? 1 : 0, id);
  res.json({ success: true });
});

lmsAdminRouter.get(['/admin/attendance-sessions/:sessionId/records', '/manage/attendance-sessions/:sessionId/records'], requireAuth, requireLmsAdminOrInstructor, async (req: AuthedRequest, res: Response) => {
  const sessionId = Number(req.params.sessionId);
  const sess = db.prepare('SELECT * FROM lms_attendance_sessions WHERE id = ?').get(sessionId) as any;
  if (!sess || !canManageCourse(req, sess.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const records = db
    .prepare(
      `SELECT e.trainee_id,
              tr.full_name,
              tr.full_name as trainee_name,
              tr.trainee_number,
              COALESCE(ar.status, 'absent') as status,
              COALESCE(ar.note, '') as note
       FROM lms_enrollments e
       JOIN lms_trainees tr ON tr.id = e.trainee_id
       LEFT JOIN lms_attendance_records ar ON ar.session_id = ? AND ar.trainee_id = e.trainee_id
       WHERE e.course_id = ?
       ORDER BY tr.full_name ASC`
    )
    .all(sessionId, sess.course_id);
  const qrDataUrl = await QRCode.toDataURL(sess.qr_token, { width: 220, margin: 1 });
  res.json({ session: { ...sess, qrDataUrl }, records });
});

lmsAdminRouter.post(['/admin/attendance-sessions/:sessionId/mark', '/manage/attendance-sessions/:sessionId/mark'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const sessionId = Number(req.params.sessionId);
  const sess = db.prepare('SELECT * FROM lms_attendance_sessions WHERE id = ?').get(sessionId) as any;
  if (!sess || !canManageCourse(req, sess.course_id).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }

  const entries: Array<{ trainee_id: number; status: string; note?: string }> = Array.isArray(req.body?.entries)
    ? req.body.entries
    : req.body?.trainee_id
      ? [{ trainee_id: Number(req.body.trainee_id), status: String(req.body.status || 'present'), note: String(req.body.note || '') }]
      : [];

  const upsertStmt = db.prepare(
    `INSERT INTO lms_attendance_records (session_id, course_id, trainee_id, status, note, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id, trainee_id) DO UPDATE SET status = excluded.status, note = excluded.note, recorded_by = excluded.recorded_by`
  );
  const totalSessions = (db.prepare('SELECT COUNT(*) c FROM lms_attendance_sessions WHERE course_id = ?').get(sess.course_id) as any).c;
  const presentCountStmt = db.prepare("SELECT COUNT(*) c FROM lms_attendance_records WHERE course_id = ? AND trainee_id = ? AND status IN ('present', 'late', 'excused')");
  const updateEnrStmt = db.prepare('UPDATE lms_enrollments SET attendance_percent = ? WHERE course_id = ? AND trainee_id = ?');

  const tx = db.transaction(() => {
    for (const entry of entries) {
      const traineeId = Number(entry.trainee_id || 0);
      if (!traineeId) continue;
      const status = String(entry.status || 'present');
      upsertStmt.run(sessionId, sess.course_id, traineeId, status, String(entry.note || ''), req.user?.email || 'admin');
      const presentCount = (presentCountStmt.get(sess.course_id, traineeId) as any).c;
      const pct = totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 0;
      updateEnrStmt.run(pct, sess.course_id, traineeId);
    }
  });
  tx();

  res.json({ success: true });
});

// ==================== ANNOUNCEMENTS & CERTIFICATES ====================
const createCourseAnnouncement = (req: AuthedRequest, res: Response, courseId: number) => {
  if (!courseId || !canManageCourse(req, courseId).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  const info = db
    .prepare(
      `INSERT INTO lms_announcements (course_id, title_ar, body_ar, priority, event_type, author_name, author_user_id, is_pinned)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      courseId,
      String(b.title_ar || 'إعلان تدريبي'),
      String(b.body_ar || ''),
      String(b.priority || 'normal'),
      String(b.event_type || 'announcement'),
      req.user?.name || 'إدارة التدريب',
      req.user?.userId || null,
      b.is_pinned ? 1 : 0
    );
  res.status(201).json(db.prepare('SELECT * FROM lms_announcements WHERE id = ?').get(info.lastInsertRowid));
};

lmsAdminRouter.post(['/admin/courses/:courseId/announcements', '/manage/courses/:courseId/announcements'], requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  createCourseAnnouncement(req, res, Number(req.params.courseId));
});

lmsAdminRouter.post('/manage/announcements', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  createCourseAnnouncement(req, res, Number(req.body?.course_id || 0));
});

lmsAdminRouter.delete('/admin/announcements/:id', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const ann = db.prepare('SELECT * FROM lms_announcements WHERE id = ?').get(id) as any;
  if (!ann || (ann.course_id && !canManageCourse(req, ann.course_id).ok)) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('DELETE FROM lms_announcements WHERE id = ?').run(id);
  res.json({ success: true });
});

lmsAdminRouter.post('/admin/courses/:courseId/issue-certificates', requireAuth, requireLmsAdmin, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  try {
    const result = issueEligibleCertificatesForProgram({
      courseId,
      traineeIds: Array.isArray(req.body?.trainee_ids) ? req.body.trainee_ids : undefined,
      issueDate: req.body?.issue_date,
      gradeAr: req.body?.grade_ar,
      actorName: req.user?.name
    });
    if (result.created.length === 0 && result.skipped.length > 0) {
      res.status(400).json({
        error: result.skipped[0]?.reasons?.[0] || 'لم يستوفِ المتدربون شروط استحقاق الشهادة',
        created: [],
        skipped: result.skipped,
        count: 0
      });
      return;
    }
    logAudit(req, 'issue_lms_certificates', 'training', courseId, {
      count: result.created.length,
      skipped: result.skipped.length
    });
    broadcastLiveSync('academy');
    res.json({ created: result.created, skipped: result.skipped, count: result.created.length });
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'الدورة غير موجودة' });
  }
});

// ==================== EXCEL EXPORT ====================
lmsAdminRouter.get('/admin/courses/:courseId/export.xlsx', requireAuth, requireLmsAdminOrInstructor, async (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req, courseId).ok) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(courseId) as any;
  if (!course) {
    res.status(404).json({ error: 'الدورة غير موجودة' });
    return;
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'مبادرة جيل رقمي آمن';

  const wsEnroll = wb.addWorksheet('المتدربون المقيدون');
  wsEnroll.columns = [
    { header: 'رقم المتدرب', key: 'trainee_number', width: 16 },
    { header: 'الاسم الكامل', key: 'full_name', width: 28 },
    { header: 'البريد الإلكتروني', key: 'email', width: 28 },
    { header: 'الهاتف', key: 'phone', width: 18 },
    { header: 'المحافظة', key: 'governorate', width: 16 },
    { header: 'التقدم %', key: 'progress_percent', width: 12 },
    { header: 'الحضور %', key: 'attendance_percent', width: 12 },
    { header: 'الحالة', key: 'status', width: 14 }
  ];
  const enrollments = db
    .prepare(
      `SELECT e.*, tr.trainee_number, tr.full_name, tr.email, tr.phone, tr.governorate
       FROM lms_enrollments e JOIN lms_trainees tr ON tr.id = e.trainee_id WHERE e.course_id = ?`
    )
    .all(courseId) as any[];
  wsEnroll.addRows(enrollments);

  const wsApps = wb.addWorksheet('طلبات التقديم');
  wsApps.columns = [
    { header: 'رقم الطلب', key: 'application_number', width: 16 },
    { header: 'الاسم الكامل', key: 'full_name', width: 28 },
    { header: 'البريد الإلكتروني', key: 'email', width: 28 },
    { header: 'الهاتف', key: 'phone', width: 18 },
    { header: 'المحافظة', key: 'governorate', width: 16 },
    { header: 'الحالة', key: 'status', width: 14 },
    { header: 'تاريخ التقديم', key: 'created_at', width: 20 }
  ];
  const apps = db.prepare('SELECT * FROM training_registrations WHERE training_id = ? ORDER BY id DESC').all(courseId) as any[];
  wsApps.addRows(apps);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="course-${courseId}-report.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
});

// ==================== INSTRUCTOR PORTAL ====================
lmsAdminRouter.get('/instructor/dashboard', requireAuth, requireLmsAdminOrInstructor, (req: AuthedRequest, res: Response) => {
  const inst = getInstructorForUser(req.user!.userId);
  const isFullAdmin = hasFullLmsPermission(req);
  const selectFields = `
    (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id) as enrollments_count,
    (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id) as enrolled_count,
    (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id) as lessons_count,
    (SELECT COUNT(*) FROM lms_exams ex WHERE ex.course_id = t.id) as exams_count,
    (SELECT COUNT(*) FROM lms_assignment_submissions s WHERE s.course_id = t.id AND s.status IN ('submitted', 'resubmitted')) as pending_submissions,
    (SELECT COUNT(*) FROM lms_exam_attempts a WHERE a.course_id = t.id AND a.status = 'pending_review') as pending_exams
  `;
  const courses = isFullAdmin && !inst
    ? db
        .prepare(
          `SELECT t.*, ${selectFields}
           FROM trainings t WHERE COALESCE(t.is_archived, 0) = 0 ORDER BY t.id DESC`
        )
        .all()
    : db
        .prepare(
          `SELECT DISTINCT t.*, ${selectFields}
           FROM trainings t
           LEFT JOIN lms_course_instructors ci ON ci.course_id = t.id
           WHERE COALESCE(t.is_archived, 0) = 0 AND (t.instructor_id = ? OR ci.instructor_id = ?)
           ORDER BY t.id DESC`
        )
        .all(inst?.id || -1, inst?.id || -1);

  res.json({
    instructor: inst || {
      full_name: req.user?.name,
      email: req.user?.email,
      title_ar: 'المشرف العام على التدريب'
    },
    courses
  });
});

// Helper used by public certificate lookup if needed
export function getCourseBaseUrl(req: AuthedRequest) {
  return resolveBaseUrl(req);
}

export default lmsAdminRouter;
