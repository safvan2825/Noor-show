import { HeritageIntro } from "./HeritageMap";
import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUp, MapPin, MicVocal, UsersRound } from 'lucide-react';
import { FourPointStar } from '../NoorBrand.tsx';

gsap.registerPlugin(ScrollTrigger);

// Target: 30 December 2026, 7:00 AM Asia/Kolkata (IST = UTC+05:30)
const TARGET_IST_MS = Date.parse('2026-12-30T07:00:00+05:30');

// Supplied official public resource URLs (preserved verbatim with fragments)
export const PUBLIC_RESOURCE_LINKS = {
  maps: 'https://maps.app.goo.gl/cJPZCEWQm8Dvfs5QA',
  scoreboard: 'https://noorshow.festora.pro/#scoreboard',
  results: 'https://noorshow.festora.pro/?public#results',
  schedule: 'https://noorshow.festora.pro/#schedule',
  posters: 'https://noorshow.festora.pro/#posters',
  gallery: 'https://drive.google.com/drive/folders/1xrSk3LHe_Udma4RXQeBXcDFg_B4TSSrf',
  youtube: 'https://www.youtube.com/@noorulhudaonlive2722',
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
  onLoginClick: () => void;
  reducedMotion: boolean;
}

export const ShowcaseSections: React.FC<ShowcaseSectionsProps> = ({ reducedMotion, onLoginClick }) => {
  const statsRef = useRef<HTMLDListElement>(null);
  const [progress, setProgress] = useState(reducedMotion ? 1 : 0);
  const complete = progress === 1;
  useEffect(() => {
    if (complete || !statsRef.current) return;
    if (reducedMotion || !window.IntersectionObserver) {
      setProgress(1);
      return;
    }
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const count = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / 1650));
        setProgress(1 - (1 - t) ** 3);
        if (t < 1) frame = requestAnimationFrame(count);
      };
      frame = requestAnimationFrame(count);
    }, { threshold: 0.35 });
    observer.observe(statsRef.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [complete, reducedMotion]);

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
                    'radial-gradient(#662d91, transparent 69%)',
                }}
              />
              <img
                src="/assets/cinema/noor-official-logo.webp"
                alt="NOOR SHOW 26 — Rekindle the Legacy"
                loading="eager"
                decoding="async"
                draggable={false}
                className="relative z-10 rounded-[18px] bg-[#F8FAF9] px-[22px] py-4 w-[min(74vw,295px)] sm:w-[365px] lg:w-[420px] h-auto object-contain select-none"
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
                fill="#240e39ed" stroke="#edbf72" vectorEffect="non-scaling-stroke" />
              <path d="M12 130 Q12 95 114 89 C145 54 296 78 400 14 C504 78 655 54 686 89 Q788 95 788 130"
                fill="none" stroke="#d89950" strokeOpacity=".65" vectorEffect="non-scaling-stroke" />
            </svg>
            <svg aria-hidden="true" className="arch-star" viewBox="-25 -25 50 50" stroke="#efbd70" fill="none">
              {[0, 45].map(angle => (
                <rect key={angle} x="-16" y="-16" width="32" height="32" transform={`rotate(${angle})`} />
              ))}
              <path fill="#ffdc91" d="M0 -12 Q2 -2 12 0 Q2 2 0 12 Q-2 2 -12 0 Q-2 -2 0 -12Z" />
            </svg>
            <p className="text-[#faf7ff] [text-shadow:none]">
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
        <dl ref={statsRef} className="grid grid-cols-3 text-center" data-cinema-reveal>
          {[
            { label: 'Programs', total: 200, Icon: MicVocal },
            { label: 'Candidates', total: 300, Icon: UsersRound },
            { label: 'Venues', total: 10, Icon: MapPin },
          ].map(({ label, total, Icon }, index) => (
            <div key={label} className="relative flex flex-col items-center">
              <dt className="order-last mt-3 text-[clamp(0.625rem,2.7vw,0.875rem)] font-semibold uppercase tracking-[0.08em] sm:tracking-[0.2em] text-[#ffebcc]">
                {label}
              </dt>
              <dd className="flex flex-col items-center gap-3">
                <Icon aria-hidden="true" strokeWidth={1.4} className="size-6 sm:size-8 text-[#ffcf76]" />
                <span className="font-cinema-display text-[clamp(2rem,9vw,4.75rem)] font-bold leading-tight bg-gradient-to-b from-[#fff6d7] via-[#ffda88] to-[#efaa39] bg-clip-text text-transparent">
                  <span className="sr-only">{total}+</span>
                  <span aria-hidden="true">{Math.floor(total * progress)}+</span>
                </span>
              </dd>
              {index > 0 && (
                <span aria-hidden="true" className="absolute left-0 inset-y-0 w-px bg-gradient-to-b from-transparent via-[#ffcd76]/60 to-transparent" />
              )}
            </div>
          ))}
        </dl>
        <div className="stats-shore" aria-hidden="true" />
      </section>
      <HeritageIntro />

      {/* ================================================================
          SECTION 3 — LIVE COUNTDOWN (30 Dec 2026 · 7:00 AM IST)
          ================================================================ */}
      <section
        id="countdown"
        aria-labelledby="countdown-heading"
        className="relative py-20 sm:py-28 px-5 sm:px-8 overflow-hidden"
        style={{
          background:
            'radial-gradient(75% 65% at 50% 50%, rgba(102, 45, 145, 0.2) 0%, transparent 76%)',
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
                className="relative rounded-2xl border border-[#ad7dcc] bg-gradient-to-b from-[#662D91] to-[#341451] px-4 py-6 sm:py-8 shadow-[0_14px_34px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(253,185,19,0.16)] overflow-hidden"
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
          SECTION 4 — CINEMATIC CLOSING FOOTER
          ================================================================ */}
      <footer
        className="relative px-5 sm:px-8 overflow-hidden"
        style={{
          background:
            'linear-gradient(180deg, transparent, #24103799 84%, #100520)',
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

        <div className="closing-content">
          <div className="closing-crest">
            <FourPointStar color="#f4c981" className="size-4" />
          </div>
          <div className="closing-grid">
            <div className="closing-brand">
              <img src="/assets/cinema/emblem-gold.webp" alt="" width="40" height="54" loading="lazy" />
              <strong>NOOR SHOW 26</strong>
              <em>Rekindle the Legacy</em>
              <p>Noorul Huda Centre for Excellence<br />Madannoor, Karnataka</p>
            </div>
            <nav aria-label="Quick Links">
              <h3>Quick Links</h3>
              <a href="#hero">Home</a>
              <a href="#about">About</a>
              <a href="/heritage">Heritage Map</a>
              <a href="#countdown">Countdown</a>
            </nav>
            <nav aria-label="Connect With Us">
              <h3>Connect With Us</h3>
              <a href={PUBLIC_RESOURCE_LINKS.instagram}>Instagram</a>
              <a href={PUBLIC_RESOURCE_LINKS.youtube} target="_blank" rel="noopener noreferrer">Watch Live</a>
              <a href={PUBLIC_RESOURCE_LINKS.whatsapp}>WhatsApp</a>
              <a href={PUBLIC_RESOURCE_LINKS.whatsapp + '?text=Hello%2C%20I%20have%20a%20question%20about%20Noor%20Show%2026.'}>Contact Us</a>
              <a href={PUBLIC_RESOURCE_LINKS.maps}>Google Maps</a>
            </nav>
            <nav aria-label="Explore">
              <h3>Explore</h3>
              <a href={PUBLIC_RESOURCE_LINKS.schedule} target="_blank" rel="noopener noreferrer">Schedule</a>
              <a href={PUBLIC_RESOURCE_LINKS.posters} target="_blank" rel="noopener noreferrer">Download Poster</a>
              <a href={PUBLIC_RESOURCE_LINKS.gallery} target="_blank" rel="noopener noreferrer">Gallery</a>
              <a href={PUBLIC_RESOURCE_LINKS.results} target="_blank" rel="noopener noreferrer">Results</a>
              <a href="/tv">Live Scoreboard</a>
              <a href="/stage">Stage Volunteer</a>
              <button type="button" onClick={onLoginClick}>Sign In</button>
            </nav>
          </div>
          <div className="closing-credits">
            <span>© 2026 NOOR SHOW 26. All rights reserved.</span>
            <span>Organized by Noorul Huda Centre for Excellence</span>
            <a href="#hero">Back to top <ArrowUp size={16} /></a>
          </div>
        </div>
        <div className="closing-coast" aria-hidden="true">
          <svg viewBox="0 0 640 115" preserveAspectRatio="xMinYMax meet">
            <defs>
              <g id="coastal-tower">
                <path d="M0 105V36H-3V32H1V17Q-2 12 6 5Q14 12 11 17V32H15V36H12V105Z" />
                <path d="M6 6V0" stroke="currentColor" />
              </g>
            </defs>
            {[0, 190, 380].map(x => (
              <g key={x} transform={`translate(${x} 0)`}>
                <use href="#coastal-tower" x="12" y="10" />
                <path d="M0 115V83H48V70H59C49 43 86 44 107 18C128 44 165 43 155 70H166V83H190V115Z" />
                <path d="M107 10V22" stroke="currentColor" />
                {[50, 77, 104, 131, 158].map(left => (
                  <path key={left} transform={`translate(${left} 0)`} d="M-8 115V96Q-8 88 0 84Q8 88 8 96V115Z" fill="#401014" />
                ))}
              </g>
            ))}
          </svg>
          <div className="closing-beacon" />
          <div className="closing-surf" />
        </div>
      </footer>
    </div>
  );
};
