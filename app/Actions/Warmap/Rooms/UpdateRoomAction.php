<?php

namespace App\Actions\Warmap\Rooms;

use App\Enums\WarmapRoomOperation as Op;
use App\Models\WarmapRoom;
use App\Models\WarmapRoomMember;
use App\Support\Warmap\Rooms\RoomException;
use App\Support\Warmap\Rooms\WarmapRoomPlan;
use App\Support\Warmap\Rooms\WarmapRoomReconciler;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class UpdateRoomAction
{
    /** @param array<string,mixed> $input */
    public function handle(WarmapRoomMember $actor, int $revision, Op $op, array $input): RoomResult
    {
        return DB::transaction(static function () use ($actor, $revision, $op, $input): RoomResult {
            $room = WarmapRoom::lockActive($actor->room_id, $actor);
            if ($room->revision !== $revision) {
                return new RoomResult($room, $actor, conflict: 'stale_revision');
            }

            $plan = new WarmapRoomPlan($room->plan, CarbonImmutable::now('UTC'));
            try {
                $plan->apply($op, $input, $actor->id, $actor->isLeader());
            } catch (RoomException $error) {
                if ($error->getMessage() !== 'claim_expired') {
                    throw $error;
                }

                return new RoomResult($room, $actor, conflict: $error->getMessage());
            }
            if ($op === Op::AssignOrder && isset($input['memberId']) && ! $room->members->contains($input['memberId'])) {
                throw new RoomException('unknown_member');
            }
            $snapshot = new WarmapRoomReconciler($room->league_slug, $room->faction);
            if ($op === Op::SetStart) {
                $snapshot->validateStart($plan->data['start']);
            }

            $inviteToken = null;
            if ($op === Op::RotateInvite) {
                $inviteToken = bin2hex(random_bytes(32));
                $room->invite_hash = hash('sha256', $inviteToken);
            }
            $room->plan = $plan->data;
            $room->revision++;
            $room->save();

            return new RoomResult($room, $actor, inviteToken: $inviteToken, snapshot: $snapshot);
        });
    }
}
