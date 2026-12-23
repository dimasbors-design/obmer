#!/usr/bin/env python3
"""Общий список покупок для «Я ЕМ». Без зависимостей, хранит всё в одном JSON-файле."""
import hmac, html, json, os, re, secrets, shutil, struct, threading, time, uuid, zlib
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, quote

KEY = os.environ.get('SHOP_KEY', '')
DATA = os.environ.get('SHOP_DATA', '/data/shop.json')
PORT = int(os.environ.get('SHOP_PORT', '8091'))
FIELDS = ('t', 'cat', 'done', 'dt')
LOCK = threading.Lock()
KITCHEN = os.path.join(os.path.dirname(DATA), 'kitchen.json')
KITCHEN_TTL = 12 * 3600  # рецепт держится на часах 12 часов
BACKUPS = os.path.join(os.path.dirname(DATA), 'backup')   # копии данных телефонов, по файлу на устройство
BACKUP_MAX = 80 * 1024 * 1024
PAIR = {'code': '', 'until': 0, 'tries': 0}   # одноразовый код, по которому часы получают ключ
GIF_BADKEY = b'GIF89a\x02\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x02\x00\x01\x00\x00\x02\x02\x04\x0a\x00;'   # 2x1: «ключ неверный» для часов
BODY_MAX = 1024 * 1024
GIF = b'GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;'


