if (new URLSearchParams(location.search).has('embed')) document.documentElement.classList.add('embed');
// цветовая тема из комплекса «Чистка PiCi»
window.addEventListener('message', e => {
  const d = e.data || {}, r = document.documentElement;
  if (d.theme) { if (d.theme === 'orange') r.removeAttribute('data-theme'); else r.dataset.theme = d.theme; }
  if (d.bg) { if (d.bg === 'dark') r.removeAttribute('data-bg'); else r.dataset.bg = d.bg; }
});
'use strict';
const TOKEN = location.hash.slice(1);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtB = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' ГБ' : (b / 1048576).toFixed(1) + ' МБ';
const fmtN = n => (n || 0).toLocaleString('ru-RU');

async function api(path, body) {
  const opt = { headers: { 'X-Token': TOKEN } };
  if (body !== undefined) { opt.method = 'POST'; opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(path, opt);
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch { }
  if (!r.ok) throw new Error((j && j.error) || t || r.statusText);
  return j;
}
const thumbURL = p => `/api/thumb?t=${TOKEN}&p=${encodeURIComponent(p)}`;
const fileURL = p => `/api/file?t=${TOKEN}&p=${encodeURIComponent(p)}`;

// act — кнопка внутри сообщения: { text, title, fn }
function toast(msg, err, act) {
  const box = $('#toasts'), d = document.createElement('div');
  d.className = 'toast' + (err ? ' err' : '');
  d.textContent = msg;
  if (act) { // «Вернуть» относится к последнему действию, поэтому такая кнопка всегда одна
    dropActs(); d.classList.add('act');
    const b = document.createElement('button');
    b.className = 'link'; b.textContent = act.text; b.title = act.title || '';
    b.onclick = () => { d.remove(); act.fn(); };
    d.appendChild(b);
  }
  box.appendChild(d);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => d.remove(), err ? 9000 : 6000);
}
const dropActs = () => $$('.toast.act').forEach(x => x.remove());
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
const files = n => `${fmtN(n)} ${plural(n, 'файл', 'файла', 'файлов')}`;
async function safe(fn) { try { return await fn(); } catch (e) { toast(e.message, true); } }

// ---------- модальное окно ----------
function modal(html, buttons) {
  return new Promise(res => {
    const box = $('#modalBox');
    box.innerHTML = html + '<div class="btns"></div>';
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || '');
      el.textContent = b.text;
      el.onclick = () => {
        if (b.check && !b.check()) return;
        $('#modal').classList.add('hidden'); res(b.value);
      };
      $('.btns', box).appendChild(el);
    }
    $('#modal').classList.remove('hidden');
  });
}

// ---------- состояние ----------
let S = { settings: {}, folders: [], boxes: [] };
let saveTimer = null;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    const r = await safe(() => api('/api/settings', S.settings));
    if (r && !saveTimer) { S.folders = r.folders || []; S.boxes = r.boxes || []; renderFolders(); boxesChanged(); }
  }, 300);
}
// записать настройки сразу: следующий шаг на них опирается
async function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  const r = await safe(() => api('/api/settings', S.settings));
  if (r) { S.folders = r.folders || []; S.boxes = r.boxes || []; renderFolders(); }
  return r;
}

async function loadState() {
  const st = await api('/api/state');
  S = st;
  $('#ver').textContent = 'v' + st.version;
  $('#source').value = st.settings.source || '';
  $('#sortDest').value = st.settings.dest || '';
  $('#rule').value = st.settings.rule || 'quality';
  $('#sens').value = st.settings.sens || 'mid';
  $('#monthMin').value = st.settings.monthMin ?? 10;
  $('#addFileDate').checked = st.settings.fileDate !== false;
  $$('.renMode').forEach(x => x.value = st.settings.rename || 'date');
  $$('.renAll').forEach(x => x.checked = !!st.settings.renAll);
  $('#syncA').value = st.settings.syncA || st.settings.archive || '';
  $('#syncB').value = st.settings.syncB || '';
  if (st.settings.syncDays) { $('#syncDays').value = st.settings.syncDays; $('#syncAt').value = st.settings.syncAt || '20:00'; }
  showSched(st.settings);
  if (st.sync) {
    $('#syncStatus').textContent = `Последняя сверка${st.sync.auto ? ' (по расписанию)' : ''}: ${st.sync.time} — ${st.sync.message}`;
    if (st.sync.auto && !st.sync.ok) toast('Сверка архивов по расписанию ' + st.sync.time + ': ' + st.sync.message, true);
  }
  renderFolders();
  if (st.dupes) showDupesSummary(st.dupes);
  if (st.job && st.job.running) watchJob();
}

