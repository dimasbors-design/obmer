// Вкладки 1, 6, 7: Интернет и браузер, Здоровье и драйверы, Переезд и установка.
const fmtSize = b => { if (b == null) return '…'; const u = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ']; let i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++; } return (i >= 3 ? b.toFixed(1) : Math.round(b)) + ' ' + u[i]; };
const lamp = (cls, text) => `<span class="lamp ${cls}"><span class="dot ${cls}"></span>${esc(text)}</span>`;
function pageHead(title, extra) { return `<div class="phead"><h1>${esc(title)}</h1><span class="sp"></span>${extra || ''}</div>`; }
async function act(path, body, okMsg) {
  try { const r = await api(path, body || {}); if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); return r; }
  catch (e) { toast(e.message); return null; }
}

// ================= 1. Интернет и браузер =================
const Net = {
  info: null, dev: null, speed: null, br: null, speedBusy: false,
  async render() {
    $('#page').innerHTML = pageHead('Интернет и браузер') + '<div class="empty">Проверяю сеть…</div>';
    this.loadBrowsers();
    this.info = await api('/api/net/info').catch(e => ({ err: e.message }));
    this.dev = await api('/api/net/devices').catch(() => null);
    this.draw();
    if (this.dev && this.dev.running) this.poll();
    else if (this.dev && !this.dev.devices) this.scan();
  },
  async loadBrowsers() { this.br = await api('/api/br/list').catch(() => []); if (current === 'net') this.draw(); },
  async scan() {
    await api('/api/net/scan', {}).catch(() => { });
    this.poll();
  },
  // следим за поиском устройств (и после возврата на вкладку тоже)
  poll() {
    clearInterval(show.poll);
    show.poll = setInterval(async () => {
      if (current !== 'net') return;
      this.dev = await api('/api/net/devices').catch(() => null);
      this.draw();
      if (this.dev && !this.dev.running) clearInterval(show.poll);
    }, 800);
  },
  async runSpeed() {
    this.speedBusy = true; this.draw();
    const r = await act('/api/net/speed', {});
    this.speedBusy = false; this.speed = r ? r.mbps : null; this.draw();
  },
  draw() {
    if (current !== 'net' || !this.info) return;
    const i = this.info;
    let h = pageHead('Интернет и браузер', `<button class="btn" data-n="refresh">⟳ Проверить заново</button>`);
    if (i.err) { h += `<div class="sect"><p class="tmsg bad">${esc(i.err)}</p></div>`; $('#page').innerHTML = h; return; }
    const pingCls = (v, ok, wait) => v < 0 ? 'bad' : v < ok ? 'ok' : v < wait ? 'wait' : 'bad';
    const pingTxt = v => v < 0 ? 'нет ответа' : v.toFixed(0) + ' мс';
    const sig = i.signal, sigCls = sig >= 60 ? 'ok' : sig >= 35 ? 'wait' : 'bad';
    h += `<div class="netcols"><div class="netside">
      <div class="sect"><h3>📶 Подключение</h3>
        <div class="kv"><span>Сеть</span><b>${i.wifi ? 'Wi-Fi «' + esc(i.ssid) + '»' : esc(i.adapter || 'кабель')}</b></div>
        ${i.wifi ? `<div class="kv"><span>Сигнал</span><b>${lamp(sigCls, sig + '%')}</b></div><div class="meter"><i class="${sigCls}" style="width:${sig}%"></i></div>
        <div class="kv"><span>Диапазон / канал</span><b>${esc(i.band || '—')} · ${esc(i.channel || '—')}</b></div><div class="kv"><span>Скорость связи с роутером</span><b>${esc(i.rate || '—')}</b></div>` : ''}
        <div class="kv"><span>Адрес компьютера</span><b>${esc(i.ip)}</b></div></div>
      <div class="sect"><h3>📡 Роутер и интернет</h3>
        <div class="kv"><span>Роутер ${esc(i.gateway || '')}</span><b>${lamp(pingCls(i.pingGw, 15, 60), pingTxt(i.pingGw))}</b></div>
        <div class="kv"><span>Интернет</span><b>${lamp(pingCls(i.pingNet, 50, 150), pingTxt(i.pingNet))}</b></div>
        <div class="kv"><span>Имена сайтов (DNS)</span><b>${lamp(i.dnsOK ? 'ok' : 'bad', i.dnsOK ? 'работает' : 'не работает')}</b></div>
        ${i.routerUI ? `<p><button class="btn small" data-n="router">Открыть настройки роутера</button></p>` : ''}</div>
      <div class="sect"><h3>🚀 Скорость интернета</h3>
        <div class="bignum">${this.speedBusy ? '<span class="spin">⚙</span>' : this.speed != null ? this.speed.toFixed(0) + '<small> Мбит/с</small>' : '—'}</div>
        <p class="note">${this.speed != null ? (this.speed >= 50 ? 'Хорошая скорость: хватит на игры и фильмы в 4K.' : this.speed >= 15 ? 'Нормально для видео в HD и игр.' : 'Медленно: возможны рывки видео.') : 'Скачаю тестовый файл примерно за 8 секунд.'}</p>
        <button class="btn or" data-n="speed" ${this.speedBusy ? 'disabled' : ''}>Проверить скорость</button></div>
    </div><div class="netmain">`;
    // устройства
    const d = this.dev || {};
    const devs = d.devices || [];
    const newCnt = devs.filter(x => x.new).length;
    h += `<div class="sect"><div class="shead"><h3>👥 Кто подключён к вашей сети</h3>${newCnt ? `<span class="attn">Новых устройств: ${newCnt}</span>` : ''}<span class="sp"></span>
      ${d.running ? `<span class="note">Ищу… ${d.done}/${d.total}</span>` : `<button class="btn small" data-n="scan">⟳ Найти заново</button>`}</div>
      <p class="note">Если видите незнакомое устройство — смените пароль Wi-Fi в настройках роутера. Своим устройствам можно дать понятные имена.</p>`;
    if (d.running && !devs.length) h += `<div class="meter big"><i class="ok" style="width:${d.total ? 100 * d.done / d.total : 0}%"></i></div>`;
    if (devs.length) {
      h += `<table class="tbl"><tr><th></th><th>Устройство</th><th>Адрес</th><th>MAC</th><th></th></tr>`;
      devs.forEach((x, i) => {
        const ico = x.router ? '📡' : x.me ? '🖥️' : devIcon(x.label || x.kind || '', x.private);
        const title = x.label || (x.router ? 'Роутер' : x.me ? 'Этот компьютер' : x.name || cap(x.kind) || 'Неизвестное устройство');
        const sub = [x.router ? 'роутер' : '', x.me ? 'это вы' : '', x.label && x.name ? x.name : '', x.vendor ? 'производитель: ' + x.vendor : '',
          !x.label && x.name && x.kind ? x.kind : '', x.label && x.kind ? x.kind : ''].filter(Boolean).join(' · ');
        h += `<tr class="${x.new ? 'newdev' : ''}"><td class="ic">${ico}</td><td><b>${esc(title)}</b>${x.new ? ' <span class="tag red">новое</span>' : ''}${sub ? `<div class="note">${esc(sub)}</div>` : ''}</td>
          <td>${esc(x.ip)}</td><td class="mono">${esc(x.mac)}</td><td>${x.me || x.router ? '' : `<button class="btn small" data-n="who" data-i="${i}">${x.label ? 'Переименовать' : 'Кто это? Подписать'}</button>`}</td></tr>`;
      });
      h += `</table><p class="note">Найдено устройств: ${devs.length}${d.last ? ' · проверка в ' + d.last : ''}</p>`;
    }
    h += `</div>`;
    // браузеры
    const br = this.br || [];
    h += `<div class="sect"><h3>🧭 Браузеры: вкладки, закладки, пароли</h3>
      <p class="note">Сохраните открытые вкладки списком ссылок, сделайте копию закладок и паролей перед чисткой. После переустановки Windows пароли из копии откроются только в Firefox, поэтому перед ней выгрузите пароли в файл.</p>
      <div class="tbtns"><button class="btn or" data-n="savetabs">Сохранить все вкладки</button><button class="btn" data-n="backup">Копия закладок и паролей</button></div>`;
    if (br.length) {
      h += `<table class="tbl" style="margin-top:12px"><tr><th>Браузер</th><th>Открыто вкладок</th><th></th></tr>`;
      for (const b of br) h += `<tr><td><b>${esc(b.name)}</b>${b.profiles > 1 ? `<div class="note">профилей: ${b.profiles}</div>` : ''}</td><td>${b.tabs}</td>
        <td>${b.pwPage ? `<button class="btn small" data-n="pw" data-key="${b.key}" title="Откроется страница паролей браузера — там кнопка «Экспорт паролей»">Выгрузить пароли</button>` : ''}</td></tr>`;
      h += `</table><p class="note">«Выгрузить пароли» открывает страницу паролей самого браузера: там есть кнопка «Экспорт» в файл. Такой файл подойдёт для переезда на другой ПК — храните его в надёжном месте.</p>`;
    } else if (this.br) h += `<p class="note">Браузеры не найдены.</p>`;
    h += `</div></div></div>`;
    $('#page').innerHTML = h;
  },
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-n]'); if (!b || current !== 'net') return;
  switch (b.dataset.n) {
    case 'refresh': Net.info = null; $('#page').innerHTML = pageHead('Интернет и браузер') + '<div class="empty">Проверяю сеть…</div>'; Net.info = await api('/api/net/info?fresh=1').catch(e => ({ err: e.message })); Net.draw(); Net.loadBrowsers(); break;
    case 'speed': Net.runSpeed(); break;
    case 'scan': Net.scan(); break;
    case 'router': act('/api/net/router', {}); break;
    case 'who': Net.who((Net.dev.devices || [])[+b.dataset.i]); break;
    case 'savetabs': act('/api/br/savetabs', {}, r => `Сохранено вкладок: ${r.count}. Файл открыт в браузере и лежит в Документах → Чистка PiCi.`); break;
    case 'backup': act('/api/br/backup', {}, 'Копия сделана: Документы → Чистка PiCi → Копии браузеров.'); break;
    case 'pw': act('/api/br/pwpage', { key: b.dataset.key }, 'Открыта страница паролей браузера. Нажмите там «Экспорт паролей».'); break;
  }
});

