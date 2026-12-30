// SPDX-License-Identifier: CC-BY-SA-3.0
// Ported from frank19776/CyanotypeStudio (stacking.py & proofs.py stack_proof)
// Multi-sheet K-only negative stacking (2 or 3 films: BASE + MASK 1 + optional MASK 2)
// with registration crosshairs, concentric alignment rings, and 20 mm physical scale ruler.

import {
  buildLampMap,
  CyanotypeProfile,
  INTENT_RELATIVE,
  interp1,
  renderPlateK,
  RenderIntent,
  rgbLuminance,
} from './core';
import { MM } from './paper';

export interface StackOptions {
  knee: number; // 0..99, default 70
  strength: number; // 0..100, default 100
  sharpen: boolean;
  mirror: boolean;
  intent: RenderIntent;
  dpi: number;
  tones: [number, number];
}

export const DEFAULT_STACK_OPTIONS: StackOptions = {
  knee: 70,
  strength: 100,
  sharpen: false,
  mirror: false,
  intent: INTENT_RELATIVE,
  dpi: 300,
  tones: [0, 0],
};

export function validateStackProfiles(profiles: CyanotypeProfile[]): void {
  if (profiles.length !== 2 && profiles.length !== 3) {
    throw new Error('请先载入 2 层或 3 层纯 K 校准曲线（主片 + 叠加实晒）。');
  }
  for (let i = 0; i < profiles.length; i++) {
    const p = profiles[i];
    if (p.coarse || p.verified || p.recipe !== null) {
      throw new Error('叠片模式请使用 101 档纯 K 校准，不能使用四色试配或混合靶。');
    }
    if (i > 0 && p.white <= profiles[i - 1].white) {
      throw new Error(
        `第 ${i + 1} 层未测到 K100 提白增益（当前 ${(p.white * 100).toFixed(1)}% ≤ 上一层 ${(profiles[i - 1].white * 100).toFixed(1)}%）。请检查导入顺序或移除第三层。`
      );
    }
  }
}

/**
 * Exact port of stacking.py mask_tables().
 * Returns 1 table for 2-sheet stack (MASK 1) or 2 tables for 3-sheet stack (MASK 1, MASK 2).
 */
export function computeMaskTables(
  profiles: CyanotypeProfile[],
  opts: StackOptions
): Uint8Array[] {
  validateStackProfiles(profiles);
  const kAxis = Array.from({ length: 256 }, (_, i) => (i / 255) * 100);
  const x101 = Array.from({ length: 101 }, (_, i) => i);

  const curves = profiles.map((p) => kAxis.map((kv) => interp1(kv, x101, p.fit)));
  const base = curves[0];
  const baseSpan = Math.max(1e-7, base[255] - base[0]);
  const rel = base.map((v) => (v - base[0]) / baseSpan);

  const lastZero = curves[curves.length - 1][0];
  const floor = base.map((v, i) => v + (lastZero - base[0]) * (1 - rel[i]));
  const corrected = curves.map((row) =>
    row.map((v, i) => v + (lastZero - row[0]) * (1 - rel[i]))
  );

  // Cumulative monotonic envelope across layers
  const envelope: number[][] = [corrected[0].slice()];
  for (let l = 1; l < corrected.length; l++) {
    envelope.push(corrected[l].map((v, i) => Math.max(v, envelope[l - 1][i])));
  }

  const lastEnv = envelope[envelope.length - 1];
  const topGain = lastEnv[255] - floor[255];
  const target = kAxis.map((kv, i) => {
    const t = Math.max(0, Math.min(1, (kv - opts.knee) / Math.max(1, 100 - opts.knee)));
    const blend = t * t * (3 - 2 * t) * (opts.strength / 100);
    return floor[i] + blend * Math.min(lastEnv[i] - floor[i], rel[i] * topGain);
  });

  const response = rel.map((r, i) => 0.9 * r + (0.1 * kAxis[i]) / 100);
  const uniqX: number[] = [];
  const uniqI: number[] = [];
  for (let i = 0; i < 256; i++) {
    if (uniqX.length === 0 || response[i] > uniqX[uniqX.length - 1]) {
      uniqX.push(response[i]);
      uniqI.push(i);
    }
  }

  const ker = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
  const tables: Uint8Array[] = [];

  for (let l = 0; l < envelope.length - 1; l++) {
    const low = envelope[l];
    const high = envelope[l + 1];
    let ink = new Float64Array(256);
    for (let i = 0; i < 256; i++) {
      const gain = high[i] - low[i];
      const frac = gain > 1e-8 ? Math.max(0, Math.min(1, (target[i] - low[i]) / gain)) : 0;
      ink[i] = interp1(response[i] * frac, uniqX, uniqI);
    }
    // 5-tap binomial smoothing
    const smooth = new Float64Array(256);
    for (let i = 0; i < 256; i++) {
      let acc = 0;
      for (let d = -2; d <= 2; d++) {
        const si = Math.max(0, Math.min(255, i + d));
        acc += ink[si] * ker[d + 2];
      }
      smooth[i] = acc;
    }
    ink = smooth;

    const prevTable = tables.length > 0 ? tables[tables.length - 1] : null;
    const tbl = new Uint8Array(256);
    let runningMax = 0;
    for (let i = 0; i < 256; i++) {
      let v = ink[i];
      if (prevTable) v = Math.min(v, prevTable[i]);
      runningMax = Math.max(runningMax, v);
      v = Math.min(i, runningMax);
      if (kAxis[i] <= opts.knee) v = 0;
      tbl[i] = Math.max(0, Math.min(255, Math.round(v)));
    }
    if (opts.strength === 100) tbl[255] = 255;
    tables.push(tbl);
  }

  return tables;
}

