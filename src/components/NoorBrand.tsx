import React from 'react';

interface BrandProps {
  className?: string;
  showTagline?: boolean;
  compact?: boolean;
  whiteText?: boolean;
}

export const FourPointStar: React.FC<{
  className?: string;
  color?: string;
  gradient?: 'green' | 'orange' | 'purple' | string;
}> = ({ className = 'w-4 h-4', color, gradient }) => {
  const id = React.useId();
  let fill = color || '#FCEFD7';
  if (gradient === 'green') fill = `url(#star-green-${id})`;
  else if (gradient === 'orange') fill = `url(#star-orange-${id})`;
  else if (gradient === 'purple') fill = '#662D91';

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

export const NoorIcon: React.FC<{ className?: string; color?: string }> = ({
  className = 'w-10 h-10',
  color = 'currentColor',
}) => {
  return (
    <svg viewBox="0 0 100 125" className={className} aria-label="NOOR SHOW 26 Icon">
      {/* Top 4-point star */}
      <path
        d="M50 2 C51.5 12 55.5 15.5 65 17 C55.5 18.5 51.5 22 50 32 C48.5 22 44.5 18.5 35 17 C44.5 15.5 48.5 12 50 2 Z"
        fill={color}
      />
      {/* Letter Noon Ring */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M50 34 C70.4 34 87 50.6 87 71 C87 91.4 70.4 108 50 108 C29.6 108 13 91.4 13 71 C13 50.6 29.6 34 50 34 Z M50 50 C38.4 50 29 59.4 29 71 C29 82.6 38.4 92 50 92 C61.6 92 71 82.6 71 71 C71 59.4 61.6 50 50 50 Z"
        fill={color}
      />
      {/* Center 4-point star */}
      <path
        d="M50 54 C51.5 64 55.5 67.5 65 69 C55.5 70.5 51.5 74 50 84 C48.5 74 44.5 70.5 35 69 C44.5 67.5 48.5 64 50 54 Z"
        fill={color}
      />
      {/* Vertical stem extending down from center star */}
      <rect x="48.5" y="80" width="3" height="42" fill={color} />
    </svg>
  );
};

export const NoorLogoLockup: React.FC<BrandProps> = ({
  className = '',
  showTagline = true,
  compact = false,
  whiteText = false,
}) => {
  const iconColor = whiteText ? '#FFFFFF' : '#1F9D42';
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <NoorIcon
        className={compact ? 'h-9 w-auto shrink-0' : 'h-11 w-auto shrink-0'}
        color={iconColor}
      />
      <div className="flex flex-col leading-tight">
        <span
          className={`font-black tracking-tight whitespace-nowrap ${
            whiteText ? 'text-white' : 'text-[#231F20]'
          } ${compact ? 'text-base' : 'text-xl'}`}
        >
          NOOR SHOW 26
        </span>
        {showTagline && (
          <span
            className={`font-medium whitespace-nowrap ${
              whiteText ? 'text-white/85' : 'text-[#662D91]'
            } ${compact ? 'text-[10px] mt-0.5' : 'text-xs mt-1'}`}
          >
            Rekindle the Legacy
          </span>
        )}
      </div>
    </div>
  );
};
