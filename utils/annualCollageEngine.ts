// Annual Gradient Collage Engine (DOM layer)
// Re-exports pure CIELAB solver, presets, and live preview pixel generator from annualCollageSolver.
// Runs global optimization off the main thread in a Web Worker to keep UI 100% responsive.

import {
  CollageGridConfig,
  PhotoColorProfile,
} from './annualCollageSolver';
import { analyzePixelBuffer } from './annualCollageAnalyzer';

export type {
  LabColor,
  PhotoEdgeColors,
  PhotoColorProfile,
  GradientMode,
  GradientPresetId,
  GradientPreset,
  CollageGridConfig,
  CellTarget,
} from './annualCollageSolver';

export {
  GRADIENT_PRESETS,
  DEFAULT_GRID_CONFIG,
  getGradientPreset,
  rgbToLab,
  labToRgb,
  deltaESq,
  labToHueDeg,
  circularHueDiff,
  buildTargetGrid,
  computeGradientPreviewPixels,
  optimizeCollagePlacementSync,
} from './annualCollageSolver';

export type CollageTileAspectId =
  | '1:1'
  | '8.8:10.8'
  | '5.4:6.7'
  | '54:86'
  | '72:86'
  | '108:86'
  | '3:4'
  | '4:3'
  | '2:3'
  | '3:2'
  | '9:16'
  | '16:9';

export const COLLAGE_TILE_ASPECTS: ReadonlyArray<{
  id: CollageTileAspectId;
  label: string;
  sub: string;
  ratio: number;
  group: 'instant' | 'photo';
}> = [
  // 拍立得 / 一次成像相纸
  { id: '1:1', label: '1:1', sub: '方形', ratio: 1, group: 'instant' },
  { id: '8.8:10.8', label: 'i-Type', sub: '8.8×10.8', ratio: 8.8 / 10.8, group: 'instant' },
  { id: '5.4:6.7', label: 'Go', sub: '5.4×6.7', ratio: 5.4 / 6.7, group: 'instant' },
  { id: '54:86', label: 'Mini', sub: '54×86', ratio: 54 / 86, group: 'instant' },
  { id: '72:86', label: 'SQ', sub: '72×86', ratio: 72 / 86, group: 'instant' },
  { id: '108:86', label: 'Wide', sub: '108×86', ratio: 108 / 86, group: 'instant' },
  // 常规照片比例
  { id: '3:4', label: '3:4', sub: '竖版', ratio: 3 / 4, group: 'photo' },
  { id: '4:3', label: '4:3', sub: '横版', ratio: 4 / 3, group: 'photo' },
  { id: '2:3', label: '2:3', sub: '竖版', ratio: 2 / 3, group: 'photo' },
  { id: '3:2', label: '3:2', sub: '横版', ratio: 3 / 2, group: 'photo' },
  { id: '9:16', label: '9:16', sub: '竖屏', ratio: 9 / 16, group: 'photo' },
  { id: '16:9', label: '16:9', sub: '宽屏', ratio: 16 / 9, group: 'photo' },
];

export type CollageFitMode = 'cover' | 'contain';

export interface PhotoCropState {
  zoom: number;
  normX: number;
  normY: number;
  aspectRatio: number;
}

export interface CollageRenderConfig {
  cols: number;
  rows: number;
  cellSize: number;
  tileAspectRatio: number;
  fitMode: CollageFitMode;
  gapPx: number;
  paddingPx: number;
  bgColor: string;
}

export interface CollagePhotoAsset {
  id: string;
  width: number;
  height: number;
  /** Full-res image element, loaded lazily on demand for export / high-zoom crop analysis */
  source?: HTMLImageElement;
  /** Lightweight cached canvas fallback for fast interactive preview redraws */
  previewCanvas?: HTMLCanvasElement;
  /** Zero-copy GPU-ready preview bitmap generated off the main thread by import worker */
  previewBitmap?: ImageBitmap;
  profile: PhotoColorProfile;
  cropState?: PhotoCropState;
}

// ---------------- Helpers & Non-Destructive Crop ----------------

export function supportsWorkerImageImport(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas !== 'undefined'
  );
}

