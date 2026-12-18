<?php

namespace App\Actions\Warmap\Rooms;

use App\Models\WarmapRoom;
use App\Models\WarmapRoomMember;
use App\Support\Warmap\Rooms\RoomException;
use Illuminate\Support\Facades\DB;

final class CloseRoomAction
{
    public function handle(WarmapRoomMember $actor): void
    {
        DB::transaction(static function () use ($actor): void {
            $room = WarmapRoom::lockActive($actor->room_id, $actor);
            if (! $actor->isLeader()) {
                throw new RoomException('leader_required');
            }
            $room->delete();
        });
    }
}
