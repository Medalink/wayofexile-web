<?php

namespace App\Support;

use App\Enums\UploadGroup;
use App\Models\Character;

/**
 * @phpstan-import-type GearView from GearSnapshotView
 *
 * @phpstan-type Tile array{state: string, reward: string, where: string, boss: string}
 * @phpstan-type BonusAct array{name: string, art: string, earned: int, total: int, tiles: list<Tile>}
 * @phpstan-type Run array{tier: string, name: string, level: int, duration: string, share: float, portals: int, deaths: int, active: bool}
 * @phpstan-type Split array{level: int, duration: string, share: float, deaths: int, current: bool}
 * @phpstan-type Build array{name: string, chips: list<string>, skills: int, items: int, passives: int, url: ?string}
 */
final readonly class CharacterProfile
{
    /**
     * @param  list<array{label: string, value: string}>  $figures
     * @param  list<BonusAct>  $bonusActs
     * @param  list<Run>  $runs
     * @param  list<Split>  $splits
     * @param  ?Build  $build
     * @param  ?GearView  $gear
     */
    public function __construct(
        public Character $character,
        public string $color,
        public ?int $level,
        public string $artUrl,
        public ?string $areaName,
        public ?string $tierLine,
        public array $figures,
        public bool $sharesAreas,
        public bool $sharesDeaths,
        public bool $sharesRewards,
        public bool $sharesLevels,
        public array $bonusActs,
        public array $runs,
        public array $splits,
        public ?array $build,
        public ?array $gear = null,
    ) {}

    public static function from(Character $character): self
    {
        $sharesAreas = $character->sharesGroup(UploadGroup::Areas);
        $sharesDeaths = $character->sharesGroup(UploadGroup::Deaths);
        $sharesRewards = $character->sharesGroup(UploadGroup::Rewards);
        $sharesLevels = $character->sharesGroup(UploadGroup::Levels);
        $bonuses = $sharesRewards && is_array($character->campaign_bonuses) ? $character->campaign_bonuses : [];
        $mapRuns = $sharesAreas && is_array($character->map_runs) ? $character->map_runs : [];
        $levelTimes = $sharesLevels && is_array($character->level_times) ? $character->level_times : [];
        $run = $character->activeMapRun();
        $tier = $run !== null ? (int) ($run['tier'] ?? 0) : 0;
        $gear = $character->sharesGroup(UploadGroup::Gear) && is_array($character->gear_snapshot)
            ? GearSnapshotView::from($character->gear_snapshot)
            : null;

        return new self(
            character: $character,
            color: Format::classColor($character->class_name),
            level: $character->level,
            artUrl: $sharesAreas
                ? ZoneArt::areaUrl($character->area_id, $character->level)
                : ZoneArt::actUrl(ZoneArt::actForLevel($character->level)),
            areaName: $sharesAreas ? $character->area_name : null,
            tierLine: $tier > 0 ? 'Tier '.$tier.' map' : null,
            figures: self::figures($character, $bonuses, $sharesAreas, $sharesLevels, $sharesDeaths, $sharesRewards),
            sharesAreas: $sharesAreas,
            sharesDeaths: $sharesDeaths,
            sharesRewards: $sharesRewards,
            sharesLevels: $sharesLevels,
            bonusActs: self::bonusActs($bonuses),
            runs: self::runs($mapRuns, $sharesDeaths),
            splits: self::splits($levelTimes, $sharesDeaths),
            build: $character->sharesGroup(UploadGroup::Builds) ? self::build($character) : null,
            gear: $gear,
        );
    }

    /**
     * @param  list<array<string, mixed>>  $bonuses
     * @return list<array{label: string, value: string}>
     */
    private static function figures(Character $character, array $bonuses, bool $areas, bool $levels, bool $deaths, bool $rewards): array
    {
        $figures = [];
        if ($character->sharesGroup(UploadGroup::Sessions)) {
            $figures[] = ['label' => 'Session time', 'value' => Format::compactDuration($character->session_secs)];
        }
        if ($levels) {
            $figures[] = ['label' => 'XP per hour', 'value' => Format::xpRate($character->xp_per_hour)];
        }
        if ($areas) {
            $figures[] = ['label' => 'Waystone maps', 'value' => number_format($character->maps_completed ?? 0)];
            $figures[] = ['label' => 'Average map clear', 'value' => Format::compactDuration($character->map_avg_secs)];
        }
        if ($deaths) {
            $figures[] = ['label' => 'Deaths', 'value' => number_format($character->deaths ?? 0)];
        }
        if ($rewards && $bonuses !== []) {
            $figures[] = ['label' => 'Campaign bonuses', 'value' => $character->earnedBonusesCount().' of '.$character->totalBonusesCount()];
        }

        return $figures;
    }

    /**
     * @param  list<array<string, mixed>>  $bonuses
     * @return list<BonusAct>
     */
    private static function bonusActs(array $bonuses): array
    {
        $acts = [];
        foreach (Format::groupBonuses($bonuses) as $name => $rows) {
            $tiles = [];
            $earned = 0;
            foreach ($rows as $bonus) {
                $state = (string) ($bonus['status'] ?? 'upcoming');
                $state = in_array($state, ['earned', 'missed'], true) ? $state : 'upcoming';
                $earned += $state === 'earned' ? 1 : 0;
                $tiles[] = [
                    'state' => $state,
                    'reward' => (string) ($bonus['reward'] ?? '--'),
                    'where' => (string) ($bonus['areaName'] ?? '--').' · level '.(int) ($bonus['level'] ?? 0),
                    'boss' => ! empty($bonus['boss']) ? (string) $bonus['boss'] : 'No boss',
                ];
            }
            $acts[] = [
                'name' => $name,
                'art' => ZoneArt::actUrl(ZoneArt::actForLevel((int) ($rows[0]['level'] ?? 1))),
                'earned' => $earned,
                'total' => count($tiles),
                'tiles' => $tiles,
            ];
        }

        return $acts;
    }

    /**
     * @param  list<array<string, mixed>>  $mapRuns
     * @return list<Run>
     */
    private static function runs(array $mapRuns, bool $sharesDeaths): array
    {
        $longest = 1;
        foreach ($mapRuns as $run) {
            $longest = max($longest, (int) ($run['secs'] ?? 0));
        }

        $runs = [];
        foreach ($mapRuns as $run) {
            $secs = isset($run['secs']) ? (int) $run['secs'] : null;
            $runs[] = [
                'tier' => 'T'.(int) ($run['tier'] ?? 0),
                'name' => (string) ($run['areaName'] ?? $run['areaId'] ?? '--'),
                'level' => (int) ($run['areaLevel'] ?? 0),
                'duration' => Format::duration($secs),
                'share' => round(($secs ?? 0) / $longest, 4),
                'portals' => (int) ($run['portals'] ?? 0),
                'deaths' => $sharesDeaths ? (int) ($run['deaths'] ?? 0) : 0,
                'active' => ! empty($run['active']),
            ];
        }

        return $runs;
    }

    /**
     * @param  list<array<string, mixed>>  $levelTimes
     * @return list<Split>
     */
    private static function splits(array $levelTimes, bool $sharesDeaths): array
    {
        $slowest = 1;
        foreach ($levelTimes as $split) {
            $slowest = max($slowest, (int) ($split['secs'] ?? 0));
        }

        $splits = [];
        $currentTaken = false;
        foreach ($levelTimes as $split) {
            $secs = isset($split['secs']) ? (int) $split['secs'] : null;
            $current = ! $currentTaken && empty($split['done']);
            $currentTaken = $currentTaken || $current;
            $splits[] = [
                'level' => (int) ($split['level'] ?? 0),
                'duration' => Format::duration($secs),
                'share' => round(($secs ?? 0) / $slowest, 4),
                'deaths' => $sharesDeaths ? (int) ($split['deaths'] ?? 0) : 0,
                'current' => $current,
            ];
        }

        return $splits;
    }

    /** @return ?Build */
    private static function build(Character $character): ?array
    {
        $build = $character->build_summary;
        if (! is_array($build)) {
            return null;
        }

        $chips = [];
        foreach (['ascendancy', 'format'] as $key) {
            if (! empty($build[$key])) {
                $chips[] = $key === 'format' ? strtoupper((string) $build[$key]) : (string) $build[$key];
            }
        }
        if (! empty($build['author'])) {
            $chips[] = 'Author: '.(string) $build['author'];
        }

        return [
            'name' => (string) ($build['name'] ?? 'Unnamed build'),
            'chips' => $chips,
            'skills' => (int) ($build['skillCount'] ?? 0),
            'items' => (int) ($build['itemCount'] ?? 0),
            'passives' => (int) ($build['passiveCount'] ?? 0),
            'url' => Format::safeHttpsUrl($build['sourceUrl'] ?? null),
        ];
    }
}
