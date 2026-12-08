<?php

namespace App\Http\Controllers\Web;

use App\Actions\Character\FindCharacterAction;
use App\Models\Character;
use App\Support\CharacterProfile;
use Illuminate\Contracts\View\View;

final class CharacterController
{
    public function __invoke(string $slug, FindCharacterAction $action): View
    {
        $character = $action->handle($slug);
        if (! $character instanceof Character) {
            abort(404);
        }

        return view('character', [
            'character' => $character,
            'profile' => CharacterProfile::from($character),
        ]);
    }
}
