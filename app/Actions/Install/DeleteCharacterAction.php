<?php

namespace App\Actions\Install;

use App\Models\Character;
use App\Models\Install;
use Illuminate\Support\Facades\DB;

final class DeleteCharacterAction
{
    public function handle(Install $install, string $slug): bool
    {
        return (bool) DB::transaction(static function () use ($install, $slug): bool {
            $character = Character::query()
                ->where('install_id', $install->id)
                ->where('slug', strtolower(trim($slug)))
                ->first();

            if (! $character instanceof Character) {
                return false;
            }

            $character->delete();

            return true;
        });
    }
}
