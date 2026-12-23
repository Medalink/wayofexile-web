<?php

namespace App\Http\Controllers\Api;

use App\Actions\Guild\FindPublicGuildAction;
use App\Actions\Guild\ListPublicGuildsAction;
use App\Models\Guild;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PublicGuildController
{
    public function index(Request $request, ListPublicGuildsAction $action): JsonResponse
    {
        $search = is_string($request->query('q')) ? $request->query('q') : null;
        $rawLimit = $request->query('limit');
        $limit = is_numeric($rawLimit) ? (int) $rawLimit : 50;
        $guilds = $action->handle(search: $search, limit: $limit);

        return response()->json([
            'guilds' => $guilds
                ->map(static fn (Guild $guild): array => $guild->toPublicSummary())
                ->values()
                ->all(),
        ]);
    }

    public function show(string $slug, FindPublicGuildAction $action): JsonResponse
    {
        $guild = $action->handle($slug);
        if (! $guild instanceof Guild) {
            return response()->json([
                'error' => 'not_found',
                'message' => 'Guild not found.',
            ], 404);
        }

        return response()->json([
            'guild' => $guild->toPublicDetail(),
        ]);
    }
}
