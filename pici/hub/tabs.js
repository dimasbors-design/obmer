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
    if (this.dev && !this.dev.devices && !this.dev.running) this.scan();
  },
  async loadBrowsers() { this.br = await api('/api/br/list').catch(() => []); if (current === 'net') this.draw(); },
  async scan() {
    await api('/api/net/scan', {}).catch(() => { });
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
    const pingCls = v => v < 0 ? 'bad' : v < 15 ? 'ok' : v < 60 ? 'wait' : 'bad';
    const pingTxt = v => v < 0 ? 'нет ответа' : v.toFixed(0) + ' мс';
    const sig = i.signal, sigCls = sig >= 60 ? 'ok' : sig >= 35 ? 'wait' : 'bad';
    h += `<div class="grid3">
      <div class="sect"><h3>📶 Подключение</h3>
        <div class="kv"><span>Сеть</span><b>${i.wifi ? 'Wi-Fi «' + esc(i.ssid) + '»' : esc(i.adapter || 'кабель')}</b></div>
        ${i.wifi ? `<div class="kv"><span>Сигнал</span><b>${lamp(sigCls, sig + '%')}</b></div><div class="meter"><i class="${sigCls}" style="width:${sig}%"></i></div>
        <div class="kv"><span>Диапазон / канал</span><b>${esc(i.band || '—')} · ${esc(i.channel || '—')}</b></div><div class="kv"><span>Скорость связи с роутером</span><b>${esc(i.rate || '—')}</b></div>` : ''}
        <div class="kv"><span>Адрес компьютера</span><b>${esc(i.ip)}</b></div></div>
      <div class="sect"><h3>🛜 Роутер и интернет</h3>
        <div class="kv"><span>Роутер ${esc(i.gateway || '')}</span><b>${lamp(pingCls(i.pingGw), pingTxt(i.pingGw))}</b></div>
        <div class="kv"><span>Интернет</span><b>${lamp(pingCls(i.pingNet), pingTxt(i.pingNet))}</b></div>
        <div class="kv"><span>Имена сайтов (DNS)</span><b>${lamp(i.dnsOK ? 'ok' : 'bad', i.dnsOK ? 'работает' : 'не работает')}</b></div>
        ${i.routerUI ? `<p><button class="btn small" data-n="router">Открыть настройки роутера</button></p>` : ''}</div>
      <div class="sect"><h3>🚀 Скорость интернета</h3>
        <div class="bignum">${this.speedBusy ? '<span class="spin">⚙</span>' : this.speed != null ? this.speed.toFixed(0) + '<small> Мбит/с</small>' : '—'}</div>
        <p class="note">${this.speed != null ? (this.speed >= 50 ? 'Хорошая скорость: хватит на игры и фильмы в 4K.' : this.speed >= 15 ? 'Нормально для видео в HD и игр.' : 'Медленно: возможны рывки видео.') : 'Скачаю тестовый файл примерно за 8 секунд.'}</p>
        <button class="btn or" data-n="speed" ${this.speedBusy ? 'disabled' : ''}>Проверить скорость</button></div>
    </div>`;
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
      for (const x of devs) {
        const ico = x.router ? '🛜' : x.me ? '🖥️' : x.private ? '📱' : '🔌';
        const title = x.label || (x.router ? 'Роутер' : x.me ? 'Этот компьютер' : x.name || (x.private ? 'Телефон или планшет (скрытый адрес)' : 'Неизвестное устройство'));
        const sub = [x.router ? 'роутер' : '', x.me ? 'это вы' : '', x.label && x.name ? x.name : ''].filter(Boolean).join(' · ');
        h += `<tr class="${x.new ? 'newdev' : ''}"><td class="ic">${ico}</td><td><b>${esc(title)}</b>${x.new ? ' <span class="tag red">новое</span>' : ''}${sub ? `<div class="note">${esc(sub)}</div>` : ''}</td>
          <td>${esc(x.ip)}</td><td class="mono">${esc(x.mac)}</td><td>${x.me || x.router ? '' : `<button class="btn small" data-n="label" data-mac="${esc(x.mac)}" data-cur="${esc(x.label || '')}">${x.label ? 'Переименовать' : 'Это моё…'}</button>`}</td></tr>`;
      }
      h += `</table><p class="note">Найдено устройств: ${devs.length}${d.last ? ' · проверка в ' + d.last : ''}</p>`;
    }
    h += `</div>`;
    // браузеры
    const br = this.br || [];
    h += `<div class="sect"><h3>🧭 Браузеры: вкладки, закладки, пароли</h3>
      <p class="note">Сохраните открытые вкладки списком ссылок, сделайте копию закладок и паролей перед переустановкой или чисткой.</p>
      <div class="tbtns"><button class="btn or" data-n="savetabs">Сохранить все вкладки</button><button class="btn" data-n="backup">Копия закладок и паролей</button></div>`;
    if (br.length) {
      h += `<table class="tbl" style="margin-top:12px"><tr><th>Браузер</th><th>Открыто вкладок</th><th></th></tr>`;
      for (const b of br) h += `<tr><td><b>${esc(b.name)}</b>${b.profiles > 1 ? `<div class="note">профилей: ${b.profiles}</div>` : ''}</td><td>${b.tabs}</td>
        <td>${b.pwPage ? `<button class="btn small" data-n="pw" data-key="${b.key}" title="Откроется страница паролей браузера — там кнопка «Экспорт паролей»">Выгрузить пароли</button>` : ''}</td></tr>`;
      h += `</table><p class="note">«Выгрузить пароли» открывает страницу паролей самого браузера: там есть кнопка «Экспорт» в файл. Такой файл подойдёт для переезда на другой ПК — храните его в надёжном месте.</p>`;
    } else if (this.br) h += `<p class="note">Браузеры не найдены.</p>`;
    h += `</div>`;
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
    case 'label': {
      const v = prompt('Как назвать это устройство? (например: телевизор, телефон жены)', b.dataset.cur || '');
      if (v === null) return;
      await act('/api/net/label', { mac: b.dataset.mac, label: v });
      Net.dev = await api('/api/net/devices').catch(() => Net.dev); Net.draw(); break;
    }
    case 'savetabs': act('/api/br/savetabs', {}, r => `Сохранено вкладок: ${r.count}. Файл открыт в браузере и лежит в Документах → Чистка PiCi.`); break;
    case 'backup': act('/api/br/backup', {}, 'Копия сделана: Документы → Чистка PiCi → Копии браузеров.'); break;
    case 'pw': act('/api/br/pwpage', { key: b.dataset.key }, 'Открыта страница паролей браузера. Нажмите там «Экспорт паролей».'); break;
  }
});

