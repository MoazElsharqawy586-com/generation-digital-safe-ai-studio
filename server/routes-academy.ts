import { Router, type NextFunction, type Response } from 'express';
import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { db } from './db.ts';
import { type AuthedRequest, logAudit, requireAuth } from './auth.ts';
import { ensureTraineeForUser, pushLmsNotification } from './lms-db.ts';
import { broadcastLiveSync } from './liveSync.ts';
import {
  checkLectureAccess,
  evaluateCertificateEligibility,
  finalizeAllOpenAttendanceForLecture,
  formatCairoDateTimeParts,
  generateRoomCode,
  getActiveMemberForUser,
  getInstructorRecordByUserId,
  getLectureMessagesWithAnswers,
  hasAcademyAdminPerm,
  isInstructorAssignedToCourse,
  issueEligibleCertificatesForProgram,
  PROGRAM_TYPE_LABELS,
  recordLectureAttendanceJoin,
  resolveParticipantDisplay,
  syncTraineeCourseAttendancePercent,
  updateLectureAttendanceProgress
} from './academy-db.ts';
import { getFreshUserSession, SESSION_COOKIE_NAME, verifySession } from './auth.ts';
import { getLiveRoomParticipantCounts, notifyRoomEnded, notifyRoomPolicyChanged } from './academy-ws.ts';

const academyRouter = Router();

function buildIceServers(): Array<{ urls: string | string[]; username?: string; credential?: string }> {
  const ice: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
        'stun:stun3.l.google.com:19302',
        'stun:stun4.l.google.com:19302'
      ]
    }
  ];
  const turnRaw = String(process.env.TURN_SERVER_URL || '').trim();
  if (turnRaw) {
    const turnUrls = turnRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (turnUrls.length > 0) {
      ice.push({
        urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
        username: process.env.TURN_USERNAME || undefined,
        credential: process.env.TURN_CREDENTIAL || undefined
      });
    }
  }
  return ice;
}

function buildLiveKitTokenIfConfigured(params: {
  roomName: string;
  identity: string;
  name: string;
  canPublish: boolean;
  isAdmin: boolean;
}): { configured: boolean; url?: string; token?: string } {
  const url = String(process.env.LIVEKIT_URL || '').trim();
  const apiKey = String(process.env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
  if (!url || !apiKey || !apiSecret) {
    return { configured: false };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: apiKey,
      sub: params.identity,
      name: params.name,
      nbf: nowSec - 10,
      exp: nowSec + 60 * 60 * 4,
      video: {
        room: params.roomName,
        roomJoin: true,
        canPublish: params.canPublish,
        canSubscribe: true,
        canPublishData: true,
        roomAdmin: params.isAdmin
      }
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', apiSecret).update(`${header}.${payload}`).digest('base64url');
  return { configured: true, url, token: `${header}.${payload}.${sig}` };
}

function requireAcademyAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول أولاً' });
    return;
  }
  if (!hasAcademyAdminPerm(req.user)) {
    res.status(403).json({ error: 'هذه الصلاحية مخصصة لإدارة الأكاديمية والمشرفين المصرح لهم فقط' });
    return;
  }
  next();
}

function requireAcademyHost(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول أولاً' });
    return;
  }
  if (hasAcademyAdminPerm(req.user) || getInstructorRecordByUserId(req.user.userId)) {
    next();
    return;
  }
  res.status(403).json({ error: 'هذا القسم مخصص للمحاضرين المعتمدين وإدارة الأكاديمية فقط' });
}

// ==================== PUBLIC / SHARED ICE CONFIG & MY LIVE SESSIONS ====================
academyRouter.get('/ice-config', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.json({
    iceServers: buildIceServers(),
    turnConfigured: Boolean(String(process.env.TURN_SERVER_URL || '').trim()),
    livekitConfigured: Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET)
  });
});

function queryAuthorizedLecturesForUser(user: NonNullable<AuthedRequest['user']>, enrolledCourseIds: number[], extraSelect = '') {
  const isAdmin = hasAcademyAdminPerm(user);
  const instructor = getInstructorRecordByUserId(user.userId);
  const { isActiveMember } = getActiveMemberForUser(user.userId, user.email);
  const liveCounts = getLiveRoomParticipantCounts();

  const whereParts: string[] = [];
  const params: any[] = [user.userId];

  if (!isAdmin) {
    const conds: string[] = [];
    if (enrolledCourseIds.length > 0) {
      conds.push(`l.course_id IN (${enrolledCourseIds.map(() => '?').join(',')})`);
      params.push(...enrolledCourseIds);
    }
    if (instructor) {
      conds.push('l.instructor_id = ? OR l.created_by_user_id = ? OR t.instructor_id = ? OR EXISTS (SELECT 1 FROM lms_course_instructors ci WHERE ci.course_id = t.id AND ci.instructor_id = ?)');
      params.push(instructor.id, user.userId, instructor.id, instructor.id);
    }
    if (isActiveMember) {
      conds.push('COALESCE(l.allow_all_members, 0) = 1 OR COALESCE(t.members_only, 1) = 0');
    } else {
      conds.push('COALESCE(t.members_only, 1) = 0');
    }
    whereParts.push(`(${conds.join(' OR ')})`);
  }

  whereParts.push("COALESCE(t.is_archived, 0) = 0 AND l.status != 'cancelled'");
  const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT l.*,
              t.title_ar as course_title, t.track as course_track, t.cover_image as course_cover,
              ${extraSelect ? `${extraSelect},` : ''}
              COALESCE(i.full_name, t.trainer_name, 'محاضر المبادرة') as instructor_name,
              COALESCE(i.avatar_url, '') as instructor_avatar,
              (SELECT COUNT(*) FROM academy_lecture_materials m WHERE m.lecture_id = l.id OR m.course_id = l.course_id) as materials_count,
              (SELECT COUNT(*) FROM academy_attendance_logs a WHERE a.lecture_id = l.id AND a.user_id = ?) as my_attendance_count
       FROM academy_lectures l
       JOIN trainings t ON t.id = l.course_id
       LEFT JOIN lms_instructors i ON i.id = COALESCE(l.instructor_id, t.instructor_id)
       ${whereSql}
       ORDER BY CASE WHEN l.status = 'live' THEN 0 WHEN l.status = 'scheduled' THEN 1 ELSE 2 END,
                COALESCE(NULLIF(l.scheduled_start, ''), l.created_at) ASC`
    )
    .all(...params) as any[];

  return rows.map((l) => ({
    ...l,
    active_participants: liveCounts[l.id] || 0
  }));
}

academyRouter.get('/my-live-sessions', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = db.prepare('SELECT id FROM lms_trainees WHERE user_id = ?').get(req.user!.userId) as any;
  const enrolledCourseIds = trainee
    ? (db
        .prepare("SELECT course_id FROM lms_enrollments WHERE trainee_id = ? AND status IN ('active', 'completed')")
        .all(trainee.id) as Array<{ course_id: number }>).map((r) => Number(r.course_id))
    : [];

  const all = queryAuthorizedLecturesForUser(req.user!, enrolledCourseIds);
  res.json({
    liveLectures: all.filter((l) => l.status === 'live')
  });
});

// ==================== STUDENT ACADEMY PORTAL ====================
academyRouter.get('/student/overview', requireAuth, (req: AuthedRequest, res: Response) => {
  const trainee = ensureTraineeForUser(req.user!.userId);
  if (!trainee) {
    res.status(404).json({ error: 'تعذر تهيئة ملف المتدرب' });
    return;
  }

  const enrollments = db
    .prepare(
      `SELECT e.*,
              t.title_ar, t.title_en, t.track, t.trainer_name, t.hours, t.cover_image,
              t.delivery_mode, t.start_date, t.end_date, t.registration_status,
              (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id) as lectures_count,
              (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id AND l.status = 'live') as live_lectures_count
       FROM lms_enrollments e
       JOIN trainings t ON t.id = e.course_id
       WHERE e.trainee_id = ? AND COALESCE(t.is_archived, 0) = 0
       ORDER BY e.enrolled_at DESC`
    )
    .all(trainee.id) as any[];

  const enrolledCourseIds = enrollments.map((e) => Number(e.course_id));
  const availableCourses = db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status IN ('active', 'completed')) as enrolled_count,
              (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id) as lectures_count
       FROM trainings t
       WHERE COALESCE(t.is_archived, 0) = 0 AND COALESCE(t.is_published, 1) = 1
       ORDER BY t.created_at DESC`
    )
    .all() as any[];

  const lectures = queryAuthorizedLecturesForUser(req.user!, enrolledCourseIds);

  let materials: any[] = [];
  if (enrolledCourseIds.length > 0 || hasAcademyAdminPerm(req.user)) {
    const academyMats = db
      .prepare(
        `SELECT m.*, t.title_ar as course_title, l.title_ar as lecture_title
         FROM academy_lecture_materials m
         JOIN trainings t ON t.id = m.course_id
         LEFT JOIN academy_lectures l ON l.id = m.lecture_id
         ${hasAcademyAdminPerm(req.user) ? '' : `WHERE m.course_id IN (${enrolledCourseIds.map(() => '?').join(',')})`}
         ORDER BY m.created_at DESC`
      )
      .all(...(hasAcademyAdminPerm(req.user) ? [] : enrolledCourseIds)) as any[];

    const lessonMats = db
      .prepare(
        `SELECT la.id, NULL as lecture_id, la.course_id, la.title_ar, '' as description_ar,
                la.file_url, la.file_name, la.file_type, la.file_size, 'system' as uploaded_by, la.created_at,
                t.title_ar as course_title, les.title_ar as lecture_title
         FROM lms_lesson_attachments la
         JOIN trainings t ON t.id = la.course_id
         LEFT JOIN lms_lessons les ON les.id = la.lesson_id
         ${hasAcademyAdminPerm(req.user) ? '' : `WHERE la.course_id IN (${enrolledCourseIds.map(() => '?').join(',')})`}
         ORDER BY la.created_at DESC`
      )
      .all(...(hasAcademyAdminPerm(req.user) ? [] : enrolledCourseIds)) as any[];

    materials = [...academyMats, ...lessonMats];
  }

  const attendanceLogs = db
    .prepare(
      `SELECT a.*, l.title_ar as lecture_title, l.scheduled_start, t.title_ar as course_title
       FROM academy_attendance_logs a
       JOIN academy_lectures l ON l.id = a.lecture_id
       JOIN trainings t ON t.id = a.course_id
       WHERE a.user_id = ?
       ORDER BY a.id DESC LIMIT 100`
    )
    .all(req.user!.userId) as any[];

  const certificates = db
    .prepare(
      `SELECT c.*, COALESCE(NULLIF(c.training_title_snapshot, ''), t.title_ar, c.course_title) as training_title_snapshot,
              COALESCE(NULLIF(c.certificate_image_url, ''), t.certificate_image_url, '') as certificate_image_url
       FROM certificates c
       LEFT JOIN trainings t ON t.id = c.training_id
       WHERE c.status = 'valid' AND COALESCE(c.is_published, 1) = 1
         AND (c.trainee_id = ? OR c.user_id = ? OR lower(c.recipient_email) = lower(?))
       ORDER BY c.issue_date DESC, c.id DESC`
    )
    .all(trainee.id, req.user!.userId, req.user!.email) as any[];

  const liveLectures = lectures.filter((l) => l.status === 'live');
  const upcomingLectures = lectures.filter((l) => l.status === 'scheduled');
  const pastLectures = lectures.filter((l) => l.status === 'ended');

  res.json({
    trainee,
    isHost: hasAcademyAdminPerm(req.user) || Boolean(getInstructorRecordByUserId(req.user!.userId)),
    enrollments,
    availableCourses: availableCourses.map((c) => ({
      ...c,
      is_enrolled: enrolledCourseIds.includes(Number(c.id))
    })),
    liveLectures,
    upcomingLectures,
    pastLectures,
    materials,
    attendanceLogs,
    certificates
  });
});