def load():
    try:
        with open(DATA, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {'rev': 0, 'items': []}


def daily_copy():
    """Раз в сутки, перед первой правкой дня, кладём копию списка в shopcopy/; храним 14 последних."""
    d = os.path.join(os.path.dirname(DATA), 'shopcopy')
    p = os.path.join(d, 'shop-%s.json' % time.strftime('%Y-%m-%d'))
    if os.path.exists(p) or not os.path.exists(DATA):
        return
    try:
        os.makedirs(d, exist_ok=True)
        shutil.copyfile(DATA, p)
        for old in sorted(x for x in os.listdir(d) if re.fullmatch(r'shop-\d{4}-\d\d-\d\d\.json', x))[:-14]:
            os.remove(os.path.join(d, old))
    except OSError:
        pass


def save(db):
    daily_copy()
    db['rev'] = db.get('rev', 0) + 1
    tmp = DATA + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(db, f, ensure_ascii=False)
    os.replace(tmp, DATA)


def split_text(text):
    """«молоко, хлеб и масло» -> ['Молоко', 'Хлеб', 'Масло']"""
    parts = re.split(r'[,;\n]+|\s+(?:и|і|й|та|а также)\s+', str(text or ''), flags=re.I)
    out = []
    for p in parts:
        p = p.strip(' .!?«»"\'').strip()
        if p:
            out.append(p[0].upper() + p[1:])
    return out


def find(db, iid):
    return next((x for x in db['items'] if x.get('id') == iid), None)


def add_texts(db, texts, by=''):
    added = []
    for t in texts:
        same = next((x for x in db['items'] if x.get('t', '').lower() == t.lower()), None)
        if same and not same.get('done'):
            continue
        if same:
            same['done'] = False
            same.pop('dt', None)
        else:
            db['items'].append({'id': 's' + uuid.uuid4().hex[:10], 't': t, 'by': by})
        added.append(t)
    return added


def apply_ops(db, ops):
    for op in ops or []:
        kind, it = op.get('op'), op.get('item') or {}
        iid = it.get('id')
        if not iid or not re.fullmatch(r'[A-Za-z0-9_-]{1,40}', str(iid)):
            continue
        cur = find(db, iid)
        if kind == 'add' and not cur:
            same = next((x for x in db['items'] if not x.get('done') and x.get('t', '').lower() == str(it.get('t', '')).lower()), None)
            if not same:
                db['items'].append({k: it[k] for k in ('id',) + FIELDS if k in it})
        elif kind == 'upd' and cur:
            for k in FIELDS:
                if k in it:
                    if it[k] is None:
                        cur.pop(k, None)
                    else:
                        cur[k] = it[k]
            if not cur.get('done'):
                cur.pop('dt', None)
        elif kind == 'del' and cur:
            db['items'].remove(cur)


def data_png(raw):
    """Байты в картинке PNG: 3 байта на пиксель (RGB), первые 4 байта — длина.
    Старый Safari на iPad со страницы https может грузить с http только картинки, а пиксели читает через canvas."""
    data = struct.pack('>I', len(raw)) + raw
    w = 64
    h = max(1, -(-len(data) // (w * 3)))
    data += b'\0' * (w * h * 3 - len(data))
    rows = b''.join(b'\0' + data[i * w * 3:(i + 1) * w * 3] for i in range(h))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


def kitchen_get():
    try:
        with open(KITCHEN, encoding='utf-8') as f:
            k = json.load(f)
    except (OSError, ValueError):
        return None
    return k if time.time() - k.get('at', 0) / 1000 < KITCHEN_TTL else None


def kitchen_put(b):
    steps = []
    for s in (b.get('steps') or [])[:60]:
        if not isinstance(s, dict) or not str(s.get('t', '')).strip():
            continue
        st = {'t': str(s.get('t', ''))[:2000], 'min': int(s['min']) if str(s.get('min') or '').isdigit() else None}
        ing = [{'t': str(x.get('t', ''))[:120], 'n': str(x.get('n', ''))[:60]} for x in (s.get('ing') or [])[:40] if isinstance(x, dict) and x.get('n')]
        if ing:
            st['ing'] = ing   # продукты рецепта: на часах можно отметить, чего нет, и отправить в общий список
        steps.append(st)
    if not steps:
        return None
    k = {'id': 'k' + uuid.uuid4().hex[:8], 'at': int(time.time() * 1000), 'name': str(b.get('name') or 'Рецепт')[:80], 'steps': steps}
    tmp = KITCHEN + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(k, f, ensure_ascii=False)
    os.replace(tmp, KITCHEN)
    return k


def pair_new():
    PAIR.update(code='%06d' % secrets.randbelow(1000000), until=time.time() + 300, tries=0)
    return PAIR['code']


def pair_take(code):
    """Ключ в обмен на код: один раз, 5 минут, не больше 5 попыток."""
    if not PAIR['code'] or time.time() > PAIR['until']:
        return ''
    PAIR['tries'] += 1
    ok = secrets.compare_digest(str(code), PAIR['code'])
    if ok or PAIR['tries'] >= 5:
        PAIR['code'] = ''
    return KEY if ok else ''


def backup_path(dev):
    return os.path.join(BACKUPS, dev + '.json') if re.fullmatch(r'[a-z0-9]{1,40}', dev or '') else None


def backup_list():
    out = []
    try:
        for f in os.listdir(BACKUPS):
            if f.endswith('.json'):
                st = os.stat(os.path.join(BACKUPS, f))
                out.append({'dev': f[:-5], 'at': int(st.st_mtime * 1000), 'size': st.st_size})
    except OSError:
        pass
    return sorted(out, key=lambda x: -x['at'])


PAGE = '''<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="apple-mobile-web-app-capable" content="yes">
<meta http-equiv="refresh" content="60;url=/?key=%(key)s"><title>Покупки</title><style>
body{font-family:-apple-system,Helvetica,sans-serif;margin:0;padding:16px;background:#f3f1ec;color:#222;font-size:24px}
h1{font-size:34px;margin:4px 0 14px}form.add{display:-webkit-box;display:flex;margin-bottom:16px}
input[type=text]{-webkit-box-flex:1;flex:1;font-size:26px;padding:14px;border:2px solid #3d6b35;border-radius:12px;margin-right:10px;min-width:0}
button{font-size:26px;padding:12px 20px;border:0;border-radius:12px;background:#3d6b35;color:#fff}
ul{list-style:none;margin:0;padding:0}li{background:#fff;border-radius:12px;margin-bottom:8px;display:-webkit-box;display:flex;-webkit-box-align:center;align-items:center;padding:6px 6px 6px 16px}
li span{-webkit-box-flex:1;flex:1;padding:10px 0}li form{margin:0}li button{background:#e4ede0;color:#3d6b35;font-size:24px}
.muted{color:#888;font-size:20px}.done span{color:#999;text-decoration:line-through}
</style></head><body><h1>🛒 Общий список</h1>
<form class="add" method="post" action="/page/add?key=%(key)s"><input type="text" name="text" placeholder="Что купить (можно голосом 🎤)" autocomplete="off"><button>+</button></form>
<ul>%(items)s</ul>%(done)s<p class="muted">Обновляется само каждую минуту. Можно через запятую или «и».</p></body></html>'''


def render_page(db, key):
    k = quote(key)
    def row(x, cls, label, act):
        return ('<li class="%s"><span>%s</span><form method="post" action="/page/%s?key=%s"><input type="hidden" name="id" value="%s">'
                '<button>%s</button></form></li>') % (cls, html.escape(x.get('t', '')), act, k, html.escape(x['id']), label)
    opn = [x for x in db['items'] if not x.get('done')]
    done = [x for x in db['items'] if x.get('done')]
    items = ''.join(row(x, '', '✓', 'done') for x in opn) or '<li class="muted"><span>Список пуст</span></li>'
    dn = ('<p class="muted">Куплено</p><ul>' + ''.join(row(x, 'done', '↩', 'undo') for x in done[-10:]) + '</ul>') if done else ''
    return PAGE % {'key': k, 'items': items, 'done': dn}


# ---------- каталоги магазинов для сканера «Я ЕМ» ----------
# zakaz.ua (Metro, Auchan, Novus, Таврия В и др.) по штрихкоду и названию; Сільпо, АТБ, Аврора по названию.
# Ответы кэшируются в памяти, к каждому сайту не чаще одного запроса в полсекунды.
SHOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
ZAKAZ = 'https://stores-api.zakaz.ua/stores/'
ZAKAZ_CODE = (('auchan', '48246401'), ('novus', '482010105'), ('metro', '48215610'), ('tavriav', '48221130'))   # по одному магазину сети
ZAKAZ_FIND = (('auchan', '48246401'), ('novus', '482010105'), ('tavriav', '48221130'))
SILPO = 'https://sf-ecom-api.silpo.ua/v1/uk/branches/00000000-0000-0000-0000-000000000000/products'
ATB = 'https://www.atbmarket.com'
AVRORA = 'https://avrora.ua'
SHOP_CACHE = {}
SHOP_GAP = {}
SHOP_LOCK = threading.Lock()
SHOP_POOL = ThreadPoolExecutor(8)


def shop_get(url, js=True, ttl=86400):
    now = time.time()
    with SHOP_LOCK:
        c = SHOP_CACHE.get(url)
        if c and c[0] > now:
            return c[1]
        host = urlparse(url).netloc
        wait = SHOP_GAP.get(host, 0) - now
        SHOP_GAP[host] = max(now, SHOP_GAP.get(host, 0)) + 0.5
    if wait > 0:
        time.sleep(min(wait, 3))
    req = urllib.request.Request(url, headers={'User-Agent': SHOP_UA, 'Accept-Language': 'uk', 'Accept': 'application/json' if js else 'text/html'})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            raw = r.read(3 * 1024 * 1024)
        val = json.loads(raw) if js else raw.decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        val = None
    with SHOP_LOCK:
        if len(SHOP_CACHE) > 3000:
            SHOP_CACHE.clear()
        SHOP_CACHE[url] = (now + (ttl if val is not None else 3600), val)
    return val


def shop_num(v):
    m = re.search(r'\d+(?:[.,]\d+)?', str(v if v is not None else ''))
    return float(m.group(0).replace(',', '.')) if m else None


def shop_txt(h):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h or ''))).strip()


