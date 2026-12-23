<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $install_id
 * @property string $token_hash
 * @property string $app_version
 * @property string $platform
 * @property string|null $account_name
 * @property Carbon|null $linked_at
 * @property Carbon|null $last_seen_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 * @property-read Collection<int, Character> $characters
 */
final class Install extends Model
{
    /** @var list<string> */
    protected $fillable = [
        'install_id',
        'token_hash',
        'app_version',
        'platform',
        'account_name',
        'linked_at',
        'last_seen_at',
    ];

    /** @var list<string> */
    protected $hidden = [
        'token_hash',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'linked_at' => 'datetime',
            'last_seen_at' => 'datetime',
        ];
    }

    public function isLinked(): bool
    {
        return $this->account_name !== null && $this->account_name !== '';
    }

    /** @return HasMany<Character, $this> */
    public function characters(): HasMany
    {
        return $this->hasMany(Character::class);
    }

    /** @return HasMany<GuildMember, $this> */
    public function guildMemberships(): HasMany
    {
        return $this->hasMany(GuildMember::class);
    }
}
