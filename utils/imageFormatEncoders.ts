// Pure client-side binary image format encoders (BMP, multi-size PNG-in-ICO, SVG wrapper)
// plus MIME capability detection for modern formats like AVIF and WebP.

export type ConvertOutputFormat = 'png' | 'jpeg' | 'webp' | 'ico' | 'bmp' | 'avif' | 'svg';

export interface FormatMeta {
  id: ConvertOutputFormat;
  label: string;
  ext: string;
  mime: string;
  supportsQuality: boolean;
  supportsAlpha: boolean;
  defaultQuality?: number;
  description: string;
}

export const CONVERT_FORMATS: FormatMeta[] = [
  { id: 'png', label: 'PNG', ext: 'png', mime: 'image/png', supportsQuality: false, supportsAlpha: true, description: '无损压缩保留透明，照片转 PNG 体积会增大' },
  { id: 'jpeg', label: 'JPG', ext: 'jpg', mime: 'image/jpeg', supportsQuality: true, supportsAlpha: false, defaultQuality: 0.80, description: '体积小巧，适合照片分享' },
  { id: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp', supportsQuality: true, supportsAlpha: true, defaultQuality: 0.75, description: '现代高压缩比，支持透明' },
  { id: 'ico', label: 'ICO', ext: 'ico', mime: 'image/x-icon', supportsQuality: false, supportsAlpha: true, description: '多尺寸图标，支持圆角' },
  { id: 'bmp', label: 'BMP', ext: 'bmp', mime: 'image/bmp', supportsQuality: false, supportsAlpha: false, description: '无压缩位图，文件体积通常明显增大' },
  { id: 'avif', label: 'AVIF', ext: 'avif', mime: 'image/avif', supportsQuality: true, supportsAlpha: true, defaultQuality: 0.58, description: '新一代超高清压缩格式' },
  { id: 'svg', label: 'SVG', ext: 'svg', mime: 'image/svg+xml', supportsQuality: false, supportsAlpha: true, description: '矢量容器封装，方便嵌入网页' },
];

export const ICO_AVAILABLE_SIZES = [16, 32, 48, 64, 128, 256] as const;
export type IcoSize = (typeof ICO_AVAILABLE_SIZES)[number];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectSourceFormat(file: File): string {
  const ext = file.name.split('.').pop()?.toUpperCase() || '';
  if (ext === 'JPEG') return 'JPG';
  if (ext) return ext;
  if (file.type === 'image/jpeg') return 'JPG';
  if (file.type.startsWith('image/')) {
    return file.type.replace('image/', '').replace('x-icon', 'ICO').replace('svg+xml', 'SVG').toUpperCase();
  }
  return 'IMG';
}

export function canvasSupportsMime(mime: string): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const url = c.toDataURL(mime, 0.9);
    return url.startsWith(`data:${mime}`);
  } catch {
    return false;
  }
}

export function canvasToBlobAsync(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

function drawRoundedClip(ctx: CanvasRenderingContext2D, w: number, h: number, radiusPx: number) {
  const r = Math.max(0, Math.min(radiusPx, Math.min(w, h) / 2));
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(0, 0, w, h);
    ctx.closePath();
    return;
  }
  ctx.moveTo(r, 0);
  ctx.lineTo(w - r, 0);
  ctx.quadraticCurveTo(w, 0, w, r);
  ctx.lineTo(w, h - r);
  ctx.quadraticCurveTo(w, h, w - r, h);
  ctx.lineTo(r, h);
  ctx.quadraticCurveTo(0, h, 0, h - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
}

/**
 * Encodes an HTMLCanvasElement as a valid uncompressed 24-bit Windows BMP Blob.
 */
export function encodeCanvasToBmp(canvas: HTMLCanvasElement, bgColor = '#ffffff'): Blob {
  const width = canvas.width;
  const height = canvas.height;
  const work = document.createElement('canvas');
  work.width = width;
  work.height = height;
  const ctx = work.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(canvas, 0, 0);
  const { data } = ctx.getImageData(0, 0, width, height);

  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const fileSize = 54 + pixelBytes;
  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  // BITMAPFILEHEADER (14 bytes)
  view.setUint8(0, 0x42); // 'B'
  view.setUint8(1, 0x4d); // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(6, 0, true);
  view.setUint32(10, 54, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // bottom-up DIB
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 24, true); // bits per pixel
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, pixelBytes, true);
  view.setInt32(38, 2835, true); // ~72 DPI
  view.setInt32(42, 2835, true);
  view.setUint32(46, 0, true);
  view.setUint32(50, 0, true);

  // Pixel data (BGR, bottom-to-top rows, 4-byte padded)
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = 54 + y * rowStride;
    for (let x = 0; x < width; x++) {
      const si = srcRow + x * 4;
      const di = dstRow + x * 3;
      out[di] = data[si + 2];     // B
      out[di + 1] = data[si + 1]; // G
      out[di + 2] = data[si];     // R
    }
  }

  return new Blob([buf], { type: 'image/bmp' });
}

