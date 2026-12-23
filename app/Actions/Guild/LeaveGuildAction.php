<?php

namespace App\Actions\Guild;

use App\Models\Guild;
use App\Models\GuildMember;
use App\Models\Install;
use App\Support\Guild\GuildException;
use Illuminate\Support\Facades\DB;

final class LeaveGuildAction
{
    public function handle(Install $install, string $slug): void
    {
        DB::transaction(static function () use ($install, $slug): void {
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

            $wasOwner = $actor->isOwner();
            $actor->delete();

            $remaining = GuildMember::query()
                ->where('guild_id', $guild->id)
                ->orderByRaw("case role when 'officer' then 0 else 1 end")
                ->orderBy('joined_at')
                ->orderBy('id')
                ->first();

            if (! $remaining instanceof GuildMember) {
                $guild->delete();

                return;
            }

            if ($wasOwner) {
                $remaining->forceFill(['role' => GuildMember::ROLE_OWNER])->save();
                $guild->forceFill(['owner_install_id' => $remaining->install_id])->save();
            }
        });
    }
}