// ---------- папки архива ----------
function renderFolders() {
  const f = S.folders || [];
  for (const slot of $$('.foldersSlot')) {
    if (!slot.firstElementChild) slot.appendChild($('#foldersTpl').content.cloneNode(true));
    const list = $('.folderList', slot);
    if (!f.length) { list.innerHTML = S.settings.archive ? '<span class="muted">В этой папке нет подпапок событий — обрабатываются все файлы в ней.</span>' : '<span class="muted">Выберите папку архива на странице «Обзор» — здесь появятся её папки.</span>'; continue; }
    list.innerHTML = f.map((x, i) => `<div class="frow" draggable="true" data-fi="${i}"><span class="pos">${i + 1}.</span>
      <input type="checkbox" data-i="${i}" ${x.on ? 'checked' : ''}>
      <span class="fname" title="${esc(x.name)}">${esc(x.name)}</span>
      <button data-up="${i}" title="Выше">↑</button><button data-down="${i}" title="Ниже">↓</button></div>`).join('');
  }
}
function moveFolder(i, j) {
  const f = S.folders;
  if (i === j || i < 0 || j < 0 || i >= f.length || j >= f.length) return;
  const [x] = f.splice(i, 1); f.splice(j, 0, x);
  S.settings.order = f.map(x => x.name);
  renderFolders(); saveSettings();
}
document.addEventListener('click', e => {
  const up = e.target.dataset.up, down = e.target.dataset.down;
  if (up === undefined && down === undefined) return;
  const i = +(up ?? down);
  moveFolder(i, up !== undefined ? i - 1 : i + 1);
});
// перетаскивание папок мышкой
let dragFolder = -1;
document.addEventListener('dragstart', e => { const r = e.target.closest && e.target.closest('.folderList .frow'); if (r) { dragFolder = +r.dataset.fi; e.dataTransfer.setData('text/plain', 'folder'); r.classList.add('dragging'); } });
document.addEventListener('dragend', () => { dragFolder = -1; $$('.folderList .frow').forEach(x => x.classList.remove('dragging', 'dropbefore')); });
document.addEventListener('dragover', e => { if (dragFolder < 0) return; const r = e.target.closest('.folderList .frow'); if (!r) return; e.preventDefault(); $$('.folderList .frow').forEach(x => x.classList.toggle('dropbefore', x === r)); });
document.addEventListener('drop', e => { if (dragFolder < 0) return; const r = e.target.closest('.folderList .frow'); if (!r) return; e.preventDefault(); const from = dragFolder; dragFolder = -1; moveFolder(from, +r.dataset.fi); });
document.addEventListener('change', e => {
  if (!e.target.closest('.folderList')) return;
  const i = +e.target.dataset.i;
  S.folders[i].on = e.target.checked;
  S.settings.order = S.folders.map(x => x.name);
  S.settings.excluded = S.folders.filter(x => !x.on).map(x => x.name);
  renderFolders(); saveSettings();
});

// ---------- папки и имена ----------
// другой архив: порядок папок и ящики у него свои
async function setArchive(p) {
  p = p.trim();
  if (!p || p === S.settings.archive) return;
  Object.assign(S.settings, { archive: p, order: [], excluded: [], boxes: null, noBox: null });
  if (!await saveNow()) return;
  resetDupes(); viewReset();
  if (!S.settings.syncA) $('#syncA').value = p;
}
$('#source').addEventListener('change', e => { S.settings.source = e.target.value.trim(); saveSettings(); });
$('#sourceBrowse').onclick = () => browse('Выберите папку первоисточника', p => { $('#source').value = p; S.settings.source = p; saveSettings(); });
$('#sortDest').addEventListener('input', () => { if ($('#sortDest').value.trim()) $('input[name=sortMode][value=copy]').checked = true; });
$('#sortDest').addEventListener('change', e => { S.settings.dest = e.target.value.trim(); saveSettings(); });
$('#sortDestBrowse').onclick = () => browse('Куда копировать разложенные файлы', p => { $('#sortDest').value = p; S.settings.dest = p; saveSettings(); $('input[name=sortMode][value=copy]').checked = true; });
$('#openLogs').onclick = () => safe(() => api('/api/openlogs', {}));
document.addEventListener('change', e => {
  if (e.target.classList.contains('renMode')) { S.settings.rename = e.target.value; $$('.renMode').forEach(x => x.value = e.target.value); saveSettings(); }
  if (e.target.classList.contains('renAll')) { S.settings.renAll = e.target.checked; $$('.renAll').forEach(x => x.checked = e.target.checked); saveSettings(); }
});
const renOpts = () => ({ rename: S.settings.rename || 'date', renAll: !!S.settings.renAll });
$('#addFileDate').addEventListener('change', e => { S.settings.fileDate = e.target.checked; saveSettings(); });

async function browse(title, cb) {
  const r = await safe(() => api('/api/browse', { title }));
  if (r && r.path) cb(r.path);
  else if (r) toast('Папка не выбрана. Можно вставить путь вручную (скопируйте его из адресной строки Проводника).');
}

// ---------- вкладки ----------
let curTab = 'home';
const onTab = {}; // что сделать, когда вкладку открыли
function go(tab) {
  curTab = tab;
  $$('.tab[data-tab]').forEach(x => x.classList.toggle('active', x.dataset.tab === tab));
  $$('main > section').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + tab));
  $('#delbar').classList.toggle('hidden', tab !== 'dupes' || !dupesLoaded);
  window.scrollTo(0, 0);
  if (tab !== 'view') viewLeave();
  if (onTab[tab]) onTab[tab]();
}
$$('.tab[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
window.addEventListener('scroll', () => $('#toTop').classList.toggle('hidden', scrollY < 700));
$('#toTop').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });

