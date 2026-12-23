const TOKEN = location.hash.slice(1);
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, body) {
  const opt = { headers: { 'X-Token': TOKEN } };
  if (body !== undefined) { opt.method = 'POST'; opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const r = await fetch(path, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('ошибка ' + r.status));
  return j;
}
function toast(t) { if (!t) return; const e = $('#toast'); e.textContent = t; e.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.add('hidden'), 7000); }

// Порядок вкладок — просто порядок в этом списке.
const TABS = [
  { id: 'net', short: 'Интернет', name: 'Интернет и браузер', ico: '🌐', ver: 'net',
    desc: ['Кто подключён к вашему Wi-Fi', 'Скорость интернета, проверка роутера', 'Сохранение вкладок и паролей браузера'],
    plan: ['Сеть: кто подключён к вашему Wi-Fi', 'Скорость интернета и проверка роутера', 'Сохранение открытых вкладок браузера', 'Сохранение паролей браузера в надёжное место'] },
  { id: 'master', short: 'Мастерская', name: 'Мастерская очистки', ico: '<img src="master.png" class="mico" alt="">', ver: 'master',
    desc: ['Мастер по шагам чистит Windows', 'Мусор, кэши, обновления, корзина', 'Ремонт системных ошибок'] },
  { id: 'opt', short: 'Оптимизатор', name: 'Оптимизатор', ico: '⚙️', ver: 'opt',
    desc: ['Ускорение игр и настройки Windows', 'Автозагрузка: что отключить', 'Что занимает место на дисках'] },
  { id: 'files', short: 'Мои файлы', name: 'Мои файлы', ico: '🗂️', ver: 'files',
    desc: ['Копии важных файлов в разные места', 'Документы, таблицы, архивы — любые', 'Копии обновляются сами при изменении'] },
  { id: 'foto', short: 'Фото', name: 'Фото-укладчик', ico: '📷', ver: 'foto',
    desc: ['Порядок в фотоархиве', 'Дубликаты, раскладка по датам', 'Пополнение и сверка архивов'] },
  { id: 'health', short: 'Здоровье', name: 'Здоровье и драйверы', ico: '🌡️', ver: 'health',
    desc: ['Температура, состояние дисков', 'Устаревшие драйверы', 'Копия драйверов'],
    plan: ['Температура процессора и видеокарты', 'Состояние дисков: сколько осталось жить SSD и HDD', 'Какие драйверы устарели и где взять свежие', 'Копия всех драйверов перед переустановкой Windows'] },
  { id: 'move', short: 'Переезд', name: 'Переезд и установка', ico: '📦', ver: 'move',
    desc: ['Перенос на новый ПК', 'Переустановка Windows без потерь', 'Установка программ одной кнопкой'],
    plan: ['Собрать всё нужное перед заменой ПК или переустановкой', 'Разложить программы, настройки и файлы на новом месте', 'Поставить или обновить нужные программы одной кнопкой'] },
  { id: 'sec', short: 'Безопасность', name: 'Безопасность', ico: '🛡️', ver: 'sec',
    desc: ['Осмотр: автозапуск, процессы, сеть, настройки', 'Проверка Защитником Windows по кнопке', 'Объяснения и исправление с отменой'] },
  { id: 'space', short: 'Место', name: 'Место на дисках', ico: '🗺️', ver: 'space',
    desc: ['Что занимает место: список и карта', 'Самые большие файлы', 'Лишнее — в Корзину'] },
  { id: 'progs', short: 'Программы', name: 'Удаление программ', ico: '🧺', ver: 'progs',
    desc: ['Удалить сразу несколько программ', 'Поиск остатков после удаления', 'Остатки — в карантин, можно вернуть'] },
  { id: 'help', short: 'Справка', name: 'Справка', ico: '📖', aside: true, // не плитка и не номер: кнопка «?» справа в строке вкладок
    desc: ['Что умеет каждая вкладка', 'Советы и рекомендации', 'Частые вопросы'] },
];
let INFO = {};
let current = 'home';

function renderTabs() {
  const nav = $('#tabs');
  let h = `<button class="tab home ${current === 'home' ? 'active' : ''}" data-tab="home">⌂ Главная</button>`;
  TABS.filter(t => !t.aside).forEach((t, i) => {
    h += `<button class="tab ${t.soon ? 'soon' : ''} ${current === t.id ? 'active' : ''}" data-tab="${t.id}" title="${esc(t.name)}"><span class="num">${i + 1}</span><span class="tl">${esc(t.short || t.name)}</span></button>`;
  });
  h += '<span class="tsp"></span>';
  for (const t of TABS.filter(t => t.aside))
    h += `<button class="tab helpq ${current === t.id ? 'active' : ''}" data-tab="${t.id}" title="${esc(t.name)}: что умеет каждая вкладка, советы, частые вопросы"><span class="num">?</span><span class="tl">${esc(t.short || t.name)}</span></button>`;
  nav.innerHTML = h;
}
function renderTiles() {
  $('#tiles').innerHTML = TABS.filter(t => !t.aside).map((t, i) =>
    `<div class="tile ${t.soon ? 'soon' : ''}" data-tab="${t.id}"><div class="tnum">${i + 1}</div><div class="ico">${t.ico}</div>
      <div class="tname">${esc(t.name)}</div><div class="tver">${t.soon ? 'скоро' : (t.ver && INFO[t.ver] ? 'версия ' + esc(INFO[t.ver]) : '')}</div>
      <ul class="tdesc">${(t.desc || []).map(d => `<li>${esc(d)}</li>`).join('')}</ul></div>`).join('');
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab]');
  if (t) show(t.dataset.tab);
});
$('#brand').onclick = () => show('home');

