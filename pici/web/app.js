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

function toast(msg, err) {
  const d = document.createElement('div');
  d.className = 'toast' + (err ? ' err' : '');
  d.textContent = msg;
  $('#toasts').appendChild(d);
  setTimeout(() => d.remove(), err ? 9000 : 6000);
}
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
let S = { settings: {}, folders: [] };
let saveTimer = null;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const r = await safe(() => api('/api/settings', S.settings));
    if (r) { S.folders = r.folders || []; renderFolders(); renderBoxes(); }
  }, 300);
}

async function loadState() {
  const st = await api('/api/state');
  S = st;
  $('#ver').textContent = 'v' + st.version;
  $('#archive').value = st.settings.archive || '';
  $('#source').value = st.settings.source || '';
  $('#sortDest').value = st.settings.dest || '';
  $('#rule').value = st.settings.rule || 'quality';
  $('#sens').value = st.settings.sens || 'mid';
  $('#sortFileDate').checked = st.settings.fileDate !== false;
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
  let bx = 0;
  const f = S.folders || [];
  const boxNo = f.map(x => x.on && bx < 27 ? ++bx : 0);
  for (const slot of $$('.foldersSlot')) {
    if (!slot.firstElementChild) slot.appendChild($('#foldersTpl').content.cloneNode(true));
    const list = $('.folderList', slot);
    if (!f.length) { list.innerHTML = S.settings.archive ? '<span class="muted">В этой папке нет подпапок событий — обрабатываются все файлы в ней.</span>' : '<span class="muted">Выберите папку архива вверху — здесь появятся её папки.</span>'; continue; }
    list.innerHTML = f.map((x, i) => `<div class="frow${boxNo[i] ? ' inbox' : ''}" draggable="true" data-fi="${i}" style="${boxNo[i] ? '--bc:' + BOX_COLORS[(boxNo[i] - 1) % 9] : ''}"><span class="pos">${i + 1}.</span>
      <input type="checkbox" data-i="${i}" ${x.on ? 'checked' : ''}>
      ${boxNo[i] ? `<span class="bxn" title="Ящик ${boxNo[i]} в «Просмотре»: страница ${Math.ceil(boxNo[i] / 9)}, цифра ${(boxNo[i] - 1) % 9 + 1}">${boxNo[i] > 9 ? Math.ceil(boxNo[i] / 9) + '·' : ''}${(boxNo[i] - 1) % 9 + 1}</span>` : ''}
      <span class="fname" title="${esc(x.name)}">${esc(x.name)}</span>
      <button data-up="${i}" title="Выше">↑</button><button data-down="${i}" title="Ниже">↓</button></div>`).join('');
  }
}
function moveFolder(i, j) {
  const f = S.folders;
  if (i === j || i < 0 || j < 0 || i >= f.length || j >= f.length) return;
  const [x] = f.splice(i, 1); f.splice(j, 0, x);
  S.settings.order = f.map(x => x.name);
  renderFolders(); renderBoxes(); saveSettings();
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
  renderFolders(); renderBoxes(); saveSettings();
});

// ---------- верхняя панель ----------
$('#archive').addEventListener('change', e => { S.settings.archive = e.target.value.trim(); S.settings.order = []; S.settings.excluded = []; saveSettings(); resetDupes(); });
$('#archiveBrowse').onclick = () => browse('Выберите папку архива', p => { $('#archive').value = p; S.settings.archive = p; S.settings.order = []; S.settings.excluded = []; saveSettings(); resetDupes(); });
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
for (const id of ['sortFileDate', 'addFileDate']) $('#' + id).addEventListener('change', e => {
  S.settings.fileDate = e.target.checked; $('#sortFileDate').checked = $('#addFileDate').checked = e.target.checked; saveSettings();
});

async function browse(title, cb) {
  const r = await safe(() => api('/api/browse', { title }));
  if (r && r.path) cb(r.path);
  else if (r) toast('Папка не выбрана. Можно вставить путь вручную (скопируйте его из адресной строки Проводника).');
}

// ---------- вкладки ----------
let curTab = 'dupes';
$$('.tab[data-tab]').forEach(b => b.onclick = () => {
  curTab = b.dataset.tab;
  $$('.tab[data-tab]').forEach(x => x.classList.toggle('active', x === b));
  $$('.pane').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + curTab));
  $('#delbar').classList.toggle('hidden', curTab !== 'dupes' || !dupesLoaded);
  if (curTab === 'view') loadView();
});

// ---------- задания ----------
let jobTimer = null, jobDoneCb = null;
function watchJob(cb) {
  if (cb) jobDoneCb = cb;
  clearInterval(jobTimer);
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
      clearInterval(jobTimer); setButtonsBusy(false);
      if (j.err) toast(j.err === 'отменено' ? 'Остановлено.' : 'Ошибка: ' + j.err, j.err !== 'отменено');
      else if (j.message) toast(j.message);
      const f = jobDoneCb; jobDoneCb = null;
      if (f) f(j);
    }
  }, 600);
}
function setButtonsBusy(b) { $$('.btn.primary, .btn.danger, #sortUndo, #addUndo').forEach(x => x.disabled = b); }
$('#jobCancel').onclick = () => api('/api/cancel', {});
async function startJob(path, body, done) {
  const r = await safe(() => api(path, body));
  if (r !== undefined && r !== null) watchJob(done);
}

