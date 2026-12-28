
import React, { useState, useRef, useEffect } from 'react';
import { ArrowLeft, Upload, Trash2, Download, Crop, ZoomIn, ZoomOut, Check, X, Loader2, Layers, Plus, Maximize, Scan, Type, Sliders, ChevronDown, BoxSelect, Eye, Palette } from 'lucide-react';
import { PolaroidIcon } from '../constants';
import { glassPanelStyle, glassPreviewStyle, glassHeaderStyle, glassModalStyle, glassDropdownStyle, glassFullscreenBackdropStyle, FULLSCREEN_CLOSE_BTN_CLASS, fullscreenContentAnimClass, flatInputClass, flatSurfaceClass, flatSliderClass, flatPrimaryBtnClass, flatDividerClass, UNIFIED_SETTINGS_WIDTH } from '../utils/glassTheme';
import { LiquidSegmented, LiquidChipGrid } from './LiquidSegmented';
import { GlassSelect } from './GlassSelect';
import { GlassColorPicker } from './GlassColorPicker';
import { CollapsibleSection } from './CollapsibleSection';
import { useCachedState } from '../utils/toolCache';

// --- GLOBAL DECLARATION FOR JSZip ---
declare global {
  interface Window {
    JSZip: any;
    StackBlur: any;
  }
}

interface PolaroidFrameGeneratorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

interface ImageItem {
  id: string;
  originalFile: File;
  originalUrl: string;
  previewUrl: string;
  croppedBlob: Blob | null;
  status: 'idle' | 'processing' | 'done';
}

interface FilterDef {
  id: string;
  name: string;
  getFilter: (intensity: number) => string;
  overlayType?: 'noise';
}

const FRAMES = [
  "https://bu.dusays.com/2026/01/31/697cf97b8df70.png",
  "https://bu.dusays.com/2026/01/31/697cf97b8e590.png",
  "https://bu.dusays.com/2026/01/31/697cf97b9702d.png",
  "https://bu.dusays.com/2026/01/31/697cf97b9a412.png",
  "https://bu.dusays.com/2026/01/31/697cf97b9af1c.png",
  "https://bu.dusays.com/2026/01/31/697cf97b8f6cc.png",
  "https://bu.dusays.com/2026/01/31/697cf97b8cf97.png"
];

const FILTERS: FilterDef[] = [
  { id: 'none', name: '原图', getFilter: () => 'none' },
  { id: 'sepia', name: '复古', getFilter: (i) => `sepia(${0.4 * i}) contrast(${1 + 0.1 * i}) brightness(${1 - 0.1 * i})` },
  { id: 'bw', name: '黑白', getFilter: (i) => `grayscale(${1 * i}) contrast(${1 + 0.2 * i})` },
  { id: 'mottled', name: '斑驳', getFilter: (i) => `sepia(${0.5 * i}) contrast(${1 + 0.3 * i}) brightness(${1 - 0.1 * i}) saturate(${1 - 0.4 * i})`, overlayType: 'noise' },
  { id: 'warm', name: '暖色', getFilter: (i) => `sepia(${0.3 * i}) saturate(${1 + 0.3 * i}) hue-rotate(${-10 * i}deg)` },
  { id: 'cool', name: '冷色', getFilter: (i) => `brightness(${1 + 0.05 * i}) contrast(${1 - 0.05 * i}) saturate(${1 - 0.2 * i}) hue-rotate(-${20 * i}deg)` },
  { id: 'fade', name: '褪色', getFilter: (i) => `brightness(${1 + 0.1 * i}) contrast(${1 - 0.15 * i}) saturate(${1 - 0.15 * i})` },
  { id: 'film', name: '胶片', getFilter: (i) => `contrast(${1 + 0.3 * i}) saturate(${1 + 0.1 * i}) brightness(${1 - 0.1 * i})` },
  { id: 'born_blue', name: '重生蓝', getFilter: (i) => `grayscale(1) sepia(1) hue-rotate(180deg) saturate(${3.2 * i}) brightness(${1.05 + 0.1 * i}) contrast(${1.05 + 0.1 * i})` },
  { id: 'born_yellow', name: '重生黄', getFilter: (i) => `grayscale(1) sepia(1) hue-rotate(5deg) saturate(${7 * i}) contrast(${1.3 + 0.2 * i}) brightness(${1.1 - 0.05 * i})` },
  { id: 'born_green', name: '重生绿', getFilter: (i) => `grayscale(1) sepia(1) hue-rotate(85deg) saturate(${6 * i}) contrast(${1.2 + 0.1 * i})` },
  { id: 'born_purple', name: '重生紫', getFilter: (i) => `grayscale(1) sepia(1) hue-rotate(265deg) saturate(${5 * i}) contrast(${1.3 + 0.1 * i})` },
];

const FONTS = [
  { name: 'Monsieur La Doulaise', value: '"Monsieur La Doulaise", cursive' },
  { name: 'UnifrakturMaguntia', value: '"UnifrakturMaguntia", cursive' },
  { name: 'Caveat', value: '"Caveat", cursive' },
  { name: 'Long Cang', value: '"Long Cang", cursive' },
  { name: 'Ma Shan Zheng', value: '"Ma Shan Zheng", cursive' },
  { name: 'Pacifico', value: '"Pacifico", cursive' },
  { name: 'Shadows Into Light', value: '"Shadows Into Light", cursive' },
  { name: 'Cursive', value: 'cursive' },
  { name: 'Sans', value: 'sans-serif' },
];

// Helper to convert hex to rgba
const hexToRgba = (hex: string, alpha: number) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

// ULTIMATE CLEAR FUNCTION
// Strictly follows the logic to prevent ghosting on mobile
const ultimateClear = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    // 1. Save current state
    ctx.save();
    // 2. Reset transform matrix completely to identity
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 3. Clear the physical pixel area
    ctx.clearRect(0, 0, width, height);
    // 4. Restore state
    ctx.restore();
};

// HELPER: Aggressive Canvas Reset & Init
const resetCanvas = (c: HTMLCanvasElement, w: number, h: number) => {
    c.width = w;
    c.height = h;
    
    const ctx = c.getContext('2d');
    if (ctx) {
        // Apply the ultimate clear immediately upon creation/resize
        ultimateClear(ctx, w, h);

        // Force reset global composite states to ensure clean drawing
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1.0;
        ctx.filter = 'none';
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
    }
    return ctx;
};

