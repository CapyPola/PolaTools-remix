import type { CSSProperties } from 'react';

// Unified flat frosted-glass tokens modeled after VinylCard (vinyl.capypola.cn).
// Top bar, sidebar, settings panel, and preview pane share identical blur/saturation
// for a seamless edge-to-edge workspace separated strictly by 1px hairlines.

const UNIFIED_BLUR = 'blur(32px) saturate(180%)';

// Shared desktop settings panel width across all tool pages
export const UNIFIED_SETTINGS_WIDTH = 'lg:w-[340px] xl:w-[360px] shrink-0';

// Unified bottom clearance for scrollable panels while MobileNavDock (< lg) is visible
export const MOBILE_DOCK_SAFE_PB = 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]';

export const glassHomeCardStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(24, 24, 28, 0.56)' : 'rgba(255, 255, 255, 0.24)',
  backdropFilter: UNIFIED_BLUR,
  WebkitBackdropFilter: UNIFIED_BLUR,
  border: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(255, 255, 255, 0.28)'}`,
});

export const glassSidebarStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(22, 22, 26, 0.72)' : 'rgba(252, 252, 254, 0.72)',
  backdropFilter: UNIFIED_BLUR,
  WebkitBackdropFilter: UNIFIED_BLUR,
  borderRight: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)'}`,
});

export const glassPanelStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(22, 22, 26, 0.72)' : 'rgba(252, 252, 254, 0.72)',
  backdropFilter: UNIFIED_BLUR,
  WebkitBackdropFilter: UNIFIED_BLUR,
  boxShadow: 'none',
});

export const glassPreviewStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(22, 22, 26, 0.50)' : 'rgba(244, 244, 247, 0.54)',
  backdropFilter: UNIFIED_BLUR,
  WebkitBackdropFilter: UNIFIED_BLUR,
  boxShadow: 'none',
});

export const glassHeaderStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(22, 22, 26, 0.72)' : 'rgba(252, 252, 254, 0.72)',
  backdropFilter: UNIFIED_BLUR,
  WebkitBackdropFilter: UNIFIED_BLUR,
  borderBottom: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)'}`,
});

export const glassDropdownStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(28, 28, 34, 0.72)' : 'rgba(246, 248, 252, 0.76)',
  backdropFilter: 'blur(26px) saturate(190%)',
  WebkitBackdropFilter: 'blur(26px) saturate(190%)',
  border: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.12)'}`,
  borderRadius: '16px',
  boxShadow: isDark
    ? '0 18px 44px -12px rgba(0, 0, 0, 0.58)'
    : '0 16px 38px -12px rgba(15, 23, 42, 0.16)',
});

export const glassModalStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(26, 26, 32, 0.74)' : 'rgba(252, 252, 254, 0.78)',
  backdropFilter: UNIFIED_BLUR,
  WebkitBackdropFilter: UNIFIED_BLUR,
  border: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.10)'}`,
  boxShadow: isDark
    ? '0 24px 60px -16px rgba(0, 0, 0, 0.65)'
    : '0 20px 52px -16px rgba(15, 23, 42, 0.18)',
});

export const glassFloatingBarStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.055)',
  backdropFilter: UNIFIED_BLUR,
  WebkitBackdropFilter: UNIFIED_BLUR,
  border: 'none',
  boxShadow: 'none',
});

// Frosted glass button / toolbar capsule floating directly over transparent preview areas
export const glassFloatingBtnStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(28, 28, 34, 0.42)' : 'rgba(255, 255, 255, 0.46)',
  backdropFilter: 'blur(24px) saturate(190%)',
  WebkitBackdropFilter: 'blur(24px) saturate(190%)',
  border: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(15, 23, 42, 0.12)'}`,
  boxShadow: isDark
    ? '0 4px 16px -4px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.14)'
    : '0 4px 16px -4px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.55)',
});

export const GLASS_FLOATING_BTN_CLASS = (isDark: boolean) =>
  isDark ? 'glass-floating-btn-dark' : 'glass-floating-btn';

// Unified fullscreen preview backdrop & PolaroidFrameGenerator spring-pop animation
export const glassFullscreenBackdropStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(12, 12, 16, 0.44)' : 'rgba(246, 246, 250, 0.48)',
  backdropFilter: 'blur(24px) saturate(180%)',
  WebkitBackdropFilter: 'blur(24px) saturate(180%)',
});

