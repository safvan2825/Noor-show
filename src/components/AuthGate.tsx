import React, { useEffect, useState } from 'react';
import { ArrowRight, KeyRound, Lock, ShieldCheck, Smartphone, UserCheck } from 'lucide-react';
import { FourPointStar, NoorLogoLockup } from './NoorBrand.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { publicFetch, setStaffToken } from '../lib/api.ts';
import type { StaffUser } from '../types/quiz.ts';

interface AuthGateProps {
  onStaffAuthenticated: (user: StaffUser) => void;
  onCandidateNavigate: (qrToken: string, initialPasscode?: string) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onStaffAuthenticated,
  onCandidateNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<'admin' | 'quizmaster' | 'candidate'>('admin');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [hasAdminAccount, setHasAdminAccount] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    publicFetch<{ hasAdminAccount: boolean }>('/api/auth/admin/status')
      .then((res) => setHasAdminAccount(Boolean(res.hasAdminAccount)))
      .catch(() => setHasAdminAccount(true));
  }, []);

  const handleAdminPasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = hasAdminAccount ? '/api/auth/admin/login' : '/api/auth/admin/setup';
      const data = await publicFetch<{ token: string; user: StaffUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          username: adminUsername.trim(),
          password: adminPassword,
        }),
      });
      setStaffToken(data.token);
      onStaffAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in as administrator.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuizmasterLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await publicFetch<{ token: string; user: StaffUser }>(
        '/api/auth/quizmaster/login',
        {
          method: 'POST',
          body: JSON.stringify({ username: username.trim(), password }),
        },
      );
      setStaffToken(data.token);
      onStaffAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleCandidateJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = passcode.trim().toUpperCase();
    if (!cleaned) {
      setError('Enter the unique competition passcode provided by the Quizmaster.');
      return;
    }
    setLoading(true);
    try {
      const data = await publicFetch<{ competition: { qrToken: string } }>(
        '/api/join/by-passcode',
        {
          method: 'POST',
          body: JSON.stringify({ passcode: cleaned }),
        },
      );
      onCandidateNavigate(data.competition.qrToken, cleaned);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Competition passcode not recognized.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F8FAF9] flex flex-col">
      {/* Top accent bar in official NOOR SHOW 26 Lime-to-Green gradient */}
      <div className="h-1.5 w-full bg-noor-gradient-horizontal" />

      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 flex items-center justify-between gap-3">
        <NoorLogoLockup />
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2 text-xs text-[#5A6165]">
            <span>Official Event System</span>
            <span aria-hidden="true">·</span>
            <span>Live Quiz Platform</span>
          </div>
          <PWAInstallButton compact />
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 content-start lg:content-center items-start lg:items-center">
        {/* Left Brand Context Column */}
        <div className="lg:col-span-6 space-y-4 sm:space-y-6">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#662D91]">
            <FourPointStar className="w-3.5 h-3.5" color="#662D91" />
            <span>Official Competition Control System</span>
          </div>

          <h1
            className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#231F20] leading-[1.15]"
            style={{ textWrap: 'balance' }}
          >
            Live Quiz &amp; Competition Management Platform
          </h1>

          <p className="text-base text-[#5A6165] leading-relaxed max-w-xl">
            Run multiple official NOOR SHOW 26 quiz competitions simultaneously with synchronized
            question progression, authoritative timers, verified candidate entry, and instant
            official reporting across Victus, Gladius, Legion, and Titan.
          </p>

          <div className="pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6 border-t border-[#E2E8E4] max-w-lg">
            <div>
              <p className="text-xs font-medium text-[#5A6165]">Participation</p>
              <p className="text-sm font-bold text-[#231F20] mt-0.5 sm:mt-1">Individual &amp; Team</p>
            </div>
            <div>
              <p className="text-xs font-medium text-[#5A6165]">Question Engine</p>
              <p className="text-sm font-bold text-[#231F20] mt-0.5 sm:mt-1">10 Formats + AI</p>
            </div>
            <div>
              <p className="text-xs font-medium text-[#5A6165]">Synchronization</p>
              <p className="text-sm font-bold text-[#1F9D42] mt-0.5 sm:mt-1">Real-Time Live</p>
            </div>
          </div>
        </div>

        {/* Right Role Access Card */}
        <div className="lg:col-span-6">
          <div className="bg-white border border-[#E2E8E4] rounded-2xl p-5 sm:p-8 shadow-sm">
            {/* Role Switcher */}
            <div
              className="grid grid-cols-3 gap-1 p-1 bg-[#F2F5F3] rounded-xl mb-6"
              role="tablist"
              aria-label="Select Role"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'admin'}
                onClick={() => {
                  setActiveTab('admin');
                  setError(null);
                }}
                className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === 'admin'
                    ? 'bg-white text-[#231F20] shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#1F9D42] shrink-0" />
                <span>Admin</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'quizmaster'}
                onClick={() => {
                  setActiveTab('quizmaster');
                  setError(null);
                }}
                className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === 'quizmaster'
                    ? 'bg-white text-[#231F20] shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 text-[#662D91] shrink-0" />
                <span>Quizmaster</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'candidate'}
                onClick={() => {
                  setActiveTab('candidate');
                  setError(null);
                }}
                className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === 'candidate'
                    ? 'bg-white text-[#231F20] shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 text-[#F58220] shrink-0" />
                <span>Candidate</span>
              </button>
            </div>

            {error && (
              <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            {activeTab === 'admin' && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#231F20]">
                    {hasAdminAccount ? 'Platform Administrator Sign-In' : 'Set Up Administrator Account'}
                  </h2>
                  <p className="text-xs text-[#5A6165] mt-1 leading-relaxed">
                    Restricted to the single designated NOOR SHOW 26 administrator account for
                    competitions, Quizmaster accounts, candidate databases, and platform settings.
                  </p>
                </div>

                <form onSubmit={handleAdminPasswordLogin} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#231F20] mb-1.5">
                      Admin Username
                    </label>
                    <input
                      type="text"
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      placeholder="Enter administrator username"
                      autoComplete="username"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E2E8E4] text-base sm:text-sm text-[#231F20] focus:outline-none focus:border-[#1F9D42] focus:ring-2 focus:ring-[#1F9D42]/15"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#231F20] mb-1.5">
                      Admin Password
                    </label>
                    <input
                      type="password"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter administrator password"
                      autoComplete="current-password"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E2E8E4] text-base sm:text-sm text-[#231F20] focus:outline-none focus:border-[#1F9D42] focus:ring-2 focus:ring-[#1F9D42]/15"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-noor-gradient text-white font-medium text-sm flex items-center justify-center gap-2 shadow-sm hover:opacity-95 transition-opacity disabled:opacity-60"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {loading
                        ? 'Signing in…'
                        : hasAdminAccount
                          ? 'Sign in as Administrator'
                          : 'Create & Sign in as Administrator'}
                    </span>
                  </button>
                </form>
              </div>
            )}

            {activeTab === 'quizmaster' && (
              <form onSubmit={handleQuizmasterLogin} className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#231F20]">Quizmaster Sign-In</h2>
                  <p className="text-xs text-[#5A6165] mt-1">
                    Use the username and password issued by the Administrator to manage your
                    assigned competitions.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1.5">
                    Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. qm.senior"
                    autoComplete="username"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E2E8E4] text-base sm:text-sm text-[#231F20] focus:outline-none focus:border-[#662D91] focus:ring-2 focus:ring-[#662D91]/15"
                    />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your Quizmaster password"
                    autoComplete="current-password"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E2E8E4] text-base sm:text-sm text-[#231F20] focus:outline-none focus:border-[#662D91] focus:ring-2 focus:ring-[#662D91]/15"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#662D91] text-white font-medium text-sm flex items-center justify-center gap-2 hover:bg-[#55247A] transition-colors disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  <span>{loading ? 'Verifying…' : 'Access Quizmaster Dashboard'}</span>
                </button>
              </form>
            )}

            {activeTab === 'candidate' && (
              <form onSubmit={handleCandidateJoin} className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#231F20]">Candidate Competition Entry</h2>
                  <p className="text-xs text-[#5A6165] mt-1">
                    Scan the official competition QR code with your phone camera, or enter the
                    unique competition passcode below. No account required.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1.5">
                    Competition Passcode
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#5A6165] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value.toUpperCase())}
                      placeholder="NS26-XXXXXX"
                      required
                      className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-xl border border-[#E2E8E4] text-base sm:text-sm font-medium tracking-wider uppercase text-[#231F20] tabular-nums focus:outline-none focus:border-[#1F9D42] focus:ring-2 focus:ring-[#1F9D42]/15"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-noor-gradient text-white font-medium text-sm flex items-center justify-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-60"
                >
                  <span>{loading ? 'Checking Passcode…' : 'Continue to Verification'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-5 border-t border-[#E2E8E4] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#5A6165] text-center sm:text-left">
        <span>NOOR SHOW 26 · Rekindle the Legacy</span>
        <span>Official Teams: Victus · Gladius · Legion · Titan</span>
      </footer>
    </div>
  );
};
