import React from 'react';

interface BrandProps {
  className?: string;
  showTagline?: boolean;
  compact?: boolean;
}

export const FourPointStar: React.FC<{
  className?: string;
  color?: string;
  gradient?: 'green' | 'orange' | 'purple';
}> = ({ className = 'w-4 h-4', color, gradient }) => {
  const id = React.useId();
  let fill = color || '#662D91';
  if (gradient === 'green') fill = `url(#star-green-${id})`;
  if (gradient === 'orange') fill = `url(#star-orange-${id})`;
  if (gradient === 'purple') fill = '#662D91';

  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`star-green-${id}`} x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#A4CE39" />
          <stop offset="100%" stopColor="#23A447" />
        </linearGradient>
        <linearGradient id={`star-orange-${id}`} x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#F04E23" />
          <stop offset="55%" stopColor="#F58220" />
          <stop offset="100%" stopColor="#FDB913" />
        </linearGradient>
      </defs>
      <path
        d="M50 0 C53 33 67 47 100 50 C67 53 53 67 50 100 C47 67 33 53 0 50 C33 47 47 33 50 0 Z"
        fill={fill}
      />
    </svg>
  );
};

export const NoorIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => {
  const id = React.useId();
  return (
    <svg viewBox="0 0 120 140" className={className} aria-label="NOOR SHOW 26 Icon">
      <defs>
        <linearGradient id={`noon-ring-${id}`} x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#A4CE39" />
          <stop offset="100%" stopColor="#23A447" />
        </linearGradient>
      </defs>
      {/* Top 4-point star */}
      <path
        d="M60 4 C61.2 12 64.5 15.2 72 16.5 C64.5 17.8 61.2 21 60 29 C58.8 21 55.5 17.8 48 16.5 C55.5 15.2 58.8 12 60 4 Z"
        fill="#662D91"
      />
      {/* Letter Noon Ring */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M60 32 C85.4 32 106 52.6 106 78 C106 103.4 85.4 124 60 124 C34.6 124 14 103.4 14 78 C14 52.6 34.6 32 60 32 Z M60 53 C46.2 53 35 64.2 35 78 C35 91.8 46.2 103 60 103 C73.8 103 85 91.8 85 78 C85 64.2 73.8 53 60 53 Z"
        fill={`url(#noon-ring-${id})`}
      />
      {/* Center 4-point star + vertical stem */}
      <path
        d="M60 57 C62 71 67 76 80 78 C67 80 62 85 60 99 C58 85 53 80 40 78 C53 76 58 71 60 57 Z"
        fill="#662D91"
      />
      <rect x="58.7" y="92" width="2.6" height="44" fill="#662D91" />
    </svg>
  );
};

export const NoorCalligraphicMark: React.FC<{ className?: string }> = ({
  className = 'h-10 w-auto',
}) => {
  const id = React.useId();
  return (
    <svg viewBox="0 0 260 142" className={className} aria-label="NOOR Calligraphic Emblem">
      <defs>
        <linearGradient id={`noor-flame-${id}`} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#F04E23" />
          <stop offset="55%" stopColor="#F58220" />
          <stop offset="100%" stopColor="#FDB913" />
        </linearGradient>
        <linearGradient id={`noor-ring-${id}`} x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#A4CE39" />
          <stop offset="100%" stopColor="#23A447" />
        </linearGradient>
      </defs>

      {/* Letter Raa (ر) Flame Top */}
      <polygon points="48,30 70,15 70,40 48,55" fill={`url(#noor-flame-${id})`} />
      {/* Letter Raa (ر) Emerald Stem */}
      <polygon points="48,59 70,59 70,104 37,136 8,136 48,96" fill="#1F9D42" />

      {/* Letter Waw (و) Deep Purple */}
      <path
        d="M80 30 H102 V86 L108 92 L114 86 V30 H136 V97 L108 125 L80 97 Z"
        fill="#662D91"
      />
      {/* Thin diagonal Waw tail */}
      <polygon points="106,123 109,126 95,140 92,140" fill="#662D91" />

      {/* Letter Noon (ن) Top 4-point star */}
      <path
        d="M192 6 C193.2 13 196 16 203 17.5 C196 19 193.2 22 192 29 C190.8 22 188 19 181 17.5 C188 16 190.8 13 192 6 Z"
        fill="#662D91"
      />
      {/* Letter Noon (ن) Gradient Ring */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M192 31 C219.6 31 242 53.4 242 81 C242 108.6 219.6 131 192 131 C164.4 131 142 108.6 142 81 C142 53.4 164.4 31 192 31 Z M192 53 C176.5 53 164 65.5 164 81 C164 96.5 176.5 109 192 109 C207.5 109 220 96.5 220 81 C220 65.5 207.5 53 192 53 Z"
        fill={`url(#noor-ring-${id})`}
      />
      {/* Center 4-point star + stem */}
      <path
        d="M192 58 C194 73 199 78 213 81 C199 84 194 89 192 104 C190 89 185 84 171 81 C185 78 190 73 192 58 Z"
        fill="#662D91"
      />
      <rect x="190.7" y="96" width="2.6" height="44" fill="#662D91" />
    </svg>
  );
};

export const NoorLogoLockup: React.FC<BrandProps> = ({
  className = '',
  showTagline = true,
  compact = false,
}) => {
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <NoorCalligraphicMark className={compact ? 'h-9 w-auto shrink-0' : 'h-12 w-auto shrink-0'} />
      <div className="flex flex-col leading-none">
        <span
          className={`font-bold tracking-tight text-[#231F20] whitespace-nowrap ${
            compact ? 'text-base' : 'text-xl'
          }`}
        >
          NOOR SHOW 26
        </span>
        {showTagline && (
          <span
            className={`font-medium text-[#662D91] whitespace-nowrap ${
              compact ? 'text-[10px] mt-0.5' : 'text-xs mt-1'
            }`}
          >
            Rekindle the Legacy
          </span>
        )}
      </div>
    </div>
  );
};