// ==================== LECTURE ROOM JOIN / DETAILS / ATTENDANCE ====================
academyRouter.get('/lectures/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const lectureId = Number(req.params.id);
  const access = checkLectureAccess(req.user, lectureId);
  if (!access.allowed || !access.role || !access.lecture) {
    res.status(access.lecture ? 403 : 404).json({ error: access.reason || 'غير مصرح لك بدخول هذه القاعة' });
    return;
  }

  const display = resolveParticipantDisplay(req.user!, access.role, access);
  const materials = db
    .prepare(
      `SELECT * FROM academy_lecture_materials
       WHERE lecture_id = ? OR (course_id = ? AND lecture_id IS NULL)
       ORDER BY created_at DESC`
    )
    .all(lectureId, access.lecture.course_id);

  const messages = getLectureMessagesWithAnswers(lectureId);

  const livekit =
    access.lecture.meeting_provider === 'livekit'
      ? buildLiveKitTokenIfConfigured({
          roomName: access.lecture.room_code,
          identity: `user_${req.user!.userId}`,
          name: display.name,
          canPublish: true,
          isAdmin: access.role === 'admin' || access.role === 'instructor'
        })
      : { configured: false };

  res.json({
    lecture: access.lecture,
    role: access.role,
    participant: display,
    iceServers: buildIceServers(),
    turnConfigured: Boolean(String(process.env.TURN_SERVER_URL || '').trim()),
    livekit,
    materials,
    messages
  });
});

academyRouter.post('/lectures/:id/join-attendance', requireAuth, (req: AuthedRequest, res: Response) => {
  const lectureId = Number(req.params.id);
  const access = checkLectureAccess(req.user, lectureId);
  if (!access.allowed || !access.role || !access.lecture) {
    res.status(access.lecture ? 403 : 404).json({ error: access.reason || 'غير مصرح بتسجيل الحضور لهذه المحاضرة' });
    return;
  }
  const display = resolveParticipantDisplay(req.user!, access.role, access);
  const log = recordLectureAttendanceJoin({
    lectureId,
    courseId: access.lecture.course_id,
    userId: req.user!.userId,
    traineeId: display.traineeId,
    participantName: display.name,
    participantIdentifier: display.identifier,
    participantRole: access.role
  });
  res.json({ log });
});

academyRouter.post('/lectures/:id/leave-attendance', requireAuth, (req: AuthedRequest, res: Response) => {
  const lectureId = Number(req.params.id);
  const logId = Number(req.body?.logId || 0);
  let targetLog = logId
    ? (db.prepare('SELECT * FROM academy_attendance_logs WHERE id = ? AND lecture_id = ? AND user_id = ?').get(logId, lectureId, req.user!.userId) as any)
    : (db
        .prepare(
          `SELECT * FROM academy_attendance_logs
           WHERE lecture_id = ? AND user_id = ? AND (left_at IS NULL OR left_at = '')
           ORDER BY id DESC LIMIT 1`
        )
        .get(lectureId, req.user!.userId) as any);

  if (!targetLog) {
    res.json({ ok: true });
    return;
  }
  const updated = updateLectureAttendanceProgress(targetLog.id, true);
  res.json({ ok: true, log: updated });
});

// ==================== INSTRUCTOR CONSOLE ENDPOINTS ====================
academyRouter.get('/instructor/dashboard', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const isAdmin = hasAcademyAdminPerm(req.user);
  const instructor = getInstructorRecordByUserId(req.user!.userId);

  const courses = isAdmin
    ? db.prepare('SELECT * FROM trainings WHERE COALESCE(is_archived, 0) = 0 ORDER BY created_at DESC').all()
    : db
        .prepare(
          `SELECT DISTINCT t.*
           FROM trainings t
           LEFT JOIN lms_course_instructors ci ON ci.course_id = t.id
           WHERE COALESCE(t.is_archived, 0) = 0
             AND (t.instructor_id = ? OR ci.instructor_id = ?)
           ORDER BY t.created_at DESC`
        )
        .all(instructor.id, instructor.id);

  const courseIds = (courses as any[]).map((c) => Number(c.id));
  const liveCounts = getLiveRoomParticipantCounts();

  const lectures =
    courseIds.length > 0
      ? (
          db
            .prepare(
              `SELECT l.*, t.title_ar as course_title,
                      COALESCE(i.full_name, t.trainer_name, 'المحاضر') as instructor_name,
                      (SELECT COUNT(*) FROM academy_attendance_logs a WHERE a.lecture_id = l.id) as attendance_count,
                      (SELECT COUNT(*) FROM academy_lecture_messages m WHERE m.lecture_id = l.id AND m.message_type = 'question') as questions_count
               FROM academy_lectures l
               JOIN trainings t ON t.id = l.course_id
               LEFT JOIN lms_instructors i ON i.id = l.instructor_id
               WHERE l.course_id IN (${courseIds.map(() => '?').join(',')})
               ORDER BY CASE WHEN l.status = 'live' THEN 0 WHEN l.status = 'scheduled' THEN 1 ELSE 2 END,
                        COALESCE(NULLIF(l.scheduled_start, ''), l.created_at) DESC`
            )
            .all(...courseIds) as any[]
        ).map((l) => ({ ...l, active_participants: liveCounts[l.id] || 0 }))
      : [];

  const questions =
    courseIds.length > 0
      ? db
          .prepare(
            `SELECT m.*, l.title_ar as lecture_title, t.title_ar as course_title
             FROM academy_lecture_messages m
             JOIN academy_lectures l ON l.id = m.lecture_id
             JOIN trainings t ON t.id = l.course_id
             WHERE m.message_type = 'question' AND l.course_id IN (${courseIds.map(() => '?').join(',')})
             ORDER BY m.is_answered ASC, m.id DESC LIMIT 100`
          )
          .all(...courseIds)
      : [];

  const materials =
    courseIds.length > 0
      ? db
          .prepare(
            `SELECT m.*, t.title_ar as course_title, l.title_ar as lecture_title
             FROM academy_lecture_materials m
             JOIN trainings t ON t.id = m.course_id
             LEFT JOIN academy_lectures l ON l.id = m.lecture_id
             WHERE m.course_id IN (${courseIds.map(() => '?').join(',')})
             ORDER BY m.created_at DESC`
          )
          .all(...courseIds)
      : [];

  const attendanceLogs =
    courseIds.length > 0
      ? db
          .prepare(
            `SELECT a.*, l.title_ar as lecture_title, t.title_ar as course_title
             FROM academy_attendance_logs a
             JOIN academy_lectures l ON l.id = a.lecture_id
             JOIN trainings t ON t.id = a.course_id
             WHERE a.course_id IN (${courseIds.map(() => '?').join(',')})
             ORDER BY a.id DESC LIMIT 150`
          )
          .all(...courseIds)
      : [];

  res.json({ instructor, isAdmin, courses, lectures, questions, materials, attendanceLogs });
});

