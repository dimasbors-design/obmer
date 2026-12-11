#!/usr/bin/env python3
"""Общий список покупок для «Я ЕМ». Без зависимостей, хранит всё в одном JSON-файле."""
import json, os, re, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

KEY = os.environ.get('SHOP_KEY', '')
DATA = os.environ.get('SHOP_DATA', '/data/shop.json')
PORT = int(os.environ.get('SHOP_PORT', '8091'))
FIELDS = ('t', 'cat', 'done', 'dt')
LOCK = threading.Lock()


def load():
    try:
        with open(DATA, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {'rev': 0, 'items': []}


def save(db):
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
        if not iid:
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


class H(BaseHTTPRequestHandler):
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
        return bool(KEY) and k == KEY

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
        if u.path == '/api/ping':
            return self.reply(200, {'ok': True})
        if not self.authed(q):
            return self.reply(401, {'error': 'bad key'})
        if u.path == '/api/list':
            with LOCK:
                return self.reply(200, load())
        self.reply(404, {'error': 'not found'})

    def do_POST(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if not self.authed(q):
            return self.reply(401, {'error': 'bad key'})
        b = self.body()
        with LOCK:
            db = load()
            if u.path == '/api/add':
                added = add_texts(db, split_text(b.get('text')), b.get('by', ''))
                if added:
                    save(db)
                msg = ('Добавил: ' + ', '.join(added)) if added else 'Это уже есть в списке'
                return self.reply(200, msg, 'text/plain; charset=utf-8')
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
