import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  MonitorDown,
  MoreHorizontal,
  MoreVertical,
  PlusSquare,
  Share,
  X,
} from 'lucide-react';
import {
  flatDividerClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  glassFullscreenBackdropStyle,
  glassModalStyle,
} from '../utils/glassTheme';
import { InstallEnvironment } from '../utils/usePWAInstall';

interface PWAInstallModalProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  environment: InstallEnvironment;
}

interface GuideStep {
  title: string;
  desc: string;
  icon: React.ReactNode;
}

interface GuideContent {
  title: string;
  subtitle: string;
  notice: string;
  steps: GuideStep[];
}

function getGuideContent(env: InstallEnvironment): GuideContent {
  switch (env) {
    case 'wechat':
      return {
        title: '微信内暂不支持直接安装',
        subtitle: 'WeChat 内置浏览器限制',
        notice: '微信内置网页禁用了系统桌面安装入口，请先跳转至系统默认浏览器打开后再添加。',
        steps: [
          {
            title: '点击右上角「···」菜单',
            desc: '打开右上角功能菜单面板。',
            icon: <MoreHorizontal size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '选择「在默认浏览器中打开」',
            desc: 'iPhone / iPad 请选择「在 Safari 中打开」，Android 请选择「在默认浏览器打开」。',
            icon: <Compass size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '在系统浏览器中点击安装',
            desc: '跳转打开后，再次点击「安装应用」或浏览器分享菜单的「添加到主屏幕」。',
            icon: <Download size={13} className="shrink-0 opacity-75" />,
          },
        ],
      };
    case 'in_app':
      return {
        title: '当前应用内置网页不支持安装',
        subtitle: '内置 WebView 环境',
        notice: '当前处于社交或第三方 App 内置浏览器中，无法直接创建桌面快捷应用。',
        steps: [
          {
            title: '点击页面右上角或底部「更多」菜单',
            desc: '找到浏览器切换或外链跳转入口。',
            icon: <MoreHorizontal size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '选择「使用系统浏览器打开」',
            desc: '苹果设备建议选择「在 Safari 中打开」，安卓设备建议选择 Chrome 或系统浏览器。',
            icon: <ExternalLink size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '返回页面并完成安装',
            desc: '也可直接点击下方「复制当前网址」后粘贴到系统浏览器访问并安装。',
            icon: <Download size={13} className="shrink-0 opacity-75" />,
          },
        ],
      };
    case 'ios_safari':
      return {
        title: '在 iPhone / iPad 上安装',
        subtitle: 'iOS Safari · 沉浸式独立启动',
        notice: '添加至主屏幕后，应用顶部玻璃背景会自动延伸至灵动岛与刘海状态栏，支持离线启动。',
        steps: [
          {
            title: '点击 Safari 工具栏「分享」图标',
            desc: '找到屏幕底部（或地址栏旁）带有向上箭头的方框分享图标。',
            icon: <Share size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '选择「添加到主屏幕」',
            desc: '在弹出的系统菜单中向下滑动，点击「添加到主屏幕」。',
            icon: <PlusSquare size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '点击右上角「添加」确认',
            desc: '返回桌面即可看到 PolaTools 图标，点击后以独立全屏模式运行。',
            icon: <CheckCircle2 size={13} className="shrink-0 opacity-75" />,
          },
        ],
      };
    case 'ios_other':
      return {
        title: '请通过 Safari 或分享菜单安装',
        subtitle: 'iOS 第三方浏览器环境',
        notice: '受 iOS 系统限制，部分第三方浏览器不支持直接弹窗安装网页应用。',
        steps: [
          {
            title: '尝试点击浏览器的「分享」图标',
            desc: '在地址栏或底部菜单中点击分享按钮，查看是否有「添加到主屏幕」。',
            icon: <Share size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '或复制链接用 Safari 打开',
            desc: '若菜单中未提供该选项，请点击下方「复制当前网址」，在系统 Safari 中粘贴打开。',
            icon: <Copy size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '通过 Safari 添加到主屏幕',
            desc: '在 Safari 中点击分享 →「添加到主屏幕」即可完成沉浸式安装。',
            icon: <PlusSquare size={13} className="shrink-0 opacity-75" />,
          },
        ],
      };
    case 'mac_safari':
      return {
        title: '添加到 Mac 程序坞',
        subtitle: 'macOS Safari 桌面应用',
        notice: '将 PolaTools 添加到程序坞后，可作为独立桌面窗口运行，不占用浏览器标签栏。',
        steps: [
          {
            title: '点击顶部菜单「文件」或「分享」',
            desc: '点击 Safari 地址栏右侧的分享按钮，或顶部菜单栏的「文件」。',
            icon: <Share size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '选择「添加到程序坞」',
            desc: '在菜单中点击「添加到程序坞...」。',
            icon: <PlusSquare size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '确认「添加」即可使用',
            desc: '桌面及程序坞将生成 PolaTools 独立应用图标。',
            icon: <CheckCircle2 size={13} className="shrink-0 opacity-75" />,
          },
        ],
      };
    case 'chromium_manual':
      return {
        title: '如何手动安装到桌面',
        subtitle: 'Chrome / Edge / Android 浏览器',
        notice: '浏览器暂未主动弹出安装确认框（常见于无痕模式、嵌入式预览窗口或先前曾取消安装）。',
        steps: [
          {
            title: '查看地址栏右侧「安装」图标',
            desc: '桌面端 Chrome / Edge 地址栏最右侧会显示屏幕带向下箭头的安装按钮。',
            icon: <MonitorDown size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '或从浏览器右上角菜单安装',
            desc: '点击「⋮」→ 选择「安装 PolaTools」或「添加到主屏幕」。',
            icon: <MoreVertical size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '如在预览框或无痕模式中',
            desc: '请先点击下方「复制当前网址」，在正常浏览器标签页打开后再安装。',
            icon: <Copy size={13} className="shrink-0 opacity-75" />,
          },
        ],
      };
    default:
      return {
        title: '当前浏览器暂不支持直接安装',
        subtitle: '请切换至系统支持浏览器',
        notice: '当前浏览器未提供网页应用（PWA）直接安装能力，建议更换浏览器打开当前链接。',
        steps: [
          {
            title: '点击下方「复制当前网址」',
            desc: '将当前应用地址复制到剪贴板。',
            icon: <Copy size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '使用推荐浏览器打开',
            desc: 'Windows / Android 推荐使用 Chrome 或 Edge；iPhone / iPad / Mac 推荐使用 Safari。',
            icon: <Compass size={13} className="shrink-0 opacity-75" />,
          },
          {
            title: '一键安装到主屏幕 / 桌面',
            desc: '在系统浏览器中点击「安装应用」或「添加到主屏幕」即可离线使用。',
            icon: <Download size={13} className="shrink-0 opacity-75" />,
          },
        ],
      };
  }
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  open,
  onClose,
  isDark,
  environment,
}) => {
  const [copied, setCopied] = useState(false);

  const guide = getGuideContent(environment);
  const textPrimary = isDark ? 'text-white' : 'text-[#141416]';
  const textSecondary = isDark ? 'text-white/75' : 'text-[#3a3a40]';
  const textMuted = isDark ? 'text-white/50' : 'text-[#6c6c75]';
  const divider = flatDividerClass(isDark);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const input = document.createElement('input');
      input.value = window.location.href;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="pwa-install-backdrop"
          data-mobile-ignore-scroll="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
          style={glassFullscreenBackdropStyle(isDark)}
          onClick={onClose}
        >
          <motion.div
            key="pwa-install-dialog"
            initial={{ opacity: 0, scale: 0.9, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={glassModalStyle(isDark)}
            className="w-full max-w-md rounded-2xl p-5 sm:p-6 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onClose}
              className={`absolute top-4 right-4 w-8 h-8 rounded-[9px] flex items-center justify-center transition-colors ${
                isDark ? 'hover:bg-white/10 text-white/60 hover:text-white' : 'hover:bg-black/[0.06] text-black/50 hover:text-black'
              }`}
              aria-label="关闭安装引导"
            >
              <X size={16} />
            </button>

            {/* Header */}
            <div className="flex items-center gap-3.5 pr-8">
              <img
                src="/pwa-192x192.png"
                alt="PolaTools"
                className="w-12 h-12 rounded-[13px] shrink-0 shadow-sm"
              />
              <div className="min-w-0">
                <p className={`text-[11px] font-medium ${textMuted}`}>{guide.subtitle}</p>
                <h3 className={`text-base font-bold tracking-tight leading-snug ${textPrimary}`}>
                  {guide.title}
                </h3>
              </div>
            </div>

            <p className={`mt-3.5 text-xs leading-relaxed ${textSecondary}`}>
              {guide.notice}
            </p>

            {/* Step-by-step instructions */}
            <div className={`mt-4 pt-4 border-t ${divider} space-y-3`}>
              {guide.steps.map((step, idx) => (
                <div key={step.title} className="flex items-start gap-3">
                  <div
                    className={`w-6 h-6 rounded-[7px] shrink-0 flex items-center justify-center text-xs font-bold tabular-nums mt-0.5 ${
                      isDark ? 'bg-white/[0.12] text-white' : 'bg-black/[0.07] text-[#141416]'
                    }`}
                  >
                    {idx + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`text-xs font-semibold flex items-center gap-1.5 ${textPrimary}`}>
                      {step.icon}
                      <span>{step.title}</span>
                    </p>
                    <p className={`text-[11px] leading-relaxed mt-0.5 ${textMuted}`}>{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Actions */}
            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className={`flex-1 h-9 px-3 rounded-[10px] text-xs font-medium inline-flex items-center justify-center gap-1.5 ${flatSecondaryBtnClass(isDark)}`}
              >
                {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                <span>{copied ? '已复制当前网址' : '复制当前网址'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className={`h-9 px-4 rounded-[10px] text-xs font-semibold inline-flex items-center justify-center ${flatPrimaryBtnClass(isDark)}`}
              >
                我知道了
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PWAInstallModal;
