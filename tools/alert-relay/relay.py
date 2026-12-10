#!/usr/bin/env python3
"""Домашний посредник тревог для часов на iPad.

Каждые 10 секунд спрашивает siren.pp.ua, есть ли воздушная тревога в Винницкой
области, и отдаёт ответ iPad-у по домашней сети. Старый iPad (iOS 9) сам не может
открыть сайты тревог, а маленькую картинку с ноутбука по http открыть может.

Ответ зашифрован в размере картинки /s.bmp:
  ширина 1  — спокойно;
  ширина 2  — тревога во всей Винницкой области;
  ширина 10+N — тревога в части районов, N — битовая маска районов (см. DISTRICTS);
  ширина 4  — нет связи с сайтом тревог больше 2 минут;
  высота    — сколько минут идёт тревога, плюс 1.

Инвертор (из Home Assistant на этом же ноутбуке), картинка /p.bmp:
  ширина 1  — данных нет (не введён ключ или HA не отвечает);
  ширина 10+N — заряд аккумулятора N %, плюс 200, если есть сеть (свет);
  высота    — расход дома в ваттах / 10, плюс 1.
Сколько хватит аккумулятора при нынешней нагрузке, картинка /r.bmp:
  ширина 1 — неизвестно (нет данных или не введена ёмкость), иначе 2 + минуты (не больше 2880).
  Считается так: (заряд − 20 %) × ёмкость А·ч × 25,6 В / (средний расход за 2 мин / 0,9 КПД).
  Пока ёмкость не введена, берётся 200 А·ч (2 × 100 А·ч LiFePO4).
То же в виде JSON: /inv.json. Ключ Home Assistant вводится на странице http://localhost:8088/

Запуск: python3 relay.py   (порт 8088; другой: python3 relay.py 8099)
Проверка в браузере ноутбука: http://localhost:8088/
Учебная тревога на 3 минуты:   http://localhost:8088/test  (или /test?part)

Только стандартная библиотека Python 3, ничего ставить не нужно.
"""
import json, os, struct, sys, threading, time, urllib.parse, urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

URL = os.environ.get('RELAY_SOURCE', 'https://siren.pp.ua/api/v3/alerts')
EVERY = 10          # секунд между опросами
STALE = 120         # секунд без ответа, после которых считаем «нет связи»
REGION = 'Вінницька область'
DISTRICTS = ['Вінницький район', 'Гайсинський район', 'Жмеринський район',
             'Могилів-Подільський район', 'Тульчинський район', 'Хмільницький район']
UA = {'User-Agent': 'obmer-clock-relay/1.0 (+https://dimasbors-design.github.io/obmer/clock/)'}

HA = os.environ.get('HA_URL', 'http://127.0.0.1:8123')
INV = 'sensor.podval_esp_inverter_anern3200_invertor_'
ENT = {'pct': INV + 'battery_capacity_percent', 'load': INV + 'ac_output_active_power',
       'bat': 'sensor.inv_battery_power', 'grid': 'binary_sensor.inv_grid_present'}
DIR = os.environ.get('STATE_DIRECTORY') or os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE = os.path.join(DIR, 'ha_token')
CAP_FILE = os.path.join(DIR, 'battery_ah')
VOLT, CUTOFF, EFF = 25.6, 20, 0.9   # два LiFePO4 8S 25,6 В параллельно; инвертор отключает при 20 %; КПД
DEFAULT_AH = 200                 # 2 × 100 А·ч (EnerGO + LiTime), ~5,1 кВт·ч
hist = []                        # (время, расход) за 2 минуты, чтобы время не прыгало   # аккумулятор 24 В, инвертор отключает при 20 %, КПД инвертора
inv = {'ok_at': 0, 'pct': None, 'load': None, 'bat': None, 'grid': None, 'err': ''}

state = {'ok_at': 0, 'full': None, 'parts': {}, 'err': '', 'test_until': 0, 'test_part': False}
lock = threading.Lock()


def ms(s):
    """Время из API (UTC, ISO) в секунды. Микросекунды бывают разной длины."""
    s = (s or '').replace('Z', '+00:00')
    if '.' in s:
        head, rest = s.split('.', 1)
        i = max(rest.find('+'), rest.find('-'))
        frac, tz = (rest[:i], rest[i:]) if i >= 0 else (rest, '')
        s = head + '.' + (frac + '000000')[:6] + tz
    try:
        return datetime.fromisoformat(s).timestamp()
    except ValueError:
        return None


def start_of(r):
    air = [a for a in r.get('activeAlerts') or [] if a.get('type') == 'AIR']
    if not air:
        return None
    starts = [ms(l.get('createdAt')) for a in air for l in a.get('activeAlertLevels') or []]
    starts = [x for x in starts if x] or [ms(air[0].get('lastUpdate')) or time.time()]
    return min(starts)