academyRouter.post('/lectures', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const courseId = Number(b.course_id || 0);
  const titleAr = String(b.title_ar || '').trim();
  if (!courseId || !titleAr) {
    res.status(400).json({ error: 'يرجى تحديد الدورة التدريبية وعنوان المحاضرة' });
    return;
  }

  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(courseId) as any;
  if (!course) {
    res.status(404).json({ error: 'الدورة التدريبية غير موجودة' });
    return;
  }

  const isAdmin = hasAcademyAdminPerm(req.user);
  const instructor = getInstructorRecordByUserId(req.user!.userId);
  if (!isAdmin) {
    if (!instructor || !isInstructorAssignedToCourse(instructor.id, courseId)) {
      res.status(403).json({ error: 'غير مصرح لك بإنشاء محاضرات لهذه الدورة' });
      return;
    }
  }

  const assignedInstructorId = b.instructor_id ? Number(b.instructor_id) : instructor?.id || course.instructor_id || null;
  const allowScreenshare =
    b.allow_trainee_screenshare && (isAdmin || instructor?.can_allow_screenshare) ? 1 : 0;

  const allowAllMembers = b.allow_all_members ? 1 : 0;
  const info = db
    .prepare(
      `INSERT INTO academy_lectures
       (course_id, instructor_id, created_by_user_id, room_code, title_ar, description_ar, day_number, day_id, scheduled_start, scheduled_end, duration_minutes, status, allow_trainee_mic, allow_trainee_camera, allow_trainee_screenshare, allow_chat, allow_qa, allow_all_members, meeting_provider, external_meeting_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      courseId,
      assignedInstructorId,
      req.user!.userId,
      generateRoomCode(),
      titleAr,
      String(b.description_ar || '').trim(),
      Math.max(1, Number(b.day_number || 1)),
      b.day_id ? Number(b.day_id) : null,
      String(b.scheduled_start || '').trim(),
      String(b.scheduled_end || '').trim(),
      Math.max(10, Math.min(480, Number(b.duration_minutes || 60))),
      b.start_immediately ? 'live' : 'scheduled',
      b.allow_trainee_mic === false ? 0 : 1,
      b.allow_trainee_camera === false ? 0 : 1,
      allowScreenshare,
      b.allow_chat === false ? 0 : 1,
      b.allow_qa === false ? 0 : 1,
      allowAllMembers,
      String(b.meeting_provider || 'webrtc_native'),
      String(b.external_meeting_url || '').trim()
    );

  const created = db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(Number(info.lastInsertRowid)) as any;
  if (b.start_immediately && created) {
    db.prepare("UPDATE academy_lectures SET started_at = datetime('now'), started_by_user_id = ? WHERE id = ?").run(
      req.user!.userId,
      created.id
    );
  }

  // Notify enrolled trainees (and active members when lecture is open to all active members)
  const notifiedUsers = new Set<number>();
  const enrolledTrainees = db
    .prepare(
      `SELECT t.user_id, t.email FROM lms_enrollments e
       JOIN lms_trainees t ON t.id = e.trainee_id
       WHERE e.course_id = ? AND e.status = 'active'`
    )
    .all(courseId) as Array<{ user_id?: number; email?: string }>;
  for (const tr of enrolledTrainees) {
    if (tr.user_id) notifiedUsers.add(Number(tr.user_id));
    pushLmsNotification({
      userId: tr.user_id ?? null,
      targetEmail: tr.email || '',
      courseId,
      titleAr: b.start_immediately ? `محاضرة مباشرة الآن: ${titleAr}` : `تمت جدولة محاضرة جديدة: ${titleAr}`,
      messageAr: `دورة ${course.title_ar}${b.scheduled_start ? ` — الموعد: ${String(b.scheduled_start).replace('T', ' ')}` : ''}`,
      category: 'lecture',
      actionUrl: `/academy/room/${created.id}`
    });
  }
  if (allowAllMembers || Number(course.members_only ?? 1) === 0) {
    const activeMembers = db
      .prepare("SELECT user_id, email FROM members WHERE status = 'active' AND user_id IS NOT NULL LIMIT 500")
      .all() as Array<{ user_id: number; email: string }>;
    for (const m of activeMembers) {
      if (notifiedUsers.has(Number(m.user_id))) continue;
      pushLmsNotification({
        userId: m.user_id,
        targetEmail: m.email || '',
        courseId,
        titleAr: b.start_immediately ? `جلسة مباشرة الآن للأعضاء: ${titleAr}` : `جلسة جديدة للأعضاء: ${titleAr}`,
        messageAr: `${course.title_ar} — يمكنك الدخول بضغطة واحدة`,
        category: 'lecture',
        actionUrl: `/academy/room/${created.id}`
      });
    }
  }

  logAudit(req, 'create_academy_lecture', 'academy_lecture', created.id, { course_id: courseId, title_ar: titleAr });
  broadcastLiveSync('academy');
  res.status(201).json(db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(created.id));
});

academyRouter.patch('/lectures/:id', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const access = checkLectureAccess(req.user, id);
  if (!access.allowed || (access.role !== 'admin' && access.role !== 'instructor')) {
    res.status(403).json({ error: 'غير مصرح لك بتعديل هذه المحاضرة' });
    return;
  }
  const existing = access.lecture;
  const b = req.body || {};

  db.prepare(
    `UPDATE academy_lectures
     SET title_ar = ?,
         description_ar = ?,
         scheduled_start = ?,
         duration_minutes = ?,
         allow_trainee_mic = ?,
         allow_trainee_camera = ?,
         allow_trainee_screenshare = ?,
         allow_chat = ?,
         allow_qa = ?,
         allow_all_members = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(b.title_ar ?? existing.title_ar).trim(),
    String(b.description_ar ?? existing.description_ar ?? '').trim(),
    String(b.scheduled_start ?? existing.scheduled_start ?? '').trim(),
    Math.max(10, Math.min(480, Number(b.duration_minutes ?? existing.duration_minutes ?? 60))),
    b.allow_trainee_mic !== undefined ? (b.allow_trainee_mic ? 1 : 0) : existing.allow_trainee_mic,
    b.allow_trainee_camera !== undefined ? (b.allow_trainee_camera ? 1 : 0) : existing.allow_trainee_camera,
    b.allow_trainee_screenshare !== undefined ? (b.allow_trainee_screenshare ? 1 : 0) : existing.allow_trainee_screenshare,
    b.allow_chat !== undefined ? (b.allow_chat ? 1 : 0) : existing.allow_chat,
    b.allow_qa !== undefined ? (b.allow_qa ? 1 : 0) : existing.allow_qa,
    b.allow_all_members !== undefined ? (b.allow_all_members ? 1 : 0) : (existing.allow_all_members ?? 0),
    id
  );

  notifyRoomPolicyChanged(id);
  broadcastLiveSync('academy');
  res.json(db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(id));
});

academyRouter.post('/lectures/:id/start', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const access = checkLectureAccess(req.user, id);
  if (!access.allowed || (access.role !== 'admin' && access.role !== 'instructor')) {
    res.status(403).json({ error: 'غير مصرح لك ببدء البث المباشر لهذه المحاضرة' });
    return;
  }

  // Clear previous kicks if restarting a session
  db.prepare('DELETE FROM academy_room_kicks WHERE lecture_id = ?').run(id);
  db.prepare(
    `UPDATE academy_lectures
     SET status = 'live',
         started_at = COALESCE(NULLIF(started_at, ''), datetime('now')),
         started_by_user_id = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(req.user!.userId, id);

  const notifiedUsers = new Set<number>();
  const enrolledTrainees = db
    .prepare(
      `SELECT t.user_id, t.email FROM lms_enrollments e
       JOIN lms_trainees t ON t.id = e.trainee_id
       WHERE e.course_id = ? AND e.status = 'active'`
    )
    .all(access.lecture.course_id) as Array<{ user_id?: number; email?: string }>;
  for (const tr of enrolledTrainees) {
    if (tr.user_id) notifiedUsers.add(Number(tr.user_id));
    pushLmsNotification({
      userId: tr.user_id ?? null,
      targetEmail: tr.email || '',
      courseId: access.lecture.course_id,
      titleAr: `بدأت المحاضرة المباشرة الآن: ${access.lecture.title_ar}`,
      messageAr: `يمكنك الدخول الآن إلى القاعة المباشرة لدورة ${access.lecture.course_title}`,
      category: 'lecture_live',
      actionUrl: `/academy/room/${id}`
    });
  }
  if (Number(access.lecture.allow_all_members || 0) === 1 || Number(access.lecture.course_members_only ?? 1) === 0) {
    const activeMembers = db
      .prepare("SELECT user_id, email FROM members WHERE status = 'active' AND user_id IS NOT NULL LIMIT 500")
      .all() as Array<{ user_id: number; email: string }>;
    for (const m of activeMembers) {
      if (notifiedUsers.has(Number(m.user_id))) continue;
      pushLmsNotification({
        userId: m.user_id,
        targetEmail: m.email || '',
        courseId: access.lecture.course_id,
        titleAr: `جلسة مباشرة الآن: ${access.lecture.title_ar}`,
        messageAr: `بدأت الجلسة المباشرة — اضغط للانضمام الآن`,
        category: 'lecture_live',
        actionUrl: `/academy/room/${id}`
      });
    }
  }

  notifyRoomPolicyChanged(id);
  logAudit(req, 'start_academy_lecture', 'academy_lecture', id, { title_ar: access.lecture.title_ar });
  broadcastLiveSync('academy');
  res.json(db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(id));
});

academyRouter.post('/lectures/:id/end', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const access = checkLectureAccess(req.user, id);
  if (!access.allowed || (access.role !== 'admin' && access.role !== 'instructor')) {
    res.status(403).json({ error: 'غير مصرح لك بإنهاء هذه المحاضرة' });
    return;
  }

  db.prepare(
    `UPDATE academy_lectures
     SET status = 'ended',
         ended_at = COALESCE(NULLIF(ended_at, ''), datetime('now')),
         ended_by_user_id = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(req.user!.userId, id);

  finalizeAllOpenAttendanceForLecture(id);
  notifyRoomEnded(id, req.user!.name);
  logAudit(req, 'end_academy_lecture', 'academy_lecture', id, { title_ar: access.lecture.title_ar });
  broadcastLiveSync('academy');
  res.json(db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(id));
});

