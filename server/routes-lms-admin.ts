import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { Router, type NextFunction, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { db } from './db.ts';
import { type AuthedRequest, logAudit, requireAuth } from './auth.ts';
import { broadcastLiveSync } from './liveSync.ts';
import {
  generateLmsCode,
  generateNextCertificateNumber,
  generateNextTraineeNumber,
  pushLmsNotification,
  recalculateAttendancePercent
} from './lms-db.ts';
import {
  createLmsUploader,
  isSafeHttpOrLocalUrl,
  safeDeleteUploadedLmsFile,
  safeJsonParse
} from './routes-lms-student.ts';

const router = Router();
router.use(requireAuth);

function hasLmsAdminPerm(user: AuthedRequest['user'], perm: string): boolean {
  if (!user || !user.adminRole) return false;
  const perms = user.permissions || [];
  return perms.includes('*') || perms.includes(perm) || perms.includes('lms') || perms.includes('trainings');
}

function requireLmsPerm(perm: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول' });
    if (hasLmsAdminPerm(req.user, perm)) return next();
    res.status(403).json({ error: 'ليس لديك صلاحية تنفيذ هذا الإجراء في نظام التدريب' });
  };
}

function getInstructorForUser(userId: number): any {
  return db.prepare(`SELECT * FROM lms_instructors WHERE user_id = ? AND is_active = 1 LIMIT 1`).get(userId) || null;
}

function canManageCourse(user: AuthedRequest['user'], courseId: number): boolean {
  if (!user) return false;
  if (hasLmsAdminPerm(user, 'lms:courses')) return true;
  const inst = getInstructorForUser(user.userId);
  if (!inst) return false;
  const assigned = db
    .prepare(
      `SELECT 1 FROM trainings WHERE id = ? AND instructor_id = ?
       UNION
       SELECT 1 FROM lms_course_instructors WHERE course_id = ? AND instructor_id = ?`
    )
    .get(courseId, inst.id, courseId, inst.id);
  return Boolean(assigned);
}

const coverUpload = createLmsUploader('covers', 5);
const docUpload = createLmsUploader('docs', 20);
const videoUpload = createLmsUploader('videos', 80);
const avatarUpload = createLmsUploader('avatars', 4);

// ============================================================================
// 1. OVERVIEW & ANALYTICS
// ============================================================================

router.get('/admin/overview', requireLmsPerm('lms'), (_req: AuthedRequest, res: Response) => {
  const totalTrainees = Number((db.prepare(`SELECT COUNT(*) as c FROM lms_trainees`).get() as any)?.c || 0);
  const totalInstructors = Number((db.prepare(`SELECT COUNT(*) as c FROM lms_instructors WHERE is_active = 1`).get() as any)?.c || 0);
  const totalCourses = Number((db.prepare(`SELECT COUNT(*) as c FROM trainings WHERE COALESCE(is_archived,0) = 0`).get() as any)?.c || 0);
  const publishedCourses = Number((db.prepare(`SELECT COUNT(*) as c FROM trainings WHERE COALESCE(is_archived,0) = 0 AND COALESCE(is_published,1) = 1`).get() as any)?.c || 0);
  const openCourses = Number((db.prepare(`SELECT COUNT(*) as c FROM trainings WHERE COALESCE(is_archived,0) = 0 AND registration_status = 'open'`).get() as any)?.c || 0);

  const appCounts = {
    total: 0,
    new: 0,
    pending: 0,
    accepted: 0,
    rejected: 0,
    waitlist: 0
  };
  const appRows = db.prepare(`SELECT status, COUNT(*) as c FROM training_registrations GROUP BY status`).all() as Array<{ status: string; c: number }>;
  for (const r of appRows) {
    const c = Number(r.c || 0);
    appCounts.total += c;
    if (r.status in appCounts) (appCounts as any)[r.status] = c;
  }

  const totalEnrollments = Number((db.prepare(`SELECT COUNT(*) as c FROM lms_enrollments`).get() as any)?.c || 0);
  const completedEnrollments = Number((db.prepare(`SELECT COUNT(*) as c FROM lms_enrollments WHERE status = 'completed'`).get() as any)?.c || 0);
  const completionRate = totalEnrollments > 0 ? Math.round((completedEnrollments / totalEnrollments) * 100) : 0;

  const gradedAttempts = db.prepare(`SELECT COUNT(*) as c, SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END) as passed_c, AVG(percentage) as avg_pct FROM lms_exam_attempts WHERE status = 'graded'`).get() as any;
  const attemptsTotal = Number(gradedAttempts?.c || 0);
  const passedTotal = Number(gradedAttempts?.passed_c || 0);
  const passRate = attemptsTotal > 0 ? Math.round((passedTotal / attemptsTotal) * 100) : 0;
  const failRate = attemptsTotal > 0 ? 100 - passRate : 0;
  const avgScore = gradedAttempts?.avg_pct != null ? Math.round(Number(gradedAttempts.avg_pct)) : 0;

  const certificatesCount = Number((db.prepare(`SELECT COUNT(*) as c FROM certificates WHERE status != 'revoked'`).get() as any)?.c || 0);
  const avgAttendance = Number((db.prepare(`SELECT COALESCE(AVG(attendance_percent), 0) as a FROM lms_enrollments`).get() as any)?.a || 0);

  const perCourse = db
    .prepare(
      `SELECT t.id, t.title_ar, t.registration_status, t.delivery_mode, t.seats_total, t.start_date,
              (SELECT COUNT(*) FROM training_registrations r WHERE r.training_id = t.id) as applications_count,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id) as enrolled_count,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status = 'completed') as completed_count,
              (SELECT ROUND(COALESCE(AVG(e.progress_percent), 0)) FROM lms_enrollments e WHERE e.course_id = t.id) as avg_progress,
              (SELECT COUNT(*) FROM certificates c WHERE c.training_id = t.id AND c.status != 'revoked') as certs_count
       FROM trainings t
       WHERE COALESCE(t.is_archived, 0) = 0
       ORDER BY t.id DESC
       LIMIT 25`
    )
    .all();

  res.json({
    stats: {
      totalTrainees,
      totalInstructors,
      totalCourses,
      publishedCourses,
      openCourses,
      appCounts,
      totalEnrollments,
      completedEnrollments,
      completionRate,
      passRate,
      failRate,
      avgScore,
      certificatesCount,
      avgAttendance: Math.round(avgAttendance)
    },
    perCourse
  });
});

// ============================================================================
// 2. FILE UPLOAD (COVER, DOC, VIDEO, AVATAR)
// ============================================================================

router.post('/admin/upload/:kind', (req: AuthedRequest, res: Response) => {
  const kind = String(req.params.kind || 'docs');
  const isStaff = hasLmsAdminPerm(req.user, 'lms:courses') || Boolean(getInstructorForUser(req.user!.userId));
  if (!isStaff) {
    res.status(403).json({ error: 'غير مصرح برفع الملفات' });
    return;
  }
  const uploader =
    kind === 'covers' ? coverUpload : kind === 'videos' ? videoUpload : kind === 'avatars' ? avatarUpload : docUpload;
  const folder = kind === 'covers' || kind === 'videos' || kind === 'avatars' ? kind : 'docs';

  uploader.single('file')(req, res, (err: any) => {
    if (err || !req.file) {
      res.status(400).json({ error: err?.message || 'تعذر رفع الملف. تأكد من نوعه وحجمه.' });
      return;
    }
    res.json({
      success: true,
      url: `/uploads/lms/${folder}/${req.file.filename}`,
      file_name: req.file.originalname,
      mime: req.file.mimetype,
      size: req.file.size
    });
  });
});

// ============================================================================
// 3. COURSES CRUD + COVER IMAGE + ARCHIVE
// ============================================================================

router.get('/admin/courses', requireLmsPerm('lms'), (req: AuthedRequest, res: Response) => {
  const includeArchived = req.query.archived === '1';
  const rows = db
    .prepare(
      `SELECT t.*,
         (SELECT COUNT(*) FROM lms_modules m WHERE m.course_id = t.id) as modules_count,
         (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id) as lessons_count,
         (SELECT COUNT(*) FROM training_registrations r WHERE r.training_id = t.id) as applications_count,
         (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id) as enrolled_count,
         (SELECT COUNT(*) FROM lms_course_form_fields f WHERE f.course_id = t.id AND f.is_active = 1) as form_fields_count
       FROM trainings t
       ${includeArchived ? '' : 'WHERE COALESCE(t.is_archived, 0) = 0'}
       ORDER BY t.id DESC`
    )
    .all();
  res.json({ items: rows });
});

