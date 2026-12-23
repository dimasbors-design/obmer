'use strict';
// «Обзор», «Дата под вопросом», «История и отмена».

// ---------- числа в меню ----------
let countTimer = null, O = null;
function refreshCounts() { clearTimeout(countTimer); countTimer = setTimeout(async () => { const o = await api('/api/overview').catch(() => null); if (o) showCounts(o); }, 700); }
function showCounts(o) {
  O = o;
  const d = o.dates || {};
  $('#nb-view').textContent = o.left ? fmtN(o.left) : '';
  $('#nb-dates').textContent = (d.none || 0) + (d.mismatch || 0) ? fmtN((d.none || 0) + (d.mismatch || 0)) : '';
  $('#nb-dupes').textContent = o.dupes && o.dupes.extra ? fmtN(o.dupes.extra) : '';
}

// ---------- обзор ----------
const parseRu = s => { const m = /^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)/.exec(s || ''); return m ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]) : null; };
const day0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysAgo = d => Math.round((day0(new Date()) - day0(d)) / 86400000);
const agoText = d => { const n = daysAgo(d); return n <= 0 ? 'сегодня' : n === 1 ? 'вчера' : `${n} ${plural(n, 'день', 'дня', 'дней')} назад`; };
const dayText = d => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });

onTab.home = async () => {
  const o = await safe(() => api('/api/overview'));
  if (!o || curTab !== 'home') return;
  showCounts(o);
  renderHome();
  if (o.found && !o.scanned) scanArchive(() => { if (curTab === 'home') onTab.home(); else refreshCounts(); }, () => { if (curTab === 'home') { O.stopped = true; renderHome(); } });
};
function pickArchive(first) {
  return `<div class="pickarc"><input type="text" id="arcIn" placeholder="например, D:\\Фото_Архив" spellcheck="false" value="${esc(first ? '' : S.settings.archive)}">
    <button class="btn" id="arcBrowse" title="Выбрать папку в окне Windows">Обзор…</button></div>`;
}
function renderHome() {
  const o = O, box = $('#tab-home');
  if (!o.archive) {
    box.innerHTML = `<div class="hcard first"><h2>Где лежат ваши фото?</h2><p>Укажите папку архива. Программа прочитает её и покажет, что с ней можно сделать. Сама она ничего не меняет.</p>
      ${pickArchive(true)}<button class="btn primary big" id="arcOk" title="Открыть эту папку как архив">Открыть</button></div>`;
    $('#arcBrowse').onclick = () => browse('Выберите папку архива', p => { $('#arcIn').value = p; });
    $('#arcOk').onclick = async () => { await setArchive($('#arcIn').value); go('home'); };
    return;
  }
  const wait = !o.scanned, f = o.files || {}, d = o.dates || {}, dup = o.dupes, sy = o.sync || {};
  const num = n => wait ? '…' : fmtN(n);
  const cards = [];
  const card = (head, big, text, btn, small) => cards.push(`<div class="hcard"><div class="hh">${head}</div><div class="${small ? 'hm' : 'hb'}">${big}</div><p>${text}</p><div class="hbtn">${btn}</div></div>`);
  const b = (id, text, title, prim) => `<button class="btn${prim ? ' primary' : ''}" data-h="${id}" title="${title}">${text}</button>`;

  card('Не разобрано', num(o.left), wait ? 'Читаю архив…' : o.left ? 'Ещё не лежат ни в одном ящике.' : 'Каждое фото лежит в своём ящике.',
    o.left || wait ? b('view', 'Разобрать по папкам', 'Показать эти фото крупно по одному и разложить цифрами', true) : b('view', 'Открыть архив', 'Посмотреть все фото архива'));

  if (!dup) card('Одинаковые файлы', 'Ещё не искали', 'Первый раз поиск займёт 10–30 минут, дальше быстро: программа всё запоминает.', b('scan', 'Найти дубликаты', 'Начать поиск одинаковых и похожих фото', true), true);
  else {
    const names = (dup.top || '').split('\n').filter(Boolean), one = names.length < 2;
    const where = one ? `внутри папки ${q(names[0] || '')}` : 'в паре ' + names.map(q).join(' и ');
    card('Одинаковые файлы', fmtN(dup.extra), dup.extra ? `${dup.pairs === 1 ? 'Все' : 'Больше всего'} ${where}. Освободится ${esc(dup.size)}. Поиск был ${dayText(parseRu(dup.time) || new Date())}.` : `Точных копий нет. Поиск был ${dayText(parseRu(dup.time) || new Date())}.`,
      dup.extra ? b(o.dupesReady ? 'dupes' : 'scan', 'Посмотреть', 'Показать, что лишнее и что останется', true) : b('scan', 'Поискать ещё раз', 'Проверить архив заново'));
  }

  const dq = (d.none || 0) + (d.mismatch || 0);
  const dt = [d.none ? `у ${fmtN(d.none)} даты нет внутри` : '', d.mismatch ? `у ${fmtN(d.mismatch)} дата не совпадает с папкой` : ''].filter(Boolean).join(', ');
  card('Дата под вопросом', num(dq), wait ? 'Читаю архив…' : dq ? dt[0].toUpperCase() + dt.slice(1) + '.' : d.placed ? `Ещё ${fmtN(d.placed)} без даты уже лежат в папках по годам.` : 'У всех фото дата известна.',
    b('dates', dq ? 'Проверить даты' : 'Открыть список', 'Поставить дату сразу нескольким фото', !!dq));

  card('Новое с телефона или флешки', o.added ? 'Прошлый раз: ' + dayText(new Date(o.added.time)) : 'Ещё не добавляли', o.added ? `Добавлено ${files(o.added.n)}. Программа сама покажет, чего ещё нет в архиве.` : 'Программа сама покажет, чего ещё нет в архиве.', b('add', 'Добавить новое', 'Выбрать папку с новыми фото'), true);

  const st = sy.last, when = st && parseRu(st.time), plan = sy.days ? `Сверяется сама каждые ${sy.days} ${plural(sy.days, 'день', 'дня', 'дней')} в ${esc(sy.at)}.` : 'Сама не сверяется: расписание выключено.';
  if (!sy.b) card('Копия архива', 'Копии ещё нет', 'Укажите второй диск или сервер, и программа будет держать там такой же архив.', b('sync', 'Настроить копию', 'Выбрать, где хранить копию'), true);
  else card('Копия архива', !when ? 'Ещё не сверяли' : st.ok ? 'Сверена ' + agoText(when) : 'Сверка не закончена', `${esc(sy.b)}. ${st && !st.ok ? esc(st.message) + '.' : plan}`, b('syncnow', 'Сверить сейчас', 'Сравнить архив с копией и показать, что изменится'), true);

  const acts = mergeHist(o.last || []).slice(0, 3);
  cards.push(`<div class="hcard"><div class="hh">Последние действия</div><div class="hacts">${acts.length ? acts.map((a, i) => `<div><span>${esc(a.title)}: ${files(a.n)}</span>${a.noUndo ? '' : `<button class="link" data-act="${i}" title="Вернуть файлы на прежние места">${undoWord(a.kind)}</button>`}</div>`).join('') : '<span class="muted">Пока ничего не делали.</span>'}</div>
    <div class="hbtn">${b('history', 'Вся история', 'Показать все действия программы')}</div></div>`);

  const parts = [[f.photo, 'фото'], [f.raw, 'RAW'], [f.video, 'видео']].filter(x => x[0]).map(x => `${fmtN(x[0])} ${x[1]}`);
  box.innerHTML = `<div class="hhead"><div><h2>Архив ${esc(o.archive)}</h2>
      <div class="muted big">${!o.found ? '<span class="bad">Папка не найдена. Проверьте, подключён ли диск.</span>' : wait ? (o.stopped ? 'Архив ещё не прочитан. <button class="link" id="arcRead" title="Прочитать список файлов архива">Прочитать</button>' : 'Читаю список файлов…') : `${files((f.photo || 0) + (f.raw || 0) + (f.video || 0))}: ${parts.join(', ')}`}</div></div>
      <button class="btn" id="arcOther" title="Работать с другой папкой архива">Другая папка…</button></div>
    <div class="hcards">${cards.join('')}</div>`;
  $$('#tab-home [data-h]').forEach(x => x.onclick = () => homeGo(x.dataset.h));
  $$('#tab-home [data-act]').forEach(x => x.onclick = () => undoGroup(acts[+x.dataset.act]));
  $('#arcOther').onclick = otherArchive;
  const rd = $('#arcRead'); if (rd) rd.onclick = () => { O.stopped = false; onTab.home(); };
}
function homeGo(h) {
  if (h === 'scan') { go('dupes'); if (jobOn) afterJob.push(() => $('#dupesScan').click()); else $('#dupesScan').click(); }
  else if (h === 'syncnow') { go('sync'); if (jobOn) afterJob.push(() => $('#syncPlan').click()); else $('#syncPlan').click(); }
  else go(h);
}
async function otherArchive() {
  const p = modal(`<h3>Папка архива</h3><p>Файлы при этом не трогаются: программа просто начнёт работать с другой папкой.</p>${pickArchive()}`,
    [{ text: 'Отмена', value: false }, { text: 'Открыть', cls: 'primary', value: true }]);
  $('#arcBrowse').onclick = () => browse('Выберите папку архива', x => { $('#arcIn').value = x; });
  if (await p) { await setArchive($('#arcIn').value); go('home'); }
}

