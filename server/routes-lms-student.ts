import { Router, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { db, generateSafeCode, saveMediaBlob } from './db.ts';
import { type AuthedRequest, requireAuth } from './auth.ts';
import { broadcastLiveSync } from './liveSync.ts';
import { resolveBaseUrl } from './seo.ts';

const lmsStudentRouter = Router();

const publicLmsUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = path.resolve(process.cwd(), 'uploads', 'documents');
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
      cb(null, `tr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
    }
  }),
  limits: { fileSize: 12 * 1024 * 1024 }
});

function findCourseByParam(idOrSlug: string) {
  const numeric = Number(idOrSlug);
  if (Number.isInteger(numeric) && numeric > 0) {
    return db.prepare('SELECT * FROM trainings WHERE id = ? AND COALESCE(is_archived, 0) = 0').get(numeric) as any;
  }
  return db.prepare('SELECT * FROM trainings WHERE slug = ? AND COALESCE(is_archived, 0) = 0').get(idOrSlug) as any;
}

function getOrLinkTrainee(user: { userId: number; email: string; name: string }) {
  let trainee =
    (db.prepare('SELECT * FROM lms_trainees WHERE user_id = ?').get(user.userId) as any) ||
    (db.prepare('SELECT * FROM lms_trainees WHERE lower(email) = lower(?)').get(user.email) as any);

  if (trainee && !trainee.user_id) {
    db.prepare('UPDATE lms_trainees SET user_id = ? WHERE id = ?').run(user.userId, trainee.id);
    trainee.user_id = user.userId;
  }
  return trainee;
}

// ==================== PUBLIC CATALOG & COURSE DETAILS ====================
lmsStudentRouter.get('/public/courses', (req, res) => {
  const track = String(req.query.track || '').trim();
  const mode = String(req.query.mode || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  let sql = `
    SELECT t.*,
           (SELECT COUNT(*) FROM lms_modules m WHERE m.course_id = t.id AND m.is_published = 1) as modules_count,
           (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id AND l.is_published = 1) as lessons_count
    FROM trainings t
    WHERE COALESCE(t.is_archived, 0) = 0 AND COALESCE(t.is_published, 1) = 1
  `;
  const params: any[] = [];
  if (track && track !== 'all') {
    sql += ' AND t.track = ?';
    params.push(track);
  }
  if (mode && mode !== 'all') {
    sql += ' AND t.delivery_mode = ?';
    params.push(mode);
  }
  if (q) {
    sql += ' AND (lower(t.title_ar) LIKE ? OR lower(t.title_en) LIKE ? OR lower(t.description_ar) LIKE ? OR lower(t.trainer_name) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ' ORDER BY t.id DESC';

  const courses = db.prepare(sql).all(...params) as any[];
  const instStmt = db.prepare(
    `SELECT i.id, i.full_name, i.title_ar, i.specialization, i.avatar_url
     FROM lms_course_instructors ci JOIN lms_instructors i ON i.id = ci.instructor_id WHERE ci.course_id = ?`
  );
  res.json(courses.map((c) => ({ ...c, instructors: instStmt.all(c.id) })));
});

lmsStudentRouter.get('/public/courses/:id', (req, res) => {
  const course = findCourseByParam(String(req.params.id || ''));
  if (!course || Number(course.is_published ?? 1) === 0) {
    res.status(404).json({ error: 'الدورة التدريبية غير موجودة' });
    return;
  }

  const modules = db
    .prepare('SELECT id, title_ar, title_en, description_ar, sort_order FROM lms_modules WHERE course_id = ? AND is_published = 1 ORDER BY sort_order ASC, id ASC')
    .all(course.id) as any[];
  const lessons = db
    .prepare(
      `SELECT id, module_id, title_ar, title_en, lesson_type, summary_ar, duration_minutes, is_free_preview, sort_order
       FROM lms_lessons WHERE course_id = ? AND is_published = 1 ORDER BY sort_order ASC, id ASC`
    )
    .all(course.id) as any[];

  const syllabus = modules.map((m) => ({
    ...m,
    lessons: lessons.filter((l) => Number(l.module_id) === Number(m.id))
  }));

  const formFields = db
    .prepare('SELECT * FROM lms_course_form_fields WHERE course_id = ? AND is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all(course.id);

  const instructors = db
    .prepare(
      `SELECT i.id, i.full_name, i.title_ar, i.specialization, i.qualifications, i.experience_summary, i.avatar_url
       FROM lms_course_instructors ci JOIN lms_instructors i ON i.id = ci.instructor_id WHERE ci.course_id = ?`
    )
    .all(course.id);

  res.json({ course, syllabus, formFields, instructors });
});

lmsStudentRouter.post('/public/upload', publicLmsUpload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'يرجى اختيار ملف صالح' });
    return;
  }
  const url = `/uploads/documents/${req.file.filename}`;
  saveMediaBlob({
    publicUrl: url,
    folder: 'documents',
    filename: req.file.filename,
    mimeType: req.file.mimetype,
    buffer: fs.readFileSync(req.file.path)
  });
  res.json({ url, file_name: req.file.originalname, file_type: req.file.mimetype, file_size: req.file.size });
});

lmsStudentRouter.post('/public/courses/:id/register', (req, res) => {
  const course = findCourseByParam(String(req.params.id || ''));
  if (!course) {
    res.status(404).json({ error: 'الدورة التدريبية غير موجودة' });
    return;
  }
  if (course.registration_status !== 'open' || Number(course.allow_public_registration ?? 1) === 0) {
    res.status(400).json({ error: 'التسجيل في هذه الدورة مغلق حاليًا' });
    return;
  }

  const b = req.body || {};
  const fullName = String(b.full_name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const phone = String(b.phone || '').trim();
  if (!fullName || !email || !phone) {
    res.status(400).json({ error: 'الاسم الكامل والبريد الإلكتروني ورقم الهاتف مطلوبة' });
    return;
  }

  const dup = db
    .prepare("SELECT application_number, status FROM training_registrations WHERE training_id = ? AND (lower(email) = lower(?) OR phone = ?) AND status != 'rejected' LIMIT 1")
    .get(course.id, email, phone) as any;
  if (dup) {
    res.status(400).json({
      error: `لديك طلب مسجل بالفعل لهذه الدورة برقم (${dup.application_number}) وحالته: ${dup.status}`
    });
    return;
  }

  const appNumber = generateSafeCode('LMS');
  const password = String(b.password || '');
  let linkedUserId: number | null = null;
  if (password && password.length >= 8) {
    const existingUser = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email) as any;
    if (existingUser) {
      linkedUserId = existingUser.id;
    } else {
      const hash = bcrypt.hashSync(password, 12);
      const u = db
        .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'student', 'active')")
        .run(fullName, email, hash);
      linkedUserId = Number(u.lastInsertRowid);
    }
  }

  const customAnswers =
    typeof b.custom_answers === 'string'
      ? b.custom_answers
      : JSON.stringify(b.custom_answers || {});
  const attachments =
    typeof b.attachments === 'string'
      ? b.attachments
      : JSON.stringify(Array.isArray(b.attachments) ? b.attachments : []);

  const info = db
    .prepare(
      `INSERT INTO training_registrations (
        training_id, application_number, user_id, full_name, email, phone, whatsapp, governorate, member_number,
        national_id, gender, birth_date, age, qualification, job_title, organization, specialization,
        experiences, motivation, custom_answers_json, attachments_json, agreed_terms, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', datetime('now'))`
    )
    .run(
      course.id,
      appNumber,
      linkedUserId,
      fullName,
      email,
      phone,
      String(b.whatsapp || phone),
      String(b.governorate || ''),
      String(b.member_number || ''),
      String(b.national_id || ''),
      String(b.gender || ''),
      String(b.birth_date || ''),
      String(b.age || ''),
      String(b.qualification || ''),
      String(b.job_title || ''),
      String(b.organization || ''),
      String(b.specialization || ''),
      String(b.experiences || ''),
      String(b.motivation || ''),
      customAnswers,
      attachments,
      b.agreed_terms ? 1 : 1
    );

  db.prepare(
    `INSERT INTO lms_application_logs (registration_id, old_status, new_status, note, actor_email)
     VALUES (?, '', 'pending', 'تقديم طلب تسجيل عبر المنصة', ?)`
  ).run(info.lastInsertRowid, email);

  db.prepare(
    `INSERT INTO notifications (target_role, course_id, title_ar, message_ar, ref_type, ref_id, category)
     VALUES ('super_admin', ?, 'طلب تسجيل تدريبي جديد', ?, 'lms_application', ?, 'lms')`
  ).run(course.id, `تقدم ${fullName} للتسجيل في دورة (${course.title_ar}) برقم ${appNumber}`, appNumber);

  broadcastLiveSync('trainings');
  res.status(201).json({
    success: true,
    application_number: appNumber,
    status: 'pending',
    message: `تم إرسال طلب التسجيل في دورة "${course.title_ar}" بنجاح برقم متابعة ${appNumber}.`
  });
});

