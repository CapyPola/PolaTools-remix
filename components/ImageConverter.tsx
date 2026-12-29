import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowLeftRight,
  Upload,
  Download,
  Trash2,
  Eye,
  X,
  Loader2,
  Layers,
  Check,
  Maximize,
  Minimize,
} from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
  glassFullscreenBackdropStyle,
  FULLSCREEN_CLOSE_BTN_CLASS,
  fullscreenContentAnimClass,
  flatSurfaceClass,
  flatSliderClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { CollapsibleSection } from './CollapsibleSection';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassColorPicker } from './GlassColorPicker';
import {
  CONVERT_FORMATS,
  ICO_AVAILABLE_SIZES,
  ConvertOutputFormat,
  IcoSize,
  formatBytes,
  detectSourceFormat,
  canvasSupportsMime,
  convertImageElement,
} from '../utils/imageFormatEncoders';

declare global {
  interface Window {
    JSZip: any;
  }
}

interface ImageConverterProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

interface ConvertItem {
  id: string;
  file: File;
  sourceUrl: string;
  sourceFormat: string;
  origW: number;
  origH: number;
  convertedUrl: string | null;
  convertedBlob: Blob | null;
  convertedExt: string;
  convertedW: number;
  convertedH: number;
  status: 'idle' | 'converting' | 'done' | 'error';
  error?: string;
}

const CHECKER_BG_STYLE = {
  backgroundImage:
    'url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMUlEQVQ4T2NkYGAQYcAP3uCTZhw1gGGYhAGBZIA/nYDCgBDAm9BGDWAAjyQc6GkKDADLnyDweK7sJWAAAAAASUVORK5CYII=")',
  backgroundRepeat: 'repeat' as const,
};

