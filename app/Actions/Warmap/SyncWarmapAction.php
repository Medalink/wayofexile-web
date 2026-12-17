<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Models\WarmapEvent;
use App\Models\WarmapSnapshot;
use App\Support\Warmap\CastleGraph;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use UnexpectedValueException;

final class SyncWarmapAction
{
    public function handle(WarmapLeague $league): SyncWarmapResult
    {
        $url = config('wayofexile.warmap.api_base_url').'/'.rawurlencode($league->apiName());
        $data = Http::timeout(config('wayofexile.warmap.sync_timeout_seconds'))
            ->acceptJson()->get($url)->throw()->json();
        if (! is_array($data['data'] ?? null)) {
            throw new UnexpectedValueException('Castle data is missing.');
        }

        $source = CastleGraph::timestamp($data['meta']['last_update'] ?? null);
        $castles = CastleGraph::normalizeCastles($data['data']);
        $stats = CastleGraph::enrich($castles)['stats'];
        $fetched = CarbonImmutable::now('UTC');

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

        $result = DB::transaction(static function () use ($league, $source, $castles, $payload, $fetched): SyncWarmapResult {
            DB::select('select pg_advisory_xact_lock(hashtext(?))', ['warmap:'.$league->value]);
            $existing = WarmapSnapshot::query()->where('league_slug', $league->value)->where('source_updated_at', $source)->first();
            if ($existing !== null) {
                $existing->update($existing->castles === null ? $payload : ['fetched_at' => $fetched]);

                return new SyncWarmapResult($league, $existing->castle_count, 0, false);
            }

            $previous = WarmapSnapshot::forLeague($league)->latest('source_updated_at')->first();
            if ($previous !== null && $previous->source_updated_at->greaterThan($source)) {
                return new SyncWarmapResult($league, $previous->castle_count, 0, false);
            }

            $snapshot = WarmapSnapshot::query()->create([
                'league_slug' => $league->value,
                'league_name' => $league->apiName(),
                'source_updated_at' => $source,
                ...$payload,
            ]);

            $events = CastleGraph::diffSnapshots($previous?->castles, $castles, $source);
            if ($events !== []) {
                WarmapEvent::query()->insert(array_map(
                    static fn (array $event): array => $event + ['league_slug' => $league->value, 'snapshot_id' => $snapshot->id],
                    $events,
                ));
            }

            return new SyncWarmapResult($league, count($castles), count($events), true);
        });

        Cache::forget('warmap:'.$league->value);
        if ($league === WarmapLeague::Sc) {
            Cache::forget('warmap:summary');
        }

        return $result;
    }
}