// ---------- отмена ----------
const undoWord = k => k === 'trash' || k === 'dupes' ? 'Вернуть' : 'Отменить';
// одна отмена: {id} — это действие, {kind} — последнее такое, {} — последнее в «Разборе». then(result) — после обновления списков
async function undoAct(body, then, quiet) {
  dropActs();
  const r = await safe(() => api('/api/history/undo', body));
  if (!r) return null;
  if (r.job) { await new Promise(res => watchJob(res)); await afterUndo({ paths: [] }, then); return { back: 0 }; }
  if (!quiet) toast(r.text, !!r.result.failed);
  const h = boxDone[r.result.id];
  if (h) { boxCounts[h[0]] = Math.max(0, (boxCounts[h[0]] || 0) - h[1]); delete boxDone[r.result.id]; }
  if (!quiet) await afterUndo(r.result, then);
  return r.result;
}
async function afterUndo(res, then) {
  if (viewAll || curTab === 'view') await loadView();
  if (then) await then(res);
  if (curTab === 'home') onTab.home(); else refreshCounts();
  if (curTab === 'history') loadHist(true);
  if (curTab === 'dates') loadDates();
}
// подряд идущие одинаковые мелкие действия показываем одной строкой
function mergeHist(items) {
  const out = [];
  for (const it of items) {
    const p = out[out.length - 1], small = ['box', 'trash', 'dates'].includes(it.kind);
    if (p && small && p.kind === it.kind && p.title === it.title && p.undone === !!it.undone && new Date(p.from) - new Date(it.time) < 30 * 60000) { p.ids.push(it.id); p.n += it.n; p.from = it.time; continue; }
    out.push({ ids: [it.id], kind: it.kind, title: it.title, n: it.n, time: it.time, from: it.time, undone: !!it.undone, noUndo: it.noUndo });
  }
  return out;
}
async function undoGroup(g) {
  if (g.n > 20) {
    const ok = await modal(`<h3>${undoWord(g.kind)}?</h3><p>${esc(g.title)}: ${files(g.n)}. ${g.kind === 'add' ? 'Добавленные файлы уйдут из архива в Корзину, там, откуда их брали, ничего не изменится.' : 'Файлы вернутся на прежние места.'}</p>`,
      [{ text: 'Нет', value: false }, { text: 'Да, ' + undoWord(g.kind).toLowerCase(), cls: 'primary', value: true }]);
    if (!ok) return;
  }
  if (g.ids.length === 1) { await undoAct({ id: g.ids[0] }); return; }
  let back = 0, failed = 0;
  for (const id of g.ids) { const r = await undoAct({ id }, null, true); if (r) { back += r.back; failed += r.failed || 0; } else failed++; }
  toast(`Возвращено на место: ${back}.${failed ? ` Не удалось: ${failed}.` : ''}`, !!failed);
  await afterUndo({ paths: [] });
}

