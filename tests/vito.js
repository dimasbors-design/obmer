// «Вито 638» в браузере: схемы и блоки предохранителей на телефоне и ПК, подсветка связей, карточка, вопросы и описание поломки, поиск, номер детали и чтение его с фото, работа без сети.
const {chromium} = require('playwright');
const BASE = process.env.VITO_BASE || 'http://127.0.0.1:8765', SHOTS = process.env.SHOTS || '/tmp', U = BASE + '/vito/';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ': ' + JSON.stringify(x))); };
const VIEWS = ['fuel', 'air', 'vac', 'sens', 'elec', 'mech', 'ein', 'elub', 'ewat', 'eblt', 'eexh', 'fseat', 'fdash', 'fcol', 'relay', 'light', 'cab', 'lock', 'win', 'wip', 'heat', 'ac', 'snd', 'fsus', 'rsus', 'steer', 'brk', 'hbr', 'clu', 'shft', 'gbox', 'drv', 'bfr', 'bdr', 'bsl', 'brr', 'bfrm', 'bwat', 'absv'];
// надписи не вылезают из коробок, страница не ездит вбок
const fit = () => {
  const e = [];
  document.querySelectorAll('.nd').forEach(b => { const r = b.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(b.querySelector('span')); const s = rg.getBoundingClientRect(); if (!s.width) return;
    if (s.left < r.left || s.right > r.right || s.top < r.top || s.bottom > r.bottom) e.push(b.dataset.id); });
  document.querySelectorAll('.subs').forEach(b => { if (b.scrollWidth > b.clientWidth + 1) e.push('вкладки'); });
  if (document.documentElement.scrollWidth > innerWidth) e.push('вбок'); return e;
};
(async () => {
  const b = await chromium.launch(), errs = [];
  const watch = p => { p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); return p; };

  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [1024, 700], [1366, 768], [1920, 1080]]) {
    const c = await b.newContext({viewport: {width: w, height: h}, isMobile: w < 800, hasTouch: w < 800, serviceWorkers: 'block'}), p = watch(await c.newPage()), e = [];
    await p.goto(U);
    for (const v of VIEWS) { if (['mech', 'fseat', 'light', 'win', 'fsus', 'clu', 'bfr'].includes(v)) await p.click('[data-grp=' + v + ']'); else await p.click('[data-view=' + v + ']'); await p.waitForSelector('.on[data-view=' + v + ']'); (await p.evaluate(fit)).forEach(x => e.push(v + ' ' + x)); }
    ok('надписи помещаются, ' + w + '×' + h, !e.length, e);
    await c.close();
  }

  // стрелки у названия: прошлое место открывается таким, каким его оставили
  for (const [w, h, frame] of [[390, 844], [1366, 768], [1366, 768, 1]]) { // третий раз внутри чужой страницы, как в пробе
    const c = await b.newContext({viewport: {width: w, height: h}, serviceWorkers: 'block'}), top = watch(await c.newPage()), e = []; let a = top;
    if (frame) { await top.goto(BASE + '/vito/manifest.webmanifest'); await top.setContent('<body style="margin:0"><iframe sandbox="allow-scripts allow-same-origin" src="' + U + '" style="border:0;width:100vw;height:100vh"></iframe>'); a = await (await top.waitForSelector('iframe')).contentFrame(); await a.waitForSelector('.nd'); }
    const must = async (n, f, x) => { await a.waitForTimeout(150); if (!await a.evaluate(f, x)) e.push(n); };
    const title = t => (document.querySelector('#card h2') || {}).textContent === t, back = '[data-hist="-1"]', fwd = '[data-hist="1"]';
    if (!frame) await a.goto(U); await must('вначале обе неактивны', () => [...document.querySelectorAll('#hist button')].every(x => x.ariaDisabled === 'true'));
    await a.click(back, {force: true}); await must('некуда идти: есть подсказка', () => /Назад пока некуда/.test(document.getElementById('tip').innerText)); await a.click('[data-id=rail]'); await must('подсказка ушла', () => getComputedStyle(document.getElementById('tip')).display === 'none'); await a.click('#card .lk[data-n=hpump]'); if (w < 800) await a.click('#big');
    await must('на развёрнутой карточке стрелка не закрыта', () => { const r = document.querySelector('[data-hist="-1"]').getBoundingClientRect(); return !!document.elementFromPoint(r.x + 22, r.y + 21).closest('#hist'); });
    await a.click(back); await must('назад на прошлую карточку', title, 'Топливная рампа (ТКВД)');
    await a.click(back); await must('назад на схему', () => !document.querySelector('.nd.sel') && document.querySelector('[data-hist="-1"]').ariaDisabled === 'true');
    await a.click(fwd); await a.click(fwd); await must('вперёд до последней', () => /ТНВД/.test(document.querySelector('#card h2').textContent) && document.querySelector('[data-hist="1"]').ariaDisabled === 'true');
    if (w < 800) await a.click('#cls'); await a.click('[data-tab=sym]'); await a.click('[data-sym=nostart]'); await a.click('[data-ans="0"]'); const step = await a.textContent('main');
    await a.click('[data-tab=list]'); await a.click(back); await must('вопросы на том же шаге', s => document.querySelector('main').textContent === s, step);
    await a.fill('#q', 'расходомер'); await a.click('.res[data-n=b39]'); if (w < 800) await a.click('#cls'); await a.click('[data-tab=map]'); await a.click(back);
    await must('поиск вернулся вместе с запросом', () => document.getElementById('q').value === 'расходомер' && !!document.querySelector('.res[data-n=b39]'));
    await a.click('#clr'); await a.click('[data-tab=map]'); await must('новое место отменяет «вперёд»', () => document.querySelector('[data-hist="1"]').ariaDisabled === 'true');
    ok('стрелки «назад» и «вперёд», ' + w + '×' + h + (frame ? ' внутри чужой страницы' : ''), !e.length, e); await c.close();
  }

  // телефон
  const pc = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = watch(await pc.newPage());
  await p.goto(U);
  ok('открывается на схеме «Топливо», 12 деталей', await p.locator('.nd').count() === 12);
  ok('подсказка на телефоне видна сразу, над кнопками', await p.evaluate(() => Math.abs(document.getElementById('info').getBoundingClientRect().bottom - document.querySelector('nav').getBoundingClientRect().top) < 3));
  await p.tap('[data-id=y74]'); await p.waitForSelector('#card.on'); await p.waitForTimeout(500);
  ok('карточка регулятора открыта', /Регулятор давления топлива/.test(await p.textContent('#card')));
  ok('горят его соседи и только они', (await p.$$eval('.nd.on', a => a.map(x => x.dataset.id).sort().join())) === 'a53,b30,rail,y74');
  ok('деталь видна над карточкой', await p.evaluate(() => { const n = document.querySelector('.nd.sel').getBoundingClientRect(), c = document.querySelector('#card').getBoundingClientRect(), h = document.querySelector('header').getBoundingClientRect(); return n.top >= h.bottom - 1 && n.bottom <= c.top + 1; }));
  await p.screenshot({path: SHOTS + '/vito-phone.png'});
  await p.tap('#card .fl summary');
  ok('в поломке есть проверка, исправление и источник', await p.evaluate(() => { const t = document.querySelector('#card .fl[open]').innerText; return /Как проверить/.test(t) && /Как исправить/.test(t) && /Откуда/.test(t); }));
  await p.tap('#big'); ok('карточка разворачивается', await p.locator('#card.full').count() === 1);
  await p.goBack(); await p.waitForTimeout(100); ok('«назад» закрывает карточку', await p.locator('#card.on').count() === 0);
  await p.tap('[data-id=rail]'); await p.tap('#card .lk[data-n=hpump]'); await p.waitForTimeout(100);
  ok('по связи переходим к соседу', /Насос высокого давления/.test(await p.textContent('#card h2')));
  await p.tap('#cls'); await p.tap('[data-tab=list]'); await p.waitForSelector('.res');
  ok('в списке все узлы', await p.locator('.res[data-n]').count() === await p.evaluate(() => Object.keys(VITO.nodes).length));
  await p.tap('[data-g=colors]'); await p.waitForSelector('[data-w=ge]'); await p.tap('[data-w=ge]');
  ok('цвета проводов: 12 образцов и список, где есть жёлтый', await p.locator('.cw button').count() === 12 && await p.locator('.wl[data-n=lpas]').count() === 1);
  await p.tap('.wl[data-n=lpas]'); await p.waitForSelector('#card.on'); await p.tap('#big');
  ok('у замка пассажира есть контакты с цветом и проверка тестером', await p.evaluate(() => { const t = document.querySelector('#card').innerText; return /X55\/1/.test(t) && /жёлтый с чёрной полосой, ge\/sw/.test(t) && /Проверка тестером/.test(t) && document.querySelectorAll('#card .wr').length === 4; }));
  await p.tap('[data-j=t]'); await p.waitForTimeout(700); ok('кнопка «Проверка» листает карточку к проверке', await p.evaluate(() => { const a = document.getElementById('j-t').getBoundingClientRect().top - document.querySelector('#card .pb').getBoundingClientRect().top; return a >= 0 && a < 120; }));
  await p.tap('#cls'); await p.waitForTimeout(100); ok('карточка закрылась, таблица цветов на месте', await p.locator('.cw').count() === 1);
  await p.tap('.btn[data-tab=list]'); await p.waitForSelector('.res[data-n]');
  await p.tap('.res[data-n=b71]'); await p.tap('#card .chip[data-v=sens]'); await p.waitForSelector('.views .on[data-view=sens]');
  ok('«на схемах» открывает нужную схему с деталью', await p.locator('.nd.sel[data-id=b71]').count() === 1);
  await p.tap('#cls');

  // предохранители, описание своими словами, номер детали
  await p.tap('[data-tab=map]'); await p.tap('[data-grp=fseat]'); await p.waitForSelector('.on[data-view=fseat]');
  ok('блок под сиденьем: 36 мест и два больших', await p.locator('.sl').count() === 38);
  await p.tap('.subs [data-view=fdash]'); await p.waitForSelector('.on[data-view=fdash]'); await p.tap('[data-id=dash4]'); await p.waitForSelector('#card.on'); await p.waitForTimeout(600);
  ok('карточка предохранителя замка: 15 А совпадает с заводским листом, виден цвет провода', /15\sА, совпадает с заводским листом/.test(await p.textContent('#card')) && /красный с белой полосой, rt\/ws/.test(await p.textContent('#card')));
  ok('выбранный предохранитель виден над карточкой', await p.evaluate(() => document.querySelector('.sl.sel').getBoundingClientRect().bottom <= document.querySelector('#card').getBoundingClientRect().top + 1));
  await p.screenshot({path: SHOTS + '/vito-fuse.png'});
  await p.tap('#card .chip[data-n=lock]'); await p.waitForSelector('.views .on[data-view=lock]');
  ok('от предохранителя к блоку замка, там оба предохранителя', await p.locator('#card .lk[data-n=dash4]').count() === 1 && await p.locator('#card .lk[data-n=col4]').count() === 1);
  await p.tap('#cls'); await p.tap('[data-tab=sym]'); await p.waitForSelector('#say'); await p.fill('#say', 'при заводе машины центральный замок закрывается и вновь открывается');
  ok('описание своими словами: сначала сигнализация, потом провода', (await p.$$eval('#said .fl', a => a.slice(0, 2).map(x => x.dataset.f).join())) === 'lext,lwire');
  await p.screenshot({path: SHOTS + '/vito-say.png'});
  await p.fill('#say', 'купил арбуз на рынке'); ok('непонятное описание: честный ответ', /Похожей поломки в каталоге нет/.test(await p.textContent('#said')));
  await p.fill('#say', 'не работает прикуриватель'); await p.tap('#said .lk[data-n=col8]'); await p.waitForSelector('#card.on');
  ok('предохранитель прикуривателя открывается из описания', /Прикуриватель, свет салона, 20/.test(await p.textContent('#card h2'))); await p.tap('#cls');
  await p.waitForSelector('#say'); ok('описание не пропало после карточки', await p.inputValue('#say') === 'не работает прикуриватель');
  await p.tap('[data-tab=list]'); await p.waitForSelector('#pn'); await p.fill('#pn', 'А638 730 03 35');
  ok('номер детали: шесть ссылок с правильным номером', await p.locator('.shops a').count() === 6 && (await p.$$eval('.shops a', a => a.every(x => x.href.includes('6387300335')))));
  const label = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#e9e9e4'; g.fillRect(0, 0, 1200, 900); g.fillStyle = '#111'; g.font = 'bold 46px Arial'; g.fillText('A 638 540 12 17', 420, 440); g.font = '30px Arial'; g.fillText('Mercedes-Benz', 420, 380); return c.toDataURL('image/png').split(',')[1]; });
  await p.setInputFiles('#pf', {name: 'l.png', mimeType: 'image/png', buffer: Buffer.from(label, 'base64')}); await p.waitForSelector('#pc');
  const cb = await p.locator('#pc').boundingBox(); await p.locator('#pc').tap({position: {x: cb.width * .5, y: cb.height * .47}}); await p.waitForFunction(() => /Прочитано|не прочитался|не загрузилась/.test(document.querySelector('#ps').textContent), null, {timeout: 30000});
  const got = await p.$$eval('#ps .chip', a => a.map(x => x.textContent)); ok('номер с наклейки читается с фото', got.includes('A 638 540 12 17'), [got, await p.textContent('#ps')]);
  if (got.length) { await p.tap('#ps .chip'); ok('прочитанный номер встаёт в поле', await p.inputValue('#pn') === got[0]); }
  await p.screenshot({path: SHOTS + '/vito-part.png', fullPage: false});

  await p.tap('[data-tab=sym]'); await p.tap('[data-sym=power]'); await p.tap('[data-ans="0"]'); await p.tap('[data-ans="0"]');
  ok('вопросы доводят до причин по порядку', /^1\. Лопнул/.test(await p.textContent('.fl summary b')) && await p.locator('.page .fl').count() === 5);
  await p.tap('[data-back]'); ok('назад на вопрос', /Когда пропадает снова/.test(await p.textContent('.q h3')));
  await p.fill('#q', 'cnfhnth'); ok('поиск в чужой раскладке', /Понял как «стартер»/.test(await p.textContent('#main')) && await p.locator('.res[data-n=starter]').count() === 1);
  await p.fill('#q', 'P1187'); ok('поиск по коду ошибки', await p.locator('.fl').count() >= 2);
  await p.fill('#q', 'A6387300335'); ok('номер детали в общем поиске', await p.locator('.shops a').count() === 6);
  await p.fill('#q', 'ъъъ'); ok('ничего не нашлось: подсказка', /Попробуйте одно слово/.test(await p.textContent('#main')));
  await p.tap('#clr'); await p.tap('[data-tab=map]'); await p.tap('#help'); ok('справка открывается', /Откуда данные/.test(await p.textContent('#ov'))); ok('в справке видна версия', /Версия \d+ от \d\d\.\d\d\.\d{4}/.test(await p.innerText('#ovb p')) && await p.locator('#ovb p').first().evaluate(e => e.getBoundingClientRect().top >= 0)); await p.tap('#ovc');

  // без сети
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, {timeout: 8000}); await pc.setOffline(true); await p.reload();
  ok('работает без интернета', await p.locator('.nd').count() >= 8); await pc.setOffline(false); await pc.close();

  // компьютер
  const dc = await b.newContext({viewport: {width: 1366, height: 768}, serviceWorkers: 'block'}), d = watch(await dc.newPage());
  await d.goto(U + '#v-air');
  await d.hover('[data-id=turbo]'); await d.waitForTimeout(250);
  ok('наведение: карточка справа и подсветка', /Турбина/.test(await d.textContent('#card h2')) && (await d.$$eval('.nd.on', a => a.map(x => x.dataset.id).sort().join())) === 'b39,cooler,exh,turbo,turboact');
  await d.screenshot({path: SHOTS + '/vito-pc.png'});
  await d.click('[data-id=turbo]'); await d.hover('[data-id=egr]'); await d.waitForTimeout(250);
  ok('закреплённая карточка не меняется, а подсветка следует за мышью', /Турбина/.test(await d.textContent('#card h2')) && await d.locator('.nd.on[data-id=intake]').count() === 1);
  await d.keyboard.press('Escape'); await d.mouse.move(5, 760); await d.waitForTimeout(250);
  await d.click('[data-view=elec]'); await d.waitForSelector('.views .on[data-view=elec]');
  await d.evaluate(() => { const t = document.querySelector('.wires g[data-k="batt>starter"] .tap'); t.dispatchEvent(new PointerEvent('pointerover', {bubbles: true, pointerType: 'mouse'})); });
  ok('наведение на провод объясняет его', /Аккумулятор → Стартер.*клемму 30/.test(await d.textContent('#info')), await d.textContent('#info'));
  for (const [w, h] of [[1024, 700], [1188, 731], [1366, 768], [1920, 1080]]) {
    await d.setViewportSize({width: w, height: h}); const e = [];
    for (const v of VIEWS) {
      if (['mech', 'fseat', 'light', 'win', 'fsus', 'clu', 'bfr'].includes(v)) await d.click('[data-grp=' + v + ']'); else await d.click('[data-view=' + v + ']'); await d.waitForSelector('.on[data-view=' + v + ']');
      const over = await d.evaluate(() => { const m = document.querySelector('main'); return m.scrollHeight - m.clientHeight; }); if (over > 1) e.push(v + ' не помещается на ' + over);
    }
    const part = await d.evaluate(() => document.querySelector('#card').offsetWidth / innerWidth); if (part < .5) e.push('описанию отдано только ' + Math.round(part * 100) + '%');
    ok('схемы целиком на экране, описанию половина окна, ' + w + '×' + h, !e.length, e);
  }
  // ходовая: проверяют руками, поэтому вместо «тестером» свои таблицы
  const hc = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, serviceWorkers: 'block'}), hp = watch(await hc.newPage());
  await hp.goto(U + '#n-fball'); await hp.waitForSelector('#card.on');
  ok('у шаровой «Как проверить» без слова «тестер»', await hp.evaluate(() => { const t = document.querySelector('#card').innerText; return /Как проверить/.test(t) && !/тестер/i.test(t) && /162 Нм/.test(t) && /Ехать нельзя/.test(t); }));
  await hp.tap('#card .chip[data-g=torq]'); await hp.waitForSelector('.gd'); ok('из карточки открываются моменты затяжки', /Гайка ступицы\s+435/.test(await hp.innerText('main')));
  await hp.goto(U + '#s-knock'); await hp.reload(); await hp.waitForSelector('[data-ans]'); await hp.tap('[data-ans="0"]'); await hp.tap('[data-ans="0"]');
  ok('стук на кочках спереди: первыми стойки стабилизатора', /^1\. Разбиты стойки стабилизатора/.test(await hp.innerText('main .fl summary >> nth=0')));
  await hp.goto(U + '#n-cslave'); await hp.reload(); await hp.waitForSelector('#card.on');
  ok('у выжимного «Как проверить» и номера рядом', await hp.evaluate(() => { const t = document.querySelector('#card').innerText; return /Как проверить/.test(t) && !/тестер/i.test(t) && /со снятой коробкой/.test(t) && !!document.querySelector('#card .chip[data-g=gnum]'); }));
  await hp.tap('#card .chip[data-g=gbleed]'); await hp.waitForSelector('.gd'); ok('из карточки открывается прокачка сцепления', /20–25 раз/.test(await hp.innerText('main')));
  await hp.goto(U + '#s-gear'); await hp.reload(); await hp.waitForSelector('[data-ans]'); await hp.tap('[data-ans="2"]');
  ok('задняя не включается: первым ползун переходного рычага', /^1\. Стёрся ползун/.test(await hp.innerText('main .fl summary >> nth=0')));
  await hp.goto(U + '#n-lonj'); await hp.reload(); await hp.waitForSelector('#card.on');
  ok('у лонжеронов предупреждение и таблица, где искать ржавчину', await hp.evaluate(() => { const t = document.querySelector('#card').innerText; return /не ездить/.test(t) && !/тестер/i.test(t) && !!document.querySelector('#card .chip[data-g=brust]'); }));
  await hp.goto(U + '#n-sroll'); await hp.reload(); await hp.waitForSelector('#card .chip[data-g=bsadj]'); await hp.tap('#card .chip[data-g=bsadj]'); await hp.waitForSelector('.gd');
  ok('из ролика открывается регулировка сдвижной двери', /7 ± 1 мм/.test(await hp.innerText('main')));
  await hp.goto(U + '#s-wet'); await hp.reload(); await hp.waitForSelector('[data-ans]'); await hp.tap('[data-ans="0"]'); await hp.waitForTimeout(150); await hp.tap('[data-ans="0"]');
  ok('вода по центру: первым водосток под стеклом', /^1\. Забит водосток/.test(await hp.innerText('main .fl summary >> nth=0')));
  await hc.close();
  ok('ошибок на странице нет', !errs.length, errs);
  await b.close(); process.exit(bad ? 1 : 0);
})();
