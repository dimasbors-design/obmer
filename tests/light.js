// Свет, батарея и справка на часах iPad (site/clock) и на панели Redmi (site/panel).
// Модуль инвертора, ноутбук и сайт подставные; время в браузере стоит на 10:17.
const {chromium} = require('playwright'), zlib = require('zlib'), path = require('path');
const SITE = 'http://localhost:8765', SHOTS = process.env.SHOTS || '.';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== undefined && !c ? ' → ' + JSON.stringify(x) : '')); };
const NOW = new Date('2026-12-23T10:17:00+02:00');
const day = (d, off) => ({date: d, slots: Array.from({length: 24}, (_, h) => off.includes(h) ? 1 : 0)});
const sched = (off, x) => ({group: '4.2', source_updated_at: '2026-12-23T10:10:00', days: [day('2026-12-23', off), {date: '2026-12-24', slots: null}], ...x});
const bmp = (w, h) => { const row = (w + 31 >> 5) * 4, b = Buffer.alloc(62 + row * h); b.write('BM'); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(62, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(w, 18); b.writeInt32LE(h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(1, 28); b.writeUInt32LE(2, 46); return b; };
const crcT = Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
const png = s => { const raw = Buffer.from(s), len = Buffer.alloc(4); len.writeUInt32BE(raw.length); const w = 64, h = Math.ceil((raw.length + 4) / 192), d = Buffer.concat([len, raw], w * h * 3), rows = [];
  for (let i = 0; i < h; i++) rows.push(Buffer.from([0]), d.subarray(i * 192, i * 192 + 192));
  const ch = (t, x) => { const a = Buffer.concat([Buffer.from(t), x]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(x.length); c.writeUInt32BE(crc(a)); return Buffer.concat([l, a, c]); };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hd), ch('IDAT', zlib.deflateSync(Buffer.concat(rows))), ch('IEND', Buffer.alloc(0))]); };