// ---------- задания ----------
let jobTimer = null, jobDoneCb = null, jobOn = false, afterJob = [];
function watchJob(cb) {
  if (cb) jobDoneCb = cb;
  clearInterval(jobTimer);
  jobOn = true;
  setButtonsBusy(true);
  jobTimer = setInterval(async () => {
    const j = await api('/api/job').catch(() => null);
    if (!j) return;
    $('#jobbar').classList.toggle('hidden', !j.running);
    $('#jobName').textContent = j.name + ':';
    $('#jobPhase').textContent = (j.steps ? `Этап ${j.step} из ${j.steps}: ` : '') + (j.phase || '');
    const left = j.left > 0 ? (j.left < 60 ? ' · осталось меньше минуты' : j.left < 3600 ? ` · осталось ≈ ${Math.round(j.left / 60)} мин` : ` · осталось ≈ ${Math.floor(j.left / 3600)} ч ${Math.round(j.left % 3600 / 60)} мин`) : '';
    $('#jobCount').textContent = j.total ? `${fmtN(j.done)} из ${fmtN(j.total)}${left}` : '';
    $('#jobFill').style.width = j.total ? (100 * j.done / j.total).toFixed(1) + '%' : '100%';
    if (!j.running) {
      clearInterval(jobTimer); jobOn = false; setButtonsBusy(false);
      if (j.err) toast(j.err === 'отменено' ? 'Остановлено.' : 'Ошибка: ' + j.err, j.err !== 'отменено');
      else if (j.message) toast(j.message);
      const f = jobDoneCb; jobDoneCb = null;
      if (f) f(j);
      const q = afterJob; afterJob = []; q.forEach(x => x());
    }
  }, 600);
}
function setButtonsBusy(b) { $$('.pane .btn.primary, .pane .btn.danger, #delBtn, #sortUndo, #addUndo').forEach(x => x.disabled = b); }
$('#jobCancel').onclick = () => api('/api/cancel', {});
async function startJob(path, body, done, fail) {
  const r = await safe(() => api(path, body));
  if (r !== undefined && r !== null) watchJob(done);
  else if (fail) fail();
}
// чтение списка файлов архива: одно на всех, кто его ждёт
let scanWait = null;
function scanArchive(cb, fail) {
  if (scanWait) { scanWait.push([cb, fail]); return; }
  if (jobOn) { afterJob.push(() => scanArchive(cb, fail)); return; }
  scanWait = [[cb, fail]];
  const end = ok => { const w = scanWait; scanWait = null; w.forEach(x => { const f = x[ok ? 0 : 1]; if (f) f(); }); };
  startJob('/api/view/scan', {}, j => end(!j.err), () => end(false));
}

// ---------- 1. дубликаты ----------
let dupesLoaded = false, curKind = 'exact', groupsOffset = 0, groupsData = [], groupsTotal = 0, curPair = '';
const kindHelp = {
  exact: 'Файлы с одинаковым содержимым байт в байт (фото и видео). Отмечено к удалению всё, кроме одной копии — по правилу «Что оставлять». Щелчок по карточке меняет «оставить / удалить».',
  similar: 'Одно и то же фото в разном качестве: уменьшенные, пережатые копии (из мессенджеров, из соцсетей). Само ничего не отмечается: похожими бывают и разные версии одного документа. Значок «лучшее» — подсказка по правилу «Что оставлять».',
  series: 'Кадры, снятые подряд с разницей в несколько секунд (моргнул, палец, чуть сдвинулся). Ничего не отмечено — выберите сами. Значок «самый резкий» — подсказка. «Сравнить рядом» показывает два кадра с общим приближением: сразу видно, где моргнул или смазано.',
  bad: 'Смазанные, очень тёмные, пересвеченные и очень маленькие фото. Ничего не отмечено — щёлкните по тем, что не нужны. Список отсортирован: сверху самые плохие.',
};
function resetDupes() { dupesLoaded = false; $('#dupesBody').classList.add('hidden'); $('#delbar').classList.add('hidden'); $('#dupesEmpty').classList.remove('hidden'); $('#dupesStats').textContent = ''; }
function showDupesSummary(d) {
  dupesLoaded = true;
  $('#dupesEmpty').classList.add('hidden');
  $('#dupesBody').classList.remove('hidden');
  if (curTab === 'dupes') $('#delbar').classList.remove('hidden');
  for (const k of ['exact', 'similar', 'series', 'bad']) $('#c-' + k).textContent = fmtN(d[k]);
  const s = d.stats || {};
  let t = `Проверено: ${fmtN(s.photos)} фото, ${fmtN(s.videos)} видео.`;
  if (s.heic) t += ` HEIC: ${fmtN(s.heic)} (сравниваются только точные копии).`;
  if (s.raw) t += ` RAW: ${fmtN(s.raw)} (только точные копии).`;
  $('#dupesStats').textContent = t;
  loadGroups(true); refreshMarked();
}
$('#dupesScan').onclick = () => startJob('/api/dupes/scan', {}, async j => {
  if (j.err) return;
  curPair = '';
  const st = await api('/api/state'); if (st.dupes) showDupesSummary(st.dupes);
  refreshCounts();
});
$('#rule').onchange = async e => {
  S.settings.rule = e.target.value;
  await safe(() => api('/api/dupes/rule', { rule: e.target.value }));
  if (dupesLoaded) { loadGroups(true); refreshMarked(); }
};
$('#sens').onchange = async e => {
  S.settings.sens = e.target.value;
  await safe(() => api('/api/dupes/rule', { sens: e.target.value }));
  const st = await api('/api/state'); if (st.dupes) $('#c-bad').textContent = fmtN(st.dupes.bad);
  loadGroups(true);
};
$$('.subtab').forEach(b => b.onclick = () => {
  curKind = b.dataset.kind;
  $$('.subtab').forEach(x => x.classList.toggle('active', x === b));
  loadGroups(true);
});
$('#moreGroups').onclick = () => loadGroups(false);

