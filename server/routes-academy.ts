import { Router, type NextFunction, type Response } from 'express';
import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { db } from './db.ts';
import { type AuthedRequest, logAudit, requireAuth } from './auth.ts';
import { ensureTraineeForUser, pushLmsNotification } from './lms-db.ts';
import { broadcastLiveSync } from './liveSync.ts';
import {
  checkLectureAccess,
  finalizeAllOpenAttendanceForLecture,
  generateRoomCode,
  getInstructorRecordByUserId,
  hasAcademyAdminPerm,
  isInstructorAssignedToCourse,
  recordLectureAttendanceJoin,
  resolveParticipantDisplay,
  syncTraineeCourseAttendancePercent,
  updateLectureAttendanceProgress
} from './academy-db.ts';
import { getLiveRoomParticipantCounts, notifyRoomEnded, notifyRoomPolicyChanged } from './academy-ws.ts';

const academyRouter = Router();

function buildIceServers(): Array<{ urls: string | string[]; username?: string; credential?: string }> {
  const ice: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }
  ];
  const turnUrl = String(process.env.TURN_SERVER_URL || '').trim();
  if (turnUrl) {
    ice.push({
      urls: turnUrl,
      username: process.env.TURN_USERNAME || undefined,
      credential: process.env.TURN_CREDENTIAL || undefined
    });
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

// ==================== PUBLIC / SHARED ICE CONFIG ====================
academyRouter.get('/ice-config', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.json({
    iceServers: buildIceServers(),
    livekitConfigured: Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET)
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

  const liveCounts = getLiveRoomParticipantCounts();

  let lectures: any[] = [];
  if (enrolledCourseIds.length > 0 || hasAcademyAdminPerm(req.user)) {
    const allLectures = db
      .prepare(
        `SELECT l.*,
                t.title_ar as course_title, t.track as course_track, t.cover_image as course_cover,
                COALESCE(i.full_name, t.trainer_name, 'محاضر المبادرة') as instructor_name,
                COALESCE(i.avatar_url, '') as instructor_avatar,
                (SELECT COUNT(*) FROM academy_lecture_materials m WHERE m.lecture_id = l.id OR m.course_id = l.course_id) as materials_count,
                (SELECT COUNT(*) FROM academy_attendance_logs a WHERE a.lecture_id = l.id AND a.user_id = ?) as my_attendance_count
         FROM academy_lectures l
         JOIN trainings t ON t.id = l.course_id
         LEFT JOIN lms_instructors i ON i.id = COALESCE(l.instructor_id, t.instructor_id)
         ${hasAcademyAdminPerm(req.user) ? '' : `WHERE l.course_id IN (${enrolledCourseIds.map(() => '?').join(',')})`}
         ORDER BY CASE WHEN l.status = 'live' THEN 0 WHEN l.status = 'scheduled' THEN 1 ELSE 2 END,
                  COALESCE(NULLIF(l.scheduled_start, ''), l.created_at) ASC`
      )
      .all(...(hasAcademyAdminPerm(req.user) ? [req.user!.userId] : [req.user!.userId, ...enrolledCourseIds])) as any[];

    lectures = allLectures.map((l) => ({
      ...l,
      active_participants: liveCounts[l.id] || 0
    }));
  }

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

  const messages = db
    .prepare('SELECT * FROM academy_lecture_messages WHERE lecture_id = ? ORDER BY id ASC LIMIT 200')
    .all(lectureId);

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

  const info = db
    .prepare(
      `INSERT INTO academy_lectures
       (course_id, instructor_id, created_by_user_id, room_code, title_ar, description_ar, scheduled_start, scheduled_end, duration_minutes, status, allow_trainee_mic, allow_trainee_camera, allow_trainee_screenshare, allow_chat, allow_qa, meeting_provider, external_meeting_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      courseId,
      assignedInstructorId,
      req.user!.userId,
      generateRoomCode(),
      titleAr,
      String(b.description_ar || '').trim(),
      String(b.scheduled_start || '').trim(),
      String(b.scheduled_end || '').trim(),
      Math.max(10, Math.min(480, Number(b.duration_minutes || 60))),
      b.start_immediately ? 'live' : 'scheduled',
      b.allow_trainee_mic === false ? 0 : 1,
      b.allow_trainee_camera === false ? 0 : 1,
      allowScreenshare,
      b.allow_chat === false ? 0 : 1,
      b.allow_qa === false ? 0 : 1,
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

  // Notify enrolled trainees about the scheduled / live lecture
  const enrolledTrainees = db
    .prepare(
      `SELECT t.user_id, t.email FROM lms_enrollments e
       JOIN lms_trainees t ON t.id = e.trainee_id
       WHERE e.course_id = ? AND e.status = 'active'`
    )
    .all(courseId) as Array<{ user_id?: number; email?: string }>;
  for (const tr of enrolledTrainees) {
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

  db.prepare(
    `UPDATE academy_lectures
     SET status = 'live',
         started_at = COALESCE(NULLIF(started_at, ''), datetime('now')),
         started_by_user_id = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(req.user!.userId, id);

  const enrolledTrainees = db
    .prepare(
      `SELECT t.user_id, t.email FROM lms_enrollments e
       JOIN lms_trainees t ON t.id = e.trainee_id
       WHERE e.course_id = ? AND e.status = 'active'`
    )
    .all(access.lecture.course_id) as Array<{ user_id?: number; email?: string }>;
  for (const tr of enrolledTrainees) {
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
    res.status(404).json({ error: 'السؤال غير موجود' });
    return;
  }
  const access = checkLectureAccess(req.user, msg.lecture_id);
  if (!access.allowed || (access.role !== 'admin' && access.role !== 'instructor')) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }
  const answerText = String(req.body?.answer_text || '').trim() || 'تمت الإجابة أثناء المحاضرة';
  db.prepare(
    `UPDATE academy_lecture_messages SET is_answered = 1, answer_text = ?, answered_by = ? WHERE id = ?`
  ).run(answerText, req.user!.name, messageId);
  res.json(db.prepare('SELECT * FROM academy_lecture_messages WHERE id = ?').get(messageId));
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
  // Safe soft cancellation if lecture already has attendance history, otherwise clean cancel/archive
  const attCount = Number((db.prepare('SELECT COUNT(*) as c FROM academy_attendance_logs WHERE lecture_id = ?').get(id) as any)?.c || 0);
  if (attCount > 0) {
    db.prepare("UPDATE academy_lectures SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(id);
    notifyRoomEnded(id, req.user!.name);
    res.json({ success: true, cancelled: true, message: 'تم إلغاء المحاضرة مع الحفاظ على سجل الحضور التاريخي.' });
    return;
  }
  db.prepare('DELETE FROM academy_lectures WHERE id = ?').run(id);
  logAudit(req, 'delete_academy_lecture', 'academy_lecture', id, { title_ar: existing.title_ar });
  res.json({ success: true });
});

export default academyRouter;
