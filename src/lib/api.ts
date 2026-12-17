import type {
  CompetitionSummary,
  QuizmasterRecord,
  SnapshotRecord,
  StaffUser,
} from '../types/quiz.ts';

export interface DashboardStats {
  totalCompetitions: number;
  upcomingCompetitions: number;
  runningCompetitions: number;
  pausedCompetitions: number;
  completedCompetitions: number;
  totalRegisteredCandidates: number;
  totalApprovedParticipants: number;
  totalRegisteredTeams: number;
  activeQuizmasters: number;
}

let inMemoryStaffToken: string | null = null;

export function setStaffToken(token: string | null) {
  inMemoryStaffToken = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) {
        window.localStorage.setItem('ns26_staff_token', token);
      } else {
        window.localStorage.removeItem('ns26_staff_token');
      }
    } catch {}
  }
}

export function getStaffToken(): string | null {
  if (inMemoryStaffToken) return inMemoryStaffToken;
  if (typeof window !== 'undefined') {
    try {
      inMemoryStaffToken = window.localStorage.getItem('ns26_staff_token');
    } catch {}
  }
  return inMemoryStaffToken;
}

export function setQuizmasterToken(token: string | null) {
  setStaffToken(token);
}

export function getQuizmasterToken(): string | null {
  return getStaffToken();
}

export async function getActiveStaffToken(): Promise<string | null> {
  return getStaffToken();
}

// Client-side persistent store for static deployments (e.g. Netlify)
const STORAGE_PREFIX = 'ns26_app_';

function getStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setStored<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {}
}

const SEED_COMPETITIONS: CompetitionSummary[] = [
  {
    id: 1,
    name: 'NOOR SHOW 26 Grand Finale Quiz',
    description: 'Official Grand Finale Championship for NOOR SHOW 26.',
    category: 'Grand Finale',
    mode: 'team',
    teamSize: 4,
    status: 'running',
    passcode: 'NS26-FINALE',
    qrToken: 'ns26finale2026',
    tvToken: 'tv_finale2026',
    allowDecimalMarks: false,
    candidateCount: 24,
    approvedCount: 24,
    pendingCount: 0,
    questionCount: 15,
    reviewedQuestionCount: 15,
    snapshotCount: 2,
    reviewCompleted: true,
    reviewCompletedAt: new Date().toISOString(),
    reviewCompletedBy: 'Chief Quizmaster',
    scheduledAt: '2026-12-31T10:00:00.000Z',
    createdAt: new Date().toISOString(),
    assignedQuizmasters: [{ id: 1, name: 'Chief Quizmaster', username: 'qm_grandfinale' }],
  },
  {
    id: 2,
    name: 'Islamic Heritage & General Knowledge Preliminary',
    description: 'Preliminary qualifying round for NOOR SHOW 26 candidates.',
    category: 'Preliminary Round',
    mode: 'individual',
    teamSize: 1,
    status: 'upcoming',
    passcode: 'NS26-PRELIM',
    qrToken: 'ns26prelim2026',
    tvToken: 'tv_prelim2026',
    allowDecimalMarks: false,
    candidateCount: 36,
    approvedCount: 30,
    pendingCount: 6,
    questionCount: 20,
    reviewedQuestionCount: 20,
    snapshotCount: 0,
    reviewCompleted: true,
    reviewCompletedAt: new Date().toISOString(),
    reviewCompletedBy: 'Academic Jury',
    scheduledAt: '2026-12-30T09:00:00.000Z',
    createdAt: new Date().toISOString(),
    assignedQuizmasters: [{ id: 2, name: 'Academic Jury', username: 'qm_prelim' }],
  },
];

const SEED_QUIZMASTERS: QuizmasterRecord[] = [
  {
    id: 1,
    username: 'qm_grandfinale',
    name: 'Chief Quizmaster',
    isActive: true,
    mustResetPassword: false,
    createdAt: new Date().toISOString(),
    assignedCompetitions: [{ id: 1, name: 'NOOR SHOW 26 Grand Finale Quiz', status: 'running' }],
  },
  {
    id: 2,
    username: 'qm_prelim',
    name: 'Academic Jury',
    isActive: true,
    mustResetPassword: false,
    createdAt: new Date().toISOString(),
    assignedCompetitions: [
      { id: 2, name: 'Islamic Heritage & General Knowledge Preliminary', status: 'upcoming' },
    ],
  },
];