export function loadImageElementFromUrl(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

type DrawablePhotoSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

function getDrawableSize(src: DrawablePhotoSource, fallbackW: number, fallbackH: number): {
  w: number;
  h: number;
} {
  if (src instanceof HTMLImageElement) {
    return {
      w: Math.max(1, src.naturalWidth || src.width || fallbackW || 1),
      h: Math.max(1, src.naturalHeight || src.height || fallbackH || 1),
    };
  }
  return {
    w: Math.max(1, src.width || fallbackW || 1),
    h: Math.max(1, src.height || fallbackH || 1),
  };
}

function drawCroppedImageToRect(
  ctx: CanvasRenderingContext2D,
  img: DrawablePhotoSource,
  iw: number,
  ih: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  crop: PhotoCropState
): void {
  const imgRatio = iw / Math.max(1, ih);
  const boxRatio = dw / Math.max(1, dh);
  let baseW: number;
  let baseH: number;
  if (imgRatio > boxRatio) {
    baseH = dh;
    baseW = baseH * imgRatio;
  } else {
    baseW = dw;
    baseH = baseW / Math.max(1e-6, imgRatio);
  }
  const zoom = Math.max(1, Math.min(3, crop.zoom));
  const drawW = baseW * zoom;
  const drawH = baseH * zoom;
  const maxOffX = Math.max(0, (drawW - dw) * 0.5);
  const maxOffY = Math.max(0, (drawH - dh) * 0.5);
  const offX = Math.max(-maxOffX, Math.min(maxOffX, crop.normX * drawW));
  const offY = Math.max(-maxOffY, Math.min(maxOffY, crop.normY * drawH));

  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, dw, dh);
  ctx.clip();
  ctx.drawImage(
    img,
    dx + dw * 0.5 + offX - drawW * 0.5,
    dy + dh * 0.5 + offY - drawH * 0.5,
    drawW,
    drawH
  );
  ctx.restore();
}

/** Create lightweight cached canvas for smooth interactive preview rendering (400 tiles in <15ms). */
export function createPreviewCanvas(img: HTMLImageElement, maxDim = 200): HTMLCanvasElement {
  const nw = img.naturalWidth || img.width || 1;
  const nh = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDim / Math.max(nw, nh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(nw * scale));
  c.height = Math.max(1, Math.round(nh * scale));
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(img, 0, 0, c.width, c.height);
  }
  return c;
}

export function analyzePhotoColor(
  id: string,
  img: DrawablePhotoSource,
  cropState?: PhotoCropState
): PhotoColorProfile {
  const MAX_SIDE = 96;
  const { w: nw, h: nh } = getDrawableSize(img, 1, 1);
  let w: number;
  let h: number;

  const canvas = document.createElement('canvas');
  let ctx: CanvasRenderingContext2D;

  if (cropState && cropState.aspectRatio > 0) {
    const ar = cropState.aspectRatio;
    if (ar >= 1) {
      w = MAX_SIDE;
      h = Math.max(8, Math.round(MAX_SIDE / ar));
    } else {
      h = MAX_SIDE;
      w = Math.max(8, Math.round(MAX_SIDE * ar));
    }
    canvas.width = w;
    canvas.height = h;
    ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    drawCroppedImageToRect(ctx, img, nw, nh, 0, 0, w, h, cropState);
  } else {
    const scale = Math.min(1, MAX_SIDE / Math.max(nw, nh));
    w = Math.max(8, Math.round(nw * scale));
    h = Math.max(8, Math.round(nh * scale));
    canvas.width = w;
    canvas.height = h;
    ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
  }

  const { data } = ctx.getImageData(0, 0, w, h);
  return analyzePixelBuffer(id, data, w, h);
}

// ---------------- Web Worker Orchestrator (Zero Main-Thread Stutter) ----------------

let sharedWorker: Worker | null = null;
let nextJobId = 1;

function getOrCreateWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!sharedWorker) {
    try {
      sharedWorker = new Worker(new URL('./annualCollageWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }
  }
  return sharedWorker;
}

export function terminateActiveOptimizationWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}

export function optimizeCollagePlacement(
  profiles: PhotoColorProfile[],
  cfg: CollageGridConfig,
  onProgress?: (pct: number, stageText: string) => void,
  signal?: AbortSignal
): Promise<Int32Array> {
  const m = cfg.cols * cfg.rows;
  if (profiles.length === 0 || m === 0) {
    return Promise.resolve(new Int32Array(m).fill(-1));
  }

  const worker = getOrCreateWorker();
  if (!worker) {
    // Graceful non-worker fallback
    return import('./annualCollageSolver').then(({ optimizeCollagePlacementSync }) =>
      optimizeCollagePlacementSync(profiles, cfg, onProgress, () => Boolean(signal?.aborted))
    );
  }

  const jobId = nextJobId++;

  return new Promise<Int32Array>((resolve, reject) => {
    const cleanup = () => {
      worker.removeEventListener('message', handleMsg);
      worker.removeEventListener('error', handleErr);
      signal?.removeEventListener('abort', handleAbort);
    };

    const handleMsg = (e: MessageEvent) => {
      const data = e.data;
      if (!data || data.jobId !== jobId) return;
      if (data.type === 'progress') {
        onProgress?.(data.pct, data.stage);
      } else if (data.type === 'done') {
        cleanup();
        resolve(data.grid instanceof Int32Array ? data.grid : new Int32Array(data.grid));
      }
    };

    const handleErr = (err: ErrorEvent) => {
      cleanup();
      reject(err.error || new Error(err.message || '优化计算出错'));
    };

    const handleAbort = () => {
      cleanup();
      // Terminate worker immediately if aborted during heavy Hungarian loop so CPU frees right away
      terminateActiveOptimizationWorker();
      resolve(new Int32Array(0));
    };

    worker.addEventListener('message', handleMsg);
    worker.addEventListener('error', handleErr);
    signal?.addEventListener('abort', handleAbort, { once: true });

    worker.postMessage({ jobId, profiles, cfg });
  });
}

// ---------------- Grid Dimension Helper ----------------

export function suggestAutoGrid(count: number): { cols: number; rows: number } {
  if (count <= 0) return { cols: 20, rows: 20 };
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  return { cols, rows };
}

/**
 * Compute a tight, balanced rectangular grid (cols * rows <= count) so zero cells remain empty.
 * Leftover photos (count - cols * rows) are excluded and shown grayed out in the queue.
 */
export function suggestFullGrid(count: number): { cols: number; rows: number } {
  if (count <= 0) return { cols: 1, rows: 1 };
  if (count === 1) return { cols: 1, rows: 1 };
  if (count <= 3) return { cols: count, rows: 1 };

  const maxAspect = count >= 20 ? 1.75 : 2.2;
  let bestCols = Math.floor(Math.sqrt(count));
  let bestRows = Math.floor(count / bestCols);
  let bestUsed = bestCols * bestRows;
  let bestDiff = Math.abs(bestCols - bestRows);

  const maxR = Math.min(40, Math.floor(Math.sqrt(count)));
  for (let r = 1; r <= maxR; r++) {
    const c = Math.min(40, Math.floor(count / r));
    if (c < 1) continue;
    const aspect = Math.max(c / r, r / c);
    if (aspect > maxAspect) continue;
    const used = c * r;
    const diff = Math.abs(c - r);
    if (used > bestUsed || (used === bestUsed && diff < bestDiff)) {
      bestUsed = used;
      bestCols = Math.max(c, r);
      bestRows = Math.min(c, r);
      bestDiff = diff;
    }
  }

  return { cols: Math.max(1, bestCols), rows: Math.max(1, bestRows) };
}

// ---------------- Seamless High-Resolution Canvas Renderer ----------------

export const MAX_CANVAS_SIDE = 16384;
export const MAX_JPG_BYTES = 150 * 1024 * 1024;

export function computeOutputDimensions(cfg: CollageRenderConfig): {
  width: number;
  height: number;
  effectiveCellW: number;
  effectiveCellH: number;
  effectiveCellSize: number;
  wasClamped: boolean;
} {
  const ar = Math.max(0.2, cfg.tileAspectRatio || 1);
  const rawCellW = cfg.cellSize;
  const rawCellH = cfg.cellSize / ar;
  const rawW = cfg.paddingPx * 2 + cfg.cols * rawCellW + Math.max(0, cfg.cols - 1) * cfg.gapPx;
  const rawH = cfg.paddingPx * 2 + cfg.rows * rawCellH + Math.max(0, cfg.rows - 1) * cfg.gapPx;
  const MAX_PIXELS = 160_000_000;
  const sideScale = Math.min(1, MAX_CANVAS_SIDE / Math.max(1, rawW, rawH));
  const areaScale = Math.min(1, Math.sqrt(MAX_PIXELS / Math.max(1, rawW * rawH)));
  const scale = Math.min(sideScale, areaScale);
  if (scale >= 0.999) {
    return {
      width: Math.round(rawW),
      height: Math.round(rawH),
      effectiveCellW: rawCellW,
      effectiveCellH: rawCellH,
      effectiveCellSize: cfg.cellSize,
      wasClamped: false,
    };
  }
  const effectiveCellW = Math.max(16, Math.floor(rawCellW * scale));
  const effectiveCellH = Math.max(16, Math.round(effectiveCellW / ar));
  return {
    width: Math.round(
      cfg.paddingPx * 2 + cfg.cols * effectiveCellW + Math.max(0, cfg.cols - 1) * cfg.gapPx
    ),
    height: Math.round(
      cfg.paddingPx * 2 + cfg.rows * effectiveCellH + Math.max(0, cfg.rows - 1) * cfg.gapPx
    ),
    effectiveCellW,
    effectiveCellH,
    effectiveCellSize: effectiveCellW,
    wasClamped: true,
  };
}

/**
 * Draw collage onto canvas. Pass useFastPreview=true for interactive live preview
 * (uses cached lightweight canvases so 400 photos paint in <15ms);
 * omit or pass false when exporting lossless PNG / high-quality JPG.
 */
export function drawCollageToCanvas(
  canvas: HTMLCanvasElement,
  assets: CollagePhotoAsset[],
  placement: Int32Array,
  cfg: CollageRenderConfig,
  useFastPreview = false
): void {
  const dims = computeOutputDimensions(cfg);
  const { width, height, effectiveCellW, effectiveCellH } = dims;
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = useFastPreview ? 'medium' : 'high';
  ctx.fillStyle = cfg.bgColor || '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const isSeamless = cfg.gapPx === 0;
  const total = cfg.cols * cfg.rows;
  for (let slot = 0; slot < total; slot++) {
    const idx = placement[slot];
    if (idx === undefined || idx < 0 || idx >= assets.length) continue;
    const asset = assets[idx];
    const r = Math.floor(slot / cfg.cols);
    const c = slot % cfg.cols;

    const x0 = isSeamless
      ? Math.round(cfg.paddingPx + c * effectiveCellW)
      : cfg.paddingPx + c * (effectiveCellW + cfg.gapPx);
    const x1 = isSeamless
      ? Math.round(cfg.paddingPx + (c + 1) * effectiveCellW)
      : x0 + effectiveCellW;
    const y0 = isSeamless
      ? Math.round(cfg.paddingPx + r * effectiveCellH)
      : cfg.paddingPx + r * (effectiveCellH + cfg.gapPx);
    const y1 = isSeamless
      ? Math.round(cfg.paddingPx + (r + 1) * effectiveCellH)
      : y0 + effectiveCellH;
    const cellW = Math.max(1, x1 - x0);
    const cellH = Math.max(1, y1 - y0);

    const drawSource: DrawablePhotoSource | undefined = useFastPreview
      ? asset.previewBitmap || asset.previewCanvas || asset.source
      : asset.source || asset.previewBitmap || asset.previewCanvas;
    if (!drawSource) continue;
    const { w: iw, h: ih } = getDrawableSize(drawSource, asset.width, asset.height);
    const cellRatio = cellW / cellH;

    if (asset.cropState && Math.abs(asset.cropState.aspectRatio - cellRatio) <= 0.025) {
      drawCroppedImageToRect(ctx, drawSource, iw, ih, x0, y0, cellW, cellH, asset.cropState);
      continue;
    }

    if (cfg.fitMode === 'cover') {
      const scale = Math.max(cellW / iw, cellH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = x0 + (cellW - dw) * 0.5;
      const dy = y0 + (cellH - dh) * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, cellW, cellH);
      ctx.clip();
      ctx.drawImage(drawSource, dx, dy, dw, dh);
      ctx.restore();
    } else {
      const fitScale = Math.min(cellW / iw, cellH / ih);
      const dw = iw * fitScale;
      const dh = ih * fitScale;
      const dx = x0 + (cellW - dw) * 0.5;
      const dy = y0 + (cellH - dh) * 0.5;
      ctx.drawImage(drawSource, dx, dy, dw, dh);
    }
  }
}

export async function exportCollagePng(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) throw new Error('PNG 导出失败，请适当降低单格分辨率后重试。');
  return blob;
}

export async function exportCollageJpg(
  canvas: HTMLCanvasElement
): Promise<{ blob: Blob; quality: number }> {
  const qualities = [0.96, 0.92, 0.88, 0.82, 0.75];
  for (const q of qualities) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', q)
    );
    if (!blob) continue;
    if (blob.size <= MAX_JPG_BYTES) {
      return { blob, quality: q };
    }
  }
  const last = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.68)
  );
  if (!last) throw new Error('JPG 导出失败，请适当降低单格分辨率后重试。');
  return { blob: last, quality: 0.68 };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
