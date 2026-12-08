<?php

namespace App\Support;

use App\Enums\UploadGroup;
use App\Models\Character;

final readonly class CharacterCard
{
    public function __construct(
        public string $url,
        public string $name,
        public string $className,
        public string $color,
        public string $level,
        public ?string $areaName,
        public bool $areasShared,
        public string $where,
        public ?string $artUrl,
        public string $maps,
        public string $bonuses,
        public string $deaths,
        public int $earned,
        public int $missed,
        public int $total,
        public string $synced,
    ) {}

    public static function from(Character $character): self
    {
        $sharesAreas = $character->sharesGroup(UploadGroup::Areas);
        $total = $character->totalBonusesCount();
        $run = $character->activeMapRun();
        $tier = $run !== null ? (int) ($run['tier'] ?? 0) : 0;

        return new self(
            url: route('characters.show', $character->slug),
            name: $character->name,
            className: $character->class_name ?? 'Exile',
            color: Format::classColor($character->class_name),
            level: $character->level !== null ? (string) $character->level : '--',
            areaName: $sharesAreas ? $character->area_name : null,
            areasShared: $sharesAreas,
            where: $tier > 0 ? 'Tier '.$tier.' map' : ZoneArt::actForLevel($character->level)->place,
            artUrl: $sharesAreas && $character->area_name !== null ? ZoneArt::areaUrl($character->area_id, $character->level) : null,
            maps: $sharesAreas ? number_format((int) ($character->maps_completed ?? 0)) : '--',
            bonuses: $total > 0 ? $character->earnedBonusesCount().' of '.$total : '--',
            deaths: $character->sharesGroup(UploadGroup::Deaths) ? number_format((int) ($character->deaths ?? 0)) : '--',
            earned: $character->earnedBonusesCount(),
            missed: $character->missedBonusesCount(),
            total: $total,
            synced: $character->last_synced_at?->diffForHumans() ?? '--',
        );
    }

    public function pipState(int $index): string
    {
        return match (true) {
            $index < $this->earned => 'earned',
            $index < $this->earned + $this->missed => 'missed',
            default => 'upcoming',
        };
    }
}