function showView(id) {
  for (const v of ['home', 'frame', 'page', 'master']) $('#v-' + v).classList.toggle('hidden', v !== id);
}
function show(id) {
  if (current === 'master' && id !== 'master' && Master.docked) Master.dock(false);
  current = id;
  renderTabs();
  clearInterval(show.poll);
  $('#page').classList.add('wide'); // все страницы — на всю ширину окна
  { const vp = $('#v-page'); if (vp) vp.scrollTop = 0; }
  if (id === 'home') { showView('home'); return; }
  const t = TABS.find(x => x.id === id);
  if (t.soon) { showView('page'); renderSoon(t); return; }
  if (id === 'foto') return showFoto();
  if (id === 'opt') return showOpt();
  if (id === 'master') { showView('master'); Master.show(); return; }
  if (id === 'files') { showView('page'); Files.render(); show.poll = setInterval(() => { if (current === 'files') Files.refresh(); }, 2500); }
  if (id === 'net') { showView('page'); Net.render(); }
  if (id === 'health') { showView('page'); Health.render(); }
  if (id === 'move') { showView('page'); Move.render(); }
  if (id === 'sec') { showView('page'); Sec.render(); }
  if (id === 'space') { showView('page'); Space.render(); }
  if (id === 'progs') { showView('page'); Progs.render(); }
  if (id === 'help') { showView('page'); Help.render(); }
}

// ---------- программы во вкладках (каждая в своей рамке, чтобы не перезагружалась) ----------
function frameFor(id) {
  let f = document.getElementById('frame-' + id);
  if (!f) { f = document.createElement('iframe'); f.id = 'frame-' + id; f.title = id; $('#v-frame').appendChild(f); }
  document.querySelectorAll('#v-frame iframe').forEach(x => x.classList.toggle('hidden', x !== f));
  return f;
}
function frameMsg(html) {
  const m = $('#frameMsg');
  if (!html) { m.classList.add('hidden'); return; }
  document.querySelectorAll('#v-frame iframe').forEach(x => x.classList.add('hidden'));
  m.innerHTML = html; m.classList.remove('hidden');
}
async function showFoto() {
  showView('frame');
  const f = frameFor('foto');
  frameMsg('');
  if (f.src) return;
  try { const r = await api('/api/foto/start', {}); f.onload = () => setTheme(THEME); f.src = r.url; }
  catch (e) { frameMsg(`<h2>Фото-укладчик</h2><p>${esc(e.message)}</p>`); }
}
function optIntro(extra) {
  frameMsg(`<h2>Оптимизатор</h2><p>Проверит компьютер и покажет, что тормозит игры и занимает место. Для настроек нужны права администратора: Windows спросит разрешение.</p>${extra || ''}<button class="btn or big" id="optGo">Запустить проверку</button>`);
  $('#optGo').onclick = startOpt;
}
async function showOpt() {
  showView('frame');
  const f = frameFor('opt');
  if (f.src && f.dataset.ready) { frameMsg(''); f.classList.remove('hidden'); watchOpt(); return; }
  const s = await api('/api/opt/status').catch(() => ({ state: 'off' }));
  if (s.state === 'ready') { openOpt(s.url); return; }
  if (s.state === 'starting') { optWaiting(); return; }
  optIntro();
}
async function startOpt() {
  try { await api('/api/opt/start', {}); optWaiting(); }
  catch (e) { optIntro(`<p style="color:var(--badtx)">${esc(e.message)}</p>`); }
}
function optWaiting() {
  frameMsg(`<h2>Запускаю…</h2><p>Если Windows спрашивает «Разрешить этому приложению вносить изменения?» — нажмите «Да».</p>`);
  clearInterval(show.poll);
  show.poll = setInterval(async () => {
    if (current !== 'opt') return;
    const s = await api('/api/opt/status').catch(() => ({ state: 'off' }));
    if (s.state === 'ready') { clearInterval(show.poll); openOpt(s.url); }
    else if (s.state === 'off') { clearInterval(show.poll); optIntro(`<p style="color:var(--badtx)">Оптимизатор не запустился. Возможно, в окне Windows нажали «Нет».</p>`); }
  }, 1000);
}
function openOpt(url) {
  const f = frameFor('opt');
  if (f.getAttribute('src') !== url) { f.onload = () => frameReady(f); f.src = url; }
  f.dataset.ready = '1';
  frameMsg('');
  f.classList.remove('hidden');
  watchOpt();
}
function watchOpt() {
  clearInterval(show.poll);
  show.poll = setInterval(async () => {
    if (current !== 'opt') return;
    const s = await api('/api/opt/status').catch(() => ({ state: 'off' }));
    if (s.state === 'off') {
      clearInterval(show.poll);
      const f = frameFor('opt'); f.removeAttribute('src'); delete f.dataset.ready;
      optIntro('<p>Оптимизатор закрыт.</p>');
    }
  }, 4000);
}

