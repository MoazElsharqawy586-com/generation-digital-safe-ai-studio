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

export async function extractApiError(res: Response, fallback: string): Promise<string> {
  try {
    const clone = res.clone();
    const contentType = clone.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await clone.json();
      if (data && typeof data === 'object') {
        const msg = (data as Record<string, unknown>).error || (data as Record<string, unknown>).message;
        if (typeof msg === 'string' && msg.trim()) return msg.trim();
      }
    }
    const text = (await clone.text()).trim();
    if (text && !text.startsWith('<')) return text.slice(0, 200);
  } catch {
    // Fallback below
  }
  return fallback;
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
    credentials: init?.credentials ?? 'include'
  });
  if (res.status === 401 && typeof window !== 'undefined') {
    const reqUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!reqUrl.includes('/api/auth/login') && !reqUrl.includes('/api/auth/logout')) {
      window.dispatchEvent(new Event('sdg:unauthorized'));
    }
  }
  return res;
}

