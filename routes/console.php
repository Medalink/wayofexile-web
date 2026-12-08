<?php

use App\Actions\Maintenance\PruneStaleDataAction;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('wayofexile:prune', function (PruneStaleDataAction $action): void {
    $result = $action->handle();
    $this->info("Pruned {$result->syncLogsDeleted} sync logs and {$result->linkCodesDeleted} expired link codes.");
})->purpose('Remove old sync logs and expired or used link codes.');

Schedule::command('wayofexile:prune')->dailyAt('03:30');
