import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { flatDividerClass } from '../utils/glassTheme';

interface CollapsibleSectionProps {
  title: string;
  isDark: boolean;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: () => void;
  rightExtra?: React.ReactNode;
  noDivider?: boolean;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * Unified collapsible settings block across all tool sidebars.
 * - Bold Simplified Chinese title without leading icons
 * - Smooth animated collapse/expand matching VinylCard motion easing
 * - Hairline top divider (unless noDivider is true)
 */
export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  isDark,
  defaultOpen = true,
  open,
  onToggle,
  rightExtra,
  noDivider = false,
  className = '',
  contentClassName = 'pt-3 space-y-3',
  children,
}) => {
  const [internalOpen, setInternalOpen] = useState<boolean>(defaultOpen);
  const isControlled = typeof open === 'boolean';
  const isOpen = isControlled ? open : internalOpen;

  const handleToggle = () => {
    if (onToggle) onToggle();
    if (!isControlled) setInternalOpen((prev) => !prev);
  };

  return (
    <section
      className={`${noDivider ? '' : `pt-4 border-t ${flatDividerClass(isDark)}`} ${className}`}
    >
      <div className="flex items-center justify-between gap-2 min-h-[24px]">
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={isOpen}
          className={`flex-1 min-w-0 py-0.5 flex items-center text-left select-none group transition-colors ${
            isDark
              ? 'text-white/90 hover:text-white'
              : 'text-[#141416]/90 hover:text-[#141416]'
          }`}
        >
          <span className="text-xs font-bold tracking-[0.01em] truncate">
            {title}
          </span>
        </button>
        <div className="shrink-0 flex items-center gap-2">
          {rightExtra && (
            <div
              className="flex items-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              {rightExtra}
            </div>
          )}
          <button
            type="button"
            onClick={handleToggle}
            aria-expanded={isOpen}
            aria-label={isOpen ? `收起${title}` : `展开${title}`}
            className={`py-0.5 flex items-center justify-center transition-colors ${
              isDark
                ? 'text-white/45 hover:text-white/80'
                : 'text-black/45 hover:text-black/80'
            }`}
          >
            <ChevronDown
              size={14}
              strokeWidth={1.8}
              className={`shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isOpen ? 'rotate-180' : 'rotate-0'
              }`}
            />
          </button>
        </div>
      </div>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className={contentClassName}>{children}</div>
        </div>
      </div>
    </section>
  );
};
