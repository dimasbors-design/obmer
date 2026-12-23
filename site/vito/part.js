// «Вито 638»: поиск по номеру детали. Номер вводят руками или читают с фото прямо в телефоне, фото никуда не уходит.
// Распознаватель общий с «Я ЕМ» (../eda/vendor/tess), здесь лежат только латинские буквы и цифры (vendor/eng.traineddata.gz).
var PART = (function () {
  var worker = null, num = '', pic = null;
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); };

  function links(q, any) { // куда идти с номером
    var p = CORE.part(q, any); if (!p) return '';
    if (p.vin) return '<div class="box warn"><b>Это номер кузова, а не детали.</b> По нему продавец подберёт деталь, но сюда его вводить не нужно.</div>';
    return '<h3>Искать ' + esc(p.show) + '</h3><div class="shops">' + CORE.shops(p).map(function (s) { return '<a href="' + esc(s[1]) + '" target="_blank" rel="noopener"><b>' + s[0] + '</b><span>' + s[2] + '</span></a>'; }).join('') + '</div>' +
      '<p class="src">Сначала откройте картинки и сравните со своей деталью. Перед покупкой попросите продавца сверить по номеру кузова.</p>';
  }
  function html() {
    return '<section class="part"><h3>Найти деталь по номеру</h3><p>Номер выбит на детали или напечатан на наклейке. У Mercedes он начинается с буквы A, например A 638 730 03 35.</p>' +
      '<div class="prow"><input id="pn" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" placeholder="Номер детали" aria-label="Номер детали" value="' + esc(num) + '"><label class="btn"><input id="pf" type="file" accept="image/*">Номер с фото</label></div><div id="pp"></div><div id="pl" aria-live="polite">' + links(num, 1) + '</div></section>';
  }
  function show() { var e = document.getElementById('pl'); if (e) e.innerHTML = links(num, 1); }
  function say(t) { var e = document.getElementById('ps'); if (e) e.innerHTML = t; }

  // ---------- фото
  function simd() { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } }
  function script(u) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function reader() {
    if (worker) return worker;
    var tess = new URL('../eda/vendor/tess/', location.href).href;
    worker = script(tess + 'tesseract.min.js').then(function () {
      return Tesseract.createWorker('eng', 1, {workerPath: tess + 'worker.min.js', corePath: tess + (simd() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'), langPath: new URL('vendor/', location.href).href, gzip: true, cacheMethod: 'write'});
    }).then(function (w) { return w.setParameters({tessedit_char_whitelist: '0123456789ABCDEFGHKLMNPRSTVWXYZ -./', tessedit_pageseg_mode: '6'}).then(function () { return w; }); });
    worker.catch(function () { worker = null; });
    return worker;
  }
  function open(file) {
    var box = document.getElementById('pp'), img = new Image();
    box.innerHTML = '<p id="ps" class="src" aria-live="polite">Открываю фото…</p>';
    img.onload = function () {
      pic = img; var c = document.createElement('canvas'), k = Math.min(1, 1400 / img.width); c.id = 'pc'; c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      box.innerHTML = '<p id="ps" aria-live="polite"><b>Нажмите на номер на фото.</b> Программа прочитает его. Наклейку читает хорошо, а выбитый на металле номер обычно нет, его введите руками.</p>'; box.appendChild(c); URL.revokeObjectURL(img.src);
    };
    img.onerror = function () { say('Это фото не открылось. Попробуйте другое.'); };
    img.src = URL.createObjectURL(file);
  }
  function read(x, y) { // x, y — доли ширины и высоты: берём полосу вокруг нажатия и увеличиваем
    var w = Math.max(240, pic.width * .5), h = Math.min(pic.height, w * .3); w = Math.min(w, pic.width);
    var l = Math.min(pic.width - w, Math.max(0, x * pic.width - w / 2)), t = Math.min(pic.height - h, Math.max(0, y * pic.height - h / 2));
    var c = document.createElement('canvas'), k = 1300 / w; c.width = 1300; c.height = Math.round(h * k); c.getContext('2d').drawImage(pic, l, t, w, h, 0, 0, c.width, c.height);
    var m = document.getElementById('pc'), g = m.getContext('2d'); g.drawImage(pic, 0, 0, m.width, m.height); g.strokeStyle = '#ffb020'; g.lineWidth = m.width / 130; g.strokeRect(l / pic.width * m.width, t / pic.height * m.height, w / pic.width * m.width, h / pic.height * m.height);
    say('Читаю… Первый раз дольше: программа чтения весит 7 МБ.');
    reader().then(function (r) { return r.recognize(c, {}, {text: true, blocks: true}); }).then(function (r) {
      var lines = []; (r.data.blocks || []).forEach(function (b) { b.paragraphs.forEach(function (p) { p.lines.forEach(function (n) { lines.push(n.words.filter(function (q) { return q.confidence > 55; }).map(function (q) { return q.text; }).join(' ')); }); }); });
      var f = CORE.partsIn(lines);
      say(f.length ? '<b>Прочитано. Нажмите свой номер и сверьте каждую цифру с фото:</b><span class="chips">' + f.map(function (n) { return '<button class="chip" data-pn="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</span>' : '<b>Номер не прочитался.</b> Нажмите точнее на середину номера или введите его руками, вот это место крупно:');
      if (!f.length) { c.className = 'crop'; document.getElementById('ps').appendChild(c); }
    }, function () { say('<b>Программа чтения не загрузилась.</b> Первый раз ей нужен интернет. Введите номер руками, глядя на фото.'); });
  }
  document.addEventListener('input', function (e) { if (e.target.id === 'pn') { num = e.target.value; show(); } });
  document.addEventListener('change', function (e) { if (e.target.id === 'pf' && e.target.files[0]) { open(e.target.files[0]); e.target.value = ''; } });
  document.addEventListener('click', function (e) {
    if (e.target.id === 'pc') { var r = e.target.getBoundingClientRect(); return read((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }
    if (e.target.dataset && e.target.dataset.pn) { num = document.getElementById('pn').value = e.target.dataset.pn; show(); }
  });
  return {html: html, links: links};
})();
