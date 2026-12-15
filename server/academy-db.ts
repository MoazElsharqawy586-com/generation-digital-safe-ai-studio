import crypto from 'crypto';
import { createVerifiedBackupSnapshot, db } from './db.ts';
import type { SessionPayload } from './auth.ts';

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
  }
}

export function generateRoomCode(): string {
  return `SDG-ROOM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function formatCairoDateTimeParts(d = new Date()): { date: string; time: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const hour = get('hour') === '24' ? '00' : get('hour');
    return {
      date: `${get('year')}-${get('month')}-${get('day')}`,
      time: `${hour}:${get('minute')}:${get('second')}`
    };
  } catch {
    const iso = d.toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 19) };
  }
}

export function initAcademyLiveDatabase(): void {
  try {
    const backupDone = db
      .prepare("SELECT value FROM settings WHERE key = 'backup_pre_academy_live_v1_2026_12_13'")
      .get();
    if (!backupDone) {
      const snap = createVerifiedBackupSnapshot('pre_academy_live_v1');
      if (snap.integrityOk) {
        db.prepare(
          "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('backup_pre_academy_live_v1_2026_12_13', ?, datetime('now'))"
        ).run(snap.filename);
      }
    }
  } catch (err) {
    console.warn('Pre-academy backup warning:', err);
  }

  // Safe additive permission columns on existing instructors table
  ensureColumn('lms_instructors', 'can_host_live', 'INTEGER DEFAULT 1');
  ensureColumn('lms_instructors', 'can_allow_screenshare', 'INTEGER DEFAULT 1');

  // Safe additive Academy V2 columns on existing trainings table
  ensureColumn('trainings', 'program_type', "TEXT DEFAULT 'course'");
  ensureColumn('trainings', 'days_count', 'INTEGER DEFAULT 1');
  ensureColumn('trainings', 'program_status', "TEXT DEFAULT 'upcoming'");
  ensureColumn('trainings', 'members_only', 'INTEGER DEFAULT 1');
  ensureColumn('trainings', 'certificate_template_url', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'official_signer_name', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'official_signer_title', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'signature_url', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'stamp_url', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'auto_issue_certificate', 'INTEGER DEFAULT 0');

  // Safe additive columns on training_registrations
  ensureColumn('training_registrations', 'member_id', 'INTEGER');
  ensureColumn('training_registrations', 'program_type_snapshot', "TEXT DEFAULT ''");

  // Safe additive columns on certificates
  ensureColumn('certificates', 'days_count', 'INTEGER DEFAULT 0');
  ensureColumn('certificates', 'start_date', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'end_date', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'program_type', "TEXT DEFAULT 'course'");
  ensureColumn('certificates', 'official_signer_name', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'official_signer_title', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'signature_url', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'stamp_url', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'attendance_percent_snapshot', 'REAL DEFAULT 0');

  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_program_days (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      day_number INTEGER NOT NULL DEFAULT 1,
      day_date TEXT DEFAULT '',
      title_ar TEXT NOT NULL,
      description_ar TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS academy_lectures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      instructor_id INTEGER,
      created_by_user_id INTEGER,
      room_code TEXT UNIQUE NOT NULL,
      title_ar TEXT NOT NULL,
      description_ar TEXT DEFAULT '',
      scheduled_start TEXT DEFAULT '',
      scheduled_end TEXT DEFAULT '',
      duration_minutes INTEGER DEFAULT 60,
      status TEXT DEFAULT 'scheduled',
      started_at TEXT DEFAULT '',
      ended_at TEXT DEFAULT '',
      started_by_user_id INTEGER,
      ended_by_user_id INTEGER,
      allow_trainee_mic INTEGER DEFAULT 1,
      allow_trainee_camera INTEGER DEFAULT 1,
      allow_trainee_screenshare INTEGER DEFAULT 0,
      allow_chat INTEGER DEFAULT 1,
      allow_qa INTEGER DEFAULT 1,
      meeting_provider TEXT DEFAULT 'webrtc_native',
      external_meeting_url TEXT DEFAULT '',
      recording_url TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE,
      FOREIGN KEY (instructor_id) REFERENCES lms_instructors(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS academy_attendance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lecture_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      trainee_id INTEGER,
      participant_name TEXT NOT NULL,
      participant_identifier TEXT DEFAULT '',
      participant_role TEXT DEFAULT 'trainee',
      joined_at TEXT DEFAULT (datetime('now')),
      last_seen_at TEXT DEFAULT (datetime('now')),
      left_at TEXT DEFAULT '',
      duration_seconds INTEGER DEFAULT 0,
      attendance_status TEXT DEFAULT 'present',
      verified_identity INTEGER DEFAULT 1,
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (lecture_id) REFERENCES academy_lectures(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainee_id) REFERENCES lms_trainees(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS academy_lecture_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lecture_id INTEGER NOT NULL,
      user_id INTEGER,
      sender_name TEXT NOT NULL,
      sender_role TEXT DEFAULT 'trainee',
      sender_avatar TEXT DEFAULT '',
      message_type TEXT DEFAULT 'chat',
      body TEXT NOT NULL,
      is_answered INTEGER DEFAULT 0,
      answer_text TEXT DEFAULT '',
      answered_by TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (lecture_id) REFERENCES academy_lectures(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS academy_lecture_materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lecture_id INTEGER,
      course_id INTEGER NOT NULL,
      title_ar TEXT NOT NULL,
      description_ar TEXT DEFAULT '',
      file_url TEXT NOT NULL,
      file_name TEXT DEFAULT '',
      file_type TEXT DEFAULT '',
      file_size INTEGER DEFAULT 0,
      uploaded_by TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (lecture_id) REFERENCES academy_lectures(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS academy_lecture_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lecture_id INTEGER NOT NULL,
      message_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      sender_name TEXT NOT NULL,
      participant_identifier TEXT DEFAULT '',
      sender_role TEXT DEFAULT 'trainee',
      sender_avatar TEXT DEFAULT '',
      body TEXT NOT NULL,
      is_correct INTEGER DEFAULT 0,
      is_featured INTEGER DEFAULT 0,
      host_reply TEXT DEFAULT '',
      host_reply_by TEXT DEFAULT '',
      host_reply_at TEXT DEFAULT '',
      is_deleted INTEGER DEFAULT 0,
      sent_date TEXT DEFAULT '',
      sent_time TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (lecture_id) REFERENCES academy_lectures(id) ON DELETE CASCADE,
      FOREIGN KEY (message_id) REFERENCES academy_lecture_messages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS academy_room_kicks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lecture_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      kicked_by TEXT DEFAULT '',
      reason TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(lecture_id, user_id),
      FOREIGN KEY (lecture_id) REFERENCES academy_lectures(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_academy_days_course ON academy_program_days(course_id, day_number);
    CREATE INDEX IF NOT EXISTS idx_academy_lectures_course ON academy_lectures(course_id, status);
    CREATE INDEX IF NOT EXISTS idx_academy_lectures_sched ON academy_lectures(scheduled_start);
    CREATE INDEX IF NOT EXISTS idx_academy_att_lecture ON academy_attendance_logs(lecture_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_academy_att_course ON academy_attendance_logs(course_id, trainee_id);
    CREATE INDEX IF NOT EXISTS idx_academy_msg_lecture ON academy_lecture_messages(lecture_id, id);
    CREATE INDEX IF NOT EXISTS idx_academy_ans_msg ON academy_lecture_answers(lecture_id, message_id, id);
    CREATE INDEX IF NOT EXISTS idx_academy_mat_course ON academy_lecture_materials(course_id, lecture_id);
  `);

  // Safe additive columns on academy_lectures
  ensureColumn('academy_lectures', 'day_number', 'INTEGER DEFAULT 1');
  ensureColumn('academy_lectures', 'day_id', 'INTEGER');
  ensureColumn('academy_lectures', 'trainer_user_id', 'INTEGER');
  ensureColumn('academy_lectures', 'allow_all_members', 'INTEGER DEFAULT 0');

  // Safe additive archiving & Q&A columns on academy_lecture_messages
  ensureColumn('academy_lecture_messages', 'course_id', 'INTEGER');
  ensureColumn('academy_lecture_messages', 'participant_identifier', "TEXT DEFAULT ''");
  ensureColumn('academy_lecture_messages', 'sent_date', "TEXT DEFAULT ''");
  ensureColumn('academy_lecture_messages', 'sent_time', "TEXT DEFAULT ''");
  ensureColumn('academy_lecture_messages', 'status', "TEXT DEFAULT 'published'");
  ensureColumn('academy_lecture_messages', 'answered_at', "TEXT DEFAULT ''");
  ensureColumn('academy_lecture_messages', 'is_deleted', 'INTEGER DEFAULT 0');
  ensureColumn('academy_lecture_messages', 'deleted_by', "TEXT DEFAULT ''");
  ensureColumn('academy_lecture_messages', 'deleted_at', "TEXT DEFAULT ''");
  ensureColumn('academy_lecture_messages', 'is_host_prompt', 'INTEGER DEFAULT 0');
  ensureColumn('academy_lecture_messages', 'discussion_open', 'INTEGER DEFAULT 0');
  ensureColumn('academy_lecture_messages', 'is_pinned', 'INTEGER DEFAULT 0');

  // Non-destructive backfill for existing messages
  try {
    db.exec(`
      UPDATE academy_lecture_messages
      SET course_id = (SELECT course_id FROM academy_lectures WHERE academy_lectures.id = academy_lecture_messages.lecture_id)
      WHERE course_id IS NULL;

      UPDATE academy_lecture_messages
      SET sent_date = substr(created_at, 1, 10),
          sent_time = COALESCE(NULLIF(substr(created_at, 12, 8), ''), '00:00:00')
      WHERE (sent_date IS NULL OR sent_date = '') AND created_at != '';

      UPDATE academy_lecture_messages
      SET status = CASE WHEN is_deleted = 1 THEN 'deleted' WHEN is_answered = 1 THEN 'answered' ELSE 'published' END
      WHERE status IS NULL OR status = '';
    `);
  } catch (err) {
    console.warn('Message backfill warning:', err);
  }
}