// ---- «Кто это?»: сведения об устройстве и подпись ----
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
function devIcon(t, priv) {
  t = t.toLowerCase();
  const m = [[/планшет|ipad/, '📱'], [/телефон|iphone|смартфон/, '📱'], [/телевиз|тв\b|chromecast|fire tv/, '📺'], [/ноутбук/, '💻'], [/компьютер|пк\b/, '🖥️'],
    [/принтер|мфу/, '🖨️'], [/приставк|playstation|xbox|nintendo/, '🎮'], [/колонк|alexa|алиса/, '🔊'], [/камер/, '📹'], [/накопител/, '🗄️'],
    [/умн|розетк|ламп|датчик|пылесос/, '💡'], [/часы/, '⌚'], [/роутер|усилител|сетев/, '📡'], [/apple/, '🍏']];
  for (const [re, ic] of m) if (re.test(t)) return ic;
  return priv ? '📱' : '🔌';
}
Net.who = function (x) {
  if (!x) return;
  const chips = ['Телефон ребёнка', 'Планшет жены', 'Мой телефон', 'Телефон жены', 'Телевизор', 'Ноутбук', 'Принтер', 'Приставка', 'Умная колонка', 'Камера'];
  const box = document.createElement('div');
  box.className = 'modal';
  box.innerHTML = `<div class="mbox"><h3>${devIcon(x.label || x.kind || '', x.private)} ${esc(x.label || x.name || cap(x.kind) || 'Неизвестное устройство')}</h3>
    <div class="kv"><span>Адрес в сети</span><b>${esc(x.ip)}</b></div>
    <div class="kv"><span>MAC-адрес</span><b class="mono">${esc(x.mac)}</b></div>
    <div class="kv"><span>Производитель</span><b>${esc(x.vendor || (x.private ? 'скрыт (телефон прячет адрес)' : 'не известен'))}</b></div>
    ${x.kind ? `<div class="kv"><span>Похоже на</span><b>${esc(x.kind)}</b></div>` : ''}
    ${x.name ? `<div class="kv"><span>Имя устройства</span><b>${esc(x.name)}</b></div>` : ''}
    <details class="how"><summary>Как узнать, чьё это устройство</summary>
      <p><b>Сверьте MAC-адрес</b> с адресом в настройках телефона или планшета:<br>
      Android: Настройки → Wi-Fi → ваша сеть → MAC-адрес (или «О телефоне» → «Общая информация»).<br>
      iPhone и iPad: Настройки → Wi-Fi → значок «i» у сети → «Адрес Wi-Fi».</p>
      <p><b>Или выключите Wi-Fi</b> на подозреваемом устройстве и нажмите «Найти заново» — чья строка пропала, того и устройство.</p>
      <p>Подпись запоминается по MAC-адресу и остаётся после перезапуска. Если у телефона включён «частный адрес», для вашей сети он обычно постоянный; если подпись пропала — включите в настройках Wi-Fi телефона «MAC-адрес устройства».</p></details>
    <label class="note" style="display:block;margin-top:14px">Как подписать это устройство:</label>
    <input class="inp" id="whoName" maxlength="40" value="${esc(x.label || '')}" placeholder="например: телефон ребёнка">
    <div class="chips">${chips.map(c => `<button class="chip" data-chip="${esc(c)}">${devIcon(c)} ${esc(c)}</button>`).join('')}</div>
    <div class="mbtns">${x.label ? '<button class="btn small" data-w="clear">Убрать подпись</button>' : ''}<span class="sp"></span><button class="btn" data-w="cancel">Отмена</button><button class="btn or" data-w="save">Сохранить</button></div></div>`;
  document.body.appendChild(box);
  const inp = box.querySelector('#whoName'); inp.focus();
  const done = async v => {
    box.remove();
    if (v === null) return;
    await act('/api/net/label', { mac: x.mac, label: v }, v ? 'Подписано: ' + v : 'Подпись убрана');
    Net.dev = await api('/api/net/devices').catch(() => Net.dev); Net.draw();
  };
  box.addEventListener('click', e => {
    const c = e.target.closest('[data-chip]'); if (c) { inp.value = c.dataset.chip; inp.focus(); return; }
    const w = e.target.closest('[data-w]');
    if (e.target === box || (w && w.dataset.w === 'cancel')) done(null);
    else if (w && w.dataset.w === 'clear') done('');
    else if (w && w.dataset.w === 'save') done(inp.value.trim());
  });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(inp.value.trim()); if (e.key === 'Escape') done(null); });
};

