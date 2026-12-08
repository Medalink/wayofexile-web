<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;

final class HealthController
{
    public function __invoke(): JsonResponse
    {
        return response()->json([
            'ok' => true,
            'app' => 'wayofexile-web',
            'releaseVersion' => (string) config('wayofexile.release_version', '0.1.0'),
        ]);
    }
}
