import React from 'react';

interface HeroOceanLayersProps {
  isMobile: boolean;
  pointerOffset: { x: number; y: number };
}

export const HeroOceanLayers: React.FC<HeroOceanLayersProps> = ({
  isMobile,
  pointerOffset,
}) => {
  const fgSrc = isMobile
    ? '/assets/cinema/ocean-fg-mobile.webp'
    : '/assets/cinema/ocean-fg.webp';

  return (
    /* Keep wrapper full-hero with z-auto so child layers interleave naturally behind (z-13) and in front of (z-18) the lighthouse (z-15) without clipping boxes */
    <div
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none overflow-hidden"
    >
      {/* Continuous atmospheric mist transitioning seamlessly from crimson sky into deep sea without any horizontal cutoff */}
      <div
        className="absolute inset-x-0 bottom-0 h-[48%] z-[13]"
        style={{
          background:
            'linear-gradient(180deg, rgba(12, 4, 7, 0) 0%, rgba(8, 16, 28, 0.42) 38%, rgba(3, 22, 36, 0.82) 72%, rgba(2, 12, 20, 0.96) 100%)',
        }}
      />

      {/* Layer 1: Background calm rolling ocean swell (behind lighthouse z-15) */}
      <div
        className="absolute inset-x-[-6%] bottom-[8%] sm:bottom-[8%] h-[31%] sm:h-[27%] lg:h-[26%] min-h-[160px] z-[14] transition-transform duration-300 ease-out"
        style={{
          transform: isMobile
            ? 'none'
            : `translate3d(${pointerOffset.x * -6}px, ${pointerOffset.y * -4}px, 0)`,
        }}
      >
        <img
          src="/assets/cinema/ocean-bg.webp"
          alt=""
          className="w-full h-full object-cover object-bottom ns-ocean-swell-back select-none opacity-95"
          draggable={false}
        />
      </div>

      {/* Golden water spray mist & sparkles lapping around lighthouse base */}
      <div className="absolute right-[2%] bottom-[10%] w-[44%] sm:w-[34%] max-w-[400px] z-[16] mix-blend-screen opacity-60">
        <img
          src="/assets/cinema/gold-spray.webp"
          alt=""
          className="w-full h-auto object-contain ns-ocean-swell-back select-none"
          draggable={false}
        />
      </div>

      {/* Layer 2: Foreground curling surf waves (overlaps lower lighthouse & rocks naturally at z-18) */}
      <div
        className="absolute inset-x-[-6%] -bottom-[1.5%] h-[36%] sm:h-[31%] lg:h-[29%] min-h-[185px] z-[18] transition-transform duration-300 ease-out"
        style={{
          transform: isMobile
            ? 'none'
            : `translate3d(${pointerOffset.x * 14}px, ${pointerOffset.y * 8}px, 0)`,
        }}
      >
        <img
          src={fgSrc}
          alt=""
          className="w-full h-full object-cover object-bottom ns-ocean-swell-front select-none"
          draggable={false}
        />
      </div>

      {/* Foreground out-of-focus botanical leaves framing bottom corners */}
      <img
        src="/assets/cinema/hibiscus-branch.webp"
        alt=""
        className="hidden sm:block absolute -left-16 -bottom-16 w-72 lg:w-96 h-auto opacity-75 blur-[2.5px] z-[19] rotate-[14deg] ns-leaf-sway select-none"
        draggable={false}
      />
      <img
        src="/assets/cinema/vine-tendril.webp"
        alt=""
        className="hidden sm:block absolute -right-14 -bottom-24 w-56 lg:w-72 h-auto opacity-70 blur-[2.5px] z-[19] -rotate-[22deg] ns-leaf-sway select-none"
        draggable={false}
      />

      {/* Seamless atmospheric fade melting ocean surf directly into deep maroon logo backdrop (#160407) */}
      <div
        className="absolute inset-x-0 bottom-0 h-[16%] sm:h-[14%] z-[20]"
        style={{
          background:
            'linear-gradient(180deg, rgba(2, 18, 30, 0) 0%, rgba(11, 10, 18, 0.52) 48%, rgba(22, 4, 7, 0.92) 84%, #160407 100%)',
        }}
      />
    </div>
  );
};