router.post('/admin/courses', requireLmsPerm('lms:courses'), (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const titleAr = String(b.title_ar || '').trim();
  if (!titleAr) {
    res.status(400).json({ error: 'اسم الدورة التدريبية مطلوب' });
    return;
  }
  const coverImage = String(b.cover_image || '').trim();
  const meetingUrl = String(b.meeting_url || '').trim();
  const externalUrl = String(b.external_registration_url || '').trim();
  if (!isSafeHttpOrLocalUrl(coverImage) || !isSafeHttpOrLocalUrl(meetingUrl) || !isSafeHttpOrLocalUrl(externalUrl)) {
    res.status(400).json({ error: 'يرجى إدخال روابط http/https صالحة فقط' });
    return;
  }

  const instructorId = Number(b.instructor_id) > 0 ? Number(b.instructor_id) : null;
  let trainerName = String(b.trainer_name || '').trim();
  if (!trainerName && instructorId) {
    const inst = db.prepare(`SELECT full_name FROM lms_instructors WHERE id = ?`).get(instructorId) as any;
    trainerName = inst?.full_name || '';
  }

  const info = db
    .prepare(
      `INSERT INTO trainings (
         title_ar, title_en, slug, track, level, trainer_name, instructor_id, organizer_ar,
         summary_ar, summary_en, description_ar, description_en, objectives_ar, syllabus_ar,
         target_audience_ar, prerequisites_ar, qualifications_ar, required_docs_ar, pass_requirements_ar,
         cover_image, start_date, end_date, duration_text, hours, sessions_count, delivery_mode,
         location, location_url, meeting_url, registration_deadline, seats_total, seats_taken,
         external_registration_url, registration_status, is_published, is_archived,
         allow_public_registration, min_attendance_percent, pass_score_percent
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0, ?, ?, ?)`
    )
    .run(
      titleAr,
      String(b.title_en || '').trim(),
      `course-${Date.now().toString(36)}`,
      String(b.track || 'التوعية الرقمية').trim(),
      String(b.level || 'beginner').trim(),
      trainerName,
      instructorId,
      String(b.organizer_ar || 'مبادرة جيل رقمي آمن').trim(),
      String(b.summary_ar || '').trim(),
      String(b.summary_en || '').trim(),
      String(b.description_ar || '').trim(),
      String(b.description_en || '').trim(),
      String(b.objectives_ar || '').trim(),
      String(b.syllabus_ar || '').trim(),
      String(b.target_audience_ar || '').trim(),
      String(b.prerequisites_ar || '').trim(),
      String(b.qualifications_ar || '').trim(),
      String(b.required_docs_ar || '').trim(),
      String(b.pass_requirements_ar || '').trim(),
      coverImage,
      String(b.start_date || '').trim(),
      String(b.end_date || '').trim(),
      String(b.duration_text || '').trim(),
      Math.max(0, Number(b.hours) || 0),
      Math.max(0, Number(b.sessions_count) || 0),
      ['online', 'onsite', 'hybrid'].includes(String(b.delivery_mode)) ? String(b.delivery_mode) : 'online',
      String(b.location || '').trim(),
      String(b.location_url || '').trim(),
      meetingUrl,
      String(b.registration_deadline || '').trim(),
      Math.max(0, Number(b.seats_total ?? 0) || 0),
      externalUrl,
      ['open', 'closed', 'upcoming', 'completed'].includes(String(b.registration_status)) ? String(b.registration_status) : 'open',
      b.is_published === false || b.is_published === 0 ? 0 : 1,
      b.allow_public_registration === false || b.allow_public_registration === 0 ? 0 : 1,
      Math.min(100, Math.max(0, Number(b.min_attendance_percent ?? 75))),
      Math.min(100, Math.max(0, Number(b.pass_score_percent ?? 60)))
    );

  const courseId = Number(info.lastInsertRowid);
  if (instructorId) {
    db.prepare(`INSERT OR IGNORE INTO lms_course_instructors (course_id, instructor_id, role) VALUES (?, ?, 'lead')`).run(courseId, instructorId);
  }

  logAudit(req, 'lms_course_create', 'training', courseId, { title_ar: titleAr });
  broadcastLiveSync('trainings');
  res.status(201).json({ success: true, id: courseId, course: db.prepare(`SELECT * FROM trainings WHERE id = ?`).get(courseId) });
});

