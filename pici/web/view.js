'use strict';
// «Разбор»: фото крупно по одному или плиткой, под ним ящики. Цифра отправляет фото в ящик и показывает следующее.

const BOX_COLORS = ['#e07b00', '#2563eb', '#16a34a', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777', '#4b5563'];
const EVENT_GAP = 3 * 3600; // перерыв больше 3 часов — новое событие
const MONTHS = ['', 'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const normP = p => (p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const baseName = p => (p || '').split(/[\\/]/).pop();
const mateText = r => r.mates ? ` вместе с парными файлами (${r.mates})` : '';
const monthName = m => m === 'Без даты' ? m : MONTHS[+m.slice(5)] + ' ' + m.slice(0, 4);

let viewAll = null;          // все фото архива; null — ещё не прочитаны
let viewItems = [];          // что показано с учётом режима и отбора
let monthItems = [], curMonth = null; // плитка: выбранный месяц
let viewMode = '';           // left — не разобрано, all — весь архив
let shotPath = '', shotAt = 0; // «по одному»: какое фото на экране
let leftStart = 0;           // сколько было не разобрано, когда начали
let viewSel = new Set(), lastClick = -1, seriesBest = new Set();
let boxPage = 0, boxCounts = {}, boxDone = {};

const viewAs = () => S.settings.viewAs === 'grid' ? 'grid' : 'one';
const inView = () => curTab === 'view' && viewAll;

// ---------- ящики: папки архива по порядку ----------
function archDir(name) {
  const arch = (S.settings.archive || '').replace(/[\\/]+$/, '');
  return arch + (arch.includes('\\') || !arch.includes('/') ? '\\' : '/') + name;
}
function boxSet() {
  const on = (S.boxes || []).filter(b => b.box).slice(0, 27);
  const pages = Math.max(1, Math.ceil(on.length / 9));
  if (!(boxPage < pages)) boxPage = 0;
  const boxes = on.slice(boxPage * 9, boxPage * 9 + 9).map(b => ({ name: b.name, dir: archDir(b.name) }));
  while (boxes.length < 9) boxes.push({ name: '', dir: '' });
  return { boxes, pages, all: on.map(b => archDir(b.name)) };
}
function setBoxPage(n, quiet) {
  const { pages } = boxSet();
  if (n < 0 || n >= pages || n === boxPage) return;
  boxPage = n; renderBoxes();
  if (!quiet) toast(`Ящики ${n * 9 + 1}–${n * 9 + 9}`);
}
function renderBoxes() {
  const set = boxSet();
  let h = '';
  if (set.pages > 1) h += `<div class="boxpages" title="Страницы ящиков: Ctrl+1/2/3 или Alt+1/2/3">${[...Array(set.pages).keys()].map(n => `<button class="btn small${n === boxPage ? ' primary' : ''}" data-bpage="${n}">${n * 9 + 1}–${n * 9 + 9}</button>`).join('')}</div>`;
  set.boxes.forEach((b, i) => {
    const n = boxCounts[normP(b.dir)];
    h += `<div class="box${b.dir ? '' : ' empty'}" data-box="${i}"${b.dir ? ' draggable="true"' : ''} style="--bc:${BOX_COLORS[i]}" title="${b.dir ? esc(b.dir) + '\nЦифра ' + (i + 1) + ', щелчок или перетащите фото сюда.\nСам ящик тоже можно перетащить на другое место.' : 'Щёлкните, чтобы создать новую папку в архиве'}">
      <span class="num">${i + 1}</span><div class="bn">${set.pages > 1 ? `<small>${boxPage * 9 + i + 1}.</small> ` : ''}${esc(b.name || 'свободно')}</div>
      <div class="bd">${b.dir ? esc(b.dir) : 'новая папка…'}</div>${n ? `<span class="cnt">+${n}</span>` : ''}</div>`;
  });
  h += `<div class="boxhint muted">Цифра отправляет фото в ящик. ${set.pages > 1 ? 'Страницы — Ctrl+1/2/3 или Alt+1/2/3. ' : ''}Порядок ящиков меняется перетаскиванием прямо здесь.
    <button class="link" id="boxSetup" title="Выбрать, какие папки архива показывать ящиками">Настроить ящики</button></div>`;
  $('#boxbar').innerHTML = h;
}
// новый порядок и отбор ящиков; галочки «обрабатывать» это не меняет
function setBoxes(list, noSave) {
  S.boxes = list;
  S.settings.boxes = list.map(b => b.name);
  S.settings.noBox = list.filter(b => !b.box).map(b => b.name);
  if (noSave) return;
  boxesChanged(); saveSettings();
}
function boxesChanged() {
  markBoxed();
  if (curTab !== 'view') return;
  renderBoxes();
  if (viewAll) applyView();
}
function markBoxed(list) {
  if (!viewAll) return;
  const dirs = boxSet().all.map(d => normP(d) + '\\');
  for (const it of list || viewAll) { const p = normP(it.p); it.boxed = dirs.some(d => p.startsWith(d)); }
}
async function setupBoxes() {
  const list = (S.boxes || []).map(b => ({ ...b }));
  const ok = await modal(`<h3>Какие папки показывать ящиками</h3>
    <p class="muted">Папка без галочки остаётся в архиве, но ящиком не показывается, а её фото считаются неразобранными. Ящиков может быть до 27.</p>
    <div class="boxpick">${list.map((b, i) => `<label class="check"><input type="checkbox" data-bi="${i}"${b.box ? ' checked' : ''}> ${esc(b.name)}</label>`).join('') || 'В архиве пока нет папок.'}</div>`,
    [{ text: 'Отмена', value: false }, { text: 'Готово', cls: 'primary', value: true }]);
  if (!ok) return;
  $$('#modalBox [data-bi]').forEach(c => { list[+c.dataset.bi].box = c.checked; });
  setBoxes(list);
}
// пустой ящик: новая папка в архиве займёт это место
async function newBox(i) {
  const v = await modal(`<h3>Новая папка для ящика ${i + 1}</h3><div class="boxcfg"><span>Название папки в архиве</span><input type="text" id="askIn" autofocus></div>`,
    [{ text: 'Отмена', value: '' }, { text: 'Создать', cls: 'primary', value: 'ok' }]);
  const name = v ? $('#askIn').value.trim() : '';
  if (!name) return;
  const r = await safe(() => api('/api/boxes/mkdir', { name }));
  if (!r) return;
  S.folders = r.folders || S.folders; renderFolders();
  const list = r.boxes || [], k = list.findIndex(b => b.name.toLowerCase() === name.toLowerCase());
  if (k < 0) return;
  const [x] = list.splice(k, 1); x.box = true;
  const on = list.filter(b => b.box), next = on[boxPage * 9 + i];
  list.splice(next ? list.indexOf(next) : list.length, 0, x);
  setBoxes(list);
}
function moveBox(from, to) { // номера среди видимых ящиков
  const on = (S.boxes || []).filter(b => b.box);
  const x = on[from], before = on[to];
  if (!x || x === before) return;
  const list = S.boxes.filter(b => b !== x);
  list.splice(before ? list.indexOf(before) : list.length, 0, x);
  setBoxes(list);
}

// ---------- что показывать ----------
function viewReset() { viewAll = null; viewMode = ''; leftStart = 0; viewSel.clear(); }
function viewLeave() { document.body.classList.remove('onemode'); $('#shotMedia').innerHTML = ''; document.body.appendChild($('#toasts')); }

async function loadView(force) {
  if (!S.settings.archive) { go('home'); return; }
  renderBoxes();
  if (force) { scanArchive(() => loadView()); return; }
  const r = await safe(() => api('/api/view/list'));
  if (!r) return;
  if (!r.scanned) { scanArchive(() => loadView(), () => { $('#grid').innerHTML = ''; }); return; }
  viewAll = r.items;
  markBoxed();
  const fsel = $('#viewFolder'), cur = fsel.value;
  const names = [...new Set(viewAll.map(it => it.f))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ru'));
  fsel.innerHTML = '<option value="">Все папки</option>' + names.map(f => `<option${f === cur ? ' selected' : ''}>${esc(f)}</option>`).join('');
  if (curTab === 'view') applyView();
}
onTab.view = () => { if (viewAll) { renderBoxes(); applyView(); } else loadView(); };

function applyView() {
  const folder = $('#viewFolder').value, kind = $('#viewKind').value;
  const all = viewAll.filter(it => (!folder || it.f === folder) && (!kind || it.v === (kind === 'video')));
  const left = all.filter(it => !it.boxed);
  if (!viewMode) viewMode = left.length ? 'left' : 'all'; // всё разобрано — сразу показать архив, а не пустоту
  viewItems = viewMode === 'left' ? left : all;
  leftStart = Math.max(leftStart, left.length);
  $$('#viewMode button').forEach(b => { b.classList.toggle('active', b.dataset.vm === viewMode); $('b', b).textContent = fmtN(b.dataset.vm === 'left' ? left.length : all.length); });
  const as = viewAs(), one = as === 'one';
  $$('#viewAs button').forEach(b => b.classList.toggle('active', b.dataset.as === as));
  $('#tab-view').classList.toggle('one', one);
  document.body.classList.toggle('onemode', one);
  $('#nb-view').textContent = viewAll.reduce((n, it) => n + (it.boxed ? 0 : 1), 0) || '';
  const byMonth = new Map();
  for (const it of viewItems) { if (!byMonth.has(it.m)) byMonth.set(it.m, []); byMonth.get(it.m).push(it); }
  if (one) showOne(byMonth); else showGrid(byMonth, all.length);
  $('.vleft').classList.toggle('hidden', !(viewMode === 'left' && leftStart));
  $('#vleftText').textContent = left.length ? `Осталось ${fmtN(left.length)} из ${fmtN(leftStart)}` : 'Всё разобрано';
  $('#vleftFill').style.width = leftStart ? (100 * (leftStart - left.length) / leftStart).toFixed(1) + '%' : '0';
}

// ---------- по одному ----------
let shotList = [];
function showOne(byMonth) {
  const ms = $('#viewMonth'), cur = byMonth.has(ms.value) ? ms.value : '';
  ms.innerHTML = '<option value="">Все месяцы</option>' + [...byMonth.keys()].map(m => `<option value="${m}"${m === cur ? ' selected' : ''}>${monthName(m)} (${byMonth.get(m).length})</option>`).join('');
  shotList = cur ? byMonth.get(cur) : viewItems;
  $('#stage').appendChild($('#toasts'));
  const at = shotList.findIndex(it => it.p === shotPath);
  if (at >= 0) shotAt = at;
  shotAt = Math.max(0, Math.min(shotAt, shotList.length - 1));
  renderShot();
}
const shotItem = () => shotList[shotAt];
function shotGo(i) { if (i < 0 || i >= shotList.length || i === shotAt) return false; shotAt = i; renderShot(); return true; }

const shown = ['jpg', 'jpeg', 'jpe', 'png', 'gif', 'webp', 'bmp'];
let shotHTML = '';
function renderShot() {
  const it = shotItem(), box = $('#shotMedia');
  shotPath = it ? it.p : '';
  $$('#shotOpen, #shotFolder, #shotSkip, #shotTrash').forEach(b => b.disabled = !it);
  $('#shotEdit').disabled = !it || it.v;
  $('#shotPrev').disabled = shotAt <= 0; $('#shotNext').disabled = shotAt >= shotList.length - 1;
  zoomReset();
  if (!it) {
    shotHTML = '';
    const done = viewMode === 'left' && viewAll.length;
    box.innerHTML = `<div class="shotempty">${done ? 'Всё разобрано: каждое фото лежит в своём ящике.<br><button class="btn primary" data-vm="all" title="Показать все фото архива">Показать весь архив</button>' : 'Здесь нет фото и видео.'}</div>`;
    $('#shotInfo').innerHTML = ''; $('#film').innerHTML = ''; $('#zoomTip').textContent = '';
    return;
  }
  const html = it.v ? `<video src="${fileURL(it.p)}" controls autoplay></video>`
    : shown.includes(it.e.toLowerCase()) ? `<img src="${fileURL(it.p)}" alt="" draggable="false">`
      : `<div class="shotempty">${esc(it.e.toUpperCase())}: здесь этот формат не показывается.<br><button class="btn" data-shotopen title="Открыть в программе, которая назначена в Windows">Открыть</button></div>`;
  if (html !== shotHTML) box.innerHTML = shotHTML = html; // то же фото не перерисовываем, чтобы не мигало
  $('#zoomTip').textContent = it.v || !html.startsWith('<img') ? '' : 'колесо: приблизить';
  const dir = it.p.slice(0, -it.n.length - 1), arch = (S.settings.archive || '').replace(/[\\/]+$/, '');
  const ask = { none: 'Даты съёмки нет: показана дата файла', placed: 'Даты съёмки нет: показана дата файла', mismatch: 'Дата не совпадает с годом папки' }[it.q];
  $('#shotInfo').innerHTML = `<b title="${esc(it.n)}">${esc(it.n)}</b>
    <span>${esc(fmtDay(it))}</span><span>${it.w ? it.w + ' × ' + it.h + ', ' : ''}${esc(it.b)}</span>
    <span>${esc(normP(dir) === normP(arch) ? 'в корне архива' : dir.slice(arch.length + 1))}</span>
    ${it.c ? `<span>вместе с ним: ${esc(it.c)}</span>` : ''}${ask ? `<span class="ask">${ask}</span>` : ''}
    <span>${fmtN(shotAt + 1)} из ${fmtN(shotList.length)}</span>`;
  renderFilm();
  const next = shotList[shotAt + 1];
  if (next && !next.v && shown.includes(next.e.toLowerCase())) new Image().src = fileURL(next.p); // следующее готово заранее
}
function fmtDay(it) {
  if (!it.s) return 'без даты';
  return new Date(it.s * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).replace(' г. в ', ', ').replace(' г., ', ', ');
}
const pic = it => it.t ? `<img loading="lazy" src="${thumbURL(it.p)}" alt="" draggable="false">` : (it.v ? '🎬 ' : '') + esc(it.e.toUpperCase());
function renderFilm() {
  const n = Math.max(5, Math.floor(($('#film').clientWidth || 1200) / 132));
  const from = Math.max(0, Math.min(shotAt - 2, shotList.length - n));
  $('#film').innerHTML = shotList.slice(from, from + n).map((it, k) => `<div class="fr${from + k === shotAt ? ' on' : ''}" data-fi2="${from + k}" title="${esc(it.n)}">${pic(it)}</div>`).join('');
}
$('#film').onclick = e => { const f = e.target.closest('[data-fi2]'); if (f) shotGo(+f.dataset.fi2); };
$('#film').addEventListener('wheel', e => { e.preventDefault(); shotGo(shotAt + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
$('#shotPrev').onclick = () => shotGo(shotAt - 1);
$('#shotNext').onclick = () => shotGo(shotAt + 1);
$('#shotSkip').onclick = () => { if (!shotGo(shotAt + 1)) toast('Это последнее фото в списке.'); };
$('#shotTrash').onclick = () => trashSel(picked);
$('#shotOpen').onclick = () => { const it = shotItem(); if (it) safe(() => api('/api/open', { p: it.p, how: 'open' })); };
$('#shotEdit').onclick = () => { const it = shotItem(); if (it && !it.v) editShot(it.p); };
$('#shotFolder').onclick = () => { const it = shotItem(); if (it) safe(() => api('/api/open', { p: it.p, how: 'folder' })); };
$('#shotMedia').addEventListener('click', e => { if (e.target.dataset.shotopen !== undefined) $('#shotOpen').click(); });
addEventListener('resize', () => { if (inView() && viewAs() === 'one' && shotItem()) { zoomReset(); renderFilm(); } });

// приближение: колесо — к точке под курсором, потянуть — сдвинуть, двойной щелчок — настоящий размер и обратно
const zoom = { z: 1, x: 0, y: 0, drag: null };
const shotImg = () => $('#shotMedia img');
function zoomReset() { zoom.z = 1; zoom.x = zoom.y = 0; zoom.drag = null; zoomApply(); }
function zoomApply() {
  const img = shotImg(), st = $('#shotMedia');
  if (!img) return;
  const lim = (v, size) => Math.min(0, Math.max(size * (1 - zoom.z), v));
  zoom.x = lim(zoom.x, st.clientWidth); zoom.y = lim(zoom.y, st.clientHeight);
  img.style.transform = zoom.z > 1 ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})` : '';
  st.classList.toggle('zoomed', zoom.z > 1);
  if (zoom.z > 1) $('#zoomTip').textContent = `${Math.round(100 * zoom.z * fitScale(img))}% · двойной щелчок: целиком`;
  else if (shotItem()) $('#zoomTip').textContent = 'колесо: приблизить';
}
const fitScale = img => Math.min(1, img.clientWidth / (img.naturalWidth || 1), img.clientHeight / (img.naturalHeight || 1));
function zoomTo(z, e) {
  const img = shotImg(); if (!img) return;
  const r = $('#shotMedia').getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  z = Math.max(1, Math.min(Math.max(4, 3 / fitScale(img)), z));
  zoom.x = mx - (mx - zoom.x) * z / zoom.z; zoom.y = my - (my - zoom.y) * z / zoom.z; zoom.z = z;
  zoomApply();
}
$('#shotMedia').addEventListener('wheel', e => { if (!shotImg()) return; e.preventDefault(); zoomTo(zoom.z * (e.deltaY < 0 ? 1.25 : 0.8), e); }, { passive: false });
$('#shotMedia').addEventListener('dblclick', e => { const img = shotImg(); if (img) zoomTo(zoom.z > 1 ? 1 : Math.max(2, 1 / fitScale(img)), e); });
$('#shotMedia').addEventListener('pointerdown', e => { if (zoom.z > 1 && e.button === 0) { zoom.drag = [e.clientX - zoom.x, e.clientY - zoom.y]; e.target.setPointerCapture(e.pointerId); } });
$('#shotMedia').addEventListener('pointermove', e => { if (zoom.drag) { zoom.x = e.clientX - zoom.drag[0]; zoom.y = e.clientY - zoom.drag[1]; zoomApply(); } });
$('#shotMedia').addEventListener('pointerup', () => { zoom.drag = null; });

// ---------- плитка ----------
function showGrid(byMonth, total) {
  document.body.appendChild($('#toasts'));
  $('#shotMedia').innerHTML = shotHTML = '';
  const months = [...byMonth.keys()];
  if (!byMonth.has(curMonth)) curMonth = months[0];
  let html = '', lastY = '';
  for (const m of months) {
    const y = m.slice(0, 4), none = m === 'Без даты';
    if (none) html += '<div class="yr">Без даты</div>';
    else if (y !== lastY) { html += `<div class="yr">${y}</div>`; lastY = y; }
    html += `<div class="mo${m === curMonth ? ' active' : ''}" data-m="${m}"><span>${none ? 'все' : MONTHS[+m.slice(5)]}</span><span>${byMonth.get(m).length}</span></div>`;
  }
  $('#months').innerHTML = html;
  $$('#months .mo').forEach(el => el.onclick = () => { curMonth = el.dataset.m; viewSel.clear(); $$('#months .mo').forEach(x => x.classList.toggle('active', x === el)); showMonth(byMonth.get(curMonth)); });
  showMonth(byMonth.get(curMonth) || []);
  if (!months.length) $('#grid').innerHTML = `<div class="gridempty">${viewMode === 'left' && total ? 'Всё разобрано: каждое фото лежит в своём ящике. <button class="btn" data-vm="all">Показать весь архив</button>' : 'Здесь нет фото и видео.'}</div>`;
}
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
  events.forEach((ev, ei) => {
    if (monthItems.length > 1) {
      const h = document.createElement('div');
      h.className = 'evhead';
      const a = ev[ev.length - 1].it.s, b = ev[0].it.s;
      h.innerHTML = `<span>${a ? 'Событие: ' + fmtEv(a) + (b && b - a > 600 ? ' – ' + fmtEv(b) : '') : 'Без даты'}</span><span class="muted">${ev.length} шт.</span><button class="btn small" data-ev="${ei}" title="Выделить или снять все фото этого события">Выбрать событие</button>`;
      h.querySelector('button').onclick = () => { const all = ev.every(x => viewSel.has(x.it.p)); ev.forEach(x => all ? viewSel.delete(x.it.p) : viewSel.add(x.it.p)); markSel(); };
      g.appendChild(h);
    }
    for (const { it, i } of ev) {
      const d = document.createElement('div');
      d.className = 'tile' + (viewSel.has(it.p) ? ' sel' : '');
      d.dataset.i = i; d.draggable = true;
      d.innerHTML = `<div class="img">${pic(it)}${it.c ? `<span class="pairtag" title="Рядом лежит второй файл этого снимка. Он переезжает и удаляется вместе с фото">+ ${esc(it.c)}</span>` : ''}</div><div class="cap" title="${esc(it.f + ' / ' + it.n)}">${esc(it.d)}</div>`;
      d.onclick = e => {
        if (e.shiftKey && lastClick >= 0) { const [x, y] = [Math.min(lastClick, i), Math.max(lastClick, i)]; for (let k = x; k <= y; k++) viewSel.add(monthItems[k].p); }
        else if (e.ctrlKey || e.metaKey) { viewSel.has(it.p) ? viewSel.delete(it.p) : viewSel.add(it.p); }
        else { const only = viewSel.size === 1 && viewSel.has(it.p); viewSel.clear(); if (!only) viewSel.add(it.p); }
        lastClick = i; markSel();
      };
      d.ondblclick = () => openOne(it.p);
      d.ondragstart = e => { if (!viewSel.has(it.p)) { viewSel.clear(); viewSel.add(it.p); markSel(); } e.dataTransfer.setData('text/plain', 'photos'); };
      g.appendChild(d);
    }
  });
}
function markSel() { $$('#grid .tile').forEach(t => { const p = monthItems[+t.dataset.i].p; t.classList.toggle('sel', viewSel.has(p)); t.classList.toggle('best', seriesBest.has(p)); }); }
function setAs(as) { S.settings.viewAs = as; saveSettings(); applyView(); }
function shotToGrid() { const it = shotItem(); if (it) curMonth = it.m; setAs('grid'); }
function openOne(p) { shotPath = p; $('#viewMonth').value = ''; setAs('one'); }

// «Править»: снимок открывается в Просмотре фото. Вернулись сюда — подхватим копию с правками и всё, что там перенесли.
let edited = '';
async function editShot(p, find) {
  const r = await safe(() => api('/api/edit', { p, find: !!find }));
  if (!r || r.cancel) return;
  if (r.need) {
    const ok = await modal(`<h3>Где лежит Просмотр фото?</h3>
      <p>Запустите его один раз, и «Чистка PiCi» запомнит место. Или покажите файл <b>ProsmotrFoto.exe</b> сами.</p>`,
      [{ text: 'Отмена', value: false }, { text: 'Показать файл…', cls: 'primary', value: true }]);
    if (ok) editShot(p, true);
    return;
  }
  edited = p;
  toast('Открываю в Просмотре фото…');
}
addEventListener('focus', async () => {
  if (!edited || !viewAll) return;
  const r = await safe(() => api('/api/edit/done', { p: edited }));
  if (r && r.gone) loadView(true); // что-то перенесли или удалили: прочитать архив заново
  else if (r && r.added) { await loadView(); toast('Копия с правками появилась рядом со снимком.'); }
});

// ---------- действия ----------
const undoBtn = () => ({ text: 'Вернуть Ctrl+Z', title: 'Отменить последнее действие', fn: viewUndo });
// действия идут строго по одному: быстрые нажатия цифр не теряются и не попадают в одно и то же фото
let turn = Promise.resolve();
const inTurn = fn => { turn = turn.then(fn, fn); return turn; };
const sendToBox = (i, pick) => inTurn(() => boxOne(i, pick()));
const trashSel = pick => inTurn(() => trashNow(pick()));
async function boxOne(i, paths) {
  const b = boxSet().boxes[i];
  if (!b.dir) { newBox(i); return; }
  if (viewAs() === 'one' && !paths.length) return;
  if (!paths.length) { toast('Сначала выберите фото: щелчок, Ctrl+щелчок или Ctrl+A.'); return; }
  const r = await safe(() => api('/api/boxes/move', { paths, dir: b.dir }));
  if (!r) return;
  const k = normP(b.dir);
  if (r.moved) { boxCounts[k] = (boxCounts[k] || 0) + r.moved; boxDone[r.id] = [k, r.moved]; }
  const what = paths.length === 1 ? 'Фото' : `Фото: ${r.moved}`;
  if (!r.moved && !r.failed) toast(`Уже лежит в «${b.name}».`);
  else toast(r.failed ? `В «${b.name}»: ${r.moved}, не удалось: ${r.failed}. Подробности в «Истории».` : `${what} в «${b.name}»${mateText(r)}.`, !!r.failed, r.moved ? undoBtn() : null);
  const skip = viewMode === 'all' && viewAs() === 'one' && paths.length === 1 && shotPath === paths[0];
  const moved = viewAll.filter(it => r.where[it.p]);
  for (const it of moved) { const to = r.where[it.p]; if (it.p === shotPath && skip) shotPath = to; it.p = to; it.n = baseName(to); it.f = b.name; }
  markBoxed(moved);
  viewSel.clear();
  renderBoxes(); applyView();
  if (skip) shotGo(shotAt + 1); // в «Весь архив» фото остаётся в списке, поэтому дальше идём сами
  const el = $(`#boxbar .box[data-box="${i}"]`);
  if (el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 600); }
  refreshCounts();
}
async function trashNow(paths) {
  if (!paths.length) return;
  const r = await safe(() => api('/api/boxes/trash', { paths }));
  if (!r) return;
  toast(`В Корзину${paths.length > 1 ? ': ' + r.deleted : ''}${mateText(r)}${r.failed ? '. Не удалось: ' + r.failed : ''}.`, !!r.failed, r.deleted ? undoBtn() : null);
  viewSel.clear();
  if (r.failed) await loadView();
  else { const gone = new Set(paths); viewAll = viewAll.filter(it => !gone.has(it.p)); applyView(); }
  refreshCounts();
}
const viewUndo = () => inTurn(() => undoAct({}, async r => {
  if (curTab !== 'view') return;
  // показать возвращённое
  shotPath = r.paths[0] || shotPath;
  const at = viewAll && viewAll.find(it => r.paths.includes(it.p));
  if (at) curMonth = at.m;
  viewSel = new Set(r.paths); applyView();
  const el = $('#grid .tile.sel'); if (el) el.scrollIntoView({ block: 'nearest' });
}));

// ---------- мышь и клавиши ----------
$('#viewMode').onclick = e => { const b = e.target.closest('[data-vm]'); if (b) setMode(b.dataset.vm); };
$('#shotMedia').addEventListener('click', e => { if (e.target.dataset.vm) setMode(e.target.dataset.vm); });
$('#grid').addEventListener('click', e => { if (e.target.dataset.vm) setMode(e.target.dataset.vm); });
function setMode(m) { if (m === viewMode || !viewAll) return; viewMode = m; viewSel.clear(); applyView(); }
$('#viewAs').onclick = e => { const b = e.target.closest('[data-as]'); if (b && viewAll && b.dataset.as !== viewAs()) { if (b.dataset.as === 'grid') { const it = shotItem(); if (it) curMonth = it.m; } else { const p = [...viewSel][0] || (monthItems[0] || {}).p; if (p) shotPath = p; $('#viewMonth').value = ''; } setAs(b.dataset.as); } };
$('#viewFolder').onchange = $('#viewKind').onchange = () => { viewMode = ''; leftStart = 0; if (viewAll) applyView(); };
$('#viewMonth').onchange = () => { shotPath = ''; shotAt = 0; applyView(); };
$('#viewScan').onclick = () => loadView(true);

$('#boxbar').addEventListener('click', e => {
  if (e.target.id === 'boxSetup') { setupBoxes(); return; }
  const pg = e.target.closest('[data-bpage]'); if (pg) { setBoxPage(+pg.dataset.bpage); return; }
  const b = e.target.closest('.box[data-box]'); if (b && viewAll) sendToBox(+b.dataset.box, picked);
});
const picked = () => viewAs() === 'one' ? (shotItem() ? [shotItem().p] : []) : [...viewSel];

// перетаскивание: фото — на ящик, сам ящик — на другое место
let dragBox = -1, pageTimer = null;
const clearDrop = () => $$('#boxbar .box').forEach(x => x.classList.remove('drop', 'before', 'after'));
$('#boxbar').addEventListener('dragstart', e => {
  const b = e.target.closest('.box'); if (!b) return;
  dragBox = boxPage * 9 + +b.dataset.box; e.dataTransfer.setData('text/plain', 'box'); e.dataTransfer.effectAllowed = 'move'; b.classList.add('dragging');
});
document.addEventListener('dragend', () => { dragBox = -1; clearTimeout(pageTimer); pageTimer = null; clearDrop(); });
$('#boxbar').addEventListener('dragover', e => {
  const pg = e.target.closest('[data-bpage]');
  if (pg) { e.preventDefault(); if (!pageTimer) pageTimer = setTimeout(() => { pageTimer = null; setBoxPage(+pg.dataset.bpage, true); }, 500); return; }
  clearTimeout(pageTimer); pageTimer = null;
  const b = e.target.closest('.box'); clearDrop(); if (!b) return;
  e.preventDefault();
  if (dragBox < 0) { b.classList.add('drop'); return; }
  const r = b.getBoundingClientRect();
  b.classList.add(b.classList.contains('empty') || e.clientX < r.left + r.width / 2 ? 'before' : 'after');
});
$('#boxbar').addEventListener('dragleave', e => { if (!$('#boxbar').contains(e.relatedTarget)) { clearDrop(); clearTimeout(pageTimer); pageTimer = null; } });
$('#boxbar').addEventListener('drop', e => {
  const b = e.target.closest('.box'); if (!b) return;
  e.preventDefault();
  const after = b.classList.contains('after'), i = +b.dataset.box, from = dragBox;
  dragBox = -1; clearDrop();
  if (from < 0) { sendToBox(i, () => [...viewSel]); return; }
  moveBox(from, boxPage * 9 + i + (after ? 1 : 0));
});

function boxKey(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return -1;
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '');
  if (m) return +m[1] - 1;
  return /^[1-9]$/.test(e.key) ? +e.key - 1 : -1;
}
const typing = e => !$('#modal').classList.contains('hidden') || !$('#preview').classList.contains('hidden') || e.target.matches('input, select, textarea');
const isUndoKey = e => (e.ctrlKey || e.metaKey) && !e.shiftKey && (e.code === 'KeyZ' || e.key === 'z' || e.key === 'я');
document.addEventListener('keydown', e => {
  if (!inView() || typing(e)) return;
  const pk = /^(?:Digit|Numpad)([1-3])$/.exec(e.code || '');
  if (pk && (e.ctrlKey || e.altKey) && !e.shiftKey) { e.preventDefault(); setBoxPage(+pk[1] - 1); return; }
  if (isUndoKey(e)) { e.preventDefault(); viewUndo(); return; }
  const k = boxKey(e);
  if (k >= 0) { e.preventDefault(); if (!e.repeat) sendToBox(k, picked); return; } // зажатая цифра не должна унести всю папку
  if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) { // те же буквы, что в Просмотре фото
    if (e.code === 'KeyT') { e.preventDefault(); if (viewAs() === 'one') shotToGrid(); else if (viewSel.size) openOne([...viewSel][0]); else setAs('one'); return; }
    if (e.code === 'KeyE') {
      const it = viewItems.find(x => x.p === picked()[0]);
      e.preventDefault();
      if (it && !it.v && picked().length === 1) editShot(it.p);
      return;
    }
  }
  if (viewAs() === 'one') {
    const v = $('#shotMedia video');
    if (e.code === 'Digit0' || e.code === 'Numpad0' || e.key === ' ' && !v) { e.preventDefault(); $('#shotSkip').click(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); shotGo(shotAt + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'Backspace') { e.preventDefault(); shotGo(shotAt - 1); }
    else if (e.key === 'Home') { e.preventDefault(); shotGo(0); }
    else if (e.key === 'End') { e.preventDefault(); shotGo(shotList.length - 1); }
    else if (e.key === 'Delete') { e.preventDefault(); if (!e.repeat) $('#shotTrash').click(); }
    else if (e.key === 'Escape') { if (zoom.z > 1) zoomReset(); else shotToGrid(); }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') { e.preventDefault(); monthItems.forEach(it => viewSel.add(it.p)); markSel(); }
  if (e.key === 'Escape') { viewSel.clear(); markSel(); }
  if (e.key === 'Delete' && viewSel.size) { e.preventDefault(); trashSel(() => [...viewSel]); }
  if (e.key === 'Enter' && viewSel.size) { e.preventDefault(); openOne(monthItems.find(it => viewSel.has(it.p)).p); }
});

// серии похожих: лучший кадр — ★, остальные выделяются (Delete — в Корзину)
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
