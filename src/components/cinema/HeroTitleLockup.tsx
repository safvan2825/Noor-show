import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Calendar, LogIn, MapPin, Menu, X } from 'lucide-react';
import { FourPointStar } from '../NoorBrand.tsx';
import { PUBLIC_RESOURCE_LINKS } from './ShowcaseSections.tsx';

interface HeroTitleLockupProps {
  reducedMotion: boolean;
  onLoginClick: () => void;
}

export const HeroTitleLockup: React.FC<HeroTitleLockupProps> = ({
  reducedMotion,
  onLoginClick,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Close dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!menuOpen) return;

    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (menuContainerRef.current && target && !menuContainerRef.current.contains(target)) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const handleSignInSelect = () => {
    setMenuOpen(false);
    onLoginClick();
  };

  return (
    <div className="relative z-[25] w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 pt-6 sm:pt-10 lg:pt-12 pb-10 sm:pb-12 flex flex-col justify-between min-h-[100svh]">
      {/* Top Row: Official NOOR SHOW 26 Logo (Left) + Compact Dropdown Menu Control (Right) */}
      <div className="ns-hero-sub-in relative flex items-center justify-between gap-4">
        <img
          src="/assets/cinema/emblem-gold.webp"
          alt="NOOR SHOW 26 Official Logo"
          className="h-11 sm:h-13 w-auto object-contain drop-shadow-[0_6px_16px_rgba(253,185,19,0.35)] select-none"
          draggable={false}
        />

        {/* Compact Top-Right Navigation Control */}
        <div ref={menuContainerRef} className="relative z-40">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className={`min-h-[44px] min-w-[44px] w-11 h-11 rounded-full border flex items-center justify-center transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDB913] ${
              menuOpen
                ? 'border-[#FDB913] bg-[#360A0F]/90 text-[#FDB913] shadow-[0_0_20px_rgba(253,185,19,0.28)]'
                : 'border-[#F5B041]/45 bg-[#1C0508]/65 hover:bg-[#2F090D]/85 hover:border-[#FDB913]/80 text-[#FFF7E2] shadow-[0_8px_22px_rgba(0,0,0,0.45)]'
            }`}
          >
            {menuOpen ? (
              <X className="w-5 h-5 stroke-[2]" />
            ) : (
              <Menu className="w-5 h-5 stroke-[1.9]" />
            )}
          </button>

          {/* Animated Premium Dropdown Menu */}
          <div
            role="menu"
            aria-hidden={!menuOpen}
            className={`absolute right-0 top-full mt-3 w-[min(calc(100vw-2rem),310px)] origin-top-right rounded-2xl border border-[#F5B041]/40 bg-gradient-to-b from-[#25070B]/98 via-[#190407]/98 to-[#100204]/98 p-4 sm:p-5 shadow-[0_24px_60px_rgba(0,0,0,0.82),0_0_28px_rgba(253,185,19,0.14)] ${
              reducedMotion ? '' : 'transition-all duration-200 ease-out'
            } ${
              menuOpen
                ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                : 'opacity-0 scale-95 -translate-y-2 pointer-events-none'
            }`}
          >
            {/* Subtle top gold star header */}
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-[#F5B041]/20">
              <div className="flex items-center gap-2">
                <FourPointStar className="w-3 h-3 shrink-0" color="#FDB913" />
                <span className="font-cinema-display text-[11px] font-bold tracking-[0.22em] text-[#FCE3A6]">
                  NOOR SHOW 26
                </span>
              </div>
            </div>

            {/* Menu Actions: 1. SIGN IN · 2. RESULTS · 3. SCHEDULE */}
            <div className="space-y-1 font-cinema-body">
              <button
                type="button"
                role="menuitem"
                tabIndex={menuOpen ? 0 : -1}
                onClick={handleSignInSelect}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#FDB913]/18 to-[#F58220]/10 border border-[#FDB913]/35 hover:border-[#FDB913] hover:from-[#FDB913]/28 hover:to-[#F58220]/18 text-[#FFF7E2] text-xs font-bold tracking-[0.18em] uppercase flex items-center justify-between transition-all"
              >
                <span className="inline-flex items-center gap-2.5">
                  <LogIn className="w-4 h-4 text-[#FDB913]" />
                  <span>SIGN IN</span>
                </span>
                <span className="text-[11px] text-[#FDB913]">Arena</span>
              </button>

              <a
                href={PUBLIC_RESOURCE_LINKS.results}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => setMenuOpen(false)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl hover:bg-white/6 text-[#FBF1DD] hover:text-[#FDB913] text-xs font-semibold tracking-[0.18em] uppercase flex items-center justify-between transition-colors"
              >
                <span>RESULTS</span>
                <ArrowUpRight className="w-4 h-4 text-[#FDB913]/85" />
              </a>

              <a
                href={PUBLIC_RESOURCE_LINKS.schedule}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => setMenuOpen(false)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl hover:bg-white/6 text-[#FBF1DD] hover:text-[#FDB913] text-xs font-semibold tracking-[0.18em] uppercase flex items-center justify-between transition-colors"
              >
                <span>SCHEDULE</span>
                <ArrowUpRight className="w-4 h-4 text-[#FDB913]/85" />
              </a>
            </div>

            {/* Event Date & Venue Info elegantly displayed inside the menu */}
            <div className="mt-3 pt-3.5 border-t border-[#F5B041]/20 space-y-2.5 font-cinema-body text-xs">
              <div className="flex items-center gap-2.5 text-[#FFF7E2]">
                <Calendar className="w-4 h-4 text-[#FDB913] shrink-0" />
                <span className="font-semibold tracking-wide tabular-nums">
                  30–31 December 2026
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-[#E6D6BC]/90">
                <MapPin className="w-4 h-4 text-[#FDB913] shrink-0 mt-0.5" />
                <span className="leading-snug">
                  Noorul Huda Centre for Excellence, Madannoor
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dimensional NOOR SHOW 26 Title Graphic + Rekindle the Legacy Theme Tagline */}
      <div className="w-full max-w-[330px] sm:max-w-[520px] lg:max-w-[600px] my-auto py-4">
        <div className="ns-hero-title-in relative">
          <div
            aria-hidden="true"
            className="absolute -inset-6 rounded-full opacity-45 blur-2xl pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(245, 166, 35, 0.42) 0%, rgba(160, 28, 12, 0.14) 55%, rgba(0,0,0,0) 75%)',
            }}
          />
          <div className="relative flex flex-col sm:block">
            <img
              src="/assets/cinema/title-3d.webp"
              alt="NOOR SHOW 26"
              className="w-[62vw] max-w-[260px] sm:w-[410px] sm:max-w-none lg:w-[475px] h-auto object-contain select-none"
              style={{
                filter: 'drop-shadow(0 18px 34px rgba(14, 2, 4, 0.72))',
              }}
              draggable={false}
            />
            {/* Subtle theme tagline integrated beside "26" */}
            <div className="mt-2.5 sm:mt-0 sm:absolute sm:left-[222px] lg:left-[262px] sm:bottom-[14px] lg:bottom-[20px]">
              <p className="font-cinema-display text-sm sm:text-base lg:text-lg font-semibold tracking-[0.18em] text-[#FFF7E2] leading-snug drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]">
                Rekindle
                <br />
                the Legacy
              </p>
              <span
                aria-hidden="true"
                className="block mt-2 w-20 h-[2.5px] rounded-full bg-gradient-to-r from-[#FDB913] via-[#F58220] to-transparent"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Balanced bottom breathing space above ocean horizon */}
      <div className="h-4 sm:h-6" aria-hidden="true" />
    </div>
  );
};
