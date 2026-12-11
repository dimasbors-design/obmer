# Общий список покупок для «Я ЕМ»

Маленькая служба на домашнем сервере. Хранит один общий список семьи в `data/shop.json`.
Приложение «Я ЕМ» синхронизирует с ней список «🏠 Общий», команда Siri «Магазин» добавляет в него продиктованное.

## Установка (на сервере, в /opt/homeserver)

1. Скопировать папку `shoplist` (этот `Dockerfile` и `shoplist.py`) в `/opt/homeserver/shoplist`.
2. Придумать ключ: `openssl rand -hex 16`, записать в `/opt/homeserver/.env` строку `SHOP_KEY=...`.
3. Добавить в `docker-compose.yml` в раздел `services:`:

```yaml
  shoplist:
    build: ./shoplist
    container_name: shoplist
    restart: unless-stopped
    environment:
      - SHOP_KEY=${SHOP_KEY}
    volumes:
      - ./shoplist/data:/data
    ports:
      - "127.0.0.1:8091:8091"
```

4. `docker compose up -d --build shoplist`, проверить: `curl http://127.0.0.1:8091/api/ping` → `{"ok": true}`.

## https-адрес через Tailscale Funnel

Приложение открыто по https, поэтому серверу нужен https-адрес. Funnel даёт его бесплатно, телефонам семьи ничего ставить не нужно.

1. `curl -fsSL https://tailscale.com/install.sh | sh`
2. `sudo tailscale up` и войти по ссылке (Google/Apple аккаунт).
3. В https://login.tailscale.com/admin включить **HTTPS Certificates** (DNS) и разрешить **Funnel** для этого устройства (при первом запуске команда сама даст ссылку).
4. `sudo tailscale funnel --bg 8091`
5. `tailscale funnel status` покажет адрес вида `https://имя.хвост.ts.net`.

Проверка снаружи: `curl https://имя.хвост.ts.net/api/ping`.

## API

Ключ передаётся заголовком `X-Key` или параметром `?key=`.

- `GET /api/ping` без ключа: проверка.
- `GET /api/list`: `{rev, items:[{id,t,cat,done,dt}]}`.
- `POST /api/add`: тело — текст или `{"text": "..."}`. Делит по запятым и «и/і/та», отвечает текстом «Добавил: …» (его произносит Siri).
- `POST /api/sync`: `{"ops":[{"op":"add|upd|del","item":{...}}]}`, отвечает всем списком.

## Команда Siri «Магазин» (iPad/iPhone, приложение «Команды»)

1. **Диктовать текст** (язык: русский).
2. **Получить содержимое URL**: `https://имя.хвост.ts.net/api/add`, метод POST, заголовок `X-Key` = ключ, тело JSON: `text` = «Продиктованный текст».
3. **Произнести текст** (результат).

Назвать команду «Магазин». Дальше: «Привет, Siri, магазин» → «молоко, хлеб и порошок».
