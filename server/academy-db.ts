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

  db.exec(`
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

    CREATE INDEX IF NOT EXISTS idx_academy_lectures_course ON academy_lectures(course_id, status);
    CREATE INDEX IF NOT EXISTS idx_academy_lectures_sched ON academy_lectures(scheduled_start);
    CREATE INDEX IF NOT EXISTS idx_academy_att_lecture ON academy_attendance_logs(lecture_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_academy_att_course ON academy_attendance_logs(course_id, trainee_id);
    CREATE INDEX IF NOT EXISTS idx_academy_msg_lecture ON academy_lecture_messages(lecture_id, id);
    CREATE INDEX IF NOT EXISTS idx_academy_mat_course ON academy_lecture_materials(course_id, lecture_id);
  `);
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

  // Check verified trainee enrollment on this exact course
  const trainee = db.prepare('SELECT * FROM lms_trainees WHERE user_id = ?').get(user.userId) as any;
  if (!trainee) {
    return {
      allowed: false,
      role: null,
      lecture,
      reason: 'هذا الحساب غير مسجل كمتدرب مقيد في هذه الدورة التدريبية'
    };
  }

  const enrollment = db
    .prepare("SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? AND status IN ('active', 'completed')")
    .get(lecture.course_id, trainee.id) as any;

  if (!enrollment) {
    return {
      allowed: false,
      role: null,
      lecture,
      trainee,
      reason: 'غير مصرح لك بدخول هذه المحاضرة لأنك غير مسجل في الدورة التدريبية المرتبطة بها'
    };
  }

  return { allowed: true, role: 'trainee', lecture, trainee, enrollment };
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
