const CACHE='trap-log-v6.0.1-authfix';
const FILES=['./','./index.html','./style.css?v=6.0.1','./app.js?v=6.0.1','./storage.js?v=6.0.1','./ranges.json?v=6.0.1','./cloud-sync.js?v=6.0.1','./sync-core.js?v=6.0.1','./sync-state.js?v=6.0.1','./firebase-config.js?v=6.0.1','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('trap-log-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;e.respondWith(caches.open(CACHE).then(async c=>{if(e.request.mode==='navigate')return await c.match('./index.html')||fetch(e.request);return await c.match(e.request)||fetch(e.request)}))});
