import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ArrowLeft, Copy, RefreshCw, Trash2, Check, Zap, Palette, Link2 } from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
  flatSurfaceClass,
  flatSliderClass,
  flatInputClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassSwitch } from './GlassSwitch';
import { GlassColorPicker } from './GlassColorPicker';
import { CollapsibleSection } from './CollapsibleSection';
import { InteractiveColorWheel } from './InteractiveColorWheel';
import { useCachedState } from '../utils/toolCache';
import {
  SharedColorStop,
  SharedGradientType,
  LATEST_GRADIENT_CODE_KEY,
  decodeGradientCode,
  encodeGradientCode,
  normalizeHex,
} from '../utils/gradientCodeCodec';

type ColorStop = SharedColorStop;
type FormatOption = 'hex' | 'rgb' | 'rgba';

const INITIAL_STOPS: ColorStop[] = [
  { id: '1', color: '#8ec5fc', offset: 0 },
  { id: '2', color: '#e0c3fc', offset: 100 },
];

const CssGradientGenerator: React.FC<{ onBack: () => void; isDark: boolean; embedded?: boolean }> = ({ onBack, isDark, embedded = false }) => {
  const [type, setType] = useCachedState<SharedGradientType>('gradient:type', 'linear');
  const [angle, setAngle] = useCachedState<number>('gradient:angle', 135);
  const [stops, setStops] = useCachedState<ColorStop[]>('gradient:stops', INITIAL_STOPS);
  const [copied, setCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [importCode, setImportCode] = useState('');
  const [codeFeedback, setCodeFeedback] = useState<{ msg: string; error?: boolean } | null>(null);
  const [colorFormat, setColorFormat] = useCachedState<FormatOption>('gradient:format', 'hex');
  const [isAnimated, setIsAnimated] = useCachedState<boolean>('gradient:animated', false);
  const [animationSpeed, setAnimationSpeed] = useCachedState<number>('gradient:speed', 15);

  const divider = flatDividerClass(isDark);
  const surface = flatSurfaceClass(isDark);
  const sliderCls = flatSliderClass(isDark);
  const inputCls = flatInputClass(isDark);
  const secondaryBtn = flatSecondaryBtnClass(isDark);

  const theme = {
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    textLabel: isDark ? 'text-white/60' : 'text-[#6c6c75]',
    iconColor: isDark ? 'text-white/80' : 'text-[#3a3a40]',
    codeText: isDark ? 'text-sky-200' : 'text-[#141416]',
  };

  // Deterministic unique recognition code linked with 年度拼图编辑器
  const uniqueCode = useMemo(() => encodeGradientCode({ type, angle, stops }), [type, angle, stops]);

  useEffect(() => {
    try {
      localStorage.setItem(LATEST_GRADIENT_CODE_KEY, uniqueCode);
    } catch {
      // ignore storage quota errors
    }
  }, [uniqueCode]);

  const formatColor = (hex: string, format: FormatOption): string => {
    const norm = normalizeHex(hex);
    if (format === 'hex') return norm;
    const r = parseInt(norm.slice(1, 3), 16);
    const g = parseInt(norm.slice(3, 5), 16);
    const b = parseInt(norm.slice(5, 7), 16);
    return format === 'rgb' ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, 1)`;
  };

  const currentBgCss = useMemo(() => {
    const sortedStops = [...stops].sort((a, b) => a.offset - b.offset);
    const stopStr = sortedStops.map(s => `${formatColor(s.color, colorFormat)} ${s.offset}%`).join(', ');
    if (type === 'radial') return `radial-gradient(circle, ${stopStr})`;
    if (type === 'conic') return `conic-gradient(from ${angle}deg, ${stopStr})`;
    return `linear-gradient(${angle}deg, ${stopStr})`;
  }, [stops, colorFormat, type, angle]);

  const getBackgroundCss = () => currentBgCss;

  // Ref-driven double-buffered crossfade (identical to AnnualCollageEditor):
  // incoming layer snaps to opacity 0 on top, then smoothly glides to 1 over the opaque outgoing layer
  const gradLayerARef = useRef<HTMLDivElement>(null);
  const gradLayerBRef = useRef<HTMLDivElement>(null);
  const activeGradLayerRef = useRef<'A' | 'B'>('A');
  const prevBgRef = useRef<string | null>(null);
  const gradSwapRafRef = useRef<number | null>(null);

  useEffect(() => {
    const elA = gradLayerARef.current;
    const elB = gradLayerBRef.current;
    if (!elA || !elB) return;

    if (prevBgRef.current === null) {
      elA.style.background = currentBgCss;
      elA.style.opacity = '1';
      elA.style.zIndex = '2';
      elB.style.opacity = '0';
      elB.style.zIndex = '1';
      prevBgRef.current = currentBgCss;
      return;
    }

    if (currentBgCss === prevBgRef.current) return;
    prevBgRef.current = currentBgCss;

    const incoming = activeGradLayerRef.current === 'A' ? elB : elA;
    const outgoing = activeGradLayerRef.current === 'A' ? elA : elB;

    if (gradSwapRafRef.current !== null) cancelAnimationFrame(gradSwapRafRef.current);

    incoming.style.transition = 'none';
    incoming.style.background = currentBgCss;
    incoming.style.opacity = '0';
    incoming.style.zIndex = '2';
    outgoing.style.transition = 'none';
    outgoing.style.opacity = '1';
    outgoing.style.zIndex = '1';

    gradSwapRafRef.current = requestAnimationFrame(() => {
      incoming.style.transition = 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)';
      incoming.style.opacity = '1';
      activeGradLayerRef.current = activeGradLayerRef.current === 'A' ? 'B' : 'A';
      gradSwapRafRef.current = null;
    });
  }, [currentBgCss]);

  useEffect(() => {
    return () => {
      if (gradSwapRafRef.current !== null) cancelAnimationFrame(gradSwapRafRef.current);
    };
  }, []);

  const getFullCode = () => {
    const bg = getBackgroundCss();
    if (!isAnimated) return `background: ${bg};`;
    return `background: ${bg};\nbackground-size: 400% 400%;\nanimation: gradient ${animationSpeed}s ease infinite;\n\n@keyframes gradient {\n  0% {\n    background-position: 0% 0%;\n  }\n  50% {\n    background-position: 100% 100%;\n  }\n  100% {\n    background-position: 0% 0%;\n  }\n}`;
  };

  const handleAddStop = () => {
    if (stops.length >= 5) return;
    setStops([...stops, { id: Math.random().toString(36).slice(2, 11), color: '#ffffff', offset: 50 }].sort((a, b) => a.offset - b.offset));
  };

  const handleRemoveStop = (id: string) => {
    if (stops.length <= 2) return;
    setStops(stops.filter(s => s.id !== id));
  };

  const updateStop = (id: string, field: keyof ColorStop, value: string | number) => {
    setStops(stops.map(s => s.id === id ? { ...s, [field]: value } : s));
  };

  const handleRandomize = () => {
    const randomColor = () => '#' + Math.floor(Math.random()*16777215).toString(16).padStart(6, '0');
    if (type !== 'radial') {
      setAngle(Math.floor(Math.random() * 360));
    }
    setStops([
      { id: '1', color: randomColor(), offset: 0 },
      { id: '2', color: randomColor(), offset: 50 },
      { id: '3', color: randomColor(), offset: 100 },
    ]);
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(getFullCode());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyUniqueCode = () => {
    navigator.clipboard.writeText(uniqueCode);
    setCodeCopied(true);
    setCodeFeedback({ msg: '识别码已复制，可粘贴到年度拼图编辑器', error: false });
    setTimeout(() => setCodeCopied(false), 2000);
    setTimeout(() => setCodeFeedback(null), 3000);
  };

  const applyImportCode = () => {
    const parsed = decodeGradientCode(importCode);
    if (!parsed) {
      setCodeFeedback({ msg: '识别码格式无效（示例：PG-L135-...）', error: true });
      setTimeout(() => setCodeFeedback(null), 3000);
      return;
    }
    setType(parsed.type);
    setAngle(parsed.angle);
    setStops(parsed.stops.slice(0, 5));
    setImportCode('');
    setCodeFeedback({ msg: '已加载识别码渐变配色', error: false });
    setTimeout(() => setCodeFeedback(null), 2500);
  };

  const panelStyle = glassPanelStyle(isDark);
  const headerStyle = glassHeaderStyle(isDark);

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}>
        <style>{`
          @keyframes gradient-preview { 0% { background-position: 0% 0%; } 50% { background-position: 100% 100%; } 100% { background-position: 0% 0%; } }
          .animate-gradient { background-size: 400% 400% !important; animation: gradient-preview ${animationSpeed}s ease infinite; }
        `}</style>

        {!embedded && (
        <header className="relative z-20 h-16 flex items-center justify-between px-4 md:px-6 shrink-0" style={headerStyle}>
            <div className="flex items-center gap-3">
                <button
                  onClick={onBack}
                  className={`w-9 h-9 rounded-[10px] ${secondaryBtn} flex items-center justify-center`}
                >
                    <ArrowLeft className={`w-4 h-4 ${theme.iconColor}`} />
                </button>
                <h1 className={`text-sm md:text-lg font-semibold tracking-tight ${theme.textHighlight} flex items-center gap-2.5`}>
                   <Palette className="w-4 h-4 opacity-80" />
                   <span className="whitespace-nowrap">CSS 渐变生成器</span>
                </h1>
            </div>
            <button
              onClick={handleRandomize}
              className={`px-3 py-1.5 ${secondaryBtn} text-xs font-medium rounded-[8px] flex items-center gap-1.5`}
            >
              <RefreshCw size={14} />
              <span className="hidden sm:inline">随机配色</span>
            </button>
        </header>
        )}

        <main className="flex-1 overflow-y-auto no-scrollbar lg:overflow-hidden flex flex-col lg:flex-row">
            {/* LEFT: Settings Panel */}
            <aside
              className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 lg:border-r ${divider} border-t lg:border-t-0 overflow-hidden`}
              style={panelStyle}
            >
               <div className="flex-1 overflow-y-auto mobile-no-scrollbar custom-scrollbar p-4 md:px-5 md:pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-5 space-y-4">
                  <CollapsibleSection title="基础设置" isDark={isDark} noDivider contentClassName="pt-3 space-y-4">
                      <LiquidSegmented<SharedGradientType>
                        value={type}
                        onChange={setType}
                        isDark={isDark}
                        options={[
                          { value: 'linear', label: '线性渐变' },
                          { value: 'radial', label: '径向渐变' },
                          { value: 'conic', label: '圆形渐变' },
                        ]}
                      />

                      <div className={`space-y-3 transition-opacity ${type === 'radial' ? 'opacity-30 pointer-events-none' : 'opacity-100'}`}>
                        <div className={`flex justify-between text-xs ${theme.textMuted}`}>
                          <span>{type === 'conic' ? '起始角度' : '角度'}</span>
                          <span className={`${theme.textHighlight} font-mono tabular-nums`}>{angle}°</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="360"
                          value={angle}
                          onChange={(e) => setAngle(parseInt(e.target.value))}
                          className={sliderCls}
                        />
                      </div>

                      <div className={`pt-4 border-t ${divider} space-y-4`}>
                        <div className="flex items-center justify-between">
                          <div className={`flex items-center gap-2 text-xs font-medium ${theme.textMain}`}>
                            <Zap size={13} className={isAnimated ? (isDark ? 'text-white' : 'text-[#141416]') : theme.textMuted} />
                            <span>动态呼吸</span>
                          </div>
                          <GlassSwitch
                            checked={isAnimated}
                            onChange={setIsAnimated}
                            isDark={isDark}
                            ariaLabel="动态呼吸"
                          />
                        </div>

                        <div className={`space-y-3 transition-opacity duration-200 ${isAnimated ? 'opacity-100' : 'opacity-35 pointer-events-none'}`}>
                          <div className={`flex justify-between text-xs ${theme.textMuted}`}>
                            <span>动画速度</span>
                            <span className={`${theme.textHighlight} font-mono tabular-nums`}>{animationSpeed}s</span>
                          </div>
                          <input
                            type="range"
                            min="3"
                            max="60"
                            disabled={!isAnimated}
                            value={animationSpeed}
                            onChange={(e) => setAnimationSpeed(parseInt(e.target.value))}
                            className={sliderCls}
                          />
                        </div>
                      </div>
                  </CollapsibleSection>

                  <CollapsibleSection
                    title={`色标 · ${stops.length}/5`}
                    isDark={isDark}
                    rightExtra={
                      <button
                        type="button"
                        onClick={handleAddStop}
                        disabled={stops.length >= 5}
                        className={`text-xs px-2.5 py-1 ${secondaryBtn} rounded-[8px] font-medium disabled:opacity-30`}
                      >
                        + 添加
                      </button>
                    }
                    contentClassName="pt-3 space-y-3"
                  >
                     <div className="space-y-4">
                        {stops.map((stop) => (
                           <div key={stop.id} className="flex flex-col gap-2">
                              <div className="flex items-center justify-between gap-2.5">
                                 <div className="flex items-center gap-2.5 min-w-0">
                                    <GlassColorPicker
                                      value={stop.color}
                                      onChange={(color) => updateStop(stop.id, 'color', color)}
                                      isDark={isDark}
                                    />
                                    <span className={`text-[11px] font-mono tabular-nums ${theme.textMuted} uppercase`}>{stop.color}</span>
                                 </div>
                                 <div className="flex items-center gap-2 shrink-0">
                                    <span className={`text-[11px] font-mono tabular-nums ${theme.textMuted}`}>{stop.offset}%</span>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveStop(stop.id)}
                                      disabled={stops.length <= 2}
                                      className={`w-6 h-6 flex items-center justify-center rounded-[6px] ${theme.textMuted} hover:text-red-500 hover:bg-red-500/10 transition-colors disabled:opacity-0 shrink-0`}
                                    >
                                       <Trash2 size={13} />
                                    </button>
                                 </div>
                              </div>
                              <input
                                 type="range"
                                 min="0"
                                 max="100"
                                 value={stop.offset}
                                 onChange={(e) => updateStop(stop.id, 'offset', parseInt(e.target.value))}
                                 className={`w-full block ${sliderCls}`}
                              />
                           </div>
                        ))}
                     </div>
                  </CollapsibleSection>

                  <CollapsibleSection
                    title="交互式色轮"
                    isDark={isDark}
                    defaultOpen
                    contentClassName="pt-3"
                  >
                    <InteractiveColorWheel
                      stops={stops}
                      onChangeStops={setStops}
                      isDark={isDark}
                    />
                  </CollapsibleSection>

                  <CollapsibleSection
                    title="渐变唯一识别码"
                    isDark={isDark}
                    defaultOpen
                    rightExtra={
                      <span className={`inline-flex items-center gap-1 text-[10px] ${theme.textMuted}`}>
                        <Link2 size={10} />
                        联动拼图
                      </span>
                    }
                    contentClassName="pt-3 space-y-2.5"
                  >
                    <div
                      onClick={copyUniqueCode}
                      className={`group relative ${surface} rounded-[9px] px-2.5 py-2 font-mono text-[10px] leading-snug ${theme.codeText} break-all cursor-pointer flex items-center justify-between gap-2 transition-colors ${isDark ? 'hover:bg-white/[0.09]' : 'hover:bg-black/[0.065]'}`}
                      title="点击复制唯一识别码"
                    >
                      <span className="min-w-0 flex-1 select-all">{uniqueCode}</span>
                      <span className={`shrink-0 p-1 rounded-[6px] ${secondaryBtn}`}>
                        {codeCopied ? <Check size={12} /> : <Copy size={12} />}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={importCode}
                        onChange={(e) => setImportCode(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') applyImportCode();
                        }}
                        placeholder="粘贴 PG-... 识别码导入"
                        className={`flex-1 min-w-0 h-7 px-2.5 rounded-[7px] text-[10px] font-mono ${inputCls}`}
                      />
                      <button
                        type="button"
                        onClick={applyImportCode}
                        className={`h-7 px-2.5 rounded-[7px] text-[10px] font-medium shrink-0 ${secondaryBtn}`}
                      >
                        导入
                      </button>
                    </div>

                    {codeFeedback && (
                      <p className={`text-[10px] leading-snug ${codeFeedback.error ? 'text-red-400' : 'text-emerald-500'}`}>
                        {codeFeedback.msg}
                      </p>
                    )}
                    <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                      复制此识别码并在「年度拼图编辑器」中输入，即可同步使用当前渐变色彩方案（已自动保存供一键读取）。
                    </p>
                  </CollapsibleSection>

                  <CollapsibleSection
                    title="代码输出"
                    isDark={isDark}
                    rightExtra={copied ? <span className="text-[11px] text-emerald-500 font-medium">已复制</span> : undefined}
                    contentClassName="pt-3 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                       <span className={`text-xs ${theme.textMuted} shrink-0`}>格式</span>
                       <LiquidSegmented
                         value={colorFormat}
                         onChange={setColorFormat}
                         isDark={isDark}
                         fullWidth={false}
                         size="xs"
                         options={[
                           { value: 'hex', label: 'HEX' },
                           { value: 'rgb', label: 'RGB' },
                           { value: 'rgba', label: 'RGBA' },
                         ]}
                       />
                    </div>

                    <div
                      onClick={copyToClipboard}
                      className={`group relative ${surface} rounded-[10px] p-3 font-mono text-[11px] leading-relaxed ${theme.codeText} break-all cursor-pointer transition-colors ${isDark ? 'hover:bg-white/[0.09]' : 'hover:bg-black/[0.065]'}`}
                    >
                       <div className="max-h-28 overflow-y-auto mobile-no-scrollbar custom-scrollbar pr-6 whitespace-pre-wrap">
                          {getFullCode()}
                       </div>
                       <button
                         type="button"
                         className={`absolute top-2 right-2 p-1.5 rounded-[7px] ${secondaryBtn} opacity-0 group-hover:opacity-100 transition-opacity`}
                       >
                          {copied ? <Check size={12} /> : <Copy size={12} />}
                       </button>
                    </div>
                  </CollapsibleSection>
               </div>
            </aside>

            {/* RIGHT: Full-bleed edge-to-edge Preview (smooth double-buffered gradient crossfade) */}
            <div
              className="w-full lg:flex-1 flex flex-col min-h-[280px] lg:h-full relative order-1 lg:order-2 rounded-none p-0 border-0 overflow-hidden"
              style={glassPreviewStyle(isDark)}
            >
              <div className="relative w-full h-full min-h-[280px] rounded-none border-0 overflow-hidden">
                <div
                  ref={gradLayerARef}
                  aria-hidden="true"
                  className={`absolute inset-0 ${isAnimated ? 'animate-gradient' : ''}`}
                  style={{ opacity: 1, zIndex: 2 }}
                />
                <div
                  ref={gradLayerBRef}
                  aria-hidden="true"
                  className={`absolute inset-0 ${isAnimated ? 'animate-gradient' : ''}`}
                  style={{ opacity: 0, zIndex: 1 }}
                />
                {embedded && (
                  <button
                    type="button"
                    onClick={handleRandomize}
                    className="flex absolute top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-3 lg:top-4 lg:right-4 z-20 items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-white bg-black/30 hover:bg-black/45 backdrop-blur-md transition-colors"
                  >
                    <RefreshCw size={13} strokeWidth={1.75} />
                    <span>随机配色</span>
                  </button>
                )}
              </div>
            </div>
        </main>
    </div>
  );
};

export default CssGradientGenerator;
