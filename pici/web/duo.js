'use strict';
// Картинки: миниатюры, крупный вид с приближением и два кадра рядом.

// ---------- чего показать не вышло, подписываем форматом ----------
const picHTML = (p, ext, video) => `<img loading="lazy" src="${thumbURL(p)}" alt="" draggable="false" data-ext="${esc(ext.toUpperCase())}" onerror="noPic(this)">${video ? '<span class="vmark">▶</span>' : ''}`;
function noPic(img) { img.replaceWith(document.createTextNode(img.dataset.ext)); }

const shown = ['jpg', 'jpeg', 'jpe', 'png', 'gif', 'webp', 'bmp']; // это браузер открывает сам, для остального есть уменьшенная картинка
const bigURL = (p, ext) => shown.includes(ext.toLowerCase()) ? fileURL(p) : thumbURL(p) + '&big=1';
const bigHTML = (p, ext) => `<img src="${bigURL(p, ext)}" alt="" draggable="false" data-ext="${esc(ext.toUpperCase())}" onerror="noBig(this)">`;
function noBig(img) {
  const d = document.createElement('div');
  d.className = 'shotempty';
  d.innerHTML = `${esc(img.dataset.ext)}: здесь этот снимок не показывается.<br>Нажмите «Открыть».`;
  img.replaceWith(d);
}

// ---------- приближение ----------
// Колесо: к точке под курсором, потянуть: сдвинуть, двойной щелчок: настоящий размер и обратно.
// Мест может быть несколько: тогда они приближаются и двигаются вместе.
function zoomer(panes, changed) {
  const zm = { z: 1, apply, reset() { zm.z = 1; x = y = 0; drag = null; apply(); }, scale: () => scaleOf(imgs()[0]) };
  let x = 0, y = 0, drag = null;
  const imgs = () => panes.map(p => $('img', p)).filter(Boolean);
  function scaleOf(img) { // во сколько раз снимок уменьшен, чтобы поместиться целиком
    if (!img || !img.naturalWidth) return 1;
    const fit = Math.min(img.clientWidth / img.naturalWidth, img.clientHeight / img.naturalHeight);
    return getComputedStyle(img).objectFit === 'contain' ? fit : Math.min(1, fit);
  }
  function apply() {
    const lim = (v, size) => Math.min(0, Math.max(size * (1 - zm.z), v));
    x = lim(x, panes[0].clientWidth); y = lim(y, panes[0].clientHeight);
    for (const img of imgs()) img.style.transform = zm.z > 1 ? `translate(${x}px, ${y}px) scale(${zm.z})` : '';
    for (const p of panes) p.classList.toggle('zoomed', zm.z > 1);
    if (changed) changed(zm);
  }
  function to(z, pane, e) {
    const r = pane.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    z = Math.max(1, Math.min(Math.max(4, ...imgs().map(i => 3 / scaleOf(i))), z));
    x = mx - (mx - x) * z / zm.z; y = my - (my - y) * z / zm.z; zm.z = z;
    apply();
  }
  for (const p of panes) {
    p.addEventListener('wheel', e => { if (!$('img', p)) return; e.preventDefault(); to(zm.z * (e.deltaY < 0 ? 1.25 : 0.8), p, e); }, { passive: false });
    p.addEventListener('dblclick', e => { if ($('img', p)) to(zm.z > 1 ? 1 : Math.max(2, ...imgs().map(i => 1 / scaleOf(i))), p, e); });
    p.addEventListener('pointerdown', e => { if (zm.z > 1 && e.button === 0) { drag = [e.clientX - x, e.clientY - y]; e.target.setPointerCapture(e.pointerId); } });
    p.addEventListener('pointermove', e => { if (drag) { x = e.clientX - drag[0]; y = e.clientY - drag[1]; apply(); } });
    p.addEventListener('pointerup', () => { drag = null; });
  }
  return zm;
}
const pvZoom = zoomer([$('#pvMedia')]);

// ---------- два кадра рядом ----------
// groups: [{ items, open }], у кадра: p, n, e, info, mark (подпись «лучшее»). isDel и setDel говорят, что с ним решили.
const duo = { groups: [], g: 0, a: 0, b: 1 };
const duoZoom = zoomer($$('#duo .duoPane'), zm => { $('#duoTip').textContent = zm.z > 1 ? `приближено в ${zm.z.toFixed(1).replace('.', ',')} раза` : 'колесо: приблизить оба кадра'; });

