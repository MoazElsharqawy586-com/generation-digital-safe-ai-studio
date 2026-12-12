import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const SECRET_FILE = path.resolve(process.cwd(), 'data', '.session_secret');

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim();
  }
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}

const SESSION_SECRET = getSessionSecret();
export const SESSION_COOKIE_NAME = 'sdg_session';

export const PERMISSION_GROUPS = [
  {
    id: 'admins_group',
    title_ar: 'صلاحيات المسؤولين والمشرفين',
    items: [
      { key: 'admins', label_ar: 'عرض قائمة المسؤولين والصلاحيات' },
      { key: 'admins:create', label_ar: 'إضافة / ترقية مسؤولين جدد' },
      { key: 'admins:edit', label_ar: 'تعديل بيانات وأدوار وكلمات مرور المسؤولين' },
      { key: 'admins:delete', label_ar: 'حذف / إيقاف حسابات المسؤولين' }
    ]
  },
  {
    id: 'members_group',
    title_ar: 'صلاحيات المستخدمين والأعضاء',
    items: [
      { key: 'members', label_ar: 'عرض قائمة الأعضاء' },
      { key: 'members:create', label_ar: 'إضافة عضو / مستخدم جديد' },
      { key: 'members:edit', label_ar: 'تعديل بيانات الأعضاء وتفعيل كلمات المرور' },
      { key: 'members:photo_review', label_ar: 'مراجعة واعتماد صور الأعضاء والكارنيهات' },
      { key: 'members:export', label_ar: 'تصدير تقارير وسجلات الأعضاء Excel' },
      { key: 'members:delete', label_ar: 'أرشفة الأعضاء (الحذف النهائي محظور)' }
    ]
  },
  {
    id: 'membership_group',
    title_ar: 'طلبات الانضمام والكارنيهات',
    items: [
      { key: 'applications', label_ar: 'مراجعة طلبات العضوية وإدارة أسئلة الانضمام' },
      { key: 'cards', label_ar: 'إصدار وتصميم الكارنيهات الإلكترونية' }
    ]
  },
  {
    id: 'content_group',
    title_ar: 'المحتوى الإعلامي واللجان والهيكل التنظيمي',
    items: [
      { key: 'dashboard', label_ar: 'عرض لوحة الإحصائيات العامة' },
      { key: 'leadership', label_ar: 'إدارة القيادات والهيكل التنظيمي' },
      { key: 'org:manage', label_ar: 'تعيين ونقل وترقية المناصب والقيادات باللجان' },
      { key: 'committees', label_ar: 'إدارة اللجان التخصصية العشر' },
      { key: 'committees:workspace', label_ar: 'الوصول لمساحة عمل اللجان وتوجيهاتها' },
      { key: 'news', label_ar: 'إدارة الأخبار والبيانات الإعلامية' },
      { key: 'events', label_ar: 'إدارة الأنشطة والفعاليات' },
      { key: 'projects', label_ar: 'إدارة المشروعات' },
      { key: 'media', label_ar: 'إدارة معرض الصور والفيديوهات' },
      { key: 'partners', label_ar: 'إدارة الشركاء والشريط المتحرك' }
    ]
  },
  {
    id: 'academy_settings_group',
    title_ar: 'التدريب والشهادات والإعدادات وحماية البيانات',
    items: [
      { key: 'trainings', label_ar: 'إدارة البرامج التدريبية' },
      { key: 'certificates', label_ar: 'إصدار الشهادات الإلكترونية' },
      { key: 'library', label_ar: 'إدارة المكتبة الرقمية' },
      { key: 'contacts', label_ar: 'إدارة رسائل تواصل معنا' },
      { key: 'logos', label_ar: 'إدارة الشعارات والهوية البصرية' },
      { key: 'settings', label_ar: 'إعدادات الموقع والهوية البصرية و SEO' },
      { key: 'db:protection', label_ar: 'فحص سلامة قاعدة البيانات والنسخ الاحتياطي' },
      { key: 'audit', label_ar: 'عرض سجل التدقيق والعمليات' }
    ]
  },
  {
    id: 'lms_group',
    title_ar: 'نظام إدارة التعلم وبوابة المتدرب (LMS)',
    items: [
      { key: 'lms', label_ar: 'الوصول إلى لوحة إدارة التدريب (LMS)' },
      { key: 'lms:courses', label_ar: 'إنشاء وتعديل وأرشفة الدورات والمناهج' },
      { key: 'lms:applications', label_ar: 'مراجعة وقبول ورفض طلبات الالتحاق بالدورات' },
      { key: 'lms:trainees', label_ar: 'إدارة ملفات المتدربين والتسجيلات' },
      { key: 'lms:instructors', label_ar: 'إدارة حسابات وصلاحيات المدربين' },
      { key: 'lms:grading', label_ar: 'إدارة الاختبارات والتكليفات والتقييم' },
      { key: 'lms:attendance', label_ar: 'إدارة جلسات وسجلات الحضور والغياب' },
      { key: 'lms:reports', label_ar: 'عرض وتصدير تقارير التدريب' }
    ]
  }
];

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  super_admin: ['*'],
  president: ['*'],
  vice_president: [
    'dashboard',
    'members',
    'members:create',
    'members:edit',
    'members:photo_review',
    'members:export',
    'applications',
    'cards',
    'leadership',
    'org:manage',
    'committees',
    'committees:workspace',
    'news',
    'events',
    'trainings',
    'projects',
    'media',
    'certificates',
    'partners',
    'library',
    'contacts',
    'db:protection',
    'audit'
  ],
  assistant_president: [
    'dashboard',
    'members',
    'members:edit',
    'members:photo_review',
    'members:export',
    'applications',
    'cards',
    'leadership',
    'committees',
    'committees:workspace',
    'events',
    'projects',
    'audit'
  ],
  admin: [
    'dashboard',
    'members',
    'members:create',
    'members:edit',
    'members:photo_review',
    'members:export',
    'members:delete',
    'applications',
    'cards',
    'leadership',
    'org:manage',
    'committees',
    'committees:workspace',
    'news',
    'events',
    'trainings',
    'projects',
    'media',
    'certificates',
    'partners',
    'library',
    'contacts',
    'logos',
    'settings',
    'db:protection',
    'admins',
    'admins:create',
    'admins:edit',
    'admins:delete',
    'audit',
    'lms',
    'lms:courses',
    'lms:applications',
    'lms:trainees',
    'lms:instructors',
    'lms:grading',
    'lms:attendance',
    'lms:reports'
  ],
  committee_head: [
    'dashboard',
    'members',
    'members:edit',
    'members:photo_review',
    'members:export',
    'applications',
    'committees:read',
    'committees:workspace',
    'events'
  ],
  committee_vp: [
    'dashboard',
    'members',
    'members:edit',
    'members:photo_review',
    'applications',
    'committees:read',
    'committees:workspace',
    'events'
  ],
  committee_assistant: [
    'dashboard',
    'members',
    'applications',
    'committees:read',
    'committees:workspace'
  ],
  membership_manager: ['dashboard', 'members', 'members:create', 'members:edit', 'members:photo_review', 'members:export', 'applications', 'cards', 'committees:read', 'committees:workspace'],
  media_manager: ['dashboard', 'news', 'media', 'partners', 'logos', 'events:read'],
  training_manager: [
    'dashboard',
    'trainings',
    'certificates',
    'library',
    'lms',
    'lms:courses',
    'lms:applications',
    'lms:trainees',
    'lms:instructors',
    'lms:grading',
    'lms:attendance',
    'lms:reports'
  ],
  supervisor: [
    'dashboard',
    'trainings',
    'lms',
    'lms:applications',
    'lms:trainees',
    'lms:attendance',
    'lms:reports'
  ],
  committee_manager: ['dashboard', 'committees', 'committees:workspace', 'leadership', 'org:manage', 'events', 'members:read'],
  content_editor: ['dashboard', 'news', 'projects', 'library', 'events']
};

