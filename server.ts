import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import {
  db,
  initDatabase,
  generateSafeCode,
  generateNextMemberNumber,
  issueOrUpdateSingleCardForMember,
  saveMediaBlob,
  getMediaBlob,
  UPLOADS_DIR
} from './server/db.ts';
import { inspectUploadedMediaBuffer } from './server/mediaSafety.ts';
import {
  type AuthedRequest,
  BOOTSTRAPPED_FOUNDER_EMAILS,
  SESSION_COOKIE_NAME,
  getFreshUserSession,
  logSystemAudit,
  requireAuth,
  signSession,
  verifyFirebaseGoogleIdToken,
  verifySession
} from './server/auth.ts';
import adminRoutes from './server/routes-admin.ts';
import { initLmsDatabase } from './server/lms-db.ts';
import lmsStudentRoutes from './server/routes-lms-student.ts';
import lmsAdminRoutes from './server/routes-lms-admin.ts';
import { addLiveClient, broadcastLiveSync, getLiveRevision } from './server/liveSync.ts';
import {
  EXTERNAL_SITE_ORIGIN,
  deduplicateSiteContentTables,
  isPreviewRuntime,
  startExternalLiveSyncBridge,
  upsertPublicExternalMemberCard
} from './server/externalSync.ts';
import {
  DEFAULT_HOME_SEO_DESC,
  DEFAULT_HOME_SEO_TITLE,
  DEFAULT_KEYWORDS_AR,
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

function normalizeArabicDigits(raw: string): string {
  return String(raw || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

initDatabase();
initLmsDatabase();

const app = express();
const isProd = process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';
const PORT = isProd ? Number(process.env.PORT) || 3000 : 3000;

app.set('trust proxy', 1);
app.set('etag', false);
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use('/api', (_req, res, next) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    Pragma: 'no-cache',
    Expires: '0'
  });
  next();
});

app.get(['/health', '/api/health'], (_req, res) => {
  res.status(200).json({ ok: true });
});

// Enable Brotli & Gzip compression for text/JS/CSS/JSON/SVG/XML responses (excluding SSE & binary assets)
app.use((req, res, next) => {
  if (req.method === 'HEAD' || req.path === '/api/public/live-stream') {
    next();
    return;
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
  const encoding: 'br' | 'gzip' | null = acceptEncoding.includes('br')
    ? 'br'
    : acceptEncoding.includes('gzip')
      ? 'gzip'
      : null;
  if (!encoding) {
    next();
    return;
  }

  let decided = false;
  let compressor: zlib.BrotliCompress | zlib.Gzip | null = null;
  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  const shouldCompress = (extraHeaders?: Record<string, any>) => {
    if (res.statusCode === 204 || res.statusCode === 304) return false;
    if (res.getHeader('Content-Encoding') || extraHeaders?.['content-encoding'] || extraHeaders?.['Content-Encoding']) {
      return false;
    }
    const ct = String(
      extraHeaders?.['content-type'] ||
        extraHeaders?.['Content-Type'] ||
        res.getHeader('Content-Type') ||
        ''
    ).toLowerCase();
    if (!ct || ct.includes('text/event-stream')) return false;
    return /^(text\/|application\/(javascript|x-javascript|json|xml|rss\+xml|manifest\+json|xhtml\+xml)|image\/svg\+xml)/i.test(ct);
  };

  const initCompressor = (extraHeaders?: Record<string, any>) => {
    if (decided) return;
    decided = true;
    if (!shouldCompress(extraHeaders)) return;

    res.removeHeader('Content-Length');
    if (extraHeaders) {
      delete extraHeaders['content-length'];
      delete extraHeaders['Content-Length'];
    }
    res.setHeader('Content-Encoding', encoding);
    const existingVary = String(res.getHeader('Vary') || '');
    if (!existingVary.toLowerCase().includes('accept-encoding')) {
      res.setHeader('Vary', existingVary ? `${existingVary}, Accept-Encoding` : 'Accept-Encoding');
    }

    const activeCompressor =
      encoding === 'br'
        ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
        : zlib.createGzip({ level: 6 });
    compressor = activeCompressor;

    activeCompressor.on('data', (chunk: Buffer) => {
      const ok = origWrite(chunk);
      if (!ok) {
        activeCompressor.pause();
        const sock = res.socket;
        if (sock && !sock.destroyed) {
          sock.once('drain', () => {
            if (!activeCompressor.destroyed) activeCompressor.resume();
          });
        } else {
          setImmediate(() => {
            if (!activeCompressor.destroyed) activeCompressor.resume();
          });
        }
      }
    });
    activeCompressor.on('drain', () => {
      res.emit('drain');
    });
    activeCompressor.on('end', () => {
      if (!res.writableEnded) origEnd();
    });
    activeCompressor.on('error', () => {
      if (!res.writableEnded) origEnd();
    });
    res.once('close', () => {
      if (!activeCompressor.destroyed) activeCompressor.destroy();
    });
  };

  (res as any).writeHead = function (statusCode: number, reasonOrHeaders?: any, maybeHeaders?: any) {
    res.statusCode = statusCode;
    const headersObj =
      typeof reasonOrHeaders === 'object' && reasonOrHeaders !== null
        ? reasonOrHeaders
        : typeof maybeHeaders === 'object' && maybeHeaders !== null
          ? maybeHeaders
          : undefined;
    if (!decided) initCompressor(headersObj);
    if (typeof reasonOrHeaders === 'string') {
      return origWriteHead(statusCode, reasonOrHeaders, maybeHeaders);
    }
    return origWriteHead(statusCode, reasonOrHeaders);
  };

  (res as any).write = function (chunk: any, encOrCb?: any, cb?: any): boolean {
    if (!decided) initCompressor();
    if (compressor) {
      if (typeof encOrCb === 'function') return compressor.write(chunk, encOrCb);
      if (encOrCb !== undefined) return compressor.write(chunk, encOrCb, cb);
      return compressor.write(chunk, cb);
    }
    return origWrite(chunk, encOrCb, cb);
  };

  (res as any).end = function (chunk?: any, encOrCb?: any, cb?: any) {
    if (!decided) initCompressor();
    if (compressor) {
      if (typeof chunk === 'function') {
        compressor.end(chunk);
      } else if (typeof encOrCb === 'function') {
        compressor.end(chunk, encOrCb);
      } else if (encOrCb !== undefined) {
        compressor.end(chunk, encOrCb, cb);
      } else if (chunk !== undefined) {
        compressor.end(chunk, cb);
      } else {
        compressor.end();
      }
      return res;
    }
    return origEnd(chunk, encOrCb, cb);
  };

  next();
});

// Block direct public static access to private National ID photos and private trainer certificates
app.use('/uploads', (req, res, next) => {
  let decodedPath = req.path;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    decodedPath = req.path;
  }
  const lower = decodedPath.toLowerCase();
  if (lower.includes('private_ids') || lower.includes('private_certs')) {
    res.status(403).json({ error: 'الوصول العام للمستندات والصور الخاصة غير مسموح' });
    return;
  }
  next();
});

// Serve uploaded assets permanently from disk with browser cache headers
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    maxAge: '7d',
    etag: true,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    }
  })
);

// Persistent SQLite blob fallback for uploaded media when ephemeral disk files are rebuilt
app.get('/uploads/*', (req, res, next) => {
  const rawRel = req.path.replace(/^\/uploads\/+/, '');
  let relPath = rawRel;
  try {
    relPath = decodeURIComponent(rawRel);
  } catch {
    next();
    return;
  }
  const lower = relPath.toLowerCase();
  if (
    !relPath ||
    relPath.includes('..') ||
    relPath.includes('\\') ||
    lower.includes('private_ids') ||
    lower.includes('private_certs') ||
    !/^[a-zA-Z0-9/_\-.]+$/.test(relPath)
  ) {
    next();
    return;
  }
  const blob = getMediaBlob(relPath);
  if (blob) {
    try {
      const diskPath = path.resolve(UPLOADS_DIR, relPath);
      if (diskPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) {
        fs.mkdirSync(path.dirname(diskPath), { recursive: true });
        if (!fs.existsSync(diskPath)) {
          fs.writeFileSync(diskPath, blob.data);
        }
      }
    } catch {
      // non-fatal disk rehydrate
    }
    res.status(200);
    res.setHeader('Content-Type', blob.mime_type);
    res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(blob.data);
    return;
  }
  next();
});

// In preview runtimes, mirror missing public /uploads files from the official site so newly published images display immediately
if (isPreviewRuntime()) {
  app.get('/uploads/*', async (req, res, next) => {
    const rawRel = req.path.replace(/^\/uploads\/+/, '');
    let relPath = rawRel;
    try {
      relPath = decodeURIComponent(rawRel);
    } catch {
      next();
      return;
    }
    const lower = relPath.toLowerCase();
    if (
      !relPath ||
      relPath.includes('..') ||
      relPath.includes('\\') ||
      lower.includes('private_ids') ||
      lower.includes('private_certs') ||
      !/^[a-zA-Z0-9/_\-.]+$/.test(relPath)
    ) {
      next();
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const remoteRes = await fetch(`${EXTERNAL_SITE_ORIGIN}/uploads/${relPath}`, {
        method: 'GET',
        signal: controller.signal
      });
      const ct = (remoteRes.headers.get('content-type') || '').toLowerCase();
      const allowedMedia =
        ct.startsWith('image/') ||
        ct === 'application/pdf' ||
        ct.startsWith('video/') ||
        ct.startsWith('audio/');
      if (!remoteRes.ok || !allowedMedia) {
        next();
        return;
      }
      const buf = Buffer.from(await remoteRes.arrayBuffer());
      res.status(200);
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    } catch {
      next();
    } finally {
      clearTimeout(timer);
    }
  });
}

// Negotiate WebP companions automatically for local JPEG/PNG assets when browser supports WebP
app.get(['/assets/*', '/icons/*'], (req, res, next) => {
  const cleanRel = req.path.replace(/^\/+/, '');
  if (!/\.(jpe?g|png)$/i.test(cleanRel)) {
    next();
    return;
  }
  const accept = String(req.headers.accept || '');
  if (accept.includes('image/webp')) {
    const webpRel = cleanRel.replace(/\.(jpe?g|png)$/i, '.webp');
    const candidates = [
      path.resolve(process.cwd(), 'public', webpRel),
      path.resolve(process.cwd(), 'dist', webpRel)
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        res.setHeader('Vary', 'Accept');
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
        res.type('image/webp').sendFile(candidate);
        return;
      }
    }
  }
  const origCandidate = path.resolve(process.cwd(), 'public', cleanRel);
  if (fs.existsSync(origCandidate)) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    res.sendFile(origCandidate);
    return;
  }
  next();
});

// Public application & member portal upload (memory buffer inspected via magic bytes, then saved to disk + SQLite persistent blob)
const publicUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }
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
    .run(name || 'المدير العام — جيل رقمي آمن', normalizedEmail, hash, 'super_admin', 'active');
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
  const identifier = normalizeArabicDigits(String(req.body.identifier || req.body.verify_value || '')).trim();
  const paddedIdentifier = /^\d{1,6}$/.test(identifier) ? identifier.padStart(6, '0') : identifier;
  const password = String(req.body.password || '');

  if (!email || !identifier || password.length < 8) {
    res.status(400).json({ error: 'البريد الإلكتروني ورقم الهاتف أو العضوية وكلمة مرور (8 أحرف على الأقل) مطلوبة' });
    return;
  }

  let member = db
    .prepare(
      `SELECT * FROM members
       WHERE lower(email) = lower(?) AND (phone = ? OR upper(member_number) IN (upper(?), upper(?)))`
    )
    .get(email, identifier, identifier, paddedIdentifier) as any;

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

const authRecoveryBuckets = new Map<string, { count: number; resetAt: number }>();
function checkAuthRecoveryRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cur = authRecoveryBuckets.get(key);
  if (!cur || cur.resetAt <= now) {
    authRecoveryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= maxRequests) return false;
  cur.count += 1;
  return true;
}

