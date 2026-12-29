import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { GifReader } from 'omggif';
import type { GifWorkerRequest, GifWorkerResponse } from './gifWorker';

export interface DecodedGifFrame {
  index: number;
  width: number;
  height: number;
  delayMs: number;
  canvas: HTMLCanvasElement;
  previewUrl: string;
  blob: Blob | null;
}

export interface DecodedGifResult {
  width: number;
  height: number;
  loopCount: number;
  totalDurationMs: number;
  frames: DecodedGifFrame[];
}

export interface GifEncodeFrameInput {
  rgba: Uint8ClampedArray | Uint8Array;
  delayMs: number;
}

export interface GifEncodeOptions {
  width: number;
  height: number;
  maxColors?: number; // 16..256
  repeat?: number; // 0 = loop forever, -1 = no repeat, N = N repeats
  dither?: boolean;
  transparent?: boolean;
  onProgress?: (progress: number) => void;
}

const yieldMain = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

let sharedGifWorker: Worker | null = null;
let nextJobId = 1;

interface PendingWorkerJob<T> {
  resolve: (value: T) => void;
  reject: (err: Error) => void;
  onProgress?: (progress: number) => void;
}

const pendingJobs = new Map<number, PendingWorkerJob<any>>();

function getGifWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (sharedGifWorker) return sharedGifWorker;
  try {
    const worker = new Worker(new URL('./gifWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<GifWorkerResponse>) => {
      const msg = e.data;
      const job = pendingJobs.get(msg.jobId);
      if (!job) return;
      if (msg.type === 'progress') {
        job.onProgress?.(msg.progress);
        return;
      }
      pendingJobs.delete(msg.jobId);
      if (msg.type === 'error') {
        job.reject(new Error(msg.message || 'GIF 处理失败'));
      } else if (msg.type === 'encoded') {
        job.resolve(msg.buffer);
      } else if (msg.type === 'decoded') {
        job.resolve({
          width: msg.width,
          height: msg.height,
          loopCount: msg.loopCount,
          delays: msg.delays,
          frames: msg.frames,
        });
      }
    };
    worker.onerror = () => {
      for (const [, job] of pendingJobs) {
        job.reject(new Error('GIF 后台线程异常，已切换模式请重试'));
      }
      pendingJobs.clear();
      worker.terminate();
      if (sharedGifWorker === worker) {
        sharedGifWorker = null;
      }
    };
    sharedGifWorker = worker;
    return worker;
  } catch {
    return null;
  }
}

function runWorkerEncode(
  frames: GifEncodeFrameInput[],
  width: number,
  height: number,
  maxColors: number,
  repeat: number,
  dither: boolean,
  transparent: boolean,
  onProgress?: (p: number) => void
): Promise<ArrayBuffer> {
  const worker = getGifWorker();
  if (!worker) {
    return Promise.reject(new Error('WORKER_UNAVAILABLE'));
  }

  return new Promise<ArrayBuffer>((resolve, reject) => {
    const jobId = nextJobId++;
    pendingJobs.set(jobId, { resolve, reject, onProgress });

    const transferList: ArrayBuffer[] = [];
    const frameBuffers: ArrayBuffer[] = [];
    const delays: number[] = [];

    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      delays.push(Math.max(20, Math.round(f.delayMs)));
      // Copy buffer cleanly so caller's buffer isn't neutered if reused (e.g. boomerang/cache)
      const copy = new Uint8ClampedArray(f.rgba);
      frameBuffers.push(copy.buffer);
      transferList.push(copy.buffer);
    }

    const req: GifWorkerRequest = {
      type: 'encode',
      jobId,
      width,
      height,
      maxColors,
      repeat,
      dither,
      transparent,
      delays,
      frames: frameBuffers,
    };

    try {
      worker.postMessage(req, transferList);
    } catch (err) {
      pendingJobs.delete(jobId);
      reject(err instanceof Error ? err : new Error('发送编码任务失败'));
    }
  });
}

function runWorkerDecode(
  buffer: ArrayBuffer,
  onProgress?: (p: number) => void
): Promise<{
  width: number;
  height: number;
  loopCount: number;
  delays: number[];
  frames: ArrayBuffer[];
}> {
  const worker = getGifWorker();
  if (!worker) {
    return Promise.reject(new Error('WORKER_UNAVAILABLE'));
  }

  return new Promise((resolve, reject) => {
    const jobId = nextJobId++;
    pendingJobs.set(jobId, { resolve, reject, onProgress });
    const clone = buffer.slice(0);
    const req: GifWorkerRequest = {
      type: 'decode',
      jobId,
      buffer: clone,
    };
    try {
      worker.postMessage(req, [clone]);
    } catch (err) {
      pendingJobs.delete(jobId);
      reject(err instanceof Error ? err : new Error('发送解析任务失败'));
    }
  });
}

