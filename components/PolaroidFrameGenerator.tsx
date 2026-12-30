
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import { ArrowLeft, Upload, Trash2, Download, Crop, ZoomIn, ZoomOut, Check, X, Loader2, Layers, Plus, Maximize, Scan, Type, Sliders, ChevronDown, ChevronUp, GripVertical, BoxSelect, Eye, Palette } from 'lucide-react';
import { PolaroidIcon } from '../constants';
import { glassPanelStyle, glassPreviewStyle, glassHeaderStyle, glassModalStyle, glassDropdownStyle, glassFullscreenBackdropStyle, FULLSCREEN_CLOSE_BTN_CLASS, fullscreenContentAnimClass, flatInputClass, flatSurfaceClass, flatSliderClass, flatPrimaryBtnClass, flatDividerClass, UNIFIED_SETTINGS_WIDTH } from '../utils/glassTheme';
import { LiquidSegmented, LiquidChipGrid } from './LiquidSegmented';
import { GlassSelect } from './GlassSelect';
import { GlassColorPicker } from './GlassColorPicker';
import { GlassSwitch } from './GlassSwitch';
import { CollapsibleSection } from './CollapsibleSection';
import { MobileDraggableQueue, QUEUE_REORDER_SPRING } from './MobileDraggableQueue';

const MotionReorderGroup = Reorder.Group as unknown as React.ComponentType<any>;
const MotionReorderItem = Reorder.Item as unknown as React.ComponentType<any>;
import { useCachedState } from '../utils/toolCache';
import {
  isRemoteImageUrl,
  loadImageForCanvas,
  renderBlurredCoverBuffer,
} from '../utils/blurCanvas';
import {
  DUOCHROME_PRESETS,
  DuochromePreset,
  applyDuochromeToBuffer,
  applyDuochromeToCanvas,
  buildPolaroidSoftCanvas,
} from '../utils/duochromeFilter';

// Shared normalized blur factor so card preview, fullscreen preview, and export match 1:1
const POLAROID_BLUR_RATIO_PER_UNIT = 7 / 4096;

const isMobileDevice = (): boolean =>
  typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

// Only apply bold weight to font families that natively provide a bold face;
// single-weight display fonts (e.g. Pacifico) trigger faux-bold double-rendering
// on iOS Safari Canvas2D when drawn with `bold`.
const BOLD_SUPPORTED_FONTS = new Set(['Caveat', 'sans-serif', 'cursive']);
const getSignatureFontWeight = (fontFamily: string): '400' | '700' => {
  const cleanName = fontFamily.replace(/["']/g, '').split(',')[0].trim();
  return BOLD_SUPPORTED_FONTS.has(cleanName) ? '700' : '400';
};

// --- GLOBAL DECLARATION FOR JSZip ---
declare global {
  interface Window {
    JSZip: any;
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
  displayUrl?: string;
  thumbUrl?: string;
  croppedBlob: Blob | null;
  status: 'idle' | 'processing' | 'done';
}

const createScaledBlobUrl = async (
  source: Blob,
  maxDim: number,
  quality = 0.82
): Promise<string | null> => {
  try {
    let w = 0;
    let h = 0;
    let drawable: ImageBitmap | HTMLImageElement;
    let shouldClose = false;

    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(source);
      w = bmp.width;
      h = bmp.height;
      drawable = bmp;
      shouldClose = true;
    } else {
      const tempUrl = URL.createObjectURL(source);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('decode failed'));
          el.src = tempUrl;
        });
        w = img.naturalWidth || img.width;
        h = img.naturalHeight || img.height;
        drawable = img;
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    }

    if (!w || !h) {
      if (shouldClose) (drawable as ImageBitmap).close();
      return null;
    }

    const scale = Math.min(1, maxDim / Math.max(w, h));
    const tw = Math.max(1, Math.round(w * scale));
    const th = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (shouldClose) (drawable as ImageBitmap).close();
      return null;
    }
    ctx.drawImage(drawable, 0, 0, tw, th);
    if (shouldClose) (drawable as ImageBitmap).close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    return blob ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  }
};

const revokeItemUrls = (img: ImageItem) => {
  const seen = new Set<string>();
  [img.originalUrl, img.previewUrl, img.displayUrl, img.thumbUrl].forEach((u) => {
    if (u && u.startsWith('blob:') && !seen.has(u)) {
      seen.add(u);
      URL.revokeObjectURL(u);
    }
  });
};

interface FilterDef {
  id: string;
  name: string;
  getFilter: (intensity: number) => string;
  duochrome?: DuochromePreset;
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
  { id: 'bw', name: '黑白', getFilter: (i) => `grayscale(1) contrast(${0.75 + 0.55 * i})` },
  { id: 'mottled', name: '斑驳', getFilter: (i) => `sepia(${0.5 * i}) contrast(${1 + 0.3 * i}) brightness(${1 - 0.1 * i}) saturate(${1 - 0.4 * i})`, overlayType: 'noise' },
  { id: 'warm', name: '暖色', getFilter: (i) => `sepia(${0.3 * i}) saturate(${1 + 0.3 * i}) hue-rotate(${-10 * i}deg)` },
  { id: 'cool', name: '冷色', getFilter: (i) => `brightness(${1 + 0.05 * i}) contrast(${1 - 0.05 * i}) saturate(${1 - 0.2 * i}) hue-rotate(-${20 * i}deg)` },
  { id: 'fade', name: '褪色', getFilter: (i) => `brightness(${1 + 0.1 * i}) contrast(${1 - 0.15 * i}) saturate(${1 - 0.15 * i})` },
  { id: 'film', name: '胶片', getFilter: (i) => `contrast(${1 + 0.3 * i}) saturate(${1 + 0.1 * i}) brightness(${1 - 0.1 * i})` },
  { id: 'born_blue', name: '重生蓝', getFilter: () => 'none', duochrome: DUOCHROME_PRESETS.born_blue },
  { id: 'born_yellow', name: '重生黄', getFilter: () => 'none', duochrome: DUOCHROME_PRESETS.born_yellow },
  { id: 'born_green', name: '重生绿', getFilter: () => 'none', duochrome: DUOCHROME_PRESETS.born_green },
  { id: 'born_purple', name: '重生紫', getFilter: () => 'none', duochrome: DUOCHROME_PRESETS.born_purple },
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

// Helper to convert hex (#rgb or #rrggbb) to rgba
const hexToRgba = (hex: string, alpha: number) => {
    const clean = hex.trim();
    if (!clean.startsWith('#')) return clean;
    let body = clean.slice(1);
    if (body.length === 3) {
        body = body.split('').map((c) => c + c).join('');
    }
    if (body.length !== 6) return `rgba(255, 255, 255, ${alpha})`;
    const r = parseInt(body.slice(0, 2), 16);
    const g = parseInt(body.slice(2, 4), 16);
    const b = parseInt(body.slice(4, 6), 16);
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

// --- Live Blur Background Component (uses exact same normalized buffer as export, lazy & low-res for smooth batch grids) ---
const LiveBlurBackground = React.memo(({ src, blurAmount, filter, duochrome, filterIntensity = 1 }: { src: string, blurAmount: number, filter: string, duochrome?: DuochromePreset, filterIntensity?: number }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const cleanupRef = useRef<(() => void) | undefined>(undefined);
    const rafRef = useRef<number | null>(null);
    const [inView, setInView] = useState(typeof IntersectionObserver === 'undefined');

    useEffect(() => {
        if (inView || !canvasRef.current || typeof IntersectionObserver === 'undefined') return;
        const el = canvasRef.current;
        const io = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setInView(true);
                    io.disconnect();
                }
            },
            { rootMargin: '260px' }
        );
        io.observe(el);
        return () => io.disconnect();
    }, [inView]);

    const draw = React.useCallback(() => {
        const canvas = canvasRef.current;
        const img = imgRef.current;
        if (!canvas || !img) return;

        const SIZE = 192;
        const ctx = resetCanvas(canvas, SIZE, SIZE);
        if (!ctx) return;

        const blurred = renderBlurredCoverBuffer(
            img,
            SIZE,
            SIZE,
            blurAmount * POLAROID_BLUR_RATIO_PER_UNIT,
            {
                bufferMaxDim: SIZE,
                coverScale: 1.25,
                filterStr: filter,
                darkenAlpha: 0.1,
                postDraw: duochrome ? (c) => applyDuochromeToCanvas(c, duochrome, filterIntensity) : undefined,
            }
        );
        if (blurred) {
            ctx.drawImage(blurred, 0, 0, SIZE, SIZE);
        }
    }, [blurAmount, filter, duochrome, filterIntensity]);

