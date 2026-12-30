// SPDX-License-Identifier: CC-BY-SA-3.0
// Pure-browser DeviceCMYK PDF 1.5 Writer (ported from core.py Writer)
// + Baseline TIFF 6.0 DeviceCMYK writer with physical DPI tags.

export interface CmykImageBuffer {
  width: number;
  height: number;
  /** Interleaved CMYK bytes (4 * width * height, values 0..255) */
  data: Uint8Array;
}

/** Expand an 8-bit K plate using a CMYK recipe (0..100 each) into interleaved CMYK bytes. */
export function kPlateToCmyk(
  kPlate: Uint8Array,
  width: number,
  height: number,
  recipe: number[] | null
): CmykImageBuffer {
  const count = width * height;
  const data = new Uint8Array(count * 4);
  if (!recipe) {
    for (let i = 0; i < count; i++) {
      data[i * 4 + 3] = kPlate[i];
    }
  } else {
    const fc = recipe[0] / 100;
    const fm = recipe[1] / 100;
    const fy = recipe[2] / 100;
    const fk = recipe[3] / 100;
    for (let i = 0; i < count; i++) {
      const k = kPlate[i];
      const o = i * 4;
      data[o] = Math.round(k * fc);
      data[o + 1] = Math.round(k * fm);
      data[o + 2] = Math.round(k * fy);
      data[o + 3] = Math.round(k * fk);
    }
  }
  return { width, height, data };
}

/** Compress bytes using native browser CompressionStream('deflate') if available. */
async function deflateBytes(input: Uint8Array): Promise<{ bytes: Uint8Array; compressed: boolean }> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([input as unknown as BlobPart])
        .stream()
        .pipeThrough(new CompressionStream('deflate'));
      const buf = new Uint8Array(await new Response(stream).arrayBuffer());
      return { bytes: buf, compressed: true };
    } catch {
      // Fallback uncompressed below
    }
  }
  return { bytes: input, compressed: false };
}

const textEnc = new TextEncoder();

export interface PdfPlacement {
  image: CmykImageBuffer;
  /** 6-element PDF transform matrix [a, b, c, d, e, f] in points */
  matrix: [number, number, number, number, number, number];
  /** Optional vector PDF drawing ops overlay in points */
  overlay?: string;
}

export class DeviceCmykPdfWriter {
  private chunks: Uint8Array[] = [];
  private offset = 0;
  private objOffsets = new Map<number, number>();
  private pageIds: number[] = [];
  private nextObjId = 3; // 1 = Catalog, 2 = Pages

  constructor() {
    const header = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x35, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
    ]);
    this.push(header);
  }

  private push(chunk: Uint8Array): void {
    this.chunks.push(chunk);
    this.offset += chunk.byteLength;
  }

  private pushText(s: string): void {
    this.push(textEnc.encode(s));
  }

  private writeObj(id: number, body: Uint8Array | string): void {
    this.objOffsets.set(id, this.offset);
    this.pushText(`${id} 0 obj\n`);
    if (typeof body === 'string') this.pushText(body);
    else this.push(body);
    this.pushText('\nendobj\n');
  }

  private async writeImageObj(id: number, img: CmykImageBuffer): Promise<void> {
    const { bytes, compressed } = await deflateBytes(img.data);
    this.objOffsets.set(id, this.offset);
    const filter = compressed ? '/Filter /FlateDecode ' : '';
    const dict = `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceCMYK /BitsPerComponent 8 /Interpolate false ${filter}/Length ${bytes.byteLength} >>\nstream\n`;
    this.pushText(`${id} 0 obj\n${dict}`);
    this.push(bytes);
    this.pushText('\nendstream\nendobj\n');
  }

  async addCompositePage(
    sizePt: [number, number],
    items: PdfPlacement[]
  ): Promise<void> {
    const [w, h] = sizePt;
    const pageId = this.nextObjId++;
    const contentId = this.nextObjId++;
    const imgIds = items.map(() => this.nextObjId++);
    this.pageIds.push(pageId);

    const hasOverlay = items.some((it) => Boolean(it.overlay));
    const fontDict = hasOverlay
      ? '/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> '
      : '';
    const xRefs = imgIds.map((id, n) => `/K${n} ${id} 0 R`).join(' ');

    this.writeObj(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w.toFixed(5)} ${h.toFixed(5)}] /Resources << ${fontDict}/XObject << ${xRefs} >> >> /Contents ${contentId} 0 R >>`
    );

    let cmd = '';
    for (let n = 0; n < items.length; n++) {
      const { matrix, overlay } = items[n];
      cmd += `q ${matrix.map((v) => v.toFixed(6)).join(' ')} cm /K${n} Do Q\n`;
      if (overlay) cmd += overlay;
    }
    const cmdBytes = textEnc.encode(cmd);
    this.objOffsets.set(contentId, this.offset);
    this.pushText(`${contentId} 0 obj\n<< /Length ${cmdBytes.byteLength} >>\nstream\n`);
    this.push(cmdBytes);
    this.pushText('\nendstream\nendobj\n');

    for (let n = 0; n < items.length; n++) {
      await this.writeImageObj(imgIds[n], items[n].image);
    }
  }

  async addSinglePage(
    sizePt: [number, number],
    image: CmykImageBuffer,
    rectPt?: [number, number, number, number],
    overlay?: string
  ): Promise<void> {
    const [x, y, iw, ih] = rectPt || [0, 0, sizePt[0], sizePt[1]];
    await this.addCompositePage(sizePt, [{ image, matrix: [iw, 0, 0, ih, x, y], overlay }]);
  }

  finish(): Blob {
    if (this.pageIds.length === 0) throw new Error('没有可输出的页面。');
    this.writeObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    this.writeObj(
      2,
      `<< /Type /Pages /Count ${this.pageIds.length} /Kids [${this.pageIds.map((i) => `${i} 0 R`).join(' ')}] >>`
    );

    const xrefOffset = this.offset;
    const totalObjs = this.nextObjId;
    this.pushText(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
    for (let id = 1; id < totalObjs; id++) {
      const off = this.objOffsets.get(id) ?? 0;
      this.pushText(`${String(off).padStart(10, '0')} 00000 n \n`);
    }
    this.pushText(
      `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
    );

    return new Blob(this.chunks as BlobPart[], { type: 'application/pdf' });
  }
}