def shop_qty(p):
    if p.get('weight'):
        return '%g г' % p['weight']
    if p.get('volume'):
        return '%g мл' % p['volume']
    return ''


def zakaz_item(p, src='zakaz'):
    if not p or not p.get('title') or re.fullmatch(r'[\d\s]+', p['title']):
        return None   # в базе бывает только сам код без названия
    nf = p.get('nutrition_facts') or {}
    nutr = {k: shop_num(nf.get(f)) for k, f in (('kcal', 'ingredient_energy'), ('protein', 'ingredient_protein'), ('fat', 'ingredient_fat'), ('carbs', 'ingredient_carbohydrates'))}
    return {'src': src, 'id': p.get('ean', ''), 'name': p['title'], 'brand': (p.get('producer') or {}).get('trademark') or '', 'quantity': shop_qty(p),
            'ingredients': shop_txt(' '.join(p.get('ingredients') or [])), 'nutr': {k: v for k, v in nutr.items() if v is not None},
            'image': (p.get('img') or {}).get('s350x350') or ''}


def zakaz_code(ean):
    """Товар по штрихкоду. У zakaz.ua общая карточка, но состав и КБЖУ заполнены не во всех сетях, берём самую полную.
    Некоторые сети склеивают несколько кодов в один товар (иногда другой марки), поэтому сначала берём сети,
    где наш код главный, и только если таких нет, ту, где он среди дополнительных."""
    code = re.sub(r'\D', '', ean or '')
    if not 8 <= len(code) <= 14:
        return None
    code = code.lstrip('0').zfill(14)
    raw = list(SHOP_POOL.map(lambda s: (shop_get(ZAKAZ + s[1] + '/products/' + code + '/', ttl=7 * 86400) or {}).get('product'), ZAKAZ_CODE))
    raw = [r for r in raw if r and code in (r.get('eans') or [])]
    main = [r for r in raw if r.get('ean') == code] or raw
    got = [g for g in map(zakaz_item, main) if g]
    if not got:
        return None
    best = max(got, key=lambda g: (len(g['nutr']), bool(g['ingredients']), bool(g['brand'])))
    for g in got:   # пустые поля добираем из других сетей
        for k in ('brand', 'quantity', 'ingredients', 'image'):
            best[k] = best[k] or g[k]
    best['id'] = code[1:]
    return best


