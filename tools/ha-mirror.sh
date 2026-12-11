#!/bin/sh
# Копия панели Redmi на домашнем сервере, в папке www Home Assistant.
# Тогда панель открывается по домашнему Wi-Fi (http) и может брать данные инвертора
# у программы tools/alert-relay (порт 8088):
#   http://10.0.1.69:8123/local/panel/index.html   (именно с index.html, иначе 403)
# Запуск раз в 10 минут (crontab -e):
#   */10 * * * * /opt/homeserver/ha-mirror.sh
DST=${1:-/opt/homeserver/homeassistant/www}
SRC=https://dimasbors-design.github.io/obmer
for f in panel/index.html clock/power.json; do
  mkdir -p "$DST/$(dirname "$f")"
  # качаем во временный файл: если интернета нет, остаётся старая копия
  if curl -sf --max-time 30 -o "$DST/$f.tmp" "$SRC/$f"; then mv "$DST/$f.tmp" "$DST/$f"; else rm -f "$DST/$f.tmp"; fi
done