def poll_once():
    data = json.load(urllib.request.urlopen(urllib.request.Request(URL, headers=UA), timeout=15))
    full, parts = None, {}
    for r in data:
        name = (r.get('regionName') or '').strip()
        st = start_of(r)
        if st is None:
            continue
        if name == REGION and r.get('regionType') == 'State':
            full = st
        elif name in DISTRICTS:
            parts[name] = st
    return full, parts


def poller():
    while True:
        try:
            full, parts = poll_once()
            with lock:
                changed = (full is None) != (state['full'] is None) or set(parts) != set(state['parts'])
                state.update(ok_at=time.time(), full=full, parts=parts, err='')
            if changed:
                print(time.strftime('%H:%M:%S'), 'ТРЕВОГА: область' if full else
                      ('ТРЕВОГА: ' + ', '.join(parts)) if parts else 'спокойно', flush=True)
        except Exception as e:
            with lock:
                state['err'] = str(e)[:200]
            print(time.strftime('%H:%M:%S'), 'нет связи:', e, flush=True)
        time.sleep(EVERY)


def ha_token():
    try:
        return open(TOKEN_FILE, encoding='utf-8').read().strip()
    except OSError:
        return ''


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def inv_poller():
    while True:
        tok = ha_token()
        if not tok:
            inv['err'] = 'не введён ключ Home Assistant'
        else:
            try:
                got = {}
                for k, e in ENT.items():
                    req = urllib.request.Request(HA + '/api/states/' + e, headers={'Authorization': 'Bearer ' + tok})
                    got[k] = json.load(urllib.request.urlopen(req, timeout=5)).get('state')
                now = time.time()
                if num(got['load']) is not None:
                    hist.append((now, num(got['load'])))
                    while hist and hist[0][0] < now - 120:
                        hist.pop(0)
                with lock:
                    inv.update(ok_at=time.time(), pct=num(got['pct']), load=num(got['load']),
                               bat=num(got['bat']), grid=got['grid'] == 'on' if got['grid'] in ('on', 'off') else None, err='')
            except Exception as ex:
                inv['err'] = str(ex)[:200]
        time.sleep(EVERY)


def battery_ah():
    try:
        return float(open(CAP_FILE, encoding='utf-8').read().strip().replace(',', '.'))
    except (OSError, ValueError):
        return DEFAULT_AH


def inv_now():
    with lock:
        v = dict(inv)
    v['fresh'] = time.time() - v['ok_at'] < 60 and v['pct'] is not None
    ah = battery_ah()
    load = sum(x for _, x in hist) / len(hist) if hist else (v['load'] or 0)
    v['ah'] = ah
    v['mins'] = None
    if v['fresh'] and ah > 0 and load > 5:
        wh = max(0, v['pct'] - CUTOFF) / 100 * ah * VOLT
        v['mins'] = int(wh / (load / EFF) * 60)
    return v


def current():
    """(код ширины, начало тревоги в секундах или None, подпись)."""
    now = time.time()
    with lock:
        s = dict(state)
    if now < s['test_until']:
        st = s['test_until'] - 180
        if s['test_part']:
            return 10 + 1, st, 'УЧЕБНАЯ тревога: Вінницький район'
        return 2, st, 'УЧЕБНАЯ тревога: вся область'
    if now - s['ok_at'] > STALE:
        return 4, None, 'нет связи с siren.pp.ua: ' + (s['err'] or 'ещё не было ответа')
    if s['full']:
        return 2, s['full'], 'ТРЕВОГА: вся Винницкая область'
    if s['parts']:
        mask = sum(1 << i for i, d in enumerate(DISTRICTS) if d in s['parts'])
        return 10 + mask, min(s['parts'].values()), 'ТРЕВОГА: ' + ', '.join(s['parts'])
    return 1, None, 'спокойно'


def bmp(w, h):
    """Однотонная 24-битная BMP-картинка w×h (серая, её никто не видит)."""
    row = (w * 3 + 3) & ~3
    pix = (b'\x80' * (w * 3)).ljust(row, b'\0') * h
    head = struct.pack('<2sIHHI', b'BM', 54 + len(pix), 0, 0, 54)
    info = struct.pack('<IiiHHIIiiII', 40, w, h, 1, 24, 0, len(pix), 2835, 2835, 0, 0)
    return head + info + pix


