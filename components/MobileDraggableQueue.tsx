import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useMotionValue } from 'framer-motion';
import { ChevronDown, ChevronUp, Upload, X } from 'lucide-react';
import { glassPanelStyle, flatDividerClass, flatSecondaryBtnClass } from '../utils/glassTheme';

export interface MobileQueueItem {
  id: string;
  thumbSrc: string;
  name: string;
  badgeText?: string;
  bottomLabel?: string;
  dimmed?: boolean;
}

interface MobileDraggableQueueProps {
  items: MobileQueueItem[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onReorderIds: (orderedIds: string[]) => void;
  onUploadClick: () => void;
  onRemoveId?: (id: string) => void;
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
  onHeightChange?: (heightPx: number) => void;
  isDark: boolean;
  title?: string;
  hint?: string;
  imageFit?: 'cover' | 'contain';
  panelStyle?: React.CSSProperties;
}

export const QUEUE_REORDER_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 33,
  mass: 0.85,
};

export const MobileDraggableQueue: React.FC<MobileDraggableQueueProps> = ({
  items,
  activeId,
  onSelect,
  onReorderIds,
  onUploadClick,
  onRemoveId,
  isOpen,
  onToggleOpen,
  onHeightChange,
  isDark,
  title = '图片列表',
  hint = '长按拖动排序',
  imageFit = 'cover',
  panelStyle,
}) => {
  const [mobileDragId, setMobileDragId] = useState<string | null>(null);
  const [mobileDragBox, setMobileDragBox] = useState<{ w: number; h: number } | null>(null);

  const mobileThumbDragHappenedRef = useRef(false);
  const mobileQueueScrollRef = useRef<HTMLDivElement>(null);
  const mobileQueueDrawerRef = useRef<HTMLDivElement | null>(null);
  const mobileThumbElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const mobileGhostX = useMotionValue(0);
  const mobileGhostY = useMotionValue(0);
  const itemsRef = useRef<MobileQueueItem[]>(items);
  itemsRef.current = items;

  const mobileDragSessionRef = useRef<{
    id: string;
    pointerId: number;
    pointerType: string;
    startClientX: number;
    startClientY: number;
    curClientX: number;
    curClientY: number;
    grabOffsetX: number;
    grabOffsetY: number;
    baseTop: number;
    width: number;
    height: number;
    active: boolean;
    moved: boolean;
    didReorder: boolean;
    longPressTimer: ReturnType<typeof setTimeout> | null;
    rafId: number | null;
    cleanupListeners: (() => void) | null;
  } | null>(null);

  const borderCls = flatDividerClass(isDark);
  const btnCls = flatSecondaryBtnClass(isDark);
  const textHighlight = isDark ? 'text-white' : 'text-[#141416]';
  const textMain = isDark ? 'text-white/85' : 'text-[#141416]';
  const textMuted = isDark ? 'text-white/55' : 'text-[#6e6e78]';
  const resolvedPanelStyle = panelStyle || glassPanelStyle(isDark);

  const stopMobileDragSession = useCallback(() => {
    const session = mobileDragSessionRef.current;
    if (!session) return;
    if (session.longPressTimer) {
      clearTimeout(session.longPressTimer);
      session.longPressTimer = null;
    }
    if (session.rafId !== null) {
      cancelAnimationFrame(session.rafId);
      session.rafId = null;
    }
    session.cleanupListeners?.();
    session.cleanupListeners = null;
    mobileDragSessionRef.current = null;
    setMobileDragId(null);
    setMobileDragBox(null);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopMobileDragSession();
      return;
    }
    if (!activeId) return;
    const raf = requestAnimationFrame(() => {
      mobileThumbElsRef.current.get(activeId)?.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen, activeId, stopMobileDragSession]);

  useLayoutEffect(() => {
    if (!onHeightChange) return;
    if (!isOpen || items.length === 0) {
      onHeightChange(0);
      return;
    }
    const el = mobileQueueDrawerRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) onHeightChange(h);
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => {
      ro.disconnect();
      onHeightChange(0);
    };
  }, [isOpen, items.length, onHeightChange]);

  const setDrawerNode = useCallback(
    (node: HTMLDivElement | null) => {
      mobileQueueDrawerRef.current = node;
      if (!onHeightChange) return;
      if (node) {
        const h = Math.round(node.getBoundingClientRect().height);
        if (h > 0) onHeightChange(h);
      } else {
        onHeightChange(0);
      }
    },
    [onHeightChange]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (typeof window === 'undefined') return;
    const handleOutsidePointerDown = (ev: PointerEvent) => {
      if (window.innerWidth >= 1024) return;
      if (mobileDragSessionRef.current?.active) return;
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const drawerEl = mobileQueueDrawerRef.current;
      if (drawerEl && drawerEl.contains(target)) return;
      if (target.closest('[data-mobile-queue-toggle="true"]')) return;
      if (target.closest('[role="dialog"], [role="listbox"], button, a, input, select, textarea, label, [role="slider"]')) {
        return;
      }
      onToggleOpen(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [isOpen, onToggleOpen]);

  useEffect(() => {
    return () => {
      stopMobileDragSession();
    };
  }, [stopMobileDragSession]);

  const checkMobileDragReorder = useCallback(
    (clientX: number) => {
      const session = mobileDragSessionRef.current;
      if (!session || !session.active) return;
      const ordered = itemsRef.current;
      const fromIdx = ordered.findIndex((item) => item.id === session.id);
      if (fromIdx < 0) return;
      let targetIdx = fromIdx;
      for (let i = 0; i < ordered.length; i++) {
        if (i === fromIdx) continue;
        const el = mobileThumbElsRef.current.get(ordered[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midX = rect.left + rect.width / 2;
        if (i < fromIdx && clientX < midX) {
          targetIdx = Math.min(targetIdx, i);
        } else if (i > fromIdx && clientX > midX) {
          targetIdx = Math.max(targetIdx, i);
        }
      }
      if (targetIdx !== fromIdx) {
        const nextIds = ordered.map((item) => item.id);
        const [moved] = nextIds.splice(fromIdx, 1);
        nextIds.splice(targetIdx, 0, moved);
        onReorderIds(nextIds);
        session.didReorder = true;
      }
    },
    [onReorderIds]
  );

  const handleMobileThumbPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    itemId: string
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = mobileThumbElsRef.current.get(itemId);
    if (!el) return;

    stopMobileDragSession();

    const rect = el.getBoundingClientRect();
    const session = {
      id: itemId,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startClientX: e.clientX,
      startClientY: e.clientY,
      curClientX: e.clientX,
      curClientY: e.clientY,
      grabOffsetX: e.clientX - rect.left,
      grabOffsetY: e.clientY - rect.top,
      baseTop: rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      moved: false,
      didReorder: false,
      longPressTimer: null as ReturnType<typeof setTimeout> | null,
      rafId: null as number | null,
      cleanupListeners: null as (() => void) | null,
    };
    mobileDragSessionRef.current = session;

    const runAutoScrollLoop = () => {
      const s = mobileDragSessionRef.current;
      if (!s || !s.active) return;
      const scrollEl = mobileQueueScrollRef.current;
      if (scrollEl) {
        const sr = scrollEl.getBoundingClientRect();
        const edge = 48;
        let delta = 0;
        if (s.curClientX < sr.left + edge && scrollEl.scrollLeft > 0) {
          delta = -Math.max(2, Math.min(11, (sr.left + edge - s.curClientX) * 0.24));
        } else if (
          s.curClientX > sr.right - edge &&
          scrollEl.scrollLeft < scrollEl.scrollWidth - scrollEl.clientWidth
        ) {
          delta = Math.max(2, Math.min(11, (s.curClientX - (sr.right - edge)) * 0.24));
        }
        if (delta !== 0) {
          scrollEl.scrollLeft += delta;
          checkMobileDragReorder(s.curClientX);
        }
      }
      s.rafId = requestAnimationFrame(runAutoScrollLoop);
    };

    const activateDrag = () => {
      const s = mobileDragSessionRef.current;
      if (!s || s.active) return;
      s.active = true;
      s.moved = true;
      mobileThumbDragHappenedRef.current = true;
      if (s.longPressTimer) {
        clearTimeout(s.longPressTimer);
        s.longPressTimer = null;
      }
      mobileGhostX.set(s.curClientX - s.grabOffsetX);
      mobileGhostY.set(s.baseTop - 4);
      setMobileDragId(s.id);
      setMobileDragBox({ w: s.width, h: s.height });
      window.getSelection()?.removeAllRanges();
      if (s.pointerType === 'touch' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      s.rafId = requestAnimationFrame(runAutoScrollLoop);
    };

    const updateMove = (clientX: number, clientY: number) => {
      const s = mobileDragSessionRef.current;
      if (!s) return;
      s.curClientX = clientX;
      s.curClientY = clientY;
      const dist = Math.hypot(clientX - s.startClientX, clientY - s.startClientY);

      if (!s.active) {
        if (s.pointerType === 'mouse') {
          if (dist >= 5) {
            s.moved = true;
            activateDrag();
          }
        } else if (dist > 8) {
          s.moved = true;
          if (s.longPressTimer) {
            clearTimeout(s.longPressTimer);
            s.longPressTimer = null;
          }
        }
        return;
      }

      mobileGhostX.set(clientX - s.grabOffsetX);
      mobileGhostY.set(s.baseTop - 4);
      checkMobileDragReorder(clientX);
    };

    const onPointerMove = (ev: PointerEvent) => {
      const s = mobileDragSessionRef.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      updateMove(ev.clientX, ev.clientY);
    };

    const onTouchMove = (ev: TouchEvent) => {
      const s = mobileDragSessionRef.current;
      if (!s || !s.active || ev.touches.length === 0) return;
      if (ev.cancelable) ev.preventDefault();
      updateMove(ev.touches[0].clientX, ev.touches[0].clientY);
    };

    const finishSession = (shouldCancel: boolean) => {
      const s = mobileDragSessionRef.current;
      const wasActive = Boolean(s?.active);
      const wasMoved = Boolean(s?.moved);
      stopMobileDragSession();
      if (wasActive || wasMoved || shouldCancel) {
        if (wasActive || wasMoved) {
          mobileThumbDragHappenedRef.current = true;
          setTimeout(() => {
            mobileThumbDragHappenedRef.current = false;
          }, 90);
        }
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const s = mobileDragSessionRef.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      finishSession(false);
    };

    const onPointerCancel = (ev: PointerEvent) => {
      const s = mobileDragSessionRef.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      finishSession(true);
    };

    const onTouchEnd = () => {
      const s = mobileDragSessionRef.current;
      if (!s || s.pointerType !== 'touch') return;
      finishSession(false);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd);
    document.addEventListener('touchcancel', onTouchEnd);

    session.cleanupListeners = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchEnd);
    };

    if (e.pointerType === 'touch') {
      session.longPressTimer = setTimeout(() => {
        const s = mobileDragSessionRef.current;
        if (s && !s.moved && !s.active) {
          activateDrag();
        }
      }, 200);
    }
  };

  if (items.length === 0) return null;

  const draggedIdx = mobileDragId ? items.findIndex((item) => item.id === mobileDragId) : -1;
  const draggedItem = draggedIdx >= 0 ? items[draggedIdx] : null;

  return (
    <>
      <div
        className="lg:hidden absolute bottom-0 inset-x-0 z-30 flex flex-col items-center pointer-events-none"
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onMouseMove={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <AnimatePresence mode="wait" initial={false}>
          {isOpen ? (
            <motion.div
              ref={setDrawerNode}
              key="mobile-queue-open"
              initial={{ opacity: 0.96 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              style={resolvedPanelStyle}
              className={`pointer-events-auto w-full min-w-0 rounded-none border-t border-b-0 ${borderCls}`}
              data-mobile-ignore-scroll="true"
            >
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className={`flex items-center justify-between px-3 py-1.5 border-b ${borderCls}`}>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`text-[11px] font-semibold tabular-nums whitespace-nowrap ${textHighlight}`}>
                      {title} ({items.length})
                    </span>
                    {items.length > 1 && (
                      <span className={`text-[10px] truncate ${textMuted}`}>· {hint}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleOpen(false)}
                    className={`inline-flex items-center gap-0.5 text-[11px] font-medium px-1.5 py-0.5 rounded-[6px] shrink-0 transition-opacity opacity-80 hover:opacity-100 ${textMain}`}
                    title={`收起${title}`}
                    aria-label={`收起${title}`}
                  >
                    <span>收起</span>
                    <ChevronDown size={13} />
                  </button>
                </div>

                <div className="w-full min-w-0 flex items-center pl-2.5 pr-2 py-2 gap-0 overflow-hidden">
                  <div
                    ref={mobileQueueScrollRef}
                    onWheel={(e) => {
                      const el = mobileQueueScrollRef.current;
                      if (!el || el.scrollWidth <= el.clientWidth) return;
                      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                        el.scrollLeft += e.deltaY;
                      }
                    }}
                    style={{
                      WebkitOverflowScrolling: 'touch',
                      touchAction: mobileDragId ? 'none' : 'pan-x',
                    }}
                    className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden no-scrollbar pr-2 flex items-center gap-2 select-none"
                  >
                    {items.map((item, idx) => {
                      const isDraggingThis = mobileDragId === item.id;
                      const isActive = activeId === item.id;
                      return (
                        <motion.div
                          key={item.id}
                          ref={(node) => {
                            if (node) {
                              mobileThumbElsRef.current.set(item.id, node);
                            } else {
                              mobileThumbElsRef.current.delete(item.id);
                            }
                          }}
                          layout="position"
                          transition={QUEUE_REORDER_SPRING}
                          onPointerDown={(e) => handleMobileThumbPointerDown(e, item.id)}
                          onClick={() => {
                            if (mobileThumbDragHappenedRef.current) return;
                            onSelect(item.id);
                          }}
                          className={`relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 cursor-grab active:cursor-grabbing select-none transition-[border-color,opacity,transform] ${
                            imageFit === 'contain' ? (isDark ? 'bg-black/35' : 'bg-black/[0.06]') : ''
                          } ${
                            isDraggingThis
                              ? 'opacity-25 scale-95 border-dashed border-current'
                              : isActive
                                ? isDark
                                  ? 'border-white shadow-md'
                                  : 'border-[#141416] shadow-md'
                                : 'border-transparent opacity-75'
                          }`}
                          title={`${item.name}（长按或拖动可调换顺序）`}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelect(item.id);
                            }
                          }}
                        >
                          <img
                            src={item.thumbSrc}
                            alt={item.name}
                            decoding="async"
                            draggable={false}
                            className={`w-full h-full pointer-events-none select-none transition-all ${
                              imageFit === 'contain' ? 'object-contain p-0.5' : 'object-cover'
                            } ${item.dimmed ? 'grayscale opacity-40' : ''}`}
                          />
                          <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                            {item.badgeText ?? idx + 1}
                          </span>
                          {onRemoveId && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveId(item.id);
                              }}
                              className="absolute top-0.5 right-0.5 w-4 h-4 rounded-[4px] bg-black/70 text-white flex items-center justify-center hover:bg-red-500 transition-colors"
                              title="移除"
                              aria-label="移除"
                            >
                              <X size={10} />
                            </button>
                          )}
                          {item.bottomLabel && (
                            <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-black/65 text-white text-[8px] font-semibold font-mono leading-tight py-0.5 text-center truncate px-0.5">
                              {item.bottomLabel}
                            </span>
                          )}
                        </motion.div>
                      );
                    })}
                  </div>

                  <div className={`relative z-20 shrink-0 flex items-center pl-2 border-l ${borderCls}`}>
                    <button
                      type="button"
                      onClick={onUploadClick}
                      className={`shrink-0 w-12 h-12 rounded-[8px] border border-dashed ${borderCls} ${btnCls} flex items-center justify-center opacity-80 hover:opacity-100 transition-opacity`}
                      title="继续添加图片"
                      aria-label="继续添加图片"
                    >
                      <Upload size={15} />
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          ) : (
            <motion.button
              key="mobile-queue-closed"
              type="button"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => onToggleOpen(true)}
              style={resolvedPanelStyle}
              className={`pointer-events-auto h-7 px-3.5 rounded-t-[10px] border-t border-x border-b-0 ${borderCls} inline-flex items-center gap-1.5 text-[11px] font-medium ${textHighlight}`}
              title={`展开${title}`}
              aria-label={`展开${title}`}
            >
              <ChevronUp size={13} />
              <span>
                {title} ({items.length})
              </span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {typeof document !== 'undefined' &&
        mobileDragId &&
        mobileDragBox &&
        draggedItem &&
        createPortal(
          <motion.div
            style={{
              position: 'fixed',
              left: 0,
              top: 0,
              x: mobileGhostX,
              y: mobileGhostY,
              width: mobileDragBox.w,
              height: mobileDragBox.h,
              zIndex: 120,
              pointerEvents: 'none',
              boxShadow: '0 12px 28px -4px rgba(0, 0, 0, 0.45)',
            }}
            initial={{ scale: 1 }}
            animate={{ scale: 1.09 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className={`rounded-[8px] overflow-hidden border-2 ${
              isDark ? 'border-white bg-black/50' : 'border-[#141416] bg-white/80'
            }`}
          >
            <img
              src={draggedItem.thumbSrc}
              alt={draggedItem.name}
              draggable={false}
              className={`w-full h-full ${imageFit === 'contain' ? 'object-contain p-0.5' : 'object-cover'}`}
            />
            <span className="absolute top-0.5 left-0.5 bg-black/75 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
              {draggedItem.badgeText ?? draggedIdx + 1}
            </span>
          </motion.div>,
          document.body
        )}
    </>
  );
};
