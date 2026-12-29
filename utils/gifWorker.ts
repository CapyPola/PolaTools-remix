import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { GifReader } from 'omggif';

export type GifWorkerRequest =
  | {
      type: 'encode';
      jobId: number;
      width: number;
      height: number;
      maxColors: number;
      repeat: number;
      dither: boolean;
      transparent: boolean;
      delays: number[];
      frames: ArrayBuffer[];
    }
  | {
      type: 'decode';
      jobId: number;
      buffer: ArrayBuffer;
    };

export type GifWorkerResponse =
  | {
      type: 'progress';
      jobId: number;
      progress: number;
    }
  | {
      type: 'encoded';
      jobId: number;
      buffer: ArrayBuffer;
    }
  | {
      type: 'decoded';
      jobId: number;
      width: number;
      height: number;
      loopCount: number;
      delays: number[];
      frames: ArrayBuffer[];
    }
  | {
      type: 'error';
      jobId: number;
      message: string;
    };

/**
 * Floyd-Steinberg dithering against an RGB/RGBA palette, running completely off the main thread.
 */
function applyFloydSteinberg(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  palette: number[][],
  transparentIndex: number | null
): Uint8Array {
  const len = width * height;
  const indexed = new Uint8Array(len);
  const work = new Float32Array(len * 3);
  for (let i = 0; i < len; i++) {
    work[i * 3] = rgba[i * 4];
    work[i * 3 + 1] = rgba[i * 4 + 1];
    work[i * 3 + 2] = rgba[i * 4 + 2];
  }

  const opaquePaletteEntries: { idx: number; r: number; g: number; b: number }[] = [];
  for (let p = 0; p < palette.length; p++) {
    if (p === transparentIndex) continue;
    opaquePaletteEntries.push({
      idx: p,
      r: palette[p][0],
      g: palette[p][1],
      b: palette[p][2],
    });
  }
  if (opaquePaletteEntries.length === 0) {
    return indexed;
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (transparentIndex !== null && rgba[i * 4 + 3] < 128) {
        indexed[i] = transparentIndex;
        continue;
      }

      const off = i * 3;
      const r = Math.max(0, Math.min(255, work[off]));
      const g = Math.max(0, Math.min(255, work[off + 1]));
      const b = Math.max(0, Math.min(255, work[off + 2]));

      let bestIdx = opaquePaletteEntries[0].idx;
      let bestR = opaquePaletteEntries[0].r;
      let bestG = opaquePaletteEntries[0].g;
      let bestB = opaquePaletteEntries[0].b;
      let bestDist = Infinity;

      for (let p = 0; p < opaquePaletteEntries.length; p++) {
        const entry = opaquePaletteEntries[p];
        const dr = r - entry.r;
        const dg = g - entry.g;
        const db = b - entry.b;
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = entry.idx;
          bestR = entry.r;
          bestG = entry.g;
          bestB = entry.b;
          if (dist === 0) break;
        }
      }

      indexed[i] = bestIdx;

      const er = r - bestR;
      const eg = g - bestG;
      const eb = b - bestB;

      if (x + 1 < width) {
        const n = (i + 1) * 3;
        work[n] += er * (7 / 16);
        work[n + 1] += eg * (7 / 16);
        work[n + 2] += eb * (7 / 16);
      }
      if (y + 1 < height) {
        if (x > 0) {
          const n = (i + width - 1) * 3;
          work[n] += er * (3 / 16);
          work[n + 1] += eg * (3 / 16);
          work[n + 2] += eb * (3 / 16);
        }
        {
          const n = (i + width) * 3;
          work[n] += er * (5 / 16);
          work[n + 1] += eg * (5 / 16);
          work[n + 2] += eb * (5 / 16);
        }
        if (x + 1 < width) {
          const n = (i + width + 1) * 3;
          work[n] += er * (1 / 16);
          work[n + 1] += eg * (1 / 16);
          work[n + 2] += eb * (1 / 16);
        }
      }
    }
  }

  return indexed;
}

interface WorkerScopeLike {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  onmessage: ((ev: MessageEvent<GifWorkerRequest>) => void) | null;
}

const workerScope = self as unknown as WorkerScopeLike;

