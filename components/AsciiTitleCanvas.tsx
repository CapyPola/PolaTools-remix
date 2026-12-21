import React, { useEffect, useRef } from 'react';

interface AsciiTitleCanvasProps {
  text: string;
  active: boolean;
  isDark: boolean;
  className?: string;
}

const ASCII_RAMP = ' .:-=+*#%@';
const CREST_CHARS = ['*', '+', '=', ':', '#', '%', '·', '×'];
// Authentic terminal/block glyph pool used during hover decode & glitch shifts
const SCRAMBLE_CHARS = ['#', '%', '@', '=', '+', '*', '/', '\\', '|', '0', '1', ':', '░', '▒', '▓', '[', ']', '<', '>'];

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
  heat: number; // 0..1 decaying hover decode energy
}

/**
 * Purely decorative dynamic ASCII title rendered on canvas.
 * Pure ASCII glyphs only (no underlying semi-transparent text silhouette),
 * featuring a gentle shimmer wave and an ASCII matrix-decode + horizontal
 * scanline-glitch hover effect.
 */
const AsciiTitleCanvas: React.FC<AsciiTitleCanvasProps> = ({
  text,
  active,
  isDark,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: -9999,
    y: -9999,
    active: false,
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
    let lastTimeMs = 0;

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

      // 1. Sample crisp display typography offscreen (never drawn as a visible layer)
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

      // 2. Sample blurred halo offscreen solely to place sparse floating ASCII dust cells
      const halo = document.createElement('canvas');
      halo.width = cssW;
      halo.height = cssH;
      const hCtx = halo.getContext('2d');
      if (!hCtx) return;
      hCtx.clearRect(0, 0, cssW, cssH);
      const hFilterCtx = hCtx as CanvasRenderingContext2D & { filter?: string };
      if (typeof hFilterCtx.filter === 'string') {
        hFilterCtx.filter = `blur(${Math.max(6, Math.round(titleFontSize * 0.11))}px)`;
      }
      hCtx.drawImage(core, 0, 0);
      if (typeof hFilterCtx.filter === 'string') {
        hFilterCtx.filter = 'none';
      }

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

          const aCenter = getAlpha(coreData, cx, cy);
          const aL = getAlpha(coreData, cx - cellStep, cy);
          const aR = getAlpha(coreData, cx + cellStep, cy);
          const aU = getAlpha(coreData, cx, cy - cellStep);
          const aD = getAlpha(coreData, cx, cy + cellStep);
          const alpha = Math.min(1, aCenter * 0.72 + (aL + aR + aU + aD) * 0.07);
          const haloVal = getAlpha(haloData, cx, cy);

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
              heat: 0,
            });
          }
        }
      }

      cells = nextCells;
    };

    const drawFrame = (nowMs: number) => {
      if (disposed) return;

      const dt = lastTimeMs ? Math.min(0.05, (nowMs - lastTimeMs) / 1000) : 0.016;
      lastTimeMs = nowMs;

      const t = prefersReducedMotion ? 1.2 : nowMs * 0.001;
      const dark = isDarkRef.current;
      const ptr = pointerRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      // Pure ASCII glyph layer only — no underlying semi-transparent text
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${glyphFontSize}px "IBM Plex Mono", "Courier Prime", "SFMono-Regular", ui-monospace, Menlo, Monaco, Consolas, monospace`;

      const scanCenter = ((t * 0.22) % 1.6) - 0.3;
      const maxRampIdx = ASCII_RAMP.length - 1;
      const decodeTick = Math.floor(t * 16);
      const glitchBandTick = Math.floor(t * 10);
      const hoverRadiusX = Math.max(66, titleFontSize * 0.62);
      const hoverRadiusY = Math.max(54, titleFontSize * 0.56);

      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];

        // Update decaying hover energy per cell for smooth terminal decode trail
        let targetHeat = 0;
        if (ptr.active) {
          const dx = Math.abs(cell.x - ptr.x);
          const dy = Math.abs(cell.y - ptr.y);
          if (dx < hoverRadiusX && dy < hoverRadiusY) {
            const nx = 1 - dx / hoverRadiusX;
            const ny = 1 - dy / hoverRadiusY;
            targetHeat = Math.min(1, Math.pow(nx, 0.7) * Math.pow(ny, 0.7) * 1.15);
          }
        }
        if (targetHeat > cell.heat) {
          cell.heat = Math.min(1, cell.heat + (targetHeat - cell.heat) * Math.min(1, dt * 18));
        } else if (cell.heat > 0) {
          cell.heat = Math.max(0, cell.heat - dt * (1.8 + cell.seed * 1.4));
        }

        const heat = cell.heat;
        const normX = cell.x / cssW;
        const normY = cell.y / cssH;

        // Traveling diagonal shimmer wave
        const wave = Math.sin(normX * 7.2 - t * 1.65 + normY * 2.4) * 0.5 + 0.5;
        const sweepDist = Math.abs(normX - scanCenter);
        const sweep = Math.max(0, 1 - sweepDist / 0.16);
        const sweepBoost = sweep * sweep * 0.52;

        // Slow organic cell tick
        const tick = Math.floor(t * (2.2 + cell.seed * 3.4) + cell.seed * 40);
        const flicker = hash2d(cell.col + tick * 0.37, cell.row + tick * 0.61);

        // Quantized horizontal scanline glitch offset triggered strictly by hover decode energy
        let shiftX = 0;
        if (heat > 0.22) {
          const band = Math.floor(cell.row / 2);
          const bandRand = hash2d(band * 2.31, glitchBandTick * 1.17);
          if (bandRand > 0.68) {
            shiftX = (bandRand > 0.84 ? 1 : -1) * Math.round(cellStep * (heat > 0.62 ? 0.9 : 0.5));
          }
        }

        const isCore = cell.alpha > 0.08;

        if (!isCore) {
          // Sparse ambient ASCII halo particles (intensify slightly as scramble sparks during hover)
          const dustThreshold = 0.74 - sweepBoost * 0.42 - heat * 0.46;
          if (cell.halo < 0.15 || flicker < dustThreshold) continue;

          const dustAlpha = Math.min(
            0.78,
            (cell.halo * 0.48 + sweepBoost * 0.34 + heat * 0.58) * (dark ? 0.95 : 1)
          );
          let dustChar: string;
          if (heat > 0.32) {
            dustChar = SCRAMBLE_CHARS[(decodeTick + cell.col * 5 + cell.row * 3) % SCRAMBLE_CHARS.length];
          } else if (sweepBoost > 0.28) {
            dustChar = CREST_CHARS[(tick + i) % CREST_CHARS.length];
          } else {
            dustChar = flicker > 0.88 ? '+' : flicker > 0.8 ? ':' : '.';
          }

          ctx.shadowColor = heat > 0.3 ? 'rgba(120, 210, 255, 0.75)' : 'rgba(0, 0, 0, 0.35)';
          ctx.shadowBlur = heat > 0.3 ? 6 : 3;
          ctx.fillStyle =
            heat > 0.34
              ? `rgba(190, 232, 255, ${dustAlpha.toFixed(3)})`
              : `rgba(255, 255, 255, ${dustAlpha.toFixed(3)})`;
          ctx.fillText(dustChar, cell.x + shiftX, cell.y);
          continue;
        }

        // Core letterform cell
        let intensity =
          cell.alpha * (0.68 + wave * 0.24) +
          (flicker - 0.5) * 0.2 +
          sweepBoost * 0.42 +
          heat * 0.36;
        if (cell.edge) {
          intensity += 0.1;
        }
        intensity = Math.max(0.14, Math.min(1, intensity));

        let ch: string;
        if (heat > 0.18) {
          // Matrix / terminal decode scramble while hovered, gradually locking back to ramp as heat decays
          const scrambleChance = Math.min(0.95, heat * 1.15);
          const sr = hash2d(cell.col * 1.7 + decodeTick * 0.73, cell.row * 1.9 + decodeTick * 0.41);
          if (sr < scrambleChance) {
            if (heat > 0.78 && sr > 0.62) {
              // Crisp block highlight flash near cursor core
              ch = sr > 0.82 ? '▓' : '▒';
            } else {
              ch = SCRAMBLE_CHARS[(decodeTick + Math.floor(cell.seed * 19) + cell.col * 3 + cell.row) % SCRAMBLE_CHARS.length];
            }
          } else {
            const idx = Math.max(1, Math.min(maxRampIdx, Math.round(intensity * maxRampIdx)));
            ch = ASCII_RAMP[idx];
          }
        } else if (sweepBoost > 0.32 && flicker > 0.62) {
          ch = CREST_CHARS[(tick + cell.col) % 5];
        } else {
          const idx = Math.max(1, Math.min(maxRampIdx, Math.round(intensity * maxRampIdx)));
          ch = ASCII_RAMP[idx];
        }

        const drawAlpha = Math.min(
          1,
          0.56 + cell.alpha * 0.38 + wave * 0.08 + sweepBoost * 0.22 + heat * 0.25
        );

        if (heat > 0.26) {
          ctx.shadowColor = 'rgba(130, 210, 255, 0.82)';
          ctx.shadowBlur = 5 + heat * 7;
          ctx.fillStyle =
            heat > 0.56
              ? `rgba(218, 244, 255, ${drawAlpha.toFixed(3)})`
              : `rgba(240, 250, 255, ${drawAlpha.toFixed(3)})`;
        } else if (sweepBoost > 0.2) {
          ctx.shadowColor = 'rgba(255, 255, 255, 0.65)';
          ctx.shadowBlur = 6;
          ctx.fillStyle = `rgba(255, 255, 255, ${drawAlpha.toFixed(3)})`;
        } else {
          ctx.shadowColor = dark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(0, 0, 0, 0.5)';
          ctx.shadowBlur = dark ? 4 : 5;
          ctx.fillStyle = `rgba(255, 255, 255, ${drawAlpha.toFixed(3)})`;
        }

        ctx.fillText(ch, cell.x + shiftX, cell.y);
      }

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
