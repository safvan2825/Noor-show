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

async function fetchWithTransientRetry(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const isRead = method === 'GET' || method === 'HEAD';
  const maxAttempts = isRead ? 3 : 2;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, init);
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
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const qs = new URLSearchParams({
    role: params.role,
    competitionId: String(params.competitionId),
    token: params.token,
  });
  return `${proto}//${window.location.host}/ws?${qs.toString()}`;
}
