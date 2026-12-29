
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Reorder } from 'framer-motion';
import { ArrowLeft, Upload, Download, RefreshCw, Layout, Trash2, Image as ImageIcon, Palette, Crop, X, Maximize, Sliders, MousePointer2, RotateCw, Loader2 } from 'lucide-react';
import { glassPanelStyle, glassPreviewStyle, glassHeaderStyle, glassModalStyle, glassFloatingBarStyle, glassFullscreenBackdropStyle, FULLSCREEN_CLOSE_BTN_CLASS, fullscreenContentAnimClass, flatInputClass, flatSurfaceClass, flatSliderClass, flatPrimaryBtnClass, flatDividerClass, UNIFIED_SETTINGS_WIDTH } from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassColorPicker } from './GlassColorPicker';
import { CollapsibleSection } from './CollapsibleSection';
import { MobileDraggableQueue, QUEUE_REORDER_SPRING } from './MobileDraggableQueue';
import { useCachedState } from '../utils/toolCache';
import { renderBlurredCoverBuffer } from '../utils/blurCanvas';

const MotionReorderGroup = Reorder.Group as unknown as React.ComponentType<any>;
const MotionReorderItem = Reorder.Item as unknown as React.ComponentType<any>;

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

// --- WALLPAPER MODE PRESETS (Updated to 4K / High Res) ---
const WALLPAPER_SIZES = [
    { id: '9:16', name: '手机 (9:16)', w: 2160, h: 3840, aspect: '9/16' }, // 4K Portrait
    { id: '3:4', name: '平板 (3:4)', w: 3024, h: 4032, aspect: '3/4' },   // 12MP Standard
    { id: '1:1', name: '方形 (1:1)', w: 3000, h: 3000, aspect: '1/1' },
    { id: '4:5', name: '社媒 (4:5)', w: 3200, h: 4000, aspect: '4/5' },
    { id: '2:3', name: '相机 (2:3)', w: 2666, h: 4000, aspect: '2/3' },
    { id: '5:7', name: '相纸 (5:7)', w: 2857, h: 4000, aspect: '5/7' },
];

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

