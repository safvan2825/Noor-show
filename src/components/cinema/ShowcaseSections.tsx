import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUpRight, MapPin, MicVocal, UsersRound } from 'lucide-react';
import { FourPointStar } from '../NoorBrand.tsx';

gsap.registerPlugin(ScrollTrigger);

// Target: 30 December 2026, 7:00 AM Asia/Kolkata (IST = UTC+05:30)
const TARGET_IST_MS = Date.parse('2026-12-30T07:00:00+05:30');

// Supplied official public resource URLs (preserved verbatim with fragments)
export const PUBLIC_RESOURCE_LINKS = {
  results: 'https://noorshow.festora.pro/?public#results',
  schedule: 'https://noorshow.festora.pro/#schedule',
  instagram: 'https://www.instagram.com/noorshow_nhce?knvt=MTFnbzM1cm9hZzZicQ==',
  whatsapp: 'https://wa.me/917994634340',
} as const;

interface CountdownState {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  ended: boolean;
}

function calculateCountdown(nowMs: number): CountdownState {
  const diff = TARGET_IST_MS - nowMs;
  if (diff <= 0 || Number.isNaN(diff)) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, ended: true };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, ended: false };
}

function padTwo(val: number): string {
  return String(val).padStart(2, '0');
}

const FOOTER_MOTES = [
  { left: '8%', bottom: '22%', size: 3, dur: '6.8s', delay: '0s' },
  { left: '16%', bottom: '36%', size: 2, dur: '8.2s', delay: '1.1s' },
  { left: '25%', bottom: '18%', size: 4, dur: '7.4s', delay: '2.3s' },
  { left: '36%', bottom: '30%', size: 2.5, dur: '9.0s', delay: '0.6s' },
  { left: '49%', bottom: '24%', size: 3.5, dur: '6.5s', delay: '1.8s' },
  { left: '62%', bottom: '34%', size: 2, dur: '7.9s', delay: '0.4s' },
  { left: '74%', bottom: '20%', size: 3, dur: '8.6s', delay: '2.7s' },
  { left: '85%', bottom: '38%', size: 2.5, dur: '7.1s', delay: '1.4s' },
  { left: '92%', bottom: '25%', size: 3, dur: '8.4s', delay: '0.9s' },
];

interface ShowcaseSectionsProps {
  reducedMotion: boolean;
}