function maskRegisteredEmail(email: string): string {
  const parts = String(email || '').trim().toLowerCase().split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return '';
  const local = parts[0];
  const domain = parts[1];
  if (local.length <= 2) return `${local[0]}***@${domain}`;
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(6, Math.max(2, local.length - 3)))}${local.slice(-1)}@${domain}`;
}

// Recover / lookup registered email ("الميل المستخدم") by member number, card number, application number, phone, or email
app.post('/api/auth/recover-email', (req, res) => {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  if (!checkAuthRecoveryRateLimit(`recover_email:${ip}`, 15, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'تم تجاوز عدد محاولات البحث المسموح بها مؤقتًا؛ يرجى الانتظار قليلًا' });
    return;
  }

  const rawIdentifier = normalizeArabicDigits(String(req.body?.identifier || '')).trim();
  const verifyValue = normalizeArabicDigits(String(req.body?.verify_value || '')).trim();
  if (!rawIdentifier) {
    res.status(400).json({ error: 'يرجى إدخال رقم العضوية أو رقم الكارنيه أو رقم الطلب أو رقم الهاتف' });
    return;
  }
  const padded = /^\d{1,6}$/.test(rawIdentifier) ? rawIdentifier.padStart(6, '0') : rawIdentifier;

  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : undefined;
  const sessionToken = bearer || req.cookies?.[SESSION_COOKIE_NAME];
  const caller = sessionToken ? verifySession(sessionToken) : null;
  const isAdminCaller = Boolean(
    caller && (caller.adminRole === 'super_admin' || caller.permissions?.includes('*') || caller.permissions?.includes('members'))
  );

  // 1. Lookup member + card
  const member = db
    .prepare(
      `SELECT m.*, mc.card_number
       FROM members m
       LEFT JOIN membership_cards mc ON mc.member_id = m.id
       WHERE upper(m.member_number) IN (upper(?), upper(?))
          OR upper(COALESCE(mc.card_number, '')) IN (upper(?), upper(?))
          OR (m.phone != '' AND m.phone = ?)
          OR (m.email != '' AND lower(m.email) = lower(?))
       LIMIT 1`
    )
    .get(rawIdentifier, padded, rawIdentifier, padded, rawIdentifier, rawIdentifier) as any;

  // 2. Lookup application if any
  const appRow = db
    .prepare(
      `SELECT * FROM membership_applications
       WHERE upper(application_number) = upper(?)
          OR (phone != '' AND phone = ?)
          OR (email != '' AND lower(email) = lower(?))
       ORDER BY id DESC LIMIT 1`
    )
    .get(rawIdentifier, rawIdentifier, rawIdentifier) as any;

  // 3. Lookup user account (also handles bootstrapped official admin email)
  const candidateEmail = String(member?.email || appRow?.email || (rawIdentifier.includes('@') ? rawIdentifier : '')).trim().toLowerCase();
  const userRow = db
    .prepare(
      `SELECT id, name, email, role, status
       FROM users
       WHERE (? != '' AND lower(email) = lower(?))
          OR (? IS NOT NULL AND id = ?)
       LIMIT 1`
    )
    .get(candidateEmail, candidateEmail, member?.user_id || null, member?.user_id || -1) as any;

  const isBootstrappedFounderLookup = BOOTSTRAPPED_FOUNDER_EMAILS.has(rawIdentifier.toLowerCase());

  if (!member && !appRow && !userRow && !isBootstrappedFounderLookup) {
    res.status(404).json({
      error: 'لم يتم العثور على عضو أو طلب أو حساب مطابق للرقم أو البريد المدخل.'
    });
    return;
  }

  const foundEmail = String(
    userRow?.email ||
      member?.email ||
      appRow?.email ||
      (isBootstrappedFounderLookup ? rawIdentifier.toLowerCase() : '')
  )
    .trim()
    .toLowerCase();

  const phoneMatch = Boolean(
    verifyValue &&
      ((member?.phone && member.phone === verifyValue) ||
        (member?.whatsapp && member.whatsapp === verifyValue) ||
        (appRow?.phone && appRow.phone === verifyValue))
  );
  const nationalIdMatch = Boolean(
    verifyValue &&
      ((member?.national_id_number && member.national_id_number === verifyValue) ||
        (appRow?.national_id_number && appRow.national_id_number === verifyValue))
  );
  const emailExactMatch = Boolean(verifyValue && foundEmail && verifyValue.toLowerCase() === foundEmail);

  const verified = Boolean(isAdminCaller || phoneMatch || nationalIdMatch || emailExactMatch);
  const maskedEmail = foundEmail ? maskRegisteredEmail(foundEmail) : '';

  res.json({
    found: true,
    fullName: member?.full_name || appRow?.full_name || userRow?.name || (isBootstrappedFounderLookup ? 'المدير العام — جيل رقمي آمن' : ''),
    memberNumber: member?.member_number || null,
    cardNumber: member?.card_number || null,
    applicationNumber: appRow?.application_number || null,
    hasEmail: Boolean(foundEmail),
    hasAccount: Boolean(userRow),
    isBootstrappedFounder: isBootstrappedFounderLookup || BOOTSTRAPPED_FOUNDER_EMAILS.has(foundEmail),
    verified,
    maskedEmail,
    email: verified ? foundEmail : undefined,
    needsVaultSync: Boolean(member && !foundEmail),
    message: foundEmail
      ? verified
        ? `تم التحقق بنجاح — البريد الإلكتروني المسجل هو: ${foundEmail}`
        : `تم العثور على الحساب — تلميح البريد المسجل: ${maskedEmail}. أدخل رقم الهاتف أو الرقم القومي المسجل لإظهار البريد بالكامل.`
      : 'العضو مسجل في سجل الكارنيهات العام بدون بريد إلكتروني محلي حاليًا؛ قم بتسجيل دخول الإدارة عبر جوجل ومزامنة السحابة لاستيراد البريد الإلكتروني الكامل من السجل الخاص.'
  });
});

// Verified Google Auth login or password reset (verifies Firebase ID token RS256 signature via Google X.509 certs)
app.post('/api/auth/google-recover-or-login', async (req, res) => {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  if (!checkAuthRecoveryRateLimit(`google:${ip}`, 12, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'تم تجاوز عدد محاولات الاسترجاع المسموح بها مؤقتًا؛ يرجى المحاولة بعد قليل' });
    return;
  }

  const idToken = String(req.body?.id_token || '').trim();
  const action = req.body?.action === 'reset_password' ? 'reset_password' : 'login';
  const newPassword = String(req.body?.new_password || '');
  const targetEmailInput = String(req.body?.target_email || '').trim().toLowerCase();

  if (!idToken) {
    res.status(400).json({ error: 'رمز التحقق من جوجل غير مرفق' });
    return;
  }
  if (action === 'reset_password' && newPassword.length < 8) {
    res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' });
    return;
  }

  const verified = await verifyFirebaseGoogleIdToken(idToken);
  if (!verified) {
    res.status(401).json({ error: 'تعذر التحقق من هوية جوجل أو انتهت صلاحية الجلسة؛ يرجى إعادة المصادقة بحساب جوجل' });
    return;
  }

  const verifiedEmail = verified.email;
  const isFounderGoogle = BOOTSTRAPPED_FOUNDER_EMAILS.has(verifiedEmail);

  // Bootstrapped founder Google account may also recover the official platform admin email if requested
  const effectiveEmail =
    isFounderGoogle && targetEmailInput && BOOTSTRAPPED_FOUNDER_EMAILS.has(targetEmailInput)
      ? targetEmailInput
      : verifiedEmail;

  let user = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1').get(effectiveEmail) as any;

  if (!user && isFounderGoogle) {
    const pwdToHash = newPassword.length >= 8 ? newPassword : crypto.randomBytes(24).toString('hex');
    const hash = bcrypt.hashSync(pwdToHash, 12);
    const displayName = verified.name || 'المدير العام — جيل رقمي آمن';

    db.transaction(() => {
      const info = db
        .prepare("INSERT INTO users (name, email, password_hash, role, status, avatar_url) VALUES (?, ?, ?, 'super_admin', 'active', ?)")
        .run(displayName, effectiveEmail, hash, verified.picture || '');
      const newUid = Number(info.lastInsertRowid);
      db.prepare(
        `INSERT INTO admins (user_id, role, permissions_json, title_ar, scope_type)
         VALUES (?, 'super_admin', '["*"]', 'المشرف العام للمبادرة', 'global')`
      ).run(newUid);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(newUid);
    })();
    logSystemAudit(verifiedEmail, 'founder_google_account_activated', 'user', user.id, { effectiveEmail }, ip);
  } else if (!user) {
    // Check if verified email matches an existing approved member or applicant
    const member = db.prepare('SELECT * FROM members WHERE lower(email) = lower(?) LIMIT 1').get(effectiveEmail) as any;
    if (!member) {
      res.status(404).json({
        error: `البريد الإلكتروني (${verifiedEmail}) غير مسجل ضمن حسابات المنصة أو الأعضاء المعتمدين بعد.`
      });
      return;
    }
    const pwdToHash = newPassword.length >= 8 ? newPassword : crypto.randomBytes(24).toString('hex');
    const hash = bcrypt.hashSync(pwdToHash, 12);
    const info = db
      .prepare("INSERT INTO users (name, email, password_hash, role, status, avatar_url) VALUES (?, ?, ?, 'member', 'active', ?)")
      .run(member.full_name || verified.name || effectiveEmail, effectiveEmail, hash, member.avatar_url || verified.picture || '');
    const newUid = Number(info.lastInsertRowid);
    db.prepare('UPDATE members SET user_id = ? WHERE id = ?').run(newUid, member.id);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(newUid);
  }

  if (user.status !== 'active') {
    res.status(403).json({ error: 'هذا الحساب موقوف حاليًا؛ يرجى مراجعة الإدارة العليا' });
    return;
  }

  if (action === 'reset_password') {
    const hash = bcrypt.hashSync(newPassword, 12);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
    logSystemAudit(verifiedEmail, 'google_verified_password_reset', 'user', user.id, { effectiveEmail }, ip);
  } else {
    logSystemAudit(verifiedEmail, 'google_verified_login', 'user', user.id, { effectiveEmail }, ip);
  }

  const session = getFreshUserSession(Number(user.id));
  if (!session) {
    res.status(401).json({ error: 'تعذر إنشاء جلسة الدخول' });
    return;
  }
  const token = signSession(session);
  res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
  res.json({
    user: session,
    token,
    message:
      action === 'reset_password'
        ? `تم تعيين كلمة المرور الجديدة لحساب (${effectiveEmail}) وتسجيل الدخول بنجاح ✓`
        : `تم تسجيل الدخول الموثق عبر جوجل (${effectiveEmail}) بنجاح ✓`
  });
});

// Request temporary password reset code (recorded for Super Admin issuance when no SMTP provider is active)
app.post('/api/auth/forgot-password', (req, res) => {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  if (!checkAuthRecoveryRateLimit(`forgot:${ip}`, 8, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'تم تسجيل عدد كبير من الطلبات؛ يرجى الانتظار قليلًا' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
    return;
  }

  const user = db.prepare("SELECT id, name, email, role FROM users WHERE lower(email) = lower(?) AND status = 'active' LIMIT 1").get(email) as any;
  if (user) {
    const rawCode = crypto.randomBytes(5).toString('hex').toUpperCase();
    const tokenHash = crypto.createHash('sha256').update(rawCode).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO platform_password_resets (user_id, email, token_hash, expires_at, requested_ip)
       VALUES (?, ?, ?, ?, ?)`
    ).run(user.id, user.email, tokenHash, expiresAt, ip);

    db.prepare(
      `INSERT INTO notifications (target_role, title_ar, message_ar, ref_type, ref_id)
       VALUES ('super_admin', 'طلب استرجاع كلمة مرور', ?, 'password_reset', ?)`
    ).run(`طلب الحساب ${user.name} (${user.email}) رمز استعادة كلمة المرور؛ يمكن إصدار الرمز من قسم المستخدمين والصلاحيات.`, String(user.id));

    logSystemAudit(user.email, 'request_password_reset', 'user', user.id, {}, ip);
  }

  res.json({
    success: true,
    emailDeliveryConfigured: false,
    message:
      'تم تسجيل طلب استرجاع كلمة المرور بنجاح. إذا كان البريد مسجلاً، يمكنك استلام رمز الاستعادة المؤقت من الإدارة العليا وإدخاله أدناه، أو استخدام الاسترجاع الفوري عبر حساب جوجل أو رقم العضوية.'
  });
});

app.post('/api/auth/reset-password', (req, res) => {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  if (!checkAuthRecoveryRateLimit(`reset:${ip}`, 12, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'محاولات متكررة كثيرة؛ يرجى الانتظار قليلًا' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.token || req.body?.code || '').trim().toUpperCase();
  const newPassword = String(req.body?.new_password || '');
  if (!email || !code || newPassword.length < 8) {
    res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني ورمز الاستعادة وكلمة مرور لا تقل عن 8 أحرف' });
    return;
  }

  const tokenHash = crypto.createHash('sha256').update(code).digest('hex');
  const row = db
    .prepare(
      `SELECT * FROM platform_password_resets
       WHERE lower(email) = lower(?) AND token_hash = ? AND (used_at IS NULL OR used_at = '')
       ORDER BY id DESC LIMIT 1`
    )
    .get(email, tokenHash) as any;

  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'رمز الاستعادة غير صحيح أو منتهي الصلاحية' });
    return;
  }

  const user = db.prepare("SELECT * FROM users WHERE id = ? AND status = 'active' LIMIT 1").get(row.user_id) as any;
  if (!user) {
    res.status(404).json({ error: 'الحساب غير موجود أو موقوف' });
    return;
  }

  const hash = bcrypt.hashSync(newPassword, 12);
  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
    db.prepare("UPDATE platform_password_resets SET used_at = datetime('now') WHERE id = ?").run(row.id);
  })();

  logSystemAudit(user.email, 'reset_password_with_code', 'user', user.id, {}, ip);
  const session = getFreshUserSession(Number(user.id))!;
  const token = signSession(session);
  res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
  res.json({
    success: true,
    user: session,
    token,
    message: 'تم استرجاع وتعيين كلمة المرور الجديدة بنجاح ✓'
  });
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