// --- Live Blur Background Component ---
const LiveBlurBackground = React.memo(({ src, blurAmount, filter }: { src: string, blurAmount: number, filter: string }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);

    useEffect(() => {
        const img = new Image();
        img.src = src;
        img.crossOrigin = "anonymous";
        img.onload = () => {
            imgRef.current = img;
            draw();
        };
    }, [src]);

    const draw = () => {
        const canvas = canvasRef.current;
        const img = imgRef.current;
        if (!canvas || !img || !window.StackBlur) return;

        const w = 250; 
        const h = (img.height / img.width) * w;
        
        // Use resetCanvas which now includes ultimateClear
        const ctx = resetCanvas(canvas, w, h);
        if (!ctx) return;

        // Apply brightness and current photo filter to background as well
        ctx.filter = `brightness(0.9) ${filter !== 'none' ? filter : ''}`;
        ctx.drawImage(img, 0, 0, w, h);
        ctx.filter = 'none'; // Clear filter for StackBlur

        if (blurAmount > 0) {
            try {
                // Radius = blurAmount * 0.45
                const radius = Math.max(1, Math.floor(blurAmount * 0.45));
                window.StackBlur.canvasRGBA(canvas, 0, 0, w, h, radius);
            } catch(e) {
                console.error("StackBlur Preview Error", e);
            }
        }
    };

    useEffect(() => {
        draw();
    }, [blurAmount, filter]);

    return <canvas ref={canvasRef} className="w-full h-full object-cover scale-[1.25] transition-all duration-300" />;
});

const CropModal: React.FC<{
  imageUrl: string;
  onConfirm: (blob: Blob) => void;
  onCancel: () => void;
  isDark: boolean;
}> = ({ imageUrl, onConfirm, onCancel, isDark }) => {
  const CROP_RATIO = 131 / 134; 
  const VIEWPORT_HEIGHT = 280;
  const VIEWPORT_WIDTH = VIEWPORT_HEIGHT * CROP_RATIO;
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isActive, setIsActive] = useState(false);
  const [baseDims, setBaseDims] = useState({ w: 0, h: 0 }); 
  const lastPinchDist = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => { requestAnimationFrame(() => setIsActive(true)); }, []);
  useEffect(() => { setPosition({ x: 0, y: 0 }); setZoom(1); }, [imageUrl]);

  const handleClose = (cb: () => void) => { setIsActive(false); setTimeout(cb, 300); };
  const onImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const naturalRatio = img.naturalWidth / img.naturalHeight;
    if (naturalRatio > CROP_RATIO) setBaseDims({ h: VIEWPORT_HEIGHT, w: VIEWPORT_HEIGHT * naturalRatio });
    else setBaseDims({ w: VIEWPORT_WIDTH, h: VIEWPORT_WIDTH / naturalRatio });
  };
  
  const clampPosition = (x: number, y: number, currentZoom: number) => {
    const currentW = baseDims.w * currentZoom;
    const currentH = baseDims.h * currentZoom;
    const maxX = Math.max(0, (currentW - VIEWPORT_WIDTH) / 2);
    const maxY = Math.max(0, (currentH - VIEWPORT_HEIGHT) / 2);
    return { x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) };
  };
  
  useEffect(() => { setPosition(prev => clampPosition(prev.x, prev.y, zoom)); }, [zoom, baseDims]);

  const handleMouseDown = (e: React.MouseEvent) => { setIsDragging(true); setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y }); };
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    e.preventDefault();
    setPosition(clampPosition(e.clientX - dragStart.x, e.clientY - dragStart.y, zoom));
  };
  const handleMouseUp = () => setIsDragging(false);
  const handleWheel = (e: React.WheelEvent) => { e.stopPropagation(); setZoom(prev => Math.max(1, Math.min(3, prev + (-e.deltaY * 0.0015)))); };
  const getPinchDistance = (touches: React.TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) { setIsDragging(true); setDragStart({ x: e.touches[0].clientX - position.x, y: e.touches[0].clientY - position.y }); }
    else if (e.touches.length === 2) { setIsDragging(false); lastPinchDist.current = getPinchDistance(e.touches); }
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.cancelable) e.preventDefault();
    if (e.touches.length === 1 && isDragging) setPosition(clampPosition(e.touches[0].clientX - dragStart.x, e.touches[0].clientY - dragStart.y, zoom));
    else if (e.touches.length === 2) {
      const dist = getPinchDistance(e.touches);
      if (lastPinchDist.current !== null) setZoom(prev => Math.max(1, Math.min(3, prev + (dist - lastPinchDist.current!) * 0.005)));
      lastPinchDist.current = dist;
    }
  };
  const handleTouchEnd = () => { setIsDragging(false); lastPinchDist.current = null; };
  const performCrop = () => {
    if (!imageRef.current || !containerRef.current) return;
    const outputW = 1310; const outputH = 1340;
    const canvas = document.createElement('canvas');
    const ctx = resetCanvas(canvas, outputW, outputH);
    
    if (ctx) {
      const ratio = outputW / VIEWPORT_WIDTH;
      const visualW = baseDims.w * zoom;
      const visualH = baseDims.h * zoom;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, outputW, outputH);
      ctx.drawImage(imageRef.current, ((VIEWPORT_WIDTH / 2) - (visualW / 2) + position.x) * ratio, ((VIEWPORT_HEIGHT / 2) - (visualH / 2) + position.y) * ratio, visualW * ratio, visualH * ratio);
      canvas.toBlob((blob) => { if (blob) handleClose(() => onConfirm(blob)); }, 'image/jpeg', 0.95);
    }
  };

  return (
    <div className={`fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 transition-opacity duration-300 ${isActive ? 'opacity-100' : 'opacity-0'}`}>
      <div className={`w-full max-w-lg rounded-[26px] overflow-hidden flex flex-col transition-all duration-300 transform ${isActive ? 'scale-100 opacity-100' : 'scale-95 opacity-0'}`} style={glassModalStyle(isDark)}>
        <div className={`p-4 border-b flex justify-between items-center ${isDark ? 'border-white/10' : 'border-black/5'}`}>
            <h3 className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'} flex items-center gap-2`}><Crop size={18} /> 裁切图片 (131:134)</h3>
            <button onClick={() => handleClose(onCancel)} className={`p-2 rounded-full hover:bg-white/10 transition-colors ${isDark ? 'text-white' : 'text-slate-800'}`}><X size={20} /></button>
        </div>
        <div className="flex-1 bg-black/90 relative overflow-hidden min-h-[320px] select-none flex items-center justify-center cursor-move" onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp} onWheel={handleWheel} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd} style={{ touchAction: 'none' }}>
             <div className="absolute inset-0 pointer-events-none z-20 flex items-center justify-center">
                <div ref={containerRef} style={{ width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT }} className="border border-white/50 box-content relative bg-transparent shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]">
                   <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-40 pointer-events-none">{[...Array(9)].map((_, i) => <div key={i} className="border border-white/30"></div>)}</div>
                </div>
             </div>
             <div className="transition-transform duration-[50ms] ease-out z-10 flex items-center justify-center" style={{ width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT, transform: `translate(${position.x}px, ${position.y}px)` }}>
                <img ref={imageRef} src={imageUrl} alt="To Crop" onLoad={onImageLoad} draggable={false} style={{ width: baseDims.w ? `${baseDims.w * zoom}px` : 'auto', height: baseDims.h ? `${baseDims.h * zoom}px` : 'auto', maxWidth: 'none', maxHeight: 'none', objectFit: 'contain' }} />
             </div>
        </div>
        <div className={`p-6 space-y-4 ${isDark ? 'bg-black/20' : 'bg-white/40'}`}>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs opacity-70">
                <span className="flex items-center gap-1.5"><ZoomIn size={14} /> 裁切缩放</span>
                <span className="font-mono">{Math.round(zoom * 100)}%</span>
              </div>
              <input type="range" min="1" max="3" step="0.01" value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))} className={flatSliderClass(isDark)} />
            </div>
            <div className="flex gap-3 pt-2">
                <button onClick={() => handleClose(onCancel)} className={`flex-1 py-3 rounded-xl font-medium transition-colors ${isDark ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-black/5 hover:bg-black/10 text-slate-700'}`}>取消</button>
                <button onClick={performCrop} className={`flex-1 py-3 rounded-[10px] font-medium transition-colors ${isDark ? 'bg-[#f4f4f5] hover:bg-white text-[#141416]' : 'bg-[#141416] hover:bg-[#2a2a30] text-white'}`}>确认裁切</button>
            </div>
        </div>
      </div>
    </div>
  );
};

