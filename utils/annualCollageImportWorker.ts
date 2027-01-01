/// <reference lib="webworker" />
import { analyzePixelBuffer } from './annualCollageAnalyzer';
import type { PhotoColorProfile } from './annualCollageSolver';

export interface ImportWorkerRequest {
  jobId: number;
  id: string;
  file: File;
}

export type ImportWorkerResponse =
  | {
      type: 'ok';
      jobId: number;
      id: string;
      width: number;
      height: number;
      profile: PhotoColorProfile;
      thumbBlob: Blob;
      previewBitmap: ImageBitmap;
    }
  | {
      type: 'err';
      jobId: number;
      id: string;
    };

const PREVIEW_MAX_DIM = 200;
const ANALYSIS_MAX_DIM = 96;
const THUMB_MAX_DIM = 140;

// Reuse tiny offscreen canvases inside the worker to minimize GC pressure across hundreds of photos
let analysisCanvas: OffscreenCanvas | null = null;
let thumbCanvas: OffscreenCanvas | null = null;

self.onmessage = async (e: MessageEvent<ImportWorkerRequest>) => {
  const { jobId, id, file } = e.data;
  let fullBitmap: ImageBitmap | null = null;

  try {
    // Decode full image off the main thread (honors EXIF orientation automatically when supported)
    try {
      fullBitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      fullBitmap = await createImageBitmap(file);
    }

    const width = Math.max(1, fullBitmap.width);
    const height = Math.max(1, fullBitmap.height);

    // Single downscale from full-res image to <=200px preview bitmap
    const pScale = Math.min(1, PREVIEW_MAX_DIM / Math.max(width, height));
    const pw = Math.max(1, Math.round(width * pScale));
    const ph = Math.max(1, Math.round(height * pScale));

    const previewCanvas = new OffscreenCanvas(pw, ph);
    const pCtx = previewCanvas.getContext('2d');
    if (!pCtx) throw new Error('Unable to acquire 2d context');
    pCtx.imageSmoothingEnabled = true;
    pCtx.imageSmoothingQuality = 'medium';
    pCtx.drawImage(fullBitmap, 0, 0, pw, ph);

    // Release multi-megapixel bitmap memory immediately
    fullBitmap.close();
    fullBitmap = null;

    // Derive <=96px analysis buffer from the tiny preview canvas
    const aScale = Math.min(1, ANALYSIS_MAX_DIM / Math.max(pw, ph));
    const aw = Math.max(8, Math.round(pw * aScale));
    const ah = Math.max(8, Math.round(ph * aScale));
    if (!analysisCanvas) {
      analysisCanvas = new OffscreenCanvas(aw, ah);
    } else if (analysisCanvas.width !== aw || analysisCanvas.height !== ah) {
      analysisCanvas.width = aw;
      analysisCanvas.height = ah;
    }
    const aCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });
    if (!aCtx) throw new Error('Unable to acquire analysis context');
    aCtx.clearRect(0, 0, aw, ah);
    aCtx.drawImage(previewCanvas, 0, 0, aw, ah);
    const imgData = aCtx.getImageData(0, 0, aw, ah);
    const profile = analyzePixelBuffer(id, imgData.data, aw, ah);

    // Derive <=140px JPEG thumbnail blob from the tiny preview canvas
    const tScale = Math.min(1, THUMB_MAX_DIM / Math.max(pw, ph));
    const tw = Math.max(1, Math.round(pw * tScale));
    const th = Math.max(1, Math.round(ph * tScale));
    if (!thumbCanvas) {
      thumbCanvas = new OffscreenCanvas(tw, th);
    } else if (thumbCanvas.width !== tw || thumbCanvas.height !== th) {
      thumbCanvas.width = tw;
      thumbCanvas.height = th;
    }
    const tCtx = thumbCanvas.getContext('2d');
    if (!tCtx) throw new Error('Unable to acquire thumb context');
    tCtx.clearRect(0, 0, tw, th);
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = 'medium';
    tCtx.drawImage(previewCanvas, 0, 0, tw, th);
    const thumbBlob = await thumbCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.78 });

    // Create transferable GPU-ready ImageBitmap for zero-copy transfer back to main thread
    const previewBitmap = await createImageBitmap(previewCanvas);

    const msg: ImportWorkerResponse = {
      type: 'ok',
      jobId,
      id,
      width,
      height,
      profile,
      thumbBlob,
      previewBitmap,
    };
    self.postMessage(msg, [previewBitmap]);
  } catch {
    if (fullBitmap) {
      try {
        fullBitmap.close();
      } catch {
        // ignore
      }
    }
    const errMsg: ImportWorkerResponse = { type: 'err', jobId, id };
    self.postMessage(errMsg);
  }
};
