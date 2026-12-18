<?php

namespace App\Actions\Maintenance;

use App\Models\LinkCode;
use App\Models\SyncLog;
use App\Models\WarmapEvent;
use App\Models\WarmapRoom;
use App\Models\WarmapSnapshot;
use Illuminate\Support\Facades\DB;

final class PruneStaleDataAction
{
    public function handle(int $syncLogDays = 30, int $linkCodeDays = 7): PruneStaleDataResult
    {
        $now = now()->utc();
        $syncCutoff = $now->copy()->subDays(max(1, $syncLogDays));
        $codeCutoff = $now->copy()->subDays(max(1, $linkCodeDays));

        $snapshotCutoff = $now->copy()->subDays((int) config('wayofexile.warmap.retention_snapshot_days'));
        $eventCutoff = $now->copy()->subDays((int) config('wayofexile.warmap.retention_event_days'));

        return DB::transaction(static function () use ($now, $syncCutoff, $codeCutoff, $snapshotCutoff, $eventCutoff): PruneStaleDataResult {
            $syncLogsDeleted = SyncLog::query()
                ->where('created_at', '<', $syncCutoff)
                ->delete();

            $linkCodesDeleted = LinkCode::query()
                ->where(static function ($query) use ($codeCutoff): void {
                    $query->where('expires_at', '<', $codeCutoff)
                        ->orWhere('used_at', '<', $codeCutoff);
                })
                ->delete();

            $events = WarmapEvent::query()->where('occurred_at', '<', $eventCutoff)->delete();
            $latest = WarmapSnapshot::query()->select('id')
                ->whereNotNull('castles')
                ->distinct('league_slug')
                ->orderBy('league_slug')
                ->latest('source_updated_at');
            $expired = WarmapSnapshot::query()
                ->where('source_updated_at', '<', $snapshotCutoff)
                ->whereNotIn('id', $latest);
            $snapshots = (clone $expired)->whereNotNull('castles')->update(['castles' => null]);
            $expired->whereNotIn('id', WarmapEvent::query()->select('snapshot_id'))->delete();

            return new PruneStaleDataResult(
                syncLogsDeleted: $syncLogsDeleted,
                linkCodesDeleted: $linkCodesDeleted,
                warmapEventsDeleted: $events,
                warmapSnapshotsDeleted: $snapshots,
                warmapRoomsDeleted: WarmapRoom::query()->where('expires_at', '<=', $now)->delete(),
            );
        });
    }
}