router.patch('/admin/courses/:id', requireLmsPerm('lms:courses'), (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM trainings WHERE id = ?`).get(courseId) as any;
  if (!existing) {
    res.status(404).json({ error: 'الدورة غير موجودة' });
    return;
  }
  const b = req.body || {};
  const allowedCols = [
    'title_ar', 'title_en', 'track', 'level', 'trainer_name', 'instructor_id', 'organizer_ar',
    'summary_ar', 'summary_en', 'description_ar', 'description_en', 'objectives_ar', 'syllabus_ar',
    'target_audience_ar', 'prerequisites_ar', 'qualifications_ar', 'required_docs_ar', 'pass_requirements_ar',
    'cover_image', 'start_date', 'end_date', 'duration_text', 'hours', 'sessions_count', 'delivery_mode',
    'location', 'location_url', 'meeting_url', 'registration_deadline', 'seats_total',
    'external_registration_url', 'registration_status', 'is_published', 'is_archived',
    'allow_public_registration', 'min_attendance_percent', 'pass_score_percent'
  ];

  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const col of allowedCols) {
    if (col in b) {
      if (['cover_image', 'meeting_url', 'external_registration_url', 'location_url'].includes(col) && !isSafeHttpOrLocalUrl(b[col])) {
        res.status(400).json({ error: `الرابط في الحقل ${col} غير صالح` });
        return;
      }
      if (col === 'cover_image' && existing.cover_image && b.cover_image !== existing.cover_image) {
        safeDeleteUploadedLmsFile(existing.cover_image);
      }
      sets.push(`${col} = ?`);
      if (['is_published', 'is_archived', 'allow_public_registration'].includes(col)) {
        vals.push(b[col] ? 1 : 0);
      } else if (['hours', 'sessions_count', 'seats_total', 'min_attendance_percent', 'pass_score_percent'].includes(col)) {
        vals.push(Number(b[col]) || 0);
      } else if (col === 'instructor_id') {
        vals.push(Number(b[col]) > 0 ? Number(b[col]) : null);
      } else {
        vals.push(String(b[col] ?? '').trim());
      }
    }
  }
  if (sets.length > 0) {
    sets.push(`updated_at = datetime('now')`);
    db.prepare(`UPDATE trainings SET ${sets.join(', ')} WHERE id = ?`).run(...vals, courseId);
  }
  if (Number(b.instructor_id) > 0) {
    db.prepare(`INSERT OR IGNORE INTO lms_course_instructors (course_id, instructor_id, role) VALUES (?, ?, 'lead')`).run(
      courseId,
      Number(b.instructor_id)
    );
  }

  logAudit(req, 'lms_course_update', 'training', courseId, { fields: Object.keys(b) });
  broadcastLiveSync('trainings');
  res.json({ success: true, course: db.prepare(`SELECT * FROM trainings WHERE id = ?`).get(courseId) });
});

// Archive (no hard deletion of courses with history)
router.post('/admin/courses/:id/archive', requireLmsPerm('lms:courses'), (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const archived = req.body?.archived !== false;
  db.prepare(`UPDATE trainings SET is_archived = ?, is_published = CASE WHEN ? = 1 THEN 0 ELSE is_published END, updated_at = datetime('now') WHERE id = ?`).run(
    archived ? 1 : 0,
    archived ? 1 : 0,
    courseId
  );
  logAudit(req, archived ? 'lms_course_archive' : 'lms_course_restore', 'training', courseId);
  broadcastLiveSync('trainings');
  res.json({ success: true });
});

// ============================================================================
// 4. DYNAMIC REGISTRATION FORM BUILDER PER COURSE
// ============================================================================

router.get('/admin/courses/:id/form-fields', requireLmsPerm('lms:courses'), (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const rows = db
    .prepare(`SELECT * FROM lms_course_form_fields WHERE course_id = ? ORDER BY sort_order ASC, id ASC`)
    .all(courseId)
    .map((f: any) => ({ ...f, options: safeJsonParse<string[]>(f.options_json, []) }));
  res.json({ items: rows });
});

router.post('/admin/courses/:id/form-fields', requireLmsPerm('lms:courses'), (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const b = req.body || {};
  const labelAr = String(b.label_ar || '').trim();
  if (!labelAr) return res.status(400).json({ error: 'اسم الحقل مطلوب' });
  const fieldKey = `field_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  const allowedTypes = ['text', 'textarea', 'number', 'date', 'select', 'radio', 'checkbox', 'file', 'url'];
  const fieldType = allowedTypes.includes(String(b.field_type)) ? String(b.field_type) : 'text';
  const options = Array.isArray(b.options)
    ? b.options.map((x: unknown) => String(x).trim()).filter(Boolean)
    : String(b.options_text || '')
        .split(/\r?\n|,/)
        .map((x) => x.trim())
        .filter(Boolean);

  const info = db
    .prepare(
      `INSERT INTO lms_course_form_fields (course_id, field_key, label_ar, label_en, field_type, placeholder_ar, options_json, is_required, max_file_mb, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      courseId,
      fieldKey,
      labelAr,
      String(b.label_en || '').trim(),
      fieldType,
      String(b.placeholder_ar || '').trim(),
      JSON.stringify(options),
      b.is_required ? 1 : 0,
      Math.min(20, Math.max(1, Number(b.max_file_mb) || 5)),
      Number(b.sort_order) || 0
    );
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
});

router.patch('/admin/form-fields/:fieldId', requireLmsPerm('lms:courses'), (req: AuthedRequest, res: Response) => {
  const fieldId = Number(req.params.fieldId);
  const b = req.body || {};
  const cur = db.prepare(`SELECT * FROM lms_course_form_fields WHERE id = ?`).get(fieldId) as any;
  if (!cur) return res.status(404).json({ error: 'الحقل غير موجود' });
  const options =
    b.options !== undefined
      ? JSON.stringify(Array.isArray(b.options) ? b.options : [])
      : b.options_text !== undefined
        ? JSON.stringify(
            String(b.options_text)
              .split(/\r?\n|,/)
              .map((x) => x.trim())
              .filter(Boolean)
          )
        : cur.options_json;

  db.prepare(
    `UPDATE lms_course_form_fields
     SET label_ar = ?, field_type = ?, placeholder_ar = ?, options_json = ?, is_required = ?, max_file_mb = ?, sort_order = ?, is_active = ?
     WHERE id = ?`
  ).run(
    String(b.label_ar ?? cur.label_ar).trim(),
    String(b.field_type ?? cur.field_type).trim(),
    String(b.placeholder_ar ?? cur.placeholder_ar).trim(),
    options,
    b.is_required !== undefined ? (b.is_required ? 1 : 0) : cur.is_required,
    Math.min(20, Math.max(1, Number(b.max_file_mb ?? cur.max_file_mb) || 5)),
    Number(b.sort_order ?? cur.sort_order) || 0,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : cur.is_active,
    fieldId
  );
  res.json({ success: true });
});

router.delete('/admin/form-fields/:fieldId', requireLmsPerm('lms:courses'), (req: AuthedRequest, res: Response) => {
  db.prepare(`DELETE FROM lms_course_form_fields WHERE id = ?`).run(Number(req.params.fieldId));
  res.json({ success: true });
});

// ============================================================================
// 5. APPLICATIONS REVIEW, DECISION & EXCEL EXPORT
// ============================================================================

router.get('/admin/applications', requireLmsPerm('lms:applications'), (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.query.course_id) || 0;
  const status = String(req.query.status || 'all').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  const where: string[] = ['1=1'];
  const params: unknown[] = [];
  if (courseId > 0) {
    where.push('r.training_id = ?');
    params.push(courseId);
  }
  if (status !== 'all') {
    where.push('r.status = ?');
    params.push(status);
  }
  if (q) {
    where.push(`(lower(r.full_name) LIKE ? OR lower(r.email) LIKE ? OR r.phone LIKE ? OR lower(COALESCE(r.application_number,'')) LIKE ? OR r.member_number LIKE ?)`);
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  const rows = db
    .prepare(
      `SELECT r.*, t.title_ar as course_title, t.seats_total, t.seats_taken
       FROM training_registrations r
       JOIN trainings t ON t.id = r.training_id
       WHERE ${where.join(' AND ')}
       ORDER BY r.id DESC
       LIMIT 300`
    )
    .all(...params)
    .map((r: any) => ({
      ...r,
      custom_answers: safeJsonParse<Record<string, unknown>>(r.custom_answers_json, {}),
      attachments: safeJsonParse<any[]>(r.attachments_json, [])
    }));
  res.json({ items: rows });
});

router.get('/admin/applications/:id/logs', requireLmsPerm('lms:applications'), (req: AuthedRequest, res: Response) => {
  const logs = db
    .prepare(`SELECT * FROM lms_application_logs WHERE registration_id = ? ORDER BY id DESC`)
    .all(Number(req.params.id));
  res.json({ items: logs });
});

router.post('/admin/applications/:id/decision', requireLmsPerm('lms:applications'), (req: AuthedRequest, res: Response) => {
  const regId = Number(req.params.id);
  const newStatus = String(req.body?.status || '').trim();
  const reason = String(req.body?.rejection_reason || '').trim();
  const notes = String(req.body?.admin_notes || '').trim();

  if (!['new', 'pending', 'accepted', 'rejected', 'waitlist'].includes(newStatus)) {
    res.status(400).json({ error: 'حالة القرار غير صالحة' });
    return;
  }
  if (newStatus === 'rejected' && !reason) {
    res.status(400).json({ error: 'يرجى كتابة سبب الرفض قبل حفظ القرار' });
    return;
  }

  const reg = db
    .prepare(
      `SELECT r.*, t.title_ar as course_title, t.seats_total
       FROM training_registrations r
       JOIN trainings t ON t.id = r.training_id
       WHERE r.id = ?`
    )
    .get(regId) as any;

  if (!reg) {
    res.status(404).json({ error: 'طلب الالتحاق غير موجود' });
    return;
  }

  const actor = req.user!.email;
  let enrolledTraineeId: number | null = reg.trainee_id ? Number(reg.trainee_id) : null;

  db.transaction(() => {
    db.prepare(
      `UPDATE training_registrations
       SET status = ?, rejection_reason = ?, admin_notes = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(newStatus, reason, notes, actor, regId);

    db.prepare(
      `INSERT INTO lms_application_logs (registration_id, old_status, new_status, note, actor_email)
       VALUES (?, ?, ?, ?, ?)`
    ).run(regId, reg.status, newStatus, reason || notes || `تغيير الحالة إلى ${newStatus}`, actor);

    if (newStatus === 'accepted') {
      // Find or link user (do not create duplicate users or duplicate initiative memberships)
      const matchedUser = reg.user_id
        ? (db.prepare(`SELECT id FROM users WHERE id = ?`).get(reg.user_id) as any)
        : (db.prepare(`SELECT id FROM users WHERE lower(email) = lower(?) LIMIT 1`).get(reg.email) as any);

      const matchedMember = reg.member_number
        ? (db.prepare(`SELECT id FROM members WHERE upper(member_number) = upper(?) LIMIT 1`).get(reg.member_number) as any)
        : null;

      let trainee = enrolledTraineeId
        ? (db.prepare(`SELECT * FROM lms_trainees WHERE id = ?`).get(enrolledTraineeId) as any)
        : matchedUser
          ? (db.prepare(`SELECT * FROM lms_trainees WHERE user_id = ?`).get(matchedUser.id) as any)
          : (db.prepare(`SELECT * FROM lms_trainees WHERE lower(email) = lower(?) LIMIT 1`).get(reg.email) as any);

      if (!trainee) {
        const traineeNumber = generateNextTraineeNumber();
        const tInfo = db
          .prepare(
            `INSERT INTO lms_trainees (user_id, member_id, trainee_number, full_name, email, phone, whatsapp, governorate, gender, birth_date, qualification, job_title, organization, specialization)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            matchedUser?.id || null,
            matchedMember?.id || null,
            traineeNumber,
            reg.full_name,
            reg.email,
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
        trainee = { id: Number(tInfo.lastInsertRowid), user_id: matchedUser?.id || null };
      }

      enrolledTraineeId = Number(trainee.id);
      db.prepare(`UPDATE training_registrations SET trainee_id = ?, user_id = COALESCE(user_id, ?) WHERE id = ?`).run(
        enrolledTraineeId,
        matchedUser?.id || trainee.user_id || null,
        regId
      );

      db.prepare(
        `INSERT INTO lms_enrollments (course_id, trainee_id, user_id, registration_id, status)
         VALUES (?, ?, ?, ?, 'active')
         ON CONFLICT(course_id, trainee_id) DO UPDATE SET status = 'active', registration_id = excluded.registration_id`
      ).run(reg.training_id, enrolledTraineeId, matchedUser?.id || trainee.user_id || null, regId);

      const activeCount = Number(
        (db.prepare(`SELECT COUNT(*) as c FROM lms_enrollments WHERE course_id = ? AND status IN ('active','completed')`).get(reg.training_id) as any)?.c || 0
      );
      db.prepare(`UPDATE trainings SET seats_taken = ? WHERE id = ?`).run(activeCount, reg.training_id);

      pushLmsNotification({
        userId: matchedUser?.id || trainee.user_id || null,
        targetEmail: reg.email,
        courseId: reg.training_id,
        titleAr: `مبروك! تم قبولك في برنامج: ${reg.course_title}`,
        messageAr: 'تمت إضافة البرنامج إلى حسابك في بوابة المتدرب ويمكنك الآن الدخول إلى المنهج والمحاضرات.',
        category: 'admission',
        actionUrl: `/student-portal/courses/${reg.training_id}`
      });
    } else if (newStatus === 'rejected') {
      pushLmsNotification({
        userId: reg.user_id || null,
        targetEmail: reg.email,
        courseId: reg.training_id,
        titleAr: `تحديث بخصوص طلبك في: ${reg.course_title}`,
        messageAr: `نأسف، لم يتم قبول طلبك هذه الدورة. السبب: ${reason}`,
        category: 'admission',
        actionUrl: '/student-portal/my-courses'
      });
    } else if (newStatus === 'waitlist') {
      pushLmsNotification({
        userId: reg.user_id || null,
        targetEmail: reg.email,
        courseId: reg.training_id,
        titleAr: `تم إدراجك في قائمة الانتظار: ${reg.course_title}`,
        messageAr: notes || 'تم وضع طلبك في قائمة الانتظار وسنُشعرك فور توفر مقعد.',
        category: 'admission',
        actionUrl: '/student-portal/my-courses'
      });
    }
  })();

  logAudit(req, 'lms_application_decision', 'training_registration', regId, { from: reg.status, to: newStatus, reason });
  broadcastLiveSync('trainings');
  res.json({ success: true, status: newStatus, trainee_id: enrolledTraineeId });
});

router.get('/admin/export/applications.xlsx', requireLmsPerm('lms:reports'), async (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.query.course_id) || 0;
  const rows = db
    .prepare(
      `SELECT r.application_number, t.title_ar as course_title, r.full_name, r.email, r.phone, r.whatsapp,
              r.governorate, r.qualification, r.job_title, r.specialization, r.member_number, r.status,
              r.rejection_reason, r.created_at
       FROM training_registrations r
       JOIN trainings t ON t.id = r.training_id
       ${courseId > 0 ? 'WHERE r.training_id = ?' : ''}
       ORDER BY r.id DESC`
    )
    .all(...(courseId > 0 ? [courseId] : [])) as any[];

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Applications');
  ws.columns = [
    { header: 'رقم الطلب', key: 'application_number', width: 20 },
    { header: 'الدورة التدريبية', key: 'course_title', width: 32 },
    { header: 'الاسم الكامل', key: 'full_name', width: 28 },
    { header: 'البريد الإلكتروني', key: 'email', width: 26 },
    { header: 'الهاتف', key: 'phone', width: 16 },
    { header: 'واتساب', key: 'whatsapp', width: 16 },
    { header: 'المحافظة', key: 'governorate', width: 16 },
    { header: 'المؤهل', key: 'qualification', width: 20 },
    { header: 'الوظيفة', key: 'job_title', width: 20 },
    { header: 'التخصص', key: 'specialization', width: 20 },
    { header: 'رقم العضوية', key: 'member_number', width: 14 },
    { header: 'الحالة', key: 'status', width: 14 },
    { header: 'ملاحظة/سبب الرفض', key: 'rejection_reason', width: 26 },
    { header: 'تاريخ التقديم', key: 'created_at', width: 20 }
  ];
  ws.addRows(rows);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="lms-applications.xlsx"');
  await wb.xlsx.write(res);
  res.end();
});

router.get('/admin/export/trainees.xlsx', requireLmsPerm('lms:reports'), async (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT tr.trainee_number, tr.full_name, tr.email, tr.phone, tr.governorate, tr.qualification, tr.job_title,
              COALESCE(m.member_number, '') as member_number,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.trainee_id = tr.id) as courses_count,
              (SELECT ROUND(COALESCE(AVG(e.progress_percent), 0)) FROM lms_enrollments e WHERE e.trainee_id = tr.id) as avg_progress,
              (SELECT COUNT(*) FROM certificates c WHERE c.trainee_id = tr.id AND c.status != 'revoked') as certs_count,
              tr.created_at
       FROM lms_trainees tr
       LEFT JOIN members m ON m.id = tr.member_id
       ORDER BY tr.id DESC`
    )
    .all() as any[];

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Trainees');
  ws.columns = [
    { header: 'رقم المتدرب', key: 'trainee_number', width: 18 },
    { header: 'الاسم الكامل', key: 'full_name', width: 28 },
    { header: 'البريد الإلكتروني', key: 'email', width: 26 },
    { header: 'الهاتف', key: 'phone', width: 16 },
    { header: 'المحافظة', key: 'governorate', width: 16 },
    { header: 'المؤهل', key: 'qualification', width: 20 },
    { header: 'الوظيفة', key: 'job_title', width: 20 },
    { header: 'رقم العضوية', key: 'member_number', width: 14 },
    { header: 'عدد الدورات', key: 'courses_count', width: 12 },
    { header: 'متوسط الإنجاز %', key: 'avg_progress', width: 14 },
    { header: 'الشهادات', key: 'certs_count', width: 10 },
    { header: 'تاريخ التسجيل', key: 'created_at', width: 20 }
  ];
  ws.addRows(rows);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="lms-trainees.xlsx"');
  await wb.xlsx.write(res);
  res.end();
});

// ============================================================================
// 6. TRAINEES & ENROLLMENTS MANAGEMENT
// ============================================================================

router.get('/admin/trainees', requireLmsPerm('lms:trainees'), (req: AuthedRequest, res: Response) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const where = q
    ? `WHERE lower(tr.full_name) LIKE ? OR lower(tr.email) LIKE ? OR tr.phone LIKE ? OR lower(tr.trainee_number) LIKE ? OR COALESCE(m.member_number,'') LIKE ?`
    : '';
  const like = `%${q}%`;
  const rows = db
    .prepare(
      `SELECT tr.*, COALESCE(m.member_number, '') as member_number,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.trainee_id = tr.id) as courses_count,
              (SELECT ROUND(COALESCE(AVG(e.progress_percent), 0)) FROM lms_enrollments e WHERE e.trainee_id = tr.id) as avg_progress,
              (SELECT COUNT(*) FROM certificates c WHERE c.trainee_id = tr.id AND c.status != 'revoked') as certs_count
       FROM lms_trainees tr
       LEFT JOIN members m ON m.id = tr.member_id
       ${where}
       ORDER BY tr.id DESC LIMIT 300`
    )
    .all(...(q ? [like, like, like, like, like] : []));
  res.json({ items: rows });
});

router.get('/admin/enrollments', requireLmsPerm('lms:trainees'), (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.query.course_id) || 0;
  const rows = db
    .prepare(
      `SELECT e.*, tr.trainee_number, tr.full_name, tr.email, tr.phone, COALESCE(m.member_number, '') as member_number,
              t.title_ar as course_title
       FROM lms_enrollments e
       JOIN lms_trainees tr ON tr.id = e.trainee_id
       LEFT JOIN members m ON m.id = tr.member_id
       JOIN trainings t ON t.id = e.course_id
       ${courseId > 0 ? 'WHERE e.course_id = ?' : ''}
       ORDER BY e.id DESC LIMIT 400`
    )
    .all(...(courseId > 0 ? [courseId] : []));
  res.json({ items: rows });
});

router.post('/admin/enrollments', requireLmsPerm('lms:trainees'), (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.body?.course_id);
  const traineeId = Number(req.body?.trainee_id);
  const trainee = db.prepare(`SELECT * FROM lms_trainees WHERE id = ?`).get(traineeId) as any;
  const course = db.prepare(`SELECT id, title_ar FROM trainings WHERE id = ?`).get(courseId) as any;
  if (!trainee || !course) return res.status(404).json({ error: 'المتدرب أو الدورة غير موجود' });

  db.prepare(
    `INSERT INTO lms_enrollments (course_id, trainee_id, user_id, status)
     VALUES (?, ?, ?, 'active')
     ON CONFLICT(course_id, trainee_id) DO UPDATE SET status = 'active'`
  ).run(courseId, traineeId, trainee.user_id || null);

  const cnt = Number((db.prepare(`SELECT COUNT(*) as c FROM lms_enrollments WHERE course_id = ? AND status IN ('active','completed')`).get(courseId) as any)?.c || 0);
  db.prepare(`UPDATE trainings SET seats_taken = ? WHERE id = ?`).run(cnt, courseId);

  pushLmsNotification({
    userId: trainee.user_id || null,
    targetEmail: trainee.email,
    courseId,
    titleAr: `تم تسجيلك في دورة: ${course.title_ar}`,
    messageAr: 'أضافتك إدارة التدريب إلى هذه الدورة. يمكنك البدء من بوابة المتدرب.',
    category: 'enrollment',
    actionUrl: `/student-portal/courses/${courseId}`
  });
  logAudit(req, 'lms_manual_enroll', 'lms_enrollment', `${courseId}:${traineeId}`);
  res.status(201).json({ success: true });
});