// ==================== PUBLIC API ROUTES (NO PII LEAKAGE) ====================

app.get('/api/public/live-stream', (req, res) => {
  addLiveClient(req, res);
});

app.get('/api/public/live-version', (_req, res) => {
  res.json({ rev: getLiveRevision(), ts: Date.now() });
});

function getPublicBootstrapData() {
  const settings = getSettingsMap();
  const committees = db
    .prepare('SELECT id, slug, name_ar, name_en, logo_url, description_ar, description_en, head_name, head_title, deputy_head_name, coordinator_name, sort_order FROM committees WHERE is_active = 1 ORDER BY sort_order ASC')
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

  const stats = {
    membersCount: (db.prepare("SELECT COUNT(*) as c FROM members WHERE status = 'active'").get() as { c: number }).c,
    committeesCount: committees.length,
    trainingsCount: (db.prepare('SELECT COUNT(*) as c FROM trainings').get() as { c: number }).c,
    eventsCount: (db.prepare('SELECT COUNT(*) as c FROM events').get() as { c: number }).c,
    projectsCount: (db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number }).c,
    partnersCount: (db.prepare('SELECT COUNT(*) as c FROM partners WHERE is_visible = 1').get() as { c: number }).c,
    certificatesCount: (db.prepare("SELECT COUNT(*) as c FROM certificates WHERE status = 'valid'").get() as { c: number }).c
  };

  return { settings, committees, marqueePartners, brandLogos, joinQuestions, stats };
}

function getPublicHomeData() {
  const news = db
    .prepare("SELECT * FROM news WHERE status = 'published' ORDER BY published_at DESC LIMIT 6")
    .all();
  const events = db
    .prepare('SELECT * FROM events ORDER BY event_date DESC LIMIT 4')
    .all();
  const trainings = db
    .prepare('SELECT * FROM trainings ORDER BY created_at DESC LIMIT 4')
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
  return { news, events, trainings, projects, partners, gallery, leadership };
}

app.get('/api/public/bootstrap', (_req, res) => {
  res.json(getPublicBootstrapData());
});

app.get('/api/public/home', (_req, res) => {
  res.json(getPublicHomeData());
});

app.get('/api/public/committees', (_req, res) => {
  const list = db.prepare('SELECT * FROM committees WHERE is_active = 1 ORDER BY sort_order ASC').all() as any[];
  res.json(list);
});

