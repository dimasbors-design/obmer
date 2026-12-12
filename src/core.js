// ДомоПлан Обмер — ядро: разбор фраз, геометрия, расчёт объёмов.
(function (root) {
  'use strict';
  var UNITS = {ноль:0,нуль:0,один:1,одна:1,одно:1,раз:1,два:2,две:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9};
  var TEENS = {десять:10,одиннадцать:11,двенадцать:12,тринадцать:13,четырнадцать:14,пятнадцать:15,шестнадцать:16,семнадцать:17,восемнадцать:18,девятнадцать:19};
  var TENS = {двадцать:20,тридцать:30,сорок:40,пятьдесят:50,шестьдесят:60,семьдесят:70,восемьдесят:80,девяносто:90};
  var HUND = {сто:100,двести:200,триста:300,четыреста:400,пятьсот:500,шестьсот:600,семьсот:700,восемьсот:800,девятьсот:900};
  var THOUS = {тысяча:1,тысячи:1,тысяч:1};

  function norm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е')
      .replace(/(\d+):(\d\d)(?!\d)/g, '$1#$2')            // «03:20» (так Safari пишет «три двадцать») = 3,20
      .replace(/(\d)[,.](\d)/g, '$1#$2')       // десятичная запятая
      .replace(/(\d)\s*(мм|см|м)(?![а-я])/g, '$1 $2 ')            // «1м40», «1м 40»
      .replace(/(^|[^а-я])(мм|см|м)(?=\d)/g, '$1$2 ')
      .replace(/[^a-zа-я0-9#\s-]/g, ' ').replace(/-/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function tokens(s) { var n = norm(s); return n ? n.split(' ').filter(function (w) { return w !== 'unk'; }) : []; }

  function numInfo(w) {
    if (/^\d+#\d+$/.test(w)) return {v: parseFloat(w.replace('#', '.')), r: 0, dec: true};
    if (/^0\d+$/.test(w)) return {v: parseFloat('0.' + w.slice(1)), r: 0, dec: true};   // Safari: «ноль ноль пять» → «005» = 0,05; «085» = 0,85
    if (/^\d+$/.test(w)) return {v: parseInt(w, 10), r: 0, dig: true};
    if (w in UNITS) return {v: UNITS[w], r: 1};
    if (w in TEENS) return {v: TEENS[w], r: 1.5};
    if (w in TENS) return {v: TENS[w], r: 2};
    if (w in HUND) return {v: HUND[w], r: 3};
    if (w in THOUS) return {v: 1000, r: 4, th: true};
    return null;
  }
  function unitWord(w) {
    if (/^(м|метр|метра|метров)$/.test(w)) return 'm';
    if (/^(см|сантиметр|сантиметра|сантиметров)$/.test(w)) return 'cm';
    if (/^(мм|миллиметр|миллиметра|миллиметров)$/.test(w)) return 'mm';
    return null;
  }
  // Читает подряд идущие числа начиная с i. Возвращает {groups:[...], unit, next}
  function readNumber(tk, i) {
    var groups = [], cur = null, unit = null;
    for (; i < tk.length; i++) {
      var w = tk[i], u = unitWord(w);
      if (u) {
        // «метр десять» = 1,10: «метр» без числа перед ним — это один метр
        if (u === 'm' && !cur && !groups.length && (w === 'м' || /^метр/.test(w)) && i + 1 < tk.length && numInfo(tk[i + 1])) { cur = {v: 1, last: 9}; unit = 'm'; continue; }
        if (w === 'метр' && !cur && !groups.length) { cur = {v: 1, last: 9, dec: true}; unit = 'm'; continue; }   // «ширина метр» = 1,00
        unit = unit || u; continue;
      }
      if (w === 'полтора' || w === 'полторы') { if (cur) groups.push(cur); cur = {v: 1.5, last: 9, dec: true}; continue; }
      if (w === 'полметра' || (w === 'пол' && /^метр/.test(tk[i + 1] || ''))) { if (cur) groups.push(cur); cur = {v: 0.5, last: 9, dec: true}; unit = 'm'; if (w === 'пол') i++; continue; }
      // «три с половиной» = 3,5
      if (w === 'с' && /^половин/.test(tk[i + 1] || '') && cur && !cur.dec) { cur.v += 0.5; cur.dec = true; cur.last = 9; i++; continue; }
      // «пять и пять» = 5,5; «два и сорок» = 2,40; «три целых две десятых» = 3,2; «три запятая ноль пять» = 3,05
      if (/^(и|запятая|точка|целых|целая)$/.test(w) && cur && !cur.dec && cur.v < 20 && i + 1 < tk.length && numInfo(tk[i + 1])) {
        var sub = readNumber(tk, i + 1), f0 = sub.groups[0], fr = null;
        if (sub.groups.length === 1 && !f0.dec && f0.v < 100) { var tw = tk[sub.next] || ''; fr = f0.v / (/^десят/.test(tw) ? 10 : /^сот/.test(tw) ? 100 : f0.v < 10 ? 10 : 100); if (/^(десят|сот)/.test(tw)) sub.next++; }
        else if (sub.groups.length === 2 && f0.v === 0 && sub.groups[1].v < 10) fr = sub.groups[1].v / 100;
        if (fr != null) { cur.v = round3(cur.v + fr); cur.dec = true; cur.last = 9; unit = unit || sub.unit; i = sub.next - 1; continue; }
      }
      var n = numInfo(w);
      if (!n) break;
      if (n.r === 0) { if (cur) groups.push(cur); cur = {v: n.v, last: 9, dec: n.dec}; continue; }
      if (n.th) { if (!cur) cur = {v: 1, last: 0}; cur.v *= 1000; cur.last = 4; continue; }
      var cont = cur && !cur.dec && cur.last !== 9 && (
        (cur.last === 4 && n.r < 4) || (cur.last === 3 && n.r < 3) || (cur.last === 2 && n.r === 1));
      if (cont) { cur.v += n.v; cur.last = n.r; }
      else { if (cur) groups.push(cur); cur = {v: n.v, last: n.r}; }
    }
    if (cur) groups.push(cur);
    return {groups: groups, unit: unit, next: i};
  }
  function numStart(tk, i) { var w = tk[i]; return !!w && (!!numInfo(w) || w === 'полтора' || w === 'полторы' || w === 'полметра' || w === 'метр' || (w === 'пол' && /^метр/.test(tk[i + 1] || '')) || ((w === 'м' || /^метр/.test(w)) && i + 1 < tk.length && !!numInfo(tk[i + 1]))); }
  // Группы чисел -> метры
  function toMeters(groups, unit) {
    if (!groups.length) return null;
    var g = groups.map(function (x) { return x.v; });
    if (groups.length === 1) {
      var v = g[0];
      if (unit === 'm' || groups[0].dec) return v;
      if (unit === 'cm') return v / 100;
      if (unit === 'mm') return v / 1000;
      if (v < 10) return v;
      if (v < 1000) return v / 100;
      return v / 1000;
    }
    var m = g[0], rest = g.slice(1);
    // «три шесть пять» / «три ноль пять» — цифры после метров читаем как сантиметры
    if (rest.length === 2 && rest[0] < 10 && rest[1] < 10) return m + (rest[0] * 10 + rest[1]) / 100;
    var r = rest[0];
    // «ноль восемь» = 0,80, «ноль пять» = 0,50 (а «ноль ноль пять» = 0,05)
    if (m === 0 && rest.length === 1 && r < 10 && !groups[1].dec) return r / 10;
    if (unit === 'mm' || r >= 100) return m + r / 1000;
    return m + r / 100;
  }
  function round3(x) { return Math.round(x * 1000) / 1000; }

  var OPEN = {окно:'window',окна:'window',окошко:'window',дверь:'door',двери:'door',дверной:'opening',проем:'opening',проема:'opening',арка:'opening',ниша:'niche',ниши:'niche',короб:'box',выступ:'box',колонна:'box',пилон:'box'};
  var ITEMS = {радиатор:'radiator',батарея:'radiator',стояк:'riser',щиток:'panel',щит:'panel',розетка:'socket',выключатель:'switch',вентиляция:'vent',вытяжка:'vent',труба:'pipe',счетчик:'meter',котел:'boiler'};
  var FIELD = {отступ:'offset',отступа:'offset',от:'offset',ширины:'width',высоты:'height',подоконника:'sill',откоса:'reveal',глубины:'depth',слева:'offset',ширина:'width',шириной:'width',высота:'height',высотой:'height',подоконник:'sill',низ:'sill',откос:'reveal',откосы:'reveal',глубина:'depth',глубиной:'depth',толщина:'reveal'};
  var POS = ['offset', 'width', 'height', 'reveal', 'sill'];
  var WALLW = {стена: 1, стене: 1, стену: 1, стенка: 1, стенке: 1, стены: 1};
  var GEN_RU = {window: 'окна', door: 'двери', opening: 'проёма', niche: 'ниши', box: 'короба', radiator: 'радиатора', riser: 'стояка', panel: 'щитка', socket: 'розетки', switch: 'выключателя', vent: 'вентиляции', pipe: 'трубы', meter: 'счётчика', boiler: 'котла'};
  // «второе», «третья», «первую» — порядковый номер окна, двери, стены
  var ORD = {перв: 1, втор: 2, трет: 3, четверт: 4, пят: 5, шест: 6, седьм: 7, восьм: 8, девят: 9};
  function ordNum(w) { var m = /^(перв|втор|четверт|пят|шест|седьм|восьм|девят)(ое|ая|ый|ой|ую|ого)$/.exec(w || '') || /^(трет)(ий|ья|ье|ью|ьего|ьей)$/.exec(w || ''); return m ? ORD[m[1]] : null; }
  // оборудование в любой форме: «розетка», «розетки», «розеток», «розетку»
  var ITEM_RE = [[/^радиатор(а|ы|ов)?$|^батаре(я|и|й|ю)$/, 'radiator'], [/^стояк(а|и|ов)?$/, 'riser'], [/^щит(ок|ка|ки|ков|а|ы|ов)?$/, 'panel'], [/^розет(ка|ки|ок|ку)$/, 'socket'], [/^выключател(ь|я|и|ей)$/, 'switch'], [/^вентиляци(я|и|ю)$|^вытяж(ка|ки|ек|ку)$/, 'vent'], [/^труб(а|ы|у)?$/, 'pipe'], [/^счетчик(а|и|ов)?$/, 'meter'], [/^кот(ел|ла|лы|лов)$/, 'boiler']];
  function itemType(w) { if (!w) return null; if (ITEMS.hasOwnProperty(w)) return ITEMS[w]; for (var k = 0; k < ITEM_RE.length; k++) if (ITEM_RE[k][0].test(w)) return ITEM_RE[k][1]; return null; }
  function openType(w) { if (!w) return null; if (OPEN.hasOwnProperty(w)) return OPEN[w]; return /^(окн|окошк)/.test(w) ? 'window' : /^двер/.test(w) ? 'door' : /^(проем|арк)/.test(w) ? 'opening' : /^ниш/.test(w) ? 'niche' : /^(короб|выступ|колонн|пилон)/.test(w) ? 'box' : null; }
  var QTYW = /^(штук|штуки|штука|шт)$/;
  var ROOMBASE = {кухня: 1, спальня: 1, детская: 1, ванная: 1, санузел: 1, туалет: 1, коридор: 1, прихожая: 1, гостиная: 1, зал: 1, балкон: 1, лоджия: 1, кладовая: 1, кладовка: 1, гардероб: 1, гардеробная: 1, кабинет: 1, холл: 1, тамбур: 1, столовая: 1, котельная: 1, постирочная: 1, мансарда: 1, веранда: 1, терраса: 1, гараж: 1, подвал: 1, студия: 1, душевая: 1, сауна: 1, мастерская: 1, чердак: 1, бойлерная: 1, прачечная: 1, игровая: 1, библиотека: 1};
  // название помещения без слова «комната»: «кухня», «кухня-гостиная», «спальня два», «вторая спальня», «санузел совмещённый», «детская комната»
  function roomName(tk) {
    if (!tk.length || tk.length > 3) return null;
    if (tk.join(' ') === 'сан узел') return 'сан узел';
    var base = 0, num = null, out = [];
    for (var i = 0; i < tk.length; i++) {
      var w = tk[i], n = numInfo(w);
      if (ROOMBASE.hasOwnProperty(w)) { base++; out.push(w); }
      else if (w === 'комната' && i > 0) out.push(w);
      else if (n && !n.dec && n.v >= 1 && n.v <= 20 && n.v === Math.round(n.v) && i > 0 && num == null) num = n.v;
      else if (ordNum(w) && num == null) num = ordNum(w);
      else if (/(ая|яя|ое|ее|ой|ый|ий)$/.test(w) && !FIELD.hasOwnProperty(w) && !OPEN.hasOwnProperty(w)) out.push(w);
      else return null;
    }
    if (!base) return null;
    if (num != null) out.push(String(num));
    return out.join(' ');
  }
  // «удалить окно 2», «удали стену 3», «убрать работу 1», «удалить второе окно на стене 1»
  function parseDelete(tk) {
    var kind = null, no = null, wall = null, last = false, bad = [], ord = null;
    for (var i = 0; i < tk.length; i++) {
      var w = tk[i], k = null;
      if (/^последн/.test(w)) { last = true; continue; }
      if (/^(номер|на|в|у|с|со|из|эту|этот|это)$/.test(w)) continue;
      if (ordNum(w) && i + 1 < tk.length) { ord = ordNum(w); continue; }
      if (/^стен/.test(w)) k = 'wall';
      else if (openType(w)) k = openType(w);
      else if (itemType(w)) k = itemType(w);
      else if (/^работ/.test(w)) k = 'work';
      else if (/^(заметк|примечан|комментар)/.test(w)) k = 'note';
      else if (/^диагонал/.test(w)) k = 'diag';
      else if (/^(комнат|помещен)/.test(w)) k = 'room';
      if (!k) { bad.push(w); continue; }
      var n = ord, j = i + 1; ord = null;
      if (tk[j] === 'номер') j++;
      if (n == null && j < tk.length && numInfo(tk[j]) && !numInfo(tk[j]).dec) { n = numInfo(tk[j]).v; i = j; }
      else if (n == null && ordNum(tk[j])) { n = ordNum(tk[j]); i = j; }
      if (k === 'wall') wall = {n: n}; else { kind = k; no = n; }
    }
    if (bad.length || (!kind && !wall && !last)) return {cmd: 'error', msg: 'Скажите, что удалить: «удалить окно 2», «удалить стену 3», «удалить работу 1». Последнюю команду убирает слово «отмена»'};
    if (!kind && wall) return {cmd: 'delete', what: 'wall', no: wall.n, last: last};
    return {cmd: 'delete', what: kind, no: no, wall: wall ? wall.n : null, last: last};
  }

  function parseFields(tk, start, posOrder) {
    var out = {}, field = null, pos = 0, i = start, extra = [], lastNum = null, lastPos = false;
    while (i < tk.length) {
      var w = tk[i];
      if (w === 'от' && (tk[i + 1] === 'угла' || tk[i + 1] === 'края')) { field = 'offset'; i += 2; continue; }
      // «отступ от окна пятьдесят» — отступ от правого края предыдущего окна/двери на этой стене
      if ((w === 'от' || w === 'после') && (tk[i + 1] in OPEN || tk[i + 1] === 'предыдущего')) { out.rel = OPEN[tk[i + 1]] || 'any'; field = 'offset'; i += 2; continue; }
      // «без откосов», «откосов нет», «нет откоса» — откос 0 (проём на всю толщину стены)
      if ((w === 'без' || w === 'нет') && /^откос/.test(tk[i + 1] || '')) { out.reveal = 0; i += 2; continue; }
      if (/^откос/.test(w) && tk[i + 1] === 'нет') { out.reveal = 0; i += 2; continue; }
      if (w === 'на' && WALLW[tk[i + 1]]) { i++; continue; }
      // «окно 120 на 140» — это ширина на высоту, а не отступ и ширина
      if (w === 'на' && numStart(tk, i + 1) && (lastNum === 'width' || (lastPos && lastNum === 'offset' && out.width == null))) {
        if (lastNum === 'offset') { out.width = out.offset; delete out.offset; }
        field = 'height'; lastNum = null; i++; continue;
      }
      if (WALLW[w]) {                       // «стена три» внутри фразы проёма — номер стены
        i++; if (tk[i] === 'номер') i++;
        if (i < tk.length && numInfo(tk[i])) {
          var rn = readNumber(tk, i); out.wall = rn.groups[0].v;
          rn.groups.slice(1).forEach(function (g) { while (pos < posOrder.length && out[posOrder[pos]] != null) pos++; if (pos < posOrder.length) out[posOrder[pos++]] = round3(toMeters([g], rn.unit)); });
          i = rn.next;
        }
        continue;
      }
      if (w in FIELD) { field = FIELD[w]; i++; continue; }
      if (w === 'в' || w === 'на') {          // «в коридор»
        var rest = []; i++;
        while (i < tk.length && !(tk[i] in FIELD) && !numInfo(tk[i])) { rest.push(tk[i]); i++; }
        if (rest.length) out.to = rest.join(' ');
        continue;
      }
      if (numStart(tk, i)) {
        var r = readNumber(tk, i);
        if (field) { out[field] = round3(toMeters(r.groups, r.unit)); lastNum = field; lastPos = false; field = null; }
        else {
          // без ключевых слов — каждая группа отдельное значение по порядку
          r.groups.forEach(function (g) { while (pos < posOrder.length && out[posOrder[pos]] != null) pos++; if (pos < posOrder.length) { lastNum = posOrder[pos]; lastPos = true; out[posOrder[pos++]] = round3(toMeters([g], r.unit)); } });
        }
        i = r.next; continue;
      }
      extra.push(w); i++;
    }
    if (extra.length) out.note = extra.join(' ');
    return out;
  }

  var TYPE_RU = {window:'окно',door:'дверь',opening:'проём',niche:'ниша',box:'короб',radiator:'радиатор',riser:'стояк',panel:'щиток',socket:'розетка',switch:'выключатель',vent:'вентиляция',pipe:'труба',meter:'счётчик',boiler:'котёл'};
  function fmt(m) { return m == null ? '—' : (Math.round(m * 100) / 100).toFixed(2).replace('.', ','); }
  function say(m) { // для озвучки: 3.42 -> «3 42»
    if (m == null) return '';
    var cm = Math.round(m * 100), a = Math.floor(cm / 100), b = cm % 100;
    return a ? (b ? a + ' ' + (b < 10 ? '0' + b : b) : a + ' метра') : b + ' сантиметров';
  }

  // Разбор одной фразы -> команда
  function parse(text) {
    var tk = tokens(text);
    if (!tk.length) return {cmd: 'none'};
    // «второе окно …» = «окно номер 2 …», «третья стена …» = «стена номер 3 …»
    var on0 = ordNum(tk[0]);
    if (on0 && OPEN.hasOwnProperty(tk[1])) tk = [tk[1], 'номер', String(on0)].concat(tk.slice(2));
    else if (on0 && WALLW[tk[1]]) tk = ['стена', 'номер', String(on0)].concat(tk.slice(2));
    // «балконная дверь …», «левое окно …» — признак уходит в примечание проёма
    var adj = null;
    if (tk.length >= 2 && OPEN.hasOwnProperty(tk[1]) && !OPEN.hasOwnProperty(tk[0]) && /(ая|яя|ое|ее|ой|ый|ий|ые|ие)$/.test(tk[0]) && !FIELD.hasOwnProperty(tk[0]) && !/^(следующ|последн|сложн|непрямоугольн|произвольн)/.test(tk[0])) { adj = tk[0]; tk = tk.slice(1); }
    var s = tk.join(' ');
    var S = ' ' + s + ' ';
    function starts(list) { return list.some(function (w) { return (s + ' ').indexOf(w + ' ') === 0; }); }
    function has(list) { return list.some(function (w) { return S.indexOf(' ' + w + ' ') >= 0; }); }
    // «исправить дверь отступ от окна сорок», «исправь стена 1 окно ширина 1,20» — правка уже записанного проёма
    if (starts(['исправить', 'исправь', 'исправь-ка', 'поправить', 'поправь', 'поправка', 'изменить', 'измени', 'заменить', 'замени', 'исправление'])) {
      // «исправить стена 2 на четыре сорок», «исправить стену 2 длина 4,40»
      var fx = parse(s.replace(/^\S+\s*/, '').replace(/^(стен\S*)( номер)? (\S+) (на|длина|длину|длиной) /, '$1$2 $3 '));
      if (fx.cmd === 'wall') {
        if (fx.num) { fx.fix = true; return fx; }
        if (fx.sel == null && !fx.bare) { fx.fix = true; fx.fixLast = true; return fx; }
        return {cmd: 'error', msg: 'Скажите номер стены и новую длину: «исправить стена 2 четыре сорок»'};
      }
      if (fx.cmd === 'opening' || fx.cmd === 'item') return {cmd: 'fix', list: fx.cmd === 'opening' ? 'openings' : 'items', item: fx.item};
      if (fx.cmd === 'field' && fx.type) return {cmd: 'fix', list: 'openings', item: (function () { var o = fx.fields; o.type = fx.type; return o; })()};
      if (fx.cmd === 'field' || fx.cmd === 'height') return fx;
      return {cmd: 'error', msg: 'Скажите, что исправить: «исправить дверь отступ от окна сорок», «исправить стена 2 четыре сорок»'};
    }
    if (/^(да|ага|угу|подтверждаю|да удалить|да удали|да удаляй|удаляй)$/.test(s)) return {cmd: 'yes'};
    if (/^(нет|не надо|не нужно|не удалять|не удаляй|оставить|оставь)$/.test(s)) return {cmd: 'no'};
    if (starts(['прочитай', 'прочитать', 'прочти', 'зачитай', 'перечисли', 'что в комнате', 'что в помещении'])) return {cmd: 'read'};
    // «удалить окно 2» — удаление названного; просто «удали» — отмена последней команды
    if (/^(удали|удалить|убери|убрать|стереть|сотри)$/.test(tk[0]) && tk.length > 1) return parseDelete(tk.slice(1));
    if (starts(['отмена', 'отменить', 'отмени', 'удали', 'удалить', 'убери', 'убрать', 'назад'])) return {cmd: 'undo'};
    if (starts(['повтори', 'повторить', 'что записано'])) return {cmd: 'repeat'};
    if (starts(['готово', 'следующая комната', 'следующее помещение', 'закончить комнату', 'комната готова'])) return {cmd: 'done'};
    if (starts(['сложная', 'непрямоугольная', 'не прямоугольная', 'произвольная', 'по стенам'])) return {cmd: 'free'};
    if (starts(['заметка', 'примечание', 'комментарий'])) return {cmd: 'note', text: s.replace(/^\S+\s*/, '')};
    var soloTurn = !/^(стена|стену|стены|стенка|стенку|работа|работы|работу|сделать|нужно|надо|добавь)$/.test(tk[0]);
    if (soloTurn && has(['внутренний угол', 'угол внутренний', 'внутренний'])) return {cmd: 'turn', turn: -90};
    if (soloTurn && has(['наружный угол', 'угол наружный', 'обычный угол', 'прямой угол'])) return {cmd: 'turn', turn: 90};
    var HEADSYN = {стену:'стена',стены:'стена',стенка:'стена',стенку:'стена',комнату:'комната',комнаты:'комната',высоту:'высота',диагональю:'диагональ',диагонали:'диагональ'};
    if (tk[0] in HEADSYN) tk[0] = HEADSYN[tk[0]];
    var head = tk[0];
    // продолжение проёма: «ширина сто сорок», «подоконник восемьдесят пять»
    if (head === 'на' && WALLW[tk[1]]) { var cw = parseFields(tk, 0, []); delete cw.note; return {cmd: 'field', fields: cw}; }
    if ((head === 'без' || head === 'нет') && /^откос/.test(tk[1] || '') || head === 'откосов' && tk[1] === 'нет') { return {cmd: 'field', fields: {reveal: 0}}; }
    if (head !== 'высота' && head in FIELD) {
      // «отступ двери двадцать» — слово «двери» не после «от»: это размер двери (возможно, новой)
      var otype = null;
      for (var oi2 = 1; oi2 < tk.length; oi2++) if (tk[oi2] in OPEN && tk[oi2 - 1] !== 'от' && tk[oi2 - 1] !== 'после') { otype = OPEN[tk[oi2]]; tk.splice(oi2, 1); break; }
      var cf = parseFields(tk, 0, []); delete cf.note;
      return otype ? {cmd: 'field', fields: cf, type: otype} : {cmd: 'field', fields: cf};
    }
    if (head === 'работа' || head === 'работы' || head === 'сделать' || head === 'нужно' || head === 'надо' || head === 'добавь' || head === 'работу') {
      // работы записываются как сказано — конкретные пункты сметы подбираются потом в ДомоПлане
      var wt = String(text).trim().replace(/^\S+\s*/, '').replace(/^(сделать|нужно|надо)\s+/i, '').replace(/^[\s,.:;—-]+/, '').replace(/[\s.]+$/, '');
      if (!wt) return {cmd: 'workmode'};   // просто «работа» / «работы» — дальше каждая фраза = работа
      var sp = splitWorks(wt); if (!sp.list.length) return {cmd: 'workmode'};
      return {cmd: 'work', texts: sp.list, end: sp.end};
    }
    var rnm = roomName(tk); if (rnm) return {cmd: 'room', number: null, name: rnm};
    if (head === 'комната' || head === 'помещение') {
      var num = null, name = [], i = 1;
      if (tk[1] === 'номер') i = 2;
      if (i < tk.length && numInfo(tk[i])) {
        var r = readNumber(tk, i);
        // «комната 3 на 4» — новое помещение-прямоугольник, а не комната №3 с названием «на 4»
        if (tk[r.next] === 'на' && numStart(tk, r.next + 1)) { var rB = readNumber(tk, r.next + 1), A0 = toMeters(r.groups, r.unit), B0 = toMeters(rB.groups, rB.unit); if (A0 && B0 && rB.next >= tk.length) return {cmd: 'rect', a: round3(A0), b: round3(B0), newRoom: true}; }
        num = r.groups[0].v; i = r.next;
      }
      for (; i < tk.length; i++) name.push(tk[i]);
      return {cmd: 'room', number: num, name: name.join(' ')};
    }
    if (head === 'угол') {
      var ra = readNumber(tk, 1);
      if (ra.groups.length) return {cmd: 'turn', turn: 180 - ra.groups[0].v};
      return {cmd: 'error', msg: 'Скажите «угол сто тридцать пять» или «внутренний угол»'};
    }
    if (head === 'высота' || head === 'потолок') {
      var hj = 1, roomOnly = head === 'потолок', hType = null;
      if (/^(потолка|потолков|помещения|комнаты)$/.test(tk[1] || '')) { hj = 2; roomOnly = true; }   // «высота потолка 2,70»
      else if (tk[1] in OPEN) { hj = 2; hType = OPEN[tk[1]]; }                                          // «высота окна 1,40»
      var rh = readNumber(tk, hj); var hv = toMeters(rh.groups, rh.unit);
      if (hv && hType) return {cmd: 'field', fields: {height: round3(hv)}, type: hType, own: true};
      if (hv && rh.next < tk.length && !roomOnly) { var cf2 = parseFields(tk, 0, []); delete cf2.note; return {cmd: 'field', fields: cf2, orHeight: round3(hv)}; }
      return hv ? {cmd: 'height', value: round3(hv), maybeField: !roomOnly} : {cmd: 'error', msg: 'Не расслышал высоту'};
    }
    if (head === 'прямоугольник' || head === 'прямоугольная' || head === 'прямоугольный' || head === 'размер' || head === 'размеры') {
      var ia = 1; while (ia < tk.length && !numInfo(tk[ia])) ia++;
      var ra = readNumber(tk, ia), ib = ra.next;
      while (ib < tk.length && !numInfo(tk[ib])) ib++;      // «на», «x»
      var rb = readNumber(tk, ib);
      var A = toMeters(ra.groups, ra.unit), B = toMeters(rb.groups, rb.unit);
      if (A && B) return {cmd: 'rect', a: round3(A), b: round3(B)};
      return {cmd: 'error', msg: 'Скажите «прямоугольник три сорок на два восемьдесят»'};
    }
    if (head === 'стена') {
      var j = tk[1] === 'номер' ? 2 : 1, conn = false;
      // «стена 2 на 3,10», «стена 2 длина 4 метра» — номер стены и её длина
      if (numInfo(tk[j]) && /^(на|длина|длину|длиной)$/.test(tk[j + 1] || '') && numStart(tk, j + 2)) { tk.splice(j + 1, 1); conn = true; }
      var rw = readNumber(tk, j); var lv = toMeters(rw.groups, rw.unit);
      // «стена 1 - 3:20», «стена один три двадцать» — номер стены и длина
      var wnum = null, G = rw.groups, isInt = function (g) { return !g.dec && g.v >= 1 && g.v <= 12 && g.v === Math.round(g.v); };
      if ((j === 2 || conn) && G.length >= 2 && isInt(G[0])) { wnum = G[0].v; lv = toMeters(G.slice(1), rw.unit); }
      else if (G.length === 2 && isInt(G[0]) && G[1].dec) { wnum = G[0].v; lv = G[1].v; }
      else if (G.length === 3 && isInt(G[0]) && !G[1].dec && G[1].v < 10 && G[2].v >= 10 && G[2].v < 100) { wnum = G[0].v; lv = G[1].v + G[2].v / 100; }
      // «стена 2 три ноль пять» — номер стены, метры и сантиметры через ноль
      else if (G.length === 4 && isInt(G[0]) && !G[1].dec && G[1].v < 10 && G[2].v === 0 && !G[3].dec && G[3].v < 10) { wnum = G[0].v; lv = G[1].v + G[3].v / 100; }
      // «стена 2 два метра», «стена 1 десять метров» — номер стены и длина в целых метрах (до 30)
      else if (G.length === 2 && isInt(G[0]) && !G[1].dec && G[1].v >= 1 && G[1].v <= 30 && rw.unit === 'm' && unitWord(tk[rw.next - 1]) === 'm') { wnum = G[0].v; lv = G[1].v; }
      // «стена 1 окно отступ …» — проём на стене с номером
      var nx = rw.next; while (nx < tk.length && /^(и|это|тут|здесь|там)$/.test(tk[nx])) nx++;
      // также «стена 2 балконная дверь …», «стена 1 второе окно …», «стена 3 розетки 2 штуки»
      if (rw.groups.length && nx < tk.length && (tk[nx] in OPEN || itemType(tk[nx]) || OPEN.hasOwnProperty(tk[nx + 1]))) {
        var sub = parse(tk.slice(nx).join(' '));
        if ((sub.cmd === 'opening' || sub.cmd === 'item') && sub.item) { sub.item.wall = rw.groups[0].v; return sub; }
      }
      var turn = null;
      var tail = tk.slice(rw.next).join(' ');
      if (/внутренн/.test(tail)) turn = -90; else if (/наружн|прям|обычн/.test(tail)) turn = 90;
      // непонятный хвост («три с чем-то», «два покрасить») — лучше переспросить, чем молча записать не то
      var junk = tail.replace(/внутренн\S*|наружн\S*|прям\S*|обычн\S*|угол\S*|ровно/g, '').trim();
      if (junk) return {cmd: 'error', msg: 'Не разобрал конец фразы: «' + junk.replace(/#/g, ',') + '». Повторите стену целиком'};
      var whole = rw.groups.length === 1 && !rw.groups[0].dec && !rw.unit && rw.groups[0].v >= 1 && rw.groups[0].v <= 12 && rw.groups[0].v === Math.round(rw.groups[0].v) ? rw.groups[0].v : null;
      return lv ? {cmd: 'wall', length: round3(lv), turn: turn, sel: wnum ? null : whole, num: wnum, selOnly: j === 2 && whole != null && !wnum} : {cmd: 'error', msg: 'Не расслышал длину стены'};
    }
    if (head === 'диагональ') {
      var rd = readNumber(tk, 1), from = 1, to = 3;
      // «диагональ один три пять двадцать» — если групп >= 3, первые две — углы
      var gs = rd.groups;
      if (gs.length >= 3 && gs[0].v < 10 && gs[1].v < 10) { from = gs[0].v; to = gs[1].v; gs = gs.slice(2); }
      var dv = toMeters(gs, rd.unit);
      return dv ? {cmd: 'diag', from: from, to: to, length: round3(dv)} : {cmd: 'error', msg: 'Не расслышал диагональ'};
    }
    if (head in OPEN) {
      var t0 = OPEN[head], st1 = 1, ono = null;
      // «окно два ширина …», «дверь номер 1 …» — номер проёма на стене
      if (head === 'дверной' && OPEN.hasOwnProperty(tk[1])) st1 = 2;                       // «дверной проём …»
      if (tk[st1] === 'номер' && numInfo(tk[st1 + 1])) { ono = numInfo(tk[st1 + 1]).v; st1 += 2; }
      else if (ordNum(tk[st1])) { ono = ordNum(tk[st1]); st1++; }                           // «окно второе …»
      else if (numInfo(tk[1]) && !numInfo(tk[1]).dec && numInfo(tk[1]).v >= 1 && numInfo(tk[1]).v <= 9 && numInfo(tk[1]).r !== 2 && (tk.length === 2 || tk[2] in FIELD || WALLW[tk[2]] || tk[2] === 'на' || tk[2] === 'от' || /^(исправ|без|нет)/.test(tk[2]))) { ono = numInfo(tk[1]).v; st1 = 2; }
      var f = parseFields(tk, st1, (t0 === 'niche' || t0 === 'box') ? ['offset', 'width', 'depth', 'height'] : t0 === 'window' ? POS : ['offset', 'width', 'height', 'reveal']);
      f.type = OPEN[head]; if (ono) f.no = ono;
      if (adj) f.note = adj + (f.note ? ' ' + f.note : '');
      return {cmd: 'opening', item: f};
    }
    var it0 = itemType(head);
    if (it0) {
      var fi = parseFields(tk, 1, ['offset', 'width', 'height']);
      // «розетки 5 штук», «розеток пять» — количество, а не отступ
      var rq = numInfo(tk[1]) ? readNumber(tk, 1) : null, plural = !ITEMS.hasOwnProperty(head);
      if (rq && rq.groups.length === 1 && !rq.groups[0].dec && !rq.unit && rq.groups[0].v >= 1 && rq.groups[0].v <= 99 && (QTYW.test(tk[rq.next] || '') || (plural && rq.next >= tk.length))) {
        fi = parseFields(tk, rq.next + (QTYW.test(tk[rq.next] || '') ? 1 : 0), ['offset', 'width', 'height']);
        fi.qty = rq.groups[0].v;
      }
      fi.type = it0;
      return {cmd: 'item', item: fi};
    }
    // просто число — считаем следующей стеной
    // «метр сорок», «полтора» — тоже число
    if (numInfo(head) || ((head === 'метр' || head === 'м') && tk[1] && numInfo(tk[1])) || head === 'полтора' || head === 'полторы') {
      var rr = readNumber(tk, 0); var v = toMeters(rr.groups, rr.unit);
      // «пять розеток», «два радиатора на стене 3» — количество оборудования
      var itq = itemType(tk[rr.next]);
      if (itq && rr.groups.length === 1 && !rr.groups[0].dec && !rr.unit && rr.groups[0].v >= 1 && rr.groups[0].v <= 99) {
        var fq = parseFields(tk, rr.next + 1, ['offset', 'width', 'height']); fq.type = itq; fq.qty = rr.groups[0].v;
        if (!fq.note) return {cmd: 'item', item: fq};
      }
      if (v && tk[rr.next] === 'на' && numStart(tk, rr.next + 1)) { var r2 = readNumber(tk, rr.next + 1), v2 = toMeters(r2.groups, r2.unit); if (v2 && r2.next >= tk.length) return {cmd: 'rect', a: round3(v), b: round3(v2)}; }
      if (v && rr.next >= tk.length) return {cmd: 'wall', length: round3(v), turn: null, bare: true};
    }
    return {cmd: 'error', msg: 'Не понял: «' + text + '»'};
  }

  // ---------- Модель ----------
  function newProject(name) {
    return {format: 'domoplan-obmer', version: 1, units: 'm', name: name || 'Объект', created: new Date().toISOString(), rooms: []};
  }
  // Проверка и приведение объекта из файла или из памяти: числа — числа, тексты — тексты, все списки на месте
  function checkProject(p) {
    if (!p || p.format !== 'domoplan-obmer' || !Array.isArray(p.rooms)) throw new Error('нет списка помещений');
    var num = function (x) { return typeof x === 'number' && isFinite(x) ? x : null; };
    var KEYS = ['offset', 'width', 'height', 'sill', 'reveal', 'depth'];
    function item(o) { var q = {type: TYPE_RU[o && o.type] ? o.type : 'opening'}; KEYS.forEach(function (k) { if (num(o[k]) != null) q[k] = o[k]; }); if (o.to) q.to = String(o.to); if (o.note) q.note = String(o.note); if (parseInt(o.qty, 10) >= 1) q.qty = parseInt(o.qty, 10); return q; }
    // итоги, замечания и дата выгрузки из файла не берутся: они считаются заново из размеров
    var out = {format: 'domoplan-obmer', version: 1, units: 'm', name: String(p.name || 'Объект'), created: isNaN(Date.parse(p.created)) ? new Date().toISOString() : String(p.created)};
    out.rooms = p.rooms.map(function (r, i) {
      var nr = parseInt(r.number, 10) || i + 1;
      return {
        id: String(r.id || 'r' + i), number: nr, name: String(r.name || 'Комната ' + nr), height: num(r.height),
        walls: (Array.isArray(r.walls) ? r.walls : []).map(function (w) { return {length: num(w.length) || 0, turn: num(w.turn) == null ? 90 : w.turn, openings: (w.openings || []).map(item), items: (w.items || []).map(item)}; }),
        diagonals: (r.diagonals || []).filter(function (d) { return num(d.length) != null; }).map(function (d) { return {from: parseInt(d.from, 10) || 1, to: parseInt(d.to, 10) || 3, length: d.length}; }),
        notes: (r.notes || []).map(String),
        works: (r.works || []).map(function (w) { var t = String(w.name || w.said || ''); return {said: String(w.said || t), name: t}; }),
        autoRect: !!r.autoRect, shape: r.shape === 'free' ? 'free' : 'rect'
      };
    });
    return out;
  }
  // Что в помещении не так или не домерено — для экрана, печати, файла и ответа на «готово»
  function issues(room) {
    var out = [], g = geometry(room);
    if (!room.walls.length) return ['стены не продиктованы'];
    if (!room.height) out.push('не указана высота помещения');
    if (room.walls.length < 3) out.push('мало стен для контура');
    else if (!g.closed) out.push('контур не сходится на ' + Math.round(g.gap * 100) + ' см');
    room.walls.forEach(function (w, i) {
      if (!w.length) out.push('стена ' + (i + 1) + ': нет длины');
      w.openings.forEach(function (o, k) {
        var nm = TYPE_RU[o.type] + ' ' + opNo(w.openings, o) + ' на стене ' + (i + 1), e = opError(o, w.length, room.height), miss = [];
        if (e) out.push(nm + ': ' + e);
        if (o.reveal != null && o.reveal > 1) out.push(nm + ': откос ' + fmt(o.reveal) + ' м — проверьте');
        for (var q = k + 1; q < w.openings.length; q++) { var o2 = w.openings[q]; if (o.offset != null && o.width != null && o2.offset != null && o2.width != null && o.offset < o2.offset + o2.width - 0.005 && o2.offset < o.offset + o.width - 0.005) out.push(nm + ': накладывается на ' + (o2.type === 'niche' ? 'нишу' : TYPE_RU[o2.type]) + ' ' + opNo(w.openings, o2)); }
        if (o.offset == null) miss.push('отступа');
        if (o.width == null) miss.push('ширины');
        if (o.type !== 'box' && o.height == null) miss.push('высоты');
        if ((o.type === 'window' || o.type === 'door' || o.type === 'opening') && o.reveal == null) miss.push('откоса');
        if ((o.type === 'niche' || o.type === 'box') && o.depth == null) miss.push('глубины');
        if (miss.length) out.push(nm + ': нет ' + miss.join(', '));
      });
    });
    return out;
  }
  function newRoom(p, number, name, from) {
    if (number && p.rooms.some(function (r) { return r.number === number; })) number = null;   // номер занят — берём следующий
    var n = number || (p.rooms.length ? Math.max.apply(null, p.rooms.map(function (r) { return r.number || 0; })) + 1 : 1);
    var prevH = from ? from.height : (p.rooms.length ? p.rooms[p.rooms.length - 1].height : null);   // высота — как в помещении, из которого перешли
    var r = {id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), number: n, name: name || ('Комната ' + n), height: prevH, walls: [], diagonals: [], notes: [], works: []};
    p.rooms.push(r);
    return r;
  }

  // отступ «от окна»: от правого края последнего такого проёма на стене
  function relOffset(list, it, rel, self) {
    var prev = null;
    for (var k = list.length - 1; k >= 0; k--) { var q = list[k]; if (q === self || q === it) continue; if ((rel === 'any' || q.type === rel) && q.offset != null && q.width != null) { prev = q; break; } }
    if (!prev || it.offset == null) return self ? {v: it.offset, m: prev ? '' : ' (нет предыдущего проёма с размерами — отступ от угла)'} : (prev ? '' : ' (нет предыдущего проёма с размерами — отступ от угла)');
    var v = round3(prev.offset + prev.width + it.offset);
    var GEN = {window: 'окна', door: 'двери', opening: 'проёма', niche: 'ниши', box: 'короба'};
    var m = ' (от ' + (GEN[prev.type] || 'проёма') + ' ' + fmt(it.offset) + ', от угла ' + fmt(v) + ')';
    if (self) return {v: v, m: m};
    it.offset = v; return m;
  }
  // «отступ восемь» на стене 3,20 — явно 0,80: целое число до 10, которое не помещается на стене, делим на 10
  // проверка размеров проёма: не выходит ли за стену и по высоте
  function opError(o, L, H) {
    var e = [];
    if (L && o.offset != null && o.offset > L + 0.005) e.push('отступ ' + fmt(o.offset) + ' больше длины стены ' + fmt(L));
    else if (L && o.offset != null && o.width != null && o.offset + o.width > L + 0.005) e.push('выходит за стену: отступ ' + fmt(o.offset) + ' + ширина ' + fmt(o.width) + ' = ' + fmt(o.offset + o.width) + ', а стена ' + fmt(L));
    else if (L && o.width != null && o.width > L + 0.005) e.push('ширина ' + fmt(o.width) + ' больше стены ' + fmt(L));
    if (H && o.height != null && (o.sill || 0) + o.height > H + 0.005) e.push((o.sill ? 'подоконник + высота = ' + fmt(o.sill + o.height) : 'высота ' + fmt(o.height)) + ' больше высоты помещения ' + fmt(H));
    return e.join('; ');
  }
  function fitWall(o, L, H) { var e = opError(o, L, H); return e ? '. ОШИБКА В РАЗМЕРАХ: ' + e + '. Проверьте и исправьте' : ''; }
  function opNo(list, o) { var n = 0; for (var k = 0; k < list.length; k++) { if (list[k].type === o.type) n++; if (list[k] === o) return n; } return n + 1; }
  function overlap(list, it) {
    if (it.offset == null || it.width == null) return '';
    var GENO = {window: 'окна', door: 'двери', opening: 'проёма', niche: 'ниши', box: 'короба'};
    for (var k = 0; k < list.length; k++) {
      var q = list[k]; if (q === it || q.offset == null || q.width == null) continue;
      if (it.offset < q.offset + q.width - 0.005 && q.offset < it.offset + it.width - 0.005)
        return '. Внимание: накладывается на ' + (q.type === 'niche' ? 'нишу' : TYPE_RU[q.type] || 'проём') + ' ' + opNo(list, q) + ' (' + fmt(q.offset) + '–' + fmt(q.offset + q.width) + '). Отступ считается от левого угла. Поправить: «исправить ' + (TYPE_RU[it.type] || 'проём').toLowerCase() + ' ' + opNo(list, it) + ' отступ от ' + (GENO[q.type] || 'проёма') + ' …» или «отмена»';
    }
    return '';
  }


  // Делит склеенную фразу на работы: новая работа начинается со слова-действия,
  // если в текущем куске уже есть действие. «Грунтовка стен уборка помещений» → 2 работы
  var ACT = /^(грунтов|шпаклев|шпатлев|шпаклёв|покрас|окраск|поклей|оклейк|уклад|демонтаж|монтаж|установ|замен|залив|уборк|штукатур|выравн|затирк|облицов|зачист|снят|вывоз|разводк|проклад|устройств|утепл|гидроизол|шлифов|штроб|перенос|подключ|сборк|изготов|ремонт|отделк|обшив|герметиз|покрыт|разбор|слом|вынос|заделк|расшивк|армиров|навеш|переклей|перекрас|переустан|чистк|очистк|мойк|пропитк|лакиров|циклев|циклёв)/;
  function splitWorks(text) {
    var t = String(text || '').trim().replace(/^[\s,.:;—-]+/, '').replace(/[\s.!]+$/, '');
    var end = false;
    t = t.replace(/[\s,.]+(готово|готова|все|всё|хватит|конец)$/i, function () { end = true; return ''; });
    t = t.replace(/^(а|и|ну|еще|ещё|также|так же)\s+/i, '');
    var out = [], cur = [], hasAct = false;
    // запятые и точки с запятой — явные границы
    var chunks = t.split(/\s*[;]\s*|\s*,\s*(?=\S)/);
    chunks.forEach(function (ch) {
      var ws = ch.split(/\s+/).filter(Boolean); cur = []; hasAct = false;
      ws.forEach(function (w) {
        var a = ACT.test(w.toLowerCase().replace(/ё/g, 'е'));
        if (a && hasAct && cur.length && !/^(и|или)$/i.test(cur[cur.length - 1])) { out.push(cur.join(' ')); cur = []; hasAct = false; }
        cur.push(w); if (a) hasAct = true;
      });
      if (cur.length) {
        // кусок без действия после запятой («свет», «выключатели») — продолжение предыдущей работы
        if (!hasAct && out.length && !ACT.test(String(cur[0]).toLowerCase())) out[out.length - 1] += ', ' + cur.join(' ');
        else out.push(cur.join(' '));
      }
    });
    out = out.map(function (x) { return x.charAt(0).toUpperCase() + x.slice(1); }).filter(Boolean);
    return {list: out, end: end};
  }

  // В режиме списка работ: фраза — работа, если не начинается с команды
  var WM_EXIT = /^(стена|стену|окно|дверь|двери|проем|проём|высота|прямоугольник|диагональ|заметка|исправить|исправь)(\s|$)/i;
  var WM_STOP = /^(готово|все|всё|хватит|конец|закончить|стоп)([\s.,!]|$)/i;
  function parseInMode(st, text) {
    var t = String(text || '').trim();
    if (!st.workMode) return parse(t);
    if (WM_STOP.test(t)) { st.workMode = false; return {cmd: 'workend'}; }
    var c0 = parse(t);
    if (c0.cmd === 'room' || c0.cmd === 'read') return c0;            // «кухня», «комната 2» — переходим, список работ продолжается
    if (c0.cmd === 'yes' || c0.cmd === 'no') return c0;                // «да» и «нет» — ответы программе, а не работы
    // в списке работ удаляется только работа: «удалить работу 2», «удалить последнюю». «Удалить старые обои» — это работа
    if (c0.cmd === 'delete' && (c0.what === 'work' || (c0.what == null && c0.last))) { c0.what = 'work'; return c0; }
    // «окно заменить», «стена мокрая» — это работы; команда обмера — только если в ней есть размер и нет лишних слов
    var real = c0.cmd !== 'error' && c0.cmd !== 'none' && (!c0.item || (!c0.item.note && (c0.item.offset != null || c0.item.width != null || c0.item.height != null)));
    if (WM_EXIT.test(t) && real) { st.workMode = false; return c0; }
    var c = c0;
    if (c.cmd === 'work' || c.cmd === 'workmode') return c;
    if (c.cmd === 'undo' && /^(отмена|отменить|отмени|назад|удали|удалить|убери|убрать)[\s.!]*$/i.test(t)) return c;
    var sp = splitWorks(t);
    return sp.list.length ? {cmd: 'work', texts: sp.list, end: sp.end} : (sp.end ? (st.workMode = false, {cmd: 'workend'}) : c);
  }

  // Применяет команду к проекту. Возвращает {ok, msg, speak}
  function apply(p, st, c) {
    var room = p.rooms[st.room];
    function needRoom() { if (!room) { room = newRoom(p); st.room = p.rooms.length - 1; } return room; }
    function lastWall() { return room && room.walls[room.walls.length - 1]; }
    // проём могли удалить или заменить на экране — тогда «текущего проёма» больше нет
    if (st.lastOp) { var lw0 = st.lastOp.room === st.room && room && room.walls[st.lastOp.wall - 1]; if (!lw0 || lw0[st.lastOp.list].indexOf(st.lastOp.obj) < 0) st.lastOp = null; }
    if (st.curWall && (!room || st.curWall > room.walls.length)) st.curWall = null;
    // «да» после вопроса программы (удаление стены с проёмами, помещения)
    var pend = st.confirm; st.confirm = null;
    if (c.cmd === 'yes') { if (!pend || pend.room !== st.room) return {ok: false, msg: 'Нечего подтверждать', speak: 'Нечего подтверждать'}; pend.c.force = true; return apply(p, st, pend.c); }
    if (c.cmd === 'no') return {ok: false, msg: pend ? 'Хорошо, не удаляю' : 'Нечего отменять этим словом. Последнюю команду убирает «отмена»', speak: pend ? 'Не удаляю' : 'Не понял'};
    switch (c.cmd) {
      case 'room':
        // такое помещение уже есть (по номеру или названию) — переходим в него, а не создаём новое
        var nm0 = (c.name || '').toLowerCase().replace(/ё/g, 'е');
        for (var ri = 0; ri < p.rooms.length; ri++) {
          var rr0 = p.rooms[ri], rn0 = String(rr0.name || '').toLowerCase().replace(/ё/g, 'е');
          if ((c.number != null && rr0.number === c.number && (!nm0 || rn0 === nm0 || /^комната \d+$/.test(rn0))) || (c.number == null && nm0 && rn0 === nm0)) {
            if (nm0 && /^комната \d+$/.test(rn0)) rr0.name = c.name.charAt(0).toUpperCase() + c.name.slice(1);
            st.room = ri; st.lastOp = null; st.curWall = null;
            return {ok: true, msg: 'Помещение №' + rr0.number + ': ' + rr0.name + (st.workMode ? ' — диктуйте работы' : ''), speak: rr0.name};
          }
        }
        var r = newRoom(p, c.number, c.name ? c.name.charAt(0).toUpperCase() + c.name.slice(1) : null, room);
        st.room = p.rooms.length - 1; st.lastOp = null; st.curWall = null;
        return {ok: true, msg: 'Новое помещение №' + r.number + ': ' + r.name + (r.height ? ', высота ' + fmt(r.height) + ' как в предыдущем помещении' : '') + (st.workMode ? ' — диктуйте работы' : ''), speak: 'Комната ' + r.number + (c.name ? ', ' + c.name : '') + (r.height ? '. Высота как в предыдущей, ' + say(r.height) : '')};
      case 'height':
        if (c.maybeField && st.lastOp && st.lastOp.room === st.room && room && st.lastOp.obj.type !== 'niche') {
          var lh = st.lastOp.obj.height;
          // у проёма высоты ещё нет — это его высота; уже есть и число заметно меньше потолка — это правка проёма
          if (lh == null || (room.height && c.value < room.height - 0.3)) return apply(p, st, {cmd: 'field', fields: {height: c.value}});
        }
        needRoom().height = c.value;
        return {ok: true, msg: 'Высота помещения ' + fmt(c.value) + ' м', speak: 'Высота помещения ' + say(c.value)};
      case 'wall':
        needRoom();
        var shortW = c.length < 0.3 ? ' — очень короткая стена. Если это метры, скажите «' + Math.round(c.length * 100) + ' метров»' : '';
        if (c.fixLast) { if (!room.walls.length) return {ok: false, msg: 'Пока нечего исправлять', speak: 'Нечего исправлять'}; c.num = st.curWall || room.walls.length; }
        // просто число, пока диктуется окно/дверь, — это следующий размер проёма, а не новая стена
        if (c.bare && st.lastOp && st.lastOp.room === st.room && geometry(room).closed) {
          var lo = st.lastOp.obj, ord = (lo.type === 'niche' || lo.type === 'box') ? ['offset', 'width', 'depth', 'height'] : lo.type === 'window' ? POS : lo.type === 'door' || lo.type === 'opening' ? ['offset', 'width', 'height', 'reveal'] : ['offset', 'width', 'height'];
          for (var oi = 0; oi < ord.length; oi++) if (lo[ord[oi]] == null) { var ff = {}; ff[ord[oi]] = c.length; return apply(p, st, {cmd: 'field', fields: ff}); }
          return {ok: false, msg: 'Все размеры ' + (GEN_RU[lo.type] || 'проёма') + ' уже есть. Новая стена? Скажите «стена …»', speak: 'Размеры уже есть'};
        }
        if (c.bare && geometry(room).closed) return {ok: false, msg: 'Число ' + fmt(c.length) + ' — к чему оно? Контур уже замкнут. Скажите «стена …» или размер с названием: «ширина …», «отступ …»', speak: 'К чему число? Скажите стена или размер'};
        // контур готов и сказано «стена 2» — это выбор стены для проёмов, а не новая стена
        if (c.sel && c.turn == null && c.sel <= room.walls.length && (c.selOnly || geometry(room).closed)) {
          st.curWall = c.sel; st.lastOp = null;
          return {ok: true, msg: 'Стена ' + c.sel + ' — диктуйте окна и двери', speak: 'Стена ' + c.sel};
        }
        if (c.selOnly) return {ok: false, msg: 'Стены ' + c.sel + ' пока нет (в помещении ' + room.walls.length + ')', speak: 'Стены ' + c.sel + ' пока нет'};
        // «стена 3 …» с длиной для уже существующей стены — исправляем её длину
        if (c.num && c.num <= room.walls.length) {
          var ew = room.walls[c.num - 1]; ew.length = c.length;
          var extra = '';
          if (room.autoRect && room.walls.length === 4) { var opp = room.walls[(c.num + 1) % 4]; opp.length = c.length; extra = ' (и напротив, стена ' + ((c.num + 1) % 4 + 1) + ')'; }
          if (c.turn != null) ew.turn = c.turn;
          st.lastOp = null;
          return {ok: true, msg: (c.fix ? 'Исправлено: стена ' : 'Стена ') + c.num + ': ' + fmt(c.length) + ' м' + extra + shortW, speak: (c.fix ? 'Исправил, стена ' : 'Стена ') + c.num + ', ' + say(c.length) + (shortW ? '. Очень короткая, проверьте' : '')};
        }
        if (c.num && room.autoRect && room.walls.length === 4 && c.num > 4) return {ok: false, msg: 'В прямоугольной комнате 4 стены. Если стен больше, скажите «сложная комната» и продиктуйте стены с третьей', speak: 'Стены ' + c.num + ' нет'};
        if (c.num && c.num > room.walls.length + 1) return {ok: false, msg: 'Сначала продиктуйте стену ' + (room.walls.length + 1), speak: 'Сначала стена ' + (room.walls.length + 1)};
        // третья стена после автопрямоугольника — комната не прямоугольная
        if (room.autoRect && room.walls.length === 4) {
          var w3 = room.walls[2], w4 = room.walls[3];
          if (w3.openings.length || w3.items.length || w4.openings.length || w4.items.length) return {ok: false, msg: 'На стенах 3–4 уже есть проёмы. Чтобы сделать комнату непрямоугольной, удалите их или скажите «отмена»', speak: 'Сначала удалите проёмы'};
          room.walls.splice(2, 2); room.autoRect = false; room.shape = 'free'; var unrect = true;
        }
        room.walls.push({length: c.length, turn: c.turn != null ? c.turn : 90, openings: [], items: []});
        st.lastOp = null; st.curWall = null;
        var nW = room.walls.length;
        if (nW === 2 && room.shape !== 'free' && room.walls[0].turn === 90) {
          room.walls.push({length: room.walls[0].length, turn: 90, openings: [], items: []});
          room.walls.push({length: c.length, turn: 90, openings: [], items: []});
          room.autoRect = true; room.shape = 'rect'; st.curWall = 2;
          return {ok: true, msg: 'Стена 2: ' + fmt(c.length) + ' м' + shortW + '. Прямоугольник ' + fmt(room.walls[0].length) + ' × ' + fmt(c.length) + ', контур сошёлся. Проёмы пойдут на стену 2; другая стена — «стена 1». Если стен больше — скажите «сложная комната»', speak: 'Стена 2, ' + say(c.length) + '. Прямоугольник готов'};
        }
        return {ok: true, msg: 'Стена ' + nW + ': ' + fmt(c.length) + ' м' + shortW + (unrect ? '. Прямоугольник снят: стены 3 и 4, достроенные программой, убраны. Диктуйте остальные стены по кругу' : ''), speak: 'Стена ' + nW + ', ' + say(c.length) + (shortW ? '. Очень короткая, проверьте' : '') + (unrect ? '. Прямоугольник снят, диктуйте стены дальше' : '')};
      case 'free':
        needRoom(); room.shape = 'free';
        if (room.autoRect && room.walls.length === 4 && !room.walls[2].openings.length && !room.walls[3].openings.length) room.walls.splice(2, 2);
        room.autoRect = false;
        return {ok: true, msg: 'Сложная комната: диктуйте все стены по очереди', speak: 'Диктуйте все стены'};
      case 'rect':
        var madeRoom = '';
        if (c.newRoom && room && room.walls.length) { room = newRoom(p, null, null, room); st.room = p.rooms.length - 1; madeRoom = 'Новое помещение №' + room.number + '. '; }
        needRoom();
        if (room.walls.length) return {ok: false, msg: 'В помещении уже есть стены. Удалите их или скажите «отмена»', speak: 'Стены уже есть'};
        [c.a, c.b, c.a, c.b].forEach(function (L) { room.walls.push({length: L, turn: 90, openings: [], items: []}); });
        room.shape = 'rect'; room.autoRect = true; st.lastOp = null; st.curWall = null;
        return {ok: true, msg: madeRoom + 'Прямоугольник ' + fmt(c.a) + ' × ' + fmt(c.b) + ' м: стены 1 и 3 (слева и справа) по ' + fmt(c.a) + ', стены 2 и 4 (напротив и с дверью) по ' + fmt(c.b), speak: 'Прямоугольник ' + say(c.a) + ' на ' + say(c.b)};
      case 'turn':
        if (!lastWall()) return {ok: false, msg: 'Сначала продиктуйте стену'};
        lastWall().turn = c.turn;
        return {ok: true, msg: 'Угол после стены ' + room.walls.length + ': ' + (c.turn === -90 ? 'внутренний' : c.turn === 90 ? 'обычный 90°' : (180 - c.turn) + '°'), speak: c.turn === -90 ? 'внутренний угол' : 'угол ' + (180 - c.turn)};
      case 'opening':
      case 'item':
        if (!lastWall()) return {ok: false, msg: 'Сначала продиктуйте стены помещения'};
        var it = c.item, w = lastWall(), wn = room.walls.length;
        if (it.wall == null && st.curWall && st.curWall <= room.walls.length) it.wall = st.curWall;
        if (it.wall != null) {
          if (it.wall < 1 || it.wall > room.walls.length) return {ok: false, msg: 'Нет стены ' + it.wall + ' (в помещении ' + room.walls.length + ')', speak: 'Нет такой стены'};
          wn = it.wall; w = room.walls[wn - 1]; delete it.wall; st.curWall = wn;
        }
        if (it.no && c.cmd === 'opening') {
          var same = w.openings.filter(function (q) { return q.type === it.type; });
          if (it.no <= same.length) {           // «окно 2 …» — такое уже есть: дополняем/исправляем его
            st.lastOp = {room: st.room, obj: same[it.no - 1], wall: wn, list: 'openings'}; st.curWall = wn;
            var ef = {}; for (var ek in it) if (ek !== 'type' && ek !== 'no') ef[ek] = it[ek];
            var has = false; for (var ek2 in ef) has = true;
            if (!has) return {ok: true, msg: TYPE_RU[it.type] + ' ' + it.no + ' на стене ' + wn + ' — говорите размеры', speak: TYPE_RU[it.type] + ' ' + it.no};
            return apply(p, st, {cmd: 'field', fields: ef});
          }
        }
        delete it.no;
        var relMsg = '';
        if (it.rel) { relMsg = relOffset(w.openings, it, it.rel); }
        delete it.rel;
        (c.cmd === 'opening' ? w.openings : w.items).push(it);
        st.lastOp = {room: st.room, obj: it, wall: wn, list: c.cmd === 'opening' ? 'openings' : 'items'};
        var parts = [];
        if (it.qty) parts.push(it.qty + ' шт');
        if (it.offset != null) parts.push('отступ ' + fmt(it.offset));
        if (it.width != null) parts.push('ширина ' + fmt(it.width));
        if (it.height != null) parts.push('высота ' + fmt(it.height));
        if (it.sill != null) parts.push('подоконник ' + fmt(it.sill));
        if (it.reveal != null) parts.push('откос ' + fmt(it.reveal));
        if (it.depth != null) parts.push('глубина ' + fmt(it.depth));
        if (it.to) parts.push('в ' + it.to);
        var warn = '';
        if (c.cmd === 'opening' && (it.type === 'window' || it.type === 'door' || it.type === 'opening') && (it.width == null || it.height == null)) warn = (parts.length ? ' — ' : '') + 'говорите размеры: отступ, ширина, высота…';
        var fitm = c.cmd === 'opening' ? fitWall(it, w.length, room.height) : '';
        if (fitm) { parts = []; if (it.offset != null) parts.push('отступ ' + fmt(it.offset)); if (it.width != null) parts.push('ширина ' + fmt(it.width)); if (it.height != null) parts.push('высота ' + fmt(it.height)); if (it.sill != null) parts.push('подоконник ' + fmt(it.sill)); if (it.reveal != null) parts.push('откос ' + fmt(it.reveal)); }
        if (!fitm && it.reveal != null && it.reveal > 1) fitm = '. ОШИБКА В РАЗМЕРАХ: откос ' + fmt(it.reveal) + ' м — слишком много, скажите в сантиметрах или «ноль двадцать»';
        var ov = c.cmd === 'opening' ? overlap(w.openings, it) : '';
        var nlab = c.cmd === 'opening' ? ' ' + opNo(w.openings, it) : '';
        return {ok: true, msg: TYPE_RU[it.type] + nlab + ' на стене ' + wn + (parts.length || warn ? ': ' : '') + parts.join(', ') + (fitm || '') + relMsg + warn + ov, speak: TYPE_RU[it.type] + nlab + (fitm ? ', ошибка в размерах, проверьте' : ov ? ', накладывается на другой проём, проверьте' : warn ? ', говорите размеры' : ', записал')};
      case 'fix':
        if (!room || !room.walls.length) return {ok: false, msg: 'Пока нечего исправлять'};
        var fi = c.item, fwn = fi.wall != null ? fi.wall : (st.lastOp && st.lastOp.room === st.room ? st.lastOp.wall : (st.curWall || room.walls.length));
        if (fwn < 1 || fwn > room.walls.length) return {ok: false, msg: 'Нет стены ' + fwn, speak: 'Нет такой стены'};
        var fl = room.walls[fwn - 1][c.list], target = null;
        if (fi.no) { var fs = fl.filter(function (q) { return q.type === fi.type; }); target = fs[fi.no - 1] || null; if (!target) return {ok: false, msg: 'На стене ' + fwn + ' нет ' + ({window: 'окна', door: 'двери'}[fi.type] || 'проёма') + ' ' + fi.no, speak: 'Нет такого'}; }
        else for (var fk = fl.length - 1; fk >= 0; fk--) if (fl[fk].type === fi.type) { target = fl[fk]; break; }
        if (!target) {   // на этой стене такого нет — ищем на других, последний
          for (var fw = room.walls.length - 1; fw >= 0 && !target; fw--) { var L2 = room.walls[fw][c.list]; for (var fk2 = L2.length - 1; fk2 >= 0; fk2--) if (L2[fk2].type === fi.type) { target = L2[fk2]; fwn = fw + 1; break; } }
        }
        if (!target) return {ok: false, msg: 'Нет ' + ({window: 'окна', door: 'двери'}[fi.type] || 'такого проёма') + ', исправлять нечего', speak: 'Исправлять нечего'};
        st.lastOp = {room: st.room, obj: target, wall: fwn, list: c.list};
        var ff2 = {}; for (var fkk in fi) if (fkk !== 'type' && fkk !== 'wall' && fkk !== 'no') ff2[fkk] = fi[fkk];
        if (fi.rel) { ff2.rel = fi.rel; }
        var fr = apply(p, st, {cmd: 'field', fields: ff2});
        if (fr.ok) { fr.msg = 'Исправлено: ' + fr.msg; fr.speak = 'Исправил, ' + fr.speak; }
        return fr;
      case 'field':
        // «высота окна …», когда последней диктовали дверь или ничего, — это высота уже записанного окна на этой стене
        if (c.own && c.type && room && room.walls.length && (!st.lastOp || st.lastOp.room !== st.room || st.lastOp.obj.type !== c.type)) {
          var ow0 = st.lastOp && st.lastOp.room === st.room ? st.lastOp.wall : (st.curWall || room.walls.length), ol0 = room.walls[ow0 - 1].openings, oq0 = null;
          for (var oi3 = ol0.length - 1; oi3 >= 0; oi3--) if (ol0[oi3].type === c.type) { oq0 = ol0[oi3]; break; }
          if (oq0) { st.lastOp = {room: st.room, obj: oq0, wall: ow0, list: 'openings'}; return apply(p, st, {cmd: 'field', fields: c.fields}); }
        }
        if ((!st.lastOp || st.lastOp.room !== st.room || !room) && c.type) { var nf0 = c.fields; nf0.type = c.type; return apply(p, st, {cmd: 'opening', item: nf0}); }
        if (!st.lastOp || st.lastOp.room !== st.room || !room) {
          if (c.orHeight) return apply(p, st, {cmd: 'height', value: c.orHeight});
          return {ok: false, msg: 'Сначала скажите «окно» или «дверь», потом размеры', speak: 'Сначала скажите окно или дверь'};
        }
        var o = st.lastOp.obj, done = [];
        // «отступ двери …», когда сейчас диктуется окно — значит, новая дверь
        if (c.type && o.type !== c.type) { var nf = c.fields; nf.type = c.type; return apply(p, st, {cmd: 'opening', item: nf}); }
        var relMsg2 = '';
        if (c.fields.rel) { var wl = room.walls[st.lastOp.wall - 1].openings; relMsg2 = relOffset(wl, {offset: c.fields.offset}, c.fields.rel, o); c.fields.offset = relMsg2.v; relMsg2 = relMsg2.m; delete c.fields.rel; }
        if (c.fields.wall != null) {
          var nw = c.fields.wall; delete c.fields.wall;
          if (nw < 1 || nw > room.walls.length) return {ok: false, msg: 'Нет стены ' + nw, speak: 'Нет такой стены'};
          var from = room.walls[st.lastOp.wall - 1][st.lastOp.list], ix = from.indexOf(o);
          if (ix >= 0) from.splice(ix, 1);
          room.walls[nw - 1][st.lastOp.list].push(o); st.lastOp.wall = nw; done.push('на стене ' + nw);
        }
        var RU = {offset: 'отступ', width: 'ширина', height: 'высота', sill: 'подоконник', reveal: 'откос', depth: 'глубина'};
        for (var k in c.fields) { if (k === 'to') { o.to = c.fields.to; done.push('в ' + o.to); } else if (RU[k] && c.fields[k] != null) { o[k] = c.fields[k]; done.push(RU[k] + ' ' + fmt(o[k])); } }
        if (!done.length) return {ok: false, msg: 'Не расслышал размер', speak: 'Не расслышал'};
        if ((c.fields.width != null && c.fields.width < 0.2) || (c.fields.height != null && c.fields.height < 0.2) || (c.fields.reveal != null && c.fields.reveal > 1)) return {ok: true, msg: TYPE_RU[o.type] + ' ' + opNo(room.walls[st.lastOp.wall - 1][st.lastOp.list], o) + ' (стена ' + st.lastOp.wall + '): ' + done.join(', ') + ' — странный размер, проверьте', speak: done.join(', ') + '. Проверьте размер'};
        var fitm2 = st.lastOp.list === 'openings' ? fitWall(o, room.walls[st.lastOp.wall - 1].length, room.height) : '';
        var ov2 = overlap(room.walls[st.lastOp.wall - 1].openings, o);
        var olab = st.lastOp.list === 'openings' ? ' ' + opNo(room.walls[st.lastOp.wall - 1].openings, o) : '';
        return {ok: true, msg: TYPE_RU[o.type] + olab + ' (стена ' + st.lastOp.wall + '): ' + done.join(', ') + (fitm2 || '') + (relMsg2 || '') + ov2, speak: done.join(', ') + (fitm2 ? '. Ошибка в размерах, проверьте' : '') + (ov2 ? '. Накладывается, проверьте' : '')};
      case 'diag':
        needRoom();
        if (room.walls.length !== 4 || c.from !== 1 || c.to !== 3) return {ok: false, msg: 'Диагональ учитывается только в комнате из 4 стен и только из угла 1 в угол 3', speak: 'Диагональ только один три'};
        var da = room.walls[0].length, db = room.walls[1].length, dexp = Math.sqrt(da * da + db * db);
        if (Math.abs(c.length - dexp) > dexp * 0.1) return {ok: false, msg: 'Диагональ ' + fmt(c.length) + ' не подходит к стенам ' + fmt(da) + ' и ' + fmt(db) + ': для прямого угла было бы ' + fmt(dexp) + '. Перемерьте', speak: 'Диагональ не подходит, перемерьте'};
        room.diagonals = [{from: 1, to: 3, length: c.length}];
        return {ok: true, msg: 'Диагональ 1–3: ' + fmt(c.length) + ' м (для прямого угла ' + fmt(dexp) + ')', speak: 'Диагональ ' + say(c.length)};
      case 'delete':
        if (!room) return {ok: false, msg: 'Пока нечего удалять', speak: 'Нечего удалять'};
        var DW = room.walls, fail = function (m, sp) { return {ok: false, msg: m, speak: sp || m}; };
        if (c.what == null) return fail('Скажите, что удалить: «удалить окно 2», «удалить стену 3», «удалить работу 1». Последнюю команду убирает слово «отмена»', 'Скажите, что удалить');
        if (c.what === 'work' || c.what === 'note') {
          var isW = c.what === 'work', dl = isW ? (room.works || []) : room.notes, dn = isW ? 'работ' : 'заметок';
          if (!dl.length) return fail('В помещении «' + room.name + '» нет ' + dn, 'Нет ' + dn);
          var di = c.no ? c.no - 1 : dl.length - 1;
          if (di < 0 || di >= dl.length) return fail('Нет ' + (isW ? 'работы ' : 'заметки ') + c.no + ' (всего ' + dl.length + ')', 'Нет такой');
          var dt = dl.splice(di, 1)[0];
          return {ok: true, msg: 'Удалено: ' + (isW ? 'работа ' : 'заметка ') + (di + 1) + ' «' + (isW ? dt.name : dt) + '»', speak: 'Удалил ' + (isW ? 'работу ' : 'заметку ') + (di + 1)};
        }
        if (c.what === 'diag') {
          if (!(room.diagonals || []).length) return fail('Диагонали нет', 'Диагонали нет');
          room.diagonals = [];
          return {ok: true, msg: 'Удалено: диагональ', speak: 'Удалил диагональ'};
        }
        if (c.what === 'room') {
          var dri = st.room;
          if (c.no) { dri = -1; for (var dq = 0; dq < p.rooms.length; dq++) if (p.rooms[dq].number === c.no) dri = dq; if (dri < 0) return fail('Нет помещения №' + c.no, 'Нет такого помещения'); }
          var drm = p.rooms[dri];
          if (!c.force) { st.confirm = {c: c, room: st.room}; return fail('Удалить помещение №' + drm.number + ' «' + drm.name + '» целиком? Скажите «да»', 'Удалить помещение ' + drm.name + '? Скажите да'); }
          p.rooms.splice(dri, 1); st.room = Math.min(dri < st.room ? st.room - 1 : st.room, p.rooms.length - 1); st.lastOp = null; st.curWall = null;
          return {ok: true, msg: 'Удалено: помещение №' + drm.number + ' «' + drm.name + '»', speak: 'Удалил помещение ' + drm.name};
        }
        if (c.what === 'wall') {
          if (!DW.length) return fail('В помещении нет стен', 'Стен нет');
          var dwn = c.no || DW.length;
          if (dwn < 1 || dwn > DW.length) return fail('Нет стены ' + dwn + ' (в помещении ' + DW.length + ')', 'Нет такой стены');
          var dcnt = DW[dwn - 1].openings.length + DW[dwn - 1].items.length;
          if (dcnt && !c.force) { st.confirm = {c: c, room: st.room}; return fail('На стене ' + dwn + ' записано проёмов и оборудования: ' + dcnt + '. Удалить стену вместе с ними? Скажите «да»', 'На стене ' + dwn + ' есть проёмы. Удалить вместе с ними? Скажите да'); }
          var dwl = DW.splice(dwn - 1, 1)[0], wasRect = room.autoRect;
          room.autoRect = false; room.shape = 'free'; room.diagonals = []; st.lastOp = null; st.curWall = null;
          return {ok: true, msg: 'Удалено: стена ' + dwn + ' (' + fmt(dwl.length) + ' м)' + (dcnt ? ' вместе с проёмами' : '') + '. Осталось стен: ' + DW.length + (wasRect ? '. Комната больше не прямоугольник: диктуйте недостающие стены' : ''), speak: 'Удалил стену ' + dwn};
        }
        // окно, дверь, проём, ниша, короб или оборудование
        var dlist = TYPE_RU[c.what] && /^(window|door|opening|niche|box)$/.test(c.what) ? 'openings' : 'items';
        var dgen = GEN_RU[c.what] || 'такого элемента', dWall = c.wall || (st.lastOp && st.lastOp.room === st.room ? st.lastOp.wall : st.curWall) || null, dObj = null;
        if (c.wall && (c.wall < 1 || c.wall > DW.length)) return fail('Нет стены ' + c.wall + ' (в помещении ' + DW.length + ')', 'Нет такой стены');
        var pick = function (wi) { var a = DW[wi - 1][dlist].filter(function (q) { return q.type === c.what; }); return c.no ? a[c.no - 1] || null : a[a.length - 1] || null; };
        if (dWall) dObj = pick(dWall);
        if (!dObj && !c.wall) for (var dk = DW.length; dk >= 1 && !dObj; dk--) { dObj = pick(dk); if (dObj) dWall = dk; }
        if (!dObj) return fail((c.wall ? 'На стене ' + c.wall + ' нет ' : 'В помещении нет ') + dgen + (c.no ? ' ' + c.no : ''), 'Нет ' + dgen + (c.no ? ' ' + c.no : ''));
        var dArr = DW[dWall - 1][dlist], dNo = dlist === 'openings' ? ' ' + opNo(dArr, dObj) : '';
        dArr.splice(dArr.indexOf(dObj), 1); st.lastOp = null; st.curWall = dWall;
        return {ok: true, msg: 'Удалено: ' + TYPE_RU[c.what] + dNo + ' на стене ' + dWall + (dObj.width != null ? ' (' + fmt(dObj.width) + (dObj.height != null ? ' × ' + fmt(dObj.height) : '') + ')' : ''), speak: 'Удалил ' + TYPE_RU[c.what] + dNo + ' на стене ' + dWall};
      case 'read':
        if (!room) return {ok: false, msg: 'Пока ничего нет', speak: 'Пока ничего нет'};
        var dsc = describe(room);
        return {ok: true, noUndo: true, msg: dsc.msg, speak: dsc.speak};
      case 'work':
        needRoom(); room.works = room.works || [];
        var wl = c.texts || [c.text];
        wl.forEach(function (x) { room.works.push({said: x, name: x}); });
        var wasMode = st.workMode; st.workMode = !c.end;   // после «работа …» следующие фразы — тоже работы
        return {ok: true, msg: (wl.length > 1 ? 'Работы записаны (' + wl.length + '): ' + wl.join(' | ') : 'Работа записана: ' + wl[0]) + (c.end ? '. Список закончен' : wasMode ? '' : '. Дальше можно перечислять без слова «работа», закончить — «готово»'), speak: wl.length > 1 ? 'Записал ' + wl.length : 'Записал'};
      case 'workmode':
        needRoom(); st.workMode = true;
        return {ok: true, msg: 'Работы в «' + room.name + '»: говорите по одной, каждая фраза — отдельная работа. Закончить — «готово» или выключите микрофон', speak: 'Диктуйте работы'};
      case 'workend':
        return {ok: true, msg: 'Список работ закончен' + (room ? ' (' + (room.works || []).length + ' в «' + room.name + '»)' : ''), speak: 'Готово'};
      case 'note':
        needRoom().notes.push(c.text);
        return {ok: true, msg: 'Заметка: ' + c.text, speak: 'Заметка записана'};
      case 'done':
        var g = geometry(needRoom());
        var iss = issues(room);
        return {ok: true, msg: 'Помещение готово. ' + closureText(g) + (iss.length ? ' Проверьте: ' + iss.join('; ') + '.' : ''), speak: iss.length ? 'Есть замечания: ' + iss.length + '. Посмотрите на экран' : 'Комната сошлась, замечаний нет'};
      case 'error':
        return {ok: false, msg: c.msg, speak: c.msg};
    }
    return {ok: false, msg: 'Пустая команда'};
  }
  function closureText(g) {
    if (g.walls < 3) return 'Мало стен для контура.';
    if (g.byDiag) return 'Форма построена по диагонали.';
    return g.gap <= 0.02 ? 'Контур сошёлся (невязка ' + Math.round(g.gap * 1000) + ' мм).' : 'Контур не сходится на ' + Math.round(g.gap * 100) + ' см — перемерьте стену или снимите диагональ.';
  }

  // ---------- Геометрия ----------
  function circleIntersect(p0, r0, p1, r1, side) {
    var dx = p1.x - p0.x, dy = p1.y - p0.y, d = Math.hypot(dx, dy);
    if (d < 1e-9 || d > r0 + r1 + 1e-6 || d < Math.abs(r0 - r1) - 1e-6) return null;
    var a = (r0 * r0 - r1 * r1 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r0 * r0 - a * a));
    var mx = p0.x + a * dx / d, my = p0.y + a * dy / d;
    // side=+1: справа от направления p0->p1 (экранные координаты, y вниз)
    return {x: mx - side * h * dy / d, y: my + side * h * dx / d};
  }
  function geometry(room) {
    var W = room.walls, pts = [{x: 0, y: 0}], ang = 0, byDiag = false;
    if (W.length === 4 && room.diagonals && room.diagonals[0] && room.diagonals[0].from === 1 && room.diagonals[0].to === 3) {
      var dg = room.diagonals[0].length, P1 = {x: 0, y: 0}, P2 = {x: W[0].length, y: 0};
      var P3 = circleIntersect(P1, dg, P2, W[1].length, 1);
      var P4 = P3 && circleIntersect(P3, W[2].length, P1, W[3].length, -1);
      if (P3 && P4) { pts = [P1, P2, P3, P4, P1]; byDiag = true; }
    }
    if (!byDiag) {
      for (var i = 0; i < W.length; i++) {
        var p = pts[pts.length - 1];
        pts.push({x: p.x + W[i].length * Math.cos(ang), y: p.y + W[i].length * Math.sin(ang)});
        ang += (W[i].turn == null ? 90 : W[i].turn) * Math.PI / 180;
      }
    }
    // поворот: стена 1 — слева от входа и идёт вверх, стена с дверью (последняя) — внизу
    pts = pts.map(function (q) { return {x: q.y, y: -q.x}; });
    var last = pts[pts.length - 1], gap = Math.hypot(last.x, last.y);
    var poly = pts.slice(0, Math.max(pts.length - 1, 1));
    var area = 0;
    for (var k = 0; k < poly.length; k++) { var a = poly[k], b = poly[(k + 1) % poly.length]; area += a.x * b.y - b.x * a.y; }
    area = Math.abs(area) / 2;
    return {pts: pts, gap: gap, closed: W.length >= 3 && (byDiag || gap <= 0.02), area: W.length >= 3 ? area : 0, walls: W.length, byDiag: byDiag};
  }

  // ---------- Объёмы ----------
  function calc(room) {
    var g = geometry(room), h = room.height || 0, per = 0, open = 0, revL = 0, revA = 0, sills = 0, sillL = 0, doorW = 0, nWin = 0, nDoor = 0, nOpen = 0, extraWall = 0, fAdj = 0, cAdj = 0, vAdj = 0, pAdj = 0, equip = {};
    room.walls.forEach(function (w) {
      per += w.length;
      w.openings.forEach(function (o) {
        var ow = o.width || 0, oh = o.height || 0;
        if (o.type === 'window' || o.type === 'door' || o.type === 'opening') {
          open += ow * oh;
          var lin = 2 * oh + ow; // без низа
          if (o.reveal !== 0) revL += lin;            // откос считается, пока не сказано «без откосов»
          if (o.reveal) revA += lin * o.reveal;
          if (o.type === 'window') { nWin++; sills++; sillL += ow; }
          else { doorW += ow; if (o.type === 'door') nDoor++; else nOpen++; }
        } else if (o.type === 'niche' || o.type === 'box') {
          var od = o.depth || 0, oh2 = o.height || h, sgn = o.type === 'niche' ? 1 : -1;
          extraWall += 2 * od * oh2;
          // ниша от пола прибавляет площадь пола, короб (колонна, выступ) убавляет; плинтус обходит их по бокам
          if (!o.sill && ow && od && g.area) { fAdj += sgn * ow * od; vAdj += sgn * ow * od * oh2; pAdj += 2 * od; if (!h || oh2 >= h - 0.005) cAdj += sgn * ow * od; }
        }
      });
      w.items.forEach(function (o) { equip[o.type] = (equip[o.type] || 0) + (o.qty || 1); });
    });
    var gross = per * h;
    return {
      floor: Math.max(0, g.area + fAdj), ceiling: Math.max(0, g.area + cAdj), perimeter: per, height: h, volume: Math.max(0, g.area * h + vAdj),
      wallsGross: gross, openings: open, wallsNet: Math.max(0, gross - open + extraWall),
      revealLen: revL, revealArea: revA, plinth: Math.max(0, per - doorW + pAdj),
      windows: nWin, doors: nDoor, passages: nOpen, sills: sills, sillLen: sillL, equipment: equip, geom: g
    };
  }
  function totals(p) {
    var t = {floor: 0, perimeter: 0, volume: 0, wallsNet: 0, openings: 0, revealLen: 0, revealArea: 0, plinth: 0, windows: 0, doors: 0, passages: 0, sillLen: 0};
    p.rooms.forEach(function (r) { var c = calc(r); for (var k in t) t[k] += c[k]; });
    // дверь между двумя помещениями, записанная с обеих сторон («в коридор» и «в спальню»), считается один раз
    var pair = {}, shared = 0, sharedP = 0;
    p.rooms.forEach(function (r, i) { r.walls.forEach(function (w) { w.openings.forEach(function (o) {
      if ((o.type !== 'door' && o.type !== 'opening') || !o.to) return;
      var j = roomByName(p, o.to, i); if (j < 0) return;
      var key = Math.min(i, j) + '-' + Math.max(i, j) + '-' + o.type, e = pair[key] || (pair[key] = {a: 0, b: 0});
      if (i < j) e.a++; else e.b++;
    }); }); });
    for (var pk in pair) { var pm = Math.min(pair[pk].a, pair[pk].b); if (/door$/.test(pk)) shared += pm; else sharedP += pm; }
    t.doors -= shared; t.passages -= sharedP; t.sharedDoors = shared + sharedP;
    return t;
  }
  // «в коридор», «в спальню 2» — к какому помещению ведёт дверь (сравнение без окончаний)
  function stemName(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').split(/[^а-яa-z0-9]+/).filter(Boolean).map(function (w) { return w.replace(/(ую|юю|ая|яя|ой|ей|ом|ый|ий|у|ю|а|я|е|и|ы)$/, ''); }).join(' '); }
  function roomByName(p, to, self) { var t = stemName(to); if (!t) return -1; for (var i = 0; i < p.rooms.length; i++) if (i !== self && stemName(p.rooms[i].name) === t) return i; return -1; }
  // Готовые объёмы помещения — для файла: ДомоПлан берёт те же числа, что видел обмерщик
  function summary(room) {
    var c = calc(room), s = {};
    ['floor', 'ceiling', 'perimeter', 'height', 'wallsGross', 'wallsNet', 'openings', 'revealLen', 'revealArea', 'plinth', 'sillLen', 'volume'].forEach(function (k) { s[k] = round3(c[k]); });
    s.windows = c.windows; s.doors = c.doors; s.passages = c.passages; s.closed = c.geom.closed;
    for (var e in c.equipment) { s.equipment = c.equipment; break; }
    return s;
  }
  // Файл обмера: исходные размеры плюс готовые объёмы (summary), замечания (issues) и итоги по объекту (totals)
  function exportProject(p) {
    var q = JSON.parse(JSON.stringify(p)), t = totals(p), tt = {};
    q.exported = new Date().toISOString();
    q.rooms.forEach(function (r, i) {
      r.summary = summary(p.rooms[i]); r.issues = issues(p.rooms[i]);
      r.walls.forEach(function (w) { w.openings.forEach(function (o) { var j = o.to ? roomByName(p, o.to, i) : -1; if (j >= 0) o.toRoom = p.rooms[j].number; }); });
    });
    for (var k in t) tt[k] = round3(t[k]);
    q.totals = tt;
    return q;
  }
  // «Прочитай комнату» — всё записанное в помещении текстом и для озвучки
  function describe(room) {
    var m = [], s = [], F = [['offset', 'отступ'], ['width', 'ширина'], ['height', 'высота'], ['sill', 'подоконник'], ['reveal', 'откос'], ['depth', 'глубина']];
    m.push(room.number + '. ' + room.name + ': высота ' + (room.height ? fmt(room.height) : 'не указана'));
    s.push(room.name + '. Высота ' + (room.height ? say(room.height) : 'не указана'));
    room.walls.forEach(function (w, i) {
      var om = [], os = [];
      w.openings.concat(w.items).forEach(function (o) {
        var isO = w.openings.indexOf(o) >= 0, nm = TYPE_RU[o.type] + (isO ? ' ' + opNo(w.openings, o) : '') + (o.qty ? ' ' + o.qty + ' шт' : ''), pm = [], ps = [];
        F.forEach(function (f) { if (o[f[0]] != null) { pm.push(f[1] + ' ' + fmt(o[f[0]])); ps.push(f[1] + ' ' + (o[f[0]] ? say(o[f[0]]) : 'ноль')); } });
        om.push(nm + (pm.length ? ': ' + pm.join(', ') : '')); os.push(nm + (ps.length ? ', ' + ps.join(', ') : ''));
      });
      m.push('Стена ' + (i + 1) + ': ' + fmt(w.length) + (w.turn === 90 ? '' : w.turn === -90 ? ', внутренний угол' : ', угол ' + (180 - w.turn) + '°') + (om.length ? ' — ' + om.join('; ') : ''));
      s.push('Стена ' + (i + 1) + ', ' + say(w.length) + (os.length ? '. ' + os.join('. ') : ''));
    });
    if (!room.walls.length) { m.push('Стен нет'); s.push('Стен нет'); }
    var nw = (room.works || []).length, iss = issues(room);
    if (nw) { m.push('Работ: ' + nw); s.push('Работ ' + nw); }
    if (iss.length) { m.push('Проверить: ' + iss.join('; ')); s.push('Замечаний ' + iss.length); } else { m.push('Замечаний нет'); s.push('Замечаний нет'); }
    return {msg: m.join('. '), speak: s.join('. ')};
  }

  // ---------- CSV (Excel, ; и запятая) ----------
  function csv(p) {
    var rows = [['Помещение', 'Элемент', 'Стена', 'Длина/ширина, м', 'Высота, м', 'Отступ, м', 'Подоконник, м', 'Откос/глубина, м', 'Примечание']];
    function n(x) { return x == null ? '' : String(round3(x)).replace('.', ','); }
    p.rooms.forEach(function (r) {
      var c = calc(r), nm = r.number + '. ' + r.name;
      rows.push([nm, 'Высота помещения', '', '', n(r.height), '', '', '', '']);
      r.walls.forEach(function (w, i) {
        rows.push([nm, 'Стена', i + 1, n(w.length), n(r.height), '', '', '', w.turn === 90 ? '' : (w.turn === -90 ? 'внутренний угол после стены' : 'угол ' + (180 - w.turn) + '°')]);
        w.openings.concat(w.items).forEach(function (o) {
          rows.push([nm, TYPE_RU[o.type], i + 1, n(o.width), n(o.height), n(o.offset), n(o.sill), n(o.reveal != null ? o.reveal : o.depth), [o.qty ? o.qty + ' шт' : '', o.to ? 'в ' + o.to : '', o.note || ''].filter(Boolean).join(' ')]);
        });
      });
      (r.diagonals || []).forEach(function (d) { rows.push([nm, 'Диагональ ' + d.from + '–' + d.to, '', n(d.length), '', '', '', '', '']); });
      r.notes.forEach(function (t) { rows.push([nm, 'Заметка', '', '', '', '', '', '', t]); });
      (r.works || []).forEach(function (w) { rows.push([nm, 'Работа: ' + w.name, '', '', '', '', '', '', '']); });
      var iss = issues(r);
      if (iss.length) rows.push([nm, 'ПРОВЕРИТЬ: ' + iss.join('; '), '', '', '', '', '', '', '']);
      rows.push([nm, 'ИТОГО: пол ' + n(c.floor) + ' м²; периметр ' + n(c.perimeter) + ' м; стены без проёмов ' + n(c.wallsNet) + ' м²; откосы ' + n(c.revealLen) + ' п.м / ' + n(c.revealArea) + ' м²; плинтус ' + n(c.plinth) + ' м; объём ' + n(c.volume) + ' м³', '', '', '', '', '', '', '']);
    });
    var T = totals(p);
    if (p.rooms.length > 1) rows.push(['Весь объект', 'ИТОГО: пол ' + n(T.floor) + ' м²; стены без проёмов ' + n(T.wallsNet) + ' м²; откосы ' + n(T.revealLen) + ' п.м; плинтус ' + n(T.plinth) + ' м; окон ' + T.windows + '; дверей ' + T.doors + (T.sharedDoors ? ' (общие между помещениями посчитаны один раз: ' + T.sharedDoors + ')' : '') + '; объём ' + n(T.volume) + ' м³', '', '', '', '', '', '', '']);
    return '﻿' + rows.map(function (r) { return r.map(function (x) { x = String(x); return /[;"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(';'); }).join('\r\n');
  }

  var api = {checkProject: checkProject, issues: issues, exportProject: exportProject, summary: summary, describe: describe, roomByName: roomByName, opError: opError, opNo: opNo, parseInMode: parseInMode, relOffset: relOffset, parse: parse, apply: apply, geometry: geometry, calc: calc, totals: totals, csv: csv, newProject: newProject, newRoom: newRoom, fmt: fmt, TYPE_RU: TYPE_RU, toMeters: toMeters, readNumber: readNumber, tokens: tokens, closureText: closureText};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Obmer = api;
})(this);