// --- BACKGROUND CROP MODAL ---
const BackgroundCropModal: React.FC<{
    image: WallpaperImage;
    aspectRatio: number; // width / height
    initialCrop?: BgCropState;
    onConfirm: (blob: Blob, cropState: BgCropState) => void;
    onCancel: () => void;
    isDark: boolean;
}> = ({ image, aspectRatio, initialCrop, onConfirm, onCancel, isDark }) => {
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

        ctx.fillStyle = '#000'; 
        ctx.fillRect(0, 0, outputW, outputH);
        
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

        canvas.toBlob((blob) => {
            if (blob) handleClose(() => onConfirm(blob, cropState));
        }, 'image/jpeg', 0.98);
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
                    <h3 className={`${textMain} font-bold flex items-center gap-2`}><Crop size={18} /> 裁切背景图</h3>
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
  const [mode, setMode] = useCachedState<'scatter' | 'wallpaper'>('pbg:mode', 'wallpaper');
  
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
  const [scatterShadow, setScatterShadow] = useState(0.4);
  const [scatterShadowBlur, setScatterShadowBlur] = useState(15);
  const [scatterShadowX, setScatterShadowX] = useState(4);
  const [scatterShadowY, setScatterShadowY] = useState(8);
  
  // --- WALLPAPER STATE ---
  const [wpImages, setWpImages] = useState<WallpaperImage[]>([]);
  const [activeWpId, setActiveWpId] = useState<string | null>(null);
  const [croppingBgId, setCroppingBgId] = useState<string | null>(null);
  
  // Shared Size State (Initialized to square)
  const [wpSize, setWpSize] = useState(WALLPAPER_SIZES[2]); 
  
  const [wpBlur, setWpBlur] = useState(7);
  const [wpScale, setWpScale] = useState(0.55);
  // Wallpaper Shadow - updated defaults
  const [wpShadow, setWpShadow] = useState(0.4); 
  const [wpShadowBlur, setWpShadowBlur] = useState(10);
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scatterBgInputRef = useRef<HTMLInputElement>(null); // Ref for background upload
  const resetAnimationRef = useRef<number | null>(null);
  const scatterAnimationRef = useRef<number | null>(null);
  const desktopThumbDragHappenedRef = useRef(false);
  const prevWpIdRef = useRef<string | null>(null);
  const activeWpLayerRef = useRef<0 | 1>(0);

  const activeWpImage = wpImages.find(img => img.id === activeWpId);
  const hasImages = mode === 'scatter' ? scatterImages.length > 0 : wpImages.length > 0;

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

  const removeActiveModeImageById = useCallback((id: string) => {
      if (mode === 'scatter') {
          setScatterImages(prev => prev.filter(img => img.id !== id));
          if (activeScatterId === id) setActiveScatterId(null);
      } else {
          setWpImages(prev => {
              const next = prev.filter(img => img.id !== id);
              if (activeWpId === id) {
                  setActiveWpId(next[0]?.id ?? null);
              }
              return next;
          });
      }
  }, [mode, activeScatterId, activeWpId]);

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

  useEffect(() => {
    if (mode === 'scatter') {
      prevWpIdRef.current = null;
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
      mode, hasImages,
      scatterImages, scatterBgColor, scatterScale, scatterBgImg, scatterBgBlur, activeScatterId,
      scatterShadow, scatterShadowBlur, scatterShadowX, scatterShadowY,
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
            
            <div className="flex gap-2">
                <button onClick={handleBatchDownload} disabled={isProcessing || (mode === 'wallpaper' && wpImages.length === 0) || (mode === 'scatter' && scatterImages.length === 0)} className={`px-3 md:px-4 py-2 rounded-xl font-medium text-xs md:text-sm shadow-lg flex items-center gap-2 disabled:opacity-50 transition-all duration-300 active:scale-95 ${theme.primaryBtnBg}`}>
                    {isProcessing ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                    <span className="hidden sm:inline">{mode === 'scatter' ? '下载 4K 壁纸' : '批量下载'}</span>
                </button>
            </div>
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
                    { value: 'scatter', label: '随机散布' },
                  ]}
                />
              </div>

              <div className="flex-1 overflow-y-auto p-4 md:px-6 md:pt-6 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-6 space-y-5 no-scrollbar">
                  {/* 上传图片（仅桌面端设置区显示；移动端直接点击预览区或列表上传） */}
                  <div className="hidden lg:block">
                    <CollapsibleSection title="上传图片" isDark={isDark} noDivider>
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className={`border border-dashed ${isDark ? 'border-white/15 hover:border-white/30' : 'border-black/15 hover:border-black/30'} rounded-[12px] p-4 flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-1.5 group`}
                      >
                        <div className={`p-2 rounded-full ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                          <Upload size={17} strokeWidth={1.75} className={theme.textMain} />
                        </div>
                        <div className="flex flex-col">
                          <span className={`text-xs font-semibold ${theme.textMain}`}>点击添加图片</span>
                          <span className="text-[10px] opacity-50 mt-0.5">支持 JPG、PNG、WebP 格式</span>
                        </div>
                      </div>
                    </CollapsibleSection>
                  </div>
                  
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
                                                <span>强度</span>
                                                <span className="font-mono tabular-nums">{Math.round(scatterShadow * 100)}%</span>
                                            </div>
                                            <input type="range" min="0" max="1" step="0.05" value={scatterShadow} onChange={(e) => setScatterShadow(parseFloat(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>模糊</span>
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
                                                <span>强度</span>
                                                <span className="font-mono tabular-nums">{Math.round(wpShadow * 100)}%</span>
                                            </div>
                                            <input type="range" min="0" max="1" step="0.05" value={wpShadow} onChange={(e) => setWpShadow(parseFloat(e.target.value))} className={rangeCls} />
                                        </div>
                                        <div className="space-y-2">
                                            <div className="flex justify-between text-[11px] opacity-65">
                                                <span>模糊</span>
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
               {/* Action Button */}
               {embedded && (
                 <div className="flex absolute top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-3 lg:top-5 lg:right-5 z-30 pointer-events-none">
                   <button
                     type="button"
                     onClick={handleBatchDownload}
                     disabled={isProcessing || (mode === 'wallpaper' && wpImages.length === 0) || (mode === 'scatter' && scatterImages.length === 0)}
                     className={`pointer-events-auto px-3 lg:px-3.5 py-2 rounded-[9px] font-medium text-xs flex items-center gap-1.5 disabled:opacity-45 active:scale-95 ${theme.primaryBtnBg}`}
                   >
                     {isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                     <span>{mode === 'scatter' ? '下载 4K 壁纸' : '批量下载'}</span>
                   </button>
                 </div>
               )}

               {/* Content Area */}
               <div className={`flex-1 w-full min-h-0 relative z-10 flex items-center justify-center px-2.5 pb-2.5 sm:px-4 sm:pb-4 lg:p-8 ${
                 hasImages ? 'pt-[calc(3.25rem+env(safe-area-inset-top,0px))]' : 'pt-[calc(0.625rem+env(safe-area-inset-top,0px))]'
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
                                              title="下载壁纸"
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
                           <p className="text-xs opacity-65 mt-1">支持多图批量添加</p>
                       </div>
                   )}
               </div>

               {/* Desktop fixed bottom thumbnail strip (matches CalendarEditor) */}
               {hasImages && (() => {
                 const desktopItems =
                   mode === 'scatter'
                     ? scatterImages.map((img) => ({ id: img.id, src: img.src, name: img.name }))
                     : wpImages.map((img) => ({ id: img.id, src: img.src, name: img.name }));
                 const activeDesktopId = mode === 'scatter' ? activeScatterId : activeWpId;
                 return (
                   <div className={`hidden lg:flex relative z-10 w-full pl-4 pr-3 py-2.5 border-t ${theme.border} items-center gap-0 shrink-0 overflow-hidden`}>
                     <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar pr-3">
                       <MotionReorderGroup
                         axis="x"
                         values={desktopItems.map((img) => img.id)}
                         onReorder={mode === 'scatter' ? reorderScatterImagesByIds : reorderWpImagesByIds}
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
                         onClick={() => fileInputRef.current?.click()}
                         className={`shrink-0 w-12 h-12 rounded-[8px] border border-dashed ${theme.border} ${theme.btnBg} flex items-center justify-center opacity-80 hover:opacity-100 transition-opacity`}
                         title="继续添加图片"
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
                       : wpImages.map((img, idx) => ({
                           id: img.id,
                           thumbSrc: img.src,
                           name: img.name,
                           badgeText: String(idx + 1),
                         }))
                   }
                   activeId={mode === 'scatter' ? activeScatterId : activeWpId}
                   onSelect={(id) => {
                     if (mode === 'scatter') setActiveScatterId(id);
                     else setActiveWpId(id);
                   }}
                   onReorderIds={mode === 'scatter' ? reorderScatterImagesByIds : reorderWpImagesByIds}
                   onUploadClick={() => fileInputRef.current?.click()}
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
