
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, X, Download, Trash2, ArrowLeft, Plus, Package, Eye, MoveHorizontal, Loader2, AlertTriangle, Image as ImageIcon } from 'lucide-react';
import {
  glassHeaderStyle,
  glassPanelStyle,
  glassPreviewStyle,
  glassModalStyle,
  glassFullscreenBackdropStyle,
  FULLSCREEN_CLOSE_BTN_CLASS,
  fullscreenContentAnimClass,
  flatInputClass,
  flatSurfaceClass,
  flatSliderClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { CollapsibleSection } from './CollapsibleSection';
import { useCachedState } from '../utils/toolCache';

// --- GLOBAL DECLARATION FOR JSZip ---
declare global {
  interface Window {
    JSZip: any;
  }
}

// --- TYPES ---
type OutputFormat = 'original' | 'jpeg' | 'webp';

interface CompressionSettings {
  quality: number;
  scale: number;
  format: OutputFormat;
}

interface ImageFile {
  id: string;
  file: File;
  previewUrl: string;
  originalSize: number;
  compressedBlob: Blob | null;
  compressedSize: number | null;
  status: 'pending' | 'processing' | 'done' | 'error';
  name: string;
}

// --- HELPER FUNCTIONS ---
const formatSize = (bytes: number) => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// --- SUB COMPONENTS ---
// (FormatPromptModal and ComparisonModal code omitted for brevity as they don't contain the main theme logic, but they use the theme props passed down or defined locally similarly. 
// For this specific request, I will keep the sub-components intact but focus the theme change on the main component below)

const FormatPromptModal: React.FC<{
  onConfirm: (format: OutputFormat) => void;
  onCancel: () => void;
  hasLargeImage: boolean;
  isDark: boolean;
}> = ({ onConfirm, onCancel, hasLargeImage, isDark }) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    requestAnimationFrame(() => setIsVisible(true));
  }, []);

  const handleClose = (cb: () => void) => {
    setIsVisible(false);
    setTimeout(cb, 300);
  };

  const theme = {
    bg: isDark ? 'bg-black/75' : 'bg-white/80',
    text: isDark ? 'text-white' : 'text-slate-900',
    textSec: isDark ? 'text-white/60' : 'text-slate-500',
    border: isDark ? 'border-white/10' : 'border-black/5',
    hoverBg: isDark ? 'hover:bg-white/10' : 'hover:bg-black/5',
    itemBg: isDark ? 'bg-white/5' : 'bg-white/40',
  };

  return (
    <div className={`fixed inset-0 z-[60] flex items-center justify-center bg-black/45 backdrop-blur-md p-4 transition-opacity duration-300 ${isVisible ? 'opacity-100' : 'opacity-0'}`}>
      <div className={`rounded-[24px] p-6 max-w-md w-full transform transition-all duration-300 ${isVisible ? 'scale-100 opacity-100' : 'scale-95 opacity-0'}`} style={glassModalStyle(isDark)}>
        <div className="flex items-start gap-4 mb-4">
          <div className="p-3 bg-yellow-500/10 rounded-xl text-yellow-500 border border-yellow-500/20">
            <AlertTriangle size={24} />
          </div>
          <div>
            <h3 className={`text-lg font-bold ${theme.text} mb-1`}>
              {hasLargeImage ? '检测到大尺寸图片' : '优化压缩建议'}
            </h3>
            <p className={`text-sm ${theme.textSec} leading-relaxed`}>
              {hasLargeImage 
                ? '您上传的图片包含大于 5MB 的文件。为了确保压缩效果并防止文件体积增大，建议转换格式。'
                : '为了获得更好的压缩率，建议将 PNG 图片转换为 WebP 或 JPG 格式。'}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <button 
            onClick={() => handleClose(() => onConfirm('webp'))}
            className={`w-full flex items-center justify-between p-4 rounded-xl ${theme.itemBg} ${theme.hoverBg} border ${theme.border} transition-all group text-left`}
          >
            <div>
              <div className={`${theme.text} font-medium mb-0.5 group-hover:text-green-500 transition-colors`}>转换为 WebP</div>
              <div className={`text-xs ${theme.textSec}`}>推荐选项，体积最小且支持透明背景</div>
            </div>
            <div className={`w-5 h-5 rounded-full border ${isDark ? 'border-white/20' : 'border-black/20'} group-hover:border-green-500 group-hover:bg-green-500/10 flex items-center justify-center`}>
               <div className="w-2.5 h-2.5 rounded-full bg-green-500 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </button>

          <button 
            onClick={() => handleClose(() => onConfirm('jpeg'))}
            className={`w-full flex items-center justify-between p-4 rounded-xl ${theme.itemBg} ${theme.hoverBg} border ${theme.border} transition-all group text-left`}
          >
            <div>
              <div className={`${theme.text} font-medium mb-0.5 group-hover:text-blue-500 transition-colors`}>转换为 JPG</div>
              <div className={`text-xs ${theme.textSec}`}>通用性最强、体积小，透明区域将填充白底</div>
            </div>
             <div className={`w-5 h-5 rounded-full border ${isDark ? 'border-white/20' : 'border-black/20'} group-hover:border-blue-500 group-hover:bg-blue-500/10 flex items-center justify-center`}>
               <div className="w-2.5 h-2.5 rounded-full bg-blue-500 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </button>

          <button 
            onClick={() => handleClose(() => onConfirm('original'))}
            className={`w-full flex items-center justify-between p-4 rounded-xl ${theme.itemBg} ${theme.hoverBg} border ${theme.border} transition-all group text-left`}
          >
            <div>
              <div className={`${theme.text} font-medium mb-0.5`}>保持原格式</div>
              <div className={`text-xs ${theme.textSec}`}>大图处理后体积可能会增大</div>
            </div>
          </button>
        </div>
        
        <button 
          onClick={() => handleClose(onCancel)}
          className={`mt-4 w-full py-3 text-sm ${theme.textSec} hover:text-slate-500 transition-colors`}
        >
          取消上传
        </button>
      </div>
    </div>
  );
};

