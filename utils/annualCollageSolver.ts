// Pure DOM-free CIELAB color solver shared between main thread and Web Worker.
// Computes Linear / Radial / Conic target gradient fields, exact Hungarian assignment,
// 2D simulated annealing neighborhood optimization, and live LAB->sRGB preview pixels.

import type { SharedGradientSpec } from './gradientCodeCodec';
import { hexToRgb } from './gradientCodeCodec';

export interface LabColor {
  l: number; // 0..100
  a: number; // ~ -128..127
  b: number; // ~ -128..127
}

export interface PhotoEdgeColors {
  top: LabColor;
  right: LabColor;
  bottom: LabColor;
  left: LabColor;
}

export interface PhotoColorProfile {
  id: string;
  dominant: LabColor;
  mean: LabColor;
  hue: number;
  chroma: number;
  lightness: number;
  saturation: number;
  colorfulRatio: number;
  hasWhiteFrame: boolean;
  frameAreaRatio: number;
  contentBox: [number, number, number, number];
  edges: PhotoEdgeColors;
  quadrants: [LabColor, LabColor, LabColor, LabColor];
}

export type GradientMode = 'linear' | 'radial' | 'conic';

export type GradientPresetId =
  | 'rainbow'
  | 'sunset'
  | 'ocean'
  | 'radial_sun'
  | 'radial_aqua'
  | 'conic_wheel'
  | 'conic_forest'
  | 'custom';

export interface GradientPreset {
  id: Exclude<GradientPresetId, 'custom'>;
  label: string;
  mode: GradientMode;
  modeLabel: string;
  /** Hue stops [t ∈ 0..1, hueDeg in CIELAB] */
  hueStops: ReadonlyArray<[number, number]>;
  /** Chroma multiplier */
  chromaScale: number;
  /** Middle-band vividness peak strength */
  vividBell: number;
  /** Wrap hue cyclically for conic rings */
  cyclicHue?: boolean;
  isMono?: boolean;
}

export const GRADIENT_PRESETS: ReadonlyArray<GradientPreset> = [
  {
    id: 'rainbow',
    label: '彩虹',
    mode: 'linear',
    modeLabel: '线性',
    hueStops: [
      [0.0, 26],
      [0.16, 56],
      [0.32, 96],
      [0.5, 146],
      [0.67, 198],
      [0.83, 258],
      [1.0, 314],
    ],
    chromaScale: 1.0,
    vividBell: 0.68,
  },
  {
    id: 'sunset',
    label: '日落',
    mode: 'linear',
    modeLabel: '线性',
    hueStops: [
      [0.0, 355],
      [0.24, 24],
      [0.5, 54],
      [0.76, 86],
      [1.0, 305],
    ],
    chromaScale: 0.96,
    vividBell: 0.56,
  },
  {
    id: 'ocean',
    label: '青蓝',
    mode: 'linear',
    modeLabel: '线性',
    hueStops: [
      [0.0, 178],
      [0.33, 204],
      [0.66, 238],
      [1.0, 276],
    ],
    chromaScale: 0.88,
    vividBell: 0.52,
  },
  {
    id: 'radial_sun',
    label: '暖阳',
    mode: 'radial',
    modeLabel: '径向',
    hueStops: [
      [0.0, 88],
      [0.36, 54],
      [0.68, 22],
      [1.0, 310],
    ],
    chromaScale: 0.96,
    vividBell: 0.48,
  },
  {
    id: 'radial_aqua',
    label: '极光',
    mode: 'radial',
    modeLabel: '径向',
    hueStops: [
      [0.0, 168],
      [0.38, 198],
      [0.7, 238],
      [1.0, 278],
    ],
    chromaScale: 0.9,
    vividBell: 0.46,
  },
  {
    id: 'conic_wheel',
    label: '色轮',
    mode: 'conic',
    modeLabel: '色轮',
    hueStops: [
      [0.0, 26],
      [0.16, 58],
      [0.32, 98],
      [0.48, 148],
      [0.64, 200],
      [0.8, 258],
      [0.92, 318],
      [1.0, 386],
    ],
    chromaScale: 1.0,
    vividBell: 0.42,
    cyclicHue: true,
  },
  {
    id: 'conic_forest',
    label: '森环',
    mode: 'conic',
    modeLabel: '色轮',
    hueStops: [
      [0.0, 102],
      [0.33, 146],
      [0.66, 198],
      [1.0, 248],
    ],
    chromaScale: 0.84,
    vividBell: 0.4,
    cyclicHue: true,
  },
];

