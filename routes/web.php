<?php

use App\Http\Controllers\Web\CharacterController;
use App\Http\Controllers\Web\GuildController;
use App\Http\Controllers\Web\HomeController;
use App\Http\Controllers\Web\LinkController;
use App\Http\Controllers\Web\PrivacyController;
use App\Http\Controllers\Web\WarmapController;
use Illuminate\Support\Facades\Route;

Route::middleware('throttle:wayofexile-public')->group(function (): void {
    Route::get('/', HomeController::class)->name('home');

    Route::get('/warmap', WarmapController::class)->name('warmap');

    Route::get('/characters/{slug}', CharacterController::class)
        ->where('slug', '[a-z0-9-]+')
        ->name('characters.show');

    Route::get('/guilds', [GuildController::class, 'index'])->name('guilds.index');

    Route::get('/guilds/{slug}', [GuildController::class, 'show'])
        ->where('slug', '[a-z0-9-]+')
        ->name('guilds.show');

    Route::get('/link', [LinkController::class, 'show'])->name('link.show');

    Route::get('/privacy', PrivacyController::class)->name('privacy');
});

Route::post('/link', [LinkController::class, 'redeem'])
    ->middleware('throttle:wayofexile-link-redeem')
    ->name('link.redeem');