export function getLectureMessagesWithAnswers(lectureId: number): any[] {
  const messages = db
    .prepare(
      'SELECT * FROM academy_lecture_messages WHERE lecture_id = ? AND COALESCE(is_deleted, 0) = 0 ORDER BY id ASC LIMIT 400'
    )
    .all(lectureId) as any[];

  const answers = db
    .prepare(
      'SELECT * FROM academy_lecture_answers WHERE lecture_id = ? AND COALESCE(is_deleted, 0) = 0 ORDER BY id ASC LIMIT 1200'
    )
    .all(lectureId) as any[];

  const byMsg = new Map<number, any[]>();
  for (const a of answers) {
    const mid = Number(a.message_id);
    if (!byMsg.has(mid)) byMsg.set(mid, []);
    byMsg.get(mid)!.push(a);
  }

  return messages.map((m) => ({
    ...m,
    answers: byMsg.get(Number(m.id)) || []
  }));
}

export function hasAcademyAdminPerm(user?: SessionPayload | null): boolean {
  if (!user || !user.adminRole) return false;
  if (user.adminRole === 'super_admin' || user.permissions?.includes('*')) return true;
  return user.permissions?.includes('lms') || user.permissions?.includes('trainings');
}

export function getInstructorRecordByUserId(userId: number): any {
  return db.prepare('SELECT * FROM lms_instructors WHERE user_id = ? AND is_active = 1').get(userId) as any;
}

