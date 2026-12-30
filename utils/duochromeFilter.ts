// Authentic Polaroid Reclaimed / Duochrome film LUT + optical lens softness engine.
// - Filter intensity adjusts monochrome tonal contrast (never blending back original colors)
// - Optical lens MTF down-sampling + subtle dye-layer diffusion + highlight bloom + gentle lens vignette
//   recreates genuine Polaroid softness & lower digital sharpness without artificial noise.
// - Reclaimed Green accurately models real Polaroid split-tone chemistry:
//   deep forest emerald-teal shadows -> lush kelly-emerald mids -> vivid chartreuse-yellow highlights.

import { applyFastCanvasBlur } from './blurCanvas';

export type RgbTriplet = readonly [number, number, number];

export interface DuochromePreset {
  id: 'born_blue' | 'born_yellow' | 'born_green' | 'born_purple';
  /**
   * 5 tonal anchor stops mapped across luminance [0, 0.24, 0.50, 0.76, 1.0]:
   * [deep shadow, lower mid, midtone, upper mid, highlight]
   */
  stops: readonly [RgbTriplet, RgbTriplet, RgbTriplet, RgbTriplet, RgbTriplet];
  highContrast?: boolean;
}

const STOP_POSITIONS = [0, 0.24, 0.50, 0.76, 1.0] as const;

export const DUOCHROME_PRESETS: Record<DuochromePreset['id'], DuochromePreset> = {
  // Polaroid Reclaimed Blue / 重生蓝 (Blue 600 Reclaimed)：深邃午夜蓝黑底、高纯度青瓷海蓝中灰、透亮冰青白高光
  born_blue: {
    id: 'born_blue',
    stops: [
      [4, 15, 22],
      [6, 52, 74],
      [16, 128, 158],
      [98, 194, 212],
      [194, 232, 238],
    ],
  },
  // Polaroid Black & Yellow / 黑黄：高反差深黑暗部 + 高饱和浓郁金柠檬黄
  born_yellow: {
    id: 'born_yellow',
    highContrast: true,
    stops: [
      [9, 8, 4],
      [34, 29, 6],
      [186, 166, 10],
      [238, 220, 14],
      [254, 246, 56],
    ],
  },
  // Polaroid Reclaimed Green / 重生绿：深墨翠绿/蓝绿暗部 -> 鲜浓祖母绿中间调 -> 标志性荧光黄绿高光
  born_green: {
    id: 'born_green',
    stops: [
      [6, 22, 14],
      [12, 68, 36],
      [42, 148, 38],
      [158, 206, 26],
      [228, 232, 46],
    ],
  },
  // Polaroid Reclaimed Purple / 重生紫 (Purple 600 Reclaimed)：深邃靛蓝黑暗部 -> 浓郁紫罗兰中灰 -> 暖调粉紫薰衣草高光
  born_purple: {
    id: 'born_purple',
    stops: [
      [10, 14, 46],
      [26, 28, 98],
      [98, 52, 158],
      [164, 102, 198],
      [222, 178, 226],
    ],
  },
};

interface CachedLut {
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
}

const lutCache = new Map<string, CachedLut>();

function getDuochromeLut(preset: DuochromePreset, intensity: number): CachedLut {
  const safeInt = Math.max(0, Math.min(1, intensity));
  const quantStep = Math.round(safeInt * 100);
  const key = `${preset.id}_${quantStep}`;
  const existing = lutCache.get(key);
  if (existing) return existing;

  // Keep cache bounded
  if (lutCache.size > 240) {
    lutCache.clear();
  }

  const r = new Uint8Array(256);
  const g = new Uint8Array(256);
  const b = new Uint8Array(256);

  // Intensity controls monochrome contrast curve cleanly around midtones
  const contrastGain = preset.highContrast
    ? 0.72 + 0.80 * safeInt
    : 0.58 + 0.64 * safeInt;
  const sCurveMix = 0.15 + 0.55 * safeInt;

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const smooth = t * t * (3 - 2 * t);
    const sShaped = t * (1 - sCurveMix) + smooth * sCurveMix;
    const shaped = Math.max(0, Math.min(1, (sShaped - 0.5) * contrastGain + 0.5));

    let seg = 0;
    while (seg < STOP_POSITIONS.length - 2 && shaped > STOP_POSITIONS[seg + 1]) {
      seg++;
    }
    const startT = STOP_POSITIONS[seg];
    const endT = STOP_POSITIONS[seg + 1];
    const localT = endT > startT ? (shaped - startT) / (endT - startT) : 0;
    const clampedLocal = Math.max(0, Math.min(1, localT));

    const c0 = preset.stops[seg];
    const c1 = preset.stops[seg + 1];

    r[i] = Math.round(c0[0] + (c1[0] - c0[0]) * clampedLocal);
    g[i] = Math.round(c0[1] + (c1[1] - c0[1]) * clampedLocal);
    b[i] = Math.round(c0[2] + (c1[2] - c0[2]) * clampedLocal);
  }

  const built = { r, g, b };
  lutCache.set(key, built);
  return built;
}