async function loadGroups(reset) {
  if (reset) { groupsOffset = 0; groupsData = []; $('#groups').innerHTML = ''; }
  $('#kindHelp').textContent = kindHelp[curKind];
  $('#sensRow').classList.toggle('hidden', curKind !== 'bad');
  if (reset) { renderPairs(); smallRow(); }
  const lim = curKind === 'bad' ? 120 : 25;
  const r = await safe(() => api(`/api/dupes/groups?kind=${curKind}&offset=${groupsOffset}&limit=${lim}&pair=${curKind === 'exact' ? encodeURIComponent(curPair) : ''}`));
  if (!r) return;
  groupsOffset += r.groups.length; groupsTotal = r.total;
  groupsData.push(...r.groups);
  if (!r.total) $('#groups').innerHTML = '<div class="center muted">Ничего не найдено 👍</div>';
  if (curKind === 'bad') {
    let grid = $('#groups .badgrid');
    if (!grid) { grid = document.createElement('div'); grid.className = 'badgrid'; $('#groups').appendChild(grid); }
    for (const g of r.groups) grid.appendChild(cardEl(g.items[0], g));
  } else {
    for (const g of r.groups) $('#groups').appendChild(groupEl(g));
  }
  $('#moreGroups').classList.toggle('hidden', groupsOffset >= r.total);
  $('#moreGroups').textContent = `Показать ещё (осталось ${fmtN(r.total - groupsOffset)})`;
}

// уменьшенные копии во всех группах «Похожих»: отметить разом или снова оставить
async function smallRow(set, del) {
  $('#simRow').classList.toggle('hidden', curKind !== 'similar');
  if (curKind !== 'similar') return;
  const r = await safe(() => api('/api/dupes/small', { set: !!set, del: !!del }));
  if (!r) return;
  const all = r.n > 0 && r.marked === r.n, b = $('#simSmall');
  b.disabled = !r.n;
  b.textContent = all ? 'Снять эти отметки' : 'Отметить уменьшенные копии во всех группах';
  b.title = all ? 'Снова оставить все уменьшенные копии' : 'В каждой группе останется самый крупный снимок, всё, что меньше его, будет отмечено к удалению. Копии того же размера не трогаются';
  b.onclick = async () => { await smallRow(true, !all); loadGroups(true); refreshMarked(); };
  $('#simText').textContent = !r.n ? 'Уменьшенных копий нет.' : all ? `Отмечено: ${files(r.n)}. Удаление начнётся только после красной кнопки внизу.` : `Нашлось: ${files(r.n)}, рядом есть тот же снимок крупнее.`;
}

// два кадра рядом: все группы вкладки по очереди
function duoGroups(g) {
  const conv = g => ({ src: g, items: g.items.map(it => ({ it, p: it.path, n: it.name, e: it.ext, info: `${it.folder === '.' ? 'корень архива' : it.folder} · ${it.w ? it.w + '×' + it.h + ' · ' : ''}${it.size} · ${it.date}`, mark: it.best ? 'лучшее' : it.hint ? 'самый резкий' : '' })) });
  const list = groupsData.map(conv);
  openDuo(list, groupsData.indexOf(g), {
    title: curKind === 'series' ? 'Серия' : 'Группа', total: () => groupsTotal,
    isDel: x => x.it.del, setDel: (grp, x, del) => markMany(grp.src, [x.p], del),
    more: async () => { await loadGroups(false); list.push(...groupsData.slice(list.length).map(conv)); },
  });
}

// ---------- одинаковые файлы по парам папок ----------
const q = n => `«${esc(n)}»`;
let pairsAll = false;
async function renderPairs() {
  const box = $('#pairs');
  if (curKind !== 'exact') { box.innerHTML = ''; return; }
  const r = await safe(() => api('/api/dupes/pairs'));
  if (!r || curKind !== 'exact') return;
  if (curPair && !r.pairs.some(p => p.key === curPair)) { curPair = ''; loadGroups(true); return; }
  const list = curPair ? r.pairs.filter(p => p.key === curPair) : pairsAll ? r.pairs : r.pairs.slice(0, 6);
  box.innerHTML = (r.pairs.length ? '<h3>Где лежат одинаковые</h3>' : '') + list.map(p => {
    const one = p.sides.length === 1;
    const kept = p.sides.filter(x => x.keep);
    const all = p.sides.find(x => x.keep === p.groups && kept.length === 1);
    return `<div class="pair" data-key="${esc(p.key)}">
      <div class="pt"><b>${one ? 'Внутри папки ' + q(p.sides[0].name) : p.sides.map(x => q(x.name)).join(' и ')}</b>
        <span>Лишних ${files(p.extra)}, ${esc(p.size)}. ${one ? '' : all ? `Сейчас всё остаётся в ${q(all.name)}.` : 'Сейчас остаётся: ' + kept.map(x => `в ${q(x.name)} ${fmtN(x.keep)}`).join(', ') + '.'}</span></div>
      <div class="pb">${one ? '' : p.sides.map(x => `<button class="btn${all === x ? ' on' : ''}" data-keep="${esc(x.name)}" title="В каждой группе останется файл из ${q(x.name)}, остальные будут отмечены к удалению">Оставить всё в ${q(x.name)}</button>`).join('')}
        <button class="btn ghost" data-pair title="${curPair ? 'Показать группы всех папок' : 'Показать ниже только эти группы'}">${curPair ? 'Показать все папки' : 'Показать'}</button></div></div>`;
  }).join('') + (!curPair && r.pairs.length > 6 ? `<button class="btn" id="pairsMore" title="Показать или свернуть список пар">${pairsAll ? 'Свернуть' : `Ещё ${r.pairs.length - 6}`}</button>` : '');
}
$('#pairs').onclick = async e => {
  if (e.target.id === 'pairsMore') { pairsAll = !pairsAll; renderPairs(); return; }
  const d = e.target.closest('.pair'); if (!d) return;
  if (e.target.dataset.pair !== undefined) { curPair = curPair ? '' : d.dataset.key; loadGroups(true); return; }
  if (e.target.dataset.keep === undefined) return;
  const r = await safe(() => api('/api/dupes/keep', { key: d.dataset.key, folder: e.target.dataset.keep }));
  if (r) { showMarked(r); loadGroups(true); toast(`Всё остаётся в «${e.target.dataset.keep}». Удаление начнётся только после красной кнопки внизу.`); }
};

