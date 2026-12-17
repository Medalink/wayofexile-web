<?php

namespace App\Http\Controllers\Api;

use App\Actions\Warmap\GetWarmapReplayAction;
use App\Http\Requests\WarmapReplayQueryRequest;
use Illuminate\Http\JsonResponse;

final class PublicWarmapReplayController
{
    public function __invoke(WarmapReplayQueryRequest $request, GetWarmapReplayAction $action): JsonResponse
    {
        $result = $action->handle($request->league(), $request->hours(), $request->window(), $request->boolean('markers'));
        $response = response()->json($result);
        if (isset($result->last) && $result->flips === null && $result->frames !== []
            && $result->frames[array_key_last($result->frames)]['at'] < $result->last) {
            $response->setPublic()->setMaxAge(3600);
        }

        return $response;
    }
}