const ComparisonModal: React.FC<{ 
  originalUrl: string; 
  compressedBlob: Blob; 
  onClose: () => void;
  isDark: boolean;
}> = ({ originalUrl, compressedBlob, onClose, isDark }) => {
  const [sliderPos, setSliderPos] = useState(50);
  const [compressedUrl, setCompressedUrl] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(compressedBlob);
    setCompressedUrl(url);
    const timer = setTimeout(() => setIsVisible(true), 10);
    return () => {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
    }
  }, [compressedBlob]);

  const handleClose = useCallback(() => {
    setIsClosing(true);
    setTimeout(onClose, 300);
  }, [onClose]);

  const handleMove = useCallback((clientX: number) => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
      setSliderPos((x / rect.width) * 100);
    }
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    setIsResizing(true);
    handleMove(e.clientX);
  }, [handleMove]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    setIsResizing(true);
    handleMove(e.touches[0].clientX);
  }, [handleMove]);

  useEffect(() => {
    const handleGlobalMove = (e: MouseEvent) => {
      if (isResizing) handleMove(e.clientX);
    };
    const handleGlobalUp = () => setIsResizing(false);
    
    const handleGlobalTouchMove = (e: TouchEvent) => {
       if (isResizing) handleMove(e.touches[0].clientX);
    };

    if (isResizing) {
      window.addEventListener('mousemove', handleGlobalMove);
      window.addEventListener('mouseup', handleGlobalUp);
      window.addEventListener('touchmove', handleGlobalTouchMove);
      window.addEventListener('touchend', handleGlobalUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleGlobalMove);
      window.removeEventListener('mouseup', handleGlobalUp);
      window.removeEventListener('touchmove', handleGlobalTouchMove);
      window.removeEventListener('touchend', handleGlobalUp);
    };
  }, [isResizing, handleMove]);

  if (!compressedUrl) return null;

  const shown = !isClosing && isVisible;

  return (
    <div 
      data-mobile-ignore-scroll="true"
      style={glassFullscreenBackdropStyle(isDark)}
      className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${shown ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      onClick={handleClose}
    >
      <button 
        onClick={handleClose}
        className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
        aria-label="关闭全屏预览"
      >
        <X size={24} />
      </button>

      <div 
        className={`relative flex flex-col gap-3 w-full max-w-5xl h-full max-h-[82vh] pt-12 sm:pt-14 ${fullscreenContentAnimClass(shown)}`}
        onClick={(e) => e.stopPropagation()}
      >
         <div 
            ref={containerRef}
            className="relative flex-1 w-full overflow-hidden rounded-xl border border-white/10 bg-[url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMUlEQVQ4T2NkYGAQYcAP3uCTZhw1gGGYhAGBZIA/nYDCgBDAm9BGDWAAjyQc6GkKDADLnyDweK7sJWAAAAAASUVORK5CYII=')] bg-repeat shadow-2xl"
            onMouseDown={handleMouseDown}
            onTouchStart={handleTouchStart}
            style={{ cursor: 'ew-resize', touchAction: 'none' }}
         >
            <span className="absolute top-3 left-3 z-20 pointer-events-none px-2.5 py-1 rounded-[8px] text-[11px] font-medium backdrop-blur-md bg-black/50 text-white border border-white/15">
              原图
            </span>
            <span className="absolute top-3 right-3 z-20 pointer-events-none px-2.5 py-1 rounded-[8px] text-[11px] font-medium backdrop-blur-md bg-black/50 text-white border border-white/15">
              压缩后
            </span>
            <img src={compressedUrl} alt="Compressed" draggable={false} onDragStart={(e) => e.preventDefault()} className="absolute inset-0 w-full h-full object-contain select-none pointer-events-none [-webkit-user-drag:none]" />
            <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none" style={{ clipPath: `inset(0 calc(100% - ${sliderPos}%) 0 0)` }}>
              <img src={originalUrl} alt="Original" draggable={false} onDragStart={(e) => e.preventDefault()} className="absolute inset-0 w-full h-full object-contain select-none pointer-events-none max-w-none [-webkit-user-drag:none]" />
            </div>
            <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_10px_rgba(0,0,0,0.5)] pointer-events-none" style={{ left: `${sliderPos}%` }}>
               <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 bg-white rounded-full shadow-lg flex items-center justify-center text-slate-900 ring-2 ring-white/50">
                  <MoveHorizontal size={16} />
               </div>
            </div>
         </div>
         <div className={`text-center text-xs sm:text-sm shrink-0 ${isDark ? 'text-white/60' : 'text-[#141416]/65'}`}>
            拖动竖线对比效果，点击空白处关闭
         </div>
      </div>
    </div>
  );
};