function groupEl(g) {
  const d = document.createElement('div');
  d.className = 'group';
  const folders = new Set(g.items.map(i => i.folder));
  d.innerHTML = `<div class="ghead"><span>${g.items.length} файла(ов)${folders.size > 1 ? ' · в разных папках' : ''}</span><span class="sp"></span></div><div class="cards"></div>`;
  const head = $('.ghead', d);
  const mk = (text, fn) => { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = text; b.onclick = fn; head.appendChild(b); };
  if (g.kind === 'similar' || g.kind === 'series') mk('Сравнить рядом', () => duoGroups(g));
  mk('Оставить все', () => markMany(g, g.items.map(i => i.path), false));
  if (g.kind === 'series') {
    const hint = g.items.find(i => i.hint);
    if (hint) mk('Отметить все, кроме самого резкого', () => { markMany(g, g.items.filter(i => !i.hint).map(i => i.path), true); markMany(g, [hint.path], false); });
  }
  if (g.kind === 'similar') {
    const best = g.items.find(i => i.best);
    if (best) mk('Отметить все, кроме лучшего', () => { markMany(g, g.items.filter(i => !i.best).map(i => i.path), true); markMany(g, [best.path], false); });
  }
  for (const it of g.items) $('.cards', d).appendChild(cardEl(it, g));
  return d;
}

function cardEl(it, g) {
  const c = document.createElement('div');
  c.className = 'card' + (it.del ? ' del' : '');
  c.dataset.path = it.path;
  const badges = [];
  if (it.best) badges.push('<span class="badge best">лучшее</span>');
  if (it.hint) badges.push('<span class="badge sharp">самый резкий</span>');
  c.innerHTML = `<div class="img">${picHTML(it.path, it.ext, it.video)}</div>
    <span class="tag">${it.del ? 'УДАЛИТЬ' : 'ОСТАВИТЬ'}</span><div class="badges">${badges.join('')}</div>
    <div class="info"><div class="fold" title="${esc(it.rel)}">${esc(it.folder === '.' ? '(корень архива)' : it.folder)}</div>
    <div title="${esc(it.name)}">${esc(it.name)}</div>
    <div>${it.w ? it.w + '×' + it.h + ' · ' : ''}${esc(it.size)}</div><div>${esc(it.date)}</div>
    ${it.why ? `<div class="why">${esc(it.why.join(', '))}</div>` : ''}</div>
    <div class="acts"><button data-a="zoom">🔍 Крупно</button><button data-a="open">Открыть</button><button data-a="folder">Папка</button></div>`;
  c.onclick = e => {
    const a = e.target.dataset.a;
    if (a === 'zoom') return openPreview(g.items, g.items.indexOf(it), g);
    if (a === 'open' || a === 'folder') return api('/api/open', { p: it.path, how: a });
    markMany(g, [it.path], !it.del);
  };
  return c;
}

async function markMany(g, paths, del) {
  const r = await safe(() => api('/api/dupes/mark', { paths, del }));
  if (!r) return;
  for (const it of g.items) if (paths.includes(it.path)) it.del = del;
  for (const p of paths) for (const c of $$('.card')) if (c.dataset.path === p) {
    c.classList.toggle('del', del); $('.tag', c).textContent = del ? 'УДАЛИТЬ' : 'ОСТАВИТЬ';
  }
  showMarked(r);
  if (pv.group === g) renderPreview();
}
async function refreshMarked() { const r = await safe(() => api('/api/dupes/marked')); if (r) showMarked(r); }
function showMarked(r) { $('#delCount').textContent = fmtN(r.count); $('#delSize').textContent = r.count ? '(' + r.size + ')' : ''; $('#delBtn').disabled = !r.count; S.marked = r; }

$('#delBtn').onclick = async () => {
  const r = await api('/api/dupes/marked');
  if (!r.count) return;
  let warn = '';
  if (r.allGone) warn = `<p style="color:#ef4444"><b>Внимание:</b> в ${fmtN(r.allGone)} групп(ах) отмечены <b>все</b> файлы — от них не останется ни одной копии.</p>`;
  const ok = await modal(`<h3>Удалить ${fmtN(r.count)} файлов (${esc(r.size)})?</h3>
    <p>Файлы уйдут в <b>Корзину Windows</b> вместе с их .xmp. Вернуть их можно на странице «История и отмена».</p>${warn}`,
    [{ text: 'Отмена', value: false }, { text: 'Удалить в корзину', cls: 'danger', value: true }]);
  if (!ok) return;
  startJob('/api/dupes/delete', {}, async () => {
    const st = await api('/api/state'); if (st.dupes) showDupesSummary(st.dupes);
    viewReset(); refreshCounts();
  });
};

