<?php

namespace App\Support\Warmap;

use App\Enums\WarmapLeague;

final class WarmapReplayCache
{
    /** @var list<int> */
    private const HOURS_SLOTS = [24, 168, 720, 4320];

    private const OTHER_SLOT = 'other';

    public static function key(WarmapLeague $league, int $hours): string
    {
        $slot = in_array($hours, self::HOURS_SLOTS, true) ? (string) $hours : self::OTHER_SLOT;

        return self::slotKey($league, $slot);
    }

    /** @return list<string> */
    public static function allKeys(WarmapLeague $league): array
    {
        $keys = [];
        foreach (self::HOURS_SLOTS as $hours) {
            $keys[] = self::slotKey($league, (string) $hours);
        }
        $keys[] = self::slotKey($league, self::OTHER_SLOT);

        return $keys;
    }

    private static function slotKey(WarmapLeague $league, string $slot): string
    {
        return "warmap:replay:v2:{$league->value}:{$slot}";
    }
}
