let inMemoryStaffToken: string | null = null;

export function setStaffToken(token: string | null) {
  inMemoryStaffToken = token;
}

export function getStaffToken(): string | null {
  return inMemoryStaffToken;
}

export function setQuizmasterToken(token: string | null) {
  inMemoryStaffToken = token;
}

export function getQuizmasterToken(): string | null {
  return inMemoryStaffToken;
}

export async function getActiveStaffToken(): Promise<string | null> {
  return inMemoryStaffToken;
}

export const LIVE_BACKEND_ORIGIN =
  'https://ais-pre-jwxmm3mhvyeyauhiws3tvx-1040791160658.asia-east1.run.app';

export function resolveApiUrl(url: string): string {
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const normalized = url.startsWith('/') ? url : `/${url}`;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const isDirectServer =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.aistudio.google.com');

    // On Netlify or third-party static deployments, direct API calls to the live Cloud Run backend
    if (!isDirectServer || host.includes('netlify.app')) {
      return `${LIVE_BACKEND_ORIGIN}${normalized}`;
    }
  }

  return normalized;
}

async function fetchWithTransientRetry(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const targetUrl = resolveApiUrl(url);
  const method = (init.method || 'GET').toUpperCase();
  const isRead = method === 'GET' || method === 'HEAD';
  const maxAttempts = isRead ? 3 : 2;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(targetUrl, init);

      // If a relative path failed with 404 (e.g. static host without proxy), fallback to live backend
      if (
        res.status === 404 &&
        !targetUrl.startsWith('http://') &&
        !targetUrl.startsWith('https://') &&
        targetUrl.startsWith('/api/')
      ) {
        const fallbackUrl = `${LIVE_BACKEND_ORIGIN}${targetUrl}`;
        const fallbackRes = await fetch(fallbackUrl, init);
        if (fallbackRes.ok || fallbackRes.status !== 404) {
          return fallbackRes;
        }
      }

      if (isRead && (res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt === 1 ? 400 : 900));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      const isNetworkErr = err instanceof TypeError;
      if (!isNetworkErr || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt === 1 ? 400 : 900));
    }
  }
  throw lastErr;
}

export async function staffFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const token = await getActiveStaffToken();
  if (!token) {
    throw new Error('Authentication required. Please sign in again.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetchWithTransientRetry(url, { ...init, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function downloadStaffFile(url: string, fallbackFilename: string): Promise<void> {
  const token = await getActiveStaffToken();
  if (!token) throw new Error('Authentication required.');
  const res = await fetchWithTransientRetry(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Unable to download file.');
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}

export async function publicFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetchWithTransientRetry(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function buildWsUrl(params: {
  role: 'staff' | 'candidate' | 'tv';
  competitionId: number;
  token: string;
}): string {
  let wsHost = typeof window !== 'undefined' ? window.location.host : 'localhost:3000';
  let wsProto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';

  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const isDirectServer =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.aistudio.google.com');

    if (!isDirectServer || host.includes('netlify.app')) {
      wsHost = 'ais-pre-jwxmm3mhvyeyauhiws3tvx-1040791160658.asia-east1.run.app';
      wsProto = 'wss:';
    }
  }

  const qs = new URLSearchParams({
    role: params.role,
    competitionId: String(params.competitionId),
    token: params.token,
  });
  return `${wsProto}//${wsHost}/ws?${qs.toString()}`;
}
