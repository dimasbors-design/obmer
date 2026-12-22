// Проверки «Где лежит» в браузере: перенос записей прежней версии, поиск, команды, отмена, вложенные места,
// диктовка подряд, исправление услышанного, копии и восстановление, сбой записи, запуск без сети.
const {chromium} = require('playwright');
const U = (process.env.VESHI_BASE || 'http://127.0.0.1:8765') + '/veshi/';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const NOW = Date.now();
// записи в том виде, в каком они лежат в телефоне сейчас (версия 2): без v, parentId, updated у мест, qty
const OLD = {
  rooms: [{id: 'r1', name: 'Гараж', note: '', created: NOW - 9e8}, {id: 'r2', name: 'Гардеробная', note: '', created: NOW - 9e8}],
  places: [{id: 'p1', roomId: 'r1', name: 'Стеллаж слева', note: '', created: NOW - 9e8}, {id: 'p2', roomId: 'r1', name: 'Полка верхняя', note: '', created: NOW - 9e8}, {id: 'p3', roomId: 'r2', name: 'Большой шкаф слева', note: 'ключ на гвозде', created: NOW - 9e8}],
  items: [['i1', 'p1', 'Отвёртка крестообразная', ['крестовик']], ['i2', 'p1', 'Молоток'], ['i3', 'p1', 'Ключ на 10'], ['i4', 'p1', 'Дрель'], ['i5', 'p1', 'Лыжи'], ['i10', 'p1', 'Котёл старый'], ['i6', 'p2', 'Изолента'],
    ['i7', 'p3', 'Синяя рубашка'], ['i8', 'p3', 'Белая рубашка'], ['i9', 'p3', 'Шапка']].map(x => ({id: x[0], placeId: x[1], name: x[2], aliases: x[3] || [], note: '', created: NOW - 8e8, updated: NOW - 8e8})),
  wanted: [{id: 'w1', name: 'Паяльник', created: NOW - 5e8}],
  meta: {created: NOW - 9e8, lastBackup: NOW - 864e5}
};
(async () => {
  const br = await chromium.launch();
  const ctx = await br.newContext({viewport: {width: 414, height: 896}, acceptDownloads: true});
  // вместо микрофона: __say('фраза') — «человек сказал», __spoken — что программа произнесла в ответ
  await ctx.addInitScript(() => {
    window.__rec = []; window.__spoken = [];
    window.SpeechRecognition = window.webkitSpeechRecognition = function () { const r = this; window.__rec.push(r); r.start = () => { r.on = true; }; r.stop = () => { r.on = false; if (r.onend) r.onend(); }; r.abort = () => { r.on = false; }; };
    window.__say = text => { const r = window.__rec[window.__rec.length - 1]; if (!r || !r.on) return false; const res = [{transcript: text}]; res.isFinal = true; if (r.onresult) r.onresult({results: [res]}); r.on = false; if (r.onend) r.onend(); return true; };
    try { speechSynthesis.speak = u => { window.__spoken.push(u.text); }; speechSynthesis.cancel = () => {}; } catch (e) {}
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => { errs.push(e.message); console.log('ERR', e.message); });
  const kv = k => p.evaluate(k => new Promise(r => { const o = indexedDB.open('gde-lezhit'); o.onsuccess = () => { const q = o.result.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => { o.result.close(); r(q.result === undefined ? null : q.result); }; }; }), k);
  const D = () => kv('data');
  const wait = ms => p.waitForTimeout(ms * 2);          // с запасом: сервер проверок бывает медленным
  const tap = async sel => { await p.evaluate(() => document.querySelector('#toast').classList.remove('on')); await p.click(sel); };
  const tab = t => tap('.tabs [data-go=' + t + ']');
  const find = async t => { if (!(await p.isVisible('#q'))) await tab('find'); await p.fill('#q', t); await p.press('#q', 'Enter'); await wait(120); return (await p.textContent('#answer')).trim(); };
  const say = async t => { const r = await p.evaluate(t => window.__say(t), t); await wait(320); return r; };
  const toast = async () => (await p.isVisible('#toast')) ? (await p.textContent('#toastText')) : '';
  const file = (name, obj) => ({name, mimeType: 'application/json', buffer: Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))});

  // ---- перенос записей прежней версии
  await p.goto(U); await wait(700);
  await p.evaluate(d => new Promise(r => { const o = indexedDB.open('gde-lezhit'); o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(d, 'data'); t.oncomplete = () => { o.result.close(); r(); }; }; }), OLD);
  await p.reload(); await wait(700);
  let d = await D(), b = await kv('before-v3');
  ok(d.v === 3 && d.items.length === 10 && d.items.find(i => i.id === 'i1').aliases[0] === 'крестовик' && d.places.every(x => x.parentId === null) && d.wanted.length === 1 && d.meta.lastBackup === OLD.meta.lastBackup && d.places.find(x => x.id === 'p3').note === 'ключ на гвозде',
    'перенос: записи версии 2 открылись в версии 3 без потерь');
  ok(b && b.data && b.data.items.length === 10 && b.data.v === undefined, 'перенос: прежние записи сохранены как были');
  ok(/обновлена до версии 3/.test(await toast()), 'перенос: сообщение об обновлении');
  await tab('more'); ok(/версия 3\.1/.test(await p.textContent('#stats')), 'версия 3.1 видна во вкладке «Ещё»');

  // ---- поиск
  let a = await find('отвертка крест');
  ok(a === 'Отвёртка крестообразная — Гараж, Стеллаж слева.', 'поиск: «отвертка крест» → ' + a);
  await wait(450); ok((await p.evaluate(() => window.__spoken.slice(-1)[0])) === a, 'ответ произнесён голосом');
  a = await find('кот');
  ok(/^Точно такой вещи нет\. Похоже: Котёл старый/.test(a) && await p.isVisible('#results button.main[data-new]'), 'поиск: «кот» → только «похоже» и кнопка записать новую');
  await p.fill('#q', 'руб'); await wait(450);
  ok((await p.$$eval('#results .res', e => e.length)) === 2 && !(await p.textContent('#answer')).trim(), 'поиск по мере набора: «руб» → две рубашки, молча');
  // ---- вещи нет: записать, отменить, «Ищу»
  a = await find('перфоратор');
  ok(/«Перфоратор» пока нет в записях/.test(a) && (await p.$$eval('[data-newto]', e => e.length)) === 3, 'нет в записях: предложены места');
  await p.click('[data-newto]'); await wait(120);
  ok((await D()).items.some(i => i.name === 'Перфоратор' && i.placeId === 'p1') && /Записал\. Перфоратор — Гараж, Стеллаж слева/.test(await p.textContent('#answer')), 'нет в записях: записано в выбранное место');
  await p.click('#toastUndo'); await wait(120);
  ok(!(await D()).items.some(i => i.name === 'Перфоратор'), 'отмена записи новой вещи');
  await find('лобзик'); await tap('[data-newwant]'); await wait(100);
  ok((await D()).wanted.some(w => w.name === 'Лобзик') && /Лобзик/.test(await p.textContent('#wanted')), '«Пока не знаю где» → список «Ищу»');

  // ---- команды
  a = await find('переложил молоток в гараж на полку верхнюю');
  d = await D(); ok(a === 'Переложил. Молоток — Гараж, Полка верхняя.' && d.items.find(i => i.id === 'i2').placeId === 'p2' && d.items.find(i => i.id === 'i2').history.length === 1, 'команда «переложил»: ' + a);
  a = await find('отмена');
  ok(/Отменил/.test(a) && (await D()).items.find(i => i.id === 'i2').placeId === 'p1', 'команда «отмена» возвращает вещь');
  await find('положил ключ на 10 в гараж'); await p.click('#sheetBox [data-pick=p1]'); await wait(120);
  ok(/Уже записано: Ключ на 10/.test(await p.textContent('#answer')) && (await D()).items.filter(i => i.name === 'Ключ на 10').length === 1, 'команда «положил»: вещь с «на» в названии, дубль не создаётся');
  // новое помещение в команде: программа спрашивает, а не пишет молча на чужую полку
  { const n0 = (await D()).items.length;
    await find('положил зонт в прихожую на полку'); await wait(150);
    const asked = await p.isVisible('#npOk'), rn = asked ? await p.inputValue('#npRoom') : '', pn = asked ? await p.inputValue('#npPlace') : '';
    ok(asked && rn === 'Прихожая' && pn === 'Полка' && (await D()).items.length === n0, 'команда «положил» с новым помещением: спрашивает «Прихожая, Полка», ничего не записав');
    await p.click('#npOk'); await wait(200);
    const d1 = await D(), z = d1.items.find(i => i.name === 'Зонт'), zp = z && d1.places.find(x => x.id === z.placeId), zr = zp && d1.rooms.find(x => x.id === zp.roomId);
    ok(!!z && zp.name === 'Полка' && zr.name === 'Прихожая', 'после подтверждения «Зонт» записан в Прихожая → Полка');
    await p.click('#toastUndo'); await wait(200);
    ok(!(await D()).items.some(i => i.name === 'Зонт') && !(await D()).rooms.some(r => r.name === 'Прихожая'), '«Отменить» убирает и вещь, и новое помещение'); }
  await find('убрал в гараж лыжи'); await p.click('#sheetBox [data-pick=p2]'); await wait(120);
  ok((await D()).items.find(i => i.id === 'i5').placeId === 'p2', 'команда с обратным порядком слов: «убрал в гараж лыжи»');
  a = await find('отдал дрель соседу');
  d = await D(); ok(/отдано: Соседу/.test(a) && d.items.find(i => i.id === 'i4').lent.to === 'Соседу' && /Отдано/.test(await p.textContent('#wanted')), 'команда «отдал»: ' + a);
  a = await find('дрель'); ok(/Дрель — отдано: Соседу.*Место: Гараж, Стеллаж слева/.test(a), 'поиск отданной вещи говорит, у кого она');
  a = await find('сосед вернул дрель'); ok(/снова на месте/.test(a) && (await D()).items.find(i => i.id === 'i4').lent === null, 'команда «вернул»');
  a = await find('что лежит в гараже'); ok(/^Гараж: 7 вещей/.test(a) && (await p.$$eval('#results [data-item]', e => e.length)) === 7, 'команда «что лежит в гараже»: ' + a);
  await find('потерял ключ на 10'); await p.click('#cfOk'); await wait(120);
  d = await D(); ok(!d.items.some(i => i.id === 'i3') && d.wanted.some(w => w.name === 'Ключ на 10') && d.deleted.i3 > 0, 'команда «потерял»: вещь ушла в «Ищу»');
  await find('выбросил шапку'); await p.click('#cfOk'); await wait(120);
  ok(!(await D()).items.some(i => i.id === 'i9') && /Удалил «Шапка»/.test(await p.textContent('#answer')), 'команда «выбросил»');

  // ---- запись: вложенные места, количество, помещение перед двоеточием, дубли
  await tab('add');
  await p.fill('#itemsText', 'Гараж, шкаф, синяя коробка: три банки краски, саморезы'); await tap('#parseBtn');
  ok(/Гараж → Шкаф › Синяя коробка/.test(await p.textContent('#preview')) && (await p.inputValue('#preview .qtyin')) === '3', 'запись: вложенное место и количество в проверке');
  await tap('#saveItems'); await wait(120);
  d = await D(); const shk = d.places.find(x => x.name === 'Шкаф'), kor = d.places.find(x => x.name === 'Синяя коробка');
  ok(shk && kor && kor.parentId === shk.id && shk.parentId === null && d.items.find(i => i.name === 'Банки краски').qty === 3, 'запись: «шкаф → синяя коробка» и «×3» сохранены');
  a = await find('саморезы'); ok(a === 'Саморезы — Гараж, Шкаф, Синяя коробка.', 'поиск называет всю цепочку мест: ' + a);
  await tab('add');
  ok((await p.$$eval('#placeChips .chips', e => e.length)) === 3 && /Внутри «Шкаф»/.test(await p.textContent('#placeChips')), 'запись: выбранное вложенное место показано цепочкой');
  await p.fill('#itemsText', 'Гараж: веник'); await tap('#parseBtn');
  ok(/Гараж → Шкаф › Синяя коробка/.test(await p.textContent('#preview')), '«Гараж: веник» — помещение, а не место «Гараж»');
  await p.fill('#itemsText', 'Гардеробная: шарф'); await tap('#parseBtn');
  ok(/назовите и место/.test(await p.textContent('#stAdd')) && !(await p.textContent('#preview')).trim(), '«Гардеробная: шарф» без места → просит назвать место');
  await p.fill('#itemsText', 'саморезы'); await tap('#parseBtn'); await tap('#saveItems'); await wait(100);
  ok(/Уже было записано: 1/.test(await toast()) && (await D()).items.filter(i => i.name === 'Саморезы').length === 1, 'та же вещь в том же месте второй раз не записывается');

  // ---- отмена после удаления помещения
  await tab('rooms'); await tap('#roomList >> text=Гардеробная'); await tap('#roomEdit'); await tap('#erDel'); await tap('#cfOk'); await wait(150);
  ok(await p.isVisible('#toastUndo') && !(await D()).rooms.some(r => r.id === 'r2'), 'после удаления помещения кнопка «Отменить» на экране');
  await p.click('#toastUndo'); await wait(150);
  d = await D(); ok(d.rooms.some(r => r.id === 'r2') && d.items.some(i => i.id === 'i7') && !d.deleted.i7, 'отмена возвращает помещение с вещами');

  // ---- место: вложенные, фото, карточка вещи
  await tab('rooms'); await tap('#roomList >> text=Гараж');
  ok(/› Синяя коробка/.test(await p.textContent('#roomPlaces')), 'помещение: вложенное место видно внутри шкафа');
  await tap('#roomPlaces [data-place=p2]');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), tap('#photoBtn')]);
  await fc.setFiles({name: 'a.png', mimeType: 'image/png', buffer: PNG}); await wait(400);
  ok(await p.isVisible('#placePhoto img') && (await D()).places.find(x => x.id === 'p2').photo === true, 'фото места сохраняется');
  await tap('#placeItems [data-item=i5]');
  ok(/Раньше: Гараж → Стеллаж слева/.test(await p.textContent('#sheetBox')), 'карточка вещи: видно, где лежала раньше');
  await p.fill('#eiQty', '2'); await p.fill('#eiLent', 'Пете'); await tap('#eiOk'); await wait(120);
  d = await D(); ok(d.items.find(i => i.id === 'i5').qty === 2 && d.items.find(i => i.id === 'i5').lent.to === 'Пете', 'карточка вещи: количество и «отдано»');
  await tap('#placeItems [data-item=i5]'); await tap('#sheetBox [data-ret=p1]'); await wait(120);
  ok((await D()).items.find(i => i.id === 'i5').placeId === 'p1', 'карточка вещи: «Вернуть туда»');
  await tab('rooms'); await tap('#roomExtra [data-go=all]');
  ok((await p.$$eval('#allList [data-item]', e => e.length)) === (await D()).items.length, 'все вещи списком');

  // ---- диктовка подряд
  await tab('add'); await tap('#walkBtn'); await wait(100);
  await say('помещение подвал'); await say('место стеллаж у двери'); await say('банки трёхлитровые, фонарик и две лампы');
  d = await D(); const pod = d.rooms.find(r => r.name === 'Подвал'), st = pod && d.places.find(x => x.roomId === pod.id && x.name === 'Стеллаж у двери');
  ok(st && d.items.filter(i => i.placeId === st.id).length === 3 && d.items.find(i => i.name === 'Лампы').qty === 2, 'диктовка подряд: помещение, место и три вещи записаны голосом');
  await say('отмена'); ok(!(await D()).items.some(i => i.placeId === st.id), 'диктовка подряд: «отмена» убирает последнее');
  await p.fill('#walkIn', 'внутри ящик'); await p.press('#walkIn', 'Enter'); await say('молоток запасной');
  d = await D(); const box = d.places.find(x => x.name === 'Ящик');
  ok(box && box.parentId === st.id && d.items.some(i => i.name === 'Молоток запасной' && i.placeId === box.id) && /Стеллаж у двери › Ящик/.test(await p.textContent('#walkWhere')), 'диктовка подряд: «внутри ящик»');
  await say('готово'); ok(!(await p.isVisible('#walk')) && await p.isVisible('#parseBtn'), 'диктовка подряд: «готово» заканчивает');

  // ---- исправление услышанного
  await tab('find'); await tap('#micFind'); await say('синяя рубаха');
  ok(/Услышал: «синяя рубаха»/.test(await p.textContent('#heard')) && /^Точно такой вещи нет\. Похоже: Синяя рубашка/.test((await p.textContent('#answer')).trim()), 'голос: показано, что услышано, ответ не выдаёт похожее за найденное');
  await tap('#fixBtn'); await p.fill('#q', 'синяя рубашка'); await tap('#fixGo'); await wait(150);
  ok((await D()).fixes.w['рубаха'] === 'рубашка' && /Синяя рубашка — Гардеробная/.test(await p.textContent('#answer')), 'исправление руками запоминается: рубаха → рубашка');
  await tap('#micFind'); await say('белая рубаха');
  ok(/исправил на «белая рубашка»/.test(await p.textContent('#heard')) && /Белая рубашка — Гардеробная/.test(await p.textContent('#answer')), 'в следующий раз исправляет сама');
  await tap('#unfix'); await wait(120);
  ok(!(await D()).fixes.w['рубаха'] && /Услышал: «белая рубаха»/.test(await p.textContent('#heard')), '«Не исправлять» убирает исправление');

  // ---- копии: повреждённый файл, объединение, замена и возврат
  await tab('more'); const n0 = (await D()).items.length;
  await p.setInputFiles('#importFile', file('bad.json', 'это не копия')); await wait(200);
  ok(/не удалось прочитать/.test(await toast()) && (await D()).items.length === n0, 'копия: мусор вместо файла не трогает записи');
  await p.setInputFiles('#importFile', file('bad2.json', {app: 'gde-lezhit', data: 'мусор'})); await wait(200);
  ok(/повреждён/.test(await toast()) && (await D()).items.length === n0, 'копия: повреждённый файл отклонён');
  await p.setInputFiles('#importFile', file('half.json', {app: 'gde-lezhit', version: 1, exported: new Date().toISOString(), data: {rooms: [{id: 'r9', name: 'Комната'}], items: [{id: 'i99', placeId: 'нет', name: 'Сирота'}]}})); await wait(200);
  ok(/В файле: 2 помещ/.test(await p.textContent('#sheetBox')), 'копия без списка мест: открывается и чинится');
  await tap('#imMerge'); await wait(400);
  d = await D(); ok(d.items.length === n0 + 1 && d.items.some(i => i.name === 'Сирота') && d.rooms.some(r => r.id === 'r1'), 'копия: объединение добавляет новое и не теряет своё');
  await p.reload(); await wait(700); await tab('rooms');
  ok(/Гараж/.test(await p.textContent('#roomList')) && /Без помещения/.test(await p.textContent('#roomList')), 'после неполной копии программа открывается (раньше ломалась)');
  await tab('more');
  await p.setInputFiles('#importFile', file('new.json', {app: 'gde-lezhit', version: 3, exported: new Date().toISOString(), data: {v: 3, rooms: [{id: 'ra', name: 'Дача'}], places: [{id: 'pa', roomId: 'ra', name: 'Сарай'}], items: [{id: 'ia', placeId: 'pa', name: 'Лопата'}]}})); await wait(200);
  await tap('#imRepl'); await wait(400);
  ok((await D()).items.length === 1, 'копия: замена');
  await tab('more'); await tap('#safeBtn'); await wait(300);
  ok(/перед восстановлением из файла/.test(await p.textContent('#sheetBox')), 'перед заменой записи сохранены в телефоне');
  await tap('#sheetBox [data-safe="0"]'); await tap('#cfOk'); await wait(400);
  ok((await D()).items.length === n0 + 1, '«Вернуть прежнее состояние» возвращает записи');
  await tab('more'); await tap('#exportBtn'); await wait(400);
  const [dl] = await Promise.all([p.waitForEvent('download'), tap('#exGo')]);
  const j = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8')), lb = (await D()).meta.lastBackup;
  ok(j.app === 'gde-lezhit' && j.data.v === 3 && j.data.items.length === n0 + 1 && Object.keys(j.photos).length === 1 && /^data:image\/jpeg/.test(j.photos.p2), 'копия в файл: записи и одно фото');
  ok(lb === OLD.meta.lastBackup, 'копия не считается сохранённой, пока человек не подтвердил');
  await tap('#exYes'); await wait(150); ok((await D()).meta.lastBackup > lb, 'после подтверждения дата копии обновилась');
  await tap('#csvBtn'); await wait(200);
  const [dl2] = await Promise.all([p.waitForEvent('download'), tap('#exGo')]);
  ok(/^﻿Помещение;Место;Вещь/.test(require('fs').readFileSync(await dl2.path(), 'utf8')), 'таблица для Excel скачивается');
  await tap('#exYes');

  // ---- правка мест и помещений: объединение одноимённых, перенос и удаление вместе с вложенными
  await tab('rooms'); await tap('#roomList >> text=Гараж'); await tap('#roomPlaces [data-place=p2]'); await tap('#placeEdit');
  await p.fill('#epName', 'стеллаж слева'); await tap('#epOk'); await tap('#cfOk'); await wait(300);
  d = await D(); ok(!d.places.some(x => x.id === 'p2') && d.items.find(i => i.id === 'i6').placeId === 'p1' && d.places.find(x => x.id === 'p1').photo === true && await p.isVisible('#placePhoto img'),
    'место переименовано в уже существующее: объединено, вещи и фото перешли');
  await tab('rooms'); await tap('#roomList >> text=Гараж'); await tap('#roomPlaces [data-place=' + shk.id + ']'); await tap('#placeEdit');
  await p.selectOption('#epRoom', 'r2'); await tap('#epOk'); await wait(150);
  d = await D(); ok(d.places.find(x => x.id === shk.id).roomId === 'r2' && d.places.find(x => x.id === kor.id).roomId === 'r2' && d.places.find(x => x.id === kor.id).parentId === shk.id, 'место переезжает в другое помещение вместе с вложенными');
  a = await find('саморезы'); ok(a === 'Саморезы — Гардеробная, Шкаф, Синяя коробка.', 'поиск после переезда места: ' + a);
  await tap('#results [data-place=' + kor.id + ']'); await tap('#placeBack'); await tab('rooms'); await tap('#roomList >> text=Гардеробная'); await tap('#roomPlaces [data-place=' + shk.id + ']'); await tap('#placeEdit'); await tap('#epDel');
  ok(/места внутри: 1/.test(await p.textContent('#sheetBox')), 'удаление места предупреждает о вложенных');
  await tap('#cfOk'); await wait(150);
  d = await D(); ok(!d.places.some(x => x.id === shk.id || x.id === kor.id) && !d.items.some(i => i.name === 'Саморезы') && Object.keys(d.deleted).length >= 3, 'место удалено вместе с вложенным и вещами');
  await p.click('#toastUndo'); await wait(150);
  d = await D(); ok(d.places.some(x => x.id === kor.id) && d.items.some(i => i.name === 'Саморезы'), 'отмена возвращает место, вложенное и вещи');
  await tab('rooms'); await tap('#roomList >> text=Комната'); await tap('#roomEdit'); await p.fill('#erName', 'гараж'); await tap('#erOk'); await tap('#cfOk'); await wait(150);
  d = await D(); ok(!d.rooms.some(r => r.id === 'r9') && d.rooms.filter(r => /^гараж$/i.test(r.name)).length === 1, 'помещение переименовано в уже существующее: объединено, двойника нет');
  // ---- «Ищу» → «Нашёл» голосом, удаление из карточки, исправление руками, копия начала дня
  await tab('find'); await tap('#wanted [data-found=w1]'); await wait(150); await say('в гараже на стеллаже слева');
  d = await D(); ok(d.items.some(i => i.name === 'Паяльник' && i.placeId === 'p1') && !d.wanted.some(w => w.id === 'w1'), '«Нашёл»: место названо голосом, вещь записана и ушла из «Ищу»');
  await tab('rooms'); await tap('#roomList >> text=Гараж'); await tap('#roomPlaces [data-place=p1]'); await tap('#placeItems [data-item=i6]'); await tap('#eiDel'); await wait(120);
  ok(!(await D()).items.some(i => i.id === 'i6') && await p.isVisible('#toastUndo'), 'удаление из карточки вещи');
  await p.click('#toastUndo'); await wait(120); ok((await D()).items.some(i => i.id === 'i6'), 'отмена удаления вещи');
  await tab('more'); await p.fill('#fixFrom', 'мололок'); await p.fill('#fixTo', 'молоток'); await tap('#fixAdd'); await wait(100);
  ok((await D()).fixes.w['мололок'] === 'молоток' && /«мололок» → «молоток»/.test(await p.textContent('#fixList')), 'исправление можно добавить руками');
  await tap('#fixList [data-fixdel]'); await wait(100); ok(!(await D()).fixes.w['мололок'], 'исправление можно убрать');
  const keys = await p.evaluate(() => new Promise(r => { const o = indexedDB.open('gde-lezhit'); o.onsuccess = () => { const q = o.result.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => { o.result.close(); r(q.result); }; }; }));
  ok(keys.some(k => /^safe:\d+:d$/.test(k)) && keys.filter(k => /^safe:/.test(k)).length <= 7, 'копия начала дня сохранена в телефоне, старые копии не копятся');

  // ---- копия открывается на другом телефоне: записи и фото на месте
  const ctx2 = await br.newContext({viewport: {width: 414, height: 896}}), p2 = await ctx2.newPage();
  p2.on('pageerror', e => { errs.push('ctx2: ' + e.message); });
  await p2.goto(U); await p2.waitForTimeout(700); await p2.click('.tabs [data-go=more]');
  await p2.setInputFiles('#importFile', await dl.path()); await p2.waitForTimeout(300);
  ok(!(await p2.$('#imMerge')), 'пустой телефон: предлагается только «Восстановить»');
  await p2.click('#imRepl'); await p2.waitForTimeout(600);
  await p2.click('#roomList >> text=Гараж'); await p2.click('#roomPlaces [data-place=p2]'); await p2.waitForTimeout(400);
  ok((await p2.$$eval('#roomList li', e => e.length)) >= 4 && await p2.isVisible('#placePhoto img') && (await p2.$$eval('#placeItems [data-item]', e => e.length)) === 1, 'копия на другом телефоне: помещения, вещи и фото восстановлены');
  await ctx2.close();

  // ---- сбой записи виден и не теряется
  await p.evaluate(() => { window.__tx = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function () { throw new Error('QuotaExceededError'); }; });
  await tab('rooms'); await p.fill('#newRoom', 'Балкон'); await tap('#newRoomBtn'); await wait(200);
  ok(/не сохранилось/.test(await p.textContent('#saveErr')) && !(await p.evaluate(() => { IDBDatabase.prototype.transaction = window.__tx; return 0; })), 'сбой записи: предупреждение на экране');
  ok(!(await D()).rooms.some(r => r.name === 'Балкон'), 'сбой записи: в хранилище изменения ещё нет');
  await tap('#saveRetry'); await wait(200);
  ok((await D()).rooms.some(r => r.name === 'Балкон') && !(await p.textContent('#saveErr')).trim(), 'сбой записи: «Повторить» сохраняет');

  // ---- запуск без сети: программа открывается из памяти телефона
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await p.reload(); await wait(700);
  const caches = await p.evaluate(() => caches.keys().then(ks => Promise.all(ks.map(k => caches.open(k).then(c => c.keys()).then(r => k + ':' + r.length)))));
  ok(caches.length === 1 && /^veshi-[0-9a-f]{10}:8$/.test(caches[0]), 'в памяти один набор файлов текущей сборки: ' + caches.join(', '));
  await ctx.setOffline(true); await p.reload(); await wait(700);
  a = await find('изолента'); ok(a === 'Изолента — Гараж, Стеллаж слева.', 'без сети: программа открылась и ищет: ' + a);
  await ctx.setOffline(false);
  ok(errs.length === 0, 'ошибок на странице нет' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await br.close();
})().catch(e => { console.log('FAIL скрипт упал: ' + (e && e.stack || e)); process.exit(1); });
