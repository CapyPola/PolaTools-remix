import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Crop, RotateCcw, X } from 'lucide-react';
import { glassModalStyle, flatSliderClass, flatPrimaryBtnClass, flatSecondaryBtnClass, flatDividerClass } from '../utils/glassTheme';
import type { PhotoCropState } from '../utils/annualCollageEngine';

interface CollagePhotoCropModalProps {
  src: string;
  name: string;
  aspectRatio: number; // cell width / height
  initialCrop?: PhotoCropState;
  isDark: boolean;
  onConfirm: (cropState: PhotoCropState) => void;
  onResetCrop?: () => void;
  onCancel: () => void;
}

export const CollagePhotoCropModal: React.FC<CollagePhotoCropModalProps> = ({
  src,
  name,
  aspectRatio,
  initialCrop,
  isDark,
  onConfirm,
  onResetCrop,
  onCancel,
}) => {
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [baseDims, setBaseDims] = useState({ w: 0, h: 0 });

  const imgRef = useRef<HTMLImageElement>(null);
  const dragStart = useRef({ x: 0, y: 0 });
  const lastPosition = useRef({ x: 0, y: 0 });
  const lastPinchDist = useRef<number | null>(null);
  const hasInitializedRef = useRef(false);

  const { viewportW, viewportH } = useMemo(() => {
    const ar = Math.max(0.2, aspectRatio || 1);
    const maxW = Math.min(typeof window !== 'undefined' ? window.innerWidth * 0.8 : 420, 420);
    const maxH = Math.min(typeof window !== 'undefined' ? window.innerHeight * 0.52 : 360, 360);
    if (ar >= 1) {
      const w = Math.min(maxW, maxH * ar);
      return { viewportW: Math.round(w), viewportH: Math.round(w / ar) };
    }
    const h = Math.min(maxH, maxW / ar);
    return { viewportW: Math.round(h * ar), viewportH: Math.round(h) };
  }, [aspectRatio]);

  useEffect(() => {
    requestAnimationFrame(() => setIsActive(true));
  }, []);

  const clampPos = (x: number, y: number, curZoom: number, dims: { w: number; h: number }) => {
    const curW = dims.w * curZoom;
    const curH = dims.h * curZoom;
    const maxX = Math.max(0, (curW - viewportW) / 2);
    const maxY = Math.max(0, (curH - viewportH) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  useEffect(() => {
    if (baseDims.w > 0 && isReady) {
      setPosition((prev) => clampPos(prev.x, prev.y, zoom, baseDims));
    }
  }, [zoom, baseDims, isReady]);

  const initImage = (img: HTMLImageElement) => {
    if (hasInitializedRef.current || !img.naturalWidth || !img.naturalHeight) return;
    hasInitializedRef.current = true;
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const vpRatio = viewportW / Math.max(1, viewportH);

    let w: number;
    let h: number;
    if (imgRatio > vpRatio) {
      h = viewportH;
      w = h * imgRatio;
    } else {
      w = viewportW;
      h = w / imgRatio;
    }
    const dims = { w, h };
    setBaseDims(dims);

    if (initialCrop && Math.abs(initialCrop.aspectRatio - aspectRatio) <= 0.025) {
      const z = Math.max(1, Math.min(3, initialCrop.zoom));
      const rx = initialCrop.normX * (w * z);
      const ry = initialCrop.normY * (h * z);
      setZoom(z);
      setPosition(clampPos(rx, ry, z, dims));
    } else {
      setZoom(1);
      setPosition({ x: 0, y: 0 });
    }
    requestAnimationFrame(() => setIsReady(true));
  };

  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      initImage(imgRef.current);
    }
  }, []);

  const closeWithAnim = (cb: () => void) => {
    setIsActive(false);
    setTimeout(cb, 260);
  };

  const handleConfirm = () => {
    const normX = baseDims.w > 0 ? position.x / (baseDims.w * zoom) : 0;
    const normY = baseDims.h > 0 ? position.y / (baseDims.h * zoom) : 0;
    closeWithAnim(() => onConfirm({ zoom, normX, normY, aspectRatio }));
  };

  const textMain = isDark ? 'text-white' : 'text-[#141416]';
  const textMuted = isDark ? 'text-white/55' : 'text-[#6c6c75]';

  return (
    <div
      data-mobile-ignore-scroll="true"
      onClick={() => closeWithAnim(onCancel)}
      className={`fixed inset-0 z-[110] flex items-center justify-center bg-black/65 backdrop-blur-md p-4 transition-opacity duration-250 ${
        isActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={glassModalStyle(isDark)}
        className={`w-full max-w-lg rounded-[20px] overflow-hidden flex flex-col transition-transform duration-250 ${
          isActive ? 'scale-100' : 'scale-95'
        }`}
      >
        {/* Header */}
        <div className={`px-4 py-3 border-b ${flatDividerClass(isDark)} flex items-center justify-between gap-2`}>
          <div className="flex items-center gap-2 min-w-0">
            <Crop size={16} className={textMain} />
            <span className={`text-sm font-semibold truncate ${textMain}`}>单张裁切</span>
            <span className={`text-[11px] truncate max-w-[160px] ${textMuted}`}>{name}</span>
          </div>
          <button
            type="button"
            onClick={() => closeWithAnim(onCancel)}
            className={`p-1.5 rounded-[8px] transition-colors ${isDark ? 'text-white/60 hover:text-white hover:bg-white/10' : 'text-black/55 hover:text-black hover:bg-black/10'}`}
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        {/* Interactive Crop Stage */}
        <div
          className="relative bg-black/45 flex items-center justify-center py-6 px-4 select-none touch-none overflow-hidden"
          onWheel={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const delta = -e.deltaY * 0.0012;
            setZoom((z) => Math.max(1, Math.min(3, z + delta)));
          }}
          onMouseDown={(e) => {
            setIsDragging(true);
            dragStart.current = { x: e.clientX, y: e.clientY };
            lastPosition.current = { ...position };
          }}
          onMouseMove={(e) => {
            if (!isDragging) return;
            e.preventDefault();
            setPosition(
              clampPos(
                lastPosition.current.x + (e.clientX - dragStart.current.x),
                lastPosition.current.y + (e.clientY - dragStart.current.y),
                zoom,
                baseDims
              )
            );
          }}
          onMouseUp={() => setIsDragging(false)}
          onMouseLeave={() => setIsDragging(false)}
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              setIsDragging(true);
              dragStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
              lastPosition.current = { ...position };
            } else if (e.touches.length === 2) {
              setIsDragging(false);
              lastPinchDist.current = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
              );
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 1 && isDragging) {
              setPosition(
                clampPos(
                  lastPosition.current.x + (e.touches[0].clientX - dragStart.current.x),
                  lastPosition.current.y + (e.touches[0].clientY - dragStart.current.y),
                  zoom,
                  baseDims
                )
              );
            } else if (e.touches.length === 2 && lastPinchDist.current !== null) {
              const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
              );
              const delta = dist - lastPinchDist.current;
              setZoom((z) => Math.max(1, Math.min(3, z + delta * 0.005)));
              lastPinchDist.current = dist;
            }
          }}
          onTouchEnd={() => {
            setIsDragging(false);
            lastPinchDist.current = null;
          }}
        >
          <div
            style={{ width: viewportW, height: viewportH }}
            className="relative overflow-hidden rounded-[4px] border border-white/60 shadow-2xl cursor-move bg-black/30"
          >
            <img
              ref={imgRef}
              src={src}
              alt={name}
              draggable={false}
              onLoad={(e) => initImage(e.currentTarget)}
              style={{
                width: baseDims.w || '100%',
                height: baseDims.h || '100%',
                transform: `translate(-50%, -50%) translate(${position.x}px, ${position.y}px) scale(${zoom})`,
                left: '50%',
                top: '50%',
                position: 'absolute',
                maxWidth: 'none',
                opacity: isReady ? 1 : 0,
              }}
              className="pointer-events-none select-none transition-opacity duration-150"
            />
            {/* Rule of thirds guide lines */}
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="border border-white/15" />
              ))}
            </div>
          </div>
        </div>

        {/* Footer Controls */}
        <div className={`px-4 py-3.5 border-t ${flatDividerClass(isDark)} space-y-3`}>
          <div className="flex items-center gap-3">
            <span className={`text-[11px] shrink-0 ${textMuted}`}>缩放</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className={flatSliderClass(isDark)}
            />
            <span className={`text-[11px] font-mono w-10 text-right shrink-0 ${textMain}`}>
              {zoom.toFixed(2)}×
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPosition({ x: 0, y: 0 });
                }}
                className={`h-8 px-2.5 rounded-[8px] text-[11px] font-medium inline-flex items-center gap-1 ${flatSecondaryBtnClass(isDark)}`}
              >
                <RotateCcw size={12} />
                <span>居中复位</span>
              </button>
              {initialCrop && onResetCrop && (
                <button
                  type="button"
                  onClick={() => closeWithAnim(onResetCrop)}
                  className="h-8 px-2.5 rounded-[8px] text-[11px] font-medium text-red-400 hover:bg-red-500/15 transition-colors"
                >
                  清除裁切
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => closeWithAnim(onCancel)}
                className={`h-8 px-3.5 rounded-[8px] text-xs font-medium ${flatSecondaryBtnClass(isDark)}`}
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={`h-8 px-4 rounded-[8px] text-xs font-medium ${flatPrimaryBtnClass(isDark)}`}
              >
                确定裁切
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
