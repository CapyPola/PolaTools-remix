import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, Reorder, useMotionValue, animate } from 'framer-motion';

const MotionReorderGroup = Reorder.Group as unknown as React.ComponentType<any>;
const MotionReorderItem = Reorder.Item as unknown as React.ComponentType<any>;
const VAULT_REORDER_SPRING = { type: 'spring' as const, stiffness: 340, damping: 33, mass: 0.85 };
import {
  ArrowLeft,
  Upload,
  Download,
  Trash2,
  Image as ImageIcon,
  Palette,
  Crop,
  Sliders,
  Type,
  Sparkles,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  RefreshCw,
  Maximize,
  X,
  Loader2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Move,
  RotateCw,
  Wand2,
  Check,
  Archive,
  Save,
  Lock,
  GripVertical,
  LayoutGrid,
  Plus,
  FileText,
  Bold,
  Italic,
  Underline,
  Undo2,
  Redo2,
  Pencil
} from 'lucide-react';
import {
  VaultItem,
  VaultKind,
  VaultEditablePhoto,
  VaultEditableCardData,
  formatDateKey,
  getVaultItemSide,
  sortVaultItems,
  saveVaultItem,
  updateVaultSortOrders,
  resetVaultSortOrderByKind,
  getAllVaultItems,
  deleteVaultItem,
  clearVaultByKind
} from '../utils/calendarVault';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
  glassDropdownStyle,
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
import { LiquidSegmented, LiquidChipGrid } from './LiquidSegmented';
import { GlassSelect } from './GlassSelect';
import { GlassColorPicker } from './GlassColorPicker';
import { GlassSwitch } from './GlassSwitch';
import { CollapsibleSection } from './CollapsibleSection';
import { useCachedState } from '../utils/toolCache';
import {
  applyAsciiCardEffect,
  ASCII_CARD_PRESETS,
  ASCII_DISTRIBUTION_OPTIONS,
  DEFAULT_ASCII_CARD_SETTINGS,
  randomizeAsciiCardSettings,
  type AsciiCardSettings,
  type AsciiDistribution,
} from '../utils/asciiCardEffect';
import {
  downloadLosslessPdf,
  preloadPdfLib,
  PDF_DPI_PRESETS,
  type LosslessPdfPage,
  type PdfDpiPreset,
} from '../utils/losslessPdf';
import {
  getStatutoryHolidayRangeName,
  getDateSubLabel,
  type DateSubLabel,
} from '../utils/holidays';
import ImageCropModal, { type NormalizedCropRect } from './ImageCropModal';

declare global {
  interface Window {
    JSZip: any;
  }
}

interface CalendarEditorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

type LayoutStyle = 'classic' | 'editorial' | 'strip' | 'split' | 'boxed' | 'minimal';
type DailyPreset = 'polaroid_left' | 'center_inline';
type LangStyle = 'zh' | 'en' | 'en_short' | 'num_en';
type CardTexture = 'none' | 'paper' | 'dots' | 'grid' | 'kraft';
type TapeStyle = 'none' | 'top' | 'corners' | 'diagonal' | 'sides';
type EdgeStyle = 'normal' | 'circle' | 'torn' | 'torn_bottom' | 'stamp' | 'film';
type StampStyle = 'none' | 'postmark' | 'viewfinder' | 'paperclip' | 'star';
type LightLeakStyle = 'none' | 'warm' | 'crimson' | 'lavender';
type PhotoFilter = 'none' | 'vintage' | 'bw' | 'film' | 'warm' | 'cool' | 'fade' | 'soft';
type DragTarget = 'auto' | 'photo' | 'calendar';
type SidebarTab = 'media' | 'size' | 'base' | 'art';
type HolidayMarkStyle = 'handdrawn' | 'circle' | 'dashed' | 'fill' | 'highlight';
type CardSide = 'front' | 'back';
type PhotoLayoutMode = 'single' | 'collage';
type CollageLayout = '2h' | '2v' | '3t' | '3l' | '4g' | '6g';

interface SizePreset {
  id: string;
  label: string;
  ratioLabel: string;
  w: number;
  h: number;
}

interface PhotoTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

interface CalendarImageItem {
  id: string;
  name: string;
  src: string;            // Active (possibly cropped) full-res ObjectURL for export
  origSrc: string;        // Uncropped original ObjectURL for non-destructive re-cropping
  origWidth: number;
  origHeight: number;
  thumbSrc: string;       // Compact <=160px JPEG thumbnail for sidebar & filmstrip DOM lists
  previewSrc: string;     // Downscaled <=1280px ObjectURL (or same as src if small)
  previewImg: HTMLImageElement; // Fast pre-downscaled bitmap used during live preview
  img: HTMLImageElement;  // Full-resolution bitmap used strictly for export
  width: number;
  height: number;
  mimeType: string;
  cropRect?: NormalizedCropRect | null;
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  isCover?: boolean;
  customStyle?: Partial<CalendarStyleState>;
  transform: PhotoTransform;
}

const safeRevokeUrl = (url: string | undefined, exclude?: Set<string>) => {
  if (!url || !url.startsWith('blob:')) return;
  if (exclude && exclude.has(url)) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore
  }
};

const loadHtmlImage = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const buildThumbAndPreview = async (
  fullImg: HTMLImageElement,
  fallbackSrc: string
): Promise<{ thumbSrc: string; previewSrc: string; previewImg: HTMLImageElement }> => {
  const natW = fullImg.naturalWidth || 1;
  const natH = fullImg.naturalHeight || 1;

  // Compact thumbnail (<=160px) for fast DOM rendering in sidebar & bottom filmstrip
  const THUMB_MAX = 160;
  const tScale = Math.min(1, THUMB_MAX / Math.max(natW, natH));
  const tw = Math.max(1, Math.round(natW * tScale));
  const th = Math.max(1, Math.round(natH * tScale));
  const tCanvas = document.createElement('canvas');
  tCanvas.width = tw;
  tCanvas.height = th;
  const tCtx = tCanvas.getContext('2d');
  if (tCtx) {
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = 'medium';
    tCtx.drawImage(fullImg, 0, 0, tw, th);
  }
  const thumbSrc = tCanvas.toDataURL('image/jpeg', 0.76);

  // Downscaled preview bitmap (<=1280px) so live canvas filters/blurs/drags stay 60fps
  const PREVIEW_MAX = 1280;
  if (Math.max(natW, natH) <= PREVIEW_MAX) {
    return { thumbSrc, previewSrc: fallbackSrc, previewImg: fullImg };
  }
  const pScale = PREVIEW_MAX / Math.max(natW, natH);
  const pw = Math.max(1, Math.round(natW * pScale));
  const ph = Math.max(1, Math.round(natH * pScale));
  const pCanvas = document.createElement('canvas');
  pCanvas.width = pw;
  pCanvas.height = ph;
  const pCtx = pCanvas.getContext('2d');
  if (pCtx) {
    pCtx.imageSmoothingEnabled = true;
    pCtx.imageSmoothingQuality = 'high';
    pCtx.drawImage(fullImg, 0, 0, pw, ph);
  }
  const previewBlob = await new Promise<Blob | null>((resolve) =>
    pCanvas.toBlob(resolve, 'image/webp', 0.88)
  );
  if (previewBlob) {
    const previewSrc = URL.createObjectURL(previewBlob);
    const loaded = await loadHtmlImage(previewSrc);
    if (loaded) {
      return { thumbSrc, previewSrc, previewImg: loaded };
    }
    safeRevokeUrl(previewSrc);
  }
  return { thumbSrc, previewSrc: fallbackSrc, previewImg: fullImg };
};

/**
 * Computes a photo scale so the entire image fits inside the card with balanced
 * margins according to its aspect ratio (never 100% full-bleed on initial upload).
 */
const computeAdaptiveFitScale = (
  imgW: number,
  imgH: number,
  cardW: number,
  cardH: number,
  photoFit: 'cover' | 'contain',
  marginRatio = 0.86
): number => {
  if (imgW <= 0 || imgH <= 0 || cardW <= 0 || cardH <= 0) return marginRatio;
  const imgRatio = imgW / imgH;
  const cardRatio = cardW / cardH;
  let fitScale = marginRatio;
  if (photoFit === 'cover') {
    if (imgRatio > cardRatio) {
      fitScale = marginRatio * (cardRatio / imgRatio);
    } else {
      fitScale = marginRatio * (imgRatio / cardRatio);
    }
  }
  return Number(Math.max(0.25, Math.min(0.92, fitScale)).toFixed(2));
};

interface CalendarStyleState {
  // Card base
  bgColor: string;
  cardTexture: CardTexture;
  textureOpacity: number;

  // Photo appearance
  photoFit: 'contain' | 'cover';
  photoRadius: number;
  photoBorder: number;
  photoBorderColor: string;
  polaroidBottom: boolean;
  photoShadow: number;
  photoShadowBlur: number;
  photoOpacity: number;
  photoFilter: PhotoFilter;
  photoOverlayOpacity: number;
  photoOverlayColor: string;

  // Shared typography & positioning
  lang: LangStyle;
  fontFamily: string;
  calX: number; // % of canvas width (0..100)
  calY: number; // % of canvas height (0..100)
  align: 'left' | 'center' | 'right';
  textColor: string;
  weekendColor: string;
  accentColor: string;
  calBgColor: string;
  calBgOpacity: number;
  calBgRadius: number;
  showYear: boolean;
  subtitle: string;

  // Independent Title / Header typography
  headerScale: number; // 0.5..2.0
  headerLetterSpacing: number; // -12..18 (in u units)
  headerLineHeight: number; // 0.45..2.4
  headerBold?: boolean;
  headerItalic?: boolean;
  headerUnderline?: boolean;

  // Independent Body / Dates typography
  bodyScale: number; // 0.5..2.0
  bodyLetterSpacing: number; // -10..18 (in u units)
  bodyLineHeight: number; // 0.55..2.6
  bodyBold?: boolean;
  bodyItalic?: boolean;
  bodyUnderline?: boolean;

  // Monthly-only settings
  layout: LayoutStyle;
  weekStartsMonday: boolean;
  showWeekdays: boolean;
  highlightWeekend: boolean;
  showDivider: boolean;

  // Daily-only settings
  dailyPreset: DailyPreset;

  // Art & collage effects
  edgeStyle: EdgeStyle;
  tapeStyle: TapeStyle;
  tapeColor: string;
  stampStyle: StampStyle;
  stampColor: string;
  lightLeak: LightLeakStyle;
  grain: number;
  vignette: number;

  // Multi-photo collage on single card
  photoLayoutMode?: PhotoLayoutMode;
  collageLayout?: CollageLayout;
  collageGap?: number;

  // Text appearance options (managed in Base -> Color & Display Options)
  textOpacity?: number;
  textSaturation?: number;
  autoContrastOverlap?: boolean;

  // Cover content options (monthly mode front & back)
  coverShowText?: boolean;
  coverShowYear?: boolean;
  coverShowMonth?: boolean;
  coverShowCustomText?: boolean;
  coverTitle?: string;
  coverCustomText?: string;

  // Card-level ASCII art effect (referenced from ascii.capypola.cn)
  asciiCard?: AsciiCardSettings;

  // Holiday & custom special date markers
  markHolidays: boolean;
  holidayMarkStyle: HolidayMarkStyle;
  markColor: string;
  customMarkedDates: string[];
  excludedHolidayDates: string[];
  showHolidayLabels?: boolean;
  showLunarDates?: boolean;
  subLabelFontFamily?: string;
  subLabelBold?: boolean;
  subLabelItalic?: boolean;
  subLabelUnderline?: boolean;
  excludedSubLabelDates?: string[];
  holidayIncludeStatutory?: boolean;
  holidayIncludeTraditional?: boolean;
  holidayIncludeInternational?: boolean;
  showCalendar?: boolean;
}

const SHARED_BASE_STYLE_KEYS: Array<keyof CalendarStyleState> = [
  'showCalendar',
  'layout',
  'dailyPreset',
  'lang',
  'weekStartsMonday',
  'fontFamily',
  'align',
  'textColor',
  'weekendColor',
  'accentColor',
  'calBgColor',
  'calBgOpacity',
  'calBgRadius',
  'showYear',
  'subtitle',
  'headerScale',
  'headerLetterSpacing',
  'headerLineHeight',
  'headerBold',
  'headerItalic',
  'headerUnderline',
  'bodyScale',
  'bodyLetterSpacing',
  'bodyLineHeight',
  'bodyBold',
  'bodyItalic',
  'bodyUnderline',
  'calX',
  'calY',
  'showWeekdays',
  'highlightWeekend',
  'showDivider',
  'markHolidays',
  'holidayMarkStyle',
  'markColor',
  'customMarkedDates',
  'excludedHolidayDates',
  'showHolidayLabels',
  'showLunarDates',
  'subLabelFontFamily',
  'subLabelBold',
  'subLabelItalic',
  'subLabelUnderline',
  'excludedSubLabelDates',
  'holidayIncludeStatutory',
  'holidayIncludeTraditional',
  'holidayIncludeInternational',
  'textOpacity',
  'textSaturation',
  'autoContrastOverlap',
];

const PER_CARD_BASE_KEYS: Array<keyof CalendarStyleState> = [
  ...SHARED_BASE_STYLE_KEYS,
  'coverShowText',
  'coverShowYear',
  'coverShowMonth',
  'coverShowCustomText',
  'coverTitle',
  'coverCustomText',
];

// Fixed Daily Calendar size: 88 x 107 mm (exact ratio at 24px/mm ≈ 610 DPI)
const DAILY_FIXED_SIZE = { w: 2112, h: 2568, mmLabel: '88 × 107 mm' };

const SIZE_PRESETS: SizePreset[] = [
  { id: '9:16', label: '手机壁纸', ratioLabel: '9:16', w: 2160, h: 3840 },
  { id: '3:4', label: '竖版海报', ratioLabel: '3:4', w: 2400, h: 3200 },
  { id: '4:5', label: '社媒卡片', ratioLabel: '4:5', w: 2400, h: 3000 },
  { id: '1:1', label: '方形卡片', ratioLabel: '1:1', w: 3000, h: 3000 },
  { id: '5:7', label: '桌历相纸', ratioLabel: '5:7', w: 2500, h: 3500 },
  { id: '2:3', label: '经典照片', ratioLabel: '2:3', w: 2400, h: 3600 },
  { id: 'A4', label: 'A4 打印', ratioLabel: 'A4', w: 2480, h: 3508 },
  { id: '14x19', label: '挂历比例', ratioLabel: '14:19', w: 2240, h: 3040 },
  { id: '88x107', label: '日历尺寸', ratioLabel: '88×107mm', w: DAILY_FIXED_SIZE.w, h: DAILY_FIXED_SIZE.h },
];

const CARD_BG_SWATCHES = [
  { color: '#F7F3EC', name: '暖米纸' },
  { color: '#FFFFFF', name: '纯净白' },
  { color: '#FAF0EF', name: '淡樱粉' },
  { color: '#EDF1EA', name: '灰鼠尾' },
  { color: '#E8EDF2', name: '雾霾蓝' },
  { color: '#E7DAC7', name: '牛皮纸' },
  { color: '#1C1C1E', name: '炭灰黑' },
  { color: '#0F172A', name: '午夜蓝' },
];

const TAPE_SWATCHES = ['#EAE0C8', '#F2D2D8', '#D1DEC9', '#CAD9E6', '#2C2C2E', '#E3C396'];

const FONTS = [
  { name: 'Courier Prime - 经典打字机', value: '"Courier Prime", "Courier New", Courier, monospace' },
  { name: 'Special Elite - 复古打字机', value: '"Special Elite", "Courier Prime", "Courier New", monospace' },
  { name: 'IBM Plex Mono - 现代等宽', value: '"IBM Plex Mono", "SFMono-Regular", Consolas, monospace' },
  { name: 'System UI - 默认无衬线', value: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif' },
  { name: 'Georgia - 经典衬线', value: 'Georgia, "Times New Roman", "Songti SC", serif' },
  { name: 'Caveat - 随性手写', value: '"Caveat", cursive' },
  { name: 'Pacifico - 复古圆体', value: '"Pacifico", cursive' },
  { name: 'Long Cang - 灵动草书', value: '"Long Cang", cursive' },
  { name: 'Ma Shan Zheng - 苍劲书法', value: '"Ma Shan Zheng", cursive' },
  { name: 'Shadows Into Light - 纤细手写', value: '"Shadows Into Light", cursive' },
  { name: 'Monsieur La Doulaise - 华丽花体', value: '"Monsieur La Doulaise", cursive' },
  { name: 'UnifrakturMaguntia - 古典哥特', value: '"UnifrakturMaguntia", cursive' },
  { name: 'PingFang SC - 苹方简体', value: '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif' },
];

const CHINESE_SUB_LABEL_FONTS = [
  { name: 'PingFang SC - 苹方黑体', value: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif' },
  { name: 'Microsoft YaHei - 微软雅黑', value: '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif' },
  { name: 'Noto Sans SC - 思源黑体', value: '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif' },
  { name: 'Songti SC - 宋体 / 明体', value: '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif' },
  { name: 'Kaiti SC - 楷体', value: '"Kaiti SC", "STKaiti", "KaiTi", "DFKai-SB", "Noto Serif SC", serif' },
  { name: 'FangSong - 仿宋', value: '"FangSong", "STFangsong", "STSong", serif' },
  { name: 'Yuanti SC - 圆体', value: '"Yuanti SC", "STYuanti", "YouYuan", "PingFang SC", sans-serif' },
  { name: 'STZhongsong - 华文中宋', value: '"STZhongsong", "Songti SC", "SimSun", serif' },
  { name: 'Ma Shan Zheng - 马善政楷书', value: '"Ma Shan Zheng", "Kaiti SC", serif' },
  { name: 'Long Cang - 龙藏草书', value: '"Long Cang", "Kaiti SC", cursive' },
];

const COLLAGE_LAYOUTS: { value: CollageLayout; label: string; slots: number }[] = [
  { value: '2h', label: '左右双图', slots: 2 },
  { value: '2v', label: '上下双图', slots: 2 },
  { value: '3t', label: '上1下2', slots: 3 },
  { value: '3l', label: '左1右2', slots: 3 },
  { value: '4g', label: '四宫格', slots: 4 },
  { value: '6g', label: '六宫格', slots: 6 },
];

const PHOTO_FILTERS: { id: PhotoFilter; name: string; css: string }[] = [
  { id: 'none', name: '原图', css: 'none' },
  { id: 'vintage', name: '复古', css: 'sepia(0.32) contrast(1.06) brightness(0.96)' },
  { id: 'film', name: '胶片', css: 'contrast(1.16) saturate(1.08) brightness(0.95)' },
  { id: 'warm', name: '暖阳', css: 'sepia(0.22) saturate(1.2) brightness(1.02)' },
  { id: 'cool', name: '清冷', css: 'saturate(0.86) brightness(1.03) hue-rotate(-14deg)' },
  { id: 'fade', name: '褪色', css: 'contrast(0.88) brightness(1.08) saturate(0.82)' },
  { id: 'soft', name: '柔光', css: 'brightness(1.06) contrast(0.94) saturate(0.92)' },
  { id: 'bw', name: '黑白', css: 'grayscale(1) contrast(1.15)' },
];

const LAYOUT_OPTIONS: { value: LayoutStyle; label: string; desc: string }[] = [
  { value: 'editorial', label: '杂志刊头', desc: '大号月数 + 极简分割' },
  { value: 'classic', label: '经典网格', desc: '标准 7 列月历' },
  { value: 'strip', label: '极简横排', desc: '单行日期条状排布' },
  { value: 'split', label: '左右分栏', desc: '左侧大标题 + 右侧网格' },
  { value: 'boxed', label: '格纹卡片', desc: '细线方格日历框' },
  { value: 'minimal', label: '诗意留白', desc: '宽松字距轻盈排版' },
];

const LANG_OPTIONS: { value: LangStyle; label: string; desc?: string }[] = [
  { value: 'en', label: '英文全称', desc: 'DECEMBER / SUNDAY' },
  { value: 'en_short', label: '英文简写', desc: 'DEC / SUN' },
  { value: 'num_en', label: '数字与英文', desc: '12 · DECEMBER' },
  { value: 'zh', label: '中文', desc: '12月 / 周日' },
];

const DAILY_PRESET_OPTIONS: { value: DailyPreset; label: string; desc: string }[] = [
  { value: 'polaroid_left', label: '底左双行', desc: '20  SUNDAY / /12/2026' },
  { value: 'center_inline', label: '居中横排', desc: 'SATURDAY   7   MARCH' },
];

const MONTHS_EN = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];
const MONTHS_EN_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAYS_ZH_FULL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEKDAYS_EN_FULL = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const WEEKDAYS_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const WEEKDAYS_EN_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const DEFAULT_STYLE: CalendarStyleState = {
  bgColor: '#F7F3EC',
  cardTexture: 'paper',
  textureOpacity: 0.4,

  photoFit: 'cover',
  photoRadius: 8,
  photoBorder: 0,
  photoBorderColor: '#FFFFFF',
  polaroidBottom: false,
  photoShadow: 0.16,
  photoShadowBlur: 32,
  photoOpacity: 1,
  photoFilter: 'none',
  photoOverlayOpacity: 0,
  photoOverlayColor: '#000000',

  lang: 'en',
  fontFamily: FONTS[4].value,
  calX: 50,
  calY: 80,
  align: 'center',
  textColor: '#262320',
  weekendColor: '#B55D4C',
  accentColor: '#B55D4C',
  calBgColor: '#FFFFFF',
  calBgOpacity: 0,
  calBgRadius: 16,
  showYear: true,
  subtitle: '',

  headerScale: 1,
  headerLetterSpacing: 0,
  headerLineHeight: 1.25,

  bodyScale: 1,
  bodyLetterSpacing: 0,
  bodyLineHeight: 1.45,

  layout: 'editorial',
  weekStartsMonday: true,
  showWeekdays: true,
  highlightWeekend: true,
  showDivider: true,
  markHolidays: false,
  holidayMarkStyle: 'handdrawn',
  markColor: '#B55D4C',
  customMarkedDates: [],
  excludedHolidayDates: [],
  showHolidayLabels: false,
  showLunarDates: false,
  subLabelFontFamily: '',
  excludedSubLabelDates: [],
  holidayIncludeStatutory: true,
  holidayIncludeTraditional: true,
  holidayIncludeInternational: true,

  dailyPreset: 'polaroid_left',

  photoLayoutMode: 'single',
  collageLayout: '2h',
  collageGap: 10,

  textOpacity: 1,
  textSaturation: 1,
  autoContrastOverlap: false,
  coverShowText: true,
  coverShowYear: true,
  coverShowMonth: false,
  coverShowCustomText: true,
  coverTitle: '',
  coverCustomText: 'TWELVE MOMENTS',
  asciiCard: { ...DEFAULT_ASCII_CARD_SETTINGS },

  edgeStyle: 'normal',
  tapeStyle: 'top',
  tapeColor: '#EAE0C8',
  stampStyle: 'none',
  stampColor: '#8B4A3E',
  lightLeak: 'none',
  grain: 0.12,
  vignette: 0,
  showCalendar: true,
};

const DEFAULT_BACK_STYLE: CalendarStyleState = {
  ...DEFAULT_STYLE,
  showCalendar: false,
  coverShowText: true,
  coverShowYear: true,
  coverShowMonth: false,
  coverShowCustomText: true,
};

// --- CUSTOM GLASS DROPDOWN COMPONENT ---
// Shared GlassSelect imported from ./GlassSelect

// --- CANVAS TEXT HELPERS (Consistent letter-spacing across browsers) ---
const measureTrackedText = (ctx: CanvasRenderingContext2D, text: string, spacing: number) => {
  if (!text) return 0;
  if (Math.abs(spacing) < 0.05) return ctx.measureText(text).width;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += ctx.measureText(text[i]).width;
    if (i < text.length - 1) total += spacing;
  }
  return total;
};

const parseColorRgba = (color: string): { r: number; g: number; b: number; a: number } | null => {
  const s = color.trim();
  if (s.startsWith('#')) {
    const clean = s.slice(1);
    const full = clean.length === 3
      ? clean.split('').map(c => c + c).join('')
      : clean.length >= 6
        ? clean.slice(0, 6)
        : clean.padEnd(6, '0');
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return null;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (m) {
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] !== undefined ? Number(m[4]) : 1,
    };
  }
  return null;
};

const applySaturationRgb = (r: number, g: number, b: number, sat: number) => {
  if (Math.abs(sat - 1) < 0.01) return { r, g, b };
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return {
    r: Math.max(0, Math.min(255, Math.round(lum + (r - lum) * sat))),
    g: Math.max(0, Math.min(255, Math.round(lum + (g - lum) * sat))),
    b: Math.max(0, Math.min(255, Math.round(lum + (b - lum) * sat))),
  };
};

const adjustCssColorSaturation = (color: string, sat: number): string => {
  if (Math.abs(sat - 1) < 0.01) return color;
  const parsed = parseColorRgba(color);
  if (!parsed) return color;
  const adj = applySaturationRgb(parsed.r, parsed.g, parsed.b, sat);
  return parsed.a < 1
    ? `rgba(${adj.r}, ${adj.g}, ${adj.b}, ${parsed.a})`
    : `rgb(${adj.r}, ${adj.g}, ${adj.b})`;
};

let activeTextEffectState: {
  u: number;
  accentColor: string;
  textOpacity: number;
  textSaturation: number;
} | null = null;

const drawCalendarBackdrop = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  bgColor: string,
  bgOpacity: number
) => {
  if (bgOpacity <= 0) return;
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, radius);
  else ctx.rect(x, y, w, h);
  ctx.closePath();
  ctx.fillStyle = hexToRgba(bgColor, bgOpacity);
  ctx.fill();
  ctx.restore();
};

const drawTrackedTextRaw = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
  align: CanvasTextAlign = 'left',
  stroke = false
) => {
  if (!text) return 0;
  const totalW = measureTrackedText(ctx, text, spacing);
  if (Math.abs(spacing) < 0.05) {
    const prevAlign = ctx.textAlign;
    ctx.textAlign = align;
    if (stroke) ctx.strokeText(text, x, y);
    else ctx.fillText(text, x, y);
    ctx.textAlign = prevAlign;
    return totalW;
  }

  let startX = x;
  if (align === 'center') startX = x - totalW / 2;
  else if (align === 'right' || align === 'end') startX = x - totalW;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  let cursor = startX;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (stroke) ctx.strokeText(ch, cursor, y);
    else ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + spacing;
  }
  ctx.textAlign = prevAlign;
  return totalW;
};

const drawTrackedText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
  align: CanvasTextAlign = 'left',
  stroke = false
) => {
  if (!text) return 0;
  const eff = activeTextEffectState;
  if (!eff || stroke) {
    return drawTrackedTextRaw(ctx, text, x, y, spacing, align, stroke);
  }

  ctx.save();
  ctx.globalAlpha = ctx.globalAlpha * eff.textOpacity;

  const currentFill = typeof ctx.fillStyle === 'string'
    ? adjustCssColorSaturation(ctx.fillStyle, eff.textSaturation)
    : eff.accentColor;
  if (typeof ctx.fillStyle === 'string') {
    ctx.fillStyle = currentFill;
  }

  const w = drawTrackedTextRaw(ctx, text, x, y, spacing, align, false);
  ctx.restore();
  return w;
};

const measureTrackedInkBox = (ctx: CanvasRenderingContext2D, text: string, spacing: number) => {
  const advanceW = measureTrackedText(ctx, text, spacing);
  if (!text) {
    return {
      advanceW: 0,
      inkLeft: 0,
      inkRight: 0,
      inkWidth: 0,
      inkAscent: 0,
      inkDescent: 0,
    };
  }
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  let cursor = 0;
  let inkLeft = Infinity;
  let inkRight = -Infinity;
  let inkAscent = 0;
  let inkDescent = 0;
  let hasMetrics = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const m = ctx.measureText(ch);
    if (typeof m.actualBoundingBoxAscent === 'number' && typeof m.actualBoundingBoxDescent === 'number') {
      hasMetrics = true;
      const cLeft = cursor - (typeof m.actualBoundingBoxLeft === 'number' ? m.actualBoundingBoxLeft : 0);
      const cRight = cursor + (typeof m.actualBoundingBoxRight === 'number' ? m.actualBoundingBoxRight : m.width);
      if (cLeft < inkLeft) inkLeft = cLeft;
      if (cRight > inkRight) inkRight = cRight;
      if (m.actualBoundingBoxAscent > inkAscent) inkAscent = m.actualBoundingBoxAscent;
      if (m.actualBoundingBoxDescent > inkDescent) inkDescent = m.actualBoundingBoxDescent;
    }
    cursor += m.width + (i < text.length - 1 ? spacing : 0);
  }
  ctx.textAlign = prevAlign;

  if (!hasMetrics || !Number.isFinite(inkLeft) || !Number.isFinite(inkRight)) {
    return {
      advanceW,
      inkLeft: 0,
      inkRight: advanceW,
      inkWidth: advanceW,
      inkAscent: 0,
      inkDescent: 0,
    };
  }

  return {
    advanceW,
    inkLeft,
    inkRight,
    inkWidth: Math.max(0, inkRight - inkLeft),
    inkAscent,
    inkDescent,
  };
};

const getCollageCells = (
  x: number,
  y: number,
  w: number,
  h: number,
  layout: CollageLayout,
  gap: number
): Array<{ x: number; y: number; w: number; h: number }> => {
  const g = Math.max(0, Math.min(gap, Math.min(w, h) * 0.16));
  if (layout === '2h') {
    const cw = (w - g) / 2;
    return [
      { x, y, w: cw, h },
      { x: x + cw + g, y, w: cw, h },
    ];
  }
  if (layout === '2v') {
    const ch = (h - g) / 2;
    return [
      { x, y, w, h: ch },
      { x, y: y + ch + g, w, h: ch },
    ];
  }
  if (layout === '3t') {
    const topH = (h - g) * 0.54;
    const botH = h - g - topH;
    const cw = (w - g) / 2;
    return [
      { x, y, w, h: topH },
      { x, y: y + topH + g, w: cw, h: botH },
      { x: x + cw + g, y: y + topH + g, w: cw, h: botH },
    ];
  }
  if (layout === '3l') {
    const leftW = (w - g) * 0.54;
    const rightW = w - g - leftW;
    const ch = (h - g) / 2;
    return [
      { x, y, w: leftW, h },
      { x: x + leftW + g, y, w: rightW, h: ch },
      { x: x + leftW + g, y: y + ch + g, w: rightW, h: ch },
    ];
  }
  if (layout === '4g') {
    const cw = (w - g) / 2;
    const ch = (h - g) / 2;
    return [
      { x, y, w: cw, h: ch },
      { x: x + cw + g, y, w: cw, h: ch },
      { x, y: y + ch + g, w: cw, h: ch },
      { x: x + cw + g, y: y + ch + g, w: cw, h: ch },
    ];
  }
  // 6g adaptive grid
  const cols = w > h ? 3 : 2;
  const rows = w > h ? 2 : 3;
  const cw = (w - g * (cols - 1)) / cols;
  const ch = (h - g * (rows - 1)) / rows;
  const out: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push({ x: x + c * (cw + g), y: y + r * (ch + g), w: cw, h: ch });
    }
  }
  return out;
};

const extractPhotoPalette = (img: HTMLImageElement) => {
  const c = document.createElement('canvas');
  c.width = 24;
  c.height = 24;
  const cx = c.getContext('2d');
  if (!cx) {
    return {
      textColor: '#1E1E1E',
      accentColor: '#B55D4C',
      weekendColor: '#B55D4C',
      asciiColor: '#39FF88',
      gradColors: ['#38BDF8', '#A855F7', '#F472B6'],
    };
  }
  cx.drawImage(img, 0, 0, 24, 24);
  const { data } = cx.getImageData(0, 0, 24, 24);
  const samples: Array<{ r: number; g: number; b: number; sat: number; lum: number }> = [];
  let sumLum = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 40) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    sumLum += lum;
    samples.push({ r, g, b, sat, lum });
  }
  const toHex = (r: number, g: number, b: number) =>
    '#' +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();

  const bySat = [...samples].sort((a, b) => b.sat - a.sat);
  const p1 = bySat[Math.floor(bySat.length * 0.08)] || { r: 92, g: 135, b: 196, sat: 0.5, lum: 0.5 };
  const p2 = bySat.find(
    (s) => Math.hypot(s.r - p1.r, s.g - p1.g, s.b - p1.b) > 75
  ) || bySat[Math.floor(bySat.length * 0.3)] || p1;
  const p3 = bySat[Math.floor(bySat.length * 0.55)] || p2;

  const avgLum = samples.length > 0 ? sumLum / samples.length : 0.5;
  const accentHex = toHex(p1.r, p1.g, p1.b);
  const weekendHex = toHex(p2.r, p2.g, p2.b);
  const darkText = toHex(p1.r * 0.25, p1.g * 0.25, p1.b * 0.28);
  const lightText = toHex(225 + p1.r * 0.11, 225 + p1.g * 0.11, 225 + p1.b * 0.11);

  return {
    textColor: avgLum > 0.52 ? darkText : lightText,
    accentColor: accentHex,
    weekendColor: weekendHex,
    asciiColor: accentHex,
    gradColors: [toHex(p1.r, p1.g, p1.b), toHex(p2.r, p2.g, p2.b), toHex(p3.r, p3.g, p3.b)],
  };
};

const SRGB_LUM_LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_LUM_LUT[i] = c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const wcagContrastLum = (l1: number, l2: number): number =>
  (l1 > l2 ? l1 + 0.05 : l2 + 0.05) / (l1 > l2 ? l2 + 0.05 : l1 + 0.05);

// Reusable scratch canvases for ultra-fast real-time overlap contrast (zero per-frame GC & tiny GPU readback)
let overlapScratch: {
  bg: HTMLCanvasElement;
  bgCtx: CanvasRenderingContext2D;
  fg: HTMLCanvasElement;
  fgCtx: CanvasRenderingContext2D;
  mask: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
  out: HTMLCanvasElement;
  outCtx: CanvasRenderingContext2D;
} | null = null;

const getOverlapScratch = () => {
  if (overlapScratch) return overlapScratch;
  const bg = document.createElement('canvas');
  const fg = document.createElement('canvas');
  const mask = document.createElement('canvas');
  const out = document.createElement('canvas');
  const bgCtx = bg.getContext('2d', { willReadFrequently: true });
  const fgCtx = fg.getContext('2d', { willReadFrequently: true });
  const maskCtx = mask.getContext('2d');
  const outCtx = out.getContext('2d');
  if (!bgCtx || !fgCtx || !maskCtx || !outCtx) return null;
  overlapScratch = { bg, bgCtx, fg, fgCtx, mask, maskCtx, out, outCtx };
  return overlapScratch;
};

/**
 * Composites an offscreen calendar text layer onto baseCtx using a tiny GPU-downsampled
 * contrast mask (~64px max dim), avoiding full-res getImageData/putImageData stalls.
 * Only overlapping low-contrast regions blend smoothly toward crisp light/dark ink;
 * readable or non-overlapping text keeps its exact original color.
 */
const compositeWithOverlapContrast = (
  baseCtx: CanvasRenderingContext2D,
  textCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  bounds: { x: number; y: number; w: number; h: number }
) => {
  const rx = Math.max(0, Math.floor(bounds.x));
  const ry = Math.max(0, Math.floor(bounds.y));
  const rx2 = Math.min(width, Math.ceil(bounds.x + bounds.w));
  const ry2 = Math.min(height, Math.ceil(bounds.y + bounds.h));
  const rw = rx2 - rx;
  const rh = ry2 - ry;
  if (rw <= 0 || rh <= 0) {
    baseCtx.drawImage(textCanvas, 0, 0);
    return;
  }

  const s = getOverlapScratch();
  if (!s) {
    baseCtx.drawImage(textCanvas, rx, ry, rw, rh, rx, ry, rw, rh);
    return;
  }

  // Compact grid (<= 64 cells on long edge) -> ~1,000–2,000 pixels readback instead of 250,000+
  const maxGrid = 64;
  const scale = Math.min(1, maxGrid / Math.max(rw, rh));
  const gw = Math.max(4, Math.round(rw * scale));
  const gh = Math.max(4, Math.round(rh * scale));

  if (s.bg.width !== gw || s.bg.height !== gh) {
    s.bg.width = gw; s.bg.height = gh;
    s.fg.width = gw; s.fg.height = gh;
    s.mask.width = gw; s.mask.height = gh;
  }

  // Hardware-accelerated box downsampling of PURE pre-text background & text layers
  s.bgCtx.clearRect(0, 0, gw, gh);
  s.bgCtx.imageSmoothingEnabled = true;
  s.bgCtx.imageSmoothingQuality = 'medium';
  s.bgCtx.drawImage(baseCtx.canvas, rx, ry, rw, rh, 0, 0, gw, gh);

  s.fgCtx.clearRect(0, 0, gw, gh);
  s.fgCtx.imageSmoothingEnabled = true;
  s.fgCtx.imageSmoothingQuality = 'medium';
  s.fgCtx.drawImage(textCanvas, rx, ry, rw, rh, 0, 0, gw, gh);

  // Draw original crisp text onto baseCtx after capturing clean background
  baseCtx.drawImage(textCanvas, rx, ry, rw, rh, rx, ry, rw, rh);

  const bgData = s.bgCtx.getImageData(0, 0, gw, gh).data;
  const fgData = s.fgCtx.getImageData(0, 0, gw, gh).data;
  const maskImg = s.maskCtx.createImageData(gw, gh);
  const md = maskImg.data;
  const occupied = new Uint8Array(gw * gh);

  const lightR = 248, lightG = 247, lightB = 244;
  const lightLum = 0.2126 * SRGB_LUM_LUT[lightR] + 0.7152 * SRGB_LUM_LUT[lightG] + 0.0722 * SRGB_LUM_LUT[lightB];
  const darkR = 22, darkG = 22, darkB = 24;
  const darkLum = 0.2126 * SRGB_LUM_LUT[darkR] + 0.7152 * SRGB_LUM_LUT[darkG] + 0.0722 * SRGB_LUM_LUT[darkB];

  const total = gw * gh;
  for (let p = 0; p < total; p++) {
    const i = p * 4;
    if (fgData[i + 3] < 6) continue;
    occupied[p] = 1;

    const fr = fgData[i];
    const fg = fgData[i + 1];
    const fb = fgData[i + 2];
    const br = bgData[i];
    const bg = bgData[i + 1];
    const bb = bgData[i + 2];

    const fLum = 0.2126 * SRGB_LUM_LUT[fr] + 0.7152 * SRGB_LUM_LUT[fg] + 0.0722 * SRGB_LUM_LUT[fb];
    const bLum = 0.2126 * SRGB_LUM_LUT[br] + 0.7152 * SRGB_LUM_LUT[bg] + 0.0722 * SRGB_LUM_LUT[bb];
    const contrast = wcagContrastLum(fLum, bLum);
    const dr = (fr - br) * 0.9;
    const dg = (fg - bg) * 1.15;
    const db = (fb - bb) * 0.7;
    const distSq = dr * dr + dg * dg + db * db;

    // Already readable -> keep exact original color
    if (contrast >= 3.35 && distSq >= 6084) continue;

    const cBad = contrast < 3.35 ? Math.min(1, (3.35 - contrast) / 1.45) : 0;
    const dBad = distSq < 6084 ? Math.min(1, (78 - Math.sqrt(distSq)) / 38) : 0;
    const t = Math.min(1, (cBad > dBad ? cBad : dBad) * 1.2);
    if (t <= 0.02) continue;

    const useLight = wcagContrastLum(lightLum, bLum) >= wcagContrastLum(darkLum, bLum);
    md[i] = useLight ? lightR : darkR;
    md[i + 1] = useLight ? lightG : darkG;
    md[i + 2] = useLight ? lightB : darkB;
    md[i + 3] = Math.round(t * 255);
  }

  // 1-pass neighbor copy into empty cells so bilinear stretch never dilutes edge contrast
  let anyOverride = false;
  for (let p = 0; p < total; p++) {
    if (md[p * 4 + 3] > 0) {
      anyOverride = true;
      break;
    }
  }
  if (!anyOverride) return;

  for (let gy = 0; gy < gh; gy++) {
    const y0 = Math.max(0, gy - 1);
    const y1 = Math.min(gh - 1, gy + 1);
    for (let gx = 0; gx < gw; gx++) {
      const p = gy * gw + gx;
      if (occupied[p]) continue;
      let bestA = 0, bestR = 0, bestG = 0, bestB = 0;
      for (let ny = y0; ny <= y1; ny++) {
        for (let nx = Math.max(0, gx - 1); nx <= Math.min(gw - 1, gx + 1); nx++) {
          const np = ny * gw + nx;
          if (!occupied[np]) continue;
          const ni = np * 4;
          if (md[ni + 3] > bestA) {
            bestA = md[ni + 3];
            bestR = md[ni];
            bestG = md[ni + 1];
            bestB = md[ni + 2];
          }
        }
      }
      if (bestA > 0) {
        const oi = p * 4;
        md[oi] = bestR;
        md[oi + 1] = bestG;
        md[oi + 2] = bestB;
        md[oi + 3] = bestA;
      }
    }
  }

  s.maskCtx.putImageData(maskImg, 0, 0);

  if (s.out.width !== rw || s.out.height !== rh) {
    s.out.width = rw;
    s.out.height = rh;
  }
  s.outCtx.globalCompositeOperation = 'source-over';
  s.outCtx.clearRect(0, 0, rw, rh);
  s.outCtx.drawImage(textCanvas, rx, ry, rw, rh, 0, 0, rw, rh);
  s.outCtx.globalCompositeOperation = 'source-in';
  s.outCtx.imageSmoothingEnabled = true;
  s.outCtx.imageSmoothingQuality = 'high';
  s.outCtx.drawImage(s.mask, 0, 0, gw, gh, 0, 0, rw, rh);
  s.outCtx.globalCompositeOperation = 'source-over';

  baseCtx.drawImage(s.out, 0, 0, rw, rh, rx, ry, rw, rh);
};

// Deterministic PRNG for torn paper edges
const seededRandom = (seed: number) => {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

const hexToRgba = (hex: string, alpha: number) => {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(0,0,0,${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const getCalendarMatrix = (year: number, month: number, weekStartsMonday: boolean) => {
  const firstDay = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const leading = weekStartsMonday ? (firstDay === 0 ? 6 : firstDay - 1) : firstDay;
  const cells: (number | null)[] = [];
  for (let i = 0; i < leading; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }
  return { rows, daysInMonth };
};

const isWeekendCol = (colIndex: number, weekStartsMonday: boolean) => {
  return weekStartsMonday ? colIndex === 5 || colIndex === 6 : colIndex === 0 || colIndex === 6;
};

const isWeekendDay = (year: number, month: number, day: number) => {
  const d = new Date(year, month - 1, day).getDay();
  return d === 0 || d === 6;
};

const addDaysToDate = (year: number, month: number, day: number, delta: number) => {
  const dt = new Date(year, month - 1, day + delta);
  return { year: dt.getFullYear(), month: dt.getMonth() + 1, day: dt.getDate() };
};

const toIsoDateKey = (year: number, month: number, day: number) =>
  `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const isColorLight = (hex: string) => {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return false;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 175;
};

const drawDateMarker = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  markStyle: HolidayMarkStyle,
  color: string,
  seed: number
) => {
  ctx.save();
  if (markStyle === 'fill') {
    ctx.fillStyle = hexToRgba(color, 0.92);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (markStyle === 'highlight') {
    ctx.translate(cx, cy);
    ctx.rotate(-0.09);
    const hw = r * 2.18;
    const hh = r * 1.48;
    ctx.fillStyle = hexToRgba(color, 0.28);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-hw / 2, -hh / 2, hw, hh, r * 0.45);
    else ctx.rect(-hw / 2, -hh / 2, hw, hh);
    ctx.fill();
  } else if (markStyle === 'dashed') {
    ctx.strokeStyle = hexToRgba(color, 0.92);
    ctx.lineWidth = Math.max(1.2, r * 0.13);
    ctx.lineCap = 'round';
    ctx.setLineDash([r * 0.36, r * 0.24]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.04, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (markStyle === 'circle') {
    ctx.strokeStyle = hexToRgba(color, 0.92);
    ctx.lineWidth = Math.max(1.3, r * 0.135);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.04, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // 'handdrawn' — organic sketchy ink/brush circle around the date
    const rand = seededRandom(seed);
    ctx.strokeStyle = hexToRgba(color, 0.9);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const rx = r * (1.08 + (rand() - 0.5) * 0.08);
    const ry = r * (0.98 + (rand() - 0.5) * 0.08);
    const tilt = (rand() - 0.5) * 0.35;
    const startAng = -Math.PI * 0.65 + (rand() - 0.5) * 0.4;
    const totalAng = Math.PI * 2.22;
    const steps = 26;

    ctx.lineWidth = Math.max(1.4, r * 0.145);
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = startAng + t * totalAng;
      const spiral = 1 + (t - 0.5) * 0.06 + Math.sin(ang * 3 + seed) * 0.035;
      const lx = Math.cos(ang) * rx * spiral;
      const ly = Math.sin(ang) * ry * spiral;
      const px = cx + lx * Math.cos(tilt) - ly * Math.sin(tilt);
      const py = cy + lx * Math.sin(tilt) + ly * Math.cos(tilt);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
};

const createTornEdgePath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  amp: number,
  step: number,
  seed: number,
  bottomOnly: boolean
) => {
  const rand = seededRandom(seed);
  ctx.beginPath();
  if (bottomOnly) {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    for (let px = x + w; px >= x; px -= step) {
      ctx.lineTo(px, y + h + (rand() - 0.5) * amp * 2);
    }
    ctx.closePath();
    return;
  }

  ctx.moveTo(x, y);
  for (let px = x; px <= x + w; px += step) ctx.lineTo(px, y + (rand() - 0.5) * amp * 2);
  for (let py = y; py <= y + h; py += step) ctx.lineTo(x + w + (rand() - 0.5) * amp * 2, py);
  for (let px = x + w; px >= x; px -= step) ctx.lineTo(px, y + h + (rand() - 0.5) * amp * 2);
  for (let py = y + h; py >= y; py -= step) ctx.lineTo(x + (rand() - 0.5) * amp * 2, py);
  ctx.closePath();
};

const createStampEdgePath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const spacing = r * 2.9;
  const countX = Math.max(4, Math.floor(w / spacing));
  const countY = Math.max(4, Math.floor(h / spacing));
  const stepX = w / countX;
  const stepY = h / countY;

  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < countX; i++) {
    const cx = x + stepX * (i + 0.5);
    ctx.lineTo(cx - r, y);
    ctx.arc(cx, y, r, Math.PI, 0, true);
  }
  ctx.lineTo(x + w, y);
  for (let i = 0; i < countY; i++) {
    const cy = y + stepY * (i + 0.5);
    ctx.lineTo(x + w, cy - r);
    ctx.arc(x + w, cy, r, -Math.PI / 2, Math.PI / 2, true);
  }
  ctx.lineTo(x + w, y + h);
  for (let i = countX - 1; i >= 0; i--) {
    const cx = x + stepX * (i + 0.5);
    ctx.lineTo(cx + r, y + h);
    ctx.arc(cx, y + h, r, 0, Math.PI, true);
  }
  ctx.lineTo(x, y + h);
  for (let i = countY - 1; i >= 0; i--) {
    const cy = y + stepY * (i + 0.5);
    ctx.lineTo(x, cy + r);
    ctx.arc(x, cy, r, Math.PI / 2, -Math.PI / 2, true);
  }
  ctx.closePath();
};

const drawWashiTapeStrip = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  angleDeg: number,
  color: string,
  seed: number
) => {
  const rand = seededRandom(seed);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = h * 0.25;
  ctx.shadowOffsetY = h * 0.08;

  const teeth = 7;
  const jag = h * 0.16;
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2);
  ctx.lineTo(w / 2, -h / 2);
  for (let i = 1; i < teeth; i++) {
    ctx.lineTo(w / 2 + (rand() - 0.5) * jag * 1.4, -h / 2 + (h / teeth) * i);
  }
  ctx.lineTo(w / 2, h / 2);
  ctx.lineTo(-w / 2, h / 2);
  for (let i = teeth - 1; i > 0; i--) {
    ctx.lineTo(-w / 2 + (rand() - 0.5) * jag * 1.4, -h / 2 + (h / teeth) * i);
  }
  ctx.closePath();
  ctx.fillStyle = hexToRgba(color, 0.78);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(1, h * 0.08);
  const gap = h * 0.45;
  for (let sx = -w; sx < w; sx += gap) {
    ctx.beginPath();
    ctx.moveTo(sx, -h);
    ctx.lineTo(sx + h * 1.2, h);
    ctx.stroke();
  }
  ctx.restore();
};

const drawPostmarkStamp = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  year: number,
  month: number,
  color: string
) => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-16 * Math.PI) / 180);
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.5, r * 0.045);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = Math.max(1, r * 0.03);
  ctx.beginPath();
  ctx.moveTo(-r * 0.78, -r * 0.24); ctx.lineTo(r * 0.78, -r * 0.24);
  ctx.moveTo(-r * 0.78, r * 0.24); ctx.lineTo(r * 0.78, r * 0.24);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(r * 0.26)}px "Courier Prime", Consolas, monospace`;
  ctx.fillText(`${year}.${String(month).padStart(2, '0')}`, 0, 0);
  ctx.font = `600 ${Math.round(r * 0.16)}px sans-serif`;
  ctx.fillText('CAPYPOLA', 0, -r * 0.5);
  ctx.fillText('MEMORY', 0, r * 0.5);

  ctx.lineWidth = Math.max(1, r * 0.032);
  for (let i = -2; i <= 2; i++) {
    const wy = i * r * 0.2;
    ctx.beginPath();
    ctx.moveTo(r * 1.15, wy);
    ctx.bezierCurveTo(r * 1.5, wy - r * 0.1, r * 1.8, wy + r * 0.1, r * 2.15, wy);
    ctx.stroke();
  }
  ctx.restore();
};

const drawPaperclip = (ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((12 * Math.PI) / 180);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.075);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = size * 0.12;
  ctx.shadowOffsetX = size * 0.05;
  ctx.shadowOffsetY = size * 0.08;

  const w = size * 0.34;
  const h = size;
  ctx.beginPath();
  ctx.moveTo(-w * 0.35, h * 0.2);
  ctx.lineTo(-w * 0.35, -h * 0.35);
  ctx.arc(0, -h * 0.35, w * 0.35, Math.PI, 0, false);
  ctx.lineTo(w * 0.35, h * 0.36);
  ctx.arc(-w * 0.05, h * 0.36, w * 0.4, 0, Math.PI, false);
  ctx.lineTo(-w * 0.45, -h * 0.22);
  ctx.stroke();
  ctx.restore();
};

const drawStarSticker = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-14 * Math.PI) / 180);
  ctx.fillStyle = hexToRgba(color, 0.85);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = (i * Math.PI) / 4;
    const dist = i % 2 === 0 ? r : r * 0.28;
    const px = Math.cos(rad) * dist;
    const py = Math.sin(rad) * dist;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

const drawViewfinderCorners = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  u: number,
  color: string
) => {
  const pad = 42 * u;
  const len = 44 * u;
  ctx.save();
  ctx.strokeStyle = hexToRgba(color, 0.6);
  ctx.lineWidth = Math.max(1.5, 2.5 * u);
  ctx.beginPath();
  ctx.moveTo(pad, pad + len); ctx.lineTo(pad, pad); ctx.lineTo(pad + len, pad);
  ctx.moveTo(w - pad - len, pad); ctx.lineTo(w - pad, pad); ctx.lineTo(w - pad, pad + len);
  ctx.moveTo(pad, h - pad - len); ctx.lineTo(pad, h - pad); ctx.lineTo(pad + len, h - pad);
  ctx.moveTo(w - pad - len, h - pad); ctx.lineTo(w - pad, h - pad); ctx.lineTo(w - pad, h - pad - len);
  ctx.stroke();

  const cross = 10 * u;
  ctx.lineWidth = Math.max(1, 1.5 * u);
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.moveTo(w / 2 - cross, pad); ctx.lineTo(w / 2 + cross, pad);
  ctx.moveTo(pad, h / 2 - cross); ctx.lineTo(pad, h / 2 + cross);
  ctx.moveTo(w - pad, h / 2 - cross); ctx.lineTo(w - pad, h / 2 + cross);
  ctx.stroke();
  ctx.restore();
};

const pickSharedBaseStyle = (src: CalendarStyleState): Partial<CalendarStyleState> => {
  const out: Partial<CalendarStyleState> = {};
  SHARED_BASE_STYLE_KEYS.forEach((k) => {
    const val = src[k];
    (out as Record<string, unknown>)[k] = Array.isArray(val) ? [...val] : val;
  });
  return out;
};

const resolveCardStyle = (
  base: CalendarStyleState,
  item: CalendarImageItem | null,
  slotMap: Record<string, Partial<CalendarStyleState>>,
  fallbackSlotKey: string
): CalendarStyleState => {
  const patch = item ? item.customStyle : slotMap[fallbackSlotKey];
  if (!patch) return base;
  return { ...base, ...patch };
};

const cloneCalendarStyle = (src: CalendarStyleState): CalendarStyleState => ({
  ...src,
  customMarkedDates: [...src.customMarkedDates],
  excludedHolidayDates: [...src.excludedHolidayDates],
  excludedSubLabelDates: src.excludedSubLabelDates ? [...src.excludedSubLabelDates] : [],
  asciiCard: src.asciiCard ? { ...src.asciiCard } : undefined,
});

const splitPerCardAndSideStyle = (
  fullStyle: CalendarStyleState
): { perCardPatch: Partial<CalendarStyleState>; sidePatch: Partial<CalendarStyleState> } => {
  const cloned = cloneCalendarStyle(fullStyle);
  const perCardKeySet = new Set<keyof CalendarStyleState>(PER_CARD_BASE_KEYS);
  const perCardPatch: Partial<CalendarStyleState> = {};
  const sidePatch: Partial<CalendarStyleState> = {};
  (Object.keys(cloned) as Array<keyof CalendarStyleState>).forEach((k) => {
    const val = cloned[k];
    if (perCardKeySet.has(k)) {
      (perCardPatch as Record<string, unknown>)[k] = val;
    } else {
      (sidePatch as Record<string, unknown>)[k] = val;
    }
  });
  return { perCardPatch, sidePatch };
};

interface EditorSnapshot {
  calendarMode: VaultKind;
  activeSide: CardSide;
  frontStyle: CalendarStyleState;
  backStyle: CalendarStyleState;
  frontSlotStyles: Record<string, Partial<CalendarStyleState>>;
  backSlotStyles: Record<string, Partial<CalendarStyleState>>;
  frontDefaultIsCover: boolean;
  backDefaultIsCover: boolean;
  frontImages: CalendarImageItem[];
  backImages: CalendarImageItem[];
  frontActiveImageId: string | null;
  backActiveImageId: string | null;
  frontDefaultTransform: PhotoTransform;
  backDefaultTransform: PhotoTransform;
  autoIncrementDate: boolean;
  defaultYear: number;
  defaultMonth: number;
  defaultDay: number;
  sizePresetId: string;
  monthlySize: { w: number; h: number };
  customRatioW: number;
  customRatioH: number;
  isCustomSize: boolean;
}

const shallowEqualRecord = (a?: object, b?: object): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a) as Array<keyof typeof a>;
  const kb = Object.keys(b) as Array<keyof typeof b>;
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    const va = a[k] as unknown;
    const vb = b[k] as unknown;
    if (va === vb) continue;
    if (Array.isArray(va) && Array.isArray(vb)) {
      if (va.length !== vb.length || va.some((x, idx) => x !== vb[idx])) return false;
      continue;
    }
    if (va && vb && typeof va === 'object' && typeof vb === 'object') {
      if (!shallowEqualRecord(va as object, vb as object)) return false;
      continue;
    }
    return false;
  }
  return true;
};

const isSameImageList = (a: CalendarImageItem[], b: CalendarImageItem[]): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ia = a[i];
    const ib = b[i];
    if (
      ia.id !== ib.id ||
      ia.src !== ib.src ||
      ia.origSrc !== ib.origSrc ||
      ia.year !== ib.year ||
      ia.month !== ib.month ||
      ia.day !== ib.day ||
      Boolean(ia.isCover) !== Boolean(ib.isCover) ||
      !shallowEqualRecord(ia.transform, ib.transform) ||
      !shallowEqualRecord(ia.customStyle, ib.customStyle)
    ) {
      return false;
    }
  }
  return true;
};

const isSameSlotMap = (
  a: Record<string, Partial<CalendarStyleState>>,
  b: Record<string, Partial<CalendarStyleState>>
): boolean => {
  if (a === b) return true;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!shallowEqualRecord(a[k], b[k])) return false;
  }
  return true;
};

const isSameEditorSnapshot = (a: EditorSnapshot | null, b: EditorSnapshot | null): boolean => {
  if (!a || !b) return false;
  return (
    a.calendarMode === b.calendarMode &&
    a.activeSide === b.activeSide &&
    a.frontDefaultIsCover === b.frontDefaultIsCover &&
    a.backDefaultIsCover === b.backDefaultIsCover &&
    a.frontActiveImageId === b.frontActiveImageId &&
    a.backActiveImageId === b.backActiveImageId &&
    a.autoIncrementDate === b.autoIncrementDate &&
    a.defaultYear === b.defaultYear &&
    a.defaultMonth === b.defaultMonth &&
    a.defaultDay === b.defaultDay &&
    a.sizePresetId === b.sizePresetId &&
    a.monthlySize.w === b.monthlySize.w &&
    a.monthlySize.h === b.monthlySize.h &&
    a.customRatioW === b.customRatioW &&
    a.customRatioH === b.customRatioH &&
    a.isCustomSize === b.isCustomSize &&
    shallowEqualRecord(a.frontStyle, b.frontStyle) &&
    shallowEqualRecord(a.backStyle, b.backStyle) &&
    isSameSlotMap(a.frontSlotStyles, b.frontSlotStyles) &&
    isSameSlotMap(a.backSlotStyles, b.backSlotStyles) &&
    shallowEqualRecord(a.frontDefaultTransform, b.frontDefaultTransform) &&
    shallowEqualRecord(a.backDefaultTransform, b.backDefaultTransform) &&
    isSameImageList(a.frontImages, b.frontImages) &&
    isSameImageList(a.backImages, b.backImages)
  );
};

const MAX_UNDO_HISTORY = 50;

const CalendarEditor: React.FC<CalendarEditorProps> = ({ onBack, isDark, embedded = false }) => {
  const now = new Date();
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('base');
  const [calendarMode, setCalendarMode] = useCachedState<VaultKind>('calendar:mode', 'monthly');
  const [activeSide, setActiveSide] = useCachedState<CardSide>('calendar:activeSide', 'front');
  const [frontStyle, setFrontStyle] = useCachedState<CalendarStyleState>('calendar:style', DEFAULT_STYLE);
  const [backStyle, setBackStyle] = useCachedState<CalendarStyleState>('calendar:style_back_v2', DEFAULT_BACK_STYLE);
  const [frontSlotStyles, setFrontSlotStyles] = useState<Record<string, Partial<CalendarStyleState>>>({});
  const [backSlotStyles, setBackSlotStyles] = useState<Record<string, Partial<CalendarStyleState>>>({});
  const [frontDefaultIsCover, setFrontDefaultIsCover] = useState<boolean>(false);
  const [backDefaultIsCover, setBackDefaultIsCover] = useState<boolean>(false);

  const sideStyle = activeSide === 'front' ? frontStyle : backStyle;
  const setSideStyle: React.Dispatch<React.SetStateAction<CalendarStyleState>> =
    activeSide === 'front' ? setFrontStyle : setBackStyle;
  const slotStyles = activeSide === 'front' ? frontSlotStyles : backSlotStyles;
  const setSlotStyles = activeSide === 'front' ? setFrontSlotStyles : setBackSlotStyles;
  const defaultIsCover = activeSide === 'front' ? frontDefaultIsCover : backDefaultIsCover;
  const setDefaultIsCover = activeSide === 'front' ? setFrontDefaultIsCover : setBackDefaultIsCover;

  const [sizePresetId, setSizePresetId] = useState<string>('3:4');
  const [monthlySize, setMonthlySize] = useState<{ w: number; h: number }>({ w: 2400, h: 3200 });
  const [customRatioW, setCustomRatioW] = useState<number>(3);
  const [customRatioH, setCustomRatioH] = useState<number>(4);
  const [isCustomSize, setIsCustomSize] = useState<boolean>(false);

  const canvasSize = calendarMode === 'daily'
    ? { w: DAILY_FIXED_SIZE.w, h: DAILY_FIXED_SIZE.h }
    : monthlySize;

  const [frontImages, setFrontImages] = useState<CalendarImageItem[]>([]);
  const [backImages, setBackImages] = useState<CalendarImageItem[]>([]);
  const [frontActiveImageId, setFrontActiveImageId] = useState<string | null>(null);
  const [backActiveImageId, setBackActiveImageId] = useState<string | null>(null);
  const [autoIncrementDate, setAutoIncrementDate] = useState<boolean>(true);
  const [defaultYear, setDefaultYear] = useState<number>(now.getFullYear());
  const [defaultMonth, setDefaultMonth] = useState<number>(now.getMonth() + 1);
  const [defaultDay, setDefaultDay] = useState<number>(now.getDate());
  const [frontDefaultTransform, setFrontDefaultTransform] = useState<PhotoTransform>({ x: 0, y: -15, scale: 0.78, rotation: 0 });
  const [backDefaultTransform, setBackDefaultTransform] = useState<PhotoTransform>({ x: 0, y: -15, scale: 0.78, rotation: 0 });

  const images = activeSide === 'front' ? frontImages : backImages;
  const setImages = activeSide === 'front' ? setFrontImages : setBackImages;
  const activeImageId = activeSide === 'front' ? frontActiveImageId : backActiveImageId;
  const setActiveImageId = activeSide === 'front' ? setFrontActiveImageId : setBackActiveImageId;
  const defaultTransform = activeSide === 'front' ? frontDefaultTransform : backDefaultTransform;
  const setDefaultTransform = activeSide === 'front' ? setFrontDefaultTransform : setBackDefaultTransform;

  const activeImage = images.find(img => img.id === activeImageId) || null;
  const currentYear = activeImage ? activeImage.year : defaultYear;
  const currentMonth = activeImage ? activeImage.month : defaultMonth;
  const currentDay = activeImage ? activeImage.day : defaultDay;
  const currentTransform = activeImage ? activeImage.transform : defaultTransform;
  const activeCardIsCover = calendarMode === 'monthly'
    ? (activeImage ? Boolean(activeImage.isCover) : defaultIsCover)
    : false;
  const activeSlotKey = `${calendarMode}:${activeCardIsCover ? 'cover' : formatDateKey(calendarMode, currentYear, currentMonth, currentDay)}`;

  const style = useMemo(
    () => resolveCardStyle(sideStyle, activeImage, slotStyles, activeSlotKey),
    [sideStyle, activeImage, slotStyles, activeSlotKey]
  );

  const [dragTarget, setDragTarget] = useState<DragTarget>('auto');
  const [activeDragLayer, setActiveDragLayer] = useState<'photo' | 'calendar' | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [subLabelMenu, setSubLabelMenu] = useState<{
    dateKey: string;
    label: string;
    pctX: number;
    pctY: number;
  } | null>(null);
  const [hoveredPhoto, setHoveredPhoto] = useState<boolean>(false);
  const [isNearCornerActions, setIsNearCornerActions] = useState<boolean>(false);
  const [dragReorderIdx, setDragReorderIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [exportFormat, setExportFormat] = useState<'image/jpeg' | 'image/png'>('image/png');
  const [pdfDpiPreset, setPdfDpiPreset] = useCachedState<PdfDpiPreset>('calendar:pdfDpiPreset', 'lossless');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<string>('');
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [isPreviewVisible, setIsPreviewVisible] = useState<boolean>(false);
  const [fontsVersion, setFontsVersion] = useState(0);
  const [historyRevision, setHistoryRevision] = useState(0);

  // Vault (IndexedDB repository)
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [isVaultOpen, setIsVaultOpen] = useState<boolean>(false);
  const [vaultTab, setVaultTab] = useState<VaultKind>('monthly');
  const [vaultSelectedIds, setVaultSelectedIds] = useState<string[]>([]);
  const [vaultDragId, setVaultDragId] = useState<string | null>(null);
  const [vaultSettlingId, setVaultSettlingId] = useState<string | null>(null);
  const [isCropModalOpen, setIsCropModalOpen] = useState<boolean>(false);
  const [cropModalBatchMode, setCropModalBatchMode] = useState<boolean>(false);
  const [isMobileQueueOpen, setIsMobileQueueOpen] = useState<boolean>(false);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 1024px)').matches
  );
  const [mobileQueueCutPx, setMobileQueueCutPx] = useState<number>(0);
  const mobileQueueDrawerRef = useRef<HTMLDivElement>(null);
  const [mobileDragId, setMobileDragId] = useState<string | null>(null);
  const [mobileDragBox, setMobileDragBox] = useState<{ w: number; h: number } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const thumbDragHappenedRef = useRef(false);
  const mobileThumbDragHappenedRef = useRef(false);
  const mobileQueueScrollRef = useRef<HTMLDivElement>(null);
  const mobileThumbElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const mobileGhostX = useMotionValue(0);
  const mobileGhostY = useMotionValue(0);
  const mobileDragSessionRef = useRef<{
    id: string;
    pointerId: number;
    pointerType: string;
    startClientX: number;
    startClientY: number;
    curClientX: number;
    curClientY: number;
    grabOffsetX: number;
    grabOffsetY: number;
    baseTop: number;
    width: number;
    height: number;
    active: boolean;
    moved: boolean;
    didReorder: boolean;
    longPressTimer: ReturnType<typeof setTimeout> | null;
    rafId: number | null;
    cleanupListeners: (() => void) | null;
  } | null>(null);
  const imagesRef = useRef<CalendarImageItem[]>([]);
  imagesRef.current = images;
  const vaultDragHappenedRef = useRef(false);
  const vaultGridRef = useRef<HTMLDivElement>(null);
  const vaultScrollRef = useRef<HTMLDivElement>(null);
  const vaultCardElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const vaultDragX = useMotionValue(0);
  const vaultDragY = useMotionValue(0);
  const vaultDragSessionRef = useRef<{
    id: string;
    kind: VaultKind;
    startClientX: number;
    startClientY: number;
    curClientX: number;
    curClientY: number;
    grabOffsetX: number;
    grabOffsetY: number;
    cardW: number;
    cardH: number;
    active: boolean;
    didReorder: boolean;
  } | null>(null);
  const vaultItemsRef = useRef<VaultItem[]>([]);
  vaultItemsRef.current = vaultItems;
  const dragStartRef = useRef({ x: 0, y: 0, startPhotoX: 0, startPhotoY: 0, startCalX: 50, startCalY: 80 });
  const dragMovedRef = useRef(false);
  const dragPhotoIdRef = useRef<string | null>(null);
  const photoBoundsRef = useRef<{ cx: number; cy: number; w: number; h: number; rotation: number } | null>(null);
  const calBoundsRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const collageCellBoundsRef = useRef<Array<{ index: number; x: number; y: number; w: number; h: number }>>([]);
  const dayHitBoxesRef = useRef<Array<{ dateKey: string; day: number; x: number; y: number; r: number; isHoliday: boolean }>>([]);
  const subLabelHitBoxesRef = useRef<Array<{ dateKey: string; label: string; x: number; y: number; w: number; h: number }>>([]);
  const textLayerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allocatedBlobUrlsRef = useRef<Set<string>>(new Set());
  const historyPastRef = useRef<EditorSnapshot[]>([]);
  const historyFutureRef = useRef<EditorSnapshot[]>([]);
  const lastCommittedSnapshotRef = useRef<EditorSnapshot | null>(null);
  const liveSnapshotRef = useRef<EditorSnapshot | null>(null);
  const pendingHistoryTimerRef = useRef<number | null>(null);
  const isRestoringHistoryRef = useRef<boolean>(false);
  const animStateRef = useRef<{
    tx: number;
    ty: number;
    scale: number;
    rotation: number;
    photoRadius: number;
    photoBorder: number;
    photoShadow: number;
    photoShadowBlur: number;
    photoOpacity: number;
    photoOverlayOpacity: number;
    textureOpacity: number;
    grain: number;
    vignette: number;
    calX: number;
    calY: number;
    headerScale: number;
    headerLetterSpacing: number;
    headerLineHeight: number;
    bodyScale: number;
    bodyLetterSpacing: number;
    bodyLineHeight: number;
    calBgOpacity: number;
    calBgRadius: number;
    textOpacity: number;
    textSaturation: number;
    collageGap: number;
  } | null>(null);
  const prevFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const crossfadeRef = useRef<{ startMs: number; durationMs: number } | null>(null);
  const lastDiscreteKeyRef = useRef<string | null>(null);
  const lastPreviewDimsRef = useRef<{ w: number; h: number } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const pruneUnusedBlobUrls = useCallback(() => {
    const keep = new Set<string>();
    const collectSnap = (snap: EditorSnapshot | null) => {
      if (!snap) return;
      snap.frontImages.forEach(it => {
        if (it.src?.startsWith('blob:')) keep.add(it.src);
        if (it.origSrc?.startsWith('blob:')) keep.add(it.origSrc);
        if (it.previewSrc?.startsWith('blob:')) keep.add(it.previewSrc);
      });
      snap.backImages.forEach(it => {
        if (it.src?.startsWith('blob:')) keep.add(it.src);
        if (it.origSrc?.startsWith('blob:')) keep.add(it.origSrc);
        if (it.previewSrc?.startsWith('blob:')) keep.add(it.previewSrc);
      });
    };
    collectSnap(liveSnapshotRef.current);
    collectSnap(lastCommittedSnapshotRef.current);
    historyPastRef.current.forEach(collectSnap);
    historyFutureRef.current.forEach(collectSnap);
    allocatedBlobUrlsRef.current.forEach(url => {
      if (!keep.has(url)) {
        safeRevokeUrl(url);
        allocatedBlobUrlsRef.current.delete(url);
      }
    });
  }, []);

  // Load Vault items & watch webfont readiness
  useEffect(() => {
    getAllVaultItems().then(setVaultItems).catch(() => {});
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => setFontsVersion(v => v + 1));
    }
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (pendingHistoryTimerRef.current !== null) {
        window.clearTimeout(pendingHistoryTimerRef.current);
      }
      allocatedBlobUrlsRef.current.forEach(u => safeRevokeUrl(u));
      allocatedBlobUrlsRef.current.clear();
    };
  }, []);

  const liveSnapshot = useMemo<EditorSnapshot>(
    () => ({
      calendarMode,
      activeSide,
      frontStyle,
      backStyle,
      frontSlotStyles,
      backSlotStyles,
      frontDefaultIsCover,
      backDefaultIsCover,
      frontImages,
      backImages,
      frontActiveImageId,
      backActiveImageId,
      frontDefaultTransform,
      backDefaultTransform,
      autoIncrementDate,
      defaultYear,
      defaultMonth,
      defaultDay,
      sizePresetId,
      monthlySize,
      customRatioW,
      customRatioH,
      isCustomSize,
    }),
    [
      calendarMode,
      activeSide,
      frontStyle,
      backStyle,
      frontSlotStyles,
      backSlotStyles,
      frontDefaultIsCover,
      backDefaultIsCover,
      frontImages,
      backImages,
      frontActiveImageId,
      backActiveImageId,
      frontDefaultTransform,
      backDefaultTransform,
      autoIncrementDate,
      defaultYear,
      defaultMonth,
      defaultDay,
      sizePresetId,
      monthlySize,
      customRatioW,
      customRatioH,
      isCustomSize,
    ]
  );
  liveSnapshotRef.current = liveSnapshot;

  const commitHistoryNow = useCallback(() => {
    if (pendingHistoryTimerRef.current !== null) {
      window.clearTimeout(pendingHistoryTimerRef.current);
      pendingHistoryTimerRef.current = null;
    }
    const prevCommitted = lastCommittedSnapshotRef.current;
    const latest = liveSnapshotRef.current;
    if (!latest) return;
    if (!prevCommitted) {
      lastCommittedSnapshotRef.current = latest;
      return;
    }
    if (isSameEditorSnapshot(prevCommitted, latest)) return;
    const nextPast = [...historyPastRef.current, prevCommitted];
    historyPastRef.current = nextPast.length > MAX_UNDO_HISTORY
      ? nextPast.slice(nextPast.length - MAX_UNDO_HISTORY)
      : nextPast;
    historyFutureRef.current = [];
    lastCommittedSnapshotRef.current = latest;
    pruneUnusedBlobUrls();
    setHistoryRevision(r => r + 1);
  }, [pruneUnusedBlobUrls]);

  useEffect(() => {
    if (!lastCommittedSnapshotRef.current) {
      lastCommittedSnapshotRef.current = liveSnapshot;
      return;
    }
    if (isRestoringHistoryRef.current) {
      isRestoringHistoryRef.current = false;
      lastCommittedSnapshotRef.current = liveSnapshot;
      return;
    }
    if (activeDragLayer !== null) return;
    if (isSameEditorSnapshot(lastCommittedSnapshotRef.current, liveSnapshot)) return;
    if (pendingHistoryTimerRef.current !== null) {
      window.clearTimeout(pendingHistoryTimerRef.current);
    }
    pendingHistoryTimerRef.current = window.setTimeout(() => {
      commitHistoryNow();
    }, 220);
    return () => {
      if (pendingHistoryTimerRef.current !== null) {
        window.clearTimeout(pendingHistoryTimerRef.current);
        pendingHistoryTimerRef.current = null;
      }
    };
  }, [liveSnapshot, activeDragLayer, commitHistoryNow]);

  const applyEditorSnapshot = useCallback((snap: EditorSnapshot) => {
    isRestoringHistoryRef.current = true;
    setCalendarMode(snap.calendarMode);
    setActiveSide(snap.activeSide);
    setFrontStyle(snap.frontStyle);
    setBackStyle(snap.backStyle);
    setFrontSlotStyles(snap.frontSlotStyles);
    setBackSlotStyles(snap.backSlotStyles);
    setFrontDefaultIsCover(snap.frontDefaultIsCover);
    setBackDefaultIsCover(snap.backDefaultIsCover);
    setFrontImages(snap.frontImages);
    setBackImages(snap.backImages);
    setFrontActiveImageId(snap.frontActiveImageId);
    setBackActiveImageId(snap.backActiveImageId);
    setFrontDefaultTransform(snap.frontDefaultTransform);
    setBackDefaultTransform(snap.backDefaultTransform);
    setAutoIncrementDate(snap.autoIncrementDate);
    setDefaultYear(snap.defaultYear);
    setDefaultMonth(snap.defaultMonth);
    setDefaultDay(snap.defaultDay);
    setSizePresetId(snap.sizePresetId);
    setMonthlySize(snap.monthlySize);
    setCustomRatioW(snap.customRatioW);
    setCustomRatioH(snap.customRatioH);
    setIsCustomSize(snap.isCustomSize);
    lastCommittedSnapshotRef.current = snap;
  }, [setActiveSide, setBackStyle, setCalendarMode, setFrontStyle]);

  const canUndo = historyRevision >= 0 && historyPastRef.current.length > 0;
  const canRedo = historyRevision >= 0 && historyFutureRef.current.length > 0;

  const handleUndo = useCallback(() => {
    if (pendingHistoryTimerRef.current !== null) {
      commitHistoryNow();
    }
    if (historyPastRef.current.length === 0) return;
    const prev = historyPastRef.current.pop()!;
    const current = lastCommittedSnapshotRef.current ?? liveSnapshotRef.current;
    if (current) {
      historyFutureRef.current.push(current);
    }
    applyEditorSnapshot(prev);
    setSubLabelMenu(null);
    setHistoryRevision(r => r + 1);
  }, [applyEditorSnapshot, commitHistoryNow]);

  const handleRedo = useCallback(() => {
    if (pendingHistoryTimerRef.current !== null) {
      commitHistoryNow();
    }
    if (historyFutureRef.current.length === 0) return;
    const next = historyFutureRef.current.pop()!;
    const current = lastCommittedSnapshotRef.current ?? liveSnapshotRef.current;
    if (current) {
      historyPastRef.current.push(current);
    }
    applyEditorSnapshot(next);
    setSubLabelMenu(null);
    setHistoryRevision(r => r + 1);
  }, [applyEditorSnapshot, commitHistoryNow]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'TEXTAREA' || target.isContentEditable) return;
        if (tag === 'INPUT') {
          const inputType = (target as HTMLInputElement).type;
          if (!['range', 'checkbox', 'radio', 'button', 'color', 'file'].includes(inputType)) {
            return;
          }
        }
      }
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (key === 'y' && !e.shiftKey) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const monthlyVaultItems = useMemo(() => vaultItems.filter(v => v.kind === 'monthly'), [vaultItems]);
  const dailyVaultItems = useMemo(() => vaultItems.filter(v => v.kind === 'daily'), [vaultItems]);

  // Noise tile
  const noiseCanvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 180;
    c.height = 180;
    const ctx = c.getContext('2d');
    if (ctx) {
      const imgData = ctx.createImageData(c.width, c.height);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = Math.random() * 255;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 28;
      }
      ctx.putImageData(imgData, 0, 0);
    }
    return c;
  }, []);

  const theme = {
    bgItem: flatSurfaceClass(isDark),
    bgInput: flatInputClass(isDark),
    border: flatDividerClass(isDark),
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtnBg: flatPrimaryBtnClass(isDark),
    activeTab: isDark ? 'bg-[#f4f4f5] text-[#141416]' : 'bg-[#141416] text-white',
  };

  const uiPanelStyle = glassPanelStyle(isDark);

  const previewDims = useMemo(() => {
    const MAX_PREVIEW_SIZE = 1024;
    if (canvasSize.w <= MAX_PREVIEW_SIZE && canvasSize.h <= MAX_PREVIEW_SIZE) {
      return { w: canvasSize.w, h: canvasSize.h };
    }
    const ratio = canvasSize.w / canvasSize.h;
    if (canvasSize.w > canvasSize.h) {
      return { w: MAX_PREVIEW_SIZE, h: Math.round(MAX_PREVIEW_SIZE / ratio) };
    }
    return { w: Math.round(MAX_PREVIEW_SIZE * ratio), h: MAX_PREVIEW_SIZE };
  }, [canvasSize]);

  // --- SWITCH BETWEEN MONTHLY & DAILY MODE ---
  const handleSwitchCalendarMode = (mode: VaultKind) => {
    if (mode === calendarMode) return;
    setCalendarMode(mode);
    setVaultTab(mode);
    if (mode === 'daily') {
      const dailyPatch: Partial<CalendarStyleState> = {
        photoFit: 'cover',
        photoRadius: 0,
        photoBorder: 0,
        polaroidBottom: false,
        photoShadow: 0,
        tapeStyle: 'none',
        edgeStyle: 'normal',
        fontFamily: FONTS[0].value,
        dailyPreset: 'polaroid_left',
        calX: 28,
        calY: 89,
        headerScale: 1,
        headerLetterSpacing: 0,
        headerLineHeight: 1.2,
        bodyScale: 1,
        bodyLetterSpacing: 2,
        bodyLineHeight: 1.35,
        calBgOpacity: 0,
        textColor: '#2A2724',
        weekendColor: '#B55D4C',
      };
      const applyDailyDefaults = (prev: CalendarStyleState): CalendarStyleState => ({ ...prev, ...dailyPatch });
      setFrontStyle(applyDailyDefaults);
      setBackStyle(applyDailyDefaults);
      const defaultFitTransform: PhotoTransform = { x: 0, y: 0, scale: 0.86, rotation: 0 };
      setFrontDefaultTransform(defaultFitTransform);
      setBackDefaultTransform(defaultFitTransform);
      setFrontImages(prev => prev.map(item => ({
        ...item,
        customStyle: item.customStyle ? { ...item.customStyle, dailyPreset: 'polaroid_left', calX: 28, calY: 89 } : undefined,
        transform: {
          x: 0,
          y: 0,
          scale: computeAdaptiveFitScale(item.width, item.height, DAILY_FIXED_SIZE.w, DAILY_FIXED_SIZE.h, 'cover', 0.86),
          rotation: 0,
        },
      })));
      setBackImages(prev => prev.map(item => ({
        ...item,
        customStyle: item.customStyle ? { ...item.customStyle, dailyPreset: 'polaroid_left', calX: 28, calY: 89 } : undefined,
        transform: {
          x: 0,
          y: 0,
          scale: computeAdaptiveFitScale(item.width, item.height, DAILY_FIXED_SIZE.w, DAILY_FIXED_SIZE.h, 'cover', 0.86),
          rotation: 0,
        },
      })));
    } else {
      const monthlyPatch: Partial<CalendarStyleState> = {
        calX: 50,
        calY: 80,
        headerScale: 1,
        headerLetterSpacing: 0,
        headerLineHeight: 1.25,
        bodyScale: 1,
        bodyLetterSpacing: 0,
        bodyLineHeight: 1.45,
      };
      const applyMonthlyDefaults = (prev: CalendarStyleState): CalendarStyleState => ({ ...prev, ...monthlyPatch });
      setFrontStyle(applyMonthlyDefaults);
      setBackStyle(applyMonthlyDefaults);
      setFrontImages(prev => prev.map(item => ({
        ...item,
        customStyle: item.customStyle ? { ...item.customStyle, calX: 50, calY: 80 } : undefined,
      })));
      setBackImages(prev => prev.map(item => ({
        ...item,
        customStyle: item.customStyle ? { ...item.customStyle, calX: 50, calY: 80 } : undefined,
      })));
    }
  };

  // --- STYLE SCOPING: Base tab -> current card only; Side tabs -> activeSide ---
  const setBaseStyle = useCallback<React.Dispatch<React.SetStateAction<CalendarStyleState>>>(
    (action) => {
      if (activeImageId) {
        setImages(prev => prev.map(item => {
          if (item.id !== activeImageId) return item;
          const curResolved: CalendarStyleState = { ...sideStyle, ...(item.customStyle || {}) };
          const nextResolved = typeof action === 'function' ? action(curResolved) : action;
          const nextPatch: Partial<CalendarStyleState> = { ...(item.customStyle || {}) };
          (Object.keys(nextResolved) as Array<keyof CalendarStyleState>).forEach((k) => {
            if (nextResolved[k] !== sideStyle[k] || (item.customStyle && k in item.customStyle)) {
              (nextPatch as Record<string, unknown>)[k] = nextResolved[k];
            }
          });
          return { ...item, customStyle: nextPatch };
        }));
      } else {
        setSlotStyles(prev => {
          const curPatch = prev[activeSlotKey] || {};
          const curResolved: CalendarStyleState = { ...sideStyle, ...curPatch };
          const nextResolved = typeof action === 'function' ? action(curResolved) : action;
          const nextPatch: Partial<CalendarStyleState> = { ...curPatch };
          (Object.keys(nextResolved) as Array<keyof CalendarStyleState>).forEach((k) => {
            if (nextResolved[k] !== sideStyle[k] || k in curPatch) {
              (nextPatch as Record<string, unknown>)[k] = nextResolved[k];
            }
          });
          return { ...prev, [activeSlotKey]: nextPatch };
        });
      }
    },
    [activeImageId, activeSlotKey, setImages, setSlotStyles, sideStyle]
  );

  const updateBaseStyle = <K extends keyof CalendarStyleState>(key: K, val: CalendarStyleState[K]) => {
    setBaseStyle(prev => ({ ...prev, [key]: val }));
  };

  const updateSideStyle = <K extends keyof CalendarStyleState>(key: K, val: CalendarStyleState[K]) => {
    setSideStyle(prev => ({ ...prev, [key]: val }));
  };

  const applyBaseStyleToAll = () => {
    const sharedPatch = pickSharedBaseStyle(style);
    setSideStyle(prev => ({ ...prev, ...sharedPatch }));
    setImages(prev => prev.map(item => ({
      ...item,
      customStyle: item.customStyle ? { ...item.customStyle, ...sharedPatch } : undefined,
    })));
    setSlotStyles(prev => {
      const next: Record<string, Partial<CalendarStyleState>> = {};
      Object.keys(prev).forEach((k) => {
        next[k] = { ...prev[k], ...sharedPatch };
      });
      return next;
    });
    showToast(calendarMode === 'daily' ? '已将当前文本样式应用到所有日期卡片' : '已将当前文本样式应用到所有月份卡片');
  };

  const toggleCurrentAsCover = () => {
    if (calendarMode !== 'monthly') return;
    if (images.length === 0) {
      setDefaultIsCover(prev => {
        const next = !prev;
        showToast(next ? '已切换至封面编辑预览' : '已切换至月份编辑预览');
        return next;
      });
      return;
    }
    if (!activeImage) return;
    if (activeImage.isCover) {
      setImages(prev => prev.map(it => (it.id === activeImage.id ? { ...it, isCover: false } : it)));
      showToast('已取消该卡片的封面属性');
    } else {
      setImages(prev => {
        const others = prev.filter(it => it.id !== activeImage.id).map(it => ({ ...it, isCover: false }));
        const baseY = others[0]?.year ?? activeImage.year ?? defaultYear;
        const normalizedMonths = autoIncrementDate
          ? others.map((it, mIdx) => ({
              ...it,
              year: baseY + Math.floor(mIdx / 12),
              month: (mIdx % 12) + 1,
              day: 1,
            }))
          : others;
        const newCover: CalendarImageItem = {
          ...activeImage,
          isCover: true,
          year: baseY,
          month: 1,
          day: 1,
        };
        return [newCover, ...normalizedMonths];
      });
      showToast('已将当前卡片设为封面并移至开头');
    }
  };

  const applyDailyPreset = (preset: DailyPreset) => {
    if (preset === 'polaroid_left') {
      setBaseStyle(prev => ({
        ...prev,
        dailyPreset: preset,
        calX: 28,
        calY: 89,
        headerScale: 1,
        bodyScale: 1,
        bodyLetterSpacing: 2,
        bodyLineHeight: 1.35,
      }));
    } else {
      setBaseStyle(prev => ({
        ...prev,
        dailyPreset: preset,
        calX: 50,
        calY: 89,
        headerScale: 1,
        bodyScale: 1,
        bodyLetterSpacing: 3,
        bodyLineHeight: 1.2,
      }));
    }
  };

  const asciiCard: AsciiCardSettings = {
    ...DEFAULT_ASCII_CARD_SETTINGS,
    ...(sideStyle.asciiCard || {}),
  };

  const updateAsciiCard = <K extends keyof AsciiCardSettings>(key: K, val: AsciiCardSettings[K]) => {
    setSideStyle(prev => ({
      ...prev,
      asciiCard: {
        ...DEFAULT_ASCII_CARD_SETTINGS,
        ...(prev.asciiCard || {}),
        [key]: val,
      },
    }));
  };

  const patchAsciiCard = (patch: Partial<AsciiCardSettings>) => {
    setSideStyle(prev => ({
      ...prev,
      asciiCard: {
        ...DEFAULT_ASCII_CARD_SETTINGS,
        ...(prev.asciiCard || {}),
        ...patch,
      },
    }));
  };

  const updateCurrentTransform = (patch: Partial<PhotoTransform>) => {
    if (activeImageId) {
      setImages(prev => prev.map(item =>
        item.id === activeImageId ? { ...item, transform: { ...item.transform, ...patch } } : item
      ));
    } else {
      setDefaultTransform(prev => ({ ...prev, ...patch }));
    }
  };

  const applyTransformToAll = () => {
    setImages(prev => prev.map(item => ({ ...item, transform: { ...currentTransform } })));
    showToast('已将当前图片位置与大小应用到全部');
  };

  const setCurrentDate = (nextYear: number, nextMonth: number, nextDay?: number) => {
    let y = nextYear;
    let m = nextMonth;
    let d = nextDay ?? currentDay;
    if (calendarMode === 'daily') {
      const clamped = new Date(y, m - 1, Math.max(1, d));
      y = clamped.getFullYear();
      m = clamped.getMonth() + 1;
      d = clamped.getDate();
    } else {
      if (m < 1) { m = 12; y -= 1; }
      if (m > 12) { m = 1; y += 1; }
      const maxD = new Date(y, m, 0).getDate();
      d = Math.min(d, maxD);
    }

    if (activeImageId) {
      setImages(prev => prev.map(item =>
        item.id === activeImageId ? { ...item, year: y, month: m, day: d } : item
      ));
    } else {
      setDefaultYear(y);
      setDefaultMonth(m);
      setDefaultDay(d);
    }
  };

  const stepDailyDay = (delta: number) => {
    const next = addDaysToDate(currentYear, currentMonth, currentDay, delta);
    setCurrentDate(next.year, next.month, next.day);
  };

  const handlePresetSize = (preset: SizePreset) => {
    if (calendarMode === 'daily') return;
    setIsCustomSize(false);
    if (sizePresetId === preset.id) {
      setMonthlySize(prev => {
        const swapped = { w: prev.h, h: prev.w };
        setCustomRatioW(swapped.w);
        setCustomRatioH(swapped.h);
        return swapped;
      });
    } else {
      setSizePresetId(preset.id);
      setMonthlySize({ w: preset.w, h: preset.h });
      setCustomRatioW(preset.w);
      setCustomRatioH(preset.h);
    }
  };

  const applyCustomRatio = (rw: number, rh: number) => {
    const safeW = Math.max(1, rw);
    const safeH = Math.max(1, rh);
    const maxEdge = 3200;
    if (safeW >= safeH) {
      setMonthlySize({ w: maxEdge, h: Math.max(400, Math.round((maxEdge * safeH) / safeW)) });
    } else {
      setMonthlySize({ w: Math.max(400, Math.round((maxEdge * safeW) / safeH)), h: maxEdge });
    }
  };

  // --- BATCH FILE UPLOAD (MONTHLY MAX 13 PER SIDE WITH COVER AT START) ---
  const processFiles = (fileList: File[]) => {
    let imageFiles = fileList.filter(f => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const existingCount = images.length;
    let truncatedByLimit = false;
    if (calendarMode === 'monthly') {
      const remaining = Math.max(0, 13 - existingCount);
      if (remaining === 0) {
        showToast('月历每面最多上传 13 张图片（1 张封面 + 12 个月）');
        return;
      }
      if (imageFiles.length > remaining) {
        imageFiles = imageFiles.slice(0, remaining);
        truncatedByLimit = true;
      }
    }

    const baseYear = existingCount > 0 ? images[existingCount - 1].year : defaultYear;
    const baseMonth = existingCount > 0 ? images[existingCount - 1].month : defaultMonth;
    const baseDay = existingCount > 0 ? images[existingCount - 1].day : defaultDay;
    const isCollage = (sideStyle.photoLayoutMode ?? 'single') === 'collage';

    Promise.all(
      imageFiles.map(async (file, idx): Promise<CalendarImageItem | null> => {
        const origSrc = URL.createObjectURL(file);
        allocatedBlobUrlsRef.current.add(origSrc);
        const fullImg = await loadHtmlImage(origSrc);
        if (!fullImg) {
          safeRevokeUrl(origSrc);
          allocatedBlobUrlsRef.current.delete(origSrc);
          return null;
        }
        const { thumbSrc, previewSrc, previewImg } = await buildThumbAndPreview(fullImg, origSrc);
        if (previewSrc.startsWith('blob:')) {
          allocatedBlobUrlsRef.current.add(previewSrc);
        }

        const offset = autoIncrementDate ? (existingCount > 0 ? idx + 1 : idx) : 0;
        let itemYear = baseYear;
        let itemMonth = baseMonth;
        let itemDay = baseDay;

        if (calendarMode === 'daily') {
          const nextDt = addDaysToDate(baseYear, baseMonth, baseDay, offset);
          itemYear = nextDt.year;
          itemMonth = nextDt.month;
          itemDay = nextDt.day;
        } else {
          const totalMonths = baseYear * 12 + (baseMonth - 1) + offset;
          itemYear = Math.floor(totalMonths / 12);
          itemMonth = (totalMonths % 12) + 1;
        }

        const itemScale = isCollage
          ? 1
          : computeAdaptiveFitScale(
              fullImg.naturalWidth,
              fullImg.naturalHeight,
              canvasSize.w,
              canvasSize.h,
              sideStyle.photoFit,
              0.86
            );

        return {
          id: `${Date.now()}-${existingCount + idx}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          src: origSrc,
          origSrc,
          origWidth: fullImg.naturalWidth,
          origHeight: fullImg.naturalHeight,
          thumbSrc,
          previewSrc,
          previewImg,
          img: fullImg,
          width: fullImg.naturalWidth,
          height: fullImg.naturalHeight,
          mimeType: file.type || 'image/jpeg',
          cropRect: null,
          year: itemYear,
          month: itemMonth,
          day: itemDay,
          isCover: false,
          transform: { x: 0, y: 0, scale: itemScale, rotation: 0 },
        };
      })
    ).then((loaded) => {
      const validItems = loaded.filter((item): item is CalendarImageItem => item !== null);
      if (validItems.length === 0) return;

      let coverCreated = false;
      setImages(prev => {
        const capacity = calendarMode === 'monthly' ? Math.max(0, 13 - prev.length) : validItems.length;
        const accepted = validItems.slice(0, capacity);
        const combined = [...prev, ...accepted];
        const hadCover = prev.some(it => it.isCover);

        let arranged: CalendarImageItem[];
        if (calendarMode === 'monthly' && !hadCover && combined.length === 13) {
          coverCreated = true;
          const coverCandidate = prev.length === 0 ? accepted[0] : accepted[accepted.length - 1];
          const remainingTwelve = combined.filter(it => it.id !== coverCandidate.id);
          const baseY = remainingTwelve[0]?.year ?? defaultYear;
          const normalizedMonths = autoIncrementDate
            ? remainingTwelve.map((it, mIdx) => ({
                ...it,
                isCover: false,
                year: baseY + Math.floor(mIdx / 12),
                month: (mIdx % 12) + 1,
                day: 1,
              }))
            : remainingTwelve.map(it => ({ ...it, isCover: false }));
          arranged = [
            { ...coverCandidate, isCover: true, year: baseY, month: 1, day: 1 },
            ...normalizedMonths,
          ];
        } else {
          arranged = combined;
        }

        const withSlots = arranged.map(item => {
          if (item.customStyle) return item;
          const key = `${calendarMode}:${item.isCover ? 'cover' : formatDateKey(calendarMode, item.year, item.month, item.day)}`;
          const savedPatch = slotStyles[key];
          return savedPatch ? { ...item, customStyle: savedPatch } : item;
        });

        if (!activeImageId && withSlots[0]) setActiveImageId(withSlots[0].id);
        return withSlots;
      });

      if (truncatedByLimit) {
        showToast('月历每面最多 13 张，已自动将超出部分放在开头作为封面');
      } else if (coverCreated) {
        showToast('已导入 13 张卡片，多余卡片已自动置于开头作为封面');
      } else if (validItems.length > 1) {
        showToast(`已导入 ${validItems.length} 张图片到暂存区，可随时拖拽调换顺序`);
      }
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const reorderImages = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setImages(prev => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      if (autoIncrementDate) {
        const slotMeta = prev.map(item => ({
          year: item.year,
          month: item.month,
          day: item.day,
          isCover: Boolean(item.isCover),
        }));
        return next.map((item, idx) => ({
          ...item,
          year: slotMeta[idx].year,
          month: slotMeta[idx].month,
          day: slotMeta[idx].day,
          isCover: slotMeta[idx].isCover,
        }));
      }
      return next;
    });
  };

  const reorderImagesByIds = (orderedIds: string[]) => {
    setImages(prev => {
      const byId = new Map(prev.map(item => [item.id, item]));
      const next = orderedIds
        .map(id => byId.get(id))
        .filter((item): item is CalendarImageItem => Boolean(item));
      if (next.length !== prev.length) return prev;
      if (autoIncrementDate) {
        const slotMeta = prev.map(item => ({
          year: item.year,
          month: item.month,
          day: item.day,
          isCover: Boolean(item.isCover),
        }));
        return next.map((item, idx) => ({
          ...item,
          year: slotMeta[idx].year,
          month: slotMeta[idx].month,
          day: slotMeta[idx].day,
          isCover: slotMeta[idx].isCover,
        }));
      }
      return next;
    });
  };

  const stopMobileDragSession = useCallback(() => {
    const session = mobileDragSessionRef.current;
    if (!session) return;
    if (session.longPressTimer) {
      clearTimeout(session.longPressTimer);
      session.longPressTimer = null;
    }
    if (session.rafId !== null) {
      cancelAnimationFrame(session.rafId);
      session.rafId = null;
    }
    session.cleanupListeners?.();
    session.cleanupListeners = null;
    mobileDragSessionRef.current = null;
    setMobileDragId(null);
    setMobileDragBox(null);
  }, []);

  useEffect(() => {
    if (!isMobileQueueOpen) {
      stopMobileDragSession();
      return;
    }
    if (!activeImageId) return;
    const raf = requestAnimationFrame(() => {
      mobileThumbElsRef.current.get(activeImageId)?.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [isMobileQueueOpen, activeImageId, stopMobileDragSession]);

  useEffect(() => {
    if (!isMobileQueueOpen || isDesktopViewport) return;
    if (typeof window === 'undefined') return;
    const handleOutsidePointerDown = (ev: PointerEvent) => {
      if (window.innerWidth >= 1024) return;
      if (mobileDragSessionRef.current?.active) return;
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const drawerEl = mobileQueueDrawerRef.current;
      if (drawerEl && drawerEl.contains(target)) return;
      if (target.closest('[data-mobile-queue-toggle="true"]')) return;
      if (target.closest('[role="dialog"], [role="listbox"], button, a, input, select, textarea, label, [role="slider"]')) {
        return;
      }
      setIsMobileQueueOpen(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [isMobileQueueOpen, isDesktopViewport]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useLayoutEffect(() => {
    if (isDesktopViewport || !isMobileQueueOpen || images.length === 0) {
      setMobileQueueCutPx(prev => (prev === 0 ? prev : 0));
      return;
    }
    const el = mobileQueueDrawerRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) setMobileQueueCutPx(prev => (prev === h ? prev : h));
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => {
      ro.disconnect();
      setMobileQueueCutPx(prev => (prev === 0 ? prev : 0));
    };
  }, [isDesktopViewport, isMobileQueueOpen, images.length]);

  const setMobileQueueDrawerNode = useCallback((node: HTMLDivElement | null) => {
    mobileQueueDrawerRef.current = node;
    if (node) {
      const h = Math.round(node.getBoundingClientRect().height);
      if (h > 0) setMobileQueueCutPx(prev => (prev === h ? prev : h));
    } else {
      setMobileQueueCutPx(prev => (prev === 0 ? prev : 0));
    }
  }, []);

  useEffect(() => {
    return () => {
      stopMobileDragSession();
    };
  }, [stopMobileDragSession]);

  const checkMobileDragReorder = useCallback((clientX: number) => {
    const session = mobileDragSessionRef.current;
    if (!session || !session.active) return;
    const ordered = imagesRef.current;
    const fromIdx = ordered.findIndex(item => item.id === session.id);
    if (fromIdx < 0) return;
    let targetIdx = fromIdx;
    for (let i = 0; i < ordered.length; i++) {
      if (i === fromIdx) continue;
      const el = mobileThumbElsRef.current.get(ordered[i].id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      if (i < fromIdx && clientX < midX) {
        targetIdx = Math.min(targetIdx, i);
      } else if (i > fromIdx && clientX > midX) {
        targetIdx = Math.max(targetIdx, i);
      }
    }
    if (targetIdx !== fromIdx) {
      const nextIds = ordered.map(item => item.id);
      const [moved] = nextIds.splice(fromIdx, 1);
      nextIds.splice(targetIdx, 0, moved);
      reorderImagesByIds(nextIds);
      session.didReorder = true;
    }
  }, [reorderImagesByIds]);

  const handleMobileThumbPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    itemId: string
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = mobileThumbElsRef.current.get(itemId);
    if (!el) return;

    stopMobileDragSession();

    const rect = el.getBoundingClientRect();
    const session = {
      id: itemId,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startClientX: e.clientX,
      startClientY: e.clientY,
      curClientX: e.clientX,
      curClientY: e.clientY,
      grabOffsetX: e.clientX - rect.left,
      grabOffsetY: e.clientY - rect.top,
      baseTop: rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      moved: false,
      didReorder: false,
      longPressTimer: null as ReturnType<typeof setTimeout> | null,
      rafId: null as number | null,
      cleanupListeners: null as (() => void) | null,
    };
    mobileDragSessionRef.current = session;

    const runAutoScrollLoop = () => {
      const s = mobileDragSessionRef.current;
      if (!s || !s.active) return;
      const scrollEl = mobileQueueScrollRef.current;
      if (scrollEl) {
        const sr = scrollEl.getBoundingClientRect();
        const edge = 48;
        let delta = 0;
        if (s.curClientX < sr.left + edge && scrollEl.scrollLeft > 0) {
          delta = -Math.max(2, Math.min(11, (sr.left + edge - s.curClientX) * 0.24));
        } else if (
          s.curClientX > sr.right - edge &&
          scrollEl.scrollLeft < scrollEl.scrollWidth - scrollEl.clientWidth
        ) {
          delta = Math.max(2, Math.min(11, (s.curClientX - (sr.right - edge)) * 0.24));
        }
        if (delta !== 0) {
          scrollEl.scrollLeft += delta;
          checkMobileDragReorder(s.curClientX);
        }
      }
      s.rafId = requestAnimationFrame(runAutoScrollLoop);
    };

    const activateDrag = () => {
      const s = mobileDragSessionRef.current;
      if (!s || s.active) return;
      s.active = true;
      s.moved = true;
      mobileThumbDragHappenedRef.current = true;
      if (s.longPressTimer) {
        clearTimeout(s.longPressTimer);
        s.longPressTimer = null;
      }
      mobileGhostX.set(s.curClientX - s.grabOffsetX);
      mobileGhostY.set(s.baseTop - 4);
      setMobileDragId(s.id);
      setMobileDragBox({ w: s.width, h: s.height });
      window.getSelection()?.removeAllRanges();
      if (s.pointerType === 'touch' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      s.rafId = requestAnimationFrame(runAutoScrollLoop);
    };

    const updateMove = (clientX: number, clientY: number) => {
      const s = mobileDragSessionRef.current;
      if (!s) return;
      s.curClientX = clientX;
      s.curClientY = clientY;
      const dist = Math.hypot(clientX - s.startClientX, clientY - s.startClientY);

      if (!s.active) {
        if (s.pointerType === 'mouse') {
          if (dist >= 5) {
            s.moved = true;
            activateDrag();
          }
        } else if (dist > 8) {
          // User intends to scroll horizontally instead of long-press dragging
          s.moved = true;
          if (s.longPressTimer) {
            clearTimeout(s.longPressTimer);
            s.longPressTimer = null;
          }
        }
        return;
      }

      mobileGhostX.set(clientX - s.grabOffsetX);
      mobileGhostY.set(s.baseTop - 4);
      checkMobileDragReorder(clientX);
    };

    const onPointerMove = (ev: PointerEvent) => {
      const s = mobileDragSessionRef.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      updateMove(ev.clientX, ev.clientY);
    };

    const onTouchMove = (ev: TouchEvent) => {
      const s = mobileDragSessionRef.current;
      if (!s || !s.active || ev.touches.length === 0) return;
      if (ev.cancelable) ev.preventDefault();
      updateMove(ev.touches[0].clientX, ev.touches[0].clientY);
    };

    const finishSession = (shouldCancel: boolean) => {
      const s = mobileDragSessionRef.current;
      const wasActive = Boolean(s?.active);
      const wasMoved = Boolean(s?.moved);
      stopMobileDragSession();
      if (wasActive || wasMoved || shouldCancel) {
        if (wasActive || wasMoved) {
          mobileThumbDragHappenedRef.current = true;
          setTimeout(() => {
            mobileThumbDragHappenedRef.current = false;
          }, 90);
        }
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const s = mobileDragSessionRef.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      finishSession(false);
    };

    const onPointerCancel = (ev: PointerEvent) => {
      const s = mobileDragSessionRef.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      finishSession(true);
    };

    const onTouchEnd = () => {
      const s = mobileDragSessionRef.current;
      if (!s || s.pointerType !== 'touch') return;
      finishSession(false);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd);
    document.addEventListener('touchcancel', onTouchEnd);

    session.cleanupListeners = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchEnd);
    };

    if (e.pointerType === 'touch') {
      session.longPressTimer = setTimeout(() => {
        const s = mobileDragSessionRef.current;
        if (s && !s.moved && !s.active) {
          activateDrag();
        }
      }, 200);
    }
  };

  const handleAutoColorFromPhoto = () => {
    const srcItem = activeImage || images[0];
    if (!srcItem) {
      showToast('请先上传至少一张照片');
      return;
    }
    const pal = extractPhotoPalette(srcItem.previewImg || srcItem.img);
    setBaseStyle(prev => ({
      ...prev,
      textColor: pal.textColor,
      accentColor: pal.accentColor,
      weekendColor: pal.weekendColor,
    }));
    showToast('已从当前图片智能提取日历配色');
  };

  const deleteImage = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setImages(prev => {
      const next = prev.filter(item => item.id !== id);
      if (activeImageId === id) {
        setActiveImageId(next.length > 0 ? next[0].id : null);
      }
      return next;
    });
  };

  const handleApplyCrops = async (results: Record<string, NormalizedCropRect | null>) => {
    const ids = Object.keys(results);
    if (ids.length === 0) return;

    const updates = new Map<string, Partial<CalendarImageItem>>();

    for (const item of images) {
      if (!(item.id in results)) continue;
      const rect = results[item.id];

      if (!rect) {
        if (item.cropRect) {
          const origImg = await loadHtmlImage(item.origSrc);
          if (!origImg) continue;
          const { thumbSrc, previewSrc, previewImg } = await buildThumbAndPreview(origImg, item.origSrc);
          if (previewSrc.startsWith('blob:')) {
            allocatedBlobUrlsRef.current.add(previewSrc);
          }
          updates.set(item.id, {
            src: item.origSrc,
            img: origImg,
            width: origImg.naturalWidth,
            height: origImg.naturalHeight,
            thumbSrc,
            previewSrc,
            previewImg,
            cropRect: null,
            transform: {
              x: 0,
              y: 0,
              scale: (sideStyle.photoLayoutMode ?? 'single') === 'collage'
                ? 1
                : computeAdaptiveFitScale(origImg.naturalWidth, origImg.naturalHeight, canvasSize.w, canvasSize.h, sideStyle.photoFit, 0.86),
              rotation: 0,
            },
          });
        }
        continue;
      }

      const origImg = await loadHtmlImage(item.origSrc);
      if (!origImg) continue;
      const sx = Math.max(0, Math.round(rect.x * origImg.naturalWidth));
      const sy = Math.max(0, Math.round(rect.y * origImg.naturalHeight));
      const sw = Math.max(1, Math.min(origImg.naturalWidth - sx, Math.round(rect.w * origImg.naturalWidth)));
      const sh = Math.max(1, Math.min(origImg.naturalHeight - sy, Math.round(rect.h * origImg.naturalHeight)));

      const cCanvas = document.createElement('canvas');
      cCanvas.width = sw;
      cCanvas.height = sh;
      const cCtx = cCanvas.getContext('2d');
      if (!cCtx) continue;
      cCtx.imageSmoothingEnabled = true;
      cCtx.imageSmoothingQuality = 'high';
      cCtx.drawImage(origImg, sx, sy, sw, sh, 0, 0, sw, sh);

      const outMime = item.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
      const croppedBlob = await new Promise<Blob | null>((resolve) =>
        cCanvas.toBlob(resolve, outMime, outMime === 'image/jpeg' ? 0.95 : undefined)
      );
      if (!croppedBlob) continue;

      const croppedSrc = URL.createObjectURL(croppedBlob);
      allocatedBlobUrlsRef.current.add(croppedSrc);
      const croppedImg = await loadHtmlImage(croppedSrc);
      if (!croppedImg) {
        safeRevokeUrl(croppedSrc);
        allocatedBlobUrlsRef.current.delete(croppedSrc);
        continue;
      }
      const { thumbSrc, previewSrc, previewImg } = await buildThumbAndPreview(croppedImg, croppedSrc);
      if (previewSrc.startsWith('blob:')) {
        allocatedBlobUrlsRef.current.add(previewSrc);
      }

      updates.set(item.id, {
        src: croppedSrc,
        img: croppedImg,
        width: sw,
        height: sh,
        thumbSrc,
        previewSrc,
        previewImg,
        cropRect: rect,
        transform: {
          x: 0,
          y: 0,
          scale: (sideStyle.photoLayoutMode ?? 'single') === 'collage'
            ? 1
            : computeAdaptiveFitScale(sw, sh, canvasSize.w, canvasSize.h, sideStyle.photoFit, 0.86),
          rotation: 0,
        },
      });
    }

    if (updates.size > 0) {
      setImages((prev) => prev.map((it) => (updates.has(it.id) ? { ...it, ...updates.get(it.id)! } : it)));
      showToast(updates.size > 1 ? `已统一裁切 ${updates.size} 张图片` : '已完成图片裁切');
    }
  };

  // --- CORE CANVAS RENDERER ---
  const renderCalendarToCtx = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number,
      targetImg: CalendarImageItem | null,
      year: number,
      month: number,
      day: number,
      transform: PhotoTransform,
      options: { highQuality: boolean; showGuides: boolean; styleOverride?: CalendarStyleState; hideCalendarOnly?: boolean; isCoverOverride?: boolean }
    ) => {
      ((style: CalendarStyleState) => {
      const isCoverCard = options.isCoverOverride ?? (targetImg ? Boolean(targetImg.isCover) : (calendarMode === 'monthly' && defaultIsCover));
      const u = Math.min(width, height) / 1000;
      ctx.save();
      if (options.highQuality) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
      }

      // 1. Card Base Background
      ctx.fillStyle = style.bgColor;
      ctx.fillRect(0, 0, width, height);

      // 2. Card Texture
      if (style.cardTexture !== 'none' && style.textureOpacity > 0) {
        ctx.save();
        ctx.globalAlpha = style.textureOpacity;
        if (style.cardTexture === 'paper' || style.cardTexture === 'kraft') {
          const pat = ctx.createPattern(noiseCanvas, 'repeat');
          if (pat) {
            ctx.fillStyle = pat;
            ctx.fillRect(0, 0, width, height);
          }
          if (style.cardTexture === 'kraft') {
            ctx.fillStyle = 'rgba(130, 92, 54, 0.08)';
            ctx.fillRect(0, 0, width, height);
          }
        } else if (style.cardTexture === 'dots') {
          ctx.fillStyle = 'rgba(80, 70, 58, 0.28)';
          const gap = 36 * u;
          const dotR = Math.max(1, 2.2 * u);
          for (let y = gap / 2; y < height; y += gap) {
            for (let x = gap / 2; x < width; x += gap) {
              ctx.beginPath();
              ctx.arc(x, y, dotR, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else if (style.cardTexture === 'grid') {
          ctx.strokeStyle = 'rgba(90, 82, 72, 0.16)';
          ctx.lineWidth = Math.max(1, 1.4 * u);
          const gap = 46 * u;
          ctx.beginPath();
          for (let x = gap; x < width; x += gap) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
          for (let y = gap; y < height; y += gap) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3. Photo / Multi-Photo Collage Layer
      const borderSide = style.photoBorder * u;
      const borderBottom = style.polaroidBottom ? borderSide * 3.2 : borderSide;
      const baseSeed = targetImg ? targetImg.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 17) : 1337;
      const isCollage = (style.photoLayoutMode ?? 'single') === 'collage';
      const frameTransform = isCollage ? defaultTransform : transform;

      let photoDrawW: number;
      let photoDrawH: number;
      const isCircle = style.edgeStyle === 'circle';
      if (isCircle) {
        const d = Math.min(width, height) * frameTransform.scale;
        photoDrawW = d;
        photoDrawH = d;
      } else if (isCollage) {
        if (calendarMode === 'daily' && frameTransform.scale >= 0.99) {
          photoDrawW = width * frameTransform.scale;
          photoDrawH = height * frameTransform.scale;
        } else {
          photoDrawW = width * 0.78 * frameTransform.scale;
          photoDrawH = height * 0.58 * frameTransform.scale;
        }
      } else if (targetImg) {
        const imgRatio = targetImg.width / targetImg.height;
        const cardRatio = width / height;
        if (style.photoFit === 'cover') {
          if (imgRatio > cardRatio) {
            photoDrawH = height * frameTransform.scale;
            photoDrawW = photoDrawH * imgRatio;
          } else {
            photoDrawW = width * frameTransform.scale;
            photoDrawH = photoDrawW / imgRatio;
          }
        } else {
          if (imgRatio > cardRatio) {
            photoDrawW = width * frameTransform.scale;
            photoDrawH = photoDrawW / imgRatio;
          } else {
            photoDrawH = height * frameTransform.scale;
            photoDrawW = photoDrawH * imgRatio;
          }
        }
      } else {
        if (calendarMode === 'daily' && frameTransform.scale >= 0.99) {
          photoDrawW = width * frameTransform.scale;
          photoDrawH = height * frameTransform.scale;
        } else {
          photoDrawW = width * 0.72 * frameTransform.scale;
          photoDrawH = photoDrawW * 0.78;
        }
      }

      const photoCX = width / 2 + (frameTransform.x / 100) * width;
      const photoCY = height / 2 + (frameTransform.y / 100) * height;
      const frameW = isCircle ? photoDrawW : photoDrawW + borderSide * 2;
      const frameH = isCircle ? photoDrawH : photoDrawH + borderSide + borderBottom;

      if (!options.highQuality) {
        photoBoundsRef.current = { cx: photoCX, cy: photoCY, w: frameW, h: frameH, rotation: frameTransform.rotation };
        collageCellBoundsRef.current = [];
      }

      const isFilm = style.edgeStyle === 'film';
      const filmPadX = isFilm ? 22 * u : 0;
      const filmPadY = isFilm ? 56 * u : 0;
      const totalFrameW = isFilm ? photoDrawW + filmPadX * 2 : frameW;
      const totalFrameH = isFilm ? photoDrawH + filmPadY * 2 : frameH;

      const buildOuterPath = (x: number, y: number, w: number, h: number) => {
        if (style.edgeStyle === 'circle') {
          ctx.beginPath();
          ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
          ctx.closePath();
        } else if (style.edgeStyle === 'torn') {
          createTornEdgePath(ctx, x, y, w, h, 8 * u, 16 * u, baseSeed, false);
        } else if (style.edgeStyle === 'torn_bottom') {
          createTornEdgePath(ctx, x, y, w, h, 10 * u, 16 * u, baseSeed, true);
        } else if (style.edgeStyle === 'stamp') {
          createStampEdgePath(ctx, x, y, w, h, 9 * u);
        } else {
          const r = Math.max(0, style.photoRadius * u);
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
          else ctx.rect(x, y, w, h);
          ctx.closePath();
        }
      };

      ctx.save();
      ctx.translate(photoCX, photoCY);
      ctx.rotate((frameTransform.rotation * Math.PI) / 180);
      ctx.globalAlpha = style.photoOpacity;

      const fx = -totalFrameW / 2;
      const fy = -totalFrameH / 2;

      const hasOpaqueFrame = isFilm || (!isCircle && style.photoBorder > 0);
      if (style.photoShadow > 0) {
        const baseBlur = style.photoShadowBlur > 0 ? style.photoShadowBlur : 32;
        const shadowBlurPx = Math.max(10, baseBlur) * u;
        const shadowAlpha = Math.min(0.92, style.photoShadow);
        const shadowOffsetY = (4 + style.photoShadow * 14) * u;
        if (hasOpaqueFrame) {
          ctx.save();
          ctx.shadowColor = `rgba(0,0,0,${shadowAlpha})`;
          ctx.shadowBlur = shadowBlurPx;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = shadowOffsetY;
          buildOuterPath(fx, fy, totalFrameW, totalFrameH);
          ctx.fillStyle = isFilm ? '#161618' : style.photoBorderColor;
          ctx.fill();
          ctx.restore();
        } else {
          // Cast full-opacity shadow outside the frame via evenodd clip so borderless/circle
          // photos never suffer from 0.01-alpha shadow attenuation or interior darkening.
          const pad = shadowBlurPx * 3 + Math.abs(shadowOffsetY) + 40 * u;
          ctx.save();
          buildOuterPath(fx, fy, totalFrameW, totalFrameH);
          ctx.rect(fx - pad, fy - pad, totalFrameW + pad * 2, totalFrameH + pad * 2);
          ctx.clip('evenodd');
          ctx.shadowColor = `rgba(0,0,0,${shadowAlpha})`;
          ctx.shadowBlur = shadowBlurPx;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = shadowOffsetY;
          buildOuterPath(fx, fy, totalFrameW, totalFrameH);
          ctx.fillStyle = '#000000';
          ctx.fill();
          ctx.restore();
        }
      } else if (hasOpaqueFrame) {
        buildOuterPath(fx, fy, totalFrameW, totalFrameH);
        ctx.fillStyle = isFilm ? '#161618' : style.photoBorderColor;
        ctx.fill();
      }

      const imgX = isFilm || isCircle ? -photoDrawW / 2 : -frameW / 2 + borderSide;
      const imgY = isFilm || isCircle ? -photoDrawH / 2 : -frameH / 2 + borderSide;

      ctx.save();
      if (isCircle || (!isFilm && style.photoBorder === 0)) {
        buildOuterPath(imgX, imgY, photoDrawW, photoDrawH);
      } else {
        const innerR = Math.max(0, (style.photoRadius - style.photoBorder * 0.4) * u);
        ctx.beginPath();
        if (ctx.roundRect && style.edgeStyle === 'normal') {
          ctx.roundRect(imgX, imgY, photoDrawW, photoDrawH, innerR);
        } else {
          ctx.rect(imgX, imgY, photoDrawW, photoDrawH);
        }
        ctx.closePath();
      }
      ctx.clip();

      const filterObj = PHOTO_FILTERS.find(f => f.id === style.photoFilter);
      const cssFilter = filterObj && filterObj.css !== 'none' ? filterObj.css : 'none';

      const drawPhotoContents = (targetCtx: CanvasRenderingContext2D, originX: number, originY: number) => {
        if (isCollage) {
          const cells = getCollageCells(
            originX,
            originY,
            photoDrawW,
            photoDrawH,
            style.collageLayout ?? '2h',
            (style.collageGap ?? 10) * u
          );
          if (!options.highQuality) {
            collageCellBoundsRef.current = cells.map((cell, idx) => ({
              index: idx,
              x: imgX + (cell.x - originX),
              y: imgY + (cell.y - originY),
              w: cell.w,
              h: cell.h,
            }));
          }
          const cellRadius = Math.max(0, style.photoRadius * 0.65 * u);
          cells.forEach((cell, idx) => {
            const slotImg = images[idx] || null;
            targetCtx.save();
            targetCtx.beginPath();
            if (targetCtx.roundRect) targetCtx.roundRect(cell.x, cell.y, cell.w, cell.h, cellRadius);
            else targetCtx.rect(cell.x, cell.y, cell.w, cell.h);
            targetCtx.clip();

            if (slotImg) {
              targetCtx.filter = cssFilter;
              const zoom = Math.max(0.4, slotImg.transform.scale);
              const imgRatio = slotImg.width / slotImg.height;
              const cellRatio = cell.w / cell.h;
              let dw = cell.w;
              let dh = cell.h;
              if (imgRatio > cellRatio) {
                dh = cell.h * zoom;
                dw = dh * imgRatio;
              } else {
                dw = cell.w * zoom;
                dh = dw / imgRatio;
              }
              const ox = (slotImg.transform.x / 100) * cell.w;
              const oy = (slotImg.transform.y / 100) * cell.h;
              targetCtx.drawImage(
                options.highQuality ? slotImg.img : slotImg.previewImg,
                cell.x + (cell.w - dw) / 2 + ox,
                cell.y + (cell.h - dh) / 2 + oy,
                dw,
                dh
              );
              targetCtx.filter = 'none';
            } else {
              const grad = targetCtx.createLinearGradient(cell.x, cell.y, cell.x + cell.w, cell.y + cell.h);
              if (calendarMode === 'daily') {
                grad.addColorStop(0, '#EBE6DD');
                grad.addColorStop(1, '#DCD4C8');
              } else {
                grad.addColorStop(0, '#D8CFC2');
                grad.addColorStop(1, '#BFB4A4');
              }
              targetCtx.fillStyle = grad;
              targetCtx.fillRect(cell.x, cell.y, cell.w, cell.h);

              targetCtx.strokeStyle = calendarMode === 'daily' ? 'rgba(60,55,48,0.22)' : 'rgba(255,255,255,0.45)';
              targetCtx.lineWidth = Math.max(1, 2 * u);
              targetCtx.setLineDash([8 * u, 6 * u]);
              targetCtx.strokeRect(cell.x + 8 * u, cell.y + 8 * u, Math.max(4, cell.w - 16 * u), Math.max(4, cell.h - 16 * u));
              targetCtx.setLineDash([]);

              targetCtx.fillStyle = calendarMode === 'daily' ? 'rgba(60,55,48,0.55)' : 'rgba(255,255,255,0.88)';
              targetCtx.textAlign = 'center';
              targetCtx.textBaseline = 'middle';
              targetCtx.font = `600 ${Math.max(11, Math.round(22 * u))}px system-ui, "PingFang SC", sans-serif`;
              targetCtx.fillText(`+ 图 ${idx + 1}`, cell.x + cell.w / 2, cell.y + cell.h / 2);
            }
            targetCtx.restore();
          });
        } else if (targetImg) {
          targetCtx.filter = cssFilter;
          if (isCircle) {
            const imgRatio = targetImg.width / targetImg.height;
            let dw = photoDrawW;
            let dh = photoDrawH;
            if (imgRatio > 1) dw = photoDrawH * imgRatio;
            else dh = photoDrawW / imgRatio;
            targetCtx.drawImage(
              options.highQuality ? targetImg.img : targetImg.previewImg,
              originX + (photoDrawW - dw) / 2,
              originY + (photoDrawH - dh) / 2,
              dw,
              dh
            );
          } else {
            targetCtx.drawImage(
              options.highQuality ? targetImg.img : targetImg.previewImg,
              originX,
              originY,
              photoDrawW,
              photoDrawH
            );
          }
          targetCtx.filter = 'none';
        } else {
          const grad = targetCtx.createLinearGradient(originX, originY, originX + photoDrawW, originY + photoDrawH);
          if (calendarMode === 'daily') {
            grad.addColorStop(0, '#EBE6DD');
            grad.addColorStop(1, '#DCD4C8');
          } else {
            grad.addColorStop(0, '#D8CFC2');
            grad.addColorStop(1, '#BFB4A4');
          }
          targetCtx.fillStyle = grad;
          targetCtx.fillRect(originX, originY, photoDrawW, photoDrawH);

          const inset = 28 * u;
          targetCtx.strokeStyle = calendarMode === 'daily' ? 'rgba(60,55,48,0.2)' : 'rgba(255,255,255,0.42)';
          targetCtx.lineWidth = Math.max(1, 2.2 * u);
          targetCtx.setLineDash([12 * u, 9 * u]);
          targetCtx.strokeRect(
            originX + inset,
            originY + inset,
            Math.max(10, photoDrawW - inset * 2),
            Math.max(10, photoDrawH - inset * 2)
          );
          targetCtx.setLineDash([]);

          const cxCenter = originX + photoDrawW / 2;
          const cyCenter = originY + photoDrawH / 2 + (calendarMode === 'daily' ? -56 * u : 0);
          targetCtx.fillStyle = calendarMode === 'daily' ? 'rgba(60,55,48,0.12)' : 'rgba(255,255,255,0.2)';
          targetCtx.beginPath();
          targetCtx.arc(cxCenter, cyCenter - 34 * u, 28 * u, 0, Math.PI * 2);
          targetCtx.fill();

          targetCtx.strokeStyle = calendarMode === 'daily' ? 'rgba(60,55,48,0.6)' : 'rgba(255,255,255,0.9)';
          targetCtx.lineWidth = Math.max(1.5, 3 * u);
          targetCtx.lineCap = 'round';
          targetCtx.beginPath();
          targetCtx.moveTo(cxCenter - 12 * u, cyCenter - 34 * u);
          targetCtx.lineTo(cxCenter + 12 * u, cyCenter - 34 * u);
          targetCtx.moveTo(cxCenter, cyCenter - 46 * u);
          targetCtx.lineTo(cxCenter, cyCenter - 22 * u);
          targetCtx.stroke();

          targetCtx.fillStyle = calendarMode === 'daily' ? 'rgba(60,55,48,0.68)' : 'rgba(255,255,255,0.92)';
          targetCtx.textAlign = 'center';
          targetCtx.textBaseline = 'middle';
          targetCtx.font = `600 ${Math.round(28 * u)}px system-ui, "PingFang SC", sans-serif`;
          targetCtx.fillText('点击上传图片（支持批量）', cxCenter, cyCenter + 18 * u);
          targetCtx.fillStyle = calendarMode === 'daily' ? 'rgba(60,55,48,0.45)' : 'rgba(255,255,255,0.72)';
          targetCtx.font = `400 ${Math.round(18 * u)}px system-ui, "PingFang SC", sans-serif`;
          targetCtx.fillText('上传后可在暂存区随时调整顺序', cxCenter, cyCenter + 54 * u);
        }
      };

      drawPhotoContents(ctx, imgX, imgY);

      if (style.photoOverlayOpacity > 0) {
        ctx.fillStyle = style.photoOverlayColor;
        ctx.globalAlpha = style.photoOverlayOpacity * style.photoOpacity;
        ctx.fillRect(imgX, imgY, photoDrawW, photoDrawH);
        ctx.globalAlpha = style.photoOpacity;
      }
      ctx.restore();

      if (isFilm) {
        const holeW = 24 * u;
        const holeH = 30 * u;
        const gap = 46 * u;
        ctx.fillStyle = style.bgColor;
        for (let hx = -totalFrameW / 2 + 24 * u; hx + holeW < totalFrameW / 2 - 12 * u; hx += gap) {
          ctx.beginPath();
          if (ctx.roundRect) {
            ctx.roundRect(hx, fy + (filmPadY - holeH) / 2, holeW, holeH, 4 * u);
            ctx.roundRect(hx, fy + totalFrameH - filmPadY + (filmPadY - holeH) / 2, holeW, holeH, 4 * u);
          } else {
            ctx.rect(hx, fy + (filmPadY - holeH) / 2, holeW, holeH);
            ctx.rect(hx, fy + totalFrameH - filmPadY + (filmPadY - holeH) / 2, holeW, holeH);
          }
          ctx.fill();
        }
      }

      if (style.tapeStyle !== 'none') {
        const tapeW = Math.min(200 * u, totalFrameW * 0.3);
        const tapeH = 44 * u;
        if (style.tapeStyle === 'top') {
          drawWashiTapeStrip(ctx, 0, fy + 4 * u, tapeW, tapeH, -2, style.tapeColor, baseSeed + 1);
        } else if (style.tapeStyle === 'corners') {
          const cw = Math.min(130 * u, totalFrameW * 0.22);
          const ch = 34 * u;
          drawWashiTapeStrip(ctx, fx + 24 * u, fy + 16 * u, cw, ch, -42, style.tapeColor, baseSeed + 2);
          drawWashiTapeStrip(ctx, fx + totalFrameW - 24 * u, fy + 16 * u, cw, ch, 42, style.tapeColor, baseSeed + 3);
          drawWashiTapeStrip(ctx, fx + 24 * u, fy + totalFrameH - 16 * u, cw, ch, 42, style.tapeColor, baseSeed + 4);
          drawWashiTapeStrip(ctx, fx + totalFrameW - 24 * u, fy + totalFrameH - 16 * u, cw, ch, -42, style.tapeColor, baseSeed + 5);
        } else if (style.tapeStyle === 'diagonal') {
          const cw = Math.min(150 * u, totalFrameW * 0.24);
          const ch = 38 * u;
          drawWashiTapeStrip(ctx, fx + 30 * u, fy + 14 * u, cw, ch, -36, style.tapeColor, baseSeed + 6);
          drawWashiTapeStrip(ctx, fx + totalFrameW - 30 * u, fy + totalFrameH - 14 * u, cw, ch, -38, style.tapeColor, baseSeed + 7);
        } else if (style.tapeStyle === 'sides') {
          drawWashiTapeStrip(ctx, fx - 4 * u, 0, tapeW * 0.72, tapeH * 0.85, 92, style.tapeColor, baseSeed + 8);
          drawWashiTapeStrip(ctx, fx + totalFrameW + 4 * u, 0, tapeW * 0.72, tapeH * 0.85, 88, style.tapeColor, baseSeed + 9);
        }
      }

      if (style.stampStyle === 'paperclip') {
        drawPaperclip(ctx, fx + totalFrameW * 0.14, fy + 8 * u, 96 * u, style.stampColor);
      }

      if (options.showGuides && activeDragLayer === 'photo') {
        ctx.strokeStyle = 'rgba(245, 166, 185, 0.9)';
        ctx.lineWidth = 2.5 * u;
        ctx.setLineDash([10 * u, 8 * u]);
        ctx.strokeRect(fx - 6 * u, fy - 6 * u, totalFrameW + 12 * u, totalFrameH + 12 * u);
        ctx.setLineDash([]);
      }
      ctx.restore();

      // 4. Light Leak & Vignette
      if (style.lightLeak !== 'none') {
        ctx.save();
        const leakGrad =
          style.lightLeak === 'warm'
            ? ctx.createRadialGradient(width * 0.1, height * 0.08, 0, width * 0.1, height * 0.08, Math.max(width, height) * 0.72)
            : style.lightLeak === 'crimson'
              ? ctx.createRadialGradient(width * 0.92, height * 0.15, 0, width * 0.92, height * 0.15, Math.max(width, height) * 0.68)
              : ctx.createRadialGradient(width * 0.88, height * 0.85, 0, width * 0.88, height * 0.85, Math.max(width, height) * 0.72);
        if (style.lightLeak === 'warm') {
          leakGrad.addColorStop(0, 'rgba(255, 145, 77, 0.34)');
          leakGrad.addColorStop(0.45, 'rgba(255, 198, 128, 0.12)');
          leakGrad.addColorStop(1, 'rgba(255, 145, 77, 0)');
        } else if (style.lightLeak === 'crimson') {
          leakGrad.addColorStop(0, 'rgba(235, 72, 65, 0.32)');
          leakGrad.addColorStop(0.45, 'rgba(245, 130, 88, 0.11)');
          leakGrad.addColorStop(1, 'rgba(235, 72, 65, 0)');
        } else {
          leakGrad.addColorStop(0, 'rgba(182, 140, 232, 0.28)');
          leakGrad.addColorStop(0.5, 'rgba(220, 178, 240, 0.1)');
          leakGrad.addColorStop(1, 'rgba(182, 140, 232, 0)');
        }
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = leakGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      if (style.vignette > 0) {
        ctx.save();
        const vg = ctx.createRadialGradient(
          width / 2, height / 2, Math.min(width, height) * 0.3,
          width / 2, height / 2, Math.max(width, height) * 0.75
        );
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, `rgba(0,0,0,${style.vignette})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 5. Stamps
      if (style.stampStyle === 'postmark') {
        drawPostmarkStamp(ctx, photoCX + totalFrameW * 0.32, photoCY + totalFrameH * 0.32, 74 * u, year, month, style.stampColor);
      } else if (style.stampStyle === 'star') {
        drawStarSticker(ctx, photoCX - totalFrameW * 0.38, photoCY - totalFrameH * 0.34, 38 * u, style.stampColor);
        drawStarSticker(ctx, photoCX + totalFrameW * 0.4, photoCY + totalFrameH * 0.26, 25 * u, style.stampColor);
      } else if (style.stampStyle === 'viewfinder') {
        drawViewfinderCorners(ctx, width, height, u, style.stampColor);
      }

      // 6. Calendar Text Layer (Daily Mode OR Monthly Mode)
      if (!options.highQuality && !options.hideCalendarOnly) {
        dayHitBoxesRef.current = [];
        subLabelHitBoxesRef.current = [];
        if (style.showCalendar === false) {
          calBoundsRef.current = null;
        }
      }
      if (style.showCalendar !== false && !options.hideCalendarOnly) {
      const calAnchorX = (style.calX / 100) * width;
      const calAnchorY = (style.calY / 100) * height;
      const font = style.fontFamily;
      const subLabelFont = style.subLabelFontFamily || font;
      const hSize = style.headerScale * u;
      const hSpacing = style.headerLetterSpacing * u;
      const hLH = style.headerLineHeight;
      const bSize = style.bodyScale * u;
      const bSpacing = style.bodyLetterSpacing * u;
      const bLH = style.bodyLineHeight;
      const markStyle: HolidayMarkStyle = style.holidayMarkStyle ?? 'handdrawn';
      const markColor = style.markColor || style.accentColor;
      const customDates = style.customMarkedDates || [];
      const excludedDates = style.excludedHolidayDates || [];
      const excludedSubLabelDates = style.excludedSubLabelDates || [];
      const showHolidayLabels = Boolean(style.showHolidayLabels);
      const showLunarDates = Boolean(style.showLunarDates);
      const showSubLabels = showHolidayLabels || showLunarDates;
      const holidayFilters = {
        statutory: style.holidayIncludeStatutory !== false,
        traditional: style.holidayIncludeTraditional !== false,
        international: style.holidayIncludeInternational !== false,
      };
      const getSubLabel = (yNum: number, mNum: number, dNum: number): DateSubLabel | null =>
        showSubLabels
          ? getDateSubLabel(yNum, mNum, dNum, {
              showHolidayLabels,
              showLunarDates,
              holidayFilters,
              excludedHolidayLabelDates: excludedSubLabelDates,
            })
          : null;
      const getSubLabelColor = (sub: DateSubLabel, isMarked: boolean): string => {
        if (sub.kind === 'holiday' && sub.holiday) {
          if (sub.holiday.category === 'statutory' || isMarked) return markColor;
          if (sub.holiday.isCommemorative) return style.textColor;
          return style.accentColor;
        }
        return sub.isFirstOfLunarMonth
          ? style.accentColor
          : style.textColor;
      };
      const getDateMarkInfo = (yNum: number, mNum: number, dNum: number) => {
        const key = toIsoDateKey(yNum, mNum, dNum);
        const holidayName = getStatutoryHolidayRangeName(yNum, mNum, dNum);
        const isHoliday = Boolean(holidayName);
        const isMarked = (Boolean(style.markHolidays) && isHoliday && !excludedDates.includes(key)) || customDates.includes(key);
        return { key, isHoliday, isMarked };
      };

      const baseCtx = ctx;
      let textLayerCanvas: HTMLCanvasElement | null = null;
      if (style.autoContrastOverlap) {
        if (!textLayerCanvasRef.current) {
          textLayerCanvasRef.current = document.createElement('canvas');
        }
        const tCanvas = textLayerCanvasRef.current;
        if (tCanvas.width !== width || tCanvas.height !== height) {
          tCanvas.width = width;
          tCanvas.height = height;
        }
        const tCtx = tCanvas.getContext('2d');
        if (tCtx) {
          tCtx.clearRect(0, 0, width, height);
          ctx = tCtx;
          textLayerCanvas = tCanvas;
        }
      }

      ctx.save();
      ctx.textBaseline = 'middle';

      const textOpacity = Math.max(0.05, Math.min(1, style.textOpacity ?? 1));
      const textSaturation = Math.max(0, Math.min(2, style.textSaturation ?? 1));

      activeTextEffectState = {
        u,
        accentColor: style.accentColor,
        textOpacity,
        textSaturation,
      };
      try {

      const mkFont = (
        sizePx: number,
        family: string,
        baseWeight: number,
        boldOpt?: boolean,
        italicOpt?: boolean
      ) => {
        const w = boldOpt === true ? Math.max(700, baseWeight) : boldOpt === false ? 400 : baseWeight;
        const prefix = italicOpt ? 'italic ' : '';
        return `${prefix}${w} ${sizePx}px ${family}`;
      };
      const drawStyledText = (
        text: string,
        x: number,
        y: number,
        spacing: number,
        align: CanvasTextAlign = 'left',
        underline?: boolean
      ) => {
        const w = drawTrackedText(ctx, text, x, y, spacing, align);
        if (underline && text && w > 0) {
          const m = ctx.font.match(/(\d+(?:\.\d+)?)px/);
          const fs = m ? parseFloat(m[1]) : 16;
          let sx = x;
          if (align === 'center') sx = x - w / 2;
          else if (align === 'right' || align === 'end') sx = x - w;
          const uy = y + fs * 0.44;
          ctx.save();
          ctx.globalAlpha = ctx.globalAlpha * textOpacity;
          const strokeCol = typeof ctx.fillStyle === 'string'
            ? adjustCssColorSaturation(ctx.fillStyle, textSaturation)
            : style.accentColor;
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = Math.max(1, fs * 0.065);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, uy);
          ctx.lineTo(sx + w, uy);
          ctx.stroke();
          ctx.restore();
        }
        return w;
      };

      let boxLeft = calAnchorX;
      let boxTop = calAnchorY;
      let boxW = 0;
      let boxH = 0;

      if (calendarMode === 'daily') {
        const dt = new Date(year, month - 1, day);
        const dow = dt.getDay();
        const isWk = dow === 0 || dow === 6;
        const dayStr = style.dailyPreset === 'polaroid_left' ? String(day).padStart(2, '0') : String(day);
        const weekdayStr =
          style.lang === 'zh'
            ? WEEKDAYS_ZH_FULL[dow]
            : style.lang === 'en_short'
              ? WEEKDAYS_EN[dow]
              : WEEKDAYS_EN_FULL[dow];
        const monthStrDaily =
          style.lang === 'zh'
            ? `${month}月`
            : style.lang === 'en_short'
              ? MONTHS_EN_SHORT[month - 1]
              : MONTHS_EN[month - 1];
        const dateLineStr = style.showYear
          ? `/${String(month).padStart(2, '0')}/${year}`
          : `/${String(month).padStart(2, '0')}`;

        if (style.dailyPreset === 'polaroid_left') {
          // Reference Image 1: Big day number on left + stacked weekday & /MM/YYYY on right
          const numFont = mkFont(Math.round(108 * hSize), font, 400, style.headerBold, style.headerItalic);
          const infoFont = mkFont(Math.round(28 * bSize), font, 400, style.bodyBold, style.bodyItalic);
          ctx.font = numFont;
          const numW = measureTrackedText(ctx, dayStr, hSpacing);
          ctx.font = infoFont;
          const w1 = measureTrackedText(ctx, weekdayStr, bSpacing);
          const w2 = measureTrackedText(ctx, dateLineStr, bSpacing);
          const infoW = Math.max(w1, w2);
          const gap = 28 * u;
          const dailySub = getSubLabel(year, month, day);
          const subLabelGap = dailySub ? 26 * bSize : 0;
          const subGap = style.subtitle.trim() ? 28 * bSize : 0;
          const extraBottomGap = subLabelGap + subGap;
          let subLabelW = 0;
          if (dailySub) {
            ctx.font = mkFont(Math.round(18 * bSize), subLabelFont, 500, style.subLabelBold, style.subLabelItalic);
            subLabelW = measureTrackedText(ctx, dailySub.text, bSpacing * 0.5);
          }

          boxW = Math.max(numW + gap + infoW, subLabelW);
          boxH = Math.max(96 * hSize, 60 * bSize * bLH) + extraBottomGap;
          boxLeft = calAnchorX - boxW / 2;
          boxTop = calAnchorY - boxH / 2;

          if (style.calBgOpacity > 0) {
            const px = 28 * u;
            const py = 20 * u;
            drawCalendarBackdrop(baseCtx, boxLeft - px, boxTop - py, boxW + px * 2, boxH + py * 2, style.calBgRadius * u, style.calBgColor, style.calBgOpacity);
          }

          const contentCY = boxTop + (boxH - extraBottomGap) / 2;
          const dailyMark = getDateMarkInfo(year, month, day);
          const numCenterX = boxLeft + numW / 2;
          const markR = 54 * hSize;
          if (!options.highQuality) {
            dayHitBoxesRef.current.push({ dateKey: dailyMark.key, day, x: numCenterX, y: contentCY, r: Math.max(markR, 42 * u), isHoliday: dailyMark.isHoliday });
          }
          if (dailyMark.isMarked) {
            drawDateMarker(ctx, numCenterX, contentCY, markR, markStyle, markColor, year * 10000 + month * 100 + day);
          }
          ctx.fillStyle = dailyMark.isMarked && markStyle === 'fill'
            ? (isColorLight(markColor) ? '#141416' : '#FFFFFF')
            : style.textColor;
          ctx.font = numFont;
          drawStyledText(dayStr, boxLeft, contentCY, hSpacing, 'left', style.headerUnderline);

          const infoX = boxLeft + numW + gap;
          const lineDelta = 17 * bSize * bLH;
          ctx.font = infoFont;
          ctx.fillStyle = isWk ? style.weekendColor : style.textColor;
          drawStyledText(weekdayStr, infoX, contentCY - lineDelta, bSpacing, 'left', style.bodyUnderline);
          ctx.fillStyle = hexToRgba(style.textColor, 0.85);
          drawStyledText(dateLineStr, infoX, contentCY + lineDelta, bSpacing, 'left', style.bodyUnderline);

          if (dailySub) {
            const subY = boxTop + boxH - subGap - 11 * bSize;
            const subFs = Math.round(18 * bSize);
            ctx.fillStyle = getSubLabelColor(dailySub, dailyMark.isMarked);
            ctx.font = mkFont(subFs, subLabelFont, 500, style.subLabelBold, style.subLabelItalic);
            drawStyledText(dailySub.text, boxLeft, subY, bSpacing * 0.5, 'left', style.subLabelUnderline);
            if (!options.highQuality && dailySub.kind === 'holiday') {
              const w = Math.max(subLabelW, measureTrackedText(ctx, dailySub.text, bSpacing * 0.5));
              subLabelHitBoxesRef.current.push({ dateKey: dailyMark.key, label: dailySub.text, x: boxLeft + w / 2, y: subY, w: w + 10 * u, h: subFs + 10 * u });
            }
          }

          if (style.subtitle.trim()) {
            ctx.fillStyle = hexToRgba(style.textColor, 0.65);
            ctx.font = mkFont(Math.round(20 * bSize), font, 400, style.bodyBold, style.bodyItalic);
            drawStyledText(style.subtitle.trim(), boxLeft, boxTop + boxH - 10 * bSize, bSpacing * 0.6, 'left', style.bodyUnderline);
          }
        } else {
          // Reference Image 2: SATURDAY   7   MARCH
          // Visually center day number both horizontally (equal ink gap to weekday left & month right) and vertically by glyph ink bounds.
          const numFont = mkFont(Math.round(78 * hSize), font, 700, style.headerBold, style.headerItalic);
          const sideFont = mkFont(Math.round(28 * bSize), font, 400, style.bodyBold, style.bodyItalic);
          const rightText = monthStrDaily;

          ctx.font = numFont;
          const numBox = measureTrackedInkBox(ctx, dayStr, hSpacing);
          ctx.font = sideFont;
          const leftBox = measureTrackedInkBox(ctx, weekdayStr, bSpacing);
          const rightBox = measureTrackedInkBox(ctx, rightText, bSpacing);
          const gap = 30 * u;
          const dailySub = getSubLabel(year, month, day);
          const subLabelGap = dailySub ? 26 * bSize : 0;
          const subGap = style.subtitle.trim() ? 28 * bSize : 0;
          const extraBottomGap = subLabelGap + subGap;

          const numStartX = calAnchorX - (numBox.inkLeft + numBox.inkRight) / 2;
          const numInkLeftX = calAnchorX - numBox.inkWidth / 2;
          const numInkRightX = calAnchorX + numBox.inkWidth / 2;

          const leftStartX = numInkLeftX - gap - leftBox.inkRight;
          const rightStartX = numInkRightX + gap - rightBox.inkLeft;

          const leftEdge = leftStartX + leftBox.inkLeft;
          const rightEdge = rightStartX + rightBox.inkRight;
          boxW = rightEdge - leftEdge;
          const numVisualH = numBox.inkAscent + numBox.inkDescent;
          const sideVisualH = Math.max(leftBox.inkAscent + leftBox.inkDescent, rightBox.inkAscent + rightBox.inkDescent);
          boxH = Math.max(numVisualH + 20 * u, sideVisualH + 20 * u, 68 * hSize, 38 * bSize) + extraBottomGap;
          boxLeft = leftEdge;
          boxTop = calAnchorY - boxH / 2;

          if (style.calBgOpacity > 0) {
            const px = 30 * u;
            const py = 18 * u;
            drawCalendarBackdrop(baseCtx, boxLeft - px, boxTop - py, boxW + px * 2, boxH + py * 2, style.calBgRadius * u, style.calBgColor, style.calBgOpacity);
          }

          const contentCY = boxTop + (boxH - extraBottomGap) / 2;
          const dailyMark = getDateMarkInfo(year, month, day);
          const markR = 42 * hSize;
          if (!options.highQuality) {
            dayHitBoxesRef.current.push({ dateKey: dailyMark.key, day, x: calAnchorX, y: contentCY, r: Math.max(markR, 36 * u), isHoliday: dailyMark.isHoliday });
          }

          const leftY = contentCY + (leftBox.inkAscent - leftBox.inkDescent) / 2;
          const numY = contentCY + (numBox.inkAscent - numBox.inkDescent) / 2;
          const rightY = contentCY + (rightBox.inkAscent - rightBox.inkDescent) / 2;

          ctx.font = sideFont;
          ctx.fillStyle = isWk ? style.weekendColor : style.textColor;
          drawStyledText(weekdayStr, leftStartX, leftY, bSpacing, 'left', style.bodyUnderline);

          if (dailyMark.isMarked) {
            drawDateMarker(ctx, calAnchorX, contentCY, markR, markStyle, markColor, year * 10000 + month * 100 + day);
          }
          ctx.font = numFont;
          ctx.fillStyle = dailyMark.isMarked && markStyle === 'fill'
            ? (isColorLight(markColor) ? '#141416' : '#FFFFFF')
            : style.accentColor;
          drawStyledText(dayStr, numStartX, numY, hSpacing, 'left', style.headerUnderline);

          ctx.font = sideFont;
          ctx.fillStyle = style.textColor;
          drawStyledText(rightText, rightStartX, rightY, bSpacing, 'left', style.bodyUnderline);

          if (dailySub) {
            const subY = boxTop + boxH - subGap - 9 * bSize;
            const subFs = Math.round(17 * bSize);
            ctx.fillStyle = getSubLabelColor(dailySub, dailyMark.isMarked);
            ctx.font = mkFont(subFs, subLabelFont, 500, style.subLabelBold, style.subLabelItalic);
            drawStyledText(dailySub.text, boxLeft + boxW / 2, subY, bSpacing * 0.5, 'center', style.subLabelUnderline);
            if (!options.highQuality && dailySub.kind === 'holiday') {
              const w = measureTrackedText(ctx, dailySub.text, bSpacing * 0.5);
              subLabelHitBoxesRef.current.push({ dateKey: dailyMark.key, label: dailySub.text, x: boxLeft + boxW / 2, y: subY, w: w + 10 * u, h: subFs + 10 * u });
            }
          }

          if (style.subtitle.trim()) {
            ctx.fillStyle = hexToRgba(style.textColor, 0.65);
            ctx.font = mkFont(Math.round(19 * bSize), font, 400, style.bodyBold, style.bodyItalic);
            drawStyledText(style.subtitle.trim(), boxLeft + boxW / 2, boxTop + boxH - 8 * bSize, bSpacing * 0.6, 'center', style.bodyUnderline);
          }
        }
      } else if (isCoverCard) {
        // --- MONTHLY COVER CARD ---
        if (style.coverShowText === false) {
          boxW = 0;
          boxH = 0;
          boxLeft = calAnchorX;
          boxTop = calAnchorY;
        } else {
          const monthTextCover =
            style.lang === 'zh'
              ? `${month}月`
              : style.lang === 'num_en'
                ? `${String(month).padStart(2, '0')} · ${MONTHS_EN[month - 1]}`
                : style.lang === 'en_short'
                  ? MONTHS_EN_SHORT[month - 1]
                  : MONTHS_EN[month - 1];
          const yearStr = style.coverShowYear !== false ? String(year) : '';
          const monthStr = style.coverShowMonth ? monthTextCover : '';
          const titleStr = (style.coverTitle ?? '').trim();
          const customStr = style.coverShowCustomText !== false ? (style.coverCustomText ?? 'TWELVE MOMENTS').trim() : '';
          const subStr = style.subtitle.trim();

          const lines: Array<{
            text: string;
            font: string;
            color: string;
            spacing: number;
            lineH: number;
            underline?: boolean;
          }> = [];

          if (yearStr) {
            lines.push({
              text: yearStr,
              font: mkFont(Math.round(78 * hSize), font, 700, style.headerBold, style.headerItalic),
              color: style.accentColor,
              spacing: hSpacing + 4 * u,
              lineH: Math.round(84 * hSize * hLH),
              underline: style.headerUnderline,
            });
          }
          if (titleStr) {
            lines.push({
              text: titleStr,
              font: mkFont(Math.round(38 * hSize), font, 700, style.headerBold, style.headerItalic),
              color: style.textColor,
              spacing: hSpacing,
              lineH: Math.round(46 * hSize * hLH),
              underline: style.headerUnderline,
            });
          }
          if (monthStr) {
            lines.push({
              text: monthStr,
              font: mkFont(Math.round(28 * hSize), font, 600, style.headerBold, style.headerItalic),
              color: style.textColor,
              spacing: hSpacing * 0.7,
              lineH: Math.round(36 * hSize * hLH),
              underline: style.headerUnderline,
            });
          }
          if (customStr) {
            lines.push({
              text: customStr,
              font: mkFont(Math.round(20 * bSize), font, 500, style.bodyBold, style.bodyItalic),
              color: style.textColor,
              spacing: bSpacing + 2 * u,
              lineH: Math.round(28 * bSize * bLH),
              underline: style.bodyUnderline,
            });
          }
          if (subStr) {
            lines.push({
              text: subStr,
              font: mkFont(Math.round(16 * bSize), font, 400, style.bodyBold, style.bodyItalic),
              color: hexToRgba(style.textColor, 0.78),
              spacing: bSpacing * 0.5,
              lineH: Math.round(24 * bSize * bLH),
              underline: style.bodyUnderline,
            });
          }

          if (lines.length === 0) {
            boxW = 0;
            boxH = 0;
            boxLeft = calAnchorX;
            boxTop = calAnchorY;
          } else {
            let maxLineW = 0;
            lines.forEach((ln) => {
              ctx.font = ln.font;
              maxLineW = Math.max(maxLineW, measureTrackedText(ctx, ln.text, ln.spacing));
            });
            const hasDiv = Boolean(style.showDivider && lines.length >= 2);
            const divH = hasDiv ? 18 * u : 0;
            const totalH = lines.reduce((acc, ln) => acc + ln.lineH, 0) + divH;
            boxW = Math.min(width * 0.88, Math.max(220 * u, maxLineW + 24 * u));
            boxH = totalH;
            boxLeft = calAnchorX - boxW / 2;
            boxTop = calAnchorY - boxH / 2;

            if (style.calBgOpacity > 0) {
              const px = 30 * u;
              const py = 24 * u;
              drawCalendarBackdrop(baseCtx, boxLeft - px, boxTop - py, boxW + px * 2, boxH + py * 2, style.calBgRadius * u, style.calBgColor, style.calBgOpacity);
            }

            const tx = style.align === 'left' ? boxLeft : style.align === 'right' ? boxLeft + boxW : calAnchorX;
            let cy = boxTop;
            lines.forEach((ln, idx) => {
              ctx.fillStyle = ln.color;
              ctx.font = ln.font;
              drawStyledText(ln.text, tx, cy + ln.lineH * 0.5, ln.spacing, style.align, ln.underline);
              cy += ln.lineH;
              if (hasDiv && idx === 0) {
                const divW = Math.min(boxW * 0.55, 220 * u);
                const divX1 = style.align === 'left' ? boxLeft : style.align === 'right' ? boxLeft + boxW - divW : calAnchorX - divW / 2;
                ctx.strokeStyle = hexToRgba(style.textColor, 0.25);
                ctx.lineWidth = Math.max(1, 1.5 * u);
                ctx.beginPath();
                ctx.moveTo(divX1, cy + divH * 0.5);
                ctx.lineTo(divX1 + divW, cy + divH * 0.5);
                ctx.stroke();
                cy += divH;
              }
            });
          }
        }
      } else {
        // --- MONTHLY MODE (Independent Title & Body Size, Letter Spacing, Line Height) ---
        const { rows, daysInMonth } = getCalendarMatrix(year, month, style.weekStartsMonday);
        const weekdayLabelsRaw =
          style.lang === 'zh' ? WEEKDAYS_ZH : style.lang === 'en_short' ? WEEKDAYS_EN_SHORT : WEEKDAYS_EN;
        const weekdayLabels = style.weekStartsMonday
          ? [...weekdayLabelsRaw.slice(1), weekdayLabelsRaw[0]]
          : weekdayLabelsRaw;

        const monthText =
          style.lang === 'zh'
            ? `${month}月`
            : style.lang === 'en_short'
              ? MONTHS_EN_SHORT[month - 1]
              : MONTHS_EN[month - 1];
        const monthNumStr = String(month).padStart(2, '0');

        const spreadFactor = 1 + Math.max(-0.35, Math.min(0.45, style.bodyLetterSpacing * 0.025));

        if (style.layout === 'strip') {
          boxW = Math.min(width * 0.92, 860 * bSize * spreadFactor);
          const headerH = 44 * hSize * hLH;
          const daysH = (showSubLabels ? 52 : 38) * bSize * bLH;
          const subH = style.subtitle.trim() ? 30 * bSize : 0;
          boxH = headerH + daysH + subH;
          boxLeft = calAnchorX - boxW / 2;
          boxTop = calAnchorY - boxH / 2;

          if (style.calBgOpacity > 0) {
            const px = 28 * u;
            const py = 22 * u;
            drawCalendarBackdrop(baseCtx, boxLeft - px, boxTop - py, boxW + px * 2, boxH + py * 2, style.calBgRadius * u, style.calBgColor, style.calBgOpacity);
          }

          const tx = style.align === 'left' ? boxLeft : style.align === 'right' ? boxLeft + boxW : calAnchorX;
          const headerY = boxTop + 20 * hSize * hLH;
          ctx.fillStyle = style.textColor;
          const headerStr = style.showYear
            ? `${style.lang === 'num_en' ? `${monthNumStr} · ${MONTHS_EN[month - 1]}` : monthText}  ${year}`
            : style.lang === 'num_en' ? `${monthNumStr} · ${MONTHS_EN[month - 1]}` : monthText;
          ctx.font = mkFont(Math.round(28 * hSize), font, 600, style.headerBold, style.headerItalic);
          drawStyledText(headerStr, tx, headerY, hSpacing, style.align, style.headerUnderline);

          if (style.showDivider) {
            ctx.strokeStyle = hexToRgba(style.textColor, 0.25);
            ctx.lineWidth = Math.max(1, 1.5 * u);
            ctx.beginPath();
            ctx.moveTo(boxLeft, boxTop + headerH);
            ctx.lineTo(boxLeft + boxW, boxTop + headerH);
            ctx.stroke();
          }

          const stepX = boxW / daysInMonth;
          const dayY = boxTop + headerH + daysH * (showSubLabels ? 0.36 : 0.56);
          const stripMarkR = Math.min(stepX * 0.46, (showSubLabels ? 12 : 14) * bSize);
          for (let d = 1; d <= daysInMonth; d++) {
            const dx = boxLeft + stepX * (d - 0.5);
            const wk = isWeekendDay(year, month, d);
            const info = getDateMarkInfo(year, month, d);
            const subInfo = getSubLabel(year, month, d);
            if (!options.highQuality) {
              dayHitBoxesRef.current.push({ dateKey: info.key, day: d, x: dx, y: dayY, r: Math.max(stripMarkR * 1.15, 14 * u), isHoliday: info.isHoliday });
            }
            if (info.isMarked) {
              drawDateMarker(ctx, dx, dayY, stripMarkR, markStyle, markColor, year * 10000 + month * 100 + d);
            }
            ctx.fillStyle = info.isMarked && markStyle === 'fill'
              ? (isColorLight(markColor) ? '#141416' : '#FFFFFF')
              : style.highlightWeekend && wk
                ? style.weekendColor
                : style.textColor;
            ctx.font = mkFont(Math.round(16 * bSize), font, (wk && style.highlightWeekend) || info.isMarked ? 700 : 500, style.bodyBold, style.bodyItalic);
            drawStyledText(String(d), dx, dayY, bSpacing * 0.4, 'center', style.bodyUnderline);
            if (subInfo) {
              const ly = dayY + 15.5 * bSize;
              const lfs = Math.max(6, Math.round(7.5 * bSize));
              ctx.fillStyle = getSubLabelColor(subInfo, info.isMarked);
              ctx.font = mkFont(lfs, subLabelFont, 500, style.subLabelBold, style.subLabelItalic);
              drawStyledText(subInfo.shortText.slice(0, 2), dx, ly, 0, 'center', style.subLabelUnderline);
              if (!options.highQuality && subInfo.kind === 'holiday') {
                subLabelHitBoxesRef.current.push({ dateKey: info.key, label: subInfo.text, x: dx, y: ly, w: Math.max(stepX * 0.95, 22 * u), h: Math.max(lfs + 8 * u, 16 * u) });
              }
            }
          }
          if (style.subtitle.trim()) {
            ctx.fillStyle = hexToRgba(style.textColor, 0.65);
            ctx.font = mkFont(Math.round(16 * bSize), font, 400, style.bodyBold, style.bodyItalic);
            drawStyledText(style.subtitle.trim(), tx, boxTop + boxH - 10 * bSize, bSpacing * 0.4, style.align, style.bodyUnderline);
          }
        } else if (style.layout === 'split') {
          boxW = Math.min(width * 0.9, 760 * bSize * spreadFactor);
          const numRows = rows.length + (style.showWeekdays ? 1 : 0);
          const splitRowH = (showSubLabels ? 40 : 32) * bSize * bLH;
          boxH = Math.max(150 * hSize * hLH, numRows * splitRowH + 22 * bSize);
          boxLeft = calAnchorX - boxW / 2;
          boxTop = calAnchorY - boxH / 2;

          if (style.calBgOpacity > 0) {
            const px = 28 * u;
            const py = 22 * u;
            drawCalendarBackdrop(baseCtx, boxLeft - px, boxTop - py, boxW + px * 2, boxH + py * 2, style.calBgRadius * u, style.calBgColor, style.calBgOpacity);
          }

          const leftW = boxW * 0.3;
          const rightLeft = boxLeft + boxW * 0.36;
          const rightW = boxW * 0.64;
          const dividerX = boxLeft + leftW + 12 * u;
          const leftIntervalStart = boxLeft;
          const leftIntervalEnd = style.showDivider ? dividerX - 10 * u : rightLeft - 12 * u;
          const leftAlignX = style.align === 'right'
            ? leftIntervalEnd
            : style.align === 'center'
              ? (leftIntervalStart + leftIntervalEnd) / 2
              : leftIntervalStart;

          ctx.fillStyle = style.accentColor;
          ctx.font = mkFont(Math.round(86 * hSize), font, 700, style.headerBold, style.headerItalic);
          drawStyledText(monthNumStr, leftAlignX, calAnchorY - 14 * hSize * hLH, hSpacing, style.align, style.headerUnderline);

          ctx.fillStyle = style.textColor;
          ctx.font = mkFont(Math.round(20 * hSize), font, 600, style.headerBold, style.headerItalic);
          drawStyledText(style.lang === 'zh' ? `${month}月` : MONTHS_EN_SHORT[month - 1], leftAlignX, calAnchorY + 30 * hSize * hLH, hSpacing * 0.6, style.align, style.headerUnderline);
          if (style.showYear) {
            ctx.fillStyle = hexToRgba(style.textColor, 0.58);
            ctx.font = mkFont(Math.round(16 * hSize), font, 400, style.headerBold, style.headerItalic);
            drawStyledText(String(year), leftAlignX, calAnchorY + 52 * hSize * hLH, hSpacing * 0.4, style.align, style.headerUnderline);
          }

          if (style.showDivider) {
            ctx.strokeStyle = hexToRgba(style.textColor, 0.22);
            ctx.lineWidth = Math.max(1, 1.5 * u);
            ctx.beginPath();
            ctx.moveTo(boxLeft + leftW + 12 * u, boxTop + 12 * u);
            ctx.lineTo(boxLeft + leftW + 12 * u, boxTop + boxH - 12 * u);
            ctx.stroke();
          }

          const colW = rightW / 7;
          const rowH = splitRowH;
          let gy = boxTop + 18 * bSize;
          if (style.showWeekdays) {
            for (let c = 0; c < 7; c++) {
              const wk = isWeekendCol(c, style.weekStartsMonday);
              ctx.fillStyle = style.highlightWeekend && wk ? style.weekendColor : style.textColor;
              ctx.font = mkFont(Math.round(13 * bSize), font, 600, style.bodyBold, style.bodyItalic);
              drawStyledText(weekdayLabels[c], rightLeft + colW * (c + 0.5), gy, bSpacing * 0.4, 'center', style.bodyUnderline);
            }
            gy += rowH * 0.9;
          }
          const splitMarkR = Math.min(colW * 0.34, rowH * (showSubLabels ? 0.3 : 0.44), (showSubLabels ? 13 : 15.5) * bSize);
          rows.forEach((row) => {
            row.forEach((d, c) => {
              if (!d) return;
              const cx = rightLeft + colW * (c + 0.5);
              const numY = showSubLabels ? gy - 4 * bSize : gy;
              const wk = isWeekendCol(c, style.weekStartsMonday);
              const info = getDateMarkInfo(year, month, d);
              const subInfo = getSubLabel(year, month, d);
              if (!options.highQuality) {
                dayHitBoxesRef.current.push({ dateKey: info.key, day: d, x: cx, y: numY, r: Math.max(splitMarkR * 1.15, 16 * u), isHoliday: info.isHoliday });
              }
              if (info.isMarked) {
                drawDateMarker(ctx, cx, numY, splitMarkR, markStyle, markColor, year * 10000 + month * 100 + d);
              }
              ctx.fillStyle = info.isMarked && markStyle === 'fill'
                ? (isColorLight(markColor) ? '#141416' : '#FFFFFF')
                : style.highlightWeekend && wk
                  ? style.weekendColor
                  : style.textColor;
              ctx.font = mkFont(Math.round(17 * bSize), font, (wk && style.highlightWeekend) || info.isMarked ? 600 : 400, style.bodyBold, style.bodyItalic);
              drawStyledText(String(d), cx, numY, bSpacing * 0.4, 'center', style.bodyUnderline);
              if (subInfo) {
                const ly = gy + 11.5 * bSize;
                const lfs = Math.max(6.5, Math.round(8.5 * bSize));
                ctx.fillStyle = getSubLabelColor(subInfo, info.isMarked);
                ctx.font = mkFont(lfs, subLabelFont, 500, style.subLabelBold, style.subLabelItalic);
                drawStyledText(subInfo.shortText, cx, ly, 0, 'center', style.subLabelUnderline);
                if (!options.highQuality && subInfo.kind === 'holiday') {
                  const lw = ctx.measureText(subInfo.shortText).width;
                  subLabelHitBoxesRef.current.push({ dateKey: info.key, label: subInfo.text, x: cx, y: ly, w: Math.max(lw + 8 * u, colW * 0.72), h: Math.max(lfs + 8 * u, 16 * u) });
                }
              }
            });
            gy += rowH;
          });
        } else {
          // Editorial / Classic / Boxed / Minimal
          boxW = Math.min(width * 0.88, (style.layout === 'boxed' ? 680 : 620) * bSize * spreadFactor);
          const headerH = style.layout === 'editorial' ? 68 * hSize * hLH : 48 * hSize * hLH;
          const dividerH = style.showDivider ? 22 * u : 10 * u;
          const weekdayH = style.showWeekdays ? 28 * bSize * Math.max(0.45, bLH * 0.78) : 0;
          const rowH = (showSubLabels ? 42 : 32) * bSize * bLH;
          const subH = style.subtitle.trim() ? 30 * bSize : 0;
          boxH = headerH + dividerH + weekdayH + rows.length * rowH + subH;
          boxLeft = calAnchorX - boxW / 2;
          boxTop = calAnchorY - boxH / 2;

          if (style.calBgOpacity > 0) {
            const px = 28 * u;
            const py = 22 * u;
            drawCalendarBackdrop(baseCtx, boxLeft - px, boxTop - py, boxW + px * 2, boxH + py * 2, style.calBgRadius * u, style.calBgColor, style.calBgOpacity);
          }

          let cursorY = boxTop;
          const tx = style.align === 'left' ? boxLeft : style.align === 'right' ? boxLeft + boxW : calAnchorX;

          if (style.layout === 'editorial') {
            ctx.fillStyle = style.textColor;
            ctx.font = mkFont(Math.round(64 * hSize), font, 700, style.headerBold, style.headerItalic);
            drawStyledText(monthNumStr, boxLeft, cursorY + headerH * 0.5, hSpacing, 'left', style.headerUnderline);

            ctx.font = mkFont(Math.round(28 * hSize), font, 600, style.headerBold, style.headerItalic);
            drawStyledText(
              style.lang === 'zh' ? `${month}月` : MONTHS_EN[month - 1],
              boxLeft + boxW,
              cursorY + headerH * (style.showYear ? 0.34 : 0.5),
              hSpacing * 0.8,
              'right',
              style.headerUnderline
            );

            if (style.showYear) {
              ctx.fillStyle = hexToRgba(style.textColor, 0.58);
              ctx.font = mkFont(Math.round(18 * hSize), font, 400, style.headerBold, style.headerItalic);
              drawStyledText(String(year), boxLeft + boxW, cursorY + headerH * 0.72, hSpacing * 0.6, 'right', style.headerUnderline);
            }
            cursorY += headerH;
          } else {
            ctx.fillStyle = style.textColor;
            const titleLine = style.lang === 'num_en' ? `${monthNumStr} · ${MONTHS_EN[month - 1]}` : monthText;
            ctx.font = mkFont(Math.round(36 * hSize), font, 700, style.headerBold, style.headerItalic);
            drawStyledText(style.showYear ? `${titleLine}  ${year}` : titleLine, tx, cursorY + headerH * 0.5, hSpacing, style.align, style.headerUnderline);
            cursorY += headerH;
          }

          if (style.showDivider) {
            ctx.strokeStyle = hexToRgba(style.textColor, 0.25);
            ctx.lineWidth = Math.max(1, 1.5 * u);
            ctx.beginPath();
            ctx.moveTo(boxLeft, cursorY + 6 * u);
            ctx.lineTo(boxLeft + boxW, cursorY + 6 * u);
            ctx.stroke();
            cursorY += dividerH;
          } else {
            cursorY += dividerH;
          }

          const colW = boxW / 7;
          if (style.showWeekdays) {
            for (let c = 0; c < 7; c++) {
              const wk = isWeekendCol(c, style.weekStartsMonday);
              ctx.fillStyle = style.highlightWeekend && wk ? style.weekendColor : style.textColor;
              ctx.font = mkFont(Math.round(14 * bSize), font, 600, style.bodyBold, style.bodyItalic);
              drawStyledText(weekdayLabels[c], boxLeft + colW * (c + 0.5), cursorY + weekdayH * 0.4, bSpacing * 0.4, 'center', style.bodyUnderline);
            }
            cursorY += weekdayH;
          }

          if (style.layout === 'boxed') {
            ctx.strokeStyle = hexToRgba(style.textColor, 0.18);
            ctx.lineWidth = Math.max(1, 1.2 * u);
            const gridTop = cursorY - rowH * 0.08;
            const gridH = rows.length * rowH;
            ctx.strokeRect(boxLeft, gridTop, boxW, gridH);
            for (let c = 1; c < 7; c++) {
              ctx.beginPath(); ctx.moveTo(boxLeft + c * colW, gridTop); ctx.lineTo(boxLeft + c * colW, gridTop + gridH); ctx.stroke();
            }
            for (let r = 1; r < rows.length; r++) {
              ctx.beginPath(); ctx.moveTo(boxLeft, gridTop + r * rowH); ctx.lineTo(boxLeft + boxW, gridTop + r * rowH); ctx.stroke();
            }
          }

          const cellMarkR = Math.min(colW * 0.34, rowH * (showSubLabels ? 0.3 : 0.44), (showSubLabels ? 14.5 : 17) * bSize);
          rows.forEach((row) => {
            row.forEach((d, c) => {
              if (!d) return;
              const cx = boxLeft + colW * (c + 0.5);
              const cy = cursorY + rowH * (showSubLabels ? 0.34 : 0.42);
              const wk = isWeekendCol(c, style.weekStartsMonday);
              const info = getDateMarkInfo(year, month, d);
              const subInfo = getSubLabel(year, month, d);
              if (!options.highQuality) {
                dayHitBoxesRef.current.push({ dateKey: info.key, day: d, x: cx, y: cy, r: Math.max(cellMarkR * 1.15, 18 * u), isHoliday: info.isHoliday });
              }
              if (info.isMarked) {
                drawDateMarker(ctx, cx, cy, cellMarkR, markStyle, markColor, year * 10000 + month * 100 + d);
              }
              ctx.fillStyle = info.isMarked && markStyle === 'fill'
                ? (isColorLight(markColor) ? '#141416' : '#FFFFFF')
                : style.highlightWeekend && wk
                  ? style.weekendColor
                  : style.textColor;
              ctx.font = mkFont(Math.round(21 * bSize), font, (wk && style.highlightWeekend) || info.isMarked ? 600 : 400, style.bodyBold, style.bodyItalic);
              drawStyledText(String(d), cx, cy, bSpacing * 0.4, 'center', style.bodyUnderline);
              if (subInfo) {
                const ly = cy + 16.5 * bSize;
                const lfs = Math.max(7, Math.round(9.5 * bSize));
                ctx.fillStyle = getSubLabelColor(subInfo, info.isMarked);
                ctx.font = mkFont(lfs, subLabelFont, 500, style.subLabelBold, style.subLabelItalic);
                drawStyledText(subInfo.shortText, cx, ly, 0, 'center', style.subLabelUnderline);
                if (!options.highQuality && subInfo.kind === 'holiday') {
                  const lw = ctx.measureText(subInfo.shortText).width;
                  subLabelHitBoxesRef.current.push({ dateKey: info.key, label: subInfo.text, x: cx, y: ly, w: Math.max(lw + 8 * u, colW * 0.72), h: Math.max(lfs + 8 * u, 18 * u) });
                }
              }
            });
            cursorY += rowH;
          });

          if (style.subtitle.trim()) {
            ctx.fillStyle = hexToRgba(style.textColor, 0.65);
            ctx.font = mkFont(Math.round(16 * bSize), font, 400, style.bodyBold, style.bodyItalic);
            drawStyledText(style.subtitle.trim(), tx, cursorY + 12 * bSize, bSpacing * 0.4, style.align, style.bodyUnderline);
          }
        }
      }

      if (!options.highQuality) {
        calBoundsRef.current = boxW > 0 && boxH > 0 ? { x: boxLeft, y: boxTop, w: boxW, h: boxH } : null;
      }

      ctx.restore();
      ctx = baseCtx;

      if (textLayerCanvas && boxW > 0 && boxH > 0) {
        compositeWithOverlapContrast(baseCtx, textLayerCanvas, width, height, {
          x: boxLeft - 48 * u,
          y: boxTop - 48 * u,
          w: boxW + 96 * u,
          h: boxH + 96 * u,
        });
      }

      if (options.showGuides && activeDragLayer === 'calendar' && boxW > 0 && boxH > 0) {
        baseCtx.save();
        baseCtx.strokeStyle = 'rgba(130, 180, 255, 0.9)';
        baseCtx.lineWidth = 2.5 * u;
        baseCtx.setLineDash([10 * u, 8 * u]);
        baseCtx.strokeRect(boxLeft - 10 * u, boxTop - 10 * u, boxW + 20 * u, boxH + 20 * u);
        baseCtx.setLineDash([]);
        baseCtx.restore();
      }
      } finally {
        activeTextEffectState = null;
        ctx = baseCtx;
      }
      }

      // 7. Global Grain
      if (style.grain > 0) {
        ctx.save();
        ctx.globalAlpha = style.grain;
        const pat = ctx.createPattern(noiseCanvas, 'repeat');
        if (pat) {
          ctx.fillStyle = pat;
          ctx.fillRect(0, 0, width, height);
        }
        ctx.restore();
      }

      // 8. Card-level ASCII Effect (referenced from ascii.capypola.cn)
      const effectiveAscii: AsciiCardSettings = {
        ...DEFAULT_ASCII_CARD_SETTINGS,
        ...(style.asciiCard || {}),
      };
      if (effectiveAscii.enabled && !options.hideCalendarOnly) {
        applyAsciiCardEffect(ctx, width, height, effectiveAscii);
      }

      ctx.restore();
      })(options.styleOverride ?? style);
    },
    [style, calendarMode, defaultIsCover, noiseCanvas, activeDragLayer, images, defaultTransform]
  );

  // Smooth live preview render (numeric easing + discrete crossfade; direct canvas drags stay 1:1)
  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const discreteKey = [
      activeImage?.id ?? 'none',
      calendarMode,
      activeSide,
      activeCardIsCover ? 'cov1' : 'cov0',
      currentYear,
      currentMonth,
      currentDay,
      style.photoFit,
      style.photoFilter,
      style.cardTexture,
      style.edgeStyle,
      style.tapeStyle,
      style.tapeColor,
      style.stampStyle,
      style.stampColor,
      style.lightLeak,
      style.layout,
      style.dailyPreset,
      style.showCalendar !== false ? '1' : '0',
      style.coverShowText !== false ? 'ct1' : 'ct0',
      style.coverShowYear !== false ? 'cy1' : 'cy0',
      style.coverShowMonth ? 'cm1' : 'cm0',
      style.coverShowCustomText !== false ? 'cc1' : 'cc0',
      style.coverTitle ?? '',
      style.coverCustomText ?? '',
      style.markHolidays ? 'mh1' : 'mh0',
      style.markColor,
      style.showHolidayLabels ? 'hl1' : 'hl0',
      style.showLunarDates ? 'ld1' : 'ld0',
      style.subLabelFontFamily ?? '',
      style.headerBold === true ? 'hb1' : style.headerBold === false ? 'hb0' : 'hbd',
      style.headerItalic ? 'hi1' : 'hi0',
      style.headerUnderline ? 'hu1' : 'hu0',
      style.bodyBold === true ? 'bb1' : style.bodyBold === false ? 'bb0' : 'bbd',
      style.bodyItalic ? 'bi1' : 'bi0',
      style.bodyUnderline ? 'bu1' : 'bu0',
      style.subLabelBold === true ? 'sb1' : style.subLabelBold === false ? 'sb0' : 'sbd',
      style.subLabelItalic ? 'si1' : 'si0',
      style.subLabelUnderline ? 'su1' : 'su0',
      (style.excludedSubLabelDates || []).join(','),
      style.autoContrastOverlap ? 'ao1' : 'ao0',
      style.holidayIncludeStatutory !== false ? 'hs1' : 'hs0',
      style.holidayIncludeTraditional !== false ? 'ht1' : 'ht0',
      style.holidayIncludeInternational !== false ? 'hi1' : 'hi0',
      style.bgColor,
      style.textColor,
      style.accentColor,
      style.weekendColor,
      style.photoBorderColor,
      style.polaroidBottom ? '1' : '0',
      style.photoLayoutMode ?? 'single',
      style.collageLayout ?? '2h',
      style.asciiCard?.enabled ? 'a1' : 'a0',
      style.asciiCard?.activePreset ?? '',
      style.asciiCard?.charSet ?? '',
      style.asciiCard?.distribution ?? '',
      style.asciiCard?.invert ? '1' : '0',
      style.asciiCard?.useImageColor ? '1' : '0',
      style.asciiCard?.color ?? '',
      fontsVersion,
    ].join('|');

    const target = {
      tx: currentTransform.x,
      ty: currentTransform.y,
      scale: currentTransform.scale,
      rotation: currentTransform.rotation,
      photoRadius: style.photoRadius,
      photoBorder: style.photoBorder,
      photoShadow: style.photoShadow,
      photoShadowBlur: style.photoShadowBlur,
      photoOpacity: style.photoOpacity,
      photoOverlayOpacity: style.photoOverlayOpacity,
      textureOpacity: style.textureOpacity,
      grain: style.grain,
      vignette: style.vignette,
      calX: style.calX,
      calY: style.calY,
      headerScale: style.headerScale,
      headerLetterSpacing: style.headerLetterSpacing,
      headerLineHeight: style.headerLineHeight,
      bodyScale: style.bodyScale,
      bodyLetterSpacing: style.bodyLetterSpacing,
      bodyLineHeight: style.bodyLineHeight,
      calBgOpacity: style.calBgOpacity,
      calBgRadius: style.calBgRadius,
      textOpacity: style.textOpacity ?? 1,
      textSaturation: style.textSaturation ?? 1,
      collageGap: style.collageGap ?? 10,
    };

    const canvas = canvasRef.current;
    const dimsChanged =
      !lastPreviewDimsRef.current ||
      lastPreviewDimsRef.current.w !== previewDims.w ||
      lastPreviewDimsRef.current.h !== previewDims.h;
    lastPreviewDimsRef.current = { w: previewDims.w, h: previewDims.h };

    // Capture a snapshot of the previous frame for smooth crossfade on discrete changes (presets, filters, resets, image switch)
    if (
      !prefersReducedMotion &&
      !dimsChanged &&
      activeDragLayer === null &&
      lastDiscreteKeyRef.current !== null &&
      lastDiscreteKeyRef.current !== discreteKey &&
      canvas &&
      canvas.width > 0 &&
      canvas.height > 0
    ) {
      let snap = prevFrameCanvasRef.current;
      if (!snap) {
        snap = document.createElement('canvas');
        prevFrameCanvasRef.current = snap;
      }
      if (snap.width !== previewDims.w) snap.width = previewDims.w;
      if (snap.height !== previewDims.h) snap.height = previewDims.h;
      const sCtx = snap.getContext('2d');
      if (sCtx) {
        sCtx.clearRect(0, 0, snap.width, snap.height);
        sCtx.drawImage(canvas, 0, 0);
        crossfadeRef.current = { startMs: performance.now(), durationMs: 240 };
      }
    } else if (dimsChanged) {
      crossfadeRef.current = null;
    }
    lastDiscreteKeyRef.current = discreteKey;

    if (!animStateRef.current || prefersReducedMotion || dimsChanged) {
      animStateRef.current = { ...target };
    }

    let rafId = 0;
    let lastMs = performance.now();
    let disposed = false;

    const tick = (nowMs: number) => {
      if (disposed) return;
      const c = canvasRef.current;
      if (!c) return;
      if (c.width !== previewDims.w) c.width = previewDims.w;
      if (c.height !== previewDims.h) c.height = previewDims.h;
      const ctx = c.getContext('2d');
      if (!ctx) return;

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const anim = animStateRef.current!;

      // Fast crisp ease-out damping (~260ms settle), keeping direct canvas drags 1:1
      const factor = prefersReducedMotion ? 1 : 1 - Math.exp(-16 * dt);
      let stillMoving = false;
      (Object.keys(target) as Array<keyof typeof target>).forEach((k) => {
        const tVal = target[k];
        if (
          (activeDragLayer === 'photo' && (k === 'tx' || k === 'ty')) ||
          (activeDragLayer === 'calendar' && (k === 'calX' || k === 'calY'))
        ) {
          anim[k] = tVal;
          return;
        }
        const diff = tVal - anim[k];
        if (Math.abs(diff) > 0.001) {
          anim[k] += diff * factor;
          stillMoving = true;
        } else {
          anim[k] = tVal;
        }
      });

      const animTransform: PhotoTransform = {
        x: anim.tx,
        y: anim.ty,
        scale: anim.scale,
        rotation: anim.rotation,
      };
      const animStyle: CalendarStyleState = {
        ...style,
        photoRadius: anim.photoRadius,
        photoBorder: anim.photoBorder,
        photoShadow: anim.photoShadow,
        photoShadowBlur: anim.photoShadowBlur,
        photoOpacity: anim.photoOpacity,
        photoOverlayOpacity: anim.photoOverlayOpacity,
        textureOpacity: anim.textureOpacity,
        grain: anim.grain,
        vignette: anim.vignette,
        calX: anim.calX,
        calY: anim.calY,
        headerScale: anim.headerScale,
        headerLetterSpacing: anim.headerLetterSpacing,
        headerLineHeight: anim.headerLineHeight,
        bodyScale: anim.bodyScale,
        bodyLetterSpacing: anim.bodyLetterSpacing,
        bodyLineHeight: anim.bodyLineHeight,
        calBgOpacity: anim.calBgOpacity,
        calBgRadius: anim.calBgRadius,
        textOpacity: anim.textOpacity,
        textSaturation: anim.textSaturation,
        collageGap: anim.collageGap,
      };

      ctx.clearRect(0, 0, previewDims.w, previewDims.h);
      renderCalendarToCtx(
        ctx,
        previewDims.w,
        previewDims.h,
        activeImage,
        currentYear,
        currentMonth,
        currentDay,
        animTransform,
        { highQuality: false, showGuides: true, styleOverride: animStyle, isCoverOverride: activeCardIsCover }
      );

      // Blend fading previous frame snapshot for discrete effect / preset / reset transitions
      let fading = false;
      const cf = crossfadeRef.current;
      if (cf && prevFrameCanvasRef.current && !prefersReducedMotion) {
        const progress = Math.min(1, (nowMs - cf.startMs) / cf.durationMs);
        if (progress < 1) {
          const eased = 1 - Math.pow(1 - progress, 3);
          ctx.save();
          ctx.globalAlpha = 1 - eased;
          ctx.drawImage(prevFrameCanvasRef.current, 0, 0);
          ctx.restore();
          fading = true;
        } else {
          crossfadeRef.current = null;
        }
      }

      if (stillMoving || fading) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [previewDims, activeImage, activeSide, activeCardIsCover, calendarMode, currentYear, currentMonth, currentDay, currentTransform, renderCalendarToCtx, style, activeDragLayer, fontsVersion]);

  // --- DRAG INTERACTION ---
  const toPreviewCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * previewDims.w,
      y: ((clientY - rect.top) / rect.height) * previewDims.h,
    };
  };

  const hitTestCalendar = (px: number, py: number) => {
    const b = calBoundsRef.current;
    if (!b) return false;
    return px >= b.x - 20 && px <= b.x + b.w + 20 && py >= b.y - 20 && py <= b.y + b.h + 20;
  };

  const hitTestPhoto = (px: number, py: number) => {
    const b = photoBoundsRef.current;
    if (!b) return false;
    const rad = (-b.rotation * Math.PI) / 180;
    const dx = px - b.cx;
    const dy = py - b.cy;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    return Math.abs(rx) <= b.w / 2 && Math.abs(ry) <= b.h / 2;
  };

  const hitTestCollageCell = (px: number, py: number): number | null => {
    const b = photoBoundsRef.current;
    if (!b || collageCellBoundsRef.current.length === 0) return null;
    const rad = (-b.rotation * Math.PI) / 180;
    const dx = px - b.cx;
    const dy = py - b.cy;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    for (const cell of collageCellBoundsRef.current) {
      if (rx >= cell.x && rx <= cell.x + cell.w && ry >= cell.y && ry <= cell.y + cell.h) {
        return cell.index;
      }
    }
    return null;
  };

  const hitTestSubLabel = (px: number, py: number) => {
    for (let i = subLabelHitBoxesRef.current.length - 1; i >= 0; i--) {
      const box = subLabelHitBoxesRef.current[i];
      if (Math.abs(px - box.x) <= box.w / 2 && Math.abs(py - box.y) <= box.h / 2) {
        return box;
      }
    }
    return null;
  };

  const hitTestDay = (px: number, py: number) => {
    for (let i = dayHitBoxesRef.current.length - 1; i >= 0; i--) {
      const box = dayHitBoxesRef.current[i];
      if (Math.hypot(px - box.x, py - box.y) <= box.r) {
        return box;
      }
    }
    return null;
  };

  const toggleDateMark = (box: { dateKey: string; day: number; isHoliday: boolean }) => {
    const key = box.dateKey;
    const customList = style.customMarkedDates || [];
    const excludedList = style.excludedHolidayDates || [];

    if (style.markHolidays && box.isHoliday) {
      if (excludedList.includes(key)) {
        updateBaseStyle('excludedHolidayDates', excludedList.filter(k => k !== key));
        showToast(`已恢复标记：${key}`);
      } else {
        updateBaseStyle('excludedHolidayDates', [...excludedList, key]);
        showToast(`已取消节假日标记：${key}`);
      }
      return;
    }

    if (customList.includes(key)) {
      updateBaseStyle('customMarkedDates', customList.filter(k => k !== key));
      showToast(`已取消特殊日期：${key}`);
    } else {
      updateBaseStyle('customMarkedDates', [...customList, key]);
      showToast(`已标记特殊日期：${key}`);
    }
  };

  const startDrag = (clientX: number, clientY: number) => {
    setSubLabelMenu(null);
    const p = toPreviewCoords(clientX, clientY);
    if (!p) return;
    let chosen: 'photo' | 'calendar' = 'photo';
    if (dragTarget === 'photo') chosen = 'photo';
    else if (dragTarget === 'calendar') chosen = 'calendar';
    else if (hitTestCalendar(p.x, p.y)) chosen = 'calendar';
    else if (hitTestPhoto(p.x, p.y)) chosen = 'photo';

    let startPX = currentTransform.x;
    let startPY = currentTransform.y;
    dragPhotoIdRef.current = activeImageId;

    if (chosen === 'photo' && (style.photoLayoutMode ?? 'single') === 'collage') {
      const cellIdx = hitTestCollageCell(p.x, p.y);
      if (cellIdx !== null && images[cellIdx]) {
        const slotImg = images[cellIdx];
        dragPhotoIdRef.current = slotImg.id;
        setActiveImageId(slotImg.id);
        startPX = slotImg.transform.x;
        startPY = slotImg.transform.y;
      }
    }

    dragMovedRef.current = false;
    setActiveDragLayer(chosen);
    dragStartRef.current = {
      x: clientX,
      y: clientY,
      startPhotoX: startPX,
      startPhotoY: startPY,
      startCalX: style.calX,
      startCalY: style.calY,
    };
  };

  const moveDrag = (clientX: number, clientY: number) => {
    const wrapRect = canvasWrapRef.current?.getBoundingClientRect();
    if (wrapRect) {
      const nearCorner =
        clientX >= wrapRect.right - 220 &&
        clientX <= wrapRect.right + 16 &&
        clientY >= wrapRect.bottom - 96 &&
        clientY <= wrapRect.bottom + 16;
      if (nearCorner !== isNearCornerActions) setIsNearCornerActions(nearCorner);
    }
    if (!activeDragLayer) {
      const p = toPreviewCoords(clientX, clientY);
      const subHit = p ? hitTestSubLabel(p.x, p.y) : null;
      const hit = p && !subHit ? hitTestDay(p.x, p.y) : null;
      const nextKey = subHit ? subHit.dateKey : hit ? hit.dateKey : null;
      if (nextKey !== hoveredDay) setHoveredDay(nextKey);
      let nextClickablePhoto = false;
      if (p && !hit && !subHit) {
        if ((style.photoLayoutMode ?? 'single') === 'collage') {
          const cellIdx = hitTestCollageCell(p.x, p.y);
          nextClickablePhoto = cellIdx !== null && !images[cellIdx];
        } else if (images.length === 0) {
          nextClickablePhoto = hitTestPhoto(p.x, p.y);
        }
      }
      if (nextClickablePhoto !== hoveredPhoto) setHoveredPhoto(nextClickablePhoto);
      return;
    }
    const dist = Math.hypot(clientX - dragStartRef.current.x, clientY - dragStartRef.current.y);
    if (!dragMovedRef.current && dist < 5) return;
    dragMovedRef.current = true;

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const dxPct = ((clientX - dragStartRef.current.x) / rect.width) * 100;
    const dyPct = ((clientY - dragStartRef.current.y) / rect.height) * 100;

    if (activeDragLayer === 'photo') {
      const nx = Math.max(-80, Math.min(80, dragStartRef.current.startPhotoX + dxPct));
      const ny = Math.max(-80, Math.min(80, dragStartRef.current.startPhotoY + dyPct));
      if ((style.photoLayoutMode ?? 'single') === 'collage' && dragPhotoIdRef.current) {
        const targetId = dragPhotoIdRef.current;
        setImages(prev => prev.map(item =>
          item.id === targetId ? { ...item, transform: { ...item.transform, x: nx, y: ny } } : item
        ));
      } else {
        updateCurrentTransform({ x: nx, y: ny });
      }
    } else {
      setBaseStyle(prev => ({
        ...prev,
        calX: Math.max(5, Math.min(95, dragStartRef.current.startCalX + dxPct)),
        calY: Math.max(5, Math.min(95, dragStartRef.current.startCalY + dyPct)),
      }));
    }
  };

  const endDrag = (clientX?: number, clientY?: number) => {
    const wasClick = activeDragLayer !== null && !dragMovedRef.current;
    setActiveDragLayer(null);
    if (wasClick && typeof clientX === 'number' && typeof clientY === 'number') {
      const p = toPreviewCoords(clientX, clientY);
      if (p) {
        const subHit = hitTestSubLabel(p.x, p.y);
        if (subHit) {
          setSubLabelMenu({
            dateKey: subHit.dateKey,
            label: subHit.label,
            pctX: Math.max(12, Math.min(88, (subHit.x / Math.max(1, previewDims.w)) * 100)),
            pctY: Math.max(10, Math.min(88, (subHit.y / Math.max(1, previewDims.h)) * 100)),
          });
          return;
        }
        const hit = hitTestDay(p.x, p.y);
        if (hit) {
          toggleDateMark(hit);
          return;
        }
        if ((style.photoLayoutMode ?? 'single') === 'collage') {
          const cellIdx = hitTestCollageCell(p.x, p.y);
          if (cellIdx !== null) {
            if (images[cellIdx]) {
              setActiveImageId(images[cellIdx].id);
            } else {
              fileInputRef.current?.click();
            }
            return;
          }
        } else if (images.length === 0 && hitTestPhoto(p.x, p.y)) {
          fileInputRef.current?.click();
        }
      }
    }
  };

  // Restrict wheel photo zoom strictly to 'photo' (调整图片) mode; disable photo wheel zoom in 'auto' (智能拖动) mode
  const handleCanvasWheel = (e: React.WheelEvent) => {
    if (dragTarget === 'photo') {
      e.preventDefault();
      const delta = -e.deltaY * 0.0008;
      updateCurrentTransform({ scale: Math.max(0.15, Math.min(2.5, Number((currentTransform.scale + delta).toFixed(2)))) });
    } else if (dragTarget === 'calendar') {
      e.preventDefault();
      const delta = -e.deltaY * 0.0008;
      setBaseStyle(prev => ({
        ...prev,
        headerScale: Math.max(0.5, Math.min(2.0, Number((prev.headerScale + delta).toFixed(2)))),
        bodyScale: Math.max(0.5, Math.min(2.0, Number((prev.bodyScale + delta).toFixed(2)))),
      }));
    }
  };

  // --- EXPORT & VAULT HELPERS ---
  const getCardSlotStyle = (
    item: CalendarImageItem | null,
    fallbackCover: boolean,
    y: number,
    m: number,
    d: number
  ): CalendarStyleState => {
    const isCov = calendarMode === 'monthly' && (item ? Boolean(item.isCover) : fallbackCover);
    const slotKey = `${calendarMode}:${isCov ? 'cover' : formatDateKey(calendarMode, y, m, d)}`;
    return resolveCardStyle(sideStyle, item, slotStyles, slotKey);
  };

  const renderCardBlob = async (
    targetImg: CalendarImageItem | null,
    year: number,
    month: number,
    day: number,
    transform: PhotoTransform,
    overrideFormat?: 'image/jpeg' | 'image/png',
    styleOverride?: CalendarStyleState,
    isCoverOverride?: boolean
  ): Promise<{ blob: Blob; thumbDataUrl: string } | null> => {
    const canvas = document.createElement('canvas');
    canvas.width = canvasSize.w;
    canvas.height = canvasSize.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    renderCalendarToCtx(ctx, canvasSize.w, canvasSize.h, targetImg, year, month, day, transform, {
      highQuality: true,
      showGuides: false,
      styleOverride,
      isCoverOverride,
    });

    // Generate compact thumbnail for vault grid
    const thumbW = 280;
    const thumbH = Math.round((thumbW * canvasSize.h) / canvasSize.w);
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const tCtx = thumbCanvas.getContext('2d');
    if (tCtx) {
      tCtx.drawImage(canvas, 0, 0, thumbW, thumbH);
    }
    const thumbDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);

    const mime: 'image/jpeg' | 'image/png' =
      overrideFormat ?? (exportFormat === 'image/jpeg' ? 'image/jpeg' : 'image/png');
    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, mime, mime === 'image/jpeg' ? 0.95 : undefined)
    );
    if (!blob) return null;
    return { blob, thumbDataUrl };
  };

  const sideSuffix = activeSide === 'back' ? '-背面' : '';

  const blobFromImageSource = async (
    url: string,
    fallbackImg?: HTMLImageElement,
    mimeType = 'image/jpeg'
  ): Promise<Blob | null> => {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.blob();
    } catch {
      // fallback below
    }
    if (!fallbackImg) return null;
    const w = fallbackImg.naturalWidth || fallbackImg.width || 1;
    const h = fallbackImg.naturalHeight || fallbackImg.height || 1;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cx = c.getContext('2d');
    if (!cx) return null;
    cx.drawImage(fallbackImg, 0, 0, w, h);
    const outMime = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
    return new Promise<Blob | null>((resolve) =>
      c.toBlob(resolve, outMime, outMime === 'image/jpeg' ? 0.95 : undefined)
    );
  };

  const serializePhotoForVault = async (
    imgItem: CalendarImageItem
  ): Promise<VaultEditablePhoto | undefined> => {
    const origBlob = await blobFromImageSource(imgItem.origSrc, imgItem.img, imgItem.mimeType);
    if (!origBlob) return undefined;
    let croppedBlob: Blob | undefined;
    if (imgItem.cropRect && imgItem.src && imgItem.src !== imgItem.origSrc) {
      const fetched = await blobFromImageSource(imgItem.src, imgItem.img, imgItem.mimeType);
      if (fetched) croppedBlob = fetched;
    }
    return {
      id: imgItem.id,
      name: imgItem.name,
      origBlob,
      croppedBlob,
      cropRect: imgItem.cropRect ?? null,
      origWidth: imgItem.origWidth,
      origHeight: imgItem.origHeight,
      width: imgItem.width,
      height: imgItem.height,
      mimeType: imgItem.mimeType,
      transform: { ...imgItem.transform },
    };
  };

  const buildEditableCardPayload = async (
    targetImg: CalendarImageItem | null,
    year: number,
    month: number,
    day: number,
    isCoverFlag: boolean,
    transform: PhotoTransform,
    cardStyle: CalendarStyleState
  ): Promise<VaultEditableCardData> => {
    const isCollage = (cardStyle.photoLayoutMode ?? 'single') === 'collage';
    let photo: VaultEditablePhoto | undefined;
    let collagePhotos: VaultEditablePhoto[] | undefined;

    if (isCollage) {
      const slotCount = COLLAGE_LAYOUTS.find(c => c.value === (cardStyle.collageLayout ?? '2h'))?.slots ?? 2;
      const serialized = await Promise.all(images.slice(0, slotCount).map(serializePhotoForVault));
      const valid = serialized.filter((p): p is VaultEditablePhoto => Boolean(p));
      if (valid.length > 0) collagePhotos = valid;
    } else if (targetImg) {
      photo = await serializePhotoForVault(targetImg);
    }

    return {
      side: activeSide,
      kind: calendarMode,
      year,
      month,
      day,
      isCover: isCoverFlag,
      sizePresetId,
      monthlySize: { ...monthlySize },
      customRatioW,
      customRatioH,
      isCustomSize,
      style: cloneCalendarStyle(cardStyle),
      defaultTransform: { ...transform },
      photo,
      collagePhotos,
    };
  };

  const handleSaveCurrentToVault = async () => {
    setIsProcessing(true);
    setExportProgress('缓存中...');
    try {
      const saveMime: 'image/jpeg' | 'image/png' =
        exportFormat === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      const cardStyle = getCardSlotStyle(activeImage, activeCardIsCover, currentYear, currentMonth, currentDay);
      const rendered = await renderCardBlob(
        activeImage,
        currentYear,
        currentMonth,
        currentDay,
        currentTransform,
        saveMime,
        cardStyle,
        activeCardIsCover
      );
      if (rendered) {
        const ext = saveMime === 'image/png' ? 'png' : 'jpg';
        const dateKey = `${formatDateKey(calendarMode, currentYear, currentMonth, currentDay, activeCardIsCover)}${sideSuffix}`;
        const editable = await buildEditableCardPayload(
          activeImage,
          currentYear,
          currentMonth,
          currentDay,
          activeCardIsCover,
          currentTransform,
          cardStyle
        );
        const item: VaultItem = {
          id: `${calendarMode}_${dateKey}`,
          kind: calendarMode,
          side: activeSide,
          year: currentYear,
          month: activeCardIsCover ? 0 : currentMonth,
          day: calendarMode === 'daily' ? currentDay : undefined,
          isCover: activeCardIsCover || undefined,
          dateKey,
          ext,
          width: canvasSize.w,
          height: canvasSize.h,
          createdAt: Date.now(),
          blob: rendered.blob,
          thumbDataUrl: rendered.thumbDataUrl,
          editable,
        };
        await saveVaultItem(item);
        const refreshed = await getAllVaultItems();
        setVaultItems(refreshed);
        showToast(`已存入${calendarMode === 'daily' ? '日历' : '月历'}仓库：${dateKey}`);
      }
    } finally {
      setIsProcessing(false);
      setExportProgress('');
    }
  };

  const handleBatchSaveToVault = async () => {
    if (images.length === 0) return;
    setIsProcessing(true);
    try {
      const saveMime: 'image/jpeg' | 'image/png' =
        exportFormat === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      const ext = saveMime === 'image/png' ? 'png' : 'jpg';
      for (let i = 0; i < images.length; i++) {
        const imgItem = images[i];
        const isCov = calendarMode === 'monthly' && Boolean(imgItem.isCover);
        const cardStyle = getCardSlotStyle(imgItem, isCov, imgItem.year, imgItem.month, imgItem.day);
        setExportProgress(`存入 ${i + 1}/${images.length}`);
        const rendered = await renderCardBlob(
          imgItem,
          imgItem.year,
          imgItem.month,
          imgItem.day,
          imgItem.transform,
          saveMime,
          cardStyle,
          isCov
        );
        if (rendered) {
          const dateKey = `${formatDateKey(calendarMode, imgItem.year, imgItem.month, imgItem.day, isCov)}${sideSuffix}`;
          const editable = await buildEditableCardPayload(
            imgItem,
            imgItem.year,
            imgItem.month,
            imgItem.day,
            isCov,
            imgItem.transform,
            cardStyle
          );
          await saveVaultItem({
            id: `${calendarMode}_${dateKey}`,
            kind: calendarMode,
            side: activeSide,
            year: imgItem.year,
            month: isCov ? 0 : imgItem.month,
            day: calendarMode === 'daily' ? imgItem.day : undefined,
            isCover: isCov || undefined,
            dateKey,
            ext,
            width: canvasSize.w,
            height: canvasSize.h,
            createdAt: Date.now() + i,
            blob: rendered.blob,
            thumbDataUrl: rendered.thumbDataUrl,
            editable,
          });
        }
      }
      const refreshed = await getAllVaultItems();
      setVaultItems(refreshed);
      showToast(`已批量存入 ${images.length} 张${activeSide === 'back' ? '背面' : '正面'}到${calendarMode === 'daily' ? '日历' : '月历'}仓库`);
    } finally {
      setIsProcessing(false);
      setExportProgress('');
    }
  };

  const handleDownloadCurrent = async () => {
    setIsProcessing(true);
    setExportProgress('生成中...');
    try {
      const dateKey = `${formatDateKey(calendarMode, currentYear, currentMonth, currentDay, activeCardIsCover)}${sideSuffix}`;
      const cardStyle = getCardSlotStyle(activeImage, activeCardIsCover, currentYear, currentMonth, currentDay);
      const rendered = await renderCardBlob(
        activeImage,
        currentYear,
        currentMonth,
        currentDay,
        currentTransform,
        undefined,
        cardStyle,
        activeCardIsCover
      );
      if (rendered) {
        const ext = exportFormat === 'image/png' ? 'png' : 'jpg';
        const url = URL.createObjectURL(rendered.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${dateKey}.${ext}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }
    } finally {
      setIsProcessing(false);
      setExportProgress('');
    }
  };

  const handleBatchExport = async () => {
    if (images.length === 0) return;
    if (!window.JSZip) {
      await handleDownloadCurrent();
      return;
    }
    setIsProcessing(true);
    try {
      const zip = new window.JSZip();
      const ext = exportFormat === 'image/png' ? 'png' : 'jpg';
      const sorted = [...images].sort((a, b) => {
        const ca = calendarMode === 'monthly' && a.isCover ? 1 : 0;
        const cb = calendarMode === 'monthly' && b.isCover ? 1 : 0;
        if (ca !== cb) return cb - ca;
        if (a.year !== b.year) return a.year - b.year;
        if (a.month !== b.month) return a.month - b.month;
        return a.day - b.day;
      });
      const usedNames = new Map<string, number>();

      for (let i = 0; i < sorted.length; i++) {
        const item = sorted[i];
        const isCov = calendarMode === 'monthly' && Boolean(item.isCover);
        const cardStyle = getCardSlotStyle(item, isCov, item.year, item.month, item.day);
        setExportProgress(`${i + 1}/${sorted.length}`);
        const rendered = await renderCardBlob(
          item,
          item.year,
          item.month,
          item.day,
          item.transform,
          undefined,
          cardStyle,
          isCov
        );
        if (rendered) {
          const baseKey = `${formatDateKey(calendarMode, item.year, item.month, item.day, isCov)}${sideSuffix}`;
          const count = (usedNames.get(baseKey) || 0) + 1;
          usedNames.set(baseKey, count);
          const filename = count > 1 ? `${baseKey}_${count}.${ext}` : `${baseKey}.${ext}`;
          zip.file(filename, rendered.blob);
        }
      }
      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${calendarMode === 'daily' ? '日历' : '月历'}${sideSuffix}_${formatDateKey('daily', now.getFullYear(), now.getMonth() + 1, now.getDate())}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setIsProcessing(false);
      setExportProgress('');
    }
  };

  const handleExportVaultZip = async (kind: VaultKind) => {
    const items = sortVaultItems(kind === 'daily' ? dailyVaultItems : monthlyVaultItems);
    if (items.length === 0) return;
    if (!window.JSZip) {
      showToast('ZIP 库未加载完成');
      return;
    }
    setIsProcessing(true);
    setExportProgress('打包中...');
    try {
      const zip = new window.JSZip();
      const padLen = Math.max(2, String(items.length).length);
      items.forEach((item, idx) => {
        const seq = String(idx + 1).padStart(padLen, '0');
        zip.file(`${seq}_${item.dateKey}.${item.ext}`, item.blob);
      });
      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${kind === 'daily' ? '日历仓库' : '月历仓库'}_${formatDateKey('daily', now.getFullYear(), now.getMonth() + 1, now.getDate())}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(`已按当前排序导出 ${items.length} 张卡片为 ZIP`);
    } finally {
      setIsProcessing(false);
      setExportProgress('');
    }
  };

  const handleExportVaultPdf = async (kind: VaultKind, onlySelected = false) => {
    const orderedSource = sortVaultItems(kind === 'daily' ? dailyVaultItems : monthlyVaultItems);
    const items = onlySelected
      ? orderedSource.filter((item) => vaultSelectedIds.includes(item.id))
      : orderedSource;
    if (items.length === 0) {
      showToast(onlySelected ? '请先勾选要合并导出的卡片' : '当前仓库暂无卡片');
      return;
    }
    setIsProcessing(true);
    setExportProgress('合成 PDF...');
    try {
      const pages: LosslessPdfPage[] = items.map((item) => ({
        blob: item.blob,
        ext: item.ext === 'png' ? 'png' : 'jpg',
        width: item.width,
        height: item.height,
        title: item.dateKey,
      }));
      const presetLabel = PDF_DPI_PRESETS.find((p) => p.value === pdfDpiPreset)?.label || '无损导出';
      const dpiTag = pdfDpiPreset === 'lossless' ? '无损' : `${pdfDpiPreset}dpi`;
      const baseName = kind === 'daily' ? '日历仓库' : '月历仓库';
      const suffix = onlySelected ? `合并_${items.length}页` : '完整版';
      const filename = `${baseName}_${suffix}_${dpiTag}_${formatDateKey('daily', now.getFullYear(), now.getMonth() + 1, now.getDate())}.pdf`;
      await downloadLosslessPdf(pages, filename, pdfDpiPreset);
      showToast(`已按当前排序导出 ${items.length} 页 PDF（${presetLabel}）`);
    } catch {
      showToast('PDF 合成失败，请重试');
    } finally {
      setIsProcessing(false);
      setExportProgress('');
    }
  };

  const restorePhotoFromVault = async (
    vp: VaultEditablePhoto,
    targetYear: number,
    targetMonth: number,
    targetDay: number,
    targetIsCover: boolean,
    customStyle?: Partial<CalendarStyleState>
  ): Promise<CalendarImageItem | null> => {
    if (!vp.origBlob) return null;
    const origSrc = URL.createObjectURL(vp.origBlob);
    allocatedBlobUrlsRef.current.add(origSrc);
    const origImg = await loadHtmlImage(origSrc);
    if (!origImg) {
      safeRevokeUrl(origSrc);
      allocatedBlobUrlsRef.current.delete(origSrc);
      return null;
    }

    let activeSrc = origSrc;
    let activeImg = origImg;
    if (vp.croppedBlob && vp.cropRect) {
      const cSrc = URL.createObjectURL(vp.croppedBlob);
      allocatedBlobUrlsRef.current.add(cSrc);
      const cImg = await loadHtmlImage(cSrc);
      if (cImg) {
        activeSrc = cSrc;
        activeImg = cImg;
      } else {
        safeRevokeUrl(cSrc);
        allocatedBlobUrlsRef.current.delete(cSrc);
      }
    }

    const { thumbSrc, previewSrc, previewImg } = await buildThumbAndPreview(activeImg, activeSrc);
    if (previewSrc.startsWith('blob:')) {
      allocatedBlobUrlsRef.current.add(previewSrc);
    }

    return {
      id: vp.id || `vault-edit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: vp.name || 'vault-card.png',
      src: activeSrc,
      origSrc,
      origWidth: vp.origWidth || origImg.naturalWidth,
      origHeight: vp.origHeight || origImg.naturalHeight,
      thumbSrc,
      previewSrc,
      previewImg,
      img: activeImg,
      width: vp.width || activeImg.naturalWidth,
      height: vp.height || activeImg.naturalHeight,
      mimeType: vp.mimeType || 'image/jpeg',
      cropRect: vp.cropRect ?? null,
      year: targetYear,
      month: targetMonth,
      day: targetDay,
      isCover: targetIsCover,
      customStyle,
      transform: { ...vp.transform },
    };
  };

  const getVaultItemOriginalName = (item: VaultItem): string => {
    const ed = item.editable;
    return ed?.photo?.name || ed?.collagePhotos?.[0]?.name || item.dateKey || '';
  };

  const compareVaultItemsForEdit = (a: VaultItem, b: VaultItem): number => {
    if (a.year !== b.year) return a.year - b.year;
    const aIsCover = Boolean(a.isCover || a.editable?.isCover || a.month === 0);
    const bIsCover = Boolean(b.isCover || b.editable?.isCover || b.month === 0);
    const aMonth = aIsCover ? 0 : Math.max(1, a.editable?.month ?? a.month);
    const bMonth = bIsCover ? 0 : Math.max(1, b.editable?.month ?? b.month);
    if (aMonth !== bMonth) return aMonth - bMonth;
    const aDay = a.editable?.day ?? a.day ?? 0;
    const bDay = b.editable?.day ?? b.day ?? 0;
    if (aDay !== bDay) return aDay - bDay;
    const nameCmp = getVaultItemOriginalName(a).localeCompare(getVaultItemOriginalName(b), 'zh-CN', {
      numeric: true,
      sensitivity: 'base',
    });
    if (nameCmp !== 0) return nameCmp;
    const sa = getVaultItemSide(a) === 'back' ? 1 : 0;
    const sb = getVaultItemSide(b) === 'back' ? 1 : 0;
    if (sa !== sb) return sa - sb;
    return a.createdAt - b.createdAt;
  };

  const compareCalendarImagesForQueue = (a: CalendarImageItem, b: CalendarImageItem): number => {
    if (a.year !== b.year) return a.year - b.year;
    const ma = a.isCover ? 0 : a.month;
    const mb = b.isCover ? 0 : b.month;
    if (ma !== mb) return ma - mb;
    if (a.day !== b.day) return a.day - b.day;
    return (a.name || '').localeCompare(b.name || '', 'zh-CN', {
      numeric: true,
      sensitivity: 'base',
    });
  };

  const restoreLegacyVaultItem = async (
    item: VaultItem,
    targetYear: number,
    targetMonth: number,
    targetDay: number,
    targetIsCover: boolean
  ): Promise<CalendarImageItem | null> => {
    const origSrc = URL.createObjectURL(item.blob);
    allocatedBlobUrlsRef.current.add(origSrc);
    const fullImg = await loadHtmlImage(origSrc);
    if (!fullImg) {
      safeRevokeUrl(origSrc);
      allocatedBlobUrlsRef.current.delete(origSrc);
      return null;
    }
    const { thumbSrc, previewSrc, previewImg } = await buildThumbAndPreview(fullImg, origSrc);
    if (previewSrc.startsWith('blob:')) allocatedBlobUrlsRef.current.add(previewSrc);

    return {
      id: `vault-legacy-${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${item.dateKey}.${item.ext}`,
      src: origSrc,
      origSrc,
      origWidth: fullImg.naturalWidth,
      origHeight: fullImg.naturalHeight,
      thumbSrc,
      previewSrc,
      previewImg,
      img: fullImg,
      width: fullImg.naturalWidth,
      height: fullImg.naturalHeight,
      mimeType: item.ext === 'png' ? 'image/png' : 'image/jpeg',
      cropRect: null,
      year: targetYear,
      month: targetMonth,
      day: targetDay,
      isCover: targetIsCover,
      customStyle: { showCalendar: false },
      transform: { x: 0, y: 0, scale: 1, rotation: 0 },
    };
  };

  const handleEditVaultCards = async (rawItems: VaultItem[]) => {
    if (rawItems.length === 0) return;

    const sortedItems = [...rawItems].sort(compareVaultItemsForEdit);
    const targetKind: VaultKind = sortedItems[0].kind;
    const isBatchEdit = sortedItems.length > 1;
    const firstEd = sortedItems.find(it => it.editable)?.editable;

    setCalendarMode(targetKind);
    setVaultTab(targetKind);

    if (targetKind === 'monthly' && firstEd) {
      if (firstEd.sizePresetId) setSizePresetId(firstEd.sizePresetId);
      if (firstEd.monthlySize) setMonthlySize({ ...firstEd.monthlySize });
      if (typeof firstEd.customRatioW === 'number') setCustomRatioW(firstEd.customRatioW);
      if (typeof firstEd.customRatioH === 'number') setCustomRatioH(firstEd.customRatioH);
      if (typeof firstEd.isCustomSize === 'boolean') setIsCustomSize(firstEd.isCustomSize);
    }

    const frontItems = sortedItems.filter(it => (it.editable?.side ?? getVaultItemSide(it)) === 'front');
    const backItems = sortedItems.filter(it => (it.editable?.side ?? getVaultItemSide(it)) === 'back');
    const primarySide: CardSide = frontItems.length > 0 ? 'front' : 'back';
    setActiveSide(primarySide);

    let restoredTotal = 0;

    const restoreSideItems = async (side: CardSide, sideItems: VaultItem[]) => {
      if (sideItems.length === 0) return;

      const setTargetStyle = side === 'front' ? setFrontStyle : setBackStyle;
      const setTargetSlotStyles = side === 'front' ? setFrontSlotStyles : setBackSlotStyles;
      const setTargetImages = side === 'front' ? setFrontImages : setBackImages;
      const setTargetActiveId = side === 'front' ? setFrontActiveImageId : setBackActiveImageId;
      const setTargetDefaultTransform = side === 'front' ? setFrontDefaultTransform : setBackDefaultTransform;
      const setTargetDefaultIsCover = side === 'front' ? setFrontDefaultIsCover : setBackDefaultIsCover;

      const sideFirstEd = sideItems.find(it => it.editable)?.editable;
      if (sideFirstEd) {
        const { sidePatch } = splitPerCardAndSideStyle(cloneCalendarStyle(sideFirstEd.style as CalendarStyleState));
        setTargetStyle(prev => ({ ...prev, ...sidePatch }));
        setTargetDefaultTransform({ ...sideFirstEd.defaultTransform });
      }

      const restoredQueue: CalendarImageItem[] = [];
      const slotUpdates: Record<string, Partial<CalendarStyleState>> = {};
      const usedIds = new Set<string>();
      let restoredSingleCollage = false;

      for (const item of sideItems) {
        const ed = item.editable;
        const targetYear = ed?.year ?? item.year;
        const targetIsCover = targetKind === 'monthly' ? Boolean(ed ? ed.isCover : item.isCover) : false;
        const rawMonth = ed ? ed.month : (targetIsCover ? 1 : item.month);
        const targetMonth = Math.max(1, rawMonth || 1);
        const targetDay = ed?.day ?? item.day ?? 1;

        if (ed) {
          const fullStyle = cloneCalendarStyle(ed.style as CalendarStyleState);
          const { perCardPatch } = splitPerCardAndSideStyle(fullStyle);
          const slotKey = `${targetKind}:${targetIsCover ? 'cover' : formatDateKey(targetKind, targetYear, targetMonth, targetDay)}`;
          slotUpdates[slotKey] = perCardPatch;

          if (!isBatchEdit && sideItems.length === 1 && ed.collagePhotos && ed.collagePhotos.length > 0) {
            const collageList = (
              await Promise.all(
                ed.collagePhotos.map((vp, idx) =>
                  restorePhotoFromVault(
                    vp,
                    targetYear,
                    targetMonth,
                    targetDay,
                    targetIsCover,
                    idx === 0 ? perCardPatch : undefined
                  )
                )
              )
            ).filter((it): it is CalendarImageItem => it !== null);
            if (collageList.length > 0) {
              restoredSingleCollage = true;
              restoredQueue.push(...collageList);
              restoredTotal += 1;
            }
          } else {
            const primaryPhoto = ed.photo || ed.collagePhotos?.[0];
            if (primaryPhoto) {
              const restored = await restorePhotoFromVault(
                primaryPhoto,
                targetYear,
                targetMonth,
                targetDay,
                targetIsCover,
                perCardPatch
              );
              if (restored) {
                let uniqueId = restored.id;
                while (usedIds.has(uniqueId)) {
                  uniqueId = `${restored.id}-${restoredQueue.length}-${Math.random().toString(36).slice(2, 5)}`;
                }
                usedIds.add(uniqueId);
                restoredQueue.push({ ...restored, id: uniqueId });
                restoredTotal += 1;
              }
            } else {
              restoredTotal += 1;
            }
          }
        } else {
          const legacyItem = await restoreLegacyVaultItem(
            item,
            targetYear,
            targetMonth,
            targetDay,
            targetIsCover
          );
          if (legacyItem) {
            restoredQueue.push(legacyItem);
            restoredTotal += 1;
          }
        }
      }

      if (Object.keys(slotUpdates).length > 0) {
        setTargetSlotStyles(prev => ({ ...prev, ...slotUpdates }));
      }

      const firstItem = sideItems[0];
      const firstEdItem = firstItem.editable;
      const firstYear = firstEdItem?.year ?? firstItem.year;
      const firstIsCover = targetKind === 'monthly' ? Boolean(firstEdItem ? firstEdItem.isCover : firstItem.isCover) : false;
      const firstMonth = Math.max(1, (firstEdItem ? firstEdItem.month : (firstIsCover ? 1 : firstItem.month)) || 1);
      const firstDay = firstEdItem?.day ?? firstItem.day ?? 1;

      if (side === primarySide) {
        setDefaultYear(firstYear);
        setDefaultMonth(firstMonth);
        setDefaultDay(firstDay);
      }
      setTargetDefaultIsCover(targetKind === 'monthly' && firstIsCover);

      if (isBatchEdit) {
        setTargetImages(restoredQueue);
        setTargetActiveId(restoredQueue[0]?.id ?? null);
      } else if (restoredSingleCollage && restoredQueue.length > 0) {
        setTargetImages(restoredQueue);
        setTargetActiveId(restoredQueue[0].id);
      } else if (restoredQueue.length > 0) {
        const single = restoredQueue[0];
        const isSameSlot = (it: CalendarImageItem) =>
          targetKind === 'monthly' && single.isCover
            ? Boolean(it.isCover)
            : !it.isCover &&
              it.year === single.year &&
              it.month === single.month &&
              (targetKind === 'daily' ? it.day === single.day : true);

        setTargetImages(prev => {
          const byIdIdx = prev.findIndex(it => it.id === single.id);
          let next: CalendarImageItem[];
          if (byIdIdx >= 0) {
            next = [...prev];
            next[byIdIdx] = single;
          } else {
            const slotIdx = prev.findIndex(isSameSlot);
            if (slotIdx >= 0) {
              next = [...prev];
              next[slotIdx] = single;
            } else if (targetKind === 'monthly' && prev.length >= 13) {
              next = [...prev.slice(0, 12), single];
            } else {
              next = [...prev, single];
            }
          }
          return [...next].sort(compareCalendarImagesForQueue);
        });
        setTargetActiveId(single.id);
      } else {
        setTargetActiveId(null);
      }
    };

    await restoreSideItems('front', frontItems);
    await restoreSideItems('back', backItems);

    if (restoredTotal === 0) {
      showToast('无法加载选中的仓库图片');
      return;
    }

    setIsVaultOpen(false);
    if (sortedItems.length === 1) {
      const only = sortedItems[0];
      showToast(only.editable ? `已载入 ${only.dateKey}，可继续编辑` : `已将旧版缓存 ${only.dateKey} 载入编辑器`);
    } else {
      showToast(`已按日期与命名顺序载入 ${sortedItems.length} 张卡片继续编辑`);
    }
  };

  const handleEditVaultCard = (item: VaultItem) => handleEditVaultCards([item]);


  const applyVaultLiveReorder = useCallback((kind: VaultKind, fromId: string, toId: string) => {
    if (fromId === toId) return;
    setVaultItems(prev => {
      const currentOrdered = sortVaultItems(prev.filter(v => v.kind === kind));
      const fromIdx = currentOrdered.findIndex(v => v.id === fromId);
      const toIdx = currentOrdered.findIndex(v => v.id === toId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;

      const reordered = [...currentOrdered];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      const orderMap = new Map(reordered.map((it, idx) => [it.id, idx]));

      return sortVaultItems(
        prev.map(it =>
          it.kind === kind && orderMap.has(it.id)
            ? { ...it, sortOrder: orderMap.get(it.id) }
            : it
        )
      );
    });
  }, []);

  const syncVaultDragVisualOffset = useCallback(() => {
    const session = vaultDragSessionRef.current;
    if (!session || !session.active) return;
    const el = vaultCardElsRef.current.get(session.id);
    const gridEl = vaultGridRef.current;
    if (!el || !gridEl) return;
    const gridRect = gridEl.getBoundingClientRect();
    vaultDragX.set(session.curClientX - session.grabOffsetX - (gridRect.left + el.offsetLeft));
    vaultDragY.set(session.curClientY - session.grabOffsetY - (gridRect.top + el.offsetTop));
  }, [vaultDragX, vaultDragY]);

  useLayoutEffect(() => {
    syncVaultDragVisualOffset();
  }, [vaultItems, vaultTab, syncVaultDragVisualOffset]);

  useEffect(() => {
    if (isVaultOpen) {
      preloadPdfLib();
    } else {
      vaultDragSessionRef.current = null;
      setVaultDragId(null);
      setVaultSettlingId(null);
      vaultDragX.set(0);
      vaultDragY.set(0);
    }
  }, [isVaultOpen, vaultDragX, vaultDragY]);

  const handleVaultCardPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    itemId: string,
    kind: VaultKind
  ) => {
    if (e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button')) return;
    if (e.pointerType === 'touch' && !targetEl?.closest('[data-vault-grip]')) return;

    const cardEl = vaultCardElsRef.current.get(itemId);
    const gridEl = vaultGridRef.current;
    if (!cardEl || !gridEl) return;

    vaultDragX.stop();
    vaultDragY.stop();
    vaultDragX.set(0);
    vaultDragY.set(0);
    setVaultSettlingId(null);

    const gridRect = gridEl.getBoundingClientRect();
    const homeLeft = gridRect.left + cardEl.offsetLeft;
    const homeTop = gridRect.top + cardEl.offsetTop;

    vaultDragSessionRef.current = {
      id: itemId,
      kind,
      startClientX: e.clientX,
      startClientY: e.clientY,
      curClientX: e.clientX,
      curClientY: e.clientY,
      grabOffsetX: e.clientX - homeLeft,
      grabOffsetY: e.clientY - homeTop,
      cardW: cardEl.offsetWidth,
      cardH: cardEl.offsetHeight,
      active: false,
      didReorder: false,
    };

    const onPointerMove = (ev: PointerEvent) => {
      const session = vaultDragSessionRef.current;
      if (!session) return;
      session.curClientX = ev.clientX;
      session.curClientY = ev.clientY;

      if (!session.active) {
        const dist = Math.hypot(ev.clientX - session.startClientX, ev.clientY - session.startClientY);
        if (dist < 5) return;
        session.active = true;
        vaultDragHappenedRef.current = true;
        setVaultDragId(session.id);
        window.getSelection()?.removeAllRanges();
      }

      // Gentle auto-scroll when dragging near top/bottom of Vault viewport
      const scrollEl = vaultScrollRef.current;
      if (scrollEl) {
        const sr = scrollEl.getBoundingClientRect();
        if (ev.clientY < sr.top + 48) {
          scrollEl.scrollTop -= Math.min(18, Math.round((sr.top + 48 - ev.clientY) * 0.35));
        } else if (ev.clientY > sr.bottom - 48) {
          scrollEl.scrollTop += Math.min(18, Math.round((ev.clientY - (sr.bottom - 48)) * 0.35));
        }
      }

      syncVaultDragVisualOffset();

      const gridNode = vaultGridRef.current;
      if (!gridNode) return;
      const gRect = gridNode.getBoundingClientRect();
      const centerX = ev.clientX - session.grabOffsetX + session.cardW / 2 - gRect.left;
      const centerY = ev.clientY - session.grabOffsetY + session.cardH / 2 - gRect.top;

      const currentOrdered = sortVaultItems(vaultItemsRef.current.filter(v => v.kind === session.kind));
      const fromIdx = currentOrdered.findIndex(v => v.id === session.id);
      if (fromIdx < 0) return;

      for (let i = 0; i < currentOrdered.length; i++) {
        if (i === fromIdx) continue;
        const candidate = currentOrdered[i];
        const slotEl = vaultCardElsRef.current.get(candidate.id);
        if (!slotEl) continue;
        const sx = slotEl.offsetLeft;
        const sy = slotEl.offsetTop;
        const sw = slotEl.offsetWidth;
        const sh = slotEl.offsetHeight;
        if (centerX >= sx && centerX <= sx + sw && centerY >= sy && centerY <= sy + sh) {
          session.didReorder = true;
          applyVaultLiveReorder(session.kind, session.id, candidate.id);
          break;
        }
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    const onPointerUp = () => {
      cleanup();
      const session = vaultDragSessionRef.current;
      vaultDragSessionRef.current = null;
      if (!session || !session.active) return;

      const releasedId = session.id;
      setVaultSettlingId(releasedId);
      setVaultDragId(null);

      if (session.didReorder) {
        const finalOrdered = sortVaultItems(vaultItemsRef.current.filter(v => v.kind === session.kind));
        const updates = finalOrdered.map((it, idx) => ({ id: it.id, sortOrder: idx }));
        void updateVaultSortOrders(updates);
      }

      Promise.all([
        animate(vaultDragX, 0, VAULT_REORDER_SPRING),
        animate(vaultDragY, 0, VAULT_REORDER_SPRING),
      ]).then(() => {
        setVaultSettlingId(prev => (prev === releasedId ? null : prev));
      });

      setTimeout(() => {
        vaultDragHappenedRef.current = false;
      }, 80);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const handleResetVaultOrder = async (kind: VaultKind) => {
    await resetVaultSortOrderByKind(kind);
    setVaultItems(prev =>
      sortVaultItems(
        prev.map(it => {
          if (it.kind !== kind) return it;
          const next = { ...it };
          delete next.sortOrder;
          return next;
        })
      )
    );
    showToast('已按同月/同日 正面 → 背面 交替排序');
  };

  const toggleVaultSelection = (id: string) => {
    setVaultSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleDeleteVaultCard = async (id: string) => {
    await deleteVaultItem(id);
    setVaultItems(prev => prev.filter(item => item.id !== id));
    setVaultSelectedIds(prev => prev.filter(x => x !== id));
  };

  const handleClearVaultTab = async (kind: VaultKind) => {
    const removedIds = new Set(
      vaultItems.filter(item => item.kind === kind).map(item => item.id)
    );
    await clearVaultByKind(kind);
    setVaultItems(prev => prev.filter(item => item.kind !== kind));
    setVaultSelectedIds(prev => prev.filter(id => !removedIds.has(id)));
    showToast(`已清空${kind === 'daily' ? '日历' : '月历'}仓库`);
  };

  const handleDownloadVaultCard = (item: VaultItem) => {
    const url = URL.createObjectURL(item.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${item.dateKey}.${item.ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFullPreview = async () => {
    const cardStyle = getCardSlotStyle(activeImage, activeCardIsCover, currentYear, currentMonth, currentDay);
    const rendered = await renderCardBlob(
      activeImage,
      currentYear,
      currentMonth,
      currentDay,
      currentTransform,
      'image/png',
      cardStyle,
      activeCardIsCover
    );
    if (rendered) {
      const url = URL.createObjectURL(rendered.blob);
      setPreviewSrc(url);
      setTimeout(() => setIsPreviewVisible(true), 40);
    }
  };

  const handleClosePreview = () => {
    setIsPreviewVisible(false);
    setTimeout(() => {
      if (previewSrc) URL.revokeObjectURL(previewSrc);
      setPreviewSrc(null);
    }, 280);
  };

  const fontSelectOptions = useMemo(() => {
    const pingFang = FONTS.find(f => f.name.includes('PingFang'));
    const rest = FONTS.filter(f => !f.name.includes('PingFang'));
    const ordered = pingFang ? [pingFang, ...rest] : FONTS;
    return ordered.map(f => ({ value: f.value, label: f.name, fontFamily: f.value }));
  }, []);

  const subLabelFontSelectOptions = useMemo(
    () => [
      { value: '', label: '跟随主体字体' },
      ...CHINESE_SUB_LABEL_FONTS.map(f => ({ value: f.value, label: f.name, fontFamily: f.value })),
    ],
    []
  );

  const monthSelectOptions = useMemo(
    () => Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `${i + 1}月` })),
    []
  );

  const sidebarTabs: { id: SidebarTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
    { id: 'base', label: '基础', icon: CalendarDays },
    { id: 'media', label: '图片', icon: ImageIcon },
    { id: 'size', label: '尺寸', icon: Crop },
    { id: 'art', label: '效果', icon: Sparkles },
  ];

  const sliderClass = flatSliderClass(isDark);
  const activeVaultList = useMemo(
    () => sortVaultItems(vaultTab === 'daily' ? dailyVaultItems : monthlyVaultItems),
    [vaultTab, dailyVaultItems, monthlyVaultItems]
  );
  const hasCustomVaultOrder = activeVaultList.some(item => typeof item.sortOrder === 'number');

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-y-auto no-scrollbar lg:overflow-hidden bg-transparent`}>
      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>

      {/* TOAST */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            style={{ ...glassDropdownStyle(isDark), color: isDark ? '#fff' : '#0f172a' }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-[14px] text-xs font-medium pointer-events-none"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* IMAGE CROP MODAL (SINGLE & BATCH UNIFIED RATIO) */}
      <ImageCropModal
        open={isCropModalOpen}
        isDark={isDark}
        images={images}
        initialImageId={activeImageId}
        canvasRatio={canvasSize.w / Math.max(1, canvasSize.h)}
        canvasRatioLabel={
          calendarMode === 'daily'
            ? '88×107'
            : !isCustomSize
              ? (SIZE_PRESETS.find((p) => p.id === sizePresetId)?.ratioLabel || `${customRatioW}:${customRatioH}`)
              : `${customRatioW}:${customRatioH}`
        }
        initialBatchMode={cropModalBatchMode}
        onClose={() => setIsCropModalOpen(false)}
        onApply={handleApplyCrops}
      />

      {/* FULL SCREEN PREVIEW MODAL */}
      {previewSrc && (
        <div
          data-mobile-ignore-scroll="true"
          style={glassFullscreenBackdropStyle(isDark)}
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${isPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
          onClick={handleClosePreview}
        >
          <button onClick={handleClosePreview} className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)} aria-label="关闭全屏预览">
            <X size={24} />
          </button>
          <img
            src={previewSrc}
            alt="Calendar Preview"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm select-none [-webkit-user-drag:none] ${fullscreenContentAnimClass(isPreviewVisible)}`}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* VAULT MODAL (Repository sorted by date & category) */}
      <AnimatePresence>
        {isVaultOpen && (
          <motion.div
            data-mobile-ignore-scroll="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setIsVaultOpen(false)}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 backdrop-blur-md p-3 md:p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              style={glassModalStyle(isDark)}
              className="w-full max-w-4xl max-h-[85vh] rounded-[26px] flex flex-col overflow-hidden"
            >
              {/* Modal Header */}
              <div className={`px-5 py-4 border-b ${theme.border} flex items-center justify-between gap-3 shrink-0`}>
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-xl border ${theme.border} ${theme.bgItem}`}>
                    <Archive size={18} />
                  </div>
                  <div>
                    <h2 className={`text-sm md:text-base font-bold ${theme.textHighlight}`}>缓存仓库</h2>
                    <p className="text-[11px] opacity-60">默认按同月/同日正面→背面交替排序，支持拖拽自定义顺序与继续编辑</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsVaultOpen(false)}
                  className={`p-2 rounded-xl ${theme.btnBg} border ${theme.border}`}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Vault Category Tabs & Actions */}
              <div className={`px-5 py-3 border-b ${theme.border} flex flex-wrap items-center justify-between gap-2.5 shrink-0`}>
                <LiquidSegmented
                  value={vaultTab}
                  onChange={setVaultTab}
                  isDark={isDark}
                  fullWidth={false}
                  size="sm"
                  options={[
                    { value: 'monthly', label: `月历仓库 (${monthlyVaultItems.length})` },
                    { value: 'daily', label: `日历仓库 (${dailyVaultItems.length})` },
                  ]}
                />

                {activeVaultList.length > 0 && (() => {
                  const activeSelectedCount = activeVaultList.filter(i => vaultSelectedIds.includes(i.id)).length;
                  const allSelected = activeSelectedCount === activeVaultList.length;
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const tabIds = activeVaultList.map(i => i.id);
                          setVaultSelectedIds(prev => {
                            if (allSelected) return prev.filter(id => !tabIds.includes(id));
                            return Array.from(new Set([...prev, ...tabIds]));
                          });
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-xs border ${theme.border} ${theme.btnBg} transition-colors flex items-center gap-1`}
                      >
                        <Check size={13} />
                        {allSelected ? '取消全选' : '全选'}
                      </button>
                      {hasCustomVaultOrder && (
                        <button
                          type="button"
                          onClick={() => handleResetVaultOrder(vaultTab)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs border ${theme.border} ${theme.btnBg} transition-colors flex items-center gap-1`}
                          title="恢复默认同月/同日正面→背面交替排序"
                        >
                          <RefreshCw size={13} />
                          正反排序
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleClearVaultTab(vaultTab)}
                        className="px-2.5 py-1.5 rounded-xl text-xs border border-red-400/30 text-red-400 hover:bg-red-500/15 transition-colors flex items-center gap-1"
                      >
                        <Trash2 size={13} /> 清空
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportVaultZip(vaultTab)}
                        disabled={isProcessing}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${theme.border} ${theme.btnBg} flex items-center gap-1.5 disabled:opacity-50`}
                      >
                        <Download size={13} />
                        ZIP ({activeVaultList.length})
                      </button>
                      <div className="w-[132px] shrink-0" title="选择合并导出 PDF 的分辨率预设">
                        <GlassSelect<PdfDpiPreset>
                          value={pdfDpiPreset}
                          onChange={setPdfDpiPreset}
                          options={PDF_DPI_PRESETS}
                          isDark={isDark}
                          compact
                          triggerClassName="h-[30px] px-3 rounded-xl text-xs whitespace-nowrap"
                        />
                      </div>
                      {activeSelectedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const selectedItems = activeVaultList.filter(i => vaultSelectedIds.includes(i.id));
                            handleEditVaultCards(selectedItems);
                          }}
                          disabled={isProcessing}
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${theme.border} ${theme.btnBg} flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap`}
                          title="按原有日期与命名顺序将多张勾选卡片一起调回编辑器继续编辑"
                        >
                          <Pencil size={13} />
                          继续编辑 ({activeSelectedCount})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleExportVaultPdf(vaultTab, activeSelectedCount > 0)}
                        disabled={isProcessing}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shadow flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap ${theme.primaryBtnBg}`}
                        title={
                          activeSelectedCount > 0
                            ? '按当前仓库顺序与所选分辨率将勾选卡片合并导出为 PDF'
                            : '按当前仓库顺序与所选分辨率将当前仓库全部卡片合并导出为 PDF'
                        }
                      >
                        {isProcessing ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
                        {activeSelectedCount > 0
                          ? `合并导出 PDF (${activeSelectedCount})`
                          : `导出全部 PDF (${activeVaultList.length})`}
                      </button>
                    </div>
                  );
                })()}
              </div>

              {/* Vault Grid */}
              <div ref={vaultScrollRef} className="flex-1 overflow-y-auto p-5 no-scrollbar">
                {activeVaultList.length === 0 ? (
                  <div className={`border-2 border-dashed ${theme.border} rounded-2xl py-20 text-center opacity-60`}>
                    <Archive size={32} className="mx-auto mb-3 opacity-50" />
                    <p className="text-sm font-medium">
                      {vaultTab === 'daily' ? '日历仓库' : '月历仓库'} 暂无缓存卡片
                    </p>
                    <p className="text-xs opacity-70 mt-1">在编辑器顶部点击“存入仓库”即可按日期自动归档</p>
                  </div>
                ) : (
                  <>
                    <p className="text-[11px] opacity-55 mb-3">
                      按住卡片即可流体拖拽调换顺序（ZIP 与 PDF 将严格按当前排序导出），点击“继续编辑”可调回编辑器修改，点击卡片可勾选多张。
                    </p>
                    <div ref={vaultGridRef} className="relative grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                      {activeVaultList.map((item, idx) => {
                        const isSelected = vaultSelectedIds.includes(item.id);
                        const itemSide = getVaultItemSide(item);
                        const isDragging = vaultDragId === item.id;
                        const isSettling = vaultSettlingId === item.id;
                        const isFloating = isDragging || isSettling;
                        return (
                          <motion.div
                            key={item.id}
                            ref={(el) => {
                              if (el) vaultCardElsRef.current.set(item.id, el);
                              else vaultCardElsRef.current.delete(item.id);
                            }}
                            layout={isFloating ? false : 'position'}
                            transition={VAULT_REORDER_SPRING}
                            style={
                              isFloating
                                ? { x: vaultDragX, y: vaultDragY, zIndex: 40 }
                                : undefined
                            }
                            animate={
                              isDragging
                                ? {
                                    scale: 1.06,
                                    boxShadow: '0 16px 36px -6px rgba(0, 0, 0, 0.45)',
                                  }
                                : {
                                    scale: 1,
                                    boxShadow: '0 0px 0px 0px rgba(0, 0, 0, 0)',
                                  }
                            }
                            whileHover={!isDragging && !vaultDragId ? { scale: 1.02 } : undefined}
                            whileTap={!isDragging && !vaultDragId ? { scale: 0.98 } : undefined}
                            onPointerDown={(e) => handleVaultCardPointerDown(e, item.id, vaultTab)}
                            onClick={() => {
                              if (vaultDragHappenedRef.current) return;
                              toggleVaultSelection(item.id);
                            }}
                            className={`group rounded-2xl border overflow-hidden flex flex-col select-none transition-colors ${
                              isDragging ? 'cursor-grabbing' : 'cursor-grab'
                            } ${
                              isSelected
                                ? (isDark
                                    ? 'border-white ring-2 ring-white/40 bg-white/[0.12]'
                                    : 'border-[#141416] ring-2 ring-[#141416]/25 bg-black/[0.06]')
                                : `${theme.border} ${theme.bgItem}`
                            }`}
                          >
                            <div className="relative bg-black/15 aspect-[4/5] flex items-center justify-center overflow-hidden p-2">
                              <img
                                src={item.thumbDataUrl}
                                alt={item.dateKey}
                                draggable={false}
                                className="max-w-full max-h-full object-contain rounded shadow-md pointer-events-none"
                              />
                              {/* Selection checkbox indicator */}
                              <div
                                className={`absolute top-2 left-2 w-5 h-5 rounded-[6px] border flex items-center justify-center transition-all ${
                                  isSelected
                                    ? (isDark ? 'bg-white text-[#141416] border-white' : 'bg-[#141416] text-white border-[#141416]')
                                    : 'bg-black/45 border-white/50 text-transparent group-hover:bg-black/65'
                                }`}
                              >
                                <Check size={12} strokeWidth={3} />
                              </div>
                              <div className="absolute bottom-2 left-2 flex items-center gap-1 pointer-events-none">
                                <span className="px-1.5 py-0.5 rounded-md bg-black/60 text-white/90 text-[10px] font-mono backdrop-blur-sm">
                                  #{idx + 1}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium backdrop-blur-sm ${
                                    itemSide === 'back'
                                      ? 'bg-amber-500/85 text-white'
                                      : 'bg-black/60 text-white/90'
                                  }`}
                                >
                                  {itemSide === 'back' ? '背面' : '正面'}
                                </span>
                              </div>
                              <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEditVaultCard(item);
                                  }}
                                  className="p-1.5 rounded-lg bg-black/65 text-white hover:bg-black/85 backdrop-blur-sm"
                                  title="继续编辑"
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDownloadVaultCard(item);
                                  }}
                                  className="p-1.5 rounded-lg bg-black/65 text-white hover:bg-black/85 backdrop-blur-sm"
                                  title="下载此张"
                                >
                                  <Download size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteVaultCard(item.id);
                                  }}
                                  className="p-1.5 rounded-lg bg-red-500/80 text-white hover:bg-red-500 backdrop-blur-sm"
                                  title="删除"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                            <div className="px-2.5 py-2 flex items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1 min-w-0">
                                <span data-vault-grip className="touch-none p-0.5 -ml-0.5 opacity-45 hover:opacity-85 shrink-0 cursor-grab">
                                  <GripVertical size={12} />
                                </span>
                                <span className="text-xs font-bold font-mono truncate">{item.dateKey}</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditVaultCard(item);
                                }}
                                className={`shrink-0 px-2 py-1 rounded-[7px] text-[10px] font-medium border ${theme.border} ${theme.btnBg} inline-flex items-center gap-1 transition-colors`}
                                title="载入编辑器继续编辑此卡片"
                              >
                                <Pencil size={10} />
                                <span>继续编辑</span>
                              </button>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HEADER */}
      {!embedded && (
        <header
          className="relative z-20 h-16 flex items-center justify-between px-3 md:px-8 shrink-0 sticky top-0 lg:static"
          style={glassHeaderStyle(isDark)}
        >
          <div className="flex items-center gap-2 md:gap-4 min-w-0">
            <button
              onClick={onBack}
              className={`w-8 h-8 md:w-10 md:h-10 rounded-full ${theme.btnBg} border ${theme.border} flex items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95 group shadow-sm shrink-0`}
            >
              <ArrowLeft className={`w-4 h-4 md:w-5 md:h-5 ${theme.textMain} group-hover:-translate-x-0.5 transition-transform`} />
            </button>
            <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2 md:gap-3 truncate`}>
              <div className={`p-1.5 md:p-2 rounded-xl border shadow-sm shrink-0 ${isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-black/5 border-black/5 text-slate-900'}`}>
                <CalendarDays className="w-4 h-4 md:w-5 md:h-5" />
              </div>
              <span className="whitespace-nowrap">日历编辑器</span>
            </h1>
          </div>

          <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              className={`h-9 w-9 md:w-auto md:px-2.5 rounded-xl font-medium text-xs border ${theme.border} ${theme.btnBg} inline-flex items-center justify-center gap-1 leading-none disabled:opacity-35 disabled:pointer-events-none transition-all active:scale-95 ${theme.textHighlight}`}
              title="撤销 (Ctrl/Cmd+Z)"
            >
              <Undo2 size={14} />
              <span className="hidden lg:inline">撤销</span>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              className={`h-9 w-9 md:w-auto md:px-2.5 rounded-xl font-medium text-xs border ${theme.border} ${theme.btnBg} inline-flex items-center justify-center gap-1 leading-none disabled:opacity-35 disabled:pointer-events-none transition-all active:scale-95 ${theme.textHighlight}`}
              title="重做 (Ctrl/Cmd+Shift+Z)"
            >
              <Redo2 size={14} />
              <span className="hidden lg:inline">重做</span>
            </button>

            <button
              onClick={() => { setVaultTab(calendarMode); setIsVaultOpen(true); }}
              className={`h-9 px-2.5 md:px-3.5 rounded-xl font-medium text-xs md:text-sm border ${theme.border} ${theme.btnBg} inline-flex items-center gap-1.5 leading-none transition-all active:scale-95 ${theme.textHighlight}`}
              title="打开缓存仓库"
            >
              <Archive size={15} />
              <span className="hidden sm:inline">仓库</span>
              {vaultItems.length > 0 && (
                <span className="h-4 min-w-[16px] px-1 text-[10px] font-bold rounded bg-white/15 inline-flex items-center justify-center leading-none tabular-nums">
                  {vaultItems.length}
                </span>
              )}
            </button>

            <button
              onClick={handleSaveCurrentToVault}
              disabled={isProcessing}
              className={`h-9 px-2.5 md:px-3.5 rounded-xl font-medium text-xs md:text-sm border ${theme.border} ${theme.btnBg} inline-flex items-center gap-1.5 leading-none disabled:opacity-50 transition-all active:scale-95 ${theme.textHighlight}`}
              title="将当前卡片存入仓库"
            >
              <Save size={15} />
              <span className="hidden md:inline">存入仓库</span>
            </button>

            {images.length > 1 && (
              <button
                onClick={handleBatchSaveToVault}
                disabled={isProcessing}
                className={`hidden sm:inline-flex h-9 px-3 rounded-xl font-medium text-xs border ${theme.border} ${theme.btnBg} items-center gap-1.5 leading-none disabled:opacity-50 transition-all active:scale-95 ${theme.textHighlight}`}
                title="将所有已上传卡片存入仓库"
              >
                <Save size={14} />
                <span>批量存入</span>
              </button>
            )}

            <button
              onClick={handleDownloadCurrent}
              disabled={isProcessing}
              className={`h-9 px-2.5 md:px-3.5 rounded-xl font-medium text-xs md:text-sm border ${theme.border} ${theme.btnBg} inline-flex items-center gap-1.5 leading-none disabled:opacity-50 transition-all active:scale-95 ${theme.textHighlight}`}
            >
              {isProcessing && !exportProgress ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              <span className="hidden sm:inline">导出</span>
            </button>

            {images.length > 1 && (
              <button
                onClick={handleBatchExport}
                disabled={isProcessing}
                className={`h-9 px-3 md:px-4 rounded-xl font-medium text-xs md:text-sm shadow-lg inline-flex items-center gap-1.5 leading-none disabled:opacity-50 transition-all active:scale-95 ${theme.primaryBtnBg}`}
              >
                {isProcessing ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                <span>
                  {isProcessing && exportProgress ? exportProgress : `ZIP (${images.length})`}
                </span>
              </button>
            )}
          </div>
        </header>
      )}

      {/* MAIN CONTENT */}
      <div className="relative z-10 flex flex-1 flex-col lg:flex-row min-h-0 w-full p-0 gap-0">

        {/* LEFT SIDEBAR */}
        <aside
          className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[48%] lg:h-full relative overflow-hidden rounded-none lg:border-r border-t lg:border-t-0 ${theme.border}`}
          style={uiPanelStyle}
        >
          {/* Sidebar Section Tabs + Front/Back Switcher */}
          <div className={`p-3 border-b ${theme.border} shrink-0 space-y-2.5`}>
            <LiquidSegmented
              value={sidebarTab}
              onChange={setSidebarTab}
              isDark={isDark}
              stacked
              size="xs"
              options={sidebarTabs.map((tab) => {
                const Icon = tab.icon;
                return {
                  value: tab.id,
                  label: tab.label,
                  icon: <Icon size={14} />,
                };
              })}
            />
            <LiquidSegmented
              value={activeSide}
              onChange={setActiveSide}
              isDark={isDark}
              size="xs"
              options={[
                { value: 'front', label: '正面' },
                { value: 'back', label: '背面' },
              ]}
            />
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar p-4 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:p-5 lg:pb-5 space-y-4">
            <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileUpload} accept="image/*" />

            {/* --- TAB: 基础 --- */}
            {sidebarTab === 'base' && (
              <>
                <div className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] ${theme.bgItem}`}>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold truncate">
                      {calendarMode === 'monthly'
                        ? (activeCardIsCover ? `${currentYear} 封面${sideSuffix}` : `${currentYear}年${currentMonth}月${sideSuffix}`)
                        : `${currentYear}年${currentMonth}月${currentDay}日${sideSuffix}`}
                    </div>
                    <div className="text-[10px] opacity-55">
                      以下基础设置默认仅修改当前卡片
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={applyBaseStyleToAll}
                    className={`shrink-0 h-7 px-2.5 rounded-[7px] text-[10px] font-medium transition-colors ${theme.btnBg}`}
                    title={calendarMode === 'daily' ? '将当前卡片文本、配色与对齐设置同步到本面所有日期' : '将当前卡片文本、配色与对齐设置同步到本面所有月份'}
                  >
                    应用全部
                  </button>
                </div>

                <CollapsibleSection title="模式与日期" isDark={isDark} noDivider contentClassName="pt-3 space-y-4">
                  <LiquidSegmented
                    value={calendarMode}
                    onChange={handleSwitchCalendarMode}
                    isDark={isDark}
                    options={[
                      { value: 'monthly', label: '月历' },
                      { value: 'daily', label: '日历' },
                    ]}
                  />

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs opacity-75">
                        {calendarMode === 'daily' ? '日期设置' : activeCardIsCover ? '封面年份' : '年月设置'}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] opacity-80 shrink-0">
                        <span>{calendarMode === 'daily' ? '批量递增日期' : '批量递增月份'}</span>
                        <GlassSwitch
                          checked={autoIncrementDate}
                          onChange={setAutoIncrementDate}
                          isDark={isDark}
                          ariaLabel={calendarMode === 'daily' ? '批量递增日期' : '批量递增月份'}
                        />
                      </div>
                    </div>

                    {calendarMode === 'daily' ? (
                      <div className="flex items-center justify-between py-1 gap-2">
                        <button onClick={() => stepDailyDay(-1)} className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${theme.btnBg}`} title="前一天">
                          <ChevronLeft size={16} />
                        </button>
                        <div className="grid grid-cols-3 gap-1.5 flex-1 min-w-0">
                          <input
                            type="number"
                            value={currentYear}
                            onChange={(e) => setCurrentDate(parseInt(e.target.value) || now.getFullYear(), currentMonth, currentDay)}
                            className={`w-full h-9 text-center rounded-[10px] text-xs font-medium ${theme.bgInput} tabular-nums`}
                          />
                          <input
                            type="number"
                            min="1"
                            max="12"
                            value={currentMonth}
                            onChange={(e) => setCurrentDate(currentYear, Math.max(1, Math.min(12, parseInt(e.target.value) || 1)), currentDay)}
                            className={`w-full h-9 text-center rounded-[10px] text-xs font-medium ${theme.bgInput} tabular-nums`}
                          />
                          <input
                            type="number"
                            min="1"
                            max="31"
                            value={currentDay}
                            onChange={(e) => setCurrentDate(currentYear, currentMonth, Math.max(1, Math.min(31, parseInt(e.target.value) || 1)))}
                            className={`w-full h-9 text-center rounded-[10px] text-xs font-medium ${theme.bgInput} tabular-nums`}
                          />
                        </div>
                        <button onClick={() => stepDailyDay(1)} className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${theme.btnBg}`} title="后一天">
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    ) : activeCardIsCover ? (
                      <div className="flex items-center justify-between py-1 gap-2">
                        <input
                          type="number"
                          value={currentYear}
                          onChange={(e) => setCurrentDate(parseInt(e.target.value) || now.getFullYear(), currentMonth)}
                          className={`w-24 h-9 text-center rounded-[10px] text-xs font-medium ${theme.bgInput} tabular-nums shrink-0`}
                        />
                        <div className={`flex-1 h-9 px-3 rounded-[10px] flex items-center justify-between text-xs font-medium ${theme.bgItem}`}>
                          <span>当前为封面卡</span>
                          <button
                            type="button"
                            onClick={toggleCurrentAsCover}
                            className={`px-2 py-0.5 rounded-[6px] text-[10px] ${theme.btnBg}`}
                          >
                            转为月份
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between py-1 gap-2">
                        <button onClick={() => setCurrentDate(currentYear, currentMonth - 1)} className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${theme.btnBg}`}>
                          <ChevronLeft size={16} />
                        </button>
                        <div className="grid grid-cols-2 gap-2 flex-1 min-w-0">
                          <input
                            type="number"
                            value={currentYear}
                            onChange={(e) => setCurrentDate(parseInt(e.target.value) || now.getFullYear(), currentMonth)}
                            className={`w-full h-9 text-center rounded-[10px] text-xs font-medium ${theme.bgInput} tabular-nums`}
                          />
                          <GlassSelect
                            value={currentMonth}
                            options={monthSelectOptions}
                            onChange={(m) => setCurrentDate(currentYear, m)}
                            isDark={isDark}
                            compact
                            centerLabel
                            className="w-full"
                            triggerClassName="font-medium tabular-nums"
                          />
                        </div>
                        <button onClick={() => setCurrentDate(currentYear, currentMonth + 1)} className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${theme.btnBg}`}>
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    )}

                    {calendarMode === 'daily' && (
                      <div className="flex items-center gap-1.5 text-[10px] opacity-65">
                        <Lock size={11} />
                        <span>已固定日历尺寸：{DAILY_FIXED_SIZE.mmLabel}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between py-0.5 text-xs">
                    <span>显示日历排版</span>
                    <GlassSwitch
                      checked={style.showCalendar !== false}
                      onChange={(next) => updateBaseStyle('showCalendar', next)}
                      isDark={isDark}
                      ariaLabel="显示日历排版"
                    />
                  </div>
                </CollapsibleSection>

                {calendarMode === 'monthly' && (
                  <CollapsibleSection
                    title="封面设置"
                    isDark={isDark}
                    defaultOpen={activeCardIsCover}
                    rightExtra={
                      <button
                        type="button"
                        onClick={toggleCurrentAsCover}
                        className={`text-[10px] px-2 py-0.5 rounded-[6px] font-medium ${activeCardIsCover ? theme.activeTab : theme.btnBg}`}
                      >
                        {activeCardIsCover ? '取消封面' : '设为封面'}
                      </button>
                    }
                    contentClassName="pt-3 space-y-3.5"
                  >
                    <p className="text-[10px] opacity-55 leading-relaxed">
                      月历共 12 个月，第 13 张将自动放在开头作为封面（正/背面最多各传 13 张）。
                    </p>

                    <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span>显示封面文字</span>
                        <GlassSwitch
                          checked={style.coverShowText !== false}
                          onChange={(next) => updateBaseStyle('coverShowText', next)}
                          isDark={isDark}
                          ariaLabel="显示封面文字"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={style.coverShowText === false ? 'opacity-45' : ''}>显示年份</span>
                        <GlassSwitch
                          disabled={style.coverShowText === false}
                          checked={style.coverShowYear !== false}
                          onChange={(next) => updateBaseStyle('coverShowYear', next)}
                          isDark={isDark}
                          ariaLabel="显示年份"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={style.coverShowText === false ? 'opacity-45' : ''}>显示月份</span>
                        <GlassSwitch
                          disabled={style.coverShowText === false}
                          checked={Boolean(style.coverShowMonth)}
                          onChange={(next) => updateBaseStyle('coverShowMonth', next)}
                          isDark={isDark}
                          ariaLabel="显示月份"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={style.coverShowText === false ? 'opacity-45' : ''}>显示自定义文本</span>
                        <GlassSwitch
                          disabled={style.coverShowText === false}
                          checked={style.coverShowCustomText !== false}
                          onChange={(next) => updateBaseStyle('coverShowCustomText', next)}
                          isDark={isDark}
                          ariaLabel="显示自定义文本"
                        />
                      </div>
                    </div>

                    <div className={`space-y-2.5 ${style.coverShowText === false ? 'opacity-45 pointer-events-none' : ''}`}>
                      <input
                        type="text"
                        value={style.coverTitle ?? ''}
                        onChange={(e) => updateBaseStyle('coverTitle', e.target.value)}
                        placeholder="封面主标题（可选，如 2026 CALENDAR）"
                        className={`w-full h-9 px-3 rounded-[10px] text-xs ${theme.bgInput}`}
                      />
                      <input
                        type="text"
                        value={style.coverCustomText ?? 'TWELVE MOMENTS'}
                        onChange={(e) => updateBaseStyle('coverCustomText', e.target.value)}
                        placeholder="自定义文本（如 TWELVE MOMENTS）"
                        className={`w-full h-9 px-3 rounded-[10px] text-xs ${theme.bgInput}`}
                      />
                    </div>
                  </CollapsibleSection>
                )}

                <CollapsibleSection title="排版与字体" isDark={isDark} contentClassName="pt-3 space-y-4">
                  <div className="space-y-2">
                    <span className="text-[11px] opacity-65 block">
                      {calendarMode === 'daily' ? '日期格式预设' : '排版格式'}
                    </span>
                    {calendarMode === 'daily' ? (
                      <GlassSelect
                        value={style.dailyPreset}
                        options={DAILY_PRESET_OPTIONS}
                        onChange={applyDailyPreset}
                        isDark={isDark}
                      />
                    ) : (
                      <GlassSelect
                        value={style.layout}
                        options={LAYOUT_OPTIONS}
                        onChange={(val) => updateBaseStyle('layout', val)}
                        isDark={isDark}
                      />
                    )}
                  </div>

                  <div className={calendarMode === 'monthly' ? 'grid grid-cols-2 gap-2' : 'space-y-1'}>
                    <div>
                      <span className="text-[11px] opacity-65 block mb-1">语言格式</span>
                      <GlassSelect
                        value={style.lang}
                        options={LANG_OPTIONS}
                        onChange={(val) => updateBaseStyle('lang', val)}
                        isDark={isDark}
                      />
                    </div>
                    {calendarMode === 'monthly' && (
                      <div>
                        <span className="text-[11px] opacity-65 block mb-1">每周起始</span>
                        <LiquidSegmented
                          value={style.weekStartsMonday}
                          onChange={(val) => updateBaseStyle('weekStartsMonday', val)}
                          isDark={isDark}
                          size="xs"
                          options={[
                            { value: true, label: '周一' },
                            { value: false, label: '周日' },
                          ]}
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <span className="text-[11px] opacity-65 block">字体选择</span>
                    <GlassSelect
                      value={style.fontFamily}
                      options={fontSelectOptions}
                      onChange={(val) => updateBaseStyle('fontFamily', val)}
                      isDark={isDark}
                    />
                    {calendarMode === 'monthly' && (
                      <div className="space-y-1.5">
                        {style.layout === 'split' && !activeCardIsCover && (
                          <span className="text-[10px] opacity-55 block">左侧月份区对齐（左边缘至日期区间内）</span>
                        )}
                        <LiquidSegmented
                          value={style.align}
                          onChange={(val) => updateBaseStyle('align', val)}
                          isDark={isDark}
                          size="xs"
                          options={[
                            { value: 'left', label: '左对齐', icon: <AlignLeft size={12} /> },
                            { value: 'center', label: '居中', icon: <AlignCenter size={12} /> },
                            { value: 'right', label: '右对齐', icon: <AlignRight size={12} /> },
                          ]}
                        />
                      </div>
                    )}
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title={calendarMode === 'daily' ? '日期数字样式' : '月历标题样式'} isDark={isDark} contentClassName="pt-3 space-y-4">
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>大小</span>
                      <span className="font-mono">{Math.round(style.headerScale * 100)}%</span>
                    </div>
                    <input type="range" min="0.5" max="2.0" step="0.02" value={style.headerScale} onChange={(e) => updateBaseStyle('headerScale', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>字间距</span>
                      <span className="font-mono">{style.headerLetterSpacing}</span>
                    </div>
                    <input type="range" min="-12" max="18" step="0.5" value={style.headerLetterSpacing} onChange={(e) => updateBaseStyle('headerLetterSpacing', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                  {calendarMode === 'monthly' && (
                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>行距</span>
                        <span className="font-mono">{style.headerLineHeight.toFixed(2)}</span>
                      </div>
                      <input type="range" min="0.45" max="2.4" step="0.05" value={style.headerLineHeight} onChange={(e) => updateBaseStyle('headerLineHeight', parseFloat(e.target.value))} className={sliderClass} />
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] opacity-70">文本样式</span>
                    <div className="flex items-center gap-1">
                      {(() => {
                        const headerBoldActive = style.headerBold ?? (calendarMode === 'monthly' || style.dailyPreset === 'center_inline');
                        return (
                          <>
                            <button
                              type="button"
                              title="加粗"
                              aria-pressed={headerBoldActive}
                              onClick={() => updateBaseStyle('headerBold', !headerBoldActive)}
                              className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${headerBoldActive ? theme.activeTab : theme.btnBg}`}
                            >
                              <Bold size={12} />
                            </button>
                            <button
                              type="button"
                              title="斜体"
                              aria-pressed={Boolean(style.headerItalic)}
                              onClick={() => updateBaseStyle('headerItalic', !style.headerItalic)}
                              className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${style.headerItalic ? theme.activeTab : theme.btnBg}`}
                            >
                              <Italic size={12} />
                            </button>
                            <button
                              type="button"
                              title="下划线"
                              aria-pressed={Boolean(style.headerUnderline)}
                              onClick={() => updateBaseStyle('headerUnderline', !style.headerUnderline)}
                              className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${style.headerUnderline ? theme.activeTab : theme.btnBg}`}
                            >
                              <Underline size={12} />
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title={calendarMode === 'daily' ? '星期与年月样式' : '月历主体样式'} isDark={isDark} contentClassName="pt-3 space-y-4">
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>大小</span>
                      <span className="font-mono">{Math.round(style.bodyScale * 100)}%</span>
                    </div>
                    <input type="range" min="0.5" max="2.0" step="0.02" value={style.bodyScale} onChange={(e) => updateBaseStyle('bodyScale', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>字间距</span>
                      <span className="font-mono">{style.bodyLetterSpacing}</span>
                    </div>
                    <input type="range" min="-10" max="18" step="0.5" value={style.bodyLetterSpacing} onChange={(e) => updateBaseStyle('bodyLetterSpacing', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>行距</span>
                      <span className="font-mono">{style.bodyLineHeight.toFixed(2)}</span>
                    </div>
                    <input type="range" min="0.55" max="2.6" step="0.05" value={style.bodyLineHeight} onChange={(e) => updateBaseStyle('bodyLineHeight', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] opacity-70">文本样式</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="加粗"
                        aria-pressed={Boolean(style.bodyBold)}
                        onClick={() => updateBaseStyle('bodyBold', !style.bodyBold)}
                        className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${style.bodyBold ? theme.activeTab : theme.btnBg}`}
                      >
                        <Bold size={12} />
                      </button>
                      <button
                        type="button"
                        title="斜体"
                        aria-pressed={Boolean(style.bodyItalic)}
                        onClick={() => updateBaseStyle('bodyItalic', !style.bodyItalic)}
                        className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${style.bodyItalic ? theme.activeTab : theme.btnBg}`}
                      >
                        <Italic size={12} />
                      </button>
                      <button
                        type="button"
                        title="下划线"
                        aria-pressed={Boolean(style.bodyUnderline)}
                        onClick={() => updateBaseStyle('bodyUnderline', !style.bodyUnderline)}
                        className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${style.bodyUnderline ? theme.activeTab : theme.btnBg}`}
                      >
                        <Underline size={12} />
                      </button>
                    </div>
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title="位置调整" isDark={isDark} contentClassName="pt-3 space-y-4">
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>水平位置</span>
                      <span className="font-mono">{Math.round(style.calX)}%</span>
                    </div>
                    <input type="range" min="5" max="95" step="1" value={style.calX} onChange={(e) => updateBaseStyle('calX', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>垂直位置</span>
                      <span className="font-mono">{Math.round(style.calY)}%</span>
                    </div>
                    <input type="range" min="5" max="95" step="1" value={style.calY} onChange={(e) => updateBaseStyle('calY', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                  {(() => {
                    const posPresets = calendarMode === 'daily'
                      ? [
                          { value: 'bl', label: '底左', x: 28, y: 89 },
                          { value: 'bc', label: '底中', x: 50, y: 89 },
                          { value: 'br', label: '底右', x: 72, y: 89 },
                          { value: 'tl', label: '顶左', x: 28, y: 12 },
                          { value: 'cc', label: '居中', x: 50, y: 50 },
                        ]
                      : [
                          { value: 'top', label: '居上', x: 50, y: 18 },
                          { value: 'center', label: '居中', x: 50, y: 50 },
                          { value: 'bottom', label: '居下', x: 50, y: 82 },
                          { value: 'bl', label: '左下', x: 34, y: 82 },
                          { value: 'br', label: '右下', x: 66, y: 82 },
                        ];
                    const activePos = posPresets.find(p => Math.abs(p.x - style.calX) < 1 && Math.abs(p.y - style.calY) < 1)?.value ?? '';
                    return (
                      <LiquidSegmented
                        value={activePos}
                        onChange={(val) => {
                          const target = posPresets.find(p => p.value === val);
                          if (target) setBaseStyle(prev => ({ ...prev, calX: target.x, calY: target.y }));
                        }}
                        isDark={isDark}
                        size="xs"
                        options={posPresets.map(p => ({ value: p.value, label: p.label }))}
                      />
                    );
                  })()}
                </CollapsibleSection>

                <CollapsibleSection
                  title="节假日与农历"
                  isDark={isDark}
                  rightExtra={
                    (((style.customMarkedDates?.length || 0) > 0 ||
                      (style.excludedHolidayDates?.length || 0) > 0 ||
                      (style.excludedSubLabelDates?.length || 0) > 0) ? (
                      <div className="flex items-center gap-1">
                        {((style.customMarkedDates?.length || 0) > 0 || (style.excludedHolidayDates?.length || 0) > 0) && (
                          <button
                            type="button"
                            onClick={() => setBaseStyle(prev => ({ ...prev, customMarkedDates: [], excludedHolidayDates: [] }))}
                            className={`text-[10px] px-2 py-0.5 rounded-[6px] ${theme.btnBg}`}
                          >
                            重置手选 · {style.customMarkedDates?.length || 0}
                          </button>
                        )}
                        {(style.excludedSubLabelDates?.length || 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              updateBaseStyle('excludedSubLabelDates', []);
                              showToast('已恢复全部隐藏的节假日标注');
                            }}
                            className={`text-[10px] px-2 py-0.5 rounded-[6px] ${theme.btnBg}`}
                          >
                            恢复隐藏 · {style.excludedSubLabelDates?.length || 0}
                          </button>
                        )}
                      </div>
                    ) : undefined)
                  }
                  contentClassName="pt-3 space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium">节假日及特殊日期圈选</span>
                      <GlassSwitch
                        checked={Boolean(style.markHolidays)}
                        onChange={(next) => updateBaseStyle('markHolidays', next)}
                        isDark={isDark}
                        ariaLabel="节假日及特殊日期圈选"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="opacity-70">标记专色</span>
                      <GlassColorPicker
                        value={style.markColor || style.accentColor}
                        onChange={(c) => updateBaseStyle('markColor', c)}
                        isDark={isDark}
                      />
                    </div>

                    <LiquidSegmented
                      value={style.holidayMarkStyle ?? 'handdrawn'}
                      onChange={(val) => updateBaseStyle('holidayMarkStyle', val as HolidayMarkStyle)}
                      isDark={isDark}
                      size="xs"
                      options={[
                        { value: 'handdrawn', label: '手绘圈' },
                        { value: 'circle', label: '实线圆' },
                        { value: 'dashed', label: '虚线圆' },
                        { value: 'fill', label: '专色填' },
                        { value: 'highlight', label: '高亮' },
                      ]}
                    />
                    <p className="text-[10px] opacity-55 leading-relaxed">
                      可直接在预览区点击任意日期数字，添加或取消特殊日期圈选标记。
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] font-medium">
                      <div className="flex items-center justify-between gap-2">
                        <span>显示节假日备注</span>
                        <GlassSwitch
                          checked={Boolean(style.showHolidayLabels)}
                          onChange={(next) => updateBaseStyle('showHolidayLabels', next)}
                          isDark={isDark}
                          ariaLabel="显示节假日备注"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>显示农历日期</span>
                        <GlassSwitch
                          checked={Boolean(style.showLunarDates)}
                          onChange={(next) => updateBaseStyle('showLunarDates', next)}
                          isDark={isDark}
                          ariaLabel="显示农历日期"
                        />
                      </div>
                    </div>

                    <div
                      className={`grid grid-cols-2 gap-x-4 gap-y-2 transition-opacity ${
                        style.showHolidayLabels ? '' : 'opacity-40 pointer-events-none select-none'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span>法定节假日</span>
                        <GlassSwitch
                          disabled={!style.showHolidayLabels}
                          checked={style.holidayIncludeStatutory !== false}
                          onChange={(next) => updateBaseStyle('holidayIncludeStatutory', next)}
                          isDark={isDark}
                          ariaLabel="法定节假日"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span>传统节日</span>
                        <GlassSwitch
                          disabled={!style.showHolidayLabels}
                          checked={style.holidayIncludeTraditional !== false}
                          onChange={(next) => updateBaseStyle('holidayIncludeTraditional', next)}
                          isDark={isDark}
                          ariaLabel="传统节日"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span>国际/纪念日</span>
                        <GlassSwitch
                          disabled={!style.showHolidayLabels}
                          checked={style.holidayIncludeInternational !== false}
                          onChange={(next) => updateBaseStyle('holidayIncludeInternational', next)}
                          isDark={isDark}
                          ariaLabel="国际/纪念日"
                        />
                      </div>
                    </div>
                    <p className="text-[10px] opacity-55 leading-relaxed">
                      点击预览区中的节日文字可单独不显示；同时开启农历时，节日会自动覆盖当天农历。
                    </p>
                  </div>

                  <div
                    className={`space-y-2.5 transition-opacity ${
                      style.showHolidayLabels || style.showLunarDates ? '' : 'opacity-40 pointer-events-none select-none'
                    }`}
                  >
                    <span className="text-[11px] opacity-70 block">标注中文字体（独立设置）</span>
                    <GlassSelect
                      value={CHINESE_SUB_LABEL_FONTS.some(f => f.value === (style.subLabelFontFamily ?? '')) ? (style.subLabelFontFamily ?? '') : ''}
                      options={subLabelFontSelectOptions}
                      onChange={(val) => updateBaseStyle('subLabelFontFamily', val)}
                      isDark={isDark}
                    />
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10px] opacity-70">标注文本样式</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="加粗"
                          aria-pressed={Boolean(style.subLabelBold)}
                          onClick={() => updateBaseStyle('subLabelBold', !style.subLabelBold)}
                          className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${style.subLabelBold ? theme.activeTab : theme.btnBg}`}
                        >
                          <Bold size={12} />
                        </button>
                        <button
                          type="button"
                          title="斜体"
                          aria-pressed={Boolean(style.subLabelItalic)}
                          onClick={() => updateBaseStyle('subLabelItalic', !style.subLabelItalic)}
                          className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${style.subLabelItalic ? theme.activeTab : theme.btnBg}`}
                        >
                          <Italic size={12} />
                        </button>
                        <button
                          type="button"
                          title="下划线"
                          aria-pressed={Boolean(style.subLabelUnderline)}
                          onClick={() => updateBaseStyle('subLabelUnderline', !style.subLabelUnderline)}
                          className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${style.subLabelUnderline ? theme.activeTab : theme.btnBg}`}
                        >
                          <Underline size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title="色彩与显示选项" isDark={isDark} contentClassName="pt-3 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] opacity-65">配色</span>
                    <button
                      type="button"
                      onClick={handleAutoColorFromPhoto}
                      className={`text-[10px] px-2 py-0.5 rounded-[6px] inline-flex items-center gap-1 ${theme.btnBg}`}
                    >
                      <Wand2 size={10} /> 随图智能取色
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span>重叠部分自动避色</span>
                      <GlassSwitch
                        checked={Boolean(style.autoContrastOverlap)}
                        onChange={(next) => updateBaseStyle('autoContrastOverlap', next)}
                        isDark={isDark}
                        ariaLabel="重叠部分自动避色"
                      />
                    </div>
                    <p className="text-[10px] opacity-55 leading-relaxed">
                      实时检测文字与底图重叠处，仅在颜色相近区域自动切换清晰对比色。
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: '主文字', key: 'textColor' as const },
                      { label: '周末色', key: 'weekendColor' as const },
                      { label: '强调色', key: 'accentColor' as const },
                    ].map(c => (
                      <div key={c.key} className="flex items-center gap-2 py-1">
                        <GlassColorPicker
                          value={style[c.key]}
                          onChange={(val) => updateBaseStyle(c.key, val)}
                          isDark={isDark}
                        />
                        <span className="text-[11px]">{c.label}</span>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>文字透明度</span>
                      <span className="font-mono">{Math.round((style.textOpacity ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.05"
                      max="1"
                      step="0.05"
                      value={style.textOpacity ?? 1}
                      onChange={(e) => updateBaseStyle('textOpacity', parseFloat(e.target.value))}
                      className={sliderClass}
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>文字饱和度</span>
                      <span className="font-mono">{Math.round((style.textSaturation ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="2"
                      step="0.05"
                      value={style.textSaturation ?? 1}
                      onChange={(e) => updateBaseStyle('textSaturation', parseFloat(e.target.value))}
                      className={sliderClass}
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center text-[10px] opacity-70 mb-2">
                      <span>文字底衬透明度</span>
                      <div className="flex items-center gap-2">
                        <GlassColorPicker
                          value={style.calBgColor}
                          onChange={(val) => updateBaseStyle('calBgColor', val)}
                          isDark={isDark}
                        />
                        <span className="font-mono">{Math.round(style.calBgOpacity * 100)}%</span>
                      </div>
                    </div>
                    <input type="range" min="0" max="0.95" step="0.05" value={style.calBgOpacity} onChange={(e) => updateBaseStyle('calBgOpacity', parseFloat(e.target.value))} className={sliderClass} />
                  </div>

                  <input
                    type="text"
                    value={style.subtitle}
                    onChange={(e) => updateBaseStyle('subtitle', e.target.value)}
                    placeholder="底部寄语"
                    className={`w-full h-9 px-3 rounded-[10px] text-xs ${theme.bgInput}`}
                  />

                  <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-[11px]">
                    {!(calendarMode === 'daily' && style.dailyPreset === 'center_inline') && !activeCardIsCover && (
                      <div className="flex items-center justify-between gap-2 py-0.5">
                        <span>显示年份</span>
                        <GlassSwitch
                          checked={style.showYear}
                          onChange={(next) => updateBaseStyle('showYear', next)}
                          isDark={isDark}
                          ariaLabel="显示年份"
                        />
                      </div>
                    )}
                    {calendarMode === 'monthly' && (
                      <>
                        {!activeCardIsCover && (
                          <>
                            <div className="flex items-center justify-between gap-2 py-0.5">
                              <span>显示星期</span>
                              <GlassSwitch
                                checked={style.showWeekdays}
                                onChange={(next) => updateBaseStyle('showWeekdays', next)}
                                isDark={isDark}
                                ariaLabel="显示星期"
                              />
                            </div>
                            <div className="flex items-center justify-between gap-2 py-0.5">
                              <span>高亮周末</span>
                              <GlassSwitch
                                checked={style.highlightWeekend}
                                onChange={(next) => updateBaseStyle('highlightWeekend', next)}
                                isDark={isDark}
                                ariaLabel="高亮周末"
                              />
                            </div>
                          </>
                        )}
                        <div className="flex items-center justify-between gap-2 py-0.5">
                          <span>显示分割线</span>
                          <GlassSwitch
                            checked={style.showDivider}
                            onChange={(next) => updateBaseStyle('showDivider', next)}
                            isDark={isDark}
                            ariaLabel="显示分割线"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </CollapsibleSection>
              </>
            )}

            {/* --- TAB: 图片 --- */}
            {sidebarTab === 'media' && (
              <>
                <CollapsibleSection
                  title={`图片暂存区 · ${images.length}`}
                  isDark={isDark}
                  noDivider
                  rightExtra={
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`text-[10px] px-2.5 py-1 rounded-[7px] ${theme.btnBg} flex items-center gap-1`}
                    >
                      <Upload size={11} /> 批量上传
                    </button>
                  }
                  contentClassName="pt-3 space-y-2.5"
                >
                  {images.length === 0 ? (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed ${theme.border} rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} opacity-75 hover:opacity-100 transition-all`}
                    >
                      <Upload size={20} className="mb-2 opacity-60" />
                      <span className="text-xs font-medium">点击上传图片（支持批量）</span>
                      <span className="text-[10px] opacity-50 mt-1">
                        也可直接点击右侧预览区图片框上传，暂存区可随时调整顺序
                      </span>
                    </div>
                  ) : (
                    <>
                      <p className="text-[10px] opacity-55 leading-relaxed">
                        拖拽或点击上下箭头可随时调整顺序（多图拼图与批量导出按此顺序生效）
                      </p>
                      <div className="flex flex-col gap-1.5 max-h-[210px] overflow-y-auto no-scrollbar pr-0.5">
                        {images.map((img, idx) => {
                          const isCollage = (style.photoLayoutMode ?? 'single') === 'collage';
                          const activeSlotCount = COLLAGE_LAYOUTS.find(c => c.value === (style.collageLayout ?? '2h'))?.slots ?? 2;
                          const isUsedInCollage = isCollage && idx < activeSlotCount;
                          return (
                            <div
                              key={img.id}
                              draggable
                              onDragStart={(e) => {
                                setDragReorderIdx(idx);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                if (dragOverIdx !== idx) setDragOverIdx(idx);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (dragReorderIdx !== null && dragReorderIdx !== idx) {
                                  reorderImages(dragReorderIdx, idx);
                                }
                                setDragReorderIdx(null);
                                setDragOverIdx(null);
                              }}
                              onDragEnd={() => {
                                setDragReorderIdx(null);
                                setDragOverIdx(null);
                              }}
                              onClick={() => setActiveImageId(img.id)}
                              className={`flex items-center p-1.5 rounded-[9px] transition-colors cursor-pointer group ${
                                dragOverIdx === idx && dragReorderIdx !== idx
                                  ? (isDark ? 'ring-1 ring-white/60 bg-white/[0.14]' : 'ring-1 ring-[#141416]/50 bg-black/[0.1]')
                                  : activeImageId === img.id
                                    ? (isDark ? 'bg-white/[0.12] text-white' : 'bg-black/[0.08] text-[#141416]')
                                    : `${theme.bgItem} opacity-85 hover:opacity-100`
                              }`}
                            >
                              <span className="p-1 opacity-40 group-hover:opacity-80 cursor-grab shrink-0" title="拖拽排序">
                                <GripVertical size={12} />
                              </span>
                              <span
                                className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-[5px] mr-2 shrink-0 ${
                                  isUsedInCollage
                                    ? (isDark ? 'bg-white/20 text-white' : 'bg-[#141416] text-white')
                                    : (isDark ? 'bg-white/[0.07] text-white/65' : 'bg-black/[0.06] text-[#141416]/70')
                                }`}
                              >
                                {isUsedInCollage ? `格${idx + 1}` : `#${idx + 1}`}
                              </span>
                              <img src={img.thumbSrc} decoding="async" className="w-9 h-9 rounded-lg object-cover bg-black/20 shrink-0" alt={img.name} />
                              <div className="flex-1 min-w-0 ml-2">
                                <p className="text-xs font-medium truncate">{img.name}</p>
                                <p className="text-[10px] opacity-55 font-mono">
                                  {formatDateKey(calendarMode, img.year, img.month, img.day, calendarMode === 'monthly' && Boolean(img.isCover))}{sideSuffix}
                                </p>
                              </div>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    reorderImages(idx, idx - 1);
                                  }}
                                  className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-25 transition-opacity"
                                  title="上移"
                                >
                                  <ChevronUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === images.length - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    reorderImages(idx, idx + 1);
                                  }}
                                  className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-25 transition-opacity"
                                  title="下移"
                                >
                                  <ChevronDown size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => deleteImage(e, img.id)}
                                  className="p-1 rounded-md hover:bg-red-500/20 text-red-400 opacity-70 hover:opacity-100 transition-all"
                                  title="删除"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </CollapsibleSection>

                {images.length > 0 && (
                  <CollapsibleSection title="图片裁切" isDark={isDark} contentClassName="pt-3 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCropModalBatchMode(false);
                          setIsCropModalOpen(true);
                        }}
                        className={`h-8 px-2.5 rounded-[10px] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 ${theme.btnBg}`}
                      >
                        <Crop size={12} /> 裁切当前图
                      </button>
                      <button
                        type="button"
                        disabled={images.length < 2}
                        onClick={() => {
                          setCropModalBatchMode(true);
                          setIsCropModalOpen(true);
                        }}
                        className={`h-8 px-2.5 rounded-[10px] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none ${theme.btnBg}`}
                      >
                        <LayoutGrid size={12} /> 统一比例 ({images.length})
                      </button>
                    </div>
                    <p className="text-[10px] opacity-55 leading-relaxed">
                      支持自由裁切、画布同比例裁切及多图统一比例批量裁切，原图无损保留可随时重新调整。
                    </p>
                  </CollapsibleSection>
                )}

                <CollapsibleSection title="多图拼图排版" isDark={isDark} contentClassName="pt-3 space-y-3.5">
                  <LiquidSegmented
                    value={style.photoLayoutMode ?? 'single'}
                    onChange={(mode: PhotoLayoutMode) => {
                      setSideStyle(prev => ({
                        ...prev,
                        photoLayoutMode: mode,
                        collageLayout: prev.collageLayout ?? '2h',
                        collageGap: prev.collageGap ?? 10,
                      }));
                      if (mode === 'collage') {
                        setImages(prev => prev.map(item =>
                          Math.abs(item.transform.scale - 0.78) < 0.005 && item.transform.x === 0 && item.transform.y === -15
                            ? { ...item, transform: { ...item.transform, x: 0, y: 0, scale: 1 } }
                            : item
                        ));
                      }
                    }}
                    isDark={isDark}
                    size="xs"
                    options={[
                      { value: 'single', label: '单张照片' },
                      { value: 'collage', label: '多图拼图' },
                    ]}
                  />

                  {(style.photoLayoutMode ?? 'single') === 'collage' && (() => {
                    const currentLayout = style.collageLayout ?? '2h';
                    const slotCount = COLLAGE_LAYOUTS.find(c => c.value === currentLayout)?.slots ?? 2;
                    return (
                      <div className="space-y-3.5">
                        <div>
                          <span className="text-[11px] opacity-65 block mb-1.5">拼图板式</span>
                          <LiquidChipGrid
                            columns={3}
                            value={currentLayout}
                            onChange={(val) => updateSideStyle('collageLayout', val)}
                            isDark={isDark}
                            itemClassName="py-1.5 px-1 text-[11px]"
                            groupId="cal-collage-layout"
                            options={COLLAGE_LAYOUTS.map(c => ({ value: c.value, label: c.label }))}
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[10px] opacity-70 mb-2">
                            <span>拼图间距</span>
                            <span className="font-mono">{style.collageGap ?? 10}px</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="40"
                            step="1"
                            value={style.collageGap ?? 10}
                            onChange={(e) => updateSideStyle('collageGap', parseInt(e.target.value))}
                            className={sliderClass}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px] opacity-65">
                          <span>按暂存区前 {slotCount} 张排入（点击画布格子可单独拖动缩放）</span>
                          {images.length < slotCount && (
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className={`shrink-0 px-2 py-0.5 rounded-[6px] inline-flex items-center gap-0.5 ${theme.btnBg}`}
                            >
                              <Plus size={10} /> 补图
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </CollapsibleSection>

                <CollapsibleSection
                  title="大小与位置"
                  isDark={isDark}
                  rightExtra={
                    <div className="flex items-center gap-1.5">
                      {images.length > 1 && (
                        <button type="button" onClick={applyTransformToAll} className={`text-[10px] px-2 py-0.5 rounded-[6px] ${theme.btnBg}`}>
                          应用全部
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => updateCurrentTransform({ x: 0, y: 0, scale: 1, rotation: 0 })}
                        className={`text-[10px] px-2 py-0.5 rounded-[6px] ${theme.btnBg}`}
                      >
                        铺满
                      </button>
                    </div>
                  }
                  contentClassName="pt-3 space-y-4"
                >
                  <LiquidSegmented
                    value={style.photoFit}
                    onChange={(val) => updateSideStyle('photoFit', val)}
                    isDark={isDark}
                    size="xs"
                    options={[
                      { value: 'cover', label: '填充比例' },
                      { value: 'contain', label: '完整原图' },
                    ]}
                  />

                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>图片缩放</span>
                      <span className="font-mono">{Math.round(currentTransform.scale * 100)}%</span>
                    </div>
                    <input type="range" min="0.15" max="2.5" step="0.01" value={currentTransform.scale} onChange={(e) => updateCurrentTransform({ scale: parseFloat(e.target.value) })} className={sliderClass} />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>水平偏移</span>
                      <span className="font-mono">{Math.round(currentTransform.x)}%</span>
                    </div>
                    <input type="range" min="-80" max="80" step="1" value={currentTransform.x} onChange={(e) => updateCurrentTransform({ x: parseFloat(e.target.value) })} className={sliderClass} />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>垂直偏移</span>
                      <span className="font-mono">{Math.round(currentTransform.y)}%</span>
                    </div>
                    <input type="range" min="-80" max="80" step="1" value={currentTransform.y} onChange={(e) => updateCurrentTransform({ y: parseFloat(e.target.value) })} className={sliderClass} />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>旋转角度</span>
                      <span className="font-mono">{Math.round(currentTransform.rotation)}°</span>
                    </div>
                    <input type="range" min="-45" max="45" step="0.5" value={currentTransform.rotation} onChange={(e) => updateCurrentTransform({ rotation: parseFloat(e.target.value) })} className={sliderClass} />
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title="样式与滤镜" isDark={isDark} contentClassName="pt-3 space-y-4">
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>圆角</span>
                      <span className="font-mono">{style.photoRadius}px</span>
                    </div>
                    <input type="range" min="0" max="100" step="1" value={style.photoRadius} onChange={(e) => updateSideStyle('photoRadius', parseInt(e.target.value))} className={sliderClass} />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>相框白边</span>
                      <span className="font-mono">{style.photoBorder}px</span>
                    </div>
                    <input type="range" min="0" max="60" step="1" value={style.photoBorder} onChange={(e) => updateSideStyle('photoBorder', parseInt(e.target.value))} className={sliderClass} />
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span>拍立得宽底边</span>
                      <GlassSwitch
                        checked={style.polaroidBottom}
                        onChange={(next) => updateSideStyle('polaroidBottom', next)}
                        isDark={isDark}
                        ariaLabel="拍立得宽底边"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="opacity-70">边框色</span>
                      <GlassColorPicker
                        value={style.photoBorderColor}
                        onChange={(val) => updateSideStyle('photoBorderColor', val)}
                        isDark={isDark}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>阴影强度</span>
                      <span className="font-mono">{Math.round(style.photoShadow * 100)}%</span>
                    </div>
                    <input type="range" min="0" max="0.7" step="0.02" value={style.photoShadow} onChange={(e) => updateSideStyle('photoShadow', parseFloat(e.target.value))} className={sliderClass} />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>蒙版压暗</span>
                      <span className="font-mono">{Math.round(style.photoOverlayOpacity * 100)}%</span>
                    </div>
                    <input type="range" min="0" max="0.7" step="0.02" value={style.photoOverlayOpacity} onChange={(e) => updateSideStyle('photoOverlayOpacity', parseFloat(e.target.value))} className={sliderClass} />
                  </div>

                  <LiquidChipGrid
                    columns={4}
                    value={style.photoFilter}
                    onChange={(val) => updateSideStyle('photoFilter', val)}
                    isDark={isDark}
                    itemClassName="py-1.5 px-1 text-[11px]"
                    groupId="cal-photo-filter"
                    options={PHOTO_FILTERS.map(f => ({ value: f.id, label: f.name }))}
                  />
                </CollapsibleSection>
              </>
            )}

            {/* --- TAB: 尺寸 --- */}
            {sidebarTab === 'size' && (
              <>
                {calendarMode === 'daily' ? (
                  <CollapsibleSection title="固定尺寸" isDark={isDark} noDivider contentClassName="pt-3 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Lock size={14} /> 日历模式已固定尺寸
                    </div>
                    <p className="text-sm font-mono font-bold">{DAILY_FIXED_SIZE.mmLabel}</p>
                    <p className="text-[11px] opacity-60">输出分辨率 {DAILY_FIXED_SIZE.w} × {DAILY_FIXED_SIZE.h} 像素，适合实体打印</p>
                  </CollapsibleSection>
                ) : (
                  <>
                    <CollapsibleSection title="预设比例" isDark={isDark} noDivider contentClassName="pt-3 space-y-3">
                      <div className="grid grid-cols-4 gap-2">
                        {SIZE_PRESETS.map((preset) => {
                          const isActive = !isCustomSize && sizePresetId === preset.id;
                          const currentW = isActive ? monthlySize.w : preset.w;
                          const currentH = isActive ? monthlySize.h : preset.h;
                          const ratio = currentW / currentH;
                          const isLandscape = ratio >= 1;
                          return (
                            <button
                              key={preset.id}
                              onClick={() => handlePresetSize(preset)}
                              className={`py-2 px-1 rounded-[8px] text-[10px] font-semibold transition-colors flex flex-col items-center justify-center gap-1 min-h-[54px] ${
                                isActive
                                  ? theme.activeTab
                                  : `${theme.btnBg} ${theme.textMain}`
                              }`}
                            >
                              <div className="w-4 h-4 flex items-center justify-center">
                                <div
                                  className={`border-2 rounded-[1.5px] ${isActive ? 'border-current' : 'border-current opacity-45'}`}
                                  style={{ aspectRatio: `${ratio}`, width: isLandscape ? '100%' : 'auto', height: !isLandscape ? '100%' : 'auto' }}
                                />
                              </div>
                              <span className="scale-90 whitespace-nowrap">{preset.ratioLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    </CollapsibleSection>

                    <CollapsibleSection
                      title="自定义比例尺寸"
                      isDark={isDark}
                      rightExtra={<span className="text-[10px] opacity-55 tabular-nums">{monthlySize.w} × {monthlySize.h} px</span>}
                      contentClassName="pt-3 space-y-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="number" min="1" max="6000" value={customRatioW}
                          onChange={(e) => {
                            const v = Math.max(1, parseInt(e.target.value) || 1);
                            setCustomRatioW(v); setIsCustomSize(true); applyCustomRatio(v, customRatioH);
                          }}
                          className={`flex-1 h-9 px-2.5 rounded-[10px] ${theme.bgInput} text-xs text-center tabular-nums`}
                        />
                        <span className="opacity-50 text-xs">:</span>
                        <input
                          type="number" min="1" max="6000" value={customRatioH}
                          onChange={(e) => {
                            const v = Math.max(1, parseInt(e.target.value) || 1);
                            setCustomRatioH(v); setIsCustomSize(true); applyCustomRatio(customRatioW, v);
                          }}
                          className={`flex-1 h-9 px-2.5 rounded-[10px] ${theme.bgInput} text-xs text-center tabular-nums`}
                        />
                        <button
                          onClick={() => {
                            setCustomRatioW(customRatioH); setCustomRatioH(customRatioW);
                            setMonthlySize(prev => ({ w: prev.h, h: prev.w }));
                          }}
                          className={`h-9 px-3 rounded-[10px] ${theme.btnBg} text-xs whitespace-nowrap`}
                        >
                          互换
                        </button>
                      </div>
                    </CollapsibleSection>
                  </>
                )}

                <CollapsibleSection title="卡片底色与纸纹" isDark={isDark} contentClassName="pt-3 space-y-3">
                  <div className="grid grid-cols-4 gap-2">
                    {CARD_BG_SWATCHES.map(sw => (
                      <button
                        key={sw.color}
                        onClick={() => updateSideStyle('bgColor', sw.color)}
                        className={`p-1.5 rounded-[8px] flex flex-col items-center gap-1 transition-colors border-[1.5px] ${
                          style.bgColor.toLowerCase() === sw.color.toLowerCase()
                            ? (isDark ? 'bg-white/[0.14] border-white/75' : 'bg-black/[0.08] border-[#141416]')
                            : `border-transparent ${theme.bgItem} hover:opacity-90`
                        }`}
                      >
                        <div className="w-full h-5 rounded-[5px] border border-black/10" style={{ backgroundColor: sw.color }} />
                        <span className="text-[10px] opacity-75">{sw.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs">自定义底色</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono opacity-60">{style.bgColor.toUpperCase()}</span>
                      <GlassColorPicker
                        value={style.bgColor}
                        onChange={(val) => updateSideStyle('bgColor', val)}
                        isDark={isDark}
                      />
                    </div>
                  </div>

                  <LiquidSegmented
                    value={style.cardTexture}
                    onChange={(val) => updateSideStyle('cardTexture', val)}
                    isDark={isDark}
                    size="xs"
                    options={[
                      { value: 'none', label: '纯色' },
                      { value: 'paper', label: '棉纸' },
                      { value: 'dots', label: '点阵' },
                      { value: 'grid', label: '方格' },
                      { value: 'kraft', label: '牛皮' },
                    ]}
                  />
                  {style.cardTexture !== 'none' && (
                    <div className="pt-1">
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>纹理强度</span>
                        <span>{Math.round(style.textureOpacity * 100)}%</span>
                      </div>
                      <input type="range" min="0.1" max="1" step="0.05" value={style.textureOpacity} onChange={(e) => updateSideStyle('textureOpacity', parseFloat(e.target.value))} className={sliderClass} />
                    </div>
                  )}
                </CollapsibleSection>

                <CollapsibleSection title="导出格式" isDark={isDark} contentClassName="pt-3 space-y-2.5">
                  <LiquidSegmented
                    value={exportFormat}
                    onChange={setExportFormat}
                    isDark={isDark}
                    size="xs"
                    options={[
                      { value: 'image/jpeg', label: 'JPG' },
                      { value: 'image/png', label: 'PNG' },
                    ]}
                  />
                  <p className="text-[10px] opacity-55 leading-relaxed">
                    如需合并导出多页 PDF，请先存入「仓库」，再于仓库内选择 300–600 DPI 或无损预设导出。
                  </p>
                </CollapsibleSection>
              </>
            )}

            {/* --- TAB: 效果 --- */}
            {sidebarTab === 'art' && (
              <>
                <CollapsibleSection
                  title="ASCII 效果"
                  isDark={isDark}
                  defaultOpen={false}
                  noDivider
                  contentClassName="pt-3 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => updateAsciiCard('enabled', !asciiCard.enabled)}
                      className={`flex-1 h-8 rounded-[10px] text-[11px] font-semibold transition-colors border ${
                        asciiCard.enabled
                          ? theme.activeTab
                          : `${theme.border} ${theme.btnBg}`
                      }`}
                    >
                      {asciiCard.enabled ? '已开启 ASCII 效果' : '开启 ASCII 效果'}
                    </button>
                    <button
                      type="button"
                      onClick={() => patchAsciiCard(randomizeAsciiCardSettings(asciiCard))}
                      className={`h-8 px-2.5 rounded-[10px] text-[11px] inline-flex items-center gap-1 border ${theme.border} ${theme.btnBg}`}
                      title="随机生成一组 ASCII 参数"
                    >
                      <RefreshCw size={12} /> 随机
                    </button>
                    <button
                      type="button"
                      onClick={() => patchAsciiCard({ ...DEFAULT_ASCII_CARD_SETTINGS, enabled: asciiCard.enabled })}
                      disabled={!asciiCard.enabled}
                      className={`h-8 px-2.5 rounded-[10px] text-[11px] border disabled:opacity-40 disabled:pointer-events-none ${theme.border} ${theme.btnBg}`}
                      title="重置为默认参数"
                    >
                      重置
                    </button>
                  </div>

                  <div
                    aria-disabled={!asciiCard.enabled}
                    className={`space-y-4 transition-all duration-200 ${
                      asciiCard.enabled ? '' : 'opacity-40 grayscale pointer-events-none select-none'
                    }`}
                  >
                    <div>
                      <div className="mb-1.5">
                        <span className="text-[11px] opacity-65">字符预设</span>
                      </div>
                      <div className="grid grid-cols-6 gap-1">
                        {ASCII_CARD_PRESETS.map(p => {
                          const active = asciiCard.activePreset === p.name;
                          return (
                            <button
                              key={p.name}
                              type="button"
                              disabled={!asciiCard.enabled}
                              onClick={() => patchAsciiCard({ activePreset: p.name, charSet: p.chars })}
                              className={`py-1.5 px-1 rounded-[8px] text-[10px] border transition-colors truncate ${
                                active
                                  ? theme.activeTab
                                  : `${theme.border} ${theme.btnBg} opacity-80 hover:opacity-100`
                              }`}
                              title={p.chars}
                            >
                              {p.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-1.5">
                        <span>自定义字符集</span>
                      </div>
                      <input
                        type="text"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.charSet}
                        onChange={(e) => patchAsciiCard({ charSet: e.target.value, activePreset: null })}
                        placeholder="输入字符序列，如  .:-=+*#%@"
                        className={`w-full h-8 px-2.5 rounded-[8px] text-[11px] font-mono ${theme.bgInput}`}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-1.5">
                        <span>分布模式</span>
                        <span className="opacity-60">
                          {ASCII_DISTRIBUTION_OPTIONS.find(o => o.value === asciiCard.distribution)?.info}
                        </span>
                      </div>
                      <LiquidSegmented
                        value={asciiCard.distribution}
                        onChange={(val: AsciiDistribution) => updateAsciiCard('distribution', val)}
                        isDark={isDark}
                        size="xs"
                        options={ASCII_DISTRIBUTION_OPTIONS.map(o => ({ value: o.value, label: o.label }))}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>字符密度</span>
                        <span className="font-mono">{asciiCard.density.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min="2"
                        max="36"
                        step="0.5"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.density}
                        onChange={(e) => updateAsciiCard('density', parseFloat(e.target.value))}
                        className={sliderClass}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>字符大小</span>
                        <span className="font-mono">{asciiCard.fontSize.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min="4"
                        max="48"
                        step="0.5"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.fontSize}
                        onChange={(e) => updateAsciiCard('fontSize', parseFloat(e.target.value))}
                        className={sliderClass}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>对比度</span>
                        <span className="font-mono">{asciiCard.contrast.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="6"
                        step="0.05"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.contrast}
                        onChange={(e) => updateAsciiCard('contrast', parseFloat(e.target.value))}
                        className={sliderClass}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>发光强度</span>
                        <span className="font-mono">{Math.round(asciiCard.glow)}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="50"
                        step="1"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.glow}
                        onChange={(e) => updateAsciiCard('glow', parseInt(e.target.value))}
                        className={sliderClass}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>亮度下限</span>
                        <span className="font-mono">{Math.round(asciiCard.minBrightness * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="0.98"
                        step="0.01"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.minBrightness}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          patchAsciiCard({
                            minBrightness: v,
                            maxBrightness: Math.max(v + 0.02, asciiCard.maxBrightness),
                          });
                        }}
                        className={sliderClass}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>亮度上限</span>
                        <span className="font-mono">{Math.round(asciiCard.maxBrightness * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0.02"
                        max="1"
                        step="0.01"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.maxBrightness}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          patchAsciiCard({
                            maxBrightness: v,
                            minBrightness: Math.min(asciiCard.minBrightness, v - 0.02),
                          });
                        }}
                        className={sliderClass}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>字符不透明度</span>
                        <span className="font-mono">{Math.round(asciiCard.opacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.02"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.opacity}
                        onChange={(e) => updateAsciiCard('opacity', parseFloat(e.target.value))}
                        className={sliderClass}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] opacity-70 mb-2">
                        <span>原卡片透明度</span>
                        <span className="font-mono">{Math.round(asciiCard.bgOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.02"
                        disabled={!asciiCard.enabled}
                        value={asciiCard.bgOpacity}
                        onChange={(e) => updateAsciiCard('bgOpacity', parseFloat(e.target.value))}
                        className={sliderClass}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span>显示原卡片</span>
                        <GlassSwitch
                          disabled={!asciiCard.enabled}
                          checked={asciiCard.showSource}
                          onChange={(next) => updateAsciiCard('showSource', next)}
                          isDark={isDark}
                          ariaLabel="显示原卡片"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>反转明暗映射</span>
                        <GlassSwitch
                          disabled={!asciiCard.enabled}
                          checked={asciiCard.invert}
                          onChange={(next) => updateAsciiCard('invert', next)}
                          isDark={isDark}
                          ariaLabel="反转明暗映射"
                        />
                      </div>
                    </div>

                    <div className="pt-1 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] opacity-70">字符着色模式</span>
                        <div className={asciiCard.useImageColor ? 'opacity-35 pointer-events-none' : ''}>
                          <GlassColorPicker
                            value={asciiCard.color}
                            onChange={(c) => updateAsciiCard('color', c)}
                            isDark={isDark}
                          />
                        </div>
                      </div>
                      <LiquidSegmented
                        value={asciiCard.useImageColor ? 'image' : 'mono'}
                        onChange={(val: 'image' | 'mono') => updateAsciiCard('useImageColor', val === 'image')}
                        isDark={isDark}
                        size="xs"
                        options={[
                          { value: 'mono', label: '自定义单色' },
                          { value: 'image', label: '随卡片取色' },
                        ]}
                      />
                      <div
                        className={`space-y-4 transition-all ${
                          asciiCard.useImageColor ? '' : 'opacity-45 pointer-events-none'
                        }`}
                      >
                        <div>
                          <div className="flex justify-between text-[10px] opacity-70 mb-2">
                            <span>色彩饱和度</span>
                            <span className="font-mono">{Math.round(asciiCard.colorSaturation * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="2"
                            step="0.05"
                            disabled={!asciiCard.enabled || !asciiCard.useImageColor}
                            value={asciiCard.colorSaturation}
                            onChange={(e) => updateAsciiCard('colorSaturation', parseFloat(e.target.value))}
                            className={sliderClass}
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] opacity-70 mb-2">
                            <span>色彩不透明度</span>
                            <span className="font-mono">{Math.round(asciiCard.colorOpacity * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min="0.1"
                            max="1"
                            step="0.02"
                            disabled={!asciiCard.enabled || !asciiCard.useImageColor}
                            value={asciiCard.colorOpacity}
                            onChange={(e) => updateAsciiCard('colorOpacity', parseFloat(e.target.value))}
                            className={sliderClass}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="pt-1 space-y-4">
                      <div className="text-[10px] opacity-60">附加质感（故障 / 网点 / 颗粒 / 扫描线）</div>
                      <div>
                        <div className="flex justify-between text-[10px] opacity-70 mb-2">
                          <span>故障错位</span>
                          <span className="font-mono">{Math.round(asciiCard.glitchAmount * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="0.8"
                          step="0.02"
                          disabled={!asciiCard.enabled}
                          value={asciiCard.glitchAmount}
                          onChange={(e) => updateAsciiCard('glitchAmount', parseFloat(e.target.value))}
                          className={sliderClass}
                        />
                      </div>

                      <div
                        className={`space-y-4 transition-all ${
                          asciiCard.glitchAmount > 0 ? '' : 'opacity-45 pointer-events-none'
                        }`}
                      >
                        <div>
                          <div className="flex justify-between text-[10px] opacity-70 mb-2">
                            <span>故障块大小</span>
                            <span className="font-mono">{asciiCard.glitchSize}</span>
                          </div>
                          <input
                            type="range"
                            min="12"
                            max="100"
                            step="2"
                            disabled={!asciiCard.enabled || asciiCard.glitchAmount <= 0}
                            value={asciiCard.glitchSize}
                            onChange={(e) => updateAsciiCard('glitchSize', parseInt(e.target.value))}
                            className={sliderClass}
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] opacity-70 mb-2">
                            <span>故障种子</span>
                            <span className="font-mono">{asciiCard.glitchSeed}</span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="100"
                            step="1"
                            disabled={!asciiCard.enabled || asciiCard.glitchAmount <= 0}
                            value={asciiCard.glitchSeed}
                            onChange={(e) => updateAsciiCard('glitchSeed', parseInt(e.target.value))}
                            className={sliderClass}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span>故障块反相</span>
                          <GlassSwitch
                            disabled={!asciiCard.enabled || asciiCard.glitchAmount <= 0}
                            checked={asciiCard.glitchInvert}
                            onChange={(next) => updateAsciiCard('glitchInvert', next)}
                            isDark={isDark}
                            ariaLabel="故障块反相"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-[10px] opacity-70 mb-2">
                          <span>网点半调</span>
                          <span className="font-mono">{Math.round(asciiCard.halftone * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.02"
                          disabled={!asciiCard.enabled}
                          value={asciiCard.halftone}
                          onChange={(e) => updateAsciiCard('halftone', parseFloat(e.target.value))}
                          className={sliderClass}
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[10px] opacity-70 mb-2">
                          <span>噪点颗粒</span>
                          <span className="font-mono">{Math.round(asciiCard.grain * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.02"
                          disabled={!asciiCard.enabled}
                          value={asciiCard.grain}
                          onChange={(e) => updateAsciiCard('grain', parseFloat(e.target.value))}
                          className={sliderClass}
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[10px] opacity-70 mb-2">
                          <span>扫描线</span>
                          <span className="font-mono">{Math.round(asciiCard.scanlines * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.02"
                          disabled={!asciiCard.enabled}
                          value={asciiCard.scanlines}
                          onChange={(e) => updateAsciiCard('scanlines', parseFloat(e.target.value))}
                          className={sliderClass}
                        />
                      </div>
                    </div>
                  </div>
                </CollapsibleSection>

                <CollapsibleSection title="边缘拼贴造型" isDark={isDark}>
                  <LiquidChipGrid
                    columns={3}
                    value={style.edgeStyle}
                    onChange={(val) => updateSideStyle('edgeStyle', val)}
                    isDark={isDark}
                    itemClassName="py-2 px-1 text-[11px]"
                    groupId="cal-edge-style"
                    options={[
                      { value: 'normal', label: '常规' },
                      { value: 'circle', label: '圆形镂空' },
                      { value: 'torn', label: '四边撕纸' },
                      { value: 'torn_bottom', label: '底边撕纸' },
                      { value: 'stamp', label: '邮票锯齿' },
                      { value: 'film', label: '胶片齿孔' },
                    ]}
                  />
                </CollapsibleSection>

                <CollapsibleSection title="和纸胶带" isDark={isDark} contentClassName="pt-3 space-y-2.5">
                  <LiquidChipGrid
                    columns={5}
                    value={style.tapeStyle}
                    onChange={(val) => updateSideStyle('tapeStyle', val)}
                    isDark={isDark}
                    itemClassName="py-1.5 px-1 text-[11px]"
                    groupId="cal-tape-style"
                    options={[
                      { value: 'none', label: '无' },
                      { value: 'top', label: '顶部' },
                      { value: 'diagonal', label: '对角' },
                      { value: 'corners', label: '四角' },
                      { value: 'sides', label: '两侧' },
                    ]}
                  />
                  {style.tapeStyle !== 'none' && (
                    <div className="flex items-center gap-2 pt-1">
                      {TAPE_SWATCHES.map(col => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => updateSideStyle('tapeColor', col)}
                          className={`w-7 h-7 rounded-[8px] border-[1.5px] shrink-0 transition-colors ${style.tapeColor === col ? (isDark ? 'border-white ring-1 ring-inset ring-white/50' : 'border-[#141416] ring-1 ring-inset ring-[#141416]/35') : (isDark ? 'border-white/[0.15]' : 'border-black/[0.12]')}`}
                          style={{ backgroundColor: col }}
                        />
                      ))}
                      <div className={`w-px h-5 mx-0.5 shrink-0 ${isDark ? 'bg-white/15' : 'bg-black/15'}`} />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <GlassColorPicker
                          value={style.tapeColor}
                          onChange={(val) => updateSideStyle('tapeColor', val)}
                          isDark={isDark}
                        />
                        <span className="text-[10px] opacity-60 whitespace-nowrap">自定义</span>
                      </div>
                    </div>
                  )}
                </CollapsibleSection>

                <CollapsibleSection title="装饰印章与元素" isDark={isDark} contentClassName="pt-3 space-y-2.5">
                  <LiquidChipGrid
                    columns={5}
                    value={style.stampStyle}
                    onChange={(val) => updateSideStyle('stampStyle', val)}
                    isDark={isDark}
                    itemClassName="py-1.5 px-1 text-[11px]"
                    groupId="cal-stamp-style"
                    options={[
                      { value: 'none', label: '无' },
                      { value: 'postmark', label: '邮戳' },
                      { value: 'paperclip', label: '回形针' },
                      { value: 'viewfinder', label: '取景框' },
                      { value: 'star', label: '星芒' },
                    ]}
                  />
                  {style.stampStyle !== 'none' && (
                    <div className="flex items-center justify-between py-1">
                      <span className="text-[11px]">装饰颜色</span>
                      <GlassColorPicker
                        value={style.stampColor}
                        onChange={(val) => updateSideStyle('stampColor', val)}
                        isDark={isDark}
                      />
                    </div>
                  )}
                </CollapsibleSection>

                <CollapsibleSection title="氛围光影" isDark={isDark} contentClassName="pt-3 space-y-4">
                  <LiquidChipGrid
                    columns={4}
                    value={style.lightLeak}
                    onChange={(val) => updateSideStyle('lightLeak', val)}
                    isDark={isDark}
                    itemClassName="py-1.5 px-1 text-[11px]"
                    groupId="cal-light-leak"
                    options={[
                      { value: 'none', label: '无漏光' },
                      { value: 'warm', label: '暖橙' },
                      { value: 'crimson', label: '绯红' },
                      { value: 'lavender', label: '柔紫' },
                    ]}
                  />
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>胶片颗粒</span>
                      <span>{Math.round(style.grain * 100)}%</span>
                    </div>
                    <input type="range" min="0" max="0.8" step="0.02" value={style.grain} onChange={(e) => updateSideStyle('grain', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] opacity-70 mb-2">
                      <span>暗角</span>
                      <span>{Math.round(style.vignette * 100)}%</span>
                    </div>
                    <input type="range" min="0" max="0.7" step="0.02" value={style.vignette} onChange={(e) => updateSideStyle('vignette', parseFloat(e.target.value))} className={sliderClass} />
                  </div>
                </CollapsibleSection>
              </>
            )}
          </div>
        </aside>

        {/* RIGHT PREVIEW */}
        <main
          className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative rounded-none overflow-hidden transition-all items-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) processFiles(Array.from(e.dataTransfer.files));
          }}
        >
          {/* Preview frosted glass backdrop — stops above the open mobile queue so the queue blurs the raw wallpaper identically to <aside> */}
          <div
            aria-hidden="true"
            className="absolute -top-14 inset-x-0 pointer-events-none z-0"
            style={{
              ...glassPreviewStyle(isDark),
              bottom:
                !isDesktopViewport && images.length > 0 && isMobileQueueOpen
                  ? `${mobileQueueCutPx}px`
                  : '0px',
            }}
          />

          {/* Action Bar + Drag Target Switcher above Preview */}
          <div className="relative flex w-full items-center justify-between px-1.5 sm:px-3 lg:px-5 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] pb-1 lg:pt-4 lg:pb-2 gap-1 sm:gap-2 lg:gap-3 shrink-0 z-30 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 lg:gap-2 shrink-0">
              <div className="shrink-0">
                <LiquidSegmented
                  value={dragTarget}
                  onChange={setDragTarget}
                  isDark={isDark}
                  fullWidth={false}
                  size="xs"
                  heightClass="h-8"
                  optionPadClass="px-[3px] min-[380px]:px-1 min-[420px]:px-1.5 sm:px-2 text-[10px] sm:text-[11px]"
                  options={[
                    { value: 'auto', label: '智能拖动' },
                    { value: 'photo', label: '调整图片' },
                    { value: 'calendar', label: calendarMode === 'daily' ? '调整日期' : '调整月历' },
                  ]}
                />
              </div>
              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  className={`h-8 w-[26px] min-[400px]:w-7 sm:w-auto sm:px-2 lg:px-2.5 rounded-[8px] font-medium text-xs inline-flex items-center justify-center gap-1 leading-none whitespace-nowrap disabled:opacity-35 disabled:pointer-events-none ${theme.btnBg}`}
                  title="撤销 (Ctrl/Cmd+Z)"
                  aria-label="撤销"
                >
                  <Undo2 size={13} />
                  <span className="hidden sm:inline">撤销</span>
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!canRedo}
                  className={`h-8 w-[26px] min-[400px]:w-7 sm:w-auto sm:px-2 lg:px-2.5 rounded-[8px] font-medium text-xs inline-flex items-center justify-center gap-1 leading-none whitespace-nowrap disabled:opacity-35 disabled:pointer-events-none ${theme.btnBg}`}
                  title="重做 (Ctrl/Cmd+Shift+Z)"
                  aria-label="重做"
                >
                  <Redo2 size={13} />
                  <span className="hidden sm:inline">重做</span>
                </button>
              </div>
            </div>

            {embedded && (
              <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => { setVaultTab(calendarMode); setIsVaultOpen(true); }}
                  className={`h-8 px-1.5 sm:px-2.5 lg:px-3 rounded-[8px] font-medium text-xs inline-flex items-center gap-0.5 sm:gap-1.5 leading-none whitespace-nowrap ${theme.btnBg}`}
                  title="打开缓存仓库"
                  aria-label="打开缓存仓库"
                >
                  <Archive size={13} />
                  <span className="hidden sm:inline">仓库</span>
                  {vaultItems.length > 0 && (
                    <span className="h-3.5 sm:h-4 min-w-[14px] sm:min-w-[16px] px-0.5 sm:px-1 text-[9px] sm:text-[10px] font-semibold rounded bg-black/10 dark:bg-white/15 inline-flex items-center justify-center leading-none tabular-nums">
                      {vaultItems.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSaveCurrentToVault}
                  disabled={isProcessing}
                  className={`h-8 w-[26px] min-[400px]:w-7 sm:w-auto sm:px-2.5 lg:px-3 rounded-[8px] font-medium text-xs inline-flex items-center justify-center gap-1.5 leading-none whitespace-nowrap disabled:opacity-45 ${theme.btnBg}`}
                  title="将当前卡片存入仓库"
                  aria-label="将当前卡片存入仓库"
                >
                  <Save size={13} />
                  <span className="hidden sm:inline">存入</span>
                </button>
                {images.length > 1 && (
                  <button
                    type="button"
                    onClick={handleBatchSaveToVault}
                    disabled={isProcessing}
                    className={`hidden md:inline-flex h-8 px-2.5 lg:px-3 rounded-[8px] font-medium text-xs items-center gap-1.5 leading-none whitespace-nowrap disabled:opacity-45 ${theme.btnBg}`}
                    title="将所有已上传卡片存入仓库"
                  >
                    <Save size={13} />
                    <span>批量存入</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadCurrent}
                  disabled={isProcessing}
                  className={`h-8 w-[26px] min-[400px]:w-7 sm:w-auto sm:px-2.5 lg:px-3 rounded-[8px] font-medium text-xs inline-flex items-center justify-center gap-1.5 leading-none whitespace-nowrap disabled:opacity-45 ${theme.btnBg}`}
                  title="导出当前"
                  aria-label="导出当前"
                >
                  {isProcessing && !exportProgress ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                  <span className="hidden sm:inline">导出</span>
                </button>
                {images.length > 1 && (
                  <button
                    type="button"
                    onClick={handleBatchExport}
                    disabled={isProcessing}
                    className={`h-8 px-1.5 sm:px-3 lg:px-3.5 rounded-[8px] font-medium text-[10px] sm:text-xs inline-flex items-center gap-0.5 sm:gap-1 leading-none whitespace-nowrap disabled:opacity-45 ${theme.primaryBtnBg}`}
                    title="批量导出 ZIP"
                  >
                    {isProcessing ? <Loader2 size={11} className="animate-spin" /> : <Download size={11} />}
                    <span>
                      {isProcessing && exportProgress ? exportProgress : `ZIP(${images.length})`}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 w-full min-h-0 relative z-10 flex items-center justify-center p-2 pt-0.5 lg:p-8 lg:pt-2">
            <div
              ref={canvasWrapRef}
              className={`relative group/canvas rounded-xl overflow-hidden ${
                activeDragLayer
                  ? 'cursor-grabbing'
                  : hoveredDay || hoveredPhoto
                    ? 'cursor-pointer'
                    : 'cursor-grab'
              }`}
              style={{
                maxHeight: '100%',
                maxWidth: '100%',
                aspectRatio: `${canvasSize.w}/${canvasSize.h}`,
                boxShadow: '0 14px 40px -8px rgba(0, 0, 0, 0.35)',
                touchAction: 'none',
              }}
              onMouseDown={(e) => startDrag(e.clientX, e.clientY)}
              onMouseMove={(e) => moveDrag(e.clientX, e.clientY)}
              onMouseUp={(e) => endDrag(e.clientX, e.clientY)}
              onMouseLeave={() => {
                setHoveredDay(null);
                setHoveredPhoto(false);
                setIsNearCornerActions(false);
                endDrag();
              }}
              onTouchStart={(e) => {
                if (e.touches.length === 1) startDrag(e.touches[0].clientX, e.touches[0].clientY);
              }}
              onTouchMove={(e) => {
                if (e.touches.length === 1 && activeDragLayer) {
                  if (e.cancelable) e.preventDefault();
                  moveDrag(e.touches[0].clientX, e.touches[0].clientY);
                }
              }}
              onTouchEnd={(e) => {
                const t = e.changedTouches[0];
                endDrag(t?.clientX, t?.clientY);
              }}
              onWheel={handleCanvasWheel}
            >
              <canvas
                ref={canvasRef}
                width={previewDims.w}
                height={previewDims.h}
                className="w-full h-full object-contain block"
              />

              {subLabelMenu && (
                <div
                  style={{
                    left: `${subLabelMenu.pctX}%`,
                    top: `${subLabelMenu.pctY}%`,
                    transform: 'translate(-50%, calc(-100% - 10px))',
                    ...glassDropdownStyle(isDark),
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  className="absolute z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-[11px] whitespace-nowrap shadow-xl"
                >
                  <span className="opacity-75 font-medium max-w-[110px] truncate">{subLabelMenu.label}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const { dateKey, label } = subLabelMenu;
                      const prevList = style.excludedSubLabelDates || [];
                      if (!prevList.includes(dateKey)) {
                        updateBaseStyle('excludedSubLabelDates', [...prevList, dateKey]);
                      }
                      setSubLabelMenu(null);
                      showToast(`已隐藏「${label}」`);
                    }}
                    className={`px-2 py-0.5 rounded-[6px] text-[10px] font-medium transition-colors ${
                      isDark ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-black/10 hover:bg-black/20 text-black'
                    }`}
                  >
                    不显示
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubLabelMenu(null)}
                    className={`p-0.5 rounded-[6px] opacity-60 hover:opacity-100 ${
                      isDark ? 'hover:bg-white/10' : 'hover:bg-black/10'
                    }`}
                    title="取消"
                  >
                    <X size={12} />
                  </button>
                </div>
              )}

              <div
                onMouseEnter={() => setIsNearCornerActions(true)}
                className={`absolute bottom-3 right-3 flex gap-2 z-20 transition-all duration-300 ease-out focus-within:opacity-100 focus-within:pointer-events-auto focus-within:translate-y-0 focus-within:scale-100 ${
                  isNearCornerActions
                    ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                    : 'opacity-0 translate-y-1.5 scale-95 pointer-events-none'
                }`}
              >
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const resetScale = activeImage
                      ? computeAdaptiveFitScale(activeImage.width, activeImage.height, canvasSize.w, canvasSize.h, style.photoFit, 0.86)
                      : 0.86;
                    if (calendarMode === 'daily') {
                      updateCurrentTransform({ x: 0, y: 0, scale: resetScale, rotation: 0 });
                      applyDailyPreset(style.dailyPreset);
                    } else {
                      updateCurrentTransform({ x: 0, y: 0, scale: resetScale, rotation: 0 });
                      setBaseStyle(prev => ({ ...prev, calX: 50, calY: 80, headerScale: 1, bodyScale: 1 }));
                    }
                  }}
                  className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                  title="重置位置"
                >
                  <RefreshCw size={15} />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); handleSaveCurrentToVault(); }}
                  className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                  title="存入仓库"
                >
                  <Save size={15} />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); handleDownloadCurrent(); }}
                  className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                  title="下载当前"
                >
                  <Download size={15} />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); handleFullPreview(); }}
                  className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                  title="全屏预览"
                >
                  <Maximize size={15} />
                </button>
              </div>
            </div>
          </div>

          {images.length > 0 && (
            <>
              {/* Desktop fixed bottom thumbnail strip */}
              <div className={`hidden lg:flex relative z-10 w-full px-4 py-2.5 border-t ${theme.border} items-center gap-2 shrink-0`}>
                <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar pr-1">
                  <MotionReorderGroup
                    axis="x"
                    values={images.map(img => img.id)}
                    onReorder={reorderImagesByIds}
                    className="flex items-center gap-2 list-none m-0 p-0"
                  >
                    {images.map((img, idx) => (
                      <MotionReorderItem
                        key={img.id}
                        value={img.id}
                        layout="position"
                        transition={{ type: 'spring', stiffness: 340, damping: 33, mass: 0.85 }}
                        whileDrag={{
                          scale: 1.07,
                          y: -2,
                          boxShadow: '0 10px 24px -4px rgba(0, 0, 0, 0.42)',
                          zIndex: 30,
                        }}
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        onDragStart={() => {
                          thumbDragHappenedRef.current = false;
                        }}
                        onDrag={() => {
                          thumbDragHappenedRef.current = true;
                        }}
                        onDragEnd={() => {
                          setTimeout(() => {
                            thumbDragHappenedRef.current = false;
                          }, 60);
                        }}
                        onClick={() => {
                          if (thumbDragHappenedRef.current) return;
                          setActiveImageId(img.id);
                        }}
                        className={`relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 cursor-grab active:cursor-grabbing select-none transition-colors ${
                          activeImageId === img.id
                            ? (isDark ? 'border-white shadow-md' : 'border-[#141416] shadow-md')
                            : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                        title={`${img.name}（可拖拽调换顺序）`}
                      >
                        <img src={img.thumbSrc} alt={img.name} decoding="async" draggable={false} className="w-full h-full object-cover pointer-events-none" />
                        <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                          {idx + 1}
                        </span>
                        <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-black/65 text-white text-[9px] font-bold font-mono leading-tight py-0.5 text-center">
                          {calendarMode === 'daily' ? `${img.month}/${img.day}` : img.isCover ? '封面' : `${img.month}月`}{sideSuffix}
                        </span>
                      </MotionReorderItem>
                    ))}
                  </MotionReorderGroup>
                </div>
                <div className={`relative z-20 shrink-0 flex items-center pl-2.5 border-l ${theme.border}`}>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className={`shrink-0 w-12 h-12 rounded-lg border border-dashed ${theme.border} ${theme.btnBg} flex items-center justify-center opacity-80 hover:opacity-100`}
                    title="继续添加图片"
                  >
                    <Upload size={16} />
                  </button>
                </div>
              </div>

              {/* Mobile docked floating thumbnail queue overlay (flush bottom, page-matched panel style, horizontal scroll + fluid drag reorder) */}
              <div className="lg:hidden absolute bottom-0 inset-x-0 z-30 flex flex-col items-center pointer-events-none">
                <AnimatePresence mode="wait" initial={false}>
                  {isMobileQueueOpen ? (
                    <motion.div
                      ref={setMobileQueueDrawerNode}
                      key="mobile-queue-open"
                      initial={{ opacity: 0.96 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      style={uiPanelStyle}
                      className={`pointer-events-auto w-full min-w-0 rounded-none border-t border-b-0 ${theme.border}`}
                      data-mobile-ignore-scroll="true"
                    >
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      >
                      <div className={`flex items-center justify-between px-3 py-1.5 border-b ${theme.border}`}>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`text-[11px] font-semibold tabular-nums whitespace-nowrap ${theme.textHighlight}`}>
                            图片列表 ({images.length})
                          </span>
                          {images.length > 1 && (
                            <span className={`text-[10px] truncate ${theme.textMuted}`}>
                              · 长按拖动排序
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsMobileQueueOpen(false)}
                          className={`inline-flex items-center gap-0.5 text-[11px] font-medium px-1.5 py-0.5 rounded-[6px] shrink-0 transition-opacity opacity-80 hover:opacity-100 ${theme.textMain}`}
                          title="收起图片列表"
                          aria-label="收起图片列表"
                        >
                          <span>收起</span>
                          <ChevronDown size={13} />
                        </button>
                      </div>
                      <div className="w-full min-w-0 px-2.5 py-2 flex items-center gap-2">
                        <div
                          ref={mobileQueueScrollRef}
                          onWheel={(e) => {
                            const el = mobileQueueScrollRef.current;
                            if (!el || el.scrollWidth <= el.clientWidth) return;
                            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                              el.scrollLeft += e.deltaY;
                            }
                          }}
                          style={{
                            WebkitOverflowScrolling: 'touch',
                            touchAction: mobileDragId ? 'none' : 'pan-x',
                          }}
                          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden no-scrollbar flex items-center gap-2 select-none pr-1"
                        >
                          {images.map((img, idx) => {
                            const isDraggingThis = mobileDragId === img.id;
                            return (
                              <motion.div
                                key={img.id}
                                ref={(node) => {
                                  if (node) {
                                    mobileThumbElsRef.current.set(img.id, node);
                                  } else {
                                    mobileThumbElsRef.current.delete(img.id);
                                  }
                                }}
                                layout="position"
                                transition={VAULT_REORDER_SPRING}
                                onPointerDown={(e) => handleMobileThumbPointerDown(e, img.id)}
                                onClick={() => {
                                  if (mobileThumbDragHappenedRef.current) return;
                                  setActiveImageId(img.id);
                                }}
                                className={`relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 cursor-grab active:cursor-grabbing select-none transition-[border-color,opacity,transform] ${
                                  isDraggingThis
                                    ? 'opacity-25 scale-95 border-dashed border-current'
                                    : activeImageId === img.id
                                      ? (isDark ? 'border-white shadow-md' : 'border-[#141416] shadow-md')
                                      : 'border-transparent opacity-75'
                                }`}
                                title={`${img.name}（长按或拖动可调换顺序）`}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setActiveImageId(img.id);
                                  }
                                }}
                              >
                                <img
                                  src={img.thumbSrc}
                                  alt={img.name}
                                  decoding="async"
                                  draggable={false}
                                  className="w-full h-full object-cover pointer-events-none select-none"
                                />
                                <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                                  {idx + 1}
                                </span>
                                <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-black/65 text-white text-[9px] font-bold font-mono leading-tight py-0.5 text-center">
                                  {calendarMode === 'daily' ? `${img.month}/${img.day}` : img.isCover ? '封面' : `${img.month}月`}{sideSuffix}
                                </span>
                              </motion.div>
                            );
                          })}
                        </div>
                        <div className={`relative z-20 shrink-0 flex items-center pl-2 border-l ${theme.border}`}>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className={`shrink-0 w-12 h-12 rounded-[8px] border border-dashed ${theme.border} ${theme.btnBg} flex items-center justify-center opacity-80 hover:opacity-100`}
                            title="继续添加图片"
                            aria-label="继续添加图片"
                          >
                            <Upload size={15} />
                          </button>
                        </div>
                      </div>
                      </motion.div>
                    </motion.div>
                  ) : (
                    <motion.button
                      key="mobile-queue-closed"
                      type="button"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      onClick={() => setIsMobileQueueOpen(true)}
                      style={uiPanelStyle}
                      className={`pointer-events-auto h-7 px-3.5 rounded-t-[10px] border-t border-x border-b-0 ${theme.border} inline-flex items-center gap-1.5 text-[11px] font-medium ${theme.textHighlight}`}
                      title="展开图片列表"
                      aria-label="展开图片列表"
                    >
                      <ChevronUp size={13} />
                      <span>图片列表 ({images.length})</span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              {typeof document !== 'undefined' && mobileDragId && mobileDragBox && (() => {
                const draggedIdx = images.findIndex(item => item.id === mobileDragId);
                const draggedItem = draggedIdx >= 0 ? images[draggedIdx] : null;
                if (!draggedItem) return null;
                return createPortal(
                  <motion.div
                    style={{
                      position: 'fixed',
                      left: 0,
                      top: 0,
                      x: mobileGhostX,
                      y: mobileGhostY,
                      width: mobileDragBox.w,
                      height: mobileDragBox.h,
                      zIndex: 120,
                      pointerEvents: 'none',
                      boxShadow: '0 12px 28px -4px rgba(0, 0, 0, 0.45)',
                    }}
                    initial={{ scale: 1 }}
                    animate={{ scale: 1.09 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className={`rounded-[8px] overflow-hidden border-2 ${
                      isDark ? 'border-white' : 'border-[#141416]'
                    }`}
                  >
                    <img
                      src={draggedItem.thumbSrc}
                      alt={draggedItem.name}
                      draggable={false}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-0.5 left-0.5 bg-black/75 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                      {draggedIdx + 1}
                    </span>
                    <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] font-bold font-mono leading-tight py-0.5 text-center">
                      {calendarMode === 'daily' ? `${draggedItem.month}/${draggedItem.day}` : draggedItem.isCover ? '封面' : `${draggedItem.month}月`}{sideSuffix}
                    </span>
                  </motion.div>,
                  document.body
                );
              })()}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default CalendarEditor;
