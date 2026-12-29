
// ... (imports remain same)
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ArrowLeft, Aperture, Timer, RotateCcw, Gauge, Sun, Settings2, Calculator, AlertTriangle } from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
  glassButtonStyle,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { useCachedState } from '../utils/toolCache';

interface CameraExposureCalculatorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

// --- DATA TYPES ---
type ValOption = { label: string; value: number | string; stops?: number };

// --- DATA CONSTANTS ---
const APERTURES_THIRD_STOP: ValOption[] = [
  { label: 'f/0.95', value: 0.95 },
  { label: 'f/1.0', value: 1.0 }, { label: 'f/1.1', value: 1.1 }, { label: 'f/1.2', value: 1.2 }, { label: 'f/1.4', value: 1.4 }, { label: 'f/1.6', value: 1.6 }, { label: 'f/1.8', value: 1.8 },
  { label: 'f/2.0', value: 2.0 }, { label: 'f/2.2', value: 2.2 }, { label: 'f/2.5', value: 2.5 }, { label: 'f/2.8', value: 2.8 }, { label: 'f/3.2', value: 3.2 }, { label: 'f/3.5', value: 3.5 },
  { label: 'f/4.0', value: 4.0 }, { label: 'f/4.5', value: 4.5 }, { label: 'f/5.0', value: 5.0 }, { label: 'f/5.6', value: 5.6 }, { label: 'f/6.3', value: 6.3 }, { label: 'f/7.1', value: 7.1 },
  { label: 'f/8.0', value: 8.0 }, { label: 'f/9.0', value: 9.0 }, { label: 'f/10', value: 10 }, { label: 'f/11', value: 11 }, { label: 'f/13', value: 13 }, { label: 'f/14', value: 14 },
  { label: 'f/16', value: 16 }, { label: 'f/18', value: 18 }, { label: 'f/20', value: 20 }, { label: 'f/22', value: 22 }, { label: 'f/25', value: 25 }, { label: 'f/29', value: 29 },
  { label: 'f/32', value: 32 }, { label: 'f/36', value: 36 }, { label: 'f/40', value: 40 }, { label: 'f/45', value: 45 }, { label: 'f/51', value: 51 }, { label: 'f/57', value: 57 }, { label: 'f/64', value: 64 }
];

const APERTURES_HALF_STOP: ValOption[] = [
  { label: 'f/0.95', value: 0.95 },
  { label: 'f/1.0', value: 1.0 }, { label: 'f/1.2', value: 1.2 }, { label: 'f/1.4', value: 1.4 }, { label: 'f/1.7', value: 1.7 },
  { label: 'f/2.0', value: 2.0 }, { label: 'f/2.4', value: 2.4 }, { label: 'f/2.8', value: 2.8 }, { label: 'f/3.4', value: 3.4 },
  { label: 'f/4.0', value: 4.0 }, { label: 'f/4.8', value: 4.8 }, { label: 'f/5.6', value: 5.6 }, { label: 'f/6.7', value: 6.7 },
  { label: 'f/8.0', value: 8.0 }, { label: 'f/9.5', value: 9.5 }, { label: 'f/11', value: 11 }, { label: 'f/13', value: 13 },
  { label: 'f/16', value: 16 }, { label: 'f/19', value: 19 }, { label: 'f/22', value: 22 }, { label: 'f/27', value: 27 },
  { label: 'f/32', value: 32 }, { label: 'f/38', value: 38 }, { label: 'f/45', value: 45 }, { label: 'f/54', value: 54 }, { label: 'f/64', value: 64 }
];

const APERTURES_1_STOP: ValOption[] = [
  { label: 'f/0.95', value: 0.95 },
  { label: 'f/1.0', value: 1.0 }, { label: 'f/1.4', value: 1.4 },
  { label: 'f/2.0', value: 2.0 }, { label: 'f/2.8', value: 2.8 },
  { label: 'f/4.0', value: 4.0 }, { label: 'f/5.6', value: 5.6 },
  { label: 'f/8.0', value: 8.0 }, { label: 'f/11', value: 11 },
  { label: 'f/16', value: 16 }, { label: 'f/22', value: 22 },
  { label: 'f/32', value: 32 }, { label: 'f/45', value: 45 }, { label: 'f/64', value: 64 }
];

