
import React, { useState, useEffect } from 'react';
import { ArrowRight, Search, Sun, Moon, X } from 'lucide-react';
import { PROFILE_CONFIG } from '../constants';
import { glassHomeCardStyle } from '../utils/glassTheme';

interface BlogCardProps {
  url: string;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  isDark: boolean;
  toggleTheme: () => void;
}

const BlogCard: React.FC<BlogCardProps> = ({ url, searchTerm, setSearchTerm, isDark, toggleTheme }) => {
  // Typing effect state
  const [text, setText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [loopNum, setLoopNum] = useState(0);
  const [typingSpeed, setTypingSpeed] = useState(150);
  
  // Image loading state
  const [isAvatarLoaded, setIsAvatarLoaded] = useState(false);

  const quotes = [
    "“我走的很慢，但我从不后退” ─ 亚伯拉罕·林肯",
    "『给时光以生命，给岁月以文明』─ 刘慈欣《三体》"
  ];

  useEffect(() => {
    const handleTyping = () => {
      const i = loopNum % quotes.length;
      const fullText = quotes[i];

      setText(isDeleting 
        ? fullText.substring(0, text.length - 1) 
        : fullText.substring(0, text.length + 1)
      );

      // Speed logic
      if (isDeleting) {
        setTypingSpeed(50); // Fast delete
      } else {
        setTypingSpeed(150); // Normal typing
      }
    };

    let timer: ReturnType<typeof setTimeout>;

    // State machine logic for pauses
    if (!isDeleting && text === quotes[loopNum % quotes.length]) {
       // Finished typing sentence, wait before deleting
       timer = setTimeout(() => setIsDeleting(true), 2000);
    } else if (isDeleting && text === '') {
       // Finished deleting, wait before starting next sentence
       timer = setTimeout(() => {
         setIsDeleting(false);
         setLoopNum(loopNum + 1);
       }, 500);
    } else {
       // Typing or Deleting characters
       timer = setTimeout(handleTyping, typingSpeed);
    }

    return () => clearTimeout(timer);
  }, [text, isDeleting, loopNum, quotes, typingSpeed]);

  // Theme-based styles
  const styles = {
    // Both modes now use white text. Light mode uses bg-white/0 (transparent) and keeps border adjustments.
    container: isDark
      ? 'bg-[rgba(18,18,18,0.15)] border-white/20 text-white'
      : 'bg-white/0 border-white/40 text-white',
    
    // Adjusted hover for light mode to ensure white text remains readable (less opaque white on hover)
    hoverBg: isDark ? 'hover:bg-white/5' : 'hover:bg-white/10',
    
    divider: isDark ? 'border-white/[0.12]' : 'border-white/[0.24]',
    textMuted: 'text-slate-100/85',
    inputBg: isDark
      ? 'bg-white/[0.08] hover:bg-white/[0.11] focus:bg-white/[0.14] border-white/[0.12] focus:border-white/[0.28]'
      : 'bg-white/[0.14] hover:bg-white/[0.18] focus:bg-white/[0.22] border-white/[0.24] focus:border-white/[0.45]',
    placeholder: 'placeholder-white/60',
    iconColor: 'text-white',
    ring: 'focus:ring-2 focus:ring-white/20',
    toggleBtn: isDark
      ? 'bg-white/[0.08] border-white/[0.14] text-white hover:bg-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
      : 'bg-white/[0.14] border-white/[0.28] text-white hover:bg-white/[0.24] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
  };

  return (
    <div
      style={glassHomeCardStyle(isDark)}
      className="col-span-1 md:col-span-2 lg:col-span-3 min-h-[160px] flex flex-col md:flex-row rounded-[28px] transition-all duration-500 overflow-hidden text-white"
    >
      {/* Left Section: Link to Blog */}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={`group relative flex-1 flex items-center p-6 md:p-8 transition-colors ${styles.hoverBg}`}
      >
        <div className="flex flex-col md:flex-row items-start md:items-center gap-6 w-full">
          <div className="relative shrink-0 w-16 h-16 rounded-full border-2 border-white/30 shadow-lg overflow-hidden bg-white/10">
            <img 
              src={PROFILE_CONFIG.avatarUrl} 
              alt="Logo" 
              onLoad={() => setIsAvatarLoaded(true)}
              className={`w-full h-full object-cover transition-all duration-700 ease-out group-hover:rotate-6 ${
                isAvatarLoaded 
                  ? 'opacity-100 blur-0 scale-100' 
                  : 'opacity-0 blur-lg scale-110'
              }`}
            />
          </div>

          <div className="space-y-1 flex-grow">
            <h2 className="text-2xl md:text-3xl font-bold drop-shadow-md">
              访问我的博客
            </h2>
            <div className={`text-sm md:text-base font-light drop-shadow-sm min-h-[1.5em] flex items-center ${styles.textMuted}`}>
              <span>{text}</span>
              <span className="ml-1 w-0.5 h-5 bg-white/70 animate-pulse inline-block align-middle"></span>
            </div>
          </div>

          <div className="hidden md:flex items-center justify-center w-12 h-12 rounded-full border border-white/20 transition-all group-hover:translate-x-2 backdrop-blur-md shrink-0 bg-white/10">
            <ArrowRight className={styles.iconColor} size={24} />
          </div>
        </div>
      </a>

      {/* Divider */}
      <div className={`h-px w-full md:w-px md:h-auto border-t md:border-t-0 md:border-l ${styles.divider}`} />

      {/* Right Section: Search Bar & Toggle Button */}
      <div className="p-6 md:w-1/3 flex items-center gap-3 bg-transparent">
        <div className="relative flex-1 group">
          <input
            type="text"
            placeholder="搜索工具或外链..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`w-full rounded-[16px] py-3.5 pl-10 pr-9 outline-none border backdrop-blur-md transition-all font-medium select-text shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] ${styles.inputBg} ${styles.placeholder} ${styles.ring}`}
          />
          <Search className={`absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors opacity-70 group-hover:opacity-100 ${styles.iconColor}`} size={18} />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="清空搜索"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <button
          onClick={toggleTheme}
          className={`p-3.5 rounded-2xl transition-all duration-300 border shadow-sm hover:scale-105 active:scale-95 shrink-0 ${styles.toggleBtn}`}
          aria-label="切换主题"
        >
          {isDark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>
    </div>
  );
};

export default BlogCard;
