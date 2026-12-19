/* CounterDoor restaurant offline shell — network-first.
   Online: always fresh code. Offline: last seen app shell, so a
   reload shows the lock screen instead of a browser error page.
   Only same-origin GETs are cached; orders still need a connection
   (the offline banner in the page says so). */
const CACHE = "counterdoor-restaurant-v1-4-0";
const SHELL = ["./", "./index.html", "./counterdoor-engine.js",
  "./manifest.webmanifest", "./icon-192.png", "./icon-512.png",
  "./icon-maskable-512.png", "./icon.svg", "./favicon.ico",
  "./favicon-32.png", "./favicon-16.png", "./apple-touch-icon.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(SHELL.map((u) => c.add(u))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request,{cache:"no-store"}).then((res) => {
      if (res.ok) { const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })
      .then((hit) => hit || caches.match("./", { ignoreSearch: true })))
  );
});
