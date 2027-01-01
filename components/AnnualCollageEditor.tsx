import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion, Reorder } from 'framer-motion';
import {
  ArrowLeft,
  Upload,
  Download,
  Trash2,
  Eye,
  X,
  Loader2,
  LayoutGrid,
  RefreshCw,
  Shuffle,
  Crop,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Link2,
} from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
  glassFloatingBtnStyle,
  glassFullscreenBackdropStyle,
  FULLSCREEN_CLOSE_BTN_CLASS,
  fullscreenContentAnimClass,
  flatSurfaceClass,
  flatSliderClass,
  flatInputClass,
  flatColorSwatchClass,
  flatColorInputClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
  MOBILE_DOCK_SAFE_PB,
} from '../utils/glassTheme';
import { CollapsibleSection } from './CollapsibleSection';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassSwitch } from './GlassSwitch';
import { MobileDraggableQueue, QUEUE_REORDER_SPRING } from './MobileDraggableQueue';
import { CollagePhotoCropModal } from './CollagePhotoCropModal';
import {
  COLLAGE_TILE_ASPECTS,
  CollageFitMode,
  CollageGridConfig,
  CollagePhotoAsset,
  CollageTileAspectId,
  DEFAULT_GRID_CONFIG,
  GRADIENT_PRESETS,
  GradientPresetId,
  PhotoCropState,
  analyzePhotoColor,
  computeGradientPreviewPixels,
  computeOutputDimensions,
  createPreviewCanvas,
  downloadBlobFile,
  drawCollageToCanvas,
  exportCollageJpg,
  exportCollagePng,
  formatBytes,
  getGradientPreset,
  loadImageElementFromUrl,
  optimizeCollagePlacement,
  suggestAutoGrid,
  suggestFullGrid,
  supportsWorkerImageImport,
  terminateActiveOptimizationWorker,
} from '../utils/annualCollageEngine';
import type {
  ImportWorkerRequest,
  ImportWorkerResponse,
} from '../utils/annualCollageImportWorker';
import {
  LATEST_GRADIENT_CODE_KEY,
  SharedGradientSpec,
  SharedGradientType,
  decodeGradientCode,
  encodeGradientCode,
} from '../utils/gradientCodeCodec';

const MotionReorderGroup = Reorder.Group as unknown as React.ComponentType<any>;
const MotionReorderItem = Reorder.Item as unknown as React.ComponentType<any>;

interface AnnualCollageEditorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

interface CollageQueueItem extends CollagePhotoAsset {
  name: string;
  sourceUrl: string;
  thumbUrl: string;
}

type GridPresetMode = 'full' | '20x20' | 'auto' | 'custom';
type ExportFormat = 'png' | 'jpg';

const DEFAULT_CUSTOM_GRADIENT: SharedGradientSpec = {
  type: 'linear',
  angle: 90,
  stops: [
    { id: 'cg_1', color: '#ff5f6d', offset: 0 },
    { id: 'cg_2', color: '#ffc371', offset: 50 },
    { id: 'cg_3', color: '#47cacc', offset: 100 },
  ],
};

const makeId = () => `ac_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const createMiniThumbUrlFromCanvas = (
  sourceCanvas: HTMLCanvasElement,
  maxDim = 140,
  fallbackSrc = ''
): string => {
  const w = sourceCanvas.width || 1;
  const h = sourceCanvas.height || 1;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d');
  if (!ctx) return fallbackSrc;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(sourceCanvas, 0, 0, c.width, c.height);
  try {
    return c.toDataURL('image/jpeg', 0.78);
  } catch {
    return fallbackSrc;
  }
};

const disposeQueueItem = (it: CollageQueueItem): void => {
  if (it.previewBitmap) {
    try {
      it.previewBitmap.close();
    } catch {
      // ignore
    }
  }
  if (it.sourceUrl.startsWith('blob:')) URL.revokeObjectURL(it.sourceUrl);
  if (it.thumbUrl.startsWith('blob:')) URL.revokeObjectURL(it.thumbUrl);
};

const BG_SWATCH_PRESETS = [
  { label: '纯白', value: '#ffffff' },
  { label: '暖白', value: '#f6f4ef' },
  { label: '浅灰', value: '#e8e8ec' },
  { label: '纯黑', value: '#0d0d10' },
];

// Cached data URLs for the 9 square gradient preset thumbnails (generated from the real CIELAB field)
const presetPreviewUrlCache = new Map<GradientPresetId, string>();
function getPresetPreviewUrl(id: GradientPresetId): string {
  const cached = presetPreviewUrlCache.get(id);
  if (cached) return cached;
  const size = 44;
  const pixels = computeGradientPreviewPixels(size, size, {
    ...DEFAULT_GRID_CONFIG,
    gradientPreset: id,
  });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const imgData = new ImageData(new Uint8ClampedArray(pixels), size, size);
    ctx.putImageData(imgData, 0, 0);
  }
  const url = canvas.toDataURL('image/png');
  presetPreviewUrlCache.set(id, url);
  return url;
}

const LiveGradientPreview: React.FC<{
  cfg: CollageGridConfig;
  isDark: boolean;
}> = React.memo(({ cfg, isDark }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const preset = getGradientPreset(cfg.gradientPreset);
  const isCustom = cfg.gradientPreset === 'custom' && Boolean(cfg.customGradient);
  const customTypeLabel =
    cfg.customGradient?.type === 'radial'
      ? '径向'
      : cfg.customGradient?.type === 'conic'
        ? '色轮'
        : '线性';
  const customKey = isCustom ? encodeGradientCode(cfg.customGradient!) : '';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Defer pixel computation one frame so mode/preset button springs launch with zero jank
    const raf = requestAnimationFrame(() => {
      const w = 88;
      const h = 48;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const pixels = computeGradientPreviewPixels(w, h, cfg);
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
    });
    return () => cancelAnimationFrame(raf);
  }, [
    cfg.gradientPreset,
    cfg.hueWeight,
    cfg.toneWeight,
    cfg.hueOffsetDeg,
    cfg.invertLightness,
    customKey,
  ]);

  return (
    <div
      className={`relative w-full h-16 rounded-[10px] overflow-hidden ${
        isDark
          ? 'shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]'
          : 'shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]'
      }`}
    >
      <canvas ref={canvasRef} className="w-full h-full block object-cover" />
      <div className="pointer-events-none absolute top-1.5 left-2 px-1.5 py-0.5 rounded-[5px] bg-black/40 backdrop-blur-sm text-white/95 text-[10px] font-medium leading-none">
        {isCustom ? `${customTypeLabel} · 自定义` : `${preset.modeLabel} · ${preset.label}`}
      </div>
      <div className="pointer-events-none absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded-[5px] bg-black/40 backdrop-blur-sm text-white/90 text-[9px] font-mono leading-none">
        偏移 {cfg.hueOffsetDeg}°
      </div>
    </div>
  );
});
LiveGradientPreview.displayName = 'LiveGradientPreview';

/**
 * Isolated GPU-composited progress indicator (zero React re-renders per animation frame,
 * zero glow/shadow on text, buttery 60fps scaleX interpolation).
 */
const SmoothCollageProgress: React.FC<{
  label: string;
  targetPct: number;
  isDark: boolean;
}> = ({ label, targetPct, isDark }) => {
  const barRef = useRef<HTMLDivElement>(null);
  const pctTextRef = useRef<HTMLSpanElement>(null);
  const curPctRef = useRef(0);
  const targetPctRef = useRef(targetPct);
  targetPctRef.current = Math.max(0, Math.min(100, targetPct));

  useEffect(() => {
    let rafId = 0;
    const step = () => {
      const target = targetPctRef.current;
      const cur = curPctRef.current;
      const diff = target - cur;
      const next = Math.abs(diff) < 0.08 ? target : cur + diff * 0.14;
      curPctRef.current = next;

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${Math.max(0.03, Math.min(1, next / 100))})`;
      }
      if (pctTextRef.current) {
        pctTextRef.current.textContent = `${Math.round(next)}%`;
      }

      if (Math.abs(target - next) >= 0.08) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = 0;
      }
    };
    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [targetPct]);

  return (
    <div className="flex flex-col items-center justify-center gap-2.5 select-none bg-transparent">
      <span
        className={`text-xs font-medium tracking-wide tabular-nums ${
          isDark ? 'text-white/90' : 'text-[#141416]'
        }`}
      >
        {label} · <span ref={pctTextRef}>0%</span>
      </span>
      <div
        className={`w-32 sm:w-40 h-1.5 rounded-full overflow-hidden shrink-0 ${
          isDark ? 'bg-white/25' : 'bg-black/20'
        }`}
      >
        <div
          ref={barRef}
          className={`h-full w-full rounded-full origin-left will-change-transform ${
            isDark ? 'bg-white' : 'bg-[#141416]'
          }`}
          style={{ transform: 'scaleX(0.03)' }}
        />
      </div>
    </div>
  );
};

