// Shared gradient specification & unique recognition code codec (PG-...)
// Links "CSS 渐变生成器" and "年度拼图编辑器" bidirectionally with compact, readable codes.

export type SharedGradientType = 'linear' | 'radial' | 'conic';

export interface SharedColorStop {
  id: string;
  color: string; // #RRGGBB
  offset: number; // 0..100
}

export interface SharedGradientSpec {
  type: SharedGradientType;
  angle: number; // 0..360
  stops: SharedColorStop[];
}

export const LATEST_GRADIENT_CODE_KEY = 'polatools:latestGradientCode';

const TYPE_TO_CHAR: Record<SharedGradientType, string> = {
  linear: 'L',
  radial: 'R',
  conic: 'C',
};

const CHAR_TO_TYPE: Record<string, SharedGradientType> = {
  L: 'linear',
  R: 'radial',
  C: 'conic',
};

export function normalizeHex(input: string, fallback = '#ffffff'): string {
  const s = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(s)) return `#${s.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`.toLowerCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHex(hex, '#808080').slice(1);
  return [
    parseInt(norm.slice(0, 2), 16),
    parseInt(norm.slice(2, 4), 16),
    parseInt(norm.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    clamp(r).toString(16).padStart(2, '0') +
    clamp(g).toString(16).padStart(2, '0') +
    clamp(b).toString(16).padStart(2, '0')
  );
}

export function hslToHex(hDeg: number, sPct: number, lPct: number): string {
  const h = ((hDeg % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const [ri, gi, bi] = hexToRgb(hex);
  const r = ri / 255;
  const g = gi / 255;
  const b = bi / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d > 1e-6) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h: (h + 360) % 360, s: s * 100, l: l * 100 };
}

/**
 * Encode a gradient spec into a compact deterministic unique recognition code:
 * e.g. PG-L135-8EC5FC00-E0C3FC64
 */
export function encodeGradientCode(spec: SharedGradientSpec): string {
  const typeChar = TYPE_TO_CHAR[spec.type] || 'L';
  const ang = Math.max(0, Math.min(360, Math.round(spec.angle)));
  const sorted = [...spec.stops]
    .sort((a, b) => a.offset - b.offset)
    .slice(0, 8);
  const stopsPart = sorted
    .map((s) => {
      const hex6 = normalizeHex(s.color).slice(1).toUpperCase();
      const offHex = Math.max(0, Math.min(100, Math.round(s.offset)))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
      return `${hex6}${offHex}`;
    })
    .join('-');
  return `PG-${typeChar}${ang}-${stopsPart}`;
}

/**
 * Parse a PG-... gradient unique code back into a validated SharedGradientSpec.
 * Returns null if the string is invalid.
 */
export function decodeGradientCode(raw: string): SharedGradientSpec | null {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned.startsWith('PG-')) return null;
  const parts = cleaned.split('-');
  if (parts.length < 4) return null; // PG, [L|R|C]<angle>, stop1, stop2, ...

  const meta = parts[1];
  const type = CHAR_TO_TYPE[meta[0]];
  if (!type) return null;
  const angle = Number(meta.slice(1));
  if (!Number.isFinite(angle) || angle < 0 || angle > 360) return null;

  const stops: SharedColorStop[] = [];
  for (let i = 2; i < parts.length && stops.length < 8; i++) {
    const token = parts[i];
    if (!/^[0-9A-F]{8}$/.test(token)) return null;
    const color = `#${token.slice(0, 6).toLowerCase()}`;
    const offset = parseInt(token.slice(6, 8), 16);
    if (offset < 0 || offset > 100) return null;
    stops.push({
      id: `cs_${i}_${token.slice(0, 4).toLowerCase()}`,
      color,
      offset,
    });
  }

  if (stops.length < 2) return null;
  stops.sort((a, b) => a.offset - b.offset);
  return { type, angle: Math.round(angle), stops };
}

export function buildCssFromSpec(spec: SharedGradientSpec): string {
  const sorted = [...spec.stops].sort((a, b) => a.offset - b.offset);
  const stopStr = sorted.map((s) => `${normalizeHex(s.color)} ${Math.round(s.offset)}%`).join(', ');
  if (spec.type === 'radial') return `radial-gradient(circle, ${stopStr})`;
  if (spec.type === 'conic') return `conic-gradient(from ${Math.round(spec.angle)}deg, ${stopStr})`;
  return `linear-gradient(${Math.round(spec.angle)}deg, ${stopStr})`;
}
