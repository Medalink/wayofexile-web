#!/bin/sh
# Forced command for the flow ring's SSH key on the wayofexile-web droplet.
# Installed by `bin/deploy ring-key` as /usr/local/sbin/wayofexile-deploy-entry (root-owned).
#
#   lock | refresh | unlock   take, extend, or free the deploy lock (ring-owned locks only)
#   registry                  start the loopback image registry when it is down
#   pull <release>            pull wayofexile-web-app:<release> from the loopback registry
#   install <release> <sha>   atomically install verified rollout files from tar on stdin
#   rollout <release>         deploy/rollout.sh <release>
#   rollback                  deploy/rollout.sh --rollback
#   release                   the currently serving release tag
#   sums                      sha256 of every file under deploy/
#   status                    container status and release.env
set -euf
cd /srv/wayofexile-web
set -- ${SSH_ORIGINAL_COMMAND:-}
verb=${1:-}
release=${2:-}
digest=${3:-}
lock=state/deploy.lock
registry=127.0.0.1:5077
stage=deploy.ring
pack=state/rollout-files.tar
pack_limit=1048576
installable='^(rollout[.]sh|dc|compose[.]yaml|db-app-role[.]sh|nginx/?|nginx/[A-Za-z0-9][A-Za-z0-9._-]*)$'

words() { [ "$1" -eq "$2" ] || { echo "ring: $verb takes $(($2 - 1)) argument(s)" >&2; exit 2; }; }
a_release() { printf '%s' "$release" | grep -Eq '^[0-9a-f]{12}$' || { echo "ring: a release is 12 hex digits" >&2; exit 2; }; }
refuse() {
  echo "ring: install refused: $1" >&2
  rm -rf $stage $pack $pack.names
  exit 1
}

