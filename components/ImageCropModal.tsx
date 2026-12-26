import React, { useState, useEffect, useRef, useMemo } from 'react';
import { X, Check, RotateCcw, Crop as CropIcon, Layers } from 'lucide-react';
import { glassModalStyle, flatSecondaryBtnClass, flatPrimaryBtnClass } from '../utils/glassTheme';
import { GlassSwitch } from './GlassSwitch';

export interface NormalizedCropRect {
  x: number; // 0..1 relative to original image width
  y: number; // 0..1 relative to original image height
  w: number; // 0..1
  h: number; // 0..1
}

export interface CropModalImageItem {
  id: string;
  name: string;
  origSrc: string;
  thumbSrc: string;
  origWidth: number;
  origHeight: number;
  cropRect?: NormalizedCropRect | null;
}

interface ImageCropModalProps {
  open: boolean;
  isDark: boolean;
  images: CropModalImageItem[];
  initialImageId: string | null;
  canvasRatio: number; // width / height of current calendar card
  canvasRatioLabel: string;
  initialBatchMode?: boolean;
  onClose: () => void;
  onApply: (results: Record<string, NormalizedCropRect | null>) => void | Promise<void>;
}

interface RatioOption {
  id: string;
  label: string;
  ratio: number | null; // null = free
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

const MIN_NORM = 0.08;

/** Compute the largest centered crop rectangle matching targetRatio (w/h) inside a photo of (imgW, imgH). */
export function computeCenteredCropRect(
  imgW: number,
  imgH: number,
  targetRatio: number
): NormalizedCropRect {
  const safeImgRatio = imgW / Math.max(1, imgH);
  if (safeImgRatio > targetRatio) {
    // Photo is wider than target ratio: crop left/right
    const w = clamp(targetRatio / safeImgRatio, MIN_NORM, 1);
    return { x: (1 - w) / 2, y: 0, w, h: 1 };
  } else {
    // Photo is taller than target ratio: crop top/bottom
    const h = clamp(safeImgRatio / targetRatio, MIN_NORM, 1);
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
}

function isFullRect(r: NormalizedCropRect | null | undefined): boolean {
  if (!r) return true;
  return r.x < 0.002 && r.y < 0.002 && r.w > 0.996 && r.h > 0.996;
}

const ImageCropModal: React.FC<ImageCropModalProps> = ({
  open,
  isDark,
  images,
  initialImageId,
  canvasRatio,
  canvasRatioLabel,
  initialBatchMode = false,
  onClose,
  onApply,
}) => {
  const ratioOptions: RatioOption[] = useMemo(
    () => [
      { id: 'free', label: '自由', ratio: null },
      { id: 'canvas', label: `画布 ${canvasRatioLabel}`, ratio: canvasRatio },
      { id: '1:1', label: '1:1', ratio: 1 },
      { id: '3:4', label: '3:4', ratio: 3 / 4 },
      { id: '4:3', label: '4:3', ratio: 4 / 3 },
      { id: '4:5', label: '4:5', ratio: 4 / 5 },
      { id: '2:3', label: '2:3', ratio: 2 / 3 },
      { id: '3:2', label: '3:2', ratio: 3 / 2 },
      { id: '9:16', label: '9:16', ratio: 9 / 16 },
      { id: '16:9', label: '16:9', ratio: 16 / 9 },
    ],
    [canvasRatio, canvasRatioLabel]
  );

  const [activeId, setActiveId] = useState<string>('');
  const [selectedRatioId, setSelectedRatioId] = useState<string>(initialBatchMode ? 'canvas' : 'free');
  const [draftCrops, setDraftCrops] = useState<Record<string, NormalizedCropRect>>({});
  const [applyAllRatio, setApplyAllRatio] = useState<boolean>(initialBatchMode);
  const [isApplying, setIsApplying] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const imgBoxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    boxW: number;
    boxH: number;
    startRect: NormalizedCropRect;
    lockedRatio: number | null; // px ratio w/h on image
  } | null>(null);

  const activeImg = useMemo(
    () => images.find((im) => im.id === activeId) || images[0] || null,
    [images, activeId]
  );

  const activeRatioObj = useMemo(
    () => ratioOptions.find((r) => r.id === selectedRatioId) || ratioOptions[0],
    [ratioOptions, selectedRatioId]
  );

  // Initialize drafts whenever modal opens
  useEffect(() => {
    if (!open || images.length === 0) return;
    const nextDrafts: Record<string, NormalizedCropRect> = {};
    images.forEach((im) => {
      if (im.cropRect && !isFullRect(im.cropRect)) {
        nextDrafts[im.id] = { ...im.cropRect };
      } else if (initialBatchMode && canvasRatio > 0) {
        nextDrafts[im.id] = computeCenteredCropRect(im.origWidth, im.origHeight, canvasRatio);
      } else {
        nextDrafts[im.id] = { x: 0, y: 0, w: 1, h: 1 };
      }
    });
    setDraftCrops(nextDrafts);
    setSelectedRatioId(initialBatchMode ? 'canvas' : 'free');
    setApplyAllRatio(initialBatchMode);
    setActiveId(
      initialImageId && images.some((i) => i.id === initialImageId)
        ? initialImageId
        : images[0].id
    );
    setIsApplying(false);
  }, [open, images, initialImageId, initialBatchMode, canvasRatio]);

  // Apply aspect ratio selection immediately to active image (or all if applyAllRatio is on)
  const handleSelectRatio = (opt: RatioOption) => {
    setSelectedRatioId(opt.id);
    if (opt.ratio === null || !activeImg) return;
    const targetRatio = opt.ratio;
    setDraftCrops((prev) => {
      const next = { ...prev };
      const targets = applyAllRatio ? images : [activeImg];
      targets.forEach((im) => {
        next[im.id] = computeCenteredCropRect(im.origWidth, im.origHeight, targetRatio);
      });
      return next;
    });
  };

  // One-click apply current ratio to every image (keeping active image's custom framing if matching)
  const handleApplyRatioToAll = () => {
    const targetRatio =
      activeRatioObj.ratio !== null
        ? activeRatioObj.ratio
        : activeImg && draftCrops[activeImg.id]
          ? (draftCrops[activeImg.id].w * activeImg.origWidth) /
            Math.max(1, draftCrops[activeImg.id].h * activeImg.origHeight)
          : canvasRatio;
    setApplyAllRatio(true);
    setDraftCrops((prev) => {
      const next = { ...prev };
      images.forEach((im) => {
        if (activeImg && im.id === activeImg.id && activeRatioObj.ratio === null) {
          return;
        }
        next[im.id] = computeCenteredCropRect(im.origWidth, im.origHeight, targetRatio);
      });
      return next;
    });
  };

  const handleToggleBatch = (nextVal: boolean) => {
    setApplyAllRatio(nextVal);
    if (nextVal && activeRatioObj.ratio !== null) {
      const r = activeRatioObj.ratio;
      setDraftCrops((prev) => {
        const next = { ...prev };
        images.forEach((im) => {
          const cur = prev[im.id];
          const curRatio = cur
            ? (cur.w * im.origWidth) / Math.max(1, cur.h * im.origHeight)
            : 0;
          if (!cur || Math.abs(curRatio - r) > 0.02) {
            next[im.id] = computeCenteredCropRect(im.origWidth, im.origHeight, r);
          }
        });
        return next;
      });
    }
  };

  const handleResetActive = () => {
    if (!activeImg) return;
    setDraftCrops((prev) => ({
      ...prev,
      [activeImg.id]: { x: 0, y: 0, w: 1, h: 1 },
    }));
  };

  const handleResetAll = () => {
    setSelectedRatioId('free');
    setApplyAllRatio(false);
    setDraftCrops((prev) => {
      const next = { ...prev };
      images.forEach((im) => {
        next[im.id] = { x: 0, y: 0, w: 1, h: 1 };
      });
      return next;
    });
  };

  const currentRect: NormalizedCropRect =
    (activeImg && draftCrops[activeImg.id]) || { x: 0, y: 0, w: 1, h: 1 };

  const startDrag = (e: React.PointerEvent, handle: DragHandle) => {
    if (!activeImg || !imgBoxRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const box = imgBoxRef.current.getBoundingClientRect();
    if (box.width < 10 || box.height < 10) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      boxW: box.width,
      boxH: box.height,
      startRect: { ...currentRect },
      lockedRatio: activeRatioObj.ratio,
    };
  };

  useEffect(() => {
    if (!open) return;

    const handleMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || !activeImg) return;
      const dx = (e.clientX - d.startX) / d.boxW;
      const dy = (e.clientY - d.startY) / d.boxH;
      const s = d.startRect;
      const imgRatio = activeImg.origWidth / Math.max(1, activeImg.origHeight);
      // In normalized coords, w/h = (pixelRatio / imgRatio)
      const normRatio = d.lockedRatio !== null ? d.lockedRatio / imgRatio : null;

      if (d.handle === 'move') {
        const nx = clamp(s.x + dx, 0, 1 - s.w);
        const ny = clamp(s.y + dy, 0, 1 - s.h);
        setDraftCrops((prev) => ({
          ...prev,
          [activeImg.id]: { x: nx, y: ny, w: s.w, h: s.h },
        }));
        return;
      }

      let left = s.x;
      let right = s.x + s.w;
      let top = s.y;
      let bottom = s.y + s.h;

      if (d.handle.includes('w')) left = clamp(s.x + dx, 0, right - MIN_NORM);
      if (d.handle.includes('e')) right = clamp(s.x + s.w + dx, left + MIN_NORM, 1);
      if (d.handle.includes('n')) top = clamp(s.y + dy, 0, bottom - MIN_NORM);
      if (d.handle.includes('s')) bottom = clamp(s.y + s.h + dy, top + MIN_NORM, 1);

      let w = right - left;
      let h = bottom - top;

      if (normRatio !== null && normRatio > 0) {
        const isHorizontalEdge = d.handle === 'n' || d.handle === 's';
        const isVerticalEdge = d.handle === 'w' || d.handle === 'e';

        if (isHorizontalEdge) {
          w = h * normRatio;
          if (w > 1) {
            w = 1;
            h = w / normRatio;
          }
          const cx = s.x + s.w / 2;
          left = clamp(cx - w / 2, 0, 1 - w);
          right = left + w;
          if (d.handle === 'n') top = bottom - h;
          else bottom = top + h;
        } else if (isVerticalEdge) {
          h = w / normRatio;
          if (h > 1) {
            h = 1;
            w = h * normRatio;
          }
          const cy = s.y + s.h / 2;
          top = clamp(cy - h / 2, 0, 1 - h);
          bottom = top + h;
          if (d.handle === 'w') left = right - w;
          else right = left + w;
        } else {
          // Corner handle: fit inside dragged axis bounds while preserving anchor corner
          const maxW = d.handle.includes('w') ? right : 1 - left;
          const maxH = d.handle.includes('n') ? bottom : 1 - top;
          if (w / h > normRatio) {
            w = h * normRatio;
          } else {
            h = w / normRatio;
          }
          if (w > maxW) {
            w = maxW;
            h = w / normRatio;
          }
          if (h > maxH) {
            h = maxH;
            w = h * normRatio;
          }
          w = Math.max(MIN_NORM, w);
          h = Math.max(MIN_NORM, h);
          if (d.handle.includes('w')) left = right - w;
          else right = left + w;
          if (d.handle.includes('n')) top = bottom - h;
          else bottom = top + h;
        }
      }

      left = clamp(left, 0, 1 - MIN_NORM);
      top = clamp(top, 0, 1 - MIN_NORM);
      w = clamp(right - left, MIN_NORM, 1 - left);
      h = clamp(bottom - top, MIN_NORM, 1 - top);

      setDraftCrops((prev) => ({
        ...prev,
        [activeImg.id]: { x: left, y: top, w, h },
      }));
    };

    const handleUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [open, activeImg]);