// ---------- история ----------
let histItems = [], histTotal = 0;
onTab.history = () => loadHist(true);
async function loadHist(reset) {
  const r = await safe(() => api(`/api/history?offset=${reset ? 0 : histItems.length}&limit=200`));
  if (!r) return;
  histItems = reset ? r.items : histItems.concat(r.items); histTotal = r.total;
  const rows = mergeHist(histItems);
  let html = '', day = '';
  rows.forEach((g, i) => {
    const t = new Date(g.time), d = dayText(t);
    if (d !== day) { html += `<h3 class="hday">${daysAgo(t) <= 1 ? agoText(t)[0].toUpperCase() + agoText(t).slice(1) + ', ' : ''}${d}</h3>`; day = d; }
    html += `<div class="hrow${g.undone ? ' undone' : ''}" data-i="${i}"><span class="ht">${t.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
      <span class="hk k-${g.kind}"></span><span class="hn"><b>${esc(g.title)}</b> ${files(g.n)}</span>
      ${g.noUndo ? `<span class="muted" title="${esc(g.noUndo)}">без отмены</span>` : `<button class="btn small" data-show title="Показать, какие файлы и куда переехали">Какие файлы</button>
      ${g.undone ? '<span class="muted done">отменено</span>' : `<button class="btn small" data-undo title="Вернуть эти файлы на прежние места">${undoWord(g.kind)}</button>`}`}</div>`;
  });
  $('#histList').innerHTML = html || '<div class="hint">Пока пусто: программа ещё ничего не меняла в архиве.</div>';
  $('#histList').onclick = async e => {
    const row = e.target.closest('.hrow'); if (!row) return;
    const g = rows[+row.dataset.i];
    if (e.target.dataset.undo !== undefined) undoGroup(g);
    if (e.target.dataset.show === undefined) return;
    const next = row.nextElementSibling;
    if (next && next.classList.contains('hfiles')) { next.remove(); return; }
    let n = 0; const list = [];
    for (const id of g.ids.slice(0, 50)) { const f = await safe(() => api('/api/history/files?id=' + encodeURIComponent(id))); if (f) { list.push(...f.rows); n += f.total; } }
    const show = list.slice(0, 200), all = Math.max(n, g.n);
    row.insertAdjacentHTML('afterend', `<div class="hfiles"><table class="plan"><thead><tr><th>Было</th><th>Стало</th></tr></thead><tbody>${show.map(x => `<tr><td>${esc(x.from)}</td><td>${esc(x.to || 'без изменений')}</td></tr>`).join('')}</tbody></table>
      ${all > show.length ? `<div class="muted">Показано ${show.length} из ${fmtN(all)}. Остальные есть в журнале.</div>` : ''}</div>`);
  };
  $('#histMore').classList.toggle('hidden', histItems.length >= histTotal);
}
$('#histMore').onclick = () => loadHist(false);
$('#openLogs').onclick = () => safe(() => api('/api/openlogs', {}));

