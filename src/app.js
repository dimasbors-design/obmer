(function () {
  'use strict';
  var O = window.Obmer, KEY = 'domoplan-obmer-v1';
  var P, st = {room: -1}, undo = [], log = [];
  // meta: когда объект менялся и когда его последний раз выгружали в файл — для пометки «не сохранено»
  var meta = {changed: 0, exported: 0};
  function load() {
    var raw = null;
    try {
      raw = localStorage.getItem(KEY); var s = JSON.parse(raw);
      if (s && s.p) {
        P = O.checkProject(s.p); st.room = Math.min(s.room == null ? 0 : +s.room, P.rooms.length - 1);
        meta = s.meta && typeof s.meta.changed === 'number' ? {changed: s.meta.changed, exported: +s.meta.exported || 0} : {changed: P.rooms.length ? Date.now() : 0, exported: 0};
        return;
      }
    }
    catch (e) { try { if (raw) localStorage.setItem(KEY + '-broken', raw); } catch (e2) {} }
    P = O.newProject('Объект ' + new Date().toLocaleDateString('ru-RU'));
  }
  var saveFailed = false, AKEY = KEY + '-archive';
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({p: P, room: st.room, meta: meta})); saveFailed = false; }
    catch (e) { saveFailed = true; }
  }
  // прежний объект не стирается, а уходит в список «Мои объекты» (до 20 последних)
  function readArchive() {
    var a = []; try { a = JSON.parse(localStorage.getItem(AKEY)) || []; } catch (e) {}
    return (Array.isArray(a) ? a : []).map(function (x) { return x && x.p ? x : {p: x, meta: null, at: 0}; }).filter(function (x) { return x.p && Array.isArray(x.p.rooms); });
  }
  function writeArchive(a) { try { localStorage.setItem(AKEY, JSON.stringify(a.slice(0, 20))); return true; } catch (e) { return false; } }
  function archive(p) {
    if (!p || !p.rooms.length) return;
    var s = JSON.stringify(p);
    // запись о том же объекте заменяется. Но его другая версия, не сохранённая в файл, остаётся рядом:
    // так бывает, когда поверх несохранённого обмера открыли старый файл того же объекта
    var a = readArchive().filter(function (x) { return x.p.created !== p.created || (x.meta && x.meta.changed > x.meta.exported && JSON.stringify(x.p) !== s); });
    a.unshift({p: JSON.parse(s), meta: {changed: meta.changed, exported: meta.exported}, at: Date.now()});
    writeArchive(a);
  }
  // убрать из списка запись именно об этом объекте (он снова открыт)
  function unarchive(p) {
    var a = readArchive(), s = JSON.stringify(p), k = -1;
    for (var i = 0; i < a.length; i++) if (a[i].p.created === p.created) { if (k < 0) k = i; if (JSON.stringify(a[i].p) === s) { k = i; break; } }
    if (k >= 0) { a.splice(k, 1); writeArchive(a); }
  }
  function touch() { meta.changed = Date.now(); }
  function unsaved() { return P.rooms.length > 0 && meta.changed > meta.exported; }
  // переход к другому объекту: текущий уходит в «Мои объекты», «отмена» возвращает
  function openProject(p, m, what) {
    archive(P); undo.push({p: P, room: st.room, what: what, meta: {changed: meta.changed, exported: meta.exported}});
    P = p; meta = m ? {changed: +m.changed || 0, exported: +m.exported || 0} : {changed: 0, exported: 0};
    st.room = P.rooms.length ? 0 : -1; st.lastOp = null; st.curWall = null; st.workMode = false; st.confirm = null; log = [];
    save(); render();
  }
  // просим Safari не удалять данные сайта (может отказать — поэтому есть пометка «не сохранено»)
  var persisted = false;
  function persistOnce() { if (persisted) return; persisted = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {} }
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  var f = O.fmt;

  // ---------- озвучка ----------
  var ttsOn = localStorage.getItem(KEY + '-tts') !== '0';
  // Собственный ответ программы микрофон тоже слышит. Отсеиваем его по тексту, а не глушим всё подряд:
  // фраза обмерщика, сказанная поверх ответа, не теряется.
  var saidW = [], saidD = '', speakEnd = 0, lastU = null;
  var NUMW = /^(ноль|нуль|один|одна|одно|два|две|три|четыре|пять|шесть|семь|восемь|девять|десять|одиннадцать|двенадцать|тринадцать|четырнадцать|пятнадцать|шестнадцать|семнадцать|восемнадцать|девятнадцать|двадцать|тридцать|сорок|пятьдесят|шестьдесят|семьдесят|восемьдесят|девяносто|сто|двести|триста|четыреста|пятьсот|шестьсот|семьсот|восемьсот|девятьсот|тысяча|тысячи|тысяч)$/;
  function sig(t) {
    var tk = O.tokens(t), w = [], d = '';
    for (var i = 0; i < tk.length; i++) {
      if (/^[\d#]+$/.test(tk[i])) d += tk[i].replace(/#/g, '');
      else if (NUMW.test(tk[i])) { var r = O.readNumber(tk, i); d += r.groups.map(function (g) { return String(g.v).replace('.', ''); }).join(''); i = Math.max(i, r.next - 1); }
      else w.push(tk[i]);
    }
    return {w: w, d: d};
  }
  function isEcho(t) {
    if (!saidW.length || Date.now() - speakEnd > 2500) return false;
    var a = sig(t); if (!a.w.length && !a.d) return false;
    var hit = a.w.filter(function (x) { return saidW.indexOf(x) >= 0; }).length;
    if (a.w.length && (a.w.length <= 2 ? hit < a.w.length : hit / a.w.length < 0.8)) return false;
    return !a.d || saidD.indexOf(a.d) >= 0;
  }
  function speak(t) {
    if (!ttsOn || !t || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(t); u.lang = 'ru-RU'; u.rate = 1.1;
      // конец ответа: по событию, а если Safari его не пришлёт — по оценке длительности (цифры читаются дольше букв)
      var s = sig(t); saidW = s.w; saidD = s.d; lastU = u; speakEnd = Date.now() + 600 + 90 * (t.length + 5 * (t.match(/\d/g) || []).length);
      u.onend = u.onerror = function () { if (lastU === u) speakEnd = Math.min(speakEnd, Date.now()); };
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function heard(t) {            // общая точка для обоих движков распознавания
    if (isEcho(t)) { status('Не записано — совпало с ответом программы: «' + t + '». Если это ваша фраза, повторите'); return; }
    status(''); run(t);
  }

  // ---------- выполнение фразы ----------
  function run(text) {
    text = (text || '').trim(); if (!text) return;
    persistOnce();
    var c = O.parseInMode(st, text), res;
    if (c.cmd === 'undo') {
      st.confirm = null;
      if (!undo.length) res = {ok: false, msg: 'Нечего отменять'};
      else {
        var u = undo.pop();
        // отмена перехода к другому объекту: тот, из которого уходим, остаётся в «Моих объектах», а возвращаемый оттуда убирается
        if (u.meta) { archive(P); unarchive(u.p); meta = u.meta; } else touch();
        P = u.p; st.room = u.room; st.lastOp = null; st.curWall = null; res = {ok: true, msg: 'Отменено: ' + u.what, speak: 'Отменил'}; }
    } else if (c.cmd === 'repeat') {
      var r = P.rooms[st.room], w = r && r.walls[r.walls.length - 1];
      res = {ok: true, msg: w ? 'Последняя стена ' + r.walls.length + ': ' + f(w.length) + ' м' : 'Пока ничего нет', speak: w ? 'Стена ' + r.walls.length + ', ' + f(w.length) : 'Пока ничего нет'};
    } else {
      var snap = JSON.stringify(P), room = st.room;
      res = O.apply(P, st, c);
      if (res.ok && !res.noUndo) { undo.push({p: JSON.parse(snap), room: room, what: text}); if (undo.length > 200) undo.shift(); touch(); }
      // «готово» — напоминаем про файл: обмер, который лежит только в памяти Safari, может пропасть
      if (c.cmd === 'done' && unsaved()) { res.msg += ' Файл ещё не сохранён: меню → «Сохранить файл обмера».'; res.speak = (res.speak || '') + '. Не забудьте сохранить файл'; }
    }
    log.unshift({t: text, msg: res.msg, ok: res.ok});
    log = log.slice(0, 30);
    speak(res.speak || res.msg);
    save(); render();
    if (navigator.vibrate) navigator.vibrate(res.ok ? 30 : [60, 60, 60]);
  }

  // ---------- фраза из элемента (для правки) ----------
  function n(x) { return String(Math.round(x * 1000) / 1000).replace('.', ','); }
  function phrase(o) {
    var s = O.TYPE_RU[o.type] === 'проём' ? 'проем' : O.TYPE_RU[o.type];
    if (o.qty) s += ' ' + o.qty + ' штук';
    if (o.offset != null) s += ' отступ ' + n(o.offset);
    if (o.width != null) s += ' ширина ' + n(o.width);
    if (o.height != null) s += ' высота ' + n(o.height);
    if (o.sill != null) s += ' подоконник ' + n(o.sill);
    if (o.reveal != null) s += ' откос ' + n(o.reveal);
    if (o.depth != null) s += ' глубина ' + n(o.depth);
    if (o.to) s += ' в ' + o.to;
    if (o.note) s += ' ' + o.note;
    return s;
  }
  function mutate(what, fn) { undo.push({p: JSON.parse(JSON.stringify(P)), room: st.room, what: what}); fn(); touch(); save(); render(); }

  // ---------- окна ----------
  // большое окно правки текста (вместо маленького системного prompt). opt.short — одна строка, opt.num — цифровая клавиатура
  function editBox(title, value, hint, onOk, opt) {
    opt = opt || {};
    var h = '<div class="mbox ebox"><div class="etitle">' + esc(title) + '</div><textarea id="etext"' + (opt.short ? ' class="short" rows="1"' : ' rows="4"') + (opt.num ? ' inputmode="decimal"' : '') + ' autocapitalize="none" autocomplete="off" spellcheck="false"></textarea>' + (hint ? '<div class="said">' + esc(hint) + '</div>' : '') + '<div class="ebtns"><button class="mclose" id="ecancel">Отмена</button><button class="esave" id="esave">Сохранить</button></div></div>';
    var M = $('#modal'); M.innerHTML = h; M.classList.add('open', 'top');
    var ta = $('#etext'); ta.value = value || ''; setTimeout(function () { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 50);
    function close() { M.classList.remove('open', 'top'); M.innerHTML = ''; }
    $('#ecancel').onclick = close;
    $('#esave').onclick = function () { var v = ta.value.replace(/\s+/g, ' ').trim(); if (!v) { close(); return; } if (onOk(v) !== false) close(); };
    ta.onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#esave').onclick(); } };
  }
  function closeModal() { $('#modal').classList.remove('open', 'top'); $('#modal').innerHTML = ''; }
  function dateRu(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('ru-RU'); }
  function whenRu(ms) { var d = new Date(ms); return isNaN(d) ? '' : d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit'}); }
  // «Мои объекты»: прежние объекты в памяти телефона (до 20)
  function showObjects() {
    var a = readArchive(), M = $('#modal');
    var h = '<div class="mbox"><div class="etitle">Мои объекты</div>' +
      '<div class="obj cur"><div><b>' + esc(P.name) + '</b><span>открыт сейчас · помещений: ' + P.rooms.length + (unsaved() ? ' · не сохранён в файл' : '') + '</span></div></div>';
    if (!a.length) h += '<div class="said">Других объектов в телефоне нет. Прежний объект попадает сюда, когда вы начинаете новый или открываете файл. Хранится до 20 объектов.</div>';
    a.forEach(function (x, i) {
      h += '<div class="obj"><div><b>' + esc(x.p.name) + '</b><span>' + (x.meta && x.meta.changed ? 'изменён ' + whenRu(x.meta.changed) : dateRu(x.p.created)) + ' · помещений: ' + x.p.rooms.length + (x.meta && x.meta.changed > x.meta.exported ? ' · не сохранён в файл' : '') + '</span></div>' +
        '<button data-act="objopen" data-i="' + i + '">Открыть</button><button class="del" data-act="objdel" data-i="' + i + '">Удалить</button></div>';
    });
    M.innerHTML = h + '<button class="mclose" data-act="mclose">Закрыть</button></div>'; M.classList.remove('top'); M.classList.add('open');
  }

  // ---------- чертёж ----------
  function sketch(room, big) {
    var c = O.calc(room), g = c.geom, pts = g.pts;
    if (!room.walls.length) return '<div class="empty">Скажите «стена три сорок» — схема появится здесь</div>';
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var minx = Math.min.apply(null, xs), maxx = Math.max.apply(null, xs), miny = Math.min.apply(null, ys), maxy = Math.max.apply(null, ys);
    var pad = big ? 0.9 : 0.6, w = Math.max(maxx - minx, 1) + 2 * pad, h = Math.max(maxy - miny, 1) + 2 * pad;
    var fs = Math.max(w, h) / (big ? 38 : 22), sw = Math.max(w, h) / (big ? 120 : 70);
    var s = '<svg viewBox="' + (minx - pad) + ' ' + (miny - pad) + ' ' + w + ' ' + h + '" class="sk">';
    // заливка пола
    if (g.walls >= 3) s += '<polygon points="' + pts.slice(0, -1).map(function (p) { return p.x + ',' + p.y; }).join(' ') + '" fill="#eef4fb"/>';
    room.walls.forEach(function (wl, i) {
      var a = pts[i], b = pts[i + 1]; if (!b) return;
      var dx = (b.x - a.x) / (wl.length || 1), dy = (b.y - a.y) / (wl.length || 1), nx = -dy, ny = dx; // nx,ny — внутрь
      s += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="#333" stroke-width="' + sw * 2 + '" stroke-linecap="square"/>';
      wl.openings.forEach(function (o) {
        if (o.offset == null || o.width == null) return;
        var oo = o.offset, ow = Math.min(o.width, wl.length), bad = o.offset + o.width > wl.length + 0.005;
        if (bad) oo = Math.max(0, wl.length - ow);   // не помещается — рисуем у конца стены красным, чтобы было видно
        var p1 = {x: a.x + dx * oo, y: a.y + dy * oo}, p2 = {x: a.x + dx * (oo + ow), y: a.y + dy * (oo + ow)};
        var col = bad ? '#e02020' : ({window: '#2b7de9', door: '#b5651d', opening: '#8e44ad', niche: '#8a5', box: '#a58'}[o.type] || '#666');
        if (o.type === 'niche' || o.type === 'box') {
          var d = (o.depth || 0.2) * (o.type === 'niche' ? -1 : 1);
          s += '<polyline points="' + p1.x + ',' + p1.y + ' ' + (p1.x + nx * d) + ',' + (p1.y + ny * d) + ' ' + (p2.x + nx * d) + ',' + (p2.y + ny * d) + ' ' + p2.x + ',' + p2.y + '" fill="none" stroke="' + col + '" stroke-width="' + sw + '"/>';
        } else {
          s += '<line x1="' + p1.x + '" y1="' + p1.y + '" x2="' + p2.x + '" y2="' + p2.y + '" stroke="#fff" stroke-width="' + sw * 2.6 + '"/>';
          s += '<line x1="' + p1.x + '" y1="' + p1.y + '" x2="' + p2.x + '" y2="' + p2.y + '" stroke="' + col + '" stroke-width="' + sw * 1.6 + '"' + (o.type === 'opening' ? ' stroke-dasharray="' + sw * 2 + '"' : '') + '/>';
          if (o.type === 'door') s += '<path d="M' + p1.x + ',' + p1.y + ' L' + (p1.x + nx * o.width) + ',' + (p1.y + ny * o.width) + ' A' + o.width + ',' + o.width + ' 0 0 ' + (1) + ' ' + p2.x + ',' + p2.y + '" fill="none" stroke="' + col + '" stroke-width="' + sw * 0.6 + '"/>';
          if (big) { var mx = (p1.x + p2.x) / 2 + nx * fs * 1.2, my = (p1.y + p2.y) / 2 + ny * fs * 1.2; s += '<text x="' + mx + '" y="' + my + '" font-size="' + fs * 0.8 + '" fill="' + col + '" text-anchor="middle" dominant-baseline="middle">' + f(o.width) + '×' + f(o.height) + '</text>'; }
        }
      });
      var mx2 = (a.x + b.x) / 2 - nx * fs * 1.1, my2 = (a.y + b.y) / 2 - ny * fs * 1.1;
      s += '<text x="' + mx2 + '" y="' + my2 + '" font-size="' + fs + '" text-anchor="middle" dominant-baseline="middle" fill="#111">' + f(wl.length) + '</text>';
      var cx = (a.x + b.x) / 2 + nx * fs * 1.2, cy = (a.y + b.y) / 2 + ny * fs * 1.2;
      if (!big || !wl.openings.length) s += '<text x="' + cx + '" y="' + cy + '" font-size="' + fs * 0.75 + '" text-anchor="middle" dominant-baseline="middle" fill="#c33">' + (i + 1) + '</text>';
    });
    if (!g.closed && g.walls >= 3) { var L = pts[pts.length - 1]; s += '<line x1="' + L.x + '" y1="' + L.y + '" x2="0" y2="0" stroke="#e33" stroke-width="' + sw + '" stroke-dasharray="' + sw * 3 + '"/>'; }
    s += '<circle cx="0" cy="0" r="' + sw * 2.5 + '" fill="#e33"/>';
    return s + '</svg>';
  }

  function totalsTable(c) {
    function row(a, b, u) { return '<tr><td>' + a + '</td><td class="num">' + b + '</td><td>' + u + '</td></tr>'; }
    return '<table class="tot">' +
      row('Пол / потолок', f(c.floor), 'м²') + row('Периметр', f(c.perimeter), 'м') + row('Высота', f(c.height), 'м') +
      row('Стены за вычетом проёмов', f(c.wallsNet), 'м²') + row('Проёмы', f(c.openings), 'м²') +
      row('Откосы', f(c.revealLen) + ' п.м / ' + f(c.revealArea), 'м²') + row('Плинтус', f(c.plinth), 'м') +
      row('Окна / двери / проёмы', c.windows + ' / ' + c.doors + ' / ' + c.passages, 'шт') + row('Подоконники', f(c.sillLen), 'м') + row('Объём', f(c.volume), 'м³') +
      Object.keys(c.equipment || {}).map(function (k) { return row(O.TYPE_RU[k].charAt(0).toUpperCase() + O.TYPE_RU[k].slice(1), c.equipment[k], 'шт'); }).join('') + '</table>';
  }

  // ---------- отрисовка ----------
  function render() {
    $('#pname').value = P.name;
    $('#unsaved').hidden = !unsaved();
    $('#rooms').innerHTML = P.rooms.map(function (r, i) { return '<button class="tab' + (i === st.room ? ' on' : '') + '" data-room="' + i + '">' + r.number + '. ' + esc(r.name) + (r.walls.length && O.issues(r).length ? ' <span class="warn">⚠</span>' : '') + '</button>'; }).join('') + '<button class="tab add" data-act="addroom">+ помещение</button>';
    var room = P.rooms[st.room];
    var L = $('#list');
    if (!room) { L.innerHTML = '<div class="empty">Начните с фразы «комната один кухня»</div>'; $('#sk').innerHTML = ''; $('#tot').innerHTML = ''; }
    else {
      var c = O.calc(room), h = '';
      h += '<div class="rhead"><b>' + room.number + '. ' + esc(room.name) + '</b> <button class="mini" data-act="rename">переименовать</button> <button class="mini" data-act="delroom">удалить</button>' +
        '<div class="hrow" data-act="height">Высота: <b>' + f(room.height) + '</b> м</div></div>';
      room.walls.forEach(function (w, i) {
        h += '<div class="wall' + (st.curWall === i + 1 ? ' cur' : '') + '"><div class="wrow" data-act="wall" data-i="' + i + '"><span class="wn">Стена ' + (i + 1) + '</span><b>' + f(w.length) + '</b> м' + (room.autoRect && i >= 2 ? ' <span class="tag auto">как стена ' + (i - 1) + '</span>' : '') + (w.turn !== 90 ? ' <span class="tag">' + (w.turn === -90 ? 'внутр. угол' : 'угол ' + (180 - w.turn) + '°') + '</span>' : '') + '<button class="x" data-act="delwall" data-i="' + i + '">×</button></div>';
        w.openings.concat(w.items).forEach(function (o, k) {
          var isO = k < w.openings.length, kk = isO ? k : k - w.openings.length;
          var parts = [];
          if (o.offset != null) parts.push('от угла ' + f(o.offset));
          if (o.width != null) parts.push(f(o.width) + (o.height != null ? '×' + f(o.height) : ''));
          else if (o.height != null) parts.push('выс. ' + f(o.height));
          if (o.sill != null) parts.push('подок. ' + f(o.sill));
          if (o.reveal != null) parts.push('откос ' + f(o.reveal));
          if (o.depth != null) parts.push('глуб. ' + f(o.depth));
          if (o.to) parts.push('→ ' + esc(o.to));
          if (o.note) parts.push(esc(o.note));
          h += '<div class="orow t-' + o.type + (isO && O.opError(o, w.length, room.height) ? ' bad' : '') + '" data-act="op" data-i="' + i + '" data-k="' + kk + '" data-o="' + (isO ? 1 : 0) + '"><span class="wn">' + O.TYPE_RU[o.type] + (isO ? ' ' + O.opNo(w.openings, o) : '') + (o.qty ? ' × ' + o.qty : '') + '</span>' + parts.join(', ') + (isO && O.opError(o, w.length, room.height) ? '<div class="operr">⚠ Ошибка: ' + esc(O.opError(o, w.length, room.height)) + '</div>' : '') + '<button class="x" data-act="delop" data-i="' + i + '" data-k="' + kk + '" data-o="' + (isO ? 1 : 0) + '">×</button></div>';
        });
        h += '</div>';
      });
      (room.diagonals || []).forEach(function (d) { h += '<div class="orow">Диагональ ' + d.from + '–' + d.to + ': <b>' + f(d.length) + '</b> м<button class="x" data-act="deldiag">×</button></div>'; });
      room.notes.forEach(function (t, i) { h += '<div class="orow t-note">' + esc(t) + '<button class="x" data-act="delnote" data-i="' + i + '">×</button></div>'; });
      if ((room.works || []).length) {
        h += '<div class="whead">Работы в помещении</div>';
        room.works.forEach(function (w, i) {
          h += '<div class="orow t-work" data-act="work" data-i="' + i + '"><span class="wtxt">' + (i + 1) + '. ' + esc(w.name) + '</span><button class="x" data-act="delwork" data-i="' + i + '">×</button></div>';
        });
      }
      var g = c.geom;
      h += '<div class="closure ' + (g.walls < 3 ? '' : g.closed ? 'ok' : 'bad') + '">' + O.closureText(g) + '</div>';
      // что ещё не домерено или не сходится — видно до ухода с объекта
      var iss = room.walls.length ? O.issues(room).filter(function (x) { return !/^(контур|мало стен)/.test(x); }) : [];
      if (iss.length) h += '<div class="issues"><b>Проверить (' + iss.length + '):</b><ul>' + iss.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
      else if (g.closed) h += '<div class="issues ok">Замечаний по размерам нет</div>';
      L.innerHTML = h;
      $('#sk').innerHTML = sketch(room, document.body.classList.contains('pc'));
      $('#tot').innerHTML = totalsTable(c);
    }
    var logFull = $('#log').classList.contains('full');
    $('#log').innerHTML = (saveFailed ? '<div class="bad">⚠ Не удалось записать в память телефона. Сохраните файл сейчас: меню → «Сохранить файл»</div>' : '') + (st.workMode ? '<div class="wmode">📝 Список работ — говорите работы по одной. «Готово» — закончить</div>' : '') + (logFull ? '<div class="more">▲ свернуть</div>' : '') + log.slice(0, logFull ? 30 : 6).map(function (e, ei) { return '<div class="' + (e.ok && !/ОШИБКА/.test(e.msg) ? 'ok' : 'bad') + (ei ? '' : ' cur') + '"><span class="heard">«' + esc(e.t) + '»</span> ' + esc(e.msg) + '</div>'; }).join('');
    $('#tts').textContent = ttsOn ? '🔊' : '🔇';
    renderAll();
  }
  function worksAll() {
    var rs = P.rooms.filter(function (r) { return (r.works || []).length; });
    if (!rs.length) return '';
    return '<h3>Что сделать</h3><table class="alltab"><tr><th>Помещение</th><th>Работы</th></tr>' + rs.map(function (r) { return '<tr><td>' + esc(r.number + '. ' + r.name) + '</td><td>' + r.works.map(function (w) { return esc(w.name); }).join('<br>') + '</td></tr>'; }).join('') + '</table>';
  }
  function renderAll() {
    var t = O.totals(P);
    var rows = P.rooms.map(function (r) { var c = O.calc(r); return '<tr><td>' + r.number + '. ' + esc(r.name) + '</td><td class="num">' + f(c.floor) + '</td><td class="num">' + f(c.perimeter) + '</td><td class="num">' + f(c.height) + '</td><td class="num">' + f(c.wallsNet) + '</td><td class="num">' + f(c.revealLen) + '</td><td class="num">' + f(c.plinth) + '</td><td class="num">' + c.windows + '/' + c.doors + '</td><td class="num">' + f(c.volume) + '</td></tr>'; }).join('');
    $('#all').innerHTML = '<table class="alltab"><tr><th>Помещение</th><th>Пол, м²</th><th>Периметр, м</th><th>Высота, м</th><th>Стены, м²</th><th>Откосы, п.м</th><th>Плинтус, м</th><th>Окна/двери</th><th>Объём, м³</th></tr>' + rows +
      '<tr class="sum"><td>Всего</td><td class="num">' + f(t.floor) + '</td><td class="num">' + f(t.perimeter) + '</td><td></td><td class="num">' + f(t.wallsNet) + '</td><td class="num">' + f(t.revealLen) + '</td><td class="num">' + f(t.plinth) + '</td><td class="num">' + t.windows + '/' + t.doors + '</td><td class="num">' + f(t.volume) + '</td></tr></table>' +
      (t.sharedDoors ? '<p class="said">Двери между помещениями, записанные с обеих сторон («в коридор» и «в спальню»), посчитаны один раз: ' + t.sharedDoors + '.</p>' : '') + worksAll();
  }

  // ---------- клики ----------
  $('#log').addEventListener('click', function () { $('#log').classList.toggle('full'); render(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act],[data-room],[data-say]'); if (!b) return;
    if (b.dataset.room != null) { st.room = +b.dataset.room; st.lastOp = null; st.curWall = null; save(); render(); return; }
    if (b.dataset.say != null) { var inp = $('#cmd'); inp.value = b.dataset.say; inp.focus(); return; }
    var room = P.rooms[st.room], i = +b.dataset.i, k = +b.dataset.k, a = b.dataset.act;
    e.stopPropagation();
    if (a === 'addroom') editBox('Новое помещение — название', 'Комната ' + (P.rooms.length + 1), 'Например: кухня, спальня 2, санузел', function (nm) { run('комната ' + nm); }, {short: true});
    else if (a === 'rename') editBox('Название помещения', room.name, '', function (v) { mutate('переименование', function () { room.name = v; }); }, {short: true});
    else if (a === 'delroom') { if (confirm('Удалить помещение «' + room.name + '»?')) mutate('удаление помещения', function () { P.rooms.splice(st.room, 1); st.room = Math.min(st.room, P.rooms.length - 1); }); }
    else if (a === 'height') editBox('Высота помещения, м', room.height ? n(room.height) : '', 'Например: 2,70', function (hv) {
      var c = O.parse('высота потолка ' + hv);
      if (c.cmd !== 'height') { alert('Не понял высоту'); return false; }
      mutate('высота', function () { room.height = c.value; });
    }, {short: true, num: true});
    else if (a === 'wall') { var w = room.walls[i]; editBox('Стена ' + (i + 1) + ': длина в метрах', n(w.length), 'Угол после стены: «внутренний», «прямой» или «угол 135»', function (lv) {
      var t = lv.trim().toLowerCase(), ct = O.parse(/^\d/.test(t) ? 'стена ' + t : t);
      if (ct.cmd === 'turn') { mutate('угол', function () { w.turn = ct.turn; }); return; }
      var cw = O.parse('стена ' + t);
      if (cw.cmd !== 'wall') { alert(cw.msg || 'Не понял'); return false; }
      if (cw.length < 0.3 && !confirm('Стена ' + f(cw.length) + ' м — меньше 30 см. Так и записать? Если это метры, напишите «' + Math.round(cw.length * 100) + ' м».')) return false;
      mutate('стена', function () { w.length = cw.length; if (cw.turn != null) w.turn = cw.turn; if (room.autoRect && room.walls.length === 4) room.walls[(i + 2) % 4].length = cw.length; });
    }, {short: true}); }
    else if (a === 'op') { var arr = b.dataset.o === '1' ? room.walls[i].openings : room.walls[i].items, o = arr[k]; editBox(O.TYPE_RU[o.type] + (b.dataset.o === '1' ? ' ' + O.opNo(arr, o) : '') + ' на стене ' + (i + 1) + ' — исправьте фразу', phrase(o), 'Например: окно отступ 0,8 ширина 1,1 высота 1,5 подоконник 0,85 откос 0,45. Можно «отступ от окна 0,4».', function (ph) { var co = O.parse(ph); if (co.cmd === 'opening' || co.cmd === 'item') mutate('правка', function () {
        delete co.item.wall; delete co.item.no;
        if (co.item.rel) { O.relOffset(arr.filter(function (x) { return x !== o; }), co.item, co.item.rel); delete co.item.rel; }
        var lst = co.cmd === 'opening' ? 'openings' : 'items', dst = room.walls[i][lst];
        if (dst === arr) arr[k] = co.item; else { arr.splice(k, 1); dst.push(co.item); }       // окно стало розеткой — переезжает в свой список
        st.lastOp = {room: st.room, obj: co.item, wall: i + 1, list: lst}; st.curWall = i + 1;    // следующие «ширина …», «откос …» пойдут в него
      }); else { alert(co.msg || 'Не понял'); return false; } }); }
    else if (a === 'delwall') { if (confirm('Удалить стену ' + (i + 1) + ' со всеми проёмами?')) mutate('удаление стены', function () { room.walls.splice(i, 1); room.autoRect = false; room.shape = 'free'; st.lastOp = null; st.curWall = null; }); }
    else if (a === 'delop') { var da = b.dataset.o === '1' ? room.walls[i].openings : room.walls[i].items, dob = da[k]; if (dob && confirm('Удалить: ' + O.TYPE_RU[dob.type] + (b.dataset.o === '1' ? ' ' + O.opNo(da, dob) : '') + ' на стене ' + (i + 1) + '?')) mutate('удаление', function () { da.splice(k, 1); }); }
    else if (a === 'deldiag') { if (confirm('Удалить диагональ?')) mutate('диагональ', function () { room.diagonals = []; }); }
    else if (a === 'delwork') { if (confirm('Удалить работу «' + room.works[i].name + '»?')) mutate('работа', function () { room.works.splice(i, 1); }); }
    else if (a === 'work') { editBox('Работа ' + (i + 1), room.works[i].name, '', function (wv) { mutate('работа', function () { room.works[i].name = wv; }); }); }
    else if (a === 'mclose') closeModal();
    else if (a === 'objects') showObjects();
    else if (a === 'objopen') { var oa = readArchive(), ox = oa[i]; if (ox) { var op; try { op = O.checkProject(ox.p); } catch (er) { alert('Этот объект повреждён и не открывается'); return; } oa.splice(i, 1); writeArchive(oa); closeModal(); openProject(op, ox.meta, 'переход к другому объекту'); } }
    else if (a === 'objdel') { var da2 = readArchive(); if (da2[i] && confirm('Удалить объект «' + da2[i].p.name + '» из телефона? Вернуть его можно будет только из файла.')) { da2.splice(i, 1); writeArchive(da2); showObjects(); } }
    else if (a === 'getvoice') getVoice();
    else if (a === 'delnote') { if (confirm('Удалить заметку?')) mutate('заметка', function () { room.notes.splice(i, 1); }); }
    else if (a === 'undo') run('отмена');
    else if (a === 'send') { run($('#cmd').value); $('#cmd').value = ''; }
    else if (a === 'tts') { ttsOn = !ttsOn; localStorage.setItem(KEY + '-tts', ttsOn ? '1' : '0'); render(); }
    else if (a === 'view') { document.body.classList.toggle('pc'); render(); }
    else if (a === 'menu') $('#menu').classList.toggle('open');
    else if (a === 'new') { if (confirm((unsaved() ? 'Текущий объект не сохранён в файл. ' : '') + 'Начать новый объект? Текущий останется в телефоне в списке «Мои объекты».')) editBox('Название нового объекта', 'Объект ' + new Date().toLocaleDateString('ru-RU'), '', function (nm) { openProject(O.newProject(nm), null, 'новый объект'); }, {short: true}); }
    else if (a === 'json') exportFile(JSON.stringify(O.exportProject(P), null, 1), fname('json'), 'application/json', function () { meta.exported = Date.now(); save(); render(); });
    else if (a === 'csv') exportFile(O.csv(P), fname('csv'), 'text/csv');
    else if (a === 'print') { document.body.classList.add('printing'); buildPrint(); setTimeout(function () { window.print(); }, 100); }
    else if (a === 'open') $('#file').click();
    else if (a === 'help') $('#help').classList.toggle('open');
    if (a !== 'menu' && a !== 'help') $('#menu').classList.remove('open');
    if (a === 'menu') setVoiceLabel();
  });
  window.addEventListener('afterprint', function () { document.body.classList.remove('printing'); });
  // дата и время в имени файла: копии одного объекта не затирают друг друга
  function stamp() { var d = new Date(), z = function (x) { return (x < 10 ? '0' : '') + x; }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + '-' + z(d.getMinutes()); }
  function fname(ext) { return (P.name || 'obmer').replace(/[\\/:*?"<>|]+/g, '_') + ' ' + stamp() + '.' + (ext === 'json' ? 'obmer.json' : ext); }
  function exportFile(text, name, type, onDone) {
    var blob = new Blob([text], {type: type});
    try {
      var file = new File([blob], name, {type: type});
      // «Поделиться» на телефоне: файл считается сохранённым, только если его действительно куда-то отправили
      if (navigator.canShare && navigator.canShare({files: [file]}) && /iphone|ipad|android/i.test(navigator.userAgent)) { navigator.share({files: [file], title: name}).then(function () { if (onDone) onDone(); }).catch(function () {}); return; }
    } catch (e) {}
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    if (onDone) onDone();
  }
  $('#file').addEventListener('change', function () {
    var fl = this.files[0]; if (!fl) return;
    var rd = new FileReader();
    rd.onload = function () {
      var p;
      try { p = O.checkProject(JSON.parse(rd.result)); } catch (e) { alert('Это не файл обмера' + (e && e.message ? ': ' + e.message : '')); return; }
      if (P.rooms.length && !confirm('Открыть «' + p.name + '»? Текущий объект «' + P.name + '» останется в телефоне в списке «Мои объекты».')) return;
      openProject(p, null, 'открытие файла');
    };
    rd.readAsText(fl); this.value = '';
  });
  $('#pname').addEventListener('change', function () { P.name = this.value || 'Объект'; touch(); save(); render(); });
  $('#cmd').addEventListener('keydown', function (e) { if (e.key === 'Enter') { run(this.value); this.value = ''; } });

  function buildPrint() {
    var t = O.totals(P), h = '<h1>Обмерный план: ' + esc(P.name) + '</h1><p>' + new Date(P.created).toLocaleDateString('ru-RU') + '</p>' + $('#all').innerHTML;
    P.rooms.forEach(function (r) {
      var c = O.calc(r);
      h += '<div class="proom"><h2>' + r.number + '. ' + esc(r.name) + '</h2><div class="pgrid"><div class="psk">' + sketch(r, true) + '</div><div>' + totalsTable(c) + '</div></div>';
      h += '<table class="alltab"><tr><th>Стена</th><th>Длина</th><th>Элемент</th><th>Отступ</th><th>Ширина</th><th>Высота</th><th>Подоконник</th><th>Откос/глуб.</th><th>Примечание</th></tr>';
      r.walls.forEach(function (w, i) {
        h += '<tr><td>' + (i + 1) + '</td><td class="num">' + f(w.length) + '</td><td>' + (w.turn !== 90 ? (w.turn === -90 ? 'внутр. угол' : 'угол ' + (180 - w.turn) + '°') : '') + '</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';
        w.openings.concat(w.items).forEach(function (o) { h += '<tr><td></td><td></td><td>' + O.TYPE_RU[o.type] + (w.openings.indexOf(o) >= 0 ? ' ' + O.opNo(w.openings, o) : '') + '</td><td class="num">' + f(o.offset) + '</td><td class="num">' + f(o.width) + '</td><td class="num">' + f(o.height) + '</td><td class="num">' + f(o.sill) + '</td><td class="num">' + f(o.reveal != null ? o.reveal : o.depth) + '</td><td>' + esc([o.qty ? o.qty + ' шт' : '', o.to ? '→ ' + o.to : '', o.note || ''].filter(Boolean).join(' ')) + '</td></tr>'; });
      });
      h += '</table>';
      if ((r.works || []).length) h += '<p><b>Что сделать:</b></p><ol>' + r.works.map(function (w) { return '<li>' + esc(w.name) + '</li>'; }).join('') + '</ol>';
      var iss = O.issues(r); if (iss.length) h += '<p style="color:#c00"><b>Проверить:</b> ' + iss.map(esc).join('; ') + '</p>';
      h += (r.notes.length ? '<p>Заметки: ' + r.notes.map(esc).join('; ') + '</p>' : '') + '</div>';
    });
    $('#print').innerHTML = h;
  }

  // ---------- голос ----------
  // Два движка: «без интернета» (Vosk, модель в телефоне) и «через интернет» (распознавание браузера).
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var canOffline = /^https?:/.test(location.protocol) && !!(window.AudioContext || window.webkitAudioContext) && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  // по умолчанию — распознавание браузера (в Safari оно точнее); без связи само переключается на офлайн
  var engine = localStorage.getItem(KEY + '-engine2') || (SR ? 'online' : 'offline');
  if (engine === 'offline' && !canOffline) engine = 'online';
  var MODEL_URL = new URL('model/vosk-model-small-ru.tar.gz', location.href).href;
  var wantMic = false, rec = null, vModel = null, vRec = null, vCtx = null, vStream = null, vNode = null;
  function micState(on) { if (!on && st.workMode) { st.workMode = false; status(''); render(); }
    micState2(on); }
  function micState2(on) { $('#mic').classList.toggle('on', on); $('#mic').textContent = on ? '■ Стоп' : '🎤 Говорить'; }
  function status(t) { $('#interim').textContent = t || ''; }
  function setEngineLabel() { var b = $('#engine'); if (b) b.textContent = engine === 'offline' ? '🎙 Голос: без интернета (сменить)' : '🎙 Голос: через интернет (сменить)'; }
  function loadScript(src, glob) { return new Promise(function (ok, bad) { if (window[glob]) return ok(); var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { bad(new Error('нет файла ' + src)); }; document.head.appendChild(s); }); }
  // слова из каталога работ для голоса без интернета лежат отдельным файлом и грузятся только вместе с этим голосом
  var WORDS_URL = 'vendor/obmer-words-1.js', BIG = 'obmer-big', VOICE_FILES = ['vendor/vosk.js', WORDS_URL, 'model/vosk-model-small-ru.tar.gz'];

  // экран не гаснет, пока включён микрофон (с погасшим экраном распознавание останавливается)
  var wake = null;
  function keepAwake(on) {
    if (!('wakeLock' in navigator)) return;
    try {
      if (on) navigator.wakeLock.request('screen').then(function (l) { wake = l; }).catch(function () {});
      else if (wake) { wake.release().catch(function () {}); wake = null; }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () { if (wantMic && !document.hidden) keepAwake(true); });

  // голос без интернета можно скачать заранее, пока есть сеть
  function voiceReady() {
    if (!window.caches) return Promise.resolve(false);
    return caches.open(BIG).then(function (c) { return Promise.all(VOICE_FILES.map(function (x) { return c.match(new URL(x, location.href).href); })); }).then(function (r) { return r.every(Boolean); }).catch(function () { return false; });
  }
  function setVoiceLabel() {
    var b = $('#getvoice'); if (!b || b.dataset.busy) return;
    if (!canOffline || !window.caches) { b.hidden = true; return; }
    voiceReady().then(function (ok) { if (b.dataset.busy) return; b.textContent = ok ? '✅ Голос без сети: скачан' : '⬇ Скачать голос для работы без сети (45 МБ)'; b.dataset.ready = ok ? '1' : ''; });
  }
  function getVoice(force) {
    var b = $('#getvoice');
    if (b.dataset.busy) return;
    if (b.dataset.ready === '1' && !force) { status('Голос без сети уже скачан: он включится и без интернета'); return; }
    b.dataset.busy = '1'; b.textContent = '⬇ Скачиваю голос…'; status('Скачиваю голос для работы без сети. Не закрывайте страницу');
    var viaSW = !force && !!(navigator.serviceWorker && navigator.serviceWorker.controller);   // офлайн-сервис сам кладёт эти файлы в кэш
    caches.open(BIG).then(function (c) {
      var i = 0;
      function next() {
        if (i >= VOICE_FILES.length) return null;
        var url = new URL(VOICE_FILES[i++], location.href).href;
        return c.match(url).then(function (hit) {
          if (hit) return next();
          return fetch(url).then(function (r) {
            if (!r.ok) throw new Error('файл не скачался (' + r.status + ')');
            var total = +r.headers.get('content-length') || 0, put = viaSW ? null : c.put(url, r.clone());
            if (!r.body || !r.body.getReader) return Promise.resolve(put || r.arrayBuffer()).then(next);
            var rd = r.body.getReader(), got = 0;
            function pump() { return rd.read().then(function (x) { if (x.done) return null; got += x.value.length; b.textContent = '⬇ Скачиваю голос: ' + (total ? Math.round(got / total * 100) + '%' : Math.round(got / 1048576) + ' МБ'); return pump(); }); }
            return Promise.all([put, pump()]).then(next);
          });
        });
      }
      return next();
    }).then(voiceReady).then(function (ok) {
      delete b.dataset.busy;
      if (!ok && !force) return getVoice(true);                       // офлайн-сервис не сохранил — кладём сами
      setVoiceLabel(); status(ok ? 'Голос без сети скачан. Теперь он включится и без интернета' : 'Голос скачан не полностью, попробуйте ещё раз');
    }).catch(function (e) { delete b.dataset.busy; setVoiceLabel(); status('Не удалось скачать голос: ' + (e && e.message || e)); });
  }

  // Словарь для офлайн-распознавания: только нужные слова — так модель путается гораздо меньше
  var GRAMMAR = null;
  function grammar() {
    if (GRAMMAR) return GRAMMAR;
    var base = ('ноль один одна два две три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать ' +
      'двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот тысяча тысячи тысяч ' +
      'метр метра метров сантиметр сантиметра сантиметров миллиметр миллиметра миллиметров ' +
      'сложная непрямоугольная произвольная комната комнату помещение номер высота потолок стена стену стены стенка стене стенке прямоугольник прямоугольная прямоугольный размер размеры угол внутренний наружный обычный прямой градусов диагональ ' +
      'окно окна окошко дверь двери дверной проем проём арка ниша короб выступ колонна пилон отступ от угла края слева ширина высота подоконник откос откосы глубина толщина в на ' +
      'радиатор батарея стояк щиток щит розетка розетки выключатель вентиляция вытяжка труба счетчик счётчик котел котёл ' +
      'заметка примечание отмена отменить отмени удали назад повтори готово следующая следующее закончить работа работы работу сделать нужно надо штук штуки штука точек точки ' +
      'кухня кухню спальня спальню гостиная гостиную зал коридор прихожая прихожую ванная ванную санузел туалет балкон лоджия кладовая кладовку детская детскую кабинет гардеробная холл тамбур котельная мансарда подвал гараж терраса веранда ' +
      'стен стенам пол пола полу потолка трещина плесень сырость старый старая старые новый новая демонтаж снять ' +
      'да нет удалить удали убрать убери исправить исправь прочитай комнату последнюю работу заметку стену нишу метров штук половиной полметра пол с и запятая целых десятых сотых ' +
      'первое первая первый второе вторая второй третье третья третий четвертое четвертая четвертый пятое пятая пятый ' +
      'розеток розетку выключателя выключателей радиатора радиаторов батареи батарей стояка стояков балконная входная межкомнатная левое правое большое совмещенный раздельный').split(' ');
    var set = {};
    base.forEach(function (w) { set[w] = 1; });
    String(window.OBMER_WORDS || '').split(' ').forEach(function (w) { if (w) set[w] = 1; });
    GRAMMAR = JSON.stringify(Object.keys(set).concat(['[unk]']));
    return GRAMMAR;
  }
  function startOffline() {
    var AC = window.AudioContext || window.webkitAudioContext;
    try { vCtx = new AC({sampleRate: 16000}); } catch (e) { vCtx = new AC(); }  // модель обучена на 16 кГц
    vCtx.resume && vCtx.resume();          // создаём в нажатии — требование iPhone
    var ctx = vCtx;
    var pStream = navigator.mediaDevices.getUserMedia({video: false, audio: {echoCancellation: true, noiseSuppression: true, channelCount: 1}});
    var pModel = vModel ? Promise.resolve(vModel) : (status('Загружаю модель речи. Первый раз около 45 МБ, потом без интернета…'), loadScript('vendor/vosk.js', 'Vosk').then(function () { return loadScript(WORDS_URL, 'OBMER_WORDS').catch(function () {}); }).then(function () { return Vosk.createModel(MODEL_URL); }));
    Promise.all([pStream, pModel]).then(function (r) {
      if (!wantMic || ctx !== vCtx) { r[0].getTracks().forEach(function (t) { t.stop(); }); return; }
      vStream = r[0]; vModel = r[1];
      vRec = new vModel.KaldiRecognizer(ctx.sampleRate, grammar());
      vRec.on('result', function (m) { var t = m.result && m.result.text; if (t) heard(t); else status(''); });
      vRec.on('partialresult', function (m) { var t = m.result && m.result.partial; if (t) status(t); });
      var src = ctx.createMediaStreamSource(vStream);
      vNode = ctx.createScriptProcessor(4096, 1, 1);
      vNode.onaudioprocess = function (e) { try { vRec.acceptWaveform(e.inputBuffer); } catch (er) {} };
      src.connect(vNode); vNode.connect(ctx.destination);
      status('Слушаю (без интернета)…');
    }).catch(function (e) {
      wantMic = false; stopOffline(); micState(false); keepAwake(false);
      status(/Permission|NotAllowed/i.test(String(e && (e.name || e.message))) ? 'Нет доступа к микрофону' : 'Голос без интернета не запустился: ' + (e && e.message || e) + '. Можно переключить в меню на «через интернет».');
    });
  }
  function stopOffline() {
    try { vNode && vNode.disconnect(); } catch (e) {}
    try { vRec && vRec.remove(); } catch (e) {}
    if (vStream) vStream.getTracks().forEach(function (t) { t.stop(); });
    try { vCtx && vCtx.close(); } catch (e) {}
    vNode = vRec = vStream = vCtx = null;
  }
  function startOnline() {
    rec = new SR(); rec.lang = 'ru-RU'; rec.interimResults = true; rec.continuous = !/iphone|ipad/i.test(navigator.userAgent); rec.maxAlternatives = 3;
    rec.onresult = function (ev) {
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        if (r.isFinal) {
          var best = r[0].transcript;
          for (var j = 0; !st.workMode && j < r.length; j++) { if (O.parse(r[j].transcript).cmd !== 'error') { best = r[j].transcript; break; } }
          heard(best);                             // собственный ответ программы отсеивается по тексту, остальное записывается
        } else status(r[0].transcript);
      }
    };
    rec.onerror = function (ev) {
      if (ev.error === 'network' && canOffline && wantMic) { rec.onend = null; engine = 'offline'; setEngineLabel(); status('Нет интернета — перешёл на распознавание без интернета'); startOffline(); return; }
      if (ev.error === 'not-allowed' || ev.error === 'network') { wantMic = false; keepAwake(false); } status(ev.error === 'not-allowed' ? 'Нет доступа к микрофону' : ev.error === 'network' ? 'Нет интернета для распознавания: переключите голос на «без интернета» или введите текстом' : ''); };
    rec.onend = function () { if (wantMic) setTimeout(function () { if (wantMic) startOnline(); }, 250); else micState(false); };
    try { rec.start(); } catch (e) { wantMic = false; micState(false); keepAwake(false); }
  }
  $('#mic').addEventListener('click', function () {
    if (wantMic) { wantMic = false; if (rec) { try { rec.stop(); } catch (e) {} rec = null; } stopOffline(); micState(false); keepAwake(false); status(''); return; }
    if (engine === 'online' && !SR) { status('Этот браузер не распознаёт речь через интернет. Включите в меню «без интернета» или вводите текстом.'); return; }
    wantMic = true; micState(true); keepAwake(true); persistOnce();
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (engine === 'offline') startOffline(); else startOnline();
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-act="engine"]')) return;
    if (!canOffline && engine === 'online') { alert('Голос без интернета работает, когда программа открыта по ссылке (с сайта), а не из файла.'); return; }
    engine = engine === 'offline' ? 'online' : 'offline'; localStorage.setItem(KEY + '-engine2', engine); setEngineLabel();
  });
  setEngineLabel(); setVoiceLabel();
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () {});

  load(); render();
  if (window.innerWidth >= 1000) { document.body.classList.add('pc'); render(); }
})();
