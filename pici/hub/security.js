// ================= 8. Безопасность =================
// Не антивирус, а инспектор: показывает подозрительное, объясняет и даёт выбор.
const Sec = {
  st: null, view: 'audit', filter: '', showMine: false, sel: new Set(), kept: new Set(), open: new Set(), ask: '', askOff: false, last: '',
  LV: { red: ['bad', 'Серьёзно'], yellow: ['wait', 'Стоит проверить'], green: ['ok', 'В порядке'] },
  VIEWS: [['audit', '🔎 Осмотр компьютера'], ['def', '🛡️ Проверка Защитником'], ['prev', '🧰 Профилактика'], ['pass', '🔑 Если украли пароли'], ['log', '📒 Журнал и карантин']],
  async render() {
    $('#page').innerHTML = pageHead('Безопасность') + '<div class="empty"><span class="spin big">⚙</span><p>Смотрю состояние защиты…</p></div>';
    this.last = '';
    this.poll();
  },
  busy() { const s = this.st; return s && (s.running || s.fixBusy || s.defBusy || (s.scan && s.scan.running) || (s.folder && s.folder.running)); },
  async poll() {
    clearInterval(show.poll);
    const tick = async () => {
      if (current !== 'sec') return;
      this.st = await api('/api/sec').catch(e => ({ err: e.message, finds: [], journal: [], counts: {} }));
      this.st.finds = this.st.finds || []; this.st.journal = this.st.journal || []; this.st.counts = this.st.counts || {}; this.st.checks = this.st.checks || [];
      if (!this.busy()) clearInterval(show.poll);
      this.draw();
    };
    await tick();
    if (this.busy()) show.poll = setInterval(tick, 1500);
  },
  draw(force) {
    const s = this.st; if (!s || current !== 'sec') return;
    const sig = JSON.stringify(s) + this.view + this.filter + this.showMine + [...this.sel] + [...this.kept] + [...this.open] + this.ask + this.askOff;
    if (!force && sig === this.last) return;
    this.last = sig;
    let h = pageHead('Безопасность', `<button class="btn" data-s="report">💾 Сохранить отчёт в файл</button>`);
    h += `<div class="banner2 shon"><div><b>Это не антивирус, а инспектор.</b> Он осматривает компьютер, показывает подозрительное, объясняет простыми словами, почему это может быть опасно, и даёт выбор: исправить, оставить или отметить «это моё». «Подозрительно» не значит «вирус».<br>
      <b>Всё работает на этом компьютере:</b> программа ничего никуда не отправляет, интернет ей не нужен. Файлы никогда не удаляются — только переносятся в карантин, откуда их можно вернуть.</div></div>`;
    h += `<div class="svtabs">${this.VIEWS.map(v => `<button class="svtab ${this.view === v[0] ? 'on' : ''}" data-sv="${v[0]}">${v[1]}${v[0] === 'audit' && (s.counts.red || s.counts.yellow) ? ` <span class="scnt">${(s.counts.red || 0) + (s.counts.yellow || 0)}</span>` : ''}</button>`).join('')}</div>`;
    if (s.err) h += `<div class="sect"><p class="tmsg bad">${esc(s.err)}</p></div>`;
    if (s.fixBusy) h += `<div class="banner2"><span class="spin">⚙</span> Выполняю… Если Windows спрашивает «Разрешить этому приложению вносить изменения?» — нажмите «Да». Сначала создаётся точка восстановления, это до минуты.</div>`;
    else if (s.fixMsg) h += `<div class="banner2">${esc(s.fixMsg)} <button class="btn small" data-sv="log">Открыть журнал</button></div>`;
    h += this[this.view + 'View'](s);
    $('#page').innerHTML = h;
  },

  // ---------- Осмотр ----------
  auditView(s) {
    let h = '';
    const c = s.counts || {};
    if (s.running) {
      h += `<div class="sect"><h3><span class="spin">⚙</span> Осматриваю компьютер… обычно 1–2 минуты</h3>
        <p class="note">Если Windows спрашивает разрешение — нажмите «Да». Что сейчас проверяется:</p>
        <ul class="schecks">${s.checks.filter(k => k.id !== 'file').map(k => `<li>${k.ico} <b>${esc(k.title)}.</b> ${esc(k.what)}</li>`).join('')}</ul></div>`;
    } else if (!s.full) {
      h += `<div class="sect sstart"><h3>🔎 Осмотр компьютера</h3>
        <p>Программа посмотрит, что запускается само, какие программы работают и куда подключаются, не изменены ли важные настройки Windows. Ничего не меняет и не удаляет — только смотрит и рассказывает.</p>
        <p><button class="btn or big" data-s="audit" data-admin="1">Осмотреть компьютер</button> <button class="btn" data-s="audit">Осмотреть без прав администратора</button></p>
        <p class="note">Первая кнопка попросит разрешение Windows (окно «Разрешить вносить изменения?»): с правами администратора видны исключения Защитника и все процессы. Без прав осмотр тоже работает, но часть сведений Windows не показывает.</p>
        <details class="sdet" data-det="what" ${this.open.has('what') ? 'open' : ''}><summary>Что именно проверяется</summary><ul class="schecks">${s.checks.filter(k => k.id !== 'file').map(k => `<li>${k.ico} <b>${esc(k.title)}.</b> ${esc(k.what)} <span class="note">${esc(k.why)}</span></li>`).join('')}</ul></details></div>`;
    }
    if (s.full) {
      const f = this.filter;
      h += `<div class="ssum">
        <button class="sbig bad ${f === 'red' ? 'on' : ''}" data-sf="red"><b>${c.red || 0}</b><span>серьёзно</span></button>
        <button class="sbig wait ${f === 'yellow' ? 'on' : ''}" data-sf="yellow"><b>${c.yellow || 0}</b><span>стоит проверить</span></button>
        <button class="sbig ok ${f === 'green' ? 'on' : ''}" data-sf="green"><b>${c.green || 0}</b><span>в порядке</span></button>
        <div class="sside"><div>${!c.red && !c.yellow ? lamp('ok', 'Подозрительного не найдено') : c.red ? lamp('bad', 'Есть серьёзные замечания — начните с красных') : lamp('wait', 'Серьёзного нет, но кое-что стоит проверить')}</div>
          <div class="note">Осмотр: ${esc(s.at || '')}${s.admin ? ', с правами администратора' : ', без прав администратора'}${f ? ' · показаны только выбранные <a href="#" data-sf="">показать все</a>' : ''}</div>
          <div class="tbtns">${s.running ? '' : `<button class="btn small or" data-s="audit" data-admin="1">⟳ Осмотреть заново</button>${s.admin ? '' : ''}`}
            ${s.hidden ? `<button class="btn small" data-s="mineshow">${this.showMine ? 'Спрятать' : 'Показать'} отмеченное «это моё» (${s.hidden})</button>` : ''}</div></div></div>`;
      if (!s.admin) h += `<div class="banner2">Осмотр был без прав администратора: исключения Защитника и часть процессов не проверены. <button class="btn small or" data-s="audit" data-admin="1">Проверить с правами администратора</button></div>`;
    }
    const sel = [...this.sel].filter(k => s.finds.some(x => x.key === k && x.canFix && x.state !== 'done'));
    if (sel.length) h += `<div class="banner2 ssel"><b>Выбрано: ${sel.length}</b> <button class="btn or" data-s="fixsel">Исправить выбранные</button> <button class="btn small" data-s="selnone">Снять выбор</button>
      <span class="note">Одно разрешение Windows на всё. Перед исправлением создаётся точка восстановления, каждое действие можно отменить в журнале.</span></div>`;
    for (const k of s.checks) {
      if (k.id === 'file' && this.view === 'audit' && !(s.folder && (s.folder.at || s.folder.running))) continue;
      h += this.catHtml(s, k);
    }
    return h;
  },
  catHtml(s, k) {
    const all = s.finds.filter(x => x.cat === k.id);
    if (!all.length && k.id !== 'file') return '';
    const vis = all.filter(x => (!x.mine || this.showMine) && (!this.filter || x.lvl === this.filter));
    const n = l => all.filter(x => x.lvl === l && !x.mine && x.state !== 'done').length;
    const hot = vis.filter(x => x.lvl !== 'green'), green = vis.filter(x => x.lvl === 'green');
    if (this.filter && !vis.length) return '';
    let h = `<div class="sect scat"><div class="shead"><h3>${k.ico} ${esc(k.title)}</h3>
      ${n('red') ? `<span class="spill bad">${n('red')} серьёзно</span>` : ''}${n('yellow') ? `<span class="spill wait">${n('yellow')} проверить</span>` : ''}${!n('red') && !n('yellow') && all.length ? `<span class="spill ok">в порядке</span>` : ''}</div>
      <details class="sdet" data-det="c-${k.id}" ${this.open.has('c-' + k.id) ? 'open' : ''}><summary>Что, как и зачем здесь проверяется</summary>
        <p><b>Что:</b> ${esc(k.what)}</p><p><b>Как:</b> ${esc(k.how)}</p><p><b>Зачем:</b> ${esc(k.why)}</p></details>`;
    if (k.id === 'file' && s.folder) {
      const f = s.folder;
      if (f.running) h += `<p><span class="spin">⚙</span> ${esc(f.step || '')} <span class="note">${esc(f.dir)} · файлов: ${f.total}</span> <button class="btn small" data-s="stop">Остановить</button></p>`;
      else if (f.at) h += `<p class="note">Папка: <span class="mono">${esc(f.dir)}</span> · просмотрено файлов: ${f.total}, программ: ${f.progs} · в ${esc(f.at)}</p>${f.err ? `<p class="tmsg bad">${esc(f.err)}</p>` : ''}`;
    }
    h += hot.map(x => this.findHtml(x)).join('');
    if (green.length) h += `<details class="sdet sgreen" data-det="g-${k.id}" ${this.open.has('g-' + k.id) || this.filter === 'green' ? 'open' : ''}><summary>${lamp('ok', 'В порядке: ' + green.length)}</summary>${green.map(x => this.findHtml(x)).join('')}</details>`;
    return h + '</div>';
  },
  findHtml(x) {
    const lv = this.LV[x.lvl] || this.LV.green;
    const done = x.state === 'done', run = x.state === 'run' || x.state === 'undoing';
    const k = esc(x.key);
    if (this.kept.has(x.key) && x.lvl !== 'green' && !done)
      return `<div class="sfind kept ${x.lvl}"><div class="sbody"><span class="stitle">${esc(x.title)}</span> <span class="note">— оставлено как есть</span> <a href="#" data-s="unkeep" data-key="${k}">показать снова</a></div></div>`;
    let h = `<div class="sfind ${x.lvl} ${done ? 'fixed' : ''} ${x.mine ? 'mine' : ''}">`;
    if (x.lvl !== 'green') h += `<label class="sck" title="Выбрать для исправления">${x.canFix && !done && !run ? `<input type="checkbox" data-sck="${k}" ${this.sel.has(x.key) ? 'checked' : ''}>` : ''}</label>`;
    h += `<div class="sbody"><div class="stitle"><span class="dot ${lv[0]}"></span> ${esc(x.title)} ${x.lvl !== 'green' ? `<span class="slv ${lv[0]}">${lv[1]}</span>` : ''}
      ${done ? '<span class="slv ok">✔ исправлено — можно отменить в журнале</span>' : ''}${x.state === 'part' ? '<span class="slv wait">исправлено частично — смотрите журнал</span>' : ''}${run ? '<span class="slv wait"><span class="spin">⚙</span> выполняю…</span>' : ''}${x.mine ? '<span class="slv">отмечено «это моё»</span>' : ''}</div>`;
    if (x.path) h += `<div class="mono spath">${esc(x.path)}</div>`;
    if ((x.facts || []).length) h += `<ul class="sfacts">${x.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>`;
    if (x.why) h += `<p class="swhy"><b>${x.lvl === 'green' ? 'Что это значит' : 'Почему это подозрительно'}:</b> ${esc(x.why)}</p>`;
    if (x.advice) h += `<p class="swhy"><b>Что делать:</b> ${esc(x.advice)}</p>`;
    if (this.ask === x.key && x.canFix) {
      h += `<div class="sask"><b>Что будет сделано:</b> ${esc(x.fixDo || '')} Перед этим создам точку восстановления Windows.<div class="tbtns"><button class="btn or" data-s="fixyes" data-key="${k}">Да, исправить</button><button class="btn" data-s="fixno">Не надо</button></div></div>`;
    } else if (x.lvl !== 'green' || x.open) {
      h += '<div class="tbtns">';
      if (x.canFix && x.fix && !done && !run) h += `<button class="btn small or" data-s="fix" data-key="${k}">Исправить: ${esc(x.fix.toLowerCase())}</button>`;
      if (x.lvl !== 'green' && !done && !x.mine) h += `<button class="btn small" data-s="keep" data-key="${k}">Оставить как есть</button>`;
      if (x.lvl !== 'green' && !x.noHide && !done) h += x.mine ? `<button class="btn small" data-s="mine" data-key="${k}" data-on="0">Снова проверять</button>` : `<button class="btn small" data-s="mine" data-key="${k}" data-on="1">Это моё, больше не показывать</button>`;
      if (x.path && x.cat !== 'set' && !done) h += `<button class="btn small" data-s="file" data-key="${k}">Показать файл</button>`;
      if (x.open) h += `<button class="btn small" data-s="open" data-what="${esc(x.open)}">${esc(x.openL || 'Открыть')}</button>`;
      h += '</div>';
    }
    return h + '</div></div>';
  },

  // ---------- Проверка Защитником ----------
  defView(s) {
    const d = s.def, sc = s.scan || {}, av = (s.otherAV || []).join(', ');
    let h = `<div class="sect"><h3>🛡️ Защитник Windows</h3>
      <p class="note">Это встроенный антивирус Windows. Программа не заменяет его, а только нажимает его кнопки и читает его журнал на этом компьютере. Чужие сканеры и сайты проверки файлов не используются.</p>`;
    if (!d) h += `<p><span class="spin">⚙</span> Читаю состояние…</p>`;
    else if (!d.ok) h += `<p>${lamp(av ? 'ok' : 'bad', av ? 'Компьютер защищает ' + av + '. Защитник Windows отдыхает, его проверки могут не запуститься.' : 'Защитник Windows не отвечает')}</p>`;
    else h += `<div class="grid3 sgrid"><div><div class="kv"><span>Защита в реальном времени</span><b>${d.rtp ? lamp('ok', 'включена') : lamp('bad', 'ВЫКЛЮЧЕНА')}</b></div>
        <div class="kv"><span>Базы</span><b>${lamp(d.sigAge > 7 ? 'wait' : 'ok', d.sigAge <= 0 ? 'сегодняшние' : d.sigAge + ' дн. назад')}</b></div></div>
      <div><div class="kv"><span>Быстрая проверка была</span><b>${d.quick ? esc(d.quick.slice(0, 10).split('-').reverse().join('.')) : '<span class="note">ещё не было</span>'}</b></div>
        <div class="kv"><span>Полная проверка была</span><b>${d.full ? esc(d.full.slice(0, 10).split('-').reverse().join('.')) : '<span class="note">ещё не было</span>'}</b></div></div></div>`;
    if (sc.running) h += `<div class="banner2"><span class="spin">⚙</span> <b>Идёт ${esc({ quick: 'быстрая проверка', full: 'полная проверка', folder: 'проверка папки' }[sc.kind] || 'проверка')}</b> — начата в ${esc(sc.started || '')}, прошло ${sc.mins} мин. ${sc.path ? `<span class="mono">${esc(sc.path)}</span>` : ''}
        <span class="note">Компьютером можно пользоваться, вкладку можно закрыть.</span> <button class="btn small" data-s="stop">Остановить</button></div>`;
    else if (sc.last) h += `<div class="banner2">${lamp(sc.lastBad ? 'wait' : 'ok', sc.last)}</div>`;
    const off = sc.running || (s.folder && s.folder.running) ? 'disabled' : '';
    h += `<div class="sscan">
      <div class="sopt"><button class="btn or" data-s="scan" data-kind="quick" ${off}>⚡ Быстрая проверка</button><p><b>Что:</b> память, автозапуск и системные папки — места, где вредоносные программы живут чаще всего. <b>Сколько:</b> 2–10 минут. <b>Когда:</b> раз в неделю или если что-то показалось странным.</p></div>
      <div class="sopt"><button class="btn or" data-s="scan" data-kind="full" ${off}>🧹 Полная проверка</button><p><b>Что:</b> все файлы на всех дисках. <b>Сколько:</b> от часа до нескольких часов, компьютером можно пользоваться. <b>Когда:</b> раз в месяц, после находки или после чужой флешки.</p></div>
      <div class="sopt"><button class="btn or" data-s="scan" data-kind="folder" ${off}>📁 Проверить папку…</button><p><b>Что:</b> одну папку, например «Загрузки» или флешку. Защитник проверяет своей базой, а программа — своими признаками: двойные расширения (фото.jpg.exe), скрипты, программы без подписи. <b>Сколько:</b> обычно минута-две.</p></div>
      <div class="sopt">${this.askOff ? `<div class="sask"><b>Компьютер перезагрузится примерно через минуту.</b> Сохраните документы и закройте программы. Проверка идёт около 15 минут до загрузки Windows, потом компьютер включится сам.<div class="tbtns"><button class="btn or" data-s="scan" data-kind="offline">Да, перезагрузить и проверить</button><button class="btn" data-s="offno">Не сейчас</button></div></div>`
        : `<button class="btn" data-s="offask" ${off}>🔁 Автономная проверка (с перезагрузкой)</button>`}<p><b>Что:</b> проверка до запуска Windows, когда вредоносная программа ещё не работает и не может спрятаться. <b>Когда:</b> если Защитник что-то находит, но не может удалить, или защита сама выключается.</p></div>
    </div></div>`;
    h += `<div class="sect"><h3>🧪 Проверить, что защита срабатывает</h3>
      <p class="note">Программа создаст безвредный тестовый файл EICAR — его придумали специально, чтобы проверять антивирусы; настоящего вируса в нём нет. Если защита работает, файл исчезнет за пару секунд.</p>
      <p><button class="btn" data-s="eicar">Проверить на тестовом файле</button> ${s.eicar ? lamp(s.eicar.startsWith('ok') ? 'ok' : 'bad', s.eicar.split('|')[1] || '') : ''}</p></div>`;
    for (const k of s.checks) if (k.id === 'threat' || (k.id === 'file' && s.folder && (s.folder.at || s.folder.running))) h += this.catHtml(s, k);
    return h;
  },

  // ---------- Профилактика ----------
  prevView(s) {
    const d = s.def || {}, y = s.sys, has = !!(s.def && s.def.ok);
    const row = (name, state, text, body, btn) => `<div class="prow"><div class="pst">${lamp(state, text)}</div><div class="pbody"><b>${name}</b><p>${body}</p></div><div class="pbtn">${btn || ''}</div></div>`;
    const tog = (what, on) => has && !s.fixBusy ? `<button class="btn small ${on ? '' : 'or'}" data-s="pref" data-what="${what}" data-on="${on ? 0 : 1}">${on ? 'Выключить' : 'Включить'}</button>` : '';
    const o = (what, t) => `<button class="btn small" data-s="open" data-what="${what}">${t}</button>`;
    let h = `<div class="sect"><h3>🧰 Защита Windows: что включено</h3><p class="note">Переключатели меняют настройки самого Защитника Windows. Windows спросит разрешение; любое изменение записывается в журнал и отменяется одной кнопкой.</p>`;
    if (!has) h += `<p>${lamp('wait', (s.otherAV || []).length ? 'Защитой управляет ' + s.otherAV.join(', ') + ': настройки Защитника недоступны.' : 'Состояние Защитника пока неизвестно.')}</p>`;
    else {
      h += row('Защита в реальном времени', d.rtp ? 'ok' : 'bad', d.rtp ? 'включена' : 'выключена', 'Проверяет каждый файл в момент открытия и скачивания. Главная линия обороны: её нельзя выключать «на минутку».', d.rtp ? '' : `<button class="btn small or" data-sv="audit">Исправить в «Осмотре»</button>`);
      h += row('Защита от нежелательных программ', d.pua === 1 ? 'ok' : 'wait', d.pua === 1 ? 'включена' : d.pua === 2 ? 'только наблюдает' : 'выключена', 'Блокирует рекламные модули, навязанные тулбары, «ускорители» и майнеры, которые приезжают вместе с бесплатными программами. Это не вирусы, поэтому обычная защита их пропускает. Советую включить.', tog('pua', d.pua === 1));
      h += row('Контролируемый доступ к папкам', d.cfa === 1 ? 'ok' : 'offline', d.cfa === 1 ? 'включён' : 'выключен', 'Защита от шифровальщиков: в «Документы», «Изображения» и «Рабочий стол» могут писать только известные программы. Минус: старые программы и игры могут не суметь сохранить файл — тогда их надо разрешить вручную в «Безопасности Windows». Включайте, если готовы к этому.', tog('cfa', d.cfa === 1) + ' ' + o('wdransom', 'Разрешённые программы'));
      h += row('Защита сети', d.netp === 1 ? 'ok' : 'offline', d.netp === 1 ? 'включена' : 'выключена', 'Не даёт программам соединяться с адресами, известными Microsoft как вредоносные и мошеннические. Работает для всех программ, а не только для браузера Edge.', tog('netp', d.netp === 1));
      h += row('Защита от подделки', d.tamper ? 'ok' : 'wait', d.tamper ? 'включена' : 'выключена', 'Не даёт программам тайком выключить Защитник. Включается только вручную в «Безопасности Windows» — так задумано Microsoft.', d.tamper ? '' : o('wdsettings', 'Открыть настройки'));
      h += row('Базы Защитника', d.sigAge > 7 ? 'wait' : 'ok', d.sigAge <= 0 ? 'сегодняшние' : d.sigAge + ' дн. назад', 'Обновляются сами через Windows Update. Если им больше недели — в «Осмотре» появится кнопка «Обновить базы».', '');
    }
    if (y) {
      const fwOff = (y.fw || []).filter(f => !f.on).length;
      h += row('Брандмауэр Windows', fwOff ? 'bad' : 'ok', fwOff ? 'выключен' : 'включён', 'Не пускает к компьютеру чужие подключения из сети. Особенно важен в чужом Wi-Fi.', o('wdfw', 'Открыть'));
      h += row('Контроль учётных записей (UAC)', y.uac ? 'ok' : 'bad', y.uac ? 'включён' : 'выключен', 'То самое окно «Разрешить вносить изменения?». Раздражает, но без него любая программа молча получает полные права.', '');
      h += row('SmartScreen', /off/i.test(y.smart || '') ? 'wait' : 'ok', /off/i.test(y.smart || '') ? 'выключен' : 'включён', 'Предупреждает перед запуском редких скачанных программ («Система Windows защитила ваш компьютер»). Если видите это окно — остановитесь и подумайте, откуда файл.', o('wdapp', 'Открыть'));
      h += row('Обновления Windows', 'ok', y.wuLast ? 'последнее: ' + y.wuLast : 'нет данных', 'Каждый месяц Microsoft закрывает дыры, через которые заражают компьютер без вашего участия. Не откладывайте обновления надолго.', o('wu', 'Windows Update'));
    } else h += `<p class="note">Брандмауэр, UAC, SmartScreen и обновления появятся здесь после осмотра компьютера. <button class="btn small" data-sv="audit">К осмотру</button></p>`;
    h += row('Точки восстановления', 'offline', 'вручную', 'Перед каждым исправлением программа сама создаёт точку восстановления. Если после исправления что-то пошло не так — откатите Windows к ней.', o('restore', 'Восстановление системы'));
    h += `</div><div class="sect"><h3>📌 Как не допустить заражения</h3><ol class="sadv">
      <li><b>Не выключайте Защитник «на минутку»</b>, чтобы поставить игру или «кряк»: именно в эту минуту и заражаются.</li>
      <li><b>Скачивайте программы с сайта автора</b> или из Microsoft Store, а не из первой ссылки в поиске и не с файлообменников.</li>
      <li><b>Не открывайте вложения и ссылки</b> из писем и сообщений, которых не ждали, — даже от знакомых: их могли взломать.</li>
      <li><b>Включите показ расширений файлов</b> (Проводник → Вид → «Расширения имён файлов»): «фото.jpg.exe» сразу станет видно.</li>
      <li><b>При установке бесплатных программ</b> выбирайте «Выборочная установка» и снимайте галочки с «дополнительных предложений».</li>
      <li><b>Ставьте обновления</b> Windows и браузера: они закрывают дыры, через которые заражают без вашего участия.</li>
      <li><b>Никому не давайте удалённый доступ</b> по просьбе по телефону. Банк и техподдержка так не делают.</li>
      <li><b>Пароли — в менеджере паролей</b>, а не в браузере и не в текстовом файле. На почте и в банке включите вход с подтверждением.</li>
      <li><b>Держите копию важных файлов</b> на диске, который не подключён постоянно (вкладка 4 «Мои файлы»).</li>
      <li><b>Раз в месяц заходите сюда</b> и нажимайте «Осмотреть компьютер»: новые строки в автозапуске будут сразу заметны.</li></ol></div>`;
    return h;
  },

  // ---------- Если украли пароли ----------
  passView() {
    const step = (n, t, b) => `<div class="pstep"><div class="pnum">${n}</div><div><b>${t}</b>${b}</div></div>`;
    return `<div class="sect"><h3>🔑 Если украли пароли или есть подозрение</h3>
      <p class="note">Признаки: пришло письмо о входе с незнакомого устройства, друзья получают от вас странные сообщения, списались деньги, на компьютере нашёлся «стилер» или троян. Действуйте по порядку — порядок важен.</p>
      ${step(1, 'Возьмите другое устройство', '<p>Телефон или чужой чистый компьютер. <b>Не меняйте пароли на заражённом компьютере</b>: если шпионская программа ещё работает, она сразу увидит новые пароли.</p>')}
      ${step(2, 'Сначала банк', '<p>Позвоните по номеру на обороте карты (не по номеру из сообщений). Попросите заблокировать карту и проверить последние операции. Если деньги уже ушли — чем раньше вы позвоните, тем больше шансов их вернуть.</p>')}
      ${step(3, 'Потом почта', '<p>Почта — ключ ко всему: через «Забыли пароль?» с неё заходят в остальные сервисы. Смените пароль, нажмите «Выйти на всех устройствах», проверьте, не появились ли пересылка писем на чужой адрес и чужие номера для восстановления. Включите вход с подтверждением (двухфакторный).</p>')}
      ${step(4, 'Мессенджеры и соцсети', '<p>Telegram, WhatsApp, Viber: «Настройки → Устройства» — завершите все чужие сеансы. Включите облачный пароль (двухэтапную проверку). Предупредите близких, что от вашего имени могли просить деньги.</p>')}
      ${step(5, 'Остальные пароли — по важности', '<p>Госуслуги и налоговая, магазины с привязанной картой, игровые аккаунты (Steam, Epic), облака с фото. Для каждого сервиса — <b>свой</b> пароль: длинная фраза из 4–5 слов лучше короткого набора знаков. Храните в менеджере паролей.</p>')}
      ${step(6, 'Вычистите компьютер', '<p>На этой вкладке: «Проверка Защитником» → полная, а лучше автономная проверка. Затем «Осмотр компьютера» — разберите красные и жёлтые строки, особенно автозапуск, расширения браузера и удалённый доступ.</p><p><button class="btn small or" data-sv="def">К проверке Защитником</button> <button class="btn small" data-sv="audit">К осмотру</button></p>')}
      ${step(7, 'Пароли, сохранённые в браузере, считайте украденными', '<p>Стилеры первым делом забирают сохранённые в браузере пароли и «куки» (по ним входят без пароля). Поэтому мало сменить пароль — нужно нажать «Выйти на всех устройствах» в каждом важном сервисе. После чистки удалите пароли из браузера и перенесите в менеджер паролей (вкладка 1 «Интернет» помогает их сохранить).</p>')}
      ${step(8, 'Если не уверены, что вычистили', '<p>Самый надёжный способ — переустановить Windows с сохранением файлов: вкладка 7 «Переезд» соберёт всё нужное перед этим. Пароли меняйте уже после переустановки.</p>')}
      ${step(9, 'Что точно НЕ делать', '<p>Не платите «за разблокировку» и «за возврат денег». Не ставьте по просьбе «сотрудника банка» программы удалённого доступа. Не вводите код из СМС никуда, кроме сайта, на который пришли сами.</p>')}
    </div>`;
  },

  // ---------- Журнал и карантин ----------
  logView(s) {
    const ST = { run: ['wait', 'выполняется…'], done: ['ok', 'сделано'], part: ['wait', 'сделано частично'], fail: ['bad', 'не получилось'], undoing: ['wait', 'отменяю…'], undone: ['offline', 'отменено'], undofail: ['bad', 'отмена не получилась'] };
    const j = (s.journal || []).slice().reverse();
    let h = `<div class="sect"><div class="shead"><h3>📒 Журнал исправлений</h3><span class="sp" style="flex:1"></span><button class="btn small" data-s="open" data-what="quar">Открыть папку карантина</button><button class="btn small" data-s="open" data-what="restore">Восстановление системы Windows</button></div>
      <p class="note">Здесь всё, что программа меняла по вашей команде. Каждое действие можно отменить: запись вернётся в автозапуск, файл — из карантина на прежнее место, настройка — к прежнему значению. Файлы в карантине переименованы (….карантин) и не могут запуститься.</p>`;
    if (!j.length) h += `<div class="empty">Пока ничего не исправлялось.</div>`;
    else {
      h += `<table class="tbl"><tr><th>Когда</th><th>Что</th><th>Итог</th><th></th></tr>`;
      for (const e of j) {
        const st = ST[e.state] || ST.fail;
        const can = (e.state === 'done' || e.state === 'part' || e.state === 'undofail') && (e.undo || []).length && !s.fixBusy;
        h += `<tr><td class="mono">${esc(e.time)}</td><td><b>${esc(e.title)}</b><div class="note">${esc(e.what || '')}</div>${e.msg ? `<div class="tmsg ${e.state === 'fail' || e.state === 'undofail' ? 'bad' : ''}">${esc(e.msg)}</div>` : ''}</td>
          <td>${lamp(st[0], st[1])}</td><td>${can ? `<button class="btn small" data-s="undo" data-id="${esc(e.id)}">↩ Отменить</button>` : ''}</td></tr>`;
      }
      h += `</table>`;
    }
    h += `</div>`;
    const mine = s.finds.filter(x => x.mine);
    h += `<div class="sect"><h3>👤 Отмечено «это моё»</h3><p class="note">Эти строки вы узнали и попросили больше не показывать. Если отмеченная программа изменится (другой файл, другой адрес) — она появится снова.</p>
      ${mine.length ? mine.map(x => `<div class="kv"><span>${esc(x.title)} <span class="mono">${esc(x.path || '')}</span></span><b><button class="btn small" data-s="mine" data-key="${esc(x.key)}" data-on="0">Снова проверять</button></b></div>`).join('') : '<p class="note">Пока ничего не отмечено.</p>'}</div>`;
    return h;
  },
};

