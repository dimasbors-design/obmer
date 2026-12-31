// «Вито 638» без браузера: полнота данных, связи, источники, поиск, вопросы «что случилось», линии схем.
const V = require('../site/vito/data.js'), C = require('../site/vito/core.js'), ART = require('../site/vito/art.js');
const fs = require('fs'), path = require('path');
let bad = 0;
const ok = (name, list) => { const e = Array.isArray(list) ? list : list ? [] : ['не выполнено']; if (e.length) bad++; console.log((e.length ? 'FAIL ' : 'PASS ') + name + (e.length ? ': ' + e.slice(0, 6).join('; ') : '')); };
const N = V.nodes, F = V.faults;

// данные
ok('у связей есть оба узла, вид и пояснение', V.links.filter(l => !N[l[0]] || !N[l[1]] || !V.types[l[2]] || !l[3]).map(String));
ok('связи не повторяются', V.links.map(l => l.slice(0, 2).sort().join('-') + l[2]).filter((k, i, a) => a.indexOf(k) !== i));
ok('у каждого узла есть назначение, место, источник и рисунок', Object.keys(N).filter(k => !N[k].p || !N[k].w || !(N[k].src || []).length || !ART.has(k)));
ok('каждый узел с чем-то связан', Object.keys(N).filter(k => !C.linksOf(k).length));
ok('каждый узел есть хотя бы на одной схеме', Object.keys(N).filter(k => !C.viewsOf(k).length));
ok('у каждого узла есть поломки или связи с поломкой соседа', Object.keys(N).filter(k => !C.faultsOf(k).length && !C.linksOf(k).some(l => C.faultsOf(l.other).length)));
ok('места на машине известны', Object.keys(N).filter(k => N[k].z && !V.zones[N[k].z]));
ok('у поломки есть признаки, проверка, устранение, отметка «ехать» и источник', Object.keys(F).filter(k => !F[k].signs || !(F[k].chk || []).length || !F[k].fix || !{no: 1, care: 1, ok: 1}[F[k].d] || !F[k].src.length));
ok('поломки ссылаются на существующие узлы', Object.keys(F).filter(k => F[k].at.some(n => !N[n])));

// источники
const keys = [];
Object.keys(N).forEach(k => { const n = N[k]; keys.push(...n.src, ...(n.warnSrc || []), ...(n.facts || []).map(x => x[2]), ...(n.mom || []).map(x => x[2]), ...(n.tips || []).map(x => x[1])); });
Object.keys(F).forEach(k => keys.push(...F[k].src));
Object.keys(V.slots).forEach(k => keys.push(...V.slots[k].src));
Object.keys(V.pins).forEach(k => V.pins[k].forEach(g => keys.push(g.src))); Object.keys(V.slotPins).forEach(k => V.slotPins[k].forEach(g => keys.push(g.src)));
const TS = Object.keys(V.tests).flatMap(k => V.tests[k].map(t => [k, t])).concat(V.relayTest.map(t => ['реле', t]), V.fuseTest.map(t => ['предохранитель', t]));
TS.forEach(x => keys.push(x[1][3])); V.guides.forEach(g => keys.push(...g.src)); keys.push(V.relayPins.src);
ok('каждый источник раскрывается', keys.filter(k => !C.source(k)));
ok('страницы книги в пределах 1–177', keys.map(C.source).filter(s => s && s.kind === 'book' && (s.page < 1 || s.page > 177)).map(s => s.t));
ok('ни одной лишней ссылки', Object.keys(V.SRC).filter(k => !keys.includes(k)));
ok('опасная опечатка книги показана предупреждением, а 90 Нм нет в моментах', /опечатка/.test(N.inj.warn) && !N.inj.mom.some(m => /90 Нм/.test(m[1])));

