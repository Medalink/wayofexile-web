#!/bin/sh
# Live deploy ring script for Medalink/wayofexile-web on medaware.
#
#   ring.sh deploy     build $FLOW_SHA, push new layers over SSH tunnel, roll out blue/green
#   ring.sh check      verify $FLOW_SHA is serving and live public + API endpoints return 200
#   ring.sh rollback   roll back to the previous release if $FLOW_SHA is serving
set -eu

key=${WAYOFEXILE_RING_KEY:-$HOME/.config/wayofexile-web/ring_ed25519}
host=${DEPLOY_HOST:-wayofexile-web}
site=${WAYOFEXILE_SITE:-https://wayofexile.com}
repo=${DEPLOY_REPO:-https://github.com/Medalink/wayofexile-web.git}
port=${WAYOFEXILE_RING_PORT:-15088}
sha=${FLOW_SHA:?the flow engine sets FLOW_SHA}
release=$(printf '%s' "$sha" | cut -c1-12)
rollout_files='rollout.sh dc compose.yaml db-app-role.sh nginx'
rollout_reads="^[0-9a-f]{64}  [.]/($(printf '%s' "$rollout_files" | sed 's/[.]/[.]/g; s/ /|/g'))(/|\$)"
lock_wait=2520
lock_held=75
kept_images=5
build_attempts=2

scratch_dir=${TMPDIR:-/tmp}
if [ -d "/data/$(id -un)/scratch" ]; then
  scratch_dir="/data/$(id -un)/scratch"
fi
mkscratch() { mktemp -p "$scratch_dir" "wayofexile-ring.XXXXXX"; }

ssh_opts="-i $key -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30"
mux_opts="-o ControlMaster=auto -o ControlPath=$HOME/.ssh/wayofexile-ring-cm-%C -o ControlPersist=600"
entry() { ssh $ssh_opts $mux_opts "ops@$host" "$@"; }

acquire_local_lock() {
  exec 8>"$scratch_dir/wayofexile-web-ring.lock"
  if ! flock -n 8; then
    echo "ring: another local ring run is active; waiting" >&2
    flock 8
  fi
}

take_lock() {
  acquire_local_lock
  give_up_at=$(($(date +%s) + lock_wait))
  waits=0
  while :; do
    answer=0
    if [ "$waits" -eq 0 ]; then entry lock || answer=$?; else entry lock 2> /dev/null || answer=$?; fi
    [ "$answer" -ne 0 ] || break
    [ "$answer" -eq "$lock_held" ] || { echo "ring: the droplet did not give the deploy lock (exit $answer)" >&2; exit 1; }
    waits=$((waits + 1))
    if [ "$waits" -eq 1 ]; then
      echo "ring: holding local ring flock; freeing any stale ring lock on droplet" >&2
      entry unlock || true
      continue
    fi
    [ "$(date +%s)" -lt "$give_up_at" ] || { echo "ring: the deploy lock stayed taken for $((lock_wait / 60)) minutes" >&2; exit 1; }
    sleep 3
  done
  trap 'entry unlock || true; [ -z "${tunnel:-}" ] || kill "$tunnel" 2>/dev/null || true' EXIT
  trap 'exit 143' TERM
  trap 'exit 130' INT
  trap 'exit 129' HUP
}

sums_here() { (cd deploy && find . -type f | LC_ALL=C sort | xargs sha256sum | grep -E "$rollout_reads"); }
sums_there() {
  all=$(entry sums)
  printf '%s\n' "$all" | grep -E "$rollout_reads" || true
}
differing() {
  { printf '%s\n' "$1"; printf '%s\n' "$2"; } | LC_ALL=C sort | uniq -u | cut -c69- | sed '/^$/d' | LC_ALL=C sort -u | tr '\n' ' ' | sed 's/ $//'
}

carry_rollout_files() {
  mine=$(sums_here) || { echo "ring: this commit has none of the rollout files under deploy/" >&2; exit 1; }
  theirs=$(sums_there) || { echo "ring: the droplet did not list its deploy/ files" >&2; exit 1; }
  [ "$mine" != "$theirs" ] || return 0
  changed=$(differing "$mine" "$theirs")
  present=
  for name in $rollout_files; do
    [ ! -e "deploy/$name" ] || present="$present $name"
  done
  pack=$(mkscratch)
  (cd deploy && tar -cf "$pack" $present) || { rm -f "$pack"; echo "ring: could not pack rollout files: $changed" >&2; exit 1; }
  installed=0
  entry install "$release" "$(sha256sum < "$pack" | cut -c1-64)" < "$pack" || installed=$?
  rm -f "$pack"
  [ "$installed" -eq 0 ] || { echo "ring: the droplet refused rollout files: $changed (exit $installed)" >&2; exit 1; }
  [ "$mine" = "$(sums_there)" ] || { echo "ring: droplet rollout files still differ after install: $changed" >&2; exit 1; }
  echo "ring: installed this commit's copy of: $changed"
}

deploy() {
  [ -f "$key" ] || { echo "ring: medaware has no ring key at $key" >&2; exit 1; }
  [ "$(entry release)" != "$release" ] || { echo "ring: $release already serves"; return 0; }

  take_lock
  built=$(mkscratch)
  attempt=1
  while :; do
    bash deploy/build.sh "$repo" "$sha" > "$built" 2>&1 || true
    cat "$built"
    grep -qx "built $sha" "$built" && break
    grep -q 'Canceled: rpc error: code = Canceled desc = context canceled' "$built" && [ "$attempt" -lt "$build_attempts" ] || { rm -f "$built"; echo "ring: the build gave no image" >&2; exit 1; }
    attempt=$((attempt + 1))
    echo "ring: buildkit dropped session under load; retrying build" >&2
  done
  rm -f "$built"
  entry refresh

  entry registry
  ssh $ssh_opts -o ExitOnForwardFailure=yes -N -L "127.0.0.1:$port:127.0.0.1:5077" "ops@$host" > /dev/null 2>&1 &
  tunnel=$!
  tries=0
  while :; do
    kill -0 "$tunnel" 2>/dev/null || { echo "ring: ssh tunnel to droplet registry exited" >&2; exit 1; }
    if curl -sf --max-time 2 -o /dev/null "http://127.0.0.1:$port/v2/"; then break; fi
    tries=$((tries + 1))
    [ "$tries" -lt 150 ] || { echo "ring: no path to the droplet's registry" >&2; exit 1; }
    sleep 0.1
  done
  at=127.0.0.1:$port/wayofexile-web-app:$release
  sudo -n docker tag "wayofexile-web-app:$release" "$at"
  pushed=0
  sudo -n docker push -q "$at" > /dev/null || pushed=1
  sudo -n docker rmi "$at" > /dev/null 2>&1 || true
  kill "$tunnel" 2>/dev/null || true
  wait "$tunnel" 2>/dev/null || true
  tunnel=
  [ "$pushed" = 0 ] || { echo "ring: the image did not reach the droplet's registry" >&2; exit 1; }

  entry pull "$release"
  carry_rollout_files
  entry rollout "$release"
  echo "ring: $release is live"
  sudo -n docker images wayofexile-web-app --format '{{.Tag}}' | grep -vx "$release" | tail -n +"$kept_images" | while read -r tag; do
    sudo -n docker rmi "wayofexile-web-app:$tag" > /dev/null 2>&1 || true
  done
}

check() {
  serving=$(entry release)
  [ "$serving" = "$release" ] || { echo "ring: $serving serves, not $release" >&2; exit 1; }
  bad=0
  answers=$(mkscratch)
  health_body=$(mkscratch)
  trap 'rm -f "$answers" "$health_body"' EXIT
  for path in /up "/?v=$release" "/link?v=$release" "/privacy?v=$release" "/api/v1/public/characters?v=$release"; do
    {
      code=$(curl -s -o /dev/null --max-time 30 -w '%{http_code}' "$site$path" || true)
      printf '%s %s\n' "$code" "$path"
    } >>"$answers" &
  done
  {
    code=$(curl -s -o "$health_body" --max-time 30 -w '%{http_code}' "$site/api/v1/health?v=$release" || true)
    grep -q '"status":"ok"' "$health_body" || code="$code-without-ok"
    printf '%s %s\n' "$code" /api/v1/health
  } >>"$answers" &
  wait
  while read -r code path; do
    echo "ring: $code $path"
    [ "$code" = 200 ] || bad=1
  done <"$answers"
  [ "$bad" = 0 ] || { echo "ring: a live endpoint did not answer 200 on $release" >&2; exit 1; }
}

rollback() {
  [ -f "$key" ] || return 0
  if [ "$(entry release)" != "$release" ]; then
    echo "ring: $release does not serve, nothing to roll back"
    return 0
  fi
  take_lock
  entry rollback
  echo "ring: rolled back from $release to $(entry release)"
}

case "${1:-}" in
  deploy) deploy ;;
  check) check ;;
  rollback) rollback ;;
  *)
    echo "ring.sh deploy | check | rollback" >&2
    exit 2
    ;;
esac
