<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Models\WarmapEvent;
use App\Models\WarmapSnapshot;
use App\Support\Warmap\CastleGraph;
use App\Support\Warmap\WarmapReplayCache;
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
            $history = WarmapSnapshot::query()->where('league_slug', $league->value);
            $snapshot = (clone $history)->where('source_updated_at', $source)->first();
            if ($snapshot?->castles !== null) {
                if (! $import) {
                    $snapshot->update(['fetched_at' => $fetched]);
                }

                return new SyncWarmapResult($league, $snapshot->castle_count, 0, false);
            }

            $next = (clone $history)->where('source_updated_at', '>', $source)->oldest('source_updated_at')->first();
            if (! $import && $next !== null) {
                return new SyncWarmapResult($league, $next->castle_count, 0, false);
            }

            $previous = $history->where('source_updated_at', '<', $source)->latest('source_updated_at')->first();
            $snapshot ??= new WarmapSnapshot([
                'league_slug' => $league->value,
                'league_name' => $league->apiName(),
                'source_updated_at' => $source,
            ]);
            $snapshot->fill($payload)->save();

            $events = $this->reconcile($previous, $snapshot) + $this->reconcile($snapshot, $next);

            return new SyncWarmapResult($league, count($castles), $events, true);
        });

        Cache::forget('warmap:'.$league->value);
        foreach (WarmapReplayCache::allKeys($league) as $key) {
            Cache::forget($key);
        }
        if ($league === WarmapLeague::Sc) {
            Cache::forget('warmap:summary');
        }

        return $result;
    }

    private function reconcile(?WarmapSnapshot $previous, ?WarmapSnapshot $snapshot): int
    {
        if ($previous?->castles === null || $snapshot?->castles === null) {
            return 0;
        }

        $events = CastleGraph::diffSnapshots($previous->castles, $snapshot->castles, $snapshot->source_updated_at, $previous->source_updated_at);
        WarmapEvent::query()->where('snapshot_id', $snapshot->id)->delete();
        if ($events !== []) {
            WarmapEvent::query()->insert(array_map(
                static fn (array $event): array => $event + ['league_slug' => $snapshot->league_slug, 'snapshot_id' => $snapshot->id],
                $events,
            ));
        }

        return count($events);
    }
}