academyRouter.get('/lectures/:id/attendance', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const access = checkLectureAccess(req.user, id);
  if (!access.allowed || (access.role !== 'admin' && access.role !== 'instructor')) {
    res.status(403).json({ error: 'غير مصرح بعرض سجل حضور هذه المحاضرة' });
    return;
  }
  const records = db
    .prepare(
      `SELECT a.*, u.email as participant_email
       FROM academy_attendance_logs a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.lecture_id = ?
       ORDER BY a.joined_at DESC`
    )
    .all(id);
  res.json({ lecture: access.lecture, records });
});

academyRouter.patch('/attendance/:logId', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const logId = Number(req.params.logId);
  const row = db.prepare('SELECT * FROM academy_attendance_logs WHERE id = ?').get(logId) as any;
  if (!row) {
    res.status(404).json({ error: 'سجل الحضور غير موجود' });
    return;
  }
  const access = checkLectureAccess(req.user, row.lecture_id);
  if (!access.allowed || (access.role !== 'admin' && access.role !== 'instructor')) {
    res.status(403).json({ error: 'غير مصرح بتعديل هذا السجل' });
    return;
  }
  const status = String(req.body?.attendance_status || row.attendance_status);
  const notes = String(req.body?.notes ?? row.notes ?? '');
  db.prepare("UPDATE academy_attendance_logs SET attendance_status = ?, notes = ?, updated_at = datetime('now') WHERE id = ?").run(
    status,
    notes,
    logId
  );
  syncTraineeCourseAttendancePercent(row.course_id, row.trainee_id);
  res.json(db.prepare('SELECT * FROM academy_attendance_logs WHERE id = ?').get(logId));
});

academyRouter.post('/messages/:messageId/answer', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const messageId = Number(req.params.messageId);
  const msg = db.prepare('SELECT * FROM academy_lecture_messages WHERE id = ?').get(messageId) as any;
  if (!msg) {
    res.status(404).json({ error: 'المشاركة غير موجودة' });
    return;
  }
  const access = checkLectureAccess(req.user, msg.lecture_id);
  if (!access.allowed || (access.role !== 'admin' && access.role !== 'instructor')) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const answerText = String(req.body?.answer_text || '').trim() || 'تمت الإجابة أثناء المحاضرة';
  db.prepare(
    `UPDATE academy_lecture_messages
     SET is_answered = 1,
         status = CASE WHEN COALESCE(is_deleted, 0) = 1 THEN 'deleted' ELSE 'answered' END,
         answer_text = ?,
         answered_by = ?,
         answered_at = datetime('now')
     WHERE id = ?`
  ).run(answerText, req.user!.name, messageId);
  res.json(db.prepare('SELECT * FROM academy_lecture_messages WHERE id = ?').get(messageId));
});

academyRouter.delete('/comments/:messageId', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const messageId = Number(req.params.messageId);
  const msg = db.prepare('SELECT * FROM academy_lecture_messages WHERE id = ?').get(messageId) as any;
  if (!msg) {
    res.status(404).json({ error: 'التعليق غير موجود' });
    return;
  }
  const access = checkLectureAccess(req.user, msg.lecture_id);
  if (!access.allowed || (access.role !== 'admin' && access.role !== 'instructor')) {
    res.status(403).json({ error: 'الحذف متاح للمحاضرين وإدارة الأكاديمية فقط' });
    return;
  }
  db.prepare(
    `UPDATE academy_lecture_messages
     SET is_deleted = 1,
         status = 'deleted',
         deleted_by = ?,
         deleted_at = datetime('now')
     WHERE id = ?`
  ).run(req.user!.name, messageId);
  res.json({ success: true, message: db.prepare('SELECT * FROM academy_lecture_messages WHERE id = ?').get(messageId) });
});

academyRouter.post('/materials', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const b = req.body || {};
  const courseId = Number(b.course_id || 0);
  const lectureId = b.lecture_id ? Number(b.lecture_id) : null;
  const titleAr = String(b.title_ar || '').trim();
  const fileUrl = String(b.file_url || '').trim();
  if (!courseId || !titleAr || !fileUrl) {
    res.status(400).json({ error: 'يرجى تحديد الدورة وعنوان المادة وملف المرفق' });
    return;
  }
  const isAdmin = hasAcademyAdminPerm(req.user);
  const instructor = getInstructorRecordByUserId(req.user!.userId);
  if (!isAdmin && (!instructor || !isInstructorAssignedToCourse(instructor.id, courseId))) {
    res.status(403).json({ error: 'غير مصرح برفع مواد لهذه الدورة' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO academy_lecture_materials (lecture_id, course_id, title_ar, description_ar, file_url, file_name, file_type, file_size, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      lectureId,
      courseId,
      titleAr,
      String(b.description_ar || '').trim(),
      fileUrl,
      String(b.file_name || '').trim(),
      String(b.file_type || '').trim(),
      Number(b.file_size || 0),
      req.user!.name
    );
  broadcastLiveSync('academy');
  res.status(201).json(db.prepare('SELECT * FROM academy_lecture_materials WHERE id = ?').get(Number(info.lastInsertRowid)));
});

academyRouter.delete('/materials/:id', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const mat = db.prepare('SELECT * FROM academy_lecture_materials WHERE id = ?').get(id) as any;
  if (!mat) {
    res.status(404).json({ error: 'المادة غير موجودة' });
    return;
  }
  const isAdmin = hasAcademyAdminPerm(req.user);
  const instructor = getInstructorRecordByUserId(req.user!.userId);
  if (!isAdmin && (!instructor || !isInstructorAssignedToCourse(instructor.id, mat.course_id))) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  db.prepare('DELETE FROM academy_lecture_materials WHERE id = ?').run(id);
  res.json({ success: true });
});

// ==================== ADMIN ACADEMY MANAGEMENT ====================
academyRouter.get('/admin/overview', requireAuth, requireAcademyAdmin, (_req: AuthedRequest, res: Response) => {
  const liveCounts = getLiveRoomParticipantCounts();
  const courses = db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status IN ('active', 'completed')) as enrolled_count,
              (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id) as lectures_count,
              (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id AND l.status = 'live') as live_count
       FROM trainings t
       WHERE COALESCE(t.is_archived, 0) = 0
       ORDER BY t.created_at DESC`
    )
    .all();

  const instructors = db
    .prepare(
      `SELECT i.*,
              (SELECT COUNT(*) FROM academy_lectures l WHERE l.instructor_id = i.id) as lectures_count,
              (SELECT GROUP_CONCAT(t.title_ar, ' | ')
               FROM lms_course_instructors ci JOIN trainings t ON t.id = ci.course_id
               WHERE ci.instructor_id = i.id) as assigned_courses
       FROM lms_instructors i
       ORDER BY i.created_at DESC`
    )
    .all();

  const trainees = db
    .prepare(
      `SELECT tr.*, m.member_number,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.trainee_id = tr.id) as enrollments_count,
              (SELECT COUNT(*) FROM academy_attendance_logs a WHERE a.trainee_id = tr.id AND a.attendance_status = 'present') as live_present_count
       FROM lms_trainees tr
       LEFT JOIN members m ON m.id = tr.member_id
       ORDER BY tr.created_at DESC`
    )
    .all();

  const lectures = (
    db
      .prepare(
        `SELECT l.*, t.title_ar as course_title,
                COALESCE(i.full_name, t.trainer_name, 'غير محدد') as instructor_name,
                (SELECT COUNT(*) FROM academy_attendance_logs a WHERE a.lecture_id = l.id) as attendance_count,
                (SELECT COUNT(*) FROM academy_lecture_messages m WHERE m.lecture_id = l.id AND m.message_type = 'question') as questions_count
         FROM academy_lectures l
         JOIN trainings t ON t.id = l.course_id
         LEFT JOIN lms_instructors i ON i.id = COALESCE(l.instructor_id, t.instructor_id)
         ORDER BY CASE WHEN l.status = 'live' THEN 0 WHEN l.status = 'scheduled' THEN 1 ELSE 2 END,
                  COALESCE(NULLIF(l.scheduled_start, ''), l.created_at) DESC`
      )
      .all() as any[]
  ).map((l) => ({ ...l, active_participants: liveCounts[l.id] || 0 }));

  const materials = db
    .prepare(
      `SELECT m.*, t.title_ar as course_title, l.title_ar as lecture_title
       FROM academy_lecture_materials m
       JOIN trainings t ON t.id = m.course_id
       LEFT JOIN academy_lectures l ON l.id = m.lecture_id
       ORDER BY m.created_at DESC`
    )
    .all();

  const certificates = db
    .prepare(
      `SELECT c.*, t.title_ar as linked_course_title
       FROM certificates c
       LEFT JOIN trainings t ON t.id = c.training_id
       ORDER BY c.issue_date DESC, c.id DESC LIMIT 200`
    )
    .all();

  const attendanceLogs = db
    .prepare(
      `SELECT a.*, l.title_ar as lecture_title, l.scheduled_start, t.title_ar as course_title, u.email as participant_email
       FROM academy_attendance_logs a
       JOIN academy_lectures l ON l.id = a.lecture_id
       JOIN trainings t ON t.id = a.course_id
       LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.id DESC LIMIT 300`
    )
    .all();

  const stats = {
    coursesCount: courses.length,
    instructorsCount: instructors.length,
    traineesCount: trainees.length,
    lecturesCount: lectures.length,
    liveNowCount: lectures.filter((l) => l.status === 'live').length,
    attendanceCount: attendanceLogs.length,
    materialsCount: materials.length,
    certificatesCount: certificates.length
  };

  res.json({ stats, courses, instructors, trainees, lectures, materials, certificates, attendanceLogs });
});

academyRouter.get('/admin/attendance/export.xlsx', requireAuth, requireAcademyAdmin, async (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.query.courseId || 0);
  const lectureId = Number(req.query.lectureId || 0);
  const filters: string[] = [];
  const params: any[] = [];
  if (courseId) {
    filters.push('a.course_id = ?');
    params.push(courseId);
  }
  if (lectureId) {
    filters.push('a.lecture_id = ?');
    params.push(lectureId);
  }
  const whereSql = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT a.*, l.title_ar as lecture_title, t.title_ar as course_title, u.email as participant_email
       FROM academy_attendance_logs a
       JOIN academy_lectures l ON l.id = a.lecture_id
       JOIN trainings t ON t.id = a.course_id
       LEFT JOIN users u ON u.id = a.user_id
       ${whereSql}
       ORDER BY a.id DESC`
    )
    .all(...params) as any[];

  const wb = new ExcelJS.Workbook();
  wb.creator = 'مبادرة جيل رقمي آمن';
  const ws = wb.addWorksheet('سجل الحضور', { views: [{ rightToLeft: true }] });
  ws.columns = [
    { header: 'الرقم التعريفي', key: 'identifier', width: 18 },
    { header: 'اسم المشارك', key: 'name', width: 28 },
    { header: 'الدور', key: 'role', width: 14 },
    { header: 'البريد الإلكتروني', key: 'email', width: 28 },
    { header: 'الدورة التدريبية', key: 'course', width: 30 },
    { header: 'المحاضرة', key: 'lecture', width: 30 },
    { header: 'وقت الدخول', key: 'joined_at', width: 22 },
    { header: 'وقت الخروج', key: 'left_at', width: 22 },
    { header: 'المدة (بالدقائق)', key: 'minutes', width: 16 },
    { header: 'حالة الحضور', key: 'status', width: 16 }
  ];

  const roleLabels: Record<string, string> = { trainee: 'متدرب', instructor: 'محاضر', admin: 'إدارة' };
  const statusLabels: Record<string, string> = {
    present: 'حاضر',
    partial: 'حضور جزئي',
    late: 'متأخر',
    excused: 'بعذر',
    absent: 'غائب'
  };

  for (const r of rows) {
    ws.addRow({
      identifier: r.participant_identifier || '-',
      name: r.participant_name || '',
      role: roleLabels[r.participant_role] || r.participant_role,
      email: r.participant_email || '',
      course: r.course_title || '',
      lecture: r.lecture_title || '',
      joined_at: r.joined_at || '',
      left_at: r.left_at || 'ما زال متصلًا / قيد التسجيل',
      minutes: Math.max(1, Math.round(Number(r.duration_seconds || 0) / 60)),
      status: statusLabels[r.attendance_status] || r.attendance_status
    });
  }
  ws.getRow(1).font = { bold: true };

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="academy-attendance-${Date.now()}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
});