// ============================================================================
// 7. INSTRUCTORS CRUD & COURSE ASSIGNMENT
// ============================================================================

router.get('/admin/instructors', requireLmsPerm('lms:instructors'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT i.*,
         (SELECT COUNT(*) FROM lms_course_instructors ci WHERE ci.instructor_id = i.id) as courses_count
       FROM lms_instructors i
       ORDER BY i.id DESC`
    )
    .all();
  res.json({ items: rows });
});

router.post('/admin/instructors', requireLmsPerm('lms:instructors'), async (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const fullName = String(b.full_name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '').trim();
  if (!fullName || !email || !email.includes('@')) {
    res.status(400).json({ error: 'الاسم الكامل والبريد الإلكتروني مطلوبان' });
    return;
  }

  let userId: number | null = null;
  const existingUser = db.prepare(`SELECT id FROM users WHERE lower(email) = lower(?) LIMIT 1`).get(email) as any;
  if (existingUser) {
    userId = Number(existingUser.id);
  } else if (password.length >= 8) {
    const hash = await bcrypt.hash(password, 12);
    const uInfo = db.prepare(`INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'instructor', 'active')`).run(fullName, email, hash);
    userId = Number(uInfo.lastInsertRowid);
  } else {
    res.status(400).json({ error: 'يرجى إدخال كلمة مرور (8 أحرف على الأقل) لحساب المدرب الجديد' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO lms_instructors (user_id, full_name, email, phone, title_ar, specialization, qualifications, experience_summary, avatar_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      fullName,
      email,
      String(b.phone || '').trim(),
      String(b.title_ar || 'مدرب معتمد').trim(),
      String(b.specialization || '').trim(),
      String(b.qualifications || '').trim(),
      String(b.experience_summary || '').trim(),
      String(b.avatar_url || '').trim()
    );
  const instId = Number(info.lastInsertRowid);
  if (Number(b.course_id) > 0) {
    db.prepare(`INSERT OR IGNORE INTO lms_course_instructors (course_id, instructor_id, role) VALUES (?, ?, 'lead')`).run(Number(b.course_id), instId);
    db.prepare(`UPDATE trainings SET instructor_id = ?, trainer_name = ? WHERE id = ?`).run(instId, fullName, Number(b.course_id));
  }
  logAudit(req, 'lms_instructor_create', 'lms_instructor', instId, { email });
  res.status(201).json({ success: true, id: instId });
});

router.post('/admin/instructors/:id/assign', requireLmsPerm('lms:instructors'), (req: AuthedRequest, res: Response) => {
  const instId = Number(req.params.id);
  const courseId = Number(req.body?.course_id);
  const inst = db.prepare(`SELECT id, full_name FROM lms_instructors WHERE id = ?`).get(instId) as any;
  if (!inst || !courseId) return res.status(400).json({ error: 'بيانات الربط غير مكتملة' });
  db.prepare(`INSERT OR IGNORE INTO lms_course_instructors (course_id, instructor_id, role) VALUES (?, ?, 'lead')`).run(courseId, instId);
  db.prepare(`UPDATE trainings SET instructor_id = ?, trainer_name = ? WHERE id = ?`).run(instId, inst.full_name, courseId);
  res.json({ success: true });
});

// ============================================================================
// 8. SHARED COURSE-SCOPED ROUTES (ADMIN OR ASSIGNED INSTRUCTOR)
// ============================================================================

router.get('/manage/courses/:courseId/full', (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req.user, courseId)) {
    return res.status(403).json({ error: 'غير مصرح لك بإدارة هذه الدورة' });
  }
  const course = db.prepare(`SELECT * FROM trainings WHERE id = ?`).get(courseId);
  const modules = db.prepare(`SELECT * FROM lms_modules WHERE course_id = ? ORDER BY sort_order ASC, id ASC`).all(courseId) as any[];
  const lessons = db.prepare(`SELECT * FROM lms_lessons WHERE course_id = ? ORDER BY sort_order ASC, id ASC`).all(courseId) as any[];
  const attachments = db.prepare(`SELECT * FROM lms_lesson_attachments WHERE course_id = ? ORDER BY id ASC`).all(courseId) as any[];
  const exams = (db.prepare(`SELECT * FROM lms_exams WHERE course_id = ? ORDER BY id DESC`).all(courseId) as any[]).map((ex) => ({
    ...ex,
    questions: db
      .prepare(`SELECT * FROM lms_exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC`)
      .all(ex.id)
      .map((q: any) => ({ ...q, options: safeJsonParse<string[]>(q.options_json, []) }))
  }));
  const attempts = db
    .prepare(
      `SELECT ea.*, tr.full_name as trainee_name, tr.trainee_number, ex.title_ar as exam_title
       FROM lms_exam_attempts ea
       JOIN lms_trainees tr ON tr.id = ea.trainee_id
       JOIN lms_exams ex ON ex.id = ea.exam_id
       WHERE ea.course_id = ? AND ea.status != 'in_progress'
       ORDER BY ea.id DESC LIMIT 200`
    )
    .all(courseId)
    .map((a: any) => ({ ...a, answers: safeJsonParse<Record<string, string>>(a.answers_json, {}) }));

  const assignments = db.prepare(`SELECT * FROM lms_assignments WHERE course_id = ? ORDER BY id DESC`).all(courseId);
  const submissions = db
    .prepare(
      `SELECT s.*, tr.full_name as trainee_name, tr.trainee_number, a.title_ar as assignment_title, a.max_score
       FROM lms_assignment_submissions s
       JOIN lms_trainees tr ON tr.id = s.trainee_id
       JOIN lms_assignments a ON a.id = s.assignment_id
       WHERE s.course_id = ?
       ORDER BY s.id DESC LIMIT 200`
    )
    .all(courseId);

  const sessions = db
    .prepare(
      `SELECT s.*,
         (SELECT COUNT(*) FROM lms_attendance_records ar WHERE ar.session_id = s.id AND ar.status IN ('present','late')) as present_count
       FROM lms_attendance_sessions s
       WHERE s.course_id = ?
       ORDER BY s.id DESC`
    )
    .all(courseId);

  const announcements = db.prepare(`SELECT * FROM lms_announcements WHERE course_id = ? ORDER BY is_pinned DESC, id DESC`).all(courseId);
  const enrollments = db
    .prepare(
      `SELECT e.*, tr.trainee_number, tr.full_name, tr.email, tr.phone
       FROM lms_enrollments e
       JOIN lms_trainees tr ON tr.id = e.trainee_id
       WHERE e.course_id = ?
       ORDER BY e.id DESC`
    )
    .all(courseId);

  res.json({
    course,
    modules: modules.map((m) => ({
      ...m,
      lessons: lessons
        .filter((l) => Number(l.module_id) === Number(m.id))
        .map((l) => ({ ...l, attachments: attachments.filter((a) => Number(a.lesson_id) === Number(l.id)) }))
    })),
    exams,
    attempts,
    assignments,
    submissions,
    sessions,
    announcements,
    enrollments
  });
});

// Modules & Lessons CRUD
router.post('/manage/courses/:courseId/modules', (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req.user, courseId)) return res.status(403).json({ error: 'غير مصرح' });
  const titleAr = String(req.body?.title_ar || '').trim();
  if (!titleAr) return res.status(400).json({ error: 'عنوان الوحدة مطلوب' });
  const maxOrder = Number((db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as m FROM lms_modules WHERE course_id = ?`).get(courseId) as any)?.m || 0);
  const info = db
    .prepare(`INSERT INTO lms_modules (course_id, title_ar, description_ar, sort_order, is_published) VALUES (?, ?, ?, ?, 1)`)
    .run(courseId, titleAr, String(req.body?.description_ar || '').trim(), maxOrder + 1);
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
});

