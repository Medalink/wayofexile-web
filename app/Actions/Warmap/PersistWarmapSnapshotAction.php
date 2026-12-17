<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Models\WarmapEvent;
use App\Models\WarmapSnapshot;
use App\Support\Warmap\CastleGraph;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/** @phpstan-import-type Castle from CastleGraph */
final class PersistWarmapSnapshotAction
{
    /** @param  list<Castle>  $castles */
    public function handle(WarmapLeague $league, CarbonImmutable $source, array $castles, ?CarbonImmutable $capturedAt = null): SyncWarmapResult
    {
        $stats = CastleGraph::enrich($castles)['stats'];
        $fetched = $capturedAt ?? CarbonImmutable::now('UTC');
        $import = $capturedAt !== null;

        $payload = [
            'fetched_at' => $fetched,
            'castle_count' => count($castles),
            'ezomyte_count' => $stats['factions']['Ezomyte']['castles'],
            'maraketh_count' => $stats['factions']['Maraketh']['castles'],
            'karui_count' => $stats['factions']['Karui']['castles'],
            'total_commanders' => $stats['totalCommanders'],
            'under_attack_count' => $stats['underAttackCount'],
            'bloodmoon_count' => $stats['bloodmoonCount'],
            'castles' => $castles,
        ];

        $result = DB::transaction(function () use ($league, $source, $castles, $payload, $fetched, $import): SyncWarmapResult {
            DB::select('select pg_advisory_xact_lock(hashtext(?))', ['warmap:'.$league->value]);
            $existing = WarmapSnapshot::query()->where('league_slug', $league->value)->where('source_updated_at', $source)->first();
            if ($existing !== null) {
                if (! $import || $existing->castles === null) {
                    $existing->update($existing->castles === null ? $payload : ['fetched_at' => $fetched]);
                }

                return new SyncWarmapResult($league, $existing->castle_count, 0, false);
            }

            $next = WarmapSnapshot::forLeague($league)->where('source_updated_at', '>', $source)->oldest('source_updated_at')->first();
            if (! $import && $next !== null) {
                return new SyncWarmapResult($league, $next->castle_count, 0, false);
            }

            $previous = WarmapSnapshot::forLeague($league)->where('source_updated_at', '<', $source)->latest('source_updated_at')->first();
            $snapshot = WarmapSnapshot::query()->create([
                'league_slug' => $league->value,
                'league_name' => $league->apiName(),
                'source_updated_at' => $source,
                ...$payload,
            ]);

            $events = $this->events($previous, $snapshot);
            if ($next !== null) {
                WarmapEvent::query()->where('snapshot_id', $next->id)->delete();
                $this->events($snapshot, $next);
            }

            return new SyncWarmapResult($league, count($castles), $events, true);
        });

        Cache::forget('warmap:'.$league->value);
        Cache::forget('warmap:replay:'.$league->value);
        if ($league === WarmapLeague::Sc) {
            Cache::forget('warmap:summary');
        }

        return $result;
    }

    private function events(?WarmapSnapshot $previous, WarmapSnapshot $snapshot): int
    {
        $events = CastleGraph::diffSnapshots($previous?->castles, $snapshot->castles ?? [], $snapshot->source_updated_at);
        if ($events !== []) {
            WarmapEvent::query()->insert(array_map(
                static fn (array $event): array => $event + ['league_slug' => $snapshot->league_slug, 'snapshot_id' => $snapshot->id],
                $events,
            ));
        }

        return count($events);
    }
}