/**
 * Fallback main-thread Floyd-Steinberg dithering when Web Worker is unavailable.
 */
function applyFloydSteinberg(
  rgba: Uint8ClampedArray | Uint8Array,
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

/**
 * Encodes an array of RGBA pixel frames into an animated GIF Blob off the main thread.
 */
export async function encodeRgbaFramesToGif(
  frames: GifEncodeFrameInput[],
  options: GifEncodeOptions
): Promise<Blob> {
  if (frames.length === 0) {
    throw new Error('没有可合成的帧数据');
  }

  const width = Math.max(1, Math.round(options.width));
  const height = Math.max(1, Math.round(options.height));
  const maxColors = Math.max(16, Math.min(256, Math.round(options.maxColors ?? 256)));
  const repeat = options.repeat ?? 0;
  const dither = Boolean(options.dither);
  const supportAlpha = Boolean(options.transparent);

  try {
    const outBuffer = await runWorkerEncode(
      frames,
      width,
      height,
      maxColors,
      repeat,
      dither,
      supportAlpha,
      options.onProgress
    );
    return new Blob([outBuffer], { type: 'image/gif' });
  } catch (err) {
    // Only fall back to yielding main-thread execution if Web Worker could not start
    if (err instanceof Error && err.message !== 'WORKER_UNAVAILABLE') {
      throw err;
    }
  }

  // Fallback path (yields after every frame so scrolling/input remains responsive)
  const gif = GIFEncoder();
  const paletteFormat = supportAlpha ? 'rgba4444' : 'rgb565';

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const delayMs = Math.max(20, Math.round(frame.delayMs));

    const palette = quantize(frame.rgba, maxColors, {
      format: paletteFormat,
      oneBitAlpha: supportAlpha ? 127 : false,
      clearAlpha: supportAlpha,
      clearAlphaThreshold: 127,
    });

    let transparentIndex: number | null = null;
    let hasTransparentPixels = false;
    if (supportAlpha) {
      for (let p = 0; p < palette.length; p++) {
        if ((palette[p][3] ?? 255) < 128) {
          transparentIndex = p;
          hasTransparentPixels = true;
          break;
        }
      }
    }

    const index = dither
      ? applyFloydSteinberg(frame.rgba, width, height, palette, transparentIndex)
      : applyPalette(frame.rgba, palette, paletteFormat);

    gif.writeFrame(index, width, height, {
      palette,
      delay: delayMs,
      repeat: i === 0 ? repeat : undefined,
      transparent: hasTransparentPixels,
      transparentIndex: transparentIndex ?? 0,
      dispose: hasTransparentPixels ? 2 : 1,
    });

    options.onProgress?.((i + 1) / frames.length);
    await yieldMain();
  }

  gif.finish();
  const bytes = gif.bytes();
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'image/gif',
  });
}

/**
 * Decodes all frames of an animated GIF binary buffer off-thread with full GIF89a disposal handling,
 * then builds preview URLs incrementally while yielding so UI stays responsive.
 */
