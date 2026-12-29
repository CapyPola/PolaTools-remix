import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useMotionValue } from 'framer-motion';
import {
  ArrowLeft,
  Film,
  Link2,
  Upload,
  Download,
  Trash2,
  Eye,
  X,
  Loader2,
  Images,
  Split,
  Video,
  ArrowUp,
  ArrowDown,
  Maximize,
  Minimize,
  GripVertical,
  Play,
  Pause,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { MobileDraggableQueue, QUEUE_REORDER_SPRING } from './MobileDraggableQueue';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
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
import { CollapsibleSection } from './CollapsibleSection';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassSwitch } from './GlassSwitch';
import { GlassColorPicker } from './GlassColorPicker';
import { formatBytes } from '../utils/imageFormatEncoders';
import {
  DecodedGifResult,
  GifEncodeFrameInput,
  decodeGifBuffer,
  encodeRgbaFramesToGif,
  videoElementToGif,
  gifFramesToVideoBlob,
} from '../utils/gifCodec';
import { resolveTweetInBrowser } from '../utils/twitterClientResolve';

declare global {
  interface Window {
    JSZip: any;
  }
}

interface CleanVideoPlayerProps extends React.VideoHTMLAttributes<HTMLVideoElement> {
  isDark?: boolean;
  rightInset?: boolean;
}

/**
 * Shadowless, scrim-free video preview player whose minimal controls auto-hide
 * after inactivity both while playing AND while paused.
 */
