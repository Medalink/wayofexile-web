<?php

use App\Http\Controllers\Api\GuildController;
use App\Http\Controllers\Api\HealthController;
use App\Http\Controllers\Api\InstallController;
use App\Http\Controllers\Api\PublicCharacterController;
use App\Http\Controllers\Api\PublicGuildController;
use App\Http\Controllers\Api\PublicPricesController;
use App\Http\Controllers\Api\PublicWarmapController;
use App\Http\Controllers\Api\PublicWarmapReplayController;
use App\Http\Controllers\Api\UploadController;
use App\Http\Controllers\Api\WarmapRoomController;
use App\Http\Middleware\AuthenticateWarmapRoomMember;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('/health', HealthController::class);

    Route::post('/installs', [InstallController::class, 'register'])
        ->middleware('throttle:wayofexile-register');

    Route::middleware('wayofexile.install')->group(function (): void {
        Route::get('/installs/me', [InstallController::class, 'me']);

        Route::post('/installs/link-code', [InstallController::class, 'issueLinkCode'])
            ->middleware('throttle:wayofexile-link-code');

        Route::delete('/installs/me/link', [InstallController::class, 'unlink']);

        Route::get('/installs/me/characters', [InstallController::class, 'characters'])
            ->middleware('throttle:wayofexile-install-characters');

        Route::delete('/installs/me/characters/{slug}', [InstallController::class, 'deleteCharacter'])
            ->where('slug', '[a-z0-9-]+');

        Route::delete('/installs/me', [InstallController::class, 'destroy']);

        Route::post('/upload/sync', [UploadController::class, 'sync'])
            ->middleware('throttle:wayofexile-sync');

        Route::get('/guilds', [GuildController::class, 'index']);
        Route::post('/guilds', [GuildController::class, 'store'])
            ->middleware('throttle:guild-create');
        Route::post('/guilds/join', [GuildController::class, 'join'])
            ->middleware('throttle:guild-join');
        Route::post('/guilds/{slug}/invite', [GuildController::class, 'rotateInvite'])
            ->where('slug', '[a-z0-9-]+')
            ->middleware('throttle:guild-mutate');
        Route::delete('/guilds/{slug}/leave', [GuildController::class, 'leave'])
            ->where('slug', '[a-z0-9-]+')
            ->middleware('throttle:guild-mutate');
        Route::delete('/guilds/{slug}/members/{member}', [GuildController::class, 'removeMember'])
            ->where('slug', '[a-z0-9-]+')
            ->whereNumber('member')
            ->middleware('throttle:guild-mutate');
    });

    Route::prefix('warmap/rooms')->controller(WarmapRoomController::class)->group(function (): void {
        Route::post('/', 'create')->middleware('throttle:room-create');
        Route::post('/{room}/join', 'join')->whereUuid('room')->middleware('throttle:room-join');
        Route::middleware(AuthenticateWarmapRoomMember::class)->group(function (): void {
            Route::get('/{room}', 'show')->whereUuid('room')->middleware('throttle:room-read');
            Route::patch('/{room}', 'update')->whereUuid('room')->middleware('throttle:room-mutate');
            Route::delete('/{room}', 'close')->whereUuid('room')->middleware('throttle:room-mutate');
            Route::delete('/{room}/members/{member}', 'remove')->whereUuid(['room', 'member'])->middleware('throttle:room-mutate');
        });
    });

    Route::middleware('throttle:wayofexile-public')->group(function (): void {
        Route::get('/public/warmap', PublicWarmapController::class);
        Route::get('/public/warmap/replay', PublicWarmapReplayController::class);
        Route::get('/public/characters', [PublicCharacterController::class, 'index']);
        Route::get('/public/characters/{slug}', [PublicCharacterController::class, 'show'])
            ->where('slug', '[a-z0-9-]+');
        Route::get('/public/guilds', [PublicGuildController::class, 'index']);
        Route::get('/public/guilds/{slug}', [PublicGuildController::class, 'show'])
            ->where('slug', '[a-z0-9-]+');
        Route::get('/public/prices/{slug}', PublicPricesController::class)
            ->where('slug', '[a-z0-9-]+');
    });
});