export interface SessionPayload {
  userId: number;
  email: string;
  name: string;
  role: string;
  adminRole?: string;
  committeeId?: number | null;
  committeeName?: string;
  scopeType?: 'global' | 'committee';
  adminTitleAr?: string;
  permissions: string[];
  exp: number;
}

export interface AuthedRequest extends Request {
  user?: SessionPayload;
}

export function signSession(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7 // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySession(token: string | undefined): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getFreshUserSession(userId: number): SessionPayload | null {
  const user = db
    .prepare('SELECT id, name, email, role, status FROM users WHERE id = ?')
    .get(userId) as { id: number; name: string; email: string; role: string; status: string } | undefined;
  if (!user || user.status !== 'active') return null;

  const admin = db
    .prepare(
      `SELECT a.role, a.permissions_json, a.committee_id, a.scope_type, a.title_ar, c.name_ar as committee_name
       FROM admins a
       LEFT JOIN committees c ON c.id = a.committee_id
       WHERE a.user_id = ?`
    )
    .get(user.id) as
    | {
        role: string;
        permissions_json: string;
        committee_id: number | null;
        scope_type: string | null;
        title_ar: string | null;
        committee_name: string | null;
      }
    | undefined;

  let perms: string[] = [];
  if (admin) {
    if (admin.role === 'super_admin' || admin.role === 'president') {
      perms = ['*'];
    } else {
      try {
        const custom = JSON.parse(admin.permissions_json || '[]');
        perms = Array.isArray(custom) ? custom : ROLE_PERMISSIONS[admin.role] || [];
      } catch {
        perms = ROLE_PERMISSIONS[admin.role] || [];
      }
    }
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    adminRole: admin?.role,
    committeeId: admin?.committee_id ?? null,
    committeeName: admin?.committee_name || undefined,
    scopeType: admin?.scope_type === 'committee' ? 'committee' : 'global',
    adminTitleAr: admin?.title_ar || undefined,
    permissions: perms,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7
  };
}