export function isInstructorAssignedToCourse(instructorId: number, courseId: number): boolean {
  const row = db
    .prepare(
      `SELECT 1 FROM lms_course_instructors WHERE course_id = ? AND instructor_id = ?
       UNION SELECT 1 FROM trainings WHERE id = ? AND instructor_id = ?`
    )
    .get(courseId, instructorId, courseId, instructorId);
  return Boolean(row);
}

export interface LectureAccessResult {
  allowed: boolean;
  role: 'admin' | 'instructor' | 'trainee' | null;
  reason?: string;
  lecture?: any;
  instructor?: any;
  trainee?: any;
  enrollment?: any;
}

export function checkLectureAccess(user: SessionPayload | undefined | null, lectureId: number): LectureAccessResult {
  if (!user) {
    return { allowed: false, role: null, reason: 'يجب تسجيل الدخول للتحقق من الهوية قبل دخول القاعة' };
  }

  const lecture = db
    .prepare(
      `SELECT l.*,
              t.title_ar as course_title,
              t.track as course_track,
              t.cover_image as course_cover,
              t.trainer_name as course_trainer_name,
              COALESCE(t.members_only, 1) as course_members_only,
              COALESCE(i.full_name, t.trainer_name, 'محاضر المبادرة') as instructor_name,
              COALESCE(i.avatar_url, '') as instructor_avatar,
              COALESCE(i.title_ar, 'محاضر معتمد') as instructor_title
       FROM academy_lectures l
       JOIN trainings t ON t.id = l.course_id
       LEFT JOIN lms_instructors i ON i.id = COALESCE(l.instructor_id, t.instructor_id)
       WHERE l.id = ?`
    )
    .get(lectureId) as any;

  if (!lecture) {
    return { allowed: false, role: null, reason: 'المحاضرة غير موجودة' };
  }

  if (hasAcademyAdminPerm(user)) {
    return { allowed: true, role: 'admin', lecture };
  }

  const instructor = getInstructorRecordByUserId(user.userId);
  if (instructor) {
    const ownsLecture = Number(lecture.instructor_id) === Number(instructor.id) || Number(lecture.created_by_user_id) === user.userId;
    if (ownsLecture || isInstructorAssignedToCourse(instructor.id, lecture.course_id)) {
      return { allowed: true, role: 'instructor', lecture, instructor };
    }
  }

  // Enforce session kick restriction for non-host participants
  const kicked = db
    .prepare('SELECT id, reason FROM academy_room_kicks WHERE lecture_id = ? AND user_id = ? LIMIT 1')
    .get(lectureId, user.userId) as any;
  if (kicked) {
    return {
      allowed: false,
      role: null,
      lecture,
      reason: kicked.reason || 'تم إخراجك من هذه الجلسة بواسطة المحاضر أو الإدارة'
    };
  }

  // Check verified trainee enrollment on this exact course
  const trainee = db.prepare('SELECT * FROM lms_trainees WHERE user_id = ?').get(user.userId) as any;
  const enrollment = trainee
    ? (db
        .prepare("SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? AND status IN ('active', 'completed')")
        .get(lecture.course_id, trainee.id) as any)
    : null;

  if (enrollment) {
    return { allowed: true, role: 'trainee', lecture, trainee, enrollment };
  }

  // Allow active approved initiative members when lecture is open to all members or course is open
  const { isActiveMember } = getActiveMemberForUser(user.userId, user.email);
  const openToActiveMembers = Number(lecture.allow_all_members || 0) === 1 || Number(lecture.course_members_only ?? 1) === 0;
  if (openToActiveMembers && (isActiveMember || Number(lecture.course_members_only ?? 1) === 0)) {
    return { allowed: true, role: 'trainee', lecture, trainee: trainee || null, enrollment: null };
  }

  if (!trainee) {
    return {
      allowed: false,
      role: null,
      lecture,
      reason: 'هذا الحساب غير مسجل كمتدرب مقيد في هذه الدورة التدريبية'
    };
  }

  return {
    allowed: false,
    role: null,
    lecture,
    trainee,
    reason: 'غير مصرح لك بدخول هذه المحاضرة لأنك غير مسجل في الدورة التدريبية المرتبطة بها'
  };
}