// --- MAIN COMPONENT ---

interface ImageCompressorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

const ImageCompressor: React.FC<ImageCompressorProps> = ({ onBack, isDark, embedded = false }) => {
  const [settings, setSettings] = useCachedState<CompressionSettings>('compressor:settings', {
    quality: 0.8,
    scale: 1,
    format: 'original'
  });
  const [images, setImages] = useState<ImageFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [previewItem, setPreviewItem] = useState<ImageFile | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [showPrompt, setShowPrompt] = useState(false);
  const [hasLargeImage, setHasLargeImage] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const theme = {
    textMain: isDark ? 'text-white/80' : 'text-[#3a3a40]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textSecondary: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    textMuted: isDark ? 'text-white/40' : 'text-[#86868f]',
    bgCard: flatSurfaceClass(isDark),
    btnBg: flatSecondaryBtnClass(isDark),
    btnText: isDark ? 'text-white/90' : 'text-[#141416]',
    primaryBtnBg: flatPrimaryBtnClass(isDark),
    primaryBtnText: isDark ? 'text-[#141416]' : 'text-white',
    inputBg: flatInputClass(isDark),
    border: flatDividerClass(isDark),
    deleteBtnHover: isDark ? 'hover:text-red-400 hover:bg-white/[0.08]' : 'hover:text-red-600 hover:bg-black/[0.06]',
    deleteBtnText: isDark ? 'text-white/45' : 'text-[#86868f]',
    hoverBg: isDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.06]',
  };

  const headerStyle = glassHeaderStyle(isDark);
  const panelStyle = glassPanelStyle(isDark);
  const previewStyle = glassPreviewStyle(isDark);

  const emptyStateStyle = {
     border: `1.5px dashed ${isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(20, 20, 22, 0.14)'}`,
  };

  const compressImage = async (imgFile: ImageFile, currentSettings: CompressionSettings): Promise<ImageFile> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = imgFile.previewUrl;
      img.onload = () => {
        const MAX_DIMENSION = 4096;
        let width = img.width;
        let height = img.height;
        if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
          const ratio = width / height;
          if (width > height) { width = MAX_DIMENSION; height = Math.round(width / ratio); } 
          else { height = MAX_DIMENSION; width = Math.round(height * ratio); }
        }
        width = Math.round(width * currentSettings.scale);
        height = Math.round(height * currentSettings.scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve({ ...imgFile, status: 'error' }); return; }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);
        let mimeType = imgFile.file.type;
        if (currentSettings.format === 'jpeg') {
            mimeType = 'image/jpeg';
            if (imgFile.file.type === 'image/png' || imgFile.file.type === 'image/webp') {
                const tempCanvas = document.createElement('canvas');
                tempCanvas.width = width;
                tempCanvas.height = height;
                const tempCtx = tempCanvas.getContext('2d');
                if (tempCtx) {
                    tempCtx.fillStyle = '#FFFFFF';
                    tempCtx.fillRect(0, 0, width, height);
                    tempCtx.drawImage(canvas, 0, 0);
                    ctx.drawImage(tempCanvas, 0, 0);
                }
            }
        } else if (currentSettings.format === 'webp') {
            mimeType = 'image/webp';
        } else {
            if (mimeType === 'image/png') mimeType = 'image/webp';
            else if (!['image/jpeg', 'image/webp'].includes(mimeType)) mimeType = 'image/jpeg';
        }
        canvas.toBlob((blob) => {
            if (blob) {
                // Logic to prevent size increase:
                // If the compressed size is >= original size, and we aren't forcibly changing the format type 
                // (e.g. from PNG to JPG where we want the new format regardless, though usually we want smaller),
                // OR if the format is just 'original' (same mime type).
                // Actually, if the output size is bigger, we should almost always fallback to original unless the user specifically
                // wants to convert format. Even then, if it's bigger, it's usually bad, but we stick to:
                // If format is 'original' OR mime types match, keep original if smaller.
                
                let finalBlob = blob;
                const isSameType = mimeType === imgFile.file.type;
                
                // If output is larger than input, and (we are keeping original format OR output format matches input format)
                if (blob.size >= imgFile.originalSize && (currentSettings.format === 'original' || isSameType)) {
                     finalBlob = imgFile.file; // Use original file
                }

                resolve({ 
                    ...imgFile, 
                    compressedBlob: finalBlob, 
                    compressedSize: finalBlob.size, 
                    status: 'done', 
                });
            }
            else resolve({ ...imgFile, status: 'error' });
          }, mimeType, currentSettings.quality);
      };
      img.onerror = () => { resolve({ ...imgFile, status: 'error' }); }
    });
  };

  const processAllImages = useCallback(async (imgs: ImageFile[], newSettings: CompressionSettings) => {
    const results = await Promise.all(imgs.map(async (img) => {
        if (img.status === 'done' || img.status === 'processing' || img.status === 'pending') {
            return compressImage({ ...img, status: 'processing' }, newSettings);
        }
        return img;
    }));
    setImages(results);
  }, []);

  useEffect(() => {
    if (images.length > 0) {
        const timer = setTimeout(() => { processAllImages(images, settings); }, 300);
        return () => clearTimeout(timer);
    }
  }, [settings]);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    const hasBig = fileArray.some(f => f.size > 5 * 1024 * 1024);
    const hasPng = fileArray.some(f => f.type === 'image/png');
    if ((hasBig || hasPng) && settings.format === 'original') {
        setPendingFiles(fileArray);
        setHasLargeImage(hasBig);
        setShowPrompt(true);
    } else {
        addImagesAndProcess(fileArray, settings);
    }
  };

  const handlePromptConfirm = (format: OutputFormat) => {
      setShowPrompt(false);
      const newSettings = { ...settings, format };
      setSettings(newSettings);
      addImagesAndProcess(pendingFiles, newSettings);
      setPendingFiles([]);
  };

  const addImagesAndProcess = async (files: File[], processingSettings: CompressionSettings) => {
      const newImages: ImageFile[] = files.map(file => ({
        id: Math.random().toString(36).substr(2, 9),
        file,
        previewUrl: URL.createObjectURL(file),
        originalSize: file.size,
        compressedBlob: null,
        compressedSize: null,
        status: 'pending',
        name: file.name
      }));
      setImages(prev => [...prev, ...newImages]);
      const processedNew = await Promise.all(newImages.map(img => compressImage({ ...img, status: 'processing' }, processingSettings)));
      setImages(prev => {
          return prev.map(p => {
               const foundProcessed = processedNew.find(pn => pn.id === p.id);
               return foundProcessed || p;
          });
      });
  };

  const downloadImage = (img: ImageFile) => {
    if (!img.compressedBlob) return;
    const url = URL.createObjectURL(img.compressedBlob);
    const link = document.createElement('a');
    link.href = url;
    let ext = img.file.name.split('.').pop() || 'jpg';
    const nameWithoutExt = img.file.name.substring(0, img.file.name.lastIndexOf('.')) || img.file.name;
    if (img.compressedBlob.type === 'image/webp') ext = 'webp';
    else if (img.compressedBlob.type === 'image/jpeg') ext = 'jpg';
    else if (img.compressedBlob.type === 'image/png') ext = 'png';
    link.download = `${nameWithoutExt}_min.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const downloadAll = async () => {
    if (!window.JSZip) { alert("Compression library not loaded yet."); return; }
    const completedImages = images.filter(img => img.status === 'done' && img.compressedBlob);
    if (completedImages.length === 0) return;
    setIsZipping(true);
    try {
      const zip = new window.JSZip();
      completedImages.forEach(img => {
        if (img.compressedBlob) {
           let ext = img.file.name.split('.').pop() || 'jpg';
           const nameWithoutExt = img.file.name.substring(0, img.file.name.lastIndexOf('.')) || img.file.name;
           if (img.compressedBlob.type === 'image/webp') ext = 'webp';
           else if (img.compressedBlob.type === 'image/jpeg') ext = 'jpg';
           const fileName = `${nameWithoutExt}_min.${ext}`;
           zip.file(fileName, img.compressedBlob);
        }
      });
      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'compressed_images.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) { console.error("Zip failed", error); alert("Failed to create zip file."); } finally { setIsZipping(false); }
  };

  const deleteImage = (id: string) => { setImages(prev => prev.filter(img => img.id !== id)); };
  const handleQualityInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = parseInt(e.target.value);
    if (isNaN(val)) val = 0; if (val > 100) val = 100; if (val < 1) val = 1;
    setSettings(prev => ({ ...prev, quality: val / 100 }));
  };

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${isDark ? 'text-slate-200' : 'text-slate-700'} font-sans antialiased overflow-hidden flex flex-col`}>
        {showPrompt && (
          <FormatPromptModal 
             onConfirm={handlePromptConfirm} 
             onCancel={() => { setShowPrompt(false); setPendingFiles([]); }}
             hasLargeImage={hasLargeImage}
             isDark={isDark}
          />
        )}

        {previewItem && previewItem.compressedBlob && (
            <ComparisonModal 
              originalUrl={previewItem.previewUrl} 
              compressedBlob={previewItem.compressedBlob} 
              onClose={() => setPreviewItem(null)}
              isDark={isDark}
            />
        )}

        {/* HEADER (standalone only) */}
        {!embedded && (
        <header className="relative z-20 h-16 flex items-center justify-between px-3 md:px-8 shrink-0" style={headerStyle}>
            <div className="flex items-center gap-2 md:gap-4">
                <button 
                  onClick={onBack} 
                  className={`w-8 h-8 md:w-10 md:h-10 rounded-full ${theme.btnBg} flex items-center justify-center transition-colors group`}
                >
                    <ArrowLeft className={`w-4 h-4 md:w-5 md:h-5 ${theme.textSecondary} group-hover:${theme.textHighlight}`} />
                </button>
                <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2 md:gap-3`}>
                   <div className={`p-1.5 md:p-2 rounded-xl border shadow-sm ${isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-black/5 border-black/5 text-slate-900'}`}>
                     <ImageIcon className="w-4 h-4 md:w-5 md:h-5" />
                   </div>
                   <span className="whitespace-nowrap">图片压缩工具</span>
                </h1>
            </div>
            
            <div className="shrink-0">
              <LiquidSegmented
                value={settings.format}
                onChange={(fmt) => setSettings(s => ({ ...s, format: fmt }))}
                isDark={isDark}
                fullWidth={false}
                size="xs"
                options={[
                  { value: 'original', label: '原格式' },
                  { value: 'webp', label: 'WebP' },
                  { value: 'jpeg', label: 'JPG' },
                ]}
              />
            </div>
        </header>
        )}

        {/* SPLIT WORKSPACE: LEFT SETTINGS + RIGHT PREVIEW */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden">
          <input type="file" multiple accept="image/*" className="hidden" ref={fileInputRef} onChange={(e) => handleFiles(e.target.files)} />

          {/* LEFT: SETTINGS PANEL */}
          <aside
            className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 border-t lg:border-t-0 lg:border-r ${theme.border} max-h-[48%] lg:max-h-none lg:h-full overflow-y-auto no-scrollbar rounded-none`}
            style={panelStyle}
          >
            <div className="p-4 md:px-5 md:pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-5 space-y-4">
              <CollapsibleSection title={`图片队列 · ${images.length}`} isDark={isDark} noDivider>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`flex-1 h-9 px-3 rounded-[9px] text-xs font-medium flex items-center justify-center gap-1.5 ${theme.btnBg}`}
                  >
                    <Plus size={14} strokeWidth={1.75} />
                    <span>添加图片</span>
                  </button>
                  {images.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setImages([])}
                      className={`h-9 px-3 rounded-[9px] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                        isDark ? 'bg-red-500/12 hover:bg-red-500/20 text-red-400' : 'bg-red-500/[0.08] hover:bg-red-500/[0.14] text-red-600'
                      }`}
                    >
                      <Trash2 size={14} strokeWidth={1.75} />
                      <span>清空</span>
                    </button>
                  )}
                </div>
              </CollapsibleSection>

              <CollapsibleSection title="输出格式" isDark={isDark}>
                <LiquidSegmented
                  value={settings.format}
                  onChange={(fmt) => setSettings(s => ({ ...s, format: fmt }))}
                  isDark={isDark}
                  options={[
                    { value: 'original', label: '原格式' },
                    { value: 'webp', label: 'WebP' },
                    { value: 'jpeg', label: 'JPG' },
                  ]}
                />
              </CollapsibleSection>

              <CollapsibleSection title="压缩参数" isDark={isDark} contentClassName="pt-3 space-y-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className={`text-xs ${theme.textSecondary}`}>压缩质量</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={Math.round(settings.quality * 100)}
                        onChange={handleQualityInputChange}
                        className={`w-14 h-9 px-2 rounded-[10px] text-center text-xs font-mono ${theme.inputBg}`}
                      />
                      <span className={`text-xs ${theme.textSecondary}`}>%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="0.01"
                    max="1.0"
                    step="0.01"
                    value={settings.quality}
                    onChange={(e) => setSettings(prev => ({ ...prev, quality: parseFloat(e.target.value) }))}
                    className={flatSliderClass(isDark)}
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <label className={theme.textSecondary}>尺寸缩放</label>
                    <span className={`font-mono ${theme.textHighlight}`}>{Math.round(settings.scale * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="1.0"
                    step="0.05"
                    value={settings.scale}
                    onChange={(e) => setSettings(prev => ({ ...prev, scale: parseFloat(e.target.value) }))}
                    className={flatSliderClass(isDark)}
                  />
                </div>
              </CollapsibleSection>

              <div className={`pt-4 border-t ${theme.border}`}>
                <button
                  type="button"
                  onClick={downloadAll}
                  disabled={isZipping || images.filter(i => i.status === 'done').length === 0}
                  className={`w-full h-10 rounded-[10px] text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none ${theme.primaryBtnBg}`}
                >
                  {isZipping ? <Loader2 size={16} className="animate-spin" /> : <Package size={16} strokeWidth={1.75} />}
                  <span>{isZipping ? '打包中...' : '打包下载'}</span>
                </button>
              </div>
            </div>
          </aside>

          {/* RIGHT: PREVIEW & FILE LIST */}
          <main
            className={`flex-1 min-h-0 min-w-0 flex flex-col order-1 lg:order-2 px-3 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:px-4 sm:pb-4 sm:pt-[calc(1rem+env(safe-area-inset-top,0px))] lg:p-8 rounded-none ${
              images.length === 0 ? 'overflow-hidden' : 'overflow-y-auto mobile-no-scrollbar custom-scrollbar'
            }`}
            style={previewStyle}
          >
            {images.length === 0 ? (
                <div 
                  className={`flex-1 min-h-0 w-full rounded-[16px] p-4 sm:p-6 flex flex-col items-center justify-center transition-colors cursor-pointer ${
                    isDragging
                      ? (isDark ? 'bg-white/[0.08] border border-white/30' : 'bg-black/[0.06] border border-black/25')
                      : (isDark ? 'hover:bg-white/[0.03]' : 'hover:bg-black/[0.02]')
                  }`}
                  style={isDragging ? undefined : emptyStateStyle}
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setIsDragging(false); handleFiles(e.dataTransfer.files); }}
                  onClick={() => fileInputRef.current?.click()}
                >
                    <div className={`p-3.5 lg:p-5 ${theme.bgCard} rounded-full mb-3 lg:mb-5`}>
                       <Upload className={`w-7 h-7 lg:w-9 lg:h-9 ${theme.textMain}`} strokeWidth={1.5} />
                    </div>
                    <p className={`text-base lg:text-lg font-semibold ${theme.textHighlight} mb-1.5 text-center`}>
                      <span className="lg:hidden">点击上传图片</span>
                      <span className="hidden lg:inline">点击或拖拽上传图片</span>
                    </p>
                    <p className={`text-xs ${theme.textSecondary} text-center`}>
                      <span className="lg:hidden">支持批量选择 JPG、PNG、WebP 格式</span>
                      <span className="hidden lg:inline">支持批量上传 JPG、PNG、WebP 格式</span>
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                   {images.map(img => (
                      <div key={img.id} className={`relative rounded-[12px] p-3.5 flex items-center gap-3.5 transition-colors ${theme.bgCard}`}>
                         <div className={`relative w-20 h-20 shrink-0 rounded-[9px] ${isDark ? 'bg-black/25' : 'bg-black/[0.06]'} overflow-hidden group/thumb`}>
                            <img src={img.previewUrl} alt="preview" className="w-full h-full object-cover" />
                            {img.status === 'done' && (
                              <button type="button" onClick={() => setPreviewItem(img)} className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity cursor-pointer">
                                <Eye className="text-white w-5 h-5" />
                              </button>
                            )}
                         </div>

                         <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                            <h3 className={`text-sm font-medium ${theme.textHighlight} truncate`} title={img.name}>{img.name}</h3>
                            <div className={`text-xs ${theme.textSecondary} font-mono flex items-center gap-1.5`}>
                               <span>{formatSize(img.originalSize)}</span>
                               {img.status === 'done' && <span className="opacity-50">→</span>}
                               {img.status === 'done' && <span className={theme.textMain}>{formatSize(img.compressedSize || 0)}</span>}
                            </div>
                            
                            {img.status === 'done' ? (
                               <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${isDark ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-500/10 text-emerald-600'}`}>
                                    -{Math.round((1 - (img.compressedSize || 0) / img.originalSize) * 100)}%
                                  </span>
                                  <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded uppercase ${isDark ? 'bg-white/[0.08] text-white/60' : 'bg-black/[0.06] text-[#6c6c75]'}`}>
                                     {img.compressedBlob?.type.split('/')[1].replace('jpeg', 'jpg')}
                                  </span>
                               </div>
                            ) : (
                               <div className="mt-1 w-full">
                                  <div className={`flex items-center gap-1.5 text-xs ${theme.textSecondary} mb-1`}>
                                      <Loader2 size={12} className="animate-spin" />
                                      处理中...
                                  </div>
                                  <div className={`h-1 w-full ${isDark ? 'bg-white/10' : 'bg-black/10'} rounded-full overflow-hidden`}>
                                     <div className={`h-full ${isDark ? 'bg-white/50' : 'bg-black/45'} w-1/2 animate-[shimmer_1.5s_infinite_linear] rounded-full origin-left`} />
                                  </div>
                               </div>
                            )}
                         </div>

                         <div className="flex flex-col gap-1 shrink-0">
                             <button type="button" onClick={() => deleteImage(img.id)} className={`w-7 h-7 flex items-center justify-center rounded-[7px] ${theme.deleteBtnText} ${theme.deleteBtnHover} transition-colors`} title="删除">
                                <Trash2 size={14} strokeWidth={1.75} />
                             </button>
                             <button type="button" onClick={() => downloadImage(img)} disabled={img.status !== 'done'} className={`w-7 h-7 flex items-center justify-center rounded-[7px] ${theme.deleteBtnText} ${theme.hoverBg} transition-colors disabled:opacity-30`} title="下载">
                                <Download size={14} strokeWidth={1.75} />
                             </button>
                         </div>
                      </div>
                   ))}
                </div>
            )}
            <style>{`@keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(200%); } }`}</style>
          </main>
        </div>
    </div>
  );
};

export default ImageCompressor;