// ---------- крупный просмотр ----------
const pv = { items: [], i: 0, group: null };
function openPreview(items, i, group) { pv.items = items; pv.i = i; pv.group = group; $('#preview').classList.remove('hidden'); renderPreview(); }
function renderPreview() {
  const it = pv.items[pv.i]; if (!it) return;
  const name = it.name || it.n, path = it.path || it.p;
  $('#pvName').textContent = name;
  $('#pvInfo').textContent = [it.rel || it.f, it.w ? it.w + '×' + it.h : '', it.size, it.date || it.d, `${pv.i + 1} из ${pv.items.length}`].filter(Boolean).join(' · ');
  const ext = (it.ext || it.e || '').toLowerCase();
  const isVideo = it.video || it.v;
  const html = isVideo ? `<video src="${fileURL(path)}" controls autoplay></video>` : bigHTML(path, ext);
  if (pv.html !== html) { $('#pvMedia').innerHTML = pv.html = html; pvZoom.reset(); } // отметка «удалить» не сбивает приближение
  const t = $('#pvToggle');
  if (pv.group) { t.classList.remove('hidden'); t.className = 'btn small ' + (it.del ? 'del' : 'keep'); t.textContent = it.del ? 'Будет удалено — оставить' : 'Оставлено — удалить'; }
  else t.classList.add('hidden');
}
$('#pvToggle').onclick = () => { const it = pv.items[pv.i]; markMany(pv.group, [it.path], !it.del); };
$('#pvOpen').onclick = () => { const it = pv.items[pv.i]; api('/api/open', { p: it.path || it.p, how: 'open' }); };
$('#pvFolder').onclick = () => { const it = pv.items[pv.i]; api('/api/open', { p: it.path || it.p, how: 'folder' }); };
$('#pvClose').onclick = () => { $('#preview').classList.add('hidden'); $('#pvMedia').innerHTML = pv.html = ''; };
$('#pvPrev').onclick = () => { if (pv.i > 0) { pv.i--; renderPreview(); } };
$('#pvNext').onclick = () => { if (pv.i < pv.items.length - 1) { pv.i++; renderPreview(); } };
document.addEventListener('keydown', e => {
  if ($('#preview').classList.contains('hidden')) return;
  if (e.key === 'Escape') { if (pvZoom.z > 1) pvZoom.reset(); else $('#pvClose').click(); }
  if (e.key === 'ArrowLeft') $('#pvPrev').click();
  if (e.key === 'ArrowRight') $('#pvNext').click();
  if ((e.key === ' ' || e.key === 'Delete') && pv.group) { e.preventDefault(); $('#pvToggle').click(); }
});

// ---------- 2 и 3. план ----------
const stName = { ask: 'дата под вопросом', scopy: 'дописать', smove: 'переложить', sdel: 'в корзину', move: 'переедет', rename: 'новое имя', new: 'новое', nodate: 'без даты', placed: 'уже на месте', same: 'такой же уже есть', exists: 'уже в архиве', srcdup: 'повтор в источнике', error: 'ошибка' };
let planFilter = '', planOffset = 0, planKind = '';

$('#monthMin').onchange = e => { const v = Math.max(0, Math.min(999, parseInt(e.target.value) || 0)); e.target.value = v; S.settings.monthMin = v; saveSettings(); };
$('#sortSimplify').onclick = () => startJob('/api/sort/plan', { move: true, simplify: true }, j => { if (!j.err) showPlan('sort'); });
$('#sortPlan').onclick = () => {
  const move = $('input[name=sortMode]:checked').value === 'move';
  startJob('/api/sort/plan', { move, dest: $('#sortDest').value.trim(), ...renOpts() }, j => { if (!j.err) showPlan('sort'); });
};
$('#addPlan').onclick = () => {
  S.settings.source = $('#source').value.trim(); saveSettings();
  startJob('/api/add/plan', { source: $('#source').value.trim(), fileDate: $('#addFileDate').checked, ...renOpts() }, j => { if (!j.err) showPlan('add'); });
};
$('#sortUndo').onclick = () => undo('sort', 'Вернуть файлы последней раскладки на старые места?');
$('#addUndo').onclick = () => undo('add', 'Отправить в корзину файлы, добавленные в архив последним добавлением? Первоисточник не затрагивается.');
async function undo(kind, text) {
  const ok = await modal(`<h3>Отмена</h3><p>${text}</p>`, [{ text: 'Нет', value: false }, { text: 'Да, отменить', cls: 'primary', value: true }]);
  if (ok) undoAct({ kind });
}

