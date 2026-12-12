// Проверки «Обмера» (site/index.html) в браузере: файлы, память телефона, правка и удаление на экране,
// замечания, «Мои объекты», пометка «не сохранено», голос (подставной), работа без сети.
// Запуск: node tests/run.js obmer.js   (или PAGE=http://localhost:8765/index.html node tests/obmer.js)
const {chromium} = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const PAGE = process.env.PAGE || 'http://localhost:8765/index.html';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'obmer-t-'));
const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || d == null ? '' : ' → ' + (typeof d === 'string' ? d : JSON.stringify(d)))); if (!c) process.exitCode = 1; };

(async () => {
  const browser = await chromium.launch();
  async function fresh(opts, init) {
    const ctx = await browser.newContext(Object.assign({viewport: {width: 414, height: 896}, serviceWorkers: 'block', acceptDownloads: true}, opts || {}));
    const page = await ctx.newPage();
    const dialogs = [], errors = [];
    page.answers = [];          // ответы на confirm по очереди: true/false; по умолчанию «да»
    page.on('dialog', async d => { dialogs.push(d.type() + ': ' + d.message()); const a = page.answers.length ? page.answers.shift() : true; if (a === false) await d.dismiss(); else await d.accept(); });
    page.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
    if (init) await page.addInitScript(init);
    await page.goto(PAGE);
    return {ctx, page, dialogs, errors};
  }
  const say = async (page, list) => { for (const t of list) { await page.fill('#cmd', t); await page.press('#cmd', 'Enter'); } };
  const last = page => page.evaluate(() => { const e = document.querySelector('#log .cur'); return e ? e.textContent : ''; });
  const data = page => page.evaluate(() => JSON.parse(localStorage.getItem('domoplan-obmer-v1')));
  const arch = page => page.evaluate(() => JSON.parse(localStorage.getItem('domoplan-obmer-v1-archive') || '[]'));
  const edit = async (page, text) => { await page.fill('#etext', text); await page.click('#esave'); };
  const file = (name, obj) => { const f = path.join(TMP, name); fs.writeFileSync(f, typeof obj === 'string' ? obj : JSON.stringify(obj)); return f; };
  const KITCHEN = ['комната кухня', 'высота 2,70', 'стена 3,40', 'стена 2,80'];

  // ---------- обычная диктовка: числа не изменились ----------
  { const {page, ctx, errors} = await fresh();
    await say(page, ['комната один спальня', 'высота 2:70', 'стена 3:40', 'стена 2:80', 'стена 1 окно отступ 40 ширина 1:40 высота 1:50 откос 25 подоконник 85', 'стена 2 дверь отступ 10 ширина 80 высота 2:10 откос 12', 'отступ ноль восемь', 'стена 3', 'окно 0,5 1,2 1,4', 'сорок', 'ноль восемьдесят пять', 'стена 1 - 03:20', 'готово']);
    const tot = await page.evaluate(() => document.querySelector('#tot').textContent);
    ok(/Пол \/ потолок8,96м²/.test(tot) && /Стены за вычетом проёмов26,94м²/.test(tot) && /Откосы13,40 п\.м \/ 3,30м²/.test(tot) && /Плинтус11,20м/.test(tot), 'обычный порядок диктовки даёт прежние объёмы', tot);
    ok(/Контур сошёлся/.test(await last(page)) && !/Проверьте/.test(await last(page)), '«готово» без замечаний, когда всё продиктовано', await last(page));
    ok(!errors.length, 'страница работает без ошибок', errors);
    ok(await page.evaluate(() => document.documentElement.outerHTML.indexOf('OBMER_CATALOG') < 0), 'каталог работ больше не встроен в страницу');
    await ctx.close(); }

  // ---------- проём удалён или исправлен на экране ----------
  { const {page, ctx, dialogs} = await fresh();
    await say(page, KITCHEN.concat(['стена 1', 'окно отступ 50 ширина 120 высота 140']));
    await page.click('.orow.t-window .x');
    ok(dialogs.some(d => /^confirm: Удалить: окно 1 на стене 1/.test(d)), 'крестик проёма спрашивает подтверждение', dialogs);
    await say(page, ['ширина 80']);
    ok(/Сначала скажите/.test(await last(page)) && !(await data(page)).p.rooms[0].walls[0].openings.length, 'размер после удаления проёма не принимается', await last(page));
    await say(page, ['окно отступ 50 ширина 120 высота 140']);
    await page.click('.orow.t-window'); await edit(page, 'окно 2 отступ 0,6 ширина 1,1 высота 1,4');
    await say(page, ['откос 25']);
    const op = (await data(page)).p.rooms[0].walls[0].openings;
    ok(op.length === 1 && op[0].offset === 0.6 && op[0].reveal === 0.25 && op[0].no === undefined, 'после правки фразы следующий размер идёт в исправленный проём, номер в данные не попадает', op);
    page.answers = [false];
    await page.click('.orow.t-window .x');
    ok((await data(page)).p.rooms[0].walls[0].openings.length === 1, 'отказ в вопросе оставляет проём на месте');
    const box = await page.evaluate(() => { const r = document.querySelector('.orow .x').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    ok(box[0] >= 44 && box[1] >= 44, 'крестик удаления не меньше 44 × 44', box);
    await ctx.close(); }

  // ---------- вкладка сбрасывает выбранную стену; список работ ----------
  { const {page, ctx} = await fresh();
    await say(page, ['комната кухня', 'стена 3,40', 'стена 2,80', 'комната спальня', 'стена 4', 'стена 3', 'кухня', 'стена 3']);
    await page.click('.tab[data-room="1"]');
    await say(page, ['окно ширина 100 высота 140']);
    ok(/на стене 4/.test(await last(page)), 'после перехода вкладкой номер стены из прошлой комнаты не действует', await last(page));
    await say(page, ['работа покраска стен', 'окно заменить', 'удалить старые обои', 'стена мокрая обработать от грибка']);
    const r = (await data(page)).p.rooms[1];
    ok(r.works.length === 4 && r.walls.every(w => w.openings.length <= 1), 'в списке работ «окно заменить» и «удалить старые обои» — работы', r.works.map(w => w.name));
    await say(page, ['удалить работу 2']);
    ok(/Удалено: работа 2 «Окно заменить»/.test(await last(page)), '«удалить работу 2» в списке работ удаляет работу', await last(page));
    await page.click('#mic').catch(() => {});
    await ctx.close(); }

  // ---------- правка стены и других полей в большом окне ----------
  { const {page, ctx, dialogs} = await fresh();
    await say(page, KITCHEN);
    await page.click('.wrow[data-i="0"]'); await edit(page, '3,60');
    let d = await data(page);
    ok(JSON.stringify(d.p.rooms[0].walls.map(w => w.length)) === '[3.6,2.8,3.6,2.8]' && /Контур сошёлся/.test(await page.textContent('.closure')), 'правка стены нажатием меняет и стену напротив', d.p.rooms[0].walls.map(w => w.length));
    page.answers = [false];
    await page.click('.wrow[data-i="1"]'); await edit(page, '12');
    d = await data(page);
    ok(dialogs.some(x => /меньше 30 см/.test(x)) && d.p.rooms[0].walls[1].length === 2.8, 'стена короче 30 см в окне правки записывается только после подтверждения', dialogs);
    await page.click('#ecancel');
    await page.click('[data-act="height"]'); await edit(page, '2,55');
    await page.click('[data-act="rename"]'); await edit(page, 'Кухня-столовая');
    await page.click('[data-act="addroom"]'); await edit(page, 'спальня 2');
    d = await data(page);
    ok(d.p.rooms[0].height === 2.55 && d.p.rooms[0].name === 'Кухня-столовая' && d.p.rooms[1] && d.p.rooms[1].name === 'Спальня 2', 'высота, название и новое помещение вводятся в большом окне', d.p.rooms.map(r => [r.name, r.height]));
    ok(!dialogs.some(x => /^prompt/.test(x)), 'маленьких системных окон ввода больше нет', dialogs);
    await page.click('.tab[data-room="0"]');
    await page.click('.x[data-act="delwall"][data-i="3"]');
    d = await data(page);
    ok(d.p.rooms[0].walls.length === 3 && d.p.rooms[0].autoRect === false && !(await page.$('.tag.auto')), 'после удаления стены метка «как стена» пропадает');
    await ctx.close(); }

  // ---------- файлы: повреждённый, пустой, подставной ----------
  { const {page, ctx, dialogs, errors} = await fresh();
    await say(page, KITCHEN);
    await page.setInputFiles('#file', file('bad2.obmer.json', {format: 'domoplan-obmer', name: 'Пустой'}));
    await page.waitForTimeout(300);
    ok(dialogs.some(d => /^alert: Это не файл обмера/.test(d)) && (await data(page)).p.rooms[0].name === 'Кухня', 'файл без помещений не заменяет текущий объект', dialogs);
    await page.setInputFiles('#file', file('bad1.obmer.json', {format: 'domoplan-obmer', version: 1, name: 'Чужой', rooms: [{id: 'r1', number: 1, name: 'Зал', height: 2.7, walls: [{length: 3, turn: 90}]}]}));
    await page.waitForTimeout(300);
    await page.reload();
    await say(page, ['стена 4']);
    ok(!errors.length && (await data(page)).p.name === 'Чужой' && /Стена 2/.test(await last(page)), 'файл без списков проёмов открывается и работает после перезагрузки', errors);
    await page.evaluate(() => localStorage.setItem('clockKey', 'SECRET-123'));
    await page.setInputFiles('#file', file('xss.obmer.json', {format: 'domoplan-obmer', version: 1, name: 'X', created: Date.now(), rooms: [{id: 'r1', number: '<img src=x onerror="window.__pwn=localStorage.getItem(\'clockKey\')">', name: '<img src=x onerror="window.__pwn=1">', height: 2.7, walls: [{length: '<img src=x onerror="window.__pwn=2">', openings: [{type: '<b>', width: '<img src=x onerror="window.__pwn=3">'}]}], works: [{name: '<img src=x onerror="window.__pwn=4">'}]}]}));
    await page.waitForTimeout(500);
    ok((await page.evaluate(() => window.__pwn || null)) === null, 'код из подставного файла не выполняется');
    await ctx.close(); }

  // ---------- открытие файла, «Мои объекты», пометка «не сохранено» ----------
  { const {page, ctx, dialogs} = await fresh();
    ok(await page.evaluate(() => document.querySelector('#unsaved').hidden), 'у пустого объекта пометки «не сохранено» нет');
    await say(page, KITCHEN);
    ok(await page.evaluate(() => !document.querySelector('#unsaved').hidden), 'после диктовки горит «не сохранено»');
    await say(page, ['готово']);
    ok(/Файл ещё не сохранён/.test(await last(page)), '«готово» напоминает про файл', await last(page));
    // имя файла берём из ссылки на скачивание: браузер проверок сам переименовывает файлы с русскими буквами
    await page.evaluate(() => { const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dlName = this.download; return c.call(this); }; });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#unsaved')]);
    const saved = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')), dlName = await page.evaluate(() => window.__dlName);
    ok(/^Объект .* \d{4}-\d\d-\d\d \d\d-\d\d\.obmer\.json$/.test(dlName), 'в имени файла есть дата и время', dlName);
    ok(saved.rooms[0].summary && saved.rooms[0].summary.floor === 9.52 && saved.rooms[0].summary.wallsNet === 33.48 && Array.isArray(saved.rooms[0].issues) && saved.totals && saved.totals.floor === 9.52, 'в файле есть готовые объёмы, замечания и итоги', saved.rooms[0].summary);
    ok(await page.evaluate(() => document.querySelector('#unsaved').hidden), 'после сохранения файла пометка гаснет');
    await say(page, ['стена 1', 'окно отступ 50 ширина 120 высота 140']);
    ok(await page.evaluate(() => !document.querySelector('#unsaved').hidden), 'после новой правки пометка загорается снова');
    // открываем сохранённый файл поверх
    await page.setInputFiles('#file', file('other.obmer.json', {format: 'domoplan-obmer', version: 1, name: 'Другой объект', created: '2026-01-02T03:04:05.000Z', rooms: [{id: 'a', number: 1, name: 'Зал', height: 2.5, walls: [], summary: {floor: 99}, issues: ['x']}], totals: {floor: 99}}));
    await page.waitForTimeout(300);
    ok(dialogs.some(d => /^confirm: Открыть «Другой объект»/.test(d)), 'открытие файла спрашивает подтверждение', dialogs);
    let d = await data(page), a = await arch(page);
    ok(d.p.name === 'Другой объект' && d.p.totals === undefined && d.p.rooms[0].summary === undefined && a.length === 1 && a[0].p.rooms[0].name === 'Кухня', 'прежний объект ушёл в «Мои объекты», итоги из файла не берутся на веру', [d.p.name, a.length]);
    ok(await page.evaluate(() => document.querySelector('#unsaved').hidden), 'только что открытый файл считается сохранённым');
    await page.reload();
    await page.click('[data-act="menu"]'); await page.click('[data-act="objects"]');
    const list = await page.textContent('#modal');
    ok(/Другой объект/.test(list) && /открыт сейчас/.test(list) && /помещений: 1 · не сохранён в файл/.test(list), 'список «Мои объекты» показывает текущий и прежний объект', list);
    await page.click('[data-act="objopen"]');
    d = await data(page); a = await arch(page);
    ok(d.p.rooms[0].name === 'Кухня' && d.p.rooms[0].walls[0].openings.length === 1 && a.length === 1 && a[0].p.name === 'Другой объект', 'прежний объект открывается из списка, текущий занимает его место', [d.p.name, a.map(x => x.p.name)]);
    ok(await page.evaluate(() => !document.querySelector('#unsaved').hidden), 'у возвращённого объекта пометка «не сохранено» сохранилась');
    await say(page, ['отмена']);
    d = await data(page); a = await arch(page);
    ok(d.p.name === 'Другой объект' && a.length === 1 && a[0].p.rooms[0].name === 'Кухня', '«отмена» после перехода возвращает прежний объект, и ни один не теряется', [d.p.name, a.map(x => x.p.name)]);
    await page.click('[data-act="menu"]'); await page.click('[data-act="objects"]'); await page.click('[data-act="objopen"]');
    await page.click('[data-act="menu"]'); await page.click('[data-act="new"]'); await edit(page, 'Квартира на Соборной');
    d = await data(page); a = await arch(page);
    ok(d.p.name === 'Квартира на Соборной' && !d.p.rooms.length && a.length === 2, '«Новый объект» не стирает прежний', a.map(x => x.p.name));
    await say(page, ['отмена']);
    ok((await data(page)).p.rooms[0] && (await data(page)).p.rooms[0].name === 'Кухня', '«отмена» возвращает прежний объект');
    a = await arch(page);
    ok(a.length === 1 && a[0].p.name === 'Другой объект', 'после «отмены» в списке нет ни пустого объекта, ни второй копии текущего', a.map(x => x.p.name));
    await page.click('[data-act="menu"]'); await page.click('[data-act="objects"]');
    await page.click('[data-act="objdel"] >> nth=0');
    ok((await arch(page)).length === 0 && (await data(page)).p.rooms[0].name === 'Кухня', 'объект удаляется из списка после подтверждения, текущий остаётся');
    await ctx.close(); }

  // ---------- поверх несохранённого обмера открыли старый файл того же объекта ----------
  { const {page, ctx} = await fresh();
    await say(page, KITCHEN);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#unsaved')]);
    const old = fs.readFileSync(await dl.path(), 'utf8');
    await say(page, ['стена 1', 'окно отступ 50 ширина 120 высота 140']);          // новая правка, в файл не сохранена
    await page.setInputFiles('#file', file('same.obmer.json', old)); await page.waitForTimeout(300);
    await say(page, ['стена 2', 'дверь отступ 10 ширина 80 высота 210']);           // правим и версию из файла
    await page.click('[data-act="menu"]'); await page.click('[data-act="new"]'); await edit(page, 'Следующий');
    let a = await arch(page);
    ok(a.length === 2 && a.some(x => x.p.rooms[0].walls[0].openings.length === 1) && a.some(x => x.p.rooms[0].walls[1].openings.length === 1), 'обе версии одного объекта остаются в «Моих объектах»', a.map(x => x.p.rooms[0].walls.map(w => w.openings.length)));
    await page.click('[data-act="menu"]'); await page.click('[data-act="objects"]');
    ok((await page.textContent('#modal')).match(/изменён \d\d\.\d\d\.\d{4} \d\d:\d\d/g).length === 2, 'у объектов в списке видно время последней правки', await page.textContent('#modal'));
    await page.click('[data-act="mclose"]');
    await say(page, ['отмена']);
    a = await arch(page); const d = await data(page);
    ok(d.p.rooms[0].walls[1].openings.length === 1 && a.length === 1 && a[0].p.rooms[0].walls[0].openings.length === 1, '«отмена» возвращает последнюю версию и не трогает другую', [a.length]);
    await ctx.close(); }

  // ---------- старая память без пометок и старый список объектов ----------
  { const {page, ctx, errors} = await fresh({}, () => {
      if (!localStorage.getItem('domoplan-obmer-v1')) {
        localStorage.setItem('domoplan-obmer-v1', JSON.stringify({p: {format: 'domoplan-obmer', version: 1, units: 'm', name: 'Старый', created: '2026-11-01T10:00:00.000Z', rooms: [{id: 'r1', number: 1, name: 'Кухня', height: 2.7, walls: [{length: 3, turn: 90, openings: [], items: []}, {length: 4, turn: 90, openings: [], items: []}, {length: 3, turn: 90, openings: [], items: []}, {length: 4, turn: 90, openings: [], items: []}], diagonals: [], notes: [], works: [], autoRect: true, shape: 'rect'}]}, room: 0}));
        localStorage.setItem('domoplan-obmer-v1-archive', JSON.stringify([{format: 'domoplan-obmer', version: 1, name: 'Из прежней версии', created: '2026-10-01T10:00:00.000Z', rooms: [{id: 'q', number: 1, name: 'Зал', walls: []}]}]));
      } });
    ok(!errors.length && await page.evaluate(() => !document.querySelector('#unsaved').hidden) && /Стена 1/.test(await page.textContent('#list')), 'обмер из прежней версии открывается и помечен как не сохранённый', errors);
    await page.click('[data-act="menu"]'); await page.click('[data-act="objects"]');
    ok(/Из прежней версии/.test(await page.textContent('#modal')), 'список объектов прежней версии читается');
    await ctx.close(); }

  // ---------- память телефона недоступна ----------
  { const {page, ctx, errors} = await fresh();
    await say(page, ['комната кухня', 'стена 3,40']);
    await page.evaluate(() => { Storage.prototype.setItem = function () { throw new DOMException('QuotaExceededError', 'QuotaExceededError'); }; });
    await say(page, ['стена 2,80']);
    ok(!errors.length && (await page.$$('.wrow')).length === 4 && /Не удалось записать в память телефона/.test(await page.textContent('#log')), 'сбой записи в память виден на экране, экран обновляется', errors);
    await ctx.close(); }

  // ---------- замечания: экран, вкладка, печать, таблица ----------
  { const {page, ctx} = await fresh();
    await say(page, ['комната кухня', 'стена 3', 'стена 4', 'стена 1 окно отступ 2,5 ширина 120', 'пять розеток', 'комната коридор', 'работа покраска', 'готово', 'кухня']);
    const iss = await page.textContent('.issues');
    ok(/Проверить \(3\)/.test(iss) && /не указана высота помещения/.test(iss) && /выходит за стену/.test(iss) && /нет высоты, откоса/.test(iss), 'блок «Проверить» на экране перечисляет замечания', iss);
    const tabs = await page.$$eval('#rooms .tab', l => l.map(e => e.textContent));
    ok(/⚠/.test(tabs[0]) && !/⚠/.test(tabs[1]), 'значок ⚠ стоит на вкладке помещения с замечаниями, а помещение без обмера не помечается', tabs);
    ok(/розетка × 5/.test(await page.textContent('#list')) && /Розетка5шт/.test(await page.textContent('#tot')), 'количество оборудования видно в списке и в итогах');
    await page.evaluate(() => { window.print = () => {}; });
    await page.click('[data-act="menu"]'); await page.click('[data-act="print"]');
    await page.waitForTimeout(300);
    const pr = await page.textContent('#print');
    ok(/Проверить: не указана высота помещения/.test(pr) && /выходит за стену/.test(pr) && /5 шт/.test(pr), 'замечания и количество попадают в печать');
    await page.evaluate(() => document.body.classList.remove('printing'));
    const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('[data-act="menu"]'); await page.click('[data-act="csv"]'); })()]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    ok(/ПРОВЕРИТЬ: не указана высота помещения/.test(csv) && /розетка;1;;;;;;5 шт/.test(csv), 'замечания и количество попадают в таблицу', csv.split('\r\n').filter(l => /ПРОВЕР|розет/.test(l)));
    ok(await page.evaluate(() => !document.querySelector('#unsaved').hidden), 'выгрузка таблицы не гасит пометку «не сохранено» (файлом обмера она не считается)');
    await ctx.close(); }

  // ---------- удаление голосом и «да» ----------
  { const {page, ctx} = await fresh();
    await say(page, KITCHEN.concat(['стена 1 окно отступ 40 ширина 1,20 высота 1,40', 'окно отступ 2 ширина 80 высота 1,40', 'удалить окно 1']));
    ok(/Удалено: окно 1 на стене 1/.test(await last(page)) && (await data(page)).p.rooms[0].walls[0].openings.length === 1, '«удалить окно 1» удаляет названное окно', await last(page));
    await say(page, ['отмена']);
    ok((await data(page)).p.rooms[0].walls[0].openings.length === 2, '«отмена» возвращает удалённое');
    await say(page, ['удалить стену 1']);
    ok(/Скажите «да»/.test(await last(page)) && (await data(page)).p.rooms[0].walls.length === 4, 'стена с проёмами не удаляется без подтверждения', await last(page));
    await say(page, ['да']);
    ok((await data(page)).p.rooms[0].walls.length === 3, 'после «да» стена удалена');
    await say(page, ['прочитай комнату']);
    ok(/Кухня: высота 2,70\. Стена 1: 2,80/.test(await last(page)), '«прочитай комнату» перечисляет записанное', await last(page));
    await ctx.close(); }

  // ---------- подставной голос: эхо ответа, фраза поверх ответа, экран не гаснет ----------
  { const {page, ctx} = await fresh({}, () => {
      window.__wake = [];
      try { Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: t => { window.__wake.push(t); return Promise.resolve({release: () => { window.__wake.push('release'); return Promise.resolve(); }}); }}}); } catch (e) {}
      window.__spoken = []; window.__speaking = false;
      window.SpeechSynthesisUtterance = function (t) { this.text = t; };
      const synth = {get speaking() { return window.__speaking; }, cancel() { window.__speaking = false; }, speak(u) { window.__spoken.push(u.text); window.__speaking = true; window.__u = u; }};
      try { Object.defineProperty(window, 'speechSynthesis', {configurable: true, value: synth}); } catch (e) {}
      window.__endSpeech = () => { window.__speaking = false; if (window.__u && window.__u.onend) window.__u.onend(); };
      function SR() { window.__rec = this; } SR.prototype.start = function () {}; SR.prototype.stop = function () { if (this.onend) this.onend(); };
      window.webkitSpeechRecognition = SR; window.SpeechRecognition = SR;
      window.__say = (t, alts) => { const r = [{transcript: t}].concat((alts || []).map(x => ({transcript: x}))); r.isFinal = true; window.__rec.onresult({resultIndex: 0, results: [r]}); };
    });
    await page.click('#mic');
    ok((await page.evaluate(() => window.__wake))[0] === 'screen', 'при включении микрофона экран просят не гаснуть');
    await page.evaluate(() => { window.__say('комната кухня'); window.__endSpeech(); window.__say('стена 3,40'); });
    // программа ещё произносит «Стена 1, 3 40» — микрофон слышит её же ответ
    await page.evaluate(() => window.__say('стена 1 3:40'));
    let d = await data(page);
    ok(d.p.rooms[0].walls.length === 1 && /совпало с ответом программы/.test(await page.textContent('#interim')), 'собственный ответ программы не записывается второй раз', await page.textContent('#interim'));
    // обмерщик говорит следующую стену поверх ответа
    await page.evaluate(() => window.__say('стена 2,80'));
    d = await data(page);
    ok(d.p.rooms[0].walls.length === 4, 'фраза, сказанная поверх ответа программы, записывается', d.p.rooms[0].walls.map(w => w.length));
    await page.evaluate(() => { window.__say('работа'); window.__endSpeech(); window.__say('покраска стен'); });
    await page.evaluate(() => window.__say('записал'));
    d = await data(page);
    ok(d.p.rooms[0].works.length === 1, 'ответ «Записал» не попадает в список работ', d.p.rooms[0].works);
    await page.evaluate(() => { window.__endSpeech(); });
    await page.waitForTimeout(2700);
    await page.evaluate(() => window.__say('шпаклёвка сорок', ['сорок']));
    d = await data(page);
    ok(d.p.rooms[0].works.length === 2 && /Шпакл.вка сорок/.test(d.p.rooms[0].works[1].name), 'в списке работ берётся первый вариант распознавания', d.p.rooms[0].works);
    await page.click('#mic');
    ok(!(await page.$('.wmode')) && (await page.evaluate(() => window.__wake)).indexOf('release') > 0, 'выключение микрофона убирает надпись «Список работ» и отпускает экран');
    await ctx.close(); }

  // ---------- голос без сети скачивается заранее ----------
  { const {page, ctx} = await fresh();
    await page.route('**/model/**', r => r.fulfill({status: 200, contentType: 'application/gzip', body: Buffer.alloc(300000, 7)}));
    await page.click('[data-act="menu"]');
    await page.waitForFunction(() => /Скачать голос/.test(document.querySelector('#getvoice').textContent));
    await page.click('#getvoice');
    await page.waitForFunction(() => /скачан/.test(document.querySelector('#getvoice').textContent), null, {timeout: 60000});
    const keys = await page.evaluate(() => caches.open('obmer-big').then(c => c.keys()).then(k => k.map(r => r.url.replace(/^.*\/(vendor|model)\//, '$1/')).sort()));
    ok(keys.length === 3 && keys[0] === 'model/vosk-model-small-ru.tar.gz' && keys[1] === 'vendor/obmer-words-1.js' && keys[2] === 'vendor/vosk.js', 'кнопка скачивает модель, библиотеку и словарь в кэш', keys);
    const w = await page.evaluate(() => new Promise(res => { const s = document.createElement('script'); s.src = 'vendor/obmer-words-1.js'; s.onload = () => res(String(window.OBMER_WORDS || '').split(' ').length); s.onerror = () => res(0); document.head.appendChild(s); }));
    ok(w > 500, 'словарь голоса без сети лежит отдельным файлом', w);
    await ctx.close(); }

  // ---------- работа без сети: офлайн-сервис обслуживает только «Обмер» ----------
  { const {page, ctx} = await fresh({serviceWorkers: 'allow'});
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout: 20000});
    await page.evaluate(async () => { for (let i = 0; i < 5; i++) await fetch('clock/index.html?t=' + i).catch(() => {}); });
    const keys = await page.evaluate(() => caches.open('obmer-v3').then(c => c.keys()).then(k => k.map(r => new URL(r.url).pathname)));
    ok(keys.every(k => !/clock/.test(k)) && keys.length <= 6, 'запросы соседних программ не попадают в кэш «Обмера»', keys);
    await say(page, ['комната кухня', 'стена 3']);
    await ctx.setOffline(true);
    await page.reload();
    ok(/Стена 1/.test(await page.textContent('#list')), 'без сети страница открывается, обмер на месте');
    const clock = await page.evaluate(() => fetch('clock/index.html?offline=1').then(r => r.text()).then(t => /ДомоПлан Обмер/.test(t) ? 'obmer' : 'clock').catch(() => 'нет ответа'));
    ok(clock !== 'obmer', 'без сети запрос часов не получает страницу «Обмера»', clock);
    await ctx.close(); }

  await browser.close();
})().catch(e => { console.log('FAIL скрипт упал: ' + (e && e.stack || e)); process.exit(1); });
