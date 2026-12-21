import React, { useState, useRef, useLayoutEffect, useEffect } from 'react';
import {
  useFloating,
  autoUpdate,
  offset,
  flip,
  shift,
  size,
  useClick,
  useDismiss,
  useRole,
  useInteractions,
  useTransitionStyles,
  useTransitionStatus,
  FloatingPortal,
} from '@floating-ui/react';
import { ChevronDown, Check } from 'lucide-react';
import { glassDropdownStyle } from '../utils/glassTheme';

export interface GlassSelectOption<T extends string | number> {
  value: T;
  label: string;
  desc?: string;
  fontFamily?: string;
}

interface GlassSelectProps<T extends string | number> {
  value: T;
  options: GlassSelectOption<T>[];
  onChange: (val: T) => void;
  isDark: boolean;
  placeholder?: string;
  className?: string;
  menuClassName?: string;
  triggerClassName?: string;
  compact?: boolean;
  direction?: 'down' | 'up';
  centerLabel?: boolean;
}

export function GlassSelect<T extends string | number>({
  value,
  options,
  onChange,
  isDark,
  placeholder = '请选择',
  className = '',
  menuClassName = '',
  triggerClassName = '',
  compact = false,
  direction = 'down',
  centerLabel = false,
}: GlassSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const optRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const prevTargetRef = useRef<number>(-1);

  const [pill, setPill] = useState<{
    top: number;
    bottom: number;
    ready: boolean;
  }>({ top: 0, bottom: 0, ready: false });

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const targetIndex = hoveredIndex !== null ? hoveredIndex : selectedIndex;

  const { refs, floatingStyles, context, placement } = useFloating({
    open,
    onOpenChange: setOpen,
    strategy: 'fixed',
    placement: direction === 'up' ? 'top-start' : 'bottom-start',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(6),
      flip({ padding: 10 }),
      shift({ padding: 10 }),
      size({
        padding: 10,
        apply({ rects, availableHeight, elements }) {
          elements.floating.style.minWidth = `${Math.round(rects.reference.width)}px`;
          elements.floating.style.maxHeight = `${Math.min(272, Math.max(140, availableHeight - 12))}px`;
        },
      }),
    ],
  });

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'listbox' });

  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss, role]);

  const opensUp = placement.startsWith('top');

  // Animate opacity + clipPath (never transform on backdrop element) so frosted-glass blur stays crisp throughout expand/collapse
  const { status } = useTransitionStatus(context, {
    duration: { open: 220, close: 160 },
  });
  const { isMounted, styles: transitionStyles } = useTransitionStyles(context, {
    duration: { open: 220, close: 160 },
    initial: {
      opacity: 0,
      clipPath: opensUp ? 'inset(24% 0% 0% 0% round 16px)' : 'inset(0% 0% 24% 0% round 16px)',
    },
    open: {
      opacity: 1,
      clipPath: 'inset(-2px -2px -2px -2px round 18px)',
    },
    close: {
      opacity: 0,
      clipPath: opensUp ? 'inset(20% 0% 0% 0% round 16px)' : 'inset(0% 0% 20% 0% round 16px)',
    },
    common: {
      transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
  });

  const measurePill = () => {
    const container = listRef.current;
    const btn = targetIndex >= 0 ? optRefs.current[targetIndex] : null;
    if (!container || !btn) {
      setPill((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const top = btn.offsetTop;
    const bottom = Math.max(0, container.offsetHeight - (btn.offsetTop + btn.offsetHeight));
    prevTargetRef.current = targetIndex;
    setPill({ top, bottom, ready: true });
  };

  useEffect(() => {
    if (!isMounted) {
      setHoveredIndex(null);
      prevTargetRef.current = -1;
      setPill((prev) => (prev.ready ? { ...prev, ready: false } : prev));
    }
  }, [isMounted]);

  useLayoutEffect(() => {
    if (!isMounted) return;
    measurePill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMounted, open, targetIndex, options.length]);

  const triggerCls = isDark
    ? 'bg-white/[0.07] hover:bg-white/[0.11] text-white'
    : 'bg-black/[0.055] hover:bg-black/[0.085] text-[#141416]';

  return (
    <div className={`relative ${className}`}>
      <button
        ref={refs.setReference}
        type="button"
        {...getReferenceProps()}
        className={`w-full h-9 flex items-center gap-1.5 border-0 rounded-[10px] transition-colors duration-150 outline-none ${
          compact ? 'px-2.5 text-xs' : 'px-3 text-xs'
        } ${centerLabel ? 'justify-center' : 'justify-between'} ${triggerCls} ${
          open ? (isDark ? 'bg-white/[0.13]' : 'bg-black/[0.10]') : ''
        } ${triggerClassName}`}
      >
        <span
          className={`truncate font-medium ${centerLabel ? 'text-center' : ''}`}
          style={selected?.fontFamily ? { fontFamily: selected.fontFamily } : undefined}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={14}
          strokeWidth={1.75}
          className={`shrink-0 opacity-60 transition-transform duration-200 ${
            open ? 'rotate-180' : 'rotate-0'
          }`}
        />
      </button>

      {isMounted && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            {...getFloatingProps()}
            style={{
              ...floatingStyles,
              ...glassDropdownStyle(isDark),
              ...transitionStyles,
              zIndex: 200,
            }}
            className={`overflow-y-auto no-scrollbar p-1.5 ${menuClassName}`}
          >
            <div
              ref={listRef}
              onMouseLeave={() => setHoveredIndex(null)}
              className="relative transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform:
                  status === 'open'
                    ? 'translateY(0)'
                    : opensUp
                      ? 'translateY(6px)'
                      : 'translateY(-6px)',
              }}
            >
              {pill.ready && (
                <span
                  aria-hidden="true"
                  style={{
                    left: 0,
                    right: 0,
                    top: pill.top,
                    bottom: pill.bottom,
                    transition:
                      'top 170ms cubic-bezier(0.22, 1, 0.36, 1), bottom 170ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className={`absolute pointer-events-none z-0 rounded-[10px] ${
                    isDark ? 'bg-white/[0.14]' : 'bg-black/[0.08]'
                  }`}
                />
              )}

              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHovered = hoveredIndex === idx;
                return (
                  <button
                    key={String(opt.value)}
                    ref={(el) => {
                      optRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onFocus={() => setHoveredIndex(idx)}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`relative z-10 w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-left transition-colors duration-150 ${
                      isSelected
                        ? isDark
                          ? `text-white font-medium ${hoveredIndex !== null && !isHovered ? 'bg-white/[0.06]' : ''}`
                          : `text-[#141416] font-medium ${hoveredIndex !== null && !isHovered ? 'bg-black/[0.035]' : ''}`
                        : isHovered
                          ? isDark
                            ? 'text-white'
                            : 'text-[#141416]'
                          : isDark
                            ? 'text-white/80'
                            : 'text-[#2b2b30]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-[12.5px] leading-snug truncate"
                        style={opt.fontFamily ? { fontFamily: opt.fontFamily } : undefined}
                      >
                        {opt.label}
                      </div>
                      {opt.desc && (
                        <div className="text-[10px] opacity-60 truncate mt-0.5">{opt.desc}</div>
                      )}
                    </div>
                    {isSelected && <Check size={14} strokeWidth={1.85} className="shrink-0 opacity-85" />}
                  </button>
                );
              })}
            </div>
          </div>
        </FloatingPortal>
      )}
    </div>
  );
}

export default GlassSelect;
