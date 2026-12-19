/* CounterDoor OLD restaurant app offline shell — network-first.
   Online: always fresh code. Offline: last seen app shell, so a
   reload shows the lock screen instead of a browser error page.
   Only same-origin GETs are cached, only ok responses, and only
   under a query-free key (invite/token URLs never enter the
   cache). Orders still need a connection (the offline banner in
   the page says so). Sign-out clears every cache (page-side, and
   via the message below as a fallback). */
const CACHE = "counterdoor-restaurant-old-v1-4-2";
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
  /* Only this app's old caches are retired — other CounterDoor
     apps on the same origin keep theirs. */
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys
      .filter((k) => k !== CACHE && k.startsWith("counterdoor-restaurant-"))
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "counterdoor-clear-caches") {
    e.waitUntil(caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  }
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request,{cache:"no-store"}).then((res) => {
      if (res.ok) { const copy = res.clone();
        const key = url.origin + url.pathname; // query never cached
        caches.open(CACHE).then((c) => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })
      .then((hit) => hit || caches.match("./", { ignoreSearch: true })))
  );
});
