import { apiFetch, setStoredAuthToken } from '../../lib/authFetch';

function notifyAuthExpiredIfUnauthorized(status: number) {
  if (status === 401 && typeof window !== 'undefined') {
    setStoredAuthToken(null);
    window.dispatchEvent(new CustomEvent('sdg:auth-expired'));
  }
}

export async function adminRequest<T = any>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  let data: any = null;
  try {
    const text = await res.text();
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    notifyAuthExpiredIfUnauthorized(res.status);
    if (res.status === 401) {
      throw new Error(data?.error || 'انتهت جلسة تسجيل الدخول — يرجى تسجيل الدخول مرة أخرى ليتم حفظ تعديلاتك.');
    }
    throw new Error(data?.error || `تعذر حفظ التعديلات على الخادم (${res.status})`);
  }
  return data as T;
}

export async function uploadAdminFile(file: File, folder: 'images' | 'logos' | 'avatars' | 'documents' | 'media' | 'certificates' = 'images'): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await apiFetch(`/api/admin/upload?folder=${folder}`, {
    method: 'POST',
    body: fd
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    notifyAuthExpiredIfUnauthorized(res.status);
    throw new Error(data.error || 'فشل رفع الملف');
  }
  return data.url as string;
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
