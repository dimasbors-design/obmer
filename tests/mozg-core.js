// Проверки «Мегамозга» без браузера: разбор файлов, слова и паузы для показа по слову, таблицы, карточки, серия дней, курс счёта.
// Запуск: node tests/mozg-core.js
const path = require('path');
const DIR = path.join(__dirname, '..', 'site', 'mozg');
const MZ = require(path.join(DIR, 'core.js'));
global.MZ = MZ;
const MZL = require(path.join(DIR, 'lessons.js'));
const MZT = require(path.join(DIR, 'texts.js'));
const fflate = require(path.join(DIR, 'vendor', 'fflate.js'));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' → получили ' + JSON.stringify(a) + ', ждали ' + JSON.stringify(b)));
const enc = s => new TextEncoder().encode(s);

// кодировки
const cp1251 = Buffer.from([0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2, 0x2C, 0x20, 0xEC, 0xE8, 0xF0]); // «Привет, мир» в windows-1251
eq(MZ.decodeBytes(new Uint8Array(cp1251)), 'Привет, мир', 'TXT в windows-1251');
eq(MZ.decodeBytes(enc('\uFEFFПривіт')), 'Привіт', 'UTF-8 с BOM');
eq(MZ.decodeBytes(new Uint8Array([0xFF, 0xFE, 0x1F, 0x04, 0x40, 0x04])), 'Пр', 'UTF-16 с BOM');

// TXT, перенесённый по ширине, склеивается в абзацы
const wrapped = 'Первая строка абзаца довольно длинная, чтобы быть похожей на книгу\nпродолжение того же абзаца, тоже длинная строка книги для проверки\nи ещё одна строка этого же абзаца, тоже длиной около шестидесяти\n\nВторой абзац начинается здесь, строка тоже длинная для похожести\nи заканчивается тут, а дальше пустая строка и третий абзац пойдёт\n\nТретий абзац короткий, но строка тоже длинная, чтобы всё совпало';
eq(MZ.cleanText(wrapped).split('\n').length, 3, 'перенесённый по ширине TXT → 3 абзаца');
eq(MZ.cleanText('Раз.\nДва.\n\n\nТри.').split('\n'), ['Раз.', 'Два.', 'Три.'], 'обычные абзацы по строкам');
eq(MZ.cleanText('пере-\u00ADнос  и\tпробелы'), 'пере-нос и пробелы', 'мягкий перенос и пробелы');

// разметка
eq(MZ.markupToText('<html><head><title>x</title><style>p{}</style></head><body><h1>Глава 1</h1><p>Он сказал: &laquo;Да&raquo; &amp; ушёл&#33;</p><p>Второй<br/>абзац</p></body></html>'), 'Глава 1\nОн сказал: «Да» & ушёл!\nВторой\nабзац', 'HTML → текст');
const fb2 = '<?xml version="1.0" encoding="utf-8"?><FictionBook><description><title-info><book-title>Сказка</book-title></title-info></description><body><title><p>Глава</p></title><section><p>Жил-был кот.</p><empty-line/><p>Конец.</p></section></body><binary id="x">AAAA</binary></FictionBook>';
eq(MZ.fb2Title(fb2), 'Сказка', 'FB2: название');
eq(MZ.fb2ToText(fb2), 'Глава\nЖил-был кот.\nКонец.', 'FB2: текст без описания и картинок');
eq(MZ.xmlEncoding(enc('<?xml version="1.0" encoding="windows-1251"?>')), 'windows-1251', 'FB2: кодировка из заголовка');

// DOCX и EPUB из настоящих zip
const docx = fflate.unzipSync(fflate.zipSync({'word/document.xml': enc('<w:document><w:body><w:p><w:r><w:t>Перший</w:t></w:r><w:r><w:t xml:space="preserve"> абзац</w:t></w:r></w:p><w:p><w:r><w:t>Другий</w:t></w:r><w:r><w:tab/><w:t>тут</w:t></w:r></w:p></w:body></w:document>')}));
eq(MZ.docxToText(docx), 'Перший абзац\nДругий тут', 'DOCX → текст');
const epub = fflate.unzipSync(fflate.zipSync({
  'mimetype': enc('application/epub+zip'),
  'META-INF/container.xml': enc('<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'),
  'OEBPS/content.opf': enc('<package><metadata><dc:title>Книга EPUB</dc:title></metadata><manifest><item id="c2" href="text/ch%202.xhtml"/><item id="c1" href="text/ch1.xhtml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>'),
  'OEBPS/text/ch1.xhtml': enc('<html><head><title>t</title></head><body><p>Первая глава.</p></body></html>'),
  'OEBPS/text/ch 2.xhtml': enc('<html><body><p>Вторая глава.</p></body></html>')
}));
const ep = MZ.epubToText(epub);
eq(ep.title, 'Книга EPUB', 'EPUB: название');
eq(ep.text, 'Первая глава.\nВторая глава.', 'EPUB: главы по порядку spine, путь с пробелом');

