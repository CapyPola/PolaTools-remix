// SPDX-License-Identifier: CC-BY-SA-3.0
// Ported from frank19776/CyanotypeStudio (core.py & profiles.py)
// Digital negative calibration, H&D curve inversion, lamp nonuniformity compensation,
// CMYK ink-density boosting, and soft-proof rendering.

export const INTENT_RELATIVE = 0 as const;
export const INTENT_PERCEPTUAL = 1 as const;
export type RenderIntent = typeof INTENT_RELATIVE | typeof INTENT_PERCEPTUAL;

export type EditGroup = 'main' | 'C' | 'M' | 'Y' | 'K';
export type SampleEdits = Partial<Record<EditGroup, Record<string, number | null>>>;

export const S_VALUES = Array.from({ length: 256 }, (_, i) => i / 255);
export const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const s = i / 255;
  LIN[i] = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** 101 K step-wedge patch coordinates (mm) on the 210 × 148 mm A5 calibration chart. */
export const PATCH_COORDS: readonly [number, number][] = Array.from({ length: 101 }, (_, i) => [
  20.15 + (i % 10) * 19.65,
  22.5 + Math.floor(i / 10) * 11.35,
]);
/** Indices of [K100 (TL), K91 (TR), K10 (BL), K1 (BR)] */
export const CORNER_INDICES = [0, 9, 90, 99] as const;

export const FOUR_STRIP_COORDS: readonly [number, number][] = Array.from({ length: 84 }, (_, i) => {
  const r = Math.floor(i / 21);
  const j = i % 21;
  return [27 + j * 8.55, 36.25 + r * 27.5];
});

export function linearToSrgbByte(lin: number): number {
  const v = Math.max(0, Math.min(1, lin));
  const s = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

export function rgbLuminance(r: number, g: number, b: number): number {
  return (
    LIN[Math.max(0, Math.min(255, Math.round(r)))] * 0.22249 +
    LIN[Math.max(0, Math.min(255, Math.round(g)))] * 0.71689 +
    LIN[Math.max(0, Math.min(255, Math.round(b)))] * 0.06062
  );
}

export function lightnessFromY(y: number): number {
  const v = Math.max(0, y);
  return v > Math.pow(6 / 29, 3) ? 1.16 * Math.cbrt(v) - 0.16 : (v * Math.pow(29 / 3, 3)) / 100;
}

export function yFromLightness(l: number): number {
  return l > 0.08 ? Math.pow((l + 0.16) / 1.16, 3) : (l * 100) / Math.pow(29 / 3, 3);
}

/** CIE L* perceptual tone compression between measured endpoints. */
export function mapLightness(y: number, black: number, white: number): number {
  const floor = Math.max(0, Math.min(0.999999, black / Math.max(1e-7, white)));
  const low = lightnessFromY(floor);
  const level = low + (1 - low) * lightnessFromY(Math.max(0, Math.min(1, y)));
  const target = yFromLightness(level);
  return Math.max(0, Math.min(1, (target - floor) / (1 - floor)));
}

/** Linear interpolation (matches numpy.interp) */
export function interp1(x: number, xp: ArrayLike<number>, fp: ArrayLike<number>): number {
  const n = xp.length;
  if (n === 0) return 0;
  if (x <= xp[0]) return fp[0];
  if (x >= xp[n - 1]) return fp[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xp[mid] <= x) lo = mid;
    else hi = mid;
  }
  const dx = xp[hi] - xp[lo];
  if (dx <= 0) return fp[lo];
  const t = (x - xp[lo]) / dx;
  return fp[lo] + (fp[hi] - fp[lo]) * t;
}

export function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) * 0.5;
}

export function quantileOf(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * Math.max(0, Math.min(1, q));
  const lo = Math.floor(pos);
  const hi = Math.min(s.length - 1, lo + 1);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Pool Adjacent Violators Algorithm (non-decreasing isotonic regression). */
export function isotonic(vals: ArrayLike<number>): Float64Array {
  const pools: [number, number][] = [];
  for (let i = 0; i < vals.length; i++) {
    pools.push([Number(vals[i]), 1]);
    while (pools.length > 1 && pools[pools.length - 2][0] > pools[pools.length - 1][0]) {
      const [b, n] = pools.pop()!;
      const [a, m] = pools.pop()!;
      pools.push([(a * m + b * n) / (m + n), m + n]);
    }
  }
  const out = new Float64Array(vals.length);
  let k = 0;
  for (const [val, count] of pools) {
    for (let j = 0; j < count; j++) out[k++] = val;
  }
  return out;
}

/** Solve A * x = b using partial-pivoting Gaussian elimination. */
export function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-12) continue;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

/** Compute 3×3 homography matrix mapping 4 source pts -> 4 destination pts. */
export function homographyFrom4Pts(
  src: readonly [number, number][],
  dst: readonly [number, number][]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinearSystem(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function invert3x3(H: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const Hc = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const inv = 1 / det;
  return [A * inv, D * inv, G * inv, B * inv, E * inv, Hc * inv, C * inv, F * inv, I * inv];
}

export function multiply3x3(A: readonly number[], B: readonly number[]): number[] {
  const out = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        A[r * 3 + 0] * B[0 * 3 + c] +
        A[r * 3 + 1] * B[1 * 3 + c] +
        A[r * 3 + 2] * B[2 * 3 + c];
    }
  }
  return out;
}

export function projectPoint(H: readonly number[], x: number, y: number): [number, number] {
  const w = H[6] * x + H[7] * y + H[8];
  if (Math.abs(w) < 1e-9) return [0, 0];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/** Smoothly sample RGB from ImageData at float coordinates with bilinear interpolation. */
export function sampleRgbBilinear(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  replicate = false
): [number, number, number] {
  let sx = x;
  let sy = y;
  if (replicate) {
    sx = Math.max(0, Math.min(width - 1, sx));
    sy = Math.max(0, Math.min(height - 1, sy));
  }
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(sx)));
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(sy)));
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = sx - x0;
  const fy = sy - y0;

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  return [
    data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11,
    data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11,
    data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11,
  ];
}

/** 1D Gaussian blur kernel for separable 2D blurring. */
function gaussianKernel(sigma: number): number[] {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const k: number[] = [];
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k.push(v);
    sum += v;
  }
  return k.map((v) => v / sum);
}

export function gaussianBlur2D(
  field: Float32Array,
  width: number,
  height: number,
  sigma: number
): Float32Array {
  const k = gaussianKernel(sigma);
  const r = (k.length - 1) >> 1;
  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) {
        const sx = Math.max(0, Math.min(width - 1, x + i));
        acc += field[y * width + sx] * k[i + r];
      }
      tmp[y * width + x] = acc;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) {
        const sy = Math.max(0, Math.min(height - 1, y + i));
        acc += tmp[sy * width + x] * k[i + r];
      }
      out[y * width + x] = acc;
    }
  }
  return out;
}

