<?php

use App\Actions\Maintenance\PruneStaleDataAction;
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
})->purpose('Remove old sync logs, expired or used link codes, old castle data and expired War Rooms.');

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