    useEffect(() => {
        if (!inView) return;
        let cancelled = false;
        if (cleanupRef.current) {
            cleanupRef.current();
            cleanupRef.current = undefined;
        }
        imgRef.current = null;
        void loadImageForCanvas(src).then((loaded) => {
            if (cancelled) {
                loaded?.cleanup?.();
                return;
            }
            if (loaded) {
                imgRef.current = loaded.img;
                cleanupRef.current = loaded.cleanup;
                if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
                rafRef.current = requestAnimationFrame(() => {
                    rafRef.current = null;
                    draw();
                });
            }
        });
        return () => {
            cancelled = true;
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            if (cleanupRef.current) {
                cleanupRef.current();
                cleanupRef.current = undefined;
            }
        };
    }, [src, inView]);

    useEffect(() => {
        if (!inView || !imgRef.current) return;
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => {
            rafRef.current = null;
            draw();
        });
        return () => {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
        };
    }, [draw, inView]);

    return <canvas ref={canvasRef} className="w-full h-full object-cover block" />;
});

// High-FPS Duochrome film LUT preview canvas (identical output across iOS Safari, PWA, and Desktop)
const DuochromePhotoCanvas = React.memo(
  ({
    src,
    preset,
    intensity,
    maxDim = 560,
  }: {
    src: string;
    preset: DuochromePreset;
    intensity: number;
    maxDim?: number;
  }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const srcBufRef = useRef<{
      w: number;
      h: number;
      pixels: Uint8ClampedArray;
    } | null>(null);
    const outImgDataRef = useRef<ImageData | null>(null);
    const rafRef = useRef<number | null>(null);
    const [inView, setInView] = useState(typeof IntersectionObserver === 'undefined');
    const [ready, setReady] = useState(false);

    useEffect(() => {
      if (inView || !canvasRef.current || typeof IntersectionObserver === 'undefined') return;
      const el = canvasRef.current;
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setInView(true);
            io.disconnect();
          }
        },
        { rootMargin: '260px' }
      );
      io.observe(el);
      return () => io.disconnect();
    }, [inView]);

    const paint = React.useCallback(() => {
      const canvas = canvasRef.current;
      const srcBuf = srcBufRef.current;
      if (!canvas || !srcBuf) return;

      if (canvas.width !== srcBuf.w || canvas.height !== srcBuf.h) {
        canvas.width = srcBuf.w;
        canvas.height = srcBuf.h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (
        !outImgDataRef.current ||
        outImgDataRef.current.width !== srcBuf.w ||
        outImgDataRef.current.height !== srcBuf.h
      ) {
        outImgDataRef.current = ctx.createImageData(srcBuf.w, srcBuf.h);
      }

      applyDuochromeToBuffer(srcBuf.pixels, outImgDataRef.current.data, preset, intensity);
      ctx.putImageData(outImgDataRef.current, 0, 0);
      setReady(true);
    }, [preset, intensity]);

    useEffect(() => {
      if (!inView) return;
      let cancelled = false;
      let cleanupFn: (() => void) | undefined;
      srcBufRef.current = null;
      outImgDataRef.current = null;
      setReady(false);

      void loadImageForCanvas(src).then((loaded) => {
        if (cancelled) {
          loaded?.cleanup?.();
          return;
        }
        if (!loaded) return;
        cleanupFn = loaded.cleanup;
        const img = loaded.img;
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) return;

        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const offCtx = off.getContext('2d');
        if (!offCtx) return;

        offCtx.imageSmoothingEnabled = true;
        offCtx.imageSmoothingQuality = 'high';
        offCtx.drawImage(img, 0, 0, w, h);
        const softCanvas = buildPolaroidSoftCanvas(off);
        const softCtx = softCanvas.getContext('2d', { willReadFrequently: true });
        if (!softCtx) return;
        const imgData = softCtx.getImageData(0, 0, w, h);
        srcBufRef.current = { w, h, pixels: imgData.data };
        cleanupFn?.();
        cleanupFn = undefined;

        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          paint();
        });
      });

      return () => {
        cancelled = true;
        cleanupFn?.();
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      };
    }, [src, inView, maxDim]);

    useEffect(() => {
      if (!inView || !srcBufRef.current) return;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        paint();
      });
      return () => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      };
    }, [paint, inView]);

    return (
      <>
        {!ready && (
          <img
            src={src}
            alt="User Content"
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
          />
        )}
        <canvas
          ref={canvasRef}
          className={`w-full h-full object-cover block transition-opacity duration-150 ${
            ready ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'
          }`}
        />
      </>
    );
  }
);

