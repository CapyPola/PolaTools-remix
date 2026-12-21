import { PDFDocument } from 'pdf-lib';

export interface LosslessPdfPage {
  blob: Blob;
  ext: 'png' | 'jpg' | 'jpeg';
  width: number;
  height: number;
  title?: string;
}

const MM_TO_PT = 72 / 25.4;

function getPageSizePt(widthPx: number, heightPx: number): [number, number] {
  // Fixed daily calendar size: 88 × 107 mm
  if (widthPx === 2112 && heightPx === 2568) {
    return [88 * MM_TO_PT, 107 * MM_TO_PT];
  }
  // A4 print size: 210 × 297 mm
  if (widthPx === 2480 && heightPx === 3508) {
    return [210 * MM_TO_PT, 297 * MM_TO_PT];
  }
  // Preserve exact aspect ratio at 300 DPI for crisp print output
  const dpi = 300;
  return [(widthPx / dpi) * 72, (heightPx / dpi) * 72];
}

/**
 * Merges one or more card image blobs into a single lossless multi-page PDF.
 * - PNG blobs are embedded via embedPng (lossless FlateDecode stream, zero recompression).
 * - JPG blobs (e.g. older vault entries saved as JPG) are embedded directly via embedJpg
 *   without re-encoding so no additional quality loss is introduced.
 */
export async function buildLosslessPdfBlob(
  pages: LosslessPdfPage[],
  docTitle?: string
): Promise<Blob> {
  if (pages.length === 0) {
    throw new Error('没有可导出的页面');
  }

  const pdfDoc = await PDFDocument.create();
  if (docTitle) {
    pdfDoc.setTitle(docTitle);
  }
  pdfDoc.setProducer('PolaTools');
  pdfDoc.setCreator('CapyPola · PolaTools');

  for (const item of pages) {
    const bytes = new Uint8Array(await item.blob.arrayBuffer());
    const mime = (item.blob.type || '').toLowerCase();
    const isJpeg =
      mime === 'image/jpeg' ||
      mime === 'image/jpg' ||
      item.ext === 'jpg' ||
      item.ext === 'jpeg';

    const embedded = isJpeg
      ? await pdfDoc.embedJpg(bytes)
      : await pdfDoc.embedPng(bytes);

    const [pageW, pageH] = getPageSizePt(
      item.width || embedded.width,
      item.height || embedded.height
    );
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
  filename: string
): Promise<void> {
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const pdfBlob = await buildLosslessPdfBlob(pages, safeName.replace(/\.pdf$/i, ''));
  const url = URL.createObjectURL(pdfBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
