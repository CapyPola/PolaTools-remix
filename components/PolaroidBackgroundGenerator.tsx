
import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import { Reorder, motion, useMotionValue, animate as animateMotionValue } from 'framer-motion';
import { ArrowLeft, Upload, Download, RefreshCw, Layout, Trash2, Image as ImageIcon, Palette, Crop, X, Maximize, Sliders, MousePointer2, RotateCw, Loader2 } from 'lucide-react';
import { glassPanelStyle, glassPreviewStyle, glassHeaderStyle, glassModalStyle, glassFloatingBarStyle, glassFullscreenBackdropStyle, FULLSCREEN_CLOSE_BTN_CLASS, fullscreenContentAnimClass, flatInputClass, flatSurfaceClass, flatSliderClass, flatPrimaryBtnClass, flatDividerClass, UNIFIED_SETTINGS_WIDTH } from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassColorPicker } from './GlassColorPicker';
import { CollapsibleSection } from './CollapsibleSection';
import { MobileDraggableQueue, QUEUE_REORDER_SPRING } from './MobileDraggableQueue';
import { useCachedState } from '../utils/toolCache';
import { renderBlurredCoverBuffer, applyFastCanvasBlur } from '../utils/blurCanvas';

const MotionReorderGroup = Reorder.Group as unknown as React.ComponentType<any>;
const MotionReorderItem = Reorder.Item as unknown as React.ComponentType<any>;
const MotionDiv = motion.div as unknown as React.ComponentType<any>;

const GRID_TILE_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.82,
};

// --- GLOBAL DECLARATION FOR JSZip ---
declare global {
  interface Window {
    JSZip: any;
  }
}

interface PolaroidBackgroundGeneratorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

// --- SCATTER MODE TYPES ---
interface LoadedImage {
  id: string;
  element: HTMLImageElement;
  src: string; // Original Source URL
  name: string; // File Name
  x: number;
  y: number;
  rotation: number;
  scale: number;
  zIndex: number;
  // Dimensions for hit detection (calculated during draw or load)
  width?: number;
  height?: number;
}

// --- CROP STATE (Normalized so it survives resize & ratio changes) ---
interface BgCropState {
    zoom: number;
    normX: number; // position.x / (baseDims.w * zoom)
    normY: number; // position.y / (baseDims.h * zoom)
    aspectRatio: number;
}

// --- WALLPAPER MODE TYPES ---
interface WallpaperImage {
    id: string;
    src: string;
    img: HTMLImageElement;
    width: number;
    height: number;
    name: string;
    offset: { x: number, y: number }; // Percentage offset from center
    bgSrc?: string;
    bgElement?: HTMLImageElement;
    bgCrop?: BgCropState;
}

// --- GRID MODE TYPES ---
type GridTileAspectId = '1:1' | '8.8:10.8' | '5.4:6.7';

const GRID_TILE_ASPECTS: { id: GridTileAspectId; label: string; sub: string; ratio: number }[] = [
    { id: '1:1', label: '1:1', sub: '方形', ratio: 1 },
    { id: '8.8:10.8', label: '8.8:10.8', sub: 'i-Type', ratio: 8.8 / 10.8 },
    { id: '5.4:6.7', label: '5.4:6.7', sub: 'Go', ratio: 5.4 / 6.7 },
];

interface GridImage {
    id: string;
    src: string; // Original Source URL (preserved for non-destructive re-crop)
    previewSrc?: string; // Lightweight GPU-friendly preview texture with alpha
    element: HTMLImageElement;
    croppedSrc?: string;
    croppedPreviewSrc?: string;
    croppedElement?: HTMLImageElement;
    cropState?: BgCropState;
    name: string;
}

const createPreviewThumbUrl = (img: HTMLImageElement, maxDim = 640): Promise<string | undefined> => {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return Promise.resolve(undefined);
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.resolve(undefined);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return new Promise((resolve) => {
        canvas.toBlob(
            (blob) => resolve(blob ? URL.createObjectURL(blob) : undefined),
            'image/webp',
            0.9
        );
    });
};

// --- WALLPAPER MODE PRESETS (Updated to 4K / High Res) ---
const WALLPAPER_SIZES = [
    { id: '9:16', name: '手机 (9:16)', w: 2160, h: 3840, aspect: '9/16' }, // 4K Portrait
    { id: '3:4', name: '平板 (3:4)', w: 3024, h: 4032, aspect: '3/4' },   // 12MP Standard
    { id: '1:1', name: '方形 (1:1)', w: 3000, h: 3000, aspect: '1/1' },
    { id: '4:5', name: '社媒 (4:5)', w: 3200, h: 4000, aspect: '4/5' },
    { id: '2:3', name: '相机 (2:3)', w: 2666, h: 4000, aspect: '2/3' },
    { id: '5:7', name: '相纸 (5:7)', w: 2857, h: 4000, aspect: '5/7' },
];

const computeGridLayout = (
    width: number,
    height: number,
    tileRatio: number,
    gridScale: number,
    gridGap: number
) => {
    const scaleUnit = Math.min(width, height) / 1000;
    const baseGap = gridGap * scaleUnit;
    const maxAvailW = width * 0.94;
    const maxAvailH = height * 0.94;
    const gap = Math.min(baseGap, maxAvailW * 0.18, maxAvailH * 0.18);
    const maxTileW = Math.max(
        4,
        Math.min(
            (maxAvailW - 2 * gap) / 3,
            ((maxAvailH - 2 * gap) / 3) * tileRatio
        )
    );
    const tileW = maxTileW * gridScale;
    const tileH = tileW / tileRatio;
    const totalW = tileW * 3 + gap * 2;
    const totalH = tileH * 3 + gap * 2;
    const startX = (width - totalW) / 2;
    const startY = (height - totalH) / 2;
    return { tileW, tileH, gap, startX, startY, totalW, totalH, scaleUnit };
};

// --- HELPER: Hit Detection for Rotated Rect ---
const isPointInRotatedRect = (x: number, y: number, rectX: number, rectY: number, rectW: number, rectH: number, rotationDeg: number) => {
    // Translate point to rectangle center
    const cx = rectX; 
    const cy = rectY;
    
    // Rotate point backwards around center
    const rad = -rotationDeg * (Math.PI / 180);
    const dx = x - cx;
    const dy = y - cy;
    
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    
    // Check if point is within unrotated rectangle bounds
    const halfW = rectW / 2;
    const halfH = rectH / 2;
    
    return rx >= -halfW && rx <= halfW && ry >= -halfH && ry <= halfH;
};

// --- FLUID INTERACTIVE GRID TILE (zero React re-renders during pointer drag) ---
interface GridPreviewTileProps {
    id: string;
    name: string;
    index: number;
    tileSrc: string;
    slotX: number;
    slotY: number;
    tileW: number;
    tileH: number;
    radiusPx: number;
    dropShadowCss: string;
    isSelected: boolean;
    isDragged: boolean;
    onDragStartTile: (id: string) => void;
    onDragMoveTile: (id: string, centerX: number, centerY: number) => void;
    onDragEndTile: (id: string) => void;
}

const GridPreviewTile = React.memo<GridPreviewTileProps>(({
    id,
    name,
    index,
    tileSrc,
    slotX,
    slotY,
    tileW,
    tileH,
    radiusPx,
    dropShadowCss,
    isSelected,
    isDragged,
    onDragStartTile,
    onDragMoveTile,
    onDragEndTile,
}) => {
    const mvX = useMotionValue(slotX);
    const mvY = useMotionValue(slotY);
    const mvScale = useMotionValue(1);
    const isDraggingLocalRef = useRef(false);
    const latestSlotRef = useRef({ x: slotX, y: slotY });
    latestSlotRef.current = { x: slotX, y: slotY };
    const animXRef = useRef<{ stop: () => void } | null>(null);
    const animYRef = useRef<{ stop: () => void } | null>(null);
    const cleanupListenersRef = useRef<(() => void) | null>(null);
    const callbacksRef = useRef({ id, tileW, tileH, onDragMoveTile, onDragEndTile });
    callbacksRef.current = { id, tileW, tileH, onDragMoveTile, onDragEndTile };

    // Smoothly animate to slot position whenever order/layout changes (unless currently dragging this tile)
    useLayoutEffect(() => {
        if (isDraggingLocalRef.current) return;
        animXRef.current?.stop();
        animYRef.current?.stop();
        const animX = animateMotionValue(mvX, slotX, GRID_TILE_SPRING);
        const animY = animateMotionValue(mvY, slotY, GRID_TILE_SPRING);
        animXRef.current = animX;
        animYRef.current = animY;
        return () => {
            animX.stop();
            animY.stop();
        };
    }, [slotX, slotY, mvX, mvY]);

    useEffect(() => {
        const animScale = animateMotionValue(mvScale, isDragged ? 1.04 : 1, GRID_TILE_SPRING);
        return () => animScale.stop();
    }, [isDragged, mvScale]);

    useEffect(() => {
        return () => {
            cleanupListenersRef.current?.();
            cleanupListenersRef.current = null;
        };
    }, []);

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.stopPropagation();
        e.preventDefault();

        // Clean up any stale drag session first (e.g. rapid multi-touch)
        cleanupListenersRef.current?.();
        cleanupListenersRef.current = null;

        animXRef.current?.stop();
        animYRef.current?.stop();
        animXRef.current = null;
        animYRef.current = null;

        isDraggingLocalRef.current = true;
        onDragStartTile(id);

        const pointerId = e.pointerId;
        const startClientX = e.clientX;
        const startClientY = e.clientY;
        const slotStartX = mvX.get();
        const slotStartY = mvY.get();
        let hasMoved = false;
        let finished = false;
        const captureEl = e.currentTarget;

        try {
            captureEl.setPointerCapture(pointerId);
        } catch {}

        const finish = () => {
            if (finished) return;
            finished = true;
            cleanupListenersRef.current?.();
            cleanupListenersRef.current = null;
            try {
                if (captureEl.hasPointerCapture?.(pointerId)) {
                    captureEl.releasePointerCapture(pointerId);
                }
            } catch {}
            isDraggingLocalRef.current = false;
            callbacksRef.current.onDragEndTile(callbacksRef.current.id);
            animXRef.current?.stop();
            animYRef.current?.stop();
            animXRef.current = animateMotionValue(mvX, latestSlotRef.current.x, GRID_TILE_SPRING);
            animYRef.current = animateMotionValue(mvY, latestSlotRef.current.y, GRID_TILE_SPRING);
        };

        const onWindowPointerMove = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId || finished) return;
            const dx = ev.clientX - startClientX;
            const dy = ev.clientY - startClientY;
            if (!hasMoved && Math.hypot(dx, dy) < 4) return;
            hasMoved = true;

            const nextX = slotStartX + dx;
            const nextY = slotStartY + dy;
            mvX.set(nextX);
            mvY.set(nextY);
            callbacksRef.current.onDragMoveTile(
                callbacksRef.current.id,
                nextX + callbacksRef.current.tileW / 2,
                nextY + callbacksRef.current.tileH / 2
            );
        };

        const onWindowPointerUp = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            finish();
        };

        const onWindowBlur = () => {
            finish();
        };

        window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
        window.addEventListener('pointerup', onWindowPointerUp);
        window.addEventListener('pointercancel', onWindowPointerUp);
        window.addEventListener('blur', onWindowBlur);

        cleanupListenersRef.current = () => {
            window.removeEventListener('pointermove', onWindowPointerMove);
            window.removeEventListener('pointerup', onWindowPointerUp);
            window.removeEventListener('pointercancel', onWindowPointerUp);
            window.removeEventListener('blur', onWindowBlur);
        };
    };

    return (
        <MotionDiv
            data-mobile-ignore-scroll="true"
            style={{
                position: 'absolute',
                left: 0,
                top: 0,
                x: mvX,
                y: mvY,
                scale: mvScale,
                width: tileW,
                height: tileH,
                borderRadius: radiusPx,
                zIndex: isDragged ? 30 : isSelected ? 15 : 5,
                touchAction: 'none',
                WebkitTouchCallout: 'none',
                WebkitUserSelect: 'none',
                cursor: isDragged ? 'grabbing' : 'grab',
                willChange: 'transform',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
            }}
            onPointerDown={handlePointerDown}
            onContextMenu={(e: React.MouseEvent) => e.preventDefault()}
        >
            <img
                src={tileSrc}
                alt={name}
                decoding="async"
                draggable={false}
                className="w-full h-full object-cover block pointer-events-none select-none [-webkit-user-drag:none]"
                style={{
                    borderRadius: radiusPx,
                    filter: dropShadowCss === 'none' ? undefined : dropShadowCss,
                    transform: 'translateZ(0)',
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                }}
            />

            {/* Animated selection ring & slot badge */}
            <div
                className={`absolute inset-0 pointer-events-none transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isSelected ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.94]'
                }`}
                style={{
                    borderRadius: radiusPx,
                    boxShadow:
                        'inset 0 0 0 2.5px #ffffff, 0 0 0 1.5px rgba(0, 0, 0, 0.72)',
                }}
            >
                <span className="absolute top-1.5 left-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-white text-[#141416] text-[10px] font-bold font-mono flex items-center justify-center shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                    {index + 1}
                </span>
            </div>
        </MotionDiv>
    );
});

