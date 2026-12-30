// SPDX-License-Identifier: CC-BY-SA-3.0
// Ported from frank19776/CyanotypeStudio (phone.py)
// Browser-native white-field perspective correction & uneven lighting division.

import {
  gaussianBlur2D,
  homographyFrom4Pts,
  invert3x3,
  LIN,
  linearToSrgbByte,
  medianOf,
  projectPoint,
  quantileOf,
  sampleRgbBilinear,
} from './core';

/**
 * Warp an image given the 4 detected/manual white-field outer square centers
 * to the canonical 2376×1680 A4 coordinate frame.
 */
export function warpWhiteField(
  img: ImageData,
  corners: [number, number][]
): ImageData {
  const outW = 1188;
  const outH = 840;
  const refs: [number, number][] = [
    [14 * 4, 14 * 4],
    [283 * 4, 14 * 4],
    [283 * 4, 196 * 4],
    [14 * 4, 196 * 4],
  ];
  const invH = invert3x3(homographyFrom4Pts(refs, corners));
  const out = new Uint8ClampedArray(outW * outH * 4);
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const [sx, sy] = projectPoint(invH, x, y);
      const [r, g, b] = sampleRgbBilinear(img.data, img.width, img.height, sx, sy, true);
      const o = (y * outW + x) * 4;
      out[o] = Math.round(r);
      out[o + 1] = Math.round(g);
      out[o + 2] = Math.round(b);
      out[o + 3] = 255;
    }
  }
  return new ImageData(out, outW, outH);
}

/**
 * Divide out uneven phone-capture lighting using a rectified blank A4-White-Field shot
 * and a rectified shot containing the A5 cyanotype print in the center area.
 */
export function correctWithWhiteField(
  targetRectified: ImageData,
  whiteRectified: ImageData
): { image: ImageData; warning: string } {
  const W = targetRectified.width;
  const H = targetRectified.height;
  const srcD = targetRectified.data;
  const bgD = whiteRectified.data;

  // Compare white margins for global exposure/WB drift
  const ratioR: number[] = [];
  const ratioG: number[] = [];
  const ratioB: number[] = [];
  for (let y = Math.round(H * 0.16); y < Math.round(H * 0.84); y += 8) {
    for (let x = 0; x < W; x += 8) {
      const inLeft = x > W * 0.042 && x < W * 0.11;
      const inRight = x > W * 0.888 && x < W * 0.956;
      if (!inLeft && !inRight) continue;
      const i = (y * W + x) * 4;
      ratioR.push(LIN[srcD[i]] / Math.max(0.02, LIN[bgD[i]]));
      ratioG.push(LIN[srcD[i + 1]] / Math.max(0.02, LIN[bgD[i + 1]]));
      ratioB.push(LIN[srcD[i + 2]] / Math.max(0.02, LIN[bgD[i + 2]]));
    }
  }
  const drift = [medianOf(ratioR), medianOf(ratioG), medianOf(ratioB)];
  if (Math.min(...drift) < 0.56 || Math.max(...drift) > 1.8) {
    throw new Error('两次拍照亮度相差过大，请锁定曝光和白平衡重拍。');
  }

  // Crop center A5 window
  const x0 = Math.round(W * (348 / 2376));
  const x1 = Math.round(W * (2028 / 2376));
  const y0 = Math.round(H * (248 / 1680));
  const y1 = Math.round(H * (1432 / 1680));
  const cw = x1 - x0;
  const ch = y1 - y0;

  // Downsample white field to 105×74 and smooth with Gaussian sigma 1.65
  const lw = 105;
  const lh = 74;
  const fR = new Float32Array(lw * lh);
  const fG = new Float32Array(lw * lh);
  const fB = new Float32Array(lw * lh);
  const lumAll: number[] = [];

  for (let ly = 0; ly < lh; ly++) {
    const sy = y0 + Math.floor(((ly + 0.5) / lh) * ch);
    for (let lx = 0; lx < lw; lx++) {
      const sx = x0 + Math.floor(((lx + 0.5) / lw) * cw);
      const i = (sy * W + sx) * 4;
      const lr = LIN[bgD[i]];
      const lg = LIN[bgD[i + 1]];
      const lb = LIN[bgD[i + 2]];
      fR[ly * lw + lx] = lr;
      fG[ly * lw + lx] = lg;
      fB[ly * lw + lx] = lb;
      lumAll.push((lr + lg + lb) / 3);
    }
  }
  const q02 = quantileOf(lumAll, 0.02);
  const q50 = medianOf(lumAll);
  if (q02 < 0.09 || q02 < 0.33 * q50) {
    throw new Error('白场太暗、有明显遮挡或照片顺序错误。第一张应为空白定位页。');
  }

  const sR = gaussianBlur2D(fR, lw, lh, 1.65);
  const sG = gaussianBlur2D(fG, lw, lh, 1.65);
  const sB = gaussianBlur2D(fB, lw, lh, 1.65);

  let clipCount = 0;
  const out = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const ly = ((y + 0.5) / ch) * (lh - 1);
    const ly0 = Math.floor(ly);
    const ly1 = Math.min(lh - 1, ly0 + 1);
    const fy = ly - ly0;
    for (let x = 0; x < cw; x++) {
      const lx = ((x + 0.5) / cw) * (lw - 1);
      const lx0 = Math.floor(lx);
      const lx1 = Math.min(lw - 1, lx0 + 1);
      const fx = lx - lx0;

      const sampleSmooth = (arr: Float32Array) =>
        (arr[ly0 * lw + lx0] * (1 - fx) + arr[ly0 * lw + lx1] * fx) * (1 - fy) +
        (arr[ly1 * lw + lx0] * (1 - fx) + arr[ly1 * lw + lx1] * fx) * fy;

      const si = ((y + y0) * W + (x + x0)) * 4;
      if (bgD[si] >= 253 || bgD[si + 1] >= 253 || bgD[si + 2] >= 253) clipCount++;

      const dr = Math.max(0.025, sampleSmooth(sR) * drift[0]);
      const dg = Math.max(0.025, sampleSmooth(sG) * drift[1]);
      const db = Math.max(0.025, sampleSmooth(sB) * drift[2]);

      const o = (y * cw + x) * 4;
      out[o] = linearToSrgbByte((LIN[srcD[si]] / dr) * 0.9);
      out[o + 1] = linearToSrgbByte((LIN[srcD[si + 1]] / dg) * 0.9);
      out[o + 2] = linearToSrgbByte((LIN[srcD[si + 2]] / db) * 0.9);
      out[o + 3] = 255;
    }
  }

  const warnings: string[] = [];
  if (clipCount / (cw * ch) > 0.05) {
    warnings.push('白场有高光溢出，建议降低曝光重拍。');
  }
  const absDev = ratioG.map((r) => Math.abs(r / Math.max(1e-5, drift[1]) - 1));
  if (quantileOf(absDev, 0.9) > 0.14) {
    warnings.push('两次拍照的光线有变化，请核对。');
  }
  return { image: new ImageData(out, cw, ch), warning: warnings.join(' ') };
}
