// Hilhi Youth Basketball service worker.
//  1. Push notifications + notification clicks (unchanged from before).
//  2. Installed-app support: an offline fallback page, plus a light cache so the
//     last pages / schedules / standings you opened still show on weak gym Wi-Fi.
// Live data is always fetched from the network first; the cache is only used when offline.
// Admin, payments and anything that isn't a plain GET are never touched.

const VERSION = "v1";
const STATIC_CACHE = `hilhi-static-${VERSION}`;
const PAGE_CACHE = `hilhi-pages-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const MAX_PAGES = 40;

// Public read-only data the live pages use (network first, cached copy only if offline).
const LIVE_API = ["/api/tournament", "/api/camp-schedule", "/api/gym", "/api/content", "/api/concessions"];
// Never handled by the service worker.
const SKIP = ["/admin", "/api/admin", "/film-room", "/staff", "/sw.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((c) => c.addAll([OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("hilhi-") && k !== STATIC_CACHE && k !== PAGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function networkFirst(request, fallbackToOfflinePage) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && fresh.type === "basic") {
      cache.put(request, fresh.clone()).then(() => trim(PAGE_CACHE, MAX_PAGES));
    }
    return fresh;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallbackToOfflinePage) {
      const offline = await caches.match(OFFLINE_URL);
      if (offline) return offline;
    }
    throw err;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((res) => {
      if (res && res.ok && res.type === "basic") cache.put(request, res.clone());
      return res;
    })
    .catch(() => cached);
  return cached || refresh;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (SKIP.some((p) => path.startsWith(p))) return;

  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req, true));
    return;
  }
  if (path.startsWith("/api/")) {
    if (LIVE_API.some((p) => path === p || path.startsWith(p + "/"))) event.respondWith(networkFirst(req, false));
    return;
  }
  if (
    path.startsWith("/_next/static/") ||
    path.startsWith("/icons/") ||
    /\.(png|jpe?g|webp|svg|gif|ico|woff2?)$/i.test(path)
  ) {
    event.respondWith(staleWhileRevalidate(req));
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Hilhi Youth Basketball", body: event.data ? event.data.text() : "" }; }

  const title = data.title || "Hilhi Youth Basketball";
  const options = {
    body: data.body || "",
    icon: "/logo.png",
    badge: "/logo.png",
    data: { url: data.url || "/" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(url) && "focus" in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