def silpo_find(q):
    d = shop_get(SILPO + '?limit=8&search=' + quote(q)) or {}
    return [{'src': 'silpo', 'id': i.get('slug', ''), 'name': i.get('title', ''), 'brand': i.get('brandTitle') or '', 'quantity': i.get('displayRatio') or '',
             'image': ('https://images.silpo.ua/products/300x300/webp/' + i['icon']) if i.get('icon') else ''} for i in d.get('items', []) if i.get('slug')]


def silpo_item(slug):
    d = shop_get(SILPO + '/' + quote(slug), ttl=7 * 86400)
    if not d:
        return None
    attrs = {}
    for g in d.get('attributeGroups') or []:
        for a in g.get('attributes') or []:
            attrs[a['attribute']['key']] = (a.get('value') or {}).get('title')
    nutr = {k: shop_num(attrs.get(f)) for k, f in (('kcal', 'calorie'), ('protein', 'proteins'), ('fat', 'fats'), ('carbs', 'carbohydrates'))}
    ingr = next((str(attrs[k]) for k in ('ingredients', 'composition') if attrs.get(k)), '')
    return {'src': 'silpo', 'id': slug, 'name': d.get('title', ''), 'brand': d.get('brandTitle') or attrs.get('brand') or '', 'quantity': d.get('displayRatio') or '',
            'ingredients': shop_txt(ingr), 'nutr': {k: v for k, v in nutr.items() if v is not None},
            'image': ('https://images.silpo.ua/products/300x300/webp/' + d['icon']) if d.get('icon') else ''}


