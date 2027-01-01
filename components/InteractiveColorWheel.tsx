import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Pencil, Move } from 'lucide-react';
import { SharedColorStop, hexToHsl, hslToHex } from '../utils/gradientCodeCodec';
import { flatSliderClass, flatSecondaryBtnClass } from '../utils/glassTheme';

export type WheelHarmonyId =
  | 'analogous'
  | 'complementary'
  | 'split'
  | 'triadic'
  | 'tetradic'
  | 'mono';

export const WHEEL_HARMONIES: ReadonlyArray<{ id: WheelHarmonyId; label: string }> = [
  { id: 'analogous', label: '类似色' },
  { id: 'complementary', label: '互补色' },
  { id: 'split', label: '分裂互补' },
  { id: 'triadic', label: '三角色' },
  { id: 'tetradic', label: '四角色' },
  { id: 'mono', label: '单色系' },
];

export function generateHarmonyStops(
  baseHue: number,
  saturation: number,
  lightness: number,
  harmony: WheelHarmonyId
): SharedColorStop[] {
  const mk = (id: string, h: number, s: number, l: number, offset: number): SharedColorStop => ({
    id,
    color: hslToHex(h, Math.max(8, Math.min(100, s)), Math.max(8, Math.min(92, l))),
    offset,
  });

  switch (harmony) {
    case 'analogous':
      return [
        mk('h1', baseHue - 35, saturation, lightness + 8, 0),
        mk('h2', baseHue, saturation, lightness, 50),
        mk('h3', baseHue + 35, saturation, lightness - 8, 100),
      ];
    case 'complementary':
      return [
        mk('h1', baseHue, saturation, lightness + 4, 0),
        mk('h2', baseHue + 180, saturation, lightness - 4, 100),
      ];
    case 'split':
      return [
        mk('h1', baseHue, saturation, lightness, 0),
        mk('h2', baseHue + 150, saturation, lightness + 6, 52),
        mk('h3', baseHue + 210, saturation, lightness - 4, 100),
      ];
    case 'triadic':
      return [
        mk('h1', baseHue, saturation, lightness + 4, 0),
        mk('h2', baseHue + 120, saturation, lightness, 50),
        mk('h3', baseHue + 240, saturation, lightness - 4, 100),
      ];
    case 'tetradic':
      return [
        mk('h1', baseHue, saturation, lightness + 6, 0),
        mk('h2', baseHue + 90, saturation, lightness + 2, 33),
        mk('h3', baseHue + 180, saturation, lightness - 2, 67),
        mk('h4', baseHue + 270, saturation, lightness - 6, 100),
      ];
    case 'mono':
    default:
      return [
        mk('h1', baseHue, Math.max(12, saturation - 22), Math.min(90, lightness + 28), 0),
        mk('h2', baseHue, saturation, lightness, 50),
        mk('h3', baseHue, Math.min(100, saturation + 12), Math.max(14, lightness - 26), 100),
      ];
  }
}

interface InteractiveColorWheelProps {
  stops: SharedColorStop[];
  onChangeStops: (stops: SharedColorStop[]) => void;
  isDark: boolean;
}

const WHEEL_SIZE = 200;
const WHEEL_RADIUS = WHEEL_SIZE / 2 - 4;