/**
 * Encodes an image into a real multi-resolution binary .ico container
 * using PNG-compressed icon directory entries (supported by all modern OS/browsers).
 */
export async function encodeImageToIco(
  img: HTMLImageElement,
  sizes: number[],
  options: {
    fit: 'contain' | 'cover';
    cornerRadiusPct: number;
  }
): Promise<{ blob: Blob; previewBlob: Blob; width: number; height: number }> {
  const uniqueSizes = Array.from(new Set(sizes.filter((s) => s >= 16 && s <= 256))).sort((a, b) => a - b);
  if (uniqueSizes.length === 0) {
    uniqueSizes.push(32);
  }

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const entries: { size: number; pngBytes: Uint8Array; blob: Blob }[] = [];

  for (const size of uniqueSizes) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) continue;

    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const radiusPx = (options.cornerRadiusPct / 100) * size;
    ctx.save();
    if (radiusPx > 0) {
      drawRoundedClip(ctx, size, size, radiusPx);
      ctx.clip();
    }

    const scale = options.fit === 'cover'
      ? Math.max(size / srcW, size / srcH)
      : Math.min(size / srcW, size / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const drawX = (size - drawW) / 2;
    const drawY = (size - drawH) / 2;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    ctx.restore();

    const pngBlob = await canvasToBlobAsync(c, 'image/png');
    if (!pngBlob) continue;
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    entries.push({ size, pngBytes, blob: pngBlob });
  }

  if (entries.length === 0) {
    throw new Error('ICO 编码失败');
  }

  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + entries.length * dirEntrySize;
  const totalBytes = offset + entries.reduce((sum, e) => sum + e.pngBytes.byteLength, 0);

  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  // ICONDIR header
  view.setUint16(0, 0, true); // Reserved
  view.setUint16(2, 1, true); // Type: 1 = ICO
  view.setUint16(4, entries.length, true);

  // ICONDIRENTRY records + PNG payloads
  entries.forEach((entry, idx) => {
    const base = headerSize + idx * dirEntrySize;
    view.setUint8(base + 0, entry.size >= 256 ? 0 : entry.size);
    view.setUint8(base + 1, entry.size >= 256 ? 0 : entry.size);
    view.setUint8(base + 2, 0); // Color palette
    view.setUint8(base + 3, 0); // Reserved
    view.setUint16(base + 4, 1, true); // Color planes
    view.setUint16(base + 6, 32, true); // Bits per pixel
    view.setUint32(base + 8, entry.pngBytes.byteLength, true);
    view.setUint32(base + 12, offset, true);
    out.set(entry.pngBytes, offset);
    offset += entry.pngBytes.byteLength;
  });

  const largest = entries[entries.length - 1];
  return {
    blob: new Blob([buf], { type: 'image/x-icon' }),
    previewBlob: largest.blob,
    width: largest.size,
    height: largest.size,
  };
}

/**
 * Fast alpha scan on a downsampled copy to detect whether a canvas actually uses transparency.
 */
