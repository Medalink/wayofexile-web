<?php

namespace App\Http\Controllers\Api;

use App\Actions\Warmap\GetWarmapAction;
use App\Http\Requests\WarmapQueryRequest;
use Illuminate\Http\JsonResponse;

final class PublicWarmapController
{
    public function __invoke(WarmapQueryRequest $request, GetWarmapAction $action): JsonResponse
    {
        return response()->json($action->handle($request->league()));
    }
}