async function showPlan(kind) {
  const st = await api('/api/state');
  const p = st.plan; if (!p) return;
  const box = { sort: $('#sortResult'), add: $('#addResult'), sync: $('#syncResult') }[kind];
  for (const k of ['sort', 'add', 'sync']) $('#' + k + 'Result').classList.toggle('hidden', k !== kind);
  const c = p.counts;
  const chips = kind === 'sync' ? [['scopy', 'Дописать в копию'], ['smove', 'Переложить в копии'], ['sdel', 'Убрать из копии (в корзину)'], ['error', 'Ошибки']] : kind === 'sort'
    ? [['move', 'Переедут'], ['rename', 'Только новое имя'], ['ask', 'Дата под вопросом ' + (p.move ? '(не трогаем)' : '(копия как есть)')], ['placed', p.move ? 'Уже на месте (не трогаем)' : 'Уже разложены (копия как есть)'], ['same', 'Такой же уже есть'], ['error', 'Ошибки']]
    : [['new', 'Новые'], ['nodate', 'Новые без даты'], ['exists', 'Уже в архиве'], ['srcdup', 'Повторы внутри источника'], ['error', 'Ошибки']];
  const kinds = ['фото', 'видео', 'HEIC', 'RAW'].map(k => c['k:' + k] ? `${k}: ${fmtN(c['k:' + k])}` : '').filter(Boolean).join(', ');
  const todo = kind === 'sync' ? (c.scopy || 0) + (c.smove || 0) + (c.sdel || 0) : kind === 'sort' ? (c.move || 0) + (c.rename || 0) + (p.move ? 0 : (c.placed || 0) + (c.ask || 0)) : (c.new || 0) + (c.nodate || 0);
  box.innerHTML = `<div class="chips">${chips.filter(([k]) => c[k] || k === chips[0][0]).map(([k, t]) => `<button class="chip c-${k}" data-st="${k}"><b>${fmtN(c[k])}</b>${t}</button>`).join('')}
      <button class="chip active" data-st=""><b>${fmtN(Object.keys(stName).reduce((s, k) => s + (c[k] || 0), 0))}</b>Все</button></div>
    ${kind === 'sync' ? `<div class="muted">Совпадает: ${fmtN(c.same)}</div>` : ''}${p.danger ? '<div class="hint" style="border-color:#dc2626;color:#ef4444"><b>Внимание:</b> из копии уйдёт в корзину много файлов. Проверьте, что главный архив выбран правильно и полностью доступен.</div>' : ''}
    <div class="muted">${kinds}${c.filedate ? ` · по дате файла (ненадёжно): ${fmtN(c.filedate)}` : ''}${c.newfolder ? ` · новых папок событий: ${fmtN(c.newfolder)}` : ''}${c.renamed ? ` · получат новое имя: ${fmtN(c.renamed)}` : ''}</div>
    ${todo ? `<div class="applyRow"><span>${kind === 'sync' ? 'Изменений в копии' : kind === 'sort' ? (p.move ? 'Будет перемещено или переименовано' : 'Будет скопировано') : 'Будет скопировано в архив'}: <b>${fmtN(todo)}</b> файлов (${fmtB(p.bytes)}).</span>
      ${p.space ? `<span class="space${p.lack ? ' bad' : ''}">Нужно ${fmtB(p.need)} · свободно ${fmtB(p.free)}</span>` : ''}
      <button class="btn primary" id="applyBtn"${p.lack ? ' disabled' : ''}>Выполнить</button></div>${p.lack ? `<div class="hint" style="border-color:#dc2626;color:#ef4444">${esc(p.lack)}</div>` : ''}` : `<div class="hint">Делать ничего не нужно — всё уже на месте.${kind === 'sort' && p.move ? ' Если нужна копия в другую папку — отметьте «Скопировать в другую папку».' : ''}</div>`}
    <div class="parts"></div>
    <div class="center"><button class="btn hidden" id="planMore">Показать ещё</button></div>`;
  planKind = kind;
  planFilter = ''; planOffset = 0;
  $$('.chip', box).forEach(ch => ch.onclick = () => { $$('.chip', box).forEach(x => x.classList.toggle('active', x === ch)); planFilter = ch.dataset.st; planOffset = 0; $('.parts', box).innerHTML = ''; loadParts(box); });
  $('#planMore', box).onclick = () => loadParts(box);
  const ab = $('#applyBtn', box);
  if (ab) ab.onclick = () => applyPlan(kind, p, todo);
  loadParts(box);
}

// план по папкам: «Дача → 2025\05, 51 фото»; строки по файлам открываются щелчком
async function loadParts(box) {
  const filter = planFilter;
  const r = await safe(() => api(`/api/plan/folders?status=${planFilter}&offset=${planOffset}`));
  if (!r || filter !== planFilter) return;
  const many = f => [f.photos ? `${fmtN(f.photos)} фото` : '', f.videos ? `${fmtN(f.videos)} видео` : '', f.size].filter(Boolean).join(', ');
  const from = f => !f.from.length ? '' : 'из ' + f.from.slice(0, 2).map(x => x ? q(x) : 'корня архива').join(', ') + (f.from.length > 2 ? ` и ещё ${f.from.length - 2}` : '');
  $('.parts', box).insertAdjacentHTML('beforeend', r.folders.map(f => `<details class="part" data-key="${esc(f.key)}">
    <summary title="Показать файлы этой папки"><div class="ph"><b>${esc(f.event || 'Корень архива')}${f.date ? ' <i>→</i> ' + esc(f.date) : ''}</b><span class="pn">${many(f)}</span>
      ${Object.keys(stName).filter(k => f.counts[k]).map(k => `<span class="stx ${k}">${stName[k]}: ${fmtN(f.counts[k])}</span>`).join('')}<span class="muted pfrom" title="${esc(f.from.join('\n'))}">${esc(from(f))}</span></div>
      <div class="pics">${f.thumbs.map(p => `<span>${picHTML(p, p.split('.').pop())}</span>`).join('')}</div></summary>
    <table class="plan"><thead><tr><th>Состояние</th><th>Файл (было)</th><th>${planKind === 'sort' ? 'Станет' : planKind === 'sync' ? 'Куда в копии' : 'Куда / где уже есть'}</th><th>Дата</th><th>Откуда дата</th><th>Примечание</th></tr></thead><tbody></tbody></table>
    <div class="center"><button class="btn hidden" data-rows>Показать ещё</button></div></details>`).join(''));
  $$('.part:not([data-on])', box).forEach(d => {
    d.dataset.on = 1;
    d.ontoggle = () => { if (d.open && !$('tbody', d).children.length) loadRows(d); };
    $('[data-rows]', d).onclick = () => loadRows(d);
  });
  planOffset += r.folders.length;
  const more = $('#planMore', box);
  more.classList.toggle('hidden', planOffset >= r.total);
  more.textContent = `Показать ещё папки (осталось ${fmtN(r.total - planOffset)})`;
}

