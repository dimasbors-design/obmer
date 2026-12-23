// ================= 10. Удаление программ =================
const Progs = {
  st: null, sel: new Set(), view: 'all', find: '', sort: 'size', left: {},
  LOCK: { need: 'нужна другим', drv: 'драйвер', win: 'часть Windows', off: 'диск не подключён', none: 'своего удаления нет', self: 'эта программа' },
  VIEW: { all: ['Все', () => true], big: ['Большие', p => p.size >= 1 << 29], game: ['Игры', p => p.kind === 'game'], store: ['Из магазина Windows', p => p.kind === 'store'], broken: ['Битые записи', p => p.kind === 'broken'] },
  async render() {
    $('#page').innerHTML = `<div class="phead"><h1>Удаление программ</h1><span class="note">Удаляет программы их собственным удалением, потом находит остатки.</span><span class="sp"></span><button class="btn" data-pg="refresh">⟳ Обновить список</button></div>
      <div class="sptwo pgtwo"><div class="sect pgleft"><div class="shead"><div class="chips" id="pgchips"></div><span class="sp" style="flex:1"></span><input class="search" id="pgfind" placeholder="🔍 Найти программу" value="${esc(this.find)}"></div><div class="spscroll" id="pgtbl"></div></div>
      <div id="pgside"></div></div><div id="pgjour"></div>`;
    clearInterval(show.poll);
    await this.tick();
    show.poll = setInterval(() => { const s = this.st; if (current === 'progs' && s && (s.running || s.sizing || s.fixBusy || s.picks.length || s.looking)) this.tick(); }, 1200);
  },
  async tick() {
    this.st = await api('/api/progs').catch(e => ({ err: e.message, list: [], left: [], picks: [], journal: [] }));
    if (current !== 'progs' || !$('#pgtbl')) return;
    const have = new Set(this.st.list.filter(p => !p.lock).map(p => p.key));
    for (const k of this.sel) if (!have.has(k) && !this.st.running) this.sel.delete(k);
    this.draw();
  },
  busy() { const s = this.st; return s.fixBusy || s.picks.length > 0 || s.looking; },
  kind(p) {
    if (p.lock) return `<span class="note" title="${esc((this.st.why || {})[p.lock] || '')}">🔒 ${this.LOCK[p.lock] || ''}</span>`;
    if (p.kind === 'broken') return '<span class="tag old" title="Самой программы уже нет, осталась только запись о ней в Windows.">битая запись</span>';
    if (p.kind === 'store') return '<span class="tag old">магазин</span>';
    if (p.kind === 'game') return `<span class="tag old">${/Steam App \d+$/.test(p.key) ? 'игра Steam' : 'игра'}</span>`;
    if (!p.pub) return '<span class="tag red" title="В Windows не записано, кто сделал эту программу. Это не значит, что она опасна, но вспомните, ставили ли вы её.">неизвестно чья</span>';
    return '<span class="tag old">программа</span>';
  },
  icon(p) { return p.lock === 'need' ? '🧩' : p.lock === 'drv' ? '🎛️' : p.lock === 'win' ? '🪟' : { game: '🎮', store: '🛒', broken: '👻' }[p.kind] || (p.pub ? '📦' : '❔'); },
  rows() {
    const f = this.find.trim().toLowerCase(), by = { name: (a, b) => a.name.localeCompare(b.name, 'ru'), date: (a, b) => (b.date || '').localeCompare(a.date || ''), size: (a, b) => b.size - a.size }[this.sort];
    return this.st.list.filter(p => this.VIEW[this.view][1](p) && (!f || (p.name + ' ' + p.pub).toLowerCase().includes(f))).sort((a, b) => !!a.lock - !!b.lock || by(a, b));
  },
  draw() {
    const s = this.st, l = s.list, busy = this.busy();
    $('#pgchips').innerHTML = Object.keys(this.VIEW).map(v => { const n = l.filter(this.VIEW[v][1]).length; return n || v === 'all' || v === this.view ? `<button class="chip ${this.view === v ? 'on' : ''}" data-pg="view" data-v="${v}">${this.VIEW[v][0]} ${n}</button>` : ''; }).join('');
    const rows = this.rows(), th = (k, t, c) => `<th class="${c || ''}"><button class="pgsort" data-pg="sort" data-v="${k}" title="Расставить по этому столбцу">${t}${this.sort === k ? ' ▾' : ''}</button></th>`;
    $('#pgtbl').innerHTML = (s.err ? `<p class="tmsg bad">${esc(s.err)}</p>` : '') + (!l.length ? (s.running ? '<div class="empty"><span class="spin big">⚙</span><p>Читаю список программ…</p></div>' : '<div class="empty">Программ не найдено.</div>')
      : `<table class="tbl pgtbl"><tr><th></th><th></th>${th('name', 'Программа')}${th('date', 'Установлена')}${th('size', 'Размер', 'r')}<th>Что это</th></tr>${rows.map(p => `<tr class="${this.sel.has(p.key) ? 'sel' : ''} ${p.lock ? 'dim' : ''}" ${p.lock || busy ? '' : `data-pgrow="${esc(p.key)}"`}>
        <td>${p.lock || busy ? '' : `<input type="checkbox" ${this.sel.has(p.key) ? 'checked' : ''} aria-label="${esc(p.name)}">`}</td><td class="pgi">${this.icon(p)}</td>
        <td><div class="spname" title="${esc(p.name)}${p.ver ? ' · ' + esc(p.ver) : ''}${p.dir ? '\n' + esc(p.dir) : ''}"><b>${esc(p.name)}</b></div><div class="note spname">${p.kind === 'broken' ? 'файлов уже нет' : esc(p.pub || 'издатель не указан')}</div></td>
        <td class="nw">${p.date ? esc(p.date.split('-').reverse().join('.')) : '—'}</td><td class="r">${p.size ? sz(p.size) : p.kind !== 'broken' && s.sizing ? 'считаю…' : '—'}</td><td class="nw">${this.kind(p)}</td></tr>`).join('')}</table>${rows.length ? '' : '<p class="note">Ничего не нашлось.</p>'}`);
    $('#pgside').innerHTML = this.side() + this.leftHtml();
    $('#pgjour').innerHTML = workJournal(s, 'Что уже удаляли');
  },
  side() {
    const s = this.st;
    if (s.picks.length) {
      const at = s.picks.findIndex(p => p.key === s.nowKey);
      return `<div class="sect"><h3><span class="spin">⚙</span> ${s.looking ? 'Ищу остатки' : at >= 0 ? `Удаляю: ${at + 1} из ${s.picks.length}` : 'Начинаю'}</h3>
        ${s.looking ? '<p class="note">Проверяю папки, ярлыки, автозапуск и реестр.</p>' : `<p class="note">${esc(at < 0 && s.now ? s.now + '.' : at < 0 ? 'Если Windows спрашивает разрешение, нажмите «Да».' : 'Если открылось окно удаления, ответьте в нём. Оно может спрятаться под другими окнами.')}</p>`}
        <table class="tbl">${s.picks.map((p, i) => `<tr><td><b>${esc(p.name)}</b></td><td class="nw r">${s.looking || (at >= 0 && i < at) ? lamp('ok', 'закончено') : i === at ? lamp('wait', 'удаляется') : lamp('offline', 'ждёт')}</td></tr>`).join('')}</table>
        ${s.looking ? '' : `<div class="row" style="margin-top:12px">${at >= 0 ? '<button class="btn" data-pg="skip" title="Если программа уже удалилась, а окно не закрывается само">Не ждать, дальше</button>' : ''}${s.picks.length > 1 ? (s.stop ? '<span class="note">Остановлюсь после этой программы.</span>' : '<button class="btn" data-pg="stop">■ Остановить после этой</button>') : ''}</div>`}</div>`;
    }
    const sel = s.list.filter(p => this.sel.has(p.key)), n = sel.length, sum = sel.reduce((a, p) => a + p.size, 0);
    const word = n % 10 === 1 && n % 100 !== 11 ? 'программа' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'программы' : 'программ';
    return `<div class="sect">${n ? `<h3>Отмечено: ${n} ${word}${sum ? ', ' + sz(sum) : ''}</h3>` : '<h3>Отметьте программы, которые больше не нужны</h3>'}
      <ol class="pgsteps"><li>Создать точку восстановления</li><li>Удалить их по очереди, каждую её собственным удалением</li><li>Найти остатки и показать их вам</li></ol>
      ${s.fixMsg ? `<p class="note">${esc(s.fixMsg)}</p>` : ''}${s.fixBusy ? '<p class="note">Сейчас выполняется другое действие. Подождите, пока оно закончится.</p>' : ''}
      <div class="row"><button class="btn or big" data-pg="ask" ${n && !s.fixBusy ? '' : 'disabled'}>Удалить отмеченные${n ? ` (${n})` : ''}</button>${n ? '<button class="btn big" data-pg="none">Снять отметки</button>' : ''}</div></div>`;
  },
  leftHtml() {
    const s = this.st, l = s.left[0]; if (!l) return '';
    const on = this.left[l.id] = this.left[l.id] || new Set(l.items.map((x, i) => x.sure ? i : -1).filter(i => i >= 0));
    return `<div class="sect"><h3>Прошлое удаление, «${esc(l.name)}»: нашлось остатков: ${l.items.length}</h3><p class="note">Отложатся в карантин. Вернуть можно кнопкой в журнале ниже.</p>
      <table class="tbl pgleftt"><tr><th></th><th>Что нашлось</th><th>Насколько точно</th></tr>${l.items.map((x, i) => `<tr><td>${this.busy() ? '' : `<input type="checkbox" data-pgleft="${i}" ${on.has(i) ? 'checked' : ''} aria-label="${esc(x.what)}">`}</td>
        <td>${x.kind === 'dir' ? `<button class="link" data-pg="show" data-i="${i}" title="Показать в папке">${esc(x.what)}</button>` : esc(x.what)}${x.size ? ` <span class="note">${sz(x.size)}</span>` : ''}<div class="note spname" title="${esc(x.path)}">${esc(x.path)}</div>${x.note ? `<div class="note">${esc(x.note)}</div>` : ''}</td><td class="nw">${lamp(x.sure ? 'ok' : 'wait', x.sure ? 'точно её' : 'проверьте сами')}</td></tr>`).join('')}</table>
      <div class="row" style="margin-top:12px"><button class="btn or" data-pg="clean" ${on.size && !this.busy() ? '' : 'disabled'}>Убрать отмеченные остатки (${on.size})</button><button class="btn" data-pg="keep" ${this.busy() ? 'disabled' : ''}>Оставить как есть</button></div>
      ${s.left.length > 1 ? `<p class="note">Потом покажу остатки остальных программ: ${s.left.length - 1}.</p>` : ''}</div>`;
  },
  ask() {
    const sel = this.st.list.filter(p => this.sel.has(p.key)); if (!sel.length) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="pgask"><div class="mbox"><h3>Удалить программы: ${sel.length}?</h3>
      <p>${sel.slice(0, 8).map(p => `<b>${esc(p.name)}</b>`).join('<br>')}${sel.length > 8 ? '<br>…' : ''}</p>
      ${sel.some(p => p.kind === 'game') ? '<p class="note">Сохранения игр обычно остаются на диске или в Steam, но если они дороги, сначала сделайте копию.</p>' : ''}
      <p class="note">Закройте эти программы, если они открыты. Удалённую программу кнопкой не вернуть, её придётся поставить заново.</p>
      <div class="mbtns"><button class="btn red" data-pg="yes">Удалить</button><button class="btn" data-pg="no">Не надо</button></div></div></div>`);
  },
};
document.addEventListener('input', e => { if (e.target.id === 'pgfind') { Progs.find = e.target.value; Progs.draw(); } });
document.addEventListener('change', e => {
  const c = e.target.closest('[data-pgleft]'); if (!c || current !== 'progs') return;
  const on = Progs.left[Progs.st.left[0].id], i = +c.dataset.pgleft;
  if (c.checked) on.add(i); else on.delete(i);
  Progs.draw();
});
document.addEventListener('click', async e => {
  if (current !== 'progs') return;
  const b = e.target.closest('[data-pg]'), l = Progs.st && Progs.st.left[0];
  if (b) {
    switch (b.dataset.pg) {
      case 'refresh': await act('/api/progs/refresh', {}); setTimeout(() => Progs.tick(), 200); return;
      case 'view': Progs.view = b.dataset.v; $('#pgtbl').scrollTop = 0; break;
      case 'sort': Progs.sort = b.dataset.v; break;
      case 'none': Progs.sel.clear(); break;
      case 'ask': Progs.ask(); return;
      case 'no': $('#pgask').remove(); return;
      case 'yes': $('#pgask').remove(); if (await act('/api/progs/remove', { keys: [...Progs.sel] }, 'Windows спросит разрешение — нажмите «Да».')) Progs.sel.clear(); await Progs.tick(); return;
      case 'skip': await act('/api/progs/flag', { what: 'skip' }); return;
      case 'stop': await act('/api/progs/flag', { what: 'stop' }); await Progs.tick(); return;
      case 'show': await act('/api/progs/show', { id: l.id, item: +b.dataset.i }); return;
      case 'clean': await act('/api/progs/clean', { id: l.id, items: [...Progs.left[l.id]] }, 'Windows спросит разрешение — нажмите «Да».'); await Progs.tick(); return;
      case 'keep': await act('/api/progs/clean', { id: l.id, drop: true }); await Progs.tick(); return;
    }
    Progs.draw(); return;
  }
  const r = e.target.closest('[data-pgrow]');
  if (r) { const k = r.dataset.pgrow; if (Progs.sel.has(k)) Progs.sel.delete(k); else Progs.sel.add(k); Progs.draw(); }
});
