<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $castle_index
 * @property int $id
 * @property CarbonImmutable $occurred_at
 */
final class WarmapEvent extends Model
{
    public $timestamps = false;

    /** @return array<string,string> */
    protected function casts(): array
    {
        return ['occurred_at' => 'immutable_datetime'];
    }

    /** @return list<array{index:int,at:int}> */
    public static function recentFlips(string $league, CarbonImmutable $at): array
    {
        $events = self::query()->where('league_slug', $league)
            ->where('event_type', 'flipped')
            ->whereBetween('occurred_at', [$at->subHour(), $at])
            ->distinct('castle_index')->orderBy('castle_index')->latest('occurred_at')
            ->get(['castle_index', 'occurred_at']);

        $flips = [];
        foreach ($events as $event) {
            $flips[] = ['index' => $event->castle_index, 'at' => $event->occurred_at->getTimestamp()];
        }

        return $flips;
    }

    /** @return array<string,mixed> */
    public function publicData(): array
    {
        $row = $this->attributesToArray();
        unset($row['league_slug'], $row['snapshot_id'], $row['id']);
        $row['occurred_at'] = $this->occurred_at->toIso8601ZuluString();

        return $row;
    }
}
