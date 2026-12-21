import React, { useEffect, useRef } from 'react';

interface AsciiTitleCanvasProps {
  text: string;
  active: boolean;
  isDark: boolean;
  className?: string;
}

const ASCII_RAMP = ' .:-=+*#%@';
const CREST_CHARS = ['*', '+', '=', ':', '#', '%', '·', '×'];

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

interface GlyphCell {
  x: number;
  y: number;
  col: number;
  row: number;
  alpha: number; // 0..1 core glyph alpha
  halo: number; // 0..1 soft edge halo for subtle ambient scatter
  seed: number;
  edge: boolean;
}

/**
 * Purely decorative dynamic ASCII title rendered on canvas.
 * Samples the real Special Elite display font and animates living ASCII characters
 * with a gentle shimmer wave, soft ambient halo, and subtle pointer ripple.
 */
const AsciiTitleCanvas: React.FC<AsciiTitleCanvasProps> = ({
  text,
  active,
  isDark,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean; strength: number }>({
    x: -9999,
    y: -9999,
    active: false,
    strength: 0,
  });
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  useEffect(() => {
    if (!active) return;

    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let disposed = false;
    let cssW = 0;
    let cssH = 0;
    let dpr = 1;
    let cellStep = 7;
    let glyphFontSize = 8;
    let titleFontSize = 104;
    let cells: GlyphCell[] = [];
    let maskCanvas: HTMLCanvasElement | null = null;
    let glowMaskCanvas: HTMLCanvasElement | null = null;

    const rebuildMask = () => {
      if (disposed) return;
      const rect = container.getBoundingClientRect();
      cssW = Math.max(320, Math.round(rect.width));
      titleFontSize = Math.round(Math.min(136, Math.max(66, cssW * 0.165)));
      cssH = Math.round(Math.max(132, titleFontSize * 1.48));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;

      cellStep = Math.max(6, Math.min(9, Math.round(titleFontSize / 15.5)));
      glyphFontSize = Math.round(cellStep * 1.18 * 10) / 10;

      // 1. Render crisp core text mask
      const core = document.createElement('canvas');
      core.width = cssW;
      core.height = cssH;
      const cCtx = core.getContext('2d');
      if (!cCtx) return;

      cCtx.clearRect(0, 0, cssW, cssH);
      cCtx.fillStyle = '#ffffff';
      cCtx.textAlign = 'center';
      cCtx.textBaseline = 'middle';
      cCtx.font = `400 ${titleFontSize}px "Special Elite", "Courier Prime", "American Typewriter", "Courier New", monospace`;
      cCtx.fillText(text, cssW / 2, cssH / 2 + titleFontSize * 0.04);
      maskCanvas = core;

      // 2. Render soft blurred halo mask so floating edge ASCII specks wrap naturally around letterforms
      const halo = document.createElement('canvas');
      halo.width = cssW;
      halo.height = cssH;
      const hCtx = halo.getContext('2d');
      if (!hCtx) return;
      hCtx.clearRect(0, 0, cssW, cssH);
      if ('filter' in hCtx) {
        (hCtx as CanvasRenderingContext2D & { filter?: string }).filter = `blur(${Math.max(6, Math.round(titleFontSize * 0.11))}px)`;
      }
      hCtx.drawImage(core, 0, 0);
      if ('filter' in hCtx) {
        (hCtx as CanvasRenderingContext2D & { filter?: string }).filter = 'none';
      }
      glowMaskCanvas = halo;

      // 3. Sample both masks on the character grid
      const coreData = cCtx.getImageData(0, 0, cssW, cssH).data;
      const haloData = hCtx.getImageData(0, 0, cssW, cssH).data;

      const nextCells: GlyphCell[] = [];
      const cols = Math.floor(cssW / cellStep);
      const rows = Math.floor(cssH / cellStep);
      const offsetX = Math.floor((cssW - cols * cellStep) / 2);
      const offsetY = Math.floor((cssH - rows * cellStep) / 2);

      const getAlpha = (data: Uint8ClampedArray, px: number, py: number) => {
        if (px < 0 || py < 0 || px >= cssW || py >= cssH) return 0;
        return data[(py * cssW + px) * 4 + 3] / 255;
      };

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = offsetX + c * cellStep + Math.floor(cellStep / 2);
          const cy = offsetY + r * cellStep + Math.floor(cellStep / 2);

          // 3x3 average for clean anti-aliased letterform coverage
          const aCenter = getAlpha(coreData, cx, cy);
          const aL = getAlpha(coreData, cx - cellStep, cy);
          const aR = getAlpha(coreData, cx + cellStep, cy);
          const aU = getAlpha(coreData, cx, cy - cellStep);
          const aD = getAlpha(coreData, cx, cy + cellStep);
          const alpha = Math.min(1, aCenter * 0.68 + (aL + aR + aU + aD) * 0.08);
          const haloVal = getAlpha(haloData, cx, cy);

          // Keep core glyphs + subtle nearby halo dust cells
          if (alpha > 0.06 || haloVal > 0.09) {
            const minNeighbor = Math.min(aL, aR, aU, aD);
            const isEdge = alpha > 0.08 && minNeighbor < 0.35;
            nextCells.push({
              x: cx,
              y: cy,
              col: c,
              row: r,
              alpha,
              halo: haloVal,
              seed: hash2d(c * 1.13, r * 1.71),
              edge: isEdge,
            });
          }
        }
      }

      cells = nextCells;
    };

    const drawFrame = (nowMs: number) => {
      if (disposed || !maskCanvas || !glowMaskCanvas) return;

      const t = prefersReducedMotion ? 1.2 : nowMs * 0.001;
      const dark = isDarkRef.current;

      // Smooth pointer hover intensity
      const ptr = pointerRef.current;
      const targetStrength = ptr.active ? 1 : 0;
      ptr.strength += (targetStrength - ptr.strength) * 0.09;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      // Subtle atmospheric backing glow for crisp contrast on bright or busy wallpapers
      ctx.save();
      ctx.globalAlpha = dark ? 0.16 : 0.24;
      ctx.shadowColor = dark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = dark ? 18 : 22;
      ctx.drawImage(glowMaskCanvas, 0, 0);
      ctx.restore();

      // Faint ghost of original Special Elite letterform so title stays effortlessly legible
      ctx.save();
      ctx.globalAlpha = dark ? 0.13 : 0.18;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 10;
      ctx.drawImage(maskCanvas, 0, 0);
      ctx.restore();

      // Dynamic ASCII glyph pass
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${glyphFontSize}px "Courier Prime", "SFMono-Regular", ui-monospace, Menlo, Monaco, Consolas, monospace`;

      const scanCenter = ((t * 0.22) % 1.6) - 0.3; // periodic soft shimmer sweep left->right
      const maxRampIdx = ASCII_RAMP.length - 1;
      const glitchPhase = Math.floor(t * 7);
      const rippleRadius = Math.max(84, titleFontSize * 1.15);

      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const normX = cell.x / cssW;
        const normY = cell.y / cssH;

        // Traveling diagonal shimmer wave
        const wave =
          Math.sin(normX * 7.2 - t * 1.65 + normY * 2.4) * 0.5 + 0.5;
        const sweepDist = Math.abs(normX - scanCenter);
        const sweep = Math.max(0, 1 - sweepDist / 0.16);
        const sweepBoost = sweep * sweep * 0.52;

        // Slow organic flicker per cell
        const tick = Math.floor(t * (2.4 + cell.seed * 3.8) + cell.seed * 40);
        const flicker = hash2d(cell.col + tick * 0.37, cell.row + tick * 0.61);

        // Pointer proximity ripple
        let ptrBoost = 0;
        let jitterX = 0;
        let jitterY = 0;
        if (ptr.strength > 0.01) {
          const dx = cell.x - ptr.x;
          const dy = cell.y - ptr.y;
          const dist = Math.hypot(dx, dy);
          if (dist < rippleRadius) {
            const p = (1 - dist / rippleRadius) * ptr.strength;
            ptrBoost = p * 0.72;
            const waveOffset = Math.sin(dist * 0.12 - t * 10) * p * 3.2;
            const inv = dist > 1 ? 1 / dist : 0;
            jitterX = dx * inv * waveOffset;
            jitterY = dy * inv * waveOffset;
          }
        }

        const isCore = cell.alpha > 0.08;

        if (!isCore) {
          // Sparse ambient ASCII halo particles floating around the edges
          const dustThreshold = 0.72 - sweepBoost * 0.42 - ptrBoost * 0.45;
          if (cell.halo < 0.16 || flicker < dustThreshold) continue;

          const dustAlpha = Math.min(0.68, (cell.halo * 0.52 + sweepBoost * 0.38 + ptrBoost * 0.5) * (dark ? 0.9 : 1));
          const dustChar =
            ptrBoost > 0.25 || sweepBoost > 0.28
              ? CREST_CHARS[(tick + i) % CREST_CHARS.length]
              : flicker > 0.88
                ? '+'
                : flicker > 0.8
                  ? ':'
                  : '.';

          ctx.fillStyle =
            ptrBoost > 0.28
              ? `rgba(186, 224, 255, ${dustAlpha.toFixed(3)})`
              : `rgba(255, 255, 255, ${dustAlpha.toFixed(3)})`;
          ctx.fillText(dustChar, cell.x + jitterX, cell.y + jitterY);
          continue;
        }

        // Core letterform cell: map combined density + shimmer wave -> ASCII glyph
        let intensity =
          cell.alpha * (0.64 + wave * 0.26) +
          (flicker - 0.5) * 0.22 +
          sweepBoost * 0.42 +
          ptrBoost * 0.38;
        if (cell.edge) {
          intensity += 0.08;
        }
        intensity = Math.max(0.08, Math.min(1, intensity));

        // Rare subtle character shift on crest/flicker so text feels alive without losing sharpness
        let ch: string;
        if (ptrBoost > 0.32 && flicker > 0.55) {
          ch = CREST_CHARS[(glitchPhase + cell.col * 3 + cell.row) % CREST_CHARS.length];
        } else if (sweepBoost > 0.32 && flicker > 0.62) {
          ch = CREST_CHARS[(tick + cell.col) % 5];
        } else {
          const idx = Math.max(1, Math.min(maxRampIdx, Math.round(intensity * maxRampIdx)));
          ch = ASCII_RAMP[idx];
        }

        const drawAlpha = Math.min(
          1,
          0.42 + cell.alpha * 0.46 + wave * 0.1 + sweepBoost * 0.26 + ptrBoost * 0.22
        );

        // Subtle crisp glow on wave crest / pointer hover
        if (sweepBoost > 0.2 || ptrBoost > 0.24) {
          ctx.shadowColor =
            ptrBoost > 0.24
              ? 'rgba(130, 200, 255, 0.85)'
              : 'rgba(255, 255, 255, 0.72)';
          ctx.shadowBlur = 6 + ptrBoost * 8;
          ctx.fillStyle =
            ptrBoost > 0.3
              ? `rgba(220, 240, 255, ${drawAlpha.toFixed(3)})`
              : `rgba(255, 255, 255, ${drawAlpha.toFixed(3)})`;
        } else {
          ctx.shadowColor = dark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(0, 0, 0, 0.32)';
          ctx.shadowBlur = dark ? 3 : 4;
          ctx.fillStyle = `rgba(255, 255, 255, ${drawAlpha.toFixed(3)})`;
        }

        ctx.fillText(ch, cell.x + jitterX, cell.y + jitterY);
      }

      // Reset shadow state
      ctx.shadowBlur = 0;

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const start = () => {
      rebuildMask();
      if (disposed) return;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(drawFrame);
    };

    start();

    // Re-sample once Special Elite finishes loading so letterforms use the exact display font
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!disposed) {
          rebuildMask();
          if (prefersReducedMotion) {
            drawFrame(1200);
          }
        }
      });
    }

    const ro = new ResizeObserver(() => {
      rebuildMask();
      if (prefersReducedMotion) {
        drawFrame(1200);
      }
    });
    ro.observe(container);

    return () => {
      disposed = true;
      ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [text, active]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerRef.current.x = e.clientX - rect.left;
    pointerRef.current.y = e.clientY - rect.top;
    pointerRef.current.active = true;
  };

  const handlePointerLeave = () => {
    pointerRef.current.active = false;
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative w-full max-w-[760px] mx-auto flex items-center justify-center cursor-default ${className}`}
    >
      <h1 className="sr-only">{text}</h1>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block select-none pointer-events-none"
      />
    </div>
  );
};

export default AsciiTitleCanvas;
