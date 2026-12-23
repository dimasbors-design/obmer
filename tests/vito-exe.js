// «Вито 638.exe» на Windows: окно открывается, каталог внутри целый, ссылки уходят в обычный браузер, чтение номера с фото работает.
// Запуск только на Windows после vito-win/build.sh: node vito-exe.js
const {chromium} = require('playwright'), {spawn, execFileSync} = require('child_process'), path = require('path'), fs = require('fs'), os = require('os');
const EXE = path.join(__dirname, '..', 'vito-win', 'Вито 638.exe');
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ': ' + JSON.stringify(x))); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const ps = s => execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + s], {encoding: 'utf8'}).trim();
const desktop = () => { const f = path.join(__dirname, 'exe-desktop.jpg'); ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing;$s=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$i=New-Object Drawing.Bitmap $s.Width,$s.Height;[Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size);$i.Save('${f}', [Drawing.Imaging.ImageFormat]::Jpeg)`); console.log('SNIMOK ' + fs.readFileSync(f).toString('base64')); }; // снимок экрана в журнал: файлы проверки без входа в GitHub не скачать
(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'vito-'));
  ps(`Set-DisplayResolution -Width 1920 -Height 1080 -Force -ErrorAction SilentlyContinue | Out-Null; $k='HKLM:\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments'; New-Item $k -Force | Out-Null; Set-ItemProperty $k '*' '--remote-debugging-port=9333'`);   // сервер GitHub работает от администратора, другие способы WebView2 там не слушает
  const app = spawn(EXE, [], {env: {...process.env, WEBVIEW2_USER_DATA_FOLDER: data}, stdio: 'inherit'});
  let code = null; app.on('exit', c => { code = c; });
  let b;
  for (let i = 0; i < 40 && !b && code === null; i++) { await wait(500); b = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => null); }
  if (!b) { desktop(); console.log(ps(`Get-Process -Id ${app.pid} | Format-List Name,MainWindowTitle,Responding; Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Select-Object -First 3 -ExpandProperty CommandLine`)); }
  ok('программа запустилась', !!b, code); if (!b) process.exit(1);
  const c = b.contexts()[0]; let p; for (let i = 0; i < 20 && !p; i++) { p = c.pages().find(x => /\/vito\//.test(x.url())); await wait(250); }
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.waitForSelector('.nd');
  ok('заголовок окна', ps(`(Get-Process -Id ${app.pid}).MainWindowTitle`) === 'Вито 638', ps(`(Get-Process -Id ${app.pid}).MainWindowTitle`));
  const size = await p.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]); console.log('окно', size.join(' × '));
  ok('раскладка для компьютера', size[0] >= 960, size);
  const views = await p.evaluate(() => VITO.views.map(v => v.id)); let empty = [];
  for (const v of views) { await p.evaluate(v => { location.hash = 'v-' + v; }, v); await wait(150); if (!await p.evaluate(() => document.querySelectorAll('.nd, .slot').length)) empty.push(v); }
  ok('открываются все схемы и блоки: ' + views.length, !empty.length, empty);
  await p.evaluate(() => { location.hash = 'n-abs'; }); await wait(400);
  ok('карточка открывается', await p.evaluate(() => document.body.innerText.includes('Блок ABS') && document.body.innerText.includes('Контакты и провода')));
  desktop();

  // ссылка на источник: программа остаётся на месте, второго своего окна не открывает
  const seen = await p.evaluate(() => { const f = window.openInBrowser; window.__u = []; window.openInBrowser = u => { window.__u.push(u); return f(u); }; return typeof f; });
  ok('открытие ссылок подключено', seen === 'function', seen);
  const before = c.pages().length, url = p.url(), edge = +ps('@(Get-Process msedge,chrome,firefox -ErrorAction SilentlyContinue).Count');
  await p.evaluate(() => document.querySelector('a[target="_blank"]').click()); await wait(4000);
  ok('ссылка ушла в обычный браузер', (await p.evaluate(() => window.__u.length)) === 1 && c.pages().length === before && p.url() === url && +ps('@(Get-Process msedge,chrome,firefox -ErrorAction SilentlyContinue).Count') > edge, [before, c.pages().length]);

  // чтение номера с фото: распознаватель лежит внутри программы
  await p.click('[data-tab=list]');
  const label = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#e9e9e4'; g.fillRect(0, 0, 1200, 900); g.fillStyle = '#111'; g.font = 'bold 46px Arial'; g.fillText('A 638 540 12 17', 420, 440); g.font = '30px Arial'; g.fillText('Mercedes-Benz', 420, 380); return c.toDataURL('image/png').split(',')[1]; });
  await p.setInputFiles('#pf', {name: 'l.png', mimeType: 'image/png', buffer: Buffer.from(label, 'base64')}); await p.waitForSelector('#pc');
  const cb = await p.locator('#pc').boundingBox(); await p.locator('#pc').click({position: {x: cb.width * .5, y: cb.height * .47}});
  await p.waitForFunction(() => /Прочитано|не прочитался|не загрузилась/.test(document.querySelector('#ps').textContent), null, {timeout: 60000});
  const got = await p.$$eval('#ps .chip', a => a.map(x => x.textContent));
  ok('номер читается с фото', got.includes('A 638 540 12 17'), got);
  ok('ошибок в программе нет', !errs.length, errs);
  await b.close().catch(() => {}); app.kill();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