(async () => {
  const b = await chromium.launch();
  // o: grid, pct, load, mins — инвертор (null — модуль молчит); site — график на сайте; lap — график с ноутбука (null — выключен)
  async function open(kind, o) {
    const c = await b.newContext({viewport: kind === 'clock' ? {width: 768, height: 1004} : {width: 640, height: 360}, hasTouch: true, timezoneId: 'Europe/Kyiv', deviceScaleFactor: 2});
    const p = await c.newPage(), asked = []; p.errs = []; p.asked = asked; p.on('pageerror', e => p.errs.push(e.message));
    await p.clock.install({time: NOW});
    const img = (r, buf, t) => r.fulfill({status: 200, contentType: t || 'image/bmp', headers: {'Access-Control-Allow-Origin': '*'}, body: buf});
    await p.route(/10\.0\.1\.9|esp-inverter2/, r => o.inv === null ? r.abort() : /p\.bmp/.test(r.request().url()) ? img(r, bmp(10 + o.pct + (o.grid ? 200 : 0), 1 + o.load / 10)) : img(r, bmp(o.mins === null ? 1 : 2 + o.mins, 1)));
    await p.route(/:8088\//, r => { const u = r.request().url(); if (!o.lap) return r.abort();
      if (/s\.bmp/.test(u)) return img(r, bmp(1, 1)); if (/power\.png/.test(u)) return img(r, png(JSON.stringify(o.lap)), 'image/png');
      if (/power\.json/.test(u)) return img(r, JSON.stringify(o.lap), 'application/json'); if (/p\.bmp|r\.bmp/.test(u)) return img(r, bmp(1, 1));
      if (/inv\.json/.test(u)) return img(r, JSON.stringify({fresh: false, pct: null, err: 'инвертор не отвечает'}), 'application/json'); return r.abort(); });
    await p.route(/:8091\//, r => r.abort());
    await p.route(/\/clock\/power[^?]*\.json/, r => { asked.push(new URL(r.request().url()).pathname); o.site ? r.fulfill({json: o.site}) : r.fulfill({status: 404, body: ''}); });
    await p.route(/\/clock\/(weather|alerts|news)\.json/, r => r.fulfill({json: /weather/.test(r.request().url()) ? {current_weather: {temperature: -2, weathercode: 71, time: '2026-12-23T10:00'}, daily: {temperature_2m_min: [-4], temperature_2m_max: [1]}} : /alerts/.test(r.request().url()) ? {u: +NOW, a: {}, vp: []} : {items: []}}));
    if (o.queue) await p.addInitScript(q => localStorage.setItem('clockQueue', q), o.queue);
    await p.goto(SITE + (kind === 'clock' ? '/clock/index.html' : '/panel/index.html')); await p.waitForTimeout(400);
    for (let i = 0; i < 4; i++) { await p.clock.runFor(4000); await p.waitForTimeout(150); }
    p.t = s => p.$eval(s, e => e.innerText.replace(/\s+/g, ' ').trim()); p.cls = s => p.$eval(s, e => e.className);
    p.shot = n => p.screenshot({path: path.join(SHOTS, n + '.png')}); p.done = () => c.close();
    return p;
  }
  const inv = (grid, pct, mins, load) => ({grid, pct, mins, load: load || 190});
  let p, t;
  // ---- часы
  p = await open('clock', {...inv(true, 78, 735), site: sched([7, 10, 11, 18, 19]), lap: null});
  t = await p.t('#power'); ok('часы: свет есть, график говорит «нет»', /Свет есть, хотя по графику нет до 12:00/.test(t) && await p.cls('#power') === '', t);
  t = await p.t('#inv'); ok('часы: 78 % зелёная, «свет есть», без ответа про включение', /78% · 190 Вт свет есть/.test(t) && /хватит на 12 ч/.test(t) && !/до включения/.test(t) && await p.cls('#inv') === '', t);
  await p.shot('clock-svet-est'); await p.click('#power'); t = await p.t('#pnow'); ok('часы, второй экран: «Свет есть»', /^Свет есть Не по графику/.test(t), t); ok('часы: ошибок нет', !p.errs.length, p.errs);
  await p.done();
  p = await open('clock', {...inv(false, 38, 160, 310), site: null, lap: sched([7, 10, 11, 18, 19], {source: 'е‑Світло'})});
  t = await p.t('#power'); ok('часы: света нет по графику с ноутбука', /Света нет до 12:00/.test(t) && await p.cls('#power') === 'off', t);
  t = await p.t('#inv'); ok('часы: хватит до включения с запасом', /от батареи хватит на 2 ч 40 мин до включения хватит, запас 57 мин/.test(t) && await p.cls('#inv') === 'mid', t);
  ok('часы: блок инвертора не налезает на календарь', await p.evaluate(() => document.getElementById('inv').getBoundingClientRect().bottom <= document.getElementById('mon').getBoundingClientRect().top));
  await p.shot('clock-hvatit'); await p.click('#power'); t = await p.t('#pg2'); ok('часы, второй экран: ответ и источник', /Включат в 12:00 · через 1 ч 43 мин Батареи до включения хватит/.test(t) && /е‑Світло/.test(t), t); await p.shot('clock-ekran2');
  ok('часы: очередь запомнена', await p.evaluate(() => localStorage.getItem('clockQueue')) === '4.2');
  await p.done();
  p = await open('clock', {...inv(false, 20, 30), site: sched([10, 11]), lap: null, queue: '5.1'});
  t = await p.t('#inv'); ok('часы: не хватит, батарея красная', /до включения не хватит 1 ч 13 мин/.test(t) && await p.cls('#inv') === 'low', t);
  ok('часы: запасной файл берётся для своей очереди', /\/clock\/power\/5\.1\.json$/.test(p.asked[0]), p.asked); await p.done();
  p = await open('clock', {...inv(false, 60, 400), site: sched([18, 19]), lap: null});
  t = await p.t('#power'); ok('часы: света нет не по графику', /Света нет, хотя по графику есть/.test(t) && await p.cls('#power') === 'off', t); await p.done();
  p = await open('clock', {inv: null, site: sched([10, 11]), lap: null});
  ok('часы: без инвертора верят графику', /Света нет до 12:00/.test(await p.t('#power'))); await p.clock.runFor(60000); t = await p.t('#inv'); ok('часы: «нет данных инвертора»', /нет данных инвертора не отвечают ни модуль, ни сервер/.test(t), t);
  await p.click('#hb'); ok('часы: справка открылась, таймер нет', await p.cls('#hlp') === 'on' && await p.cls('#ov') === ''); await p.shot('clock-spravka');
  ok('часы: справка помещается', await p.evaluate(() => { const h = document.querySelector('#hlp .hint').getBoundingClientRect().top; return [...document.querySelectorAll('#hlp p')].every(e => e.getBoundingClientRect().bottom <= h); }));
  await p.click('#hlp'); ok('часы: справка закрылась', await p.cls('#hlp') === '');
  ok('часы: фамилий в расписании уроков нет', !/[А-ЯІЇЄ][а-яіїє]{4,}/.test((await p.content()).match(/var LESSONS = [\s\S]*?\};/)[0])); await p.done();
  // ---- панель Redmi
  p = await open('panel', {...inv(true, 78, 735), site: sched([7, 10, 11, 18, 19]), lap: null});
  ok('панель: «свет есть» и «не по графику»', await p.t('#igrid') === 'свет есть' && /4\.2 · не по графику/.test(await p.t('#pwt')), [await p.t('#igrid'), await p.t('#pwt')]); ok('панель: ошибок нет', !p.errs.length, p.errs); await p.shot('panel-svet-est'); await p.done();
  p = await open('panel', {...inv(false, 38, 160, 310), site: sched([]), lap: sched([7, 10, 11, 18, 19])});
  t = await p.t('#rinfo'); ok('панель: график с ноутбука и запас', t === 'До включения хватит, запас 57 мин' && await p.cls('#rinfo') === 'ok' && /включат через 1 ч 43 мин/.test(await p.t('#pwt')), [t, await p.t('#pwt')]);
  ok('панель: надпись не налезает на «?»', await p.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('rinfo')); return r.getBoundingClientRect().right < document.getElementById('hb').getBoundingClientRect().left && document.getElementById('hb').getBoundingClientRect().right < document.getElementById('rbtn').getBoundingClientRect().left; }));
  await p.shot('panel-hvatit'); await p.click('#hb'); ok('панель: справка помещается', await p.evaluate(() => { const h = document.querySelector('#hlp .hint').getBoundingClientRect().top; return document.getElementById('hlp').className === 'on' && [...document.querySelectorAll('#hlp p')].every(e => e.getBoundingClientRect().bottom <= h); })); await p.shot('panel-spravka'); await p.done();
  p = await open('panel', {...inv(false, 21, 10), site: sched([10, 11]), lap: null}); ok('панель: не хватит', /не хватит 1 ч 33 мин/.test(await p.t('#rinfo')) && await p.cls('#inv') === 'low', await p.t('#rinfo')); await p.done();
  p = await open('panel', {inv: null, site: sched([10, 11]), lap: sched([10, 11])}); t = await p.t('#igrid'); ok('панель: инвертор не отвечает', /нет данных инвертор не отвечает/.test(t), t); await p.shot('panel-net-dannyh'); await p.done();
  await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.stack); process.exit(1); });
