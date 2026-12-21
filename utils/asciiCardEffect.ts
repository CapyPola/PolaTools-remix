export type AsciiDistribution = 'all' | 'shadows' | 'highlights' | 'edges' | 'random';

export interface AsciiCardPreset {
  name: string;
  chars: string;
}

export interface AsciiCardSettings {
  enabled: boolean;
  density: number;
  fontSize: number;
  charSet: string;
  activePreset: string | null;
  invert: boolean;
  opacity: number;
  contrast: number;
  brightness: number;
  color: string;
  useImageColor: boolean;
  colorSaturation: number;
  colorOpacity: number;
  minBrightness: number;
  maxBrightness: number;
  showSource: boolean;
  bgOpacity: number;
  distribution: AsciiDistribution;
  glow: number;
  glitchAmount: number;
  glitchSize: number;
  glitchSeed: number;
  glitchOpacity: number;
  glitchInvert: boolean;
  glitchOverlap: boolean;
  scanlines: number;
  grain: number;
  halftone: number;
}

// Presets synced directly from https://ascii.capypola.cn
export const ASCII_CARD_PRESETS: AsciiCardPreset[] = [
  { name: '经典', chars: ' .:-=+*#%@' },
  { name: '颗粒', chars: " .'`^" },
  { name: '十字', chars: '+xX' },
  { name: '二进制', chars: ' 01' },
  { name: '片假名', chars: 'アイウエオカキクケコサシスセソ' },
  { name: '希腊', chars: 'αβγδεζηθικλμνξοπρστυφχψω' },
  { name: '莫斯', chars: ' .-•' },
  { name: '代码', chars: ' {}[];()<>' },
  { name: '星芒', chars: '*+★☆' },
  { name: '像素', chars: ' ░▒▓█' },
  { name: '圆润', chars: ' .°oO@' },
  { name: '线条', chars: ' -/|\\' },
  { name: '数字', chars: ' 0123456789' },
  { name: '大写', chars: ' ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { name: '箭头', chars: ' ←↑→↓↔↕' },
  { name: '形状', chars: ' ■□▲△▼▽◆◇' },
  { name: '框架', chars: ' ┌┐└┘├┤┬┴┼' },
  { name: '和风', chars: 'のあいう' },
];

export const ASCII_DISTRIBUTION_OPTIONS: {
  value: AsciiDistribution;
  label: string;
  info: string;
}[] = [
  { value: 'all', label: '全部', info: '全区域覆盖' },
  { value: 'shadows', label: '暗处多', info: '暗部区域增强' },
  { value: 'highlights', label: '亮处多', info: '高亮区域增强' },
  { value: 'edges', label: '只边缘', info: '轮廓提取模式' },
  { value: 'random', label: '随机', info: '概率随机模式' },
];

// Default parameters matching P0 on https://ascii.capypola.cn (disabled until user turns it on)
export const DEFAULT_ASCII_CARD_SETTINGS: AsciiCardSettings = {
  enabled: false,
  density: 7,
  fontSize: 8.5,
  charSet: ' .:-=+*#%@',
  activePreset: '经典',
  invert: false,
  opacity: 1,
  contrast: 2.2,
  brightness: 1,
  color: '#ffffff',
  useImageColor: false,
  colorSaturation: 1,
  colorOpacity: 1,
  minBrightness: 0.7,
  maxBrightness: 0.84,
  showSource: true,
  bgOpacity: 1,
  distribution: 'highlights',
  glow: 19,
  glitchAmount: 0,
  glitchSize: 40,
  glitchSeed: 1,
  glitchOpacity: 0.8,
  glitchInvert: false,
  glitchOverlap: false,
  scanlines: 0,
  grain: 0,
  halftone: 0,
};

let sourceSnapshotCanvas: HTMLCanvasElement | null = null;
let sampleCanvas: HTMLCanvasElement | null = null;

function ensureScratchCanvas(
  existing: HTMLCanvasElement | null,
  w: number,
  h: number
): HTMLCanvasElement {
  const c = existing || document.createElement('canvas');
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  return c;
}

/**
 * Generates randomized ASCII settings inspired by ascii.capypola.cn randomizer
 */
export function randomizeAsciiCardSettings(
  current: AsciiCardSettings
): AsciiCardSettings {
  const preset =
    ASCII_CARD_PRESETS[Math.floor(Math.random() * ASCII_CARD_PRESETS.length)];
  const dists: AsciiDistribution[] = [
    'all',
    'shadows',
    'highlights',
    'edges',
    'random',
  ];
  const distribution = dists[Math.floor(Math.random() * dists.length)];
  const minB = Number((Math.random() * 0.35).toFixed(2));
  const maxB = Number((minB + 0.25 + Math.random() * (0.75 - minB)).toFixed(2));
  const hue = Math.floor(Math.random() * 360);
  const sat = 65 + Math.floor(Math.random() * 35);
  const light = 55 + Math.floor(Math.random() * 35);

  const hslToHex = (h: number, s: number, l: number) => {
    const ss = s / 100;
    const ll = l / 100;
    const a = ss * Math.min(ll, 1 - ll);
    const f = (n: number) => {
      const k = (n + h / 30) % 12;
      const col = ll - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
      return Math.round(255 * col)
        .toString(16)
        .padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  };

  return {
    ...current,
    enabled: true,
    density: Number((5 + Math.random() * 18).toFixed(1)),
    fontSize: Number((6 + Math.random() * 16).toFixed(1)),
    activePreset: preset.name,
    charSet: preset.chars,
    distribution,
    invert: Math.random() > 0.5,
    contrast: Number((0.8 + Math.random() * 2.6).toFixed(2)),
    minBrightness: Math.min(0.85, minB),
    maxBrightness: Math.min(1, Math.max(minB + 0.12, maxB)),
    useImageColor: Math.random() > 0.35,
    color: hslToHex(hue, sat, light),
    colorSaturation: Number((0.8 + Math.random() * 0.9).toFixed(2)),
    glow: Math.round(Math.random() * 24),
    showSource: Math.random() > 0.25,
    bgOpacity: Number((0.25 + Math.random() * 0.75).toFixed(2)),
    opacity: Number((0.65 + Math.random() * 0.35).toFixed(2)),
    halftone: Math.random() > 0.7 ? Number((Math.random() * 0.45).toFixed(2)) : 0,
    grain: Math.random() > 0.65 ? Number((Math.random() * 0.35).toFixed(2)) : 0,
    scanlines: Math.random() > 0.65 ? Number((Math.random() * 0.4).toFixed(2)) : 0,
  };
}

/**
 * Applies the ascii.capypola.cn rendering pipeline onto the entire calendar card canvas.
 * Operates on the already-rendered card contents in-place so preview & high-res export match identically.
 */
export function applyAsciiCardEffect(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: AsciiCardSettings
): void {
  if (!settings.enabled) return;

  // Snapshot the rendered card before compositing ASCII & post effects
  sourceSnapshotCanvas = ensureScratchCanvas(sourceSnapshotCanvas, width, height);
  const snapCtx = sourceSnapshotCanvas.getContext('2d');
  if (!snapCtx) return;
  snapCtx.clearRect(0, 0, width, height);
  snapCtx.drawImage(ctx.canvas, 0, 0, width, height);

  // Use a normalized scale factor so preview canvas & high-res export produce identical cell counts
  const refWidth = 760;
  const P = width / refWidth;
  const cellStep = Math.max(2, settings.density * P);
  const glyphFontSize = Math.max(2, settings.fontSize * P);

  const cols = Math.max(1, Math.floor(width / cellStep));
  const rows = Math.max(1, Math.floor(height / cellStep));

  sampleCanvas = ensureScratchCanvas(sampleCanvas, cols, rows);
  const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return;
  sCtx.clearRect(0, 0, cols, rows);
  sCtx.drawImage(sourceSnapshotCanvas, 0, 0, cols, rows);

  let pixels: Uint8ClampedArray;
  try {
    pixels = sCtx.getImageData(0, 0, cols, rows).data;
  } catch {
    // Tainted canvas (e.g. non-CORS external image): fail gracefully without breaking editor
    return;
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // Dark base canvas when source card is hidden or partially transparent
  if (!settings.showSource || settings.bgOpacity < 1) {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);
  }

  // Draw card source layer with configured bgOpacity
  if (settings.showSource && settings.bgOpacity > 0) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, settings.bgOpacity));
    ctx.drawImage(sourceSnapshotCanvas, 0, 0, width, height);
    ctx.restore();
  } else if (!settings.showSource) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);
  }

  // ASCII character pass (matching ascii.capypola.cn)
  const chars = settings.charSet || ' ';
  const minB = Math.max(0, Math.min(1, settings.minBrightness));
  const maxB = Math.max(minB + 0.01, Math.min(1, settings.maxBrightness));

  if (settings.opacity > 0.01 && chars.length > 0) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, settings.opacity));
    ctx.font = `${glyphFontSize}px ui-monospace, 'IBM Plex Mono', 'JetBrains Mono', 'Fira Code', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const sat = settings.colorSaturation ?? 1;
    const colorAlpha = Math.max(0, Math.min(1, settings.colorOpacity ?? 1));
    const glowPx = Math.max(0, settings.glow) * P;
    const lumBoost = settings.showSource ? 1.3 : 1;

    for (let row = 0; row < rows; row++) {
      const cy = row * cellStep + cellStep / 2;
      for (let col = 0; col < cols; col++) {
        const cx = col * cellStep + cellStep / 2;

        if (settings.distribution === 'random') {
          const rnd =
            Math.sin((col * cellStep) * 12.9898 + (row * cellStep) * 78.233) *
            43758.5453;
          if (rnd - Math.floor(rnd) > 0.5) continue;
        }

        const idx = (row * cols + col) * 4;
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];

        let lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        lum = (lum - 0.5) * settings.contrast + 0.5;
        lum = Math.max(0, Math.min(1, lum));

        if (settings.distribution === 'highlights') {
          if (lum < 0.3) continue;
        } else if (settings.distribution === 'shadows') {
          if (lum > 0.7) continue;
        } else if (settings.distribution === 'edges') {
          const nextIdx = (row * cols + Math.min(cols - 1, col + 1)) * 4;
          const nr = pixels[nextIdx];
          const ng = pixels[nextIdx + 1];
          const nb = pixels[nextIdx + 2];
          const nLum = (nr * 0.299 + ng * 0.587 + nb * 0.114) / 255;
          if (Math.abs(lum - nLum) < 0.1) continue;
        }

        if (lum < minB || lum > maxB) continue;

        let t = (lum - minB) / Math.max(0.01, maxB - minB);
        t = Math.max(0, Math.min(1, t));
        if (settings.invert) t = 1 - t;

        const charIndex = Math.min(
          Math.floor(t * (chars.length - 1)),
          chars.length - 1
        );
        const ch = chars[charIndex];
        if (!ch || ch === ' ') continue;

        if (glowPx > 0) {
          ctx.shadowBlur = glowPx;
          ctx.shadowColor = settings.useImageColor
            ? `rgba(${r}, ${g}, ${b}, 0.8)`
            : settings.color;
        } else {
          ctx.shadowBlur = 0;
        }

        if (settings.useImageColor) {
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;
          const sr = Math.max(0, Math.min(255, gray + sat * (r - gray)));
          const sg = Math.max(0, Math.min(255, gray + sat * (g - gray)));
          const sb = Math.max(0, Math.min(255, gray + sat * (b - gray)));
          ctx.fillStyle = `rgba(${Math.min(255, sr * lumBoost)}, ${Math.min(
            255,
            sg * lumBoost
          )}, ${Math.min(255, sb * lumBoost)}, ${colorAlpha})`;
        } else {
          ctx.fillStyle = settings.color;
        }

        ctx.fillText(ch, cx, cy);
      }
    }
    ctx.restore();
  }

  // Block Glitch pass (matching ascii.capypola.cn)
  if (settings.glitchAmount > 0 && (settings.glitchOpacity ?? 0.8) > 0.01) {
    const blockPx = Math.max(6, (settings.glitchSize || 40) * P);
    const gxCount = Math.ceil(width / blockPx);
    const gyCount = Math.ceil(height / blockPx);
    const seed = settings.glitchSeed ?? 1;

    ctx.save();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = Math.max(0, Math.min(1, settings.glitchOpacity ?? 0.8));
    if (settings.glitchInvert) {
      ctx.filter = 'invert(100%)';
    }
    const srcW = Math.max(1, Math.floor(blockPx));
    const srcH = Math.max(1, Math.floor(blockPx));
    const used = new Set<string>();

    for (let gy = 0; gy < gyCount; gy++) {
      for (let gx = 0; gx < gxCount; gx++) {
        const hVal = Math.sin(gx * 12.9898 + gy * 78.233 + seed * 99.123) * 43758.5453;
        if (hVal - Math.floor(hVal) < settings.glitchAmount) {
          const baseX = gx * blockPx;
          const baseY = gy * blockPx;
          const offX = Math.sin(hVal * 456.78) * (width * 0.15);
          const offY = Math.cos(hVal * 123.45) * (height * 0.08);
          const dx = settings.glitchOverlap
            ? baseX + offX
            : baseX + Math.round(offX / blockPx) * blockPx;
          const dy = settings.glitchOverlap
            ? baseY + offY
            : baseY + Math.round(offY / blockPx) * blockPx;

          if (!settings.glitchOverlap) {
            const key = `${Math.round(dx / blockPx)},${Math.round(dy / blockPx)}`;
            if (used.has(key)) continue;
            used.add(key);
          }

          const rx = (Math.sin(gx * 45.3 + gy * 112.5 + seed * 342) * 54321) % 1;
          const ry = (Math.sin(gx * 78.8 + gy * 12.3 + seed * 567) * 98765) % 1;
          const sx = Math.abs(Math.floor(rx * Math.max(1, width - srcW)));
          const sy = Math.abs(Math.floor(ry * Math.max(1, height - srcH)));

          ctx.drawImage(sourceSnapshotCanvas, sx, sy, srcW, srcH, dx, dy, blockPx, blockPx);
        }
      }
    }
    ctx.restore();
  }

  // Halftone pass (matching ascii.capypola.cn)
  if (settings.halftone > 0) {
    const step = Math.max(3, 6 * P);
    const seed = settings.glitchSeed ?? 1;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, settings.halftone * 0.7));
    ctx.fillStyle = '#000000';

    for (let y = step / 2; y < height; y += step) {
      for (let x = step / 2; x < width; x += step) {
        const wave = Math.sin(x * 0.5 + y * 0.5 + seed * 10);
        const jx = (Math.sin(x * 0.1 + seed * 5) * 0.5 + wave * 0.2) * P;
        const jy = (Math.cos(y * 0.1 + seed * 5) * 0.5 + wave * 0.2) * P;
        const col = Math.min(cols - 1, Math.floor((x / width) * cols));
        const row = Math.min(rows - 1, Math.floor((y / height) * rows));
        const pIdx = (row * cols + col) * 4;
        const lum =
          pIdx + 2 < pixels.length
            ? (pixels[pIdx] * 0.299 + pixels[pIdx + 1] * 0.587 + pixels[pIdx + 2] * 0.114) / 255
            : 0.5;
        const rad = (step / 1.6) * Math.max(0, 1.15 - lum) * (1 + wave * 0.05);
        if (rad > 0.4 * P) {
          ctx.beginPath();
          if (settings.halftone > 0.6) {
            for (let k = 0; k <= 5; k++) {
              const ang = (k / 5) * Math.PI * 2;
              const rr = rad * (1 + Math.sin(ang * 3 + x) * 0.1);
              const px = x + jx + Math.cos(ang) * rr;
              const py = y + jy + Math.sin(ang) * rr;
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
          } else {
            ctx.arc(x + jx, y + jy, rad, 0, Math.PI * 2);
          }
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // Grain pass (matching ascii.capypola.cn)
  if (settings.grain > 0) {
    const seed = settings.glitchSeed ?? 1;
    const density = 0.1 + settings.grain * 0.4;
    const dotSize = Math.max(1, 1.2 * P);
    const count = Math.floor(8000 * (width / 800) * density);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, settings.grain * 0.25));
    for (let i = 0; i < count; i++) {
      const hVal = Math.sin(i * 12.98 + seed * 78.2) * 43758;
      const gx = Math.abs(hVal % 1) * width;
      const gy = Math.abs((hVal * 1.23) % 1) * height;
      ctx.fillStyle = hVal % 1 > 0.5 ? '#ffffff' : '#000000';
      ctx.fillRect(gx, gy, dotSize, dotSize);
    }
    ctx.restore();
  }

  // Scanlines pass (matching ascii.capypola.cn)
  if (settings.scanlines > 0) {
    ctx.save();
    const baseAlpha = settings.scanlines * 0.5;
    const seed = settings.glitchSeed ?? 0;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(1, 1.2 * P);
    const stepY = Math.max(2, 3 * P);
    for (let y = 0; y < height; y += stepY) {
      const mod = 1 + Math.sin(y * 0.1 + seed * 10) * 0.1;
      ctx.globalAlpha = Math.max(0, Math.min(1, baseAlpha * mod));
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    if (settings.scanlines > 0.3) {
      ctx.globalAlpha = 1;
      const grad = ctx.createRadialGradient(
        width / 2,
        height / 2,
        width / 4,
        width / 2,
        height / 2,
        width
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, settings.scanlines * 0.3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  ctx.restore();
}