router.delete('/manage/modules/:moduleId', (req: AuthedRequest, res: Response) => {
  const mod = db.prepare(`SELECT course_id FROM lms_modules WHERE id = ?`).get(Number(req.params.moduleId)) as any;
  if (!mod || !canManageCourse(req.user, mod.course_id)) return res.status(403).json({ error: 'غير مصرح' });
  db.prepare(`DELETE FROM lms_modules WHERE id = ?`).run(Number(req.params.moduleId));
  res.json({ success: true });
});

router.post('/manage/courses/:courseId/lessons', (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req.user, courseId)) return res.status(403).json({ error: 'غير مصرح' });
  const b = req.body || {};
  const moduleId = Number(b.module_id);
  const titleAr = String(b.title_ar || '').trim();
  if (!moduleId || !titleAr) return res.status(400).json({ error: 'الوحدة وعنوان الدرس مطلوبان' });
  if (!isSafeHttpOrLocalUrl(b.video_url) || !isSafeHttpOrLocalUrl(b.meeting_url)) {
    return res.status(400).json({ error: 'رابط الفيديو أو المحاضرة غير صالح' });
  }
  const maxOrder = Number((db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as m FROM lms_lessons WHERE module_id = ?`).get(moduleId) as any)?.m || 0);
  const info = db
    .prepare(
      `INSERT INTO lms_lessons (course_id, module_id, title_ar, lesson_type, summary_ar, content_ar, video_url, meeting_url, scheduled_at, duration_minutes, is_free_preview, is_published, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(
      courseId,
      moduleId,
      titleAr,
      ['video', 'live', 'reading', 'file'].includes(String(b.lesson_type)) ? String(b.lesson_type) : 'video',
      String(b.summary_ar || '').trim(),
      String(b.content_ar || '').trim(),
      String(b.video_url || '').trim(),
      String(b.meeting_url || '').trim(),
      String(b.scheduled_at || '').trim(),
      Math.max(0, Number(b.duration_minutes) || 0),
      b.is_free_preview ? 1 : 0,
      maxOrder + 1
    );
  const totalSessions = Number((db.prepare(`SELECT COUNT(*) as c FROM lms_lessons WHERE course_id = ?`).get(courseId) as any)?.c || 0);
  db.prepare(`UPDATE trainings SET sessions_count = CASE WHEN sessions_count < ? THEN ? ELSE sessions_count END WHERE id = ?`).run(
    totalSessions,
    totalSessions,
    courseId
  );
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
});

router.delete('/manage/lessons/:lessonId', (req: AuthedRequest, res: Response) => {
  const lesson = db.prepare(`SELECT course_id, video_url FROM lms_lessons WHERE id = ?`).get(Number(req.params.lessonId)) as any;
  if (!lesson || !canManageCourse(req.user, lesson.course_id)) return res.status(403).json({ error: 'غير مصرح' });
  safeDeleteUploadedLmsFile(lesson.video_url);
  db.prepare(`DELETE FROM lms_lessons WHERE id = ?`).run(Number(req.params.lessonId));
  res.json({ success: true });
});

router.post('/manage/lessons/:lessonId/attachments', (req: AuthedRequest, res: Response) => {
  const lessonId = Number(req.params.lessonId);
  const lesson = db.prepare(`SELECT course_id FROM lms_lessons WHERE id = ?`).get(lessonId) as any;
  if (!lesson || !canManageCourse(req.user, lesson.course_id)) return res.status(403).json({ error: 'غير مصرح' });
  const { title_ar, file_url, file_name, file_type, file_size, allow_download } = req.body || {};
  if (!title_ar || !file_url || !isSafeHttpOrLocalUrl(file_url)) {
    return res.status(400).json({ error: 'عنوان الملف ورابطه مطلوبان' });
  }
  const info = db
    .prepare(
      `INSERT INTO lms_lesson_attachments (lesson_id, course_id, title_ar, file_url, file_name, file_type, file_size, allow_download)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(lessonId, lesson.course_id, String(title_ar).trim(), String(file_url).trim(), String(file_name || ''), String(file_type || ''), Number(file_size) || 0, allow_download === false ? 0 : 1);
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
});

// Exams, Questions & Manual Essay Grading
router.post('/manage/courses/:courseId/exams', (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req.user, courseId)) return res.status(403).json({ error: 'غير مصرح' });
  const b = req.body || {};
  const titleAr = String(b.title_ar || '').trim();
  if (!titleAr) return res.status(400).json({ error: 'عنوان الاختبار مطلوب' });
  const info = db
    .prepare(
      `INSERT INTO lms_exams (course_id, title_ar, description_ar, scheduled_at, due_at, duration_minutes, pass_score, max_attempts, shuffle_questions, show_results_immediately, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      courseId,
      titleAr,
      String(b.description_ar || '').trim(),
      String(b.scheduled_at || '').trim(),
      String(b.due_at || '').trim(),
      Math.max(5, Number(b.duration_minutes) || 30),
      Math.min(100, Math.max(0, Number(b.pass_score) || 60)),
      Math.max(1, Number(b.max_attempts) || 1),
      b.shuffle_questions ? 1 : 0,
      b.show_results_immediately === false ? 0 : 1
    );
  const examId = Number(info.lastInsertRowid);
  // Notify enrolled trainees
  const enrolled = db.prepare(`SELECT user_id, tr.email FROM lms_enrollments e JOIN lms_trainees tr ON tr.id = e.trainee_id WHERE e.course_id = ?`).all(courseId) as any[];
  for (const e of enrolled) {
    pushLmsNotification({
      userId: e.user_id,
      targetEmail: e.email,
      courseId,
      titleAr: `تم نشر اختبار جديد: ${titleAr}`,
      messageAr: `مدة الاختبار ${b.duration_minutes || 30} دقيقة ودرجة النجاح ${b.pass_score || 60}%.`,
      category: 'exam',
      actionUrl: `/student-portal/courses/${courseId}`
    });
  }
  res.status(201).json({ success: true, id: examId });
});

router.post('/manage/exams/:examId/questions', (req: AuthedRequest, res: Response) => {
  const examId = Number(req.params.examId);
  const exam = db.prepare(`SELECT course_id FROM lms_exams WHERE id = ?`).get(examId) as any;
  if (!exam || !canManageCourse(req.user, exam.course_id)) return res.status(403).json({ error: 'غير مصرح' });
  const b = req.body || {};
  const qText = String(b.question_text || '').trim();
  if (!qText) return res.status(400).json({ error: 'نص السؤال مطلوب' });
  const qType = ['mcq', 'true_false', 'short', 'essay'].includes(String(b.question_type)) ? String(b.question_type) : 'mcq';
  const options =
    qType === 'true_false'
      ? ['صح', 'خطأ']
      : Array.isArray(b.options)
        ? b.options.map((x: unknown) => String(x).trim()).filter(Boolean)
        : String(b.options_text || '')
            .split(/\r?\n/)
            .map((x) => x.trim())
            .filter(Boolean);
  const info = db
    .prepare(
      `INSERT INTO lms_exam_questions (exam_id, question_type, question_text, options_json, correct_answer, points, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(examId, qType, qText, JSON.stringify(options), String(b.correct_answer || '').trim(), Math.max(0.5, Number(b.points) || 1), Number(b.sort_order) || 0);
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
});

router.post('/manage/attempts/:attemptId/grade', (req: AuthedRequest, res: Response) => {
  const attemptId = Number(req.params.attemptId);
  const attempt = db.prepare(`SELECT * FROM lms_exam_attempts WHERE id = ?`).get(attemptId) as any;
  if (!attempt || !canManageCourse(req.user, attempt.course_id)) return res.status(403).json({ error: 'غير مصرح' });
  const exam = db.prepare(`SELECT title_ar, pass_score FROM lms_exams WHERE id = ?`).get(attempt.exam_id) as any;
  const manualScore = Math.max(0, Number(req.body?.manual_score) || 0);
  const totalScore = Math.min(Number(attempt.max_score || manualScore), Number(attempt.auto_score || 0) + manualScore);
  const pct = Number(attempt.max_score) > 0 ? Math.round((totalScore / Number(attempt.max_score)) * 100) : 0;
  const passed = pct >= Number(exam?.pass_score || 60) ? 1 : 0;

  db.prepare(
    `UPDATE lms_exam_attempts
     SET manual_score = ?, total_score = ?, percentage = ?, passed = ?, status = 'graded', graded_by = ?, graded_at = datetime('now')
     WHERE id = ?`
  ).run(manualScore, totalScore, pct, passed, req.user!.email, attemptId);

  db.prepare(`UPDATE lms_enrollments SET final_score = MAX(COALESCE(final_score, 0), ?) WHERE course_id = ? AND trainee_id = ?`).run(
    pct,
    attempt.course_id,
    attempt.trainee_id
  );
  const tr = db.prepare(`SELECT user_id, email FROM lms_trainees WHERE id = ?`).get(attempt.trainee_id) as any;
  if (tr) {
    pushLmsNotification({
      userId: tr.user_id,
      targetEmail: tr.email,
      courseId: attempt.course_id,
      titleAr: `تم تصحيح اختبار: ${exam?.title_ar || ''}`,
      messageAr: `درجتك النهائية ${totalScore}/${attempt.max_score} (${pct}%).`,
      category: 'exam',
      actionUrl: `/student-portal/courses/${attempt.course_id}`
    });
  }
  res.json({ success: true, total_score: totalScore, percentage: pct, passed: Boolean(passed) });
});

// Assignments & Grading / Return for edit
router.post('/manage/courses/:courseId/assignments', (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req.user, courseId)) return res.status(403).json({ error: 'غير مصرح' });
  const b = req.body || {};
  const titleAr = String(b.title_ar || '').trim();
  if (!titleAr) return res.status(400).json({ error: 'عنوان التكليف مطلوب' });
  const info = db
    .prepare(
      `INSERT INTO lms_assignments (course_id, title_ar, description_ar, instructions_ar, attachment_url, attachment_name, due_at, max_score, allow_resubmit, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      courseId,
      titleAr,
      String(b.description_ar || '').trim(),
      String(b.instructions_ar || '').trim(),
      String(b.attachment_url || '').trim(),
      String(b.attachment_name || '').trim(),
      String(b.due_at || '').trim(),
      Math.max(1, Number(b.max_score) || 100),
      b.allow_resubmit === false ? 0 : 1
    );
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
});

router.post('/manage/submissions/:submissionId/grade', (req: AuthedRequest, res: Response) => {
  const subId = Number(req.params.submissionId);
  const sub = db.prepare(`SELECT * FROM lms_assignment_submissions WHERE id = ?`).get(subId) as any;
  if (!sub || !canManageCourse(req.user, sub.course_id)) return res.status(403).json({ error: 'غير مصرح' });
  const status = req.body?.status === 'returned' ? 'returned' : 'graded';
  const score = status === 'graded' ? Number(req.body?.score) || 0 : null;
  const feedback = String(req.body?.feedback_ar || '').trim();
  db.prepare(
    `UPDATE lms_assignment_submissions SET status = ?, score = ?, feedback_ar = ?, graded_by = ?, graded_at = datetime('now') WHERE id = ?`
  ).run(status, score, feedback, req.user!.email, subId);

  const tr = db.prepare(`SELECT user_id, email FROM lms_trainees WHERE id = ?`).get(sub.trainee_id) as any;
  if (tr) {
    pushLmsNotification({
      userId: tr.user_id,
      targetEmail: tr.email,
      courseId: sub.course_id,
      titleAr: status === 'returned' ? 'تمت إعادة تكليف للتعديل' : 'تم تقييم تكليفك',
      messageAr: status === 'returned' ? feedback || 'يرجى مراجعة ملاحظات المدرب وإعادة التسليم.' : `الدرجة: ${score}. ${feedback}`,
      category: 'assignment',
      actionUrl: `/student-portal/courses/${sub.course_id}`
    });
  }
  res.json({ success: true });
});

// Attendance Sessions & QR + Recording
router.post('/manage/courses/:courseId/attendance-sessions', async (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  if (!canManageCourse(req.user, courseId)) return res.status(403).json({ error: 'غير مصرح' });
  const titleAr = String(req.body?.title_ar || '').trim();
  const sessionDate = String(req.body?.session_date || new Date().toISOString().slice(0, 10)).trim();
  const mode = ['online', 'onsite', 'hybrid'].includes(String(req.body?.session_mode)) ? String(req.body.session_mode) : 'online';
  if (!titleAr) return res.status(400).json({ error: 'عنوان الجلسة مطلوب' });
  const qrToken = `ATT-${courseId}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const info = db
    .prepare(
      `INSERT INTO lms_attendance_sessions (course_id, title_ar, session_date, session_mode, qr_token, is_open, created_by)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    )
    .run(courseId, titleAr, sessionDate, mode, qrToken, req.user!.email);
  const qrDataUrl = await QRCode.toDataURL(qrToken, { width: 220, margin: 1 }).catch(() => '');
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid), qr_token: qrToken, qrDataUrl });
});

