// SPDX-License-Identifier: CC-BY-SA-3.0
// Ported from frank19776/CyanotypeStudio (paper.py)
// Physical millimeter film layout, auto rotation, and A4 two-up ("双联") imposition.

export const MM = 72 / 25.4;

export const PAPER_SIZES_MM: Record<string, [number, number]> = {
  A4: [210, 297],
  A5: [148, 210],
  A3: [297, 420],
  Letter: [215.9, 279.4],
};

export type PaperKind = 'source' | 'auto' | 'A4' | 'A5' | 'A3' | 'Letter' | 'custom';
export type SizingMode = 'actual' | 'fit' | 'shrink' | 'width' | 'height' | 'percent';
export type PairingMode = 'single' | 'sequence' | 'repeat';

export interface PaperConfig {
  kind: PaperKind;
  sheetMm: [number, number];
  edgesMm: [number, number, number, number]; // left, bottom, right, top
  mode: SizingMode;
  value: number; // width/height mm or percent
  marginMm: number;
  pairing: PairingMode;
}

export const DEFAULT_PAPER_CONFIG: PaperConfig = {
  kind: 'A4',
  sheetMm: [210, 297],
  edgesMm: [0, 0, 0, 0],
  mode: 'shrink',
  value: 100,
  marginMm: 10,
  pairing: 'single',
};

export interface LayoutPlan {
  sheetMm: [number, number];
  frameMm: [number, number, number, number]; // l, b, w, h
  rectMm: [number, number, number, number]; // x, y, w, h
  rotate: boolean;
  originsMm: [number, number][];
  edgesMm: [number, number, number, number];
  imageSizeMm: [number, number];
}

export function planPaperLayout(
  sizePt: [number, number],
  cfg: PaperConfig,
  stack = false
): LayoutPlan {
  const w = sizePt[0] / MM;
  const h = sizePt[1] / MM;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    throw new Error('图像尺寸无效。');
  }
  const sheetBase: [number, number] =
    cfg.kind === 'custom'
      ? cfg.sheetMm
      : PAPER_SIZES_MM[cfg.kind] || cfg.sheetMm;

  const factor =
    cfg.mode === 'width'
      ? cfg.value / w
      : cfg.mode === 'height'
        ? cfg.value / h
        : cfg.mode === 'percent'
          ? cfg.value / 100
          : 1;

  let iw = w * factor;
  let ih = h * factor;
  let pw: number;
  let ph: number;

  if (cfg.kind === 'source') {
    if (cfg.pairing !== 'single' || cfg.mode === 'fit') {
      throw new Error('双联拼版或适应区域请先选择固定纸张（如 A4）。');
    }
    const border = Math.max(cfg.marginMm, stack ? 15 : 0);
    pw = Math.max(stack ? 84 : 0, iw + 2 * border);
    ph = Math.max(stack ? 84 : 0, ih + 2 * border);
  } else if (cfg.kind === 'auto') {
    [pw, ph] = w > h ? [297, 210] : [210, 297];
  } else {
    [pw, ph] = sheetBase;
  }

  const pair = cfg.pairing !== 'single';
  if (pair) {
    const sorted = [pw, ph].sort((a, b) => a - b);
    if (Math.abs(sorted[0] - 210) > 0.6 || Math.abs(sorted[1] - 297) > 0.6) {
      throw new Error('双联拼版需要使用 A4 纸张。');
    }
    [pw, ph] = pw < ph ? [210, 297] : [297, 210];
  }

  const horizontal = pair && pw > ph;
  const cw = horizontal ? pw / 2 : pw;
  const ch = pair ? (horizontal ? ph : ph / 2) : ph;

  const edges: [number, number, number, number] = [0, 0, 0, 0];
  const [l, b, r, t] = edges;
  const frame: [number, number, number, number] = [l, b, cw - l - r, ch - b - t];
  if (stack && Math.min(frame[2], frame[3]) < 84) {
    throw new Error('纸张太小，无法放置套准标记。');
  }

  const inset = stack ? 15 : 0;
  const left = Math.max(cfg.marginMm, l + inset);
  const bottom = Math.max(cfg.marginMm, b + inset);
  const right = Math.max(cfg.marginMm, r + inset);
  const top = Math.max(cfg.marginMm, t + inset);
  const aw = cw - left - right;
  const ah = ch - top - bottom;
  if (Math.min(aw, ah) < 1) throw new Error('边距过大，没有可用打印空间。');

  const rotate =
    cfg.kind !== 'source' &&
    Math.min(aw / h, ah / w) > Math.min(aw / w, ah / h) + 1e-8;
  if (rotate) {
    [iw, ih] = [ih, iw];
  }

  if (cfg.mode === 'fit' || cfg.mode === 'shrink') {
    let f = Math.min(aw / iw, ah / ih);
    if (cfg.mode === 'shrink') f = Math.min(1, f);
    iw *= f;
    ih *= f;
  }

  if (iw > aw + 0.05 || ih > ah + 0.05) {
    throw new Error('图像超出可打印范围，请减小尺寸或选择「适应可用区域」。');
  }

  const rect: [number, number, number, number] = [
    left + (aw - iw) / 2,
    bottom + (ah - ih) / 2,
    iw,
    ih,
  ];
  const origins: [number, number][] = pair
    ? horizontal
      ? [
          [0, 0],
          [cw, 0],
        ]
      : [
          [0, ch],
          [0, 0],
        ]
    : [[0, 0]];

  return {
    sheetMm: [pw, ph],
    frameMm: frame,
    rectMm: rect,
    rotate,
    originsMm: origins,
    edgesMm: edges,
    imageSizeMm: rotate ? [ih, iw] : [iw, ih],
  };
}

export function cutLinePdfOps(plan: LayoutPlan): string {
  if (plan.originsMm.length === 1) return '';
  const [w, h] = plan.sheetMm;
  const [l, b, r, t] = plan.edgesMm;
  const [x1, y1, x2, y2] =
    w > h
      ? [w / 2, b + 1, w / 2, h - t - 1]
      : [l + 1, h / 2, w - r - 1, h / 2];
  return `q 0 0 0 0.5 K 0.25 w [4 4] 0 d ${x1 * MM} ${y1 * MM} m ${x2 * MM} ${y2 * MM} l S Q\n`;
}