/** Optional gentle UnsharpMask (radius 1.0, percent 35, threshold 3) matching PIL. */
export function applyLightUnsharp(img: ImageData): ImageData {
  const { width, height, data } = img;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const sy = Math.max(0, Math.min(height - 1, y + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const sx = Math.max(0, Math.min(width - 1, x + dx));
            sum += data[(sy * width + sx) * 4 + c];
            cnt++;
          }
        }
        const orig = data[idx + c];
        const diff = orig - sum / cnt;
        out[idx + c] =
          Math.abs(diff) >= 3
            ? Math.max(0, Math.min(255, Math.round(orig + diff * 0.35)))
            : orig;
      }
      out[idx + 3] = 255;
    }
  }
  return new ImageData(out, width, height);
}

/** Vector PDF registration marks (exact port of stacking.py marks()). */
export function stackRegistrationPdfOps(
  sheetPt: [number, number],
  page: number,
  layer: number,
  total: number
): string {
  const w = sheetPt[0] / MM;
  const h = sheetPt[1] / MM;
  const cmd: string[] = [
    'q',
    `${MM.toFixed(8)} 0 0 ${MM.toFixed(8)} 0 0 cm`,
    '0 0 0 1 K 0 0 0 1 k 0.15 w',
  ];
  const corners: [number, number][] = [
    [10, h - 10],
    [w - 10, h - 10],
    [10, 10],
    [w - 10, 10],
  ];
  for (const [cx, cy] of corners) {
    cmd.push(`q 1 0 0 1 ${cx.toFixed(5)} ${cy.toFixed(5)} cm`);
    cmd.push('-3.5 0 m 3.5 0 l 0 -3.5 m 0 3.5 l S');
    const r = 1.55 + 0.42 * (layer - 1);
    const c = 0.55228475 * r;
    cmd.push(
      `${r} 0 m ${r} ${c} ${c} ${r} 0 ${r} c ${-c} ${r} ${-r} ${c} ${-r} 0 c ` +
        `${-r} ${-c} ${-c} ${-r} 0 ${-r} c ${c} ${-r} ${r} ${-c} ${r} 0 c S Q`
    );
  }
  // Upper-left orientation triangle + staggered layer tick
  cmd.push(`16 ${h - 12} m 18 ${h - 8} l 20 ${h - 12} l h f`);
  cmd.push(`${22 + layer * 3} ${h - 11.5} 1.6 3 re f`);
  const label = layer === 1 ? 'BASE' : `MASK ${layer - 1}`;
  cmd.push(`BT /F1 2.65 Tf 16 9 Td (P${String(page).padStart(3, '0')}    ${layer}/${total}    ${label}) Tj ET`);
  cmd.push(`BT /F1 2.4 Tf ${w - 34} ${h - 11} Td (100%   /   K) Tj ET`);
  cmd.push(
    `${w - 37} 10 m ${w - 17} 10 l ${w - 37} 8.5 m ${w - 37} 11.5 l ${w - 17} 8.5 m ${w - 17} 11.5 l S`
  );
  cmd.push(`BT /F1 2.1 Tf ${w - 31} 11.5 Td (20 mm) Tj ET Q`);
  return cmd.join('\n') + '\n';
}