academyRouter.patch('/admin/instructors/:id/permissions', requireAuth, requireAcademyAdmin, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM lms_instructors WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'المحاضر غير موجود' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE lms_instructors
     SET can_manage_content = ?,
         can_manage_exams = ?,
         can_grade = ?,
         can_manage_attendance = ?,
         can_host_live = ?,
         can_allow_screenshare = ?,
         is_active = ?
     WHERE id = ?`
  ).run(
    b.can_manage_content !== undefined ? (b.can_manage_content ? 1 : 0) : existing.can_manage_content,
    b.can_manage_exams !== undefined ? (b.can_manage_exams ? 1 : 0) : existing.can_manage_exams,
    b.can_grade !== undefined ? (b.can_grade ? 1 : 0) : existing.can_grade,
    b.can_manage_attendance !== undefined ? (b.can_manage_attendance ? 1 : 0) : existing.can_manage_attendance,
    b.can_host_live !== undefined ? (b.can_host_live ? 1 : 0) : existing.can_host_live ?? 1,
    b.can_allow_screenshare !== undefined ? (b.can_allow_screenshare ? 1 : 0) : existing.can_allow_screenshare ?? 1,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  logAudit(req, 'update_instructor_permissions', 'lms_instructor', id, b);
  res.json(db.prepare('SELECT * FROM lms_instructors WHERE id = ?').get(id));
});

academyRouter.delete('/admin/lectures/:id', requireAuth, requireAcademyAdmin, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'المحاضرة غير موجودة' });
    return;
  }
  // Safe soft cancellation if lecture already has attendance or archived messages, otherwise clean cancel/archive
  const attCount = Number((db.prepare('SELECT COUNT(*) as c FROM academy_attendance_logs WHERE lecture_id = ?').get(id) as any)?.c || 0);
  const msgCount = Number((db.prepare('SELECT COUNT(*) as c FROM academy_lecture_messages WHERE lecture_id = ?').get(id) as any)?.c || 0);
  if (attCount > 0 || msgCount > 0) {
    db.prepare("UPDATE academy_lectures SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(id);
    notifyRoomEnded(id, req.user!.name);
    res.json({ success: true, cancelled: true, message: 'تم إلغاء المحاضرة مع الحفاظ على سجل الحضور وأرشيف التعليقات التاريخي.' });
    return;
  }
  db.prepare('DELETE FROM academy_lectures WHERE id = ?').run(id);
  logAudit(req, 'delete_academy_lecture', 'academy_lecture', id, { title_ar: existing.title_ar });
  res.json({ success: true });
});

// ==================== MEMBER PORTAL «أكاديميتي» & STRICT MEMBER REGISTRATION ====================
academyRouter.get('/member/my-academy', requireAuth, (req: AuthedRequest, res: Response) => {
  const { member, isActiveMember } = getActiveMemberForUser(req.user!.userId, req.user!.email);
  const trainee = ensureTraineeForUser(req.user!.userId);
  const liveCounts = getLiveRoomParticipantCounts();
  const isHost = hasAcademyAdminPerm(req.user) || Boolean(getInstructorRecordByUserId(req.user!.userId));

  const enrollments = trainee
    ? (db
        .prepare(
          `SELECT e.*,
                  t.title_ar, t.title_en, t.track, t.trainer_name, t.hours, t.days_count,
                  t.program_type, t.program_status, t.cover_image, t.delivery_mode,
                  t.start_date, t.end_date, t.registration_status, t.min_attendance_percent,
                  t.organizer_ar,
                  (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id) as lectures_count,
                  (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id AND l.status = 'live') as live_lectures_count
           FROM lms_enrollments e
           JOIN trainings t ON t.id = e.course_id
           WHERE e.trainee_id = ? AND COALESCE(t.is_archived, 0) = 0
           ORDER BY e.enrolled_at DESC`
        )
        .all(trainee.id) as any[])
    : [];

  const enrolledCourseIds = enrollments.map((e) => Number(e.course_id));

  const myApplications = db
    .prepare(
      `SELECT r.*, t.title_ar as course_title, t.program_type, t.days_count, t.start_date, t.end_date, t.cover_image, t.delivery_mode
       FROM training_registrations r
       JOIN trainings t ON t.id = r.training_id
       WHERE r.user_id = ?
          OR (? IS NOT NULL AND r.member_id = ?)
          OR (? != '' AND lower(r.email) = lower(?))
       ORDER BY r.id DESC`
    )
    .all(req.user!.userId, member?.id ?? null, member?.id ?? null, req.user!.email || '', req.user!.email || '') as any[];

  const appByCourse = new Map<number, any>();
  for (const appRow of myApplications) {
    if (!appByCourse.has(Number(appRow.training_id))) {
      appByCourse.set(Number(appRow.training_id), appRow);
    }
  }

  const allDays = db.prepare('SELECT * FROM academy_program_days ORDER BY day_number ASC, id ASC').all() as any[];
  const daysByCourse = new Map<number, any[]>();
  for (const d of allDays) {
    const cid = Number(d.course_id);
    if (!daysByCourse.has(cid)) daysByCourse.set(cid, []);
    daysByCourse.get(cid)!.push(d);
  }

  const availablePrograms = (
    db
      .prepare(
        `SELECT t.*,
                (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status IN ('active', 'completed')) as enrolled_count,
                (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id) as lectures_count
         FROM trainings t
         WHERE COALESCE(t.is_archived, 0) = 0 AND COALESCE(t.is_published, 1) = 1
         ORDER BY t.id DESC`
      )
      .all() as any[]
  ).map((p) => {
    const reg = appByCourse.get(Number(p.id)) || null;
    return {
      ...p,
      program_type_label: PROGRAM_TYPE_LABELS[p.program_type || 'course'] || 'برنامج تدريبي',
      days: daysByCourse.get(Number(p.id)) || [],
      my_registration: reg,
      is_enrolled: enrolledCourseIds.includes(Number(p.id))
    };
  });

  const lectures = queryAuthorizedLecturesForUser(req.user!, enrolledCourseIds, 't.program_type, t.days_count');

  let materials: any[] = [];
  if (enrolledCourseIds.length > 0 || isHost) {
    materials = db
      .prepare(
        `SELECT m.*, t.title_ar as course_title, l.title_ar as lecture_title
         FROM academy_lecture_materials m
         JOIN trainings t ON t.id = m.course_id
         LEFT JOIN academy_lectures l ON l.id = m.lecture_id
         ${isHost ? '' : `WHERE m.course_id IN (${enrolledCourseIds.map(() => '?').join(',')})`}
         ORDER BY m.created_at DESC`
      )
      .all(...(isHost ? [] : enrolledCourseIds)) as any[];
  }

  const attendanceLogs = db
    .prepare(
      `SELECT a.*, l.title_ar as lecture_title, l.day_number, l.scheduled_start, t.title_ar as course_title, t.program_type
       FROM academy_attendance_logs a
       JOIN academy_lectures l ON l.id = a.lecture_id
       JOIN trainings t ON t.id = a.course_id
       WHERE a.user_id = ?
       ORDER BY a.id DESC LIMIT 150`
    )
    .all(req.user!.userId) as any[];

  const certificates = db
    .prepare(
      `SELECT c.*,
              COALESCE(NULLIF(c.training_title_snapshot, ''), t.title_ar, c.course_title) as training_title_snapshot,
              COALESCE(NULLIF(c.certificate_image_url, ''), t.certificate_image_url, '') as certificate_image_url
       FROM certificates c
       LEFT JOIN trainings t ON t.id = c.training_id
       WHERE c.status = 'valid' AND COALESCE(c.is_published, 1) = 1
         AND (
           (? IS NOT NULL AND c.trainee_id = ?)
           OR (? IS NOT NULL AND c.member_id = ?)
           OR c.user_id = ?
           OR (c.recipient_email != '' AND lower(c.recipient_email) = lower(?))
         )
       ORDER BY c.issue_date DESC, c.id DESC`
    )
    .all(trainee?.id ?? null, trainee?.id ?? null, member?.id ?? null, member?.id ?? null, req.user!.userId, req.user!.email) as any[];

  const eligibilityList = trainee
    ? enrollments
        .map((enr) => {
          const ev = evaluateCertificateEligibility(Number(enr.course_id), Number(trainee.id));
          if (!ev) return null;
          return {
            course_id: enr.course_id,
            course_title: enr.title_ar,
            program_type: enr.program_type,
            days_count: enr.days_count,
            eligible: ev.eligible,
            alreadyIssued: ev.alreadyIssued,
            existingCertificateNumber: ev.existingCertificate?.certificate_number || null,
            programEnded: ev.programEnded,
            attendanceOk: ev.attendanceOk,
            examsOk: ev.examsOk,
            actualAttendance: ev.actualAttendance,
            minAttendance: ev.minAttendance,
            reasons: ev.reasons
          };
        })
        .filter(Boolean)
    : [];

  res.json({
    member,
    isActiveMember,
    isHost,
    trainee,
    availablePrograms,
    myApplications,
    enrollments: enrollments.map((e) => ({
      ...e,
      program_type_label: PROGRAM_TYPE_LABELS[e.program_type || 'course'] || 'برنامج تدريبي',
      days: daysByCourse.get(Number(e.course_id)) || []
    })),
    liveLectures: lectures.filter((l) => l.status === 'live'),
    upcomingLectures: lectures.filter((l) => l.status === 'scheduled'),
    pastLectures: lectures.filter((l) => l.status === 'ended'),
    materials,
    attendanceLogs,
    eligibilityList,
    certificates
  });
});

academyRouter.get('/programs/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const course = db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM lms_enrollments e WHERE e.course_id = t.id AND e.status IN ('active', 'completed')) as enrolled_count,
              (SELECT COUNT(*) FROM academy_lectures l WHERE l.course_id = t.id) as lectures_count
       FROM trainings t
       WHERE t.id = ? AND COALESCE(t.is_archived, 0) = 0 AND COALESCE(t.is_published, 1) = 1`
    )
    .get(id) as any;
  if (!course) {
    res.status(404).json({ error: 'البرنامج التدريبي غير موجود' });
    return;
  }

  const days = db.prepare('SELECT * FROM academy_program_days WHERE course_id = ? ORDER BY day_number ASC, id ASC').all(id);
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

  // Check optional auth session to reveal member eligibility / enrollment status
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : undefined;
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  const verified = verifySession(bearer || cookieToken);
  const authedUser = verified?.userId ? getFreshUserSession(verified.userId) : null;

  let memberContext: any = null;
  if (authedUser) {
    const { member, isActiveMember } = getActiveMemberForUser(authedUser.userId, authedUser.email);
    const trainee = db.prepare('SELECT * FROM lms_trainees WHERE user_id = ?').get(authedUser.userId) as any;
    const enrollment = trainee
      ? db.prepare('SELECT * FROM lms_enrollments WHERE course_id = ? AND trainee_id = ?').get(id, trainee.id)
      : null;
    const registration = db
      .prepare(
        `SELECT * FROM training_registrations
         WHERE training_id = ?
           AND (user_id = ? OR (? IS NOT NULL AND member_id = ?) OR lower(email) = lower(?))
         ORDER BY id DESC LIMIT 1`
      )
      .get(id, authedUser.userId, member?.id ?? null, member?.id ?? null, authedUser.email);
    memberContext = {
      isAuthenticated: true,
      isActiveMember,
      member: member ? { id: member.id, full_name: member.full_name, member_number: member.member_number, status: member.status } : null,
      registration: registration || null,
      enrollment: enrollment || null
    };
  }

  res.json({
    program: {
      ...course,
      meeting_url: '',
      program_type_label: PROGRAM_TYPE_LABELS[course.program_type || 'course'] || 'برنامج تدريبي'
    },
    days,
    lectures,
    memberContext
  });
});

