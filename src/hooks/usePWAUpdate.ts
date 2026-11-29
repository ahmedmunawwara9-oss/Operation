import { useCallback, useEffect, useState } from 'react';

function shouldRegisterServiceWorker(): boolean {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }
  if (isInIframe) {
    return false;
  }

  const host = window.location.hostname.toLowerCase();
  if (host.startsWith('ais-dev-')) {
    return false;
  }

  const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  let explicitlyRequestedOnDev = false;
  try {
    explicitlyRequestedOnDev = window.localStorage.getItem('dmtc_enable_sw_dev') === '1';
  } catch {
    explicitlyRequestedOnDev = false;
  }

  if (!import.meta.env.PROD || isLocalhost) {
    return explicitlyRequestedOnDev;
  }

  if (window.location.protocol !== 'https:') {
    return false;
  }

  return true;
}

let hasWaitingUpdateState = false;
let isReloadingState = false;
let waitingWorkerState: ServiceWorker | null = null;
let customPresenterCount = 0;
let initialized = false;

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

function initServiceWorkerManager() {
  if (initialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  initialized = true;

  // Never register SW inside preview, dev, localhost (unless explicitly enabled), or iframe
  if (!shouldRegisterServiceWorker()) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        registrations.forEach((registration) => {
          void registration.unregister();
        });
      })
      .catch(() => undefined);
    return;
  }

  let handledControllerChange = false;
  const hadControllerAtStart = Boolean(navigator.serviceWorker.controller);

  const handleControllerChange = () => {
    if (!hadControllerAtStart || handledControllerChange) return;
    handledControllerChange = true;
    hasWaitingUpdateState = true;
    notify();
  };

  navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

  const swUrl = `${import.meta.env.BASE_URL}sw-v3.js`;

  void navigator.serviceWorker
    .register(swUrl, { scope: import.meta.env.BASE_URL })
    .then((registration) => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        waitingWorkerState = registration.waiting;
        hasWaitingUpdateState = true;
        notify();
      }

      registration.addEventListener('updatefound', () => {
        const installingWorker = registration.installing;
        if (!installingWorker) return;

        installingWorker.addEventListener('statechange', () => {
          if (
            installingWorker.state === 'installed' &&
            navigator.serviceWorker.controller
          ) {
            waitingWorkerState = registration.waiting ?? installingWorker;
            hasWaitingUpdateState = true;
            notify();
          }
        });
      });

      const triggerUpdateCheck = () => {
        void registration.update().catch(() => undefined);
      };

      window.addEventListener('focus', triggerUpdateCheck);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          triggerUpdateCheck();
        }
      });
      window.setInterval(triggerUpdateCheck, 5 * 60 * 1000);
    })
    .catch((err) => {
      console.warn('Service Worker registration skipped/failed:', err);
    });
}

export function usePWAUpdate(options?: { isCustomPresenter?: boolean }) {
  const [, setTick] = useState(0);
  const isCustomPresenter = Boolean(options?.isCustomPresenter);

  useEffect(() => {
    initServiceWorkerManager();
    const update = () => setTick((t) => t + 1);
    listeners.add(update);

    if (isCustomPresenter) {
      customPresenterCount += 1;
      notify();
    }

    return () => {
      listeners.delete(update);
      if (isCustomPresenter) {
        customPresenterCount = Math.max(0, customPresenterCount - 1);
        notify();
      }
    };
  }, [isCustomPresenter]);

  const applyUpdate = useCallback(() => {
    if (isReloadingState) return;
    isReloadingState = true;
    notify();

    if (waitingWorkerState) {
      waitingWorkerState.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  }, []);

  const dismissUpdate = useCallback(() => {
    hasWaitingUpdateState = false;
    notify();
  }, []);

  return {
    hasUpdate: hasWaitingUpdateState,
    isUpdating: isReloadingState,
    hasCustomPresenter: customPresenterCount > 0,
    applyUpdate,
    dismissUpdate,
  };
}
