<?php

namespace App\Actions\Guild;

use App\Models\Guild;

final class FindPublicGuildAction
{
    public function handle(string $slug): ?Guild
    {
        return Guild::query()
            ->with('members.install.characters')
            ->where('slug', trim($slug))
            ->first();
    }
}