export function resolveParticipantDisplay(user: SessionPayload, role: 'admin' | 'instructor' | 'trainee', access?: LectureAccessResult) {
  const userRow = db.prepare('SELECT id, name, email, avatar_url FROM users WHERE id = ?').get(user.userId) as any;
  const memberRow = db
    .prepare('SELECT member_number, avatar_url, full_name FROM members WHERE user_id = ? OR lower(email) = lower(?) LIMIT 1')
    .get(user.userId, user.email) as any;

  if (role === 'instructor' && access?.instructor) {
    return {
      name: access.instructor.full_name || userRow?.name || user.name,
      identifier: memberRow?.member_number ? `M-${memberRow.member_number}` : `INST-${access.instructor.id}`,
      avatar: access.instructor.avatar_url || memberRow?.avatar_url || userRow?.avatar_url || '',
      traineeId: null as number | null
    };
  }

  if (role === 'trainee' && access?.trainee) {
    return {
      name: access.trainee.full_name || memberRow?.full_name || userRow?.name || user.name,
      identifier: access.trainee.trainee_number || memberRow?.member_number || `U-${user.userId}`,
      avatar: access.trainee.avatar_url || memberRow?.avatar_url || userRow?.avatar_url || '',
      traineeId: Number(access.trainee.id)
    };
  }

  if (role === 'trainee') {
    return {
      name: memberRow?.full_name || userRow?.name || user.name,
      identifier: memberRow?.member_number ? `M-${memberRow.member_number}` : `U-${user.userId}`,
      avatar: memberRow?.avatar_url || userRow?.avatar_url || '',
      traineeId: null as number | null
    };
  }

  return {
    name: memberRow?.full_name || userRow?.name || user.name,
    identifier: memberRow?.member_number ? `M-${memberRow.member_number}` : `ADM-${user.userId}`,
    avatar: memberRow?.avatar_url || userRow?.avatar_url || '',
    traineeId: access?.trainee?.id ? Number(access.trainee.id) : null
  };
}

