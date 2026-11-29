export {};

interface SWExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SWFetchEvent extends Event {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
}

interface SWMessageEvent extends Event {
  data: { type?: string } | null;
}

interface SWScope {
  location: Location;
  clients: {
    claim(): Promise<void>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install', listener: (event: SWExtendableEvent) => void): void;
  addEventListener(type: 'activate', listener: (event: SWExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: SWFetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: SWMessageEvent) => void): void;
}

const sw = self as unknown as SWScope;

const CACHE_NAME = 'dmtc-shell-v3';
const OFFLINE_URL = '/offline.html';
const PRECACHE_ASSETS = [
  OFFLINE_URL,
  '/assets/aistudio/du__2__931024fd.png',
  '/favicon.ico',
];

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(
        PRECACHE_ASSETS.map((assetUrl) =>
          cache.add(new Request(assetUrl, { cache: 'reload' }))
        )
      );
      await sw.skipWaiting();
    })()
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((oldName) => caches.delete(oldName))
      );
      await sw.clients.claim();
    })()
  );
});

sw.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void sw.skipWaiting();
  }
});

sw.addEventListener('fetch', (event) => {
  const { request } = event;

  // Do NOT intercept ANY fetch request except browser page navigations
  if (request.mode !== 'navigate') {
    return;
  }

  const url = new URL(request.url);

  // Never intercept or cache /api routes or any external origin
  if (url.origin !== sw.location.origin || url.pathname.includes('/api')) {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        // Network-first: HTTP responses (including 404/500) are returned directly
        return await fetch(request);
      } catch (err) {
        if (err instanceof TypeError) {
          // Verify that the network is genuinely unreachable before showing offline.html
          try {
            const probe = await fetch(`/favicon.ico?netcheck=${Date.now()}`, {
              method: 'HEAD',
              cache: 'no-store',
            });
            if (probe.ok) {
              return await fetch(request.url, { cache: 'no-store' });
            }
          } catch {
            // Network genuinely unreachable
          }

          const cachedOffline = await caches.match(OFFLINE_URL);
          if (cachedOffline) {
            return cachedOffline;
          }
          return new Response(
            '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>لا يوجد اتصال بالإنترنت</title></head><body style="font-family:sans-serif;text-align:center;padding:40px"><h1>لا يوجد اتصال بالإنترنت</h1><button onclick="location.reload()">إعادة المحاولة</button></body></html>',
            {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            }
          );
        }
        throw err;
      }
    })()
  );
});