export async function decodeGifBuffer(
  buffer: ArrayBuffer,
  exportFrameFormat: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png',
  onProgress?: (progress: number) => void
): Promise<DecodedGifResult> {
  try {
    const decodedWorker = await runWorkerDecode(buffer, onProgress);
    const { width, height, loopCount, delays, frames: rawBuffers } = decodedWorker;
    const frames: DecodedGifFrame[] = [];
    let totalDurationMs = 0;

    for (let i = 0; i < rawBuffers.length; i++) {
      const delayMs = delays[i] ?? 100;
      totalDurationMs += delayMs;
      const rgba = new Uint8ClampedArray(rawBuffers[i]);

      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = width;
      frameCanvas.height = height;
      const frameCtx = frameCanvas.getContext('2d');
      if (frameCtx) {
        const imgData = new ImageData(rgba, width, height);
        if (exportFrameFormat === 'image/jpeg') {
          const tmp = document.createElement('canvas');
          tmp.width = width;
          tmp.height = height;
          tmp.getContext('2d')?.putImageData(imgData, 0, 0);
          frameCtx.fillStyle = '#ffffff';
          frameCtx.fillRect(0, 0, width, height);
          frameCtx.drawImage(tmp, 0, 0);
        } else {
          frameCtx.putImageData(imgData, 0, 0);
        }
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        frameCanvas.toBlob((b) => resolve(b), exportFrameFormat, 0.92)
      );
      const previewUrl = blob ? URL.createObjectURL(blob) : frameCanvas.toDataURL('image/png');

      frames.push({
        index: i,
        width,
        height,
        delayMs,
        canvas: frameCanvas,
        previewUrl,
        blob,
      });

      onProgress?.(0.5 + ((i + 1) / rawBuffers.length) * 0.5);
      await yieldMain();
    }

    return {
      width,
      height,
      loopCount,
      totalDurationMs,
      frames,
    };
  } catch (err) {
    if (err instanceof Error && err.message !== 'WORKER_UNAVAILABLE') {
      throw err;
    }
  }

  // Fallback main-thread decode with per-frame yield
  const bytes = new Uint8Array(buffer);
  const reader = new GifReader(bytes);
  const width = reader.width;
  const height = reader.height;
  const numFrames = reader.numFrames();
  if (numFrames <= 0) {
    throw new Error('该 GIF 未包含有效帧');
  }

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d', { willReadFrequently: true });
  if (!compCtx) {
    throw new Error('画布上下文初始化失败');
  }
  compCtx.clearRect(0, 0, width, height);

  const patchCanvas = document.createElement('canvas');
  patchCanvas.width = width;
  patchCanvas.height = height;
  const patchCtx = patchCanvas.getContext('2d', { willReadFrequently: true });
  if (!patchCtx) {
    throw new Error('画布上下文初始化失败');
  }

  const rgbaScratch = new Uint8ClampedArray(width * height * 4);
  const frames: DecodedGifFrame[] = [];
  let totalDurationMs = 0;

  for (let i = 0; i < numFrames; i++) {
    const info = reader.frameInfo(i);
    const rawDelayMs = (info.delay || 0) * 10;
    const delayMs = rawDelayMs < 20 ? 100 : rawDelayMs;
    totalDurationMs += delayMs;

    const prevSnapshot = info.disposal === 3 ? compCtx.getImageData(0, 0, width, height) : null;

    rgbaScratch.fill(0);
    reader.decodeAndBlitFrameRGBA(i, rgbaScratch);

    const patchImageData = new ImageData(rgbaScratch, width, height);
    patchCtx.putImageData(patchImageData, 0, 0);
    compCtx.drawImage(patchCanvas, 0, 0);

    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = width;
    frameCanvas.height = height;
    const frameCtx = frameCanvas.getContext('2d');
    if (frameCtx) {
      if (exportFrameFormat === 'image/jpeg') {
        frameCtx.fillStyle = '#ffffff';
        frameCtx.fillRect(0, 0, width, height);
      }
      frameCtx.drawImage(compCanvas, 0, 0);
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      frameCanvas.toBlob((b) => resolve(b), exportFrameFormat, 0.92)
    );
    const previewUrl = blob ? URL.createObjectURL(blob) : frameCanvas.toDataURL('image/png');

    frames.push({
      index: i,
      width,
      height,
      delayMs,
      canvas: frameCanvas,
      previewUrl,
      blob,
    });

    if (info.disposal === 2) {
      compCtx.clearRect(info.x, info.y, info.width, info.height);
    } else if (info.disposal === 3 && prevSnapshot) {
      compCtx.putImageData(prevSnapshot, 0, 0);
    }

    onProgress?.((i + 1) / numFrames);
    await yieldMain();
  }

  return {
    width,
    height,
    loopCount: reader.loopCount(),
    totalDurationMs,
    frames,
  };
}

/**
 * Samples frames from an HTMLVideoElement over [startSec, endSec] and encodes a real GIF
 * without stalling main thread scrolling.
 */
