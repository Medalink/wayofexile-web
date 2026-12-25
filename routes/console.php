<?php

use App\Actions\Maintenance\PruneStaleDataAction;
use App\Actions\Prices\SyncPricesAction;
use App\Actions\Release\SyncDesktopReleaseAction;
use App\Actions\Warmap\ImportWarmapCapturesAction;
use App\Actions\Warmap\SyncWarmapAction;
use App\Enums\WarmapLeague;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('wayofexile:prune', function (PruneStaleDataAction $action): void {
    $result = $action->handle();
    $this->info("Pruned {$result->syncLogsDeleted} sync logs and {$result->linkCodesDeleted} expired link codes.");
    $this->info("Pruned {$result->warmapSnapshotsDeleted} castle snapshots and {$result->warmapEventsDeleted} expired events.");
    $this->info("Pruned {$result->warmapRoomsDeleted} expired War Rooms.");
})->purpose('Remove old sync logs, expired or used link codes, and expired War Rooms.');

Schedule::command('wayofexile:prune')->dailyAt('03:30');

Artisan::command('wayofexile:sync-castles {league?}', function (SyncWarmapAction $action): int {
    $slug = $this->argument('league');
    $selected = is_string($slug) ? WarmapLeague::tryFrom($slug) : null;
    if ($slug !== null && $selected === null) {
        $this->error('Choose sc, hc, ssf or hcssf.');

        return 1;
    }

    $status = 0;
    foreach ($selected === null ? WarmapLeague::cases() : [$selected] as $league) {
        try {
            $result = $action->handle($league);
            $state = $result->created ? 'new snapshot' : 'unchanged';
            $this->info("{$league->value}: {$result->castles} castles, {$result->events} events, {$state}.");
        } catch (Exception $exception) {
            report($exception);
            $this->error($league->value.': '.$exception->getMessage());
            $status = 1;
        }
    }

    return $status;
})->purpose('Sync Conquerors of Wraeclast castles for one league or all four.');

Schedule::command('wayofexile:sync-castles')->everyFiveMinutes()->withoutOverlapping();

Artisan::command('wayofexile:import-castles {path}', function (ImportWarmapCapturesAction $action): void {
    $path = $this->argument('path');
    if (! is_string($path)) {
        throw new InvalidArgumentException('Expected a castle capture directory.');
    }

    $result = $action->handle($path);
    $this->info("Imported: {$result->imported}, skipped: {$result->skipped}, events: {$result->events}.");
})->purpose('Import castle snapshots from league capture directories.');

Artisan::command('wayofexile:sync-prices {hour?}', function (SyncPricesAction $action): int {
    $rawHour = $this->argument('hour');
    if ($rawHour !== null && (! is_numeric($rawHour) || (int) $rawHour < 0)) {
        $this->error('Expected a unix timestamp hour.');

        return 1;
    }

    $hour = $rawHour !== null ? (int) $rawHour : null;
    try {
        $result = $action->handle($hour);
        if ($result->upToDate) {
            $this->info("Already synced through hour {$result->hour}; pruned {$result->prunedHours} old hours.");

            return 0;
        }
        if ($result->reachedEnd && $result->hoursSynced === 0) {
            $this->info("Hour {$result->hour} is not finished yet; keeping existing prices (pruned {$result->prunedHours} old hours).");

            return 0;
        }
        $this->info("Synced hour {$result->hour}: {$result->leagues} leagues, {$result->items} items, pruned {$result->prunedHours} old hours.");
        if ($result->reachedEnd) {
            $this->info('Reached the end of finished hours; waiting for the next run.');
        }

        return 0;
    } catch (Exception $exception) {
        report($exception);
        $this->error('Price sync failed: '.$exception->getMessage());

        return 1;
    }
})->purpose('Sync hourly PoE2 currency exchange prices.');

Schedule::command('wayofexile:sync-prices')
    ->everyTenMinutes()
    ->withoutOverlapping(10)
    ->when(static fn (): bool => (bool) config('wayofexile.prices.auto_sync', true));

Artisan::command('wayofexile:sync-release', function (SyncDesktopReleaseAction $action): int {
    try {
        $release = $action->handle();
        $this->info("Desktop release v{$release->version}: {$release->url}");

        return 0;
    } catch (Exception $exception) {
        report($exception);
        $this->error('Desktop release sync failed: '.$exception->getMessage());

        return 1;
    }
})->purpose('Cache the latest stable Way of Exile desktop release from GitHub.');

Schedule::command('wayofexile:sync-release')
    ->everyFifteenMinutes()
    ->withoutOverlapping()
    ->when(static fn (): bool => (bool) config('wayofexile.release.auto_sync', true));