// ISO List (Standard ASA 3 - 102400)
const STANDARD_ISOS: ValOption[] = [
  { label: '3', value: 3 }, { label: '4', value: 4 }, { label: '5', value: 5 }, { label: '6', value: 6 },
  { label: '8', value: 8 }, { label: '10', value: 10 }, { label: '12', value: 12 }, { label: '16', value: 16 },
  { label: '20', value: 20 }, { label: '25', value: 25 }, { label: '32', value: 32 }, { label: '40', value: 40 },
  { label: '50', value: 50 }, { label: '64', value: 64 }, { label: '80', value: 80 },
  { label: '100', value: 100 }, { label: '125', value: 125 }, { label: '160', value: 160 },
  { label: '200', value: 200 }, { label: '250', value: 250 }, { label: '320', value: 320 },
  { label: '400', value: 400 }, { label: '500', value: 500 }, { label: '640', value: 640 },
  { label: '800', value: 800 }, { label: '1000', value: 1000 }, { label: '1250', value: 1250 },
  { label: '1600', value: 1600 }, { label: '2000', value: 2000 }, { label: '2500', value: 2500 },
  { label: '3200', value: 3200 }, { label: '4000', value: 4000 }, { label: '5000', value: 5000 },
  { label: '6400', value: 6400 }, { label: '8000', value: 8000 }, { label: '10000', value: 10000 },
  { label: '12800', value: 12800 }, { label: '25600', value: 25600 }, { label: '51200', value: 51200 },
  { label: '102400', value: 102400 }
];

const STANDARD_SHUTTERS: ValOption[] = [
  { label: '1/8000', value: 1/8000 }, { label: '1/4000', value: 1/4000 },
  { label: '1/2000', value: 1/2000 }, { label: '1/1000', value: 1/1000 },
  { label: '1/500', value: 1/500 }, { label: '1/250', value: 1/250 },
  { label: '1/125', value: 1/125 }, { label: '1/60', value: 1/60 },
  { label: '1/30', value: 1/30 }, { label: '1/15', value: 1/15 },
  { label: '1/8', value: 1/8 }, { label: '1/4', value: 1/4 },
  { label: '1/2', value: 1/2 }, { label: '1"', value: 1 },
  { label: '2"', value: 2 }, { label: '4"', value: 4 },
  { label: '8"', value: 8 }, { label: '15"', value: 15 },
  { label: '30"', value: 30 }
];

// Updated ND Filters with unique string values to prevent scrolling issues
const ND_FILTERS: ValOption[] = [
  { label: '无滤镜', value: 'none', stops: 0 },
  // Common ND
  { label: 'ND 2 · 1档', value: 'nd2', stops: 1 },
  { label: 'ND 4 · 2档', value: 'nd4', stops: 2 },
  { label: 'ND 8 · 3档', value: 'nd8', stops: 3 },
  { label: 'ND 16 · 4档', value: 'nd16', stops: 4 },
  { label: 'ND 32 · 5档', value: 'nd32', stops: 5 },
  { label: 'ND 64 · 6档', value: 'nd64', stops: 6 },
  { label: 'ND 400 · 8.6档', value: 'nd400', stops: 8.64 },
  { label: 'ND 1000 · 10档', value: 'nd1000', stops: 10 },
  // Polarizer
  { label: '偏振镜 · 1.5档', value: 'cpl', stops: 1.5 },
  // Monochrome Filters
  { label: '黄镜 · 1档', value: 'yellow8', stops: 1 },
  { label: '橙镜 · 2档', value: 'orange21', stops: 2 },
  { label: '绿镜 · 2档', value: 'greenx1', stops: 2 },
  { label: '红镜 · 3档', value: 'red25', stops: 3 },
  // Infrared
  { label: '红外 IR 530 · 2档', value: 'ir530', stops: 2 },
  { label: '红外 IR 590 · 3档', value: 'ir590', stops: 3 },
  { label: '红外 IR 630 · 3.5档', value: 'ir630', stops: 3.5 },
  { label: '红外 IR 680 · 4档', value: 'ir680', stops: 4 },
  { label: '红外 IR 720 · 5档', value: 'r72', stops: 5 },
  { label: '红外 IR 760 · 6档', value: 'ir760', stops: 6 },
  { label: '红外 IR 850 · 8档', value: 'ir850', stops: 8 },
  { label: '红外 IR 950 · 10档', value: 'ir950', stops: 10 },
];

