<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Models\WarmapEvent;
use App\Models\WarmapSnapshot;
use App\Support\Warmap\CastleGraph;
use Illuminate\Support\Facades\Cache;

final class GetWarmapReplayAction
{
    private const LIMIT = 96;

    public function handle(WarmapLeague $league, int $hours): GetWarmapReplayResult
    {
        $key = 'warmap:replay:'.$league->value;
        $ttl = (int) config('wayofexile.warmap.cache_seconds');
        $cached = $ttl > 0 ? Cache::get($key) : null;
        if (is_array($cached) && ($cached['hours'] ?? null) === $hours) {
            return new GetWarmapReplayResult(...$cached);
        }

        $latest = WarmapSnapshot::forLeague($league)->latest('source_updated_at')->first(['source_updated_at']);
        if ($latest === null) {
            return new GetWarmapReplayResult($league->metadata(), $hours, 0, [], []);
        }

        $end = $latest->source_updated_at;
        $ids = WarmapSnapshot::forLeague($league)
            ->whereBetween('source_updated_at', [$end->subHours($hours), $end])
            ->orderBy('source_updated_at')->pluck('id')->all();
        if (count($ids) > self::LIMIT) {
            $stride = (count($ids) - 1) / (self::LIMIT - 1);
            $ids = array_map(static fn (int $i): int => $ids[(int) round($i * $stride)], range(0, self::LIMIT - 1));
        }

        $frames = [];
        $snapshots = WarmapSnapshot::forLeague($league)->whereKey($ids)->orderBy('source_updated_at')->get();
        foreach ($snapshots as $snapshot) {
            $graph = CastleGraph::enrich($snapshot->castles ?? []);
            $frames[] = [
                'sourceUpdatedAt' => $snapshot->source_updated_at->toIso8601ZuluString(),
                'castleCount' => $snapshot->castle_count,
                'counts' => $snapshot->counts(),
                'totalCommanders' => $graph['stats']['totalCommanders'],
                'underAttackCount' => $graph['stats']['underAttackCount'],
                'bloodmoonCount' => $graph['stats']['bloodmoonCount'],
                'topAccounts' => $graph['stats']['topAccounts'],
                'castles' => $graph['castles'],
            ];
        }

        $events = WarmapEvent::query()->where('league_slug', $league->value)
            ->whereBetween('occurred_at', [$snapshots->first()->source_updated_at ?? $end, $end])
            ->latest('occurred_at')->latest('id')->get()
            ->map(static fn (WarmapEvent $event): array => $event->publicData())->all();

        $result = new GetWarmapReplayResult($league->metadata(), $hours, count($frames), $frames, array_values($events));
        if ($ttl > 0) {
            Cache::put($key, get_object_vars($result), $ttl);
        }

        return $result;
    }
}
