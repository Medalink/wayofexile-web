<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $guild_id
 * @property int $install_id
 * @property string $role
 * @property Carbon $joined_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 * @property-read Guild $guild
 * @property-read Install $install
 */
final class GuildMember extends Model
{
    public const ROLE_OWNER = 'owner';

    public const ROLE_OFFICER = 'officer';

    public const ROLE_MEMBER = 'member';

    /** @var list<string> */
    protected $fillable = [
        'guild_id',
        'install_id',
        'role',
        'joined_at',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'joined_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Guild, $this> */
    public function guild(): BelongsTo
    {
        return $this->belongsTo(Guild::class);
    }

    /** @return BelongsTo<Install, $this> */
    public function install(): BelongsTo
    {
        return $this->belongsTo(Install::class);
    }

    public function isOwner(): bool
    {
        return $this->role === self::ROLE_OWNER;
    }

    public function isOfficerOrOwner(): bool
    {
        return $this->role === self::ROLE_OWNER || $this->role === self::ROLE_OFFICER;
    }
}
