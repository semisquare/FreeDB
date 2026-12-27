const prefix = "freedb-shell-" + self.registration.scope + "-";
const cacheName = prefix + version;
const paths = assets.map((p) => new URL(p, self.registration.scope).href);
self.addEventListener("install", (event) =>
  event.waitUntil(caches.open(cacheName).then((c) => c.addAll(paths))),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== cacheName)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = request.url === self.registration.scope ? paths[0] : request.url;
  if (request.method !== "GET" || !paths.includes(url)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const hit = await cache.match(url);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) await cache.put(url, res.clone());
      return res;
    })(),
  );
});
