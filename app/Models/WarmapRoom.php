<?php

namespace App\Models;

use App\Enums\WarmapFaction;
use App\Enums\WarmapLeague;
use App\Support\Warmap\Rooms\RoomException;
use App\Support\Warmap\Rooms\WarmapRoomPlan;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @phpstan-import-type Plan from WarmapRoomPlan
 *
 * @property string $id
 * @property WarmapLeague $league_slug
 * @property WarmapFaction $faction
 * @property string $invite_hash
 * @property int $revision
 * @property Plan $plan
 * @property CarbonImmutable $expires_at
 */
final class WarmapRoom extends Model
{
    use HasUuids;

    public const MAX_MEMBERS = 12;

    /** @var list<string> */
    protected $fillable = ['league_slug', 'faction', 'invite_hash', 'plan', 'expires_at'];

    /** @var list<string> */
    protected $hidden = ['invite_hash'];

    protected $attributes = ['revision' => 1];

    /** @return array<string,string> */
    protected function casts(): array
    {
        return [
            'league_slug' => WarmapLeague::class,
            'faction' => WarmapFaction::class,
            'plan' => 'array',
            'revision' => 'integer',
            'expires_at' => 'immutable_datetime',
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }

    /** @return HasMany<WarmapRoomMember, $this> */
    public function members(): HasMany
    {
        return $this->hasMany(WarmapRoomMember::class, 'room_id')->oldest()->orderBy('id');
    }

    public function isExpired(): bool
    {
        return $this->expires_at->isPast();
    }

    public static function lockActive(string $id, ?WarmapRoomMember $actor = null, bool $forUpdate = true): self
    {
        $query = self::query()->whereKey($id);
        $room = ($forUpdate ? $query->lockForUpdate() : $query->sharedLock())->firstOrFail();
        if ($room->isExpired()) {
            throw new RoomException('room_expired');
        }

        $room->load('members');
        if ($actor !== null && ! $room->members->contains($actor)) {
            throw new RoomException('not_a_member');
        }

        return $room;
    }
}
