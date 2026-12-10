#!/bin/sh
# Копия панели Redmi и часов iPad на домашнем сервере, в папке www Home Assistant.
# Тогда они открываются по домашнему Wi-Fi и могут читать данные инвертора:
#   панель: http://10.0.1.69:8123/local/panel/?ha=КЛЮЧ   (ключ нужен один раз)
#   часы:   http://10.0.1.69:8123/local/clock/
# Запуск раз в 10 минут (crontab -e):
#   */10 * * * * /opt/homeserver/ha-mirror.sh
DST=${1:-/opt/homeserver/homeassistant/www}
SRC=https://dimasbors-design.github.io/obmer
for f in panel/index.html clock/index.html clock/offline.appcache \
         clock/power.json clock/news.json clock/alerts.json clock/weather.json clock/family.enc; do
  mkdir -p "$DST/$(dirname "$f")"
  # качаем во временный файл: если интернета нет, остаётся старая копия
  if curl -sf --max-time 30 -o "$DST/$f.tmp" "$SRC/$f"; then mv "$DST/$f.tmp" "$DST/$f"; else rm -f "$DST/$f.tmp"; fi
done
