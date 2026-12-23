<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $league
 * @property string $league_slug
 * @property Carbon $hour
 * @property float $divine_in_exalts
 * @property float|null $chaos_in_exalts
 * @property int $item_count
 * @property Carbon $fetched_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 * @property-read Collection<int, CurrencyPrice> $prices
 */
final class CurrencyPriceHour extends Model
{
    /** @var list<string> */
    protected $fillable = [
        'league',
        'league_slug',
        'hour',
        'divine_in_exalts',
        'chaos_in_exalts',
        'item_count',
        'fetched_at',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'hour' => 'datetime',
            'divine_in_exalts' => 'float',
            'chaos_in_exalts' => 'float',
            'item_count' => 'integer',
            'fetched_at' => 'datetime',
        ];
    }

    /** @return HasMany<CurrencyPrice, $this> */
    public function prices(): HasMany
    {
        return $this->hasMany(CurrencyPrice::class, 'price_hour_id')->orderBy('item_id');
    }
}
