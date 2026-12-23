// Рисунки деталей: свои, нарисованы кодом (чужих картинок и сканов тут нет). Поле рисунка 96×56.
var ART = (function () {
  var defs = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
    [['mt', '#f4f7f8', '#aeb9be', '#5f6b71'], ['mh', '#cfd8dc', '#8b979d', '#475157'], ['dk', '#5a666c', '#333c41', '#171d20'], ['cu', '#ffd9a8', '#cf8a45', '#7a4516'], ['br', '#ffe9a6', '#d2a63a', '#80601a'],
     ['rd', '#ff8f80', '#d4382c', '#7d1510'], ['bl', '#9fd0ff', '#2f7fd0', '#123f74'], ['gn', '#a9ecb8', '#2fa257', '#125a2c'], ['rs', '#d9a183', '#8d5539', '#472616'], ['yl', '#ffe68a', '#f0b400', '#946a00'], ['wh', '#ffffff', '#dfe5e8', '#a4aeb3']]
      .map(function (g) {
        return '<linearGradient id="v' + g[0] + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + g[1] + '"/><stop offset=".45" stop-color="' + g[2] + '"/><stop offset="1" stop-color="' + g[3] + '"/></linearGradient>' +
          '<linearGradient id="h' + g[0] + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + g[2] + '"/><stop offset=".3" stop-color="' + g[1] + '"/><stop offset="1" stop-color="' + g[3] + '"/></linearGradient>';
      }).join('') + '</defs></svg>';
  function r(x, y, w, h, f, q, s) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (q === undefined ? 2 : q) + '" fill="' + (f.length === 3 ? 'url(#' + f + ')' : f) + '"' + (s || ' stroke="#0b1012" stroke-width=".8"') + '/>'; }
  function c(x, y, q, f, s) { return '<circle cx="' + x + '" cy="' + y + '" r="' + q + '" fill="' + (f.length === 3 ? 'url(#' + f + ')' : f) + '"' + (s || ' stroke="#0b1012" stroke-width=".8"') + '/>'; }
  function p(d, f, s) { return '<path d="' + d + '" fill="' + (f.length === 3 ? 'url(#' + f + ')' : f) + '"' + (s || ' stroke="#0b1012" stroke-width=".8" stroke-linejoin="round"') + '/>'; }
  function l(d, col, w) { return '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>'; }
  function gear(x, y, q, n, f) { // звёздочка
    var a = [], i, t; for (i = 0; i < n * 4; i++) { t = i * Math.PI / (n * 2); a.push((x + Math.cos(t) * (i % 4 < 2 ? q : q * .84)).toFixed(1) + ' ' + (y + Math.sin(t) * (i % 4 < 2 ? q : q * .84)).toFixed(1)); }
    return p('M' + a.join('L') + 'Z', f) + c(x, y, q * .52, 'vdk') + c(x, y, q * .2, 'vmt');
  }
  function ribs(x, y, w, h, n) { var s = '', i; for (i = 1; i < n; i++) s += 'M' + (x + w * i / n) + ' ' + y + 'v' + h; return l(s, 'rgba(10,16,18,.45)', 1); }
  function hex(x, y, w, h, f) { return r(x, y, w, h, f, 1) + l('M' + (x + w * .3) + ' ' + y + 'v' + h + 'M' + (x + w * .7) + ' ' + y + 'v' + h, 'rgba(10,16,18,.4)', .8); }
  function thread(x, y, w, h) { var s = '', i; for (i = 0; i < w; i += 2.4) s += 'M' + (x + i) + ' ' + y + 'l1.4 ' + h; return r(x, y, w, h, 'vmt', 1) + l(s, 'rgba(10,16,18,.5)', .7); }
  // датчик: наконечник слева, резьба, гайка, разъём с проводом
  function sensor(col, tip) { return (tip || r(12, 24, 14, 8, 'vmt', 3)) + thread(26, 21, 16, 14) + hex(42, 17, 12, 22, 'vbr') + r(54, 20, 20, 16, 'vdk', 3) + r(70, 22, 8, 12, col, 2) + l('M78 26h9M78 30h9', '#20c36b', 1.6); }
  function solenoid(col) { return r(32, 20, 32, 26, 'hdk', 4) + ribs(32, 20, 32, 26, 6) + r(38, 10, 20, 11, col, 2) + l('M44 10V4M52 10V4', '#20c36b', 1.6) + r(16, 27, 17, 7, 'vmt', 2) + r(63, 27, 17, 7, 'vmt', 2) + r(44, 45, 8, 8, 'vmt', 2); }
  function converter(col) { return r(26, 17, 40, 24, 'vdk', 5) + r(30, 21, 32, 8, col, 2) + r(66, 20, 16, 5, 'vwh', 2) + r(66, 31, 16, 5, 'vwh', 2) + r(10, 26, 17, 5, 'vwh', 2) + r(38, 8, 16, 10, 'vdk', 2) + l('M43 8V3M49 8V3', '#20c36b', 1.6) + l('M34 36h24', 'rgba(255,255,255,.25)', 1.4); }
  function pedal(col) { return l('M34 6C38 22 46 30 52 38', '#8b979d', 7) + l('M34 6C38 22 46 30 52 38', '#d9e1e4', 2.4) + p('M42 42l24-12 6 10-24 12Z', 'vdk') + l('M49 43l14-7M52 47l14-7', '#90a0a7', 1.6) + r(14, 8, 22, 15, col, 3) + l('M14 13H5M14 18H5', '#20c36b', 1.6); }
  function cam(lobes) { return r(6, 25, 84, 7, 'vmt', 3) + lobes.map(function (x, i) { return '<ellipse cx="' + x + '" cy="' + (28 + (i % 2 ? 5 : -5)) + '" rx="4.4" ry="13" fill="url(#vmh)" stroke="#0b1012" stroke-width=".8"/>'; }).join('') + gear(82, 28, 12, 12, 'vmt'); }
  function relay(col) { return p('M28 14l8-7h34l-8 7Z', 'vmh') + p('M62 14l8-7v27l-8 7Z', 'vdk') + r(28, 14, 34, 27, col, 2) + l('M33 21h14M33 26h22', 'rgba(255,255,255,.55)', 1.6) + [32, 40, 48, 56].map(function (x) { return r(x, 41, 3.4, 9, 'vbr', 1); }).join(''); }
  var A = {
    tank: p('M12 20q0-6 6-6h54q12 0 12 12v14q0 6-6 6H18q-6 0-6-6Z', 'vdk') + l('M16 26h62', 'rgba(255,255,255,.18)', 1.5) + p('M15 32h66v8q0 4-4 4H19q-4 0-4-4Z', 'vyl', ' opacity=".85"') + r(26, 8, 16, 7, 'vmh', 2) + l('M34 8V3H52', '#ffb020', 2.6) + r(66, 9, 10, 6, 'vmt', 2),
    filter: r(33, 14, 30, 36, 'hmt', 4) + r(33, 24, 30, 14, 'hwh', 0) + l('M37 28h16M37 32h12', '#5f6b71', 1.4) + r(30, 10, 36, 7, 'vdk', 2) + r(38, 4, 6, 7, 'vmt', 1) + r(53, 4, 6, 7, 'vmt', 1) + l('M41 5V2H20M56 5V2h20', '#ffb020', 2.6),
    preheat: r(30, 22, 36, 18, 'vdk', 5) + c(48, 31, 6, 'vrd') + l('M45 34q3-6 6 0', '#fff', 1.2) + r(14, 26, 17, 6, 'vmt', 2) + r(65, 24, 17, 6, 'vmt', 2) + r(42, 39, 12, 11, 'vmt', 2) + r(42, 12, 12, 11, 'vmt', 2),
    lpump: r(22, 12, 52, 34, 'vmh', 8) + c(39, 29, 11, 'vdk') + c(57, 29, 11, 'vdk') + gear(39, 29, 9, 9, 'vmt') + gear(57, 29, 9, 9, 'vmt') + r(8, 25, 15, 7, 'vmt', 2) + r(73, 25, 15, 7, 'vmt', 2),
    y75: solenoid('vrd'), y74: solenoid('vbl'),
    hpump: c(46, 30, 17, 'vmh') + [0, 120, 240].map(function (a) { return '<g transform="rotate(' + a + ' 46 30)">' + r(38, 5, 16, 14, 'hmt', 2) + r(41, 1.5, 10, 5, 'hmh', 1) + '</g>'; }).join('') + c(46, 30, 11, 'vmt') + c(46, 30, 5, 'vdk') + r(64, 22, 14, 10, 'vdk', 2) + l('M78 25h9M78 29h9', '#20c36b', 1.6),
    rail: r(6, 22, 84, 13, 'vmt', 6) + [20, 36, 52, 68].map(function (x) { return r(x, 34, 7, 8, 'hmh', 1) + l('M' + (x + 3.5) + ' 42v9', '#c9d2d6', 3); }).join('') + r(2, 24, 8, 9, 'vbr', 1) + r(84, 21, 9, 15, 'vbl', 2) + l('M12 25.5h70', '#fff', 1),
    inj: r(40, 14, 16, 18, 'hmt', 2) + r(37, 4, 22, 11, 'hdk', 3) + l('M59 8h12M59 12h12', '#20c36b', 1.6) + r(25, 17, 16, 6, 'vmt', 2) + r(43, 31, 10, 12, 'hmh', 1) + p('M44 43h8l-2.4 8h-3.2Z', 'vcu') + l('M46 52l-6 4M48 52v4M50 52l6 4', '#ffb020', 1.4),
    b66: sensor('vbl'), b30: sensor('vyl'), b63: sensor('vwh', r(6, 26, 20, 4, 'vmt', 2)), b60: sensor('vgn', r(9, 25, 17, 6, 'vbr', 3)),
    b48: r(20, 22, 26, 13, 'vdk', 3) + r(12, 24, 9, 9, 'vmt', 1) + r(44, 14, 14, 28, 'vdk', 4) + c(51, 36, 2.6, 'vmt') + r(58, 20, 16, 12, 'vdk', 2) + l('M74 23h13M74 26h13M74 29h13', '#20c36b', 1.4),
    b73: gear(25, 30, 22, 22, 'vmh') + r(54, 20, 20, 14, 'vdk', 3) + r(47, 23, 8, 8, 'vmt', 1) + r(60, 12, 9, 9, 'vdk', 2) + l('M74 25h16M74 29h16', '#20c36b', 1.6),
    b10: c(48, 24, 15, 'vdk') + c(48, 24, 9, 'vmh') + r(45, 36, 6, 18, 'hmt', 2) + r(63, 19, 14, 10, 'vdk', 2) + l('M77 22h10M77 26h10', '#20c36b', 1.6) + p('M48 17c4 5 5 7 5 9a5 5 0 0 1-10 0c0-2 1-4 5-9Z', '#f0b400'),
    b35: r(24, 16, 44, 26, 'vdk', 4) + r(30, 21, 32, 9, 'vbl', 2) + c(28, 38, 2.4, 'vmt') + c(64, 38, 2.4, 'vmt') + r(10, 26, 15, 6, 'vwh', 2) + r(68, 22, 12, 13, 'vdk', 2) + l('M80 25h9M80 28.5h9M80 32h9', '#20c36b', 1.4),
    airf: p('M12 18l10-8h54l-10 8Z', 'vmh') + p('M66 18l10-8v28l-10 9Z', 'vdk') + r(12, 18, 54, 29, 'vdk', 2) + r(17, 23, 44, 19, 'vyl', 1) + ribs(17, 23, 44, 19, 14) + r(2, 28, 11, 10, 'vmh', 2),
    b39: r(8, 18, 80, 26, 'vdk', 4) + r(8, 14, 8, 34, 'vmh', 2) + r(80, 14, 8, 34, 'vmh', 2) + '<ellipse cx="34" cy="31" rx="7" ry="10" fill="#0e1417" stroke="#8b979d"/>' + l('M29 27h10M28 31h12M29 35h10', '#ff9d3c', 1) + r(46, 6, 22, 15, 'vdk', 2) + r(50, 9, 14, 6, 'vrd', 1) + l('M68 10h12V3', '#20c36b', 1.6),
    turbo: p('M52 8h30v13H66A19 19 0 1 1 47 9Z', 'vmt') + c(46, 29, 12.5, 'vdk') + [0, 45, 90, 135, 180, 225, 270, 315].map(function (a) { return '<path transform="rotate(' + a + ' 46 29)" d="M46 29q3-6 0-11.4" fill="none" stroke="#dfe6e9" stroke-width="1.9"/>'; }).join('') + c(46, 29, 3, 'vmt') + p('M10 22h16v16H10Z', 'vrs') + r(6, 20, 5, 20, 'vrs', 1),
    turboact: c(38, 24, 17, 'vbr') + c(38, 24, 11, 'vmh') + r(34, 4, 8, 5, 'vwh', 1) + r(53, 21, 28, 5, 'vmt', 2) + c(83, 23.5, 5, 'vmh') + c(83, 23.5, 2, '#0e1417') + r(30, 40, 16, 7, 'vdk', 1),
    cooler: r(18, 10, 60, 36, 'vmh', 1) + l('M20 16h56M20 21h56M20 26h56M20 31h56M20 36h56M20 41h56', '#2d363a', 1.6) + ribs(18, 10, 60, 36, 18) + r(9, 8, 10, 40, 'hmt', 3) + r(77, 8, 10, 40, 'hmt', 3) + r(3, 34, 8, 10, 'vdk', 2) + r(85, 12, 8, 10, 'vdk', 2),
    intake: r(8, 10, 80, 15, 'vmh', 7) + [16, 34, 52, 70].map(function (x) { return p('M' + x + ' 24h11q1 12-3 22h-10q3-10 2-22Z', 'hmt'); }).join('') + l('M14 14h68', '#fff', 1.2) + r(2, 12, 8, 11, 'vdk', 2),
    egr: p('M30 10q18-9 36 0v7H30Z', 'vbr') + r(28, 16, 40, 5, 'vmh', 1) + r(38, 21, 20, 13, 'hmt', 2) + p('M24 34h48v14H24Z', 'vrs') + c(48, 41, 5, '#1a1210') + r(44, 3, 8, 4, 'vwh', 1) + r(12, 36, 13, 10, 'vrs', 1) + r(71, 36, 13, 10, 'vrs', 1),
    exh: r(10, 34, 76, 13, 'vrs', 6) + [14, 32, 50, 68].map(function (x) { return p('M' + x + ' 10h13q0 12-1 26h-11q-1-14-1-26Z', 'hrs') + r(x - 2, 7, 17, 5, 'vmh', 1); }).join('') + r(40, 45, 18, 8, 'vrs', 1),
    cyl: r(8, 8, 80, 42, 'vmh', 4) + [12, 31, 50, 69].map(function (x, i) { return r(x, 12, 15, 30, '#11181b', 1) + r(x + 1, i % 2 ? 26 : 15, 13, 11, 'hmt', 1) + l('M' + (x + 1) + ' ' + (i % 2 ? 29 : 18) + 'h13', '#39444a', 1) + l('M' + (x + 7.5) + ' ' + (i % 2 ? 37 : 26) + 'V46', '#c2ccd0', 3); }).join('') + r(4, 48, 88, 5, 'vdk', 2),
    vpump: c(44, 29, 19, 'vmh') + c(44, 29, 13, 'vdk') + l('M35 20L53 38', '#dfe6e9', 4) + c(44, 29, 5, 'vmt') + r(62, 22, 22, 8, 'vmt', 3) + c(29, 15, 2.6, 'vmt') + c(29, 43, 2.6, 'vmt') + c(59, 43, 2.6, 'vmt'),
    y84: converter('vgn'), y85: converter('vrd'), y83: converter('vyl'),
    booster: p('M30 8q16-6 24 0l6 20-6 20q-8 6-24 0-10-20 0-40Z', 'vdk') + l('M36 10q-6 18 0 36', 'rgba(255,255,255,.25)', 1.5) + r(58, 21, 26, 13, 'vmh', 3) + r(64, 12, 16, 10, 'vwh', 2) + r(8, 26, 20, 4, 'vmt', 2) + r(38, 2, 7, 8, 'vwh', 1),
    b71: pedal('vgn'), s105: pedal('vbl'), b18: pedal('vrd'),
    a53: r(14, 8, 68, 34, 'vmt', 3) + l('M18 13h60M18 18h60M18 23h60M18 28h60', 'rgba(10,16,18,.35)', 1.4) + r(18, 40, 26, 11, 'vdk', 2) + r(50, 40, 28, 11, 'vdk', 2) + l('M22 51v5M27 51v5M32 51v5M37 51v5', '#20c36b', 1.6) + l('M55 51v5M61 51v5M67 51v5M73 51v5', '#ff4d43', 1.6) + r(36, 15, 24, 14, 'vwh', 1) + l('M40 20h16M40 24h11', '#5f6b71', 1.4),
    batt: p('M14 16l8-7h60l-8 7Z', 'vmh') + p('M74 16l8-7v30l-8 8Z', 'vdk') + r(14, 16, 60, 31, 'vdk', 2) + r(14, 26, 60, 12, 'vbl', 0) + r(23, 6, 9, 8, 'vrd', 1) + r(60, 6, 9, 8, 'vmh', 1) + l('M24 32h8M28 28v8', '#fff', 2) + l('M57 32h8', '#fff', 2),
    fuses: r(10, 6, 76, 45, 'vdk', 4) + ['vrd', 'vbl', 'vyl', 'vbr', 'vgn', 'vwh', 'vbl', 'vrd', 'vyl', 'vrs', 'vgn', 'vbl'].map(function (f, i) { return r(15 + (i % 6) * 11.6, 11 + (i > 5 ? 19 : 0), 8, 14, f, 1.5) + r(17 + (i % 6) * 11.6, 13 + (i > 5 ? 19 : 0), 4, 5, 'rgba(255,255,255,.5)', 1, ''); }).join(''),
    k6: relay('vbl'), k1: relay('vdk'), a15: r(16, 12, 64, 28, 'vdk', 4) + l('M34 32v-8q3-5 6 0v8q3 5 6 0v-8q3-5 6 0v8q3 5 6 0v-8', '#ff9d3c', 2.4) + r(24, 39, 48, 8, 'vmh', 2) + l('M30 47v7M40 47v7M50 47v7M60 47v7', '#ff4d43', 2),
    ign: c(32, 28, 17, 'vmh') + c(32, 28, 11, 'vdk') + r(30, 20, 4, 16, '#0b1012', 1) + r(46, 25, 16, 5, 'vmt', 1) + p('M60 16h22q6 0 6 6v12q0 6-6 6H60q-4-12 0-24Z', 'vdk') + c(80, 28, 3, 'vmt') + l('M66 22h8M66 28h6M66 34h8', '#90a0a7', 1.6),
    starter: r(24, 22, 48, 25, 'vmh', 6) + ribs(34, 22, 32, 25, 5) + r(34, 7, 34, 14, 'vmt', 5) + r(68, 10, 9, 8, 'vrd', 1) + p('M24 20L12 14v36l12-6Z', 'vmt') + gear(11, 34, 8, 9, 'vbr') + l('M77 14h12', '#ff4d43', 3),
    alt: c(44, 29, 21, 'vmh') + [0, 40, 80, 120, 160, 200, 240, 280, 320].map(function (a) { return '<rect transform="rotate(' + a + ' 44 29)" x="42" y="11" width="4" height="9" rx="2" fill="#1a2225"/>'; }).join('') + c(44, 29, 9, 'vmt') + c(44, 29, 3.4, 'vdk') + r(66, 24, 14, 11, 'vdk', 2) + l('M80 29h10', '#ff4d43', 3),
    glow: r(8, 25, 30, 5, 'vrs', 2) + l('M9 27.5h20', '#ff8a3c', 3) + thread(38, 22, 20, 11) + hex(58, 19, 11, 17, 'vmt') + r(69, 24, 8, 7, 'vbr', 1) + l('M77 27.5h12', '#ff4d43', 2.4) + l('M12 19q3-4 0-8M20 19q3-4 0-8', '#ff9d3c', 1.6),
    r41: p('M10 40q0-22 22-22h54v12H34q-10 0-10 10v8H10Z', 'vdk') + r(48, 12, 24, 22, 'vcu', 3) + l('M52 28v-8q2.5-4 5 0v8q2.5 4 5 0v-8q2.5-4 5 0v8', '#7d1510', 1.8) + l('M56 12V4M64 12V4', '#ff4d43', 2),
    a25: r(12, 18, 40, 28, 'vdk', 4) + c(32, 32, 8, 'vbl') + r(30, 31, 4, 8, '#fff', 1, '') + c(32, 30, 3, '#fff', '') + l('M58 24q6 8 0 16M64 20q9 12 0 24', '#4bb4ff', 2) + r(74, 22, 16, 20, 'vdk', 4) + c(82, 29, 3, 'vmt'),
    p15: p('M6 44V26Q6 8 26 8h44q20 0 20 18v18Z', 'vdk') + c(29, 29, 14, '#0b1114', ' stroke="#8b979d" stroke-width="1.4"') + c(67, 29, 14, '#0b1114', ' stroke="#8b979d" stroke-width="1.4"') + l('M29 29l-8-7', '#ff4d43', 2) + l('M67 29l7-9', '#ff4d43', 2) + l('M20 37l2-2M17 29h3M29 17v3M38 37l-2-2M58 37l2-2M55 29h3M67 17v3M76 37l-2-2', '#fff', 1.2) + c(48, 38, 2.4, '#ffb020', '') + c(48, 30, 2.4, '#20c36b', ''),
    diag: p('M14 14h68l-7 28H21Z', 'vdk') + [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return r(23 + i * 6.6, 20, 3.4, 6, 'vbr', 1) + r(25 + i * 6, 31, 3.4, 6, 'vbr', 1); }).join('') + l('M48 42v12', '#8b979d', 5),
    abs: r(14, 12, 34, 34, 'vmt', 3) + [21, 32, 43].map(function (x) { return c(x - 1, 8, 4, 'vmh'); }).join('') + r(48, 14, 22, 30, 'vdk', 3) + r(70, 20, 12, 18, 'vdk', 2) + c(26, 29, 8, 'vdk') + l('M82 25h8M82 29h8M82 33h8', '#ff5fb4', 1.6),
    crank: r(4, 26, 88, 7, 'vmt', 2) + [16, 34, 52, 70].map(function (x, i) { return i % 2 ? r(x, 8, 5, 26, 'hmh', 2) + r(x + 8, 8, 5, 26, 'hmh', 2) + r(x + 3, 9, 8, 7, 'vmt', 1) : r(x, 25, 5, 26, 'hmh', 2) + r(x + 8, 25, 5, 26, 'hmh', 2) + r(x + 3, 43, 8, 7, 'vmt', 1); }).join('') + r(86, 10, 6, 38, 'hmt', 1),
    chain: '<rect x="12" y="11" width="72" height="34" rx="17" fill="none" stroke="#aeb9be" stroke-width="6"/><rect x="12" y="11" width="72" height="34" rx="17" fill="none" stroke="#1a2225" stroke-width="3" stroke-dasharray="3 3.5"/>' + gear(29, 28, 13, 12, 'vmt') + gear(67, 28, 13, 12, 'vmt'),
    camin: cam([14, 26, 38, 50, 62]), camex: cam([18, 30, 42, 54, 66]), idler: gear(48, 28, 25, 20, 'vmt'),
    belt: '<path d="M22 12h50a16 16 0 0 1 0 32H22a10 16 0 0 1 0-32Z" fill="none" stroke="#4a585e" stroke-width="8"/><path d="M22 12h50a16 16 0 0 1 0 32H22a10 16 0 0 1 0-32Z" fill="none" stroke="#1a2225" stroke-width="1.4"/>' + c(70, 28, 11, 'vmt') + c(70, 28, 4, 'vdk') + c(24, 28, 9, 'vmt') + c(24, 28, 3, 'vdk')
  };
  return {defs: defs, svg: function (id) { return '<svg class="art" viewBox="0 0 96 56" aria-hidden="true">' + (A[id] || '') + '</svg>'; }, has: function (id) { return !!A[id]; }};
})();
if (typeof module !== 'undefined') module.exports = ART;
