// Улучшения: версия на часах, копия списка на сервере, состояние списка, быстрый запуск, фото рецептов отдельно.
const {chromium}=require('playwright'); const fs=require('fs'), path=require('path');
const B='http://127.0.0.1:8091', U='http://127.0.0.1:8765/eda/';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
const api=(p,o={})=>fetch(B+p,{...o,headers:{'X-Key':'k1','Content-Type':'application/json',...(o.headers||{})}});
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
(async()=>{
 // ---- сервер: копия списка раз в сутки
 await api('/api/sync',{method:'POST',body:JSON.stringify({ops:[{op:'add',item:{id:'a1',t:'Соль'}}]})});
 await api('/api/sync',{method:'POST',body:JSON.stringify({ops:[{op:'add',item:{id:'a2',t:'Сахар'}}]})});
 const cd=path.join(process.env.DATA_DIR||'','shopcopy'); const fl=fs.existsSync(cd)?fs.readdirSync(cd):[];
 ok(fl.length===1 && /^shop-\d{4}-\d\d-\d\d\.json$/.test(fl[0]) && JSON.parse(fs.readFileSync(path.join(cd,fl[0]))).items.length===1,'daily copy of the list: '+fl.join(', '));

 const br=await chromium.launch();
 const ctx=await br.newContext({viewport:{width:390,height:844}});
 const A=await ctx.newPage(); A.on('pageerror',e=>console.log('ERR',e.message)); A.on('dialog',d=>d.accept());
 await A.goto(U); await A.waitForTimeout(1500);
 // ---- фото рецепта отдельно от списка
 fs.writeFileSync(path.join(process.env.SHOTS,'ph.json'),JSON.stringify({app:'ya-em',v:1,recipes:[{id:'rp1',src:'book',name:'С фото',sec:'main',ingr:['Соль'],steps:'1. Раз',photo:PNG},{id:'rp2',src:'book',name:'Без фото',sec:'main',ingr:['Соль'],steps:'1. Раз'}]}));
 await A.setInputFiles('#fImport',path.join(process.env.SHOTS,'ph.json')); await A.waitForTimeout(800);
 const kv=k=>A.evaluate(k=>new Promise(r=>{const o=indexedDB.open('ya-em');o.onsuccess=()=>{const q=o.result.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>r(q.result===undefined?null:q.result);};}),k);
 let rec=await kv('recipes'); ok(rec.length===2 && !rec[0].photo && rec[0].ph===1 && (await kv('rph:rp1'))===PNG,'photo stored apart from the list');
 await A.reload(); await A.waitForTimeout(1200);
 await A.click('#tabs button[data-v="v-rec"]'); await A.click('#segBook'); await A.waitForTimeout(400);
 ok(await A.$eval('#bookList li.link img.thumb',e=>e.src.startsWith('data:image/png')).catch(()=>false),'photo shown after restart');
 await A.click('#bookList li.link >> nth=0'); await A.waitForTimeout(300); await A.click('#rDel'); await A.waitForTimeout(500);
 ok((await kv('rph:rp1'))===null && (await kv('recipes')).length===1,'photo removed with the recipe');
 // ---- состояние общего списка
 await A.click('#tabs button[data-v="v-shop"]'); await A.click('#btnGear');
 await A.fill('#sSrvUrl',B); await A.fill('#sSrvKey','k1'); await A.click('#btnSrvOk'); await A.waitForTimeout(800); await A.click('#v-set [data-back]');
 ok(/Связь с сервером: \d/.test(await A.textContent('#srvSt')),'status ok: '+await A.textContent('#srvSt'));
 await A.route(B+'/api/sync',r=>r.abort());
 await A.fill('#shopIn','Перец'); await A.click('#btnShopAdd'); await A.waitForTimeout(1500);
 const st=await A.textContent('#srvSt'); ok(/не отправлено: 1/.test(st) && /последняя связь \d/.test(st),'status when server is down: '+st);
 await A.unroute(B+'/api/sync'); await A.fill('#shopIn','Лук'); await A.click('#btnShopAdd'); await A.waitForTimeout(1500);
 ok(/Связь с сервером: \d/.test(await A.textContent('#srvSt')) && (await (await api('/api/list')).json()).items.some(x=>x.t==='Перец'),'recovers and sends the pending item');
 // ---- быстрый запуск: сохранённая версия без сети
 await ctx.setOffline(true); const t0=Date.now(); await A.reload().catch(()=>{}); await A.waitForSelector('#tabs',{timeout:5000}).catch(()=>{});
 ok(await A.$('#tabs')!==null && Date.now()-t0<3000,'opens from saved copy in '+(Date.now()-t0)+' ms without network');
 await ctx.setOffline(false);
 // ---- часы: строка версии слева от времени
 const K=await (await br.newContext({viewport:{width:768,height:1024}})).newPage(); K.on('pageerror',e=>console.log('ERR K',e.message));
 await K.goto('http://127.0.0.1:8765/clock/'); await K.waitForTimeout(1500);
 const bx=s=>K.$eval(s,e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round)});
 const v=await bx('#ver'), t=await bx('#time'); ok(v[2]<=t[0] && v[1]>=t[1] && v[3]<=t[3],'version line left of the time: ver '+v+' time '+t+' text '+await K.textContent('#ver'));
 await K.screenshot({path:path.join(process.env.SHOTS,'clock-version.png')});
 await K.setViewportSize({width:1024,height:768}); await K.waitForTimeout(300); await K.screenshot({path:path.join(process.env.SHOTS,'clock-version-land.png')});
 console.log('land ver',await bx('#ver'),'time',await bx('#time'));
 await br.close();
})();
// ---- часы: запасное обновление по version.txt (приложение с экрана «Домой» не видит новый офлайн-кэш)
(async()=>{
 const br=await chromium.launch(); const K=await (await br.newContext({viewport:{width:768,height:1024}})).newPage();
 let cur='01.01 00:00'; const page=fs.readFileSync(path.join(__dirname,'../site/clock/index.html'),'utf8');
 await K.route(/\/clock\/(index\.html)?(\?.*)?$/,r=>r.fulfill({contentType:'text/html; charset=utf-8',body:page.replace('<span id="verV">dev<','<span id="verV">'+(r.request().url().includes('v=')?'02.02 00:00':cur)+'<')}));
 await K.route(/version\.txt/,r=>r.fulfill({contentType:'text/plain',body:'02.02 00:00\n'}));
 await K.goto('http://127.0.0.1:8765/clock/'); await K.waitForTimeout(3000);
 ok((await K.textContent('#verV'))==='01.01 00:00' && !K.url().includes('v='),'old version shown first');
 await K.waitForFunction(()=>location.search.indexOf('v=')>=0,null,{timeout:100000}).catch(()=>{}); await K.waitForTimeout(2000);
 ok(K.url().includes('v=02.02') && (await K.textContent('#verV'))==='02.02 00:00','clock reopened itself with the new version: '+K.url().split('/').pop());
 await K.waitForTimeout(80000); const u=K.url(); ok(u.includes('v=02.02') && (await K.textContent('#verV'))==='02.02 00:00','no further reloads once versions match');
 await br.close();
})();
