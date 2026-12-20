const cacheName = "sidex-offline-2";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(["/offline.html", "/saved.js", "/sidex-192.png"])),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (/^(campus|sidex)-offline-/.test(key) && key !== cacheName) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const r = event.request,
    url = new URL(r.url);
  if (r.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/"))
    return;
  if (r.mode === "navigate")
    event.respondWith(fetch(r).catch(() => caches.match("/offline.html", { cacheName })));
  else if (["/saved.js", "/sidex-192.png"].includes(url.pathname))
    event.respondWith(caches.match(url.pathname, { cacheName }).then((hit) => hit || fetch(r)));
});
self.addEventListener("push", (event) =>
  event.waitUntil(
    self.registration.showNotification("Sidex OS", {
      body: "An important campus notice is available. Sign in to read it.",
      icon: "/sidex-192.png",
      tag: "campus-notice",
    }),
  ),
);
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/notices"));
});
