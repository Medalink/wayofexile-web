<?php

namespace App\Http\Middleware;

use App\Models\WarmapRoomMember;
use App\Support\Warmap\Rooms\RoomException;
use Closure;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class AuthenticateWarmapRoomMember implements AuthenticatesRequests
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken();
        if (! $token) {
            throw new RoomException('unauthorized');
        }

        $member = WarmapRoomMember::query()->with('room:id,expires_at')
            ->where('room_id', $request->route('room'))
            ->where('token_hash', hash('sha256', $token))->first();
        if ($member === null) {
            throw new RoomException('unauthorized');
        }
        if ($member->room === null || $member->room->isExpired()) {
            throw new RoomException('room_expired');
        }

        $request->attributes->set(WarmapRoomMember::class, $member);

        return $next($request);
    }
}