lmsStudentRouter.get('/public/registration-status', (req, res) => {
  const code = String(req.query.code || '').trim().toUpperCase();
  const phone = String(req.query.phone || '').trim();
  if (!code || !phone) {
    res.status(400).json({ error: 'أدخل رقم طلب التدريب ورقم الهاتف أو البريد الإلكتروني' });
    return;
  }
  const reg = db
    .prepare(
      `SELECT r.application_number, r.full_name, r.status, r.admin_notes, r.rejection_reason, r.created_at, r.reviewed_at,
              t.id as course_id, t.title_ar as course_title, t.start_date, t.delivery_mode,
              tr.trainee_number
       FROM training_registrations r
       JOIN trainings t ON t.id = r.training_id
       LEFT JOIN lms_trainees tr ON tr.id = r.trainee_id
       WHERE upper(r.application_number) = ? AND (r.phone = ? OR lower(r.email) = lower(?))
       LIMIT 1`
    )
    .get(code, phone, phone) as any;

  if (!reg) {
    res.status(404).json({ error: 'لم يتم العثور على طلب تسجيل مطابق لهذه البيانات' });
    return;
  }
  res.json({ application: reg });
});

lmsStudentRouter.get('/public/verify-certificate/:code', async (req, res) => {
  const code = String(req.params.code || '').trim();
  const cert = db
    .prepare(
      `SELECT id, certificate_number, recipient_name, course_title, issue_date, trainer_name, template_style,
              activity_type, hours_count, grade_ar, title_ar, subtitle_ar, body_text_ar, primary_color, accent_color, status, verified_count
       FROM certificates WHERE upper(certificate_number) = upper(?) OR qr_token = ? LIMIT 1`
    )
    .get(code, code) as any;
  if (!cert) {
    res.status(404).json({ valid: false, error: 'الشهادة غير مسجلة بالنظام' });
    return;
  }
  db.prepare('UPDATE certificates SET verified_count = COALESCE(verified_count, 0) + 1 WHERE id = ?').run(cert.id);
  const baseUrl = resolveBaseUrl(req);
  const verifyUrl = `${baseUrl}/verify-certificate?code=${encodeURIComponent(cert.certificate_number)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });
  res.json({ valid: cert.status === 'valid', certificate: cert, qrDataUrl, verifyUrl });
});

// ==================== AUTHENTICATED STUDENT / TRAINEE PORTAL ====================
lmsStudentRouter.get('/student/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = getOrLinkTrainee(req.user!);
  const pendingApplications = db
    .prepare(
      `SELECT r.id, r.application_number, r.status, r.created_at, t.id as course_id, t.title_ar as course_title, t.start_date
       FROM training_registrations r JOIN trainings t ON t.id = r.training_id
       WHERE r.user_id = ? OR lower(r.email) = lower(?)
       ORDER BY r.id DESC`
    )
    .all(req.user!.userId, req.user!.email);

  if (!trainee) {
    res.json({
      trainee: null,
      user: req.user,
      enrollments: [],
      pendingApplications,
      upcomingExams: [],
      pendingAssignments: [],
      announcements: [],
      certificatesCount: 0,
      unreadNotificationsCount: 0
    });
    return;
  }

  const enrollments = db
    .prepare(
      `SELECT e.*, t.title_ar, t.title_en, t.track, t.trainer_name, t.cover_image, t.hours, t.delivery_mode, t.start_date,
              (SELECT COUNT(*) FROM lms_lessons l WHERE l.course_id = t.id AND l.is_published = 1) as total_lessons
       FROM lms_enrollments e
       JOIN trainings t ON t.id = e.course_id
       WHERE e.trainee_id = ?
       ORDER BY e.id DESC`
    )
    .all(trainee.id) as any[];

  const courseIds = enrollments.map((e) => Number(e.course_id));
  let upcomingExams: any[] = [];
  let pendingAssignments: any[] = [];
  let announcements: any[] = [];

  if (courseIds.length > 0) {
    const placeholders = courseIds.map(() => '?').join(',');
    upcomingExams = db
      .prepare(
        `SELECT ex.*, t.title_ar as course_title,
                (SELECT COUNT(*) FROM lms_exam_attempts a WHERE a.exam_id = ex.id AND a.trainee_id = ?) as my_attempts
         FROM lms_exams ex JOIN trainings t ON t.id = ex.course_id
         WHERE ex.course_id IN (${placeholders}) AND ex.is_published = 1
         ORDER BY ex.id DESC LIMIT 10`
      )
      .all(trainee.id, ...courseIds);

    pendingAssignments = db
      .prepare(
        `SELECT a.*, t.title_ar as course_title,
                (SELECT s.status FROM lms_assignment_submissions s WHERE s.assignment_id = a.id AND s.trainee_id = ? ORDER BY s.id DESC LIMIT 1) as submission_status
         FROM lms_assignments a JOIN trainings t ON t.id = a.course_id
         WHERE a.course_id IN (${placeholders}) AND a.is_published = 1
         ORDER BY a.id DESC LIMIT 10`
      )
      .all(trainee.id, ...courseIds);

    announcements = db
      .prepare(
        `SELECT ann.*, t.title_ar as course_title
         FROM lms_announcements ann LEFT JOIN trainings t ON t.id = ann.course_id
         WHERE ann.course_id IN (${placeholders}) OR ann.course_id IS NULL
         ORDER BY ann.is_pinned DESC, ann.id DESC LIMIT 10`
      )
      .all(...courseIds);
  }

  const certificatesCount = (
    db
      .prepare("SELECT COUNT(*) c FROM certificates WHERE status = 'valid' AND (trainee_id = ? OR lower(recipient_email) = lower(?))")
      .get(trainee.id, req.user!.email) as any
  ).c;

  const unreadNotificationsCount = (
    db
      .prepare('SELECT COUNT(*) c FROM notifications WHERE is_read = 0 AND (user_id = ? OR lower(target_email) = lower(?))')
      .get(req.user!.userId, req.user!.email) as any
  ).c;

  res.json({
    trainee,
    user: req.user,
    enrollments,
    pendingApplications,
    upcomingExams,
    pendingAssignments,
    announcements,
    certificatesCount,
    unreadNotificationsCount
  });
});

lmsStudentRouter.get('/student/courses', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = getOrLinkTrainee(req.user!);
  const applications = db
    .prepare(
      `SELECT r.*, t.title_ar as course_title, t.cover_image, t.track, t.delivery_mode, t.start_date
       FROM training_registrations r JOIN trainings t ON t.id = r.training_id
       WHERE r.user_id = ? OR lower(r.email) = lower(?)
       ORDER BY r.id DESC`
    )
    .all(req.user!.userId, req.user!.email);

  const enrollments = trainee
    ? db
        .prepare(
          `SELECT e.*, t.title_ar, t.title_en, t.track, t.trainer_name, t.cover_image, t.hours, t.delivery_mode, t.start_date, t.meeting_url
           FROM lms_enrollments e JOIN trainings t ON t.id = e.course_id
           WHERE e.trainee_id = ? ORDER BY e.id DESC`
        )
        .all(trainee.id)
    : [];

  res.json({ trainee, enrollments, applications });
});

lmsStudentRouter.get('/student/courses/:courseId', requireAuth, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee) {
    res.status(403).json({ error: 'لا يوجد ملف متدرب مقيد لهذا الحساب بعد' });
    return;
  }
  const enrollment = db
    .prepare('SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ?')
    .get(courseId, trainee.id) as any;
  if (!enrollment) {
    res.status(403).json({ error: 'أنت غير مقيد في هذه الدورة التدريبية' });
    return;
  }

  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(courseId) as any;
  const modules = db
    .prepare('SELECT * FROM lms_modules WHERE course_id = ? AND is_published = 1 ORDER BY sort_order ASC, id ASC')
    .all(courseId) as any[];
  const lessons = db
    .prepare('SELECT * FROM lms_lessons WHERE course_id = ? AND is_published = 1 ORDER BY sort_order ASC, id ASC')
    .all(courseId) as any[];
  const attachments = db.prepare('SELECT * FROM lms_lesson_attachments WHERE course_id = ? ORDER BY id ASC').all(courseId) as any[];
  const progressRows = db.prepare('SELECT * FROM lms_lesson_progress WHERE enrollment_id = ?').all(enrollment.id) as any[];
  const progressMap = new Map(progressRows.map((p) => [Number(p.lesson_id), p]));

  const enrichedModules = modules.map((m) => ({
    ...m,
    lessons: lessons
      .filter((l) => Number(l.module_id) === Number(m.id))
      .map((l) => ({
        ...l,
        attachments: attachments.filter((a) => Number(a.lesson_id) === Number(l.id)),
        progress: progressMap.get(Number(l.id)) || { is_completed: 0, progress_percent: 0 }
      }))
  }));

  const exams = db
    .prepare('SELECT * FROM lms_exams WHERE course_id = ? AND is_published = 1 ORDER BY id DESC')
    .all(courseId) as any[];
  const enrichedExams = exams.map((ex) => ({
    ...ex,
    attempts: db
      .prepare('SELECT * FROM lms_exam_attempts WHERE exam_id = ? AND trainee_id = ? ORDER BY attempt_number DESC')
      .all(ex.id, trainee.id)
  }));

  const assignments = db
    .prepare('SELECT * FROM lms_assignments WHERE course_id = ? AND is_published = 1 ORDER BY id DESC')
    .all(courseId) as any[];
  const enrichedAssignments = assignments.map((a) => ({
    ...a,
    submission: db
      .prepare('SELECT * FROM lms_assignment_submissions WHERE assignment_id = ? AND trainee_id = ? ORDER BY id DESC LIMIT 1')
      .get(a.id, trainee.id)
  }));

  const attendanceSessions = db
    .prepare(
      `SELECT s.id, s.title_ar, s.session_date, s.session_mode, s.is_open,
              (SELECT ar.status FROM lms_attendance_records ar WHERE ar.session_id = s.id AND ar.trainee_id = ? LIMIT 1) as my_status
       FROM lms_attendance_sessions s WHERE s.course_id = ? ORDER BY s.session_date DESC, s.id DESC`
    )
    .all(trainee.id, courseId);

  const announcements = db
    .prepare('SELECT * FROM lms_announcements WHERE course_id = ? ORDER BY is_pinned DESC, id DESC')
    .all(courseId);

  const evaluation = db
    .prepare('SELECT * FROM lms_course_evaluations WHERE course_id = ? AND trainee_id = ?')
    .get(courseId, trainee.id);

  res.json({
    course,
    enrollment,
    trainee,
    modules: enrichedModules,
    exams: enrichedExams,
    assignments: enrichedAssignments,
    attendanceSessions,
    announcements,
    evaluation
  });
});

lmsStudentRouter.post('/student/courses/:courseId/lessons/:lessonId/complete', requireAuth, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  const lessonId = Number(req.params.lessonId);
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const enrollment = db.prepare('SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ?').get(courseId, trainee.id) as any;
  if (!enrollment) {
    res.status(403).json({ error: 'غير مقيد بالدورة' });
    return;
  }

  db.prepare(
    `INSERT INTO lms_lesson_progress (enrollment_id, lesson_id, is_completed, progress_percent, completed_at, updated_at)
     VALUES (?, ?, 1, 100, datetime('now'), datetime('now'))
     ON CONFLICT(enrollment_id, lesson_id) DO UPDATE SET is_completed = 1, progress_percent = 100, completed_at = datetime('now'), updated_at = datetime('now')`
  ).run(enrollment.id, lessonId);

  const totalLessons = (db.prepare('SELECT COUNT(*) c FROM lms_lessons WHERE course_id = ? AND is_published = 1').get(courseId) as any).c;
  const completedLessons = (
    db.prepare('SELECT COUNT(*) c FROM lms_lesson_progress WHERE enrollment_id = ? AND is_completed = 1').get(enrollment.id) as any
  ).c;
  const pct = totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 100;

  db.prepare("UPDATE lms_enrollments SET progress_percent = ?, last_lesson_id = ?, last_accessed_at = datetime('now') WHERE id = ?").run(
    pct,
    lessonId,
    enrollment.id
  );
  res.json({ success: true, progress_percent: pct });
});

lmsStudentRouter.post('/student/exams/:examId/start', requireAuth, (req: AuthedRequest, res: Response) => {
  const examId = Number(req.params.examId);
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee) {
    res.status(403).json({ error: 'ملف المتدرب غير موجود' });
    return;
  }
  const exam = db.prepare('SELECT * FROM lms_exams WHERE id = ? AND is_published = 1').get(examId) as any;
  if (!exam) {
    res.status(404).json({ error: 'الاختبار غير متاح' });
    return;
  }
  const enrollment = db.prepare('SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ?').get(exam.course_id, trainee.id);
  if (!enrollment) {
    res.status(403).json({ error: 'غير مقيد بهذه الدورة' });
    return;
  }

  const attempts = db
    .prepare('SELECT * FROM lms_exam_attempts WHERE exam_id = ? AND trainee_id = ? ORDER BY attempt_number DESC')
    .all(examId, trainee.id) as any[];
  const inProg = attempts.find((a) => a.status === 'in_progress');
  const questions = db
    .prepare('SELECT id, question_type, question_text, options_json, points, sort_order FROM lms_exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC')
    .all(examId) as any[];

  if (inProg) {
    res.json({ attempt: inProg, exam, questions });
    return;
  }
  if (attempts.length >= Number(exam.max_attempts || 1)) {
    res.status(400).json({ error: 'لقد استنفدت عدد المحاولات المسموح بها لهذا الاختبار' });
    return;
  }

  const maxScore = questions.reduce((sum, q) => sum + Number(q.points || 1), 0);
  const info = db
    .prepare(
      `INSERT INTO lms_exam_attempts (exam_id, course_id, trainee_id, user_id, attempt_number, max_score, status)
       VALUES (?, ?, ?, ?, ?, ?, 'in_progress')`
    )
    .run(examId, exam.course_id, trainee.id, req.user!.userId, attempts.length + 1, maxScore);

  const attempt = db.prepare('SELECT * FROM lms_exam_attempts WHERE id = ?').get(info.lastInsertRowid);
  res.json({ attempt, exam, questions });
});

lmsStudentRouter.post('/student/exams/:examId/submit', requireAuth, (req: AuthedRequest, res: Response) => {
  const examId = Number(req.params.examId);
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const exam = db.prepare('SELECT * FROM lms_exams WHERE id = ?').get(examId) as any;
  const attemptId = Number(req.body?.attempt_id || 0);
  const answers = req.body?.answers || {};

  const attempt = db
    .prepare("SELECT * FROM lms_exam_attempts WHERE id = ? AND exam_id = ? AND trainee_id = ? AND status = 'in_progress'")
    .get(attemptId, examId, trainee.id) as any;
  if (!attempt) {
    res.status(400).json({ error: 'لا توجد محاولة نشطة للتسليم' });
    return;
  }

  const questions = db.prepare('SELECT * FROM lms_exam_questions WHERE exam_id = ?').all(examId) as any[];
  let autoScore = 0;
  let maxScore = 0;
  let hasManualQuestions = false;

  for (const q of questions) {
    const pts = Number(q.points || 1);
    maxScore += pts;
    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      const given = String(answers[q.id] ?? '').trim();
      if (given && given === String(q.correct_answer || '').trim()) {
        autoScore += pts;
      }
    } else {
      hasManualQuestions = true;
    }
  }

  const totalScore = autoScore;
  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;
  const passed = !hasManualQuestions && percentage >= Number(exam?.pass_score ?? 60) ? 1 : 0;
  const status = hasManualQuestions ? 'submitted' : 'graded';

  db.prepare(
    `UPDATE lms_exam_attempts
     SET answers_json = ?, auto_score = ?, total_score = ?, max_score = ?, percentage = ?, passed = ?, status = ?, submitted_at = datetime('now')
     WHERE id = ?`
  ).run(JSON.stringify(answers), autoScore, totalScore, maxScore, percentage, passed, status, attempt.id);

  res.json(db.prepare('SELECT * FROM lms_exam_attempts WHERE id = ?').get(attempt.id));
});

lmsStudentRouter.post('/student/assignments/:assignmentId/submit', requireAuth, (req: AuthedRequest, res: Response) => {
  const assignmentId = Number(req.params.assignmentId);
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const assignment = db.prepare('SELECT * FROM lms_assignments WHERE id = ?').get(assignmentId) as any;
  if (!assignment) {
    res.status(404).json({ error: 'الواجب غير موجود' });
    return;
  }
  const enrollment = db.prepare('SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ?').get(assignment.course_id, trainee.id);
  if (!enrollment) {
    res.status(403).json({ error: 'غير مقيد بهذه الدورة' });
    return;
  }

  const existing = db
    .prepare('SELECT * FROM lms_assignment_submissions WHERE assignment_id = ? AND trainee_id = ? ORDER BY id DESC LIMIT 1')
    .get(assignmentId, trainee.id) as any;
  const b = req.body || {};

  if (existing && Number(assignment.allow_resubmit) === 1) {
    db.prepare(
      `UPDATE lms_assignment_submissions SET answer_text = ?, file_url = ?, file_name = ?, status = 'submitted', submitted_at = datetime('now') WHERE id = ?`
    ).run(String(b.answer_text || ''), String(b.file_url || ''), String(b.file_name || ''), existing.id);
    res.json(db.prepare('SELECT * FROM lms_assignment_submissions WHERE id = ?').get(existing.id));
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO lms_assignment_submissions (assignment_id, course_id, trainee_id, user_id, answer_text, file_url, file_name, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted')`
    )
    .run(assignmentId, assignment.course_id, trainee.id, req.user!.userId, String(b.answer_text || ''), String(b.file_url || ''), String(b.file_name || ''));
  res.status(201).json(db.prepare('SELECT * FROM lms_assignment_submissions WHERE id = ?').get(info.lastInsertRowid));
});