export function medianBlur3x3(
  field: Float32Array,
  width: number,
  height: number
): Float32Array {
  const out = new Float32Array(width * height);
  const win = new Array<number>(9);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const sy = Math.max(0, Math.min(height - 1, y + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const sx = Math.max(0, Math.min(width - 1, x + dx));
          win[n++] = field[sy * width + sx];
        }
      }
      win.sort((a, b) => a - b);
      out[y * width + x] = win[4];
    }
  }
  return out;
}

/** Exact port of core.py smooth_fit(): penalized spline in log-density + binomial smoothing. */
export function smoothFit(values: ArrayLike<number>): Float64Array {
  const n = values.length;
  const iso = isotonic(values);
  const span = iso[n - 1] - iso[0];
  let meanDiff = 0;
  for (let i = 0; i < n; i++) meanDiff += values[i] - iso[i];
  meanDiff /= n;
  let variance = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - iso[i] - meanDiff;
    variance += d * d;
  }
  const std = Math.sqrt(variance / n);
  if (span <= 0 || std < 0.004 * span) return iso;

  const v = new Array<number>(n);
  for (let i = 0; i < n; i++) v[i] = Math.log(Math.max(values[i], 1e-6));

  // Build 350 * (D^T D) once (second-difference penalty matrix)
  const DTD: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n - 2; i++) {
    // D row i has [1, -2, 1] at [i, i+1, i+2]
    const idxs = [i, i + 1, i + 2];
    const coef = [1, -2, 1];
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) {
        DTD[idxs[a]][idxs[b]] += 350 * coef[a] * coef[b];
      }
    }
  }

  let weight = new Array<number>(n).fill(1);
  let z = new Array<number>(n).fill(0);
  for (let iter = 0; iter < 5; iter++) {
    weight[n - 1] = 16;
    const A = DTD.map((row, r) => {
      const copy = row.slice();
      copy[r] += weight[r];
      return copy;
    });
    const rhs = v.map((val, i) => weight[i] * val);
    z = solveLinearSystem(A, rhs);
    const absRes = v.map((val, i) => Math.abs(val - z[i]));
    const scale = Math.max(0.012, 1.48 * medianOf(absRes));
    weight = absRes.map((r) => Math.min(1, (1.65 * scale) / Math.max(1e-6, r)));
  }

  const expZ = z.map((val) => Math.exp(val));
  const y = isotonic(expZ);
  y[0] = Math.min(y[0], iso[0]);
  y[n - 1] = iso[n - 1];
  for (let i = 0; i < n; i++) y[i] = Math.min(y[i], y[n - 1]);

  // Pad (4,4) edge + linear tail extension + binomial [1,8,28,56,70,56,28,8,1]/256
  const ker = [1, 8, 28, 56, 70, 56, 28, 8, 1].map((c) => c / 256);
  const pad = new Array<number>(n + 8);
  for (let i = 0; i < 4; i++) pad[i] = y[0];
  for (let i = 0; i < n; i++) pad[4 + i] = y[i];
  const slope = y[n - 1] - y[n - 2];
  for (let i = 0; i < 4; i++) pad[n + 4 + i] = y[n - 1] + (i + 1) * slope;

  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = 0; k < 9; k++) acc += pad[i + k] * ker[k];
    const t = i / Math.max(1, n - 1);
    const sm = i === 0 ? y[0] : i === n - 1 ? y[n - 1] : acc;
    out[i] = 0.98 * sm + 0.02 * (y[0] + (y[n - 1] - y[0]) * t);
  }
  out[0] = y[0];
  out[n - 1] = y[n - 1];
  return out;
}

/** Robust IRLS quadratic surface fit over 11×10 inter-row gap field. */
export function fitLamp(field: Float32Array): number[] {
  const rows = 11;
  const cols = 10;
  const A: number[][] = [];
  const b: number[] = [];
  for (let r = 0; r < rows; r++) {
    const y = (16.825 + 11.35 * r) / 74 - 1;
    for (let c = 0; c < cols; c++) {
      const x = (20.15 + 19.65 * c) / 105 - 1;
      A.push([1, x, y, x * x, x * y, y * y]);
      b.push(field[r * cols + c]);
    }
  }
  let w = new Array<number>(b.length).fill(1);
  let coef = [0, 0, 0, 0, 0, 0];
  for (let iter = 0; iter < 6; iter++) {
    // Weighted normal equations (A^T W^2 A) coef = A^T W^2 b
    const ATA = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
    const ATb = new Array<number>(6).fill(0);
    for (let i = 0; i < b.length; i++) {
      const ww = w[i] * w[i];
      for (let r = 0; r < 6; r++) {
        ATb[r] += A[i][r] * b[i] * ww;
        for (let c = 0; c < 6; c++) ATA[r][c] += A[i][r] * A[i][c] * ww;
      }
    }
    coef = solveLinearSystem(ATA, ATb);
    w = b.map((bv, i) => {
      let pred = 0;
      for (let c = 0; c < 6; c++) pred += A[i][c] * coef[c];
      const e = Math.abs(pred - bv);
      return Math.sqrt(Math.min(1, 0.055 / Math.max(e, 0.0001)));
    });
  }
  return coef;
}

export function fillSamples(
  values: ArrayLike<number>,
  edits: Record<string, number | null>,
  step = 1
): { work: Float64Array; kept: boolean[] } {
  const n = values.length;
  const out = new Float64Array(n);
  const kept = new Array<boolean>(n).fill(true);
  for (let i = 0; i < n; i++) out[i] = Number(values[i]);

  for (const [key, value] of Object.entries(edits)) {
    const k = Number(key);
    if (!Number.isInteger(k) || k < 0 || k > 100 || k % step !== 0 || String(k) !== key) {
      throw new Error('采样编号无效。');
    }
    if (value === null) {
      kept[k / step] = false;
    } else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error('亮度 Y 必须在 0 到 1 之间。');
    } else {
      out[k / step] = value;
    }
  }

  const goodIdx: number[] = [];
  const goodVal: number[] = [];
  for (let i = 0; i < n; i++) {
    if (kept[i]) {
      goodIdx.push(i);
      goodVal.push(out[i]);
    }
  }
  if (goodIdx.length < 2) {
    throw new Error('每条曲线至少要保留两个有效采样点。');
  }

  const result = new Float64Array(n);
  for (let i = 0; i < n; i++) result[i] = interp1(i, goodIdx, goodVal);
  return { work: result, kept };
}

export interface CyanotypeProfileJSON {
  raw: number[];
  rgb: number[][];
  noise: number[];
  gaps?: number[][];
  correct?: boolean;
  channels?: number[][] | null;
  recipe?: number[] | null;
  verified?: boolean;
  coarse?: boolean;
  strength?: number;
  turn?: number;
  radial?: boolean;
  spatial?: boolean;
  source?: string;
  white_source?: string;
  manual?: boolean;
  auto_strength?: number | null;
  warning?: string;
  edits?: SampleEdits;
  cmyk_source?: string;
}

export class CyanotypeProfile {
  source: string;
  whiteSource: string;
  cmykSource: string;
  manual: boolean;
  autoStrength: number | null;
  warning: string;

