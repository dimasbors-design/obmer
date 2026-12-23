const {chromium}=require('playwright'); const SHOTS=process.env.SHOTS||require('os').tmpdir(); const fs=require('fs');
const B='http://127.0.0.1:8091', U='http://127.0.0.1:8765/eda/';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
const api=(p,o={})=>fetch(B+p,{...o,headers:{'X-Key':'k1',...(o.headers||{})}});
(async()=>{
 // ---- server
 let r=await fetch(B+'/api/add?key=bad&text=x'); let buf=Buffer.from(await r.arrayBuffer());
 ok(r.status===200 && buf[6]===2,'bad key on /api/add -> 2x1 image');
 r=await api('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ops:[{op:'add',item:{id:'x"><img>',t:'плохой'}},{op:'add',item:{id:'iok1',t:'Соль'}}]})});
 let db=await r.json(); ok(db.items.length===1 && db.items[0].id==='iok1','server drops bad id, keeps good');
 r=await api('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"ops":[],"x":"'+'a'.repeat(1100000)+'"}'}).catch(e=>({status:'err '+e.message}));
 ok(r.status===413,'big body -> '+r.status);
 r=await fetch(B+'/api/list?key=k'); ok(r.status===401,'short wrong key 401');
 await api('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ops:[{op:'del',item:{id:'iok1'}}]})});

 const br=await chromium.launch();
 const mk=async()=>{const p=await (await br.newContext({viewport:{width:390,height:844}})).newPage(); p.on('pageerror',e=>console.log('ERR',e.message)); p.on('dialog',d=>d.accept()); await p.goto(U); await p.waitForTimeout(800); return p;};
 // ---- 1 xss via backup file
 let A=await mk();
 const bad='z"><img src=x onerror="window.__xss=1">';
 fs.writeFileSync(SHOTS+'/bad.json',JSON.stringify({app:'ya-em',v:1,profiles:[{id:bad,name:'Зло'}],shop:{cur:'lbad',lists:[{id:'lbad',name:'Тест',items:[{id:bad,t:'Молоко'},{id:bad+'2',t:'Хлеб',done:true,dt:1}]}]}}));
 await A.setInputFiles('#fImport',SHOTS+'/bad.json'); await A.waitForTimeout(800);
 await A.click('#tabs button[data-v="v-shop"]'); await A.waitForTimeout(300); await A.selectOption('#shopSel','lbad'); await A.waitForTimeout(400);
 const ids=await A.$$eval('#shopList li.it, #shopDoneList li',l=>l.map(x=>x.getAttribute('data-id')));
 ok(!(await A.evaluate(()=>window.__xss)) && ids.includes(bad),'ids escaped, no code run; rows '+ids.length);
 await A.click('#shopList li.it .ck').catch(()=>{}); await A.waitForTimeout(300);
 ok(!(await A.evaluate(()=>window.__xss)),'still clean after tap');
 // ---- 8 dictation
 for(const q of ['сок яблочный хлеб','молоко белый хлеб','сметана сыр']){ await A.fill('#shopIn',q); await A.click('#btnShopAdd'); await A.waitForTimeout(400); }
 const sp=await A.$$eval('#shopList li.it .tx',l=>l.map(x=>x.textContent)); ok(sp.includes('Сок яблочный') && sp.includes('Хлеб белый') && sp.includes('Сыр'),'dictation split: '+sp.join(' | '));
 // ---- 7 wrong key
 let C=await mk(); await C.click('#tabs button[data-v="v-shop"]'); await C.click('#btnGear');
 await C.fill('#sSrvUrl',B); await C.fill('#sSrvKey','wrong'); await C.click('#btnSrvOk'); await C.waitForTimeout(700);
 ok((await C.textContent('#toast')).includes('ключ'),'wrong key toast: '+await C.textContent('#toast'));
 // ---- 5 timeout: server never answers
 let D=await mk(); await D.route(B+'/api/sync',()=>{}); await D.click('#tabs button[data-v="v-shop"]'); await D.click('#btnGear');
 await D.fill('#sSrvUrl',B); await D.fill('#sSrvKey','k1'); const t0=Date.now(); await D.click('#btnSrvOk');
 await D.waitForFunction(()=>/связи/.test(document.getElementById('toast').textContent),null,{timeout:15000}).catch(()=>{});
 ok(/связи/.test(await D.textContent('#toast')) && Date.now()-t0<11000,'hung sync gives up after '+Math.round((Date.now()-t0)/1000)+' s: '+await D.textContent('#toast'));
 // ---- 6 max_tokens
 let Ek=await mk(); await Ek.route('https://api.anthropic.com/**',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({stop_reason:'max_tokens',content:[{type:'text',text:'{"recipes":[{"name":"Бор'}]})}));
 await Ek.click('#tabs button[data-v="v-shop"]'); await Ek.click('#btnGear'); await Ek.fill('#sKey','sk-test'); await Ek.click('#btnKeySave');
 await Ek.click('#v-set [data-back]'); await Ek.click('#tabs button[data-v="v-rec"]'); await Ek.waitForTimeout(300);
 await Ek.fill('#cookIn','картофель'); await Ek.click('#btnCookAdd'); await Ek.click('#btnCookGo'); await Ek.waitForTimeout(500);
 await Ek.click('#btnCookAi'); await Ek.waitForTimeout(800);
 ok((await Ek.textContent('#crAi')).includes('не поместился'),'cut answer: '+await Ek.textContent('#crAi'));
 // ---- 10 dropped answer + delete elsewhere
 let F=await mk(); await F.click('#tabs button[data-v="v-shop"]'); await F.click('#btnGear');
 await F.fill('#sSrvUrl',B); await F.fill('#sSrvKey','k1'); await F.click('#btnSrvOk'); await F.waitForTimeout(800); await F.click('#v-set [data-back]');
 let n=0; await F.route(B+'/api/sync',async rt=>{ n++; if(n===1){ const resp=await rt.fetch(); const j=await resp.json(); const a=j.items.find(x=>x.t==='Гречка');
     await F.fill('#shopIn','Рис'); await F.click('#btnShopAdd');   // правка во время запроса
     await api('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ops:[{op:'del',item:{id:a.id}}]})});   // другой телефон удалил
     await rt.fulfill({response:resp}); } else rt.continue(); });
 await F.fill('#shopIn','Гречка'); await F.click('#btnShopAdd'); await F.waitForTimeout(3000);
 db=await (await api('/api/list')).json(); const names=db.items.map(x=>x.t);
 ok(names.includes('Рис') && !names.includes('Гречка'),'deleted elsewhere stays deleted; server: '+names.join(', ')+' (sync calls '+n+')');
 ok(!(await F.$$eval('#shopList li.it .tx',l=>l.map(x=>x.textContent))).includes('Гречка'),'phone list has no Гречка');
 // ---- sw offline
 let G=await mk(); await G.waitForTimeout(1500); await G.context().setOffline(true); await G.reload().catch(e=>console.log('reload',e.message)); await G.waitForTimeout(1000);
 ok(await G.$('#tabs')!==null,'opens offline from saved copy');

 // ---- clock
 const K=await (await br.newContext({viewport:{width:768,height:1024}})).newPage(); K.on('pageerror',e=>console.log('ERR K',e.message));
 let ans=['wrongkey']; K.on('dialog',d=>{ if(d.type()==='prompt') d.accept(ans.shift()||''); else d.accept(); });
 let down=false; await K.route('http://10.0.1.69:8091/**', r=> down? r.abort() : r.continue({url:r.request().url().replace('10.0.1.69','127.0.0.1')}));
 await K.goto('http://127.0.0.1:8765/clock/'); await K.waitForTimeout(1500);
 await K.click('.tm.shop'); await K.fill('#sovIn','сыр'); await K.click('#sovGo'); await K.waitForTimeout(800);
 ok((await K.textContent('#sovMsg')).includes('не подошёл') && await K.evaluate(()=>localStorage.getItem('clockShop'))===null,'wrong key: '+await K.textContent('#sovMsg'));
 await K.click('#sovNo'); ans=['k1']; await K.click('.tm.shop'); down=true;
 for(let i=0;i<3;i++){ await K.fill('#sovIn','сыр'); await K.click('#sovGo'); await K.waitForTimeout(500); }
 ok((await K.textContent('#sovMsg')).includes('нет связи') && await K.evaluate(()=>localStorage.getItem('clockShop'))==='k1','3 failures with server down: key kept');
 down=false; await K.click('#sovGo'); await K.waitForTimeout(800); ok((await K.textContent('#sovMsg')).includes('В списке'),'then sends fine');
 await K.click('#sovNo');
 // long recipe name + 3 timers
 await api('/api/kitchen',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Сырники со сметаной и изюмом',steps:[{t:'Шаг один 5 мин',min:5},{t:'Шаг два'}]})});
 await K.reload(); await K.waitForTimeout(2500);
 const fit=await K.$eval('.tm.rec',e=>[e.scrollWidth,e.clientWidth,e.style.fontSize,e.textContent]); ok(fit[0]<=fit[1],'recipe name fits '+JSON.stringify(fit));
 for(let i=0;i<3;i++){ await K.click('.tm.add'); await K.waitForTimeout(200); await K.click('#ov [data-x=start]'); await K.waitForTimeout(300); }
 const bx=await K.$$eval('#side .tm',l=>l.map(e=>{const r=e.getBoundingClientRect(); return [e.className, Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)];}));
 console.log(JSON.stringify(bx)); const inv=await K.$eval('#inv',e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)];}); console.log('inv',inv);
 await K.screenshot({path:SHOTS+'/clock-3-timers.png'});
 await br.close();
})();
