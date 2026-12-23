<?php

namespace App\Actions\Upload;

use App\Enums\UploadGroup;
use App\Models\Character;
use App\Models\Install;
use App\Models\SyncLog;
use App\Support\Format;
use App\Support\GearSnapshotSanitizer;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class SyncUploadAction
{
    private const MAX_VISITED_AREAS = 500;

    private const MAX_REWARDS_EARNED = 100;

    /** @param array<string, mixed> $payload */
    public function handle(Install $install, array $payload, int $payloadBytes): SyncUploadResult
    {
        $requested = $this->requestedGroups($payload);
        $configuredRefused = $this->configuredRefusedGroups();
        $refused = array_values(array_intersect($requested, $configuredRefused));
        $accepted = array_values(array_diff($requested, $refused));
        $appVersion = is_string($payload['appVersion'] ?? null) ? $payload['appVersion'] : $install->app_version;
        $now = now()->utc();

        try {
            return $this->persist($install, $payload, $accepted, $refused, $appVersion, $payloadBytes, $now);
        } catch (UniqueConstraintViolationException) {
            return $this->persist($install, $payload, $accepted, $refused, $appVersion, $payloadBytes, $now);
        }
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  list<string>  $accepted
     * @param  list<string>  $refused
     */
    private function persist(
        Install $install,
        array $payload,
        array $accepted,
        array $refused,
        string $appVersion,
        int $payloadBytes,
        Carbon $now,
    ): SyncUploadResult {
        return DB::transaction(function () use ($install, $payload, $accepted, $refused, $appVersion, $payloadBytes, $now): SyncUploadResult {
            $lockedInstall = Install::query()
                ->whereKey($install->id)
                ->lockForUpdate()
                ->first();

            if (! $lockedInstall instanceof Install) {
                return new SyncUploadResult(
                    linked: false,
                    accountName: null,
                    refused: $refused,
                    characterSlug: null,
                    errorCode: 'unauthorized',
                    error: 'Install record could not be found.',
                );
            }

            $lockedInstall->forceFill([
                'app_version' => $appVersion,
                'last_seen_at' => $now,
            ])->save();

            $characterData = is_array($payload['character'] ?? null) ? $payload['character'] : [];
            $rawName = is_string($characterData['name'] ?? null) ? trim($characterData['name']) : '';
            $savedCharacter = null;

            if ($rawName !== '') {
                $existing = Character::query()
                    ->where('install_id', $lockedInstall->id)
                    ->where('name', $rawName)
                    ->lockForUpdate()
                    ->first();

                if (! $existing instanceof Character) {
                    $maxCharacters = max(1, (int) config('wayofexile.max_characters_per_install', 50));
                    $currentCount = Character::query()->where('install_id', $lockedInstall->id)->count();
                    if ($currentCount >= $maxCharacters) {
                        $this->scrubOtherCharacters($lockedInstall, null, $accepted);

                        return new SyncUploadResult(
                            linked: $lockedInstall->isLinked(),
                            accountName: $lockedInstall->account_name,
                            refused: $refused,
                            characterSlug: null,
                            errorCode: 'character_limit',
                            error: 'Character limit reached for this install.',
                        );
                    }
                }

                $savedCharacter = $this->upsertCharacter($lockedInstall, $existing, $rawName, $characterData, $payload, $accepted, $now);
            }

            $this->scrubOtherCharacters($lockedInstall, $savedCharacter?->id, $accepted);

            SyncLog::query()->create([
                'install_id' => $lockedInstall->id,
                'character_id' => $savedCharacter?->id,
                'groups' => $accepted,
                'refused_groups' => $refused,
                'payload_bytes' => max(0, $payloadBytes),
                'created_at' => $now,
            ]);

            return new SyncUploadResult(
                linked: $lockedInstall->isLinked(),
                accountName: $lockedInstall->account_name,
                refused: $refused,
                characterSlug: $savedCharacter?->slug,
            );
        });
    }

    /**
     * @param  array<string, mixed>  $characterData
     * @param  array<string, mixed>  $payload
     * @param  list<string>  $accepted
     */
    private function upsertCharacter(
        Install $install,
        ?Character $existing,
        string $name,
        array $characterData,
        array $payload,
        array $accepted,
        Carbon $now,
    ): Character {
        $character = $existing ?? new Character([
            'install_id' => $install->id,
            'slug' => $this->uniqueSlug($name),
            'name' => $name,
            'sync_count' => 0,
        ]);

        $sharesAreas = in_array(UploadGroup::Areas->value, $accepted, strict: true);
        $sharesDeaths = in_array(UploadGroup::Deaths->value, $accepted, strict: true);
        $sessions = $this->groupData($accepted, UploadGroup::Sessions, $payload, 'sessions');
        $areas = $this->groupData($accepted, UploadGroup::Areas, $payload, 'areas');
        $levels = $this->groupData($accepted, UploadGroup::Levels, $payload, 'levels');
        $deaths = $this->groupData($accepted, UploadGroup::Deaths, $payload, 'deaths');
        $rewards = $this->groupData($accepted, UploadGroup::Rewards, $payload, 'rewards');
        $build = $this->sanitizeBuild($this->groupData($accepted, UploadGroup::Builds, $payload, 'build'));
        $gear = GearSnapshotSanitizer::sanitize($this->groupData($accepted, UploadGroup::Gear, $payload, 'gear'));

        $levelTimes = $levels !== null ? $this->listOrNull($levels['levelTimes'] ?? null) : null;
        $mapRuns = $areas !== null ? $this->listOrNull($areas['mapRuns'] ?? null) : null;
        if (! $sharesDeaths) {
            $levelTimes = $this->stripKeyFromRows($levelTimes, 'deaths');
            $mapRuns = $this->stripKeyFromRows($mapRuns, 'deaths');
        }

        $visitedAreas = $areas !== null ? $this->cappedStringList($areas['visitedAreas'] ?? null, self::MAX_VISITED_AREAS) : null;
        $rewardsEarned = $rewards !== null ? $this->cappedStringList($rewards['rewardsEarned'] ?? null, self::MAX_REWARDS_EARNED) : null;

        $character->fill([
            'class_name' => $this->nullableString($characterData['class'] ?? null),
            'level' => $this->nullableInt($characterData['level'] ?? null),
            'patch' => $this->nullableString($characterData['patch'] ?? null),
            'area_id' => $sharesAreas ? $this->nullableString($characterData['areaId'] ?? null) : null,
            'area_name' => $sharesAreas ? $this->nullableString($characterData['areaName'] ?? null) : null,
            'shared_groups' => $accepted,
            'session_secs' => $sessions !== null ? $this->nullableInt($sessions['sessionSecs'] ?? null) : null,
            'load_secs' => $sessions !== null ? $this->nullableFloat($sessions['loadSecs'] ?? null) : null,
            'xp_per_hour' => $levels !== null ? $this->nullableInt($levels['xpPerHour'] ?? null) : null,
            'deaths' => $deaths !== null ? $this->nullableInt($deaths['deaths'] ?? null) : null,
            'maps_completed' => $areas !== null ? $this->nullableInt($areas['mapsCompleted'] ?? null) : null,
            'map_avg_secs' => $areas !== null ? $this->nullableInt($areas['mapAvgSecs'] ?? null) : null,
            'visited_areas' => $visitedAreas,
            'level_times' => $levelTimes,
            'rewards_earned' => $rewardsEarned,
            'campaign_bonuses' => $rewards !== null ? $this->listOrNull($rewards['campaignBonuses'] ?? null) : null,
            'map_runs' => $mapRuns,
            'build_summary' => $build,
            'gear_snapshot' => $gear,
            'sync_count' => $character->sync_count + 1,
            'last_synced_at' => $now,
        ]);
        $character->save();

        return $character;
    }

    /** @param list<string> $accepted */
    private function scrubOtherCharacters(Install $install, ?int $skipCharacterId, array $accepted): void
    {
        $query = $install->characters()->lockForUpdate();
        if ($skipCharacterId !== null) {
            $query->where('id', '!=', $skipCharacterId);
        }

        $sharesSessions = in_array(UploadGroup::Sessions->value, $accepted, strict: true);
        $sharesAreas = in_array(UploadGroup::Areas->value, $accepted, strict: true);
        $sharesLevels = in_array(UploadGroup::Levels->value, $accepted, strict: true);
        $sharesDeaths = in_array(UploadGroup::Deaths->value, $accepted, strict: true);
        $sharesRewards = in_array(UploadGroup::Rewards->value, $accepted, strict: true);
        $sharesBuilds = in_array(UploadGroup::Builds->value, $accepted, strict: true);
        $sharesGear = in_array(UploadGroup::Gear->value, $accepted, strict: true);

        foreach ($query->get() as $other) {
            $nextGroups = array_values(array_intersect($other->shared_groups, $accepted));
            $updates = [];

            if ($nextGroups !== $other->shared_groups) {
                $updates['shared_groups'] = $nextGroups;
            }
            if (! $sharesSessions && ($other->session_secs !== null || $other->load_secs !== null)) {
                $updates['session_secs'] = null;
                $updates['load_secs'] = null;
            }
            if (! $sharesAreas && ($other->area_id !== null || $other->area_name !== null || $other->maps_completed !== null || $other->map_avg_secs !== null || $other->visited_areas !== null || $other->map_runs !== null)) {
                $updates['area_id'] = null;
                $updates['area_name'] = null;
                $updates['maps_completed'] = null;
                $updates['map_avg_secs'] = null;
                $updates['visited_areas'] = null;
                $updates['map_runs'] = null;
            }
            if (! $sharesLevels && ($other->xp_per_hour !== null || $other->level_times !== null)) {
                $updates['xp_per_hour'] = null;
                $updates['level_times'] = null;
            }
            if (! $sharesDeaths) {
                if ($other->deaths !== null) {
                    $updates['deaths'] = null;
                }
                if ($sharesAreas && is_array($other->map_runs)) {
                    $cleanedRuns = $this->stripKeyFromRows($other->map_runs, 'deaths');
                    if ($cleanedRuns !== $other->map_runs) {
                        $updates['map_runs'] = $cleanedRuns;
                    }
                }
                if ($sharesLevels && is_array($other->level_times)) {
                    $cleanedLevels = $this->stripKeyFromRows($other->level_times, 'deaths');
                    if ($cleanedLevels !== $other->level_times) {
                        $updates['level_times'] = $cleanedLevels;
                    }
                }
            }
            if (! $sharesRewards && ($other->rewards_earned !== null || $other->campaign_bonuses !== null)) {
                $updates['rewards_earned'] = null;
                $updates['campaign_bonuses'] = null;
            }
            if (! $sharesBuilds && $other->build_summary !== null) {
                $updates['build_summary'] = null;
            }
            if (! $sharesGear && $other->gear_snapshot !== null) {
                $updates['gear_snapshot'] = null;
            }
            if ($updates !== []) {
                $other->fill($updates)->save();
            }
        }
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        if ($base === '') {
            $base = 'exile';
        }
        $base = substr($base, 0, 72);

        if (! Character::query()->where('slug', $base)->exists()) {
            return $base;
        }

        return $base.'-'.bin2hex(random_bytes(4));
    }

    /**
     * @param  array<string, mixed>|null  $build
     * @return array<string, mixed>|null
     */
    private function sanitizeBuild(?array $build): ?array
    {
        if ($build === null) {
            return null;
        }
        $build['sourceUrl'] = Format::safeHttpsUrl($build['sourceUrl'] ?? null);

        return $build;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return list<string>
     */
    private function requestedGroups(array $payload): array
    {
        $valid = UploadGroup::allValues();
        $raw = is_array($payload['groups'] ?? null) ? $payload['groups'] : [];
        $out = [];
        foreach ($raw as $entry) {
            if (is_string($entry) && in_array($entry, $valid, strict: true) && ! in_array($entry, $out, strict: true)) {
                $out[] = $entry;
            }
        }

        return $out;
    }

    /** @return list<string> */
    private function configuredRefusedGroups(): array
    {
        $configured = config('wayofexile.refused_groups', []);
        if (! is_array($configured)) {
            return [];
        }
        $valid = UploadGroup::allValues();
        $out = [];
        foreach ($configured as $entry) {
            if (is_string($entry) && in_array($entry, $valid, strict: true)) {
                $out[] = $entry;
            }
        }

        return $out;
    }

    /**
     * @param  list<string>  $accepted
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>|null
     */
    private function groupData(array $accepted, UploadGroup $group, array $payload, string $key): ?array
    {
        if (! in_array($group->value, $accepted, strict: true)) {
            return null;
        }
        $section = $payload[$key] ?? null;

        return is_array($section) ? $section : null;
    }

    private function nullableString(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }

    private function nullableInt(mixed $value): ?int
    {
        return is_int($value) ? $value : null;
    }

    private function nullableFloat(mixed $value): ?float
    {
        if (is_float($value) || is_int($value)) {
            return (float) $value;
        }

        return null;
    }

    /** @return list<mixed>|null */
    private function listOrNull(mixed $value): ?array
    {
        return is_array($value) ? array_values($value) : null;
    }

    /** @return list<string>|null */
    private function cappedStringList(mixed $value, int $limit): ?array
    {
        if (! is_array($value)) {
            return null;
        }
        $out = [];
        foreach ($value as $entry) {
            if (! is_string($entry)) {
                continue;
            }
            $out[] = $entry;
        }
        if (count($out) > $limit) {
            return array_slice($out, -$limit);
        }

        return $out;
    }

    /**
     * @param  list<mixed>|null  $rows
     * @return list<mixed>|null
     */
    private function stripKeyFromRows(?array $rows, string $key): ?array
    {
        if ($rows === null) {
            return null;
        }
        $cleaned = [];
        foreach ($rows as $row) {
            if (is_array($row)) {
                unset($row[$key]);
            }
            $cleaned[] = $row;
        }

        return $cleaned;
    }
}
