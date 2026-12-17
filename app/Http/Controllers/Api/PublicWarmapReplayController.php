<?php

namespace App\Http\Controllers\Api;

use App\Actions\Warmap\GetWarmapReplayAction;
use App\Http\Requests\WarmapReplayQueryRequest;
use Illuminate\Http\JsonResponse;

final class PublicWarmapReplayController
{
    public function __invoke(WarmapReplayQueryRequest $request, GetWarmapReplayAction $action): JsonResponse
    {
        return response()->json($action->handle($request->league(), $request->hours(), $request->window()));
    }
}
