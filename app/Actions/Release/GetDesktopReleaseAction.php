<?php

namespace App\Actions\Release;

use App\Support\DesktopRelease;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Cache;
use UnexpectedValueException;

final class GetDesktopReleaseAction
{
    private const LOCK_KEY = 'desktop-release:autosync';

    private const BACKOFF_KEY = 'desktop-release:autosync:backoff';

    public function __construct(private readonly SyncDesktopReleaseAction $sync) {}

    public function handle(): ?DesktopRelease
    {
        $release = DesktopRelease::fromCache(Cache::get(DesktopRelease::CACHE_KEY));
        if ($release !== null || ! config('wayofexile.release.auto_sync')) {
            return $release;
        }

        $this->autoSync();

        return DesktopRelease::fromCache(Cache::get(DesktopRelease::CACHE_KEY));
    }

    private function autoSync(): void
    {
        Cache::lock(self::LOCK_KEY, 30)->get(function (): void {
            if (Cache::has(self::BACKOFF_KEY) || Cache::has(DesktopRelease::CACHE_KEY)) {
                return;
            }

            try {
                $this->sync->handle();
            } catch (ConnectionException|RequestException|UnexpectedValueException $exception) {
                Cache::put(self::BACKOFF_KEY, true, 60);
                report($exception);
            }
        });
    }
}
