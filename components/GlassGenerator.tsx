
import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Sparkles, Settings, Code, Layers, Check, Copy, ChevronDown } from 'lucide-react';
import {
  glassHeaderStyle,
  glassPanelStyle,
  flatInputClass,
  flatSurfaceClass,
  flatSliderClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { LiquidSegmented, LiquidChipGrid } from './LiquidSegmented';
import { GlassColorPicker } from './GlassColorPicker';
import { CollapsibleSection } from './CollapsibleSection';
import { useCachedState } from '../utils/toolCache';

// --- CONSTANTS & TYPES ---
const DEFAULT_SETTINGS = {
  blur: 5,
  transparency: 0, // Opacity 0-100 (Default 0 as requested)
  backgroundColor: '#ffffff',
  outlineColor: '#ffffff',
  outlineWidth: 1,
  outlineOpacity: 30, // Opacity 0-100 (Default 30)
  borderRadius: 24,
  saturation: 170,
  shadowColor: '#000000',
  shadowOpacity: 20, // Opacity 0-100 (Default 20)
  shadowBlur: 20,
  shadowX: 0,
  shadowY: 0
};

// --- HELPER COMPONENTS ---

const SliderControl = ({ label, value, min, max, step = 1, unit = '', onChange, theme }: any) => {
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = parseFloat(e.target.value);
    if (isNaN(val)) return;
    if (val < min) val = min;
    if (val > max) val = max;
    onChange(val);
  };

  return (
    <div className="mb-6">
      <div className="flex justify-between items-center mb-2.5">
        <label className={`text-[11px] font-medium ${theme.label}`}>{label}</label>
        <div className="relative shrink-0 w-12">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={handleInputChange}
            className={`w-full h-7 text-[11px] text-center rounded-[7px] font-mono tabular-nums ${flatInputClass(theme.isDark)} [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
          />
          {unit && <span className="hidden">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className={`w-full block ${flatSliderClass(theme.isDark)}`}
      />
    </div>
  );
};

const ColorControl = ({ label, value, onChange, theme }: any) => (
  <div className="mb-4">
    <label className={`text-[11px] font-medium ${theme.label} mb-1.5 block`}>{label}</label>
    <div className="flex items-center gap-2.5">
      <GlassColorPicker
        value={value}
        onChange={onChange}
        isDark={theme.isDark}
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`flex-1 h-9 rounded-[10px] px-3 text-xs font-mono uppercase ${flatInputClass(theme.isDark)}`}
      />
    </div>
  </div>
);

const Controls = ({ settings, updateSetting, previewMode, setPreviewMode, theme }: any) => {
  return (
    <div className="space-y-4">
      <CollapsibleSection title="预览元素" isDark={theme.isDark} noDivider>
        <LiquidChipGrid
          options={[
            { value: 'card', label: '卡片' },
            { value: 'textbox', label: '文本域' },
            { value: 'input', label: '输入框' },
            { value: 'menu', label: '菜单' },
            { value: 'button', label: '按钮' },
            { value: 'select', label: '下拉框' },
          ]}
          value={previewMode}
          onChange={setPreviewMode}
          isDark={theme.isDark}
          columns={2}
          itemClassName="py-2 px-2.5 text-xs"
          groupId="glassgen-preview-mode"
        />
      </CollapsibleSection>
      <CollapsibleSection title="玻璃表面" isDark={theme.isDark}>
        <SliderControl label="模糊度" value={settings.blur} min={0} max={50} unit="px" onChange={(v: any) => updateSetting('blur', v)} theme={theme} />
        <SliderControl label="不透明度" value={settings.transparency} min={0} max={100} step={1} unit="%" onChange={(v: any) => updateSetting('transparency', v)} theme={theme} />
        <SliderControl label="饱和度" value={settings.saturation} min={0} max={200} unit="%" onChange={(v: any) => updateSetting('saturation', v)} theme={theme} />
        <ColorControl label="基色" value={settings.backgroundColor} onChange={(v: any) => updateSetting('backgroundColor', v)} theme={theme} />
      </CollapsibleSection>
      <CollapsibleSection title="边框设置" isDark={theme.isDark}>
        <SliderControl label="圆角" value={settings.borderRadius} min={0} max={100} unit="px" onChange={(v: any) => updateSetting('borderRadius', v)} theme={theme} />
        <SliderControl label="宽度" value={settings.outlineWidth} min={0} max={10} step={0.5} unit="px" onChange={(v: any) => updateSetting('outlineWidth', v)} theme={theme} />
        <SliderControl label="不透明度" value={settings.outlineOpacity} min={0} max={100} step={1} unit="%" onChange={(v: any) => updateSetting('outlineOpacity', v)} theme={theme} />
        <ColorControl label="颜色" value={settings.outlineColor} onChange={(v: any) => updateSetting('outlineColor', v)} theme={theme} />
      </CollapsibleSection>
      <CollapsibleSection title="阴影设置" isDark={theme.isDark}>
        <SliderControl label="水平偏移" value={settings.shadowX ?? 0} min={-50} max={50} unit="px" onChange={(v: any) => updateSetting('shadowX', v)} theme={theme} />
        <SliderControl label="垂直偏移" value={settings.shadowY ?? 0} min={-50} max={50} unit="px" onChange={(v: any) => updateSetting('shadowY', v)} theme={theme} />
        <SliderControl label="不透明度" value={settings.shadowOpacity} min={0} max={100} step={1} unit="%" onChange={(v: any) => updateSetting('shadowOpacity', v)} theme={theme} />
        <SliderControl label="模糊度" value={settings.shadowBlur} min={0} max={100} unit="px" onChange={(v: any) => updateSetting('shadowBlur', v)} theme={theme} />
        <ColorControl label="颜色" value={settings.shadowColor} onChange={(v: any) => updateSetting('shadowColor', v)} theme={theme} />
      </CollapsibleSection>
    </div>
  );
};

// Helper for Generating HTML Code
const generateHTML = (settings: any, previewMode: string) => {
  const glassClass = "glass-panel";

  switch (previewMode) {
    case 'card':
      return `
<div class="${glassClass} p-8 text-white max-w-sm">
<div class="flex justify-between items-start mb-8">
  <div class="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
     <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
  </div>
  <span class="px-2 py-1 rounded-md bg-white/10 text-xs font-mono border border-white/20">VISA</span>
</div>
<div class="space-y-1">
  <h4 class="text-xl font-bold">Glassmorphism</h4>
  <p class="text-sm opacity-80">Designed by CapyPola</p>
</div>
</div>`;
    case 'textbox':
      return `<textarea class="${glassClass} w-full p-6 text-white bg-transparent placeholder-white/50 focus:outline-none resize-none" rows="5" placeholder="Type something..."></textarea>`;
    case 'input':
      return `
<div class="space-y-4 max-w-sm">
<input type="text" class="${glassClass} w-full px-5 py-4 text-white placeholder-white/50 focus:outline-none" placeholder="Username" />
<input type="password" class="${glassClass} w-full px-5 py-4 text-white placeholder-white/50 focus:outline-none" placeholder="Password" />
</div>`;
    case 'button':
      return `<button class="${glassClass} px-8 py-4 text-white font-bold uppercase tracking-wide hover:scale-105 transition-transform">Get Started</button>`;
    case 'menu':
      return `
<div class="${glassClass} flex flex-col p-2 text-white w-64">
<a href="#" class="flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-white/10 transition-colors">
   <span>Dashboard</span>
</a>
<a href="#" class="flex items-center gap-3 px-4 py-3 rounded-xl bg-white/20 transition-colors">
   <span>Settings</span>
</a>
</div>`;
    case 'select':
      return `
<!-- Trigger -->
<button class="${glassClass} w-64 px-5 py-4 flex items-center justify-between text-white transition-all">
  <span>Select Option</span>
  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
</button>

<!-- Dropdown (Apply glass class to menu as well) -->
<div class="${glassClass} w-64 mt-2 flex flex-col overflow-hidden">
  <button class="px-5 py-3 text-left text-sm text-white hover:bg-white/20">Option 1</button>
  <button class="px-5 py-3 text-left text-sm text-white hover:bg-white/20">Option 2</button>
  <button class="px-5 py-3 text-left text-sm text-white hover:bg-white/20">Option 3</button>
</div>`;
    default:
      return `<div class="${glassClass}">Content</div>`;
  }
};

const GlassPreview = ({ settings, previewMode, theme }: any) => {
  const [activeMenu, setActiveMenu] = useState('Glass Effect');
  const [isSelectOpen, setIsSelectOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: any) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsSelectOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hexToRgba = (hex: string, alpha: number) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const glassStyle = {
    backdropFilter: `blur(${settings.blur}px) saturate(${settings.saturation}%)`,
    WebkitBackdropFilter: `blur(${settings.blur}px) saturate(${settings.saturation}%)`,
    backgroundColor: hexToRgba(settings.backgroundColor, settings.transparency / 100),
    borderRadius: `${settings.borderRadius}px`,
    border: `${settings.outlineWidth}px solid ${hexToRgba(settings.outlineColor, settings.outlineOpacity / 100)}`,
    boxShadow: `0 4px 30px rgba(0, 0, 0, 0.1), ${settings.shadowX}px ${settings.shadowY}px ${settings.shadowBlur}px ${hexToRgba(settings.shadowColor, settings.shadowOpacity / 100)}`,
  };

  switch (previewMode) {
      case 'card':
        return (
          <div style={glassStyle} className="relative z-10 w-[85%] max-w-sm aspect-[1.6/1] flex flex-col items-start justify-end p-6 md:p-8 text-white transition-all duration-300">
             <div className="mb-auto w-full">
               <div className="flex justify-between items-start">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-white/40 to-white/5 border border-white/20 flex items-center justify-center backdrop-blur-md shadow-lg">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                  </div>
                  <div className="px-2 py-1 rounded-md bg-white/10 text-[10px] font-mono tracking-wider backdrop-blur-md border border-white/20 shadow-sm">VISA</div>
               </div>
            </div>
            <div className="space-y-1 w-full">
               <div className="flex justify-between items-end">
                 <div>
                    <h4 className="text-base md:text-xl font-bold tracking-tight text-white drop-shadow-md hover:text-white/80 transition-colors">
                      <a href="https://nav.capypola.cn/" target="_blank" rel="noopener noreferrer">Designed By CapyPola</a>
                    </h4>
                    <p className="text-xs md:text-sm font-medium opacity-80 tracking-wide text-white/90 hover:text-white transition-colors">
                      <a href="https://capypola.cn/" target="_blank" rel="noopener noreferrer">Redirect to CapyPola's Blog</a>
                    </p>
                 </div>
                 <div className="text-right">
                    <p className="text-[10px] opacity-60 uppercase tracking-widest">Expiry</p>
                    <p className="text-xs font-mono">03/28</p>
                 </div>
               </div>
            </div>
          </div>
        );
      case 'textbox':
        return (
          <div className="relative z-10 w-full flex justify-center items-center p-4">
             <textarea 
               style={glassStyle}
               className="w-[85%] max-w-md p-6 text-white placeholder-white/50 bg-transparent resize-none focus:outline-none focus:ring-2 focus:ring-white/30 transition-all shadow-lg text-lg leading-relaxed h-64"
               placeholder="Type something here to test the glassmorphism effect..."
               defaultValue="This design style is characterized by a translucent, frosted-glass effect. It creates a sense of hierarchy and depth by allowing background elements to remain visible but blurred."
             />
          </div>
        );
      case 'input':
        return (
          <div className="relative z-10 w-full max-w-sm flex flex-col gap-6 items-center">
             <div className="w-full">
                <label className="block text-white/80 text-sm font-bold mb-2 ml-1">Username</label>
                <input type="text" placeholder="Enter your username" style={glassStyle} className="w-full px-5 py-4 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/30 transition-all shadow-lg" />
             </div>
             <div className="w-full">
                <label className="block text-white/80 text-sm font-bold mb-2 ml-1">Password</label>
                <input type="password" placeholder="••••••••" style={glassStyle} className="w-full px-5 py-4 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-white/30 transition-all shadow-lg" />
             </div>
          </div>
        );
      case 'button':
        return (
          <div className="relative z-10 flex flex-col gap-6 items-center">
             <button style={glassStyle} className="px-8 py-4 text-white font-bold tracking-wide uppercase transition-transform hover:scale-105 active:scale-95 shadow-lg flex items-center gap-2 group">
               <span>Get Started</span>
               <svg className="w-5 h-5 group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
             </button>
             <div className="flex gap-4">
                <button style={{...glassStyle, borderRadius: '50%'}} className="w-16 h-16 flex items-center justify-center text-white transition-transform hover:scale-110 shadow-lg">
                  <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z"/></svg>
                </button>
                <button style={{...glassStyle, borderRadius: '50%'}} className="w-16 h-16 flex items-center justify-center text-white transition-transform hover:scale-110 shadow-lg">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg>
                </button>
             </div>
          </div>
        );
      case 'menu':
         const menuItems = [
            { name: 'Dashboard', icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /> },
            { name: 'Glass Effect', icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /> },
            { name: 'Settings', icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /> },
          ];
          return (
            <div style={glassStyle} className="relative z-10 w-[240px] flex flex-col p-2 text-white/90 shadow-2xl transition-all duration-300">
              {menuItems.map(item => (
                  <div key={item.name} onClick={() => setActiveMenu(item.name)} className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all cursor-pointer group mb-1 ${activeMenu === item.name ? 'bg-white/20 border border-white/10 shadow-inner' : 'hover:bg-white/10 border border-transparent'}`}>
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${activeMenu === item.name ? (theme.isDark ? 'bg-black text-white shadow-md' : 'bg-[#F5A6B9] shadow-lg text-slate-900') : 'bg-white/10 group-hover:bg-white/20'}`}>
                      <svg className={`w-4 h-4 ${activeMenu === item.name ? (theme.isDark ? 'text-white' : 'text-slate-900') : 'text-white'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">{item.icon}</svg>
                    </div>
                    <span className={`font-medium text-sm ${activeMenu === item.name ? 'font-bold' : ''}`}>{item.name}</span>
                  </div>
              ))}
              <div className="h-px bg-white/10 my-1 mx-2"></div>
              <div className="flex items-center gap-3 px-4 py-3 hover:bg-white/10 rounded-xl transition-colors cursor-pointer group text-red-300">
                  <div className="w-8 h-8 rounded-lg bg-red-500/10 flex items-center justify-center group-hover:bg-red-500/20 transition-colors">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
                  </div>
                  <span className="font-medium text-sm">Logout</span>
              </div>
            </div>
          );
      case 'select':
        return (
          <div className="relative z-10 w-64" ref={dropdownRef}>
            <button 
              onClick={() => setIsSelectOpen(!isSelectOpen)}
              className="w-full px-5 py-4 flex items-center justify-between text-white font-medium text-left transition-all hover:bg-white/10 active:bg-white/20 group"
              style={glassStyle}
            >
              <span>Select Option</span>
              <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${isSelectOpen ? 'rotate-180' : ''} opacity-80 group-hover:opacity-100`} />
            </button>
            
            <div 
              className={`absolute top-full left-0 w-full mt-2 flex flex-col overflow-hidden transition-all duration-200 origin-top z-50 ${isSelectOpen ? 'opacity-100 scale-y-100 translate-y-0 pointer-events-auto' : 'opacity-0 scale-y-95 -translate-y-2 pointer-events-none'}`}
              style={glassStyle}
            >
              {['Option 1', 'Option 2', 'Option 3'].map(opt => (
                <button 
                  key={opt}
                  onClick={() => setIsSelectOpen(false)}
                  className="px-5 py-3 text-left text-sm text-white/90 hover:bg-white/20 transition-colors first:rounded-t-[inherit] last:rounded-b-[inherit]"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        );

      default:
        return <div style={glassStyle} className="p-10 text-white">Default Content</div>;
  }
};

const CodeView = ({ settings, previewMode, theme }: any) => {
  const [copiedHTML, setCopiedHTML] = useState(false);
  const [copiedCSS, setCopiedCSS] = useState(false);

  const hexToRgba = (hex: string, alpha: number) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const htmlCode = generateHTML(settings, previewMode);
  const cssCode = `.glass-panel {
background: ${hexToRgba(settings.backgroundColor, settings.transparency / 100)};
backdrop-filter: blur(${settings.blur}px) saturate(${settings.saturation}%);
-webkit-backdrop-filter: blur(${settings.blur}px) saturate(${settings.saturation}%);
border-radius: ${settings.borderRadius}px;
border: ${settings.outlineWidth}px solid ${hexToRgba(settings.outlineColor, settings.outlineOpacity / 100)};
box-shadow: 0 4px 30px rgba(0, 0, 0, 0.1), ${settings.shadowX}px ${settings.shadowY}px ${settings.shadowBlur}px ${hexToRgba(settings.shadowColor, settings.shadowOpacity / 100)};
}`;

  const copyToClipboard = (text: string, isHTML: boolean) => {
    navigator.clipboard.writeText(text);
    if (isHTML) { setCopiedHTML(true); setTimeout(() => setCopiedHTML(false), 2000); }
    else { setCopiedCSS(true); setTimeout(() => setCopiedCSS(false), 2000); }
  };

  const codeBoxStyle = {
    backgroundColor: hexToRgba(settings.backgroundColor, Math.max(0.1, settings.transparency / 100)),
    backdropFilter: `blur(${settings.blur}px) saturate(${settings.saturation}%)`,
    WebkitBackdropFilter: `blur(${settings.blur}px) saturate(${settings.saturation}%)`,
    borderColor: hexToRgba(settings.outlineColor, Math.max(0.1, settings.outlineOpacity / 100)),
    borderWidth: '1px',
    borderStyle: 'solid',
    boxShadow: `0 8px 32px 0 ${hexToRgba(settings.shadowColor, 0.1)}`,
  };

  const headerTextColor = "text-white/40";
  const copiedBtnDefault = "text-white/40 hover:text-white border-white/10 hover:bg-white/10";
  const cssColorClass = "text-[#A5B3CE]";
  const htmlColorClass = "text-[#A5B3CE]";

  return (
    <div className="space-y-6">
      <div className="rounded-xl overflow-hidden transition-colors duration-300" style={codeBoxStyle}>
        <div className={`flex justify-between items-center px-4 py-3 bg-white/5 border-b border-white/5`}>
          <div className="flex items-center gap-3">
             <div className="flex gap-1.5 opacity-60 hover:opacity-100 transition-opacity">
                <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F57] shadow-sm"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E] shadow-sm"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-[#28C840] shadow-sm"></div>
             </div>
             <span className={`text-[10px] font-bold uppercase tracking-widest ml-2 ${headerTextColor}`}>CSS</span>
          </div>
          <button onClick={() => copyToClipboard(cssCode, false)} className={`text-[10px] font-bold px-3 py-1.5 rounded-lg transition-all border ${copiedCSS ? 'bg-green-500/20 text-green-400 border-green-500/20' : copiedBtnDefault}`}>{copiedCSS ? 'COPIED' : 'COPY'}</button>
        </div>
        <div className="p-4 overflow-x-auto custom-scrollbar">
           <pre className={`text-[11px] font-mono leading-relaxed ${theme.isDark ? 'selection:bg-white/20' : 'selection:bg-[#F5A6B9]/30'} ${cssColorClass}`}><code dangerouslySetInnerHTML={{ __html: cssCode.replace(/\n/g, '<br/>').replace(/\s\s/g, '&nbsp;&nbsp;') }}></code></pre>
        </div>
      </div>
      <div className="rounded-xl overflow-hidden transition-colors duration-300" style={codeBoxStyle}>
        <div className={`flex justify-between items-center px-4 py-3 bg-white/5 border-b border-white/5`}>
           <div className="flex items-center gap-3">
             <div className="flex gap-1.5 opacity-60 hover:opacity-100 transition-opacity">
                <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F57] shadow-sm"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E] shadow-sm"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-[#28C840] shadow-sm"></div>
             </div>
             <span className={`text-[10px] font-bold uppercase tracking-widest ml-2 ${headerTextColor}`}>HTML</span>
          </div>
           <button onClick={() => copyToClipboard(htmlCode, true)} className={`text-[10px] font-bold px-3 py-1.5 rounded-lg transition-all border ${copiedHTML ? 'bg-green-500/20 text-green-400 border-green-500/20' : copiedBtnDefault}`}>{copiedHTML ? 'COPIED' : 'COPY'}</button>
        </div>
        <div className="p-4 overflow-x-auto custom-scrollbar">
            <pre className={`text-[11px] font-mono leading-relaxed whitespace-pre-wrap ${theme.isDark ? 'selection:bg-white/20' : 'selection:bg-[#F5A6B9]/30'} ${htmlColorClass}`}>{htmlCode}</pre>
        </div>
      </div>
    </div>
  );
};

// --- APP COMPONENT ---

interface GlassGeneratorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

const GlassGenerator: React.FC<GlassGeneratorProps> = ({ onBack, isDark, embedded = false }) => {
  const [settings, setSettings] = useCachedState('glassgen:settings', DEFAULT_SETTINGS);
  const [previewMode, setPreviewMode] = useCachedState<string>('glassgen:previewMode', 'card');
  const [activeTab, setActiveTab] = useCachedState<string>('glassgen:activeTab', 'preview');
  
  const updateSetting = (key: string, value: any) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const theme = {
    isDark,
    text: isDark ? 'text-white' : 'text-[#141416]',
    label: isDark ? 'text-white/60' : 'text-[#6c6c75]',
    iconBg: flatSurfaceClass(isDark),
    iconColor: isDark ? 'text-white' : 'text-[#141416]',
    btnHover: isDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.08]',
  };

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} font-sans antialiased overflow-hidden flex flex-col bg-transparent`}>
      {!embedded && (
      <header className="relative z-20 h-16 flex items-center justify-between px-6 shrink-0" style={glassHeaderStyle(isDark)}>
         <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className={`w-9 h-9 rounded-[10px] flex items-center justify-center transition-colors ${theme.iconBg} ${theme.btnHover}`}
            >
                <ArrowLeft className={`w-4 h-4 ${theme.iconColor}`} />
            </button>
            <h1 className={`text-sm md:text-lg font-semibold tracking-tight ${theme.text} flex items-center gap-2.5`}>
               <Sparkles className={`w-4 h-4 ${theme.iconColor}`} />
               <span className="whitespace-nowrap">毛玻璃CSS生成器</span>
            </h1>
         </div>
      </header>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative z-10">

         {/* Preview Area (Main) - Preserved untouched */}
         <main className="w-full md:flex-1 h-[55%] md:h-full flex flex-col relative overflow-hidden order-1 md:order-2 text-white">
            {/* Tabs */}
            <div className="flex justify-center mt-[calc(0.85rem+env(safe-area-inset-top,0px))] md:mt-6 mb-2 absolute top-0 left-0 right-0 z-30 pointer-events-none">
               <LiquidSegmented
                 value={activeTab}
                 onChange={setActiveTab}
                 isDark={isDark}
                 fullWidth={false}
                 size="sm"
                 className="pointer-events-auto backdrop-blur-xl"
                 options={[
                   { value: 'preview', label: 'Preview', icon: <Layers size={13} /> },
                   { value: 'code', label: 'Code', icon: <Code size={13} /> },
                 ]}
               />
            </div>

            <div className={`flex-1 flex ${activeTab === 'preview' ? 'items-center' : 'items-start'} justify-center p-4 pt-[calc(3.5rem+env(safe-area-inset-top,0px))] md:p-8 md:pt-16 overflow-y-auto custom-scrollbar`}>
               {activeTab === 'preview' ? (
                  <GlassPreview settings={settings} previewMode={previewMode} theme={theme} />
               ) : (
                  <div className="w-full max-w-2xl pt-14 pb-8 md:pt-16">
                     <CodeView settings={settings} previewMode={previewMode} theme={theme} />
                  </div>
               )}
            </div>
         </main>

         {/* Sidebar Controls - Flattened unified VinylCard style */}
         <aside
            className={`w-full md:w-[340px] ${UNIFIED_SETTINGS_WIDTH} box-border h-[45%] md:h-full flex flex-col border-t md:border-t-0 md:border-r ${flatDividerClass(isDark)} overflow-hidden order-2 md:order-1 ${theme.text}`}
            style={glassPanelStyle(isDark)}
         >
            <div className="flex-1 overflow-y-auto p-4 md:px-5 md:pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-5 no-scrollbar">
               <Controls
                  settings={settings}
                  updateSetting={updateSetting}
                  previewMode={previewMode}
                  setPreviewMode={setPreviewMode}
                  theme={theme}
               />
            </div>
         </aside>

      </div>
    </div>
  );
};

export default GlassGenerator;
