<?php

namespace App\Actions\Guild;

use App\Models\GuildMember;
use App\Models\Install;

final class ListMyGuildsAction
{
    /** @return list<array<string, mixed>> */
    public function handle(Install $install): array
    {
        $memberships = GuildMember::query()
            ->where('install_id', $install->id)
            ->with('guild.members.install.characters')
            ->orderBy('joined_at')
            ->orderBy('id')
            ->get();

        $out = [];
        foreach ($memberships as $membership) {
            $out[] = $membership->guild->toPublicDetail() + [
                'role' => $membership->role,
                'myRole' => $membership->role,
                'myMemberId' => $membership->id,
            ];
        }

        return $out;
    }
}
