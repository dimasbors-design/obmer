// «Я то что я ЕМ» — логика без интерфейса: разбор состава, оценки, предупреждения по профилям, калории, штрихкоды.
// Проверка: node dev/edatest.js
(function (root) {
  var ADD = root.ADDITIVES || (typeof require !== 'undefined' ? require('./additives.js') : null);
  var ING = root.INGREDIENTS || (typeof require !== 'undefined' ? require('./ingredients.js') : null);

  function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[’`ʼ]/g, '\'').replace(/\s+/g, ' ').trim(); }
  function L(lang, ru, uk) { return lang === 'uk' ? uk : ru; }

  // ---------- штрихкод ----------
  function eanValid(code) {
    code = String(code || '').replace(/\D/g, '');
    if ([8, 12, 13, 14].indexOf(code.length) < 0) return false;
    var s = 0, d = code.split('').map(Number), chk = d.pop();
    d.reverse().forEach(function (x, i) { s += x * (i % 2 === 0 ? 3 : 1); });
    return (10 - s % 10) % 10 === chk;
  }
  var GS1 = [
    [0, 19, 'США и Канада', 'США і Канада'], [20, 29, 'внутренний код магазина (весовой товар)', 'внутрішній код магазину (ваговий товар)'],
    [30, 39, 'США', 'США'], [40, 49, 'внутренний код магазина', 'внутрішній код магазину'], [60, 139, 'США и Канада', 'США і Канада'],
    [200, 299, 'внутренний код магазина (весовой товар)', 'внутрішній код магазину (ваговий товар)'],
    [300, 379, 'Франция', 'Франція'], [380, 380, 'Болгария', 'Болгарія'], [383, 383, 'Словения', 'Словенія'], [385, 385, 'Хорватия', 'Хорватія'],
    [387, 387, 'Босния и Герцеговина', 'Боснія і Герцеговина'], [389, 389, 'Черногория', 'Чорногорія'], [400, 440, 'Германия', 'Німеччина'],
    [450, 459, 'Япония', 'Японія'], [460, 469, 'Россия', 'Росія'], [470, 470, 'Кыргызстан', 'Киргизстан'], [471, 471, 'Тайвань', 'Тайвань'],
    [474, 474, 'Эстония', 'Естонія'], [475, 475, 'Латвия', 'Латвія'], [476, 476, 'Азербайджан', 'Азербайджан'], [477, 477, 'Литва', 'Литва'],
    [478, 478, 'Узбекистан', 'Узбекистан'], [479, 479, 'Шри-Ланка', 'Шрі-Ланка'], [480, 480, 'Филиппины', 'Філіппіни'], [481, 481, 'Беларусь', 'Білорусь'],
    [482, 482, 'Украина', 'Україна'], [483, 483, 'Туркменистан', 'Туркменістан'], [484, 484, 'Молдова', 'Молдова'], [485, 485, 'Армения', 'Вірменія'],
    [486, 486, 'Грузия', 'Грузія'], [487, 487, 'Казахстан', 'Казахстан'], [488, 488, 'Таджикистан', 'Таджикистан'], [489, 489, 'Гонконг', 'Гонконг'],
    [490, 499, 'Япония', 'Японія'], [500, 509, 'Великобритания', 'Велика Британія'], [520, 521, 'Греция', 'Греція'], [528, 528, 'Ливан', 'Ліван'],
    [529, 529, 'Кипр', 'Кіпр'], [530, 530, 'Албания', 'Албанія'], [531, 531, 'Северная Македония', 'Північна Македонія'], [535, 535, 'Мальта', 'Мальта'],
    [539, 539, 'Ирландия', 'Ірландія'], [540, 549, 'Бельгия и Люксембург', 'Бельгія і Люксембург'], [560, 560, 'Португалия', 'Португалія'],
    [569, 569, 'Исландия', 'Ісландія'], [570, 579, 'Дания', 'Данія'], [590, 590, 'Польша', 'Польща'], [594, 594, 'Румыния', 'Румунія'],
    [599, 599, 'Венгрия', 'Угорщина'], [600, 601, 'ЮАР', 'ПАР'], [611, 611, 'Марокко', 'Марокко'], [619, 619, 'Тунис', 'Туніс'],
    [622, 622, 'Египет', 'Єгипет'], [625, 625, 'Иордания', 'Йорданія'], [626, 626, 'Иран', 'Іран'], [628, 628, 'Саудовская Аравия', 'Саудівська Аравія'],
    [629, 629, 'ОАЭ', 'ОАЕ'], [640, 649, 'Финляндия', 'Фінляндія'], [690, 699, 'Китай', 'Китай'], [700, 709, 'Норвегия', 'Норвегія'],
    [729, 729, 'Израиль', 'Ізраїль'], [730, 739, 'Швеция', 'Швеція'], [750, 750, 'Мексика', 'Мексика'], [754, 755, 'Канада', 'Канада'],
    [760, 769, 'Швейцария', 'Швейцарія'], [770, 771, 'Колумбия', 'Колумбія'], [778, 779, 'Аргентина', 'Аргентина'], [780, 780, 'Чили', 'Чилі'],
    [789, 790, 'Бразилия', 'Бразилія'], [800, 839, 'Италия', 'Італія'], [840, 849, 'Испания', 'Іспанія'], [858, 858, 'Словакия', 'Словаччина'],
    [859, 859, 'Чехия', 'Чехія'], [860, 860, 'Сербия', 'Сербія'], [868, 869, 'Турция', 'Туреччина'], [870, 879, 'Нидерланды', 'Нідерланди'],
    [880, 880, 'Южная Корея', 'Південна Корея'], [885, 885, 'Таиланд', 'Таїланд'], [888, 888, 'Сингапур', 'Сінгапур'], [890, 890, 'Индия', 'Індія'],
    [893, 893, 'Вьетнам', 'В\'єтнам'], [899, 899, 'Индонезия', 'Індонезія'], [900, 919, 'Австрия', 'Австрія'], [930, 939, 'Австралия', 'Австралія'],
    [940, 949, 'Новая Зеландия', 'Нова Зеландія'], [955, 955, 'Малайзия', 'Малайзія'], [977, 977, 'журналы и газеты', 'журнали і газети'],
    [978, 979, 'книги (ISBN)', 'книги (ISBN)']
  ];
  function gs1Country(code, lang) {
    code = String(code || '').replace(/\D/g, '');
    if (code.length === 8) return null;
    if (code.length === 12) code = '0' + code;
    if (code.length < 13) return null;
    var p = +code.slice(0, 3);
    for (var i = 0; i < GS1.length; i++) if (p >= GS1[i][0] && p <= GS1[i][1]) return {prefix: code.slice(0, 3), name: L(lang, GS1[i][2], GS1[i][3])};
    return {prefix: code.slice(0, 3), name: L(lang, 'неизвестная страна', 'невідома країна')};
  }

  // ---------- разбор состава ----------
  var E_RE = /(^|[^a-zа-яіїєґ0-9])[eе][\s\-‑]?(\d{3,4})(?:\s?([a-dа-ві](?![a-zа-яіїєґ]))|\s?\(([ivx]+)\))?/gi;
  var CYR = {'а': 'a', 'в': 'b', 'с': 'c', 'б': 'b', 'і': 'i'};
  function findE(text) {
    var out = [], m, seen = {};
    E_RE.lastIndex = 0;
    while ((m = E_RE.exec(text))) {
      var suf = (m[3] || '').toLowerCase(); suf = CYR[suf] || suf;
      var code = 'E' + m[2] + suf;
      var a = ADD.find(code) || ADD.find('E' + m[2]);
      var key = a ? a.code : code;
      if (!seen[key]) { seen[key] = 1; out.push({code: key, add: a}); }
    }
    return out;
  }
  var TRACE_RE = /(может содержать|може містити|возможно наличие|можлива наявність|возможны следы|можливі сліди|следы|сліди|may contain|traces)/i;
  function stripHeader(t) {
    return String(t || '').replace(/^\s*(состав|склад|ingredients|інгредієнти|ингредиенты)\s*[:\-–]\s*/i, '');
  }
  // делим по запятым/точкам с запятой верхнего уровня, вложенное в скобках — отдельными подпунктами
  function splitIngredients(text) {
    text = stripHeader(text).replace(/\r/g, ' ').replace(/\n/g, ' ');
    var items = [], depth = 0, cur = '', subStack = [];
    function push(s, level) {
      s = s.replace(/[*_]+/g, '').replace(/^\s*[\-–•.:]\s*/, '').trim();
      if (!s || /^[\d.,%\s]+$/.test(s)) return;
      items.push({raw: s, level: level});
    }
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '(' || ch === '[') {
        if (depth === 0) { subStack.push(cur); cur = ''; } else cur += ch;
        depth++;
        if (depth === 1) { push(subStack[subStack.length - 1], 0); subStack[subStack.length - 1] = ''; }
      } else if (ch === ')' || ch === ']') {
        depth = Math.max(0, depth - 1);
        if (depth === 0) {
          cur.split(/[,;]/).forEach(function (s) { push(s, 1); });
          cur = subStack.pop() || '';
        } else cur += ch;
      } else if ((ch === ',' || ch === ';') && depth === 0) {
        // не делим «2,5%»
        if (ch === ',' && /\d$/.test(cur) && /\d/.test(text[i + 1] || '')) { cur += ch; continue; }
        push(cur, 0); cur = '';
      } else if (ch === '.' && depth === 0 && /\s/.test(text[i + 1] || '') && (!/\d$/.test(cur) || /^\s+[A-ZА-ЯІЇЄҐ]/.test(text.slice(i + 1)))) {
        push(cur, 0); cur = '';
      } else cur += ch;
    }
    if (depth > 0) cur.split(/[,;]/).forEach(function (s) { push(s, 1); });
    else push(cur, 0);
    return items;
  }
  // Все непересекающиеся совпадения (длинные ключи важнее). Возвращает {best, all}
  var GENERIC = /^(Эмульгатор|Стабилизатор|Консервант|Краситель|Антиокислитель|Регулятор|Разрыхлитель|Усилитель|Глазирователь|Пеногаситель|Влагоудерж|Фиксатор)/;
  function matchAll(raw) {
    var n = ' ' + norm(raw).replace(/[«»"]/g, '') + ' ', spans = [], found = [];
    for (var i = 0; i < ING.KEYS.length; i++) {
      var k = ING.KEYS[i].k, p = n.indexOf(k);
      while (p >= 0) {
        var before = n[p - 1], end = p + k.length;
        if ((!before || /[^a-zа-яіїєґ']/.test(before)) && !spans.some(function (s) { return p < s[1] && end > s[0]; })) {
          spans.push([p, end]); found.push({pos: p, len: k.length, e: ING.KEYS[i].e});
        }
        p = n.indexOf(k, p + 1);
      }
    }
    found.sort(function (a, b) { return b.len - a.len || a.pos - b.pos; });
    var best = null;
    found.forEach(function (x) { if (!best && !GENERIC.test(x.e.ru)) best = x.e; });
    if (!best && found.length) best = found[0].e;
    return {best: best, all: found.map(function (x) { return x.e; })};
  }
  function matchIngredient(raw) { return matchAll(raw).best; }
  function percentOf(raw) { var m = /(\d+(?:[.,]\d+)?)\s*%/.exec(raw); return m ? parseFloat(m[1].replace(',', '.')) : null; }

  // ---------- главный разбор ----------
  // product: {ingredients, nutr:{kcal,fat,sat,carbs,sugars,fiber,protein,salt}, nutriscore, nova, allergens:[], traces:[], additives:[], kind}
  function analyze(p, lang) {
    lang = lang || 'ru';
    var text = p.ingredients || '';
    var items = splitIngredients(text), flags = {}, traceFlags = {}, adds = [], addSeen = {}, unknown = 0;
    var res = [];
    items.forEach(function (it, idx) {
      var es = findE(it.raw), mm = matchAll(it.raw), e = mm.best, r = {raw: it.raw, level: it.level, pct: percentOf(it.raw), pos: idx};
      if (TRACE_RE.test(it.raw)) r.trace = true;
      if (es.length) {
        es.forEach(function (x) { if (!addSeen[x.code]) { addSeen[x.code] = 1; adds.push(x); } });
        var a = es[0].add;
        if (a) {
          r.name = (lang === 'uk' ? a.uk : a.ru) + ' (' + a.code + ')';
          r.lvl = a.lvl; r.note = lang === 'uk' ? a.noteUk : a.noteRu; r.cat = lang === 'uk' ? a.catUk : a.catRu; r.flags = a.flags.slice(); r.code = a.code;
          if (es.length > 1) r.more = es.slice(1).map(function (x) { return x.code; });
        } else { r.name = it.raw; r.lvl = null; r.code = es[0].code; r.unknownE = true; }
        // слово рядом тоже учитываем (напр. «лецитин соевый E322»)

      } else if (e) {
        if (e.e && ADD.MAP[e.e]) {
          var a2 = ADD.MAP[e.e];
          if (!addSeen[a2.code]) { addSeen[a2.code] = 1; adds.push({code: a2.code, add: a2}); }
          r.name = (lang === 'uk' ? a2.uk : a2.ru) + ' (' + a2.code + ')'; r.lvl = a2.lvl; r.note = lang === 'uk' ? a2.noteUk : a2.noteRu;
          r.cat = lang === 'uk' ? a2.catUk : a2.catRu; r.flags = a2.flags.concat(e.flags); r.code = a2.code;
        } else {
          r.name = lang === 'uk' ? e.uk : e.ru; r.lvl = e.lvl; r.note = (e.n && (lang === 'uk' ? e.n[1] : e.n[0])) || ''; r.flags = e.flags.slice();
          if (r.pct != null) r.name += ' ' + r.pct + '%';
        }
      } else { r.name = it.raw; r.lvl = null; if (!TRACE_RE.test(it.raw)) unknown++; r.flags = []; }
      r.flags = r.flags || [];
      mm.all.forEach(function (x) { x.flags.forEach(function (f) { if (r.flags.indexOf(f) < 0) r.flags.push(f); }); });
      if (r.trace) { r.lvl = null; r.name = it.raw; r.note = ''; r.flags.forEach(function (f) { traceFlags[f] = 1; }); }
      else r.flags.forEach(function (f) { flags[f] = (flags[f] || []); flags[f].push(r); });
      res.push(r);
    });
    // добавки, найденные базой (Open Food Facts), но не в тексте
    (p.additives || []).forEach(function (c) {
      var a = ADD.find(c); if (!a || addSeen[a.code]) return;
      addSeen[a.code] = 1; adds.push({code: a.code, add: a});
      a.flags.forEach(function (f) { flags[f] = flags[f] || []; flags[f].push({name: a.code, fromTags: true}); });
    });
    var mayContain = TRACE_RE.test(text);
    var n = p.nutr || {};
    var levels = nutrLevels(n, lang);
    var ns = p.nutriscore ? {grade: String(p.nutriscore).toUpperCase(), src: 'off'} : nutriScore(n, res);
    var nova = p.nova ? {group: +p.nova, src: 'off'} : novaEstimate(res, adds);
    var reasons = [], score = 0;
    if (ns && ns.grade) { var g = {A: 2, B: 1, C: 0, D: -1, E: -2}[ns.grade]; if (g != null) { score += g; reasons.push([g, 'Nutri-Score ' + ns.grade]); } }
    if (nova && nova.group) {
      if (nova.group === 4) { score -= 1; reasons.push([-1, L(lang, 'сильно переработанный продукт (NOVA 4)', 'сильно перероблений продукт (NOVA 4)')]); }
      if (nova.group === 1) { score += 1; reasons.push([1, L(lang, 'необработанный продукт (NOVA 1)', 'необроблений продукт (NOVA 1)')]); }
    }
    var reds = res.filter(function (r) { return r.lvl === 2; }).concat(adds.filter(function (x) { return x.add && x.add.lvl === 2 && !res.some(function (r) { return r.code === x.code; }); }).map(function (x) { return {name: x.code}; }));
    if (reds.length) { score -= Math.min(4, 2 * reds.length); reasons.push([-2, L(lang, 'есть ингредиенты «лучше избегать»: ', 'є інгредієнти «краще уникати»: ') + reds.map(function (r) { return r.name; }).join(', ')]); }
    var yAdds = adds.filter(function (x) { return x.add && x.add.lvl === 1; }).length;
    if (yAdds >= 3) { score -= 1; reasons.push([-1, L(lang, 'много добавок «стоит знать»: ', 'багато добавок «варто знати»: ') + yAdds]); }
    levels.forEach(function (lv) { if (lv.level === 2 && lv.key !== 'fat') { score -= 1; reasons.push([-1, lv.label + ': ' + L(lang, 'много', 'багато')]); } });
    var verdict = null;
    var hasData = res.length > 0 || (ns && ns.grade) || levels.length;
    if (hasData) verdict = score >= 1 ? 'good' : score >= -1 ? 'sometimes' : 'avoid';
    return {items: res, additives: adds, flags: flags, traceFlags: traceFlags, unknown: unknown, mayContain: mayContain, levels: levels, nutriscore: ns, nova: nova, score: score, reasons: reasons, verdict: verdict};
  }

  // Светофор на 100 г (Великобритания, FSA): низко / средне / высоко
  function nutrLevels(n, lang) {
    var T = [['fat', L(lang, 'Жиры', 'Жири'), 3, 17.5], ['sat', L(lang, 'Насыщенные жиры', 'Насичені жири'), 1.5, 5],
      ['sugars', L(lang, 'Сахара', 'Цукри'), 5, 22.5], ['salt', L(lang, 'Соль', 'Сіль'), 0.3, 1.5]];
    var out = [];
    T.forEach(function (t) {
      var v = n[t[0]]; if (v == null || isNaN(v)) return;
      out.push({key: t[0], label: t[1], value: v, level: v <= t[2] ? 0 : v > t[3] ? 2 : 1});
    });
    return out;
  }
  // Nutri-Score (формула 2017 для обычных продуктов, упрощённо: фрукты/овощи из процентов в составе)
  function nutriScore(n, items) {
    if (n.kcal == null || n.sugars == null || n.sat == null || n.salt == null) return null;
    function pts(v, step, max) { var p = 0; for (var i = 1; i <= max; i++) if (v > step * i - 1e-9) p = i; return p; }
    var kj = n.kcal * 4.184;
    var N = pts(kj, 335, 10) + Math.min(10, Math.floor(Math.max(0, n.sugars - 0.0001) / 4.5)) + pts(n.sat, 1, 10) + pts(n.salt * 400, 90, 10);
    var fib = n.fiber == null ? 0 : [0.9, 1.9, 2.8, 3.7, 4.7].filter(function (x) { return n.fiber > x; }).length;
    var pro = n.protein == null ? 0 : [1.6, 3.2, 4.8, 6.4, 8].filter(function (x) { return n.protein > x; }).length;
    var fv = 0;
    (items || []).forEach(function (r) { if (r.pct && (r.flags || []).indexOf('whole') >= 0) fv += r.pct; });
    var fvp = fv > 80 ? 5 : fv > 60 ? 2 : fv > 40 ? 1 : 0;
    var s = N >= 11 && fvp < 5 ? N - fib - fvp : N - fib - pro - fvp;
    var g = s <= -1 ? 'A' : s <= 2 ? 'B' : s <= 10 ? 'C' : s <= 18 ? 'D' : 'E';
    return {grade: g, points: s, src: 'calc'};
  }
  function novaEstimate(items, adds) {
    if (!items.length) return null;
    var upf = items.some(function (r) { return (r.flags || []).indexOf('upf') >= 0; }) ||
      adds.some(function (x) { return x.add && ['col', 'flav', 'sweet', 'emul', 'glaz'].indexOf(x.add.cat) >= 0; });
    if (upf) return {group: 4, src: 'calc'};
    var top = items.filter(function (r) { return r.level === 0; });
    if (!adds.length && top.length <= 3 && top.every(function (r) { return r.lvl === 0 && !(r.flags || []).some(function (f) { return f === 'sugar' || f === 'salt' || f === 'palm'; }) && !/масл|олі|oil|мука|борошн|flour/.test(norm(r.raw)); })) return {group: 1, src: 'calc'};
    var culinary = top.every(function (r) { return (r.flags || []).some(function (f) { return f === 'sugar' || f === 'salt'; }) || /масл|олі|оцет|уксус|oil/.test(norm(r.raw)); });
    return {group: culinary ? 2 : 3, src: 'calc'};
  }

  // ---------- профили ----------
  function ageYears(birth, now) {
    if (!birth) return null;
    var m = /^(\d{4})(?:-(\d{1,2}))?/.exec(birth); if (!m) return null;
    now = now || new Date();
    var months = (now.getFullYear() - +m[1]) * 12 + (now.getMonth() + 1 - (+m[2] || 6));
    return months / 12;
  }
  var ALLERGENS = {
    milk: ['Молоко', 'Молоко', ['en:milk']], egg: ['Яйца', 'Яйця', ['en:eggs']], nut: ['Орехи', 'Горіхи', ['en:nuts']],
    peanut: ['Арахис', 'Арахіс', ['en:peanuts']], soy: ['Соя', 'Соя', ['en:soybeans']], fish: ['Рыба', 'Риба', ['en:fish']],
    shell: ['Ракообразные', 'Ракоподібні', ['en:crustaceans']], mollusc: ['Моллюски', 'Молюски', ['en:molluscs']],
    sesame: ['Кунжут', 'Кунжут', ['en:sesame-seeds']], mustard: ['Горчица', 'Гірчиця', ['en:mustard']], celery: ['Сельдерей', 'Селера', ['en:celery']],
    lupin: ['Люпин', 'Люпин', ['en:lupin']], sulf: ['Сульфиты', 'Сульфіти', ['en:sulphur-dioxide-and-sulphites']]
  };
  // Возвращает [{lvl:'warn'|'note', text}]
  function warningsFor(profile, p, an, lang) {
    var W = [], n = p.nutr || {}, f = an.flags, cond = profile.cond || {}, age = ageYears(profile.birth);
    function warn(t) { W.push({lvl: 'warn', text: t}); }
    function note(t) { W.push({lvl: 'note', text: t}); }
    function names(arr) { var s = {}; (arr || []).forEach(function (r) { s[r.name] = 1; }); return Object.keys(s).slice(0, 4).join(', '); }
    var tags = (p.allergens || []).concat([]), traces = p.traces || [];
    var isFood = !p.kind || p.kind === 'food';
    if (!isFood) return W;
    // Сахарный диабет
    if (cond.diabetes) {
      var sugarTop = an.items.filter(function (r) { return r.level === 0 && r.pos < 3 && (r.flags || []).indexOf('sugar') >= 0; });
      if (n.sugars != null && n.sugars >= 10) warn(L(lang, 'При диабете лучше не употреблять: много сахара, ' + fmt(n.sugars) + ' г на 100 г. Резко поднимает сахар крови.', 'При діабеті краще не вживати: багато цукру, ' + fmt(n.sugars) + ' г на 100 г. Різко підвищує цукор крові.'));
      else if (sugarTop.length) warn(L(lang, 'При диабете осторожно: сахар среди первых ингредиентов (' + names(sugarTop) + ').', 'При діабеті обережно: цукор серед перших інгредієнтів (' + names(sugarTop) + ').'));
      else if (n.sugars != null && n.sugars >= 5) note(L(lang, 'При диабете: сахаров ' + fmt(n.sugars) + ' г на 100 г, учитывайте порцию.', 'При діабеті: цукрів ' + fmt(n.sugars) + ' г на 100 г, враховуйте порцію.'));
      else if (f.sugar) note(L(lang, 'При диабете: есть добавленный сахар (' + names(f.sugar) + ').', 'При діабеті: є доданий цукор (' + names(f.sugar) + ').'));
      if (n.carbs != null && n.carbs >= 60 && !(n.fiber >= 6)) note(L(lang, 'При диабете: много углеводов (' + fmt(n.carbs) + ' г) и мало клетчатки.', 'При діабеті: багато вуглеводів (' + fmt(n.carbs) + ' г) і мало клітковини.'));
      if (an.additives.some(function (x) { return x.code === 'E965'; })) note(L(lang, 'Мальтит (E965) тоже немного поднимает сахар крови.', 'Мальтит (E965) теж трохи підвищує цукор крові.'));
    }
    // Давление
    if (cond.pressure) {
      if (n.salt != null && n.salt > 1.5) warn(L(lang, 'При повышенном давлении лучше не употреблять: много соли, ' + fmt(n.salt) + ' г на 100 г (норма на весь день до 5 г).', 'При підвищеному тиску краще не вживати: багато солі, ' + fmt(n.salt) + ' г на 100 г (норма на весь день до 5 г).'));
      else if (n.salt != null && n.salt > 0.6) note(L(lang, 'При давлении: соли ' + fmt(n.salt) + ' г на 100 г, ешьте понемногу.', 'При тиску: солі ' + fmt(n.salt) + ' г на 100 г, їжте потроху.'));
      var na = an.additives.filter(function (x) { return x.add && x.add.flags.indexOf('na') >= 0; });
      if (na.length && !(n.salt > 1.5)) note(L(lang, 'При давлении: добавки с натрием (' + na.map(function (x) { return x.code; }).join(', ') + ').', 'При тиску: добавки з натрієм (' + na.map(function (x) { return x.code; }).join(', ') + ').'));
      if (f.liquorice) warn(L(lang, 'При давлении лучше избегать солодки (лакрицы): она повышает давление.', 'При тиску краще уникати солодки (лакриці): вона підвищує тиск.'));
      if (f.caff) note(L(lang, 'При давлении: содержит кофеин.', 'При тиску: містить кофеїн.'));
    }
    // Лактоза
    if (cond.lactose) {
      if (f.nolactose) note(L(lang, 'Указано «без лактозы».', 'Вказано «без лактози».'));
      else if (f.milk || tags.indexOf('en:milk') >= 0) warn(L(lang, 'При непереносимости лактозы лучше не употреблять: есть молочные ингредиенты (' + (names(f.milk) || L(lang, 'молоко', 'молоко')) + ').', 'При непереносимості лактози краще не вживати: є молочні інгредієнти (' + (names(f.milk) || 'молоко') + ').'));
      else if (traces.indexOf('en:milk') >= 0 || an.traceFlags.milk) note(L(lang, 'Возможны следы молока.', 'Можливі сліди молока.'));
    }
    // Глютен
    if (cond.gluten) {
      if (f.gluten || tags.indexOf('en:gluten') >= 0) warn(L(lang, 'При целиакии и непереносимости глютена нельзя: ' + (names(f.gluten) || 'глютен') + '.', 'При целіакії та непереносимості глютену не можна: ' + (names(f.gluten) || 'глютен') + '.'));
      else if (f.oat) note(L(lang, 'Овёс без пометки «без глютена» может быть загрязнён пшеницей.', 'Овес без позначки «без глютену» може бути забруднений пшеницею.'));
      else if (traces.indexOf('en:gluten') >= 0 || an.traceFlags.gluten) note(L(lang, 'Возможны следы глютена.', 'Можливі сліди глютену.'));
    }
    // Аллергии
    (profile.allergies || []).forEach(function (a) {
      var A = ALLERGENS[a]; if (!A) return;
      var nm = L(lang, A[0], A[1]);
      var hit = (f[a] && f[a].length) || A[2].some(function (t) { return tags.indexOf(t) >= 0; });
      if (a === 'nut' && f.peanut && !f.nut) hit = false;
      if (hit) warn(L(lang, 'Аллергия: ' + nm + ' — нельзя. Найдено: ' + (names(f[a]) || L(lang, 'указано производителем', 'вказано виробником')) + '.', 'Алергія: ' + nm + ' — не можна. Знайдено: ' + (names(f[a]) || 'вказано виробником') + '.'));
      else if (A[2].some(function (t) { return traces.indexOf(t) >= 0; }) || an.traceFlags[a]) note(L(lang, 'Аллергия: возможны следы — ' + nm + '.', 'Алергія: можливі сліди — ' + nm + '.'));
    });
    // Дети до 3 лет (по дате рождения)
    if (age != null && age < 3) {
      if (age < 1 && f.honey) warn(L(lang, 'До 1 года мёд нельзя (риск детского ботулизма).', 'До 1 року мед не можна (ризик дитячого ботулізму).'));
      if (f.alc) warn(L(lang, 'Ребёнку нельзя: содержит алкоголь.', 'Дитині не можна: містить алкоголь.'));
      if (f.caff) warn(L(lang, 'Ребёнку нельзя: кофеин.', 'Дитині не можна: кофеїн.'));
      if (f.sweet || an.additives.some(function (x) { return x.add && x.add.flags.indexOf('sweet') >= 0; })) warn(L(lang, 'Детям до 3 лет подсластители не рекомендуют.', 'Дітям до 3 років підсолоджувачі не рекомендують.'));
      var kids = an.additives.filter(function (x) { return x.add && x.add.flags.indexOf('kids') >= 0; });
      if (kids.length) warn(L(lang, 'Ребёнку лучше избегать: красители/консерванты ' + kids.map(function (x) { return x.code; }).join(', ') + ' могут влиять на активность и внимание.', 'Дитині краще уникати: барвники/консерванти ' + kids.map(function (x) { return x.code; }).join(', ') + ' можуть впливати на активність і увагу.'));
      if (f.sugar && !(f.sugar.every(function (r) { return /лактоз|lactose/i.test(r.raw || r.name); }))) warn(L(lang, 'До 3 лет лучше без добавленного сахара (' + names(f.sugar) + ').', 'До 3 років краще без доданого цукру (' + names(f.sugar) + ').'));
      if (n.salt != null && n.salt > 0.3) warn(L(lang, 'Для ребёнка до 3 лет много соли: ' + fmt(n.salt) + ' г на 100 г (норма до 2 г в день).', 'Для дитини до 3 років багато солі: ' + fmt(n.salt) + ' г на 100 г (норма до 2 г на день).'));
      if (an.additives.some(function (x) { return /^E62\d$/.test(x.code); })) note(L(lang, 'Для малышей лучше без усилителей вкуса.', 'Для малюків краще без підсилювачів смаку.'));
      if ((f.nut || f.peanut) && !(f.nut || []).concat(f.peanut || []).every(function (r) { return /паст|масл|олі|butter|paste/i.test(r.raw || ''); })) note(L(lang, 'Целые орехи до 4–5 лет опасны удушьем.', 'Цілі горіхи до 4–5 років небезпечні задушенням.'));
      if (an.additives.some(function (x) { return x.code === 'E425'; })) warn(L(lang, 'Мини-желе с конжаком опасно удушьем.', 'Міні-желе з конжаком небезпечне задушенням.'));
    } else if (age != null && age < 16) {
      if (f.caff && (f.caff.some(function (r) { return /таурин|гуаран|taurin|guaran/i.test(r.raw || ''); }))) warn(L(lang, 'Энергетики детям и подросткам нельзя.', 'Енергетики дітям і підліткам не можна.'));
      if (f.alc) warn(L(lang, 'Детям нельзя: алкоголь.', 'Дітям не можна: алкоголь.'));
    }
    if (an.additives.some(function (x) { return x.add && x.add.flags.indexOf('pku') >= 0; }) && cond.pku) warn(L(lang, 'При фенилкетонурии нельзя: содержит фенилаланин (аспартам).', 'При фенілкетонурії не можна: містить фенілаланін (аспартам).'));
    if (f.sulf || an.additives.some(function (x) { return x.add && x.add.flags.indexOf('sulf') >= 0; })) {
      if (cond.asthma) warn(L(lang, 'При астме осторожно: есть сульфиты.', 'При астмі обережно: є сульфіти.'));
    }
    return W;
  }
  function fmt(v) { return (Math.round(v * 10) / 10).toString().replace('.', ','); }

  // ---------- калории ----------
  var ACT = {1: 1.2, 2: 1.375, 3: 1.55, 4: 1.725};
  function kcalNorm(profile, now) {
    if (profile.kcalTarget) return {kcal: +profile.kcalTarget, src: 'manual'};
    var age = ageYears(profile.birth, now);
    if (age == null) return null;
    var male = profile.sex === 'm';
    if (age < 1) return {kcal: 700, src: 'age'};
    if (age < 4) return {kcal: 1000, src: 'age'};
    if (age < 7) return {kcal: 1400, src: 'age'};
    if (age < 11) return {kcal: 1800, src: 'age'};
    if (age < 15) return {kcal: male ? 2300 : 2100, src: 'age'};
    if (age < 18) return {kcal: male ? 2700 : 2200, src: 'age'};
    if (!profile.weight || !profile.height) return {kcal: male ? 2500 : 2000, src: 'default'};
    var bmr = 10 * profile.weight + 6.25 * profile.height - 5 * age + (male ? 5 : -161);
    return {kcal: Math.round(bmr * (ACT[profile.activity || 2] || 1.375) / 10) * 10, src: 'formula'};
  }
  function portion(n, grams) {
    var k = (+grams || 0) / 100, o = {};
    ['kcal', 'protein', 'fat', 'carbs', 'sugars', 'salt'].forEach(function (x) { o[x] = n && n[x] != null ? Math.round(n[x] * k * 10) / 10 : null; });
    return o;
  }

  // ---------- распознанный текст таблицы → БЖУ ----------
  function parseNutritionText(t) {
    t = norm(t).replace(/,/g, '.');
    var out = {};
    function grab(re, key) { var m = re.exec(t); if (m) out[key] = parseFloat(m[1]); }
    grab(/(?:насыщенн|насичен|saturat)[^\d]{0,40}?(\d+(?:\.\d+)?)/, 'sat');
    grab(/(?:белк|білк|белок|білок|protein)[^\d]{0,25}?(\d+(?:\.\d+)?)/, 'protein');
    grab(/(?:в т\.?\s?ч\.?\s*)?(?:сахар|цукр|sugars)[^\d]{0,25}?(\d+(?:\.\d+)?)/, 'sugars');
    grab(/(?:углевод|вуглевод|carbohydrate)[^\d]{0,25}?(\d+(?:\.\d+)?)/, 'carbs');
    grab(/(?:клетчат|клітковин|волокн|fibre|fiber)[^\d]{0,25}?(\d+(?:\.\d+)?)/, 'fiber');
    grab(/(?:соль|сіль|salt)[^\d]{0,25}?(\d+(?:\.\d+)?)/, 'salt');
    var mf = /(?:^|[^а-яіїєa-z])(?:жиры|жир|жири|fat)(?![а-я]*\s*насыщ)[^\d]{0,20}?(\d+(?:\.\d+)?)/.exec(t); if (mf) out.fat = parseFloat(mf[1]);
    var mk = /(\d+(?:\.\d+)?)\s*(?:ккал|kcal)/.exec(t) || /(?:ккал|kcal)[^\d]{0,10}(\d+(?:\.\d+)?)/.exec(t);
    if (mk) out.kcal = parseFloat(mk[1]);
    else { var mj = /(\d+(?:\.\d+)?)\s*(?:кдж|kj)/.exec(t); if (mj) out.kcal = Math.round(parseFloat(mj[1]) / 4.184); }
    if (out.salt == null) { var ms = /(?:натри|натрі|sodium)[^\d]{0,20}(\d+(?:\.\d+)?)/.exec(t); if (ms) out.salt = Math.round(parseFloat(ms[1]) * 2.5 * 100) / 100; }
    return out;
  }


  // ---------- разделы каталога ----------
  // [ключ, вид товара, значок, ru, uk, начала слов в названии/категориях (ru, uk, en)]
  var CATS = [
    ['dairy', 'food', '🥛', 'Молочное', 'Молочне', ['молок', 'молоч', 'кефир', 'кефір', 'йогурт', 'сметан', 'творог', 'сыр', 'сир ', 'сирок', 'ряжанк', 'ряженк', 'вершк', 'сливк', 'масло сливоч', 'масло вершков', 'dairies', 'dairy', 'milk', 'cheese', 'yogurt']],
    ['meat', 'food', '🥩', 'Мясо и рыба', 'М\'ясо і риба', ['мяс', 'м\'яс', 'колбас', 'ковбас', 'сосиск', 'сардельк', 'ветчин', 'шинк', 'бекон', 'сало', 'фарш', 'куриц', 'курк', 'індич', 'индей', 'свинин', 'яловичин', 'говядин', 'рыб', 'риб', 'лосос', 'оселед', 'сельд', 'тунец', 'тунець', 'кревет', 'яйц', 'яйця', 'meat', 'fish', 'sausage', 'eggs', 'seafood']],
    ['bread', 'food', '🍞', 'Хлеб и выпечка', 'Хліб і випічка', ['хлеб', 'хліб', 'батон', 'булк', 'багет', 'лаваш', 'хлебц', 'хлібц', 'тост', 'круасан', 'круассан', 'bread', 'bakery', 'pastr']],
    ['grain', 'food', '🌾', 'Крупы, макароны, мука', 'Крупи, макарони, борошно', ['круп', 'рис', 'гречк', 'гречан', 'пшен', 'булгур', 'кускус', 'овсян', 'вівсян', 'пластівц', 'хлопья', 'мюсли', 'мюслі', 'макарон', 'спагет', 'вермишел', 'вермішел', 'локшин', 'лапш', 'мука', 'борошн', 'cereal', 'pasta', 'flour', 'rice', 'oat', 'breakfast']],
    ['veg', 'food', '🥦', 'Овощи, фрукты, орехи', 'Овочі, фрукти, горіхи', ['овощ', 'овоч', 'фрукт', 'ягод', 'яблук', 'яблок', 'банан', 'картоф', 'картопл', 'морков', 'морква', 'капуст', 'помидор', 'помідор', 'огур', 'огірк', 'грибы', 'гриби', 'орех', 'горіх', 'сухофрукт', 'изюм', 'родзинк', 'vegetable', 'fruit', 'nuts', 'legume']],
    ['sweet', 'food', '🍫', 'Сладкое и снеки', 'Солодке і снеки', ['шоколад', 'конфет', 'цукерк', 'печень', 'печив', 'вафл', 'торт', 'пирож', 'тістеч', 'мороже', 'морозив', 'мармелад', 'зефир', 'зефір', 'халв', 'пряник', 'пряник', 'чипс', 'сухарик', 'снек', 'попкорн', 'батончик', 'варенье', 'варення', 'джем', 'мед', 'snack', 'sweet', 'chocolate', 'biscuit', 'candy', 'confection', 'chips']],
    ['drink', 'food', '🥤', 'Напитки', 'Напої', ['напит', 'напій', 'напої', 'сок', 'сік', 'нектар', 'вода', 'лимонад', 'кола', 'чай', 'кава', 'кофе', 'какао', 'компот', 'квас', 'пиво', 'вино', 'энергет', 'енергет', 'beverage', 'drink', 'juice', 'water', 'tea', 'coffee', 'soda']],
    ['sauce', 'food', '🧂', 'Соусы, масло, специи', 'Соуси, олія, спеції', ['соус', 'кетчуп', 'майонез', 'горчиц', 'гірчиц', 'олія', 'масло подсол', 'масло олив', 'оливков', 'специ', 'спеці', 'приправ', 'сіль', 'соль', 'цукор', 'сахар', 'уксус', 'оцет', 'дрожж', 'дріжд', 'разрыхл', 'розпуш', 'sauce', 'condiment', 'oil', 'spice', 'salt', 'sugar', 'vinegar']],
    ['canned', 'food', '🥫', 'Консервы и готовое', 'Консерви і готове', ['консерв', 'тушенк', 'тушонк', 'паштет', 'горош', 'кукуруз', 'фасол', 'икра', 'ікра', 'пельмен', 'вареник', 'заморож', 'полуфабр', 'напівфабр', 'canned', 'frozen', 'meal', 'ready']],
    ['baby', 'food', '🍼', 'Детское питание', 'Дитяче харчування', ['детск', 'дитяч', 'пюре для', 'смесь', 'суміш', 'baby', 'infant']],
    ['food_other', 'food', '🍽', 'Другая еда', 'Інша їжа', []],
    ['beauty', 'beauty', '🧴', 'Косметика и гигиена', 'Косметика і гігієна', ['шампун', 'гель для душ', 'мыло', 'мило', 'крем', 'зубн', 'дезодор', 'лосьон', 'бальзам', 'маска', 'прокладк', 'подгуз', 'підгуз', 'бритв', 'туалетн', 'салфет', 'серветк', 'cosmetic', 'shampoo', 'soap', 'toothpaste', 'hygiene']],
    ['chem', 'home', '🧽', 'Бытовая химия', 'Побутова хімія', ['порош', 'прання', 'стирк', 'мийн', 'моющ', 'для посуд', 'чистящ', 'чистяч', 'засіб', 'средство', 'отбел', 'відбіл', 'кондиціонер для', 'кондиционер для', 'ополаск', 'капсул', 'таблетки для', 'освежит', 'освіжув', 'дезинф', 'антисепт', 'detergent', 'cleaner', 'cleaning', 'dishwash', 'laundry', 'bleach']],
    ['things', 'home', '🏠', 'Бытовые вещи', 'Побутові речі', []]
  ];
  var CATMAP = {}; CATS.forEach(function (c) { CATMAP[c[0]] = {key: c[0], kind: c[1], icon: c[2], ru: c[3], uk: c[4], keys: c[5]}; });
  function guessCategory(p) {
    var kind = p.kind || 'food';
    if (kind === 'beauty') return 'beauty';
    var text = ' ' + norm([p.name, p.categories, p.generic].filter(Boolean).join(' ')) + ' ';
    function hits(c) { return c[5].some(function (k) { var i = text.indexOf(k); return i >= 0 && /[^a-zа-яіїєґ']/.test(text[i - 1] || ' '); }); }
    if (kind === 'home') return CATS.filter(function (c) { return c[0] === 'chem'; }).some(hits) ? 'chem' : 'things';
    if (hits(CATS[11])) return 'beauty';
    if (hits(CATS[12])) return 'chem';
    // сначала по категориям базы (английские метки), потом по названию
    var cat = ' ' + norm(p.categories || '') + ' ';
    for (var i = 0; i < 10; i++) if (cat.length > 2 && CATS[i][5].some(function (k) { return /^[a-z]/.test(k) && cat.indexOf(k) >= 0; })) return CATS[i][0];
    // по названию: раздел, чьё слово стоит раньше («Чипси картопляні» → снеки, «Шоколад молочний» → сладкое)
    var best = 'food_other', bi = 1e9;
    for (var j = 0; j < 10; j++) CATS[j][5].forEach(function (k) { var i = text.indexOf(k); if (i >= 0 && i < bi && /[^a-zа-яіїєґ']/.test(text[i - 1] || ' ')) { bi = i; best = CATS[j][0]; } });
    return best;
  }
  function categoryOf(p) { return p.cat && CATMAP[p.cat] ? p.cat : guessCategory(p); }

  // ---------- рецепты: что есть дома ↔ ингредиенты ----------
  var STOPW = {'для': 1, 'або': 1, 'или': 1, 'без': 1, 'під': 1, 'под': 1, 'та': 1, 'и': 1, 'і': 1, 'з': 1, 'с': 1, 'в': 1, 'у': 1, 'на': 1};
  function stems(text) {
    return norm(text).replace(/[^a-zа-яіїєґ' ]+/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 3 && !STOPW[w]; })
      .map(function (w) { return w.slice(0, Math.max(3, Math.min(4, w.length - 1))); });
  }
  var STAPLE = /^(соль|сіль|вода|специ|спеці|зелень|лаврови|лавровий|сахар|цукор|ванил|ваніл|перец черн|перець чорн|корица|кориця|панировоч|паніруваль|разрыхл|розпуш|сода|масло(?! сливоч)|олія|масло для|уксус|оцет)/;
  function isStaple(line) { return STAPLE.test(norm(line).trim()); }
  function hasStem(line, st) {
    var t = ' ' + norm(line) + ' ', i = -1;
    while ((i = t.indexOf(st, i + 1)) >= 0) if (/[^a-zа-яіїєґ']/.test(t[i - 1])) return true;
    return false;
  }
  // lines: массив строк (или пар [ru, uk]); have: массив названий продуктов
  function matchRecipe(lines, have) {
    var hs = have.map(stems).filter(function (x) { return x.length; }), res = {have: [], miss: [], staple: []};
    lines.forEach(function (l, i) {
      var txt = Array.isArray(l) ? l.join(' | ') : l;
      if (hs.some(function (st) { return st.some(function (x) { return hasStem(txt, x); }); })) res.have.push(i);
      else if (isStaple(Array.isArray(l) ? l[0] : l)) res.staple.push(i);
      else res.miss.push(i);
    });
    return res;
  }
  function ingrName(line) { return String(line).split(/\s+[—–-]\s+|:\s/)[0].trim(); }

  // ---------- Open Food / Beauty / Products Facts → наш формат ----------
  function decodeEnt(t) {
    return String(t == null ? '' : t).replace(/&(?:quot|#34);/g, '"').replace(/&(?:apos|#39);/g, '\'').replace(/&laquo;/g, '«').replace(/&raquo;/g, '»')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&');
  }
  function fromOFF(prod, kind, lang) {
    var nm = prod.nutriments || {};
    function num(x) { return x == null || x === '' ? null : +x; }
    var kcal = num(nm['energy-kcal_100g']);
    if (kcal == null && nm['energy_100g'] != null) kcal = Math.round(nm['energy_100g'] / 4.184);
    var name = prod['product_name_' + (lang === 'uk' ? 'uk' : 'ru')] || prod.product_name_uk || prod.product_name_ru || prod.product_name || prod.generic_name || '';
    var ingr = prod['ingredients_text_' + (lang === 'uk' ? 'uk' : 'ru')] || prod.ingredients_text_uk || prod.ingredients_text_ru || prod.ingredients_text || prod.ingredients_text_en || '';
    return {
      code: prod.code, kind: kind, src: kind === 'food' ? 'off' : kind === 'beauty' ? 'obf' : 'opf', name: decodeEnt(name), brand: decodeEnt(prod.brands), quantity: decodeEnt(prod.quantity),
      image: prod.image_front_small_url || prod.image_front_url || prod.image_url || '', ingredients: decodeEnt(ingr),
      nutr: {kcal: kcal, fat: num(nm.fat_100g), sat: num(nm['saturated-fat_100g']), carbs: num(nm.carbohydrates_100g), sugars: num(nm.sugars_100g),
        fiber: num(nm.fiber_100g), protein: num(nm.proteins_100g), salt: num(nm.salt_100g)},
      nutriscore: /^[a-e]$/i.test(prod.nutriscore_grade || '') ? prod.nutriscore_grade.toUpperCase() : null,
      nova: prod.nova_group ? +prod.nova_group : null, allergens: prod.allergens_tags || [], traces: prod.traces_tags || [],
      additives: (prod.additives_tags || []).map(function (t) { return t.replace(/^en:/, ''); }),
      categories: prod.categories || '', countries: prod.countries || '', stores: prod.stores || '', fetched: Date.now()
    };
  }

  var api = {norm: norm, eanValid: eanValid, gs1Country: gs1Country, findE: findE, splitIngredients: splitIngredients, matchIngredient: matchIngredient,
    analyze: analyze, nutrLevels: nutrLevels, nutriScore: nutriScore, novaEstimate: novaEstimate, warningsFor: warningsFor, ageYears: ageYears,
    ALLERGENS: ALLERGENS, kcalNorm: kcalNorm, portion: portion, parseNutritionText: parseNutritionText, fromOFF: fromOFF, decodeEnt: decodeEnt, CATS: CATS, CATMAP: CATMAP, guessCategory: guessCategory, categoryOf: categoryOf, stems: stems, matchRecipe: matchRecipe, isStaple: isStaple, ingrName: ingrName, fmt: fmt};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EDA = api;
})(this);
