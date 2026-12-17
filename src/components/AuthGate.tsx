import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Smartphone, Eye, EyeOff, User, Lock, X, ArrowRight } from 'lucide-react';
import { FourPointStar, NoorIcon } from './NoorBrand.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { publicFetch, setStaffToken } from '../lib/api.ts';
import type { StaffUser } from '../types/quiz.ts';

type LoginRole = 'admin' | 'quizmaster' | 'candidate';

const roleTabs: { id: LoginRole; label: string; icon: typeof User }[] = [
  { id: 'admin', label: 'Admin', icon: ShieldCheck },
  { id: 'quizmaster', label: 'Quizmaster', icon: User },
  { id: 'candidate', label: 'Candidate', icon: Smartphone },
];

const LOGIN_CLOSE_MS = 200;

const fieldClass =
  'ns-login-field w-full min-h-[52px] sm:min-h-[56px] pl-12 sm:pl-[3.25rem] py-3 rounded-[14px] border border-[#E3CFAD] text-base text-[#2B1A17] font-medium placeholder-[#6E5648] focus:outline-none focus:border-[#1F5A32] transition-all';
const fieldIconClass =
  'w-5 h-5 text-[#4A2C24] absolute left-4 sm:left-[1.15rem] top-1/2 -translate-y-1/2 pointer-events-none';
const eyeButtonClass =
  'absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-[#4A2C24] hover:text-[#1F5A32] hover:bg-[#F1E2C6] transition-colors';
const submitClass =
  'ns-login-submit w-full min-h-[54px] sm:min-h-[60px] rounded-[14px] text-white font-semibold text-[17px] sm:text-lg tracking-[0.01em] flex items-center justify-center gap-2.5 disabled:opacity-70';

