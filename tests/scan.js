// Сканер: карточка «не найдено», повтор при сбое базы, внутренние коды магазинов, проверка чисел и чтение таблицы.
const {chromium}=require('playwright'); const path=require('path');
const SHOTS=process.env.SHOTS||require('os').tmpdir();
const E=require('../site/eda/core.js');
const U='http://127.0.0.1:8765/eda/';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// ---- разбор текста таблицы (без браузера)
const parse=t=>{const i={}; const n=E.parseNutritionText(t,i); return {n,i};};
const pick=(n,ks)=>ks.map(k=>n[k]===undefined?null:n[k]);
const ALL=['kcal','fat','sat','carbs','sugars','protein','salt'];
let r=parse('Поживна цінність на 100 г продукту:\nЕнергетична цінність 1046 кДж / 250 ккал\nЖири 12,5 г\nз них насичені 4,3 г\nВуглеводи 28,0 г\nз них цукри 3,1 г\nБілки 6,4 г\nСіль 1,2 г');
ok(eq(pick(r.n,ALL),[250,12.5,4.3,28,3.1,6.4,1.2]) && !r.i.check.length && r.i.sure,'clean table: all seven values, calories confirmed by kJ');
r=parse('Пищевая ценность на 100 г: белки 6,4 г, жиры 12,5 г, в том числе насыщенные 4,3 г, углеводы 28,0 г, в том числе сахара 3,1 г, соль 1,2 г. Энергетическая ценность 250 ккал');
ok(eq(pick(r.n,ALL),[250,12.5,4.3,28,3.1,6.4,1.2]),'russian line: all seven values');
// так распознаватель прочитал настоящую банку майонеза: «g (г)» приклеилось к числам, «Жири» стало «Жии»
const JAR='Ї Поживна цінність на 1099 ($ продукту:\n"| Енергетична | 2334 К) (кДж)/\n\n; інність 567 Кса! (ккал\n\nа |Жии | 61090) |\nз|знихнасичені| 7090)\n+ |Вулеводи | 2990) |\nа |3нихцуюи | 26909 |\nАХ\n\nХІбли | 189 |\nхіФь | м |';
const jar=parse(JAR);
ok(eq(pick(jar.n,ALL),[567,61,7,2.9,2.6,null,null]) && jar.i.sure,'glued jar table repaired: '+JSON.stringify(jar.n));
ok(['fat','sat','carbs','sugars'].every(k=>jar.i.check.includes(k)),'repaired values are marked for checking');
r=parse('Жири 612917 з них насичені 7297 567 ккал'); ok(r.n.fat===61.2 && r.n.sat===7.2 && r.n.fat<100,'612917 never stays: '+JSON.stringify(r.n));
r=parse('Енергетична цінність 567 ккал\nЖири 6109 (г)\nз них насичені 709 (г)\nВуглеводи 2,9 9 (г)'); ok(r.n.fat===61 && r.n.sat===7 && r.n.carbs===2.9,'lost comma restored with calories: '+JSON.stringify(r.n));
r=parse('Жири 12 г, з них насичені 45 г, вуглеводи 95 г, білки 40 г'); ok(!Object.keys(r.n).length && r.i.dropped.length===4,'impossible set without calories is dropped, not guessed');
r=parse('Склад: олія соняшникова рафінована, вода питна, цукор, яєчний порошок, сіль кухонна, оцет (1,45%), жирних кислот 0,5'); ok(!Object.keys(r.n).length,'composition text gives no numbers');
const one=parse('М, Ше 7 Ксаї — та\n“т | 61090) |'), m=E.mergeNutr(one.n,one.i,jar.n,jar.i);
ok(m.n.kcal===567 && m.n.fat===61 && !m.check.includes('kcal'),'two readings merged: confirmed 567 wins over 7');
ok(eq(E.nutrBad({fat:612917,sat:7}),['fat']) && eq(E.nutrBad({fat:5,sat:7}).sort(),['fat','sat']) && !E.nutrBad({kcal:567,fat:61,sat:7,carbs:2.9,sugars:2.6,protein:1.3,salt:1.1}).length,'impossible numbers detected');
ok(E.storeCode('2999300060150') && E.storeCode('0412345678903') && !E.storeCode('4820044096724') && !E.storeCode('5900857009711'),'store codes recognised');

