// «Вито 638»: работает без интернета. Страница и скрипты — сразу из кэша, свежая версия качается в фоне и применяется при следующем запуске.
var V = 'vito-v6', CORE = ['./', 'index.html', 'data.js', 'wires.js', 'comfort.js', 'chassis.js', 'gearbox.js', 'body.js', 'engine.js', 'sheets.js', 'cabin.js', 'art.js', 'core.js', 'part.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('vito-') === 0 && k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  var net = fetch(e.request).then(function (n) { if (n.ok) { var cl = n.clone(); return caches.open(V).then(function (c) { return c.put(e.request, cl); }).then(function () { return n; }); } return n; });
  e.waitUntil(net.catch(function () {}));
  e.respondWith(caches.open(V).then(function (c) { return c.match(e.request, {ignoreSearch: true}); }).then(function (r) { return r || net; }));
});