export function getGradientPreset(id: GradientPresetId): GradientPreset {
  return GRADIENT_PRESETS.find((p) => p.id === id) || GRADIENT_PRESETS[0];
}

export interface CollageGridConfig {
  cols: number;
  rows: number;
  gradientPreset: GradientPresetId;
  customGradient?: SharedGradientSpec | null;
  hueWeight: number;
  toneWeight: number;
  neighborWeight: number;
  hueOffsetDeg: number;
  invertLightness: boolean;
}

export const DEFAULT_GRID_CONFIG: CollageGridConfig = {
  cols: 20,
  rows: 20,
  gradientPreset: 'rainbow',
  customGradient: null,
  hueWeight: 1.0,
  toneWeight: 0.9,
  neighborWeight: 0.85,
  hueOffsetDeg: 0,
  invertLightness: false,
};

// ---------------- Color Space Conversion (sRGB <-> Linear <-> XYZ D65 <-> CIELAB) ----------------

const SRGB_TO_LINEAR_LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LINEAR_LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const LAB_EPS = 216 / 24389;
const LAB_KAPPA = 24389 / 27;

function labF(t: number): number {
  return t > LAB_EPS ? Math.cbrt(t) : (LAB_KAPPA * t + 16) / 116;
}

export function rgbToLab(r: number, g: number, b: number): LabColor {
  const lr = SRGB_TO_LINEAR_LUT[r & 255];
  const lg = SRGB_TO_LINEAR_LUT[g & 255];
  const lb = SRGB_TO_LINEAR_LUT[b & 255];

  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = (0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb) / 1.0;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;

  const fx = labF(x);
  const fy = labF(y);
  const fz = labF(z);

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

function linearToSrgb(c: number): number {
  const v = c <= 0 ? 0 : c >= 1 ? 1 : c;
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

export function labToRgb(l: number, a: number, b: number): [number, number, number] {
  const fy = (l + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;

  const fx3 = fx * fx * fx;
  const fy3 = fy * fy * fy;
  const fz3 = fz * fz * fz;

  const xr = fx3 > LAB_EPS ? fx3 : (116 * fx - 16) / LAB_KAPPA;
  const yr = l > LAB_KAPPA * LAB_EPS ? fy3 : l / LAB_KAPPA;
  const zr = fz3 > LAB_EPS ? fz3 : (116 * fz - 16) / LAB_KAPPA;

  const X = xr * 0.95047;
  const Y = yr * 1.0;
  const Z = zr * 1.08883;

  const lr = 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z;
  const lg = -0.969266 * X + 1.8760108 * Y + 0.041556 * Z;
  const lb = 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z;

  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

export function deltaESq(c1: LabColor, c2: LabColor): number {
  const dl = c1.l - c2.l;
  const da = c1.a - c2.a;
  const db = c1.b - c2.b;
  return dl * dl + da * da + db * db;
}

export function labToHueDeg(a: number, b: number): number {
  const deg = (Math.atan2(b, a) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function circularHueDiff(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

// ---------------- Target Field Generator (Linear / Radial / Conic) ----------------

function sampleHueFromStops(
  tInput: number,
  stops: ReadonlyArray<[number, number]>,
  offsetDeg: number,
  cyclic = false
): number {
  const t = cyclic ? ((tInput % 1) + 1) % 1 : Math.max(0, Math.min(1, tInput));
  let h = stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [u0, h0] = stops[i];
    const [u1, h1] = stops[i + 1];
    if (t >= u0 && t <= u1) {
      const f = (t - u0) / Math.max(1e-6, u1 - u0);
      if (cyclic) {
        h = h0 + (h1 - h0) * f;
      } else {
        let diff = ((h1 - h0 + 540) % 360) - 180;
        if (stops.length > 4 && i === 0 && h0 < 60 && h1 > h0) diff = h1 - h0;
        h = h0 + diff * f;
      }
      break;
    }
  }
  return ((h + offsetDeg) % 360 + 360) % 360;
}

export interface CellTarget {
  l: number;
  a: number;
  b: number;
  hue: number;
  chroma: number;
  isMono: boolean;
}

function sampleFieldAt(
  u: number,
  vRaw: number,
  preset: GradientPreset,
  minL: number,
  maxL: number,
  maxC: number,
  cfg: CollageGridConfig
): CellTarget {
  const isMono = Boolean(preset.isMono);
  const spanL = Math.max(18, maxL - minL);
  // Let sliders visibly shape the live target field as well as the optimization cost
  const toneScale = Math.max(0.1, Math.min(1.5, cfg.toneWeight));
  const hueScale = Math.max(0, Math.min(1.5, cfg.hueWeight));
  const midL = (minL + maxL) * 0.5;
  const effSpan = Math.min(86, spanL * (0.28 + 0.72 * (toneScale / 1.0)));
  const effMinL = Math.max(6, midL - effSpan * 0.5);
  const effMaxL = Math.min(96, midL + effSpan * 0.5);

  const effChromaBase = maxC * preset.chromaScale * Math.min(1.25, 0.12 + 0.88 * (hueScale / 1.0));

  let tLight: number;
  let tHue: number;
  let bell: number;

  if (preset.mode === 'radial') {
    const dx = u * 2 - 1;
    const dy = vRaw * 2 - 1;
    const dist = Math.min(1, Math.hypot(dx, dy) / Math.SQRT2);
    tLight = cfg.invertLightness ? 1 - dist : dist;
    tHue = dist;
    bell = Math.exp(-Math.pow((dist - 0.48) / 0.36, 2));
  } else if (preset.mode === 'conic') {
    const dx = u * 2 - 1;
    const dy = vRaw * 2 - 1;
    const dist = Math.min(1, Math.hypot(dx, dy) / Math.SQRT2);
    const angle = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
    tHue = angle;
    // Brighter core fading richer toward rim (or inverted)
    tLight = cfg.invertLightness ? 1 - dist * 0.92 : dist * 0.92;
    bell = Math.max(0.25, Math.min(1, 0.3 + dist * 0.85));
  } else {
    // Linear: horizontal hue, vertical bright -> dark with vivid middle band
    tLight = cfg.invertLightness ? 1 - vRaw : vRaw;
    tHue = u;
    bell = Math.exp(-Math.pow((vRaw - 0.5) / 0.34, 2));
  }

  const targetL = effMaxL - tLight * (effMaxL - effMinL);
  const targetC = isMono
    ? 0
    : effChromaBase * (1 - preset.vividBell + preset.vividBell * bell);

  const hue = sampleHueFromStops(tHue, preset.hueStops, cfg.hueOffsetDeg, preset.cyclicHue);
  const rad = (hue * Math.PI) / 180;

  return {
    l: targetL,
    a: isMono ? 0 : Math.cos(rad) * targetC,
    b: isMono ? 0 : Math.sin(rad) * targetC,
    hue,
    chroma: targetC,
    isMono,
  };
}

interface LabStop {
  offset: number; // 0..1
  l: number;
  a: number;
  b: number;
}

function prepareCustomLabStops(spec: SharedGradientSpec): LabStop[] {
  const sorted = [...spec.stops].sort((a, b) => a.offset - b.offset);
  return sorted.map((s) => {
    const [r, g, b] = hexToRgb(s.color);
    const lab = rgbToLab(r, g, b);
    return {
      offset: Math.max(0, Math.min(1, s.offset / 100)),
      l: lab.l,
      a: lab.a,
      b: lab.b,
    };
  });
}

function sampleLabStops(tInput: number, stops: LabStop[], cyclic: boolean): LabColor {
  const t = cyclic ? ((tInput % 1) + 1) % 1 : Math.max(0, Math.min(1, tInput));
  if (stops.length === 0) return { l: 50, a: 0, b: 0 };
  if (stops.length === 1) return { l: stops[0].l, a: stops[0].a, b: stops[0].b };

  if (t <= stops[0].offset) {
    if (!cyclic) return { l: stops[0].l, a: stops[0].a, b: stops[0].b };
    const last = stops[stops.length - 1];
    const span = 1 - last.offset + stops[0].offset;
    const f = span > 1e-6 ? (t + 1 - last.offset) / span : 0;
    return {
      l: last.l + (stops[0].l - last.l) * f,
      a: last.a + (stops[0].a - last.a) * f,
      b: last.b + (stops[0].b - last.b) * f,
    };
  }

  for (let i = 0; i < stops.length - 1; i++) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (t >= s0.offset && t <= s1.offset) {
      const f = (t - s0.offset) / Math.max(1e-6, s1.offset - s0.offset);
      return {
        l: s0.l + (s1.l - s0.l) * f,
        a: s0.a + (s1.a - s0.a) * f,
        b: s0.b + (s1.b - s0.b) * f,
      };
    }
  }

  const last = stops[stops.length - 1];
  if (!cyclic) return { l: last.l, a: last.a, b: last.b };
  const first = stops[0];
  const span = 1 - last.offset + first.offset;
  const f = span > 1e-6 ? (t - last.offset) / span : 0;
  return {
    l: last.l + (first.l - last.l) * f,
    a: last.a + (first.a - last.a) * f,
    b: last.b + (first.b - last.b) * f,
  };
}

function sampleCustomFieldAt(
  u: number,
  vRaw: number,
  spec: SharedGradientSpec,
  labStops: LabStop[],
  cfg: CollageGridConfig
): CellTarget {
  const angleRad = ((spec.angle || 0) * Math.PI) / 180;
  let t: number;
  if (spec.type === 'radial') {
    const dx = u * 2 - 1;
    const dy = vRaw * 2 - 1;
    t = Math.min(1, Math.hypot(dx, dy) / Math.SQRT2);
  } else if (spec.type === 'conic') {
    const dx = u * 2 - 1;
    const dy = vRaw * 2 - 1;
    // Match CSS conic-gradient(from <angle>deg): 0deg is top (12 o'clock), clockwise
    const rawAng = Math.atan2(dx, -dy);
    const shifted = (rawAng - angleRad) / (Math.PI * 2);
    t = ((shifted % 1) + 1) % 1;
  } else {
    // Match CSS linear-gradient(<angle>deg): 0deg bottom->top, 90deg left->right, 180deg top->bottom
    const vx = Math.sin(angleRad);
    const vy = -Math.cos(angleRad);
    const proj = (u - 0.5) * vx + (vRaw - 0.5) * vy;
    const halfLen = 0.5 * (Math.abs(vx) + Math.abs(vy));
    t = halfLen > 1e-6 ? Math.max(0, Math.min(1, 0.5 + proj / (2 * halfLen))) : 0.5;
  }

  const base = sampleLabStops(t, labStops, spec.type === 'conic');
  const hueScale = Math.max(0, Math.min(1.5, cfg.hueWeight));
  const toneScale = Math.max(0.1, Math.min(1.5, cfg.toneWeight));

  // Rotate (a*, b*) by hueOffsetDeg
  const rotRad = (cfg.hueOffsetDeg * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const chromaMult = 0.15 + 0.85 * hueScale;
  const aRot = (base.a * cosR - base.b * sinR) * chromaMult;
  const bRot = (base.a * sinR + base.b * cosR) * chromaMult;

  const rawL = cfg.invertLightness ? 100 - base.l : base.l;
  const targetL = Math.max(4, Math.min(98, 50 + (rawL - 50) * (0.3 + 0.7 * toneScale)));
  const chroma = Math.hypot(aRot, bRot);

  return {
    l: targetL,
    a: aRot,
    b: bRot,
    hue: labToHueDeg(aRot, bRot),
    chroma,
    isMono: chroma < 4,
  };
}

export function buildTargetGrid(
  cols: number,
  rows: number,
  profiles: PhotoColorProfile[],
  cfg: CollageGridConfig
): CellTarget[] {
  const useCustom =
    cfg.gradientPreset === 'custom' &&
    Boolean(cfg.customGradient) &&
    (cfg.customGradient?.stops.length ?? 0) >= 2;
  const customSpec = useCustom ? cfg.customGradient! : null;
  const customLabStops = customSpec ? prepareCustomLabStops(customSpec) : [];

  const preset = getGradientPreset(cfg.gradientPreset);
  const ls = profiles.map((p) => p.lightness).sort((x, y) => x - y);
  const cs = profiles.map((p) => p.chroma).sort((x, y) => x - y);
  const minL = ls.length > 0 ? ls[Math.floor(ls.length * 0.05)] : 15;
  const maxL = ls.length > 0 ? ls[Math.floor(ls.length * 0.95)] : 90;
  const maxC = cs.length > 0 ? Math.max(28, cs[Math.floor(cs.length * 0.94)]) : 65;

  const total = cols * rows;
  const targets: CellTarget[] = new Array(total);
  for (let r = 0; r < rows; r++) {
    const vRaw = rows > 1 ? r / (rows - 1) : 0.5;
    for (let c = 0; c < cols; c++) {
      const u = cols > 1 ? c / (cols - 1) : 0.5;
      targets[r * cols + c] = customSpec
        ? sampleCustomFieldAt(u, vRaw, customSpec, customLabStops, cfg)
        : sampleFieldAt(u, vRaw, preset, minL, maxL, maxC, cfg);
    }
  }
  return targets;
}

/** Generate live RGBA pixel buffer illustrating the exact CIELAB target field for the settings preview window. */
export function computeGradientPreviewPixels(
  width: number,
  height: number,
  cfg: CollageGridConfig
): Uint8ClampedArray {
  const useCustom =
    cfg.gradientPreset === 'custom' &&
    Boolean(cfg.customGradient) &&
    (cfg.customGradient?.stops.length ?? 0) >= 2;
  const customSpec = useCustom ? cfg.customGradient! : null;
  const customLabStops = customSpec ? prepareCustomLabStops(customSpec) : [];

  const preset = getGradientPreset(cfg.gradientPreset);
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const vRaw = height > 1 ? y / (height - 1) : 0.5;
    for (let x = 0; x < width; x++) {
      const u = width > 1 ? x / (width - 1) : 0.5;
      const t = customSpec
        ? sampleCustomFieldAt(u, vRaw, customSpec, customLabStops, cfg)
        : sampleFieldAt(u, vRaw, preset, 14, 92, 64, cfg);
      const [r, g, b] = labToRgb(t.l, t.a, t.b);
      const o = (y * width + x) * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
  }
  return out;
}

// ---------------- Hungarian Linear Assignment + 2D Simulated Annealing ----------------

function solveHungarian(
  cost: Float32Array,
  n: number,
  m: number,
  onStep?: (ratio: number) => void,
  shouldAbort?: () => boolean
): Int32Array | null {
  const u = new Float64Array(n + 1);
  const v = new Float64Array(m + 1);
  const p = new Int32Array(m + 1);
  const way = new Int32Array(m + 1);
  const minv = new Float64Array(m + 1);
  const used = new Uint8Array(m + 1);

  const reportEvery = Math.max(4, Math.floor(n / 18));

  for (let i = 1; i <= n; i++) {
    if (shouldAbort?.()) return null;
    p[0] = i;
    let j0 = 0;
    minv.fill(Infinity);
    used.fill(0);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      const rowI0 = (i0 - 1) * m;
      for (let j = 1; j <= m; j++) {
        if (!used[j]) {
          const cur = cost[rowI0 + (j - 1)] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);

    if (onStep && (i % reportEvery === 0 || i === n)) {
      onStep(i / n);
    }
  }

  const assignment = new Int32Array(n).fill(-1);
  for (let j = 1; j <= m; j++) {
    if (p[j] > 0) assignment[p[j] - 1] = j - 1;
  }
  return assignment;
}

function targetCellCost(p: PhotoColorProfile, t: CellTarget, cfg: CollageGridConfig): number {
  const dL = p.lightness - t.l;
  const dC = p.chroma - t.chroma;
  const labDist = Math.sqrt(deltaESq(p.dominant, { l: t.l, a: t.a, b: t.b }));

  if (t.isMono) {
    return Math.abs(dL) * 2.2 * cfg.toneWeight + p.chroma * 0.42 + labDist * 0.35;
  }

  const dH = circularHueDiff(p.hue, t.hue);
  const chromaTrust = Math.min(1, p.chroma / 22);
  const hueTerm = (dH / 180) * 95 * (0.22 + 0.78 * chromaTrust) * cfg.hueWeight;
  const toneTerm = (Math.abs(dL) * 1.15 + Math.abs(dC) * 0.65) * cfg.toneWeight;
  const labTerm = labDist * (0.35 + 0.35 * (cfg.hueWeight + cfg.toneWeight) * 0.5);

  return hueTerm + toneTerm + labTerm;
}

function edgeContinuityCost(
  left: PhotoColorProfile | null,
  right: PhotoColorProfile | null
): number {
  if (!left || !right) return 0;
  const dEdge = Math.sqrt(deltaESq(left.edges.right, right.edges.left));
  const dQuad =
    (Math.sqrt(deltaESq(left.quadrants[1], right.quadrants[0])) +
      Math.sqrt(deltaESq(left.quadrants[3], right.quadrants[2]))) *
    0.5;
  const dDom = Math.sqrt(deltaESq(left.dominant, right.dominant));
  return dEdge * 0.5 + dQuad * 0.25 + dDom * 0.25;
}

function verticalContinuityCost(
  top: PhotoColorProfile | null,
  bottom: PhotoColorProfile | null
): number {
  if (!top || !bottom) return 0;
  const dEdge = Math.sqrt(deltaESq(top.edges.bottom, bottom.edges.top));
  const dQuad =
    (Math.sqrt(deltaESq(top.quadrants[2], bottom.quadrants[0])) +
      Math.sqrt(deltaESq(top.quadrants[3], bottom.quadrants[1]))) *
    0.5;
  const dDom = Math.sqrt(deltaESq(top.dominant, bottom.dominant));
  return dEdge * 0.5 + dQuad * 0.25 + dDom * 0.25;
}

/**
 * Synchronous pure solver designed to run inside a Web Worker with zero main-thread blocking.
 */
export function optimizeCollagePlacementSync(
  profiles: PhotoColorProfile[],
  cfg: CollageGridConfig,
  onProgress?: (pct: number, stageText: string) => void,
  shouldAbort?: () => boolean
): Int32Array {
  const { cols, rows } = cfg;
  const m = cols * rows;
  const n = Math.min(profiles.length, m);
  const grid = new Int32Array(m).fill(-1);
  if (n === 0 || m === 0) return grid;

  onProgress?.(6, '构建 CIELAB 目标渐变场');
  const targets = buildTargetGrid(cols, rows, profiles.slice(0, n), cfg);

  const costMat = new Float32Array(n * m);
  for (let i = 0; i < n; i++) {
    const p = profiles[i];
    const rowOff = i * m;
    for (let j = 0; j < m; j++) {
      costMat[rowOff + j] = targetCellCost(p, targets[j], cfg);
    }
  }

  if (shouldAbort?.()) return grid;
  onProgress?.(14, '全局最优初始指派');

  if (n <= 460 && m <= 484) {
    const assigned = solveHungarian(
      costMat,
      n,
      m,
      (ratio) => {
        onProgress?.(Math.round(14 + ratio * 46), '全局最优初始指派');
      },
      shouldAbort
    );
    if (!assigned) return grid;
    for (let i = 0; i < n; i++) {
      const slot = assigned[i];
      if (slot >= 0 && slot < m) grid[slot] = i;
    }
  } else {
    const cellOrder = Array.from({ length: m }, (_, j) => j).sort(
      (a, b) => targets[b].chroma - targets[a].chroma
    );
    const usedPhoto = new Uint8Array(n);
    for (let ci = 0; ci < cellOrder.length; ci++) {
      if (shouldAbort?.()) return grid;
      const j = cellOrder[ci];
      let bestI = -1;
      let bestC = Infinity;
      for (let i = 0; i < n; i++) {
        if (usedPhoto[i]) continue;
        const c = costMat[i * m + j];
        if (c < bestC) {
          bestC = c;
          bestI = i;
        }
      }
      if (bestI >= 0) {
        usedPhoto[bestI] = 1;
        grid[j] = bestI;
      }
      if (ci % Math.max(8, Math.floor(m / 18)) === 0) {
        onProgress?.(Math.round(14 + (ci / m) * 46), '全局初始匹配');
      }
    }
    let nextEmpty = 0;
    for (let i = 0; i < n; i++) {
      if (usedPhoto[i]) continue;
      while (nextEmpty < m && grid[nextEmpty] !== -1) nextEmpty++;
      if (nextEmpty < m) grid[nextEmpty++] = i;
    }
  }

  if (shouldAbort?.()) return grid;
  if (cfg.neighborWeight <= 0.01 || n < 2) {
    onProgress?.(100, '排列完成');
    return grid;
  }

  const nbW = cfg.neighborWeight * 0.72;
  const globalW = 0.78;

  const cellNeighborEnergy = (slot: number, photoIdx: number): number => {
    if (photoIdx < 0) return 0;
    const p = profiles[photoIdx];
    const r = Math.floor(slot / cols);
    const c = slot % cols;
    let sum = 0;
    if (c > 0 && grid[slot - 1] >= 0) {
      sum += edgeContinuityCost(profiles[grid[slot - 1]], p);
    }
    if (c + 1 < cols && grid[slot + 1] >= 0) {
      sum += edgeContinuityCost(p, profiles[grid[slot + 1]]);
    }
    if (r > 0 && grid[slot - cols] >= 0) {
      sum += verticalContinuityCost(profiles[grid[slot - cols]], p);
    }
    if (r + 1 < rows && grid[slot + cols] >= 0) {
      sum += verticalContinuityCost(p, profiles[grid[slot + cols]]);
    }
    return sum;
  };

  const totalSlots = n === m ? n : m;
  const totalIterations = Math.min(26000, Math.max(5000, totalSlots * 52));
  const reportInterval = Math.max(250, Math.floor(totalIterations / 16));

  let seed = (n * 2654435761 + cols * 97 + rows * 31) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const tStart = 18.0;
  const tEnd = 0.35;

  for (let iter = 0; iter < totalIterations; iter++) {
    if (iter % reportInterval === 0) {
      if (shouldAbort?.()) return grid;
      const pct = Math.round(60 + (iter / totalIterations) * 39);
      onProgress?.(pct, '优化相邻色块衔接');
    }

    const s1 = Math.floor(rand() * m);
    let s2: number;
    if (rand() < 0.65) {
      const r = Math.floor(s1 / cols);
      const c = s1 % cols;
      const dr = Math.floor(rand() * 5) - 2;
      const dc = Math.floor(rand() * 5) - 2;
      const nr = Math.max(0, Math.min(rows - 1, r + dr));
      const nc = Math.max(0, Math.min(cols - 1, c + dc));
      s2 = nr * cols + nc;
    } else {
      s2 = Math.floor(rand() * m);
    }
    if (s1 === s2) continue;
    const p1 = grid[s1];
    const p2 = grid[s2];
    if (p1 === p2) continue;

    const beforeGlobal =
      (p1 >= 0 ? costMat[p1 * m + s1] : 0) + (p2 >= 0 ? costMat[p2 * m + s2] : 0);
    const afterGlobal =
      (p1 >= 0 ? costMat[p1 * m + s2] : 0) + (p2 >= 0 ? costMat[p2 * m + s1] : 0);

    const beforeNb = cellNeighborEnergy(s1, p1) + cellNeighborEnergy(s2, p2);
    grid[s1] = p2;
    grid[s2] = p1;
    const afterNb = cellNeighborEnergy(s1, p2) + cellNeighborEnergy(s2, p1);

    const dE = (afterGlobal - beforeGlobal) * globalW + (afterNb - beforeNb) * nbW;
    const progress = iter / totalIterations;
    const temp = tStart * Math.pow(tEnd / tStart, progress);

    if (!(dE <= 0 || rand() < Math.exp(-dE / Math.max(0.05, temp)))) {
      grid[s1] = p1;
      grid[s2] = p2;
    }
  }

  onProgress?.(100, '排列完成');
  return grid;
}
