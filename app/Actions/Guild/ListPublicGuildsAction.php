<?php

namespace App\Actions\Guild;

use App\Models\Guild;
use Illuminate\Database\Eloquent\Collection;

final class ListPublicGuildsAction
{
    /** @return Collection<int, Guild> */
    public function handle(?string $search = null, int $limit = 50): Collection
    {
        $query = Guild::query()
            ->with('members.install.characters')
            ->withCount('members')
            ->orderByDesc('members_count')
            ->orderByDesc('updated_at');

        $term = $search !== null ? trim($search) : '';
        if ($term !== '') {
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $term);
            $pattern = '%'.$escaped.'%';
            $query->where(static function ($nested) use ($pattern): void {
                $nested->where('name', 'ilike', $pattern)
                    ->orWhere('tag', 'ilike', $pattern);
            });
        }

        return $query->limit(max(1, min(100, $limit)))->get();
    }
}
