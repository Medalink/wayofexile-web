<?php

namespace App\Actions\Guild;

use App\Models\Guild;
use App\Models\GuildMember;
use App\Models\Install;
use App\Support\Guild\GuildException;
use Illuminate\Support\Facades\DB;

final class RotateGuildInviteAction
{
    /** @return array{guild: array<string, mixed>, inviteCode: string} */
    public function handle(Install $install, string $slug): array
    {
        return DB::transaction(static function () use ($install, $slug): array {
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

            $inviteCode = bin2hex(random_bytes(12));
            $guild->forceFill([
                'invite_hash' => hash('sha256', $inviteCode),
            ])->save();

            $guild->load('members.install.characters');

            return [
                'guild' => $guild->toPublicDetail(),
                'inviteCode' => $inviteCode,
            ];
        });
    }
}
