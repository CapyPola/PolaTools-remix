// Pure pixel color analysis for Annual Gradient Collage (DOM-free, safe in Web Workers).
// Excludes white/Polaroid frames during analysis only, extracts dominant/mean CIELAB,
// saturation, colorfulness, edge strips, and quadrants for seamless neighbor matching.

import {
  LabColor,
  PhotoColorProfile,
  labToHueDeg,
  rgbToLab,
} from './annualCollageSolver';

function isNearWhitePixel(r: number, g: number, b: number): boolean {
  const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
  const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
  return minC >= 208 && maxC >= 224 && maxC - minC <= 26;
}

function detectInnerContentBox(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { x0: number; y0: number; x1: number; y1: number; hasFrame: boolean; ratio: number } {
  const maxTrimSide = Math.floor(w * 0.28);
  const maxTrimTop = Math.floor(h * 0.28);
  const maxTrimBottom = Math.floor(h * 0.36);

  const rowWhiteFrac = (y: number, sx: number, ex: number): number => {
    let white = 0;
    let total = 0;
    for (let x = sx; x < ex; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] < 24 || isNearWhitePixel(data[o], data[o + 1], data[o + 2])) white++;
      total++;
    }
    return total > 0 ? white / total : 0;
  };

  const colWhiteFrac = (x: number, sy: number, ey: number): number => {
    let white = 0;
    let total = 0;
    for (let y = sy; y < ey; y++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] < 24 || isNearWhitePixel(data[o], data[o + 1], data[o + 2])) white++;
      total++;
    }
    return total > 0 ? white / total : 0;
  };

  const THRESH = 0.88;
  let y0 = 0;
  while (y0 < maxTrimTop && rowWhiteFrac(y0, 0, w) >= THRESH) y0++;

  let y1 = h;
  while (h - y1 < maxTrimBottom && y1 - 1 > y0 + 8 && rowWhiteFrac(y1 - 1, 0, w) >= THRESH) y1--;

  let x0 = 0;
  while (x0 < maxTrimSide && colWhiteFrac(x0, y0, y1) >= THRESH) x0++;

  let x1 = w;
  while (w - x1 < maxTrimSide && x1 - 1 > x0 + 8 && colWhiteFrac(x1 - 1, y0, y1) >= THRESH) x1--;

  while (y0 < maxTrimTop && y1 - y0 > Math.max(12, h * 0.35) && rowWhiteFrac(y0, x0, x1) >= THRESH) {
    y0++;
  }
  while (
    h - y1 < maxTrimBottom &&
    y1 - y0 > Math.max(12, h * 0.35) &&
    rowWhiteFrac(y1 - 1, x0, x1) >= THRESH
  ) {
    y1--;
  }

  const trimmedPx = w * h - (x1 - x0) * (y1 - y0);
  const ratio = trimmedPx / Math.max(1, w * h);
  const hasFrame = ratio >= 0.045 && (x0 > 0 || y0 > 0 || x1 < w || y1 < h);
  if (hasFrame) {
    if (x0 > 0 && x1 - x0 > 10) x0 += 1;
    if (x1 < w && x1 - x0 > 10) x1 -= 1;
    if (y0 > 0 && y1 - y0 > 10) y0 += 1;
    if (y1 < h && y1 - y0 > 10) y1 -= 1;
  } else {
    x0 = 0;
    y0 = 0;
    x1 = w;
    y1 = h;
  }
  return { x0, y0, x1, y1, hasFrame, ratio: hasFrame ? ratio : 0 };
}

function weightedAvgLab(
  sumL: number,
  sumA: number,
  sumB: number,
  sumW: number,
  fallback: LabColor
): LabColor {
  if (sumW <= 1e-6) return fallback;
  return { l: sumL / sumW, a: sumA / sumW, b: sumB / sumW };
}