  raw: Float64Array; // 101
  rgb: Float64Array[]; // 101 × 3
  noise: Float64Array; // 101
  gaps: Float64Array; // 11 × 10 = 110
  correct: boolean;
  spatial: boolean;
  channels: number[][] | null; // 4 × 21
  effectiveChannels: Float64Array[] | null; // 4 × 21
  coarse: boolean;
  edits: SampleEdits;
  mainGroup: EditGroup;

  work: Float64Array; // 101
  kept: boolean[]; // 101
  edited: boolean[]; // 101
  proofRgb: Float64Array[]; // 101 × 3
  valid: boolean;
  field: Float32Array; // 11 × 10
  ref: number;
  delta: number;
  factor: Float64Array; // 101
  norm: Float64Array; // 101
  fit: Float64Array; // 101
  black: number;
  white: number;
  d: Float64Array; // 101
  dc: Float64Array; // 101
  bad: boolean[]; // 101
  standard: Uint8Array; // 65536
  lut: Uint8Array; // 65536
  levels: number;
  lampCoeff: number[];
  strength: number;
  turn: number;
  radial: boolean;
  recipe: number[] | null;
  verified: boolean;
  extraXy: [number, number][] | null = null;

  private _proofRampCache: Uint8ClampedArray | null = null;

  constructor(data: CyanotypeProfileJSON) {
    this.source = String(data.source || '').split(/[\\/]/).pop() || '';
    this.whiteSource = String(data.white_source || '').split(/[\\/]/).pop() || '';
    this.cmykSource = String(data.cmyk_source || '').split(/[\\/]/).pop() || '';
    this.manual = Boolean(data.manual);
    this.autoStrength = data.auto_strength ?? null;
    this.warning = String(data.warning || '');

    if (!Array.isArray(data.raw) || data.raw.length !== 101) {
      throw new Error('校准数据无效（需要 101 档亮度读数）。');
    }
    this.raw = Float64Array.from(data.raw);
    this.rgb = data.rgb.map((c) => Float64Array.from(c));
    this.noise = Float64Array.from(data.noise);

    const gaps2d =
      data.gaps && data.gaps.length === 11
        ? data.gaps
        : Array.from({ length: 11 }, () => new Array<number>(10).fill(this.raw[0]));
    this.gaps = new Float64Array(110);
    for (let r = 0; r < 11; r++) {
      for (let c = 0; c < 10; c++) this.gaps[r * 10 + c] = gaps2d[r][c];
    }

    this.correct = data.correct !== undefined ? Boolean(data.correct) : true;
    this.channels = data.channels ? data.channels.map((row) => row.slice()) : null;
    this.coarse = Boolean(data.coarse);
    this.edits = {};
    if (data.edits) {
      for (const [g, val] of Object.entries(data.edits)) {
        if (val && Object.keys(val).length > 0) {
          this.edits[g as EditGroup] = { ...val };
        }
      }
    }
    this.mainGroup = this.coarse ? 'K' : 'main';

    this.effectiveChannels = null;
    if (this.channels) {
      const names: EditGroup[] = ['C', 'M', 'Y', 'K'];
      this.effectiveChannels = this.channels.map(
        (row, idx) => fillSamples(row, this.edits[names[idx]] || {}, 5).work
      );
    }

    const step = this.coarse ? 5 : 1;
    const realIdx: number[] = [];
    const subRaw: number[] = [];
    for (let k = 0; k <= 100; k += step) {
      realIdx.push(k);
      subRaw.push(this.raw[k]);
    }
    const overrides = this.edits[this.mainGroup] || {};
    const { work: subWork, kept: subKept } = fillSamples(subRaw, overrides, step);

    this.work = new Float64Array(101);
    this.kept = new Array<boolean>(101).fill(true);
    this.edited = new Array<boolean>(101).fill(false);
    for (let k = 0; k <= 100; k++) this.work[k] = interp1(k, realIdx, subWork);
    for (let i = 0; i < realIdx.length; i++) this.kept[realIdx[i]] = subKept[i];
    for (const [key, value] of Object.entries(overrides)) {
      this.edited[Number(key)] = value !== null;
    }

    // Proof RGB with excluded/edited sample handling
    this.proofRgb = this.rgb.map((c) => new Float64Array(c));
    if (Object.keys(overrides).length > 0) {
      const goodK: number[] = [];
      const goodR: number[] = [];
      const goodG: number[] = [];
      const goodB: number[] = [];
      for (let i = 0; i < realIdx.length; i++) {
        if (!subKept[i]) continue;
        const k = realIdx[i];
        let [r, g, b] = [this.rgb[k][0], this.rgb[k][1], this.rgb[k][2]];
        if (this.edited[k]) {
          let lr = LIN[Math.max(0, Math.min(255, Math.round(r)))];
          let lg = LIN[Math.max(0, Math.min(255, Math.round(g)))];
          let lb = LIN[Math.max(0, Math.min(255, Math.round(b)))];
          const base = lr * 0.22249 + lg * 0.71689 + lb * 0.06062;
          if (base > 1e-7) {
            const scale = this.work[k] / base;
            lr *= scale;
            lg *= scale;
            lb *= scale;
          } else {
            lr = lg = lb = this.work[k];
          }
          r = linearToSrgbByte(lr);
          g = linearToSrgbByte(lg);
          b = linearToSrgbByte(lb);
        }
        goodK.push(k);
        goodR.push(r);
        goodG.push(g);
        goodB.push(b);
      }
      for (let k = 0; k <= 100; k++) {
        this.proofRgb[k] = Float64Array.from([
          interp1(k, goodK, goodR),
          interp1(k, goodK, goodG),
          interp1(k, goodK, goodB),
        ]);
      }
    }

    const whiteIso = Math.max(0.0001, isotonic(this.work)[100]);
    const rawField = new Float32Array(110);
    for (let i = 0; i < 110; i++) {
      rawField[i] = -Math.log10(Math.max(this.gaps[i], 0.0001) / whiteIso);
    }
    const medField = medianOf(Array.from(rawField));
    let lowCount = 0;
    for (let i = 0; i < 110; i++) {
      if (rawField[i] < 0.45 * medField) lowCount++;
    }
    this.valid =
      !this.coarse &&
      medField > 0.14 &&
      Math.abs(-Math.log10(Math.max(this.work[0], 0.0001) / whiteIso) - medField) < 0.65 &&
      lowCount / 110 < 0.16;

    this.field = gaussianBlur2D(medianBlur3x3(rawField, 10, 11), 10, 11, 0.72);
    const fieldArr = Array.from(this.field);
    this.ref = medianOf(fieldArr);
    this.delta = Math.max(...fieldArr) - Math.min(...fieldArr);

    // Map inter-row gap field to 101 patch local correction factors
    const local = new Float64Array(101);
    local[0] = this.field[10 * 10 + 0];
    let li = 1;
    for (let r = 9; r >= 0; r--) {
      for (let c = 9; c >= 0; c--) {
        local[li++] = 0.5 * (this.field[r * 10 + c] + this.field[(r + 1) * 10 + c]);
      }
    }
    this.factor = new Float64Array(101).fill(1);
    if (this.valid && this.correct) {
      for (let i = 0; i <= 100; i++) {
        this.factor[i] = Math.max(0.75, Math.min(1.33, this.ref / Math.max(0.05, local[i])));
      }
    }

    this.norm = new Float64Array(101);
    for (let i = 0; i <= 100; i++) {
      this.norm[i] = whiteIso * Math.pow(Math.max(this.work[i], 1e-7) / whiteIso, this.factor[i]);
    }
    if (this.kept.some((k) => !k)) {
      const validIdx: number[] = [];
      const validNorm: number[] = [];
      for (let i = 0; i <= 100; i++) {
        if (this.kept[i]) {
          validIdx.push(i);
          validNorm.push(this.norm[i]);
        }
      }
      for (let i = 0; i <= 100; i++) this.norm[i] = interp1(i, validIdx, validNorm);
    }

    this.fit = smoothFit(this.norm);
    this.black = this.fit[0];
    this.white = this.fit[100];
    const span = this.white - this.black;
    if (span < 0.035 || this.work[100] - this.work[0] < 0.02) {
      throw new Error('K100 应比 K0 更亮。请用蓝晒成品的扫描稿，检查定位、曝光或扫描方向。');
    }
    let mse = 0;
    for (let i = 0; i <= 100; i++) {
      const diff = this.fit[i] - this.norm[i];
      mse += diff * diff;
    }
    if (Math.sqrt(mse / 101) / span > 0.145) {
      throw new Error('色阶明暗顺序异常，请核对定位或重新扫描。');
    }

    this.d = new Float64Array(101);
    this.dc = new Float64Array(101);
    this.bad = new Array<boolean>(101).fill(false);
    for (let i = 0; i <= 100; i++) {
      this.d[i] = -Math.log10(Math.max(this.raw[i], 1e-6) / this.white);
      this.dc[i] = -Math.log10(Math.max(this.norm[i], 1e-6) / this.white);
      this.bad[i] =
        (Math.abs(this.fit[i] - this.norm[i]) > 0.045 * span || this.noise[i] > 0.045 * span) &&
        this.kept[i] &&
        !this.edited[i];
      if (this.coarse && i % 5 !== 0) this.bad[i] = false;
    }

    // Build 65536-entry inverse LUT (linear luminance 0..1 -> K byte 0..255)
    const uniqueX: number[] = [];
    const uniqueK: number[] = [];
    let i = 0;
    while (i <= 100) {
      const v = this.fit[i];
      let j = i;
      while (j + 1 <= 100 && this.fit[j + 1] === v) j++;
      uniqueX.push(v);
      uniqueK.push(i + (j - i) * 0.5);
      i = j + 1;
    }
    uniqueK[0] = 0;
    uniqueK[uniqueK.length - 1] = 100;

    this.standard = new Uint8Array(65536);
    for (let q = 0; q < 65536; q++) {
      const yVal = this.black + (q / 65535) * span;
      const kPct = interp1(yVal, uniqueX, uniqueK);
      this.standard[q] = Math.max(0, Math.min(255, Math.round(kPct * 2.55)));
    }
    this.lut = new Uint8Array(this.standard);

    const isoNorm = isotonic(this.norm);
    this.levels = new Set(Array.from(isoNorm).map((v) => v.toFixed(6))).size;

    this.lampCoeff = fitLamp(this.field);
    this.spatial = Boolean(data.spatial && this.valid && this.correct);
    this.strength = 0;
    this.turn = -1;
    this.radial = false;
    this.setLamp(data.strength ?? 0, data.turn ?? -1, Boolean(data.radial));

    this.recipe = null;
    this.verified = Boolean(data.verified);
    if (data.recipe) {
      this.setMix(data.recipe);
    }
  }

