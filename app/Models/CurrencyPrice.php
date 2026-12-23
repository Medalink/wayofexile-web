<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $price_hour_id
 * @property string $item_id
 * @property float $ex
 * @property float $low
 * @property float $high
 * @property float $volume
 * @property bool $thin
 * @property-read CurrencyPriceHour $priceHour
 */
final class CurrencyPrice extends Model
{
    public $timestamps = false;

    /** @var list<string> */
    protected $fillable = [
        'price_hour_id',
        'item_id',
        'ex',
        'low',
        'high',
        'volume',
        'thin',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'ex' => 'float',
            'low' => 'float',
            'high' => 'float',
            'volume' => 'float',
            'thin' => 'boolean',
        ];
    }

    /** @return BelongsTo<CurrencyPriceHour, $this> */
    public function priceHour(): BelongsTo
    {
        return $this->belongsTo(CurrencyPriceHour::class, 'price_hour_id');
    }
}
