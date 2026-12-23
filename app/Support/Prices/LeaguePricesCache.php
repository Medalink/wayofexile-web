<?php

namespace App\Support\Prices;

use Illuminate\Support\Facades\Cache;

final class LeaguePricesCache
{
    private const KEY_PREFIX = 'prices:v1:league:';

    private const LOCK_PREFIX = 'prices:v1:lock:';

    public static function normalize(string $slug): string
    {
        return strtolower(trim($slug));
    }

    public static function isPrivateSlug(string $slug): bool
    {
        return preg_match('/-pl\d+$/', self::normalize($slug)) === 1;
    }

    public static function key(string $slug): string
    {
        return self::KEY_PREFIX.self::normalize($slug);
    }

    public static function lockKey(string $slug): string
    {
        return self::LOCK_PREFIX.self::normalize($slug);
    }

    public static function forget(string $slug): void
    {
        $normalized = self::normalize($slug);
        if ($normalized === '') {
            return;
        }

        Cache::forget(self::KEY_PREFIX.$normalized);
    }

    /** @param  iterable<string>  $slugs */
    public static function forgetMany(iterable $slugs): void
    {
        /** @var array<string, true> $seen */
        $seen = [];
        foreach ($slugs as $slug) {
            $normalized = self::normalize($slug);
            if ($normalized === '' || isset($seen[$normalized])) {
                continue;
            }
            $seen[$normalized] = true;
            Cache::forget(self::KEY_PREFIX.$normalized);
        }
    }
}