academyRouter.post('/programs/:id/register', requireAuth, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const course = db
    .prepare('SELECT * FROM trainings WHERE id = ? AND COALESCE(is_archived, 0) = 0 AND COALESCE(is_published, 1) = 1')
    .get(courseId) as any;

  if (!course) {
    res.status(404).json({ error: 'البرنامج التدريبي غير موجود أو غير متاح حاليًا' });
    return;
  }

  const { member, isActiveMember } = getActiveMemberForUser(req.user!.userId, req.user!.email);
  if (!isActiveMember || !member) {
    res.status(403).json({
      error: 'التسجيل في البرامج والدورات والمعسكرات التدريبية متاح لأعضاء مبادرة جيل رقمي آمن المعتمدين ذوي العضوية النشطة فقط.',
      requiresActiveMembership: true
    });
    return;
  }

  if (course.registration_status === 'closed' || course.registration_status === 'completed' || course.program_status === 'completed') {
    res.status(400).json({ error: 'تم إغلاق باب التسجيل لهذا البرنامج التدريبي' });
    return;
  }

  if (course.registration_deadline) {
    const dl = new Date(`${String(course.registration_deadline).slice(0, 10)}T23:59:59`);
    if (!Number.isNaN(dl.getTime()) && Date.now() > dl.getTime()) {
      res.status(400).json({ error: 'انتهى آخر موعد للتسجيل في هذا البرنامج' });
      return;
    }
  }

  const enrolledCount = Number(
    (db.prepare("SELECT COUNT(*) as c FROM lms_enrollments WHERE course_id = ? AND status IN ('active', 'completed')").get(courseId) as any)?.c || 0
  );
  if (Number(course.seats_total || 0) > 0 && enrolledCount >= Number(course.seats_total)) {
    res.status(400).json({ error: 'اكتمل العدد المحدد للمقاعد في هذا البرنامج التدريبي' });
    return;
  }

  const trainee = ensureTraineeForUser(req.user!.userId);
  if (trainee) {
    const alreadyEnrolled = db
      .prepare("SELECT id FROM lms_enrollments WHERE course_id = ? AND trainee_id = ? AND status IN ('active', 'completed')")
      .get(courseId, trainee.id);
    if (alreadyEnrolled) {
      res.status(409).json({ error: 'أنت مقيد بالفعل في هذا البرنامج التدريبي' });
      return;
    }
  }

  const duplicateReg = db
    .prepare(
      `SELECT id, application_number, status
       FROM training_registrations
       WHERE training_id = ?
         AND status NOT IN ('rejected', 'withdrawn')
         AND (user_id = ? OR member_id = ? OR lower(email) = lower(?))
       ORDER BY id DESC LIMIT 1`
    )
    .get(courseId, req.user!.userId, member.id, member.email || req.user!.email) as any;

  if (duplicateReg) {
    res.status(409).json({
      error: `لديك طلب تسجيل مسجل بالفعل في هذا البرنامج (${duplicateReg.application_number || duplicateReg.id}) وحالته: ${duplicateReg.status}`,
      registration: duplicateReg
    });
    return;
  }

  const appNumber = `TRN-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const motivation = String(req.body?.motivation || '').trim();
  const experiences = String(req.body?.experiences || '').trim();

  const info = db
    .prepare(
      `INSERT INTO training_registrations (
         training_id, application_number, user_id, trainee_id, member_id, program_type_snapshot,
         full_name, email, phone, whatsapp, national_id, gender, birth_date, governorate,
         qualification, specialization, experiences, motivation, member_number, agreed_terms, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending')`
    )
    .run(
      courseId,
      appNumber,
      req.user!.userId,
      trainee?.id || null,
      member.id,
      course.program_type || 'course',
      member.full_name,
      member.email || req.user!.email,
      member.phone || '',
      member.whatsapp || member.phone || '',
      member.national_id_number || '',
      member.gender || '',
      member.birth_date || '',
      member.governorate || '',
      member.qualification || '',
      member.major || '',
      experiences,
      motivation,
      member.member_number || ''
    );

  const regId = Number(info.lastInsertRowid);
  db.prepare(
    `INSERT INTO lms_application_logs (registration_id, old_status, new_status, note, actor_email)
     VALUES (?, '', 'pending', 'تم تقديم طلب التحاق من عضو معتمد قيد المراجعة', ?)`
  ).run(regId, req.user!.email);

  pushLmsNotification({
    userId: req.user!.userId,
    targetEmail: member.email || req.user!.email,
    courseId,
    titleAr: `تم استلام طلب التسجيل: ${course.title_ar}`,
    messageAr: `رقم الطلب ${appNumber} — الطلب الآن قيد المراجعة من إدارة التدريب.`,
    category: 'registration',
    actionUrl: '/member/academy'
  });

  broadcastLiveSync('academy');
  res.status(201).json({
    success: true,
    registration: db.prepare('SELECT * FROM training_registrations WHERE id = ?').get(regId),
    message: 'تم إرسال طلب التحاقك بنجاح وحالته الآن (قيد المراجعة).'
  });
});