const loadHtmlImage = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const makeId = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const ImageConverter: React.FC<ImageConverterProps> = ({ onBack, isDark, embedded = false }) => {
  const [items, setItems] = useState<ConvertItem[]>([]);
  const [targetFormat, setTargetFormat] = useState<ConvertOutputFormat>('webp');
  const [qualityMap, setQualityMap] = useState<Record<'jpeg' | 'webp' | 'avif', number>>({
    webp: 0.75,
    jpeg: 0.80,
    avif: 0.58,
  });
  const [scale, setScale] = useState(1);
  const [bgColor, setBgColor] = useState('#ffffff');
  const [icoSizes, setIcoSizes] = useState<IcoSize[]>([16, 32, 48, 256]);
  const [icoFit, setIcoFit] = useState<'contain' | 'cover'>('contain');
  const [icoRadiusPct, setIcoRadiusPct] = useState(0);

  const [isDragging, setIsDragging] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [isPreviewVisible, setIsPreviewVisible] = useState(false);
  const [avifSupported, setAvifSupported] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<ConvertItem[]>([]);
  const convertSeqRef = useRef(0);
  itemsRef.current = items;

  useEffect(() => {
    setAvifSupported(canvasSupportsMime('image/avif'));
    return () => {
      itemsRef.current.forEach((it) => {
        URL.revokeObjectURL(it.sourceUrl);
        if (it.convertedUrl) URL.revokeObjectURL(it.convertedUrl);
      });
    };
  }, []);

  const currentMeta = CONVERT_FORMATS.find((f) => f.id === targetFormat) || CONVERT_FORMATS[0];
  const quality =
    targetFormat === 'jpeg' || targetFormat === 'webp' || targetFormat === 'avif'
      ? qualityMap[targetFormat]
      : 0.80;

  const theme = {
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/55' : 'text-[#6e6e78]',
    border: flatDividerClass(isDark),
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtn: flatPrimaryBtnClass(isDark),
    surface: flatSurfaceClass(isDark),
  };
  const rangeCls = flatSliderClass(isDark);

  const runConversionForAll = useCallback(
    async (list: ConvertItem[]) => {
      const seq = ++convertSeqRef.current;
      if (list.length === 0) return;

      setNoticeMsg(null);
      setItems((prev) =>
        prev.map((it) =>
          list.some((t) => t.id === it.id) ? { ...it, status: 'converting', error: undefined } : it
        )
      );

      for (const item of list) {
        if (convertSeqRef.current !== seq) return;
        const img = await loadHtmlImage(item.sourceUrl);
        if (convertSeqRef.current !== seq) return;

        if (!img) {
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id ? { ...it, status: 'error', error: '无法解析该图片文件' } : it
            )
          );
          continue;
        }

        try {
          const result = await convertImageElement(img, targetFormat, {
            quality,
            scale,
            bgColor,
            icoSizes,
            icoFit,
            icoRadiusPct,
            sourceFile: item.file,
          });
          if (convertSeqRef.current !== seq) return;

          const previewUrl = URL.createObjectURL(result.previewBlob);
          setItems((prev) =>
            prev.map((it) => {
              if (it.id !== item.id) return it;
              if (it.convertedUrl) URL.revokeObjectURL(it.convertedUrl);
              return {
                ...it,
                origW: img.naturalWidth || it.origW,
                origH: img.naturalHeight || it.origH,
                convertedUrl: previewUrl,
                convertedBlob: result.blob,
                convertedExt: result.ext,
                convertedW: result.width,
                convertedH: result.height,
                status: 'done',
                error: undefined,
              };
            })
          );
        } catch (err) {
          if (convertSeqRef.current !== seq) return;
          const msg = err instanceof Error ? err.message : '转换失败';
          setItems((prev) =>
            prev.map((it) => (it.id === item.id ? { ...it, status: 'error', error: msg } : it))
          );
          setNoticeMsg(msg);
        }
      }
    },
    [targetFormat, quality, scale, bgColor, icoSizes, icoFit, icoRadiusPct]
  );

  // Re-convert smoothly whenever output parameters change
  useEffect(() => {
    if (itemsRef.current.length === 0) return;
    const timer = setTimeout(() => {
      void runConversionForAll(itemsRef.current);
    }, 120);
    return () => clearTimeout(timer);
  }, [runConversionForAll]);

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif|ico)$/i.test(f.name)
    );
    if (incoming.length === 0) {
      setNoticeMsg('请选择有效的图片文件（支持 PNG、JPG、WebP、ICO、BMP、AVIF、SVG、GIF）。');
      return;
    }

    setNoticeMsg(null);
    const created: ConvertItem[] = incoming.map((file) => ({
      id: makeId(),
      file,
      sourceUrl: URL.createObjectURL(file),
      sourceFormat: detectSourceFormat(file),
      origW: 0,
      origH: 0,
      convertedUrl: null,
      convertedBlob: null,
      convertedExt: currentMeta.ext,
      convertedW: 0,
      convertedH: 0,
      status: 'converting',
    }));

    setItems((prev) => {
      const next = [...prev, ...created];
      setTimeout(() => {
        void runConversionForAll(created);
      }, 0);
      return next;
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      addFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const found = prev.find((it) => it.id === id);
      if (found) {
        URL.revokeObjectURL(found.sourceUrl);
        if (found.convertedUrl) URL.revokeObjectURL(found.convertedUrl);
      }
      return prev.filter((it) => it.id !== id);
    });
  };

  const clearAll = () => {
    itemsRef.current.forEach((it) => {
      URL.revokeObjectURL(it.sourceUrl);
      if (it.convertedUrl) URL.revokeObjectURL(it.convertedUrl);
    });
    setItems([]);
    setNoticeMsg(null);
  };

  const toggleIcoSize = (size: IcoSize) => {
    setIcoSizes((prev) => {
      if (prev.includes(size)) {
        if (prev.length === 1) return prev;
        return prev.filter((s) => s !== size);
      }
      return [...prev, size].sort((a, b) => a - b);
    });
  };

  const buildDownloadName = (item: ConvertItem) => {
    const base = item.file.name.replace(/\.[^.]+$/, '') || 'image';
    return `${base}.${item.convertedExt}`;
  };

  const downloadSingle = (item: ConvertItem) => {
    if (!item.convertedBlob) return;
    const url = URL.createObjectURL(item.convertedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildDownloadName(item);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadBatchZip = async () => {
    const doneItems = items.filter((it) => it.status === 'done' && it.convertedBlob);
    if (doneItems.length === 0 || isZipping) return;

    if (doneItems.length === 1) {
      downloadSingle(doneItems[0]);
      return;
    }

    if (!window.JSZip) {
      setNoticeMsg('打包组件尚未加载完成，请稍后重试或单张下载。');
      return;
    }

    setIsZipping(true);
    try {
      const zip = new window.JSZip();
      const used = new Map<string, number>();
      for (const item of doneItems) {
        if (!item.convertedBlob) continue;
        const raw = buildDownloadName(item);
        const count = used.get(raw) || 0;
        used.set(raw, count + 1);
        const finalName =
          count === 0 ? raw : raw.replace(/(\.[^.]+)$/, `_${count + 1}$1`);
        zip.file(finalName, item.convertedBlob);
      }
      const content = (await zip.generateAsync({ type: 'blob' })) as Blob;
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = `converted_${targetFormat}_${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setIsZipping(false);
    }
  };

  const openPreview = (item: ConvertItem) => {
    const url = item.convertedUrl || item.sourceUrl;
    if (!url) return;
    setIsPreviewVisible(false);
    setPreviewSrc(url);
  };

  const closePreview = () => {
    setIsPreviewVisible(false);
    setTimeout(() => setPreviewSrc(null), 260);
  };

  const readyCount = items.filter((it) => it.status === 'done' && it.convertedBlob).length;
  const totalOrig = items.reduce((s, it) => s + it.file.size, 0);
  const totalNew = items.reduce((s, it) => s + (it.convertedBlob?.size || 0), 0);
  const totalDeltaPct =
    totalOrig > 0 && readyCount > 0 ? Math.round(((totalNew - totalOrig) / totalOrig) * 100) : 0;

  return (
    <div
      className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-y-auto no-scrollbar lg:overflow-hidden bg-transparent`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Fullscreen Preview Modal */}
      {previewSrc && (
        <div
          data-mobile-ignore-scroll="true"
          style={glassFullscreenBackdropStyle(isDark)}
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${
            isPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onClick={closePreview}
        >
          <button
            type="button"
            onClick={closePreview}
            className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
            aria-label="关闭全屏预览"
          >
            <X size={24} />
          </button>
          <img
            src={previewSrc}
            alt="转换结果预览"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onLoad={() => setIsPreviewVisible(true)}
            onClick={(e) => e.stopPropagation()}
            className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm select-none [-webkit-user-drag:none] ${fullscreenContentAnimClass(isPreviewVisible)}`}
          />
        </div>
      )}

      {/* Standalone Header */}
      {!embedded && (
        <header
          className="relative z-20 h-16 flex items-center justify-between px-3 md:px-8 shrink-0 sticky top-0 lg:static"
          style={glassHeaderStyle(isDark)}
        >
          <div className="flex items-center gap-2 md:gap-4">
            <button
              type="button"
              onClick={onBack}
              className={`w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center transition-all hover:scale-105 active:scale-95 ${theme.btnBg}`}
            >
              <ArrowLeft className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2.5`}>
              <ArrowLeftRight className="w-5 h-5" />
              <span>图片格式转换</span>
            </h1>
          </div>
          <button
            type="button"
            onClick={downloadBatchZip}
            disabled={readyCount === 0 || isZipping}
            className={`h-8 px-3.5 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
          >
            {isZipping ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            <span>{readyCount > 1 ? `打包下载 (${readyCount})` : '下载'}</span>
          </button>
        </header>
      )}

      <main className="grow shrink-0 lg:min-h-0 lg:flex-1 flex flex-col lg:flex-row lg:overflow-hidden">
        {/* LEFT SIDEBAR */}
        <div
          className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col border-b lg:border-b-0 lg:border-r ${theme.border} lg:overflow-y-auto no-scrollbar relative z-10 rounded-none`}
          style={glassPanelStyle(isDark)}
        >
          <div className="p-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] md:p-6 lg:pt-6 space-y-5">
            {/* 上传图片 */}
            <CollapsibleSection title="上传图片" isDark={isDark} noDivider>
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`border border-dashed ${
                  isDragging
                    ? isDark
                      ? 'border-white/50 bg-white/[0.12]'
                      : 'border-black/40 bg-black/[0.08]'
                    : isDark
                      ? 'border-white/15 hover:border-white/30'
                      : 'border-black/15 hover:border-black/30'
                } rounded-[12px] p-5 flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-2`}
              >
                <div className={`p-2.5 rounded-full ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                  <Upload size={18} strokeWidth={1.75} className={theme.textMain} />
                </div>
                <div className="flex flex-col">
                  <span className={`text-xs font-semibold ${theme.textMain}`}>点击或拖拽添加图片</span>
                  <span className="text-[10px] opacity-50 mt-0.5">
                    支持 PNG / JPG / WebP / ICO / BMP / AVIF / SVG / GIF
                  </span>
                </div>
                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  className="hidden"
                  onChange={handleFileChange}
                  accept="image/*,.ico,.bmp,.avif,.svg,.webp"
                />
              </div>
            </CollapsibleSection>

            {/* 目标格式 */}
            <CollapsibleSection title="目标格式" isDark={isDark}>
              <div className="grid grid-cols-4 gap-1.5">
                {CONVERT_FORMATS.map((fmt) => {
                  const active = targetFormat === fmt.id;
                  const disabled = fmt.id === 'avif' && !avifSupported;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setTargetFormat(fmt.id)}
                      className={`h-8 rounded-[8px] text-[11px] font-semibold tracking-wide transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                        active ? theme.primaryBtn : theme.btnBg
                      }`}
                      title={disabled ? '当前浏览器不支持 AVIF 编码' : fmt.description}
                    >
                      {fmt.label}
                    </button>
                  );
                })}
              </div>
              <p className={`text-[11px] opacity-55 mt-2 ${theme.textMain}`}>
                {currentMeta.description}
              </p>
            </CollapsibleSection>

            {/* 格式参数 */}
            <CollapsibleSection title="格式参数" isDark={isDark}>
              <AnimatePresence mode="wait" initial={false}>
                {targetFormat === 'ico' ? (
                  <motion.div
                    key="ico-options"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-4"
                  >
                    <div className="space-y-2">
                      <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                        <span>包含尺寸（可多选）</span>
                        <span className="font-mono">{icoSizes.length} 项</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {ICO_AVAILABLE_SIZES.map((s) => {
                          const checked = icoSizes.includes(s);
                          return (
                            <button
                              key={s}
                              type="button"
                              onClick={() => toggleIcoSize(s)}
                              className={`h-8 rounded-[8px] text-[11px] font-mono inline-flex items-center justify-center gap-1 transition-colors ${
                                checked ? theme.primaryBtn : theme.btnBg
                              }`}
                            >
                              {checked && <Check size={11} strokeWidth={2.5} />}
                              <span>{s}×{s}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className={`text-[11px] opacity-65 block ${theme.textMain}`}>方形构图</span>
                      <LiquidSegmented
                        isDark={isDark}
                        value={icoFit}
                        onChange={setIcoFit}
                        options={[
                          { value: 'contain', label: '适应留白', icon: <Minimize size={13} strokeWidth={1.75} /> },
                          { value: 'cover', label: '居中裁切', icon: <Maximize size={13} strokeWidth={1.75} /> },
                        ]}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                        <span>圆角裁切</span>
                        <span className="font-mono">{icoRadiusPct}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="50"
                        step="1"
                        value={icoRadiusPct}
                        onChange={(e) => setIcoRadiusPct(parseInt(e.target.value, 10))}
                        className={rangeCls}
                      />
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={`std-options-${currentMeta.supportsQuality ? 'q' : 'noq'}-${currentMeta.supportsAlpha ? 'a' : 'noa'}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-4"
                  >
                    {currentMeta.supportsQuality && (
                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>导出质量</span>
                          <span className="font-mono">{Math.round(quality * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0.1"
                          max="1"
                          step="0.01"
                          value={quality}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (targetFormat === 'jpeg' || targetFormat === 'webp' || targetFormat === 'avif') {
                              setQualityMap((prev) => ({ ...prev, [targetFormat]: val }));
                            }
                          }}
                          className={rangeCls}
                        />
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                        <span>尺寸缩放</span>
                        <span className="font-mono">{Math.round(scale * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="2"
                        step="0.05"
                        value={scale}
                        onChange={(e) => setScale(parseFloat(e.target.value))}
                        className={rangeCls}
                      />
                    </div>

                    {!currentMeta.supportsAlpha && (
                      <div className="space-y-2">
                        <span className={`text-[11px] opacity-65 block ${theme.textMain}`}>透明底填充色</span>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <GlassColorPicker value={bgColor} onChange={setBgColor} isDark={isDark} />
                            <span className="text-[11px] font-mono opacity-75 uppercase">{bgColor}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setBgColor('#ffffff')}
                              className={`h-7 px-2.5 rounded-[7px] text-[10px] font-medium ${theme.btnBg}`}
                            >
                              白底
                            </button>
                            <button
                              type="button"
                              onClick={() => setBgColor('#000000')}
                              className={`h-7 px-2.5 rounded-[7px] text-[10px] font-medium ${theme.btnBg}`}
                            >
                              黑底
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </CollapsibleSection>

            {/* 统计 */}
            {items.length > 0 && (
              <CollapsibleSection title="转换统计" isDark={isDark}>
                <div className={`rounded-[12px] p-3 space-y-2 text-[11px] ${theme.surface}`}>
                  <div className="flex justify-between">
                    <span className={theme.textMuted}>文件数量</span>
                    <span className="font-mono">{readyCount} / {items.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={theme.textMuted}>原始总大小</span>
                    <span className="font-mono">{formatBytes(totalOrig)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={theme.textMuted}>转换后总大小</span>
                    <span className="font-mono">
                      {formatBytes(totalNew)}{' '}
                      {readyCount > 0 && (
                        <span className={totalDeltaPct <= 0 ? 'text-emerald-500' : 'text-amber-500'}>
                          ({totalDeltaPct > 0 ? `+${totalDeltaPct}%` : `${totalDeltaPct}%`})
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </CollapsibleSection>
            )}
          </div>
        </div>

        {/* RIGHT PREVIEW GRID */}
        <div className="relative grow shrink-0 lg:flex-1 lg:shrink lg:min-h-0 min-w-0 flex flex-col min-h-[400px] rounded-none">
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-0">
            <div
              className="sticky top-0 w-full h-[var(--app-height,100dvh)] max-h-full lg:h-full"
              style={glassPreviewStyle(isDark)}
            />
          </div>
          <div className="relative z-10 grow shrink-0 lg:flex-1 lg:shrink lg:min-h-0 flex flex-col lg:overflow-y-auto p-3 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:p-4 sm:pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:p-0 mobile-no-scrollbar custom-scrollbar">
          {embedded && (
            <div className="flex items-center justify-between px-1 pb-3 lg:px-8 lg:pt-6 lg:pb-2 shrink-0 gap-2">
              <span className={`text-xs font-semibold tracking-wide ${theme.textMain} opacity-70`}>
                转换预览{items.length > 0 ? ` (${items.length})` : ''}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={items.length === 0}
                  className={`h-8 px-3 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${theme.btnBg}`}
                >
                  <Trash2 size={13} />
                  <span>清空</span>
                </button>
                <button
                  type="button"
                  onClick={downloadBatchZip}
                  disabled={readyCount === 0 || isZipping}
                  className={`h-8 px-3.5 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                >
                  {isZipping ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                  <span>{readyCount > 1 ? `打包下载 (${readyCount})` : '下载'}</span>
                </button>
              </div>
            </div>
          )}

          {noticeMsg && (
            <div
              className={`mx-1 mb-3 lg:mx-8 lg:mt-2 lg:mb-0 px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-3 border ${
                isDark
                  ? 'bg-red-500/15 border-red-400/30 text-red-200'
                  : 'bg-red-500/10 border-red-500/25 text-red-700'
              }`}
            >
              <span>{noticeMsg}</span>
              <button
                type="button"
                onClick={() => setNoticeMsg(null)}
                className="shrink-0 opacity-70 hover:opacity-100 transition-opacity"
                aria-label="关闭提示"
              >
                <X size={14} />
              </button>
            </div>
          )}

          <div className="flex-1 flex flex-col lg:px-8 lg:pt-4 lg:pb-8">
            {items.length === 0 ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`flex-1 w-full flex flex-col items-center justify-center opacity-45 hover:opacity-65 transition-opacity cursor-pointer select-none min-h-[300px] ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                <Layers size={60} strokeWidth={1} className="mb-4" />
                <p className="text-base font-light text-center">点击或拖拽图片到此区域开始转换</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 auto-rows-max pb-20">
                {items.map((item) => {
                  const deltaPct =
                    item.convertedBlob && item.file.size > 0
                      ? Math.round(((item.convertedBlob.size - item.file.size) / item.file.size) * 100)
                      : 0;
                  return (
                    <div
                      key={item.id}
                      className={`group rounded-2xl overflow-hidden border ${theme.border} ${theme.surface} flex flex-col transition-transform duration-200 hover:-translate-y-0.5`}
                    >
                      <div
                        className="relative aspect-[4/3] w-full flex items-center justify-center overflow-hidden p-3"
                        style={currentMeta.supportsAlpha ? CHECKER_BG_STYLE : { backgroundColor: bgColor }}
                      >
                        {item.convertedUrl || item.sourceUrl ? (
                          <img
                            src={item.convertedUrl || item.sourceUrl}
                            alt={item.file.name}
                            draggable={false}
                            className="max-w-full max-h-full object-contain select-none"
                          />
                        ) : null}

                        {item.status === 'converting' && (
                          <div className="absolute inset-0 bg-black/35 backdrop-blur-[2px] flex items-center justify-center">
                            <Loader2 size={22} className="animate-spin text-white" />
                          </div>
                        )}

                        <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2.5 backdrop-blur-[2px]">
                          <button
                            type="button"
                            onClick={() => openPreview(item)}
                            className="p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
                            title="放大预览"
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadSingle(item)}
                            disabled={item.status !== 'done' || !item.convertedBlob}
                            className="p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-40 transition-colors"
                            title="下载"
                          >
                            <Download size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="p-2.5 rounded-full bg-red-500/25 text-red-200 hover:bg-red-500/45 transition-colors"
                            title="移除"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>

                      <div className="p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-medium truncate ${theme.textHighlight}`} title={item.file.name}>
                            {item.file.name}
                          </span>
                          <span
                            className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                              isDark ? 'bg-white/[0.1] text-white/85' : 'bg-black/[0.07] text-[#141416]'
                            }`}
                          >
                            {item.sourceFormat} → {currentMeta.label}
                          </span>
                        </div>

                        {item.status === 'error' ? (
                          <div className="text-[11px] text-red-500 truncate">{item.error || '转换失败'}</div>
                        ) : (
                          <div className="flex items-center justify-between text-[11px] font-mono opacity-70">
                            <span>
                              {item.convertedW > 0
                                ? targetFormat === 'ico'
                                  ? `${icoSizes.length} 种尺寸`
                                  : `${item.convertedW}×${item.convertedH}`
                                : '处理中...'}
                            </span>
                            <span>
                              {item.convertedBlob ? (
                                <>
                                  {formatBytes(item.convertedBlob.size)}{' '}
                                  <span className={deltaPct <= 0 ? 'text-emerald-500' : 'text-amber-500'}>
                                    {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                                  </span>
                                </>
                              ) : (
                                formatBytes(item.file.size)
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default ImageConverter;
