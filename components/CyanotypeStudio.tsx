import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion, Reorder } from 'framer-motion';
import {
  ArrowLeft,
  Upload,
  Download,
  Trash2,
  Eye,
  X,
  Loader2,
  RotateCcw,
  SunMedium,
  SlidersHorizontal,
  Sparkles,
  FileDown,
  Save,
  Crosshair,
  BookOpen,
} from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
  glassFloatingBtnStyle,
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
import { LiquidSegmented, LiquidChipGrid } from './LiquidSegmented';
import { GlassSwitch } from './GlassSwitch';
import { MobileDraggableQueue, QUEUE_REORDER_SPRING } from './MobileDraggableQueue';
import {
  autoDetectK101Target,
  createDemoCyanotypeProfile,
  CyanotypeProfile,
  INTENT_PERCEPTUAL,
  INTENT_RELATIVE,
  renderPlateK,
  RenderIntent,
  renderSoftProof,
  suggestedLight,
} from '../utils/cyanotype/core';
import { combineA5Profile, detectA5CmykChart } from '../utils/cyanotype/mixed';
import {
  cutLinePdfOps,
  MM,
  PairingMode,
  PaperConfig,
  PaperKind,
  planPaperLayout,
  SizingMode,
} from '../utils/cyanotype/paper';
import {
  DeviceCmykPdfWriter,
  encodeCmykTiff,
  kPlateToCmyk,
  PdfPlacement,
  triggerBlobDownload,
} from '../utils/cyanotype/pdfWriter';
import {
  computeMaskTables,
  renderInkPreview,
  renderStackProof,
  stackRegistrationPdfOps,
  validateStackProfiles,
} from '../utils/cyanotype/stacking';
import { PointEditorModal, ManualLocatorModal } from './cyanotype/CalibrationEditorModal';
import { CmykMixerModal, LampModal, TargetsGuideModal } from './cyanotype/LampAndMixerModals';

const MotionReorderGroup = Reorder.Group as unknown as React.ComponentType<any>;
const MotionReorderItem = Reorder.Item as unknown as React.ComponentType<any>;

interface CyanotypeStudioProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

interface PhotoQueueItem {
  id: string;
  name: string;
  sourceUrl: string;
  isSample?: boolean;
  imgElement: HTMLImageElement | null;
  thumbUrl: string;
  width: number;
  height: number;
}

type StudioMode = 'standard' | 'stack';
type RegularViewMode = 'proof' | 'lamp' | 'negative';
type StackViewMode = 'proof' | 'lamp' | 'base' | 'mask1' | 'mask2';
type ExportFmt = 'pdf' | 'tiff' | 'proof_png';

