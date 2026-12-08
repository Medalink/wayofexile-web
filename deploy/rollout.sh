#!/bin/sh
# Blue/green zero-downtime rollout on the wayofexile-web droplet.
#
#   rollout.sh <release>    migrate, start idle php-fpm slot, health-check via nginx loopback, swap upstream
#   rollout.sh --rollback   switch visitors back to PREVIOUS_RELEASE (code only)
set -eu
cd /srv/wayofexile-web
dc=deploy/dc
mkdir -p state public nginx
touch releases release.env
exec 9>state/rollout.lock
if ! flock -n 9; then
  echo "rollout: another rollout is running; waiting for it"
  flock 9
fi

get() { sed -n "s/^$1=//p" release.env | tail -n 1; }
put() {
  grep -v "^$1=" release.env > release.env.new || true
  printf '%s=%s\n' "$1" "$2" >> release.env.new
  mv release.env.new release.env
}

[ -f state/upstream.conf ] || echo 'upstream php { server 127.0.0.1:9001; }' > state/upstream.conf
[ -f state/aop.conf ] || cp deploy/nginx/aop-off.conf state/aop.conf
[ -f tls/origin-pull-ca.pem ] || cp deploy/nginx/origin-pull-ca.pem tls/origin-pull-ca.pem

nginx_changed=0
if ! diff -rq deploy/nginx nginx >/dev/null 2>&1; then
  nginx_changed=1
  rm -rf nginx.new nginx.old
  cp -a deploy/nginx nginx.new
  nginx_img=$(docker inspect -f '{{.Image}}' wayofexile-web-web-1 2>/dev/null | tr -d '\r\n' || true)
  [ -n "$nginx_img" ] || nginx_img=$(sed -n 's/^[[:space:]]*image:[[:space:]]*\(nginx:[^[:space:]]*\).*/\1/p' deploy/compose.yaml | head -n 1)
  if [ -n "$nginx_img" ] && [ -f tls/origin.pem ]; then
    docker image inspect "$nginx_img" >/dev/null 2>&1 || $dc pull --quiet --policy missing web
    if ! docker run --rm --network none --entrypoint nginx \
      -v "$PWD/nginx.new:/etc/nginx/wayofexile:ro" -v "$PWD/state:/etc/nginx/state:ro" -v "$PWD/tls:/etc/nginx/tls:ro" \
      "$nginx_img" -t -c /etc/nginx/wayofexile/nginx.conf >&2; then
      rm -rf nginx.new
      echo "rollout: nginx refused staged deploy/nginx configuration; keeping current config" >&2
      exit 1
    fi
  fi
  cp -a nginx.new/. nginx/
  for existing in nginx/*; do
    [ -e "$existing" ] || continue
    base=${existing#nginx/}
    [ -e "nginx.new/$base" ] || rm -rf "$existing"
  done
  rm -rf nginx.new
fi

slot_port() { if [ "$1" = blue ]; then echo 9001; else echo 9002; fi; }
check_port() { if [ "$1" = blue ]; then echo 8091; else echo 8092; fi; }
slot_var() { if [ "$1" = blue ]; then echo BLUE_RELEASE; else echo GREEN_RELEASE; fi; }
active_slot() { cat state/active 2>/dev/null || echo none; }
phase() { awk -v a="$2" -v b="${3:-$(date +%s.%N)}" -v n="$1" 'BEGIN { printf "phase %s %.1f\n", n, b - a }'; }
nginx_cmd='nginx -c /etc/nginx/wayofexile/nginx.conf'
reload_nginx() { $dc exec -T web $nginx_cmd -t && $dc exec -T web $nginx_cmd -s reload; }

fpm_listening() {
  $dc exec -T "app-$1" php -r 'exit(@fsockopen("127.0.0.1", 9000) ? 0 : 1);' >/dev/null 2>&1
}

healthy() {
  port=$(check_port "$1")
  good=0
  tries=0
  while [ "$tries" -lt 240 ]; do
    if ! fpm_listening "$1"; then
      tries=$((tries + 1))
      sleep 0.5
      continue
    fi
    up=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/up" || true)
    if [ "$up" = 200 ]; then good=$((good + 1)); else good=0; fi
    if [ "$good" -ge 5 ]; then
      home=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/" || true)
      api=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/api/v1/health" || true)
      [ "$home" = 200 ] && [ "$api" = 200 ] && return 0
      echo "rollout: health probe answered home=$home api=$api"
      return 1
    fi
    tries=$((tries + 1))
    sleep 0.5
  done
  return 1
}

nginx_workers_drained() {
  n=0
  while [ "$n" -lt 10 ]; do
    $dc exec -T web ps 2>/dev/null | grep -q 'shutting down' || return 0
    n=$((n + 1))
    sleep 0.5
  done
}

sync_assets() {
  container=$(docker create "wayofexile-web-app:$1")
  docker cp "$container:/app/public/." public/
  docker rm "$container" >/dev/null
  chmod -R a+rX public
}

slots() {
  cur=$(active_slot)
  nxt=blue
  if [ "$cur" = blue ]; then nxt=green; fi
}

swap_schedule() {
  prev=$(get WAYOFEXILE_RELEASE)
  if [ "${2:-}" = rollback ]; then
    put PREVIOUS_RELEASE ""
  elif [ -n "$prev" ] && [ "$prev" != "$1" ]; then
    put PREVIOUS_RELEASE "$prev"
  fi
  put WAYOFEXILE_RELEASE "$1"
  $dc stop schedule >/dev/null 2>&1 || true
  $dc rm -f schedule >/dev/null 2>&1 || true
  $dc up -d --no-deps schedule
  if ! $dc ps --services --status running schedule | grep -qx schedule; then
    echo "rollout: schedule is not running on $1" >&2
    $dc logs --no-log-prefix --tail 40 schedule >&2 || true
    return 1
  fi
}

activate() {
  release=$1
  mode=${2:-deploy}
  slots
  docker image inspect "wayofexile-web-app:$release" >/dev/null

  t_start=$(date +%s.%N)
  put "$(slot_var "$nxt")" "$release"
  sync_assets "$release" &
  assets_job=$!
  $dc up -d --no-deps "app-$nxt"
  if ! healthy "$nxt"; then
    echo "rollout: $release did not pass its health check; $([ "$cur" = none ] && echo 'nothing is serving' || echo "$cur keeps serving")"
    $dc logs --no-log-prefix --tail 40 "app-$nxt" || true
    $dc stop "app-$nxt" >/dev/null 2>&1 || true
    $dc rm -f "app-$nxt" >/dev/null 2>&1 || true
    wait "$assets_job" 2>/dev/null || true
    return 1
  fi
  phase start-health "$t_start"

  t_switch=$(date +%s.%N)
  wait "$assets_job" || { echo "rollout: copying assets of $release failed; $cur keeps serving"; return 1; }
  cp state/upstream.conf state/upstream.conf.prev
  printf 'upstream php { server 127.0.0.1:%s; }\n' "$(slot_port "$nxt")" > state/upstream.conf.new
  mv state/upstream.conf.new state/upstream.conf
  if ! reload_nginx; then
    mv state/upstream.conf.prev state/upstream.conf
    echo "rollout: nginx refused the new upstream; $cur keeps serving"
    return 1
  fi
  echo "$nxt" > state/active.new && mv state/active.new state/active
  echo "rollout: visitors moved to $nxt ($release)"
  phase switch-nginx "$t_switch"

  t_old=$(date +%s.%N)
  nginx_workers_drained
  if [ "$cur" != none ]; then
    $dc stop -t 60 "app-$cur" >/dev/null
    $dc rm -f "app-$cur" >/dev/null
  fi
  phase stop-old-app "$t_old"

  t_workers=$(date +%s.%N)
  swap_schedule "$release" "$mode" || return 1
  phase start-workers "$t_workers"
  phase switch "$t_switch"
}

prune_images() {
  keep=" $(get BLUE_RELEASE) $(get GREEN_RELEASE) $(get WAYOFEXILE_RELEASE) $(get PREVIOUS_RELEASE) $(tail -n 3 releases | tr '\n' ' ')"
  for tag in $(docker images wayofexile-web-app --format '{{.Tag}}'); do
    case "$keep" in *" $tag "*) ;; *) docker rmi "wayofexile-web-app:$tag" >/dev/null 2>&1 || true ;; esac
  done
}

prune_registry() {
  api=http://127.0.0.1:5077/v2/wayofexile-web-app
  accept='application/vnd.oci.image.index.v1+json,application/vnd.oci.image.manifest.v1+json,application/vnd.docker.distribution.manifest.v2+json,application/vnd.docker.distribution.manifest.list.v2+json'
  keep=" $(get BLUE_RELEASE) $(get GREEN_RELEASE) $(get WAYOFEXILE_RELEASE) $(get PREVIOUS_RELEASE) $(tail -n 3 releases | tr '\n' ' ')"
  deleted=0
  tags=$(curl -sf "$api/tags/list" | sed -n 's/.*"tags":\[\(.*\)\].*/\1/p' | tr -d '"' | tr ',' ' ') || return 0
  for tag in $tags; do
    case "$keep" in *" $tag "*) continue ;; esac
    digest=$(curl -sfI -H "Accept: $accept" "$api/manifests/$tag" | tr -d '\r' | sed -n 's/^[Dd]ocker-[Cc]ontent-[Dd]igest: //p')
    [ -n "$digest" ] && curl -sf -X DELETE "$api/manifests/$digest" >/dev/null && deleted=$((deleted + 1))
  done
  [ "$deleted" -eq 0 ] || $dc exec -T registry registry garbage-collect --delete-untagged /etc/distribution/config.yml >/dev/null 2>&1
}

