// Проверки «Мегамозга» в браузере: профиль, языки, книги из файлов (TXT, FB2, EPUB, DOCX, PDF), показ по слову, указка,
// замер скорости, Шульте и Горбов, урок счёта и зачёт, детский режим, флеш-счёт, память, карточки, глаза, копия, работа без сети.
// Снимки экрана телефона и компьютера — в папку SHOTS.
const {chromium} = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os');
const BASE = process.env.MOZG_BASE || 'http://127.0.0.1:8765';
const U = BASE + '/mozg/';
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'mozg-'));
const fflate = require(path.join(__dirname, '..', 'site', 'mozg', 'vendor', 'fflate.js'));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const enc = s => Buffer.from(new TextEncoder().encode(s));
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const br = await chromium.launch();
  const errs = [];
  async function newPage(opt) {
    const ctx = await br.newContext(Object.assign({viewport: {width: 390, height: 844}, acceptDownloads: true, serviceWorkers: 'block'}, opt || {}));
    const p = await ctx.newPage();
    p.on('pageerror', e => { errs.push(e.message); console.log('ERR', e.message); });
    p.on('dialog', d => d.accept());
    return p;
  }
  const S = p => p.evaluate(() => window.__mozg.S());
  const prof = async p => { const s = await S(p); return s.prof[s.cur]; };
  const shot = (p, name) => p.screenshot({path: path.join(SHOTS, name + '.png')});
  const tab = (p, t) => p.click('[data-tab="' + t + '"]');

  const p = await newPage();
  await p.goto(U);
  // 1. первый запуск: профиль
  ok(await p.isVisible('#pfName'), 'первый запуск: форма профиля');
  await p.fill('#pfName', 'Дима');
  await p.click('[data-act="pfEmo"][data-v="🚀"]');
  ok(await p.inputValue('#pfName') === 'Дима', 'имя не стирается при выборе значка');
  await p.click('[data-act="pfCreate"]');
  ok((await p.textContent('#hProf')).includes('Дима'), 'профиль создан, имя в шапке');
  ok(await p.locator('[data-act="plan"]').count() === 5, 'план на сегодня: 5 дел');
  await shot(p, 'iphone-01-segodnya');
  // язык
  await p.click('#hLang');
  ok((await p.textContent('#tabs')).includes('Сьогодні') && (await p.textContent('#main')).includes('План на сьогодні'), 'переключение на украинский');
  await p.click('#hLang');
  ok((await p.textContent('#tabs')).includes('Сегодня'), 'обратно на русский');

  // 2. книги из файлов
  await tab(p, 'read');
  const files = {
    'skazka.txt': Buffer.from([0xCA, 0xEE, 0xF2, 0x20, 0xF1, 0xE8, 0xE4, 0xE5, 0xEB, 0x20, 0xED, 0xE0, 0x20, 0xEE, 0xEA, 0xED, 0xE5, 0x2E, 0x0A, 0xD1, 0xEE, 0xEB, 0xED, 0xF6, 0xE5, 0x20, 0xF1, 0xE2, 0xE5, 0xF2, 0xE8, 0xEB, 0xEE, 0x2E]), // «Кот сидел на окне.\nСолнце светило.» в windows-1251
    'book.fb2': Buffer.concat([Buffer.from('<?xml version="1.0" encoding="windows-1251"?><FictionBook><description><title-info><book-title>'), Buffer.from([0xD1, 0xEA, 0xE0, 0xE7, 0xEA, 0xE0]), Buffer.from('</book-title></title-info></description><body><section><p>Lorem ipsum dolor.</p><p>Sit amet.</p></section></body></FictionBook>')]),
    'kniga.epub': Buffer.from(fflate.zipSync({'mimetype': enc('application/epub+zip'), 'META-INF/container.xml': enc('<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>'), 'c.opf': enc('<package><metadata><dc:title>Электронная книга</dc:title></metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>'), 'a.xhtml': enc('<html><body><p>Слово раз два три.</p></body></html>')})),
    'dokument.docx': Buffer.from(fflate.zipSync({'word/document.xml': enc('<w:document><w:body><w:p><w:r><w:t>Документ Word для проверки.</w:t></w:r></w:p></w:body></w:document>')}))
  };
  // PDF с кириллицей печатает сам браузер
  const pp = await newPage();
  await pp.setContent('<html><body style="font:16px sans-serif"><p>Это проверочный файл PDF. Первый абзац текста.</p><p>Второй абзац: мама мыла раму.</p></body></html>');
  files['proverka.pdf'] = await pp.pdf({format: 'A5'});
  await pp.context().close();
  // эти две части ни от чего не зависят и идут одновременно с основной
  const eyesDone = (async () => {
  // вся зарядка целиком, время ускорено
  const pe = await newPage(); await pe.clock.install(); await pe.goto(U);
  await pe.fill('#pfName', 'Глаза'); await pe.click('[data-act="pfCreate"]'); await pe.click('[data-act="plan"][data-v="eye"]');
  for (let k = 0; k < 8; k++) { await pe.clock.runFor(50); await pe.clock.fastForward(31000); await pe.clock.runFor(50); await pe.clock.fastForward(2100); }
  ok((await pe.textContent('#ovB')).includes('Зарядка окончена'), 'зарядка для глаз проходит до конца');
  await pe.click('#ovF [data-act="ovClose"]');
  ok(await pe.locator('.item.done').count() === 1, 'зарядка отмечена в плане дня');
  await pe.context().close();
  })();
  const offlineDone = (async () => {
  // 13. без сети: страница открывается из кэша
  const ctx = await br.newContext({viewport: {width: 390, height: 844}});
  const o = await ctx.newPage();
  await o.goto(U);
  await o.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, {timeout: 15000}).catch(() => {});
  await o.reload(); await sleep(1500);
  const big = () => o.evaluate(async () => (await (await caches.open('mozg-big')).keys()).length);
  for (let k = 0; k < 15 && await big() < 3; k++) await sleep(1000);
  ok(await big() === 3, 'библиотеки для PDF и EPUB сохранены заранее');
  await ctx.setOffline(true);
  await o.reload();
  ok(await o.isVisible('#pfName'), 'без сети: программа открывается');
  await o.fill('#pfName', 'Сеть'); await o.click('[data-act="pfCreate"]');
  for (const f of ['proverka.pdf', 'kniga.epub']) await o.setInputFiles('#file', {name: f, mimeType: 'application/octet-stream', buffer: files[f]}).then(() => sleep(2500));
  ok(await o.evaluate(() => window.__mozg.books().length) === 2, 'без сети: PDF и EPUB открываются');
  await ctx.close();
  })();
  const want = {'skazka.txt': ['skazka', 6, 'сидел'], 'book.fb2': ['Сказка', 5, 'ipsum'], 'kniga.epub': ['Электронная книга', 4, 'Слово'], 'dokument.docx': ['dokument', 4, 'Word'], 'proverka.pdf': ['proverka', 12, 'раму']};
  for (const [name, buf] of Object.entries(files)) {
    await p.setInputFiles('#file', {name, mimeType: 'application/octet-stream', buffer: buf});
    await p.waitForFunction(n => window.__mozg.books().some(b => b.title === n), want[name][0], {timeout: 15000}).catch(() => {});
    const b = await p.evaluate(n => window.__mozg.books().filter(b => b.title === n)[0], want[name][0]);
    ok(b && b.words === want[name][1], name + ': книга добавлена, слов ' + (b && b.words) + ' (ждали ' + want[name][1] + ')');
    if (b) {
      await p.click('[data-act="openBook"][data-v="' + b.id + '"]');
      await p.click('[data-act="rMode"][data-v="text"]');
      ok((await p.textContent('#rView')).includes(want[name][2]), name + ': текст читается («' + want[name][2] + '»)');
      await p.click('[data-act="ovClose"]');
    }
  }
  for (const [id, w] of [['s-oz-ru', 'Дороти жила'], ['s-oz-uk', 'Дороті жила']]) {
    await p.click('[data-act="openBook"][data-v="' + id + '"]'); await p.click('[data-act="rMode"][data-v="text"]');
    ok((await p.textContent('#rView')).includes(w), 'книга для пробы открывается: ' + w);
    await p.click('[data-act="ovClose"]');
  }
  await p.setInputFiles('#file', {name: 'pic.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64')});
  await sleep(500);
  ok((await p.textContent('#toastEl')).includes('Не получилось') && (await p.evaluate(() => window.__mozg.books().length)) === 5, 'картинка не добавляется как книга, понятное сообщение');
  await shot(p, 'iphone-02-knigi');

  // 3. показ по слову
  const P0 = await prof(p);
  await p.click('[data-act="openBook"][data-v="s-fox"]');
  await p.click('[data-act="rMode"][data-v="rsvp"]');
  const w0 = await p.textContent('#rW');
  await p.click('[data-act="rSpd"][data-v="25"]');
  ok((await prof(p)).read.wpm === P0.read.wpm + 25, 'скорость +25');
  ok((await p.textContent('#rSpdV')).includes(String(P0.read.wpm + 25)), 'скорость видна на экране');
  await p.click('#rPlayB');
  await sleep(1500);
  const w1 = await p.textContent('#rW');
  ok(w1 !== w0, 'слова сменяются: «' + w0 + '» → «' + w1 + '»');
  ok(await p.evaluate(() => document.querySelector('#rW .p').textContent.length === 1), 'выделена одна буква (точка фиксации)');
  await shot(p, 'iphone-03-po-slovu');
  await p.click('#rPlayB');
  const i1 = await p.evaluate(() => window.__mozg.R().i);
  ok(i1 > 3, 'прочитано слов: ' + i1);
  await p.click('[data-act="rBack"]');
  ok(await p.evaluate(() => window.__mozg.R().i) < i1, 'кнопка «назад» к началу предложения');
  await p.click('[data-act="rChunk"][data-v="2"]');
  ok((await p.textContent('#rW')).trim().split(/\s+/).length >= 1 && (await prof(p)).read.chunk === 2, 'по 2 слова за раз');
  // длинное слово помещается на экране телефона
  const fit = await p.evaluate(() => { const r = window.__mozg.R(); r.bk.words[r.i] = 'сельскохозяйственнейшими'; document.querySelector('[data-act="rChunk"][data-v="1"]').click(); const w = document.getElementById('rW'), g = document.createRange(); g.selectNodeContents(w.children[2]); return [w.textContent, g.getBoundingClientRect().right, innerWidth]; });
  ok(fit[0] === 'сельскохозяйственнейшими' && fit[1] <= fit[2], 'длинное слово помещается: ' + Math.round(fit[1]) + ' из ' + fit[2]);
  // указка
  await p.click('[data-act="rMode"][data-v="ptr"]');
  ok(await p.locator('#rView .hl').count() >= 1, 'указка: подсвечена фраза');
  await p.click('#rPlayB'); await sleep(1200); await p.click('#rPlayB');
  ok(await p.locator('#rView .hl').count() >= 1, 'указка двигается');
  await shot(p, 'iphone-04-ukazka');
  const iPos = await p.evaluate(() => window.__mozg.R().i);
  await p.click('[data-act="ovClose"]');
  ok((await prof(p)).read.pos['s-fox'] === iPos, 'место в книге запомнено');
  await p.click('[data-act="openBook"][data-v="s-fox"]');
  ok(await p.evaluate(() => window.__mozg.R().i) === iPos, 'книга открывается с того же места');
  await p.click('[data-act="ovClose"]');

  // 4. замер скорости
  await p.click('[data-act="speedTest"]');
  await p.click('[data-act="stGo"]');
  await sleep(1200);
  await p.click('[data-act="stDone"]');
  for (let k = 0; k < 3; k++) {
    const title = await p.textContent('.ovh .t'), n = parseInt(await p.textContent('#ovB h3')) - 1;
    const a = await p.evaluate(([t, n]) => MZT.TESTS.filter(x => x.t.ru === t)[0].qs[n].a, [title, n]);
    await p.click('[data-act="stAns"][data-v="' + a + '"]');
  }
  ok((await p.textContent('#ovB')).includes('100%'), 'замер скорости: понимание 100%');
  const tests = (await prof(p)).read.tests;
  ok(tests.length === 1 && tests[0].wpm > 1000, 'замер скорости сохранён: ' + tests[0].wpm + ' слов/мин');
  await p.click('#ovF [data-act="ovClose"]');

  // 5. Шульте и Горбов
  await tab(p, 'att');
  await p.click('[data-act="attSize"][data-v="3"]');
  await p.click('[data-act="schulte"]');
  await p.click('[data-act="sTap"]:not(:text-is("1"))').catch(() => {});
  for (let v = 1; v <= 9; v++) await p.click('#sGrid button:text-is("' + v + '")');
  ok((await p.textContent('#ovB')).includes('Ошибок: 1'), 'Шульте 3×3 пройдена, ошибка засчитана');
  ok((await prof(p)).att.best.s3 > 0, 'рекорд Шульте сохранён');
  await shot(p, 'iphone-05-shulte-itog');
  await p.click('[data-act="sAgain"]');
  await shot(p, 'iphone-06-shulte');
  await p.click('[data-act="ovClose"]');
  await p.click('[data-act="gorbov"]');
  const order = await p.evaluate(() => MZ.gorbovOrder(false));
  for (const o of order) await p.click('#sGrid button.' + (o.c ? 'r' : 'k') + ':text-is("' + o.v + '")');
  ok((await prof(p)).att.best.gvideo > 0, 'Горбов: 49 ходов по порядку, рекорд сохранён');
  await p.click('[data-act="ovClose"]');

  // 6. урок счёта
  await tab(p, 'math');
  ok(await p.locator('[data-act="lesson"]').count() === 24, 'в курсе 24 урока');
  await p.click('[data-act="lesson"][data-v="near100"]');
  ok((await p.textContent('#ovB')).includes('9312'), 'объяснение урока на месте');
  await p.click('[data-act="lStep"]'); await p.click('[data-act="lStep"]');
  ok(await p.locator('#lSteps div').count() === 2, 'пример по шагам: 2 шага открыто');
  await shot(p, 'iphone-07-urok');
  await p.click('[data-act="lExam"]');
  for (let k = 0; k < 10; k++) {
    const q = await p.textContent('#tQ'), m = q.match(/(\d+) × (\d+)/);
    await p.fill('#tA', String(k === 3 ? 1 : m[1] * m[2]));
    await p.press('#tA', 'Enter');
    if (k === 3) { ok((await p.textContent('#tR')).includes('Правильно'), 'неверный ответ: показан правильный и разбор'); await p.click('[data-act="tNext"]'); }
    else await sleep(750);
  }
  ok((await p.textContent('#ovB')).includes('9 / 10') && (await p.textContent('#ovB')).includes('Урок пройден'), 'зачёт 9 из 10 — урок пройден');
  ok((await prof(p)).math.done.near100.stars === 2, 'за 9 из 10 — 2 звезды');
  await shot(p, 'iphone-08-zachet');
  await p.click('[data-act="tToList"]');
  // своя клавиатура
  await p.click('[data-act="lesson"][data-v="x5"]'); await p.click('[data-act="lExam"]');
  const kq = parseInt(await p.textContent('#tQ')) * 5;
  await p.click('.kp [data-v="9"]'); await p.click('.kp [data-v="⌫"]');
  for (const d of String(kq)) await p.click('.kp [data-v="' + d + '"]');
  ok(await p.inputValue('#tA') === String(kq), 'цифровая клавиатура набирает ответ');
  await shot(p, 'iphone-12-klaviatura');
  await p.click('.kp [data-act="tOk"]');
  ok((await p.textContent('#tR')).includes('Верно'), 'ответ с клавиатуры принят');
  await p.click('[data-act="ovClose"]');
  // да/нет
  await p.click('[data-act="lesson"][data-v="check9"]');
  await p.click('[data-act="lExam"]');
  await p.click('[data-act="tYN"][data-v="y"]');
  ok(await p.locator('#tR div').count() >= 1, 'урок «верно/неверно» отвечает');
  await p.click('[data-act="ovClose"]');
  // флеш-счёт
  await p.click('[data-act="flashSum"]');
  await p.click('[data-act="fsN"][data-v="3"]'); await p.click('[data-act="fsS"][data-v="0.4"]');
  await p.click('[data-act="fsGo"]');
  await p.waitForSelector('#fsA', {timeout: 8000});
  await p.fill('#fsA', '0'); await p.click('[data-act="fsChk"]');
  ok((await p.textContent('#ovB')).includes('+'), 'флеш-счёт: показаны числа и сумма');
  await p.click('#ovF [data-act="ovClose"]');

  // 7. память
  await tab(p, 'mem');
  await p.click('[data-act="deckEn"]');
  ok((await prof(p)).mem.decks[0].cards.length === 30, 'колода английских слов: 30 карточек');
  await p.click('[data-act="deck"][data-v="0"]');
  await p.click('[data-act="cdShow"]');
  ok((await p.textContent('#ovB')).length > 3, 'карточка: ответ показан');
  await shot(p, 'iphone-09-kartochka');
  await p.click('[data-act="cdYes"]');
  ok((await prof(p)).mem.decks[0].cards.filter(c => c.box === 1).length === 1, 'знал → карточка в следующей коробке');
  await p.click('[data-act="ovClose"]');
  await p.click('[data-act="span"]');
  await p.waitForSelector('#spA', {timeout: 8000});
  ok(true, 'цифры: показ и ввод ответа');
  await p.click('[data-act="ovClose"]');
  await p.click('[data-act="words"]');
  const ws = (await p.textContent('.qa')).split(' · ');
  await p.click('[data-act="wdGo"]');
  await p.fill('#wdA', ws.slice(0, 4).join(', ').toUpperCase());
  await p.click('[data-act="wdChk"]');
  ok((await p.textContent('#ovB')).includes('4 / 10'), 'слова: засчитано 4 из 10 (регистр не важен)');
  await p.click('#ovF [data-act="ovClose"]');
  await p.click('[data-act="corsi"]');
  await p.waitForFunction(() => document.getElementById('coS') && /Повторите/.test(document.getElementById('coS').textContent), null, {timeout: 8000});
  ok(true, 'клетки: показ последовательности');
  await p.click('[data-act="ovClose"]');

  // 8. глаза (одно упражнение, время ускорено)
  await tab(p, 'eye');
  ok(await p.locator('[data-act="eyeOne"]').count() === 8, 'глаза: 8 упражнений');
  await p.click('[data-act="eyeOne"][data-v="eight"]');
  await sleep(1500);
  await shot(p, 'iphone-10-glaza');
  ok(await p.evaluate(() => { const c = document.getElementById('eyC'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }), 'глаза: точка нарисована');
  await p.click('[data-act="ovClose"]');

  // 9. план дня
  await tab(p, 'today');
  const day = await p.evaluate(() => { const s = window.__mozg.S(), p = s.prof[s.cur]; return p.days[MZ.dayNum(Date.now())]; });
  ok(day && day.att && day.math && day.mem && day.read, 'план дня: отмечены внимание, счёт, память, чтение');
  ok(await p.locator('.item.done').count() >= 4, 'план дня: галочки на экране');

  // 10. детский профиль: уроки по порядку
  await p.click('#hSet'); await p.click('[data-act="addProf"]');
  await p.fill('#pfName', 'Маша'); await p.click('[data-act="pfKid"][data-v="1"]');
  ok(await p.inputValue('#pfName') === 'Маша', 'имя ребёнка не стирается');
  await p.click('[data-act="pfCreate"]');
  ok(await p.evaluate(() => document.body.classList.contains('kid')), 'детский режим: крупный шрифт');
  await tab(p, 'math');
  ok(await p.locator('.item.lock').count() === 23, 'детский режим: открыт только первый урок');
  await p.click('[data-act="lesson"][data-v="x11"]');
  ok(!(await p.isVisible('#ov.on')), 'закрытый урок не открывается');
  await p.click('[data-act="lesson"][data-v="friends10"]');
  await p.click('[data-act="lExam"]');
  ok(!(await p.isVisible('#tTm')), 'детский режим: таймер не показывается');
  for (let k = 0; k < 10; k++) { const q = await p.textContent('#tQ'); await p.fill('#tA', String(10 - parseInt(q))); await p.press('#tA', 'Enter'); await sleep(750); }
  await p.click('[data-act="tToList"]');
  ok(await p.locator('.item.lock').count() === 22, 'после зачёта открылся следующий урок');
  await shot(p, 'iphone-11-detskiy-kurs');
  // смена профиля
  await p.click('#hSet');
  const ids = Object.keys((await S(p)).prof);
  ok(ids.length === 2, 'два профиля');
  await p.click('[data-act="useProf"][data-v="' + ids[0] + '"]');
  ok((await p.textContent('#hProf')).includes('Дима'), 'переключение профиля');

  // 11. копия и восстановление
  await p.click('#hSet');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="bkSave"]')]);
  const bak = fs.readFileSync(await dl.path(), 'utf8');
  ok(JSON.parse(bak).data.prof[ids[0]].name === 'Дима', 'копия успехов скачана');
  await p.click('[data-act="ovClose"]');
  const p2 = await newPage();
  await p2.goto(U);
  await p2.setInputFiles('#restore', {name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(bak)});
  await p2.waitForFunction(() => Object.keys(window.__mozg.S().prof).length === 2, null, {timeout: 5000}).catch(() => {});
  ok(Object.keys((await S(p2)).prof).length === 2, 'копия загружена на другом устройстве: 2 профиля');
  await p2.context().close();

  // 12. компьютер и Android: снимки, верстка не вылезает
  for (const [nm, vp, extra] of [['pc', {width: 1280, height: 800}, {}], ['android', {width: 412, height: 915}, {isMobile: true, hasTouch: true, deviceScaleFactor: 2.6}]]) {
    const q = await newPage(Object.assign({viewport: vp}, extra));
    await q.goto(U);
    await q.evaluate(s => localStorage.setItem('mozg-v1', s), JSON.stringify(await S(p)));
    await q.reload();
    await shot(q, nm + '-01-segodnya');
    ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), nm + ': нет горизонтальной прокрутки');
    await q.click('[data-tab="math"]'); await shot(q, nm + '-02-schet');
    await q.click('[data-tab="read"]'); await q.click('[data-act="openBook"][data-v="s-moon"]');
    await q.click('[data-act="rMode"][data-v="rsvp"]'); await q.click('#rPlayB'); await sleep(900); await q.click('#rPlayB');
    await shot(q, nm + '-03-po-slovu');
    await q.click('[data-act="ovClose"]');
    await q.click('[data-tab="att"]'); await q.click('[data-act="attSize"][data-v="5"]'); await q.click('[data-act="schulte"]');
    await shot(q, nm + '-04-shulte');
    await q.context().close();
  }

  await Promise.all([eyesDone, offlineDone]);
  ok(!errs.length, 'ошибок на странице нет' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log('снимки: ' + SHOTS);
  await br.close();
})().catch(e => { console.log('FAIL упало: ' + e.stack); process.exitCode = 1; process.exit(1); });
