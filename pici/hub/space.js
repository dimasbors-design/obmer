// ================= 9. Место на дисках =================
const agoText = sec => {
  if (!sec) return '';
  const day = d => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const n = day(new Date()) - day(new Date(sec * 1000));
  const w = (k, one, few, many) => k + ' ' + (k % 10 === 1 && k % 100 !== 11 ? one : k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 10 || k % 100 >= 20) ? few : many) + ' назад';
  if (n <= 0) return 'сегодня';
  if (n === 1) return 'вчера';
  if (n < 7) return w(n, 'день', 'дня', 'дней');
  if (n < 14) return 'неделю назад';
  if (n < 31) return w(Math.floor(n / 7), 'неделю', 'недели', 'недель');
  if (n < 61) return 'месяц назад';
  if (n < 365) return w(Math.floor(n / 30.5), 'месяц', 'месяца', 'месяцев');
  if (n < 730) return 'год назад';
  return w(Math.floor(n / 365), 'год', 'года', 'лет');
};
const sz = b => fmtSize(b).replace(/^(\d{3,})\.\d/, '$1').replace('.', ','); // «142 ГБ», «8,5 ГБ»
const num = n => String(n || 0).replace(/\B(?=(\d{3})+$)/g, ' ');

// Плитки карты: площадь равна размеру, форма как можно ближе к квадрату.
function squarify(items, w, h) {
  const out = []; let x = 0, y = 0, rest = items.slice(), total = rest.reduce((s, i) => s + i.size, 0);
  while (rest.length && w > 0 && h > 0) {
    const horiz = w >= h, side = horiz ? h : w, area = w * h; let row = [], best = Infinity;
    for (let n = 1; n <= rest.length; n++) {
      const r = rest.slice(0, n), s = r.reduce((q, i) => q + i.size, 0), th = s / total * area / side;
      const worst = Math.max(...r.map(i => { const l = i.size / s * side; return Math.max(l / th, th / l); }));
      if (worst > best) break;
      best = worst; row = r;
    }
    const s = row.reduce((q, i) => q + i.size, 0), th = s / total * area / side; let o = 0;
    for (const i of row) { const l = i.size / s * side; out.push(horiz ? { i, x, y: y + o, w: th, h: l } : { i, x: x + o, y, w: l, h: th }); o += l; }
    if (horiz) { x += th; w -= th; } else { y += th; h -= th; }
    total -= s; rest = rest.slice(row.length);
  }
  return out;
}

