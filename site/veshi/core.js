// «Где лежит» — разбор фраз, поиск вещей и работа с данными. Без ИИ и без интернета.
// Работает и в браузере (window.GL), и в Node для проверок (require).
(function (root) {
  'use strict';
  var DATA_VERSION = 3;

  // ---------- слова ----------
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/[ʼ’'`]/g, '')   // м'яч → мяч
      .replace(/[^a-zа-яіїєґ0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function rawWords(s) { var n = norm(s); return n ? n.split(' ') : []; }
  // числительные — цифрами, чтобы «ключ на десять» и «ключ на 10» были одним и тем же
  var NUM = {ноль: 0, один: 1, одна: 1, одну: 1, одно: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10,
    одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
    двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100};
  function words(s) {
    var w = rawWords(s), out = [], prev = null, i, n;
    for (i = 0; i < w.length; i++) {
      n = Object.prototype.hasOwnProperty.call(NUM, w[i]) ? NUM[w[i]] : null;
      if (n === null) { out.push(w[i]); prev = null; continue; }
      if (prev !== null && ((prev > 0 && prev % 100 === 0 && n < 100) || (prev % 10 === 0 && prev % 100 >= 20 && n < 10))) { prev += n; out[out.length - 1] = String(prev); }
      else { prev = n; out.push(String(n)); }
    }
    return out;
  }
  // слова, которые в поиске ничего не значат
  var STOP = {};
  ('что чего где мой моя мое мои моего моей мою лежит лежат лежал лежала лежали находится находятся найди найти найду ищу искать поищи покажи есть у меня мне нас а в во на с со из и или то это эта этот там тут здесь ' +
   'пожалуйста подскажи скажи куда такой такая такое вещь вещи наш наша наше наши какой какая где-то все всех ли же бы не нибудь когда-то я ты он она мы они был была были будет еще уже вот ну ' +
   'от для по к до без про над под за об о при ' +
   'де мій моє мої лежить лежать знайди є з із та і й це ця цей будь ласка що куди').split(' ').forEach(function (w) { STOP[w] = 1; });
  function keyWords(s) { return words(s).filter(function (w) { return !STOP[w]; }); }

  // ---------- основы слов ----------
  // окончания на гласную убираем всегда; окончания на согласную («ом», «ов», «ей») — только как запасной вариант,
  // иначе «альбом» превращается в «альб», а «герой» в «гер»
  var SAFE = ['иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ові', 'еві', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ою', 'ею', 'ия', 'ья', 'ье', 'ьи', 'ию', 'ью', 'ої', 'а', 'я', 'о', 'е', 'ы', 'и', 'у', 'ю', 'ь', 'і', 'ї', 'є'];
  var AMBIG = ['иях', 'иям', 'ием', 'ией', 'ах', 'ях', 'ам', 'ям', 'ом', 'ем', 'ов', 'ев', 'ей', 'ой', 'ий', 'ый', 'ым', 'им', 'ых', 'их', 'ів', 'їв', 'ій', 'ім'];
  var VOW = 'аеёиоуыэюяіїє';
  // беглая гласная: носок/носки, коробок/коробка, ложек/ложка
  function fleeting(s) { return s.length >= 5 && VOW.indexOf(s.charAt(s.length - 3)) < 0 && /[ое]к$/.test(s) ? s.slice(0, -2) + 'к' : s; }
  var FORMS = {};
  function forms(w) {
    var f = FORMS[w];
    if (f) return f;
    var s = w, alts = [], i, e;
    if (/[а-яіїєґ]/.test(w) && w.length > 3) {
      for (i = 0; i < SAFE.length; i++) { e = SAFE[i]; if (w.length - e.length >= 3 && w.slice(-e.length) === e) { s = w.slice(0, -e.length); break; } }
      if (s === w) {
        for (i = 0; i < AMBIG.length; i++) { e = AMBIG[i]; if (w.length - e.length >= 3 && w.slice(-e.length) === e) { alts.push(w.slice(0, -e.length)); break; } }
        if (w.slice(-1) === 'й' && w.length >= 4) alts.push(w.slice(0, -1));
      }
    }
    var all = [fleeting(s)];
    alts.forEach(function (a) { a = fleeting(a); if (all.indexOf(a) < 0) all.push(a); });
    var min = all[0];
    all.forEach(function (a) { if (a.length < min.length) min = a; });
    f = FORMS[w] = {s: all[0], all: all, min: min};
    return f;
  }
  function stem(w) { return forms(w).min; }
  function stems(s) { return keyWords(s).map(stem); }

  // похожие названия одной вещи, в том числе по-украински
  var SYN_GROUPS = [
    'крестообразная крестовая крестовой крест филипс phillips ph хрестова хрестоподібна',
    'плоская шлицевая прямая',
    'рубашка сорочка', 'футболка майка', 'штаны брюки штани', 'кофта свитер джемпер светр', 'куртка ветровка',
    'удлинитель переноска пилот тройник подовжувач', 'плоскогубцы пассатижи плоскогубці', 'болгарка ушм',
    'фонарь фонарик ліхтар ліхтарик', 'ведро ведерко відро', 'аптечка лекарства таблетки ліки', 'зарядка зарядное зарядник',
    'документы бумаги документи', 'изолента изоляционная ізострічка', 'шуруповерт дрель-шуруповерт', 'стремянка лестница драбина',
    'кисть кисточка пензель пензлик', 'ключи ключ', 'нож ножик ніж', 'кастрюля кастрюлька каструля', 'сковорода сковородка пательня',
    'одеяло плед ковдра', 'шапка шапочка', 'носки носочки шкарпетки', 'обувь ботинки туфли взуття черевики', 'игрушки игрушка іграшки іграшка',
    'гирлянда гирлянды гірлянда', 'провод кабель шнур дріт', 'отвертка викрутка', 'гвозди цвяхи', 'полотенце рушник', 'перчатки рукавички рукавиці',
    'зонт зонтик парасолька', 'чемодан валіза', 'кошелек гаманець', 'очки окуляри', 'утюг праска', 'краска фарба', 'деньги гроші наличные готівка',
    'елка ялинка', 'тетрадь зошит', 'карандаш олівець', 'бумага папір', 'рюкзак наплічник', 'часы годинник', 'зеркало дзеркало', 'ковер килим',
    'простыня простирадло', 'полка полиця', 'шкаф шафа', 'стол стіл', 'стул стілець', 'кровать ліжко', 'подвал підвал погреб', 'кладовка кладовая комора чулан',
    'ванная ванна', 'чердак горище', 'иголка игла голка', 'ножницы ножиці', 'молоток молоточек', 'коробка ящик коробок', 'сумка сумочка', 'банка баночка'
  ];
  var SYN = {};
  SYN_GROUPS.forEach(function (g, i) { g.split(' ').forEach(function (w) { forms(norm(w)).all.forEach(function (f) { if (!SYN[f]) SYN[f] = 'g' + i; }); }); });

  // расстояние Левенштейна с ранним выходом
  function lev(a, b, max) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i]; var best = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  function allowed(n) { return n >= 8 ? 2 : n >= 4 ? 1 : 0; }
  var synCache = {};
  function synOf(w) {
    if (w in synCache) return synCache[w];
    var f = forms(w), g = null, i, k, m;
    for (i = 0; i < f.all.length && !g; i++) g = SYN[f.all[i]] || null;
    if (!g && f.s.length >= 6) for (k in SYN) { m = allowed(Math.min(k.length, f.s.length)); if (k.length >= 6 && lev(f.s, k, m) <= m) { g = SYN[k]; break; } }
    return (synCache[w] = g);
  }
  function lcp(a, b) { var i = 0; while (i < a.length && a[i] === b[i]) i++; return i; }

  // насколько слово запроса q похоже на слово вещи t, 0…1. От 0.95 — «то же самое слово», ниже — «похоже».
  var scoreCache = {}, scoreCount = 0;
  function tokScore(q, t) {
    if (!q || !t) return 0;
    if (q === t) return 1;
    var key = q + '|' + t, v = scoreCache[key];
    if (v !== undefined) return v;
    if (scoreCount++ > 200000) { scoreCache = {}; scoreCount = 0; }
    return (scoreCache[key] = tokScore0(q, t));
  }
  function tokScore0(q, t) {
    var a = forms(q), b = forms(t), i;
    for (i = 0; i < a.all.length; i++) if (b.all.indexOf(a.all[i]) >= 0) return 1;
    var g = synOf(q);
    if (g && g === synOf(t)) return 0.95;
    if (/^\d+$/.test(q) || /^\d+$/.test(t)) return 0;                       // числа сравниваем только точно
    var qs = a.s, ts = b.s;
    if (qs.length >= 3 && ts.indexOf(qs) === 0) return 0.9;                  // «крест» → «крестообразная»
    for (i = 1; i < a.all.length; i++) if (a.all[i].length >= 5 && ts.indexOf(a.all[i]) === 0) return 0.9;
    if (ts.length >= 3 && qs.indexOf(ts) === 0) return 0.8;                  // «отверточка» → «отвертка»
    var m = allowed(Math.min(qs.length, ts.length)), d;
    if (m) { d = lev(qs, ts, m); if (d <= m) return d === 1 ? 0.75 : 0.6; }  // опечатка или ослышка
    if ((a.min !== qs || b.min !== ts) && a.min.length >= 5 && b.min.length >= 5) {
      m = allowed(Math.min(a.min.length, b.min.length)); d = lev(a.min, b.min, m);
      if (d <= m) return d === 1 ? 0.75 : 0.6;
    }
    if (qs.length >= 4 && ts.length > qs.length && lev(qs, ts.slice(0, qs.length), 1) <= 1) return 0.65;  // начало слова с опечаткой
    var c = lcp(qs, ts);
    if (c >= 5 && c >= 0.7 * Math.min(qs.length, ts.length)) return 0.6;     // «молоточек» ~ «молоток»
    return 0;
  }
  function best(q, list, w) {
    var b = 0;
    for (var i = 0; i < list.length; i++) { var s = tokScore(q, list[i]) * w; if (s > b) b = s; }
    return b;
  }
  // похоже на прилагательное («синяя», «зимний», «крестообразную»)
  function isAdj(w) { return w.length > 4 && /(ая|яя|ый|ий|ой|ое|ее|ые|ие|ую|юю|ого|его|ому|ему|ым|им|ых|их)$/.test(w); }

  // ---------- данные ----------
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function emptyData() { return {v: DATA_VERSION, rooms: [], places: [], items: [], wanted: [], fixes: {w: {}, p: {}}, deleted: {}, meta: {}}; }
  function byId(list) { var m = {}; list.forEach(function (x) { m[x.id] = x; }); return m; }
  // цепочка мест от верхнего к вложенному: [Шкаф, Синяя коробка]
  function index(data) {
    var P = byId(data.places), R = byId(data.rooms);
    function chain(pl) { var out = [], g = 0; while (pl && g++ < 20) { out.unshift(pl); pl = pl.parentId ? P[pl.parentId] : null; } return out; }
    return {P: P, R: R, chain: chain, loc: function (placeId) {
      var pl = P[placeId], ch = pl ? chain(pl) : [];
      return {place: pl || {id: null, name: '?'}, room: (pl && R[pl.roomId]) || {id: null, name: '?'}, path: ch.length ? ch.map(function (x) { return x.name; }) : ['?']};
    }};
  }
  function childrenOf(data, placeId) {
    var out = [], add = function (id, g) { data.places.forEach(function (p) { if (p.parentId === id && g < 20) { out.push(p); add(p.id, g + 1); } }); };
    add(placeId, 0);
    return out;
  }
  var OKID = /^[A-Za-z0-9_-]{1,40}$/;
  function str(v, d) { return typeof v === 'string' ? v : (v == null ? (d || '') : String(v)); }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  // приводит данные любой прежней версии (и из файла копии) к текущему виду; чинит ссылки в никуда
  function normalizeData(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('это не записи «Где лежит»');
    var now = Date.now(), problems = [], out = emptyData(), map = {}, seen = {};
    function id(old) {
      var k = str(old);
      if (map[k]) return map[k];
      var n = OKID.test(k) && !seen[k] ? k : uid();
      seen[n] = 1; map[k] = n;
      return n;
    }
    function arr(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : []; }
    out.meta = d.meta && typeof d.meta === 'object' && !Array.isArray(d.meta) ? d.meta : {};
    arr(d.rooms).forEach(function (r) {
      out.rooms.push({id: id(r.id), name: str(r.name).trim() || 'Без названия', note: str(r.note), created: num(r.created, now), updated: num(r.updated, num(r.created, now))});
    });
    var roomIds = byId(out.rooms), lostRoom = null, lostPlace = null;
    function getLostRoom() { if (!lostRoom) { lostRoom = {id: uid(), name: 'Без помещения', note: '', created: now, updated: now}; out.rooms.push(lostRoom); roomIds[lostRoom.id] = lostRoom; } return lostRoom; }
    arr(d.places).forEach(function (p) {
      var rid = map[str(p.roomId)];
      if (!rid || !roomIds[rid]) { rid = getLostRoom().id; problems.push('место «' + str(p.name) + '» было без помещения'); }
      out.places.push({id: id(p.id), roomId: rid, parentId: p.parentId ? str(p.parentId) : null, name: str(p.name).trim() || 'Без названия', note: str(p.note), photo: !!p.photo,
        created: num(p.created, now), updated: num(p.updated, num(p.created, now))});
    });
    var P = byId(out.places);
    out.places.forEach(function (p) { p.parentId = p.parentId && map[p.parentId] && P[map[p.parentId]] ? map[p.parentId] : null; });
    out.places.forEach(function (p) {            // вложенность: родитель в том же помещении и без колец
      if (!p.parentId) return;
      var x = P[p.parentId], g = 0;
      while (x && x !== p && g++ < 20) x = x.parentId ? P[x.parentId] : null;
      if (x === p || g >= 20 || P[p.parentId].roomId !== p.roomId) p.parentId = null;
    });
    arr(d.items).forEach(function (it) {
      var name = str(it.name).trim();
      if (!name) return;
      var pid = map[str(it.placeId)];
      if (!pid || !P[pid]) {
        if (!lostPlace) { lostPlace = {id: uid(), roomId: getLostRoom().id, parentId: null, name: 'Без места', note: '', photo: false, created: now, updated: now}; out.places.push(lostPlace); P[lostPlace.id] = lostPlace; }
        pid = lostPlace.id; problems.push('вещь «' + name + '» была без места');
      }
      var lent = it.lent && typeof it.lent === 'object' ? {to: str(it.lent.to), at: num(it.lent.at, now)} : null;
      out.items.push({id: id(it.id), placeId: pid, name: name, aliases: (Array.isArray(it.aliases) ? it.aliases : []).map(function (a) { return str(a).trim(); }).filter(Boolean),
        note: str(it.note), qty: num(it.qty, 0) > 1 ? Math.round(it.qty) : null, photo: !!it.photo, lent: lent,
        created: num(it.created, now), updated: num(it.updated, num(it.created, now)),
        history: (Array.isArray(it.history) ? it.history : []).filter(function (h) { return h && typeof h === 'object'; }).map(function (h) { return {at: num(h.at, now), from: map[str(h.from)] || null}; }).filter(function (h) { return h.from && P[h.from]; }).slice(-10)});
    });
    arr(d.wanted).forEach(function (w) { var n = str(w.name).trim(); if (n) out.wanted.push({id: id(w.id), name: n, created: num(w.created, now)}); });
    var fx = d.fixes && typeof d.fixes === 'object' ? d.fixes : {};
    ['w', 'p'].forEach(function (k) { var src = fx[k] && typeof fx[k] === 'object' ? fx[k] : {}; Object.keys(src).forEach(function (a) { if (typeof src[a] === 'string' && src[a]) out.fixes[k][a] = src[a]; }); });
    var del = d.deleted && typeof d.deleted === 'object' ? d.deleted : {};
    Object.keys(del).forEach(function (k) { if (OKID.test(k) && typeof del[k] === 'number' && now - del[k] < 400 * 86400000) out.deleted[k] = del[k]; });
    return {data: out, problems: problems, from: num(d.v, 1)};
  }
  function key(s) { return words(s).join(' '); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  // объединяет записи из копии с текущими: ничего не удаляет, из двух версий одной вещи берёт более свежую
  function mergeData(cur, inc) {
    var st = {rooms: 0, places: 0, items: 0, updated: 0, same: 0};
    var rmap = {}, pmap = {};
    var R = byId(cur.rooms);
    inc.rooms.forEach(function (r) {
      var t = R[r.id] || cur.rooms.filter(function (x) { return key(x.name) === key(r.name); })[0];
      if (!t) { t = clone(r); cur.rooms.push(t); R[t.id] = t; st.rooms++; }
      else if (t.id === r.id && r.updated > t.updated) { t.name = r.name; t.note = r.note; t.updated = r.updated; }
      rmap[r.id] = t.id;
    });
    var P = byId(cur.places), incP = byId(inc.places), order = [], done = {};
    function visit(p, g) { if (done[p.id] || g > 20) return; if (p.parentId && incP[p.parentId]) visit(incP[p.parentId], g + 1); done[p.id] = 1; order.push(p); }
    inc.places.forEach(function (p) { visit(p, 0); });            // родители раньше вложенных
    order.forEach(function (p) {
      var rid = rmap[p.roomId], par = p.parentId ? pmap[p.parentId] || null : null;
      var t = P[p.id] || cur.places.filter(function (x) { return x.roomId === rid && (x.parentId || null) === par && key(x.name) === key(p.name); })[0];
      if (!t) { t = clone(p); t.roomId = rid; t.parentId = par; cur.places.push(t); P[t.id] = t; st.places++; }
      else if (t.id === p.id && p.updated > t.updated) { t.name = p.name; t.note = p.note; t.roomId = rid; t.parentId = par; t.photo = t.photo || p.photo; t.updated = p.updated; }
      else if (p.photo && !t.photo) t.photo = true;
      pmap[p.id] = t.id;
    });
    var I = byId(cur.items);
    inc.items.forEach(function (it) {
      var pid = pmap[it.placeId], t = I[it.id];
      if (cur.deleted[it.id] && cur.deleted[it.id] >= it.updated) { st.same++; return; }   // здесь её удалили позже, чем записали там
      if (t) {
        if (it.updated > t.updated) { var c = clone(it); c.placeId = pid; c.history = fixHistory(c.history); Object.keys(c).forEach(function (k) { t[k] = c[k]; }); st.updated++; } else st.same++;
        return;
      }
      if (cur.items.some(function (x) { return x.placeId === pid && key(x.name) === key(it.name); })) { st.same++; return; }
      t = clone(it); t.placeId = pid; t.history = fixHistory(t.history);
      cur.items.push(t); I[t.id] = t; st.items++;
    });
    function fixHistory(h) { return (h || []).map(function (x) { return {at: x.at, from: pmap[x.from] || null}; }).filter(function (x) { return x.from; }); }
    inc.wanted.forEach(function (w) {
      if (!cur.wanted.some(function (x) { return key(x.name) === key(w.name); }) && !cur.items.some(function (x) { return key(x.name) === key(w.name); })) cur.wanted.push(clone(w));
    });
    ['w', 'p'].forEach(function (k) { Object.keys(inc.fixes[k]).forEach(function (a) { if (!cur.fixes[k][a]) cur.fixes[k][a] = inc.fixes[k][a]; }); });
    Object.keys(inc.deleted).forEach(function (k) { if (!cur.deleted[k] || cur.deleted[k] < inc.deleted[k]) cur.deleted[k] = inc.deleted[k]; });
    cur.items = cur.items.filter(function (x) { return !(cur.deleted[x.id] && cur.deleted[x.id] >= x.updated); });
    return {stats: st, placeMap: pmap, itemIds: byId(cur.items)};
  }
  // таблица для Excel и Numbers: разделитель «;», текст в кавычках
  function toCSV(data) {
    var ix = index(data), rows = [['Помещение', 'Место', 'Вещь', 'Количество', 'Заметка', 'Другие названия', 'Отдано', 'Изменено']];
    function q(v) { v = String(v == null ? '' : v); return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    data.items.map(function (it) { var l = ix.loc(it.placeId); return {it: it, l: l, k: l.room.name + ' \u0001' + l.path.join(' \u0001') + ' \u0001' + it.name}; })
      .sort(function (a, b) { return a.k.localeCompare(b.k, 'ru'); })
      .forEach(function (r) {
        var it = r.it, d = new Date(it.updated || it.created || 0);
        rows.push([r.l.room.name, r.l.path.join(' / '), it.name, it.qty || '', it.note || '', (it.aliases || []).join(', '), it.lent ? it.lent.to || 'да' : '',
          d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2)]);
      });
    return '﻿' + rows.map(function (r) { return r.map(q).join(';'); }).join('\r\n') + '\r\n';
  }

  // ---------- поиск ----------
  var memo = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function itemTokens(it) {
    var src = it.name + '\u0001' + (it.aliases || []).join(' ') + '\u0001' + (it.note || '') + '\u0001' + (it.qty || '');
    var c = memo && memo.get(it);
    if (c && c.src === src) return c;
    var nameT = keyWords(it.name);
    c = {src: src, nameT: nameT, nameAdj: nameT.map(isAdj), extraT: keyWords((it.aliases || []).join(' ') + (it.qty > 1 ? ' ' + it.qty : '')), noteT: keyWords(it.note || '')};
    if (memo) memo.set(it, c);
    return c;
  }
  // поиск вещей: {items: [{item, place, room, path, score, sure}], places, rooms, sure}
  // sure = «это точно она»: главное слово совпало целиком, и ни одно слово запроса не осталось без пары
  function search(data, query) {
    var q = keyWords(query), res = {items: [], places: [], rooms: [], q: q, sure: false};
    if (!q.length) return res;
    var ix = index(data), qAdj = q.map(isAdj), qHasNoun = qAdj.indexOf(false) >= 0, locCache = {}, out = [];
    data.items.forEach(function (it) {
      var T = itemTokens(it), L = locCache[it.placeId];
      if (!L) { L = locCache[it.placeId] = ix.loc(it.placeId); L.tok = keyWords(L.room.name + ' ' + L.path.join(' ')); }
      var sum = 0, nameHit = 0, nounAny = 0, exact = 0, miss = 0, used = {};
      q.forEach(function (w, k) {
        var bn = 0, i, s;
        for (i = 0; i < T.nameT.length; i++) { s = tokScore(w, T.nameT[i]); if (s >= 0.6) used[i] = 1; if (s > bn) bn = s; }
        var sName = Math.max(bn, best(w, T.extraT, 1));
        s = Math.max(sName, best(w, T.noteT, 0.6), best(w, L.tok, 0.5));
        // точным считаем совпадение главного слова: «синяя папка» не должна уверенно находить «синюю шапку»
        if (sName >= 0.6) { nameHit++; if (!qAdj[k]) nounAny++; if (sName >= 0.95 && (!qAdj[k] || !qHasNoun)) exact++; }
        if (s < 0.45) miss++;
        sum += s;
      });
      if (!nameHit) return;
      // «синяя кепка» не должна находить «синюю рубашку»: совпало только прилагательное, а главное слово другое
      if (qHasNoun && !nounAny && T.nameT.some(function (t, i) { return !used[i] && !T.nameAdj[i]; })) return;
      var usedN = Object.keys(used).length, score = sum / q.length + 0.1 * (usedN / Math.max(1, T.nameT.length));
      if (score < 0.45) return;
      out.push({item: it, place: L.place, room: L.room, path: L.path, score: score, sure: exact > 0 && miss === 0});
    });
    out.sort(function (a, b) { return (b.sure ? 1 : 0) - (a.sure ? 1 : 0) || b.score - a.score || (b.item.updated || 0) - (a.item.updated || 0); });
    // если есть уверенное или очень хорошее совпадение — хвост слабых не показываем
    if (out.length && (out[0].sure || out[0].score >= 0.9)) { var top = out[0].score; out = out.filter(function (r) { return r.sure || r.score >= top - 0.35; }); }
    res.items = out.slice(0, 20);
    res.sure = !!(out[0] && out[0].sure);
    res.places = findPlaces(data, query).filter(function (p) { return p.score >= 0.75 && !p.roomOnly; }).slice(0, 3);
    res.rooms = findRooms(data, query).filter(function (r) { return r.score >= 0.75; }).slice(0, 3);
    return res;
  }

  // места хранения по словам («гараж стеллаж», «синяя коробка в шкафу»)
  function findPlaces(data, text) {
    var q = keyWords(text);
    if (!q.length) return [];
    var ix = index(data), out = [];
    data.places.forEach(function (pl) {
      var ch = ix.chain(pl), rm = ix.R[pl.roomId] || {name: ''};
      var pT = keyWords(pl.name), cT = keyWords(rm.name + ' ' + ch.slice(0, -1).map(function (x) { return x.name; }).join(' ')), sum = 0, hitP = 0;
      q.forEach(function (w) {
        var a = best(w, pT, 1), b = best(w, cT, 1);
        if (a >= 0.6) hitP++;
        sum += Math.max(a, b);
      });
      var score = sum / q.length;
      if (hitP && pT.length) score += 0.1 * Math.min(1, hitP / pT.length);
      if (!hitP) score -= 0.25;                   // названо только помещение или шкаф, а не само место
      if (score >= 0.4) out.push({place: pl, room: rm, path: ch.map(function (x) { return x.name; }), score: score, roomOnly: !hitP});
    });
    out.sort(function (a, b) { return b.score - a.score || a.path.length - b.path.length; });
    return out;
  }
  function findRooms(data, text) {
    var q = keyWords(text);
    if (!q.length) return [];
    return data.rooms.map(function (rm) {
      var t = keyWords(rm.name), sum = 0;
      q.forEach(function (w) { sum += best(w, t, 1); });
      return {room: rm, score: sum / q.length};
    }).filter(function (r) { return r.score >= 0.6; }).sort(function (a, b) { return b.score - a.score; });
  }
  // насколько уверенно текст называет известное место или помещение
  function placeScore(data, text) {
    if (!data) return 0;
    var ps = findPlaces(data, text), rs = findRooms(data, text), a = 0;
    for (var i = 0; i < ps.length; i++) if (!ps[i].roomOnly) { a = ps[i].score; break; }
    return Math.max(a, rs.length ? rs[0].score : 0);
  }

  // запомнить, как ещё назвали вещь (самообучение)
  function learn(item, query) {
    var nameT = keyWords(item.name).concat(keyWords((item.aliases || []).join(' ')));
    var add = keyWords(query).filter(function (w) { return w.length >= 3 && !nameT.some(function (t) { return tokScore(w, t) >= 0.9; }); });
    if (!add.length) return false;
    item.aliases = (item.aliases || []).concat([add.join(' ')]);
    return true;
  }

  // ---------- исправления услышанного ----------
  // человек поправил руками то, что услышала программа: запоминаем замену слова (или всей фразы)
  function fixLearn(fixes, heard, corrected) {
    var h = rawWords(heard), c = rawWords(corrected), out = [], i;
    if (!h.length || !c.length || h.join(' ') === c.join(' ')) return out;
    if (h.length === c.length) {
      var diff = [];
      for (i = 0; i < h.length; i++) if (h[i] !== c[i]) diff.push(i);
      if (diff.length <= 2) { diff.forEach(function (k) { fixes.w[h[k]] = c[k]; out.push({from: h[k], to: c[k]}); }); return out; }
    }
    fixes.p[h.join(' ')] = c.join(' ');
    out.push({from: h.join(' '), to: c.join(' '), phrase: true});
    return out;
  }
  function fixApply(fixes, text) {
    var w = rawWords(text), changed = [];
    if (!fixes || !w.length) return {text: text, changed: changed};
    var p = fixes.p && fixes.p[w.join(' ')];
    if (p) return {text: p, changed: [{from: w.join(' '), to: p, phrase: true}]};
    var out = w.map(function (x) { var f = fixes.w && fixes.w[x]; if (f) { changed.push({from: x, to: f}); return f; } return x; });
    return changed.length ? {text: out.join(' '), changed: changed} : {text: text, changed: changed};
  }

  // ---------- разбор того, что надиктовано ----------
  function cap(s) { s = String(s).trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function clean(s) {
    return String(s).replace(/^[\s,.;:!?—–-]+|[\s,.;:!?—–-]+$/g, '')
      .replace(/^(а\s+)?(тут|здесь|там)?\s*(лежит|лежат|стоит|стоят|висит|висят|хранится|хранятся|есть)\s+/i, '')
      .replace(/^(а\s+)?(тут|здесь|там|также|ещё|еще|и)\s+/i, '')
      .replace(/\s+/g, ' ').trim();
  }
  // «молоток, отвёртка и клей» → три вещи
  function splitItems(text) {
    return String(text).split(/[,;\n]+|\.(?!\d)|\s+(?:и|а также|также|ещё|еще|плюс|та|і)\s+/i)
      .map(clean).filter(function (s) { return s && !STOP[norm(s)]; }).map(cap);
  }
  // «три банки краски» → {name: 'Банки краски', qty: 3}; «5 метров провода» и «ключ на 10» не трогаем
  var UNITS = /^(мм|см|м|метр\S*|кг|г|гр|грамм\S*|л|литр\S*|мл|в|вольт\S*|вт|ватт\S*|а|ампер\S*|дюйм\S*|шт|штук\S*|х|x|на|из|по|для|от)$/;
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  // число в начале: «3», «три», «двадцать пять», «сто двадцать» → [число, сколько слов оно заняло]
  function leadNum(tok) {
    var a = norm(tok[0] || ''), b, c, n, used = 1;
    if (/^\d{1,3}$/.test(a)) return [+a, 1];
    if (!has(NUM, a)) return null;
    n = NUM[a]; b = norm(tok[1] || '');
    if (has(NUM, b) && ((n === 100 && NUM[b] > 0 && NUM[b] < 100) || (n >= 20 && n < 100 && n % 10 === 0 && NUM[b] > 0 && NUM[b] < 10))) {
      n += NUM[b]; used = 2; c = norm(tok[2] || '');
      if (n > 100 && n % 10 === 0 && n % 100 >= 20 && has(NUM, c) && NUM[c] > 0 && NUM[c] < 10) { n += NUM[c]; used = 3; }
    }
    return [n, used];
  }
  function parseQty(name) {
    var tok = String(name).trim().split(/\s+/), ln = leadNum(tok);
    if (!ln || tok.length <= ln[1]) return {name: cap(name), qty: null};
    var n = ln[0], second = norm(tok[ln[1]]);
    if (n < 2 || n > 999 || UNITS.test(second) || second.length < 3 || /^\d/.test(second)) return {name: cap(name), qty: null};
    return {name: cap(tok.slice(ln[1]).join(' ')), qty: n};
  }

  // «Гараж, стеллаж: молоток, клей. Полка верхняя: фонарик» и «Гараж, шкаф, синяя коробка: гвозди»
  // блоки {room, path, items}; room = null и path = null — «текущее»; headOnly — перед двоеточием было одно название
  function parseAdd(text) {
    var blocks = [], cur = {room: null, path: null, items: []};
    function push() { if (cur.items.length) blocks.push(cur); }
    String(text).split(/\n+|(?:[.!?;](?!\d))/).forEach(function (sent) {
      sent = sent.trim(); if (!sent) return;
      var m, c = sent.indexOf(':');
      if (c >= 0) {
        var hp = sent.slice(0, c).split(',').map(clean).filter(Boolean).map(cap);
        push();
        if (hp.length >= 2) cur = {room: hp[0], path: hp.slice(1), items: []};
        else cur = {room: cur.room, path: hp[0] ? [hp[0]] : cur.path, items: [], headOnly: !!hp[0]};
        cur.items = splitItems(sent.slice(c + 1));
      } else if ((m = sent.match(/^(?:помещение|комната|приміщення|кімната)\s+(.+)$/i))) {
        push(); cur = {room: cap(clean(m[1])), path: null, items: []};
      } else if ((m = sent.match(/^(?:место|мебель|місце)\s+(.+)$/i))) {
        push(); cur = {room: cur.room, path: [cap(clean(m[1]))], items: []};
      } else {
        cur.items = cur.items.concat(splitItems(sent));
      }
    });
    push();
    return blocks;
  }

  // ---------- команды ----------
  var PREP = {'в': 1, 'во': 1, 'на': 1, 'под': 1, 'за': 1, 'у': 1, 'возле': 1, 'около': 1};
  var VERB = {
    move: 'переложил[аи]?|переложи|переложить|перен[её]с(?:ла|ли)?|перенеси|перев[её]з(?:ла|ли)?|перевези|переставил[аи]?|переставь|перевесил[аи]?|убрал[аи]?|убери|отн[её]с(?:ла|ли)?|отнеси|переклав|переклала|переклади|переніс|прибрав|прибрала|відніс|віднесла',
    add: 'положил[аи]?|положи|добавь|добавить|запиши|записать|поставил[аи]?|поставь|повесил[аи]?|повесь|спрятал[аи]?|сложил[аи]?|закинул[аи]?|поклав|поклала|поклади|додай|поставив|повісив|повісила|сховав|сховала',
    remove: 'удали|удалить|выбросил[аи]?|выкинул[аи]?|выброси|выкинь|продал[аи]?|сломал[аи]?|больше нет|нет больше|видали|викинув|викинула|продав|продала',
    lost: 'потерял[аи]?|загубив|загубила',
    lend: 'отдал[аи]?|одолжил[аи]?|віддав|віддала|позичив|позичила',
    back: 'вернул[аи]?|вернули|забрал[аи]?|повернув|повернула|повернули|забрав|забрала'
  };
  var RX = {};
  Object.keys(VERB).forEach(function (k) { RX[k] = new RegExp('^(?:я\\s+)?(?:' + VERB[k] + ')\\s+(.+)$', 'i'); });
  var RX_BACK2 = new RegExp('^(?:мне\\s+|нам\\s+)?(?:\\S+\\s+){0,2}(?:' + VERB.back + ')\\s+(.+)$', 'i');
  var RX_LIST = /^(?:а\s+)?(?:что|чего|що)\s+(?:у\s+(?:меня|нас)\s+)?(?:(?:лежит|лежат|есть|хранится|хранятся|находится|лежить|є)\s+)?(?:в|во|на|под|за|у)\s+(.+)$/i;
  var RX_SHOW = /^(?:покажи|открой|открыть|список|перечисли|відкрий)\s+(.+)$/i;
  var RX_LENT = /^(?:что|кому|що)\s+(?:я\s+)?(?:отдал[аи]?|одолжил[аи]?|віддав|віддала|позичив)$|^(?:что\s+)?отдано$/i;
  var RX_UNDO = /^(?:отмена|отмени|отменить|верни как было|скасуй|скасувати)$/i;

  // слова, которыми обычно называют помещение или место хранения
  var LOCW = {};
  ('прихожая ванная гостиная детская кладовая кладовка кухня спальня коридор балкон лоджия гараж подвал погреб сарай чердак кабинет зал туалет мастерская баня дача веранда терраса комната чулан ' +
   'шкаф шкафчик полка полочка ящик комод стеллаж тумбочка тумба коробка антресоль стол стена угол углу пол сейф сундук вешалка крючок подоконник ' +
   'передпокій вітальня комора горище шафа полиця стелаж підвал кімната').split(' ').forEach(function (x) { forms(norm(x)).all.forEach(function (f) { LOCW[f] = 1; }); });
  // эти слова называют место? «прихожую» и «верхнюю полку» — да, «10» и «телефон» — нет
  function locLike(seg, data) {
    var ws = rawWords(seg), i, j, f;
    if (!ws.length || /^\d/.test(ws[0])) return false;
    for (i = 0; i < ws.length; i++) { f = forms(ws[i]).all; for (j = 0; j < f.length; j++) if (LOCW[f[j]]) return true; }
    return placeScore(data, seg) >= 0.75;
  }
  // делит «ключ на 10 в гараж» на вещь и место: место — то, что похоже на уже известное
  function splitWhatTo(rest, data) {
    var w = String(rest).trim().split(/\s+/), i, k, to;
    if (w.length >= 3 && PREP[norm(w[0])]) {                     // «в гараж лыжи»
      for (k = w.length - 1; k >= 2; k--) { to = w.slice(1, k).join(' '); if (placeScore(data, to) >= 0.75) return {what: clean(w.slice(k).join(' ')), to: clean(to)}; }
      return {what: clean(w.slice(2).join(' ')), to: clean(w[1])};
    }
    var cands = [];
    for (i = 1; i < w.length - 1; i++) if (PREP[norm(w[i])]) cands.push(i);
    if (!cands.length) return null;
    // место начинается с первого предлога, за которым названо помещение или мебель, даже если их ещё нет в записях:
    // «зонт в прихожую на полку» — это «зонт» и «прихожая, полка», а не «зонт в прихожую» на чью-то полку
    for (k = 0; k < cands.length; k++) {
      if (locLike(w.slice(cands[k] + 1, k + 1 < cands.length ? cands[k + 1] : w.length).join(' '), data))
        return {what: clean(w.slice(0, cands[k]).join(' ')), to: clean(w.slice(cands[k] + 1).join(' '))};
    }
    for (k = 0; k < cands.length; k++) { to = w.slice(cands[k] + 1).join(' '); if (placeScore(data, to) >= 0.75) return {what: clean(w.slice(0, cands[k]).join(' ')), to: clean(to)}; }
    return {what: clean(w.slice(0, cands[0]).join(' ')), to: clean(w.slice(cands[0] + 1).join(' '))};
  }
  // все слова названы в вещи? (для «отдал синюю рубашку брату»: где кончается вещь и начинается человек)
  function coversItem(data, text) {
    var q = keyWords(text);
    if (!q.length || !data) return false;
    return data.items.some(function (it) { var T = itemTokens(it), all = T.nameT.concat(T.extraT); return q.every(function (w) { return best(w, all, 1) >= 0.6; }); });
  }
  function splitLend(rest, data) {
    var w = String(rest).trim().split(/\s+/), k;
    for (k = w.length; k >= 1; k--) if (coversItem(data, w.slice(0, k).join(' '))) return {what: clean(w.slice(0, k).join(' ')), to: clean(w.slice(k).join(' '))};
    for (k = w.length - 1; k >= 1; k--) if (coversItem(data, w.slice(-k).join(' '))) return {what: clean(w.slice(-k).join(' ')), to: clean(w.slice(0, -k).join(' '))};
    return {what: clean(rest), to: ''};
  }
  // вещь, названная в команде «положил …», стоит в винительном падеже: «куртку», «синюю рубашку», «крышку на кастрюлю».
  // Записываем её как «Куртка», «Синяя рубашка», «Крышка на кастрюлю»; слова после предлога не трогаем
  var KEEP = {меню: 1, рагу: 1, тату: 1, табу: 1, гуру: 1, какаду: 1, кенгуру: 1, ревю: 1, интервью: 1, авеню: 1, барбекю: 1, фондю: 1, эму: 1};
  var FUNC = {на: 1, от: 1, для: 1, с: 1, со: 1, в: 1, во: 1, под: 1, из: 1, к: 1, по: 1, за: 1, у: 1, без: 1, над: 1, при: 1, про: 1};
  function itemNom(name) {
    var stop = false;
    return String(name).split(' ').map(function (w) {
      var l = w.toLowerCase();
      if (stop || FUNC[l]) { stop = true; return w; }
      if (KEEP[l] || /\d/.test(w) || w.length < 3) return w;
      return w.replace(/ую$/, 'ая').replace(/юю$/, 'яя').replace(/([ие])ю$/, '$1я').replace(/([^аеёиоуыэюя])ю$/, '$1я').replace(/([^аеёиоуыэюя])у$/, '$1а');
    }).join(' ');
  }
  // команда из строки поиска; data нужна, чтобы отличать вещь от места
  function parseCommand(text, data) {
    var t = String(text || '').trim().replace(/[.!?]+$/, ''), m, s;
    if (!t) return {type: 'none'};
    if (RX_UNDO.test(t)) return {type: 'undo'};
    if (RX_LENT.test(t)) return {type: 'lentList'};
    if ((m = t.match(RX_LIST))) return {type: 'list', where: clean(m[1])};
    if ((m = t.match(RX_SHOW)) && placeScore(data, m[1]) >= 0.9) return {type: 'list', where: clean(m[1])};
    if ((m = t.match(RX.move)) && (s = splitWhatTo(m[1], data))) return {type: 'move', what: s.what, to: s.to};
    if ((m = t.match(RX.add)) && (s = splitWhatTo(m[1], data))) return {type: 'addTo', items: splitItems(s.what).map(itemNom), to: s.to};
    if ((m = t.match(RX.remove))) return {type: 'remove', what: clean(m[1])};
    if ((m = t.match(RX.lost))) return {type: 'lost', what: clean(m[1])};
    if ((m = t.match(RX.lend))) { s = splitLend(m[1], data); return {type: 'lend', what: s.what, to: s.to}; }
    if ((m = t.match(RX.back)) || (m = t.match(RX_BACK2))) return {type: 'giveBack', what: clean(m[1])};
    if (t.indexOf(':') > 0) return {type: 'add', blocks: parseAdd(t)};
    return {type: 'search', q: t};
  }

  // ---------- ответ голосом ----------
  function where(r) { return r.room.name + ', ' + r.path.join(', '); }
  function lentText(it, long) {
    if (!it.lent) return '';
    var d = new Date(it.lent.at), date = '';
    try { date = d.toLocaleDateString('ru-RU', {day: 'numeric', month: long ? 'long' : 'short'}); } catch (e) { date = d.getDate() + '.' + (d.getMonth() + 1); }
    return 'отдано' + (it.lent.to ? ': ' + it.lent.to : '') + ', ' + date;
  }
  function one(r) {
    var n = r.item.name + (r.item.qty > 1 ? ', ' + r.item.qty + ' штук' : '');
    return r.item.lent ? n + ' — ' + lentText(r.item, true) + '. Место: ' + where(r) + '.' : n + ' — ' + where(r) + '.';
  }
  function answer(res, query) {
    var it = res.items;
    if (!it.length || (!res.sure && ((res.rooms.length && res.rooms[0].score >= 0.95) || (res.places.length && res.places[0].score >= 0.95)))) {
      var lead = it.length ? 'Вещи с таким названием нет. ' : 'Вещь не нашёл. ';
      if (res.places.length) return lead + 'Есть место: ' + where(res.places[0]) + '.';
      if (res.rooms.length) return lead + 'Есть помещение ' + res.rooms[0].room.name + ', его можно открыть.';
      return 'Не нашёл «' + query + '». Попробуйте назвать по-другому.';
    }
    if (!res.sure) return 'Точно такой вещи нет. Похоже: ' + one(it[0]) + (it.length > 1 ? ' Ещё ' + (it.length - 1) + ' на экране.' : '');
    var sure = it.filter(function (r) { return r.sure; });
    if (sure.length === 1 || sure[0].score - sure[1].score > 0.3) return one(sure[0]);
    var n = Math.min(3, sure.length), s = 'Нашёл ' + sure.length + '. ';
    for (var i = 0; i < n; i++) s += one(sure[i]) + ' ';
    if (sure.length > n) s += 'И ещё ' + (sure.length - n) + ' на экране.';
    return s.trim();
  }

  // «в спальню на комод» → {room: 'Спальня', place: 'Комод'} (догадка для нового места)
  var LOC = {углу: 'угол', шкафу: 'шкаф', полу: 'пол', саду: 'сад', краю: 'край', верху: 'верх', низу: 'низ', ряду: 'ряд', боку: 'бок', балконе: 'балкон', гараже: 'гараж', подвале: 'подвал',
    сарае: 'сарай', коридоре: 'коридор', чердаке: 'чердак', ящике: 'ящик', столе: 'стол', комоде: 'комод', стеллаже: 'стеллаж', шкафчике: 'шкафчик', кухне: 'кухня', спальне: 'спальня',
    кладовке: 'кладовка', полке: 'полка', коробке: 'коробка', тумбочке: 'тумбочка', антресоли: 'антресоль', прихожей: 'прихожая', ванной: 'ванная', гостиной: 'гостиная', детской: 'детская', кладовой: 'кладовая'};
  function nom(w) {
    var l = String(w).toLowerCase();
    if (Object.prototype.hasOwnProperty.call(LOC, l)) return LOC[l];
    return w.replace(/ую$/, 'ая').replace(/юю$/, 'яя').replace(/([^аеиоуыэюя])ю$/, '$1я').replace(/([^аеиоуыэюя][^аеиоуыэюя\s]?)у$/, function (m) { return m.length > 1 ? m.slice(0, -1) + 'а' : m; });
  }
  function guessTarget(text, data) {
    var parts = String(text).split(/\s+(?:в|во|на|под|за|у)\s+/i).map(clean).filter(Boolean);
    function fix(s) { return cap(s.split(' ').map(nom).join(' ')); }
    if (parts.length < 2) return {room: '', place: fix(parts[0] || '')};
    // помещением считаем ту часть, которая похожа на известное помещение; иначе первую
    var ri = 0, known = null;
    if (data) parts.forEach(function (p, i) { var r = findRooms(data, p); if (!known && r.length && r[0].score >= 0.9) { ri = i; known = r[0].room; } });
    return {room: known ? known.name : fix(parts[ri]), place: fix(parts.filter(function (p, i) { return i !== ri; }).join(', '))};
  }

  var GL = {DATA_VERSION: DATA_VERSION, norm: norm, rawWords: rawWords, words: words, keyWords: keyWords, key: key, stem: stem, stems: stems, forms: forms, lev: lev, tokScore: tokScore, isAdj: isAdj,
    uid: uid, emptyData: emptyData, index: index, childrenOf: childrenOf, normalizeData: normalizeData, mergeData: mergeData, toCSV: toCSV,
    search: search, findPlaces: findPlaces, findRooms: findRooms, placeScore: placeScore, learn: learn, fixLearn: fixLearn, fixApply: fixApply,
    splitItems: splitItems, parseQty: parseQty, parseAdd: parseAdd, parseCommand: parseCommand, answer: answer, where: where, lentText: lentText,
    guessTarget: guessTarget, nom: nom, itemNom: itemNom, cap: cap, clean: clean};
  if (typeof module !== 'undefined' && module.exports) module.exports = GL; else root.GL = GL;
})(this);
