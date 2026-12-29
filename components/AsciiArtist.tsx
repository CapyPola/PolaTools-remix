import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import {
  ArrowLeft,
  Upload,
  Download,
  Shuffle,
  RotateCcw,
  Undo2,
  Trash2,
  WandSparkles,
  Brush,
  Eraser,
  Maximize,
  X,
  Check,
  Terminal,
  FlipHorizontal2,
  Dices,
} from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassModalStyle,
  GLASS_FLOATING_BTN_CLASS,
  glassFullscreenBackdropStyle,
  FULLSCREEN_CLOSE_BTN_CLASS,
  fullscreenContentAnimClass,
  flatInputClass,
  flatSurfaceClass,
  flatSliderClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassSelect } from './GlassSelect';
import { GlassColorPicker } from './GlassColorPicker';
import { GlassSwitch } from './GlassSwitch';
import { CollapsibleSection } from './CollapsibleSection';

interface AsciiArtistProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

type AsciiTab = 'ascii' | 'error' | 'selection';
type DistributionMode = 'all' | 'shadows' | 'highlights' | 'edges' | 'random';
type SelectionMode = 'none' | 'magic' | 'brush';
type BrushMode = 'add' | 'remove';
type MaskTarget = 'both' | 'ascii' | 'glitch';

interface AsciiSettings {
  density: number;
  fontSize: number;
  charSet: string;
  invert: boolean;
  opacity: number;
  contrast: number;
  brightness: number;
  color: string;
  useImageColor: boolean;
  colorSaturation: number;
  colorOpacity: number;
  minBrightness: number;
  maxBrightness: number;
  showSource: boolean;
  bgOpacity: number;
  distribution: DistributionMode;
  activePreset: string | null;
  glow: number;
  glitchAmount: number;
  glitchSize: number;
  glitchSeed: number;
  glitchOpacity: number;
  glitchInvert: boolean;
  glitchOverlap: boolean;
  scanlines: number;
  grain: number;
  halftone: number;
  selectionMode: SelectionMode;
  selectionTolerance: number;
  brushSize: number;
  brushMode: BrushMode;
  maskInvert: boolean;
  maskTarget: MaskTarget;
  isMaskActive: boolean;
}

const DEFAULT_SETTINGS: AsciiSettings = {
  density: 7,
  fontSize: 8.5,
  charSet: ' .:-=+*#%@',
  invert: false,
  opacity: 1,
  contrast: 2.2,
  brightness: 1,
  color: '#ffffff',
  useImageColor: false,
  colorSaturation: 1,
  colorOpacity: 1,
  minBrightness: 0.7,
  maxBrightness: 0.84,
  showSource: true,
  bgOpacity: 1,
  distribution: 'highlights',
  activePreset: '经典',
  glow: 19,
  glitchAmount: 0,
  glitchSize: 40,
  glitchSeed: 1,
  glitchOpacity: 0.8,
  glitchInvert: false,
  glitchOverlap: false,
  scanlines: 0,
  grain: 0,
  halftone: 0,
  selectionMode: 'none',
  selectionTolerance: 30,
  brushSize: 20,
  brushMode: 'add',
  maskInvert: false,
  maskTarget: 'both',
  isMaskActive: false,
};

const CHAR_PRESETS = [
  { name: '经典', chars: ' .:-=+*#%@' },
  { name: '颗粒', chars: " .'`^" },
  { name: '十字', chars: '+xX' },
  { name: '二进制', chars: ' 01' },
  { name: '片假名', chars: 'アイウエオカキクケコサシスセソ' },
  { name: '希腊', chars: 'αβγδεζηθικλμνξοπρστυφχψω' },
  { name: '莫斯', chars: ' .-•' },
  { name: '代码', chars: ' {}[];()<>' },
  { name: '星芒', chars: '*+★☆' },
  { name: '像素', chars: ' ░▒▓█' },
  { name: '圆润', chars: ' .°oO@' },
  { name: '线条', chars: ' -/|\\' },
  { name: '数字', chars: ' 0123456789' },
  { name: '大写', chars: ' ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { name: '箭头', chars: ' ←↑→↓↔↕' },
  { name: '形状', chars: ' ■□▲△▼▽◆◇' },
  { name: '框架', chars: ' ┌┐└┘├┤┬┴┼' },
  { name: '和风', chars: 'のあいう' },
];

const DISTRIBUTION_OPTIONS: Array<{ value: DistributionMode; label: string; info: string }> = [
  { value: 'all', label: '全部', info: '全区域覆盖' },
  { value: 'shadows', label: '暗处多', info: '暗部区域增强' },
  { value: 'highlights', label: '亮处多', info: '高亮区域增强' },
  { value: 'edges', label: '只边缘', info: '轮廓提取模式' },
  { value: 'random', label: '随机', info: '概率随机模式' },
];

const TEXTURE_PRESETS: Array<{
  name: string;
  values: Pick<AsciiSettings, 'grain' | 'halftone' | 'scanlines'>;
}> = [
  { name: '报纸', values: { grain: 0.4, halftone: 0.6, scanlines: 0 } },
  { name: '显示器', values: { grain: 0.1, halftone: 0, scanlines: 0.8 } },
  { name: '胶片', values: { grain: 0.8, halftone: 0, scanlines: 0.1 } },
];

const DEFAULT_SAMPLE_IMAGE = 'https://bu.dusays.com/2026/03/04/69a7b945da8c0.jpg';

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  isDark: boolean;
  disabled?: boolean;
}> = ({ label, checked, onChange, isDark, disabled = false }) => (
  <div className={`flex items-center justify-between py-0.5 ${disabled ? 'opacity-40 pointer-events-none' : ''}`}>
    <span className={`text-xs font-medium ${isDark ? 'text-white/80' : 'text-[#141416]/85'}`}>{label}</span>
    <GlassSwitch checked={checked} onChange={onChange} isDark={isDark} disabled={disabled} ariaLabel={label} />
  </div>
);

