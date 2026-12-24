import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { db, initDatabase, generateSafeCode, generateNextMemberNumber, saveMediaBlob } from './server/db.ts';
import { initLmsDatabase } from './server/lms-db.ts';
import { initAcademyLiveDatabase } from './server/academy-db.ts';
import {
  type AuthedRequest,
  SESSION_COOKIE_NAME,
  getFreshUserSession,
  requireAuth,
  signSession,
  verifySession
} from './server/auth.ts';
import adminRoutes from './server/routes-admin.ts';
import orgRouter from './server/routes-org.ts';
import lmsAdminRouter from './server/routes-lms-admin.ts';
import lmsStudentRouter from './server/routes-lms-student.ts';
import academyRouter from './server/routes-academy.ts';
import { publicTrainersRouter, adminTrainersRouter } from './server/routes-trainers.ts';
import { attachAcademyWebSocketServer } from './server/academy-ws.ts';
import { addLiveClient, broadcastLiveSync } from './server/liveSync.ts';
import { startExternalLiveSyncBridge } from './server/externalSync.ts';
import { createAdminNotification } from './server/updates.ts';
import { getWhatsappCloudStatus, normalizeWhatsappE164 } from './server/whatsapp.ts';
import { requireAuth as requireFirebaseAuth, type AuthRequest as FirebaseAuthRequest } from './src/middleware/auth.ts';
import {
  createEntryForFirebaseUid,
  deleteEntryForFirebaseUid,
  getEntriesForFirebaseUid,
  getOrCreateUser,
} from './src/db/users.ts';
import {
  buildRobotsTxt,
  buildSitemapIndexXml,
  buildSitemapXml,
  buildSsrFallbackHtml,
  getSettingsMap,
  guessImageMime,
  resolveBaseUrl,
  syncPublicSeoFiles,
  toPublicUrl
} from './server/seo.ts';
import { buildPublicRssFeedXml } from './server/rss.ts';
import { seedGd2026CertificatesOnce } from './server/seedGdCertificates.ts';
import { rankVerificationMatches } from './server/verifySearchLogic.ts';

initDatabase();
initLmsDatabase();
initAcademyLiveDatabase();
seedGd2026CertificatesOnce();

const app = express();
const distIndexPath = path.resolve(process.cwd(), 'dist', 'index.html');
const isProd =
  process.env.NODE_ENV === 'production' ||
  process.env.npm_lifecycle_event === 'start';
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.get(['/health', '/api/health'], (_req, res) => {
  res.status(200).json({ ok: true });
});

// Never expose private trainer applicant documents through public /uploads static route
app.use('/uploads/private_trainers', (_req, res) => {
  res.status(403).json({ error: 'غير مصرح بالوصول العام إلى مستندات المدربين' });
});

// Serve uploaded assets permanently from disk + persistent DB blob fallback
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));
app.get('/uploads/*', (req, res, next) => {
  const cleanUrl = `/uploads/${String((req.params as any)[0] || '').replace(/^\/+/, '')}`;
  const row = db
    .prepare('SELECT mime_type, data_blob FROM persistent_media_blobs WHERE public_url = ? LIMIT 1')
    .get(cleanUrl) as { mime_type?: string; data_blob?: Buffer } | undefined;
  if (!row || !row.data_blob) {
    next();
    return;
  }
  res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(row.data_blob);
});

// Public application upload (avatar & CV)
const publicUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, file, cb) => {
      const sub = file.mimetype === 'application/pdf' ? 'documents' : 'avatars';
      cb(null, path.resolve(process.cwd(), 'uploads', sub));
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
      cb(null, `app_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
    }
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    cb(null, allowed.includes(file.mimetype));
  }
});

// ==================== AUTH ROUTES ====================
function getCookieOptions(req: express.Request) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || isProd;
  return {
    httpOnly: true,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    secure: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
}

app.get('/api/auth/setup-status', (_req, res) => {
  const count = (db.prepare("SELECT COUNT(*) as c FROM admins WHERE role = 'super_admin'").get() as { c: number }).c;
  res.json({
    needsAdminSetup: count === 0,
    officialAdminEmail: 'generationdigitalsafe@gmail.com'
  });
});

app.post('/api/auth/bootstrap-admin', (req, res) => {
  const existingCount = (db.prepare("SELECT COUNT(*) as c FROM admins WHERE role = 'super_admin'").get() as { c: number }).c;
  if (existingCount > 0) {
    res.status(403).json({ error: 'تم إعداد حساب المدير العام مسبقًا' });
    return;
  }
  const { email, password, name } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (normalizedEmail !== 'generationdigitalsafe@gmail.com') {
    res.status(403).json({ error: 'يجب استخدام البريد الإداري الرسمي للمبادرة: generationdigitalsafe@gmail.com' });
    return;
  }
  if (!password || String(password).length < 8) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
    return;
  }
  const hash = bcrypt.hashSync(String(password), 12);
  const u = db
    .prepare('INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)')
    .run(name || 'المدير العام — مبادرة جيل رقمي آمن', normalizedEmail, hash, 'super_admin', 'active');
  db.prepare('INSERT INTO admins (user_id, role, permissions_json, title_ar) VALUES (?, ?, ?, ?)').run(
    u.lastInsertRowid,
    'super_admin',
    JSON.stringify(['*']),
    'المشرف العام للمبادرة'
  );
  const session = getFreshUserSession(Number(u.lastInsertRowid))!;
  const token = signSession(session);
  res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
  res.json({ user: session, token });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const normalized = String(email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalized) as any;
  if (!user || !bcrypt.compareSync(String(password || ''), user.password_hash)) {
    res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
    return;
  }
  if (user.status !== 'active') {
    res.status(403).json({ error: 'هذا الحساب موقوف حاليًا' });
    return;
  }
  const session = getFreshUserSession(user.id);
  if (!session) {
    res.status(401).json({ error: 'تعذر تحميل الجلسة' });
    return;
  }
  const token = signSession(session);
  res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
  res.json({ user: session, token });
});

// Public registration strictly creates 'member' role — NEVER admin!
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password || String(password).length < 8) {
    res.status(400).json({ error: 'الاسم والبريد الإلكتروني وكلمة مرور (8 أحرف على الأقل) مطلوبة' });
    return;
  }
  const normalized = String(email).trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(normalized)) {
    res.status(400).json({ error: 'البريد الإلكتروني مسجل بالفعل' });
    return;
  }
  const hash = bcrypt.hashSync(String(password), 12);
  const info = db
    .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'member', 'active')")
    .run(String(name).trim(), normalized, hash);

  // Link if an approved member already matches this email
  db.prepare('UPDATE members SET user_id = ? WHERE lower(email) = ? AND user_id IS NULL').run(info.lastInsertRowid, normalized);

  const session = getFreshUserSession(Number(info.lastInsertRowid))!;
  const token = signSession(session);
  res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
  res.json({ user: session, token });
});

app.post('/api/auth/logout', (req, res) => {
  const opts = getCookieOptions(req);
  res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: opts.httpOnly, sameSite: opts.sameSite, secure: opts.secure });
  res.json({ success: true });
});

// Public member account password activation (verifies email + phone or member_number or application_number)
app.post('/api/auth/activate-member-account', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const identifier = String(req.body.identifier || req.body.verify_value || '').trim();
  const password = String(req.body.password || '');

  if (!email || !identifier || password.length < 8) {
    res.status(400).json({ error: 'البريد الإلكتروني ورقم الهاتف أو العضوية وكلمة مرور (8 أحرف على الأقل) مطلوبة' });
    return;
  }

  let member = db
    .prepare(
      `SELECT * FROM members
       WHERE lower(email) = lower(?) AND (phone = ? OR upper(member_number) = upper(?))`
    )
    .get(email, identifier, identifier) as any;

  // Also check accepted/submitted application by application_number or phone
  if (!member) {
    const appRow = db
      .prepare(
        `SELECT * FROM membership_applications
         WHERE lower(email) = lower(?) AND (phone = ? OR upper(application_number) = upper(?))
         ORDER BY id DESC LIMIT 1`
      )
      .get(email, identifier, identifier) as any;

    if (appRow) {
      member = db
        .prepare("SELECT * FROM members WHERE lower(email) = lower(?) OR (phone = ? AND phone != '') LIMIT 1")
        .get(appRow.email, appRow.phone) as any;
    }
  }

  if (!member) {
    res.status(404).json({ error: 'لم يتم العثور على سجل عضوية مطابق للبريد الإلكتروني ورقم الهاتف/العضوية المدخل' });
    return;
  }

  const hash = bcrypt.hashSync(password, 12);
  const existingUser = member.user_id
    ? (db.prepare('SELECT * FROM users WHERE id = ?').get(member.user_id) as any)
    : (db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email) as any);

  let resolvedUserId: number;
  if (existingUser) {
    if (existingUser.role === 'super_admin') {
      res.status(403).json({ error: 'لا يمكن إعادة ضبط كلمة مرور المدير العام من بوابة الأعضاء' });
      return;
    }
    db.prepare("UPDATE users SET password_hash = ?, status = 'active' WHERE id = ?").run(hash, existingUser.id);
    resolvedUserId = Number(existingUser.id);
  } else {
    const info = db
      .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'member', 'active')")
      .run(member.full_name, email, hash);
    resolvedUserId = Number(info.lastInsertRowid);
  }

  db.prepare('UPDATE members SET user_id = ? WHERE id = ?').run(resolvedUserId, member.id);

  const session = getFreshUserSession(resolvedUserId)!;
  const token = signSession(session);
  res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
  res.json({ user: session, token, message: 'تم تفعيل كلمة مرور حساب العضو بنجاح!' });
});

app.get('/api/auth/me', (req, res) => {
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : undefined;
  const token = bearer || req.cookies?.[SESSION_COOKIE_NAME];
  const payload = verifySession(token);
  if (!payload) {
    res.json({ user: null });
    return;
  }
  const fresh = getFreshUserSession(payload.userId);
  res.json({ user: fresh });
});

app.post('/api/auth/firebase-sync', requireFirebaseAuth, async (req: FirebaseAuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = String(req.user!.email || '').trim().toLowerCase();
    const displayName = typeof req.user!.name === 'string' ? req.user!.name.trim() : '';
    if (!email) {
      res.status(400).json({ error: 'حساب Google لا يحتوي على بريد إلكتروني موثق' });
      return;
    }

    const cloudUser = await getOrCreateUser(uid, email, displayName || null);

    let localUser = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email) as any;
    if (localUser && localUser.status !== 'active') {
      res.status(403).json({ error: 'هذا الحساب موقوف حاليًا' });
      return;
    }

    let localUserId: number;
    if (localUser) {
      localUserId = Number(localUser.id);
    } else {
      const randomPassHash = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10);
      const info = db
        .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'member', 'active')")
        .run(displayName || email.split('@')[0], email, randomPassHash);
      localUserId = Number(info.lastInsertRowid);
      db.prepare('UPDATE members SET user_id = ? WHERE lower(email) = lower(?) AND user_id IS NULL').run(localUserId, email);
    }

    const session = getFreshUserSession(localUserId);
    if (!session) {
      res.status(500).json({ error: 'تعذر تحميل الجلسة' });
      return;
    }
    const token = signSession(session);
    res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
    res.json({ cloudUser, user: session, token });
  } catch (error: unknown) {
    console.error('Failed to sync Firebase user:', error);
    const message = error instanceof Error ? error.message : 'Failed to sync user';
    res.status(500).json({ error: message });
  }
});

app.get(['/api/entries', '/api/cloud/entries'], requireFirebaseAuth, async (req: FirebaseAuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
    await getOrCreateUser(uid, email, displayName);
    const rows = await getEntriesForFirebaseUid(uid);
    res.json({ entries: rows });
  } catch (error: unknown) {
    console.error('Failed to fetch entries:', error);
    const message = error instanceof Error ? error.message : 'Failed to fetch entries';
    res.status(500).json({ error: message });
  }
});

app.post(['/api/entries', '/api/cloud/entries'], requireFirebaseAuth, async (req: FirebaseAuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
    const content = String(req.body?.content || '').trim();
    const title = req.body?.title ? String(req.body.title).trim() : null;
    const date = String(req.body?.date || new Date().toISOString().slice(0, 10)).trim();
    if (!content) {
      res.status(400).json({ error: 'المحتوى مطلوب' });
      return;
    }
    const entry = await createEntryForFirebaseUid(uid, email, { title, content, date, displayName });
    res.status(201).json({ entry });
  } catch (error: unknown) {
    console.error('Failed to create entry:', error);
    const message = error instanceof Error ? error.message : 'Failed to create entry';
    res.status(500).json({ error: message });
  }
});

app.delete(['/api/entries/:id', '/api/cloud/entries/:id'], requireFirebaseAuth, async (req: FirebaseAuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'معرف السجل غير صالح' });
      return;
    }
    const deleted = await deleteEntryForFirebaseUid(uid, id);
    res.json({ success: deleted });
  } catch (error: unknown) {
    console.error('Failed to delete entry:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete entry';
    res.status(500).json({ error: message });
  }
});

// ==================== PUBLIC API ROUTES (NO PII LEAKAGE) ====================

// Live Sync SSE Stream
app.get('/api/public/live-stream', (req, res) => {
  addLiveClient(req, res);
});

const COMMITTEE_SLUG_ALIASES: Record<string, string> = {
  training: 'training-education',
  'graphic-design': 'media',
  'social-media-content': 'marketing'
};

function resolveCommitteeSlug(raw: string): string {
  const s = String(raw || '').trim();
  return COMMITTEE_SLUG_ALIASES[s] || s;
}

app.get('/api/public/bootstrap', (_req, res) => {
  const settings = getSettingsMap();
  const committees = db
    .prepare(
      `SELECT c.id, c.slug, c.name_ar, c.name_en, c.logo_url, c.description_ar, c.description_en,
              c.objectives_ar, c.objectives_en, c.tasks_ar, c.tasks_en, c.skills_ar, c.skills_en,
              c.conditions_ar, c.conditions_en, c.icon_key, c.unit_type, c.requires_governorate,
              c.requires_trainer_cert, c.is_admin_structure,
              c.head_name, c.head_title, c.deputy_head_name, c.coordinator_name, c.sort_order,
              (SELECT COUNT(*) FROM members m WHERE m.committee_id = c.id AND m.status = 'active') as members_count
       FROM committees c
       WHERE c.is_active = 1
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all();
  const marqueePartners = db
    .prepare('SELECT id, name_ar, name_en, partner_type, logo_url, website_url, marquee_order FROM partners WHERE is_visible = 1 AND show_in_marquee = 1 ORDER BY marquee_order ASC, id ASC')
    .all();
  const brandLogos = db
    .prepare('SELECT * FROM brand_logos WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all();
  const joinQuestions = db
    .prepare('SELECT * FROM join_questions WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all();

  let traineesCount = 0;
  try {
    traineesCount = (db.prepare('SELECT COUNT(*) as c FROM lms_trainees').get() as { c: number }).c;
  } catch {
    traineesCount = 0;
  }

  const stats = {
    membersCount: (db.prepare("SELECT COUNT(*) as c FROM members WHERE status = 'active'").get() as { c: number }).c,
    committeesCount: committees.length,
    trainingsCount: (db.prepare('SELECT COUNT(*) as c FROM trainings WHERE COALESCE(is_archived, 0) = 0').get() as { c: number }).c,
    eventsCount: (db.prepare('SELECT COUNT(*) as c FROM events').get() as { c: number }).c,
    projectsCount: (db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number }).c,
    partnersCount: (db.prepare('SELECT COUNT(*) as c FROM partners WHERE is_visible = 1').get() as { c: number }).c,
    certificatesCount: (db.prepare("SELECT COUNT(*) as c FROM certificates WHERE status = 'valid'").get() as { c: number }).c,
    certifiedTrainersCount:
      (db.prepare("SELECT COUNT(*) as c FROM members WHERE status = 'active' AND (is_certified_trainer = 1 OR trainer_request_status = 'approved')").get() as { c: number }).c +
      (db.prepare("SELECT COUNT(*) as c FROM trainer_profiles WHERE status = 'approved'").get() as { c: number }).c,
    traineesCount
  };

  res.json({ settings, committees, marqueePartners, brandLogos, joinQuestions, stats });
});

app.get('/api/public/home', (_req, res) => {
  const news = db
    .prepare("SELECT * FROM news WHERE status = 'published' ORDER BY published_at DESC LIMIT 6")
    .all();
  const events = db
    .prepare('SELECT * FROM events ORDER BY event_date DESC LIMIT 4')
    .all();
  const trainings = db
    .prepare('SELECT * FROM trainings WHERE COALESCE(is_archived, 0) = 0 ORDER BY created_at DESC LIMIT 4')
    .all();
  const projects = db
    .prepare('SELECT * FROM projects ORDER BY created_at DESC LIMIT 4')
    .all();
  const partners = db
    .prepare('SELECT * FROM partners WHERE is_visible = 1 ORDER BY marquee_order ASC, id ASC')
    .all();
  const gallery = db
    .prepare('SELECT * FROM gallery ORDER BY created_at DESC LIMIT 8')
    .all();
  const leadership = db
    .prepare('SELECT l.*, c.name_ar as committee_name FROM leadership l LEFT JOIN committees c ON c.id = l.committee_id WHERE l.is_active = 1 ORDER BY l.sort_order ASC LIMIT 6')
    .all();
  const updates = db
    .prepare('SELECT * FROM site_updates WHERE is_published = 1 ORDER BY published_at DESC, id DESC LIMIT 9')
    .all();
  res.json({ news, events, trainings, projects, partners, gallery, leadership, updates });
});

app.get('/api/public/updates', (req, res) => {
  const limit = Math.max(1, Math.min(30, Number(req.query.limit || 12)));
  const updateType = String(req.query.type || '').trim();
  const items = updateType && updateType !== 'all'
    ? db
        .prepare('SELECT * FROM site_updates WHERE is_published = 1 AND update_type = ? ORDER BY published_at DESC, id DESC LIMIT ?')
        .all(updateType, limit)
    : db
        .prepare('SELECT * FROM site_updates WHERE is_published = 1 ORDER BY published_at DESC, id DESC LIMIT ?')
        .all(limit);
  res.json({ items });
});

app.get('/api/public/updates/:id', (req, res) => {
  const id = Number(req.params.id);
  const item = db.prepare('SELECT * FROM site_updates WHERE id = ? AND is_published = 1').get(id);
  if (!item) {
    res.status(404).json({ error: 'التحديث غير موجود' });
    return;
  }
  res.json(item);
});

app.get('/api/public/whatsapp/status', (_req, res) => {
  const status = getWhatsappCloudStatus();
  res.json({ configured: status.configured });
});

app.post('/api/public/newsletter/subscribe', async (req, res) => {
  try {
    const { subscribeToNewsletter } = await import('./server/newsletter.ts');
    const result = await subscribeToNewsletter({
      email: String(req.body?.email || ''),
      fullName: String(req.body?.full_name || ''),
      consentGiven: req.body?.consent_given === true || req.body?.consent_given === 1,
      consentSource: String(req.body?.consent_source || 'homepage_newsletter')
    });
    res.status(result.statusCode).json(result);
  } catch (err: any) {
    console.error('Newsletter subscribe error:', err);
    res.status(500).json({ ok: false, error: 'تعذر إتمام الاشتراك بالبريد الإلكتروني حاليًا.' });
  }
});

app.get('/api/public/newsletter/unsubscribe', async (req, res) => {
  try {
    const { getSubscriberByUnsubscribeToken } = await import('./server/newsletter.ts');
    const token = String(req.query?.token || '').trim();
    const sub = getSubscriberByUnsubscribeToken(token);
    if (!sub) {
      res.status(404).json({ ok: false, error: 'رابط إلغاء الاشتراك غير صالح أو منتهي.' });
      return;
    }
    res.json({ ok: true, subscriber: sub });
  } catch (err) {
    console.error('Newsletter lookup error:', err);
    res.status(500).json({ ok: false, error: 'تعذر التحقق من رابط إلغاء الاشتراك.' });
  }
});

app.post('/api/public/newsletter/unsubscribe', async (req, res) => {
  try {
    const { unsubscribeSubscriberByToken } = await import('./server/newsletter.ts');
    const result = await unsubscribeSubscriberByToken(String(req.body?.token || req.query?.token || ''));
    res.status(result.statusCode).json(result);
  } catch (err) {
    console.error('Newsletter unsubscribe error:', err);
    res.status(500).json({ ok: false, error: 'تعذر تنفيذ طلب إلغاء الاشتراك.' });
  }
});

app.post('/api/public/newsletter/resubscribe', async (req, res) => {
  try {
    const { resubscribeSubscriberByToken } = await import('./server/newsletter.ts');
    const result = await resubscribeSubscriberByToken(String(req.body?.token || ''));
    res.status(result.statusCode).json(result);
  } catch (err) {
    console.error('Newsletter resubscribe error:', err);
    res.status(500).json({ ok: false, error: 'تعذر إعادة تفعيل الاشتراك.' });
  }
});

app.get('/api/public/committees', (_req, res) => {
  const list = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM members m WHERE m.committee_id = c.id AND m.status = 'active') as members_count
       FROM committees c
       WHERE c.is_active = 1
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all() as any[];
  res.json(list);
});

