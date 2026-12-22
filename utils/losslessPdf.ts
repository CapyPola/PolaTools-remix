export function preloadPdfLib(): void {
  void import('pdf-lib');
}

export type PdfDpiPreset = 'lossless' | '300' | '360' | '450' | '500' | '600';

export const PDF_DPI_PRESETS: { value: PdfDpiPreset; label: string }[] = [
  { value: '300', label: '300 DPI' },
  { value: '360', label: '360 DPI' },
  { value: '450', label: '450 DPI' },
  { value: '500', label: '500 DPI' },
  { value: '600', label: '600 DPI' },
  { value: 'lossless', label: '无损导出' },
];

export interface LosslessPdfPage {
  blob: Blob;
  ext: 'png' | 'jpg' | 'jpeg';
  width: number;
  height: number;
  title?: string;
}

const MM_TO_PT = 72 / 25.4;

function getPageSizePt(widthPx: number, heightPx: number): [number, number] {
  // Fixed daily calendar size: 88 × 107 mm (native 2112×2568 px ≈ 610 DPI)
  if (widthPx === 2112 && heightPx === 2568) {
    return [88 * MM_TO_PT, 107 * MM_TO_PT];
  }
  // A4 print size: 210 × 297 mm (native 2480×3508 px ≈ 300 DPI)
  if (widthPx === 2480 && heightPx === 3508) {
    return [210 * MM_TO_PT, 297 * MM_TO_PT];
  }
  // Preserve exact aspect ratio at 300 DPI physical baseline for crisp print output
  const baseDpi = 300;
  return [(widthPx / baseDpi) * 72, (heightPx / baseDpi) * 72];
}

async function decodeBlobForResize(
  blob: Blob
): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function resampleBlobForDpi(
  blob: Blob,
  isJpeg: boolean,
  pageWpt: number,
  pageHpt: number,
  dpi: number
): Promise<{ bytes: Uint8Array; isJpeg: boolean }> {
  const targetW = Math.max(1, Math.round((pageWpt / 72) * dpi));
  const targetH = Math.max(1, Math.round((pageHpt / 72) * dpi));
  const decoded = await decodeBlobForResize(blob);
  try {
    // Avoid meaningless upscaling when the source image is already at or below target DPI
    if (decoded.width <= targetW && decoded.height <= targetH) {
      return { bytes: new Uint8Array(await blob.arrayBuffer()), isJpeg };
    }
    const scale = Math.min(targetW / decoded.width, targetH / decoded.height);
    const outW = Math.max(1, Math.round(decoded.width * scale));
    const outH = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { bytes: new Uint8Array(await blob.arrayBuffer()), isJpeg };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, outW, outH);

    const outMime = isJpeg ? 'image/jpeg' : 'image/png';
    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outMime, isJpeg ? 0.95 : undefined)
    );
    if (!outBlob) {
      return { bytes: new Uint8Array(await blob.arrayBuffer()), isJpeg };
    }
    return { bytes: new Uint8Array(await outBlob.arrayBuffer()), isJpeg };
  } finally {
    decoded.close?.();
  }
}

/**
 * Merges one or more card image blobs into a single multi-page PDF.
 * - 'lossless': embeds original PNG (FlateDecode) or JPG bytes without any resampling or recompression.
 * - '300' | '360' | '450' | '500' | '600': caps each page to the selected DPI relative to its
 *   physical page size (never upscaling below-target sources).
 */
export async function buildLosslessPdfBlob(
  pages: LosslessPdfPage[],
  docTitle?: string,
  dpiPreset: PdfDpiPreset = 'lossless'
): Promise<Blob> {
  if (pages.length === 0) {
    throw new Error('没有可导出的页面');
  }

  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  if (docTitle) {
    pdfDoc.setTitle(docTitle);
  }
  pdfDoc.setProducer('PolaTools');
  pdfDoc.setCreator('CapyPola · PolaTools');

  const numericDpi = dpiPreset === 'lossless' ? null : parseInt(dpiPreset, 10);

  for (const item of pages) {
    const mime = (item.blob.type || '').toLowerCase();
    const origIsJpeg =
      mime === 'image/jpeg' ||
      mime === 'image/jpg' ||
      item.ext === 'jpg' ||
      item.ext === 'jpeg';

    const [pageW, pageH] = getPageSizePt(item.width, item.height);

    let embedBytes: Uint8Array;
    let embedAsJpeg = origIsJpeg;

    if (numericDpi && Number.isFinite(numericDpi)) {
      const resampled = await resampleBlobForDpi(item.blob, origIsJpeg, pageW, pageH, numericDpi);
      embedBytes = resampled.bytes;
      embedAsJpeg = resampled.isJpeg;
    } else {
      embedBytes = new Uint8Array(await item.blob.arrayBuffer());
    }

    const embedded = embedAsJpeg
      ? await pdfDoc.embedJpg(embedBytes)
      : await pdfDoc.embedPng(embedBytes);

    const page = pdfDoc.addPage([pageW, pageH]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
    });
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: false });
  return new Blob([pdfBytes.slice()], { type: 'application/pdf' });
}

export async function downloadLosslessPdf(
  pages: LosslessPdfPage[],
  filename: string,
  dpiPreset: PdfDpiPreset = 'lossless'
): Promise<void> {
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const pdfBlob = await buildLosslessPdfBlob(pages, safeName.replace(/\.pdf$/i, ''), dpiPreset);
  const url = URL.createObjectURL(pdfBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
