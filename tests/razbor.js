// Ошибки из разбора 23.12.2026 и справка «❓»: «Я ЕМ», «Мегамозг», «Где лежит». Каждая ошибка сначала была повторена на работающей программе.
const {chromium} = require('playwright');
const path = require('path');
const BASE = 'http://127.0.0.1:8765';
const E = require('../site/eda/core.js'), MZ = require('../site/mozg/core.js'), MZL = require('../site/mozg/lessons.js');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const json = (name, o) => ({name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o))});

// ---- без браузера: напитки
const grade = (name, ingredients, nutr, x) => { const a = E.analyze(Object.assign({name, ingredients, nutr, kind: 'food'}, x || {}), 'ru'); return a.nutriscore && a.nutriscore.grade; };
const COLA = {kcal: 42, fat: 0, sat: 0, carbs: 10.6, sugars: 10.6, protein: 0, salt: 0};
ok(grade('Кола', 'вода, сахар, диоксид углерода, краситель E150d', COLA) === 'E', 'кола, введённая руками: E, как в открытой базе');
ok(grade('Coca-Cola', 'вода, сахар', COLA) === 'E' && grade('Lemon X', 'вода, сахар', COLA, {quantity: '500 мл'}) === 'E', 'напиток узнаётся по марке и по объёму');
ok(grade('Вода Моршинська', '', {kcal: 0, fat: 0, sat: 0, carbs: 0, sugars: 0, protein: 0, salt: 0}) === 'A', 'вода: A');
ok(grade('Сік апельсиновий', 'сік апельсиновий', {kcal: 41, fat: 0, sat: 0, carbs: 8.6, sugars: 8.6, protein: 0.8, salt: 0}) === 'C', 'апельсиновый сок: C, как в открытой базе');
ok(grade('Кола без сахара напиток', 'вода, E150d, E338, аспартам E951', {kcal: 0.2, fat: 0, sat: 0, carbs: 0, sugars: 0, protein: 0, salt: 0.02}) === 'C', 'кола с подсластителем: C, как в открытой базе');
ok(grade('Пиво светлое', 'вода, солод', {kcal: 42, fat: 0, sat: 0, carbs: 4, sugars: 0, protein: 0.5, salt: 0}) === null, 'алкоголю буква не ставится');
ok(grade('Печенье', 'мука, сахар, масло', {kcal: 469, fat: 17, sat: 5.6, carbs: 60, sugars: 32, protein: 6, salt: 0.49, fiber: 4}) === 'D', 'твёрдая еда считается по прежней формуле');
ok(!E.isDrink({name: 'Beans', kind: 'food', nutr: {kcal: 90}, categories: 'Plant-based foods and beverages, Plant-based foods, Canned foods'}) && !E.isDrink({name: 'Какао порошок', kind: 'food', nutr: {kcal: 290, protein: 20}}), 'фасоль и сухое какао не считаются напитком');
// ---- урок «Округли и поправь»: без отрицательных шагов
{ const l = MZL.byId('round'); let bad = 0; for (let i = 0; i < 20000; i++) { const t = l.gen(Math.random); if (/= [-−]\d|= -/.test(t.s.join(' | ')) || t.a < 0) bad++; } ok(!bad, 'урок «Округли и поправь»: отрицательных чисел нет, задач 20000'); }
// ---- «Мегамозг»: старая копия ничего не отнимает
{ const mk = () => ({stars: 0, days: {}, math: {done: {}}, att: {best: {}, flash: 1}, read: {pos: {}, tests: [], hist: []}, mem: {span: 0, corsi: 0, words: 0, nbBest: {}, decks: []}});
  const a = mk(), b = mk(); a.stars = 55; a.math.done.x = {stars: 3, best: 10}; a.att.best.s5 = 20000; a.read.pos.k = 900; a.days[5] = {eye: 1}; a.mem.decks = [{name: 'К', cards: [{q: '1', seen: 4, box: 3}]}];
  b.stars = 10; b.math.done.x = {stars: 1, best: 8}; b.math.done.y = {stars: 1, best: 8}; b.att.best.s5 = 30000; b.read.pos.k = 5; b.days[5] = {math: 1}; b.mem.span = 7; b.mem.decks = [{name: 'К', cards: [{q: '1', seen: 1, box: 1}, {q: '2'}]}];
  const m = MZ.mergeProf(a, b);
  ok(m.stars === 55 && m.math.done.x.stars === 3 && m.math.done.y && m.att.best.s5 === 20000 && m.read.pos.k === 900 && m.days[5].eye && m.days[5].math && m.mem.span === 7 && m.mem.decks[0].cards.length === 2 && m.mem.decks[0].cards[0].seen === 4, 'слияние профиля: от каждого берётся лучшее'); }

