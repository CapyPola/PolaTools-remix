import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  useFloating,
  autoUpdate,
  offset,
  flip,
  shift,
  useClick,
  useDismiss,
  useRole,
  useInteractions,
  useTransitionStatus,
  useTransitionStyles,
  FloatingPortal,
} from '@floating-ui/react';
import { Pipette } from 'lucide-react';
import {
  glassDropdownStyle,
  flatInputClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  flatColorSwatchClass,
} from '../utils/glassTheme';

interface GlassColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  isDark: boolean;
  className?: string;
  swatchClassName?: string;
  title?: string;
}

interface HSV {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

interface RGB {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

const normalizeHex = (input: string): string | null => {
  const clean = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const expanded = clean
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  return null;
};

const hexToRgb = (hex: string): RGB => {
  const norm = normalizeHex(hex) || '#000000';
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
};

const rgbToHex = ({ r, g, b }: RGB): string => {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
};

const rgbToHsv = ({ r, g, b }: RGB): HSV => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
};

const hsvToRgb = ({ h, s, v }: HSV): RGB => {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = vn - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) {
    rp = c; gp = x; bp = 0;
  } else if (h < 120) {
    rp = x; gp = c; bp = 0;
  } else if (h < 180) {
    rp = 0; gp = c; bp = x;
  } else if (h < 240) {
    rp = 0; gp = x; bp = c;
  } else if (h < 300) {
    rp = x; gp = 0; bp = c;
  } else {
    rp = c; gp = 0; bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
};

export const GlassColorPicker: React.FC<GlassColorPickerProps> = ({
  value,
  onChange,
  isDark,
  className = '',
  swatchClassName = '',
  title = '选择颜色',
}) => {
  const [open, setOpen] = useState(false);
  const safeHex = normalizeHex(value) || '#FFFFFF';
  const [hsv, setHsv] = useState<HSV>(() => rgbToHsv(hexToRgb(safeHex)));
  const [hexDraft, setHexDraft] = useState<string>(safeHex);
  const lastEmittedRef = useRef<string>(safeHex);

  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);

  const supportsEyeDropper =
    typeof window !== 'undefined' && 'EyeDropper' in window;

  useEffect(() => {
    const incoming = normalizeHex(value);
    if (!incoming) return;
    setHexDraft(incoming);
    if (incoming !== lastEmittedRef.current) {
      lastEmittedRef.current = incoming;
      const nextHsv = rgbToHsv(hexToRgb(incoming));
      setHsv((prev) => ({
        h: nextHsv.s === 0 ? prev.h : nextHsv.h,
        s: nextHsv.s,
        v: nextHsv.v,
      }));
    }
  }, [value]);

