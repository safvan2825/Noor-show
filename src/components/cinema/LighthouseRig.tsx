import React, { useEffect, useRef } from 'react';
import type { LanternAnchorRef } from './OceanShaderCanvas.tsx';

interface LighthouseRigProps {
  isMobile: boolean;
  pointerOffset: { x: number; y: number };
  scrollProgress: number;
  lanternAnchorRef: React.MutableRefObject<LanternAnchorRef>;
}

export const LighthouseRig: React.FC<LighthouseRigProps> = ({
  isMobile,
  pointerOffset,
  scrollProgress,
  lanternAnchorRef,
}) => {
  const heroContainerRef = useRef<HTMLDivElement | null>(null);
  const lanternCoreRef = useRef<HTMLDivElement | null>(null);

  const lighthouseSrc = isMobile
    ? '/assets/cinema/lighthouse-vines-mobile.webp'
    : '/assets/cinema/lighthouse-vines.webp';

  // Report live normalized screen coordinates of the lantern core to the WebGL shader
  useEffect(() => {
    const syncAnchor = () => {
      const core = lanternCoreRef.current;
      const parent = core?.closest('[data-cinema-hero]') as HTMLElement | null;
      if (!core || !parent) return;
      const cRect = core.getBoundingClientRect();
      const pRect = parent.getBoundingClientRect();
      if (pRect.width <= 0 || pRect.height <= 0) return;
      const cx = (cRect.left + cRect.width * 0.5 - pRect.left) / pRect.width;
      const cyFromTop = (cRect.top + cRect.height * 0.5 - pRect.top) / pRect.height;
      lanternAnchorRef.current = {
        x: Math.max(0.1, Math.min(0.95, cx)),
        y: Math.max(0.1, Math.min(0.95, 1.0 - cyFromTop)),
      };
    };
    syncAnchor();
    window.addEventListener('resize', syncAnchor);
    return () => window.removeEventListener('resize', syncAnchor);
  }, [isMobile, pointerOffset.x, pointerOffset.y, scrollProgress, lanternAnchorRef]);

  // Subtle 2.5D layered depth motion
  const tx = isMobile ? 0 : pointerOffset.x * 16;
  const ty = isMobile ? scrollProgress * 18 : pointerOffset.y * 10 + scrollProgress * 24;

  return (
    <div
      ref={heroContainerRef}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none z-[15] overflow-hidden"
    >
      {/* Anchored deep into bottom ocean waves so foreground surf overlaps stone base & leaves cleanly */}
      <div
        className="absolute bottom-[7.5%] sm:bottom-[3%] lg:bottom-[1.5%] right-[-8%] sm:right-[-1%] lg:right-[2%] xl:right-[4%] w-[min(78vw,48svh)] sm:w-[min(45vw,52svh)] lg:w-[min(35vw,56svh)] max-w-[330px] sm:max-w-[420px] lg:max-w-[510px] aspect-[1024/1536] transition-transform duration-300 ease-out"
        style={{
          transform: `translate3d(${tx}px, ${ty}px, 0)`,
        }}
      >
        {/* Warm aura behind the lighthouse crystal summit */}
        <div
          className="absolute left-[64.5%] top-[26%] w-[78%] aspect-square rounded-full ns-lantern-cycle"
          style={{
            background:
              'radial-gradient(circle, rgba(255, 224, 128, 0.56) 0%, rgba(253, 165, 24, 0.28) 36%, rgba(210, 70, 12, 0.06) 64%, rgba(0, 0, 0, 0) 76%)',
          }}
        />

        {/* Sweeping Golden Volumetric Beam anchored at exact crystal orb (right: 35.5%, top: 26%) */}
        <div
          className="absolute right-[35.5%] top-[26%] w-[210%] sm:w-[245%] lg:w-[270%] aspect-[2172/724] -translate-y-[56%] pointer-events-none"
        >
          <div
            className="w-full h-full ns-beam-sweep-rotate mix-blend-screen"
            style={{ transformOrigin: '96.5% 56%' }}
          >
            <img
              src="/assets/cinema/beam-clean.webp"
              alt=""
              className="w-full h-full object-contain object-right select-none opacity-95"
              draggable={false}
            />
          </div>
        </div>

        {/* Secondary warm soft beam veil pulsing in sync with the crystal lantern */}
        <div
          className="absolute right-[35.5%] top-[26%] w-[215%] sm:w-[245%] h-[36%] -translate-y-[56%] ns-beam-core-pulse mix-blend-screen"
          style={{
            background:
              'linear-gradient(256deg, rgba(255,232,145,0.6) 0%, rgba(250,168,38,0.24) 38%, rgba(240,96,24,0.04) 74%, rgba(0,0,0,0) 100%)',
            clipPath: 'polygon(97% 56%, 0% 8%, 0% 92%)',
            filter: 'blur(6px)',
          }}
        />

        {/* Supplied Isolated Lighthouse PNG with Vines & Crystal Lantern */}
        <img
          src={lighthouseSrc}
          alt="NOOR SHOW 26 Golden Crystal Lighthouse"
          className="relative z-10 w-full h-full object-contain object-bottom select-none"
          style={{
            filter: 'drop-shadow(-14px 20px 36px rgba(10, 2, 4, 0.72))',
          }}
          draggable={false}
        />

        {/* Pure optical crystal lantern flare (replaces bitmap flare box to prevent dark rectangular artifact) */}
        <div
          ref={lanternCoreRef}
          className="absolute z-20 left-[64.5%] top-[26%] w-[34%] aspect-square ns-lantern-cycle"
        >
          <div
            className="w-full h-full rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255, 255, 245, 0.96) 0%, rgba(255, 224, 118, 0.78) 22%, rgba(253, 158, 34, 0.3) 48%, rgba(0, 0, 0, 0) 72%)',
            }}
          />
          <svg
            viewBox="0 0 120 120"
            className="absolute inset-[-15%] w-[130%] h-[130%] pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="nsCrystalFlareCore" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                <stop offset="35%" stopColor="#FFE17D" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </radialGradient>
            </defs>
            {/* Horizontal & vertical crisp optical rays */}
            <path
              d="M60 4 L62 56 L116 60 L62 64 L60 116 L58 64 L4 60 L58 56 Z"
              fill="url(#nsCrystalFlareCore)"
            />
            <path
              d="M22 22 L59 57 L98 22 L63 60 L98 98 L59 63 L22 98 L57 60 Z"
              fill="url(#nsCrystalFlareCore)"
              opacity="0.65"
            />
          </svg>
        </div>
      </div>
    </div>
  );
};
