import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronUp,
  Download,
  ExternalLink,
  Home,
  LayoutGrid,
  Moon,
  PanelRightOpen,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { EXTERNAL_LINKS_LIST, PROFILE_CONFIG, TOOLS_LIST } from '../constants';
import { ToolItem } from '../types';
import {
  glassInputStyle,
  glassNavActiveStyle,
} from '../utils/glassTheme';

interface MobileNavDockProps {
  isDark: boolean;
  toggleTheme: () => void;
  activeToolId: string | null;
  onSelectTool: (id: string) => void;
  onBackHome: () => void;
  onPrefetchTool: (id: string) => void;
  searchTerm: string;
  setSearchTerm: (v: string) => void;
  showInstallButton?: boolean;
  onInstallClick?: () => void;
}

const DOCK_TRANSITION = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1] as const,
};

export const MobileNavDock: React.FC<MobileNavDockProps> = ({
  isDark,
  toggleTheme,
  activeToolId,
  onSelectTool,
  onBackHome,
  onPrefetchTool,
  searchTerm,
  setSearchTerm,
  showInstallButton = false,
  onInstallClick,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const scrollPositionsRef = useRef<WeakMap<EventTarget, number>>(new WeakMap());
  const manualExpandUntilRef = useRef<number>(0);

  const activeTool = activeToolId ? TOOLS_LIST.find(t => t.id === activeToolId) || null : null;
  const ActiveIcon = activeTool?.icon || LayoutGrid;

  // Reset to expanded whenever switching tools or returning home
  useEffect(() => {
    manualExpandUntilRef.current = Date.now() + 450;
    setIsCollapsed(false);
  }, [activeToolId]);

  // Listen to vertical scroll events across all tool settings/content panes on mobile (< lg)
  useEffect(() => {
    const handleScrollCapture = (e: Event) => {
      if (isDrawerOpen) return;
      const target = e.target;
      if (!target || typeof window === 'undefined') return;
      if (window.matchMedia('(min-width: 1024px)').matches) return;

      let nextTop = 0;
      let canScrollVertically = false;

      if (target === document || target === document.documentElement || target === document.body) {
        const docEl = document.scrollingElement || document.documentElement;
        nextTop = docEl.scrollTop || window.scrollY || 0;
        canScrollVertically = docEl.scrollHeight > docEl.clientHeight + 12;
      } else if (target instanceof HTMLElement) {
        // Ignore modals (e.g., Vault / Crop / Full preview) and horizontal filmstrips
        if (target.closest('[data-mobile-ignore-scroll="true"]')) return;
        const style = window.getComputedStyle(target);
        if (style.overflowY === 'hidden') return;
        if (target.scrollHeight <= target.clientHeight + 12) return;
        nextTop = target.scrollTop;
        canScrollVertically = true;
      }

      if (!canScrollVertically) return;

      const prevTop = scrollPositionsRef.current.get(target);
      scrollPositionsRef.current.set(target, nextTop);
      if (prevTop === undefined) return;

      const delta = nextTop - prevTop;
      if (Date.now() < manualExpandUntilRef.current) return;

      if (delta > 6 && nextTop > 12) {
        setIsCollapsed(true);
      } else if (nextTop <= 2 && prevTop > 8) {
        setIsCollapsed(false);
      }
    };

    window.addEventListener('scroll', handleScrollCapture, { capture: true, passive: true });
    return () => {
      window.removeEventListener('scroll', handleScrollCapture, { capture: true });
    };
  }, [isDrawerOpen]);

  // Lock background page scroll while the right-side tool drawer is open
  useEffect(() => {
    if (!isDrawerOpen) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [isDrawerOpen]);

  const handleExpandDock = () => {
    manualExpandUntilRef.current = Date.now() + 500;
    setIsCollapsed(false);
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

  const textPrimary = isDark ? 'text-white' : 'text-[#141416]';
  const textSecondary = isDark ? 'text-white/75' : 'text-[#3a3a40]';
  const textMuted = isDark ? 'text-white/45' : 'text-[#73737c]';
  const hoverBg = isDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]';
  const dividerCls = isDark ? 'border-white/[0.08]' : 'border-black/[0.08]';
  const activeIconCls = isDark ? 'text-[#3b9eff]' : 'text-[#0071e3]';

  const sharedMobileGlass: React.CSSProperties = isDark
    ? {
        backgroundColor: 'rgba(20, 20, 26, 0.38)',
        backdropFilter: 'blur(16px) saturate(160%)',
        WebkitBackdropFilter: 'blur(16px) saturate(160%)',
        boxShadow: '0 10px 30px -10px rgba(0, 0, 0, 0.45)',
      }
    : {
        backgroundColor: 'rgba(255, 255, 255, 0.88)',
        backdropFilter: 'blur(32px) saturate(180%)',
        WebkitBackdropFilter: 'blur(32px) saturate(180%)',
        boxShadow: '0 20px 52px -16px rgba(15, 23, 42, 0.18)',
      };

  const dockButtonStyle: React.CSSProperties = {
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.055)',
    border: 'none',
    boxShadow: 'none',
  };

  const dockThemeStyle: React.CSSProperties = {
    ...sharedMobileGlass,
    border: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(15, 23, 42, 0.08)'}`,
    borderRadius: '16px',
    overflow: 'hidden',
  };

  const collapsedThemeStyle: React.CSSProperties = {
    ...sharedMobileGlass,
    border: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(15, 23, 42, 0.08)'}`,
    borderRadius: '14px',
    overflow: 'hidden',
    padding: 0,
    margin: 0,
    display: 'grid',
    placeItems: 'center',
    lineHeight: 0,
  };

  const drawerThemeStyle: React.CSSProperties = {
    ...sharedMobileGlass,
    borderRight: 'none',
    borderTop: 'none',
    borderBottom: 'none',
    borderLeft: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.08)'}`,
  };

  return (
    <div className="lg:hidden">
      {/* ===================================================================== */}
      {/* FLOATING BOTTOM BAR / THEME-MATCHED MINIMIZED BUTTON                  */}
      {/* ===================================================================== */}
      <AnimatePresence mode="wait" initial={false}>
        {!isCollapsed ? (
          <motion.nav
            key="mobile-dock-expanded"
            aria-label="移动端底部导航栏"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={DOCK_TRANSITION}
            style={dockThemeStyle}
            className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-40 h-[52px] px-2 flex items-center justify-between gap-2 box-border"
          >
            {/* Left: Back (when tool selected) + Current Tool Icon & Name or Brand */}
            <div className="flex items-center min-w-0 flex-1 overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                {activeTool ? (
                  <motion.div
                    key={`dock-tool-${activeTool.id}`}
                    initial={{ opacity: 0, x: 18 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -18 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="flex items-center gap-2 min-w-0 flex-1"
                  >
                    <button
                      type="button"
                      onClick={onBackHome}
                      className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 transition-transform active:scale-90 ${textPrimary}`}
                      style={dockButtonStyle}
                      title="返回主页"
                      aria-label="返回主页"
                    >
                      <ArrowLeft size={16} strokeWidth={1.9} />
                    </button>
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
                          isDark ? 'bg-white/[0.11] text-white' : 'bg-black/[0.06] text-[#141416]'
                        }`}
                      >
                        <ActiveIcon size={16} strokeWidth={1.85} />
                      </span>
                      <span className={`text-[14px] font-semibold tracking-tight truncate ${textPrimary}`}>
                        {activeTool.title}
                      </span>
                    </div>
                  </motion.div>
                ) : (
                  <motion.button
                    key="dock-home"
                    type="button"
                    initial={{ opacity: 0, x: -18 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 18 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    className="flex items-center gap-2.5 pl-1.5 py-1 min-w-0 text-left"
                  >
                    <img
                      src={PROFILE_CONFIG.avatarUrl}
                      alt={PROFILE_CONFIG.name}
                      className="w-7 h-7 rounded-[8px] object-cover shrink-0"
                    />
                    <span className={`text-[14px] font-bold tracking-tight truncate ${textPrimary}`}>
                      {PROFILE_CONFIG.name}
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>
            </div>

            {/* Right: Button to Open Right-Side Tool List Sidebar */}
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className={`h-9 px-3 rounded-[10px] flex items-center gap-1.5 shrink-0 text-xs font-semibold transition-transform active:scale-92 whitespace-nowrap ${textPrimary}`}
              style={dockButtonStyle}
              aria-label="打开工具列表侧边栏"
              title="工具列表"
            >
              <PanelRightOpen size={15} strokeWidth={1.85} />
              <span>工具</span>
            </button>
          </motion.nav>
        ) : (
          <motion.button
            key="mobile-dock-collapsed"
            type="button"
            onClick={handleExpandDock}
            initial={{ opacity: 0, scale: 0.82, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.82, y: 10 }}
            whileTap={{ scale: 0.9 }}
            transition={DOCK_TRANSITION}
            style={collapsedThemeStyle}
            className={`fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] right-4 z-40 w-[46px] h-[46px] box-border ${textPrimary}`}
            aria-label="展开底部工具栏"
            title="点击展开底栏"
          >
            <span className="w-full h-full flex items-center justify-center pointer-events-none leading-none">
              {activeTool ? (
                <ActiveIcon size={20} strokeWidth={1.9} className="block shrink-0" />
              ) : (
                <ChevronUp size={20} strokeWidth={2.1} className="block shrink-0" />
              )}
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* RIGHT-SIDE TOOL LIST SIDEBAR DRAWER                                   */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {isDrawerOpen && (
          <div
            className="fixed inset-0 z-[70] touch-none overscroll-none"
            data-mobile-ignore-scroll="true"
            onWheel={(e) => e.stopPropagation()}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setIsDrawerOpen(false)}
              onTouchMove={(e) => e.preventDefault()}
              className="absolute inset-0 bg-black/35 backdrop-blur-[4px] touch-none"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              style={drawerThemeStyle}
              className="absolute top-0 right-0 bottom-0 w-[280px] max-w-[84vw] flex flex-col overflow-hidden touch-auto"
              aria-label="工具列表侧边栏"
            >
              {/* Drawer Header */}
              <div className={`pt-[env(safe-area-inset-top,0px)] h-[calc(3.5rem+env(safe-area-inset-top,0px))] px-4 flex items-center justify-between border-b ${dividerCls} shrink-0`}>
                <button
                  type="button"
                  onClick={() => {
                    onBackHome();
                    setIsDrawerOpen(false);
                  }}
                  className="flex items-center gap-2 min-w-0"
                >
                  <img
                    src={PROFILE_CONFIG.avatarUrl}
                    alt={PROFILE_CONFIG.name}
                    className="w-6 h-6 rounded-[7px] object-cover shrink-0"
                  />
                  <span className={`text-[15px] font-bold tracking-tight truncate ${textPrimary}`}>
                    {PROFILE_CONFIG.name}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className={`w-8 h-8 rounded-[9px] flex items-center justify-center transition-colors ${textMuted} ${hoverBg}`}
                  aria-label="关闭侧边栏"
                >
                  <X size={16} strokeWidth={1.85} />
                </button>
              </div>

              {/* Search */}
              <div className="p-3 shrink-0">
                <div className="relative flex items-center">
                  <Search size={13} strokeWidth={1.75} className={`absolute left-2.5 pointer-events-none ${textMuted}`} />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="搜索工具或外链"
                    style={glassInputStyle(isDark)}
                    className={`w-full h-9 pl-8 pr-7 rounded-[10px] text-[12.5px] outline-none ${textPrimary} ${
                      isDark ? 'placeholder:text-white/35' : 'placeholder:text-[#86868f]'
                    }`}
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className={`absolute right-1.5 w-6 h-6 rounded-md flex items-center justify-center ${textMuted}`}
                      aria-label="清空搜索"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Tool List */}
              <nav className="flex-1 overflow-y-auto overscroll-contain touch-pan-y no-scrollbar px-3 pb-4 space-y-3">
                {filteredTools.length > 0 && (
                  <div className="space-y-0.5">
                    <div className={`px-2.5 pb-1 text-[10px] font-bold tracking-wider ${textMuted}`}>
                      站内工具
                    </div>
                    {filteredTools.map(item => {
                      const Icon = item.icon;
                      const isActive = activeToolId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelectTool(item.id);
                            setIsDrawerOpen(false);
                          }}
                          onTouchStart={() => onPrefetchTool(item.id)}
                          onFocus={() => onPrefetchTool(item.id)}
                          style={isActive ? glassNavActiveStyle(isDark) : undefined}
                          className={`w-full flex items-center gap-3 h-10 px-3 rounded-[10px] transition-colors ${
                            isActive ? textPrimary : `${textSecondary} ${hoverBg}`
                          }`}
                        >
                          <span className={`w-4 h-4 flex items-center justify-center shrink-0 ${isActive ? activeIconCls : textMuted}`}>
                            <Icon size={16} strokeWidth={1.75} />
                          </span>
                          <span className={`flex-1 min-w-0 text-left truncate text-[13px] ${isActive ? 'font-bold' : 'font-normal'}`}>
                            {item.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {filteredTools.length > 0 && filteredLinks.length > 0 && (
                  <div className={`mx-1.5 border-t ${dividerCls}`} />
                )}

                {filteredLinks.length > 0 && (
                  <div className="space-y-0.5">
                    <div className={`px-2.5 pb-1 text-[10px] font-bold tracking-wider ${textMuted}`}>
                      外部链接
                    </div>
                    {filteredLinks.map(item => {
                      const Icon = item.icon;
                      return (
                        <a
                          key={item.id}
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`flex items-center gap-3 h-10 px-3 rounded-[10px] transition-colors ${textSecondary} ${hoverBg}`}
                        >
                          <span className={`w-4 h-4 flex items-center justify-center shrink-0 ${textMuted}`}>
                            <Icon size={16} strokeWidth={1.75} />
                          </span>
                          <span className="flex-1 min-w-0 text-left truncate text-[13px]">
                            {item.title}
                          </span>
                          <ExternalLink size={12} className="shrink-0 opacity-40" />
                        </a>
                      );
                    })}
                  </div>
                )}

                {filteredTools.length === 0 && filteredLinks.length === 0 && (
                  <div className={`px-2 py-8 text-center text-xs ${textMuted}`}>
                    未找到匹配的工具或外链
                  </div>
                )}
              </nav>

              {/* Drawer Footer */}
              <div className={`border-t ${dividerCls} px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] shrink-0 flex items-center justify-between gap-2`}>
                <a
                  href={PROFILE_CONFIG.mainBlogUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex items-center gap-2 px-2 py-1.5 rounded-[8px] text-[12px] font-medium truncate ${textMuted} ${hoverBg}`}
                >
                  <Home size={14} strokeWidth={1.75} />
                  <span>capypola.cn</span>
                </a>
                <div className="flex items-center gap-1">
                  {showInstallButton && onInstallClick && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDrawerOpen(false);
                        onInstallClick();
                      }}
                      className={`px-2.5 h-8 rounded-[8px] text-xs font-medium inline-flex items-center gap-1 ${textSecondary} ${hoverBg}`}
                      title="安装应用"
                    >
                      <Download size={13} strokeWidth={1.85} />
                      <span>安装</span>
                    </button>
                  )}
                  {activeToolId !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        onBackHome();
                        setIsDrawerOpen(false);
                      }}
                      className={`px-2.5 h-8 rounded-[8px] text-xs font-medium ${textSecondary} ${hoverBg}`}
                    >
                      首页
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className={`w-8 h-8 rounded-[8px] flex items-center justify-center ${textSecondary} ${hoverBg}`}
                    aria-label={isDark ? '切换浅色模式' : '切换深色模式'}
                  >
                    {isDark ? <Sun size={15} strokeWidth={1.75} /> : <Moon size={15} strokeWidth={1.75} />}
                  </button>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default MobileNavDock;