export function recordLectureAttendanceJoin(params: {
  lectureId: number;
  courseId: number;
  userId: number;
  traineeId: number | null;
  participantName: string;
  participantIdentifier: string;
  participantRole: 'admin' | 'instructor' | 'trainee';
}): any {
  // Reuse active open log for same user in same lecture if recently active, or create a clean verified session entry
  const existingOpen = db
    .prepare(
      `SELECT * FROM academy_attendance_logs
       WHERE lecture_id = ? AND user_id = ? AND (left_at IS NULL OR left_at = '')
       ORDER BY id DESC LIMIT 1`
    )
    .get(params.lectureId, params.userId) as any;

  if (existingOpen) {
    db.prepare(
      `UPDATE academy_attendance_logs
       SET last_seen_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(existingOpen.id);
    return db.prepare('SELECT * FROM academy_attendance_logs WHERE id = ?').get(existingOpen.id);
  }

  const info = db
    .prepare(
      `INSERT INTO academy_attendance_logs
       (lecture_id, course_id, user_id, trainee_id, participant_name, participant_identifier, participant_role, joined_at, last_seen_at, left_at, duration_seconds, attendance_status, verified_identity)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'), '', 0, 'present', 1)`
    )
    .run(
      params.lectureId,
      params.courseId,
      params.userId,
      params.traineeId,
      params.participantName,
      params.participantIdentifier,
      params.participantRole
    );

  return db.prepare('SELECT * FROM academy_attendance_logs WHERE id = ?').get(Number(info.lastInsertRowid));
}

export function syncTraineeCourseAttendancePercent(courseId: number, traineeId: number | null): void {
  if (!traineeId) return;
  const totalLive = Number(
    (
      db
        .prepare("SELECT COUNT(*) as c FROM academy_lectures WHERE course_id = ? AND status IN ('live', 'ended')")
        .get(courseId) as { c: number }
    )?.c || 0
  );
  const totalManual = Number(
    (db.prepare('SELECT COUNT(*) as c FROM lms_attendance_sessions WHERE course_id = ?').get(courseId) as { c: number })?.c || 0
  );
  const total = totalLive + totalManual;
  if (total === 0) return;

  const presentLive = Number(
    (
      db
        .prepare(
          `SELECT COUNT(DISTINCT lecture_id) as c FROM academy_attendance_logs
           WHERE course_id = ? AND trainee_id = ? AND attendance_status IN ('present', 'late', 'partial')`
        )
        .get(courseId, traineeId) as { c: number }
    )?.c || 0
  );
  const presentManual = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM lms_attendance_records
           WHERE course_id = ? AND trainee_id = ? AND status IN ('present', 'late', 'excused')`
        )
        .get(courseId, traineeId) as { c: number }
    )?.c || 0
  );

  const pct = Math.min(100, Math.round(((presentLive + presentManual) / total) * 100));
  db.prepare('UPDATE lms_enrollments SET attendance_percent = ? WHERE course_id = ? AND trainee_id = ?').run(
    pct,
    courseId,
    traineeId
  );
}

export function updateLectureAttendanceProgress(logId: number, finalize: boolean): any {
  const row = db.prepare('SELECT * FROM academy_attendance_logs WHERE id = ?').get(logId) as any;
  if (!row) return null;

  // Compute seconds elapsed since joined_at or increment conservatively
  const elapsedRow = db
    .prepare("SELECT MAX(0, CAST((julianday('now') - julianday(?)) * 86400 AS INTEGER)) as secs")
    .get(row.joined_at) as { secs: number };
  const durationSeconds = Math.max(Number(row.duration_seconds || 0), Number(elapsedRow?.secs || 0));

  const lecture = db.prepare('SELECT duration_minutes FROM academy_lectures WHERE id = ?').get(row.lecture_id) as any;
  const expectedMin = Math.max(5, Number(lecture?.duration_minutes || 60));
  const status = finalize && durationSeconds < Math.min(120, expectedMin * 12) ? 'partial' : 'present';

  if (finalize) {
    db.prepare(
      `UPDATE academy_attendance_logs
       SET last_seen_at = datetime('now'),
           left_at = COALESCE(NULLIF(left_at, ''), datetime('now')),
           duration_seconds = ?,
           attendance_status = CASE WHEN attendance_status IN ('absent', 'excused') THEN attendance_status ELSE ? END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(durationSeconds, status, logId);
  } else {
    db.prepare(
      `UPDATE academy_attendance_logs
       SET last_seen_at = datetime('now'),
           duration_seconds = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(durationSeconds, logId);
  }

  syncTraineeCourseAttendancePercent(row.course_id, row.trainee_id);
  return db.prepare('SELECT * FROM academy_attendance_logs WHERE id = ?').get(logId);
}

export function finalizeAllOpenAttendanceForLecture(lectureId: number): void {
  const openLogs = db
    .prepare("SELECT id FROM academy_attendance_logs WHERE lecture_id = ? AND (left_at IS NULL OR left_at = '')")
    .all(lectureId) as Array<{ id: number }>;
  for (const item of openLogs) {
    updateLectureAttendanceProgress(item.id, true);
  }
}

export const PROGRAM_TYPE_LABELS: Record<string, string> = {
  course: 'دورة تدريبية',
  camp: 'معسكر تدريبي',
  workshop: 'ورشة عمل',
  program: 'برنامج تدريبي',
  seminar: 'ندوة',
  meetup: 'لقاء تدريبي'
};

export function getActiveMemberForUser(userId: number, email?: string) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT m.*, c.name_ar as committee_name
       FROM members m
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE m.user_id = ? OR (? != '' AND lower(m.email) = ?)
       ORDER BY CASE WHEN m.status = 'active' THEN 0 ELSE 1 END, m.id DESC
       LIMIT 1`
    )
    .get(userId, cleanEmail, cleanEmail) as any;

  return {
    member: row || null,
    isActiveMember: Boolean(row && row.status === 'active')
  };
}

export interface CertificateEligibilityResult {
  eligible: boolean;
  alreadyIssued: boolean;
  existingCertificate: any | null;
  programEnded: boolean;
  enrollmentOk: boolean;
  attendanceOk: boolean;
  examsOk: boolean;
  actualAttendance: number;
  minAttendance: number;
  reasons: string[];
  trainee: any;
  enrollment: any;
  course: any;
}

export function evaluateCertificateEligibility(courseId: number, traineeId: number): CertificateEligibilityResult | null {
  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(courseId) as any;
  if (!course) return null;
  const trainee = db
    .prepare(
      `SELECT tr.*, m.member_number, m.status as member_status
       FROM lms_trainees tr
       LEFT JOIN members m ON m.id = tr.member_id
       WHERE tr.id = ?`
    )
    .get(traineeId) as any;
  if (!trainee) return null;

  syncTraineeCourseAttendancePercent(courseId, traineeId);

  const enrollment = db
    .prepare('SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ?')
    .get(courseId, traineeId) as any;

  const existingValidCert = db
    .prepare(
      `SELECT * FROM certificates
       WHERE training_id = ?
         AND status = 'valid'
         AND (trainee_id = ? OR (? IS NOT NULL AND member_id = ?))
       ORDER BY id DESC LIMIT 1`
    )
    .get(courseId, traineeId, trainee.member_id || null, trainee.member_id || null) as any;

  const todayCairo = formatCairoDateTimeParts().date;
  const programEnded =
    course.program_status === 'completed' ||
    course.registration_status === 'completed' ||
    (Boolean(course.end_date) && String(course.end_date).slice(0, 10) <= todayCairo);

  const enrollmentOk = Boolean(enrollment && ['active', 'completed'].includes(enrollment.status));
  const minAttendance = Math.max(0, Math.min(100, Number(course.min_attendance_percent ?? 75)));
  const actualAttendance = Number(enrollment?.attendance_percent ?? 0);
  const attendanceOk = enrollmentOk && actualAttendance >= minAttendance;

  const publishedExams = db
    .prepare('SELECT id, title_ar, pass_score FROM lms_exams WHERE course_id = ? AND is_published = 1')
    .all(courseId) as Array<{ id: number; title_ar: string; pass_score: number }>;

  let examsOk = true;
  if (publishedExams.length > 0) {
    for (const ex of publishedExams) {
      const passedAttempt = db
        .prepare('SELECT id FROM lms_exam_attempts WHERE exam_id = ? AND trainee_id = ? AND passed = 1 LIMIT 1')
        .get(ex.id, traineeId);
      if (!passedAttempt) {
        examsOk = false;
        break;
      }
    }
  }

  const reasons: string[] = [];
  if (!programEnded) {
    reasons.push('لم ينتهِ البرنامج التدريبي بعد (يجب انتهاء المدة الزمنية أو اعتماد حالة الانتهاء من الإدارة)');
  }
  if (!enrollmentOk) {
    reasons.push('العضو غير مقيد في هذا البرنامج التدريبي بحالة نشطة أو مكتملة');
  }
  if (enrollmentOk && !attendanceOk) {
    reasons.push(`نسبة الحضور (${actualAttendance}%) أقل من الحد الأدنى المطلوب (${minAttendance}%)`);
  }
  if (!examsOk) {
    reasons.push('لم يستوفِ المتدرب اجتياز الاختبارات المعتمدة للبرنامج');
  }
  if (existingValidCert) {
    reasons.push(`تم إصدار شهادة صالحة مسبقًا برقم (${existingValidCert.certificate_number}) ولا يجوز التكرار`);
  }

  const eligible = programEnded && enrollmentOk && attendanceOk && examsOk && !existingValidCert;
  return {
    eligible,
    alreadyIssued: Boolean(existingValidCert),
    existingCertificate: existingValidCert || null,
    programEnded,
    enrollmentOk,
    attendanceOk,
    examsOk,
    actualAttendance,
    minAttendance,
    reasons,
    trainee,
    enrollment,
    course
  };
}

function generateNextCertNumSafe(): string {
  const year = new Date().getFullYear();
  return `SDG-CERT-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function issueEligibleCertificatesForProgram(params: {
  courseId: number;
  traineeIds?: number[];
  issueDate?: string;
  gradeAr?: string;
  actorName?: string;
}): {
  course: any;
  created: any[];
  skipped: Array<{ trainee_id: number; full_name: string; reasons: string[]; existing_certificate_number?: string }>;
} {
  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(params.courseId) as any;
  if (!course) {
    throw new Error('البرنامج التدريبي غير موجود');
  }

  const enrollments = db
    .prepare(
      `SELECT e.trainee_id, tr.full_name
       FROM lms_enrollments e
       JOIN lms_trainees tr ON tr.id = e.trainee_id
       WHERE e.course_id = ?
       ORDER BY tr.full_name ASC`
    )
    .all(params.courseId) as Array<{ trainee_id: number; full_name: string }>;

  const filterIds = Array.isArray(params.traineeIds) ? params.traineeIds.map(Number).filter(Boolean) : [];
  const targets = filterIds.length > 0 ? enrollments.filter((e) => filterIds.includes(Number(e.trainee_id))) : enrollments;

  const issueDate = String(params.issueDate || formatCairoDateTimeParts().date);
  const gradeAr = String(params.gradeAr || 'اجتياز معتمد');
  const typeLabel = PROGRAM_TYPE_LABELS[course.program_type || 'course'] || 'برنامج تدريبي';
  const created: any[] = [];
  const skipped: Array<{ trainee_id: number; full_name: string; reasons: string[]; existing_certificate_number?: string }> = [];

  for (const target of targets) {
    const check = evaluateCertificateEligibility(params.courseId, target.trainee_id);
    if (!check) continue;
    if (!check.eligible) {
      skipped.push({
        trainee_id: target.trainee_id,
        full_name: target.full_name,
        reasons: check.reasons,
        existing_certificate_number: check.existingCertificate?.certificate_number
      });
      continue;
    }

    const certNum = generateNextCertNumSafe();
    const qrToken = crypto.randomBytes(12).toString('hex');
    const daysCount = Math.max(1, Number(course.days_count || 1));
    const dateRangeSnapshot =
      course.start_date && course.end_date
        ? `من ${course.start_date} إلى ${course.end_date}`
        : course.start_date || issueDate;

    const info = db
      .prepare(
        `INSERT INTO certificates (
           certificate_number, member_id, trainee_id, user_id, recipient_name, recipient_email,
           course_title, issue_date, trainer_name, template_style, status, qr_token, activity_type,
           training_id, hours_count, days_count, start_date, end_date, program_type,
           official_signer_name, official_signer_title, signature_url, stamp_url,
           grade_ar, title_ar, subtitle_ar,
           certificate_image_url, training_title_snapshot, training_date_snapshot, organizer_snapshot,
           attendance_percent_snapshot, is_published
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'official_navy', 'valid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        certNum,
        check.trainee.member_id || null,
        check.trainee.id,
        check.trainee.user_id || null,
        check.trainee.full_name,
        check.trainee.email || '',
        course.title_ar,
        issueDate,
        course.trainer_name || 'هيئة التدريب المعتمدة',
        qrToken,
        course.program_type || 'training',
        params.courseId,
        Number(course.hours || 0),
        daysCount,
        course.start_date || '',
        course.end_date || '',
        course.program_type || 'course',
        course.official_signer_name || 'م. معاذ محمود الشرقاوي',
        course.official_signer_title || 'مؤسس ورئيس مبادرة جيل رقمي آمن',
        course.signature_url || '',
        course.stamp_url || '',
        gradeAr,
        `شهادة إتمام ${typeLabel}`,
        'تُمنح هذه الشهادة تقديرًا لإتمام المتطلبات التدريبية والحضور المعتمد',
        course.certificate_template_url || course.certificate_image_url || '',
        course.title_ar,
        dateRangeSnapshot,
        course.organizer_ar || 'مبادرة جيل رقمي آمن',
        check.actualAttendance
      );

    db.prepare(
      `UPDATE lms_enrollments
       SET status = 'completed',
           completed_at = COALESCE(NULLIF(completed_at, ''), datetime('now'))
       WHERE id = ?`
    ).run(check.enrollment.id);

    const newCert = db.prepare('SELECT * FROM certificates WHERE id = ?').get(Number(info.lastInsertRowid)) as any;
    created.push(newCert);

    db.prepare(
      `INSERT INTO notifications (user_id, target_email, course_id, title_ar, message_ar, ref_type, ref_id, category, action_url, is_read)
       VALUES (?, ?, ?, ?, ?, 'certificate', ?, 'certificate', '/member', 0)`
    ).run(
      check.trainee.user_id || null,
      check.trainee.email || '',
      params.courseId,
      `تم إصدار شهادتك المعتمدة: ${course.title_ar}`,
      `تم إصدار الشهادة رقم ${certNum} بنسبة حضور ${check.actualAttendance}% ويمكنك تحميلها الآن بصيغة PDF.`,
      certNum
    );
  }

  return { course, created, skipped };
}