// ---------- дата под вопросом ----------
const dateHelp = {
  none: 'У этих фото даты нет ни внутри, ни в имени файла. Сами они никуда не переезжают. Выберите одно или несколько и поставьте день: фото из папки архива переедет в папку этого года, а дата останется в имени файла.',
  mismatch: 'Внутри снимка записан один год, а лежит он в папке другого. Верить можно любому: переложите фото по дате снимка, поставьте дату сами или оставьте как есть.',
  placed: 'Даты внутри нет, но фото уже лежат в папке года или в «Без даты». Можно ничего не делать. Если помните дату, поставьте её.',
};
let dGroup = '', dRows = [], dShown = 0, dSel = new Set(), dLast = -1;
onTab.dates = () => { dGroup = ''; loadDates(); };
async function loadDates() {
  if (!S.settings.archive) { go('home'); return; }
  const r = await safe(() => api('/api/dates/list?group=' + (dGroup || 'none')));
  if (!r || curTab !== 'dates') return;
  if (!r.scanned) { scanArchive(() => { if (curTab === 'dates') loadDates(); }); return; }
  if (!dGroup) { // открыть ту группу, где есть что решать
    dGroup = ['none', 'mismatch', 'placed'].find(g => r.counts[g]) || 'none';
    if (dGroup !== 'none') return loadDates();
  }
  $$('#dateGroup button').forEach(b => { b.classList.toggle('active', b.dataset.dg === dGroup); $('b', b).textContent = fmtN(r.counts[b.dataset.dg]); });
  $('#dateHelp').textContent = dateHelp[dGroup];
  dRows = r.rows; dShown = 0; dLast = -1;
  dSel = new Set([...dSel].filter(p => dRows.some(x => x.p === p)));
  $('#dateGrid').innerHTML = dRows.length ? '' : '<div class="gridempty">Здесь всё в порядке, вопросов нет.</div>';
  moreDates(); markDates();
}
function moreDates() {
  const part = dRows.slice(dShown, dShown + 200);
  $('#dateGrid').insertAdjacentHTML('beforeend', part.map((it, k) => `<div class="tile dt" data-di="${dShown + k}" title="${esc(it.p)}"><div class="img">${pic(it)}<button class="big" data-zoom title="Показать крупно">🔍</button></div>
    <div class="cap"><b>${esc(it.n)}</b><span>${esc(it.f === '.' ? 'в корне архива' : it.f)}</span><span>${dGroup === 'mismatch' ? `в снимке: ${esc(it.date)}` : `дата файла: ${esc(it.file)}`}</span></div></div>`).join(''));
  dShown += part.length;
  $('#dateMore').classList.toggle('hidden', dShown >= dRows.length);
  $('#dateMore').textContent = `Показать ещё (осталось ${fmtN(dRows.length - dShown)})`;
}
function markDates() {
  $$('#dateGrid .tile').forEach(t => t.classList.toggle('sel', dSel.has(dRows[+t.dataset.di].p)));
  $('#dateSel').textContent = dSel.size ? `Выбрано: ${fmtN(dSel.size)}` : 'Ничего не выбрано';
  const all = dRows.length && dSel.size === dRows.length;
  $('#dateAll').textContent = all ? 'Снять выделение' : 'Выбрать все'; $('#dateAll').disabled = !dRows.length;
  $$('#dateSet, #dateFile, #dateMove, #dateKeep').forEach(b => b.disabled = !dSel.size);
  $('#dateMove').classList.toggle('hidden', dGroup !== 'mismatch');
  $('#dateFile').classList.toggle('hidden', dGroup === 'mismatch');
}
$('#dateMore').onclick = () => { moreDates(); markDates(); };
$('#dateGroup').onclick = e => { const b = e.target.closest('[data-dg]'); if (b) { dGroup = b.dataset.dg; dSel.clear(); loadDates(); } };
$('#dateAll').onclick = () => { if (dSel.size === dRows.length) dSel.clear(); else dRows.forEach(x => dSel.add(x.p)); markDates(); };
$('#dateGrid').onclick = e => {
  const t = e.target.closest('.tile'); if (!t) return;
  const i = +t.dataset.di;
  if (e.target.dataset.zoom !== undefined) { openPreview(dRows, i, null); return; }
  if (e.shiftKey && dLast >= 0) for (let k = Math.min(dLast, i); k <= Math.max(dLast, i); k++) dSel.add(dRows[k].p);
  else dSel.has(dRows[i].p) ? dSel.delete(dRows[i].p) : dSel.add(dRows[i].p);
  dLast = i; markDates();
};
async function setDates(mode, date) {
  const r = await safe(() => api('/api/dates/set', { paths: [...dSel], mode, date }));
  if (!r) return;
  toast(r.text + (r.failed ? `. Не удалось: ${r.failed}` : '') + '.', !!r.failed, r.done ? { text: 'Вернуть Ctrl+Z', title: 'Отменить последнее действие', fn: () => undoAct({ kind: 'dates' }) } : null);
  dSel.clear(); viewAll = null;
  await loadDates(); refreshCounts();
}
$('#dateSet').onclick = () => {
  const d = $('#dateDay').value, t = $('#dateTime').value;
  if (!d) { toast('Сначала выберите день съёмки в календаре слева от кнопки.', true); $('#dateDay').focus(); return; }
  setDates('date', t ? `${d}T${t}` : d);
};
$('#dateFile').onclick = () => setDates('file');
$('#dateMove').onclick = () => setDates('folder');
$('#dateKeep').onclick = () => setDates('keep');
document.addEventListener('keydown', e => {
  if (curTab !== 'dates' || typing(e)) return;
  if (isUndoKey(e)) { e.preventDefault(); undoAct({ kind: 'dates' }); }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') { e.preventDefault(); dRows.forEach(x => dSel.add(x.p)); markDates(); }
  if (e.key === 'Escape') { dSel.clear(); markDates(); }
});