// ================= 6. Здоровье и драйверы =================
const Health = {
  st: null, view: 'temp',
  chips() {
    const c = (v, t) => `<button class="chip ${this.view === v ? 'on' : ''}" data-hv="${v}">${t}</button>`;
    return `<div class="chips hchips">${c('temp', 'Температура и диски')}${c('drv', 'Драйверы')}${c('old', 'Старые копии драйверов')}</div>`;
  },
  async render() {
    if (this.view === 'old') { OldDrv.render(); return; }
    if (this.st && this.st.data) this.draw();
    else $('#page').innerHTML = pageHead('Здоровье и драйверы', this.chips()) + '<div class="empty"><span class="spin big">⚙</span><p>Осматриваю компьютер… это около минуты.</p></div>';
    this.poll();
  },
  async poll() {
    clearInterval(show.poll);
    const tick = async () => {
      if (current !== 'health' || this.view === 'old') return;
      this.st = await api('/api/health').catch(e => ({ err: e.message }));
      const busy = this.st.running || (this.st.chk && this.st.chk.running);
      if (!busy) clearInterval(show.poll);
      this.draw();
    };
    await tick();
    if (this.st && (this.st.running || (this.st.chk && this.st.chk.running))) show.poll = setInterval(tick, 1500);
  },
  draw() {
    const s = this.st; if (!s || current !== 'health' || this.view === 'old') return;
    let h = pageHead('Здоровье и драйверы', `${s.running ? '<span class="note"><span class="spin">⚙</span> проверяю…</span>' : ''}${this.chips()}<button class="btn" data-h="refresh">⟳ Проверить заново</button>`);
    if (s.err) h += `<div class="sect"><p class="tmsg bad">${esc(s.err)}</p></div>`;
    const d = s.data;
    if (!d) { $('#page').innerHTML = h + (s.running ? '<div class="empty"><span class="spin big">⚙</span><p>Осматриваю компьютер… это около минуты.</p></div>' : ''); return; }
    if (this.view === 'temp') {
    if (!d.admin) h += `<div class="banner2">Часть сведений (температура дисков и процессора, износ SSD) Windows показывает только с правами администратора. <button class="btn small or" data-h="admin">Подробная проверка</button></div>`;
    // сводка
    const tCls = t => t == null ? 'offline' : t < 60 ? 'ok' : t < 80 ? 'wait' : 'bad';
    h += `<div class="grid3">
      <div class="sect"><h3>🖥️ Компьютер</h3><div class="kv"><span>Процессор</span><b>${esc(d.cpu || '—')}</b></div><div class="kv"><span>Память</span><b>${d.ram} ГБ</b></div>
        <div class="kv"><span>Windows</span><b>${esc((d.osName || '').replace('Microsoft ', ''))} (${esc(d.osBuild)})</b></div>
        <div class="kv"><span>Без перезагрузки</span><b>${lamp(d.bootDays > 7 ? 'wait' : 'ok', d.bootDays + ' дн.')}</b></div>
        ${d.battery != null ? `<div class="kv"><span>Батарея</span><b>${d.battery}%</b></div>` : ''}</div>
      <div class="sect"><h3>🌡️ Температура</h3>
        <div class="kv"><span>Процессор</span><b>${d.cpuTemp != null ? lamp(tCls(d.cpuTemp), d.cpuTemp + ' °C') : '<span class="note">' + (d.admin ? 'датчик не отвечает' : 'нужна подробная проверка') + '</span>'}</b></div>
        ${(d.gpus || []).map(g => `<div class="kv"><span>${esc(g.name)}</span><b>${g.temp != null ? lamp(tCls(g.temp), g.temp + ' °C') : '<span class="note">нет данных</span>'}</b></div>`).join('')}
        <p class="note">До 60 °C — норма в покое, до 80 °C — под нагрузкой в игре.</p></div>
      <div class="sect"><h3>⚠️ Устройства с ошибками</h3>${(d.bad || []).length ? (d.bad || []).map(x => `<div class="kv"><span>${esc(x.name)}</span><b>${lamp('bad', x.text)}</b></div>`).join('') + `<p><button class="btn small" data-h="devmgmt">Диспетчер устройств</button> <button class="btn small" data-h="wu">Драйверы через Windows Update</button></p>` : `<p>${lamp('ok', 'Все устройства работают')}</p>`}</div>
    </div>`;
    // диски
    h += `<div class="sect"><h3>💽 Диски</h3><table class="tbl"><tr><th>Диск</th><th>Тип</th><th>Размер</th><th>Состояние</th><th>Температура</th><th>Износ</th><th>Наработка</th></tr>`;
    for (const k of d.disks || []) {
      const hc = k.health === 'Healthy' ? ['ok', 'исправен'] : k.health === 'Warning' ? ['wait', 'есть признаки износа'] : k.health === 'Unhealthy' ? ['bad', 'неисправен'] : ['offline', k.health || '—'];
      const wear = k.wear != null ? `<div class="meter"><i class="${k.wear < 50 ? 'ok' : k.wear < 80 ? 'wait' : 'bad'}" style="width:${Math.max(3, k.wear)}%"></i></div><span class="note">${k.wear}% ресурса</span>` : '<span class="note">—</span>';
      h += `<tr><td><b>${esc(k.name)}</b>${k.op && k.op !== 'OK' ? `<div class="tmsg bad">${esc(k.op)}</div>` : ''}</td><td>${esc(k.media === 'Unspecified' ? '' : k.media)} ${esc(k.bus)}</td><td>${k.gb} ГБ</td>
        <td>${lamp(hc[0], hc[1])}</td><td>${k.temp ? lamp(tCls(k.temp), k.temp + ' °C') : '<span class="note">—</span>'}</td><td>${wear}</td><td>${k.hours ? Math.round(k.hours / 24) + ' дн.' : '<span class="note">—</span>'}</td></tr>`;
    }
    h += `</table>${(d.disks || []).some(k => k.health && k.health !== 'Healthy') ? '<p class="tmsg bad">Диск с признаками износа: сделайте копию важных файлов (вкладка 4 «Мои файлы») и подумайте о замене.</p>' : ''}</div>`;
    if (s.at) h += `<p class="note">Проверка в ${s.at}</p>`;
    $('#page').innerHTML = h; return;
    }
    // драйверы
    const now = Date.now(), yr = 365 * 24 * 3600 * 1000;
    const drv = (d.drivers || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const old = drv.filter(x => x.date && now - Date.parse(x.date) > 3 * yr);
    const ck = s.chk || {}, cd = ck.data, ups = (cd && cd.ups) || [];
    const byDev = {}; for (const u of ups) if (u.dev) (byDev[u.dev] = byDev[u.dev] || []).push(u);
    const listed = new Set(drv.map(x => x.id));
    const extra = ups.filter(u => !u.dev || !listed.has(u.dev));
    this.ups = ups;
    h += `<div class="sect"><div class="shead"><h3>🔧 Драйверы</h3>${old.length ? `<span class="attn">Старше 3 лет: ${old.length}</span>` : ''}<span class="sp"></span>
      <button class="btn or" data-h="drvbackup">Сохранить копию всех драйверов</button></div>
      <div class="drvchk">${ck.running ? '<span class="spin">⚙</span> Ищу более свежие драйверы в Windows Update… это 1–3 минуты.'
        : ck.err ? `<span class="tmsg bad">${esc(ck.err)}</span> <button class="btn small" data-h="drvcheck">Повторить</button>`
        : cd ? (ups.length ? `${lamp('wait', 'Есть более свежие драйверы: ' + ups.length)} <button class="btn or" data-h="drvall">Установить все</button> <button class="btn small" data-h="drvcheck">⟳ Проверить снова</button>`
          : `${lamp('ok', 'Все драйверы последние: Windows Update более свежих не предлагает')} <button class="btn small" data-h="drvcheck">⟳ Проверить снова</button>`) + (ck.at ? ` <span class="note">проверено в ${ck.at}</span>` : '')
        : `<button class="btn or" data-h="drvcheck">Проверить, есть ли драйверы новее</button> <span class="note">Сверю каждый драйвер с Windows Update. Если новее нет — так и напишу.</span>`}</div>`;
    if (extra.length) {
      h += `<div class="extra"><b>Windows Update предлагает ещё:</b>${extra.map(u => `<div class="kv"><span>${esc(u.model || u.title)} <span class="note">${esc(u.title)}</span></span><b>${u.date ? u.date.split('-').reverse().join('.') : ''} <button class="btn small or" data-h="drvone" data-id="${esc(u.id)}">Установить</button></b></div>`).join('')}</div>`;
    }
    h += `
      <p class="note">Копия драйверов пригодится после переустановки Windows: всё нужное будет на флешке. «Последний» значит: Windows Update не знает версии новее для этого устройства. Видеокарты иногда обновляются раньше на сайте производителя — кнопки ниже.</p>
      <div class="tbtns"><button class="btn small" data-h="wu">Windows Update: доп. драйверы</button><button class="btn small" data-h="nvidia">NVIDIA</button><button class="btn small" data-h="amd">AMD</button><button class="btn small" data-h="intel">Intel</button><button class="btn small" data-h="realtek">Realtek</button></div>
      <table class="tbl" style="margin-top:12px"><tr><th>Устройство</th><th>Производитель</th><th>Версия</th><th>Дата</th><th>Обновление</th></tr>`;
    for (const x of drv) {
      const age = x.date ? (now - Date.parse(x.date)) / yr : 0;
      const u = (byDev[x.id] || [])[0];
      const st = u ? `<span class="newer">новее: ${u.date ? u.date.split('-').reverse().join('.') : esc(u.title)}</span> <button class="btn small or" data-h="drvone" data-id="${esc(u.id)}">Обновить</button>`
        : cd ? `<span class="lamp ok"><span class="dot ok"></span>последний</span>` : '<span class="note">—</span>';
      h += `<tr><td>${esc(x.name)}</td><td>${esc(x.prov)}</td><td class="mono">${esc(x.ver)}</td><td>${x.date ? lamp(u ? (age > 5 ? 'bad' : age > 3 ? 'wait' : 'ok') : 'ok', x.date.split('-').reverse().join('.')) : '—'}</td><td>${st}</td></tr>`;
    }
    h += `</table></div>`;
    if (s.at) h += `<p class="note">Проверка в ${s.at}</p>`;
    $('#page').innerHTML = h;
  },
};
// ---------- старые копии драйверов ----------
const OldDrv = {
  st: null, sel: null, all: false,
  async render() {
    $('#page').innerHTML = pageHead('Здоровье и драйверы', Health.chips()) + '<div class="empty"><span class="spin big">⚙</span><p>Читаю список драйверов…</p></div>';
    clearInterval(show.poll);
    await this.tick();
    show.poll = setInterval(() => { if (current === 'health' && Health.view === 'old' && this.st && (this.st.running || this.st.fixBusy)) this.tick(); }, 1500);
  },
  async tick() {
    const was = this.st;
    this.st = await api('/api/olddrv').catch(e => ({ err: e.message }));
    if (current !== 'health' || Health.view !== 'old') return;
    const l = this.st.list || [];
    if (!this.sel || (was && was.work && !this.st.work) || (was && was.running && !this.st.running)) this.sel = new Set(l.filter(d => d.state === 'old').map(d => d.oem));
    this.draw();
  },
  STATE: { used: ['ok', 'работает сейчас'], old: ['wait', 'старая копия'], off: ['offline', 'устройство не подключено'], spare: ['offline', 'без устройства'] },
  draw() {
    const s = this.st, l = s.list || [];
    let h = pageHead('Здоровье и драйверы', Health.chips() + (s.running || s.fixBusy ? '' : '<button class="btn" data-od="refresh">⟳ Обновить список</button>'));
    h += '<p class="note">После каждого обновления Windows оставляет прежний драйвер на диске. Работающие драйверы отметить нельзя, удаляются только старые копии.</p>';
    if (s.err) h += `<div class="sect"><p class="tmsg bad">${esc(s.err)}</p></div>`;
    if (!l.length) { $('#page').innerHTML = h + (s.running ? '<div class="empty"><span class="spin big">⚙</span><p>Читаю список драйверов…</p></div>' : s.err ? '' : '<div class="empty">Драйверов сторонних производителей не найдено.</div>'); return; }
    const sum = a => a.reduce((x, d) => x + d.size, 0), of = (...k) => l.filter(d => k.includes(d.state)), old = of('old'), spare = of('off', 'spare');
    h += `<div class="disks"><div class="disk"><b>Драйверов: ${l.length}</b><span class="note">всего на диске</span><span class="lamp ok">${sz(sum(l))}</span></div>
      <div class="disk ${old.length ? 'on' : ''}"><b>Старых копий: ${old.length}</b><span class="note">${old.length ? 'можно удалить' : 'убирать нечего'}</span><span class="lamp ${old.length ? 'wait' : 'ok'}">${sz(sum(old))}</span></div>
      <div class="disk"><b>Без устройства: ${spare.length}</b><span class="note">флешки, старый принтер</span><span class="lamp offline">${sz(sum(spare))}, пусть лежат</span></div></div>`;
    if (s.work) h += `<div class="banner2"><span class="spin">⚙</span><b>${s.undoing ? 'Возвращаю драйвер' : s.step ? `Драйвер ${s.step} из ${s.total}` : 'Начинаю'}</b><span>${esc(s.now || 'Если Windows спрашивает разрешение, нажмите «Да».')}</span><span class="note" style="margin:0">Большой драйвер копируется на флешку несколько минут. Не вынимайте её.</span></div>`;
    else if (s.fixMsg) h += `<div class="banner2">${esc(s.fixMsg)}</div>`;
    // сначала семьи, где есть старые копии, и отключённые; остальные работающие — по кнопке
    const fam = new Set(old.map(d => d.inf + d.prov + d.cls)), main = l.filter(d => d.state !== 'used' || fam.has(d.inf + d.prov + d.cls)), rest = l.filter(d => !main.includes(d));
    const row = d => { const st = this.STATE[d.state], on = this.sel.has(d.oem);
      return `<tr class="${on ? 'sel' : ''}"><td>${d.state === 'used' || s.fixBusy ? '' : `<input type="checkbox" data-odck="${esc(d.oem)}" ${on ? 'checked' : ''}>`}</td><td><b>${esc(d.dev)}</b><div class="note">${esc(d.cls)}</div></td><td>${esc(d.prov)}</td><td class="mono" title="${esc(d.inf)} · ${esc(d.oem)}">${esc(d.ver)}</td><td class="nw">${esc(d.date.split('-').reverse().join('.'))}</td><td class="r">${sz(d.size)}</td><td class="nw">${lamp(st[0], st[1])}</td></tr>`; };
    h += `<div class="sect sptbl"><table class="tbl"><tr><th style="width:34px"></th><th>Устройство</th><th>Производитель</th><th>Версия</th><th>Дата</th><th class="r">Размер</th><th>Состояние</th></tr>${main.map(row).join('')}${this.all ? rest.map(row).join('') : ''}</table>
      ${rest.length ? `<p style="margin:10px 0 0"><button class="link" data-od="all">${this.all ? 'Спрятать работающие драйверы ▴' : `Показать остальные работающие драйверы: ${rest.length} ▾`}</button></p>` : ''}</div>`;
    const sel = l.filter(d => this.sel.has(d.oem) && d.state !== 'used');
    if (!s.fixBusy && (old.length || sel.length)) h += `<div class="spact"><b>Отмечено: ${sel.length}, ${sz(sum(sel))}</b><span class="note">Перед удалением сохраню их на другой диск или флешку, оттуда можно вернуть</span><span class="sp"></span>
      <button class="btn" data-od="old">Отметить все старые</button><button class="btn or big" data-od="del" ${sel.length ? '' : 'disabled'}>Сохранить копию и удалить</button></div>`;
    h += workJournal(s, 'Что уже убирали');
    $('#page').innerHTML = h;
  },
};
// Журнал своих действий вкладки: с кнопкой отмены, как в «Безопасности».
function workJournal(s, title) {
  const j = s.journal || []; if (!j.length) return '';
  const ST = { run: ['wait', 'выполняется…'], done: ['ok', 'сделано'], part: ['wait', 'сделано частично'], fail: ['bad', 'не получилось'], undoing: ['wait', 'возвращаю…'], undone: ['offline', 'возвращено'], undofail: ['bad', 'вернуть не получилось'] };
  return `<div class="sect" style="margin-top:14px"><h3>📒 ${esc(title)}</h3><table class="tbl"><tr><th>Когда</th><th>Что</th><th>Итог</th><th></th></tr>${j.slice(0, 30).map(e => { const st = ST[e.state] || ST.fail, can = /^(done|part|undofail)$/.test(e.state) && (e.undo || []).length && !s.fixBusy;
    return `<tr><td class="mono nw">${esc(e.time)}</td><td><b>${esc(e.title)}</b><div class="note" style="margin:0">${esc(e.what || '')}</div>${e.msg ? `<div class="tmsg ${/fail/.test(e.state) ? 'bad' : ''}">${esc(e.msg)}</div>` : ''}</td><td class="nw">${lamp(st[0], st[1])}</td><td>${can ? `<button class="btn small" data-undo="${esc(e.id)}">↩ Вернуть</button>` : ''}</td></tr>`; }).join('')}</table></div>`;
}
document.addEventListener('click', async e => {
  const u = e.target.closest('[data-undo]');
  if (u) { if (await act('/api/sec/undo', { id: u.dataset.undo }, 'Windows спросит разрешение — нажмите «Да».')) { if (current === 'health') OldDrv.tick(); if (current === 'progs') Progs.tick(); } return; }
  if (current !== 'health') return;
  const v = e.target.closest('[data-hv]');
  if (v) { Health.view = v.dataset.hv; Health.render(); return; }
  const b = e.target.closest('[data-od]'); if (!b) return;
  if (b.dataset.od === 'refresh') { OldDrv.sel = null; await act('/api/olddrv/refresh', {}); setTimeout(() => OldDrv.tick(), 200); }
  if (b.dataset.od === 'all') { OldDrv.all = !OldDrv.all; OldDrv.draw(); }
  if (b.dataset.od === 'old') { for (const d of OldDrv.st.list) if (d.state === 'old') OldDrv.sel.add(d.oem); OldDrv.draw(); }
  if (b.dataset.od === 'del') {
    const r = await act('/api/olddrv/delete', { oems: [...OldDrv.sel] }, r => r.cancel ? '' : (r.note || 'Windows спросит разрешение — нажмите «Да».'));
    if (r && !r.cancel) OldDrv.tick();
  }
});
document.addEventListener('change', e => {
  const c = e.target.closest('[data-odck]'); if (!c || current !== 'health') return;
  if (c.checked) OldDrv.sel.add(c.dataset.odck); else OldDrv.sel.delete(c.dataset.odck);
  OldDrv.draw();
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-h]'); if (!b || current !== 'health') return;
  const w = b.dataset.h;
  if (w === 'refresh') { await act('/api/health/refresh', {}); Health.poll(); }
  else if (w === 'admin') { if (await act('/api/health/admin', {}, 'Windows спросит разрешение — нажмите «Да». Через минуту сведения обновятся.')) { Health.st.running = true; Health.draw(); setTimeout(() => Health.poll(), 1500); } }
  else if (w === 'drvcheck') { await act('/api/health/drvcheck', {}); Health.poll(); }
  else if (w === 'drvone' || w === 'drvall') {
    const ids = w === 'drvone' ? [b.dataset.id] : (Health.ups || []).map(u => u.id);
    act('/api/health/drvinstall', { ids }, 'Открылось окно установки. Windows спросит разрешение — нажмите «Да». Когда закончится — нажмите «Проверить снова».');
  }
  else if (w === 'drvbackup') act('/api/health/drvbackup', {}, r => r.cancel ? '' : 'Открылось окно копирования. Windows спросит разрешение — нажмите «Да».');
  else act('/api/health/open', { what: w });
});

