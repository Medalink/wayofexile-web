<?php

namespace App\Http\Controllers\Api;

use App\Actions\Install\DeleteCharacterAction;
use App\Actions\Install\DeleteInstallAction;
use App\Actions\Install\IssueLinkCodeAction;
use App\Actions\Install\ListMyCharactersAction;
use App\Actions\Install\RegisterInstallAction;
use App\Actions\Install\UnlinkInstallAction;
use App\Http\Middleware\AuthenticateInstall;
use App\Http\Requests\RegisterInstallRequest;
use App\Models\Install;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class InstallController
{
    public function register(RegisterInstallRequest $request, RegisterInstallAction $action): JsonResponse
    {
        $validated = $request->validated();
        $result = $action->handle(
            appVersion: (string) $validated['appVersion'],
            platform: (string) $validated['platform'],
        );

        return response()->json([
            'installId' => $result->installId,
            'token' => $result->token,
        ], 201);
    }

    public function me(Request $request): JsonResponse
    {
        $install = $this->installFrom($request);

        return response()->json([
            'linked' => $install->isLinked(),
            'accountName' => $install->account_name,
        ]);
    }

    public function issueLinkCode(Request $request, IssueLinkCodeAction $action): JsonResponse
    {
        $install = $this->installFrom($request);
        $result = $action->handle($install);

        return response()->json([
            'code' => $result->code,
            'expiresAt' => $result->expiresAt->toIso8601String(),
        ], 201);
    }

    public function unlink(Request $request, UnlinkInstallAction $action): Response
    {
        $install = $this->installFrom($request);
        $action->handle($install);

        return response()->noContent();
    }

    public function characters(Request $request, ListMyCharactersAction $action): JsonResponse
    {
        $install = $this->installFrom($request);

        return response()
            ->json(['characters' => $action->handle($install)])
            ->header('Cache-Control', 'no-store');
    }

    public function deleteCharacter(Request $request, string $slug, DeleteCharacterAction $action): JsonResponse|Response
    {
        $install = $this->installFrom($request);
        $deleted = $action->handle($install, $slug);
        if (! $deleted) {
            return response()->json([
                'error' => 'character_not_found',
                'message' => 'Character not found.',
            ], 404);
        }

        return response()->noContent();
    }

    public function destroy(Request $request, DeleteInstallAction $action): Response
    {
        $install = $this->installFrom($request);
        $action->handle($install);

        return response()->noContent();
    }

    private function installFrom(Request $request): Install
    {
        $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
        if (! $install instanceof Install) {
            abort(401, 'Invalid install credentials.');
        }

        return $install;
    }
}
