const CACHE="counterdoor-restaurant-v2-1-0";
const SHELL=["./","index.html","counterdoor-engine.js","manifest.webmanifest",
  "icon-192.png","icon-512.png","icon-maskable-512.png","icon.svg",
  "favicon.ico","favicon-16.png","favicon-32.png","apple-touch-icon.png"];
self.addEventListener("install",e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(
    keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=="GET"||url.origin!==self.location.origin)return;
  e.respondWith(fetch(e.request,{cache:"no-store"}).then(res=>{
    const copy=res.clone();
    caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{});
    return res;
  }).catch(()=>caches.match(e.request).then(hit=>hit||caches.match("./"))));
});
