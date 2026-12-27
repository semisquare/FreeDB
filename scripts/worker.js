const scope = self.registration.scope;
const prefix = "freedb-shell-" + scope + "-";
const cacheName = prefix + version;
const paths = assets.map((p) => new URL(p, scope).href);
const index = paths[0];
const shells = async () =>
  (await caches.keys()).filter(
    (name) => name.startsWith(prefix) && name !== cacheName,
  );
async function install() {
  const cache = await caches.open(cacheName);
  try {
    const page = await fetch(index + "?build=" + version, {
      cache: "no-store",
    });
    if (
      !page.ok ||
      !(await page.clone().text()).includes(
        `name="freedb-build" content="${version}:`,
      )
    )
      throw Error("Inconsistent release");
    await cache.addAll(
      paths.slice(1).map((url) => new Request(url, { cache: "reload" })),
    );
    await cache.put(index, page);
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
  // Change the worker only. Each open document controls when it reloads.
  await self.skipWaiting();
}
self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      // The previous tab may still need a lazy-loaded module while editing.
      const old = await shells();
      for (const name of old.slice(0, -1)) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
async function navigate() {
  const cache = await caches.open(cacheName);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const page = await fetch(index + "?open=" + Date.now(), {
      cache: "no-store",
      signal: controller.signal,
    });
    if (page.ok && page.headers.get("content-type")?.includes("text/html")) {
      // Never replace the offline shell with HTML from another build.
      if (
        !(await cache.match(index)) &&
        (await page.clone().text()).includes(
          `name="freedb-build" content="${version}:`,
        )
      ) {
        await cache.put(index, page.clone()).catch(() => {});
      }
      return page;
    }
  } catch {
    // Offline or timed out: serve only a previously installed shell.
  } finally {
    clearTimeout(timer);
  }
  return (await cache.match(index)) || Response.error();
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = request.url;
  const page = url.split("?")[0];
  if (request.mode === "navigate" && (page === scope || page === index)) {
    event.respondWith(navigate());
    return;
  }
  if (!paths.includes(url)) {
    if (url.startsWith(scope + "assets/")) {
      event.respondWith(
        (async () => {
          for (const name of await shells()) {
            const cached = await caches.match(request, { cacheName: name });
            if (cached) return cached;
          }
          return fetch(request);
        })(),
      );
    }
    return;
  }
  if (url === index) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const hit = await cache.match(url);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) await cache.put(url, res.clone()).catch(() => {});
      return res;
    })(),
  );
});
