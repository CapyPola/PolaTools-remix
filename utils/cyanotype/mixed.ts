// SPDX-License-Identifier: CC-BY-SA-3.0
// Ported from frank19776/CyanotypeStudio (mixed.py)
// A5 CMYK strip reader, 36-bit barcode codec, A5 merge, and mixed trial target PDF generator.

import {
  CyanotypeProfile,
  FOUR_STRIP_COORDS,
  homographyFrom4Pts,
  isotonic,
  medianOf,
  PATCH_COORDS,
  projectPoint,
  rgbLuminance,
  sampleRgbBilinear,
} from './core';
import { DeviceCmykPdfWriter } from './pdfWriter';
import { MM } from './paper';

/** Encode [C, M, Y, 100] recipe into the 36-bit verification barcode. */
export function encodeRecipeBits(recipe: readonly number[]): string {
  const d = [0, 1, 2].map((i) => Math.max(0, Math.min(100, Math.round(recipe[i]))));
  const check = (d[0] * 3 + d[1] * 5 + d[2] * 7) % 127;
  return (
    '10110010' +
    d.map((v) => v.toString(2).padStart(7, '0')).join('') +
    check.toString(2).padStart(7, '0')
  );
}

/** Decode optional 36-bit barcode from a calibrated A5/A4 mixed target scan. */
export function decodeRecipeBarcode(
  img: ImageData,
  H: readonly number[]
): [number, number, number, number] | null {
  const { width, height, data } = img;
  const vals: number[] = [];
  for (let i = 0; i < 36; i++) {
    const col: number[] = [];
    for (const y of [134, 135, 136, 137, 138]) {
      const [sx, sy] = projectPoint(H, 51.35 + 2.7 * i, y);
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;
      const [r, g, b] = sampleRgbBilinear(data, width, height, sx, sy);
      col.push(rgbLuminance(r, g, b));
    }
    vals.push(medianOf(col));
  }
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  if (maxV - minV < 0.04) return null;
  const thresh = (minV + maxV) * 0.5;
  const code = vals.map((v) => (v > thresh ? '1' : '0')).join('');
  const c = [
    parseInt(code.slice(8, 15), 2),
    parseInt(code.slice(15, 22), 2),
    parseInt(code.slice(22, 29), 2),
    100,
  ];
  const total = c[0] + c[1] + c[2] + c[3];
  if (Math.max(...c) <= 100 && total > 100 && total <= 300 && encodeRecipeBits(c) === code) {
    return c as [number, number, number, number];
  }
  return null;
}

/** Sample 4×21 CMYK strips mapped through homography H. */
export function sampleFourStrips(
  img: ImageData,
  H: readonly number[],
  above = false
): { channels: number[][]; rgb: number[][][]; noise: number[][]; xy: [number, number][] } | null {
  const { width, height, data } = img;
  const med: number[][] = [];
  const rgbOut: number[][][] = [];
  const stdOut: number[][] = [];
  const xy: [number, number][] = [];

  for (let r = 0; r < 4; r++) {
    const mRow = new Array<number>(21);
    const rgbRow = new Array<number[]>(21);
    const sRow = new Array<number>(21);
    for (let j = 0; j < 21; j++) {
      const [ux, uy] = FOUR_STRIP_COORDS[r * 21 + j];
      const pt = projectPoint(H, ux, uy);
      xy.push(pt);
      const ys: number[] = [];
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      for (let vy = -2; vy <= 2; vy++) {
        const dy = (vy / 2) * 5.2;
        for (let vx = -1; vx <= 1; vx++) {
          const dx = vx * 1.9;
          const [sx, sy] = projectPoint(H, ux + dx, uy + dy);
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;
          const [rr, gg, bb] = sampleRgbBilinear(data, width, height, sx, sy);
          rs.push(rr);
          gs.push(gg);
          bs.push(bb);
          ys.push(rgbLuminance(rr, gg, bb));
        }
      }
      const dstJ = 20 - j;
      const m = medianOf(ys);
      mRow[dstJ] = m;
      rgbRow[dstJ] = [medianOf(rs), medianOf(gs), medianOf(bs)];
      sRow[dstJ] = medianOf(ys.map((y) => Math.abs(y - m)));
    }
    med.push(mRow);
    rgbOut.push(rgbRow);
    stdOut.push(sRow);
  }

  const k = med[3];
  const span = k[20] - k[0];
  if (span < 0.04) return null;
  const isoK = isotonic(k);
  const stdK = Math.sqrt(k.reduce((a, v, i) => a + (v - isoK[i]) * (v - isoK[i]), 0) / 21);
  const medStd = medianOf(stdOut.flat());
  if (stdK > 0.12 * span || medStd > 0.12 * span) return null;
  if (med.some((row) => row[20] - row[0] < -0.03)) return null;

  // Verify flank whitespace between strips
  const flankVals: number[] = [];
  for (let j = 0; j < 6; j++) {
    const [ux, uy] = FOUR_STRIP_COORDS[3 * 21 + j];
    const [sx, sy] = projectPoint(H, ux, uy + (above ? -13.2 : 13.2));
    const [rr, gg, bb] = sampleRgbBilinear(data, width, height, sx, sy, true);
    flankVals.push(rgbLuminance(rr, gg, bb));
  }
  const edge =
    med[3].slice(-6).reduce((a, b) => a + b, 0) / 6 -
    flankVals.reduce((a, b) => a + b, 0) / 6;
  if (edge < 0.12 * span) return null;

  return { channels: med, rgb: rgbOut, noise: stdOut, xy };
}

