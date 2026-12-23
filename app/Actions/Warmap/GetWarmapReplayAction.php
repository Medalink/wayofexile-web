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

final class GetWarmapReplayAction
{
    private const LIMIT = 96;

    private const FULL_EVENTS_HOURS = 168;

    private const EVENT_LIMIT = 500;

    private const FLIP_BUCKETS = 240;

    public function handle(WarmapLeague $league, int $hours, ?int $window, bool $markers): GetWarmapReplayResult|WarmapWindow
    {
        $ttl = (int) config('wayofexile.warmap.cache_seconds');
        if ($window !== null) {
            return $this->window($league, $window, $ttl, $markers);
        }

        $key = WarmapReplayCache::key($league, $hours);
        $cached = $ttl > 0 ? Cache::get($key) : null;
        if (is_array($cached) && ($cached['hours'] ?? null) === $hours) {
            return new GetWarmapReplayResult(...$cached);
        }

        $latest = WarmapSnapshot::forLeague($league)->latest('source_updated_at')->first(['source_updated_at']);
        if ($latest === null) {
            return new GetWarmapReplayResult($league->metadata(), $hours, 0, [], []);
        }

        $end = $latest->source_updated_at;
        $start = $end->subHours($hours);
        $ids = $this->sampledSnapshotIds($league, $start, $end);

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

        $firstSnapshot = $snapshots->first();
        $eventsStart = $firstSnapshot->source_updated_at ?? $end;
        $eventsQuery = WarmapEvent::query()->where('league_slug', $league->value)
            ->whereBetween('occurred_at', [$eventsStart, $end])
            ->latest('occurred_at')->latest('id');

        $eventsTruncated = false;
        $rows = $hours > self::FULL_EVENTS_HOURS
            ? $eventsQuery->limit(self::EVENT_LIMIT + 1)->get()
            : $eventsQuery->get();
        if ($hours > self::FULL_EVENTS_HOURS && $rows->count() > self::EVENT_LIMIT) {
            $eventsTruncated = true;
            $rows = $rows->take(self::EVENT_LIMIT);
        }

        $oldestEvent = $rows->last();
        $eventsSince = $eventsTruncated && $oldestEvent !== null
            ? $oldestEvent->occurred_at->toIso8601ZuluString()
            : $eventsStart->toIso8601ZuluString();
        $events = $rows->map(static fn (WarmapEvent $event): array => $event->publicData())->all();

        $result = new GetWarmapReplayResult(
            $league->metadata(),
            $hours,
            count($frames),
            $frames,
            array_values($events),
            $eventsSince,
            $eventsTruncated,
        );
        if ($ttl > 0) {
            Cache::put($key, get_object_vars($result), $ttl);
        }

        return $result;
    }

    /** @return list<int> */
    private function sampledSnapshotIds(WarmapLeague $league, CarbonImmutable $start, CarbonImmutable $end): array
    {
        /** @var list<object{id: int|string}> $rows */
        $rows = DB::select(
            'SELECT id FROM (
                SELECT id,
                       row_number() OVER (ORDER BY source_updated_at) AS rn,
                       count(*) OVER () AS total
                FROM warmap_snapshots
                WHERE league_slug = ? AND castles IS NOT NULL AND source_updated_at BETWEEN ? AND ?
            ) s
            WHERE CASE
                WHEN total <= ? THEN true
                WHEN rn = 1 OR rn = total THEN true
                ELSE ((rn - 1) * ?) / (total - 1) > ((rn - 2) * ?) / (total - 1)
            END
            ORDER BY rn',
            [
                $league->value,
                $start->toIso8601ZuluString(),
                $end->toIso8601ZuluString(),
                self::LIMIT,
                self::LIMIT - 1,
                self::LIMIT - 1,
            ],
        );

