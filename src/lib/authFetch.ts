let memoryAuthToken: string | null = null;
const TOKEN_KEY = 'sdg_auth_token';

export function getStoredAuthToken(): string | null {
  if (memoryAuthToken) return memoryAuthToken;
  try {
    const ls = window.localStorage.getItem(TOKEN_KEY);
    if (ls) {
      memoryAuthToken = ls;
      return ls;
    }
  } catch {
    // Ignore storage restriction inside strict iframes
  }
  try {
    const ss = window.sessionStorage.getItem(TOKEN_KEY);
    if (ss) {
      memoryAuthToken = ss;
      return ss;
    }
  } catch {
    // Ignore storage restriction
  }
  return null;
}

export function setStoredAuthToken(token: string | null): void {
  memoryAuthToken = token;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore
  }
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore
  }
}

const LIVE_CHANNEL_NAME = 'sdg_live_sync';

export function emitLiveSync(scope = 'all'): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('sdg:live-sync', { detail: { scope, ts: Date.now() } }));
  } catch {
    // Ignore CustomEvent failure
  }
  try {
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(LIVE_CHANNEL_NAME);
      bc.postMessage({ scope, ts: Date.now() });
      bc.close();
    }
  } catch {
    // Ignore BroadcastChannel restriction
  }
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const token = getStoredAuthToken();
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await window.fetch(input, {
    ...init,
    headers,
    cache: init?.cache ?? 'no-store',
    credentials: init?.credentials ?? 'include'
  });

  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (res.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/bootstrap-admin')) {
    setStoredAuthToken(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sdg:unauthorized'));
    }
  } else if (res.ok) {
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
      !url.includes('/api/auth/login') &&
      !url.includes('/api/auth/logout') &&
      !url.includes('/api/auth/bootstrap-admin') &&
      !url.includes('/upload')
    ) {
      emitLiveSync('admin');
    }
  }
  return res;
}

export async function extractApiError(res: Response, fallback = 'تعذر حفظ التعديلات'): Promise<string> {
  if (res.status === 401) {
    return 'انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مرة أخرى لحفظ التعديلات.';
  }
  if (res.status === 403) {
    return 'ليس لديك صلاحية لتنفيذ هذا التعديل.';
  }
  try {
    const data = await res.json();
    if (data && typeof data.error === 'string' && data.error.trim()) {
      return data.error;
    }
  } catch {
    // ignore non-JSON body
  }
  return fallback;
}
