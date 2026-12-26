const CACHE = "mind-mirror-offline-v3";
const OFFLINE = "/offline.html";
const assets = [OFFLINE, "/offline-queue.js", "/offline-page.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(assets)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all(["mind-mirror-offline-v1", "mind-mirror-offline-v2"].map(key => caches.delete(key)))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  if (assets.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then((cache) => cache.match(url.pathname)).then(hit => hit || fetch(event.request)));
    return;
  }
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request, { cache: "no-store" }).catch(() => caches.open(CACHE).then((cache) => cache.match(OFFLINE))));
});
