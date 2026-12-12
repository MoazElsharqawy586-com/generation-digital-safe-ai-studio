import path from 'path';

export interface ValidatedUploadMedia {
  ok: true;
  mimeType: string;
  ext: string;
  kind: 'image' | 'pdf' | 'video';
}

export interface RejectedUploadMedia {
  ok: false;
  error: string;
}

export type MediaValidationResult = ValidatedUploadMedia | RejectedUploadMedia;

const FORBIDDEN_TEXT_PREFIXES = [
  '<svg',
  '<?xml',
  '<html',
  '<!doctype',
  '<script',
  '<?php',
  '#!/',
  'javascript:'
];

const FORBIDDEN_EXTENSIONS = new Set([
  '.svg',
  '.html',
  '.htm',
  '.xhtml',
  '.xml',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.php',
  '.sh',
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.ps1'
]);

/**
 * Inspects file magic bytes to validate actual content regardless of mobile browser MIME quirks.
 * Explicitly blocks SVG, HTML, scripts, and executables to prevent stored XSS and binary abuse.
 */
export function inspectUploadedMediaBuffer(
  buf: Buffer,
  originalName: string,
  options: { allowPdf?: boolean; allowVideo?: boolean } = {}
): MediaValidationResult {
  if (!buf || buf.length < 4) {
    return { ok: false, error: 'الملف فارغ أو تالف ولا يمكن رفعه' };
  }

  const ext = path.extname(String(originalName || '')).toLowerCase().trim();
  if (FORBIDDEN_EXTENSIONS.has(ext)) {
    return { ok: false, error: 'صيغة الملف غير مسموح بها لأسباب أمنية' };
  }

  const headText = buf.subarray(0, Math.min(512, buf.length)).toString('utf8').trimStart().toLowerCase();
  if (FORBIDDEN_TEXT_PREFIXES.some((p) => headText.startsWith(p)) || headText.includes('<svg') || headText.includes('<script')) {
    return { ok: false, error: 'محتوى الملف غير مسموح به (صور حقيقية أو مستندات PDF فقط)' };
  }

  // Block PE (MZ) and ELF binaries
  if ((buf[0] === 0x4d && buf[1] === 0x5a) || (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46)) {
    return { ok: false, error: 'الملفات التنفيذية غير مسموح برفعها' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ok: true, mimeType: 'image/jpeg', ext: '.jpg', kind: 'image' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ok: true, mimeType: 'image/png', ext: '.png', kind: 'image' };
  }

  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ok: true, mimeType: 'image/webp', ext: '.webp', kind: 'image' };
  }

  // GIF: GIF87a or GIF89a
  const gifSig = buf.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { ok: true, mimeType: 'image/gif', ext: '.gif', kind: 'image' };
  }

  // PDF: %PDF-
  if (options.allowPdf !== false && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { ok: true, mimeType: 'application/pdf', ext: '.pdf', kind: 'pdf' };
  }

  // Video (admin only when allowVideo === true): MP4 (ftyp) or WebM (1A 45 DF A3)
  if (options.allowVideo) {
    if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      return { ok: true, mimeType: 'video/mp4', ext: '.mp4', kind: 'video' };
    }
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
      return { ok: true, mimeType: 'video/webm', ext: '.webm', kind: 'video' };
    }
  }

  return {
    ok: false,
    error: options.allowPdf === false
      ? 'يرجى رفع صورة صحيحة بصيغة JPG أو PNG أو WEBP'
      : 'نوع الملف غير مدعوم أو المحتوى لا يطابق صيغ الصور (JPG/PNG/WEBP) أو PDF'
  };
}
