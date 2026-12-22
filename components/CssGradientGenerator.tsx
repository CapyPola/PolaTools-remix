import React, { useState } from 'react';
import { ArrowLeft, Copy, RefreshCw, Trash2, Check, Code, Settings, Zap, Palette } from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
  flatSurfaceClass,
  flatSliderClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassColorPicker } from './GlassColorPicker';
import { CollapsibleSection } from './CollapsibleSection';
import { useCachedState } from '../utils/toolCache';

interface ColorStop {
  id: string;
  color: string;
  offset: number;
}

type FormatOption = 'hex' | 'rgb' | 'rgba';

const INITIAL_STOPS: ColorStop[] = [
  { id: '1', color: '#8ec5fc', offset: 0 },
  { id: '2', color: '#e0c3fc', offset: 100 },
];

const CssGradientGenerator: React.FC<{ onBack: () => void; isDark: boolean; embedded?: boolean }> = ({ onBack, isDark, embedded = false }) => {
  const [type, setType] = useCachedState<'linear' | 'radial'>('gradient:type', 'linear');
  const [angle, setAngle] = useCachedState<number>('gradient:angle', 135);
  const [stops, setStops] = useCachedState<ColorStop[]>('gradient:stops', INITIAL_STOPS);
  const [copied, setCopied] = useState(false);
  const [colorFormat, setColorFormat] = useCachedState<FormatOption>('gradient:format', 'hex');
  const [isAnimated, setIsAnimated] = useCachedState<boolean>('gradient:animated', false);
  const [animationSpeed, setAnimationSpeed] = useCachedState<number>('gradient:speed', 15);

  const divider = flatDividerClass(isDark);
  const surface = flatSurfaceClass(isDark);
  const sliderCls = flatSliderClass(isDark);
  const secondaryBtn = flatSecondaryBtnClass(isDark);

  const theme = {
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    textLabel: isDark ? 'text-white/60' : 'text-[#6c6c75]',
    iconColor: isDark ? 'text-white/80' : 'text-[#3a3a40]',
    codeText: isDark ? 'text-sky-200' : 'text-[#141416]',
  };

  const formatColor = (hex: string, format: FormatOption): string => {
    if (format === 'hex') return hex;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return format === 'rgb' ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, 1)`;
  };

  const getBackgroundCss = () => {
    const sortedStops = [...stops].sort((a, b) => a.offset - b.offset);
    const stopStr = sortedStops.map(s => `${formatColor(s.color, colorFormat)} ${s.offset}%`).join(', ');
    return type === 'linear' ? `linear-gradient(${angle}deg, ${stopStr})` : `radial-gradient(circle, ${stopStr})`;
  };

  const getFullCode = () => {
    const bg = getBackgroundCss();
    if (!isAnimated) return `background: ${bg};`;
    return `background: ${bg};\nbackground-size: 400% 400%;\nanimation: gradient ${animationSpeed}s ease infinite;\n\n@keyframes gradient {\n  0% {\n    background-position: 0% 0%;\n  }\n  50% {\n    background-position: 100% 100%;\n  }\n  100% {\n    background-position: 0% 0%;\n  }\n}`;
  };

  const handleAddStop = () => {
    if (stops.length >= 5) return;
    setStops([...stops, { id: Math.random().toString(36).substr(2, 9), color: '#ffffff', offset: 50 }].sort((a, b) => a.offset - b.offset));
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
    setAngle(Math.floor(Math.random() * 360));
    setStops([{ id: '1', color: randomColor(), offset: 0 }, { id: '2', color: randomColor(), offset: 100 }]);
    setType(Math.random() > 0.5 ? 'linear' : 'radial');
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(getFullCode());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
               <div className="flex-1 overflow-y-auto mobile-no-scrollbar custom-scrollbar p-4 pb-20 md:p-5 lg:pb-5 space-y-4">
                  <CollapsibleSection title="基础设置" isDark={isDark} noDivider contentClassName="pt-3 space-y-4">
                      <LiquidSegmented
                        value={type}
                        onChange={setType}
                        isDark={isDark}
                        options={[
                          { value: 'linear', label: '线性渐变' },
                          { value: 'radial', label: '径向渐变' },
                        ]}
                      />

                      <div className={`space-y-3 transition-opacity ${type === 'radial' ? 'opacity-30 pointer-events-none' : 'opacity-100'}`}>
                        <div className={`flex justify-between text-xs ${theme.textMuted}`}>
                          <span>角度</span>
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
                          <button
                            type="button"
                            onClick={() => setIsAnimated(!isAnimated)}
                            className={`w-10 h-5 rounded-full transition-colors flex items-center px-0.5 ${
                              isAnimated
                                ? isDark ? 'bg-[#f4f4f5]' : 'bg-[#141416]'
                                : isDark ? 'bg-white/[0.14]' : 'bg-black/[0.12]'
                            }`}
                          >
                            <div className={`w-4 h-4 rounded-full transition-transform ${
                              isAnimated
                                ? `translate-x-5 ${isDark ? 'bg-[#141416]' : 'bg-white'}`
                                : 'translate-x-0 bg-white'
                            }`} />
                          </button>
                        </div>

                        {isAnimated && (
                          <div className="space-y-3">
                            <div className={`flex justify-between text-xs ${theme.textMuted}`}>
                              <span>动画速度</span>
                              <span className={`${theme.textHighlight} font-mono tabular-nums`}>{animationSpeed}s</span>
                            </div>
                            <input
                              type="range"
                              min="3"
                              max="60"
                              value={animationSpeed}
                              onChange={(e) => setAnimationSpeed(parseInt(e.target.value))}
                              className={sliderCls}
                            />
                          </div>
                        )}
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

            {/* RIGHT: Full-bleed edge-to-edge Preview (no border radius, no margin/padding) */}
            <div
              className="w-full lg:flex-1 flex flex-col min-h-[280px] lg:h-full relative order-1 lg:order-2 rounded-none p-0 border-0 overflow-hidden"
              style={glassPreviewStyle(isDark)}
            >
              <div
                className={`relative w-full h-full min-h-[280px] rounded-none border-0 ${isAnimated ? 'animate-gradient' : ''}`}
                style={{ background: getBackgroundCss() }}
              >
                {embedded && (
                  <button
                    type="button"
                    onClick={handleRandomize}
                    className="flex absolute top-3 right-3 lg:top-4 lg:right-4 z-20 items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-medium text-white bg-black/30 hover:bg-black/45 backdrop-blur-md transition-colors"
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