def atb_find(q):
    h = shop_get(ATB + '/sch?query=' + quote(q), js=False) or ''
    res = []
    for m in re.finditer(r'href="(/product/[^"]+)" class="catalog-item__photo-link".*?<img src="([^"]*)"[^>]*alt="Купити (.*?) у АТБ Market"', h, re.S):
        if not any(r['id'] == m.group(1) for r in res):
            res.append({'src': 'atb', 'id': m.group(1), 'name': html.unescape(m.group(3)), 'brand': '', 'quantity': '', 'image': m.group(2)})
    return res[:8]


def atb_item(path):
    if not re.fullmatch(r'/product/[\w-]+', path or ''):
        return None
    h = shop_get(ATB + path, js=False, ttl=7 * 86400)
    if not h:
        return None
    h = re.sub(r'<!--.*?-->', '', h, flags=re.S)   # КБЖУ АТБ прячет в комментарий: там часто ошибки, не берём
    name = shop_txt((re.search(r'<h1[^>]*>(.*?)</h1>', h, re.S) or [None, ''])[1])
    ingr = shop_txt((re.search(r'product-characteristics__composition">(.*?)</div>', h, re.S) or [None, ''])[1])
    feats = {shop_txt(a): shop_txt(b) for a, b in re.findall(r'product-characteristics__name">(.*?)</div>\s*<div class="product-characteristics__value">(.*?)</div>', h, re.S)}
    img = (re.search(r'<meta property="og:image" content="([^"]+)"', h) or [None, ''])[1]
    qty = next((feats[k] for k in feats if k.startswith(('Вага', 'Об', 'Кількість'))), '')
    return {'src': 'atb', 'id': path, 'name': name, 'brand': feats.get('Торгова марка', ''), 'quantity': qty, 'ingredients': ingr, 'nutr': {}, 'image': img} if name else None


def avrora_find(q):
    h = shop_get(AVRORA + '/index.php?dispatch=products.search&subcats=Y&pname=Y&search_performed=Y&q=' + quote(q), js=False) or ''
    res = []
    for m in re.finditer(r'<a href="https://avrora\.ua(/[^"]+)">\s*<img[^>]*data-src="([^"]*)"[^>]*alt="([^"]*)"', h):
        if not any(r['id'] == m.group(1) for r in res):
            res.append({'src': 'avrora', 'id': m.group(1), 'name': html.unescape(m.group(3)), 'brand': '', 'quantity': '', 'image': m.group(2)})
    return res[:8]


def avrora_item(path):
    if not re.fullmatch(r'/[\w-]+/', path or ''):
        return None
    h = shop_get(AVRORA + path, js=False, ttl=7 * 86400)
    if not h:
        return None
    name = shop_txt((re.search(r'<h1[^>]*>(.*?)</h1>', h, re.S) or [None, ''])[1])
    feats = {}
    for a, b in re.findall(r'ty-product-feature__label"><span>(.*?):?</span></div>\s*<div class="ty-product-feature__value">(.*?)</div>', h, re.S):
        feats.setdefault(shop_txt(a).rstrip(':'), shop_txt(b))
    img = (re.search(r'<meta property="og:image" content="([^"]+)"', h) or [None, ''])[1]
    qty = next((feats[k] for k in feats if k.startswith(('Вага', 'Об', 'Кількість'))), '')
    ingr = next((feats[k] for k in feats if k.startswith('Склад')), '')
    return {'src': 'avrora', 'id': path, 'name': name, 'brand': feats.get('Бренд', ''), 'quantity': qty, 'ingredients': ingr, 'nutr': {}, 'image': img} if name else None