// ================= 7. Переезд и установка =================
const Move = {
  apps: null, mv: null, sel: {}, keys: { desktop: true, docs: true, pics: true, browsers: true, saves: true, apps: true, wifi: true },
  async render() {
    $('#page').innerHTML = pageHead('Переезд и установка') + '<div class="empty">Загружаю…</div>';
    this.refresh();
    clearInterval(show.poll);
    show.poll = setInterval(() => { if (current === 'move') this.refresh(); }, 1500);
  },
  async refresh() {
    const [a, m] = await Promise.all([api('/api/apps').catch(() => null), api('/api/move').catch(() => null)]);
    this.apps = a; this.mv = m;
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#page input')) return;
    this.draw();
  },
  draw() {
    if (current !== 'move') return;
    const m = this.mv || {}, a = this.apps || {};
    let h = pageHead('Переезд и установка');
    // переезд
    h += `<div class="sect"><h3>📦 Переезд на новый ПК или переустановка Windows</h3>
      <p class="note"><b>1.</b> На старом компьютере отметьте, что взять, и нажмите «Собрать» — всё сложится в одну папку на флешку или внешний диск.<br><b>2.</b> На новом (или после переустановки) запустите Чистка PiCi и нажмите «Разложить на этом ПК».</p>`;
    if (m.running || m.result) {
      const pct = m.total ? Math.min(100, 100 * m.done / m.total) : (m.running ? 5 : 100);
      h += `<div class="job"><div class="meter big"><i class="ok" style="width:${pct}%"></i></div><div class="note">${esc(m.text || '')} ${m.total ? '· ' + fmtSize(m.done) + ' из ' + fmtSize(m.total) : ''}</div>
        ${m.running ? `<div class="tbtns"><button class="btn" data-m="stop" title="Уже скопированное останется. Потом можно продолжить с того же места">■ Остановить</button></div>` : ''}
        ${m.result && !m.running ? `<p>${/^Остановлено/.test(m.text) ? lamp('wait', 'Сделано не всё') : m.err ? lamp('wait', 'Готово, но скопировалось не всё') : lamp('ok', 'Готово')} <span class="note">${esc(m.result)}</span></p>` : ''}${m.err ? `<p class="tmsg bad">${esc(m.err)}</p>` : ''}</div>`;
    }
    let total = 0;
    h += `<div class="parts">`;
    for (const p of m.parts || []) {
      const on = !!this.keys[p.key];
      if (on) total += p.size || 0;
      h += `<label class="part ${on ? 'on' : ''}"><input type="checkbox" data-k="${p.key}" ${on ? 'checked' : ''}><span class="pn">${esc(p.name)}</span>
        <span class="ps">${p.path ? (m.sized || p.size ? fmtSize(p.size) : '<span class="spin">⚙</span>') : ''}</span>${p.note ? `<span class="pnote">${esc(p.note)}</span>` : ''}</label>`;
    }
    h += `</div><div class="tbtns"><button class="btn or big" data-m="collect" ${m.running ? 'disabled' : ''}>Собрать для переезда${total ? ' · ' + fmtSize(total) : ''}</button>
      <button class="btn big" data-m="restore" ${m.running ? 'disabled' : ''}>Разложить на этом ПК</button></div></div>`;
    // установщик
    h += `<div class="sect"><div class="shead"><h3>⬇️ Установка и обновление программ</h3><span class="sp"></span>${a.winget ? `<button class="btn small" data-m="upgrade">Что можно обновить</button> <button class="btn small or" data-m="upgradeall">Обновить всё</button>` : ''}</div>`;
    if (a.winget === false) {
      h += `<p class="tmsg bad">Для установки программ нужен «Установщик приложений» от Microsoft (winget). Он бесплатный.</p><button class="btn or" data-m="getwinget">Открыть в Microsoft Store</button>`;
    } else if (a.catalog) {
      h += `<p class="note">Отметьте нужные и нажмите «Поставить» — программы скачаются с официальных сайтов и установятся сами, в отдельном окне видно, как идёт. ${a.checking ? '<span class="spin">⚙</span> проверяю, что уже стоит…' : ''}</p>`;
      const groups = {};
      for (const x of a.catalog) (groups[x.Group] = groups[x.Group] || []).push(x);
      h += `<div class="appgrid">`;
      for (const g in groups) {
        h += `<div class="appgroup"><div class="ag">${esc(g)}</div>`;
        for (const x of groups[g]) {
          const inst = a.installed && a.installed[x.ID];
          h += `<label class="app ${inst ? 'inst' : ''}"><input type="checkbox" data-app="${x.ID}" ${this.sel[x.ID] ? 'checked' : ''} ${inst ? 'disabled' : ''}><span>${esc(x.Name)}</span>${inst ? '<span class="tag">стоит</span>' : ''}</label>`;
        }
        h += `</div>`;
      }
      const n = Object.keys(this.sel).filter(k => this.sel[k]).length;
      h += `</div><div class="tbtns"><button class="btn or" data-m="install" ${n ? '' : 'disabled'}>Поставить отмеченные${n ? ' (' + n + ')' : ''}</button></div>`;
    }
    h += `</div>`;
    $('#page').innerHTML = h;
  },
};
document.addEventListener('change', e => {
  if (current !== 'move') return;
  const t = e.target;
  if (t.dataset.k) { Move.keys[t.dataset.k] = t.checked; Move.draw(); }
  if (t.dataset.app) { Move.sel[t.dataset.app] = t.checked; Move.draw(); }
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-m]'); if (!b || current !== 'move') return;
  switch (b.dataset.m) {
    case 'collect': act('/api/move/collect', { keys: Object.keys(Move.keys).filter(k => Move.keys[k]) }); break;
    case 'restore': act('/api/move/restore', {}); break;
    case 'stop': await act('/api/move/stop', {}); Move.refresh(); break;
    case 'install': if (await act('/api/apps/install', { ids: Object.keys(Move.sel).filter(k => Move.sel[k]) }, 'Открылось окно установки. Можно продолжать работать.')) { Move.sel = {}; } break;
    case 'upgrade': act('/api/apps/upgrade', { all: false }); break;
    case 'upgradeall': act('/api/apps/upgrade', { all: true }, 'Открылось окно обновления всех программ.'); break;
    case 'getwinget': act('/api/apps/getwinget', {}); break;
  }
});
