<?php

namespace App\Actions\Guild;

use App\Models\Guild;
use App\Models\GuildMember;
use App\Models\Install;
use App\Support\Guild\GuildException;
use Illuminate\Support\Facades\DB;

final class JoinGuildAction
{
    /** @return array{guild: array<string, mixed>, role: string, myRole: string, myMemberId: int, joined: bool} */
    public function handle(Install $install, string $inviteCode): array
    {
        $code = trim($inviteCode);
        if ($code === '') {
            throw new GuildException('invalid_invite');
        }
        $hash = hash('sha256', $code);

        return DB::transaction(static function () use ($install, $hash): array {
            $guild = Guild::query()
                ->where('invite_hash', $hash)
                ->lockForUpdate()
                ->first();

            if (! $guild instanceof Guild) {
                throw new GuildException('invalid_invite');
            }

            $existing = GuildMember::query()
                ->where('guild_id', $guild->id)
                ->where('install_id', $install->id)
                ->first();

            if ($existing instanceof GuildMember) {
                $guild->load('members.install.characters');

                return [
                    'guild' => $guild->toPublicDetail(),
                    'role' => $existing->role,
                    'myRole' => $existing->role,
                    'myMemberId' => $existing->id,
                    'joined' => false,
                ];
            }

            $count = GuildMember::query()->where('guild_id', $guild->id)->count();
            if ($count >= Guild::MAX_MEMBERS) {
                throw new GuildException('guild_full');
            }

            $member = GuildMember::query()->create([
                'guild_id' => $guild->id,
                'install_id' => $install->id,
                'role' => GuildMember::ROLE_MEMBER,
                'joined_at' => now()->utc(),
            ]);

            $guild->load('members.install.characters');

            return [
                'guild' => $guild->toPublicDetail(),
                'role' => $member->role,
                'myRole' => $member->role,
                'myMemberId' => $member->id,
                'joined' => true,
            ];
        });
    }
}
