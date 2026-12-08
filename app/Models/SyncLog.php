<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $install_id
 * @property int|null $character_id
 * @property list<string> $groups
 * @property list<string> $refused_groups
 * @property int $payload_bytes
 * @property Carbon $created_at
 */
final class SyncLog extends Model
{
    public $timestamps = false;

    /** @var list<string> */
    protected $fillable = [
        'install_id',
        'character_id',
        'groups',
        'refused_groups',
        'payload_bytes',
        'created_at',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'groups' => 'array',
            'refused_groups' => 'array',
            'payload_bytes' => 'integer',
            'created_at' => 'datetime',
        ];
    }
}