// ==================== ADMIN REGISTRATIONS REVIEW ====================
academyRouter.get('/admin/registrations', requireAuth, requireAcademyAdmin, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.query.courseId || 0);
  const status = String(req.query.status || '').trim();
  const where: string[] = [];
  const params: any[] = [];
  if (courseId) {
    where.push('r.training_id = ?');
    params.push(courseId);
  }
  if (status && status !== 'all') {
    where.push('r.status = ?');
    params.push(status);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT r.*,
              t.title_ar as course_title, t.program_type, t.days_count,
              m.member_number as verified_member_number, m.status as member_status
       FROM training_registrations r
       JOIN trainings t ON t.id = r.training_id
       LEFT JOIN members m ON m.id = r.member_id
       ${whereSql}
       ORDER BY r.id DESC LIMIT 300`
    )
    .all(...params);
  res.json(rows);
});

academyRouter.patch('/admin/registrations/:id', requireAuth, requireAcademyAdmin, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const reg = db.prepare('SELECT * FROM training_registrations WHERE id = ?').get(id) as any;
  if (!reg) {
    res.status(404).json({ error: 'طلب التسجيل غير موجود' });
    return;
  }
  const nextStatus = String(req.body?.status || '').trim();
  const allowed = new Set(['pending', 'under_review', 'accepted', 'rejected', 'completed', 'withdrawn']);
  if (!allowed.has(nextStatus)) {
    res.status(400).json({ error: 'حالة غير صالحة' });
    return;
  }
  const notes = String(req.body?.admin_notes ?? req.body?.rejection_reason ?? '').trim();

  db.prepare(
    `UPDATE training_registrations
     SET status = ?,
         admin_notes = COALESCE(NULLIF(?, ''), admin_notes),
         rejection_reason = CASE WHEN ? = 'rejected' THEN ? ELSE rejection_reason END,
         reviewed_by = ?,
         reviewed_at = datetime('now'),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextStatus, notes, nextStatus, notes, req.user!.email, id);

  db.prepare(
    `INSERT INTO lms_application_logs (registration_id, old_status, new_status, note, actor_email)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, reg.status, nextStatus, notes || `تم تحديث حالة الطلب إلى ${nextStatus}`, req.user!.email);

  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(reg.training_id) as any;

  if (nextStatus === 'accepted' || nextStatus === 'completed') {
    let userId = reg.user_id ? Number(reg.user_id) : null;
    if (!userId && reg.member_id) {
      const m = db.prepare('SELECT user_id FROM members WHERE id = ?').get(reg.member_id) as any;
      if (m?.user_id) userId = Number(m.user_id);
    }
    const trainee = userId
      ? ensureTraineeForUser(userId)
      : (db.prepare('SELECT * FROM lms_trainees WHERE id = ? OR lower(email) = lower(?) LIMIT 1').get(reg.trainee_id || -1, reg.email) as any);

    if (trainee) {
      const enrStatus = nextStatus === 'completed' ? 'completed' : 'active';
      db.prepare(
        `INSERT INTO lms_enrollments (course_id, trainee_id, user_id, registration_id, status)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(course_id, trainee_id) DO UPDATE SET
           status = excluded.status,
           registration_id = COALESCE(lms_enrollments.registration_id, excluded.registration_id)`
      ).run(reg.training_id, trainee.id, userId || trainee.user_id || null, id, enrStatus);
      db.prepare('UPDATE training_registrations SET trainee_id = ? WHERE id = ?').run(trainee.id, id);
    }
    pushLmsNotification({
      userId,
      targetEmail: reg.email,
      courseId: reg.training_id,
      titleAr: `تم قبول تسجيلك في: ${course?.title_ar || 'البرنامج التدريبي'}`,
      messageAr: 'يمكنك الآن متابعة المحاضرات المباشرة والمرفقات من تبويب «أكاديميتي».',
      category: 'registration',
      actionUrl: '/member/academy'
    });
  } else if (nextStatus === 'rejected') {
    pushLmsNotification({
      userId: reg.user_id || null,
      targetEmail: reg.email,
      courseId: reg.training_id,
      titleAr: `تحديث بخصوص طلبك في: ${course?.title_ar || 'البرنامج التدريبي'}`,
      messageAr: notes || 'تعذر قبول الطلب في هذه الدورة حاليًا.',
      category: 'registration',
      actionUrl: '/member/academy'
    });
  }

  // Keep seats_taken accurate
  const cnt = Number(
    (db.prepare("SELECT COUNT(*) as c FROM lms_enrollments WHERE course_id = ? AND status IN ('active', 'completed')").get(reg.training_id) as any)?.c || 0
  );
  db.prepare('UPDATE trainings SET seats_taken = ? WHERE id = ?').run(cnt, reg.training_id);

  logAudit(req, 'review_training_registration', 'training_registration', id, { status: nextStatus });
  broadcastLiveSync('academy');
  res.json(db.prepare('SELECT * FROM training_registrations WHERE id = ?').get(id));
});

// ==================== PROGRAM DAILY SCHEDULES ====================
academyRouter.get('/admin/programs/:id/days', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const days = db.prepare('SELECT * FROM academy_program_days WHERE course_id = ? ORDER BY day_number ASC, id ASC').all(courseId);
  res.json(days);
});

academyRouter.post('/admin/programs/:id/days', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(courseId) as any;
  if (!course) {
    res.status(404).json({ error: 'البرنامج غير موجود' });
    return;
  }
  const b = req.body || {};
  const titleAr = String(b.title_ar || '').trim();
  if (!titleAr) {
    res.status(400).json({ error: 'عنوان اليوم التدريبي مطلوب' });
    return;
  }
  const dayNumber = Math.max(1, Number(b.day_number || 1));
  const info = db
    .prepare(
      `INSERT INTO academy_program_days (course_id, day_number, day_date, title_ar, description_ar)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(courseId, dayNumber, String(b.day_date || '').trim(), titleAr, String(b.description_ar || '').trim());

  const maxDayRow = db.prepare('SELECT MAX(day_number) as mx FROM academy_program_days WHERE course_id = ?').get(courseId) as { mx: number };
  if (maxDayRow?.mx && maxDayRow.mx > Number(course.days_count || 1)) {
    db.prepare('UPDATE trainings SET days_count = ? WHERE id = ?').run(maxDayRow.mx, courseId);
  }
  res.status(201).json(db.prepare('SELECT * FROM academy_program_days WHERE id = ?').get(Number(info.lastInsertRowid)));
});

academyRouter.delete('/admin/days/:dayId', requireAuth, requireAcademyHost, (req: AuthedRequest, res: Response) => {
  const dayId = Number(req.params.dayId);
  db.prepare('DELETE FROM academy_program_days WHERE id = ?').run(dayId);
  res.json({ success: true });
});