class H(BaseHTTPRequestHandler):
    def send(self, code, body, ctype):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path, _, query = self.path.partition('?')
        code, st, text = current()
        mins = int((time.time() - st) // 60) if st else 0
        if path == '/s.bmp':
            return self.send(200, bmp(code, max(1, min(mins + 1, 999))), 'image/bmp')
        if path == '/s.json':
            return self.send(200, json.dumps({'code': code, 'start': st, 'text': text}, ensure_ascii=False).encode(),
                             'application/json; charset=utf-8')
        if path == '/p.bmp':
            v = inv_now()
            if not v['fresh']:
                return self.send(200, bmp(1, 1), 'image/bmp')
            w = 10 + int(round(max(0, min(100, v['pct'])))) + (200 if v['grid'] else 0)
            h = 1 + int(round(max(0, min(9990, v['load'] or 0)) / 10))
            return self.send(200, bmp(w, h), 'image/bmp')
        if path == '/r.bmp':
            m = inv_now()['mins']
            return self.send(200, bmp(1 if m is None else 2 + min(m, 2880), 1), 'image/bmp')
        if path == '/inv.json':
            v = inv_now()
            return self.send(200, json.dumps({k: v[k] for k in ('fresh', 'pct', 'load', 'bat', 'grid', 'ah', 'mins', 'err')},
                                             ensure_ascii=False).encode(), 'application/json; charset=utf-8')
        if path == '/test':
            with lock:
                state['test_until'] = time.time() + 180
                state['test_part'] = 'part' in query
            return self.redirect()
        if path == '/test/stop':
            with lock:
                state['test_until'] = 0
            return self.redirect()
        if path == '/':
            since = (' с ' + time.strftime('%H:%M', time.localtime(st)) + f' ({mins} мин)') if st else ''
            color = {1: '#2a6', 2: '#d42a22', 4: '#777'}.get(code, '#f2c200')
            page = f'''<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">
<meta http-equiv="refresh" content="5"><title>Посредник тревог</title></head>
<body style="font-family:sans-serif;background:#111;color:#eee;padding:2em">
<h1 style="background:{color};padding:.5em;border-radius:.3em">{text}{since}</h1>
<p>Опрос siren.pp.ua каждые {EVERY} с. Последний удачный ответ: {time.strftime('%H:%M:%S', time.localtime(state['ok_at'])) if state['ok_at'] else 'ещё не было'}.</p>
<p><a style="color:#8cf" href="/test">Учебная тревога (вся область, 3 мин)</a> ·
<a style="color:#8cf" href="/test?part">Учебная тревога (район)</a> ·
<a style="color:#8cf" href="/test/stop">Остановить учебную</a></p>
{self.inv_html()}
</body></html>'''
            return self.send(200, page.encode(), 'text/html; charset=utf-8')
        self.send(404, b'not found', 'text/plain')

    def inv_html(self):
        v = inv_now()
        if v['fresh']:
            line = (f"Аккумулятор {v['pct']:.0f} % · расход {v['load'] or 0:.0f} Вт · "
                    + ('сеть есть' if v['grid'] else 'сети нет' if v['grid'] is False else 'сеть: ?'))
            if v['mins'] is not None:
                line += f" · хватит на {v['mins'] // 60} ч {v['mins'] % 60:02d} мин"
        else:
            line = 'Инвертор: нет данных (' + (v['err'] or 'ждём ответа') + ')'
        form = ''
        if self.local():
            form = (f'''<form method="post" action="/token" style="margin-top:1em">
Ключ Home Assistant (длинный токен):<br><input name="t" style="width:90%;font-size:1em" autocomplete="off">
<button>Сохранить</button></form>
<form method="post" action="/cap" style="margin-top:1em">
Ёмкость аккумуляторов, А·ч (при 25,6 В), сейчас: {self.cap_txt()}<br><input name="a" style="width:8em;font-size:1em" inputmode="decimal">
<button>Сохранить</button></form>
<p style="color:#999">Где взять: откройте http://localhost:8123 → внизу слева ваше имя → вкладка «Безопасность» →
«Долгосрочные токены доступа» → «Создать токен», назовите «часы», скопируйте и вставьте сюда.</p>''')
        return f'<h2 style="margin-top:1.5em">{line}</h2>' + form

    def cap_txt(self):
        a = battery_ah()
        return f'{a:g} А·ч' + ('' if os.path.exists(CAP_FILE) else ' (по умолчанию: 2 × 100 А·ч)')

    def local(self):
        return self.client_address[0] in ('127.0.0.1', '::1', '::ffff:127.0.0.1')

    def do_POST(self):
        if self.path not in ('/token', '/cap') or not self.local():
            return self.send(403, b'forbidden', 'text/plain')
        n = int(self.headers.get('Content-Length') or 0)
        q = urllib.parse.parse_qs(self.rfile.read(min(n, 10000)).decode('utf-8', 'replace'))
        if self.path == '/cap':
            a = (q.get('a', [''])[0]).strip().replace(',', '.')
            try:
                if float(a) >= 0:
                    with open(CAP_FILE, 'w', encoding='utf-8') as f:
                        f.write(a)
            except ValueError:
                pass
            return self.redirect()
        t = q.get('t', [''])[0].strip()
        if t:
            fd = os.open(TOKEN_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, 'w', encoding='utf-8') as f:
                f.write(t)
            inv['err'] = 'ключ сохранён, проверяю…'
        return self.redirect()

    def redirect(self):
        self.send_response(303)
        self.send_header('Location', '/')
        self.end_headers()

    def log_message(self, *a):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8088
    threading.Thread(target=poller, daemon=True).start()
    threading.Thread(target=inv_poller, daemon=True).start()
    print(f'Посредник тревог слушает порт {port}. Проверка: http://localhost:{port}/', flush=True)
    ThreadingHTTPServer(('0.0.0.0', port), H).serve_forever()


if __name__ == '__main__':
    main()
