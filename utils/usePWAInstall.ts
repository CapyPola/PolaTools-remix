import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallEnvironment =
  | 'wechat'
  | 'in_app'
  | 'ios_safari'
  | 'ios_other'
  | 'mac_safari'
  | 'firefox'
  | 'chromium_manual'
  | 'unsupported';

// Capture early beforeinstallprompt before React mounts
let earlyDeferredPrompt: BeforeInstallPromptEvent | null = null;
let earlyInstalled = false;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    earlyDeferredPrompt = e as BeforeInstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => {
    earlyInstalled = true;
    earlyDeferredPrompt = null;
  });
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    earlyInstalled ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

function detectEnvironment(): InstallEnvironment {
  if (typeof window === 'undefined') return 'unsupported';
  const ua = window.navigator.userAgent || '';
  const lowerUa = ua.toLowerCase();
  const isIPadOS =
    window.navigator.platform === 'MacIntel' && (window.navigator.maxTouchPoints || 0) > 1;
  const isIOS = /iphone|ipad|ipod/.test(lowerUa) || isIPadOS;

  if (/micromessenger/i.test(ua)) return 'wechat';
  if (/qq\/|mqqbrowser|weibo|alipayclient|dingtalk|lark|bytedance|aweme|baiduboxapp/i.test(ua)) {
    return 'in_app';
  }

  if (isIOS) {
    const isSafari =
      /safari/i.test(ua) && !/crios|fxios|edgios|opios|ucbrowser|quark/i.test(ua);
    return isSafari ? 'ios_safari' : 'ios_other';
  }

  if (/macintosh/i.test(ua) && /safari/i.test(ua) && !/chrome|chromium|crios|edg|firefox|opr/i.test(ua)) {
    return 'mac_safari';
  }

  if (/firefox/i.test(ua)) return 'firefox';

  if (/chrome|chromium|edg|samsungbrowser|opr/i.test(ua)) {
    return 'chromium_manual';
  }

  return 'unsupported';
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => earlyDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [environment, setEnvironment] = useState<InstallEnvironment>(() => detectEnvironment());

  useEffect(() => {
    setIsInstalled(detectStandalone());
    setEnvironment(detectEnvironment());
    if (earlyDeferredPrompt) {
      setDeferredPrompt(earlyDeferredPrompt);
    }

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const wcoQuery = window.matchMedia('(display-mode: window-controls-overlay)');
    const handleDisplayModeChange = () => {
      if (detectStandalone()) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const evt = e as BeforeInstallPromptEvent;
      earlyDeferredPrompt = evt;
      setDeferredPrompt(evt);
    };

    const handleAppInstalled = () => {
      earlyInstalled = true;
      earlyDeferredPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery.addEventListener('change', handleDisplayModeChange);
    wcoQuery.addEventListener('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery.removeEventListener('change', handleDisplayModeChange);
      wcoQuery.removeEventListener('change', handleDisplayModeChange);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const evt = deferredPrompt || earlyDeferredPrompt;
    if (!evt) return 'unavailable';
    try {
      await evt.prompt();
      const { outcome } = await evt.userChoice;
      if (outcome === 'accepted') {
        earlyInstalled = true;
        earlyDeferredPrompt = null;
        setIsInstalled(true);
        setDeferredPrompt(null);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  return {
    isInstalled,
    canNativeInstall: !!deferredPrompt && !isInstalled,
    environment,
    promptInstall,
  };
}
