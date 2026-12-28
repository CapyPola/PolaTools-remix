import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  X,
  Sun,
  Moon,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Home,
  Loader2,
  Download,
} from 'lucide-react';
import Background from './components/Background';
import AsciiTitleCanvas from './components/AsciiTitleCanvas';
import MobileNavDock from './components/MobileNavDock';
import PWAInstallModal from './components/PWAInstallModal';
import { TOOLS_LIST, EXTERNAL_LINKS_LIST, PROFILE_CONFIG } from './constants';

const toolLoaders = {
  '9': () => import('./components/GlassGenerator'),
  '1': () => import('./components/ImageCompressor'),
  '4': () => import('./components/CssGradientGenerator'),
  '2': () => import('./components/JsonFormatter'),
  '3': () => import('./components/Base64Converter'),
  '5': () => import('./components/PolaroidCalculator'),
  '6': () => import('./components/PolaroidFrameGenerator'),
  '11': () => import('./components/PolaroidBackgroundGenerator'),
  '12': () => import('./components/CalendarEditor'),
  '7': () => import('./components/ImageWatermark'),
  '8': () => import('./components/FilmReciprocityCalculator'),
  '10': () => import('./components/CameraExposureCalculator'),
  '13': () => import('./components/AsciiArtist'),
  '14': () => import('./components/HalftonePrinter'),
} as const;

const prefetchedToolIds = new Set<string>();
const preloadToolById = (id: string) => {
  if (prefetchedToolIds.has(id)) return;
  const loader = toolLoaders[id as keyof typeof toolLoaders];
  if (loader) {
    prefetchedToolIds.add(id);
    void loader();
  }
};

const GlassGenerator = lazy(toolLoaders['9']);
const ImageCompressor = lazy(toolLoaders['1']);
const CssGradientGenerator = lazy(toolLoaders['4']);
const JsonFormatter = lazy(toolLoaders['2']);
const Base64Converter = lazy(toolLoaders['3']);
const PolaroidCalculator = lazy(toolLoaders['5']);
const PolaroidFrameGenerator = lazy(toolLoaders['6']);
const PolaroidBackgroundGenerator = lazy(toolLoaders['11']);
const CalendarEditor = lazy(toolLoaders['12']);
const ImageWatermark = lazy(toolLoaders['7']);
const FilmReciprocityCalculator = lazy(toolLoaders['8']);
const CameraExposureCalculator = lazy(toolLoaders['10']);
const AsciiArtist = lazy(toolLoaders['13']);
const HalftonePrinter = lazy(toolLoaders['14']);
import { ToolItem } from './types';
import {
  glassSidebarStyle,
  glassInputStyle,
  glassButtonStyle,
  glassNavActiveStyle,
  GLASS_FLOATING_BTN_CLASS,
} from './utils/glassTheme';
import { useCachedState } from './utils/toolCache';
import { usePWAInstall } from './utils/usePWAInstall';

// Fires once the lazy-loaded tool chunk commits inside Suspense, without
// adding any opacity/transform wrapper that would create a Backdrop Root.
const ToolReadySignal: React.FC<{ onReady: () => void; children: React.ReactNode }> = ({
  onReady,
  children,
}) => {
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    onReadyRef.current();
  }, []);

  return <>{children}</>;
};

type RevealPhase = 'loading' | 'reveal-end' | 'switch-start' | 'switch-end' | 'idle';

