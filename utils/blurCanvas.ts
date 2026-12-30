// Cross-platform canvas blur helpers for consistent preview/export rendering
// across desktop browsers, iOS Safari, and standalone PWAs (where ctx.filter
// may be unsupported or silently ignored).

declare global {
  interface Window {
    StackBlur?: {
      canvasRGBA: (
        canvas: HTMLCanvasElement,
        topX: number,
        topY: number,
        width: number,
        height: number,
        radius: number
      ) => void;
    };
  }
}

function boxBlurPassH(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  w: number,
  h: number,
  r: number
) {
  const diam = r * 2 + 1;
  const inv = 1 / diam;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let aSum = 0;

    for (let k = -r; k <= r; k++) {
      const cx = k < 0 ? 0 : k >= w ? w - 1 : k;
      const p = row + cx * 4;
      rSum += src[p];
      gSum += src[p + 1];
      bSum += src[p + 2];
      aSum += src[p + 3];
    }

    for (let x = 0; x < w; x++) {
      const out = row + x * 4;
      dst[out] = (rSum * inv + 0.5) | 0;
      dst[out + 1] = (gSum * inv + 0.5) | 0;
      dst[out + 2] = (bSum * inv + 0.5) | 0;
      dst[out + 3] = (aSum * inv + 0.5) | 0;

      const leftX = x - r;
      const rightX = x + r + 1;
      const lp = row + (leftX < 0 ? 0 : leftX) * 4;
      const rp = row + (rightX >= w ? w - 1 : rightX) * 4;

      rSum += src[rp] - src[lp];
      gSum += src[rp + 1] - src[lp + 1];
      bSum += src[rp + 2] - src[lp + 2];
      aSum += src[rp + 3] - src[lp + 3];
    }
  }
}

function boxBlurPassV(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  w: number,
  h: number,
  r: number
) {
  const diam = r * 2 + 1;
  const inv = 1 / diam;
  const stride = w * 4;
  for (let x = 0; x < w; x++) {
    const col = x * 4;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let aSum = 0;

    for (let k = -r; k <= r; k++) {
      const cy = k < 0 ? 0 : k >= h ? h - 1 : k;
      const p = cy * stride + col;
      rSum += src[p];
      gSum += src[p + 1];
      bSum += src[p + 2];
      aSum += src[p + 3];
    }

    for (let y = 0; y < h; y++) {
      const out = y * stride + col;
      dst[out] = (rSum * inv + 0.5) | 0;
      dst[out + 1] = (gSum * inv + 0.5) | 0;
      dst[out + 2] = (bSum * inv + 0.5) | 0;
      dst[out + 3] = (aSum * inv + 0.5) | 0;

      const topY = y - r;
      const botY = y + r + 1;
      const tp = (topY < 0 ? 0 : topY) * stride + col;
      const bp = (botY >= h ? h - 1 : botY) * stride + col;

      rSum += src[bp] - src[tp];
      gSum += src[bp + 1] - src[tp + 1];
      bSum += src[bp + 2] - src[tp + 2];
      aSum += src[bp + 3] - src[tp + 3];
    }
  }
}

export function applyFastCanvasBlur(canvas: HTMLCanvasElement, radius: number): void {
  const w = canvas.width;
  const h = canvas.height;
  const safeRadius = Math.max(0, Math.min(180, Math.round(radius)));
  if (w <= 0 || h <= 0 || safeRadius <= 0) return;

  if (typeof window !== 'undefined' && window.StackBlur?.canvasRGBA) {
    try {
      window.StackBlur.canvasRGBA(canvas, 0, 0, w, h, safeRadius);
      return;
    } catch {
      // Fall through to pure-JS separable blur
    }
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, w, h);
  const a = imgData.data;
  const b = new Uint8ClampedArray(a.length);
  const passRadius = Math.max(1, Math.round(safeRadius * 0.58));

  // 3-pass separable box blur closely matches Gaussian / StackBlur appearance
  for (let i = 0; i < 3; i++) {
    boxBlurPassH(a, b, w, h, passRadius);
    boxBlurPassV(b, a, w, h, passRadius);
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Renders `img` into a normalized offscreen buffer (max dimension `bufferMaxDim`)
 * using exact cover framing and applies a resolution-independent blur so card
 * preview, fullscreen preview, desktop export, and mobile export look identical.
 */
export function renderBlurredCoverBuffer(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
  blurRatioOfMaxDim: number,
  options?: {
    bufferMaxDim?: number;
    coverScale?: number;
    filterStr?: string;
    darkenAlpha?: number;
    postDraw?: (canvas: HTMLCanvasElement) => void;
  }
): HTMLCanvasElement | null {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH || targetWidth <= 0 || targetHeight <= 0) return null;

  const bufferMaxDim = options?.bufferMaxDim ?? 512;
  const maxTarget = Math.max(targetWidth, targetHeight);
  const bufScale = Math.min(1, bufferMaxDim / maxTarget);
  const bufW = Math.max(1, Math.round(targetWidth * bufScale));
  const bufH = Math.max(1, Math.round(targetHeight * bufScale));
  const coverScale = options?.coverScale ?? 1.25;

  const buf = document.createElement('canvas');
  buf.width = bufW;
  buf.height = bufH;
  const ctx = buf.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const bgScale = Math.max(bufW / srcW, bufH / srcH) * coverScale;
  const drawW = srcW * bgScale;
  const drawH = srcH * bgScale;
  const drawX = (bufW - drawW) / 2;
  const drawY = (bufH - drawH) / 2;

  const supportsCssFilter = typeof (ctx as CanvasRenderingContext2D & { filter?: string }).filter === 'string';
  const filterStr = options?.filterStr && options.filterStr !== 'none' ? options.filterStr : '';

  ctx.save();
  if (supportsCssFilter && filterStr) {
    ctx.filter = filterStr;
  }
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();

  if (options?.postDraw) {
    options.postDraw(buf);
  }

  if (options?.darkenAlpha && options.darkenAlpha > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${options.darkenAlpha})`;
    ctx.fillRect(0, 0, bufW, bufH);
    ctx.restore();
  }

  if (blurRatioOfMaxDim > 0) {
    const radius = Math.max(1, Math.round(blurRatioOfMaxDim * Math.max(bufW, bufH)));
    applyFastCanvasBlur(buf, radius);
  }

  return buf;
}

export const isRemoteImageUrl = (url: string): boolean => /^https?:\/\//i.test(url);

/**
 * Loads an image safely for canvas export without poisoning local blob: URLs
 * with crossOrigin="anonymous" and recovering automatically from non-CORS caches.
 */
export async function loadImageForCanvas(url: string): Promise<{ img: HTMLImageElement; cleanup?: () => void } | null> {
  const tryLoad = (src: string, useCors: boolean) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      if (useCors) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  if (!isRemoteImageUrl(url)) {
    const img = await tryLoad(url, false);
    return img ? { img } : null;
  }

  const direct = await tryLoad(url, true);
  if (direct) return { img: direct };

  // Recover from stale opaque (non-CORS) HTTP/SW cache entries
  try {
    const res = await fetch(url, { mode: 'cors', cache: 'reload' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const img = await tryLoad(objUrl, false);
    if (!img) {
      URL.revokeObjectURL(objUrl);
      return null;
    }
    return {
      img,
      cleanup: () => URL.revokeObjectURL(objUrl),
    };
  } catch {
    return null;
  }
}
