<?php

namespace App\Support;

use App\Enums\UploadGroup;
use App\Models\Character;

final readonly class FeaturedStage
{
    public const TIERS = 16;

    /** @param list<array{label: string, value: string}> $figures */
    public function __construct(
        public bool $sample,
        public ?string $url,
        public string $name,
        public string $className,
        public string $color,
        public string $level,
        public ?string $place,
        public string $zone,
        public ?int $tier,
        public ?int $areaLevel,
        public array $figures,
        public string $artUrl,
        public string $groups,
        public string $updated,
    ) {}

    public function tierLabel(): string
    {
        return $this->tier > self::TIERS ? 'Tier '.$this->tier : 'Tier '.$this->tier.' of '.self::TIERS;
    }

    public static function sample(): self
    {
        return new self(
            sample: true,
            url: null,
            name: 'Ashbreaker',
            className: 'Titan',
            color: Format::classColor('Titan'),
            level: '84',
            place: 'Maps',
            zone: 'Rustbowl',
            tier: 15,
            areaLevel: 79,
            figures: [
                ['label' => 'XP per hour', 'value' => Format::xpRate(18_500_000)],
                ['label' => 'Waystone maps', 'value' => '14'],
                ['label' => 'Campaign bonuses', 'value' => '9 of 11'],
            ],
            artUrl: ZoneArt::areaUrl('MapRustbowl', 84),
            groups: '',
            updated: '',
        );
    }

    public static function from(Character $character): self
    {
        $sharesAreas = $character->sharesGroup(UploadGroup::Areas);
        $run = $character->activeMapRun();
        $tier = $run !== null ? (int) ($run['tier'] ?? 0) : 0;
        $areaName = $sharesAreas ? $character->area_name : null;

        $figures = [
            ['label' => 'XP per hour', 'value' => $character->sharesGroup(UploadGroup::Levels) ? Format::xpRate($character->xp_per_hour) : '--'],
            ['label' => 'Waystone maps', 'value' => $sharesAreas ? number_format((int) ($character->maps_completed ?? 0)) : '--'],
        ];
        if ($character->sharesGroup(UploadGroup::Rewards) && $character->totalBonusesCount() > 0) {
            $figures[] = ['label' => 'Campaign bonuses', 'value' => $character->earnedBonusesCount().' of '.$character->totalBonusesCount()];
        }

        return new self(
            sample: false,
            url: route('characters.show', $character->slug),
            name: $character->name,
            className: $character->class_name ?? 'Exile',
            color: Format::classColor($character->class_name),
            level: $character->level !== null ? (string) $character->level : '--',
            place: $areaName !== null ? ($tier > 0 ? 'Maps' : ZoneArt::actForLevel($character->level)->place) : null,
            zone: $areaName ?? ($character->class_name ?? 'Exile'),
            tier: $tier > 0 ? $tier : null,
            areaLevel: $tier > 0 ? (int) ($run['areaLevel'] ?? 0) : null,
            figures: $figures,
            artUrl: $sharesAreas ? ZoneArt::areaUrl($character->area_id, $character->level) : ZoneArt::actUrl(ZoneArt::actForLevel($character->level)),
            groups: $character->shared_groups !== [] ? implode(', ', $character->shared_groups) : 'header only',
            updated: $character->last_synced_at?->toIso8601String() ?? '--',
        );
    }
}