router.get('/manage/attendance-sessions/:sessionId/records', async (req: AuthedRequest, res: Response) => {
  const sessionId = Number(req.params.sessionId);
  const session = db.prepare(`SELECT * FROM lms_attendance_sessions WHERE id = ?`).get(sessionId) as any;
  if (!session || !canManageCourse(req.user, session.course_id)) return res.status(403).json({ error: 'غير مصرح' });
  const enrolled = db
    .prepare(
      `SELECT tr.id as trainee_id, tr.trainee_number, tr.full_name,
              COALESCE(ar.status, 'absent') as status, COALESCE(ar.note, '') as note
       FROM lms_enrollments e
       JOIN lms_trainees tr ON tr.id = e.trainee_id
       LEFT JOIN lms_attendance_records ar ON ar.session_id = ? AND ar.trainee_id = tr.id
       WHERE e.course_id = ?
       ORDER BY tr.full_name ASC`
    )
    .all(sessionId, session.course_id);
  const qrDataUrl = await QRCode.toDataURL(session.qr_token, { width: 220, margin: 1 }).catch(() => '');
  res.json({ session: { ...session, qrDataUrl }, records: enrolled });
});

router.post('/manage/attendance-sessions/:sessionId/mark', (req: AuthedRequest, res: Response) => {
  const sessionId = Number(req.params.sessionId);
  const session = db.prepare(`SELECT * FROM lms_attendance_sessions WHERE id = ?`).get(sessionId) as any;
  if (!session || !canManageCourse(req.user, session.course_id)) return res.status(403).json({ error: 'غير مصرح' });
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  db.transaction(() => {
    for (const item of entries) {
      const traineeId = Number(item.trainee_id);
      const status = ['present', 'absent', 'late', 'excused'].includes(String(item.status)) ? String(item.status) : 'absent';
      if (!traineeId) continue;
      db.prepare(
        `INSERT INTO lms_attendance_records (session_id, course_id, trainee_id, status, note, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id, trainee_id) DO UPDATE SET status = excluded.status, note = excluded.note, recorded_by = excluded.recorded_by`
      ).run(sessionId, session.course_id, traineeId, status, String(item.note || ''), req.user!.email);
      recalculateAttendancePercent(session.course_id, traineeId);
    }
  })();
  res.json({ success: true });
});

