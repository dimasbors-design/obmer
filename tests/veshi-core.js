// Проверки «Где лежит» без браузера: поиск, разбор фраз и команд, перенос старых записей, объединение копий.
// Запуск: node tests/veshi-core.js
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const DIR = path.join(__dirname, '..', 'site', 'veshi');
const G = require(path.join(DIR, 'core.js'));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' → получили ' + JSON.stringify(a) + ', ждали ' + JSON.stringify(b)));

function mk() {
  const D = G.emptyData();
  D.add = (r, p, list, parent) => {
    let rm = D.rooms.find(x => x.name === r); if (!rm) { rm = {id: G.uid(), name: r, note: '', created: 1, updated: 1}; D.rooms.push(rm); }
    const par = parent ? D.places.find(x => x.name === parent && x.roomId === rm.id) : null;
    let pl = D.places.find(x => x.name === p && x.roomId === rm.id && (x.parentId || null) === (par ? par.id : null));
    if (!pl) { pl = {id: G.uid(), roomId: rm.id, parentId: par ? par.id : null, name: p, note: '', photo: false, created: 1, updated: 1}; D.places.push(pl); }
    (list || []).forEach(n => D.items.push({id: G.uid(), placeId: pl.id, name: n, aliases: [], note: '', qty: null, photo: false, lent: null, created: 1, updated: 1, history: []}));
    return pl;
  };
  return D;
}
const D = mk();
D.add('Гараж', 'Стеллаж слева', ['Отвёртка крестообразная', 'Отвертка плоская', 'Молоток', 'Плоскогубцы', 'Ключ на 10', 'Шуруповёрт', 'Лыжи', 'Коробка гвоздей', 'Дрель']);
D.add('Гараж', 'Полка верхняя', ['Изолента', 'Удлинитель']);
D.add('Гараж', 'Шкаф', []);
D.add('Гараж', 'Синяя коробка', ['Саморезы'], 'Шкаф');
D.add('Гардеробная', 'Большой шкаф слева', ['Синяя рубашка', 'Белая рубашка', 'Зимняя куртка', 'Шапка', 'Носки']);
D.add('Подвал', 'Стеллаж у двери', ['Банки трёхлитровые', 'Ёлочные игрушки', 'Фонарик', 'Котёл старый', 'Лукошко', 'Наличные', 'Альбом с фото']);
D.add('Кухня', 'Верхний ящик', ['Документы на квартиру', 'Аптечка', 'Ліхтарик', "М'яч", 'Викрутка хрестова']);
D.add('Ванная', 'Шкафчик', ['Полотенце банное', 'Мыльница']);
const find = q => { const r = G.search(D, q); return {top: r.items[0] ? r.items[0].item.name : null, sure: r.sure, n: r.items.length, say: G.answer(r, q), r}; };

