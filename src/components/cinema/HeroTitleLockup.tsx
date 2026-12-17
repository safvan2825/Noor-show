import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Calendar, LogIn, MapPin, Menu, X } from 'lucide-react';
import { FourPointStar } from '../NoorBrand.tsx';
import { PUBLIC_RESOURCE_LINKS } from './ShowcaseSections.tsx';

interface HeroTitleLockupProps {
  reducedMotion: boolean;
  onLoginClick: () => void;
}

const MENU_CLOSE_MS = 160;

export const HeroTitleLockup: React.FC<HeroTitleLockupProps> = ({
  reducedMotion,
  onLoginClick,
}) => {
  // Menu strictly starts closed on every mount / page load / refresh
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const openMenu = useCallback(() => {
    setMenuClosing(false);
    setMenuOpen(true);
  }, []);

  const closeMenu = useCallback(() => {
    if (!menuOpen) return;
    if (reducedMotion) {
      setMenuOpen(false);
      setMenuClosing(false);
      return;
    }
    setMenuClosing(true);
  }, [menuOpen, reducedMotion]);

  const toggleMenu = useCallback(() => {
    if (menuOpen && !menuClosing) {
      closeMenu();
    } else {
      openMenu();
    }
  }, [menuOpen, menuClosing, closeMenu, openMenu]);

  // Unmount panel cleanly after closing animation finishes
  useEffect(() => {
    if (!menuClosing) return;
    const timer = window.setTimeout(() => {
      setMenuOpen(false);
      setMenuClosing(false);
    }, MENU_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [menuClosing]);

  // Ensure back/forward browser cache navigation never leaves menu open
  useEffect(() => {
    const onPageShow = () => {
      setMenuOpen(false);
      setMenuClosing(false);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  // Close dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!menuOpen) return;

    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (menuContainerRef.current && target && !menuContainerRef.current.contains(target)) {
        closeMenu();
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu();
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
  }, [menuOpen, closeMenu]);

  const handleSignInSelect = () => {
    setMenuOpen(false);
    setMenuClosing(false);
    onLoginClick();
  };

  const handleExternalLinkClick = () => {
    setMenuOpen(false);
    setMenuClosing(false);
  };

  const isVisibleOpen = menuOpen && !menuClosing;

  return (
    <div className="relative z-[25] w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 pt-5 sm:pt-9 lg:pt-11 pb-4 sm:pb-8 flex-1 h-full flex flex-col justify-between">
      {/* Backdrop scrim rendered only while menu is open so clicks anywhere outside close it cleanly */}
      {menuOpen && (
        <div
          aria-hidden="true"
          onClick={closeMenu}
          className="fixed inset-0 z-30 bg-black/30"
        />
      )}

      {/* Top Row: Elevated z-40 stacking context so open menu always renders cleanly above the 3D title */}
      <div className="relative z-40 flex items-center justify-between gap-4">
        <div className="ns-hero-sub-in">
          <img
            src="/assets/cinema/emblem-gold.webp"
            alt="NOOR SHOW 26 Emblem"
            className="h-11 sm:h-13 w-auto object-contain drop-shadow-[0_6px_16px_rgba(253,185,19,0.35)] select-none"
            draggable={false}
          />
        </div>

        {/* Compact Top-Right Navigation Control */}
        <div ref={menuContainerRef} className="relative z-50">
          <button
            type="button"
            onClick={toggleMenu}
            aria-expanded={isVisibleOpen}
            aria-haspopup="menu"
            aria-label={isVisibleOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className={`min-h-[44px] min-w-[44px] w-11 h-11 rounded-full border flex items-center justify-center transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDB913] ${
              isVisibleOpen
                ? 'border-[#FDB913] bg-[#360A0F]/95 text-[#FDB913] shadow-[0_0_20px_rgba(253,185,19,0.28)]'
                : 'border-[#F5B041]/45 bg-[#1C0508]/65 hover:bg-[#2F090D]/85 hover:border-[#FDB913]/80 text-[#FFF7E2] shadow-[0_8px_22px_rgba(0,0,0,0.45)]'
            }`}
          >
            {isVisibleOpen ? (
              <X className="w-5 h-5 stroke-[2]" />
            ) : (
              <Menu className="w-5 h-5 stroke-[1.9]" />
            )}
          </button>

          {/* Conditionally mounted dropdown — strictly absent from DOM when closed */}
          {menuOpen && (
            <div
              role="menu"
              aria-label="Festival navigation menu"
              className={`absolute right-0 top-full mt-3 z-50 w-[min(calc(100vw-2rem),310px)] origin-top-right rounded-2xl border border-[#F5B041]/45 bg-gradient-to-b from-[#25070B] via-[#190407] to-[#100204] p-4 sm:p-5 shadow-[0_24px_60px_rgba(0,0,0,0.88),0_0_28px_rgba(253,185,19,0.16)] ${
                menuClosing ? 'ns-menu-drop-out' : 'ns-menu-drop-in'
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
                  onClick={handleSignInSelect}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#FDB913]/18 to-[#F58220]/10 border border-[#FDB913]/35 hover:border-[#FDB913] hover:from-[#FDB913]/28 hover:to-[#F58220]/18 text-[#FFF7E2] text-xs font-bold tracking-[0.18em] uppercase flex items-center justify-between transition-all"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <LogIn className="w-4 h-4 text-[#FDB913]" />
                    <span>Sign In</span>
                  </span>
                  <span className="text-[11px] text-[#FDB913]">Arena</span>
                </button>

                <a
                  href={PUBLIC_RESOURCE_LINKS.results}
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={handleExternalLinkClick}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl hover:bg-white/6 text-[#FBF1DD] hover:text-[#FDB913] text-xs font-semibold tracking-[0.18em] uppercase flex items-center justify-between transition-colors"
                >
                  <span>Results</span>
                  <ArrowUpRight className="w-4 h-4 text-[#FDB913]/85" />
                </a>

                <a
                  href={PUBLIC_RESOURCE_LINKS.schedule}
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={handleExternalLinkClick}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl hover:bg-white/6 text-[#FBF1DD] hover:text-[#FDB913] text-xs font-semibold tracking-[0.18em] uppercase flex items-center justify-between transition-colors"
                >
                  <span>Schedule</span>
                  <ArrowUpRight className="w-4 h-4 text-[#FDB913]/85" />
                </a>
              </div>

              {/* Event Date & Venue Info displayed cleanly inside the menu */}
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
          )}
        </div>
      </div>

      {/* Dimensional 3D Metallic-Gold Serif Hero Centerpiece: REKINDLE THE LEGACY
          Centered stacked italic lockup nestled right beneath the sweeping golden beam left of the lighthouse */}
      <div className="relative z-10 w-full max-w-[66vw] min-[400px]:max-w-[268px] sm:max-w-[470px] lg:max-w-[580px] mt-auto mb-[19svh] sm:my-auto sm:pt-[6vh] pl-1 sm:pl-2">
        <div className="ns-hero-title-in relative flex flex-col items-center text-center">
          {/* Warm atmospheric golden bloom behind lettering */}
          <div
            aria-hidden="true"
            className="absolute -inset-x-6 -inset-y-5 rounded-full opacity-55 blur-2xl pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 48% 50%, rgba(253, 185, 19, 0.34) 0%, rgba(168, 32, 14, 0.16) 55%, rgba(0,0,0,0) 78%)',
            }}
          />

          <div className="relative ns-gold-3d-wrap -skew-x-[7deg] select-none">
            {/* Multi-plane 3D bronze-gold extrusion stack projecting away from lighthouse beam */}
            {[
              { x: -2.8, y: 5.4, color: '#220802' },
              { x: -2.2, y: 4.3, color: '#3F1702' },
              { x: -1.7, y: 3.3, color: '#5F2A03' },
              { x: -1.2, y: 2.3, color: '#844205' },
              { x: -0.7, y: 1.4, color: '#AD6109' },
              { x: -0.3, y: 0.7, color: '#D88D18' },
            ].map((layer, idx) => (
              <span
                key={idx}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 font-cinema-display font-extrabold uppercase text-[clamp(1.62rem,6.5vw,2.2rem)] sm:text-[clamp(2.75rem,4.5vw,4.15rem)] leading-[1.06] tracking-[0.06em]"
                style={{
                  color: layer.color,
                  transform: `translate3d(${layer.x}px, ${layer.y}px, 0)`,
                }}
              >
                <span className="block">REKINDLE</span>
                <span className="block whitespace-nowrap">THE LEGACY</span>
              </span>
            ))}

            {/* Sculpted brushed metallic-gold front typography face */}
            <h1 className="relative z-10 font-cinema-display font-extrabold uppercase text-[clamp(1.62rem,6.5vw,2.2rem)] sm:text-[clamp(2.75rem,4.5vw,4.15rem)] leading-[1.06] tracking-[0.06em] ns-gold-3d-face">
              <span className="block">REKINDLE</span>
              <span className="block whitespace-nowrap">THE LEGACY</span>
            </h1>

            {/* Specular upper-right bevel glint catching warm light from the crystal lantern */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 font-cinema-display font-extrabold uppercase text-[clamp(1.62rem,6.5vw,2.2rem)] sm:text-[clamp(2.75rem,4.5vw,4.15rem)] leading-[1.06] tracking-[0.06em] ns-gold-3d-rim"
              style={{
                transform: 'translate3d(0.7px, -0.7px, 0)',
              }}
            >
              <span className="block">REKINDLE</span>
              <span className="block whitespace-nowrap">THE LEGACY</span>
            </span>
          </div>

          {/* Sweeping curved golden light swoosh & four-point star flare anchoring the lockup */}
          <svg
            aria-hidden="true"
            viewBox="0 0 320 34"
            fill="none"
            className="mt-1 sm:mt-2 w-[88%] max-w-[235px] sm:max-w-[360px] h-auto overflow-visible pointer-events-none"
          >
            <defs>
              <linearGradient id="nsHeroSwooshGrad" x1="6" y1="28" x2="294" y2="8" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#A65E07" stopOpacity="0.15" />
                <stop offset="28%" stopColor="#F59E0B" stopOpacity="0.88" />
                <stop offset="68%" stopColor="#FFE694" stopOpacity="1" />
                <stop offset="100%" stopColor="#FFF7D6" stopOpacity="0.98" />
              </linearGradient>
              <filter id="nsHeroSwooshGlow" x="-20%" y="-60%" width="140%" height="220%">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {/* Tapered curved swoosh crescent */}
            <path
              d="M14 29 C86 11, 184 5, 294 9.5 C208 12, 102 18, 14 29 Z"
              fill="url(#nsHeroSwooshGrad)"
              filter="url(#nsHeroSwooshGlow)"
            />
            {/* Terminal four-point golden star flare */}
            <path
              d="M294 1 L296.2 7.3 L303 9.5 L296.2 11.7 L294 18 L291.8 11.7 L285 9.5 L291.8 7.3 Z"
              fill="#FFF4C2"
              filter="url(#nsHeroSwooshGlow)"
            />
          </svg>
        </div>
      </div>

      {/* Compact spacer above bottom blend so ocean surf and logo flow seamlessly */}
      <div className="h-2 sm:h-4" aria-hidden="true" />
    </div>
  );
};
