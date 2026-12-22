#!/bin/bash
# Ночная копия GitHub на домашний сервер и на Time Capsule.
# Только читает GitHub: ничего туда не отправляет и не меняет.
# Новый репозиторий: добавить строку владелец/имя в REPOS
# (для закрытого нужен ключ «только чтение», deploy key).
set -uo pipefail

REPOS="${REPOS:-dimasbors-design/obmer}"
LOCAL="${LOCAL:-/var/lib/github-backup}"
TC_MOUNT="${TC_MOUNT:-/mnt/timecapsule}"
TC="${TC:-$TC_MOUNT/Бэкап сервера/GitHub}"
KEEP_DAILY=14
KEEP_MONTHLY=12
TODAY="$(date +%F)"
MONTH="$(date +%Y-%m)"
FAILED=0
export GIT_TERMINAL_PROMPT=0

log()  { echo "$(date '+%F %T') $*"; }
fail() { log "ОШИБКА: $*"; FAILED=1; }

# Копируем под временным именем: оборванная копия не примет вид готовой.
put() { cp "$1" "$2.part" && cmp -s "$1" "$2.part" && mv -f "$2.part" "$2"; }

# Оставить N самых новых (дата в имени, поэтому сортировка по имени верна).
rotate() {
  local dir="$1" keep="$2"
  find "$dir" -maxdepth 1 -type f -name '*.bundle' | sort -r | tail -n "+$((keep + 1))" |
    while IFS= read -r f; do rm -f -- "$f"; done
}

tc_ready() { [ -n "${SKIP_MOUNT_CHECK:-}" ] || mountpoint -q "$TC_MOUNT"; }

backup_releases() {
  local repo="$1" name="$2" json stamp dir="$TC/$2/релизы"
  json="$(curl -fsSL --retry 3 "https://api.github.com/repos/$repo/releases?per_page=100")" ||
    { fail "$repo: список релизов не получен"; return; }
  mkdir -p "$dir"
  while IFS=$'\t' read -r tag file size updated url; do
    [ -n "$file" ] || continue
    stamp="$LOCAL/$name.release.$tag.$file"
    if [ -f "$dir/$tag/$file" ] && [ "$(cat "$stamp" 2>/dev/null)" = "$updated" ]; then continue; fi
    mkdir -p "$dir/$tag"
    if curl -fsSL --retry 3 -o "$LOCAL/download.tmp" "$url" &&
       [ "$(stat -c %s "$LOCAL/download.tmp")" = "$size" ] &&
       put "$LOCAL/download.tmp" "$dir/$tag/$file"; then
      echo "$updated" > "$stamp"
      log "$repo: файл релиза $tag/$file сохранён"
    else
      fail "$repo: файл релиза $tag/$file не сохранён"
    fi
    rm -f "$LOCAL/download.tmp"
  done < <(python3 -c '
import json, sys
for r in json.load(sys.stdin):
    for a in r["assets"]:
        row = [r["tag_name"].replace("/", "_"), a["name"].replace("/", "_"),
               str(a["size"]), a["updated_at"], a["browser_download_url"]]
        print("\t".join(row))' <<< "$json")
}

backup_repo() {
  local repo="$1" name="${1##*/}" git_dir bundle
  git_dir="$LOCAL/$name.git"
  if [ ! -d "$git_dir" ]; then
    rm -rf "$git_dir.new"
    git clone -q --mirror "https://github.com/$repo.git" "$git_dir.new" &&
      mv "$git_dir.new" "$git_dir" || { fail "$repo: не скачан"; return; }
  # Без prune: ветка, удалённая на GitHub, в копии остаётся.
  elif ! git -C "$git_dir" fetch -q --no-prune origin; then
    fail "$repo: не обновлён"; return
  fi

  bundle="$LOCAL/$name.bundle"
  if ! git -C "$git_dir" bundle create -q "$bundle" --all ||
     ! git -C "$git_dir" bundle verify -q "$bundle" >/dev/null 2>&1; then
    fail "$repo: архив не собран"; return
  fi

  if ! tc_ready; then
    fail "Time Capsule не подключена, копия $repo только на сервере"; return
  fi
  mkdir -p "$TC/$name/по дням" "$TC/$name/по месяцам"
  if ! put "$bundle" "$TC/$name/по дням/$name-$TODAY.bundle"; then
    fail "$repo: не скопирован на Time Capsule"; return
  fi
  [ -f "$TC/$name/по месяцам/$name-$MONTH.bundle" ] ||
    put "$bundle" "$TC/$name/по месяцам/$name-$MONTH.bundle" || fail "$repo: месячная копия"
  rotate "$TC/$name/по дням" "$KEEP_DAILY"
  rotate "$TC/$name/по месяцам" "$KEEP_MONTHLY"
  backup_releases "$repo" "$name"
  log "$repo: готово, $(du -h "$bundle" | cut -f1), веток $(git -C "$git_dir" for-each-ref refs/heads | wc -l)"
}

mkdir -p "$LOCAL" || exit 1
exec 9>"$LOCAL/lock"
flock -n 9 || { log "уже выполняется"; exit 0; }
for r in $REPOS; do backup_repo "$r"; done
exit "$FAILED"
