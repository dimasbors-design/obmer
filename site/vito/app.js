// «Вито 638»: экран. Данные — data.js, рисунки — art.js, расчёты — core.js.
(function () {
  var VER = [7, '31.12.2026']; // видна в окне «?»; номер тот же, что у кэша в sw.js, поднимать вместе
  var V = VITO, C = CORE, $ = function (i) { return document.getElementById(i); };
  var DRIVE = {no: 'Ехать нельзя', care: 'Осторожно, до гаража', ok: 'Ехать можно'};
  var GROUPS = [['fuel', 'Топливо'], ['air', 'Воздух и выхлоп'], ['vac', 'Вакуум'], ['sens', 'Датчики'], ['elec', 'Электрика и блоки'], ['light', 'Свет и повороты'], ['lock', 'Центральный замок'], ['comf', 'Стёкла, дворники, печка, кондиционер'], ['susp', 'Подвеска'], ['steer', 'Рулевое'], ['brk', 'Тормоза и ручник'], ['abs', 'ABS'], ['tran', 'Сцепление и коробка'], ['body', 'Кузов и двери'], ['mech', 'Двигатель']];
  // ширина провода по виду связи: телефон, компьютер
  var WIDTH = {fuel: [4, 6], air: [6, 11], vac: [2.4, 3.4], sig: [2.2, 3], pow: [3.6, 5], can: [2.6, 4], mech: [4, 6], wat: [5, 8], frz: [4, 6.5], hyd: [4, 6.5], oil: [4, 6.5], eoil: [4, 6.5], rain: [4, 6.5]};
  var st = {tab: 'map', view: 'fuel', node: null, hov: null, sym: null, trail: [], q: '', say: '', full: false, guide: null, wire: null};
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
  function s1(k) { var s = C.source(k); return s.u ? '<a href="' + esc(s.u) + '" target="_blank" rel="noopener">' + esc(s.t) + '</a>' : esc(s.kind === 'use' ? 'обычная практика' : s.kind === 'file' ? 'ваши схемы' : s.t[0].toLowerCase() + s.t.slice(1)); }

  // ---------- поломка
  function faultHtml(id, open, num, here, hits) {
    var f = V.faults[id];
    return '<details class="fl" data-f="' + id + '"' + (open ? ' open' : '') + '><summary><b>' + (num ? num + '. ' : '') + esc(f.n) + '</b><span class="bd ' + f.d + '">' + DRIVE[f.d] + '</span><span class="more">проверка и ремонт</span>' + (hits ? '<span class="hits">' + esc(hits) + '</span>' : '') + '</summary><div class="in">' +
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
  // контакты: номер, цвет, куда идёт
  function swatch(w) { // основной цвет и полоса вдоль провода, как на самом проводе
    if (!w) return '<i class="wr no"></i>';
    var c = w.cs.map(function (k) { return V.wires[k][2]; }), a = c[0];
    return '<i class="wr" style="--w:' + (c.length === 1 ? a : c.length === 2 ? 'linear-gradient(' + a + ' 33%,' + c[1] + ' 33% 67%,' + a + ' 67%)' : 'linear-gradient(' + a + ' 20%,' + c[1] + ' 20% 40%,' + a + ' 40% 60%,' + c[2] + ' 60% 80%,' + a + ' 80%)') + '"></i>';
  }
  function pinTable(g) {
    return '<table class="pn">' + g.rows.map(function (r) {
      var w = C.wire(r[1]);
      return '<tr><td><span class="no1">' + esc(r[0]) + '</span></td>' + (g.rows.some(function (x) { return x[1]; }) ? '<td class="sw">' + swatch(w) + '</td>' : '') + '<td>' + esc(r[2][0].toUpperCase() + r[2].slice(1)) + (w ? '<small>' + esc(w.t) + ', ' + esc(w.id) + (w.mm ? ', ' + w.mm + '\u00a0мм²' : '') + '</small>' : '') + '</td></tr>';
    }).join('') + '</table>' + (g.note ? '<p class="src">' + esc(g.note) + '</p>' : '');
  }
  function pinsHtml(gs) { // много разъёмов: первый раскрыт, остальные по нажатию
    var n = gs.reduce(function (a, g) { return a + g.rows.length; }, 0);
    return gs.map(function (g, i) { return n > 14 ? '<details class="pg"' + (i ? '' : ' open') + '><summary>' + esc(g.t) + '</summary>' + pinTable(g) + '</details>' : '<div class="pg"><h4>' + esc(g.t) + '</h4>' + pinTable(g) + '</div>'; }).join('') + srcList(gs.map(function (g) { return g.src; }).filter(function (k, i, a) { return a.indexOf(k) === i; }));
  }
  function testsHtml(ts) { return ts.map(function (t) { return '<div class="ts"><b>' + esc(t[0]) + '</b><span class="nv">' + esc(t[1]) + '</span><p>' + esc(t[2]) + ' <span class="src">(' + s1(t[3]) + ')</span></p></div>'; }).join(''); }
  function amp(a) { return String(a).replace('.', ',') + '\u00a0А'; }
  function slotPic(id) { var u = V.slots[id]; return u.r ? ART.relay : ART.fuse(u.a); }
  function slotTitle(id) { var u = V.slots[id]; return u.s + (u.a ? ', ' + amp(u.a) : ''); }
  function slotRow(id) { // строка «предохранитель» в карточке узла
    return '<button class="lk" data-n="' + id + '"><span class="pic">' + slotPic(id) + '</span><span><b>' + esc(C.slotName(id)) + '. ' + esc(slotTitle(id)) + '</b><span>' + V.boxes[C.boxOf(id)].t + '</span></span></button>';
  }
  function slotCard(id) {
    var u = V.slots[id], b = V.boxes[C.boxOf(id)], z = V.zones[b.z], vw = C.slotView(id), day = u.day || '23.12.2026';
    var h = '<div class="ph"><div class="pic">' + slotPic(id) + '</div><div class="t"><h2>' + esc(C.slotName(id)) + '. ' + esc(slotTitle(id)) + '</h2><small>' + b.t + '</small></div>' + tools() + '</div><div class="pb">';
    h += u.f ? '<p><b>' + (u.r ? 'За что отвечает: ' : 'Что питает: ') + '</b>' + esc(u.f.join('; ')) + '.</p>' : '<p>В вашей версии это место ничего не питает.</p>';
    if (u.na) h += '<p>У вас это не используется: ' + esc(u.na) + '.</p>';
    if (u.now > 0 && u.now === u.a2) h += '<div class="box chk"><b>На машине стоит ' + amp(u.now) + ' (фото от ' + day + ').</b> Столько же в таблице на стр. 27 книги. На стр. 156–157 и на заводском листе вашей модели здесь ' + amp(u.a) + '. Верьте наклейке на крышке блока. Наклейки нет: ставьте ' + amp(u.a) + ', так провод защищён лучше.</div>';
    else if (u.now > 0 && u.now !== u.a) h += '<div class="box warn"><b>На машине стоит ' + amp(u.now) + ', а по книге нужно ' + amp(u.a) + '.</b> По фото от ' + day + '.</div>';
    else if (u.now > 0) h += '<p>На машине стоит ' + amp(u.now) + ', совпадает ' + (u.by || 'с книгой') + ' (фото от ' + day + ').</p>';
    else if (u.now === 0 && !u.na && u.f) h += '<p>На машине это место пустое (фото от ' + day + '). Обычно так бывает, когда такого оборудования нет. Если оно есть и не работает, поставьте предохранитель ' + amp(u.a) + '.</p>';
    if (u.note) h += '<p>' + esc(u.note) + '</p>';
    if (u.c) h += '<h3>Когда есть ток</h3><p>' + (V.circ[u.c][0].toUpperCase() + V.circ[u.c].slice(1)) + ' (цепь ' + u.c + ').</p>';
    if (u.a2 && u.now !== u.a2) h += '<div class="box chk"><b>Сверить на машине.</b> ' + (u.a ? 'В другой таблице той же книги здесь ' + amp(u.a2) + '.' : 'По одной таблице книги место пустое, по другой здесь ' + amp(u.a2) + '.') + ' Верьте наклейке на крышке блока.</div>';
    if (u.to) h += '<h3>С чем связан</h3><div class="chips">' + u.to.map(function (n) { return '<button class="chip" data-n="' + n + '">' + esc(V.nodes[n] ? V.nodes[n].s : C.slotName(n) + ', ' + V.slots[n].s.toLowerCase()) + '</button>'; }).join('') + '</div>';
    if (u.f) {
      if (u.r || V.slotPins[id]) h += '<h3>' + (u.r ? 'Контакты' : 'Провода у гнезда') + '</h3>' + pinsHtml(V.slotPins[id] || [V.relayPins]);
      h += '<h3>Проверка тестером</h3>' + testsHtml(u.r ? V.relayTest : V.fuseTest) + '<div class="chips"><button class="chip" data-g="meter">Как мерить тестером</button></div>';
    }
    if (u.f) h += '<h3>Что ломается</h3>' + (u.r ? ['rel'] : ['fone', 'fagain']).map(function (f) { return faultHtml(f, false, 0); }).join('');
    h += '<h3>Где стоит</h3><div class="van">' + van(b.z) + '<span><b>' + z[2] + '</b>' + (st.tab === 'map' && !st.q && st.view === vw ? '' : '<button class="chip" data-v="' + vw + '" data-n="' + id + '">Показать на блоке</button>') + '</span></div><div style="height:14px"></div>' + srcList(u.src);
    return h + '</div>';
  }
  function tools() { return '<button class="ic" id="big" aria-label="' + (st.full ? 'Свернуть карточку' : 'Развернуть карточку') + '">' + (st.full ? '⌄' : '⌃') + '</button>' + (st.node ? '<button class="ic" id="cls" aria-label="Закрыть карточку">✕</button>' : ''); }
  function card(id) {
    if (V.slots[id]) return slotCard(id);
    var n = V.nodes[id], ls = C.linksOf(id), fs = C.faultsOf(id), vs = C.viewsOf(id), z = n.z && V.zones[n.z];
    var h = '<div class="ph"><div class="pic">' + ART.svg(id) + '</div><div class="t"><h2>' + esc(n.n) + '</h2>' + (n.c ? '<small>Код на схемах: ' + n.c.join(', ') + '</small>' : '') + '</div>' +
      tools() + '</div><div class="pb">';
    var ps = C.pinsOf(id), ts = V.tests[id] || [], to = function (k, t) { return '<button class="chip" data-j="' + k + '">' + t + '</button>'; };
    h += '<p>' + esc(n.p) + '</p>';
    h += '<div class="jp">' + to('f', 'Поломки') + (ps.length ? to('p', 'Контакты') : '') + (ts.length ? to('t', 'Проверка') : '') + to('l', 'Связи') + to('w', 'Где стоит') + (n.facts || n.mom ? to('m', 'Числа') : '') + (n.tips ? to('a', 'Советы') : '') + '</div>';
    if (n.warn) h += '<div class="box warn"><b>Внимание.</b> ' + esc(n.warn) + (n.warnSrc ? srcList(n.warnSrc) : '') + '</div>';
    h += '<h3 id="j-f">Что ломается</h3>' + (fs.length ? fs.map(function (f) { return faultHtml(f, false, 0, id); }).join('') : '<p class="src">Отдельных поломок этого узла в источниках не нашлось. Смотрите связанные узлы ниже.</p>');
    if (ps.length) h += '<h3 id="j-p">Контакты и провода</h3>' + pinsHtml(ps) + '<div class="chips"><button class="chip" data-g="colors">Что значат цвета</button></div>';
    if (ts.length) h += '<h3 id="j-t">' + (n.gd ? 'Как проверить' : 'Проверка тестером') + '</h3>' + testsHtml(ts) + '<div class="chips">' + (n.gd || ['meter']).map(function (k) { return '<button class="chip" data-g="' + k + '">' + V.guides.filter(function (g) { return g.id === k; })[0].n + '</button>'; }).join('') + '</div>';
    h += '<h3 id="j-l">С чем связан</h3>' + ls.map(function (l) {
      return '<button class="lk" data-n="' + l.other + '"><i class="dot" style="' + col(l.type) + '"></i><span><b>' + (l.dir === 'in' ? 'От: ' : l.dir === 'out' ? 'К: ' : 'Обмен: ') + esc(V.nodes[l.other].n) + '</b><span>' + V.types[l.type].t + '. ' + esc(l.text) + '</span></span></button>';
    }).join('');
    var us = C.slotsOf(id); if (us.length) h += '<h3>Предохранители и реле</h3>' + us.map(slotRow).join('');
    if (n.el && !ps.length) h += '<p class="src" style="margin-top:8px">Номеров контактов и цветов проводов здесь нет: на найденных схемах этот узел не показан.</p>';
    h += '<h3 id="j-w">Где стоит</h3><div class="van">' + van(n.z) + '<span>' + (z ? '<b>' + z[2] + '</b>' : '') + esc(n.w) + '</span></div>';
    if (n.facts) h += '<h3 id="j-m">Числа</h3>' + table(n.facts);
    if (n.mom) h += '<h3' + (n.facts ? '' : ' id="j-m"') + '>Моменты затяжки</h3>' + table(n.mom);
    if (n.check) h += '<div class="box chk"><b>Сверить на машине.</b> ' + esc(n.check) + '</div>';
    if (n.tips) h += '<h3 id="j-a">Советы</h3><ul class="tips">' + n.tips.map(function (t) { return '<li>' + esc(t[0]) + ' <span class="src">(' + s1(t[1]) + ')</span></li>'; }).join('') + '</ul>';
    h += '<h3>На схемах</h3><div class="chips">' + vs.map(function (v) { return '<button class="chip" data-v="' + v + '" data-n="' + id + '">' + V.views.filter(function (x) { return x.id === v; }).map(function (x) { return x.sub || x.t; })[0] + '</button>'; }).join('') + '</div><div style="height:14px"></div>' + srcList(n.src);
    return h + '</div>';
  }
  function drawCard() {
    var id = st.node || (wide() && st.tab === 'map' ? st.hov : null), el = $('card');
    document.body.classList.toggle('open', !!id);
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
    if (v.box) return drawBox(v, m);
    var used = {}; V.links.forEach(function (l) { if (v.way[l[0] + '>' + l[1]]) used[l[2]] = 1; }); // подписи цветов ставим первыми: от их высоты зависит место под схему
    $('legend').innerHTML = Object.keys(V.types).filter(function (t) { return used[t]; }).map(function (t) { return '<span><i style="' + col(t) + '"></i>' + V.types[t].t + '</span>'; }).join('');
    var g = C.geom(v, m.clientWidth, wide() ? $('main').getBoundingClientRect().bottom - m.getBoundingClientRect().top - $('main').scrollTop - $('foot').offsetHeight - 2 : 0), k = g.wide ? 1 : 0, w = '';
    m.className = (v.low ? 'low ' : '') + (g.wide ? 'wide ' : '') + (g.pc ? 'pc ' : ''); m.style.height = g.H + 'px';
    // самое длинное слово «Предохранители» должно помещаться в коробку
    m.style.setProperty('--fs', (g.wide ? Math.min(14.5, (g.w * .66 - 28) / 8.1) : g.pc && v.low ? Math.min(12.5, (g.w - 58) / 7.7) : Math.min(g.pc ? 14 : 12.5, (g.w - 6) / 8.2)).toFixed(2) + 'px');
    V.links.forEach(function (l) {
      var key = l[0] + '>' + l[1]; if (!v.way[key]) return;
      var pts = C.route(v, g, key), W = WIDTH[l[2]][k], a = k ? 9 : 7, d = C.path(pts, a, l[4] ? a : 0);
      w += '<g data-k="' + key + '" class="' + (l[4] ? 'rev' : '') + '" style="' + col(l[2]) + '"><path class="cas" stroke-width="' + (W + 2.4) + '" d="' + d + '"/><path class="col" stroke-width="' + W + '"' + (l[2] === 'mech' ? ' stroke-dasharray="7 3"' : '') + ' d="' + d + '"/>' + (W > 3 ? '<path class="hi" stroke-width="1" d="' + d + '"/>' : '') + '<path class="flow" stroke-width="' + Math.max(1.6, W * .5) + '" d="' + d + '"/>' + arrow(pts[pts.length - 2], pts[pts.length - 1], a, W) + (l[4] ? arrow(pts[1], pts[0], a, W) : '') + '<path class="tap" d="' + d + '"/></g>';
    });
    m.innerHTML = '<svg class="wires" aria-hidden="true">' + w + '</svg>' + Object.keys(v.at).map(function (id) {
      var b = C.box(v, g, id), n = V.nodes[id];
      return '<button class="nd' + (id === 'a53' ? ' ecu' + (v.at[id][2] ? ' tall' : '') : '') + '" data-id="' + id + '" style="left:' + b.x.toFixed(1) + 'px;top:' + b.y.toFixed(1) + 'px;width:' + b.w.toFixed(1) + 'px;height:' + b.h.toFixed(1) + 'px" aria-label="' + esc(n.n) + '">' + ART.svg(id) + '<span>' + esc(n.s) + (n.c && (g.wide || id === 'a53') ? '<small>' + n.c[0] + (n.c.length === 4 ? '–' + n.c[3] : '') + '</small>' : '') + '</span></button>';
    }).join('');
    light();
  }
  // ---------- блок предохранителей или реле: места стоят как на машине
  function drawBox(v, m) {
    var b = V.boxes[v.box], used = {}, few = v.box === 'dash' || v.box === 'col';
    function slot(id) {
      var u = V.slots[id], mark = u.na || !u.f ? ' off' : u.now > 0 && u.now !== u.a ? ' bad' : u.now === 0 ? ' emp' : ''; if (u.a) used[u.a] = 1;
      return '<button class="nd sl' + mark + (u.r ? ' rl' : '') + '" data-id="' + id + '" aria-label="' + esc(C.slotName(id) + '. ' + slotTitle(id)) + '"><i class="no">' + (u.r ? '' : esc(C.slotName(id).replace('№ ', ''))) + '</i>' +
        (u.r ? '<span class="nm"><b>' + esc(u.n) + '</b>' + esc(u.s) + '</span>' : '<i class="fz a' + String(u.a || 0).replace('.', '') + '">' + (u.a ? String(u.a).replace('.', ',') : '') + '</i><span class="nm">' + esc(u.s) + '</span>') + '</button>';
    }
    m.className = 'boxed ' + v.box; m.style.height = '';
    if (b.grid) m.innerHTML = '<div class="grid3">' + b.grid.map(function (row) { return row.map(function (c) { return '<div>' + c.map(function (k) { return slot('r' + k); }).join('') + '</div>'; }).join(''); }).join('') + '</div>';
    else m.innerHTML = (b.big ? '<div class="bigs">' + b.big.map(function (k) { return slot(v.box + k); }).join('') + '</div>' : '') + '<div class="cols' + (few ? ' few' : '') + '">' + b.cols.map(function (c, i) { return '<h4>' + b.names[i] + '</h4>' + c.map(function (n) { return slot(v.box + n); }).join(''); }).join('') + '</div>';
    $('legend').innerHTML = b.grid ? '<span>Верх рисунка совпадает с верхом блока</span>' : '<span>Цвет показывает амперы</span>' + '<span><i class="mk bad"></i>стоит другой</span>' + (v.box === 'col' ? '' : '<span><i class="mk emp"></i>на машине пусто</span>') + '<span><i class="mk off"></i>у вас не используется</span>';
    light();
  }
  function arrow(a, b, n, W) {
    var dx = Math.sign(Math.round(b.x - a.x)), dy = Math.sign(Math.round(b.y - a.y)), h = Math.max(4, W * .5 + 2.6), x = b.x - dx * n, y = b.y - dy * n;
    return '<path class="arr" d="M' + b.x.toFixed(1) + ' ' + b.y.toFixed(1) + 'L' + (x - dy * h).toFixed(1) + ' ' + (y - dx * h).toFixed(1) + 'L' + (x + dy * h).toFixed(1) + ' ' + (y + dx * h).toFixed(1) + 'Z"/>';
  }
  function light() { // подсветка связей выбранного узла
    var m = $('map'); if (!m) return;
    var id = st.hov || st.node, v = view(), on = {};
    if (v.box) {
      if (!V.slots[id] || C.slotView(id) !== v.id) id = null;
      m.querySelectorAll('.nd').forEach(function (b) { b.classList.toggle('sel', b.dataset.id === (st.node || id)); });
      $('info').innerHTML = id ? '<b>' + esc(C.slotName(id) + '. ' + slotTitle(id)) + '.</b> ' + (V.slots[id].f ? esc(V.slots[id].f.join('; ')) + '.' : '') : wide() ? 'Наведите на место: здесь будет написано, что оно питает.' : 'Нажмите на место: откроется, что оно питает.';
      return;
    }
    if (!v.at[id]) id = null;
    m.classList.toggle('lit', !!id);
    if (id) { on[id] = 1; C.linksOf(id).forEach(function (l) { if (v.way[l.key]) on[l.other] = 1; }); }
    m.querySelectorAll('.nd').forEach(function (b) { b.classList.toggle('on', !!on[b.dataset.id]); b.classList.toggle('sel', b.dataset.id === (st.node || id)); });
    m.querySelectorAll('.wires g').forEach(function (g) { var p = g.dataset.k.split('>'); g.classList.toggle('on', !!id && (p[0] === id || p[1] === id)); });
    var o = id ? C.linksOf(id).filter(function (l) { return !v.way[l.key]; }) : [];
    $('info').innerHTML = !id ? (wide() ? '<b>' + v.d + '.</b> Наведите на деталь или на провод.' : 'Нажмите на деталь или на провод.') :
      '<b>' + esc(V.nodes[id].n) + '.</b> Здесь подсвечено связей: ' + C.linksOf(id).filter(function (l) { return v.way[l.key]; }).length + (o.length ? ', ещё ' + o.length + ' на других схемах, они есть в карточке.' : '.');
  }
  function wire(key) {
    var l = V.links.filter(function (x) { return x[0] + '>' + x[1] === key; })[0]; if (!l) return;
    $('info').innerHTML = '<i class="dot" style="' + col(l[2]) + '"></i><b>' + esc(V.nodes[l[0]].n) + (l[4] ? ' и ' : ' → ') + esc(V.nodes[l[1]].n) + '.</b> ' + V.types[l[2]].t + '. ' + esc(l[3]);
  }

  // ---------- разделы
  function tabs() {
    return '<div class="views" role="tablist">' + V.views.filter(function (v, i, a) { return !v.sub || a[i - 1].t !== v.t; }).map(function (v) { var on = v.t === view().t; return '<button data-' + (v.sub ? 'grp' : 'view') + '="' + v.id + '" role="tab" aria-selected="' + on + '" class="' + (on ? 'on' : '') + '">' + v.t + '</button>'; }).join('') + '</div>';
  }
  function pageMap() {
    return '<div class="board">' + (view().sub ? '<div class="subs">' + V.views.filter(function (v) { return v.t === view().t; }).map(function (v) { return '<button data-view="' + v.id + '" class="' + (v.id === st.view ? 'on' : '') + '">' + v.sub + '</button>'; }).join('') + '</div>' : '') +
      '<div class="lead"><b>' + view().d + '</b><span class="legend" id="legend"></span></div><div id="map"></div><div id="foot"><div id="info" aria-live="polite"></div></div></div>';
  }
  function pageSym() {
    var s = V.symptoms.filter(function (x) { return x.id === st.sym; })[0];
    if (!s) return '<div class="page"><h2>Что случилось?</h2><p>Опишите поломку своими словами. Программа подберёт похожие из каталога.</p><textarea id="say" rows="3" maxlength="400" enterkeyhint="done" aria-label="Описание поломки" placeholder="Например: при заводе замок закрывается и снова открывается">' + esc(st.say) + '</textarea><div id="said" aria-live="polite">' + told() + '</div><h3>Или выберите похожее</h3><p>Дальше будут простые вопросы и список причин, начиная с дешёвых.</p><div class="grid">' + V.symptoms.map(function (x) { return '<button class="tile" data-sym="' + x.id + '">' + ART.svg({engine: 'cyl', sensor: 'b73', plug: 'glow', pipe: 'exh', dash: 'p15', fuse: 'fuses'}[x.i] || x.i) + x.n + '</button>'; }).join('') + '</div></div>';
    var cur = 'a', tr = st.trail.map(function (i) { var q = s.steps[cur], r = '<li>' + esc(q.q) + ' <b>' + esc(q.o[i][0]) + '</b></li>'; cur = q.o[i][1]; return r; }), q = s.steps[cur];
    var h = '<div class="page"><h2>' + s.n + '</h2>' + (tr.length ? '<ul class="trail">' + tr.join('') + '</ul>' : '');
    if (q.u) h += '<h3>Сначала посмотрите предохранители и реле</h3>' + q.u.map(slotRow).join('');
    if (q.r) h += '<h3>' + (q.r.length > 1 ? 'Проверяйте в таком порядке' : 'Вероятная причина') + '</h3>' + q.r.map(function (f, i) { return faultHtml(f, !i, q.r.length > 1 ? i + 1 : 0); }).join('') + '<p class="src">Это подсказка, где искать. Точный ответ даёт проверка на машине.</p>';
    else h += '<div class="q"><h3>' + esc(q.q) + '</h3>' + (q.h ? '<p>' + esc(q.h) + '</p>' : '') + '<div class="ans">' + q.o.map(function (o, i) { return '<button data-ans="' + i + '">' + esc(o[0]) + '</button>'; }).join('') + '</div></div>';
    return h + '<div class="rowb">' + (st.trail.length ? '<button class="btn" data-back="1">Назад на вопрос</button>' : '') + '<button class="btn" data-sym="">Все симптомы</button></div></div>';
  }
  function told() { // ответ на описание своими словами
    if (st.say.trim().length < 3) return '';
    var r = C.describe(st.say), f = r.f, ask = r.s.length ? '<h3>' + (f.length ? 'Уточнить вопросами' : 'Похоже на это, ответьте на вопросы') + '</h3>' + r.s.map(function (x) { return resRow('s', x.id, 'Вопросы и причины по порядку'); }).join('') : '';
    var fuse = r.u.length ? '<h3>Предохранители и реле</h3>' + r.u.map(function (x) { return slotRow(x.id); }).join('') : '';
    if (!f.length && !ask && !fuse) return '<div class="box chk"><b>Похожей поломки в каталоге нет.</b> Гадать программа не будет. Опишите иначе: что именно, когда, какой звук, запах или лампа. Сейчас в каталоге двигатель, топливо, электрика, свет, замок, стёкла, дворники, печка, кондиционер и ABS, а подвески, тормозов и коробки ещё нет.</div>';
    var list = f.length ? '<h3>' + (f.length > 1 ? 'Похожие поломки, сначала самые похожие' : 'Похожая поломка') + '</h3>' + f.map(function (x, i) { return faultHtml(x.id, false, f.length > 1 ? i + 1 : 0, null, 'Совпало: ' + x.hits.join(', ')); }).join('') : '';
    return (r.s.length && (!f.length || r.s[0].part > f[0].part) ? ask + fuse + list : list + fuse + ask) + '<p class="src">Это подсказка, где искать. Точный ответ даёт проверка на машине.</p>';
  }
  function resRow(kind, id, extra) {
    if (kind === 'u') return slotRow(id);
    var o = kind === 'n' ? V.nodes[id] : kind === 'f' ? V.faults[id] : V.symptoms.filter(function (x) { return x.id === id; })[0], pic = kind === 'n' ? id : kind === 'f' ? o.at[0] : null;
    return '<button class="res" data-' + (kind === 'n' ? 'n' : kind === 'f' ? 'fault' : 'sym') + '="' + id + '">' + (pic ? '<span class="pic">' + ART.svg(pic) + '</span>' : '') + '<span><b>' + esc(o.n) + '</b><small>' + extra + '</small></span></button>';
  }
  function guideRow(g) { return '<button class="res" data-g="' + g.id + '"><span><b>' + esc(g.n) + '</b><small>' + esc(g.d) + '</small></span></button>'; }
  function pageGuide() { // справочная таблица
    var g = V.guides.filter(function (x) { return x.id === st.guide; })[0], h = '<div class="page gd"><h2>' + esc(g.n) + '</h2>';
    h += g.parts.map(function (x) {
      return (x.h ? '<h3>' + esc(x.h) + '</h3>' : '') + (x.warn ? '<div class="box warn">' : '') + (x.p || []).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') + (x.warn ? '</div>' : '') +
        (x.rows ? '<table class="tb">' + x.rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>' : '');
    }).join('');
    if (g.colors) {
      h += '<h3>Какой цвет</h3><p>Нажмите на основной цвет провода, и ниже будет список, где такой есть.</p><div class="cw">' + Object.keys(V.wires).map(function (k) { return '<button data-w="' + k + '" class="' + (st.wire === k ? 'on' : '') + '" aria-pressed="' + (st.wire === k) + '">' + swatch({cs: [k]}) + '<span>' + V.wires[k][0] + '<small>' + k + '</small></span></button>'; }).join('') + '</div>';
      if (st.wire) {
        var ls = C.wiresOf(st.wire);
        h += '<h3 id="wl">Где есть ' + V.wires[st.wire][0] + '</h3>' + (ls.length ? '<table class="pn">' + ls.map(function (x) { return '<tr><td class="sw">' + swatch(x.w) + '</td><td><button class="wl" data-n="' + x.node + '"><b>' + esc(V.nodes[x.node].n) + ', контакт ' + esc(x.pin) + '</b><small>' + esc(x.text) + '. ' + esc(x.w.t) + ', ' + esc(x.w.id) + '</small></button></td></tr>'; }).join('') + '</table>' : '<p>На ваших схемах такого основного цвета нет.</p>');
      }
    }
    return h + '<div style="height:12px"></div>' + srcList(g.src) + '<div class="rowb"><button class="btn" data-tab="list">Все таблицы и узлы</button></div></div>';
  }
  function pageList() {
    if (st.guide) return pageGuide();
    return '<div class="page">' + PART.html() + '<h2>Справочные таблицы</h2>' + V.guides.map(guideRow).join('') + '<h2 style="margin-top:26px">Все узлы</h2><p>Двигатель, топливо, электрика, свет, замок, стёкла, дворники, печка, кондиционер, подвеска, руль, тормоза, ABS, сцепление, коробка и кузов.</p>' + GROUPS.map(function (g) {
      return '<h3>' + g[1] + '</h3>' + Object.keys(V.nodes).filter(function (k) { return V.nodes[k].g === g[0]; }).map(function (k) { return resRow('n', k, (V.nodes[k].c ? V.nodes[k].c[0] + '. ' : '') + esc(V.nodes[k].p.split('. ')[0]).replace(/\.$/, '') + '.'); }).join('');
    }).join('') + '</div>';
  }
  function pageFind() {
    var r = C.search(st.q), by = function (k) { return r.filter(function (x) { return x.kind === k; }).slice(0, 8); }, s = by('s'), n = by('n'), f = by('f'), u = by('u'), gd = by('g');
    var num = C.part(st.q) ? '<section class="part">' + PART.links(st.q) + '</section>' : ''; if (num && !r.length) return '<div class="page">' + num + '</div>';
    if (!r.length && /\S\s+\S/.test(st.q)) { var say = st.say; st.say = st.q; var t = told(); st.say = say; return '<div class="page"><h2>Поиск по описанию</h2>' + t + '</div>'; }
    if (!r.length) return '<div class="page"><h2>Ничего не нашлось</h2><p>Попробуйте одно слово: название детали, код с детали или симптом. Например: форсунка, B39, дымит.</p></div>';
    var parts = [];
    if (s.length) parts.push([s[0].score, '<h3>Симптомы</h3>' + s.map(function (x) { return resRow('s', x.id, 'Вопросы и причины по порядку'); }).join('')]);
    if (n.length) parts.push([n[0].score, '<h3>Узлы</h3>' + n.map(function (x) { return resRow('n', x.id, esc(V.nodes[x.id].p)); }).join('')]);
    if (f.length) parts.push([f[0].score, '<h3>Поломки</h3>' + f.map(function (x) { return faultHtml(x.id, false); }).join('')]);
    if (u.length) parts.push([u[0].score, '<h3>Предохранители и реле</h3>' + u.map(function (x) { return slotRow(x.id); }).join('')]);
    if (gd.length) parts.push([gd[0].score, '<h3>Справочные таблицы</h3>' + gd.map(function (x) { return guideRow(V.guides.filter(function (g) { return g.id === x.id; })[0]); }).join('')]);
    parts.sort(function (a, b) { return b[0] - a[0]; });
    return '<div class="page">' + num + (r.fixed ? '<p>Понял как «' + esc(r.fixed) + '».</p>' : '') + parts.map(function (x) { return x[1]; }).join('') + '</div>';
  }
  function render(keep) {
    var m = $('main'), y = keep ? (wide() ? m.scrollTop : scrollY) : 0, find = st.q.trim();
    m.className = !find && st.tab === 'map' ? 'dark' : '';
    $('tabs').innerHTML = !find && st.tab === 'map' ? tabs() : '';
    m.innerHTML = find ? pageFind() : st.tab === 'map' ? pageMap() : st.tab === 'sym' ? pageSym() : pageList();
    document.querySelectorAll('#nav button').forEach(function (b) { var on = !find && b.dataset.tab === st.tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $('clr').hidden = !st.q;
    if (!find && st.tab === 'map') { drawMap(); var on = document.querySelector('.views .on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 60; }
    drawCard(); note();
    if (wide()) m.scrollTop = y; else scrollTo(0, y);
  }
  function reveal() { // на телефоне карточка снизу: поднять выбранную деталь над ней
    var b = document.querySelector('.nd.sel'); if (!b) return;
    if (wide()) { b.scrollIntoView({block: 'nearest'}); return; }
    var top = document.querySelector('header').offsetHeight, r = b.getBoundingClientRect(), free = innerHeight * .5;
    if (r.top < top + 6 || r.bottom > free) scrollTo({top: Math.max(0, scrollY + r.top - top - Math.max(8, (free - top - r.height) / 2)), behavior: 'smooth'});
  }

  // ---------- переходы: адрес после # хранит место, поэтому «назад» на телефоне закрывает карточку
  // у каждого места в истории браузера свой номер и вид экрана: по ним работают стрелки у названия
  var pos = -1, end = 0, places = [], tipT = 0;
  function note() {
    var s = [st.tab, st.view, st.sym, st.trail.slice(), st.q, st.guide]; places[pos] = {h: location.hash, s: s};
    try { history.replaceState({i: pos, s: s}, ''); } catch (e) {}
    document.querySelectorAll('#hist button').forEach(function (b) { b.setAttribute('aria-disabled', b.dataset.hist < 0 ? pos < 1 : pos >= end); });
  }
  function step(d) {
    if (d < 0 ? pos < 1 : pos >= end) { // некуда: сказать об этом, а не молчать
      $('tip').textContent = d < 0 ? 'Назад пока некуда. ' + (wide() ? 'Щёлкните' : 'Нажмите') + ' любую деталь или другую схему, и стрелка вернёт обратно.' : 'Вперёд пока некуда: эта стрелка работает после «назад».';
      $('tip').className = 'on'; clearTimeout(tipT); tipT = setTimeout(function () { $('tip').className = ''; }, 4000); return;
    }
    var p = self !== top && places[pos + d]; // внутри чужой страницы историей браузера распоряжается она, идём по своему списку
    if (!p) return history.go(d);
    try { history.replaceState({i: pos + d, s: p.s}, '', p.h || '#'); } catch (e) { return history.go(d); }
    apply(true);
  }
  function place() { // пришли на место: новое получает следующий номер, прошлое возвращает свой вид
    var h = history.state;
    $('tip').className = '';
    if (!h || !h.s) { end = ++pos; places.length = pos; return; }
    pos = h.i; end = Math.max(end, pos);
    st.tab = h.s[0]; st.view = h.s[1]; st.sym = h.s[2]; st.trail = h.s[3].slice(); st.q = $('q').value = h.s[4]; st.guide = h.s[5];
  }
  function go(h) { if (location.hash === h) apply(); else location.hash = h; }
  function apply(moved) {
    var m = /^#(v|n|s|g)-(\w+)$/.exec(location.hash), was = JSON.stringify([st.tab, st.view, st.sym, st.q, st.guide, st.trail]);
    st.hov = null; if (moved) place();
    if (m && m[1] === 'n' && (V.nodes[m[2]] || V.slots[m[2]])) {
      st.node = m[2];
      if (st.tab === 'map' && !st.q && V.slots[st.node]) st.view = C.slotView(st.node);
      else if (st.tab === 'map' && !st.q && !view().at[st.node]) st.view = C.viewsOf(st.node)[0];
    } else {
      st.node = null; st.full = false;
      if (m && m[1] === 'v' && V.views.some(function (v) { return v.id === m[2]; })) { st.tab = 'map'; st.view = m[2]; }
      if (m && m[1] === 's') { st.tab = 'sym'; if (st.sym !== m[2]) st.trail = []; st.sym = V.symptoms.some(function (s) { return s.id === m[2]; }) ? m[2] : null; }
      if (m && m[1] === 'g') { st.tab = 'list'; st.guide = V.guides.some(function (g) { return g.id === m[2]; }) ? m[2] : null; }
      if (location.hash === '#list') { st.tab = 'list'; st.guide = null; }
      if (location.hash === '#sym') { st.tab = 'sym'; st.sym = null; st.trail = []; }
      if (!location.hash) { st.tab = 'map'; }
    }
    if (was !== JSON.stringify([st.tab, st.view, st.sym, st.q, st.guide, st.trail]) || !$('main').innerHTML) render(false); else { light(); drawCard(); note(); }
    if (st.node) reveal();
  }
  addEventListener('hashchange', function () { apply(true); });

  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,[data-k]'); if (!t) { if (e.target.id === 'ov') $('ov').className = ''; return; }
    var d = t.dataset;
    if (t.classList.contains('nd')) return go(st.node === d.id ? '#v-' + st.view : '#n-' + d.id);
    if (d.k) return wire(d.k);
    if (d.hist) return step(+d.hist);
    if (d.grp) { st.node = null; return go('#v-' + d.grp); }
    if (d.view) { st.node = null; return go('#v-' + d.view); }
    if (d.tab) { st.q = $('q').value = ''; var h = d.tab === 'map' ? '#v-' + st.view : '#' + d.tab; if (location.hash === h) { if (d.tab === 'sym') { st.sym = null; st.trail = []; } render(false); } else go(h); return; }
    if (d.v) { st.view = d.v; st.tab = 'map'; st.q = $('q').value = ''; st.full = false; st.node = d.n; $('main').innerHTML = ''; return go('#n-' + d.n); }
    if (d.n) { st.hov = null; return go('#n-' + d.n); }
    if (d.g) { st.q = $('q').value = ''; st.node = null; st.full = false; if (location.hash === '#g-' + d.g) return apply(); $('main').innerHTML = ''; return go('#g-' + d.g); }
    if (d.w) { st.wire = st.wire === d.w ? null : d.w; render(true); if (st.wire) $('wl').scrollIntoView({block: 'start', behavior: 'smooth'}); return; }
    if (d.j) { var pb = document.querySelector('#card .pb'), at = $('j-' + d.j); return pb.scrollTo({top: at.getBoundingClientRect().top - pb.getBoundingClientRect().top + pb.scrollTop - (st.full || wide() ? 52 : 8), behavior: 'smooth'}); }
    if (d.fault) return;
    if (d.sym !== undefined) { st.q = $('q').value = ''; st.trail = []; st.tab = 'sym'; st.sym = d.sym || null; var hs = d.sym ? '#s-' + d.sym : '#sym'; if (location.hash === hs) render(false); else { $('main').innerHTML = ''; go(hs); } return; }
    if (d.ans) { st.trail.push(+d.ans); return render(false); }
    if (d.back) { st.trail.pop(); return render(false); }
    if (t.id === 'cls') { st.node = null; st.full = false; return go(st.tab === 'map' ? '#v-' + st.view : st.tab === 'sym' ? (st.sym ? '#s-' + st.sym : '#sym') : st.guide ? '#g-' + st.guide : '#list'); }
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
  document.addEventListener('input', function (e) { if (e.target.id === 'say') { st.say = e.target.value; $('said').innerHTML = told(); } });
  $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter') this.blur(); });

  function help() {
    $('ovb').innerHTML = '<h2>Как пользоваться</h2><p><b>Версия ' + VER[0] + ' от ' + VER[1] + '.</b> На телефоне и на компьютере номер должен совпадать.</p><ul><li><b>Схема.</b> ' + (wide() ? 'Наведите на деталь, и загорятся её провода и трубки, справа откроется карточка. Щелчок закрепляет карточку.' : 'Нажмите на деталь: загорятся её провода и трубки, снизу откроется карточка. Стрелка разворачивает её на весь экран.') + '</li><li><b>Стрелки у названия.</b> Возвращают на прошлую карточку или схему и обратно.</li><li><b>Предохранители и реле.</b> Места стоят как на машине. Нажмите на место, и откроется, что оно питает.</li><li><b>Что случилось.</b> Опишите поломку своими словами или выберите симптом и ответьте на вопросы. Причины идут от вероятных и дешёвых к дорогим.</li><li><b>Контакты и проверка.</b> В карточке детали: номер контакта, цвет провода, что померить тестером и сколько должно быть. Ниже написано, что значит другое число.</li><li><b>Справочные таблицы.</b> Раздел «Все узлы»: цвета проводов, как мерить тестером, номера клемм, массы кузова, сокращения на сканере.</li><li><b>Поиск.</b> Пишите обычными словами или код с детали: «нет тяги», «B39», цвет провода «rt/ws». Опечатка и забытая раскладка не мешают. Можно вставить и номер детали.</li><li><b>Номер детали.</b> Раздел «Все узлы», сверху. Введите номер или снимите наклейку, и программа откроет поиск по магазинам. Фото остаётся в телефоне.</li></ul>' +
      '<p><span class="bd no">Ехать нельзя</span> <span class="bd care">Осторожно, до гаража</span> <span class="bd ok">Ехать можно</span></p>' +
      '<h3>Откуда данные</h3><ul><li>«Книга» это ваше руководство Mercedes Vito CDI 1998–2004, рядом номер страницы.</li><li>Ссылки ведут на форумы и сайты. Они найдены поиском, целиком все страницы не перечитаны, часть написана про похожие Mercedes с тем же двигателем.</li><li>«Обычная практика» значит, что в ваших файлах этого нет.</li><li>«Сверить на машине» стоит там, где источники расходятся.</li><li>Линии на схеме показывают, что с чем связано, а не настоящую укладку проводов и трубок.</li></ul><button class="btn" id="ovc">Понятно</button>';
    $('ov').className = 'on'; $('ovc').focus({preventScroll: true}); $('ov').scrollTop = 0; // иначе окно открывается с конца и версии не видно
  }
  var W0 = 0;
  addEventListener('resize', function () { var m = $('map'); if (innerWidth !== W0) { W0 = innerWidth; if (m) drawMap(); $('card').dataset.id = ''; drawCard(); } });
  W0 = innerWidth;
  apply(true);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
