# Way of Exile Web

Companion website and opt-in sync API for [Way of Exile](https://github.com/Medalink/wayofexile-app), the Path of Exile 2 desktop companion and overlay. Built on Laravel 13, PHP 8.5, PostgreSQL 18, and the Signal design system (vendored in `public/vendor/signal/`).

## Sync API (`/api/v1`)

- `GET /api/v1/health` — liveness check.
- `POST /api/v1/installs` — registers a desktop install and returns `{ installId, token }` (only the SHA-256 hash of `token` is stored).
- `GET /api/v1/installs/me` — returns `{ linked, accountName }` for an authenticated install (`Authorization: Bearer <token>` and `x-install-id`).
- `POST /api/v1/upload/sync` — stores only the opt-in groups sent by the desktop app (`sessions`, `areas`, `levels`, `deaths`, `rewards`, `builds`), clears groups the player switched off, and returns `{ ok, linked, accountName, refused, characterSlug }`.
- `POST /api/v1/installs/link-code` — issues a single-use, time-limited `WOX-XXXX-XXXX` code to redeem on `/link`.
- `DELETE /api/v1/installs/me/link` — unlinks the install (`204 No Content`).
- `GET /api/v1/public/characters` and `GET /api/v1/public/characters/{slug}` — public read-only character summaries filtered by each character's shared groups.

## Verification

Run on Linux with PHP 8.5 (`pdo_pgsql`), PostgreSQL 18, and Chromium:

```bash
composer check
pnpm run build
node e2e/boot.mjs
```

PHPStan runs Larastan at level 8 with no baseline file.

## Deployment notes

- Set `WAYOFEXILE_TRUSTED_PROXIES` to the reverse proxy IP/CIDR (or `*` behind a locked-down proxy) so rate limiters key on client IPs rather than the proxy address.
- Run `php artisan schedule:run` every minute (cron) so the daily `wayofexile:prune` command trims old sync logs and expired link codes.