function openDuo(groups, g, opt) {
  Object.assign(duo, { groups, isDel: opt.isDel, setDel: opt.setDel, more: opt.more || null, total: opt.total || (() => groups.length), title: opt.title });
  $('#toasts').innerHTML = ''; // сообщения не должны закрывать кнопку под правым кадром
  $('#duo').classList.remove('hidden');
  duoGroup(g);
}
async function duoGroup(g) {
  if (g >= duo.groups.length && duo.more && g < duo.total()) await duo.more();
  if (g < 0 || g >= duo.groups.length) return;
  const items = duo.groups[g].items;
  duo.g = g;
  duo.a = Math.max(0, items.findIndex(it => it.mark));
  duo.b = duo.a ? 0 : 1;
  duoZoom.reset(); duoShow();
}
function duoShow() {
  const items = duo.groups[duo.g].items;
  $('#duoTitle').textContent = `${duo.title} ${fmtN(duo.g + 1)} из ${fmtN(duo.total())}`;
  $('#duoPrevG').disabled = !duo.g; $('#duoNextG').disabled = duo.g + 1 >= duo.total();
  $$('#duo .duoSide').forEach((side, k) => {
    const it = items[k ? duo.b : duo.a], del = duo.isDel(it), pane = $('.duoPane', side);
    if (pane.dataset.p !== it.p) { pane.dataset.p = it.p; pane.innerHTML = bigHTML(it.p, it.e); }
    side.classList.toggle('del', del);
    $('.duoName', side).innerHTML = `<b>${esc(it.n)}</b>${it.mark ? `<span class="badge best">${esc(it.mark)}</span>` : ''}<br><span>${esc(it.info)}</span>`;
    const b = $('.duoDel', side);
    b.className = 'btn duoDel ' + (del ? 'del' : 'keep');
    b.textContent = del ? 'Лишний' : 'Остаётся';
    b.title = del ? 'Отмечен как лишний. Щёлкните, чтобы оставить' : 'Остаётся. Щёлкните, чтобы отметить как лишний';
  });
  duoZoom.apply(); // новый кадр показываем с тем же приближением
  $('#duoFilm').innerHTML = items.length > 2 ? items.map((it, i) => `<div class="fr${i === duo.b ? ' on' : i === duo.a ? ' on left' : ''}${duo.isDel(it) ? ' del' : ''}" data-i="${i}" title="${esc(it.n)}">${picHTML(it.p, it.e)}</div>`).join('') : '';
  $('#duoFilm').classList.toggle('hidden', items.length < 3);
}
function duoStep(d) { // правый кадр меняется, левый стоит
  const n = duo.groups[duo.g].items.length;
  let i = duo.b;
  do i = (i + d + n) % n; while (i === duo.a);
  if (i !== duo.b) { duo.b = i; duoShow(); }
}
async function duoToggle(k) {
  const grp = duo.groups[duo.g], it = grp.items[k ? duo.b : duo.a];
  await duo.setDel(grp, it, !duo.isDel(it));
  duoShow();
}
function duoClose() { $('#duo').classList.add('hidden'); $$('#duo .duoPane').forEach(p => { p.innerHTML = ''; p.dataset.p = ''; }); duoZoom.reset(); }
$$('#duo .duoDel').forEach((b, k) => { b.onclick = () => duoToggle(k); });
$('#duoSwap').onclick = () => { [duo.a, duo.b] = [duo.b, duo.a]; duoShow(); };
$('#duoPrevG').onclick = () => duoGroup(duo.g - 1);
$('#duoNextG').onclick = () => duoGroup(duo.g + 1);
$('#duoClose').onclick = duoClose;
$('#duoFilm').onclick = e => { const f = e.target.closest('[data-i]'); if (f && +f.dataset.i !== duo.a) { duo.b = +f.dataset.i; duoShow(); } };
document.addEventListener('keydown', e => {
  if ($('#duo').classList.contains('hidden')) return;
  const act = { Escape: () => duoZoom.z > 1 ? duoZoom.reset() : duoClose(), ArrowLeft: () => duoStep(-1), ArrowRight: () => duoStep(1), Delete: () => duoToggle(1), ' ': () => duoToggle(1),
    PageDown: () => duoGroup(duo.g + 1), PageUp: () => duoGroup(duo.g - 1) }[e.key];
  if (act) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) act(); }
}, true);