        return array_map(static fn (object $row): int => (int) $row->id, $rows);
    }

    private function window(WarmapLeague $league, int $cursor, int $ttl, bool $markers): WarmapWindow
    {
        $query = WarmapSnapshot::forLeague($league);
        $first = (clone $query)->oldest('source_updated_at')->first(['source_updated_at'])?->source_updated_at;
        $last = (clone $query)->latest('source_updated_at')->first(['source_updated_at'])?->source_updated_at;
        if (! $first || ! $last) {
            return new WarmapWindow(null, null, [], []);
        }

        $at = max($first->getTimestamp(), min($last->getTimestamp(), $cursor));
        $start = CarbonImmutable::createFromTimestampUTC($at)->startOfHour()->subMinutes(20);
        $end = $start->addMinutes(80);
        $key = implode(':', ['warmap', 'timeline-v2', $league->value, $first->getTimestamp(), $last->getTimestamp(), $start->getTimestamp()]);

        $data = Cache::remember($key, $ttl, function () use ($query, $league, $first, $last, $start, $end): array {
            $before = (clone $query)->where('source_updated_at', '<', $start)->latest('source_updated_at')->first(['source_updated_at']);
            $after = (clone $query)->where('source_updated_at', '>', $end)->oldest('source_updated_at')->first(['source_updated_at']);
            $bounds = [$before->source_updated_at ?? $start, $after->source_updated_at ?? $end];
            $snapshots = $query->whereBetween('source_updated_at', $bounds)->oldest('source_updated_at')->get();
            $events = WarmapEvent::query()->where('league_slug', $league->value);
            $events->latest('occurred_at')->latest('id');
            $recent = (clone $events)->where('occurred_at', '<', $bounds[0])->limit(40)->get();
            $feed = $events->whereBetween('occurred_at', $bounds)->get()->concat($recent)
                ->map(static fn (WarmapEvent $event): array => $event->publicData());

            $frames = [];
            $previous = [];
            foreach ($snapshots as $snapshot) {
                $castles = array_column(CastleGraph::enrich($snapshot->castles ?? [])['castles'], null, 'index');
                $changes = [];
                foreach ($castles as $index => $castle) {
                    $fields = array_filter($castle, static fn ($value, $key): bool => $value !== ($previous[$index][$key] ?? null), ARRAY_FILTER_USE_BOTH);
                    if ($fields !== []) {
                        $changes[] = ['index' => $index] + $fields;
                    }
                }
                $frames[] = [
                    'at' => $snapshot->source_updated_at->getTimestamp(),
                    'changes' => $changes,
                    'removed' => array_keys(array_diff_key($previous, $castles)),
                ];
                $previous = $castles;
            }

            $flips = WarmapEvent::recentFlips($league->value, $bounds[0]);

            return [$first->getTimestamp(), $last->getTimestamp(), $flips, $frames, array_values($feed->all())];
        });

        $flips = null;
        $flipCount = null;
        if ($markers) {
            [$flips, $flipCount] = $this->flipMarkers($league, $first, $last, $ttl);
        }

        return new WarmapWindow($data[0], $data[1], $data[3], $data[4], $flips, $data[2], $flipCount);
    }

    /** @return array{0: list<int>, 1: int} */
    private function flipMarkers(WarmapLeague $league, CarbonImmutable $first, CarbonImmutable $last, int $ttl): array
    {
        $firstTs = $first->getTimestamp();
        $lastTs = $last->getTimestamp();
        $key = implode(':', ['warmap', 'markers-v1', $league->value, $firstTs, $lastTs]);
        $compute = static function () use ($league, $first, $last, $firstTs, $lastTs): array {
            $span = max(0, $lastTs - $firstTs);

            /** @var list<object{bucket: int|string, first_at: int|string, cnt: int|string}> $rows */
            $rows = DB::select(
                "SELECT
                    CASE
                        WHEN ? = 0 THEN 0
                        ELSE LEAST(?, GREATEST(0, floor((extract(epoch FROM occurred_at) - ?) * ? / NULLIF(?, 0))::int))
                    END AS bucket,
                    floor(extract(epoch FROM min(occurred_at)))::bigint AS first_at,
                    count(*)::bigint AS cnt
                FROM warmap_events
                WHERE league_slug = ?
                  AND event_type = 'flipped'
                  AND occurred_at BETWEEN ? AND ?
                GROUP BY 1
                ORDER BY 1",
                [
                    $span,
                    self::FLIP_BUCKETS - 1,
                    $firstTs,
                    self::FLIP_BUCKETS,
                    $span,
                    $league->value,
                    $first->toIso8601ZuluString(),
                    $last->toIso8601ZuluString(),
                ],
            );

            $buckets = [];
            $total = 0;
            foreach ($rows as $row) {
                $buckets[] = max($firstTs, min($lastTs, (int) $row->first_at));
                $total += (int) $row->cnt;
            }

            return [array_values(array_unique($buckets)), $total];
        };

        if ($ttl <= 0) {
            return $compute();
        }

        /** @var array{0: list<int>, 1: int} */
        return Cache::remember($key, $ttl, $compute);
    }
}
