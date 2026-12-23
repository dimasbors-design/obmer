// Запускает все проверки: для каждого набора поднимает чистый сервер списка и раздачу сайта.
// Запуск из папки tests: npm install && npx playwright install chromium && npm test
const {spawn, spawnSync} = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const ONLY = process.argv[2];
const SUITES = [['features.js'], ['fixes.js'], ['kitchen1.js', 'kitchen2.js'], ['improve.js'], ['scan.js'], ['razbor.js'], ['veshi-core.js', 'veshi.js'], ['obmer-phrases.js', 'obmer.js'], ['mozg-core.js', 'mozg.js'], ['relay.py'], ['light.js'], ['vito-core.js', 'vito.js']].filter(s => !ONLY || s.indexOf(ONLY) >= 0);   // в одном наборе скрипты идут на общем сервере
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function runSuite(suite) {
  let good = true;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'obmer-'));
  const env = {...process.env, SHOP_KEY: 'k1', SHOP_DATA: path.join(dir, 'shop.json'), SHOTS: process.env.SHOTS || dir, DATA_DIR: dir};
  const srv = spawn('python3', [path.join(ROOT, 'server/shoplist/shoplist.py')], {env, stdio: 'ignore'});
  const web = spawn('python3', ['-m', 'http.server', '8765'], {cwd: path.join(ROOT, 'site'), stdio: 'ignore'});
  await sleep(1500);
  for (const f of suite) {
    console.log('== ' + f);
    const r = spawnSync(/\.py$/.test(f) ? 'python3' : 'node', [path.join(__dirname, f)], {env, encoding: 'utf8', timeout: 240000});
    const out = (r.stdout || '') + (r.stderr || '');
    console.log(out.split('\n').filter(l => !/^PASS /.test(l)).join('\n').trim());
    const pass = (out.match(/^PASS /gm) || []).length, fail = (out.match(/^FAIL /gm) || []).length;
    console.log(`   ${pass} прошло, ${fail} не прошло` + (r.status ? ', скрипт упал' : ''));
    if (fail || r.status || !pass) good = false;
  }
  srv.kill(); web.kill(); await sleep(300);
  return good;
}
(async () => {
  let bad = 0;
  for (const suite of SUITES) {
    // набор, который не прошёл, запускается ещё один раз: случайный сбой браузера не должен останавливать публикацию
    if (!(await runSuite(suite)) && !(console.log('-- повтор набора'), await runSuite(suite))) bad++;
  }
  console.log(bad ? 'ЕСТЬ ОШИБКИ' : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
