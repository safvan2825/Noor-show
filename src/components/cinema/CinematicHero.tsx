import React, { useEffect, useRef, useState } from 'react';
import { CrimsonAtmosphere } from './CrimsonAtmosphere.tsx';
import { OceanShaderCanvas, type LanternAnchorRef } from './OceanShaderCanvas.tsx';
import { LighthouseRig } from './LighthouseRig.tsx';
import { HeroOceanLayers } from './HeroOceanLayers.tsx';
import { HeroTitleLockup } from './HeroTitleLockup.tsx';

interface CinematicHeroProps {
  isMobile: boolean;
  reducedMotion: boolean;
  onLoginClick: () => void;
}

export const CinematicHero: React.FC<CinematicHeroProps> = ({
  isMobile,
  reducedMotion,
  onLoginClick,
}) => {
  const heroRef = useRef<HTMLElement | null>(null);
  const [heroVisible, setHeroVisible] = useState(true);
  const [pointerOffset, setPointerOffset] = useState({ x: 0, y: 0 });
  const [scrollProgress, setScrollProgress] = useState(0);
  const lanternAnchorRef = useRef<LanternAnchorRef>({
    x: isMobile ? 0.78 : 0.78,
    y: isMobile ? 0.66 : 0.68,
  });

  // Pause expensive WebGL & CSS animations when hero is scrolled out of view
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setHeroVisible(entry.isIntersecting);
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Scroll depth parallax within hero viewport
  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const h = window.innerHeight || 800;
        const p = Math.max(0, Math.min(1, window.scrollY / h));
        setScrollProgress(p);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  // Pointer 2.5D parallax on desktop devices
  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (isMobile || reducedMotion || e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setPointerOffset({ x: nx, y: ny });
  };

  const handlePointerLeave = () => {
    if (!isMobile) {
      setPointerOffset({ x: 0, y: 0 });
    }
  };

  return (
    <section
      id="hero"
      ref={heroRef}
      data-cinema-hero
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative w-full min-h-[540px] h-[71svh] max-h-[690px] sm:h-[86svh] sm:max-h-[860px] lg:h-[94svh] lg:min-h-[700px] lg:max-h-[960px] overflow-hidden bg-[#1D0406] flex flex-col justify-between ${
        !heroVisible ? 'ns-hero-paused' : ''
      }`}
    >
      {/* Layer 1: Deep Crimson Cloudscape & Atmospheric Fog */}
      <CrimsonAtmosphere isMobile={isMobile} pointerOffset={pointerOffset} />

      {/* Layer 2: WebGL Water Reflections, Volumetric Beam & Golden Particles */}
      <OceanShaderCanvas
        isVisible={heroVisible}
        isMobile={isMobile}
        reducedMotion={reducedMotion}
        lanternAnchorRef={lanternAnchorRef}
      />

      {/* Layer 3: Isolated 2.5D Lighthouse + Pulsing Lantern + Sweeping Beam */}
      <LighthouseRig
        isMobile={isMobile}
        pointerOffset={pointerOffset}
        scrollProgress={scrollProgress}
        lanternAnchorRef={lanternAnchorRef}
      />

      {/* Layer 4: Multi-speed Foreground & Background Ocean Waves + Botanical Foreground Depth */}
      <HeroOceanLayers isMobile={isMobile} pointerOffset={pointerOffset} />

      {/* Layer 5: Official Logo, Dimensional 3D Title & Compact Top-Right Menu */}
      <HeroTitleLockup
        reducedMotion={reducedMotion}
        onLoginClick={onLoginClick}
      />
    </section>
  );
};