export const ShowcaseSections: React.FC<ShowcaseSectionsProps> = ({ reducedMotion }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const aboutTextRef = useRef<HTMLDivElement | null>(null);
  const aboutAuraRef = useRef<HTMLDivElement | null>(null);

  const [countdown, setCountdown] = useState<CountdownState>(() =>
    calculateCountdown(Date.now()),
  );

  // Live 1-second ticker anchored strictly to 30 Dec 2026 07:00:00 IST (UTC+5:30)
  useEffect(() => {
    const tick = () => setCountdown(calculateCountdown(Date.now()));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Scroll-responsive progressive golden illumination on the About paragraphs
  useEffect(() => {
    const textEl = aboutTextRef.current;
    const auraEl = aboutAuraRef.current;
    if (!textEl) return;

    const applyIllumination = (p: number) => {
      // Crisp readable warm ivory rgb(184, 165, 134) -> Warm glowing gold rgb(255, 228, 146)
      const r = Math.round(184 + (255 - 184) * p);
      const g = Math.round(165 + (228 - 165) * p);
      const b = Math.round(134 + (146 - 134) * p);
      textEl.style.color = `rgb(${r}, ${g}, ${b})`;

      const blurOuter = (26 * p).toFixed(1);
      const blurInner = (10 * p).toFixed(1);
      const alphaOuter = (0.42 * p).toFixed(3);
      const alphaInner = (0.26 * p).toFixed(3);
      textEl.style.textShadow =
        p > 0.02
          ? `0 0 ${blurOuter}px rgba(253, 185, 19, ${alphaOuter}), 0 0 ${blurInner}px rgba(255, 234, 175, ${alphaInner})`
          : 'none';

      if (auraEl) {
        auraEl.style.opacity = (0.04 + 0.28 * p).toFixed(3);
      }
    };

    if (reducedMotion) {
      applyIllumination(0.88);
      return;
    }

    let rafId = 0;
    const updateOnScroll = () => {
      rafId = 0;
      const rect = textEl.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const elCenter = rect.top + rect.height * 0.5;
      const vpCenter = vh * 0.5;
      const span = vh * 0.56;
      const dist = Math.abs(elCenter - vpCenter) / span;
      const linear = Math.max(0, Math.min(1, 1 - dist));
      // Smoothstep curve for gentle progressive brightening & dimming
      const p = linear * linear * (3 - 2 * linear);
      applyIllumination(p);
    };

    const scheduleUpdate = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateOnScroll);
      }
    };

    updateOnScroll();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  // Subtle entrance reveal for Countdown numerals
  useEffect(() => {
    if (reducedMotion || !containerRef.current) return;
    const ctx = gsap.context(() => {
      const revealBlocks = gsap.utils.toArray<HTMLElement>('[data-cinema-reveal]');
      revealBlocks.forEach((el) => {
        gsap.fromTo(
          el,
          { opacity: 0.1, y: 20 },
          {
            opacity: 1,
            y: 0,
            duration: 0.85,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: el,
              start: 'top 86%',
              once: true,
            },
          },
        );
      });
    }, containerRef);
    return () => ctx.revert();
  }, [reducedMotion]);

  const countdownUnits = [
    { label: 'Days', value: padTwo(countdown.days) },
    { label: 'Hours', value: padTwo(countdown.hours) },
    { label: 'Minutes', value: padTwo(countdown.minutes) },
    { label: 'Seconds', value: padTwo(countdown.seconds) },
  ];

  return (
    <div
      ref={containerRef}
      className="relative z-20 text-[#FBF1DD] font-cinema-body overflow-x-clip"
    >
      {/* ================================================================
          CONTINUOUS BURGUNDY CANVAS — OFFICIAL LOGO + ABOUT SECTION
          ================================================================ */}
      <div className="relative">
        {/* ================================================================
            SECTION 1.5 — OFFICIAL NOOR SHOW 26 LOGO (Before About)
            ================================================================ */}
        <section
          id="official-logo"
          aria-label="NOOR SHOW 26 Official Logo"
          className="relative pt-8 sm:pt-12 lg:pt-14 pb-6 sm:pb-8 px-6 sm:px-8"
        >
          <div
            data-cinema-reveal
            className="relative z-10 max-w-3xl mx-auto flex flex-col items-center text-center"
          >
            {/* Logo stage with subtle radial golden ambient light (no box, no card, no filter on logo) */}
            <div className="relative inline-flex items-center justify-center py-2 sm:py-3">
              <div
                aria-hidden="true"
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[142%] h-[195%] rounded-full pointer-events-none blur-2xl"
                style={{
                  background:
                    'radial-gradient(ellipse at center, rgba(255, 224, 140, 0.72) 0%, rgba(245, 176, 65, 0.44) 38%, rgba(145, 24, 24, 0.14) 66%, rgba(22, 4, 7, 0) 88%)',
                }}
              />
              <img
                src="/assets/cinema/noor-official-logo.webp"
                alt="NOOR SHOW 26 — Rekindle the Legacy"
                loading="eager"
                decoding="async"
                draggable={false}
                className="relative z-10 w-[min(74vw,295px)] sm:w-[365px] lg:w-[420px] h-auto object-contain select-none"
              />
            </div>

            {/* Thin antique-gold divider with small glowing golden 4-point star motif */}
            <div
              aria-hidden="true"
              className="mt-5 sm:mt-7 flex items-center justify-center gap-3.5 sm:gap-4 w-full max-w-[290px] sm:max-w-[440px]"
            >
              <span className="flex-1 h-px bg-gradient-to-r from-transparent via-[#FDB913]/50 to-[#FDB913]/85" />
              <span className="relative inline-flex items-center justify-center">
                <span
                  className="absolute inset-0 rounded-full blur-md bg-[#FDB913]/55 scale-150"
                  aria-hidden="true"
                />
                <FourPointStar
                  className="relative w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 drop-shadow-[0_0_8px_rgba(253,185,19,0.9)]"
                  color="#FFE599"
                />
              </span>
              <span className="flex-1 h-px bg-gradient-to-l from-transparent via-[#FDB913]/50 to-[#FDB913]/85" />
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 2 — ABOUT (Centered Paragraphs · Scroll-Responsive Golden Glow)
            ================================================================ */}
        <section
          id="about"
          aria-label="About Noor Show 2026"
          className="relative pt-3 sm:pt-5 lg:pt-6 pb-20 sm:pb-28 px-5 sm:px-8"
        >
          {/* Scroll-modulated warm amber aura behind text */}
          <div
            ref={aboutAuraRef}
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[82vw] max-w-[740px] h-72 rounded-full pointer-events-none blur-3xl transition-opacity duration-150"
            style={{
              opacity: 0.08,
              background:
                'radial-gradient(circle, rgba(253, 185, 19, 0.42) 0%, rgba(168, 36, 16, 0.16) 55%, rgba(0,0,0,0) 78%)',
            }}
          />

          <div
            ref={aboutTextRef}
            className="relative z-10 about-arch mx-auto text-center text-[16px] sm:text-[18.5px] lg:text-[20px] leading-[1.86] font-normal tracking-[0.005em] transition-[color,text-shadow] duration-150"
            style={{ color: 'rgb(184, 165, 134)' }}
          >
            <svg aria-hidden="true" viewBox="0 0 800 130" preserveAspectRatio="none" className="arch-crown">
              <path d="M1 130 Q1 85 106 80 C135 45 291 68 400 3 C509 68 665 45 694 80 Q799 85 799 130"
                fill="#24040bd9" stroke="#edbf72" vectorEffect="non-scaling-stroke" />
              <path d="M12 130 Q12 95 114 89 C145 54 296 78 400 14 C504 78 655 54 686 89 Q788 95 788 130"
                fill="none" stroke="#d89950" strokeOpacity=".65" vectorEffect="non-scaling-stroke" />
            </svg>
            <svg aria-hidden="true" className="arch-star" viewBox="-25 -25 50 50" stroke="#efbd70" fill="none">
              {[0, 45].map(angle => (
                <rect key={angle} x="-16" y="-16" width="32" height="32" transform={`rotate(${angle})`} />
              ))}
              <path fill="#ffdc91" d="M0 -12 Q2 -2 12 0 Q2 2 0 12 Q-2 2 -12 0 Q-2 -2 0 -12Z" />
            </svg>
            <p>
              Under the theme “Rekindle the Legacy,” Noor Show 2026 draws inspiration from
              Karnataka’s rich educational heritage. It invites students to carry that tradition of
              learning forward through the stories they tell, the questions they ask and the work
              they create together.
            </p>
          </div>

          {/* Delicate glowing golden wave horizon transitioning smoothly from About to Countdown */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 pointer-events-none leading-none"
          >
            <svg
              viewBox="0 0 1440 48"
              preserveAspectRatio="none"
              className="w-full h-7 sm:h-10 block"
            >
              <defs>
                <linearGradient id="nsAboutWaveGold" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="rgba(253,185,19,0)" />
                  <stop offset="28%" stopColor="rgba(253,185,19,0.52)" />
                  <stop offset="50%" stopColor="rgba(255,238,176,0.9)" />
                  <stop offset="72%" stopColor="rgba(253,185,19,0.52)" />
                  <stop offset="100%" stopColor="rgba(253,185,19,0)" />
                </linearGradient>
              </defs>
              <path
                d="M0,36 C280,14 540,42 820,26 C1080,12 1280,32 1440,22"
                fill="none"
                stroke="url(#nsAboutWaveGold)"
                strokeWidth="1.4"
              />
            </svg>
          </div>
        </section>
      </div>

      <section aria-label="Festival at a glance" className="relative mx-auto max-w-5xl px-2 pt-12 sm:pt-16">
        <dl className="grid grid-cols-3 text-center" data-cinema-reveal>
          {[
            { label: 'Programs', total: '200+', Icon: MicVocal },
            { label: 'Candidates', total: '300+', Icon: UsersRound },
            { label: 'Venues', total: '10+', Icon: MapPin },
          ].map(({ label, total, Icon }, index) => (
            <div key={label} className="relative flex flex-col items-center">
              <dt className="order-last mt-3 text-[clamp(0.625rem,2.7vw,0.875rem)] font-semibold uppercase tracking-[0.08em] sm:tracking-[0.2em] text-[#ffebcc]">
                {label}
              </dt>
              <dd className="flex flex-col items-center gap-3">
                <Icon aria-hidden="true" strokeWidth={1.4} className="size-6 sm:size-8 text-[#ffcf76]" />
                <span className="font-cinema-display text-[clamp(2rem,9vw,4.75rem)] font-bold leading-tight bg-gradient-to-b from-[#fff6d7] via-[#ffda88] to-[#efaa39] bg-clip-text text-transparent">
                  {total}
                </span>
              </dd>
              {index > 0 && (
                <span aria-hidden="true" className="absolute left-0 inset-y-0 w-px bg-gradient-to-b from-transparent via-[#ffcd76]/60 to-transparent" />
              )}
            </div>
          ))}
        </dl>
      </section>

      {/* ================================================================
          SECTION 3 — LIVE COUNTDOWN (30 Dec 2026 · 7:00 AM IST)
          ================================================================ */}
      <section
        id="countdown"
        aria-labelledby="countdown-heading"
        className="relative py-20 sm:py-28 px-5 sm:px-8 overflow-hidden"
        style={{
          background:
            'radial-gradient(75% 65% at 50% 50%, rgba(116, 15, 19, 0.34) 0%, transparent 76%)',
        }}
      >
        <div
          aria-hidden="true"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[78vw] max-w-[680px] h-64 rounded-full pointer-events-none blur-3xl opacity-35"
          style={{
            background:
              'radial-gradient(circle, rgba(253, 185, 19, 0.35) 0%, rgba(160, 28, 12, 0.16) 55%, rgba(0,0,0,0) 75%)',
          }}
        />

        <div
          data-cinema-reveal
          className="relative z-10 max-w-4xl mx-auto text-center space-y-8 sm:space-y-10"
        >
          <div className="space-y-3">
            <div className="inline-flex items-center justify-center gap-2.5 text-[11px] sm:text-xs font-semibold tracking-[0.28em] uppercase text-[#FCE3A6]">
              <FourPointStar className="w-3.5 h-3.5 shrink-0" color="#FDB913" />
              <h2
                id="countdown-heading"
                className="font-cinema-display text-sm sm:text-base font-bold tracking-[0.28em] text-[#FCE3A6]"
              >
                THE LEGACY BEGINS IN
              </h2>
              <FourPointStar className="w-3.5 h-3.5 shrink-0" color="#FDB913" />
            </div>
            <p className="text-xs sm:text-[13px] tracking-[0.14em] uppercase text-[#CBB89D]">
              30 December 2026 · 7:00 AM IST
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-5 max-w-3xl mx-auto">
            {countdownUnits.map((unit) => (
              <div
                key={unit.label}
                className="relative rounded-2xl border border-[#F5B041]/30 bg-gradient-to-b from-[#23070C]/90 to-[#110306]/95 px-4 py-6 sm:py-8 shadow-[0_14px_34px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(253,185,19,0.16)] overflow-hidden"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#FDB913]/65 to-transparent"
                />
                <div
                  className="font-cinema-display text-4xl min-[400px]:text-5xl sm:text-6xl font-bold tabular-nums leading-none tracking-tight text-transparent bg-clip-text"
                  style={{
                    backgroundImage:
                      'linear-gradient(180deg, #FFF5CF 0%, #FDB913 55%, #D97706 100%)',
                    filter: 'drop-shadow(0 0 18px rgba(253, 185, 19, 0.34))',
                  }}
                >
                  {unit.value}
                </div>
                <p className="mt-3 text-[11px] sm:text-xs font-semibold tracking-[0.24em] uppercase text-[#E6D6BC]/90">
                  {unit.label}
                </p>
              </div>
            ))}
          </div>

          {countdown.ended && (
            <div
              role="status"
              aria-live="polite"
              className="pt-2 font-cinema-display text-xl sm:text-3xl font-bold tracking-[0.18em] text-[#FDB913] drop-shadow-[0_0_20px_rgba(253,185,19,0.45)]"
            >
              THE LEGACY BEGINS
            </div>
          )}
        </div>
      </section>

      {/* ================================================================
          SECTION 4 — CINEMATIC CLOSING FOOTER (Social Icons Only)
          ================================================================ */}
      <footer
        className="relative pt-20 sm:pt-24 pb-20 sm:pb-24 px-5 sm:px-8 overflow-hidden"
        style={{
          background:
            'linear-gradient(180deg, transparent, #14030699 84%, #0B0204)',
        }}
      >
        {/* Atmospheric radial horizon glow */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(68% 60% at 50% 15%, rgba(253, 185, 19, 0.14) 0%, rgba(145, 22, 22, 0.18) 45%, rgba(11, 2, 4, 0) 80%)',
          }}
        />

        {/* Delicate floating golden particles */}
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
          {FOOTER_MOTES.map((mote, i) => (
            <span
              key={i}
              className="ns-footer-mote absolute rounded-full bg-[#FDB913]"
              style={
                {
                  left: mote.left,
                  bottom: mote.bottom,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  boxShadow: '0 0 10px rgba(253, 185, 19, 0.85)',
                  '--mote-dur': mote.dur,
                  '--mote-delay': mote.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Fine antique-gold top crest line */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 flex items-center justify-center"
        >
          <span className="h-px w-full bg-gradient-to-r from-transparent via-[#FDB913]/45 to-transparent" />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto">
          <div className="flex flex-col items-center text-center space-y-6 sm:space-y-7">
            {/* Official NOOR SHOW 26 Logo + Tagline + Institution Name */}
            <div className="flex flex-col items-center space-y-3">
              <img
                src="/assets/cinema/emblem-gold.webp"
                alt="NOOR SHOW 26 Official Logo"
                loading="lazy"
                className="h-16 sm:h-20 w-auto object-contain drop-shadow-[0_10px_24px_rgba(253,185,19,0.28)] select-none"
                draggable={false}
              />
              <div className="space-y-1.5">
                <p className="font-cinema-display text-lg sm:text-xl font-bold tracking-[0.2em] text-[#FFF7E2]">
                  NOOR SHOW 26
                </p>
                <p className="text-xs sm:text-sm font-medium tracking-[0.24em] uppercase text-[#FDB913]">
                  REKINDLE THE LEGACY
                </p>
                <p className="text-xs sm:text-sm text-[#E6D6BC]/90 pt-0.5">
                  Noorul Huda Centre for Excellence, Madannoor.
                </p>
              </div>
            </div>

            {/* Golden Diamond Divider */}
            <div
              aria-hidden="true"
              className="flex items-center justify-center gap-3 w-full max-w-xs"
            >
              <span className="flex-1 h-px bg-gradient-to-r from-transparent to-[#F5B041]/45" />
              <FourPointStar className="w-3 h-3 shrink-0" color="#FDB913" />
              <span className="flex-1 h-px bg-gradient-to-l from-transparent to-[#F5B041]/45" />
            </div>

            {/* RESULTS & SCHEDULE Links (Exact supplied URLs, open in new tab) */}
            <nav
              aria-label="Official Festival Links"
              className="flex flex-wrap items-center justify-center gap-4 sm:gap-8"
            >
              <a
                href={PUBLIC_RESOURCE_LINKS.results}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-6 py-2.5 rounded-full border border-[#F5B041]/45 bg-[#2A090D]/70 hover:bg-[#3F0E13] hover:border-[#FDB913] text-[#FFF7E2] hover:text-[#FDB913] text-xs sm:text-sm font-semibold tracking-[0.2em] uppercase inline-flex items-center gap-2 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDB913]"
              >
                <span>RESULTS</span>
                <ArrowUpRight className="w-4 h-4 text-[#FDB913] shrink-0" />
              </a>

              <a
                href={PUBLIC_RESOURCE_LINKS.schedule}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-6 py-2.5 rounded-full border border-[#F5B041]/45 bg-[#2A090D]/70 hover:bg-[#3F0E13] hover:border-[#FDB913] text-[#FFF7E2] hover:text-[#FDB913] text-xs sm:text-sm font-semibold tracking-[0.2em] uppercase inline-flex items-center gap-2 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDB913]"
              >
                <span>SCHEDULE</span>
                <ArrowUpRight className="w-4 h-4 text-[#FDB913] shrink-0" />
              </a>
            </nav>

            {/* Social Media Icons ONLY (No usernames, phone numbers, or labels) */}
            <div className="flex items-center justify-center gap-4 pt-1">
              <a
                href={PUBLIC_RESOURCE_LINKS.instagram}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                title="Instagram"
                className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-full border border-[#F5B041]/35 bg-[#24070B]/75 hover:bg-[#3B0C13] hover:border-[#FDB913] hover:scale-105 active:scale-95 text-[#FBF1DD] hover:text-[#FDB913] shadow-[0_6px_18px_rgba(0,0,0,0.45)] inline-flex items-center justify-center transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDB913]"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-[18px] h-[18px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
                  <circle cx="12" cy="12" r="4.2" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                </svg>
              </a>

              <a
                href={PUBLIC_RESOURCE_LINKS.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp"
                title="WhatsApp"
                className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-full border border-[#F5B041]/35 bg-[#24070B]/75 hover:bg-[#3B0C13] hover:border-[#FDB913] hover:scale-105 active:scale-95 text-[#FBF1DD] hover:text-[#FDB913] shadow-[0_6px_18px_rgba(0,0,0,0.45)] inline-flex items-center justify-center transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDB913]"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-[19px] h-[19px]"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12.03 2C6.51 2 2.02 6.48 2.02 12c0 1.85.5 3.65 1.46 5.23L2 22l4.9-1.43A9.96 9.96 0 0 0 12.03 22c5.52 0 10-4.48 10-10S17.55 2 12.03 2Zm5.82 14.12c-.24.68-1.42 1.3-1.97 1.38-.52.08-1.19.11-1.92-.12-.45-.14-1.02-.34-1.76-.66-3.09-1.34-5.1-4.46-5.26-4.67-.15-.21-1.26-1.67-1.26-3.19 0-1.52.8-2.27 1.08-2.58.29-.31.63-.39.84-.39.21 0 .42 0 .6.01.19.01.45-.07.7.54.26.63.89 2.18.97 2.34.08.16.13.34.02.55-.1.21-.15.34-.31.53-.15.18-.32.41-.46.55-.15.15-.31.32-.13.63.18.31.8 1.32 1.72 2.14 1.18 1.05 2.18 1.38 2.49 1.53.31.16.49.13.67-.08.18-.21.78-.91.99-1.22.21-.31.42-.26.7-.15.29.1 1.82.86 2.13 1.01.31.16.52.23.59.36.08.13.08.76-.16 1.44Z" />
                </svg>
              </a>
            </div>

            {/* Copyright Line */}
            <p className="text-[11px] sm:text-xs text-[#CBB89D]/80 tracking-wide pt-2">
              © 2026 NOOR SHOW 26. All rights reserved.
            </p>
          </div>
        </div>

        {/* Refined curved architectural / wave visual at bottom edge */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 pointer-events-none leading-none"
        >
          <svg
            viewBox="0 0 1440 96"
            preserveAspectRatio="none"
            className="w-full h-10 sm:h-14 block"
          >
            <path
              d="M0,62 C260,18 480,12 720,44 C960,76 1190,68 1440,26 L1440,96 L0,96 Z"
              fill="#060102"
              fillOpacity="0.9"
            />
            <path
              d="M0,62 C260,18 480,12 720,44 C960,76 1190,68 1440,26"
              fill="none"
              stroke="url(#nsFooterWaveGold)"
              strokeWidth="1.5"
            />
            <defs>
              <linearGradient id="nsFooterWaveGold" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(253,185,19,0)" />
                <stop offset="30%" stopColor="rgba(253,185,19,0.55)" />
                <stop offset="50%" stopColor="rgba(255,243,196,0.85)" />
                <stop offset="70%" stopColor="rgba(253,185,19,0.55)" />
                <stop offset="100%" stopColor="rgba(253,185,19,0)" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      </footer>
    </div>
  );
};
