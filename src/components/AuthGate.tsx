import React, { useEffect, useState } from 'react';
import { ArrowRight, KeyRound, Lock, ShieldCheck, Smartphone, UserCheck, Eye, EyeOff } from 'lucide-react';
import { NoorLogoLockup } from './NoorBrand.tsx';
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
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="min-h-dvh bg-[#F8FAF9] flex flex-col justify-between selection:bg-[#A4CE39]/30 selection:text-[#231F20]">
      {/* Top accent bar */}
      <div className="h-1.5 w-full bg-noor-gradient-horizontal" />

      {/* Top Header with PWA install button */}
      <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
        <NoorLogoLockup compact />
        <PWAInstallButton compact />
      </header>

      {/* Main Ultra-Minimal Container */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-8 flex items-center justify-center">
        <div className="w-full max-w-4xl bg-white border border-[#E2E8E4] rounded-2xl shadow-xs overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          
          {/* Left Branding Column (Desktop) */}
          <div className="lg:col-span-5 p-6 sm:p-10 bg-[#F8FAF9]/80 border-b lg:border-b-0 lg:border-r border-[#E2E8E4] flex flex-col justify-between">
            <div className="space-y-4">
              <NoorLogoLockup />
              <p className="text-xs text-[#5A6165] leading-relaxed pt-2">
                Official multi-competition live quiz management platform for NOOR SHOW 26.
              </p>
            </div>
            <div className="hidden lg:block pt-8 text-[11px] text-[#5A6165]">
              NOOR SHOW 26 · Rekindle the Legacy
            </div>
          </div>

          {/* Right Login Form Column */}
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
            
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#231F20] mb-5">
              SIGN IN
            </h1>

            {/* Role Switcher Segmented Control */}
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
                className={`min-h-[40px] flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg transition-all ${
                  activeTab === 'admin'
                    ? 'bg-noor-gradient text-white shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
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
                className={`min-h-[40px] flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg transition-all ${
                  activeTab === 'quizmaster'
                    ? 'bg-[#662D91] text-white shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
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
                className={`min-h-[40px] flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg transition-all ${
                  activeTab === 'candidate'
                    ? 'bg-[#231F20] text-white shadow-xs'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Candidate</span>
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            {/* Admin Form */}
            {activeTab === 'admin' && (
              <form onSubmit={handleAdminPasswordLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder="Enter admin username"
                    autoComplete="username"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E2E8E4] bg-white text-base sm:text-sm text-[#231F20] focus:outline-none focus:border-[#1F9D42] focus:ring-2 focus:ring-[#1F9D42]/15"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter admin password"
                      autoComplete="current-password"
                      required
                      className="w-full min-h-[44px] px-3.5 pr-10 py-2.5 rounded-xl border border-[#E2E8E4] bg-white text-base sm:text-sm text-[#231F20] focus:outline-none focus:border-[#1F9D42] focus:ring-2 focus:ring-[#1F9D42]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6165] hover:text-[#231F20] p-1"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-noor-gradient text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs hover:opacity-95 transition-opacity disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {loading
                      ? 'Signing in…'
                      : hasAdminAccount
                        ? 'Sign In →'
                        : 'Create & Sign In →'}
                  </span>
                </button>
              </form>
            )}

            {/* Quizmaster Form */}
            {activeTab === 'quizmaster' && (
              <form onSubmit={handleQuizmasterLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. qm.senior"
                    autoComplete="username"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E2E8E4] bg-white text-base sm:text-sm text-[#231F20] focus:outline-none focus:border-[#662D91] focus:ring-2 focus:ring-[#662D91]/15"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter Quizmaster password"
                      autoComplete="current-password"
                      required
                      className="w-full min-h-[44px] px-3.5 pr-10 py-2.5 rounded-xl border border-[#E2E8E4] bg-white text-base sm:text-sm text-[#231F20] focus:outline-none focus:border-[#662D91] focus:ring-2 focus:ring-[#662D91]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6165] hover:text-[#231F20] p-1"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#662D91] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 hover:bg-[#55247A] transition-colors disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  <span>{loading ? 'Verifying…' : 'Sign In →'}</span>
                </button>
              </form>
            )}

            {/* Candidate Form */}
            {activeTab === 'candidate' && (
              <form onSubmit={handleCandidateJoin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#231F20] mb-1">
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
                      className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-xl border border-[#E2E8E4] bg-white text-base sm:text-sm font-medium tracking-wider uppercase text-[#231F20] tabular-nums focus:outline-none focus:border-[#1F9D42] focus:ring-2 focus:ring-[#1F9D42]/15"
                    />
                  </div>
                  <p className="text-[11px] text-[#5A6165] mt-1.5">
                    Enter the unique passcode provided by your Quizmaster.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-noor-gradient text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-60"
                >
                  <span>{loading ? 'Checking Passcode…' : 'Sign In →'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

          </div>

        </div>
      </main>

      {/* Subtle Footer */}
      <footer className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 text-center text-xs text-[#5A6165]">
        NOOR SHOW 26 · Rekindle the Legacy
      </footer>
    </div>
  );
};