function renderSoon(t) {
  $('#page').innerHTML = `<div class="soonbox"><div style="font-size:70px">${t.ico}</div><h2>${esc(t.name)}</h2>
    <p class="note">Эта вкладка пока пустая. Что здесь будет:</p><ul>${t.plan.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`;
}
// ---------- Мастерская очистки: окно программы встраивается прямо в эту вкладку ----------
const Master = {
  docked: false, n: 0,
  ver() { return INFO.master ? 'версия ' + INFO.master : ''; },
  async show() {
    clearInterval(show.poll);
    const s = await api('/api/master/status').catch(() => ({ state: 'off' }));
    if (current !== 'master') return;
    if (s.state === 'ready') this.attach();
    else if (s.state === 'starting') this.waiting();
    else this.intro();
  },
  hole(html) { $('#mbar').classList.add('hidden'); $('#mhole').innerHTML = `<div class="soonbox">${html}</div>`; },
  intro(extra) {
    this.docked = false;
    this.hole(`<div style="font-size:70px"><img src="master.png" class="mico" alt=""></div><h2>Мастерская очистки</h2><div class="tver" style="margin:-6px 0 10px">${esc(this.ver())}</div>
      <p class="note">Мастер по шагам почистит и починит Windows: мусор, кэши, крупные файлы, автозагрузка, ремонт системных ошибок. Откроется прямо в этой вкладке.</p>
      ${extra || ''}<p><button class="btn or big" id="mGo">Открыть Мастерскую очистки</button></p>
      <p><button class="btn small" id="mWin">Открыть в отдельном окне</button></p>`);
    $('#mGo').onclick = () => this.start();
    $('#mWin').onclick = () => act('/api/master/start', { window: true }, 'Мастерская откроется в отдельном окне');
  },
  async start() {
    try { await api('/api/master/start', {}); this.waiting(); }
    catch (e) { this.intro(`<p style="color:var(--badtx)">${esc(e.message)}</p>`); }
  },
  waiting() {
    this.hole(`<h2>Запускаю Мастерскую…</h2><p class="note">Если Windows спрашивает «Разрешить этому приложению вносить изменения?» — нажмите «Да».</p>`);
    clearInterval(show.poll);
    show.poll = setInterval(async () => {
      if (current !== 'master') return;
      const s = await api('/api/master/status').catch(() => ({ state: 'off' }));
      if (s.state === 'ready') this.attach();
      else if (s.state === 'off') { clearInterval(show.poll); this.intro('<p style="color:var(--badtx)">Мастерская не запустилась. Возможно, в окне Windows нажали «Нет».</p>'); }
    }, 1000);
  },
  attach() {
    this.docked = true;
    $('#mbar').innerHTML = `<span><img src="master.png" class="mico" alt=""> Мастерская очистки</span><span class="note">${esc(this.ver())}</span><span class="sp" style="flex:1"></span><button class="btn small" id="mClose">Закрыть Мастерскую</button>`;
    $('#mbar').classList.remove('hidden');
    $('#mhole').innerHTML = '<div class="soonbox"><p class="note">Мастерская открывается здесь…</p></div>';
    $('#mClose').onclick = () => api('/api/master/close', {}).catch(() => { });
    clearInterval(show.poll);
    this.dock(true);
    show.poll = setInterval(async () => {
      if (current !== 'master') return;
      this.dock(true);
      if (++this.n % 4) return;
      const s = await api('/api/master/status').catch(() => ({ state: 'ready' }));
      if (s.state === 'off') { clearInterval(show.poll); this.intro(s.err ? `<p style="color:var(--badtx)">Мастерская закрылась сама. Пришлите, пожалуйста, скриншот этого журнала:</p><pre class="errlog">${esc(s.err)}</pre>` : '<p>Мастерская закрыта.</p>'); }
    }, 500);
  },
  dock(on) {
    const r = $('#mhole').getBoundingClientRect();
    return api('/api/master/dock', { show: on, x: r.left, y: r.top, w: r.width, h: r.height, vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight }).catch(() => { });
  },
};
window.addEventListener('resize', () => { if (current === 'master' && Master.docked) Master.dock(true); });