const EV_COMPS: ValOption[] = [
  { label: '+3.0', value: 3.0 }, { label: '+2.7', value: 2.7 }, { label: '+2.3', value: 2.3 },
  { label: '+2.0', value: 2.0 }, { label: '+1.7', value: 1.7 }, { label: '+1.3', value: 1.3 },
  { label: '+1.0', value: 1.0 }, { label: '+0.7', value: 0.7 }, { label: '+0.3', value: 0.3 },
  { label: '0.0', value: 0 },
  { label: '-0.3', value: -0.3 }, { label: '-0.7', value: -0.7 }, { label: '-1.0', value: -1.0 },
  { label: '-1.3', value: -1.3 }, { label: '-1.7', value: -1.7 }, { label: '-2.0', value: -2.0 },
  { label: '-2.3', value: -2.3 }, { label: '-2.7', value: -2.7 }, { label: '-3.0', value: -3.0 },
];

const findNearestOption = (value: number, options: ValOption[]) => {
  return options.reduce((prev, curr) => 
    Math.abs((curr.value as number) - value) < Math.abs((prev.value as number) - value) ? curr : prev
  );
};

interface VerticalWheelProps {
  label: string;
  icon?: React.ElementType;
  items: any[];
  value: any;
  onChange: (val: any) => void;
  formatter?: (val: any) => string;
  theme: any;
  heightPx?: number; 
  className?: string;
  fontClass?: string;
  infinite?: boolean;
}

