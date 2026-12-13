import { apiFetch } from '../../lib/authFetch';

export type AdminUploadFolder = 'images' | 'logos' | 'avatars' | 'documents' | 'media' | 'certificates';

export interface UploadedAdminFileMeta {
  url: string;
  mimetype: string;
  filename: string;
  originalName?: string;
  size: number;
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export function validateAdminUploadFile(file: File, options?: { allowVideo?: boolean }): void {
  if (!file) throw new Error('لم يتم اختيار أي ملف');
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('حجم الملف يتجاوز الحد الأقصى المسموح به (15 ميجابايت)');
  }
  const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.pdf'];
  if (options?.allowVideo) {
    allowedExts.push('.mp4', '.webm');
  }
  const lowerName = (file.name || '').toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';
  const allowedMimes = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'application/pdf'
  ];
  if (options?.allowVideo) {
    allowedMimes.push('video/mp4', 'video/webm');
  }

  if (file.type && !allowedMimes.includes(file.type)) {
    throw new Error('نوع الملف غير مدعوم. الصيغ المسموحة: JPG، JPEG، PNG، PDF');
  }
  if (ext && !allowedExts.includes(ext)) {
    throw new Error('امتداد الملف غير مدعوم. الصيغ المسموحة: JPG، JPEG، PNG، PDF');
  }
}

export async function uploadAdminFileWithMeta(
  file: File,
  folder: AdminUploadFolder = 'images',
  options?: { allowVideo?: boolean }
): Promise<UploadedAdminFileMeta> {
  validateAdminUploadFile(file, options);
  const fd = new FormData();
  fd.append('file', file);
  const res = await apiFetch(`/api/admin/upload?folder=${folder}`, {
    method: 'POST',
    body: fd
  });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok || !data?.url) {
    throw new Error(data.error || 'فشل رفع الملف، يرجى المحاولة مرة أخرى');
  }
  return {
    url: String(data.url),
    mimetype: String(data.mimetype || file.type || 'application/octet-stream'),
    filename: String(data.filename || file.name || 'file'),
    originalName: String(data.originalName || file.name || ''),
    size: Number(data.size || file.size || 0)
  };
}

export async function uploadAdminFile(
  file: File,
  folder: AdminUploadFolder = 'images',
  options?: { allowVideo?: boolean }
): Promise<string> {
  const meta = await uploadAdminFileWithMeta(file, folder, options);
  return meta.url;
}

export function exportCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const csv = [
    headers.join(','),
    ...rows.map((r) =>
      headers
        .map((h) => {
          const val = String(r[h] ?? '').replace(/"/g, '""');
          return `"${val}"`;
        })
        .join(',')
    )
  ].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
}
