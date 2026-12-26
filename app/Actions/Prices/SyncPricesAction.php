<?php

namespace App\Actions\Prices;

use App\Models\CurrencyPrice;
use App\Models\CurrencyPriceHour;
use App\Support\Prices\CurrencyPriceCalculator;
use App\Support\Prices\LeaguePricesCache;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use UnexpectedValueException;

final class SyncPricesAction
{
    private const MAX_FETCH_ATTEMPTS = 3;

    private const MAX_RETRY_AFTER_SECONDS = 60;

    public function handle(?int $hour = null): SyncPricesResult
    {
        $now = now()->utc();
        $retentionDays = (int) config('wayofexile.prices.retention_days', 7);
        $cutoff = $now->copy()->startOfHour()->subHours($retentionDays * 24);
        $prunedHours = 0;
        /** @var list<string> $prunedSlugs */
        $prunedSlugs = [];
        DB::transaction(static function () use ($cutoff, &$prunedHours, &$prunedSlugs): void {
            $expired = CurrencyPriceHour::query()
                ->where('hour', '<', $cutoff)
                ->get(['id', 'league_slug']);
            if ($expired->isEmpty()) {
                return;
            }
            $prunedSlugs = array_values(array_unique($expired->pluck('league_slug')->all()));
            $prunedHours = (int) CurrencyPriceHour::query()
                ->whereKey($expired->pluck('id')->all())
                ->delete();
        });
        LeaguePricesCache::forgetMany($prunedSlugs);

        $lastFinishedTs = (int) $now->copy()->startOfHour()->subHour()->timestamp;
        if ($hour !== null) {
            return $this->syncSingleHour(intdiv($hour, 3600) * 3600, $prunedHours);
        }

        $latestRaw = CurrencyPriceHour::query()
            ->where('hour', '>=', $cutoff)
            ->max('hour');
        $latestStoredTs = is_string($latestRaw) || $latestRaw instanceof \DateTimeInterface
            ? (int) Carbon::parse($latestRaw)->utc()->timestamp
            : null;

        if ($latestStoredTs !== null && $latestStoredTs >= $lastFinishedTs) {
            return new SyncPricesResult(
                hour: $latestStoredTs,
                leagues: 0,
                items: 0,
                prunedHours: $prunedHours,
                reachedEnd: false,
                upToDate: true,
                hoursSynced: 0,
            );
        }

        $startTs = $latestStoredTs !== null
            ? max((int) $cutoff->timestamp, $latestStoredTs + 3600)
            : $lastFinishedTs;
        $maxHoursPerRun = max(1, (int) config('wayofexile.prices.max_hours_per_run', 6));

        $hoursSynced = 0;
        $lastHour = $startTs;
        $lastLeagues = 0;
        $lastItems = 0;
        $reachedEnd = false;

        for ($target = $startTs; $target <= $lastFinishedTs && $hoursSynced < $maxHoursPerRun; $target += 3600) {
            $step = $this->syncSingleHour($target, $prunedHours);
            if ($step->reachedEnd) {
                $reachedEnd = true;
                break;
            }
            $lastHour = $step->hour;
            $lastLeagues = $step->leagues;
            $lastItems = $step->items;
            $hoursSynced += $step->hoursSynced;
        }

        return new SyncPricesResult(
            hour: $lastHour,
            leagues: $lastLeagues,
            items: $lastItems,
            prunedHours: $prunedHours,
            reachedEnd: $reachedEnd,
            upToDate: false,
            hoursSynced: $hoursSynced,
        );
    }

