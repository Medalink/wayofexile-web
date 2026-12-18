<?php

namespace App\Actions\Warmap\Rooms;

use App\Enums\WarmapRoomRole;
use App\Models\WarmapRoom;
use App\Support\Warmap\Rooms\RoomException;
use Illuminate\Support\Facades\DB;

final class JoinRoomAction
{
    public function handle(string $roomId, string $inviteToken, string $displayName): RoomResult
    {
        $memberToken = bin2hex(random_bytes(32));

        return DB::transaction(static function () use ($roomId, $inviteToken, $displayName, $memberToken): RoomResult {
            $room = WarmapRoom::lockActive($roomId);
            if (! hash_equals($room->invite_hash, hash('sha256', $inviteToken))) {
                throw new RoomException('invalid_invite');
            }
            if ($room->members->count() >= WarmapRoom::MAX_MEMBERS) {
                throw new RoomException('room_full');
            }

            $member = $room->members()->create([
                'token_hash' => hash('sha256', $memberToken),
                'display_name' => $displayName,
                'role' => WarmapRoomRole::Member,
            ]);
            $room->members->push($member);
            $room->increment('revision');

            return new RoomResult($room, $member, $memberToken);
        });
    }
}