app.get('/api/public/committees/:slug', (req, res) => {
  const resolvedSlug = resolveCommitteeSlug(req.params.slug);
  const committee = db.prepare('SELECT * FROM committees WHERE slug = ? AND is_active = 1').get(resolvedSlug) as any;
  if (!committee) {
    res.status(404).json({ error: 'اللجنة غير موجودة' });
    return;
  }
  const activeMembers = db
    .prepare(
      `SELECT id, full_name, position_title, committee_role, avatar_url, governorate, joined_at,
              is_certified_trainer, training_specialization
       FROM members
       WHERE committee_id = ? AND status = 'active'
       ORDER BY CASE committee_role
         WHEN 'committee_head' THEN 0
         WHEN 'committee_vp' THEN 1
         WHEN 'committee_assistant' THEN 2
         ELSE 3 END, id ASC`
    )
    .all(committee.id) as any[];
  const legacyMembers = db
    .prepare('SELECT id, person_name, role_title, avatar_url, bio, joined_at, is_head FROM committee_members WHERE committee_id = ? ORDER BY is_head DESC, id ASC')
    .all(committee.id) as any[];
  const events = db.prepare('SELECT * FROM events WHERE committee_id = ? ORDER BY event_date DESC').all(committee.id);
  const news = db.prepare("SELECT * FROM news WHERE committee_id = ? AND status = 'published' ORDER BY published_at DESC").all(committee.id);
  const head = activeMembers.find((m) => m.committee_role === 'committee_head' || m.position_title === 'رئيس اللجنة') || null;
  const vps = activeMembers.filter((m) => m.id !== head?.id && (m.committee_role === 'committee_vp' || String(m.position_title || '').includes('نائب')));
  const assistants = activeMembers.filter((m) => m.id !== head?.id && !vps.some((v) => v.id === m.id) && (m.committee_role === 'committee_assistant' || String(m.position_title || '').includes('مساعد')));
  res.json({
    committee: { ...committee, members_count: activeMembers.length },
    members: legacyMembers,
    activeMembers,
    head,
    vps,
    assistants,
    events,
    news
  });
});