def zakaz_find(q):
    res, seen = [], set()
    for lst in SHOP_POOL.map(lambda s: (shop_get(ZAKAZ + s[1] + '/products/search/?per_page=6&q=' + quote(q)) or {}).get('results') or [], ZAKAZ_FIND):
        for p in lst:
            it = zakaz_item(p)
            if it and it['id'] not in seen:
                seen.add(it['id'])
                res.append(it)
    return res[:8]


SHOP_FIND = {'silpo': silpo_find, 'atb': atb_find, 'avrora': avrora_find, 'zakaz': zakaz_find}


def shop_find(q):
    """Поиск по названию во всех каталогах сразу. Каталог, который не ответил, попадает в failed, остальные работают."""
    q = (q or '').strip()[:80]
    if len(q) < 2:
        return {'items': [], 'failed': []}
    names = list(SHOP_FIND)
    futs = [SHOP_POOL.submit(SHOP_FIND[n], q) for n in names]
    items, failed = [], []
    for n, f in zip(names, futs):
        try:
            items += f.result(timeout=12)
        except Exception:
            failed.append(n)
    return {'items': items, 'failed': failed}


def shop_item(src, iid):
    if src == 'zakaz':
        return zakaz_code(iid)
    return {'silpo': silpo_item, 'atb': atb_item, 'avrora': avrora_item}.get(src, lambda x: None)(iid)


