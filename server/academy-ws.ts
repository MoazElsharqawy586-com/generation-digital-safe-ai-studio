import http from 'http';
import crypto from 'crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { getFreshUserSession, SESSION_COOKIE_NAME, verifySession } from './auth.ts';
import { db } from './db.ts';
import {
  checkLectureAccess,
  finalizeAllOpenAttendanceForLecture,
  formatCairoDateTimeParts,
  getLectureMessagesWithAnswers,
  recordLectureAttendanceJoin,
  resolveParticipantDisplay,
  updateLectureAttendanceProgress
} from './academy-db.ts';
import { broadcastLiveSync } from './liveSync.ts';

export interface RoomPeerState {
  peerId: string;
  userId: number;
  name: string;
  identifier: string;
  role: 'admin' | 'instructor' | 'trainee';
  avatar: string;
  micOn: boolean;
  camOn: boolean;
  screenSharing: boolean;
  camStreamId: string;
  screenStreamId: string;
  handRaised: boolean;
  mutedByHost: boolean;
  allowedToSpeakByHost: boolean;
  attendanceLogId: number;
  joinedAt: number;
  ws: WebSocket;
}

const rooms = new Map<number, Map<string, RoomPeerState>>();
const recentMessageGuard = new Map<string, { body: string; ts: number }>();
const ALLOWED_REACTIONS = new Set(['👏', '👍', '❤️', '😂']);

function parseCookiesHeader(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function serializePeer(p: RoomPeerState) {
  return {
    peerId: p.peerId,
    userId: p.userId,
    name: p.name,
    identifier: p.identifier,
    role: p.role,
    avatar: p.avatar,
    micOn: p.micOn,
    camOn: p.camOn,
    screenSharing: p.screenSharing,
    camStreamId: p.camStreamId,
    screenStreamId: p.screenStreamId,
    handRaised: p.handRaised,
    mutedByHost: p.mutedByHost,
    allowedToSpeakByHost: p.allowedToSpeakByHost,
    joinedAt: p.joinedAt
  };
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === ws.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore closed socket race
    }
  }
}

function broadcastToRoom(lectureId: number, payload: unknown, excludePeerId?: string): void {
  const room = rooms.get(lectureId);
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const [pid, peer] of room.entries()) {
    if (excludePeerId && pid === excludePeerId) continue;
    if (peer.ws.readyState === peer.ws.OPEN) {
      try {
        peer.ws.send(serialized);
      } catch {
        // ignore
      }
    }
  }
}

export function getLiveRoomParticipantCounts(): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [lid, peers] of rooms.entries()) {
    out[lid] = peers.size;
  }
  return out;
}

export function notifyRoomPolicyChanged(lectureId: number): void {
  const lecture = db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(lectureId) as any;
  if (!lecture) return;
  broadcastToRoom(lectureId, {
    type: 'room:policy',
    permissions: {
      allow_trainee_mic: Boolean(lecture.allow_trainee_mic),
      allow_trainee_camera: Boolean(lecture.allow_trainee_camera),
      allow_trainee_screenshare: Boolean(lecture.allow_trainee_screenshare),
      allow_chat: Boolean(lecture.allow_chat),
      allow_qa: Boolean(lecture.allow_qa)
    },
    status: lecture.status
  });
}

export function notifyRoomEnded(lectureId: number, endedByName = 'المحاضر'): void {
  finalizeAllOpenAttendanceForLecture(lectureId);
  broadcastToRoom(lectureId, {
    type: 'room:ended',
    endedByName,
    message: 'تم إنهاء المحاضرة المباشرة من قِبل المحاضر/الإدارة وتم حفظ سجل الحضور.'
  });
  const room = rooms.get(lectureId);
  if (room) {
    for (const peer of room.values()) {
      try {
        peer.ws.close(4000, 'Lecture ended');
      } catch {
        // ignore
      }
    }
    rooms.delete(lectureId);
  }
}

