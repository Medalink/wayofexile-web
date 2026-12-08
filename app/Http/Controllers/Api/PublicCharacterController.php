<?php

namespace App\Http\Controllers\Api;

use App\Actions\Character\FindCharacterAction;
use App\Actions\Character\ListCharactersAction;
use App\Models\Character;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PublicCharacterController
{
    public function index(Request $request, ListCharactersAction $action): JsonResponse
    {
        $search = is_string($request->query('q')) ? $request->query('q') : null;
        $rawLimit = $request->query('limit');
        $limit = is_numeric($rawLimit) ? (int) $rawLimit : 50;
        $result = $action->handle(search: $search, limit: $limit);

        return response()->json([
            'characters' => $result->characters
                ->map(static fn (Character $character): array => $character->toPublicSummary())
                ->values()
                ->all(),
            'meta' => [
                'totalCharacters' => $result->totalCharacters,
                'totalMapsCompleted' => $result->totalMapsCompleted,
                'totalSyncs' => $result->totalSyncs,
            ],
        ]);
    }

    public function show(string $slug, FindCharacterAction $action): JsonResponse
    {
        $character = $action->handle($slug);
        if (! $character instanceof Character) {
            return response()->json([
                'error' => 'not_found',
                'message' => 'Character not found.',
            ], 404);
        }

        return response()->json([
            'character' => $character->toPublicDetail(),
        ]);
    }
}
