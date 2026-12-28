import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Copy, Trash2, FileJson, Check, AlertTriangle, Code, ChevronRight, ChevronDown, Minimize, Maximize, Braces, AlignLeft, Code2 } from 'lucide-react';
import { glassPanelStyle, glassHeaderStyle, glassButtonStyle } from '../utils/glassTheme';
import { useCachedState } from '../utils/toolCache';

// --- TYPES ---
interface JsonFormatterProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

// --- HELPER: Syntax Highlighting ---
const highlightJson = (json: string, theme: any) => {
  if (!json) return '';
  
  // Escaping HTML entities to prevent XSS if rendering as HTML
  const escapeHtml = (unsafe: string) => {
    return unsafe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  };

  return json.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, function (match) {
    let cls = 'text-yellow-600'; // default
    if (/^"/.test(match)) {
      if (/:$/.test(match)) {
        cls = theme.keyColor; // key
      } else {
        cls = theme.stringColor; // string
      }
    } else if (/true|false/.test(match)) {
      cls = theme.booleanColor; // boolean
    } else if (/null/.test(match)) {
      cls = theme.nullColor; // null
    } else if (/^-?\d/.test(match)) {
        cls = theme.numberColor; // number
    }
    return `<span class="${cls}">${escapeHtml(match)}</span>`;
  });
};

// --- COMPONENT: Tree Node (Recursive) ---
const TreeNode: React.FC<{ name?: string; data: any; isLast: boolean; level: number; theme: any }> = ({ name, data, isLast, level, theme }) => {
  const [isOpen, setIsOpen] = useState(true);
  
  const isObject = data !== null && typeof data === 'object';
  const isArray = Array.isArray(data);
  const isEmpty = isObject && Object.keys(data).length === 0;
  
  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsOpen(!isOpen);
  };

  const indent = level * 16; // 16px indent per level

  if (!isObject) {
    let valueColor = theme.stringColor;
    if (typeof data === 'number') valueColor = theme.numberColor;
    if (typeof data === 'boolean') valueColor = theme.booleanColor;
    if (data === null) valueColor = theme.nullColor;
    
    return (
      <div className="font-mono text-sm leading-6 hover:bg-white/5 px-2 rounded flex whitespace-nowrap" style={{ paddingLeft: `${Math.max(8, indent)}px` }}>
        {name && <span className={`${theme.keyColor} mr-2`}>"{name}":</span>}
        <span className={`${valueColor} break-all whitespace-pre-wrap`}>
            {typeof data === 'string' ? `"${data}"` : String(data)}
        </span>
        {!isLast && <span className="text-slate-500">,</span>}
      </div>
    );
  }

  const keys = Object.keys(data);
  const openBracket = isArray ? '[' : '{';
  const closeBracket = isArray ? ']' : '}';
  const itemCount = keys.length;

  return (
    <div className="font-mono text-sm leading-6">
      <div 
        className="flex items-center hover:bg-white/5 px-2 rounded cursor-pointer select-none" 
        style={{ paddingLeft: `${Math.max(8, indent)}px` }}
        onClick={toggle}
      >
        <span className={`mr-1 text-slate-500 transition-transform ${isOpen ? 'rotate-90' : ''}`}>
           {isEmpty ? <span className="w-4 inline-block"/> : <ChevronRight size={14} />}
        </span>
        
        {name && <span className={`${theme.keyColor} mr-2`}>"{name}":</span>}
        
        <span className="text-slate-400 font-bold">{openBracket}</span>
        
        {!isOpen && !isEmpty && (
           <span className="text-slate-500 mx-2 italic text-xs">
              {isArray ? `Array(${itemCount})` : `Object {${itemCount}}`} ...
           </span>
        )}

        {(isOpen || isEmpty) ? null : <span className="text-slate-400 font-bold">{closeBracket}{!isLast && ','}</span>}
      </div>

      {isOpen && !isEmpty && (
        <div>
          {keys.map((key, index) => (
            <TreeNode 
                key={key} 
                name={isArray ? undefined : key} 
                data={data[key]} 
                isLast={index === keys.length - 1} 
                level={level + 1}
                theme={theme}
            />
          ))}
          <div 
            className="hover:bg-white/5 px-2 rounded"
            style={{ paddingLeft: `${Math.max(8, indent + 20)}px` }}
          >
             <span className="text-slate-400 font-bold">{closeBracket}</span>{!isLast && <span className="text-slate-500">,</span>}
          </div>
        </div>
      )}
    </div>
  );
};

