// Работа без интернета: страница — сначала сеть, потом кэш; модель речи и библиотека — из кэша.
// Обслуживаем только файлы самого «Обмера»: соседние программы в подпапках (часы и другие) не трогаем.
var V = 'obmer-v3', CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
var BASE = new URL('./', self.location.href).pathname;      // «/obmer/»
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('obmer-') === 0 && k !== V && k !== 'obmer-big'; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.indexOf(BASE) !== 0) return;
  var rel = u.pathname.slice(BASE.length);
  if (/^(vendor|model)\//.test(rel)) {                      // большие файлы: кэш навсегда
    e.respondWith(caches.open('obmer-big').then(function (c) { return c.match(e.request).then(function (r) { return r || fetch(e.request).then(function (n) { if (n.ok) c.put(e.request, n.clone()); return n; }); }); }));
    return;
  }
  if (CORE.indexOf(rel === '' ? './' : rel) < 0) return;    // всё остальное (часы, «Где лежит», еда) идёт мимо
  e.respondWith(fetch(e.request).then(function (n) { if (n.ok) { var cl = n.clone(); caches.open(V).then(function (c) { c.put(u.pathname, cl); }); } return n; }).catch(function () { return caches.match(u.pathname).then(function (r) { return r || caches.match('index.html'); }); }));
});
