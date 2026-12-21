const legacyCacheNames = ["static-resources", "pages-cache", "graphql-cache"];

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      const staleCaches = cacheNames.filter(
        (name) =>
          legacyCacheNames.includes(name) ||
          name.startsWith("workbox-precache-"),
      );
      await Promise.all(staleCaches.map((name) => caches.delete(name)));
      await self.registration.unregister();

      const windows = await self.clients.matchAll({ type: "window" });
      await Promise.all(windows.map((client) => client.navigate(client.url)));
    })(),
  );
});