// --- MAIN COMPONENT ---
const JsonFormatter: React.FC<JsonFormatterProps> = ({ onBack, isDark, embedded = false }) => {
  const [input, setInput] = useCachedState<string>('json:input', '');
  const [output, setOutput] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useCachedState<'code' | 'tree'>('json:viewMode', 'code');
  const [copied, setCopied] = useState(false);
  
  // Theme configuration
  const theme = {
    textMain: isDark ? 'text-slate-200' : 'text-slate-700',
    textHighlight: isDark ? 'text-white' : 'text-slate-900',
    bgHeader: isDark ? 'rgba(20, 20, 20, 0.6)' : 'rgba(255, 255, 255, 0.6)',
    bgPanel: isDark ? 'rgba(20, 20, 20, 0.5)' : 'rgba(255, 255, 255, 0.45)',
    bgInput: isDark ? 'bg-black/20' : 'bg-white/40',
    border: isDark ? 'border-white/10' : 'border-black/5',
    btnBg: isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-black/5 hover:bg-black/10',
    
    // Syntax Highlight Colors
    keyColor: isDark ? 'text-purple-300' : 'text-purple-700',
    stringColor: isDark ? 'text-emerald-300' : 'text-emerald-700',
    numberColor: isDark ? 'text-orange-300' : 'text-orange-600',
    booleanColor: isDark ? 'text-rose-300' : 'text-rose-600',
    nullColor: isDark ? 'text-slate-400' : 'text-slate-500',
  };

  const panelStyle = glassPanelStyle(isDark);

  const handleFormat = () => {
    if (!input.trim()) {
        setOutput(null);
        setError(null);
        return;
    }
    try {
      const parsed = JSON.parse(input);
      setOutput(parsed);
      setError(null);
    } catch (e: any) {
      setError(e.message);
      setOutput(null);
    }
  };

  const handleMinify = () => {
    if (!input.trim()) return;
    try {
      const parsed = JSON.parse(input);
      const minified = JSON.stringify(parsed);
      setInput(minified); // Update input to minified version
      setOutput(parsed); // Keep parsed version for tree view
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleClear = () => {
    setInput('');
    setOutput(null);
    setError(null);
  };

  const loadSample = () => {
    const sample = {
      "project": "CapyPola Tools",
      "active": true,
      "version": 1.0,
      "tags": ["React", "Tailwind", "Vite"],
      "author": {
        "name": "Pola",
        "contact": null
      },
      "features": [
        { "id": 1, "name": "Glassmorphism" },
        { "id": 2, "name": "Dark Mode" }
      ]
    };
    setInput(JSON.stringify(sample, null, 2));
    setOutput(sample);
    setError(null);
  };

  // Auto-format on input (debounce could be added for performance on large text, simple for now)
  // We won't auto-format to avoid cursor jumping, but we will auto-parse for view
  useEffect(() => {
     if (!input.trim()) {
         setOutput(null);
         setError(null);
         return;
     }
     try {
         const parsed = JSON.parse(input);
         setOutput(parsed);
         setError(null);
     } catch (e: any) {
         // Don't show error immediately while typing unless specifically needed
         // But here we might want to show it in the output status
         setError(e.message);
         setOutput(null);
     }
  }, [input]);

  const copyToClipboard = () => {
    const textToCopy = output ? JSON.stringify(output, null, 2) : input;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}>
       {/* HEADER (standalone only) */}
       {!embedded && (
       <header className="relative z-20 h-16 flex items-center justify-between px-3 md:px-8 shrink-0" 
        style={glassHeaderStyle(isDark)}>
            <div className="flex items-center gap-2 md:gap-4">
                <button 
                  onClick={onBack} 
                  className={`w-8 h-8 md:w-10 md:h-10 rounded-full ${theme.btnBg} border ${theme.border} flex items-center justify-center transition-colors group shadow-sm`}
                >
                    <ArrowLeft className={`w-4 h-4 md:w-5 md:h-5 ${theme.textMain} group-hover:-translate-x-0.5 transition-transform`} />
                </button>
                <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2 md:gap-3`}>
                   <div className={`p-1.5 md:p-2 rounded-xl border shadow-sm ${isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-black/5 border-black/5 text-slate-900'}`}>
                     <Code2 className="w-4 h-4 md:w-5 md:h-5" />
                   </div>
                   <span className="whitespace-nowrap">JSON 格式化工具</span>
                </h1>
            </div>
            
            <div className="flex items-center gap-2">
               <button 
                 onClick={loadSample}
                 className={`hidden md:flex px-3 py-1.5 text-xs font-medium rounded-lg ${theme.btnBg} border ${theme.border} hover:text-blue-400 transition-colors`}
               >
                  示例数据
               </button>
            </div>
        </header>
       )}

        {/* MAIN CONTENT */}
        <main className="flex-1 overflow-hidden flex flex-col lg:flex-row gap-0 p-0">
            
            {/* LEFT PANEL: INPUT */}
            <div className={`flex-1 flex flex-col rounded-none border-b lg:border-b-0 lg:border-r ${isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'} overflow-hidden transition-all`} style={panelStyle}>
                <div className={`h-[calc(3rem+env(safe-area-inset-top,0px))] lg:h-12 pt-[env(safe-area-inset-top,0px)] lg:pt-0 border-b ${theme.border} bg-white/5 flex items-center justify-between px-4 shrink-0`}>
                   <span className="text-xs font-bold opacity-70">
                      原始 JSON
                   </span>
                   <div className="flex items-center gap-2">
                      {embedded && (
                        <button
                          type="button"
                          onClick={loadSample}
                          style={glassButtonStyle(isDark)}
                          className={`flex px-2.5 py-1 text-[11px] font-medium rounded-[8px] ${theme.textMain} hover:opacity-90 transition-all`}
                        >
                          示例数据
                        </button>
                      )}
                      <button onClick={handleMinify} className={`p-1.5 rounded hover:bg-white/10 ${theme.textMain} title="Minify"`}>
                         <Minimize size={14} />
                      </button>
                      <button onClick={() => setInput(JSON.stringify(JSON.parse(input), null, 2))} className={`p-1.5 rounded hover:bg-white/10 ${theme.textMain} title="Prettify"`}>
                         <AlignLeft size={14} />
                      </button>
                      <button onClick={handleClear} className={`p-1.5 rounded hover:bg-red-500/20 hover:text-red-400 ${theme.textMain} title="Clear"`}>
                         <Trash2 size={14} />
                      </button>
                   </div>
                </div>
                <div className="flex-1 relative">
                    <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder="在此粘贴您的 JSON 数据..."
                        className={`absolute inset-0 w-full h-full p-4 font-mono text-sm bg-transparent resize-none outline-none ${theme.textMain} placeholder-slate-500/50`}
                        spellCheck={false}
                    />
                </div>
            </div>

            {/* RIGHT PANEL: OUTPUT */}
            <div className="flex-1 flex flex-col rounded-none overflow-hidden transition-all relative" style={panelStyle}>
               <div className={`h-12 border-b ${theme.border} bg-white/5 flex items-center justify-between px-2 shrink-0`}>
                   <div className="flex bg-black/10 rounded-lg p-0.5 border border-white/5 mx-2">
                      <button 
                        onClick={() => setViewMode('code')}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${viewMode === 'code' ? 'bg-white/20 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                      >
                         <Code size={12} /> 代码
                      </button>
                      <button 
                        onClick={() => setViewMode('tree')}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${viewMode === 'tree' ? 'bg-white/20 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                      >
                         <Braces size={12} /> 树形
                      </button>
                   </div>
                   <button 
                      onClick={copyToClipboard} 
                      className={`mr-2 px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-all border ${copied ? 'bg-green-500/20 text-green-400 border-green-500/20' : `${theme.btnBg} ${theme.border}`}`}
                   >
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      {copied ? '已复制' : '复制'}
                   </button>
               </div>

               <div className={`flex-1 overflow-auto custom-scrollbar relative pb-[calc(4.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0 ${theme.bgInput}`}>
                  {error ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center animate-in fade-in zoom-in-95 duration-200">
                          <div className="w-12 h-12 bg-red-500/10 rounded-full flex items-center justify-center text-red-500 mb-4 border border-red-500/20">
                             <AlertTriangle size={24} />
                          </div>
                          <h3 className="text-lg font-bold text-red-500 mb-2">JSON 格式错误</h3>
                          <p className="text-sm text-red-400/80 font-mono bg-red-950/30 px-4 py-2 rounded-lg border border-red-500/10 break-all max-w-full">
                             {error}
                          </p>
                      </div>
                  ) : !output ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center opacity-30 pointer-events-none">
                          <FileJson size={48} className="mb-2" />
                          <p className="text-sm">等待输入...</p>
                      </div>
                  ) : (
                      <div className="p-4 h-full">
                          {viewMode === 'code' ? (
                             <pre className="font-mono text-sm leading-relaxed whitespace-pre-wrap break-all">
                                <code dangerouslySetInnerHTML={{ __html: highlightJson(JSON.stringify(output, null, 2), theme) }} />
                             </pre>
                          ) : (
                             <div className="font-mono text-sm">
                                <TreeNode data={output} isLast={true} level={0} theme={theme} />
                             </div>
                          )}
                      </div>
                  )}
               </div>
            </div>
        </main>
    </div>
  );
};

export default JsonFormatter;