// Self-unregistering kill-switch for legacy /dev-sw.js registrations
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    (async function () {
      try {
        if (typeof caches !== 'undefined') {
          var keys = await caches.keys();
          await Promise.all(
            keys.map(function (key) {
              return caches.delete(key);
            })
          );
        }
      } catch (e) {
        // ignore cache errors
      }
      try {
        await self.registration.unregister();
      } catch (e) {
        // ignore unregister errors
      }
      try {
        var clientList = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (var i = 0; i < clientList.length; i++) {
          var client = clientList[i];
          if (client && typeof client.navigate === 'function') {
            client.navigate(client.url);
          }
        }
      } catch (e) {
        // ignore client navigation errors
      }
    })()
  );
});