const AsciiArtist: React.FC<AsciiArtistProps> = ({ onBack, isDark, embedded = false }) => {
  const [settings, setSettings] = useState<AsciiSettings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = useState<AsciiTab>('ascii');
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [maskVersion, setMaskVersion] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [exportPreviewUrl, setExportPreviewUrl] = useState<string | null>(null);
  const [isFullPreviewVisible, setIsFullPreviewVisible] = useState(false);
  const [brushCursor, setBrushCursor] = useState<{ x: number; y: number } | null>(null);
  const [diceSpinDeg, setDiceSpinDeg] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const sourceBufferRef = useRef<{ data: Uint8ClampedArray; width: number; height: number } | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskHistoryRef = useRef<ImageData[]>([]);
  const entryMaskSnapshotRef = useRef<ImageData | null>(null);
  const prevTabRef = useRef<AsciiTab>('ascii');
  const lastImageSrcRef = useRef<string>('');
  const isPaintingRef = useRef(false);
  const lastBrushPtRef = useRef<{ x: number; y: number } | null>(null);
  const drawnRectRef = useRef<{ x: number; y: number; w: number; h: number }>({ x: 0, y: 0, w: 0, h: 0 });
  const previewDrawWidthRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closePreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const brushRafRef = useRef(false);
  const pendingRandomTransitionRef = useRef(false);
  const randomFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Reusable scratch canvases for smooth real-time rendering
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tempMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const uiPanelStyle = glassPanelStyle(isDark);
  const theme = {
    bgItem: flatSurfaceClass(isDark),
    bgInput: flatInputClass(isDark),
    border: flatDividerClass(isDark),
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtnBg: flatPrimaryBtnClass(isDark),
    sliderCls: flatSliderClass(isDark),
  };

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (randomFadeTimerRef.current) clearTimeout(randomFadeTimerRef.current);
    };
  }, []);

  // Load default sample artwork on mount
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setImage(img);
    img.onerror = () => {
      // Silent fallback if external sample cannot load
    };
    img.src = DEFAULT_SAMPLE_IMAGE;
  }, []);

  const ensureCanvas = (
    ref: React.MutableRefObject<HTMLCanvasElement | null>,
    w: number,
    h: number
  ) => {
    if (!ref.current) ref.current = document.createElement('canvas');
    if (ref.current.width !== w || ref.current.height !== h) {
      ref.current.width = w;
      ref.current.height = h;
    }
    return ref.current;
  };

  const updateSetting = <K extends keyof AsciiSettings>(key: K, value: AsciiSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const patchSettings = (patch: Partial<AsciiSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const loadFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('请选择图片文件');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result;
      if (typeof result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        setImage(img);
        setSettings((prev) => ({ ...prev, isMaskActive: false }));
        showToast('已载入新图片');
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  };

  const renderAsciiFrame = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      img: HTMLImageElement,
      drawW: number,
      drawH: number,
      isExport: boolean,
      viewportW: number,
      viewportH: number,
      refDisplayWidth?: number,
      shiftY = 0
    ) => {
      if (drawW <= 0 || drawH <= 0) return;

      const scaleFactor = isExport && refDisplayWidth ? drawW / Math.max(1, refDisplayWidth) : 1;
      const cellSize = Math.max(1, settings.density * scaleFactor);
      const fontSizePx = Math.max(1, settings.fontSize * scaleFactor);
      const offsetX = (viewportW - drawW) / 2;
      const offsetY = (viewportH - drawH) / 2 + shiftY;
      const isEditingSelection = activeTab === 'selection' && !isExport;

      ctx.clearRect(0, 0, viewportW, viewportH);

      if (isExport) {
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, drawW, drawH);
      } else {
        // Blurred ambient backdrop covers full viewport cleanly with overscan so edges never clip or seam
        ctx.save();
        const coverScale = Math.max((viewportW + 96) / img.width, (viewportH + 96) / img.height);
        const bgW = img.width * coverScale;
        const bgH = img.height * coverScale;
        ctx.filter = 'blur(36px) brightness(0.6)';
        ctx.globalAlpha = Math.max(0.25, settings.bgOpacity * 0.75);
        ctx.drawImage(img, (viewportW - bgW) / 2, (viewportH - bgH) / 2, bgW, bgH);
        ctx.restore();

        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.save();
        ctx.shadowBlur = 42;
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, drawW, drawH);
        ctx.shadowBlur = 0;
        ctx.restore();
      }

      if (!isExport) {
        drawnRectRef.current = { x: offsetX, y: offsetY, w: drawW, h: drawH };
      }

      if (settings.showSource || isEditingSelection) {
        ctx.save();
        ctx.globalAlpha = isEditingSelection ? 0.92 : settings.bgOpacity;
        ctx.drawImage(img, 0, 0, drawW, drawH);
        ctx.restore();
      }

      const cols = Math.max(1, Math.floor(drawW / cellSize));
      const rows = Math.max(1, Math.floor(drawH / cellSize));
      const sampleCtx = ensureCanvas(sampleCanvasRef, cols, rows).getContext('2d', {
        willReadFrequently: true,
      });
      if (!sampleCtx) {
        ctx.restore();
        return;
      }
      sampleCtx.drawImage(img, 0, 0, cols, rows);
      const pixelData = sampleCtx.getImageData(0, 0, cols, rows).data;

      let maskData: Uint8ClampedArray | null = null;
      const maskActive = settings.isMaskActive;
      if (maskCanvasRef.current && (maskActive || activeTab === 'selection')) {
        const mCtx = ensureCanvas(maskSampleCanvasRef, cols, rows).getContext('2d', {
          willReadFrequently: true,
        });
        if (mCtx) {
          mCtx.clearRect(0, 0, cols, rows);
          mCtx.drawImage(maskCanvasRef.current, 0, 0, cols, rows);
          maskData = mCtx.getImageData(0, 0, cols, rows).data;
        }
      }

      const effectAlphaScale = isEditingSelection ? 0 : 1;
      const applyMaskToAscii =
        maskActive && (settings.maskTarget === 'both' || settings.maskTarget === 'ascii');
      const applyMaskToGlitch =
        maskActive && (settings.maskTarget === 'both' || settings.maskTarget === 'glitch');

      ctx.globalAlpha = settings.opacity * effectAlphaScale;
      ctx.font = `${fontSizePx}px ui-monospace, 'IBM Plex Mono', 'Courier Prime', monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const charSet = settings.charSet || ' ';
      const hideEffectsDuringBrush = isEditingSelection && isPaintingRef.current;

      // ASCII character matrix pass
      if (ctx.globalAlpha > 0.01 && !hideEffectsDuringBrush) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const px = c * cellSize;
            const py = r * cellSize;
            if (settings.distribution === 'random') {
              const rand = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
              if (rand - Math.floor(rand) > 0.5) continue;
            }
            const idx = (r * cols + c) * 4;
            if (applyMaskToAscii && maskData) {
              const inside = maskData[idx + 3] > 100;
              if (settings.maskInvert ? inside : !inside) continue;
            }
            const red = pixelData[idx];
            const green = pixelData[idx + 1];
            const blue = pixelData[idx + 2];
            let lum = (red * 0.299 + green * 0.587 + blue * 0.114) / 255;
            lum = Math.max(0, Math.min(1, (lum - 0.5) * settings.contrast + 0.5));

            if (settings.distribution === 'highlights' && lum < 0.3) continue;
            if (settings.distribution === 'shadows' && lum > 0.7) continue;
            if (settings.distribution === 'edges') {
              const nIdx = (r * cols + Math.min(cols - 1, c + 1)) * 4;
              const nLum =
                (pixelData[nIdx] * 0.299 + pixelData[nIdx + 1] * 0.587 + pixelData[nIdx + 2] * 0.114) /
                255;
              if (Math.abs(lum - nLum) < 0.1) continue;
            }
            if (lum < settings.minBrightness || lum > settings.maxBrightness) continue;

            let mapped =
              (lum - settings.minBrightness) /
              Math.max(0.01, settings.maxBrightness - settings.minBrightness);
            mapped = Math.max(0, Math.min(1, mapped));
            if (settings.invert) mapped = 1 - mapped;
            const charIdx = Math.min(Math.floor(mapped * (charSet.length - 1)), charSet.length - 1);
            const ch = charSet[charIdx];

            if (settings.glow > 0) {
              ctx.shadowBlur = settings.glow * scaleFactor;
              ctx.shadowColor = settings.useImageColor
                ? `rgba(${red}, ${green}, ${blue}, 0.8)`
                : settings.color;
            } else {
              ctx.shadowBlur = 0;
            }

            if (settings.useImageColor) {
              const gray = 0.299 * red + 0.587 * green + 0.114 * blue;
              const sat = settings.colorSaturation ?? 1;
              const sr = Math.max(0, Math.min(255, gray + sat * (red - gray)));
              const sg = Math.max(0, Math.min(255, gray + sat * (green - gray)));
              const sb = Math.max(0, Math.min(255, gray + sat * (blue - gray)));
              const boost = settings.showSource ? 1.3 : 1;
              ctx.fillStyle = `rgba(${Math.min(255, sr * boost)}, ${Math.min(255, sg * boost)}, ${Math.min(255, sb * boost)}, ${settings.colorOpacity ?? 1})`;
            } else {
              ctx.fillStyle = settings.color;
            }

            ctx.fillText(ch, px + cellSize / 2, py + cellSize / 2);
          }
        }
      }

      // Glitch displacement block pass
      if (
        settings.glitchAmount > 0 &&
        Math.max(0, settings.glitchOpacity * effectAlphaScale) > 0.01 &&
        !hideEffectsDuringBrush
      ) {
        const block = (settings.glitchSize || 40) * scaleFactor;
        const gCols = Math.ceil(drawW / block);
        const gRows = Math.ceil(drawH / block);
        const seed = settings.glitchSeed ?? 1;
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = settings.glitchOpacity * effectAlphaScale;
        ctx.filter = settings.glitchInvert ? 'invert(100%)' : 'none';
        const natW = img.naturalWidth || drawW;
        const natH = img.naturalHeight || drawH;
        const srcBlockW = Math.max(1, Math.floor((block / drawW) * natW));
        const srcBlockH = Math.max(1, Math.floor((block / drawH) * natH));
        const occupied = new Set<string>();

        for (let gy = 0; gy < gRows; gy++) {
          for (let gx = 0; gx < gCols; gx++) {
            const hash = Math.sin(gx * 12.9898 + gy * 78.233 + seed * 99.123) * 43758.5453;
            if (hash - Math.floor(hash) < settings.glitchAmount) {
              const bx = gx * block;
              const by = gy * block;
              if (applyMaskToGlitch && maskData) {
                const mc = Math.min(cols - 1, Math.max(0, Math.floor(((bx + block / 2) / drawW) * cols)));
                const mr = Math.min(rows - 1, Math.max(0, Math.floor(((by + block / 2) / drawH) * rows)));
                const inside = maskData[(mr * cols + mc) * 4 + 3] > 100;
                if (settings.maskInvert ? inside : !inside) continue;
              }
              const dispX = Math.sin(hash * 456.78) * (drawW * 0.15);
              const dispY = Math.cos(hash * 123.45) * (drawH * 0.08);
              const tx = settings.glitchOverlap ? bx + dispX : bx + Math.round(dispX / block) * block;
              const ty = settings.glitchOverlap ? by + dispY : by + Math.round(dispY / block) * block;
              if (!settings.glitchOverlap) {
                const key = `${Math.round(tx / block)},${Math.round(ty / block)}`;
                if (occupied.has(key)) continue;
                occupied.add(key);
              }
              const sxHash = (Math.sin(gx * 45.3 + gy * 112.5 + seed * 342) * 54321) % 1;
              const syHash = (Math.sin(gx * 78.8 + gy * 12.3 + seed * 567) * 98765) % 1;
              const sx = Math.abs(Math.floor(sxHash * (natW - srcBlockW)));
              const sy = Math.abs(Math.floor(syHash * (natH - srcBlockH)));
              ctx.drawImage(img, sx, sy, srcBlockW, srcBlockH, tx, ty, block, block);
            }
          }
        }
        ctx.restore();
      }

      // Halftone dots / organic stipple pass
      if (settings.halftone > 0 && effectAlphaScale > 0.01 && !hideEffectsDuringBrush) {
        const step = 6 * scaleFactor;
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = settings.halftone * 0.7 * effectAlphaScale;
        ctx.fillStyle = '#000000';
        const seed = settings.glitchSeed ?? 1;
        for (let y = step / 2; y < drawH; y += step) {
          for (let x = step / 2; x < drawW; x += step) {
            const wave = Math.sin(x * 0.5 + y * 0.5 + seed * 10);
            const jx = (Math.sin(x * 0.1 + seed * 5) * 0.5 + wave * 0.2) * scaleFactor;
            const jy = (Math.cos(y * 0.1 + seed * 5) * 0.5 + wave * 0.2) * scaleFactor;
            const sx = Math.floor((x / drawW) * cols);
            const sy = Math.floor((y / drawH) * rows);
            const pIdx = (sy * cols + sx) * 4;
            const lum =
              pIdx < pixelData.length
                ? (pixelData[pIdx] * 0.299 + pixelData[pIdx + 1] * 0.587 + pixelData[pIdx + 2] * 0.114) /
                  255
                : 0.5;
            const radius = (step / 1.6) * Math.max(0, 1.15 - lum) * (1 + wave * 0.05);
            if (radius > 0.4) {
              ctx.beginPath();
              if (settings.halftone > 0.6) {
                for (let k = 0; k <= 5; k++) {
                  const a = (k / 5) * Math.PI * 2;
                  const rVar = radius * (1 + Math.sin(a * 3 + x) * 0.1);
                  const px = x + jx + Math.cos(a) * rVar;
                  const py = y + jy + Math.sin(a) * rVar;
                  if (k === 0) ctx.moveTo(px, py);
                  else ctx.lineTo(px, py);
                }
              } else {
                ctx.arc(x + jx, y + jy, radius, 0, Math.PI * 2);
              }
              ctx.fill();
            }
          }
        }
        ctx.restore();
      }

      // Print grain & paper fiber scratches
      if (settings.grain > 0 && effectAlphaScale > 0.01 && !hideEffectsDuringBrush) {
        const seed = settings.glitchSeed ?? 1;
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = settings.grain * 0.25 * effectAlphaScale;
        const densityMul = 0.1 + settings.grain * 0.4;
        const dot = 1.2 * scaleFactor;
        const count = Math.floor(8000 * (drawW / 800) * densityMul);
        for (let i = 0; i < count; i++) {
          const h = Math.sin(i * 12.98 + seed * 78.2) * 43758;
          const gx = Math.abs(h % 1) * drawW;
          const gy = Math.abs((h * 1.23) % 1) * drawH;
          ctx.fillStyle = h % 1 > 0.5 ? '#ffffff' : '#000000';
          ctx.fillRect(gx, gy, dot, dot);
          if (settings.grain > 0.5 && i % 100 === 0) {
            const len = (5 + Math.random() * 15) * scaleFactor;
            const ang = Math.random() * Math.PI * 2;
            ctx.beginPath();
            ctx.strokeStyle =
              Math.random() > 0.5 ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.2)';
            ctx.lineWidth = 0.5 * scaleFactor;
            ctx.moveTo(gx, gy);
            ctx.lineTo(gx + Math.cos(ang) * len, gy + Math.sin(ang) * len);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // CRT scanlines & subtle vignette
      if (settings.scanlines > 0 && effectAlphaScale > 0.01 && !hideEffectsDuringBrush) {
        ctx.save();
        ctx.shadowBlur = 0;
        const baseAlpha = settings.scanlines * 0.5 * effectAlphaScale;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.2 * scaleFactor;
        for (let y = 0; y < drawH; y += 3 * scaleFactor) {
          const mod = 1 + Math.sin(y * 0.1 + (settings.glitchSeed ?? 0) * 10) * 0.1;
          ctx.globalAlpha = Math.max(0, Math.min(1, baseAlpha * mod));
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(drawW, y);
          ctx.stroke();
        }
        if (settings.scanlines > 0.3) {
          const grad = ctx.createRadialGradient(
            drawW / 2,
            drawH / 2,
            drawW / 4,
            drawW / 2,
            drawH / 2,
            drawW
          );
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, `rgba(0,0,0,${settings.scanlines * 0.3 * effectAlphaScale})`);
          ctx.globalAlpha = 1;
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, drawW, drawH);
        }
        ctx.restore();
      }

      // Selection mask visual overlay when editing on Selection tab
      if (activeTab === 'selection' && !isExport) {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';
        ctx.filter = 'none';
        if (maskCanvasRef.current) {
          const ovW = Math.max(1, Math.round(drawW));
          const ovH = Math.max(1, Math.round(drawH));
          const ov = ensureCanvas(overlayCanvasRef, ovW, ovH);
          const ovCtx = ov.getContext('2d');
          const tmp = ensureCanvas(tempMaskCanvasRef, ovW, ovH);
          const tmpCtx = tmp.getContext('2d');
          if (ovCtx && tmpCtx) {
            tmpCtx.globalCompositeOperation = 'source-over';
            tmpCtx.globalAlpha = 1;
            tmpCtx.clearRect(0, 0, ovW, ovH);
            tmpCtx.drawImage(maskCanvasRef.current, 0, 0, ovW, ovH);
            if (settings.maskInvert) {
              tmpCtx.save();
              tmpCtx.globalCompositeOperation = 'source-out';
              tmpCtx.fillStyle = '#ffffff';
              tmpCtx.fillRect(0, 0, ovW, ovH);
              tmpCtx.restore();
            }
            ovCtx.globalCompositeOperation = 'source-over';
            ovCtx.globalAlpha = 1;
            ovCtx.clearRect(0, 0, ovW, ovH);
            ovCtx.drawImage(tmp, 0, 0);
            ovCtx.globalCompositeOperation = 'source-in';
            ovCtx.fillStyle = 'rgba(0, 243, 255, 0.28)';
            ovCtx.fillRect(0, 0, ovW, ovH);
            ctx.save();
            ctx.globalAlpha = 1;
            ctx.shadowBlur = 0;
            ctx.drawImage(ov, 0, 0, drawW, drawH);
            ctx.restore();

            // Glowing selection outline
            ovCtx.globalCompositeOperation = 'source-over';
            ovCtx.globalAlpha = 1;
            ovCtx.clearRect(0, 0, ovW, ovH);
            const r = 1.5;
            ovCtx.drawImage(tmp, -r, 0);
            ovCtx.drawImage(tmp, r, 0);
            ovCtx.drawImage(tmp, 0, -r);
            ovCtx.drawImage(tmp, 0, r);
            ovCtx.drawImage(tmp, -r, -r);
            ovCtx.drawImage(tmp, r, r);
            ovCtx.drawImage(tmp, r, -r);
            ovCtx.drawImage(tmp, -r, r);
            ovCtx.globalCompositeOperation = 'source-in';
            ovCtx.fillStyle = '#00f3ff';
            ovCtx.fillRect(0, 0, ovW, ovH);
            ovCtx.globalCompositeOperation = 'destination-out';
            ovCtx.drawImage(tmp, 0, 0);
            ctx.save();
            ctx.shadowColor = '#00f3ff';
            ctx.shadowBlur = 10;
            ctx.globalAlpha = 1;
            ctx.drawImage(ov, 0, 0, drawW, drawH);
            ctx.restore();

            ovCtx.globalCompositeOperation = 'source-over';
            ovCtx.globalAlpha = 1;
            tmpCtx.globalCompositeOperation = 'source-over';
            tmpCtx.globalAlpha = 1;
          }
        }
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, drawW, drawH);
        ctx.restore();
      }

      ctx.restore();
    },
    [settings, activeTab]
  );

  const drawPreview = useCallback(() => {
    const canvas = canvasRef.current;
    const container = previewContainerRef.current;
    if (!image || !canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = container.getBoundingClientRect();
    const cw = Math.max(1, Math.floor(rect.width));
    const ch = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const padX = cw < 640 ? 12 : 28;
    const satPx =
      typeof window !== 'undefined'
        ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0
        : 0;
    const padTop = (cw < 640 ? 54 : 60) + (cw < 1024 ? satPx : 0);
    const padBottom = cw < 640 ? 16 : 24;
    const availW = Math.max(1, cw - padX * 2);
    const availH = Math.max(1, ch - padTop - padBottom);
    const natW = image.naturalWidth || image.width;
    const natH = image.naturalHeight || image.height;
    const fit = Math.min(availW / natW, availH / natH);
    const drawW = natW * fit;
    const drawH = natH * fit;
    previewDrawWidthRef.current = drawW;
    // Offset only the artwork vertically below the floating toolbar while keeping backdrop full-bleed
    const shiftY = (padTop - padBottom) / 2;
    renderAsciiFrame(ctx, image, drawW, drawH, false, cw, ch, undefined, shiftY);
    ctx.restore();
  }, [image, renderAsciiFrame]);

  // Initialize pixel cache & empty mask whenever source image changes
  useEffect(() => {
    if (!image) return;
    if (image.src !== lastImageSrcRef.current) {
      const natW = image.naturalWidth || image.width;
      const natH = image.naturalHeight || image.height;
      const maxDim = 1200;
      let w = natW;
      let h = natH;
      if (w > maxDim || h > maxDim) {
        const s = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * s);
        h = Math.round(h * s);
      }
      sourceBufferRef.current = null;
      try {
        const cacheCanvas = document.createElement('canvas');
        cacheCanvas.width = w;
        cacheCanvas.height = h;
        const cCtx = cacheCanvas.getContext('2d', { willReadFrequently: true });
        if (cCtx) {
          cCtx.drawImage(image, 0, 0, w, h);
          const id = cCtx.getImageData(0, 0, w, h);
          sourceBufferRef.current = { data: id.data, width: id.width, height: id.height };
        }
      } catch {
        // Remote image without CORS pixel read access; brush selection still works cleanly
        sourceBufferRef.current = null;
      }
      const mCanvas = document.createElement('canvas');
      mCanvas.width = w;
      mCanvas.height = h;
      maskCanvasRef.current = mCanvas;
      maskHistoryRef.current = [];
      entryMaskSnapshotRef.current = null;
      lastImageSrcRef.current = image.src;
    }
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      drawPreview();

      if (pendingRandomTransitionRef.current && transitionCanvasRef.current) {
        pendingRandomTransitionRef.current = false;
        const tCanvas = transitionCanvasRef.current;
        if (randomFadeTimerRef.current) clearTimeout(randomFadeTimerRef.current);
        requestAnimationFrame(() => {
          tCanvas.style.transition = 'opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)';
          tCanvas.style.opacity = '0';
        });
        randomFadeTimerRef.current = setTimeout(() => {
          tCanvas.style.display = 'none';
          randomFadeTimerRef.current = null;
        }, 235);
      }
    });
  }, [image, settings, activeTab, maskVersion, drawPreview]);

  // Keep canvas sized cleanly on container resize
  useLayoutEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => drawPreview());
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawPreview]);

  const pushMaskSnapshot = () => {
    if (!maskCanvasRef.current) return;
    const ctx = maskCanvasRef.current.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height);
    maskHistoryRef.current.push(snap);
    if (maskHistoryRef.current.length > 12) maskHistoryRef.current.shift();
  };

  const applyMagicWand = (mx: number, my: number) => {
    if (!maskCanvasRef.current) return;
    if (!sourceBufferRef.current) {
      showToast('当前示例图受跨域限制，请上传本地图片使用魔棒或改用画笔');
      return;
    }
    pushMaskSnapshot();
    const { data, width, height } = sourceBufferRef.current;
    const tol = settings.selectionTolerance * 1.8;
    const mCtx = maskCanvasRef.current.getContext('2d', { willReadFrequently: true });
    if (!mCtx) return;
    const maskImg = mCtx.getImageData(0, 0, width, height);
    const md = maskImg.data;
    const visited = new Uint8Array(width * height);
    const sx = Math.max(0, Math.min(width - 1, Math.floor(mx)));
    const sy = Math.max(0, Math.min(height - 1, Math.floor(my)));
    const startIdx = sy * width + sx;
    const baseOff = startIdx * 4;
    const tr = data[baseOff];
    const tg = data[baseOff + 1];
    const tb = data[baseOff + 2];
    const stack: number[] = [startIdx];
    const isErase = settings.brushMode === 'remove';

    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited[cur]) continue;
      visited[cur] = 1;
      const off = cur * 4;
      const dr = tr - data[off];
      const dg = tg - data[off + 1];
      const db = tb - data[off + 2];
      if (Math.sqrt(dr * dr + dg * dg + db * db) <= tol) {
        if (isErase) {
          md[off] = 0;
          md[off + 1] = 0;
          md[off + 2] = 0;
          md[off + 3] = 0;
        } else {
          md[off] = 255;
          md[off + 1] = 255;
          md[off + 2] = 255;
          md[off + 3] = 255;
        }
        const cx = cur % width;
        const cy = Math.floor(cur / width);
        if (cx > 0) stack.push(cur - 1);
        if (cx < width - 1) stack.push(cur + 1);
        if (cy > 0) stack.push(cur - width);
        if (cy < height - 1) stack.push(cur + width);
      }
    }
    mCtx.putImageData(maskImg, 0, 0);
  };

  const paintBrushAt = (mx: number, my: number) => {
    if (!maskCanvasRef.current) return;
    const mCtx = maskCanvasRef.current.getContext('2d');
    if (!mCtx) return;
    const ratio = maskCanvasRef.current.width / Math.max(1, drawnRectRef.current.w);
    const r = settings.brushSize * ratio;
    mCtx.save();
    if (settings.brushMode === 'remove') mCtx.globalCompositeOperation = 'destination-out';
    mCtx.fillStyle = '#ffffff';
    mCtx.strokeStyle = '#ffffff';
    mCtx.lineCap = 'round';
    mCtx.lineJoin = 'round';
    mCtx.lineWidth = r;
    const prev = lastBrushPtRef.current;
    if (prev && (prev.x !== mx || prev.y !== my)) {
      mCtx.beginPath();
      mCtx.moveTo(prev.x, prev.y);
      mCtx.lineTo(mx, my);
      mCtx.stroke();
    } else {
      mCtx.beginPath();
      mCtx.arc(mx, my, r / 2, 0, Math.PI * 2);
      mCtx.fill();
    }
    mCtx.restore();
    lastBrushPtRef.current = { x: mx, y: my };
  };

  const getMaskPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const mask = maskCanvasRef.current;
    if (!canvas || !mask) return null;
    const rect = canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const { x, y, w, h } = drawnRectRef.current;
    if (w <= 0 || h <= 0) return null;
    const mx = ((lx - x) / w) * mask.width;
    const my = ((ly - y) / h) * mask.height;
    return { mx, my, inside: mx >= 0 && mx < mask.width && my >= 0 && my < mask.height };
  };

  const scheduleBrushRedraw = () => {
    if (brushRafRef.current) return;
    brushRafRef.current = true;
    requestAnimationFrame(() => {
      drawPreview();
      brushRafRef.current = false;
    });
  };

  const handleCanvasPointerDown = (clientX: number, clientY: number) => {
    if (activeTab !== 'selection' || settings.selectionMode === 'none') return;
    const pt = getMaskPoint(clientX, clientY);
    if (!pt || !pt.inside) return;
    if (settings.selectionMode === 'magic') {
      applyMagicWand(pt.mx, pt.my);
      setMaskVersion((v) => v + 1);
    } else if (settings.selectionMode === 'brush') {
      pushMaskSnapshot();
      isPaintingRef.current = true;
      lastBrushPtRef.current = { x: pt.mx, y: pt.my };
      paintBrushAt(pt.mx, pt.my);
      scheduleBrushRedraw();
    }
  };

  const handleCanvasPointerMove = (clientX: number, clientY: number) => {
    if (!isPaintingRef.current || settings.selectionMode !== 'brush') return;
    const pt = getMaskPoint(clientX, clientY);
    if (!pt) return;
    paintBrushAt(pt.mx, pt.my);
    scheduleBrushRedraw();
  };

  const handleCanvasPointerUp = () => {
    if (isPaintingRef.current) {
      isPaintingRef.current = false;
      lastBrushPtRef.current = null;
      setMaskVersion((v) => v + 1);
    }
  };

  const handleUndoSelection = () => {
    if (!maskCanvasRef.current || maskHistoryRef.current.length === 0) return;
    const ctx = maskCanvasRef.current.getContext('2d');
    const prev = maskHistoryRef.current.pop();
    if (ctx && prev) {
      ctx.putImageData(prev, 0, 0);
      setMaskVersion((v) => v + 1);
      showToast('已撤销上一步选区操作');
    }
  };

  const handleClearSelection = () => {
    if (!maskCanvasRef.current) return;
    pushMaskSnapshot();
    const ctx = maskCanvasRef.current.getContext('2d');
    ctx?.clearRect(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height);
    setMaskVersion((v) => v + 1);
    showToast('已清除选区');
  };

  const handleInvertSelection = () => {
    if (!maskCanvasRef.current) return;
    pushMaskSnapshot();
    const ctx = maskCanvasRef.current.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.globalCompositeOperation = 'xor';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height);
      ctx.restore();
      setMaskVersion((v) => v + 1);
      showToast('已反选当前区域');
    }
  };

  const isSelectionEmpty = () => {
    if (!maskCanvasRef.current) return true;
    const ctx = maskCanvasRef.current.getContext('2d', { willReadFrequently: true });
    if (!ctx) return true;
    const data = ctx.getImageData(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 10) return false;
    }
    return true;
  };

  const handleTabChange = (nextTab: AsciiTab) => {
    if (nextTab === activeTab) return;
    if (nextTab === 'selection') {
      prevTabRef.current = activeTab;
      if (maskCanvasRef.current) {
        const ctx = maskCanvasRef.current.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          entryMaskSnapshotRef.current = ctx.getImageData(
            0,
            0,
            maskCanvasRef.current.width,
            maskCanvasRef.current.height
          );
        }
      }
      if (settings.selectionMode === 'none') {
        updateSetting('selectionMode', 'brush');
      }
    }
    setActiveTab(nextTab);
    if (nextTab !== 'selection') {
      setBrushCursor(null);
    }
  };

  const handleCancelSelection = () => {
    if (maskCanvasRef.current && entryMaskSnapshotRef.current) {
      const ctx = maskCanvasRef.current.getContext('2d');
      ctx?.putImageData(entryMaskSnapshotRef.current, 0, 0);
      setMaskVersion((v) => v + 1);
    }
    setBrushCursor(null);
    setActiveTab(prevTabRef.current || 'ascii');
    showToast('已取消本次选区修改');
  };

  const handleApplySelection = () => {
    const empty = isSelectionEmpty();
    setSettings((prev) => ({ ...prev, isMaskActive: !empty }));
    setBrushCursor(null);
    setActiveTab(prevTabRef.current || 'ascii');
    showToast(empty ? '当前无选区，已关闭蒙版' : '已应用选区蒙版');
  };

  const handleRandomize = () => {
    setDiceSpinDeg((d) => d + 180);
    const canvas = canvasRef.current;
    const tCanvas = transitionCanvasRef.current;
    if (canvas && tCanvas && canvas.width > 0 && canvas.height > 0) {
      if (randomFadeTimerRef.current) {
        clearTimeout(randomFadeTimerRef.current);
        randomFadeTimerRef.current = null;
      }
      const prevAlpha =
        tCanvas.style.display === 'block'
          ? Math.max(0, Math.min(1, parseFloat(window.getComputedStyle(tCanvas).opacity || '0')))
          : 0;
      const tCtx = tCanvas.getContext('2d');
      if (tCtx) {
        let midSnap: HTMLCanvasElement | null = null;
        if (prevAlpha > 0.02 && tCanvas.width === canvas.width && tCanvas.height === canvas.height) {
          midSnap = ensureCanvas(overlayCanvasRef, canvas.width, canvas.height);
          const midCtx = midSnap.getContext('2d');
          if (midCtx) {
            midCtx.setTransform(1, 0, 0, 1, 0, 0);
            midCtx.clearRect(0, 0, canvas.width, canvas.height);
            midCtx.globalAlpha = 1;
            midCtx.drawImage(canvas, 0, 0);
            midCtx.globalAlpha = prevAlpha;
            midCtx.drawImage(tCanvas, 0, 0);
          }
        }
        tCanvas.width = canvas.width;
        tCanvas.height = canvas.height;
        tCanvas.style.width = canvas.style.width;
        tCanvas.style.height = canvas.style.height;
        tCtx.setTransform(1, 0, 0, 1, 0, 0);
        tCtx.clearRect(0, 0, tCanvas.width, tCanvas.height);
        tCtx.globalAlpha = 1;
        tCtx.drawImage(midSnap || canvas, 0, 0);
        tCanvas.style.transition = 'none';
        tCanvas.style.opacity = '1';
        tCanvas.style.display = 'block';
        tCanvas.getBoundingClientRect();
        pendingRandomTransitionRef.current = true;
      }
    }

    if (activeTab === 'error') {
      patchSettings({
        glitchAmount: Math.round((0.1 + Math.random() * 0.6) * 100) / 100,
        glitchSize: Math.round(10 + Math.random() * 100),
        glitchOpacity: Math.round((0.3 + Math.random() * 0.7) * 100) / 100,
        glitchInvert: Math.random() > 0.5,
        glitchOverlap: Math.random() > 0.5,
        glitchSeed: Math.random(),
      });
      showToast('已随机生成故障参数');
    } else {
      const minB = Math.random() * 0.5;
      const maxB = minB + Math.random() * (1 - minB);
      const distList: DistributionMode[] = ['all', 'shadows', 'highlights', 'edges', 'random'];
      const preset = CHAR_PRESETS[Math.floor(Math.random() * CHAR_PRESETS.length)];
      const op = Math.random() > 0.3 ? 0.8 + Math.random() * 0.2 : 0.4 + Math.random() * 0.6;
      patchSettings({
        density: Math.round((5 + Math.random() * 25) * 10) / 10,
        fontSize: Math.round((6 + Math.random() * 30) * 10) / 10,
        charSet: preset.chars,
        activePreset: preset.name,
        minBrightness: Math.round(minB * 1000) / 1000,
        maxBrightness: Math.round(maxB * 1000) / 1000,
        distribution: distList[Math.floor(Math.random() * distList.length)],
        glow: Math.round(Math.random() * 10 * 2) / 2,
        invert: Math.random() > 0.5,
        contrast: Math.round((0.5 + Math.random() * 2) * 100) / 100,
        opacity: Math.round(op * 1000) / 1000,
        bgOpacity: Math.round(op * 1000) / 1000,
        useImageColor: Math.random() > 0.6,
        colorOpacity: Math.round((0.5 + Math.random() * 0.5) * 100) / 100,
        colorSaturation: Math.round((0.5 + Math.random() * 1.5) * 100) / 100,
      });
      showToast(`已随机切换风格 · ${preset.name}`);
    }
  };

  const handleReset = () => {
    setSettings({ ...DEFAULT_SETTINGS });
    showToast('已重置为默认参数');
  };

  const buildExportDataUrl = (mime: 'image/jpeg' | 'image/png' = 'image/jpeg') => {
    if (!image) return null;
    const natW = image.naturalWidth || image.width;
    const natH = image.naturalHeight || image.height;
    const out = document.createElement('canvas');
    out.width = natW;
    out.height = natH;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    const refW = previewDrawWidthRef.current || natW;
    renderAsciiFrame(ctx, image, natW, natH, true, natW, natH, refW);
    return {
      canvas: out,
      url: out.toDataURL(mime, mime === 'image/jpeg' ? 0.92 : 1),
    };
  };

  const handleDownload = () => {
    const res = buildExportDataUrl('image/jpeg');
    if (!res) {
      showToast('请先上传图片');
      return;
    }
    const link = document.createElement('a');
    link.download = `ascii-artwork-${Date.now()}.jpg`;
    link.href = res.url;
    link.click();
    showToast('已导出高清 ASCII 作品');
  };

  const handleOpenFullPreview = () => {
    const res = buildExportDataUrl('image/jpeg');
    if (!res) return;
    if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
    setExportPreviewUrl(res.url);
    requestAnimationFrame(() => setIsFullPreviewVisible(true));
  };

  const handleCloseFullPreview = () => {
    setIsFullPreviewVisible(false);
    if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
    closePreviewTimerRef.current = setTimeout(() => {
      setExportPreviewUrl(null);
    }, 300);
  };

  const handlePresetChange = (val: string) => {
    if (!val) {
      patchSettings({ activePreset: null });
      return;
    }
    const found = CHAR_PRESETS.find((p) => p.name === val);
    if (found) {
      patchSettings({ activePreset: found.name, charSet: found.chars });
    }
  };

  return (
    <div className="h-screen w-full overflow-hidden flex flex-col relative bg-transparent">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Toast */}
      {toastMsg && (
        <div
          className={`fixed top-5 left-1/2 -translate-x-1/2 z-[130] px-4 py-2 rounded-full text-xs font-medium shadow-lg backdrop-blur-md pointer-events-none ${
            isDark
              ? 'bg-white text-[#141416]'
              : 'bg-[#141416] text-white'
          }`}
        >
          {toastMsg}
        </div>
      )}

      {/* Fullscreen Preview Modal (unified frosted glass + PolaroidFrameGenerator animation) */}
      {exportPreviewUrl && (
        <div
          data-mobile-ignore-scroll="true"
          style={glassFullscreenBackdropStyle(isDark)}
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${
            isFullPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onClick={handleCloseFullPreview}
        >
          <button
            type="button"
            onClick={handleCloseFullPreview}
            className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
            aria-label="关闭全屏预览"
          >
            <X size={24} />
          </button>
          <img
            src={exportPreviewUrl}
            alt="ASCII Art 全屏预览"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onLoad={() => setIsFullPreviewVisible(true)}
            onClick={(e) => e.stopPropagation()}
            className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm select-none [-webkit-user-drag:none] ${fullscreenContentAnimClass(isFullPreviewVisible)}`}
          />
        </div>
      )}

      {/* Standalone header only when not embedded in App shell */}
      {!embedded && (
        <header
          className={`h-14 px-4 flex items-center justify-between border-b ${theme.border} shrink-0 z-20`}
          style={uiPanelStyle}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className={`h-8 w-8 rounded-[8px] flex items-center justify-center ${theme.btnBg}`}
            >
              <ArrowLeft size={15} />
            </button>
            <Terminal size={16} />
            <span className={`text-sm font-semibold ${theme.textHighlight}`}>ASCII艺术家</span>
          </div>
        </header>
      )}

      {/* MAIN TWO-PANE WORKSPACE */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 w-full relative">
        {/* LEFT SETTINGS PANEL */}
        <aside
          className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[48%] lg:h-full relative overflow-hidden rounded-none lg:border-r border-t lg:border-t-0 ${theme.border}`}
          style={uiPanelStyle}
        >
          {/* Mode Tabs */}
          <div className={`p-3 border-b ${theme.border} shrink-0`}>
            <LiquidSegmented
              value={activeTab}
              onChange={(val) => handleTabChange(val as AsciiTab)}
              isDark={isDark}
              size="xs"
              options={[
                { value: 'ascii', label: 'ASCII' },
                { value: 'error', label: '故障与质感' },
                { value: 'selection', label: '选区设置' },
              ]}
            />
          </div>

          {/* Scrollable Settings */}
          <div className="flex-1 overflow-y-auto no-scrollbar p-4 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:p-5 lg:pb-5 space-y-4">
            {activeTab === 'ascii' && (
              <>
                <CollapsibleSection title="字符库" isDark={isDark} noDivider defaultOpen>
                  <div className="space-y-1.5">
                    <label className={`text-[11px] font-medium ${theme.textMuted}`}>字符预设</label>
                    <GlassSelect
                      value={settings.activePreset || ''}
                      onChange={handlePresetChange}
                      isDark={isDark}
                      placeholder="自定义字符"
                      options={[
                        { value: '', label: '自定义字符' },
                        ...CHAR_PRESETS.map((p) => ({
                          value: p.name,
                          label: p.name,
                          desc: p.chars.slice(0, 8),
                        })),
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className={`text-[11px] font-medium ${theme.textMuted}`}>自定义字符集</label>
                      <span className={`text-[10px] font-mono ${theme.textMuted}`}>
                        {settings.charSet.length} 字符
                      </span>
                    </div>
                    <input
                      type="text"
                      value={settings.charSet}
                      onChange={(e) =>
                        patchSettings({ charSet: e.target.value, activePreset: null })
                      }
                      placeholder="由暗到亮输入字符..."
                      className={`w-full h-9 px-3 rounded-[10px] text-xs font-mono ${theme.bgInput}`}
                    />
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title="画质采样" isDark={isDark} defaultOpen>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>渲染密度</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {settings.density.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={50}
                      step={0.1}
                      value={settings.density}
                      onChange={(e) => updateSetting('density', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>字体字号</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {settings.fontSize.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={120}
                      step={0.1}
                      value={settings.fontSize}
                      onChange={(e) => updateSetting('fontSize', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title="视觉样式" isDark={isDark} defaultOpen>
                  <div className="space-y-1.5">
                    <span className={`text-[11px] ${theme.textMuted}`}>字符分布模式</span>
                    <div className="grid grid-cols-5 gap-1">
                      {DISTRIBUTION_OPTIONS.map((opt) => {
                        const active = settings.distribution === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updateSetting('distribution', opt.value)}
                            title={opt.info}
                            className={`h-8 rounded-[8px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                              active
                                ? isDark
                                  ? 'bg-[#f4f4f5] text-[#141416]'
                                  : 'bg-[#141416] text-white'
                                : theme.btnBg
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>辉光强度</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {settings.glow.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      step={0.5}
                      value={settings.glow}
                      onChange={(e) => updateSetting('glow', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <ToggleRow
                    label="反转明暗映射"
                    checked={settings.invert}
                    onChange={(v) => updateSetting('invert', v)}
                    isDark={isDark}
                  />
                </CollapsibleSection>

                <CollapsibleSection title="亮度细节解析" isDark={isDark} defaultOpen>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>最小亮度阈值</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.minBrightness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.001}
                      value={settings.minBrightness}
                      onChange={(e) => updateSetting('minBrightness', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>最大亮度阈值</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.maxBrightness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.001}
                      value={settings.maxBrightness}
                      onChange={(e) => updateSetting('maxBrightness', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>高光映射强度</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {settings.contrast.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.01}
                      max={10}
                      step={0.01}
                      value={settings.contrast}
                      onChange={(e) => updateSetting('contrast', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>图层显示强度</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.001}
                      value={settings.opacity}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        patchSettings({ opacity: val, bgOpacity: val });
                      }}
                      className={theme.sliderCls}
                    />
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title="原图与色彩" isDark={isDark} defaultOpen>
                  <ToggleRow
                    label="图层原图"
                    checked={settings.showSource}
                    onChange={(v) => updateSetting('showSource', v)}
                    isDark={isDark}
                  />
                  <div className={`space-y-1.5 ${settings.showSource ? '' : 'opacity-40 pointer-events-none'}`}>
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>图层显现强度</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.bgOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.001}
                      disabled={!settings.showSource}
                      value={settings.bgOpacity}
                      onChange={(e) => updateSetting('bgOpacity', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>

                  <ToggleRow
                    label="同步原图色彩"
                    checked={settings.useImageColor}
                    onChange={(v) => updateSetting('useImageColor', v)}
                    isDark={isDark}
                  />

                  {settings.useImageColor ? (
                    <div className="space-y-3 pt-1">
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center">
                          <span className={`text-[11px] ${theme.textMuted}`}>彩色透明度</span>
                          <span className={`text-[11px] font-mono ${theme.textMain}`}>
                            {Math.round(settings.colorOpacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={settings.colorOpacity}
                          onChange={(e) => updateSetting('colorOpacity', parseFloat(e.target.value))}
                          className={theme.sliderCls}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center">
                          <span className={`text-[11px] ${theme.textMuted}`}>色彩饱和度</span>
                          <span className={`text-[11px] font-mono ${theme.textMain}`}>
                            {settings.colorSaturation.toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={2}
                          step={0.01}
                          value={settings.colorSaturation}
                          onChange={(e) => updateSetting('colorSaturation', parseFloat(e.target.value))}
                          className={theme.sliderCls}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      <span className={`text-[11px] ${theme.textMuted}`}>单色渲染叠加</span>
                      <div className="flex items-center gap-2">
                        <GlassColorPicker
                          value={settings.color}
                          onChange={(hex) => updateSetting('color', hex)}
                          isDark={isDark}
                          title="选择字符颜色"
                        />
                        <input
                          type="text"
                          value={settings.color}
                          onChange={(e) => updateSetting('color', e.target.value)}
                          className={`flex-1 h-9 px-3 rounded-[10px] text-xs font-mono ${theme.bgInput}`}
                        />
                      </div>
                    </div>
                  )}
                </CollapsibleSection>
              </>
            )}

            {activeTab === 'error' && (
              <>
                <CollapsibleSection title="故障特效" isDark={isDark} noDivider defaultOpen>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>故障频率</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.glitchAmount * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={settings.glitchAmount}
                      onChange={(e) => updateSetting('glitchAmount', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>色块大小</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.glitchSize)}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={200}
                      step={1}
                      value={settings.glitchSize}
                      onChange={(e) => updateSetting('glitchSize', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>故障透明度</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.glitchOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={settings.glitchOpacity}
                      onChange={(e) => updateSetting('glitchOpacity', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <ToggleRow
                    label="色块颜色反转"
                    checked={settings.glitchInvert}
                    onChange={(v) => updateSetting('glitchInvert', v)}
                    isDark={isDark}
                  />
                  <ToggleRow
                    label="允许色块重叠"
                    checked={settings.glitchOverlap}
                    onChange={(v) => updateSetting('glitchOverlap', v)}
                    isDark={isDark}
                  />
                  <button
                    type="button"
                    onClick={() => updateSetting('glitchSeed', Math.random())}
                    className={`w-full h-9 rounded-[10px] text-xs font-medium inline-flex items-center justify-center gap-1.5 ${theme.btnBg}`}
                  >
                    <Shuffle size={13} />
                    随机位置生成
                  </button>
                </CollapsibleSection>

                <CollapsibleSection title="质感与屏幕" isDark={isDark} defaultOpen>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>屏幕扫描线</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.scanlines * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={settings.scanlines}
                      onChange={(e) => updateSetting('scanlines', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>印刷颗粒</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.grain * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={settings.grain}
                      onChange={(e) => updateSetting('grain', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>半色调网点</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.halftone * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={settings.halftone}
                      onChange={(e) => updateSetting('halftone', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <span className={`text-[11px] ${theme.textMuted}`}>印刷纹理预设</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {TEXTURE_PRESETS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => patchSettings(preset.values)}
                          className={`h-8 rounded-[8px] text-xs font-medium ${theme.btnBg}`}
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </CollapsibleSection>
              </>
            )}

            {activeTab === 'selection' && (
              <>
                <CollapsibleSection title="选区工具" isDark={isDark} noDivider defaultOpen>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateSetting(
                          'selectionMode',
                          settings.selectionMode === 'magic' ? 'none' : 'magic'
                        )
                      }
                      className={`h-12 rounded-[10px] text-xs font-medium flex flex-col items-center justify-center gap-1 transition-colors ${
                        settings.selectionMode === 'magic'
                          ? theme.primaryBtnBg
                          : theme.btnBg
                      }`}
                    >
                      <WandSparkles size={15} />
                      <span>魔棒</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSetting(
                          'selectionMode',
                          settings.selectionMode === 'brush' ? 'none' : 'brush'
                        )
                      }
                      className={`h-12 rounded-[10px] text-xs font-medium flex flex-col items-center justify-center gap-1 transition-colors ${
                        settings.selectionMode === 'brush'
                          ? theme.primaryBtnBg
                          : theme.btnBg
                      }`}
                    >
                      <Brush size={15} />
                      <span>画笔</span>
                    </button>
                  </div>

                  <div className={`space-y-1.5 pt-1 ${settings.selectionMode !== 'magic' ? 'opacity-35 pointer-events-none' : ''}`}>
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>魔棒容差</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {Math.round(settings.selectionTolerance)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={100}
                      step={1}
                      value={settings.selectionTolerance}
                      onChange={(e) => updateSetting('selectionTolerance', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>

                  <div className={`space-y-2 pt-1 ${settings.selectionMode !== 'brush' ? 'opacity-35 pointer-events-none' : ''}`}>
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <span className={`text-[11px] ${theme.textMuted}`}>画笔大小</span>
                        <span className={`text-[11px] font-mono ${theme.textMain}`}>
                          {Math.round(settings.brushSize)}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={100}
                        step={1}
                        value={settings.brushSize}
                        onChange={(e) => updateSetting('brushSize', parseFloat(e.target.value))}
                        className={theme.sliderCls}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateSetting('brushMode', 'add')}
                        className={`h-8 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1 ${
                          settings.brushMode === 'add' ? theme.primaryBtnBg : theme.btnBg
                        }`}
                      >
                        <Brush size={12} />
                        添加选区
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSetting('brushMode', 'remove')}
                        className={`h-8 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1 ${
                          settings.brushMode === 'remove' ? theme.primaryBtnBg : theme.btnBg
                        }`}
                      >
                        <Eraser size={12} />
                        擦除选区
                      </button>
                    </div>
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title="作用范围" isDark={isDark} defaultOpen>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { value: 'both', label: '全部' },
                      { value: 'ascii', label: 'ASCII' },
                      { value: 'glitch', label: '故障' },
                    ] as const).map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => updateSetting('maskTarget', item.value)}
                        className={`h-8 rounded-[8px] text-xs font-medium ${
                          settings.maskTarget === item.value ? theme.primaryBtnBg : theme.btnBg
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <ToggleRow
                    label="开启选区反向"
                    checked={settings.maskInvert}
                    onChange={(v) => updateSetting('maskInvert', v)}
                    isDark={isDark}
                  />
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={handleUndoSelection}
                      className={`h-8 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <Undo2 size={12} />
                      撤销
                    </button>
                    <button
                      type="button"
                      onClick={handleInvertSelection}
                      className={`h-8 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <FlipHorizontal2 size={12} />
                      反选
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className={`h-8 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <Trash2 size={12} />
                      清除
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleCancelSelection}
                      className={`h-9 rounded-[10px] text-xs font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <X size={13} />
                      取消修改
                    </button>
                    <button
                      type="button"
                      onClick={handleApplySelection}
                      className={`h-9 rounded-[10px] text-xs font-medium inline-flex items-center justify-center gap-1.5 ${theme.primaryBtnBg}`}
                    >
                      <Check size={14} />
                      应用选区
                    </button>
                  </div>
                </CollapsibleSection>
              </>
            )}
          </div>
        </aside>

        {/* RIGHT PREVIEW WORKSPACE */}
        <main
          className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative isolate overflow-hidden"
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDraggingFile) setIsDraggingFile(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setIsDraggingFile(false);
          }}
          onDrop={handleDrop}
        >
          {/* Separate backdrop layer extending past top edge so blur never darkens at y=0 */}
          <div
            aria-hidden="true"
            className="absolute -top-14 bottom-0 inset-x-0 pointer-events-none z-0 overflow-hidden"
            style={glassPreviewStyle(isDark)}
          />
          {/* Transparent Floating Top Action Bar with Unified h-8 Frosted Glass Buttons */}
          <div className="pointer-events-none absolute top-0 inset-x-0 flex items-center justify-between px-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] pb-2.5 lg:px-5 lg:py-3.5 gap-1.5 z-30 bg-transparent border-0">
            <div className="pointer-events-auto flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`h-8 px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${GLASS_FLOATING_BTN_CLASS(isDark)} ${theme.textMain}`}
                title="上传或替换图片"
              >
                <Upload size={13} />
                <span>{image ? '替换图片' : '上传图片'}</span>
              </button>
              <button
                type="button"
                onClick={handleRandomize}
                className={`h-8 w-8 sm:w-auto sm:px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap ${GLASS_FLOATING_BTN_CLASS(isDark)} ${theme.textMain}`}
                title="随机参数"
                aria-label="随机参数"
              >
                <Dices
                  size={14}
                  style={{
                    transform: `rotate(${diceSpinDeg}deg)`,
                    transition: 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
                <span className="hidden sm:inline">随机</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className={`h-8 w-8 sm:w-auto sm:px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap ${GLASS_FLOATING_BTN_CLASS(isDark)} ${theme.textMain}`}
                title="重置参数"
                aria-label="重置参数"
              >
                <RotateCcw size={13} />
                <span className="hidden sm:inline">重置</span>
              </button>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={!image}
                onClick={handleOpenFullPreview}
                className={`h-8 w-8 sm:w-auto sm:px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap ${GLASS_FLOATING_BTN_CLASS(isDark)} ${theme.textMain}`}
                title="全屏预览"
                aria-label="全屏预览"
              >
                <Maximize size={13} />
                <span className="hidden sm:inline">预览</span>
              </button>
              <button
                type="button"
                disabled={!image}
                onClick={handleDownload}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap ${theme.primaryBtnBg}`}
              >
                <Download size={13} />
                <span>导出</span>
              </button>
            </div>
          </div>

          {/* Interactive Full-Bleed Preview Canvas Stage */}
          <div
            ref={previewContainerRef}
            className="flex-1 w-full h-full min-h-0 relative z-10 flex items-center justify-center overflow-hidden"
          >
            {image ? (
              <>
                <canvas
                  ref={canvasRef}
                  className={`block ${
                    activeTab === 'selection' && settings.selectionMode === 'brush'
                      ? 'cursor-none touch-none'
                      : activeTab === 'selection' && settings.selectionMode === 'magic'
                        ? 'cursor-crosshair touch-none'
                        : 'cursor-default'
                  }`}
                  onPointerDown={(e) => {
                    if (activeTab !== 'selection' || settings.selectionMode === 'none') return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const rect = e.currentTarget.getBoundingClientRect();
                    setBrushCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });
                    handleCanvasPointerDown(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (activeTab === 'selection' && settings.selectionMode === 'brush') {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setBrushCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });
                    }
                    if (isPaintingRef.current) {
                      e.preventDefault();
                      handleCanvasPointerMove(e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    handleCanvasPointerUp();
                  }}
                  onPointerCancel={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    handleCanvasPointerUp();
                  }}
                  onPointerLeave={() => {
                    if (!isPaintingRef.current) setBrushCursor(null);
                  }}
                />
                <canvas
                  ref={transitionCanvasRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 m-auto z-[15]"
                  style={{ display: 'none', opacity: 0 }}
                />
              </>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`w-[calc(100%-32px)] max-w-md py-12 px-6 rounded-2xl border border-dashed flex flex-col items-center justify-center gap-3 transition-colors ${theme.border} ${theme.bgItem}`}
              >
                <div className={`p-3.5 rounded-full ${theme.btnBg}`}>
                  <Upload size={24} />
                </div>
                <div className="text-center space-y-1">
                  <p className={`text-sm font-semibold ${theme.textHighlight}`}>
                    <span className="lg:hidden">点击上传图片</span>
                    <span className="hidden lg:inline">点击或拖拽上传图片</span>
                  </p>
                  <p className={`text-xs ${theme.textMuted}`}>支持 JPG、PNG、WebP 格式</p>
                </div>
              </button>
            )}

            {/* Live Cyan Brush Ring Cursor */}
            {activeTab === 'selection' && settings.selectionMode === 'brush' && brushCursor && image && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute rounded-full border-2 border-[#00e5ff] z-20"
                style={{
                  width: Math.max(6, settings.brushSize),
                  height: Math.max(6, settings.brushSize),
                  left: brushCursor.x,
                  top: brushCursor.y,
                  transform: 'translate(-50%, -50%)',
                  boxShadow: '0 0 8px rgba(0, 229, 255, 0.75)',
                }}
              />
            )}

            {/* Drag-over highlight */}
            {isDraggingFile && (
              <div className="absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-white/70 bg-black/45 backdrop-blur-sm flex items-center justify-center pointer-events-none">
                <p className="text-sm font-semibold text-white">松开鼠标即可载入图片</p>
              </div>
            )}

            {/* Selection mode subtle hint pill */}
            {activeTab === 'selection' && image && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] text-white/90 pointer-events-none whitespace-nowrap">
                {settings.selectionMode === 'magic'
                  ? `点击画面区域${settings.brushMode === 'remove' ? '移除' : '执行'}魔棒选区`
                  : settings.selectionMode === 'brush'
                    ? settings.brushMode === 'add'
                      ? '拖动涂抹添加选区'
                      : '拖动涂抹擦除选区'
                    : '请在设置区选择魔棒或画笔工具'}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default AsciiArtist;