export function getAdminCommitteeScope(user?: SessionPayload): number | null {
  if (!user || !user.adminRole) return null;
  const globalRoles = new Set(['super_admin', 'president', 'vice_president', 'assistant_president', 'admin']);
  if (globalRoles.has(user.adminRole)) return null;
  if (user.scopeType === 'committee' && user.committeeId) {
    return Number(user.committeeId);
  }
  if (['committee_head', 'committee_vp', 'committee_assistant'].includes(user.adminRole) && user.committeeId) {
    return Number(user.committeeId);
  }
  return null;
}

export function isUpperInitiativeAdmin(user?: SessionPayload): boolean {
  if (!user || !user.adminRole) return false;
  return (
    ['super_admin', 'president', 'vice_president', 'admin'].includes(user.adminRole) ||
    (user.permissions || []).includes('*') ||
    (user.permissions || []).includes('org:manage')
  );
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : undefined;
  const token = bearer || req.cookies?.[SESSION_COOKIE_NAME];
  const payload = verifySession(token);
  if (!payload) {
    res.status(401).json({ error: 'يجب تسجيل الدخول للوصول إلى هذا المورد' });
    return;
  }
  const fresh = getFreshUserSession(payload.userId);
  if (!fresh) {
    res.status(401).json({ error: 'الحساب غير نشط أو غير موجود' });
    return;
  }
  req.user = fresh;
  next();
}

export function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'غير مصرح' });
    return;
  }
  if (req.user.adminRole !== 'super_admin') {
    res.status(403).json({ error: 'هذا الإجراء مقتصر على المسؤول الرئيسي (Super Admin) فقط' });
    return;
  }
  next();
}