lmsStudentRouter.post('/student/attendance/checkin', requireAuth, (req: AuthedRequest, res: Response) => {
  const token = String(req.body?.qr_token || '').trim();
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee || !token) {
    res.status(400).json({ error: 'رمز الحضور مطلوب' });
    return;
  }
  const sess = db.prepare('SELECT * FROM lms_attendance_sessions WHERE qr_token = ?').get(token) as any;
  if (!sess) {
    res.status(404).json({ error: 'كود جلسة الحضور غير صحيح' });
    return;
  }
  if (Number(sess.is_open) !== 1) {
    res.status(400).json({ error: 'تم إغلاق تسجيل الحضور لهذه الجلسة' });
    return;
  }
  const enrollment = db.prepare('SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ?').get(sess.course_id, trainee.id);
  if (!enrollment) {
    res.status(403).json({ error: 'لست مقيدًا في الدورة الخاصة بهذه الجلسة' });
    return;
  }

  db.prepare(
    `INSERT INTO lms_attendance_records (session_id, course_id, trainee_id, status, recorded_by)
     VALUES (?, ?, ?, 'present', 'qr_self_checkin')
     ON CONFLICT(session_id, trainee_id) DO UPDATE SET status = 'present', checked_in_at = datetime('now')`
  ).run(sess.id, sess.course_id, trainee.id);

  const totalSessions = (db.prepare('SELECT COUNT(*) c FROM lms_attendance_sessions WHERE course_id = ?').get(sess.course_id) as any).c;
  const presentCount = (
    db
      .prepare("SELECT COUNT(*) c FROM lms_attendance_records WHERE course_id = ? AND trainee_id = ? AND status IN ('present', 'excused')")
      .get(sess.course_id, trainee.id) as any
  ).c;
  const pct = totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 100;
  db.prepare('UPDATE lms_enrollments SET attendance_percent = ? WHERE course_id = ? AND trainee_id = ?').run(pct, sess.course_id, trainee.id);

  res.json({ success: true, attendance_percent: pct, session_title: sess.title_ar, message: 'تم تسجيل حضورك بنجاح ✓' });
});

