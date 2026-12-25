<?php

namespace App\Actions\Release;

use App\Support\DesktopRelease;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use UnexpectedValueException;

final class SyncDesktopReleaseAction
{
    public function handle(): DesktopRelease
    {
        $data = Http::timeout((int) config('wayofexile.release.timeout_seconds'))
            ->withUserAgent((string) config('wayofexile.user_agent'))
            ->acceptJson()
            ->get((string) config('wayofexile.release.api_url'))
            ->throw()
            ->json();
        if (! is_array($data)) {
            throw new UnexpectedValueException('Desktop release response is not an object.');
        }

        $release = DesktopRelease::fromGitHub($data);
        Cache::forever(DesktopRelease::CACHE_KEY, $release->toCache());

        return $release;
    }
}
