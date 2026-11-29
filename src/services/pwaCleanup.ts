const CURRENT_SW_FILENAME = 'sw-v3.js';
const CURRENT_CACHE_NAME = 'dmtc-shell-v3';
const CLEANUP_DONE_KEY = 'dmtc_sw_cleanup_v3_done';
const IDB_NAME = 'dmtc_fleet_persistence_db';

function getRegistrationScriptUrl(reg: ServiceWorkerRegistration): string {
  return (
    reg.active?.scriptURL ||
    reg.waiting?.scriptURL ||
    reg.installing?.scriptURL ||
    ''
  );
}

/**
 * One-time startup cleanup:
 * Unregisters any legacy Service Workers (anything other than /sw-v3.js),
 * clears old Cache Storage entries, and reloads the page once if anything was cleaned.
 */
export async function cleanupLegacyServiceWorkersOnce(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  let alreadyReloadedOnce = false;
  try {
    alreadyReloadedOnce =
      window.localStorage.getItem(CLEANUP_DONE_KEY) === '1' ||
      window.sessionStorage.getItem(CLEANUP_DONE_KEY) === '1';
  } catch {
    alreadyReloadedOnce = false;
  }

  let didCleanAnything = false;

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const legacyRegistrations = registrations.filter((reg) => {
      const scriptUrl = getRegistrationScriptUrl(reg);
      return !scriptUrl.endsWith(`/${CURRENT_SW_FILENAME}`);
    });

    if (legacyRegistrations.length > 0) {
      const results = await Promise.allSettled(
        legacyRegistrations.map((reg) => reg.unregister())
      );
      if (results.some((r) => r.status === 'fulfilled' && r.value === true)) {
        didCleanAnything = true;
      }
    }
  } catch {
    // Ignore SW inspection errors
  }

  try {
    if ('caches' in window) {
      const cacheNames = await caches.keys();
      const legacyCaches = cacheNames.filter((name) => name !== CURRENT_CACHE_NAME);
      if (legacyCaches.length > 0) {
        await Promise.allSettled(legacyCaches.map((name) => caches.delete(name)));
        didCleanAnything = true;
      }
    }
  } catch {
    // Ignore Cache Storage errors
  }

  if (!alreadyReloadedOnce) {
    try {
      window.localStorage.setItem(CLEANUP_DONE_KEY, '1');
      window.sessionStorage.setItem(CLEANUP_DONE_KEY, '1');
    } catch {
      // Ignore storage write errors
    }

    if (didCleanAnything) {
      window.location.reload();
    }
  }
}

/**
 * Full client reset triggered from Settings ("إعادة ضبط التطبيق"):
 * Unregisters all Service Workers, deletes all Cache Storage entries,
 * clears localStorage/sessionStorage/IndexedDB, and reloads the page.
 */
export async function fullAppReset(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.allSettled(registrations.map((reg) => reg.unregister()));
    }
  } catch {
    // Continue reset
  }

  try {
    if ('caches' in window) {
      const cacheNames = await caches.keys();
      await Promise.allSettled(cacheNames.map((name) => caches.delete(name)));
    }
  } catch {
    // Continue reset
  }

  try {
    window.localStorage.clear();
  } catch {
    // Ignore storage clear errors
  }

  try {
    window.sessionStorage.clear();
  } catch {
    // Ignore storage clear errors
  }

  try {
    if (typeof indexedDB !== 'undefined') {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        const timer = window.setTimeout(finish, 800);
        try {
          const req = indexedDB.deleteDatabase(IDB_NAME);
          req.onsuccess = () => {
            window.clearTimeout(timer);
            finish();
          };
          req.onerror = () => {
            window.clearTimeout(timer);
            finish();
          };
          req.onblocked = () => {
            window.clearTimeout(timer);
            finish();
          };
        } catch {
          window.clearTimeout(timer);
          finish();
        }
      });
    }
  } catch {
    // Continue reset
  }

  window.location.reload();
}