// ==================== COMMENTS & Q&A PERMANENT ARCHIVE + EXCEL EXPORT ====================
function queryArchivedComments(query: Record<string, any>) {
  const filters: string[] = [];
  const params: any[] = [];

  const courseId = Number(query.courseId || 0);
  const lectureId = Number(query.lectureId || 0);
  const programType = String(query.programType || '').trim();
  const searchName = String(query.searchName || '').trim();
  const searchIdentifier = String(query.searchIdentifier || '').trim();
  const dateFrom = String(query.dateFrom || '').trim();
  const dateTo = String(query.dateTo || '').trim();
  const status = String(query.status || '').trim();
  const messageType = String(query.messageType || '').trim();

  if (courseId) {
    filters.push('COALESCE(m.course_id, l.course_id) = ?');
    params.push(courseId);
  }
  if (lectureId) {
    filters.push('m.lecture_id = ?');
    params.push(lectureId);
  }
  if (programType && programType !== 'all') {
    filters.push("COALESCE(t.program_type, 'course') = ?");
    params.push(programType);
  }
  if (searchName) {
    filters.push('lower(m.sender_name) LIKE lower(?)');
    params.push(`%${searchName}%`);
  }
  if (searchIdentifier) {
    filters.push("lower(COALESCE(m.participant_identifier, '')) LIKE lower(?)");
    params.push(`%${searchIdentifier}%`);
  }
  if (dateFrom) {
    filters.push("COALESCE(NULLIF(m.sent_date, ''), substr(m.created_at, 1, 10)) >= ?");
    params.push(dateFrom);
  }
  if (dateTo) {
    filters.push("COALESCE(NULLIF(m.sent_date, ''), substr(m.created_at, 1, 10)) <= ?");
    params.push(dateTo);
  }
  if (status && status !== 'all') {
    if (status === 'deleted') {
      filters.push('COALESCE(m.is_deleted, 0) = 1');
    } else if (status === 'answered') {
      filters.push("COALESCE(m.is_deleted, 0) = 0 AND (m.is_answered = 1 OR m.status = 'answered')");
    } else if (status === 'published') {
      filters.push("COALESCE(m.is_deleted, 0) = 0 AND COALESCE(m.is_answered, 0) = 0");
    }
  }
  if (messageType && messageType !== 'all') {
    if (messageType === 'question') {
      filters.push("m.message_type = 'question'");
    } else {
      filters.push("m.message_type != 'question'");
    }
  }

  const whereSql = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
  return db
    .prepare(
      `SELECT m.*,
              l.title_ar as lecture_title,
              COALESCE(m.course_id, l.course_id) as resolved_course_id,
              t.title_ar as course_title,
              COALESCE(t.program_type, 'course') as program_type,
              COALESCE(i.full_name, t.trainer_name, 'غير محدد') as instructor_name,
              COALESCE(NULLIF(m.sent_date, ''), substr(m.created_at, 1, 10)) as resolved_sent_date,
              COALESCE(NULLIF(m.sent_time, ''), NULLIF(substr(m.created_at, 12, 8), ''), '00:00:00') as resolved_sent_time
       FROM academy_lecture_messages m
       JOIN academy_lectures l ON l.id = m.lecture_id
       JOIN trainings t ON t.id = COALESCE(m.course_id, l.course_id)
       LEFT JOIN lms_instructors i ON i.id = COALESCE(l.instructor_id, t.instructor_id)
       ${whereSql}
       ORDER BY m.id DESC LIMIT 1000`
    )
    .all(...params) as any[];
}

academyRouter.get('/admin/comments', requireAuth, requireAcademyAdmin, (req: AuthedRequest, res: Response) => {
  const rows = queryArchivedComments(req.query);
  res.json(rows);
});

academyRouter.get('/admin/comments/export.xlsx', requireAuth, requireAcademyAdmin, async (req: AuthedRequest, res: Response) => {
  const rows = queryArchivedComments(req.query);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'مبادرة جيل رقمي آمن';
  const ws = wb.addWorksheet('أرشيف الأسئلة والتعليقات', { views: [{ rightToLeft: true }] });

  ws.columns = [
    { header: 'الرقم التسلسلي', key: 'serial', width: 14 },
    { header: 'اسم العضو', key: 'sender_name', width: 26 },
    { header: 'الرقم التعريفي', key: 'participant_identifier', width: 18 },
    { header: 'اسم التدريب', key: 'course_title', width: 28 },
    { header: 'اسم المحاضرة', key: 'lecture_title', width: 28 },
    { header: 'نص السؤال أو التعليق كاملًا', key: 'body', width: 48 },
    { header: 'نوع المشاركة', key: 'message_type', width: 16 },
    { header: 'الرد المرتبط بها إن وجد', key: 'answer_text', width: 38 },
    { header: 'تاريخ الإرسال', key: 'sent_date', width: 16 },
    { header: 'وقت الإرسال', key: 'sent_time', width: 14 },
    { header: 'اسم المحاضر', key: 'instructor_name', width: 24 },
    { header: 'حالة المشاركة', key: 'status_label', width: 18 }
  ];

  rows.forEach((r, idx) => {
    const statusLabel =
      Number(r.is_deleted) === 1 || r.status === 'deleted'
        ? 'محذوف من الإدارة'
        : Number(r.is_answered) === 1 || r.status === 'answered'
          ? 'تمت الإجابة'
          : 'منشور';

    ws.addRow({
      serial: idx + 1,
      sender_name: r.sender_name || '',
      participant_identifier: r.participant_identifier || '-',
      course_title: r.course_title || '',
      lecture_title: r.lecture_title || '',
      body: r.body || '',
      message_type: r.message_type === 'question' ? 'سؤال' : 'تعليق',
      answer_text: r.answer_text ? `${r.answer_text}${r.answered_by ? ` (${r.answered_by})` : ''}` : '—',
      sent_date: r.resolved_sent_date || '',
      sent_time: r.resolved_sent_time || '',
      instructor_name: r.instructor_name || '',
      status_label: statusLabel
    });
  });

  ws.getRow(1).font = { bold: true };
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="academy-comments-archive-${formatCairoDateTimeParts().date}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
});

// ==================== CERTIFICATE ELIGIBILITY, ISSUANCE & REVOCATION ====================
academyRouter.get('/admin/programs/:id/certificate-eligibility', requireAuth, requireAcademyAdmin, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  const course = db.prepare('SELECT * FROM trainings WHERE id = ?').get(courseId) as any;
  if (!course) {
    res.status(404).json({ error: 'البرنامج التدريبي غير موجود' });
    return;
  }
  const enrollments = db
    .prepare(
      `SELECT e.trainee_id
       FROM lms_enrollments e
       JOIN lms_trainees tr ON tr.id = e.trainee_id
       WHERE e.course_id = ?
       ORDER BY tr.full_name ASC`
    )
    .all(courseId) as Array<{ trainee_id: number }>;

  const list = enrollments
    .map((e) => evaluateCertificateEligibility(courseId, e.trainee_id))
    .filter(Boolean)
    .map((ev) => ({
      trainee_id: ev!.trainee.id,
      trainee_number: ev!.trainee.trainee_number,
      member_number: ev!.trainee.member_number || '',
      full_name: ev!.trainee.full_name,
      email: ev!.trainee.email,
      enrollment_status: ev!.enrollment?.status || '',
      actualAttendance: ev!.actualAttendance,
      minAttendance: ev!.minAttendance,
      programEnded: ev!.programEnded,
      attendanceOk: ev!.attendanceOk,
      examsOk: ev!.examsOk,
      alreadyIssued: ev!.alreadyIssued,
      eligible: ev!.eligible,
      reasons: ev!.reasons,
      existingCertificate: ev!.existingCertificate
    }));

  res.json({ course, list });
});

academyRouter.post('/admin/programs/:id/certificates/issue', requireAuth, requireAcademyAdmin, (req: AuthedRequest, res: Response) => {
  const courseId = Number(req.params.id);
  try {
    const result = issueEligibleCertificatesForProgram({
      courseId,
      traineeIds: Array.isArray(req.body?.trainee_ids) ? req.body.trainee_ids : undefined,
      issueDate: req.body?.issue_date,
      gradeAr: req.body?.grade_ar,
      actorName: req.user!.name
    });
    if (result.created.length === 0 && result.skipped.length > 0) {
      res.status(400).json({
        error: result.skipped[0]?.reasons?.[0] || 'لم يستوفِ المتدربون المحددون شروط استحقاق الشهادة',
        created: [],
        skipped: result.skipped,
        count: 0
      });
      return;
    }
    logAudit(req, 'issue_program_certificates', 'training', courseId, {
      created: result.created.length,
      skipped: result.skipped.length
    });
    broadcastLiveSync('academy');
    res.json({
      success: true,
      created: result.created,
      skipped: result.skipped,
      count: result.created.length
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'تعذر إصدار الشهادات' });
  }
});

academyRouter.post('/admin/certificates/:id/revoke', requireAuth, requireAcademyAdmin, (req: AuthedRequest, res: Response) => {
  const certId = Number(req.params.id);
  const cert = db.prepare('SELECT * FROM certificates WHERE id = ?').get(certId) as any;
  if (!cert) {
    res.status(404).json({ error: 'الشهادة غير موجودة' });
    return;
  }
  const reason = String(req.body?.reason || req.body?.revocation_reason || '').trim();
  if (!reason) {
    res.status(400).json({ error: 'يرجى كتابة سبب إيقاف/سحب الشهادة' });
    return;
  }
  db.prepare(
    `UPDATE certificates
     SET status = 'revoked',
         status_reason = ?,
         revocation_reason = ?,
         revoked_by = ?,
         revoked_at = datetime('now')
     WHERE id = ?`
  ).run(reason, reason, req.user!.email, certId);
  logAudit(req, 'revoke_certificate', 'certificate', certId, { reason, certificate_number: cert.certificate_number });
  broadcastLiveSync('academy');
  res.json(db.prepare('SELECT * FROM certificates WHERE id = ?').get(certId));
});

export default academyRouter;

