<?php

namespace App\Actions\Warmap\Rooms;

use App\Enums\WarmapFaction;
use App\Enums\WarmapLeague;
use App\Enums\WarmapRoomRole;
use App\Enums\WarmapRouteStrategy;
use App\Models\WarmapRoom;
use App\Support\Warmap\Rooms\WarmapRoomPlan;
use App\Support\Warmap\Rooms\WarmapRoomReconciler;
use Illuminate\Support\Facades\DB;

/** @phpstan-import-type Objective from WarmapRoomPlan */
final class CreateRoomAction
{
    /** @param list<Objective> $objectives */
    public function handle(WarmapLeague $league, WarmapFaction $faction, string $displayName, ?int $start, WarmapRouteStrategy $strategy, array $objectives): RoomResult
    {
        $snapshot = new WarmapRoomReconciler($league, $faction);
        $snapshot->validateStart($start);
        $plan = WarmapRoomPlan::initial($snapshot->latestSnapshotAt, $start, $strategy, $objectives);
        $inviteToken = bin2hex(random_bytes(32));
        $memberToken = bin2hex(random_bytes(32));
        $expiresAt = now()->utc()->addHours((int) config('wayofexile.warmap.room_ttl_hours', 24));

        return DB::transaction(static function () use ($league, $faction, $displayName, $plan, $inviteToken, $memberToken, $expiresAt, $snapshot): RoomResult {
            $room = WarmapRoom::query()->create([
                'league_slug' => $league,
                'faction' => $faction,
                'invite_hash' => hash('sha256', $inviteToken),
                'plan' => $plan,
                'expires_at' => $expiresAt,
            ]);
            $leader = $room->members()->create([
                'token_hash' => hash('sha256', $memberToken),
                'display_name' => $displayName,
                'role' => WarmapRoomRole::Leader,
            ]);

            return new RoomResult($room->load('members'), $leader, $memberToken, $inviteToken, snapshot: $snapshot);
        });
    }
}