case "$verb" in
  lock)
    words $# 1
    mkdir -p state
    if [ -d $lock ]; then
      taken_at=$(cat $lock/at 2>/dev/null || true)
      case "$taken_at" in '' | *[!0-9]*) taken_at=$(stat -c %Y $lock) ;; esac
      [ $(($(date +%s) - taken_at)) -le 2400 ] || rm -rf $lock
    fi
    mkdir $lock 2>/dev/null || { echo "ring: another deploy holds the lock" >&2; exit 75; }
    date +%s > $lock/at
    echo ring > $lock/by
    ;;
  refresh)
    words $# 1
    [ "$(cat $lock/by 2>/dev/null)" = ring ] || { echo "ring: refresh refused: ring does not hold lock" >&2; exit 1; }
    date +%s > $lock/at
    ;;
  unlock)
    words $# 1
    [ "$(cat $lock/by 2>/dev/null)" != ring ] || rm -rf $lock
    ;;
  registry)
    words $# 1
    curl -sf -o /dev/null http://$registry/v2/ || deploy/dc up -d --no-deps --wait registry >&2
    ;;
  pull)
    words $# 2
    a_release
    docker pull -q $registry/wayofexile-web-app:$release > /dev/null
    docker tag $registry/wayofexile-web-app:$release wayofexile-web-app:$release
    docker rmi $registry/wayofexile-web-app:$release > /dev/null
    ;;
  install)
    words $# 3
    a_release
    printf '%s' "$digest" | grep -Eq '^[0-9a-f]{64}$' || { echo "ring: install takes a release and the sha256 of the archive" >&2; exit 2; }
    exec 9> state/rollout.lock
    flock -w 300 9 || { echo "ring: install refused: a rollout or another install ran for 5 minutes" >&2; exit 1; }
    [ "$(cat $lock/by 2>/dev/null)" = ring ] || { echo "ring: install refused: the ring does not hold the deploy lock" >&2; exit 1; }
    [ -d deploy/nginx ] || [ ! -d deploy/nginx.old ] || mv deploy/nginx.old deploy/nginx
    rm -rf $stage $pack $pack.names
    head -c $((pack_limit + 1)) > $pack
    [ "$(wc -c < $pack)" -le $pack_limit ] || refuse "the archive is larger than $pack_limit bytes"
    [ "$(sha256sum < $pack | cut -c1-64)" = "$digest" ] || refuse "the archive is not the one the ring sent"
    [ "$(dd if=$pack bs=1 skip=257 count=5 2>/dev/null)" = ustar ] || refuse "stdin is not a plain tar archive"
    dd if=$pack bs=1 count=100 2>/dev/null | tr -d '\0' | grep -Eq "$installable" || refuse "stdin is not a plain tar archive"
    tar -tf $pack > $pack.names 2>/dev/null || refuse "stdin is not a plain tar archive"
    members=$(wc -l < $pack.names)
    [ "$(grep -Ec "$installable" $pack.names)" = "$members" ] || refuse "a rollout does not read $(grep -Ev "$installable" $pack.names | head -n 1)"
    [ "$(tar --numeric-owner -tvf $pack | grep -c '^[-d]')" = "$members" ] || refuse "a member is not a plain file or folder"
    [ "$(tar --numeric-owner -tvf $pack | awk '{ bytes += $3 } END { printf "%d", bytes }')" -le $pack_limit ] || refuse "the files are larger than $pack_limit bytes"
    mkdir $stage
    tar -C $stage --no-same-owner --no-same-permissions -xf $pack || refuse "the archive did not unpack"
    chmod -R u=rwX,go=rX $stage
    for needed in rollout.sh dc compose.yaml db-app-role.sh nginx/nginx.conf; do
      [ -f $stage/$needed ] || refuse "$needed is missing"
    done
    chmod 755 $stage/rollout.sh $stage/dc $stage/db-app-role.sh
    sh -n $stage/rollout.sh || refuse "rollout.sh does not parse"
    sh -n $stage/dc || refuse "dc does not parse"
    bash -n $stage/db-app-role.sh || refuse "db-app-role.sh does not parse"
    docker compose -f $stage/compose.yaml --env-file .env --env-file .db-admin.env --env-file release.env config -q >&2 || refuse "docker compose does not accept the stack"
    serving_nginx=$(docker inspect -f '{{.Image}}' wayofexile-web-web-1) || refuse "no nginx runs here to test the configuration with"
    docker run --rm --network none --entrypoint nginx \
      -v "$PWD/$stage/nginx:/etc/nginx/wayofexile:ro" -v "$PWD/state:/etc/nginx/state:ro" -v "$PWD/tls:/etc/nginx/tls:ro" \
      "$serving_nginx" -t -c /etc/nginx/wayofexile/nginx.conf >&2 || refuse "nginx does not accept the configuration"
    for name in rollout.sh dc compose.yaml db-app-role.sh; do
      mv $stage/$name deploy/$name
    done
    rm -rf deploy/nginx.old
    [ ! -d deploy/nginx ] || mv deploy/nginx deploy/nginx.old
    mv $stage/nginx deploy/nginx
    rm -rf deploy/nginx.old $stage $pack $pack.names
    printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$release" "$digest" >> state/ring-installs.log
    echo "ring: installed the rollout files of $release"
    ;;
  rollout)
    words $# 2
    a_release
    exec deploy/rollout.sh "$release"
    ;;
  rollback)
    words $# 1
    exec deploy/rollout.sh --rollback
    ;;
  release)
    words $# 1
    sed -n 's/^WAYOFEXILE_RELEASE=//p' release.env | tail -n 1
    ;;
  sums)
    words $# 1
    cd deploy
    set +f
    find . -type f | LC_ALL=C sort | xargs sha256sum
    ;;
  status)
    words $# 1
    deploy/dc ps
    cat release.env
    ;;
  *)
    echo "ring: this key runs lock, refresh, unlock, registry, pull, install, rollout, rollback, release, sums and status only" >&2
    exit 2
    ;;
esac