// Announcements
router.post('/manage/announcements', (req: AuthedRequest, res: Response) => {
  const rawCourseId = req.body?.course_id ? Number(req.body.course_id) : null;
  if (rawCourseId) {
    if (!canManageCourse(req.user, rawCourseId)) return res.status(403).json({ error: 'غير مصرح' });
  } else if (!hasLmsAdminPerm(req.user, 'lms')) {
    return res.status(403).json({ error: 'الإعلانات العامة مخصصة لإدارة التدريب فقط' });
  }
  const titleAr = String(req.body?.title_ar || '').trim();
  const bodyAr = String(req.body?.body_ar || '').trim();
  if (!titleAr || !bodyAr) return res.status(400).json({ error: 'العنوان ونص الإعلان مطلوبان' });

  const info = db
    .prepare(
      `INSERT INTO lms_announcements (course_id, title_ar, body_ar, priority, author_name, author_user_id, is_pinned)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      rawCourseId,
      titleAr,
      bodyAr,
      ['normal', 'important', 'urgent'].includes(String(req.body?.priority)) ? String(req.body.priority) : 'normal',
      req.user!.name || 'إدارة التدريب',
      req.user!.userId,
      req.body?.is_pinned ? 1 : 0
    );

  // Also fan out into notifications center for enrolled trainees
  if (rawCourseId) {
    const enrolled = db
      .prepare(`SELECT tr.user_id, tr.email FROM lms_enrollments e JOIN lms_trainees tr ON tr.id = e.trainee_id WHERE e.course_id = ?`)
      .all(rawCourseId) as any[];
    for (const e of enrolled) {
      pushLmsNotification({
        userId: e.user_id,
        targetEmail: e.email,
        courseId: rawCourseId,
        titleAr,
        messageAr: bodyAr.slice(0, 220),
        category: 'announcement',
        actionUrl: `/student-portal/courses/${rawCourseId}`
      });
    }
  }
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
});

// ============================================================================
// 9. CERTIFICATES (ISSUE WITH DUPLICATE GUARD + REVOKE WITH REASON)
// ============================================================================

router.get('/admin/certificates', requireLmsPerm('certificates'), (_req: AuthedRequest, res: Response) => {
  const rows = db.prepare(`SELECT * FROM certificates ORDER BY id DESC LIMIT 300`).all();
  res.json({ items: rows });
});

router.post('/admin/certificates/issue', requireLmsPerm('certificates'), (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.body?.course_id);
  const traineeId = Number(req.body?.trainee_id);
  const overrideDuplicate = Boolean(req.body?.override_duplicate);
  const overrideReason = String(req.body?.override_reason || '').trim();
  const gradeAr = String(req.body?.grade_ar || 'ممتاز').trim();

  const course = db.prepare(`SELECT * FROM trainings WHERE id = ?`).get(courseId) as any;
  const trainee = db.prepare(`SELECT * FROM lms_trainees WHERE id = ?`).get(traineeId) as any;
  if (!course || !trainee) return res.status(404).json({ error: 'الدورة أو المتدرب غير موجود' });

  const existing = db
    .prepare(`SELECT id, certificate_number FROM certificates WHERE training_id = ? AND trainee_id = ? AND status != 'revoked' LIMIT 1`)
    .get(courseId, traineeId) as any;
  if (existing && (!overrideDuplicate || !overrideReason)) {
    res.status(409).json({
      error: `تم إصدار شهادة مسبقاً لهذا المتدرب في نفس الدورة برقم (${existing.certificate_number}). لإصدار نسخة بديلة يرجى توضيح المبرر الإداري.`
    });
    return;
  }

  const certNum = generateNextCertificateNumber();
  const qrToken = crypto.randomBytes(10).toString('hex');
  const issueDate = new Date().toISOString().slice(0, 10);

  const info = db
    .prepare(
      `INSERT INTO certificates (
         certificate_number, member_id, trainee_id, user_id, recipient_name, recipient_email,
         course_title, issue_date, trainer_name, template_style, status, qr_token,
         activity_type, training_id, hours_count, grade_ar, title_ar, subtitle_ar
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'official_navy', 'active', ?, 'training', ?, ?, ?, 'شهادة إتمام برنامج تدريبي', 'تُمنح هذه الشهادة تقديراً لإتمام متطلبات البرنامج بنجاح')`
    )
    .run(
      certNum,
      trainee.member_id || null,
      trainee.id,
      trainee.user_id || null,
      trainee.full_name,
      trainee.email,
      course.title_ar,
      issueDate,
      course.trainer_name || 'إدارة التدريب',
      qrToken,
      course.id,
      Number(course.hours || 0),
      gradeAr
    );

  pushLmsNotification({
    userId: trainee.user_id || null,
    targetEmail: trainee.email,
    courseId: course.id,
    titleAr: `صدرت شهادتك الإلكترونية: ${course.title_ar}`,
    messageAr: `رقم الشهادة: ${certNum}. يمكنك عرضها وتحميلها بصيغة PDF من قسم الشهادات.`,
    category: 'certificate',
    actionUrl: '/student-portal/certificates'
  });

  logAudit(req, 'lms_certificate_issue', 'certificate', certNum, { courseId, traineeId, overrideReason });
  broadcastLiveSync('certificates');
  res.status(201).json({ success: true, id: Number(info.lastInsertRowid), certificate_number: certNum });
});

router.post('/admin/certificates/:id/revoke', requireLmsPerm('certificates'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'يرجى تسجيل سبب إلغاء الشهادة' });
  db.prepare(
    `UPDATE certificates SET status = 'revoked', revoked_at = datetime('now'), revoked_by = ?, revocation_reason = ? WHERE id = ?`
  ).run(req.user!.email, reason, id);
  logAudit(req, 'lms_certificate_revoke', 'certificate', id, { reason });
  res.json({ success: true });
});

// ============================================================================
// 10. ADMIN PASSWORD RESET TOKEN ISSUE & BACKUPS
// ============================================================================

router.post('/admin/users/issue-reset-token', requireLmsPerm('lms'), (req: AuthedRequest, res: Response) => {
  if (req.user?.adminRole !== 'super_admin' && req.user?.adminRole !== 'admin') {
    return res.status(403).json({ error: 'مقتصر على مدير النظام فقط' });
  }
  const email = String(req.body?.email || '').trim().toLowerCase();
  const user = db.prepare(`SELECT id, email FROM users WHERE lower(email) = lower(?) LIMIT 1`).get(email) as any;
  if (!user) return res.status(404).json({ error: 'لا يوجد مستخدم بهذا البريد الإلكتروني' });
  const rawToken = generateLmsCode('RST');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO lms_password_resets (user_id, email, token_hash, expires_at, requested_ip)
     VALUES (?, ?, ?, ?, 'admin_issued')`
  ).run(user.id, user.email, tokenHash, expiresAt);
  logAudit(req, 'lms_admin_issue_reset_token', 'user', user.id, { email: user.email });
  res.json({ success: true, token: rawToken, expires_at: expiresAt });
});

