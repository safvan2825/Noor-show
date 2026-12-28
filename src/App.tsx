import {VenueSettings} from "./stage/VenueSettings";
import {Stage} from './stage/Stage';
import {request} from './stage/client';
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  QrCode,
  Radio,
  Search,
  Settings,
  Trash2,
  Trophy,
  UserCog,
  X,
} from 'lucide-react';
import { setStaffToken, staffFetch } from './lib/api.ts';
import { NoorIcon, NoorLogoLockup } from './components/NoorBrand.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { useDeviceLayout } from './hooks/useDeviceLayout.ts';
import type { WorkspaceTab } from './components/CompetitionWorkspace.tsx';
import type {
  CompetitionSummary,
  QuizmasterRecord,
  SnapshotRecord,
  StaffUser,
} from './types/quiz.ts';

const QrPasscodeModal = lazy(() =>
  import('./components/QrPasscodeModal.tsx').then((m) => ({ default: m.QrPasscodeModal })),
);
const QuizmastersManager = lazy(() =>
  import('./components/QuizmastersManager.tsx').then((m) => ({ default: m.QuizmastersManager })),
);
const CandidateDatabasePanel = lazy(() =>
  import('./components/CandidateDatabasePanel.tsx').then((m) => ({
    default: m.CandidateDatabasePanel,
  })),
);
const CompetitionFormModal = lazy(() =>
  import('./components/CompetitionFormModal.tsx').then((m) => ({
    default: m.CompetitionFormModal,
  })),
);
const CompetitionWorkspace = lazy(() =>
  import('./components/CompetitionWorkspace.tsx').then((m) => ({
    default: m.CompetitionWorkspace,
  })),
);
const ReportsAndResultsPanel = lazy(() =>
  import('./components/ReportsAndResultsPanel.tsx').then((m) => ({
    default: m.ReportsAndResultsPanel,
  })),
);
import {AdminLoginSettings} from "./components/AdminLoginSettings";
const PlatformSettingsPanel = lazy(() =>
  import('./components/PlatformSettingsPanel.tsx').then((m) => ({
    default: m.PlatformSettingsPanel,
  })),
);
const CandidateQuizApp = lazy(() =>
  import('./components/CandidateQuizApp.tsx').then((m) => ({ default: m.CandidateQuizApp })),
);
const TvDisplayPage = lazy(() =>
  import('./components/TvDisplayPage.tsx').then((m) => ({ default: m.TvDisplayPage })),
);

const LazyFallback: React.FC = () => (
  <div className="min-h-[240px] flex items-center justify-center p-6">
    <div className="text-center space-y-2">
      <NoorLogoLockup compact />
      <p className="text-xs text-[#5A6165]">Loading workspace…</p>
    </div>
  </div>
);

type AdminNav =
  | 'stage'
  | 'dashboard'
  | 'competitions'
  | 'quizmasters'
  | 'candidates'
  | 'live_monitoring'
  | 'reports'
  | 'history'
  | 'settings';