const CleanVideoPlayer = React.forwardRef<HTMLVideoElement, CleanVideoPlayerProps>(
  ({ className = '', isDark = false, rightInset = false, onLoadedMetadata, onTimeUpdate, onPlay, onPause, ...rest }, ref) => {
    const innerRef = useRef<HTMLVideoElement | null>(null);
    const hideTimerRef = useRef<number | null>(null);
    const [playing, setPlaying] = useState(Boolean(rest.autoPlay));
    const [progress, setProgress] = useState(0);
    const [controlsVisible, setControlsVisible] = useState(false);

    const setVideoRef = useCallback(
      (node: HTMLVideoElement | null) => {
        innerRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLVideoElement | null>).current = node;
        }
      },
      [ref]
    );

    const scheduleAutoHide = useCallback(() => {
      setControlsVisible(true);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
        hideTimerRef.current = null;
      }, 1500);
    }, []);

    useEffect(() => {
      return () => {
        if (hideTimerRef.current !== null) {
          window.clearTimeout(hideTimerRef.current);
        }
      };
    }, []);

    const togglePlay = useCallback(
      (e: React.MouseEvent) => {
        e.stopPropagation();
        const v = innerRef.current;
        if (!v) return;
        if (v.paused) {
          void v.play().catch(() => {});
        } else {
          v.pause();
        }
        scheduleAutoHide();
      },
      [scheduleAutoHide]
    );

    const handleScrub = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        e.stopPropagation();
        const v = innerRef.current;
        if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        v.currentTime = ratio * v.duration;
        setProgress(ratio);
        scheduleAutoHide();
      },
      [scheduleAutoHide]
    );

    return (
      <div
        className="relative w-full h-full flex items-center justify-center group"
        onMouseMove={scheduleAutoHide}
        onMouseLeave={() => {
          if (hideTimerRef.current !== null) {
            window.clearTimeout(hideTimerRef.current);
            hideTimerRef.current = null;
          }
          setControlsVisible(false);
        }}
        onTouchStart={scheduleAutoHide}
      >
        <video
          ref={setVideoRef}
          {...rest}
          controls={false}
          onClick={togglePlay}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              setProgress(v.currentTime / v.duration);
            }
            onLoadedMetadata?.(e);
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              setProgress(v.currentTime / v.duration);
            }
            onTimeUpdate?.(e);
          }}
          onPlay={(e) => {
            setPlaying(true);
            onPlay?.(e);
          }}
          onPause={(e) => {
            setPlaying(false);
            scheduleAutoHide();
            onPause?.(e);
          }}
          className={`w-full h-full object-contain rounded-lg sm:rounded-xl cursor-pointer ${className}`}
        />

        {/* Scrim-free, shadowless minimal controls bar (auto-hides even when paused) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute left-2 bottom-2 sm:left-3 sm:bottom-3 z-10 flex items-center gap-2 transition-opacity duration-200 ease-out ${
            rightInset ? 'right-12 sm:right-14' : 'right-2 sm:right-3'
          } ${
            controlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? '暂停' : '播放'}
            className="w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center shrink-0 text-white/95 hover:text-white bg-transparent border-0 transition-transform active:scale-90"
            style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.45))' }}
          >
            {playing ? <Pause size={14} strokeWidth={2.2} /> : <Play size={14} strokeWidth={2.2} className="translate-x-[0.5px]" />}
          </button>
          <div
            onClick={handleScrub}
            className="flex-1 h-4 flex items-center cursor-pointer"
            role="slider"
            aria-label="播放进度"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className={`w-full h-1 rounded-full overflow-hidden ${isDark ? 'bg-white/30' : 'bg-white/40'}`}>
              <div
                className="h-full rounded-full bg-white transition-[width] duration-75 ease-linear"
                style={{ width: `${Math.max(0, Math.min(100, progress * 100))}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }
);
CleanVideoPlayer.displayName = 'CleanVideoPlayer';

/**
 * Clean transparent generation progress bar (no dark card backdrop, dark text, fixed width).
 */
const GifProgressBar: React.FC<{ label: string; progress: number; isDark: boolean }> = ({
  label,
  progress,
  isDark,
}) => {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 select-none bg-transparent">
      <span className={`text-xs font-medium tracking-wide ${isDark ? 'text-white/90' : 'text-[#141416]'}`}>
        {label}
      </span>
      <div
        className={`w-28 sm:w-36 h-1.5 rounded-full overflow-hidden shrink-0 ${
          isDark ? 'bg-white/15' : 'bg-black/12'
        }`}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-150 ease-out ${
            isDark ? 'bg-white' : 'bg-[#141416]'
          }`}
          style={{ width: `${Math.max(4, pct)}%` }}
        />
      </div>
    </div>
  );
};

type StudioMode = 'twitter' | 'video-to-gif' | 'gif-to-video' | 'images-to-gif' | 'gif-split';

interface GifStudioProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

interface TwitterMediaItem {
  id: string;
  kind: 'gif' | 'video';
  mp4Url: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  proxyUrl: string;
  isDirectSource?: boolean;
}

interface TwitterResolveData {
  statusId: string;
  authorName: string;
  authorHandle: string;
  text: string;
  items: TwitterMediaItem[];
  resolvedViaBrowser?: boolean;
}

interface SourceImageFrame {
  id: string;
  file: File;
  url: string;
  name: string;
}

const CHECKER_BG_STYLE = {
  backgroundImage:
    'url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMUlEQVQ4T2NkYGAQYcAP3uCTZhw1gGGYhAGBZIA/nYDCgBDAm9BGDWAAjyQc6GkKDADLnyDweK7sJWAAAAAASUVORK5CYII=")',
  backgroundRepeat: 'repeat' as const,
};

const MODE_TABS: { id: StudioMode; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  { id: 'twitter', label: 'X / Twitter', shortLabel: 'X 动图', icon: <Link2 size={14} strokeWidth={1.85} /> },
  { id: 'video-to-gif', label: '视频转 GIF', shortLabel: '视频转GIF', icon: <Film size={14} strokeWidth={1.85} /> },
  { id: 'gif-to-video', label: 'GIF 转视频', shortLabel: 'GIF转视频', icon: <Video size={14} strokeWidth={1.85} /> },
  { id: 'images-to-gif', label: '图片合成', shortLabel: '图片合成', icon: <Images size={14} strokeWidth={1.85} /> },
  { id: 'gif-split', label: 'GIF 拆分', shortLabel: 'GIF拆分', icon: <Split size={14} strokeWidth={1.85} /> },
];

const loadHtmlImage = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const makeId = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const triggerBlobDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
};

const GifStudio: React.FC<GifStudioProps> = ({ onBack, isDark, embedded = false }) => {
  const [mode, setMode] = useState<StudioMode>('twitter');
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [previewImgSrc, setPreviewImgSrc] = useState<string | null>(null);
  const [isPreviewVisible, setIsPreviewVisible] = useState(false);

  // --- Mode 1: Twitter / X GIF Resolver ---
  const [tweetInput, setTweetInput] = useState('');
  const [isResolvingTweet, setIsResolvingTweet] = useState(false);
  const [tweetData, setTweetData] = useState<TwitterResolveData | null>(null);
  const [selectedTweetIdx, setSelectedTweetIdx] = useState(0);
  const [twWidth, setTwWidth] = useState(480);
  const [twFps, setTwFps] = useState(18);
  const [twSpeed, setTwSpeed] = useState(1);
  const [twPlayback, setTwPlayback] = useState<'forward' | 'reverse' | 'boomerang'>('forward');
  const [twDither, setTwDither] = useState(true);
  const [twBusyItemId, setTwBusyItemId] = useState<string | null>(null);
  const [twProgress, setTwProgress] = useState(0);
  const [twResultsMap, setTwResultsMap] = useState<Record<string, {
    blob: Blob;
    url: string;
    width: number;
    height: number;
    frameCount: number;
  }>>({});
  const twResultsMapRef = useRef<Record<string, {
    blob: Blob;
    url: string;
    width: number;
    height: number;
    frameCount: number;
  }>>({});
  twResultsMapRef.current = twResultsMap;
  const twBusyItemIdRef = useRef<string | null>(null);
  twBusyItemIdRef.current = twBusyItemId;
  const twResolveEpochRef = useRef(0);
  const twVideoRef = useRef<HTMLVideoElement>(null);
  const [twDirectBlobMap, setTwDirectBlobMap] = useState<Record<string, string>>({});
  const twDirectBlobMapRef = useRef<Record<string, string>>({});
  twDirectBlobMapRef.current = twDirectBlobMap;
  const [twDirectLoadingId, setTwDirectLoadingId] = useState<string | null>(null);
  const [twDirectErrorIds, setTwDirectErrorIds] = useState<Record<string, boolean>>({});

  // --- Mode 2: Video -> GIF ---
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [vidStart, setVidStart] = useState(0);
  const [vidEnd, setVidEnd] = useState(5);
  const [vidWidth, setVidWidth] = useState(480);
  const [vidFps, setVidFps] = useState(15);
  const [vidSpeed, setVidSpeed] = useState(1);
  const [vidPlayback, setVidPlayback] = useState<'forward' | 'reverse' | 'boomerang'>('forward');
  const [vidDither, setVidDither] = useState(true);
  const [vidColors, setVidColors] = useState(256);
  const [vidBusy, setVidBusy] = useState(false);
  const [vidProgress, setVidProgress] = useState(0);
  const [vidResult, setVidResult] = useState<{
    blob: Blob;
    url: string;
    width: number;
    height: number;
    frameCount: number;
  } | null>(null);
  const vidInputRef = useRef<HTMLInputElement>(null);
  const vidPlayerRef = useRef<HTMLVideoElement>(null);

  // --- Mode 3: GIF -> Video ---
  const [g2vFile, setG2vFile] = useState<File | null>(null);
  const [g2vSourceUrl, setG2vSourceUrl] = useState<string | null>(null);
  const [g2vDecoded, setG2vDecoded] = useState<DecodedGifResult | null>(null);
  const [g2vLoops, setG2vLoops] = useState(2);
  const [g2vSpeed, setG2vSpeed] = useState(1);
  const [g2vBgColor, setG2vBgColor] = useState('#000000');
  const [g2vBusy, setG2vBusy] = useState(false);
  const [g2vProgress, setG2vProgress] = useState(0);
  const [g2vResult, setG2vResult] = useState<{
    blob: Blob;
    url: string;
    ext: 'mp4' | 'webm';
  } | null>(null);
  const g2vInputRef = useRef<HTMLInputElement>(null);

  // --- Mode 4: Images -> GIF ---
  const [imgFrames, setImgFrames] = useState<SourceImageFrame[]>([]);
  const [i2gWidth, setI2gWidth] = useState(540);
  const [i2gRatio, setI2gRatio] = useState<'auto' | '1:1' | '16:9' | '9:16'>('auto');
  const [i2gFit, setI2gFit] = useState<'contain' | 'cover'>('contain');
  const [i2gDelayMs, setI2gDelayMs] = useState(240);
  const [i2gTransparent, setI2gTransparent] = useState(false);
  const [i2gBgColor, setI2gBgColor] = useState('#ffffff');
  const [i2gBoomerang, setI2gBoomerang] = useState(false);
  const [i2gDither, setI2gDither] = useState(true);
  const [i2gBusy, setI2gBusy] = useState(false);
  const [i2gProgress, setI2gProgress] = useState(0);
  const [i2gResult, setI2gResult] = useState<{
    blob: Blob;
    url: string;
    width: number;
    height: number;
    frameCount: number;
  } | null>(null);
  const i2gInputRef = useRef<HTMLInputElement>(null);
  const [activeImgFrameId, setActiveImgFrameId] = useState<string | null>(null);
  const [isMobileI2gQueueOpen, setIsMobileI2gQueueOpen] = useState(true);
  const [mobileI2gCutPx, setMobileI2gCutPx] = useState(0);
  const [isMobileTwQueueOpen, setIsMobileTwQueueOpen] = useState(true);
  const [mobileTwCutPx, setMobileTwCutPx] = useState(0);
  const [mobileTwDrawerEl, setMobileTwDrawerEl] = useState<HTMLDivElement | null>(null);
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [gridDragId, setGridDragId] = useState<string | null>(null);
  const [gridDragBox, setGridDragBox] = useState<{ w: number; h: number } | null>(null);
  const gridCardElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const gridGhostX = useMotionValue(0);
  const gridGhostY = useMotionValue(0);
  const imgFramesRef = useRef<SourceImageFrame[]>(imgFrames);
  imgFramesRef.current = imgFrames;
  const gridDragSessionRef = useRef<{
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    grabOffsetX: number;
    grabOffsetY: number;
    width: number;
    height: number;
    active: boolean;
    cleanup: (() => void) | null;
  } | null>(null);

  // --- Mode 5: GIF Split ---
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [splitFormat, setSplitFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [splitDecoded, setSplitDecoded] = useState<DecodedGifResult | null>(null);
  const [splitBusy, setSplitBusy] = useState(false);
  const [splitZipping, setSplitZipping] = useState(false);
  const splitInputRef = useRef<HTMLInputElement>(null);

  const abortFlagRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (imgFrames.length === 0) {
      setActiveImgFrameId(null);
    } else if (!activeImgFrameId || !imgFrames.some((f) => f.id === activeImgFrameId)) {
      setActiveImgFrameId(imgFrames[0].id);
    }
  }, [imgFrames, activeImgFrameId]);

  useEffect(() => {
    if (!isMobileTwQueueOpen || !mobileTwDrawerEl || mode !== 'twitter') {
      setMobileTwCutPx(0);
      return;
    }
    const updateHeight = () => {
      setMobileTwCutPx(Math.ceil(mobileTwDrawerEl.getBoundingClientRect().height));
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateHeight);
    ro.observe(mobileTwDrawerEl);
    return () => ro.disconnect();
  }, [isMobileTwQueueOpen, mobileTwDrawerEl, mode]);

  useEffect(() => {
    if (isDesktopViewport || !isMobileTwQueueOpen || !mobileTwDrawerEl || mode !== 'twitter') return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (mobileTwDrawerEl.contains(target)) return;
      setIsMobileTwQueueOpen(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
  }, [isDesktopViewport, isMobileTwQueueOpen, mobileTwDrawerEl, mode]);

  const theme = {
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/55' : 'text-[#6e6e78]',
    border: flatDividerClass(isDark),
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtn: flatPrimaryBtnClass(isDark),
    surface: flatSurfaceClass(isDark),
    input: flatInputClass(isDark),
  };
  const rangeCls = flatSliderClass(isDark);

  // Cleanup URLs on unmount
  useEffect(() => {
    return () => {
      abortFlagRef.current = true;
      Object.values(twResultsMapRef.current).forEach((entry) => {
        if (entry?.url) URL.revokeObjectURL(entry.url);
      });
      Object.values(twDirectBlobMapRef.current).forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (vidResult?.url) URL.revokeObjectURL(vidResult.url);
      if (g2vSourceUrl) URL.revokeObjectURL(g2vSourceUrl);
      if (g2vResult?.url) URL.revokeObjectURL(g2vResult.url);
      if (i2gResult?.url) URL.revokeObjectURL(i2gResult.url);
      imgFrames.forEach((f) => URL.revokeObjectURL(f.url));
      g2vDecoded?.frames.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      splitDecoded?.frames.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openModalPreview = (url: string) => {
    setIsPreviewVisible(false);
    setPreviewImgSrc(url);
  };

  const closeModalPreview = () => {
    setIsPreviewVisible(false);
    setTimeout(() => setPreviewImgSrc(null), 260);
  };

  // ===========================================================================
  // MODE 1: Twitter / X GIF Parser -> True GIF
  // ===========================================================================
  const selectedTwitterItem = tweetData?.items[selectedTweetIdx] || null;
  const twResult = selectedTwitterItem ? twResultsMap[selectedTwitterItem.id] || null : null;
  const twBusy = Boolean(selectedTwitterItem && twBusyItemId === selectedTwitterItem.id);
  const effectiveTwitterSrc = selectedTwitterItem
    ? selectedTwitterItem.isDirectSource
      ? twDirectBlobMap[selectedTwitterItem.id] || ''
      : selectedTwitterItem.proxyUrl
    : '';
  const isTwDirectLoading = Boolean(
    selectedTwitterItem?.isDirectSource &&
      !twDirectBlobMap[selectedTwitterItem.id] &&
      !twDirectErrorIds[selectedTwitterItem.id]
  );

  useEffect(() => {
    if (!selectedTwitterItem || !selectedTwitterItem.isDirectSource) return;
    const itemId = selectedTwitterItem.id;
    const mp4Url = selectedTwitterItem.mp4Url;
    if (twDirectBlobMapRef.current[itemId]) return;

    const epoch = twResolveEpochRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 20000);
    setTwDirectLoadingId(itemId);
    setTwDirectErrorIds((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });

    (async () => {
      try {
        const resp = await fetch(mp4Url, {
          mode: 'cors',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        const blob = await resp.blob();
        if (controller.signal.aborted || twResolveEpochRef.current !== epoch) return;
        const blobUrl = URL.createObjectURL(blob);
        setTwDirectBlobMap((prev) => {
          const old = prev[itemId];
          if (old && old !== blobUrl) URL.revokeObjectURL(old);
          return { ...prev, [itemId]: blobUrl };
        });
      } catch (err) {
        if (controller.signal.aborted && twResolveEpochRef.current !== epoch) return;
        if (twResolveEpochRef.current !== epoch) return;
        setTwDirectErrorIds((prev) => ({ ...prev, [itemId]: true }));
        setNoticeMsg(
          err instanceof DOMException && err.name === 'AbortError'
            ? '拉取源视频超时，请确认 VPN 连接稳定后重试。'
            : '拉取源视频失败，请确认当前设备已开启 VPN 后重试。'
        );
      } finally {
        window.clearTimeout(timer);
        setTwDirectLoadingId((cur) => (cur === itemId ? null : cur));
      }
    })();

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [selectedTwitterItem]);

  const generateTwitterGifFromPlayer = useCallback(async () => {
    const video = twVideoRef.current;
    if (!video || !selectedTwitterItem || !effectiveTwitterSrc) return;

    const itemId = selectedTwitterItem.id;
    const epoch = twResolveEpochRef.current;
    setNoticeMsg(null);
    twBusyItemIdRef.current = itemId;
    setTwBusyItemId(itemId);
    setTwProgress(0);
    try {
      // Wait for metadata & first frame if still loading
      if (video.readyState < 2) {
        await new Promise<void>((resolve, reject) => {
          const onReady = () => {
            cleanup();
            resolve();
          };
          const onErr = () => {
            cleanup();
            reject(new Error('无法加载 Twitter 媒体流，请检查链接或重试'));
          };
          const cleanup = () => {
            video.removeEventListener('loadeddata', onReady);
            video.removeEventListener('error', onErr);
            clearTimeout(timer);
          };
          const timer = setTimeout(() => {
            cleanup();
            if (video.readyState >= 2) resolve();
            else reject(new Error('加载媒体超时，请稍后重试'));
          }, 12000);
          video.addEventListener('loadeddata', onReady);
          video.addEventListener('error', onErr);
        });
      }

      if (twResolveEpochRef.current !== epoch) return;

      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      const res = await videoElementToGif(video, {
        startSec: 0,
        endSec: dur,
        fps: twFps,
        targetWidth: twWidth,
        speed: twSpeed,
        playbackMode: twPlayback,
        maxColors: 256,
        dither: twDither,
        onProgress: (p) => {
          if (twResolveEpochRef.current === epoch && twBusyItemIdRef.current === itemId) {
            setTwProgress(p);
          }
        },
      });

      if (twResolveEpochRef.current !== epoch) return;

      const gifUrl = URL.createObjectURL(res.blob);
      setTwResultsMap((prev) => {
        const old = prev[itemId];
        if (old?.url) URL.revokeObjectURL(old.url);
        return {
          ...prev,
          [itemId]: {
            blob: res.blob,
            url: gifUrl,
            width: res.width,
            height: res.height,
            frameCount: res.frameCount,
          },
        };
      });
    } catch (err) {
      if (twResolveEpochRef.current === epoch) {
        const msg = err instanceof Error ? err.message : '';
        const isCorsTaint =
          (err instanceof DOMException && err.name === 'SecurityError') ||
          /tainted|cross-origin|insecure/i.test(msg);
        setNoticeMsg(
          isCorsTaint
            ? '浏览器直连视频受跨域限制，无法截帧导出 GIF；左侧预览仍可正常观看。'
            : msg || '转换 Twitter 动图失败'
        );
      }
    } finally {
      if (twBusyItemIdRef.current === itemId) {
        twBusyItemIdRef.current = null;
        setTwBusyItemId(null);
      }
    }
  }, [selectedTwitterItem, effectiveTwitterSrc, twFps, twWidth, twSpeed, twPlayback, twDither]);

  const handleResolveTweet = async () => {
    const trimmed = tweetInput.trim();
    if (!trimmed) {
      setNoticeMsg('请先粘贴 Twitter / X 帖子链接。');
      return;
    }
    twResolveEpochRef.current += 1;
    twBusyItemIdRef.current = null;
    setTwBusyItemId(null);
    setTwProgress(0);
    setNoticeMsg(null);
    setIsResolvingTweet(true);
    setTwDirectLoadingId(null);
    setTwDirectErrorIds({});
    setTwDirectBlobMap((prev) => {
      Object.values(prev).forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      return {};
    });
    setTwResultsMap((prev) => {
      Object.values(prev).forEach((entry) => {
        if (entry?.url) URL.revokeObjectURL(entry.url);
      });
      return {};
    });

    const applyResolvedData = (resolved: TwitterResolveData) => {
      setTweetData(resolved);
      setSelectedTweetIdx(0);
      const firstItem = resolved.items[0];
      if (firstItem?.width && firstItem.width > 0) {
        setTwWidth(Math.min(720, Math.max(240, firstItem.width)));
      }
    };

    try {
      let shouldFallbackToBrowser = false;
      let serverErrMsg: string | null = null;

      try {
        const resp = await fetch(`/api/twitter-gif/resolve?url=${encodeURIComponent(trimmed)}`);
        const rawText = await resp.text();
        let payload: any = null;
        let isJson = false;
        try {
          payload = rawText ? JSON.parse(rawText) : null;
          isJson = payload !== null && typeof payload === 'object';
        } catch {
          isJson = false;
        }

        if (resp.ok && isJson && Array.isArray(payload.items)) {
          applyResolvedData(payload as TwitterResolveData);
          return;
        }

        // If server explicitly rejected URL format, surface error directly
        if (resp.status === 400 && isJson && payload?.error) {
          serverErrMsg = payload.error;
        } else if (resp.status === 404 && isJson && payload?.error && payload.error.includes('未在该帖子')) {
          serverErrMsg = payload.error;
        } else {
          // HTML fallback (static host), 502/503/504 (Shanghai blocked), or unknown /api route -> fallback to browser VPN
          shouldFallbackToBrowser = true;
          serverErrMsg = isJson && payload?.error ? payload.error : null;
        }
      } catch {
        shouldFallbackToBrowser = true;
      }

      if (shouldFallbackToBrowser) {
        const browserRes = await resolveTweetInBrowser(trimmed);
        if (browserRes.ok) {
          applyResolvedData(browserRes.data);
          return;
        }
        throw new Error(browserRes.error || serverErrMsg || '解析失败，请确认当前设备已开启 VPN。');
      }

      throw new Error(serverErrMsg || '解析帖子失败，请检查链接格式。');
    } catch (err) {
      setTweetData(null);
      setNoticeMsg(err instanceof Error ? err.message : '解析失败，请检查链接格式');
    } finally {
      setIsResolvingTweet(false);
    }
  };

  // ===========================================================================
  // MODE 2: Video -> GIF
  // ===========================================================================
  const handleSelectVideoFile = (file: File) => {
    if (!file.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|ogv)$/i.test(file.name)) {
      setNoticeMsg('请选择有效的视频文件（MP4 / MOV / WebM）。');
      return;
    }
    setNoticeMsg(null);
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (vidResult?.url) URL.revokeObjectURL(vidResult.url);
    setVidResult(null);
    setVideoFile(file);
    setVideoUrl(URL.createObjectURL(file));
    setVidStart(0);
    setVidEnd(5);
  };

  const handleGenerateVideoGif = async () => {
    const video = vidPlayerRef.current;
    if (!video || !videoUrl) return;
    setNoticeMsg(null);
    setVidBusy(true);
    setVidProgress(0);
    try {
      const res = await videoElementToGif(video, {
        startSec: vidStart,
        endSec: vidEnd,
        fps: vidFps,
        targetWidth: vidWidth,
        speed: vidSpeed,
        playbackMode: vidPlayback,
        maxColors: vidColors,
        dither: vidDither,
        onProgress: (p) => setVidProgress(p),
      });
      const url = URL.createObjectURL(res.blob);
      setVidResult((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          blob: res.blob,
          url,
          width: res.width,
          height: res.height,
          frameCount: res.frameCount,
        };
      });
    } catch (err) {
      setNoticeMsg(err instanceof Error ? err.message : '视频转 GIF 失败');
    } finally {
      setVidBusy(false);
    }
  };

  // ===========================================================================
  // MODE 3: GIF -> Video
  // ===========================================================================
  const handleSelectG2vFile = async (file: File) => {
    if (!file.type.includes('gif') && !file.name.toLowerCase().endsWith('.gif')) {
      setNoticeMsg('请选择 `.gif` 动图文件。');
      return;
    }
    setNoticeMsg(null);
    g2vDecoded?.frames.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    if (g2vSourceUrl) URL.revokeObjectURL(g2vSourceUrl);
    if (g2vResult?.url) URL.revokeObjectURL(g2vResult.url);
    setG2vResult(null);
    setG2vFile(file);
    setG2vSourceUrl(URL.createObjectURL(file));

    try {
      const ab = await file.arrayBuffer();
      const decoded = await decodeGifBuffer(ab, 'image/png');
      setG2vDecoded(decoded);
    } catch (err) {
      setG2vDecoded(null);
      setNoticeMsg(err instanceof Error ? err.message : '解析 GIF 失败');
    }
  };

  const handleConvertGifToVideo = async () => {
    if (!g2vDecoded) return;
    setNoticeMsg(null);
    setG2vBusy(true);
    setG2vProgress(0);
    try {
      const res = await gifFramesToVideoBlob(g2vDecoded, {
        loops: g2vLoops,
        speed: g2vSpeed,
        bgColor: g2vBgColor,
        onProgress: (p) => setG2vProgress(p),
      });
      const url = URL.createObjectURL(res.blob);
      setG2vResult((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { blob: res.blob, url, ext: res.ext };
      });
    } catch (err) {
      setNoticeMsg(err instanceof Error ? err.message : 'GIF 转视频失败');
    } finally {
      setG2vBusy(false);
    }
  };

  // ===========================================================================
  // MODE 4: Images -> GIF
  // ===========================================================================
  const handleAddImgFrames = (files: FileList | File[]) => {
    const valid = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|svg)$/i.test(f.name)
    );
    if (valid.length === 0) {
      setNoticeMsg('请选择有效的图片文件（PNG / JPG / WebP）。');
      return;
    }
    setNoticeMsg(null);
    const created: SourceImageFrame[] = valid.map((f) => ({
      id: makeId(),
      file: f,
      url: URL.createObjectURL(f),
      name: f.name,
    }));
    setImgFrames((prev) => [...prev, ...created]);
  };

  const moveImgFrame = (index: number, delta: -1 | 1) => {
    setImgFrames((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removeImgFrame = (id: string) => {
    setImgFrames((prev) => {
      const found = prev.find((f) => f.id === id);
      if (found) URL.revokeObjectURL(found.url);
      return prev.filter((f) => f.id !== id);
    });
  };

  const reorderImgFramesByIds = useCallback((orderedIds: string[]) => {
    setImgFrames((prev) => {
      const map = new Map(prev.map((item) => [item.id, item]));
      const next = orderedIds.map((id) => map.get(id)).filter((x): x is SourceImageFrame => Boolean(x));
      return next.length === prev.length ? next : prev;
    });
  }, []);

  const stopGridDragSession = useCallback(() => {
    const s = gridDragSessionRef.current;
    if (!s) return;
    s.cleanup?.();
    s.cleanup = null;
    gridDragSessionRef.current = null;
    setGridDragId(null);
    setGridDragBox(null);
  }, []);

  useEffect(() => {
    return () => {
      stopGridDragSession();
    };
  }, [stopGridDragSession]);

  const checkGridDragReorder = useCallback(
    (clientX: number, clientY: number) => {
      const s = gridDragSessionRef.current;
      if (!s || !s.active) return;
      const list = imgFramesRef.current;
      const fromIdx = list.findIndex((f) => f.id === s.id);
      if (fromIdx < 0) return;

      let bestIdx = fromIdx;
      let bestDist = Infinity;
      for (let i = 0; i < list.length; i++) {
        const el = gridCardElsRef.current.get(list[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        // Inside card hit box OR closest center with sticky threshold
        if (
          clientX >= rect.left - 4 &&
          clientX <= rect.right + 4 &&
          clientY >= rect.top - 4 &&
          clientY <= rect.bottom + 4
        ) {
          bestIdx = i;
          break;
        }
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const d = Math.hypot(clientX - cx, clientY - cy);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }

      if (bestIdx !== fromIdx) {
        const nextIds = list.map((f) => f.id);
        const [moved] = nextIds.splice(fromIdx, 1);
        nextIds.splice(bestIdx, 0, moved);
        reorderImgFramesByIds(nextIds);
      }
    },
    [reorderImgFramesByIds]
  );

  const handleGridCardPointerDown = (e: React.PointerEvent<HTMLDivElement>, frameId: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const el = gridCardElsRef.current.get(frameId);
    if (!el) return;

    stopGridDragSession();
    const rect = el.getBoundingClientRect();
    const session = {
      id: frameId,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      grabOffsetX: e.clientX - rect.left,
      grabOffsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      cleanup: null as (() => void) | null,
    };
    gridDragSessionRef.current = session;

    const onMove = (ev: PointerEvent) => {
      const s = gridDragSessionRef.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      const dist = Math.hypot(ev.clientX - s.startClientX, ev.clientY - s.startClientY);
      if (!s.active) {
        if (dist < 5) return;
        s.active = true;
        gridGhostX.set(ev.clientX - s.grabOffsetX);
        gridGhostY.set(ev.clientY - s.grabOffsetY);
        setGridDragId(s.id);
        setGridDragBox({ w: s.width, h: s.height });
        window.getSelection()?.removeAllRanges();
      }
      gridGhostX.set(ev.clientX - s.grabOffsetX);
      gridGhostY.set(ev.clientY - s.grabOffsetY);
      checkGridDragReorder(ev.clientX, ev.clientY);
    };

    const onUp = (ev: PointerEvent) => {
      const s = gridDragSessionRef.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      stopGridDragSession();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    session.cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  };

  const handleGenerateImagesGif = async () => {
    if (imgFrames.length === 0) return;
    setNoticeMsg(null);
    setI2gBusy(true);
    setI2gProgress(0);
    try {
      const loaded: HTMLImageElement[] = [];
      for (const item of imgFrames) {
        const img = await loadHtmlImage(item.url);
        if (img) loaded.push(img);
      }
      if (loaded.length === 0) {
        throw new Error('未能加载任何有效图片');
      }

      const firstW = loaded[0].naturalWidth || 480;
      const firstH = loaded[0].naturalHeight || 480;
      const outW = Math.max(64, Math.min(960, i2gWidth));
      let outH = Math.round((firstH / firstW) * outW);
      if (i2gRatio === '1:1') outH = outW;
      else if (i2gRatio === '16:9') outH = Math.round((outW * 9) / 16);
      else if (i2gRatio === '9:16') outH = Math.round((outW * 16) / 9);
      outH = Math.max(64, outH);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('无法创建画布上下文');

      const frames: GifEncodeFrameInput[] = [];
      for (let i = 0; i < loaded.length; i++) {
        const img = loaded[i];
        ctx.clearRect(0, 0, outW, outH);
        if (!i2gTransparent) {
          ctx.fillStyle = i2gBgColor || '#ffffff';
          ctx.fillRect(0, 0, outW, outH);
        }
        const iw = img.naturalWidth || outW;
        const ih = img.naturalHeight || outH;
        const s = i2gFit === 'cover' ? Math.max(outW / iw, outH / ih) : Math.min(outW / iw, outH / ih);
        const dw = iw * s;
        const dh = ih * s;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
        const data = ctx.getImageData(0, 0, outW, outH).data;
        frames.push({
          rgba: new Uint8ClampedArray(data),
          delayMs: i2gDelayMs,
        });
        setI2gProgress(((i + 1) / loaded.length) * 0.2);
        await new Promise<void>((r) => setTimeout(r, 0));
      }

      let sequence = frames;
      if (i2gBoomerang && frames.length > 2) {
        sequence = [...frames, ...frames.slice(1, -1).reverse()];
      }

      const blob = await encodeRgbaFramesToGif(sequence, {
        width: outW,
        height: outH,
        maxColors: 256,
        dither: i2gDither,
        transparent: i2gTransparent,
        repeat: 0,
        onProgress: (p) => setI2gProgress(0.2 + p * 0.8),
      });

      const url = URL.createObjectURL(blob);
      setI2gResult((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { blob, url, width: outW, height: outH, frameCount: sequence.length };
      });
    } catch (err) {
      setNoticeMsg(err instanceof Error ? err.message : '图片合成 GIF 失败');
    } finally {
      setI2gBusy(false);
    }
  };

  // ===========================================================================
  // MODE 5: GIF -> Frames
  // ===========================================================================
  const runSplitDecode = useCallback(
    async (file: File, fmt: 'image/png' | 'image/jpeg' | 'image/webp') => {
      setNoticeMsg(null);
      setSplitBusy(true);
      try {
        const ab = await file.arrayBuffer();
        const decoded = await decodeGifBuffer(ab, fmt);
        setSplitDecoded((prev) => {
          prev?.frames.forEach((f) => URL.revokeObjectURL(f.previewUrl));
          return decoded;
        });
      } catch (err) {
        setNoticeMsg(err instanceof Error ? err.message : 'GIF 拆帧失败');
      } finally {
        setSplitBusy(false);
      }
    },
    []
  );

  const handleSelectSplitFile = (file: File) => {
    if (!file.type.includes('gif') && !file.name.toLowerCase().endsWith('.gif')) {
      setNoticeMsg('请选择 `.gif` 动图文件进行拆分。');
      return;
    }
    setSplitFile(file);
    void runSplitDecode(file, splitFormat);
  };

  const handleChangeSplitFormat = (fmt: 'image/png' | 'image/jpeg' | 'image/webp') => {
    setSplitFormat(fmt);
    if (splitFile) {
      void runSplitDecode(splitFile, fmt);
    }
  };

  const downloadAllSplitFrames = async () => {
    if (!splitDecoded || splitDecoded.frames.length === 0 || splitZipping) return;
    if (!window.JSZip) {
      setNoticeMsg('打包组件尚未加载完成，请稍后重试或单帧保存。');
      return;
    }
    setSplitZipping(true);
    try {
      const zip = new window.JSZip();
      const ext = splitFormat === 'image/jpeg' ? 'jpg' : splitFormat === 'image/webp' ? 'webp' : 'png';
      const base = (splitFile?.name || 'gif_frames').replace(/\.[^.]+$/, '');
      splitDecoded.frames.forEach((f, idx) => {
        if (f.blob) {
          zip.file(`${base}_frame_${String(idx + 1).padStart(3, '0')}.${ext}`, f.blob);
        }
      });
      const content = (await zip.generateAsync({ type: 'blob' })) as Blob;
      triggerBlobDownload(content, `${base}_frames.zip`);
    } finally {
      setSplitZipping(false);
    }
  };

  const sendGeneratedGifToSplit = (blob: Blob, filename: string) => {
    const file = new File([blob], filename, { type: 'image/gif' });
    setMode('gif-split');
    handleSelectSplitFile(file);
  };

  const clearAllImgFrames = useCallback(() => {
    setImgFrames((prev) => {
      prev.forEach((f) => URL.revokeObjectURL(f.url));
      return [];
    });
    setActiveImgFrameId(null);
    setI2gResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  // Determine topbar right CTA per active mode
  const renderPrimaryAction = () => {
    if (mode === 'images-to-gif' && imgFrames.length > 0) {
      return (
        <button
          type="button"
          onClick={clearAllImgFrames}
          className="h-8 px-2.5 rounded-[8px] font-medium text-xs inline-flex items-center gap-1 text-red-400 hover:bg-red-500/15 transition-colors"
          title="一键清除全部图片"
        >
          <Trash2 size={13} />
          <span>一键清除</span>
        </button>
      );
    }
    if (mode === 'gif-split' && splitDecoded && splitDecoded.frames.length > 0) {
      return (
        <button
          type="button"
          onClick={downloadAllSplitFrames}
          disabled={splitZipping}
          className={`h-8 px-3.5 rounded-[8px] font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-45 ${theme.primaryBtn}`}
        >
          {splitZipping ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
          <span>打包全部 ({splitDecoded.frames.length})</span>
        </button>
      );
    }
    return null;
  };

  return (
    <div
      className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-y-auto no-scrollbar lg:overflow-hidden bg-transparent`}
    >
      {/* Fullscreen Preview Modal (non-draggable) */}
      {previewImgSrc && (
        <div
          data-mobile-ignore-scroll="true"
          style={glassFullscreenBackdropStyle(isDark)}
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${
            isPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onClick={closeModalPreview}
        >
          <button
            type="button"
            onClick={closeModalPreview}
            className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
            aria-label="关闭全屏预览"
          >
            <X size={24} />
          </button>
          <img
            src={previewImgSrc}
            alt="GIF 预览"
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
              <Film className="w-5 h-5" />
              <span>GIF 编辑工具</span>
            </h1>
          </div>
          {renderPrimaryAction()}
        </header>
      )}

      {/* Mobile layout matches PolaroidBackgroundGenerator: preview top (order-1), settings bottom h-[46%] (order-2); revertable by swapping order classes & height */}
      <main className="relative z-10 flex flex-1 flex-col lg:flex-row min-h-0 w-full p-0 gap-0 overflow-hidden">
        {/* LEFT SIDEBAR (Bottom on Mobile h-[46%], Left on Desktop) */}
        <aside
          className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[46%] lg:h-full relative overflow-hidden rounded-none border-t lg:border-t-0 lg:border-r ${theme.border} z-10`}
          style={glassPanelStyle(isDark)}
        >
          {/* Pinned Single-Row Mode Switcher (matches CalendarEditor top bar) */}
          <div className={`p-2.5 sm:p-3 border-b ${theme.border} shrink-0`}>
            <LiquidSegmented
              value={mode}
              onChange={(nextMode) => {
                setNoticeMsg(null);
                setMode(nextMode);
              }}
              isDark={isDark}
              stacked
              size="xs"
              optionPadClass="px-1 py-1.5 text-[10px] sm:text-[11px]"
              options={MODE_TABS.map((tab) => ({
                value: tab.id,
                label: tab.shortLabel,
                title: tab.label,
                icon: tab.icon,
              }))}
            />
          </div>

          <div className="flex-1 overflow-y-auto p-4 md:px-6 md:pt-6 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-6 space-y-5 no-scrollbar">
            <AnimatePresence mode="wait" initial={false}>
              {/* ---------------- TWITTER / X MODE SIDEBAR ---------------- */}
              {mode === 'twitter' && (
                <motion.div
                  key="sidebar-twitter"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-5"
                >
                  <CollapsibleSection title="帖子链接解析" isDark={isDark} noDivider>
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={tweetInput}
                        onChange={(e) => setTweetInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleResolveTweet();
                        }}
                        placeholder="粘贴 x.com 或 twitter.com 帖子链接"
                        className={`w-full h-9 px-3 rounded-[9px] text-xs ${theme.input}`}
                      />
                      <button
                        type="button"
                        onClick={() => void handleResolveTweet()}
                        disabled={isResolvingTweet || !tweetInput.trim()}
                        className={`w-full h-9 rounded-[9px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                      >
                        {isResolvingTweet && <Loader2 size={14} className="animate-spin" />}
                        <span>{isResolvingTweet ? '正在解析帖子...' : '解析 Twitter 动图'}</span>
                      </button>
                      <p className={`text-[11px] opacity-55 leading-relaxed ${theme.textMain}`}>
                        自动提取帖子内隐藏的 GIF 源流并转码导出为真 `.gif` 动图，支持多个动图切换。
                      </p>
                    </div>
                  </CollapsibleSection>

                  <CollapsibleSection title="GIF 导出参数" isDark={isDark}>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>导出宽度</span>
                          <span className="font-mono">{twWidth}px</span>
                        </div>
                        <input
                          type="range"
                          min="240"
                          max="720"
                          step="20"
                          value={twWidth}
                          onChange={(e) => setTwWidth(parseInt(e.target.value, 10))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>采样帧率</span>
                          <span className="font-mono">{twFps} FPS</span>
                        </div>
                        <input
                          type="range"
                          min="8"
                          max="24"
                          step="1"
                          value={twFps}
                          onChange={(e) => setTwFps(parseInt(e.target.value, 10))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>播放倍速</span>
                          <span className="font-mono">{twSpeed.toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          min="0.5"
                          max="2.5"
                          step="0.25"
                          value={twSpeed}
                          onChange={(e) => setTwSpeed(parseFloat(e.target.value))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <span className={`text-[11px] opacity-65 block ${theme.textMain}`}>循环方向</span>
                        <LiquidSegmented
                          isDark={isDark}
                          value={twPlayback}
                          onChange={setTwPlayback}
                          options={[
                            { value: 'forward', label: '正向' },
                            { value: 'reverse', label: '倒放' },
                            { value: 'boomerang', label: '往返' },
                          ]}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <span className={`text-xs ${theme.textMain}`}>高精度色彩抖动</span>
                        <GlassSwitch checked={twDither} onChange={setTwDither} isDark={isDark} />
                      </div>

                      <button
                        type="button"
                        onClick={() => void generateTwitterGifFromPlayer()}
                        disabled={!selectedTwitterItem || twBusy || !effectiveTwitterSrc}
                        className={`w-full h-9 rounded-[9px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                      >
                        {(twBusy || isTwDirectLoading) && <Loader2 size={14} className="animate-spin" />}
                        <span>
                          {twBusy
                            ? `生成中 ${Math.round(twProgress * 100)}%`
                            : isTwDirectLoading
                              ? '正在加载源视频...'
                              : twResult
                                ? '按当前参数重新生成'
                                : '转换为真实 GIF'}
                        </span>
                      </button>
                    </div>
                  </CollapsibleSection>
                </motion.div>
              )}

              {/* ---------------- VIDEO -> GIF SIDEBAR ---------------- */}
              {mode === 'video-to-gif' && (
                <motion.div
                  key="sidebar-video-to-gif"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-5"
                >
                  <CollapsibleSection title="上传视频" isDark={isDark} noDivider>
                    <div
                      onClick={() => vidInputRef.current?.click()}
                      className={`h-[92px] w-full px-4 border border-dashed ${
                        isDark ? 'border-white/15 hover:border-white/30' : 'border-black/15 hover:border-black/30'
                      } rounded-[12px] flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-1.5`}
                    >
                      <Upload size={18} strokeWidth={1.75} className="shrink-0" />
                      <span className="text-xs font-semibold truncate max-w-full">
                        {videoFile ? videoFile.name : '点击选择本地视频'}
                      </span>
                      <span className="text-[10px] opacity-55 font-mono truncate max-w-full">
                        {videoDuration > 0 ? `时长 ${videoDuration.toFixed(1)}s` : '支持 MP4 / MOV / WebM'}
                      </span>
                      <input
                        ref={vidInputRef}
                        type="file"
                        accept="video/*,.mp4,.mov,.webm,.m4v"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSelectVideoFile(f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </CollapsibleSection>

                  <CollapsibleSection title="截取与输出设置" isDark={isDark}>
                    <div className="space-y-4">
                      {videoDuration > 0 && (
                        <>
                          <div className="space-y-2">
                            <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                              <span>开始时间</span>
                              <span className="font-mono">{vidStart.toFixed(1)}s</span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max={Math.max(0.1, videoDuration - 0.2)}
                              step="0.1"
                              value={vidStart}
                              onChange={(e) => {
                                const v = parseFloat(e.target.value);
                                setVidStart(v);
                                if (v >= vidEnd) setVidEnd(Math.min(videoDuration, v + 0.5));
                              }}
                              className={rangeCls}
                            />
                          </div>
                          <div className="space-y-2">
                            <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                              <span>结束时间</span>
                              <span className="font-mono">{vidEnd.toFixed(1)}s</span>
                            </div>
                            <input
                              type="range"
                              min={Math.min(videoDuration, vidStart + 0.2)}
                              max={videoDuration}
                              step="0.1"
                              value={vidEnd}
                              onChange={(e) => setVidEnd(parseFloat(e.target.value))}
                              className={rangeCls}
                            />
                          </div>
                        </>
                      )}

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>导出宽度</span>
                          <span className="font-mono">{vidWidth}px</span>
                        </div>
                        <input
                          type="range"
                          min="240"
                          max="960"
                          step="20"
                          value={vidWidth}
                          onChange={(e) => setVidWidth(parseInt(e.target.value, 10))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>采样帧率</span>
                          <span className="font-mono">{vidFps} FPS</span>
                        </div>
                        <input
                          type="range"
                          min="5"
                          max="24"
                          step="1"
                          value={vidFps}
                          onChange={(e) => setVidFps(parseInt(e.target.value, 10))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>播放倍速</span>
                          <span className="font-mono">{vidSpeed.toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          min="0.5"
                          max="2.5"
                          step="0.25"
                          value={vidSpeed}
                          onChange={(e) => setVidSpeed(parseFloat(e.target.value))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>色板颜色数</span>
                          <span className="font-mono">{vidColors} 色</span>
                        </div>
                        <input
                          type="range"
                          min="32"
                          max="256"
                          step="32"
                          value={vidColors}
                          onChange={(e) => setVidColors(parseInt(e.target.value, 10))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <span className={`text-[11px] opacity-65 block ${theme.textMain}`}>循环方向</span>
                        <LiquidSegmented
                          isDark={isDark}
                          value={vidPlayback}
                          onChange={setVidPlayback}
                          options={[
                            { value: 'forward', label: '正向' },
                            { value: 'reverse', label: '倒放' },
                            { value: 'boomerang', label: '往返' },
                          ]}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <span className={`text-xs ${theme.textMain}`}>高精度色彩抖动</span>
                        <GlassSwitch checked={vidDither} onChange={setVidDither} isDark={isDark} />
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleGenerateVideoGif()}
                        disabled={!videoUrl || vidBusy}
                        className={`w-full h-9 rounded-[9px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                      >
                        {vidBusy && <Loader2 size={14} className="animate-spin" />}
                        <span>{vidBusy ? `转换中 ${Math.round(vidProgress * 100)}%` : '生成 GIF'}</span>
                      </button>
                    </div>
                  </CollapsibleSection>
                </motion.div>
              )}

              {/* ---------------- GIF -> VIDEO SIDEBAR ---------------- */}
              {mode === 'gif-to-video' && (
                <motion.div
                  key="sidebar-gif-to-video"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-5"
                >
                  <CollapsibleSection title="上传 GIF" isDark={isDark} noDivider>
                    <div
                      onClick={() => g2vInputRef.current?.click()}
                      className={`h-[92px] w-full px-4 border border-dashed ${
                        isDark ? 'border-white/15 hover:border-white/30' : 'border-black/15 hover:border-black/30'
                      } rounded-[12px] flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-1.5`}
                    >
                      <Upload size={18} strokeWidth={1.75} className="shrink-0" />
                      <span className="text-xs font-semibold truncate max-w-full">
                        {g2vFile ? g2vFile.name : '点击选择 GIF 动图'}
                      </span>
                      <span className="text-[10px] opacity-55 font-mono truncate max-w-full">
                        {g2vDecoded
                          ? `${g2vDecoded.width}×${g2vDecoded.height} · ${g2vDecoded.frames.length} 帧`
                          : '支持 GIF 动图导出视频'}
                      </span>
                      <input
                        ref={g2vInputRef}
                        type="file"
                        accept="image/gif,.gif"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleSelectG2vFile(f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </CollapsibleSection>

                  <CollapsibleSection title="视频导出设置" isDark={isDark}>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>循环播放次数</span>
                          <span className="font-mono">{g2vLoops} 次</span>
                        </div>
                        <input
                          type="range"
                          min="1"
                          max="6"
                          step="1"
                          value={g2vLoops}
                          onChange={(e) => setG2vLoops(parseInt(e.target.value, 10))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>视频倍速</span>
                          <span className="font-mono">{g2vSpeed.toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          min="0.5"
                          max="2.5"
                          step="0.25"
                          value={g2vSpeed}
                          onChange={(e) => setG2vSpeed(parseFloat(e.target.value))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs ${theme.textMain}`}>透明底填充色</span>
                        <div className="flex items-center gap-2">
                          <GlassColorPicker value={g2vBgColor} onChange={setG2vBgColor} isDark={isDark} />
                          <span className="text-[11px] font-mono opacity-75 uppercase">{g2vBgColor}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleConvertGifToVideo()}
                        disabled={!g2vDecoded || g2vBusy}
                        className={`w-full h-9 rounded-[9px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                      >
                        {g2vBusy && <Loader2 size={14} className="animate-spin" />}
                        <span>{g2vBusy ? `录制中 ${Math.round(g2vProgress * 100)}%` : '导出视频'}</span>
                      </button>
                    </div>
                  </CollapsibleSection>
                </motion.div>
              )}

              {/* ---------------- IMAGES -> GIF SIDEBAR ---------------- */}
              {mode === 'images-to-gif' && (
                <motion.div
                  key="sidebar-images-to-gif"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-5"
                >
                  <CollapsibleSection title="添加图片帧" isDark={isDark} noDivider>
                    <div
                      onClick={() => i2gInputRef.current?.click()}
                      className={`h-[92px] w-full px-4 border border-dashed ${
                        isDark ? 'border-white/15 hover:border-white/30' : 'border-black/15 hover:border-black/30'
                      } rounded-[12px] flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-1.5`}
                    >
                      <Upload size={18} strokeWidth={1.75} className="shrink-0" />
                      <span className="text-xs font-semibold truncate max-w-full">点击多选添加图片</span>
                      <span className="text-[10px] opacity-55 font-mono truncate max-w-full">
                        已添加 {imgFrames.length} 张图片
                      </span>
                      <input
                        ref={i2gInputRef}
                        type="file"
                        multiple
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length) handleAddImgFrames(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </CollapsibleSection>

                  <CollapsibleSection title="合成设置" isDark={isDark}>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <span className={`text-[11px] opacity-65 block ${theme.textMain}`}>画布比例</span>
                        <LiquidSegmented
                          isDark={isDark}
                          value={i2gRatio}
                          onChange={setI2gRatio}
                          options={[
                            { value: 'auto', label: '首图' },
                            { value: '1:1', label: '1:1' },
                            { value: '16:9', label: '16:9' },
                            { value: '9:16', label: '9:16' },
                          ]}
                        />
                      </div>

                      <div className="space-y-2">
                        <span className={`text-[11px] opacity-65 block ${theme.textMain}`}>构图填充</span>
                        <LiquidSegmented
                          isDark={isDark}
                          value={i2gFit}
                          onChange={setI2gFit}
                          options={[
                            { value: 'contain', label: '适应留白', icon: <Minimize size={13} strokeWidth={1.75} /> },
                            { value: 'cover', label: '居中裁切', icon: <Maximize size={13} strokeWidth={1.75} /> },
                          ]}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>导出宽度</span>
                          <span className="font-mono">{i2gWidth}px</span>
                        </div>
                        <input
                          type="range"
                          min="240"
                          max="960"
                          step="20"
                          value={i2gWidth}
                          onChange={(e) => setI2gWidth(parseInt(e.target.value, 10))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className={`flex justify-between text-[11px] opacity-65 ${theme.textMain}`}>
                          <span>单帧停留时间</span>
                          <span className="font-mono">{i2gDelayMs}ms</span>
                        </div>
                        <input
                          type="range"
                          min="40"
                          max="1500"
                          step="20"
                          value={i2gDelayMs}
                          onChange={(e) => setI2gDelayMs(parseInt(e.target.value, 10))}
                          className={rangeCls}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <span className={`text-xs ${theme.textMain}`}>保留透明底</span>
                        <GlassSwitch checked={i2gTransparent} onChange={setI2gTransparent} isDark={isDark} />
                      </div>

                      {!i2gTransparent && (
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs ${theme.textMain}`}>底色填充</span>
                          <div className="flex items-center gap-2">
                            <GlassColorPicker value={i2gBgColor} onChange={setI2gBgColor} isDark={isDark} />
                            <span className="text-[11px] font-mono opacity-75 uppercase">{i2gBgColor}</span>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <span className={`text-xs ${theme.textMain}`}>往返循环 (Boomerang)</span>
                        <GlassSwitch checked={i2gBoomerang} onChange={setI2gBoomerang} isDark={isDark} />
                      </div>

                      <div className="flex items-center justify-between">
                        <span className={`text-xs ${theme.textMain}`}>高精度色彩抖动</span>
                        <GlassSwitch checked={i2gDither} onChange={setI2gDither} isDark={isDark} />
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleGenerateImagesGif()}
                        disabled={imgFrames.length === 0 || i2gBusy}
                        className={`w-full h-9 rounded-[9px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                      >
                        {i2gBusy && <Loader2 size={14} className="animate-spin" />}
                        <span>{i2gBusy ? `合成中 ${Math.round(i2gProgress * 100)}%` : '合成 GIF'}</span>
                      </button>
                    </div>
                  </CollapsibleSection>
                </motion.div>
              )}

              {/* ---------------- GIF SPLIT SIDEBAR ---------------- */}
              {mode === 'gif-split' && (
                <motion.div
                  key="sidebar-gif-split"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-5"
                >
                  <CollapsibleSection title="上传 GIF" isDark={isDark} noDivider>
                    <div
                      onClick={() => splitInputRef.current?.click()}
                      className={`h-[92px] w-full px-4 border border-dashed ${
                        isDark ? 'border-white/15 hover:border-white/30' : 'border-black/15 hover:border-black/30'
                      } rounded-[12px] flex flex-col items-center justify-center text-center cursor-pointer ${theme.btnBg} transition-colors gap-1.5`}
                    >
                      <Upload size={18} strokeWidth={1.75} className="shrink-0" />
                      <span className="text-xs font-semibold truncate max-w-full">
                        {splitFile ? splitFile.name : '点击上传 GIF 进行拆帧'}
                      </span>
                      <span className="text-[10px] opacity-55 font-mono truncate max-w-full">
                        {splitDecoded
                          ? `${splitDecoded.width}×${splitDecoded.height} · 共 ${splitDecoded.frames.length} 帧`
                          : '支持 GIF 逐帧拆分导出'}
                      </span>
                      <input
                        ref={splitInputRef}
                        type="file"
                        accept="image/gif,.gif"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSelectSplitFile(f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </CollapsibleSection>

                  <CollapsibleSection title="导出帧格式" isDark={isDark}>
                    <div className="space-y-4">
                      <LiquidSegmented
                        isDark={isDark}
                        value={splitFormat}
                        onChange={handleChangeSplitFormat}
                        options={[
                          { value: 'image/png', label: 'PNG' },
                          { value: 'image/jpeg', label: 'JPG' },
                          { value: 'image/webp', label: 'WebP' },
                        ]}
                      />
                      <button
                        type="button"
                        onClick={downloadAllSplitFrames}
                        disabled={!splitDecoded || splitDecoded.frames.length === 0 || splitZipping || splitBusy}
                        className={`w-full h-9 rounded-[9px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${theme.primaryBtn}`}
                      >
                        {splitZipping && <Loader2 size={14} className="animate-spin" />}
                        <span>
                          {splitDecoded ? `打包下载全部 (${splitDecoded.frames.length} 帧)` : '打包下载全部帧'}
                        </span>
                      </button>
                    </div>
                  </CollapsibleSection>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </aside>

        {/* RIGHT PREVIEW WORKSPACE (Top on Mobile order-1, Right on Desktop order-2) */}
        <div className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative rounded-none overflow-hidden">
          {/* Preview frosted glass backdrop — stops above open mobile queue so queue matches <aside> tint/opacity */}
          <div
            aria-hidden="true"
            className="absolute -top-14 inset-x-0 pointer-events-none z-0 overflow-hidden"
            style={{
              ...glassPreviewStyle(isDark),
              bottom:
                !isDesktopViewport && mode === 'images-to-gif' && imgFrames.length > 0 && isMobileI2gQueueOpen
                  ? `${mobileI2gCutPx}px`
                  : !isDesktopViewport && mode === 'twitter' && tweetData && tweetData.items.length > 1 && isMobileTwQueueOpen
                    ? `${mobileTwCutPx}px`
                    : '0px',
            }}
          />
          <div
            className={`relative z-10 flex-1 min-h-0 flex flex-col px-2.5 sm:px-4 lg:p-0 mobile-no-scrollbar custom-scrollbar ${
              mode === 'twitter' ||
              mode === 'video-to-gif' ||
              mode === 'gif-to-video' ||
              (!isDesktopViewport && mode === 'images-to-gif' && imgFrames.length > 0)
                ? 'overflow-hidden pb-2.5 lg:pb-6 pt-[calc(0.55rem+env(safe-area-inset-top,0px))]'
                : 'overflow-y-auto pb-4 pt-[calc(0.65rem+env(safe-area-inset-top,0px))]'
            }`}
          >
            {embedded && (
              <div className="flex items-center justify-between px-1 h-10 sm:h-11 lg:h-auto lg:px-8 lg:pt-5 lg:pb-2 shrink-0 gap-2">
                <span className={`text-xs font-semibold tracking-wide ${theme.textMain} opacity-70 truncate`}>
                  {MODE_TABS.find((t) => t.id === mode)?.label}预览
                </span>
                <div className="flex items-center gap-1.5 shrink-0 min-h-[32px]">{renderPrimaryAction()}</div>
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

            <div className="flex-1 min-h-0 flex flex-col lg:px-8 lg:pt-2 lg:pb-4">
              {/* ---------------- MODE 1 PREVIEW: TWITTER / X ---------------- */}
              {mode === 'twitter' && (
                <>
                  {!tweetData || !selectedTwitterItem ? (
                    <div
                      className={`flex-1 w-full flex flex-col items-center justify-center opacity-45 select-none min-h-[160px] ${
                        isDark ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      <Link2 size={56} strokeWidth={1} className="mb-4" />
                      <p className="text-base font-light text-center">输入 Twitter / X 帖子链接并点击解析</p>
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3.5">
                      <div className={`rounded-xl sm:rounded-2xl px-3 py-2 sm:p-3.5 ${theme.surface} flex items-center justify-between gap-3 shrink-0`}>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-xs sm:text-sm font-bold ${theme.textHighlight}`}>
                              {tweetData.authorName || tweetData.authorHandle}
                            </span>
                            <span className="text-[11px] sm:text-xs opacity-60 font-mono">@{tweetData.authorHandle}</span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                                isDark ? 'bg-white/[0.1] text-white/85' : 'bg-black/[0.08] text-[#141416]'
                              }`}
                            >
                              {selectedTwitterItem.kind === 'gif' ? 'Twitter GIF · MP4源' : 'Twitter 视频'}
                            </span>
                          </div>
                          {tweetData.text && (
                            <p className="text-[11px] sm:text-xs opacity-70 line-clamp-1 sm:line-clamp-2 max-w-2xl">{tweetData.text}</p>
                          )}
                        </div>
                      </div>

                      {/* Left Input / Right Output on mobile AND desktop — adaptive height, zero scroll */}
                      <div className="flex-1 min-h-0 grid grid-cols-2 gap-2.5 sm:gap-4 items-stretch lg:max-h-[460px]">
                        {/* Source MP4 Stream Player (Left Input) */}
                        <div className={`rounded-xl sm:rounded-2xl overflow-hidden ${theme.surface} flex flex-col min-w-0 min-h-0`}>
                          <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5 flex items-center justify-between text-[11px] sm:text-xs gap-1 shrink-0">
                            <span className="font-semibold truncate">解析源流</span>
                            <span className="font-mono opacity-60 text-[10px] sm:text-xs shrink-0">
                              {selectedTwitterItem.width && selectedTwitterItem.height
                                ? `${selectedTwitterItem.width}×${selectedTwitterItem.height}`
                                : 'MP4'}
                            </span>
                          </div>
                          <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 pt-0 sm:p-3 sm:pt-0 overflow-hidden">
                            {effectiveTwitterSrc ? (
                              <CleanVideoPlayer
                                ref={twVideoRef}
                                key={effectiveTwitterSrc}
                                src={effectiveTwitterSrc}
                                poster={selectedTwitterItem.isDirectSource ? undefined : selectedTwitterItem.thumbnailUrl}
                                isDark={isDark}
                                loop
                                muted
                                autoPlay
                                playsInline
                                onLoadedData={() => {
                                  const id = selectedTwitterItem.id;
                                  if (!twResultsMapRef.current[id] && !twBusyItemIdRef.current) {
                                    void generateTwitterGifFromPlayer();
                                  }
                                }}
                              />
                            ) : twDirectErrorIds[selectedTwitterItem.id] ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const id = selectedTwitterItem.id;
                                  setTwDirectErrorIds((prev) => {
                                    const next = { ...prev };
                                    delete next[id];
                                    return next;
                                  });
                                  setNoticeMsg(null);
                                }}
                                className={`h-8 px-3 rounded-[8px] text-xs font-medium ${theme.btnBg}`}
                              >
                                点击重试加载源视频
                              </button>
                            ) : (
                              <div className="flex flex-col items-center gap-2 opacity-75">
                                <Loader2 size={18} className="animate-spin" />
                                <span className="text-[11px] sm:text-xs">正在加载源视频...</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Exported GIF Card (Right Output) */}
                        <div className={`rounded-xl sm:rounded-2xl overflow-hidden ${theme.surface} flex flex-col min-w-0 min-h-0`}>
                          <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5 flex items-center justify-between text-[11px] sm:text-xs gap-1 shrink-0">
                            <span className="font-semibold truncate">GIF输出预览</span>
                            <span className="font-mono opacity-70 text-[10px] sm:text-xs shrink-0 truncate">
                              {twResult ? (
                                <>
                                  <span className="hidden sm:inline">{twResult.width}×{twResult.height} · {twResult.frameCount}帧 · </span>
                                  {formatBytes(twResult.blob.size)}
                                </>
                              ) : twBusy ? (
                                '生成中'
                              ) : (
                                '待生成'
                              )}
                            </span>
                          </div>
                          <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 pt-0 sm:p-3 sm:pt-0 overflow-hidden">
                            <AnimatePresence mode="wait" initial={false}>
                              {twBusy ? (
                                <motion.div
                                  key="tw-busy"
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  exit={{ opacity: 0, scale: 0.96 }}
                                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                  className="w-full h-full flex items-center justify-center"
                                >
                                  <GifProgressBar label="编码中" progress={twProgress} isDark={isDark} />
                                </motion.div>
                              ) : twResult ? (
                                <motion.div
                                  key={`tw-res-${twResult.url}`}
                                  initial={{ opacity: 0, scale: 0.96 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                                  className="relative w-full h-full flex items-center justify-center"
                                >
                                  <img
                                    src={twResult.url}
                                    alt="GIF输出预览"
                                    draggable={false}
                                    onClick={() => openModalPreview(twResult.url)}
                                    className="w-full h-full object-contain rounded-lg sm:rounded-xl select-none cursor-zoom-in"
                                  />
                                  <div className="absolute bottom-2 right-2 sm:bottom-3 sm:right-3 flex items-center gap-1.5 sm:gap-2 z-20">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openModalPreview(twResult.url);
                                      }}
                                      className="p-2 sm:p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                      title="放大预览"
                                      aria-label="放大预览"
                                    >
                                      <Eye size={14} className="sm:w-4 sm:h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        sendGeneratedGifToSplit(twResult.blob, `x_${tweetData.statusId}.gif`);
                                      }}
                                      className="p-2 sm:p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                      title="拆分为图片帧"
                                      aria-label="拆分为图片帧"
                                    >
                                      <Split size={14} className="sm:w-4 sm:h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        triggerBlobDownload(
                                          twResult.blob,
                                          tweetData.items.length > 1
                                            ? `x_gif_${tweetData.statusId}_${selectedTweetIdx + 1}.gif`
                                            : `x_gif_${tweetData.statusId}.gif`
                                        );
                                      }}
                                      className="p-2 sm:p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                      title="下载 GIF"
                                      aria-label="下载 GIF"
                                    >
                                      <Download size={14} className="sm:w-4 sm:h-4" />
                                    </button>
                                  </div>
                                </motion.div>
                              ) : (
                                <motion.span
                                  key="tw-idle"
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 0.6 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.16 }}
                                  className="text-[11px] sm:text-xs text-center px-1"
                                >
                                  点击设置区“转换为真实 GIF”
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ---------------- MODE 2 PREVIEW: VIDEO -> GIF ---------------- */}
              {mode === 'video-to-gif' && (
                <>
                  {!videoUrl ? (
                    <div
                      onClick={() => vidInputRef.current?.click()}
                      className={`flex-1 w-full flex flex-col items-center justify-center opacity-45 hover:opacity-65 transition-opacity cursor-pointer select-none min-h-[160px] ${
                        isDark ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      <Film size={56} strokeWidth={1} className="mb-4" />
                      <p className="text-base font-light text-center">点击或上传视频文件转换为 GIF</p>
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 grid grid-cols-2 gap-2.5 sm:gap-4 items-stretch lg:max-h-[460px]">
                      {/* Left: Input Video */}
                      <div className={`rounded-xl sm:rounded-2xl overflow-hidden ${theme.surface} flex flex-col min-w-0 min-h-0`}>
                        <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5 flex items-center justify-between text-[11px] sm:text-xs gap-1 shrink-0">
                          <span className="font-semibold truncate">{videoFile?.name}</span>
                          <span className="font-mono opacity-60 text-[10px] sm:text-xs shrink-0">
                            {videoDuration.toFixed(1)}s
                          </span>
                        </div>
                        <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 pt-0 sm:p-3 sm:pt-0 overflow-hidden">
                          <CleanVideoPlayer
                            ref={vidPlayerRef}
                            src={videoUrl}
                            isDark={isDark}
                            playsInline
                            onLoadedMetadata={(e) => {
                              const d = e.currentTarget.duration || 5;
                              setVideoDuration(d);
                              setVidStart(0);
                              setVidEnd(Math.min(d, 8));
                            }}
                          />
                        </div>
                      </div>

                      {/* Right: GIF Output */}
                      <div className={`rounded-xl sm:rounded-2xl overflow-hidden ${theme.surface} flex flex-col min-w-0 min-h-0`}>
                        <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5 flex items-center justify-between text-[11px] sm:text-xs gap-1 shrink-0">
                          <span className="font-semibold truncate">GIF 输出预览</span>
                          <span className="font-mono opacity-70 text-[10px] sm:text-xs shrink-0 truncate">
                            {vidResult ? (
                              <>
                                <span className="hidden sm:inline">{vidResult.width}×{vidResult.height} · {vidResult.frameCount}帧 · </span>
                                {formatBytes(vidResult.blob.size)}
                              </>
                            ) : vidBusy ? (
                              '生成中'
                            ) : (
                              '待生成'
                            )}
                          </span>
                        </div>
                        <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 pt-0 sm:p-3 sm:pt-0 overflow-hidden">
                          <AnimatePresence mode="wait" initial={false}>
                            {vidBusy ? (
                              <motion.div
                                key="vid-busy"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0, scale: 0.96 }}
                                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                className="w-full h-full flex items-center justify-center"
                              >
                                <GifProgressBar label="编码中" progress={vidProgress} isDark={isDark} />
                              </motion.div>
                            ) : vidResult ? (
                              <motion.div
                                key={`vid-res-${vidResult.url}`}
                                initial={{ opacity: 0, scale: 0.96 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                                className="relative w-full h-full flex items-center justify-center"
                              >
                                <img
                                  src={vidResult.url}
                                  alt="GIF 输出结果"
                                  draggable={false}
                                  onClick={() => openModalPreview(vidResult.url)}
                                  className="w-full h-full object-contain rounded-lg sm:rounded-xl select-none cursor-zoom-in"
                                />
                                <div className="absolute bottom-2 right-2 sm:bottom-3 sm:right-3 flex items-center gap-1.5 sm:gap-2 z-20">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openModalPreview(vidResult.url);
                                    }}
                                    className="p-2 sm:p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                    title="放大预览"
                                    aria-label="放大预览"
                                  >
                                    <Eye size={14} className="sm:w-4 sm:h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      sendGeneratedGifToSplit(
                                        vidResult.blob,
                                        `${(videoFile?.name || 'video').replace(/\.[^.]+$/, '')}.gif`
                                      );
                                    }}
                                    className="p-2 sm:p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                    title="拆分为图片帧"
                                    aria-label="拆分为图片帧"
                                  >
                                    <Split size={14} className="sm:w-4 sm:h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      triggerBlobDownload(
                                        vidResult.blob,
                                        `${(videoFile?.name || 'video').replace(/\.[^.]+$/, '')}.gif`
                                      );
                                    }}
                                    className="p-2 sm:p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                    title="下载 GIF"
                                    aria-label="下载 GIF"
                                  >
                                    <Download size={14} className="sm:w-4 sm:h-4" />
                                  </button>
                                </div>
                              </motion.div>
                            ) : (
                              <motion.span
                                key="vid-idle"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 0.6 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.16 }}
                                className="text-[11px] sm:text-xs text-center px-1"
                              >
                                点击设置区“生成 GIF”
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ---------------- MODE 3 PREVIEW: GIF -> VIDEO ---------------- */}
              {mode === 'gif-to-video' && (
                <>
                  {!g2vSourceUrl ? (
                    <div
                      onClick={() => g2vInputRef.current?.click()}
                      className={`flex-1 w-full flex flex-col items-center justify-center opacity-45 hover:opacity-65 transition-opacity cursor-pointer select-none min-h-[160px] ${
                        isDark ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      <Video size={56} strokeWidth={1} className="mb-4" />
                      <p className="text-base font-light text-center">点击上传 GIF 动图转换为视频</p>
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 grid grid-cols-2 gap-2.5 sm:gap-4 items-stretch lg:max-h-[460px]">
                      {/* Left: Input GIF */}
                      <div className={`rounded-xl sm:rounded-2xl overflow-hidden ${theme.surface} flex flex-col min-w-0 min-h-0`}>
                        <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5 flex items-center justify-between text-[11px] sm:text-xs gap-1 shrink-0">
                          <span className="font-semibold truncate">原始 GIF</span>
                          <span className="font-mono opacity-60 text-[10px] sm:text-xs shrink-0">
                            {g2vDecoded ? `${g2vDecoded.width}×${g2vDecoded.height}` : ''}
                          </span>
                        </div>
                        <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 pt-0 sm:p-3 sm:pt-0 overflow-hidden">
                          <img
                            src={g2vSourceUrl}
                            alt="原始 GIF"
                            draggable={false}
                            className="w-full h-full object-contain rounded-lg sm:rounded-xl select-none"
                          />
                        </div>
                      </div>

                      {/* Right: Output Video */}
                      <div className={`rounded-xl sm:rounded-2xl overflow-hidden ${theme.surface} flex flex-col min-w-0 min-h-0`}>
                        <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5 flex items-center justify-between text-[11px] sm:text-xs gap-1 shrink-0">
                          <span className="font-semibold truncate">导出视频结果</span>
                          <span className="font-mono opacity-70 text-[10px] sm:text-xs shrink-0 truncate">
                            {g2vResult
                              ? `${g2vResult.ext.toUpperCase()} · ${formatBytes(g2vResult.blob.size)}`
                              : g2vBusy
                                ? '生成中'
                                : '待生成'}
                          </span>
                        </div>
                        <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 pt-0 sm:p-3 sm:pt-0 overflow-hidden">
                          <AnimatePresence mode="wait" initial={false}>
                            {g2vBusy ? (
                              <motion.div
                                key="g2v-busy"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0, scale: 0.96 }}
                                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                className="w-full h-full flex items-center justify-center"
                              >
                                <GifProgressBar label="录制中" progress={g2vProgress} isDark={isDark} />
                              </motion.div>
                            ) : g2vResult ? (
                              <motion.div
                                key={`g2v-res-${g2vResult.url}`}
                                initial={{ opacity: 0, scale: 0.96 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                                className="relative w-full h-full flex items-center justify-center"
                              >
                                <CleanVideoPlayer
                                  src={g2vResult.url}
                                  isDark={isDark}
                                  rightInset
                                  loop
                                  autoPlay
                                  playsInline
                                />
                                <div className="absolute bottom-2 right-2 sm:bottom-3 sm:right-3 flex items-center gap-1.5 sm:gap-2 z-20">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      triggerBlobDownload(
                                        g2vResult.blob,
                                        `${(g2vFile?.name || 'gif').replace(/\.[^.]+$/, '')}.${g2vResult.ext}`
                                      );
                                    }}
                                    className="p-2 sm:p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                    title={`下载 ${g2vResult.ext.toUpperCase()}`}
                                    aria-label={`下载 ${g2vResult.ext.toUpperCase()}`}
                                  >
                                    <Download size={14} className="sm:w-4 sm:h-4" />
                                  </button>
                                </div>
                              </motion.div>
                            ) : (
                              <motion.span
                                key="g2v-idle"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 0.6 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.16 }}
                                className="text-[11px] sm:text-xs text-center px-1"
                              >
                                点击设置区“导出视频”
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ---------------- MODE 4 PREVIEW: IMAGES -> GIF ---------------- */}
              {mode === 'images-to-gif' && (
                <>
                  {imgFrames.length === 0 ? (
                    <div
                      onClick={() => i2gInputRef.current?.click()}
                      className={`flex-1 w-full flex flex-col items-center justify-center opacity-45 hover:opacity-65 transition-opacity cursor-pointer select-none min-h-[160px] ${
                        isDark ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      <Images size={56} strokeWidth={1} className="mb-4" />
                      <p className="text-base font-light text-center">点击上传多张图片合成为 GIF</p>
                    </div>
                  ) : (
                    <>
                      {/* Mobile Left-Input / Right-Output Fixed-Height Preview Pair (queue overlays z-30 without resizing) */}
                      {!isDesktopViewport && (() => {
                        const activeFrameIdx = imgFrames.findIndex((f) => f.id === activeImgFrameId);
                        const safeIdx = activeFrameIdx >= 0 ? activeFrameIdx : 0;
                        const activeFrame = imgFrames[safeIdx];
                        return (
                          <div className="lg:hidden flex-1 min-h-0 grid grid-cols-2 gap-2.5 items-stretch">
                            <div className={`rounded-xl overflow-hidden ${theme.surface} flex flex-col min-h-0 min-w-0`}>
                              <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] gap-1 shrink-0">
                                <span className="font-semibold truncate">输入帧 #{safeIdx + 1}</span>
                                <span className="font-mono opacity-60 text-[10px] shrink-0">
                                  共 {imgFrames.length} 张
                                </span>
                              </div>
                              <div
                                className="flex-1 min-h-0 flex items-center justify-center p-2 overflow-hidden"
                                style={i2gTransparent ? CHECKER_BG_STYLE : undefined}
                              >
                                {activeFrame && (
                                  <img
                                    src={activeFrame.url}
                                    alt={activeFrame.name}
                                    draggable={false}
                                    className="w-full h-full object-contain rounded-lg select-none"
                                  />
                                )}
                              </div>
                            </div>

                            <div className={`rounded-xl overflow-hidden ${theme.surface} flex flex-col min-h-0 min-w-0`}>
                              <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] gap-1 shrink-0">
                                <span className="font-semibold truncate">GIF输出预览</span>
                                <span className="font-mono opacity-70 text-[10px] shrink-0 truncate">
                                  {i2gResult
                                    ? `${i2gResult.frameCount}帧 · ${formatBytes(i2gResult.blob.size)}`
                                    : i2gBusy
                                      ? '合成中'
                                      : '待合成'}
                                </span>
                              </div>
                              <div
                                className="relative flex-1 min-h-0 flex items-center justify-center p-2 overflow-hidden"
                                style={i2gResult && i2gTransparent ? CHECKER_BG_STYLE : undefined}
                              >
                                <AnimatePresence mode="wait" initial={false}>
                                  {i2gBusy ? (
                                    <motion.div
                                      key="i2g-mob-busy"
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: 1 }}
                                      exit={{ opacity: 0, scale: 0.96 }}
                                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                      className="w-full h-full flex items-center justify-center"
                                    >
                                      <GifProgressBar label="合成中" progress={i2gProgress} isDark={isDark} />
                                    </motion.div>
                                  ) : i2gResult ? (
                                    <motion.div
                                      key={`i2g-mob-res-${i2gResult.url}`}
                                      initial={{ opacity: 0, scale: 0.96 }}
                                      animate={{ opacity: 1, scale: 1 }}
                                      exit={{ opacity: 0 }}
                                      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                                      className="relative w-full h-full flex items-center justify-center"
                                    >
                                      <img
                                        src={i2gResult.url}
                                        alt="合成 GIF"
                                        draggable={false}
                                        onClick={() => openModalPreview(i2gResult.url)}
                                        className="w-full h-full object-contain rounded-lg select-none cursor-zoom-in"
                                      />
                                      <div className="absolute bottom-2 right-2 flex items-center gap-1.5 z-20">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openModalPreview(i2gResult.url);
                                          }}
                                          className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                          title="放大预览"
                                          aria-label="放大预览"
                                        >
                                          <Eye size={14} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            triggerBlobDownload(i2gResult.blob, `animated_${Date.now()}.gif`);
                                          }}
                                          className="p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                          title="下载 GIF"
                                          aria-label="下载 GIF"
                                        >
                                          <Download size={14} />
                                        </button>
                                      </div>
                                    </motion.div>
                                  ) : (
                                    <motion.span
                                      key="i2g-mob-idle"
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: 0.6 }}
                                      exit={{ opacity: 0 }}
                                      transition={{ duration: 0.16 }}
                                      className="text-[11px] text-center px-1"
                                    >
                                      点击设置区“合成 GIF”
                                    </motion.span>
                                  )}
                                </AnimatePresence>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Desktop Output + Sticky Magnetic Fluid 2D Drag-Reorder Grid */}
                      <div className="hidden lg:block space-y-5 pb-12">
                        <AnimatePresence mode="wait" initial={false}>
                          {i2gBusy ? (
                            <motion.div
                              key="i2g-desk-busy"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.2 }}
                              className={`rounded-2xl overflow-hidden border ${theme.border} ${theme.surface} h-[220px] flex items-center justify-center`}
                            >
                              <GifProgressBar label="合成中" progress={i2gProgress} isDark={isDark} />
                            </motion.div>
                          ) : i2gResult ? (
                            <motion.div
                              key={`i2g-desk-res-${i2gResult.url}`}
                              initial={{ opacity: 0, scale: 0.98 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                              className={`rounded-2xl overflow-hidden border ${theme.border} ${theme.surface}`}
                            >
                              <div className="px-4 py-2.5 flex items-center justify-between text-xs border-b border-black/[0.06] dark:border-white/[0.06]">
                                <span className="font-semibold">合成 GIF 效果</span>
                                <span className="font-mono opacity-70">
                                  {i2gResult.width}×{i2gResult.height} · {i2gResult.frameCount} 帧 · {formatBytes(i2gResult.blob.size)}
                                </span>
                              </div>
                              <div className="relative p-4 flex items-center justify-center h-[340px]" style={CHECKER_BG_STYLE}>
                                <img
                                  src={i2gResult.url}
                                  alt="合成 GIF"
                                  draggable={false}
                                  onClick={() => openModalPreview(i2gResult.url)}
                                  className="w-full h-full object-contain select-none cursor-zoom-in"
                                />
                                <div className="absolute bottom-4 right-4 flex items-center gap-2 z-20">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openModalPreview(i2gResult.url);
                                    }}
                                    className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                    title="放大预览"
                                    aria-label="放大预览"
                                  >
                                    <Eye size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      triggerBlobDownload(i2gResult.blob, `animated_${Date.now()}.gif`);
                                    }}
                                    className="p-2.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-sm shadow-lg border border-white/10"
                                    title="下载 GIF"
                                    aria-label="下载 GIF"
                                  >
                                    <Download size={16} />
                                  </button>
                                </div>
                              </div>
                            </motion.div>
                          ) : null}
                        </AnimatePresence>

                        <div>
                          <div className="flex items-center justify-between mb-2.5 px-1">
                            <span className={`text-xs font-semibold ${theme.textHighlight}`}>
                              图片序列 ({imgFrames.length} 帧 · 拖拽卡片调整顺序)
                            </span>
                            <button
                              type="button"
                              onClick={clearAllImgFrames}
                              className={`h-7 px-2.5 rounded-[7px] text-[11px] font-medium ${theme.btnBg}`}
                            >
                              清空列表
                            </button>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 auto-rows-fr">
                            {imgFrames.map((frame, idx) => {
                              const isDragged = gridDragId === frame.id;
                              return (
                                <motion.div
                                  key={frame.id}
                                  ref={(node) => {
                                    if (node) gridCardElsRef.current.set(frame.id, node);
                                    else gridCardElsRef.current.delete(frame.id);
                                  }}
                                  layout="position"
                                  transition={QUEUE_REORDER_SPRING}
                                  onPointerDown={(e) => handleGridCardPointerDown(e, frame.id)}
                                  className={`h-full rounded-xl overflow-hidden border ${theme.border} ${theme.surface} flex flex-col select-none cursor-grab active:cursor-grabbing transition-[opacity,transform,box-shadow] ${
                                    isDragged ? 'opacity-25 scale-[0.97] border-dashed' : 'hover:shadow-md'
                                  }`}
                                  title="按住拖拽调整顺序"
                                >
                                  {/* Uniform fixed-aspect box with centered adaptive fit image */}
                                  <div
                                    className="w-full aspect-square flex items-center justify-center p-2.5 overflow-hidden shrink-0"
                                    style={CHECKER_BG_STYLE}
                                  >
                                    <img
                                      src={frame.url}
                                      alt={frame.name}
                                      draggable={false}
                                      className="w-full h-full object-contain select-none pointer-events-none"
                                    />
                                  </div>
                                  {/* Action bar pinned firmly to bottom */}
                                  <div
                                    className={`mt-auto px-2 py-1.5 border-t ${theme.border} flex items-center justify-between gap-1 text-[10px] shrink-0`}
                                  >
                                    <span className="inline-flex items-center gap-1 font-mono font-semibold opacity-75">
                                      <GripVertical size={11} className="opacity-50" />
                                      #{idx + 1}
                                    </span>
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => moveImgFrame(idx, -1)}
                                        className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-25"
                                        title="前移"
                                      >
                                        <ArrowUp size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === imgFrames.length - 1}
                                        onClick={() => moveImgFrame(idx, 1)}
                                        className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-25"
                                        title="后移"
                                      >
                                        <ArrowDown size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => removeImgFrame(frame.id)}
                                        className="p-1 rounded text-red-500 hover:bg-red-500/15"
                                        title="删除"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}

              {/* ---------------- MODE 5 PREVIEW: GIF SPLIT ---------------- */}
              {mode === 'gif-split' && (
                <>
                  {!splitDecoded ? (
                    <div
                      onClick={() => splitInputRef.current?.click()}
                      className={`flex-1 w-full flex flex-col items-center justify-center opacity-45 hover:opacity-65 transition-opacity cursor-pointer select-none min-h-[200px] ${
                        isDark ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {splitBusy ? (
                        <Loader2 size={44} className="animate-spin mb-4" />
                      ) : (
                        <Split size={56} strokeWidth={1} className="mb-4" />
                      )}
                      <p className="text-base font-light text-center">
                        {splitBusy ? '正在逐帧解析 GIF...' : '点击上传 GIF 动图拆分为逐帧图片'}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 auto-rows-max pb-4 lg:pb-12">
                      {splitDecoded.frames.map((frame, idx) => {
                        const ext =
                          splitFormat === 'image/jpeg' ? 'jpg' : splitFormat === 'image/webp' ? 'webp' : 'png';
                        return (
                          <div
                            key={frame.index}
                            className={`rounded-xl overflow-hidden border ${theme.border} ${theme.surface} flex flex-col`}
                          >
                            <div
                              className="relative aspect-square flex items-center justify-center p-2"
                              style={CHECKER_BG_STYLE}
                            >
                              <img
                                src={frame.previewUrl}
                                alt={`Frame ${idx + 1}`}
                                draggable={false}
                                className="max-w-full max-h-full object-contain select-none"
                              />
                            </div>
                            <div className="px-2.5 py-2 flex items-center justify-between gap-1 text-[10px]">
                              <div className="flex flex-col leading-tight">
                                <span className={`font-mono font-semibold ${theme.textHighlight}`}>
                                  #{String(idx + 1).padStart(2, '0')}
                                </span>
                                <span className="font-mono opacity-55">{frame.delayMs}ms</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openModalPreview(frame.previewUrl)}
                                  className={`p-1.5 rounded-[7px] ${theme.btnBg}`}
                                  title="放大预览"
                                >
                                  <Eye size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (frame.blob) {
                                      triggerBlobDownload(
                                        frame.blob,
                                        `frame_${String(idx + 1).padStart(3, '0')}.${ext}`
                                      );
                                    }
                                  }}
                                  className={`p-1.5 rounded-[7px] ${theme.btnBg}`}
                                  title="下载单帧"
                                >
                                  <Download size={12} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Twitter / X multi-media horizontal list: fixed bottom strip on desktop, collapsible overlay drawer on mobile */}
          {mode === 'twitter' && tweetData && tweetData.items.length > 1 && (
            <>
              <div className={`hidden lg:flex relative z-20 w-full px-4 py-2.5 border-t ${theme.border} shrink-0 items-center gap-2 overflow-x-auto no-scrollbar`}>
                {tweetData.items.map((item, idx) => {
                  const cached = twResultsMap[item.id];
                  const isRenderingThis = twBusyItemId === item.id;
                  const isActive = selectedTweetIdx === idx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedTweetIdx(idx)}
                      className={`relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 flex items-center justify-center transition-[border-color,opacity,transform] active:scale-95 ${
                        isActive
                          ? isDark
                            ? 'border-white shadow-md'
                            : 'border-[#141416] shadow-md'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      } ${
                        cached
                          ? ''
                          : isDark
                            ? 'bg-white/[0.08] text-white/85'
                            : 'bg-black/[0.06] text-[#141416]/85'
                      }`}
                      title={
                        cached
                          ? `${item.kind === 'gif' ? '动图' : '视频'} #${idx + 1}（已渲染）`
                          : isRenderingThis
                            ? `${item.kind === 'gif' ? '动图' : '视频'} #${idx + 1}（渲染中）`
                            : `${item.kind === 'gif' ? '动图' : '视频'} #${idx + 1}（点击渲染）`
                      }
                      aria-label={`媒体 ${idx + 1}`}
                    >
                      {cached ? (
                        <>
                          <img
                            src={cached.url}
                            alt={`媒体 ${idx + 1}`}
                            draggable={false}
                            className="w-full h-full object-cover pointer-events-none select-none"
                          />
                          <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                            {idx + 1}
                          </span>
                        </>
                      ) : isRenderingThis ? (
                        <>
                          <Loader2 size={15} className="animate-spin opacity-80" />
                          <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                            {idx + 1}
                          </span>
                        </>
                      ) : (
                        <span className="text-sm font-bold font-mono leading-none select-none">
                          {idx + 1}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="lg:hidden absolute bottom-0 inset-x-0 z-30 flex flex-col items-center pointer-events-none">
                <AnimatePresence mode="wait" initial={false}>
                  {isMobileTwQueueOpen ? (
                    <motion.div
                      ref={setMobileTwDrawerEl}
                      key="mobile-tw-queue-open"
                      initial={{ opacity: 0.96 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      style={glassPanelStyle(isDark)}
                      className={`pointer-events-auto w-full min-w-0 rounded-none border-t border-b-0 ${theme.border}`}
                      data-mobile-ignore-scroll="true"
                    >
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <div className={`flex items-center justify-between px-3 py-1.5 border-b ${theme.border}`}>
                          <span className={`text-[11px] font-semibold tabular-nums whitespace-nowrap ${theme.textHighlight}`}>
                            图片列表 ({tweetData.items.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsMobileTwQueueOpen(false)}
                            className={`inline-flex items-center gap-0.5 text-[11px] font-medium px-1.5 py-0.5 rounded-[6px] shrink-0 transition-opacity opacity-80 hover:opacity-100 ${theme.textMain}`}
                            title="收起图片列表"
                            aria-label="收起图片列表"
                          >
                            <span>收起</span>
                            <ChevronDown size={13} />
                          </button>
                        </div>
                        <div className="w-full min-w-0 px-2.5 py-2 flex items-center gap-2 overflow-x-auto overflow-y-hidden no-scrollbar select-none">
                          {tweetData.items.map((item, idx) => {
                            const cached = twResultsMap[item.id];
                            const isRenderingThis = twBusyItemId === item.id;
                            const isActive = selectedTweetIdx === idx;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setSelectedTweetIdx(idx)}
                                className={`relative shrink-0 w-12 h-12 rounded-[8px] overflow-hidden border-2 flex items-center justify-center transition-[border-color,opacity,transform] active:scale-95 ${
                                  isActive
                                    ? isDark
                                      ? 'border-white shadow-md'
                                      : 'border-[#141416] shadow-md'
                                    : 'border-transparent opacity-75'
                                } ${
                                  cached
                                    ? ''
                                    : isDark
                                      ? 'bg-white/[0.08] text-white/85'
                                      : 'bg-black/[0.06] text-[#141416]/85'
                                }`}
                                title={
                                  cached
                                    ? `${item.kind === 'gif' ? '动图' : '视频'} #${idx + 1}（已渲染）`
                                    : isRenderingThis
                                      ? `${item.kind === 'gif' ? '动图' : '视频'} #${idx + 1}（渲染中）`
                                      : `${item.kind === 'gif' ? '动图' : '视频'} #${idx + 1}（点击渲染）`
                                }
                                aria-label={`媒体 ${idx + 1}`}
                              >
                                {cached ? (
                                  <>
                                    <img
                                      src={cached.url}
                                      alt={`媒体 ${idx + 1}`}
                                      draggable={false}
                                      className="w-full h-full object-cover pointer-events-none select-none"
                                    />
                                    <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                                      {idx + 1}
                                    </span>
                                  </>
                                ) : isRenderingThis ? (
                                  <>
                                    <Loader2 size={15} className="animate-spin opacity-80" />
                                    <span className="pointer-events-none absolute top-0.5 left-0.5 bg-black/65 text-white text-[8px] font-bold font-mono leading-none px-1 py-0.5 rounded-[4px]">
                                      {idx + 1}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-sm font-bold font-mono leading-none select-none">
                                    {idx + 1}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    </motion.div>
                  ) : (
                    <motion.button
                      key="mobile-tw-queue-closed"
                      type="button"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      onClick={() => setIsMobileTwQueueOpen(true)}
                      style={glassPanelStyle(isDark)}
                      className={`pointer-events-auto h-7 px-3.5 rounded-t-[10px] border-t border-x border-b-0 ${theme.border} inline-flex items-center gap-1.5 text-[11px] font-medium ${theme.textHighlight}`}
                      title="展开图片列表"
                      aria-label="展开图片列表"
                    >
                      <ChevronUp size={13} />
                      <span>图片列表 ({tweetData.items.length})</span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </>
          )}

          {/* Mobile CalendarEditor-style collapsible horizontal queue for Images -> GIF */}
          {mode === 'images-to-gif' && imgFrames.length > 0 && (
            <MobileDraggableQueue
              items={imgFrames.map((f, idx) => ({
                id: f.id,
                thumbSrc: f.url,
                name: f.name,
                badgeText: String(idx + 1),
              }))}
              activeId={activeImgFrameId}
              onSelect={(id) => setActiveImgFrameId(id)}
              onReorderIds={reorderImgFramesByIds}
              onUploadClick={() => i2gInputRef.current?.click()}
              onRemoveId={removeImgFrame}
              isOpen={isMobileI2gQueueOpen}
              onToggleOpen={setIsMobileI2gQueueOpen}
              onHeightChange={setMobileI2gCutPx}
              isDark={isDark}
              imageFit="contain"
              panelStyle={glassPanelStyle(isDark)}
            />
          )}

          {/* Desktop 2D sticky drag floating portal ghost */}
          {typeof document !== 'undefined' &&
            gridDragId &&
            gridDragBox &&
            (() => {
              const draggedIdx = imgFrames.findIndex((f) => f.id === gridDragId);
              const draggedFrame = draggedIdx >= 0 ? imgFrames[draggedIdx] : null;
              if (!draggedFrame) return null;
              return createPortal(
                <motion.div
                  style={{
                    position: 'fixed',
                    left: 0,
                    top: 0,
                    x: gridGhostX,
                    y: gridGhostY,
                    width: gridDragBox.w,
                    height: gridDragBox.h,
                    zIndex: 120,
                    pointerEvents: 'none',
                    boxShadow: '0 18px 40px -6px rgba(0, 0, 0, 0.45)',
                  }}
                  initial={{ scale: 1 }}
                  animate={{ scale: 1.05 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  className={`rounded-xl overflow-hidden border-2 ${
                    isDark ? 'border-white bg-[#18181c]' : 'border-[#141416] bg-white'
                  } flex flex-col`}
                >
                  <div className="w-full aspect-square flex items-center justify-center p-2.5" style={CHECKER_BG_STYLE}>
                    <img
                      src={draggedFrame.url}
                      alt={draggedFrame.name}
                      draggable={false}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className={`mt-auto px-2 py-1.5 border-t ${theme.border} flex items-center justify-between text-[10px]`}>
                    <span className="font-mono font-semibold">#{draggedIdx + 1}</span>
                  </div>
                </motion.div>,
                document.body
              );
            })()}
        </div>
      </main>
    </div>
  );
};

export default GifStudio;