  setLamp(amount: number, turn = -1, radial = false): void {
    this.strength = Math.max(0, Math.min(100, Math.round(amount)));
    this.turn = [-1, 0, 90, 180, 270].includes(turn) ? turn : -1;
    this.radial = Boolean(radial);
    if (!this.radial && !(this.valid && this.correct)) this.strength = 0;
    if (this.strength > 0) this.spatial = false;
  }

  responses(): number[][] {
    const rows = this.effectiveChannels || (this.channels ? this.channels.map((r) => Float64Array.from(r)) : []);
    return rows.map((row) => {
      const logs = Array.from(row).map((v) => Math.log10(Math.max(v, 1e-6)));
      const iso = isotonic(logs);
      const base = iso[0];
      return Array.from(iso).map((v) => v - base);
    });
  }

  recommend(): [number, number, number, number] {
    const resp = this.responses();
    if (resp.length < 3) return [28, 28, 28, 100];
    const strength = [0, 1, 2].map((i) => resp[i].reduce((a, b) => a + b, 0) / resp[i].length);
    const sum = strength[0] + strength[1] + strength[2];
    const weight = sum > 0.01 ? strength.map((s) => s / sum) : [1 / 3, 1 / 3, 1 / 3];
    return [
      Math.round(5 + 65 * weight[0]),
      Math.round(5 + 65 * weight[1]),
      Math.round(5 + 65 * weight[2]),
      100,
    ];
  }

  setMix(recipe: number[] | null): void {
    if (recipe === null) {
      this.recipe = null;
      this.lut = new Uint8Array(this.standard);
      return;
    }
    const c = recipe.map(Number);
    const total = c[0] + c[1] + c[2] + c[3];
    if (
      c.length !== 4 ||
      c.some((v) => !Number.isFinite(v) || v < 0 || v > 100) ||
      c[3] !== 100 ||
      total > 300 ||
      total <= 100
    ) {
      throw new Error('请设置 C、M、Y 各 0–100%，总墨量须大于 100% 且不超过 300%。');
    }
    this.recipe = c;
    this.lut = new Uint8Array(this.standard);
    if (!this.verified && this.channels) {
      const kGrid = Array.from({ length: 21 }, (_, i) => i * 5);
      const xAxis = Array.from({ length: 101 }, (_, i) => i);
      const resps = this.responses();
      const est = xAxis.map((x) => {
        let sum = 0;
        for (let ch = 0; ch < 4; ch++) sum += interp1((x * c[ch]) / 100, kGrid, resps[ch]);
        return sum;
      });
      if (est[100] > 0.01) {
        const estNorm = est.map((v) => v / est[100]);
        const d0 = Math.max(1e-7, -Math.log10(Math.max(this.fit[0], 1e-7) / this.white));
        const mix = xAxis.map((_, i) => {
          const d = -Math.log10(Math.max(this.fit[i], 1e-7) / this.white);
          const target = 1 - d / d0;
          return interp1(target, estNorm, xAxis);
        });
        mix[0] = 0;
        mix[100] = 100;
        for (let q = 0; q < 65536; q++) {
          const m = interp1(this.standard[q] / 2.55, xAxis, mix);
          this.lut[q] = Math.max(0, Math.min(255, Math.round(m * 2.55)));
        }
      }
    }
  }

  get modeName(): string {
    if (!this.recipe) return '纯 K';
    return this.verified ? 'CMYK 实测' : 'CMYK 试配';
  }

  get kindLabel(): string {
    if (this.verified) return '混合靶';
    if (this.coarse) return '四色';
    if (this.channels) return '四色＋K';
    return '单黑';
  }