if [ "${1:-}" = --rollback ]; then
  now=$(get WAYOFEXILE_RELEASE)
  previous=$(get PREVIOUS_RELEASE)
  [ -n "$previous" ] && [ "$previous" != "$now" ] || { echo "rollout: no recorded previous release to roll back to" >&2; exit 1; }
  activate "$previous" rollback || exit 1
  echo "rollout: rolled back from $now to $previous (code only; migrations stay)"
  exit 0
fi

new=$1
docker image inspect "wayofexile-web-app:$new" >/dev/null
t_up=$(date +%s.%N)
$dc pull --quiet --policy missing postgres redis web
$dc up -d --no-recreate --wait postgres
$dc up -d --wait redis web
if [ "$nginx_changed" -ne 0 ]; then reload_nginx; fi
phase compose-up "$t_up"

t_migrate=$(date +%s.%N)
bash deploy/db-app-role.sh
WAYOFEXILE_RELEASE=$new $dc run --rm --no-deps -T tools sh -ec '
  php artisan migrate --force --no-interaction
  php artisan cache:clear --no-interaction'
phase migrate "$t_migrate"

activate "$new" deploy || exit 1
grep -qx "$new" releases || echo "$new" >> releases
t_prune=$(date +%s.%N)
prune_images
prune_registry || echo "rollout: the registry was not pruned"
phase prune "$t_prune"
echo "rollout: $new is serving"
