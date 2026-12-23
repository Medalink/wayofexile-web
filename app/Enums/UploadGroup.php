<?php

namespace App\Enums;

enum UploadGroup: string
{
    case Sessions = 'sessions';
    case Areas = 'areas';
    case Levels = 'levels';
    case Deaths = 'deaths';
    case Rewards = 'rewards';
    case Builds = 'builds';
    case Gear = 'gear';

    /** @return list<string> */
    public static function allValues(): array
    {
        return array_map(
            static fn (self $group): string => $group->value,
            self::cases(),
        );
    }

    public function label(): string
    {
        return match ($this) {
            self::Sessions => 'Sessions',
            self::Areas => 'Areas and maps',
            self::Levels => 'Levels and XP',
            self::Deaths => 'Deaths',
            self::Rewards => 'Campaign bonuses',
            self::Builds => 'Active build',
            self::Gear => 'Gear, passives and PoB2 stats',
        };
    }

    public function description(): string
    {
        return match ($this) {
            self::Sessions => 'Current session duration and zone loading time totals.',
            self::Areas => 'Visited zones and endgame Waystone map runs (tier, duration, portals, deaths).',
            self::Levels => 'Level split timings and current XP per hour rate.',
            self::Deaths => 'Total death count recorded for the character.',
            self::Rewards => 'Permanent PoE2 campaign bonuses (earned, missed, and upcoming stops).',
            self::Builds => 'Active build name, author, ascendancy, source link, and gem/item/passive counts.',
            self::Gear => 'Equipped gear, skills, allocated passive tree nodes, and PoB2 DPS/EHP summary.',
        };
    }
}
