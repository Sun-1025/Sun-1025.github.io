const CACHE="szh-20261223-1-v610";
const PRECACHE=["/","/index.html","/404.html","/manifest.webmanifest","/assets/css/site.min.css?v=20261223-1","/assets/css/fixes.css?v=20261223-1","/assets/js/app.min.js?v=20261223-1","/assets/js/fx.min.js?v=20261223-1","/assets/js/fixes.js?v=20261223-1","/assets/favicon.svg","/data/site.json?v=20261223-1"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>Promise.allSettled(PRECACHE.map(u=>c.add(u)))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET")return;const u=new URL(r.url);if(u.origin!==self.location.origin)return;
e.respondWith((async()=>{const c=await caches.open(CACHE);
if(r.mode==="navigate"){try{const t=await fetch(r);if(t.ok)c.put("/index.html",t.clone());return t}catch(_){return (await c.match("/index.html"))||(await c.match("/"))}}
if(/\.(?:css|js|mjs)$/i.test(u.pathname)||u.pathname==="/data/site.json"){try{const t=await fetch(r);if(t.ok)c.put(r,t.clone());return t}catch(_){const m=await c.match(r,{ignoreSearch:true});if(m)return m;throw _}}
const m=await c.match(r,{ignoreSearch:true});if(m){fetch(r).then(t=>{if(t.ok)c.put(r,t)}).catch(()=>{});return m}
const t=await fetch(r);if(t.ok)c.put(r,t.clone());return t})())});
