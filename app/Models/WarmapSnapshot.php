<?php

namespace App\Models;

use App\Enums\WarmapLeague;
use App\Support\Warmap\CastleGraph;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * @phpstan-import-type Castle from CastleGraph
 *
 * @property int $id
 * @property string $league_slug
 * @property CarbonImmutable $source_updated_at
 * @property CarbonImmutable $fetched_at
 * @property int $castle_count
 * @property int $ezomyte_count
 * @property int $maraketh_count
 * @property int $karui_count
 * @property int $under_attack_count
 * @property list<Castle>|null $castles
 */
final class WarmapSnapshot extends Model
{
    /** @var list<string> */
    protected $fillable = [
        'league_slug', 'league_name', 'source_updated_at', 'fetched_at',
        'castle_count', 'ezomyte_count', 'maraketh_count', 'karui_count',
        'total_commanders', 'under_attack_count', 'bloodmoon_count', 'castles',
    ];

    /** @return array<string,string> */
    protected function casts(): array
    {
        return [
            'source_updated_at' => 'immutable_datetime',
            'fetched_at' => 'immutable_datetime',
            'castles' => 'array',
        ];
    }

    /** @return Builder<self> */
    public static function forLeague(WarmapLeague $league): Builder
    {
        return self::query()->where('league_slug', $league->value)->whereNotNull('castles');
    }

    /** @return array<string,int> */
    public function counts(): array
    {
        return ['Ezomyte' => $this->ezomyte_count, 'Maraketh' => $this->maraketh_count, 'Karui' => $this->karui_count];
    }

    /** @return array<string,int>|null */
    public function delta24h(): ?array
    {
        $target = $this->source_updated_at->subDay();
        $then = self::query()->where('league_slug', $this->league_slug)
            ->whereNotNull('castles')
            ->where('source_updated_at', '<=', $target)
            ->where('fetched_at', '>=', $target->subHour())
            ->latest('source_updated_at')
            ->first(['ezomyte_count', 'maraketh_count', 'karui_count']);

        if ($then === null) {
            return null;
        }

        $delta = $this->counts();
        foreach ($then->counts() as $name => $count) {
            $delta[$name] -= $count;
        }

        return $delta;
    }
}
