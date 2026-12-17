<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Models\WarmapEvent;
use App\Models\WarmapSnapshot;
use App\Support\Warmap\CastleGraph;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Cache;
use UnexpectedValueException;

/** @phpstan-import-type Momentum from GetWarmapResult */
final class GetWarmapAction
{
    public function __construct(private readonly SyncWarmapAction $sync) {}

    public function handle(WarmapLeague $league): GetWarmapResult
    {
        $key = 'warmap:'.$league->value;
        $ttl = (int) config('wayofexile.warmap.cache_seconds');
        $cached = $ttl > 0 ? Cache::get($key) : null;
        if (is_array($cached)) {
            return new GetWarmapResult(...$cached);
        }

        $snapshot = WarmapSnapshot::forLeague($league)->latest('source_updated_at')->first();
        if ($snapshot === null && config('wayofexile.warmap.auto_sync')) {
            $this->autoSync($league);
            $snapshot = WarmapSnapshot::forLeague($league)->latest('source_updated_at')->first();
        }

        $graph = CastleGraph::enrich($snapshot->castles ?? []);
        $result = new GetWarmapResult(
            league: $league->metadata(),
            leagues: array_map(static fn (WarmapLeague $case): array => $case->metadata(), WarmapLeague::cases()),
            meta: [
                'sourceUpdatedAt' => $snapshot?->source_updated_at->toIso8601ZuluString(),
                'fetchedAt' => $snapshot?->fetched_at->toIso8601ZuluString(),
                'castleCount' => $snapshot->castle_count ?? 0,
                'totalSlots' => CastleGraph::SLOTS,
                'stale' => $snapshot === null || $snapshot->fetched_at->lt(now()->subMinutes(15)),
            ],
            stats: $graph['stats'],
            momentum24h: $this->momentum($league, $snapshot),
            castles: $graph['castles'],
            events: $snapshot === null ? [] : $this->events($snapshot),
        );

        if ($ttl > 0 && $snapshot !== null) {
            Cache::put($key, get_object_vars($result), $ttl);
        }

        return $result;
    }

    private function autoSync(WarmapLeague $league): void
    {
        Cache::lock("warmap:autosync:{$league->value}", 15)->get(function () use ($league): void {
            $backoff = "warmap:autosync:backoff:{$league->value}";
            if (Cache::has($backoff) || WarmapSnapshot::forLeague($league)->exists()) {
                return;
            }

            try {
                $this->sync->handle($league);
            } catch (ConnectionException|RequestException|UnexpectedValueException $exception) {
                Cache::put($backoff, true, 60);
                report($exception);
            }
        });
    }

    /** @return Momentum */
    private function momentum(WarmapLeague $league, ?WarmapSnapshot $snapshot): array
    {
        if ($snapshot === null) {
            return ['delta' => null, 'history' => []];
        }

        $end = $snapshot->source_updated_at;
        $samples = WarmapSnapshot::forLeague($league)
            ->whereBetween('source_updated_at', [$end->subDay(), $end])
            ->orderBy('source_updated_at')
            ->get(['source_updated_at', 'ezomyte_count', 'maraketh_count', 'karui_count']);

        $history = [];
        foreach ($samples as $sample) {
            $history[$sample->source_updated_at->format('YmdH')] = [
                'at' => $sample->source_updated_at->toIso8601ZuluString(),
                'counts' => $sample->counts(),
            ];
        }

        return ['delta' => $snapshot->delta24h(), 'history' => array_values($history)];
    }

    /** @return list<array<string,mixed>> */
    private function events(WarmapSnapshot $snapshot): array
    {
        $events = WarmapEvent::query()
            ->where('league_slug', $snapshot->league_slug)
            ->where('occurred_at', '<=', $snapshot->source_updated_at)
            ->latest('occurred_at')->latest('id')->limit(40)->get();

        if ($events->isEmpty()) {
            return CastleGraph::recentCaptures($snapshot->castles ?? []);
        }

        $feed = [];
        foreach ($events as $event) {
            $row = $event->attributesToArray();
            unset($row['league_slug'], $row['snapshot_id'], $row['id']);
            $row['occurred_at'] = $event->occurred_at->toIso8601ZuluString();
            $feed[] = $row;
        }

        return $feed;
    }
}
