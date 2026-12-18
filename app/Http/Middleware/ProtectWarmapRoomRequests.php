<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class ProtectWarmapRoomRequests
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->is('api/v1/warmap/rooms', 'api/v1/warmap/rooms/*')) {
            return $next($request);
        }

        $limit = (int) config('wayofexile.warmap.room_max_bytes', 8192);
        $response = match (true) {
            (int) $request->header('Content-Length') > $limit, strlen($request->getContent()) > $limit => response()->json(['error' => 'body_too_large'], 413),
            $request->query->count() > 0 => response()->json(['error' => 'unexpected_query'], 422),
            ! $request->isJson() && in_array($request->method(), ['POST', 'PATCH'], true) => response()->json(['error' => 'json_required'], 415),
            default => $next($request),
        };
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}
