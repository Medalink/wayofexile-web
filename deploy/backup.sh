#!/bin/bash
# Nightly PostgreSQL backup for wayofexile.com. Keeps 7 days locally, and mirrors encrypted dumps to R2 when configured.
#
#   backup.sh         dump database, verify non-empty, prune old local dumps, optionally upload to R2
#   backup.sh status  print newest local dump age; exit 1 when missing or older than 26 hours
set -euo pipefail

cd "${WAYOFEXILE_BASE:-/srv/wayofexile-web}"
umask 077
stale_seconds=${BACKUP_STALE_SECONDS:-93600}
age_recipient=/etc/wayofexile-web/backup-age.pub
fail() { echo "backup: FAILED: $*" >&2; exit 1; }

stamp_epoch() {
  local s
  s=$(sed -E 's/^.*wayofexile-([0-9]{4})([0-9]{2})([0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})Z.*$/\1-\2-\3 \4:\5:\6/' <<<"$1")
  date -u -d "$s" +%s
}

human_age() {
  local s=$1
  if [ "$s" -lt 7200 ]; then echo "$((s / 60)) min"; elif [ "$s" -lt 172800 ]; then echo "$((s / 3600)) h"; else echo "$((s / 86400)) days"; fi
}

status() {
  local rc=0 newest_local age_s now
  now=$(date -u +%s)
  newest_local=$(ls -1 backups 2>/dev/null | grep -E '^wayofexile-.*\.dump$' | sort | tail -n 1 || true)
  if [ -n "$newest_local" ]; then
    age_s=$((now - $(stamp_epoch "$newest_local")))
    echo "local   newest  $newest_local  $(du -h "backups/$newest_local" | cut -f1)  $(human_age "$age_s") ago  ($(ls backups | grep -c '^wayofexile-.*dump$') kept)"
    if [ "$age_s" -gt "$stale_seconds" ]; then
      echo "local   newest dump is older than $((stale_seconds / 3600)) hours: STALE"
      rc=1
    fi
  else
    echo "local   none"
    rc=1
  fi
  return "$rc"
}

case "${1:-run}" in
  status) status; exit $? ;;
  run) ;;
  *) fail "unknown command $1" ;;
esac

mkdir -p backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
name="wayofexile-$stamp.dump"
file="backups/$name"
trap 'rm -f "$file.part" "$file.age.part"' EXIT

deploy/dc exec -T postgres pg_dump -U postgres -d wayofexile -Fc > "$file.part" || fail "pg_dump"
[ -s "$file.part" ] || fail "pg_dump produced an empty archive"
mv "$file.part" "$file"
find backups -name 'wayofexile-*.dump' -mmin +10080 -delete
echo "backup: $file $(du -h "$file" | cut -f1) (local copy kept 7 days)"

if [ -n "${RCLONE_CONFIG_R2_ACCESS_KEY_ID:-}" ]; then
  [ -f "$age_recipient" ] || fail "R2 credentials are set but $age_recipient is missing"
  command -v age >/dev/null 2>&1 || fail "age is not installed"
  command -v rclone >/dev/null 2>&1 || fail "rclone is not installed"
  export RCLONE_CONFIG=/dev/null RCLONE_CACHE_DIR=/tmp/rclone-cache-wayofexile RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
  bucket=${R2_BUCKET:-wayofexile-web-backups}
  age -R "$age_recipient" -o "$file.age.part" "$file" || fail "age encryption"
  rclone copyto "$file.age.part" "R2:$bucket/daily/$name.age" || fail "upload to R2"
  rm -f "$file.age.part"
  echo "backup: uploaded R2:$bucket/daily/$name.age"
fi
echo "backup: done"
