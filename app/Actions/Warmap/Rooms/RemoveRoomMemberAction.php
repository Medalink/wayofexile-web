<?php

namespace App\Actions\Warmap\Rooms;

use App\Models\WarmapRoom;
use App\Models\WarmapRoomMember;
use App\Support\Warmap\Rooms\RoomException;
use App\Support\Warmap\Rooms\WarmapRoomPlan;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class RemoveRoomMemberAction
{
    public function handle(WarmapRoomMember $actor, string $memberId): void
    {
        DB::transaction(static function () use ($actor, $memberId): void {
            $room = WarmapRoom::lockActive($actor->room_id, $actor);
            if (! $actor->isLeader() && $actor->id !== $memberId) {
                throw new RoomException('leader_required');
            }
            $member = $room->members->find($memberId) ?? throw new RoomException('unknown_member');
            if ($member->isLeader()) {
                throw new RoomException('close_room_required');
            }
            $member->delete();

            $plan = new WarmapRoomPlan($room->plan, CarbonImmutable::now('UTC'));
            $plan->forgetMember($memberId);
            $room->plan = $plan->data;
            $room->revision++;
            $room->save();
        });
    }
}
