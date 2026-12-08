<?php

namespace App\Actions\Maintenance;

use App\Models\LinkCode;
use App\Models\SyncLog;
use Illuminate\Support\Facades\DB;

final class PruneStaleDataAction
{
    public function handle(int $syncLogDays = 30, int $linkCodeDays = 7): PruneStaleDataResult
    {
        $now = now()->utc();
        $syncCutoff = $now->copy()->subDays(max(1, $syncLogDays));
        $codeCutoff = $now->copy()->subDays(max(1, $linkCodeDays));

        return DB::transaction(static function () use ($syncCutoff, $codeCutoff): PruneStaleDataResult {
            $syncLogsDeleted = SyncLog::query()
                ->where('created_at', '<', $syncCutoff)
                ->delete();

            $linkCodesDeleted = LinkCode::query()
                ->where(static function ($query) use ($codeCutoff): void {
                    $query->where('expires_at', '<', $codeCutoff)
                        ->orWhere('used_at', '<', $codeCutoff);
                })
                ->delete();

            return new PruneStaleDataResult(
                syncLogsDeleted: $syncLogsDeleted,
                linkCodesDeleted: $linkCodesDeleted,
            );
        });
    }
}
