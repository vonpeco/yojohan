importScripts("./share-x.js");
const CACHE_NAME = "vonpeco-challenges-shell-v5";
const CACHE_PREFIX = "vonpeco-challenges-shell-";
const BASE = new URL(self.registration.scope).pathname;
const SHELL = [BASE, BASE + "manifest.webmanifest", BASE + "icon.svg", BASE + "icon-maskable.svg"];

function isAppRequest(url) {
  return url.origin === self.location.origin &&
    url.pathname.startsWith(BASE) &&
    !url.pathname.startsWith(BASE + "api/");
}

async function networkFirst(request, cacheKey = request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request, { cache: "no-store" });
    if (response.ok && response.type !== "opaque") {
      await cache.put(cacheKey, response.clone());
    }
    return response;
  } catch {
    const fallback = await cache.match(request) ||
      (cacheKey !== request ? await cache.match(cacheKey) : undefined);
    if (fallback) return fallback;
    if (request.mode === "navigate") {
      const shell = await cache.match(new URL(BASE, self.location.origin).href);
      if (shell) return shell;
    }
    return Response.error();
  }
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method === "POST" && request.url === self.registration.scope + "receive-x") {
    event.respondWith(receiveShare(event));
    return;
  }
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (!isAppRequest(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, BASE));
    return;
  }

  if (["script", "style", "image", "font"].includes(request.destination)) {
    event.respondWith(networkFirst(request));
  }
});
