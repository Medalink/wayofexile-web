<?php

namespace App\Http\Controllers\Api;

use App\Actions\Release\GetDesktopReleaseAction;
use Illuminate\Http\JsonResponse;

final class HealthController
{
    public function __invoke(GetDesktopReleaseAction $action): JsonResponse
    {
        return response()->json([
            'ok' => true,
            'app' => 'wayofexile-web',
            'releaseVersion' => $action->handle()?->version,
        ]);
    }
}
