import React from 'react';

interface GlassSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  isDark: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * Unified concentric pill toggle switch rendered in a single 36x20 SVG coordinate space.
 * Using a unified SVG guarantees mathematically identical 3px inset on top, bottom, left,
 * and right edges (rect rx=10, thumb r=7, cx=10 -> 26) without CSS flex/rem/DPR rounding bias
 * across mobile and desktop viewports.
 */
export const GlassSwitch: React.FC<GlassSwitchProps> = ({
  checked,
  onChange,
  isDark,
  disabled = false,
  ariaLabel,
}) => {
  const trackFill = checked
    ? isDark
      ? '#f4f4f5'
      : '#141416'
    : isDark
      ? 'rgba(255, 255, 255, 0.18)'
      : 'rgba(0, 0, 0, 0.16)';

  const thumbFill = checked ? (isDark ? '#141416' : '#ffffff') : '#ffffff';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`inline-flex items-center justify-center shrink-0 w-[36px] h-[20px] min-w-[36px] min-h-[20px] p-0 m-0 border-0 bg-transparent leading-none select-none focus:outline-none ${
        disabled ? 'opacity-40 cursor-not-allowed pointer-events-none' : 'cursor-pointer'
      }`}
    >
      <svg
        width="36"
        height="20"
        viewBox="0 0 36 20"
        aria-hidden="true"
        className="block w-[36px] h-[20px] shrink-0 overflow-visible"
      >
        <rect
          x="0"
          y="0"
          width="36"
          height="20"
          rx="10"
          ry="10"
          style={{
            fill: trackFill,
            transition: 'fill 200ms ease',
          }}
        />
        <g
          style={{
            transform: checked ? 'translate3d(16px, 0, 0)' : 'translate3d(0px, 0, 0)',
            transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <circle
            cx="10"
            cy="10"
            r="7"
            style={{
              fill: thumbFill,
              transition: 'fill 200ms ease',
            }}
          />
        </g>
      </svg>
    </button>
  );
};

export default GlassSwitch;
