#!/bin/sh
# Idempotent droplet setup for /srv/wayofexile-web. Safe to re-run; never overwrites existing secrets.
set -eu
base=/srv/wayofexile-web
cd "$base"
install -d -m 750 tls backups state
touch release.env releases
umask 077

if [ ! -f .env ]; then
  {
    cat <<EOF
APP_NAME="Way of Exile"
APP_ENV=production
APP_KEY=base64:$(openssl rand -base64 32)
APP_DEBUG=false
APP_URL=https://wayofexile.com
APP_LOCALE=en
APP_FALLBACK_LOCALE=en

LOG_CHANNEL=stack
LOG_STACK=single,stderr
LOG_LEVEL=warning

DB_CONNECTION=pgsql
DB_HOST=postgres
DB_PORT=5432
DB_DATABASE=wayofexile
DB_USERNAME=wayofexile_app
DB_PASSWORD=$(openssl rand -hex 24)
DB_SSLMODE=prefer

REDIS_CLIENT=phpredis
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=$(openssl rand -hex 24)
REDIS_DB=0
REDIS_CACHE_DB=1
REDIS_SESSION_DB=2
REDIS_PREFIX=wayofexile_
CACHE_PREFIX=wayofexile_cache_

CACHE_STORE=redis
SESSION_DRIVER=redis
SESSION_LIFETIME=120
SESSION_ENCRYPT=false
SESSION_SECURE_COOKIE=true
SESSION_COOKIE=wayofexile_session

WAYOFEXILE_RELEASE_VERSION=0.1.0
WAYOFEXILE_DOWNLOAD_URL=https://github.com/Medalink/wayofexile-app/releases/latest
WAYOFEXILE_LINK_CODE_TTL_MINUTES=15
WAYOFEXILE_REFUSED_GROUPS=
WAYOFEXILE_MAX_SYNC_BYTES=262144
WAYOFEXILE_MAX_CHARACTERS_PER_INSTALL=50
WAYOFEXILE_STATS_CACHE_SECONDS=30
WAYOFEXILE_TRUSTED_PROXIES=
WAYOFEXILE_RATE_REGISTER_PER_HOUR=20
WAYOFEXILE_RATE_SYNC_PER_MINUTE=30
WAYOFEXILE_RATE_LINK_CODE_PER_HOUR=20
WAYOFEXILE_RATE_LINK_REDEEM_PER_MINUTE=10
WAYOFEXILE_RATE_PUBLIC_PER_MINUTE=120
EOF
  } > .env
  chmod 600 .env
  echo "server: wrote .env (mode 600)"
fi
chmod 600 .env

if [ ! -f .db-admin.env ]; then
  printf 'DB_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .db-admin.env
  chmod 600 .db-admin.env
  echo "server: wrote .db-admin.env (mode 600)"
fi
chmod 600 .db-admin.env

[ -f state/aop.conf ] || cp deploy/nginx/aop-off.conf state/aop.conf
cp deploy/nginx/origin-pull-ca.pem tls/origin-pull-ca.pem

if [ ! -f tls/origin.key ]; then
  openssl ecparam -genkey -name prime256v1 -noout -out tls/origin.key
  chmod 600 tls/origin.key
  echo "server: made tls/origin.key"
fi
openssl req -new -key tls/origin.key -subj "/CN=wayofexile.com" -out tls/origin.csr
chmod 644 tls/origin.csr tls/origin-pull-ca.pem

sudo install -d -m 755 /etc/wayofexile-web
chmod +x deploy/dc deploy/backup.sh deploy/rollout.sh deploy/db-app-role.sh deploy/log-stream.sh deploy/install-log-user.sh
sudo cp deploy/systemd/wayofexile-backup.service deploy/systemd/wayofexile-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now wayofexile-backup.timer >/dev/null
if [ -s deploy/log-stream.pub ]; then
  sh deploy/install-log-user.sh
fi
echo "server: ready"
