import React, { useState, useEffect, lazy, Suspense } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Wrench,
  Globe,
  Search,
  X,
  Sun,
  Moon,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowRight,
  Home,
  Loader2,
} from 'lucide-react';
import Background from './components/Background';
import AsciiTitleCanvas from './components/AsciiTitleCanvas';
import GlassCard from './components/GlassCard';
import BlogCard from './components/BlogCard';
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
import { ToolItem } from './types';
import {
  glassHomeCardStyle,
  glassSidebarStyle,
  glassInputStyle,
  glassButtonStyle,
  glassNavActiveStyle,
} from './utils/glassTheme';
import { useCachedState } from './utils/toolCache';

type HomeTab = 'tools' | 'links';

const App: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useCachedState<HomeTab>('shell:activeTab', 'tools');
  const [activeToolId, setActiveToolId] = useState<string | null>(null);
  // Keep visited tools mounted in memory so switching tools never loses uploads/edits
  const [mountedToolIds, setMountedToolIds] = useState<string[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useCachedState<boolean>('shell:sidebarCollapsed', false);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );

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
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleResize = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', handleResize);
    return () => mq.removeEventListener('change', handleResize);
  }, []);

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

  const currentItems = activeTab === 'tools' ? filteredTools : filteredLinks;
  const otherTab: HomeTab = activeTab === 'tools' ? 'links' : 'tools';
  const otherTabLabel = otherTab === 'tools' ? '站内小工具' : '外部链接';
  const otherTabCount = otherTab === 'tools' ? filteredTools.length : filteredLinks.length;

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
      default: return null;
    }
  };

  const renderToolById = (id: string) => (
    <Suspense
      fallback={
        <div className="w-full h-full flex items-center justify-center">
          <div className={`flex items-center gap-2.5 px-4 py-2.5 rounded-2xl text-xs font-medium backdrop-blur-md border ${
            isDark
              ? 'bg-white/[0.06] border-white/[0.12] text-white/80'
              : 'bg-white/60 border-black/[0.08] text-[#141416]'
          }`}>
            <Loader2 size={15} className="animate-spin opacity-80" />
            <span>正在加载工具模块...</span>
          </div>
        </div>
      }
    >
      {renderToolContentById(id)}
    </Suspense>
  );

  const tabs: { id: HomeTab; label: string; count: number; icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }> }[] = [
    { id: 'tools', label: '站内小工具', count: filteredTools.length, icon: Wrench },
    { id: 'links', label: '外部链接', count: filteredLinks.length, icon: Globe },
  ];

  // Flat VinylCard-matched sidebar palette
  const sbTextPrimary = isDark ? 'text-white' : 'text-[#141416]';
  const sbTextSecondary = isDark ? 'text-white/75' : 'text-[#3a3a40]';
  const sbTextMuted = isDark ? 'text-white/45' : 'text-[#73737c]';
  const sbHoverBg = isDark ? 'hover:bg-white/[0.07]' : 'hover:bg-black/[0.045]';
  const sbDivider = isDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const sbActiveIcon = isDark ? 'text-[#3b9eff]' : 'text-[#0071e3]';

  return (
    <div className={`min-h-screen lg:h-screen lg:overflow-hidden relative font-sans select-none transition-colors duration-500 ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
      <Background isDark={isDark} />

      {/* ===================================================================== */}
      {/* DESKTOP (lg+): Seamless VinylCard Edge-to-Edge Sidebar + Workspace    */}
      {/* ===================================================================== */}
      <div className="hidden lg:flex h-screen w-full relative z-10 overflow-hidden gap-0 p-0">
        {/* LEFT SIDEBAR */}
        <aside
          style={{
            ...glassSidebarStyle(isDark),
            width: sidebarCollapsed ? 64 : 228,
            transition: 'width 300ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="h-full shrink-0 flex flex-col overflow-hidden relative z-30"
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
          <div className={`border-t ${sbDivider} px-3 py-2.5 shrink-0 flex items-center ${sidebarCollapsed ? 'flex-col gap-1.5' : 'justify-between gap-2'}`}>
            {!sidebarCollapsed && (
              <a
                href={PROFILE_CONFIG.mainBlogUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex items-center gap-2 px-2 py-1.5 rounded-[8px] text-[12px] font-medium truncate transition-colors ${sbTextMuted} ${sbHoverBg}`}
                title="访问主站博客"
              >
                <Home size={14} strokeWidth={1.75} className="shrink-0" />
                <span className="truncate">capypola.cn</span>
              </a>
            )}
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
        </aside>

        {/* RIGHT WORKSPACE PANE (seamless edge-to-edge, zero rounding, zero outer gap) */}
        <div className="flex-1 min-w-0 h-full relative overflow-hidden">
          {/* Welcome / Home State */}
          <div
            className={`absolute inset-0 flex flex-col items-center justify-center p-10 ${
              activeToolId === null ? 'tool-page-enter pointer-events-auto' : 'hidden pointer-events-none'
            }`}
          >
            <div className="text-center w-full max-w-3xl space-y-2">
              <AsciiTitleCanvas
                text={PROFILE_CONFIG.name}
                active={isDesktop && activeToolId === null}
                isDark={isDark}
              />
              <p className="text-sm font-medium text-white/80 drop-shadow-sm max-w-md mx-auto">
                从左侧栏选择工具开始使用，切换功能会自动保留当前操作状态。
              </p>
            </div>
            <div className="absolute bottom-6 inset-x-0 text-center text-[11px] font-light tracking-wide text-white/55 drop-shadow-sm">
              <span>© {new Date().getFullYear()} CapyPola · {PROFILE_CONFIG.name}. All rights reserved.</span>
              <span className="mx-2 opacity-50">·</span>
              <span>v2.0.1</span>
            </div>
          </div>

          {/* Mounted Keep-Alive Tool Containers */}
          {isDesktop && mountedToolIds.map(id => (
            <div
              key={id}
              className={
                activeToolId === id
                  ? 'w-full h-full relative z-10 tool-page-enter'
                  : 'hidden'
              }
            >
              {renderToolById(id)}
            </div>
          ))}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MOBILE (< lg): Responsive home + full-screen cached tools             */}
      {/* ===================================================================== */}
      <div className="lg:hidden min-h-screen relative z-10">
        <AnimatePresence mode="wait">
          {activeToolId === null ? (
            <motion.main
              key="mobile-home"
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.2 }}
              className="container mx-auto px-4 py-12 max-w-7xl relative z-10"
            >
              <div className="relative text-center mb-12 space-y-4">
                <h1
                  className="text-5xl font-normal tracking-wide drop-shadow-lg text-white"
                  style={{ fontFamily: '"Special Elite", "Courier Prime", "American Typewriter", "Courier New", monospace' }}
                >
                  {PROFILE_CONFIG.name}
                </h1>
              </div>

              <div className="mb-6">
                <BlogCard
                  url={PROFILE_CONFIG.mainBlogUrl}
                  searchTerm={searchTerm}
                  setSearchTerm={setSearchTerm}
                  isDark={isDark}
                  toggleTheme={toggleTheme}
                />
              </div>

              <div className="flex justify-center mb-6">
                <div
                  role="tablist"
                  aria-label="内容分页"
                  style={glassHomeCardStyle(isDark)}
                  className="inline-flex items-center p-1 rounded-[14px]"
                >
                  {tabs.map(tab => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative flex items-center gap-2 px-4 py-2 rounded-[10px] text-sm font-medium transition-colors ${
                          isActive ? 'text-white bg-white/15' : 'text-white/65 hover:text-white'
                        }`}
                      >
                        <Icon size={15} strokeWidth={1.75} className="shrink-0" />
                        <span className="whitespace-nowrap">{tab.label}</span>
                        <span className="text-xs tabular-nums opacity-70">{tab.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {currentItems.length > 0 ? (
                  currentItems.map(tool => (
                    <GlassCard
                      key={tool.id}
                      tool={tool}
                      isDark={isDark}
                      onNavigate={handleNavigate}
                      onPrefetch={preloadToolById}
                    />
                  ))
                ) : (
                  <div
                    style={glassHomeCardStyle(isDark)}
                    className="col-span-full text-center py-20 px-6 rounded-[20px] text-white"
                  >
                    <p className="text-base font-light drop-shadow-md">
                      {activeTab === 'tools' ? '未找到相关站内工具' : '未找到相关外部链接'}
                    </p>
                    {normalizedQuery && otherTabCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab(otherTab)}
                        className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/15 border border-white/20 text-sm font-medium text-white"
                      >
                        <span>在「{otherTabLabel}」中找到 {otherTabCount} 个结果</span>
                        <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <footer className="mt-16 text-center text-[11px] font-light tracking-wide text-white/55 pb-8">
                <p>
                  © {new Date().getFullYear()} CapyPola · {PROFILE_CONFIG.name}. All rights reserved.
                  <span className="mx-2 opacity-50">·</span>
                  <span>v2.0.1</span>
                </p>
              </footer>
            </motion.main>
          ) : null}
        </AnimatePresence>

        {/* Keep-alive tool overlay on mobile */}
        {!isDesktop && activeToolId !== null && (
          <div className="fixed inset-0 z-50 bg-transparent">
            {mountedToolIds.map(id => (
              <div
                key={`m-${id}`}
                className={activeToolId === id ? 'w-full h-full tool-page-enter' : 'hidden'}
              >
                {renderToolById(id)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