export const FULLSCREEN_CLOSE_BTN_CLASS = (isDark: boolean) =>
  `absolute top-[calc(1rem+env(safe-area-inset-top,0px))] right-[calc(1rem+env(safe-area-inset-right,0px))] p-3 rounded-full transition-colors z-10 backdrop-blur-md border ${
    isDark
      ? 'bg-white/10 hover:bg-white/20 text-white border-white/12'
      : 'bg-black/[0.06] hover:bg-black/[0.12] text-[#141416] border-black/[0.08]'
  }`;

export const fullscreenContentAnimClass = (visible: boolean) =>
  `transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
    visible ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
  }`;

export const glassToolbarStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(22, 22, 26, 0.50)' : 'rgba(248, 248, 250, 0.54)',
  backdropFilter: UNIFIED_BLUR,
  WebkitBackdropFilter: UNIFIED_BLUR,
  borderBottom: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)'}`,
  boxShadow: 'none',
});

export const glassInputStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.055)',
  border: 'none',
  boxShadow: 'none',
});

export const glassButtonStyle = (isDark: boolean, active = false): CSSProperties => {
  if (active) {
    return {
      backgroundColor: isDark ? '#f4f4f5' : '#141416',
      color: isDark ? '#141416' : '#ffffff',
      border: 'none',
      boxShadow: 'none',
    };
  }
  return {
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.055)',
    border: 'none',
    boxShadow: 'none',
  };
};

export const glassNavActiveStyle = (isDark: boolean): CSSProperties => ({
  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(15, 23, 42, 0.065)',
  border: 'none',
  boxShadow: 'none',
});

// Unified flat Tailwind helper classes for inputs, buttons, and sliders
export const flatInputClass = (isDark: boolean) =>
  isDark
    ? 'bg-white/[0.07] text-white placeholder:text-white/35 border-0 outline-none focus:bg-white/[0.11] transition-colors'
    : 'bg-black/[0.055] text-[#141416] placeholder:text-[#86868f] border-0 outline-none focus:bg-black/[0.08] transition-colors';

export const flatSurfaceClass = (isDark: boolean) =>
  isDark ? 'bg-white/[0.06]' : 'bg-black/[0.04]';

export const flatSliderClass = (isDark: boolean) =>
  `w-full h-1 rounded-full appearance-none cursor-pointer transition-colors block ${
    isDark
      ? 'bg-white/[0.15] [&::-webkit-slider-thumb]:bg-[#f4f4f5] [&::-webkit-slider-thumb]:border-0 [&::-moz-range-thumb]:bg-[#f4f4f5]'
      : 'bg-black/[0.11] [&::-webkit-slider-thumb]:bg-[#141416] [&::-webkit-slider-thumb]:border-0 [&::-moz-range-thumb]:bg-[#141416]'
  } [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:shadow-none [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-110`;

// Unified rounded-rectangle color picker swatch (replaces circles across all tools)
export const flatColorSwatchClass = (isDark: boolean) =>
  `w-7 h-7 rounded-[8px] border overflow-hidden relative shrink-0 cursor-pointer ${
    isDark ? 'border-white/[0.18]' : 'border-black/[0.14]'
  }`;

export const flatColorInputClass =
  'absolute inset-0 w-[160%] h-[160%] -top-[30%] -left-[30%] p-0 border-0 opacity-0 cursor-pointer';

// Unified control height token
export const UNIFIED_INPUT_HEIGHT = 'h-9';

export const flatPrimaryBtnClass = (isDark: boolean) =>
  isDark
    ? 'bg-[#f4f4f5] hover:bg-white text-[#141416] border-0 shadow-none transition-colors'
    : 'bg-[#141416] hover:bg-[#2a2a30] text-white border-0 shadow-none transition-colors';

export const flatSecondaryBtnClass = (isDark: boolean) =>
  isDark
    ? 'bg-white/[0.08] hover:bg-white/[0.14] text-white/90 border-0 shadow-none transition-colors'
    : 'bg-black/[0.055] hover:bg-black/[0.095] text-[#141416] border-0 shadow-none transition-colors';

export const flatDividerClass = (isDark: boolean) =>
  isDark ? 'border-white/[0.08]' : 'border-black/[0.08]';