/**
 * Encode baseline uncompressed TIFF 6.0 in DeviceCMYK (PhotometricInterpretation = 5)
 * with accurate XResolution / YResolution DPI metadata for physical print sizing.
 */
export function encodeCmykTiff(
  img: CmykImageBuffer,
  dpiX = 300,
  dpiY = 300
): Blob {
  const { width, height, data } = img;
  const numEntries = 12;
  const headerSize = 8;
  const ifdOffset = headerSize;
  const ifdSize = 2 + numEntries * 12 + 4;
  const extrasOffset = ifdOffset + ifdSize;
  // BitsPerSample (4×uint16 = 8 bytes) + XRes (2×uint32 = 8) + YRes (2×uint32 = 8)
  const bitsOffset = extrasOffset;
  const xResOffset = bitsOffset + 8;
  const yResOffset = xResOffset + 8;
  const stripOffset = yResOffset + 8;
  const totalSize = stripOffset + data.byteLength;

  const buf = new ArrayBuffer(totalSize);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // Little-endian TIFF header "II" + 42 + IFD offset
  dv.setUint16(0, 0x4949, true);
  dv.setUint16(2, 42, true);
  dv.setUint32(4, ifdOffset, true);

  let pos = ifdOffset;
  dv.setUint16(pos, numEntries, true);
  pos += 2;

  const writeEntry = (tag: number, type: number, count: number, value: number) => {
    dv.setUint16(pos, tag, true);
    dv.setUint16(pos + 2, type, true);
    dv.setUint32(pos + 4, count, true);
    if (type === 3 && count === 1) {
      dv.setUint16(pos + 8, value, true);
      dv.setUint16(pos + 10, 0, true);
    } else {
      dv.setUint32(pos + 8, value, true);
    }
    pos += 12;
  };

  // Tags MUST be sorted ascending
  writeEntry(256, 4, 1, width); // ImageWidth
  writeEntry(257, 4, 1, height); // ImageLength
  writeEntry(258, 3, 4, bitsOffset); // BitsPerSample [8,8,8,8]
  writeEntry(259, 3, 1, 1); // Compression = None
  writeEntry(262, 3, 1, 5); // PhotometricInterpretation = Separated (CMYK)
  writeEntry(273, 4, 1, stripOffset); // StripOffsets
  writeEntry(277, 3, 1, 4); // SamplesPerPixel = 4
  writeEntry(278, 4, 1, height); // RowsPerStrip
  writeEntry(279, 4, 1, data.byteLength); // StripByteCounts
  writeEntry(282, 5, 1, xResOffset); // XResolution
  writeEntry(283, 5, 1, yResOffset); // YResolution
  writeEntry(296, 3, 1, 2); // ResolutionUnit = Inch

  dv.setUint32(pos, 0, true); // Next IFD = none

  for (let i = 0; i < 4; i++) dv.setUint16(bitsOffset + i * 2, 8, true);
  dv.setUint32(xResOffset, Math.round(dpiX * 100), true);
  dv.setUint32(xResOffset + 4, 100, true);
  dv.setUint32(yResOffset, Math.round(dpiY * 100), true);
  dv.setUint32(yResOffset + 4, 100, true);

  u8.set(data, stripOffset);
  return new Blob([buf], { type: 'image/tiff' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
