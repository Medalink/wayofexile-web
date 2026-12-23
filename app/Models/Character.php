<?php

namespace App\Models;

use App\Enums\UploadGroup;
use App\Support\GearSnapshotSanitizer;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $install_id
 * @property string $slug
 * @property string $name
 * @property string|null $class_name
 * @property int|null $level
 * @property string|null $patch
 * @property string|null $area_id
 * @property string|null $area_name
 * @property list<string> $shared_groups
 * @property int|null $session_secs
 * @property float|null $load_secs
 * @property int|null $xp_per_hour
 * @property int|null $deaths
 * @property int|null $maps_completed
 * @property int|null $map_avg_secs
 * @property list<string>|null $visited_areas
 * @property list<array<string, mixed>>|null $level_times
 * @property list<string>|null $rewards_earned
 * @property list<array<string, mixed>>|null $campaign_bonuses
 * @property list<array<string, mixed>>|null $map_runs
 * @property array<string, mixed>|null $build_summary
 * @property array<string, mixed>|null $gear_snapshot
 * @property int $sync_count
 * @property Carbon|null $last_synced_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 * @property-read Install $install
 */
final class Character extends Model
{
    /** @var list<string> */
    protected $fillable = [
        'install_id',
        'slug',
        'name',
        'class_name',
        'level',
        'patch',
        'area_id',
        'area_name',
        'shared_groups',
        'session_secs',
        'load_secs',
        'xp_per_hour',
        'deaths',
        'maps_completed',
        'map_avg_secs',
        'visited_areas',
        'level_times',
        'rewards_earned',
        'campaign_bonuses',
        'map_runs',
        'build_summary',
        'gear_snapshot',
        'sync_count',
        'last_synced_at',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'level' => 'integer',
            'shared_groups' => 'array',
            'session_secs' => 'integer',
            'load_secs' => 'float',
            'xp_per_hour' => 'integer',
            'deaths' => 'integer',
            'maps_completed' => 'integer',
            'map_avg_secs' => 'integer',
            'visited_areas' => 'array',
            'level_times' => 'array',
            'rewards_earned' => 'array',
            'campaign_bonuses' => 'array',
            'map_runs' => 'array',
            'build_summary' => 'array',
            'gear_snapshot' => 'array',
            'sync_count' => 'integer',
            'last_synced_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Install, $this> */
    public function install(): BelongsTo
    {
        return $this->belongsTo(Install::class);
    }

    public function sharesGroup(UploadGroup $group): bool
    {
        return in_array($group->value, $this->shared_groups, strict: true);
    }

    public function earnedBonusesCount(): int
    {
        return $this->bonusesWithStatus('earned');
    }

    public function missedBonusesCount(): int
    {
        return $this->bonusesWithStatus('missed');
    }

    /** @return array<string, mixed>|null */
    public function activeMapRun(): ?array
    {
        if (! $this->sharesGroup(UploadGroup::Areas) || ! is_array($this->map_runs)) {
            return null;
        }
        foreach ($this->map_runs as $run) {
            if (! empty($run['active'])) {
                return $run;
            }
        }

        return null;
    }

    public function totalBonusesCount(): int
    {
        if (! $this->sharesGroup(UploadGroup::Rewards) || ! is_array($this->campaign_bonuses)) {
            return 0;
        }

        return count($this->campaign_bonuses);
    }

    /** @return array<string, mixed> */
    public function toPublicSummary(): array
    {
        $sharesAreas = $this->sharesGroup(UploadGroup::Areas);
        $summary = [
            'slug' => $this->slug,
            'name' => $this->name,
            'class' => $this->class_name,
            'level' => $this->level,
            'patch' => $this->patch,
            'areaName' => $sharesAreas ? $this->area_name : null,
            'accountName' => $this->install->account_name,
            'groups' => $this->shared_groups,
            'lastSyncedAt' => $this->last_synced_at?->toIso8601String(),
        ];

        if ($sharesAreas) {
            $summary['mapsCompleted'] = $this->maps_completed;
            $summary['mapAvgSecs'] = $this->map_avg_secs;
        }
        if ($this->sharesGroup(UploadGroup::Deaths)) {
            $summary['deaths'] = $this->deaths;
        }
        if ($this->sharesGroup(UploadGroup::Rewards)) {
            $summary['bonusesEarned'] = $this->earnedBonusesCount();
            $summary['bonusesTotal'] = $this->totalBonusesCount();
        }
        if ($this->sharesGroup(UploadGroup::Builds) && is_array($this->build_summary)) {
            $summary['buildName'] = $this->build_summary['name'] ?? null;
        }
        if ($this->sharesGroup(UploadGroup::Gear) && is_array($this->gear_snapshot)) {
            $summary = array_merge($summary, GearSnapshotSanitizer::summary($this->gear_snapshot));
        }

        return $summary;
    }

    /** @return array<string, mixed> */
    public function toPublicDetail(): array
    {
        $sharesAreas = $this->sharesGroup(UploadGroup::Areas);
        $detail = [
            'slug' => $this->slug,
            'name' => $this->name,
            'class' => $this->class_name,
            'level' => $this->level,
            'patch' => $this->patch,
            'areaId' => $sharesAreas ? $this->area_id : null,
            'areaName' => $sharesAreas ? $this->area_name : null,
            'accountName' => $this->install->account_name,
            'groups' => $this->shared_groups,
            'syncCount' => $this->sync_count,
            'lastSyncedAt' => $this->last_synced_at?->toIso8601String(),
        ];

        if ($this->sharesGroup(UploadGroup::Sessions)) {
            $detail['sessions'] = [
                'sessionSecs' => $this->session_secs,
                'loadSecs' => $this->load_secs,
            ];
        }
        if ($sharesAreas) {
            $mapRuns = $this->map_runs ?? [];
            if (! $this->sharesGroup(UploadGroup::Deaths)) {
                $mapRuns = $this->withoutKey($mapRuns, 'deaths');
            }
            $detail['areas'] = [
                'visitedAreas' => $this->visited_areas ?? [],
                'mapRuns' => $mapRuns,
                'mapsCompleted' => $this->maps_completed ?? 0,
                'mapAvgSecs' => $this->map_avg_secs,
            ];
        }
        if ($this->sharesGroup(UploadGroup::Levels)) {
            $levelTimes = $this->level_times ?? [];
            if (! $this->sharesGroup(UploadGroup::Deaths)) {
                $levelTimes = $this->withoutKey($levelTimes, 'deaths');
            }
            $detail['levels'] = [
                'levelTimes' => $levelTimes,
                'xpPerHour' => $this->xp_per_hour,
            ];
        }
        if ($this->sharesGroup(UploadGroup::Deaths)) {
            $detail['deaths'] = [
                'deaths' => $this->deaths,
            ];
        }
        if ($this->sharesGroup(UploadGroup::Rewards)) {
            $detail['rewards'] = [
                'rewardsEarned' => $this->rewards_earned ?? [],
                'campaignBonuses' => $this->campaign_bonuses ?? [],
            ];
        }
        if ($this->sharesGroup(UploadGroup::Builds) && is_array($this->build_summary)) {
            $detail['build'] = $this->build_summary;
        }
        if ($this->sharesGroup(UploadGroup::Gear) && is_array($this->gear_snapshot)) {
            $gear = $this->gear_snapshot;
            if (array_key_exists('passiveWeaponSets', $gear)) {
                $sets = $gear['passiveWeaponSets'];
                if (! is_array($sets) || $sets === []) {
                    unset($gear['passiveWeaponSets']);
                }
                if (is_array($sets) && $sets !== []) {
                    $gear['passiveWeaponSets'] = (object) $sets;
                }
            }
            $detail['gear'] = $gear;
        }

        return $detail;
    }

    private function bonusesWithStatus(string $status): int
    {
        if (! $this->sharesGroup(UploadGroup::Rewards) || ! is_array($this->campaign_bonuses)) {
            return 0;
        }
        $count = 0;
        foreach ($this->campaign_bonuses as $bonus) {
            if (($bonus['status'] ?? null) === $status) {
                $count++;
            }
        }

        return $count;
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @return list<array<string, mixed>>
     */
    private function withoutKey(array $rows, string $key): array
    {
        $cleaned = [];
        foreach ($rows as $row) {
            unset($row[$key]);
            $cleaned[] = $row;
        }

        return $cleaned;
    }
}
