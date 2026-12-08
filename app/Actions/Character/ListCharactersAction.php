<?php

namespace App\Actions\Character;

use App\Models\Character;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;

final class ListCharactersAction
{
    private const STATS_CACHE_KEY = 'wayofexile:character_stats';

    public function handle(?string $search = null, int $limit = 50): ListCharactersResult
    {
        $query = $this->newestFirst();

        $term = $search !== null ? trim($search) : '';
        if ($term !== '') {
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $term);
            $pattern = '%'.$escaped.'%';
            $query->where(static function ($nested) use ($pattern): void {
                $nested->where('name', 'ilike', $pattern)
                    ->orWhere('class_name', 'ilike', $pattern)
                    ->orWhere('area_name', 'ilike', $pattern);
            });
        }

        $characters = $query->limit(max(1, min(100, $limit)))->get();
        $featured = $characters->first();
        if ($featured === null && $term !== '') {
            $featured = $this->newestFirst()->first();
        }
        $totals = $this->totals();

        return new ListCharactersResult(
            characters: $characters,
            featured: $featured,
            totalCharacters: $totals['characters'],
            totalMapsCompleted: $totals['maps'],
            totalSyncs: $totals['syncs'],
        );
    }

    /** @return Builder<Character> */
    private function newestFirst(): Builder
    {
        return Character::query()
            ->with('install')
            ->orderByDesc('last_synced_at')
            ->orderByDesc('level');
    }

    /** @return array{characters: int, maps: int, syncs: int} */
    private function totals(): array
    {
        $ttl = max(0, (int) config('wayofexile.stats_cache_seconds', 30));
        $compute = static fn (): array => [
            'characters' => Character::query()->count(),
            'maps' => (int) Character::query()->sum('maps_completed'),
            'syncs' => (int) Character::query()->sum('sync_count'),
        ];

        if ($ttl === 0) {
            return $compute();
        }

        /** @var array{characters: int, maps: int, syncs: int} $cached */
        $cached = Cache::remember(self::STATS_CACHE_KEY, $ttl, $compute);

        return $cached;
    }
}