export function attachAcademyWebSocketServer(httpServer: http.Server): void {
  const wss = new WebSocketServer({ noServer: true });
  wss.on('error', (err) => {
    console.warn('[academy-ws] server error:', err?.message || err);
  });

  httpServer.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {
      // Prevent unhandled socket error crashes during upgrade
    });
    try {
      const host = request.headers.host || 'localhost:3000';
      const parsedUrl = new URL(request.url || '/', `http://${host}`);
      if (parsedUrl.pathname !== '/ws/academy-room') {
        return;
      }

      const lectureId = Number(parsedUrl.searchParams.get('lectureId') || 0);
      const queryToken = parsedUrl.searchParams.get('token') || '';
      const cookies = parseCookiesHeader(request.headers.cookie);
      const sessionToken = queryToken || cookies[SESSION_COOKIE_NAME];
      const payload = verifySession(sessionToken);
      const user = payload ? getFreshUserSession(payload.userId) : null;

      if (!user || !lectureId) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const access = checkLectureAccess(user, lectureId);
      if (!access.allowed || !access.role || !access.lecture) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, { user, access, lectureId });
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, ctx: { user: any; access: any; lectureId: number }) => {
    ws.on('error', () => {
      // Prevent unhandled WebSocket errors from crashing server
    });

    const { user, access, lectureId } = ctx;
    const role = access.role as 'admin' | 'instructor' | 'trainee';
    const lecture = access.lecture;
    const display = resolveParticipantDisplay(user, role, access);

    if (lecture.status === 'ended' && role === 'trainee') {
      sendJson(ws, { type: 'room:ended', message: 'انتهت هذه المحاضرة بالفعل.' });
      ws.close(4000, 'Ended');
      return;
    }

    // If instructor or admin joins a scheduled lecture, automatically mark it live & notify portal listeners
    if ((role === 'instructor' || role === 'admin') && lecture.status === 'scheduled') {
      db.prepare(
        `UPDATE academy_lectures
         SET status = 'live',
             started_at = COALESCE(NULLIF(started_at, ''), datetime('now')),
             started_by_user_id = COALESCE(started_by_user_id, ?),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(user.userId, lectureId);
      broadcastLiveSync('academy');
    }

    let room = rooms.get(lectureId);
    if (!room) {
      room = new Map<string, RoomPeerState>();
      rooms.set(lectureId, room);
    }

    // Disconnect previous stale socket from the exact same userId in this room (prevents ghost duplicates)
    for (const [oldPid, oldPeer] of room.entries()) {
      if (oldPeer.userId === user.userId) {
        room.delete(oldPid);
        broadcastToRoom(lectureId, { type: 'peer:left', peerId: oldPid, userId: oldPeer.userId });
        try {
          oldPeer.ws.close(4009, 'Replaced by newer session');
        } catch {
          // ignore
        }
      }
    }

    const attLog = recordLectureAttendanceJoin({
      lectureId,
      courseId: lecture.course_id,
      userId: user.userId,
      traineeId: display.traineeId,
      participantName: display.name,
      participantIdentifier: display.identifier,
      participantRole: role
    });

    const peerId = `p_${user.userId}_${crypto.randomBytes(3).toString('hex')}`;
    const peerState: RoomPeerState = {
      peerId,
      userId: user.userId,
      name: display.name,
      identifier: display.identifier,
      role,
      avatar: display.avatar,
      micOn: false,
      camOn: false,
      screenSharing: false,
      camStreamId: '',
      screenStreamId: '',
      handRaised: false,
      mutedByHost: false,
      allowedToSpeakByHost: false,
      attendanceLogId: attLog.id,
      joinedAt: Date.now(),
      ws
    };

    room.set(peerId, peerState);

    const recentMessages = getLectureMessagesWithAnswers(lectureId);
    const freshLecture = db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(lectureId) as any;

    sendJson(ws, {
      type: 'room:init',
      selfPeerId: peerId,
      attendanceLogId: attLog.id,
      peers: Array.from(room.values()).map(serializePeer),
      messages: recentMessages,
      permissions: {
        allow_trainee_mic: Boolean(freshLecture?.allow_trainee_mic),
        allow_trainee_camera: Boolean(freshLecture?.allow_trainee_camera),
        allow_trainee_screenshare: Boolean(freshLecture?.allow_trainee_screenshare),
        allow_chat: Boolean(freshLecture?.allow_chat),
        allow_qa: Boolean(freshLecture?.allow_qa)
      },
      lectureStatus: freshLecture?.status || lecture.status
    });

    broadcastToRoom(lectureId, { type: 'peer:joined', peer: serializePeer(peerState) }, peerId);
    broadcastLiveSync('academy');

    const heartbeatTimer = setInterval(() => {
      try {
        updateLectureAttendanceProgress(peerState.attendanceLogId, false);
        sendJson(ws, { type: 'pong', ts: Date.now() });
      } catch {
        // ignore
      }
    }, 20000);

    ws.on('message', (raw) => {
      let msg: any = null;
      try {
        msg = JSON.parse(String(raw || '{}'));
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;
      const currentLecture = db.prepare('SELECT * FROM academy_lectures WHERE id = ?').get(lectureId) as any;
      if (!currentLecture) return;

      // 1. WebRTC P2P signaling relay inside room (supports offer/answer/ice + renegotiate request)
      if (
        msg.type === 'rtc:offer' ||
        msg.type === 'rtc:answer' ||
        msg.type === 'rtc:ice-candidate' ||
        msg.type === 'rtc:renegotiate'
      ) {
        const target = room?.get(String(msg.targetPeerId || ''));
        if (target) {
          sendJson(target.ws, {
            type: msg.type,
            fromPeerId: peerId,
            sdp: msg.sdp,
            candidate: msg.candidate
          });
        }
        return;
      }

      // 2. Media state & stream IDs sync with server-side policy enforcement
      if (msg.type === 'media:state') {
        const wantMic = Boolean(msg.micOn);
        const wantCam = Boolean(msg.camOn);
        const wantScreen = Boolean(msg.screenSharing);
        const camStreamId = typeof msg.camStreamId === 'string' ? msg.camStreamId.slice(0, 120) : peerState.camStreamId;
        const screenStreamId =
          typeof msg.screenStreamId === 'string' ? msg.screenStreamId.slice(0, 120) : peerState.screenStreamId;

        if (role === 'trainee') {
          const canMic = (Boolean(currentLecture.allow_trainee_mic) || peerState.allowedToSpeakByHost) && !peerState.mutedByHost;
          peerState.micOn = wantMic && canMic;
          peerState.camOn = wantCam && Boolean(currentLecture.allow_trainee_camera);
          peerState.screenSharing = wantScreen && Boolean(currentLecture.allow_trainee_screenshare);
        } else {
          peerState.micOn = wantMic;
          peerState.camOn = wantCam;
          peerState.screenSharing = wantScreen;
        }
        peerState.camStreamId = peerState.camOn ? camStreamId : '';
        peerState.screenStreamId = peerState.screenSharing ? screenStreamId : '';

        broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(peerState) });
        return;
      }

      // 3. Hand raise toggle
      if (msg.type === 'hand:toggle') {
        peerState.handRaised = msg.handRaised !== undefined ? Boolean(msg.handRaised) : !peerState.handRaised;
        broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(peerState) });
        if (peerState.handRaised) {
          for (const p of room?.values() || []) {
            if (p.role === 'admin' || p.role === 'instructor') {
              sendJson(p.ws, { type: 'room:notice', info: `رفع ${peerState.name} يده لطلب التحدث` });
            }
          }
        }
        return;
      }

      // 4. Emoji reaction burst
      if (msg.type === 'reaction:send') {
        const emoji = String(msg.emoji || '');
        if (!ALLOWED_REACTIONS.has(emoji)) return;
        broadcastToRoom(lectureId, {
          type: 'reaction:burst',
          id: `${peerId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          peerId,
          senderName: peerState.name,
          senderIdentifier: peerState.identifier,
          emoji,
          ts: Date.now()
        });
        return;
      }

      // 5. Active speaker update
      if (msg.type === 'speaker:active') {
        broadcastToRoom(lectureId, {
          type: 'speaker:updated',
          peerId,
          name: peerState.name,
          speaking: Boolean(msg.speaking) && peerState.micOn
        });
        return;
      }

      // 6. Live Chat, Trainee Questions, & Host Interactive Prompts persisted to SQLite
      if (msg.type === 'chat:send') {
        const messageType = msg.messageType === 'question' ? 'question' : 'comment';
        const isHostPrompt = (role === 'instructor' || role === 'admin') && Boolean(msg.isHostPrompt) && messageType === 'question' ? 1 : 0;
        const discussionOpen = isHostPrompt ? 1 : Boolean(msg.discussionOpen && (role === 'instructor' || role === 'admin')) ? 1 : 0;

        if (role === 'trainee') {
          if (messageType === 'comment' && !currentLecture.allow_chat) {
            sendJson(ws, { type: 'room:notice', error: 'الدردشة والتعليقات مغلقة حالياً من المحاضر' });
            return;
          }
          if (messageType === 'question' && !currentLecture.allow_qa) {
            sendJson(ws, { type: 'room:notice', error: 'إرسال الأسئلة مغلق حالياً من المحاضر' });
            return;
          }
        }

        const body = String(msg.body || '').trim().slice(0, 1500);
        if (!body) {
          sendJson(ws, { type: 'room:notice', error: 'لا يمكن إرسال مشاركة فارغة' });
          return;
        }

        const guardKey = `${lectureId}_${user.userId}`;
        const prev = recentMessageGuard.get(guardKey);
        const nowMs = Date.now();
        if (prev && prev.body === body && nowMs - prev.ts < 1200) {
          return;
        }
        recentMessageGuard.set(guardKey, { body, ts: nowMs });

        const { date: sentDate, time: sentTime } = formatCairoDateTimeParts(new Date());
        const info = db
          .prepare(
            `INSERT INTO academy_lecture_messages (
               lecture_id, course_id, user_id, sender_name, participant_identifier,
               sender_role, sender_avatar, message_type, body, status, sent_date, sent_time, is_deleted,
               is_host_prompt, discussion_open, is_pinned
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, 0, ?, ?, ?)`
          )
          .run(
            lectureId,
            currentLecture.course_id,
            user.userId,
            peerState.name,
            peerState.identifier,
            role,
            peerState.avatar,
            messageType,
            body,
            sentDate,
            sentTime,
            isHostPrompt,
            discussionOpen,
            isHostPrompt ? 1 : 0
          );

        const saved = db.prepare('SELECT * FROM academy_lecture_messages WHERE id = ?').get(Number(info.lastInsertRowid)) as any;
        broadcastToRoom(lectureId, {
          type: 'chat:message',
          message: { ...saved, answers: [] }
        });

        if (isHostPrompt) {
          broadcastToRoom(
            lectureId,
            {
              type: 'qa:new-prompt',
              questionId: saved.id,
              senderName: peerState.name,
              body: saved.body
            },
            peerId
          );
        }
        return;
      }

      // 6b. Member / Participant submitting an answer or discussion reply to a question
      if (msg.type === 'qa:answer-submit') {
        const messageId = Number(msg.messageId || 0);
        const body = String(msg.body || '').trim().slice(0, 1500);
        if (!messageId || !body) {
          sendJson(ws, { type: 'room:notice', error: 'يرجى كتابة الإجابة قبل الإرسال' });
          return;
        }
        const parentMsg = db
          .prepare('SELECT * FROM academy_lecture_messages WHERE id = ? AND lecture_id = ? AND COALESCE(is_deleted, 0) = 0')
          .get(messageId, lectureId) as any;
        if (!parentMsg) return;

        if (
          role === 'trainee' &&
          !currentLecture.allow_qa &&
          !currentLecture.allow_chat &&
          !parentMsg.is_host_prompt &&
          !parentMsg.discussion_open
        ) {
          sendJson(ws, { type: 'room:notice', error: 'المناقشة والإجابات مغلقة حالياً من المحاضر' });
          return;
        }

        const { date: sentDate, time: sentTime } = formatCairoDateTimeParts(new Date());
        const info = db
          .prepare(
            `INSERT INTO academy_lecture_answers (
               lecture_id, message_id, user_id, sender_name, participant_identifier,
               sender_role, sender_avatar, body, sent_date, sent_time
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            lectureId,
            messageId,
            user.userId,
            peerState.name,
            peerState.identifier,
            role,
            peerState.avatar,
            body,
            sentDate,
            sentTime
          );
        const savedAnswer = db.prepare('SELECT * FROM academy_lecture_answers WHERE id = ?').get(Number(info.lastInsertRowid));
        broadcastToRoom(lectureId, {
          type: 'qa:answer-added',
          messageId,
          answer: savedAnswer
        });
        return;
      }

      // 7. Host-only moderation, interactive Q&A curation, & meeting controls
      if (role === 'instructor' || role === 'admin') {
        if (msg.type === 'host:mute-peer') {
          const target = room?.get(String(msg.targetPeerId || ''));
          if (target) {
            target.micOn = false;
            target.mutedByHost = true;
            target.allowedToSpeakByHost = false;
            broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(target) });
            sendJson(target.ws, { type: 'host:force-mute', byName: peerState.name });
          }
          return;
        }

        if (msg.type === 'host:unmute-peer') {
          const target = room?.get(String(msg.targetPeerId || ''));
          if (target) {
            target.mutedByHost = false;
            target.allowedToSpeakByHost = true;
            target.handRaised = false;
            broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(target) });
            sendJson(target.ws, {
              type: 'host:allow-speak',
              byName: peerState.name,
              info: `سمح لك ${peerState.name} بالتحدث الآن — يمكنك تشغيل الميكروفون`
            });
          }
          return;
        }

        if (msg.type === 'host:mute-all') {
          const restrictFuture = Boolean(msg.restrictAll);
          if (restrictFuture) {
            db.prepare("UPDATE academy_lectures SET allow_trainee_mic = 0, updated_at = datetime('now') WHERE id = ?").run(lectureId);
            notifyRoomPolicyChanged(lectureId);
          }
          for (const target of room?.values() || []) {
            if (target.peerId === peerId || target.role !== 'trainee') continue;
            target.micOn = false;
            target.mutedByHost = true;
            target.allowedToSpeakByHost = false;
            broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(target) });
            sendJson(target.ws, { type: 'host:force-mute', byName: peerState.name });
          }
          return;
        }

        if (msg.type === 'host:allow-all-mics') {
          db.prepare("UPDATE academy_lectures SET allow_trainee_mic = 1, updated_at = datetime('now') WHERE id = ?").run(lectureId);
          for (const target of room?.values() || []) {
            if (target.role !== 'trainee') continue;
            target.mutedByHost = false;
            target.allowedToSpeakByHost = true;
            broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(target) });
            sendJson(target.ws, {
              type: 'host:allow-speak',
              byName: peerState.name,
              info: `فتح ${peerState.name} إمكانية التحدث لجميع المشاركين في الجلسة`
            });
          }
          notifyRoomPolicyChanged(lectureId);
          return;
        }

        if (msg.type === 'host:kick-peer') {
          const target = room?.get(String(msg.targetPeerId || ''));
          if (target && target.peerId !== peerId && target.role === 'trainee') {
            db.prepare(
              `INSERT OR REPLACE INTO academy_room_kicks (lecture_id, user_id, kicked_by, reason)
               VALUES (?, ?, ?, ?)`
            ).run(lectureId, target.userId, peerState.name, `تم إخراجك من الجلسة بواسطة ${peerState.name}`);

            sendJson(target.ws, {
              type: 'host:kicked',
              byName: peerState.name,
              message: `تم إخراجك من الجلسة بواسطة ${peerState.name}.`
            });
            updateLectureAttendanceProgress(target.attendanceLogId, true);
            room?.delete(target.peerId);
            broadcastToRoom(lectureId, { type: 'peer:left', peerId: target.peerId, userId: target.userId });
            try {
              target.ws.close(4003, 'Removed by host');
            } catch {
              // ignore
            }
          }
          return;
        }

        if (msg.type === 'host:lower-hand') {
          if (msg.targetPeerId === 'all') {
            for (const t of room?.values() || []) {
              if (t.handRaised) {
                t.handRaised = false;
                broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(t) });
              }
            }
          } else {
            const target = room?.get(String(msg.targetPeerId || ''));
            if (target) {
              target.handRaised = false;
              broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(target) });
            }
          }
          return;
        }

        if (msg.type === 'host:toggle-policy') {
          const key = String(msg.key || '');
          const val = msg.value ? 1 : 0;
          const allowedCols: Record<string, string> = {
            allow_trainee_mic: 'allow_trainee_mic',
            allow_trainee_camera: 'allow_trainee_camera',
            allow_trainee_screenshare: 'allow_trainee_screenshare',
            allow_chat: 'allow_chat',
            allow_qa: 'allow_qa'
          };
          const col = allowedCols[key];
          if (col) {
            db.prepare(`UPDATE academy_lectures SET ${col} = ?, updated_at = datetime('now') WHERE id = ?`).run(val, lectureId);
            if (col === 'allow_trainee_mic' && val === 0) {
              for (const t of room?.values() || []) {
                if (t.role === 'trainee' && !t.allowedToSpeakByHost && t.micOn) {
                  t.micOn = false;
                  broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(t) });
                  sendJson(t.ws, { type: 'host:force-mute', byName: peerState.name });
                }
              }
            }
            if (col === 'allow_trainee_mic' && val === 1) {
              for (const t of room?.values() || []) {
                if (t.role === 'trainee') {
                  t.mutedByHost = false;
                  broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(t) });
                }
              }
            }
            if (col === 'allow_trainee_screenshare' && val === 0) {
              for (const t of room?.values() || []) {
                if (t.role === 'trainee' && t.screenSharing) {
                  t.screenSharing = false;
                  t.screenStreamId = '';
                  broadcastToRoom(lectureId, { type: 'peer:updated', peer: serializePeer(t) });
                  sendJson(t.ws, { type: 'host:force-stop-screen' });
                }
              }
            }
            notifyRoomPolicyChanged(lectureId);
          }
          return;
        }

        if (msg.type === 'qa:answer') {
          const msgId = Number(msg.messageId || 0);
          const answerText = String(msg.answerText || '').trim();
          if (!msgId) return;
          db.prepare(
            `UPDATE academy_lecture_messages
             SET is_answered = 1,
                 status = CASE WHEN COALESCE(is_deleted, 0) = 1 THEN 'deleted' ELSE 'answered' END,
                 answer_text = ?,
                 answered_by = ?,
                 answered_at = datetime('now')
             WHERE id = ? AND lecture_id = ?`
          ).run(answerText || 'تمت الإجابة أثناء المحاضرة', peerState.name, msgId, lectureId);
          const updated = getLectureMessagesWithAnswers(lectureId).find((m) => Number(m.id) === msgId);
          if (updated) {
            broadcastToRoom(lectureId, { type: 'qa:updated', message: updated });
          }
          return;
        }

        if (msg.type === 'qa:toggle-discussion') {
          const msgId = Number(msg.messageId || 0);
          if (!msgId) return;
          const row = db
            .prepare('SELECT discussion_open FROM academy_lecture_messages WHERE id = ? AND lecture_id = ?')
            .get(msgId, lectureId) as any;
          if (!row) return;
          const nextOpen = msg.open !== undefined ? (msg.open ? 1 : 0) : row.discussion_open ? 0 : 1;
          db.prepare('UPDATE academy_lecture_messages SET discussion_open = ? WHERE id = ? AND lecture_id = ?').run(
            nextOpen,
            msgId,
            lectureId
          );
          const updated = getLectureMessagesWithAnswers(lectureId).find((m) => Number(m.id) === msgId);
          if (updated) {
            broadcastToRoom(lectureId, { type: 'qa:updated', message: updated });
          }
          return;
        }

        if (msg.type === 'qa:reply-answer') {
          const answerId = Number(msg.answerId || 0);
          const replyText = String(msg.replyText || '').trim().slice(0, 1200);
          if (!answerId || !replyText) return;
          db.prepare(
            `UPDATE academy_lecture_answers
             SET host_reply = ?,
                 host_reply_by = ?,
                 host_reply_at = datetime('now')
             WHERE id = ? AND lecture_id = ?`
          ).run(replyText, peerState.name, answerId, lectureId);
          const updatedAns = db.prepare('SELECT * FROM academy_lecture_answers WHERE id = ?').get(answerId);
          if (updatedAns) {
            broadcastToRoom(lectureId, { type: 'qa:answer-updated', answer: updatedAns });
          }
          return;
        }

        if (msg.type === 'qa:mark-answer') {
          const answerId = Number(msg.answerId || 0);
          const field = msg.field === 'is_featured' ? 'is_featured' : 'is_correct';
          if (!answerId) return;
          const cur = db
            .prepare(`SELECT ${field} as val FROM academy_lecture_answers WHERE id = ? AND lecture_id = ?`)
            .get(answerId, lectureId) as any;
          if (!cur) return;
          const nextVal = msg.value !== undefined ? (msg.value ? 1 : 0) : cur.val ? 0 : 1;
          db.prepare(`UPDATE academy_lecture_answers SET ${field} = ? WHERE id = ? AND lecture_id = ?`).run(
            nextVal,
            answerId,
            lectureId
          );
          const updatedAns = db.prepare('SELECT * FROM academy_lecture_answers WHERE id = ?').get(answerId);
          if (updatedAns) {
            broadcastToRoom(lectureId, { type: 'qa:answer-updated', answer: updatedAns });
          }
          return;
        }

        if (msg.type === 'comment:delete') {
          const msgId = Number(msg.messageId || 0);
          if (!msgId) return;
          db.prepare(
            `UPDATE academy_lecture_messages
             SET is_deleted = 1,
                 status = 'deleted',
                 deleted_by = ?,
                 deleted_at = datetime('now')
             WHERE id = ? AND lecture_id = ?`
          ).run(peerState.name, msgId, lectureId);
          broadcastToRoom(lectureId, { type: 'chat:deleted', messageId: msgId });
          return;
        }

        if (msg.type === 'host:end-meeting') {
          db.prepare(
            `UPDATE academy_lectures
             SET status = 'ended',
                 ended_at = COALESCE(NULLIF(ended_at, ''), datetime('now')),
                 ended_by_user_id = ?,
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(user.userId, lectureId);
          notifyRoomEnded(lectureId, peerState.name);
          broadcastLiveSync('academy');
        }
      }
    });

    ws.on('close', () => {
      clearInterval(heartbeatTimer);
      updateLectureAttendanceProgress(peerState.attendanceLogId, true);
      const currentRoom = rooms.get(lectureId);
      if (currentRoom && currentRoom.get(peerId) === peerState) {
        currentRoom.delete(peerId);
        broadcastToRoom(lectureId, { type: 'peer:left', peerId, userId: peerState.userId });
        if (currentRoom.size === 0) {
          rooms.delete(lectureId);
        }
        broadcastLiveSync('academy');
      }
    });
  });
}