const Space = {
  st: null, root: '', open: new Set(), kids: {}, sel: new Map(), view: 'map', mapId: '0', map: null, files: null, types: null, stamp: 0, tried: {},
  CAT: { game: 'Игры', media: 'Фото и видео', app: 'Программы', down: 'Загрузки', other: 'Остальное', sys: 'Windows и служебное, не трогать' },
  LOCK: { win: 'Windows', app: 'программа', set: 'настройки', self: 'Чистка PiCi', root: 'общая', user: 'чужая' },
  async render() {
    $('#page').innerHTML = pageHead('Место на дисках') + '<div class="empty">Загружаю…</div>';
    this.sel.clear();
    clearInterval(show.poll);
    await this.tick();
    show.poll = setInterval(() => { if (current === 'space' && this.st && this.st.running) this.tick(); }, 700);
  },
  async tick() {
    this.st = await api('/api/space').catch(e => ({ disks: [], done: {}, err: e.message }));
    if (current !== 'space') return;
    const s = this.st;
    if (!s.disks.some(d => d.root === this.root)) this.root = s.disks.length ? s.disks[0].root : '';
    const d = s.done[this.root];
    if (d && d.stamp !== this.stamp) await this.load(d.stamp);
    else if (!d && !s.running && this.root && !this.tried[this.root]) { this.tried[this.root] = 1; await this.scan(); return; }
    this.draw();
  },
  q(path, body) { return api('/api/space/' + path, { root: this.root, ...body }); },
  async load(stamp) {
    this.stamp = stamp; this.kids = {}; this.open.clear(); this.sel.clear(); this.files = this.types = null; this.mapId = '0';
    await this.dir('0');
    // «Моя папка» и «Игры Steam» сразу раскрыты
    for (const r of this.kids['0'] || []) if (r.kids && /^(Моя папка|Игры Steam)/.test(r.name)) { this.open.add(r.id); await this.dir(r.id); }
    this.map = await this.q('map', { id: '0' }).catch(() => null);
    if (this.view !== 'map') await this.setView(this.view);
  },
  async dir(id) { if (!this.kids[id]) this.kids[id] = await this.q('dir', { id }).catch(() => []); },
  async scan() {
    if (await act('/api/space/scan', { root: this.root })) { this.stamp = 0; delete this.st.done[this.root]; this.st.running = this.root; this.st.files = 0; this.st.pct = 0; }
    this.draw();
  },
  async setView(v) {
    this.view = v;
    if (v === 'files' && !this.files) this.files = await this.q('files').catch(() => []);
    if (v === 'types' && !this.types) this.types = await this.q('types').catch(() => []);
  },
  async goMap(id) {
    const m = await this.q('map', { id }).catch(e => { toast(e.message); return null; });
    if (!m) return;
    this.map = m; this.mapId = id;
    for (const c of m.chain) { this.open.add(c.id); await this.dir(c.id); }
  },
  btn(r) {
    if (r.kind === 'hidden') return `<span class="note" title="Точки восстановления Windows, служебные файлы диска и папки, куда обычную программу не пускают">🔒 Windows</span>`;
    const b = r.id ? `<button class="ibtn" data-sp="show" data-id="${esc(r.id)}" title="Показать в папке">📁</button>` : '';
    return r.lock && r.lock !== 'app' && r.lock !== 'root' ? `<span class="note" title="${esc((this.st.why || {})[r.lock] || '')}">🔒 ${this.LOCK[r.lock]}</span>` : b;
  },
  dim(r) { return r.lock && r.lock !== 'app' && r.lock !== 'root' ? 'dim' : ''; },
  bar(r, top) { return `<div class="spbar"><i style="width:${Math.max(1, r.size * 100 / top)}%"></i><em>${sz(r.size)}</em></div>`; },
  rows(id, depth, top) {
    let h = '';
    for (const r of this.kids[id] || []) {
      const op = this.open.has(r.id), arr = r.kids && r.kind === 'dir' ? `<button class="sparr" data-sp="toggle" data-id="${esc(r.id)}" title="${op ? 'Свернуть' : 'Раскрыть'}">${op ? '▾' : '▸'}</button>` : '<span class="sparr"></span>';
      h += `<tr class="${this.sel.has(r.id) ? 'sel' : ''} ${this.dim(r)}" data-sprow="${esc(r.id || '')}"><td style="padding-left:${6 + depth * 22}px"><div class="spname" title="${esc(r.path || r.name)}">${arr}${r.kind === 'file' ? '📄 ' : ''}${op ? `<b>${esc(r.name)}</b>` : esc(r.name)}</div></td>
        <td>${this.bar(r, top)}</td><td class="r">${r.files ? num(r.files) : ''}</td><td class="nw">${agoText(r.mod)}</td><td class="nw">${this.btn(r)}</td></tr>`;
      if (op && r.kind === 'dir') h += this.rows(r.id, depth + 1, top);
    }
    return h;
  },
  mapHtml() {
    const m = this.map; if (!m) return '';
    const crumbs = m.chain.map((c, i) => i < m.chain.length - 1 ? `<button class="link" data-sp="map" data-id="${esc(c.id)}">${esc(c.name)}</button> › ` : `<b>${esc(c.name)}</b>`).join('');
    const cats = [...new Set(m.tiles.map(t => t.cat))];
    return `<div class="crumb">${crumbs}<span class="sp"></span><span class="note">Щелчок открывает папку внутри</span></div><div class="spmap" id="spmap"></div>
      <div class="spleg">${Object.keys(this.CAT).filter(c => cats.includes(c)).map(c => `<span><i class="c-${c}"></i>${this.CAT[c]}</span>`).join('')}</div>`;
  },
  tiles() {
    const el = $('#spmap'); if (!el || !this.map) return;
    const W = el.clientWidth, H = el.clientHeight;
    el.innerHTML = squarify(this.map.tiles, W, H).map(t => {
      const r = t.i, big = t.w >= 86 && t.h >= 44, mid = t.w >= 60 && t.h >= 24;
      return `<div class="c-${r.cat} ${this.sel.has(r.id) ? 'pick' : ''}" data-sptile="${esc(r.id || '')}" data-kind="${r.kind}" title="${esc(r.name)} · ${sz(r.size)}${r.path ? '\n' + esc(r.path) : ''}"
        style="left:${t.x / W * 100}%;top:${t.y}px;width:calc(${t.w / W * 100}% - 2px);height:${Math.max(1, t.h - 2)}px">${big ? `${esc(r.name)}<small>${sz(r.size)}</small>` : mid ? `<span class="s">${esc(r.name)}</span>` : ''}</div>`;
    }).join('');
  },
  filesHtml() {
    const f = this.files || [];
    if (!f.length) return '<p class="note">Файлов больше 50 МБ на этом диске нет.</p>';
    const top = f[0].size;
    return `<div class="spscroll"><table class="tbl spfiles"><tr><th></th><th>Файл</th><th style="width:26%">Размер</th><th>Менялся</th><th></th></tr>${f.map(r => `<tr class="${this.sel.has(r.id) ? 'sel' : ''} ${this.dim(r)}">
      <td>${r.lock ? '' : `<input type="checkbox" data-spck="${esc(r.id)}" ${this.sel.has(r.id) ? 'checked' : ''}>`}</td>
      <td><div class="spname" title="${esc(r.path)}"><b>${esc(r.name)}</b></div><div class="note spname" title="${esc(r.path)}">${esc(r.path.slice(0, -r.name.length - 1))}</div></td><td>${this.bar(r, top)}</td><td class="nw">${agoText(r.mod)}</td><td class="nw">${this.btn(r)}</td></tr>`).join('')}</table></div>`;
  },
  typesHtml() {
    const t = this.types || []; if (!t.length) return '';
    const top = t[0].size || 1;
    return `<table class="tbl"><tr><th>Что это</th><th style="width:42%">Сколько занимает</th><th class="r">Файлов</th><th>Чаще всего</th></tr>${t.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${this.bar(x, top)}</td><td class="r">${num(x.n)}</td><td class="mono">${esc((x.top || []).join('  '))}</td></tr>`).join('')}</table>`;
  },
  draw() {
    if (current !== 'space') return;
    const s = this.st, d = s.disks.find(x => x.root === this.root), done = s.done[this.root], busy = s.running === this.root;
    const keep = $('#splist') ? $('#splist').scrollTop : 0, keepF = $('.spscroll') ? $('.spscroll').scrollTop : 0;
    let h = `<div class="phead"><h1>Место на дисках</h1><span class="note">Что занимает место, картой и списком. Ничего не удаляется само.</span><span class="sp"></span>
      ${done && !s.running ? '<button class="btn" data-sp="scan">⟳ Посчитать заново</button>' : ''}</div>`;
    h += `<div class="disks">${s.disks.map(x => { const p = Math.round((x.total - x.free) * 100 / x.total);
      return `<button class="disk ${x.root === this.root ? 'on' : ''}" data-sp="disk" data-root="${esc(x.root)}"><b>${esc(x.root.slice(0, 2))} ${esc(x.label)}</b><span class="note">свободно ${sz(x.free)} из ${sz(x.total)}</span><span class="meter"><i class="${p >= 93 ? 'bad' : p >= 80 ? 'wait' : 'ok'}" style="width:${p}%"></i></span></button>`; }).join('')}</div>`;
    if (!d) { $('#page').innerHTML = h + '<div class="empty">Дисков не видно.</div>'; return; }
    if (busy) h += `<div class="sect"><div class="shead"><span class="spin">⚙</span><b>Считаю диск ${esc(this.root.slice(0, 2))}</b><span class="note" style="margin:0">файлов: ${num(s.files)}</span><span class="sp" style="flex:1"></span><button class="btn small" data-sp="stop">■ Остановить</button></div>
        <div class="meter big"><i class="ok" style="width:${s.pct || 1}%"></i></div><p class="note">Обычно это меньше минуты, большой диск с множеством файлов считается дольше. Программа только читает названия и размеры.</p></div>`;
    else if (!done) h += `<div class="sect">${s.err ? `<p class="tmsg bad">${esc(s.err)}</p>` : ''}<button class="btn or" data-sp="scan">Посчитать диск ${esc(this.root.slice(0, 2))}</button>${s.running ? ` <span class="note">Сейчас считается диск ${esc(s.running.slice(0, 2))}</span>` : ''}</div>`;
    else {
      const top = Math.max(1, ...(this.kids['0'] || []).map(r => r.size));
      const chip = (v, t) => `<button class="chip ${this.view === v ? 'on' : ''}" data-sp="view" data-v="${v}">${t}</button>`;
      h += `<div class="sptwo"><div class="sect"><div class="crumb"><span class="or">Диск ${esc(this.root.slice(0, 2))}</span> занято ${sz(d.total - d.free)} · файлов ${num(done.files)} · посчитано в ${esc(done.at)} за ${done.secs} сек.</div>
        <div class="spscroll" id="splist"><table class="tbl spdirs"><tr><th>Папка</th><th style="width:32%">Сколько занимает</th><th class="r">Файлов</th><th>Менялась</th><th></th></tr>${this.rows('0', 0, top)}</table></div></div>
        <div class="sect"><div class="chips">${chip('map', 'Карта')}${chip('files', 'Самые большие файлы')}${chip('types', 'По типам файлов')}</div>${this.view === 'map' ? this.mapHtml() : this.view === 'files' ? this.filesHtml() : this.typesHtml()}</div></div>`;
      const sel = [...this.sel.values()];
      if (sel.length) {
        const one = sel.length === 1 ? sel[0] : null, size = sel.reduce((a, r) => a + r.size, 0), n = sel.reduce((a, r) => a + (r.files || 0), 0);
        const lock = one && one.lock ? (s.why || {})[one.lock] : '';
        h += `<div class="spact"><b>Выбрано: ${one ? esc(one.name) : sel.length + ' шт.'}</b><span class="note spname">${one ? esc(one.path) + ' · ' : ''}${sz(size)} · файлов ${num(n)}</span>${lock ? `<span class="note">🔒 ${esc(lock)}</span>` : ''}<span class="sp"></span>
          ${one && one.lock === 'app' ? '<button class="btn" data-tab="progs">Открыть «Программы»</button>' : ''}${one && /^(win|set)$/.test(one.lock || '') ? '<button class="btn" data-tab="master">Открыть Мастерскую</button>' : ''}
          ${one ? `<button class="btn" data-sp="show" data-id="${esc(one.id)}">📁 Показать в папке</button>` : '<button class="btn" data-sp="clear">Снять отметки</button>'}${lock ? '' : '<button class="btn red" data-sp="trash">🗑 В Корзину</button>'}</div>`;
      }
    }
    $('#page').innerHTML = h;
    if ($('#splist')) $('#splist').scrollTop = keep;
    if (this.view === 'files' && document.querySelectorAll('.spscroll')[1]) document.querySelectorAll('.spscroll')[1].scrollTop = this.keepF || 0;
    this.tiles();
  },
  find(id) {
    for (const k in this.kids) for (const r of this.kids[k]) if (r.id === id) return r;
    for (const r of (this.map ? this.map.tiles : [])) if (r.id === id) return r;
    return (this.files || []).find(r => r.id === id);
  },
  async ask() {
    const ids = [...this.sel.keys()];
    let c; try { c = await this.q('check', { ids }); } catch (e) { toast(e.message); return; }
    document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="spask"><div class="mbox"><h3>Убрать в Корзину?</h3>
      <p><b>${c.names.slice(0, 5).map(esc).join(', ')}${c.names.length > 5 ? '…' : ''}</b><br>${sz(c.size)} · файлов ${num(c.files)}</p>
      ${c.inner ? '<p class="note">Сама папка останется, в Корзину уйдёт всё, что внутри.</p>' : ''}
      ${c.push ? '<p class="tmsg bad">Корзина почти полна: чтобы вместить это, Windows удалит из неё самое старое.</p>' : ''}
      <p class="note">Вернуть можно из Корзины. Место на диске освободится, когда вы её очистите.</p>
      <div class="mbtns"><button class="btn red" data-sp="trashyes">🗑 В Корзину</button><button class="btn" data-sp="trashno">Не надо</button></div></div></div>`);
  },
  async trash() {
    const b = $('#spask [data-sp=trashyes]'); if (b) { b.disabled = true; b.textContent = 'Убираю…'; }
    try {
      const r = await this.q('trash', { ids: [...this.sel.keys()] });
      toast(r.fail || `В Корзине: ${sz(r.size)}. Место освободится, когда вы её очистите.`);
    } catch (e) { toast(e.message); }
    if ($('#spask')) $('#spask').remove();
    this.sel.clear();
    const open = [...this.open]; this.kids = {}; this.files = this.types = null;
    await this.dir('0'); for (const id of open) await this.dir(id);
    const m = await this.q('map', { id: this.mapId }).catch(() => null);
    if (m) this.map = m; else await this.goMap('0');
    await this.setView(this.view);
    this.st = await api('/api/space').catch(() => this.st);
    this.draw();
  },
};
window.addEventListener('resize', () => { if (current === 'space') Space.tiles(); });
document.addEventListener('change', e => {
  const c = e.target.closest('[data-spck]'); if (!c || current !== 'space') return;
  const r = Space.find(c.dataset.spck); if (!r) return;
  for (const [k, v] of Space.sel) if (v.kind !== 'file' || v.lock) Space.sel.delete(k);
  if (c.checked) Space.sel.set(r.id, r); else Space.sel.delete(r.id);
  Space.keepF = $('.sptwo .sect:last-child .spscroll').scrollTop; Space.draw();
});
document.addEventListener('click', async e => {
  if (current !== 'space') return;
  const b = e.target.closest('[data-sp]');
  if (b) {
    const id = b.dataset.id;
    switch (b.dataset.sp) {
      case 'disk': Space.root = b.dataset.root; Space.stamp = 0; await Space.tick(); return;
      case 'scan': await Space.scan(); return;
      case 'stop': await act('/api/space/stop', {}); await Space.tick(); return;
      case 'view': await Space.setView(b.dataset.v); Space.keepF = 0; break;
      case 'toggle': if (Space.open.has(id)) Space.open.delete(id); else { Space.open.add(id); await Space.dir(id); } break;
      case 'map': await Space.goMap(id); break;
      case 'show': Space.q('show', { id }).catch(x => toast(x.message)); return;
      case 'clear': Space.sel.clear(); break;
      case 'trash': Space.ask(); return;
      case 'trashyes': Space.trash(); return;
      case 'trashno': $('#spask').remove(); return;
    }
    Space.draw(); return;
  }
  const t = e.target.closest('[data-sptile]');
  if (t) {
    const r = Space.find(t.dataset.sptile); if (!r || !r.id) return;
    if (r.kind === 'dir' && r.kids && r.id !== Space.mapId) await Space.goMap(r.id);
    Space.sel.clear(); Space.sel.set(r.id, r); Space.draw();
    const row = document.querySelector('#splist tr.sel'); if (row) row.scrollIntoView({ block: 'nearest' });
    return;
  }
  const tr = e.target.closest('[data-sprow]');
  if (tr && tr.dataset.sprow) {
    const r = Space.find(tr.dataset.sprow), had = Space.sel.has(r.id) && Space.sel.size === 1;
    Space.sel.clear(); if (!had) Space.sel.set(r.id, r);
    Space.draw();
  }
});
