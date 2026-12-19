/* CounterDoor customer offline shell — network-first.
   Online: always fresh code/menu. Offline: last seen page + assets,
   so a home-screen reload shows the menu instead of a browser error.
   Only same-origin GETs are cached; ordering still needs a connection
   (the offline banner in the page says so). */
const CACHE = "counterdoor-customer-v1-19-0";
self.addEventListener("install", (e) => { self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: "no-store" }).then((res) => {
      if (res.ok) { const copy = res.clone();
        /* Strip the query from the cache key: ?pay=&token= and other
           sensitive params never persist in Cache Storage (M16). */
        const key = url.origin + url.pathname;
        caches.open(CACHE).then((c) => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(url.origin + url.pathname)
      .then((hit) => hit || caches.match("./", { ignoreSearch: true })))
  );
});
