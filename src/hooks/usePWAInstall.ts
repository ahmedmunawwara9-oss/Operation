import { useEffect, useState, useCallback } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function checkIsInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

// Capture beforeinstallprompt & appinstalled globally so early events (e.g. on LoginPage) are never missed
let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let cachedIsInstalled = checkIsInstalled();
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    cachedIsInstalled = true;
    cachedDeferredPrompt = null;
    notifyListeners();
  });

  const standaloneMq = window.matchMedia('(display-mode: standalone)');
  const overlayMq = window.matchMedia('(display-mode: window-controls-overlay)');
  const onModeChange = () => {
    cachedIsInstalled = checkIsInstalled();
    if (cachedIsInstalled) {
      cachedDeferredPrompt = null;
    }
    notifyListeners();
  };
  standaloneMq.addEventListener?.('change', onModeChange);
  overlayMq.addEventListener?.('change', onModeChange);
}

export function usePWAInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const update = () => setTick((t) => t + 1);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    if (!cachedDeferredPrompt) return false;
    await cachedDeferredPrompt.prompt();
    const { outcome } = await cachedDeferredPrompt.userChoice;
    if (outcome === 'accepted') {
      cachedIsInstalled = true;
      cachedDeferredPrompt = null;
      notifyListeners();
      return true;
    }
    return false;
  }, []);

  return {
    isInstallable: Boolean(cachedDeferredPrompt) && !cachedIsInstalled,
    isInstalled: cachedIsInstalled,
    install,
  };
}