  mark(group: EditGroup, k: number): string {
    const d = this.edits[group];
    if (!d || !(String(k) in d)) return '';
    return d[String(k)] === null ? '已排除' : '手动值';
  }

  getProofRamp(): Uint8ClampedArray {
    if (this._proofRampCache) return this._proofRampCache;
    const out = new Uint8ClampedArray(1024 * 3);
    const sb = Math.sqrt(Math.max(0, this.black));
    const sw = Math.sqrt(Math.max(sb + 1e-6, this.white));
    const rawSqrt = Array.from(this.work).map((v) => Math.sqrt(Math.max(0, v)));
    const invTwoSig2 = -0.5 / (0.052 * 0.052);

    const rCh = new Float64Array(1024);
    const gCh = new Float64Array(1024);
    const bCh = new Float64Array(1024);

    for (let i = 0; i < 1024; i++) {
      const a = sb + ((sw - sb) * i) / 1023;
      let wSum = 0;
      let rr = 0;
      let gg = 0;
      let bb = 0;
      for (let k = 0; k <= 100; k++) {
        const diff = a - rawSqrt[k];
        const w = Math.exp(diff * diff * invTwoSig2);
        wSum += w;
        rr += w * this.proofRgb[k][0];
        gg += w * this.proofRgb[k][1];
        bb += w * this.proofRgb[k][2];
      }
      const denom = Math.max(1e-25, wSum);
      let lr = LIN[Math.max(0, Math.min(255, Math.round(rr / denom)))];
      let lg = LIN[Math.max(0, Math.min(255, Math.round(gg / denom)))];
      let lb = LIN[Math.max(0, Math.min(255, Math.round(bb / denom)))];
      const lum = Math.max(0.00001, lr * 0.22249 + lg * 0.71689 + lb * 0.06062);
      const scale = (a * a) / lum;
      rCh[i] = Math.max(0, Math.min(1, lr * scale));
      gCh[i] = Math.max(0, Math.min(1, lg * scale));
      bCh[i] = Math.max(0, Math.min(1, lb * scale));
    }

    const isoR = isotonic(rCh);
    const isoG = isotonic(gCh);
    const isoB = isotonic(bCh);
    for (let i = 0; i < 1024; i++) {
      out[i * 3] = linearToSrgbByte(isoR[i]);
      out[i * 3 + 1] = linearToSrgbByte(isoG[i]);
      out[i * 3 + 2] = linearToSrgbByte(isoB[i]);
    }
    this._proofRampCache = out;
    return out;
  }

  asJsonObject(): CyanotypeProfileJSON {
    const gaps2d: number[][] = [];
    for (let r = 0; r < 11; r++) {
      gaps2d.push(Array.from(this.gaps.slice(r * 10, (r + 1) * 10)));
    }
    return {
      edits: this.edits,
      cmyk_source: this.cmykSource,
      source: this.source,
      white_source: this.whiteSource,
      manual: this.manual,
      auto_strength: this.autoStrength,
      warning: this.warning,
      raw: Array.from(this.raw),
      rgb: this.rgb.map((c) => Array.from(c)),
      noise: Array.from(this.noise),
      gaps: gaps2d,
      correct: this.correct,
      channels: this.channels ? this.channels.map((r) => r.slice()) : null,
      recipe: this.recipe ? this.recipe.slice() : null,
      verified: this.verified,
      coarse: this.coarse,
      strength: this.strength,
      turn: this.turn,
      radial: this.radial,
      spatial: this.spatial,
    };
  }

  toJsonString(): string {
    return JSON.stringify(this.asJsonObject(), null, 2);
  }

  revised(changes: Partial<CyanotypeProfileJSON>): CyanotypeProfile {
    const next = new CyanotypeProfile({ ...this.asJsonObject(), ...changes });
    next.extraXy = this.extraXy;
    return next;
  }

  toCsvString(): string {
    const header = [
      this.verified ? '配方比例 (%)' : 'K (%)',
      '扫描 Y',
      '原始相对密度 D',
      '补正密度 D',
      '补正系数',
      '拟合 Y',
      'Y 中位绝对偏差',
      'R',
      'G',
      'B',
      '复核',
      '状态',
      '采用 Y（补正前）',
    ];
    const rows = [header.join(',')];
    for (let i = 100; i >= 0; i--) {
      const status = this.mark(this.mainGroup, i) || (this.coarse && i % 5 !== 0 ? '插值' : '实测');
      rows.push(
        [
          i,
          this.raw[i].toFixed(6),
          this.d[i].toFixed(6),
          this.dc[i].toFixed(6),
          this.factor[i].toFixed(6),
          this.fit[i].toFixed(6),
          this.noise[i].toFixed(6),
          Math.round(this.rgb[i][0]),
          Math.round(this.rgb[i][1]),
          Math.round(this.rgb[i][2]),
          this.bad[i] ? '是' : '',
          status,
          this.work[i].toFixed(6),
        ].join(',')
      );
    }
    return '\uFEFF' + rows.join('\n');
  }
}

export function suggestedLight(p: CyanotypeProfile): number {
  if (!p.valid || !p.correct || p.coarse || p.ref < 0.1) return 0;
  const pred: number[] = [];
  const res: number[] = [];
  for (let r = 0; r < 11; r++) {
    const y = (16.825 + 11.35 * r) / 74 - 1;
    for (let c = 0; c < 10; c++) {
      const x = (20.15 + 19.65 * c) / 105 - 1;
      const cc = p.lampCoeff;
      const pv = cc[0] + cc[1] * x + cc[2] * y + cc[3] * x * x + cc[4] * x * y + cc[5] * y * y;
      pred.push(pv);
      res.push(pv - p.field[r * 10 + c]);
    }
  }
  const low = quantileOf(pred, 0.05);
  const high = quantileOf(pred, 0.95);
  const spread = (high - low) / p.ref;
  if (spread < 0.08 || low <= 0) return 0;
  const varArr = (arr: number[]) => {
    const m = arr.reduce((a, b) => a + b, 0) / arr.length;
    return arr.reduce((a, b) => a + (b - m) * (b - m), 0) / arr.length;
  };
  const reliability = 1 - varArr(res) / Math.max(1e-9, varArr(p.field as unknown as number[]));
  const badCount = p.bad.filter(Boolean).length;
  if (reliability < 0.55 || badCount > 35) return 0;
  const val = Math.max(0, Math.min(50, (spread - 0.05) * reliability * 100));
  return 5 * Math.round(val / 5);
}