async function loadRows(part) {
  const had = $('tbody', part).children.length;
  const r = await safe(() => api(`/api/plan/rows?status=${planFilter}&folder=${encodeURIComponent(part.dataset.key)}&offset=${had}&limit=200`));
  if (!r) return;
  const rel = (root, p) => p && root && p.toLowerCase().startsWith(root.toLowerCase()) ? p.slice(root.length).replace(/^[\\/]/, '') : p;
  const html = r.rows.map(x => `<tr><td class="st"><span class="stx ${x.status}">${stName[x.status] || x.status}</span></td>
    <td title="${esc(x.from)}">${esc(rel(r.root, x.from) !== x.from ? rel(r.root, x.from) : (r.dest && x.from.toLowerCase().startsWith(r.dest.toLowerCase()) ? 'копия: ' + rel(r.dest, x.from) : x.from))}</td><td title="${esc(x.to)}">${esc(rel(r.root, rel(r.dest, x.to)) || '—')}</td>
    <td class="st">${esc(x.date)}</td><td class="st">${esc(x.dsrc)}</td><td>${esc(x.note)}</td></tr>`).join('');
  $('tbody', part).insertAdjacentHTML('beforeend', html);
  const more = $('[data-rows]', part), left = r.total - had - r.rows.length;
  more.classList.toggle('hidden', left <= 0);
  more.textContent = `Показать ещё (осталось ${fmtN(left)})`;
}

async function applyPlan(kind, p, todo) {
  const what = kind === 'sync' ? `привести копию к главному: дописать ${fmtN(p.counts.scopy)}, переложить ${fmtN(p.counts.smove)}, убрать в корзину ${fmtN(p.counts.sdel)}` : kind === 'sort' ? (p.move ? `переместить ${fmtN(todo)} файлов внутри архива` : `скопировать ${fmtN(todo)} файлов в «${esc(p.dest)}»`) : `скопировать ${fmtN(todo)} новых файлов в архив`;
  const ok = await modal(`<h3>Выполнить?</h3><p>Программа собирается ${what}. Файлы .xmp переедут вместе с фото. Всё записывается в журнал, ${kind === 'sync' ? 'Удалённое из копии можно вернуть из Корзины.' : 'отменить её можно на странице «История и отмена».'}</p>`,
    [{ text: 'Отмена', value: false }, { text: 'Выполнить', cls: 'primary', value: true }]);
  if (!ok) return;
  startJob('/api/plan/apply', {}, j => {
    $('#' + kind + 'Result').innerHTML = `<div class="hint">${esc(j.message || j.err)}</div>`;
    resetDupes(); viewReset(); refreshCounts();
  });
}

// ---------- 5. сверка ----------
function showSched(st) {
  $('#syncSched').textContent = st.syncDays ? `Включено: каждые ${st.syncDays} дн. в ${st.syncAt}` : 'Сейчас выключено';
}
$('#syncA').addEventListener('change', e => { S.settings.syncA = e.target.value.trim(); saveSettings(); });
$('#syncB').addEventListener('change', e => { S.settings.syncB = e.target.value.trim(); saveSettings(); });
$('#syncABrowse').onclick = () => browse('Главный архив', p => { $('#syncA').value = p; S.settings.syncA = p; saveSettings(); });
$('#syncBBrowse').onclick = () => browse('Копия архива', p => { $('#syncB').value = p; S.settings.syncB = p; saveSettings(); });
$('#syncPlan').onclick = async () => {
  S.settings.syncA = $('#syncA').value.trim(); S.settings.syncB = $('#syncB').value.trim();
  await safe(() => api('/api/settings', S.settings));
  startJob('/api/sync/plan', {}, j => { if (!j.err) showPlan('sync'); });
};
// главный ⇄ копия: только когда архивы уже одинаковые (сначала проверяем свежей сверкой)
$('#syncSwap').onclick = async () => {
  const A = $('#syncA').value.trim(), B = $('#syncB').value.trim();
  if (!A || !B) { toast('Сначала укажите главный архив и копию.', true); return; }
  S.settings.syncA = A; S.settings.syncB = B;
  await safe(() => api('/api/settings', S.settings));
  toast('Проверяю, что архивы одинаковые…');
  startJob('/api/sync/plan', {}, async j => {
    if (j.err) return;
    const st = await api('/api/state').catch(() => null);
    const c = (st && st.plan && st.plan.counts) || {};
    const todo = (c.scopy || 0) + (c.smove || 0) + (c.sdel || 0);
    if (todo || c.error) {
      showPlan('sync');
      toast(`Архивы ещё отличаются (изменений: ${fmtN(todo)}${c.error ? ', ошибок: ' + fmtN(c.error) : ''}). Сначала выполните сверку, потом меняйте местами.`, true);
      return;
    }
    S.settings.syncA = B; S.settings.syncB = A;
    setBoxes(S.boxes, true); // папки в копии те же: ящики остаются в своём порядке
    S.settings.archive = B; S.settings.order = []; S.settings.excluded = [];
    await saveNow();
    $('#syncA').value = B; $('#syncB').value = A;
    $('#syncResult').classList.add('hidden');
    resetDupes(); viewReset();
    toast(`Готово: главный архив теперь ${B}, копия — ${A}. Программа и расписание сверки работают с новым главным.`);
  });
};
$('#syncSave').onclick = async () => {
  S.settings.syncA = $('#syncA').value.trim(); S.settings.syncB = $('#syncB').value.trim();
  await safe(() => api('/api/settings', S.settings));
  const r = await safe(() => api('/api/sync/schedule', { days: +$('#syncDays').value, at: $('#syncAt').value }));
  if (r) { S.settings.syncDays = r.days; S.settings.syncAt = r.at; showSched(S.settings); toast('Расписание сохранено.'); }
};
$('#syncOff').onclick = async () => {
  const r = await safe(() => api('/api/sync/schedule', { days: 0 }));
  if (r) { S.settings.syncDays = 0; showSched(S.settings); toast('Автоматическая сверка выключена.'); }
};

// ---------- запуск ----------
function start() {
  setInterval(() => api('/api/ping', {}).catch(() => { }), 5000);
  api('/api/ping', {}).catch(() => { });
  loadState().then(() => go('home')).catch(e => toast('Не удалось связаться с программой: ' + e.message, true));
}