/** Auto-detect standalone A5 CMYK 4-strip chart (21 steps per channel). */
export function detectA5CmykChart(
  img: ImageData
): { profile: CyanotypeProfile; xy: [number, number][] } | null {
  const { width: w, height: h } = img;
  const base: [number, number][] = [
    [0, 0],
    [w - 1, 0],
    [w - 1, h - 1],
    [0, h - 1],
  ];
  const rect: [number, number][] = [
    [0, 0],
    [210, 0],
    [210, 148],
    [0, 148],
  ];

  for (let rot = 0; rot < 4; rot++) {
    const quad = [0, 1, 2, 3].map((i) => base[(i + rot) % 4]);
    const eTop = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]);
    const eSide = Math.hypot(quad[2][0] - quad[1][0], quad[2][1] - quad[1][1]);
    const aspect = eTop / Math.max(1, eSide);
    if (aspect <= 1.12 || aspect >= 1.8) continue;

    for (const dest of [quad, [quad[1], quad[0], quad[3], quad[2]]]) {
      const H = homographyFrom4Pts(rect, dest);
      const res = sampleFourStrips(img, H, true);
      if (!res) continue;
      const expand = (arr: number[]) =>
        Array.from({ length: 101 }, (_, k) => {
          const pos = k / 5;
          const lo = Math.floor(pos);
          const hi = Math.min(20, lo + 1);
          return arr[lo] + (arr[hi] - arr[lo]) * (pos - lo);
        });
      const rgb101: number[][] = Array.from({ length: 101 }, (_, k) => {
        const pos = k / 5;
        const lo = Math.floor(pos);
        const hi = Math.min(20, lo + 1);
        const t = pos - lo;
        return [0, 1, 2].map(
          (ch) => res.rgb[3][lo][ch] + (res.rgb[3][hi][ch] - res.rgb[3][lo][ch]) * t
        );
      });
      const pr = new CyanotypeProfile({
        raw: expand(res.channels[3]),
        rgb: rgb101,
        noise: expand(res.noise[3]),
        correct: false,
        channels: res.channels,
        coarse: true,
      });
      pr.valid = false;
      return { profile: pr, xy: res.xy };
    }
  }
  return null;
}

/** Merge a full 101-step K calibration with a separately scanned A5 4-channel CMYK chart. */
export function combineA5Profile(
  base: CyanotypeProfile,
  chart: CyanotypeProfile,
  filename: string
): CyanotypeProfile {
  if (base.coarse || base.verified || !chart.coarse || !chart.channels) {
    throw new Error('请先选择 101 档纯 K 校准，再导入 A5 四色实晒稿。');
  }
  const merged = base.revised({
    channels: chart.channels.map((r) => r.slice()),
    recipe: null,
    cmyk_source: filename,
    edits: { main: base.edits.main || {} },
  });
  merged.extraXy = null;
  return merged;
}

