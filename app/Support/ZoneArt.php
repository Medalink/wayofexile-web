<?php

namespace App\Support;

final class ZoneArt
{
    public const MAX_LEVEL = 100;

    /** @return list<ZoneAct> */
    public static function acts(): array
    {
        return [
            new ZoneAct('Act 1', 'Act 1', 1, 15, 'oldforest'),
            new ZoneAct('Act 2', 'Act 2', 16, 32, 'caravanlandscape'),
            new ZoneAct('Act 3', 'Act 3', 33, 45, 'act3sacrifice'),
            new ZoneAct('Act 4', 'Act 4', 46, 53, 'act4sailing'),
            new ZoneAct('Interlude', 'Interlude', 54, 64, 'act4trade'),
            new ZoneAct('Maps', 'Maps', 65, 80, 'atlasloadingscreen'),
            new ZoneAct('To level 100', 'Maps', 81, self::MAX_LEVEL, null),
        ];
    }

    public static function actForLevel(?int $level): ZoneAct
    {
        $acts = self::acts();
        $clamped = min(self::MAX_LEVEL, max(1, $level ?? 1));
        foreach ($acts as $act) {
            if ($act->contains($clamped)) {
                return $act;
            }
        }

        return $acts[0];
    }

    public static function actUrl(ZoneAct $act): string
    {
        return self::path($act->art ?? self::atlas());
    }

    public static function areaUrl(?string $areaId, ?int $level): string
    {
        if ($areaId !== null) {
            $art = self::areas()[$areaId] ?? null;
            if ($art !== null) {
                return self::path($art);
            }
            if (str_starts_with($areaId, 'Map')) {
                return self::path(self::atlas());
            }
        }

        return self::actUrl(self::actForLevel($level));
    }

    private static function path(string $art): string
    {
        return '/art/zones/zone-'.$art.'.webp';
    }

    private static function atlas(): string
    {
        $atlas = config('zone_art.atlas');

        return is_string($atlas) ? $atlas : 'atlasloadingscreen';
    }

    /** @return array<string, string> */
    private static function areas(): array
    {
        $areas = config('zone_art.areas');

        /** @var array<string, string> $table */
        $table = is_array($areas) ? $areas : [];

        return $table;
    }
}
