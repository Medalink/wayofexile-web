<?php

namespace App\Http\Controllers\Api;

use App\Actions\Warmap\Rooms\CloseRoomAction;
use App\Actions\Warmap\Rooms\CreateRoomAction;
use App\Actions\Warmap\Rooms\JoinRoomAction;
use App\Actions\Warmap\Rooms\ReadRoomAction;
use App\Actions\Warmap\Rooms\RemoveRoomMemberAction;
use App\Actions\Warmap\Rooms\RoomResult;
use App\Actions\Warmap\Rooms\UpdateRoomAction;
use App\Enums\WarmapFaction;
use App\Enums\WarmapLeague;
use App\Enums\WarmapRoomOperation;
use App\Enums\WarmapRouteStrategy;
use App\Http\Requests\CreateWarmapRoomRequest;
use App\Http\Requests\JoinWarmapRoomRequest;
use App\Http\Requests\UpdateWarmapRoomRequest;
use App\Http\Requests\WarmapRoomRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;

final class WarmapRoomController
{
    public function create(CreateWarmapRoomRequest $request, CreateRoomAction $action): JsonResponse
    {
        return $this->respond($action->handle(
            WarmapLeague::from($request->validated('league')),
            WarmapFaction::from($request->validated('faction')),
            $request->validated('displayName'),
            $request->validated('start'),
            WarmapRouteStrategy::from($request->validated('strategy', 'easy')),
            $request->validated('objectives', []),
        ), 201);
    }

    public function join(JoinWarmapRoomRequest $request, JoinRoomAction $action, string $room): JsonResponse
    {
        return $this->respond($action->handle($room, $request->validated('inviteToken'), $request->validated('displayName')), 201);
    }

    public function show(WarmapRoomRequest $request, ReadRoomAction $action): JsonResponse
    {
        return $this->respond($action->handle($request->actor()));
    }

    public function update(UpdateWarmapRoomRequest $request, UpdateRoomAction $action): JsonResponse
    {
        return $this->respond($action->handle(
            $request->actor(),
            $request->validated('revision'),
            WarmapRoomOperation::from($request->validated('op')),
            $request->safe()->except(['revision', 'op']),
        ));
    }

    public function close(WarmapRoomRequest $request, CloseRoomAction $action): Response
    {
        $action->handle($request->actor());

        return response()->noContent();
    }

    public function remove(WarmapRoomRequest $request, RemoveRoomMemberAction $action, string $room, string $member): Response
    {
        $action->handle($request->actor(), $member);

        return response()->noContent();
    }

    private function respond(RoomResult $result, int $status = 200): JsonResponse
    {
        $data = ['room' => $result->room, 'member' => $result->member->identity()];
        if ($result->conflict !== null) {
            return response()->json($data + ['error' => $result->conflict], 409);
        }
        if ($result->inviteToken !== null) {
            $data['inviteToken'] = $result->inviteToken;
        }
        if ($result->memberToken !== null) {
            $data['memberToken'] = $result->memberToken;
        }

        return response()->json($data, $status);
    }
}