/**
 * Generate a real printable DeviceCMYK Mixed Trial Target PDF directly in browser
 * (ported from mixed.py trial()). Loads /assets/cyanotype-targets/reference.png.
 */
export async function generateMixedTrialPdf(recipe: readonly number[]): Promise<Blob> {
  const res = await fetch('/assets/cyanotype-targets/reference.png');
  if (!res.ok) throw new Error('未能加载色靶底图 reference.png。');
  const blob = await res.blob();
  const imgUrl = URL.createObjectURL(blob);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('色靶底图解码失败。'));
    el.src = imgUrl;
  });
  URL.revokeObjectURL(imgUrl);

  // Use 7 px/mm (1470×1036) matching reference.png natively — super crisp & fast in browser
  const scale = 7;
  const W = 210 * scale;
  const H = 148 * scale;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, W, H);
  const refData = ctx.getImageData(0, 0, W, H).data;

  // Build CMYK buffer from inverted grayscale landmarks (white background = 0, dark marks = K 255)
  const cmyk = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const k = 255 - refData[i * 4];
    cmyk[i * 4 + 3] = k;
  }

  const fillBox = (xMm: number, yMm: number, wMm: number, hMm: number, col: [number, number, number, number]) => {
    const x0 = Math.max(0, Math.round(xMm * scale));
    const y0 = Math.max(0, Math.round(yMm * scale));
    const x1 = Math.min(W, Math.round((xMm + wMm) * scale));
    const y1 = Math.min(H, Math.round((yMm + hMm) * scale));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const o = (y * W + x) * 4;
        cmyk[o] = col[0];
        cmyk[o + 1] = col[1];
        cmyk[o + 2] = col[2];
        cmyk[o + 3] = col[3];
      }
    }
  };

  const empty: [number, number, number, number] = [0, 0, 0, 0];
  const black: [number, number, number, number] = [0, 0, 0, 255];

  for (let i = 0; i < 100; i++) {
    const [px, py] = PATCH_COORDS[i];
    fillBox(px - 5.23, py - 4.96, 10.46, 9.92, empty);
    const level = Math.round((255 * (100 - i)) / 100);
    fillBox(px - 5, py - 4.7, 10, 9.4, [
      Math.round((level * recipe[0]) / 100),
      Math.round((level * recipe[1]) / 100),
      Math.round((level * recipe[2]) / 100),
      Math.round((level * recipe[3]) / 100),
    ]);
  }

  // Clear header & barcode strip
  fillBox(5, 4, 200, 10, empty);
  fillBox(45, 130, 159, 13, empty);

  // Render crisp header text onto canvas and stamp as K channel
  const txtCanvas = document.createElement('canvas');
  txtCanvas.width = W;
  txtCanvas.height = Math.round(14 * scale);
  const tCtx = txtCanvas.getContext('2d')!;
  tCtx.fillStyle = '#ffffff';
  tCtx.fillRect(0, 0, txtCanvas.width, txtCanvas.height);
  tCtx.fillStyle = '#000000';
  tCtx.font = `bold ${Math.round(4.6 * scale)}px Arial, sans-serif`;
  tCtx.textBaseline = 'middle';
  tCtx.fillText(
    `CMYK   /   C ${Math.round(recipe[0])}%   M ${Math.round(recipe[1])}%   Y ${Math.round(recipe[2])}%   K ${Math.round(recipe[3])}%     /     MIX  100 - 0%`,
    8 * scale,
    9 * scale
  );
  const tData = tCtx.getImageData(0, 0, txtCanvas.width, txtCanvas.height).data;
  for (let y = 0; y < txtCanvas.height; y++) {
    for (let x = 0; x < W; x++) {
      const val = 255 - tData[(y * W + x) * 4];
      if (val > 8) cmyk[(y * W + x) * 4 + 3] = val;
    }
  }

  // Draw 36-bit barcode
  const code = encodeRecipeBits(recipe);
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '1') {
      fillBox(50.2 + i * 2.7, 132.3, 2.3, 7.4, black);
    }
  }

  const writer = new DeviceCmykPdfWriter();
  await writer.addSinglePage([210 * MM, 148 * MM], { width: W, height: H, data: cmyk });
  return writer.finish();
}
