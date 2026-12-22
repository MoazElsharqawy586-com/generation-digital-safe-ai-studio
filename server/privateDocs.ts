import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db } from './db.ts';

export const PRIVATE_IDENTITY_DOCS_DIR = path.resolve(process.cwd(), 'data', 'private_identity_docs');
const KEY_FILE = path.resolve(process.cwd(), 'data', '.identity_key');

if (!fs.existsSync(PRIVATE_IDENTITY_DOCS_DIR)) {
  fs.mkdirSync(PRIVATE_IDENTITY_DOCS_DIR, { recursive: true, mode: 0o700 });
}

export type PrivateDocType = 'personal_photo' | 'id_front' | 'id_back';

export const ALLOWED_DOC_TYPES: ReadonlySet<string> = new Set<PrivateDocType>([
  'personal_photo',
  'id_front',
  'id_back'
]);

export const MAX_IDENTITY_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function getEncryptionKey(): Buffer {
  const envKey = String(process.env.IDENTITY_ENC_KEY || '').trim();
  if (envKey) {
    if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
      return Buffer.from(envKey, 'hex');
    }
    const b64 = Buffer.from(envKey, 'base64');
    if (b64.length === 32) {
      return b64;
    }
    return crypto.createHash('sha256').update(envKey).digest();
  }
  if (fs.existsSync(KEY_FILE)) {
    const raw = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

const ENC_KEY = getEncryptionKey();
const SIGN_KEY = crypto.createHmac('sha256', ENC_KEY).update('sdg_private_doc_url_signing_v1').digest();

function ensureInsidePrivateDir(storageName: string): string {
  const safeName = path.basename(storageName);
  const resolved = path.resolve(PRIVATE_IDENTITY_DOCS_DIR, safeName);
  if (!resolved.startsWith(PRIVATE_IDENTITY_DOCS_DIR + path.sep)) {
    throw new Error('Invalid private document storage path');
  }
  return resolved;
}

export interface MagicImageCheck {
  ok: boolean;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | '';
  ext: '.jpg' | '.png' | '.webp' | '';
  errorAr: string;
}

/**
 * Validates actual file magic bytes to allow ONLY real JPEG, PNG, or WebP images.
 * Rejects SVG, HTML, PDF, executables, scripts, and spoofed Content-Type headers.
 */
export function inspectImageMagicBytes(buf: Buffer): MagicImageCheck {
  if (!buf || buf.length < 16) {
    return { ok: false, mimeType: '', ext: '', errorAr: 'الملف غير صالح أو فارغ.' };
  }

  // Explicitly block text/HTML/SVG/XML signatures at start
  const headText = buf.subarray(0, 128).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script') ||
    headText.startsWith('<?php')
  ) {
    return {
      ok: false,
      mimeType: '',
      ext: '',
      errorAr: 'صيغة SVG أو الملفات البرمجية غير مسموحة. الصيغ المقبولة فقط: JPG، JPEG، PNG، WebP.'
    };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ok: true, mimeType: 'image/jpeg', ext: '.jpg', errorAr: '' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ok: true, mimeType: 'image/png', ext: '.png', errorAr: '' };
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ok: true, mimeType: 'image/webp', ext: '.webp', errorAr: '' };
  }

  return {
    ok: false,
    mimeType: '',
    ext: '',
    errorAr: 'نوع الملف الحقيقي غير مدعوم. يُسمح فقط بالصور بصيغ JPG أو JPEG أو PNG أو WebP.'
  };
}

export function encryptBufferAesGcm(plain: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // Format: [iv(12)] [authTag(16)] [ciphertext(...)]
  return Buffer.concat([iv, authTag, encrypted]);
}