app.get('/api/public/committees/:slug', (req, res) => {
  const committee = db.prepare('SELECT * FROM committees WHERE slug = ? AND is_active = 1').get(req.params.slug) as any;
  if (!committee) {
    res.status(404).json({ error: 'اللجنة غير موجودة' });
    return;
  }
  const members = db
    .prepare('SELECT id, person_name, role_title, avatar_url, bio, joined_at, is_head FROM committee_members WHERE committee_id = ? ORDER BY is_head DESC, id ASC')
    .all(committee.id);
  const events = db.prepare('SELECT * FROM events WHERE committee_id = ? ORDER BY event_date DESC').all(committee.id);
  const news = db.prepare("SELECT * FROM news WHERE committee_id = ? AND status = 'published' ORDER BY published_at DESC").all(committee.id);
  res.json({ committee, members, events, news });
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
  broadcastLiveSync('events');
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
  const { full_name, email, phone, governorate, member_number, custom_answers } = req.body || {};
  if (!full_name || !email || !phone) {
    res.status(400).json({ error: 'يرجى إدخال البيانات المطلوبة' });
    return;
  }
  const answersObj =
    custom_answers && typeof custom_answers === 'object' && !Array.isArray(custom_answers)
      ? custom_answers
      : {};
  const requiredFields = db
    .prepare(`SELECT field_key, label_ar, field_type FROM lms_course_form_fields WHERE course_id = ? AND is_active = 1 AND is_required = 1`)
    .all(trainingId) as Array<{ field_key: string; label_ar: string; field_type: string }>;
  for (const rf of requiredFields) {
    if (rf.field_type === 'file') continue;
    const val = String((answersObj as Record<string, unknown>)[rf.field_key] ?? '').trim();
    if (!val) {
      res.status(400).json({ error: `يرجى الإجابة على السؤال المطلوب: ${rf.label_ar}` });
      return;
    }
  }
  db.prepare(
    'INSERT INTO training_registrations (training_id, full_name, email, phone, governorate, member_number, custom_answers_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(trainingId, full_name, email, phone, governorate || '', member_number || '', JSON.stringify(answersObj));
  db.prepare('UPDATE trainings SET seats_taken = seats_taken + 1 WHERE id = ?').run(trainingId);
  broadcastLiveSync('trainings');
  res.json({ success: true, message: 'تم تسجيلك في البرنامج التدريبي بنجاح' });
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

// Public Membership / Volunteer Application upload helper (magic-byte verified + dual disk/SQLite persistence)
app.post('/api/public/upload-application-file', (req, res) => {
  publicUpload.single('file')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'حجم الملف يتجاوز الحد الأقصى المسموح به (8 ميجابايت)' : 'فشل رفع الملف (الحد الأقصى 8MB، صور JPG/PNG/WEBP أو PDF فقط)' });
      return;
    }
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'لم يتم استلام الملف؛ يرجى اختيار صورة أو ملف PDF والمحاولة مجددًا' });
      return;
    }
    const validation = inspectUploadedMediaBuffer(req.file.buffer, req.file.originalname, {
      allowPdf: true,
      allowVideo: false
    });
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const kind = String(req.query.kind || '').trim();
    const sub =
      kind === 'id_card' && validation.kind !== 'pdf'
        ? 'private_ids'
        : kind === 'trainer_cert'
          ? 'private_certs'
          : validation.kind === 'pdf'
            ? 'documents'
            : 'avatars';

    const fname = `app_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${validation.ext}`;
    const targetDir = path.join(UPLOADS_DIR, sub);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, fname), req.file.buffer);
    saveMediaBlob(`${sub}/${fname}`, validation.mimeType, req.file.buffer);

    if (sub === 'private_ids') {
      res.json({ url: `/api/admin/applications/id-photo/${encodeURIComponent(fname)}`, filename: fname, mime: validation.mimeType, size: req.file.size });
      return;
    }
    if (sub === 'private_certs') {
      res.json({ url: `/api/admin/applications/trainer-cert/${encodeURIComponent(fname)}`, filename: fname, mime: validation.mimeType, size: req.file.size });
      return;
    }
    res.json({ url: `/uploads/${sub}/${fname}`, filename: fname, mime: validation.mimeType, size: req.file.size });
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
  const b = req.body;
  if (!b.full_name || !b.phone || !b.email) {
    res.status(400).json({ error: 'الاسم الكامل ورقم الهاتف والبريد الإلكتروني حقول إلزامية' });
    return;
  }

  const normalizedEmail = String(b.email).trim().toLowerCase();
  const normalizedPhone = String(b.phone).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const normalizedNationalId = String(b.national_id_number || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
  const parsedId = parseEgyptianNationalIdServer(normalizedNationalId);
  if (!parsedId) {
    res.status(400).json({ error: 'يرجى إدخال رقم قومي مصري صحيح مكون من 14 رقمًا' });
    return;
  }

  const password = String(b.password || '');
  if (password.length < 8) {
    res.status(400).json({ error: 'كلمة المرور إلزامية ويجب أن تكون 8 أحرف على الأقل' });
    return;
  }

  const existingByNationalIdApp = db
    .prepare('SELECT id, application_number FROM membership_applications WHERE national_id_number = ? LIMIT 1')
    .get(normalizedNationalId) as { id: number; application_number: string } | undefined;
  if (existingByNationalIdApp) {
    res.status(409).json({
      error: `تم تسجيل طلب انضمام مسبقًا بهذا الرقم القومي (${existingByNationalIdApp.application_number})، يمكنك متابعة حالة طلبك باستخدام رقم الطلب ورقم الهاتف.`
    });
    return;
  }

  const existingByNationalIdMember = db
    .prepare('SELECT id FROM members WHERE national_id_number = ? LIMIT 1')
    .get(normalizedNationalId) as { id: number } | undefined;
  if (existingByNationalIdMember) {
    res.status(409).json({ error: 'هذا الرقم القومي مسجل بالفعل ضمن أعضاء المبادرة، يمكنك تسجيل الدخول مباشرة.' });
    return;
  }

  const existingAppByEmail = db
    .prepare('SELECT id, application_number FROM membership_applications WHERE lower(email) = lower(?) LIMIT 1')
    .get(normalizedEmail) as { id: number; application_number: string } | undefined;
  if (existingAppByEmail) {
    res.status(409).json({
      error: `هذا البريد الإلكتروني مسجل بالفعل في طلب انضمام سابق (${existingAppByEmail.application_number}).`
    });
    return;
  }

  const existingUser = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(normalizedEmail) as any;
  if (existingUser) {
    res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل بالفعل، يمكنك تسجيل الدخول مباشرة' });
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

  // Validate required custom questions
  for (const rq of allQuestions.filter((q) => q.is_required === 1)) {
    const found = customAnswers.find((a) => a.question_id === rq.id && a.answer !== '');
    if (!found) {
      res.status(400).json({ error: `يرجى الإجابة على السؤال المطلوب: ${rq.question_ar}` });
      return;
    }
  }

  // Check target committee & enforce Certified Trainer Gate for 10th committee ("لجنة التدريب" slug='training')
  const prefCommitteeId = b.preferred_committee_id ? Number(b.preferred_committee_id) : null;
  const prefCommittee = prefCommitteeId
    ? (db.prepare('SELECT id, slug, name_ar FROM committees WHERE id = ?').get(prefCommitteeId) as
        | { id: number; slug: string; name_ar: string }
        | undefined)
    : undefined;

  const isTrainingCommitteeSelected = prefCommittee?.slug === 'training' || String(prefCommittee?.name_ar || '').trim() === 'لجنة التدريب';
  const isCertifiedTrainerFlag =
    b.is_certified_trainer === true ||
    b.is_certified_trainer === 'yes' ||
    b.is_certified_trainer === 1 ||
    b.is_certified_trainer === '1';

  if (isTrainingCommitteeSelected && !isCertifiedTrainerFlag) {
    res.status(400).json({
      error: 'الانضمام إلى «لجنة التدريب» مقتصر على المدربين المعتمدين فقط. يمكنك اختيار «لجنة التدريب والتثقيف» في حال عدم امتلاك شهادة اعتماد مدرب.'
    });
    return;
  }

  // Optional Specialized Tracks (or Mandatory when joining "لجنة التدريب")
  const wantsTrainingTeam =
    isTrainingCommitteeSelected ||
    b.wants_training_team === true ||
    b.wants_training_team === 1 ||
    b.wants_training_team === '1';
  const trainerCertificateUrl = wantsTrainingTeam ? String(b.trainer_certificate_url || '').trim() : '';
  const trainingSpecialization = wantsTrainingTeam ? String(b.training_specialization || '').trim() : '';
  const trainingExperienceYears = wantsTrainingTeam ? String(b.training_experience_years || '').trim() : '';
  const certIssuer = wantsTrainingTeam ? String(b.cert_issuer || '').trim() : '';
  const certNumber = wantsTrainingTeam ? String(b.cert_number || '').trim() : '';

  if (wantsTrainingTeam) {
    if (!trainerCertificateUrl) {
      res.status(400).json({
        error: isTrainingCommitteeSelected
          ? 'يشترط إرفاق صورة أو ملف PDF لشهادة اعتماد المدرب للانضمام إلى لجنة التدريب'
          : 'يشترط إرفاق شهادة اعتماد مدرب معتمد (PDF أو صورة) للتقديم في فريق التدريب'
      });
      return;
    }
    if (!trainingSpecialization) {
      res.status(400).json({ error: 'يرجى تحديد مجال التدريب والتخصص' });
      return;
    }
    if (!trainingExperienceYears) {
      res.status(400).json({ error: 'يرجى إدخال عدد سنوات الخبرة التدريبية' });
      return;
    }
    if (isTrainingCommitteeSelected && (!certIssuer || !certNumber)) {
      res.status(400).json({ error: 'يرجى إدخال جهة اعتماد المدرب ورقم الشهادة للانضمام إلى لجنة التدريب' });
      return;
    }
  }

  const wantsAdminRole = b.wants_admin_role === true || b.wants_admin_role === 1 || b.wants_admin_role === '1';
  const requestedAdminRole = wantsAdminRole ? String(b.requested_admin_role || '').trim() : '';
  const requestedAdminDepartment = wantsAdminRole ? String(b.requested_admin_department || '').trim() : '';
  const requestedAdminGovernorate = wantsAdminRole ? String(b.requested_admin_governorate || '').trim() : '';
  const adminLeadershipExperience = wantsAdminRole ? String(b.admin_leadership_experience || '').trim() : '';
  const adminSkillsSummary = wantsAdminRole ? String(b.admin_skills_summary || '').trim() : '';
  const adminRoleMotivation = wantsAdminRole ? String(b.admin_role_motivation || '').trim() : '';

  if (wantsAdminRole) {
    if (
      !requestedAdminRole ||
      !requestedAdminDepartment ||
      !requestedAdminGovernorate ||
      !adminLeadershipExperience ||
      !adminSkillsSummary ||
      !adminRoleMotivation
    ) {
      res.status(400).json({
        error: 'يرجى استيفاء جميع حقول قسم الهيكل الإداري (المنصب المطلوب، الإدارة/القسم، المحافظة، الخبرات الإدارية، المهارات، وسبب التقديم)'
      });
      return;
    }
  }

  // Strictly require admin approval — NEVER auto-grant trainer or administrative leadership roles
  const trainerRequestStatus = wantsTrainingTeam ? 'pending' : 'none';
  const adminRoleRequestStatus = wantsAdminRole ? 'pending' : 'none';

  // Create member login account immediately with password set during Join
  const passwordHash = bcrypt.hashSync(password, 12);
  const userRes = db
    .prepare("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, 'member', 'active')")
    .run(String(b.full_name).trim(), normalizedEmail, passwordHash);
  const newUserId = Number(userRes.lastInsertRowid);

  const appNumber = generateSafeCode('APP');
  const settingsMap = getSettingsMap();
  const autoIssue = settingsMap.auto_issue_card_on_apply !== '0';
  const resolvedBirthDate = parsedId.birthDate || b.birth_date || '';
  const resolvedGender = parsedId.gender || b.gender || '';

  // Compute exact age from birthDate if not explicitly provided
  let resolvedAge = String(b.age || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '').trim();
  if (!resolvedAge && resolvedBirthDate) {
    const bd = new Date(`${resolvedBirthDate}T00:00:00Z`);
    const now = new Date();
    let calc = now.getUTCFullYear() - bd.getUTCFullYear();
    const mDiff = now.getUTCMonth() - bd.getUTCMonth();
    if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < bd.getUTCDate())) calc -= 1;
    if (calc >= 0 && calc <= 120) resolvedAge = String(calc);
  }

  const normalizedWhatsapp = String(b.whatsapp || normalizedPhone)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim();

  const info = db
    .prepare(
      `INSERT INTO membership_applications (
        application_number, full_name, age, avatar_url, birth_date, gender, governorate, area,
        phone, whatsapp, email, qualification, university_school, major, graduation_year,
        experiences, skills, interests, preferred_committee_id, assigned_committee_id,
        reason, availability, cv_url, national_id_number, national_id_front_url, national_id_back_url,
        about_yourself, about_initiative, learning_goals, commitment_level,
        previous_initiatives, conflict_handling, distinctive_qualities, inquiries_notes,
        wants_training_team, is_certified_trainer, trainer_certificate_url, training_specialization, training_experience_years, cert_issuer, cert_number, trainer_request_status,
        wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
        admin_leadership_experience, admin_skills_summary, admin_role_motivation, admin_role_request_status,
        custom_answers_json, status, admin_notes, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      appNumber,
      String(b.full_name).trim(),
      resolvedAge,
      b.avatar_url || '',
      resolvedBirthDate,
      resolvedGender,
      String(b.governorate || '').trim(),
      String(b.area || '').trim(),
      normalizedPhone,
      normalizedWhatsapp,
      normalizedEmail,
      String(b.qualification || '').trim(),
      String(b.university_school || '').trim(),
      String(b.major || '').trim(),
      String(b.graduation_year || '').trim(),
      String(b.experiences || '').trim(),
      String(b.skills || '').trim(),
      String(b.interests || '').trim(),
      prefCommitteeId,
      autoIssue ? prefCommitteeId : null,
      String(b.reason || '').trim(),
      String(b.availability || '').trim(),
      b.cv_url || '',
      normalizedNationalId,
      b.national_id_front_url || '',
      b.national_id_back_url || '',
      String(b.about_yourself || '').trim(),
      String(b.about_initiative || '').trim(),
      String(b.learning_goals || '').trim(),
      String(b.commitment_level || '').trim(),
      String(b.previous_initiatives || '').trim(),
      String(b.conflict_handling || '').trim(),
      String(b.distinctive_qualities || '').trim(),
      String(b.inquiries_notes || '').trim(),
      wantsTrainingTeam ? 1 : 0,
      isCertifiedTrainerFlag || wantsTrainingTeam ? 1 : 0,
      trainerCertificateUrl,
      trainingSpecialization,
      trainingExperienceYears,
      certIssuer,
      certNumber,
      trainerRequestStatus,
      wantsAdminRole ? 1 : 0,
      requestedAdminRole,
      requestedAdminDepartment,
      requestedAdminGovernorate,
      adminLeadershipExperience,
      adminSkillsSummary,
      adminRoleMotivation,
      adminRoleRequestStatus,
      JSON.stringify(customAnswers),
      autoIssue ? 'accepted' : 'new',
      autoIssue ? 'تم القبول المبدئي وإصدار الكارنيه الإلكتروني تلقائيًا فور التقديم (مع مراجعة طلبات التدريب/الهيكل الإداري من الإدارة)' : '',
      autoIssue ? new Date().toISOString().replace('T', ' ').slice(0, 19) : ''
    );

  let cardData: any = null;
  let memberNumber: string | null = null;
  let cardNumber: string | null = null;

  if (autoIssue) {
    let member = db
      .prepare("SELECT * FROM members WHERE lower(email) = lower(?) OR (phone = ? AND phone != '')")
      .get(normalizedEmail, normalizedPhone) as any;

    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    if (!member) {
      memberNumber = generateNextMemberNumber();
      const mRes = db
        .prepare(
          `INSERT INTO members (
             user_id, member_number, full_name, age, avatar_url, birth_date, gender, governorate, area,
             phone, whatsapp, email, qualification, university_school, major, graduation_year,
             national_id_number, national_id_front_url, national_id_back_url,
             wants_training_team, is_certified_trainer, trainer_certificate_url, training_specialization, training_experience_years, cert_issuer, cert_number, trainer_request_status,
             wants_admin_role, requested_admin_role, requested_admin_department, requested_admin_governorate,
             admin_leadership_experience, admin_skills_summary, admin_role_motivation, admin_role_request_status,
             committee_id, committee_role, position_title, status, joined_at, expires_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'committee_member', ?, 'active', date('now'), ?)`
        )
        .run(
          newUserId,
          memberNumber,
          String(b.full_name).trim(),
          resolvedAge,
          b.avatar_url || '',
          resolvedBirthDate,
          resolvedGender,
          String(b.governorate || '').trim(),
          String(b.area || '').trim(),
          normalizedPhone,
          normalizedWhatsapp,
          normalizedEmail,
          String(b.qualification || '').trim(),
          String(b.university_school || '').trim(),
          String(b.major || '').trim(),
          String(b.graduation_year || '').trim(),
          normalizedNationalId,
          b.national_id_front_url || '',
          b.national_id_back_url || '',
          wantsTrainingTeam ? 1 : 0,
          isCertifiedTrainerFlag || wantsTrainingTeam ? 1 : 0,
          trainerCertificateUrl,
          trainingSpecialization,
          trainingExperienceYears,
          certIssuer,
          certNumber,
          trainerRequestStatus,
          wantsAdminRole ? 1 : 0,
          requestedAdminRole,
          requestedAdminDepartment,
          requestedAdminGovernorate,
          adminLeadershipExperience,
          adminSkillsSummary,
          adminRoleMotivation,
          adminRoleRequestStatus,
          prefCommitteeId,
          'عضو عامل',
          expiresAt
        );
      member = db.prepare('SELECT * FROM members WHERE id = ?').get(mRes.lastInsertRowid);

      if (prefCommitteeId) {
        db.prepare(
          `INSERT INTO committee_members (committee_id, member_id, person_name, role_title, avatar_url)
           VALUES (?, ?, ?, ?, ?)`
        ).run(prefCommitteeId, member.id, String(b.full_name).trim(), 'عضو لجنة', b.avatar_url || '');
      }
    } else {
      memberNumber = member.member_number;
      if (!member.user_id) {
        db.prepare('UPDATE members SET user_id = ? WHERE id = ?').run(newUserId, member.id);
      }
    }

    const issuedResult = issueOrUpdateSingleCardForMember({
      memberId: member.id,
      expiryDate: expiresAt,
      issuedBy: 'auto_apply',
      reissue: false
    });
    const card = issuedResult?.card;
    const defaultDesign = db.prepare('SELECT * FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get() as any;
    cardNumber = card?.card_number || '';

    const committeeRow = member.committee_id
      ? (db.prepare('SELECT name_ar FROM committees WHERE id = ?').get(member.committee_id) as { name_ar: string } | undefined)
      : undefined;
    const logos = db.prepare('SELECT * FROM card_logos WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all();
    const baseUrl = resolveBaseUrl(req);
    const verifyCode = member.member_number || card?.card_number || '';
    const verifyUrl = `${baseUrl}/verify?card=${encodeURIComponent(verifyCode)}`;
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 240, margin: 1 });

    cardData = {
      card: {
        ...card,
        full_name: member.full_name,
        full_name_en: member.full_name_en,
        member_number: member.member_number,
        national_id_number: member.national_id_number,
        avatar_url: member.avatar_url,
        position_title: member.position_title,
        governorate: member.governorate,
        committee_name: committeeRow?.name_ar || 'عضوية عامة',
        card_status: card.status
      },
      design: defaultDesign,
      logos,
      qrDataUrl,
      verifyUrl
    };
  }

  db.prepare(
    `INSERT INTO notifications (target_role, title_ar, message_ar, ref_type, ref_id)
     VALUES ('membership_manager', 'طلب عضوية جديد', ?, 'application', ?)`
  ).run(`تقدم ${b.full_name} بطلب انضمام برقم ${appNumber}${cardNumber ? ` (كارنيه: ${cardNumber})` : ''}`, appNumber);

  logSystemAudit(
    normalizedEmail,
    autoIssue ? 'public_application_auto_issued' : 'public_application_submitted',
    'membership_application',
    appNumber,
    {
      application_number: appNumber,
      full_name: String(b.full_name).trim(),
      member_number: memberNumber,
      card_number: cardNumber,
      wants_training_team: wantsTrainingTeam,
      wants_admin_role: wantsAdminRole
    },
    req.ip || req.socket?.remoteAddress || ''
  );

  const session = getFreshUserSession(newUserId);
  const token = session ? signSession(session) : null;
  if (token) {
    res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
  }

  broadcastLiveSync('applications');

  const qrTokenOut = cardData?.card?.qr_token || '';
  const committeeNameOut = cardData?.card?.committee_name || '';
  const createdAtOut = new Date().toISOString().replace('T', ' ').slice(0, 19);

  res.status(201).json({
    success: true,
    id: info.lastInsertRowid,
    application_number: appNumber,
    member_number: memberNumber,
    card_number: cardNumber,
    wants_training_team: wantsTrainingTeam,
    trainer_request_status: trainerRequestStatus,
    wants_admin_role: wantsAdminRole,
    admin_role_request_status: adminRoleRequestStatus,
    requested_admin_role: requestedAdminRole,
    cardData,
    cloudSubmission: {
      application_number: appNumber,
      member_number: memberNumber || '',
      card_number: cardNumber || '',
      qr_token: qrTokenOut,
      committee_name: committeeNameOut,
      status: autoIssue ? 'accepted' : 'new',
      created_at: createdAtOut,
    },
    user: session,
    token,
    message: autoIssue
      ? 'تم تسجيل طلبك وإنشاء حسابك وإصدار الكارنيه الإلكتروني الرسمي فورًا!'
      : 'تم استلام طلب الانضمام وإنشاء حسابك بنجاح! يمكنك متابعة حالة طلبك باستخدام رقم الطلب ورقم الهاتف.'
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
              a.wants_training_team, a.training_specialization, a.trainer_request_status, a.trainer_review_notes,
              a.wants_admin_role, a.requested_admin_role, a.admin_role_request_status, a.approved_admin_role,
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
    const member = db.prepare('SELECT id, member_number, position_title FROM members WHERE phone = ?').get(phone) as any;
    if (member) {
      const card = db.prepare('SELECT card_number FROM membership_cards WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(member.id) as any;
      memberCard = {
        member_number: member.member_number,
        position_title: member.position_title,
        card_number: card?.card_number || null
      };
    }
  }
  res.json({ application: row, memberCard });
});

app.post('/api/public/contact', (req, res) => {
  const { name, email, phone, subject, message } = req.body;
  if (!name || !email || !message) {
    res.status(400).json({ error: 'يرجى استيفاء الاسم والبريد والرسالة' });
    return;
  }
  db.prepare('INSERT INTO contact_messages (name, email, phone, subject, message) VALUES (?, ?, ?, ?, ?)').run(
    name,
    email,
    phone || '',
    subject || 'رسالة تواصل عبر المنصة',
    message
  );
  broadcastLiveSync('contacts');
  res.json({ success: true, message: 'تم إرسال رسالتك بنجاح وسيتواصل معك فريق المبادرة.' });
});

// ==================== QR VERIFICATION & ELECTRONIC CARDS ====================
app.get('/api/public/verify/card/:cardNumber', async (req, res) => {
  const rawCode = String(req.params.cardNumber || '').trim();
  const normalizedCode = rawCode.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const paddedNumeric = /^\d+$/.test(normalizedCode) && normalizedCode.length <= 6 ? normalizedCode.padStart(6, '0') : normalizedCode;

  let row = db
    .prepare(
      `SELECT mc.id, mc.card_number, mc.issue_date, mc.expiry_date, mc.status as card_status, mc.design_id,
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
       ORDER BY mc.id DESC
       LIMIT 1`
    )
    .get(normalizedCode, normalizedCode, paddedNumeric, normalizedCode, normalizedCode) as any;

  if (!row && isPreviewRuntime()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const extRes = await fetch(`${EXTERNAL_SITE_ORIGIN}/api/public/verify/card/${encodeURIComponent(normalizedCode)}`, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal
      });
      if (extRes.ok) {
        const extData = await extRes.json();
        if (extData?.card?.member_number) {
          await upsertPublicExternalMemberCard(extData.card);
          row = db
            .prepare(
              `SELECT mc.id, mc.card_number, mc.issue_date, mc.expiry_date, mc.status as card_status, mc.design_id,
                      m.full_name, m.full_name_en, m.member_number, m.avatar_url, m.governorate, m.position_title, m.status as member_status,
                      c.name_ar as committee_name, c.name_en as committee_name_en
               FROM membership_cards mc
               JOIN members m ON m.id = mc.member_id
               LEFT JOIN committees c ON c.id = m.committee_id
               WHERE upper(m.member_number) = upper(?) OR upper(mc.card_number) = upper(?)
               ORDER BY mc.id DESC
               LIMIT 1`
            )
            .get(String(extData.card.member_number), String(extData.card.card_number || extData.card.member_number)) as any;
        }
      }
    } catch {
      // Fallback gracefully if offline
    } finally {
      clearTimeout(timer);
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
            ? `الطلب المرتبط بهذا الرقم القومي (${pendingApp.application_number}) مرفوض حاليًا.`
            : `الطلب (${pendingApp.application_number}) المرتبط بهذا الرقم القومي قيد المراجعة ولم يُصدر له كارنيه بعد.`;
        res.status(404).json({ valid: false, error: msg });
        return;
      }
    }
    res.status(404).json({ valid: false, error: 'رقم الكارنيه أو رقم العضوية أو الرقم القومي غير مسجل' });
    return;
  }

  const design =
    db.prepare('SELECT * FROM card_designs WHERE id = ?').get(row.design_id || 1) ||
    db.prepare('SELECT * FROM card_designs ORDER BY is_default DESC LIMIT 1').get();
  const logos = db
    .prepare('SELECT * FROM card_logos WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all();

  const baseUrl = resolveBaseUrl(req);
  const verifyCode = row.member_number || row.card_number;
  const verifyUrl = `${baseUrl}/verify?card=${encodeURIComponent(verifyCode)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 220, margin: 1 });

  res.json({
    valid: row.card_status === 'active' && row.member_status === 'active',
    card: row,
    design,
    logos,
    qrDataUrl,
    verifyUrl
  });
});