const AnnualCollageEditor: React.FC<AnnualCollageEditorProps> = ({
  onBack,
  isDark,
  embedded = false,
}) => {
  // ---- Photo queue ----
  const [items, setItems] = useState<CollageQueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isMobileQueueOpen, setIsMobileQueueOpen] = useState(true);
  const [mobileQueueCutPx, setMobileQueueCutPx] = useState(0);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  // ---- Grid & optimization settings ----
  const [gridPreset, setGridPreset] = useState<GridPresetMode>('full');
  const [cols, setCols] = useState<number>(DEFAULT_GRID_CONFIG.cols);
  const [rows, setRows] = useState<number>(DEFAULT_GRID_CONFIG.rows);
  const [tileAspectId, setTileAspectId] = useState<CollageTileAspectId>('1:1');
  const [fitMode, setFitMode] = useState<CollageFitMode>('cover');
  const [gradientPreset, setGradientPreset] = useState<GradientPresetId>(
    DEFAULT_GRID_CONFIG.gradientPreset
  );
  const [customGradient, setCustomGradient] = useState<SharedGradientSpec>(DEFAULT_CUSTOM_GRADIENT);
  const [codeInput, setCodeInput] = useState('');
  const [codeCopied, setCodeCopied] = useState(false);
  const [hueWeight, setHueWeight] = useState<number>(DEFAULT_GRID_CONFIG.hueWeight);
  const [toneWeight, setToneWeight] = useState<number>(DEFAULT_GRID_CONFIG.toneWeight);
  const [neighborWeight, setNeighborWeight] = useState<number>(DEFAULT_GRID_CONFIG.neighborWeight);
  const [hueOffsetDeg, setHueOffsetDeg] = useState<number>(DEFAULT_GRID_CONFIG.hueOffsetDeg);
  const [invertLightness, setInvertLightness] = useState<boolean>(
    DEFAULT_GRID_CONFIG.invertLightness
  );
  const [optimizeNonce, setOptimizeNonce] = useState(0);

  // ---- Single-photo non-destructive crop modal ----
  const [croppingItemId, setCroppingItemId] = useState<string | null>(null);

  // ---- Canvas appearance (default 0px gap & 0px padding for seamless edge-to-edge wall) ----
  const [gapPx, setGapPx] = useState<number>(0);
  const [paddingPx, setPaddingPx] = useState<number>(0);
  const [bgColor, setBgColor] = useState<string>('#ffffff');

  // ---- Export settings ----
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [cellSize, setCellSize] = useState<number>(320);

  const tileAspectRatio = useMemo(
    () => COLLAGE_TILE_ASPECTS.find((p) => p.id === tileAspectId)?.ratio ?? 1,
    [tileAspectId]
  );

  // ---- Placement result & async progress ----
  const [placement, setPlacement] = useState<Int32Array>(() => new Int32Array(0));
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optProgress, setOptProgress] = useState<{ pct: number; text: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // ---- 3s auto-dismiss frosted-glass toast ----
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'info' | 'error'>('info');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---- Fullscreen lightbox ----
  const [fullPreviewSrc, setFullPreviewSrc] = useState<string | null>(null);
  const [isFullPreviewVisible, setIsFullPreviewVisible] = useState(false);
  const closePreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---- Refs ----
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasARef = useRef<HTMLCanvasElement>(null);
  const canvasBRef = useRef<HTMLCanvasElement>(null);
  const activeLayerRef = useRef<'A' | 'B'>('A');
  const hasDrawnOnceRef = useRef(false);
  const hasSizedOnceRef = useRef(false);
  const previewStageRef = useRef<HTMLDivElement>(null);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const optimizeAbortRef = useRef<AbortController | null>(null);
  const swapRafRef = useRef<number | null>(null);
  const desktopDragHappenedRef = useRef(false);
  const desktopStripRef = useRef<HTMLDivElement>(null);
  const stripPanRef = useRef<{ active: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });
  const itemsRef = useRef<CollageQueueItem[]>([]);
  itemsRef.current = items;
  const importWorkersRef = useRef<Worker[]>([]);
  const importJobIdRef = useRef(0);
  const stopImportWorkers = useCallback(() => {
    importJobIdRef.current += 1;
    for (const w of importWorkersRef.current) {
      try {
        w.terminate();
      } catch {
        // ignore
      }
    }
    importWorkersRef.current = [];
  }, []);

  // Smoothly animated progress value (eliminates jarring jumps)
  // Derived target progress passed directly into isolated SmoothCollageProgress (no per-frame parent re-renders)
  const targetPct =
    isImporting && importProgress
      ? Math.round((importProgress.done / Math.max(1, importProgress.total)) * 100)
      : isOptimizing
        ? optProgress?.pct ?? 0
        : 0;
  const activeProcessingLabel =
    isImporting && importProgress
      ? `分析色彩 (${importProgress.done}/${importProgress.total})`
      : optProgress?.text ?? '优化排列中';
  const isProcessing = isImporting || isOptimizing;

  const theme = {
    bgItem: flatSurfaceClass(isDark),
    border: flatDividerClass(isDark),
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtn: flatPrimaryBtnClass(isDark),
    sliderCls: flatSliderClass(isDark),
    inputCls: flatInputClass(isDark),
  };

  // ---- Toast helper (auto dismiss after 3s) ----
  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMsg(null);
  }, []);

  const showToast = useCallback((msg: string, type: 'info' | 'error' = 'info') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastType(type);
    setToastMsg(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  // ---- Cleanup on unmount ----
  useEffect(() => {
    return () => {
      optimizeAbortRef.current?.abort();
      stopImportWorkers();
      terminateActiveOptimizationWorker();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
      if (swapRafRef.current !== null) cancelAnimationFrame(swapRafRef.current);
      itemsRef.current.forEach(disposeQueueItem);
    };
  }, [stopImportWorkers]);

  // ---- Viewport tracking ----
  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // ---- Measure preview stage for exact aspect-ratio wrapper box ----
  useEffect(() => {
    const el = previewStageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setStageBox({ w: rect.width, h: rect.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length > 0]);

  // ---- Map vertical mouse wheel to horizontal scrolling on desktop thumbnail strip ----
  useEffect(() => {
    const el = desktopStripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY * 1.15;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [items.length > 0]);

  // ---- Derived stats ----
  const whiteFrameCount = useMemo(
    () => items.filter((it) => it.profile.hasWhiteFrame).length,
    [items]
  );

  const activeItem = useMemo(
    () => items.find((it) => it.id === activeId) ?? items[0] ?? null,
    [items, activeId]
  );

  const croppingItem = useMemo(
    () => (croppingItemId ? items.find((it) => it.id === croppingItemId) ?? null : null),
    [items, croppingItemId]
  );

  const exportDims = useMemo(
    () =>
      computeOutputDimensions({
        cols,
        rows,
        cellSize,
        tileAspectRatio,
        fitMode,
        gapPx,
        paddingPx,
        bgColor,
      }),
    [cols, rows, cellSize, tileAspectRatio, fitMode, gapPx, paddingPx, bgColor]
  );

  const previewRenderConfig = useMemo(() => {
    // Keep live preview fast & crisp (~1440px max side) without touching full export resolution
    const targetMaxPreview = 1440;
    const rawSpan = Math.max(1, cols, rows / Math.max(0.2, tileAspectRatio));
    const previewCell = Math.max(24, Math.min(96, Math.round(targetMaxPreview / rawSpan)));
    const ratio = previewCell / Math.max(1, cellSize);
    return {
      cols,
      rows,
      cellSize: previewCell,
      tileAspectRatio,
      fitMode,
      gapPx: gapPx === 0 ? 0 : Math.max(1, Math.round(gapPx * ratio)),
      paddingPx: paddingPx === 0 ? 0 : Math.max(0, Math.round(paddingPx * ratio)),
      bgColor,
    };
  }, [cols, rows, cellSize, tileAspectRatio, fitMode, gapPx, paddingPx, bgColor]);

  const previewDims = useMemo(
    () => computeOutputDimensions(previewRenderConfig),
    [previewRenderConfig]
  );

  const totalCells = cols * rows;
  const omittedCount = Math.max(0, items.length - totalCells);

  // Track exact photo indices currently placed in the grid (leftover items render grayed out)
  const usedPhotoIndexSet = useMemo(() => {
    const set = new Set<number>();
    if (isOptimizing || placement.length === 0) return set;
    for (let i = 0; i < placement.length; i++) {
      const idx = placement[i];
      if (idx >= 0) set.add(idx);
    }
    return set;
  }, [isOptimizing, placement]);

  const showUnusedState = !isOptimizing && placement.length > 0 && items.length > totalCells;
  const placedCount = showUnusedState ? usedPhotoIndexSet.size : Math.min(items.length, totalCells);

  // Active gradient mode synced across presets, top segmented toggle, and imported PG-... codes
  const activeGradientMode: SharedGradientType =
    gradientPreset === 'custom'
      ? customGradient.type
      : getGradientPreset(gradientPreset).mode;

  const visibleGradientPresets = useMemo(
    () => GRADIENT_PRESETS.filter((p) => p.mode === activeGradientMode),
    [activeGradientMode]
  );

  const handleSelectGradientMode = useCallback(
    (nextMode: SharedGradientType) => {
      setCustomGradient((prev) => ({ ...prev, type: nextMode }));
      if (gradientPreset !== 'custom') {
        const firstMatching = GRADIENT_PRESETS.find((p) => p.mode === nextMode);
        if (firstMatching) {
          setGradientPreset(firstMatching.id);
          setHueOffsetDeg(0);
        }
      }
    },
    [gradientPreset]
  );

  // Custom gradient code sync
  const customCode = useMemo(() => encodeGradientCode(customGradient), [customGradient]);
  const customGradientKey = customGradient ? customCode : '';

  const handleApplyCodeInput = useCallback(() => {
    const parsed = decodeGradientCode(codeInput);
    if (!parsed) {
      showToast('渐变识别码格式无效（示例：PG-L135-...）。', 'error');
      return;
    }
    setCustomGradient(parsed);
    setGradientPreset('custom');
    setHueOffsetDeg(0);
    setCodeInput('');
    showToast('已应用渐变识别码配色并开始重新排列。', 'info');
  }, [codeInput, showToast]);

  const handlePullLatestFromGenerator = useCallback(() => {
    try {
      const saved = localStorage.getItem(LATEST_GRADIENT_CODE_KEY);
      if (!saved) {
        showToast('尚未在「CSS 渐变生成器」中生成渐变样式。', 'error');
        return;
      }
      const parsed = decodeGradientCode(saved);
      if (!parsed) {
        showToast('读取到的渐变识别码无效。', 'error');
        return;
      }
      setCustomGradient(parsed);
      setGradientPreset('custom');
      setHueOffsetDeg(0);
      showToast('已同步「CSS 渐变生成器」最新渐变样式。', 'info');
    } catch {
      showToast('无法读取本地存储。', 'error');
    }
  }, [showToast]);

  const handleCopyCustomCode = useCallback(() => {
    navigator.clipboard.writeText(customCode);
    setCodeCopied(true);
    showToast('已复制当前渐变识别码。', 'info');
    setTimeout(() => setCodeCopied(false), 1800);
  }, [customCode, showToast]);

  // ---- Apply or reset non-destructive crop for a single photo ----
  const resetCropForId = useCallback(
    (targetId: string, toastText = '已清除该张照片的手动裁切。') => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== targetId) return it;
          const analysisSrc = it.source || it.previewBitmap || it.previewCanvas;
          const profile = analysisSrc ? analyzePhotoColor(it.id, analysisSrc) : it.profile;
          return { ...it, cropState: undefined, profile };
        })
      );
      showToast(toastText, 'info');
    },
    [showToast]
  );

  const handleConfirmCrop = useCallback(
    async (cropState: PhotoCropState) => {
      const targetId = croppingItemId;
      if (!targetId) return;
      setCroppingItemId(null);

      const target = itemsRef.current.find((it) => it.id === targetId);
      if (!target) return;

      // Load full-res image lazily only for this single cropped photo so zoomed analysis stays accurate
      let loadedSource = target.source;
      if (!loadedSource && target.sourceUrl) {
        loadedSource = (await loadImageElementFromUrl(target.sourceUrl)) ?? undefined;
      }

      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== targetId) return it;
          const nextSource = loadedSource || it.source;
          const analysisSrc = nextSource || it.previewBitmap || it.previewCanvas;
          const profile = analysisSrc
            ? analyzePhotoColor(it.id, analysisSrc, cropState)
            : it.profile;
          return { ...it, source: nextSource, cropState, profile };
        })
      );
      showToast('已应用单张裁切并更新该图色彩分析。', 'info');
    },
    [croppingItemId, showToast]
  );

  const handleResetCrop = useCallback(() => {
    if (!croppingItemId) return;
    resetCropForId(croppingItemId);
    setCroppingItemId(null);
  }, [croppingItemId, resetCropForId]);

  // ---- Batch import & CIELAB analysis (100% off-thread via Web Worker pool) ----
  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) {
        showToast('未检测到可用的图片文件。', 'error');
        return;
      }

      // Cancel any prior import run cleanly
      stopImportWorkers();
      const jobId = importJobIdRef.current;

      setIsImporting(true);
      setImportProgress({ done: 0, total: files.length });

      const added: CollageQueueItem[] = [];
      let failed = 0;
      let done = 0;
      let lastProgressUpdateMs = 0;

      const reportProgress = (force = false) => {
        if (jobId !== importJobIdRef.current) return;
        const now = performance.now();
        if (force || done === files.length || now - lastProgressUpdateMs >= 90) {
          lastProgressUpdateMs = now;
          setImportProgress({ done, total: files.length });
        }
      };

      const canUseWorkers = supportsWorkerImageImport();

      try {
        if (canUseWorkers) {
          const hw = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
          const poolSize = Math.min(files.length, hw >= 4 ? 2 : 1);
          const workers: Worker[] = [];
          try {
            for (let i = 0; i < poolSize; i++) {
              workers.push(
                new Worker(new URL('../utils/annualCollageImportWorker.ts', import.meta.url), {
                  type: 'module',
                })
              );
            }
            importWorkersRef.current = workers;
          } catch {
            // Fall through to non-worker path if worker construction fails
            for (const w of workers) {
              try {
                w.terminate();
              } catch {
                // ignore
              }
            }
            workers.length = 0;
          }

          if (workers.length > 0) {
            await new Promise<void>((resolve) => {
              let cursor = 0;
              let finished = false;
              const results: Array<CollageQueueItem | null> = new Array(files.length).fill(null);

              const finish = () => {
                if (finished) return;
                finished = true;
                if (jobId === importJobIdRef.current) {
                  for (const w of workers) {
                    try {
                      w.terminate();
                    } catch {
                      // ignore
                    }
                  }
                  importWorkersRef.current = [];
                }
                for (const item of results) {
                  if (item) added.push(item);
                  else failed += 1;
                }
                resolve();
              };

              const assignNext = (worker: Worker) => {
                if (jobId !== importJobIdRef.current) {
                  finish();
                  return;
                }
                if (cursor >= files.length) {
                  if (done >= files.length) finish();
                  return;
                }
                const index = cursor++;
                const file = files[index];
                const id = makeId();

                const onMessage = (ev: MessageEvent<ImportWorkerResponse>) => {
                  const data = ev.data;
                  if (!data || data.jobId !== jobId || data.id !== id) return;
                  worker.removeEventListener('message', onMessage);
                  worker.removeEventListener('error', onError);

                  if (jobId !== importJobIdRef.current) {
                    if (data.type === 'ok') {
                      try {
                        data.previewBitmap.close();
                      } catch {
                        // ignore
                      }
                    }
                    finish();
                    return;
                  }

                  if (data.type === 'ok') {
                    const sourceUrl = URL.createObjectURL(file);
                    const thumbUrl = URL.createObjectURL(data.thumbBlob);
                    results[index] = {
                      id,
                      name: file.name || `photo_${id}.jpg`,
                      sourceUrl,
                      thumbUrl,
                      previewBitmap: data.previewBitmap,
                      width: data.width,
                      height: data.height,
                      profile: data.profile,
                    };
                  } else {
                    results[index] = null;
                  }

                  done += 1;
                  reportProgress(done === files.length);
                  assignNext(worker);
                };

                const onError = () => {
                  worker.removeEventListener('message', onMessage);
                  worker.removeEventListener('error', onError);
                  if (jobId !== importJobIdRef.current) {
                    finish();
                    return;
                  }
                  results[index] = null;
                  done += 1;
                  reportProgress(done === files.length);
                  assignNext(worker);
                };

                worker.addEventListener('message', onMessage);
                worker.addEventListener('error', onError);
                const req: ImportWorkerRequest = { jobId, id, file };
                worker.postMessage(req);
              };

              for (const w of workers) assignNext(w);
            });
          } else {
            // Fallback path if worker failed to spawn
            for (let i = 0; i < files.length; i++) {
              if (jobId !== importJobIdRef.current) break;
              const file = files[i];
              const url = URL.createObjectURL(file);
              const img = await loadImageElementFromUrl(url);
              if (!img) {
                URL.revokeObjectURL(url);
                failed += 1;
              } else {
                const id = makeId();
                const previewCanvas = createPreviewCanvas(img, 200);
                const profile = analyzePhotoColor(id, previewCanvas);
                const thumbUrl = createMiniThumbUrlFromCanvas(previewCanvas, 140, url);
                added.push({
                  id,
                  name: file.name || `photo_${id}.jpg`,
                  sourceUrl: url,
                  thumbUrl,
                  previewCanvas,
                  width: img.naturalWidth || img.width || 1,
                  height: img.naturalHeight || img.height || 1,
                  profile,
                });
              }
              done += 1;
              reportProgress(done === files.length);
              await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
            }
          }
        } else {
          // Graceful non-worker fallback: single photo per tick + single 200px downscale
          for (let i = 0; i < files.length; i++) {
            if (jobId !== importJobIdRef.current) break;
            const file = files[i];
            const url = URL.createObjectURL(file);
            const img = await loadImageElementFromUrl(url);
            if (!img) {
              URL.revokeObjectURL(url);
              failed += 1;
            } else {
              const id = makeId();
              const previewCanvas = createPreviewCanvas(img, 200);
              const profile = analyzePhotoColor(id, previewCanvas);
              const thumbUrl = createMiniThumbUrlFromCanvas(previewCanvas, 140, url);
              added.push({
                id,
                name: file.name || `photo_${id}.jpg`,
                sourceUrl: url,
                thumbUrl,
                previewCanvas,
                width: img.naturalWidth || img.width || 1,
                height: img.naturalHeight || img.height || 1,
                profile,
              });
            }
            done += 1;
            reportProgress(done === files.length);
            await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
          }
        }

        if (jobId !== importJobIdRef.current) {
          added.forEach(disposeQueueItem);
          return;
        }

        if (added.length > 0) {
          const nextCount = itemsRef.current.length + added.length;
          if (gridPreset === 'full') {
            const g = suggestFullGrid(nextCount);
            setCols(g.cols);
            setRows(g.rows);
          } else if (gridPreset === 'auto') {
            const g = suggestAutoGrid(nextCount);
            setCols(g.cols);
            setRows(g.rows);
          }
          setItems((prev) => [...prev, ...added]);
          setActiveId((prev) => prev ?? added[0].id);
          const framed = added.filter((a) => a.profile.hasWhiteFrame).length;
          showToast(
            `已导入 ${added.length} 张照片${framed > 0 ? `，自动排除 ${framed} 张白框干扰` : ''}${failed > 0 ? `（跳过 ${failed} 张无法解码文件）` : ''}。`,
            'info'
          );
        } else {
          showToast('所选图片均无法解码，请检查格式。', 'error');
        }
      } finally {
        if (jobId === importJobIdRef.current) {
          setIsImporting(false);
          setImportProgress(null);
        }
      }
    },
    [gridPreset, showToast, stopImportWorkers]
  );

  // ---- Grid preset switch ----
  const handleSelectGridPreset = useCallback(
    (preset: GridPresetMode) => {
      setGridPreset(preset);
      if (preset === '20x20') {
        setCols(20);
        setRows(20);
      } else if (preset === 'full') {
        const g = suggestFullGrid(items.length);
        setCols(g.cols);
        setRows(g.rows);
      } else if (preset === 'auto') {
        const g = suggestAutoGrid(items.length);
        setCols(g.cols);
        setRows(g.rows);
      }
    },
    [items.length]
  );

  // ---- Remove / Clear / Reorder ----
  const removeItem = useCallback(
    (id: string) => {
      const current = itemsRef.current;
      const target = current.find((it) => it.id === id);
      if (target) disposeQueueItem(target);
      const next = current.filter((it) => it.id !== id);
      setItems(next);
      if (gridPreset === 'full' && next.length > 0) {
        const g = suggestFullGrid(next.length);
        setCols(g.cols);
        setRows(g.rows);
      } else if (gridPreset === 'auto' && next.length > 0) {
        const g = suggestAutoGrid(next.length);
        setCols(g.cols);
        setRows(g.rows);
      }
      if (activeId === id) {
        setActiveId(next[0]?.id ?? null);
      }
      if (next.length === 0) {
        hasDrawnOnceRef.current = false;
        hasSizedOnceRef.current = false;
      }
    },
    [activeId, gridPreset]
  );

  const clearAllItems = useCallback(() => {
    stopImportWorkers();
    setIsImporting(false);
    setImportProgress(null);
    optimizeAbortRef.current?.abort();
    itemsRef.current.forEach(disposeQueueItem);
    setItems([]);
    setActiveId(null);
    setPlacement(new Int32Array(0));
    hasDrawnOnceRef.current = false;
    hasSizedOnceRef.current = false;
    showToast('已清空照片列表。', 'info');
  }, [showToast, stopImportWorkers]);

  const reorderItemsByIds = useCallback((newIds: string[]) => {
    setItems((prev) => {
      const map = new Map(prev.map((it) => [it.id, it]));
      const next: CollageQueueItem[] = [];
      for (const id of newIds) {
        const item = map.get(id);
        if (item) next.push(item);
      }
      return next.length === prev.length ? next : prev;
    });
  }, []);

  // ---- Run global 2D CIELAB optimization asynchronously whenever inputs change ----
  useEffect(() => {
    optimizeAbortRef.current?.abort();
    if (items.length === 0) {
      setPlacement(new Int32Array(0));
      setIsOptimizing(false);
      setOptProgress(null);
      return;
    }

    const controller = new AbortController();
    optimizeAbortRef.current = controller;

    const cfg: CollageGridConfig = {
      cols,
      rows,
      gradientPreset,
      customGradient: gradientPreset === 'custom' ? customGradient : null,
      hueWeight,
      toneWeight,
      neighborWeight,
      hueOffsetDeg,
      invertLightness,
    };

    // Delay starting UI spinner/progress & Web Worker until button spring animation gets clean frames
    const timer = setTimeout(() => {
      if (controller.signal.aborted) return;
      setIsOptimizing(true);
      setOptProgress({ pct: 5, text: '准备分析色彩分布' });
      void optimizeCollagePlacement(
        items.map((it) => it.profile),
        cfg,
        (pct, stageText) => {
          if (!controller.signal.aborted) {
            setOptProgress({ pct, text: stageText });
          }
        },
        controller.signal
      )
        .then((grid) => {
          if (!controller.signal.aborted) {
            setPlacement(grid);
            setIsOptimizing(false);
            setOptProgress(null);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setIsOptimizing(false);
            setOptProgress(null);
          }
        });
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    items,
    cols,
    rows,
    gradientPreset,
    customGradientKey,
    hueWeight,
    toneWeight,
    neighborWeight,
    hueOffsetDeg,
    invertLightness,
    optimizeNonce,
  ]);

  // ---- Double-buffered smooth crossfade preview renderer (skip stale grid sizes & defer off click frame) ----
  useEffect(() => {
    if (items.length === 0 || placement.length === 0) return;
    // Skip wasted redraw when cols/rows changed before the worker returns the matching placement array
    if (placement.length !== previewRenderConfig.cols * previewRenderConfig.rows) return;

    const raf = requestAnimationFrame(() => {
      const activeCanvas = activeLayerRef.current === 'A' ? canvasARef.current : canvasBRef.current;
      const inactiveCanvas = activeLayerRef.current === 'A' ? canvasBRef.current : canvasARef.current;
      if (!activeCanvas || !inactiveCanvas) return;

      const targetCanvas = hasDrawnOnceRef.current ? inactiveCanvas : activeCanvas;
      drawCollageToCanvas(targetCanvas, items, placement, previewRenderConfig, true);

      if (!hasDrawnOnceRef.current) {
        targetCanvas.style.transition = 'opacity 260ms cubic-bezier(0.22, 1, 0.36, 1)';
        targetCanvas.style.opacity = '1';
        targetCanvas.style.zIndex = '2';
        inactiveCanvas.style.opacity = '0';
        inactiveCanvas.style.zIndex = '1';
        hasDrawnOnceRef.current = true;
        return;
      }

      if (swapRafRef.current !== null) cancelAnimationFrame(swapRafRef.current);
      targetCanvas.style.transition = 'none';
      targetCanvas.style.opacity = '0';
      targetCanvas.style.zIndex = '2';
      activeCanvas.style.zIndex = '1';

      swapRafRef.current = requestAnimationFrame(() => {
        targetCanvas.style.transition = 'opacity 320ms cubic-bezier(0.22, 1, 0.36, 1)';
        targetCanvas.style.opacity = '1';
        activeCanvas.style.transition = 'opacity 320ms cubic-bezier(0.22, 1, 0.36, 1)';
        activeCanvas.style.opacity = '0';
        activeLayerRef.current = activeLayerRef.current === 'A' ? 'B' : 'A';
        swapRafRef.current = null;
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [items, placement, previewRenderConfig]);

  // ---- Fullscreen lightbox ----
  const handleOpenFullscreen = useCallback(() => {
    const cur = activeLayerRef.current === 'A' ? canvasARef.current : canvasBRef.current;
    if (!cur || items.length === 0) return;
    if (closePreviewTimerRef.current) {
      clearTimeout(closePreviewTimerRef.current);
      closePreviewTimerRef.current = null;
    }
    try {
      const url = cur.toDataURL('image/png');
      setFullPreviewSrc(url);
      requestAnimationFrame(() => setIsFullPreviewVisible(true));
    } catch {
      showToast('无法生成全屏预览图。', 'error');
    }
  }, [items.length, showToast]);

  const handleCloseFullscreen = useCallback(() => {
    setIsFullPreviewVisible(false);
    closePreviewTimerRef.current = setTimeout(() => {
      setFullPreviewSrc(null);
      closePreviewTimerRef.current = null;
    }, 300);
  }, []);

  // ---- Export lossless PNG / high-quality JPG (<= 150MB) ----
  const handleExport = useCallback(async () => {
    if (items.length === 0 || placement.length === 0 || isExporting) return;
    setIsExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 20));
      // Lazily decode full-res images only for placed photos with bounded concurrency,
      // keeping idle RAM low and preserving 100% lossless full-res export quality.
      const usedIndices = new Set<number>();
      for (let i = 0; i < placement.length; i++) {
        const idx = placement[i];
        if (idx >= 0 && idx < items.length) usedIndices.add(idx);
      }
      const exportAssets: CollagePhotoAsset[] = items.map((it) => ({ ...it }));
      const toLoad = Array.from(usedIndices).filter((idx) => !exportAssets[idx].source);
      const CONCURRENCY = 4;
      let loadCursor = 0;
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, toLoad.length) }, async () => {
          while (loadCursor < toLoad.length) {
            const idx = toLoad[loadCursor++];
            const img = await loadImageElementFromUrl(items[idx].sourceUrl);
            if (img) {
              exportAssets[idx] = { ...exportAssets[idx], source: img };
            }
          }
        })
      );

      const exportCanvas = document.createElement('canvas');
      const renderCfg = {
        cols,
        rows,
        cellSize,
        tileAspectRatio,
        fitMode,
        gapPx,
        paddingPx,
        bgColor,
      };
      drawCollageToCanvas(exportCanvas, exportAssets, placement, renderCfg);
      const dims = computeOutputDimensions(renderCfg);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const baseName = `annual-collage-${cols}x${rows}-${dims.width}x${dims.height}-${stamp}`;

      if (exportFormat === 'png') {
        const blob = await exportCollagePng(exportCanvas);
        downloadBlobFile(blob, `${baseName}.png`);
        showToast(
          `已导出无损 PNG（${dims.width}×${dims.height} px · ${formatBytes(blob.size)}）`,
          'info'
        );
      } else {
        const { blob, quality } = await exportCollageJpg(exportCanvas);
        downloadBlobFile(blob, `${baseName}.jpg`);
        showToast(
          `已导出高质量 JPG（${Math.round(quality * 100)}% 品质 · ${formatBytes(blob.size)}）`,
          'info'
        );
      }
      // Help browser release large backing store immediately
      exportCanvas.width = 1;
      exportCanvas.height = 1;
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败，请降低单格分辨率后重试。', 'error');
    } finally {
      setIsExporting(false);
    }
  }, [
    items,
    placement,
    isExporting,
    cols,
    rows,
    cellSize,
    tileAspectRatio,
    fitMode,
    gapPx,
    paddingPx,
    bgColor,
    exportFormat,
    showToast,
  ]);

  // ---- Drag & drop handlers ----
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      void handleFiles(e.dataTransfer.files);
    }
  };

  // Use lightweight pan-scrollable strip when list is large so dragging/scrolling stays silky smooth
  const useLightDesktopStrip = items.length > 40;

  const scrollDesktopStripBy = (delta: number) => {
    desktopStripRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleStripPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!useLightDesktopStrip || e.button !== 0) return;
    const el = desktopStripRef.current;
    if (!el) return;
    stripPanRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handleStripPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stripPanRef.current.active) return;
    const el = desktopStripRef.current;
    if (!el) return;
    const dx = e.clientX - stripPanRef.current.startX;
    if (Math.abs(dx) > 5) stripPanRef.current.moved = true;
    if (stripPanRef.current.moved) {
      el.scrollLeft = stripPanRef.current.scrollLeft - dx;
    }
  };

  const handleStripPointerUp = () => {
    const moved = stripPanRef.current.moved;
    stripPanRef.current.active = false;
    if (moved) {
      setTimeout(() => {
        stripPanRef.current.moved = false;
      }, 60);
    }
  };

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden relative"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden batch image uploader */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Single-Photo Non-Destructive Crop Modal */}
      {croppingItem && (
        <CollagePhotoCropModal
          src={croppingItem.sourceUrl}
          name={croppingItem.name}
          aspectRatio={tileAspectRatio}
          initialCrop={croppingItem.cropState}
          isDark={isDark}
          onConfirm={handleConfirmCrop}
          onResetCrop={croppingItem.cropState ? handleResetCrop : undefined}
          onCancel={() => setCroppingItemId(null)}
        />
      )}

      {/* Fullscreen Lightbox */}
      {fullPreviewSrc && (
        <div
          data-mobile-ignore-scroll="true"
          style={glassFullscreenBackdropStyle(isDark)}
          className={`fixed inset-0 z-[100] flex items-center justify-center p-6 sm:p-10 overflow-hidden transition-opacity duration-300 ease-out ${
            isFullPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onClick={handleCloseFullscreen}
        >
          <button
            type="button"
            onClick={handleCloseFullscreen}
            className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
            aria-label="关闭全屏预览"
          >
            <X size={24} />
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-full min-w-0 min-h-0 flex items-center justify-center"
          >
            <img
              src={fullPreviewSrc}
              alt="年度拼图全屏预览"
              draggable={false}
              onLoad={() => setIsFullPreviewVisible(true)}
              className={`max-w-[calc(100vw-3rem)] max-h-[calc(100dvh-3rem)] sm:max-w-[calc(100vw-5rem)] sm:max-h-[calc(100dvh-5rem)] w-auto h-auto object-contain shadow-2xl rounded-sm select-none ${fullscreenContentAnimClass(isFullPreviewVisible)}`}
            />
          </div>
        </div>
      )}

      {/* Standalone Header */}
      {!embedded && (
        <header
          className="relative z-20 h-16 flex items-center justify-between px-3 md:px-8 shrink-0 sticky top-0 lg:static"
          style={glassHeaderStyle(isDark)}
        >
          <div className="flex items-center gap-2 md:gap-4">
            <button
              type="button"
              onClick={onBack}
              className={`w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center ${theme.btnBg}`}
            >
              <ArrowLeft className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <h1
              className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2.5`}
            >
              <LayoutGrid className="w-5 h-5" />
              <span>年度拼图编辑器</span>
            </h1>
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={items.length === 0 || isExporting}
            className={`h-8 px-3.5 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-45 ${theme.primaryBtn}`}
          >
            {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span>{exportFormat === 'png' ? '导出 PNG' : '导出 JPG'}</span>
          </button>
        </header>
      )}

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* LEFT / BOTTOM SETTINGS PANEL */}
        <aside
          className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[48%] lg:h-full relative overflow-hidden rounded-none border-t lg:border-t-0 lg:border-r ${theme.border}`}
          style={glassPanelStyle(isDark)}
        >
          <div
            className={`flex-1 overflow-y-auto no-scrollbar p-4 md:px-6 md:pt-5 ${MOBILE_DOCK_SAFE_PB} lg:pb-6 space-y-5`}
          >
            {/* Desktop Upload Dropzone */}
            <div className="hidden lg:block">
              <CollapsibleSection title="原稿图片" isDark={isDark} noDivider>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`border border-dashed ${
                    isDragging
                      ? isDark
                        ? 'border-white/50 bg-white/[0.12]'
                        : 'border-black/40 bg-black/[0.08]'
                      : isDark
                        ? 'border-white/15 hover:border-white/30'
                        : 'border-black/15 hover:border-black/30'
                  } rounded-[12px] p-4 flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-1.5`}
                >
                  <div
                    className={`p-2 rounded-full ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}
                  >
                    <Upload size={17} strokeWidth={1.75} className={theme.textMain} />
                  </div>
                  <span className={`text-xs font-semibold ${theme.textMain}`}>
                    点击或拖拽批量上传照片
                  </span>
                  <span className="text-[10px] opacity-50">
                    支持 400+ 张 · 自动识别并排除宝丽来白框干扰
                  </span>
                </div>
              </CollapsibleSection>
            </div>

            {/* Mobile quick upload trigger */}
            <div className="lg:hidden">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`w-full h-9 rounded-[10px] text-xs font-medium inline-flex items-center justify-center gap-1.5 ${theme.btnBg}`}
              >
                <Upload size={14} />
                <span>{items.length > 0 ? '继续添加照片' : '批量上传照片'}</span>
              </button>
            </div>

            {/* 网格与排布 */}
            <CollapsibleSection title="网格与排布" isDark={isDark} defaultOpen noDivider={false}>
              <LiquidSegmented<GridPresetMode>
                isDark={isDark}
                size="xs"
                fullWidth
                value={gridPreset}
                onChange={handleSelectGridPreset}
                options={[
                  { value: 'full', label: '满格自动' },
                  { value: '20x20', label: '20×20' },
                  { value: 'auto', label: '自动行列' },
                  { value: 'custom', label: '自定义' },
                ]}
              />

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className={`text-[10px] ${theme.textMuted}`}>列数</span>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={cols}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(40, Math.round(Number(e.target.value) || 1)));
                      setCols(v);
                      setGridPreset('custom');
                    }}
                    className={`w-full h-8 px-2.5 rounded-[8px] text-xs font-mono ${theme.inputCls}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className={`text-[10px] ${theme.textMuted}`}>行数</span>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={rows}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(40, Math.round(Number(e.target.value) || 1)));
                      setRows(v);
                      setGridPreset('custom');
                    }}
                    className={`w-full h-8 px-2.5 rounded-[8px] text-xs font-mono ${theme.inputCls}`}
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={items.length < 2 || isOptimizing}
                onClick={() => setOptimizeNonce((n) => n + 1)}
                className={`w-full h-8 px-3 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-45 ${theme.btnBg}`}
              >
                {isOptimizing ? (
                  <RefreshCw size={13} className="animate-spin" />
                ) : (
                  <Shuffle size={13} />
                )}
                <span>{isOptimizing ? '正在优化排列…' : '重新优化排列'}</span>
              </button>

              {/* Fixed-height stats module: 3 rows centered normally, glide upward when hint appears */}
              <div className={`relative h-[112px] rounded-[10px] ${theme.bgItem} overflow-hidden`}>
                <div
                  className={`absolute inset-x-3 inset-y-0 flex flex-col justify-center gap-1.5 text-[11px] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    omittedCount > 0 ? '-translate-y-[18px]' : 'translate-y-0'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme.textMuted}>已放入 / 未用</span>
                    <span className={`font-mono ${theme.textMain}`}>
                      {placedCount} / {omittedCount} 张
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme.textMuted}>排除白框干扰</span>
                    <span className={`font-mono ${theme.textMain}`}>{whiteFrameCount} 张</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme.textMuted}>预计导出尺寸</span>
                    <span className={`font-mono ${theme.textMain}`}>
                      {exportDims.width}×{exportDims.height} px
                    </span>
                  </div>
                </div>

                <p
                  className={`absolute inset-x-3 bottom-2 text-[10px] leading-snug text-amber-500 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    omittedCount > 0
                      ? 'opacity-100 translate-y-0'
                      : 'opacity-0 translate-y-2 pointer-events-none'
                  }`}
                >
                  {omittedCount > 0
                    ? gridPreset === 'full'
                      ? `为保证零空格排满（${cols}×${rows}），多余的 ${omittedCount} 张未放入，已在列表中置灰标记。`
                      : `当前网格容量不足，将有 ${omittedCount} 张未放入并在列表中置灰；可切换「自动行列」保留全部照片。`
                    : ''}
                </p>
              </div>
            </CollapsibleSection>

            {/* 单张比例与裁切（含富士 Mini/SQ/Wide 与常规照片比例） */}
            <CollapsibleSection title="单张比例" isDark={isDark} defaultOpen>
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <span className={`text-[10px] ${theme.textMuted}`}>拍立得 / 一次成像相纸</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {COLLAGE_TILE_ASPECTS.filter((p) => p.group === 'instant').map((preset) => {
                      const isActive = tileAspectId === preset.id;
                      const isLandscape = preset.ratio >= 1;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setTileAspectId(preset.id)}
                          className={`w-full h-[56px] px-1 rounded-[8px] text-[11px] font-semibold transition-colors flex flex-col items-center justify-center gap-0.5 ${
                            isActive ? theme.primaryBtn : `${theme.btnBg} ${theme.textMain}`
                          }`}
                        >
                          <div className="w-3.5 h-3.5 flex items-center justify-center shrink-0 mb-0.5">
                            <div
                              className={`border-[1.5px] rounded-[1.5px] transition-all ${
                                isActive ? 'border-current' : 'border-current opacity-40'
                              }`}
                              style={{
                                aspectRatio: `${preset.ratio}`,
                                width: isLandscape ? '100%' : 'auto',
                                height: !isLandscape ? '100%' : 'auto',
                              }}
                            />
                          </div>
                          <span className="whitespace-nowrap leading-none font-mono text-[10px]">
                            {preset.label}
                          </span>
                          <span className="whitespace-nowrap leading-none text-[8px] opacity-60">
                            {preset.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className={`text-[10px] ${theme.textMuted}`}>常规照片比例</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {COLLAGE_TILE_ASPECTS.filter((p) => p.group === 'photo').map((preset) => {
                      const isActive = tileAspectId === preset.id;
                      const isLandscape = preset.ratio >= 1;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setTileAspectId(preset.id)}
                          className={`w-full h-[52px] px-1 rounded-[8px] text-[11px] font-semibold transition-colors flex flex-col items-center justify-center gap-0.5 ${
                            isActive ? theme.primaryBtn : `${theme.btnBg} ${theme.textMain}`
                          }`}
                        >
                          <div className="w-3.5 h-3.5 flex items-center justify-center shrink-0 mb-0.5">
                            <div
                              className={`border-[1.5px] rounded-[1.5px] transition-all ${
                                isActive ? 'border-current' : 'border-current opacity-40'
                              }`}
                              style={{
                                aspectRatio: `${preset.ratio}`,
                                width: isLandscape ? '100%' : 'auto',
                                height: !isLandscape ? '100%' : 'auto',
                              }}
                            />
                          </div>
                          <span className="whitespace-nowrap leading-none font-mono text-[10px]">
                            {preset.label}
                          </span>
                          <span className="whitespace-nowrap leading-none text-[8px] opacity-60">
                            {preset.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>画面填充方式</span>
                <LiquidSegmented<CollageFitMode>
                  isDark={isDark}
                  size="xs"
                  fullWidth
                  value={fitMode}
                  onChange={setFitMode}
                  options={[
                    { value: 'cover', label: '填满无缝衔接' },
                    { value: 'contain', label: '完整保留原图' },
                  ]}
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!activeItem}
                  onClick={() => {
                    if (activeItem) setCroppingItemId(activeItem.id);
                  }}
                  className={`flex-1 h-8 px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-45 ${theme.btnBg}`}
                >
                  <Crop size={13} />
                  <span>
                    {activeItem
                      ? `裁切当前图${activeItem.cropState ? '（已裁切）' : ''}`
                      : '先选中照片进行裁切'}
                  </span>
                </button>
                {activeItem?.cropState && (
                  <button
                    type="button"
                    onClick={() => resetCropForId(activeItem.id, '已重置该张照片裁切。')}
                    className="h-8 px-2.5 rounded-[8px] text-[11px] font-medium text-red-400 hover:bg-red-500/15 transition-colors shrink-0"
                  >
                    重置
                  </button>
                )}
              </div>
              <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                在下方图片列表点击任意照片，可单独拖动缩放裁切其显示构图（非破坏性，随时可重置）。
              </p>
            </CollapsibleSection>

            {/* 色彩渐变与预设 */}
            <CollapsibleSection title="色彩渐变" isDark={isDark} defaultOpen>
              {/* Mode selector placed at the top of color settings */}
              <LiquidSegmented<SharedGradientType>
                isDark={isDark}
                size="xs"
                fullWidth
                value={activeGradientMode}
                onChange={handleSelectGradientMode}
                options={[
                  { value: 'linear', label: '线性' },
                  { value: 'radial', label: '径向' },
                  { value: 'conic', label: '色轮' },
                ]}
              />

              <div className="space-y-2">
                <span className={`text-[11px] ${theme.textMuted}`}>渐变预设</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {visibleGradientPresets.map((preset) => {
                    const isActive = gradientPreset === preset.id;
                    const previewUrl = getPresetPreviewUrl(preset.id);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setGradientPreset(preset.id);
                          setHueOffsetDeg(0);
                        }}
                        className={`group/preset rounded-[9px] p-[2px] border-[1.5px] transition-all active:scale-95 ${
                          isActive
                            ? isDark
                              ? 'border-white'
                              : 'border-[#141416]'
                            : isDark
                              ? 'border-transparent hover:border-white/25'
                              : 'border-transparent hover:border-black/20'
                        }`}
                        title={`${preset.modeLabel} · ${preset.label}`}
                      >
                        <div
                          className={`relative aspect-square w-full rounded-[6px] overflow-hidden ${
                            isDark
                              ? 'shadow-[inset_0_0_0_1px_rgba(255,255,255,0.10)]'
                              : 'shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]'
                          }`}
                        >
                          <img
                            src={previewUrl}
                            alt={preset.label}
                            draggable={false}
                            className="w-full h-full object-cover block select-none pointer-events-none"
                          />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0.5 flex justify-center">
                            <span className="px-1 py-0.5 rounded-[4px] bg-black/45 backdrop-blur-sm text-white text-[9px] font-medium leading-none">
                              {preset.label}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Real-time target gradient style preview window driven directly by sliders */}
              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>渐变样式实时预览</span>
                <LiveGradientPreview
                  isDark={isDark}
                  cfg={{
                    cols,
                    rows,
                    gradientPreset,
                    customGradient: gradientPreset === 'custom' ? customGradient : null,
                    hueWeight,
                    toneWeight,
                    neighborWeight,
                    hueOffsetDeg,
                    invertLightness,
                  }}
                />
              </div>

              {/* Unique gradient code input linked with CSS 渐变生成器 (no top divider) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-medium ${theme.textMain} inline-flex items-center gap-1`}>
                    <Link2 size={11} />
                    <span>渐变识别码</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleCopyCustomCode}
                      className={`h-6 px-1.5 rounded-[6px] text-[10px] inline-flex items-center gap-1 ${theme.btnBg}`}
                      title="复制当前渐变识别码"
                    >
                      {codeCopied ? <Check size={10} /> : <Copy size={10} />}
                      <span>复制</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePullLatestFromGenerator}
                      className={`h-6 px-1.5 rounded-[6px] text-[10px] ${theme.btnBg}`}
                      title="读取 CSS 渐变生成器最新配色"
                    >
                      读取生成器
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleApplyCodeInput();
                    }}
                    placeholder="输入 PG-... 识别码"
                    className={`flex-1 min-w-0 h-7 px-2.5 rounded-[7px] text-[10px] font-mono ${theme.inputCls}`}
                  />
                  <button
                    type="button"
                    onClick={handleApplyCodeInput}
                    className={`h-7 px-2.5 rounded-[7px] text-[10px] font-medium shrink-0 ${theme.btnBg}`}
                  >
                    应用
                  </button>
                </div>
                <p className={`text-[9px] font-mono truncate ${theme.textMuted}`} title={customCode}>
                  当前：{customCode}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>横向色相权重</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {Math.round(hueWeight * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={hueWeight}
                  onChange={(e) => setHueWeight(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>纵向明暗与中部鲜明</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {Math.round(toneWeight * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={toneWeight}
                  onChange={(e) => setToneWeight(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>相邻色块衔接</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {Math.round(neighborWeight * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={neighborWeight}
                  onChange={(e) => setNeighborWeight(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>色相起始偏移</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>{hueOffsetDeg}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={359}
                  step={1}
                  value={hueOffsetDeg}
                  onChange={(e) => setHueOffsetDeg(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>

              <div className="flex items-center justify-between py-0.5">
                <span className={`text-xs font-medium ${theme.textMain}`}>反转纵向明暗</span>
                <GlassSwitch
                  checked={invertLightness}
                  onChange={setInvertLightness}
                  isDark={isDark}
                  ariaLabel="反转纵向明暗"
                />
              </div>

              <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                仅在 CIELAB 色彩空间中通过二维全局排列调整照片位置；严禁调色、滤镜或渐变蒙层。
              </p>
            </CollapsibleSection>

            {/* 画布与外观 */}
            <CollapsibleSection title="画布与外观" isDark={isDark} defaultOpen={false}>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>单元格间距</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>{gapPx} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  value={gapPx}
                  onChange={(e) => setGapPx(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>画布外边距</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>{paddingPx} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={120}
                  step={2}
                  value={paddingPx}
                  onChange={(e) => setPaddingPx(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] ${theme.textMuted}`}>画布底色</span>
                  <span className={`text-[11px] font-mono uppercase ${theme.textMain}`}>
                    {bgColor}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className={flatColorSwatchClass(isDark)} style={{ backgroundColor: bgColor }}>
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className={flatColorInputClass}
                      aria-label="选择画布底色"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 flex-1">
                    {BG_SWATCH_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setBgColor(preset.value)}
                        className={`flex-1 h-7 rounded-[7px] text-[10px] font-medium transition-colors border ${
                          bgColor.toLowerCase() === preset.value.toLowerCase()
                            ? isDark
                              ? 'border-white/70 bg-white/[0.16] text-white'
                              : 'border-[#141416] bg-black/[0.10] text-[#141416]'
                            : isDark
                              ? 'border-white/[0.10] bg-white/[0.06] text-white/70 hover:bg-white/[0.12]'
                              : 'border-black/[0.08] bg-black/[0.04] text-[#4a4a52] hover:bg-black/[0.08]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </CollapsibleSection>

            {/* 导出设置 */}
            <CollapsibleSection title="导出设置" isDark={isDark} defaultOpen={false}>
              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>输出格式</span>
                <LiquidSegmented<ExportFormat>
                  isDark={isDark}
                  size="xs"
                  fullWidth
                  value={exportFormat}
                  onChange={setExportFormat}
                  options={[
                    { value: 'png', label: 'PNG 无损' },
                    { value: 'jpg', label: 'JPG ≤150MB' },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>单格分辨率</span>
                <LiquidSegmented<string>
                  isDark={isDark}
                  size="xs"
                  fullWidth
                  value={String(cellSize)}
                  onChange={(v) => setCellSize(Number(v))}
                  options={[
                    { value: '160', label: '160px' },
                    { value: '240', label: '240px' },
                    { value: '320', label: '320px' },
                    { value: '480', label: '480px' },
                  ]}
                />
                <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                  输出规格：{exportDims.width} × {exportDims.height} px
                  {exportDims.wasClamped ? '（已自动限制在浏览器安全画布上限内）' : ''}。
                  {exportFormat === 'jpg'
                    ? 'JPG 会优先以高质量编码并自动确保体积不超过 150 MB。'
                    : 'PNG 为无损导出，保留每张照片的原始细节。'}
                </p>
              </div>
            </CollapsibleSection>
          </div>
        </aside>

        {/* RIGHT / TOP PREVIEW WORKSPACE */}
        <div className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative overflow-hidden rounded-none">
          {/* Background glass layer (mobileQueueCutPx ONLY applied here so preview never resizes) */}
          <div
            aria-hidden="true"
            className="absolute -top-14 inset-x-0 pointer-events-none z-0"
            style={{
              ...glassPreviewStyle(isDark),
              bottom:
                !isDesktopViewport && items.length > 0 && isMobileQueueOpen
                  ? `${mobileQueueCutPx}px`
                  : '0px',
            }}
          />

          <div className="relative z-10 flex-1 min-h-0 flex flex-col">
            <div className="relative z-30 shrink-0">
              {embedded && (
                <div className="flex items-center justify-between px-3 pt-[calc(0.65rem+env(safe-area-inset-top,0px))] pb-1.5 lg:px-8 lg:pt-6 lg:pb-2 gap-2">
                  <span className={`text-xs font-semibold tracking-wide ${theme.textMain} opacity-70`}>
                    年度拼图预览{items.length > 0 ? ` (${items.length})` : ''}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={clearAllItems}
                      disabled={items.length === 0}
                      className={`h-8 px-3 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${theme.btnBg}`}
                    >
                      <Trash2 size={13} />
                      <span>清空</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExport}
                      disabled={items.length === 0 || isExporting}
                      className={`h-8 px-3.5 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                    >
                      {isExporting ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Download size={14} />
                      )}
                      <span>{exportFormat === 'png' ? '导出 PNG' : '导出 JPG'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 3s auto-dismiss frosted-glass floating toast directly below the download bar */}
              <div className="pointer-events-none absolute top-full right-3 lg:right-8 pt-1.5 flex justify-end max-w-[calc(100%-1.5rem)] lg:max-w-md">
                <AnimatePresence>
                  {toastMsg && (
                    <motion.div
                      key={toastMsg}
                      initial={{ opacity: 0, y: -8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.96 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        ...glassFloatingBtnStyle(isDark),
                        ...(toastType === 'error'
                          ? {
                              borderColor: isDark
                                ? 'rgba(248, 113, 113, 0.42)'
                                : 'rgba(220, 38, 38, 0.32)',
                              backgroundColor: isDark
                                ? 'rgba(69, 20, 20, 0.56)'
                                : 'rgba(254, 242, 242, 0.78)',
                            }
                          : undefined),
                      }}
                      className={`pointer-events-auto px-3 py-2 rounded-[10px] text-[11px] font-medium flex items-center gap-2 ${
                        toastType === 'error'
                          ? isDark
                            ? 'text-red-200'
                            : 'text-red-700'
                          : isDark
                            ? 'text-white/92'
                            : 'text-[#141416]'
                      }`}
                    >
                      <span className="leading-snug">{toastMsg}</span>
                      <button
                        type="button"
                        onClick={dismissToast}
                        className="shrink-0 opacity-65 hover:opacity-100 transition-opacity"
                        aria-label="关闭提示"
                      >
                        <X size={13} />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

            </div>

            {/* Centered borderless smooth progress bar matching GifProgressBar (no glow, no border, no card background) */}
            <AnimatePresence>
              {isProcessing && (
                <motion.div
                  key="collage-center-progress"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-transparent"
                >
                  <SmoothCollageProgress
                    label={activeProcessingLabel}
                    targetPct={targetPct}
                    isDark={isDark}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Main Preview Stage */}
            {items.length === 0 ? (
              isProcessing ? (
                <div className="flex-1 w-full min-h-[200px]" />
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex-1 w-full flex flex-col items-center justify-center opacity-45 hover:opacity-65 transition-opacity cursor-pointer select-none min-h-[200px] px-4 ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  <LayoutGrid size={58} strokeWidth={1} className="mb-3" />
                  <p className="text-base sm:text-lg font-light text-center">
                    点击或拖拽批量上传照片，生成 20×20 渐变照片墙
                  </p>
                </div>
              )
            ) : (
              <div className="flex-1 min-h-0 w-full flex relative overflow-hidden px-4 pt-2 pb-4 sm:p-5 lg:p-8">
                <div
                  ref={previewStageRef}
                  className="w-full h-full min-h-0 min-w-0 flex items-center justify-center relative"
                >
                  {(() => {
                    const iw = Math.max(1, previewDims.width);
                    const ih = Math.max(1, previewDims.height);
                    let wrapStyle: React.CSSProperties;
                    if (stageBox.w > 0 && stageBox.h > 0) {
                      const scale = Math.min(stageBox.w / iw, stageBox.h / ih);
                      const shouldAnimateSize = hasSizedOnceRef.current;
                      hasSizedOnceRef.current = true;
                      wrapStyle = {
                        width: Math.max(1, Math.floor(iw * scale)),
                        height: Math.max(1, Math.floor(ih * scale)),
                        transition: shouldAnimateSize
                          ? 'width 300ms cubic-bezier(0.22, 1, 0.36, 1), height 300ms cubic-bezier(0.22, 1, 0.36, 1)'
                          : 'none',
                      };
                    } else {
                      wrapStyle = { maxWidth: '100%', maxHeight: '100%', opacity: 0 };
                    }
                    return (
                      <div
                        style={wrapStyle}
                        className={`group relative overflow-hidden rounded-[2px] leading-none shrink-0 ${
                          isDark
                            ? 'shadow-[0_22px_60px_-14px_rgba(0,0,0,0.72)]'
                            : 'shadow-[0_20px_54px_-14px_rgba(15,23,42,0.28)]'
                        }`}
                      >
                        {/* Double-buffered crossfade canvas pair (no dark mask or spinner overlay) */}
                        <div
                          onClick={handleOpenFullscreen}
                          title="点击放大预览"
                          className="absolute inset-0 cursor-pointer select-none"
                        >
                          <canvas
                            ref={canvasARef}
                            className="absolute inset-0 block w-full h-full object-contain"
                            style={{ opacity: 0 }}
                          />
                          <canvas
                            ref={canvasBRef}
                            className="absolute inset-0 block w-full h-full object-contain"
                            style={{ opacity: 0 }}
                          />
                        </div>

                        {/* Mobile corner buttons */}
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="lg:hidden absolute bottom-2.5 right-2.5 flex items-center gap-1.5 z-20"
                        >
                          <button
                            type="button"
                            onClick={handleOpenFullscreen}
                            className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                            title="放大预览"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={handleExport}
                            disabled={isExporting}
                            className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 disabled:opacity-60 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                            title="导出"
                          >
                            {isExporting ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Download size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={clearAllItems}
                            className="p-2 bg-black/50 text-red-300 rounded-full hover:bg-red-500/70 hover:text-white transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                            title="清空"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        {/* Desktop centered hover overlay */}
                        <div
                          onClick={handleOpenFullscreen}
                          className="hidden lg:flex absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center gap-3 backdrop-blur-[2px] z-20 cursor-pointer"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenFullscreen();
                            }}
                            className="p-3 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors border border-white/20"
                            title="放大预览"
                          >
                            <Eye size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleExport();
                            }}
                            disabled={isExporting}
                            className="p-3 rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-50 transition-colors border border-white/20"
                            title="导出"
                          >
                            {isExporting ? (
                              <Loader2 size={18} className="animate-spin" />
                            ) : (
                              <Download size={18} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              clearAllItems();
                            }}
                            className="p-3 rounded-full bg-red-500/20 text-red-300 hover:bg-red-500/40 transition-colors border border-red-500/30"
                            title="清空"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* Desktop Bottom Thumbnail Strip (mouse-wheel + drag-to-pan + arrow buttons) */}
          {items.length > 0 && (
            <div
              className={`hidden lg:flex relative z-10 w-full pl-2 pr-3 py-2.5 border-t ${theme.border} items-center gap-1.5 shrink-0 overflow-hidden`}
            >
              <button
                type="button"
                onClick={() => scrollDesktopStripBy(-320)}
                className={`shrink-0 w-7 h-10 rounded-[7px] flex items-center justify-center opacity-70 hover:opacity-100 transition-opacity ${theme.btnBg}`}
                title="向左滚动"
                aria-label="向左滚动"
              >
                <ChevronLeft size={14} />
              </button>

              <div
                ref={desktopStripRef}
                onPointerDown={handleStripPointerDown}
                onPointerMove={handleStripPointerMove}
                onPointerUp={handleStripPointerUp}
                onPointerCancel={handleStripPointerUp}
                onPointerLeave={handleStripPointerUp}
                className={`flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain pr-2 ${
                  useLightDesktopStrip ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
              >
                {useLightDesktopStrip ? (
                  <div className="flex items-center gap-2">
                    {items.map((it, idx) => {
                      const isUnused = showUnusedState && !usedPhotoIndexSet.has(idx);
                      return (
                        <div
                          key={it.id}
                          onClick={() => {
                            if (stripPanRef.current.moved) return;
                            setActiveId(it.id);
                          }}
                          className={`group/thumb relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 cursor-pointer select-none transition-colors ${
                            activeId === it.id
                              ? isDark
                                ? 'border-white shadow-md'
                                : 'border-[#141416] shadow-md'
                              : isUnused
                                ? 'border-transparent opacity-60 hover:opacity-90'
                                : 'border-transparent opacity-80 hover:opacity-100'
                          }`}
                          title={isUnused ? `${it.name}（未放入网格）` : it.name}
                        >
                          <img
                            src={it.thumbUrl}
                            alt={it.name}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            className={`w-full h-full object-cover pointer-events-none transition-all ${
                              isUnused ? 'grayscale opacity-45' : ''
                            }`}
                          />
                          <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                            {idx + 1}
                          </span>
                          {(isUnused || it.cropState) && (
                            <span
                              className={`pointer-events-none absolute bottom-0.5 left-0.5 text-white text-[7px] font-medium leading-none px-1 py-0.5 rounded-[3px] ${
                                isUnused ? 'bg-black/75' : 'bg-black/65'
                              }`}
                            >
                              {isUnused ? '未用' : '裁切'}
                            </span>
                          )}
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveId(it.id);
                              setCroppingItemId(it.id);
                            }}
                            className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-[4px] bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 hover:bg-white hover:text-[#141416] transition-all"
                            aria-label="裁切此图"
                            title="裁切此图"
                          >
                            <Crop size={9} />
                          </button>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeItem(it.id);
                            }}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-[4px] bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 hover:bg-red-500 transition-all"
                            aria-label="移除"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <MotionReorderGroup
                    axis="x"
                    values={items.map((it) => it.id)}
                    onReorder={reorderItemsByIds}
                    className="flex items-center gap-2 list-none m-0 p-0"
                  >
                    {items.map((it, idx) => {
                      const isUnused = showUnusedState && !usedPhotoIndexSet.has(idx);
                      return (
                        <MotionReorderItem
                          key={it.id}
                          value={it.id}
                          layout="position"
                          transition={QUEUE_REORDER_SPRING}
                          whileDrag={{ scale: 1.07, y: -2, zIndex: 30 }}
                          onDragStart={() => {
                            desktopDragHappenedRef.current = false;
                          }}
                          onDrag={() => {
                            desktopDragHappenedRef.current = true;
                          }}
                          onDragEnd={() => {
                            setTimeout(() => {
                              desktopDragHappenedRef.current = false;
                            }, 60);
                          }}
                          onClick={() => {
                            if (desktopDragHappenedRef.current) return;
                            setActiveId(it.id);
                          }}
                          className={`group/thumb relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 cursor-grab active:cursor-grabbing select-none transition-colors ${
                            activeId === it.id
                              ? isDark
                                ? 'border-white shadow-md'
                                : 'border-[#141416] shadow-md'
                              : isUnused
                                ? 'border-transparent opacity-60 hover:opacity-90'
                                : 'border-transparent opacity-80 hover:opacity-100'
                          }`}
                          title={isUnused ? `${it.name}（未放入网格）` : it.name}
                        >
                          <img
                            src={it.thumbUrl}
                            alt={it.name}
                            draggable={false}
                            className={`w-full h-full object-cover pointer-events-none transition-all ${
                              isUnused ? 'grayscale opacity-45' : ''
                            }`}
                          />
                          <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                            {idx + 1}
                          </span>
                          {(isUnused || it.cropState) && (
                            <span
                              className={`pointer-events-none absolute bottom-0.5 left-0.5 text-white text-[7px] font-medium leading-none px-1 py-0.5 rounded-[3px] ${
                                isUnused ? 'bg-black/75' : 'bg-black/65'
                              }`}
                            >
                              {isUnused ? '未用' : '裁切'}
                            </span>
                          )}
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveId(it.id);
                              setCroppingItemId(it.id);
                            }}
                            className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-[4px] bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 hover:bg-white hover:text-[#141416] transition-all"
                            aria-label="裁切此图"
                            title="裁切此图"
                          >
                            <Crop size={9} />
                          </button>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeItem(it.id);
                            }}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-[4px] bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 hover:bg-red-500 transition-all"
                            aria-label="移除"
                          >
                            <X size={10} />
                          </button>
                        </MotionReorderItem>
                      );
                    })}
                  </MotionReorderGroup>
                )}
              </div>

              <button
                type="button"
                onClick={() => scrollDesktopStripBy(320)}
                className={`shrink-0 w-7 h-10 rounded-[7px] flex items-center justify-center opacity-70 hover:opacity-100 transition-opacity ${theme.btnBg}`}
                title="向右滚动"
                aria-label="向右滚动"
              >
                <ChevronRight size={14} />
              </button>

              <div
                className={`relative z-20 shrink-0 flex items-center gap-2 pl-2 border-l ${theme.border}`}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`shrink-0 w-12 h-12 rounded-[8px] border border-dashed ${theme.border} ${theme.btnBg} flex items-center justify-center opacity-80 hover:opacity-100 transition-opacity`}
                  title="继续添加照片"
                >
                  <Upload size={16} />
                </button>
                <button
                  type="button"
                  onClick={clearAllItems}
                  className="shrink-0 h-12 px-3 rounded-[8px] text-[11px] font-medium text-red-400 hover:bg-red-500/15 inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <Trash2 size={12} />
                  <span>清空</span>
                </button>
              </div>
            </div>
          )}

          {/* Mobile Queue (floats over preview without resizing preview bounds) */}
          {items.length > 0 && (
            <MobileDraggableQueue
              items={items.map((it, idx) => {
                const isUnused = showUnusedState && !usedPhotoIndexSet.has(idx);
                return {
                  id: it.id,
                  thumbSrc: it.thumbUrl,
                  name: it.name,
                  badgeText: String(idx + 1),
                  dimmed: isUnused,
                  bottomLabel: isUnused
                    ? '未用'
                    : it.cropState
                      ? '裁切'
                      : it.profile.hasWhiteFrame
                        ? '白框'
                        : undefined,
                };
              })}
              activeId={activeId}
              onSelect={(id) => setActiveId(id)}
              onReorderIds={reorderItemsByIds}
              onUploadClick={() => fileInputRef.current?.click()}
              onRemoveId={removeItem}
              isOpen={isMobileQueueOpen}
              onToggleOpen={setIsMobileQueueOpen}
              onHeightChange={setMobileQueueCutPx}
              isDark={isDark}
              imageFit="cover"
              panelStyle={glassPanelStyle(isDark)}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default AnnualCollageEditor;