export function requirePermission(permission: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'غير مصرح' });
      return;
    }
    if (!req.user.adminRole) {
      res.status(403).json({ error: 'هذا المسار مخصص للمشرفين فقط' });
      return;
    }
    const perms = req.user.permissions || [];
    if (
      perms.includes('*') ||
      perms.includes(permission) ||
      (permission.endsWith(':read') && perms.includes(permission.replace(':read', '')))
    ) {
      next();
      return;
    }
    res.status(403).json({ error: 'ليس لديك صلاحية تنفيذ هذا الإجراء' });
  };
}

export function requireAnyPermission(allowed: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'غير مصرح' });
      return;
    }
    if (!req.user.adminRole) {
      res.status(403).json({ error: 'هذا المسار مخصص للمشرفين فقط' });
      return;
    }
    const perms = req.user.permissions || [];
    if (perms.includes('*') || allowed.some((p) => perms.includes(p))) {
      next();
      return;
    }
    res.status(403).json({ error: 'ليس لديك صلاحية تنفيذ هذا الإجراء' });
  };
}

export function logAudit(
  req: AuthedRequest,
  action: string,
  entityType: string,
  entityId: string | number | bigint = '',
  details: Record<string, unknown> = {}
) {
  try {
    db.prepare(
      `INSERT INTO audit_logs (admin_user_id, admin_email, action, entity_type, entity_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      req.user?.userId || null,
      req.user?.email || 'system',
      action,
      entityType,
      String(entityId),
      JSON.stringify(details),
      req.ip || req.socket?.remoteAddress || ''
    );
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

export function logSystemAudit(
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string | number | bigint = '',
  details: Record<string, unknown> = {},
  ipAddress = ''
) {
  try {
    db.prepare(
      `INSERT INTO audit_logs (admin_user_id, admin_email, action, entity_type, entity_id, details_json, ip_address)
       VALUES (NULL, ?, ?, ?, ?, ?, ?)`
    ).run(
      actorEmail || 'system',
      action,
      entityType,
      String(entityId),
      JSON.stringify(details),
      ipAddress
    );
  } catch (err) {
    console.error('System audit log error:', err);
  }
}

export const BOOTSTRAPPED_FOUNDER_EMAILS = new Set([
  'generationdigitalsafe@gmail.com'
]);

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function getFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (cfg?.projectId) return String(cfg.projectId).trim();
    }
  } catch {
    // Fallback below
  }
  return 'burnished-groove-wc70r';
}

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAt > now) {
    return cachedGoogleCerts.certs;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
      { method: 'GET', signal: controller.signal }
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const certs = (await res.json()) as Record<string, string>;
    const cc = String(res.headers.get('cache-control') || '');
    const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
    const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
    cachedGoogleCerts = { certs, expiresAt: now + maxAgeMs };
    return certs;
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyFirebaseGoogleIdToken(
  idToken: string
): Promise<{ email: string; name: string; picture: string; sub: string } | null> {
  try {
    const parts = String(idToken || '').trim().split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));

    if (header?.alg !== 'RS256' || !header?.kid) return null;
    const projectId = getFirebaseProjectId();
    const expectedIss = `https://securetoken.google.com/${projectId}`;
    const nowSec = Math.floor(Date.now() / 1000);

    if (payload?.aud !== projectId) return null;
    if (payload?.iss !== expectedIss) return null;
    if (!payload?.sub || typeof payload.sub !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (payload?.email_verified !== true || !payload?.email) return null;

    let certs = await fetchGoogleSecureTokenCerts();
    let certPem = certs[header.kid];
    if (!certPem) {
      cachedGoogleCerts = null;
      certs = await fetchGoogleSecureTokenCerts();
      certPem = certs[header.kid];
    }
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(certPem, sigBuf)) return null;

    return {
      email: String(payload.email).trim().toLowerCase(),
      name: String(payload.name || '').trim(),
      picture: String(payload.picture || '').trim(),
      sub: String(payload.sub)
    };
  } catch {
    return null;
  }
}