interface AuthGateProps {
  onStaffAuthenticated: (user: StaffUser) => void;
  onCandidateNavigate: (qrToken: string, initialPasscode?: string) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onStaffAuthenticated,
  onCandidateNavigate,
}) => {
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginClosing, setLoginClosing] = useState(false);
  const [activeTab, setActiveTab] = useState<LoginRole>('admin');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [hasAdminAccount, setHasAdminAccount] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openLoginModal = () => {
    setLoginClosing(false);
    setShowLoginModal(true);
  };

  const closeLoginModal = useCallback(() => {
    setLoginClosing(true);
  }, []);

  // Finish the closing animation before unmounting the panel.
  useEffect(() => {
    if (!loginClosing) return;
    const timer = window.setTimeout(() => {
      setShowLoginModal(false);
      setLoginClosing(false);
    }, LOGIN_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [loginClosing]);

  // Lock background scrolling while open (scroll position is preserved) and close on Escape.
  useEffect(() => {
    if (!showLoginModal) return;
    const { body } = document;
    const previousOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeLoginModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showLoginModal, closeLoginModal]);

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
      if (!data?.token || !data?.user) {
        throw new Error('Authentication server did not return valid session credentials.');
      }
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
      if (!data?.token || !data?.user) {
        throw new Error('Authentication server did not return valid session credentials.');
      }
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
            onClick={openLoginModal}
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

      {/* Sign-in panel — recreated from the original NOOR SHOW 26 poster */}
      {showLoginModal && (
        <div
          data-state={loginClosing ? 'closing' : 'open'}
          className="ns-login-overlay fixed inset-0 z-50 overflow-y-auto overflow-x-hidden no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ns-login-title"
        >
          <div
            className="min-h-full w-full flex items-center justify-center px-4 py-8 sm:p-8"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeLoginModal();
            }}
          >
            <div className="ns-login-frame ns-login-font relative w-full max-w-[33rem]">
              {/* Offset poster-style corner brackets */}
              <span className="ns-login-bracket ns-login-bracket--tl" aria-hidden="true" />
              <span className="ns-login-bracket ns-login-bracket--br" aria-hidden="true" />
              <span className="ns-login-cut-accent" aria-hidden="true" />

              <div className="ns-login-panel px-5 pt-8 pb-6 min-[400px]:px-7 sm:px-10 sm:pt-10 sm:pb-9">

                {/* Close button */}
                <button
                  type="button"
                  onClick={closeLoginModal}
                  className="absolute right-9 top-4 sm:right-12 sm:top-5 w-9 h-9 rounded-full flex items-center justify-center text-[#7A4A3A] hover:text-[#5E1018] hover:bg-[#EFDDBF]/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1F5A32]/40"
                  aria-label="Close sign in"
                >
                  <X className="w-5 h-5 stroke-[2.2]" />
                </button>

                {/* Heading */}
                <h2
                  id="ns-login-title"
                  className="text-[2rem] leading-none sm:text-[2.6rem] font-bold text-[#5E1018] tracking-[-0.01em] pr-12"
                >
                  Sign In
                </h2>

                {/* Role segmented control */}
                <div
                  role="tablist"
                  aria-label="Sign in role"
                  className="ns-login-segment mt-6 sm:mt-7 flex items-stretch p-1 rounded-[16px] border border-[#E3CFAD]"
                >
                  {roleTabs.map((tab, index) => {
                    const isActive = activeTab === tab.id;
                    const prevActive = index > 0 && activeTab === roleTabs[index - 1].id;
                    const Icon = tab.icon;
                    return (
                      <React.Fragment key={tab.id}>
                        {index > 0 && (
                          <span
                            aria-hidden="true"
                            className={`self-center w-px h-6 shrink-0 transition-opacity ${
                              isActive || prevActive ? 'opacity-0' : 'bg-[#D9C3A0] opacity-100'
                            }`}
                          />
                        )}
                        <button
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => { setActiveTab(tab.id); setError(null); }}
                          className={`flex-auto min-w-0 min-h-[44px] sm:min-h-[48px] px-0.5 min-[360px]:px-1 sm:px-2 rounded-[12px] text-[11.5px] tracking-[-0.01em] min-[400px]:text-[13.5px] sm:text-[15px] font-semibold flex items-center justify-center gap-1 sm:gap-2 transition-all duration-200 ${
                            isActive
                              ? 'ns-login-tab-active text-white'
                              : 'text-[#3A2420] hover:text-[#5E1018] hover:bg-[#EFDFC2]/70'
                          }`}
                        >
                          <Icon
                            className={`w-3.5 h-3.5 min-[400px]:w-4 min-[400px]:h-4 sm:w-[18px] sm:h-[18px] shrink-0 max-[339px]:hidden ${
                              isActive ? 'text-white' : 'text-[#3A2420]'
                            }`}
                            strokeWidth={isActive ? 2.3 : 2}
                          />
                          <span className="truncate">{tab.label}</span>
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-5 p-3.5 rounded-[12px] bg-[#FBE3DC] border border-[#E9B7A9] text-xs sm:text-[13px] text-[#8A1C1C] font-medium"
                  >
                    {error}
                  </div>
                )}

                {/* Admin Form */}
                {activeTab === 'admin' && (
                  <form onSubmit={handleAdminPasswordLogin} className="mt-6 sm:mt-7 space-y-4 sm:space-y-5">
                    <div className="relative">
                      <User className={fieldIconClass} />
                      <input
                        type="text"
                        value={adminUsername}
                        onChange={(e) => setAdminUsername(e.target.value)}
                        placeholder="Username"
                        aria-label="Username"
                        autoComplete="username"
                        required
                        className={`${fieldClass} pr-4`}
                      />
                    </div>

                    <div className="relative">
                      <Lock className={fieldIconClass} />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Password"
                        aria-label="Password"
                        autoComplete="current-password"
                        required
                        className={`${fieldClass} pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className={eyeButtonClass}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>

                    <button type="submit" disabled={loading} className={submitClass}>
                      <span>{loading ? 'Signing in…' : 'Sign In'}</span>
                      {!loading && <ArrowRight className="w-5 h-5 stroke-[2.4]" />}
                    </button>
                  </form>
                )}

                {/* Quizmaster Form */}
                {activeTab === 'quizmaster' && (
                  <form onSubmit={handleQuizmasterLogin} className="mt-6 sm:mt-7 space-y-4 sm:space-y-5">
                    <div className="relative">
                      <User className={fieldIconClass} />
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Username"
                        aria-label="Username"
                        autoComplete="username"
                        required
                        className={`${fieldClass} pr-4`}
                      />
                    </div>

                    <div className="relative">
                      <Lock className={fieldIconClass} />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password"
                        aria-label="Password"
                        autoComplete="current-password"
                        required
                        className={`${fieldClass} pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className={eyeButtonClass}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>

                    <button type="submit" disabled={loading} className={submitClass}>
                      <span>{loading ? 'Verifying…' : 'Sign In'}</span>
                      {!loading && <ArrowRight className="w-5 h-5 stroke-[2.4]" />}
                    </button>
                  </form>
                )}

                {/* Candidate Form */}
                {activeTab === 'candidate' && (
                  <form onSubmit={handleCandidateJoin} className="mt-6 sm:mt-7 space-y-4 sm:space-y-5">
                    <div className="relative">
                      <KeyRound className={fieldIconClass} />
                      <input
                        type="text"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value.toUpperCase())}
                        placeholder="Competition Passcode (NS26-XXXXXX)"
                        aria-label="Competition passcode"
                        required
                        className={`${fieldClass} pr-4 font-semibold tracking-wider uppercase placeholder:normal-case placeholder:tracking-normal placeholder:font-medium`}
                      />
                    </div>

                    <button type="submit" disabled={loading} className={submitClass}>
                      <span>{loading ? 'Checking Passcode…' : 'Sign In'}</span>
                      {!loading && <ArrowRight className="w-5 h-5 stroke-[2.4]" />}
                    </button>
                  </form>
                )}
              </div>

              {/* Golden-orange diamond, top centre */}
              <div
                aria-hidden="true"
                className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 pointer-events-none"
              >
                <span className="block w-10 sm:w-14 h-px bg-gradient-to-l from-[#E9A23B] to-transparent" />
                <span className="ns-login-diamond block w-4 h-4 sm:w-[18px] sm:h-[18px] rotate-45 rounded-[3px]" />
                <span className="block w-10 sm:w-14 h-px bg-gradient-to-r from-[#E9A23B] to-transparent" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