function canvasHasTransparency(canvas: HTMLCanvasElement): boolean {
  const maxDim = 128;
  const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale));
  const h = Math.max(1, Math.round(canvas.height * scale));
  const probe = document.createElement('canvas');
  probe.width = w;
  probe.height = h;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return true;
  ctx.drawImage(canvas, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250) return true;
  }
  return false;
}

/**
 * Wraps a rendered raster image cleanly inside a valid standalone SVG container.
 * Uses JPEG for opaque images to avoid massive base64 PNG inflation, and PNG when alpha is present.
 */
export function encodeCanvasToSvg(canvas: HTMLCanvasElement): Blob {
  const w = canvas.width;
  const h = canvas.height;
  const hasAlpha = canvasHasTransparency(canvas);
  const embeddedUrl = hasAlpha
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.82);
  const svg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `  <image width="${w}" height="${h}" href="${embeddedUrl}" xlink:href="${embeddedUrl}" />`,
    `</svg>`,
  ].join('\n');
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}

export async function convertImageElement(
  img: HTMLImageElement,
  format: ConvertOutputFormat,
  options: {
    quality: number;
    scale: number;
    bgColor: string;
    icoSizes: number[];
    icoFit: 'contain' | 'cover';
    icoRadiusPct: number;
    sourceFile?: File;
  }
): Promise<{
  blob: Blob;
  previewBlob: Blob;
  width: number;
  height: number;
  ext: string;
  actualMime: string;
}> {
  const meta = CONVERT_FORMATS.find((f) => f.id === format) || CONVERT_FORMATS[0];

  if (format === 'ico') {
    const ico = await encodeImageToIco(img, options.icoSizes, {
      fit: options.icoFit,
      cornerRadiusPct: options.icoRadiusPct,
    });
    return {
      blob: ico.blob,
      previewBlob: ico.previewBlob,
      width: ico.width,
      height: ico.height,
      ext: 'ico',
      actualMime: 'image/x-icon',
    };
  }

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const safeScale = Math.max(0.05, Math.min(2, options.scale));
  const outW = Math.max(1, Math.round(natW * safeScale));
  const outH = Math.max(1, Math.round(natH * safeScale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建画布上下文');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (!meta.supportsAlpha) {
    ctx.fillStyle = options.bgColor || '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
  }
  ctx.drawImage(img, 0, 0, outW, outH);

  if (format === 'bmp') {
    const blob = encodeCanvasToBmp(canvas, options.bgColor || '#ffffff');
    const previewBlob = (await canvasToBlobAsync(canvas, 'image/png')) || blob;
    return { blob, previewBlob, width: outW, height: outH, ext: 'bmp', actualMime: 'image/bmp' };
  }

  if (format === 'svg') {
    const blob = encodeCanvasToSvg(canvas);
    const previewBlob = (await canvasToBlobAsync(canvas, canvasHasTransparency(canvas) ? 'image/png' : 'image/jpeg', 0.85)) || blob;
    return { blob, previewBlob, width: outW, height: outH, ext: 'svg', actualMime: 'image/svg+xml' };
  }

  if (format === 'avif' && !canvasSupportsMime('image/avif')) {
    throw new Error('当前浏览器暂不支持 AVIF 编码，请改用 WebP 或 PNG。');
  }

  const quality = meta.supportsQuality ? Math.max(0.1, Math.min(1, options.quality)) : undefined;
  let blob = await canvasToBlobAsync(canvas, meta.mime, quality);
  if (!blob) {
    throw new Error(`导出 ${meta.label} 失败，请尝试缩小尺寸或更换格式。`);
  }

  // Avoid inflating already-optimized lossless PNGs when re-exporting PNG at 100% scale
  if (
    format === 'png' &&
    outW === natW &&
    outH === natH &&
    options.sourceFile &&
    options.sourceFile.type === 'image/png' &&
    blob.size > options.sourceFile.size
  ) {
    blob = options.sourceFile;
  }

  return {
    blob,
    previewBlob: blob,
    width: outW,
    height: outH,
    ext: meta.ext,
    actualMime: blob.type || meta.mime,
  };
}
