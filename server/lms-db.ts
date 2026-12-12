import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, UPLOADS_DIR } from './db.ts';

export const LMS_UPLOADS_BASE = path.resolve(UPLOADS_DIR, 'lms');

const LMS_UPLOAD_SUBDIRS = ['covers', 'avatars', 'docs', 'videos', 'applications', 'assignments'];

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
  }
}

export function generateLmsCode(prefix: string): string {
  const year = new Date().getFullYear();
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${token}`;
}

export function generateNextTraineeNumber(): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare(`SELECT COUNT(*) as c FROM lms_trainees`)
    .get() as { c: number };
  let seq = Number(row?.c || 0) + 1;
  while (seq < 999999) {
    const candidate = `ST-${year}-${String(seq).padStart(5, '0')}`;
    const exists = db.prepare(`SELECT 1 FROM lms_trainees WHERE trainee_number = ?`).get(candidate);
    if (!exists) return candidate;
    seq++;
  }
  return generateLmsCode('ST');
}

export function generateNextCertificateNumber(): string {
  const year = new Date().getFullYear();
  const row = db.prepare(`SELECT COUNT(*) as c FROM certificates`).get() as { c: number };
  let seq = Number(row?.c || 0) + 1;
  while (seq < 999999) {
    const candidate = `SDG-CERT-${year}-${String(seq).padStart(5, '0')}`;
    const exists = db.prepare(`SELECT 1 FROM certificates WHERE upper(certificate_number) = upper(?)`).get(candidate);
    if (!exists) return candidate;
    seq++;
  }
  return generateLmsCode('SDG-CERT');
}

/**
 * Idempotent, additive-only SQLite migration for the Safe Digital Generation
 * Trainee Portal & LMS. Never drops, truncates, or modifies existing data.
 */
export function initLmsDatabase(): void {
  for (const sub of LMS_UPLOAD_SUBDIRS) {
    fs.mkdirSync(path.join(LMS_UPLOADS_BASE, sub), { recursive: true });
  }

  // 1. Safe additive column extensions on existing tables
  ensureColumn('trainings', 'slug', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'summary_ar', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'summary_en', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'objectives_ar', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'objectives_en', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'syllabus_ar', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'target_audience_ar', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'prerequisites_ar', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'qualifications_ar', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'required_docs_ar', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'pass_requirements_ar', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'organizer_ar', "TEXT DEFAULT 'مبادرة جيل رقمي آمن'");
  ensureColumn('trainings', 'level', "TEXT DEFAULT 'beginner'");
  ensureColumn('trainings', 'duration_text', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'sessions_count', 'INTEGER DEFAULT 0');
  ensureColumn('trainings', 'end_date', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'registration_deadline', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'meeting_url', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'is_published', 'INTEGER DEFAULT 1');
  ensureColumn('trainings', 'is_archived', 'INTEGER DEFAULT 0');
  ensureColumn('trainings', 'allow_public_registration', 'INTEGER DEFAULT 1');
  ensureColumn('trainings', 'min_attendance_percent', 'INTEGER DEFAULT 75');
  ensureColumn('trainings', 'pass_score_percent', 'INTEGER DEFAULT 60');
  ensureColumn('trainings', 'instructor_id', 'INTEGER');
  ensureColumn('trainings', 'updated_at', "TEXT DEFAULT ''");

  ensureColumn('training_registrations', 'application_number', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'user_id', 'INTEGER');
  ensureColumn('training_registrations', 'trainee_id', 'INTEGER');
  ensureColumn('training_registrations', 'national_id', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'gender', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'birth_date', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'age', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'whatsapp', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'qualification', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'job_title', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'organization', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'specialization', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'experiences', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'motivation', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'custom_answers_json', "TEXT DEFAULT '{}'");
  ensureColumn('training_registrations', 'attachments_json', "TEXT DEFAULT '[]'");
  ensureColumn('training_registrations', 'agreed_terms', 'INTEGER DEFAULT 0');
  ensureColumn('training_registrations', 'rejection_reason', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'admin_notes', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'reviewed_by', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'reviewed_at', "TEXT DEFAULT ''");
  ensureColumn('training_registrations', 'updated_at', "TEXT DEFAULT ''");

  ensureColumn('certificates', 'trainee_id', 'INTEGER');
  ensureColumn('certificates', 'user_id', 'INTEGER');
  ensureColumn('certificates', 'revoked_at', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'revoked_by', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'revocation_reason', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'verified_count', 'INTEGER DEFAULT 0');

  ensureColumn('notifications', 'user_id', 'INTEGER');
  ensureColumn('notifications', 'course_id', 'INTEGER');
  ensureColumn('notifications', 'action_url', "TEXT DEFAULT ''");
  ensureColumn('notifications', 'category', "TEXT DEFAULT 'general'");

  // 2. Normalized LMS tables (CREATE TABLE IF NOT EXISTS)
  db.exec(`
    CREATE TABLE IF NOT EXISTS lms_trainees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE,
      member_id INTEGER,
      trainee_number TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT DEFAULT '',
      whatsapp TEXT DEFAULT '',
      governorate TEXT DEFAULT '',
      gender TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
      qualification TEXT DEFAULT '',
      job_title TEXT DEFAULT '',
      organization TEXT DEFAULT '',
      specialization TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS lms_instructors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT DEFAULT '',
      title_ar TEXT DEFAULT 'مدرب معتمد',
      specialization TEXT DEFAULT '',
      qualifications TEXT DEFAULT '',
      experience_summary TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      can_manage_content INTEGER DEFAULT 1,
      can_manage_exams INTEGER DEFAULT 1,
      can_grade INTEGER DEFAULT 1,
      can_manage_attendance INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS lms_course_instructors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      instructor_id INTEGER NOT NULL,
      role TEXT DEFAULT 'lead',
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(course_id, instructor_id),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE,
      FOREIGN KEY (instructor_id) REFERENCES lms_instructors(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_course_form_fields (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      field_key TEXT NOT NULL,
      label_ar TEXT NOT NULL,
      label_en TEXT DEFAULT '',
      field_type TEXT DEFAULT 'text',
      placeholder_ar TEXT DEFAULT '',
      options_json TEXT DEFAULT '[]',
      is_required INTEGER DEFAULT 0,
      max_file_mb INTEGER DEFAULT 5,
      sort_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_application_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL,
      old_status TEXT DEFAULT '',
      new_status TEXT NOT NULL,
      note TEXT DEFAULT '',
      actor_email TEXT DEFAULT 'system',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (registration_id) REFERENCES training_registrations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      trainee_id INTEGER NOT NULL,
      user_id INTEGER,
      registration_id INTEGER,
      status TEXT DEFAULT 'active',
      progress_percent REAL DEFAULT 0,
      last_lesson_id INTEGER,
      last_accessed_at TEXT DEFAULT '',
      completed_at TEXT DEFAULT '',
      final_score REAL,
      attendance_percent REAL DEFAULT 0,
      enrolled_at TEXT DEFAULT (datetime('now')),
      UNIQUE(course_id, trainee_id),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES lms_trainees(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_modules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      description_ar TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      is_published INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      module_id INTEGER NOT NULL,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      lesson_type TEXT DEFAULT 'video',
      summary_ar TEXT DEFAULT '',
      content_ar TEXT DEFAULT '',
      video_url TEXT DEFAULT '',
      meeting_url TEXT DEFAULT '',
      scheduled_at TEXT DEFAULT '',
      duration_minutes INTEGER DEFAULT 0,
      is_free_preview INTEGER DEFAULT 0,
      is_published INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE,
      FOREIGN KEY (module_id) REFERENCES lms_modules(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_lesson_attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lesson_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      title_ar TEXT NOT NULL,
      file_url TEXT NOT NULL,
      file_name TEXT DEFAULT '',
      file_type TEXT DEFAULT '',
      file_size INTEGER DEFAULT 0,
      allow_download INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (lesson_id) REFERENCES lms_lessons(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_lesson_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL,
      lesson_id INTEGER NOT NULL,
      user_id INTEGER,
      is_completed INTEGER DEFAULT 0,
      watched_seconds INTEGER DEFAULT 0,
      last_position_seconds INTEGER DEFAULT 0,
      completed_at TEXT DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(enrollment_id, lesson_id),
      FOREIGN KEY (enrollment_id) REFERENCES lms_enrollments(id) ON DELETE CASCADE,
      FOREIGN KEY (lesson_id) REFERENCES lms_lessons(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_attendance_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      lesson_id INTEGER,
      title_ar TEXT NOT NULL,
      session_date TEXT NOT NULL,
      session_mode TEXT DEFAULT 'online',
      qr_token TEXT UNIQUE NOT NULL,
      is_open INTEGER DEFAULT 1,
      created_by TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      trainee_id INTEGER NOT NULL,
      status TEXT DEFAULT 'present',
      checked_in_at TEXT DEFAULT (datetime('now')),
      note TEXT DEFAULT '',
      recorded_by TEXT DEFAULT '',
      UNIQUE(session_id, trainee_id),
      FOREIGN KEY (session_id) REFERENCES lms_attendance_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES lms_trainees(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title_ar TEXT NOT NULL,
      description_ar TEXT DEFAULT '',
      exam_type TEXT DEFAULT 'quiz',
      scheduled_at TEXT DEFAULT '',
      due_at TEXT DEFAULT '',
      duration_minutes INTEGER DEFAULT 30,
      pass_score REAL DEFAULT 60,
      max_attempts INTEGER DEFAULT 1,
      shuffle_questions INTEGER DEFAULT 0,
      show_results_immediately INTEGER DEFAULT 1,
      is_published INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      question_type TEXT DEFAULT 'mcq',
      question_text TEXT NOT NULL,
      options_json TEXT DEFAULT '[]',
      correct_answer TEXT DEFAULT '',
      points REAL DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      FOREIGN KEY (exam_id) REFERENCES lms_exams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_exam_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      trainee_id INTEGER NOT NULL,
      user_id INTEGER,
      attempt_number INTEGER DEFAULT 1,
      answers_json TEXT DEFAULT '{}',
      manual_scores_json TEXT DEFAULT '{}',
      question_order_json TEXT DEFAULT '[]',
      auto_score REAL DEFAULT 0,
      manual_score REAL DEFAULT 0,
      total_score REAL DEFAULT 0,
      max_score REAL DEFAULT 0,
      percentage REAL DEFAULT 0,
      passed INTEGER DEFAULT 0,
      status TEXT DEFAULT 'in_progress',
      started_at TEXT DEFAULT (datetime('now')),
      submitted_at TEXT DEFAULT '',
      graded_by TEXT DEFAULT '',
      graded_at TEXT DEFAULT '',
      FOREIGN KEY (exam_id) REFERENCES lms_exams(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES lms_trainees(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      module_id INTEGER,
      title_ar TEXT NOT NULL,
      description_ar TEXT DEFAULT '',
      instructions_ar TEXT DEFAULT '',
      attachment_url TEXT DEFAULT '',
      attachment_name TEXT DEFAULT '',
      due_at TEXT DEFAULT '',
      max_score REAL DEFAULT 100,
      allow_resubmit INTEGER DEFAULT 1,
      is_published INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_assignment_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      trainee_id INTEGER NOT NULL,
      user_id INTEGER,
      answer_text TEXT DEFAULT '',
      file_url TEXT DEFAULT '',
      file_name TEXT DEFAULT '',
      status TEXT DEFAULT 'submitted',
      score REAL,
      feedback_ar TEXT DEFAULT '',
      submitted_at TEXT DEFAULT (datetime('now')),
      graded_by TEXT DEFAULT '',
      graded_at TEXT DEFAULT '',
      FOREIGN KEY (assignment_id) REFERENCES lms_assignments(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES lms_trainees(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER,
      title_ar TEXT NOT NULL,
      body_ar TEXT NOT NULL,
      priority TEXT DEFAULT 'normal',
      event_type TEXT DEFAULT 'announcement',
      author_name TEXT DEFAULT 'إدارة التدريب',
      author_user_id INTEGER,
      is_pinned INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT DEFAULT '',
      requested_ip TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS lms_course_evaluations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      trainee_id INTEGER NOT NULL,
      user_id INTEGER,
      rating INTEGER NOT NULL DEFAULT 5,
      instructor_rating INTEGER NOT NULL DEFAULT 5,
      content_rating INTEGER NOT NULL DEFAULT 5,
      feedback_ar TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(course_id, trainee_id),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES lms_trainees(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_lms_enrollments_user ON lms_enrollments(user_id);
    CREATE INDEX IF NOT EXISTS idx_lms_enrollments_course ON lms_enrollments(course_id);
    CREATE INDEX IF NOT EXISTS idx_lms_lessons_course ON lms_lessons(course_id, module_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_lms_progress_enroll ON lms_lesson_progress(enrollment_id);
    CREATE INDEX IF NOT EXISTS idx_lms_attempts_exam ON lms_exam_attempts(exam_id, trainee_id);
    CREATE INDEX IF NOT EXISTS idx_lms_submissions_assign ON lms_assignment_submissions(assignment_id, trainee_id);
    CREATE INDEX IF NOT EXISTS idx_lms_reg_course ON training_registrations(training_id, status);
    CREATE INDEX IF NOT EXISTS idx_lms_notif_user ON notifications(user_id, is_read);
  `);
}

export function recalculateEnrollmentProgress(enrollmentId: number): {
  progressPercent: number;
  completedLessons: number;
  totalLessons: number;
} {
  const enrollment = db
    .prepare(`SELECT id, course_id, trainee_id, status FROM lms_enrollments WHERE id = ?`)
    .get(enrollmentId) as { id: number; course_id: number; trainee_id: number; status: string } | undefined;
  if (!enrollment) return { progressPercent: 0, completedLessons: 0, totalLessons: 0 };

  const totalRow = db
    .prepare(`SELECT COUNT(*) as c FROM lms_lessons WHERE course_id = ? AND is_published = 1`)
    .get(enrollment.course_id) as { c: number };
  const doneRow = db
    .prepare(
      `SELECT COUNT(*) as c
       FROM lms_lesson_progress lp
       JOIN lms_lessons l ON l.id = lp.lesson_id
       WHERE lp.enrollment_id = ? AND lp.is_completed = 1 AND l.is_published = 1`
    )
    .get(enrollmentId) as { c: number };

  const totalLessons = Number(totalRow?.c || 0);
  const completedLessons = Number(doneRow?.c || 0);
  const progressPercent = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  const isComplete = totalLessons > 0 && completedLessons >= totalLessons;
  const nextStatus = isComplete
    ? 'completed'
    : enrollment.status === 'completed'
      ? 'active'
      : enrollment.status;

  db.prepare(
    `UPDATE lms_enrollments
     SET progress_percent = ?,
         status = ?,
         completed_at = CASE WHEN ? = 1 AND (completed_at IS NULL OR completed_at = '') THEN datetime('now') ELSE completed_at END,
         last_accessed_at = datetime('now')
     WHERE id = ?`
  ).run(progressPercent, nextStatus, isComplete ? 1 : 0, enrollmentId);

  return { progressPercent, completedLessons, totalLessons };
}

export function recalculateAttendancePercent(courseId: number, traineeId: number): number {
  const totalSessions = Number(
    (db.prepare(`SELECT COUNT(*) as c FROM lms_attendance_sessions WHERE course_id = ?`).get(courseId) as { c: number })?.c || 0
  );
  if (totalSessions === 0) return 0;
  const attended = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM lms_attendance_records
           WHERE course_id = ? AND trainee_id = ? AND status IN ('present', 'late', 'excused')`
        )
        .get(courseId, traineeId) as { c: number }
    )?.c || 0
  );
  const pct = Math.round((attended / totalSessions) * 100);
  db.prepare(`UPDATE lms_enrollments SET attendance_percent = ? WHERE course_id = ? AND trainee_id = ?`).run(
    pct,
    courseId,
    traineeId
  );
  return pct;
}

export function ensureTraineeForUser(userId: number): any {
  const existing = db.prepare(`SELECT * FROM lms_trainees WHERE user_id = ?`).get(userId) as any;
  if (existing) return existing;

  const user = db
    .prepare(`SELECT id, name, email, avatar_url FROM users WHERE id = ?`)
    .get(userId) as { id: number; name: string; email: string; avatar_url?: string } | undefined;
  if (!user) return null;

  // Match an existing trainee record created upon application acceptance (by email)
  const byEmail = db
    .prepare(`SELECT * FROM lms_trainees WHERE lower(email) = lower(?) AND user_id IS NULL LIMIT 1`)
    .get(user.email) as any;
  if (byEmail) {
    db.prepare(`UPDATE lms_trainees SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(userId, byEmail.id);
    db.prepare(`UPDATE lms_enrollments SET user_id = ? WHERE trainee_id = ? AND user_id IS NULL`).run(userId, byEmail.id);
    db.prepare(`UPDATE training_registrations SET user_id = ? WHERE trainee_id = ? AND user_id IS NULL`).run(userId, byEmail.id);
    return db.prepare(`SELECT * FROM lms_trainees WHERE id = ?`).get(byEmail.id);
  }

  // Safely check if an active initiative member matches user_id or email (no duplicate membership created)
  const member = db
    .prepare(
      `SELECT id, full_name, phone, whatsapp, governorate, qualification, major, avatar_url
       FROM members
       WHERE user_id = ? OR (email != '' AND lower(email) = lower(?))
       LIMIT 1`
    )
    .get(userId, user.email) as any;

  const traineeNumber = generateNextTraineeNumber();
  const info = db
    .prepare(
      `INSERT INTO lms_trainees (user_id, member_id, trainee_number, full_name, email, phone, whatsapp, governorate, qualification, specialization, avatar_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      user.id,
      member?.id || null,
      traineeNumber,
      member?.full_name || user.name || user.email,
      user.email,
      member?.phone || '',
      member?.whatsapp || '',
      member?.governorate || '',
      member?.qualification || '',
      member?.major || '',
      member?.avatar_url || user.avatar_url || ''
    );
  const newId = Number(info.lastInsertRowid);
  if (member?.id) {
    db.prepare(`UPDATE members SET user_id = ? WHERE id = ? AND user_id IS NULL`).run(user.id, member.id);
  }
  return db.prepare(`SELECT * FROM lms_trainees WHERE id = ?`).get(newId);
}

export function pushLmsNotification(params: {
  userId?: number | null;
  targetEmail?: string;
  targetRole?: string;
  courseId?: number | null;
  titleAr: string;
  messageAr: string;
  category?: string;
  actionUrl?: string;
  refType?: string;
  refId?: string | number;
}): void {
  try {
    db.prepare(
      `INSERT INTO notifications (user_id, target_email, target_role, course_id, title_ar, message_ar, ref_type, ref_id, category, action_url, is_read)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    ).run(
      params.userId ?? null,
      params.targetEmail || '',
      params.targetRole || '',
      params.courseId ?? null,
      params.titleAr,
      params.messageAr,
      params.refType || 'lms',
      params.refId !== undefined ? String(params.refId) : '',
      params.category || 'general',
      params.actionUrl || ''
    );
  } catch (err) {
    console.error('[lms-notify] error:', err);
  }
}