export async function videoElementToGif(
  video: HTMLVideoElement,
  params: {
    startSec: number;
    endSec: number;
    fps: number;
    targetWidth: number;
    speed: number;
    playbackMode: 'forward' | 'reverse' | 'boomerang';
    maxColors: number;
    dither: boolean;
    onProgress?: (progress: number) => void;
    shouldAbort?: () => boolean;
  }
): Promise<{ blob: Blob; width: number; height: number; frameCount: number }> {
  const natW = video.videoWidth || 480;
  const natH = video.videoHeight || 270;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;

  const start = Math.max(0, Math.min(duration - 0.1, params.startSec));
  const end = Math.max(start + 0.1, Math.min(duration, params.endSec));
  const span = end - start;

  const outW = Math.max(32, Math.min(natW, Math.round(params.targetWidth)));
  const outH = Math.max(32, Math.round((natH / natW) * outW));

  const fps = Math.max(4, Math.min(30, params.fps));
  const maxFrames = 260;
  const rawCount = Math.max(2, Math.round(span * fps));
  const count = Math.min(maxFrames, rawCount);
  const actualIntervalSec = span / Math.max(1, count - 1);
  const frameDelayMs = Math.max(20, Math.round((actualIntervalSec * 1000) / Math.max(0.25, params.speed)));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('无法创建视频采样画布');
  }

  const seekTo = (timeSec: number) =>
    new Promise<void>((resolve) => {
      const clamped = Math.max(0, Math.min(duration - 0.005, timeSec));
      if (Math.abs(video.currentTime - clamped) < 0.004 && video.readyState >= 2) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        video.removeEventListener('seeked', done);
        clearTimeout(fallbackTimer);
        resolve();
      };
      const fallbackTimer = setTimeout(done, 450);
      video.addEventListener('seeked', done, { once: true });
      video.currentTime = clamped;
    });

  video.pause();
  const captured: GifEncodeFrameInput[] = [];

  for (let i = 0; i < count; i++) {
    if (params.shouldAbort?.()) {
      throw new Error('已取消生成');
    }
    const t = count === 1 ? start : start + i * actualIntervalSec;
    await seekTo(t);
    ctx.drawImage(video, 0, 0, outW, outH);
    const imgData = ctx.getImageData(0, 0, outW, outH);
    captured.push({
      rgba: new Uint8ClampedArray(imgData.data),
      delayMs: frameDelayMs,
    });
    params.onProgress?.(((i + 1) / count) * 0.45);
    await yieldMain();
  }

  let sequence = captured;
  if (params.playbackMode === 'reverse') {
    sequence = [...captured].reverse();
  } else if (params.playbackMode === 'boomerang' && captured.length > 2) {
    const middleReverse = captured.slice(1, -1).reverse();
    sequence = [...captured, ...middleReverse];
  }

  const blob = await encodeRgbaFramesToGif(sequence, {
    width: outW,
    height: outH,
    maxColors: params.maxColors,
    dither: params.dither,
    transparent: false,
    repeat: 0,
    onProgress: (p) => params.onProgress?.(0.45 + p * 0.55),
  });

  return {
    blob,
    width: outW,
    height: outH,
    frameCount: sequence.length,
  };
}

/**
 * Plays decoded GIF frames onto a canvas and records them into an MP4 or WebM video Blob.
 */
export async function gifFramesToVideoBlob(
  decoded: DecodedGifResult,
  options: {
    loops: number;
    speed: number;
    bgColor: string;
    onProgress?: (progress: number) => void;
    shouldAbort?: () => boolean;
  }
): Promise<{ blob: Blob; ext: 'mp4' | 'webm'; mime: string }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('当前浏览器不支持 MediaRecorder 视频录制');
  }

  const candidates: { mime: string; ext: 'mp4' | 'webm' }[] = [
    { mime: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  const chosen = candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || { mime: 'video/webm', ext: 'webm' as const };

  // Ensure even dimensions for H.264 / VP9 compatibility
  const outW = decoded.width % 2 === 0 ? decoded.width : decoded.width + 1;
  const outH = decoded.height % 2 === 0 ? decoded.height : decoded.height + 1;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    throw new Error('当前浏览器不支持画布视频流录制');
  }

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType: MediaRecorder.isTypeSupported(chosen.mime) ? chosen.mime : undefined,
    videoBitsPerSecond: 4_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: chosen.mime.split(';')[0] }));
    };
    recorder.onerror = () => reject(new Error('视频编码失败'));
  });

  const drawFrame = (frameCanvas: HTMLCanvasElement) => {
    ctx.fillStyle = options.bgColor || '#000000';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(frameCanvas, 0, 0, outW, outH);
  };

  drawFrame(decoded.frames[0].canvas);
  recorder.start(100);

  const loops = Math.max(1, Math.min(8, Math.round(options.loops)));
  const speed = Math.max(0.25, Math.min(3, options.speed));
  const totalFrames = decoded.frames.length * loops;
  let step = 0;

  try {
    for (let l = 0; l < loops; l++) {
      for (let i = 0; i < decoded.frames.length; i++) {
        if (options.shouldAbort?.()) {
          throw new Error('已取消导出');
        }
        const f = decoded.frames[i];
        drawFrame(f.canvas);
        step++;
        options.onProgress?.(step / totalFrames);
        const waitMs = Math.max(20, Math.round(f.delayMs / speed));
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  } finally {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    stream.getTracks().forEach((t) => t.stop());
  }

  const blob = await stopPromise;
  return { blob, ext: chosen.ext, mime: chosen.mime };
}