/** Generate the 2D lamp exposure relative irradiance map (size width × height). */
export function buildLampMap(
  p: CyanotypeProfile,
  width: number,
  height: number,
  orientation?: number,
  manual?: boolean
): Float32Array {
  let angle = orientation === undefined ? p.turn : orientation;
  if (angle === -1) angle = height > width ? 90 : 0;
  const isManual = manual === undefined ? p.radial : manual;
  const baseW = 121;
  const baseH = 86;
  const surf = new Float32Array(baseW * baseH);
  const ref = Math.max(p.ref, 0.001);
  const c = p.lampCoeff;

  for (let yi = 0; yi < baseH; yi++) {
    const yRaw = (yi / (baseH - 1)) * 2 - 1;
    const y = Math.max(-0.77, Math.min(0.77, yRaw));
    for (let xi = 0; xi < baseW; xi++) {
      const xRaw = (xi / (baseW - 1)) * 2 - 1;
      const x = Math.max(-0.82, Math.min(0.88, xRaw));
      let v = isManual
        ? 1.2 - 0.23 * xRaw * xRaw - 0.17 * yRaw * yRaw
        : (c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y) / ref;
      v = Math.max(0.7, Math.min(1.42, v));
      surf[yi * baseW + xi] = v;
    }
  }
  const smoothed = isManual ? surf : gaussianBlur2D(surf, baseW, baseH, 2.0);

  // Rotate clockwise by angle ∈ {0, 90, 180, 270}
  const rotSteps = ((Math.round(angle / 90) % 4) + 4) % 4;
  const rW = rotSteps % 2 === 1 ? baseH : baseW;
  const rH = rotSteps % 2 === 1 ? baseW : baseH;
  const rot = new Float32Array(rW * rH);
  for (let y = 0; y < baseH; y++) {
    for (let x = 0; x < baseW; x++) {
      const v = smoothed[y * baseW + x];
      let dx = x;
      let dy = y;
      if (rotSteps === 1) {
        dx = baseH - 1 - y;
        dy = x;
      } else if (rotSteps === 2) {
        dx = baseW - 1 - x;
        dy = baseH - 1 - y;
      } else if (rotSteps === 3) {
        dx = y;
        dy = baseW - 1 - x;
      }
      rot[dy * rW + dx] = v;
    }
  }

  // Bilinear resize to (width × height)
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = (y / Math.max(1, height - 1)) * (rH - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(rH - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = (x / Math.max(1, width - 1)) * (rW - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(rW - 1, x0 + 1);
      const fx = sx - x0;
      const v00 = rot[y0 * rW + x0];
      const v10 = rot[y0 * rW + x1];
      const v01 = rot[y1 * rW + x0];
      const v11 = rot[y1 * rW + x1];
      out[y * width + x] =
        (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
    }
  }
  return out;
}

export function compensatedY(
  target: number,
  p: CyanotypeProfile,
  local: number
): number {
  let power = Math.pow(1 / Math.max(0.05, local), p.strength / 100);
  const floor = Math.max(p.black / Math.max(1e-6, p.white), 1e-6);
  const ratio = Math.max(floor, Math.min(1, target / Math.max(1e-6, p.white)));
  const d = Math.log(ratio) / Math.log(floor);
  power = power / (1 + Math.max(0, power - 1) * d * d);
  return Math.max(floor, Math.pow(ratio, power));
}

/** Pre-inversion brightness/contrast adjustment around mid-gray (-100..+100). */
export function buildToneLut(brightness = 0, contrast = 0): Uint8Array {
  const lut = new Uint8Array(256);
  const gain = contrast < 0 ? 1 + contrast / 100 : 1 + contrast / 50;
  for (let i = 0; i < 256; i++) {
    const v = (i - 127.5) * gain + 127.5 + brightness * 1.275;
    lut[i] = Math.max(0, Math.min(255, Math.round(v)));
  }
  return lut;
}

export function adjustImageDataTones(
  src: ImageData,
  brightness = 0,
  contrast = 0
): ImageData {
  if (!brightness && !contrast) return src;
  const lut = buildToneLut(brightness, contrast);
  const out = new Uint8ClampedArray(src.data.length);
  const s = src.data;
  for (let i = 0; i < s.length; i += 4) {
    out[i] = lut[s[i]];
    out[i + 1] = lut[s[i + 1]];
    out[i + 2] = lut[s[i + 2]];
    out[i + 3] = 255;
  }
  return new ImageData(out, src.width, src.height);
}

/** Compute 8-bit K negative plate array (width × height), optionally mirrored. */
export function renderPlateK(
  img: ImageData,
  pr: CyanotypeProfile,
  mirror: boolean,
  intent: RenderIntent = INTENT_RELATIVE,
  tones: [number, number] = [0, 0]
): Uint8Array {
  const { width, height } = img;
  const src = adjustImageDataTones(img, tones[0], tones[1]);
  const px = src.data;
  const out = new Uint8Array(width * height);

  const hasLamp = pr.strength > 0 && (pr.radial || (pr.valid && pr.correct));
  const lw = Math.min(width, 320);
  const lh = Math.min(height, 320);
  const lamp = hasLamp
    ? buildLampMap(pr, lw, lh, pr.turn !== -1 ? pr.turn : height > width ? 90 : 0)
    : null;

  const span = pr.white - pr.black;
  for (let y = 0; y < height; y++) {
    const ly = lamp ? Math.min(lh - 1, Math.floor((y + 0.5) * (lh / height))) : 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let lum = rgbLuminance(px[i], px[i + 1], px[i + 2]);
      if (intent === INTENT_PERCEPTUAL) {
        lum = mapLightness(lum, pr.black, pr.white);
      }
      if (lamp) {
        const lxRaw = Math.min(lw - 1, Math.floor((x + 0.5) * (lw / width)));
        const lx = mirror ? lw - 1 - lxRaw : lxRaw;
        const local = lamp[ly * lw + lx];
        const target = pr.black + span * lum;
        lum = (pr.white * compensatedY(target, pr, local) - pr.black) / span;
      }
      const lutIdx = Math.max(0, Math.min(65535, Math.round(lum * 65535)));
      const dx = mirror ? width - 1 - x : x;
      out[y * width + dx] = pr.lut[lutIdx];
    }
  }
  return out;
}

/** Render positive cyanotype soft proof (sRGB ImageData) with optional lamp simulation. */
export function renderSoftProof(
  img: ImageData,
  pr: CyanotypeProfile,
  mirror: boolean,
  intent: RenderIntent = INTENT_RELATIVE,
  simulate = false,
  tones: [number, number] = [0, 0]
): ImageData {
  const { width, height } = img;
  const src = adjustImageDataTones(img, tones[0], tones[1]);
  const px = src.data;
  const out = new Uint8ClampedArray(width * height * 4);
  const ramp = pr.getProofRamp();
  const sb = Math.sqrt(Math.max(0, pr.black));
  const sw = Math.sqrt(Math.max(sb + 1e-6, pr.white));
  const sSpan = sw - sb;
  const span = pr.white - pr.black;

  const canSim = simulate && (pr.radial || (pr.valid && pr.correct));
  const lw = Math.min(width, 320);
  const lh = Math.min(height, 320);
  const lamp = canSim
    ? buildLampMap(pr, lw, lh, pr.turn !== -1 ? pr.turn : height > width ? 90 : 0)
    : null;

  for (let y = 0; y < height; y++) {
    const ly = lamp ? Math.min(lh - 1, Math.floor((y + 0.5) * (lh / height))) : 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let lum = rgbLuminance(px[i], px[i + 1], px[i + 2]);
      if (intent === INTENT_PERCEPTUAL) {
        lum = mapLightness(lum, pr.black, pr.white);
      }
      let target = pr.black + span * lum;
      if (lamp) {
        const lxRaw = Math.min(lw - 1, Math.floor((x + 0.5) * (lw / width)));
        const lx = mirror ? lw - 1 - lxRaw : lxRaw;
        const local = lamp[ly * lw + lx];
        const encoded = compensatedY(target, pr, local);
        target = pr.white * Math.pow(encoded, local);
      }
      const q = Math.max(
        0,
        Math.min(1023, Math.round(((Math.sqrt(Math.max(0, target)) - sb) / sSpan) * 1023))
      );
      const rOff = q * 3;
      const dx = mirror ? width - 1 - x : x;
      const o = (y * width + dx) * 4;
      out[o] = ramp[rOff];
      out[o + 1] = ramp[rOff + 1];
      out[o + 2] = ramp[rOff + 2];
      out[o + 3] = 255;
    }
  }
  return new ImageData(out, width, height);
}

