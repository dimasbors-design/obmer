// «Вито 638»: экран. Данные — data.js, рисунки — art.js, расчёты — core.js.
(function () {
  var V = VITO, C = CORE, $ = function (i) { return document.getElementById(i); };
  var DRIVE = {no: 'Ехать нельзя', care: 'Осторожно, до гаража', ok: 'Ехать можно'};
  var GROUPS = [['fuel', 'Топливо'], ['air', 'Воздух и выхлоп'], ['vac', 'Вакуум'], ['sens', 'Датчики'], ['elec', 'Электрика и блоки'], ['mech', 'Механика']];
  // ширина провода по виду связи: телефон, компьютер
  var WIDTH = {fuel: [4, 6], air: [6, 11], vac: [2.4, 3.4], sig: [2.2, 3], pow: [3.6, 5], can: [2.6, 4], mech: [4, 6]};
  var st = {tab: 'map', view: 'fuel', node: null, hov: null, sym: null, trail: [], q: '', full: false};
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); };
  var wide = function () { return matchMedia('(min-width:960px)').matches; };
  var view = function () { return V.views.filter(function (v) { return v.id === st.view; })[0]; };
  var col = function (t) { return '--c:var(--t-' + t + ')'; };
  document.body.insertAdjacentHTML('afterbegin', ART.defs);
  $('car').textContent = V.car.d;

  // ---------- источники
  function srcList(keys) {
    var book = [], rest = [];
    keys.forEach(function (k) { var s = C.source(k); if (!s) return; if (s.kind === 'book') book.push(s.page); else rest.push(s.u ? '<a href="' + esc(s.u) + '" target="_blank" rel="noopener">' + esc(s.t) + '</a>' : esc(s.t)); });
    if (book.length) rest.unshift('Книга, стр. ' + book.sort(function (a, b) { return a - b; }).join(', '));
    return '<p class="src">Откуда: ' + rest.join('; ') + '.</p>';
  }
  function s1(k) { var s = C.source(k); return s.u ? '<a href="' + esc(s.u) + '" target="_blank" rel="noopener">' + esc(s.t) + '</a>' : esc(s.kind === 'use' ? 'обычная практика' : s.t.toLowerCase()); }

  // ---------- поломка
  function faultHtml(id, open, num, here) {
    var f = V.faults[id];
    return '<details class="fl" data-f="' + id + '"' + (open ? ' open' : '') + '><summary><b>' + (num ? num + '. ' : '') + esc(f.n) + '</b><span class="bd ' + f.d + '">' + DRIVE[f.d] + '</span><span class="more">проверка и ремонт</span></summary><div class="in">' +
      '<h4>Признаки</h4><p>' + esc(f.signs) + '</p>' + (f.why ? '<h4>Почему важно</h4><p>' + esc(f.why) + '</p>' : '') +
      '<h4>Как проверить, от простого к дорогому</h4><ol>' + f.chk.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' +
      '<h4>Как исправить</h4><p>' + esc(f.fix) + '</p>' +
      '<div class="chips">' + f.at.filter(function (n) { return n !== here; }).map(function (n) { return '<button class="chip" data-n="' + n + '">' + esc(V.nodes[n].s) + '</button>'; }).join('') + '</div><div style="height:10px"></div>' + srcList(f.src) + '</div></details>';
  }

  // ---------- карточка узла
  function van(z) {
    if (!z) return '';
    var p = V.zones[z];
    return '<svg viewBox="0 0 200 92" width="132" aria-hidden="true"><path d="M8 70V58q0-8 10-11l34-6 26-25q5-4 12-4h92q10 0 10 10v48Z" fill="var(--soft)" stroke="var(--muted)" stroke-width="2.4" stroke-linejoin="round"/><path d="M62 40l20-20q3-3 8-3h22v23Z M118 17h32v23h-32Z M156 17h26q4 0 4 4v19h-30Z" fill="none" stroke="var(--muted)" stroke-width="1.8"/><circle cx="42" cy="72" r="13" fill="var(--bg)" stroke="var(--muted)" stroke-width="4"/><circle cx="160" cy="72" r="13" fill="var(--bg)" stroke="var(--muted)" stroke-width="4"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="13" fill="#ffb020" opacity=".35"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="6" fill="#ff7a00" stroke="#fff" stroke-width="2"/></svg>';
  }
  function table(rows) { return '<table class="tb">' + rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '<span class="src">' + s1(r[2]) + '</span></td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>'; }
  function card(id) {
    var n = V.nodes[id], ls = C.linksOf(id), fs = C.faultsOf(id), vs = C.viewsOf(id), z = n.z && V.zones[n.z];
    var h = '<div class="ph"><div class="pic">' + ART.svg(id) + '</div><div class="t"><h2>' + esc(n.n) + '</h2>' + (n.c ? '<small>Код на схемах: ' + n.c.join(', ') + '</small>' : '') + '</div>' +
      '<button class="ic" id="big" aria-label="' + (st.full ? 'Свернуть карточку' : 'Развернуть карточку') + '">' + (st.full ? '⌄' : '⌃') + '</button>' + (st.node ? '<button class="ic" id="cls" aria-label="Закрыть карточку">✕</button>' : '') + '</div><div class="pb">';
    h += '<p>' + esc(n.p) + '</p>';
    if (n.warn) h += '<div class="box warn"><b>Внимание.</b> ' + esc(n.warn) + (n.warnSrc ? srcList(n.warnSrc) : '') + '</div>';
    h += '<h3>Что ломается</h3>' + (fs.length ? fs.map(function (f) { return faultHtml(f, false, 0, id); }).join('') : '<p class="src">Отдельных поломок этого узла в источниках не нашлось. Смотрите связанные узлы ниже.</p>');
    h += '<h3>С чем связан</h3>' + ls.map(function (l) {
      return '<button class="lk" data-n="' + l.other + '"><i class="dot" style="' + col(l.type) + '"></i><span><b>' + (l.dir === 'in' ? 'От: ' : l.dir === 'out' ? 'К: ' : 'Обмен: ') + esc(V.nodes[l.other].n) + '</b><span>' + V.types[l.type].t + '. ' + esc(l.text) + '</span></span></button>';
    }).join('');
    if (n.el) h += '<p class="src" style="margin-top:8px">Номера контактов и цвета проводов: схемы дизеля 638 в ваших файлах нет, поэтому не указаны.</p>';
    h += '<h3>Где стоит</h3><div class="van">' + van(n.z) + '<span>' + (z ? '<b>' + z[2] + '</b>' : '') + esc(n.w) + '</span></div>';
    if (n.facts) h += '<h3>Числа</h3>' + table(n.facts);
    if (n.mom) h += '<h3>Моменты затяжки</h3>' + table(n.mom);
    if (n.check) h += '<div class="box chk"><b>Сверить на машине.</b> ' + esc(n.check) + '</div>';
    if (n.tips) h += '<h3>Советы</h3><ul class="tips">' + n.tips.map(function (t) { return '<li>' + esc(t[0]) + ' <span class="src">(' + s1(t[1]) + ')</span></li>'; }).join('') + '</ul>';
    h += '<h3>На схемах</h3><div class="chips">' + vs.map(function (v) { return '<button class="chip" data-v="' + v + '" data-n="' + id + '">' + V.views.filter(function (x) { return x.id === v; })[0].t + '</button>'; }).join('') + '</div><div style="height:14px"></div>' + srcList(n.src);
    return h + '</div>';
  }
  function drawCard() {
    var id = st.node || (wide() && st.tab === 'map' ? st.hov : null), el = $('card');
    el.className = (id ? 'on' : '') + (st.full && id ? ' full' : '');
    var sig = (id || (st.tab !== 'map' || st.q ? '-t' : '-m')) + '|' + st.full + !!st.node;
    if (el.dataset.id === sig) return;
    var old = el.querySelector('.pb'), y = old && (el.dataset.id || '').split('|')[0] === id ? old.scrollTop : 0; // развернули или закрепили ту же карточку: место чтения остаётся
    el.dataset.id = sig;
    el.innerHTML = id ? card(id) : st.tab !== 'map' || st.q ? '<div class="empty"><h2>Карточка узла</h2><p>Нажмите на название детали, и здесь откроется её карточка.</p></div>' : '<div class="empty"><h2>Наведите на деталь</h2><p>Здесь появится, зачем она нужна, с чем связана, что в ней ломается и как это исправить.</p><ul><li>Навели: загорелись её провода и трубки.</li><li>Щёлкнули: карточка закрепилась, можно читать и листать.</li><li>Навели на провод: внизу схемы написано, что по нему идёт.</li></ul></div>';
    var b = el.querySelector('.pb'); if (b) b.scrollTop = y;
  }

  // ---------- схема
  function drawMap() {
    var v = view(), m = $('map'); if (!m) return;
    var g = C.geom(v, m.clientWidth, wide() ? $('main').getBoundingClientRect().bottom - m.getBoundingClientRect().top - $('main').scrollTop - $('info').offsetHeight - 4 : 0), k = g.wide ? 1 : 0, used = {}, w = '';
    m.className = (v.low ? 'low ' : '') + (g.wide ? 'wide ' : ''); m.style.height = g.H + 'px';
    // самое длинное слово «Предохранители» должно помещаться в коробку
    m.style.setProperty('--fs', (g.wide ? Math.min(14.5, (g.w * .66 - 28) / 8.1) : Math.min(12.5, (g.w - 6) / 8.2)).toFixed(2) + 'px');
    V.links.forEach(function (l) {
      var key = l[0] + '>' + l[1]; if (!v.way[key]) return; used[l[2]] = 1;
      var pts = C.route(v, g, key), W = WIDTH[l[2]][k], a = k ? 9 : 7, d = C.path(pts, a, l[4] ? a : 0);
      w += '<g data-k="' + key + '" class="' + (l[4] ? 'rev' : '') + '" style="' + col(l[2]) + '"><path class="cas" stroke-width="' + (W + 2.4) + '" d="' + d + '"/><path class="col" stroke-width="' + W + '"' + (l[2] === 'mech' ? ' stroke-dasharray="7 3"' : '') + ' d="' + d + '"/>' + (W > 3 ? '<path class="hi" stroke-width="1" d="' + d + '"/>' : '') + '<path class="flow" stroke-width="' + Math.max(1.6, W * .5) + '" d="' + d + '"/>' + arrow(pts[pts.length - 2], pts[pts.length - 1], a, W) + (l[4] ? arrow(pts[1], pts[0], a, W) : '') + '<path class="tap" d="' + d + '"/></g>';
    });
    m.innerHTML = '<svg class="wires" aria-hidden="true">' + w + '</svg>' + Object.keys(v.at).map(function (id) {
      var b = C.box(v, g, id), n = V.nodes[id];
      return '<button class="nd' + (id === 'a53' ? ' ecu' + (v.at[id][2] ? ' tall' : '') : '') + '" data-id="' + id + '" style="left:' + b.x.toFixed(1) + 'px;top:' + b.y.toFixed(1) + 'px;width:' + b.w.toFixed(1) + 'px;height:' + b.h.toFixed(1) + 'px" aria-label="' + esc(n.n) + '">' + ART.svg(id) + '<span>' + esc(n.s) + (n.c && (g.wide || id === 'a53') ? '<small>' + n.c[0] + (n.c.length === 4 ? '–' + n.c[3] : '') + '</small>' : '') + '</span></button>';
    }).join('');
    $('legend').innerHTML = Object.keys(V.types).filter(function (t) { return used[t]; }).map(function (t) { return '<span><i style="' + col(t) + '"></i>' + V.types[t].t + '</span>'; }).join('');
    light();
  }
  function arrow(a, b, n, W) {
    var dx = Math.sign(Math.round(b.x - a.x)), dy = Math.sign(Math.round(b.y - a.y)), h = Math.max(4, W * .5 + 2.6), x = b.x - dx * n, y = b.y - dy * n;
    return '<path class="arr" d="M' + b.x.toFixed(1) + ' ' + b.y.toFixed(1) + 'L' + (x - dy * h).toFixed(1) + ' ' + (y - dx * h).toFixed(1) + 'L' + (x + dy * h).toFixed(1) + ' ' + (y + dx * h).toFixed(1) + 'Z"/>';
  }
  function light() { // подсветка связей выбранного узла
    var m = $('map'); if (!m) return;
    var id = st.hov || st.node, v = view(), on = {}; if (!v.at[id]) id = null;
    m.classList.toggle('lit', !!id);
    if (id) { on[id] = 1; C.linksOf(id).forEach(function (l) { if (v.way[l.key]) on[l.other] = 1; }); }
    m.querySelectorAll('.nd').forEach(function (b) { b.classList.toggle('on', !!on[b.dataset.id]); b.classList.toggle('sel', b.dataset.id === (st.node || id)); });
    m.querySelectorAll('.wires g').forEach(function (g) { var p = g.dataset.k.split('>'); g.classList.toggle('on', !!id && (p[0] === id || p[1] === id)); });
    var o = id ? C.linksOf(id).filter(function (l) { return !v.way[l.key]; }) : [];
    $('info').innerHTML = !id ? (wide() ? 'Наведите на провод: здесь будет написано, что по нему идёт.' : 'Нажмите на деталь или на провод.') :
      '<b>' + esc(V.nodes[id].n) + '.</b> Здесь подсвечено связей: ' + C.linksOf(id).filter(function (l) { return v.way[l.key]; }).length + (o.length ? ', ещё ' + o.length + ' на других схемах, они есть в карточке.' : '.');
  }
  function wire(key) {
    var l = V.links.filter(function (x) { return x[0] + '>' + x[1] === key; })[0]; if (!l) return;
    $('info').innerHTML = '<i class="dot" style="' + col(l[2]) + '"></i><b>' + esc(V.nodes[l[0]].n) + (l[4] ? ' и ' : ' → ') + esc(V.nodes[l[1]].n) + '.</b> ' + V.types[l[2]].t + '. ' + esc(l[3]);
  }

  // ---------- разделы
  function pageMap() {
    return '<div class="board"><div class="views" role="tablist">' + V.views.map(function (v) { return '<button data-view="' + v.id + '" role="tab" aria-selected="' + (v.id === st.view) + '" class="' + (v.id === st.view ? 'on' : '') + '">' + v.t + '</button>'; }).join('') + '</div>' +
      '<div class="lead"><b>' + view().d + '</b><span class="legend" id="legend"></span></div><div id="map"></div><div id="info" aria-live="polite"></div></div>';
  }
  function pageSym() {
    var s = V.symptoms.filter(function (x) { return x.id === st.sym; })[0];
    if (!s) return '<div class="page"><h2>Что случилось?</h2><p>Выберите похожее. Дальше будут простые вопросы и список причин, начиная с дешёвых.</p><div class="grid">' + V.symptoms.map(function (x) { return '<button class="tile" data-sym="' + x.id + '">' + ART.svg({engine: 'cyl', sensor: 'b73', plug: 'glow', pipe: 'exh', dash: 'p15', fuse: 'fuses'}[x.i] || x.i) + x.n + '</button>'; }).join('') + '</div></div>';
    var cur = 'a', tr = st.trail.map(function (i) { var q = s.steps[cur], r = '<li>' + esc(q.q) + ' <b>' + esc(q.o[i][0]) + '</b></li>'; cur = q.o[i][1]; return r; }), q = s.steps[cur];
    var h = '<div class="page"><h2>' + s.n + '</h2>' + (tr.length ? '<ul class="trail">' + tr.join('') + '</ul>' : '');
    if (q.r) h += '<h3>' + (q.r.length > 1 ? 'Проверяйте в таком порядке' : 'Вероятная причина') + '</h3>' + q.r.map(function (f, i) { return faultHtml(f, !i, q.r.length > 1 ? i + 1 : 0); }).join('') + '<p class="src">Это подсказка, где искать. Точный ответ даёт проверка на машине.</p>';
    else h += '<div class="q"><h3>' + esc(q.q) + '</h3>' + (q.h ? '<p>' + esc(q.h) + '</p>' : '') + '<div class="ans">' + q.o.map(function (o, i) { return '<button data-ans="' + i + '">' + esc(o[0]) + '</button>'; }).join('') + '</div></div>';
    return h + '<div class="rowb">' + (st.trail.length ? '<button class="btn" data-back="1">Назад на вопрос</button>' : '') + '<button class="btn" data-sym="">Все симптомы</button></div></div>';
  }
  function resRow(kind, id, extra) {
    var o = kind === 'n' ? V.nodes[id] : kind === 'f' ? V.faults[id] : V.symptoms.filter(function (x) { return x.id === id; })[0], pic = kind === 'n' ? id : kind === 'f' ? o.at[0] : null;
    return '<button class="res" data-' + (kind === 'n' ? 'n' : kind === 'f' ? 'fault' : 'sym') + '="' + id + '">' + (pic ? '<span class="pic">' + ART.svg(pic) + '</span>' : '') + '<span><b>' + esc(o.n) + '</b><small>' + extra + '</small></span></button>';
  }
  function pageList() {
    return '<div class="page"><h2>Все узлы</h2><p>Двигатель и топливо. Подвеска, тормоза, коробка, печка и кузов появятся после проверки этого раздела.</p>' + GROUPS.map(function (g) {
      return '<h3>' + g[1] + '</h3>' + Object.keys(V.nodes).filter(function (k) { return V.nodes[k].g === g[0]; }).map(function (k) { return resRow('n', k, (V.nodes[k].c ? V.nodes[k].c[0] + '. ' : '') + esc(V.nodes[k].p.split('. ')[0]).replace(/\.$/, '') + '.'); }).join('');
    }).join('') + '</div>';
  }
  function pageFind() {
    var r = C.search(st.q), by = function (k) { return r.filter(function (x) { return x.kind === k; }).slice(0, 8); }, s = by('s'), n = by('n'), f = by('f');
    if (!r.length) return '<div class="page"><h2>Ничего не нашлось</h2><p>Попробуйте одно слово: название детали, код с детали или симптом. Например: форсунка, B39, дымит.</p></div>';
    var parts = [];
    if (s.length) parts.push([s[0].score, '<h3>Симптомы</h3>' + s.map(function (x) { return resRow('s', x.id, 'Вопросы и причины по порядку'); }).join('')]);
    if (n.length) parts.push([n[0].score, '<h3>Узлы</h3>' + n.map(function (x) { return resRow('n', x.id, esc(V.nodes[x.id].p)); }).join('')]);
    if (f.length) parts.push([f[0].score, '<h3>Поломки</h3>' + f.map(function (x) { return faultHtml(x.id, false); }).join('')]);
    parts.sort(function (a, b) { return b[0] - a[0]; });
    return '<div class="page">' + (r.fixed ? '<p>Понял как «' + esc(r.fixed) + '».</p>' : '') + parts.map(function (x) { return x[1]; }).join('') + '</div>';
  }
  function render(keep) {
    var m = $('main'), y = keep ? (wide() ? m.scrollTop : scrollY) : 0, find = st.q.trim();
    m.className = !find && st.tab === 'map' ? 'dark' : '';
    m.innerHTML = find ? pageFind() : st.tab === 'map' ? pageMap() : st.tab === 'sym' ? pageSym() : pageList();
    document.querySelectorAll('#nav button').forEach(function (b) { var on = !find && b.dataset.tab === st.tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $('clr').hidden = !st.q;
    if (!find && st.tab === 'map') { drawMap(); var on = m.querySelector('.views .on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 60; }
    drawCard();
    if (wide()) m.scrollTop = y; else scrollTo(0, y);
  }
  function reveal() { // на телефоне карточка снизу: поднять выбранную деталь над ней
    var b = document.querySelector('.nd.sel'); if (!b) return;
    if (wide()) { b.scrollIntoView({block: 'nearest'}); return; }
    var top = document.querySelector('header').offsetHeight, r = b.getBoundingClientRect(), free = innerHeight * .5;
    if (r.top < top + 6 || r.bottom > free) scrollTo({top: Math.max(0, scrollY + r.top - top - Math.max(8, (free - top - r.height) / 2)), behavior: 'smooth'});
  }

  // ---------- переходы: адрес после # хранит место, поэтому «назад» на телефоне закрывает карточку
  function go(h) { if (location.hash === h) apply(); else location.hash = h; }
  function apply() {
    var m = /^#(v|n|s)-(\w+)$/.exec(location.hash), was = JSON.stringify([st.tab, st.view, st.sym, st.q]);
    st.hov = null;
    if (m && m[1] === 'n' && V.nodes[m[2]]) {
      st.node = m[2];
      if (st.tab === 'map' && !st.q && !view().at[st.node]) st.view = C.viewsOf(st.node)[0];
    } else {
      st.node = null; st.full = false;
      if (m && m[1] === 'v' && V.views.some(function (v) { return v.id === m[2]; })) { st.tab = 'map'; st.view = m[2]; }
      if (m && m[1] === 's') { st.tab = 'sym'; if (st.sym !== m[2]) st.trail = []; st.sym = V.symptoms.some(function (s) { return s.id === m[2]; }) ? m[2] : null; }
      if (location.hash === '#list') st.tab = 'list';
      if (location.hash === '#sym') { st.tab = 'sym'; st.sym = null; st.trail = []; }
      if (!location.hash) { st.tab = 'map'; }
    }
    if (was !== JSON.stringify([st.tab, st.view, st.sym, st.q]) || !$('main').innerHTML) render(false); else { light(); drawCard(); }
    if (st.node) reveal();
  }
  addEventListener('hashchange', apply);

  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,[data-k]'); if (!t) { if (e.target.id === 'ov') $('ov').className = ''; return; }
    var d = t.dataset;
    if (t.classList.contains('nd')) return go(st.node === d.id ? '#v-' + st.view : '#n-' + d.id);
    if (d.k) return wire(d.k);
    if (d.view) { st.node = null; return go('#v-' + d.view); }
    if (d.tab) { st.q = $('q').value = ''; var h = d.tab === 'map' ? '#v-' + st.view : '#' + d.tab; if (location.hash === h) { if (d.tab === 'sym') { st.sym = null; st.trail = []; } render(false); } else go(h); return; }
    if (d.v) { st.view = d.v; st.tab = 'map'; st.q = $('q').value = ''; st.full = false; st.node = d.n; $('main').innerHTML = ''; return go('#n-' + d.n); }
    if (d.n) { st.hov = null; return go('#n-' + d.n); }
    if (d.fault) return;
    if (d.sym !== undefined) { st.q = $('q').value = ''; st.trail = []; st.tab = 'sym'; st.sym = d.sym || null; var hs = d.sym ? '#s-' + d.sym : '#sym'; if (location.hash === hs) render(false); else { $('main').innerHTML = ''; go(hs); } return; }
    if (d.ans) { st.trail.push(+d.ans); return render(false); }
    if (d.back) { st.trail.pop(); return render(false); }
    if (t.id === 'cls') { st.node = null; st.full = false; return go(st.tab === 'map' ? '#v-' + st.view : st.tab === 'sym' ? (st.sym ? '#s-' + st.sym : '#sym') : '#list'); }
    if (t.id === 'big') { st.full = !st.full; return drawCard(); }
    if (t.id === 'clr') { st.q = $('q').value = ''; render(false); return $('q').focus(); }
    if (t.id === 'help') return help();
    if (t.id === 'ovc') $('ov').className = '';
  });
  // наведение мыши: задержка, чтобы по дороге к карточке не переключались соседние детали
  var timer = 0;
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType !== 'mouse') return;
    var n = e.target.closest('.nd'), g = e.target.closest('.wires g'); clearTimeout(timer);
    if (g) { if (!st.hov) wire(g.dataset.k); return; }
    if (n && n.dataset.id !== st.hov) timer = setTimeout(function () { st.hov = n.dataset.id; light(); drawCard(); }, 140);
    else if (!n && st.hov && st.node) timer = setTimeout(function () { st.hov = null; light(); }, 160);
  });
  document.addEventListener('focusin', function (e) { var n = e.target.closest && e.target.closest('.nd'); if (n && n.matches(':focus-visible')) { st.hov = n.dataset.id; light(); drawCard(); } });
  addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if ($('ov').className) $('ov').className = ''; else if (st.node) $('cls').click(); else if (st.q) $('clr').click();
  });
  $('q').addEventListener('input', function () { st.q = this.value; if (st.node && !wide()) { st.node = null; st.full = false; } render(false); });
  $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter') this.blur(); });

  function help() {
    $('ovb').innerHTML = '<h2>Как пользоваться</h2><ul><li><b>Схема.</b> ' + (wide() ? 'Наведите на деталь, и загорятся её провода и трубки, справа откроется карточка. Щелчок закрепляет карточку.' : 'Нажмите на деталь: загорятся её провода и трубки, снизу откроется карточка. Стрелка разворачивает её на весь экран.') + '</li><li><b>Что случилось.</b> Выберите симптом и ответьте на вопросы. Причины идут от вероятных и дешёвых к дорогим.</li><li><b>Поиск.</b> Пишите обычными словами или код с детали: «нет тяги», «B39». Опечатка и забытая раскладка не мешают.</li></ul>' +
      '<p><span class="bd no">Ехать нельзя</span> <span class="bd care">Осторожно, до гаража</span> <span class="bd ok">Ехать можно</span></p>' +
      '<h3>Откуда данные</h3><ul><li>«Книга» это ваше руководство Mercedes Vito CDI 1998–2004, рядом номер страницы.</li><li>Ссылки ведут на форумы и сайты. Они найдены поиском, целиком все страницы не перечитаны, часть написана про похожие Mercedes с тем же двигателем.</li><li>«Обычная практика» значит, что в ваших файлах этого нет.</li><li>«Сверить на машине» стоит там, где источники расходятся.</li><li>Линии на схеме показывают, что с чем связано, а не настоящую укладку проводов и трубок.</li></ul><button class="btn" id="ovc">Понятно</button>';
    $('ov').className = 'on'; $('ovc').focus();
  }
  var W0 = 0;
  addEventListener('resize', function () { var m = $('map'); if (innerWidth !== W0) { W0 = innerWidth; if (m) drawMap(); $('card').dataset.id = ''; drawCard(); } });
  W0 = innerWidth;
  apply();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