// ---- поиск: главный случай и склонения
let f = find('отвертка крест'); ok(f.top === 'Отвёртка крестообразная' && f.sure, '«отвертка крест» → крестообразная, уверенно');
f = find('отвёртку крестовую'); ok(f.top === 'Отвёртка крестообразная' && f.sure, 'синоним «крестовая»');
f = find('где синяя рубашка'); ok(f.top === 'Синяя рубашка' && f.sure && f.n === 1, 'синяя рубашка одна и уверенно');
f = find('рубашку'); ok(f.n === 2 && f.sure && /^Нашёл 2/.test(f.say), '«рубашку» → две рубашки');
f = find('гвозди'); ok(f.top === 'Коробка гвоздей' && f.sure, '«гвозди» находит «Коробка гвоздей» (родительный падеж)');
f = find('носков'); ok(f.top === 'Носки' && f.sure, '«носков» = «носки» (беглая гласная)');
f = find('альбом'); ok(f.top === 'Альбом с фото' && f.sure, '«альбом» находится уверенно, а не как «альб»');
f = find('ключ на десять'); ok(f.top === 'Ключ на 10' && f.sure, 'числительное словом = цифрой');
f = find('пасатижи'); ok(f.top === 'Плоскогубцы', 'ослышка в синониме «пасатижи»');
f = find('переноска'); ok(f.top === 'Удлинитель' && f.sure, 'синоним «переноска»');
f = find('елка игрушки'); ok(f.top === 'Ёлочные игрушки', '«елка игрушки»');
f = find('полотенце в ванной'); ok(f.top === 'Полотенце банное' && f.sure, 'вещь плюс помещение');
// ---- поиск: не выдаём чужое за найденное
f = find('кот'); ok(f.top === 'Котёл старый' && !f.sure && /^Точно такой вещи нет\. Похоже/.test(f.say), '«кот» → «Котёл» только как «похоже»');
f = find('лук'); ok(!f.sure, '«лук» → «Лукошко» не уверенно');
f = find('шуруп'); ok(!f.sure, '«шуруп» → «Шуруповёрт» не уверенно');
f = find('папка'); ok(f.top === 'Шапка' && !f.sure, '«папка» → «Шапка» только как «похоже»');
f = find('синяя кепка'); ok(f.n === 0, '«синяя кепка» не находит синюю рубашку');
f = find('синяя рубаха'); ok(f.top === 'Синяя рубашка' && !f.sure, '«синяя рубаха» → рубашка только как «похоже»: совпало прилагательное, а не главное слово');
f = find('зимняя'); ok(f.top === 'Зимняя куртка' && f.sure, 'одно прилагательное в запросе находит уверенно');
f = find('белая кепка'); ok(f.n === 0, '«белая кепка» не находит белую рубашку');
f = find('красная рубашка'); ok(f.n === 2 && !f.sure, '«красная рубашка» → рубашки есть, но не уверенно');
f = find('наличные деньги'); ok(f.top === 'Наличные', '«наличные деньги» находит «Наличные»');
f = find('ванная'); ok(/Есть помещение Ванная/.test(f.say), '«ванная» → помещение, а не «полотенце банное»: ' + f.say);
f = find('что-то непонятное'); ok(f.n === 0 && /^Не нашёл/.test(f.say), 'ничего не нашлось');
// ---- украинские слова
f = find('ліхтарик'); ok(f.top && f.sure, 'украинское «ліхтарик» находится (обе вещи: ' + f.n + ')');
f = find('викрутку'); ok(f.r.items.some(x => x.item.name === 'Викрутка хрестова'), '«викрутку» находит «Викрутка хрестова»');
f = find('мяч'); ok(f.top === "М'яч" && f.sure, '«мяч» = «м\'яч»');
eq(G.rawWords('Ліхтарик її ґудзик'), ['ліхтарик', 'її', 'ґудзик'], 'украинские буквы не теряются');
f = find('фонарь'); ok(f.n === 2, '«фонарь» находит и «Фонарик», и «Ліхтарик»');
// ---- вложенные места
f = find('саморезы'); eq(f.r.items[0].path, ['Шкаф', 'Синяя коробка'], 'путь вложенного места'); ok(/Гараж, Шкаф, Синяя коробка/.test(f.say), 'ответ называет всю цепочку');
let ps = G.findPlaces(D, 'синяя коробка в шкафу в гараже'); ok(ps[0].place.name === 'Синяя коробка' && !ps[0].roomOnly, 'место по цепочке слов');
ps = G.findPlaces(D, 'гараж шкаф'); ok(ps[0].place.name === 'Шкаф', '«гараж шкаф» → сам шкаф, не коробка в нём');

