# Hosting

`wayofexile.com` runs on a DigitalOcean droplet behind Cloudflare, matching `scarlet-web`'s hosting, zero-downtime blue/green rollout, deploy-only ring, and log-watch layout.

## Layout

| Part | Configuration |
| --- | --- |
| Droplet | `wayofexile-web`, `nyc3`, `s-2vcpu-4gb` (2 vCPU, 4 GB RAM, 80 GB disk), Ubuntu 24.04, 2 GB swap, DigitalOcean backups and monitoring enabled |
| Cloudflare | Zone `wayofexile.com`: proxied `A` and `AAAA` for apex and `www`, SSL `Full (strict)`, Authenticated Origin Pulls enabled, Always Use HTTPS enabled, minimum TLS 1.2, TLS 1.3 enabled, public page Cache Rules |
| Containers | `web` (nginx on host network), `app-blue` / `app-green` (php-fpm on `127.0.0.1:9001` / `9002`), `schedule` (`schedule:work`), `postgres` (`postgres:18.7-bookworm`), `redis` (`redis:8.10.3-alpine`), `registry` (`registry:3.1.2` on `127.0.0.1:5077`) |
| Access | Tailscale only (`ssh ops@wayofexile-web` with server-only key; no inbound port 22 on DigitalOcean firewall). Droplet carries `tag:server` with key expiry disabled |
| Paths on droplet | `/srv/wayofexile-web` (`.env` and `.db-admin.env` mode 600, `tls/`, `state/`, `nginx/`, `public/`, `backups/`, `deploy/`) |

## Access and firewall

- DigitalOcean cloud firewall `wayofexile-web` allows inbound TCP 80 and 443 from Cloudflare's IPv4 and IPv6 ranges only. No public port 22.
- `sshd` disables root login and passwords, permitting only `ops` (and `wayofexile-logs`, forced to `/usr/local/sbin/wayofexile-log-stream`).
- PostgreSQL runs inside the compose backend network with least-privilege `wayofexile_app` as database owner and a separate `postgres` admin password (`DB_ADMIN_PASSWORD`) for setup and dumps.
- nginx trusts `CF-Connecting-IP` only from Cloudflare ranges (`deploy/nginx/cloudflare-ips.conf`), strips unverified clients via Authenticated Origin Pulls (`tls/origin-pull-ca.pem`), rejects unknown HTTPS SNIs, and redirects `www.wayofexile.com` to `https://wayofexile.com`.

## Deploy and live ring

Every ship to `main` touching app, image, or rollout files deploys automatically through the `live` ring in `Medalink/roster` (`flows/wayofexile-web.toml`):

1. `scripts/deploy/ring.sh deploy` builds `wayofexile-web-app:<sha12>` on `medaware` through `fleet slot`, pushes only new layers over an SSH tunnel to `127.0.0.1:5077` on the droplet, installs changed rollout files via `/usr/local/sbin/wayofexile-deploy-entry`, and triggers `deploy/rollout.sh`.
2. `deploy/rollout.sh` runs expand-only migrations (`php artisan migrate --force`), boots the idle php-fpm slot (`app-blue` or `app-green`), verifies `/up` (with DB query) 5 times plus `/` and `/api/v1/health` via loopback nginx (`8091`/`8092`), copies built assets into `/srv/wayofexile-web/public`, reloads nginx to the new upstream, drains and stops the old slot, restarts `schedule`, and prunes old images and registry manifests.
3. `scripts/deploy/ring.sh check` verifies the serving release SHA and checks `/up`, `/`, `/link`, `/privacy`, `/api/v1/health`, and `/api/v1/public/characters` live through Cloudflare, rolling back automatically on failure.

Manual operations from `medaviper` (Git Bash) or `medaware`:

```sh
bin/deploy [ref]        # build and roll out ref (default main)
bin/deploy rollback     # roll back to previous release (code only)
bin/deploy status       # containers, Cloudflare status, backups
bin/deploy logs [svc]   # follow container logs
bin/deploy backup       # trigger immediate pg_dump
```

## Backups

`wayofexile-backup.timer` runs `deploy/backup.sh` nightly at `03:20 UTC`, saving compressed custom-format `pg_dump` archives under `/srv/wayofexile-web/backups/` with 7-day local retention alongside DigitalOcean automated droplet backups. If `/etc/wayofexile-web/r2.env` and `/etc/wayofexile-web/backup-age.pub` are installed, dumps are also age-encrypted and synced to Cloudflare R2.

## Error watch

`wayofexile-logs@wayofexile-web` is a locked-down SSH user forced to `/usr/local/sbin/wayofexile-log-stream`, feeding `WAYOFEXILE-RELEASE`, `WAYOFEXILE-LOG` (`OneLineFormatter`), and `WAYOFEXILE-5XX` lines to the flow engine's `logs` watch on `medaware`.
