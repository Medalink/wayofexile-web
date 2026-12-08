#!/bin/bash
# Builds wayofexile-web-app:<sha12> on the build host (medaware) through fleet slot.
# Prints `built <sha>` as its last line.
set -euo pipefail
umask 022
repo=$1
ref=$2
export PATH="$HOME/Dev/roster/bin:$PATH"
base=/data/$(id -un)/scratch/wayofexile-web-build
mkdir -p "$base"
cd "$base"

[ -d src/.git ] || git clone --quiet --depth 50 "$repo" src
cd src
git remote set-url origin "$repo"
git fetch --quiet --tags --prune origin
git fetch --quiet origin "$ref" 2>/dev/null || true
sha=$(git rev-parse --verify "origin/$ref^{commit}" 2>/dev/null || git rev-parse --verify "$ref^{commit}")
git checkout --quiet --force --detach "$sha"
git clean -ffdxq
find . -path ./.git -prune -o -exec chmod go+rX {} +
tag=${sha:0:12}

now() { date +%s.%N; }
phase() { awk -v a="$2" -v b="$3" -v n="$1" 'BEGIN { printf "phase %s %.1f\n", n, b - a }'; }

started=$(mktemp -p "$base" build-started.XXXXXX)
trap 'rm -f "$started"' EXIT
slot() { if command -v fleet >/dev/null; then fleet slot -- "$@"; else "$@"; fi; }
t_wait=$(now)
slot bash -c 'date +%s.%N > "$1"; shift; exec "$@"' _ "$started" \
  sudo -n docker build -f docker/prod.Dockerfile --target app -t "wayofexile-web-app:$tag" .
t_done=$(now)
t_start=$(cat "$started")
phase slot-wait "$t_wait" "$t_start"
phase docker-build "$t_start" "$t_done"

keep=5
running=$(sudo -n docker ps -a --format '{{.Image}}' | sed -n 's/^wayofexile-web-app://p' | sort -u)
for old in $(sudo -n docker images wayofexile-web-app --format '{{.Tag}}' | tail -n +"$((keep + 1))"); do
  case " $running " in *" $old "*) continue ;; esac
  sudo -n docker rmi "wayofexile-web-app:$old" >/dev/null 2>&1 || true
done
sudo -n docker builder prune -f --keep-storage 10GB >/dev/null 2>&1 || true

echo "built $sha"