// строки PDF → абзацы
eq(MZ.pdfLinesToText([{t: 'Длинная строка текста из книги, которая продолжается на следующей сле-'}, {t: 'дующей строке, тоже длинной, как обычно бывает в книгах и журналах,'}, {t: 'и заканчивается здесь точкой.'}, {t: 'Новый абзац.'}, {t: ''}, {t: 'После пустой строки.'}]),
  'Длинная строка текста из книги, которая продолжается на следующей следующей строке, тоже длинной, как обычно бывает в книгах и журналах, и заканчивается здесь точкой.\nНовый абзац.\nПосле пустой строки.', 'PDF: перенос слова склеен, абзацы по концу предложения');

// слова, точка фиксации, паузы
const bk = MZ.tokenize('Раз два, три.\nЧетыре пять шесть семь.');
eq(bk.words.length, 7, 'слов в книге');
eq(bk.paraStart, [0, 3], 'начала абзацев');
ok(MZ.isParaEnd(bk, 2) && !MZ.isParaEnd(bk, 1) && MZ.isParaEnd(bk, 6), 'конец абзаца');
eq(MZ.paraOf(bk, 5), 1, 'номер абзаца слова');
eq([MZ.orp('а'), MZ.orp('кот'), MZ.orp('«привет»'), MZ.orp('замечательно')], [0, 1, 3, 3], 'точка фиксации (у «привет» третья буква, после кавычки)');
ok(MZ.wordFactor('три.', false) > MZ.wordFactor('два,', false) && MZ.wordFactor('два,', false) > MZ.wordFactor('раз', false), 'точка дольше запятой, запятая дольше слова');
ok(MZ.wordFactor('семь.', true) > MZ.wordFactor('семь.', false), 'конец абзаца дольше');
eq(MZ.chunk(bk, 1, 3), ['два,', 'три.'], 'группа слов не перескакивает через точку');
eq(MZ.chunk(bk, 3, 2), ['Четыре', 'пять'], 'группа из 2 слов');
eq(MZ.chunkDelay(bk, 0, ['Раз'], 300), 200, '300 слов/мин → 200 мс на короткое слово');
{
  const b2 = MZ.tokenize(MZT.TESTS[0].text.ru);
  for (const n of [1, 3]) { const k = MZ.avgFactor(b2, n); let t = 0, i = 0; while (i < b2.words.length) { const ws = MZ.chunk(b2, i, n); t += MZ.chunkDelay(b2, i, ws, 400) / k; i += ws.length; } const real = b2.words.length / t * 60000; ok(Math.abs(real - 400) < 8, 'выставлено 400 слов/мин по ' + n + ' → на деле ' + Math.round(real)); }
}
ok(MZ.rampWpm(400, 0) < 400 && MZ.rampWpm(400, 10) === 400, 'разгон на первых словах');
eq(MZ.sentenceStart(bk, 5), 3, 'назад: начало предложения');
eq(MZ.sentenceStart(bk, 2), 0, 'назад: начало книги');

// таблицы
const r = MZ.rng(5);
const sc = MZ.schulte(5, r);
eq(sc.map(c => c.v).sort((a, b) => a - b), Array.from({length: 25}, (_, i) => i + 1), 'Шульте 5×5: все числа 1–25');
const g = MZ.gorbov(r);
eq([g.length, g.filter(c => c.c === 0).length, g.filter(c => c.c === 1).length], [49, 25, 24], 'Горбов: 25 чёрных и 24 красных');
eq(MZ.gorbovOrder(false).slice(0, 4), [{v: 1, c: 0}, {v: 1, c: 1}, {v: 2, c: 0}, {v: 2, c: 1}], 'Горбов как в видео: 1ч 1к 2ч 2к');
eq(MZ.gorbovOrder(true).slice(0, 4), [{v: 1, c: 0}, {v: 24, c: 1}, {v: 2, c: 0}, {v: 23, c: 1}], 'Горбов классика: красные с 24 вниз');
eq(MZ.gorbovOrder(true).length, 49, 'Горбов: 49 ходов');

// карточки
const c = {q: 'cat', a: 'кошка', box: 0, due: 0};
MZ.gradeCard(c, true, 100); eq([c.box, c.due], [1, 101], 'знал → завтра');
MZ.gradeCard(c, true, 101); eq([c.box, c.due], [2, 104], 'знал ещё раз → через 3 дня');
MZ.gradeCard(c, false, 104); eq([c.box, c.due], [0, 104], 'не знал → сегодня ещё раз');
eq(MZ.parseCards('cat — кошка\n2 × 7 = 14\nдом: house\nбез ответа').map(x => [x.q, x.a]), [['cat', 'кошка'], ['2 × 7', '14'], ['дом', 'house']], 'карточки из строк');