// Shared helper to render the signature layer onto an isolated canvas so card
// preview, fullscreen preview, and 4096px export match 1:1 (including exact
// ASCII-Artist-style luminance saturation when syncing background colors).
const renderSignatureLayer = (
  targetCtx: CanvasRenderingContext2D,
  outputSize: number,
  bgSource: HTMLCanvasElement | null,
  params: {
    text: string;
    size: number;
    font: string;
    color: string;
    opacity: number;
    syncColor: boolean;
    saturation: number;
    offset: { x: number; y: number };
    scaleAmount: number;
    shadowOpacity: number;
  }
) => {
  const safeSigOpacity = Math.max(0, Math.min(1, Number(params.opacity)));
  if (!params.text || safeSigOpacity <= 0) return;

  const fontScale = outputSize / 4096;
  const computedFontSize = Math.max(12, Math.floor(params.size * fontScale));
  const cleanFontName = params.font.replace(/"/g, '').split(',')[0].trim();
  const fontWeight = getSignatureFontWeight(params.font);
  const fontStr = `${fontWeight} ${computedFontSize}px "${cleanFontName}"`;

  const bottomOfFrame = outputSize * (0.5 + params.scaleAmount / 2);
  const remainingSpace = outputSize - bottomOfFrame;
  const centerY = bottomOfFrame + remainingSpace / 2;
  const textX = Math.round(outputSize / 2 + (params.offset.x / 100) * outputSize);
  const textY = Math.round(centerY + (params.offset.y / 100) * outputSize);

  const textShadowBlur = Math.max(4, computedFontSize * 0.15);
  const pad = Math.ceil(textShadowBlur * 3 + computedFontSize * 0.25);

  targetCtx.save();
  targetCtx.font = fontStr;
  targetCtx.textAlign = 'center';
  targetCtx.textBaseline = 'middle';
  const metrics = targetCtx.measureText(params.text);
  targetCtx.restore();

  const halfW =
    Math.ceil(
      Math.max(
        metrics.width / 2,
        metrics.actualBoundingBoxLeft || 0,
        metrics.actualBoundingBoxRight || 0
      )
    ) + pad;
  const halfH =
    Math.ceil(
      Math.max(
        computedFontSize * 0.9,
        metrics.actualBoundingBoxAscent || 0,
        metrics.actualBoundingBoxDescent || 0
      )
    ) + pad;

  const textCanvasW = Math.max(1, Math.min(outputSize * 2, halfW * 2));
  const textCanvasH = Math.max(1, Math.min(outputSize, halfH * 2));
  const destX = Math.round(textX - textCanvasW / 2);
  const destY = Math.round(textY - textCanvasH / 2);

  const textCanvas = document.createElement('canvas');
  const tCtx = resetCanvas(textCanvas, textCanvasW, textCanvasH);
  if (!tCtx) return;

  if (params.syncColor && bgSource && bgSource.width > 0 && bgSource.height > 0) {
    // 1. Render crisp glyph mask
    const maskCanvas = document.createElement('canvas');
    const mCtx = resetCanvas(maskCanvas, textCanvasW, textCanvasH);
    if (mCtx) {
      mCtx.font = fontStr;
      mCtx.textAlign = 'center';
      mCtx.textBaseline = 'middle';
      mCtx.fillStyle = '#ffffff';
      mCtx.fillText(params.text, textCanvasW / 2, textCanvasH / 2);

      // 2. Sample corresponding slice of the blurred background buffer
      const sx = (destX / outputSize) * bgSource.width;
      const sy = (destY / outputSize) * bgSource.height;
      const sw = (textCanvasW / outputSize) * bgSource.width;
      const sh = (textCanvasH / outputSize) * bgSource.height;

      const fillCanvas = document.createElement('canvas');
      const fCtx = resetCanvas(fillCanvas, textCanvasW, textCanvasH);
      if (fCtx) {
        fCtx.drawImage(maskCanvas, 0, 0);
        fCtx.globalCompositeOperation = 'source-in';
        fCtx.imageSmoothingEnabled = true;
        fCtx.imageSmoothingQuality = 'high';
        fCtx.drawImage(bgSource, sx, sy, sw, sh, 0, 0, textCanvasW, textCanvasH);
        fCtx.globalCompositeOperation = 'source-over';

        // 3. Apply exact ASCII-Artist luminance saturation & subtle boost
        try {
          const sat = Math.max(0, params.saturation);
          const boost = 1.25;
          const imgData = fCtx.getImageData(0, 0, textCanvasW, textCanvasH);
          const px = imgData.data;
          for (let i = 0; i < px.length; i += 4) {
            if (px[i + 3] === 0) continue;
            const r = px[i];
            const g = px[i + 1];
            const b = px[i + 2];
            const gray = 0.299 * r + 0.587 * g + 0.114 * b;
            px[i] = Math.max(0, Math.min(255, Math.round((gray + sat * (r - gray)) * boost)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round((gray + sat * (g - gray)) * boost)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round((gray + sat * (b - gray)) * boost)));
          }
          fCtx.putImageData(imgData, 0, 0);
        } catch {
          // Leave sampled background colors unchanged if pixel read fails
        }

        // 4. Draw shadow behind the colored glyphs, then composite colored text
        if (params.shadowOpacity > 0) {
          tCtx.save();
          tCtx.shadowColor = `rgba(0, 0, 0, ${params.shadowOpacity * 0.6})`;
          tCtx.shadowBlur = textShadowBlur;
          tCtx.shadowOffsetX = 0;
          tCtx.shadowOffsetY = textShadowBlur * 0.2;
          tCtx.drawImage(maskCanvas, 0, 0);
          tCtx.restore();
          tCtx.drawImage(fillCanvas, 0, 0);
        } else {
          tCtx.drawImage(fillCanvas, 0, 0);
        }
      }
    }
  } else {
    tCtx.save();
    tCtx.globalAlpha = 1;
    tCtx.font = fontStr;
    tCtx.textAlign = 'center';
    tCtx.textBaseline = 'middle';
    if (params.shadowOpacity > 0) {
      tCtx.shadowColor = `rgba(0, 0, 0, ${params.shadowOpacity * 0.6})`;
      tCtx.shadowBlur = textShadowBlur;
      tCtx.shadowOffsetX = 0;
      tCtx.shadowOffsetY = textShadowBlur * 0.2;
    }
    tCtx.fillStyle = hexToRgba(params.color, 1);
    tCtx.fillText(params.text, textCanvasW / 2, textCanvasH / 2);
    tCtx.restore();
  }

  // Bake group opacity directly into pixel alpha so iOS WebKit cannot
  // ignore `globalAlpha` during text/shadow or GPU blit compositing.
  let bakedAlpha = false;
  if (safeSigOpacity < 0.999) {
    try {
      const imgData = tCtx.getImageData(0, 0, textCanvasW, textCanvasH);
      const px = imgData.data;
      for (let i = 3; i < px.length; i += 4) {
        if (px[i] > 0) {
          px[i] = Math.round(px[i] * safeSigOpacity);
        }
      }
      tCtx.putImageData(imgData, 0, 0);
      bakedAlpha = true;
    } catch {
      bakedAlpha = false;
    }
  }

  targetCtx.save();
  targetCtx.globalAlpha = bakedAlpha ? 1 : safeSigOpacity;
  targetCtx.shadowColor = 'transparent';
  targetCtx.shadowBlur = 0;
  targetCtx.shadowOffsetX = 0;
  targetCtx.shadowOffsetY = 0;
  targetCtx.drawImage(textCanvas, destX, destY);
  targetCtx.restore();
};

const SyncedSignatureOverlay = React.memo(
  (props: {
    src: string;
    blurAmount: number;
    filter: string;
    duochrome?: DuochromePreset;
    filterIntensity?: number;
    text: string;
    size: number;
    font: string;
    color: string;
    opacity: number;
    saturation: number;
    offset: { x: number; y: number };
    scaleAmount: number;
    shadowOpacity: number;
  }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const cleanupRef = useRef<(() => void) | undefined>(undefined);
    const bgBufRef = useRef<HTMLCanvasElement | null>(null);

    const drawOverlay = React.useCallback(() => {
      const canvas = canvasRef.current;
      const bgBuf = bgBufRef.current;
      if (!canvas || !bgBuf || !props.text) return;
      const SIZE = 256;
      const ctx = resetCanvas(canvas, SIZE, SIZE);
      if (!ctx) return;
      renderSignatureLayer(ctx, SIZE, bgBuf, {
        text: props.text,
        size: props.size,
        font: props.font,
        color: props.color,
        opacity: props.opacity,
        syncColor: true,
        saturation: props.saturation,
        offset: props.offset,
        scaleAmount: props.scaleAmount,
        shadowOpacity: props.shadowOpacity,
      });
    }, [
      props.text,
      props.size,
      props.font,
      props.color,
      props.opacity,
      props.saturation,
      props.offset,
      props.scaleAmount,
      props.shadowOpacity,
    ]);

    const rebuildBuffer = React.useCallback(() => {
      const img = imgRef.current;
      if (!img) return;
      bgBufRef.current = renderBlurredCoverBuffer(
        img,
        256,
        256,
        props.blurAmount * POLAROID_BLUR_RATIO_PER_UNIT,
        {
          bufferMaxDim: 192,
          coverScale: 1.25,
          filterStr: props.filter,
          darkenAlpha: 0.1,
          postDraw: props.duochrome
            ? (c) => applyDuochromeToCanvas(c, props.duochrome!, props.filterIntensity ?? 1)
            : undefined,
        }
      );
      drawOverlay();
    }, [props.blurAmount, props.filter, props.duochrome, props.filterIntensity, drawOverlay]);

    useEffect(() => {
      let cancelled = false;
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = undefined;
      }
      imgRef.current = null;
      bgBufRef.current = null;
      void loadImageForCanvas(props.src).then((loaded) => {
        if (cancelled) {
          loaded?.cleanup?.();
          return;
        }
        if (loaded) {
          imgRef.current = loaded.img;
          cleanupRef.current = loaded.cleanup;
          rebuildBuffer();
        }
      });
      return () => {
        cancelled = true;
        if (cleanupRef.current) {
          cleanupRef.current();
          cleanupRef.current = undefined;
        }
      };
    }, [props.src]);

    useEffect(() => {
      rebuildBuffer();
    }, [rebuildBuffer]);

    useEffect(() => {
      void document.fonts.ready.then(() => drawOverlay());
    }, [props.font, props.text, drawOverlay]);

    return (
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-[15]"
      />
    );
  }
);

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
      canvas.toBlob((blob) => { if (blob) handleClose(() => onConfirm(blob)); }, 'image/jpeg', 0.98);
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
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [isMobileQueueOpen, setIsMobileQueueOpen] = useState(true);
  const [mobileQueueCutPx, setMobileQueueCutPx] = useState(0);
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [mobileOverlayActive, setMobileOverlayActive] = useState(false);
  const [dragReorderIdx, setDragReorderIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const [customFrames, setCustomFrames] = useState<string[]>([]);
  const [selectedFrame, setSelectedFrame] = useState(FRAMES[0]);
  const [activeFilterId, setActiveFilterId] = useCachedState<string>('pframe:filterId', 'none');
  const [filterIntensity, setFilterIntensity] = useCachedState<number>('pframe:filterIntensity', 1.0);
  const [croppingId, setCroppingId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [busyAction, setBusyAction] = useState<{ id: string; type: 'preview' | 'download' } | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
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
  const [signatureSyncColor, setSignatureSyncColor] = useState(false);
  const [signatureSaturation, setSignatureSaturation] = useState(1.2);
  const [signatureOffset, setSignatureOffset] = useState({ x: 0, y: 0 });
  
  // Refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const frameInputRef = useRef<HTMLInputElement>(null);
  const operationLock = useRef(false);
  const lastClickTime = useRef(0); // For Timestamp Debounce
  const desktopThumbDragHappenedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (images.length === 0) {
      setActiveImageId(null);
      setMobileOverlayActive(false);
    } else if (!activeImageId || !images.some((img) => img.id === activeImageId)) {
      setActiveImageId(images[0].id);
    }
  }, [images, activeImageId]);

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
  const activeImage = images.find((img) => img.id === activeImageId) || images[0] || null;

  const scheduleScaledUrls = useCallback((id: string, source: Blob) => {
    window.setTimeout(() => {
      void (async () => {
        const [thumbUrl, displayUrl] = await Promise.all([
          createScaledBlobUrl(source, 160, 0.78),
          createScaledBlobUrl(source, 960, 0.84),
        ]);
        if (!thumbUrl && !displayUrl) return;
        setImages((prev) => {
          const exists = prev.some((item) => item.id === id);
          if (!exists) {
            if (thumbUrl) URL.revokeObjectURL(thumbUrl);
            if (displayUrl) URL.revokeObjectURL(displayUrl);
            return prev;
          }
          return prev.map((item) => {
            if (item.id !== id) return item;
            if (thumbUrl && item.thumbUrl && item.thumbUrl.startsWith('blob:') && item.thumbUrl !== thumbUrl) {
              URL.revokeObjectURL(item.thumbUrl);
            }
            if (displayUrl && item.displayUrl && item.displayUrl.startsWith('blob:') && item.displayUrl !== displayUrl) {
              URL.revokeObjectURL(item.displayUrl);
            }
            return {
              ...item,
              thumbUrl: thumbUrl || item.thumbUrl,
              displayUrl: displayUrl || item.displayUrl,
            };
          });
        });
      })();
    }, 0);
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files) as File[];
      const newImages: ImageItem[] = files.map((file) => {
        const objUrl = URL.createObjectURL(file);
        return {
          id: Math.random().toString(36).substring(2, 9),
          originalFile: file,
          originalUrl: objUrl,
          previewUrl: objUrl,
          croppedBlob: null,
          status: 'idle' as const,
        };
      });
      setImages((prev) => [...prev, ...newImages]);
      if (!activeImageId && newImages[0]) {
        setActiveImageId(newImages[0].id);
      }
      // Generate lightweight display/thumb URLs sequentially in background so UI never freezes
      newImages.forEach((item, idx) => {
        window.setTimeout(() => {
          scheduleScaledUrls(item.id, item.originalFile);
        }, idx * 28);
      });
      e.target.value = '';
    }
  };

  const reorderImages = useCallback((fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setImages(prev => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const reorderImagesByIds = useCallback((orderedIds: string[]) => {
    setImages(prev => {
      const byId = new Map(prev.map(item => [item.id, item]));
      const next = orderedIds
        .map(id => byId.get(id))
        .filter((item): item is ImageItem => Boolean(item));
      return next.length === prev.length ? next : prev;
    });
  }, []);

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

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target) revokeItemUrls(target);
      return prev.filter((img) => img.id !== id);
    });
    setMobileOverlayActive(false);
  };

  const clearImages = () => {
    images.forEach((img) => revokeItemUrls(img));
    setImages([]);
    setActiveImageId(null);
    setMobileOverlayActive(false);
  };

  const handleCropConfirm = (blob: Blob) => {
    if (croppingId) {
      const id = croppingId;
      const url = URL.createObjectURL(blob);
      setImages((prev) =>
        prev.map((img) => {
          if (img.id !== id) return img;
          if (img.previewUrl !== img.originalUrl && img.previewUrl.startsWith('blob:')) {
            URL.revokeObjectURL(img.previewUrl);
          }
          return { ...img, croppedBlob: blob, previewUrl: url };
        })
      );
      scheduleScaledUrls(id, blob);
      setCroppingId(null);
    }
  };

  // Reusing logic for both Preview and Download to ensure 1:1 visual consistency
  const generatePolaroid = async (
    img: ImageItem,
    mode: 'preview' | 'download' = 'download'
  ): Promise<{ blob: Blob; ext: 'png' | 'jpg' } | null> => {
    const mobile = isMobileDevice();
    const OUTPUT_SIZE = mode === 'download' ? 4096 : (mobile ? 1440 : 2048);

    if (signatureText && signatureFont) {
        try {
            await document.fonts.ready;
            const match = signatureFont.match(/["']?([^"',]+)["']?/);
            const fontName = match ? match[1].trim() : null;
            if (fontName) {
                const fontWeight = getSignatureFontWeight(signatureFont);
                const fontLoadString = `${fontWeight} 40px "${fontName}"`;
                if (!document.fonts.check(fontLoadString)) {
                    await document.fonts.load(fontLoadString);
                }
            }
        } catch (e) {
            console.warn("Font loading init failed", e);
        }
    }

    const [frameLoaded, photoLoaded] = await Promise.all([
      loadImageForCanvas(selectedFrame),
      loadImageForCanvas(img.previewUrl),
    ]);

    try {
      if (!frameLoaded || !photoLoaded) return null;
      const frameImg = frameLoaded.img;
      const photoImg = photoLoaded.img;

      const rawFrameW = frameImg.naturalWidth || frameImg.width;
      const rawFrameH = frameImg.naturalHeight || frameImg.height;
      const rawPhotoW = photoImg.naturalWidth || photoImg.width;
      const rawPhotoH = photoImg.naturalHeight || photoImg.height;
      if (!rawFrameW || !rawFrameH || !rawPhotoW || !rawPhotoH) return null;

      // Transparent original mode exports at 2x resolution; blurred mode also scales
      // the foreground frame up to 2x so photos stay crisp inside 4096px exports.
      const maxFrameSide = bgStyle === 'transparent' ? 4800 : 3200;
      const frameScale = Math.min(2, maxFrameSide / Math.max(rawFrameW, rawFrameH));
      const frameW = Math.max(1, Math.round(rawFrameW * frameScale));
      const frameH = Math.max(1, Math.round(rawFrameH * frameScale));

      const canvas = document.createElement('canvas');
      const ctx = resetCanvas(canvas, frameW, frameH);
      if (!ctx) return null;

      let scale, w, h, x, y;
      const currentFilter = FILTERS.find(f => f.id === activeFilterId) || FILTERS[0];
      const filterStr = currentFilter.getFilter(filterIntensity);

      if (img.croppedBlob) {
        scale = (canvas.width / rawPhotoW) * 0.92;
        w = rawPhotoW * scale;
        h = rawPhotoH * scale;
        x = (canvas.width - w) / 2;
        y = (canvas.height - h) / 2 - (canvas.height * 0.065);
      } else {
        scale = Math.max(canvas.width / rawPhotoW, canvas.height / rawPhotoH) * 0.92;
        w = rawPhotoW * scale;
        h = rawPhotoH * scale;
        x = (canvas.width - w) / 2;
        y = (canvas.height - h) / 2;
      }

      // Draw Photo
      if (currentFilter.duochrome) {
        const baseW = Math.min(rawPhotoW, Math.round(w));
        const baseH = Math.min(rawPhotoH, Math.round(h));
        const capScale = Math.min(1, 2200 / Math.max(1, baseW, baseH));
        const lutW = Math.max(1, Math.round(baseW * capScale));
        const lutH = Math.max(1, Math.round(baseH * capScale));
        const photoBuf = document.createElement('canvas');
        const pCtx = resetCanvas(photoBuf, lutW, lutH);
        if (pCtx) {
          pCtx.drawImage(photoImg, 0, 0, lutW, lutH);
          applyDuochromeToCanvas(photoBuf, currentFilter.duochrome, filterIntensity, {
            withOpticalSoftness: true,
          });
          ctx.drawImage(photoBuf, x, y, w, h);
        } else {
          ctx.drawImage(photoImg, x, y, w, h);
        }
      } else {
        ctx.save();
        if (filterStr !== 'none' && typeof (ctx as CanvasRenderingContext2D & { filter?: string }).filter === 'string') {
          ctx.filter = filterStr;
        }
        ctx.drawImage(photoImg, x, y, w, h);
        ctx.restore();
      }

      // Draw Noise
      if (currentFilter.overlayType === 'noise') {
        const nw = Math.max(1, Math.round(w));
        const nh = Math.max(1, Math.round(h));
        const noiseCanvas = document.createElement('canvas');
        const nCtx = resetCanvas(noiseCanvas, nw, nh);
        if (nCtx) {
          const idata = nCtx.createImageData(nw, nh);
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
      ctx.drawImage(frameImg, 0, 0, frameW, frameH);

      // Transparent output
      if (bgStyle === 'transparent') {
        const blob = await new Promise<Blob | null>((resolve) => {
          try {
            canvas.toBlob(resolve, 'image/png');
          } catch {
            resolve(null);
          }
        });
        return blob ? { blob, ext: 'png' } : null;
      }

      // Blurred background square output
      const finalCanvas = document.createElement('canvas');
      const finalCtx = resetCanvas(finalCanvas, OUTPUT_SIZE, OUTPUT_SIZE);
      if (!finalCtx) return null;

      // 1. Draw normalized blurred background (100% identical to LiveBlurBackground)
      const blurBuf = renderBlurredCoverBuffer(
        photoImg,
        OUTPUT_SIZE,
        OUTPUT_SIZE,
        blurAmount * POLAROID_BLUR_RATIO_PER_UNIT,
        {
          bufferMaxDim: 512,
          coverScale: 1.25,
          filterStr,
          darkenAlpha: 0.1,
          postDraw: currentFilter.duochrome
            ? (c) => applyDuochromeToCanvas(c, currentFilter.duochrome!, filterIntensity)
            : undefined,
        }
      );
      if (blurBuf) {
        finalCtx.drawImage(blurBuf, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      } else {
        finalCtx.fillStyle = '#000000';
        finalCtx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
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

      // 4. Draw Signature Text via shared helper (native font weight, baked pixel
      // alpha for iOS WebKit, optional synced background color + saturation).
      if (signatureText && signatureOpacity > 0) {
        await document.fonts.ready;
        renderSignatureLayer(finalCtx, OUTPUT_SIZE, blurBuf, {
          text: signatureText,
          size: signatureSize,
          font: signatureFont,
          color: signatureColor,
          opacity: signatureOpacity,
          syncColor: signatureSyncColor,
          saturation: signatureSaturation,
          offset: signatureOffset,
          scaleAmount,
          shadowOpacity,
        });
      }

      const blob = await new Promise<Blob | null>((resolve) => {
        try {
          finalCanvas.toBlob(resolve, 'image/jpeg', 0.98);
        } catch {
          resolve(null);
        }
      });
      return blob ? { blob, ext: 'jpg' } : null;
    } catch (e) {
      console.error("Generate Polaroid failed", e);
      return null;
    } finally {
      frameLoaded?.cleanup?.();
      photoLoaded?.cleanup?.();
    }
  };

  const handlePreview = async (e: React.MouseEvent, img: ImageItem) => {
      e.preventDefault();
      e.stopPropagation();

      const now = Date.now();
      if (now - lastClickTime.current < 350) return;
      lastClickTime.current = now;

      if (operationLock.current) return;
      operationLock.current = true;
      setNoticeMsg(null);
      setBusyAction({ id: img.id, type: 'preview' });
      setIsPreviewVisible(false);

      try {
          const result = await generatePolaroid(img, 'preview');
          if (result?.blob) {
              const url = URL.createObjectURL(result.blob);
              setPreviewImageSrc((prev) => {
                if (prev) URL.revokeObjectURL(prev);
                return url;
              });
          } else {
              setNoticeMsg('预览生成失败，请检查网络连接或稍后重试。');
          }
      } finally {
          operationLock.current = false;
          setBusyAction(null);
      }
  };

  const closePreview = () => {
      setIsPreviewVisible(false);
      setTimeout(() => {
          setPreviewImageSrc((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
      }, 300);
  };

  const handleDownload = async (e: React.MouseEvent, img: ImageItem) => {
      e.preventDefault();
      e.stopPropagation();

      const now = Date.now();
      if (now - lastClickTime.current < 350) return;
      lastClickTime.current = now;

      if (operationLock.current) return;
      operationLock.current = true;
      setNoticeMsg(null);
      setBusyAction({ id: img.id, type: 'download' });

      try {
          const result = await generatePolaroid(img, 'download');
          if (result?.blob) {
              const url = URL.createObjectURL(result.blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `polaroid_${img.id}.${result.ext}`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(url), 1000);
          } else {
              setNoticeMsg('生成图片失败，请检查网络或尝试减小图片尺寸后重试。');
          }
      } finally {
          operationLock.current = false;
          setBusyAction(null);
      }
  };

  const handleDownloadAll = async () => {
      if (isProcessing) return;

      const now = Date.now();
      if (now - lastClickTime.current < 350) return;
      lastClickTime.current = now;

      setNoticeMsg(null);
      setIsProcessing(true);
      try {
        if (window.JSZip) {
            const zip = new window.JSZip();
            let count = 0;
            for (const img of images) {
                const result = await generatePolaroid(img, 'download');
                if (result?.blob) {
                    zip.file(`polaroid_${img.originalFile.name.split('.')[0]}_${img.id.substring(0,4)}.${result.ext}`, result.blob);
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
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            } else {
                setNoticeMsg('生成失败：无法创建图片，请检查网络或重试。');
            }
        } else {
            setNoticeMsg('打包组件尚未加载完成，请稍后重试。');
        }
      } finally {
        setIsProcessing(false);
      }
  };

  const renderPolaroidCard = (img: ImageItem, isMobileSingle: boolean) => (
    <div
      key={img.id}
      id={isMobileSingle ? undefined : `pframe-card-${img.id}`}
      onClick={() => {
        setActiveImageId(img.id);
        if (isMobileSingle) {
          setMobileOverlayActive((prev) => !prev);
        }
      }}
      style={
        isMobileSingle
          ? {
              width:
                bgStyle === 'transparent'
                  ? 'min(calc(100cqw - 24px), calc((100cqh - 12px) * 3.5 / 4.2))'
                  : 'min(calc(100cqw - 24px), calc(100cqh - 12px))',
              aspectRatio: bgStyle === 'transparent' ? '3.5 / 4.2' : '1 / 1',
              boxShadow: '0 14px 40px -8px rgba(0, 0, 0, 0.35)',
            }
          : {
              contentVisibility: 'auto',
              containIntrinsicSize: '340px 410px',
            }
      }
      className={`group relative rounded-xl transition-[border-color,box-shadow,transform] duration-200 ${theme.cardBg} border ${
        !isMobileSingle && activeImage?.id === img.id
          ? isDark
            ? 'border-white/55 ring-1 ring-white/30'
            : 'border-black/45 ring-1 ring-black/20'
          : theme.border
      } overflow-hidden ${
        isMobileSingle
          ? 'shadow-2xl'
          : `shadow-lg hover:-translate-y-1 hover:shadow-xl ${
              bgStyle === 'transparent' ? 'aspect-[3.5/4.2]' : 'aspect-square'
            }`
      }`}
    >
      {/* CONTAINER FOR CONTENT */}
      <div className="absolute inset-0 w-full h-full overflow-hidden" style={{ containerType: 'size' }}>
        {/* BG Layer (Visible only in Blur Mode) */}
        {bgStyle === 'blur' && (
          <div className="absolute inset-0 z-0">
            <LiveBlurBackground
              src={img.thumbUrl || img.displayUrl || img.previewUrl}
              blurAmount={blurAmount}
              filter={activeFilter.getFilter(filterIntensity)}
              duochrome={activeFilter.duochrome}
              filterIntensity={filterIntensity}
            />
          </div>
        )}

        {/* Signature Preview Overlay (z-[15] matches export order above frame) */}
        <AnimatePresence initial={false}>
          {bgStyle === 'blur' && signatureText && (
            signatureSyncColor ? (
              <motion.div
                key={`synced-${signatureFont}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 pointer-events-none z-[15]"
              >
                <SyncedSignatureOverlay
                  src={img.thumbUrl || img.displayUrl || img.previewUrl}
                  blurAmount={blurAmount}
                  filter={activeFilter.getFilter(filterIntensity)}
                  duochrome={activeFilter.duochrome}
                  filterIntensity={filterIntensity}
                  text={signatureText}
                  size={signatureSize}
                  font={signatureFont}
                  color={signatureColor}
                  opacity={signatureOpacity}
                  saturation={signatureSaturation}
                  offset={signatureOffset}
                  scaleAmount={scaleAmount}
                  shadowOpacity={shadowOpacity}
                />
              </motion.div>
            ) : (
              <motion.div
                key="solid-sig"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="absolute bottom-0 left-0 w-full flex items-center justify-center pointer-events-none z-[15] px-4"
                style={{ height: `${(1 - scaleAmount) * 50}%` }}
              >
                <motion.span
                  key={signatureFont}
                  initial={{ opacity: 0.25 }}
                  animate={{ opacity: signatureOpacity }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="tracking-wide whitespace-nowrap transition-[color,transform,font-size,text-shadow] duration-200 ease-out"
                  style={{
                    fontFamily: signatureFont,
                    fontWeight: getSignatureFontWeight(signatureFont),
                    fontSize: `${(signatureSize / 4096) * 100}cqi`,
                    color: signatureColor,
                    textShadow: '0 4px 12px rgba(0,0,0,0.3)',
                    transform: `translate(${signatureOffset.x}cqi, ${signatureOffset.y}cqi)`,
                  }}
                >
                  {signatureText}
                </motion.span>
              </motion.div>
            )
          )}
        </AnimatePresence>

        {/* FOREGROUND COMPOSITE */}
        <div
          className={`absolute transition-all duration-300 ${
            bgStyle === 'transparent'
              ? 'inset-0 w-full h-full'
              : 'z-10 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 origin-center aspect-[3.5/4.2]'
          }`}
          style={
            bgStyle === 'blur'
              ? {
                  height: `${scaleAmount * 100}%`,
                  boxShadow: `${shadowOffset.x}px ${shadowOffset.y}px ${shadowBlur}px rgba(0,0,0,${shadowOpacity})`,
                }
              : {}
          }
        >
          {/* Layer 0: Image (Bottom, Filtered) */}
          <div
            className="absolute overflow-hidden z-0"
            style={
              img.croppedBlob
                ? {
                    width: '92%',
                    aspectRatio: '131/134',
                    left: '50%',
                    top: '43.5%',
                    transform: 'translate(-50%, -50%)',
                  }
                : {
                    width: '92%',
                    height: '92%',
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                  }
            }
          >
            {activeFilter.duochrome ? (
              <DuochromePhotoCanvas
                src={img.displayUrl || img.previewUrl}
                preset={activeFilter.duochrome}
                intensity={filterIntensity}
                maxDim={isMobileSingle ? 720 : 480}
              />
            ) : (
              <img
                src={img.displayUrl || img.previewUrl}
                alt="User Content"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover transition-[filter] duration-200"
                style={{ filter: activeFilter.getFilter(filterIntensity) }}
              />
            )}
            {activeFilter.overlayType === 'noise' && (
              <div
                className="absolute inset-0 pointer-events-none z-10 opacity-20 mix-blend-overlay"
                style={{
                  backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                  filter: 'contrast(120%) brightness(120%)',
                }}
              />
            )}
          </div>
          {/* Layer 1: Frame */}
          <img
            src={selectedFrame}
            alt="Frame"
            loading="lazy"
            decoding="async"
            crossOrigin={isRemoteImageUrl(selectedFrame) ? 'anonymous' : undefined}
            className="absolute inset-0 w-full h-full object-fill z-10 pointer-events-none"
          />
        </div>
      </div>

      {/* Mobile always-accessible corner action buttons when full overlay is collapsed */}
      {isMobileSingle && !mobileOverlayActive && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 z-20"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCroppingId(img.id);
            }}
            className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
            title="裁切 / 调整"
          >
            <Crop size={14} />
          </button>
          <button
            type="button"
            onClick={(e) => handlePreview(e, img)}
            disabled={busyAction?.id === img.id}
            className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 disabled:opacity-60 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
            title="预览大图"
          >
            {busyAction?.id === img.id && busyAction.type === 'preview' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Eye size={14} />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => handleDownload(e, img)}
            disabled={busyAction?.id === img.id}
            className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 disabled:opacity-60 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
            title="下载单张"
          >
            {busyAction?.id === img.id && busyAction.type === 'download' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              removeImage(img.id);
            }}
            className="p-2 bg-black/50 text-red-300 rounded-full hover:bg-red-500/70 hover:text-white transition-colors backdrop-blur-sm shadow-lg border border-white/10"
            title="删除"
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}

      {/* OVERLAY ACTIONS (desktop hover & mobile tap toggle) */}
      <div
        className={`absolute inset-0 bg-black/60 transition-opacity z-20 flex flex-col items-center justify-center gap-4 backdrop-blur-[2px] ${
          isMobileSingle
            ? mobileOverlayActive
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none'
            : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setCroppingId(img.id);
          }}
          className="px-5 py-2.5 rounded-full bg-white text-black font-bold text-sm hover:scale-105 transition-transform flex items-center gap-2 shadow-lg"
        >
          <Crop size={16} /> 裁切 / 调整
        </button>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={(e) => handlePreview(e, img)}
            disabled={busyAction?.id === img.id}
            className="p-3 rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-60 transition-colors border border-white/20"
            title="预览大图"
          >
            {busyAction?.id === img.id && busyAction.type === 'preview' ? (
              <Loader2 size={20} className="animate-spin" />
            ) : (
              <Eye size={20} />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => handleDownload(e, img)}
            disabled={busyAction?.id === img.id}
            className="p-3 rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-60 transition-colors border border-white/20"
            title="下载单张"
          >
            {busyAction?.id === img.id && busyAction.type === 'download' ? (
              <Loader2 size={20} className="animate-spin" />
            ) : (
              <Download size={20} />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              removeImage(img.id);
            }}
            className="p-3 rounded-full bg-red-500/20 text-red-400 hover:bg-red-500/40 transition-colors border border-red-500/30"
            title="删除"
          >
            <Trash2 size={20} />
          </button>
        </div>
      </div>

      {img.croppedBlob && (
        <div
          className={`absolute top-3 right-3 z-20 font-semibold text-[10px] px-2 py-0.5 rounded-full ${
            isDark ? 'bg-[#f4f4f5] text-[#141416]' : 'bg-[#141416] text-white'
          }`}
        >
          已裁切
        </div>
      )}
    </div>
  );

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}>
       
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
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                onLoad={() => setIsPreviewVisible(true)}
                className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm select-none [-webkit-user-drag:none] ${fullscreenContentAnimClass(isPreviewVisible)}`}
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

       {/* MAIN CONTENT (CalendarEditor-matched split: mobile preview top order-1, settings bottom h-[48%] order-2) */}
       <main className="relative z-10 flex flex-1 flex-col lg:flex-row min-h-0 w-full p-0 gap-0">
           <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileUpload} accept="image/*" />
           
           {/* LEFT SIDEBAR (Bottom h-[48%] on Mobile, Left Panel on Desktop) */}
           <aside 
             className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[48%] lg:h-full relative overflow-hidden rounded-none border-t lg:border-t-0 lg:border-r ${flatDividerClass(isDark)} z-10`}
             style={glassPanelStyle(isDark)}
           >
              {/* 背景模式切换固定在设置区顶部（移动端与桌面端一致） */}
              <div className={`p-2.5 sm:p-3 lg:px-6 lg:py-4 border-b ${theme.border} shrink-0`}>
                <LiquidSegmented
                  isDark={isDark}
                  fullWidth={true}
                  size="sm"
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
              </div>

              <div className="flex-1 overflow-y-auto no-scrollbar p-4 md:px-6 md:pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-6 space-y-5">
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

                  {/* 图片暂存区选择器（仅移动端设置区显示并默认收起；电脑端已移至预览区下方） */}
                  {images.length > 0 && (
                    <div className="lg:hidden">
                    <CollapsibleSection
                      title={`图片暂存区 · ${images.length}`}
                      isDark={isDark}
                      defaultOpen={false}
                      noDivider
                      contentClassName="pt-3 space-y-2.5"
                    >
                      <p className="text-[10px] opacity-55 leading-relaxed">
                        点击选中预览卡片，拖拽或点击上下箭头调整顺序
                      </p>
                      <div className="flex flex-col gap-1.5 max-h-[210px] overflow-y-auto no-scrollbar pr-0.5">
                        {images.map((img, idx) => (
                          <div
                            key={img.id}
                            draggable
                            onDragStart={(e) => {
                              setDragReorderIdx(idx);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (dragOverIdx !== idx) setDragOverIdx(idx);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (dragReorderIdx !== null && dragReorderIdx !== idx) {
                                reorderImages(dragReorderIdx, idx);
                              }
                              setDragReorderIdx(null);
                              setDragOverIdx(null);
                            }}
                            onDragEnd={() => {
                              setDragReorderIdx(null);
                              setDragOverIdx(null);
                            }}
                            onClick={() => setActiveImageId(img.id)}
                            className={`flex items-center p-1.5 rounded-[9px] transition-colors cursor-pointer group ${
                              dragOverIdx === idx && dragReorderIdx !== idx
                                ? isDark
                                  ? 'ring-1 ring-white/60 bg-white/[0.14]'
                                  : 'ring-1 ring-[#141416]/50 bg-black/[0.1]'
                                : activeImage?.id === img.id
                                  ? isDark
                                    ? 'bg-white/[0.12] text-white'
                                    : 'bg-black/[0.08] text-[#141416]'
                                  : `${theme.bgItem} opacity-85 hover:opacity-100`
                            }`}
                          >
                            <span className="p-1 opacity-40 group-hover:opacity-80 cursor-grab shrink-0" title="拖拽排序">
                              <GripVertical size={12} />
                            </span>
                            <span
                              className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-[5px] mr-2 shrink-0 ${
                                isDark ? 'bg-white/[0.07] text-white/65' : 'bg-black/[0.06] text-[#141416]/70'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                            <img
                              src={img.thumbUrl || img.displayUrl || img.previewUrl}
                              decoding="async"
                              className="w-9 h-9 rounded-lg object-cover bg-black/20 shrink-0"
                              alt={img.originalFile.name}
                            />
                            <div className="flex-1 min-w-0 ml-2">
                              <p className="text-xs font-medium truncate">{img.originalFile.name}</p>
                              <p className="text-[10px] opacity-55 font-mono">
                                {img.croppedBlob ? '已裁切' : '原图比例'}
                              </p>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  reorderImages(idx, idx - 1);
                                }}
                                className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-25 transition-opacity"
                                title="上移"
                              >
                                <ChevronUp size={12} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === images.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  reorderImages(idx, idx + 1);
                                }}
                                className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-25 transition-opacity"
                                title="下移"
                              >
                                <ChevronDown size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeImage(img.id);
                                }}
                                className="p-1 rounded-md hover:bg-red-500/20 text-red-400 opacity-70 hover:opacity-100 transition-all"
                                title="删除"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </CollapsibleSection>
                    </div>
                  )}

                  {/* 选择边框 */}
                  <CollapsibleSection
                    title="选择边框"
                    isDark={isDark}
                    noDivider={images.length === 0}
                    className={`lg:pt-4 lg:border-t ${flatDividerClass(isDark)}`}
                  >
                     <div className="grid grid-cols-4 gap-2">
                        {allFrames.map((frame, idx) => {
                           const isCustom = customFrames.includes(frame);
                           return (
                             <button 
                                key={idx} 
                                onClick={() => setSelectedFrame(frame)}
                                className={`aspect-[3.5/4.2] rounded-[8px] border-2 overflow-hidden transition-all duration-200 relative group/frame ${selectedFrame === frame ? (isDark ? 'border-[#f4f4f5]' : 'border-[#141416]') : 'border-transparent opacity-70 hover:opacity-100'}`}
                             >
                                <img src={frame} crossOrigin={isRemoteImageUrl(frame) ? 'anonymous' : undefined} alt={`Frame ${idx}`} className="w-full h-full object-cover" />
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
                           <span>{activeFilter.duochrome || activeFilter.id === 'bw' ? '单色对比度' : '滤镜强度'}</span>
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

                  {/* 背景与布局（仅模糊背景模式显示） */}
                  <AnimatePresence initial={false}>
                  {bgStyle === 'blur' && (
                    <motion.div
                      key="polaroid-blur-section"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <CollapsibleSection title="背景与布局" isDark={isDark} contentClassName="pt-3 space-y-4">
                        <div className="space-y-5">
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

                              <div className="space-y-2">
                                 <label className={`text-[11px] opacity-65 ${theme.textMain} block`}>字体样式</label>
                                 <GlassSelect
                                   value={signatureFont}
                                   options={FONTS.map(f => ({ value: f.value, label: f.name, fontFamily: f.value }))}
                                   onChange={(val) => setSignatureFont(val)}
                                   isDark={isDark}
                                   direction="down"
                                 />
                              </div>

                              <div className="space-y-3 pt-1">
                                  <div className="flex items-center justify-between py-0.5">
                                      <span className={`text-[11px] opacity-65 ${theme.textMain}`}>同步原图色彩</span>
                                      <GlassSwitch
                                        checked={signatureSyncColor}
                                        onChange={setSignatureSyncColor}
                                        isDark={isDark}
                                        ariaLabel="同步原图色彩"
                                      />
                                  </div>

                                  {/* Fixed-height slot prevents layout jump when toggling 同步原图色彩 */}
                                  <div className="h-9 flex flex-col justify-center overflow-hidden">
                                    <AnimatePresence mode="wait" initial={false}>
                                      {signatureSyncColor ? (
                                        <motion.div
                                          key="sig-saturation"
                                          initial={{ opacity: 0, y: 4 }}
                                          animate={{ opacity: 1, y: 0 }}
                                          exit={{ opacity: 0, y: -4 }}
                                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                                          className="h-9 flex flex-col justify-between py-0.5"
                                        >
                                          <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                                            <span>色彩饱和度</span>
                                            <span className="font-mono">{signatureSaturation.toFixed(2)}x</span>
                                          </div>
                                          <input
                                            type="range" min="0" max="2.5" step="0.05"
                                            value={signatureSaturation}
                                            onChange={(e) => setSignatureSaturation(parseFloat(e.target.value))}
                                            className={rangeCls}
                                          />
                                        </motion.div>
                                      ) : (
                                        <motion.div
                                          key="sig-color"
                                          initial={{ opacity: 0, y: 4 }}
                                          animate={{ opacity: 1, y: 0 }}
                                          exit={{ opacity: 0, y: -4 }}
                                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                                          className="h-9 flex items-center justify-between"
                                        >
                                          <div className="flex items-center gap-2 shrink-0">
                                            <GlassColorPicker
                                              value={signatureColor}
                                              onChange={setSignatureColor}
                                              isDark={isDark}
                                            />
                                            <span className="text-[11px] opacity-75 font-mono uppercase">{signatureColor}</span>
                                          </div>
                                        </motion.div>
                                      )}
                                    </AnimatePresence>
                                  </div>

                                  <div className="space-y-2">
                                    <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                                      <span>不透明度</span>
                                      <span className="font-mono">{Math.round(signatureOpacity * 100)}%</span>
                                    </div>
                                    <input 
                                      type="range" min="0" max="1" step="0.05" 
                                      value={signatureOpacity} 
                                      onChange={(e) => setSignatureOpacity(parseFloat(e.target.value))}
                                      className={rangeCls}
                                    />
                                  </div>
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
                                    <div className={`flex justify-between items-center text-[11px] opacity-65 ${theme.textMain}`}>
                                      <span>X 轴偏移</span>
                                      <div className="flex items-center gap-2">
                                        {(signatureOffset.x !== 0 || signatureOffset.y !== 0) && (
                                          <button
                                            type="button"
                                            onClick={() => setSignatureOffset({ x: 0, y: 0 })}
                                            className="text-[10px] opacity-75 hover:opacity-100 transition-opacity"
                                          >
                                            重置
                                          </button>
                                        )}
                                        <span className="font-mono">{signatureOffset.x}%</span>
                                      </div>
                                    </div>
                                    <input
                                      type="range" min="-50" max="50" step="1"
                                      value={signatureOffset.x}
                                      onChange={(e) => setSignatureOffset(prev => ({ ...prev, x: parseInt(e.target.value) }))}
                                      className={rangeCls}
                                    />
                                 </div>
                                 <div className="space-y-2">
                                    <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                                      <span>Y 轴偏移</span>
                                      <span className="font-mono">{signatureOffset.y}%</span>
                                    </div>
                                    <input
                                      type="range" min="-50" max="50" step="1"
                                      value={signatureOffset.y}
                                      onChange={(e) => setSignatureOffset(prev => ({ ...prev, y: parseInt(e.target.value) }))}
                                      className={rangeCls}
                                    />
                                 </div>
                              </div>
                           </div>
                        </div>
                      </CollapsibleSection>
                    </motion.div>
                  )}
                  </AnimatePresence>
              </div>
           </aside>

           {/* RIGHT AREA: PREVIEW (Top Single-Card + Collapsible Queue Overlay on Mobile, Multi-Card Grid on Desktop) */}
           <div className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative overflow-hidden rounded-none">
               {/* Preview frosted glass backdrop stops above open mobile queue so queue matches <aside> opacity/tint cleanly */}
               <div
                 aria-hidden="true"
                 className="absolute -top-14 inset-x-0 pointer-events-none z-0"
                 style={{
                   ...glassPreviewStyle(isDark),
                   bottom:
                     !isDesktopViewport && images.length > 0 && isMobileQueueOpen
                       ? `${mobileQueueCutPx}px`
                       : '0px',
                 }}
               />
               <div className="relative z-10 flex-1 min-h-0 flex flex-col lg:overflow-y-auto custom-scrollbar">
               {embedded && (
                 <div className="flex items-center justify-between px-3 pt-[calc(0.65rem+env(safe-area-inset-top,0px))] pb-1.5 lg:px-8 lg:pt-6 lg:pb-2 shrink-0">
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
               {noticeMsg && (
                 <div className={`mx-3 mb-2 lg:mx-8 lg:mt-4 lg:mb-0 px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-3 border shrink-0 ${isDark ? 'bg-red-500/15 border-red-400/30 text-red-200' : 'bg-red-500/10 border-red-500/25 text-red-700'}`}>
                   <span>{noticeMsg}</span>
                   <button
                     type="button"
                     onClick={() => setNoticeMsg(null)}
                     className="shrink-0 opacity-70 hover:opacity-100 transition-opacity"
                     aria-label="关闭提示"
                   >
                     <X size={14} />
                   </button>
                 </div>
               )}

               {images.length === 0 ? (
                 <div className={`flex-1 w-full flex flex-col items-center justify-center opacity-40 select-none min-h-[200px] px-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="flex flex-col items-center justify-center cursor-pointer pointer-events-auto"
                    >
                      <Layers size={58} strokeWidth={1} className="mb-3" />
                      <p className="text-base sm:text-lg font-light text-center">点击或上传图片开始制作</p>
                    </div>
                 </div>
               ) : (
                 <>
                   {/* Mobile Single-Card Preview — static bounds so toggling overlay queue never resizes preview */}
                   <div className="lg:hidden flex-1 w-full min-h-0 p-2 pt-0.5">
                     <div
                       className="w-full h-full flex items-center justify-center"
                       style={{ containerType: 'size' }}
                     >
                       <AnimatePresence mode="wait" initial={false}>
                         {activeImage && (
                           <motion.div
                             key={activeImage.id}
                             initial={{ opacity: 0, scale: 0.96 }}
                             animate={{ opacity: 1, scale: 1 }}
                             exit={{ opacity: 0, scale: 0.96 }}
                             transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                             className="flex items-center justify-center"
                           >
                             {renderPolaroidCard(activeImage, true)}
                           </motion.div>
                         )}
                       </AnimatePresence>
                     </div>
                   </div>

                   {/* Desktop Multi-Card Preview Grid */}
                   <div className="hidden lg:block flex-1 lg:px-8 lg:pt-4 lg:pb-8">
                     <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8 auto-rows-max pb-20">
                       <AnimatePresence initial={false} mode="popLayout">
                         {images.map((img) => (
                           <motion.div
                             key={img.id}
                             layout={images.length <= 24 ? 'position' : false}
                             initial={{ opacity: 0, scale: 0.94 }}
                             animate={{ opacity: 1, scale: 1 }}
                             exit={{ opacity: 0, scale: 0.88 }}
                             transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                           >
                             {renderPolaroidCard(img, false)}
                           </motion.div>
                         ))}
                       </AnimatePresence>
                     </div>
                   </div>
                 </>
               )}
               </div>

               {/* Desktop fixed bottom thumbnail strip (matches CalendarEditor) */}
               {images.length > 0 && (
                 <div className={`hidden lg:flex relative z-10 w-full pl-4 pr-3 py-2.5 border-t ${flatDividerClass(isDark)} items-center gap-0 shrink-0 overflow-hidden`}>
                   <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar pr-3">
                     <MotionReorderGroup
                       axis="x"
                       values={images.map((img) => img.id)}
                       onReorder={reorderImagesByIds}
                       className="flex items-center gap-2 list-none m-0 p-0"
                     >
                       {images.map((img, idx) => (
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
                             setActiveImageId(img.id);
                             document.getElementById(`pframe-card-${img.id}`)?.scrollIntoView({
                               behavior: 'smooth',
                               block: 'nearest',
                             });
                           }}
                           className={`group/thumb relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 cursor-grab active:cursor-grabbing select-none transition-colors ${
                             activeImage?.id === img.id
                               ? isDark
                                 ? 'border-white shadow-md'
                                 : 'border-[#141416] shadow-md'
                               : 'border-transparent opacity-70 hover:opacity-100'
                           }`}
                           title={`${img.originalFile.name}（可拖拽调换顺序）`}
                         >
                           <img
                             src={img.thumbUrl || img.displayUrl || img.previewUrl}
                             alt={img.originalFile.name}
                             loading="lazy"
                             decoding="async"
                             draggable={false}
                             className="w-full h-full object-cover pointer-events-none"
                           />
                           <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                             {idx + 1}
                           </span>
                           {img.croppedBlob && (
                             <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-black/65 text-white text-[8px] font-semibold font-mono leading-tight py-0.5 text-center truncate px-0.5">
                               已裁切
                             </span>
                           )}
                           <button
                             type="button"
                             onPointerDown={(e) => e.stopPropagation()}
                             onClick={(e) => {
                               e.stopPropagation();
                               removeImage(img.id);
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
                   <div className={`relative z-20 shrink-0 flex items-center gap-2 pl-2.5 border-l ${flatDividerClass(isDark)}`}>
                     <button
                       type="button"
                       onClick={() => fileInputRef.current?.click()}
                       className={`shrink-0 w-12 h-12 rounded-[8px] border border-dashed ${flatDividerClass(isDark)} ${theme.btnBg} flex items-center justify-center opacity-80 hover:opacity-100 transition-opacity`}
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
               )}

               {/* Mobile CalendarEditor-style collapsible horizontal thumbnail list (overlays preview) */}
               {images.length > 0 && (
                 <MobileDraggableQueue
                   items={images.map((img, idx) => ({
                     id: img.id,
                     thumbSrc: img.thumbUrl || img.displayUrl || img.previewUrl,
                     name: img.originalFile.name,
                     badgeText: String(idx + 1),
                     bottomLabel: img.croppedBlob ? '已裁切' : undefined,
                   }))}
                   activeId={activeImage?.id || null}
                   onSelect={(id) => {
                     setActiveImageId(id);
                     setMobileOverlayActive(false);
                   }}
                   onReorderIds={reorderImagesByIds}
                   onUploadClick={() => fileInputRef.current?.click()}
                   isOpen={isMobileQueueOpen}
                   onToggleOpen={setIsMobileQueueOpen}
                   onHeightChange={setMobileQueueCutPx}
                   isDark={isDark}
                   imageFit="cover"
                   panelStyle={glassPanelStyle(isDark)}
                 />
               )}
           </div>
       </main>
    </div>
  );
};

export default PolaroidFrameGenerator;