// ---------- Мои файлы ----------
const Files = {
  data: null, open: {}, settings: false, scan: null, pick: {}, risksOpen: false,
  async refresh() {
    if (document.querySelector('.page input:focus, .page select:focus')) return;
    try {
      this.data = await api('/api/files');
      if (!this.scan || this.scan.running) this.scan = await api('/api/files/scan', {});
      this.draw();
    } catch (e) { }
  },
  async scanAct(path, body) {
    try { const d = await api(path, body); this.scan = d.scan || d; if (d.failed) toast('Не удалось убрать файлов: ' + d.failed); this.pick = {}; this.draw(); }
    catch (e) { toast(e.message); }
  },
  base(p) { return p.split(/[\\/]/).pop(); },
  dirOf(p) { const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')); return i > 0 ? p.slice(0, i) : ''; },
  size(b) {
    if (b >= 1 << 30) return (b / (1 << 30)).toFixed(1) + ' ГБ';
    if (b >= 1 << 20) return Math.round(b / (1 << 20)) + ' МБ';
    return Math.max(1, Math.round(b / 1024)) + ' КБ';
  },
  riskHtml(d) {
    const rs = d.risks || [], files = d.files || [];
    if (!files.length) return '';
    const v = d.verify || {};
    const bad = rs.filter(r => r.level === 'bad').length, warn = rs.length - bad;
    const vline = v.running ? `<span class="vprog"><span style="width:${v.total ? Math.round(v.done * 100 / v.total) : 0}%"></span></span> Сверяю копии с оригиналами: ${v.done} из ${v.total}`
      : `Последняя сверка копий по содержимому: <b>${v.last ? esc(v.last) : 'ещё не было'}</b> · сама повторяется раз в неделю`;
    let h = `<div class="risk"><div class="rsum">
      <div class="rbox ok"><b>${d.safe || 0}</b><span>в безопасности</span></div>
      <div class="rbox ${bad ? 'bad' : 'zero'}"><b>${bad}</b><span>могут пропасть</span></div>
      <div class="rbox ${warn ? 'warn' : 'zero'}"><b>${warn}</b><span>стоит проверить</span></div>
      <div class="rver"><div>${vline}</div><div class="rbtns"><button class="btn" data-f="verify" ${v.running ? 'disabled' : ''}>🔍 Проверить копии сейчас</button>
      ${rs.length ? `<button class="btn" data-f="risks">${this.risksOpen ? 'Скрыть список ▴' : 'Что не так ▾'}</button>` : ''}</div></div></div>`;
    if (rs.length && (this.risksOpen || bad)) {
      h += '<div class="rlist">' + rs.map(r => `<div class="rrow ${r.level}"><span class="dot ${r.level === 'bad' ? 'err' : 'wait'}"></span><b>${esc(r.name)}</b><span>${esc(r.text)}</span>
        <span class="sp"></span><button class="link" data-f="goto" data-id="${r.id}">Показать</button></div>`).join('') + '</div>';
    }
    return h + '</div>';
  },
  packsHtml(d) {
    const ps = d.packs || [];
    let h = `<div class="sect packs"><div class="phead2"><h3>📦 Наборы в архив</h3><span class="note">Выбранные файлы и папки раз в день собираются в ZIP «Имя ГГГГ-ММ-ДД.zip» и копируются в ваши места. Хранятся 2 последних архива.</span><span class="sp"></span>
      <button class="btn or" data-f="pknew">+ Новый набор</button></div>`;
    if (!ps.length) return h + `<p class="note">Например: 10 рабочих таблиц из разных папок каждый вечер в 20:00 собираются в <code>D:\\Архив\\Работа 2026-12-06.zip</code>, а копия архива уходит на флешку. Если за день ничего не менялось — новый архив не делается.</p></div>`;
    for (const p of ps) {
      const st = p.running ? 'wait' : (p.status || 'none');
      h += `<div class="pack"><div class="pkhead"><span class="dot ${st === 'none' ? 'wait' : st}"></span>
        <input class="pkname" data-pkname="${p.id}" value="${esc(p.name)}" title="Имя архива (к нему добавится дата)"><span class="note">${esc(p.name)} ГГГГ-ММ-ДД.zip</span><span class="sp"></span>
        <span class="note">собирать каждый день в</span><input type="time" class="pkat" data-pkat="${p.id}" value="${esc(p.at || '20:00')}">
        <button class="btn small or" data-f="pkbuild" data-id="${p.id}" ${p.running ? 'disabled' : ''}>Собрать сейчас</button>
        <button class="ibtn" data-f="pkrm" data-id="${p.id}" title="Удалить набор (сами файлы и готовые архивы останутся)">✕</button></div>
        <div class="pkmsg ${st === 'err' ? 'bad' : ''}">${p.running ? '<span class="rspin"></span> Собираю архив…' : esc(p.msg || 'Ещё не собирался')}
          ${p.builtS ? ` · последний архив: ${esc(p.builtS)}${p.count ? ', файлов ' + p.count : ''}` : ''} · следующая сборка ${esc(p.next)}
          ${p.file ? `<button class="link" data-f="pkopen" data-id="${p.id}">📁 Показать архив</button>` : ''}</div>
        <div class="pkcols"><div><h4>Что в архиве</h4>`;
      for (const it of p.items || []) h += `<div class="pkrow"><span class="fp" title="${esc(it)}"><b>${esc(Files.base(it))}</b><i>${esc(Files.dirOf(it))}</i></span><button class="ibtn" data-f="pkrmitem" data-id="${p.id}" data-dir="${esc(it)}" title="Убрать из набора">✕</button></div>`;
      if (!(p.items || []).length) h += '<p class="note">Пока пусто — добавьте файлы или папки</p>';
      h += `<div class="tbtns"><button class="btn small" data-f="pkfiles" data-id="${p.id}">+ Файлы</button><button class="btn small" data-f="pkfolder" data-id="${p.id}">+ Папка целиком</button></div></div>
        <div><h4>Куда класть архив</h4>${p.dir ? `<div class="pkrow"><span class="fp" title="${esc(p.dir)}">📁 ${esc(p.dir)}</span></div>` : '<p class="note">Не выбрано</p>'}
        <div class="tbtns"><button class="btn small" data-f="pkdir" data-id="${p.id}">${p.dir ? 'Изменить' : 'Выбрать папку'}</button></div>
        <h4>Куда ещё копировать архив</h4>`;
      for (const t of p.targets || []) h += `<div class="pkrow"><span class="fp" title="${esc(t)}">📁 ${esc(t)}</span><button class="ibtn" data-f="pkrmtarget" data-id="${p.id}" data-dir="${esc(t)}" title="Больше не копировать сюда">✕</button></div>`;
      h += `<div class="tbtns"><button class="btn small" data-f="pktarget" data-id="${p.id}">+ Куда копировать</button></div></div></div></div>`;
    }
    return h + '</div>';
  },
  scanHtml() {
    const s = this.scan || {};
    let h = `<div class="sect tidy"><div class="phead2"><h3>🧹 Порядок в папках</h3><span class="note">Одинаковые файлы и самые большие — в папках, которые вы выберете, или на целом диске</span><span class="sp"></span>
      ${s.running ? '<button class="btn" data-f="scanstop">■ Остановить</button>' : `<button class="btn or" data-f="scan">${s.at ? '↻ Искать заново' : '🔎 Найти одинаковые и большие файлы'}</button>`}</div>`;
    const dirs = s.custom ? (s.dirs || []) : [];
    h += `<div class="sdirs"><span class="slab">Где искать:</span>`;
    if (!s.custom) h += `<span class="schip std">Рабочий стол, Документы, Загрузки <i>(стандартно)</i></span>`;
    for (const d of dirs) h += `<span class="schip">${/^[A-Z]:\\?$/i.test(d) ? '💽 Диск ' + esc(d) + ' целиком' : '📁 ' + esc(d)}<button class="ibtn" data-f="sdrm" data-dir="${esc(d)}" title="Убрать" ${s.running ? 'disabled' : ''}>✕</button></span>`;
    if (!s.running) {
      h += `<button class="btn small" data-f="sdadd">+ Папка</button>`;
      for (const dr of s.drives || []) if (!dirs.includes(dr)) h += `<button class="btn small" data-f="sddrive" data-dir="${esc(dr)}">💽 Весь диск ${esc(dr.slice(0, 2))}</button>`;
      if (s.custom) h += `<button class="link" data-f="sdreset">Вернуть стандартные</button>`;
    }
    h += `</div>`;
    if (dirs.some(d => /^[A-Z]:\\?$/i.test(d))) h += `<p class="note">Целый диск: системные папки (Windows, Program Files, AppData) пропускаются, одинаковые ищутся от 1 МБ. Большой диск может проверяться несколько минут.</p>`;
    if (s.running) return h + `<p class="note"><span class="rspin"></span> ${esc(s.text || 'Ищу…')} ${s.files ? '· файлов: ' + s.files : ''}</p></div>`;
    if (!s.at) return h + `<p class="note">Ничего не удаляется само. Вы увидите список и сами отметите, что отправить в Корзину. Из каждой группы одинаковых один файл всегда остаётся.</p></div>`;
    const npick = Object.keys(this.pick).filter(k => this.pick[k]).length;
    h += `<p class="note">${s.stopped ? '<b>Поиск остановлен — показано то, что успел найти.</b> ' : ''}Проверено ${s.files} файлов · ${esc(s.at)} · одинаковые копии занимают лишние <b>${this.size(s.wasted || 0)}</b></p>
      <div class="tcols"><div><h4>Одинаковые файлы <span class="note">(групп: ${(s.dups || []).length})</span></h4>`;
    if (!(s.dups || []).length) h += '<p class="note">Одинаковых файлов не найдено 👍</p>';
    (s.dups || []).forEach((g, gi) => {
      h += `<div class="dgrp"><div class="dhead">${g.files.length} одинаковых по ${this.size(g.size)}<span class="sp"></span><button class="link" data-f="pickdup" data-g="${gi}">Отметить все, кроме самого старого</button></div>`;
      g.files.forEach((f, i) => {
        h += `<label class="frow"><input type="checkbox" data-pick="${esc(f.path)}" ${f.mine ? 'disabled title="Этот файл в вашем списке — его не трогаю"' : ''} ${this.pick[f.path] ? 'checked' : ''}><span class="fp" title="${esc(f.path)}"><b>${esc(Files.base(f.path))}</b><i>${esc(Files.dirOf(f.path))}</i></span>
          <span class="fm">${esc(f.mod)}${i === 0 ? ' · самый старый' : ''}${f.mine ? ' <span class="tag">в списке</span>' : ''}</span><button class="ibtn" data-f="show" data-path="${esc(f.path)}" title="Показать в папке">📁</button></label>`;
      });
      h += '</div>';
    });
    h += `</div><div><h4>Большие файлы <span class="note">(от 100 МБ)</span></h4>`;
    if (!(s.big || []).length) h += '<p class="note">Файлов больше 100 МБ нет</p>';
    for (const f of s.big || []) {
      h += `<label class="frow"><input type="checkbox" data-pick="${esc(f.path)}" ${f.mine ? 'disabled title="Этот файл в вашем списке — его не трогаю"' : ''} ${this.pick[f.path] ? 'checked' : ''}><b class="fsz">${this.size(f.size)}</b><span class="fp" title="${esc(f.path)}"><b>${esc(Files.base(f.path))}</b><i>${esc(Files.dirOf(f.path))}</i></span>
        <span class="fm">${esc(f.mod)}${f.old ? ' <span class="tag old">давно не открывали</span>' : ''}</span><button class="ibtn" data-f="show" data-path="${esc(f.path)}" title="Показать в папке">📁</button></label>`;
    }
    h += `</div></div><div class="tfoot"><span class="note">Отмечено: <b>${npick}</b></span><span class="sp"></span><button class="btn red" data-f="trash" ${npick ? '' : 'disabled'}>🗑 В Корзину отмеченные</button></div></div>`;
    return h;
  },
  async render() { $('#page').innerHTML = '<div class="empty">Загружаю…</div>'; await this.refresh(); },
  async act(path, body) {
    try { const d = await api(path, body); if (d && d.files !== undefined) { this.data = d; if (d.added) d.added.forEach(id => this.open[id] = true); this.draw(); } }
    catch (e) { toast(e.message); }
  },
  icon(ext) {
    if (/^xls/.test(ext) || ext === 'csv' || ext === 'ods') return ['x', 'X'];
    if (/^doc/.test(ext) || ext === 'odt' || ext === 'rtf') return ['w', 'W'];
    if (ext === 'pdf') return ['p', 'PDF'];
    if (/^(zip|rar|7z|tar|gz|bz2|xz|cab|iso)$/.test(ext)) return ['a', ext.toUpperCase()];
    if (/^(jpe?g|png|gif|bmp|webp|heic|tiff?)$/.test(ext)) return ['i', 'IMG'];
    if (/^(txt|md|ini|cfg|json|xml|log|csv)$/.test(ext)) return ['t', ext.toUpperCase()];
    if (/^(ppt|pptx|odp)$/.test(ext)) return ['pp', 'P'];
    return ['o', (ext || '?').slice(0, 3).toUpperCase()];
  },
  draw() {
    const d = this.data; if (!d) return;
    if (this.settings) return this.drawSettings();
    const files = d.files || [];
    const stat = d.attention ? `<span class="attn">Нужно внимание: ${d.attention}</span>` : (files.length ? `<span class="okall">Все копии в порядке</span>` : '');
    let h = `<div class="phead"><h1>Мои файлы</h1>${stat}${d.pause ? '<span class="attn">· пауза</span>' : ''}<span class="sp"></span>
      <button class="btn" data-f="settings">⚙ Настройки</button><button class="btn or" data-f="add">+ Добавить файлы</button></div>`;
    h += this.riskHtml(d);
    if (!files.length) {
      h += `<div class="sect empty"><div style="font-size:60px">🗂️</div><p>Сюда кладутся файлы, с которыми вы работаете каждый день: таблицы, документы, маленькие архивы и любые другие.</p>
        <p>Для каждого выберите, <b>куда делать копии</b> — другой диск, флешку или облако. Когда вы сохраните файл, копии обновятся сами.</p>
        <p><button class="btn or big" data-f="add">+ Добавить файлы</button></p></div>`;
    }
    for (const f of files) {
      const [cls, lt] = this.icon(f.ext);
      const n = f.targets ? f.targets.length : 0;
      const word = n === 1 ? 'копия' : (n >= 2 && n <= 4 ? 'копии' : 'копий');
      const isOpen = this.open[f.id];
      h += `<div class="card"><div class="fhead" data-f="toggle" data-id="${f.id}">
        <div class="fico ${cls}" data-f="openfile" data-id="${f.id}" title="Открыть файл">${lt}</div>
        <div class="fmain"><div class="fname">${esc(f.name)}</div><div class="fdir">${esc(f.dir)}</div>
        ${f.missing ? '<div class="tmsg bad">Оригинал не найден: файл переименовали, удалили или диск отключён</div>' : ''}</div>
        <span class="qa">${f.missing ? '' : `<button class="btn small" data-f="openfile" data-id="${f.id}">Открыть</button><button class="ibtn" data-f="folder" data-id="${f.id}" title="Показать в папке">📁</button>`}
        ${(f.targets || []).length ? `<button class="btn small" data-f="opencopy" data-id="${f.id}" data-dir="${esc(f.targets[0].dir)}" title="${esc(f.targets[0].dir)}">Копия</button>` : ''}</span>
        <span class="pill"><span class="dot ${f.worst}"></span>${n ? n + ' ' + word : 'нет копий'} ${isOpen ? '▴' : '▾'}</span></div>`;
      if (isOpen) {
        h += '<div class="fbody">';
        if (!n) h += `<div class="trow"><span class="dot none"></span><div class="tmain"><div class="tmsg bad">Копий пока нет. Нажмите «Куда ещё копировать» и выберите папку на другом диске, флешке или в облаке.</div></div></div>`;
        for (const t of f.targets || []) {
          const bad = t.status === 'conflict' || t.status === 'err';
          const msg = t.status === 'ok' ? ('Свежая · ' + (t.ago || 'обновлена')) : t.msg;
          h += `<div class="trow"><span class="dot ${t.status}"></span><div class="tmain"><div class="tdir">${esc(t.dir)}${t.sub ? '\\' + esc(t.sub) : ''}${t.common ? '<span class="tag">общая</span>' : ''}</div>
            <div class="tmsg ${bad ? 'bad' : ''}">${esc(msg)}</div>
            <div class="tbtns"><button class="btn small" data-f="opencopy" data-id="${f.id}" data-dir="${esc(t.dir)}">Открыть копию</button>${t.status === 'conflict' ? `<button class="btn small red" data-f="replace" data-id="${f.id}" data-dir="${esc(t.dir)}">Заменить копию оригиналом</button>` : ''}${t.other ? `<button class="btn small or" data-f="adopt" data-id="${f.id}" data-dir="${esc(t.dir)}" title="Нажимайте, только если вы сами заменили флешку или диск на новый">Это моя новая флешка</button>` : ''}</div></div>
            <button class="ibtn" title="Открыть папку с копией" data-f="copyfolder" data-id="${f.id}" data-dir="${esc(t.dir)}">📁</button>
            ${t.common ? '' : `<button class="ibtn" title="Больше не копировать сюда (сама копия останется)" data-f="rmtarget" data-id="${f.id}" data-dir="${esc(t.dir)}">✕</button>`}</div>`;
        }
        h += `<div class="ffoot"><button class="link" data-f="addtarget" data-id="${f.id}">+ Куда ещё копировать</button><span class="sp"></span>
          <button class="link" data-f="folder" data-id="${f.id}">📁 Папка</button><button class="link" style="color:var(--soft)" data-f="remove" data-id="${f.id}">Убрать из списка</button></div></div>`;
      }
      h += '</div>';
    }
    h += this.packsHtml(d);
    h += this.scanHtml();
    $('#page').innerHTML = h;
  },
  drawSettings() {
    const d = this.data;
    let h = `<div class="phead"><h1>Мои файлы · настройки</h1><span class="sp"></span><button class="btn or" data-f="back">← К файлам</button></div>
    <div class="sect"><h3>Общие папки для копий</h3><p class="note">Сюда попадает копия <b>каждого</b> файла из списка. Удобно для одного «архивного» места, например <code>D:\\Архив</code> или флешки.</p>`;
    for (const c of d.common || []) h += `<div class="srow"><span class="dot ok"></span><span>${esc(c)}</span><span class="sp"></span><button class="ibtn" data-f="rmcommon" data-dir="${esc(c)}" title="Убрать">✕</button></div>`;
    h += `<button class="link" data-f="addcommon">+ Добавить общую папку</button></div>
    <div class="sect"><h3>Старые версии</h3><p class="note">Перед тем как обновить копию, прежний её вариант откладывается в папку <code>_Старые версии</code> рядом с копией. Можно вернуться, если что-то испортили. Кроме последних версий хранится ещё по одной за каждый день, целый месяц (для файлов больше 100 МБ — только последние).</p>
      <div class="srow"><span>Хранить последних версий у каждой копии</span><span class="sp"></span><select id="keepSel">${[1, 2, 3, 5, 10, 20].map(n => `<option ${n === d.keep ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
    <div class="sect"><h3>Работа</h3>
      <div class="srow"><span>Пауза копирования</span><span class="sp"></span><label class="sw"><input type="checkbox" id="swPause" ${d.pause ? 'checked' : ''}><span></span></label></div>
      <div class="srow"><span>Копировать в фоне, даже когда Чистка PiCi закрыта (раз в 10 минут)</span><span class="sp"></span><label class="sw"><input type="checkbox" id="swBg" ${d.bg ? 'checked' : ''}><span></span></label></div></div>
    <div class="sect"><h3>Журнал</h3>${(d.journal || []).map(j => `<div class="jrow ${j.bad ? 'bad' : ''}"><span class="jt">${esc(j.t)}</span>${esc(j.text)}</div>`).join('') || '<p class="note">пока пусто</p>'}</div>
    <p class="note">Список файлов и настройки хранятся в <code>${esc(d.dataPath)}</code></p>`;
    $('#page').innerHTML = h;
    $('#keepSel').onchange = e => this.act('/api/files/settings', { what: 'keep', keep: +e.target.value });
    $('#swPause').onchange = e => this.act('/api/files/settings', { what: 'pause', on: e.target.checked });
    $('#swBg').onchange = e => this.act('/api/files/settings', { what: 'bg', on: e.target.checked });
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-f]'); if (!b || current !== 'files') return;
  const id = b.dataset.id, dir = b.dataset.dir;
  if (b.dataset.f !== 'toggle') e.stopPropagation();
  switch (b.dataset.f) {
    case 'toggle': Files.open[id] = !Files.open[id]; Files.draw(); break;
    case 'openfile': e.stopPropagation(); Files.act('/api/files/open', { id }); break;
    case 'verify': Files.act('/api/files/verify', {}); break;
    case 'risks': Files.risksOpen = !Files.risksOpen; Files.draw(); break;
    case 'goto': Files.open[id] = true; Files.draw(); { const el = document.querySelector(`.fhead[data-id="${id}"]`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } break;
    case 'scan': Files.scanAct('/api/files/scan', { start: true }); break;
    case 'pknew': Files.act('/api/files/pack', { what: 'new', name: 'Архив' }); break;
    case 'pkbuild': Files.act('/api/files/pack', { what: 'build', id }); break;
    case 'pkrm': Files.act('/api/files/pack', { what: 'remove', id }); break;
    case 'pkopen': Files.act('/api/files/pack', { what: 'open', id }); break;
    case 'pkfiles': Files.act('/api/files/pack', { what: 'addfiles', id }); break;
    case 'pkfolder': Files.act('/api/files/pack', { what: 'addfolder', id }); break;
    case 'pkdir': Files.act('/api/files/pack', { what: 'dir', id }); break;
    case 'pktarget': Files.act('/api/files/pack', { what: 'addtarget', id }); break;
    case 'pkrmitem': Files.act('/api/files/pack', { what: 'rmitem', id, path: dir }); break;
    case 'pkrmtarget': Files.act('/api/files/pack', { what: 'rmtarget', id, path: dir }); break;
    case 'scanstop': Files.scanAct('/api/files/scanstop', {}); break;
    case 'sdadd': Files.scanAct('/api/files/scandirs', { what: 'add' }); break;
    case 'sddrive': Files.scanAct('/api/files/scandirs', { what: 'drive', dir }); break;
    case 'sdrm': Files.scanAct('/api/files/scandirs', { what: 'rm', dir }); break;
    case 'sdreset': Files.scanAct('/api/files/scandirs', { what: 'reset' }); break;
    case 'show': e.preventDefault(); api('/api/files/show', { path: b.dataset.path }).catch(() => { }); break;
    case 'pickdup': { const g = (Files.scan.dups || [])[+b.dataset.g]; if (g) { const keep = g.files.find(f => f.mine) || g.files[0]; g.files.forEach(f => Files.pick[f.path] = f !== keep && !f.mine); } Files.draw(); } break;
    case 'trash': {
      const list = Object.keys(Files.pick).filter(k => Files.pick[k]);
      if (list.length) Files.scanAct('/api/files/trash', { list });
    } break;
    case 'add': Files.act('/api/files/add', {}); break;
    case 'addtarget': Files.act('/api/files/addtarget', { id }); break;
    case 'rmtarget': Files.act('/api/files/rmtarget', { id, dir }); break;
    case 'remove': Files.act('/api/files/remove', { id }); break;
    case 'adopt': Files.act('/api/files/adopt', { id, dir }); break;
    case 'replace': Files.act('/api/files/replace', { id, dir }); break;
    case 'opencopy': Files.act('/api/files/open', { id, dir }); break;
    case 'copyfolder': Files.act('/api/files/open', { id, dir, what: 'folder' }); break;
    case 'folder': Files.act('/api/files/open', { id, what: 'folder' }); break;
    case 'settings': Files.settings = true; Files.draw(); break;
    case 'back': Files.settings = false; Files.draw(); break;
    case 'addcommon': Files.act('/api/files/common', { on: true }); break;
    case 'rmcommon': Files.act('/api/files/common', { on: false, dir }); break;
  }
});

// ---------- связь с программой ----------
let pingMiss = 0;
async function ping() {
  try { await api('/api/ping', {}); pingMiss = 0; } catch (e) { pingMiss++; }
  const box = $('#lost');
  if (pingMiss < 3) { if (box) box.remove(); return; }
  if (box || $('.byebox')) return;
  document.body.insertAdjacentHTML('beforeend', '<div class="byebox" id="lost"><b>Связь с программой потеряна</b><span>Закройте это окно и запустите «Чистка PiCi» ещё раз. Настройки и списки сохранены.</span></div>');
}

// ---------- новая папка программы: взять данные прежней ----------
async function takeData(what) {
  try {
    const r = await api('/api/data/take', { what });
    $('#take')?.remove();
    if (!r.restart) return;
    toast('Беру данные из ' + r.path + '. Перезапускаю программу…');
    setTimeout(() => api('/api/data/restart', {}).catch(e => toast(e.message)), 1200);
  } catch (e) { toast(e.message); }
}
function askTake(from) {
  document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="take"><div class="mbox"><h3>Нашлись данные прежней «Чистки PiCi»</h3>
    <p>Программа запущена из новой папки, здесь пока пусто. Настройки, список «Моих файлов» и история лежат тут:</p><p><code>${esc(from)}</code></p>
    <p>Взять их сюда? Прежняя папка останется как была.</p>
    <div class="tbtns"><button class="btn or big" id="takeYes">Взять данные</button><button class="btn big" id="takeNo">Начать заново</button></div></div></div>`);
  $('#takeYes').onclick = () => takeData('yes');
  $('#takeNo').onclick = () => takeData('no');
}

// ---------- старт ----------
(async () => {
  renderTabs(); renderTiles();
  I18N.start();
  try { INFO = await api('/api/info'); } catch (e) { }
  if (INFO.lang === 'uk') I18N.set('uk');
  setTheme(INFO.theme || 'orange', INFO.bg || 'dark');
  langBtn();
  if (INFO.hub) $('#hver').textContent = 'версия ' + INFO.hub;
  renderTabs(); renderTiles();
  if (INFO.take) askTake(INFO.take);
  if (INFO.taken) toast(INFO.taken);
  setInterval(ping, 5000);
  ping();
})();

// окно программы загрузилось во вкладке: язык и тема как у комплекса
function frameReady(f) {
  try { I18N.attach(f.contentDocument); } catch (e) { }
  setTheme(THEME);
}
// цветовая тема: цвет кнопок (оранжевый / синий / зелёный / фиолетовый) и фон (тёмный / светлый / бежевый / тёмно-синий).
// Передаётся во вкладки-окна («Фото», «Оптимизатор»).
let THEME = 'orange', BG = 'dark';
function applyLook(d) {
  if (!d) return;
  const r = d.documentElement;
  if (THEME === 'orange') r.removeAttribute('data-theme'); else r.dataset.theme = THEME;
  if (BG === 'dark') r.removeAttribute('data-bg'); else r.dataset.bg = BG;
}
function setTheme(t, bg) {
  if (t) THEME = t;
  if (bg) BG = bg;
  applyLook(document);
  document.querySelectorAll('#themes [data-th]').forEach(b => b.classList.toggle('on', b.dataset.th === THEME));
  document.querySelectorAll('#themes [data-bgc]').forEach(b => b.classList.toggle('on', b.dataset.bgc === BG));
  document.querySelectorAll('#v-frame iframe').forEach(f => {
    try { f.contentWindow.postMessage({ theme: THEME, bg: BG }, '*'); } catch (e) { }
    try { applyLook(f.contentDocument); } catch (e) { }
  });
}
$('#themes').addEventListener('click', e => {
  const b = e.target.closest('[data-th]'), g = e.target.closest('[data-bgc]');
  if (b) { setTheme(b.dataset.th); api('/api/theme', { theme: THEME }).catch(() => { }); }
  if (g) { setTheme(null, g.dataset.bgc); api('/api/theme', { bg: BG }).catch(() => { }); }
});

// переключатель языка: УКР / РУС
function langBtn() { const b = $('#lang'); b.textContent = I18N.lang === 'uk' ? 'РУС' : 'УКР'; b.__ru = undefined; }
$('#lang').addEventListener('click', () => {
  const l = I18N.lang === 'uk' ? 'ru' : 'uk';
  I18N.set(l); langBtn();
  api('/api/lang', { lang: l }).catch(() => { });
  if (current !== 'home') show(current);
});

// кнопка «Выход»: закрывает программу, Оптимизатор и ФОТО-укладчик
document.getElementById('quit').addEventListener('click', async () => {
  // отказ программы (идёт «Переезд») показываем; если она просто не ответила — значит, уже закрыта
  try { await api('/api/quit', {}); } catch (e) { if (!(e instanceof TypeError)) { toast(e.message); return; } }
  document.body.insertAdjacentHTML('beforeend', '<div class="byebox"><b>Чистка PiCi закрыта</b><span>Окно можно закрыть.</span></div>');
  setTimeout(() => window.close(), 300);
});

document.addEventListener('change', e => {
  const c = e.target.closest('[data-pick]'); if (!c || current !== 'files') return;
  Files.pick[c.dataset.pick] = c.checked; Files.draw();
});
document.addEventListener('change', e => {
  if (current !== 'files') return;
  const n = e.target.closest('[data-pkname]'), a = e.target.closest('[data-pkat]');
  if (n) Files.act('/api/files/pack', { what: 'name', id: n.dataset.pkname, name: n.value });
  if (a && a.value) Files.act('/api/files/pack', { what: 'at', id: a.dataset.pkat, at: a.value });
});