document.addEventListener('toggle', e => {
  const d = e.target; if (!d.dataset || !d.dataset.det || current !== 'sec') return;
  if (d.open) Sec.open.add(d.dataset.det); else Sec.open.delete(d.dataset.det);
}, true);
document.addEventListener('change', e => {
  const c = e.target.closest('[data-sck]'); if (!c || current !== 'sec') return;
  if (c.checked) Sec.sel.add(c.dataset.sck); else Sec.sel.delete(c.dataset.sck);
  Sec.draw();
});
document.addEventListener('click', async e => {
  if (current !== 'sec') return;
  const v = e.target.closest('[data-sv]');
  if (v) { e.preventDefault(); Sec.view = v.dataset.sv; Sec.ask = ''; Sec.askOff = false; Sec.draw(); $('#v-page').scrollTop = 0; return; }
  const f = e.target.closest('[data-sf]');
  if (f) { e.preventDefault(); Sec.filter = Sec.filter === f.dataset.sf ? '' : f.dataset.sf; Sec.draw(); return; }
  const b = e.target.closest('[data-s]'); if (!b) return;
  e.preventDefault();
  const w = b.dataset.s, key = b.dataset.key;
  const go = async (path, body, msg) => { const r = await act(path, body, msg); await Sec.poll(); return r; };
  switch (w) {
    case 'audit': await go('/api/sec/audit', { admin: !!b.dataset.admin }, b.dataset.admin ? 'Windows спросит разрешение — нажмите «Да».' : ''); break;
    case 'scan': Sec.askOff = false; await go('/api/sec/scan', { kind: b.dataset.kind }, r => b.dataset.kind === 'offline' ? 'Windows спросит разрешение, затем компьютер перезагрузится.' : r && r.cancel ? '' : 'Проверка запущена. Вкладку можно закрыть.'); break;
    case 'stop': await go('/api/sec/stop', {}); break;
    case 'offask': Sec.askOff = true; Sec.draw(); break;
    case 'offno': Sec.askOff = false; Sec.draw(); break;
    case 'eicar': b.disabled = true; b.textContent = 'Проверяю…'; await go('/api/sec/eicar', {}); break;
    case 'fix': Sec.ask = key; Sec.draw(); break;
    case 'fixno': Sec.ask = ''; Sec.draw(); break;
    case 'fixyes': Sec.ask = ''; Sec.sel.delete(key); await go('/api/sec/fix', { keys: [key] }, 'Windows спросит разрешение — нажмите «Да».'); break;
    case 'fixsel': { const keys = [...Sec.sel]; Sec.sel.clear(); await go('/api/sec/fix', { keys }, 'Windows спросит разрешение — нажмите «Да».'); break; }
    case 'selnone': Sec.sel.clear(); Sec.draw(); break;
    case 'keep': Sec.kept.add(key); Sec.sel.delete(key); Sec.draw(); break;
    case 'unkeep': Sec.kept.delete(key); Sec.draw(); break;
    case 'mine': Sec.sel.delete(key); await go('/api/sec/mine', { key, on: b.dataset.on === '1' }, b.dataset.on === '1' ? 'Больше не покажу. Вернуть можно в «Журнал и карантин».' : ''); break;
    case 'mineshow': Sec.showMine = !Sec.showMine; Sec.draw(); break;
    case 'undo': await go('/api/sec/undo', { id: b.dataset.id }, 'Windows спросит разрешение — нажмите «Да».'); break;
    case 'pref': await go('/api/sec/pref', { what: b.dataset.what, on: b.dataset.on === '1' }, 'Windows спросит разрешение — нажмите «Да».'); break;
    case 'report': await act('/api/sec/report', {}, r => 'Отчёт сохранён: ' + r.path); break;
    case 'file': act('/api/sec/open', { what: 'file', key }); break;
    case 'open': act('/api/sec/open', { what: b.dataset.what }); break;
  }
});