// --- BACKGROUND CROP MODAL ---
const BackgroundCropModal: React.FC<{
    image: WallpaperImage;
    aspectRatio: number; // width / height
    initialCrop?: BgCropState;
    onConfirm: (blob: Blob, cropState: BgCropState) => void;
    onCancel: () => void;
    isDark: boolean;
    title?: string;
    preserveAlpha?: boolean;
}> = ({ image, aspectRatio, initialCrop, onConfirm, onCancel, isDark, title = '裁切背景图', preserveAlpha = false }) => {
    const [zoom, setZoom] = useState(1);
    const [position, setPosition] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [isActive, setIsActive] = useState(false);
    const [isReady, setIsReady] = useState(false);
    
    // Viewport dimensions
    const MAX_VIEWPORT_HEIGHT = 400;
    const MAX_VIEWPORT_WIDTH = 600; 
    
    const imgRef = useRef<HTMLImageElement>(null);
    const dragStart = useRef({ x: 0, y: 0 });
    const lastPosition = useRef({ x: 0, y: 0 });
    const lastPinchDist = useRef<number | null>(null);
    const hasInitializedRef = useRef(false);

    const { viewportW, viewportH } = useMemo(() => {
        if (aspectRatio > 1) {
            const w = Math.min(window.innerWidth * 0.85, MAX_VIEWPORT_WIDTH);
            return { viewportW: w, viewportH: w / aspectRatio };
        } else {
            const h = Math.min(window.innerHeight * 0.55, MAX_VIEWPORT_HEIGHT);
            return { viewportW: h * aspectRatio, viewportH: h };
        }
    }, [aspectRatio]);

    const [baseDims, setBaseDims] = useState({ w: 0, h: 0 });

    useEffect(() => { requestAnimationFrame(() => setIsActive(true)); }, []);

    const clampPositionWithDims = (x: number, y: number, currentZoom: number, dims: { w: number; h: number }) => {
        const currentW = dims.w * currentZoom;
        const currentH = dims.h * currentZoom;
        const maxX = Math.max(0, (currentW - viewportW) / 2);
        const maxY = Math.max(0, (currentH - viewportH) / 2);
        return { 
            x: Math.max(-maxX, Math.min(maxX, x)), 
            y: Math.max(-maxY, Math.min(maxY, y)) 
        };
    };

    const clampPosition = (x: number, y: number, currentZoom: number) => {
        return clampPositionWithDims(x, y, currentZoom, baseDims);
    };

    useEffect(() => {
        if (baseDims.w > 0 && isReady) {
            setPosition(prev => clampPositionWithDims(prev.x, prev.y, zoom, baseDims));
        }
    }, [zoom, baseDims, isReady]);

    const handleClose = (cb: () => void) => {
        setIsActive(false);
        setTimeout(cb, 300);
    };

    const initImageCrop = (img: HTMLImageElement) => {
        if (hasInitializedRef.current || !img.naturalWidth || !img.naturalHeight) return;
        hasInitializedRef.current = true;

        const imgRatio = img.naturalWidth / img.naturalHeight;
        const vpRatio = viewportW / viewportH;

        let w, h;
        if (imgRatio > vpRatio) {
            h = viewportH;
            w = h * imgRatio;
        } else {
            w = viewportW;
            h = w / imgRatio;
        }
        const dims = { w, h };
        setBaseDims(dims);

        if (initialCrop) {
            const restoredZoom = Math.max(1, Math.min(3, initialCrop.zoom));
            const rawX = initialCrop.normX * (w * restoredZoom);
            const rawY = initialCrop.normY * (h * restoredZoom);
            const clamped = clampPositionWithDims(rawX, rawY, restoredZoom, dims);
            setZoom(restoredZoom);
            setPosition(clamped);
        } else {
            setZoom(1);
            setPosition({ x: 0, y: 0 });
        }

        requestAnimationFrame(() => setIsReady(true));
    };

    const onImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
        initImageCrop(e.currentTarget);
    };

    useEffect(() => {
        if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
            initImageCrop(imgRef.current);
        }
    }, []);

    const handleResetCrop = () => {
        setZoom(1);
        setPosition({ x: 0, y: 0 });
    };

    const handleMouseDown = (e: React.MouseEvent) => {
        setIsDragging(true);
        dragStart.current = { x: e.clientX, y: e.clientY };
        lastPosition.current = { ...position };
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isDragging) return;
        e.preventDefault();
        const dx = e.clientX - dragStart.current.x;
        const dy = e.clientY - dragStart.current.y;
        const newX = lastPosition.current.x + dx;
        const newY = lastPosition.current.y + dy;
        setPosition(clampPosition(newX, newY, zoom));
    };

    const handleMouseUp = () => setIsDragging(false);

    const handleWheel = (e: React.WheelEvent) => {
        e.stopPropagation();
        e.preventDefault();
        const delta = -e.deltaY * 0.001; 
        setZoom(z => Math.max(1, Math.min(3, z + delta)));
    };

    const handleTouchStart = (e: React.TouchEvent) => {
        if (e.touches.length === 1) {
            setIsDragging(true);
            dragStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            lastPosition.current = { ...position };
        } else if (e.touches.length === 2) {
            setIsDragging(false);
            const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            lastPinchDist.current = dist;
        }
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        if (e.touches.length === 1 && isDragging) {
            const dx = e.touches[0].clientX - dragStart.current.x;
            const dy = e.touches[0].clientY - dragStart.current.y;
            const newX = lastPosition.current.x + dx;
            const newY = lastPosition.current.y + dy;
            setPosition(clampPosition(newX, newY, zoom));
        } else if (e.touches.length === 2 && lastPinchDist.current !== null) {
            const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            const delta = dist - lastPinchDist.current;
            setZoom(z => Math.max(1, Math.min(3, z + delta * 0.005)));
            lastPinchDist.current = dist;
        }
    };

    const handleTouchEnd = () => {
        setIsDragging(false);
        lastPinchDist.current = null;
    };

    const performCrop = () => {
        if (!imgRef.current) return;
        const canvas = document.createElement('canvas');
        const outputW = 3000; 
        const outputH = 3000 / aspectRatio;
        canvas.width = outputW;
        canvas.height = outputH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        if (preserveAlpha) {
            ctx.clearRect(0, 0, outputW, outputH);
        } else {
            ctx.fillStyle = '#000'; 
            ctx.fillRect(0, 0, outputW, outputH);
        }
        
        const scaleToCanvas = outputW / viewportW;
        ctx.translate(outputW / 2, outputH / 2);
        ctx.translate(position.x * scaleToCanvas, position.y * scaleToCanvas);
        ctx.scale(zoom, zoom);
        
        const img = imgRef.current;
        const drawW = baseDims.w * scaleToCanvas;
        const drawH = baseDims.h * scaleToCanvas;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        
        const normX = baseDims.w > 0 ? position.x / (baseDims.w * zoom) : 0;
        const normY = baseDims.h > 0 ? position.y / (baseDims.h * zoom) : 0;
        const cropState: BgCropState = { zoom, normX, normY, aspectRatio };

        canvas.toBlob(
            (blob) => {
                if (blob) handleClose(() => onConfirm(blob, cropState));
            },
            preserveAlpha ? 'image/png' : 'image/jpeg',
            preserveAlpha ? undefined : 0.98
        );
    };

    const modalBg = isDark ? 'bg-[#1a1a1a] border-white/10' : 'bg-white border-gray-200';
    const textMain = isDark ? 'text-white' : 'text-slate-900';
    const textSec = isDark ? 'text-white/60' : 'text-slate-500';
    const border = isDark ? 'border-white/10' : 'border-gray-100';
    const btnCancel = isDark ? 'bg-white/[0.08] text-white/85 hover:bg-white/[0.14]' : 'bg-black/[0.055] text-[#141416] hover:bg-black/[0.095]';
    const btnConfirm = isDark ? 'bg-[#f4f4f5] text-[#141416] hover:bg-white' : 'bg-[#141416] text-white hover:bg-[#2a2a30]';
    const sliderBg = isDark ? 'bg-white/[0.16]' : 'bg-black/[0.12]';
    const sliderThumb = isDark ? '[&::-webkit-slider-thumb]:bg-[#f4f4f5]' : '[&::-webkit-slider-thumb]:bg-[#141416]';

    return (
        <div className={`fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 transition-opacity duration-300 ${isActive ? 'opacity-100' : 'opacity-0'}`}>
            <div style={glassModalStyle(isDark)} className={`rounded-[24px] overflow-hidden flex flex-col max-w-2xl w-full transition-transform duration-300 ${isActive ? 'scale-100' : 'scale-95'}`}>
                <div className={`p-4 border-b ${border} flex justify-between items-center`}>
                    <h3 className={`${textMain} font-bold flex items-center gap-2`}><Crop size={18} /> {title}</h3>
                    <button onClick={() => handleClose(onCancel)} className={`${textSec} hover:${textMain}`}><X size={20} /></button>
                </div>
                
                <div 
                    className="flex-1 bg-black/50 relative overflow-hidden flex items-center justify-center min-h-[300px] touch-none cursor-move"
                    onMouseDown={handleMouseDown} 
                    onMouseMove={handleMouseMove} 
                    onMouseUp={handleMouseUp} 
                    onMouseLeave={handleMouseUp}
                    onWheel={handleWheel}
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                >
                    <div style={{ width: viewportW, height: viewportH }} className="relative border-2 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,0.7)] z-10 pointer-events-none">
                        <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-30">
                            {[...Array(9)].map((_, i) => <div key={i} className="border border-white/20"></div>)}
                        </div>
                    </div>
                    <div 
                        className={`absolute flex items-center justify-center will-change-transform ${isReady && !isDragging ? 'transition-transform duration-[50ms] ease-linear' : ''} ${isReady ? 'opacity-100' : 'opacity-0'}`}
                        style={{ 
                            transform: `translate(${position.x}px, ${position.y}px) scale(${zoom})`,
                            width: viewportW, height: viewportH 
                        }}
                    >
                       <img 
                           ref={imgRef} src={image.src} alt="Crop Target" draggable={false} onLoad={onImageLoad}
                           style={{ width: baseDims.w > 0 ? baseDims.w : 'auto', height: baseDims.h > 0 ? baseDims.h : 'auto', maxWidth: 'none', maxHeight: 'none', pointerEvents: 'none' }}
                        />
                    </div>
                </div>

                <div className={`p-4 ${isDark ? 'bg-[#1a1a1a]' : 'bg-white'} space-y-4`}>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <span className={`text-xs ${textSec}`}>缩放 ({Math.round(zoom * 100)}%)</span>
                            <button
                                onClick={handleResetCrop}
                                disabled={zoom === 1 && position.x === 0 && position.y === 0}
                                className={`text-xs px-2 py-1 rounded-lg transition-colors flex items-center gap-1 shrink-0 disabled:opacity-30 disabled:cursor-not-allowed ${btnCancel}`}
                                title="重置裁切区域"
                            >
                                <RefreshCw size={12} /> 重置
                            </button>
                        </div>
                        <input 
                            type="range" min="1" max="3" step="0.01" value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))} 
                            className={flatSliderClass(isDark)} 
                        />
                    </div>
                    <div className="flex gap-3">
                        <button onClick={() => handleClose(onCancel)} className={`flex-1 py-2.5 rounded-xl font-medium text-sm transition-colors ${btnCancel}`}>取消</button>
                        <button onClick={performCrop} className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-colors ${btnConfirm}`}>确认裁切</button>
                    </div>
                </div>
            </div>
        </div>
    );
};


const PolaroidBackgroundGenerator: React.FC<PolaroidBackgroundGeneratorProps> = ({ onBack, isDark, embedded = false }) => {
  const [mode, setMode] = useCachedState<'wallpaper' | 'grid' | 'scatter'>('pbg:mode', 'wallpaper');
  
  // --- SCATTER STATE ---
  const [scatterImages, setScatterImages] = useState<LoadedImage[]>([]);
  const [scatterBgColor, setScatterBgColor] = useState('#1a1a1a');
  const [scatterScale, setScatterScale] = useState(0.6);
  const [scatterBgImg, setScatterBgImg] = useState<HTMLImageElement | null>(null);
  const [scatterBgOriginalSrc, setScatterBgOriginalSrc] = useState<string | null>(null);
  const [scatterBgCrop, setScatterBgCrop] = useState<BgCropState | undefined>(undefined);
  const [scatterBgBlur, setScatterBgBlur] = useState(10); // Default to 10px blur
  const [activeScatterId, setActiveScatterId] = useState<string | null>(null);
  const [isCroppingScatterBg, setIsCroppingScatterBg] = useState(false);
  
  // Scatter Shadow State
  const [scatterShadow, setScatterShadow] = useState(0.45);
  const [scatterShadowBlur, setScatterShadowBlur] = useState(15);
  const [scatterShadowX, setScatterShadowX] = useState(4);
  const [scatterShadowY, setScatterShadowY] = useState(0);

  // --- GRID (九宫格) STATE ---
  const [gridImages, setGridImages] = useState<GridImage[]>([]);
  const [activeGridId, setActiveGridId] = useState<string | null>(null);
  const [croppingGridId, setCroppingGridId] = useState<string | null>(null);
  const [gridTileAspect, setGridTileAspect] = useState<GridTileAspectId>('8.8:10.8');
  const [gridBgMode, setGridBgMode] = useState<'solid' | 'image' | 'gridImage'>('solid');
  const lastGridImageBgTypeRef = useRef<'gridImage' | 'image'>('gridImage');
  const [gridBgColor, setGridBgColor] = useState('#f4f4f2');
  const [gridBgImg, setGridBgImg] = useState<HTMLImageElement | null>(null);
  const [gridBgOriginalSrc, setGridBgOriginalSrc] = useState<string | null>(null);
  const [gridBgCroppedSrc, setGridBgCroppedSrc] = useState<string | null>(null);
  const [gridBgCrop, setGridBgCrop] = useState<BgCropState | undefined>(undefined);
  const [isCroppingGridBg, setIsCroppingGridBg] = useState(false);
  const [gridBgImageId, setGridBgImageId] = useState<string | null>(null);
  const [gridBgSelectedCroppedSrc, setGridBgSelectedCroppedSrc] = useState<string | null>(null);
  const [gridBgSelectedCroppedImg, setGridBgSelectedCroppedImg] = useState<HTMLImageElement | null>(null);
  const [gridBgSelectedCrop, setGridBgSelectedCrop] = useState<BgCropState | undefined>(undefined);
  const [gridBgSelectedCropForId, setGridBgSelectedCropForId] = useState<string | null>(null);
  const [isCroppingGridSelectedBg, setIsCroppingGridSelectedBg] = useState(false);
  const [gridBgBlur, setGridBgBlur] = useState(16);
  const [gridGap, setGridGap] = useState(40);
  const [gridScale, setGridScale] = useState(0.88);
  const [gridRadius, setGridRadius] = useState(0);
  const [gridShadow, setGridShadow] = useState(0.45);
  const [gridShadowBlur, setGridShadowBlur] = useState(15);
  const [gridShadowX, setGridShadowX] = useState(0);
  const [gridShadowY, setGridShadowY] = useState(0);
  const [gridPreviewBoxSize, setGridPreviewBoxSize] = useState({ w: 0, h: 0 });
  const [draggedGridId, setDraggedGridId] = useState<string | null>(null);
  const [activeGridBgLayer, setActiveGridBgLayer] = useState<0 | 1>(0);
  
  // --- WALLPAPER STATE ---
  const [wpImages, setWpImages] = useState<WallpaperImage[]>([]);
  const [activeWpId, setActiveWpId] = useState<string | null>(null);
  const [croppingBgId, setCroppingBgId] = useState<string | null>(null);
  
  // Shared Size State (Initialized to square)
  const [wpSize, setWpSize] = useState(WALLPAPER_SIZES[2]); 
  
  const [wpBlur, setWpBlur] = useState(7);
  const [wpScale, setWpScale] = useState(0.55);
  // Wallpaper Shadow - updated defaults
  const [wpShadow, setWpShadow] = useState(0.45); 
  const [wpShadowBlur, setWpShadowBlur] = useState(15);
  const [wpShadowX, setWpShadowX] = useState(0);
  const [wpShadowY, setWpShadowY] = useState(0);

  const [wpBgOverlay, setWpBgOverlay] = useState('#000000');
  const [wpBgOverlayOp, setWpBgOverlayOp] = useState(0);
  const [wpRadius, setWpRadius] = useState(0);
  
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const dragTargetStartPos = useRef({ x: 0, y: 0 }); // For scatter dragging
  const [isProcessing, setIsProcessing] = useState(false);
  const [isMobileQueueOpen, setIsMobileQueueOpen] = useState(true);
  const [mobileQueueCutPx, setMobileQueueCutPx] = useState(0);
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [isPreviewVisible, setIsPreviewVisible] = useState(false); 
  const [activeWpLayer, setActiveWpLayer] = useState<0 | 1>(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wpCanvasARef = useRef<HTMLCanvasElement>(null);
  const wpCanvasBRef = useRef<HTMLCanvasElement>(null);
  const gridBgCanvasARef = useRef<HTMLCanvasElement>(null);
  const gridBgCanvasBRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scatterBgInputRef = useRef<HTMLInputElement>(null); // Ref for background upload
  const gridBgInputRef = useRef<HTMLInputElement>(null); // Ref for grid custom background upload
  const resetAnimationRef = useRef<number | null>(null);
  const scatterAnimationRef = useRef<number | null>(null);
  const desktopThumbDragHappenedRef = useRef(false);
  const prevWpIdRef = useRef<string | null>(null);
  const activeWpLayerRef = useRef<0 | 1>(0);
  const prevGridBgKeyRef = useRef<string | null>(null);
  const activeGridBgLayerRef = useRef<0 | 1>(0);

  const activeWpImage = wpImages.find(img => img.id === activeWpId);
  const activeGridImage = gridImages.find(img => img.id === activeGridId);
  const gridTileAspectRatio = useMemo(
    () => GRID_TILE_ASPECTS.find(a => a.id === gridTileAspect)?.ratio ?? 1,
    [gridTileAspect]
  );
  const hasImages =
    mode === 'scatter'
      ? scatterImages.length > 0
      : mode === 'grid'
        ? gridImages.length > 0
        : wpImages.length > 0;

  // Unified flat VinylCard theme configuration
  const theme = {
    bgInput: flatInputClass(isDark),
    bgItem: flatSurfaceClass(isDark),
    bgItemHover: isDark ? 'hover:bg-white/[0.10]' : 'hover:bg-black/[0.075]',
    border: flatDividerClass(isDark),
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/45' : 'text-[#6c6c75]',
    btnBg: isDark ? 'bg-white/[0.07] hover:bg-white/[0.12]' : 'bg-black/[0.05] hover:bg-black/[0.09]',
    primaryBtnBg: flatPrimaryBtnClass(isDark),
    activeItem: isDark ? 'bg-white/[0.12] text-white' : 'bg-black/[0.07] text-[#141416]',
    sliderTrack: isDark ? 'bg-white/[0.14]' : 'bg-black/[0.10]',
    sliderThumb: isDark
      ? '[&::-webkit-slider-thumb]:bg-[#f4f4f5]'
      : '[&::-webkit-slider-thumb]:bg-[#141416]',
    activeTab: isDark ? 'bg-[#f4f4f5] text-[#141416]' : 'bg-[#141416] text-white',
  };
  const rangeCls = flatSliderClass(isDark);

  const uiPanelStyle = glassPanelStyle(isDark);

  // --- HANDLERS ---

  const clearImages = () => {
    if (mode === 'scatter') {
      setScatterImages([]);
      setActiveScatterId(null);
    } else if (mode === 'grid') {
      setGridImages(prev => {
        prev.forEach(item => {
          if (item.croppedSrc && item.croppedSrc.startsWith('blob:')) URL.revokeObjectURL(item.croppedSrc);
          if (item.previewSrc && item.previewSrc.startsWith('blob:')) URL.revokeObjectURL(item.previewSrc);
          if (item.croppedPreviewSrc && item.croppedPreviewSrc.startsWith('blob:')) URL.revokeObjectURL(item.croppedPreviewSrc);
        });
        return [];
      });
      setActiveGridId(null);
      setGridBgImageId(null);
      resetGridSelectedBgCrop();
    } else {
      setWpImages([]);
      setActiveWpId(null);
    }
  };

  const handleScatterShuffle = () => {
    // 1. Determine targets
    const targets = scatterImages.map(img => ({
        id: img.id,
        startX: img.x,
        startY: img.y,
        startRotation: img.rotation,
        targetX: Math.random() * (wpSize.w * 0.8) + (wpSize.w * 0.1),
        targetY: Math.random() * (wpSize.h * 0.8) + (wpSize.h * 0.1),
        targetRotation: (Math.random() - 0.5) * 60,
        targetZIndex: Math.random()
    }));

    const startTime = performance.now();
    const duration = 500; // 0.5s duration

    const animate = (currentTime: number) => {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const ease = 1 - Math.pow(1 - progress, 4); // Quartic ease out

        setScatterImages(prev => prev.map(img => {
            const t = targets.find(target => target.id === img.id);
            if (!t) return img;

            return {
                ...img,
                x: t.startX + (t.targetX - t.startX) * ease,
                y: t.startY + (t.targetY - t.startY) * ease,
                rotation: t.startRotation + (t.targetRotation - t.startRotation) * ease
            };
        }));

        if (progress < 1) {
            scatterAnimationRef.current = requestAnimationFrame(animate);
        } else {
            // Finalize with Z-Index update
            setScatterImages(prev => prev.map(img => {
                const t = targets.find(target => target.id === img.id);
                if (!t) return img;
                return {
                    ...img,
                    x: t.targetX,
                    y: t.targetY,
                    rotation: t.targetRotation,
                    zIndex: t.targetZIndex
                };
            }));
            scatterAnimationRef.current = null;
        }
    };

    if (scatterAnimationRef.current) cancelAnimationFrame(scatterAnimationRef.current);
    scatterAnimationRef.current = requestAnimationFrame(animate);
  };

  const handleScatterBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
          const url = URL.createObjectURL(file);
          const img = new Image();
          img.src = url;
          img.onload = () => {
              setScatterBgOriginalSrc(url);
              setScatterBgImg(img);
              setScatterBgCrop(undefined);
          }
      }
  };

  const handleScatterBgCropConfirm = (blob: Blob, cropState: BgCropState) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      img.onload = () => {
          setScatterBgImg(img);
          setScatterBgCrop(cropState);
          setIsCroppingScatterBg(false);
      }
  };

  const handleGridBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      img.onload = () => {
          if (gridBgOriginalSrc && gridBgOriginalSrc.startsWith('blob:')) URL.revokeObjectURL(gridBgOriginalSrc);
          if (gridBgCroppedSrc && gridBgCroppedSrc.startsWith('blob:')) URL.revokeObjectURL(gridBgCroppedSrc);
          setGridBgOriginalSrc(url);
          setGridBgCroppedSrc(null);
          setGridBgImg(img);
          setGridBgCrop(undefined);
          lastGridImageBgTypeRef.current = 'image';
          setGridBgMode('image');
      };
      e.target.value = '';
  };

  const handleGridBgCropConfirm = (blob: Blob, cropState: BgCropState) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      img.onload = () => {
          if (gridBgCroppedSrc && gridBgCroppedSrc.startsWith('blob:')) URL.revokeObjectURL(gridBgCroppedSrc);
          setGridBgCroppedSrc(url);
          setGridBgImg(img);
          setGridBgCrop(cropState);
          setIsCroppingGridBg(false);
      };
  };

  const handleGridTileCropConfirm = (blob: Blob, cropState: BgCropState) => {
      if (!croppingGridId) return;
      const targetId = croppingGridId;
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      img.onload = async () => {
          const croppedPreviewSrc = await createPreviewThumbUrl(img);
          setGridImages(prev => prev.map(item => {
              if (item.id === targetId) {
                  if (item.croppedSrc && item.croppedSrc.startsWith('blob:')) URL.revokeObjectURL(item.croppedSrc);
                  if (item.croppedPreviewSrc && item.croppedPreviewSrc.startsWith('blob:')) URL.revokeObjectURL(item.croppedPreviewSrc);
                  return { ...item, croppedSrc: url, croppedPreviewSrc, croppedElement: img, cropState };
              }
              return item;
          }));
          setCroppingGridId(null);
      };
  };

  const handleGridTileAspectChange = (nextAspect: GridTileAspectId) => {
      if (nextAspect === gridTileAspect) return;
      setGridTileAspect(nextAspect);
      const nextRatio = GRID_TILE_ASPECTS.find(a => a.id === nextAspect)?.ratio ?? 1;
      // Clear cached crops whose aspect ratio no longer matches to prevent stretching
      setGridImages(prev => prev.map(item => {
          if (item.cropState && Math.abs(item.cropState.aspectRatio - nextRatio) > 0.01) {
              if (item.croppedSrc && item.croppedSrc.startsWith('blob:')) URL.revokeObjectURL(item.croppedSrc);
              if (item.croppedPreviewSrc && item.croppedPreviewSrc.startsWith('blob:')) URL.revokeObjectURL(item.croppedPreviewSrc);
              return { ...item, croppedSrc: undefined, croppedPreviewSrc: undefined, croppedElement: undefined, cropState: undefined };
          }
          return item;
      }));
  };

  const deleteScatterImage = (e: React.MouseEvent, id: string) => {
      e.stopPropagation();
      setScatterImages(prev => prev.filter(img => img.id !== id));
      if (activeScatterId === id) setActiveScatterId(null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files) as File[];
      
      if (mode === 'scatter') {
          files.forEach(file => {
            const reader = new FileReader();
            reader.onload = (event) => {
              const img = new Image();
              img.src = event.target?.result as string;
              img.onload = () => {
                const newImage: LoadedImage = {
                  id: Math.random().toString(36).substr(2, 9),
                  element: img,
                  src: img.src,
                  name: file.name,
                  // Random position based on current wpSize
                  x: Math.random() * (wpSize.w * 0.7) + (wpSize.w * 0.15),
                  y: Math.random() * (wpSize.h * 0.7) + (wpSize.h * 0.15),
                  rotation: (Math.random() - 0.5) * 40,
                  scale: 1,
                  zIndex: Date.now(),
                };
                setScatterImages(prev => [...prev, newImage]);
              };
            };
            reader.readAsDataURL(file);
          });
      } else if (mode === 'grid') {
          // Grid Mode: max 9 images total
          const remaining = Math.max(0, 9 - gridImages.length);
          const selectedFiles = files.slice(0, remaining);
          selectedFiles.forEach(file => {
              const reader = new FileReader();
              reader.onload = (event) => {
                  const img = new Image();
                  img.src = event.target?.result as string;
                  img.onload = async () => {
                      const previewSrc = await createPreviewThumbUrl(img);
                      const newGridImg: GridImage = {
                          id: Math.random().toString(36).substr(2, 9),
                          src: img.src,
                          previewSrc,
                          element: img,
                          name: file.name,
                      };
                      setGridImages(prev => {
                          if (prev.length >= 9) {
                              if (previewSrc && previewSrc.startsWith('blob:')) URL.revokeObjectURL(previewSrc);
                              return prev;
                          }
                          return [...prev, newGridImg];
                      });
                  };
              };
              reader.readAsDataURL(file);
          });
      } else {
          // Wallpaper Batch Upload
          files.forEach(file => {
              const reader = new FileReader();
              reader.onload = (event) => {
                  const img = new Image();
                  img.src = event.target?.result as string;
                  img.onload = () => {
                      const newWpImg: WallpaperImage = {
                          id: Math.random().toString(36).substr(2, 9),
                          src: img.src,
                          img,
                          width: img.width,
                          height: img.height,
                          name: file.name,
                          offset: { x: 0, y: 0 }
                      };
                      setWpImages(prev => {
                          const next = [...prev, newWpImg];
                          if (!activeWpId) setActiveWpId(newWpImg.id);
                          return next;
                      });
                  };
              };
              reader.readAsDataURL(file);
          });
      }
      e.target.value = '';
    }
  };

  const handleSizeClick = (preset: typeof WALLPAPER_SIZES[0]) => {
      if (wpSize.id === preset.id || (wpSize.w === preset.h && wpSize.h === preset.w)) {
          setWpSize(prev => {
              const [w, h] = prev.aspect.split('/').map(Number);
              return {
                  ...prev,
                  w: prev.h,
                  h: prev.w,
                  aspect: `${h}/${w}`,
                  name: prev.name.includes('横') ? prev.name.replace(' (横)', '') : prev.name + ' (横)'
              };
          });
      } else {
          setWpSize(preset);
      }
  };

  const animateReset = (targetId: string) => {
      const targetImg = wpImages.find(img => img.id === targetId);
      if (!targetImg) return;
      
      const startX = targetImg.offset.x;
      const startY = targetImg.offset.y;
      const startTime = performance.now();
      const duration = 400; // ms

      const step = (currentTime: number) => {
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          // Ease out cubic
          const ease = 1 - Math.pow(1 - progress, 3);
          
          const newX = startX * (1 - ease);
          const newY = startY * (1 - ease);
          
          setWpImages(prev => prev.map(img => 
              img.id === targetId ? { ...img, offset: { x: newX, y: newY } } : img
          ));

          if (progress < 1) {
              resetAnimationRef.current = requestAnimationFrame(step);
          } else {
              resetAnimationRef.current = null;
          }
      };
      
      if (resetAnimationRef.current) cancelAnimationFrame(resetAnimationRef.current);
      resetAnimationRef.current = requestAnimationFrame(step);
  };

  const handleResetPosition = () => {
      if (activeWpId) {
          animateReset(activeWpId);
      }
  };

  const reorderWpImagesByIds = useCallback((orderedIds: string[]) => {
      setWpImages(prev => {
          const map = new Map(prev.map(img => [img.id, img]));
          const reordered = orderedIds.map(id => map.get(id)).filter((item): item is WallpaperImage => Boolean(item));
          const missing = prev.filter(img => !orderedIds.includes(img.id));
          return [...reordered, ...missing];
      });
  }, []);

  const reorderScatterImagesByIds = useCallback((orderedIds: string[]) => {
      setScatterImages(prev => {
          const map = new Map(prev.map(img => [img.id, img]));
          const reordered = orderedIds.map(id => map.get(id)).filter((item): item is LoadedImage => Boolean(item));
          const missing = prev.filter(img => !orderedIds.includes(img.id));
          return [...reordered, ...missing].map((item, idx) => ({ ...item, zIndex: idx + 1 }));
      });
  }, []);

  const reorderGridImagesByIds = useCallback((orderedIds: string[]) => {
      setGridImages(prev => {
          const map = new Map(prev.map(img => [img.id, img]));
          const reordered = orderedIds.map(id => map.get(id)).filter((item): item is GridImage => Boolean(item));
          const missing = prev.filter(img => !orderedIds.includes(img.id));
          return [...reordered, ...missing];
      });
  }, []);

  const removeActiveModeImageById = useCallback((id: string) => {
      if (mode === 'scatter') {
          setScatterImages(prev => prev.filter(img => img.id !== id));
          if (activeScatterId === id) setActiveScatterId(null);
      } else if (mode === 'grid') {
          setGridImages(prev => {
              const removed = prev.find(img => img.id === id);
              if (removed?.croppedSrc && removed.croppedSrc.startsWith('blob:')) URL.revokeObjectURL(removed.croppedSrc);
              if (removed?.previewSrc && removed.previewSrc.startsWith('blob:')) URL.revokeObjectURL(removed.previewSrc);
              if (removed?.croppedPreviewSrc && removed.croppedPreviewSrc.startsWith('blob:')) URL.revokeObjectURL(removed.croppedPreviewSrc);
              const next = prev.filter(img => img.id !== id);
              if (activeGridId === id) {
                  setActiveGridId(next[0]?.id ?? null);
              }
              if (gridBgImageId === id) {
                  setGridBgImageId(next[0]?.id ?? null);
              }
              if (gridBgSelectedCropForId === id) {
                  resetGridSelectedBgCrop();
              }
              return next;
          });
      } else {
          setWpImages(prev => {
              const next = prev.filter(img => img.id !== id);
              if (activeWpId === id) {
                  setActiveWpId(next[0]?.id ?? null);
              }
              return next;
          });
      }
  }, [mode, activeScatterId, activeGridId, gridBgImageId, gridBgSelectedCropForId, activeWpId]);

  const handleBgCropConfirm = (blob: Blob, cropState: BgCropState) => {
      if (croppingBgId) {
          const url = URL.createObjectURL(blob);
          const img = new Image();
          img.src = url;
          img.onload = () => {
              setWpImages(prev => prev.map(item => {
                  if (item.id === croppingBgId) {
                      if (item.bgSrc) URL.revokeObjectURL(item.bgSrc);
                      return { ...item, bgSrc: url, bgElement: img, bgCrop: cropState };
                  }
                  return item;
              }));
              setCroppingBgId(null);
          };
      }
  };

  // --- DRAWING LOGIC ---

  const drawScatter = (ctx: CanvasRenderingContext2D, width: number, height: number, highQuality: boolean = false) => {
    if (highQuality) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
    }

    ctx.clearRect(0, 0, width, height);
    
    // Background Drawing (uses StackBlur / JS fallback so iOS Safari & PWA match desktop)
    if (scatterBgImg) {
        if (scatterBgBlur > 0) {
            const coverScale = 1 + Math.min(0.45, (scatterBgBlur / 1000) * 6);
            const blurredBuf = renderBlurredCoverBuffer(
                scatterBgImg,
                width,
                height,
                (scatterBgBlur * 1.72) / 1000,
                { bufferMaxDim: 512, coverScale }
            );
            if (blurredBuf) {
                ctx.drawImage(blurredBuf, 0, 0, width, height);
            }
        } else {
            const targetRatio = width / height;
            const imgRatio = scatterBgImg.width / scatterBgImg.height;
            let drawW, drawH;
            if (imgRatio > targetRatio) {
                drawH = height;
                drawW = drawH * imgRatio;
            } else {
                drawW = width;
                drawH = drawW / imgRatio;
            }
            const drawX = (width - drawW) / 2;
            const drawY = (height - drawH) / 2;
            ctx.drawImage(scatterBgImg, drawX, drawY, drawW, drawH);
        }
    } else {
        // Fallback to Color
        ctx.fillStyle = scatterBgColor;
        ctx.fillRect(0, 0, width, height);
    }

    // Sort by Z-Index
    // We update the local image state with dimensions to assist with hit detection
    const scaleFactor = width / 1920; // Reference scale to keep relative sizes consistent visually
    
    [...scatterImages].sort((a, b) => a.zIndex - b.zIndex).forEach(img => {
      // Calculate photo size
      const photoSize = 310 * scatterScale * scaleFactor * 2.5; // Adjusted multiplier for high res
      
      // Calculate aspect ratio for drawing
      const imgRatio = img.element.width / img.element.height;
      let drawW, drawH;
      
      if (imgRatio > 1) {
          drawW = photoSize;
          drawH = photoSize / imgRatio;
      } else {
          drawH = photoSize;
          drawW = photoSize * imgRatio;
      }

      // Store calculated dimensions back to object for hit detection (in canvas coords)
      img.width = drawW;
      img.height = drawH;

      ctx.save();
      ctx.translate(img.x, img.y);
      ctx.rotate((img.rotation * Math.PI) / 180);

      // Shadow using state variables
      ctx.shadowColor = `rgba(0,0,0,${scatterShadow})`;
      ctx.shadowBlur = scatterShadowBlur * scaleFactor;
      ctx.shadowOffsetX = scatterShadowX * scaleFactor;
      ctx.shadowOffsetY = scatterShadowY * scaleFactor;

      // Draw Image (Centered at 0,0)
      ctx.drawImage(img.element, -drawW / 2, -drawH / 2, drawW, drawH);
      
      // Selection Highlight
      if (img.id === activeScatterId && !highQuality) {
          ctx.shadowColor = 'transparent';
          ctx.lineWidth = 2 * scaleFactor;
          ctx.strokeStyle = isDark ? '#fff' : '#F5A6B9';
          ctx.strokeRect(-drawW / 2, -drawH / 2, drawW, drawH);
      }

      ctx.restore();
    });
  };

  const renderWallpaperToCtx = (ctx: CanvasRenderingContext2D, width: number, height: number, wpImg: WallpaperImage, highQuality: boolean) => {
      const bgSource = wpImg.bgElement || wpImg.img;
      const bgWidth = bgSource.width || wpImg.width;
      const bgHeight = bgSource.height || wpImg.height;

      const scaleFactor = width / 1000;
      if (highQuality) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
      }

      if (wpBlur > 0) {
          const coverScale = 1 + Math.min(0.45, (wpBlur / 1000) * 6);
          const blurredBuf = renderBlurredCoverBuffer(
              bgSource,
              width,
              height,
              (wpBlur * 1.72) / 1000,
              { bufferMaxDim: 512, coverScale }
          );
          if (blurredBuf) {
              ctx.drawImage(blurredBuf, 0, 0, width, height);
          }
      } else {
          const bgScale = Math.max(width / bgWidth, height / bgHeight);
          const drawW = bgWidth * bgScale;
          const drawH = bgHeight * bgScale;
          const bgX = (width - drawW) / 2;
          const bgY = (height - drawH) / 2;
          ctx.drawImage(bgSource, bgX, bgY, drawW, drawH);
      }

      if (wpBgOverlayOp > 0) {
          ctx.fillStyle = wpBgOverlay;
          ctx.globalAlpha = wpBgOverlayOp;
          ctx.fillRect(0, 0, width, height);
          ctx.globalAlpha = 1.0;
      }

      const maxFgW = width * wpScale;
      const maxFgH = height * wpScale;
      
      const fgScale = Math.min(maxFgW / wpImg.width, maxFgH / wpImg.height);
      const fgW = wpImg.width * fgScale;
      const fgH = wpImg.height * fgScale;
      
      const offsetX = (wpImg.offset.x / 100) * width;
      const offsetY = (wpImg.offset.y / 100) * height;

      const fgX = (width - fgW) / 2 + offsetX;
      const fgY = (height - fgH) / 2 + offsetY;

      ctx.save();
      ctx.shadowColor = `rgba(0,0,0,${wpShadow})`; 
      ctx.shadowBlur = wpShadowBlur * scaleFactor; 
      ctx.shadowOffsetX = wpShadowX * scaleFactor; 
      ctx.shadowOffsetY = wpShadowY * scaleFactor;
      
      ctx.beginPath();
      // Scale radius relative to canvas size for consistent look
      const scaledRadius = wpRadius * scaleFactor;
      if (ctx.roundRect) ctx.roundRect(fgX, fgY, fgW, fgH, scaledRadius);
      else ctx.rect(fgX, fgY, fgW, fgH);
      ctx.closePath();
      
      ctx.fillStyle = '#000'; 
      ctx.fill(); 
      
      ctx.shadowColor = 'transparent';
      ctx.clip();
      
      ctx.drawImage(wpImg.img, fgX, fgY, fgW, fgH);
      ctx.restore();
  };

  // Preview dimensions calculation
  const previewDims = useMemo(() => {
      // Limit max dimension for preview to prevent OOM crashes on mobile
      const MAX_PREVIEW_SIZE = 1200; 
      
      if (wpSize.w <= MAX_PREVIEW_SIZE && wpSize.h <= MAX_PREVIEW_SIZE) {
          return { w: wpSize.w, h: wpSize.h };
      }
      
      const ratio = wpSize.w / wpSize.h;
      if (wpSize.w > wpSize.h) {
          return { w: MAX_PREVIEW_SIZE, h: Math.round(MAX_PREVIEW_SIZE / ratio) };
      } else {
          return { h: MAX_PREVIEW_SIZE, w: Math.round(MAX_PREVIEW_SIZE * ratio) };
      }
  }, [wpSize]);

  // Auto-select first grid image when uploaded or when previous selection is removed
  useEffect(() => {
    if (gridImages.length === 0) return;
    if (!activeGridId || !gridImages.some(i => i.id === activeGridId)) {
      setActiveGridId(gridImages[0].id);
    }
    if (!gridBgImageId || !gridImages.some(i => i.id === gridBgImageId)) {
      setGridBgImageId(gridImages[0].id);
    }
  }, [gridImages, activeGridId, gridBgImageId]);

  const gridPreviewBoxRef = useRef<HTMLDivElement>(null);

  const activeGridBgSourceImage = useMemo(() => {
    if (gridImages.length === 0) return null;
    return gridImages.find(i => i.id === gridBgImageId) || gridImages[0] || null;
  }, [gridImages, gridBgImageId]);

  // Measure live grid preview container for pixel-accurate fluid spring drag & shadows/radius
  useLayoutEffect(() => {
    if (mode !== 'grid' || !hasImages) return;
    const el = gridPreviewBoxRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setGridPreviewBoxSize(prev =>
          Math.abs(prev.w - rect.width) < 0.5 && Math.abs(prev.h - rect.height) < 0.5
            ? prev
            : { w: rect.width, h: rect.height }
        );
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, hasImages, wpSize.w, wpSize.h, isDesktopViewport, isMobileQueueOpen, mobileQueueCutPx]);

  const handleGridSelectedBgCropConfirm = (blob: Blob, cropState: BgCropState) => {
    if (!activeGridBgSourceImage) return;
    const targetId = activeGridBgSourceImage.id;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    img.onload = () => {
      if (gridBgSelectedCroppedSrc && gridBgSelectedCroppedSrc.startsWith('blob:')) {
        URL.revokeObjectURL(gridBgSelectedCroppedSrc);
      }
      setGridBgSelectedCroppedSrc(url);
      setGridBgSelectedCroppedImg(img);
      setGridBgSelectedCrop(cropState);
      setGridBgSelectedCropForId(targetId);
      setIsCroppingGridSelectedBg(false);
    };
  };

  const resetGridSelectedBgCrop = () => {
    if (gridBgSelectedCroppedSrc && gridBgSelectedCroppedSrc.startsWith('blob:')) {
      URL.revokeObjectURL(gridBgSelectedCroppedSrc);
    }
    setGridBgSelectedCroppedSrc(null);
    setGridBgSelectedCroppedImg(null);
    setGridBgSelectedCrop(undefined);
    setGridBgSelectedCropForId(null);
  };

  const getResolvedGridBgSource = useCallback((): HTMLImageElement | null => {
    if (gridBgMode === 'image') return gridBgImg;
    if (gridBgMode === 'gridImage') {
      if (!activeGridBgSourceImage) return null;
      if (gridBgSelectedCropForId === activeGridBgSourceImage.id && gridBgSelectedCroppedImg) {
        return gridBgSelectedCroppedImg;
      }
      return activeGridBgSourceImage.element;
    }
    return null;
  }, [gridBgMode, gridBgImg, activeGridBgSourceImage, gridBgSelectedCropForId, gridBgSelectedCroppedImg]);

  const drawGridBackground = (ctx: CanvasRenderingContext2D, width: number, height: number, highQuality: boolean = false) => {
      if (highQuality) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
      }

      ctx.clearRect(0, 0, width, height);

      const selectedGridBgSource = getResolvedGridBgSource();

      if (selectedGridBgSource) {
          if (gridBgBlur > 0) {
              const coverScale = 1 + Math.min(0.45, (gridBgBlur / 1000) * 6);
              const blurredBuf = renderBlurredCoverBuffer(
                  selectedGridBgSource,
                  width,
                  height,
                  (gridBgBlur * 1.72) / 1000,
                  { bufferMaxDim: highQuality ? 1024 : 512, coverScale }
              );
              if (blurredBuf) {
                  ctx.drawImage(blurredBuf, 0, 0, width, height);
              }
          } else {
              const targetRatio = width / height;
              const imgRatio = selectedGridBgSource.width / selectedGridBgSource.height;
              let drawW: number, drawH: number;
              if (imgRatio > targetRatio) {
                  drawH = height;
                  drawW = drawH * imgRatio;
              } else {
                  drawW = width;
                  drawH = drawW / imgRatio;
              }
              const drawX = (width - drawW) / 2;
              const drawY = (height - drawH) / 2;
              ctx.drawImage(selectedGridBgSource, drawX, drawY, drawW, drawH);
          }
      } else {
          ctx.fillStyle = gridBgColor;
          ctx.fillRect(0, 0, width, height);
      }
  };

  const gridLayoutRef = useRef<{
    tileW: number;
    tileH: number;
    gap: number;
    startX: number;
    startY: number;
    count: number;
    lastSwapAt: number;
  }>({ tileW: 100, tileH: 100, gap: 10, startX: 0, startY: 0, count: 0, lastSwapAt: 0 });

  const handleGridTileDragStart = useCallback((id: string) => {
    setActiveGridId(id);
    setDraggedGridId(id);
  }, []);

  const handleGridTileDragMove = useCallback((id: string, centerX: number, centerY: number) => {
    const layout = gridLayoutRef.current;
    if (layout.count <= 1) return;
    const now = performance.now();
    if (now - layout.lastSwapAt < 110) return;

    const { tileW, tileH, gap, startX, startY, count } = layout;
    let closestIdx = -1;
    let closestDist = Infinity;
    for (let s = 0; s < count; s++) {
      const sc = s % 3;
      const sr = Math.floor(s / 3);
      const scx = startX + sc * (tileW + gap) + tileW / 2;
      const scy = startY + sr * (tileH + gap) + tileH / 2;
      const d = Math.hypot(centerX - scx, centerY - scy);
      if (d < closestDist) {
        closestDist = d;
        closestIdx = s;
      }
    }

    const magnetThreshold = Math.min(tileW, tileH) * 0.48;
    if (closestIdx >= 0 && closestDist < magnetThreshold) {
      setGridImages(prev => {
        const fromIdx = prev.findIndex(i => i.id === id);
        if (fromIdx === -1 || fromIdx === closestIdx || closestIdx >= prev.length) return prev;
        layout.lastSwapAt = now;
        const copy = [...prev];
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(closestIdx, 0, moved);
        return copy;
      });
    }
  }, []);

  const handleGridTileDragEnd = useCallback((id: string) => {
    setDraggedGridId(prev => (prev === id ? null : prev));
  }, []);

  const drawGrid = (ctx: CanvasRenderingContext2D, width: number, height: number, highQuality: boolean = false) => {
      drawGridBackground(ctx, width, height, highQuality);

      // 3x3 Tiles
      const { tileW, tileH, gap, startX, startY, scaleUnit } = computeGridLayout(
          width,
          height,
          gridTileAspectRatio,
          gridScale,
          gridGap
      );
      const scaledRadius = Math.min(tileW / 2, tileH / 2, gridRadius * scaleUnit);
      const offW = Math.max(1, Math.ceil(tileW));
      const offH = Math.max(1, Math.ceil(tileH));
      const tileCanvas = document.createElement('canvas');
      tileCanvas.width = offW;
      tileCanvas.height = offH;
      const tCtx = tileCanvas.getContext('2d');

      // Render tile shadows using a normalized offscreen alpha buffer + pure-JS StackBlur.
      // iOS Safari / Mobile WebKit PWA silently drops native ctx.shadowBlur on high-res canvases
      // or when drawing offscreen canvas buffers; this produces identical shadows across all devices.
      const hasShadow = gridShadow > 0;
      const shadowNormScale = hasShadow ? Math.min(1, 280 / Math.max(tileW, tileH)) : 1;
      const smallTileW = Math.max(1, Math.round(tileW * shadowNormScale));
      const smallTileH = Math.max(1, Math.round(tileH * shadowNormScale));
      const blurRadiusSmall = hasShadow && gridShadowBlur > 0
          ? Math.max(1, Math.round(gridShadowBlur * scaleUnit * shadowNormScale * 0.48))
          : 0;
      const padSmall = blurRadiusSmall > 0 ? Math.ceil(Math.max(4, blurRadiusSmall * 2.2)) : 0;
      const shadowW = smallTileW + padSmall * 2;
      const shadowH = smallTileH + padSmall * 2;
      const shadowCanvas = hasShadow ? document.createElement('canvas') : null;
      if (shadowCanvas) {
          shadowCanvas.width = shadowW;
          shadowCanvas.height = shadowH;
      }
      const sCtx = shadowCanvas ? shadowCanvas.getContext('2d') : null;
      const padTargetX = padSmall * (tileW / smallTileW);
      const padTargetY = padSmall * (tileH / smallTileH);
      const shadowOffsetX = gridShadowX * scaleUnit;
      const shadowOffsetY = gridShadowY * scaleUnit;

      gridImages.slice(0, 9).forEach((item, index) => {
          const col = index % 3;
          const row = Math.floor(index / 3);
          const tx = startX + col * (tileW + gap);
          const ty = startY + row * (tileH + gap);

          const hasMatchingCrop = Boolean(
              item.croppedElement &&
              item.cropState &&
              Math.abs(item.cropState.aspectRatio - gridTileAspectRatio) <= 0.01
          );
          const sourceEl = (hasMatchingCrop && item.croppedElement) ? item.croppedElement : item.element;

          // Compute source crop rect (center-cover if uncropped)
          let sx = 0, sy = 0, sw = sourceEl.width, sh = sourceEl.height;
          if (!hasMatchingCrop) {
              const imgRatio = sourceEl.width / sourceEl.height;
              const tileRatio = tileW / tileH;
              if (imgRatio > tileRatio) {
                  sw = sourceEl.height * tileRatio;
                  sx = (sourceEl.width - sw) / 2;
              } else {
                  sh = sourceEl.width / tileRatio;
                  sy = (sourceEl.height - sh) / 2;
              }
          }

          if (tCtx) {
              // Render tile into transparent offscreen buffer with rounded-rect clip so PNG alpha is 100% preserved
              tCtx.clearRect(0, 0, offW, offH);
              tCtx.save();
              tCtx.imageSmoothingEnabled = true;
              tCtx.imageSmoothingQuality = highQuality ? 'high' : 'medium';
              if (scaledRadius > 0.5) {
                  tCtx.beginPath();
                  if (tCtx.roundRect) tCtx.roundRect(0, 0, tileW, tileH, scaledRadius);
                  else tCtx.rect(0, 0, tileW, tileH);
                  tCtx.closePath();
                  tCtx.clip();
              }
              tCtx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, tileW, tileH);
              tCtx.restore();

              if (hasShadow && shadowCanvas && sCtx) {
                  sCtx.clearRect(0, 0, shadowW, shadowH);
                  sCtx.globalCompositeOperation = 'source-over';
                  sCtx.imageSmoothingEnabled = true;
                  sCtx.imageSmoothingQuality = 'medium';
                  sCtx.drawImage(tileCanvas, 0, 0, tileW, tileH, padSmall, padSmall, smallTileW, smallTileH);
                  sCtx.globalCompositeOperation = 'source-in';
                  sCtx.fillStyle = '#000000';
                  sCtx.fillRect(0, 0, shadowW, shadowH);
                  sCtx.globalCompositeOperation = 'source-over';
                  if (blurRadiusSmall > 0) {
                      applyFastCanvasBlur(shadowCanvas, blurRadiusSmall);
                  }

                  ctx.save();
                  ctx.globalAlpha = Math.max(0, Math.min(1, gridShadow));
                  ctx.imageSmoothingEnabled = true;
                  ctx.imageSmoothingQuality = 'high';
                  ctx.drawImage(
                      shadowCanvas,
                      0, 0, shadowW, shadowH,
                      tx + shadowOffsetX - padTargetX,
                      ty + shadowOffsetY - padTargetY,
                      tileW + padTargetX * 2,
                      tileH + padTargetY * 2
                  );
                  ctx.restore();
              }

              ctx.save();
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = highQuality ? 'high' : 'medium';
              ctx.drawImage(tileCanvas, 0, 0, tileW, tileH, tx, ty, tileW, tileH);
              ctx.restore();
          } else {
              ctx.save();
              ctx.drawImage(sourceEl, sx, sy, sw, sh, tx, ty, tileW, tileH);
              ctx.restore();
          }
      });
  };

  const gridBgTransitionKey = useMemo(() => {
      if (gridBgMode === 'gridImage') {
          return `gridImage:${activeGridBgSourceImage?.id || ''}:${gridBgSelectedCropForId === activeGridBgSourceImage?.id ? gridBgSelectedCroppedSrc || '' : ''}`;
      }
      if (gridBgMode === 'image') {
          return `image:${gridBgOriginalSrc || ''}:${gridBgCroppedSrc || ''}`;
      }
      return `solid`;
  }, [gridBgMode, activeGridBgSourceImage, gridBgSelectedCropForId, gridBgSelectedCroppedSrc, gridBgOriginalSrc, gridBgCroppedSrc]);

  useEffect(() => {
    if (mode === 'scatter') {
      prevWpIdRef.current = null;
      prevGridBgKeyRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== previewDims.w) canvas.width = previewDims.w;
      if (canvas.height !== previewDims.h) canvas.height = previewDims.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      if (hasImages) {
        const scaleX = previewDims.w / wpSize.w;
        const scaleY = previewDims.h / wpSize.h;
        ctx.save();
        ctx.scale(scaleX, scaleY);
        drawScatter(ctx, wpSize.w, wpSize.h, false);
        ctx.restore();
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    if (mode === 'grid') {
      prevWpIdRef.current = null;
      const isSwitchingGridBg = Boolean(
        hasImages &&
        prevGridBgKeyRef.current &&
        prevGridBgKeyRef.current !== gridBgTransitionKey
      );
      const targetLayer: 0 | 1 = isSwitchingGridBg
        ? (activeGridBgLayerRef.current === 0 ? 1 : 0)
        : activeGridBgLayerRef.current;
      const targetCanvas = targetLayer === 0 ? gridBgCanvasARef.current : gridBgCanvasBRef.current;
      if (!targetCanvas) return;
      if (targetCanvas.width !== previewDims.w) targetCanvas.width = previewDims.w;
      if (targetCanvas.height !== previewDims.h) targetCanvas.height = previewDims.h;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;
      if (hasImages) {
        drawGridBackground(ctx, previewDims.w, previewDims.h, false);
        prevGridBgKeyRef.current = gridBgTransitionKey;
        if (isSwitchingGridBg) {
          activeGridBgLayerRef.current = targetLayer;
          setActiveGridBgLayer(targetLayer);
        }
      } else {
        ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
        prevGridBgKeyRef.current = null;
      }
      return;
    }

    prevGridBgKeyRef.current = null;

    // Wallpaper mode: A/B double-buffered canvas crossfade (zero jitter, zero blank flash)
    const isSwitchingImage = Boolean(
      hasImages &&
      activeWpImage &&
      prevWpIdRef.current &&
      prevWpIdRef.current !== activeWpImage.id
    );

    const targetLayer: 0 | 1 = isSwitchingImage
      ? (activeWpLayerRef.current === 0 ? 1 : 0)
      : activeWpLayerRef.current;
    const targetCanvas = targetLayer === 0 ? wpCanvasARef.current : wpCanvasBRef.current;
    if (!targetCanvas) return;

    if (targetCanvas.width !== previewDims.w) targetCanvas.width = previewDims.w;
    if (targetCanvas.height !== previewDims.h) targetCanvas.height = previewDims.h;
    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;

    if (hasImages && activeWpImage) {
      renderWallpaperToCtx(ctx, previewDims.w, previewDims.h, activeWpImage, false);
      prevWpIdRef.current = activeWpImage.id;
      if (isSwitchingImage) {
        activeWpLayerRef.current = targetLayer;
        setActiveWpLayer(targetLayer);
      }
    } else {
      ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
      prevWpIdRef.current = null;
    }
  }, [
      mode, hasImages, isDark,
      scatterImages, scatterBgColor, scatterScale, scatterBgImg, scatterBgBlur, activeScatterId,
      scatterShadow, scatterShadowBlur, scatterShadowX, scatterShadowY,
      gridBgTransitionKey, gridBgMode, gridBgColor, gridBgImg, gridBgBlur,
      activeGridBgSourceImage, gridBgSelectedCroppedImg, gridBgSelectedCropForId,
      activeWpImage, wpSize, wpBlur, wpScale, 
      wpShadow, wpShadowBlur, wpShadowX, wpShadowY, 
      wpBgOverlay, wpBgOverlayOp, wpRadius, 
      previewDims 
  ]);

  const generateScatterBlob = async (): Promise<Blob | null> => {
      const canvas = document.createElement('canvas');
      canvas.width = wpSize.w;
      canvas.height = wpSize.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      drawScatter(ctx, wpSize.w, wpSize.h, true);
      return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.98));
  };

  const generateWallpaperBlob = async (image: WallpaperImage): Promise<Blob | null> => {
      const canvas = document.createElement('canvas');
      canvas.width = wpSize.w;
      canvas.height = wpSize.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      renderWallpaperToCtx(ctx, wpSize.w, wpSize.h, image, true);
      return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.98));
  };

  const handleSingleDownload = async (e: React.MouseEvent, image: WallpaperImage) => {
      e.stopPropagation();
      const blob = await generateWallpaperBlob(image);
      if (blob) {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `wallpaper_${image.name.split('.')[0]}_${wpSize.name}.jpg`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
      }
  };

  const generateGridBlob = async (preferredScale = 2): Promise<Blob | null> => {
      const scales = Array.from(new Set([preferredScale, 1.5, 1])).filter(s => s <= preferredScale);
      for (const scale of scales) {
          const outW = Math.round(wpSize.w * scale);
          const outH = Math.round(wpSize.h * scale);
          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          try {
              drawGrid(ctx, outW, outH, true);
              const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.98));
              if (blob && blob.size > 0) return blob;
          } catch {
              // Retry at lower scale if device canvas memory ceiling is exceeded
          }
      }
      return null;
  };

  const handleBatchDownload = async () => {
      if (mode === 'scatter') {
          // Download Scatter Result (Single Image usually)
          if (scatterImages.length === 0) return;
          const blob = await generateScatterBlob();
          if (blob) {
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `scatter_wallpaper_${Date.now()}_4k.jpg`;
              link.click();
              URL.revokeObjectURL(url);
          }
      } else if (mode === 'grid') {
          if (gridImages.length === 0) return;
          const blob = await generateGridBlob();
          if (blob) {
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `polaroid_grid_${Date.now()}.jpg`;
              link.click();
              URL.revokeObjectURL(url);
          }
      } else {
          if (wpImages.length === 0) return;
          setIsProcessing(true);
          if (!window.JSZip) { alert('JSZip library not loaded'); setIsProcessing(false); return; }
          const zip = new window.JSZip();
          for (const img of wpImages) {
              const blob = await generateWallpaperBlob(img);
              if (blob) {
                  // Explicit cast to ensure type safety if inference fails
                  const name = (img as WallpaperImage).name;
                  zip.file(`wallpaper_${name.split('.')[0]}.jpg`, blob);
              }
          }
          const content = await zip.generateAsync({ type: 'blob' }) as Blob;
          const url = URL.createObjectURL(content);
          const link = document.createElement('a');
          link.href = url;
          link.download = `wallpapers_batch_${Date.now()}.zip`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
          setIsProcessing(false);
      }
  };

  const handlePreview = async (e: React.MouseEvent, image: WallpaperImage) => {
      e.stopPropagation();
      const blob = await generateWallpaperBlob(image);
      if (blob) {
          const url = URL.createObjectURL(blob);
          setPreviewSrc(url);
          setTimeout(() => setIsPreviewVisible(true), 50);
      }
  };

  const handleScatterPreview = async (e: React.MouseEvent) => {
      e.stopPropagation();
      const blob = await generateScatterBlob();
      if (blob) {
          const url = URL.createObjectURL(blob);
          setPreviewSrc(url);
          setTimeout(() => setIsPreviewVisible(true), 50);
      }
  };

  const handleScatterDownload = async (e: React.MouseEvent) => {
      e.stopPropagation();
      const blob = await generateScatterBlob();
      if (blob) {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `scatter_wallpaper_${Date.now()}_4k.jpg`;
          link.click();
          URL.revokeObjectURL(url);
      }
  };

  const handleGridPreview = async (e: React.MouseEvent) => {
      e.stopPropagation();
      const blob = await generateGridBlob(1);
      if (blob) {
          const url = URL.createObjectURL(blob);
          setPreviewSrc(url);
          setTimeout(() => setIsPreviewVisible(true), 50);
      }
  };

  const handleGridDownload = async (e: React.MouseEvent) => {
      e.stopPropagation();
      const blob = await generateGridBlob();
      if (blob) {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `polaroid_grid_${Date.now()}.jpg`;
          link.click();
          URL.revokeObjectURL(url);
      }
  };

  const handleClosePreview = () => {
      setIsPreviewVisible(false);
      setTimeout(() => {
          if (previewSrc) URL.revokeObjectURL(previewSrc);
          setPreviewSrc(null);
      }, 300);
  };

  // --- INTERACTION LOGIC (Mouse/Touch) ---

  const getScatterHit = (x: number, y: number): string | null => {
      // Input x, y are in Canvas logical space (High Res, same as LoadedImage coords)
      // Iterate in reverse to find top-most
      for (let i = scatterImages.length - 1; i >= 0; i--) {
          const img = scatterImages[i];
          if (isPointInRotatedRect(x, y, img.x, img.y, img.width || 100, img.height || 100, img.rotation)) {
              return img.id;
          }
      }
      return null;
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('[data-mobile-ignore-scroll="true"], button')) return;
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;

      if (mode === 'scatter') {
          // Map mouse to High Res Coords
          const scaleX = wpSize.w / rect.width;
          const scaleY = wpSize.h / rect.height;
          const mouseX = (e.clientX - rect.left) * scaleX;
          const mouseY = (e.clientY - rect.top) * scaleY;

          const hitId = getScatterHit(mouseX, mouseY);
          
          if (hitId) {
              setActiveScatterId(hitId);
              // Bring to front? optional. Let's just select.
              setIsDragging(true);
              
              const img = scatterImages.find(i => i.id === hitId);
              if (img) {
                  dragTargetStartPos.current = { x: img.x, y: img.y };
                  dragStart.current = { x: mouseX, y: mouseY }; // Store in logic coords
              }
          } else {
              setActiveScatterId(null);
          }
      } else if (mode === 'grid') {
          const scaleX = wpSize.w / rect.width;
          const scaleY = wpSize.h / rect.height;
          const mouseX = (e.clientX - rect.left) * scaleX;
          const mouseY = (e.clientY - rect.top) * scaleY;
          const { tileW, tileH, gap, startX, startY } = computeGridLayout(
              wpSize.w,
              wpSize.h,
              gridTileAspectRatio,
              gridScale,
              gridGap
          );
          const hit = gridImages.slice(0, 9).find((_, index) => {
              const col = index % 3;
              const row = Math.floor(index / 3);
              const tx = startX + col * (tileW + gap);
              const ty = startY + row * (tileH + gap);
              return mouseX >= tx && mouseX <= tx + tileW && mouseY >= ty && mouseY <= ty + tileH;
          });
          setActiveGridId(hit?.id ?? null);
      } else {
          // Wallpaper Mode
          if (!activeWpImage) return;
          setIsDragging(true);
          dragStart.current = { x: e.clientX, y: e.clientY };
      }
  };
  
  const handleCanvasMouseMove = (e: React.MouseEvent) => {
      if (!isDragging) return;
      e.preventDefault();
      
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;

      if (mode === 'scatter' && activeScatterId) {
          const scaleX = wpSize.w / rect.width;
          const scaleY = wpSize.h / rect.height;
          const mouseX = (e.clientX - rect.left) * scaleX;
          const mouseY = (e.clientY - rect.top) * scaleY;

          const dx = mouseX - dragStart.current.x;
          const dy = mouseY - dragStart.current.y;

          setScatterImages(prev => prev.map(img => 
              img.id === activeScatterId ? {
                  ...img,
                  x: dragTargetStartPos.current.x + dx,
                  y: dragTargetStartPos.current.y + dy
              } : img
          ));
      } else if (mode === 'wallpaper' && activeWpImage) {
          const dx = e.clientX - dragStart.current.x;
          const dy = e.clientY - dragStart.current.y;
          const shiftX = (dx / rect.width) * 100;
          const shiftY = (dy / rect.height) * 100;
          setWpImages(prev => prev.map(img => 
              img.id === activeWpId ? { ...img, offset: { x: img.offset.x + shiftX, y: img.offset.y + shiftY } } : img
          ));
          dragStart.current = { x: e.clientX, y: e.clientY };
      }
  };
  
  const handleCanvasMouseUp = () => setIsDragging(false);

  const handleWheel = (e: React.WheelEvent) => {
      if (mode === 'scatter' && activeScatterId) {
          e.stopPropagation();
          e.preventDefault();
          const delta = e.deltaY * 0.1;
          setScatterImages(prev => prev.map(img => 
              img.id === activeScatterId ? { ...img, rotation: img.rotation + delta } : img
          ));
      }
  };

  // --- TOUCH HANDLERS ---
  const handleTouchStart = (e: React.TouchEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('[data-mobile-ignore-scroll="true"], button')) return;
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const touch = e.touches[0];

      if (mode === 'scatter') {
          const scaleX = wpSize.w / rect.width;
          const scaleY = wpSize.h / rect.height;
          const mouseX = (touch.clientX - rect.left) * scaleX;
          const mouseY = (touch.clientY - rect.top) * scaleY;

          const hitId = getScatterHit(mouseX, mouseY);
          if (hitId) {
              setActiveScatterId(hitId);
              setIsDragging(true);
              const img = scatterImages.find(i => i.id === hitId);
              if (img) {
                  dragTargetStartPos.current = { x: img.x, y: img.y };
                  dragStart.current = { x: mouseX, y: mouseY };
              }
          }
      } else if (mode === 'grid') {
          // Grid mode: tap tile only selects it (no dragging)
          return;
      } else if (activeWpImage) {
          setIsDragging(true);
          dragStart.current = { x: touch.clientX, y: touch.clientY };
      }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
      if (!isDragging) return;
      if (e.cancelable) e.preventDefault();
      
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const touch = e.touches[0];

      if (mode === 'scatter' && activeScatterId) {
          const scaleX = wpSize.w / rect.width;
          const scaleY = wpSize.h / rect.height;
          const mouseX = (touch.clientX - rect.left) * scaleX;
          const mouseY = (touch.clientY - rect.top) * scaleY;

          const dx = mouseX - dragStart.current.x;
          const dy = mouseY - dragStart.current.y;

          setScatterImages(prev => prev.map(img => 
              img.id === activeScatterId ? {
                  ...img,
                  x: dragTargetStartPos.current.x + dx,
                  y: dragTargetStartPos.current.y + dy
              } : img
          ));
      } else if (mode === 'wallpaper' && activeWpImage) {
          const dx = touch.clientX - dragStart.current.x;
          const dy = touch.clientY - dragStart.current.y;
          const shiftX = (dx / rect.width) * 100;
          const shiftY = (dy / rect.height) * 100;
          
          setWpImages(prev => prev.map(img => 
              img.id === activeWpId ? { ...img, offset: { x: img.offset.x + shiftX, y: img.offset.y + shiftY } } : img
          ));
          dragStart.current = { x: touch.clientX, y: touch.clientY };
      }
  };

  const handleTouchEnd = () => {
      setIsDragging(false);
  };

  // Mock WallpaperImage for Scatter BG Crop
  const scatterBgCropImage = useMemo(() => {
      if (!scatterBgImg || !scatterBgOriginalSrc) return null;
      return {
          id: 'scatter-bg',
          src: scatterBgOriginalSrc, // Use original source for crop to avoid quality loss
          img: scatterBgImg,
          width: scatterBgImg.width,
          height: scatterBgImg.height,
          name: 'Scatter Background',
          offset: { x: 0, y: 0 }
      } as WallpaperImage;
  }, [scatterBgImg, scatterBgOriginalSrc]);

  // Mock WallpaperImage for Grid Custom BG Crop
  const gridBgCropImage = useMemo(() => {
      if (!gridBgImg || !gridBgOriginalSrc) return null;
      return {
          id: 'grid-bg',
          src: gridBgOriginalSrc,
          img: gridBgImg,
          width: gridBgImg.width,
          height: gridBgImg.height,
          name: 'Grid Background',
          offset: { x: 0, y: 0 }
      } as WallpaperImage;
  }, [gridBgImg, gridBgOriginalSrc]);

  // Mock WallpaperImage for Grid Tile Crop
  const croppingGridCropImage = useMemo(() => {
      if (!croppingGridId) return null;
      const target = gridImages.find(i => i.id === croppingGridId);
      if (!target) return null;
      return {
          id: target.id,
          src: target.src,
          img: target.element,
          width: target.element.width,
          height: target.element.height,
          name: target.name,
          offset: { x: 0, y: 0 },
          bgCrop: target.cropState,
      } as WallpaperImage;
  }, [croppingGridId, gridImages]);

  // Mock WallpaperImage for Grid Selected-Image Background Crop
  const gridBgSelectedCropImage = useMemo(() => {
      if (!activeGridBgSourceImage) return null;
      return {
          id: `grid-selected-bg-${activeGridBgSourceImage.id}`,
          src: activeGridBgSourceImage.src,
          img: activeGridBgSourceImage.element,
          width: activeGridBgSourceImage.element.width,
          height: activeGridBgSourceImage.element.height,
          name: activeGridBgSourceImage.name,
          offset: { x: 0, y: 0 },
      } as WallpaperImage;
  }, [activeGridBgSourceImage]);

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-y-auto no-scrollbar lg:overflow-hidden bg-transparent`}>
      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
      
      {/* BACKGROUND CROP MODAL */}
      {croppingBgId && (() => {
          const targetWpImg = wpImages.find(i => i.id === croppingBgId);
          if (!targetWpImg) return null;
          return (
              <BackgroundCropModal 
                  key={targetWpImg.id}
                  image={targetWpImg}
                  aspectRatio={wpSize.w / wpSize.h}
                  initialCrop={targetWpImg.bgCrop}
                  onConfirm={handleBgCropConfirm}
                  onCancel={() => setCroppingBgId(null)}
                  isDark={isDark}
              />
          );
      })()}

      {(isCroppingScatterBg && scatterBgCropImage) && (
          <BackgroundCropModal 
              key="scatter-bg-crop"
              image={scatterBgCropImage}
              aspectRatio={wpSize.w / wpSize.h}
              initialCrop={scatterBgCrop}
              onConfirm={handleScatterBgCropConfirm}
              onCancel={() => setIsCroppingScatterBg(false)}
              isDark={isDark}
          />
      )}

      {(isCroppingGridBg && gridBgCropImage) && (
          <BackgroundCropModal
              key="grid-bg-crop"
              image={gridBgCropImage}
              aspectRatio={wpSize.w / wpSize.h}
              initialCrop={gridBgCrop}
              onConfirm={handleGridBgCropConfirm}
              onCancel={() => setIsCroppingGridBg(false)}
              isDark={isDark}
              title="裁切大图背景"
          />
      )}

      {(isCroppingGridSelectedBg && gridBgSelectedCropImage && activeGridBgSourceImage) && (
          <BackgroundCropModal
              key={`grid-selected-bg-crop-${activeGridBgSourceImage.id}-${wpSize.w}x${wpSize.h}`}
              image={gridBgSelectedCropImage}
              aspectRatio={wpSize.w / wpSize.h}
              initialCrop={gridBgSelectedCropForId === activeGridBgSourceImage.id ? gridBgSelectedCrop : undefined}
              onConfirm={handleGridSelectedBgCropConfirm}
              onCancel={() => setIsCroppingGridSelectedBg(false)}
              isDark={isDark}
              title="裁切大图背景"
          />
      )}

      {(croppingGridId && croppingGridCropImage) && (
          <BackgroundCropModal
              key={`grid-tile-crop-${croppingGridId}-${gridTileAspect}`}
              image={croppingGridCropImage}
              aspectRatio={gridTileAspectRatio}
              initialCrop={
                croppingGridCropImage.bgCrop &&
                Math.abs(croppingGridCropImage.bgCrop.aspectRatio - gridTileAspectRatio) <= 0.01
                  ? croppingGridCropImage.bgCrop
                  : undefined
              }
              onConfirm={handleGridTileCropConfirm}
              onCancel={() => setCroppingGridId(null)}
              isDark={isDark}
              title={`裁切图片 (${gridTileAspect})`}
              preserveAlpha={true}
          />
      )}

      {/* FULL SCREEN PREVIEW MODAL */}
      {previewSrc && (
          <div 
            data-mobile-ignore-scroll="true"
            style={glassFullscreenBackdropStyle(isDark)}
            className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${isPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            onClick={handleClosePreview}
          >
             <button onClick={handleClosePreview} className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)} aria-label="关闭全屏预览">
                <X size={24} />
             </button>
             <img 
                src={previewSrc} 
                alt="Preview" 
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm select-none [-webkit-user-drag:none] ${fullscreenContentAnimClass(isPreviewVisible)}`}
                onClick={(e) => e.stopPropagation()} 
             />
          </div>
      )}

      {/* HEADER (standalone only) */}
      {!embedded && (
      <header className="relative z-20 h-16 flex items-center justify-between px-3 md:px-8 shrink-0 sticky top-0 lg:static" 
        style={glassHeaderStyle(isDark)}>
            <div className="flex items-center gap-2 md:gap-4">
                <button onClick={onBack} className={`w-8 h-8 md:w-10 md:h-10 rounded-full ${theme.btnBg} border ${theme.border} flex items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95 group shadow-sm`}>
                    <ArrowLeft className={`w-4 h-4 md:w-5 md:h-5 ${theme.textMain} group-hover:-translate-x-0.5 transition-transform`} />
                </button>
                <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2 md:gap-3`}>
                   <div className={`p-1.5 md:p-2 rounded-xl border shadow-sm ${isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-black/5 border-black/5 text-slate-900'}`}>
                     <Layout className="w-4 h-4 md:w-5 md:h-5" />
                   </div>
                   <span className="whitespace-nowrap">宝丽来背景生成器</span>
                </h1>
            </div>
            
            {mode === 'wallpaper' && (
              <div className="flex gap-2">
                  <button onClick={handleBatchDownload} disabled={isProcessing || wpImages.length === 0} className={`px-3 md:px-4 py-2 rounded-xl font-medium text-xs md:text-sm shadow-lg flex items-center gap-2 disabled:opacity-50 transition-all duration-300 active:scale-95 ${theme.primaryBtnBg}`}>
                      {isProcessing ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                      <span className="hidden sm:inline">批量下载</span>
                  </button>
              </div>
            )}
      </header>
      )}

      {/* MAIN CONTENT */}
      <div className="relative z-10 flex flex-1 flex-col lg:flex-row min-h-0 w-full p-0 gap-0">
           <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileUpload} accept="image/*" />
           
           {/* LEFT SIDEBAR (Controls) */}
           <aside 
             className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[48%] lg:h-full relative overflow-hidden rounded-none border-t lg:border-t-0 lg:border-r ${flatDividerClass(isDark)} transition-all`}
             style={uiPanelStyle}
           >
              {/* 模式切换固定在设置区顶部（移动端与桌面端一致） */}
              <div className={`p-2.5 sm:p-3 lg:px-6 lg:py-4 border-b ${theme.border} shrink-0`}>
                <LiquidSegmented
                  isDark={isDark}
                  fullWidth={true}
                  size="sm"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'wallpaper', label: '单张生成' },
                    { value: 'grid', label: '九宫格' },
                    { value: 'scatter', label: '随机散布' },
                  ]}
                />
              </div>

              <div className="flex-1 overflow-y-auto p-4 md:px-6 md:pt-6 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-6 space-y-5 no-scrollbar">
                  {/* 上传图片（仅桌面端设置区显示；移动端直接点击预览区或列表上传） */}
                  <div className="hidden lg:block">
                    <CollapsibleSection
                      title={mode === 'grid' ? `上传图片 (${gridImages.length}/9)` : '上传图片'}
                      isDark={isDark}
                      noDivider
                    >
                      <div
                        onClick={() => {
                          if (mode === 'grid' && gridImages.length >= 9) return;
                          fileInputRef.current?.click();
                        }}
                        className={`border border-dashed ${isDark ? 'border-white/15 hover:border-white/30' : 'border-black/15 hover:border-black/30'} rounded-[12px] p-4 flex flex-col items-center justify-center text-center ${mode === 'grid' && gridImages.length >= 9 ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${theme.btnBg} transition-colors gap-1.5 group`}
                      >
                        <div className={`p-2 rounded-full ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                          <Upload size={17} strokeWidth={1.75} className={theme.textMain} />
                        </div>
                        <div className="flex flex-col">
                          <span className={`text-xs font-semibold ${theme.textMain}`}>
                            {mode === 'grid' && gridImages.length >= 9 ? '已满 9 张图片' : '点击添加图片'}
                          </span>
                          <span className="text-[10px] opacity-50 mt-0.5">
                            {mode === 'grid' ? '最多 9 张，支持拖拽调整顺序' : '支持 JPG、PNG、WebP 格式'}
                          </span>
                        </div>
                      </div>
                    </CollapsibleSection>
                  </div>

                  {/* 九宫格模式控制 */}
                  {mode === 'grid' && (
                      <>
                        <CollapsibleSection
                          title="输出尺寸"
                          isDark={isDark}
                          noDivider
                          className={isDesktopViewport ? `pt-4 border-t ${theme.border}` : ''}
                        >
                            <div className="grid grid-cols-3 gap-2">
                                {WALLPAPER_SIZES.map((size) => {
                                    const isActive = wpSize.id === size.id;
                                    const currentW = isActive ? wpSize.w : size.w;
                                    const currentH = isActive ? wpSize.h : size.h;
                                    const ratio = currentW / currentH;
                                    const isLandscape = ratio >= 1;
                                    return (
                                        <button
                                            key={size.id}
                                            onClick={() => handleSizeClick(size)}
                                            className={`w-full h-[60px] px-2 rounded-[8px] text-[11px] font-semibold transition-colors flex flex-col items-center justify-center gap-1.5
                                                ${isActive
                                                    ? theme.activeTab
                                                    : `${theme.btnBg} ${theme.textMain}`
                                                }
                                            `}
                                        >
                                            <div className="w-4 h-4 flex items-center justify-center shrink-0">
                                                <div
                                                    className={`border-[1.5px] rounded-[1.5px] transition-all ${isActive ? 'border-current' : 'border-current opacity-40'}`}
                                                    style={{
                                                        aspectRatio: `${ratio}`,
                                                        width: isLandscape ? '100%' : 'auto',
                                                        height: !isLandscape ? '100%' : 'auto'
                                                    }}
                                                />
                                            </div>
                                            <span className="whitespace-nowrap leading-none font-mono">{size.id}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </CollapsibleSection>

                        <CollapsibleSection title="单张比例" isDark={isDark} contentClassName="pt-3">
                            <div className="grid grid-cols-3 gap-2">
                                {GRID_TILE_ASPECTS.map((preset) => {
                                    const isActive = gridTileAspect === preset.id;
                                    const isLandscape = preset.ratio >= 1;
                                    return (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            onClick={() => handleGridTileAspectChange(preset.id)}
                                            className={`w-full h-[64px] px-1.5 rounded-[8px] text-[11px] font-semibold transition-colors flex flex-col items-center justify-center gap-1
                                                ${isActive ? theme.activeTab : `${theme.btnBg} ${theme.textMain}`}
                                            `}
                                        >
                                            <div className="w-4 h-4 flex items-center justify-center shrink-0">
                                                <div
                                                    className={`border-[1.5px] rounded-[1.5px] transition-all ${isActive ? 'border-current' : 'border-current opacity-40'}`}
                                                    style={{
                                                        aspectRatio: `${preset.ratio}`,
                                                        width: isLandscape ? '100%' : 'auto',
                                                        height: !isLandscape ? '100%' : 'auto',
                                                    }}
                                                />
                                            </div>
                                            <span className="whitespace-nowrap leading-none font-mono text-[10px]">{preset.label}</span>
                                            <span className="whitespace-nowrap leading-none text-[9px] opacity-60">{preset.sub}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </CollapsibleSection>

                        <CollapsibleSection
                          title="大图背景"
                          isDark={isDark}
                          contentClassName="pt-3 space-y-2.5"
                          rightExtra={
                            gridBgMode === 'image' && gridBgImg ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => gridBgInputRef.current?.click()}
                                  className={`text-[10px] px-2 py-1 rounded-[7px] transition-colors flex items-center gap-1 ${theme.btnBg}`}
                                  title="更换自定义背景图"
                                >
                                  <Upload size={10} /> 更换
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIsCroppingGridBg(true)}
                                  className={`text-[10px] px-2 py-1 rounded-[7px] transition-colors flex items-center gap-1 ${theme.btnBg}`}
                                >
                                  <Crop size={10} /> 裁切背景
                                </button>
                              </div>
                            ) : gridBgMode === 'gridImage' && activeGridBgSourceImage ? (
                              <div className="flex items-center gap-1.5">
                                {gridBgSelectedCropForId === activeGridBgSourceImage.id && gridBgSelectedCroppedImg && (
                                  <button
                                    type="button"
                                    onClick={resetGridSelectedBgCrop}
                                    className="text-[10px] px-2 py-1 rounded-[7px] text-red-400 hover:bg-red-500/10 transition-colors"
                                    title="重置背景裁切"
                                  >
                                    重置
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setIsCroppingGridSelectedBg(true)}
                                  className={`text-[10px] px-2 py-1 rounded-[7px] transition-colors flex items-center gap-1 ${theme.btnBg}`}
                                >
                                  <Crop size={10} /> {gridBgSelectedCropForId === activeGridBgSourceImage.id && gridBgSelectedCroppedImg ? '重裁背景' : '裁切背景'}
                                </button>
                              </div>
                            ) : null
                          }
                        >
                            <LiquidSegmented
                              isDark={isDark}
                              fullWidth={true}
                              size="sm"
                              value={gridBgMode === 'solid' ? 'solid' : 'images'}
                              onChange={(val) => {
                                if (val === 'solid') {
                                  setGridBgMode('solid');
                                } else {
                                  const preferred =
                                    lastGridImageBgTypeRef.current === 'image' && gridBgImg
                                      ? 'image'
                                      : 'gridImage';
                                  setGridBgMode(preferred);
                                }
                              }}
                              options={[
                                { value: 'solid', label: '纯色' },
                                { value: 'images', label: '图片' },
                              ]}
                            />

                            {/* 紧凑且高度一致的容器，减少留白并确保两页切换不跳动；留出 overflow 空间避免选中色块边框截断 */}
                            <div className="h-[188px] lg:h-[174px] flex flex-col justify-between overflow-visible">
                              {gridBgMode === 'solid' ? (
                                <>
                                  <div className="space-y-2.5 pt-0.5">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs opacity-75">纯色背景</span>
                                      <GlassColorPicker
                                        value={gridBgColor}
                                        onChange={setGridBgColor}
                                        isDark={isDark}
                                      />
                                    </div>
                                    <div className="grid grid-cols-6 gap-1.5 px-0.5 py-0.5">
                                      {[
                                        '#f4f4f2', '#ffffff', '#ebe6dc', '#d8d2c5', '#f3e6e4', '#e3ebe6',
                                        '#141416', '#1f242d', '#2b2123', '#252d28', '#3a332c', '#000000',
                                      ].map((swatch) => {
                                        const isSwActive = gridBgColor.toLowerCase() === swatch;
                                        return (
                                          <button
                                            key={swatch}
                                            type="button"
                                            onClick={() => setGridBgColor(swatch)}
                                            className={`h-7 rounded-[7px] border transition-transform active:scale-95 ${
                                              isSwActive
                                                ? isDark ? 'border-white scale-105 shadow-sm z-10 relative' : 'border-[#141416] scale-105 shadow-sm z-10 relative'
                                                : isDark ? 'border-white/15 opacity-80 hover:opacity-100' : 'border-black/15 opacity-80 hover:opacity-100'
                                            }`}
                                            style={{ backgroundColor: swatch }}
                                            title={swatch}
                                          />
                                        );
                                      })}
                                    </div>
                                  </div>
                                  <p className="text-[11px] opacity-45 leading-snug">
                                    纯色作为九宫格底色，图片透明区域将直接透出当前底色。
                                  </p>
                                </>
                              ) : (
                                <>
                                  <div className="pt-0.5 min-h-0">
                                    <input
                                      type="file"
                                      ref={gridBgInputRef}
                                      className="hidden"
                                      onChange={handleGridBgUpload}
                                      accept="image/*"
                                    />
                                    <div className="grid grid-cols-5 gap-1.5">
                                      {gridImages.slice(0, 9).map((img, idx) => {
                                        const selected =
                                          gridBgMode === 'gridImage' &&
                                          (gridBgImageId || gridImages[0]?.id) === img.id;
                                        return (
                                          <button
                                            key={img.id}
                                            type="button"
                                            onClick={() => {
                                              lastGridImageBgTypeRef.current = 'gridImage';
                                              setGridBgMode('gridImage');
                                              if (img.id !== gridBgImageId) {
                                                setGridBgImageId(img.id);
                                                if (gridBgSelectedCropForId && gridBgSelectedCropForId !== img.id) {
                                                  resetGridSelectedBgCrop();
                                                }
                                              }
                                            }}
                                            className={`relative aspect-square rounded-[7px] overflow-hidden border-2 transition-all ${
                                              selected
                                                ? isDark ? 'border-white scale-[1.03]' : 'border-[#141416] scale-[1.03]'
                                                : 'border-transparent opacity-65 hover:opacity-100'
                                            }`}
                                            title={`使用第 ${idx + 1} 张作为背景`}
                                          >
                                            <img src={img.previewSrc || img.src} alt={img.name} decoding="async" className="w-full h-full object-cover" />
                                            <span className="absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[3px]">
                                              {idx + 1}
                                            </span>
                                          </button>
                                        );
                                      })}

                                      {gridBgImg && gridBgOriginalSrc ? (
                                        <div
                                          role="button"
                                          tabIndex={0}
                                          onClick={() => {
                                            lastGridImageBgTypeRef.current = 'image';
                                            setGridBgMode('image');
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                              e.preventDefault();
                                              lastGridImageBgTypeRef.current = 'image';
                                              setGridBgMode('image');
                                            }
                                          }}
                                          className={`group/custombg relative aspect-square rounded-[7px] overflow-hidden border-2 cursor-pointer transition-all ${
                                            gridBgMode === 'image'
                                              ? isDark ? 'border-white scale-[1.03]' : 'border-[#141416] scale-[1.03]'
                                              : 'border-transparent opacity-70 hover:opacity-100'
                                          }`}
                                          title="使用上传的自定义背景图"
                                        >
                                          <img
                                            src={gridBgCroppedSrc || gridBgOriginalSrc}
                                            alt="自定义背景"
                                            decoding="async"
                                            className="w-full h-full object-cover pointer-events-none"
                                          />
                                          <span className="absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold leading-none px-1 py-0.5 rounded-[3px] pointer-events-none">
                                            自
                                          </span>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              if (gridBgOriginalSrc && gridBgOriginalSrc.startsWith('blob:')) URL.revokeObjectURL(gridBgOriginalSrc);
                                              if (gridBgCroppedSrc && gridBgCroppedSrc.startsWith('blob:')) URL.revokeObjectURL(gridBgCroppedSrc);
                                              setGridBgImg(null);
                                              setGridBgOriginalSrc(null);
                                              setGridBgCroppedSrc(null);
                                              setGridBgCrop(undefined);
                                              lastGridImageBgTypeRef.current = 'gridImage';
                                              setGridBgMode('gridImage');
                                            }}
                                            className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-[4px] bg-black/75 text-white flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-red-500 transition-all"
                                            title="移除自定义背景图"
                                            aria-label="移除自定义背景图"
                                          >
                                            <X size={9} />
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => gridBgInputRef.current?.click()}
                                          className={`aspect-square rounded-[7px] border border-dashed ${
                                            isDark ? 'border-white/20 hover:border-white/40' : 'border-black/20 hover:border-black/40'
                                          } ${theme.btnBg} flex flex-col items-center justify-center gap-0.5 transition-all hover:opacity-90 active:scale-95`}
                                          title="上传自定义背景图"
                                          aria-label="上传自定义背景图"
                                        >
                                          <Upload size={13} className="opacity-75" />
                                          <span className="text-[8px] leading-none opacity-65">上传</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className={`space-y-1.5 pt-1 ${gridImages.length === 0 && !gridBgImg ? 'opacity-40 pointer-events-none' : ''}`}>
                                    <div className="flex justify-between text-[11px] opacity-70">
                                      <span>背景模糊</span>
                                      <span className="font-mono">{gridBgBlur}px</span>
                                    </div>
                                    <input
                                      type="range"
                                      min="0"
                                      max="60"
                                      step="1"
                                      value={gridBgBlur}
                                      onChange={(e) => setGridBgBlur(parseInt(e.target.value))}
                                      className={rangeCls}
                                    />
                                  </div>
                                </>
                              )}
                            </div>
                        </CollapsibleSection>

                        <CollapsibleSection
                          title="网格与样式"
                          isDark={isDark}
                          contentClassName="pt-3 space-y-5"
                        >
                            <div className="space-y-5">
                                <div className="space-y-2">
                                    <div className="flex justify-between text-[11px] opacity-70">
                                        <span>图片大小</span>
                                        <span className="font-mono">{Math.round(gridScale * 100)}%</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0.5"
                                        max="1.0"
                                        step="0.01"
                                        value={gridScale}
                                        onChange={(e) => setGridScale(parseFloat(e.target.value))}
                                        className={rangeCls}
                                    />
                                </div>

                                <div className="space-y-2">
                                    <div className="flex justify-between text-[11px] opacity-70">
                                        <span>图片间距</span>
                                        <span className="font-mono">{gridGap}px</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="100"
                                        step="1"
                                        value={gridGap}
                                        onChange={(e) => setGridGap(parseInt(e.target.value))}
                                        className={rangeCls}
                                    />
                                </div>

                                <div className="space-y-2">
                                    <div className="flex justify-between text-[11px] opacity-70">
                                        <span>圆角</span>
                                        <span className="font-mono">{gridRadius}px</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="100"
                                        step="1"
                                        value={gridRadius}
                                        onChange={(e) => setGridRadius(parseInt(e.target.value))}
                                        className={rangeCls}
                                    />
                                </div>

                                {/* 阴影设置 */}
                                <div>
                                    <div className="flex justify-between text-xs font-bold opacity-75 mb-3">
                                        <span>图片阴影</span>
                                    </div>
                                    <div className="space-y-4">
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>阴影强度</span>
                                                <span className="font-mono tabular-nums">{Math.round(gridShadow * 100)}%</span>
                                            </div>
                                            <input type="range" min="0" max="1" step="0.05" value={gridShadow} onChange={(e) => setGridShadow(parseFloat(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>模糊程度</span>
                                                <span className="font-mono tabular-nums">{gridShadowBlur}px</span>
                                            </div>
                                            <input type="range" min="0" max="80" step="1" value={gridShadowBlur} onChange={(e) => setGridShadowBlur(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>水平偏移</span>
                                                <span className="font-mono tabular-nums">{gridShadowX}px</span>
                                            </div>
                                            <input type="range" min="-50" max="50" step="1" value={gridShadowX} onChange={(e) => setGridShadowX(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>垂直偏移</span>
                                                <span className="font-mono tabular-nums">{gridShadowY}px</span>
                                            </div>
                                            <input type="range" min="-50" max="50" step="1" value={gridShadowY} onChange={(e) => setGridShadowY(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </CollapsibleSection>

                        <div className="text-[10px] opacity-40 pt-1 text-center">
                            提示：点击预览区图片或下方缩略图选中后可裁切，拖拽列表可调整排列顺序。
                        </div>
                      </>
                  )}
                  
                  {/* 随机散布模式控制 */}
                  {mode === 'scatter' && (
                      <>
                        <CollapsibleSection
                          title="输出尺寸"
                          isDark={isDark}
                          noDivider
                          className={isDesktopViewport ? `pt-4 border-t ${theme.border}` : ''}
                        >
                            <div className="grid grid-cols-3 gap-2">
                                {WALLPAPER_SIZES.map((size) => {
                                    const isActive = wpSize.id === size.id;
                                    const currentW = isActive ? wpSize.w : size.w;
                                    const currentH = isActive ? wpSize.h : size.h;
                                    const ratio = currentW / currentH;
                                    const isLandscape = ratio >= 1;
                                    return (
                                        <button
                                            key={size.id}
                                            onClick={() => handleSizeClick(size)}
                                            className={`w-full h-[60px] px-2 rounded-[8px] text-[11px] font-semibold transition-colors flex flex-col items-center justify-center gap-1.5
                                                ${isActive 
                                                    ? theme.activeTab 
                                                    : `${theme.btnBg} ${theme.textMain}`
                                                }
                                            `}
                                        >
                                            <div className="w-4 h-4 flex items-center justify-center shrink-0">
                                                <div 
                                                    className={`border-[1.5px] rounded-[1.5px] transition-all ${isActive ? 'border-current' : 'border-current opacity-40'}`} 
                                                    style={{ 
                                                        aspectRatio: `${ratio}`, 
                                                        width: isLandscape ? '100%' : 'auto',
                                                        height: !isLandscape ? '100%' : 'auto'
                                                    }}
                                                />
                                            </div>
                                            <span className="whitespace-nowrap leading-none font-mono">{size.id}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </CollapsibleSection>

                        <CollapsibleSection title="背景设置" isDark={isDark} contentClassName="pt-3 space-y-4">
                            <div className="space-y-4">
                                {/* 上传背景 */}
                                <div className="flex gap-2">
                                    <button 
                                        onClick={() => scatterBgInputRef.current?.click()}
                                        className={`flex-1 py-2.5 rounded-xl border border-dashed ${isDark ? 'border-white/15' : 'border-black/15'} ${theme.btnBg} flex items-center justify-center gap-2 text-xs font-medium transition-all hover:opacity-80 active:scale-95`}
                                    >
                                        <Upload size={14} /> {scatterBgImg ? '更换背景图片' : '上传自定义背景图'}
                                    </button>
                                    <input type="file" ref={scatterBgInputRef} className="hidden" onChange={handleScatterBgUpload} accept="image/*" />
                                    
                                    {scatterBgImg && (
                                        <button 
                                            onClick={() => setIsCroppingScatterBg(true)}
                                            className={`px-3 rounded-xl ${theme.btnBg} hover:bg-opacity-80 transition-all text-xs flex items-center justify-center`}
                                            title="裁切背景"
                                        >
                                            <Crop size={14} />
                                        </button>
                                    )}
                                </div>

                                {/* 移除背景 */}
                                {scatterBgImg && (
                                    <button 
                                        onClick={() => {
                                            setScatterBgImg(null);
                                            setScatterBgOriginalSrc(null);
                                            setScatterBgCrop(undefined);
                                        }} 
                                        className="w-full py-1.5 text-xs text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                                    >
                                        移除图片，使用纯色
                                    </button>
                                )}

                                {scatterBgImg && (
                                    <div className="space-y-2">
                                        <div className="flex justify-between text-xs opacity-70">
                                            <span>背景模糊</span>
                                            <span>{scatterBgBlur}px</span>
                                        </div>
                                        <input 
                                            type="range" min="0" max="50" step="1" 
                                            value={scatterBgBlur} 
                                            onChange={(e) => setScatterBgBlur(parseInt(e.target.value))}
                                            className={rangeCls}
                                        />
                                    </div>
                                )}

                                {!scatterBgImg && (
                                    <div className="flex items-center gap-2.5 py-1">
                                        <GlassColorPicker
                                          value={scatterBgColor}
                                          onChange={setScatterBgColor}
                                          isDark={isDark}
                                        />
                                        <span className="text-xs opacity-75">纯色背景</span>
                                    </div>
                                )}
                            </div>
                        </CollapsibleSection>

                        <CollapsibleSection title="布局调整" isDark={isDark} contentClassName="pt-3 space-y-5">
                            <div className="space-y-5">
                                <div className="space-y-2.5">
                                <div className="flex justify-between text-xs opacity-70">
                                    <span>照片大小缩放</span>
                                    <span>{Math.round(scatterScale * 100)}%</span>
                                </div>
                                <input 
                                    type="range" min="0.3" max="1.2" step="0.1" 
                                    value={scatterScale} 
                                    onChange={(e) => setScatterScale(parseFloat(e.target.value))}
                                    className={rangeCls}
                                />
                                </div>
                                
                                {activeScatterId && (
                                    <div className={`space-y-2.5 p-3 rounded-[9px] ${theme.bgItem}`}>
                                        <div className={`flex justify-between text-xs opacity-70 ${theme.textMain}`}>
                                            <span>选中图片旋转</span>
                                            <span>{Math.round(scatterImages.find(i => i.id === activeScatterId)?.rotation || 0)}°</span>
                                        </div>
                                        <input 
                                            type="range" min="-180" max="180" step="1" 
                                            value={scatterImages.find(i => i.id === activeScatterId)?.rotation || 0} 
                                            onChange={(e) => {
                                                const val = parseFloat(e.target.value);
                                                setScatterImages(prev => prev.map(img => img.id === activeScatterId ? { ...img, rotation: val } : img));
                                            }}
                                            className={rangeCls}
                                        />
                                    </div>
                                )}

                                {/* 阴影设置 */}
                                <div>
                                    <div className="flex justify-between text-xs font-bold opacity-75 mb-3">
                                        <span>图片阴影</span>
                                    </div>
                                    <div className="space-y-4">
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>阴影强度</span>
                                                <span className="font-mono tabular-nums">{Math.round(scatterShadow * 100)}%</span>
                                            </div>
                                            <input type="range" min="0" max="1" step="0.05" value={scatterShadow} onChange={(e) => setScatterShadow(parseFloat(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>模糊程度</span>
                                                <span className="font-mono tabular-nums">{scatterShadowBlur}px</span>
                                            </div>
                                            <input type="range" min="0" max="100" step="1" value={scatterShadowBlur} onChange={(e) => setScatterShadowBlur(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>水平偏移</span>
                                                <span className="font-mono tabular-nums">{scatterShadowX}px</span>
                                            </div>
                                            <input type="range" min="-50" max="50" step="1" value={scatterShadowX} onChange={(e) => setScatterShadowX(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>垂直偏移</span>
                                                <span className="font-mono tabular-nums">{scatterShadowY}px</span>
                                            </div>
                                            <input type="range" min="-50" max="50" step="1" value={scatterShadowY} onChange={(e) => setScatterShadowY(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                    </div>
                                </div>

                                <button 
                                onClick={handleScatterShuffle}
                                className={`w-full py-2.5 rounded-[10px] font-medium text-xs flex items-center justify-center gap-2 transition-all active:scale-95 ${theme.btnBg} ${theme.textHighlight}`}
                                >
                                <RefreshCw size={14} /> 随机打乱布局
                                </button>
                            </div>
                        </CollapsibleSection>
                      </>
                  )}

                  {/* 单张壁纸模式控制 */}
                  {mode === 'wallpaper' && (
                      <>
                        <CollapsibleSection
                          title="输出尺寸"
                          isDark={isDark}
                          noDivider
                          className={isDesktopViewport ? `pt-4 border-t ${theme.border}` : ''}
                        >
                            <div className="grid grid-cols-3 gap-2">
                                {WALLPAPER_SIZES.map((size) => {
                                    const isActive = wpSize.id === size.id;
                                    const currentW = isActive ? wpSize.w : size.w;
                                    const currentH = isActive ? wpSize.h : size.h;
                                    const ratio = currentW / currentH;
                                    const isLandscape = ratio >= 1;
                                    
                                    return (
                                        <button
                                            key={size.id}
                                            onClick={() => handleSizeClick(size)}
                                            className={`w-full h-[60px] px-2 rounded-[8px] text-[11px] font-semibold transition-colors flex flex-col items-center justify-center gap-1.5
                                                ${isActive 
                                                    ? theme.activeTab 
                                                    : `${theme.btnBg} ${theme.textMain}`
                                                }
                                            `}
                                        >
                                            <div className="w-4 h-4 flex items-center justify-center shrink-0">
                                                <div 
                                                    className={`border-[1.5px] rounded-[1.5px] transition-all ${isActive ? 'border-current' : 'border-current opacity-40'}`} 
                                                    style={{ 
                                                        aspectRatio: `${ratio}`, 
                                                        width: isLandscape ? '100%' : 'auto',
                                                        height: !isLandscape ? '100%' : 'auto'
                                                    }}
                                                />
                                            </div>
                                            <span className="whitespace-nowrap leading-none font-mono">{size.id}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </CollapsibleSection>

                        <CollapsibleSection
                          title="样式调整"
                          isDark={isDark}
                          contentClassName="pt-3 space-y-5"
                          rightExtra={
                            <button
                              type="button"
                              onClick={() => activeWpId && setCroppingBgId(activeWpId)}
                              disabled={!activeWpId}
                              className={`text-[10px] px-2 py-1 rounded-[7px] transition-colors flex items-center gap-1 ${theme.btnBg} disabled:opacity-45`}
                            >
                              <Crop size={10} /> 裁切背景
                            </button>
                          }
                        >
                            <div className="space-y-5">
                                <div className="space-y-2">
                                    <div className="flex justify-between text-[11px] opacity-70">
                                        <span>背景模糊</span>
                                        <span className="font-mono">{wpBlur}px</span>
                                    </div>
                                    <input type="range" min="0" max="100" value={wpBlur} onChange={(e) => setWpBlur(parseInt(e.target.value))} className={rangeCls} />
                                </div>

                                <div className="space-y-2">
                                    <div className="flex justify-between text-[11px] opacity-70">
                                        <span>前景缩放</span>
                                        <span className="font-mono">{Math.round(wpScale * 100)}%</span>
                                    </div>
                                    <input type="range" min="0.3" max="1.0" step="0.01" value={wpScale} onChange={(e) => setWpScale(parseFloat(e.target.value))} className={rangeCls} />
                                </div>

                                <div className="space-y-2">
                                    <div className="flex justify-between text-[11px] opacity-70">
                                        <span>圆角</span>
                                        <span className="font-mono">{wpRadius}px</span>
                                    </div>
                                    <input type="range" min="0" max="100" value={wpRadius} onChange={(e) => setWpRadius(parseInt(e.target.value))} className={rangeCls} />
                                </div>

                                {/* 阴影设置 */}
                                <div>
                                    <div className="flex justify-between text-xs font-bold opacity-75 mb-3">
                                        <span>阴影设置</span>
                                    </div>
                                    <div className="space-y-4">
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>阴影强度</span>
                                                <span className="font-mono tabular-nums">{Math.round(wpShadow * 100)}%</span>
                                            </div>
                                            <input type="range" min="0" max="1" step="0.05" value={wpShadow} onChange={(e) => setWpShadow(parseFloat(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>模糊程度</span>
                                                <span className="font-mono tabular-nums">{wpShadowBlur}px</span>
                                            </div>
                                            <input type="range" min="0" max="100" step="1" value={wpShadowBlur} onChange={(e) => setWpShadowBlur(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>水平偏移</span>
                                                <span className="font-mono tabular-nums">{wpShadowX}px</span>
                                            </div>
                                            <input type="range" min="-100" max="100" step="1" value={wpShadowX} onChange={(e) => setWpShadowX(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>垂直偏移</span>
                                                <span className="font-mono tabular-nums">{wpShadowY}px</span>
                                            </div>
                                            <input type="range" min="-100" max="100" step="1" value={wpShadowY} onChange={(e) => setWpShadowY(parseInt(e.target.value))} className={rangeCls} />
                                        </div>
                                    </div>
                                </div>

                                {/* 蒙版设置 */}
                                <div className="pt-1 space-y-2.5">
                                    <div className="flex justify-between items-center text-[11px] opacity-70">
                                        <span>蒙版设置</span>
                                        <div className="flex items-center gap-2">
                                            <GlassColorPicker
                                              value={wpBgOverlay}
                                              onChange={setWpBgOverlay}
                                              isDark={isDark}
                                            />
                                            <span className="font-mono">{Math.round(wpBgOverlayOp * 100)}%</span>
                                        </div>
                                    </div>
                                    <input type="range" min="0" max="0.9" step="0.05" value={wpBgOverlayOp} onChange={(e) => setWpBgOverlayOp(parseFloat(e.target.value))} className={rangeCls} />
                                </div>
                            </div>
                        </CollapsibleSection>
                        
                        <div className="text-[10px] opacity-40 pt-2 text-center">
                            提示：拖动右侧预览区的图片可调整位置，点击预览区悬浮按钮可重置。
                        </div>
                      </>
                  )}

              </div>
           </aside>

           {/* RIGHT PREVIEW (Visual Top on Mobile, Right on Desktop) */}
           <main 
             className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative rounded-none overflow-hidden transition-all items-center"
             onMouseMove={handleCanvasMouseMove}
             onMouseUp={handleCanvasMouseUp}
             onMouseLeave={handleCanvasMouseUp}
             onWheel={handleWheel}
             onTouchStart={handleTouchStart}
             onTouchMove={handleTouchMove}
             onTouchEnd={handleTouchEnd}
           >
               <div
                 aria-hidden="true"
                 className="absolute -top-14 inset-x-0 pointer-events-none z-0 overflow-hidden"
                 style={{
                   ...glassPreviewStyle(isDark),
                   bottom:
                     !isDesktopViewport && hasImages && isMobileQueueOpen
                       ? `${mobileQueueCutPx}px`
                       : '0px',
                 }}
               />
               {/* Preview Header Row (matches PolaroidFrameGenerator so preview never overlaps button) */}
               {embedded && (
                 <div className="relative z-20 w-full flex items-center justify-between px-3 pt-[calc(0.65rem+env(safe-area-inset-top,0px))] pb-1.5 lg:px-8 lg:pt-6 lg:pb-2 shrink-0">
                   <span className={`text-xs font-semibold tracking-wide ${theme.textMain} opacity-70`}>
                     {mode === 'wallpaper'
                       ? `图片预览${wpImages.length > 0 ? ` (${wpImages.length})` : ''}`
                       : mode === 'grid'
                         ? `九宫格预览${gridImages.length > 0 ? ` (${gridImages.length}/9)` : ''}`
                         : `散布预览${scatterImages.length > 0 ? ` (${scatterImages.length})` : ''}`}
                   </span>
                   <button
                     type="button"
                     onClick={handleBatchDownload}
                     disabled={mode !== 'wallpaper' || isProcessing || wpImages.length === 0}
                     aria-hidden={mode !== 'wallpaper'}
                     tabIndex={mode !== 'wallpaper' ? -1 : undefined}
                     className={`px-3.5 py-1.5 rounded-[8px] font-medium text-xs flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed active:scale-95 ${theme.primaryBtnBg} ${
                       mode !== 'wallpaper' ? 'invisible pointer-events-none' : ''
                     }`}
                   >
                     {isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                     <span>批量下载</span>
                   </button>
                 </div>
               )}

               {/* Content Area */}
               <div className={`flex-1 w-full min-h-0 relative z-10 flex items-center justify-center px-2.5 pb-2.5 sm:px-4 sm:pb-4 lg:px-8 lg:pb-6 ${
                 embedded ? 'pt-1 lg:pt-2' : 'pt-3 lg:pt-6'
               }`}>
                   {hasImages ? (
                       mode === 'wallpaper' ? (
                           <div className="w-full h-full flex items-center justify-center">
                               {/* Single Canvas Preview for Wallpaper Mode */}
                               <div 
                                  className={`relative transition-all duration-300 group/canvas rounded-xl overflow-hidden ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`} 
                                  style={{ 
                                      maxHeight: '100%', 
                                      maxWidth: '100%', 
                                      aspectRatio: `${wpSize.w}/${wpSize.h}`,
                                      boxShadow: '0 10px 30px -5px rgba(0, 0, 0, 0.3)',
                                      touchAction: 'none' // Important for touch drag
                                  }}
                                  onMouseDown={handleCanvasMouseDown}
                               >
                                  <canvas
                                    ref={(node) => {
                                      wpCanvasARef.current = node;
                                      if (activeWpLayer === 0) canvasRef.current = node;
                                    }}
                                    width={previewDims.w}
                                    height={previewDims.h}
                                    className={`w-full h-full object-contain bg-white block transition-opacity duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                      activeWpLayer === 0 ? 'opacity-100 relative z-[2]' : 'opacity-0 absolute inset-0 z-[1] pointer-events-none'
                                    }`}
                                  />
                                  <canvas
                                    ref={(node) => {
                                      wpCanvasBRef.current = node;
                                      if (activeWpLayer === 1) canvasRef.current = node;
                                    }}
                                    width={previewDims.w}
                                    height={previewDims.h}
                                    className={`w-full h-full object-contain bg-white block transition-opacity duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                      activeWpLayer === 1 ? 'opacity-100 relative z-[2]' : 'opacity-0 absolute inset-0 z-[1] pointer-events-none'
                                    }`}
                                  />
                                  
                                  {/* Overlay Controls */}
                                  <div className="absolute bottom-4 right-4 flex gap-2 z-20">
                                      {/* Reset Button */}
                                      <div className={`transition-all duration-300 ${activeWpImage && (activeWpImage.offset.x !== 0 || activeWpImage.offset.y !== 0) ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'}`}>
                                          <button 
                                              onClick={(e) => { e.stopPropagation(); handleResetPosition(); }}
                                              className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                              title="重置位置"
                                          >
                                              <RefreshCw size={16} />
                                          </button>
                                      </div>

                                      {/* Download Button (Only shows if there is an active image) */}
                                      <div className={`transition-all duration-300 delay-75 ${activeWpImage ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'}`}>
                                          <button 
                                              onClick={(e) => { e.stopPropagation(); if(activeWpImage) handleSingleDownload(e, activeWpImage); }}
                                              className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                              title="下载此张"
                                          >
                                              <Download size={16} />
                                          </button>
                                      </div>

                                      {/* Preview Button */}
                                      <div className={`transition-all duration-300 delay-150 ${activeWpImage ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'}`}>
                                          <button 
                                              onClick={(e) => { e.stopPropagation(); if(activeWpImage) handlePreview(e, activeWpImage); }}
                                              className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                              title="全屏预览"
                                          >
                                              <Maximize size={16} />
                                          </button>
                                      </div>
                                  </div>
                               </div>
                           </div>
                       ) : mode === 'grid' ? (
                           /* Interactive Fluid Preview for Grid (九宫格) Mode */
                           <div className="flex items-center justify-center h-full w-full">
                               <div
                                  ref={gridPreviewBoxRef}
                                  className="relative transition-[aspect-ratio] duration-300 group/canvas overflow-hidden rounded-xl select-none touch-none"
                                  style={{
                                      maxHeight: '100%',
                                      maxWidth: '100%',
                                      aspectRatio: `${wpSize.w}/${wpSize.h}`,
                                      boxShadow: '0 10px 30px -5px rgba(0, 0, 0, 0.3)',
                                  }}
                                  onPointerDown={(e) => {
                                    if ((e.target as HTMLElement | null)?.closest('button')) return;
                                    // Tap on empty background area keeps current selection or ignores
                                  }}
                               >
                                  {/* Double-buffered Background Canvases for smooth crossfade when switching selected background */}
                                  <canvas
                                     ref={(node) => {
                                       gridBgCanvasARef.current = node;
                                       if (activeGridBgLayer === 0) canvasRef.current = node;
                                     }}
                                     width={previewDims.w}
                                     height={previewDims.h}
                                     className={`w-full h-full object-contain block pointer-events-none transition-opacity duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                       activeGridBgLayer === 0 ? 'opacity-100 relative z-[2]' : 'opacity-0 absolute inset-0 z-[1]'
                                     }`}
                                  />
                                  <canvas
                                     ref={(node) => {
                                       gridBgCanvasBRef.current = node;
                                       if (activeGridBgLayer === 1) canvasRef.current = node;
                                     }}
                                     width={previewDims.w}
                                     height={previewDims.h}
                                     className={`w-full h-full object-contain block pointer-events-none transition-opacity duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                       activeGridBgLayer === 1 ? 'opacity-100 relative z-[2]' : 'opacity-0 absolute inset-0 z-[1]'
                                     }`}
                                  />

                                  {/* Interactive Fluid Spring-Animated 3x3 Tiles (0 React re-renders during drag) */}
                                  {gridPreviewBoxSize.w > 0 && gridPreviewBoxSize.h > 0 && (() => {
                                    const boxW = gridPreviewBoxSize.w;
                                    const boxH = gridPreviewBoxSize.h;
                                    const { tileW, tileH, gap, startX, startY, scaleUnit } = computeGridLayout(
                                      boxW,
                                      boxH,
                                      gridTileAspectRatio,
                                      gridScale,
                                      gridGap
                                    );
                                    const visibleItems = gridImages.slice(0, 9);
                                    gridLayoutRef.current.tileW = tileW;
                                    gridLayoutRef.current.tileH = tileH;
                                    gridLayoutRef.current.gap = gap;
                                    gridLayoutRef.current.startX = startX;
                                    gridLayoutRef.current.startY = startY;
                                    gridLayoutRef.current.count = visibleItems.length;

                                    const radiusPx = Math.min(tileW / 2, tileH / 2, gridRadius * scaleUnit);
                                    const dropShadowCss =
                                      gridShadow > 0
                                        ? `drop-shadow(${gridShadowX * scaleUnit}px ${gridShadowY * scaleUnit}px ${Math.max(0, gridShadowBlur * scaleUnit * 0.55)}px rgba(0,0,0,${gridShadow}))`
                                        : 'none';

                                    const stableRenderItems = visibleItems
                                      .map((item, slotIndex) => ({ item, slotIndex }))
                                      .sort((a, b) => a.item.id.localeCompare(b.item.id));

                                    return (
                                      <div className="absolute inset-0 z-10 overflow-hidden touch-none">
                                        {stableRenderItems.map(({ item, slotIndex }) => {
                                          const col = slotIndex % 3;
                                          const row = Math.floor(slotIndex / 3);
                                          const slotX = startX + col * (tileW + gap);
                                          const slotY = startY + row * (tileH + gap);
                                          const hasMatchingCrop = Boolean(
                                            item.cropState &&
                                            Math.abs(item.cropState.aspectRatio - gridTileAspectRatio) <= 0.01 &&
                                            (item.croppedPreviewSrc || item.croppedSrc)
                                          );
                                          const tileSrc = hasMatchingCrop
                                            ? (item.croppedPreviewSrc || item.croppedSrc || item.src)
                                            : (item.previewSrc || item.src);

                                          return (
                                            <GridPreviewTile
                                              key={item.id}
                                              id={item.id}
                                              name={item.name}
                                              index={slotIndex}
                                              tileSrc={tileSrc}
                                              slotX={slotX}
                                              slotY={slotY}
                                              tileW={tileW}
                                              tileH={tileH}
                                              radiusPx={radiusPx}
                                              dropShadowCss={dropShadowCss}
                                              isSelected={item.id === activeGridId}
                                              isDragged={draggedGridId === item.id}
                                              onDragStartTile={handleGridTileDragStart}
                                              onDragMoveTile={handleGridTileDragMove}
                                              onDragEndTile={handleGridTileDragEnd}
                                            />
                                          );
                                        })}
                                      </div>
                                    );
                                  })()}

                                  {/* Grid Overlay Controls */}
                                  <div className="absolute bottom-4 right-4 flex gap-2 z-40">
                                      {activeGridImage && (
                                        <div className="transition-all duration-300 opacity-100 scale-100">
                                          <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); setCroppingGridId(activeGridImage.id); }}
                                            className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                            title="裁切选中图片"
                                          >
                                            <Crop size={16} />
                                          </button>
                                        </div>
                                      )}

                                      <div className="transition-all duration-300 delay-75 opacity-100 scale-100">
                                          <button
                                              type="button"
                                              onClick={handleGridDownload}
                                              className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                              title="下载图片"
                                          >
                                              <Download size={16} />
                                          </button>
                                      </div>

                                      <div className="transition-all duration-300 delay-150 opacity-100 scale-100">
                                          <button
                                              type="button"
                                              onClick={handleGridPreview}
                                              className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                              title="全屏预览"
                                          >
                                              <Maximize size={16} />
                                          </button>
                                      </div>
                                  </div>
                               </div>
                           </div>
                       ) : (
                           /* Canvas Container for Scatter Mode */
                           <div className="flex items-center justify-center h-full w-full">
                               <div 
                                  className={`relative transition-all duration-300 group/canvas overflow-hidden rounded-xl ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`} 
                                  style={{ 
                                      maxHeight: '100%', 
                                      maxWidth: '100%', 
                                      aspectRatio: `${wpSize.w}/${wpSize.h}`,
                                      boxShadow: '0 10px 30px -5px rgba(0, 0, 0, 0.3)',
                                      touchAction: 'none'
                                  }}
                                  onMouseDown={handleCanvasMouseDown}
                               >
                                  <canvas 
                                     ref={canvasRef}
                                     width={previewDims.w}
                                     height={previewDims.h}
                                     className="w-full h-full object-contain bg-white block"
                                  />

                                  {/* Scatter Overlay Controls */}
                                  <div className="absolute bottom-4 right-4 flex gap-2 z-20">
                                      {/* Shuffle Button (Reset equivalent) */}
                                      <div className={`transition-all duration-300 opacity-100 scale-100`}>
                                          <button 
                                              onClick={(e) => { e.stopPropagation(); handleScatterShuffle(); }}
                                              className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                              title="随机打乱"
                                          >
                                              <RefreshCw size={16} />
                                          </button>
                                      </div>

                                      {/* Download Button */}
                                      <div className={`transition-all duration-300 delay-75 opacity-100 scale-100`}>
                                          <button 
                                              onClick={handleScatterDownload}
                                              className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                              title="下载图片"
                                          >
                                              <Download size={16} />
                                          </button>
                                      </div>

                                      {/* Preview Button */}
                                      <div className={`transition-all duration-300 delay-150 opacity-100 scale-100`}>
                                          <button 
                                              onClick={handleScatterPreview}
                                              className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                              title="全屏预览"
                                          >
                                              <Maximize size={16} />
                                          </button>
                                      </div>
                                  </div>
                               </div>
                           </div>
                       )
                   ) : (
                       <div
                         onClick={() => fileInputRef.current?.click()}
                         className={`flex flex-col items-center justify-center h-full cursor-pointer select-none opacity-45 hover:opacity-70 transition-opacity ${isDark ? 'text-white' : 'text-slate-900'}`}
                       >
                           <Layout size={64} className="mb-4" strokeWidth={1} />
                           <p className="text-sm font-medium">点击上传图片以生成预览</p>
                           <p className="text-xs opacity-65 mt-1">{mode === 'grid' ? '最多可上传 9 张图片合成九宫格' : '支持多图批量添加'}</p>
                       </div>
                   )}
               </div>

               {/* Desktop fixed bottom thumbnail strip (matches CalendarEditor) */}
               {hasImages && (() => {
                 const desktopItems =
                   mode === 'scatter'
                     ? scatterImages.map((img) => ({ id: img.id, src: img.src, name: img.name }))
                     : mode === 'grid'
                       ? gridImages.map((img) => ({ id: img.id, src: img.croppedPreviewSrc || img.croppedSrc || img.previewSrc || img.src, name: img.name }))
                       : wpImages.map((img) => ({ id: img.id, src: img.src, name: img.name }));
                 const activeDesktopId =
                   mode === 'scatter' ? activeScatterId : mode === 'grid' ? activeGridId : activeWpId;
                 const handleDesktopReorder =
                   mode === 'scatter'
                     ? reorderScatterImagesByIds
                     : mode === 'grid'
                       ? reorderGridImagesByIds
                       : reorderWpImagesByIds;
                 return (
                   <div className={`hidden lg:flex relative z-10 w-full pl-4 pr-3 py-2.5 border-t ${theme.border} items-center gap-0 shrink-0 overflow-hidden`}>
                     <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar pr-3">
                       <MotionReorderGroup
                         axis="x"
                         values={desktopItems.map((img) => img.id)}
                         onReorder={handleDesktopReorder}
                         className="flex items-center gap-2 list-none m-0 p-0"
                       >
                         {desktopItems.map((img, idx) => (
                           <MotionReorderItem
                             key={img.id}
                             value={img.id}
                             layout="position"
                             transition={QUEUE_REORDER_SPRING}
                             whileDrag={{
                               scale: 1.07,
                               y: -2,
                               boxShadow: '0 10px 24px -4px rgba(0, 0, 0, 0.42)',
                               zIndex: 30,
                             }}
                             whileHover={{ scale: 1.03 }}
                             whileTap={{ scale: 0.97 }}
                             onDragStart={() => {
                               desktopThumbDragHappenedRef.current = false;
                             }}
                             onDrag={() => {
                               desktopThumbDragHappenedRef.current = true;
                             }}
                             onDragEnd={() => {
                               setTimeout(() => {
                                 desktopThumbDragHappenedRef.current = false;
                               }, 60);
                             }}
                             onClick={() => {
                               if (desktopThumbDragHappenedRef.current) return;
                               if (mode === 'scatter') setActiveScatterId(img.id);
                               else if (mode === 'grid') setActiveGridId(img.id);
                               else setActiveWpId(img.id);
                             }}
                             className={`group/thumb relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 cursor-grab active:cursor-grabbing select-none transition-colors ${
                               activeDesktopId === img.id
                                 ? isDark
                                   ? 'border-white shadow-md'
                                   : 'border-[#141416] shadow-md'
                                 : 'border-transparent opacity-70 hover:opacity-100'
                             }`}
                             title={`${img.name}（可拖拽调换顺序）`}
                           >
                             <img
                               src={img.src}
                               alt={img.name}
                               decoding="async"
                               draggable={false}
                               className="w-full h-full object-cover pointer-events-none"
                             />
                             <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                               {idx + 1}
                             </span>
                             <button
                               type="button"
                               onPointerDown={(e) => e.stopPropagation()}
                               onClick={(e) => {
                                 e.stopPropagation();
                                 removeActiveModeImageById(img.id);
                               }}
                               className="absolute top-0.5 right-0.5 w-4 h-4 rounded-[4px] bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 hover:bg-red-500 transition-all"
                               title="移除"
                               aria-label="移除"
                             >
                               <X size={10} />
                             </button>
                           </MotionReorderItem>
                         ))}
                       </MotionReorderGroup>
                     </div>
                     <div className={`relative z-20 shrink-0 flex items-center gap-2 pl-2.5 border-l ${theme.border}`}>
                       <button
                         type="button"
                         onClick={() => {
                           if (mode === 'grid' && gridImages.length >= 9) return;
                           fileInputRef.current?.click();
                         }}
                         disabled={mode === 'grid' && gridImages.length >= 9}
                         className={`shrink-0 w-12 h-12 rounded-[8px] border border-dashed ${theme.border} ${theme.btnBg} flex items-center justify-center opacity-80 hover:opacity-100 disabled:opacity-35 disabled:cursor-not-allowed transition-opacity`}
                         title={mode === 'grid' ? `继续添加图片 (${gridImages.length}/9)` : '继续添加图片'}
                         aria-label="继续添加图片"
                       >
                         <Upload size={16} />
                       </button>
                       <button
                         type="button"
                         onClick={clearImages}
                         className="shrink-0 h-12 px-3 rounded-[8px] text-[11px] font-medium text-red-400 hover:bg-red-500/15 inline-flex items-center justify-center gap-1 transition-colors"
                         title="清空列表"
                       >
                         <Trash2 size={12} />
                         <span>清空</span>
                       </button>
                     </div>
                   </div>
                 );
               })()}

               {/* Mobile CalendarEditor-style collapsible horizontal thumbnail list (overlays preview) */}
               {hasImages && (
                 <MobileDraggableQueue
                   items={
                     mode === 'scatter'
                       ? scatterImages.map((img, idx) => ({
                           id: img.id,
                           thumbSrc: img.src,
                           name: img.name,
                           badgeText: String(idx + 1),
                         }))
                       : mode === 'grid'
                         ? gridImages.map((img, idx) => ({
                             id: img.id,
                             thumbSrc: img.croppedPreviewSrc || img.croppedSrc || img.previewSrc || img.src,
                             name: img.name,
                             badgeText: String(idx + 1),
                           }))
                         : wpImages.map((img, idx) => ({
                             id: img.id,
                             thumbSrc: img.src,
                             name: img.name,
                             badgeText: String(idx + 1),
                           }))
                   }
                   activeId={mode === 'scatter' ? activeScatterId : mode === 'grid' ? activeGridId : activeWpId}
                   onSelect={(id) => {
                     if (mode === 'scatter') setActiveScatterId(id);
                     else if (mode === 'grid') setActiveGridId(id);
                     else setActiveWpId(id);
                   }}
                   onReorderIds={
                     mode === 'scatter'
                       ? reorderScatterImagesByIds
                       : mode === 'grid'
                         ? reorderGridImagesByIds
                         : reorderWpImagesByIds
                   }
                   onUploadClick={() => {
                     if (mode === 'grid' && gridImages.length >= 9) return;
                     fileInputRef.current?.click();
                   }}
                   onRemoveId={removeActiveModeImageById}
                   isOpen={isMobileQueueOpen}
                   onToggleOpen={setIsMobileQueueOpen}
                   onHeightChange={setMobileQueueCutPx}
                   isDark={isDark}
                   imageFit="cover"
                   panelStyle={uiPanelStyle}
                 />
               )}
           </main>

      </div>
    </div>
  );
};

export default PolaroidBackgroundGenerator;