const makeId = () => `cs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const loadImageElement = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const imageToImageData = (img: HTMLImageElement, maxDim: number): ImageData => {
  const w = img.naturalWidth || img.width || 1;
  const h = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, cw, ch);
  return ctx.getImageData(0, 0, cw, ch);
};

const createMiniThumbUrl = (img: HTMLImageElement, maxDim = 180): string => {
  const w = img.naturalWidth || img.width || 1;
  const h = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d');
  if (!ctx) return img.src;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  try {
    return c.toDataURL('image/jpeg', 0.8);
  } catch {
    return img.src;
  }
};

const CyanotypeStudio: React.FC<CyanotypeStudioProps> = ({
  onBack,
  isDark,
  embedded = false,
}) => {
  // ---- Top mode: Regular digital negative vs Multi-sheet stacking ----
  const [studioMode, setStudioMode] = useState<StudioMode>('standard');

  // ---- Calibration profiles (regular mode) ----
  const [profiles, setProfiles] = useState<CyanotypeProfile[]>(() => [
    createDemoCyanotypeProfile('prussian_classic'),
    createDemoCyanotypeProfile('solarized_deep'),
    createDemoCyanotypeProfile('tea_tannin'),
  ]);
  const [activeProfileIdx, setActiveProfileIdx] = useState(0);
  const activeProfile = profiles[activeProfileIdx] || profiles[0];

  // ---- Stacking profiles (2 or 3 pure-K films) ----
  const [stackProfiles, setStackProfiles] = useState<(CyanotypeProfile | null)[]>(() => [
    createDemoCyanotypeProfile('prussian_classic'),
    createDemoCyanotypeProfile('stack_layer2'),
    null,
  ]);
  const [stackKnee, setStackKnee] = useState(70);
  const [stackStrength, setStackStrength] = useState(100);
  const [stackSharpen, setStackSharpen] = useState(false);
  const [stackViewMode, setStackViewMode] = useState<StackViewMode>('proof');

  // ---- Shared print / tone / paper options ----
  const [intent, setIntent] = useState<RenderIntent>(INTENT_RELATIVE);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [mirror, setMirror] = useState(false);
  const [regularViewMode, setRegularViewMode] = useState<RegularViewMode>('proof');
  const [dpi, setDpi] = useState<number>(300);
  const [exportFmt, setExportFmt] = useState<ExportFmt>('pdf');
  const [paperKind, setPaperKind] = useState<PaperKind>('A4');
  const [sizingMode, setSizingMode] = useState<SizingMode>('shrink');
  const [pairing, setPairing] = useState<PairingMode>('single');
  const [marginMm, setMarginMm] = useState(10);

  // ---- Image queue ----
  const [items, setItems] = useState<PhotoQueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isMobileQueueOpen, setIsMobileQueueOpen] = useState(true);
  const [mobileQueueCutPx, setMobileQueueCutPx] = useState(0);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  // ---- UI state ----
  const [isDragging, setIsDragging] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [noticeType, setNoticeType] = useState<'error' | 'info'>('info');

  // ---- Modals ----
  const [isPointEditorOpen, setIsPointEditorOpen] = useState(false);
  const [isLampModalOpen, setIsLampModalOpen] = useState(false);
  const [isMixerOpen, setIsMixerOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [manualLocator, setManualLocator] = useState<{
    dataUrl: string;
    width: number;
    height: number;
    filename: string;
    targetSlot?: 'regular' | 0 | 1 | 2;
  } | null>(null);

  // ---- Fullscreen lightbox ----
  const [fullPreviewSrc, setFullPreviewSrc] = useState<string | null>(null);
  const [isFullPreviewVisible, setIsFullPreviewVisible] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const targetInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const a5InputRef = useRef<HTMLInputElement>(null);
  const stackSlotInputRef = useRef<HTMLInputElement>(null);
  const pendingStackSlotRef = useRef<0 | 1 | 2>(0);
  const canvasARef = useRef<HTMLCanvasElement>(null);
  const canvasBRef = useRef<HTMLCanvasElement>(null);
  const activeLayerRef = useRef<'A' | 'B'>('A');
  const hasDrawnOnceRef = useRef(false);
  const lastRenderedItemIdRef = useRef<string | null>(null);
  const hasSizedOnceRef = useRef(false);
  const previewStageRef = useRef<HTMLDivElement>(null);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const itemsRef = useRef<PhotoQueueItem[]>([]);
  itemsRef.current = items;
  const desktopDragHappenedRef = useRef(false);
  const renderRafRef = useRef<number | null>(null);
  const swapRafRef = useRef<number | null>(null);
  const closePreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const theme = {
    bgItem: flatSurfaceClass(isDark),
    border: flatDividerClass(isDark),
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtn: flatPrimaryBtnClass(isDark),
    sliderCls: flatSliderClass(isDark),
  };

  const dismissNotice = useCallback(() => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setStatusMsg(null);
  }, []);

  const showNotice = useCallback((msg: string, type: 'error' | 'info' = 'info') => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setStatusMsg(msg);
    setNoticeType(type);
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setStatusMsg(null);
    }, 3000);
  }, []);

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Observe inner padded preview stage to size canvas cleanly with zero seams or mobile overlap
  useEffect(() => {
    const el = previewStageRef.current;
    if (!el) {
      setStageBox({ w: 0, h: 0 });
      return;
    }
    const update = () => {
      const rect = el.getBoundingClientRect();
      setStageBox({ w: Math.max(0, Math.floor(rect.width)), h: Math.max(0, Math.floor(rect.height)) });
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeId, isDesktopViewport]);

  useEffect(() => {
    return () => {
      if (renderRafRef.current !== null) cancelAnimationFrame(renderRafRef.current);
      if (swapRafRef.current !== null) cancelAnimationFrame(swapRafRef.current);
      if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      itemsRef.current.forEach((it) => {
        if (it.sourceUrl.startsWith('blob:')) URL.revokeObjectURL(it.sourceUrl);
      });
    };
  }, []);

  const activeItem = useMemo(
    () => items.find((it) => it.id === activeId) || items[0] || null,
    [items, activeId]
  );

  const validStackProfiles = useMemo(
    () => stackProfiles.filter((p): p is CyanotypeProfile => p !== null),
    [stackProfiles]
  );

  const stackValidationError = useMemo(() => {
    if (studioMode !== 'stack') return null;
    try {
      validateStackProfiles(validStackProfiles);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : '叠片校准无效。';
    }
  }, [studioMode, validStackProfiles]);

  // Reset buffer state when queue becomes empty
  useEffect(() => {
    if (!activeItem) {
      hasDrawnOnceRef.current = false;
      lastRenderedItemIdRef.current = null;
      hasSizedOnceRef.current = false;
    }
  }, [activeItem]);

  // ---- Smooth Double-Buffered Live Preview Render (no dark overlay / no spinner) ----
  // Note: horizontal mirror flip is animated via CSS scaleX(-1) on the canvas pair wrapper,
  // while actual exports pass the real mirror flag to renderPlateK().
  useEffect(() => {
    const img = activeItem?.imgElement;
    if (!img) return;
    const canvasA = canvasARef.current;
    const canvasB = canvasBRef.current;
    if (!canvasA || !canvasB) return;

    if (renderRafRef.current !== null) cancelAnimationFrame(renderRafRef.current);
    if (swapRafRef.current !== null) cancelAnimationFrame(swapRafRef.current);

    renderRafRef.current = requestAnimationFrame(() => {
      renderRafRef.current = null;
      const isFirstDraw = !hasDrawnOnceRef.current;
      const isPhotoSwitch = lastRenderedItemIdRef.current !== activeItem.id;
      const targetKey: 'A' | 'B' = isFirstDraw
        ? 'A'
        : activeLayerRef.current === 'A'
          ? 'B'
          : 'A';
      const target = targetKey === 'A' ? canvasA : canvasB;
      const prev = targetKey === 'A' ? canvasB : canvasA;

      const maxDim = isDesktopViewport ? 900 : 620;
      const srcData = imageToImageData(img, maxDim);
      target.width = srcData.width;
      target.height = srcData.height;
      const ctx = target.getContext('2d');
      if (!ctx) return;

      if (studioMode === 'standard') {
        if (regularViewMode === 'negative') {
          const kPlate = renderPlateK(srcData, activeProfile, false, intent, [brightness, contrast]);
          ctx.putImageData(renderInkPreview(kPlate, srcData.width, srcData.height, null), 0, 0);
        } else {
          const proof = renderSoftProof(
            srcData,
            activeProfile,
            false,
            intent,
            regularViewMode === 'lamp',
            [brightness, contrast]
          );
          ctx.putImageData(proof, 0, 0);
        }
      } else {
        if (stackValidationError) {
          const fallback = renderSoftProof(srcData, stackProfiles[0] || activeProfile, false, intent, false, [brightness, contrast]);
          ctx.putImageData(fallback, 0, 0);
        } else {
          const opts = {
            knee: stackKnee,
            strength: stackStrength,
            sharpen: stackSharpen,
            mirror: false,
            intent,
            dpi,
            tones: [brightness, contrast] as [number, number],
          };
          if (stackViewMode === 'proof' || stackViewMode === 'lamp') {
            const proof = renderStackProof(srcData, validStackProfiles, opts, stackViewMode === 'lamp');
            ctx.putImageData(proof, 0, 0);
          } else {
            const kPlate = renderPlateK(srcData, validStackProfiles[0], false, intent, [brightness, contrast]);
            const tables = computeMaskTables(validStackProfiles, opts);
            if (stackViewMode === 'base') {
              ctx.putImageData(renderInkPreview(kPlate, srcData.width, srcData.height, null), 0, 0);
            } else if (stackViewMode === 'mask1') {
              ctx.putImageData(renderInkPreview(kPlate, srcData.width, srcData.height, tables[0]), 0, 0);
            } else if (stackViewMode === 'mask2' && tables[1]) {
              ctx.putImageData(renderInkPreview(kPlate, srcData.width, srcData.height, tables[1]), 0, 0);
            } else {
              ctx.putImageData(renderInkPreview(kPlate, srcData.width, srcData.height, tables[0]), 0, 0);
            }
          }
        }
      }

      // Prepare crossfade: keep previous frame steady underneath, fade new frame smoothly on top
      prev.style.transition = 'none';
      prev.style.zIndex = '1';
      if (isFirstDraw) {
        prev.style.opacity = '0';
      } else {
        prev.style.opacity = '1';
        prev.style.transform = 'scale(1)';
      }

      target.style.transition = 'none';
      target.style.zIndex = '2';
      target.style.opacity = '0';
      target.style.transform = isFirstDraw || isPhotoSwitch ? 'scale(0.975)' : 'scale(1)';

      // Commit starting styles before animating
      void target.offsetWidth;

      swapRafRef.current = requestAnimationFrame(() => {
        swapRafRef.current = null;
        const durationMs = isFirstDraw ? 340 : isPhotoSwitch ? 280 : 220;
        target.style.transition = `opacity ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${durationMs + 40}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        target.style.opacity = '1';
        target.style.transform = 'scale(1)';
      });

      activeLayerRef.current = targetKey;
      hasDrawnOnceRef.current = true;
      lastRenderedItemIdRef.current = activeItem.id;
    });
  }, [
    activeItem,
    studioMode,
    activeProfile,
    regularViewMode,
    stackProfiles,
    validStackProfiles,
    stackValidationError,
    stackViewMode,
    stackKnee,
    stackStrength,
    stackSharpen,
    intent,
    brightness,
    contrast,
    dpi,
    isDesktopViewport,
  ]);

  // ---- Original Photo Queue Management ----
  const appendFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) {
        showNotice('请选择 PNG、JPG、WebP 等图片文件。', 'error');
        return;
      }
      const loaded: PhotoQueueItem[] = [];
      for (const file of files) {
        const url = URL.createObjectURL(file);
        const img = await loadImageElement(url);
        if (!img) {
          URL.revokeObjectURL(url);
          continue;
        }
        loaded.push({
          id: makeId(),
          name: file.name,
          sourceUrl: url,
          imgElement: img,
          thumbUrl: createMiniThumbUrl(img),
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
        });
      }
      if (loaded.length === 0) {
        showNotice('图片解码失败，请更换其他照片重试。', 'error');
        return;
      }
      setStatusMsg(null);
      setBrightness(0);
      setContrast(0);
      setItems((prev) => [...prev.filter((it) => !it.isSample), ...loaded]);
      setActiveId(loaded[0].id);
    },
    [showNotice]
  );

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target && target.sourceUrl.startsWith('blob:')) URL.revokeObjectURL(target.sourceUrl);
      const next = prev.filter((it) => it.id !== id);
      setActiveId((curr) => (curr !== id ? curr : next[0]?.id || null));
      return next;
    });
  }, []);

  const clearAllItems = useCallback(() => {
    itemsRef.current.forEach((it) => {
      if (it.sourceUrl.startsWith('blob:')) URL.revokeObjectURL(it.sourceUrl);
    });
    setItems([]);
    setActiveId(null);
  }, []);

  const reorderItemsByIds = useCallback((orderedIds: string[]) => {
    setItems((prev) => {
      const map = new Map(prev.map((it) => [it.id, it]));
      const reordered = orderedIds.map((id) => map.get(id)).filter((it): it is PhotoQueueItem => Boolean(it));
      const remaining = prev.filter((it) => !orderedIds.includes(it.id));
      return [...reordered, ...remaining];
    });
  }, []);

  // ---- Calibration Target / JSON Import ----
  const handleImportTargetImage = async (file: File, targetSlot: 'regular' | 0 | 1 | 2 = 'regular') => {
    const url = URL.createObjectURL(file);
    const img = await loadImageElement(url);
    if (!img) {
      URL.revokeObjectURL(url);
      showNotice('无法读取色靶图像。', 'error');
      return;
    }
    const data = imageToImageData(img, 1800);
    const detected = autoDetectK101Target(data);
    if (detected) {
      detected.profile.source = file.name;
      detected.profile.autoStrength = suggestedLight(detected.profile);
      URL.revokeObjectURL(url);
      if (targetSlot === 'regular') {
        setProfiles((prev) => [...prev, detected.profile]);
        setActiveProfileIdx(profiles.length);
      } else {
        setStackProfiles((prev) => {
          const next = prev.slice();
          next[targetSlot] = detected.profile;
          return next;
        });
      }
      showNotice(`已自动识别并载入 101 档色靶：${file.name}`, 'info');
      return;
    }

    // Fallback to interactive 4-corner manual locator
    const reader = new FileReader();
    reader.onload = () => {
      URL.revokeObjectURL(url);
      setManualLocator({
        dataUrl: String(reader.result),
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        filename: file.name,
        targetSlot,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleImportJson = async (file: File, targetSlot: 'regular' | 0 | 1 | 2 = 'regular') => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const pr = new CyanotypeProfile({ ...parsed, source: parsed.source || file.name });
      if (targetSlot === 'regular') {
        setProfiles((prev) => [...prev, pr]);
        setActiveProfileIdx(profiles.length);
      } else {
        setStackProfiles((prev) => {
          const next = prev.slice();
          next[targetSlot] = pr;
          return next;
        });
      }
      showNotice(`已载入校准 JSON：${file.name}`, 'info');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '校准 JSON 格式无效。', 'error');
    }
  };

  const handleAppendA5 = async (file: File) => {
    if (activeProfile.coarse || activeProfile.verified) {
      showNotice('请先选择 101 档纯 K 校准曲线，再追加 A5 四色实晒稿。', 'error');
      return;
    }
    const url = URL.createObjectURL(file);
    const img = await loadImageElement(url);
    URL.revokeObjectURL(url);
    if (!img) {
      showNotice('无法读取 A5 四色图像。', 'error');
      return;
    }
    const data = imageToImageData(img, 1800);
    const res = detectA5CmykChart(data);
    if (!res) {
      showNotice('未能自动匹配 A5 四色色靶，请沿纸边裁齐 A5 区域后重试。', 'error');
      return;
    }
    try {
      const merged = combineA5Profile(activeProfile, res.profile, file.name);
      setProfiles((prev) => [...prev, merged]);
      setActiveProfileIdx(profiles.length);
      showNotice('已合并 A5 四色通道，可点击「四色试配」生成混合配方。', 'info');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '合并四色数据失败。', 'error');
    }
  };

  const updateActiveProfile = (next: CyanotypeProfile) => {
    setProfiles((prev) => prev.map((p, i) => (i === activeProfileIdx ? next : p)));
  };

  const handleSaveJson = () => {
    const p = studioMode === 'stack' ? validStackProfiles[0] || activeProfile : activeProfile;
    const blob = new Blob([p.toJsonString()], { type: 'application/json;charset=utf-8' });
    const name = (p.source || 'cyanotype-calibration').replace(/\.[^.]+$/, '') + '-校准.json';
    triggerBlobDownload(blob, name);
  };

  const handleExportCsv = () => {
    const blob = new Blob([activeProfile.toCsvString()], { type: 'text/csv;charset=utf-8' });
    const name = (activeProfile.source || 'cyanotype-curve').replace(/\.[^.]+$/, '') + '-曲线.csv';
    triggerBlobDownload(blob, name);
  };

  // ---- Export PDF / CMYK TIFF / Soft-Proof PNG ----
  const handleExport = async () => {
    if (items.length === 0 || isExporting) return;
    setIsExporting(true);
    setStatusMsg(null);
    await new Promise((r) => setTimeout(r, 20));
    try {
      const paperCfg: PaperConfig = {
        kind: paperKind,
        sheetMm: [210, 297],
        edgesMm: [0, 0, 0, 0],
        mode: sizingMode,
        value: 100,
        marginMm,
        pairing: studioMode === 'stack' ? 'single' : pairing,
      };

      const maxExportDim = dpi >= 600 ? 3200 : dpi >= 300 ? 2200 : 1200;

      if (studioMode === 'stack') {
        validateStackProfiles(validStackProfiles);
        const tables = computeMaskTables(validStackProfiles, {
          knee: stackKnee,
          strength: stackStrength,
          sharpen: stackSharpen,
          mirror,
          intent,
          dpi,
          tones: [brightness, contrast],
        });

        const writer = new DeviceCmykPdfWriter();
        for (let idx = 0; idx < items.length; idx++) {
          const it = items[idx];
          if (!it.imgElement) continue;
          const imgData = imageToImageData(it.imgElement, maxExportDim);
          const sizePt: [number, number] = [(imgData.width * 72) / dpi, (imgData.height * 72) / dpi];
          const plan = planPaperLayout(sizePt, { ...paperCfg, pairing: 'single' }, true);
          const sheetPt: [number, number] = [plan.sheetMm[0] * MM, plan.sheetMm[1] * MM];
          const [rx, ry, rw, rh] = plan.rectMm;
          const matrix: [number, number, number, number, number, number] = plan.rotate
            ? [0, rh * MM, -rw * MM, 0, (rx + rw) * MM, ry * MM]
            : [rw * MM, 0, 0, rh * MM, rx * MM, ry * MM];

          const baseK = renderPlateK(imgData, validStackProfiles[0], mirror, intent, [brightness, contrast]);
          const layers: (Uint8Array | null)[] = [null, ...tables];
          for (let l = 0; l < layers.length; l++) {
            const tbl = layers[l];
            const filmK = tbl ? baseK.map((v) => tbl[v]) : baseK;
            const cmyk = kPlateToCmyk(filmK, imgData.width, imgData.height, null);
            const marks = stackRegistrationPdfOps(sheetPt, idx + 1, l + 1, layers.length);
            await writer.addCompositePage(sheetPt, [{ image: cmyk, matrix, overlay: marks }]);
          }
        }
        const pdfBlob = writer.finish();
        triggerBlobDownload(pdfBlob, `cyanotype-stack-${validStackProfiles.length}L-${Date.now()}.pdf`);
        showNotice(`已导出 ${validStackProfiles.length} 层叠片套准 PDF（含十字与 20mm 标尺）。`, 'info');
        return;
      }

      // Regular Mode Exports
      if (exportFmt === 'proof_png') {
        const targetItem = activeItem!;
        if (!targetItem.imgElement) return;
        const imgData = imageToImageData(targetItem.imgElement, Math.min(2048, maxExportDim));
        const proof = renderSoftProof(
          imgData,
          activeProfile,
          false,
          intent,
          regularViewMode === 'lamp',
          [brightness, contrast]
        );
        const c = document.createElement('canvas');
        c.width = proof.width;
        c.height = proof.height;
        c.getContext('2d')!.putImageData(proof, 0, 0);
        const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
        if (blob) {
          const base = targetItem.name.replace(/\.[^.]+$/, '') || 'cyanotype';
          triggerBlobDownload(blob, `${base}-Cyanotype-Print.png`);
        }
        return;
      }

      if (exportFmt === 'tiff') {
        const targetItem = activeItem!;
        if (!targetItem.imgElement) return;
        const imgData = imageToImageData(targetItem.imgElement, maxExportDim);
        const kPlate = renderPlateK(imgData, activeProfile, mirror, intent, [brightness, contrast]);
        const cmyk = kPlateToCmyk(kPlate, imgData.width, imgData.height, activeProfile.recipe);
        const tiffBlob = encodeCmykTiff(cmyk, dpi, dpi);
        const base = targetItem.name.replace(/\.[^.]+$/, '') || 'cyanotype';
        triggerBlobDownload(tiffBlob, `${base}-${activeProfile.recipe ? 'CMYK' : 'K'}.tif`);
        return;
      }

      // DeviceCMYK PDF (supports single & A4 two-up pairing)
      const writer = new DeviceCmykPdfWriter();
      let pending: PdfPlacement[] = [];
      let pendingSheet: [number, number] = [210 * MM, 297 * MM];

      const flushPending = async () => {
        if (pending.length > 0) {
          await writer.addCompositePage(pendingSheet, pending);
          pending = [];
        }
      };

      for (const it of items) {
        if (!it.imgElement) continue;
        const imgData = imageToImageData(it.imgElement, maxExportDim);
        const sizePt: [number, number] = [(imgData.width * 72) / dpi, (imgData.height * 72) / dpi];
        const plan = planPaperLayout(sizePt, paperCfg, false);
        const kPlate = renderPlateK(imgData, activeProfile, mirror, intent, [brightness, contrast]);
        const cmyk = kPlateToCmyk(kPlate, imgData.width, imgData.height, activeProfile.recipe);
        pendingSheet = [plan.sheetMm[0] * MM, plan.sheetMm[1] * MM];

        const repeat = paperCfg.pairing === 'repeat' ? 2 : 1;
        for (let r = 0; r < repeat; r++) {
          const [ox, oy] = plan.originsMm[pending.length];
          const [rx, ry, rw, rh] = plan.rectMm;
          const x = rx + ox;
          const y = ry + oy;
          const matrix: [number, number, number, number, number, number] = plan.rotate
            ? [0, rh * MM, -rw * MM, 0, (x + rw) * MM, y * MM]
            : [rw * MM, 0, 0, rh * MM, x * MM, y * MM];
          const overlay = pending.length === 0 ? cutLinePdfOps(plan) : '';
          pending.push({ image: cmyk, matrix, overlay });
          if (pending.length === plan.originsMm.length) {
            await flushPending();
          }
        }
      }
      await flushPending();

      const pdfBlob = writer.finish();
      const suffix = activeProfile.recipe ? '-CMYK' : '-K';
      triggerBlobDownload(pdfBlob, `cyanotype${suffix}-${dpi}dpi-${Date.now()}.pdf`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '导出失败，请检查参数。', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleOpenFullscreen = () => {
    const canvas = activeLayerRef.current === 'A' ? canvasARef.current : canvasBRef.current;
    if (!canvas || !activeItem) return;
    if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
    setFullPreviewSrc(canvas.toDataURL('image/png'));
    setIsFullPreviewVisible(false);
    requestAnimationFrame(() => setIsFullPreviewVisible(true));
  };

  const handleCloseFullscreen = () => {
    setIsFullPreviewVisible(false);
    if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
    closePreviewTimerRef.current = setTimeout(() => setFullPreviewSrc(null), 280);
  };

  const lampLabel = activeProfile.strength > 0 ? `灯补 ${activeProfile.strength}%` : '未启用';

  return (
    <div
      className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) void appendFiles(e.dataTransfer.files);
      }}
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void appendFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={targetInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportTargetImage(f, 'regular');
          e.target.value = '';
        }}
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportJson(f, 'regular');
          e.target.value = '';
        }}
      />
      <input
        ref={a5InputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleAppendA5(f);
          e.target.value = '';
        }}
      />
      <input
        ref={stackSlotInputRef}
        type="file"
        accept="image/*,.json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            if (f.name.toLowerCase().endsWith('.json')) {
              void handleImportJson(f, pendingStackSlotRef.current);
            } else {
              void handleImportTargetImage(f, pendingStackSlotRef.current);
            }
          }
          e.target.value = '';
        }}
      />

      {/* Modals */}
      {isPointEditorOpen && (
        <PointEditorModal
          profile={activeProfile}
          isDark={isDark}
          onClose={() => setIsPointEditorOpen(false)}
          onApply={(next) => {
            updateActiveProfile(next);
            showNotice('已应用数据修点并重新拟合曲线。', 'info');
          }}
        />
      )}
      {isLampModalOpen && (
        <LampModal
          profile={activeProfile}
          isDark={isDark}
          onClose={() => setIsLampModalOpen(false)}
          onApply={(strength, turn, radial) => {
            updateActiveProfile(activeProfile.revised({ strength, turn, radial }));
          }}
        />
      )}
      {isMixerOpen && (
        <CmykMixerModal
          profile={activeProfile}
          isDark={isDark}
          onClose={() => setIsMixerOpen(false)}
          onApplyRecipe={(recipe) => {
            try {
              const next = activeProfile.revised({});
              next.setMix(recipe);
              updateActiveProfile(next);
              showNotice(recipe ? `已应用四色试配：C${recipe[0]} M${recipe[1]} Y${recipe[2]} K100` : '已恢复纯 K 模式。', 'info');
            } catch (err) {
              showNotice(err instanceof Error ? err.message : '配方无效。', 'error');
            }
          }}
        />
      )}
      {isGuideOpen && (
        <TargetsGuideModal isDark={isDark} onClose={() => setIsGuideOpen(false)} />
      )}
      {manualLocator && (
        <ManualLocatorModal
          imageDataUrl={manualLocator.dataUrl}
          imageWidth={manualLocator.width}
          imageHeight={manualLocator.height}
          filename={manualLocator.filename}
          isDark={isDark}
          onClose={() => setManualLocator(null)}
          onCalibrated={(pr, name) => {
            const slot = manualLocator.targetSlot ?? 'regular';
            if (slot === 'regular') {
              setProfiles((prev) => [...prev, pr]);
              setActiveProfileIdx(profiles.length);
            } else {
              setStackProfiles((prev) => {
                const next = prev.slice();
                next[slot] = pr;
                return next;
              });
            }
            showNotice(`已完成手动四角定位并载入校准：${name}`, 'info');
          }}
        />
      )}

      {/* Fullscreen Lightbox */}
      {fullPreviewSrc && (
        <div
          data-mobile-ignore-scroll="true"
          style={glassFullscreenBackdropStyle(isDark)}
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${
            isFullPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onClick={handleCloseFullscreen}
        >
          <button
            type="button"
            onClick={handleCloseFullscreen}
            className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
            aria-label="关闭全屏预览"
          >
            <X size={24} />
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            style={mirror ? { transform: 'scaleX(-1)' } : undefined}
            className="max-w-full max-h-full flex items-center justify-center"
          >
            <img
              src={fullPreviewSrc}
              alt="Full Preview"
              draggable={false}
              onLoad={() => setIsFullPreviewVisible(true)}
              className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm select-none ${fullscreenContentAnimClass(isFullPreviewVisible)}`}
            />
          </div>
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
              className={`w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center ${theme.btnBg}`}
            >
              <ArrowLeft className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2.5`}>
              <SunMedium className="w-5 h-5" />
              <span>蓝晒制版工具</span>
            </h1>
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={items.length === 0 || isExporting || (studioMode === 'stack' && Boolean(stackValidationError))}
            className={`h-8 px-3.5 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-45 ${theme.primaryBtn}`}
          >
            {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span>{studioMode === 'stack' ? '导出叠片 PDF' : '导出'}</span>
          </button>
        </header>
      )}

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* LEFT / BOTTOM SETTINGS PANEL */}
        <aside
          className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[48%] lg:h-full relative overflow-hidden rounded-none border-t lg:border-t-0 lg:border-r ${theme.border}`}
          style={glassPanelStyle(isDark)}
        >
          <div className="flex-1 overflow-y-auto no-scrollbar p-4 md:px-6 md:pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-6 space-y-5">
            {/* Mode Switcher */}
            <div className="space-y-1.5">
              <LiquidSegmented<StudioMode>
                isDark={isDark}
                size="sm"
                fullWidth
                value={studioMode}
                onChange={(val) => {
                  setStudioMode(val);
                  setStatusMsg(null);
                }}
                options={[
                  { value: 'standard', label: '常规制版' },
                  { value: 'stack', label: '叠片模式' },
                ]}
              />
              <p className={`text-[10px] leading-relaxed px-0.5 ${theme.textMuted}`}>
                {studioMode === 'standard'
                  ? '单张负片晒版，适合绝大多数蓝晒作品。'
                  : '用 2～3 张负片叠加曝光，解决单张黑墨不够厚、留白不够白的问题。'}
              </p>
            </div>

            {/* Upload Original Artwork (Desktop) */}
            <div className="hidden lg:block">
              <CollapsibleSection title="原稿图片" isDark={isDark} noDivider>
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
                  } rounded-[12px] p-4 flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-1.5`}
                >
                  <div className={`p-2 rounded-full ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'}`}>
                    <Upload size={17} strokeWidth={1.75} className={theme.textMain} />
                  </div>
                  <span className={`text-xs font-semibold ${theme.textMain}`}>点击或拖拽正像原稿</span>
                  <span className="text-[10px] opacity-50">支持批量 JPG / PNG / WebP</span>
                </div>
              </CollapsibleSection>
            </div>

            {studioMode === 'standard' ? (
              <>
                {/* 校准曲线 */}
                <CollapsibleSection
                  title="校准曲线"
                  isDark={isDark}
                  rightExtra={
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsGuideOpen(true);
                      }}
                      className={`h-6 px-2 rounded-[6px] text-[10px] font-medium inline-flex items-center gap-1 ${theme.btnBg}`}
                      title="下载色靶 PDF 与查看说明"
                    >
                      <BookOpen size={10} />
                      <span>色靶</span>
                    </button>
                  }
                >
                  <LiquidChipGrid<string>
                    groupId="cyanotype-profile-list"
                    columns={1}
                    isDark={isDark}
                    value={String(activeProfileIdx)}
                    onChange={(v) => setActiveProfileIdx(Number(v))}
                    itemClassName="py-1.5 px-2.5 text-[11px] justify-start text-left"
                    options={profiles.map((p, idx) => ({
                      value: String(idx),
                      label: `${p.kindLabel} · ${p.source || `校准 ${idx + 1}`}`,
                    }))}
                  />

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => targetInputRef.current?.click()}
                      className={`h-8 px-2 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <Crosshair size={12} />
                      <span>导入色靶</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => jsonInputRef.current?.click()}
                      className={`h-8 px-2 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <FileDown size={12} />
                      <span>载入 JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPointEditorOpen(true)}
                      className={`h-8 px-2 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <SlidersHorizontal size={12} />
                      <span>数据修点</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsLampModalOpen(true)}
                      className={`h-8 px-2 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <SunMedium size={12} />
                      <span>{lampLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMixerOpen(true)}
                      className={`h-8 px-2 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <Sparkles size={12} />
                      <span>{activeProfile.modeName}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => a5InputRef.current?.click()}
                      className={`h-8 px-2 rounded-[8px] text-[11px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <Upload size={12} />
                      <span>追加 A5 四色</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono pt-1">
                    <span className={theme.textMuted}>
                      Y 黑/白 {(activeProfile.black * 100).toFixed(1)}% – {(activeProfile.white * 100).toFixed(1)}%
                    </span>
                    <span className={theme.textMuted}>阶数 {activeProfile.levels}</span>
                  </div>

                  <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                    导入色靶=扫入晒好的101格测光图；数据修点=排除反光脏点；灯补=修正灯中间亮四周暗；纯 K/CMYK=混彩墨增厚；追加 A5 四色=合并四色试条。
                  </p>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleSaveJson}
                      className={`h-7 px-2 rounded-[7px] text-[10px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <Save size={11} />
                      <span>保存 JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className={`h-7 px-2 rounded-[7px] text-[10px] font-medium inline-flex items-center justify-center gap-1 ${theme.btnBg}`}
                    >
                      <Download size={11} />
                      <span>导出 CSV</span>
                    </button>
                  </div>
                </CollapsibleSection>
              </>
            ) : (
              /* 叠片校准层 (2 或 3 片) */
              <CollapsibleSection
                title="叠片实晒校准"
                isDark={isDark}
                rightExtra={
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsGuideOpen(true);
                    }}
                    className={`h-6 px-2 rounded-[6px] text-[10px] font-medium inline-flex items-center gap-1 ${theme.btnBg}`}
                  >
                    <BookOpen size={10} />
                    <span>叠片靶</span>
                  </button>
                }
              >
                <div className="space-y-2">
                  {[0, 1, 2].map((slot) => {
                    const pr = stackProfiles[slot];
                    const labels = ['主片 1（BASE）', '补偿 2（MASK 1）', '可选 3（MASK 2）'];
                    return (
                      <div key={slot} className={`p-2.5 rounded-[10px] ${theme.bgItem} flex items-center justify-between gap-2`}>
                        <div className="min-w-0">
                          <div className={`text-[11px] font-medium truncate ${theme.textMain}`}>{labels[slot]}</div>
                          <div className={`text-[10px] font-mono truncate ${theme.textMuted}`}>
                            {pr ? `Y100 ${(pr.white * 100).toFixed(1)}% · ${pr.source}` : '未载入'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              pendingStackSlotRef.current = slot as 0 | 1 | 2;
                              stackSlotInputRef.current?.click();
                            }}
                            className={`h-7 px-2 rounded-[6px] text-[10px] font-medium ${theme.btnBg}`}
                          >
                            载入
                          </button>
                          {slot === 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setStackProfiles((prev) => [
                                  prev[0],
                                  prev[1],
                                  prev[2] ? null : createDemoCyanotypeProfile('stack_layer3'),
                                ])
                              }
                              className={`h-7 px-2 rounded-[6px] text-[10px] font-medium ${theme.btnBg}`}
                            >
                              {pr ? '移除' : '示例'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {stackValidationError && (
                  <p className="text-[11px] text-amber-400 leading-relaxed">{stackValidationError}</p>
                )}

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className={`text-[11px] ${theme.textMuted}`}>补偿起始 K</span>
                    <span className={`text-[11px] font-mono ${theme.textMain}`}>{stackKnee}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={95}
                    step={1}
                    value={stackKnee}
                    onChange={(e) => setStackKnee(Number(e.target.value))}
                    className={theme.sliderCls}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className={`text-[11px] ${theme.textMuted}`}>补偿强度</span>
                    <span className={`text-[11px] font-mono ${theme.textMain}`}>{stackStrength}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={stackStrength}
                    onChange={(e) => setStackStrength(Number(e.target.value))}
                    className={theme.sliderCls}
                  />
                </div>

                <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                  BASE 为主负片，MASK 只在最亮高光区叠放遮光。补偿起始 K 越高，叠片介入的亮部范围越窄。
                </p>

                <div className="flex items-center justify-between py-0.5">
                  <span className={`text-xs font-medium ${theme.textMain}`}>轻微锐化</span>
                  <GlassSwitch
                    checked={stackSharpen}
                    onChange={setStackSharpen}
                    isDark={isDark}
                    ariaLabel="轻微锐化"
                  />
                </div>
              </CollapsibleSection>
            )}

            {/* 预览视角与反相前影调 */}
            <CollapsibleSection
              title="估样与影调"
              isDark={isDark}
              rightExtra={
                <button
                  type="button"
                  onClick={() => {
                    setBrightness(0);
                    setContrast(0);
                  }}
                  className={`h-6 px-2 rounded-[6px] text-[10px] font-medium inline-flex items-center gap-1 ${theme.btnBg}`}
                >
                  <RotateCcw size={10} />
                  <span>归零</span>
                </button>
              }
            >
              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>预览内容</span>
                {studioMode === 'standard' ? (
                  <LiquidSegmented<RegularViewMode>
                    isDark={isDark}
                    size="xs"
                    value={regularViewMode}
                    onChange={setRegularViewMode}
                    options={[
                      { value: 'proof', label: '蓝晒估样' },
                      { value: 'lamp', label: '灯下估样' },
                      { value: 'negative', label: '负片预览' },
                    ]}
                  />
                ) : (
                  <LiquidChipGrid<StackViewMode>
                    groupId="cyanotype-stack-view"
                    columns={3}
                    isDark={isDark}
                    value={stackViewMode}
                    onChange={setStackViewMode}
                    itemClassName="py-1.5 px-1.5 text-[10px]"
                    options={[
                      { value: 'proof', label: '叠片估样' },
                      { value: 'lamp', label: '灯下估样' },
                      { value: 'base', label: 'BASE' },
                      { value: 'mask1', label: 'MASK 1' },
                      ...(validStackProfiles.length === 3
                        ? [{ value: 'mask2' as StackViewMode, label: 'MASK 2' }]
                        : []),
                    ]}
                  />
                )}
                <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                  {studioMode === 'standard'
                    ? regularViewMode === 'proof'
                      ? '模拟最终晒在纸上的蓝晒正像效果。'
                      : regularViewMode === 'lamp'
                        ? '模拟紫外灯中间亮四周暗对成片的影响。'
                        : '实际要打印到透明菲林上的黑白负片。'
                    : stackViewMode === 'proof' || stackViewMode === 'lamp'
                      ? '模拟多片叠加曝光后的最终蓝晒成片。'
                      : '查看当前分层的黑白菲林墨量分布。'}
                </p>
              </div>

              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>转换意图</span>
                <LiquidSegmented<string>
                  isDark={isDark}
                  size="xs"
                  value={String(intent)}
                  onChange={(v) => setIntent(Number(v) as RenderIntent)}
                  options={[
                    { value: String(INTENT_RELATIVE), label: '相对比色' },
                    { value: String(INTENT_PERCEPTUAL), label: '可感知 L*' },
                  ]}
                />
                <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                  相对比色保留原图反差；可感知 L* 自动压缩高光暗部，保留更多层次。
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>亮度（反相前）</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>{brightness}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>对比度（反相前）</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>{contrast}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between py-0.5">
                  <span className={`text-xs font-medium ${theme.textMain}`}>负片水平镜像</span>
                  <GlassSwitch
                    checked={mirror}
                    onChange={setMirror}
                    isDark={isDark}
                    ariaLabel="负片水平镜像"
                  />
                </div>
                <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                  水平翻转预览与导出负片；晒版时把墨面朝下紧贴纸张可减少重影。
                </p>
              </div>
            </CollapsibleSection>

            {/* 纸张与导出 */}
            <CollapsibleSection title="纸张与导出" isDark={isDark} defaultOpen={false}>
              {studioMode === 'standard' && (
                <div className="space-y-1.5">
                  <span className={`text-[11px] ${theme.textMuted}`}>输出格式</span>
                  <LiquidSegmented<ExportFmt>
                    isDark={isDark}
                    size="xs"
                    value={exportFmt}
                    onChange={setExportFmt}
                    options={[
                      { value: 'pdf', label: 'CMYK PDF' },
                      { value: 'tiff', label: 'CMYK TIFF' },
                      { value: 'proof_png', label: '估样 PNG' },
                    ]}
                  />
                  <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                    {exportFmt === 'pdf'
                      ? '直接打印菲林首选，保留纯 K / 四色墨量。'
                      : exportFmt === 'tiff'
                        ? '带物理 DPI 标记，方便导入 PS 或专业 RIP 打印。'
                        : '导出正像蓝晒模拟图，用于分享或对比效果。'}
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>纸张尺寸</span>
                <LiquidSegmented<PaperKind>
                  isDark={isDark}
                  size="xs"
                  value={paperKind}
                  onChange={setPaperKind}
                  options={[
                    { value: 'A4', label: 'A4' },
                    { value: 'A5', label: 'A5' },
                    { value: 'A3', label: 'A3' },
                    { value: 'source', label: '随原图' },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>图像缩放</span>
                <LiquidSegmented<SizingMode>
                  isDark={isDark}
                  size="xs"
                  value={sizingMode}
                  onChange={setSizingMode}
                  options={[
                    { value: 'shrink', label: '不放大' },
                    { value: 'fit', label: '适应区域' },
                    { value: 'actual', label: '原尺寸' },
                  ]}
                />
                <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                  不放大=小图保持原尺寸，大图缩小；适应区域=等比铺满留白内；原尺寸=严格按 DPI 物理输出。
                </p>
              </div>

              {studioMode === 'standard' && (
                <div className="space-y-1.5">
                  <span className={`text-[11px] ${theme.textMuted}`}>A4 双联拼版</span>
                  <LiquidSegmented<PairingMode>
                    isDark={isDark}
                    size="xs"
                    value={pairing}
                    onChange={setPairing}
                    options={[
                      { value: 'single', label: '单张' },
                      { value: 'sequence', label: '顺序拼版' },
                      { value: 'repeat', label: '同图两份' },
                    ]}
                  />
                  <p className={`text-[10px] leading-relaxed ${theme.textMuted}`}>
                    把两张小图拼在同一张 A4 菲林上打印，节省耗材并附裁切虚线。
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>输出分辨率</span>
                <LiquidSegmented<string>
                  isDark={isDark}
                  size="xs"
                  value={String(dpi)}
                  onChange={(v) => setDpi(Number(v))}
                  options={[
                    { value: '150', label: '150 DPI' },
                    { value: '300', label: '300 DPI' },
                    { value: '600', label: '600 DPI' },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>页面留白</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>{marginMm} mm</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={marginMm}
                  onChange={(e) => setMarginMm(Number(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
            </CollapsibleSection>
          </div>
        </aside>

        {/* RIGHT / TOP PREVIEW WORKSPACE */}
        <div className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative overflow-hidden rounded-none">
          <div
            aria-hidden="true"
            className="absolute -top-14 inset-x-0 pointer-events-none z-0"
            style={{
              ...glassPreviewStyle(isDark),
              bottom:
                !isDesktopViewport && items.length > 0 && isMobileQueueOpen
                  ? `${mobileQueueCutPx}px`
                  : '0px',
            }}
          />

          <div className="relative z-10 flex-1 min-h-0 flex flex-col">
            <div className="relative z-30 shrink-0">
              {embedded && (
                <div className="flex items-center justify-between px-3 pt-[calc(0.65rem+env(safe-area-inset-top,0px))] pb-1.5 lg:px-8 lg:pt-6 lg:pb-2 gap-2">
                  <span className={`text-xs font-semibold tracking-wide ${theme.textMain} opacity-70`}>
                    蓝晒制版预览{items.length > 0 ? ` (${items.length})` : ''}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={clearAllItems}
                      disabled={items.length === 0}
                      className={`h-8 px-3 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${theme.btnBg}`}
                    >
                      <Trash2 size={13} />
                      <span>清空</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExport}
                      disabled={items.length === 0 || isExporting || (studioMode === 'stack' && Boolean(stackValidationError))}
                      className={`h-8 px-3.5 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                    >
                      {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                      <span>
                        {studioMode === 'stack'
                          ? '导出叠片 PDF'
                          : exportFmt === 'pdf'
                            ? '导出 PDF'
                            : exportFmt === 'tiff'
                              ? '导出 TIFF'
                              : '下载估样'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* 3s auto-dismiss frosted-glass floating toast directly below the download bar */}
              <div className="pointer-events-none absolute top-full right-3 lg:right-8 pt-1.5 flex justify-end max-w-[calc(100%-1.5rem)] lg:max-w-md">
                <AnimatePresence>
                  {statusMsg && (
                    <motion.div
                      key={statusMsg}
                      initial={{ opacity: 0, y: -8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.96 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        ...glassFloatingBtnStyle(isDark),
                        ...(noticeType === 'error'
                          ? {
                              borderColor: isDark ? 'rgba(248, 113, 113, 0.42)' : 'rgba(220, 38, 38, 0.32)',
                              backgroundColor: isDark ? 'rgba(69, 20, 20, 0.56)' : 'rgba(254, 242, 242, 0.78)',
                            }
                          : undefined),
                      }}
                      className={`pointer-events-auto px-3 py-2 rounded-[10px] text-[11px] font-medium flex items-center gap-2 ${
                        noticeType === 'error'
                          ? isDark
                            ? 'text-red-200'
                            : 'text-red-700'
                          : isDark
                            ? 'text-white/92'
                            : 'text-[#141416]'
                      }`}
                    >
                      <span className="leading-snug">{statusMsg}</span>
                      <button
                        type="button"
                        onClick={dismissNotice}
                        className="shrink-0 opacity-65 hover:opacity-100 transition-opacity"
                        aria-label="关闭提示"
                      >
                        <X size={13} />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Main Preview Canvas Stage */}
            {!activeItem ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`flex-1 w-full flex flex-col items-center justify-center opacity-45 hover:opacity-65 transition-opacity cursor-pointer select-none min-h-[200px] px-4 ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                <SunMedium size={58} strokeWidth={1} className="mb-3" />
                <p className="text-base sm:text-lg font-light text-center">点击或上传正像原稿开始校准与制版</p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 w-full flex relative overflow-hidden px-4 pt-2 pb-4 sm:p-5 lg:p-8">
                <div
                  ref={previewStageRef}
                  className="w-full h-full min-h-0 min-w-0 flex items-center justify-center relative"
                >
                  {(() => {
                    const iw = Math.max(1, activeItem.width || 1);
                    const ih = Math.max(1, activeItem.height || 1);
                    let wrapStyle: React.CSSProperties;
                    if (stageBox.w > 0 && stageBox.h > 0) {
                      const scale = Math.min(stageBox.w / iw, stageBox.h / ih);
                      const shouldAnimateSize = hasSizedOnceRef.current;
                      hasSizedOnceRef.current = true;
                      wrapStyle = {
                        width: Math.max(1, Math.floor(iw * scale)),
                        height: Math.max(1, Math.floor(ih * scale)),
                        transition: shouldAnimateSize
                          ? 'width 300ms cubic-bezier(0.22, 1, 0.36, 1), height 300ms cubic-bezier(0.22, 1, 0.36, 1)'
                          : 'none',
                      };
                    } else {
                      wrapStyle = { maxWidth: '100%', maxHeight: '100%', opacity: 0 };
                    }
                    return (
                      <div
                        style={wrapStyle}
                        className={`group relative overflow-hidden rounded-[2px] leading-none shrink-0 ${
                          isDark
                            ? 'shadow-[0_22px_60px_-14px_rgba(0,0,0,0.72)]'
                            : 'shadow-[0_20px_54px_-14px_rgba(15,23,42,0.28)]'
                        }`}
                      >
                        {/* Double-buffered canvas pair with smooth horizontal mirror animation */}
                        <div
                          onClick={handleOpenFullscreen}
                          title="点击放大预览"
                          style={{
                            transform: mirror ? 'scaleX(-1)' : 'scaleX(1)',
                            transition: 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                          className="absolute inset-0 cursor-pointer select-none will-change-transform"
                        >
                          <canvas
                            ref={canvasARef}
                            className="absolute inset-0 block w-full h-full object-contain will-change-transform"
                            style={{ opacity: 0 }}
                          />
                          <canvas
                            ref={canvasBRef}
                            className="absolute inset-0 block w-full h-full object-contain will-change-transform"
                            style={{ opacity: 0 }}
                          />
                        </div>

                        <span
                          className={`pointer-events-none absolute top-2 left-2 px-1.5 py-0.5 rounded-[5px] bg-black/55 backdrop-blur-sm text-white/90 text-[10px] font-medium z-10 border border-white/10 transition-all duration-250 ease-out ${
                            mirror ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
                          }`}
                        >
                          已水平镜像
                        </span>

                        {/* Mobile corner buttons */}
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="lg:hidden absolute bottom-2.5 right-2.5 flex items-center gap-1.5 z-20"
                        >
                          <button
                            type="button"
                            onClick={handleOpenFullscreen}
                            className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                            title="放大预览"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={handleExport}
                            disabled={isExporting}
                            className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 disabled:opacity-60 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                            title="下载"
                          >
                            {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(activeItem.id)}
                            className="p-2 bg-black/50 text-red-300 rounded-full hover:bg-red-500/70 hover:text-white transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                            title="删除"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        {/* Desktop centered hover overlay */}
                        <div
                          onClick={handleOpenFullscreen}
                          className="hidden lg:flex absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center gap-3 backdrop-blur-[2px] z-20 cursor-pointer"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenFullscreen();
                            }}
                            className="p-3 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors border border-white/20"
                            title="放大预览"
                          >
                            <Eye size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleExport();
                            }}
                            disabled={isExporting}
                            className="p-3 rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-50 transition-colors border border-white/20"
                            title="导出"
                          >
                            {isExporting ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeItem(activeItem.id);
                            }}
                            className="p-3 rounded-full bg-red-500/20 text-red-300 hover:bg-red-500/40 transition-colors border border-red-500/30"
                            title="删除"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* Desktop Bottom Thumbnail Strip */}
          {items.length > 0 && (
            <div
              className={`hidden lg:flex relative z-10 w-full pl-4 pr-3 py-2.5 border-t ${theme.border} items-center gap-0 shrink-0 overflow-hidden`}
            >
              <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar pr-3">
                <MotionReorderGroup
                  axis="x"
                  values={items.map((it) => it.id)}
                  onReorder={reorderItemsByIds}
                  className="flex items-center gap-2 list-none m-0 p-0"
                >
                  {items.map((it, idx) => (
                    <MotionReorderItem
                      key={it.id}
                      value={it.id}
                      layout="position"
                      transition={QUEUE_REORDER_SPRING}
                      whileDrag={{ scale: 1.07, y: -2, zIndex: 30 }}
                      onDragStart={() => {
                        desktopDragHappenedRef.current = false;
                      }}
                      onDrag={() => {
                        desktopDragHappenedRef.current = true;
                      }}
                      onDragEnd={() => {
                        setTimeout(() => {
                          desktopDragHappenedRef.current = false;
                        }, 60);
                      }}
                      onClick={() => {
                        if (desktopDragHappenedRef.current) return;
                        setActiveId(it.id);
                      }}
                      className={`group/thumb relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 cursor-grab active:cursor-grabbing select-none transition-colors ${
                        activeItem?.id === it.id
                          ? isDark
                            ? 'border-white shadow-md'
                            : 'border-[#141416] shadow-md'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={it.thumbUrl} alt={it.name} draggable={false} className="w-full h-full object-cover pointer-events-none" />
                      <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeItem(it.id);
                        }}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-[4px] bg-black/70 text-white flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 hover:bg-red-500 transition-all"
                        aria-label="移除"
                      >
                        <X size={10} />
                      </button>
                    </MotionReorderItem>
                  ))}
                </MotionReorderGroup>
              </div>
              <div className={`relative z-20 shrink-0 flex items-center gap-2 pl-2.5 border-l ${theme.border}`}>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`shrink-0 w-12 h-12 rounded-[8px] border border-dashed ${theme.border} ${theme.btnBg} flex items-center justify-center opacity-80 hover:opacity-100 transition-opacity`}
                  title="继续添加原稿"
                >
                  <Upload size={16} />
                </button>
                <button
                  type="button"
                  onClick={clearAllItems}
                  className="shrink-0 h-12 px-3 rounded-[8px] text-[11px] font-medium text-red-400 hover:bg-red-500/15 inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <Trash2 size={12} />
                  <span>清空</span>
                </button>
              </div>
            </div>
          )}

          {/* Mobile Queue */}
          {items.length > 0 && (
            <MobileDraggableQueue
              items={items.map((it, idx) => ({
                id: it.id,
                thumbSrc: it.thumbUrl,
                name: it.name,
                badgeText: String(idx + 1),
                bottomLabel: it.isSample ? '示例' : undefined,
              }))}
              activeId={activeItem?.id || null}
              onSelect={(id) => setActiveId(id)}
              onReorderIds={reorderItemsByIds}
              onUploadClick={() => fileInputRef.current?.click()}
              onRemoveId={removeItem}
              isOpen={isMobileQueueOpen}
              onToggleOpen={setIsMobileQueueOpen}
              onHeightChange={setMobileQueueCutPx}
              isDark={isDark}
              imageFit="cover"
              panelStyle={glassPanelStyle(isDark)}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default CyanotypeStudio;