// ---- команды
const cmd = t => G.parseCommand(t, D);
eq(cmd('положил ключ на 10 в гараж'), {type: 'addTo', items: ['Ключ на 10'], to: 'гараж'}, 'вещь с предлогом в названии');
eq(cmd('убрал в гараж лыжи'), {type: 'move', what: 'лыжи', to: 'гараж'}, 'обратный порядок слов');
eq(cmd('переложил синюю рубашку в спальню на комод'), {type: 'move', what: 'синюю рубашку', to: 'спальню на комод'}, 'новое место: делим по первому предлогу');
eq(cmd('переложил зарядку в машину в гараж'), {type: 'move', what: 'зарядку в машину', to: 'гараж'}, 'место — известное помещение');
eq(cmd('отдал дрель соседу'), {type: 'lend', what: 'дрель', to: 'соседу'}, 'отдал вещь человеку');
eq(cmd('отдала соседу Пете дрель'), {type: 'lend', what: 'дрель', to: 'соседу Пете'}, 'отдал: человек перед вещью');
eq(cmd('отдал синюю рубашку брату'), {type: 'lend', what: 'синюю рубашку', to: 'брату'}, 'отдал: вещь из двух слов');
eq(cmd('сосед вернул дрель'), {type: 'giveBack', what: 'дрель'}, 'вернули');
eq(cmd('забрал дрель'), {type: 'giveBack', what: 'дрель'}, 'забрал');
eq(cmd('потерял ключ на 10'), {type: 'lost', what: 'ключ на 10'}, 'потерял → в «Ищу»');
eq(cmd('выбросил старую куртку'), {type: 'remove', what: 'старую куртку'}, 'выбросил');
eq(cmd('что лежит в гараже'), {type: 'list', where: 'гараже'}, 'что лежит в гараже');
eq(cmd('что на полке верхней'), {type: 'list', where: 'полке верхней'}, 'что на полке');
eq(cmd('покажи гараж'), {type: 'list', where: 'гараж'}, '«покажи гараж» → список');
eq(cmd('покажи молоток').type, 'search', '«покажи молоток» → поиск');
eq(cmd('что я отдал').type, 'lentList', 'что я отдал');
eq(cmd('отмена').type, 'undo', 'отмена');
eq(cmd('переклав ліхтарик в гараж'), {type: 'move', what: 'ліхтарик', to: 'гараж'}, 'украинская команда');
eq(cmd('отвертка').type, 'search', 'обычный поиск');
eq(cmd('Подвал, полка: краска').type, 'add', 'запись через двоеточие');
// найдено при составлении справочника (версия 3.1)
eq(cmd('перенёс лыжи в подвал'), {type: 'move', what: 'лыжи', to: 'подвал'}, 'глагол с «ё»: перенёс');
eq(cmd('отнёс дрель в подвал').type, 'move', 'глагол с «ё»: отнёс');
eq(cmd('перевёз лыжи в подвал').type, 'move', 'глагол с «ё»: перевёз');
eq(cmd('положил зонт в прихожую на полку'), {type: 'addTo', items: ['Зонт'], to: 'прихожую на полку'}, 'новое помещение перед известным словом «полка»: вещь — «Зонт», а не «Зонт в прихожую»');
eq(cmd('положил фонарик в сарай на стеллаж'), {type: 'addTo', items: ['Фонарик'], to: 'сарай на стеллаж'}, 'новое помещение, а стеллаж есть в другом');
eq(cmd('положил зонт на полку в прихожей'), {type: 'addTo', items: ['Зонт'], to: 'полку в прихожей'}, 'место раньше помещения');
eq(cmd('положил чехол на телефон в гараж'), {type: 'addTo', items: ['Чехол на телефон'], to: 'гараж'}, 'предлог в названии вещи остаётся в названии');
eq(cmd('положил зимнюю куртку и синюю шапку в гараж').items, ['Зимняя куртка', 'Синяя шапка'], 'вещь из команды записывается в обычном виде');
eq(cmd('положил крышку на кастрюлю в гараж').items, ['Крышка на кастрюлю'], 'слова после предлога в названии не меняются');
eq(['Изоленту', 'Батарею', 'Лилию', 'Кастрюлю', 'Меню', 'Фонарик', 'Лыжи', 'Три банки краски', 'Ведро'].map(G.itemNom), ['Изолента', 'Батарея', 'Лилия', 'Кастрюля', 'Меню', 'Фонарик', 'Лыжи', 'Три банки краски', 'Ведро'], 'обычный вид названий');

// ---- разбор надиктованного
eq(G.parseAdd('Гараж, стеллаж слева: отвёртка крестообразная, молоток и плоскогубцы. Полка верхняя: изолента'),
  [{room: 'Гараж', path: ['Стеллаж слева'], items: ['Отвёртка крестообразная', 'Молоток', 'Плоскогубцы']}, {room: 'Гараж', path: ['Полка верхняя'], items: ['Изолента'], headOnly: true}], 'два блока');
