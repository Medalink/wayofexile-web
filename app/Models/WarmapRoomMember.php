<?php

namespace App\Models;

use App\Enums\WarmapRoomRole;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $id
 * @property string $room_id
 * @property string $display_name
 * @property WarmapRoomRole $role
 */
final class WarmapRoomMember extends Model
{
    use HasUuids;

    /** @var list<string> */
    protected $fillable = ['token_hash', 'display_name', 'role'];

    /** @var list<string> */
    protected $hidden = ['token_hash'];

    /** @return array<string,string> */
    protected function casts(): array
    {
        return [
            'role' => WarmapRoomRole::class,
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<WarmapRoom, $this> */
    public function room(): BelongsTo
    {
        return $this->belongsTo(WarmapRoom::class, 'room_id');
    }

    public function isLeader(): bool
    {
        return $this->role === WarmapRoomRole::Leader;
    }

    /** @return array{id:string,displayName:string,role:string} */
    public function identity(): array
    {
        return ['id' => $this->id, 'displayName' => $this->display_name, 'role' => $this->role->value];
    }
}