app.get('/api/public/org-structure', (_req, res) => {
  const activeMembers = db
    .prepare(
      `SELECT id, full_name, position_title, committee_role, committee_id, avatar_url, governorate,
              joined_at, is_certified_trainer, training_specialization
       FROM members
       WHERE status = 'active'
       ORDER BY id ASC`
    )
    .all() as any[];

  const leadershipRows = db
    .prepare(
      `SELECT l.id, l.name_ar, l.name_en, l.role_ar, l.role_en, l.tier, l.committee_id,
              l.governorate, l.avatar_url, l.bio_ar, l.bio_en, c.name_ar as committee_name
       FROM leadership l
       LEFT JOIN committees c ON c.id = l.committee_id
       WHERE l.is_active = 1
       ORDER BY l.sort_order ASC, l.id ASC`
    )
    .all() as any[];

  const initiativeLeadership = {
    president: activeMembers.filter(
      (m) => m.committee_role === 'president' || (m.position_title === 'رئيس المبادرة' && !String(m.position_title).includes('نائب'))
    ),
    vice_presidents: activeMembers.filter(
      (m) => m.committee_role === 'vice_president' || String(m.position_title || '').includes('نائب رئيس المبادرة')
    ),
    assistants: activeMembers.filter(
      (m) => m.committee_role === 'assistant_president' || String(m.position_title || '').includes('مساعد رئيس المبادرة')
    ),
    board: leadershipRows
  };

  const committees = db
    .prepare('SELECT id, slug, name_ar, name_en, description_ar, description_en, icon_key, unit_type, head_name, deputy_head_name, coordinator_name, sort_order FROM committees WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as any[];

  const structuredCommittees = committees.map((c) => {
    const cm = activeMembers.filter((m) => Number(m.committee_id) === Number(c.id));
    const head = cm.find((m) => m.committee_role === 'committee_head' || m.position_title === 'رئيس اللجنة') || null;
    const vps = cm.filter((m) => m.id !== head?.id && (m.committee_role === 'committee_vp' || String(m.position_title || '').includes('نائب')));
    const assistants = cm.filter(
      (m) => m.id !== head?.id && !vps.some((v) => v.id === m.id) && (m.committee_role === 'committee_assistant' || String(m.position_title || '').includes('مساعد'))
    );
    const regularMembers = cm.filter((m) => m.id !== head?.id && !vps.some((v) => v.id === m.id) && !assistants.some((a) => a.id === m.id));
    return {
      ...c,
      head,
      vps,
      assistants,
      membersCount: cm.length,
      regularMembers
    };
  });

  res.json({
    initiativeLeadership,
    committees: structuredCommittees,
    totalActiveMembers: activeMembers.length
  });
});

app.get('/api/public/leadership', (_req, res) => {
  res.json(
    db
      .prepare('SELECT l.*, c.name_ar as committee_name FROM leadership l LEFT JOIN committees c ON c.id = l.committee_id WHERE l.is_active = 1 ORDER BY l.sort_order ASC, l.id ASC')
      .all()
  );
});

app.get('/api/public/news', (req, res) => {
  const category = req.query.category ? String(req.query.category) : '';
  if (category) {
    res.json(db.prepare("SELECT * FROM news WHERE status = 'published' AND category = ? ORDER BY published_at DESC").all(category));
    return;
  }
  res.json(db.prepare("SELECT * FROM news WHERE status = 'published' ORDER BY published_at DESC").all());
});

app.get('/api/public/news/:slug', (req, res) => {
  const item = db.prepare("SELECT * FROM news WHERE slug = ? AND status = 'published'").get(req.params.slug);
  if (!item) {
    res.status(404).json({ error: 'الخبر غير موجود' });
    return;
  }
  res.json(item);
});

app.get('/api/public/events', (_req, res) => {
  res.json(db.prepare('SELECT * FROM events ORDER BY event_date DESC').all());
});

app.get('/api/public/events/:id', (req, res) => {
  const id = Number(req.params.id);
  const item = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if (!item) {
    res.status(404).json({ error: 'الفعالية غير موجودة' });
    return;
  }
  res.json(item);
});

app.post('/api/public/events/:id/register', (req, res) => {
  const eventId = Number(req.params.id);
  const ev = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
  if (!ev) {
    res.status(404).json({ error: 'الفعالية غير موجودة' });
    return;
  }
  const { full_name, email, phone, governorate, notes } = req.body;
  if (!full_name || !email || !phone) {
    res.status(400).json({ error: 'الاسم والبريد الإلكتروني ورقم الهاتف مطلوبة' });
    return;
  }
  db.prepare('INSERT INTO event_registrations (event_id, full_name, email, phone, governorate, notes) VALUES (?, ?, ?, ?, ?, ?)').run(
    eventId,
    full_name,
    email,
    phone,
    governorate || '',
    notes || ''
  );
  res.json({ success: true, message: 'تم تسجيل حضورك في الفعالية بنجاح' });
});

app.get('/api/public/trainings', (_req, res) => {
  res.json(db.prepare('SELECT * FROM trainings ORDER BY created_at DESC').all());
});

app.post('/api/public/trainings/:id/register', (req, res) => {
  const trainingId = Number(req.params.id);
  const tr = db.prepare('SELECT * FROM trainings WHERE id = ?').get(trainingId) as any;
  if (!tr) {
    res.status(404).json({ error: 'الدورة غير موجودة' });
    return;
  }
  if (tr.registration_status !== 'open') {
    res.status(400).json({ error: 'التسجيل في هذه الدورة مغلق حاليًا' });
    return;
  }

  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : undefined;
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  const verified = verifySession(bearer || cookieToken);
  const authedUser = verified?.userId ? getFreshUserSession(verified.userId) : null;

  const requiresActiveMember = Number(tr.members_only ?? 1) === 1 || Number(tr.allow_public_registration ?? 1) === 0;
  let activeMemberRow: any = null;
  if (requiresActiveMember) {
    if (!authedUser) {
      res.status(403).json({
        error: 'التسجيل في برامج الأكاديمية متاح لأعضاء مبادرة جيل رقمي آمن المعتمدين فقط. يرجى تسجيل الدخول بحساب العضوية.',
        requiresActiveMembership: true
      });
      return;
    }
    activeMemberRow = db
      .prepare(
        `SELECT * FROM members
         WHERE status = 'active' AND (user_id = ? OR lower(email) = lower(?))
         ORDER BY id DESC LIMIT 1`
      )
      .get(authedUser.userId, authedUser.email) as any;
    if (!activeMemberRow) {
      res.status(403).json({
        error: 'حسابك غير مرتبط بعضوية نشطة معتمدة في المبادرة. التسجيل مقتصر على الأعضاء المعتمدين فقط.',
        requiresActiveMembership: true
      });
      return;
    }
  }

  const fullName = String(activeMemberRow?.full_name || req.body?.full_name || '').trim();
  const email = String(activeMemberRow?.email || authedUser?.email || req.body?.email || '').trim().toLowerCase();
  const phone = String(activeMemberRow?.phone || req.body?.phone || '').trim();
  const governorate = String(activeMemberRow?.governorate || req.body?.governorate || '').trim();
  const memberNumber = String(activeMemberRow?.member_number || req.body?.member_number || '').trim();

  if (!fullName || !email || !phone) {
    res.status(400).json({ error: 'يرجى إدخال البيانات المطلوبة' });
    return;
  }

  const dup = db
    .prepare(
      `SELECT id FROM training_registrations
       WHERE training_id = ? AND status NOT IN ('rejected', 'withdrawn')
         AND (lower(email) = lower(?) OR (? IS NOT NULL AND user_id = ?))
       LIMIT 1`
    )
    .get(trainingId, email, authedUser?.userId ?? null, authedUser?.userId ?? null);
  if (dup) {
    res.status(409).json({ error: 'أنت مسجل بالفعل في هذا البرنامج التدريبي' });
    return;
  }

  db.prepare(
    `INSERT INTO training_registrations (training_id, user_id, member_id, program_type_snapshot, full_name, email, phone, governorate, member_number, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
  ).run(
    trainingId,
    authedUser?.userId || null,
    activeMemberRow?.id || null,
    tr.program_type || 'course',
    fullName,
    email,
    phone,
    governorate,
    memberNumber
  );
  res.json({ success: true, message: 'تم إرسال طلب تسجيلك بنجاح وهو الآن قيد المراجعة' });
});

app.get('/api/public/projects', (_req, res) => {
  res.json(db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all());
});

app.get('/api/public/gallery', (_req, res) => {
  const albums = db.prepare('SELECT * FROM albums ORDER BY created_at DESC').all();
  const items = db.prepare('SELECT * FROM gallery ORDER BY created_at DESC').all();
  res.json({ albums, items });
});

app.get('/api/public/partners', (_req, res) => {
  res.json(db.prepare('SELECT * FROM partners WHERE is_visible = 1 ORDER BY marquee_order ASC, id ASC').all());
});

app.get('/api/public/library', (_req, res) => {
  res.json(db.prepare('SELECT * FROM digital_library WHERE is_published = 1 ORDER BY created_at DESC').all());
});

app.post('/api/public/library/:id/download', (req, res) => {
  db.prepare('UPDATE digital_library SET downloads_count = downloads_count + 1 WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
});

// Public Membership / Volunteer Application upload helper
app.post('/api/public/upload-application-file', (req, res) => {
  publicUpload.single('file')(req, res, (err) => {
    if (err || !req.file) {
      res.status(400).json({ error: 'فشل رفع الملف (الحد الأقصى 8MB، صور أو PDF فقط)' });
      return;
    }
    const sub = path.basename(path.dirname(req.file.path));
    const url = `/uploads/${sub}/${req.file.filename}`;
    try {
      const buf = fs.readFileSync(req.file.path);
      saveMediaBlob({
        publicUrl: url,
        folder: sub,
        filename: req.file.filename,
        mimeType: req.file.mimetype || 'application/octet-stream',
        buffer: buf
      });
    } catch {
      // non-blocking
    }
    res.json({ url });
  });
});

function parseEgyptianNationalIdServer(raw: string): { birthDate: string; gender: 'ذكر' | 'أنثى' } | null {
  const normalized = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');
  if (!/^[23]\d{13}$/.test(normalized)) return null;
  const century = normalized[0] === '2' ? 1900 : 2000;
  const year = century + Number(normalized.slice(1, 3));
  const month = Number(normalized.slice(3, 5));
  const day = Number(normalized.slice(5, 7));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day || dt.getTime() > Date.now()) {
    return null;
  }
  const genderDigit = Number(normalized[12]);
  const gender: 'ذكر' | 'أنثى' = genderDigit % 2 === 1 ? 'ذكر' : 'أنثى';
  const birthDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { birthDate, gender };
}

app.post('/api/public/applications', async (req, res) => {
  try {
    const b = req.body || {};
    const toAsciiDigits = (v: unknown) => String(v || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();

    const fullName = String(b.full_name || '').trim();
    const normalizedEmail = String(b.email || '').trim().toLowerCase();
    const normalizedWhatsapp = toAsciiDigits(b.whatsapp || b.phone);
    const normalizedPhone = toAsciiDigits(b.phone || b.whatsapp);
    const governorate = String(b.governorate || '').trim();
    const universitySchool = String(b.university_school || '').trim();
    const academicYear = String(b.academic_year || '').trim();
    const age = toAsciiDigits(b.age || '');

    if (!fullName || !normalizedEmail || !normalizedWhatsapp || !governorate) {
      res.status(400).json({ error: 'الاسم الرباعي، البريد الإلكتروني، رقم الواتساب، والمحافظة حقول إلزامية' });
      return;
    }

    const normalizedNationalId = toAsciiDigits(b.national_id_number || '').replace(/\D/g, '');
    let parsedId: { birthDate: string; gender: 'ذكر' | 'أنثى' } | null = null;
    if (normalizedNationalId) {
      parsedId = parseEgyptianNationalIdServer(normalizedNationalId);
      if (!parsedId) {
        res.status(400).json({ error: 'الرقم القومي المدخل غير صحيح (يجب أن يكون 14 رقمًا صحيحًا)' });
        return;
      }
    }

    // Prevent duplicate active membership applications (same email OR same phone/whatsapp)
    const duplicateApp = db
      .prepare(
        `SELECT application_number, status
         FROM membership_applications
         WHERE COALESCE(is_archived, 0) = 0
           AND status != 'rejected'
           AND (lower(email) = lower(?) OR (phone != '' AND phone = ?) OR (whatsapp != '' AND whatsapp = ?))
         ORDER BY id DESC LIMIT 1`
      )
      .get(normalizedEmail, normalizedPhone, normalizedWhatsapp) as { application_number: string; status: string } | undefined;

    if (duplicateApp) {
      res.status(409).json({
        error: `يوجد طلب انضمام مسجل بالفعل بنفس البريد الإلكتروني أو رقم الهاتف برقم (${duplicateApp.application_number}). يمكنك متابعة حالة طلبك من تبويب المتابعة.`
      });
      return;
    }

    const prefCommitteeId = b.preferred_committee_id ? Number(b.preferred_committee_id) : null;
    const committeeRow = prefCommitteeId
      ? (db.prepare('SELECT * FROM committees WHERE id = ?').get(prefCommitteeId) as any)
      : null;

    // Enforce special condition for Photography Committee (Giza governorate only)
    if (committeeRow && (committeeRow.slug === 'photography' || committeeRow.requires_governorate === 'الجيزة')) {
      const govNorm = governorate.toLowerCase();
      if (!govNorm.includes('الجيزة') && !govNorm.includes('الجيزه') && !govNorm.includes('جيزة') && !govNorm.includes('جيزه') && !govNorm.includes('giza')) {
        res.status(400).json({ error: 'شرط الانضمام إلى لجنة التصوير أن يكون المتقدم من محافظة الجيزة فقط.' });
        return;
      }
    }

    // Regular /join form handles members & volunteers; trainer accreditation is handled independently at /trainers/join
    const isTrainingCommittee = Boolean(committeeRow && (committeeRow.slug === 'training-education' || committeeRow.requires_trainer_cert === 1));
    const trainerCertificateUrl = String(b.trainer_certificate_url || '').trim();
    const certIssuer = String(b.cert_issuer || '').trim();
    const certNumber = String(b.cert_number || '').trim();
    const trainingSpec = String(b.training_specialization || '').trim();
    const isCertifiedTrainer = Boolean(b.is_certified_trainer) ? 1 : 0;

    const password = String(b.password || '');
    if (password && password.length < 8) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل عند إدخالها' });
      return;
    }

    const allQuestions = db.prepare('SELECT id, question_ar, is_required FROM join_questions WHERE is_active = 1').all() as {
      id: number;
      question_ar: string;
      is_required: number;
    }[];
    const questionMap = new Map(allQuestions.map((q) => [q.id, q.question_ar]));

    let customAnswers: { question_id: number; question_ar: string; answer: string }[] = [];
    if (Array.isArray(b.custom_answers)) {
      customAnswers = b.custom_answers
        .map((a: any) => ({
          question_id: Number(a.question_id),
          question_ar: String(a.question_ar || questionMap.get(Number(a.question_id)) || ''),
          answer: String(a.answer ?? '').trim()
        }))
        .filter((a: any) => a.question_id && a.answer !== '');
    } else if (b.custom_answers && typeof b.custom_answers === 'object') {
      customAnswers = Object.entries(b.custom_answers)
        .map(([k, v]) => ({
          question_id: Number(k),
          question_ar: questionMap.get(Number(k)) || '',
          answer: String(v ?? '').trim()
        }))
        .filter((a) => a.question_id && a.answer !== '');
    }

    for (const rq of allQuestions.filter((q) => q.is_required === 1)) {
      const found = customAnswers.find((a) => a.question_id === rq.id && a.answer !== '');
      if (!found) {
        res.status(400).json({ error: `يرجى الإجابة على السؤال المطلوب: ${rq.question_ar}` });
        return;
      }
    }

    // Create optional member-only account ONLY if password supplied and email not registered (strictly role='member', NEVER admin)
    if (password && !db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(normalizedEmail)) {
      const passwordHash = bcrypt.hashSync(password, 12);
      db.prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'member', 'active')").run(
        fullName,
        normalizedEmail,
        passwordHash
      );
    }

    const appNumber = generateSafeCode('APP');
    const resolvedBirthDate = parsedId?.birthDate || String(b.birth_date || '');
    const resolvedGender = parsedId?.gender || String(b.gender || '');

    // STRICT APPROVAL GATE: status ALWAYS starts as 'new'; NEVER auto-create a member or grant RBAC on submission
    const info = db
      .prepare(
        `INSERT INTO membership_applications (
          application_number, full_name, avatar_url, birth_date, gender, age, governorate, area,
          phone, whatsapp, email, qualification, university_school, major, academic_year, graduation_year,
          experiences, skills, interests, preferred_committee_id, assigned_committee_id,
          reason, availability, cv_url, national_id_number, national_id_front_url, national_id_back_url,
          custom_answers_json, self_intro, join_motivation, initiative_impression, learning_goals,
          committee_experience, can_commit, weekly_hours, prev_entity_experience, conflict_handling,
          unique_strength, inquiries, desired_admin_role,
          trainer_certificate_url, is_certified_trainer, cert_issuer, cert_number, training_specialization,
          trainer_request_status, status, admin_notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', '')`
      )
      .run(
        appNumber,
        fullName,
        String(b.avatar_url || ''),
        resolvedBirthDate,
        resolvedGender,
        age,
        governorate,
        String(b.area || ''),
        normalizedPhone,
        normalizedWhatsapp,
        normalizedEmail,
        String(b.qualification || ''),
        universitySchool,
        String(b.major || ''),
        academicYear,
        String(b.graduation_year || ''),
        String(b.experiences || b.committee_experience || ''),
        String(b.skills || ''),
        String(b.interests || ''),
        prefCommitteeId,
        String(b.reason || b.join_motivation || ''),
        String(b.availability || b.weekly_hours || ''),
        String(b.cv_url || ''),
        normalizedNationalId,
        String(b.national_id_front_url || ''),
        String(b.national_id_back_url || ''),
        JSON.stringify(customAnswers),
        String(b.self_intro || ''),
        String(b.join_motivation || ''),
        String(b.initiative_impression || ''),
        String(b.learning_goals || ''),
        String(b.committee_experience || ''),
        String(b.can_commit || 'نعم'),
        String(b.weekly_hours || ''),
        String(b.prev_entity_experience || ''),
        String(b.conflict_handling || ''),
        String(b.unique_strength || ''),
        String(b.inquiries || ''),
        String(b.desired_admin_role || ''),
        trainerCertificateUrl,
        isCertifiedTrainer,
        certIssuer,
        certNumber,
        trainingSpec,
        isTrainingCommittee || trainerCertificateUrl ? 'pending' : 'none'
      );

    createAdminNotification({
      targetRole: 'membership_manager',
      titleAr: 'طلب عضوية / تطوع جديد للمراجعة',
      messageAr: `تقدم ${fullName} بطلب انضمام رقم ${appNumber}${committeeRow ? ` — ${committeeRow.name_ar}` : ''} (قيد المراجعة)`,
      refType: 'application',
      refId: appNumber,
      linkTab: 'applications',
      linkUrl: '/admin?tab=applications',
      dedupKey: `application:${appNumber}`
    });

    broadcastLiveSync('applications');

    res.status(201).json({
      success: true,
      id: info.lastInsertRowid,
      application_number: appNumber,
      status: 'new',
      message: 'تم استلام طلب الانضمام بنجاح وحفظه بحالة (جديد — قيد المراجعة). سيتم التواصل معك فور مراجعة الطلب من إدارة الموارد البشرية.'
    });
  } catch (err) {
    console.error('Error in POST /api/public/applications:', err);
    res.status(500).json({ error: 'حدث خطأ أثناء تسجيل الطلب، يرجى المحاولة مرة أخرى' });
  }
});

// Safe application status check (requires BOTH application_number and phone — never exposes other applicants)
app.get('/api/public/applications/status', (req, res) => {
  const code = String(req.query.code || '').trim().toUpperCase();
  const phone = String(req.query.phone || '').trim();
  if (!code || !phone) {
    res.status(400).json({ error: 'أدخل رقم الطلب ورقم الهاتف' });
    return;
  }
  const row = db
    .prepare(
      `SELECT a.application_number, a.full_name, a.status, a.admin_notes, a.created_at, a.reviewed_at,
              c.name_ar as assigned_committee_name
       FROM membership_applications a
       LEFT JOIN committees c ON c.id = COALESCE(a.assigned_committee_id, a.preferred_committee_id)
       WHERE upper(a.application_number) = ? AND a.phone = ?`
    )
    .get(code, phone) as any;

  if (!row) {
    res.status(404).json({ error: 'لم يتم العثور على طلب مطابق لهذه البيانات' });
    return;
  }

  let memberCard: any = null;
  if (row.status === 'accepted') {
    const member = db.prepare('SELECT id, member_number FROM members WHERE phone = ?').get(phone) as any;
    if (member) {
      const card = db.prepare('SELECT card_number FROM membership_cards WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(member.id) as any;
      memberCard = { member_number: member.member_number, card_number: card?.card_number || null };
    }
  }
  res.json({ application: row, memberCard });
});

app.post('/api/public/contact', (req, res) => {
  const { name, email, phone, subject, message, request_type } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const cleanSubject = String(subject || 'رسالة تواصل عبر المنصة').trim();
  const cleanMessage = String(message || '').trim();
  const allowedTypes = new Set(['contact', 'partnership', 'volunteer', 'cooperation']);
  const reqType = allowedTypes.has(String(request_type || '').trim()) ? String(request_type).trim() : 'contact';

  if (!cleanName || !cleanEmail || !cleanMessage) {
    res.status(400).json({ error: 'يرجى استيفاء الاسم والبريد والرسالة' });
    return;
  }

  const info = db
    .prepare('INSERT INTO contact_messages (name, email, phone, subject, message, request_type) VALUES (?, ?, ?, ?, ?, ?)')
    .run(cleanName, cleanEmail, cleanPhone, cleanSubject, cleanMessage, reqType);

  const typeTitles: Record<string, string> = {
    partnership: 'طلب شراكة مؤسسية جديد',
    volunteer: 'طلب تطوع جديد',
    cooperation: 'طلب تعاون جديد',
    contact: 'رسالة تواصل جديدة'
  };
  const refTypes: Record<string, string> = {
    partnership: 'partnership_request',
    volunteer: 'volunteer_request',
    cooperation: 'cooperation_request',
    contact: 'contact_message'
  };

  createAdminNotification({
    targetRole: 'contacts_manager',
    titleAr: typeTitles[reqType] || 'رسالة تواصل جديدة',
    messageAr: `من ${cleanName} — ${cleanSubject}`,
    refType: refTypes[reqType] || 'contact_message',
    refId: String(info.lastInsertRowid),
    linkTab: 'contacts',
    linkUrl: '/admin?tab=contacts',
    dedupKey: `contact:${info.lastInsertRowid}`
  });

  res.json({ success: true, message: 'تم إرسال طلبك بنجاح وسيتواصل معك فريق المبادرة المختص.' });
});

// ==================== QR VERIFICATION & ELECTRONIC CARDS ====================
app.get('/api/public/verify/card/:cardNumber', async (req, res) => {
  const rawCode = String(req.params.cardNumber || '').trim();
  const normalizedCode = rawCode.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const paddedNumeric = /^\d+$/.test(normalizedCode) && normalizedCode.length <= 6 ? normalizedCode.padStart(6, '0') : normalizedCode;

  let row = db
    .prepare(
      `SELECT mc.id, mc.card_number, mc.issue_date, mc.expiry_date, mc.status as card_status, mc.design_id,
              mc.card_version, mc.template_version, mc.suspend_reason,
              m.full_name, m.full_name_en, m.member_number, m.avatar_url, m.governorate, m.position_title, m.status as member_status,
              c.name_ar as committee_name, c.name_en as committee_name_en
       FROM membership_cards mc
       JOIN members m ON m.id = mc.member_id
       LEFT JOIN committees c ON c.id = m.committee_id
       WHERE upper(mc.card_number) = upper(?)
          OR upper(m.member_number) = upper(?)
          OR m.member_number = ?
          OR m.national_id_number = ?
          OR mc.qr_token = ?
       ORDER BY
         CASE
           WHEN mc.status = 'active' AND COALESCE(mc.card_version, 1) >= 2 THEN 0
           WHEN mc.status != 'archived' THEN 1
           ELSE 2
         END,
         mc.id DESC
       LIMIT 1`
    )
    .get(normalizedCode, normalizedCode, paddedNumeric, normalizedCode, normalizedCode) as any;

  let matchedCards: any[] = [];
  let matchType: 'exact_code' | 'exact_name' | 'partial_name' = 'exact_code';

  if (!row && !/^\d+$/.test(normalizedCode) && normalizedCode.length >= 2) {
    const allCards = db
      .prepare(
        `SELECT mc.id, mc.card_number, mc.issue_date, mc.expiry_date, mc.status as card_status, mc.design_id,
                mc.card_version, mc.template_version, mc.suspend_reason,
                m.full_name, m.full_name_en, m.member_number, m.avatar_url, m.governorate, m.position_title, m.status as member_status,
                c.name_ar as committee_name, c.name_en as committee_name_en
         FROM membership_cards mc
         JOIN members m ON m.id = mc.member_id
         LEFT JOIN committees c ON c.id = m.committee_id
         WHERE mc.status != 'archived'
         ORDER BY mc.id DESC`
      )
      .all() as any[];

    const ranked = rankVerificationMatches(allCards, rawCode, (r) => ({
      name: r.full_name,
      codes: [r.card_number, r.member_number]
    }), { minNameLength: 2, limit: 20 });

    if (ranked.length > 0) {
      row = ranked[0].record;
      matchType = ranked[0].matchType;
      matchedCards = ranked.map((r) => ({
        card_number: r.record.card_number,
        member_number: r.record.member_number,
        full_name: r.record.full_name,
        position_title: r.record.position_title,
        committee_name: r.record.committee_name,
        status: r.record.card_status
      }));
    }
  }

  if (!row) {
    if (/^[23]\d{13}$/.test(normalizedCode)) {
      const pendingApp = db
        .prepare('SELECT status, application_number FROM membership_applications WHERE national_id_number = ? ORDER BY id DESC LIMIT 1')
        .get(normalizedCode) as { status: string; application_number: string } | undefined;
      if (pendingApp) {
        const msg =
          pendingApp.status === 'rejected'
            ? `الطلب (${pendingApp.application_number}) مرفوض حاليًا.`
            : `الطلب (${pendingApp.application_number}) قيد المراجعة ولم يُصدر له كارنيه بعد.`;
        res.status(404).json({ valid: false, error: msg });
        return;
      }
    }
    res.status(404).json({ valid: false, error: 'الاسم أو رقم الكارنيه غير مسجل' });
    return;
  }

  const design =
    db.prepare('SELECT * FROM card_designs WHERE id = ?').get(row.design_id || 1) ||
    db.prepare('SELECT * FROM card_designs ORDER BY is_default DESC LIMIT 1').get();
  const logos = db
    .prepare('SELECT * FROM card_logos WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all();

  const baseUrl = resolveBaseUrl(req);
  const verifyUrl = `${baseUrl}/verify?card=${encodeURIComponent(row.card_number)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 220, margin: 1 });

  const isLegacy = Number(row.card_version || 1) < 2 || row.card_status === 'archived';
  const valid = !isLegacy && row.card_status === 'active' && row.member_status === 'active';
  const statusLabel =
    row.card_status === 'archived'
      ? 'نسخة قديمة مؤرشفة'
      : row.card_status === 'suspended' || row.member_status !== 'active'
        ? 'موقوفة'
        : 'سارية';

  res.json({
    valid,
    statusLabel,
    isLegacy,
    matchType,
    matchCount: matchedCards.length || 1,
    matches: matchedCards,
    card: row,
    design,
    logos,
    qrDataUrl,
    verifyUrl
  });
});

app.get('/api/public/verify/certificate/:certNumber', async (req, res) => {
  const code = decodeURIComponent(String(req.params.certNumber || '')).trim();
  const certSelectSql = `SELECT cert.id, cert.certificate_number, cert.recipient_name, cert.course_title, cert.issue_date, cert.trainer_name, cert.template_style,
              cert.activity_type, cert.hours_count, cert.days_count, cert.start_date, cert.end_date, cert.program_type,
              cert.official_signer_name, cert.official_signer_title, cert.signature_url, cert.stamp_url,
              cert.grade_ar, cert.title_ar, cert.subtitle_ar, cert.body_text_ar,
              cert.primary_color, cert.accent_color, cert.status, cert.status_reason, cert.revocation_reason, cert.qr_token,
              COALESCE(cert.is_published, 1) as is_published,
              COALESCE(NULLIF(cert.certificate_image_url, ''), NULLIF(t.certificate_template_url, ''), t.certificate_image_url, '') as certificate_image_url,
              COALESCE(NULLIF(cert.certificate_image_mime, ''), t.certificate_image_mime, '') as certificate_image_mime,
              COALESCE(NULLIF(cert.training_title_snapshot, ''), t.title_ar, cert.course_title) as training_title_snapshot,
              COALESCE(NULLIF(cert.training_date_snapshot, ''), t.start_date, cert.issue_date) as training_date_snapshot,
              COALESCE(NULLIF(cert.organizer_snapshot, ''), t.organizer_ar, 'مبادرة جيل رقمي آمن') as organizer_snapshot
       FROM certificates cert
       LEFT JOIN trainings t ON t.id = cert.training_id`;

  let cert = db
    .prepare(`${certSelectSql} WHERE upper(cert.certificate_number) = upper(?) OR lower(cert.qr_token) = lower(?)`)
    .get(code, code) as any;

  let matchedCerts: any[] = [];
  let matchType: 'exact_code' | 'exact_name' | 'partial_name' = 'exact_code';

  if (!cert && code.length >= 2) {
    const allPublished = db
      .prepare(`${certSelectSql} WHERE COALESCE(cert.is_published, 1) = 1 ORDER BY cert.id DESC`)
      .all() as any[];

    const ranked = rankVerificationMatches(allPublished, code, (r) => ({
      name: r.recipient_name,
      codes: [r.certificate_number, r.qr_token]
    }), { minNameLength: 2, limit: 25 });

    if (ranked.length > 0) {
      cert = ranked[0].record;
      matchType = ranked[0].matchType;
      matchedCerts = ranked.map((r) => ({
        certificate_number: r.record.certificate_number,
        recipient_name: r.record.recipient_name,
        course_title: r.record.training_title_snapshot || r.record.course_title,
        issue_date: r.record.issue_date,
        valid: r.record.status === 'valid' && Number(r.record.is_published ?? 1) === 1
      }));
    }
  }

  if (!cert) {
    res.status(404).json({ valid: false, error: 'لم يتم العثور على شهادة مطابقة للاسم أو الرقم المدخل' });
    return;
  }

  const baseUrl = resolveBaseUrl(req);
  const verifyUrl = `${baseUrl}/verify?cert=${encodeURIComponent(cert.certificate_number)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });
  const isValid = cert.status === 'valid' && Number(cert.is_published ?? 1) === 1;
  const statusLabel = isValid ? 'سارية' : cert.status === 'revoked' ? 'ملغاة / مسحوبة' : 'موقوفة';
  const { qr_token: _omitQr, ...safeCert } = cert;
  res.json({
    valid: isValid,
    statusLabel,
    matchType,
    matchCount: matchedCerts.length || 1,
    matches: matchedCerts,
    certificate: safeCert,
    qrDataUrl,
    verifyUrl
  });
});

// ==================== MEMBER PORTAL ====================
function fetchMemberScopedCertificates(memberId: number | null, email: string) {
  return db
    .prepare(
      `SELECT cert.id, cert.certificate_number, cert.member_id, cert.recipient_name, cert.course_title, cert.issue_date,
              cert.trainer_name, cert.template_style, cert.activity_type, cert.training_id, cert.event_id,
              cert.hours_count, cert.days_count, cert.start_date, cert.end_date, cert.program_type,
              cert.official_signer_name, cert.official_signer_title, cert.signature_url, cert.stamp_url,
              cert.grade_ar, cert.title_ar, cert.subtitle_ar, cert.body_text_ar,
              cert.primary_color, cert.accent_color, cert.status, cert.status_reason, COALESCE(cert.is_published, 1) as is_published,
              COALESCE(NULLIF(cert.certificate_image_url, ''), NULLIF(t.certificate_template_url, ''), t.certificate_image_url, '') as certificate_image_url,
              COALESCE(NULLIF(cert.certificate_image_mime, ''), t.certificate_image_mime, '') as certificate_image_mime,
              COALESCE(NULLIF(cert.training_title_snapshot, ''), t.title_ar, cert.course_title) as training_title_snapshot,
              COALESCE(NULLIF(cert.training_date_snapshot, ''), t.start_date, cert.issue_date) as training_date_snapshot,
              COALESCE(NULLIF(cert.organizer_snapshot, ''), t.organizer_ar, 'مبادرة جيل رقمي آمن') as organizer_snapshot
       FROM certificates cert
       LEFT JOIN trainings t ON t.id = cert.training_id
       WHERE cert.status = 'valid'
         AND COALESCE(cert.is_published, 1) = 1
         AND (
           (? IS NOT NULL AND cert.member_id = ?)
           OR (cert.member_id IS NULL AND cert.recipient_email != '' AND lower(cert.recipient_email) = lower(?))
         )
       ORDER BY cert.issue_date DESC, cert.id DESC`
    )
    .all(memberId, memberId, email) as any[];
}

app.get('/api/member/profile', requireAuth, async (req: AuthedRequest, res) => {
  const member = db
    .prepare(
      `SELECT m.*, c.name_ar as committee_name
       FROM members m LEFT JOIN committees c ON c.id = m.committee_id
       WHERE m.user_id = ? OR lower(m.email) = lower(?)`
    )
    .get(req.user!.userId, req.user!.email) as any;

  const notifications = db
    .prepare('SELECT * FROM notifications WHERE lower(target_email) = lower(?) ORDER BY created_at DESC LIMIT 20')
    .all(req.user!.email);

  const rawCertificates = fetchMemberScopedCertificates(member?.id ?? null, req.user!.email);

  const baseUrl = resolveBaseUrl(req);
  const certificates = await Promise.all(
    rawCertificates.map(async (c) => {
      const verifyUrl = `${baseUrl}/verify?cert=${encodeURIComponent(c.certificate_number)}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });
      return { ...c, verifyUrl, qrDataUrl };
    })
  );

  let cardData: any = null;
  let hasLegacyArchivedCard = false;
  if (member) {
    const activeV2Card = db
      .prepare(
        `SELECT * FROM membership_cards
         WHERE member_id = ? AND status != 'archived' AND COALESCE(card_version, 1) >= 2
         ORDER BY id DESC LIMIT 1`
      )
      .get(member.id) as any;

    if (activeV2Card) {
      const design =
        db.prepare('SELECT * FROM card_designs WHERE id = ?').get(activeV2Card.design_id || 1) ||
        db.prepare('SELECT * FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get();
      const logos = db.prepare('SELECT * FROM card_logos WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all();
      const verifyUrl = `${baseUrl}/verify?card=${encodeURIComponent(activeV2Card.card_number)}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 220, margin: 1 });
      cardData = { card: activeV2Card, design, logos, qrDataUrl };
    } else {
      const anyLegacy = db.prepare('SELECT id FROM membership_cards WHERE member_id = ? LIMIT 1').get(member.id);
      hasLegacyArchivedCard = Boolean(anyLegacy);
    }
  }

  res.json({ member, cardData, hasLegacyArchivedCard, notifications, certificates });
});

app.get('/api/member/certificates', requireAuth, async (req: AuthedRequest, res) => {
  const member = db
    .prepare('SELECT id, full_name, email, member_number FROM members WHERE user_id = ? OR lower(email) = lower(?)')
    .get(req.user!.userId, req.user!.email) as any;

  const rawCertificates = fetchMemberScopedCertificates(member?.id ?? null, req.user!.email);
  const baseUrl = resolveBaseUrl(req);
  const certificates = await Promise.all(
    rawCertificates.map(async (c) => {
      const verifyUrl = `${baseUrl}/verify?cert=${encodeURIComponent(c.certificate_number)}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });
      return { ...c, verifyUrl, qrDataUrl };
    })
  );

  res.json({ certificates, member });
});

app.get('/api/member/certificates/:id', requireAuth, async (req: AuthedRequest, res) => {
  const certId = Number(req.params.id);
  const member = db
    .prepare('SELECT id, email FROM members WHERE user_id = ? OR lower(email) = lower(?)')
    .get(req.user!.userId, req.user!.email) as any;

  const cert = db
    .prepare(
      `SELECT cert.*,
              COALESCE(NULLIF(cert.certificate_image_url, ''), NULLIF(t.certificate_template_url, ''), t.certificate_image_url, '') as certificate_image_url,
              COALESCE(NULLIF(cert.certificate_image_mime, ''), t.certificate_image_mime, '') as certificate_image_mime,
              COALESCE(NULLIF(cert.training_title_snapshot, ''), t.title_ar, cert.course_title) as training_title_snapshot,
              COALESCE(NULLIF(cert.training_date_snapshot, ''), t.start_date, cert.issue_date) as training_date_snapshot,
              COALESCE(NULLIF(cert.organizer_snapshot, ''), t.organizer_ar, 'مبادرة جيل رقمي آمن') as organizer_snapshot
       FROM certificates cert
       LEFT JOIN trainings t ON t.id = cert.training_id
       WHERE cert.id = ?`
    )
    .get(certId) as any;

  if (!cert) {
    res.status(404).json({ error: 'الشهادة غير موجودة' });
    return;
  }

  const ownsByMember = member?.id && cert.member_id && Number(cert.member_id) === Number(member.id);
  const ownsByEmail = !cert.member_id && cert.recipient_email && cert.recipient_email.toLowerCase() === req.user!.email.toLowerCase();
  if (!ownsByMember && !ownsByEmail) {
    res.status(403).json({ error: 'غير مصرح لك بعرض شهادات عضو آخر' });
    return;
  }
  if (cert.status !== 'valid' || Number(cert.is_published ?? 1) !== 1) {
    res.status(403).json({ error: 'هذه الشهادة غير متاحة للعرض حاليًا' });
    return;
  }

  const baseUrl = resolveBaseUrl(req);
  const verifyUrl = `${baseUrl}/verify?cert=${encodeURIComponent(cert.certificate_number)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });
  res.json({ ...cert, verifyUrl, qrDataUrl });
});

// ==================== PUBLIC & ADMIN TRAINERS + ADMIN & LMS ROUTES ====================
app.use('/api/public/trainers', publicTrainersRouter);
app.use('/api/admin/trainers', adminTrainersRouter);
app.use('/api/admin', orgRouter);
app.use('/api/admin', adminRoutes);
app.use('/api/lms', lmsStudentRouter);
app.use('/api/lms', lmsAdminRouter);
app.use('/api/academy', academyRouter);

// ==================== URL, GOOGLE VERIFICATION, MANIFEST, SITEMAP & ROBOTS ====================
// Explicit Google Search Console HTML Verification endpoint (never redirected to SPA)
app.get('/googlef3c013b384f88d85.html', (_req, res) => {
  res.status(200).type('text/html; charset=utf-8').send('google-site-verification: googlef3c013b384f88d85.html');
});

// Dynamic Web App Manifest linked to DB branding & favicon
app.get('/manifest.webmanifest', (req, res) => {
  const settings = getSettingsMap();
  const baseUrl = resolveBaseUrl(req);
  const faviconUrl = toPublicUrl(settings.favicon_url || settings.logo_url, baseUrl);
  const mainLogoUrl = toPublicUrl(settings.logo_url, baseUrl);
  const favMime = guessImageMime(faviconUrl);
  const mainMime = guessImageMime(mainLogoUrl);

  const rawFav = String(settings.favicon_url || '').trim();
  const isDefaultFav =
    !rawFav || rawFav === '/icons/logo-192.png' || rawFav.includes('FB_IMG_1789831319399_ac126220');
  const rawMainLogo = String(settings.logo_url || '').trim();
  const isDefaultMain = !rawMainLogo || rawMainLogo.includes('FB_IMG_1789831319399_ac126220');

  const manifestIcons = [
    { src: `${baseUrl}/icons/logo-48.png`, sizes: '48x48', type: 'image/png', purpose: 'any' },
    { src: `${baseUrl}/icons/logo-96.png`, sizes: '96x96', type: 'image/png', purpose: 'any' },
    { src: `${baseUrl}/icons/logo-144.png`, sizes: '144x144', type: 'image/png', purpose: 'any' },
    {
      src: isDefaultFav ? `${baseUrl}/icons/logo-192.png` : faviconUrl,
      sizes: '192x192',
      type: isDefaultFav ? 'image/png' : favMime,
      purpose: 'any maskable'
    },
    {
      src: isDefaultMain ? `${baseUrl}/icons/logo-512.png` : mainLogoUrl,
      sizes: '512x512',
      type: isDefaultMain ? 'image/png' : mainMime,
      purpose: 'any maskable'
    }
  ];

  const manifest = {
    name: 'جيل رقمي آمن | SAFE DIGITAL GENERATION',
    short_name: 'جيل رقمي آمن',
    description: settings.seo_description || settings.about_summary_ar || 'المنصة الرسمية لمبادرة جيل رقمي آمن',
    start_url: '/',
    scope: '/',
    dir: 'rtl',
    lang: 'ar',
    display: 'standalone',
    theme_color: settings.navy_color || '#0a192f',
    background_color: '#f8fafc',
    icons: manifestIcons
  };
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(JSON.stringify(manifest, null, 2));
});

app.get('/robots.txt', (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(200).type('text/plain; charset=utf-8').send(buildRobotsTxt(baseUrl));
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(200).type('application/xml; charset=utf-8').send(buildSitemapXml(baseUrl));
});

app.get(['/sitemap_index.xml', '/sitemap-index.xml'], (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(200).type('application/xml; charset=utf-8').send(buildSitemapIndexXml(baseUrl));
});

app.get(['/rss.xml', '/feed.xml', '/rss', '/api/public/rss'], (req, res) => {
  try {
    const rawLimit = Number(req.query.limit || 50);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, Math.floor(rawLimit)) : 50;
    const { xml } = buildPublicRssFeedXml(req, limit);
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(200).send(xml);
  } catch (err) {
    console.error('RSS feed build error:', err);
    res.status(500).type('text/plain; charset=utf-8').send('Unable to generate RSS feed');
  }
});

// ==================== HTML SERVING + DYNAMIC ALL-ROUTE OPEN GRAPH, TWITTER CARDS & SCHEMA.ORG ====================
function injectDynamicSeoAndOpenGraph(
  html: string,
  req: express.Request
): { html: string; noindex: boolean; httpStatus: number } {
  const settings = getSettingsMap();
  const baseUrl = resolveBaseUrl(req);
  const rawPathname = (req.originalUrl || req.url || req.path || '/').split('?')[0].split('#')[0] || '/';
  const collapsedPath = rawPathname.replace(/\/{2,}/g, '/');
  const cleanPath = collapsedPath === '/' ? '/' : collapsedPath.replace(/\/+$/, '') || '/';
  const canonicalAliases: Record<string, string> = {
    '/index.html': '/',
    '/index.htm': '/',
    '/deputies': '/leadership',
    '/assistants': '/leadership',
    '/training': '/courses'
  };
  const baseCanonicalPath = canonicalAliases[cleanPath] || cleanPath;
  const pickNumericQueryId = (val: unknown): number => {
    const n = Number(Array.isArray(val) ? val[0] : val);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };
  let canonicalPath = baseCanonicalPath;
  if (baseCanonicalPath === '/projects') {
    const qId = pickNumericQueryId(req.query?.project ?? req.query?.id);
    if (qId) canonicalPath = `/projects/${qId}`;
  } else if (baseCanonicalPath === '/gallery') {
    const qId = pickNumericQueryId(req.query?.item ?? req.query?.id);
    if (qId) canonicalPath = `/gallery/${qId}`;
  } else if (baseCanonicalPath === '/partners') {
    const qId = pickNumericQueryId(req.query?.partner ?? req.query?.id);
    if (qId) canonicalPath = `/partners/${qId}`;
  } else if (baseCanonicalPath === '/library') {
    const qId = pickNumericQueryId(req.query?.item ?? req.query?.id);
    if (qId) canonicalPath = `/library/${qId}`;
  } else if (baseCanonicalPath === '/updates') {
    const qId = pickNumericQueryId(req.query?.id ?? req.query?.u);
    if (qId) canonicalPath = `/updates/${qId}`;
  }

  const siteName = 'جيل رقمي آمن | SAFE DIGITAL GENERATION';
  const websiteShortName = 'جيل رقمي آمن';
  const siteTitleShort = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
  const defaultTitle =
    settings.seo_title || 'مبادرة جيل رقمي آمن — معًا لمستقبل رقمي آمن | SAFE DIGITAL GENERATION';
  const defaultDesc =
    settings.seo_description ||
    'المنصة الرسمية لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن (1279 لسنة 2025) بوزارة التضامن الاجتماعي للتوعية بالأمن السيبراني والبرمجة والذكاء الاصطناعي.';

  const rawFavSetting = String(settings.favicon_url || '').trim();
  const isDefaultFavicon =
    !rawFavSetting ||
    rawFavSetting === '/icons/logo-192.png' ||
    rawFavSetting.includes('FB_IMG_1789831319399_ac126220');
  const rawMainLogoSetting = String(settings.logo_url || '').trim();
  const isDefaultMainLogo = !rawMainLogoSetting || rawMainLogoSetting.includes('FB_IMG_1789831319399_ac126220');

  const faviconUrl = isDefaultFavicon ? '/icons/logo-192.png' : toPublicUrl(rawFavSetting, baseUrl);
  const orgLogoUrl = isDefaultMainLogo ? `${baseUrl}/icons/logo-512.png` : toPublicUrl(rawMainLogoSetting, baseUrl);
  const defaultShareImage = toPublicUrl(settings.og_image_url || settings.logo_url, baseUrl);

  const routeMetaMap: Record<string, { title: string; desc: string; breadcrumbLabel: string; noindex?: boolean }> = {
    '/': {
      title: defaultTitle,
      desc: defaultDesc,
      breadcrumbLabel: 'الرئيسية'
    },
    '/about': {
      title: `من نحن والرؤية والرسالة | ${siteTitleShort}`,
      desc:
        settings.about_summary_ar ||
        'تعرف على مبادرة جيل رقمي آمن ورؤيتها ورسالتها وقيمها تحت مظلة الاتحاد النوعي حكاية وطن المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي.',
      breadcrumbLabel: 'من نحن والرؤية'
    },
    '/goals': {
      title: `الأهداف الاستراتيجية للمبادرة | ${siteTitleShort}`,
      desc: 'الأهداف الاستراتيجية الاثنا عشر لمبادرة جيل رقمي آمن في نشر الوعي بالأمن السيبراني، مكافحة التنمر الإلكتروني، دعم البرمجة والذكاء الاصطناعي والمواطنة الرقمية.',
      breadcrumbLabel: 'أهداف المبادرة'
    },
    '/leadership': {
      title: `قيادات المبادرة والهيكل التنظيمي | ${siteTitleShort}`,
      desc: 'تعرف على القيادات التنفيذية العليا ونواب ومساعدي رئيس المبادرة ومجالس اللجان التخصصية في مبادرة جيل رقمي آمن.',
      breadcrumbLabel: 'قيادات المبادرة'
    },
    '/org-structure': {
      title: `الهيكل الإداري والتنظيمي | ${siteTitleShort}`,
      desc: 'التسلسل القيادي والهيكل التنظيمي الرسمي لمبادرة جيل رقمي آمن: القيادة العليا ورؤساء ونواب ومساعدو اللجان الـ 13 وفرق العمل التخصصية.',
      breadcrumbLabel: 'الهيكل التنظيمي'
    },
    '/committees': {
      title: `اللجان وفرق العمل الـ 13 | ${siteTitleShort}`,
      desc: 'استكشف اللجان التخصصية وفرق العمل الـ 13 في مبادرة جيل رقمي آمن وتعرف على أهداف ومهام وشروط الانضمام لكل لجنة.',
      breadcrumbLabel: 'اللجان وفرق العمل'
    },
    '/events': {
      title: `الأنشطة والفعاليات | ${siteTitleShort}`,
      desc: 'جدول الندوات وورش العمل والمؤتمرات والحملات التوعوية لمبادرة جيل رقمي آمن مع إمكانية تسجيل الحضور إلكترونيًا.',
      breadcrumbLabel: 'الأنشطة والفعاليات'
    },
    '/news-and-events': {
      title: `الأخبار والأنشطة والفعاليات | ${siteTitleShort}`,
      desc: 'تابع أحدث أخبار وبيانات مبادرة جيل رقمي آمن والفعاليات والأنشطة والندوات القادمة في مختلف محافظات مصر.',
      breadcrumbLabel: 'الأخبار والفعاليات'
    },
    '/trainings': {
      title: `البرامج التدريبية المتخصصة | ${siteTitleShort}`,
      desc: 'برامج ومسارات تدريبية مجانية متخصصة في الأمن السيبراني والبرمجة والذكاء الاصطناعي والسلامة الرقمية بشهادات إلكترونية معتمدة.',
      breadcrumbLabel: 'البرامج التدريبية'
    },
    '/courses': {
      title: `أكاديمية التدريب والدورات المعتمدة | ${siteTitleShort}`,
      desc: 'تصفح الدورات التدريبية المعتمدة داخل أكاديمية مبادرة جيل رقمي آمن وقدّم طلب الالتحاق الإلكتروني لمتابعة الدروس والشهادات.',
      breadcrumbLabel: 'أكاديمية التدريب والدورات'
    },
    '/verify-certificate': {
      title: `التحقق من الشهادات التدريبية | ${siteTitleShort}`,
      desc: 'بوابة التحقق الرقمي الفوري من صحة وموثوقية الشهادات التدريبية المعتمدة الصادرة عن مبادرة جيل رقمي آمن.',
      breadcrumbLabel: 'التحقق من الشهادات'
    },
    '/news': {
      title: `الأخبار والبيانات الإعلامية | ${siteTitleShort}`,
      desc: 'المركز الإعلامي الرسمي والتغطيات الإخبارية والبيانات والفاعليات الخاصة بمبادرة جيل رقمي آمن تحت مظلة حكاية وطن.',
      breadcrumbLabel: 'الأخبار والبيانات'
    },
    '/projects': {
      title: `المبادرات والمشروعات المجتمعية | ${siteTitleShort}`,
      desc: 'المبادرات والمشروعات التنموية والتقنية لمبادرة جيل رقمي آمن في المدارس والجامعات ومراكز الشباب لخدمة المجتمع.',
      breadcrumbLabel: 'المبادرات والمشروعات'
    },
    '/gallery': {
      title: `معرض الصور والفيديوهات | ${siteTitleShort}`,
      desc: 'التوثيق البصري والصور والفيديوهات لفعاليات وورش عمل ومؤتمرات ومشاركات مبادرة جيل رقمي آمن في مختلف المحافظات.',
      breadcrumbLabel: 'معرض الصور والفيديوهات'
    },
    '/join': {
      title: `انضم إلى المبادرة (العضوية والتطوع) | ${siteTitleShort}`,
      desc: 'قدّم طلب الانضمام والتطوع في مبادرة جيل رقمي آمن واختر لجنتك التخصصية وتابع حالة طلبك واعتماد عضويتك إلكترونيًا.',
      breadcrumbLabel: 'انضم إلى المبادرة'
    },
    '/trainers/join': {
      title: `استمارة التسجيل للانضمام إلى فريق المدربين المعتمدين | ${siteTitleShort}`,
      desc: 'تفتح مبادرة جيل رقمي آمن باب التسجيل للمتخصصين والخبراء وأصحاب الكفاءات الراغبين في الانضمام إلى فريق المدربين المعتمدين في التكنولوجيا والأمن الرقمي والذكاء الاصطناعي والبرمجة.',
      breadcrumbLabel: 'التسجيل في فريق المدربين المعتمدين'
    },
    '/partners': {
      title: `الشركاء والمظلة الرسمية | ${siteTitleShort}`,
      desc: 'تعرف على الجهات الرسمية والشركاء والداعمين لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن بوزارة التضامن الاجتماعي.',
      breadcrumbLabel: 'الشركاء والداعمون'
    },
    '/library': {
      title: `المكتبة الرقمية والأدلة التوعوية | ${siteTitleShort}`,
      desc: 'أدلة السلامة الرقمية ومكافحة التنمر الإلكتروني وحقائب التوعية ومصادر تعلم البرمجة والذكاء الاصطناعي في المكتبة الرقمية للمبادرة.',
      breadcrumbLabel: 'المكتبة الرقمية'
    },
    '/contact': {
      title: `تواصل معنا | ${siteTitleShort}`,
      desc: 'تواصل مباشرة مع إدارة مبادرة جيل رقمي آمن للاستفسارات والشراكات المؤسسية والتعاون التدريبي والتوعوي عبر القنوات الرسمية.',
      breadcrumbLabel: 'تواصل معنا'
    },
    '/verify': {
      title: `التحقق من الكارنيه والشهادات | ${siteTitleShort}`,
      desc: 'بوابة التحقق الرقمي الفوري من صحة كارنيه العضوية والشهادات الصادرة عن مبادرة جيل رقمي آمن عبر رمز QR أو رقم العضوية.',
      breadcrumbLabel: 'التحقق من العضوية والشهادات'
    },
    '/registration-status': {
      title: `الاستعلام عن حالة طلب التدريب | ${siteTitleShort}`,
      desc: 'استعلم عن حالة طلب التحاقك بالبرامج التدريبية داخل مبادرة جيل رقمي آمن.',
      breadcrumbLabel: 'حالة التسجيل',
      noindex: true
    },
    '/student-portal': {
      title: `بوابة المتدرب | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'بوابة المتدرب',
      noindex: true
    },
    '/student-portal/academy': {
      title: `الأكاديمية التدريبية | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'الأكاديمية التدريبية',
      noindex: true
    },
    '/academy': {
      title: `قاعة المحاضرات المباشرة | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'قاعة المحاضرات',
      noindex: true
    },
    '/instructor': {
      title: `بوابة المدرب | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'بوابة المدرب',
      noindex: true
    },
    '/admin': {
      title: `لوحة الإدارة | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'لوحة الإدارة',
      noindex: true
    },
    '/dashboard': {
      title: `لوحة التحكم | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'لوحة التحكم',
      noindex: true
    },
    '/login': {
      title: `تسجيل الدخول | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'تسجيل الدخول',
      noindex: true
    },
    '/member': {
      title: `بوابة العضو والكارنيه الإلكتروني | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'بوابة العضو',
      noindex: true
    },
    '/member/academy': {
      title: `أكاديميتي التدريبية | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'أكاديميتي التدريبية',
      noindex: true
    },
    '/my-certificates': {
      title: `شهاداتي التدريبية | ${siteTitleShort}`,
      desc: defaultDesc,
      breadcrumbLabel: 'شهاداتي التدريبية',
      noindex: true
    },
    '/unsubscribe': {
      title: `إلغاء الاشتراك من النشرة البريدية | ${siteTitleShort}`,
      desc: 'إدارة تفضيلات الاشتراك في النشرة البريدية لمبادرة جيل رقمي آمن.',
      breadcrumbLabel: 'إلغاء الاشتراك',
      noindex: true
    }
  };

  let pageTitle = routeMetaMap[canonicalPath]?.title || defaultTitle;
  let pageDesc = routeMetaMap[canonicalPath]?.desc || defaultDesc;
  let pageHeading = routeMetaMap[canonicalPath]?.breadcrumbLabel || siteTitleShort;
  let canonicalUrl = canonicalPath === '/' ? `${baseUrl}/` : `${baseUrl}${canonicalPath}`;
  let ogType: 'website' | 'article' = 'website';
  let ogImage = defaultShareImage;
  let ogImageAlt = siteTitleShort;
  const isPortalSubroute =
    canonicalPath.startsWith('/student-portal') ||
    canonicalPath.startsWith('/academy') ||
    canonicalPath.startsWith('/instructor') ||
    canonicalPath.startsWith('/admin') ||
    canonicalPath.startsWith('/member') ||
    /^\/courses\/\d+\/(register|apply)$/.test(canonicalPath);
  let robotsContent = routeMetaMap[canonicalPath]?.noindex || isPortalSubroute ? 'noindex, nofollow' : 'index, follow';
  let httpStatus = 200;
  let routeMatched = Boolean(routeMetaMap[canonicalPath]) || isPortalSubroute;
  let extraMeta = '';

  const breadcrumbItems: { name: string; item: string }[] = [{ name: 'الرئيسية', item: `${baseUrl}/` }];
  if (canonicalPath !== '/' && routeMetaMap[canonicalPath] && !routeMetaMap[canonicalPath].noindex) {
    breadcrumbItems.push({
      name: routeMetaMap[canonicalPath].breadcrumbLabel,
      item: canonicalUrl
    });
  }

  const sameAs = [settings.facebook_url, settings.instagram_url, settings.tiktok_url].filter((u) => Boolean(u && u.trim()));
  const logoImageObject: Record<string, unknown> = {
    '@type': 'ImageObject',
    '@id': `${baseUrl}/#logo`,
    inLanguage: 'ar',
    url: orgLogoUrl,
    contentUrl: orgLogoUrl,
    caption: siteName
  };
  if (isDefaultMainLogo) {
    logoImageObject.width = 512;
    logoImageObject.height = 512;
  }

  const orgSchema: Record<string, unknown> = {
    '@type': 'Organization',
    '@id': `${baseUrl}/#organization`,
    name: siteName,
    legalName: siteTitleShort,
    alternateName: ['مبادرة جيل رقمي آمن', settings.site_name_en || 'Safe Digital Generation Initiative'],
    url: `${baseUrl}/`,
    slogan: settings.site_slogan_ar || 'معًا لمستقبل رقمي آمن',
    logo: logoImageObject,
    image: { '@id': `${baseUrl}/#logo` },
    email: settings.email || 'generationdigitalsafe@gmail.com',
    telephone: settings.phone || '+201277714301',
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: settings.phone || '+201277714301',
      email: settings.email || 'generationdigitalsafe@gmail.com',
      contactType: 'customer support',
      availableLanguage: ['Arabic', 'English']
    },
    parentOrganization: {
      '@type': 'Organization',
      name: 'الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن)',
      url: String(settings.umbrella_website_url || '').trim() || 'https://hekayetwatan.net'
    },
    sameAs
  };

  const websiteSchema: Record<string, unknown> = {
    '@type': 'WebSite',
    '@id': `${baseUrl}/#website`,
    url: `${baseUrl}/`,
    name: websiteShortName,
    alternateName: siteName,
    description: defaultDesc,
    publisher: { '@id': `${baseUrl}/#organization` },
    inLanguage: 'ar'
  };

  const graphItems: Record<string, unknown>[] = [orgSchema, websiteSchema];

  function safeDecode(val: string): string {
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  }

  function isVideoOnlyUrl(url: string | undefined | null): boolean {
    const u = String(url || '').trim().toLowerCase();
    if (!u) return false;
    return /(youtube\.com|youtu\.be|vimeo\.com|\.(mp4|webm|mov|m4v)(\?|$))/i.test(u);
  }

  function extractYoutubeThumb(url: string | undefined | null): string {
    const raw = String(url || '').trim();
    if (!raw) return '';
    const match = raw.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    return match ? `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg` : '';
  }

  function extractFirstGalleryImage(raw: string | undefined | null): string {
    if (!raw) return '';
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return '';
      for (const entry of parsed) {
        const url = typeof entry === 'string' ? entry.trim() : entry && typeof entry === 'object' && entry.url ? String(entry.url).trim() : '';
        if (url && !isVideoOnlyUrl(url)) return url;
      }
      return '';
    } catch {
      return '';
    }
  }

  function resolveGalleryShareImage(g: any): string {
    const thumb = String(g?.thumbnail_url || '').trim();
    const rawUrl = String(g?.url || '').trim();
    if (thumb && !isVideoOnlyUrl(thumb)) return thumb;
    const yt = extractYoutubeThumb(rawUrl) || extractYoutubeThumb(thumb);
    if (yt) return yt;
    if (rawUrl && !isVideoOnlyUrl(rawUrl)) return rawUrl;
    return '';
  }

  function resolveUpdateSourceImage(upd: any): string {
    const direct = String(upd?.image_url || '').trim();
    if (direct && !isVideoOnlyUrl(direct)) return direct;
    const [kind, rawId] = String(upd?.source_key || '').split(':');
    const itemId = Number(rawId);
    if (!Number.isFinite(itemId) || itemId <= 0) return '';
    if (kind === 'news') {
      const r = db.prepare('SELECT share_image_url, cover_image, gallery_json, logo_url FROM news WHERE id = ?').get(itemId) as any;
      return r ? r.share_image_url || r.cover_image || extractFirstGalleryImage(r.gallery_json) || r.logo_url || '' : '';
    }
    if (kind === 'event') {
      const r = db.prepare('SELECT share_image_url, cover_image, gallery_json, logo_url FROM events WHERE id = ?').get(itemId) as any;
      return r ? r.share_image_url || r.cover_image || extractFirstGalleryImage(r.gallery_json) || r.logo_url || '' : '';
    }
    if (kind === 'training') {
      const r = db.prepare('SELECT cover_image FROM trainings WHERE id = ?').get(itemId) as any;
      return r?.cover_image || '';
    }
    if (kind === 'project') {
      const r = db.prepare('SELECT share_image_url, cover_image, gallery_json, logo_url FROM projects WHERE id = ?').get(itemId) as any;
      return r ? r.share_image_url || r.cover_image || extractFirstGalleryImage(r.gallery_json) || r.logo_url || '' : '';
    }
    if (kind === 'partner') {
      const r = db.prepare('SELECT logo_url FROM partners WHERE id = ?').get(itemId) as any;
      return r?.logo_url || '';
    }
    if (kind === 'library') {
      const r = db.prepare('SELECT cover_image FROM digital_library WHERE id = ?').get(itemId) as any;
      return r?.cover_image || '';
    }
    if (kind === 'committee') {
      const r = db.prepare('SELECT logo_url FROM committees WHERE id = ?').get(itemId) as any;
      return r?.logo_url || '';
    }
    return '';
  }

  // Dynamic News Article Route (/news/:slug)
  const newsMatch = canonicalPath.match(/^\/news\/([^/]+)$/);
  if (newsMatch) {
    routeMatched = true;
    const slug = safeDecode(newsMatch[1]);
    const item = db.prepare("SELECT * FROM news WHERE slug = ? AND status = 'published'").get(slug) as any;
    if (item) {
      ogType = 'article';
      canonicalUrl = `${baseUrl}/news/${encodeURIComponent(item.slug)}`;
      pageTitle = `${item.title_ar} | ${siteTitleShort}`;
      pageHeading = item.title_ar;
      pageDesc = (item.excerpt_ar || item.content_ar || '').replace(/\s+/g, ' ').trim().slice(0, 160) || defaultDesc;
      const chosenRawImg =
        item.share_image_url ||
        item.cover_image ||
        extractFirstGalleryImage(item.gallery_json) ||
        item.logo_url ||
        settings.og_image_url ||
        settings.logo_url;
      ogImage = toPublicUrl(chosenRawImg, baseUrl);
      ogImageAlt = item.cover_alt || item.title_ar;
      breadcrumbItems.push({ name: 'الأخبار والبيانات', item: `${baseUrl}/news` });
      breadcrumbItems.push({ name: item.title_ar, item: canonicalUrl });
      extraMeta = `
    <meta property="article:published_time" content="${escHtml(item.published_at || '')}" />
    <meta property="article:modified_time" content="${escHtml(item.updated_at || item.published_at || '')}" />
    <meta property="article:section" content="${escHtml(item.category || 'أخبار المبادرة')}" />`;

      graphItems.push({
        '@type': 'NewsArticle',
        mainEntityOfPage: canonicalUrl,
        headline: item.title_ar,
        description: pageDesc,
        image: [ogImage],
        datePublished: item.published_at,
        dateModified: item.updated_at || item.published_at,
        author: {
          '@type': 'Organization',
          name: item.department_ar || item.author_name || siteName
        },
        publisher: {
          '@id': `${baseUrl}/#organization`
        },
        articleSection: item.category || 'أخبار المبادرة',
        keywords: item.keywords || ''
      });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `الخبر غير موجود | ${siteTitleShort}`;
    }
  }

  // Dynamic Committee Route (/committees/:slug)
  const committeeMatch = canonicalPath.match(/^\/committees\/([^/]+)$/);
  if (committeeMatch) {
    routeMatched = true;
    const slug = resolveCommitteeSlug(safeDecode(committeeMatch[1]));
    const com = db.prepare('SELECT * FROM committees WHERE slug = ? AND is_active = 1').get(slug) as any;
    if (com) {
      canonicalUrl = `${baseUrl}/committees/${encodeURIComponent(com.slug)}`;
      pageTitle = `${com.name_ar} | ${siteTitleShort}`;
      pageHeading = com.name_ar;
      pageDesc = (com.description_ar || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 160);
      ogImage = toPublicUrl(com.logo_url || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = com.name_ar;
      breadcrumbItems.push({ name: 'اللجان وفرق العمل', item: `${baseUrl}/committees` });
      breadcrumbItems.push({ name: com.name_ar, item: canonicalUrl });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `اللجنة غير موجودة | ${siteTitleShort}`;
    }
  }

  // Dynamic Event Route (/events/:id)
  const eventMatch = canonicalPath.match(/^\/events\/(\d+)$/);
  if (eventMatch) {
    routeMatched = true;
    const evId = Number(eventMatch[1]);
    const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(evId) as any;
    if (ev) {
      canonicalUrl = `${baseUrl}/events/${ev.id}`;
      pageTitle = `${ev.title_ar} | ${siteTitleShort}`;
      pageHeading = ev.title_ar;
      pageDesc = (ev.description_ar || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 160);
      ogImage = toPublicUrl(
        ev.share_image_url || ev.cover_image || extractFirstGalleryImage(ev.gallery_json) || ev.logo_url || settings.og_image_url || settings.logo_url,
        baseUrl
      );
      ogImageAlt = ev.cover_alt || ev.title_ar;
      breadcrumbItems.push({ name: 'الأنشطة والفعاليات', item: `${baseUrl}/events` });
      breadcrumbItems.push({ name: ev.title_ar, item: canonicalUrl });
      graphItems.push({
        '@type': 'Event',
        name: ev.title_ar,
        description: pageDesc,
        startDate: ev.event_date,
        image: [ogImage],
        url: canonicalUrl,
        eventStatus: 'https://schema.org/EventScheduled',
        location: {
          '@type': 'Place',
          name: ev.location || 'مصر',
          address: ev.location || 'مصر'
        },
        organizer: {
          '@type': 'Organization',
          name: ev.organizer || siteName,
          url: `${baseUrl}/`
        }
      });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `الفعالية غير موجودة | ${siteTitleShort}`;
    }
  }

  // Dynamic Course / Training Route (/courses/:id or /trainings/:id)
  const courseMatch = canonicalPath.match(/^\/(?:courses|trainings)\/(\d+)$/);
  if (courseMatch) {
    routeMatched = true;
    const cId = Number(courseMatch[1]);
    const cRow = db
      .prepare('SELECT * FROM trainings WHERE id = ? AND COALESCE(is_published, 1) = 1 AND COALESCE(is_archived, 0) = 0')
      .get(cId) as any;
    if (cRow) {
      canonicalUrl = `${baseUrl}/courses/${cRow.id}`;
      pageTitle = `${cRow.title_ar} | ${siteTitleShort}`;
      pageHeading = cRow.title_ar;
      pageDesc = (cRow.summary_ar || cRow.description_ar || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 160);
      ogImage = toPublicUrl(cRow.cover_image || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = cRow.title_ar;
      breadcrumbItems.push({ name: 'أكاديمية التدريب والدورات', item: `${baseUrl}/courses` });
      breadcrumbItems.push({ name: cRow.title_ar, item: canonicalUrl });
      graphItems.push({
        '@type': 'Course',
        name: cRow.title_ar,
        description: pageDesc,
        url: canonicalUrl,
        image: [ogImage],
        inLanguage: 'ar',
        provider: {
          '@id': `${baseUrl}/#organization`
        },
        hasCourseInstance: {
          '@type': 'CourseInstance',
          courseMode: cRow.delivery_mode === 'online' ? 'online' : cRow.delivery_mode === 'onsite' ? 'onsite' : 'blended',
          startDate: cRow.start_date || undefined
        }
      });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `الدورة غير موجودة | ${siteTitleShort}`;
    }
  }

  // Dynamic Project Route (/projects/:id)
  const projectMatch = canonicalPath.match(/^\/projects\/(\d+)$/);
  if (projectMatch) {
    routeMatched = true;
    const prId = Number(projectMatch[1]);
    const pr = db.prepare('SELECT * FROM projects WHERE id = ?').get(prId) as any;
    if (pr) {
      ogType = 'article';
      canonicalUrl = `${baseUrl}/projects/${pr.id}`;
      pageTitle = `${pr.title_ar} | ${siteTitleShort}`;
      pageHeading = pr.title_ar;
      pageDesc = (pr.results_ar || pr.description_ar || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 160);
      ogImage = toPublicUrl(
        pr.share_image_url || pr.cover_image || extractFirstGalleryImage(pr.gallery_json) || pr.logo_url || settings.og_image_url || settings.logo_url,
        baseUrl
      );
      ogImageAlt = pr.cover_alt || pr.title_ar;
      breadcrumbItems.push({ name: 'المبادرات والمشروعات', item: `${baseUrl}/projects` });
      breadcrumbItems.push({ name: pr.title_ar, item: canonicalUrl });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `المشروع غير موجود | ${siteTitleShort}`;
    }
  }

  // Dynamic Gallery Media Route (/gallery/:id)
  const galleryMatch = canonicalPath.match(/^\/gallery\/(\d+)$/);
  if (galleryMatch) {
    routeMatched = true;
    const gId = Number(galleryMatch[1]);
    const gRow = db.prepare('SELECT * FROM gallery WHERE id = ?').get(gId) as any;
    if (gRow) {
      canonicalUrl = `${baseUrl}/gallery/${gRow.id}`;
      pageTitle = `${gRow.title_ar} | ${siteTitleShort}`;
      pageHeading = gRow.title_ar;
      pageDesc = (gRow.caption_ar || gRow.alt_text || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 160);
      const chosenGalleryImg = resolveGalleryShareImage(gRow);
      ogImage = toPublicUrl(chosenGalleryImg || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = gRow.alt_text || gRow.title_ar;
      breadcrumbItems.push({ name: 'معرض الصور والفيديوهات', item: `${baseUrl}/gallery` });
      breadcrumbItems.push({ name: gRow.title_ar, item: canonicalUrl });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `العنصر غير موجود | ${siteTitleShort}`;
    }
  }

  // Dynamic Partner Route (/partners/:id)
  const partnerMatch = canonicalPath.match(/^\/partners\/(\d+)$/);
  if (partnerMatch) {
    routeMatched = true;
    const pId = Number(partnerMatch[1]);
    const pRow = db.prepare('SELECT * FROM partners WHERE id = ? AND is_visible = 1').get(pId) as any;
    if (pRow) {
      canonicalUrl = `${baseUrl}/partners/${pRow.id}`;
      pageTitle = `${pRow.name_ar} | شركاء ${siteTitleShort}`;
      pageHeading = pRow.name_ar;
      pageDesc = (pRow.description_ar || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 160);
      ogImage = toPublicUrl(pRow.logo_url || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = pRow.name_ar;
      breadcrumbItems.push({ name: 'الشركاء والداعمون', item: `${baseUrl}/partners` });
      breadcrumbItems.push({ name: pRow.name_ar, item: canonicalUrl });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `الشريك غير موجود | ${siteTitleShort}`;
    }
  }

  // Dynamic Digital Library Route (/library/:id)
  const libraryMatch = canonicalPath.match(/^\/library\/(\d+)$/);
  if (libraryMatch) {
    routeMatched = true;
    const libId = Number(libraryMatch[1]);
    const libRow = db.prepare('SELECT * FROM digital_library WHERE id = ? AND is_published = 1').get(libId) as any;
    if (libRow) {
      ogType = 'article';
      canonicalUrl = `${baseUrl}/library/${libRow.id}`;
      pageTitle = `${libRow.title_ar} | المكتبة الرقمية`;
      pageHeading = libRow.title_ar;
      pageDesc = (libRow.description_ar || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 160);
      ogImage = toPublicUrl(libRow.cover_image || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = libRow.title_ar;
      breadcrumbItems.push({ name: 'المكتبة الرقمية', item: `${baseUrl}/library` });
      breadcrumbItems.push({ name: libRow.title_ar, item: canonicalUrl });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `المحتوى غير موجود | ${siteTitleShort}`;
    }
  }

  // Dynamic Site Update Route (/updates/:id)
  const updateMatch = canonicalPath.match(/^\/updates\/(\d+)$/);
  if (updateMatch) {
    routeMatched = true;
    const updId = Number(updateMatch[1]);
    const upd = db.prepare('SELECT * FROM site_updates WHERE id = ? AND is_published = 1').get(updId) as any;
    if (upd) {
      ogType = 'article';
      canonicalUrl = `${baseUrl}/updates/${upd.id}`;
      pageTitle = `${upd.title_ar} | ${siteTitleShort}`;
      pageHeading = upd.title_ar;
      pageDesc = (upd.summary_ar || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 160);
      const updImg = resolveUpdateSourceImage(upd);
      ogImage = toPublicUrl(updImg || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = upd.title_ar;
      breadcrumbItems.push({ name: 'تحديثات المبادرة', item: `${baseUrl}/news-and-events` });
      breadcrumbItems.push({ name: upd.title_ar, item: canonicalUrl });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `التحديث غير موجود | ${siteTitleShort}`;
    }
  }

  // Dynamic Leadership Member Route (/leadership/:id)
  const leadershipMatch = canonicalPath.match(/^\/leadership\/(\d+)$/);
  if (leadershipMatch) {
    routeMatched = true;
    const ldrId = Number(leadershipMatch[1]);
    const ldr = db.prepare('SELECT * FROM leadership WHERE id = ? AND is_active = 1').get(ldrId) as any;
    if (ldr) {
      canonicalUrl = `${baseUrl}/leadership/${ldr.id}`;
      pageTitle = `${ldr.name_ar} — ${ldr.role_ar} | ${siteTitleShort}`;
      pageHeading = ldr.name_ar;
      pageDesc = (ldr.bio_ar || `${ldr.name_ar} — ${ldr.role_ar}`).replace(/\s+/g, ' ').trim().slice(0, 160);
      ogImage = toPublicUrl(ldr.avatar_url || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = ldr.name_ar;
      breadcrumbItems.push({ name: 'قيادات المبادرة', item: `${baseUrl}/leadership` });
      breadcrumbItems.push({ name: ldr.name_ar, item: canonicalUrl });
    } else {
      robotsContent = 'noindex, nofollow';
      httpStatus = 404;
      pageTitle = `القيادة غير موجودة | ${siteTitleShort}`;
    }
  }

  if (!routeMatched) {
    robotsContent = 'noindex, nofollow';
    httpStatus = 404;
    pageTitle = `الصفحة غير موجودة | ${siteTitleShort}`;
  }

  // Structured data for Events & News-and-Events list pages
  if (canonicalPath === '/events' || canonicalPath === '/news-and-events') {
    const upcomingEvents = db.prepare('SELECT * FROM events ORDER BY event_date DESC LIMIT 10').all() as any[];
    for (const ev of upcomingEvents) {
      graphItems.push({
        '@type': 'Event',
        name: ev.title_ar,
        description: (ev.description_ar || '').replace(/\s+/g, ' ').trim().slice(0, 160),
        startDate: ev.event_date,
        url: `${baseUrl}/events/${ev.id}`,
        image: [toPublicUrl(ev.cover_image || settings.og_image_url || settings.logo_url, baseUrl)],
        location: {
          '@type': 'Place',
          name: ev.location || 'مصر'
        },
        organizer: { '@id': `${baseUrl}/#organization` }
      });
    }
  }

  // Structured data for Courses / Trainings catalogs
  if (canonicalPath === '/courses' || canonicalPath === '/trainings') {
    const courseRows = db
      .prepare('SELECT * FROM trainings WHERE COALESCE(is_published, 1) = 1 AND COALESCE(is_archived, 0) = 0 ORDER BY id DESC LIMIT 12')
      .all() as any[];
    if (courseRows.length > 0) {
      graphItems.push({
        '@type': 'ItemList',
        itemListElement: courseRows.map((c, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'Course',
            name: c.title_ar,
            description: (c.summary_ar || c.description_ar || '').replace(/\s+/g, ' ').trim().slice(0, 160),
            url: `${baseUrl}/courses/${c.id}`,
            provider: { '@id': `${baseUrl}/#organization` }
          }
        }))
      });
    }
  }

  function escHtml(s: string): string {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  const favMime = guessImageMime(faviconUrl);
  const ogImgEsc = escHtml(ogImage);
  const ogImageMime = guessImageMime(ogImage);
  const isOfficialSquareLogo = ogImage.includes('FB_IMG_1789831319399_ac126220') || ogImage.includes('/icons/logo-512.png');
  const isNoindex = robotsContent.includes('noindex');

  if (!isNoindex) {
    graphItems.push({
      '@type': 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: pageTitle,
      description: pageDesc,
      isPartOf: { '@id': `${baseUrl}/#website` },
      about: { '@id': `${baseUrl}/#organization` },
      primaryImageOfPage: {
        '@type': 'ImageObject',
        url: ogImage
      },
      inLanguage: 'ar'
    });

    if (breadcrumbItems.length > 1) {
      graphItems.push({
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: breadcrumbItems.map((b, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: b.name,
          item: b.item
        }))
      });
    }
  }

  const safeSchemaJson = JSON.stringify({ '@context': 'https://schema.org', '@graph': graphItems }).replace(/</g, '\\u003c');

  let pageKeywords =
    'مبادرة جيل رقمي آمن, جيل رقمي آمن, SAFE DIGITAL GENERATION, حكاية وطن, وزارة التضامن الاجتماعي, الأمن السيبراني, التوعية الرقمية, الذكاء الاصطناعي, البرمجة للشباب';
  if (newsMatch) {
    const slug = safeDecode(newsMatch[1]);
    const kwRow = db.prepare("SELECT keywords FROM news WHERE slug = ? AND status = 'published'").get(slug) as { keywords?: string } | undefined;
    if (kwRow?.keywords) pageKeywords = kwRow.keywords;
  }

  const iconLinksHtml = isDefaultFavicon
    ? `<link rel="icon" type="image/png" sizes="48x48" href="/icons/logo-48.png" />
    <link rel="icon" type="image/png" sizes="96x96" href="/icons/logo-96.png" />
    <link rel="icon" type="image/png" sizes="144x144" href="/icons/logo-144.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="/icons/logo-192.png" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="apple-touch-icon" sizes="192x192" href="/icons/logo-192.png" />`
    : `<link rel="icon" type="${escHtml(favMime)}" href="${escHtml(faviconUrl)}" />
    <link rel="icon" type="image/png" sizes="48x48" href="/icons/logo-48.png" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="apple-touch-icon" href="${escHtml(faviconUrl)}" />`;

  const ogDimsHtml = ogImage.includes('FB_IMG_1789831319399_ac126220')
    ? `\n    <meta property="og:image:width" content="1254" />\n    <meta property="og:image:height" content="1254" />`
    : ogImage.includes('/icons/logo-512.png')
      ? `\n    <meta property="og:image:width" content="512" />\n    <meta property="og:image:height" content="512" />`
      : '';

  const thumbnailUrl = isOfficialSquareLogo ? `${baseUrl}/icons/logo-512.png` : ogImage;

  const metaBlock = `
    <title>${escHtml(pageTitle)}</title>
    <meta name="description" content="${escHtml(pageDesc)}" />
    <meta name="keywords" content="${escHtml(pageKeywords)}" />
    <meta name="robots" content="${escHtml(robotsContent)}" />
    <link rel="canonical" href="${escHtml(canonicalUrl)}" />
    <link rel="alternate" type="application/rss+xml" title="${escHtml(siteTitleShort)} — RSS Feed" href="${escHtml(`${baseUrl}/rss.xml`)}" />
    ${iconLinksHtml}
    <link rel="manifest" href="/manifest.webmanifest" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:locale" content="ar_EG" />
    <meta property="og:site_name" content="${escHtml(siteName)}" />
    <meta property="og:url" content="${escHtml(canonicalUrl)}" />
    <meta property="og:title" content="${escHtml(pageTitle)}" />
    <meta property="og:description" content="${escHtml(pageDesc)}" />
    <meta property="og:image" content="${ogImgEsc}" />${
      ogImage.startsWith('https://') ? `\n    <meta property="og:image:secure_url" content="${ogImgEsc}" />` : ''
    }
    <meta property="og:image:type" content="${escHtml(ogImageMime)}" />${ogDimsHtml}
    <meta property="og:image:alt" content="${escHtml(ogImageAlt)}" />
    <meta name="thumbnail" content="${escHtml(thumbnailUrl)}" />${extraMeta}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escHtml(pageTitle)}" />
    <meta name="twitter:description" content="${escHtml(pageDesc)}" />
    <meta name="twitter:image" content="${ogImgEsc}" />
    <meta name="twitter:image:alt" content="${escHtml(ogImageAlt)}" />
    <script type="application/ld+json">${safeSchemaJson}</script>
  `;

  let outputHtml = html
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta[^>]+name="description"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="keywords"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="robots"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="thumbnail"[^>]*>/gi, '')
    .replace(/<meta[^>]+property="og:[^"]+"[^>]*>/gi, '')
    .replace(/<meta[^>]+property="article:[^"]+"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="twitter:[^"]+"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="canonical"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="alternate"[^>]+application\/rss\+xml[^>]*>/gi, '')
    .replace(/<link[^>]+rel="icon"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="shortcut icon"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="apple-touch-icon"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="manifest"[^>]*>/gi, '')
    .replace(/<script[^>]+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace('</head>', `${metaBlock}\n  </head>`);

  if (!isNoindex) {
    const ssrFallbackHtml = buildSsrFallbackHtml(canonicalPath, pageHeading, pageDesc, settings);
    outputHtml = outputHtml.replace('<div id="root"></div>', `<div id="root">${ssrFallbackHtml}</div>`);
  }

  return { html: outputHtml, noindex: isNoindex, httpStatus };
}

async function startServer() {
  try {
    syncPublicSeoFiles();
  } catch (err) {
    console.warn('SEO file sync warning:', err);
  }

  // Canonicalize /index.html and /index.htm to / with 301 before static/Vite middleware
  app.get(['/index.html', '/index.htm'], (req, res) => {
    const qIdx = req.originalUrl.indexOf('?');
    const qs = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';
    res.redirect(301, `/${qs}`);
  });

  // Return clean 404 JSON for unmatched API routes before SPA HTML fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'نقطة النهاية غير موجودة' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom'
    });
    app.use(vite.middlewares);
    app.use(['/uploads', '/icons'], (_req, res) => {
      res.status(404).set({ 'X-Robots-Tag': 'noindex, nofollow' }).type('text/plain; charset=utf-8').send('Not found');
    });
    app.get('*', async (req, res, next) => {
      try {
        const template = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const { html, noindex, httpStatus } = injectDynamicSeoAndOpenGraph(transformed, req);
        res
          .status(httpStatus)
          .set({
            'Content-Type': 'text/html; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
            'X-Robots-Tag': noindex ? 'noindex, nofollow' : 'index, follow',
            'Cache-Control': noindex || httpStatus >= 400 ? 'private, no-store, no-cache' : 'public, max-age=0, must-revalidate',
            'Permissions-Policy': 'display-capture=(self), camera=(self), microphone=(self)'
          })
          .end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicDir = path.resolve(process.cwd(), 'public');
    const htmlPath = path.join(distDir, 'index.html');
    const cachedProdHtml = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '';

    app.use(express.static(distDir, { index: false }));
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir, { index: false }));
    }
    app.use(['/uploads', '/assets', '/icons'], (_req, res) => {
      res.status(404).set({ 'X-Robots-Tag': 'noindex, nofollow' }).type('text/plain; charset=utf-8').send('Not found');
    });
    app.get('*', (req, res) => {
      const baseHtml = cachedProdHtml || (fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '');
      if (!baseHtml) {
        res.status(503).type('text/plain; charset=utf-8').send('Application build not found.');
        return;
      }
      let html = baseHtml;
      let noindex = false;
      let httpStatus = 200;
      try {
        const rendered = injectDynamicSeoAndOpenGraph(baseHtml, req);
        html = rendered.html;
        noindex = rendered.noindex;
        httpStatus = rendered.httpStatus;
      } catch (err) {
        console.warn('SEO injection fallback:', err);
      }
      res
        .status(httpStatus)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'X-Robots-Tag': noindex ? 'noindex, nofollow' : 'index, follow',
          'Cache-Control': noindex || httpStatus >= 400 ? 'private, no-store, no-cache' : 'public, max-age=0, must-revalidate',
          'Permissions-Policy': 'display-capture=(self), camera=(self), microphone=(self)'
        })
        .end(html);
    });
  }

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err);
    if (res.headersSent) return;
    res.status(err?.status || 500).json({ error: 'حدث خطأ غير متوقع في الخادم' });
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Safe Digital Generation platform running at http://0.0.0.0:${PORT}`);
  });
  attachAcademyWebSocketServer(server);
  const stopExternalSyncBridge = startExternalLiveSyncBridge();

  const shutdown = () => {
    stopExternalSyncBridge();
    server.close(() => {
      try {
        db.close();
      } catch {
        // Ignore if already closed
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

startServer();
