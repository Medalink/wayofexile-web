<?php

namespace App\Http\Controllers\Web;

use App\Actions\Guild\FindPublicGuildAction;
use App\Actions\Guild\ListPublicGuildsAction;
use App\Models\Guild;
use Illuminate\Contracts\View\View;
use Illuminate\Http\Request;

final class GuildController
{
    public function index(Request $request, ListPublicGuildsAction $action): View
    {
        $rawSearch = $request->query('q');
        $search = is_string($rawSearch) ? trim($rawSearch) : '';
        $guilds = $action->handle(search: $search !== '' ? $search : null, limit: 50);

        return view('guilds.index', [
            'search' => $search,
            'guilds' => $guilds
                ->map(static fn (Guild $guild): array => $guild->toPublicSummary())
                ->values()
                ->all(),
        ]);
    }

    public function show(string $slug, FindPublicGuildAction $action): View
    {
        $guild = $action->handle($slug);
        if (! $guild instanceof Guild) {
            abort(404);
        }

        return view('guilds.show', [
            'guild' => $guild,
            'detail' => $guild->toPublicDetail(),
        ]);
    }
}