function handleEncode(req: Extract<GifWorkerRequest, { type: 'encode' }>) {
  const { jobId, width, height, maxColors, repeat, dither, transparent, delays, frames } = req;
  if (frames.length === 0) {
    throw new Error('没有可合成的帧数据');
  }

  const gif = GIFEncoder();
  const paletteFormat = transparent ? 'rgba4444' : 'rgb565';

  for (let i = 0; i < frames.length; i++) {
    const rgba = new Uint8ClampedArray(frames[i]);
    const delayMs = Math.max(20, Math.round(delays[i] ?? 100));

    const palette = quantize(rgba, maxColors, {
      format: paletteFormat,
      oneBitAlpha: transparent ? 127 : false,
      clearAlpha: transparent,
      clearAlphaThreshold: 127,
    });

    let transparentIndex: number | null = null;
    let hasTransparentPixels = false;
    if (transparent) {
      for (let p = 0; p < palette.length; p++) {
        if ((palette[p][3] ?? 255) < 128) {
          transparentIndex = p;
          hasTransparentPixels = true;
          break;
        }
      }
    }

    const index = dither
      ? applyFloydSteinberg(rgba, width, height, palette, transparentIndex)
      : applyPalette(rgba, palette, paletteFormat);

    gif.writeFrame(index, width, height, {
      palette,
      delay: delayMs,
      repeat: i === 0 ? repeat : undefined,
      transparent: hasTransparentPixels,
      transparentIndex: transparentIndex ?? 0,
      dispose: hasTransparentPixels ? 2 : 1,
    });

    const msg: GifWorkerResponse = {
      type: 'progress',
      jobId,
      progress: (i + 1) / frames.length,
    };
    workerScope.postMessage(msg);
  }

  gif.finish();
  const bytes = gif.bytes();
  const outBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const doneMsg: GifWorkerResponse = {
    type: 'encoded',
    jobId,
    buffer: outBuf,
  };
  workerScope.postMessage(doneMsg, [outBuf]);
}

function handleDecode(req: Extract<GifWorkerRequest, { type: 'decode' }>) {
  const { jobId, buffer } = req;
  const bytes = new Uint8Array(buffer);
  const reader = new GifReader(bytes);
  const width = reader.width;
  const height = reader.height;
  const numFrames = reader.numFrames();
  if (numFrames <= 0) {
    throw new Error('该 GIF 未包含有效帧');
  }

  const pixelByteLen = width * height * 4;
  const compRgba = new Uint8ClampedArray(pixelByteLen);
  const patchRgba = new Uint8ClampedArray(pixelByteLen);
  const delays: number[] = [];
  const frames: ArrayBuffer[] = [];

  for (let i = 0; i < numFrames; i++) {
    const info = reader.frameInfo(i);
    const rawDelayMs = (info.delay || 0) * 10;
    const delayMs = rawDelayMs < 20 ? 100 : rawDelayMs;
    delays.push(delayMs);

    const prevSnapshot = info.disposal === 3 ? new Uint8ClampedArray(compRgba) : null;

    patchRgba.fill(0);
    reader.decodeAndBlitFrameRGBA(i, patchRgba);

    // Alpha-composite patchRgba over compRgba (GIF transparency uses 0 or 255 alpha)
    for (let p = 0; p < pixelByteLen; p += 4) {
      const a = patchRgba[p + 3];
      if (a >= 128) {
        compRgba[p] = patchRgba[p];
        compRgba[p + 1] = patchRgba[p + 1];
        compRgba[p + 2] = patchRgba[p + 2];
        compRgba[p + 3] = a;
      } else if (a > 0) {
        const srcA = a / 255;
        const dstA = compRgba[p + 3] / 255;
        const outA = srcA + dstA * (1 - srcA);
        if (outA > 0) {
          compRgba[p] = Math.round((patchRgba[p] * srcA + compRgba[p] * dstA * (1 - srcA)) / outA);
          compRgba[p + 1] = Math.round((patchRgba[p + 1] * srcA + compRgba[p + 1] * dstA * (1 - srcA)) / outA);
          compRgba[p + 2] = Math.round((patchRgba[p + 2] * srcA + compRgba[p + 2] * dstA * (1 - srcA)) / outA);
          compRgba[p + 3] = Math.round(outA * 255);
        }
      }
    }

    // Clone composited full frame buffer to transfer cleanly
    const frameCopy = new Uint8ClampedArray(compRgba);
    frames.push(frameCopy.buffer);

    // Apply GIF89a disposal method
    if (info.disposal === 2) {
      const startX = Math.max(0, info.x);
      const startY = Math.max(0, info.y);
      const endX = Math.min(width, info.x + info.width);
      const endY = Math.min(height, info.y + info.height);
      for (let y = startY; y < endY; y++) {
        const rowOff = (y * width + startX) * 4;
        compRgba.fill(0, rowOff, rowOff + (endX - startX) * 4);
      }
    } else if (info.disposal === 3 && prevSnapshot) {
      compRgba.set(prevSnapshot);
    }

    const msg: GifWorkerResponse = {
      type: 'progress',
      jobId,
      progress: ((i + 1) / numFrames) * 0.5,
    };
    workerScope.postMessage(msg);
  }

  const doneMsg: GifWorkerResponse = {
    type: 'decoded',
    jobId,
    width,
    height,
    loopCount: reader.loopCount(),
    delays,
    frames,
  };
  workerScope.postMessage(doneMsg, frames);
}

workerScope.onmessage = (e: MessageEvent<GifWorkerRequest>) => {
  const req = e.data;
  try {
    if (req.type === 'encode') {
      handleEncode(req);
    } else if (req.type === 'decode') {
      handleDecode(req);
    }
  } catch (err) {
    const msg: GifWorkerResponse = {
      type: 'error',
      jobId: req.jobId,
      message: err instanceof Error ? err.message : 'GIF 处理失败',
    };
    workerScope.postMessage(msg);
  }
};
