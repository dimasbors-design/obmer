// «Где лежит» — экраны, хранение в телефоне и голос. Разбор фраз и поиск — в core.js.
(function () {
  'use strict';
  var VERSION = '3.1';
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); }
  var DAY = 86400000;
  function now() { return Date.now(); }
  // настройки на этом телефоне (не записи): в «Частном доступе» localStorage может быть закрыт
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function plural(n, a, b, c) { var m = n % 10, h = n % 100; return n + ' ' + (m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c); }
  function nItems(n) { return plural(n, 'вещь', 'вещи', 'вещей'); }
  function nPlaces(n) { return plural(n, 'место', 'места', 'мест'); }
  function dateText(t) { try { return new Date(t).toLocaleDateString('ru-RU', {day: 'numeric', month: 'short', year: 'numeric'}); } catch (e) { return new Date(t).toDateString(); } }
  function timeText(t) { try { return new Date(t).toLocaleString('ru-RU', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}); } catch (e) { return String(new Date(t)); } }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function sizeText(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(b / 1024)) + ' КБ'; }
  function byName(a, b) { return a.name.localeCompare(b.name, 'ru'); }

  // ---------- хранение: IndexedDB в телефоне ----------
  var db = null, data = GL.emptyData(), rev = 0, startNote = '', migrated = false;
  function openDb() {
    return new Promise(function (ok, bad) {
      var r;
      try { r = indexedDB.open('gde-lezhit', 1); } catch (e) { return bad(e); }
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos');
      };
      r.onsuccess = function () { db = r.result; db.onversionchange = function () { db.close(); }; ok(); };
      r.onerror = function () { bad(r.error || new Error('хранилище не открылось')); };
      r.onblocked = function () { bad(new Error('хранилище занято другой вкладкой')); };
    });
  }
  // одна операция с хранилищем. Важно ловить и onabort: так браузер сообщает, что кончилось место
  function tx(store, mode, fn) {
    return new Promise(function (ok, bad) {
      var t, q, res;
      try { t = db.transaction(store, mode); q = fn(t.objectStore(store)); } catch (e) { return bad(e); }
      if (q) q.onsuccess = function () { res = q.result; };
      t.oncomplete = function () { ok(res); };
      t.onerror = function () { bad(t.error || (q && q.error) || new Error('ошибка записи')); };
      t.onabort = function () { bad(t.error || new Error('запись прервана, возможно, в телефоне кончилось место')); };
    });
  }
  function kvGet(k) { return tx('kv', 'readonly', function (s) { return s.get(k); }); }
  function kvPut(k, v) { return tx('kv', 'readwrite', function (s) { return s.put(v, k); }); }
  function kvDel(k) { return tx('kv', 'readwrite', function (s) { return s.delete(k); }); }
  function kvKeys() { return tx('kv', 'readonly', function (s) { return s.getAllKeys(); }); }
  // quiet — служебная запись (отметка о копии и т. п.): она не сбрасывает «Отменить»
  function save(quiet) {
    if (!quiet) { rev++; if (undoState) { undoState = null; $('#toast').classList.remove('on'); } }
    data.meta.saved = now();
    var copy;
    try { copy = JSON.parse(JSON.stringify(data)); } catch (e) { saveError(e); return Promise.resolve(false); }
    return tx('kv', 'readwrite', function (s) { return s.put(copy, 'data'); }).then(function () { saveError(null); return true; }, function (e) { saveError(e); return false; });
  }
  function saveError(e) {
    var b = $('#saveErr');
    if (!e) { if (b.innerHTML) b.innerHTML = ''; return; }
    var full = /quota|место/i.test(String(e && (e.name + ' ' + e.message)));
    b.innerHTML = '<div class="banner"><b>Последнее изменение не сохранилось.</b> ' + (full ? 'В телефоне кончилось место, освободите память.' : 'Причина: ' + esc(e && e.message || e) + '.') +
      ' Не закрывайте программу и нажмите «Повторить».<div class="row"><button class="small main" id="saveRetry">Повторить</button></div></div>';
    $('#saveRetry').onclick = function () { save(true).then(function (ok) { if (ok) toast('Сохранено'); }); };
  }
  function load() {
    return kvGet('data').then(function (d) {
      if (!d) { data = GL.emptyData(); data.meta.created = now(); return save(true); }
      var n;
      try { n = GL.normalizeData(d); } catch (e) {
        // записи не читаются: откладываем их в сторону, ничего не стираем
        return kvPut('broken:' + now(), d).then(function () {
          data = GL.emptyData(); data.meta.created = now();
          startNote = 'Записи в телефоне оказались повреждены и не открылись. Они отложены и не стёрты. Восстановите записи из файла копии во вкладке «Ещё».';
          return save(true);
        });
      }
      data = n.data;
      if (n.from < GL.DATA_VERSION) {              // записи прежней версии: сначала сохраняем их как были
        return kvGet('before-v3').then(function (old) { return old ? null : kvPut('before-v3', {at: now(), data: d}); }).then(function () { migrated = true; return save(true); });
      }
      if (n.problems.length) { startNote = 'Починил записи: ' + n.problems.slice(0, 3).join('; ') + (n.problems.length > 3 ? ' и ещё ' + (n.problems.length - 3) : '') + '.'; return save(true); }
    });
  }
  // --- копии внутри телефона: начало дня и перед опасными действиями
  function safeKeys() { return kvKeys().then(function (ks) { return ks.map(String).filter(function (k) { return /^safe:/.test(k); }).sort().reverse(); }); }
  function makeSafe(why, daily) {
    if (!data.items.length && !data.rooms.length) return Promise.resolve();
    var at = now(), rec = {at: at, why: why, rooms: data.rooms.length, items: data.items.length, data: JSON.parse(JSON.stringify(data))};
    return kvPut('safe:' + at + (daily ? ':d' : ':m'), rec).then(function () { return safeKeys(); }).then(function (ks) {
      var d = ks.filter(function (k) { return /:d$/.test(k); }).slice(3), m = ks.filter(function (k) { return /:m$/.test(k); }).slice(4);
      return Promise.all(d.concat(m).map(kvDel));
    }).catch(function () {});
  }
  function dailySafe() {
    return safeKeys().then(function (ks) {
      var today = ymd(new Date());
      if (!ks.some(function (k) { return /:d$/.test(k) && ymd(new Date(+k.split(':')[1])) === today; })) return makeSafe('начало дня', true);
    }).catch(function () {});
  }
  // --- фото мест и вещей: ключ — id места или вещи
  var urls = {};
  function putPhoto(id, blob) { dropUrl(id); return tx('photos', 'readwrite', function (s) { return s.put(blob, id); }); }
  function getPhoto(id) { return tx('photos', 'readonly', function (s) { return s.get(id); }).catch(function () { return null; }); }
  function dropUrl(id) { if (urls[id]) { URL.revokeObjectURL(urls[id]); delete urls[id]; } }
  function photoUrl(id) {
    if (urls[id]) return Promise.resolve(urls[id]);
    return getPhoto(id).then(function (b) { if (!b) return null; if (!urls[id]) urls[id] = URL.createObjectURL(b); return urls[id]; });
  }
  function showThumbs(box) {
    box.querySelectorAll('[data-ph]').forEach(function (el) {
      photoUrl(el.dataset.ph).then(function (u) { if (u) el.innerHTML = '<img class="thumb" src="' + u + '" alt="">'; });
    });
  }
  // фото, у которых больше нет хозяина, удаляем не сразу, а через две недели: вдруг записи вернут из копии
  function sweepPhotos() {
    if (startNote) return;
    var live = {}, seen = {}, t = now();
    data.places.concat(data.items).forEach(function (x) { if (x.photo) live[x.id] = 1; });
    try { seen = JSON.parse(ls('gl-orphans') || '{}') || {}; } catch (e) { seen = {}; }
    tx('photos', 'readonly', function (s) { return s.getAllKeys(); }).then(function (ks) {
      var next = {}, del = [];
      ks.map(String).forEach(function (k) { if (live[k]) return; next[k] = seen[k] || t; if (t - next[k] > 14 * DAY) { del.push(k); delete next[k]; } });
      ls('gl-orphans', JSON.stringify(next));
      return Promise.all(del.map(function (k) { return tx('photos', 'readwrite', function (s) { return s.delete(k); }); }));
    }).catch(function () {});
  }
  // уменьшаем снимок до 1280 px, чтобы не занимать память телефона
  var photoDone = null;
  function askPhoto(done) { photoDone = done; $('#photoFile').click(); }
  function onPhotoFile() {
    var f = this.files[0], done = photoDone; this.value = ''; photoDone = null;
    if (!f || !done) return;
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { if (b) done(b); else toast('Не получилось обработать снимок'); }, 'image/jpeg', 0.72);
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast('Этот файл не открылся как фото'); };
    img.src = url;
  }

  // ---------- данные ----------
  function room(id) { return data.rooms.find(function (r) { return r.id === id; }); }
  function place(id) { return data.places.find(function (p) { return p.id === id; }); }
  function item(id) { return data.items.find(function (i) { return i.id === id; }); }
  function placesOf(rid) { return data.places.filter(function (p) { return p.roomId === rid; }); }
  function kids(rid, parentId) { parentId = parentId || null; return data.places.filter(function (p) { return p.roomId === rid && (p.parentId || null) === parentId; }).sort(byName); }
  function subtree(pid) { return [pid].concat(GL.childrenOf(data, pid).map(function (p) { return p.id; })); }
  function itemsOf(pid) { return data.items.filter(function (i) { return i.placeId === pid; }); }
  function itemsUnder(pid) { var ids = subtree(pid); return data.items.filter(function (i) { return ids.indexOf(i.placeId) >= 0; }); }
  function itemsInRoom(rid) { var m = {}; placesOf(rid).forEach(function (p) { m[p.id] = 1; }); return data.items.filter(function (i) { return m[i.placeId]; }); }
  function same(a, b) { return GL.key(a) === GL.key(b); }
  function pathNames(pid) { var p = place(pid), out = [], g = 0; while (p && g++ < 20) { out.unshift(p.name); p = p.parentId ? place(p.parentId) : null; } return out; }
  function whereText(pid) { var p = place(pid), r = p && room(p.roomId); return r ? r.name + ' → ' + pathNames(pid).join(' › ') : '?'; }
  function whereSay(pid) { var p = place(pid), r = p && room(p.roomId); return r ? r.name + ', ' + pathNames(pid).join(', ') : 'место неизвестно'; }
  function qtyHtml(it) { return it.qty > 1 ? ' <span class="qty">×' + it.qty + '</span>' : ''; }
  function roomByName(name) { return data.rooms.find(function (x) { return same(x.name, name); }); }
  function getRoom(name) {
    var r = roomByName(name);
    if (!r) { r = {id: GL.uid(), name: GL.cap(name), note: '', created: now(), updated: now()}; data.rooms.push(r); }
    return r;
  }
  function getPlace(rid, name, parentId) {
    parentId = parentId || null;
    var p = data.places.find(function (x) { return x.roomId === rid && (x.parentId || null) === parentId && same(x.name, name); });
    if (!p) { p = {id: GL.uid(), roomId: rid, parentId: parentId, name: GL.cap(name), note: '', photo: false, created: now(), updated: now()}; data.places.push(p); }
    return p;
  }
  // цепочка мест «Шкаф › Синяя коробка». Первое название ищем и среди вложенных, если оно в помещении одно
  function getPath(rid, names) {
    var par = null, p = null;
    names.forEach(function (n, i) {
      if (i === 0 && !data.places.some(function (x) { return x.roomId === rid && !x.parentId && same(x.name, n); })) {
        var deep = data.places.filter(function (x) { return x.roomId === rid && same(x.name, n); });
        if (deep.length === 1) { p = deep[0]; par = p.id; return; }
      }
      p = getPlace(rid, n, par); par = p.id;
    });
    return p;
  }
  // новая вещь. Та же вещь в том же месте второй раз не записывается
  function addItem(pid, rawName, parsed) {
    var q = parsed ? {name: GL.cap(rawName), qty: null} : GL.parseQty(rawName);
    var ex = data.items.find(function (i) { return i.placeId === pid && same(i.name, q.name); });
    if (ex) { if (q.qty && q.qty !== ex.qty) { ex.qty = q.qty; ex.updated = now(); } return {item: ex, dup: true}; }
    var also = data.items.find(function (i) { return same(i.name, q.name); }) || null;
    var it = {id: GL.uid(), placeId: pid, name: q.name, aliases: [], note: '', qty: q.qty, photo: false, lent: null, created: now(), updated: now(), history: []};
    data.items.push(it);
    data.wanted = data.wanted.filter(function (w) { return !same(w.name, q.name); });   // нашлась — убираем из «Ищу»
    return {item: it, dup: false, also: also};
  }
  // удаление с отметкой: при объединении с копией удалённое не вернётся
  function dropItems(list) {
    var t = now(), m = {};
    list.forEach(function (i) { m[i.id] = 1; data.deleted[i.id] = t; });
    data.items = data.items.filter(function (i) { return !m[i.id]; });
  }

  // ---------- сообщение внизу и отмена последнего действия ----------
  var undoState = null, toastTimer = null;
  function snapshot() { return JSON.stringify(data); }
  // before — снимок данных до действия; действие к этому моменту уже сохранено
  function toast(text, before) {
    $('#toastText').textContent = text;
    undoState = before ? {json: before, rev: rev, at: now()} : null;
    $('#toastUndo').style.display = before ? '' : 'none';
    $('#toast').classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { $('#toast').classList.remove('on'); }, before ? 10000 : 5000);
  }
  function doUndo() {
    var u = undoState; undoState = null; $('#toast').classList.remove('on');
    if (!u || u.rev !== rev || now() - u.at > 120000) return false;
    try { data = GL.normalizeData(JSON.parse(u.json)).data; } catch (e) { return false; }
    save(); refresh(); refind();
    return true;
  }
  $('#toastUndo').onclick = function () { if (!doUndo()) toast('Отменить уже нельзя: после этого были другие изменения'); };

  // ---------- голосовой ответ ----------
  var voice = null, unlocked = false, micOff = 0, speakTimer = null;
  function pickVoice() {
    if (!window.speechSynthesis) return;
    var vs = speechSynthesis.getVoices().filter(function (v) { return /^ru/i.test(v.lang); });
    voice = vs.find(function (v) { return v.localService; }) || vs[0] || null;
  }
  if (window.speechSynthesis) { try { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; } catch (e) {} }
  // iPhone разрешает говорить только после касания: при первом касании «разблокируем» речь беззвучной фразой
  function unlockSpeech() {
    if (unlocked || !window.speechSynthesis) return;
    unlocked = true;
    try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}
  }
  document.addEventListener('touchend', unlockSpeech, {passive: true});
  document.addEventListener('click', unlockSpeech);
  function speak(text) {
    if (!window.speechSynthesis || ls('gl-speak') === '0' || !text) return;
    // сразу после микрофона iPhone говорит тихо, поэтому даём ему треть секунды переключиться
    var wait = Math.max(60, 350 - (now() - micOff));
    try { speechSynthesis.cancel(); } catch (e) {}
    clearTimeout(speakTimer);
    speakTimer = setTimeout(function () {
      try {
        var u = new SpeechSynthesisUtterance(String(text).replace(/[→›]/g, ',').replace(/[«»]/g, ''));
        u.lang = 'ru-RU'; if (voice) u.voice = voice; u.rate = 1;
        speechSynthesis.speak(u);
      } catch (e) {}
    }, wait);
  }

  // ---------- навигация ----------
  var view = 'find', curRoom = null, curPlace = null, placeFrom = 'room';
  function go(v) {
    if (walk && v !== 'add') walkStop();
    view = v;
    document.querySelectorAll('.view').forEach(function (s) { s.classList.toggle('on', s.id === 'v-' + v); });
    var tab = v === 'room' || v === 'place' || v === 'all' ? 'rooms' : v;
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.go === tab); });
    refresh(); window.scrollTo(0, 0);
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    var g = t.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
    var r = t.closest('[data-room]'); if (r) { closeSheet(); openRoom(r.dataset.room); return; }
    var p = t.closest('[data-place]'); if (p) { closeSheet(); openPlace(p.dataset.place, view === 'find' ? 'find' : 'room'); return; }
    var i = t.closest('[data-item]'); if (i && !t.closest('button')) { var it = item(i.dataset.item); if (it) editItem(it); return; }
  });
  function openRoom(id) { curRoom = id; go('room'); }
  function openPlace(id, from) { curPlace = id; placeFrom = from || 'room'; var p = place(id); if (p) curRoom = p.roomId; go('place'); }
  function refresh() {
    if (view === 'find') { renderBanner(); renderWanted(); }
    if (view === 'add') renderAdd();
    if (view === 'rooms') renderRooms();
    if (view === 'room') renderRoom();
    if (view === 'place') renderPlace();
    if (view === 'all') renderAll();
    if (view === 'more') renderMore();
  }

  // ---------- нижняя шторка ----------
  function openSheet(html, init) {
    $('#sheetBox').innerHTML = html; $('#sheet').classList.add('on'); $('#toast').classList.add('up');
    $('#sheetBox').scrollTop = 0;
    if (init) init($('#sheetBox'));
  }
  function closeSheet() {
    if (!$('#sheet').classList.contains('on')) return;
    if (L && !L.keep) stopListen();
    $('#sheet').classList.remove('on'); $('#toast').classList.remove('up'); $('#sheetBox').innerHTML = '';
  }
  $('#sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) closeSheet(); });
  function confirmSheet(text, okText, cb, hint) {
    openSheet('<h2>' + esc(text) + '</h2>' + (hint ? '<div class="hint">' + esc(hint) + '</div>' : '') +
      '<div class="row" style="margin-top:14px"><button class="bad grow" id="cfOk">' + esc(okText) + '</button><button class="grow" data-close>Отмена</button></div>',
      function () { $('#cfOk').onclick = function () { closeSheet(); cb(); }; });
  }
  function askName(title, ph, cb) {
    openSheet('<h2>' + esc(title) + '</h2><div class="row"><input class="grow" id="askIn" placeholder="' + esc(ph) + '" enterkeyhint="done"><button class="mic" id="askMic" aria-label="Сказать">🎤</button></div><div class="status" id="stAsk"></div>' +
      '<div class="row" style="margin-top:12px"><button class="main grow" id="askOk">Готово</button><button data-close>Отмена</button></div>', function () {
      var inp = $('#askIn'); setTimeout(function () { inp.focus(); }, 50);
      function ok() { var v = inp.value.trim().replace(/[.!?]+$/, ''); if (v) { closeSheet(); cb(v); } }
      $('#askOk').onclick = ok; inp.onkeydown = function (e) { if (e.key === 'Enter') ok(); };
      $('#askMic').onclick = function () { listen(inp, $('#askMic'), $('#stAsk'), 'free', ok); };
    });
  }

  // ---------- НАЙТИ ----------
  var lastQuery = '', fixMode = null, liveTimer = null, reFind = null;
  function setSay(t) { $('#answer').innerHTML = t ? '<div class="say">' + esc(t) + '</div>' : ''; }
  function say2(t) { reFind = null; setSay(t); $('#results').innerHTML = ''; speak(t); }
  function clearFind() { reFind = null; setSay(''); $('#results').innerHTML = ''; $('#heard').innerHTML = ''; fixMode = null; if (!L) $('#stFind').textContent = ''; $('#findHint').style.display = ''; }
  // после правки вещи обновить то, что показано на экране «Найти», молча
  function refind() { if (view === 'find' && reFind) reFind(); }
  // mode: 'live' — поиск по мере набора (молча, без команд и без предложения записать); 'quiet' — обычный вид, но молча
  function doFind(text, mode) {
    text = String(text || '').trim();
    if (!text) return clearFind();
    var cmd = GL.parseCommand(text, data), live = mode === 'live';
    $('#findHint').style.display = 'none';
    if (mode) {
      if (cmd.type !== 'search') { if (live && !L) $('#stFind').textContent = 'Это команда. Нажмите «Найти» на клавиатуре, и я её выполню.'; return; }
      if (!L) $('#stFind').textContent = '';
    } else {
      if (!L) $('#stFind').textContent = '';
      if (cmd.type === 'undo') return say2(doUndo() ? 'Отменил последнее действие.' : 'Отменять нечего.');
      if (cmd.type === 'move') return cmdMove(cmd);
      if (cmd.type === 'addTo') return cmdAddTo(cmd);
      if (cmd.type === 'remove') return cmdRemove(cmd);
      if (cmd.type === 'lost') return cmdLost(cmd);
      if (cmd.type === 'lend') return cmdLend(cmd);
      if (cmd.type === 'giveBack') return cmdGiveBack(cmd);
      if (cmd.type === 'list') return cmdList(cmd);
      if (cmd.type === 'lentList') return cmdLentList();
      if (cmd.type === 'add') { go('add'); $('#itemsText').value = text; parse(); return; }
    }
    lastQuery = text;
    reFind = function () { doFind(text, live ? 'live' : 'quiet'); };
    var res = GL.search(data, text), say = GL.answer(res, text), h = '';
    var newName = GL.cap(GL.keyWords(text).join(' ')), q = GL.keyWords(text);
    var wHit = data.wanted.filter(function (w) { var t = GL.keyWords(w.name); return q.length && q.every(function (x) { return t.some(function (y) { return GL.tokScore(x, y) >= 0.6; }); }); });
    if (!res.items.length && wHit.length && !live) {
      say = '«' + wHit[0].name + '» в списке «Ищу», место пока не указано.';
      setSay(say); $('#results').innerHTML = ''; renderWanted(); if (!mode) speak(say); return;
    }
    // названо место или помещение, а вещи с таким именем нет: показываем место первым
    var placeFirst = !res.sure && ((res.rooms.length && res.rooms[0].score >= 0.95) || (res.places.length && res.places[0].score >= 0.95));
    var offerBig = !live && !res.items.length && !!newName && !res.rooms.length && !res.places.length;
    if (offerBig) say = '«' + newName + '» пока нет в записях. Куда записать?';
    if (!res.items.length || placeFirst) {
      res.places.forEach(function (p) { h += '<div class="card"><ul class="list"><li class="link" data-place="' + esc(p.place.id) + '"><div class="grow"><b>' + esc(p.room.name) + ' → ' + esc(p.path.join(' › ')) + '</b></div><span class="count">' + nItems(itemsUnder(p.place.id).length) + ' ›</span></li></ul></div>'; });
      res.rooms.forEach(function (r) { h += '<div class="card"><ul class="list"><li class="link" data-room="' + esc(r.room.id) + '"><div class="grow"><b>' + esc(r.room.name) + '</b></div><span class="count">' + nItems(itemsInRoom(r.room.id).length) + ' ›</span></li></ul></div>'; });
    }
    if (res.items.length && !res.sure && !live && newName) h += '<button class="main wide" data-new="1">Записать «' + esc(newName) + '» как новую вещь</button><div class="hint">Или это одна из похожих:</div>';
    res.items.forEach(function (r) { h += itemCard(r.item); });
    if (offerBig) h += offerHtml(newName);
    else if (!live && newName && (res.sure || !res.items.length)) h += '<button class="wide" data-new="1" style="margin-top:6px">Нет нужной? Записать «' + esc(newName) + '» как новую вещь</button>';
    setSay(live ? '' : say);
    $('#results').innerHTML = h;
    showThumbs($('#results'));
    if (!mode) speak(say);
  }
  function itemCard(it) {
    var p = place(it.placeId), ph = it.photo ? it.id : (p && p.photo ? p.id : '');
    return '<div class="card res"><div class="name">' + esc(it.name) + qtyHtml(it) + '</div>' +
      '<div class="where">' + esc(whereText(it.placeId)) + '</div>' +
      (it.lent ? '<div class="badge">' + esc(GL.cap(GL.lentText(it))) + '</div>' : '') +
      (it.note ? '<div class="muted">' + esc(it.note) + '</div>' : '') +
      (ph ? '<div data-ph="' + esc(ph) + '"></div>' : '') +
      '<div class="acts"><button class="small" data-act="speak" data-id="' + esc(it.id) + '" aria-label="Сказать вслух">🔊</button>' +
      '<button class="small" data-act="its" data-id="' + esc(it.id) + '">✓ Это она</button>' +
      '<button class="small" data-act="move" data-id="' + esc(it.id) + '">Переложить</button>' +
      (it.lent ? '<button class="small" data-act="back" data-id="' + esc(it.id) + '">Вернули</button>' : '') +
      '<button class="small" data-act="edit" data-id="' + esc(it.id) + '">Изменить</button>' +
      '<button class="small" data-place="' + esc(it.placeId) + '">Открыть место</button></div></div>';
  }
  function submitFind() {
    var t = $('#q').value.trim();
    clearTimeout(liveTimer);
    if (!t) return clearFind();
    $('#q').blur();
    if (fixMode) {
      var raw = fixMode.raw; fixMode = null;
      if (GL.rawWords(raw).join(' ') !== GL.rawWords(t).join(' ')) {
        var before = snapshot(), l = GL.fixLearn(data.fixes, raw, t);
        if (l.length) { save(); toast('Запомнил: ' + l.map(function (x) { return '«' + x.from + '» → «' + x.to + '»'; }).join(', '), before); }
      }
    }
    $('#heard').innerHTML = '';
    doFind(t);
  }
  $('#q').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submitFind(); } });
  $('#q').addEventListener('search', function () { if (!$('#q').value) clearFind(); });
  $('#q').addEventListener('input', function () {
    clearTimeout(liveTimer);
    if (fixMode) return;
    liveTimer = setTimeout(function () { var t = $('#q').value.trim(); if (t.length >= 2) doFind(t, 'live'); else if (!t) clearFind(); }, 250);
  });
  // --- что услышала программа и как это поправить руками
  function onHeard(text) {
    var f = GL.fixApply(data.fixes, text);
    fixMode = null; clearTimeout(liveTimer);
    if (f.changed.length) {
      $('#q').value = f.text;
      $('#heard').innerHTML = '<div class="heard">Услышал «' + esc(text) + '», исправил на «' + esc(f.text) + '». <button class="linkbtn" id="unfix">Не исправлять</button></div>';
      $('#unfix').onclick = function () {
        f.changed.forEach(function (c) { if (c.phrase) delete data.fixes.p[c.from]; else delete data.fixes.w[c.from]; });
        save(); $('#q').value = text; showHeard(text); doFind(text);
      };
    } else showHeard(text);
    doFind(f.text);
  }
  function showHeard(raw) {
    $('#heard').innerHTML = '<div class="heard">Услышал: «' + esc(raw) + '». <button class="linkbtn" id="fixBtn">Исправить</button></div>';
    $('#fixBtn').onclick = function () {
      fixMode = {raw: raw};
      $('#heard').innerHTML = '<div class="heard">Поправьте слова в строке поиска и нажмите кнопку. Программа запомнит исправление и в следующий раз поймёт сама.<div class="row" style="margin-top:8px"><button class="small main" id="fixGo">Запомнить и найти</button><button class="small" id="fixNo">Не надо</button></div></div>';
      $('#fixGo').onclick = submitFind;
      $('#fixNo').onclick = function () { fixMode = null; showHeard(raw); };
      $('#q').value = raw; $('#q').focus();
    };
  }

  // --- вещи ещё нет: предложить, куда записать
  // подсказки: места с похожими вещами, последнее место из «Записать», недавние места
  function suggestPlaces(name) {
    var out = [], seen = {};
    function add(pid, why) { if (pid && place(pid) && !seen[pid] && out.length < 5) { seen[pid] = 1; out.push({id: pid, why: why}); } }
    var q = GL.keyWords(name);
    data.items.map(function (it) {
      var t = GL.keyWords(it.name + ' ' + (it.aliases || []).join(' ')), sc = 0;
      q.forEach(function (w) { t.forEach(function (x) { var v = GL.tokScore(w, x); if (v > sc) sc = v; }); });
      return {it: it, sc: sc};
    }).filter(function (r) { return r.sc >= 0.6; }).sort(function (a, b) { return b.sc - a.sc; }).forEach(function (r) { add(r.it.placeId, 'там «' + r.it.name + '»'); });
    add(addPlace, 'последнее место');
    data.items.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); }).slice(0, 30).forEach(function (it) { add(it.placeId, 'недавно'); });
    return out;
  }
  function offerHtml(name) {
    var sug = suggestPlaces(name);
    return '<div class="card"><label style="margin-top:0">Название</label><input id="newName" value="' + esc(name) + '">' +
      '<label>Куда записать</label>' +
      (sug.length ? '<ul class="list">' + sug.map(function (s) { return '<li class="link" data-newto="' + esc(s.id) + '"><div class="grow"><b>' + esc(whereText(s.id)) + '</b><div class="muted">' + esc(s.why) + '</div></div><span class="count">＋</span></li>'; }).join('') + '</ul>' : '') +
      '<div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="main grow" data-newsay="1">🎤 Сказать куда</button><button class="grow" data-newpick="1">Выбрать место…</button></div>' +
      '<button class="wide" data-newwant="1" style="margin-top:8px">Пока не знаю где — запомнить в «Ищу»</button></div>';
  }
  function newNameVal() { var el = $('#newName'); return el ? el.value.trim() : GL.cap(GL.keyWords(lastQuery).join(' ')); }
  function addNew(name, pid, before) {
    if (!name) return;
    before = before || snapshot();
    var r = addItem(pid, name);
    if (r.dup) return say2('«' + r.item.name + '» уже записана: ' + whereSay(pid) + '.');
    lastAdded.push(r.item.id); save();
    toast('Записал: ' + r.item.name + ' — ' + whereText(pid), before);
    say2('Записал. ' + r.item.name + ' — ' + whereSay(pid) + '.' + (r.also ? ' Такая же вещь уже есть: ' + whereSay(r.also.placeId) + '.' : ''));
  }
  // поле для ответа «куда» (в шторке, чтобы работала и диктовка с клавиатуры)
  function askWhere(name, done) {
    done = done || function (pid, before) { addNew(name, pid, before); };
    var sug = suggestPlaces(name);
    openSheet('<h2>Где лежит «' + esc(name) + '»?</h2>' +
      (sug.length ? '<div class="chips">' + sug.map(function (x) { return '<button class="chip" data-pick="' + esc(x.id) + '">' + esc(whereText(x.id)) + '</button>'; }).join('') + '</div>' : '') +
      '<div class="row"><input class="grow" id="whereIn" placeholder="Например: гараж, полка верхняя" enterkeyhint="done"><button class="mic" id="whereMic" aria-label="Сказать">🎤</button></div><div class="status" id="stWhere"></div>' +
      '<div class="row" style="margin-top:12px"><button class="main grow" id="whereOk">Готово</button><button class="grow" id="wherePick">Из списка…</button><button data-close>Отмена</button></div>', function (box) {
      var inp = $('#whereIn');
      box.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { closeSheet(); done(b.dataset.pick); }; });
      $('#wherePick').onclick = function () { closeSheet(); choosePlace('Где лежит «' + name + '»?', done); };
      function ok() { var v = inp.value.trim().replace(/[.!?]+$/, ''); if (!v) return; closeSheet(); resolvePlace(v, done); }
      $('#whereOk').onclick = ok; inp.onkeydown = function (e) { if (e.key === 'Enter') ok(); };
      $('#whereMic').onclick = function () { listen(inp, $('#whereMic'), $('#stWhere'), 'free', ok); };
      listen(inp, $('#whereMic'), $('#stWhere'), 'free', ok);
    });
  }
  $('#results').addEventListener('click', function (e) {
    var t = e.target, n;
    var to = t.closest('[data-newto]'); if (to) return addNew(newNameVal(), to.dataset.newto);
    if (t.closest('[data-newsay]')) { n = newNameVal(); if (n) askWhere(n); return; }
    if (t.closest('[data-newpick]')) { n = newNameVal(); if (n) choosePlace('Куда записать «' + n + '»?', function (pid, before) { addNew(n, pid, before); }); return; }
    if (t.closest('[data-newwant]')) { n = newNameVal(); if (n) addWanted(n); return; }
    if (t.closest('[data-new]')) { n = GL.cap(GL.keyWords(lastQuery).join(' ')); setSay('Куда записать «' + n + '»?'); $('#results').innerHTML = offerHtml(n); return; }
    var b = t.closest('[data-act]'); if (!b) return;
    var it = item(b.dataset.id); if (!it) return;
    var act = b.dataset.act;
    if (act === 'speak') speak(it.name + ' — ' + (it.lent ? GL.lentText(it, true) + '. Место: ' : '') + whereSay(it.placeId));
    if (act === 'its') {
      var before = snapshot();
      if (GL.learn(it, lastQuery)) { it.updated = now(); save(); toast('Запомнил: «' + it.aliases[it.aliases.length - 1] + '» — это «' + it.name + '»', before); }
      else toast('Хорошо, так и называется.');
    }
    if (act === 'move') choosePlace('Куда переложить «' + it.name + '»?', function (pid, before) { moveItem(it, pid, before); refind(); });
    if (act === 'back') giveBack(it);
    if (act === 'edit') editItem(it);
  });

  // --- команды из строки поиска
  function bestItem(what, cb, prefer) {
    var res = GL.search(data, what).items;
    if (prefer) { var f = res.filter(function (r) { return prefer(r.item); }); if (f.length) res = f; }
    if (!res.length) { say2('Не нашёл «' + what + '» в записях.'); return; }
    if (res.length === 1 || (res[0].sure && !res[1].sure) || res[0].score - res[1].score > 0.25) return cb(res[0].item);
    openSheet('<h2>Какую вещь?</h2><ul class="list">' + res.slice(0, 8).map(function (r) {
      return '<li class="link" data-pick="' + esc(r.item.id) + '"><div class="grow"><b>' + esc(r.item.name) + '</b><div class="muted">' + esc(whereText(r.item.placeId)) + '</div></div></li>';
    }).join('') + '</ul><button class="wide" data-close style="margin-top:12px">Отмена</button>', function (box) {
      box.querySelectorAll('[data-pick]').forEach(function (li) { li.onclick = function () { var it = item(li.dataset.pick); closeSheet(); if (it) cb(it); }; });
    });
  }
  // найти место по словам; если не уверены — спросить, можно создать новое.
  // cb(pid, before): before — снимок до создания нового места, чтобы «Отменить» убирало и его
  function resolvePlace(text, cb) {
    var ps = GL.findPlaces(data, text), top = ps[0];
    if (top && !top.roomOnly && top.score >= 0.8 && (!ps[1] || ps[1].roomOnly || top.score - ps[1].score > 0.15)) return cb(top.place.id);
    var g = GL.guessTarget(text, data), rs = GL.findRooms(data, text);
    var roomName = g.room || (room(curRoom) || {}).name || '', placeName = g.place;
    if (!g.room && rs.length && rs[0].score >= 0.9) { roomName = rs[0].room.name; placeName = ''; }   // названо только помещение
    var h = '<h2>Куда: «' + esc(text) + '»?</h2>';
    if (ps.length) h += '<div class="card"><ul class="list">' + ps.slice(0, 6).map(function (p) { return '<li class="link" data-pick="' + esc(p.place.id) + '"><div class="grow"><b>' + esc(p.room.name) + ' → ' + esc(p.path.join(' › ')) + '</b></div></li>'; }).join('') + '</ul></div>';
    h += '<h2>' + (ps.length ? 'или новое место' : 'Новое место') + '</h2><label>Помещение</label><input id="npRoom" value="' + esc(roomName) + '"><label>Место</label><input id="npPlace" value="' + esc(placeName) + '">' +
      '<div class="row" style="margin-top:12px"><button class="main grow" id="npOk">Создать и положить</button><button data-close>Отмена</button></div>';
    openSheet(h, function (box) {
      box.querySelectorAll('[data-pick]').forEach(function (li) { li.onclick = function () { closeSheet(); cb(li.dataset.pick); }; });
      $('#npOk').onclick = function () {
        var rn = $('#npRoom').value.trim(), pn = $('#npPlace').value.trim();
        if (!rn || !pn) return;
        var path = pn.split(',').map(GL.clean).filter(Boolean);
        if (!path.length) return;
        var before = snapshot(), p = getPath(getRoom(rn).id, path);
        closeSheet(); cb(p.id, before);
      };
    });
  }
  function moveItem(it, pid, before) {
    if (it.placeId === pid) { toast('«' + it.name + '» уже там'); return false; }
    before = before || snapshot();
    var from = it.placeId;
    it.placeId = pid; it.updated = now();
    it.history = (it.history || []).concat([{at: now(), from: from}]).slice(-10);
    save(); toast('«' + it.name + '» теперь: ' + whereText(pid), before);
    return true;
  }
  function cmdMove(cmd) {
    bestItem(cmd.what, function (it) {
      resolvePlace(cmd.to, function (pid, before) {
        if (moveItem(it, pid, before)) say2('Переложил. ' + it.name + ' — ' + whereSay(pid) + '.');
        else say2(it.name + ' уже там: ' + whereSay(pid) + '.');
      });
    });
  }
  function cmdAddTo(cmd) {
    if (!cmd.items.length) return say2('Не понял, что положить.');
    resolvePlace(cmd.to, function (pid, before) {
      before = before || snapshot();
      var added = [], dup = [];
      cmd.items.forEach(function (n) { var r = addItem(pid, n); if (r.dup) dup.push(r.item.name); else { added.push(r.item.name); lastAdded.push(r.item.id); } });
      save();
      if (!added.length) return say2('Уже записано: ' + dup.join(', ') + ' — ' + whereSay(pid) + '.');
      toast('Записал в ' + whereText(pid), before);
      say2('Записал: ' + added.join(', ') + ' — ' + whereSay(pid) + '.' + (dup.length ? ' Уже было: ' + dup.join(', ') + '.' : ''));
    });
  }
  function removeItem(it) { var before = snapshot(); dropItems([it]); save(); toast('Удалено «' + it.name + '»', before); }
  function cmdRemove(cmd) {
    bestItem(cmd.what, function (it) {
      confirmSheet('Удалить «' + it.name + '» (' + whereText(it.placeId) + ')?', 'Удалить', function () { removeItem(it); say2('Удалил «' + it.name + '».'); });
    });
  }
  function loseItem(it) {
    var before = snapshot();
    dropItems([it]);
    if (!data.wanted.some(function (w) { return same(w.name, it.name); })) data.wanted.push({id: GL.uid(), name: it.name, created: now()});
    save(); toast('«' + it.name + '» теперь в списке «Ищу»', before);
  }
  function cmdLost(cmd) {
    bestItem(cmd.what, function (it) {
      confirmSheet('«' + it.name + '» потерялась?', 'Да, записать в «Ищу»', function () { loseItem(it); say2('Убрал «' + it.name + '» с места и записал в «Ищу». Когда найдётся, нажмите «Нашёл».'); renderWanted(); },
        'Сейчас записано: ' + whereText(it.placeId) + '. Вещь уйдёт с этого места в список «Ищу».');
    });
  }
  function cmdLend(cmd) {
    bestItem(cmd.what, function (it) {
      var before = snapshot(), to = GL.cap(cmd.to || '');
      it.lent = {to: to, at: now()}; it.updated = now();
      save(); toast('«' + it.name + '» отмечена как отданная', before);
      say2('Записал: ' + it.name + ' — отдано' + (to ? ': ' + to : '') + '. Когда вернут, скажите «вернули ' + it.name.toLowerCase() + '».');
      renderWanted();
    });
  }
  function giveBack(it) {
    if (!it.lent) return say2('«' + it.name + '» и так на месте: ' + whereSay(it.placeId) + '.');
    var before = snapshot();
    it.lent = null; it.updated = now();
    save(); toast('«' + it.name + '» снова на месте', before);
    say2('Отметил: ' + it.name + ' снова на месте — ' + whereSay(it.placeId) + '.');
    renderWanted();
  }
  function cmdGiveBack(cmd) { bestItem(cmd.what, giveBack, function (it) { return !!it.lent; }); }
  function itemLi(it, withWhere) {
    return '<li class="link" data-item="' + esc(it.id) + '"><div class="grow">' + esc(it.name) + qtyHtml(it) +
      (it.lent ? ' <span class="badge">' + esc(GL.lentText(it)) + '</span>' : '') +
      (withWhere ? '<div class="muted">' + esc(whereText(it.placeId)) + '</div>' : '') +
      (it.note ? '<div class="muted">' + esc(it.note) + '</div>' : '') + '</div><span class="count">›</span></li>';
  }
  // «что лежит в гараже», «покажи верхнюю полку»
  function cmdList(cmd, silent) {
    var ps = GL.findPlaces(data, cmd.where).filter(function (p) { return !p.roomOnly; }), rs = GL.findRooms(data, cmd.where);
    var p = ps[0] && ps[0].score >= 0.75 ? ps[0] : null, r = rs[0] && rs[0].score >= 0.75 ? rs[0] : null, its, title, open;
    if (p && (!r || p.score >= r.score)) { its = itemsUnder(p.place.id); title = whereSay(p.place.id); open = '<button class="wide" data-place="' + esc(p.place.id) + '">Открыть место</button>'; }
    else if (r) { its = itemsInRoom(r.room.id); title = r.room.name; open = '<button class="wide" data-room="' + esc(r.room.id) + '">Открыть помещение</button>'; }
    else return say2('Не знаю места «' + cmd.where + '». Все места есть во вкладке «Помещения».');
    its.sort(byName);
    var say = !its.length ? title + ': пока ничего не записано.' : title + ': ' + nItems(its.length) + '. ' + (its.length <= 8 ? its.map(function (i) { return i.name; }).join(', ') + '.' : 'Список на экране.');
    reFind = function () { cmdList(cmd, true); };
    setSay(say);
    $('#results').innerHTML = (its.length ? '<div class="card"><ul class="list">' + its.map(function (i) { return itemLi(i, true); }).join('') + '</ul></div>' : '') + open;
    if (!silent) speak(say);
  }
  function cmdLentList(silent) {
    var its = data.items.filter(function (i) { return i.lent; }).sort(function (a, b) { return a.lent.at - b.lent.at; });
    var say = its.length ? 'Отдано: ' + its.slice(0, 6).map(function (i) { return i.name + (i.lent.to ? ' — ' + i.lent.to : ''); }).join('; ') + (its.length > 6 ? ' и ещё ' + (its.length - 6) : '') + '.' : 'Сейчас ничего не отдано.';
    reFind = function () { cmdLentList(true); };
    setSay(say);
    $('#results').innerHTML = its.map(itemCard).join('');
    showThumbs($('#results')); if (!silent) speak(say);
  }

  // --- «Ищу»: вещь записана, а место пока неизвестно. И «Отдано»: вещь у кого-то
  function addWanted(name) {
    var before = snapshot();
    if (!data.wanted.some(function (w) { return same(w.name, name); })) data.wanted.push({id: GL.uid(), name: GL.cap(name), created: now()});
    save(); toast('«' + GL.cap(name) + '» в списке «Ищу»', before);
    say2('Запомнил «' + GL.cap(name) + '» в списке «Ищу». Когда найдёте, нажмите «Нашёл» и скажите где.'); renderWanted();
  }
  function foundWanted(w) {
    askWhere(w.name, function (pid, before) {
      before = before || snapshot();
      var r = addItem(pid, w.name, true);                // сама убирает из «Ищу»
      data.wanted = data.wanted.filter(function (x) { return x.id !== w.id; });
      if (!r.dup) lastAdded.push(r.item.id);
      save(); toast('Записал: ' + w.name + ' — ' + whereText(pid), before);
      say2('Записал. ' + w.name + ' — ' + whereSay(pid) + '.'); renderWanted();
    });
  }
  function renderWanted() {
    var ws = data.wanted, lent = data.items.filter(function (i) { return i.lent; }), h = '';
    if (ws.length) h += '<h2>Ищу</h2><div class="card"><ul class="list">' + ws.map(function (w) {
      return '<li><div class="grow"><b>' + esc(w.name) + '</b><div class="muted">с ' + esc(dateText(w.created)) + ', место не указано</div></div><button class="small main" data-found="' + esc(w.id) + '">Нашёл</button><button class="small bad" data-unwant="' + esc(w.id) + '" aria-label="Убрать">✕</button></li>';
    }).join('') + '</ul></div>';
    if (lent.length) h += '<h2>Отдано</h2><div class="card"><ul class="list">' + lent.map(function (i) {
      return '<li><div class="grow" data-item="' + esc(i.id) + '"><b>' + esc(i.name) + '</b><div class="muted">' + esc(GL.lentText(i).replace(/^отдано:? ?/, '') || 'кому, не записано') + '</div></div><button class="small main" data-back="' + esc(i.id) + '">Вернули</button></li>';
    }).join('') + '</ul></div>';
    $('#wanted').innerHTML = h;
  }
  $('#wanted').addEventListener('click', function (e) {
    var f = e.target.closest('[data-found]'), u = e.target.closest('[data-unwant]'), bk = e.target.closest('[data-back]');
    if (bk) { var it = item(bk.dataset.back); if (it) giveBack(it); return; }
    if (!f && !u) return;
    var id = f ? f.dataset.found : u.dataset.unwant, w = data.wanted.find(function (x) { return x.id === id; });
    if (!w) return;
    if (f) return foundWanted(w);
    var before = snapshot(); data.wanted = data.wanted.filter(function (x) { return x !== w; }); save(); renderWanted(); toast('Убрано из «Ищу»', before);
  });

  // --- справка: кнопка «❓» на каждом экране
  var HELP = {
    find: ['Напишите или скажите, что ищете. Можно часть слова и с ошибкой.', 'Показано похожее, и это ваша вещь: нажмите «Это она», программа запомнит новое название.', 'Команды тоже здесь: «переложил дрель в гараж на полку», «отдал дрель соседу», «что лежит в гараже».', 'Команду с клавиатуры выполняет кнопка поиска на самой клавиатуре.', 'Голос услышал не то: нажмите «Исправить» под строкой поиска.'],
    add: ['Выберите помещение, потом место в нём.', 'Перечислите вещи через запятую. «Три банки краски» запишет количество 3.', 'Нажмите «Дальше», проверьте список и сохраните.', '«Диктовать подряд»: удобно, когда разбираете много полок сразу.', 'Ошиблись: кнопка «Отменить» внизу возвращает последнее действие.'],
    rooms: ['Нажмите на помещение, чтобы увидеть его места и вещи.', 'Новое помещение впишите в поле внизу и нажмите «Добавить».', '«Все вещи списком» показывает всё сразу, список можно напечатать.'],
    room: ['Здесь места этого помещения: шкафы, полки, коробки. Нажмите на место, чтобы увидеть вещи.', '«Изменить» вверху переименует или удалит помещение.', 'Новое место впишите в поле внизу.'],
    place: ['Нажмите на вещь, чтобы изменить название, количество или место.', '«Фото места» помогает узнать нужную коробку.', '«Записать сюда» открывает запись вещей сразу в это место.', 'Внутри места можно сделать другое: шкаф, в нём коробка.'],
    all: ['Начните писать название, и в списке останутся только подходящие вещи.', 'Нажмите на вещь, чтобы изменить её.', '«Печать» выводит весь список на бумагу.'],
    more: ['«Сохранить копию» делает файл со всеми записями и фото. Положите его в «Файлы» или отправьте себе.', '«Восстановить из копии» спросит, объединить записи или заменить.', '«Вернуть прежнее состояние» поможет, если удалили лишнее.', 'Для подвала без связи скачайте модель речи заранее, пока есть интернет.', '«Исправления услышанного»: впишите слово, которое голос всё время путает.']
  };
  $('#helpBtn').onclick = function () {
    var h1 = $('#v-' + view + ' h1');
    openSheet('<h2 style="margin-top:0">❓ ' + esc(h1 ? h1.textContent : 'Подсказка') + '</h2><ul class="helpl">' + HELP[view].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><button class="main wide" data-close>Понятно</button>');
  };

  // --- предупреждения на первом экране
  var isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent || ''), standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  function renderBanner() {
    var h = '', last = data.meta.lastBackup || 0;
    if (startNote) h += '<div class="banner">' + esc(startNote) + '<div class="row"><button class="small" id="noteOk">Понятно</button></div></div>';
    if (isIOS && !standalone && now() - (+ls('gl-safari') || 0) > 7 * DAY)
      h += '<div class="banner">Программа открыта в Safari, а не значком с экрана «Домой». У значка свои записи, отсюда они не видны, а записи в Safari телефон может стереть через неделю без посещений. Нажмите «Поделиться» → «На экран Домой» и пользуйтесь значком.<div class="row"><button class="small" id="safOk">Понятно</button></div></div>';
    if (data.items.length >= 5 && now() - last > 30 * DAY && (last || now() - (data.meta.created || 0) > 2 * DAY) && now() - (data.meta.backupSnooze || 0) > 3 * DAY)
      h += '<div class="banner">' + (last ? 'Последняя копия была ' + esc(dateText(last)) + '.' : 'Копия данных ещё ни разу не сохранялась.') + ' Если с телефоном что-то случится, записи пропадут.<div class="row"><button class="small main" id="bkNow">Сохранить копию</button><button class="small" id="bkLater">Позже</button></div></div>';
    if (!data.items.length && !data.rooms.length && !ls('gl-intro'))
      h += '<div class="card" id="intro"><b>С чего начать</b><ol><li>Во вкладке «Записать» добавьте помещение и место, например «Гараж», «полка».</li><li>Надиктуйте или впишите, что там лежит.</li><li>Ищите здесь: «где отвёртка».</li></ol><div class="hint">Подсказка по любому экрану: кнопка ❓ вверху.</div><button class="small main" id="introOk">Понятно</button></div>';
    $('#banners').innerHTML = h;
    if ($('#introOk')) $('#introOk').onclick = function () { ls('gl-intro', '1'); renderBanner(); };
    if ($('#noteOk')) $('#noteOk').onclick = function () { startNote = ''; renderBanner(); };
    if ($('#safOk')) $('#safOk').onclick = function () { ls('gl-safari', String(now())); renderBanner(); };
    if ($('#bkNow')) { $('#bkNow').onclick = exportData; $('#bkLater').onclick = function () { data.meta.backupSnooze = now(); save(true); renderBanner(); }; }
  }

  // ---------- ЗАПИСАТЬ ----------
  var addRoom = ls('gl-room') || null, addPlace = ls('gl-place') || null, lastAdded = [], pending = null;
  function setAdd(r, p) { addRoom = r || null; addPlace = p || null; ls('gl-room', r || ''); ls('gl-place', p || ''); renderAdd(); }
  function renderAdd() {
    if (addRoom && !room(addRoom)) addRoom = null;
    if (addPlace && (!place(addPlace) || place(addPlace).roomId !== addRoom)) addPlace = null;
    $('#roomChips').innerHTML = data.rooms.slice().sort(byName).map(function (r) { return '<button class="chip' + (r.id === addRoom ? ' sel' : '') + '" data-ar="' + esc(r.id) + '">' + esc(r.name) + '</button>'; }).join('') + '<button class="chip" data-ar="new">＋ новое</button>';
    var h = '';
    if (!addRoom) h = '<span class="muted">Сначала выберите помещение</span>';
    else {
      // ряд мест помещения, а под ним — что внутри выбранного: «Шкаф» → «Синяя коробка»
      var line = [], p = place(addPlace), g = 0;
      while (p && g++ < 20) { line.unshift(p); p = p.parentId ? place(p.parentId) : null; }
      var rows = [null].concat(line.map(function (x) { return x.id; }));
      rows.forEach(function (parent, i) {
        var list = kids(addRoom, parent), sel = line[i] ? line[i].id : null;
        if (parent && !list.length && parent !== addPlace) return;
        if (parent) h += '<div class="sub">Внутри «' + esc(place(parent).name) + '»</div>';
        h += '<div class="chips">' + list.map(function (x) { return '<button class="chip' + (x.id === sel ? ' sel' : '') + '" data-ap="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') +
          '<button class="chip" data-ap="new" data-par="' + esc(parent || '') + '">＋ ' + (parent ? 'место внутри' : 'новое') + '</button></div>';
      });
    }
    $('#placeChips').innerHTML = h;
    renderRecent();
  }
  function renderRecent() {
    var rec = lastAdded.map(item).filter(Boolean);
    $('#recent').innerHTML = rec.length ? '<h2>Только что записано</h2><div class="card"><ul class="list">' + rec.slice(-8).reverse().map(function (it) { return itemLi(it, true); }).join('') + '</ul></div>' : '';
  }
  $('#roomChips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ar]'); if (!b) return;
    if (b.dataset.ar === 'new') return askName('Как называется помещение?', 'Гараж, кладовка, гардеробная…', function (n) { var r = getRoom(n); save(); setAdd(r.id, null); });
    setAdd(b.dataset.ar, null);
  });
  $('#placeChips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ap]'); if (!b) return;
    if (b.dataset.ap === 'new') {
      var par = b.dataset.par || null;
      return askName(par ? 'Что внутри «' + place(par).name + '»?' : 'Где именно в помещении?', par ? 'Синяя коробка, верхняя полка, ящик…' : 'Шкаф слева, верхняя полка, синяя коробка…', function (n) { var p = getPlace(addRoom, n, par); save(); setAdd(addRoom, p.id); });
    }
    setAdd(addRoom, b.dataset.ap === addPlace ? (place(addPlace).parentId || null) : b.dataset.ap);   // повторное нажатие снимает выбор
  });
  function parse() {
    var t = $('#itemsText').value.trim();
    if (!t) { $('#stAdd').textContent = 'Напишите или надиктуйте, что здесь лежит.'; return; }
    var cr = room(addRoom), cp = place(addPlace), bad = '';
    pending = GL.parseAdd(t).map(function (b) {
      var rn = b.room || (cr && cr.name) || null;
      var path = b.path || (cp && cr && (!b.room || same(b.room, cr.name)) ? pathNames(cp.id) : null);
      if (b.headOnly) {
        // «Гараж: молоток» — одно слово перед двоеточием может быть помещением, а не местом
        var head = b.path[0], ctx = b.room ? roomByName(b.room) : cr, kr = roomByName(head);
        var here = ctx && data.places.some(function (p) { return p.roomId === ctx.id && same(p.name, head); });
        if (kr && !here) { rn = kr.name; path = cp && cp.roomId === kr.id ? pathNames(cp.id) : null; }
      }
      if (!rn) bad = 'Выберите помещение и место выше или скажите их в начале: «Гараж, стеллаж: …»';
      else if (!path) bad = 'Для помещения «' + rn + '» назовите и место: «' + rn + ', полка: …»';
      return {room: rn, path: path, items: b.items.map(function (n) { return GL.parseQty(n); })};
    });
    if (!pending.length) bad = 'Не нашёл названий вещей. Перечислите их через запятую.';
    if (bad) { pending = null; $('#stAdd').textContent = bad; renderPreview(); return; }
    $('#stAdd').textContent = '';
    renderPreview(true);
  }
  function renderPreview(scroll) {
    if (!pending) { $('#preview').innerHTML = ''; return; }
    var h = '<h2>Проверьте</h2>';
    pending.forEach(function (b, bi) {
      h += '<div class="card"><b>' + esc(b.room) + ' → ' + esc(b.path.join(' › ')) + '</b><ul class="list prev">' + b.items.map(function (x, i) {
        return '<li><input class="grow" data-b="' + bi + '" data-i="' + i + '" value="' + esc(x.name) + '" aria-label="Название"><input class="qtyin" type="number" inputmode="numeric" min="1" data-qb="' + bi + '" data-qi="' + i + '" value="' + (x.qty || '') + '" placeholder="шт" aria-label="Количество"><button class="small bad" data-del="' + bi + ':' + i + '" aria-label="Убрать">✕</button></li>';
      }).join('') + '</ul>' + (b.items.length === 1 && GL.rawWords(b.items[0].name).length >= 3 ? '<button class="small" data-split="' + bi + '">Каждое слово — отдельная вещь</button>' : '') + '</div>';
    });
    h += '<button class="main wide" id="saveItems">Сохранить</button>';
    $('#preview').innerHTML = h;
    if (scroll && $('#preview').scrollIntoView) $('#preview').scrollIntoView({behavior: 'smooth', block: 'start'});
  }
  $('#parseBtn').onclick = parse;
  $('#preview').addEventListener('input', function (e) {
    var el = e.target;
    if (el.dataset.b != null) pending[+el.dataset.b].items[+el.dataset.i].name = el.value;
    if (el.dataset.qb != null) pending[+el.dataset.qb].items[+el.dataset.qi].qty = +el.value > 1 ? Math.round(+el.value) : null;
  });
  $('#preview').addEventListener('click', function (e) {
    var d = e.target.closest('[data-del]'), s = e.target.closest('[data-split]');
    if (d) { var x = d.dataset.del.split(':'); pending[+x[0]].items.splice(+x[1], 1); pending = pending.filter(function (b) { return b.items.length; }); if (!pending.length) pending = null; renderPreview(); }
    if (s) { var b = pending[+s.dataset.split]; b.items = GL.rawWords(b.items[0].name).map(function (w) { return {name: GL.cap(w), qty: null}; }); renderPreview(); }
    if (e.target.id === 'saveItems') savePending();
  });
  function savePending() {
    var before = snapshot(), n = 0, dup = 0, lastP = null;
    pending.forEach(function (b) {
      var p = getPath(getRoom(b.room).id, b.path); lastP = p;
      b.items.forEach(function (x) {
        var name = x.name.trim(); if (!name) return;
        var r = addItem(p.id, name, true);
        if (x.qty > 1 && r.item.qty !== x.qty) { r.item.qty = x.qty; r.item.updated = now(); }
        if (r.dup) dup++; else { lastAdded.push(r.item.id); n++; }
      });
    });
    save();
    pending = null; $('#itemsText').value = ''; renderPreview();
    if (lastP) setAdd(lastP.roomId, lastP.id); else renderAdd();
    window.scrollTo(0, 0);
    toast('Записано: ' + nItems(n) + (dup ? '. Уже было записано: ' + dup : ''), before);
  }

  // --- «Диктовать подряд»: идёте по помещению и говорите, программа записывает сразу
  var walk = null;
  function walkStart() {
    walk = {room: addRoom, place: addPlace, batches: []};
    pending = null; renderPreview();
    $('#addForm').style.display = 'none'; $('#walk').style.display = ''; $('#walkLog').innerHTML = ''; $('#walkGo').style.display = 'none';
    walkShow(); walkListen();
  }
  function walkStop() {
    if (!walk) return;
    var w = walk; walk = null;
    stopListen();
    $('#walk').style.display = 'none'; $('#addForm').style.display = '';
    setAdd(room(w.room) ? w.room : null, place(w.place) ? w.place : null);
  }
  function walkShow() {
    var r = room(walk.room), p = place(walk.place);
    $('#walkWhere').textContent = r ? r.name + (p ? ' → ' + pathNames(p.id).join(' › ') : ' → место не названо') : 'Скажите: «помещение гараж»';
  }
  function walkLog(text, bad) {
    var li = document.createElement('li'); li.textContent = text; if (bad) li.className = 'bad';
    $('#walkLog').insertBefore(li, $('#walkLog').firstChild);
  }
  function walkFeed(text, byVoice) {
    if (!walk) return;
    text = String(text || '').replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '');
    if (!text) return;
    if (byVoice) text = GL.fixApply(data.fixes, text).text;
    var m, low = GL.norm(text), p;
    if (/^(готово|стоп|хватит|конец|закончить|закончили|закончил|все|досить|кінець)$/.test(low)) return walkStop();
    if (/^(отмена|отмени|отменить|удали последнее|убери последнее|скасуй|скасувати)$/.test(low)) {
      var b = walk.batches.pop();
      if (!b) return walkLog('Отменять нечего.', true);
      data.items = data.items.filter(function (i) { return b.ids.indexOf(i.id) < 0; });
      save(); renderRecent(); return walkLog('Убрал: ' + b.names.join(', '));
    }
    if ((m = text.match(/^(?:помещение|комната|приміщення|кімната)\s+(.+)$/i))) {
      var r = getRoom(GL.clean(m[1])); walk.room = r.id; walk.place = null; save(); walkShow();
      return walkLog('Помещение: ' + r.name + '. Теперь скажите «место …».');
    }
    if ((m = text.match(/^(?:место|місце)\s+(.+)$/i))) {
      if (!room(walk.room)) return walkLog('Сначала скажите «помещение …».', true);
      var names = m[1].split(',').map(GL.clean).filter(Boolean);
      if (!names.length) return;
      p = getPath(walk.room, names); walk.place = p.id; save(); walkShow();
      return walkLog('Место: ' + pathNames(p.id).join(' › '));
    }
    if ((m = text.match(/^(?:внутри|всередині)\s+(.+)$/i))) {
      if (!place(walk.place)) return walkLog('Сначала скажите «место …».', true);
      p = getPlace(walk.room, GL.clean(m[1]), walk.place); walk.place = p.id; save(); walkShow();
      return walkLog('Место: ' + pathNames(p.id).join(' › '));
    }
    if (/^(выше|назад|наверх|вище)$/.test(low)) {
      p = place(walk.place);
      if (!p || !p.parentId) return walkLog('Выше некуда: назовите другое место.', true);
      walk.place = p.parentId; walkShow();
      return walkLog('Место: ' + pathNames(p.parentId).join(' › '));
    }
    if (!place(walk.place)) return walkLog('Не записал «' + text + '»: сначала скажите «помещение …» и «место …».', true);
    var added = [], ids = [], dup = [];
    GL.splitItems(text).forEach(function (n) { var r2 = addItem(walk.place, n); if (r2.dup) dup.push(r2.item.name); else { added.push(r2.item.name + (r2.item.qty > 1 ? ' ×' + r2.item.qty : '')); ids.push(r2.item.id); lastAdded.push(r2.item.id); } });
    if (added.length) { save(); walk.batches.push({ids: ids, names: added}); walkLog('＋ ' + added.join(', ')); renderRecent(); }
    if (dup.length) walkLog('Уже записано здесь: ' + dup.join(', '), true);
  }
  function walkListen() {
    stopListen();
    $('#walkGo').style.display = 'none';
    var l = {btn: null, st: $('#stWalk'), mode: 'free', keep: true, got: '', onText: function (t) { walkFeed(t, true); },
      onFail: function () { if (walk) $('#walkGo').style.display = ''; }};
    L = l; startEngine(l);
  }
  $('#walkBtn').onclick = walkStart;
  $('#walkStop').onclick = walkStop;
  $('#walkGo').onclick = walkListen;
  function walkSend() { var v = $('#walkIn').value; $('#walkIn').value = ''; walkFeed(v, false); }
  $('#walkSend').onclick = walkSend;
  $('#walkIn').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); walkSend(); } };

  // ---------- ПОМЕЩЕНИЯ ----------
  function renderRooms() {
    var rs = data.rooms.slice().sort(byName), lent = data.items.filter(function (i) { return i.lent; }).length;
    $('#roomList').innerHTML = rs.length ? rs.map(function (r) {
      return '<li class="link" data-room="' + esc(r.id) + '"><div class="grow"><b>' + esc(r.name) + '</b><div class="muted">' + nPlaces(placesOf(r.id).length) + (r.note ? ' · ' + esc(r.note) : '') + '</div></div><span class="count">' + nItems(itemsInRoom(r.id).length) + ' ›</span></li>';
    }).join('') : '<li class="muted">Пока пусто. Добавьте помещение здесь или во вкладке «Записать».</li>';
    $('#roomExtra').innerHTML = data.items.length ? '<div class="card"><ul class="list"><li class="link" data-go="all"><div class="grow"><b>Все вещи списком</b></div><span class="count">' + nItems(data.items.length) + ' ›</span></li>' +
      (lent ? '<li class="link" id="lentLink"><div class="grow"><b>Отдано</b></div><span class="count">' + nItems(lent) + ' ›</span></li>' : '') + '</ul></div>' : '';
    if ($('#lentLink')) $('#lentLink').onclick = function () { go('find'); $('#findHint').style.display = 'none'; cmdLentList(true); };
  }
  function addRoomFromInput() { var n = $('#newRoom').value.trim(); if (!n) return; var r = getRoom(n); save(); $('#newRoom').value = ''; openRoom(r.id); }
  $('#newRoomBtn').onclick = addRoomFromInput;
  $('#newRoom').onkeydown = function (e) { if (e.key === 'Enter') addRoomFromInput(); };

  function subLi(s) { return '<li class="link" data-place="' + esc(s.id) + '"><div class="grow">› ' + esc(s.name) + (s.photo ? ' 📷' : '') + '</div><span class="count">' + nItems(itemsUnder(s.id).length) + ' ›</span></li>'; }
  function renderRoom() {
    var r = room(curRoom); if (!r) return go('rooms');
    $('#roomTitle').textContent = r.name;
    $('#roomNote').textContent = r.note || '';
    var ps = kids(r.id, null);
    $('#roomPlaces').innerHTML = ps.length ? ps.map(function (p) {
      var its = itemsOf(p.id).sort(byName), sub = kids(r.id, p.id);
      return '<div class="card"><div class="row link" data-place="' + esc(p.id) + '"><b class="grow" style="font-size:19px">' + esc(p.name) + (p.photo ? ' 📷' : '') + '</b><span class="count">' + nItems(itemsUnder(p.id).length) + ' ›</span></div>' +
        (its.length ? '<div class="names">' + its.map(function (i) { return esc(i.name) + (i.qty > 1 ? ' ×' + i.qty : ''); }).join(', ') + '</div>' : '') +
        (sub.length ? '<ul class="list sublist">' + sub.map(subLi).join('') + '</ul>' : '') + '</div>';
    }).join('') : '<div class="card muted">Мест пока нет. Добавьте ниже: шкаф, полка, коробка.</div>';
  }
  function addPlaceFromInput() { var n = $('#newPlace').value.trim(); if (!n || !room(curRoom)) return; getPlace(curRoom, n, null); save(); $('#newPlace').value = ''; renderRoom(); }
  $('#newPlaceBtn').onclick = addPlaceFromInput;
  $('#newPlace').onkeydown = function (e) { if (e.key === 'Enter') addPlaceFromInput(); };
  $('#roomEdit').onclick = function () {
    var r = room(curRoom); if (!r) return;
    openSheet('<h2>Помещение</h2><label>Название</label><input id="erName" value="' + esc(r.name) + '"><label>Заметка</label><input id="erNote" value="' + esc(r.note || '') + '">' +
      '<div class="row" style="margin-top:14px"><button class="main grow" id="erOk">Сохранить</button><button data-close>Отмена</button></div><button class="bad wide" id="erDel" style="margin-top:18px">Удалить помещение со всеми вещами</button>', function () {
      $('#erOk').onclick = function () {
        var n = $('#erName').value.trim() || r.name, note = $('#erNote').value.trim(), twin = data.rooms.find(function (x) { return x !== r && same(x.name, n); });
        function apply() {
          var before = snapshot();
          if (twin) {
            // помещение с таким названием уже есть: переносим места в него, одноимённые места сливаем
            kids(r.id, null).forEach(function (p) {
              var t = data.places.find(function (x) { return x.roomId === twin.id && !x.parentId && same(x.name, p.name); });
              if (!t) return;
              data.items.forEach(function (i) { if (i.placeId === p.id) { i.placeId = t.id; i.updated = now(); } });
              data.places.forEach(function (x) { if (x.parentId === p.id) x.parentId = t.id; });
              data.places = data.places.filter(function (x) { return x !== p; });
            });
            data.places.forEach(function (x) { if (x.roomId === r.id) x.roomId = twin.id; });
            data.rooms = data.rooms.filter(function (x) { return x !== r; });
            curRoom = twin.id;
          } else { r.name = n; r.note = note; r.updated = now(); }
          save(); closeSheet(); toast(twin ? 'Объединено с помещением «' + twin.name + '»' : 'Сохранено', before); renderRoom();
        }
        if (twin) { closeSheet(); confirmSheet('Помещение «' + twin.name + '» уже есть. Объединить?', 'Объединить', apply, 'Все места и вещи отсюда перейдут в него.'); } else apply();
      };
      $('#erDel').onclick = function () {
        var its = itemsInRoom(r.id);
        confirmSheet('Удалить «' + r.name + '» и ' + nItems(its.length) + ' в нём?', 'Удалить', function () {
          var before = snapshot();
          dropItems(its);
          data.places = data.places.filter(function (p) { return p.roomId !== r.id; });
          data.rooms = data.rooms.filter(function (x) { return x !== r; });
          save(); toast('Помещение «' + r.name + '» удалено', before); go('rooms');
        });
      };
    });
  };

  function renderPlace() {
    var p = place(curPlace); if (!p) return go('rooms');
    var r = room(p.roomId), par = p.parentId ? place(p.parentId) : null;
    $('#placeBack').textContent = placeFrom === 'find' ? '‹ Найти' : '‹ ' + (par ? par.name : r.name);
    $('#placeTitle').textContent = p.name;
    $('#placeNote').textContent = [r.name].concat(pathNames(p.id).slice(0, -1)).join(' › ') + (p.note ? ' · ' + p.note : '');
    $('#placePhoto').innerHTML = '';
    if (p.photo) photoUrl(p.id).then(function (u) {
      if (!u) { p.photo = false; save(true); return; }      // снимка в телефоне уже нет
      if (curPlace === p.id) $('#placePhoto').innerHTML = '<img class="thumb" style="max-height:340px" src="' + u + '" alt="">';
    });
    var sub = kids(p.roomId, p.id);
    $('#placeKids').innerHTML = sub.length ? '<div class="sub">Внутри</div><div class="card"><ul class="list">' + sub.map(subLi).join('') + '</ul></div>' : '';
    var its = itemsOf(p.id).sort(byName);
    $('#placeItems').innerHTML = its.length ? its.map(function (i) { return itemLi(i, false); }).join('') : '<li class="muted">Здесь пока ничего не записано.</li>';
  }
  $('#placeBack').onclick = function () { var p = place(curPlace); if (placeFrom === 'find') go('find'); else if (p && p.parentId) openPlace(p.parentId, 'room'); else openRoom(curRoom); };
  $('#addHereBtn').onclick = function () { var p = place(curPlace); if (!p) return; setAdd(p.roomId, p.id); go('add'); $('#itemsText').focus(); };
  function addKidFromInput() { var n = $('#newKid').value.trim(), p = place(curPlace); if (!n || !p) return; getPlace(p.roomId, n, p.id); save(); $('#newKid').value = ''; renderPlace(); }
  $('#newKidBtn').onclick = addKidFromInput;
  $('#newKid').onkeydown = function (e) { if (e.key === 'Enter') addKidFromInput(); };
  $('#photoBtn').onclick = function () { var p = place(curPlace); if (!p) return; askPhoto(function (b) { putPhoto(p.id, b).then(function () { p.photo = true; p.updated = now(); save(); renderPlace(); }, function () { toast('Фото не сохранилось: мало места в телефоне'); }); }); };
  $('#photoFile').onchange = onPhotoFile;
  $('#placeEdit').onclick = function () {
    var p = place(curPlace); if (!p) return;
    var own = subtree(p.id);
    function parents(rid, sel) {
      return '<option value="">— прямо в помещении —</option>' + placesOf(rid).filter(function (x) { return own.indexOf(x.id) < 0; }).map(function (x) { return {id: x.id, t: pathNames(x.id).join(' › ')}; })
        .sort(function (a, b) { return a.t.localeCompare(b.t, 'ru'); }).map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === sel ? ' selected' : '') + '>' + esc(x.t) + '</option>'; }).join('');
    }
    openSheet('<h2>Место</h2><label>Название</label><input id="epName" value="' + esc(p.name) + '"><label>Заметка</label><input id="epNote" value="' + esc(p.note || '') + '" placeholder="Например: ключ от шкафа на гвозде">' +
      '<label>Помещение</label><select id="epRoom">' + data.rooms.slice().sort(byName).map(function (r) { return '<option value="' + esc(r.id) + '"' + (r.id === p.roomId ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('') + '</select>' +
      '<label>Внутри какого места</label><select id="epParent">' + parents(p.roomId, p.parentId) + '</select>' +
      '<div class="row" style="margin-top:14px"><button class="main grow" id="epOk">Сохранить</button><button data-close>Отмена</button></div>' +
      (p.photo ? '<button class="wide" id="epPhotoDel" style="margin-top:12px">Убрать фото</button>' : '') +
      '<button class="bad wide" id="epDel" style="margin-top:12px">Удалить место со всеми вещами</button>', function () {
      $('#epRoom').onchange = function () { $('#epParent').innerHTML = parents(this.value, null); };
      $('#epOk').onclick = function () {
        var n = $('#epName').value.trim() || p.name, note = $('#epNote').value.trim(), rid = $('#epRoom').value, par = $('#epParent').value || null;
        var twin = data.places.find(function (x) { return x !== p && own.indexOf(x.id) < 0 && x.roomId === rid && (x.parentId || null) === par && same(x.name, n); });
        function apply() {
          var before = snapshot(), copy = null;
          own.forEach(function (id) { var x = place(id); if (x) x.roomId = rid; });
          if (twin) {
            data.items.forEach(function (i) { if (i.placeId === p.id) { i.placeId = twin.id; i.updated = now(); } });
            data.places.forEach(function (x) { if (x.parentId === p.id) x.parentId = twin.id; });
            if (p.photo && !twin.photo) { twin.photo = true; copy = getPhoto(p.id).then(function (b) { return b ? putPhoto(twin.id, b) : null; }); }
            data.places = data.places.filter(function (x) { return x !== p; });
            curPlace = twin.id;
          } else { p.name = n; p.note = note; p.parentId = par; p.updated = now(); }
          curRoom = rid;
          save(); closeSheet(); toast(twin ? 'Объединено с местом «' + twin.name + '»' : 'Сохранено', before);
          if (copy) copy.then(renderPlace, renderPlace); else renderPlace();     // сначала переносим снимок, потом показываем
        }
        if (twin) { closeSheet(); confirmSheet('Место «' + twin.name + '» там уже есть. Объединить?', 'Объединить', apply, 'Вещи отсюда перейдут в существующее место.'); } else apply();
      };
      if (p.photo) $('#epPhotoDel').onclick = function () { var before = snapshot(); p.photo = false; p.updated = now(); save(); closeSheet(); toast('Фото убрано', before); renderPlace(); };
      $('#epDel').onclick = function () {
        var its = itemsUnder(p.id);
        confirmSheet('Удалить «' + p.name + '» и ' + nItems(its.length) + '?', 'Удалить', function () {
          var before = snapshot(), parent = p.parentId;
          dropItems(its);
          data.places = data.places.filter(function (x) { return own.indexOf(x.id) < 0; });
          save(); toast('Место «' + p.name + '» удалено', before);
          if (parent && place(parent)) openPlace(parent, 'room'); else openRoom(p.roomId);
        }, own.length > 1 ? 'Вместе с ним удалятся и места внутри: ' + (own.length - 1) + '.' : '');
      };
    });
  };

  // --- все вещи одним списком (и для печати)
  var allMore = false;
  function renderAll() {
    var nq = GL.norm($('#allQ').value);
    var rows = data.items.filter(function (i) { return !nq || GL.norm(i.name + ' ' + (i.aliases || []).join(' ') + ' ' + (i.note || '')).indexOf(nq) >= 0; })
      .map(function (i) { return {it: i, g: whereText(i.placeId)}; }).sort(function (a, b) { return a.g.localeCompare(b.g, 'ru') || byName(a.it, b.it); });
    var total = rows.length, h = '', g = null;
    if (!allMore) rows = rows.slice(0, 300);
    rows.forEach(function (x) {
      if (x.g !== g) { if (g !== null) h += '</ul></div>'; g = x.g; h += '<h2 class="grp">' + esc(g) + '</h2><div class="card"><ul class="list">'; }
      h += itemLi(x.it, false);
    });
    if (g !== null) h += '</ul></div>';
    if (total > rows.length) h += '<button class="wide" id="allMoreBtn">Показать все: ' + nItems(total) + '</button>';
    $('#allList').innerHTML = h || '<div class="card muted">' + (nq ? 'Ничего не подходит.' : 'Пока ничего не записано.') + '</div>';
    if ($('#allMoreBtn')) $('#allMoreBtn').onclick = function () { allMore = true; renderAll(); };
  }
  $('#allQ').addEventListener('input', renderAll);
  $('#printBtn').onclick = function () { allMore = true; renderAll(); setTimeout(function () { try { window.print(); } catch (e) { toast('Печать здесь недоступна. Сохраните таблицу во вкладке «Ещё».'); } }, 100); };

  // --- карточка вещи
  function editItem(it) {
    var hist = (it.history || []).slice().reverse().filter(function (h) { return h.from !== it.placeId && place(h.from); }).slice(0, 2);
    openSheet('<h2>Вещь</h2><label>Название</label><input id="eiName" value="' + esc(it.name) + '">' +
      '<div class="row top"><div style="width:96px"><label>Сколько</label><input id="eiQty" type="number" inputmode="numeric" min="1" value="' + (it.qty || '') + '" placeholder="1"></div>' +
      '<div class="grow"><label>Отдано кому (пусто — на месте)</label><input id="eiLent" value="' + esc(it.lent ? it.lent.to || 'да' : '') + '" placeholder="Например: соседу Пете"></div></div>' +
      '<label>Другие названия через запятую, по ним тоже найдётся</label><input id="eiAl" value="' + esc((it.aliases || []).join(', ')) + '">' +
      '<label>Заметка</label><input id="eiNote" value="' + esc(it.note || '') + '" placeholder="Например: в чехле">' +
      '<div class="muted" style="margin-top:10px">Сейчас: ' + esc(whereText(it.placeId)) + (it.updated > 1 ? ', изменено ' + esc(dateText(it.updated)) : '') + '</div>' +
      hist.map(function (h) { return '<div class="muted">Раньше: ' + esc(whereText(h.from)) + ' (до ' + esc(dateText(h.at)) + '). <button class="linkbtn" data-ret="' + esc(h.from) + '">Вернуть туда</button></div>'; }).join('') +
      '<div id="eiThumb"' + (it.photo ? ' data-ph="' + esc(it.id) + '"' : '') + '></div>' +
      '<div class="row" style="margin-top:14px"><button class="main grow" id="eiOk">Сохранить</button><button data-close>Отмена</button></div>' +
      '<div class="row wrap" style="margin-top:12px"><button class="grow" id="eiMove">Переложить</button><button class="grow" id="eiPh">📷 ' + (it.photo ? 'Другое фото' : 'Фото вещи') + '</button>' + (it.photo ? '<button class="grow" id="eiPhDel">Убрать фото</button>' : '') + '</div>' +
      '<div class="row" style="margin-top:8px"><button class="grow" id="eiLost">Потерялась</button><button class="bad grow" id="eiDel">Удалить</button></div>', function (box) {
      showThumbs(box);
      function done() { closeSheet(); refresh(); refind(); }
      $('#eiOk').onclick = function () {
        var before = snapshot(), n = $('#eiName').value.trim(), q = Math.round(+$('#eiQty').value), to = $('#eiLent').value.trim();
        if (n) it.name = n;
        it.qty = q > 1 ? q : null;
        it.lent = to ? {to: /^да$/i.test(to) ? '' : to, at: it.lent ? it.lent.at : now()} : null;
        it.aliases = $('#eiAl').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        it.note = $('#eiNote').value.trim(); it.updated = now();
        save(); toast('Сохранено', before); done();
      };
      box.querySelectorAll('[data-ret]').forEach(function (b) { b.onclick = function () { moveItem(it, b.dataset.ret); done(); }; });
      $('#eiMove').onclick = function () { closeSheet(); choosePlace('Куда переложить «' + it.name + '»?', function (pid, before) { moveItem(it, pid, before); refresh(); refind(); }); };
      $('#eiPh').onclick = function () {
        askPhoto(function (b) {
          putPhoto(it.id, b).then(function () {
            it.photo = true; it.updated = now(); save();
            // показываем снимок прямо в открытой карточке, не сбрасывая то, что человек уже набрал в полях
            photoUrl(it.id).then(function (u) { var el = $('#eiThumb'); if (u && el) el.innerHTML = '<img class="thumb" src="' + u + '" alt="">'; });
            refind();
          }, function () { toast('Фото не сохранилось: мало места в телефоне'); });
        });
      };
      if (it.photo) $('#eiPhDel').onclick = function () { var before = snapshot(); it.photo = false; it.updated = now(); save(); toast('Фото убрано', before); done(); };
      $('#eiLost').onclick = function () { loseItem(it); done(); };
      $('#eiDel').onclick = function () { removeItem(it); done(); };
    });
  }
  // выбор места из списка: помещение → место, или новое
  function choosePlace(title, cb) {
    var h = '<h2>' + esc(title) + '</h2>';
    data.rooms.slice().sort(byName).forEach(function (r) {
      var ps = placesOf(r.id).map(function (p) { return {id: p.id, t: pathNames(p.id).join(' › ')}; }).sort(function (a, b) { return a.t.localeCompare(b.t, 'ru'); });
      if (!ps.length) return;
      h += '<label>' + esc(r.name) + '</label><div class="chips">' + ps.map(function (p) { return '<button class="chip" data-pick="' + esc(p.id) + '">' + esc(p.t) + '</button>'; }).join('') + '</div>';
    });
    h += '<h2>' + (data.places.length ? 'или новое' : 'Новое место') + '</h2><label>Помещение</label><input id="npRoom" value="' + esc((room(curRoom) || {}).name || '') + '"><label>Место (вложенное — через запятую: шкаф, синяя коробка)</label><input id="npPlace">' +
      '<div class="row" style="margin-top:12px"><button class="main grow" id="npOk">Создать</button><button data-close>Отмена</button></div>';
    openSheet(h, function (box) {
      box.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { closeSheet(); cb(b.dataset.pick); }; });
      $('#npOk').onclick = function () {
        var rn = $('#npRoom').value.trim(), pn = $('#npPlace').value.split(',').map(GL.clean).filter(Boolean);
        if (!rn || !pn.length) return;
        var before = snapshot(), p = getPath(getRoom(rn).id, pn);
        closeSheet(); cb(p.id, before);
      };
    });
  }

  // ---------- ЕЩЁ: копии ----------
  function blobToData(b) { return new Promise(function (ok, bad) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = function () { bad(r.error); }; r.readAsDataURL(b); }); }
  function dataToBlob(d) {
    var c = d.indexOf(','), head = d.slice(0, c), bin = atob(d.slice(c + 1)), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], {type: (/^data:([^;,]+)/.exec(head) || [])[1] || 'image/jpeg'});
  }
  function readText(f) { return new Promise(function (ok, bad) { var r = new FileReader(); r.onload = function () { ok(String(r.result)); }; r.onerror = function () { bad(r.error); }; r.readAsText(f); }); }
  function fileSheet(title) { openSheet('<h2>' + esc(title) + '</h2><div class="status" id="exSt">Готовлю файл…</div><div id="exBox"></div><button class="wide" data-close style="margin-top:12px">Закрыть</button>'); }
  // файл отдаём по отдельному нажатию: iPhone открывает «Поделиться» только в ответ на касание
  function offerFile(file, info, onSaved) {
    var st = $('#exSt'), box = $('#exBox'), canShare = false;
    if (!st) return;
    try { canShare = !!(navigator.canShare && navigator.canShare({files: [file]})); } catch (e) {}
    st.textContent = 'Файл готов: ' + info + ', ' + sizeText(file.size) + '.';
    box.innerHTML = '<button class="main wide" id="exGo">' + (canShare ? 'Сохранить или отправить файл' : 'Скачать файл') + '</button>' +
      '<div class="hint">' + (canShare ? 'Выберите «Сохранить в Файлы» или отправьте себе в мессенджер или на почту.' : 'Файл попадёт в загрузки.') + '</div>';
    function saved() { if (onSaved) onSaved(); closeSheet(); toast('Готово, файл сохранён'); }
    function download() {
      var a = document.createElement('a'), u = URL.createObjectURL(file);
      a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
      st.textContent = 'Файл скачан или открыт. Проверьте, что он действительно сохранился.';
      box.innerHTML = '<div class="row"><button class="main grow" id="exYes">Да, файл сохранён</button><button class="grow" id="exNo">Не получилось</button></div>';
      $('#exYes').onclick = saved;
      $('#exNo').onclick = function () { offerFile(file, info, onSaved); $('#exSt').textContent = 'Копия не отмечена как сохранённая. Попробуйте ещё раз.'; };
    }
    $('#exGo').onclick = function () {
      if (!canShare) return download();
      navigator.share({files: [file], title: file.name}).then(saved, function (e) {
        if (e && e.name === 'AbortError') st.textContent = 'Сохранение отменено, файл не сохранён.'; else download();
      });
    };
  }
  function exportData() {
    fileSheet('Копия данных');
    var ids = data.places.concat(data.items).filter(function (x) { return x.photo; }).map(function (x) { return x.id; }), photos = {};
    Promise.all(ids.map(function (id) { return getPhoto(id).then(function (b) { return b ? blobToData(b).then(function (d) { photos[id] = d; }) : null; }); })).then(function () {
      var d = new Date(), json = JSON.stringify({app: 'gde-lezhit', version: 3, exported: d.toISOString(), data: data, photos: photos});
      offerFile(new File([json], 'gde-lezhit-' + ymd(d) + '.json', {type: 'application/json'}), nItems(data.items.length) + ', фото: ' + Object.keys(photos).length,
        function () { data.meta.lastBackup = now(); save(true); refresh(); });
    }).catch(function (e) { if ($('#exSt')) $('#exSt').textContent = 'Не получилось подготовить копию: ' + (e && e.message || e); });
  }
  function exportCsv() {
    fileSheet('Таблица вещей');
    offerFile(new File([GL.toCSV(data)], 'gde-lezhit-' + ymd(new Date()) + '.csv', {type: 'text/csv'}), nItems(data.items.length) + ', открывается в Numbers и Excel', null);
  }
  $('#exportBtn').onclick = exportData;
  $('#csvBtn').onclick = exportCsv;
  $('#importBtn').onclick = function () { $('#importFile').click(); };
  $('#importFile').onchange = function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    readText(f).then(function (t) {
      var j, n;
      try { j = JSON.parse(t); } catch (e) { return toast('Это не файл копии: его не удалось прочитать'); }
      if (!j || j.app !== 'gde-lezhit' || !j.data) return toast('Это не файл копии «Где лежит»');
      try { n = GL.normalizeData(j.data); } catch (e) { return toast('Файл копии повреждён: ' + e.message); }
      var d = n.data, has = data.items.length || data.rooms.length;
      openSheet('<h2>Копия' + (j.exported && !isNaN(new Date(j.exported)) ? ' от ' + esc(dateText(j.exported)) : '') + '</h2>' +
        '<div>В файле: ' + d.rooms.length + ' помещ., ' + nPlaces(d.places.length) + ', ' + nItems(d.items.length) + '.' + (has ? ' Сейчас в телефоне: ' + data.rooms.length + ' помещ., ' + nItems(data.items.length) + '.' : '') + '</div>' +
        (n.problems.length ? '<div class="hint">В файле были повреждённые записи (' + n.problems.length + '), они исправлены.</div>' : '') +
        (has ? '<button class="main wide" id="imMerge" style="margin-top:12px">Объединить с тем, что в телефоне</button><div class="hint">Ничего не удаляется. Новое из файла добавится, из двух версий одной вещи останется более свежая.</div>' +
          '<button class="bad wide" id="imRepl">Заменить всё содержимым файла</button><div class="hint">Текущие записи будут убраны. Перед этим программа сохранит их в телефоне: «Ещё» → «Вернуть прежнее состояние».</div>'
          : '<button class="main wide" id="imRepl" style="margin-top:12px">Восстановить</button>') +
        '<button class="wide" data-close>Отмена</button>', function () {
        if ($('#imMerge')) $('#imMerge').onclick = function () { closeSheet(); doImport(n, j, true); };
        $('#imRepl').onclick = function () { closeSheet(); doImport(n, j, false); };
      });
    }, function () { toast('Файл не прочитался'); });
  };
  function doImport(n, j, merge) {
    var photos = j.photos && typeof j.photos === 'object' ? j.photos : {}, st = null, map = null;
    makeSafe('перед восстановлением из файла').then(function () {
      if (merge) { var m = GL.mergeData(data, n.data); st = m.stats; map = m.placeMap; }
      else { data = n.data; if (!data.meta.created) data.meta.created = now(); lastAdded = []; }
      var jobs = Object.keys(photos).map(function (k) {
        var target = merge ? (map[k] || (item(k) ? k : null)) : k, owner = target && (place(target) || item(target));
        if (!owner || !owner.photo || typeof photos[k] !== 'string' || !/^data:image\//.test(photos[k])) return null;
        return getPhoto(target).then(function (ex) { if (ex && merge) return null; return putPhoto(target, dataToBlob(photos[k])); }).catch(function () {});
      });
      return Promise.all(jobs);
    }).then(function () { return save(); }).then(function (ok) {
      if (!ok) return;
      toast(merge ? 'Объединено. Добавлено: ' + nItems(st.items) + ', обновлено: ' + st.updated + ', помещений: ' + st.rooms : 'Восстановлено из копии: ' + nItems(data.items.length));
      go('rooms');
    });
  }
  // копии внутри телефона: начало дня и состояние перед восстановлением
  $('#safeBtn').onclick = function () {
    Promise.all([safeKeys().then(function (ks) { return Promise.all(ks.map(kvGet)); }), kvGet('before-v3')]).then(function (r) {
      var recs = r[0].filter(Boolean);
      if (r[1] && r[1].data) { try { var o = GL.normalizeData(r[1].data).data; recs.push({at: r[1].at, why: 'перед обновлением до версии 3', rooms: o.rooms.length, items: o.items.length, data: r[1].data}); } catch (e) {} }
      openSheet('<h2>Вернуть прежнее состояние</h2>' + (recs.length ? '<div class="hint">Программа сама сохраняет записи в начале дня и перед восстановлением из файла. Выберите, к какому моменту вернуться.</div><ul class="list">' + recs.map(function (x, i) {
        return '<li class="link" data-safe="' + i + '"><div class="grow"><b>' + esc(timeText(x.at)) + '</b><div class="muted">' + esc(x.why) + ' · ' + nItems(x.items) + '</div></div><span class="count">›</span></li>';
      }).join('') + '</ul>' : '<div class="muted">Сохранённых состояний пока нет. Они появятся завтра или после восстановления из файла.</div>') +
        '<button class="wide" data-close style="margin-top:12px">Закрыть</button>', function (box) {
        box.querySelectorAll('[data-safe]').forEach(function (li) {
          li.onclick = function () {
            var x = recs[+li.dataset.safe];
            confirmSheet('Вернуть записи к состоянию на ' + timeText(x.at) + '?', 'Вернуть', function () {
              var n;
              try { n = GL.normalizeData(JSON.parse(JSON.stringify(x.data))); } catch (e) { return toast('Это состояние не читается'); }
              makeSafe('перед возвратом к прежнему состоянию').then(function () { data = n.data; lastAdded = []; return save(); }).then(function (ok) { if (ok) { toast('Записи возвращены: ' + nItems(data.items.length)); go('rooms'); } });
            }, 'Нынешние записи тоже сохранятся в этом списке, так что вернуться можно.');
          };
        });
      });
    }).catch(function () { toast('Не получилось прочитать сохранённые состояния'); });
  };
  // исправления услышанного: список и добавление руками
  function renderFixes() {
    var rows = [];
    Object.keys(data.fixes.w).forEach(function (k) { rows.push({t: 'w', k: k, to: data.fixes.w[k]}); });
    Object.keys(data.fixes.p).forEach(function (k) { rows.push({t: 'p', k: k, to: data.fixes.p[k]}); });
    $('#fixList').innerHTML = rows.length ? '<ul class="list">' + rows.map(function (r, i) { return '<li><div class="grow">«' + esc(r.k) + '» → «' + esc(r.to) + '»</div><button class="small bad" data-fixdel="' + i + '" aria-label="Убрать">✕</button></li>'; }).join('') + '</ul>'
      : '<div class="muted">Пока нет. Когда программа услышит слово не так, нажмите «Исправить» под строкой поиска.</div>';
    $('#fixList').querySelectorAll('[data-fixdel]').forEach(function (b) {
      b.onclick = function () { var r = rows[+b.dataset.fixdel], before = snapshot(); delete data.fixes[r.t][r.k]; save(); toast('Исправление убрано', before); renderFixes(); };
    });
  }
  $('#fixAdd').onclick = function () {
    var a = $('#fixFrom').value.trim(), b = $('#fixTo').value.trim();
    if (!a || !b) return;
    var before = snapshot();
    if (!GL.fixLearn(data.fixes, a, b).length) return toast('Эти слова одинаковые');
    save(); $('#fixFrom').value = ''; $('#fixTo').value = ''; toast('Запомнил исправление', before); renderFixes();
  };
  function renderMore() {
    var l = data.meta.lastBackup;
    $('#backupInfo').textContent = l ? 'Последняя копия в файл: ' + timeText(l) + '.' : 'Копия в файл ещё не сохранялась.';
    $('#speakOn').checked = ls('gl-speak') !== '0';
    $('#engine').value = ls('gl-engine') || 'auto';
    $('#lang').value = ls('gl-lang') || 'ru-RU';
    if (modelReady() && !$('#stModel').textContent) $('#stModel').textContent = 'Модель речи уже в телефоне.';
    renderFixes();
    $('#stats').textContent = data.rooms.length + ' помещ. · ' + nPlaces(data.places.length) + ' · ' + nItems(data.items.length) + ' · версия ' + VERSION;
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) { if (e && e.usage) $('#usage').textContent = 'Программа занимает в телефоне около ' + sizeText(e.usage) + ' (вместе с моделью речи, если она скачана).'; }).catch(function () {});
  }
  $('#speakOn').onchange = function () { ls('gl-speak', this.checked ? '1' : '0'); };
  $('#engine').onchange = function () { ls('gl-engine', this.value); };
  $('#lang').onchange = function () { ls('gl-lang', this.value); };

  // ---------- голос: распознавание ----------
  // 1) распознавание iPhone (webkitSpeechRecognition), 2) без интернета — модель Vosk (общая с «Обмером»).
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var canVosk = /^https?:/.test(location.protocol) && !!(window.AudioContext || window.webkitAudioContext) && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  var MODEL_URL = new URL('../model/vosk-model-small-ru.tar.gz', location.href).href;
  var vModel = null, vModelP = null, L = null;   // L — текущее прослушивание
  function modelReady() { return ls('gl-model') === '1'; }
  function tidy(t) { return String(t || '').replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function loadScript(src) { return new Promise(function (ok, bad) { if (window.Vosk) return ok(); var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { bad(new Error('нет файла')); }; document.head.appendChild(s); }); }
  function getModel(st) {
    if (vModel) return Promise.resolve(vModel);
    if (!vModelP) {
      if (st && !modelReady()) st.textContent = 'Загружаю модель речи (первый раз около 45 МБ)…';
      vModelP = loadScript('../vendor/vosk.js').then(function () { return Vosk.createModel(MODEL_URL); }).then(function (m) { vModel = m; ls('gl-model', '1'); return m; }, function (e) { vModelP = null; throw e; });
    }
    return vModelP;
  }
  // слова, которые есть в записях, — для поиска модель угадывает их точнее
  function grammar() {
    var set = {};
    var txt = data.items.map(function (i) { return i.name + ' ' + (i.aliases || []).join(' '); }).concat(data.rooms.map(function (r) { return r.name; }), data.places.map(function (p) { return p.name; }), data.wanted.map(function (w) { return w.name; })).join(' ') +
      ' где мой моя мои мое лежит лежат найди покажи что есть в во на под за из у и переложил переложила положил положила убрал убрала выбросил выбросила удали отдал отдала вернул вернула вернули забрал потерял потеряла отмена отдано' +
      ' один одна два две три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать двадцать тридцать сорок пятьдесят сто';
    GL.rawWords(txt).forEach(function (w) { if (/^[а-яіїєґ]+$/.test(w)) set[w] = 1; });
    return JSON.stringify(Object.keys(set).concat(['[unk]']));
  }
  function stopVosk(l) {
    try { if (l.node) { l.node.onaudioprocess = null; l.node.disconnect(); } } catch (e) {}
    try { if (l.src) l.src.disconnect(); } catch (e) {}
    try { if (l.vr) l.vr.remove(); } catch (e) {}
    if (l.stream) l.stream.getTracks().forEach(function (t) { t.stop(); });
    try { if (l.ctx) l.ctx.close(); } catch (e) {}
    l.node = l.src = l.vr = l.stream = l.ctx = null;
  }
  function stopListen() {
    if (!L) return;
    var l = L; L = null; micOff = now();
    clearTimeout(l.timer); clearTimeout(l.watch); clearTimeout(l.again);
    if (l.rec) { var rec = l.rec; l.rec = null; rec.onresult = rec.onerror = rec.onend = null; try { rec.abort(); } catch (e) {} }
    stopVosk(l);
    if (l.btn) { l.btn.classList.remove('on'); l.btn.textContent = '🎤'; }
    if (l.st && /^(Слушаю|Нет связи|Связь слабая|Загружаю)/.test(l.st.textContent)) l.st.textContent = '';
  }
  function fail(l, msg) { if (L === l) stopListen(); l.st.textContent = msg; if (l.onFail) l.onFail(); }
  function finish(text) {
    var l = L; if (!l) return;
    text = tidy(text);
    stopListen();
    if (!text) { l.st.textContent = 'Ничего не услышал. Попробуйте ещё раз или диктуйте с клавиатуры.'; return; }
    l.st.textContent = '';
    l.onText(text);
  }
  // mode: 'search' (по словарю записей), 'free' (любые слова), 'append' (дописать к списку вещей)
  function listen(input, btn, st, mode, done) {
    if (L) {
      var mine = L.btn === btn, cur = L;
      if (mine) {                                  // повторное нажатие — «я закончил»
        if (cur.rec) { try { cur.rec.stop(); } catch (e) { finish(cur.got); } return; }
        return cur.vr ? voskDone(cur, cur.got) : stopListen();
      }
      stopListen();
    }
    var l = {input: input, btn: btn, st: st, mode: mode, got: ''};
    l.onText = function (text) {
      if (mode === 'search') { input.value = text; if (done) done(text); return; }
      var f = GL.fixApply(data.fixes, text);
      if (f.changed.length) { text = f.text; st.textContent = 'Исправил: ' + f.changed.map(function (c) { return c.from + ' → ' + c.to; }).join(', '); }
      input.value = mode === 'append' && input.value.trim() ? input.value.trim().replace(/[,.]?$/, ', ') + text : text;
      if (done) done(input.value);
    };
    L = l;
    btn.classList.add('on'); btn.textContent = '■';
    startEngine(l);
  }
  function startEngine(l) {
    if (window.speechSynthesis) { try { speechSynthesis.cancel(); } catch (e) {} }
    var eng = ls('gl-engine') || 'auto', off = eng === 'offline' || !SR || navigator.onLine === false;
    if (off && canVosk && (eng === 'offline' || !SR || modelReady())) return vosk(l);
    if (!SR) return fail(l, 'Здесь голос в программе недоступен. Нажмите 🎤 на клавиатуре iPhone.');
    online(l);
  }
  function online(l) {
    var rec;
    try { rec = new SR(); } catch (e) { return fail(l, 'Голос не запустился. Диктуйте с клавиатуры.'); }
    l.rec = rec; l.sent = false; l.got = '';
    rec.lang = ls('gl-lang') || 'ru-RU'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    l.st.textContent = 'Слушаю…';
    function toVosk(msg) {
      clearTimeout(l.watch);
      l.rec = null; rec.onresult = rec.onerror = rec.onend = null; try { rec.abort(); } catch (e) {}
      l.st.textContent = msg; vosk(l);
    }
    rec.onresult = function (ev) {
      if (L !== l) return;
      var fin = '', part = '';
      for (var i = 0; i < ev.results.length; i++) { if (ev.results[i].isFinal) fin += ev.results[i][0].transcript + ' '; else part += ev.results[i][0].transcript + ' '; }
      l.got = (fin + part).trim(); l.heard = true; clearTimeout(l.watch);
      l.st.textContent = 'Слушаю… ' + l.got;
      if (fin.trim() && !part) { if (l.keep) { l.sent = true; l.onText(tidy(fin)); } else finish(fin); }
    };
    rec.onerror = function (ev) {
      if (L !== l) return;
      var er = ev.error;
      if (er === 'aborted' || (er === 'no-speech' && l.keep)) return;             // тишина в режиме «подряд»: просто слушаем дальше
      if ((er === 'network' || er === 'service-not-allowed' || er === 'language-not-supported') && canVosk && !l.viaVosk) return toVosk('Нет связи, перехожу на распознавание без интернета…');
      fail(l, er === 'not-allowed' ? 'Нет доступа к микрофону. Разрешите его в настройках или диктуйте с клавиатуры.' : er === 'no-speech' ? 'Ничего не услышал.' : 'Голос не сработал (' + er + '). Диктуйте с клавиатуры: кнопка 🎤 на ней.');
    };
    rec.onend = function () {
      if (L !== l || l.rec !== rec) return;
      clearTimeout(l.watch);
      if (!l.keep) return finish(l.got);
      if (!l.sent && l.got) l.onText(tidy(l.got));
      l.rec = null;
      l.again = setTimeout(function () { if (L === l && !l.rec && !l.vr) online(l); }, 200);       // следующая фраза
    };
    try { rec.start(); } catch (e) { return fail(l, l.keep ? 'Голос остановился. Нажмите «Продолжить».' : 'Голос не запустился. Диктуйте с клавиатуры.'); }
    // слабая связь: распознавание iPhone молчит. Если модель речи уже в телефоне — переходим на неё
    if (!l.keep && canVosk && modelReady()) l.watch = setTimeout(function () { if (L === l && l.rec === rec && !l.heard) toVosk('Связь слабая, слушаю без интернета. Повторите, пожалуйста…'); }, 6000);
  }
  function vosk(l) {
    var AC = window.AudioContext || window.webkitAudioContext, ctx;
    l.viaVosk = true;
    try { ctx = new AC({sampleRate: 16000}); } catch (e) { try { ctx = new AC(); } catch (e2) { return fail(l, 'Звук здесь недоступен. Диктуйте с клавиатуры.'); } }
    if (ctx.resume) { try { ctx.resume(); } catch (e) {} }
    l.ctx = ctx; l.pcm = []; l.pcmLen = 0;
    var pS = navigator.mediaDevices.getUserMedia({video: false, audio: {echoCancellation: true, noiseSuppression: true, channelCount: 1}});
    Promise.all([pS, getModel(l.st)]).then(function (r) {
      if (L !== l) { r[0].getTracks().forEach(function (t) { t.stop(); }); try { ctx.close(); } catch (e) {} return; }
      l.stream = r[0]; l.model = r[1];
      l.byWords = l.mode === 'search' && data.items.length > 0;       // поиск: сначала по словам из записей
      l.vr = l.byWords ? new r[1].KaldiRecognizer(ctx.sampleRate, grammar()) : new r[1].KaldiRecognizer(ctx.sampleRate);
      l.vr.on('result', function (m) {
        var t = m.result && m.result.text; if (!t || L !== l) return;
        if (l.keep) { t = tidy(t); if (t) l.onText(t); return; }
        l.got = t; voskDone(l, t);
      });
      l.vr.on('partialresult', function (m) { var t = m.result && m.result.partial; if (t && L === l) { if (!l.keep) l.got = t; l.st.textContent = 'Слушаю… ' + t.replace(/\[unk\]/g, '…'); } });
      l.src = ctx.createMediaStreamSource(l.stream);
      l.node = ctx.createScriptProcessor(4096, 1, 1);
      l.node.onaudioprocess = function (e) {
        if (L !== l || !l.vr) return;
        // запоминаем звук: если прозвучит слово, которого нет в записях, распознаем его вторым проходом
        if (l.byWords && l.pcmLen < 16 * ctx.sampleRate) { var c = new Float32Array(e.inputBuffer.getChannelData(0)); l.pcm.push(c); l.pcmLen += c.length; }
        try { l.vr.acceptWaveform(e.inputBuffer); } catch (er) {}
      };
      l.src.connect(l.node); l.node.connect(ctx.destination);
      l.st.textContent = l.keep ? 'Слушаю без интернета…' : 'Слушаю (без интернета)… Нажмите ■, когда закончите.';
      if (!l.keep) l.timer = setTimeout(function () { if (L === l) voskDone(l, l.got); }, 15000);
    }).catch(function (e) {
      if (L !== l) return;
      var denied = /Permission|NotAllowed/i.test(String(e && (e.name || e.message)));
      if (!denied) ls('gl-model', '0');          // модели в телефоне нет (например, iPhone очистил память): больше на неё не переключаемся
      fail(l, denied ? 'Нет доступа к микрофону.' : 'Модель речи не загрузилась (нужен интернет один раз). Пока диктуйте с клавиатуры: кнопка 🎤 на ней.');
    });
  }
  // конец фразы без интернета. В поиске модель слушает только слова из записей; незнакомое слово она
  // слышит как [unk]. Тогда тот же звук распознаём ещё раз без словаря, чтобы предложить записать новую вещь.
  function voskDone(l, text) {
    if (L !== l) return;
    var known = tidy(text);
    if (!l.byWords || l.second || !l.pcm || !l.pcm.length || (known && !/\[unk\]/.test(text || ''))) return finish(known);
    l.second = true;
    clearTimeout(l.timer);
    var pcm = l.pcm, rate = l.ctx.sampleRate, vr2 = null, acc = '', flushed = false, ended = false, settle = null;
    try { l.node.onaudioprocess = null; l.node.disconnect(); l.src.disconnect(); } catch (e) {}
    if (l.stream) l.stream.getTracks().forEach(function (t) { t.stop(); });
    l.st.textContent = 'Слушаю… разбираю незнакомое слово';
    function end() {
      if (ended) return; ended = true;
      clearTimeout(limit); clearTimeout(settle);
      try { if (vr2) vr2.remove(); } catch (e) {}
      if (L === l) finish(tidy(acc) || known);
    }
    var limit = setTimeout(end, 8000);
    try {
      vr2 = new l.model.KaldiRecognizer(rate);
      vr2.on('result', function (m) {
        var t = m.result && m.result.text; if (t) acc += ' ' + t;
        if (flushed) { clearTimeout(settle); settle = setTimeout(end, 400); }
      });
      pcm.forEach(function (c) { vr2.acceptWaveformFloat(c, rate); });
      vr2.retrieveFinalResult(); flushed = true;
    } catch (e) { end(); }
  }
  $('#micFind').onclick = function () { listen($('#q'), $('#micFind'), $('#stFind'), 'search', onHeard); };
  $('#micAdd').onclick = function () { listen($('#itemsText'), $('#micAdd'), $('#stAdd'), 'append', null); };
  $('#modelBtn').onclick = function () {
    if (!canVosk) { $('#stModel').textContent = 'Здесь не поддерживается.'; return; }
    $('#stModel').textContent = 'Скачиваю…';
    getModel(null).then(function () { $('#stModel').textContent = 'Готово: модель речи в телефоне, кнопка 🎤 будет работать без интернета.'; },
      function () { $('#stModel').textContent = 'Не удалось скачать. Проверьте интернет и попробуйте ещё раз.'; });
  };

  // ---------- запуск ----------
  // обновление: новая версия скачивается целиком в фоне, а включается после перезапуска
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
    var had = !!navigator.serviceWorker.controller, swReg = null, lastCheck = now();
    navigator.serviceWorker.register('sw.js', {scope: './'}).then(function (r) { swReg = r; }).catch(function () {});
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (had) {
        $('#updBanner').innerHTML = '<div class="banner ok">Обновление загружено.<div class="row"><button class="small main" id="updGo">Перезапустить</button><button class="small" id="updNo">Позже</button></div></div>';
        $('#updGo').onclick = function () { location.reload(); };
        $('#updNo').onclick = function () { $('#updBanner').innerHTML = ''; };
      }
      had = true;
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && swReg && now() - lastCheck > 3600000) { lastCheck = now(); swReg.update().catch(function () {}); } });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  openDb().then(load).then(function () {
    refresh();
    if (migrated) toast('Программа обновлена до версии ' + VERSION + '. Все записи на месте.');
    dailySafe();
    setTimeout(sweepPhotos, 4000);
  }).catch(function (e) {
    $('#saveErr').innerHTML = '<div class="banner"><b>Хранилище телефона недоступно</b>: ' + esc(e && e.message || e) + '. Записи не сохранятся. Если включён «Частный доступ» Safari, выключите его; иначе закройте программу и откройте снова.</div>';
  });
})();