  const { refs, floatingStyles, context, placement } = useFloating({
    open,
    onOpenChange: setOpen,
    strategy: 'fixed',
    placement: 'bottom-start',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ padding: 12 }),
      shift({ padding: 12 }),
    ],
  });

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'dialog' });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    click,
    dismiss,
    role,
  ]);

  const opensUp = placement.startsWith('top');
  const { status } = useTransitionStatus(context, {
    duration: { open: 200, close: 150 },
  });
  const { isMounted, styles: transitionStyles } = useTransitionStyles(context, {
    duration: { open: 200, close: 150 },
    initial: {
      opacity: 0,
      clipPath: opensUp
        ? 'inset(18% 0% 0% 0% round 16px)'
        : 'inset(0% 0% 18% 0% round 16px)',
    },
    open: {
      opacity: 1,
      clipPath: 'inset(-2px -2px -2px -2px round 18px)',
    },
    close: {
      opacity: 0,
      clipPath: opensUp
        ? 'inset(16% 0% 0% 0% round 16px)'
        : 'inset(0% 0% 16% 0% round 16px)',
    },
    common: {
      transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
  });

  const commitHsv = useCallback(
    (next: HSV) => {
      setHsv(next);
      const hex = rgbToHex(hsvToRgb(next));
      lastEmittedRef.current = hex;
      setHexDraft(hex);
      onChange(hex);
    },
    [onChange]
  );

  const updateSvFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = svRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      commitHsv({
        ...hsv,
        s: x * 100,
        v: (1 - y) * 100,
      });
    },
    [hsv, commitHsv]
  );

  const updateHueFromPointer = useCallback(
    (clientX: number) => {
      const el = hueRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      commitHsv({
        ...hsv,
        h: Math.round(x * 360) % 360,
      });
    },
    [hsv, commitHsv]
  );

  const handleSvPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleHuePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    updateHueFromPointer(e.clientX);
  };

  const handleHuePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateHueFromPointer(e.clientX);
  };

  const handleEyeDropper = async () => {
    if (!supportsEyeDropper) return;
    try {
      const picker = new (window as any).EyeDropper();
      const res = await picker.open();
      const picked = normalizeHex(res?.sRGBHex || '');
      if (picked) {
        lastEmittedRef.current = picked;
        setHexDraft(picked);
        setHsv(rgbToHsv(hexToRgb(picked)));
        onChange(picked);
      }
    } catch {
      // User cancelled eyedropper
    }
  };

  const currentRgb = hsvToRgb(hsv);
  const handleRgbChange = (channel: keyof RGB, raw: string) => {
    const parsed = parseInt(raw, 10);
    const val = isNaN(parsed) ? 0 : Math.max(0, Math.min(255, parsed));
    const nextRgb = { ...currentRgb, [channel]: val };
    const hex = rgbToHex(nextRgb);
    lastEmittedRef.current = hex;
    setHexDraft(hex);
    const nextHsv = rgbToHsv(nextRgb);
    setHsv((prev) => ({
      h: nextHsv.s === 0 ? prev.h : nextHsv.h,
      s: nextHsv.s,
      v: nextHsv.v,
    }));
    onChange(hex);
  };

  const handleHexInput = (raw: string) => {
    setHexDraft(raw);
    const valid = normalizeHex(raw);
    if (valid && raw.replace(/^#/, '').length === 6) {
      lastEmittedRef.current = valid;
      const nextHsv = rgbToHsv(hexToRgb(valid));
      setHsv((prev) => ({
        h: nextHsv.s === 0 ? prev.h : nextHsv.h,
        s: nextHsv.s,
        v: nextHsv.v,
      }));
      onChange(valid);
    }
  };

  const handleHexBlur = () => {
    const valid = normalizeHex(hexDraft);
    if (valid) {
      lastEmittedRef.current = valid;
      setHexDraft(valid);
      onChange(valid);
    } else {
      setHexDraft(safeHex);
    }
  };

  const inputCls = flatInputClass(isDark);
  const dividerCls = flatDividerClass(isDark);
  const secondaryBtnCls = flatSecondaryBtnClass(isDark);
  const mutedTextCls = isDark ? 'text-white/55' : 'text-[#6c6c75]';
  const labelTextCls = isDark ? 'text-white/85' : 'text-[#141416]';

  return (
    <div className={`relative inline-flex items-center shrink-0 ${className}`}>
      <button
        ref={refs.setReference}
        type="button"
        title={title}
        aria-label={title}
        {...getReferenceProps()}
        className={`${swatchClassName || flatColorSwatchClass(isDark)} transition-transform active:scale-95`}
        style={{ backgroundColor: safeHex }}
      />

      {isMounted && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            {...getFloatingProps()}
            onClick={(e) => e.stopPropagation()}
            style={{
              ...floatingStyles,
              ...glassDropdownStyle(isDark),
              ...transitionStyles,
              zIndex: 240,
            }}
            className="w-[238px] p-3 select-none"
          >
            <div
              className="transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform:
                  status === 'open'
                    ? 'translateY(0)'
                    : opensUp
                      ? 'translateY(5px)'
                      : 'translateY(-5px)',
              }}
            >
              {/* 2D Saturation / Brightness Panel */}
              <div
                ref={svRef}
                onPointerDown={handleSvPointerDown}
                onPointerMove={handleSvPointerMove}
                className={`relative w-full h-[138px] rounded-[10px] overflow-hidden cursor-crosshair touch-none border ${dividerCls}`}
                style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
              >
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: 'linear-gradient(to right, #ffffff 0%, rgba(255,255,255,0) 100%)',
                  }}
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: 'linear-gradient(to top, #000000 0%, rgba(0,0,0,0) 100%)',
                  }}
                />
                <div
                  className="absolute w-3.5 h-3.5 rounded-full border-2 border-white -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                  style={{
                    left: `${hsv.s}%`,
                    top: `${100 - hsv.v}%`,
                    boxShadow: '0 0 0 1px rgba(0,0,0,0.45), 0 2px 4px rgba(0,0,0,0.35)',
                  }}
                />
              </div>

              {/* Eyedropper + Preview Swatch + Hue Slider */}
              <div className="mt-3 flex items-center gap-2">
                {supportsEyeDropper && (
                  <button
                    type="button"
                    onClick={handleEyeDropper}
                    title="吸色器"
                    className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${secondaryBtnCls}`}
                  >
                    <Pipette size={13} strokeWidth={1.8} />
                  </button>
                )}

                <div
                  className={`w-7 h-7 rounded-[8px] border shrink-0 ${
                    isDark ? 'border-white/[0.18]' : 'border-black/[0.14]'
                  }`}
                  style={{ backgroundColor: safeHex }}
                />

                <div
                  ref={hueRef}
                  onPointerDown={handleHuePointerDown}
                  onPointerMove={handleHuePointerMove}
                  className="relative flex-1 h-3 rounded-full cursor-pointer touch-none"
                  style={{
                    background:
                      'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
                  }}
                >
                  <div
                    className="absolute top-1/2 w-3.5 h-3.5 rounded-full border-2 border-white -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                    style={{
                      left: `${(hsv.h / 360) * 100}%`,
                      backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
                      boxShadow: '0 0 0 1px rgba(0,0,0,0.35), 0 1px 3px rgba(0,0,0,0.35)',
                    }}
                  />
                </div>
              </div>

              {/* Frosted Bottom Controls (R G B + HEX) */}
              <div className={`mt-3 pt-2.5 border-t ${dividerCls} space-y-2`}>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['r', 'g', 'b'] as const).map((ch) => (
                    <div key={ch} className="flex flex-col items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={255}
                        value={currentRgb[ch]}
                        onChange={(e) => handleRgbChange(ch, e.target.value)}
                        className={`w-full h-7 rounded-[7px] text-[11px] font-mono text-center tabular-nums px-1 ${inputCls}`}
                      />
                      <span className={`text-[10px] font-medium uppercase ${mutedTextCls}`}>
                        {ch}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-semibold tracking-wider ${mutedTextCls}`}>
                    HEX
                  </span>
                  <input
                    type="text"
                    value={hexDraft}
                    onChange={(e) => handleHexInput(e.target.value)}
                    onBlur={handleHexBlur}
                    className={`flex-1 h-7 rounded-[7px] px-2 text-[11px] font-mono uppercase ${inputCls} ${labelTextCls}`}
                    maxLength={7}
                  />
                </div>
              </div>
            </div>
          </div>
        </FloatingPortal>
      )}
    </div>
  );
};

export default GlassColorPicker;
