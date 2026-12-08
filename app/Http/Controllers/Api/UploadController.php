<?php

namespace App\Http\Controllers\Api;

use App\Actions\Upload\SyncUploadAction;
use App\Http\Middleware\AuthenticateInstall;
use App\Http\Requests\SyncUploadRequest;
use App\Models\Install;
use Illuminate\Http\JsonResponse;

final class UploadController
{
    public function sync(SyncUploadRequest $request, SyncUploadAction $action): JsonResponse
    {
        $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
        if (! $install instanceof Install) {
            abort(401, 'Invalid install credentials.');
        }

        /** @var array<string, mixed> $validated */
        $validated = $request->validated();
        $result = $action->handle(
            install: $install,
            payload: $validated,
            payloadBytes: strlen($request->getContent()),
        );

        if ($result->error !== null) {
            $status = $result->errorCode === 'unauthorized' ? 401 : 422;

            return response()->json([
                'error' => $result->errorCode ?? 'sync_failed',
                'message' => $result->error,
            ], $status);
        }

        return response()->json([
            'ok' => true,
            'linked' => $result->linked,
            'accountName' => $result->accountName,
            'refused' => $result->refused,
            'characterSlug' => $result->characterSlug,
        ]);
    }
}