// ---------- 1. дубликаты ----------
let dupesLoaded = false, curKind = 'exact', groupsOffset = 0, groupsData = [];
const kindHelp = {
  exact: 'Файлы с одинаковым содержимым байт в байт (фото и видео). Отмечено к удалению всё, кроме одной копии — по правилу «Что оставлять». Щелчок по карточке меняет «оставить / удалить».',
  similar: 'Одно и то же фото в разном качестве: уменьшенные, пережатые копии (из мессенджеров, из соцсетей). Ничего не отмечено — выберите сами: похожими бывают и разные версии одного документа. Значок «лучшее» — подсказка по правилу «Что оставлять».',
  series: 'Кадры, снятые подряд с разницей в несколько секунд (моргнул, палец, чуть сдвинулся). Ничего не отмечено — выберите сами. Значок «самый резкий» — подсказка. 🔍 — открыть крупно, стрелки ← → листают.',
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
  const st = await api('/api/state'); if (st.dupes) showDupesSummary(st.dupes);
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
  const lim = curKind === 'bad' ? 120 : 25;
  const r = await safe(() => api(`/api/dupes/groups?kind=${curKind}&offset=${groupsOffset}&limit=${lim}`));
  if (!r) return;
  groupsOffset += r.groups.length;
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

function groupEl(g) {
  const d = document.createElement('div');
  d.className = 'group';
  const folders = new Set(g.items.map(i => i.folder));
  d.innerHTML = `<div class="ghead"><span>${g.items.length} файла(ов)${folders.size > 1 ? ' · в разных папках' : ''}</span><span class="sp"></span></div><div class="cards"></div>`;
  const head = $('.ghead', d);
  const mk = (text, fn) => { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = text; b.onclick = fn; head.appendChild(b); };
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

function mediaHTML(it) {
  if (it.thumb) return `<img loading="lazy" src="${thumbURL(it.path)}" alt="" onerror="this.replaceWith(document.createTextNode('${it.ext.toUpperCase()}'))">`;
  return it.video ? '🎬 ' + esc(it.ext.toUpperCase()) : esc(it.ext.toUpperCase());
}

function cardEl(it, g) {
  const c = document.createElement('div');
  c.className = 'card' + (it.del ? ' del' : '');
  c.dataset.path = it.path;
  const badges = [];
  if (it.best) badges.push('<span class="badge best">лучшее</span>');
  if (it.hint) badges.push('<span class="badge sharp">самый резкий</span>');
  c.innerHTML = `<div class="img">${mediaHTML(it)}</div>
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
    <p>Файлы уйдут в <b>корзину Windows</b> вместе с их .xmp. Их можно будет восстановить из корзины. Все действия записываются в журнал.</p>${warn}`,
    [{ text: 'Отмена', value: false }, { text: 'Удалить в корзину', cls: 'danger', value: true }]);
  if (!ok) return;
  startJob('/api/dupes/delete', {}, async () => {
    const st = await api('/api/state'); if (st.dupes) showDupesSummary(st.dupes);
  });
};

// ---------- крупный просмотр ----------
const pv = { items: [], i: 0, group: null };
function openPreview(items, i, group) { pv.items = items; pv.i = i; pv.group = group; $('#preview').classList.remove('hidden'); renderPreview(); }
function renderPreview() {
  const it = pv.items[pv.i]; if (!it) return;
  const name = it.name || it.n, path = it.path || it.p;
  $('#pvName').textContent = name;
  $('#pvInfo').textContent = [it.rel || it.f, it.c ? 'вместе с ним: ' + it.c : '', it.w ? it.w + '×' + it.h : '', it.size, it.date || it.d, `${pv.i + 1} из ${pv.items.length}`].filter(Boolean).join(' · ');
  const ext = (it.ext || it.e || '').toLowerCase();
  const isVideo = it.video || it.v;
  let html;
  if (isVideo) html = `<video src="${fileURL(path)}" controls autoplay></video>`;
  else if (['jpg', 'jpeg', 'jpe', 'png', 'gif', 'webp', 'bmp'].includes(ext)) html = `<img src="${fileURL(path)}" alt="">`;
  else html = `<div>Этот формат (${esc(ext.toUpperCase())}) браузер не показывает. Нажмите «Открыть».</div>`;
  $('#pvMedia').innerHTML = html;
  const t = $('#pvToggle');
  if (pv.group) { t.classList.remove('hidden'); t.className = 'btn small ' + (it.del ? 'del' : 'keep'); t.textContent = it.del ? 'Будет удалено — оставить' : 'Оставлено — удалить'; }
  else t.classList.add('hidden');
}
$('#pvToggle').onclick = () => { const it = pv.items[pv.i]; markMany(pv.group, [it.path], !it.del); };
$('#pvOpen').onclick = () => { const it = pv.items[pv.i]; api('/api/open', { p: it.path || it.p, how: 'open' }); };
$('#pvFolder').onclick = () => { const it = pv.items[pv.i]; api('/api/open', { p: it.path || it.p, how: 'folder' }); };
$('#pvClose').onclick = () => { $('#preview').classList.add('hidden'); $('#pvMedia').innerHTML = ''; };
$('#pvPrev').onclick = () => { if (pv.i > 0) { pv.i--; renderPreview(); } };
$('#pvNext').onclick = () => { if (pv.i < pv.items.length - 1) { pv.i++; renderPreview(); } };
document.addEventListener('keydown', e => {
  if ($('#preview').classList.contains('hidden')) return;
  if (e.key === 'Escape') $('#pvClose').click();
  if (e.key === 'ArrowLeft') $('#pvPrev').click();
  if (e.key === 'ArrowRight') $('#pvNext').click();
  if ((e.key === ' ' || e.key === 'Delete') && pv.group) { e.preventDefault(); $('#pvToggle').click(); }
});

// ---------- 2 и 3. план ----------
const stName = { scopy: 'дописать', smove: 'переложить', sdel: 'в корзину', move: 'переедет', rename: 'новое имя', new: 'новое', nodate: 'без даты', placed: 'уже на месте', same: 'такой же уже есть', exists: 'уже в архиве', srcdup: 'повтор в источнике', error: 'ошибка' };
let planFilter = '', planOffset = 0;

$('#monthMin').onchange = e => { const v = Math.max(0, Math.min(999, parseInt(e.target.value) || 0)); e.target.value = v; S.settings.monthMin = v; saveSettings(); };
$('#sortSimplify').onclick = () => startJob('/api/sort/plan', { move: true, simplify: true, fileDate: $('#sortFileDate').checked }, j => { if (!j.err) showPlan('sort'); });
$('#sortPlan').onclick = () => {
  const move = $('input[name=sortMode]:checked').value === 'move';
  startJob('/api/sort/plan', { move, dest: $('#sortDest').value.trim(), fileDate: $('#sortFileDate').checked, ...renOpts() }, j => { if (!j.err) showPlan('sort'); });
};
$('#addPlan').onclick = () => {
  S.settings.source = $('#source').value.trim(); saveSettings();
  startJob('/api/add/plan', { source: $('#source').value.trim(), fileDate: $('#addFileDate').checked, ...renOpts() }, j => { if (!j.err) showPlan('add'); });
};
$('#sortUndo').onclick = () => undo('sort', 'Вернуть файлы последней раскладки на старые места?');
$('#addUndo').onclick = () => undo('add', 'Отправить в корзину файлы, добавленные в архив последним добавлением? Первоисточник не затрагивается.');
async function undo(kind, text) {
  const ok = await modal(`<h3>Отмена</h3><p>${text}</p>`, [{ text: 'Нет', value: false }, { text: 'Да, отменить', cls: 'primary', value: true }]);
  if (ok) startJob('/api/undo', { kind });
}

async function showPlan(kind) {
  const st = await api('/api/state');
  const p = st.plan; if (!p) return;
  const box = { sort: $('#sortResult'), add: $('#addResult'), sync: $('#syncResult') }[kind];
  for (const k of ['sort', 'add', 'sync']) $('#' + k + 'Result').classList.toggle('hidden', k !== kind);
  const c = p.counts;
  const chips = kind === 'sync' ? [['scopy', 'Дописать в копию'], ['smove', 'Переложить в копии'], ['sdel', 'Убрать из копии (в корзину)'], ['error', 'Ошибки']] : kind === 'sort'
    ? [['move', 'Переедут'], ['rename', 'Только новое имя'], ['nodate', 'В «Без даты»'], ['placed', p.move ? 'Уже на месте (не трогаем)' : 'Уже разложены (копия как есть)'], ['same', 'Такой же уже есть'], ['error', 'Ошибки']]
    : [['new', 'Новые'], ['nodate', 'Новые без даты'], ['exists', 'Уже в архиве'], ['srcdup', 'Повторы внутри источника'], ['error', 'Ошибки']];
  const kinds = ['фото', 'видео', 'HEIC', 'RAW'].map(k => c['k:' + k] ? `${k}: ${fmtN(c['k:' + k])}` : '').filter(Boolean).join(', ');
  const todo = kind === 'sync' ? (c.scopy || 0) + (c.smove || 0) + (c.sdel || 0) : kind === 'sort' ? (c.move || 0) + (c.nodate || 0) + (c.rename || 0) + (p.move ? 0 : (c.placed || 0)) : (c.new || 0) + (c.nodate || 0);
  box.innerHTML = `<div class="chips">${chips.filter(([k]) => c[k] || k === chips[0][0]).map(([k, t]) => `<button class="chip c-${k}" data-st="${k}"><b>${fmtN(c[k])}</b>${t}</button>`).join('')}
      <button class="chip active" data-st=""><b>${fmtN(Object.keys(stName).reduce((s, k) => s + (c[k] || 0), 0))}</b>Все</button></div>
    ${kind === 'sync' ? `<div class="muted">Совпадает: ${fmtN(c.same)}</div>` : ''}${p.danger ? '<div class="hint" style="border-color:#dc2626;color:#ef4444"><b>Внимание:</b> из копии уйдёт в корзину много файлов. Проверьте, что главный архив выбран правильно и полностью доступен.</div>' : ''}
    <div class="muted">${kinds}${c.filedate ? ` · по дате файла (ненадёжно): ${fmtN(c.filedate)}` : ''}${c.newfolder ? ` · новых папок событий: ${fmtN(c.newfolder)}` : ''}${c.renamed ? ` · получат новое имя: ${fmtN(c.renamed)}` : ''}</div>
    ${todo ? `<div class="applyRow"><span>${kind === 'sync' ? 'Изменений в копии' : kind === 'sort' ? (p.move ? 'Будет перемещено или переименовано' : 'Будет скопировано') : 'Будет скопировано в архив'}: <b>${fmtN(todo)}</b> файлов (${fmtB(p.bytes)}).</span>
      ${p.space ? `<span class="space${p.lack ? ' bad' : ''}">Нужно ${fmtB(p.need)} · свободно ${fmtB(p.free)}</span>` : ''}
      <button class="btn primary" id="applyBtn"${p.lack ? ' disabled' : ''}>Выполнить</button></div>${p.lack ? `<div class="hint" style="border-color:#dc2626;color:#ef4444">${esc(p.lack)}</div>` : ''}` : `<div class="hint">Делать ничего не нужно — всё уже на месте.${kind === 'sort' && p.move ? ' Если нужна копия в другую папку — отметьте «Скопировать в другую папку».' : ''}</div>`}
    <table class="plan"><thead><tr><th>Состояние</th><th>Файл (было)</th><th>${kind === 'sort' ? 'Станет' : kind === 'sync' ? 'Куда в копии' : 'Куда / где уже есть'}</th><th>Дата</th><th>Откуда дата</th><th>Примечание</th></tr></thead><tbody></tbody></table>
    <div class="center"><button class="btn hidden" id="planMore">Показать ещё</button></div>`;
  planFilter = ''; planOffset = 0;
  $$('.chip', box).forEach(ch => ch.onclick = () => { $$('.chip', box).forEach(x => x.classList.toggle('active', x === ch)); planFilter = ch.dataset.st; planOffset = 0; $('tbody', box).innerHTML = ''; loadRows(box); });
  $('#planMore', box).onclick = () => loadRows(box);
  const ab = $('#applyBtn', box);
  if (ab) ab.onclick = () => applyPlan(kind, p, todo);
  loadRows(box);
}

async function loadRows(box) {
  const r = await safe(() => api(`/api/plan/rows?status=${planFilter}&offset=${planOffset}&limit=200`));
  if (!r) return;
  const rel = (root, p) => p && root && p.toLowerCase().startsWith(root.toLowerCase()) ? p.slice(root.length).replace(/^[\\/]/, '') : p;
  const html = r.rows.map(x => `<tr><td class="st"><span class="stx ${x.status}">${stName[x.status] || x.status}</span></td>
    <td title="${esc(x.from)}">${esc(rel(r.root, x.from) !== x.from ? rel(r.root, x.from) : (r.dest && x.from.toLowerCase().startsWith(r.dest.toLowerCase()) ? 'копия: ' + rel(r.dest, x.from) : x.from))}</td><td title="${esc(x.to)}">${esc(rel(r.dest || r.root, x.to) || '—')}</td>
    <td class="st">${esc(x.date)}</td><td class="st">${esc(x.dsrc)}</td><td>${esc(x.note)}</td></tr>`).join('');
  $('tbody', box).insertAdjacentHTML('beforeend', html);
  planOffset += r.rows.length;
  const more = $('#planMore', box);
  more.classList.toggle('hidden', planOffset >= r.total);
  more.textContent = `Показать ещё (осталось ${fmtN(r.total - planOffset)})`;
}

async function applyPlan(kind, p, todo) {
  const what = kind === 'sync' ? `привести копию к главному: дописать ${fmtN(p.counts.scopy)}, переложить ${fmtN(p.counts.smove)}, убрать в корзину ${fmtN(p.counts.sdel)}` : kind === 'sort' ? (p.move ? `переместить ${fmtN(todo)} файлов внутри архива` : `скопировать ${fmtN(todo)} файлов в «${esc(p.dest)}»`) : `скопировать ${fmtN(todo)} новых файлов в архив`;
  const ok = await modal(`<h3>Выполнить?</h3><p>Программа собирается ${what}. Файлы .xmp переедут вместе с фото. Всё записывается в журнал,
     ${kind === 'sync' ? 'Удалённое из копии можно вернуть из корзины.' : `последнюю операцию можно отменить кнопкой «${kind === 'sort' ? 'Отменить последнюю раскладку' : 'Убрать последнее добавленное'}».`}</p>`,
    [{ text: 'Отмена', value: false }, { text: 'Выполнить', cls: 'primary', value: true }]);
  if (!ok) return;
  startJob('/api/plan/apply', {}, j => {
    $('#' + kind + 'Result').innerHTML = `<div class="hint">${esc(j.message || j.err)}</div>`;
    resetDupes(); viewLoaded = false;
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
    S.settings.archive = B; S.settings.order = []; S.settings.excluded = [];
    const r = await safe(() => api('/api/settings', S.settings));
    if (r) { S.folders = r.folders || []; renderFolders(); }
    $('#syncA').value = B; $('#syncB').value = A; $('#archive').value = B;
    $('#syncResult').classList.add('hidden');
    resetDupes(); viewLoaded = false;
    toast(`Готово: главный архив теперь ${B}, копия — ${A}. Пункты 1–4 работают с новым главным, расписание сверки тоже.`);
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

// ---------- 4. просмотр + ящики 1–9 ----------
let viewLoaded = false, viewItems = [], curMonth = null, monthItems = [], viewSel = new Set(), lastClick = -1, boxCounts = {}, boxHist = [];
const BOX_COLORS = ['#e07b00', '#2563eb', '#16a34a', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777', '#4b5563'];
const EVENT_GAP = 3 * 3600; // перерыв больше 3 часов — новое событие
const normP = p => (p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
// ящики 1–9 — первые 9 папок архива с галочкой (порядок — в «Папки архива», пункт 2)
function boxSet() {
  const arch = (S.settings.archive || '').replace(/[\\/]+$/, '');
  const sep = arch.includes('\\') || !arch.includes('/') ? '\\' : '/';
  const on = (S.folders || []).filter(x => x.on).slice(0, 27);
  const pages = Math.max(1, Math.ceil(on.length / 9));
  if (!(boxPage < pages)) boxPage = 0;
  const boxes = on.slice(boxPage * 9, boxPage * 9 + 9).map(x => ({ name: x.name, dir: arch + sep + x.name }));
  while (boxes.length < 9) boxes.push({ name: '', dir: '' });
  return { boxes, pages, all: on.map(x => arch + sep + x.name) };
}
let boxPage = 0;
function setBoxPage(n) { const { pages } = boxSet(); if (n < 0 || n >= pages || n === boxPage) return; boxPage = n; renderBoxes(); toast(`Ящики ${n * 9 + 1}–${n * 9 + 9}`); }
function allBoxDirs() { return boxSet().all.map(d => normP(d) + '\\'); }
function renderBoxes() {
  if (!$('#boxbar')) return;
  const set = boxSet();
  let h = '';
  if (set.pages > 1) h += `<div class="boxpages" title="Страницы ящиков: Ctrl+1/2/3 или Alt+1/2/3">${[...Array(set.pages).keys()].map(n => `<button class="btn small${n === boxPage ? ' primary' : ''}" data-bpage="${n}">${n * 9 + 1}–${n * 9 + 9}</button>`).join('')}</div>`;
  set.boxes.forEach((b, i) => {
    const c = BOX_COLORS[i];
    h += `<div class="box${b.dir ? '' : ' empty'}" data-box="${i}" style="--bc:${c}" title="${b.dir ? esc(b.dir) + '\nЦифра ' + (i + 1) + ' или перетащите фото сюда' : 'Щёлкните, чтобы создать новую папку в архиве'}">
      <span class="num">${i + 1}</span><div class="bn">${set.pages > 1 ? `<small>${boxPage * 9 + i + 1}.</small> ` : ''}${esc(b.name || 'свободно')}</div>
      <div class="bd">${b.dir ? esc(b.dir) : 'новая папка…'}</div>${boxCounts[normP(b.dir)] ? `<span class="cnt">+${boxCounts[normP(b.dir)]}</span>` : ''}</div>`;
  });
  h += `<div class="boxhint muted">Ящики — папки архива с галочкой по порядку: 1–9, 10–18, 19–27 (страницы — Ctrl+1/2/3 или Alt+1/2/3). Порядок меняется перетаскиванием в «2. Разложить по датам» → «Папки архива».</div>`;
  $('#boxbar').innerHTML = h;
  $('#pvBoxes').innerHTML = $$('#boxbar .box').map(x => x.outerHTML).join('');
}
function askText(title, label, value) {
  return modal(`<h3>${esc(title)}</h3><div class="boxcfg"><span>${esc(label)}</span><input id="askIn" value="${esc(value || '')}"></div>`,
    [{ text: 'Готово', cls: 'primary', value: 'ok' }, { text: 'Отмена', value: '' }]).then(v => v ? $('#askIn').value.trim() : '');
}
// пустой ящик: новая папка в архиве — она встанет в список и займёт этот ящик
async function configBox(i) {
  const name = await askText('Новая папка для ящика ' + (i + 1), 'Название папки в архиве', '');
  if (!name) return;
  const r = await safe(() => api('/api/boxes/mkdir', { name }));
  if (!r) return;
  S.folders = r.folders || S.folders;
  const k = S.folders.findIndex(x => x.name.toLowerCase() === name.toLowerCase());
  if (k >= 0) {
    const [x] = S.folders.splice(k, 1);
    x.on = true;
    const on = S.folders.map((f, j) => f.on ? j : -1).filter(j => j >= 0);
    const at = i < on.length ? on[i] : (on.length ? on[on.length - 1] + 1 : 0); // встать на место ящика i
    S.folders.splice(at, 0, x);
    S.settings.order = S.folders.map(x => x.name);
    S.settings.excluded = S.folders.filter(x => !x.on).map(x => x.name);
  }
  renderFolders(); renderBoxes(); saveSettings(); refreshMonth();
}
async function sendToBox(i, paths, after) {
  const b = boxSet().boxes[i];
  if (!b.dir) { configBox(i); return; }
  if (!paths.length) { toast('Сначала выберите фото (щелчок, Ctrl+щелчок или Ctrl+A).'); return; }
  const r = await safe(() => api('/api/boxes/move', { paths, dir: b.dir }));
  if (!r) return;
  const k = normP(b.dir); boxCounts[k] = (boxCounts[k] || 0) + r.moved; if (r.moved) boxHist.push([k, r.moved]);
  toast(`В «${b.name || b.dir}»: ${r.moved}${mateText(r)}${r.failed ? ', не удалось: ' + r.failed : ''}. Ctrl+Z — вернуть.`, !!r.failed);
  viewSel.clear();
  await loadView(); renderBoxes();
  const el = $(`#boxbar .box[data-box="${i}"]`); if (el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 600); }
  if (after) after();
}
async function boxUndo() {
  const r = await safe(() => api('/api/boxes/undo', {}));
  if (!r) return;
  if (r.kind === 'move') { const h = boxHist.pop(); if (h) boxCounts[h[0]] = Math.max(0, (boxCounts[h[0]] || 0) - h[1]); }
  renderBoxes();
  const what = r.kind === 'trash' ? 'Возвращено из Корзины' : 'Возвращено из ящика';
  toast(`${what}: ${r.back === 1 ? baseName(r.paths[0]) : r.back}.${r.failed ? ` Не удалось: ${r.failed}${r.kind === 'trash' ? ' (поищите в Корзине Windows)' : ''}.` : ''}`, !!r.failed);
  await loadView();
  // показать возвращённое: открыть его месяц и выделить
  const at = viewItems.find(it => r.paths.includes(it.p));
  if (at && at.m !== curMonth) { curMonth = at.m; await loadView(); }
  viewSel = new Set(r.paths.filter(p => monthItems.some(it => it.p === p))); markSel();
  const el = $('#grid .tile.sel'); if (el) el.scrollIntoView({ block: 'nearest' });
  return r;
}
const baseName = p => (p || '').split(/[\\/]/).pop();
const mateText = r => r.mates ? ` вместе с парными файлами (${r.mates})` : '';
async function trashSel(paths, after) {
  if (!paths.length) return;
  const r = await safe(() => api('/api/boxes/trash', { paths }));
  if (!r) return;
  toast(`В Корзину: ${r.deleted}${mateText(r)}${r.failed ? ', не удалось: ' + r.failed : ''}. Ctrl+Z — вернуть.`, !!r.failed);
  viewSel.clear(); await loadView(); if (after) after();
}
async function loadView(force) {
  if (!S.settings.archive) { $('#grid').innerHTML = '<div class="muted">Сначала выберите папку архива.</div>'; return; }
  renderBoxes();
  const r = await safe(() => api(`/api/view/list?folder=${encodeURIComponent($('#viewFolder').value)}&kind=${$('#viewKind').value}`));
  if (!r) return;
  if (!r.scanned || force) { startJob('/api/view/scan', {}, j => { if (!j.err) loadView(); }); return; }
  const fsel = $('#viewFolder'), cur = fsel.value;
  fsel.innerHTML = '<option value="">Все</option>' + r.folders.map(f => `<option${f === cur ? ' selected' : ''}>${esc(f)}</option>`).join('');
  const dirs = allBoxDirs();
  const left = r.items.filter(it => { const p = normP(it.p); return !dirs.some(d => p.startsWith(d)); });
  if (!viewMode) viewMode = left.length ? 'left' : 'all'; // всё разложено — сразу показать архив, а не пустоту
  $$('#viewMode button').forEach(b => { b.classList.toggle('active', b.dataset.vm === viewMode); $('b', b).textContent = fmtN(b.dataset.vm === 'left' ? left.length : r.items.length); });
  viewItems = viewMode === 'left' ? left : r.items; viewLoaded = true;
  const byMonth = new Map();
  for (const it of viewItems) { if (!byMonth.has(it.m)) byMonth.set(it.m, []); byMonth.get(it.m).push(it); }
  const months = [...byMonth.keys()];
  const mn = ['', 'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  let html = '', lastY = '';
  for (const m of months) {
    const y = m.slice(0, 4);
    if (m === 'Без даты') { html += `<div class="yr">Без даты</div>`; }
    else if (y !== lastY) { html += `<div class="yr">${y}</div>`; lastY = y; }
    html += `<div class="mo${m === curMonth ? ' active' : ''}" data-m="${m}"><span>${m === 'Без даты' ? 'все' : mn[+m.slice(5)]}</span><span>${byMonth.get(m).length}</span></div>`;
  }
  $('#months').innerHTML = html;
  if (!byMonth.has(curMonth)) curMonth = months[0];
  $$('#months .mo').forEach(el => el.onclick = () => { curMonth = el.dataset.m; viewSel.clear(); $$('#months .mo').forEach(x => x.classList.toggle('active', x === el)); showMonth(byMonth.get(curMonth)); });
  const a = $(`#months .mo[data-m="${curMonth}"]`); if (a) a.classList.add('active');
  showMonth(byMonth.get(curMonth) || []);
  if (!months.length) {
    const all = viewMode === 'left' && r.items.length;
    $('#grid').innerHTML = `<div class="gridempty">${all ? 'Всё разобрано: каждое фото лежит в своём ящике. <button class="btn" data-vm="all">Показать весь архив</button>' : 'Здесь нет фото и видео.'}</div>`;
  }
}
let viewMode = '';
document.addEventListener('click', e => { const b = e.target.closest('[data-vm]'); if (!b || b.dataset.vm === viewMode && b.closest('#viewMode')) return; viewMode = b.dataset.vm; viewSel.clear(); loadView(); });
function refreshMonth() { if (viewLoaded) loadView(); }
const fmtEv = s => { const d = new Date(s * 1000); return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }); };
function showMonth(items) {
  monthItems = items || [];
  seriesBest = new Set();
  for (const p of [...viewSel]) if (!monthItems.some(it => it.p === p)) viewSel.delete(p);
  const g = $('#grid'); g.innerHTML = '';
  // события: подряд идущие снимки без перерыва больше EVENT_GAP
  let ev = [];
  const events = [];
  monthItems.forEach((it, i) => {
    if (ev.length && (!it.s || !ev[ev.length - 1].it.s || Math.abs(ev[ev.length - 1].it.s - it.s) > EVENT_GAP)) { events.push(ev); ev = []; }
    ev.push({ it, i });
  });
  if (ev.length) events.push(ev);
  const multi = events.length > 1;
  events.forEach((ev, ei) => {
    if (multi || monthItems.length > 1) {
      const h = document.createElement('div');
      h.className = 'evhead';
      const a = ev[ev.length - 1].it.s, b = ev[0].it.s;
      h.innerHTML = `<span>${a ? 'Событие: ' + fmtEv(a) + (b && b - a > 600 ? ' – ' + fmtEv(b) : '') : 'Без даты'}</span><span class="muted">${ev.length} шт.</span><button class="btn small" data-ev="${ei}">Выбрать событие</button>`;
      h.querySelector('button').onclick = () => { const all = ev.every(x => viewSel.has(x.it.p)); ev.forEach(x => all ? viewSel.delete(x.it.p) : viewSel.add(x.it.p)); markSel(); };
      g.appendChild(h);
    }
    for (const { it, i } of ev) {
      const d = document.createElement('div');
      d.className = 'tile' + (viewSel.has(it.p) ? ' sel' : '');
      d.dataset.i = i; d.draggable = true;
      d.innerHTML = `<div class="img">${it.t ? `<img loading="lazy" src="${thumbURL(it.p)}" alt="" draggable="false">` : (it.v ? '🎬 ' : '') + esc(it.e.toUpperCase())}${it.c ? `<span class="pairtag" title="Рядом лежит второй файл этого снимка. Он переезжает и удаляется вместе с фото">+ ${esc(it.c)}</span>` : ''}</div><div class="cap" title="${esc(it.f + ' / ' + it.n)}">${esc(it.d)}</div>`;
      d.onclick = e => {
        if (e.shiftKey && lastClick >= 0) { const [x, y] = [Math.min(lastClick, i), Math.max(lastClick, i)]; for (let k = x; k <= y; k++) viewSel.add(monthItems[k].p); }
        else if (e.ctrlKey || e.metaKey) { viewSel.has(it.p) ? viewSel.delete(it.p) : viewSel.add(it.p); }
        else { const only = viewSel.size === 1 && viewSel.has(it.p); viewSel.clear(); if (!only) viewSel.add(it.p); }
        lastClick = i; markSel();
      };
      d.ondblclick = () => openPreview(monthItems, i, null);
      d.ondragstart = e => { if (!viewSel.has(it.p)) { viewSel.clear(); viewSel.add(it.p); markSel(); } e.dataTransfer.setData('text/plain', 'boxes'); };
      g.appendChild(d);
    }
  });
}
function markSel() { $$('#grid .tile').forEach(t => { const p = monthItems[+t.dataset.i].p; t.classList.toggle('sel', viewSel.has(p)); t.classList.toggle('best', seriesBest.has(p)); }); }
// ящики: щелчок и перетаскивание
document.addEventListener('click', e => {
  const pg = e.target.closest('[data-bpage]'); if (pg) { setBoxPage(+pg.dataset.bpage); return; }
  const b = e.target.closest('.box[data-box]'); if (!b) return;
  const i = +b.dataset.box;
  if (!boxSet().boxes[i].dir) { configBox(i); return; }
  if (b.closest('#pvBoxes')) { pvToBox(i); return; }
  if (!viewSel.size) { toast('Сначала выберите фото (щелчок, Ctrl+щелчок или Ctrl+A).'); return; }
  sendToBox(i, [...viewSel]);
});
document.addEventListener('dragover', e => { if (dragFolder >= 0) return; const b = e.target.closest('#boxbar .box'); if (b) { e.preventDefault(); b.classList.add('drop'); } });
document.addEventListener('dragleave', e => { const b = e.target.closest('#boxbar .box'); if (b) b.classList.remove('drop'); });
document.addEventListener('drop', e => { const b = e.target.closest('#boxbar .box'); if (!b) return; e.preventDefault(); b.classList.remove('drop'); sendToBox(+b.dataset.box, [...viewSel]); });
function boxKey(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return -1;
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '');
  if (m) return +m[1] - 1;
  return /^[1-9]$/.test(e.key) ? +e.key - 1 : -1;
}
// режим «по одному»: в крупном просмотре цифра переносит текущее фото и показывает следующее
function pvToBox(i) {
  if (pv.group) return;
  const it = pv.items[pv.i]; if (!it) return;
  const idx = pv.i;
  sendToBox(i, [it.p || it.path], () => { pv.items = monthItems; if (!pv.items.length) { $('#pvClose').click(); return; } pv.i = Math.min(idx, pv.items.length - 1); renderPreview(); });
}
document.addEventListener('keydown', e => {
  if (curTab !== 'view' || $('#modal').classList.contains('hidden') === false) return;
  if (e.target.matches('input, select, textarea')) return;
  const inPv = !$('#preview').classList.contains('hidden');
  if (inPv && pv.group) return;
  const pk = /^(?:Digit|Numpad)([1-3])$/.exec(e.code || '');
  if (pk && (e.ctrlKey || e.altKey) && !e.shiftKey) { e.preventDefault(); setBoxPage(+pk[1] - 1); return; }
  const k = boxKey(e);
  if (k >= 0) { e.preventDefault(); inPv ? pvToBox(k) : sendToBox(k, [...viewSel]); return; }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'я' || e.code === 'KeyZ')) { e.preventDefault(); boxUndo().then(r => { if (!inPv || !monthItems.length) return; pv.items = monthItems; const at = r ? monthItems.findIndex(it => r.paths.includes(it.p)) : -1; pv.i = at >= 0 ? at : Math.min(pv.i, monthItems.length - 1); renderPreview(); }); return; }
  if (inPv) {
    if (e.key === ' ' || e.code === 'Digit0' || e.code === 'Numpad0') { e.preventDefault(); $('#pvNext').click(); }
    if (e.key === 'Backspace') { e.preventDefault(); $('#pvPrev').click(); }
    if (e.key === 'Delete') { e.preventDefault(); const it = pv.items[pv.i], idx = pv.i; trashSel([it.p || it.path], () => { pv.items = monthItems; if (!pv.items.length) { $('#pvClose').click(); return; } pv.i = Math.min(idx, pv.items.length - 1); renderPreview(); }); }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyA')) { e.preventDefault(); monthItems.forEach(it => viewSel.add(it.p)); markSel(); }
  if (e.key === 'Escape') { viewSel.clear(); markSel(); }
  if (e.key === 'Delete' && viewSel.size) { e.preventDefault(); trashSel([...viewSel]); }
  if (e.key === 'Enter' && viewSel.size) { const i = monthItems.findIndex(it => viewSel.has(it.p)); if (i >= 0) openPreview(monthItems, i, null); }
});
$('#viewFolder').onchange = () => { viewMode = ''; loadView(); };
$('#viewKind').onchange = () => loadView();
$('#viewScan').onclick = () => loadView(true);
// серии похожих: лучший кадр — ★, остальные выделяются (Delete — в корзину)
let seriesBest = new Set();
$('#viewSeries').onclick = async () => {
  if (!monthItems.length) return;
  const b = $('#viewSeries'); b.disabled = true; b.textContent = 'Ищу серии…';
  const r = await safe(() => api('/api/view/series', { paths: monthItems.filter(it => !it.v).map(it => it.p) }));
  b.disabled = false; b.textContent = 'Серии похожих';
  if (!r) return;
  seriesBest = new Set(r.groups.map(g => g.best));
  viewSel.clear(); r.groups.forEach(g => g.others.forEach(p => viewSel.add(p)));
  markSel();
  toast(r.groups.length ? `Серий: ${r.groups.length}. Самые резкие кадры отмечены ★ и остаются, лишние (${viewSel.size}) выделены: Delete — в Корзину, Esc — снять выделение.` : 'Серий похожих снимков в этом месяце нет.');
};

// ---------- запуск ----------
setInterval(() => api('/api/ping', {}).catch(() => { }), 5000);
api('/api/ping', {}).catch(() => { });
loadState().catch(e => toast('Не удалось связаться с программой: ' + e.message, true));
