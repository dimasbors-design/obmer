// Офлайн для панели: страница и график света — сначала сеть, без сети — последняя сохранённая копия.
// Радио без интернета не играет, это нормально.
var V = 'panel-v1';
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(['./']); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('panel-') === 0 && k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  var page = e.request.mode === 'navigate', power = /\/clock\/power\.json$/.test(u.pathname);
  if (!page && !power) return;
  var key = page ? './' : '../clock/power.json';   // одна копия, без ?t=...
  e.respondWith(fetch(e.request).then(function (n) {
    if (n.ok) { var cl = n.clone(); caches.open(V).then(function (c) { c.put(key, cl); }); }
    return n;
  }).catch(function () {
    return caches.open(V).then(function (c) { return c.match(key); }).then(function (r) { return r || Response.error(); });
  }));
});
