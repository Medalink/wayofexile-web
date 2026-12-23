<?php

namespace App\Actions\Guild;

use App\Models\Guild;
use App\Models\GuildMember;
use App\Models\Install;
use App\Support\Guild\GuildException;
use Illuminate\Support\Facades\DB;

final class RemoveGuildMemberAction
{
    public function handle(Install $install, string $slug, int $memberId): void
    {
        DB::transaction(static function () use ($install, $slug, $memberId): void {
            $guild = Guild::query()
                ->where('slug', trim($slug))
                ->lockForUpdate()
                ->first();

            if (! $guild instanceof Guild) {
                throw new GuildException('guild_not_found');
            }

            $actor = GuildMember::query()
                ->where('guild_id', $guild->id)
                ->where('install_id', $install->id)
                ->first();

            if (! $actor instanceof GuildMember) {
                throw new GuildException('not_a_member');
            }

            if (! $actor->isOfficerOrOwner()) {
                throw new GuildException('officer_required');
            }

            $target = GuildMember::query()
                ->where('guild_id', $guild->id)
                ->whereKey($memberId)
                ->first();

            if (! $target instanceof GuildMember) {
                throw new GuildException('member_not_found');
            }

            if ($target->id === $actor->id) {
                throw new GuildException('cannot_kick_self');
            }

            if ($target->isOwner()) {
                throw new GuildException('cannot_kick_owner');
            }

            if (! $actor->isOwner() && $target->isOfficerOrOwner()) {
                throw new GuildException('cannot_kick_officer');
            }

            $target->delete();
        });
    }
}