(async () => {
  const br = await chromium.launch(), errs = [];
  async function page(url, prep) {
    const ctx = await br.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block', locale: 'ru-RU'}), p = await ctx.newPage();
    p.on('pageerror', e => { errs.push(e.message); console.log('ERR', e.message); });
    p.on('dialog', d => d.accept());
    if (prep) await prep(p);
    await p.goto(BASE + url); await sleep(500);
    return p;
  }
  // открытые базы подставные: товар отдаём сами
  const base = (prods, delay) => async p => { p.hits = 0; await p.route(/open(food|beauty|products)facts\.org/, async r => { p.hits++; const c = /product\/(\d+)/.exec(r.request().url())[1], x = /openfood/.test(r.request().url()) && prods[c]; if (delay && delay.ms) await sleep(delay.ms); await r.fulfill({json: x ? {status: 1, product: x} : {status: 0}}); }); };
  const open = async (p, c) => { await p.click('#tabs button[data-v="v-scan"]'); await p.fill('#codeIn', c); await p.click('#btnCode'); await p.waitForSelector('#v-product.on', {timeout: 9000}); await sleep(150); };
  const imp = async (p, o) => { await p.setInputFiles('#fImport', json('k.json', Object.assign({app: 'ya-em', v: 1}, o))); await sleep(500); };
  const fam = p => p.evaluate(() => { const h = [...document.querySelectorAll('#product h3')].find(x => /Для семьи/.test(x.textContent)); let t = '', n = h && h.nextElementSibling; while (n && !n.classList.contains('badges')) { t += n.textContent + '\n'; n = n.nextElementSibling; } return t; });
  const own = (code, name, ingredients, x) => Object.assign({code, name, ingredients, kind: 'food', nutr: {}, own: true, src: 'own', allergens: [], traces: [], additives: [], updated: 1000}, x || {});
  const ANYA = {id: 'p1', name: 'Аня', cond: {}, allergies: ['milk', 'nut'], sex: 'f'}, OLEG = {id: 'p2', name: 'Олег', cond: {}, allergies: [], sex: 'm'};
  const OKTXT = 'особых предупреждений нет';

  async function allergy() {
    const p = await page('/eda/', base({}));
    await imp(p, {profiles: [ANYA], products: [own('5900000000015', 'Печиво з молоком і горіхами', ''), own('4820000000017', 'Kekse', 'Weizenmehl, Zucker, Palmöl, Haselnüsse, Vollmilchpulver'),
      own('4820000000024', 'Хліб', 'борошно пшеничне, вода, щось невідоме, сіль'), own('4820000000031', 'Сироп', 'вода, цукор, сіль'), own('4820000000048', 'Шоколад', 'цукор, молоко сухе')]});
    await open(p, '5900000000015'); let t = await fam(p);
    ok(!t.includes(OKTXT) && t.includes('Состав неизвестен'), 'аллергия, состава нет: зелёной надписи нет, есть предупреждение');
    ok(await p.evaluate(() => document.querySelector('#famGap').classList.contains('n')), 'аллергия в семье: надпись жёлтая');
    await open(p, '4820000000017'); t = await fam(p); ok(!t.includes(OKTXT) && /не удалось прочитать|не знает/.test(t), 'немецкий состав: зелёной надписи нет');
    await open(p, '4820000000024'); t = await fam(p); ok(!t.includes(OKTXT) && t.includes('Аня') && t.includes('«щось невідоме»'), 'незнакомый ингредиент назван');
    await open(p, '4820000000031'); t = await fam(p); ok(t.includes(OKTXT) && !(await p.$('#famGap')), 'весь состав известен и подходит: зелёная надпись есть');
    await open(p, '4820000000048'); t = await fam(p); ok(/Аллергия: Молоко/.test(t), 'молоко в составе: предупреждение как раньше');
    const q = await page('/eda/', base({})); await imp(q, {profiles: [OLEG], products: [own('5900000000015', 'Печиво', '')]});
    await open(q, '5900000000015'); t = await fam(q); ok(!t.includes(OKTXT) && await q.evaluate(() => document.querySelector('#famGap').classList.contains('q')), 'без аллергий и без состава: спокойная серая надпись');
    // пояснения по нажатию
    await imp(q, {products: [own('4820000000055', 'Печенье', 'мука, сахар', {nutr: {kcal: 469, fat: 17, sat: 5.6, carbs: 60, sugars: 32, protein: 6, salt: 0.5}})]}); await open(q, '4820000000055');
    for (const [k, w] of [['ns', 'от A'], ['nova', 'обработан'], ['star', 'посчитала программа']]) { await q.click('[data-ex="' + k + '"]'); ok((await q.textContent('#sheetBox')).includes(w), 'нажатие на оценку объясняет её: ' + k); await q.click('#sheet', {position: {x: 20, y: 20}}); }
    await p.context().close(); await q.context().close();
  }

  async function calories() {
    const p = await page('/eda/', async p => { await base({})(p); await p.clock.install({time: new Date('2026-12-22T23:50:00')}); });
    await p.click('#tabs button[data-v="v-fam"]'); await p.click('#calPrev'); await p.click('#calNext');
    ok(!/Invalid/.test(await p.textContent('#v-fam')), 'стрелки даты без профиля: «Invalid Date» нет');
    await imp(p, {profiles: [OLEG]}); await p.clock.runFor(500);
    await p.click('#tabs button[data-v="v-scan"]'); await p.fill('#codeIn', '5900000000015'); await p.click('#btnCode'); await p.waitForSelector('#mSave');
    ok(await p.evaluate(() => document.querySelectorAll('[id="mName"]').length) === 1, 'одинаковых полей на странице нет');
    await p.click('#tabs button[data-v="v-fam"]'); await p.fill('#cName', 'Борщ'); await p.click('#btnManual');
    const t = await p.textContent('#toast'); ok(/Заполните: Граммы, Ккал/.test(t), 'не всё заполнено: программа говорит, чего не хватает');
    await p.fill('#mGr', '300'); await p.fill('#mKcal', '50'); await p.click('#btnManual');
    ok((await p.textContent('#calList')).includes('Борщ'), 'после карточки «не найдено» еда добавляется');
    await p.clock.setFixedTime(new Date('2026-12-23T08:00:00'));
    await p.fill('#cName', 'Каша'); await p.fill('#mGr', '200'); await p.fill('#mKcal', '100'); await p.click('#btnManual');
    const l = await p.textContent('#calList'), d = await p.textContent('#calDate');
    ok(l.includes('Каша') && !l.includes('Борщ') && d === 'Сегодня', 'программа открыта с вечера: утром еда пишется в новый день');
    await p.click('#calPrev'); ok((await p.textContent('#calList')).includes('Борщ') && (await p.textContent('#calDate')).includes('22'), 'вчерашний день на месте');
    await p.click('#calNext'); ok((await p.textContent('#calDate')) === 'Сегодня', 'стрелка вперёд возвращает на сегодня');
    await p.context().close();
  }

  async function backup() {
    const p = await page('/eda/', base({}));
    const R = (updated, name) => ({id: 'r1', src: 'book', name, sec: 'other', ingr: [], steps: '', updated});
    await imp(p, {profiles: [Object.assign({updated: 200}, ANYA)], recipes: [R(200, 'Борщ новый')], marks: {'5900000000015': 'bad'}, products: [own('5900000000015', 'Новое имя', 'вода, соль', {updated: 2000})]});
    await imp(p, {profiles: [Object.assign({updated: 100}, ANYA, {allergies: []})], recipes: [R(100, 'Борщ старый')], marks: {'5900000000015': 'good'}, products: [own('5900000000015', 'Старое имя', '', {updated: 1000}), own('4820000000017', 'Другой', '')]});
    ok(/Оставлено более новых записей: 3/.test(await p.textContent('#toast')), 'старая копия: сказано, сколько новых записей оставлено');
    const all = () => p.evaluate(() => new Promise(r => { const q = indexedDB.open('ya-em', 1); q.onsuccess = () => { const t = q.result.transaction(['products', 'kv']), a = t.objectStore('products').getAll(), b = t.objectStore('kv').get('profiles'), c = t.objectStore('kv').get('recipes'), m = t.objectStore('kv').get('marks'); t.oncomplete = () => r({p: a.result, f: b.result, r: c.result, m: m.result}); }; }));
    let d = await all(); const by = c => d.p.find(x => x.code === c);
    ok(by('5900000000015').name === 'Новое имя' && by('5900000000015').ingredients === 'вода, соль' && by('4820000000017'), 'старая копия: правка товара цела, недостающий товар добавлен');
    ok(d.f[0].allergies.length === 2 && d.r[0].name === 'Борщ новый' && d.m['5900000000015'] === 'bad', 'старая копия: аллергии, рецепт и отметка целы');
    await imp(p, {profiles: [Object.assign({updated: 300}, ANYA, {allergies: ['egg']})], products: [own('5900000000015', 'Самое новое', 'вода', {updated: 3000})]});
    d = await all(); ok(by('5900000000015').name === 'Самое новое' && d.f[0].allergies[0] === 'egg', 'более новая копия обновляет записи');
    await p.context().close();
  }

  async function saved() {
    const delay = {ms: 0}, prods = {'5900000000015': {code: '5900000000015', product_name: 'Йогурт', ingredients_text: 'молоко', nutriments: {}}};
    const p = await page('/eda/', base(prods, delay));
    await open(p, '5900000000015'); await p.click('#pCat'); await p.click('#catChips [data-c="baby"]'); await sleep(300);
    prods['5900000000015'].ingredients_text = 'молоко, сахар'; delay.ms = 2500;
    await p.click('#tabs button[data-v="v-scan"]'); await p.fill('#codeIn', '5900000000015');
    const t0 = Date.now(); await p.click('#btnCode'); await p.waitForSelector('#v-product.on'); const ms = Date.now() - t0;
    ok(ms < 1000, 'сохранённый товар открывается сразу, не ждёт базу: ' + ms + ' мс');
    await p.waitForFunction(() => /сахар/i.test(document.querySelector('#ingList').textContent), null, {timeout: 6000}).catch(() => {});
    ok(/сахар/i.test(await p.textContent('#ingList')), 'свежий состав подтянулся в фоне');
    ok(/Детское питание/.test(await p.textContent('#product')), 'раздел, выбранный вручную, не теряется при новом сканировании');
    await p.context().close();
  }

  async function mozg() {
    const p = await page('/mozg/');
    await p.click('#hHelp'); ok((await p.textContent('#ovB')).includes('Впишите имя'), 'Мегамозг: справка есть и до создания профиля'); await p.click('#ovF [data-act="ovClose"]');
    await p.fill('#pfName', 'Дима'); await p.click('#hHelp'); await p.click('#ovF [data-act="ovClose"]'); await p.click('#hLang'); await p.click('#hLang'); await p.click('[data-act="pfEmo"][data-v="🦊"]'); await sleep(100); ok(await p.inputValue('#pfName') === 'Дима', 'Мегамозг: справка, смена языка и значок не стирают вписанное имя');
    await p.click('[data-act="pfCreate"]');
    ok(await p.isVisible('#intro'), 'Мегамозг: карточка первого запуска'); await p.click('[data-act="introOk"]'); await p.reload(); await sleep(300); ok(!(await p.$('#intro')), 'Мегамозг: карточка закрывается навсегда');
    const S = () => p.evaluate(() => { const s = window.__mozg.S(); return s.prof[s.cur]; });
    for (const lang of ['RU', 'UA']) { for (const t of ['today', 'read', 'att', 'math', 'mem', 'eye']) { await p.click('[data-tab="' + t + '"]'); await p.click('#hHelp'); const n = await p.locator('#ovB .helpl li').count(), x = await p.textContent('#ovB'); ok(n >= 3 && n <= 6 && !/undefined/.test(x), 'Мегамозг, справка ' + lang + ' ' + t + ': строк ' + n); await p.click('#ovF [data-act="ovClose"]'); } await p.click('#hLang'); }
    // длинное имя не выталкивает кнопки за край, строка режима помещается целиком
    const fit = [];
    for (const w of [320, 360, 390]) for (const kid of [false, true]) for (const lang of ['ru', 'uk']) {
      await p.setViewportSize({width: w, height: 700});
      await p.evaluate(a => { const M = window.__mozg, x = M.S(); x.lang = a.lang; x.prof[x.cur].kid = a.kid; x.prof[x.cur].name = 'Александра Константиновна'; }, {kid, lang});
      await p.click('[data-tab="read"]'); const r = await p.locator('#hSet').boundingBox(); if (r.x + r.width > w) fit.push('⚙️ ' + w + lang + kid + ' ' + Math.round(r.x + r.width));
      await p.click('[data-act="openBook"][data-v="s-oz-ru"]');
      for (const m of ['rsvp', 'ptr', 'text']) { await p.click('[data-act="rMode"][data-v="' + m + '"]'); const d = await p.evaluate(() => { const e = document.querySelector('.modeh'); return e.scrollWidth - e.clientWidth; }); if (d > 0) fit.push(m + ' ' + w + lang + kid + ' +' + d); }
      await p.click('.x[data-act="ovClose"]');
    }
    ok(!fit.length, 'Мегамозг: длинное имя и пояснение режима помещаются на экране ' + fit.join('; '));
    await p.setViewportSize({width: 390, height: 844});
    await p.evaluate(() => { const M = window.__mozg, x = M.S(); x.lang = 'ru'; x.prof[x.cur].kid = false; x.prof[x.cur].name = 'Дима'; x.prof[x.cur].read.pos = {}; }); await p.click('[data-tab="today"]');
    // чтение пальцем
    await p.click('[data-tab="read"]'); ok((await p.textContent('#main')).includes('Здесь будут ваши книги'), 'Мегамозг: пустая библиотека подсказывает, что делать');
    await p.click('[data-act="openBook"][data-v="s-oz-ru"]');
    for (const [m, w] of [['rsvp', 'по одному'], ['ptr', 'Подсветка'], ['text', 'Листайте']]) { await p.click('[data-act="rMode"][data-v="' + m + '"]'); ok((await p.textContent('.modeh')).includes(w), 'Мегамозг: режим чтения объяснён: ' + m); }
    await sleep(600); const s0 = await S(); await p.evaluate(() => { window.__mozg.R().lastFlip -= 60000; document.querySelector('#rView').scrollTop += 300; }); await sleep(500);
    const s1 = await S(), pos = s1.read.pos['s-oz-ru'], sec = o => Object.values(o.read.secToday)[0] || 0;
    ok(pos > 0 && sec(s1) - sec(s0) >= 60, 'листание пальцем: место ' + pos + ' и время ' + Math.round(sec(s1)) + ' с сохранены');
    await p.evaluate(() => { document.querySelector('#rView').scrollTop += 200; }); await p.click('.x[data-act="ovClose"]');
    const pos2 = (await S()).read.pos['s-oz-ru']; ok(pos2 > pos, 'место сохраняется, даже если закрыть сразу после листания');
    for (let i = 0; i < 3; i++) { await p.click('[data-act="openBook"][data-v="s-oz-ru"]'); await sleep(400); await p.click('.x[data-act="ovClose"]'); } ok((await S()).read.pos['s-oz-ru'] === pos2, 'открыть и закрыть книгу: место не сползает');
    // карточки в плане дня
    let c = await page('/mozg/'); await c.fill('#pfName', 'К'); await c.click('[data-act="pfCreate"]');
    const setDay = async () => { await c.evaluate(() => { let t = Date.now(); while (window.MZ.dayNum(t) % 5 !== 3) t += 864e5; Date.now = () => t; }); await c.click('[data-tab="read"]'); await c.click('[data-tab="today"]'); };
    await setDay(); ok((await c.textContent('[data-act="plan"][data-v="mem"]')).includes('Запомни цифры'), 'день карточек без колод: вместо них другое упражнение');
    await c.click('[data-tab="mem"]'); await c.click('[data-act="deckMul"]'); await c.click('[data-tab="today"]');
    ok((await c.textContent('[data-act="plan"][data-v="mem"]')).includes('Карточки'), 'колода есть: в плане карточки');
    await c.evaluate(() => { const s = window.__mozg.S(), m = s.prof[s.cur].mem; m.decks[0].cards.forEach(x => { x.due = 1e6; }); });
    await c.click('[data-act="plan"][data-v="mem"]'); ok(await c.locator('.item.done[data-v="mem"]').count() === 1 && (await c.textContent('#toastEl')).includes('всё повторено'), 'повторять нечего: дело засчитано');
    // старая копия через кнопку
    const bak = await c.evaluate(() => { const d = JSON.parse(JSON.stringify(window.__mozg.S())); d.prof[d.cur].stars = 0; d.prof[d.cur].days = {}; return {app: 'mozg', v: 1, data: d}; });
    await c.evaluate(() => { const s = window.__mozg.S(); s.prof[s.cur].stars = 55; s.prof[s.cur].math.done.x = {stars: 3, best: 10}; });
    await c.setInputFiles('#restore', json('b.json', bak)); await sleep(400);
    ok(await c.evaluate(() => { const s = window.__mozg.S(), q = s.prof[s.cur]; return q.stars === 55 && !!q.math.done.x; }), 'старая копия: звёзды и уроки остались');
    await p.context().close(); await c.context().close();
  }

  async function help() {
    const p = await page('/eda/', base({}));
    ok(await p.isVisible('#intro') && (await p.textContent('#intro')).includes('С чего начать'), 'Я ЕМ: карточка первого запуска'); await p.click('#introOk'); await sleep(300); await p.reload(); await sleep(500); ok(!(await p.isVisible('#intro')), 'Я ЕМ: карточка закрывается навсегда');
    const one = async name => { await p.click('#btnHelp'); const n = await p.locator('#sheetBox .helpl li').count(), x = await p.textContent('#sheetBox'); ok(n >= 3 && n <= 6 && !/undefined/.test(x), 'Я ЕМ, справка: ' + name + ', строк ' + n); await p.click('#helpOk'); };
    for (const lang of ['ru', 'uk']) {
      for (const v of ['v-scan', 'v-hist', 'v-shop', 'v-rec', 'v-fam']) { await p.click('#tabs button[data-v="' + v + '"]'); await one(lang + ' ' + v);
        const g = await p.evaluate(() => { const a = document.querySelector('#btnHelp').getBoundingClientRect(), b = document.querySelector('#btnGear').getBoundingClientRect(); return a.right <= b.left + 1; }); if (!g) ok(false, 'кнопки ❓ и ⚙️ не накрывают друг друга: ' + v); }
      await p.click('#btnAddPerson'); await one(lang + ' профиль'); await p.click('#v-person .back');
      await p.click('#btnGear'); await one(lang + ' настройки'); await p.click('#langChips [data-l="' + (lang === 'ru' ? 'uk' : 'ru') + '"]');
    }
    await p.click('#tabs button[data-v="v-scan"]'); await p.click('#btnNoCode'); await one('новый товар');
    await open(p, '5900000000015'); await p.click('#btnHelp'); ok((await p.textContent('#sheetBox')).includes('Сохранить в свою базу'), 'Я ЕМ, справка: товар не найден'); await p.click('#helpOk');
    ok(await p.evaluate(() => ['ru', 'uk'].every(l => Object.keys(window.EDAHELP.ru).every(k => window.EDAHELP[l][k] && window.EDAHELP[l][k].length === window.EDAHELP.ru[k].length || k === 't' || /^intro/.test(k)))), 'Я ЕМ: справка одинаково полная на двух языках');
    const v = await page('/veshi/');
    ok(await v.isVisible('#intro'), 'Где лежит: карточка первого запуска'); await v.click('#introOk'); await v.reload(); await sleep(400); ok(!(await v.$('#intro')), 'Где лежит: карточка закрывается навсегда');
    const V = async name => { await v.click('#helpBtn'); const n = await v.locator('#sheetBox .helpl li').count(); ok(n >= 3 && n <= 6, 'Где лежит, справка: ' + name + ', строк ' + n); await v.click('#sheetBox [data-close]'); };
    for (const t of ['find', 'add', 'rooms', 'more']) { await v.click('.tabs button[data-go="' + t + '"]'); await V(t); }
    await v.click('.tabs button[data-go="rooms"]'); await v.fill('#newRoom', 'Гараж'); await v.click('#newRoomBtn'); await sleep(200);
    if (!(await v.isVisible('#v-room'))) await v.click('#roomList [data-room]'); await V('помещение');
    await v.fill('#newPlace', 'Полка'); await v.click('#newPlaceBtn'); await sleep(200); if (!(await v.isVisible('#v-place'))) await v.click('#roomPlaces [data-place]'); await V('место');
    await p.context().close(); await v.context().close();
  }

  // части не зависят друг от друга и идут одновременно
  await Promise.all([allergy, calories, backup, saved, mozg, help].map(f => f().catch(e => ok(false, f.name + ': ' + (e.message || e).split('\n').slice(0, 3).join(' ')))));
  ok(!errs.length, 'ошибок на страницах нет');
  await br.close();
})();