/** Port of proofs.py stack_proof(). */
export function renderStackProof(
  img: ImageData,
  profiles: CyanotypeProfile[],
  opts: StackOptions,
  simulate = false
): ImageData {
  const tables = computeMaskTables(profiles, opts);
  const src = opts.sharpen ? applyLightUnsharp(img) : img;
  const baseProfile = profiles[0].revised({});
  const canSim = simulate && (baseProfile.radial || (baseProfile.valid && baseProfile.correct));
  if (!canSim) {
    baseProfile.strength = 0;
    baseProfile.spatial = false;
  }
  const kPlate = renderPlateK(
    src,
    baseProfile,
    opts.mirror,
    opts.intent,
    opts.tones
  );

  const x101 = Array.from({ length: 101 }, (_, i) => i);
  const ramps = profiles.map((pr) => {
    const proof = pr.getProofRamp();
    const sb = Math.sqrt(Math.max(0, pr.black));
    const sw = Math.sqrt(Math.max(sb + 1e-6, pr.white));
    const rOut: [number, number, number][] = [];
    for (let i = 0; i < 256; i++) {
      const y = interp1((i / 255) * 100, x101, pr.fit);
      const r = Math.max(0, Math.min(1, (Math.sqrt(Math.max(0, y)) - sb) / (sw - sb)));
      const idx = Math.round(r * 1023) * 3;
      rOut.push([proof[idx], proof[idx + 1], proof[idx + 2]]);
    }
    return rOut;
  });

  const p0 = profiles[0];
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const kPct = (i / 255) * 100;
    const rel = (interp1(kPct, x101, p0.fit) - p0.black) / Math.max(1e-7, p0.white - p0.black);
    const resp = Math.max(1e-9, 0.9 * rel + 0.1 * (kPct / 100));
    let rr = ramps[0][i][0];
    let gg = ramps[0][i][1];
    let bb = ramps[0][i][2];
    for (let t = 0; t < tables.length; t++) {
      const tblVal = tables[t][i];
      const relT = (interp1((tblVal / 255) * 100, x101, p0.fit) - p0.black) / Math.max(1e-7, p0.white - p0.black);
      const respT = 0.9 * relT + 0.1 * (tblVal / 255);
      const w = respT / resp;
      rr += (ramps[t + 1][i][0] - rr) * w;
      gg += (ramps[t + 1][i][1] - gg) * w;
      bb += (ramps[t + 1][i][2] - bb) * w;
    }
    lut[i * 3] = Math.max(0, Math.min(255, Math.round(rr)));
    lut[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(gg)));
    lut[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(bb)));
  }

  const { width, height } = src;
  const out = new Uint8ClampedArray(width * height * 4);
  if (!canSim) {
    for (let i = 0; i < width * height; i++) {
      const kv = kPlate[i];
      const o = i * 4;
      out[o] = lut[kv * 3];
      out[o + 1] = lut[kv * 3 + 1];
      out[o + 2] = lut[kv * 3 + 2];
      out[o + 3] = 255;
    }
    return new ImageData(out, width, height);
  }

  // Lamp simulation after stacking
  const yMon = new Float64Array(256);
  let maxY = 0;
  for (let i = 0; i < 256; i++) {
    maxY = Math.max(maxY, rgbLuminance(lut[i * 3], lut[i * 3 + 1], lut[i * 3 + 2]));
    yMon[i] = maxY;
  }
  const uniqY: number[] = [];
  const uniqIdx: number[] = [];
  for (let i = 0; i < 256; i++) {
    if (uniqY.length === 0 || yMon[i] > uniqY[uniqY.length - 1]) {
      uniqY.push(yMon[i]);
      uniqIdx.push(i);
    }
  }
  const lw = Math.min(width, 320);
  const lh = Math.min(height, 320);
  const lamp = buildLampMap(p0, lw, lh);
  const yWhite = Math.max(1e-6, yMon[255]);

  for (let y = 0; y < height; y++) {
    const ly = Math.min(lh - 1, Math.floor((y + 0.5) * (lh / height)));
    for (let x = 0; x < width; x++) {
      const kv = kPlate[y * width + x];
      const lx = opts.mirror ? lw - 1 - Math.min(lw - 1, Math.floor((x + 0.5) * (lw / width))) : Math.min(lw - 1, Math.floor((x + 0.5) * (lw / width)));
      const local = lamp[ly * lw + lx];
      const adjusted = yWhite * Math.pow(Math.max(1e-6, yMon[kv] / yWhite), local);
      const q = Math.max(0, Math.min(255, Math.round(interp1(adjusted, uniqY, uniqIdx))));
      const o = (y * width + x) * 4;
      out[o] = lut[q * 3];
      out[o + 1] = lut[q * 3 + 1];
      out[o + 2] = lut[q * 3 + 2];
      out[o + 3] = 255;
    }
  }
  return new ImageData(out, width, height);
}

/** Render visual preview of a mask sheet (white = zero ink, dark = heavy ink). */
export function renderInkPreview(
  kPlate: Uint8Array,
  width: number,
  height: number,
  table: Uint8Array | null
): ImageData {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const kv = table ? table[kPlate[i]] : kPlate[i];
    const g = 255 - kv;
    const o = i * 4;
    out[o] = g;
    out[o + 1] = g;
    out[o + 2] = g;
    out[o + 3] = 255;
  }
  return new ImageData(out, width, height);
}