// серия дней: день засчитывается с 3 дел; сегодняшний незаконченный день серию не рвёт
eq(MZ.streak({10: 3, 11: 5, 12: 1}, 12), 2, 'серия: сегодня ещё не закончено');
eq(MZ.streak({10: 3, 11: 5, 12: 3}, 12), 3, 'серия: сегодня сделано');
eq(MZ.streak({9: 3, 11: 5}, 12), 1, 'серия: пропуск рвёт');

// n-назад: совпадения бывают, но не сплошь
const nb = MZ.nback(200, 2, MZ.rng(9)); const m = nb.filter((v, i) => i >= 2 && v === nb[i - 2]).length;
ok(m > 30 && m < 90, 'n-назад: около 30% совпадений (' + m + ')');
ok(MZ.numEq(' 1 225 ', 1225) && MZ.numEq('1,5', 1.5) && !MZ.numEq('', 0) && !MZ.numEq('12a', 12), 'сравнение ответа');
eq(MZ.fmt(1234567), '1 234 567', 'числа с пробелами');

// курс счёта: каждый урок даёт правильный ответ, и последний шаг разбора его содержит
let bad = 0;
MZL.LESSONS.forEach(l => {
  const rr = MZ.rng(l.id.length * 31 + 7);
  for (let i = 0; i < 300; i++) {
    const t = l.gen(rr), q = typeof t.q === 'string' ? t.q : t.q.ru;
    let v;
    if (l.yn) { v = t.s[t.s.length - 1] === '✓' ? 'y' : 'n'; }
    else if (/\? = (\d+)/.test(q)) v = +q.match(/\? = (\d+)/)[1] - parseInt(q);
    else if (/²/.test(q)) v = Math.pow(parseInt(q), 2);
    else if (/%/.test(q)) { const mm = q.match(/(\d+) % от (\d+)/); v = mm[1] * mm[2] / 100; }
    else v = Function('return ' + q.replace(/×/g, '*').replace(/−/g, '-').replace(/ : /g, '/'))();
    if (v !== t.a) { bad++; if (bad < 5) console.log('  ', l.id, q, t.a, v); }
    if (!l.yn && !String(t.s[t.s.length - 1].ru || t.s[t.s.length - 1]).includes(String(t.a))) { bad++; if (bad < 5) console.log('  шаг', l.id, q, t.s); }
    if (typeof t.a === 'number' && (t.a < 0 || !Number.isInteger(t.a))) { bad++; if (bad < 5) console.log('  дробь', l.id, q, t.a); }
  }
});
ok(bad === 0, 'курс счёта: ' + MZL.LESSONS.length + ' уроков × 300 задач, ответы и разбор верны');
ok(MZL.LESSONS.every(l => l.t.ru && l.t.uk && l.ex.every(x => x.ru && x.uk)), 'курс счёта: всё на двух языках');
eq(new Set(MZL.LESSONS.map(l => l.id)).size, MZL.LESSONS.length, 'курс счёта: id уроков не повторяются');

// тексты
ok(MZT.TESTS.every(t => t.qs.length === 3 && t.qs.every(q => q.o.length === 3 && q.a >= 0 && q.a < 3 && q.q.uk && q.o.every(o => o.uk))), 'замер скорости: по 3 вопроса на двух языках');
ok(MZT.TESTS.every(t => t.text.ru.split('\n').length === t.text.uk.split('\n').length), 'замер скорости: абзацы совпадают в переводе');
eq([MZT.WORDS.ru.split(',').length, MZT.WORDS.uk.split(',').length], [48, 48], 'слова для памяти на двух языках');
ok(MZT.EN.split('|').every(x => x.split(' ').length === 3), 'английские карточки: слово, рус, укр');
const OZ = require(path.join(DIR, 'books.js')).map(b => MZ.tokenize(b.text));
ok(OZ.every(b => b.words.length > 2000) && OZ[0].paraStart.length === OZ[1].paraStart.length, 'книга «Оз»: ' + OZ.map(b => b.words.length).join(' и ') + ' слов, абзацы рус и укр совпадают');
ok(!/[ыэъё]/i.test(require(path.join(DIR, 'books.js'))[1].text) && !/[іїєґ]/i.test(require(path.join(DIR, 'books.js'))[0].text), 'книга «Оз»: языки не перемешаны');
ok(MZT.EYES.every(e => e.t.uk && e.d.uk && e.sec >= 20), 'упражнения для глаз');
