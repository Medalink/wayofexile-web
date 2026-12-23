<?php

namespace App\Actions\Install;

use App\Models\Character;
use App\Models\Guild;
use App\Models\GuildMember;
use App\Models\Install;
use App\Models\LinkCode;
use App\Models\SyncLog;
use App\Support\Guild\GuildOwnership;
use Illuminate\Support\Facades\DB;

final class DeleteInstallAction
{
    public function handle(Install $install): void
    {
        DB::transaction(static function () use ($install): void {
            $lockedInstall = Install::query()
                ->whereKey($install->id)
                ->lockForUpdate()
                ->first();

            if (! $lockedInstall instanceof Install) {
                return;
            }

            $memberships = GuildMember::query()
                ->where('install_id', $lockedInstall->id)
                ->orderBy('guild_id')
                ->get();

            foreach ($memberships as $membership) {
                $guild = Guild::query()
                    ->whereKey($membership->guild_id)
                    ->lockForUpdate()
                    ->first();

                $membership->delete();

                if (! $guild instanceof Guild || $guild->owner_install_id !== $lockedInstall->id) {
                    continue;
                }

                GuildOwnership::transferOrDelete($guild);
            }

            $ownedGuilds = Guild::query()
                ->where('owner_install_id', $lockedInstall->id)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            foreach ($ownedGuilds as $guild) {
                GuildOwnership::transferOrDelete($guild);
            }

            SyncLog::query()->where('install_id', $lockedInstall->id)->delete();
            LinkCode::query()->where('install_id', $lockedInstall->id)->delete();
            Character::query()->where('install_id', $lockedInstall->id)->delete();

            $lockedInstall->delete();
        });
    }
}