/** Measure 101-patch K step-wedge + 11×10 inter-row gap field given a 3×3 homography H. */
export function measureTargetFromHomography(
  img: ImageData,
  H: readonly number[]
): { profile: CyanotypeProfile; xy: [number, number][] } {
  const { width, height, data } = img;
  const raw = new Array<number>(101);
  const rgb: number[][] = new Array(101);
  const noise = new Array<number>(101);
  const xy: [number, number][] = new Array(101);

  for (let idx = 0; idx < 101; idx++) {
    const [pxMm, pyMm] = PATCH_COORDS[idx];
    const center = projectPoint(H, pxMm, pyMm);
    xy[idx] = center;

    const ys: number[] = [];
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (let vi = -3; vi <= 3; vi++) {
      const v = (vi / 3) * 2.35;
      for (let ui = -3; ui <= 3; ui++) {
        const u = (ui / 3) * 2.5;
        const [sx, sy] = projectPoint(H, pxMm + u, pyMm + v);
        if (sx < 0 || sy < 0 || sx >= width || sy >= height) {
          throw new Error('采样超出扫描区域，请保留完整的 101 个色块，包括最下方的 0%。');
        }
        const [r, g, b] = sampleRgbBilinear(data, width, height, sx, sy);
        rs.push(r);
        gs.push(g);
        bs.push(b);
        ys.push(rgbLuminance(r, g, b));
      }
    }
    const dstIdx = 100 - idx; // Reverse so index 0 = K0, index 100 = K100
    const medY = medianOf(ys);
    raw[dstIdx] = medY;
    rgb[dstIdx] = [medianOf(rs), medianOf(gs), medianOf(bs)];
    noise[dstIdx] = medianOf(ys.map((y) => Math.abs(y - medY)));
  }

  // Inter-row clear film lanes for local UV density / lamp nonuniformity estimation
  const gaps: number[][] = [];
  for (let r = 0; r < 11; r++) {
    const rowVals: number[] = [];
    for (let j = 0; j < 10; j++) {
      const cx = 20.15 + j * 19.65;
      const cy = 16.825 + r * 11.35;
      const vals: number[] = [];
      for (let gy = -1; gy <= 1; gy++) {
        const dy = gy * 0.38;
        for (let gx = -4; gx <= 4; gx++) {
          const dx = (gx / 4) * 4.2;
          const [sx, sy] = projectPoint(H, cx + dx, cy + dy);
          const [rr, gg, bb] = sampleRgbBilinear(data, width, height, sx, sy, true);
          vals.push(rgbLuminance(rr, gg, bb));
        }
      }
      rowVals.push(quantileOf(vals, 0.32));
    }
    gaps.push(rowVals);
  }

  const profile = new CyanotypeProfile({ raw, rgb, noise, gaps });
  return { profile, xy };
}

/**
 * Automatic orientation search for standard A5 / A4 K-101 calibration scans.
 * Returns null if no confident automatic match is found (caller can offer manual 4-corner tool).
 */
export function autoDetectK101Target(
  img: ImageData
): { profile: CyanotypeProfile; xy: [number, number][]; H: number[] } | null {
  const { width: w, height: h, data } = img;
  let bestScore = -1;
  let bestH: number[] | null = null;

  const sampleGray = (x: number, y: number): number => {
    const [r, g, b] = sampleRgbBilinear(data, w, h, x, y, true);
    return r * 0.299 + g * 0.587 + b * 0.114;
  };

  for (const flip of [false, true]) {
    for (let rot = 0; rot < 4; rot++) {
      const base: [number, number][] = [
        [0, 0],
        [w - 1, 0],
        [w - 1, h - 1],
        [0, h - 1],
      ];
      const rolled = [0, 1, 2, 3].map((i) => base[(i + rot) % 4]);
      const quad = flip ? [rolled[1], rolled[0], rolled[3], rolled[2]] : rolled;
      for (const chartH of [148, 297]) {
        const src: [number, number][] = [
          [0, 148 - chartH],
          [210, 148 - chartH],
          [210, 148],
          [0, 148],
        ];
        const H = homographyFrom4Pts(src, quad);
        // Check patch ratio and bounds
        const p0 = projectPoint(H, PATCH_COORDS[0][0], PATCH_COORDS[0][1]);
        const p9 = projectPoint(H, PATCH_COORDS[9][0], PATCH_COORDS[9][1]);
        const p90 = projectPoint(H, PATCH_COORDS[90][0], PATCH_COORDS[90][1]);
        const sx = Math.hypot(p0[0] - p9[0], p0[1] - p9[1]) / 177;
        const sy = Math.hypot(p0[0] - p90[0], p0[1] - p90[1]) / 102;
        if (sx < 0.8 || sy < 0.8 || sx / sy <= 0.65 || sx / sy >= 1.55) continue;

        let inBounds = true;
        const mid: number[] = [];
        const back: number[] = [];
        for (let i = 0; i < 101; i++) {
          const [pxMm, pyMm] = PATCH_COORDS[i];
          const c = projectPoint(H, pxMm, pyMm);
          if (c[0] < 0 || c[1] < 0 || c[0] >= w || c[1] >= h) {
            inBounds = false;
            break;
          }
          let ms = 0;
          for (const dx of [-3, 0, 3]) {
            for (const dy of [-2.8, 0, 2.8]) {
              const pt = projectPoint(H, pxMm + dx, pyMm + dy);
              ms += sampleGray(pt[0], pt[1]);
            }
          }
          mid.push(ms / 9);
          const bs =
            sampleGray(...projectPoint(H, pxMm + 6.2, pyMm)) +
            sampleGray(...projectPoint(H, pxMm - 6.1, pyMm)) +
            sampleGray(...projectPoint(H, pxMm, pyMm + 5.65)) +
            sampleGray(...projectPoint(H, pxMm, pyMm - 5.65));
          back.push(bs / 4);
        }
        if (!inBounds) continue;

        const span = medianOf(mid.slice(0, 12)) - medianOf(mid.slice(-12));
        const difs = mid.slice(0, 50).map((m, i) => m - back[i]);
        if (span < 12 || medianOf(difs) < 5) continue;

        let diffMean = 0;
        let brightFrac = 0;
        for (const d of difs) {
          diffMean += Math.max(-span, Math.min(span, d));
          if (d > span * 0.14) brightFrac++;
        }
        diffMean /= difs.length;
        brightFrac /= difs.length;

        let stdAcc = 0;
        for (let i = 1; i < mid.length; i++) {
          const g = mid[i] - mid[i - 1];
          stdAcc += g * g;
        }
        const gradStd = Math.sqrt(stdAcc / (mid.length - 1));
        const sc = diffMean / span + 0.5 * brightFrac - gradStd / span;
        if (sc > bestScore) {
          bestScore = sc;
          bestH = H;
        }
      }
    }
  }

  if (bestScore < 0.21 || !bestH) return null;
  try {
    const { profile, xy } = measureTargetFromHomography(img, bestH);
    return { profile, xy, H: bestH };
  } catch {
    return null;
  }
}