router.get('/admin/backups', requireLmsPerm('lms'), (_req: AuthedRequest, res: Response) => {
  const backupDir = path.resolve(process.cwd(), 'data', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => {
      const st = fs.statSync(path.join(backupDir, f));
      return { name: f, size: st.size, created_at: st.mtime.toISOString() };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json({ items: files });
});

router.post('/admin/backups/create', requireLmsPerm('lms'), async (req: AuthedRequest, res: Response) => {
  const backupDir = path.resolve(process.cwd(), 'data', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const name = `lms_backup_${stamp}.db`;
  const target = path.resolve(backupDir, name);
  if (!target.startsWith(backupDir + path.sep)) return res.status(400).json({ error: 'مسار غير صالح' });
  await db.backup(target);
  const st = fs.statSync(target);
  logAudit(req, 'lms_backup_create', 'database', name, { bytes: st.size });
  res.status(201).json({ success: true, name, size: st.size });
});

// ============================================================================
// 11. SCOPED INSTRUCTOR PORTAL DASHBOARD (/api/lms/instructor/dashboard)
// ============================================================================

router.get('/instructor/dashboard', (req: AuthedRequest, res: Response) => {
  const inst = getInstructorForUser(req.user!.userId);
  const isAdmin = hasLmsAdminPerm(req.user, 'lms:courses');
  if (!inst && !isAdmin) {
    return res.status(403).json({ error: 'هذه البوابة مخصصة للمدربين المعتمدين فقط' });
  }

  const courses = inst
    ? db
        .prepare(
          `SELECT DISTINCT t.*,
             (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status IN ('active','completed')) as enrolled_count,
             (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id) as lessons_count,
             (SELECT COUNT(*) FROM lms_assignment_submissions s WHERE s.course_id = t.id AND s.status = 'submitted') as pending_submissions,
             (SELECT COUNT(*) FROM lms_exam_attempts ea WHERE ea.course_id = t.id AND ea.status = 'pending_review') as pending_exams
           FROM trainings t
           LEFT JOIN lms_course_instructors ci ON ci.course_id = t.id
           WHERE (t.instructor_id = ? OR ci.instructor_id = ?) AND COALESCE(t.is_archived, 0) = 0
           ORDER BY t.id DESC`
        )
        .all(inst.id, inst.id)
    : db
        .prepare(
          `SELECT t.*,
             (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status IN ('active','completed')) as enrolled_count,
             (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id) as lessons_count,
             (SELECT COUNT(*) FROM lms_assignment_submissions s WHERE s.course_id = t.id AND s.status = 'submitted') as pending_submissions,
             (SELECT COUNT(*) FROM lms_exam_attempts ea WHERE ea.course_id = t.id AND ea.status = 'pending_review') as pending_exams
           FROM trainings t
           WHERE COALESCE(t.is_archived, 0) = 0
           ORDER BY t.id DESC`
        )
        .all();

  res.json({
    instructor: inst || { id: 0, full_name: req.user!.name, email: req.user!.email, title_ar: 'مدير التدريب' },
    courses
  });
});

export default router;