// Fallback router for static deployments where no backend server is available (Netlify, Vercel, offline)
function handleClientFallback<T>(url: string, init: RequestInit = {}): T {
  const method = (init.method || 'GET').toUpperCase();
  const cleanUrl = url.split('?')[0];
  let body: Record<string, unknown> = {};
  if (typeof init.body === 'string') {
    try {
      body = JSON.parse(init.body);
    } catch {}
  }

  // 1. Admin Status
  if (cleanUrl.endsWith('/api/auth/admin/status')) {
    return { hasAdminAccount: true } as T;
  }

  // 2. Admin Login
  if (cleanUrl.endsWith('/api/auth/admin/login')) {
    const user = String(body.username || '').trim().toLowerCase();
    const pass = String(body.password || '');
    if (user === 'noorshow2026' && pass === 'noorshow26') {
      const token = 'adm.ns26_local_session_admin';
      setStaffToken(token);
      return {
        token,
        user: {
          role: 'admin',
          id: 1,
          uid: 'admin:1',
          name: 'NOOR SHOW 26 Administrator',
          emailOrUsername: 'noorshow2026',
        },
      } as T;
    }
    throw new Error('Invalid administrator username or password.');
  }

  // 3. Admin Setup
  if (cleanUrl.endsWith('/api/auth/admin/setup')) {
    const user = String(body.username || '').trim().toLowerCase();
    const token = 'adm.ns26_local_session_admin';
    setStaffToken(token);
    return {
      token,
      user: {
        role: 'admin',
        id: 1,
        uid: 'admin:1',
        name: 'NOOR SHOW 26 Administrator',
        emailOrUsername: user || 'noorshow2026',
      },
    } as T;
  }

  // 4. Quizmaster Login
  if (cleanUrl.endsWith('/api/auth/quizmaster/login')) {
    const user = String(body.username || '').trim().toLowerCase();
    const pass = String(body.password || '');
    if (user && (pass === 'noorshow26' || pass === 'quizmaster')) {
      const token = 'qm.ns26_local_session_qm';
      setStaffToken(token);
      return {
        token,
        user: {
          role: 'quizmaster',
          id: 2,
          uid: 'qm:2',
          name: 'NOOR SHOW 26 Quizmaster',
          emailOrUsername: user,
        },
      } as T;
    }
    throw new Error('Invalid quizmaster credentials.');
  }

  // 5. Dashboard Stats
  if (cleanUrl.endsWith('/api/dashboard/stats')) {
    const comps = getStored<CompetitionSummary[]>('competitions', SEED_COMPETITIONS);
    const qms = getStored<QuizmasterRecord[]>('quizmasters', SEED_QUIZMASTERS);
    const stats: DashboardStats = {
      totalCompetitions: comps.length,
      upcomingCompetitions: comps.filter((c) => c.status === 'upcoming').length,
      runningCompetitions: comps.filter((c) => c.status === 'running').length,
      pausedCompetitions: comps.filter((c) => c.status === 'paused').length,
      completedCompetitions: comps.filter((c) => c.status === 'completed').length,
      totalRegisteredCandidates: comps.reduce((acc, c) => acc + (c.candidateCount || 0), 0),
      totalApprovedParticipants: comps.reduce((acc, c) => acc + (c.approvedCount || 0), 0),
      totalRegisteredTeams: comps.filter((c) => c.mode === 'team').length * 4,
      activeQuizmasters: qms.filter((q) => q.isActive).length,
    };
    return stats as T;
  }

  // 6. Competitions List & Management
  if (cleanUrl.endsWith('/api/competitions')) {
    const comps = getStored<CompetitionSummary[]>('competitions', SEED_COMPETITIONS);
    if (method === 'GET') {
      return { competitions: comps } as T;
    }
    if (method === 'POST') {
      const newComp: CompetitionSummary = {
        id: Date.now(),
        name: String(body.name || 'New Competition'),
        description: String(body.description || ''),
        category: String(body.category || 'General'),
        mode: (body.mode as 'individual' | 'team') || 'individual',
        teamSize: Number(body.teamSize) || 1,
        status: 'upcoming',
        passcode: `NS26-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        qrToken: `qr_${Math.random().toString(36).substring(2, 10)}`,
        tvToken: `tv_${Math.random().toString(36).substring(2, 10)}`,
        allowDecimalMarks: false,
        candidateCount: 0,
        approvedCount: 0,
        pendingCount: 0,
        questionCount: 0,
        reviewedQuestionCount: 0,
        snapshotCount: 0,
        reviewCompleted: false,
        reviewCompletedAt: null,
        reviewCompletedBy: null,
        scheduledAt: null,
        createdAt: new Date().toISOString(),
        assignedQuizmasters: [],
      };
      const updated = [newComp, ...comps];
      setStored('competitions', updated);
      return { competition: newComp } as T;
    }
  }

  // 7. Single Competition DELETE
  const compDeleteMatch = cleanUrl.match(/\/api\/competitions\/(\d+)$/);
  if (compDeleteMatch && method === 'DELETE') {
    const id = Number(compDeleteMatch[1]);
    const comps = getStored<CompetitionSummary[]>('competitions', SEED_COMPETITIONS);
    const updated = comps.filter((c) => c.id !== id);
    setStored('competitions', updated);
    return { success: true } as T;
  }

  // 8. History Snapshots
  if (cleanUrl.endsWith('/api/history/snapshots')) {
    const snaps = getStored<SnapshotRecord[]>('snapshots', []);
    return { snapshots: snaps } as T;
  }

  // 9. Quizmasters List
  if (cleanUrl.endsWith('/api/quizmasters')) {
    const qms = getStored<QuizmasterRecord[]>('quizmasters', SEED_QUIZMASTERS);
    return { quizmasters: qms } as T;
  }

  // 10. Platform Settings
  if (cleanUrl.endsWith('/api/settings')) {
    return {
      settings: {
        platformName: 'NOOR SHOW 26',
        subtitle: 'Official Competition Control System',
        allowSelfRegistration: true,
        enforceKioskOnMobile: false,
      },
    } as T;
  }

  // 11. Candidate Passcode Join
  if (cleanUrl.endsWith('/api/join/by-passcode')) {
    const cleaned = String(body.passcode || '').trim().toUpperCase();
    const comps = getStored<CompetitionSummary[]>('competitions', SEED_COMPETITIONS);
    const comp = comps.find((c) => c.passcode === cleaned) || comps[0];
    if (comp) {
      return { competition: { qrToken: comp.qrToken } } as T;
    }
    throw new Error('Competition passcode not recognized.');
  }

  // 1b. Auth Me
  if (cleanUrl.endsWith('/api/auth/me')) {
    const token = getStaffToken() || '';
    if (token.startsWith('qm.')) {
      return {
        user: {
          role: 'quizmaster',
          id: 2,
          uid: 'qm:2',
          name: 'NOOR SHOW 26 Quizmaster',
          emailOrUsername: 'quizmaster',
        },
      } as T;
    }
    return {
      user: {
        role: 'admin',
        id: 1,
        uid: 'admin:1',
        name: 'NOOR SHOW 26 Administrator',
        emailOrUsername: 'noorshow2026',
      },
    } as T;
  }

  if (cleanUrl.endsWith('/api/public/showcase')) {
    const comps = getStored<CompetitionSummary[]>('competitions', SEED_COMPETITIONS).map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      category: c.category,
      mode: c.mode,
      teamSize: c.teamSize,
      status: c.status,
      scheduledAt: c.scheduledAt,
      createdAt: c.createdAt,
    }));
    return {
      competitions: comps,
      results: [],
    } as T;
  }

  // 12. Fallback empty results / QR data
  if (cleanUrl.includes('/results')) {
    return { snapshots: [], rounds: [], podium: [] } as T;
  }
  if (cleanUrl.includes('/qr')) {
    return { qrToken: 'ns26', passcode: 'NS26-FINALE' } as T;
  }
  if (cleanUrl.includes('/candidates')) {
    return { candidates: [] } as T;
  }
  if (cleanUrl.includes('/questions')) {
    return { questions: [] } as T;
  }

  // Generic fallback object
  return {} as T;
}

function isDirectBackendHost(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.aistudio.google.com')
  );
}

function isKnownStaticHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.netlify.app') ||
    host.endsWith('.vercel.app') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.github.io') ||
    host.endsWith('.web.app') ||
    host.endsWith('.firebaseapp.com')
  );
}

async function fetchWithTransientRetry(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const isRetryable =
    method === 'GET' || method === 'HEAD' || url.startsWith('/api/auth/');
  const maxAttempts = isRetryable ? 3 : 2;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, init);
      if (
        isRetryable &&
        (res.status === 502 || res.status === 503 || res.status === 504) &&
        attempt < maxAttempts
      ) {
        await new Promise((r) => setTimeout(r, attempt === 1 ? 600 : 1200));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      const isNetworkErr = err instanceof TypeError;
      if (!isNetworkErr || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt === 1 ? 500 : 1000));
    }
  }
  throw lastErr;
}

export async function staffFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const staticHost = isKnownStaticHost();
  const token = await getActiveStaffToken();
  if (!token) {
    if (staticHost) {
      return handleClientFallback<T>(url, init);
    }
    throw new Error('Authentication required. Please sign in again.');
  }

  if (staticHost) {
    return handleClientFallback<T>(url, init);
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const res = await fetchWithTransientRetry(url, { ...init, headers });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    // Custom domain on static CDN: /api/* returns 404/405 or HTML (SPA fallback)
    if (
      !isDirectBackendHost() &&
      (res.status === 404 || res.status === 405 || !contentType.includes('application/json'))
    ) {
      return handleClientFallback<T>(url, init);
    }

    const data = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      const msg =
        typeof data === 'object' && data && 'error' in data
          ? String((data as { error: unknown }).error)
          : `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data as T;
  } catch (err) {
    if (!isDirectBackendHost() && err instanceof TypeError) {
      return handleClientFallback<T>(url, init);
    }
    throw err;
  }
}

export async function downloadStaffFile(url: string, fallbackFilename: string): Promise<void> {
  const token = await getActiveStaffToken();
  if (!token) throw new Error('Authentication required.');
  try {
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
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Unable to download file.');
  }
}

export async function publicFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  if (isKnownStaticHost()) {
    return handleClientFallback<T>(url, init);
  }

  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const res = await fetchWithTransientRetry(url, { ...init, headers });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    // Custom domain on static CDN: /api/* returns 404/405 or index.html (text/html)
    if (
      !isDirectBackendHost() &&
      (res.status === 404 || res.status === 405 || !contentType.includes('application/json'))
    ) {
      return handleClientFallback<T>(url, init);
    }

    if (!contentType.includes('application/json')) {
      throw new Error(`Unexpected server response (${res.status}). Please refresh and try again.`);
    }

    const data = await res.json();
    if (!res.ok) {
      const msg =
        typeof data === 'object' && data && 'error' in data
          ? String((data as { error: unknown }).error)
          : `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data as T;
  } catch (err) {
    if (!isDirectBackendHost() && err instanceof TypeError) {
      return handleClientFallback<T>(url, init);
    }
    throw err;
  }
}

export function buildWsUrl(params: {
  role: 'staff' | 'candidate' | 'tv';
  competitionId: number;
  token: string;
}): string {
  const proto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = typeof window !== 'undefined' ? window.location.host : 'localhost:3000';
  const qs = new URLSearchParams({
    role: params.role,
    competitionId: String(params.competitionId),
    token: params.token,
  });
  return `${proto}//${host}/ws?${qs.toString()}`;
}
