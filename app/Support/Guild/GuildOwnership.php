<?php

namespace App\Support\Guild;

use App\Models\Guild;
use App\Models\GuildMember;

final class GuildOwnership
{
    public static function transferOrDelete(Guild $guild): void
    {
        $nextOwner = GuildMember::query()
            ->where('guild_id', $guild->id)
            ->orderByRaw("case role when 'officer' then 0 else 1 end")
            ->orderBy('joined_at')
            ->orderBy('id')
            ->first();

        if (! $nextOwner instanceof GuildMember) {
            $guild->delete();

            return;
        }

        $nextOwner->forceFill(['role' => GuildMember::ROLE_OWNER])->save();
        $guild->forceFill(['owner_install_id' => $nextOwner->install_id])->save();
    }
}
