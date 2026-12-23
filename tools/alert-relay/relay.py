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
То же в виде JSON: /inv.json. Ключ Home Assistant вводится на странице http://localhost:8088/setup

График отключений света: /power.json (для панели Redmi) и /power.png (то же самое байтами в пикселях, для iPad).
  Главный источник — личный кабинет «е‑Світло» (vn.e-svitlo.com.ua): он сам называет очередь адреса.
  Запасной — открытые данные Світлобот для той же очереди. Опрос раз в 10 минут.
  Логин и пароль кабинета вводятся на http://localhost:8088/setup и лежат только на этом ноутбуке.

Запуск: python3 relay.py   (порт 8088; другой: python3 relay.py 8099)
Проверка в браузере ноутбука: http://localhost:8088/
Учебная тревога на 3 минуты:   http://localhost:8088/test  (или /test?part)

Только стандартная библиотека Python 3, ничего ставить не нужно.
"""
import html, http.cookiejar, json, os, re, struct, sys, threading, time, urllib.error, urllib.parse, urllib.request, zlib
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

URL = os.environ.get('RELAY_SOURCE', 'https://siren.pp.ua/api/v3/alerts')
EVERY = int(os.environ.get('RELAY_EVERY', 10))   # секунд между опросами
STALE = 120         # секунд без ответа, после которых считаем «нет связи»
REGION = 'Вінницька область'
DISTRICTS = ['Вінницький район', 'Гайсинський район', 'Жмеринський район',
             'Могилів-Подільський район', 'Тульчинський район', 'Хмільницький район']
UA = {'User-Agent': 'obmer-clock-relay/1.0 (+https://dimasbors-design.github.io/obmer/clock/)'}

HA = os.environ.get('HA_URL', 'http://127.0.0.1:8123')
INV = 'sensor.podval_esp_inverter_anern3200_invertor_'
ENT = {'pct': INV + 'battery_capacity_percent', 'load': INV + 'ac_output_active_power',
       'bat': 'sensor.inv_battery_power', 'grid': 'binary_sensor.inv_grid_present'}
# Когда инвертор молчит, Home Assistant держит последние цифры. Живой инвертор всё время чуть меняет хотя бы
# одно из этих чисел; если 5 минут не меняется ни одно, считаем, что он не отвечает.
PULSE = [INV + x for x in ('ac_output_voltage', 'battery_voltage', 'grid_voltage')]
SILENT = 300
DIR = os.environ.get('STATE_DIRECTORY') or os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE = os.path.join(DIR, 'ha_token')
CAP_FILE = os.path.join(DIR, 'battery_ah')
VOLT, CUTOFF, EFF = 25.6, 20, 0.9   # два LiFePO4 8S 25,6 В параллельно; инвертор отключает при 20 %; КПД
DEFAULT_AH = 200                 # 2 × 100 А·ч (EnerGO + LiTime), ~5,1 кВт·ч
hist = []                        # (время, расход) за 2 минуты, чтобы время не прыгало   # аккумулятор 24 В, инвертор отключает при 20 %, КПД инвертора
inv = {'ok_at': 0, 'seen': 0, 'pct': None, 'load': None, 'bat': None, 'grid': None, 'err': ''}

CAB = os.environ.get('ESVITLO_URL', 'https://vn.e-svitlo.com.ua').rstrip('/')
SVB = os.environ.get('SVITLOBOT_URL', 'https://raw.githubusercontent.com/Svitlobot-official/timetables/main/vinnytsia/')
CAB_FILE = os.path.join(DIR, 'esvitlo')        # логин и пароль кабинета, права 600
QUEUE_FILE = os.path.join(DIR, 'queue')        # последняя известная очередь
DEFAULT_QUEUE = '6.1'
POWER_EVERY = int(os.environ.get('POWER_EVERY', 600))
PUA = {'User-Agent': 'home-power-schedule/1', 'Accept-Language': 'uk'}
power = {'data': None, 'cab': 'кабинет не подключён', 'bad': None, 'ok_at': 0}
power_wake = threading.Event()                 # разбудить опрос сразу после сохранения настроек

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
                got, seen = {}, 0
                for k, e in list(ENT.items()) + [(e, e) for e in PULSE]:
                    req = urllib.request.Request(HA + '/api/states/' + e, headers={'Authorization': 'Bearer ' + tok})
                    try:
                        d = json.load(urllib.request.urlopen(req, timeout=5))
                    except urllib.error.HTTPError as ex:
                        if k in ENT or ex.code != 404:
                            raise
                        continue   # такого датчика нет, не страшно
                    got[k] = d.get('state')
                    if num(d.get('state')) is not None:
                        seen = max(seen, ms(d.get('last_updated')) or 0)
                now = time.time()
                if num(got['load']) is not None:
                    hist.append((now, num(got['load'])))
                    while hist and hist[0][0] < now - 120:
                        hist.pop(0)
                with lock:
                    inv.update(ok_at=time.time(), seen=seen, pct=num(got['pct']), load=num(got['load']),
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
    silent = time.time() - v['seen'] > SILENT
    v['fresh'] = time.time() - v['ok_at'] < 60 and v['pct'] is not None and not silent
    if silent and v['ok_at'] and not v['err']:
        v['err'] = 'инвертор не отвечает'
    if not v['fresh']:
        v.update(pct=None, load=None, bat=None, grid=None)
    ah = battery_ah()
    load = sum(x for _, x in hist) / len(hist) if hist else (v['load'] or 0)
    v['ah'] = ah
    v['mins'] = None
    if v['fresh'] and ah > 0 and load > 5:
        wh = max(0, v['pct'] - CUTOFF) / 100 * ah * VOLT
        v['mins'] = int(wh / (load / EFF) * 60)
    return v


# ---------- график отключений света ----------
class CabinetError(Exception):
    """Кабинет ответил, но графика не дал. stop=True: до смены пароля больше не спрашивать."""
    def __init__(self, text, stop=False):
        super().__init__(text)
        self.stop = stop


def is_queue(q):
    return isinstance(q, str) and re.fullmatch(r'[1-9]\d?\.[1-9]', q) is not None


def queue_now():
    try:
        q = open(QUEUE_FILE, encoding='utf-8').read().strip()
    except OSError:
        q = ''
    return q if is_queue(q) else DEFAULT_QUEUE


def save_private(path, text):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(text)


def cab_login():
    """(логин, пароль) или None."""
    try:
        d = json.load(open(CAB_FILE, encoding='utf-8'))
        return (d['login'], d['password']) if d.get('login') and d.get('password') else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


class Cabinet:
    """Личный кабинет е‑Світло. Вход хранится в памяти, заново входим, только когда он истёк.
    Порядок запросов такой же, как в открытом проекте happaro/svitlo-cabinet-mirror."""
    def __init__(self, login, password):
        self.cred = (login, password)
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.acc = None

    def call(self, path, fields=None):
        data = urllib.parse.urlencode(fields).encode() if fields is not None else None
        try:
            with self.opener.open(urllib.request.Request(CAB + path, data=data, headers=PUA), timeout=90) as r:
                text = r.read(3000000).decode('utf-8', 'replace')
        except urllib.error.HTTPError as e:
            text = e.read(20000).decode('utf-8', 'replace')
            if not self.wall(text):
                raise CabinetError('кабинет ответил ошибкой %d' % e.code) from None
        except OSError as e:
            raise CabinetError('кабинет не отвечает (%s)' % type(getattr(e, 'reason', e)).__name__) from None
        if self.wall(text):   # проверку «вы не робот» не обходим, просто берём запасной источник
            raise CabinetError('кабинет просит проверку браузера')
        return text

    @staticmethod
    def wall(text):
        return 'Just a moment' in text[:20000] or 'cf-chl' in text[:20000]

    def enter(self):
        self.call('/registr_all_user/login_all_user', {'email': self.cred[0], 'password': self.cred[1]})
        page = self.call('/account_household')
        if 'name="password"' in page:
            raise CabinetError('логин или пароль не подошли', stop=True)
        m = re.search(r'account_household/[a-z_]+\?a=(\d+)', page)
        if not m:
            raise CabinetError('в кабинете нет лицевого счёта', stop=True)
        self.acc = m.group(1)

    def schedule(self):
        for fresh in (self.acc is None, True):
            if fresh:
                self.enter()
            try:   # вход мог истечь: тогда ошибка здесь не страшна, войдём заново
                d = json.loads(self.call('/ip_cabinet/restfull_api/improvise/api_main/get_user_disconnections_image_api.json',
                                         {'mobile_v': 'true', 'a': self.acc})).get('data')
            except (ValueError, AttributeError):
                d = None
            except CabinetError:
                if fresh:
                    raise
                d = None
            if isinstance(d, dict) and d.get('date_today'):
                return d
        raise CabinetError('кабинет не показал график')


def to_min(t):
    m = re.fullmatch(r'(\d{1,2}):(\d{2})(?::\d{2})?', str(t or '').strip())
    v = int(m.group(1)) * 60 + int(m.group(2)) if m else None
    return 1440 if v == 1439 else v


def to_slots(spans):
    """[(начало, конец) в минутах] → 24 часа: 0 свет есть, 1 нет, 2 нет первые полчаса, 3 нет вторые полчаса."""
    half = [any(a < (i + 1) * 30 and b > i * 30 for a, b in spans) for i in range(48)]
    return [1 if half[2 * h] and half[2 * h + 1] else 2 if half[2 * h] else 3 if half[2 * h + 1] else 0 for h in range(24)]


def cab_days(d):
    """Ответ кабинета → (очередь или None, {дата: часы}). День без опубликованного графика не попадает."""
    q, days = d.get('cherga_n'), {}
    for x in (d, d.get('dict_tom')):
        if not isinstance(x, dict) or x.get('no_data') or not is_queue(x.get('cherga_n')):
            continue
        m = re.fullmatch(r'(\d\d)\.(\d\d)\.(\d{4})', str(x.get('date_today') or ''))
        spans = [(to_min(i.get('start_time')), to_min(i.get('end_time'))) for i in x.get('lst_time_disc') or [] if isinstance(i, dict)]
        if not m or any(a is None or b is None for a, b in spans):
            continue
        days['%s-%s-%s' % (m.group(3), m.group(2), m.group(1))] = to_slots([(a, b if b > a else 1440) for a, b in spans])
    return (q if is_queue(q) else None), days


def svb_days(q):
    d = json.load(urllib.request.urlopen(urllib.request.Request(SVB + q + '.json', headers=PUA), timeout=20))
    return {x['date']: x['slots'] for x in d.get('days') or [] if isinstance(x.get('slots'), list) and len(x['slots']) == 24}


cabinet = None


def power_once():
    """Очередь и часы из кабинета; чего там нет, добираем у Світлобота для той же очереди."""
    global cabinet
    cred, days, src, note = cab_login(), {}, 'Світлобот', ''
    q = queue_now()
    if not cred:
        cabinet, power['cab'] = None, 'кабинет не подключён'
    elif power['bad'] != cred:
        if cabinet is None or cabinet.cred != cred:
            cabinet = Cabinet(*cred)
        try:
            cq, days = cab_days(cabinet.schedule())
            if cq:
                if cq != q:
                    print(time.strftime('%H:%M:%S'), 'очередь по адресу:', q, '→', cq, flush=True)
                    q = cq
                    save_private(QUEUE_FILE, q)
                power['cab'] = 'работает, очередь ' + cq
            else:   # так бывает, когда графики не действуют или адрес на аварийных отключениях
                note = 'кабинет сейчас не показывает очередь вашего адреса'
                power['cab'] = 'работает, но очередь адреса сейчас не показывает'
            if days:
                src = 'е‑Світло'
        except CabinetError as e:
            power['cab'] = str(e)
            if e.stop:
                power['bad'] = cred   # не стучимся с неверным паролем каждые 10 минут
            print(time.strftime('%H:%M:%S'), 'е‑Світло:', e, flush=True)
    err = ''
    try:
        for k, v in svb_days(q).items():
            if k not in days:
                days[k] = v
    except Exception as e:
        err = str(e)[:200]
        print(time.strftime('%H:%M:%S'), 'Світлобот:', e, flush=True)
    if not days:
        raise OSError(err or 'нет графика')
    at = time.strftime('%Y-%m-%dT%H:%M:%S')
    power.update(ok_at=time.time(), data={
        'group': q, 'source': src, 'note': note, 'auto': bool(cred) and power['bad'] != cred,
        'updated_at': at, 'source_updated_at': at, 'days': [{'date': k, 'slots': days[k]} for k in sorted(days)[-8:]]})


def power_poller():
    while True:
        ok = True
        try:
            power_once()
        except Exception as e:
            ok = False
            print(time.strftime('%H:%M:%S'), 'график света:', e, flush=True)
        power_wake.wait(POWER_EVERY if ok else min(60, POWER_EVERY))
        power_wake.clear()


def power_now():
    """Последний график; старше 3 часов не отдаём: пусть экран возьмёт запасной с GitHub."""
    return power['data'] if power['data'] and time.time() - power['ok_at'] < 3 * 3600 else None


def data_png(raw):
    """Байты в картинке PNG (3 байта на пиксель, первые 4 байта — длина): iPad читает их через canvas,
    как рецепт у server/shoplist."""
    data = struct.pack('>I', len(raw)) + raw
    w = 64
    h = max(1, -(-len(data) // (w * 3)))
    data = data.ljust(w * h * 3, b'\0')
    rows = b''.join(b'\0' + data[i * w * 3:(i + 1) * w * 3] for i in range(h))

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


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
        if path in ('/power.json', '/power.png'):
            d = power_now()
            if not d:
                return self.send(503, b'no schedule', 'text/plain')
            raw = json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode()
            return self.send(200, raw, 'application/json; charset=utf-8') if path == '/power.json' else self.send(200, data_png(raw), 'image/png')
        if path == '/setup':
            if not self.local():
                return self.send(403, 'Настройки открываются только на самом ноутбуке: http://localhost:8088/setup'.encode(), 'text/plain; charset=utf-8')
            return self.send(200, self.setup_html().encode(), 'text/html; charset=utf-8')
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
{self.power_html()}
<p style="margin-top:2em">{'<a style="color:#8cf" href="/setup">Настройки: кабинет е‑Світло, ключ Home Assistant, ёмкость батарей</a>' if self.local() else 'Настройки открываются только на самом ноутбуке.'}</p>
</body></html>'''
            return self.send(200, page.encode(), 'text/html; charset=utf-8')
        self.send(404, b'not found', 'text/plain')

    def inv_html(self):
        v = inv_now()
        if v['fresh']:
            line = (f"Батарея {v['pct']:.0f} % · дом {v['load'] or 0:.0f} Вт · "
                    + ('свет есть' if v['grid'] else 'света нет' if v['grid'] is False else 'свет: ?'))
            if v['mins'] is not None:
                line += f" · хватит на {v['mins'] // 60} ч {v['mins'] % 60:02d} мин"
        else:
            line = 'Инвертор: нет данных (' + (v['err'] or 'ждём ответа') + ')'
        return f'<h2 style="margin-top:1.5em">{line}</h2>'

    def power_html(self):
        d = power_now()
        if not d:
            return '<h2>График света: пока не загрузился</h2><p>Кабинет е‑Світло: ' + html.escape(power['cab']) + '</p>'
        today = next((x['slots'] for x in d['days'] if x['date'] == time.strftime('%Y-%m-%d')), None)
        off = [(i // 2, i % 2) for i in range(48) if today and (today[i // 2] == 1 or today[i // 2] == 2 + i % 2)]
        spans = []
        for h, m in off:
            t = h * 60 + m * 30
            if spans and spans[-1][1] == t:
                spans[-1][1] = t + 30
            else:
                spans.append([t, t + 30])
        txt = 'графика на сегодня нет' if today is None else ('сегодня без отключений' if not spans else 'сегодня света нет: ' +
              ', '.join('%02d:%02d–%02d:%02d' % (a // 60, a % 60, b // 60, b % 60) for a, b in spans))
        return (f"<h2>Очередь {d['group']}: {txt}</h2><p>Источник: {d['source']}, проверено в {d['updated_at'][11:16]}. "
                f"Кабинет е‑Світло: {html.escape(power['cab'])}.</p>")

    def setup_html(self):
        inp = 'style="width:22em;max-width:90%;font-size:1.1em;margin:.2em 0"'
        cred = cab_login()
        return f'''<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Настройки посредника</title></head>
<body style="font-family:sans-serif;background:#111;color:#eee;padding:2em;line-height:1.5"><p><a style="color:#8cf" href="/">← Назад</a></p>
<h2>1. Кабинет е‑Світло (график и очередь вашего адреса)</h2>
<p>Сейчас: {html.escape(power['cab'])}. Тот же логин и пароль, что на vn.e-svitlo.com.ua. Они хранятся только на этом ноутбуке.</p>
<form method="post" action="/esvitlo" autocomplete="off">Логин (почта или телефон):<br><input name="login" {inp} value="{html.escape(cred[0], True) if cred else ''}"><br>
Пароль:<br><input name="password" type="password" {inp} autocomplete="new-password"><br><button style="font-size:1.1em">Сохранить</button>
<span style="color:#999">Пустой логин отключает кабинет.</span></form>
<h2>2. Очередь, если кабинета нет</h2>
<form method="post" action="/queue">Сейчас {queue_now()}. Новая: <input name="q" style="width:5em;font-size:1.1em" placeholder="6.1"> <button style="font-size:1.1em">Сохранить</button></form>
<h2>3. Ключ Home Assistant</h2>
<form method="post" action="/token">{'Ключ введён. Новый: ' if ha_token() else 'Ключ (длинный токен): '}<br><input name="t" style="width:90%;font-size:1em" autocomplete="off"> <button>Сохранить</button></form>
<p style="color:#999">Где взять: откройте http://localhost:8123 → внизу слева ваше имя → вкладка «Безопасность» →
«Долгосрочные токены доступа» → «Создать токен», назовите «часы», скопируйте и вставьте сюда.</p>
<h2>4. Ёмкость батарей</h2>
<form method="post" action="/cap">Сейчас {self.cap_txt()}. Новая, А·ч (при 25,6 В): <input name="a" style="width:6em;font-size:1em" inputmode="decimal"> <button>Сохранить</button></form>
</body></html>'''

    def cap_txt(self):
        a = battery_ah()
        return f'{a:g} А·ч' + ('' if os.path.exists(CAP_FILE) else ' (по умолчанию: 2 × 100 А·ч)')

    def local(self):
        return self.client_address[0] in ('127.0.0.1', '::1', '::ffff:127.0.0.1')

    def do_POST(self):
        if self.path not in ('/token', '/cap', '/esvitlo', '/queue') or not self.local():
            return self.send(403, b'forbidden', 'text/plain')
        n = int(self.headers.get('Content-Length') or 0)
        q = urllib.parse.parse_qs(self.rfile.read(min(n, 10000)).decode('utf-8', 'replace'))
        if self.path == '/esvitlo':
            login, pw = q.get('login', [''])[0].strip(), q.get('password', [''])[0]
            if not login:
                save_private(CAB_FILE, '{}')
            elif pw:
                save_private(CAB_FILE, json.dumps({'login': login, 'password': pw}, ensure_ascii=False))
            power.update(bad=None, cab='проверяю…')
            power_wake.set()
            return self.redirect()
        if self.path == '/queue':
            v = q.get('q', [''])[0].strip().replace(',', '.')
            if is_queue(v):
                save_private(QUEUE_FILE, v)
                power_wake.set()
            return self.redirect()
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
            save_private(TOKEN_FILE, t)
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
    threading.Thread(target=power_poller, daemon=True).start()
    print(f'Посредник тревог слушает порт {port}. Проверка: http://localhost:{port}/', flush=True)
    ThreadingHTTPServer(('0.0.0.0', port), H).serve_forever()


if __name__ == '__main__':
    main()
