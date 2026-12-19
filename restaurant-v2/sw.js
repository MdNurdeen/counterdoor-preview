const CACHE="counterdoor-restaurant-v2-2-0";
const SHELL=["./","index.html","counterdoor-engine.js","manifest.webmanifest",
  "icon-192.png","icon-512.png","icon-maskable-512.png","icon.svg",
  "favicon.ico","favicon-16.png","favicon-32.png","apple-touch-icon.png"];
self.addEventListener("install",e=>{
  e.waitUntil(caches.open(CACHE)
    .then(c=>Promise.allSettled(SHELL.map(u=>c.add(u))))
    .then(()=>self.skipWaiting()));
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(
    keys.filter(k=>k!==CACHE&&k.startsWith("counterdoor-restaurant"))
      .map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=="GET"||url.origin!==self.location.origin)return;
  e.respondWith(fetch(e.request,{cache:"no-store"}).then(res=>{
    if(res.ok){const copy=res.clone();
      caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{});}
    return res;
  }).catch(()=>caches.match(e.request,{ignoreSearch:true})
    .then(hit=>hit||caches.match("./",{ignoreSearch:true}))));
});
