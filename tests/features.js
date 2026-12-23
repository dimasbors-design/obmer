const {chromium}=require('playwright'); const SHOTS=process.env.SHOTS||require('os').tmpdir();
const B='http://127.0.0.1:8091', U='http://127.0.0.1:8765/eda/';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
const api=(p,o={})=>fetch(B+p,{...o,headers:{'X-Key':'k1',...(o.headers||{})}});
(async()=>{
 const br=await chromium.launch();
 const A=await (await br.newContext({viewport:{width:390,height:844}})).newPage();
 A.on('pageerror',e=>console.log('ERR A',e.message)); A.on('dialog',d=>d.accept());
 await A.goto(U); await A.waitForTimeout(800);
 // F1 starter
 await A.click('#tabs button[data-v="v-rec"]'); await A.click('#segBook'); await A.click('#btnRecStart'); await A.waitForTimeout(600);
 const chips=await A.$$eval('#stSec .chip',l=>l.map(x=>x.textContent)); ok(chips.length===10,'sections '+chips.join(', '));
 ok((await A.textContent('#stOk')).includes('200'),'add all = '+await A.textContent('#stOk'));
 await A.click('#stSec .chip[data-s="soup"]'); ok((await A.textContent('#stOk')).includes('175'),'deselect soups -> '+await A.textContent('#stOk'));
 await A.click('#stOk'); await A.waitForTimeout(600);
 ok((await A.$$('#bookList li.link')).length===175,'book has 175');
 await A.click('#btnRecStart'); await A.waitForTimeout(500); ok((await A.textContent('#stOk')).includes('25'),'second time only soups left: '+await A.textContent('#stOk'));
 await A.click('#stOk'); await A.waitForTimeout(500); await A.click('#btnRecStart'); await A.waitForTimeout(500);
 ok((await A.textContent('#toast')).includes('уже'),'third time: '+await A.textContent('#toast'));
 // connect server
 await A.click('#tabs button[data-v="v-shop"]'); await A.click('#btnGear');
 await A.fill('#sSrvUrl',B); await A.fill('#sSrvKey','k1'); await A.click('#btnSrvOk'); await A.waitForTimeout(800);
 ok(await A.isVisible('#btnSrvPair') && await A.isVisible('#srvBkBox'),'pair + backup controls visible');
 // F5 backup
 await A.click('#btnSrvBkNow'); await A.waitForTimeout(1200);
 let l=(await (await api('/api/backups')).json()).list; ok(l.length===1 && l[0].size>10000,'backup on server '+JSON.stringify(l));
 ok((await A.textContent('#srvBkSt')).includes(':'),'status: '+await A.textContent('#srvBkSt'));
 // restore on a clean phone
 const C=await (await br.newContext({viewport:{width:390,height:844}})).newPage(); C.on('dialog',d=>d.accept()); C.on('pageerror',e=>console.log('ERR C',e.message));
 await C.goto(U); await C.waitForTimeout(800); await C.click('#tabs button[data-v="v-shop"]'); await C.click('#btnGear');
 await C.fill('#sSrvUrl',B); await C.fill('#sSrvKey','k1'); await C.click('#btnSrvOk'); await C.waitForTimeout(800);
 await C.click('#btnSrvBkGet'); await C.waitForTimeout(600); ok((await C.textContent('#bkL')).includes('другое'),'list shows other device');
 await C.click('#bkL li'); await C.waitForTimeout(1200);
 await C.click('#v-set [data-back]'); await C.click('#tabs button[data-v="v-rec"]'); await C.click('#segBook'); await C.waitForTimeout(400);
 ok((await C.$$('#bookList li.link')).length===200,'restored 200 recipes on clean phone');
 // F2 pairing
 await A.click('#btnSrvPair'); await A.waitForTimeout(600);
 const code=(await A.textContent('#sheetBox')).match(/\d{6}/)[0]; ok(!!code,'code shown '+code);
 await A.screenshot({path:SHOTS+'/pair-code.png'});
 await A.click('#sheet',{position:{x:5,y:5}});
 const K=await (await br.newContext({viewport:{width:768,height:1024}})).newPage(); K.on('pageerror',e=>console.log('ERR K',e.message));
 let ans=[code==='000000'?'999999':'000000',code], alerts=[]; K.on('dialog',d=>{ if(d.type()==='prompt') d.accept(ans.shift()); else { alerts.push(d.message()); d.accept(); } });
 await K.route('http://10.0.1.69:8091/**', r=>r.continue({url:r.request().url().replace('10.0.1.69','127.0.0.1')}));
 await K.goto('http://127.0.0.1:8765/clock/'); await K.waitForTimeout(1500);
 await K.click('.tm.shop'); await K.waitForTimeout(1000); ok(alerts.length===1 && await K.getAttribute('#sov','class')!=='on','wrong code refused: '+alerts[0]);
 await K.click('.tm.shop'); await K.waitForTimeout(1000); ok(await K.getAttribute('#sov','class')==='on' && await K.evaluate(()=>localStorage.getItem('clockShop'))==='k1','right code -> key saved, shop open');
 await K.click('#sovNo');
 let r2=await fetch(B+'/api/pair.png?code='+code); ok((await r2.arrayBuffer()).byteLength<80,'code is one-time');
 const c2=(await (await api('/api/pair',{method:'POST'})).json()).code; for(let i=0;i<5;i++) await fetch(B+'/api/pair.png?code='+(c2==='111111'?'222222':'111111'));
 ok((await (await fetch(B+'/api/pair.png?code='+c2)).arrayBuffer()).byteLength<80,'code dead after 5 wrong tries');
 // F4 ingredients from clock
 await A.click('#v-set [data-back]').catch(()=>{}); await A.click('#tabs button[data-v="v-rec"]'); await A.click('#segBook'); await A.fill('#bookSearch','Оливье'); await A.waitForTimeout(300);
 await A.click('#bookList li.link'); await A.click('#rIpad'); await A.waitForTimeout(800);
 await K.reload(); await K.waitForTimeout(2000); await K.click('.tm.rec'); await K.waitForTimeout(300);
 ok((await K.$$('.ki')).length===8,'8 ingredient lines'); ok(!(await K.isVisible('[data-k=tmr]')),'no list button yet');
 await K.click('.ki >> nth=0'); await K.click('.ki >> nth=3'); await K.waitForTimeout(200);
 ok((await K.textContent('[data-k=tmr]')).includes('2'),'button: '+await K.textContent('[data-k=tmr]'));
 await K.screenshot({path:SHOTS+'/kitchen-7-ingredients.png'});
 await K.click('[data-k=tmr]'); await K.waitForTimeout(800); ok((await K.textContent('[data-k=tmr]')).includes('В списке'),'sent: '+await K.textContent('[data-k=tmr]'));
 const db=await (await api('/api/list')).json(); console.log(db.items.map(x=>x.t).join(' | '));
 ok(db.items.some(x=>/Картофель/i.test(x.t)) && db.items.some(x=>/Колбаса|куриц/i.test(x.t)),'items in shared list');
 await K.click('[data-k=next]'); await K.waitForTimeout(200); ok((await K.textContent('#kh')).includes('шаг 2') && (await K.textContent('[data-k=tmr]')).includes('25'),'step 2 timer button: '+await K.textContent('[data-k=tmr]'));
 await br.close();})();
