
import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { ToolItem } from '../types';
import { glassHomeCardStyle } from '../utils/glassTheme';

interface GlassCardProps {
  tool: ToolItem;
  isDark: boolean;
  onNavigate?: (id: string) => void;
  onPrefetch?: (id: string) => void;
}

const GlassCard: React.FC<GlassCardProps> = ({ tool, isDark, onNavigate, onPrefetch }) => {
  const Icon = tool.icon;

  // --- 样式配置区域 (在这里修改颜色和毛玻璃效果) ---
  const themeClasses = {
    // 1. 卡片主体样式 (Apple Music 毛玻璃风格)
    card: isDark 
      ? 'hover:bg-[rgba(255,255,255,0.06)] hover:border-white/30' 
      : 'hover:bg-white/[0.12] hover:border-white/50',
    
    // 2. 文字颜色
    textTitle: 'text-white',       // 标题颜色
    textDesc: 'text-slate-100/85', // 描述文字颜色
    
    // 3. 图标容器样式
    iconContainer: 'bg-white/[0.08] border-white/[0.16] text-white group-hover:bg-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]',
    
    // 4. 标签样式
    tag: 'bg-white/[0.07] text-white/90 border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]',
    
    // 5. 箭头图标颜色
    arrow: 'text-white/60 group-hover:text-white',
    
    // 6. 悬停时的光晕效果
    glow: 'bg-gradient-to-br from-white/[0.12] via-white/[0.03] to-transparent',
  };

  const handleClick = (e: React.MouseEvent) => {
    if (tool.isExternal) return;

    // Check for internal tools IDs
    // Added '10' for Camera Exposure Calculator, '11' for Polaroid Background Generator, '12' for Calendar Editor
    const internalIds = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
    
    if (internalIds.includes(tool.id) && onNavigate) {
      e.preventDefault();
      onNavigate(tool.id);
    }
  };

  const handlePrefetch = () => {
    if (!tool.isExternal && onPrefetch) {
      onPrefetch(tool.id);
    }
  };

  const displayHost = tool.isExternal
    ? (() => {
        try {
          return new URL(tool.url).hostname;
        } catch {
          return tool.url;
        }
      })()
    : null;

  return (
    <a
      href={tool.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      onMouseEnter={handlePrefetch}
      onFocus={handlePrefetch}
      style={glassHomeCardStyle(isDark)}
      className={`group relative flex flex-col p-6 h-full transition-all duration-300
                 rounded-[26px] hover:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.45)] hover:-translate-y-1
                 overflow-hidden ${themeClasses.card}`}
    >
      {/* Hover Light Overlay */}
      <div className={`absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 ${themeClasses.glow}`} />

      <div className="relative z-10 flex items-start justify-between mb-4">
        {/* Icon Container */}
        <div className={`p-3 rounded-[18px] border backdrop-blur-md group-hover:scale-110 transition-transform duration-300 ${themeClasses.iconContainer}`}>
          <Icon size={24} />
        </div>
        <ArrowUpRight className={`transition-colors ${themeClasses.arrow}`} size={20} />
      </div>

      <h3 className={`relative z-10 text-xl font-semibold mb-1.5 transition-colors drop-shadow-md ${themeClasses.textTitle}`}>
        {tool.title}
      </h3>

      {displayHost && (
        <p className="relative z-10 text-xs font-mono text-white/55 mb-2 truncate">
          {displayHost}
        </p>
      )}
      
      <p className={`relative z-10 text-sm leading-relaxed mb-4 flex-grow font-light drop-shadow-md ${themeClasses.textDesc}`}>
        {tool.description}
      </p>

      <div className="relative z-10 flex flex-wrap gap-2 mt-auto">
        {tool.tags.map(tag => (
          <span key={tag} className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors backdrop-blur-md shadow-sm ${themeClasses.tag}`}>
            #{tag}
          </span>
        ))}
      </div>
    </a>
  );
};

export default GlassCard;
