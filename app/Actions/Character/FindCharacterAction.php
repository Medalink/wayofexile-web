<?php

namespace App\Actions\Character;

use App\Models\Character;

final class FindCharacterAction
{
    public function handle(string $slug): ?Character
    {
        return Character::query()
            ->with('install')
            ->where('slug', trim($slug))
            ->first();
    }
}