// контакты, цвета проводов и проверка тестером
const PG = Object.keys(V.pins).flatMap(k => V.pins[k].map(g => [k, g]));
ok('контакты и проверки относятся к существующим узлам', Object.keys(V.pins).concat(Object.keys(V.tests)).filter(k => !N[k]));
ok('у контакта есть номер, понятный цвет и назначение', PG.flatMap(([k, g]) => g.rows.filter(r => r.length !== 3 || !r[0] || !r[2] || (r[1] && !C.wire(r[1]))).map(r => k + ' ' + r)));
ok('цвет из книги разбирается: основной, одна и две полосы', C.wire('1,5 gr/rt').t === 'серый с красной полосой' && C.wire('sw/bl gn').t === 'чёрный с синей и зелёной полосами' && C.wire('35 sw').mm === '35' && !C.wire('1,5 xx') && !C.wire(''));
ok('у проверки есть что мерить, норма, вывод и источник', TS.filter(([, t]) => t.length !== 4 || t.some(x => !x)).map(String));
ok('проверка тестером есть у каждого узла, где есть что мерить', Object.keys(N).filter(k => !V.tests[k] && !['camin', 'camex', 'idler'].includes(k)));
ok('замок двери: «заперто» жёлто-чёрный, «отперто» зелёно-чёрный', ['lock', 'lwire', 'ldrv', 'lpas', 'lback'].filter(k => V.pins[k].some(g => g.rows.some(r => (/заперто|заперт/.test(r[2]) && !/ge\/sw/.test(r[1])) || (/отперт/.test(r[2]) && !/gn\/sw/.test(r[1]) && !/удар/.test(g.rows.map(x => x[2]).join()))))));
const A53 = {}; V.pins.a53.forEach(g => g.rows.forEach(r => r[0].split(', ').forEach(c => { const k = g.t.match(/\d/)[0] + '/' + c; (A53[k] = A53[k] || []).push(r[1].replace(/^[\d,]+ /, '')); })));
ok('контакты блока двигателя не повторяются', Object.keys(A53).filter(k => A53[k].length > 1));
ok('цвет провода одинаков у детали и у блока двигателя', PG.filter(([k]) => k !== 'a53').flatMap(([k, g]) => g.rows.flatMap(r => [...r[2].matchAll(/(?:^|[ (])к(?: блоку двигателя)? (\d\/\d+)/g)].filter(m => !A53[m[1]] || A53[m[1]][0] !== r[1].replace(/^[\d,]+ /, '')).map(m => k + ' ' + m[1]))));
ok('у каждого контакта мотора в блоке есть деталь с тем же контактом', Object.keys(A53).filter(k => /^[45]/.test(k) && k !== '4/19' && !PG.some(([n, g]) => n !== 'a53' && g.rows.some(r => r[2].endsWith('блоку двигателя ' + k)))));
ok('таблицы из карточек существуют', Object.keys(N).filter(k => (N[k].gd || []).some(id => !V.guides.some(g => g.id === id))));
ok('справочные таблицы заполнены', V.guides.filter(g => !g.n || !g.d || !g.kw || !g.parts.length || g.parts.some(p => !p.p && !p.rows)).map(g => g.id));

// вопросы: каждый шаг существует, достижим и ведёт к поломкам, петель нет
const e = [];
V.symptoms.forEach(s => {
  const seen = {};
  (function go(id, depth) {
    const st = s.steps[id]; if (!st) return e.push(s.id + ' нет шага ' + id); if (depth > 9) return e.push(s.id + ' петля');
    seen[id] = 1; (st.u || []).forEach(u => V.slots[u] || e.push(s.id + ' нет предохранителя ' + u));
    if (st.r) st.r.forEach(f => F[f] || e.push(s.id + ' нет поломки ' + f)); else st.o.forEach(o => go(o[1], depth + 1));
  })('a', 0);
  Object.keys(s.steps).forEach(k => seen[k] || e.push(s.id + ' лишний шаг ' + k));
});
ok('вопросы приводят к существующим поломкам', e);
const used = {}; V.symptoms.forEach(s => Object.values(s.steps).forEach(t => (t.r || []).forEach(f => used[f] = 1)));
ok('до каждой поломки можно дойти вопросами', Object.keys(F).filter(k => !used[k]));

// предохранители и реле: все места блоков описаны, лишних нет, цепи и связи существуют
const S = V.slots, B = V.boxes, seats = [];
Object.keys(B).forEach(b => (B[b].grid ? B[b].grid.flat(2).map(k => 'r' + k) : B[b].cols.flat().concat(B[b].big || []).map(n => b + n)).forEach(k => seats.push(k)));
ok('каждое место блока описано, лишних нет', seats.filter(k => !S[k]).concat(Object.keys(S).filter(k => !seats.includes(k)), seats.filter((k, i) => seats.indexOf(k) !== i)));
ok('у предохранителя есть номинал, назначение, цепь и источник', seats.filter(k => { const u = S[k]; return !u.s || !u.src.length || (u.f && !u.r && !u.a && !u.a2) || (u.a && ![7.5, 10, 15, 20, 25, 30, 60].includes(u.a)) || (u.c && !V.circ[u.c]) || (u.to || []).some(n => !N[n] && !S[n]); }));
ok('номера по порядку: 36, 18 и 18 мест', B.seat.cols.flat().sort((a, b) => a - b).join() === [...Array(36)].map((_, i) => i + 1).join() && [B.dash, B.col].every(b => b.cols.flat().sort((a, b) => a - b).join() === [...Array(18)].map((_, i) => i + 1).join()));
ok('все предохранители на фото с машины есть в одной из таблиц', Object.keys(S).filter(k => S[k].now > 0 && S[k].now !== S[k].a && S[k].now !== S[k].a2));
ok('контакты с заводских листов на месте: зеркала, обогрев, догреватель, иммобилайзер, диагностика, стёкла', ['mirr', 'rglass', 'hburn', 'a25', 'diag', 'wswd', 'wswp', 'wml', 'wmr', 'wfuse', 'wrear'].filter(k => !V.pins[k] || V.pins[k].some(g => !/^л/.test(g.src))));
ok('контакты с листов 638.094 на месте: свет салона, магнитола, сигнал, печка, кондиционер, датчики щитка', ['lcab', 'dswf', 'lighter', 'radio', 'spk', 'hornr', 'horn', 'hvalve', 'hfan', 'hsw', 'a20', 'acpress', 'actemp', 'bfluid', 'fpad', 'rpad', 'wtank'].filter(k => !(V.pins[k] || []).some(g => /^л/.test(g.src))));
ok('у магнитолы постоянный плюс на 7, от ключа на 4', /постоянный/.test(V.pins.radio[0].rows.find(r => r[0] === '7')[2]) && /от ключа/.test(V.pins.radio[0].rows.find(r => r[0] === '4')[2]));
ok('провода у гнёзд предохранителей: место есть, цвет понятен, источник раскрывается', Object.keys(V.slotPins).flatMap(k => V.slotPins[k].filter(g => !S[k] || !C.source(g.src) || g.rows.some(r => r.length !== 3 || (r[1] && !C.wire(r[1])))).map(() => k)));
ok('ключи узлов, поломок и предохранителей не пересекаются', Object.keys(S).filter(k => N[k]));

// описание своими словами: первой должна быть нужная поломка, симптом или предохранитель
const said = {'в салоне не загорается свет когда открываю дверь': 'f-cabno', 'свет в салоне не гаснет': 'f-cabon', 'пропал свет в салоне и прикуриватель': 'f-cab8', 'магнитола забывает станции': 'f-radq', 'хрипит динамик': 'f-spkno', 'не работает клаксон': 'f-hornf', 'печка жарит убавить нельзя': 'f-hvalf', 'разряжается аккумулятор за ночь': 'f-drain',
  'мотор греется до красного а шланг к радиатору холодный': 'f-thst', 'машина долго греется и на трассе стрелка падает': 'f-thop', 'капает антифриз спереди гудит помпа': 'f-pumpl', 'пузыри в бачке и уходит антифриз': 'f-hgas', 'масло в антифризе': 'f-ocoolf', 'течёт масло сверху из под клапанной крышки': 'f-vcl', 'выдавливает щуп и гонит масло из всех щелей': 'f-cventf', 'перелил масло': 'f-oover', 'лампа маслёнка не гаснет после пуска': 'f-opres',
  'глухой стук снизу мотора под нагрузкой': 'f-rodk', 'цокает сверху на холодную': 'f-hlift', 'гудит ролик спереди': 'f-btensf', 'зарычал выхлоп под кабиной': 'f-flexf', 'дребезжит железо под днищем': 'f-hangf', 'прогнил глушитель': 'f-muffr', 'печка то греет то нет после замены антифриза': 'f-airl', 'мотор закипел': 's-hotm',
  'моторчик заднего дворника от аккумулятора работает, на двери не работает': 'f-brear', 'дверь водителя провисла, надо приподнимать': 'f-ksag', 'сдвижная дверь туго едет': 'f-kroll', 'сдвижная дверь не захлопывается': 'f-ksadj', 'сдвижная дверь застревает в одном месте': 'f-krail', 'капот не открывается, ручка болтается': 'f-khcab', 'капот не закрывается': 'f-khshut', 'сгнили пороги': 'f-ksill', 'дыра в полу под ковром': 'f-kfloor', 'ржавый лонжерон': 'f-klonj', 'задняя дверь падает': 'f-kgas',
  'после дождя мокро под ногами': 'f-kcowl', 'мокро под сиденьем водителя': 'f-fwet', 'течёт лобовое стекло': 'f-kwfrm', 'в пороге плещется вода': 'f-kdrain', 'не греет заднее стекло': 'f-kheat', 'зеркало не регулируется': 'f-kmirr', 'дверь не открывается изнутри': 'f-khand',
  'сцепление буксует, обороты растут а машина не едет': 'f-clslip', 'педаль сцепления провалилась в пол': 'f-clair', 'педаль сцепления не возвращается': 'f-cmcyl', 'не включается задняя передача': 'f-revk', 'хрустит третья передача': 'f-syncf', 'третья передача туго включается на холодную': 'f-gstiff',
  'рычаг коробки болтается': 'f-bushw', 'выскакивает пятая передача': 'f-popout', 'шумит когда нажимаю сцепление': 'f-relbr', 'гудит коробка на нейтрали': 'f-gbearf', 'течёт масло из коробки': 'f-gleak', 'гул справа при разгоне': 'f-ishb', 'при трогании дёргается': 'f-cljud',
  'при заводе маштны центральный замок закрываеться и вновь открываеться': 'f-lext', 'для закрытия авто на замок приходиться закрыть открыть и снова закрыть за одну минуту': 's-lock', 'возможно перетерты провода в двери водителя': 'f-lwire', 'боковая дверь не закрывается с брелка': 'f-lplate', 'не работает прикуриватель': 'u-col8',
  'утром в мороз долго крутит и дымит белым': 'f-glow', 'глохнет когда прогреется, остынет и заводится': 'f-b73', 'едет до 3000 оборотов и не тянет в гору': 's-power', 'машина не заводится, стартер крутит нормально': 's-nostart', 'поворачиваю ключ тишина': 's-nocrank', 'сел аккумулятор за ночь': 's-drain', 'под капотом чух чух и запах газов': 'f-black', 'мигают поворотники быстро': 'f-turnf', 'двери закрываются и сразу открываются обратно': 'f-lsee', 'жму тормоз а загораются габариты': 'f-lampg', 'не горит задний ход': 'f-revf', 'стекло водителя не опускается': 'f-wone', 'после дождя в салоне мокро': 'f-fwet', 'wtynhfkmysq pfvjr yt hf,jnftn': 's-lock',
  'мотор гудит а стекло упало в дверь': 'f-wrail', 'дворники остановились посреди стекла': 'f-bpark', 'не брызгает вода на стекло': 'f-bwash', 'печка дует только на максимальной скорости': 'f-hone', 'в салоне холодно печка дует холодным': 'f-hcold', 'мокрый коврик и сладкий запах': 'f-hleak', 'кондиционер не холодит в пробке': 'f-acwarm', 'после кондиционера вода под ногами': 'f-acwet', 'при торможении педаль бьёт в ногу на сухой дороге': 'f-absz', 'горит лампа abs': 's-abs',
  'стучит подвеска на кочках': 's-knock', 'мелкий стук спереди на гребёнке': 'f-slink', 'хруст в повороте с газом': 'f-cvj', 'гул растёт со скоростью': 'f-whb', 'руль дрожит на 100 км/ч': 'f-wbal', 'тянет вправо при торможении': 'f-calst', 'педаль тормоза медленно уходит в пол': 'f-mcylf', 'педаль мягкая после ремонта': 'f-bairf', 'бьёт руль при торможении': 'f-discw',
  'тяжёлый руль и гудит насос': 'f-pspmf', 'ручник не держит на склоне': 'f-hbw', 'машина стоит криво на один бок': 'f-sprbr', 'скрежет железа при торможении': 'f-padw', 'ест резину с одной стороны': 'f-algn', 'зад виляет на колее': 'f-rarmf'};
Object.keys(said).forEach(q => { const r = C.describe(q), top = ['f', 's', 'u'].map(k => r[k][0] && k + '-' + r[k][0].id); ok('описание «' + q + '»', top.includes(said[q]) || [String(top)]); });
ok('на постороннее описание программа не гадает', ['купил арбуз на рынке', '', 'привет'].filter(q => { const r = C.describe(q); return r.f.length + r.s.length + r.u.length; }));

// номер детали
const num = {'A638 730 03 35': 'A 638 730 03 35', 'a6387300335': 'A 638 730 03 35', 'А 638 730 03 35': 'A 638 730 03 35', '6110700787': 'A 611 070 07 87', 'WK842/13': 'WK842/13', '0 281 002 498': '0 281 002 498'};
ok('номер детали понимается в разной записи', Object.keys(num).filter(q => !C.part(q) || C.part(q).show !== num[q]));
ok('обычный поиск за номер не принимается', ['B39', 'P1187', 'не заводится', 'предохранитель 19', 'нет тяги после 3000'].filter(q => C.part(q)));
ok('номер кузова в магазины не уходит', C.part('WDB63809412345678').vin === true && C.partsIn(['WDB63809412345678']).length === 0);
ok('номера деталей в карточках написаны по образцу Mercedes', Object.keys(N).flatMap(k => (N[k].facts || []).map(f => f[1]).filter(t => /^A \d/.test(t) && !/^A \d{3} \d{3} \d{2} \d{2}$/.test(t))));
ok('из прочитанного с фото берутся только номера', C.partsIn(['8 WK842/13 T N MANN', 'A 638 730 03 35', 'OIL FILTER']).join() === 'A 638 730 03 35,WK842/13');

// поиск
const first = {'распиновка магнитолы': 'n-radio', 'x60': 'g-xpin', 'y37': 'n-hvalve', 's42': 'n-dswf', 'k37': 'n-hornr', 'b119': 'n-acpress', 'плафон': 'n-lcab', 'распиновка зеркала': 'n-mirr', 'x51 контакты': 'n-wswp', 'a59': 'n-wrear', 's81': 'n-rglass', 'p11': 'n-diag', 'a90 догреватель контакты': 'n-hburn', 'a47': 'n-a25', 'x58': 'g-bconn', 'предохранитель обогрев заднего стекла': 'u-seat11',
  'термостат': 'n-therm', 'помпа': 'n-cpump', 'поменять масло': 'g-oilc', 'поменять антифриз': 'g-coolc', 'поменять ремень': 'g-beltc', 'лампы на щитке': 'g-lamps', 'сбросить сервис': 'g-assy', 'сколько лить масла': 'g-serv', 'компрессия': 'g-esize', 'прокладка головки': 'n-hgask', 'гофра': 'n-flex', 'катализатор': 'n-cat', 'глушитель': 'n-muff', 'сапун': 'n-cvent', 'перегрев': 's-hotm', 'теплообменник': 'n-ocool', 'не работает звуковой сигнал': 'f-hornf', 'старая схема': 'g-oldsch', 'разъём X112': 'n-rwire', 'моторчик заднего дворника не работает': 'f-brear', 'капот': 's-door', 'лонжерон': 's-rust', 'ролик сдвижной двери': 'f-kroll', 'лобовое стекло': 'n-wscr', 'вода в салоне': 's-wet', 'ржавчина': 's-rust', 'трос капота': 'n-hrel', 'снять торпедо': 'g-bdash', 'зазоры': 'g-bgap', 'домкрат': 'n-jack', 'сцепление': 's-clut', 'масло в коробку': 'n-goil', 'выжимной': 'n-cslave', 'трос кпп': 'n-gcsel', 'прокачать сцепление': 'g-gbleed', 'подвесной подшипник': 'n-gishaft', 'кулиса': 'n-glever', 'маховик': 'n-dmf', 'передачи': 's-gear', 'b39': 'n-b39', 'расходомер': 'n-b39', 'Y74': 'n-y74', 'не заводится': 's', 'стартер не крутит': 's-nocrank', 'нет тяги': 's-power', 'чёрный дым': 's-smoke', 'форсунку': 'n-inj', 'турбина': 'n-turbo', 'cnfhnth': 'n-starter', 'гениратор': 'n-alt', 'предохранитель 19': 'f-r41', 'P1187': 'f', 'егр': 'n-egr', 'пахнет соляркой': 's-smell', 'свечи': 'n-glow', 'тнвд': 'n-hpump', 'акб': 'n-batt', 'глохнет на горячую': 's-hot', 'обратка': 'n-preheat', 'центральный замок': 'n-lock', 'прикуриватель': 'n-lighter', 'X53': 'n-lwire', 'gn/sw': 'n-lock', 'Y73': 'n-hpump', 'вентилятор': 'n-fan', 'цвета проводов': 'g-colors', 'тестер': 'g-meter', 'массы кузова': 'g-mass', 'фара': 'n-hlamp', 'стоп-сигнал': 'n-b18', 'K37': 'u-rk37', 'печка': 's-heat', 'дворники': 's-wip', 'стеклоподъёмник': 's-win', 'кондиционер': 's-ac', 'M13': 'n-wmot', 'A20': 'n-a20', 'датчик abs': 'n-absf', 'фильтр салона': 'n-hfilt',
  'шаровая': 'n-fball', 'рейка': 'n-rack', 'шрус': 'n-shaft', 'колодки': 'n-fpad', 'ручник': 's-hand', 'тормоза': 's-brake', 'развал': 'g-align', 'момент затяжки': 'g-torq', 'прокачать': 'g-bleed', 'жидкость гур': 'n-pstank', 'ступица': 'n-fhub', 'стойка стабилизатора': 'n-flink'};
Object.keys(first).forEach(q => { const r = C.search(q), top = r.slice(0, 3).map(x => x.kind + '-' + x.id); ok('поиск «' + q + '»', top.some(t => t === first[q] || t[0] === first[q]) || top.join(', ').split('|')); });
ok('поиск бессмыслицы пуст', !C.search('ъъщщ').length && !C.search('').length);

// линии схем: на телефоне и ПК не проходят сквозь чужие детали и не выходят за край
[[344], [390], [700], [460, 500], [546, 580], [589, 500], [628, 620], [707, 580], [820, 810]].forEach(([W, room]) => { // со вторым числом: компьютер, место по высоте
  const er = [];
  V.views.forEach(v => {
    const g = C.geom(v, W, room), ids = Object.keys(v.at);
    V.links.forEach(l => { const k = l[0] + '>' + l[1]; if (v.at[l[0]] && v.at[l[1]] && !v.way[k] && !(v.skip || []).includes(k)) er.push(v.id + ' нет линии ' + k); });
    Object.keys(v.way).forEach(k => {
      const pts = C.route(v, g, k), ab = k.split('>');
      pts.forEach((p, i) => {
        if (p.x < 2 || p.x > W - 2 || p.y < 0 || p.y > g.H) er.push(v.id + ' ' + k + ' за краем');
        if (!i) return; const q = pts[i - 1];
        if (Math.abs(p.x - q.x) > 1 && Math.abs(p.y - q.y) > 1) er.push(v.id + ' ' + k + ' косая');
        ids.forEach(n => { const b = C.box(v, g, n), m = ab.includes(n) ? 1.5 : -2;
          if (Math.max(p.x, q.x) > b.x + m && Math.min(p.x, q.x) < b.x + b.w - m && Math.max(p.y, q.y) > b.y + m && Math.min(p.y, q.y) < b.y + b.h - m) er.push(v.id + ' ' + k + ' сквозь ' + n); });
      });
    });
    if (room && !v.box && g.H > room) er.push(v.id + ' не помещается по высоте на ' + Math.round(g.H - room));
    ids.forEach((a, i) => ids.slice(i + 1).forEach(b => { const p = C.box(v, g, a), q = C.box(v, g, b); if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) er.push(v.id + ' ' + a + ' на ' + b); }));
  });
  ok('линии схем при ширине ' + W + (room ? ' на компьютере' : ''), [...new Set(er)]);
});

// файлы: всё для работы без сети перечислено в sw.js, обращений к чужим сайтам при загрузке нет
const dir = path.join(__dirname, '../site/vito'), sw = fs.readFileSync(dir + '/sw.js', 'utf8'), html = fs.readFileSync(dir + '/index.html', 'utf8');
ok('номер версии в окне «?» тот же, что у кэша', (/var VER = \[(\d+)/.exec(fs.readFileSync(dir + '/app.js', 'utf8')) || [])[1] === /vito-v(\d+)/.exec(sw)[1]);
ok('скрипты страницы есть в кэше', [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(f => !sw.includes("'" + f + "'") || !fs.existsSync(path.join(dir, f))));
ok('страница не грузит ничего с чужих сайтов', !/(src|href)="https?:/.test(html));
process.exit(bad ? 1 : 0);