eq(G.parseAdd('Гараж, шкаф, синяя коробка: гвозди')[0], {room: 'Гараж', path: ['Шкаф', 'Синяя коробка'], items: ['Гвозди']}, 'вложенное место');
eq(G.splitItems('нитки и иголки, клей ПВА. саморезы 3.5х35'), ['Нитки', 'Иголки', 'Клей ПВА', 'Саморезы 3.5х35'], 'список с «и» и десятичной точкой');
eq(G.parseQty('три банки краски'), {name: 'Банки краски', qty: 3}, 'количество словом');
eq(G.parseQty('2 кисти'), {name: 'Кисти', qty: 2}, 'количество цифрой');
eq(G.parseQty('5 метров провода'), {name: '5 метров провода', qty: null}, 'метры — не количество');
eq(G.parseQty('Ключ на 10'), {name: 'Ключ на 10', qty: null}, 'число в середине — не количество');
eq(G.parseQty('12 вольт аккумулятор'), {name: '12 вольт аккумулятор', qty: null}, 'вольты — не количество');
eq(G.parseQty('двадцать пять саморезов'), {name: 'Саморезов', qty: 25}, 'количество двумя словами');
eq(G.parseQty('сто двадцать пять гвоздей'), {name: 'Гвоздей', qty: 125}, 'количество тремя словами');
eq(G.parseQty('двадцать'), {name: 'Двадцать', qty: null}, 'одно число без вещи — не количество');
eq(G.guessTarget('спальню на комод', D), {room: 'Спальня', place: 'Комод'}, 'догадка о новом месте');
eq(G.guessTarget('шкафу в гараже', D), {room: 'Гараж', place: 'Шкаф'}, 'место перед помещением');
eq(G.guessTarget('гараж в углу', D), {room: 'Гараж', place: 'Угол'}, '«в углу» → «Угол»');
eq(G.words('сто двадцать пять и два'), ['125', 'и', '2'], 'составные числительные');

// ---- исправления услышанного
const fx = {w: {}, p: {}};
eq(G.fixLearn(fx, 'синяя папка', 'синяя шапка'), [{from: 'папка', to: 'шапка'}], 'запоминается замена слова');
eq(G.fixApply(fx, 'где моя папка').text, 'где моя шапка', 'замена слова применяется');
G.fixLearn(fx, 'от вёртка', 'отвёртка'); eq(G.fixApply(fx, 'от вертка').text, 'отвертка', 'замена целой фразы');
eq(G.fixApply(fx, 'молоток').changed.length, 0, 'без исправлений текст не трогаем');

// ---- самообучение названий
const it = D.items.find(i => i.name === 'Фонарик'); ok(G.learn(it, 'где мой светильник') && it.aliases[0] === 'светильник', 'запомнил другое название');
f = find('светильник'); ok(f.top === 'Фонарик' && f.sure, 'находит по запомненному названию');

// ---- перенос старых записей (версии 1–2) и повреждённые копии
const old = {rooms: [{id: 'r1', name: 'Гараж', created: 5}], places: [{id: 'p1', roomId: 'r1', name: 'Стеллаж', photo: true}], items: [{id: 'i1', placeId: 'p1', name: 'Молоток', aliases: ['кувалдочка'], history: [{at: 1, from: 'p1'}]}], wanted: [{id: 'w1', name: 'Паяльник', created: 3}], meta: {created: 5, lastBackup: 9}};
let n = G.normalizeData(JSON.parse(JSON.stringify(old)));
ok(n.from === 1 && n.data.v === 3 && n.data.items[0].id === 'i1' && n.data.items[0].aliases[0] === 'кувалдочка' && n.data.places[0].photo === true && n.data.wanted.length === 1 && n.data.meta.lastBackup === 9 && !n.problems.length, 'старые записи переносятся без потерь');
n = G.normalizeData({rooms: [{id: 'r1', name: 'Комната'}], items: [{id: 'i1', placeId: 'нет', name: 'Сирота'}]});
ok(n.data.places.length === 1 && n.data.items[0].placeId === n.data.places[0].id && n.problems.length === 1, 'вещь без места не теряется и не ломает программу');
n = G.normalizeData({rooms: [{id: 'x"><img onerror=1>', name: 'Зло'}], places: [{id: 'p', roomId: 'x"><img onerror=1>', name: 'М', parentId: 'p'}], items: []});
ok(/^[A-Za-z0-9_-]+$/.test(n.data.rooms[0].id) && n.data.places[0].roomId === n.data.rooms[0].id && n.data.places[0].parentId === null, 'опасные id заменяются, кольцо вложенности разрывается');
let threw = false; try { G.normalizeData('мусор'); } catch (e) { threw = true; } ok(threw, 'не записи → ошибка, а не пустые данные');

