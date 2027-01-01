/// <reference lib="webworker" />
import {
  CollageGridConfig,
  PhotoColorProfile,
  optimizeCollagePlacementSync,
} from './annualCollageSolver';

interface WorkerRequest {
  jobId: number;
  profiles: PhotoColorProfile[];
  cfg: CollageGridConfig;
}

let activeJobId = 0;

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { jobId, profiles, cfg } = e.data;
  activeJobId = jobId;

  const grid = optimizeCollagePlacementSync(
    profiles,
    cfg,
    (pct, stage) => {
      if (jobId !== activeJobId) return;
      self.postMessage({ type: 'progress', jobId, pct, stage });
    },
    () => jobId !== activeJobId
  );

  if (jobId !== activeJobId) return;
  self.postMessage(
    { type: 'done', jobId, grid },
    [grid.buffer]
  );
};