    private function syncSingleHour(int $target, int $prunedHours): SyncPricesResult
    {
        $payload = $this->fetchHour($target);
        $nextChangeId = is_numeric($payload['next_change_id'] ?? null) ? (int) $payload['next_change_id'] : null;
        if ($nextChangeId === $target) {
            return new SyncPricesResult(
                hour: $target,
                leagues: 0,
                items: 0,
                prunedHours: $prunedHours,
                reachedEnd: true,
                upToDate: false,
                hoursSynced: 0,
            );
        }

        $markets = $payload['markets'] ?? null;
        if (! is_array($markets)) {
            throw new UnexpectedValueException('Currency exchange markets are missing.');
        }

        $thinMinUnits = (int) config('wayofexile.prices.thin_min_units', 5);
        $thinMinExVolume = (float) config('wayofexile.prices.thin_min_ex_volume', 100);
        $leagues = CurrencyPriceCalculator::computeLeagues(array_values($markets), $thinMinUnits, $thinMinExVolume);

        if ($leagues === []) {
            return new SyncPricesResult(
                hour: $target,
                leagues: 0,
                items: 0,
                prunedHours: $prunedHours,
                reachedEnd: false,
                upToDate: false,
                hoursSynced: 0,
            );
        }

        $hourTime = Carbon::createFromTimestampUTC($target);
        $fetchedAt = now()->utc();
        $totalItems = 0;

        DB::transaction(static function () use ($leagues, $hourTime, $fetchedAt, &$totalItems): void {
            foreach ($leagues as $leagueData) {
                $itemCount = count($leagueData['items']);
                $record = CurrencyPriceHour::query()->updateOrCreate(
                    [
                        'league_slug' => $leagueData['slug'],
                        'hour' => $hourTime,
                    ],
                    [
                        'league' => $leagueData['league'],
                        'divine_in_exalts' => $leagueData['divineInExalts'],
                        'chaos_in_exalts' => $leagueData['chaosInExalts'],
                        'item_count' => $itemCount,
                        'fetched_at' => $fetchedAt,
                    ],
                );

                CurrencyPrice::query()->where('price_hour_id', $record->id)->delete();

                $rows = [];
                foreach ($leagueData['items'] as $itemId => $entry) {
                    $rows[] = [
                        'price_hour_id' => $record->id,
                        'item_id' => $itemId,
                        'ex' => $entry['ex'],
                        'low' => $entry['low'],
                        'high' => $entry['high'],
                        'volume' => $entry['volume'],
                        'thin' => $entry['thin'],
                    ];
                }

                foreach (array_chunk($rows, 500) as $chunk) {
                    CurrencyPrice::query()->insert($chunk);
                }

                $totalItems += $itemCount;
            }
        });

        $changedSlugs = array_column($leagues, 'slug');
        LeaguePricesCache::forgetMany($changedSlugs);

        return new SyncPricesResult(
            hour: $target,
            leagues: count($leagues),
            items: $totalItems,
            prunedHours: $prunedHours,
            reachedEnd: false,
            upToDate: false,
            hoursSynced: 1,
        );
    }

    /** @return array<string, mixed> */
    private function fetchHour(int $unixHour): array
    {
        $url = rtrim((string) config('wayofexile.prices.api_base_url'), '/').'/'.$unixHour;
        $timeout = (int) config('wayofexile.prices.timeout_seconds', 20);
        $userAgent = (string) config('wayofexile.user_agent');

        for ($attempt = 1; $attempt <= self::MAX_FETCH_ATTEMPTS; $attempt++) {
            try {
                $response = Http::timeout($timeout)
                    ->withUserAgent($userAgent)
                    ->acceptJson()
                    ->get($url);
            } catch (ConnectionException $exception) {
                if ($attempt >= self::MAX_FETCH_ATTEMPTS) {
                    throw $exception;
                }
                Log::warning("Retrying price sync for hour {$unixHour} (attempt {$attempt}): {$exception->getMessage()}");
                sleep($attempt);

                continue;
            }

            if ($response->successful()) {
                $data = $response->json();
                if (! is_array($data)) {
                    throw new UnexpectedValueException('Currency exchange response is invalid.');
                }

                return $data;
            }

            $status = $response->status();
            if ($status === 404) {
                $data = $response->json();
                if (is_array($data) && is_numeric($data['next_change_id'] ?? null) && (int) $data['next_change_id'] === $unixHour) {
                    return $data;
                }
                throw new RequestException($response);
            }

            $retryable = $status === 429 || $status >= 500;
            if (! $retryable || $attempt >= self::MAX_FETCH_ATTEMPTS) {
                throw new RequestException($response);
            }

            $delay = $status === 429
                ? $this->parseRetryAfterSeconds($response->header('Retry-After'))
                : $attempt;

            if ($delay > self::MAX_RETRY_AFTER_SECONDS) {
                Log::warning("Price sync rate limited for {$delay}s on hour {$unixHour}; deferring to next run.");
                throw new RequestException($response);
            }

            Log::warning("Retrying price sync for hour {$unixHour} after HTTP {$status} (waiting {$delay}s).");
            if ($delay > 0) {
                sleep($delay);
            }
        }

        throw new UnexpectedValueException("Price sync exhausted retries for hour {$unixHour}.");
    }

    private function parseRetryAfterSeconds(string $header): int
    {
        $trimmed = trim($header);
        if ($trimmed === '') {
            return 5;
        }
        if (ctype_digit($trimmed)) {
            return max(1, (int) $trimmed);
        }
        $parsed = strtotime($trimmed);
        if ($parsed === false) {
            return 5;
        }

        return max(1, $parsed - time());
    }
}
