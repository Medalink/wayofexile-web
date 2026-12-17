<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Models\WarmapEvent;
use App\Models\WarmapSnapshot;
use App\Support\Warmap\CastleGraph;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;

final class GetWarmapReplayAction
{
    private const LIMIT = 96;

    public function handle(WarmapLeague $league, int $hours, ?int $window, bool $markers): GetWarmapReplayResult|WarmapWindow
    {
        $key = 'warmap:replay:'.$league->value;
        $ttl = (int) config('wayofexile.warmap.cache_seconds');
        if ($window !== null) {
            return $this->window($league, $window, $ttl, $markers);
        }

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
        if ($markers) {
            $flips = [];
            $times = WarmapEvent::query()->where('league_slug', $league->value)
                ->whereBetween('occurred_at', [$first, $last])->where('event_type', 'flipped')
                ->latest('occurred_at')->limit(4096)->toBase()->pluck('occurred_at');
            foreach ($times->reverse() as $time) {
                $flips[] = CarbonImmutable::parse($time)->getTimestamp();
            }
        }

        return new WarmapWindow($data[0], $data[1], $data[3], $data[4], $flips, $data[2]);
    }
}
