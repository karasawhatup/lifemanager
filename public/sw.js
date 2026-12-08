/* LIFEMANAGER app shell. Bump CACHE when the offline behavior should reset.
   Only lifemanager-* caches are deleted here. 英語学習の english-study-* は触らない。
   /english/ は英語学習のサービスワーカーが担当する。 */
const CACHE = "lifemanager-v3";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll([
          "./",
          "./index.html",
          "./manifest.webmanifest",
          "./config.js",
          "./icons/icon-192.png",
          "./icons/apple-touch-icon.png",
        ]),
      )
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("lifemanager-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      const index = await cache.match("./index.html");
      if (index) return index;
    }
    throw new Error("offline");
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh.ok) cache.put(request, fresh.clone());
  return fresh;
}

function isEnglishApp(pathname) {
  return /\/english(\/|$)/.test(pathname);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isEnglishApp(url.pathname)) return;

  const isNavigation = request.mode === "navigate";
  const isConfig = url.pathname.endsWith("/config.js");
  event.respondWith(isNavigation || isConfig ? networkFirst(request) : cacheFirst(request));
});
