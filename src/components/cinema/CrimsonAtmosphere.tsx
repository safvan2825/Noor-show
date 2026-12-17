import React from 'react';

interface CrimsonAtmosphereProps {
  isMobile: boolean;
  pointerOffset: { x: number; y: number };
}

export const CrimsonAtmosphere: React.FC<CrimsonAtmosphereProps> = ({
  isMobile,
  pointerOffset,
}) => {
  const cloudSrc = isMobile
    ? '/assets/cinema/clouds-crimson-mobile.webp'
    : '/assets/cinema/clouds-crimson.webp';

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-[1]">
      {/* Base continuous crimson-ruby nocturnal sky */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(115% 85% at 72% 30%, #8F1711 0%, #590909 44%, #280406 82%, #130305 100%)',
        }}
      />

      {/* Primary crimson cloudscape layer with gentle pointer parallax */}
      <div
        className="absolute -inset-6 transition-transform duration-300 ease-out"
        style={{
          transform: isMobile
            ? 'none'
            : `translate3d(${pointerOffset.x * -10}px, ${pointerOffset.y * -8}px, 0)`,
        }}
      >
        <img
          src={cloudSrc}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover object-[50%_40%] opacity-88 ns-cloud-drift-slow select-none"
          draggable={false}
        />
      </div>

      {/* Counter-drifting secondary atmospheric cloud layer */}
      <div className="absolute -inset-8 mix-blend-screen opacity-30">
        <img
          src={cloudSrc}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover object-top ns-cloud-drift-counter select-none scale-x-[-1]"
          draggable={false}
        />
      </div>

      {/* Golden ambient sky illumination behind lighthouse crystal */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(58% 48% at 78% 38%, rgba(245, 166, 35, 0.22) 0%, rgba(190, 58, 12, 0.1) 45%, rgba(0,0,0,0) 76%)',
        }}
      />

      {/* Smooth atmospheric darken toward the ocean horizon so bright clouds fade behind water */}
      <div
        className="absolute inset-x-0 bottom-0 h-[42%]"
        style={{
          background:
            'linear-gradient(180deg, rgba(16, 4, 6, 0) 0%, rgba(14, 5, 9, 0.52) 48%, rgba(8, 10, 18, 0.88) 100%)',
        }}
      />

      {/* Gentle top sky vignette framing top logo and compact menu trigger */}
      <div
        className="absolute inset-x-0 top-0 h-28"
        style={{
          background:
            'linear-gradient(180deg, rgba(18, 3, 4, 0.68) 0%, rgba(18, 3, 4, 0.22) 55%, rgba(18, 3, 4, 0) 100%)',
        }}
      />
    </div>
  );
};