/**
 * Simulates genuine Polaroid optics & integral film acutance:
 * 1) Caps effective optical sharpness (~680px lens MTF) so digital hyper-sharpness disappears
 *    consistently between preview and 4K export
 * 2) Applies subtle dye-layer diffusion across the full frame (no artificial pixel grain)
 * 3) Adds highlight-weighted optical halation bloom + gentle corner lens falloff
 */
export function buildPolaroidSoftCanvas(srcCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const maxDim = Math.max(w, h);

  // 1. Optical MTF resolution cap (~680px) removes digital oversharpening cleanly
  const opticalScale = Math.min(1, 680 / maxDim);
  const optW = Math.max(1, Math.round(w * opticalScale));
  const optH = Math.max(1, Math.round(h * opticalScale));
  const optCanvas = document.createElement('canvas');
  optCanvas.width = optW;
  optCanvas.height = optH;
  const optCtx = optCanvas.getContext('2d');
  if (optCtx) {
    optCtx.imageSmoothingEnabled = true;
    optCtx.imageSmoothingQuality = 'high';
    optCtx.drawImage(srcCanvas, 0, 0, optW, optH);
  }

  // 2. Subtle dye-layer diffusion across full frame
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dCtx = diffCanvas.getContext('2d');
  if (dCtx) {
    dCtx.imageSmoothingEnabled = true;
    dCtx.imageSmoothingQuality = 'high';
    dCtx.drawImage(optCanvas, 0, 0, w, h);
    const diffRadius = Math.max(1, Math.round(maxDim * 0.002));
    applyFastCanvasBlur(diffCanvas, diffRadius);
  }

  // 3. Highlight-weighted halation bloom on a tiny 256px buffer
  const glowScale = Math.min(1, 256 / maxDim);
  const gw = Math.max(1, Math.round(w * glowScale));
  const gh = Math.max(1, Math.round(h * glowScale));
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = gw;
  glowCanvas.height = gh;
  const gCtx = glowCanvas.getContext('2d', { willReadFrequently: true });
  if (gCtx) {
    gCtx.imageSmoothingEnabled = true;
    gCtx.imageSmoothingQuality = 'high';
    gCtx.drawImage(optCanvas, 0, 0, gw, gh);
    const gData = gCtx.getImageData(0, 0, gw, gh);
    const px = gData.data;
    for (let i = 0; i < px.length; i += 4) {
      px[i] = (px[i] * px[i]) >> 8;
      px[i + 1] = (px[i + 1] * px[i + 1]) >> 8;
      px[i + 2] = (px[i + 2] * px[i + 2]) >> 8;
    }
    gCtx.putImageData(gData, 0, 0);
    const glowRadius = Math.max(3, Math.round(Math.max(gw, gh) * 0.03));
    applyFastCanvasBlur(glowCanvas, glowRadius);
  }

  // 4. Composite optical base + dye diffusion + subtle halation + gentle lens corner falloff
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d');
  if (oCtx) {
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = 'high';
    oCtx.drawImage(optCanvas, 0, 0, w, h);

    oCtx.save();
    oCtx.globalAlpha = 0.78;
    oCtx.drawImage(diffCanvas, 0, 0, w, h);
    oCtx.restore();

    oCtx.save();
    oCtx.globalCompositeOperation = 'screen';
    oCtx.globalAlpha = 0.18;
    oCtx.drawImage(glowCanvas, 0, 0, w, h);
    oCtx.restore();

    // Subtle instant-lens corner falloff
    const cx = w * 0.5;
    const cy = h * 0.5;
    const outerR = Math.hypot(cx, cy);
    const vignette = oCtx.createRadialGradient(cx, cy, outerR * 0.42, cx, cy, outerR);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.75, 'rgba(0, 0, 0, 0.04)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
    oCtx.fillStyle = vignette;
    oCtx.fillRect(0, 0, w, h);
  }

  return outCanvas;
}

export function applyDuochromeToBuffer(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  preset: DuochromePreset,
  intensity: number
): void {
  const lut = getDuochromeLut(preset, intensity);
  const rLut = lut.r;
  const gLut = lut.g;
  const bLut = lut.b;

  for (let i = 0; i < src.length; i += 4) {
    const lum = (77 * src[i] + 150 * src[i + 1] + 29 * src[i + 2]) >> 8;
    dst[i] = rLut[lum];
    dst[i + 1] = gLut[lum];
    dst[i + 2] = bLut[lum];
    dst[i + 3] = src[i + 3];
  }
}

export function applyDuochromeToCanvas(
  canvas: HTMLCanvasElement,
  preset: DuochromePreset,
  intensity: number,
  options?: { withOpticalSoftness?: boolean }
): void {
  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return;

  const targetCanvas = options?.withOpticalSoftness ? buildPolaroidSoftCanvas(canvas) : canvas;
  const tCtx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!tCtx) return;

  const imgData = tCtx.getImageData(0, 0, w, h);
  applyDuochromeToBuffer(imgData.data, imgData.data, preset, intensity);

  const outCtx = canvas.getContext('2d');
  if (!outCtx) return;
  outCtx.putImageData(imgData, 0, 0);
}
