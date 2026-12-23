// «Мегамозг»: логика без экрана. Работает и в браузере (window.MZ), и в node для проверок.
(function (root) {
  'use strict';
  var MZ = {};

  // ---------- текст ----------
  var ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', laquo: '«', raquo: '»', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', shy: '', copy: '©', deg: '°', middot: '·', times: '×', minus: '−'};
  function decodeEntities(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
      if (e[0] === '#') { var n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch (x) { return ''; } }
      var v = ENT[e.toLowerCase()]; return v === undefined ? m : v;
    });
  }
  MZ.decodeEntities = decodeEntities;

  // байты → строка: UTF-8 (с BOM или без), UTF-16 по BOM, иначе windows-1251 (старые русские TXT)
  MZ.decodeBytes = function (u8, hint) {
    if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
    if (u8.length >= 2 && u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8.subarray(2));
    if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return new TextDecoder('utf-8').decode(u8.subarray(3));
    if (hint && !/utf-?8/i.test(hint)) { try { return new TextDecoder(hint).decode(u8); } catch (e) {} }
    try { return new TextDecoder('utf-8', {fatal: true}).decode(u8); } catch (e) {}
    try { return new TextDecoder('windows-1251').decode(u8); } catch (e) { return new TextDecoder('utf-8').decode(u8); }
  };

  // разметка (HTML, XHTML, FB2, DOCX) → текст с абзацами
  MZ.markupToText = function (s) {
    s = s.replace(/<(head|script|style|binary|description)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<w:tab\/>/g, ' ').replace(/<br\s*\/?>|<empty-line\s*\/?>/gi, '\n')
      .replace(/<\/(p|w:p|div|h[1-6]|li|title|subtitle|v|stanza|tr|blockquote|section|epigraph|text-author)>/gi, '\n')
      .replace(/<[^>]*>/g, '');
    return MZ.cleanText(decodeEntities(s));
  };

  // выравнивает пробелы и абзацы; жёстко перенесённый TXT (строки ~60–80 знаков) склеивает в абзацы
  MZ.cleanText = function (s) {
    s = String(s).replace(/\r\n?/g, '\n').replace(/\u00AD/g, '').replace(/[\t\u00A0\u2007\u202F]/g, ' ').replace(/ +/g, ' ').replace(/ *\n */g, '\n');
    var lines = s.split('\n'), blanks = 0, longish = 0, nonEmpty = 0;
    lines.forEach(function (l) { if (!l) blanks++; else { nonEmpty++; if (l.length > 45 && l.length < 90) longish++; } });
    var paras;
    if (blanks > 0 && nonEmpty > 4 && longish / nonEmpty > 0.6 && blanks < nonEmpty / 2) {
      // абзацы разделены пустыми строками, внутри — переносы по ширине
      paras = s.split(/\n{2,}/).map(function (p) { return p.replace(/-\n(?=[a-zа-яёіїєґ])/g, '').replace(/\n/g, ' '); });
    } else paras = s.split(/\n+/);
    return paras.map(function (p) { return p.trim(); }).filter(Boolean).join('\n');
  };

  MZ.fb2ToText = function (xml) {
    var m = xml.match(/<body\b[\s\S]*<\/body>/i);
    return MZ.markupToText(m ? m[0] : xml);
  };
  MZ.fb2Title = function (xml) {
    var m = xml.match(/<book-title>([\s\S]*?)<\/book-title>/i);
    return m ? decodeEntities(m[1].replace(/<[^>]*>/g, '')).trim() : '';
  };
  MZ.xmlEncoding = function (u8) {
    var head = ''; for (var i = 0; i < Math.min(200, u8.length); i++) head += String.fromCharCode(u8[i]);
    var m = head.match(/encoding=["']([\w-]+)["']/i); return m ? m[1] : '';
  };

  // EPUB/DOCX: files = {путь: Uint8Array} (распакованный zip)
  function fileStr(files, p) { var f = files[p]; return f ? MZ.decodeBytes(f) : null; }
  MZ.docxToText = function (files) {
    var x = fileStr(files, 'word/document.xml');
    if (x == null) throw new Error('nodocx');
    return MZ.markupToText(x.replace(/<w:t(?:\s[^>]*)?>/g, '').replace(/<\/w:t>/g, ''));
  };
  function joinPath(base, rel) {
    var parts = (base ? base.split('/') : []).concat(rel.split('/')), out = [];
    parts.forEach(function (p) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); });
    return out.join('/');
  }
  MZ.epubToText = function (files) {
    var cont = fileStr(files, 'META-INF/container.xml'), opfPath;
    if (cont) { var m = cont.match(/full-path=["']([^"']+)["']/); if (m) opfPath = m[1]; }
    if (!opfPath) opfPath = Object.keys(files).filter(function (k) { return /\.opf$/i.test(k); })[0];
    var opf = opfPath && fileStr(files, opfPath);
    if (!opf) throw new Error('noepub');
    var dir = opfPath.indexOf('/') >= 0 ? opfPath.replace(/\/[^\/]*$/, '') : '', man = {};
    (opf.match(/<item\b[^>]*>/gi) || []).forEach(function (it) {
      var id = (it.match(/\bid=["']([^"']+)/) || [])[1], href = (it.match(/\bhref=["']([^"']+)/) || [])[1];
      if (id && href) man[id] = href;
    });
    var title = (opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) || [])[1] || '';
    var out = [];
    (opf.match(/<itemref\b[^>]*>/gi) || []).forEach(function (r) {
      var id = (r.match(/idref=["']([^"']+)/) || [])[1], href = man[id];
      if (!href) return;
      var p = joinPath(dir, decodeURIComponent(href.split('#')[0])), s = fileStr(files, p);
      if (s) { var t = MZ.markupToText(s); if (t) out.push(t); }
    });
    return {title: decodeEntities(title).trim(), text: out.join('\n')};
  };

  // строки PDF (как их даёт pdf.js) → абзацы: перенос слова с дефисом склеиваем, абзац — по концу предложения на короткой строке или большому отступу
  MZ.pdfLinesToText = function (lines) {
    var out = [], cur = '', maxLen = 0;
    lines.forEach(function (l) { if (l.t.length > maxLen) maxLen = l.t.length; });
    lines.forEach(function (l, i) {
      var t = l.t.replace(/\s+/g, ' ').trim();
      if (!t) { if (cur) { out.push(cur); cur = ''; } return; }
      if (!cur) cur = t;
      else if (/[a-zа-яёіїєґ]-$/i.test(cur) && /^[a-zа-яёіїєґ]/.test(t)) cur = cur.slice(0, -1) + t;
      else cur += ' ' + t;
      var next = lines[i + 1];
      var shortEnd = /[.!?…:»"”)]$/.test(t) && t.length < maxLen * 0.8;
      if (!next || l.gap || shortEnd) { out.push(cur); cur = ''; }
    });
    if (cur) out.push(cur);
    return MZ.cleanText(out.join('\n'));
  };

  // книга → слова и начала абзацев
  MZ.tokenize = function (text) {
    var words = [], paraStart = [];
    String(text).split('\n').forEach(function (p) {
      var ws = p.split(/\s+/).filter(Boolean);
      if (!ws.length) return;
      paraStart.push(words.length);
      for (var i = 0; i < ws.length; i++) words.push(ws[i]);
    });
    return {words: words, paraStart: paraStart};
  };
  MZ.isParaEnd = function (bk, i) {
    // конец абзаца: следующее слово начинает новый абзац (двоичный поиск)
    var a = bk.paraStart, lo = 0, hi = a.length - 1, n = i + 1;
    while (lo <= hi) { var m = (lo + hi) >> 1; if (a[m] === n) return true; if (a[m] < n) lo = m + 1; else hi = m - 1; }
    return n >= bk.words.length;
  };
  MZ.paraOf = function (bk, i) {
    var a = bk.paraStart, lo = 0, hi = a.length - 1, r = 0;
    while (lo <= hi) { var m = (lo + hi) >> 1; if (a[m] <= i) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  };

  // «точка фиксации» (буква, на которую смотрит глаз): чуть левее середины слова
  MZ.orp = function (w) {
    var core = w.replace(/^[^\wА-Яа-яЁёІіЇїЄєҐґ]+/, ''), lead = w.length - core.length, n = core.replace(/[^\wА-Яа-яЁёІіЇїЄєҐґ]+$/, '').length;
    var k = n <= 1 ? 0 : n <= 5 ? 1 : n <= 9 ? 2 : n <= 13 ? 3 : 4;
    return Math.min(w.length - 1, lead + k);
  };

  // сколько показывать слово (группу слов): длинные слова и знаки препинания — дольше
  MZ.wordFactor = function (w, paraEnd) {
    var f = 1, n = w.length;
    if (n >= 9) f += 0.3; if (n >= 13) f += 0.4;
    if (/[.!?…]["»”)]*$/.test(w)) f += 1.2; else if (/[,;:—–]["»”)]*$/.test(w) || w === '—' || w === '–') f += 0.5;
    if (paraEnd) f += 1.5;
    return f;
  };
  // группа из n слов, начиная с i; не перескакивает через конец предложения или абзаца
  MZ.chunk = function (bk, i, n) {
    var ws = [];
    for (var k = i; k < bk.words.length && ws.length < n; k++) {
      ws.push(bk.words[k]);
      if (/[.!?…]["»”)]*$/.test(bk.words[k]) || MZ.isParaEnd(bk, k)) break;
    }
    return ws;
  };
  MZ.chunkDelay = function (bk, i, ws, wpm) {
    var base = 60000 / wpm, f = 0, last = i + ws.length - 1;
    ws.forEach(function (w, k) { f += k === ws.length - 1 ? MZ.wordFactor(w, MZ.isParaEnd(bk, last)) : Math.max(1, MZ.wordFactor(w, false) - 0.5); });
    return Math.round(base * f);
  };
  // средняя надбавка за длину слов и знаки: на неё делим, чтобы итоговая скорость равнялась выставленной
  MZ.avgFactor = function (bk, n) {
    var t = 0, i = 0, lim = Math.min(bk.words.length, 3000);
    while (i < lim) { var ws = MZ.chunk(bk, i, n); t += MZ.chunkDelay(bk, i, ws, 60); i += ws.length; }
    return i ? t / 1000 / i : 1;
  };
  // разгон: первые слова после старта идут медленнее
  MZ.rampWpm = function (wpm, shown) { return shown >= 10 ? wpm : Math.round(wpm * (0.55 + 0.045 * shown)); };
  // начало предложения, в котором стоит слово i (для кнопки «назад»)
  MZ.sentenceStart = function (bk, i) {
    for (var k = Math.max(0, i - 1); k > 0; k--) if (/[.!?…]["»”)]*$/.test(bk.words[k - 1]) || MZ.isParaEnd(bk, k - 1)) return k;
    return 0;
  };
  MZ.countWords = function (s) { return String(s).split(/\s+/).filter(Boolean).length; };

  // ---------- случайные числа ----------
  MZ.rng = function (seed) {
    var s = seed >>> 0 || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  };
  MZ.ri = function (r, a, b) { return a + Math.floor(r() * (b - a + 1)); };
  MZ.shuffle = function (a, r) { r = r || Math.random; for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

  // ---------- таблицы Шульте и Горбова ----------
  MZ.schulte = function (n, r) {
    var a = []; for (var i = 1; i <= n * n; i++) a.push({v: i, c: 0});
    return MZ.shuffle(a, r);
  };
  MZ.schulteOrder = function (n) { var o = []; for (var i = 1; i <= n * n; i++) o.push({v: i, c: 0}); return o; };
  // Горбов: 25 чёрных (1–25) и 24 красных (1–24) на поле 7×7. Порядок, как в видео: 1 чёрное, 1 красное, 2 чёрное, 2 красное…
  // classic=true — классика: чёрные по возрастанию, красные по убыванию (1ч, 24к, 2ч, 23к…)
  MZ.gorbov = function (r) {
    var a = [], i; for (i = 1; i <= 25; i++) a.push({v: i, c: 0}); for (i = 1; i <= 24; i++) a.push({v: i, c: 1});
    return MZ.shuffle(a, r);
  };
  MZ.gorbovOrder = function (classic) {
    var o = [];
    for (var i = 1; i <= 25; i++) { o.push({v: i, c: 0}); if (i <= 24) o.push({v: classic ? 25 - i : i, c: 1}); }
    return o;
  };

  // ---------- карточки: интервальное повторение (коробки Лейтнера) ----------
  MZ.BOX_DAYS = [0, 1, 3, 7, 14, 30];
  MZ.dayNum = function (t) { var d = new Date(t); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); };
  MZ.cardDue = function (c, today) { return (c.due || 0) <= today; };
  MZ.gradeCard = function (c, knew, today) {
    c.box = knew ? Math.min(5, (c.box || 0) + 1) : 0;
    c.due = today + (knew ? MZ.BOX_DAYS[c.box] : 0);
    c.seen = (c.seen || 0) + 1; if (knew) c.ok = (c.ok || 0) + 1;
    return c;
  };
  // «вопрос — ответ» по строкам; разделитель: тире, двоеточие, = или табуляция
  MZ.parseCards = function (s) {
    var out = [];
    String(s).split(/\n/).forEach(function (l) {
      var m = l.match(/^\s*(.+?)\s*(?:\t|\s[—–-]\s|\s?=\s?|:\s)\s*(.+?)\s*$/);
      if (m) out.push({q: m[1], a: m[2], box: 0, due: 0});
    });
    return out;
  };

  // ---------- серия дней ----------
  MZ.streak = function (days, today) {
    // days: {номер дня: сколько дел сделано}; день засчитывается с 3 дел. Сегодня ещё можно успеть — не обрывает серию
    var n = 0, d = today;
    if (!((days[d] || 0) >= 3)) d--;
    while ((days[d] || 0) >= 3) { n++; d--; }
    return n;
  };

  // ---------- n-назад ----------
  MZ.nback = function (len, n, r) {
    var a = [];
    for (var i = 0; i < len; i++) {
      if (i >= n && r() < 0.3) a.push(a[i - n]);
      else { var v; do { v = Math.floor(r() * 9); } while (i >= n && v === a[i - n]); a.push(v); }
    }
    return a;
  };

  // ---------- сравнение ответа ----------
  MZ.numEq = function (given, ans) {
    var g = String(given).replace(/\s/g, '').replace(',', '.');
    if (g === '' || isNaN(+g)) return false;
    return Math.abs(+g - ans) < 1e-9;
  };
  // Копия поверх живого профиля: от каждого берём лучшее, поэтому старая копия ничего не отнимает. a — в телефоне, b — из копии
  MZ.mergeProf = function (a, b) {
    function max(x, y) { return Math.max(+x || 0, +y || 0); }
    function add(to, from, both) { Object.keys(from || {}).forEach(function (k) { to[k] = k in to ? (both ? both(to[k], from[k]) : to[k]) : from[k]; }); return to; }
    function list(x, y, n) { var seen = {}; return (x || []).concat(y || []).filter(function (e) { return seen[e.d] ? false : (seen[e.d] = 1); }).sort(function (p, q) { return p.d - q.d; }).slice(-n); }
    var br = b.read || {}, bt = b.att || {}, bm = b.mem || {};
    a.stars = max(a.stars, b.stars);
    add(a.days, b.days, function (x, y) { return add(x, y); });
    add(a.math.done, (b.math || {}).done, function (x, y) { return {stars: max(x.stars, y.stars), best: max(x.best, y.best)}; });
    add(a.att.best, bt.best, function (x, y) { return Math.min(x, y); });
    a.att.flash = max(a.att.flash, bt.flash) || 1; if (a.att.flashBest || bt.flashBest) a.att.flashBest = max(a.att.flashBest, bt.flashBest);
    add(a.read.pos, br.pos); a.read.tests = list(a.read.tests, br.tests, 100); a.read.hist = list(a.read.hist, br.hist, 200);
    ['span', 'corsi', 'words'].forEach(function (k) { a.mem[k] = max(a.mem[k], bm[k]); });
    add(a.mem.nbBest, bm.nbBest, max);
    (bm.decks || []).forEach(function (d) {
      var m = a.mem.decks.filter(function (x) { return x.name === d.name; })[0]; if (!m) { a.mem.decks.push(d); return; }
      d.cards.forEach(function (c) { var i = m.cards.map(function (x) { return x.q; }).indexOf(c.q); if (i < 0) m.cards.push(c); else if ((c.seen || 0) > (m.cards[i].seen || 0)) m.cards[i] = c; });
    });
    return a;
  };
  MZ.fmt = function (n) { // 12345 → «12 345»
    var s = String(n), neg = s[0] === '-'; if (neg) s = s.slice(1);
    var p = s.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (neg ? '−' : '') + p.join(',');
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = MZ; else root.MZ = MZ;
})(this);