// Sibling frosted focus-reveal curtain rendered *above* the tool container
// (never wrapping it). Because no ancestor of the tool ever animates opacity,
// transform, or filter, the tool's own backdrop-filter stays 100% active from
// frame 0 while the curtain smoothly focuses the UI in and dissolves its spinner.
const ToolRevealCurtain: React.FC<{
  isActive: boolean;
  isReady: boolean;
  isDark: boolean;
}> = ({ isActive, isReady, isDark }) => {
  const [phase, setPhase] = useState<RevealPhase>(() => (isReady ? 'idle' : 'loading'));
  const [spinnerVisible, setSpinnerVisible] = useState(() => !isReady);
  const wasActiveRef = useRef(isActive);
  const wasReadyRef = useRef(isReady);
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearScheduled = useCallback(() => {
    if (raf1Ref.current !== null) {
      cancelAnimationFrame(raf1Ref.current);
      raf1Ref.current = null;
    }
    if (raf2Ref.current !== null) {
      cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const justBecameReady = isReady && !wasReadyRef.current;
    const justBecameActive = isActive && !wasActiveRef.current;
    wasReadyRef.current = isReady;
    wasActiveRef.current = isActive;

    if (!isActive) {
      clearScheduled();
      if (isReady) {
        setPhase('idle');
        setSpinnerVisible(false);
      }
      return;
    }

    if (!isReady) {
      clearScheduled();
      setPhase('loading');
      setSpinnerVisible(true);
      return;
    }

    if (justBecameReady) {
      clearScheduled();
      if (prefersReduced) {
        setSpinnerVisible(false);
        setPhase('idle');
        return;
      }
      // Keep the frosted curtain up for two frames so the tool's real
      // backdrop-filter surface paints underneath before starting the focus-in.
      raf1Ref.current = requestAnimationFrame(() => {
        raf2Ref.current = requestAnimationFrame(() => {
          setSpinnerVisible(false);
          setPhase('reveal-end');
          timerRef.current = setTimeout(() => {
            setPhase('idle');
            timerRef.current = null;
          }, 380);
        });
      });
      return;
    }

    if (justBecameActive) {
      clearScheduled();
      if (prefersReduced) {
        setSpinnerVisible(false);
        setPhase('idle');
        return;
      }
      setSpinnerVisible(false);
      setPhase('switch-start');
      raf1Ref.current = requestAnimationFrame(() => {
        raf2Ref.current = requestAnimationFrame(() => {
          setPhase('switch-end');
          timerRef.current = setTimeout(() => {
            setPhase('idle');
            timerRef.current = null;
          }, 280);
        });
      });
    }
  }, [isActive, isReady, clearScheduled]);

  useEffect(() => clearScheduled, [clearScheduled]);

  if (phase === 'idle') return null;

  const isLoading = phase === 'loading';
  const isSwitchStart = phase === 'switch-start';
  const isFadingOut = phase === 'reveal-end' || phase === 'switch-end';

  const bgRgb = isDark ? '22, 22, 26' : '244, 244, 247';
  const startAlpha = isDark ? 0.5 : 0.54;
  const switchAlpha = isDark ? 0.22 : 0.24;

  const curtainStyle: React.CSSProperties = {
    backgroundColor: isLoading
      ? `rgba(${bgRgb}, ${startAlpha})`
      : isSwitchStart
        ? `rgba(${bgRgb}, ${switchAlpha})`
        : `rgba(${bgRgb}, 0)`,
    backdropFilter: isLoading
      ? 'blur(32px) saturate(180%)'
      : isSwitchStart
        ? 'blur(14px) saturate(120%)'
        : 'blur(0px) saturate(100%)',
    WebkitBackdropFilter: isLoading
      ? 'blur(32px) saturate(180%)'
      : isSwitchStart
        ? 'blur(14px) saturate(120%)'
        : 'blur(0px) saturate(100%)',
    transitionProperty: isFadingOut
      ? 'backdrop-filter, -webkit-backdrop-filter, background-color'
      : 'none',
    transitionDuration: phase === 'switch-end' ? '240ms' : phase === 'reveal-end' ? '340ms' : '0ms',
    transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
    pointerEvents: isLoading ? 'auto' : 'none',
  };

  const showSpinnerNode = isLoading || phase === 'reveal-end';

  return (
    <div
      aria-hidden={!isLoading}
      style={curtainStyle}
      className="absolute -top-14 bottom-0 inset-x-0 z-[35] flex items-center justify-center pt-14"
    >
      {showSpinnerNode && (
        <div
          style={{
            opacity: spinnerVisible ? 1 : 0,
            transform: spinnerVisible
              ? 'translateY(0px) scale(1)'
              : 'translateY(-8px) scale(0.92)',
            transition: 'opacity 200ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={`flex items-center gap-2.5 px-4 py-2.5 rounded-2xl text-xs font-medium border ${
            isDark
              ? 'bg-white/[0.08] border-white/[0.14] text-white/85 shadow-[0_12px_32px_rgba(0,0,0,0.32)]'
              : 'bg-white/70 border-black/[0.08] text-[#141416] shadow-[0_12px_28px_rgba(15,23,42,0.12)]'
          }`}
        >
          <Loader2 size={15} className="animate-spin opacity-80" />
          <span>正在加载工具模块...</span>
        </div>
      )}
    </div>
  );
};

const App: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeToolId, setActiveToolId] = useState<string | null>(null);
  // Keep visited tools mounted in memory so switching tools never loses uploads/edits
  const [mountedToolIds, setMountedToolIds] = useState<string[]>([]);
  const [readyToolIds, setReadyToolIds] = useState<Record<string, boolean>>({});
  const [sidebarCollapsed, setSidebarCollapsed] = useCachedState<boolean>('shell:sidebarCollapsed', false);

  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  });

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    const win = window as Window & { __dismissAsciiSplash?: () => void };
    win.__dismissAsciiSplash?.();
  }, []);

  const { isInstalled, environment, promptInstall } = usePWAInstall();
  const [showInstallModal, setShowInstallModal] = useState(false);

  useEffect(() => {
    const nextColor =
      activeToolId !== null
        ? isDark
          ? '#16161a'
          : '#f4f4f7'
        : isDark
          ? '#0f172a'
          : '#e6e8ee';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', nextColor);
    }
    document.documentElement.style.backgroundColor = nextColor;
    document.body.style.backgroundColor = nextColor;
  }, [isDark, activeToolId]);

  const handleInstallClick = async () => {
    const res = await promptInstall();
    if (res === 'unavailable') {
      setShowInstallModal(true);
    }
  };

  const normalizedQuery = searchTerm.trim().toLowerCase();

  const matchesQuery = (item: ToolItem) => {
    if (!normalizedQuery) return true;
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.description.toLowerCase().includes(normalizedQuery) ||
      item.tags.some(tag => tag.toLowerCase().includes(normalizedQuery)) ||
      (item.isExternal ? item.url.toLowerCase().includes(normalizedQuery) : false)
    );
  };

  const filteredTools = TOOLS_LIST.filter(matchesQuery);
  const filteredLinks = EXTERNAL_LINKS_LIST.filter(matchesQuery);

  const toggleTheme = () => setIsDark(prev => !prev);

  const handleNavigate = (id: string) => {
    setMountedToolIds(prev => (prev.includes(id) ? prev : [...prev, id]));
    setActiveToolId(id);
  };

  const handleBack = () => {
    setActiveToolId(null);
  };

  const renderToolContentById = (id: string) => {
    switch (id) {
      case '9': return <GlassGenerator onBack={handleBack} isDark={isDark} embedded />;
      case '1': return <ImageCompressor onBack={handleBack} isDark={isDark} embedded />;
      case '4': return <CssGradientGenerator onBack={handleBack} isDark={isDark} embedded />;
      case '2': return <JsonFormatter onBack={handleBack} isDark={isDark} embedded />;
      case '3': return <Base64Converter onBack={handleBack} isDark={isDark} embedded />;
      case '5': return <PolaroidCalculator onBack={handleBack} isDark={isDark} embedded />;
      case '6': return <PolaroidFrameGenerator onBack={handleBack} isDark={isDark} embedded />;
      case '11': return <PolaroidBackgroundGenerator onBack={handleBack} isDark={isDark} embedded />;
      case '12': return <CalendarEditor onBack={handleBack} isDark={isDark} embedded />;
      case '7': return <ImageWatermark onBack={handleBack} isDark={isDark} embedded />;
      case '8': return <FilmReciprocityCalculator onBack={handleBack} isDark={isDark} embedded />;
      case '10': return <CameraExposureCalculator onBack={handleBack} isDark={isDark} embedded />;
      case '13': return <AsciiArtist onBack={handleBack} isDark={isDark} embedded />;
      case '14': return <HalftonePrinter onBack={handleBack} isDark={isDark} embedded />;
      default: return null;
    }
  };

  const markToolReady = useCallback((id: string) => {
    setReadyToolIds(prev => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);

  const renderToolById = (id: string) => {
    const isActive = activeToolId === id;
    const isReady = Boolean(readyToolIds[id]);
    return (
      <>
        <Suspense fallback={null}>
          <ToolReadySignal onReady={() => markToolReady(id)}>
            {renderToolContentById(id)}
          </ToolReadySignal>
        </Suspense>
        <ToolRevealCurtain isActive={isActive} isReady={isReady} isDark={isDark} />
      </>
    );
  };

  // Flat VinylCard-matched sidebar palette
  const sbTextPrimary = isDark ? 'text-white' : 'text-[#141416]';
  const sbTextSecondary = isDark ? 'text-white/75' : 'text-[#3a3a40]';
  const sbTextMuted = isDark ? 'text-white/45' : 'text-[#73737c]';
  const sbHoverBg = isDark ? 'hover:bg-white/[0.07]' : 'hover:bg-black/[0.045]';
  const sbDivider = isDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const sbActiveIcon = isDark ? 'text-[#3b9eff]' : 'text-[#0071e3]';

  return (
    <div
      style={{ height: 'var(--app-height, 100dvh)' }}
      className={`lg:!h-screen overflow-hidden overscroll-none lg:flex relative font-sans select-none transition-colors duration-500 ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
    >
      <Background isDark={isDark} />

      {/* ===================================================================== */}
      {/* DESKTOP LEFT SIDEBAR (lg+)                                            */}
      {/* ===================================================================== */}
      <aside
        style={{
          ...glassSidebarStyle(isDark),
          width: sidebarCollapsed ? 64 : 228,
          transition: 'width 300ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="hidden lg:flex h-full shrink-0 flex-col overflow-hidden relative z-30 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
      >
          {/* Brand Header + Flat Collapse Toggle */}
          <div className={`h-14 flex items-center shrink-0 px-3 whitespace-nowrap ${sidebarCollapsed ? 'justify-center' : 'justify-between'}`}>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={handleBack}
                className="flex items-center gap-2 pl-1 py-1 rounded-lg transition-opacity hover:opacity-80 min-w-0"
                title="返回主页"
              >
                <img
                  src={PROFILE_CONFIG.avatarUrl}
                  alt={PROFILE_CONFIG.name}
                  className="w-6 h-6 rounded-[7px] object-cover shrink-0"
                />
                <span className={`text-[15px] font-bold tracking-tight truncate ${sbTextPrimary}`}>
                  {PROFILE_CONFIG.name}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed(prev => !prev)}
              className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 transition-colors ${sbTextMuted} ${sbHoverBg} hover:${sbTextPrimary}`}
              title={sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'}
              aria-label={sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={15} strokeWidth={1.75} /> : <PanelLeftClose size={15} strokeWidth={1.75} />}
            </button>
          </div>

          {/* Flat Search Input (matching VinylCard) */}
          <div className={`px-3 pb-2.5 shrink-0 ${sidebarCollapsed ? 'flex justify-center' : ''}`}>
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                style={glassInputStyle(isDark)}
                className={`w-9 h-8 rounded-[9px] flex items-center justify-center transition-colors ${sbTextMuted} ${sbHoverBg}`}
                title="搜索工具"
              >
                <Search size={14} strokeWidth={1.75} />
              </button>
            ) : (
              <div className="relative flex items-center">
                <Search size={13} strokeWidth={1.75} className={`absolute left-2.5 pointer-events-none ${sbTextMuted}`} />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="搜索工具或外链"
                  style={glassInputStyle(isDark)}
                  className={`w-full h-8 pl-8 pr-7 rounded-[9px] text-[12.5px] outline-none transition-colors ${sbTextPrimary} ${
                    isDark
                      ? 'placeholder:text-white/35 focus:bg-white/[0.11]'
                      : 'placeholder:text-[#86868f] focus:bg-black/[0.08]'
                  }`}
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className={`absolute right-1.5 w-5 h-5 rounded-md flex items-center justify-center ${sbTextMuted} ${sbHoverBg}`}
                    aria-label="清空搜索"
                  >
                    <X size={12} strokeWidth={1.75} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className={`mx-3 border-t ${sbDivider} shrink-0`} />

          {/* Unified Categorized Navigation List: Internal Tools + External Links */}
          <nav className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-2.5 space-y-3">
            {/* Internal Tools Group */}
            {filteredTools.length > 0 && (
              <div className="space-y-0.5">
                {!sidebarCollapsed && (
                  <div className={`px-2.5 pb-1 text-[10px] font-bold tracking-wider ${sbTextMuted}`}>
                    站内工具
                  </div>
                )}
                {filteredTools.map(item => {
                  const Icon = item.icon;
                  const isActive = activeToolId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      onMouseEnter={() => preloadToolById(item.id)}
                      onFocus={() => preloadToolById(item.id)}
                      title={item.title}
                      style={isActive ? glassNavActiveStyle(isDark) : undefined}
                      className={`group w-full flex items-center rounded-[10px] transition-colors duration-150 ${
                        sidebarCollapsed
                          ? 'justify-center h-9 w-9 mx-auto'
                          : 'justify-start gap-3 h-9 px-3'
                      } ${
                        isActive ? sbTextPrimary : `${sbTextSecondary} ${sbHoverBg}`
                      }`}
                    >
                      <span
                        className={`w-4 h-4 flex items-center justify-center shrink-0 transition-colors ${
                          isActive ? sbActiveIcon : sbTextMuted
                        }`}
                      >
                        <Icon size={15} strokeWidth={1.75} className="w-[15px] h-[15px]" />
                      </span>
                      {!sidebarCollapsed && (
                        <span
                          className={`flex-1 min-w-0 text-left truncate text-[13px] leading-none ${
                            isActive ? 'font-bold' : 'font-normal'
                          }`}
                        >
                          {item.title}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Divider between categories */}
            {filteredTools.length > 0 && filteredLinks.length > 0 && (
              <div className={`mx-1.5 border-t ${sbDivider}`} />
            )}

            {/* External Links Group */}
            {filteredLinks.length > 0 && (
              <div className="space-y-0.5">
                {!sidebarCollapsed && (
                  <div className={`px-2.5 pb-1 text-[10px] font-bold tracking-wider ${sbTextMuted}`}>
                    外部链接
                  </div>
                )}
                {filteredLinks.map(item => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.id}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={item.title}
                      className={`group flex items-center rounded-[10px] transition-colors duration-150 ${
                        sidebarCollapsed
                          ? 'justify-center h-9 w-9 mx-auto'
                          : 'justify-start gap-3 h-9 px-3'
                      } ${sbTextSecondary} ${sbHoverBg}`}
                    >
                      <span className={`w-4 h-4 flex items-center justify-center shrink-0 ${sbTextMuted} group-hover:${sbTextPrimary}`}>
                        <Icon size={15} strokeWidth={1.75} className="w-[15px] h-[15px]" />
                      </span>
                      {!sidebarCollapsed && (
                        <>
                          <span className="flex-1 min-w-0 text-left truncate text-[13px] leading-none font-normal">
                            {item.title}
                          </span>
                          <ExternalLink
                            size={11}
                            strokeWidth={1.75}
                            className="shrink-0 opacity-35 group-hover:opacity-75 transition-opacity"
                          />
                        </>
                      )}
                    </a>
                  );
                })}
              </div>
            )}

            {/* Empty Search State */}
            {filteredTools.length === 0 && filteredLinks.length === 0 && !sidebarCollapsed && (
              <div className={`px-2 py-8 text-center text-xs ${sbTextMuted}`}>
                <p>未找到匹配的工具或外链</p>
              </div>
            )}
          </nav>

          {/* Flat Bottom Footer */}
          <div className={`border-t ${sbDivider} px-3 py-2.5 shrink-0 flex items-center ${sidebarCollapsed ? 'flex-col gap-1.5' : 'justify-between gap-1.5'}`}>
            {!sidebarCollapsed && (
              <a
                href={PROFILE_CONFIG.mainBlogUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex items-center gap-2 px-2 py-1.5 rounded-[8px] text-[12px] font-medium truncate transition-colors min-w-0 ${sbTextMuted} ${sbHoverBg}`}
                title="访问主站博客"
              >
                <Home size={14} strokeWidth={1.75} className="shrink-0" />
                <span className="truncate">capypola.cn</span>
              </a>
            )}
            <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-1.5' : 'gap-1 shrink-0'}`}>
              <button
                type="button"
                onClick={toggleTheme}
                className={`w-8 h-8 rounded-[8px] flex items-center justify-center shrink-0 transition-colors ${sbTextSecondary} ${sbHoverBg} hover:${sbTextPrimary}`}
                title={isDark ? '切换浅色模式' : '切换深色模式'}
                aria-label={isDark ? '切换浅色模式' : '切换深色模式'}
              >
                {isDark ? <Sun size={15} strokeWidth={1.75} /> : <Moon size={15} strokeWidth={1.75} />}
              </button>
            </div>
          </div>
      </aside>

      {/* ===================================================================== */}
      {/* UNIFIED WORKSPACE & HOME VIEW (Desktop lg+ & Mobile < lg)             */}
      {/* Single React mount tree preserves state on resize and keeps root      */}
      {/* stacking open so fullscreen tool modals overlay the left sidebar.     */}
      {/* ===================================================================== */}
      <div
        className={
          activeToolId === null
            ? 'absolute inset-0 lg:static lg:flex-1 lg:min-w-0 lg:h-full overflow-y-auto overscroll-none no-scrollbar'
            : 'absolute inset-0 lg:static lg:flex-1 lg:min-w-0 lg:h-full overflow-hidden'
        }
      >
        {/* Shared Desktop & Mobile Welcome / Home View with smooth return transition */}
        <AnimatePresence initial={false}>
          {activeToolId === null && (
            <motion.div
              key="shared-home-view"
              initial={{ opacity: 0, y: 12, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.99 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex flex-col items-center justify-center min-h-full lg:h-full px-6 pt-[calc(2.5rem+env(safe-area-inset-top,0px))] pb-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:p-10 overscroll-none"
            >
              <div className="text-center w-full max-w-3xl space-y-3">
                <AsciiTitleCanvas
                  text={PROFILE_CONFIG.name}
                  active={activeToolId === null}
                  isDark={isDark}
                />
                <p className="text-xs sm:text-sm font-medium text-white/80 drop-shadow-sm max-w-md mx-auto leading-relaxed">
                  <span className="hidden lg:inline">从左侧栏选择工具开始使用，切换功能会自动保留当前操作状态。</span>
                  <span className="lg:hidden">点击右下角「工具」按钮选择功能，切换时会自动保留当前操作状态。</span>
                </p>
                {!isInstalled && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={handleInstallClick}
                      className={`h-9 px-4 rounded-[10px] text-xs font-semibold inline-flex items-center gap-2 ${GLASS_FLOATING_BTN_CLASS(isDark)} ${
                        isDark ? 'text-white' : 'text-[#141416]'
                      }`}
                    >
                      <Download size={14} strokeWidth={2} />
                      <span>安装应用到桌面</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="absolute bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 inset-x-0 text-center text-[11px] font-light tracking-wide text-white/55 drop-shadow-sm">
                <span>© {new Date().getFullYear()} CapyPola · {PROFILE_CONFIG.name}. All rights reserved.</span>
                <span className="mx-2 opacity-50">·</span>
                <span>v2.0.1</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Single Persistent Keep-Alive Tool Containers across all viewport sizes */}
        {mountedToolIds.map(id => (
          <div
            key={id}
            className={
              activeToolId === id
                ? 'relative w-full h-full overflow-hidden'
                : 'hidden'
            }
          >
            {renderToolById(id)}
          </div>
        ))}
      </div>

      {/* ===================================================================== */}
      {/* MOBILE AUTO-HIDING BOTTOM BAR + FLUID DROPLET + RIGHT TOOL DRAWER     */}
      {/* ===================================================================== */}
      <MobileNavDock
        isDark={isDark}
        toggleTheme={toggleTheme}
        activeToolId={activeToolId}
        onSelectTool={handleNavigate}
        onBackHome={handleBack}
        onPrefetchTool={preloadToolById}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
      />

      <PWAInstallModal
        open={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        isDark={isDark}
        environment={environment}
      />
    </div>
  );
};

export default App;