// ================= 6. Здоровье и драйверы =================
const Health = {
  st: null,
  async render() {
    $('#page').innerHTML = pageHead('Здоровье и драйверы') + '<div class="empty"><span class="spin big">⚙</span><p>Осматриваю компьютер… это около минуты.</p></div>';
    this.poll();
  },
  async poll() {
    clearInterval(show.poll);
    const tick = async () => {
      if (current !== 'health') return;
      this.st = await api('/api/health').catch(e => ({ err: e.message }));
      if (!this.st.running) clearInterval(show.poll);
      this.draw();
    };
    await tick();
    if (this.st && this.st.running) show.poll = setInterval(tick, 1500);
  },
  draw() {
    const s = this.st; if (!s || current !== 'health') return;
    let h = pageHead('Здоровье и драйверы', `${s.running ? '<span class="note"><span class="spin">⚙</span> проверяю…</span>' : ''}<button class="btn" data-h="refresh">⟳ Проверить заново</button>`);
    if (s.err) h += `<div class="sect"><p class="tmsg bad">${esc(s.err)}</p></div>`;
    const d = s.data;
    if (!d) { $('#page').innerHTML = h + (s.running ? '<div class="empty"><span class="spin big">⚙</span><p>Осматриваю компьютер… это около минуты.</p></div>' : ''); return; }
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
    // драйверы
    const now = Date.now(), yr = 365 * 24 * 3600 * 1000;
    const drv = (d.drivers || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const old = drv.filter(x => x.date && now - Date.parse(x.date) > 3 * yr);
    h += `<div class="sect"><div class="shead"><h3>🔧 Драйверы</h3>${old.length ? `<span class="attn">Старше 3 лет: ${old.length}</span>` : ''}<span class="sp"></span>
      <button class="btn or" data-h="drvbackup">Сохранить копию всех драйверов</button></div>
      <p class="note">Копия драйверов пригодится после переустановки Windows: всё нужное будет на флешке. Свежие драйверы — через Windows Update или сайт производителя.</p>
      <div class="tbtns"><button class="btn small" data-h="wu">Windows Update: доп. драйверы</button><button class="btn small" data-h="nvidia">NVIDIA</button><button class="btn small" data-h="amd">AMD</button><button class="btn small" data-h="intel">Intel</button><button class="btn small" data-h="realtek">Realtek</button></div>
      <table class="tbl" style="margin-top:12px"><tr><th>Устройство</th><th>Производитель</th><th>Версия</th><th>Дата</th></tr>`;
    for (const x of drv) {
      const age = x.date ? (now - Date.parse(x.date)) / yr : 0;
      h += `<tr><td>${esc(x.name)}</td><td>${esc(x.prov)}</td><td class="mono">${esc(x.ver)}</td><td>${x.date ? lamp(age > 5 ? 'bad' : age > 3 ? 'wait' : 'ok', x.date.split('-').reverse().join('.')) : '—'}</td></tr>`;
    }
    h += `</table></div>`;
    if (s.at) h += `<p class="note">Проверка в ${s.at}</p>`;
    $('#page').innerHTML = h;
  },
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-h]'); if (!b || current !== 'health') return;
  const w = b.dataset.h;
  if (w === 'refresh') { await act('/api/health/refresh', {}); Health.poll(); }
  else if (w === 'admin') { if (await act('/api/health/admin', {}, 'Windows спросит разрешение — нажмите «Да». Через минуту сведения обновятся.')) { Health.st.running = true; Health.draw(); setTimeout(() => Health.poll(), 1500); } }
  else if (w === 'drvbackup') act('/api/health/drvbackup', {}, r => r.cancel ? '' : 'Открылось окно копирования. Windows спросит разрешение — нажмите «Да».');
  else act('/api/health/open', { what: w });
});

// ================= 7. Переезд и установка =================
const Move = {
  apps: null, mv: null, sel: {}, keys: { desktop: true, docs: true, pics: true, browsers: true, apps: true, wifi: true },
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
        ${m.result && !m.running ? `<p>${lamp('ok', 'Готово')} <span class="note">${esc(m.result)}</span></p>` : ''}${m.err ? `<p class="tmsg bad">${esc(m.err)}</p>` : ''}</div>`;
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
    case 'install': if (await act('/api/apps/install', { ids: Object.keys(Move.sel).filter(k => Move.sel[k]) }, 'Открылось окно установки. Можно продолжать работать.')) { Move.sel = {}; } break;
    case 'upgrade': act('/api/apps/upgrade', { all: false }); break;
    case 'upgradeall': act('/api/apps/upgrade', { all: true }, 'Открылось окно обновления всех программ.'); break;
    case 'getwinget': act('/api/apps/getwinget', {}); break;
  }
});