interface DashboardStats {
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

function getJoinTokenFromPath(): string | null {
  const match = window.location.pathname.match(/^\/join\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

function getTvTokenFromPath(): string | null {
  const match = window.location.pathname.match(/^\/tv\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

export default function App() {
  useDeviceLayout();
  const [tvRouteToken, setTvRouteToken] = useState<string | null>(() => getTvTokenFromPath());
  const [candidateRoute, setCandidateRoute] = useState<{
    qrToken: string;
    initialPasscode?: string;
  } | null>(() => {
    const tok = getJoinTokenFromPath();
    return tok ? { qrToken: tok } : null;
  });

  const [staffUser, setStaffUser] = useState<StaffUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Staff workspace state
  const [activeNav, setActiveNav] = useState<AdminNav>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ns26_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ns26_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [competitions, setCompetitions] = useState<CompetitionSummary[]>([]);
  const [quizmasters, setQuizmasters] = useState<QuizmasterRecord[]>([]);
  const [historySnapshots, setHistorySnapshots] = useState<SnapshotRecord[]>([]);

  // Active opened competition workspace
  const [openWorkspace, setOpenWorkspace] = useState<{
    competitionId: number;
    tab: WorkspaceTab;
  } | null>(null);

  // Selector for top-level Candidate Management / Reports tabs
  const [selectedCompId, setSelectedCompId] = useState<number | ''>('');

  // Filters & sorting for Competitions table
  const [compSearch, setCompSearch] = useState('');
  const [compStatusFilter, setCompStatusFilter] = useState<string>('all');
  const [compModeFilter, setCompModeFilter] = useState<string>('all');
  const [compSort, setCompSort] = useState<'newest' | 'name' | 'status'>('newest');

  // Modals
  const [qrModalCompId, setQrModalCompId] = useState<number | null>(null);
  const [compFormModal, setCompFormModal] = useState<{
    open: boolean;
    editing: CompetitionSummary | null;
  }>({ open: false, editing: null });

  // Sync browser back/forward for /tv/:tvToken and /join/:qrToken
  useEffect(() => {
    const onPop = () => {
      setTvRouteToken(getTvTokenFromPath());
      const tok = getJoinTokenFromPath();
      setCandidateRoute(tok ? { qrToken: tok } : null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Clear any legacy Firebase Google session so only the designated single Admin token is used
  useEffect(() => {
    setAuthReady(true);
    import('./lib/firebase.ts')
      .then((m) => m.logOutFirebase())
      .catch(() => {});
  }, []);

  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const loadPlatformData = async (user: StaffUser) => {
    try {
      setDashboardError(null);
      const [statsRes, compsRes, histRes] = await Promise.all([
        staffFetch<DashboardStats>('/api/dashboard/stats'),
        staffFetch<{ competitions: CompetitionSummary[] }>('/api/competitions'),
        staffFetch<{ snapshots: SnapshotRecord[] }>('/api/history/snapshots'),
      ]);
      setStats(statsRes);
      setCompetitions(compsRes.competitions);
      setHistorySnapshots(histRes.snapshots);

      if (compsRes.competitions.length > 0 && !selectedCompId) {
        setSelectedCompId(compsRes.competitions[0].id);
      }

      if (user.role === 'admin') {
        const qmRes = await staffFetch<{ quizmasters: QuizmasterRecord[] }>('/api/quizmasters');
        setQuizmasters(qmRes.quizmasters);
      }
    } catch (err) {
      setDashboardError(
        err instanceof Error ? err.message : 'Connection interrupted while loading dashboard.',
      );
    }
  };

  useEffect(() => {
    if (staffUser) {
      loadPlatformData(staffUser);
    }
  }, [staffUser?.role, staffUser?.id]);

  const handleLogout = async () => {
    const stageToken=sessionStorage.getItem('stageAdmin');
    if(stageToken) void request({op:'logout'},stageToken).catch(()=>{});
    sessionStorage.removeItem('stageAdmin');
    setStaffToken(null);
    await import('./lib/firebase.ts')
      .then((m) => m.logOutFirebase())
      .catch(() => {});
    setStaffUser(null);
    setOpenWorkspace(null);
    setActiveNav('dashboard');
  };

  const navigateToCandidateJoin = (qrToken: string, initialPasscode?: string) => {
    window.history.pushState({}, '', `/join/${qrToken}`);
    setCandidateRoute({ qrToken, initialPasscode });
  };

  const exitCandidateJoin = () => {
    window.history.pushState({}, '', '/');
    setCandidateRoute(null);
  };

  const handleDeleteCompetition = async (comp: CompetitionSummary) => {
    try {
      await staffFetch(`/api/competitions/${comp.id}`, { method: 'DELETE' });
      if (openWorkspace?.competitionId === comp.id) setOpenWorkspace(null);
      if (staffUser) await loadPlatformData(staffUser);
    } catch (err) {
      console.error(err);
    }
  };

  const filteredCompetitions = useMemo(() => {
    const q = compSearch.toLowerCase();
    const list = competitions.filter((c) => {
      const matchSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.passcode.toLowerCase().includes(q);
      const matchStatus = compStatusFilter === 'all' || c.status === compStatusFilter;
      const matchMode = compModeFilter === 'all' || c.mode === compModeFilter;
      return matchSearch && matchStatus && matchMode;
    });

    return list.sort((a, b) => {
      if (compSort === 'name') return a.name.localeCompare(b.name);
      if (compSort === 'status') return a.status.localeCompare(b.status);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [competitions, compSearch, compStatusFilter, compModeFilter, compSort]);

  // 0. Public Read-Only TV / Projector Route (/tv/:tvToken) - Never requires Quizmaster login
  if (tvRouteToken) {
    return (
      <Suspense fallback={<LazyFallback />}>
        <TvDisplayPage tvToken={tvRouteToken} />
      </Suspense>
    );
  }

  // 1. Candidate Route (/join/:qrToken)
  if (candidateRoute) {
    return (
      <Suspense fallback={<LazyFallback />}>
        <CandidateQuizApp
          qrToken={candidateRoute.qrToken}
          initialPasscode={candidateRoute.initialPasscode}
          onExitToPortal={exitCandidateJoin}
        />
      </Suspense>
    );
  }

  // 2. Loading Auth
  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#F8FAF9] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <NoorLogoLockup compact />
          <p className="text-xs text-[#5A6165]">Initializing NOOR SHOW 26 platform…</p>
        </div>
      </div>
    );
  }

  // 3. Unauthenticated Role Portal
  if (!staffUser) {
    return (
      <AuthGate
        onStaffAuthenticated={(user) => setStaffUser(user)}
        onCandidateNavigate={navigateToCandidateJoin}
      />
    );
  }

  const isAdmin = staffUser.role === 'admin';
  const activeComp = openWorkspace
    ? competitions.find((c) => c.id === openWorkspace.competitionId) || null
    : null;

  // Navigation items strictly scoped by role
  const navItems: { id: AdminNav; label: string; icon: React.ReactNode }[] = isAdmin
    ? [
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'stage', label:'Stage Control', icon:<Radio className="w-4 h-4"/> },
        { id: 'competitions', label: 'Competitions', icon: <Trophy className="w-4 h-4" /> },
        { id: 'quizmasters', label: 'Quizmasters', icon: <UserCog className="w-4 h-4" /> },
        { id: 'candidates', label: 'Candidate Management', icon: <Database className="w-4 h-4" /> },
        { id: 'live_monitoring', label: 'Live Monitoring', icon: <Radio className="w-4 h-4" /> },
        { id: 'reports', label: 'Reports & Results', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'history', label: 'Competition History', icon: <History className="w-4 h-4" /> },
        { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
      ]
    : [
        {
          id: 'dashboard',
          label: 'Assigned Competitions',
          icon: <LayoutDashboard className="w-4 h-4" />,
        },
        { id: 'live_monitoring', label: 'Live Quiz Control', icon: <Radio className="w-4 h-4" /> },
        { id: 'reports', label: 'Results & Exports', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'history', label: 'Competition History', icon: <History className="w-4 h-4" /> },
      ];

  const openCompWorkspace = (competitionId: number, tab: WorkspaceTab = 'live') => {
    setOpenWorkspace({ competitionId, tab });
    setMobileMenuOpen(false);
  };

  const renderCompetitionTable = () => (
    <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
      <div className="p-3.5 sm:p-4 border-b border-[#E2E8E4] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#5A6165] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={compSearch}
            onChange={(e) => setCompSearch(e.target.value)}
            placeholder="Search competition name, category, passcode…"
            className="w-full min-h-[42px] md:min-h-[36px] pl-9 pr-3 py-2 text-base md:text-xs border border-[#E2E8E4] rounded-lg focus:outline-none focus:border-[#1F9D42]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 md:flex md:flex-wrap items-center gap-2 text-xs">
          <select
            value={compStatusFilter}
            onChange={(e) => setCompStatusFilter(e.target.value)}
            className="min-h-[42px] md:min-h-[36px] px-3 py-2 border border-[#E2E8E4] rounded-lg bg-white text-[#231F20] text-base md:text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="upcoming">Upcoming</option>
            <option value="running">Running</option>
            <option value="paused">Paused</option>
            <option value="completed">Completed</option>
          </select>

          <select
            value={compModeFilter}
            onChange={(e) => setCompModeFilter(e.target.value)}
            className="min-h-[42px] md:min-h-[36px] px-3 py-2 border border-[#E2E8E4] rounded-lg bg-white text-[#231F20] text-base md:text-xs"
          >
            <option value="all">All Modes</option>
            <option value="individual">Individual</option>
            <option value="team">Team</option>
          </select>

          <select
            value={compSort}
            onChange={(e) => setCompSort(e.target.value as 'newest' | 'name' | 'status')}
            className="min-h-[42px] md:min-h-[36px] px-3 py-2 border border-[#E2E8E4] rounded-lg bg-white text-[#231F20] text-base md:text-xs"
          >
            <option value="newest">Sort: Newest</option>
            <option value="name">Sort: Name</option>
            <option value="status">Sort: Status</option>
          </select>
        </div>
      </div>

      {/* Mobile Card List (< 768px) */}
      <div className="md:hidden divide-y divide-[#E2E8E4]">
        {filteredCompetitions.length === 0 && (
          <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
            {isAdmin
              ? 'No competitions found. Tap "New" to set up your first NOOR SHOW 26 quiz.'
              : 'No competitions have been assigned to your Quizmaster account yet.'}
          </div>
        )}
        {filteredCompetitions.map((c) => (
          <div key={c.id} className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => openCompWorkspace(c.id, 'live')}
                className="text-left min-w-0 flex-1"
              >
                <p className="text-sm font-bold text-[#231F20] break-words">{c.name}</p>
                <p className="text-xs text-[#5A6165] mt-0.5 tabular-nums">
                  {c.category} · {c.passcode}
                </p>
              </button>
              <span
                className={`text-xs font-bold capitalize shrink-0 ${
                  c.status === 'running'
                    ? 'text-[#1F9D42]'
                    : c.status === 'paused'
                      ? 'text-[#F58220]'
                      : c.status === 'completed'
                        ? 'text-[#662D91]'
                        : 'text-[#5A6165]'
                }`}
              >
                {c.status}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E4] text-xs">
              <div>
                <p className="text-[11px] text-[#5A6165]">Mode</p>
                <p className="font-semibold text-[#231F20]">
                  {c.mode === 'team' ? `Team (${c.teamSize})` : 'Individual'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#5A6165]">Entries</p>
                <p className="font-semibold text-[#231F20] tabular-nums">
                  {c.approvedCount}/{c.candidateCount}
                  {c.pendingCount > 0 && (
                    <span className="text-[#F04E23]"> (+{c.pendingCount})</span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#5A6165]">Questions</p>
                <p className="font-semibold text-[#231F20] tabular-nums">
                  {c.questionCount}{' '}
                  <span className={c.reviewCompleted ? 'text-[#1F9D42]' : 'text-amber-600'}>
                    {c.reviewCompleted ? '· OK' : '· Review'}
                  </span>
                </p>
              </div>
            </div>

            {c.assignedQuizmasters.length > 0 && (
              <p className="text-[11px] text-[#5A6165]">
                Quizmaster:{' '}
                <span className="text-[#231F20] font-medium">
                  {c.assignedQuizmasters.map((q) => q.name).join(', ')}
                </span>
              </p>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => openCompWorkspace(c.id, 'live')}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 whitespace-nowrap"
              >
                Open Deck
              </button>
              <button
                type="button"
                onClick={() => openCompWorkspace(c.id, 'candidates')}
                className="min-h-[42px] min-w-[42px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center"
                title="Manage Candidates"
                aria-label="Manage Candidates"
              >
                <Database className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openCompWorkspace(c.id, 'questions')}
                className="min-h-[42px] min-w-[42px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center"
                title="Manage Questions"
                aria-label="Manage Questions"
              >
                <BookOpenCheck className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setQrModalCompId(c.id)}
                className="min-h-[42px] min-w-[42px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#1F9D42] hover:bg-emerald-50 inline-flex items-center justify-center"
                title="View QR & Passcode"
                aria-label="View QR & Passcode"
              >
                <QrCode className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openCompWorkspace(c.id, 'results')}
                className="min-h-[42px] min-w-[42px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#662D91] hover:bg-[#662D91]/5 inline-flex items-center justify-center"
                title="View Reports"
                aria-label="View Reports"
              >
                <BarChart3 className="w-4 h-4" />
              </button>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setCompFormModal({ open: true, editing: c })}
                    className="min-h-[42px] min-w-[42px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center"
                    title="Edit Competition"
                    aria-label="Edit Competition"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCompetition(c)}
                    className="min-h-[42px] min-w-[42px] p-2 rounded-xl border border-[#E2E8E4] text-[#5A6165] hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                    title="Delete Competition"
                    aria-label="Delete Competition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Tablet & Desktop Table (>= 768px) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
              <th className="py-3 px-4">Competition</th>
              <th className="py-3 px-4">Mode</th>
              <th className="py-3 px-4">Assigned Quizmaster</th>
              <th className="py-3 px-4 text-right">Registered</th>
              <th className="py-3 px-4 text-right">Questions</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Quick Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8E4] text-xs">
            {filteredCompetitions.length === 0 && (
              <tr>
                <td colSpan={7} className="py-12 text-center text-[#5A6165]">
                  {isAdmin
                    ? 'No competitions found. Click "New Competition" to set up your first NOOR SHOW 26 quiz.'
                    : 'No competitions have been assigned to your Quizmaster account yet.'}
                </td>
              </tr>
            )}
            {filteredCompetitions.map((c) => (
              <tr key={c.id} className="hover:bg-[#F8FAF9]/60">
                <td className="py-3.5 px-4">
                  <button
                    type="button"
                    onClick={() => openCompWorkspace(c.id, 'live')}
                    className="text-left group"
                  >
                    <p className="text-sm font-bold text-[#231F20] group-hover:text-[#1F9D42] transition-colors">
                      {c.name}
                    </p>
                    <p className="text-[11px] text-[#5A6165] tabular-nums">
                      {c.category} · {c.passcode} · Created{' '}
                      {new Date(c.createdAt).toLocaleDateString()}
                    </p>
                  </button>
                </td>
                <td className="py-3.5 px-4 text-[#231F20] whitespace-nowrap">
                  {c.mode === 'team' ? `Team (${c.teamSize})` : 'Individual'}
                </td>
                <td className="py-3.5 px-4 text-[#231F20]">
                  {c.assignedQuizmasters.length > 0 ? (
                    c.assignedQuizmasters.map((q) => q.name).join(', ')
                  ) : (
                    <span className="text-[#5A6165]">Unassigned</span>
                  )}
                </td>
                <td className="py-3.5 px-4 text-right tabular-nums">
                  <span className="font-bold text-[#231F20]">{c.approvedCount}</span>
                  <span className="text-[#5A6165]"> / {c.candidateCount}</span>
                  {c.pendingCount > 0 && (
                    <div className="text-[10px] font-medium text-[#F04E23]">
                      {c.pendingCount} pending
                    </div>
                  )}
                </td>
                <td className="py-3.5 px-4 text-right tabular-nums">
                  <span className="font-bold text-[#231F20]">{c.questionCount}</span>
                  <div
                    className={`text-[10px] font-medium ${
                      c.reviewCompleted ? 'text-[#1F9D42]' : 'text-amber-600'
                    }`}
                  >
                    {c.reviewCompleted ? 'Reviewed' : 'Review needed'}
                  </div>
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap font-bold capitalize">
                  <span
                    className={
                      c.status === 'running'
                        ? 'text-[#1F9D42]'
                        : c.status === 'paused'
                          ? 'text-[#F58220]'
                          : c.status === 'completed'
                            ? 'text-[#662D91]'
                            : 'text-[#5A6165]'
                    }
                  >
                    {c.status}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openCompWorkspace(c.id, 'live')}
                      className="px-2.5 py-1.5 rounded-lg bg-noor-gradient text-white text-[11px] font-medium hover:opacity-95 whitespace-nowrap"
                    >
                      Open Deck
                    </button>
                    <button
                      type="button"
                      onClick={() => openCompWorkspace(c.id, 'candidates')}
                      className="p-1.5 rounded-lg text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3]"
                      title="Manage Candidates"
                    >
                      <Database className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openCompWorkspace(c.id, 'questions')}
                      className="p-1.5 rounded-lg text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3]"
                      title="Manage Questions"
                    >
                      <BookOpenCheck className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrModalCompId(c.id)}
                      className="p-1.5 rounded-lg text-[#5A6165] hover:text-[#1F9D42] hover:bg-emerald-50"
                      title="View QR & Passcode"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openCompWorkspace(c.id, 'results')}
                      className="p-1.5 rounded-lg text-[#5A6165] hover:text-[#662D91] hover:bg-[#662D91]/5"
                      title="View Reports"
                    >
                      <BarChart3 className="w-4 h-4" />
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => setCompFormModal({ open: true, editing: c })}
                          className="p-1.5 rounded-lg text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3]"
                          title="Edit Competition"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCompetition(c)}
                          className="p-1.5 rounded-lg text-[#5A6165] hover:text-red-600 hover:bg-red-50"
                          title="Delete Competition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const mobileBottomNavIds: AdminNav[] = isAdmin
    ? ['dashboard', 'competitions', 'live_monitoring', 'reports']
    : ['dashboard', 'live_monitoring', 'reports', 'history'];

  const mobileBottomItems = mobileBottomNavIds
    .map((id) => navItems.find((item) => item.id === id))
    .filter((item): item is { id: AdminNav; label: string; icon: React.ReactNode } => Boolean(item));

  return (
    <div className="min-h-dvh bg-[#F8FAF9] flex">
      {/* Collapsible Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col bg-white border-r border-[#E2E8E4] shrink-0 no-print transition-all duration-200 ${
          sidebarCollapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className="h-1.5 w-full bg-noor-gradient-horizontal" />
        <div
          className={`border-b border-[#E2E8E4] flex items-center ${
            sidebarCollapsed ? 'p-3 flex-col gap-2.5' : 'px-4 py-4 justify-between gap-2'
          }`}
        >
          {sidebarCollapsed ? (
            <div title="NOOR SHOW 26">
              <NoorIcon className="w-8 h-8" />
            </div>
          ) : (
            <NoorLogoLockup compact />
          )}
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            aria-label={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            className="p-1.5 rounded-lg border border-[#E2E8E4] text-[#5A6165] hover:text-[#231F20] hover:bg-[#F2F5F3] shrink-0"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto overflow-x-visible">
          {navItems.map((item) => {
            const active = !openWorkspace && activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={() => {
                  setOpenWorkspace(null);
                  setActiveNav(item.id);
                }}
                className={`group relative w-full rounded-xl text-xs font-medium flex items-center transition-colors whitespace-nowrap ${
                  sidebarCollapsed ? 'px-0 py-2.5 justify-center' : 'px-3.5 py-2.5 gap-3'
                } ${
                  active
                    ? 'bg-[#1F9D42]/10 text-[#1F9D42]'
                    : 'text-[#5A6165] hover:bg-[#F2F5F3] hover:text-[#231F20]'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                {sidebarCollapsed && (
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2.5 z-40 px-2.5 py-1.5 rounded-lg bg-[#231F20] text-white text-[11px] font-medium shadow-md whitespace-nowrap">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E2E8E4] space-y-2.5">
          {!sidebarCollapsed && (
            <div className="px-2">
              <p className="text-xs font-bold text-[#231F20] truncate">{staffUser.name}</p>
              <p className="text-[11px] text-[#662D91] font-medium capitalize">
                {staffUser.role} · {staffUser.emailOrUsername}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            aria-label="Sign Out"
            className={`w-full py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165] hover:text-red-600 hover:border-red-200 inline-flex items-center justify-center gap-2 ${
              sidebarCollapsed ? 'px-0' : 'px-3.5'
            }`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85%] bg-white h-full flex flex-col shadow-xl z-10">
            <div className="p-4 border-b border-[#E2E8E4] flex items-center justify-between">
              <NoorLogoLockup compact />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-[#5A6165]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOpenWorkspace(null);
                    setActiveNav(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full px-3.5 py-3 rounded-xl text-xs font-medium flex items-center gap-3 ${
                    !openWorkspace && activeNav === item.id
                      ? 'bg-[#1F9D42]/10 text-[#1F9D42]'
                      : 'text-[#5A6165]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-[#E2E8E4]">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 rounded-xl border border-[#E2E8E4] text-xs font-medium text-red-600"
              >
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="h-14 md:h-16 bg-white border-b border-[#E2E8E4] px-3.5 sm:px-5 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] p-2 rounded-lg text-[#231F20] hover:bg-[#F2F5F3] inline-flex items-center justify-center shrink-0"
              aria-label="Open Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-[#5A6165] truncate">
              <span className="hidden sm:inline font-bold text-[#231F20] whitespace-nowrap">
                {isAdmin ? 'Admin Console' : 'Quizmaster Console'}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-bold sm:font-medium text-[#231F20] sm:text-[#662D91]">
                {activeComp
                  ? activeComp.name
                  : navItems.find((n) => n.id === activeNav)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            {isAdmin && activeNav !== "stage" && (
              <button
                type="button"
                onClick={() => setCompFormModal({ open: true, editing: null })}
                className="min-h-[40px] px-3 sm:px-4 py-2 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">New Competition</span>
                <span className="sm:hidden">New</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-5 lg:p-8 pb-20 md:pb-8 max-w-[1600px] w-full mx-auto" style={activeNav==="stage"?{maxWidth:"none"}:undefined}>
          {dashboardError && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-3">
              <span>{dashboardError}</span>
              <button
                type="button"
                onClick={() => staffUser && loadPlatformData(staffUser)}
                className="px-3 py-1.5 rounded-lg bg-[#231F20] text-white font-medium whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}
          {/* Active Single Competition Workspace */}
          {activeComp ? (
            <Suspense fallback={<LazyFallback />}>
              <CompetitionWorkspace
                competition={activeComp}
                initialTab={openWorkspace?.tab || 'live'}
                onBack={() => setOpenWorkspace(null)}
                onOpenQr={(id) => setQrModalCompId(id)}
                onOpenGlobalHistory={() => {
                  setOpenWorkspace(null);
                  setActiveNav('history');
                }}
                onRefreshCompetitions={() => loadPlatformData(staffUser)}
              />
            </Suspense>
          ) : (
            <>
              {activeNav==='stage' && isAdmin && <Stage admin/>}
              {activeNav === 'dashboard' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-2xl font-bold text-[#231F20]">
                      {isAdmin
                        ? 'NOOR SHOW 26 Platform Overview'
                        : `Welcome, ${staffUser.name}`}
                    </h1>
                    <p className="text-xs text-[#5A6165] mt-1">
                      {isAdmin
                        ? 'Organise, monitor, and conduct multiple official live quiz competitions simultaneously.'
                        : 'Select any of your assigned competitions below to manage requests, questions, and live quiz administration.'}
                    </p>
                  </div>

                  {/* 8 Dashboard Metrics */}
                  {stats && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                      {[
                        { label: 'Total Competitions', val: stats.totalCompetitions, accent: 'text-[#231F20]' },
                        { label: 'Running Now', val: stats.runningCompetitions, accent: 'text-[#1F9D42]' },
                        { label: 'Upcoming', val: stats.upcomingCompetitions, accent: 'text-[#662D91]' },
                        { label: 'Paused', val: stats.pausedCompetitions, accent: 'text-[#F58220]' },
                        { label: 'Completed', val: stats.completedCompetitions, accent: 'text-[#231F20]' },
                        { label: 'Registered Candidates', val: stats.totalRegisteredCandidates, accent: 'text-[#231F20]' },
                        { label: 'Approved Teams', val: stats.totalRegisteredTeams, accent: 'text-[#662D91]' },
                        ...(isAdmin
                          ? [{ label: 'Active Quizmasters', val: stats.activeQuizmasters, accent: 'text-[#1F9D42]' }]
                          : [{ label: 'Approved Entries', val: stats.totalApprovedParticipants, accent: 'text-[#1F9D42]' }]),
                      ].map((kpi) => (
                        <div
                          key={kpi.label}
                          className="bg-white border border-[#E2E8E4] rounded-2xl p-4"
                        >
                          <p className="text-xs text-[#5A6165] font-medium">{kpi.label}</p>
                          <p className={`text-2xl font-bold mt-1.5 tabular-nums ${kpi.accent}`}>
                            {kpi.val}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {renderCompetitionTable()}
                </div>
              )}

              {/* 2. COMPETITIONS */}
              {activeNav === 'competitions' && isAdmin && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-xl font-bold text-[#231F20]">All Competitions</h2>
                      <p className="text-xs text-[#5A6165] mt-1">
                        Every competition maintains an isolated candidate database, unique QR &amp;
                        passcode, question set, live session, and snapshot history.
                      </p>
                    </div>
                  </div>
                  {renderCompetitionTable()}
                </div>
              )}

              {/* 3. QUIZMASTERS */}
              {activeNav === 'quizmasters' && isAdmin && (
                <Suspense fallback={<LazyFallback />}>
                  <QuizmastersManager
                    competitions={competitions}
                    onChanged={() => loadPlatformData(staffUser)}
                  />
                </Suspense>
              )}

              {/* 4. CANDIDATE MANAGEMENT */}
              {activeNav === 'candidates' && isAdmin && (
                <div className="space-y-5">
                  <div className="bg-white border border-[#E2E8E4] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#231F20]">
                        Select Competition Database
                      </p>
                      <p className="text-[11px] text-[#5A6165]">
                        Each competition maintains its own separate official candidate list.
                      </p>
                    </div>
                    <select
                      value={selectedCompId}
                      onChange={(e) => setSelectedCompId(Number(e.target.value) || '')}
                      className="w-full sm:w-auto sm:min-w-[240px] min-h-[44px] sm:min-h-[38px] px-3.5 py-2 text-base sm:text-xs font-medium border border-[#E2E8E4] rounded-xl bg-white"
                    >
                      {competitions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.candidateCount} candidates)
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedCompId ? (
                    <Suspense fallback={<LazyFallback />}>
                      <CandidateDatabasePanel
                        competitionId={Number(selectedCompId)}
                        competitionName={
                          competitions.find((c) => c.id === Number(selectedCompId))?.name || ''
                        }
                        onUpdated={() => loadPlatformData(staffUser)}
                      />
                    </Suspense>
                  ) : (
                    <div className="bg-white border border-[#E2E8E4] rounded-2xl p-10 text-center text-xs text-[#5A6165]">
                      Create a competition first to manage its candidate database.
                    </div>
                  )}
                </div>
              )}

              {/* 5. LIVE MONITORING */}
              {activeNav === 'live_monitoring' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-xl font-bold text-[#231F20]">
                      Live Quiz Administration &amp; Monitoring
                    </h2>
                    <p className="text-xs text-[#5A6165] mt-1">
                      Open any competition&rsquo;s synchronized Live Control Deck to run questions,
                      monitor connected devices, review integrity locks, and track incoming answers.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {competitions.length === 0 && (
                      <div className="col-span-full bg-white border border-[#E2E8E4] rounded-2xl p-10 text-center text-xs text-[#5A6165]">
                        No competitions available to monitor yet.
                      </div>
                    )}
                    {competitions.map((c) => (
                      <div
                        key={c.id}
                        className="bg-white border border-[#E2E8E4] rounded-2xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#662D91]">{c.category}</span>
                            <span
                              className={`font-bold capitalize ${
                                c.status === 'running'
                                  ? 'text-[#1F9D42]'
                                  : c.status === 'paused'
                                    ? 'text-[#F58220]'
                                    : 'text-[#5A6165]'
                              }`}
                            >
                              {c.status}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-[#231F20]">{c.name}</h3>
                          <p className="text-xs text-[#5A6165] tabular-nums">
                            {c.approvedCount} approved · {c.pendingCount} pending · {c.questionCount}{' '}
                            questions
                          </p>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-[#E2E8E4]">
                          <button
                            type="button"
                            onClick={() => openCompWorkspace(c.id, 'live')}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-noor-gradient text-white text-xs font-medium hover:opacity-95 inline-flex items-center justify-center gap-1.5"
                          >
                            <Radio className="w-3.5 h-3.5" />
                            <span>Open Live Control Deck</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrModalCompId(c.id)}
                            className="p-2.5 rounded-xl border border-[#E2E8E4] text-[#231F20] hover:bg-[#F2F5F3]"
                            title="QR & Passcode"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 6. REPORTS & RESULTS */}
              {activeNav === 'reports' && (
                <div className="space-y-5">
                  <div className="bg-white border border-[#E2E8E4] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
                    <div>
                      <p className="text-xs font-bold text-[#231F20]">Select Competition Report</p>
                      <p className="text-[11px] text-[#5A6165]">
                        View rankings, NOOR SHOW Team standings, analytics, and export to Excel,
                        CSV, or PDF.
                      </p>
                    </div>
                    <select
                      value={selectedCompId}
                      onChange={(e) => setSelectedCompId(Number(e.target.value) || '')}
                      className="w-full sm:w-auto sm:min-w-[240px] min-h-[44px] sm:min-h-[38px] px-3.5 py-2 text-base sm:text-xs font-medium border border-[#E2E8E4] rounded-xl bg-white"
                    >
                      {competitions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedCompId ? (
                    <Suspense fallback={<LazyFallback />}>
                      <ReportsAndResultsPanel
                        competitionId={Number(selectedCompId)}
                        onResumed={() => loadPlatformData(staffUser)}
                      />
                    </Suspense>
                  ) : (
                    <div className="bg-white border border-[#E2E8E4] rounded-2xl p-10 text-center text-xs text-[#5A6165]">
                      No competition selected.
                    </div>
                  )}
                </div>
              )}

              {/* 7. COMPETITION HISTORY (SNAPSHOTS ARCHIVE) */}
              {activeNav === 'history' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-xl font-bold text-[#231F20]">
                      Competition History &amp; Finalisation Snapshots
                    </h2>
                    <p className="text-xs text-[#5A6165] mt-1">
                      Every finalisation creates a permanent versioned snapshot. Resuming a
                      competition never erases previous official snapshots.
                    </p>
                  </div>

                  <div className="bg-white border border-[#E2E8E4] rounded-2xl overflow-hidden">
                    {/* Mobile Snapshot Cards (< 768px) */}
                    <div className="md:hidden divide-y divide-[#E2E8E4]">
                      {historySnapshots.length === 0 && (
                        <div className="py-10 px-4 text-center text-xs text-[#5A6165]">
                          No competitions have been finalised yet. Finalisation snapshots will appear
                          here automatically.
                        </div>
                      )}
                      {historySnapshots.map((s) => (
                        <div key={s.id} className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#231F20]">{s.competitionName}</p>
                              {s.notes && <p className="text-xs text-[#5A6165] mt-0.5">{s.notes}</p>}
                            </div>
                            <span className="text-xs font-bold text-[#662D91] tabular-nums shrink-0">
                              v{s.version}
                            </span>
                          </div>
                          {s.isLegacySpeedBonus && (
                            <span className="inline-block text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              Legacy Speed-Bonus
                            </span>
                          )}
                          <div className="grid grid-cols-2 gap-2 text-[11px] text-[#5A6165]">
                            <div>
                              <span>By: </span>
                              <span className="text-[#231F20] font-medium">{s.finalisedBy}</span>
                            </div>
                            <div className="capitalize">
                              <span>Tie: </span>
                              <span className="text-[#231F20] font-medium">
                                {s.tieBreakerMethod.replace('_', ' ')}
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] text-[#5A6165] tabular-nums">
                            {new Date(s.createdAt).toLocaleString()}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                import('./lib/exports.ts').then((m) =>
                                  m.exportReportToExcel({
                                    competitionName: s.competitionName || 'Competition',
                                    competitionMode: 'individual',
                                    scoringPolicyLabel: s.isLegacySpeedBonus
                                      ? 'Legacy Speed-Bonus Method Snapshot'
                                      : 'Scoring: Original Marks Only (Time for Tie-Break)',
                                    snapshotVersion: s.version,
                                    finalisedAt: s.createdAt,
                                    finalisedBy: s.finalisedBy,
                                    rankings: s.rankingsJson,
                                    teamStandings: s.teamStandingsJson,
                                  }),
                                )
                              }
                              className="min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#1F9D42] inline-flex items-center gap-1"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              <span>Excel</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                import('./lib/exports.ts').then((m) =>
                                  m.exportReportToCsv({
                                    competitionName: s.competitionName || 'Competition',
                                    competitionMode: 'individual',
                                    snapshotVersion: s.version,
                                    rankings: s.rankingsJson,
                                    teamStandings: s.teamStandingsJson,
                                  }),
                                )
                              }
                              className="min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#5A6165] inline-flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>CSV</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                import('./lib/exports.ts').then((m) =>
                                  m.exportReportToPdf({
                                    competitionName: s.competitionName || 'Competition',
                                    competitionMode: 'individual',
                                    scoringPolicyLabel: s.isLegacySpeedBonus
                                      ? 'Legacy Speed-Bonus Method Snapshot'
                                      : 'Scoring: Original Marks Only (Time for Tie-Break)',
                                    snapshotVersion: s.version,
                                    finalisedAt: s.createdAt,
                                    finalisedBy: s.finalisedBy,
                                    rankings: s.rankingsJson,
                                    teamStandings: s.teamStandingsJson,
                                  }),
                                )
                              }
                              className="min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#662D91] inline-flex items-center gap-1"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openCompWorkspace(s.competitionId, 'results')}
                              className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8E4] text-xs font-medium text-[#231F20] hover:bg-[#F2F5F3]"
                            >
                              Inspect
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E2E8E4] bg-[#F8FAF9] text-[11px] font-medium text-[#5A6165]">
                            <th className="py-3 px-4">Competition</th>
                            <th className="py-3 px-4">Version</th>
                            <th className="py-3 px-4">Finalised By</th>
                            <th className="py-3 px-4">Tie Policy</th>
                            <th className="py-3 px-4">Date &amp; Time</th>
                            <th className="py-3 px-4 text-right">Exports &amp; Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8E4] text-xs">
                          {historySnapshots.length === 0 && (
                            <tr>
                              <td colSpan={6} className="py-10 text-center text-[#5A6165]">
                                No competitions have been finalised yet. Finalisation snapshots will
                                appear here automatically.
                              </td>
                            </tr>
                          )}
                          {historySnapshots.map((s) => (
                            <tr key={s.id} className="hover:bg-[#F8FAF9]/60">
                              <td className="py-3.5 px-4">
                                <p className="font-bold text-[#231F20]">{s.competitionName}</p>
                                {s.notes && <p className="text-[11px] text-[#5A6165]">{s.notes}</p>}
                              </td>
                              <td className="py-3.5 px-4 font-bold text-[#662D91] tabular-nums">
                                <span>v{s.version}</span>
                                {s.isLegacySpeedBonus && (
                                  <span className="ml-1.5 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                    Legacy Speed-Bonus
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-[#231F20]">{s.finalisedBy}</td>
                              <td className="py-3.5 px-4 text-[#5A6165] capitalize">
                                {s.tieBreakerMethod.replace('_', ' ')}
                              </td>
                              <td className="py-3.5 px-4 text-[#5A6165] tabular-nums">
                                {new Date(s.createdAt).toLocaleString()}
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      import('./lib/exports.ts').then((m) =>
                                        m.exportReportToExcel({
                                          competitionName: s.competitionName || 'Competition',
                                          competitionMode: 'individual',
                                          scoringPolicyLabel: s.isLegacySpeedBonus
                                            ? 'Legacy Speed-Bonus Method Snapshot'
                                            : 'Scoring: Original Marks Only (Time for Tie-Break)',
                                          snapshotVersion: s.version,
                                          finalisedAt: s.createdAt,
                                          finalisedBy: s.finalisedBy,
                                          rankings: s.rankingsJson,
                                          teamStandings: s.teamStandingsJson,
                                        }),
                                      )
                                    }
                                    className="p-2 rounded-lg text-[#1F9D42] hover:bg-emerald-50"
                                    title="Download Excel"
                                  >
                                    <FileSpreadsheet className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      import('./lib/exports.ts').then((m) =>
                                        m.exportReportToCsv({
                                          competitionName: s.competitionName || 'Competition',
                                          competitionMode: 'individual',
                                          snapshotVersion: s.version,
                                          rankings: s.rankingsJson,
                                          teamStandings: s.teamStandingsJson,
                                        }),
                                      )
                                    }
                                    className="p-2 rounded-lg text-[#5A6165] hover:bg-[#F2F5F3]"
                                    title="Download CSV"
                                  >
                                    <Download className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      import('./lib/exports.ts').then((m) =>
                                        m.exportReportToPdf({
                                          competitionName: s.competitionName || 'Competition',
                                          competitionMode: 'individual',
                                          scoringPolicyLabel: s.isLegacySpeedBonus
                                            ? 'Legacy Speed-Bonus Method Snapshot'
                                            : 'Scoring: Original Marks Only (Time for Tie-Break)',
                                          snapshotVersion: s.version,
                                          finalisedAt: s.createdAt,
                                          finalisedBy: s.finalisedBy,
                                          rankings: s.rankingsJson,
                                          teamStandings: s.teamStandingsJson,
                                        }),
                                      )
                                    }
                                    className="p-2 rounded-lg text-[#662D91] hover:bg-[#662D91]/5"
                                    title="Download PDF"
                                  >
                                    <FileText className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openCompWorkspace(s.competitionId, 'results')}
                                    className="px-2.5 py-1.5 rounded-lg border border-[#E2E8E4] text-[11px] font-medium text-[#231F20] hover:bg-[#F2F5F3]"
                                  >
                                    Inspect
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* 8. SETTINGS */}
              {activeNav === 'settings' && isAdmin && (
                <Suspense fallback={<LazyFallback />}>
                  <AdminLoginSettings username={staffUser.emailOrUsername} onSaved={name=>setStaffUser(u=>u?{...u,emailOrUsername:name}:u)}/>
                  <VenueSettings/>
                  <PlatformSettingsPanel />
                </Suspense>
              )}
            </>
          )}
        </main>

        {/* Compact Mobile Bottom Navigation Bar (< 768px) */}
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-[#E2E8E4] pb-safe no-print"
        >
          <div className="h-14 grid grid-cols-5">
            {mobileBottomItems.map((item) => {
              const active = !openWorkspace && activeNav === item.id;
              const shortLabel =
                item.id === 'dashboard'
                  ? 'Home'
                  : item.id === 'competitions'
                    ? 'Quizzes'
                    : item.id === 'live_monitoring'
                      ? 'Live'
                      : item.id === 'reports'
                        ? 'Reports'
                        : 'History';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOpenWorkspace(null);
                    setActiveNav(item.id);
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                    active ? 'text-[#1F9D42] font-bold' : 'text-[#5A6165]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate max-w-full px-1">{shortLabel}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[#5A6165]"
            >
              <Menu className="w-4 h-4" />
              <span>More</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Modals */}
      {qrModalCompId !== null && (
        <Suspense fallback={null}>
          <QrPasscodeModal
            competitionId={qrModalCompId}
            onClose={() => setQrModalCompId(null)}
            onPreviewCandidateJoin={(qrToken) => {
              setQrModalCompId(null);
              navigateToCandidateJoin(qrToken);
            }}
          />
        </Suspense>
      )}

      {compFormModal.open && isAdmin && (
        <Suspense fallback={null}>
          <CompetitionFormModal
            competition={compFormModal.editing}
            quizmasters={quizmasters}
            onClose={() => setCompFormModal({ open: false, editing: null })}
            onSaved={() => loadPlatformData(staffUser)}
          />
        </Suspense>
      )}
    </div>
  );
}
