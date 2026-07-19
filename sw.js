// Groat — service worker
// Cache-first app shell so the whole app works offline after the first visit.
// Bump CACHE_NAME whenever index.html/manifest/icons change so clients pick up the update.
const CACHE_NAME = "groat-v5";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon.png"
];
// Static asset hosts safe to cache (fonts + the Firebase SDK's own JS files).
// Deliberately excludes firestore.googleapis.com / identitytoolkit — that's live
// data traffic and should always go straight to the network, never the cache.
const CACHEABLE_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com", "www.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isCacheableCdn = CACHEABLE_HOSTS.indexOf(url.hostname) !== -1;
  if (!isSameOrigin && !isCacheableCdn) return; // let live data traffic (Firestore, auth) hit the network untouched

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached); // offline: fall back to cache
      return cached || network;
    })
  );
});

// Real background push — fires even if the app/tab is fully closed, as long as the
// browser is running. Sent by the Cloud Function in /functions (see README for setup).
// Only does anything once you've configured VAPID_KEY in index.html and deployed the function.
self.addEventListener("push", (event) => {
  let payload = { title: "Groat", body: "You have a budget update." };
  try{ if(event.data) payload = event.data.json(); }catch(e){}
  const title = (payload.notification && payload.notification.title) || payload.title || "Groat";
  const body = (payload.notification && payload.notification.body) || payload.body || "";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: "icons/icon-192.png",
      badge: "icons/icon-192.png"
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      for (const client of clients) { if ("focus" in client) return client.focus(); }
      if (self.clients.openWindow) return self.clients.openWindow("./");
    })
  );
});