const PolaroidFrameGenerator: React.FC<PolaroidFrameGeneratorProps> = ({ onBack, isDark, embedded = false }) => {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [customFrames, setCustomFrames] = useState<string[]>([]);
  const [selectedFrame, setSelectedFrame] = useState(FRAMES[0]);
  const [activeFilterId, setActiveFilterId] = useCachedState<string>('pframe:filterId', 'none');
  const [filterIntensity, setFilterIntensity] = useCachedState<number>('pframe:filterIntensity', 1.0);
  const [croppingId, setCroppingId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewImageSrc, setPreviewImageSrc] = useState<string | null>(null);
  const [isPreviewVisible, setIsPreviewVisible] = useState(false);
  
  // Background & Layout
  const [bgStyle, setBgStyle] = useState<'transparent' | 'blur'>('transparent');
  const [blurAmount, setBlurAmount] = useState(5);
  const [scaleAmount, setScaleAmount] = useState(0.55);
  const [shadowOffset, setShadowOffset] = useState({ x: 0, y: 0 });
  const [shadowBlur, setShadowBlur] = useState(6);
  const [shadowOpacity, setShadowOpacity] = useState(0.4);
  
  // Signature
  const [signatureText, setSignatureText] = useState('');
  const [signatureSize, setSignatureSize] = useState(360);
  const [signatureFont, setSignatureFont] = useState('"Pacifico", cursive'); 
  const [signatureColor, setSignatureColor] = useState('#222222');
  const [signatureOpacity, setSignatureOpacity] = useState(0.9);
  
  // Refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const frameInputRef = useRef<HTMLInputElement>(null);
  const operationLock = useRef(false);
  const lastClickTime = useRef(0); // For Timestamp Debounce

  const theme = {
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    bgInput: flatInputClass(isDark),
    bgItem: flatSurfaceClass(isDark),
    border: flatDividerClass(isDark),
    btnBg: isDark ? 'bg-white/[0.07] hover:bg-white/[0.12]' : 'bg-black/[0.05] hover:bg-black/[0.09]',
    activeBtnBg: isDark ? 'bg-[#f4f4f5] text-[#141416]' : 'bg-[#141416] text-white',
    cardBg: isDark ? 'bg-white/[0.04]' : 'bg-white/60',
    sliderTrack: isDark ? 'bg-white/[0.14]' : 'bg-black/[0.10]',
    sliderThumb: isDark ? '[&::-webkit-slider-thumb]:bg-[#f4f4f5]' : '[&::-webkit-slider-thumb]:bg-[#141416]',
  };
  const rangeCls = flatSliderClass(isDark);

  const allFrames = [...FRAMES, ...customFrames];
  const activeFilter = FILTERS.find(f => f.id === activeFilterId) || FILTERS[0];

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newImages = Array.from(e.target.files).map((file: any) => ({
        id: Math.random().toString(36).substring(2, 9),
        originalFile: file,
        originalUrl: URL.createObjectURL(file),
        previewUrl: URL.createObjectURL(file),
        croppedBlob: null,
        status: 'idle' as const
      }));
      setImages(prev => [...prev, ...newImages]);
    }
  };

  const handleFrameUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setCustomFrames(prev => [...prev, url]);
      setSelectedFrame(url);
    }
  };

  const removeCustomFrame = (url: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCustomFrames(prev => prev.filter(f => f !== url));
    if (selectedFrame === url) setSelectedFrame(FRAMES[0]);
  };

  const removeImage = (id: string) => { setImages(prev => prev.filter(img => img.id !== id)); };

  const handleCropConfirm = (blob: Blob) => {
    if (croppingId) {
      const url = URL.createObjectURL(blob);
      setImages(prev => prev.map(img => img.id === croppingId ? { ...img, croppedBlob: blob, previewUrl: url } : img));
      setCroppingId(null);
    }
  };

  // Reusing logic for both Preview and Download to ensure consistency
  const generatePolaroid = async (img: ImageItem): Promise<Blob | null> => {
    console.count("GenPolaroid_Run"); // Debug point

    if (signatureText && signatureFont) {
        try {
            await document.fonts.ready;
            const match = signatureFont.match(/["']?([^"',]+)["']?/);
            const fontName = match ? match[1].trim() : null;
            if (fontName) {
                const fontLoadString = `40px "${fontName}"`;
                if (!document.fonts.check(fontLoadString)) {
                    await document.fonts.load(fontLoadString);
                }
            }
        } catch (e) {
            console.warn("Font loading init failed", e);
        }
    }

    return new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      const ctx = resetCanvas(canvas, 0, 0); // Init with Ultimate Clear
      
      if (!ctx) return resolve(null);
      
      const frameImg = new Image();
      frameImg.crossOrigin = "anonymous";
      frameImg.src = selectedFrame;
      frameImg.onload = () => {
        // FORCE RESET for Frame Canvas (Step 1: Set dims, Step 2: Ultimate Clear)
        resetCanvas(canvas, frameImg.width, frameImg.height);

        const photoImg = new Image();
        photoImg.src = img.previewUrl;
        photoImg.crossOrigin = "anonymous";
        photoImg.onload = async () => {
            let scale, w, h, x, y;
            const currentFilter = FILTERS.find(f => f.id === activeFilterId) || FILTERS[0];
            const filterStr = currentFilter.getFilter(filterIntensity);
            
            // Photo Positioning logic
            if (img.croppedBlob) {
                 scale = (canvas.width / photoImg.width) * 0.92;
                 w = photoImg.width * scale;
                 h = photoImg.height * scale;
                 x = (canvas.width - w) / 2;
                 y = (canvas.height - h) / 2 - (canvas.height * 0.065);
            } else {
                 scale = Math.max(canvas.width / photoImg.width, canvas.height / photoImg.height) * 0.92;
                 w = photoImg.width * scale;
                 h = photoImg.height * scale;
                 x = (canvas.width - w) / 2;
                 y = (canvas.height - h) / 2;
            }
            
            // Draw Photo
            ctx.save();
            if (filterStr !== 'none') ctx.filter = filterStr;
            ctx.drawImage(photoImg, x, y, w, h);
            ctx.restore();
            
            // Draw Noise
            if (currentFilter.overlayType === 'noise') {
                const noiseCanvas = document.createElement('canvas');
                // Use resetCanvas for noise texture to avoid noise accumulation issues
                const nCtx = resetCanvas(noiseCanvas, w, h);
                
                if (nCtx) {
                    const idata = nCtx.createImageData(w, h);
                    const buffer32 = new Uint32Array(idata.data.buffer);
                    for (let i = 0; i < buffer32.length; i++) {
                        if (Math.random() < 0.5) {
                            const val = Math.random() * 255;
                            buffer32[i] = (255 << 24) | (val << 16) | (val << 8) | val;
                        }
                    }
                    nCtx.putImageData(idata, 0, 0);
                    ctx.save();
                    ctx.globalCompositeOperation = 'overlay';
                    ctx.globalAlpha = 0.15 * filterIntensity;
                    ctx.drawImage(noiseCanvas, x, y, w, h);
                    ctx.restore();
                }
            }
            
            // Draw Frame
            ctx.drawImage(frameImg, 0, 0);
            
            // Final Output Composition
            if (bgStyle === 'transparent') {
                canvas.toBlob(resolve, 'image/png');
            } else {
                const OUTPUT_SIZE = 4096; 
                const finalCanvas = document.createElement('canvas');
                // FORCE RESET for Final Canvas (Strict Clear)
                const finalCtx = resetCanvas(finalCanvas, OUTPUT_SIZE, OUTPUT_SIZE);

                if (finalCtx) {
                    // 1. Draw Blurred Background
                    const bgScale = Math.max(OUTPUT_SIZE / photoImg.width, OUTPUT_SIZE / photoImg.height) * 1.25;
                    const bgW = photoImg.width * bgScale;
                    const bgH = photoImg.height * bgScale;
                    const bgX = (OUTPUT_SIZE - bgW) / 2;
                    const bgY = (OUTPUT_SIZE - bgH) / 2;
                    finalCtx.save();
                    let filterCss = 'brightness(0.9)';
                    if (filterStr !== 'none') filterCss += ` ${filterStr}`;
                    finalCtx.filter = filterCss;
                    finalCtx.drawImage(photoImg, bgX, bgY, bgW, bgH);
                    finalCtx.restore(); 
                    
                    if (blurAmount > 0 && window.StackBlur) {
                        try {
                            const blurRadius = Math.floor(blurAmount * 7);
                            if (blurRadius > 0) window.StackBlur.canvasRGBA(finalCanvas, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE, blurRadius);
                        } catch (err) { console.error("StackBlur failed", err); }
                    }
                    
                    // 2. Calculate Card Dimensions
                    finalCtx.save();
                    const pRatio = canvas.width / canvas.height;
                    let targetW, targetH;
                    if (pRatio < 1) {
                         targetH = OUTPUT_SIZE * scaleAmount;
                         targetW = targetH * pRatio;
                    } else {
                         targetW = OUTPUT_SIZE * scaleAmount;
                         targetH = targetW / pRatio;
                    }
                    const fgX = (OUTPUT_SIZE - targetW) / 2;
                    const fgY = (OUTPUT_SIZE - targetH) / 2;
                    
                    // 3. Draw Shadow of the Card
                    finalCtx.shadowColor = `rgba(0, 0, 0, ${shadowOpacity})`;
                    const shadowScale = OUTPUT_SIZE / 360; 
                    finalCtx.shadowBlur = shadowBlur * shadowScale;
                    finalCtx.shadowOffsetX = shadowOffset.x * shadowScale;
                    finalCtx.shadowOffsetY = shadowOffset.y * shadowScale;
                    finalCtx.drawImage(canvas, fgX, fgY, targetW, targetH);
                    finalCtx.restore(); 
                    
                    // 4. Draw Signature Text
                    if (signatureText) {
                        await document.fonts.ready;

                        const fontScale = OUTPUT_SIZE / 4096;
                        const computedFontSize = Math.floor(signatureSize * fontScale);
                        const cleanFontName = signatureFont.replace(/"/g, '').split(',')[0].trim();
                        const fontStr = `bold ${computedFontSize}px "${cleanFontName}"`;
                        
                        const bottomOfFrame = fgY + targetH;
                        const remainingSpace = OUTPUT_SIZE - bottomOfFrame;
                        const centerY = bottomOfFrame + (remainingSpace / 2);
                        const visualOffset = 0;
                        const textX = Math.round(OUTPUT_SIZE / 2);
                        const textY = Math.round(centerY + visualOffset);

                        finalCtx.font = fontStr;
                        finalCtx.textAlign = "center";
                        finalCtx.textBaseline = "middle";
                        const metrics = finalCtx.measureText(signatureText);
                        
                        const textShadowBlur = Math.max(4, computedFontSize * 0.15); 
                        const padding = Math.ceil(computedFontSize + textShadowBlur * 4);
                        
                        const stickerW = Math.ceil(metrics.width + padding * 2);
                        const stickerH = Math.ceil(computedFontSize * 2 + padding * 2);
                        
                        // Strict even numbers
                        const safeStickerW = stickerW % 2 === 0 ? stickerW : stickerW + 1;
                        const safeStickerH = stickerH % 2 === 0 ? stickerH : stickerH + 1;
                        
                        const localCenterX = safeStickerW / 2;
                        const localCenterY = safeStickerH / 2;

                        const dpr = 2; // Point 3: Fixed high DPR
                        
                        // Point 1: Create fresh sticker canvas every time to avoid memory reuse issues
                        const stickerCanvas = document.createElement('canvas');
                        stickerCanvas.width = safeStickerW * dpr;
                        stickerCanvas.height = safeStickerH * dpr;
                        const sCtx = stickerCanvas.getContext('2d');

                        if (sCtx) {
                            // Strict Clear (though fresh canvas starts clear, this doesn't hurt)
                            sCtx.setTransform(1, 0, 0, 1, 0, 0);
                            sCtx.clearRect(0, 0, stickerCanvas.width, stickerCanvas.height);

                            sCtx.save();
                            sCtx.scale(dpr, dpr);

                            sCtx.font = fontStr;
                            sCtx.textAlign = "center";
                            sCtx.textBaseline = "middle";
                            
                            // BAKE SHADOW INTO THE STICKER
                            if (shadowOpacity > 0) {
                                sCtx.shadowColor = `rgba(0, 0, 0, ${shadowOpacity * 0.6})`;
                                sCtx.shadowBlur = textShadowBlur;
                                sCtx.shadowOffsetX = 0; 
                                sCtx.shadowOffsetY = textShadowBlur * 0.2; 
                            } else {
                                sCtx.shadowColor = 'transparent';
                                sCtx.shadowBlur = 0;
                                sCtx.shadowOffsetX = 0;
                                sCtx.shadowOffsetY = 0;
                            }
                            
                            sCtx.fillStyle = signatureColor;
                            sCtx.fillText(signatureText, localCenterX, localCenterY);
                            
                            sCtx.restore(); 

                            // Point 2: Wrap composition in RAF to sync with GPU/Screen refresh
                            requestAnimationFrame(() => {
                                finalCtx.save();
                                finalCtx.globalAlpha = signatureOpacity;
                                // Turn off shadow on main ctx since it's baked into sticker
                                finalCtx.shadowColor = 'transparent';
                                finalCtx.shadowBlur = 0;

                                // Use integer rounding for sharp composition
                                const destX = Math.round(textX - localCenterX);
                                const destY = Math.round(textY - localCenterY);

                                finalCtx.drawImage(stickerCanvas, 
                                    0, 0, stickerCanvas.width, stickerCanvas.height, 
                                    destX, destY, safeStickerW, safeStickerH
                                );
                                
                                finalCtx.restore();

                                // Resolve inside RAF to ensure draw is complete
                                try { 
                                    finalCanvas.toBlob((blob) => { resolve(blob); }, 'image/jpeg', 0.95); 
                                } catch (e) { 
                                    console.error("Canvas toBlob failed", e); 
                                    resolve(null); 
                                }
                            });
                            return; // Return early, let RAF resolve
                        }
                    }
                    
                    try { finalCanvas.toBlob((blob) => { resolve(blob); }, 'image/jpeg', 0.95); } 
                    catch (e) { console.error("Canvas toBlob failed", e); resolve(null); }
                } else { resolve(null); }
            }
        };
        photoImg.onerror = () => resolve(null);
      };
      frameImg.onerror = () => resolve(null);
    });
  };

  const handlePreview = async (e: React.MouseEvent, img: ImageItem) => {
      // PREVENT DOUBLE FIRING (TIMESTAMP DEBOUNCE)
      e.preventDefault();
      e.stopPropagation();
      
      const now = Date.now();
      if (now - lastClickTime.current < 500) {
          console.log("Ignored double-fire click");
          return;
      }
      lastClickTime.current = now;
      
      console.log("Handle Preview Clicked");

      if (operationLock.current) return;
      operationLock.current = true;

      setIsPreviewVisible(false);
      try {
          const blob = await generatePolaroid(img);
          if (blob) {
              const url = URL.createObjectURL(blob);
              setPreviewImageSrc(url);
          }
      } finally {
          operationLock.current = false;
      }
  };

  const closePreview = () => {
      setIsPreviewVisible(false);
      setTimeout(() => {
          if (previewImageSrc) { URL.revokeObjectURL(previewImageSrc); setPreviewImageSrc(null); }
      }, 300);
  };

  const handleDownload = async (e: React.MouseEvent, img: ImageItem) => {
      // PREVENT DOUBLE FIRING (TIMESTAMP DEBOUNCE)
      e.preventDefault();
      e.stopPropagation();

      const now = Date.now();
      if (now - lastClickTime.current < 500) {
          console.log("Ignored double-fire click");
          return;
      }
      lastClickTime.current = now;

      if (operationLock.current) return;
      operationLock.current = true;

      try {
          const blob = await generatePolaroid(img);
          if (blob) {
              const url = URL.createObjectURL(blob as Blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `polaroid_${img.id}.png`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              URL.revokeObjectURL(url);
          } else {
              alert('生成图片失败。可能是跨域图片限制或内存不足。');
          }
      } finally {
          operationLock.current = false;
      }
  };

  const handleDownloadAll = async () => {
      if (isProcessing) return;
      
      const now = Date.now();
      if (now - lastClickTime.current < 500) return;
      lastClickTime.current = now;

      setIsProcessing(true);
      if (window.JSZip) {
          const zip = new window.JSZip();
          let count = 0;
          for (const img of images) {
              const blob = await generatePolaroid(img);
              if (blob) {
                  zip.file(`polaroid_${img.originalFile.name.split('.')[0]}_${img.id.substring(0,4)}.png`, blob);
                  count++;
              }
          }
          if (count > 0) {
              const content = await zip.generateAsync({ type: 'blob' }) as Blob;
              const url = URL.createObjectURL(content);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'polaroid_photos.zip';
              document.body.appendChild(a);
              a.click();
              URL.revokeObjectURL(url);
              document.body.removeChild(a);
          } else { alert('生成失败：无法创建图片。'); }
      } else { alert('JSZip library not found.'); }
      setIsProcessing(false);
  };

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-y-auto no-scrollbar lg:overflow-hidden bg-transparent`}>
       
       {/* FULL SCREEN PREVIEW MODAL */}
       {previewImageSrc && (
          <div 
            data-mobile-ignore-scroll="true"
            style={glassFullscreenBackdropStyle(isDark)}
            className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${isPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            onClick={closePreview}
          >
             <button 
                onClick={closePreview}
                className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
                aria-label="关闭全屏预览"
             >
                <X size={24} />
             </button>
             <img 
                src={previewImageSrc} 
                alt="Full Preview" 
                onLoad={() => setIsPreviewVisible(true)}
                className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm ${fullscreenContentAnimClass(isPreviewVisible)}`}
                onClick={(e) => e.stopPropagation()} 
             />
          </div>
       )}

       {croppingId && (
          <CropModal 
             imageUrl={images.find(i => i.id === croppingId)?.originalUrl || ''}
             onConfirm={handleCropConfirm}
             onCancel={() => setCroppingId(null)}
             isDark={isDark}
          />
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
                     <PolaroidIcon className="w-4 h-4 md:w-5 md:h-5" />
                   </div>
                   <span className="whitespace-nowrap">宝丽来边框生成器</span>
                </h1>
            </div>
            
            <button 
               onClick={handleDownloadAll}
               disabled={images.length === 0 || isProcessing}
               className={`px-3.5 py-2 rounded-[10px] font-medium text-xs md:text-sm flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed active:scale-95 ${flatPrimaryBtnClass(isDark)}`}
            >
               {isProcessing ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
               <span className="hidden sm:inline">批量下载</span>
               <span className="sm:hidden">打包</span>
            </button>
       </header>
       )}

       {/* MAIN CONTENT */}
       <main className="flex-1 flex flex-col lg:flex-row lg:overflow-hidden min-h-0">
           
           {/* LEFT SIDEBAR */}
           <div 
             className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col border-b lg:border-b-0 lg:border-r ${flatDividerClass(isDark)} lg:overflow-y-auto no-scrollbar relative z-10 rounded-none`}
             style={glassPanelStyle(isDark)}
           >
              <div className="p-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] md:p-6 lg:pt-6 space-y-5">
                  {/* 上传图片 */}
                  <CollapsibleSection title="上传图片" isDark={isDark} noDivider>
                     <div 
                        onClick={() => fileInputRef.current?.click()}
                        className={`border border-dashed ${isDark ? 'border-white/15 hover:border-white/30' : 'border-black/15 hover:border-black/30'} rounded-[12px] p-5 flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-2 group`}
                     >
                        <div className={`p-2.5 rounded-full ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                           <Upload size={18} strokeWidth={1.75} className={theme.textMain} />
                        </div>
                        <div className="flex flex-col">
                            <span className={`text-xs font-semibold ${theme.textMain}`}>点击添加图片</span>
                            <span className="text-[10px] opacity-50 mt-0.5">支持 JPG、PNG、WebP 格式</span>
                        </div>
                        <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileUpload} accept="image/*" />
                     </div>
                  </CollapsibleSection>

                  {/* 选择边框 */}
                  <CollapsibleSection title="选择边框" isDark={isDark}>
                     <div className="grid grid-cols-4 gap-2">
                        {allFrames.map((frame, idx) => {
                           const isCustom = customFrames.includes(frame);
                           return (
                             <button 
                                key={idx} 
                                onClick={() => setSelectedFrame(frame)}
                                className={`aspect-[3.5/4.2] rounded-[8px] border-2 overflow-hidden transition-all duration-200 relative group/frame ${selectedFrame === frame ? (isDark ? 'border-[#f4f4f5]' : 'border-[#141416]') : 'border-transparent opacity-70 hover:opacity-100'}`}
                             >
                                <img src={frame} alt={`Frame ${idx}`} className="w-full h-full object-cover" />
                                {isCustom && (
                                   <div 
                                      onClick={(e) => removeCustomFrame(frame, e)}
                                      className="absolute top-0 right-0 p-1 bg-red-500 text-white rounded-bl-lg opacity-0 group-hover/frame:opacity-100 transition-opacity hover:bg-red-600"
                                      title="删除自定义相框"
                                   >
                                      <X size={12} />
                                   </div>
                                )}
                             </button>
                           );
                        })}
                        <button 
                           onClick={() => frameInputRef.current?.click()}
                           className={`aspect-[3.5/4.2] rounded-[8px] border border-dashed ${isDark ? 'border-white/20 hover:border-white/40' : 'border-black/20 hover:border-black/40'} ${theme.btnBg} transition-colors flex flex-col items-center justify-center gap-1 group relative`}
                           title="上传自定义边框"
                        >
                           <Plus size={18} strokeWidth={1.75} className="opacity-50 group-hover:opacity-100 transition-opacity" />
                           <span className="text-[10px] opacity-50 group-hover:opacity-100">上传</span>
                           <input type="file" ref={frameInputRef} className="hidden" onChange={handleFrameUpload} accept="image/*" />
                        </button>
                     </div>
                  </CollapsibleSection>

                  {/* 复古滤镜 */}
                  <CollapsibleSection title="复古滤镜" isDark={isDark}>
                     <LiquidChipGrid
                        groupId="polaroid-frame-filters"
                        columns={3}
                        isDark={isDark}
                        value={activeFilterId}
                        onChange={setActiveFilterId}
                        itemClassName="py-2 px-1 text-xs"
                        options={FILTERS.map(f => ({ value: f.id, label: f.name }))}
                     />
                     {/* 滤镜强度滑块 — 始终保留以防高度跳动 */}
                     <div
                        className={`p-3.5 rounded-[10px] ${theme.bgItem} space-y-3 transition-opacity duration-200 ${
                           activeFilterId === 'none' ? 'opacity-40 pointer-events-none select-none' : 'opacity-100'
                        }`}
                        aria-disabled={activeFilterId === 'none'}
                     >
                        <div className={`flex justify-between text-xs opacity-70 ${theme.textMain}`}>
                           <span>滤镜强度</span>
                           <span className="font-mono">{activeFilterId === 'none' ? '0%' : `${Math.round(filterIntensity * 100)}%`}</span>
                        </div>
                        <input
                           type="range" min="0" max="1" step="0.05"
                           disabled={activeFilterId === 'none'}
                           value={activeFilterId === 'none' ? 0 : filterIntensity}
                           onChange={(e) => setFilterIntensity(parseFloat(e.target.value))}
                           className={`${rangeCls} disabled:cursor-not-allowed`}
                        />
                     </div>
                  </CollapsibleSection>

                  {/* 背景与布局 */}
                  <CollapsibleSection title="背景与布局" isDark={isDark} contentClassName="pt-3 space-y-4">
                     <LiquidSegmented
                        isDark={isDark}
                        value={bgStyle}
                        onChange={(val) => {
                          setBgStyle(val);
                          setSignatureColor(val === 'transparent' ? '#222222' : '#ffffff');
                        }}
                        options={[
                          { value: 'transparent', label: '透明原图', icon: <Scan size={13} strokeWidth={1.75} /> },
                          { value: 'blur', label: '模糊背景', icon: <Maximize size={13} strokeWidth={1.75} /> },
                        ]}
                     />

                     {bgStyle === 'blur' && (
                        <div className="space-y-5 pt-2">
                           <div className={`text-xs font-bold ${theme.textMain} opacity-75`}>
                              背景设置
                           </div>

                           <div className="space-y-2.5">
                              <div className={`flex justify-between text-xs opacity-70 ${theme.textMain}`}>
                                 <span>背景模糊程度</span>
                                 <span className="font-mono">{blurAmount}</span>
                              </div>
                              <input 
                                type="range" min="0" max="40" step="1" 
                                value={blurAmount} 
                                onChange={(e) => setBlurAmount(parseInt(e.target.value))}
                                className={rangeCls}
                              />
                           </div>
                           <div className="space-y-2.5">
                              <div className={`flex justify-between text-xs opacity-70 ${theme.textMain}`}>
                                 <span>前景缩放比例</span>
                                 <span className="font-mono">{Math.round(scaleAmount * 100)}%</span>
                              </div>
                              <input 
                                type="range" min="0.5" max="0.9" step="0.01" 
                                value={scaleAmount} 
                                onChange={(e) => setScaleAmount(parseFloat(e.target.value))}
                                className={rangeCls}
                              />
                           </div>
                           
                           {/* 阴影设置 */}
                           <div className={`space-y-4 pt-4 mt-2 border-t ${theme.border}`}>
                             <div className={`text-xs font-bold ${theme.textMain} opacity-75`}>
                                阴影设置
                             </div>
                             
                             <div className="space-y-4">
                               <div className="space-y-2">
                                  <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                                    <span>水平偏移</span>
                                    <span className="font-mono">{shadowOffset.x}px</span>
                                  </div>
                                  <input 
                                    type="range" min="-50" max="50" step="1" 
                                    value={shadowOffset.x} 
                                    onChange={(e) => setShadowOffset(prev => ({ ...prev, x: parseInt(e.target.value) }))}
                                    className={rangeCls}
                                  />
                               </div>
                               <div className="space-y-2">
                                  <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                                    <span>垂直偏移</span>
                                    <span className="font-mono">{shadowOffset.y}px</span>
                                  </div>
                                  <input 
                                    type="range" min="-50" max="50" step="1" 
                                    value={shadowOffset.y} 
                                    onChange={(e) => setShadowOffset(prev => ({ ...prev, y: parseInt(e.target.value) }))}
                                    className={rangeCls}
                                  />
                               </div>
                               <div className="space-y-2">
                                  <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                                    <span>模糊半径</span>
                                    <span className="font-mono">{shadowBlur}px</span>
                                  </div>
                                  <input 
                                    type="range" min="0" max="100" step="1" 
                                    value={shadowBlur} 
                                    onChange={(e) => setShadowBlur(parseInt(e.target.value))}
                                    className={rangeCls}
                                  />
                               </div>
                               <div className="space-y-2">
                                  <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                                    <span>不透明度</span>
                                    <span className="font-mono">{Math.round(shadowOpacity * 100)}%</span>
                                  </div>
                                  <input 
                                    type="range" min="0" max="1" step="0.05" 
                                    value={shadowOpacity} 
                                    onChange={(e) => setShadowOpacity(parseFloat(e.target.value))}
                                    className={rangeCls}
                                  />
                               </div>
                             </div>
                           </div>

                           {/* 签名设置 */}
                           <div className={`space-y-3.5 pt-4 border-t ${theme.border}`}>
                              <div className={`text-xs font-bold ${theme.textMain} opacity-75`}>
                                 签名设置
                              </div>

                              <div className={`flex justify-between text-xs opacity-65 ${theme.textMain}`}>
                                 <span>签名内容</span>
                                 <span className="font-mono">{signatureText.length}/30</span>
                              </div>
                              
                              <div className={`flex items-center gap-2 h-9 rounded-[10px] px-3 ${theme.bgInput}`}>
                                 <input 
                                    type="text" 
                                    value={signatureText}
                                    onChange={(e) => setSignatureText(e.target.value.slice(0, 30))}
                                    placeholder="输入签名内容..."
                                    className="bg-transparent border-none outline-none text-xs w-full placeholder:opacity-50"
                                 />
                              </div>

                              <div className="space-y-4 pt-1">
                                  <div className="flex items-center justify-between">
                                      <div className="flex items-center gap-2 shrink-0">
                                          <GlassColorPicker
                                            value={signatureColor}
                                            onChange={setSignatureColor}
                                            isDark={isDark}
                                          />
                                          <span className="text-[11px] opacity-75 font-mono uppercase">{signatureColor}</span>
                                      </div>
                                      <span className={`text-[11px] opacity-65 font-mono ${theme.textMain}`}>不透明 {Math.round(signatureOpacity * 100)}%</span>
                                  </div>
                                  <input 
                                    type="range" min="0" max="1" step="0.1" 
                                    value={signatureOpacity} 
                                    onChange={(e) => setSignatureOpacity(parseFloat(e.target.value))}
                                    className={rangeCls}
                                  />
                              </div>

                              <div className="space-y-4 pt-1">
                                 <div className="space-y-2">
                                    <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                                      <label>字体大小</label>
                                      <span className="font-mono">{signatureSize}px</span>
                                    </div>
                                    <input 
                                      type="range" min="200" max="500" step="10" 
                                      value={signatureSize} 
                                      onChange={(e) => setSignatureSize(parseInt(e.target.value))}
                                      className={rangeCls}
                                    />
                                 </div>
                                 <div className="space-y-2">
                                    <label className={`text-[11px] opacity-65 ${theme.textMain} block`}>字体样式</label>
                                    <GlassSelect
                                      value={signatureFont}
                                      options={FONTS.map(f => ({ value: f.value, label: f.name, fontFamily: f.value }))}
                                      onChange={(val) => setSignatureFont(val)}
                                      isDark={isDark}
                                      direction="up"
                                    />
                                 </div>
                              </div>
                           </div>
                        </div>
                     )}
                  </CollapsibleSection>
              </div>
           </div>

           {/* RIGHT AREA: PREVIEW GRID */}
           <div
             className={`w-full lg:flex-1 min-w-0 flex flex-col lg:overflow-y-auto p-3 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:p-4 sm:pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:p-0 min-h-[400px] rounded-none ${bgStyle === 'blur' ? 'no-scrollbar' : 'mobile-no-scrollbar custom-scrollbar'}`}
             style={glassPreviewStyle(isDark)}
           >
               {embedded && (
                 <div className="flex items-center justify-between px-1 pb-3 lg:px-8 lg:pt-6 lg:pb-2 shrink-0">
                   <span className={`text-xs font-semibold tracking-wide ${theme.textMain} opacity-70`}>
                     相框预览{images.length > 0 ? ` (${images.length})` : ''}
                   </span>
                   <button
                     type="button"
                     onClick={handleDownloadAll}
                     disabled={images.length === 0 || isProcessing}
                     className={`px-3.5 py-1.5 rounded-[8px] font-medium text-xs flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${flatPrimaryBtnClass(isDark)}`}
                   >
                     {isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                     <span>批量下载</span>
                   </button>
                 </div>
               )}
               <div className="flex-1 flex flex-col lg:px-8 lg:pt-4 lg:pb-8">
               {images.length === 0 ? (
                  <div className={`flex-1 w-full flex flex-col items-center justify-center opacity-40 select-none pointer-events-none min-h-[300px] ${isDark ? 'text-white' : 'text-slate-900'}`}>
                     <Layers size={64} strokeWidth={1} className="mb-4" />
                     <p className="text-lg font-light text-center">请在上方上传图片<br className="md:hidden"/>开始制作</p>
                  </div>
               ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8 auto-rows-max pb-20">
                     {images.map(img => (
                        <div 
                           key={img.id} 
                           className={`group relative rounded-xl shadow-2xl transition-all duration-300 ${theme.cardBg} border ${theme.border} overflow-hidden hover:-translate-y-1 hover:shadow-black/20 transform-gpu backface-hidden
                           ${bgStyle === 'transparent' ? 'aspect-[3.5/4.2]' : 'aspect-square'}`}
                        >
                           
                           {/* CONTAINER FOR CONTENT */}
                           <div className="absolute inset-0 w-full h-full overflow-hidden" style={{ containerType: 'size' }}>
                                
                                {/* BG Layer (Visible only in Blur Mode) - UPDATED TO USE STACKBLUR */}
                                {bgStyle === 'blur' && (
                                    <div className="absolute inset-0 z-0">
                                        <LiveBlurBackground 
                                            src={img.previewUrl} 
                                            blurAmount={blurAmount} 
                                            filter={activeFilter.getFilter(filterIntensity)}
                                        />
                                        
                                        {/* Signature Preview Overlay for UI - Added CSS Shadow to match export */}
                                        {signatureText && (
                                            <div 
                                               className="absolute bottom-0 left-0 w-full flex items-center justify-center pointer-events-none z-10 px-4"
                                               style={{ height: `${(1 - scaleAmount) * 50}%` }}
                                            >
                                               <span 
                                                 className="font-bold tracking-wide whitespace-nowrap"
                                                 style={{ 
                                                    fontFamily: signatureFont,
                                                    fontSize: `${(signatureSize / 4096) * 100}cqi`,
                                                    color: signatureColor,
                                                    opacity: signatureOpacity,
                                                    // CSS shadow approximation of the native canvas export logic
                                                    textShadow: '0 4px 12px rgba(0,0,0,0.3)',
                                                    // Remove vertical shift to match center alignment
                                                    transform: 'translateY(0)' 
                                                 }}
                                               >
                                                  {signatureText}
                                               </span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* FOREGROUND COMPOSITE */}
                                <div 
                                    className={`absolute transition-all duration-300 ${
                                        bgStyle === 'transparent' 
                                            ? 'inset-0 w-full h-full' 
                                            : 'z-10 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 origin-center aspect-[3.5/4.2]' 
                                    }`}
                                    style={bgStyle === 'blur' ? { 
                                        height: `${scaleAmount * 100}%`,
                                        boxShadow: `${shadowOffset.x}px ${shadowOffset.y}px ${shadowBlur}px rgba(0,0,0,${shadowOpacity})`
                                    } : {}}
                                >
                                    {/* Layer 0: Image (Bottom, Filtered) */}
                                    <div 
                                        className="absolute overflow-hidden z-0"
                                        style={img.croppedBlob ? {
                                            width: '92%',
                                            aspectRatio: '131/134',
                                            left: '50%',
                                            top: '43.5%',
                                            transform: 'translate(-50%, -50%)'
                                        } : {
                                            width: '92%',
                                            height: '92%',
                                            left: '50%',
                                            top: '50%',
                                            transform: 'translate(-50%, -50%)'
                                        }}
                                    >
                                        <img 
                                            src={img.previewUrl} 
                                            alt="User Content" 
                                            className="w-full h-full object-cover transition-all duration-300"
                                            style={{ filter: activeFilter.getFilter(filterIntensity) }}
                                        />
                                        {/* CSS Overlay for Mottled effect preview (approximate) */}
                                        {activeFilter.overlayType === 'noise' && (
                                            <div 
                                                className="absolute inset-0 pointer-events-none z-10 opacity-20 mix-blend-overlay"
                                                style={{
                                                    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                                                    filter: 'contrast(120%) brightness(120%)'
                                                }}
                                            />
                                        )}
                                    </div>
                                    {/* Layer 1: Frame */}
                                    <img src={selectedFrame} alt="Frame" className="absolute inset-0 w-full h-full object-fill z-10 pointer-events-none" />
                                </div>
                           </div>

                           {/* OVERLAY ACTIONS */}
                           <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity z-20 flex flex-col items-center justify-center gap-4 backdrop-blur-[2px]">
                               <button 
                                 onClick={() => setCroppingId(img.id)}
                                 className="px-5 py-2.5 rounded-full bg-white text-black font-bold text-sm hover:scale-105 transition-transform flex items-center gap-2 shadow-lg"
                               >
                                 <Crop size={16} /> 裁切 / 调整
                               </button>
                               <div className="flex gap-3">
                                  <button onClick={(e) => handlePreview(e, img)} className="p-3 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors border border-white/20" title="预览大图">
                                     <Eye size={20} />
                                  </button>
                                  <button onClick={(e) => handleDownload(e, img)} className="p-3 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors border border-white/20" title="下载单张">
                                     <Download size={20} />
                                  </button>
                                  <button onClick={() => removeImage(img.id)} className="p-3 rounded-full bg-red-500/20 text-red-400 hover:bg-red-500/40 transition-colors border border-red-500/30" title="删除">
                                     <Trash2 size={20} />
                                  </button>
                                </div>
                           </div>
                           
                           {img.croppedBlob && (
                              <div className={`absolute top-3 right-3 z-20 font-semibold text-[10px] px-2 py-0.5 rounded-full ${isDark ? 'bg-[#f4f4f5] text-[#141416]' : 'bg-[#141416] text-white'}`}>
                                 已裁切
                              </div>
                           )}
                        </div>
                     ))}
                  </div>
               )}
               </div>
           </div>
       </main>
    </div>
  );
};

export default PolaroidFrameGenerator;
