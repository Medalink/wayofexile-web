<?php

namespace App\Actions\Warmap\Rooms;

use App\Models\WarmapRoom;
use App\Models\WarmapRoomMember;
use Illuminate\Support\Facades\DB;

final class ReadRoomAction
{
    public function handle(WarmapRoomMember $actor): RoomResult
    {
        return DB::transaction(static function () use ($actor): RoomResult {
            $room = WarmapRoom::lockActive($actor->room_id, $actor, forUpdate: false);

            return new RoomResult($room, $actor);
        });
    }
}