export function analyzePixelBuffer(
  id: string,
  data: Uint8ClampedArray,
  w: number,
  h: number
): PhotoColorProfile {
  const box = detectInnerContentBox(data, w, h);
  const cw = Math.max(1, box.x1 - box.x0);
  const ch = Math.max(1, box.y1 - box.y0);

  const HUE_BINS = 24;
  const binWeight = new Float64Array(HUE_BINS);
  const binSumL = new Float64Array(HUE_BINS);
  const binSumA = new Float64Array(HUE_BINS);
  const binSumB = new Float64Array(HUE_BINS);

  let meanSumL = 0;
  let meanSumA = 0;
  let meanSumB = 0;
  let meanSumW = 0;
  let satSum = 0;
  let colorfulCount = 0;
  let validCount = 0;

  const edgeL = [0, 0, 0, 0];
  const edgeA = [0, 0, 0, 0];
  const edgeB = [0, 0, 0, 0];
  const edgeW = [0, 0, 0, 0];

  const qL = [0, 0, 0, 0];
  const qA = [0, 0, 0, 0];
  const qB = [0, 0, 0, 0];
  const qW = [0, 0, 0, 0];

  const stripX = Math.max(1, Math.round(cw * 0.22));
  const stripY = Math.max(1, Math.round(ch * 0.22));
  const midX = box.x0 + cw * 0.5;
  const midY = box.y0 + ch * 0.5;

  for (let y = box.y0; y < box.y1; y++) {
    for (let x = box.x0; x < box.x1; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] < 40) continue;

      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const lab = rgbToLab(r, g, b);
      const chroma = Math.hypot(lab.a, lab.b);
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

      const isWhiteGlare = lab.l > 92 && chroma < 10;
      const pw = isWhiteGlare ? 0.12 : 1.0;

      meanSumL += lab.l * pw;
      meanSumA += lab.a * pw;
      meanSumB += lab.b * pw;
      meanSumW += pw;
      satSum += sat * pw;
      validCount += 1;
      if (chroma >= 14) colorfulCount += 1;

      if (!isWhiteGlare && chroma >= 8) {
        const hDeg = labToHueDeg(lab.a, lab.b);
        const bin = Math.min(HUE_BINS - 1, Math.floor((hDeg / 360) * HUE_BINS));
        const hw = Math.pow(chroma, 1.35) * (lab.l > 12 && lab.l < 92 ? 1 : 0.45);
        binWeight[bin] += hw;
        binSumL[bin] += lab.l * hw;
        binSumA[bin] += lab.a * hw;
        binSumB[bin] += lab.b * hw;
      }

      const ew = pw * (1 + Math.min(1.8, chroma / 35));
      if (y < box.y0 + stripY) {
        edgeL[0] += lab.l * ew;
        edgeA[0] += lab.a * ew;
        edgeB[0] += lab.b * ew;
        edgeW[0] += ew;
      }
      if (x >= box.x1 - stripX) {
        edgeL[1] += lab.l * ew;
        edgeA[1] += lab.a * ew;
        edgeB[1] += lab.b * ew;
        edgeW[1] += ew;
      }
      if (y >= box.y1 - stripY) {
        edgeL[2] += lab.l * ew;
        edgeA[2] += lab.a * ew;
        edgeB[2] += lab.b * ew;
        edgeW[2] += ew;
      }
      if (x < box.x0 + stripX) {
        edgeL[3] += lab.l * ew;
        edgeA[3] += lab.a * ew;
        edgeB[3] += lab.b * ew;
        edgeW[3] += ew;
      }

      const qi = (y >= midY ? 2 : 0) + (x >= midX ? 1 : 0);
      qL[qi] += lab.l * ew;
      qA[qi] += lab.a * ew;
      qB[qi] += lab.b * ew;
      qW[qi] += ew;
    }
  }

  const mean: LabColor =
    meanSumW > 1e-6
      ? { l: meanSumL / meanSumW, a: meanSumA / meanSumW, b: meanSumB / meanSumW }
      : { l: 50, a: 0, b: 0 };

  let bestBin = -1;
  let bestScore = 0;
  let totalHueW = 0;
  for (let i = 0; i < HUE_BINS; i++) {
    totalHueW += binWeight[i];
    const score =
      binWeight[(i - 1 + HUE_BINS) % HUE_BINS] * 0.5 +
      binWeight[i] +
      binWeight[(i + 1) % HUE_BINS] * 0.5;
    if (score > bestScore) {
      bestScore = score;
      bestBin = i;
    }
  }

  const colorfulRatio = validCount > 0 ? colorfulCount / validCount : 0;
  const meanSat = meanSumW > 1e-6 ? satSum / meanSumW : 0;

  let dominant: LabColor = mean;
  if (bestBin >= 0 && totalHueW > 10 && colorfulRatio >= 0.06) {
    let dL = 0;
    let dA = 0;
    let dB = 0;
    let dW = 0;
    for (const delta of [-1, 0, 1]) {
      const idx = (bestBin + delta + HUE_BINS) % HUE_BINS;
      const kw = delta === 0 ? 1 : 0.65;
      dW += binWeight[idx] * kw;
      dL += binSumL[idx] * kw;
      dA += binSumA[idx] * kw;
      dB += binSumB[idx] * kw;
    }
    if (dW > 1e-6) {
      const blend = Math.min(0.72, Math.max(0.28, colorfulRatio * 1.15));
      dominant = {
        l: mean.l * 0.68 + (dL / dW) * 0.32,
        a: mean.a * (1 - blend) + (dA / dW) * blend,
        b: mean.b * (1 - blend) + (dB / dW) * blend,
      };
    }
  }

  return {
    id,
    dominant,
    mean,
    hue: labToHueDeg(dominant.a, dominant.b),
    chroma: Math.hypot(dominant.a, dominant.b),
    lightness: mean.l,
    saturation: meanSat,
    colorfulRatio,
    hasWhiteFrame: box.hasFrame,
    frameAreaRatio: box.ratio,
    contentBox: [box.x0 / w, box.y0 / h, box.x1 / w, box.y1 / h],
    edges: {
      top: weightedAvgLab(edgeL[0], edgeA[0], edgeB[0], edgeW[0], mean),
      right: weightedAvgLab(edgeL[1], edgeA[1], edgeB[1], edgeW[1], mean),
      bottom: weightedAvgLab(edgeL[2], edgeA[2], edgeB[2], edgeW[2], mean),
      left: weightedAvgLab(edgeL[3], edgeA[3], edgeB[3], edgeW[3], mean),
    },
    quadrants: [
      weightedAvgLab(qL[0], qA[0], qB[0], qW[0], mean),
      weightedAvgLab(qL[1], qA[1], qB[1], qW[1], mean),
      weightedAvgLab(qL[2], qA[2], qB[2], qW[2], mean),
      weightedAvgLab(qL[3], qA[3], qB[3], qW[3], mean),
    ],
  };
}