const VerticalWheel = React.memo(({ 
  label, 
  icon: Icon,
  items, 
  value, 
  onChange, 
  formatter = (v) => v, 
  theme,
  heightPx = 148,
  className = "",
  fontClass = "font-sans font-medium",
  infinite = true
}: VerticalWheelProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const wheelAccumRef = useRef(0);
  const wheelSnapTimerRef = useRef<number | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartPosRef = useRef<number>(0);
  const lastDragYRef = useRef<number>(0);
  const lastDragTimeRef = useRef<number>(0);
  const velocityRef = useRef<number>(0); // items per ms
  const dragMovedRef = useRef(false);
  const isDraggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastCommittedIdxRef = useRef<number>(-1);

  const propsRef = useRef({ items, value, onChange, infinite });
  useEffect(() => {
    propsRef.current = { items, value, onChange, infinite };
  }, [items, value, onChange, infinite]);

  const ITEM_HEIGHT = 36;
  const STEP_ANGLE = 28; // degrees per drum facet
  const DRUM_RADIUS = Math.round((ITEM_HEIGHT / 2) / Math.tan((STEP_ANGLE * Math.PI) / 360)); // ~72px

  const findItemIndex = (list: any[], targetVal: any) => {
    const idx = list.findIndex(item => {
      const itemVal = typeof item === 'object' ? (item.value ?? item.stops) : item;
      if (typeof itemVal === 'number' && typeof targetVal === 'number') {
        return Math.abs(itemVal - targetVal) < 0.000001;
      }
      return itemVal === targetVal;
    });
    return idx >= 0 ? idx : 0;
  };

  const currentIndex = findItemIndex(items, value);

  const animPosRef = useRef<number>(currentIndex);
  const targetPosRef = useRef<number>(currentIndex);
  const [displayPos, setDisplayPos] = useState<number>(currentIndex);

  const wrapIndex = (idx: number, len: number, isInf: boolean) => {
    if (len <= 0) return 0;
    if (isInf) return ((idx % len) + len) % len;
    return Math.max(0, Math.min(len - 1, idx));
  };

  const commitPos = (pos: number) => {
    const { items: curItems, onChange: curOnChange, infinite: curInf } = propsRef.current;
    const len = curItems.length;
    if (len === 0) return;
    const rounded = Math.round(pos);
    const wrapped = wrapIndex(rounded, len, curInf);
    if (wrapped === lastCommittedIdxRef.current) return;
    lastCommittedIdxRef.current = wrapped;
    const item = curItems[wrapped];
    const val = typeof item === 'object' ? (item.value !== undefined ? item.value : item.stops) : item;
    curOnChange(val);
  };

  const stopAnim = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const startAnim = () => {
    if (rafRef.current !== null) return;
    const tick = () => {
      const target = targetPosRef.current;
      const cur = animPosRef.current;
      const diff = target - cur;

      if (isDraggingRef.current) {
        // Direct 1:1 follow with slight crispness while dragging
        const next = cur + diff * 0.65;
        animPosRef.current = next;
        setDisplayPos(next);
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      if (Math.abs(diff) < 0.002) {
        animPosRef.current = target;
        setDisplayPos(target);
        rafRef.current = null;
        return;
      }

      // Smooth critically-damped rotary easing
      const next = cur + diff * 0.2;
      animPosRef.current = next;
      setDisplayPos(next);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const animateToPos = (nextTarget: number, commitImmediately = true) => {
    const { items: curItems, infinite: curInf } = propsRef.current;
    const len = curItems.length;
    if (len === 0) return;
    const clamped = curInf ? nextTarget : Math.max(0, Math.min(len - 1, nextTarget));
    targetPosRef.current = clamped;
    if (commitImmediately) {
      commitPos(clamped);
    }
    startAnim();
  };

  // Sync smoothly when external value or items array changes (e.g., reset / step size change)
  useEffect(() => {
    const len = items.length;
    if (len === 0) return;
    const curWrapped = wrapIndex(Math.round(targetPosRef.current), len, infinite);
    if (curWrapped === currentIndex && lastCommittedIdxRef.current !== -1) {
      return;
    }
    lastCommittedIdxRef.current = currentIndex;
    if (infinite && len > 0) {
      // Choose shortest circular path around the drum
      let delta = currentIndex - curWrapped;
      if (delta > len / 2) delta -= len;
      if (delta < -len / 2) delta += len;
      targetPosRef.current = Math.round(targetPosRef.current) + delta;
    } else {
      targetPosRef.current = currentIndex;
    }
    startAnim();
  }, [currentIndex, items.length, infinite]);

  // Cleanup timers/rAF on unmount
  useEffect(() => {
    return () => {
      stopAnim();
      if (wheelSnapTimerRef.current !== null) {
        window.clearTimeout(wheelSnapTimerRef.current);
      }
    };
  }, []);

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const { items: curItems, infinite: curInf } = propsRef.current;
    const len = curItems.length;
    if (len === 0) return;

    const rawDelta = e.deltaY;
    if (rawDelta === 0) return;

    let step = 0;
    // Discrete mouse wheel notch (standard browsers send >= 40px or line/page mode)
    if (e.deltaMode !== 0 || Math.abs(rawDelta) >= 40) {
      step = rawDelta > 0 ? 1 : -1;
      wheelAccumRef.current = 0;
    } else {
      // Fine trackpad scroll: accumulate until threshold, then advance strictly 1 item
      wheelAccumRef.current += rawDelta;
      const threshold = 32;
      if (Math.abs(wheelAccumRef.current) >= threshold) {
        step = wheelAccumRef.current > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
      }
    }

    if (step !== 0) {
      const base = Math.round(targetPosRef.current);
      const next = curInf ? base + step : Math.max(0, Math.min(len - 1, base + step));
      animateToPos(next, true);
    }

    if (wheelSnapTimerRef.current !== null) {
      window.clearTimeout(wheelSnapTimerRef.current);
      wheelSnapTimerRef.current = null;
    }
    wheelSnapTimerRef.current = window.setTimeout(() => {
      wheelAccumRef.current = 0;
    }, 120);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelSnapTimerRef.current !== null) {
      window.clearTimeout(wheelSnapTimerRef.current);
      wheelSnapTimerRef.current = null;
    }
    dragStartYRef.current = e.clientY;
    dragStartPosRef.current = animPosRef.current;
    lastDragYRef.current = e.clientY;
    lastDragTimeRef.current = performance.now();
    velocityRef.current = 0;
    dragMovedRef.current = false;
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const now = performance.now();
    const dy = e.clientY - dragStartYRef.current;
    if (Math.abs(dy) > 3) dragMovedRef.current = true;

    const dt = now - lastDragTimeRef.current;
    if (dt > 4) {
      const stepV = (-(e.clientY - lastDragYRef.current) / ITEM_HEIGHT) / dt;
      velocityRef.current = velocityRef.current * 0.4 + stepV * 0.6;
      lastDragYRef.current = e.clientY;
      lastDragTimeRef.current = now;
    }

    const { items: curItems, infinite: curInf } = propsRef.current;
    const len = curItems.length;
    const rawPos = dragStartPosRef.current - dy / ITEM_HEIGHT;
    // Soft rubber-band resistance past ends for finite wheels
    let nextPos = rawPos;
    if (!curInf) {
      if (rawPos < 0) nextPos = rawPos * 0.25;
      else if (rawPos > len - 1) nextPos = (len - 1) + (rawPos - (len - 1)) * 0.25;
    }
    targetPosRef.current = nextPos;
    if (curInf || (nextPos >= -0.49 && nextPos <= len - 0.51)) {
      commitPos(nextPos);
    }
    startAnim();
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    dragStartYRef.current = null;
    isDraggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (dragMovedRef.current) {
      // Natural inertia throw + snap to nearest slot
      const inertiaItems = Math.max(-4, Math.min(4, velocityRef.current * 140));
      const snapped = Math.round(targetPosRef.current + inertiaItems);
      animateToPos(snapped, true);
    }
    velocityRef.current = 0;
  };

  // Build visible drum slice using stable keys so items glide smoothly instead of remounting
  const len = items.length;
  const centerK = Math.round(displayPos);
  const windowHalf = 4;
  const visibleEntries: { k: number; itemIdx: number; item: any; diff: number }[] = [];
  for (let k = centerK - windowHalf; k <= centerK + windowHalf; k++) {
    if (!infinite && (k < 0 || k >= len)) continue;
    const itemIdx = len > 0 ? ((k % len) + len) % len : 0;
    visibleEntries.push({
      k,
      itemIdx,
      item: items[itemIdx],
      diff: k - displayPos,
    });
  }
  // Use itemIdx as key when the window cannot duplicate the same item (true for all >= 9-item wheels)
  const canKeyByItem = len >= windowHalf * 2 + 1;

  return (
    <div 
      ref={containerRef}
      className={`relative flex flex-col items-stretch rounded-[10px] ${theme.isDark ? 'bg-white/[0.04]' : 'bg-black/[0.035]'} overflow-hidden w-full select-none cursor-grab active:cursor-grabbing touch-none ${className}`}
      style={{ touchAction: 'none' }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
    >
      <div className={`py-1.5 flex items-center justify-center gap-1.5 z-20 shrink-0 border-b ${theme.border}`}>
        {Icon && <Icon size={10} strokeWidth={1.75} className={`${theme.textSecondary} opacity-75`} />}
        <span className={`text-[10px] font-semibold uppercase tracking-wider ${theme.textSecondary}`}>{label}</span>
      </div>

      <div
        className="relative w-full overflow-hidden"
        style={{
          height: heightPx,
          perspective: '480px',
          WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)',
          maskImage: 'linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)',
        }}
      >
        {/* Center indicator slot */}
        <div 
          className={`absolute left-1.5 right-1.5 top-1/2 -translate-y-1/2 rounded-[7px] z-0 pointer-events-none ${
            theme.isDark
              ? 'bg-white/[0.09] border-y border-white/[0.14]'
              : 'bg-black/[0.06] border-y border-black/[0.09]'
          }`}
          style={{ height: ITEM_HEIGHT }}
        />

        {/* Cylindrical 3D drum */}
        <div
          className="absolute inset-0 w-full h-full"
          style={{
            transformStyle: 'preserve-3d',
            transform: `translateZ(-${DRUM_RADIUS}px)`,
          }}
        >
          {visibleEntries.map(({ k, itemIdx, item, diff }) => {
            if (!item) return null;

            const displayValue = typeof item === 'object' ? item.label : formatter(item);
            const angle = diff * STEP_ANGLE;
            const absDiff = Math.abs(diff);
            // Cull back-facing / out-of-sight slots cleanly
            if (absDiff > 3.6) return null;

            const isActive = absDiff < 0.42;
            const opacity = Math.max(0, Math.min(1, 1 - absDiff * 0.27));
            const scale = Math.max(0.82, 1.06 - absDiff * 0.08);
            const zIndex = Math.round(10 - absDiff * 2);

            return (
              <div
                key={canKeyByItem ? itemIdx : k}
                onClick={() => {
                  if (!dragMovedRef.current && k !== Math.round(targetPosRef.current)) {
                    animateToPos(k, true);
                  }
                }}
                className="absolute left-0 right-0 top-1/2 flex items-center justify-center cursor-pointer"
                style={{
                  height: ITEM_HEIGHT,
                  marginTop: -(ITEM_HEIGHT / 2),
                  transform: `rotateX(${-angle}deg) translateZ(${DRUM_RADIUS}px) scale(${scale})`,
                  opacity,
                  zIndex,
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                }}
              >
                <span
                  className={`whitespace-nowrap leading-none px-1 transition-colors duration-150 ${fontClass} ${
                    isActive
                      ? `text-[15px] ${theme.textHighlight} font-bold`
                      : `text-[13px] ${theme.textMain} font-medium`
                  }`}
                >
                  {displayValue}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

// --- MAIN COMPONENT ---
const CameraExposureCalculator: React.FC<CameraExposureCalculatorProps> = ({ onBack, isDark, embedded = false }) => {
  // --- STATE ---
  const [apertureStep, setApertureStep] = useCachedState<'1' | '1/2' | '1/3'>('exposure:apertureStep', '1');
  const [refAperture, setRefAperture] = useCachedState<number>('exposure:refAperture', 8.0);
  const [refShutter, setRefShutter] = useCachedState<number>('exposure:refShutter', 1/125);
  const [refIso, setRefIso] = useCachedState<number>('exposure:refIso', 100);

  // Use string ID for ND filter selection to allow unique items (e.g. ND2 vs Yellow filter having same stops)
  const [ndFilterValue, setNdFilterValue] = useCachedState<string>('exposure:ndFilter', 'none');
  const [evComp, setEvComp] = useCachedState<number>('exposure:evComp', 0);

  const [mode, setMode] = useCachedState<'shutter'|'aperture'|'iso'>('exposure:mode', 'shutter');
  const [targetAperture, setTargetAperture] = useCachedState<number>('exposure:targetAperture', 8.0);
  const [targetShutter, setTargetShutter] = useCachedState<number>('exposure:targetShutter', 1/125);
  const [targetIso, setTargetIso] = useCachedState<number>('exposure:targetIso', 100);

  // --- THEME ---
  const theme = {
    isDark,
    textMain: isDark ? 'text-white/80' : 'text-[#3a3a40]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textSecondary: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    bgItem: isDark ? 'bg-white/[0.05]' : 'bg-black/[0.035]',
    border: flatDividerClass(isDark),
    btnBg: flatSecondaryBtnClass(isDark),
    activeTab: isDark ? 'bg-[#f4f4f5] text-[#141416]' : 'bg-[#141416] text-white',
    inactiveTab: isDark ? 'text-white/60 hover:bg-white/10' : 'text-[#6c6c75] hover:bg-black/5',
  };

  const panelStyle = glassPanelStyle(isDark);

  // --- CALCULATIONS ---
  const activeApertureList = useMemo(() => {
    switch(apertureStep) {
        case '1': return APERTURES_1_STOP;
        case '1/2': return APERTURES_HALF_STOP;
        default: return APERTURES_THIRD_STOP;
    }
  }, [apertureStep]);

  // Effect: Snap current aperture values to new list when step changes
  useEffect(() => {
    setRefAperture(prev => findNearestOption(prev, activeApertureList).value as number);
    setTargetAperture(prev => findNearestOption(prev, activeApertureList).value as number);
  }, [activeApertureList]);

  const sourceEV = useMemo(() => {
    const val = Math.log2((refAperture * refAperture) / refShutter) - Math.log2(refIso / 100);
    return Math.round(val * 10) / 10;
  }, [refAperture, refShutter, refIso]);

  // Calculate actual ND stops from the selected ID
  const ndStops = useMemo(() => {
      const filter = ND_FILTERS.find(f => f.value === ndFilterValue);
      return filter?.stops || 0;
  }, [ndFilterValue]);

  const targetEV = sourceEV - ndStops - evComp;

  const result = useMemo(() => {
    let rawVal = 0;
    let list: ValOption[] = [];
    let warning: string | null = null;
    
    if (mode === 'shutter') {
       // t = (N^2 * 100) / (S * 2^TargetEV)
       rawVal = (targetAperture * targetAperture * 100) / (targetIso * Math.pow(2, targetEV));
       list = STANDARD_SHUTTERS;
       
       // Shutter limits: 1/8000 (0.000125) to 30
       if (rawVal < 0.000125) {
           // Calculate theoretical speed like 1/16000
           const reciprocal = Math.round(1/rawVal);
           warning = `理论值约 1/${reciprocal}s (超高速)`;
       } else if (rawVal > 30) {
           warning = `理论值约 ${Math.round(rawVal)}s (需B门)`;
       }
    }
    else if (mode === 'aperture') {
       // N = sqrt( (t * S * 2^TargetEV) / 100 )
       rawVal = Math.sqrt((targetShutter * targetIso * Math.pow(2, targetEV)) / 100);
       list = activeApertureList;
       
       const minF = list[0].value as number;
       const maxF = list[list.length-1].value as number;

       if (rawVal < minF) {
           warning = `理论值 f/${rawVal.toFixed(2)} (超出范围)`;
       } else if (rawVal > maxF) {
           warning = `理论值 f/${rawVal.toFixed(1)} (超出范围)`;
       }
    }
    else if (mode === 'iso') {
       // S = (N^2 * 100) / (t * 2^TargetEV)
       rawVal = (targetAperture * targetAperture * 100) / (targetShutter * Math.pow(2, targetEV));
       list = STANDARD_ISOS;

       if (rawVal < 3) {
           warning = `理论值 ISO ${rawVal.toFixed(1)} (过低)`;
       } else if (rawVal > 102400) {
           warning = `理论值 ISO ${Math.round(rawVal)} (过高)`;
       }
    }
    
    // Safety check if list is somehow empty though it shouldn't be
    if (!list.length) return { option: STANDARD_SHUTTERS[0], warning: undefined };

    return {
        option: findNearestOption(rawVal, list),
        warning
    };
  }, [mode, targetEV, targetAperture, targetShutter, targetIso, activeApertureList]);

  const renderResult = () => {
    if (!result || !result.option) return "---";
    return result.option.label;
  };

  const handleReset = () => {
    setRefAperture(8.0); setRefShutter(1/125); setRefIso(100);
    setNdFilterValue('none'); setEvComp(0);
    setTargetAperture(8.0); setTargetShutter(1/125); setTargetIso(100);
    setMode('shutter');
    setApertureStep('1');
  };

  const toggleApertureStep = () => {
      if (apertureStep === '1') setApertureStep('1/2');
      else if (apertureStep === '1/2') setApertureStep('1/3');
      else setApertureStep('1');
  };

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}>
       <style>{`
         .no-scrollbar::-webkit-scrollbar { display: none; }
         .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
       `}</style>

       {/* HEADER (standalone only) */}
       {!embedded && (
       <header className="relative z-20 h-16 flex items-center justify-between px-4 shrink-0" 
        style={glassHeaderStyle(isDark)}>
          <div className="flex items-center gap-2 md:gap-4">
              <button onClick={onBack} className={`w-8 h-8 md:w-10 md:h-10 rounded-full ${theme.btnBg} border ${theme.border} flex items-center justify-center transition-all active:scale-95`}>
                  <ArrowLeft className="w-4 h-4 md:w-5 md:h-5" />
              </button>
              <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2 md:gap-3`}>
                 <div className={`p-1.5 md:p-2 rounded-xl border shadow-sm ${isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-black/5 border-black/5 text-slate-900'}`}>
                   <Aperture className="w-4 h-4 md:w-5 md:h-5" />
                 </div>
                 <span className="whitespace-nowrap">曝光参数换算工具</span>
              </h1>
          </div>
          <button onClick={handleReset} className={`p-2 rounded-lg ${theme.textSecondary} hover:${theme.textHighlight} transition-colors`}>
             <RotateCcw size={18} />
          </button>
       </header>
       )}

       {/* CONTENT - SPLIT LAYOUT */}
       <main className="flex-1 overflow-y-auto no-scrollbar lg:overflow-hidden flex flex-col lg:flex-row gap-0 p-0 relative w-full">
          
          {/* LEFT: INPUTS */}
          <aside className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col lg:h-full lg:overflow-y-auto no-scrollbar border-b lg:border-b-0 lg:border-r ${theme.border} rounded-none`} style={panelStyle}>
              <section className="p-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] md:p-5 lg:pt-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className={`text-xs font-bold tracking-[0.01em] ${theme.textHighlight}`}>测光数据</h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleApertureStep}
                      className={`text-[10px] font-semibold px-2 py-1 rounded-[7px] transition-colors ${theme.btnBg}`}
                      title="切换光圈步长"
                    >
                      {apertureStep === '1' ? '光圈 1档' : apertureStep === '1/2' ? '光圈 1/2档' : '光圈 1/3档'}
                    </button>
                    <div className={`text-[10px] font-mono font-semibold px-2 py-1 rounded-[7px] ${theme.bgItem} ${theme.textHighlight}`}>
                      EV {sourceEV}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <VerticalWheel label="光圈" icon={Aperture} items={activeApertureList} value={refAperture} onChange={setRefAperture} theme={theme} heightPx={148} fontClass="font-mono" />
                  <VerticalWheel label="快门" icon={Timer} items={STANDARD_SHUTTERS} value={refShutter} onChange={setRefShutter} theme={theme} heightPx={148} fontClass="font-mono" infinite={true} />
                  <VerticalWheel label="ISO" icon={Gauge} items={STANDARD_ISOS} value={refIso} onChange={setRefIso} theme={theme} heightPx={148} fontClass="font-mono" />
                </div>
              </section>

              <section className={`p-4 md:p-5 pt-4 border-t ${theme.border} space-y-3`}>
                <h2 className={`text-xs font-bold tracking-[0.01em] ${theme.textHighlight}`}>附加条件</h2>
                <div className="grid grid-cols-2 gap-2">
                  <VerticalWheel 
                    label="减光滤镜" icon={Sun} items={ND_FILTERS} value={ndFilterValue} onChange={setNdFilterValue} 
                    theme={theme} heightPx={148}
                    fontClass="font-mono text-xs"
                  />
                  <VerticalWheel 
                    label="曝光补偿" icon={Settings2} items={EV_COMPS} value={evComp} onChange={setEvComp} 
                    theme={theme} heightPx={148}
                    fontClass="font-mono"
                    infinite={false}
                  />
                </div>
              </section>
          </aside>

          {/* RIGHT: RESULT — sits directly centered on preview surface without nested card box */}
          <div className="flex-1 flex flex-col items-center justify-center px-4 pt-6 md:px-10 md:pt-10 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-10 lg:overflow-y-auto no-scrollbar min-w-0 relative" style={glassPreviewStyle(isDark)}>
              <section className="w-full max-w-lg flex flex-col gap-7">
                 {/* Mode Tabs + Reset Button in same row */}
                 <div className="flex items-center justify-between lg:justify-center gap-2 w-full">
                    <div className="flex-1 min-w-0 lg:flex-none">
                      <LiquidSegmented
                        value={mode}
                        onChange={setMode}
                        isDark={isDark}
                        fullWidth={true}
                        className="lg:inline-flex lg:w-auto"
                        options={[
                          { value: 'shutter', label: '求快门', icon: <Timer size={13} /> },
                          { value: 'aperture', label: '求光圈', icon: <Aperture size={13} /> },
                          { value: 'iso', label: '求ISO', icon: <Gauge size={13} /> },
                        ]}
                      />
                    </div>
                    {embedded && (
                      <button
                        type="button"
                        onClick={handleReset}
                        style={glassButtonStyle(isDark)}
                        className={`h-9 w-9 sm:w-auto sm:px-3 rounded-[10px] shrink-0 flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap ${theme.textMain} transition-colors`}
                        title="重置所有参数"
                        aria-label="重置所有参数"
                      >
                        <RotateCcw size={14} strokeWidth={1.85} />
                        <span className="hidden sm:inline">重置</span>
                      </button>
                    )}
                 </div>

                 {/* Target Inputs */}
                 <div className="grid grid-cols-2 gap-3 w-full">
                    {mode !== 'aperture' && (
                       <VerticalWheel label="目标光圈" icon={Aperture} items={activeApertureList} value={targetAperture} onChange={setTargetAperture} theme={theme} heightPx={148} fontClass="font-mono" />
                    )}
                    {mode !== 'shutter' && (
                       <VerticalWheel label="目标快门" icon={Timer} items={STANDARD_SHUTTERS} value={targetShutter} onChange={setTargetShutter} theme={theme} heightPx={148} fontClass="font-mono" infinite={true} />
                    )}
                    {mode !== 'iso' && (
                       <VerticalWheel label="目标ISO" icon={Gauge} items={STANDARD_ISOS} value={targetIso} onChange={setTargetIso} theme={theme} heightPx={148} fontClass="font-mono" />
                    )}
                 </div>

                 {/* Result Display — directly on preview canvas, zero nested border/background */}
                 <div className={`text-center pt-6 border-t ${theme.border}`}>
                    <div className={`text-[11px] font-semibold uppercase tracking-wider ${theme.textSecondary} mb-2 flex items-center justify-center gap-1.5`}>
                       <Calculator size={13} strokeWidth={1.75} /> 计算结果
                    </div>
                    <div key={renderResult()} className={`text-6xl md:text-7xl font-black font-mono tracking-tighter ${theme.textHighlight} transition-all animate-in fade-in slide-in-from-bottom-2 duration-300 ease-out`}>
                       {renderResult()}
                    </div>
                    
                    {result.warning ? (
                        <div className="text-sm text-amber-500 font-semibold mt-3 flex items-center justify-center gap-1.5">
                            <AlertTriangle size={15} />
                            {result.warning}
                        </div>
                    ) : (
                        <p className={`text-xs ${theme.textSecondary} mt-2.5 opacity-70`}>
                           *已自动取整为标准档位
                        </p>
                    )}
                 </div>
              </section>
          </div>

       </main>
    </div>
  );
};

export default CameraExposureCalculator;
