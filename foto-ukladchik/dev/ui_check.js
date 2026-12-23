const { chromium } = require('playwright');
const url = require('fs').readFileSync('/tmp/fu/out.txt','utf8').trim();
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto(url);
  await p.fill('#archive', '/tmp/fu/t/archive'); await p.press('#archive','Tab');
  await p.waitForTimeout(800);
  await p.click('#dupesScan');
  await p.waitForSelector('#dupesBody:not(.hidden)', {timeout: 30000});
  await p.waitForTimeout(1500);
  await p.screenshot({ path: 's1_exact.png', fullPage: true });
  await p.click('.subtab[data-kind=series]'); await p.waitForTimeout(1500);
  await p.screenshot({ path: 's2_series.png', fullPage: true });
  await p.click('.subtab[data-kind=bad]'); await p.waitForTimeout(1500);
  await p.screenshot({ path: 's3_bad.png', fullPage: true });
  // клик по плохому кадру — отметка
  await p.click('.badgrid .card >> nth=0'); await p.waitForTimeout(500);
  console.log('marked', await p.textContent('#delCount'));
  // крупный просмотр
  await p.click('.badgrid .card >> nth=0 >> [data-a=zoom]'); await p.waitForTimeout(800);
  await p.screenshot({ path: 's4_preview.png' });
  await p.keyboard.press('Escape');
  // удалить
  await p.click('#delBtn'); await p.waitForTimeout(300);
  await p.screenshot({ path: 's5_confirm.png' });
  await p.check('#dkClosed'); await p.click('.modalBox .btn.danger');
  await p.waitForTimeout(3000);
  console.log('after delete marked', await p.textContent('#delCount'));
  // раскладка
  await p.click('.tab[data-tab=sort]');
  await p.click('#sortPlan'); await p.waitForSelector('#sortResult table', {timeout: 20000}); await p.waitForTimeout(800);
  await p.screenshot({ path: 's6_sort.png', fullPage: true });
  await p.click('#applyBtn'); await p.check('#dkClosed2'); await p.click('.modalBox .btn.primary');
  await p.waitForTimeout(3000);
  await p.screenshot({ path: 's7_sorted.png' });
  // добавить
  await p.click('.tab[data-tab=add]');
  await p.fill('#source', '/tmp/fu/t/source');
  await p.click('#addPlan'); await p.waitForSelector('#addResult table', {timeout: 20000}); await p.waitForTimeout(800);
  await p.screenshot({ path: 's8_add.png', fullPage: true });
  await p.click('#applyBtn'); await p.check('#dkClosed2'); await p.click('.modalBox .btn.primary');
  await p.waitForTimeout(3000);
  // просмотр
  await p.click('.tab[data-tab=view]'); await p.waitForTimeout(4000);
  await p.screenshot({ path: 's9_view.png', fullPage: true });
  console.log('errors:', errs);
  await b.close();
})();
