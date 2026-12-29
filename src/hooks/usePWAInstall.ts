import { useState, useEffect, useCallback } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

// Capture `beforeinstallprompt` at module load so events fired while on Login/Cloud Gates
// are preserved once the main app shell or install button mounts.
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
let globalIsInstalled = false;
const pwaListeners = new Set<() => void>();

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

function notifyPWAListeners() {
  pwaListeners.forEach((fn) => fn());
}

if (typeof window !== 'undefined') {
  globalIsInstalled = checkIsStandalone();

  window.addEventListener('beforeinstallprompt', (e: BeforeInstallPromptEvent) => {
    e.preventDefault();
    globalDeferredPrompt = e;
    notifyPWAListeners();
  });

  window.addEventListener('appinstalled', () => {
    globalIsInstalled = true;
    globalDeferredPrompt = null;
    notifyPWAListeners();
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() => globalDeferredPrompt);
  const [isInstalled, setIsInstalled] = useState<boolean>(
    () => globalIsInstalled || checkIsStandalone()
  );

  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  const isDesktop =
    typeof navigator !== 'undefined' &&
    !isIOS &&
    !/Android|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

  const isInIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  useEffect(() => {
    const sync = () => {
      setDeferredPrompt(globalDeferredPrompt);
      setIsInstalled(globalIsInstalled || checkIsStandalone());
    };
    sync();
    pwaListeners.add(sync);
    return () => {
      pwaListeners.delete(sync);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptObj = globalDeferredPrompt || deferredPrompt;
    if (!promptObj) return 'unavailable';
    await promptObj.prompt();
    const { outcome } = await promptObj.userChoice;
    if (outcome === 'accepted') {
      globalIsInstalled = true;
    }
    globalDeferredPrompt = null;
    notifyPWAListeners();
    return outcome;
  }, [deferredPrompt]);

  return {
    isInstallable: !!(globalDeferredPrompt || deferredPrompt) && !isInstalled,
    isInstalled,
    isIOS,
    isDesktop,
    isInIframe,
    promptInstall,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
