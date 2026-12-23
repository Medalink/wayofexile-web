<?php

namespace App\Actions\Guild;

use App\Models\Guild;
use App\Models\GuildMember;
use App\Models\Install;
use App\Support\Guild\GuildException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class CreateGuildAction
{
    /** @return array{guild: array<string, mixed>, inviteCode: string, role: string, myRole: string, myMemberId: int} */
    public function handle(Install $install, string $name, ?string $tag, ?string $description): array
    {
        $cleanName = trim($name);
        $cleanTag = $tag !== null && trim($tag) !== '' ? trim($tag) : null;
        $cleanDesc = $description !== null && trim($description) !== '' ? trim($description) : null;

        try {
            return $this->create($install, $cleanName, $cleanTag, $cleanDesc);
        } catch (UniqueConstraintViolationException) {
            return $this->create($install, $cleanName, $cleanTag, $cleanDesc);
        }
    }

    /** @return array{guild: array<string, mixed>, inviteCode: string, role: string, myRole: string, myMemberId: int} */
    private function create(Install $install, string $name, ?string $tag, ?string $description): array
    {
        return DB::transaction(function () use ($install, $name, $tag, $description): array {
            $lockedInstall = Install::query()
                ->whereKey($install->id)
                ->lockForUpdate()
                ->first();

            if (! $lockedInstall instanceof Install) {
                throw new GuildException('not_a_member');
            }

            $owned = Guild::query()->where('owner_install_id', $lockedInstall->id)->count();
            if ($owned >= Guild::MAX_OWNED_PER_INSTALL) {
                throw new GuildException('guild_limit');
            }

            $inviteCode = bin2hex(random_bytes(12));
            $guild = Guild::query()->create([
                'slug' => $this->uniqueSlug($name),
                'name' => $name,
                'tag' => $tag,
                'description' => $description,
                'invite_hash' => hash('sha256', $inviteCode),
                'owner_install_id' => $lockedInstall->id,
            ]);

            $member = GuildMember::query()->create([
                'guild_id' => $guild->id,
                'install_id' => $lockedInstall->id,
                'role' => GuildMember::ROLE_OWNER,
                'joined_at' => now()->utc(),
            ]);

            $guild->load('members.install.characters');

            return [
                'guild' => $guild->toPublicDetail(),
                'inviteCode' => $inviteCode,
                'role' => $member->role,
                'myRole' => $member->role,
                'myMemberId' => $member->id,
            ];
        });
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        if ($base === '') {
            $base = 'guild';
        }
        $base = substr($base, 0, 72);

        if (! Guild::query()->where('slug', $base)->exists()) {
            return $base;
        }

        return $base.'-'.bin2hex(random_bytes(4));
    }
}