class H(BaseHTTPRequestHandler):
    timeout = 15   # зависшее соединение не держит поток

    def cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Key')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

    def reply(self, code, body, ctype='application/json; charset=utf-8'):
        data = body if isinstance(body, bytes) else (json.dumps(body, ensure_ascii=False) if not isinstance(body, str) else body).encode('utf-8')
        self.send_response(code)
        self.cors()
        self.send_header('Content-Type', ctype)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def authed(self, q):
        k = self.headers.get('X-Key') or (q.get('key') or [''])[0]
        return bool(KEY) and hmac.compare_digest(k.encode('utf-8'), KEY.encode('utf-8'))

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n).decode('utf-8', 'replace') if n else ''
        try:
            return json.loads(raw) if raw.strip().startswith(('{', '[')) else {'text': raw}
        except ValueError:
            return {'text': raw}

    def do_OPTIONS(self):
        self.reply(204, b'')

    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if u.path == '/':
            if not self.authed(q):
                return self.reply(401, 'Нужна ссылка с ключом: /?key=...', 'text/plain; charset=utf-8')
            with LOCK:
                return self.reply(200, render_page(load(), (q.get('key') or [''])[0]), 'text/html; charset=utf-8')
        if u.path == '/api/ping':
            return self.reply(200, {'ok': True})
        if u.path == '/api/pair.png':
            # часы меняют код с телефона на ключ (картинкой, как рецепт); без ключа, поэтому до проверки
            with LOCK:
                k = pair_take((q.get('code') or [''])[0])
            return self.reply(200, data_png(k.encode('utf-8')), 'image/png')
        if not self.authed(q):
            if u.path == '/api/add':
                return self.reply(200, GIF_BADKEY, 'image/gif')   # картинка грузится, но часы видят: ключ не тот
            return self.reply(401, {'error': 'bad key'})
        if u.path == '/api/backups':
            return self.reply(200, {'list': backup_list()})
        if u.path == '/api/backup':
            p = backup_path((q.get('dev') or [''])[0])
            if not p or not os.path.exists(p):
                return self.reply(404, {'error': 'not found'})
            with open(p, 'rb') as f:
                return self.reply(200, f.read())
        if u.path == '/api/add':
            # для старого Safari (часы на iPad): добавить картинкой по http, ответ — 1x1 GIF
            with LOCK:
                db = load()
                if add_texts(db, split_text((q.get('text') or [''])[0]), 'clock'):
                    save(db)
            return self.reply(200, GIF, 'image/gif')
        if u.path == '/api/kitchen.png':
            # рецепт для часов на iPad (кухонный режим)
            k = kitchen_get()
            return self.reply(200, data_png(json.dumps(k, ensure_ascii=False).encode('utf-8') if k else b''), 'image/png')
        if u.path in ('/api/shop/code', '/api/shop/find', '/api/shop/item'):
            arg = lambda k: (q.get(k) or [''])[0]
            try:
                if u.path == '/api/shop/code':
                    return self.reply(200, {'item': zakaz_code(arg('ean'))})
                if u.path == '/api/shop/find':
                    return self.reply(200, shop_find(arg('q')))
                return self.reply(200, {'item': shop_item(arg('src'), arg('id'))})
            except Exception as e:
                return self.reply(502, {'error': str(e)[:200]})
        if u.path == '/api/list':
            with LOCK:
                return self.reply(200, load())
        self.reply(404, {'error': 'not found'})

    def do_POST(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if not self.authed(q):
            return self.reply(401, {'error': 'bad key'})
        if u.path != '/api/backup' and int(self.headers.get('Content-Length') or 0) > BODY_MAX:
            return self.reply(413, {'error': 'too big'})
        if u.path.startswith('/page/'):
            n = int(self.headers.get('Content-Length') or 0)
            f = parse_qs(self.rfile.read(n).decode('utf-8', 'replace')) if n else {}
            with LOCK:
                db = load()
                act = u.path[6:]
                if act == 'add':
                    if add_texts(db, split_text((f.get('text') or [''])[0]), 'ipad'):
                        save(db)
                elif act in ('done', 'undo'):
                    x = find(db, (f.get('id') or [''])[0])
                    if x:
                        x['done'] = act == 'done'
                        if x['done']:
                            x['dt'] = int(time.time() * 1000)
                        else:
                            x.pop('dt', None)
                        save(db)
            self.send_response(303)
            self.send_header('Location', '/?key=' + quote((q.get('key') or [''])[0]))
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        if u.path == '/api/pair':
            with LOCK:
                return self.reply(200, {'code': pair_new()})
        if u.path == '/api/backup':
            # копия данных телефона: сохраняется как есть, предыдущая остаётся рядом (.prev)
            p = backup_path((q.get('dev') or [''])[0])
            n = int(self.headers.get('Content-Length') or 0)
            if not p or n <= 0 or n > BACKUP_MAX:
                return self.reply(400, {'error': 'bad backup'})
            raw = self.rfile.read(n)
            if not raw.lstrip().startswith(b'{'):
                return self.reply(400, {'error': 'bad backup'})
            os.makedirs(BACKUPS, exist_ok=True)
            with LOCK:
                with open(p + '.tmp', 'wb') as f:
                    f.write(raw)
                if os.path.exists(p):
                    os.replace(p, p + '.prev')
                os.replace(p + '.tmp', p)
            return self.reply(200, {'ok': True, 'size': n})
        b = self.body()
        with LOCK:
            db = load()
            if u.path == '/api/add':
                added = add_texts(db, split_text(b.get('text')), b.get('by', ''))
                if added:
                    save(db)
                msg = ('Добавил: ' + ', '.join(added)) if added else 'Это уже есть в списке'
                return self.reply(200, msg, 'text/plain; charset=utf-8')
            if u.path == '/api/kitchen':
                k = kitchen_put(b)
                return self.reply(200 if k else 400, {'ok': bool(k), 'id': k and k['id']})
            if u.path == '/api/sync':
                if b.get('ops'):
                    apply_ops(db, b['ops'])
                    save(db)
                return self.reply(200, db)
        self.reply(404, {'error': 'not found'})

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    if not KEY:
        raise SystemExit('Задайте SHOP_KEY')
    os.makedirs(os.path.dirname(DATA), exist_ok=True)
    print('shoplist on :%d' % PORT, flush=True)
    ThreadingHTTPServer(('0.0.0.0', PORT), H).serve_forever()