(async()=>{
 const br=await chromium.launch();
 // без фонового кэша страницы, чтобы запросы к базам шли через подмену
 const mk=async()=>{const p=await (await br.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})).newPage(); p.on('pageerror',e=>console.log('ERR',e.message)); p.on('dialog',d=>d.accept()); await p.goto(U); await p.waitForTimeout(800); return p;};
 const BASE=/open(food|beauty|products)facts\.org/;
 const json=o=>({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(o)});
 const scan=async(p,code)=>{await p.click('#tabs button[data-v="v-scan"]'); await p.fill('#codeIn',code); await p.click('#btnCode'); await p.waitForSelector('#v-product.on',{timeout:40000});};
 const prod=(p,code)=>p.evaluate(c=>new Promise(r=>{const o=indexedDB.open('ya-em');o.onsuccess=()=>{const q=o.result.transaction('products').objectStore('products').get(c);q.onsuccess=()=>r(q.result||null);};}),code);
 const view=p=>p.$eval('.view.on',e=>e.id);

 // ---- карточка «не найдено»: название и сохранение сразу
 let A=await mk(); await A.route(BASE,rt=>rt.fulfill(json({status:0})));
 await scan(A,'4820044096724');
 ok(/нет ни в одной/.test(await A.textContent('#product')) && await A.$('#mName') && await A.$('#mFront') && await A.$('#mIngr') && await A.$('#mNutr') && !(await A.$('#pRetry')) && !(await A.$('#mAi')),'not found card: name field and photo buttons, no retry');
 await A.screenshot({path:path.join(SHOTS,'scan-not-found.png')});
 await A.click('#mSave'); await A.waitForTimeout(300); ok(await A.$('#mName')!==null && !(await prod(A,'4820044096724')),'empty name is not saved');
 await A.fill('#mName','Соус Королівський смак'); await A.click('#mKind .chip[data-k="food"]'); await A.click('#mSave'); await A.waitForTimeout(500);
 let q=await prod(A,'4820044096724');
 ok(q && q.name==='Соус Королівський смак' && q.own===true && q.kind==='food' && /Соус Королівський смак/.test(await A.textContent('#product h2')),'quick save makes own product and shows its card');
 await scan(A,'4820044096724');
 ok(/Соус Королівський смак/.test(await A.textContent('#product h2')),'second scan opens the saved product');
 // ---- кнопка фото открывает форму с названием и выбор снимка
 await scan(A,'4820187080055');
 await A.fill('#mName','Гірчиця Вінницька');
 const [fc]=await Promise.all([A.waitForEvent('filechooser',{timeout:5000}).catch(()=>null), A.click('#mNutr')]);
 ok(fc!==null && await view(A)==='v-edit' && await A.inputValue('#eName')==='Гірчиця Вінницька' && await A.inputValue('#eCode')==='4820187080055','table photo button: form with the name, photo chooser opens');

 // ---- сбой баз: одна повторная попытка, честное сообщение и кнопка повтора
 let C=await mk(), calls=0, down=true;
 await C.route(BASE,rt=>{ if(down){calls++; return rt.abort('failed');} return rt.fulfill(json(/openfoodfacts/.test(rt.request().url())?{status:1,product:{code:'4820189295341',product_name:'Бренді Aznauri',brands:'Aznauri'}}:{status:0})); });
 await scan(C,'4820189295341');
 ok(/не ответила/.test(await C.textContent('#product')) && await C.$('#pRetry') && calls===4,'bases down: says so and offers retry; requests '+calls);
 await C.screenshot({path:path.join(SHOTS,'scan-base-fail.png')});
 down=false; await C.click('#pRetry'); await C.waitForSelector('#product h2',{timeout:20000}).catch(()=>{});
 ok(/Aznauri/.test(await C.textContent('#product')),'retry finds the product when the base is back');
 let D=await mk(), n=0;
 await D.route(BASE,rt=>{ if(/openfoodfacts/.test(rt.request().url()) && ++n===1) return rt.abort('failed'); return rt.fulfill(json(/openfoodfacts/.test(rt.request().url())?{status:1,product:{code:'4820244500113',product_name:'Сироп Monik'}}:{status:0})); });
 await scan(D,'4820244500113');
 ok(/Monik/.test(await D.textContent('#product')) && n===2,'one failed answer is retried and the product is found');

 // ---- внутренний код магазина
 let F=await mk(); await F.route(BASE,rt=>rt.fulfill(json(/openfoodfacts/.test(rt.request().url())?{status:1,product:{code:'2999300060150',product_name:'Monohydrat'}}:{status:0})));
 await scan(F,'2999300060150');
 ok(/Monohydrat/.test(await F.textContent('#product')) && /внутренний код магазина/.test(await F.textContent('#product')) && await F.$('#pNotMine'),'store code: found product comes with a warning');
 await F.screenshot({path:path.join(SHOTS,'scan-store-code.png')});
 await F.click('#pNotMine'); await F.waitForSelector('#mName');
 ok(/внутренний код магазина/.test(await F.textContent('#product')) && !(await prod(F,'2999300060150')),'"not my product" removes it and offers to name it');
 await F.fill('#mName','Креатин'); await F.click('#mSave'); await F.waitForTimeout(500);
 ok(!(await F.$('#pNotMine')) && (await prod(F,'2999300060150')).own===true,'own product under a store code has no warning');
 await F.unroute(BASE); await F.route(BASE,rt=>rt.fulfill(json({status:0})));
 await scan(F,'2999300073761');
 ok(/внутренний код магазина/.test(await F.textContent('#product')) && !/нет ни в одной/.test(await F.textContent('#product')),'store code not found: explains why');
 await scan(D,'4820244500113'); ok(!(await D.$('#pNotMine')),'ordinary code has no warning');

 // ---- домашний сервер: zakaz.ua по штрихкоду и поиск по названию в магазинах
 const SRV=/^http:\/\/srv\.test\//; let srvLog=[];
 const srvPage=async(handler)=>{const p=await mk(); await p.evaluate(()=>new Promise(r=>{const o=indexedDB.open('ya-em');o.onsuccess=()=>{const t=o.result.transaction('kv','readwrite');t.objectStore('kv').put({lang:'ru',srvUrl:'http://srv.test',srvKey:'k'},'settings');t.oncomplete=r;};}));
   await p.route(SRV,rt=>{const u=new URL(rt.request().url()); srvLog.push(u.pathname+u.search); return handler(u,rt);}); await p.reload(); await p.waitForTimeout(800); return p;};
 const ZK={src:'zakaz',id:'4820187080055',name:'Оцет Гостинна Оселя 9% 1л',brand:'',quantity:'',ingredients:'',nutr:{},image:''};
 let Z=await srvPage((u,rt)=>rt.fulfill(json(u.pathname==='/api/shop/code'?{item:u.searchParams.get('ean')==='4820187080055'?ZK:null}:{})));
 await Z.route(BASE,rt=>rt.fulfill(json({status:0})));
 await scan(Z,'4820187080055');
 ok(/Оцет Гостинна Оселя/.test(await Z.textContent('#product h2')) && /zakaz\.ua/.test(await Z.textContent('#product')) && srvLog.some(x=>/\/api\/shop\/code\?ean=4820187080055/.test(x)),'zakaz.ua finds the product by exact code after the open bases');
 srvLog=[]; await scan(Z,'2999300073761');
 ok(!srvLog.some(x=>/shop\/code/.test(x)) && await Z.$('#mFind'),'store codes are not sent to zakaz.ua; name search is offered');
 // открытая база вернула товар без названия: название из zakaz.ua, КБЖУ из базы
 let Z2=await srvPage((u,rt)=>rt.fulfill(json({item:{...ZK,id:'4820244500113',name:'Сироп Monik Ірландський лікер 200мл'}})));
 await Z2.route(BASE,rt=>rt.fulfill(json(/openfoodfacts/.test(rt.request().url())?{status:1,product:{code:'4820244500113',nutriments:{'energy-kcal_100g':262,carbohydrates_100g:65.4}}}:{status:0})));
 await scan(Z2,'4820244500113'); q=await prod(Z2,'4820244500113');
 ok(q && /Monik/.test(q.name) && q.nutr.kcal===262 && q.nutr.carbs===65.4,'nameless open-base product gets its name from zakaz.ua and keeps its numbers');
 // поиск по названию: список, выбор, форма заполнена
 const FOUND={items:[{src:'atb',id:'/product/hustinki',name:'Хустинки паперові 10*6 шт Розумний вибір',quantity:'',image:''},{src:'silpo',id:'oliia-1',name:'Олія Своя лінія',quantity:'0,9л',image:''}],failed:['avrora']};
 const ITEM={src:'atb',id:'/product/hustinki',name:'Хустинки паперові 10*6 шт Розумний вибір',brand:'Розумний вибір',quantity:'60 шт',ingredients:'',nutr:{},image:''};
 let N=await srvPage((u,rt)=>rt.fulfill(json(u.pathname==='/api/shop/find'?FOUND:u.pathname==='/api/shop/item'?{item:ITEM}:{item:null})));
 await N.route(BASE,rt=>rt.fulfill(json({status:0})));
 await scan(N,'4820204910105');
 await N.fill('#mName','хустинки розумний вибір'); await N.click('#mFind'); await N.waitForSelector('#mFound li',{timeout:10000});
 const txt=await N.textContent('#mFound');
 ok((await N.$$('#mFound li')).length===2 && /АТБ/.test(txt) && /Сільпо/.test(txt) && /Не ответили: Аврора/.test(txt) && srvLog.some(x=>/shop\/find\?q=/.test(x)),'name search shows the list with store names and who did not answer');
 await N.screenshot({path:path.join(SHOTS,'scan-name-search.png')});
 ok(!(await prod(N,'4820204910105')),'nothing is saved before the person picks');
 await N.click('#mFound li[data-i="0"]'); await N.waitForSelector('#v-edit.on',{timeout:10000});
 ok(await N.inputValue('#eName')===ITEM.name && await N.inputValue('#eBrand')==='Розумний вибір' && await N.inputValue('#eQty')==='60 шт' && await N.inputValue('#eCode')==='4820204910105','picked product fills the form under the scanned code');
 await N.click('#btnSave'); await N.waitForSelector('#v-product.on',{timeout:5000}); q=await prod(N,'4820204910105');
 ok(q && q.own===true && q.name===ITEM.name,'saved to own base after the check');
 let NE=await srvPage((u,rt)=>rt.fulfill(json({items:[],failed:[]}))); await NE.route(BASE,rt=>rt.fulfill(json({status:0})));
 await scan(NE,'4820204910105'); await NE.fill('#mName','щось'); await NE.click('#mFind'); await NE.waitForTimeout(800);
 ok(/ничего не нашлось/.test(await NE.textContent('#mFound')),'empty search says so');
 let NS=await mk(); await NS.route(BASE,rt=>rt.fulfill(json({status:0}))); await scan(NS,'4820204910105');
 ok(!(await NS.$('#mFind')) && /домашний сервер/.test(await NS.textContent('#product')),'without the home server the card explains where the search comes from');

 // ---- невозможные числа не сохраняются
 let G=await mk(); await G.click('#btnNoCode'); await G.fill('#eName','Майонез'); await G.fill('#n_fat','612917'); await G.fill('#n_sat','7297'); await G.click('#btnSave'); await G.waitForTimeout(400);
 ok(await view(G)==='v-edit' && await G.$eval('#n_fat',e=>e.classList.contains('bad')) && /так быть не может/.test(await G.textContent('#toast')),'612917 g of fat is not saved, the field is marked');
 await G.fill('#n_fat','61'); await G.fill('#n_sat','7'); await G.click('#btnSave'); await G.waitForSelector('#v-product.on',{timeout:5000}).catch(()=>{});
 ok(await view(G)==='v-product' && /Майонез/.test(await G.textContent('#product')),'corrected numbers are saved');

 // ---- чтение таблицы с фото (распознавание в телефоне): рисуем ровную таблицу и отдаём её как снимок
 const T=await br.newPage({viewport:{width:1020,height:760}});
 await T.setContent('<body style="margin:0;background:#f3ecd0;font-family:Arial,sans-serif"><div style="padding:60px;width:900px"><table style="border-collapse:collapse;font-size:34px;color:#22264a;width:800px" border="2" cellpadding="10">'
  +'<tr><td colspan="2" style="background:#2a3a9a;color:#fff"><i>Поживна цінність на 100 g (г) продукту:</i></td></tr><tr><td>Енергетична цінність</td><td>1046 kJ (кДж)/ 250 kcal (ккал)</td></tr>'
  +'<tr><td>Жири</td><td>12,5 g (г)</td></tr><tr><td>з них насичені</td><td>4,3 g (г)</td></tr><tr><td>Вуглеводи</td><td>28,0 g (г)</td></tr><tr><td>з них цукри</td><td>3,1 g (г)</td></tr><tr><td>Білки</td><td>6,4 g (г)</td></tr><tr><td>Сіль</td><td>1,2 g (г)</td></tr></table></div>');
 const png=path.join(SHOTS,'scan-table.png'); await T.screenshot({path:png}); await T.close();
 let H=await mk(); await H.click('#btnNoCode'); await H.setInputFiles('#fNutr',png);
 await H.waitForFunction(()=>/Нашёл значений|Не получилось/.test(document.getElementById('ocrNutrSt').textContent),null,{timeout:150000}).catch(()=>{});
 const val=await H.evaluate(()=>['kcal','fat','sat','carbs','sugars','protein','salt'].map(k=>document.getElementById('n_'+k).value));
 ok(eq(val,['250','12,5','4,3','28','3,1','6,4','1,2']) && !(await H.$('#nutrBlock input.chk')),'table photo read in the phone: '+val.join(' | ')+' ; '+await H.textContent('#ocrNutrSt'));
 await br.close();
})();
