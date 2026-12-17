import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, UserCheck, Smartphone, Eye, EyeOff, User, Lock, X, LogIn } from 'lucide-react';
import { FourPointStar, NoorIcon } from './NoorBrand.tsx';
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
  const [showLoginModal, setShowLoginModal] = useState(false);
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
    <div className="relative min-h-dvh bg-[#801313] text-[#231F20] flex flex-col justify-between overflow-x-hidden selection:bg-[#A4CE39]/30 selection:text-white">
      {/* Official Poster Artwork Cinematic Background */}
      <div
        className="absolute inset-0 bg-cover bg-center pointer-events-none opacity-90"
        style={{
          backgroundImage: `url('/assets/aistudio/file_00000000cf748210a4dd66a5002891fc_906de340.png')`,
        }}
      />
      <div className="absolute inset-0 bg-black/15 pointer-events-none" />

      {/* Top Header matching IMG_20261217_091959 exactly — No white box */}
      <header className="relative z-30 w-full max-w-7xl mx-auto px-4 sm:px-8 py-5 sm:py-6 flex items-center justify-between gap-4">
        {/* Left: White logo + text + vertical divider + Official Competition Control System */}
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="flex items-center gap-2.5 sm:gap-3 select-none">
            <NoorIcon className="h-9 sm:h-11 w-auto shrink-0" color="#FFFFFF" />
            <div className="flex flex-col leading-none">
              <span className="font-black tracking-wider text-sm sm:text-base text-white uppercase">
                NOOR
              </span>
              <span className="font-black tracking-wider text-sm sm:text-base text-white uppercase mt-0.5">
                SHOW 26
              </span>
              <span className="text-[9px] sm:text-[10px] text-white/90 font-medium tracking-normal mt-1">
                Rekindle the Legacy
              </span>
            </div>
          </div>

          {/* Thin vertical separator line */}
          <div className="hidden sm:block w-[1.5px] h-9 bg-white/70 mx-1 sm:mx-2 shrink-0" />

          {/* Official Competition Control System with cream diamond star */}
          <div className="hidden sm:flex items-center gap-2 text-white">
            <FourPointStar className="w-4 h-4 text-[#FDF5E2] shrink-0" color="#FDF5E2" />
            <div className="flex flex-col text-xs font-semibold leading-tight text-white/95">
              <span>Official Competition</span>
              <span>Control System</span>
            </div>
          </div>
        </div>

        {/* Center / ambient wavy lines like in the poster reference */}
        <div className="hidden lg:flex items-center justify-center flex-1 px-4 pointer-events-none opacity-45">
          <svg className="w-28 h-6 text-[#E03A14]" viewBox="0 0 100 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M0 5 C20 0 35 10 50 5 C65 0 80 10 100 5" />
            <path d="M0 10 C20 5 35 15 50 10 C65 5 80 15 100 10" />
            <path d="M0 15 C20 10 35 20 50 15 C65 10 80 20 100 15" />
          </svg>
        </div>

        {/* Right: Install PWA (subtle pill) & Cream Pill Login Button */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <PWAInstallButton
            compact
            className="rounded-full bg-white/15 hover:bg-white/25 text-white border-white/25 backdrop-blur-xs text-xs px-3.5 py-2"
          />
          <button
            type="button"
            onClick={() => setShowLoginModal(true)}
            className="px-6 py-2 rounded-full bg-[#FDF5E2] hover:bg-white text-[#4A1118] text-sm font-bold shadow-md inline-flex items-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98]"
          >
            <User className="w-4 h-4 text-[#4A1118] stroke-[2.2]" />
            <span>Login</span>
          </button>
        </div>
      </header>

      {/* Main Center Area (Poster Showcase) */}
      <main className="relative z-20 flex-1 w-full max-w-5xl mx-auto px-4 py-10 flex flex-col items-center justify-end">
        {/* Bottom Event Badge matching poster artwork */}
        <div className="w-full max-w-xl bg-black/50 backdrop-blur-md border border-white/20 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-around gap-3 text-white text-xs sm:text-sm font-medium shadow-2xl">
          <div className="flex items-center gap-2">
            <span className="text-amber-400 font-bold">📅 30 - 31</span>
            <span>DECEMBER 2026</span>
          </div>
          <div className="hidden sm:block w-px h-5 bg-white/20" />
          <div className="flex items-center gap-2 text-center sm:text-left">
            <span className="text-amber-400 font-bold">📍</span>
            <span>Noorul Huda Centre for Excellence Madannoor</span>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-20 w-full max-w-6xl mx-auto px-4 py-4 text-center text-xs text-white/70">
        NOOR SHOW 26 · Rekindle the Legacy
      </footer>

      {/* Login Modal / Floating Card matching reference artwork exactly */}
      {showLoginModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs no-print animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setShowLoginModal(false)} />
          
          <div className="relative w-full max-w-lg bg-[#FFF9EE] border border-[#E8D9C2] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 z-10">
            
            {/* Close button */}
            <button
              type="button"
              onClick={() => setShowLoginModal(false)}
              className="absolute right-5 top-5 p-2 rounded-full bg-[#F2ECE1] text-[#5A6165] hover:text-[#231F20] hover:bg-[#E5DBCA] transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Top Decorative Sparkle */}
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-6 h-6 rotate-45 bg-[#F58220] border-2 border-[#FFF9EE] rounded-sm shadow-xs" />

            {/* Heading */}
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#231F20] tracking-tight">
                Sign In
              </h2>
            </div>

            {/* Role Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F2ECE1] rounded-2xl">
              <button
                type="button"
                onClick={() => { setActiveTab('admin'); setError(null); }}
                className={`min-h-[44px] px-2 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'admin'
                    ? 'bg-[#1E4D2B] text-white shadow-md'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Admin</span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('quizmaster'); setError(null); }}
                className={`min-h-[44px] px-2 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'quizmaster'
                    ? 'bg-[#662D91] text-white shadow-md'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                <span>Quizmaster</span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('candidate'); setError(null); }}
                className={`min-h-[44px] px-2 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'candidate'
                    ? 'bg-[#231F20] text-white shadow-md'
                    : 'text-[#5A6165] hover:text-[#231F20]'
                }`}
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>Candidate</span>
              </button>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            {/* Admin Form */}
            {activeTab === 'admin' && (
              <form onSubmit={handleAdminPasswordLogin} className="space-y-4">
                <div className="relative">
                  <User className="w-5 h-5 text-[#8C7A6B] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder="Username"
                    autoComplete="username"
                    required
                    className="w-full min-h-[52px] pl-12 pr-4 py-3 rounded-2xl bg-[#F7F2E8] border border-[#E2D5C1] text-base text-[#231F20] placeholder-[#8C7A6B] focus:outline-none focus:border-[#1E4D2B] focus:bg-white transition-all"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-5 h-5 text-[#8C7A6B] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Password"
                    autoComplete="current-password"
                    required
                    className="w-full min-h-[52px] pl-12 pr-12 py-3 rounded-2xl bg-[#F7F2E8] border border-[#E2D5C1] text-base text-[#231F20] placeholder-[#8C7A6B] focus:outline-none focus:border-[#1E4D2B] focus:bg-white transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8C7A6B] hover:text-[#231F20]"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[54px] rounded-2xl bg-gradient-to-r from-[#1E4D2B] to-[#23A447] text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg hover:opacity-95 transition-all disabled:opacity-60"
                >
                  <span>{loading ? 'Signing in…' : 'Sign In →'}</span>
                </button>
              </form>
            )}

            {/* Quizmaster Form */}
            {activeTab === 'quizmaster' && (
              <form onSubmit={handleQuizmasterLogin} className="space-y-4">
                <div className="relative">
                  <User className="w-5 h-5 text-[#8C7A6B] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Username"
                    autoComplete="username"
                    required
                    className="w-full min-h-[52px] pl-12 pr-4 py-3 rounded-2xl bg-[#F7F2E8] border border-[#E2D5C1] text-base text-[#231F20] placeholder-[#8C7A6B] focus:outline-none focus:border-[#662D91] focus:bg-white transition-all"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-5 h-5 text-[#8C7A6B] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    autoComplete="current-password"
                    required
                    className="w-full min-h-[52px] pl-12 pr-12 py-3 rounded-2xl bg-[#F7F2E8] border border-[#E2D5C1] text-base text-[#231F20] placeholder-[#8C7A6B] focus:outline-none focus:border-[#662D91] focus:bg-white transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8C7A6B] hover:text-[#231F20]"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[54px] rounded-2xl bg-[#662D91] text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg hover:bg-[#55247A] transition-all disabled:opacity-60"
                >
                  <span>{loading ? 'Verifying…' : 'Sign In →'}</span>
                </button>
              </form>
            )}

            {/* Candidate Form */}
            {activeTab === 'candidate' && (
              <form onSubmit={handleCandidateJoin} className="space-y-4">
                <div className="relative">
                  <KeyRound className="w-5 h-5 text-[#8C7A6B] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value.toUpperCase())}
                    placeholder="Competition Passcode (NS26-XXXXXX)"
                    required
                    className="w-full min-h-[52px] pl-12 pr-4 py-3 rounded-2xl bg-[#F7F2E8] border border-[#E2D5C1] text-base font-semibold tracking-wider uppercase text-[#231F20] placeholder-[#8C7A6B] focus:outline-none focus:border-[#231F20] focus:bg-white transition-all"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[54px] rounded-2xl bg-[#231F20] text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg hover:bg-[#3A3537] transition-all disabled:opacity-60"
                >
                  <span>{loading ? 'Checking Passcode…' : 'Sign In →'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