export function decryptBufferAesGcm(payload: Buffer): Buffer {
  if (!payload || payload.length < 28) {
    throw new Error('Encrypted payload is truncated');
  }
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function savePrivateDocument(params: {
  buffer: Buffer;
  docType: PrivateDocType;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: '.jpg' | '.png' | '.webp';
  uploadSessionToken?: string;
  applicationId?: number | null;
  memberId?: number | null;
}): { docId: string; mimeType: string; sizeBytes: number; sha256: string; uploadToken: string } {
  if (!fs.existsSync(PRIVATE_IDENTITY_DOCS_DIR)) {
    fs.mkdirSync(PRIVATE_IDENTITY_DOCS_DIR, { recursive: true, mode: 0o700 });
  }
  const docId = `pd_${crypto.randomBytes(16).toString('hex')}`;
  const storageName = `${docId}.enc`;
  const targetPath = ensureInsidePrivateDir(storageName);
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const uploadToken = params.uploadSessionToken || crypto.randomBytes(24).toString('base64url');
  const uploadTokenHash = crypto.createHash('sha256').update(uploadToken).digest('hex');
  const encrypted = encryptBufferAesGcm(params.buffer);

  fs.writeFileSync(targetPath, encrypted, { mode: 0o600 });

  db.prepare(
    `INSERT INTO private_documents (
       id, doc_type, application_id, member_id, storage_name, mime_type, size_bytes, sha256, upload_session_token, uploaded_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    docId,
    params.docType,
    params.applicationId ?? null,
    params.memberId ?? null,
    storageName,
    params.mimeType,
    params.buffer.length,
    sha256,
    uploadTokenHash
  );

  return {
    docId,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
    sha256,
    uploadToken
  };
}

export function getPrivateDocumentMeta(docId: string) {
  if (!docId || !/^pd_[a-f0-9]{32}$/.test(docId)) return null;
  return db
    .prepare('SELECT * FROM private_documents WHERE id = ? AND deleted_at IS NULL')
    .get(docId) as
    | {
        id: string;
        doc_type: PrivateDocType;
        application_id: number | null;
        member_id: number | null;
        storage_name: string;
        mime_type: string;
        size_bytes: number;
        sha256: string;
        upload_session_token: string;
        uploaded_at: string;
        deleted_at: string | null;
        deleted_by: string | null;
      }
    | undefined;
}

export function verifyUploadTokenForDoc(docId: string, rawToken: string): boolean {
  if (!rawToken) return false;
  const meta = getPrivateDocumentMeta(docId);
  if (!meta || !meta.upload_session_token) return false;
  const providedHash = crypto.createHash('sha256').update(String(rawToken)).digest('hex');
  const a = Buffer.from(providedHash, 'hex');
  const b = Buffer.from(meta.upload_session_token, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function readPrivateDocumentBuffer(docId: string): { meta: NonNullable<ReturnType<typeof getPrivateDocumentMeta>>; buffer: Buffer } | null {
  const meta = getPrivateDocumentMeta(docId);
  if (!meta) return null;
  const filePath = ensureInsidePrivateDir(meta.storage_name);
  if (!fs.existsSync(filePath)) return null;
  const enc = fs.readFileSync(filePath);
  const buffer = decryptBufferAesGcm(enc);
  return { meta, buffer };
}

export function purgePrivateDocument(docId: string, actorEmail: string): boolean {
  if (!docId || !/^pd_[a-f0-9]{32}$/.test(docId)) return false;
  const meta = getPrivateDocumentMeta(docId);
  if (!meta) return false;
  const filePath = ensureInsidePrivateDir(meta.storage_name);
  try {
    if (fs.existsSync(filePath)) {
      // Overwrite with random bytes before unlinking to minimize forensic remnants
      const stat = fs.statSync(filePath);
      const zeroLen = Math.min(stat.size, MAX_IDENTITY_IMAGE_BYTES + 128);
      if (zeroLen > 0) {
        fs.writeFileSync(filePath, crypto.randomBytes(zeroLen));
      }
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.warn('Private doc purge unlink notice:', err);
  }
  db.prepare("UPDATE private_documents SET deleted_at = datetime('now'), deleted_by = ?, upload_session_token = '' WHERE id = ?").run(
    actorEmail,
    docId
  );
  return true;
}

export interface SignedPrivateDocTokenPayload {
  docId: string;
  userId: number;
  exp: number;
}

export function signPrivateDocToken(docId: string, userId: number, ttlSeconds = 300): string {
  const payload: SignedPrivateDocTokenPayload = {
    docId,
    userId,
    exp: Date.now() + ttlSeconds * 1000
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SIGN_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyPrivateDocToken(token: string): SignedPrivateDocTokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SIGN_KEY).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedPrivateDocTokenPayload;
    if (!parsed.docId || !parsed.userId || !parsed.exp || Date.now() > parsed.exp) return null;
    if (!/^pd_[a-f0-9]{32}$/.test(parsed.docId)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function mimeToExt(mimeType: string): string {
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/webp') return '.webp';
  return '.jpg';
}
