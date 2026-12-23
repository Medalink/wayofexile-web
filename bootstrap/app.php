<?php

use App\Http\Middleware\AuthenticateInstall;
use App\Http\Middleware\ProtectWarmapRoomRequests;
use App\Support\Guild\GuildException;
use App\Support\Warmap\Rooms\RoomException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend(ProtectWarmapRoomRequests::class);
        $middleware->alias([
            'wayofexile.install' => AuthenticateInstall::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontReport(RoomException::class);
        $exceptions->render(function (RoomException $e) {
            $status = match ($e->getMessage()) {
                'unauthorized', 'not_a_member' => 401,
                'invalid_invite', 'leader_required', 'own_claim_required' => 403,
                'room_expired' => 410,
                'room_full', 'already_claimed', 'attack_claimed', 'claim_expired', 'invalid_order_state' => 409,
                default => 422,
            };

            return response()->json(['error' => $e->getMessage()], $status);
        });
        $exceptions->dontReport(GuildException::class);
        $exceptions->render(function (GuildException $e) {
            $status = match ($e->getMessage()) {
                'guild_not_found', 'member_not_found' => 404,
                'invalid_invite', 'not_a_member', 'officer_required', 'cannot_kick_owner', 'cannot_kick_officer' => 403,
                'guild_full' => 409,
                default => 422,
            };

            return response()->json(['error' => $e->getMessage()], $status);
        });
        $exceptions->render(function (NotFoundHttpException $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }

            return response()->json([
                'error' => 'not_found',
                'message' => 'Resource not found.',
            ], 404);
        });
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request): bool => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
