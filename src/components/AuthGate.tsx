import {request} from '../stage/client';
import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Smartphone, Eye, EyeOff, User, Lock, X, ArrowRight } from 'lucide-react';
import { publicFetch, setStaffToken } from '../lib/api.ts';
import type { StaffUser } from '../types/quiz.ts';
import { CinematicHero } from './cinema/CinematicHero.tsx';
import { ShowcaseSections } from './cinema/ShowcaseSections.tsx';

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
  const [activate,setActivate] = useState(false);
  const [activation,setActivation] = useState('');
  useEffect(()=>{
    if(showLoginModal && activeTab==='admin'){
      request({op:'status'}).then(({setup})=>{
        setActivate(setup);
        if(setup)setAdminUsername('noorshow2026');
      }).catch(()=>{});
    }
  },[showLoginModal,activeTab]);
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [hasAdminAccount, setHasAdminAccount] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    let mq: MediaQueryList | null = null;
    const onMotionChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    if (typeof window.matchMedia === 'function') {
      mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      mq.addEventListener('change', onMotionChange);
    }
    return () => {
      mq?.removeEventListener('change', onMotionChange);
    };
  }, []);

  const openLoginModal = useCallback((preferredTab?: LoginRole) => {
    if (preferredTab) {
      setActiveTab(preferredTab);
    }
    setError(null);
    setLoginClosing(false);
    setShowLoginModal(true);
  }, []);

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

  // Lock background scrolling while open and close on Escape.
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
      sessionStorage.removeItem('stageAdmin');
      const verified = hasAdminAccount ? await request({op:'admin',username:adminUsername.trim(),password:adminPassword,activation}).catch(err=>{
        if(err.unconfigured||err.status===404) return null;
        throw err;
      }) : null;
      const data = (verified && import.meta.env.PROD && verified.staticHost ? verified : await publicFetch<{ token: string; user: StaffUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          username: adminUsername.trim(),
          password: adminPassword,
        }),
      }));
      if (verified) sessionStorage.setItem("stageAdmin",verified.token);
      if (!data?.token || !data?.user) {
        throw new Error('Authentication server did not return valid session credentials.');
      }
      setStaffToken(verified?.staticHost ? "adm.ns26_local_session_admin" : data.token);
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
    <div className="relative min-h-dvh bg-[#0C0507] text-[#FBF1DD] overflow-x-clip selection:bg-[#FDB913]/30 selection:text-white">
      {/* Focused 4-Section Public Homepage: 1. Hero + Compact Menu · 2. About · 3. Countdown · 4. Footer */}
      <main className="festival-page">
        <div className="festival-sky" aria-hidden="true" />
        <CinematicHero
          paused={reducedMotion}
          setPaused={setReducedMotion}
          onLoginClick={() => openLoginModal('admin')}
        />

        <ShowcaseSections reducedMotion={reducedMotion} onLoginClick={() => openLoginModal('admin')} />
      </main>

      {/* Preserved Sign-In Panel (Admin · Quizmaster · Candidate) */}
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
              <span className="ns-login-bracket ns-login-bracket--tl" aria-hidden="true" />
              <span className="ns-login-bracket ns-login-bracket--br" aria-hidden="true" />
              <span className="ns-login-cut-accent" aria-hidden="true" />

              <div className="ns-login-panel px-5 pt-8 pb-6 min-[400px]:px-7 sm:px-10 sm:pt-10 sm:pb-9">
                <button
                  type="button"
                  onClick={closeLoginModal}
                  className="absolute right-9 top-4 sm:right-12 sm:top-5 w-9 h-9 rounded-full flex items-center justify-center text-[#7A4A3A] hover:text-[#5E1018] hover:bg-[#EFDDBF]/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1F5A32]/40"
                  aria-label="Close sign in"
                >
                  <X className="w-5 h-5 stroke-[2.2]" />
                </button>

                <h2
                  id="ns-login-title"
                  className="text-[2rem] leading-none sm:text-[2.6rem] font-bold text-[#5E1018] tracking-[-0.01em] pr-12"
                >
                  Sign In
                </h2>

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
                          onClick={() => {
                            setActiveTab(tab.id);
                            setError(null);
                          }}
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

                <a href="/stage" className="block text-center font-bold mt-4 text-emerald-800">Stage Volunteer →</a>
                {error && (
                  <div
                    role="alert"
                    className="mt-5 p-3.5 rounded-[12px] bg-[#FBE3DC] border border-[#E9B7A9] text-xs sm:text-[13px] text-[#8A1C1C] font-medium"
                  >
                    {error}
                  </div>
                )}

                {activeTab === 'admin' && (
                  <form
                    onSubmit={handleAdminPasswordLogin}
                    className="mt-6 sm:mt-7 space-y-4 sm:space-y-5"
                  >
                    {activate && <div className="space-y-2">
                      <p className="text-sm text-stone-800">Activate your existing admin username. Enter your private activation code and choose a new password of at least 12 characters.</p>
                      <input type="password" autoComplete="off" value={activation} onChange={e=>setActivation(e.target.value)} placeholder="One-time activation code" required className={fieldClass}/>
                    </div>}
                    <div className="relative">
                      <User className={fieldIconClass} />
                      <input
                        type="text"
                        value={adminUsername} readOnly={activate}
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
                        placeholder={activate ? "New password" : "Password"} minLength={activate?12:undefined}
                        aria-label="Password"
                        autoComplete={activate?"new-password":"current-password"}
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
                      <span>{loading ? 'Signing in…' : activate ? 'Activate Admin' : 'Sign In'}</span>
                      {!loading && <ArrowRight className="w-5 h-5 stroke-[2.4]" />}
                    </button>
                  </form>
                )}

                {activeTab === 'quizmaster' && (
                  <form
                    onSubmit={handleQuizmasterLogin}
                    className="mt-6 sm:mt-7 space-y-4 sm:space-y-5"
                  >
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

                {activeTab === 'candidate' && (
                  <form
                    onSubmit={handleCandidateJoin}
                    className="mt-6 sm:mt-7 space-y-4 sm:space-y-5"
                  >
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
