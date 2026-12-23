<?php

namespace App\Actions\Prices;

use App\Models\CurrencyPriceHour;
use App\Support\Prices\LeaguePricesCache;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

final class GetLeaguePricesAction
{
    private const LOCK_TTL_SECONDS = 10;

    private const LOCK_WAIT_SECONDS = 5;

    /**
     * @return array{encoded: string, etag: string}|null
     */
    public function handle(string $slug): ?array
    {
        $normalized = LeaguePricesCache::normalize($slug);
        if ($normalized === '' || LeaguePricesCache::isPrivateSlug($normalized)) {
            return null;
        }

        $ttl = (int) config('wayofexile.prices.cache_seconds', 300);
        $cacheKey = LeaguePricesCache::key($normalized);
        if ($ttl > 0) {
            $cached = $this->readCached($cacheKey);
            if ($cached !== null) {
                return $cached;
            }
        }

        $retentionDays = (int) config('wayofexile.prices.retention_days', 7);
        $cutoff = now()->utc()->startOfHour()->subHours($retentionDays * 24);

        $exists = CurrencyPriceHour::query()
            ->where('league_slug', $normalized)
            ->where('hour', '>=', $cutoff)
            ->exists();
        if (! $exists) {
            return null;
        }

        if ($ttl <= 0) {
            return $this->loadPayload($normalized, $cutoff);
        }

        try {
            /** @var array{encoded: string, etag: string}|null $result */
            $result = Cache::lock(LeaguePricesCache::lockKey($normalized), self::LOCK_TTL_SECONDS)
                ->block(self::LOCK_WAIT_SECONDS, function () use ($cacheKey, $normalized, $cutoff, $ttl): ?array {
                    $cached = $this->readCached($cacheKey);
                    if ($cached !== null) {
                        return $cached;
                    }

                    $loaded = $this->loadPayload($normalized, $cutoff);
                    if ($loaded !== null) {
                        Cache::put($cacheKey, $loaded, $ttl);
                    }

                    return $loaded;
                });

            return $result;
        } catch (LockTimeoutException) {
            return $this->readCached($cacheKey) ?? $this->loadPayload($normalized, $cutoff);
        }
    }

    /** @return array{encoded: string, etag: string}|null */
    private function readCached(string $cacheKey): ?array
    {
        $cached = Cache::get($cacheKey);
        if (! is_array($cached)) {
            return null;
        }

        $encoded = $cached['encoded'] ?? null;
        $etag = $cached['etag'] ?? null;
        if (! is_string($encoded) || ! is_string($etag)) {
            return null;
        }

        return [
            'encoded' => $encoded,
            'etag' => $etag,
        ];
    }

    /** @return array{encoded: string, etag: string}|null */
    private function loadPayload(string $normalized, Carbon $cutoff): ?array
    {
        /** @var list<object{league_name: string, league_slug: string, league_hour: string, divine_in_exalts: float|string, item_id: string, ex: float|string, low: float|string, high: float|string, volume: float|string, thin: bool|int, item_hour: string}> $rows */
        $rows = DB::select(
            <<<'SQL'
            WITH league_hours AS MATERIALIZED (
                SELECT id, league, league_slug, hour, divine_in_exalts
                FROM currency_price_hours
                WHERE league_slug = ?
                  AND hour >= ?
            ),
            latest_hour AS (
                SELECT league, league_slug, hour, divine_in_exalts
                FROM league_hours
                ORDER BY hour DESC
                LIMIT 1
            ),
            latest_items AS (
                SELECT cp.item_id, max(h.hour) AS item_hour
                FROM currency_prices cp
                INNER JOIN league_hours h ON h.id = cp.price_hour_id
                GROUP BY cp.item_id
            )
            SELECT
                lh.league AS league_name,
                lh.league_slug,
                lh.hour AS league_hour,
                lh.divine_in_exalts,
                cp.item_id,
                cp.ex,
                cp.low,
                cp.high,
                cp.volume,
                cp.thin,
                li.item_hour
            FROM latest_items li
            INNER JOIN league_hours ih ON ih.hour = li.item_hour
            INNER JOIN currency_prices cp ON cp.price_hour_id = ih.id AND cp.item_id = li.item_id
            CROSS JOIN latest_hour lh
            ORDER BY cp.item_id ASC
            SQL,
            [$normalized, $cutoff],
        );

        if ($rows === []) {
            return null;
        }

        $first = $rows[0];
        $items = [];
        foreach ($rows as $row) {
            $items[$row->item_id] = [
                'ex' => (float) $row->ex,
                'low' => (float) $row->low,
                'high' => (float) $row->high,
                'volume' => (float) $row->volume,
                'thin' => (bool) $row->thin,
                'hour' => Carbon::parse($row->item_hour)->utc()->toIso8601String(),
            ];
        }

        $payload = [
            'league' => $first->league_name,
            'slug' => $first->league_slug,
            'hour' => Carbon::parse($first->league_hour)->utc()->toIso8601String(),
            'divineInExalts' => (float) $first->divine_in_exalts,
            'items' => $items,
        ];

        $encoded = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);

        return [
            'encoded' => $encoded,
            'etag' => '"'.sha1($encoded).'"',
        ];
    }
}
