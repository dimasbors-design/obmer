// «Вито 638»: расчёты без браузера — связи узла, поиск, источники, геометрия схемы. Проверка: tests/vito-core.js
var CORE = (function () {
  var V = typeof VITO !== 'undefined' ? VITO : require('./engine.js');

  // ---------- связи узла: что входит, что выходит
  function linksOf(id) {
    var out = [];
    V.links.forEach(function (l) {
      if (l[0] === id) out.push({key: l[0] + '>' + l[1], other: l[1], dir: l[4] ? 'both' : 'out', type: l[2], text: l[3]});
      else if (l[1] === id) out.push({key: l[0] + '>' + l[1], other: l[0], dir: l[4] ? 'both' : 'in', type: l[2], text: l[3]});
    });
    return out;
  }
  function faultsOf(id) { // сначала поломки, где узел главный
    var a = [];
    Object.keys(V.faults).forEach(function (k) { var i = V.faults[k].at.indexOf(id); if (i >= 0) a.push([i, k]); });
    return a.sort(function (x, y) { return x[0] - y[0]; }).map(function (x) { return x[1]; });
  }
  function viewsOf(id) { return V.views.filter(function (v) { return v.at[id]; }).map(function (v) { return v.id; }); }
  // предохранители и реле: номер места, на какой вкладке нарисовано, какие питают узел
  function boxOf(id) { return id.indexOf('seat') === 0 ? 'seat' : id.indexOf('dash') === 0 ? 'dash' : id.indexOf('col') === 0 ? 'col' : 'relay'; }
  function slotView(id) { var b = boxOf(id); return V.views.filter(function (v) { return v.box === b; })[0].id; }
  function slotName(id) { var u = V.slots[id]; return u.n || '№ ' + id.replace(/^[a-z]+/, ''); }
  function slotsOf(id) { return Object.keys(V.slots).filter(function (k) { return (V.slots[k].to || []).indexOf(id) >= 0; }); }

  // ---------- источники: «к76» → страница книги, «оп» → обычная практика, остальное → ссылка
  function source(k) {
    var m = /^к(\d+)$/.exec(k);
    if (m) return {t: 'Книга, стр. ' + m[1], kind: 'book', page: +m[1]};
    if (k === 'оп') return {t: 'Обычная практика ремонта, в ваших файлах этого нет', kind: 'use'};
    var s = V.SRC[k];
    return s ? {t: s[0], u: s[1], kind: s[1] ? 'web' : 'file'} : null;
  }

  // ---------- провод «1,5 gr/rt» → сечение, краски, слова «серый с красной полосой»
  function wire(code) {
    var m = /^(?:([\d,]+) )?([a-z]{2})(?:\/([a-z]{2}(?: [a-z]{2})?))?$/.exec(code || ''); if (!m) return null;
    var st = m[3] ? m[3].split(' ') : [], W = V.wires, cs = [m[2]].concat(st);
    if (!cs.every(function (c) { return W[c]; })) return null;
    return {mm: m[1], cs: cs, id: m[2] + (m[3] ? '/' + m[3] : ''), t: W[m[2]][0] + (st.length ? ' с ' + st.map(function (c) { return W[c][1]; }).join(' и ') + (st.length > 1 ? ' полосами' : ' полосой') : '')};
  }
  function pinsOf(id) { return V.pins[id] || []; }
  function wiresOf(col) { // все провода этого основного цвета: где какой
    var out = [];
    Object.keys(V.pins).forEach(function (n) { V.pins[n].forEach(function (g) { g.rows.forEach(function (r) { var w = wire(r[1]); if (w && w.cs[0] === col) out.push({node: n, group: g.t, pin: r[0], w: w, text: r[2]}); }); }); });
    return out.sort(function (a, b) { return a.w.id < b.w.id ? -1 : a.w.id > b.w.id ? 1 : 0; });
  }

  // ---------- поиск обычными словами
  var EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`", RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';
  function norm(s) { return String(s).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim(); }
  function relayout(q) { // «cnfhnth» → «стартер»: забыли переключить раскладку
    return q.toLowerCase().split('').map(function (c) { var i = EN.indexOf(c); return i >= 0 ? RU[i] : c; }).join('');
  }
  var STOP = {'не': 1, 'и': 1, 'в': 1, 'на': 1, 'с': 1, 'у': 1, 'по': 1, 'из': 1, 'под': 1, 'что': 1, 'как': 1, 'где': 1, 'это': 1, 'а': 1, 'то': 1, 'при': 1, 'за': 1, 'от': 1, 'мой': 1, 'моя': 1, 'машина': 1, 'вито': 1};
  // основа слова: отрезаем окончание, чтобы «форсунку» находило «форсунки»
  function stem(w) { return /\d/.test(w) || w.length < 5 ? w : w.replace(/(иями|ями|ами|ого|его|ому|ему|ыми|ими|ешь|ишь|ает|яет|ует|ится|ется|ить|ать|ять|еть|ый|ий|ой|ая|яя|ое|ее|ые|ие|ых|их|ую|юю|ов|ев|ей|ам|ям|ах|ях|ом|ем|ит|ет|ут|ют|ат|ят|а|я|о|е|ы|и|у|ю|ь)$/, ''); }
  function near(a, b) { // отличается одной буквой (опечатка) или двумя соседними, стоящими наоборот
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0; while (i < a.length && a[i] === b[i]) i++;
    if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  var index = null;
  function build() {
    index = [];
    function add(kind, id, name, codes, words, text) {
      var f = function (s) { return norm(s).split(' ').filter(Boolean).map(function (w) { return [w, stem(w)]; }); };
      index.push({kind: kind, id: id, name: f(name), codes: codes.map(function (c) { return norm(c).replace(/ /g, ''); }), words: f(words), text: f(text)});
    }
    V.symptoms.forEach(function (s) { add('s', s.id, s.n, [], s.kw, ''); });
    Object.keys(V.nodes).forEach(function (k) { 
      var n = V.nodes[k], g = pinsOf(k), codes = [], say = [];
      g.forEach(function (x) { codes = codes.concat(x.t.match(/[A-Z]\d+/g) || []); say.push(x.t); x.rows.forEach(function (r) { var w = wire(r[1]); if (/^[A-Z]/.test(r[0])) codes.push(r[0]); if (w && w.cs[1]) codes.push(w.id); say.push((w ? w.t + ' ' : '') + r[2]); }); });
      (V.tests[k] || []).forEach(function (t) { say.push(t[0]); });
      add('n', k, n.n + ' ' + n.s, (n.c || []).concat(codes), n.kw || '', n.p + ' ' + say.join(' '));
    });
    V.guides.forEach(function (g) { add('g', g.id, g.n, [], g.kw, g.d); });
    Object.keys(V.faults).forEach(function (k) { var f = V.faults[k]; add('f', k, f.n, [], f.kw || '', f.signs); });
    Object.keys(V.slots).forEach(function (k) {
      var u = V.slots[k], no = k.replace(/^[a-z]+/, '').toUpperCase();
      if (u.f) add('u', k, u.s + (u.r ? ' реле' : ' предохранитель ' + no), u.n ? [u.n.replace('Реле ', '')] : [], u.kw || '', u.f.join(' '));
    });
  }
  function hit(list, w, st) { // 3 — слово целиком, 2 — начало слова или основа, 1 — опечатка
    var best = 0;
    list.forEach(function (x) {
      var v = x[0] === w ? 3 : (x[1] === st && st.length > 2) || (w.length > 1 && x[0].indexOf(w) === 0) ? 2 : st.length > 4 && x[1].length > 4 && near(x[1], st) ? 1 : 0;
      if (v > best) best = v;
    });
    return best;
  }
  function run(q) {
    var ws = norm(q).split(' ').filter(Boolean), must = ws.filter(function (w) { return !STOP[w]; });
    if (!must.length) must = ws;
    if (!must.length) return [];
    var code = ws.join('').replace(/ /g, ''), out = [];
    index.forEach(function (it) {
      var score = 0, all = true;
      if (it.codes.indexOf(code) >= 0) score += 100;
      else must.forEach(function (w) {
        var st = stem(w), v = Math.max(it.codes.indexOf(w) >= 0 ? 60 : 0, hit(it.name, w, st) * 8, hit(it.words, w, st) * 5, hit(it.text, w, st) * 1.5);
        if (!v) all = false; score += v;
      });
      if (score && all) out.push({kind: it.kind, id: it.id, score: score + (it.kind === 's' ? 3 : it.kind === 'n' ? 1 : 0)});
    });
    return out.sort(function (a, b) { return b.score - a.score; });
  }
  function search(q) {
    if (!index) build();
    var r = run(q);
    if (!r.length && /[a-z]/i.test(q)) { var q2 = relayout(q); r = run(q2); if (r.length) r.fixed = q2; }
    return r;
  }

  // ---------- поиск неисправности по описанию: слова не обязаны совпасть все, редкие важнее частых
  // корни слов, которые в описании поломки значат одно и то же
  var ROOTS = [/^(завод|завож|заве[дслт]|запус|пуск)/, /^(закры|закро|запир|запер|запр[уеоё])/, /^(откры|откро|отпир|отпер)/, /^(замо?к|цз$)/, /^(глох|заглох|глуш)/, /^(дым|чад|копт)/, /^(тяг|тян|туп|разг[оа]н|вял)/, /^(тро[ия]т|тря[сш][её]?т?$|вибр|дрож)/,
    /^(пах|запах|вон[яь])/, /^(сол[яо]р|диз|топлив)/, /^(ак+ум|акб|батаре)/, /^(предохран|пробк)/, /^(сгор|перегор|выбив|выбил|горел)/, /^(чек|check|лампочк|индикатор)/, /^(мороз|холод|зим|утр)/, /^(горяч|прогре|нагре|жар)/, /^(шип|свист)/, /^(провод|жгут)/, /^двер/, /^(боков|сдвиж)/,
    /^(брел|пульт)/, /^(вод(а|ы|у|ой)$|сыр|мокр|влаг|влаж)/, /^(дворник|стеклоочист|щ[её]тк)/, /^(печ[кь]|отоп|обогрев)/, /^(перет[ёе]р|обрыв|порва|облом)/, /^(крут|прокруч|вращ)/, /^(работ|включ)/, /^(стекл|окн)/, /^(ст[ау]ч|стук|цок|гремит|тарахт)/, /^(теч|тек|потек|капа|подтек|луж)/, /^(едет|ехать|езд|движен)/, /^(мига|морга)/, /^(разря|посад|сади|сажа|сел$|села$|высос)/, /^(фар[аыу]?$|фарам)/, /^(сам$|сами$|сама$|само$|самопроизв)/, /^(дожд|ливн|ливен|мойк)/];
  // слова, которые есть почти в любом рассказе и ничего не говорят о поломке
  var LESS = /^(приход|приш[ёле]|снова|вновь|опять|одн|минут|секунд|когда|если|потом|сразу|только|очень|или|но|бы|же|е[её]|его|она|он|они|оно|есть|надо|нужно|мож|возможно|просто|почему|дела|авто|автомоб|машин|маш|бус|к|до|для|после|начал|начина|стал|стан|как|почти|все|всё|мне|меня|мо[ейюя]|я|мы|чтобы|так|там|тут|уже|еще|про|вс[её]|чуть|немного|нормальн|хорошо|во|со|об|о|быва|случа|происход|проблем|полом|неиспр)$|^(машин|автомоб|приход|начина|нормальн|быва|проблем|неиспр)/;
  function mean(text, ask) { // слова в смыслы: {смысл: слово}. «Не крутит» и «крутит» это разные смыслы, «нет тяги» и «не тянет» один
    var no = false, m = {};
    norm(text).split(' ').forEach(function (w) {
      if (/^(не|без|нет|нету|пропал\w*|пропад\w*|перестал\w*|плохо|слаб\w*)$/.test(w) || /^(пропал|пропад|перестал|слаб)/.test(w)) { no = true; return; }
      if (!w || STOP[w]) return;
      if (LESS.test(w)) { if (!ask) words[w] = ''; return; }
      var k = root(w);
      if (ask && !rare[k] && w.length > 4) { var like = Object.keys(words).filter(function (x) { return x.length > 4 && near(x, w); })[0]; if (like) k = words[like]; } // опечатка
      if (!ask) words[w] = k;
      if (k.length > 1) m[(no ? '!' : '') + k] = w;
      no = false;
    });
    return m;
  }
  function root(w) { for (var i = 0; i < ROOTS.length; i++) if (ROOTS[i].test(w)) return '#' + i; return stem(w.replace(/(ся|сь)$/, '')); }
  var docs = null, rare = {}, words = {};
  function study() {
    docs = [];
    function doc(kind, id, strong, weak, name) {
      var d = {kind: kind, id: id, s: mean(strong), w: mean(weak), n: mean(name || '')}, all = {}; docs.push(d);
      [d.s, d.w].forEach(function (m) { Object.keys(m).forEach(function (k) { all[k.replace('!', '')] = 1; }); });
      Object.keys(all).forEach(function (k) { rare[k] = (rare[k] || 0) + 1; });
    }
    Object.keys(V.faults).forEach(function (k) { var f = V.faults[k]; doc('f', k, f.n + ' ' + (f.kw || '') + ' ' + f.signs, f.chk.join(' '), f.n); });
    V.symptoms.forEach(function (s) { doc('s', s.id, s.n + ' ' + s.kw, Object.keys(s.steps).map(function (k) { var q = s.steps[k]; return q.q ? q.q + ' ' + q.o.map(function (o) { return o[0]; }).join(' ') : ''; }).join(' ')); });
    Object.keys(V.slots).forEach(function (k) { var u = V.slots[k]; if (u.f && !u.na) doc('u', k, u.s + ' ' + u.f.join(' ') + ' ' + (u.kw || ''), ''); });
  }
  function value(k) { return Math.log(1 + docs.length / (rare[k] || 6)); }
  function same(m, k) { // насколько слово из описания совпало со словами поломки
    var b = k.replace('!', '');
    return m[k] ? 1 : m[k === b ? '!' + b : b] ? .35 : 0;
  }
  function describe(text) { // f — поломки по порядку, s — симптомы с вопросами, u — предохранители и реле; hits — понятые слова, при равенстве первым тот, у кого слова в названии
    if (!docs) study();
    if (!/[а-яё]/i.test(text)) text = relayout(text);
    var q = mean(text, 1), ks = Object.keys(q), out = {f: [], s: [], u: []};
    var total = ks.reduce(function (a, k) { return a + value(k.replace('!', '')); }, 0);
    docs.forEach(function (d) {
      var sc = 0, hits = [];
      ks.forEach(function (k) {
        if (d.kind === 'u' && k === '!#26') { sc += value('#26'); return; } // «не работает» подходит к любому предохранителю
        var v = Math.max(same(d.s, k), same(d.w, k) * .45); if (v) { sc += v * value(k.replace('!', '')); if (v >= .35) hits.push(q[k]); }
      });
      var part = sc / total; // какую долю описания это объясняет
      if (hits.some(function (w) { return !/^(работ|включ)/.test(w); }) && part >= (d.kind === 'u' ? .55 : .3) && (hits.length > 1 || ks.length < 3)) out[d.kind].push({id: d.id, part: part, hits: hits, name: ks.filter(function (k) { return d.n[k]; }).length});
    });
    ['f', 's', 'u'].forEach(function (k) { out[k].sort(function (a, b) { return b.part - a.part || b.name - a.name; }); });
    out.f = out.f.filter(function (x) { return x.part >= out.f[0].part * .6; }).slice(0, 5); out.s = out.s.slice(0, 2); out.u = out.u.slice(0, 3);
    return out;
  }

  // ---------- номер детали: A 638 730 03 35, WK842/13, 0 281 002 498
  function clean(q) { return String(q).toUpperCase().replace(/[АВСЕКМНОРТХУ]/g, function (c) { return 'ABCEKMHOPTXY'['АВСЕКМНОРТХУ'.indexOf(c)]; }); }
  function part(q, any) { // null — на номер не похоже; any — поле именно для номера, поэтому годятся и короткие: TC931
    var s = clean(q).trim().replace(/\s+/g, ' '), n = s.replace(/[^A-Z0-9]/g, ''), digits = n.replace(/\D/g, '').length;
    if (/[А-ЯЁ]/.test(s) || digits < (any ? 3 : 5) || n.length < (any ? 4 : 6) || !any && digits < n.length / 2) return null;
    if (n.length === 17 && /^[A-Z]{3}/.test(n)) return {vin: true};
    if (n.length > 16) return null;
    var m = /^A?(\d{3})(\d{3})(\d{2})(\d{2})(\d{0,6})$/.exec(n); // номер Mercedes: десять цифр, иногда с хвостом цвета или версии
    if (m && (n[0] === 'A' || n.length === 10 && /^[1-9]/.test(n))) return {n: n.replace('A', ''), mb: true, show: 'A ' + m.slice(1, 5).join(' ') + (m[5] ? ' ' + m[5] : '')};
    return {n: n, show: s};
  }
  function shops(p) { // [название, адрес, зачем]
    var g = p.mb ? '"A' + p.n + '" OR "' + p.n + '" OR "' + p.show + '"' : p.n === p.show ? '"' + p.n + '"' : '"' + p.show + '" OR "' + p.n + '"', e = encodeURIComponent, go = 'https://www.google.com/search?q=';
    return [['Картинки', go + e(g) + '&tbm=isch', 'та ли это деталь'], ['Google', go + e(g), 'название и аналоги'], ['Prom.ua', 'https://prom.ua/ua/search?search_term=' + e(p.n), 'новые и аналоги'], ['OLX', 'https://www.olx.ua/uk/list/q-' + e(p.n) + '/', 'с разборки'],
      ['Avto.pro', go + e('site:avto.pro ' + p.n), 'цены, через Google'], ['Exist.ua', go + e('site:exist.ua ' + p.n), 'цены, через Google']];
  }
  function partsIn(lines) { // номера в прочитанном с фото тексте: сначала похожие на Mercedes, потом длинные
    var out = [];
    lines.forEach(function (l) { [l].concat(l.split(' ')).forEach(function (x, i) { var p = part(x.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, ''), i); if (p && !p.vin && (i || p.mb || /^[\d .\/-]+$/.test(x)) && !out.some(function (o) { return o.n === p.n; })) out.push(p); }); });
    return out.sort(function (a, b) { return (b.mb ? 100 : 0) + b.n.length - (a.mb ? 100 : 0) - a.n.length; }).slice(0, 6).map(function (p) { return p.show; });
  }

  // ---------- геометрия схемы: сетка в 3 колонки, размеры коробок зависят от ширины экрана
  function geom(view, W, room) { // room: сколько места по высоте; на компьютере схема сжимается, чтобы поместиться целиком
    var pad = 8, colW = (W - pad * 2) / 3, wide = W > 720;
    if (room) return compact(view, W, room, pad, colW);
    var fit = room ? (room - 12) / view.rows : 999, rowH = !wide ? (view.low ? 84 : 112) : view.low ? Math.max(48, Math.min(76, fit)) : Math.max(88, Math.min(126, fit));
    var h = !wide ? rowH - (view.low ? 18 : 26) : view.low ? rowH - 10 : rowH - 26;
    return {W: W, H: view.rows * rowH + 12, colW: colW, rowH: rowH, w: wide ? Math.min(colW - 56, 240) : colW - 18, h: h, wide: wide,
      x: function (n) { return pad + (n + .5) * colW; }, y: function (n) { return 6 + (n + .5) * rowH; }};
  }
  // компьютер: рамка почти впритык к рисунку и названию, вся схема помещается по высоте, остальная ширина окна отдана карточке
  function compact(view, W, room, pad, colW) {
    var low = !!view.low, rowH = Math.max(low ? 34 : 72, Math.min(low ? 60 : 126, (room - 8) / view.rows)), h = rowH - (low ? 5 : 13), mid = Math.min(120, W * .2), side = Math.min(240, (W - pad * 2 - mid) / 2 - 30);
    var w = low ? side : Math.max(Math.min(colW - 30, 122), Math.min(colW - 34, (h - 15) * 96 / 56 + 8));
    return {W: W, H: view.rows * rowH + 8, colW: colW, rowH: rowH, w: w, h: h, pc: true, wide: false, mid: low ? mid : 0,
      x: function (n) { return low ? W / 2 + (n - 1) * (mid / 2 + 30 + side / 2) : pad + (n + .5) * colW; }, 
      y: function (n) { var k = Math.floor(n); return 4 + (k + 1) * rowH + Math.min((n - k - .5) * rowH, 4); }}; // промежуток между рядами 13 точек: второй провод в нём идёт не дальше 4 от середины
  }
  function box(view, g, id) {
    if (g.mid && view.at[id][0] === 1) { var c = view.at[id], t = g.y(c[1]) - g.h / 2; return {x: g.x(1) - g.mid / 2, y: t, w: g.mid, h: g.y(c[2] === undefined ? c[1] : c[2]) + g.h / 2 - t}; }
    var a = view.at[id], y1 = g.y(a[1]) - g.h / 2, y2 = g.y(a[2] === undefined ? a[1] : a[2]) + g.h / 2;
    return {x: g.x(a[0]) - g.w / 2, y: y1, w: g.w, h: y2 - y1};
  }
  function anchor(view, g, id, s) {
    var m = /^([lrtb])(?:@(\d+))?([+-]\d+)?$/.exec(s), b = box(view, g, id), d = +(m[3] || 0);
    if (view.low || !g.wide) d = d * .8;
    if (m[1] === 'l' || m[1] === 'r') return {x: m[1] === 'l' ? b.x : b.x + b.w, y: (m[2] !== undefined ? g.y(+m[2]) : b.y + b.h / 2) + d, s: m[1]};
    return {x: b.x + b.w / 2 + d, y: m[1] === 't' ? b.y : b.y + b.h, s: m[1]};
  }
  // точки ломаной: от стороны узла через изгибы xN / yN к стороне другого узла
  function route(view, g, key) {
    var way = view.way[key].split(' '), ids = key.split('>');
    var a = anchor(view, g, ids[0], way[0]), e = anchor(view, g, ids[1], way[way.length - 1]), pts = [a], cur = {x: a.x, y: a.y};
    way.slice(1, -1).forEach(function (c) {
      var n = parseFloat(c.slice(1)); cur = c[0] === 'x' ? {x: g.x(n), y: cur.y} : {x: cur.x, y: g.y(n)}; pts.push(cur);
    });
    if (Math.abs(cur.x - e.x) > .5 && Math.abs(cur.y - e.y) > .5) pts.push(e.s === 'l' || e.s === 'r' ? {x: cur.x, y: e.y} : {x: e.x, y: cur.y});
    pts.push(e);
    return pts;
  }
  // путь SVG со скруглёнными углами; конец укорочен под стрелку
  function path(pts, cut, cutStart) {
    var P = pts.map(function (q) { return {x: q.x, y: q.y}; });
    function shorten(i, j, n) { var dx = P[j].x - P[i].x, dy = P[j].y - P[i].y, len = Math.hypot(dx, dy) || 1; P[i].x += dx / len * n; P[i].y += dy / len * n; }
    if (cut) shorten(P.length - 1, P.length - 2, cut);
    if (cutStart) shorten(0, 1, cutStart);
    var d = 'M' + P[0].x.toFixed(1) + ' ' + P[0].y.toFixed(1), i, r;
    for (i = 1; i < P.length - 1; i++) {
      var a = P[i - 1], b = P[i], c = P[i + 1], l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
      r = Math.min(9, l1 / 2, l2 / 2);
      if (!l1 || !l2) continue;
      d += 'L' + (b.x + (a.x - b.x) / l1 * r).toFixed(1) + ' ' + (b.y + (a.y - b.y) / l1 * r).toFixed(1) + 'Q' + b.x.toFixed(1) + ' ' + b.y.toFixed(1) + ' ' + (b.x + (c.x - b.x) / l2 * r).toFixed(1) + ' ' + (b.y + (c.y - b.y) / l2 * r).toFixed(1);
    }
    return d + 'L' + P[P.length - 1].x.toFixed(1) + ' ' + P[P.length - 1].y.toFixed(1);
  }
  return {linksOf: linksOf, faultsOf: faultsOf, viewsOf: viewsOf, boxOf: boxOf, slotView: slotView, slotName: slotName, slotsOf: slotsOf, source: source, wire: wire, pinsOf: pinsOf, wiresOf: wiresOf, search: search, describe: describe, part: part, shops: shops, partsIn: partsIn, relayout: relayout, geom: geom, box: box, route: route, path: path};
})();
if (typeof module !== 'undefined') module.exports = CORE;