app.get('/api/public/card-template', async (req, res) => {
  const code = String(req.query.code || '').trim();
  const design = db.prepare('SELECT * FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get();
  const logos = db
    .prepare('SELECT * FROM card_logos WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all();
  let qrDataUrl = '';
  if (code) {
    const baseUrl = resolveBaseUrl(req);
    const verifyUrl = `${baseUrl}/verify?card=${encodeURIComponent(code)}`;
    qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 220, margin: 1 });
  }
  res.json({ design, logos, qrDataUrl });
});

app.get('/api/public/verify/certificate/:certNumber', async (req, res) => {
  const code = String(req.params.certNumber || '').trim();
  const cert = db
    .prepare(
      `SELECT certificate_number, recipient_name, course_title, issue_date, trainer_name, template_style,
              activity_type, hours_count, grade_ar, title_ar, subtitle_ar, body_text_ar, primary_color, accent_color, status
       FROM certificates WHERE upper(certificate_number) = upper(?)`
    )
    .get(code) as any;
  if (!cert) {
    res.status(404).json({ valid: false, error: 'الشهادة غير موجودة' });
    return;
  }
  const baseUrl = resolveBaseUrl(req);
  const verifyUrl = `${baseUrl}/verify?cert=${encodeURIComponent(cert.certificate_number)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });
  res.json({ valid: cert.status === 'valid', certificate: cert, qrDataUrl, verifyUrl });
});

// ==================== MEMBER PORTAL ====================
app.get('/api/member/profile', requireAuth, async (req: AuthedRequest, res) => {
  const member = db
    .prepare(
      `SELECT m.*, c.name_ar as committee_name, c.slug as committee_slug,
              c.head_name as committee_head_name, c.deputy_head_name as committee_deputy_head_name,
              c.coordinator_name as committee_coordinator_name, c.description_ar as committee_description_ar
       FROM members m LEFT JOIN committees c ON c.id = m.committee_id
       WHERE m.user_id = ? OR lower(m.email) = lower(?)`
    )
    .get(req.user!.userId, req.user!.email) as any;

  const notifications = db
    .prepare('SELECT * FROM notifications WHERE lower(target_email) = lower(?) ORDER BY created_at DESC LIMIT 25')
    .all(req.user!.email);

  const rawCertificates = db
    .prepare('SELECT * FROM certificates WHERE lower(recipient_email) = lower(?) OR member_id = ? ORDER BY issue_date DESC, id DESC')
    .all(req.user!.email, member?.id || -1) as any[];

  const baseUrl = resolveBaseUrl(req);
  const certificates = await Promise.all(
    rawCertificates.map(async (c) => {
      const verifyUrl = `${baseUrl}/verify?cert=${encodeURIComponent(c.certificate_number)}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });
      return { ...c, verifyUrl, qrDataUrl };
    })
  );

  let cardData: any = null;
  let committeeAnnouncements: any[] = [];
  let profileLogs: any[] = [];
  let cardHistory: any[] = [];

  if (member) {
    if (member.committee_id) {
      committeeAnnouncements = db
        .prepare(
          `SELECT id, title_ar, body_ar, author_name, is_pinned, created_at
           FROM committee_announcements
           WHERE committee_id = ?
           ORDER BY is_pinned DESC, id DESC LIMIT 15`
        )
        .all(member.committee_id);
    }
    profileLogs = db
      .prepare('SELECT field_name, old_value, new_value, actor_email, created_at FROM member_profile_logs WHERE member_id = ? ORDER BY id DESC LIMIT 20')
      .all(member.id);
    cardHistory = db
      .prepare('SELECT card_number, event_type, details_ar, created_at FROM card_issuance_history WHERE member_id = ? ORDER BY id DESC LIMIT 15')
      .all(member.id);

    const card = db.prepare('SELECT * FROM membership_cards WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(member.id) as any;
    if (card) {
      const design =
        db.prepare('SELECT * FROM card_designs WHERE id = ?').get(card.design_id || 1) ||
        db.prepare('SELECT * FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get();
      const logos = db.prepare('SELECT * FROM card_logos WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all();
      const verifyCode = member.member_number || card.card_number;
      const verifyUrl = `${baseUrl}/verify?card=${encodeURIComponent(verifyCode)}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 220, margin: 1 });
      cardData = { card, design, logos, qrDataUrl };
    }
  }

  res.json({ member, cardData, notifications, certificates, committeeAnnouncements, profileLogs, cardHistory });
});

app.patch('/api/member/profile', requireAuth, (req: AuthedRequest, res) => {
  const member = db
    .prepare('SELECT * FROM members WHERE user_id = ? OR lower(email) = lower(?)')
    .get(req.user!.userId, req.user!.email) as any;
  if (!member) {
    res.status(404).json({ error: 'لم يتم ربط هذا الحساب بملف عضوية بعد' });
    return;
  }

  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const LOCKED_FIELDS = new Set([
    'member_number',
    'committee_id',
    'position_title',
    'committee_role',
    'status',
    'role',
    'permissions',
    'expires_at',
    'approved_admin_role',
    'national_id_number',
    'full_name',
    'email',
    'avatar_url'
  ]);
  const attemptedLocked = Object.keys(body).filter((k) => LOCKED_FIELDS.has(k));
  if (attemptedLocked.length > 0) {
    res.status(403).json({
      error: `غير مسموح بتعديل البيانات التنظيمية المعتمدة (${attemptedLocked.join('، ')}) من بوابة العضو؛ يرجى التواصل مع الإدارة العليا.`
    });
    return;
  }

  const ALLOWED_CONTACT_FIELDS = [
    'phone',
    'whatsapp',
    'governorate',
    'area',
    'qualification',
    'university_school',
    'major',
    'graduation_year'
  ] as const;

  const updates: string[] = [];
  const params: unknown[] = [];
  const changes: { field: string; oldVal: string; newVal: string }[] = [];

  for (const field of ALLOWED_CONTACT_FIELDS) {
    if (body[field] === undefined) continue;
    let nextVal = String(body[field] ?? '').trim();
    if (field === 'phone' || field === 'whatsapp') {
      nextVal = nextVal.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      if (field === 'phone' && !nextVal) {
        res.status(400).json({ error: 'رقم الهاتف لا يمكن أن يكون فارغًا' });
        return;
      }
    }
    const oldVal = String(member[field] ?? '');
    if (nextVal !== oldVal) {
      updates.push(`${field} = ?`);
      params.push(nextVal);
      changes.push({ field, oldVal, newVal: nextVal });
    }
  }

  if (updates.length === 0) {
    res.json({ success: true, member, message: 'لا توجد تغييرات جديدة للحفظ' });
    return;
  }

  db.transaction(() => {
    db.prepare(`UPDATE members SET ${updates.join(', ')} WHERE id = ?`).run(...params, member.id);
    const insLog = db.prepare(
      `INSERT INTO member_profile_logs (member_id, field_name, old_value, new_value, actor_email, actor_role)
       VALUES (?, ?, ?, ?, ?, 'member')`
    );
    for (const ch of changes) {
      insLog.run(member.id, ch.field, ch.oldVal, ch.newVal, req.user!.email);
    }
  })();

  logSystemAudit(
    req.user!.email,
    'member_self_update_contact',
    'member',
    member.id,
    { member_number: member.member_number, fields: changes.map((c) => c.field) },
    req.ip || ''
  );
  broadcastLiveSync('members');

  const updated = db.prepare('SELECT * FROM members WHERE id = ?').get(member.id);
  res.json({ success: true, member: updated, message: 'تم حفظ تعديلات بيانات التواصل والدراسة بنجاح ✓' });
});

app.post('/api/member/photo', requireAuth, (req: AuthedRequest, res) => {
  const member = db
    .prepare('SELECT * FROM members WHERE user_id = ? OR lower(email) = lower(?)')
    .get(req.user!.userId, req.user!.email) as any;
  if (!member) {
    res.status(404).json({ error: 'لم يتم العثور على ملف العضو' });
    return;
  }

  publicUpload.single('file')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'حجم الصورة يتجاوز الحد الأقصى (8 ميجابايت)' : 'فشل رفع الصورة؛ يرجى المحاولة مرة أخرى' });
      return;
    }
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'يرجى اختيار أو التقاط صورة شخصية قبل الإرسال' });
      return;
    }
    const validation = inspectUploadedMediaBuffer(req.file.buffer, req.file.originalname, {
      allowPdf: false,
      allowVideo: false
    });
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const fname = `avatar_${member.id}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${validation.ext}`;
    const targetDir = path.join(UPLOADS_DIR, 'avatars');
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, fname), req.file.buffer);
    saveMediaBlob(`avatars/${fname}`, validation.mimeType, req.file.buffer);
    const pendingUrl = `/uploads/avatars/${fname}`;

    // IMPORTANT: Never overwrite official avatar_url on the card until approved by Admin
    db.transaction(() => {
      db.prepare(
        `UPDATE members
         SET pending_avatar_url = ?, avatar_approval_status = 'pending', avatar_review_notes = ''
         WHERE id = ?`
      ).run(pendingUrl, member.id);
      db.prepare(
        `INSERT INTO member_profile_logs (member_id, field_name, old_value, new_value, actor_email, actor_role)
         VALUES (?, 'pending_avatar_url', ?, ?, ?, 'member')`
      ).run(member.id, member.pending_avatar_url || member.avatar_url || '', pendingUrl, req.user!.email);
      db.prepare(
        `INSERT INTO notifications (target_role, title_ar, message_ar, ref_type, ref_id)
         VALUES ('membership_manager', 'طلب اعتماد صورة شخصية جديدة', ?, 'member_photo', ?)`
      ).run(`قام العضو ${member.full_name} (${member.member_number}) برفع صورة شخصية جديدة بانتظار المراجعة والاعتماد.`, member.member_number);
    })();

    logSystemAudit(req.user!.email, 'member_photo_submitted', 'member', member.id, { pendingUrl }, req.ip || '');
    broadcastLiveSync('members');
    res.json({
      success: true,
      pending_avatar_url: pendingUrl,
      avatar_approval_status: 'pending',
      message: 'تم رفع الصورة الجديدة وإرسالها للمراجعة الإدارية؛ تبقى صورتك المعتمدة الحالية ظاهرة على الكارنيه لحين الاعتماد ✓'
    });
  });
});

// ==================== ADMIN ROUTES ====================
app.use('/api/admin', adminRoutes);

// ==================== LMS & TRAINEE PORTAL ROUTES ====================
app.use('/api/lms', lmsStudentRoutes);
app.use('/api/lms', lmsAdminRoutes);

// ==================== URL, GOOGLE VERIFICATION, MANIFEST, SITEMAP & ROBOTS ====================
// Explicit Google Search Console HTML Verification endpoint (never redirected to SPA)
app.get('/googlef3c013b384f88d85.html', (_req, res) => {
  res.status(200).type('text/html; charset=utf-8').send('google-site-verification: googlef3c013b384f88d85.html');
});

// Serve root Apple touch icon paths cleanly to avoid crawler/iOS 404s
app.get(['/apple-touch-icon.png', '/apple-touch-icon-precomposed.png'], (_req, res, next) => {
  const iconFile = path.resolve(process.cwd(), 'public', 'icons', 'logo-192.png');
  if (fs.existsSync(iconFile)) {
    res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    res.type('image/png').sendFile(iconFile);
    return;
  }
  next();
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

  const rawSiteShort = (settings.site_name_ar || 'جيل رقمي آمن').trim();
  const officialBrandName = rawSiteShort.startsWith('مبادرة ') ? rawSiteShort : `مبادرة ${rawSiteShort}`;
  const manifest = {
    name: `${officialBrandName} — ${settings.site_name_en || 'SAFE DIGITAL GENERATION'}`,
    short_name: officialBrandName,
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

// ==================== SEO 301 CANONICAL REDIRECTS ====================
const LEGACY_301_MAP: Record<string, string> = {
  '/index.html': '/',
  '/home': '/',
  '/about-us': '/about',
  '/contact-us': '/contact',
  '/events-and-news': '/news-and-events',
  '/news-events': '/news-and-events',
  '/activities': '/events',
  '/team': '/leadership',
  '/membership': '/join'
};

const CANONICAL_STATIC_PATHS = new Set([
  '/', '/about', '/goals', '/leadership', '/committees', '/events', '/news-and-events',
  '/trainings', '/training', '/courses', '/registration-status', '/verify-certificate',
  '/student-portal', '/student-portal/courses', '/student-portal/my-courses', '/student-portal/lessons',
  '/student-portal/exams', '/student-portal/assignments', '/student-portal/certificates',
  '/student-portal/notifications', '/student-portal/profile', '/instructor', '/admin/lms',
  '/news', '/projects', '/gallery', '/join', '/partners', '/library',
  '/contact', '/verify', '/admin', '/dashboard', '/login', '/member'
]);

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }
  const rawUrl = req.originalUrl || req.url || '/';
  const qIdx = rawUrl.indexOf('?');
  const rawPath = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const querySuffix = qIdx >= 0 ? rawUrl.slice(qIdx) : '';

  if (
    rawPath.startsWith('/api') ||
    rawPath.startsWith('/uploads') ||
    rawPath.startsWith('/assets') ||
    rawPath.startsWith('/icons') ||
    rawPath.startsWith('/src') ||
    rawPath.startsWith('/@')
  ) {
    next();
    return;
  }

  const lower = rawPath.toLowerCase();
  const lowerTrimmed = lower.length > 1 ? lower.replace(/\/+$/, '') : lower;
  if (LEGACY_301_MAP[lowerTrimmed]) {
    res.redirect(301, `${LEGACY_301_MAP[lowerTrimmed]}${querySuffix}`);
    return;
  }

  // Normalize trailing slashes on non-root page URLs (prevents duplicate URLs)
  if (rawPath.length > 1 && rawPath.endsWith('/') && !/\.[a-z0-9]+$/i.test(rawPath)) {
    const normalized = rawPath.replace(/\/+$/, '') || '/';
    res.redirect(301, `${normalized}${querySuffix}`);
    return;
  }

  // Normalize uppercase/mixed-case canonical routes to lowercase via 301
  if (rawPath !== lower && CANONICAL_STATIC_PATHS.has(lowerTrimmed)) {
    res.redirect(301, `${lowerTrimmed}${querySuffix}`);
    return;
  }

  next();
});

// ==================== HTML SERVING + DYNAMIC ALL-ROUTE OPEN GRAPH, TWITTER CARDS & SCHEMA.ORG ====================
function injectDynamicSeoAndOpenGraph(
  html: string,
  req: express.Request
): { html: string; noindex: boolean; statusCode: number } {
  const settings = getSettingsMap();
  const baseUrl = resolveBaseUrl(req);
  let rawPathname = (req.originalUrl || req.path || req.url || '/').split('?')[0].split('#')[0].trim() || '/';
  if (/^https?:\/\//i.test(rawPathname)) {
    try {
      rawPathname = new URL(rawPathname).pathname || '/';
    } catch {
      rawPathname = '/';
    }
  }
  const cleanPath = rawPathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  const siteShort = (settings.site_name_ar || 'جيل رقمي آمن').trim();
  const officialBrandName = siteShort.startsWith('مبادرة ') ? siteShort : `مبادرة ${siteShort}`;
  const siteName = officialBrandName;

  const defaultTitle =
    settings.seo_title &&
    settings.seo_title !== 'جيل رقمي آمن — معًا لمستقبل رقمي آمن | SAFE DIGITAL GENERATION' &&
    settings.seo_title !== 'مبادرة جيل رقمي آمن | SAFE DIGITAL GENERATION – معاً لمستقبل رقمي آمن'
      ? settings.seo_title
      : DEFAULT_HOME_SEO_TITLE;
  const defaultDesc =
    settings.seo_description &&
    settings.seo_description !==
      'المنصة الرسمية لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن (1279 لسنة 2025) بوزارة التضامن الاجتماعي.'
      ? settings.seo_description
      : DEFAULT_HOME_SEO_DESC;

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

  interface RouteMetaEntry {
    title: string;
    desc: string;
    keywords?: string;
    schemaType?: 'WebPage' | 'AboutPage' | 'CollectionPage' | 'ContactPage';
    breadcrumbLabel: string;
    noindex?: boolean;
  }

  const routeMetaMap: Record<string, RouteMetaEntry> = {
    '/': {
      title: defaultTitle,
      desc: defaultDesc,
      keywords: DEFAULT_KEYWORDS_AR,
      schemaType: 'WebPage',
      breadcrumbLabel: 'الرئيسية'
    },
    '/about': {
      title: `من نحن والرؤية والمظلة الرسمية | مبادرة ${siteShort}`,
      desc: 'تعرف على مبادرة جيل رقمي آمن في مصر، رؤيتها ورسالتها نحو فضاء رقمي آمن للجميع، ومظلتها الرسمية تحت الاتحاد النوعي حكاية وطن المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي.',
      keywords: 'من نحن جيل رقمي آمن, مبادرة جيل رقمي آمن مصر, الاتحاد النوعي حكاية وطن 1279 لسنة 2025, وزارة التضامن الاجتماعي',
      schemaType: 'AboutPage',
      breadcrumbLabel: 'من نحن والرؤية'
    },
    '/goals': {
      title: `أهداف مبادرة ${siteShort} الاستراتيجية | 12 هدفاً للتمكين والأمن الرقمي`,
      desc: 'استعرض الأهداف الاثني عشر لمبادرة جيل رقمي آمن في مصر لنشر الثقافة الرقمية والأمن السيبراني ومكافحة العنف الرقمي وتأهيل الشباب في البرمجة والذكاء الاصطناعي.',
      keywords: 'أهداف مبادرة جيل رقمي آمن, الأمن الرقمي, السلامة الرقمية, الثقافة الرقمية, تمكين الشباب رقمياً',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'أهداف المبادرة'
    },
    '/leadership': {
      title: `القيادات والهيكل التنظيمي | مبادرة ${siteShort}`,
      desc: 'تعرف على رئيس وقيادات مبادرة جيل رقمي آمن، مجلس الإدارة، منسقي المحافظات، ورؤساء اللجان التخصصية المسؤولة عن أنشطة التوعية والتدريب في مصر.',
      keywords: 'قيادات مبادرة جيل رقمي آمن, الهيكل التنظيمي جيل رقمي آمن, مبادرات التوعية الرقمية في مصر',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'القيادات والهيكل التنظيمي'
    },
    '/committees': {
      title: `اللجان المتخصصة العشر | مبادرة ${siteShort}`,
      desc: 'اكتشف اللجان التخصصية العشر في مبادرة جيل رقمي آمن: الموارد البشرية، التنظيم، التدريب والتثقيف، لجنة التدريب للمدربين المعتمدين، التكنولوجيا، العلاقات العامة، الميديا، التسويق، المتابعة والتقييم، والبحث والتطوير.',
      keywords: 'لجان مبادرة جيل رقمي آمن, لجنة التدريب, لجنة التكنولوجيا والبرمجة, تمكين الشباب رقمياً',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'اللجان المتخصصة'
    },
    '/events': {
      title: `الأنشطة والفعاليات والندوات | مبادرة ${siteShort}`,
      desc: 'جدول الندوات التوعوية، ورش العمل الميدانية والأونلاين، والمؤتمرات والحملات التي تنظمها مبادرة جيل رقمي آمن في الجامعات ومراكز الشباب بمصر.',
      keywords: 'فعاليات مبادرة جيل رقمي آمن, مبادرات التوعية الرقمية في مصر, ندوات الأمن الرقمي, السلامة الرقمية',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'الأنشطة والفعاليات'
    },
    '/news-and-events': {
      title: `الأخبار والأنشطة والفعاليات | مبادرة ${siteShort}`,
      desc: 'بوابة المركز الإعلامي الموحدة لمتابعة أخبار مبادرة جيل رقمي آمن وبياناتها الرسمية إلى جانب جدول الندوات وورش العمل القادمة والتسجيل فيها.',
      keywords: 'أخبار وفعاليات جيل رقمي آمن, مبادرة جيل رقمي آمن مصر, التوعية الرقمية, الأمن الرقمي',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'الأخبار والفعاليات'
    },
    '/trainings': {
      title: `البرامج التدريبية في التكنولوجيا والذكاء الاصطناعي والأمن الرقمي | ${siteShort}`,
      desc: 'برامج ومسارات تدريبية مجانية لشباب مصر في الأمن السيبراني، البرمجة، الذكاء الاصطناعي، التصميم والميديا، والسلامة الرقمية من مبادرة جيل رقمي آمن.',
      keywords: 'التدريب على التكنولوجيا والذكاء الاصطناعي, دورات الأمن السيبراني, تمكين الشباب رقمياً, جيل رقمي آمن',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'البرامج التدريبية'
    },
    '/news': {
      title: `الأخبار والبيانات الإعلامية الرسمية | مبادرة ${siteShort}`,
      desc: 'المركز الإعلامي لمبادرة جيل رقمي آمن: تابع أحدث الأخبار، البيانات الرسمية، التقارير الميدانية، وإنجازات المبادرة في التوعية الرقمية وتدريب الشباب.',
      keywords: 'أخبار مبادرة جيل رقمي آمن, بيانات جيل رقمي آمن, التوعية الرقمية في مصر, SAFE DIGITAL GENERATION',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'الأخبار والبيانات'
    },
    '/projects': {
      title: `المبادرات والمشروعات المجتمعية والرقمية | ${siteShort}`,
      desc: 'تعرف على المشروعات والحملات الميدانية التي تنفذها مبادرة جيل رقمي آمن في المدارس والجامعات ومراكز الشباب لنشر السلامة الرقمية ومكافحة الابتزاز الإلكتروني.',
      keywords: 'مشروعات جيل رقمي آمن, مبادرات التوعية الرقمية في مصر, السلامة الرقمية للطلاب',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'المبادرات والمشروعات'
    },
    '/gallery': {
      title: `معرض الصور والفيديوهات التوثيقي | مبادرة ${siteShort}`,
      desc: 'الأرشيف البصري لندوات التوعية الرقمية، ورش البرمجة والأمن السيبراني، والمشاركات المجتمعية لمبادرة جيل رقمي آمن في مختلف المحافظات.',
      keywords: 'صور فعاليات جيل رقمي آمن, معرض مبادرة جيل رقمي آمن, ورش التوعية الرقمية مصر',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'معرض الصور والفيديوهات'
    },
    '/join': {
      title: `انضم إلى مبادرة ${siteShort} | استمارة العضوية والتطوع والكارنيه الإلكتروني`,
      desc: 'سجل الآن للانضمام والتطوع في لجان مبادرة جيل رقمي آمن في مصر، اختر تخصصك التقني أو التوعوي واحصل على رقم العضوية والكارنيه الإلكتروني الرسمي.',
      keywords: 'انضم إلى مبادرة جيل رقمي آمن, التطوع في جيل رقمي آمن, عضوية مبادرة جيل رقمي آمن مصر',
      schemaType: 'WebPage',
      breadcrumbLabel: 'انضم إلى المبادرة'
    },
    '/partners': {
      title: `الشركاء والمظلة الرسمية | مبادرة ${siteShort}`,
      desc: 'الجهات الرسمية والشركاء والداعمون لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن (1279 لسنة 2025) بوزارة التضامن الاجتماعي.',
      keywords: 'شركاء مبادرة جيل رقمي آمن, الاتحاد النوعي حكاية وطن, وزارة التضامن الاجتماعي',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'الشركاء والمظلة الرسمية'
    },
    '/library': {
      title: `المكتبة الرقمية وأدلة السلامة والأمن السيبراني | ${siteShort}`,
      desc: 'حمّل أدلة السلامة الرقمية، حقائب التوعية بمكافحة التنمر والابتزاز الإلكتروني، ومصادر تعلم البرمجة والذكاء الاصطناعي من المكتبة الرقمية لمبادرة جيل رقمي آمن.',
      keywords: 'المكتبة الرقمية جيل رقمي آمن, أدلة السلامة الرقمية, الثقافة الرقمية, الأمن الرقمي',
      schemaType: 'CollectionPage',
      breadcrumbLabel: 'المكتبة الرقمية'
    },
    '/contact': {
      title: `تواصل معنا | الإدارة الرسمية لمبادرة ${siteShort}`,
      desc: 'تواصل مع إدارة مبادرة جيل رقمي آمن عبر البريد الرسمي أو واتساب أو نموذج المراسلة للاستفسارات والتعاون المؤسسي والفعاليات التدريبية في مصر.',
      keywords: 'تواصل مع مبادرة جيل رقمي آمن, بريد جيل رقمي آمن, رقم مبادرة جيل رقمي آمن',
      schemaType: 'ContactPage',
      breadcrumbLabel: 'تواصل معنا'
    },
    '/verify': {
      title: `التحقق من الكارنيه الإلكتروني والشهادات المعتمدة | ${siteShort}`,
      desc: 'بوابة التحقق الرقمي الفوري من صحة كارنيه العضوية وشهادات التدريب الصادرة عن مبادرة جيل رقمي آمن باستخدام رقم العضوية أو رمز QR.',
      keywords: 'التحقق من كارنيه جيل رقمي آمن, التحقق من شهادات جيل رقمي آمن',
      schemaType: 'WebPage',
      breadcrumbLabel: 'التحقق من الكارنيه والشهادات'
    },
    '/admin': { title: `لوحة الإدارة | ${siteShort}`, desc: defaultDesc, breadcrumbLabel: 'لوحة الإدارة', noindex: true },
    '/dashboard': { title: `لوحة التحكم | ${siteShort}`, desc: defaultDesc, breadcrumbLabel: 'لوحة التحكم', noindex: true },
    '/login': { title: `تسجيل الدخول | ${siteShort}`, desc: defaultDesc, breadcrumbLabel: 'تسجيل الدخول', noindex: true },
    '/member': { title: `بوابة العضو والكارنيه الإلكتروني | ${siteShort}`, desc: defaultDesc, breadcrumbLabel: 'بوابة العضو', noindex: true }
  };

  let statusCode = 200;
  const staticEntry = routeMetaMap[cleanPath];
  let pageTitle = staticEntry?.title || defaultTitle;
  let pageDesc = staticEntry?.desc || defaultDesc;
  let pageKeywords = staticEntry?.keywords || DEFAULT_KEYWORDS_AR;
  let schemaPageType: 'WebPage' | 'AboutPage' | 'CollectionPage' | 'ContactPage' = staticEntry?.schemaType || 'WebPage';
  let canonicalUrl = `${baseUrl}${cleanPath}`;
  let ogType: 'website' | 'article' = 'website';
  let ogImage = defaultShareImage;
  let ogImageAlt = siteShort;
  let robotsContent = staticEntry?.noindex ? 'noindex, nofollow' : 'index, follow';
  let extraMeta = '';

  const breadcrumbsList: { label: string; url: string; href?: string }[] = [
    { label: 'الرئيسية', url: `${baseUrl}/`, href: '/' }
  ];
  if (staticEntry && cleanPath !== '/') {
    breadcrumbsList.push({ label: staticEntry.breadcrumbLabel, url: canonicalUrl, href: cleanPath });
  }

  const sameAs = [settings.facebook_url, settings.instagram_url, settings.tiktok_url, settings.youtube_url, settings.linkedin_url]
    .filter((u) => Boolean(u && u.trim()));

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
    name: officialBrandName,
    alternateName: [siteShort, settings.site_name_en || 'SAFE DIGITAL GENERATION', 'Safe Digital Generation Initiative'],
    url: `${baseUrl}/`,
    slogan: settings.site_slogan_ar || 'معاً لمستقبل رقمي آمن',
    description: defaultDesc,
    logo: logoImageObject,
    image: { '@id': `${baseUrl}/#logo` },
    email: settings.email || 'generationdigitalsafe@gmail.com',
    telephone: settings.phone || '+201277714301',
    areaServed: {
      '@type': 'Country',
      name: 'Egypt'
    },
    memberOf: {
      '@type': 'Organization',
      name: 'الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي'
    },
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: settings.phone || '+201277714301',
      email: settings.email || 'generationdigitalsafe@gmail.com',
      contactType: 'customer support',
      availableLanguage: ['Arabic', 'English']
    },
    sameAs
  };

  const websiteSchema: Record<string, unknown> = {
    '@type': 'WebSite',
    '@id': `${baseUrl}/#website`,
    url: `${baseUrl}/`,
    name: officialBrandName,
    alternateName: [siteShort, settings.site_name_en || 'SAFE DIGITAL GENERATION'],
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

  let matchedDynamicRoute = false;

  // Dynamic News Article Route (/news/:slug)
  const newsMatch = cleanPath.match(/^\/news\/([^/]+)$/);
  if (newsMatch) {
    matchedDynamicRoute = true;
    const slug = safeDecode(newsMatch[1]);
    const item = db.prepare("SELECT * FROM news WHERE slug = ? AND status = 'published'").get(slug) as any;
    if (item) {
      ogType = 'article';
      canonicalUrl = `${baseUrl}/news/${encodeURIComponent(item.slug)}`;
      pageTitle = `${item.title_ar} | ${siteShort}`;
      pageDesc = (item.excerpt_ar || item.content_ar || '').replace(/\s+/g, ' ').trim().slice(0, 165) || defaultDesc;
      if (item.keywords) pageKeywords = item.keywords;
      const chosenRawImg = item.share_image_url || item.cover_image || item.logo_url || settings.og_image_url || settings.logo_url;
      ogImage = toPublicUrl(chosenRawImg, baseUrl);
      ogImageAlt = item.cover_alt || item.title_ar;
      extraMeta = `
    <meta property="article:published_time" content="${escHtml(item.published_at || '')}" />
    <meta property="article:modified_time" content="${escHtml(item.updated_at || item.published_at || '')}" />
    <meta property="article:section" content="${escHtml(item.category || 'أخبار المبادرة')}" />`;

      breadcrumbsList.push({ label: 'الأخبار والبيانات', url: `${baseUrl}/news`, href: '/news' });
      breadcrumbsList.push({ label: item.title_ar, url: canonicalUrl, href: cleanPath });

      graphItems.push({
        '@type': 'NewsArticle',
        mainEntityOfPage: canonicalUrl,
        headline: item.title_ar,
        description: pageDesc,
        image: [ogImage],
        datePublished: item.published_at,
        dateModified: item.updated_at || item.published_at,
        inLanguage: 'ar',
        author: {
          '@type': 'Organization',
          name: item.department_ar || item.author_name || siteName
        },
        publisher: {
          '@id': `${baseUrl}/#organization`
        },
        articleSection: item.category || 'أخبار المبادرة',
        keywords: item.keywords || pageKeywords
      });
    } else {
      statusCode = 404;
      robotsContent = 'noindex, nofollow';
      pageTitle = `الخبر غير موجود (404) | ${siteShort}`;
      pageDesc = 'الصفحة المطلوبة غير متوفرة أو تم نقلها.';
    }
  }

  // Dynamic Committee Route (/committees/:slug)
  const committeeMatch = cleanPath.match(/^\/committees\/([^/]+)$/);
  if (committeeMatch) {
    matchedDynamicRoute = true;
    const slug = safeDecode(committeeMatch[1]);
    const com = db.prepare('SELECT * FROM committees WHERE slug = ? AND is_active = 1').get(slug) as any;
    if (com) {
      canonicalUrl = `${baseUrl}/committees/${encodeURIComponent(com.slug)}`;
      pageTitle = `${com.name_ar} | مبادرة ${siteShort}`;
      pageDesc = (com.description_ar || defaultDesc).slice(0, 165);
      pageKeywords = `${com.name_ar}, لجان مبادرة جيل رقمي آمن, ${DEFAULT_KEYWORDS_AR}`;
      ogImage = toPublicUrl(com.logo_url || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = com.name_ar;
      breadcrumbsList.push({ label: 'اللجان المتخصصة', url: `${baseUrl}/committees`, href: '/committees' });
      breadcrumbsList.push({ label: com.name_ar, url: canonicalUrl, href: cleanPath });
    } else {
      statusCode = 404;
      robotsContent = 'noindex, nofollow';
      pageTitle = `اللجنة غير موجودة (404) | ${siteShort}`;
      pageDesc = 'الصفحة المطلوبة غير متوفرة.';
    }
  }

  // Dynamic Event Route (/events/:id)
  const eventMatch = cleanPath.match(/^\/events\/(\d+)$/);
  if (eventMatch) {
    matchedDynamicRoute = true;
    const evId = Number(eventMatch[1]);
    const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(evId) as any;
    if (ev) {
      canonicalUrl = `${baseUrl}/events/${ev.id}`;
      pageTitle = `${ev.title_ar} | مبادرة ${siteShort}`;
      pageDesc = (ev.description_ar || defaultDesc).replace(/\s+/g, ' ').trim().slice(0, 165);
      pageKeywords = `${ev.title_ar}, فعاليات مبادرة جيل رقمي آمن, ${DEFAULT_KEYWORDS_AR}`;
      ogImage = toPublicUrl(ev.share_image_url || ev.cover_image || ev.logo_url || settings.og_image_url || settings.logo_url, baseUrl);
      ogImageAlt = ev.cover_alt || ev.title_ar;
      breadcrumbsList.push({ label: 'الأنشطة والفعاليات', url: `${baseUrl}/events`, href: '/events' });
      breadcrumbsList.push({ label: ev.title_ar, url: canonicalUrl, href: cleanPath });

      graphItems.push({
        '@type': 'Event',
        name: ev.title_ar,
        description: pageDesc,
        startDate: ev.event_date,
        image: [ogImage],
        url: canonicalUrl,
        inLanguage: 'ar',
        eventAttendanceMode:
          ev.attendance_mode === 'online'
            ? 'https://schema.org/OnlineEventAttendanceMode'
            : ev.attendance_mode === 'hybrid'
              ? 'https://schema.org/MixedEventAttendanceMode'
              : 'https://schema.org/OfflineEventAttendanceMode',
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
      statusCode = 404;
      robotsContent = 'noindex, nofollow';
      pageTitle = `الفعالية غير موجودة (404) | ${siteShort}`;
      pageDesc = 'الفعالية المطلوبة غير متوفرة.';
    }
  }

  // LMS public pages & authenticated portals
  if (!staticEntry && !matchedDynamicRoute) {
    if (cleanPath === '/training' || cleanPath === '/courses') {
      matchedDynamicRoute = true;
      pageTitle = `البرامج والدورات التدريبية | ${siteShort}`;
      pageDesc = 'استعرض البرامج التدريبية المعتمدة في مبادرة جيل رقمي آمن وتقدم إلكترونياً.';
    } else if (/^\/courses\/\d+(\/register)?$/.test(cleanPath)) {
      const cid = Number(cleanPath.replace('/courses/', '').replace('/register', ''));
      const cRow = db.prepare(`SELECT title_ar, summary_ar FROM trainings WHERE id = ? AND COALESCE(is_archived,0) = 0 AND COALESCE(is_published,1) = 1`).get(cid) as any;
      matchedDynamicRoute = true;
      if (cRow) {
        pageTitle = cleanPath.endsWith('/register')
          ? `التقدم لدورة ${cRow.title_ar} | ${siteShort}`
          : `${cRow.title_ar} | ${siteShort}`;
        pageDesc = cRow.summary_ar || pageDesc;
      } else {
        statusCode = 404;
        robotsContent = 'noindex, nofollow';
        pageTitle = `الدورة غير موجودة (404) | ${siteShort}`;
      }
    } else if (cleanPath === '/registration-status') {
      matchedDynamicRoute = true;
      pageTitle = `الاستعلام عن حالة طلب التدريب | ${siteShort}`;
      pageDesc = 'تابع حالة طلب الالتحاق بالبرامج التدريبية لمبادرة جيل رقمي آمن.';
    } else if (cleanPath === '/verify-certificate') {
      matchedDynamicRoute = true;
      pageTitle = `التحقق من صحة الشهادات التدريبية | ${siteShort}`;
      pageDesc = 'تحقق إلكترونياً من صحة وسريان الشهادات الصادرة عن مبادرة جيل رقمي آمن.';
    } else if (
      cleanPath === '/student-portal' ||
      cleanPath.startsWith('/student-portal/') ||
      cleanPath === '/instructor' ||
      cleanPath === '/admin/lms'
    ) {
      matchedDynamicRoute = true;
      robotsContent = 'noindex, nofollow';
      pageTitle =
        cleanPath === '/admin/lms'
          ? `لوحة إدارة التدريب (LMS) | ${siteShort}`
          : cleanPath === '/instructor'
            ? `بوابة المدرب | ${siteShort}`
            : `بوابة المتدرب | ${siteShort}`;
      pageDesc = 'بوابة المتدرب ونظام إدارة التعلم الإلكتروني لمبادرة جيل رقمي آمن.';
    }
  }

  // Handle unmatched paths with genuine HTTP 404 + noindex (no soft 404s!)
  if (!staticEntry && !matchedDynamicRoute) {
    statusCode = 404;
    robotsContent = 'noindex, nofollow';
    pageTitle = `الصفحة غير موجودة (404) | ${siteShort}`;
    pageDesc = 'الصفحة التي طلبتها غير موجودة في موقع مبادرة جيل رقمي آمن.';
  }

  // Structured data for real DB items on list pages
  if (cleanPath === '/events' || cleanPath === '/news-and-events') {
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

  if (cleanPath === '/news' || cleanPath === '/news-and-events') {
    const recentNews = db
      .prepare("SELECT slug, title_ar, excerpt_ar, published_at, updated_at, cover_image FROM news WHERE status = 'published' ORDER BY published_at DESC LIMIT 10")
      .all() as any[];
    if (recentNews.length > 0) {
      graphItems.push({
        '@type': 'ItemList',
        name: 'أخبار وبيانات مبادرة جيل رقمي آمن',
        itemListElement: recentNews.map((n, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${baseUrl}/news/${encodeURIComponent(n.slug)}`,
          name: n.title_ar
        }))
      });
    }
  }

  if (cleanPath === '/trainings') {
    const trainingRows = db.prepare('SELECT * FROM trainings ORDER BY created_at DESC LIMIT 12').all() as any[];
    for (const tr of trainingRows) {
      graphItems.push({
        '@type': 'Course',
        name: tr.title_ar,
        description: (tr.description_ar || '').replace(/\s+/g, ' ').trim().slice(0, 200),
        inLanguage: 'ar',
        provider: { '@id': `${baseUrl}/#organization` },
        ...(tr.start_date
          ? {
              hasCourseInstance: {
                '@type': 'CourseInstance',
                courseMode:
                  tr.delivery_mode === 'online' ? 'online' : tr.delivery_mode === 'onsite' ? 'onsite' : 'blended',
                startDate: tr.start_date,
                ...(tr.trainer_name
                  ? {
                      instructor: {
                        '@type': 'Person',
                        name: tr.trainer_name
                      }
                    }
                  : {})
              }
            }
          : {})
      });
    }
  }

  if (cleanPath === '/committees') {
    const comRows = db.prepare('SELECT slug, name_ar FROM committees WHERE is_active = 1 ORDER BY sort_order ASC').all() as any[];
    if (comRows.length > 0) {
      graphItems.push({
        '@type': 'ItemList',
        name: 'اللجان المتخصصة بمبادرة جيل رقمي آمن',
        itemListElement: comRows.map((c, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${baseUrl}/committees/${encodeURIComponent(c.slug)}`,
          name: c.name_ar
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

  const isNoindex = robotsContent.includes('noindex') || statusCode === 404;

  if (!isNoindex) {
    graphItems.push({
      '@type': schemaPageType,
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

    graphItems.push({
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbsList.map((b, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: b.label,
        item: b.url
      }))
    });
  }

  const safeSchemaJson = JSON.stringify({ '@context': 'https://schema.org', '@graph': graphItems }).replace(/</g, '\\u003c');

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
  const heroPreloadUrl = toPublicUrl(settings.hero_image_url || '/assets/images/hero_digital_safety_1795097420204.jpg', '');
  const heroPreloadHtml =
    cleanPath === '/' && heroPreloadUrl.startsWith('/')
      ? `\n    <link rel="preload" as="image" href="${escHtml(heroPreloadUrl)}" fetchpriority="high" />`
      : '';

  const metaBlock = `
    <title>${escHtml(pageTitle)}</title>
    <meta name="description" content="${escHtml(pageDesc)}" />
    <meta name="keywords" content="${escHtml(pageKeywords)}" />
    <meta name="application-name" content="${escHtml(officialBrandName)}" />
    <meta name="apple-mobile-web-app-title" content="${escHtml(officialBrandName)}" />
    <meta name="robots" content="${escHtml(robotsContent)}" />
    ${!isNoindex ? `<link rel="canonical" href="${escHtml(canonicalUrl)}" />` : ''}
    ${iconLinksHtml}
    <link rel="manifest" href="/manifest.webmanifest" />${heroPreloadHtml}
    <meta property="og:type" content="${ogType}" />
    <meta property="og:locale" content="ar_EG" />
    <meta property="og:site_name" content="${escHtml(officialBrandName)}" />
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
    .replace(/<meta[^>]+name="application-name"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="apple-mobile-web-app-title"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="robots"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="thumbnail"[^>]*>/gi, '')
    .replace(/<meta[^>]+property="og:[^"]+"[^>]*>/gi, '')
    .replace(/<meta[^>]+property="article:[^"]+"[^>]*>/gi, '')
    .replace(/<meta[^>]+name="twitter:[^"]+"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="canonical"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="icon"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="shortcut icon"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="apple-touch-icon"[^>]*>/gi, '')
    .replace(/<link[^>]+rel="manifest"[^>]*>/gi, '')
    .replace(/<script[^>]+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace('</head>', `${metaBlock}\n  </head>`);

  // Embed non-sensitive public snapshot for instant initial paint (breaks JS -> API -> LCP waterfall)
  if (cleanPath !== '/admin' && cleanPath !== '/dashboard') {
    try {
      const preloadPayload = {
        rev: getLiveRevision(),
        bootstrap: getPublicBootstrapData(),
        ...(cleanPath === '/' ? { home: getPublicHomeData() } : {})
      };
      const safeInitialJson = JSON.stringify(preloadPayload).replace(/</g, '\\u003c');
      outputHtml = outputHtml.replace(
        '<div id="root"></div>',
        `<div id="root"></div>\n    <script id="sdg-preload-data" type="application/json">${safeInitialJson}</script>`
      );
    } catch {
      // Non-fatal; client fetches normally if snapshot fails
    }
  }

  const userAgent = String(req.headers['user-agent'] || '');
  const isCrawlerBot =
    /googlebot|google-inspectiontool|googleother|storebot-google|adsbot-google|mediapartners-google|google-extended|bingbot|yandex|duckduckbot|baiduspider|slurp|applebot|facebookexternalhit|facebot|whatsapp|telegrambot|twitterbot|linkedinbot|pinterest|slackbot|discordbot|vkshare|w3c_validator|lighthouse|petalbot|semrushbot|ahrefsbot|mj12bot|bytespider|oai-searchbot|gptbot|claudebot|perplexitybot/i.test(
      userAgent
    );

  if (!isNoindex && isCrawlerBot) {
    const ssrFallback = buildSsrFallbackHtml(cleanPath, pageTitle, pageDesc, settings, breadcrumbsList);
    if (ssrFallback) {
      outputHtml = outputHtml.replace('<div id="root"></div>', `<div id="root">${ssrFallback}</div>`);
    }
  }

  return { html: outputHtml, noindex: isNoindex, statusCode };
}

async function startServer() {
  try {
    syncPublicSeoFiles();
  } catch (err) {
    console.warn('SEO file sync warning:', err);
  }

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
    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/uploads')) {
        next();
        return;
      }
      try {
        const template = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const { html, noindex, statusCode } = injectDynamicSeoAndOpenGraph(transformed, req);
        res
          .status(statusCode)
          .set({
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'X-Robots-Tag': noindex ? 'noindex, nofollow' : 'index, follow'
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

    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        index: false,
        maxAge: '365d',
        immutable: true,
        setHeaders: (res) => {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
        setHeaders: (res) => {
          res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
        }
      })
    );
    if (fs.existsSync(publicDir)) {
      app.use(
        express.static(publicDir, {
          index: false,
          maxAge: '7d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('.xml') || filePath.endsWith('robots.txt')) {
              res.setHeader('Cache-Control', 'public, max-age=300');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
            }
          }
        })
      );
    }
    // Return clean 404 text/plain for missing static files so browsers/crawlers never parse HTML as JS/CSS/Image
    app.use(['/assets', '/uploads', '/icons'], (_req, res) => {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.status(404).type('text/plain; charset=utf-8').send('Asset not found');
    });
    app.get('*', (req, res) => {
      const baseHtml = cachedProdHtml || (fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '');
      if (!baseHtml) {
        res.status(503).type('text/plain; charset=utf-8').send('Application build not found.');
        return;
      }
      let html = baseHtml;
      let noindex = false;
      let statusCode = 200;
      try {
        const rendered = injectDynamicSeoAndOpenGraph(baseHtml, req);
        html = rendered.html;
        noindex = rendered.noindex;
        statusCode = rendered.statusCode;
      } catch (err) {
        console.warn('SEO injection fallback:', err);
      }
      res
        .status(statusCode)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': !noindex && statusCode === 200 ? 'public, max-age=60, stale-while-revalidate=300' : 'no-store, no-cache, must-revalidate',
          'Vary': 'Accept-Encoding, User-Agent',
          'X-Robots-Tag': noindex ? 'noindex, nofollow' : 'index, follow'
        })
        .end(html);
    });
  }

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err);
    if (res.headersSent) return;
    res.status(err?.status || 500).json({ error: 'حدث خطأ غير متوقع في الخادم' });
  });

  let stopExternalSyncBridge: (() => void) | null = null;
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Safe Digital Generation platform running at http://0.0.0.0:${PORT}`);
    deduplicateSiteContentTables();
    stopExternalSyncBridge = startExternalLiveSyncBridge();
  });

  const shutdown = () => {
    stopExternalSyncBridge?.();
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