  if (!open || !activeImg) return null;

  const outW = Math.max(1, Math.round(currentRect.w * activeImg.origWidth));
  const outH = Math.max(1, Math.round(currentRect.h * activeImg.origHeight));

  const handleConfirm = async () => {
    setIsApplying(true);
    try {
      const results: Record<string, NormalizedCropRect | null> = {};
      if (applyAllRatio) {
        images.forEach((im) => {
          const r = draftCrops[im.id];
          results[im.id] = !r || isFullRect(r) ? null : r;
        });
      } else {
        // Apply any image whose draft actually changed from its existing cropRect
        images.forEach((im) => {
          const r = draftCrops[im.id];
          if (im.id === activeImg.id) {
            results[im.id] = !r || isFullRect(r) ? null : r;
          } else {
            const origR = im.cropRect || { x: 0, y: 0, w: 1, h: 1 };
            if (
              r &&
              (Math.abs(r.x - origR.x) > 0.002 ||
                Math.abs(r.y - origR.y) > 0.002 ||
                Math.abs(r.w - origR.w) > 0.002 ||
                Math.abs(r.h - origR.h) > 0.002)
            ) {
              results[im.id] = isFullRect(r) ? null : r;
            }
          }
        });
      }
      await onApply(results);
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  const textMain = isDark ? 'text-white' : 'text-[#141416]';
  const textSub = isDark ? 'text-white/60' : 'text-[#66666e]';
  const borderCls = isDark ? 'border-white/[0.1]' : 'border-black/[0.08]';
  const chipActive = isDark
    ? 'bg-white text-[#141416] font-semibold'
    : 'bg-[#141416] text-white font-semibold';
  const chipIdle = isDark
    ? 'bg-white/[0.07] text-white/80 hover:bg-white/[0.13]'
    : 'bg-black/[0.05] text-[#222226] hover:bg-black/[0.1]';

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 backdrop-blur-md p-3 md:p-6"
      onClick={onClose}
    >
      <div
        style={glassModalStyle(isDark)}
        className={`w-full max-w-4xl max-h-[92vh] rounded-[20px] flex flex-col overflow-hidden ${textMain}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`flex items-center justify-between px-5 py-3.5 border-b ${borderCls} shrink-0`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <CropIcon size={16} className="shrink-0 opacity-80" />
            <h3 className="text-sm font-semibold truncate">
              {applyAllRatio && images.length > 1 ? `图片裁切 · 统一比例 (${images.length} 张)` : '图片裁切'}
            </h3>
            <span className={`hidden sm:inline text-[11px] font-mono ${textSub} truncate`}>
              {activeImg.name} · {outW} × {outH} px
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors ${isDark ? 'hover:bg-white/10' : 'hover:bg-black/10'}`}
            title="关闭"
          >
            <X size={16} />
          </button>
        </div>

        {/* Aspect Ratio & Batch Controls */}
        <div className={`px-5 py-3 border-b ${borderCls} shrink-0 space-y-2.5`}>
          <div className="flex flex-wrap items-center gap-1.5">
            {ratioOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectRatio(opt)}
                className={`px-2.5 py-1 rounded-[8px] text-[11px] transition-colors whitespace-nowrap ${
                  selectedRatioId === opt.id ? chipActive : chipIdle
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-3">
              {images.length > 1 && (
                <div className="flex items-center gap-2 select-none">
                  <GlassSwitch
                    checked={applyAllRatio}
                    onChange={(next) => handleToggleBatch(next)}
                    isDark={isDark}
                    ariaLabel={`同步应用比例至全部 ${images.length} 张`}
                  />
                  <span>同步应用比例至全部 {images.length} 张</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {images.length > 1 && (
                <button
                  type="button"
                  onClick={handleApplyRatioToAll}
                  className={`px-2.5 py-1 rounded-[8px] text-[11px] inline-flex items-center gap-1 ${flatSecondaryBtnClass(isDark)}`}
                  title="以当前比例对全部图片一键居中裁切"
                >
                  <Layers size={12} /> 居中裁切全部
                </button>
              )}
              <button
                type="button"
                onClick={handleResetActive}
                className={`px-2.5 py-1 rounded-[8px] text-[11px] inline-flex items-center gap-1 ${flatSecondaryBtnClass(isDark)}`}
              >
                <RotateCcw size={12} /> 重置当前
              </button>
              {images.length > 1 && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className={`px-2.5 py-1 rounded-[8px] text-[11px] ${flatSecondaryBtnClass(isDark)}`}
                >
                  全部恢复原图
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Crop Canvas Area */}
        <div
          ref={stageRef}
          className="flex-1 min-h-[260px] max-h-[54vh] flex items-center justify-center p-4 sm:p-6 bg-black/35 overflow-hidden select-none touch-none"
        >
          <div
            ref={imgBoxRef}
            className="relative inline-block max-w-full max-h-full leading-none"
            style={{ lineHeight: 0 }}
          >
            <img
              src={activeImg.origSrc}
              alt={activeImg.name}
              draggable={false}
              className="block max-w-full max-h-[46vh] w-auto h-auto pointer-events-none select-none rounded-[2px]"
            />

            {/* Dimmed outer mask (4 strips around crop box) */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 bg-black/55"
              style={{ height: `${currentRect.y * 100}%` }}
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55"
              style={{ height: `${Math.max(0, 1 - currentRect.y - currentRect.h) * 100}%` }}
            />
            <div
              className="pointer-events-none absolute left-0 bg-black/55"
              style={{
                top: `${currentRect.y * 100}%`,
                height: `${currentRect.h * 100}%`,
                width: `${currentRect.x * 100}%`,
              }}
            />
            <div
              className="pointer-events-none absolute right-0 bg-black/55"
              style={{
                top: `${currentRect.y * 100}%`,
                height: `${currentRect.h * 100}%`,
                width: `${Math.max(0, 1 - currentRect.x - currentRect.w) * 100}%`,
              }}
            />

            {/* Interactive Crop Box */}
            <div
              onPointerDown={(e) => startDrag(e, 'move')}
              className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)] cursor-move"
              style={{
                left: `${currentRect.x * 100}%`,
                top: `${currentRect.y * 100}%`,
                width: `${currentRect.w * 100}%`,
                height: `${currentRect.h * 100}%`,
              }}
            >
              {/* Rule of thirds grid */}
              <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/35" />
              <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/35" />
              <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/35" />
              <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/35" />

              {/* Corner handles */}
              {(['nw', 'ne', 'sw', 'se'] as DragHandle[]).map((h) => {
                const posCls =
                  h === 'nw'
                    ? '-top-2 -left-2 cursor-nwse-resize'
                    : h === 'ne'
                      ? '-top-2 -right-2 cursor-nesw-resize'
                      : h === 'sw'
                        ? '-bottom-2 -left-2 cursor-nesw-resize'
                        : '-bottom-2 -right-2 cursor-nwse-resize';
                return (
                  <div
                    key={h}
                    onPointerDown={(e) => startDrag(e, h)}
                    className={`absolute w-4 h-4 rounded-[3px] bg-white border border-black/40 shadow ${posCls}`}
                  />
                );
              })}

              {/* Edge handles */}
              <div
                onPointerDown={(e) => startDrag(e, 'n')}
                className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-7 h-2 rounded-full bg-white/90 border border-black/30 cursor-ns-resize"
              />
              <div
                onPointerDown={(e) => startDrag(e, 's')}
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-7 h-2 rounded-full bg-white/90 border border-black/30 cursor-ns-resize"
              />
              <div
                onPointerDown={(e) => startDrag(e, 'w')}
                className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2 h-7 rounded-full bg-white/90 border border-black/30 cursor-ew-resize"
              />
              <div
                onPointerDown={(e) => startDrag(e, 'e')}
                className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-2 h-7 rounded-full bg-white/90 border border-black/30 cursor-ew-resize"
              />
            </div>
          </div>
        </div>

        {/* Multi-image switcher strip */}
        {images.length > 1 && (
          <div className={`px-5 py-2.5 border-t ${borderCls} flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0`}>
            {images.map((im, idx) => {
              const draft = draftCrops[im.id];
              const modified = draft && !isFullRect(draft);
              const isSelected = im.id === activeImg.id;
              return (
                <button
                  key={im.id}
                  type="button"
                  onClick={() => setActiveId(im.id)}
                  className={`relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 transition-all ${
                    isSelected
                      ? isDark
                        ? 'border-white scale-105'
                        : 'border-[#141416] scale-105'
                      : 'border-transparent opacity-65 hover:opacity-100'
                  }`}
                  title={im.name}
                >
                  <img
                    src={im.thumbSrc}
                    alt={im.name}
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-mono px-1 rounded-[3px] leading-tight">
                    {idx + 1}
                  </span>
                  {modified && (
                    <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                      <Check size={9} strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div className={`px-5 py-3 border-t ${borderCls} flex items-center justify-between gap-3 shrink-0`}>
          <p className={`text-[11px] ${textSub}`}>
            拖动框内可调整取景位置，拖动四角或边缘可缩放选区（无损保留原图，可随时重新裁切）
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className={`h-8 px-4 rounded-[10px] text-xs font-medium ${flatSecondaryBtnClass(isDark)}`}
            >
              取消
            </button>
            <button
              type="button"
              disabled={isApplying}
              onClick={handleConfirm}
              className={`h-8 px-4 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 ${flatPrimaryBtnClass(isDark)}`}
            >
              <Check size={13} />
              {isApplying ? '裁切处理中...' : applyAllRatio && images.length > 1 ? `应用到全部 (${images.length})` : '确认裁切'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImageCropModal;
