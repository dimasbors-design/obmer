// «Где лежит»: работает без интернета (подвал, авиарежим).
// Программа всегда открывается из памяти телефона и не ждёт сеть. Новая версия скачивается в фоне целиком
// и включается после перезапуска. Метка BUILD меняется при любой правке файлов: её ставит node tests/veshi-core.js --stamp.
var BUILD = '562f5a82da';
var V = 'veshi-' + BUILD, BIG = 'obmer-big';
var CORE = ['./', 'index.html', 'core.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', function (e) {
  // все файлы берём свежими и только вместе: если хоть один не скачался, остаётся прежняя версия
  e.waitUntil(caches.open(V).then(function (c) {
    return Promise.all(CORE.map(function (u) {
      return fetch(new Request(u, {cache: 'reload'})).then(function (r) { if (!r.ok) throw new Error(u + ': ' + r.status); return c.put(u, r); });
    }));
  }).then(function () { return self.skipWaiting(); }, function (err) { return caches.delete(V).then(function () { throw err; }); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('veshi-') === 0 && k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/(vendor|model)\//.test(u.pathname)) {          // модель речи: большой общий кэш с «Обмером»
    e.respondWith(caches.open(BIG).then(function (c) { return c.match(e.request).then(function (r) { return r || fetch(e.request).then(function (n) { if (n.ok) c.put(e.request, n.clone()); return n; }); }); }));
    return;
  }
  // cacheName, а не caches.open: open заново создал бы пустой набор файлов, если его уже убрала новая версия
  e.respondWith(caches.match(e.request, {cacheName: V, ignoreSearch: true}).then(function (r) {
    if (r) return r;
    return fetch(e.request).catch(function () { return e.request.mode === 'navigate' ? caches.match('index.html', {cacheName: V}) : Response.error(); });
  }));
});
