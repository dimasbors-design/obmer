// «Я то что я ЕМ»: страница и справочники работают без интернета.
// Страница и скрипты — сначала сеть, без сети из кэша. Распознаватели (vendor/) — из кэша после первой загрузки.
var V = 'eda-v15', CORE = ['./', 'index.html', 'app.js', 'core.js', 'shopcat.js', 'additives.js', 'ingredients.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('eda-') === 0 && k !== V && k !== 'eda-big'; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/recipes\.json$/.test(u.pathname)) return; // база рецептов — только из сети, в телефоне не хранится
  if (/\/eda\/vendor\//.test(u.pathname)) {
    e.respondWith(caches.open('eda-big').then(function (c) { return c.match(e.request).then(function (r) { return r || fetch(e.request).then(function (n) { if (n.ok) c.put(e.request, n.clone()); return n; }); }); }));
    return;
  }
  // сеть не ответила за 3 секунды — отдаём сохранённое, свежая версия докачается и ляжет в кэш
  var net = fetch(e.request).then(function (n) { if (n.ok) { var cl = n.clone(); caches.open(V).then(function (c) { c.put(e.request, cl); }); } return n; });
  var saved = function () { return caches.match(e.request, {ignoreSearch: true}).then(function (r) { return r || caches.match('index.html'); }); };
  e.respondWith(new Promise(function (ok) {
    var tm = setTimeout(function () { saved().then(function (r) { if (r) ok(r); }); }, 3000);
    net.then(function (n) { clearTimeout(tm); ok(n); }, function () { clearTimeout(tm); saved().then(ok); });
  }));
});
