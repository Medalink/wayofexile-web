<?php

namespace App\Actions\Character;

use App\Models\Character;
use Illuminate\Database\Eloquent\Collection;

final readonly class ListCharactersResult
{
    /** @param Collection<int, Character> $characters */
    public function __construct(
        public Collection $characters,
        public ?Character $featured,
        public int $totalCharacters,
        public int $totalMapsCompleted,
        public int $totalSyncs,
    ) {}
}
