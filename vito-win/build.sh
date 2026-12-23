#!/bin/sh
# Собирает «Вито 638.exe» из site/vito. Нужен Go; значок и версия лежат в rsrc_windows_amd64.syso
# (пересобрать: goversioninfo -64 -o rsrc_windows_amd64.syso versioninfo.json).
set -e
cd "$(dirname "$0")"
rm -rf web && mkdir -p web/eda/vendor/tess
cp -r ../site/vito web/vito
rm web/vito/sw.js   # программе он не нужен, а после обновления показывал бы старый каталог
for f in tesseract.min.js worker.min.js tesseract-core-lstm.wasm.js tesseract-core-simd-lstm.wasm.js; do
  cp "../site/eda/vendor/tess/$f" web/eda/vendor/tess/
done
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags "-H windowsgui" -o "Вито 638.exe" .
ls -l "Вито 638.exe"
