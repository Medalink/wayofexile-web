<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $install_id
 * @property string $code_hash
 * @property Carbon $expires_at
 * @property Carbon|null $used_at
 * @property Carbon $created_at
 */
final class LinkCode extends Model
{
    public $timestamps = false;

    /** @var list<string> */
    protected $fillable = [
        'install_id',
        'code_hash',
        'expires_at',
        'used_at',
        'created_at',
    ];

    /** @var list<string> */
    protected $hidden = [
        'code_hash',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'used_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }
}
