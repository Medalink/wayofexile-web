<?php

namespace App\Actions\Install;

use App\Models\Character;
use App\Models\Install;

final class ListMyCharactersAction
{
    /** @return list<array{name: string, slug: string, class: string|null, level: int|null, lastSyncedAt: string|null}> */
    public function handle(Install $install): array
    {
        $characters = Character::query()
            ->select(['name', 'slug', 'class_name', 'level', 'last_synced_at'])
            ->where('install_id', $install->id)
            ->orderByRaw('last_synced_at DESC NULLS LAST')
            ->orderByDesc('id')
            ->get();

        $out = [];
        foreach ($characters as $character) {
            $out[] = [
                'name' => $character->name,
                'slug' => $character->slug,
                'class' => $character->class_name,
                'level' => $character->level,
                'lastSyncedAt' => $character->last_synced_at?->toIso8601String(),
            ];
        }

        return $out;
    }
}
