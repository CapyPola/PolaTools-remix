import React, { useLayoutEffect, useRef, useState, useEffect, useId } from 'react';
import { motion } from 'framer-motion';

export interface LiquidOption<T extends string | number | boolean> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  title?: string;
}

interface LiquidSegmentedProps<T extends string | number | boolean> {
  options: LiquidOption<T>[];
  value: T;
  onChange: (value: T) => void;
  isDark: boolean;
  fullWidth?: boolean;
  size?: 'xs' | 'sm' | 'md';
  stacked?: boolean;
  heightClass?: string;
  optionPadClass?: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Single-row segmented control with a viscous liquid sliding indicator.
 * Uses asymmetric leading/trailing edge transitions + vertical squash so the
 * active pill stretches smoothly like fluid toward its destination and settles
 * with a soft elastic rebound while keeping labels razor-sharp on top.
 */
export function LiquidSegmented<T extends string | number | boolean>({
  options,
  value,
  onChange,
  isDark,
  fullWidth = true,
  size = 'sm',
  stacked = false,
  heightClass = 'h-9',
  optionPadClass,
  className = '',
  style,
}: LiquidSegmentedProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const prevIndexRef = useRef<number>(-1);
  const [pulseKey, setPulseKey] = useState(0);
  const [indicator, setIndicator] = useState<{
    left: number;
    right: number;
    top: number;
    height: number;
    ready: boolean;
    dir: 'left' | 'right' | 'none';
  }>({ left: 0, right: 0, top: 0, height: 0, ready: false, dir: 'none' });

  const activeIndex = options.findIndex(o => o.value === value);

  const measure = (instant = false) => {
    const container = containerRef.current;
    const btn = activeIndex >= 0 ? btnRefs.current[activeIndex] : null;
    if (!container || !btn) {
      setIndicator(prev => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const left = btn.offsetLeft;
    const right = Math.max(0, container.clientWidth - (btn.offsetLeft + btn.offsetWidth));
    const top = btn.offsetTop;
    const height = btn.offsetHeight;

    let dir: 'left' | 'right' | 'none' = 'none';
    if (!instant && prevIndexRef.current !== -1 && prevIndexRef.current !== activeIndex) {
      dir = activeIndex > prevIndexRef.current ? 'right' : 'left';
      setPulseKey(k => k + 1);
    }
    prevIndexRef.current = activeIndex;
    setIndicator({ left, right, top, height, ready: true, dir });
  };

  useLayoutEffect(() => {
    measure(prevIndexRef.current === -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, options.length]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure(true));
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, options.length]);

  const padCls =
    optionPadClass ??
    (size === 'xs'
      ? 'px-2 text-[11px]'
      : size === 'md'
        ? 'px-3.5 text-xs'
        : 'px-3 text-xs');

  const isCompactHeight = heightClass.includes('h-8') || heightClass.includes('h-7');
  const outerRadiusCls = isCompactHeight ? 'rounded-[8px]' : 'rounded-[10px]';
  const innerRadiusCls = isCompactHeight ? 'rounded-[6px]' : 'rounded-[7px]';

  // Leading edge races ahead; trailing edge clings like viscous liquid then snaps cleanly
  const leadTransition = '260ms cubic-bezier(0.22, 1, 0.36, 1)';
  const trailTransition = '460ms cubic-bezier(0.32, 1.38, 0.42, 1)';
  const leftTransition =
    indicator.dir === 'right' ? trailTransition : leadTransition;
  const rightTransition =
    indicator.dir === 'left' ? trailTransition : leadTransition;

  return (
    <div
      ref={containerRef}
      style={style}
      className={`relative p-[3px] ${outerRadiusCls} ${stacked ? 'p-1' : `${heightClass} items-stretch`} ${fullWidth ? 'flex w-full' : 'inline-flex'} ${
        isDark ? 'bg-white/[0.07]' : 'bg-black/[0.055]'
      } ${className}`}
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          style={{
            left: indicator.left,
            right: indicator.right,
            top: indicator.top,
            height: indicator.height,
            transition: `left ${leftTransition}, right ${rightTransition}, top 240ms ease, height 240ms ease`,
          }}
          className="absolute pointer-events-none z-0"
        >
          <span
            key={pulseKey}
            className={`block w-full h-full ${innerRadiusCls} ${pulseKey > 0 ? 'liquid-pill-anim' : ''} ${
              isDark ? 'bg-[#f4f4f5]' : 'bg-[#141416]'
            }`}
          />
        </span>
      )}

      {options.map((opt, idx) => {
        const isActive = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            ref={el => { btnRefs.current[idx] = el; }}
            type="button"
            title={opt.title}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 ${fullWidth ? 'flex-1 min-w-0' : 'shrink-0'} ${padCls} ${innerRadiusCls} font-medium leading-none whitespace-nowrap transition-colors duration-200 flex items-center justify-center ${
              stacked ? 'flex-col gap-1 py-2' : 'gap-1.5'
            } ${
              isActive
                ? isDark
                  ? 'text-[#141416] font-semibold'
                  : 'text-white font-semibold'
                : isDark
                  ? 'text-white/55 hover:text-white/90'
                  : 'text-[#6c6c75] hover:text-[#141416]'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface LiquidChipGridProps<T extends string | number> {
  options: LiquidOption<T>[];
  value: T;
  onChange: (value: T) => void;
  isDark: boolean;
  columns?: number;
  className?: string;
  itemClassName?: string;
  activeBg?: string;
  groupId?: string;
}

/**
 * Multi-row equal-width button grid with Framer Motion viscous spring morphing
 * between selected chips (used for filters, sizes, textures, collage presets, etc.).
 */
export function LiquidChipGrid<T extends string | number>({
  options,
  value,
  onChange,
  isDark,
  columns = 3,
  className = '',
  itemClassName = 'py-2 px-2 text-xs',
  groupId,
}: LiquidChipGridProps<T>) {
  const autoId = useId();
  const layoutId = groupId || `liquid-chip-${autoId}`;
  const gridColsClass =
    columns === 2
      ? 'grid-cols-2'
      : columns === 4
        ? 'grid-cols-4'
        : columns === 5
          ? 'grid-cols-5'
          : 'grid-cols-3';

  return (
    <div className={`grid ${gridColsClass} gap-1.5 ${className}`}>
      {options.map(opt => {
        const isActive = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            title={opt.title}
            onClick={() => onChange(opt.value)}
            className={`relative rounded-[8px] font-medium transition-colors duration-200 flex items-center justify-center gap-1 overflow-hidden ${itemClassName} ${
              isActive
                ? isDark
                  ? 'text-[#141416] font-semibold'
                  : 'text-white font-semibold'
                : isDark
                  ? 'bg-white/[0.06] text-white/75 hover:bg-white/[0.11] hover:text-white'
                  : 'bg-black/[0.05] text-[#3a3a40] hover:bg-black/[0.085] hover:text-[#141416]'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{
                  type: 'spring',
                  stiffness: 340,
                  damping: 24,
                  mass: 0.85,
                }}
                className={`absolute inset-0 rounded-[8px] z-0 ${
                  isDark ? 'bg-[#f4f4f5]' : 'bg-[#141416]'
                }`}
              />
            )}
            <span className="relative z-10 flex items-center justify-center gap-1 truncate w-full">
              {opt.icon}
              <span className="truncate">{opt.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
