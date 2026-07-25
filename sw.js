const CACHE='dorpsgarage-circuit-v1.2.1';
const FILES=['./','index.html','style.css','game.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','assets/dorpsgarage-logo.png','assets/dorpsgarage-logo-large.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
