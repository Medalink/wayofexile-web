<?php

namespace App\Support;

final class PathLayout
{
    public const ROWS = 4;

    private const NARROWEST_RULER_PX = 820;

    private const FLAG_FRAME_PX = 34;

    private const NAME_PX_PER_COLUMN = 11;

    private const LEVEL_PX_PER_CHAR = 9.6;

    private const MAX_NAME_PX = 224;

    private const GAP_PX = 10;

    /**
     * @param  list<PathPin>  $pins
     * @return list<PathPin>
     */
    public static function assignRows(array $pins): array
    {
        usort($pins, static fn (PathPin $a, PathPin $b): int => $a->level <=> $b->level);

        $taken = array_fill(0, self::ROWS, []);
        $placed = [];
        foreach ($pins as $pin) {
            $span = self::span($pin);
            $row = self::firstFreeRow($taken, $span);
            if ($row === null) {
                $placed[] = $pin->withoutFlag();

                continue;
            }
            $taken[$row][] = $span;
            $placed[] = $pin->withRow($row);
        }

        return $placed;
    }

    /**
     * @param  array<int, list<array{float, float}>>  $taken
     * @param  array{float, float}  $span
     */
    private static function firstFreeRow(array $taken, array $span): ?int
    {
        foreach ($taken as $row => $spans) {
            $free = true;
            foreach ($spans as $other) {
                if ($span[0] < $other[1] + self::GAP_PX && $other[0] < $span[1] + self::GAP_PX) {
                    $free = false;
                    break;
                }
            }
            if ($free) {
                return $row;
            }
        }

        return null;
    }

    /** @return array{float, float} */
    private static function span(PathPin $pin): array
    {
        $width = self::FLAG_FRAME_PX
            + min(mb_strwidth($pin->name) * self::NAME_PX_PER_COLUMN, self::MAX_NAME_PX)
            + strlen((string) $pin->level) * self::LEVEL_PX_PER_CHAR;
        $at = ($pin->level - 0.5) / ZoneArt::MAX_LEVEL * self::NARROWEST_RULER_PX;

        return $pin->flipped() ? [$at - 2 - $width, $at - 2] : [$at + 2, $at + 2 + $width];
    }
}
