// «Вито 638» в браузере: схемы на телефоне и ПК, подсветка связей, карточка, вопросы «что случилось», поиск, работа без сети.
const {chromium} = require('playwright');
const BASE = process.env.VITO_BASE || 'http://127.0.0.1:8765', SHOTS = process.env.SHOTS || '/tmp', U = BASE + '/vito/';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ': ' + JSON.stringify(x))); };
const VIEWS = ['fuel', 'air', 'vac', 'sens', 'elec', 'mech'];
// надписи не вылезают из коробок, страница не ездит вбок
const fit = () => {
  const e = [];
  document.querySelectorAll('.nd').forEach(b => { const r = b.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(b.querySelector('span')); const s = rg.getBoundingClientRect();
    if (s.left < r.left || s.right > r.right || s.top < r.top || s.bottom > r.bottom) e.push(b.dataset.id); });
  if (document.documentElement.scrollWidth > innerWidth) e.push('вбок'); return e;
};
(async () => {
  const b = await chromium.launch(), errs = [];
  const watch = p => { p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); return p; };

  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [1024, 700], [1366, 768], [1920, 1080]]) {
    const c = await b.newContext({viewport: {width: w, height: h}, isMobile: w < 800, hasTouch: w < 800, serviceWorkers: 'block'}), p = watch(await c.newPage()), e = [];
    await p.goto(U);
    for (const v of VIEWS) { await p.click('[data-view=' + v + ']'); await p.waitForSelector('.views .on[data-view=' + v + ']'); (await p.evaluate(fit)).forEach(x => e.push(v + ' ' + x)); }
    ok('надписи помещаются, ' + w + '×' + h, !e.length, e);
    await c.close();
  }

  // телефон
  const pc = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = watch(await pc.newPage());
  await p.goto(U);
  ok('открывается на схеме «Топливо», 12 деталей', await p.locator('.nd').count() === 12);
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
  ok('в списке все узлы', await p.locator('.res').count() === await p.evaluate(() => Object.keys(VITO.nodes).length));
  await p.tap('.res[data-n=b71]'); await p.tap('#card .chip[data-v=sens]'); await p.waitForSelector('.views .on[data-view=sens]');
  ok('«на схемах» открывает нужную схему с деталью', await p.locator('.nd.sel[data-id=b71]').count() === 1);
  await p.tap('#cls');

  await p.tap('[data-tab=sym]'); await p.tap('[data-sym=power]'); await p.tap('[data-ans="0"]'); await p.tap('[data-ans="0"]');
  ok('вопросы доводят до причин по порядку', /^1\. Лопнул/.test(await p.textContent('.fl summary b')) && await p.locator('.page .fl').count() === 5);
  await p.tap('[data-back]'); ok('назад на вопрос', /Когда пропадает снова/.test(await p.textContent('.q h3')));
  await p.fill('#q', 'cnfhnth'); ok('поиск в чужой раскладке', /Понял как «стартер»/.test(await p.textContent('#main')) && await p.locator('.res[data-n=starter]').count() === 1);
  await p.fill('#q', 'P1187'); ok('поиск по коду ошибки', await p.locator('.fl').count() >= 2);
  await p.fill('#q', 'ъъъ'); ok('ничего не нашлось: подсказка', /Попробуйте одно слово/.test(await p.textContent('#main')));
  await p.tap('#clr'); await p.tap('[data-tab=map]'); await p.tap('#help'); ok('справка открывается', /Откуда данные/.test(await p.textContent('#ov'))); await p.tap('#ovc');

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
  ok('схема помещается на экран компьютера', await d.evaluate(() => { const m = document.querySelector('main'); return m.scrollHeight <= m.clientHeight + 2; }));
  ok('ошибок на странице нет', !errs.length, errs);
  await b.close(); process.exit(bad ? 1 : 0);
})();
