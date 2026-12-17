/* Retired /english/-only worker.
   Browsers that registered public/english/sw.js still check this URL for updates.
   This version deletes the english-study-* caches and unregisters itself so
   /english/ is handled by the LIFEMANAGER worker at ../sw.js.
   It does not call respondWith, so fetches keep going to the network. */
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith("english-study-")).map((key) => caches.delete(key)),
      );
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      await Promise.all(
        windows.map(async (client) => {
          if (typeof client.navigate !== "function") return;
          try {
            await client.navigate(client.url);
          } catch {
            /* the page reloads itself when it still sees this worker */
          }
        }),
      );
    })(),
  );
});