lmsStudentRouter.post('/student/courses/:courseId/evaluate', requireAuth, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.courseId);
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `INSERT INTO lms_course_evaluations (course_id, trainee_id, user_id, rating, instructor_rating, content_rating, feedback_ar)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(course_id, trainee_id) DO UPDATE SET rating = excluded.rating, instructor_rating = excluded.instructor_rating, content_rating = excluded.content_rating, feedback_ar = excluded.feedback_ar`
  ).run(
    courseId,
    trainee.id,
    req.user!.userId,
    Number(b.rating ?? 5),
    Number(b.instructor_rating ?? 5),
    Number(b.content_rating ?? 5),
    String(b.feedback_ar || '')
  );
  res.json({ success: true });
});

lmsStudentRouter.get('/student/exams', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee) {
    res.json([]);
    return;
  }
  const rows = db
    .prepare(
      `SELECT ex.*, t.title_ar as course_title,
              (SELECT a.percentage FROM lms_exam_attempts a WHERE a.exam_id = ex.id AND a.trainee_id = ? ORDER BY a.id DESC LIMIT 1) as last_percentage,
              (SELECT a.status FROM lms_exam_attempts a WHERE a.exam_id = ex.id AND a.trainee_id = ? ORDER BY a.id DESC LIMIT 1) as last_status
       FROM lms_exams ex
       JOIN lms_enrollments e ON e.course_id = ex.course_id AND e.trainee_id = ?
       JOIN trainings t ON t.id = ex.course_id
       WHERE ex.is_published = 1
       ORDER BY ex.id DESC`
    )
    .all(trainee.id, trainee.id, trainee.id);
  res.json(rows);
});