/** Realistic built-in Prussian Blue demo calibration profile (classic ferric citrate + Arches cotton). */
export function createDemoCyanotypeProfile(
  preset: 'prussian_classic' | 'solarized_deep' | 'tea_tannin' | 'stack_layer2' | 'stack_layer3' = 'prussian_classic'
): CyanotypeProfile {
  const configs = {
    prussian_classic: {
      blackY: 0.022,
      whiteY: 0.88,
      blackRgb: [10, 32, 68],
      midRgb: [28, 92, 148],
      whiteRgb: [246, 242, 232],
      gamma: 1.15,
      lampDip: 0.075,
      source: '示例 · 经典普鲁士蓝 101 档',
    },
    solarized_deep: {
      blackY: 0.015,
      whiteY: 0.84,
      blackRgb: [14, 22, 52],
      midRgb: [18, 70, 138],
      whiteRgb: [242, 237, 225],
      gamma: 1.32,
      lampDip: 0.095,
      source: '示例 · 日晒过曝深靛 101 档',
    },
    tea_tannin: {
      blackY: 0.028,
      whiteY: 0.82,
      blackRgb: [28, 22, 30],
      midRgb: [68, 92, 114],
      whiteRgb: [238, 228, 206],
      gamma: 1.08,
      lampDip: 0.06,
      source: '示例 · 绿茶单宁调色 101 档',
    },
    stack_layer2: {
      blackY: 0.018,
      whiteY: 0.935,
      blackRgb: [9, 28, 62],
      midRgb: [26, 86, 142],
      whiteRgb: [250, 247, 240],
      gamma: 1.28,
      lampDip: 0.06,
      source: '示例 · 双片叠加实晒',
    },
    stack_layer3: {
      blackY: 0.015,
      whiteY: 0.968,
      blackRgb: [8, 24, 56],
      midRgb: [24, 82, 138],
      whiteRgb: [252, 250, 245],
      gamma: 1.38,
      lampDip: 0.055,
      source: '示例 · 三片叠加实晒',
    },
  };

  const cfg = configs[preset];
  const raw: number[] = [];
  const rgb: number[][] = [];
  const noise: number[] = [];

  for (let k = 0; k <= 100; k++) {
    const t = k / 100;
    // Realistic cyanotype H&D S-curve: long shadow toe, steep midtone, gentle highlight shoulder
    const s = t * t * (3 - 2 * t);
    const shaped = Math.pow(0.45 * t + 0.55 * s, cfg.gamma);
    const y = cfg.blackY + (cfg.whiteY - cfg.blackY) * shaped;
    raw.push(y);
    noise.push(0.002 + 0.004 * Math.sin(k * 0.13) * Math.sin(k * 0.13));

    const r =
      t < 0.5
        ? cfg.blackRgb[0] + (cfg.midRgb[0] - cfg.blackRgb[0]) * (t * 2)
        : cfg.midRgb[0] + (cfg.whiteRgb[0] - cfg.midRgb[0]) * ((t - 0.5) * 2);
    const g =
      t < 0.5
        ? cfg.blackRgb[1] + (cfg.midRgb[1] - cfg.blackRgb[1]) * (t * 2)
        : cfg.midRgb[1] + (cfg.whiteRgb[1] - cfg.midRgb[1]) * ((t - 0.5) * 2);
    const b =
      t < 0.5
        ? cfg.blackRgb[2] + (cfg.midRgb[2] - cfg.blackRgb[2]) * (t * 2)
        : cfg.midRgb[2] + (cfg.whiteRgb[2] - cfg.midRgb[2]) * ((t - 0.5) * 2);

    // Slight paper brightness calibration alignment
    const lr = LIN[Math.round(Math.max(0, Math.min(255, r)))];
    const lg = LIN[Math.round(Math.max(0, Math.min(255, g)))];
    const lb = LIN[Math.round(Math.max(0, Math.min(255, b)))];
    const curY = Math.max(1e-5, lr * 0.22249 + lg * 0.71689 + lb * 0.06062);
    const sc = y / curY;
    rgb.push([linearToSrgbByte(lr * sc), linearToSrgbByte(lg * sc), linearToSrgbByte(lb * sc)]);
  }

  // Synthesize gentle center-strong UV lamp falloff in the 11×10 clear-gap field
  const gaps: number[][] = [];
  for (let r = 0; r < 11; r++) {
    const ny = (r / 10) * 2 - 1;
    const row: number[] = [];
    for (let c = 0; c < 10; c++) {
      const nx = (c / 9) * 2 - 1;
      const dist2 = nx * nx * 0.65 + ny * ny * 0.45;
      // Deeper blue (lower Y) in center where lamp is strongest
      const factor = 1 + cfg.lampDip * (1 - dist2);
      row.push(Math.max(0.01, cfg.whiteY * Math.pow(cfg.blackY / cfg.whiteY, factor)));
    }
    gaps.push(row);
  }

  // Realistic 4-channel CMYK demo strips (only for single-plate presets)
  const channels = preset.startsWith('stack_')
    ? null
    : [
        // C: modest UV blocking
        Array.from({ length: 21 }, (_, j) => cfg.blackY + (cfg.whiteY - cfg.blackY) * Math.pow(j / 20, 1.55) * 0.34),
        // M: moderate UV blocking
        Array.from({ length: 21 }, (_, j) => cfg.blackY + (cfg.whiteY - cfg.blackY) * Math.pow(j / 20, 1.25) * 0.56),
        // Y: strong UV blocking (yellow absorbs UV!)
        Array.from({ length: 21 }, (_, j) => cfg.blackY + (cfg.whiteY - cfg.blackY) * Math.pow(j / 20, 0.92) * 0.92),
        // K: black ink blocking
        Array.from({ length: 21 }, (_, j) => cfg.blackY + (cfg.whiteY - cfg.blackY) * Math.pow(j / 20, 1.15)),
      ];

  const pr = new CyanotypeProfile({
    raw,
    rgb,
    noise,
    gaps,
    channels,
    source: cfg.source,
    correct: true,
    strength: 0,
    turn: -1,
    radial: false,
  });
  pr.autoStrength = suggestedLight(pr);
  return pr;
}
