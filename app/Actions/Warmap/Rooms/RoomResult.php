<?php

namespace App\Actions\Warmap\Rooms;

use App\Models\WarmapRoom;
use App\Models\WarmapRoomMember;
use App\Support\Warmap\Rooms\WarmapRoomReconciler;

final readonly class RoomResult
{
    /** @var array<string,mixed> */
    public array $room;

    public function __construct(
        WarmapRoom $room,
        public WarmapRoomMember $member,
        public ?string $memberToken = null,
        public ?string $inviteToken = null,
        public ?string $conflict = null,
        ?WarmapRoomReconciler $snapshot = null,
    ) {
        $snapshot ??= new WarmapRoomReconciler($room->league_slug, $room->faction);
        $this->room = $snapshot->state($room);
    }
}
