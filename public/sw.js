const CACHE = "mind-mirror-offline-v5";
const OFFLINE = "/offline";
const scenery = ["morning", "evening", "night", "winter"].map(theme => "/themes/" + theme + ".webp");

async function installShell() {
  const response = await fetch(OFFLINE, { cache: "reload", credentials: "omit" });
  if (!response.ok) throw new Error("Offline diary unavailable");
  const html = await response.clone().text();
  // Pre-rendered Next pages reference immutable, build-specific script and stylesheet URLs.
  const assets = new Set(scenery);
  for (const match of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)) {
    assets.add(match[1].replaceAll("&amp;", "&"));
  }
  if (assets.size === scenery.length) throw new Error("Offline diary has no client assets");
  const cache = await caches.open(CACHE);
  await cache.addAll([...assets]);
  await cache.put(OFFLINE, response);
  await self.skipWaiting();
}

self.addEventListener("install", event => event.waitUntil(installShell()));
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("mind-mirror-offline-") && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  if (event.request.mode === "navigate" && ["/", OFFLINE].includes(url.pathname)) {
    event.respondWith(fetch(event.request, { cache: "no-store" }).catch(() => caches.match(OFFLINE, { cacheName: CACHE })));
  } else if (url.pathname.startsWith("/_next/static/") || scenery.includes(url.pathname)) {
    event.respondWith(caches.match(event.request, { cacheName: CACHE }).then(hit => hit || fetch(event.request)));
  }
});
