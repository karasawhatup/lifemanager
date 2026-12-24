/* LIFEMANAGER app shell. One worker for /, /projects/, /habits/, and /english/.
   Bump CACHE when the offline shell should reset.
   english-study-* belonged to the old /english/-only worker. Delete those caches
   so a returning browser does not keep a separate app shell. */
const CACHE = "lifemanager-v7";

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
          "./projects/",
          "./projects/index.html",
          "./habits/",
          "./habits/index.html",
          "./english/",
          "./english/index.html",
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
            .filter(
              (key) =>
                (key.startsWith("lifemanager-") && key !== CACHE) || key.startsWith("english-study-"),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function shellOf(pathname) {
  if (/\/projects(\/|$)/.test(pathname)) return "projects";
  if (/\/habits(\/|$)/.test(pathname)) return "habits";
  if (/\/english(\/|$)/.test(pathname)) return "english";
  return "life";
}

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
      const fallback = await navigationFallback(cache, new URL(request.url).pathname);
      if (fallback) return fallback;
    }
    throw new Error("offline");
  }
}

async function navigationFallback(cache, pathname) {
  const shell = shellOf(pathname);
  if (shell === "projects") {
    return (await cache.match("./projects/index.html")) || (await cache.match("./projects/"));
  }
  if (shell === "habits") {
    return (await cache.match("./habits/index.html")) || (await cache.match("./habits/"));
  }
  if (shell === "english") {
    return (await cache.match("./english/index.html")) || (await cache.match("./english/"));
  }
  return (await cache.match("./index.html")) || (await cache.match("./"));
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh.ok) cache.put(request, fresh.clone());
  return fresh;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (/\/mcp(\/|$)/.test(url.pathname)) return;
  if (/\/about(\/|$)/.test(url.pathname)) return;

  const isNavigation = request.mode === "navigate";
  const isConfig = url.pathname.endsWith("/config.js");
  event.respondWith(isNavigation || isConfig ? networkFirst(request) : cacheFirst(request));
});