// ---- объединение копий
const A = G.normalizeData(JSON.parse(JSON.stringify(old))).data, B = G.normalizeData(JSON.parse(JSON.stringify(old))).data;
B.items[0].name = 'Молоток большой'; B.items[0].updated = A.items[0].updated + 10;
B.rooms.push({id: 'r2', name: 'Подвал', note: '', created: 1, updated: 1}); B.places.push({id: 'p2', roomId: 'r2', parentId: null, name: 'Полка', note: '', photo: false, created: 1, updated: 1});
B.items.push({id: 'i2', placeId: 'p2', name: 'Банки', aliases: [], note: '', qty: null, photo: false, lent: null, created: 1, updated: 1, history: []});
B.rooms.push({id: 'r3', name: 'гараж', note: '', created: 1, updated: 1}); B.places.push({id: 'p3', roomId: 'r3', parentId: null, name: 'стеллаж', note: '', photo: false, created: 1, updated: 1});
B.items.push({id: 'i3', placeId: 'p3', name: 'молоток большой', aliases: [], note: '', qty: null, photo: false, lent: null, created: 1, updated: 1, history: []});
B.items.push({id: 'i4', placeId: 'p3', name: 'Клей', aliases: [], note: '', qty: null, photo: false, lent: null, created: 1, updated: 1, history: []});
A.items.push({id: 'i9', placeId: 'p1', name: 'Только здесь', aliases: [], note: '', qty: null, photo: false, lent: null, created: 1, updated: 1, history: []});
const m = G.mergeData(A, B);
ok(A.rooms.length === 2 && A.places.length === 2, 'объединение: одноимённые помещение и место не дублируются');
ok(A.items.find(i => i.id === 'i1').name === 'Молоток большой' && m.stats.updated === 1, 'объединение: берётся более свежая версия вещи');
ok(A.items.some(i => i.name === 'Банки') && A.items.some(i => i.name === 'Клей' && i.placeId === 'p1') && A.items.some(i => i.id === 'i9'), 'объединение: новое добавлено, своё не потеряно');
ok(!A.items.some(i => i.id === 'i3'), 'объединение: та же вещь в том же месте не дублируется');
const C = G.normalizeData(JSON.parse(JSON.stringify(old))).data; C.deleted.i1 = C.items[0].updated + 5; C.items = [];
G.mergeData(C, G.normalizeData(JSON.parse(JSON.stringify(old))).data); ok(C.items.length === 0, 'объединение: удалённая позже вещь не воскресает');

// ---- таблица
const csv = G.toCSV(D).split('\r\n'); ok(csv[0] === '﻿Помещение;Место;Вещь;Количество;Заметка;Другие названия;Отдано;Изменено' && csv.length === D.items.length + 2, 'таблица: заголовок и строка на каждую вещь');
ok(csv.some(l => /^Гараж;Шкаф \/ Синяя коробка;Саморезы;/.test(l)), 'таблица: вложенное место через «/»');

// ---- скорость
const big = G.emptyData(); big.rooms = D.rooms; big.places = D.places;
for (let i = 0; i < 5000; i++) big.items.push({id: 'i' + i, placeId: D.places[i % D.places.length].id, name: D.items[i % D.items.length].name + ' ' + i, aliases: [], note: ''});
G.search(big, 'прогрев'); let t0 = Date.now(); for (let i = 0; i < 5; i++) G.search(big, 'где моя синяя рубашка 42'); const ms = (Date.now() - t0) / 5;
ok(ms < 150, 'поиск по 5000 вещей: ' + ms.toFixed(0) + ' мс');

// ---- метка сборки: sw.js должен знать о каждой правке файлов программы, иначе телефон не получит обновление.
// В метку входит и сам sw.js (без строки с меткой), поэтому у двух разных sw.js не бывает общего набора файлов в памяти телефона.
const swPath = path.join(DIR, 'sw.js'), sw = fs.readFileSync(swPath, 'utf8'), BUILD_RX = /var BUILD = '[^']*'/;
const stamp = crypto.createHash('sha1').update(Buffer.concat(['index.html', 'app.js', 'core.js', 'manifest.webmanifest'].map(n => fs.readFileSync(path.join(DIR, n))).concat([Buffer.from(sw.replace(BUILD_RX, "var BUILD = ''"))]))).digest('hex').slice(0, 10);
if (process.argv[2] === '--stamp') { fs.writeFileSync(swPath, sw.replace(BUILD_RX, "var BUILD = '" + stamp + "'")); console.log('PASS метка сборки записана: ' + stamp); }
else ok(sw.indexOf("var BUILD = '" + stamp + "'") >= 0, 'метка сборки в sw.js совпадает с файлами (если нет: node tests/veshi-core.js --stamp)');
