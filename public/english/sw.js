/* 英語学習のサービスワーカー。
   このファイルは /english/ に置く。スコープは自分のディレクトリだけで、
   GitHub Pages では /lifemanager/english/ になる。LIFEMANAGER の
   サービスワーカー（親の sw.js）とは別登録にする。
   HTML はネットワークを先に見る。遅い・オフラインのときだけ保存済みを出す。
   そのため、オンラインで開けば新しい公開分に追いつく。
   Supabase の API・認証・Edge Function は保存しない。
   CACHE の名前を変えると、英語学習の古いキャッシュだけ捨てる。 */
const CACHE = "english-study-v1";
const NAV_TIMEOUT_MS = 2500;
const SHELL = [
  "./offline.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable.png",
  "./icons/apple-touch-icon.png",
  "../config.js",
];

function isBlockedApi(url) {
  const host = url.hostname.toLowerCase();
  if (host === "supabase.co" || host.endsWith(".supabase.co")) return true;
  if (host === "supabase.in" || host.endsWith(".supabase.in")) return true;
  if (host.endsWith(".supabase.com")) return true;
  const path = url.pathname;
  return (
    path.includes("/auth/v1/") ||
    path.includes("/rest/v1/") ||
    path.includes("/functions/v1/") ||
    path.includes("/realtime/v1/") ||
    path.includes("/storage/v1/")
  );
}

function canRead(response) {
  return !!response && response.ok && (response.type === "basic" || response.type === "default");
}

async function putFresh(cache, key, response) {
  if (!canRead(response)) return;
  try {
    const type = response.headers.get("content-type");
    const headers = new Headers();
    if (type) headers.set("Content-Type", type);
    const body = await response.clone().arrayBuffer();
    await cache.put(key, new Response(body, { status: 200, headers }));
  } catch {
    /* リダイレクトなどで保存できない応答は捨てる */
  }
}

async function cacheAssets(cache, urls, depth) {
  if (depth > 2) return;
  let stored = 0;
  for (const url of urls) {
    if (stored > 80) return;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (parsed.origin !== self.location.origin || isBlockedApi(parsed)) continue;
    if (await cache.match(parsed.href)) continue;
    try {
      const response = await fetch(parsed.href, { cache: "reload" });
      if (!canRead(response)) continue;
      const type = response.headers.get("content-type") || "";
      const body = await response.arrayBuffer();
      const headers = new Headers();
      if (type) headers.set("Content-Type", type);
      await cache.put(parsed.href, new Response(body, { status: 200, headers }));
      stored += 1;
      if (depth >= 2) continue;
      const nested = [];
      if (type.includes("text/css")) {
        const css = new TextDecoder().decode(body);
        for (const match of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) {
          const raw = match[2].trim();
          if (!raw || raw.startsWith("data:")) continue;
          nested.push(new URL(raw, parsed.href).href);
        }
      }
      const isScript = type.includes("javascript") || parsed.pathname.endsWith(".js");
      if (isScript) {
        const code = new TextDecoder().decode(body);
        for (const match of code.matchAll(/(?:from\s*|import\(\s*)["'](\.[^"']+)["']/g)) {
          nested.push(new URL(match[1], parsed.href).href);
        }
      }
      if (nested.length) await cacheAssets(cache, nested, depth + 1);
    } catch {
      /* 1ファイルの失敗でインストール全体は止めない */
    }
  }
}

async function precache() {
  const cache = await caches.open(CACHE);
  await cacheAssets(
    cache,
    SHELL.map((path) => new URL(path, self.location.href).href),
    0,
  );
  const indexUrl = new URL("./index.html", self.location.href);
  const response = await fetch(indexUrl.href, { cache: "reload" });
  if (!canRead(response)) return;
  const html = await response.text();
  const headers = { "Content-Type": "text/html; charset=utf-8" };
  await cache.put(indexUrl.href, new Response(html, { headers }));
  await cache.put(new URL("./", self.location.href).href, new Response(html, { headers }));
  const assets = [];
  for (const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
    const raw = match[1];
    if (!raw || raw.startsWith("data:") || raw.startsWith("#") || raw.startsWith("mailto:")) continue;
    assets.push(new URL(raw, indexUrl).href);
  }
  await cacheAssets(cache, assets, 0);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().catch(() => undefined));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("english-study-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

async function fromCache(cache, request, fallbacks) {
  const cached = await cache.match(request);
  if (cached) return cached;
  for (const url of fallbacks) {
    const hit = await cache.match(url);
    if (hit) return hit;
  }
  return null;
}

function offlineDocument() {
  return new Response(
    "<!doctype html><html lang=\"ja\"><meta charset=\"utf-8\"><title>オフライン · 英語学習</title><p>オフラインです。ネットにつながったら、もう一度開いてください。</p>",
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

async function navigation(request) {
  const cache = await caches.open(CACHE);
  const fallbacks = ["./index.html", "./", "./offline.html"];
  const network = fetch(request)
    .then(async (fresh) => {
      if (canRead(fresh)) await putFresh(cache, request, fresh);
      return fresh;
    })
    .catch(() => null);
  const timeout = new Promise((resolve) => {
    setTimeout(() => resolve(null), NAV_TIMEOUT_MS);
  });
  const fresh = await Promise.race([network, timeout]);
  if (fresh) return fresh;
  const cached = await fromCache(cache, request, fallbacks);
  if (cached) return cached;
  const late = await network;
  if (late) return late;
  return offlineDocument();
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (canRead(fresh)) await putFresh(cache, request, fresh);
    return fresh;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response("", { status: 504, statusText: "offline" });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(async (fresh) => {
      if (canRead(fresh)) await putFresh(cache, request, fresh);
      return fresh;
    })
    .catch(() => null);
  if (cached) return cached;
  const fresh = await network;
  if (fresh) return fresh;
  return new Response("", { status: 504, statusText: "offline" });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (request.headers.has("range")) return;
  if (request.headers.get("authorization")) return;
  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.origin !== self.location.origin) return;
  if (isBlockedApi(url)) return;
  if (request.mode === "navigate") {
    event.respondWith(navigation(request));
    return;
  }
  if (url.pathname.endsWith("/config.js")) {
    event.respondWith(networkFirst(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});
