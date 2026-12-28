import React, { useState, useRef, useEffect } from 'react';
import { ArrowLeft, Copy, Trash2, Cpu, Upload, FileText, Check, ArrowRightLeft, AlertTriangle, File as FileIcon, X, Image as ImageIcon, Download } from 'lucide-react';
import {
  glassPanelStyle,
  glassHeaderStyle,
  flatInputClass,
  flatSurfaceClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  flatDividerClass,
} from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { useCachedState } from '../utils/toolCache';

// --- TYPES ---
interface Base64ConverterProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

type Mode = 'text' | 'file' | 'image';
type Action = 'encode' | 'decode';

// --- HELPER: UTF-8 Base64 ---
const utf8_to_b64 = (str: string) => {
  try {
    return window.btoa(unescape(encodeURIComponent(str)));
  } catch (e) {
    throw new Error('Encoding failed: Invalid character sequence');
  }
};

const b64_to_utf8 = (str: string) => {
  try {
    return decodeURIComponent(escape(window.atob(str)));
  } catch (e) {
    throw new Error('Decoding failed: Invalid Base64 string');
  }
};

// --- MAIN COMPONENT ---
const Base64Converter: React.FC<Base64ConverterProps> = ({ onBack, isDark, embedded = false }) => {
  const [mode, setMode] = useCachedState<Mode>('base64:mode', 'text');
  
  // Text Mode State
  const [action, setAction] = useCachedState<Action>('base64:action', 'encode');
  const [TextInput, setTextInput] = useCachedState<string>('base64:textInput', '');
  const [TextOutput, setTextOutput] = useState('');
  const [error, setError] = useState<string | null>(null);
  
  // File Mode State
  const [fileResult, setFileResult] = useState<{ name: string; size: number; type: string; content: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Image Mode State
  const [imageInput, setImageInput] = useCachedState<string>('base64:imageInput', '');

  const [copied, setCopied] = useState(false);

  // Theme Constants — unified flat VinylCard palette
  const theme = {
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textSecondary: isDark ? 'text-white/55' : 'text-[#6c6c75]',
    bgInput: flatInputClass(isDark),
    bgItem: flatSurfaceClass(isDark),
    border: flatDividerClass(isDark),
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtnBg: flatPrimaryBtnClass(isDark),
    activeTabBg: isDark
      ? 'bg-[#f4f4f5] text-[#141416]'
      : 'bg-[#141416] text-white',
    inactiveTabText: isDark ? 'text-white/55 hover:text-white' : 'text-[#6c6c75] hover:text-[#141416]',
    errorBg: isDark ? 'bg-red-500/12 border-red-500/20' : 'bg-red-500/[0.08] border-red-500/20',
    errorText: isDark ? 'text-red-400' : 'text-red-600',
  };

  const panelStyle = glassPanelStyle(isDark);

  // --- TEXT LOGIC ---
  useEffect(() => {
    if (!TextInput) {
      setTextOutput('');
      setError(null);
      return;
    }

    const timer = setTimeout(() => {
      try {
        if (action === 'encode') {
          setTextOutput(utf8_to_b64(TextInput));
        } else {
          setTextOutput(b64_to_utf8(TextInput));
        }
        setError(null);
      } catch (e: any) {
        setError(e.message);
        setTextOutput('');
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [TextInput, action]);

  const handleSwap = () => {
    if (TextOutput && !error) {
      setTextInput(TextOutput);
      setAction(action === 'encode' ? 'decode' : 'encode');
    }
  };

  // --- FILE LOGIC ---
  const handleFile = (file: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      setFileResult({
        name: file.name,
        size: file.size,
        type: file.type,
        content: result // This includes data:mime;base64,...
      });
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  // --- IMAGE LOGIC ---
  const getImageSrc = () => {
      if (!imageInput.trim()) return null;
      if (imageInput.trim().startsWith('data:image')) {
          return imageInput.trim();
      }
      // Fallback: assume png if no prefix, or try to display whatever is there
      // Generally browsers need 'data:image/xyz;base64,' but if user just pastes raw b64, we can try prepending
      return `data:image/png;base64,${imageInput.trim()}`;
  };

  const handleDownloadImage = () => {
      const src = getImageSrc();
      if (!src) return;
      const link = document.createElement("a");
      link.href = src;
      link.download = `base64_image_${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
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
                     <Cpu className="w-4 h-4 md:w-5 md:h-5" />
                   </div>
                   <span className="whitespace-nowrap">Base64 转换工具</span>
                </h1>
            </div>
            
            <div className={`flex ${isDark ? 'bg-white/10' : 'bg-black/5'} rounded-lg p-1 border ${theme.border}`}>
                <button 
                   onClick={() => setMode('text')}
                   className={`px-3 md:px-4 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-2 ${mode === 'text' ? theme.activeTabBg : theme.inactiveTabText}`}
                >
                   <FileText size={14} /> <span className="hidden md:inline">文本</span>
                </button>
                <button 
                   onClick={() => setMode('file')}
                   className={`px-3 md:px-4 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-2 ${mode === 'file' ? theme.activeTabBg : theme.inactiveTabText}`}
                >
                   <FileIcon size={14} /> <span className="hidden md:inline">文件</span>
                </button>
                <button 
                   onClick={() => setMode('image')}
                   className={`px-3 md:px-4 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-2 ${mode === 'image' ? theme.activeTabBg : theme.inactiveTabText}`}
                >
                   <ImageIcon size={14} /> <span className="hidden md:inline">图片</span>
                </button>
            </div>
        </header>
       )}

        {/* MAIN CONTENT — unified seamless frosted surface without top-bar border */}
        <main className="flex-1 overflow-hidden p-0 relative flex flex-col gap-0" style={panelStyle}>
            {embedded && (
              <div className={`flex items-center justify-center pt-[calc(0.625rem+env(safe-area-inset-top,0px))] pb-2.5 px-4 lg:py-3 lg:px-6 shrink-0 border-b ${theme.border}`}>
                <LiquidSegmented
                  value={mode}
                  onChange={setMode}
                  isDark={isDark}
                  fullWidth={false}
                  size="sm"
                  options={[
                    { value: 'text', label: '文本', icon: <FileText size={13} strokeWidth={1.75} /> },
                    { value: 'file', label: '文件', icon: <FileIcon size={13} strokeWidth={1.75} /> },
                    { value: 'image', label: '图片', icon: <ImageIcon size={13} strokeWidth={1.75} /> },
                  ]}
                />
              </div>
            )}
            <div className="flex-1 min-h-0 relative">
            
            {mode === 'text' && (
                <div className="flex flex-col lg:flex-row gap-0 h-full">
                    {/* INPUT */}
                    <div className={`flex-1 flex flex-col rounded-none border-b lg:border-b-0 lg:border-r ${isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'} overflow-hidden`}>
                        <div className={`h-12 border-b ${theme.border} flex items-center justify-between px-4 shrink-0`}>
                            <div className="flex items-center gap-2">
                                <span className={`text-xs font-bold ${theme.textSecondary}`}>输入</span>
                                <LiquidSegmented
                                  value={action}
                                  onChange={setAction}
                                  isDark={isDark}
                                  fullWidth={false}
                                  size="xs"
                                  className="ml-2"
                                  options={[
                                    { value: 'encode', label: '编码' },
                                    { value: 'decode', label: '解码' },
                                  ]}
                                />
                            </div>
                            <button onClick={() => setTextInput('')} className={`p-1.5 rounded hover:bg-red-500/10 hover:text-red-400 ${theme.textSecondary} transition-colors`}>
                                <Trash2 size={16} />
                            </button>
                        </div>
                        <textarea
                            value={TextInput}
                            onChange={(e) => setTextInput(e.target.value)}
                            placeholder={action === 'encode' ? "输入要编码的文本..." : "输入要解码的 Base64..."}
                            className={`flex-1 w-full p-4 font-mono text-sm bg-transparent resize-none outline-none ${theme.textMain} placeholder-slate-500/50`}
                        />
                    </div>

                    {/* ACTION BAR (Mobile) / DIVIDER (Desktop) */}
                    <div className={`flex lg:flex-col items-center justify-center shrink-0 py-1.5 lg:py-0 border-b lg:border-b-0 lg:w-12 lg:border-r ${isDark ? 'border-white/[0.08]' : 'border-black/[0.07]'}`}>
                         <button 
                            onClick={handleSwap}
                            className={`p-2.5 rounded-[10px] ${theme.btnBg} ${theme.textHighlight} hover:opacity-85 transition-opacity`}
                            title="Swap Input/Output"
                         >
                            <ArrowRightLeft size={16} className="lg:rotate-90" />
                         </button>
                    </div>

                    {/* OUTPUT */}
                    <div className="flex-1 flex flex-col rounded-none overflow-hidden pb-16 lg:pb-0">
                        <div className={`h-12 border-b ${theme.border} flex items-center justify-between px-4 shrink-0`}>
                            <span className={`text-xs font-bold ${theme.textSecondary}`}>输出</span>
                            <button 
                                onClick={() => copyToClipboard(TextOutput)}
                                disabled={!TextOutput || !!error}
                                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${copied ? 'bg-green-500/20 text-green-500' : `${theme.btnBg} ${theme.textSecondary} hover:${theme.textHighlight}`}`}
                            >
                                {copied ? <Check size={14} /> : <Copy size={14} />}
                                {copied ? '已复制' : '复制'}
                            </button>
                        </div>
                        <div className="flex-1 relative p-4 overflow-auto">
                            {error ? (
                                <div className={`flex flex-col items-center justify-center h-full text-center p-4`}>
                                    <div className={`p-3 rounded-full mb-3 ${theme.errorBg} ${theme.errorText}`}>
                                        <AlertTriangle size={24} />
                                    </div>
                                    <p className={`text-sm font-medium ${theme.textMain}`}>{error}</p>
                                </div>
                            ) : !TextOutput ? (
                                <div className="flex flex-col items-center justify-center h-full opacity-30 pointer-events-none select-none">
                                    <Cpu size={48} className="mb-2" />
                                    <p className="text-sm">等待输入...</p>
                                </div>
                            ) : (
                                <pre className={`font-mono text-sm break-all whitespace-pre-wrap ${theme.textMain}`}>
                                    {TextOutput}
                                </pre>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {mode === 'file' && (
                <div className="h-full flex flex-col">
                    {!fileResult ? (
                        <div
                            className="flex-1 flex flex-col items-center justify-center p-6 md:p-10 text-center"
                            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={handleDrop}
                        >
                            <input type="file" className="hidden" ref={fileInputRef} onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
                            <div
                                onClick={() => fileInputRef.current?.click()}
                                className={`w-full max-w-2xl flex-1 max-h-[420px] rounded-[16px] border border-dashed flex flex-col items-center justify-center gap-4 p-8 cursor-pointer transition-colors ${
                                    isDragging
                                      ? isDark
                                        ? 'border-white/50 bg-white/[0.08]'
                                        : 'border-[#141416]/45 bg-black/[0.06]'
                                      : isDark
                                        ? 'border-white/[0.16] hover:border-white/35 bg-white/[0.03]'
                                        : 'border-black/[0.14] hover:border-black/30 bg-black/[0.025]'
                                }`}
                            >
                                <div className={`w-14 h-14 rounded-[14px] ${theme.bgItem} flex items-center justify-center ${theme.textHighlight}`}>
                                    <Upload size={26} strokeWidth={1.75} />
                                </div>
                                <div className="space-y-1">
                                    <h3 className={`text-base font-semibold ${theme.textHighlight}`}>拖拽或点击上传文件</h3>
                                    <p className={`text-xs ${theme.textSecondary}`}>支持任意格式文件转换为 Base64 编码</p>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 flex flex-col min-h-0">
                            <div className={`h-12 border-b ${theme.border} flex items-center justify-between px-4 shrink-0`}>
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className={`w-7 h-7 rounded-[7px] ${theme.bgItem} flex items-center justify-center shrink-0 ${theme.textHighlight}`}>
                                        {fileResult.type.startsWith('image/') ? <ImageIcon size={14} /> : <FileIcon size={14} />}
                                    </div>
                                    <span className={`text-xs font-medium ${theme.textHighlight} truncate`}>{fileResult.name}</span>
                                    <span className={`text-[11px] font-mono ${theme.textSecondary} shrink-0`}>
                                        {formatFileSize(fileResult.size)} · {fileResult.type || '未知类型'}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        onClick={() => copyToClipboard(fileResult.content)}
                                        className={`h-8 flex items-center gap-1.5 px-3 rounded-[8px] text-xs font-medium transition-colors ${copied ? 'bg-green-500/20 text-green-500' : theme.primaryBtnBg}`}
                                    >
                                        {copied ? <Check size={13} /> : <Copy size={13} />}
                                        <span>{copied ? '已复制' : '复制 Base64'}</span>
                                    </button>
                                    <button
                                        onClick={() => { setFileResult(null); fileInputRef.current && (fileInputRef.current.value = ''); }}
                                        className={`w-8 h-8 rounded-[8px] flex items-center justify-center hover:bg-red-500/15 hover:text-red-400 ${theme.textSecondary} transition-colors`}
                                        title="清除文件"
                                    >
                                        <X size={15} />
                                    </button>
                                </div>
                            </div>
                            <textarea
                                readOnly
                                value={fileResult.content}
                                className={`flex-1 w-full p-4 bg-transparent resize-none outline-none font-mono text-xs leading-relaxed ${theme.textMain} custom-scrollbar`}
                            />
                        </div>
                    )}
                </div>
            )}

            {mode === 'image' && (
                <div className="flex flex-col lg:flex-row gap-0 h-full">
                    {/* INPUT */}
                    <div className={`flex-1 flex flex-col rounded-none border-b lg:border-b-0 lg:border-r ${theme.border} overflow-hidden`}>
                        <div className={`h-12 border-b ${theme.border} flex items-center justify-between px-4 shrink-0`}>
                            <span className={`text-xs font-bold ${theme.textSecondary}`}>Base64 输入</span>
                            <button onClick={() => setImageInput('')} className={`p-1.5 rounded-[7px] hover:bg-red-500/10 hover:text-red-400 ${theme.textSecondary} transition-colors`}>
                                <Trash2 size={16} />
                            </button>
                        </div>
                        <textarea
                            value={imageInput}
                            onChange={(e) => setImageInput(e.target.value)}
                            placeholder="在此粘贴包含或不包含前缀的 Base64 字符串..."
                            className={`flex-1 w-full p-4 font-mono text-sm bg-transparent resize-none outline-none ${theme.textMain} ${isDark ? 'placeholder:text-white/30' : 'placeholder:text-black/30'}`}
                        />
                    </div>

                    {/* PREVIEW */}
                    <div className="flex-1 flex flex-col rounded-none overflow-hidden pb-[calc(4.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0">
                        <div className={`h-12 border-b ${theme.border} flex items-center justify-between px-4 shrink-0`}>
                            <span className={`text-xs font-bold ${theme.textSecondary}`}>图片预览</span>
                            <button 
                                onClick={handleDownloadImage}
                                disabled={!imageInput.trim()}
                                className={`h-8 flex items-center gap-1.5 px-3 rounded-[8px] text-xs font-medium transition-colors ${theme.btnBg} disabled:opacity-40 disabled:cursor-not-allowed`}
                            >
                                <Download size={13} />
                                <span>下载图片</span>
                            </button>
                        </div>
                        <div className="flex-1 relative p-6 flex items-center justify-center overflow-hidden">
                            {!imageInput.trim() ? (
                                <div className="flex flex-col items-center justify-center opacity-30 pointer-events-none select-none">
                                    <ImageIcon size={44} strokeWidth={1.5} className="mb-2" />
                                    <p className="text-xs">暂无图片数据</p>
                                </div>
                            ) : (
                                <div className="relative w-full h-full flex items-center justify-center">
                                    <img 
                                        src={getImageSrc() || ''} 
                                        alt="Preview" 
                                        className={`max-w-full max-h-full object-contain rounded-[10px] border ${theme.border}`}
                                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                                        onLoad={(e) => { (e.target as HTMLImageElement).style.display = 'block'; }}
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
            </div>
        </main>
    </div>
  );
};

export default Base64Converter;