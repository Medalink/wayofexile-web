<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;

/**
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

    /** @return array<string,mixed> */
    public function publicData(): array
    {
        $row = $this->attributesToArray();
        unset($row['league_slug'], $row['snapshot_id'], $row['id']);
        $row['occurred_at'] = $this->occurred_at->toIso8601ZuluString();

        return $row;
    }
}