lmsStudentRouter.get('/student/assignments', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = getOrLinkTrainee(req.user!);
  if (!trainee) {
    res.json([]);
    return;
  }
  const rows = db
    .prepare(
      `SELECT a.*, t.title_ar as course_title,
              (SELECT s.status FROM lms_assignment_submissions s WHERE s.assignment_id = a.id AND s.trainee_id = ? ORDER BY s.id DESC LIMIT 1) as submission_status,
              (SELECT s.score FROM lms_assignment_submissions s WHERE s.assignment_id = a.id AND s.trainee_id = ? ORDER BY s.id DESC LIMIT 1) as submission_score
       FROM lms_assignments a
       JOIN lms_enrollments e ON e.course_id = a.course_id AND e.trainee_id = ?
       JOIN trainings t ON t.id = a.course_id
       WHERE a.is_published = 1
       ORDER BY a.id DESC`
    )
    .all(trainee.id, trainee.id, trainee.id);
  res.json(rows);
});

lmsStudentRouter.get('/student/certificates', requireAuth, async (req: AuthedRequest, res: Response) => {
  const trainee = getOrLinkTrainee(req.user!);
  const rows = db
    .prepare(
      `SELECT * FROM certificates
       WHERE trainee_id = ? OR user_id = ? OR lower(recipient_email) = lower(?)
       ORDER BY issue_date DESC, id DESC`
    )
    .all(trainee?.id || -1, req.user!.userId, req.user!.email) as any[];

  const baseUrl = resolveBaseUrl(req);
  const enriched = await Promise.all(
    rows.map(async (c) => {
      const verifyUrl = `${baseUrl}/verify-certificate?code=${encodeURIComponent(c.certificate_number)}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 180, margin: 1 });
      return { ...c, verifyUrl, qrDataUrl };
    })
  );
  res.json(enriched);
});

lmsStudentRouter.get('/student/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
  const list = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? OR lower(target_email) = lower(?) ORDER BY id DESC LIMIT 50')
    .all(req.user!.userId, req.user!.email);
  res.json(list);
});

lmsStudentRouter.patch('/student/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND (user_id = ? OR lower(target_email) = lower(?))').run(
    Number(req.params.id),
    req.user!.userId,
    req.user!.email
  );
  res.json({ success: true });
});

lmsStudentRouter.get('/student/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = getOrLinkTrainee(req.user!);
  const user = db.prepare('SELECT id, name, email, role, avatar_url, created_at FROM users WHERE id = ?').get(req.user!.userId);
  res.json({ user, trainee });
});

lmsStudentRouter.patch('/student/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = getOrLinkTrainee(req.user!);
  const b = req.body || {};
  if (b.full_name) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(b.full_name).trim(), req.user!.userId);
  }
  if (trainee) {
    db.prepare(
      `UPDATE lms_trainees
       SET full_name = ?, phone = ?, whatsapp = ?, governorate = ?, qualification = ?, job_title = ?, organization = ?, specialization = ?, bio = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      b.full_name ?? trainee.full_name,
      b.phone ?? trainee.phone,
      b.whatsapp ?? trainee.whatsapp,
      b.governorate ?? trainee.governorate,
      b.qualification ?? trainee.qualification,
      b.job_title ?? trainee.job_title,
      b.organization ?? trainee.organization,
      b.specialization ?? trainee.specialization,
      b.bio ?? trainee.bio,
      trainee.id
    );
  }
  res.json({ success: true, trainee: getOrLinkTrainee(req.user!) });
});

lmsStudentRouter.post('/student/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const { current_password, new_password } = req.body || {};
  if (!new_password || String(new_password).length < 8) {
    res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' });
    return;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as any;
  if (!user || !bcrypt.compareSync(String(current_password || ''), user.password_hash)) {
    res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(new_password), 12), req.user!.userId);
  res.json({ success: true, message: 'تم تحديث كلمة المرور بنجاح ✓' });
});

export default lmsStudentRouter;