export const InteractiveColorWheel: React.FC<InteractiveColorWheelProps> = ({
  stops,
  onChangeStops,
  isDark,
}) => {
  const wheelCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'drag' | 'draw'>('drag');
  const [activeStopId, setActiveStopId] = useState<string | null>(stops[0]?.id ?? null);
  const [lightness, setLightness] = useState<number>(() => {
    const first = stops[0]?.color ? hexToHsl(stops[0].color) : { h: 200, s: 75, l: 60 };
    return Math.round(first.l);
  });
  const [drawnPath, setDrawnPath] = useState<Array<{ x: number; y: number }>>([]);
  const drawnPathRef = useRef<Array<{ x: number; y: number }>>([]);
  const draggingIdRef = useRef<string | null>(null);
  const drawingRef = useRef(false);

  const selectedStop = stops.find((s) => s.id === activeStopId) ?? stops[0] ?? null;
  const selectedHsl = selectedStop ? hexToHsl(selectedStop.color) : { h: 0, s: 80, l: 55 };

  // Keep wheel lightness synced softly when user selects a different stop
  const selectStop = useCallback((stop: SharedColorStop) => {
    setActiveStopId(stop.id);
    setLightness(Math.round(hexToHsl(stop.color).l));
  }, []);

  // Draw crisp HSL disk onto canvas
  useEffect(() => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    canvas.width = WHEEL_SIZE;
    canvas.height = WHEEL_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imgData = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE);
    const data = imgData.data;
    const cx = WHEEL_SIZE / 2;
    const cy = WHEEL_SIZE / 2;
    const lNorm = Math.max(0.08, Math.min(0.92, lightness / 100));

    for (let y = 0; y < WHEEL_SIZE; y++) {
      for (let x = 0; x < WHEEL_SIZE; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > WHEEL_RADIUS + 1) continue;
        const alpha = dist <= WHEEL_RADIUS ? 255 : Math.max(0, Math.round((1 - (dist - WHEEL_RADIUS)) * 255));
        const sat = Math.min(1, dist / WHEEL_RADIUS);
        const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;

        // Fast inline HSL -> RGB
        const c = (1 - Math.abs(2 * lNorm - 1)) * sat;
        const hPrime = hue / 60;
        const xVal = c * (1 - Math.abs((hPrime % 2) - 1));
        const m = lNorm - c / 2;
        let r = 0;
        let g = 0;
        let b = 0;
        if (hPrime < 1) [r, g, b] = [c, xVal, 0];
        else if (hPrime < 2) [r, g, b] = [xVal, c, 0];
        else if (hPrime < 3) [r, g, b] = [0, c, xVal];
        else if (hPrime < 4) [r, g, b] = [0, xVal, c];
        else if (hPrime < 5) [r, g, b] = [xVal, 0, c];
        else [r, g, b] = [c, 0, xVal];

        const o = (y * WHEEL_SIZE + x) * 4;
        data[o] = Math.round((r + m) * 255);
        data[o + 1] = Math.round((g + m) * 255);
        data[o + 2] = Math.round((b + m) * 255);
        data[o + 3] = alpha;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }, [lightness]);

  const pointerToWheel = useCallback((clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const scaleX = WHEEL_SIZE / Math.max(1, rect.width);
    const scaleY = WHEEL_SIZE / Math.max(1, rect.height);
    const rawX = (clientX - rect.left) * scaleX;
    const rawY = (clientY - rect.top) * scaleY;
    const cx = WHEEL_SIZE / 2;
    const cy = WHEEL_SIZE / 2;
    let dx = rawX - cx;
    let dy = rawY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > WHEEL_RADIUS) {
      dx = (dx / dist) * WHEEL_RADIUS;
      dy = (dy / dist) * WHEEL_RADIUS;
    }
    const clampedDist = Math.min(WHEEL_RADIUS, dist);
    const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const sat = (clampedDist / WHEEL_RADIUS) * 100;
    return { x: cx + dx, y: cy + dy, hue, sat };
  }, []);

  const stopToCoords = (stop: SharedColorStop) => {
    const { h, s } = hexToHsl(stop.color);
    const rad = (h * Math.PI) / 180;
    const r = (Math.min(100, Math.max(0, s)) / 100) * WHEEL_RADIUS;
    return {
      x: ((WHEEL_SIZE / 2 + Math.cos(rad) * r) / WHEEL_SIZE) * 100,
      y: ((WHEEL_SIZE / 2 + Math.sin(rad) * r) / WHEEL_SIZE) * 100,
    };
  };

  const applySampledPath = useCallback(
    (path: Array<{ x: number; y: number }>) => {
      if (path.length < 3) return;
      const count = Math.min(5, Math.max(2, path.length > 26 ? 5 : path.length > 14 ? 4 : 3));
      const cx = WHEEL_SIZE / 2;
      const cy = WHEEL_SIZE / 2;
      const next: SharedColorStop[] = [];
      for (let i = 0; i < count; i++) {
        const idx = Math.round((i / (count - 1)) * (path.length - 1));
        const pt = path[idx];
        const dx = pt.x - cx;
        const dy = pt.y - cy;
        const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const sat = Math.min(100, (Math.hypot(dx, dy) / WHEEL_RADIUS) * 100);
        const offset = Math.round((i / (count - 1)) * 100);
        next.push({
          id: `dw_${Date.now().toString(36)}_${i}`,
          color: hslToHex(hue, sat, lightness),
          offset,
        });
      }
      onChangeStops(next);
      setActiveStopId(next[0].id);
    },
    [lightness, onChangeStops]
  );

  const handlePointerDown = (e: React.PointerEvent) => {
    const pt = pointerToWheel(e.clientX, e.clientY);
    if (!pt) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    if (mode === 'draw') {
      drawingRef.current = true;
      drawnPathRef.current = [{ x: pt.x, y: pt.y }];
      setDrawnPath(drawnPathRef.current);
      return;
    }

    // Drag nearest stop handle, or jump selected stop if clicking blank spot
    let nearest: SharedColorStop | null = null;
    let bestDist = Infinity;
    for (const s of stops) {
      const c = stopToCoords(s);
      const sx = (c.x / 100) * WHEEL_SIZE;
      const sy = (c.y / 100) * WHEEL_SIZE;
      const d = Math.hypot(pt.x - sx, pt.y - sy);
      if (d < bestDist) {
        bestDist = d;
        nearest = s;
      }
    }
    const target = bestDist <= 26 && nearest ? nearest : selectedStop;
    if (!target) return;
    draggingIdRef.current = target.id;
    selectStop(target);
    const updatedColor = hslToHex(pt.hue, pt.sat, Math.round(hexToHsl(target.color).l));
    onChangeStops(stops.map((s) => (s.id === target.id ? { ...s, color: updatedColor } : s)));
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!drawingRef.current && !draggingIdRef.current) return;
    const pt = pointerToWheel(e.clientX, e.clientY);
    if (!pt) return;

    if (drawingRef.current) {
      const prev = drawnPathRef.current;
      const last = prev[prev.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 3) {
        const next = [...prev, { x: pt.x, y: pt.y }];
        drawnPathRef.current = next;
        setDrawnPath(next);
      }
      return;
    }

    const id = draggingIdRef.current;
    if (id) {
      const target = stops.find((s) => s.id === id);
      const targetL = target ? hexToHsl(target.color).l : lightness;
      const newHex = hslToHex(pt.hue, pt.sat, targetL);
      onChangeStops(stops.map((s) => (s.id === id ? { ...s, color: newHex } : s)));
    }
  };

  const handlePointerUp = () => {
    if (drawingRef.current) {
      drawingRef.current = false;
      const path = drawnPathRef.current;
      applySampledPath(path);
      drawnPathRef.current = [];
      setTimeout(() => setDrawnPath([]), 220);
    }
    draggingIdRef.current = null;
  };

  const handleLightnessChange = (val: number) => {
    setLightness(val);
    if (selectedStop) {
      const { h, s } = hexToHsl(selectedStop.color);
      onChangeStops(
        stops.map((st) => (st.id === selectedStop.id ? { ...st, color: hslToHex(h, s, val) } : st))
      );
    }
  };

  const handleSaturationChange = (val: number) => {
    if (!selectedStop) return;
    const { h, l } = hexToHsl(selectedStop.color);
    onChangeStops(
      stops.map((st) => (st.id === selectedStop.id ? { ...st, color: hslToHex(h, val, l) } : st))
    );
  };

  const handleHarmony = (id: WheelHarmonyId) => {
    const next = generateHarmonyStops(selectedHsl.h, Math.max(45, selectedHsl.s), lightness, id);
    onChangeStops(next);
    setActiveStopId(next[0].id);
  };

  const secondaryBtn = flatSecondaryBtnClass(isDark);
  const sliderCls = flatSliderClass(isDark);
  const textMuted = isDark ? 'text-white/50' : 'text-[#6c6c75]';
  const textMain = isDark ? 'text-white/85' : 'text-[#141416]';

  // Polyline string for freehand stroke preview
  const pathPoints = drawnPath
    .map((p) => `${(p.x / WHEEL_SIZE) * 100},${(p.y / WHEEL_SIZE) * 100}`)
    .join(' ');

  return (
    <div className="space-y-3">
      {/* Mode switch: drag points vs freehand draw arc */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMode('drag')}
          className={`flex-1 h-7 rounded-[7px] text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
            mode === 'drag'
              ? isDark
                ? 'bg-[#f4f4f5] text-[#141416]'
                : 'bg-[#141416] text-white'
              : secondaryBtn
          }`}
        >
          <Move size={11} />
          <span>拖动色标</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('draw')}
          className={`flex-1 h-7 rounded-[7px] text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
            mode === 'draw'
              ? isDark
                ? 'bg-[#f4f4f5] text-[#141416]'
                : 'bg-[#141416] text-white'
              : secondaryBtn
          }`}
        >
          <Pencil size={11} />
          <span>划圈取色段</span>
        </button>
      </div>

      {/* Circular interactive wheel */}
      <div className="flex justify-center py-0.5">
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative w-[176px] h-[176px] rounded-full select-none touch-none ${
            mode === 'draw' ? 'cursor-crosshair' : 'cursor-pointer'
          } ${isDark ? 'shadow-[0_0_0_1px_rgba(255,255,255,0.16)]' : 'shadow-[0_0_0_1px_rgba(0,0,0,0.10)]'}`}
        >
          <canvas ref={wheelCanvasRef} className="w-full h-full rounded-full block pointer-events-none" />

          {/* Connecting line between sorted stops for visual clarity */}
          <svg
            viewBox="0 0 100 100"
            className="pointer-events-none absolute inset-0 w-full h-full"
          >
            {stops.length >= 2 && (
              <polyline
                fill="none"
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="0.7"
                strokeDasharray="1.8 1.4"
                points={[...stops]
                  .sort((a, b) => a.offset - b.offset)
                  .map((s) => {
                    const c = stopToCoords(s);
                    return `${c.x},${c.y}`;
                  })
                  .join(' ')}
              />
            )}
            {drawnPath.length >= 2 && (
              <polyline
                fill="none"
                stroke="#ffffff"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pathPoints}
              />
            )}
          </svg>

          {/* Draggable stop pins */}
          {stops.map((s, idx) => {
            const c = stopToCoords(s);
            const isSel = selectedStop?.id === s.id;
            return (
              <div
                key={s.id}
                style={{
                  left: `${c.x}%`,
                  top: `${c.y}%`,
                  backgroundColor: s.color,
                }}
                className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center text-[8px] font-bold font-mono text-white transition-transform ${
                  isSel
                    ? 'w-5 h-5 border-2 border-white shadow-[0_2px_8px_rgba(0,0,0,0.45)] scale-110 z-20'
                    : 'w-4 h-4 border border-white/85 shadow-sm z-10'
                }`}
              >
                <span className="drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">{idx + 1}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Lightness & Saturation sliders */}
      <div className="space-y-2">
        <div className="space-y-1">
          <div className="flex justify-between text-[10px]">
            <span className={textMuted}>色轮亮度</span>
            <span className={`font-mono ${textMain}`}>{lightness}%</span>
          </div>
          <input
            type="range"
            min={12}
            max={90}
            value={lightness}
            onChange={(e) => handleLightnessChange(Number(e.target.value))}
            className={sliderCls}
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[10px]">
            <span className={textMuted}>当前色标饱和度</span>
            <span className={`font-mono ${textMain}`}>{Math.round(selectedHsl.s)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(selectedHsl.s)}
            onChange={(e) => handleSaturationChange(Number(e.target.value))}
            className={sliderCls}
          />
        </div>
      </div>

      {/* Common Color Wheel Harmony Presets */}
      <div className="space-y-1.5">
        <span className={`text-[10px] ${textMuted}`}>常用色轮搭配</span>
        <div className="grid grid-cols-3 gap-1.5">
          {WHEEL_HARMONIES.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => handleHarmony(h.id)}
              className={`h-7 rounded-[7px] text-[10px] font-medium ${secondaryBtn}`}
            >
              {h.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
