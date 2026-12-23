<?php

namespace App\Models;

use App\Enums\UploadGroup;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $slug
 * @property string $name
 * @property string|null $tag
 * @property string|null $description
 * @property string $invite_hash
 * @property int $owner_install_id
 * @property Carbon $created_at
 * @property Carbon $updated_at
 * @property-read Install $owner
 * @property-read Collection<int, GuildMember> $members
 */
final class Guild extends Model
{
    public const MAX_OWNED_PER_INSTALL = 5;

    public const MAX_MEMBERS = 100;

    /** @var list<string> */
    protected $fillable = [
        'slug',
        'name',
        'tag',
        'description',
        'invite_hash',
        'owner_install_id',
    ];

    /** @var list<string> */
    protected $hidden = [
        'invite_hash',
    ];

    /** @return BelongsTo<Install, $this> */
    public function owner(): BelongsTo
    {
        return $this->belongsTo(Install::class, 'owner_install_id');
    }

    /** @return HasMany<GuildMember, $this> */
    public function members(): HasMany
    {
        return $this->hasMany(GuildMember::class)
            ->orderByRaw("case role when 'owner' then 0 when 'officer' then 1 else 2 end")
            ->orderBy('joined_at')
            ->orderBy('id');
    }

    /** @return array<string, mixed> */
    public function toPublicSummary(): array
    {
        $stats = $this->rosterStats();

        return [
            'slug' => $this->slug,
            'name' => $this->name,
            'tag' => $this->tag,
            'description' => $this->description,
            'memberCount' => $stats['memberCount'],
            'characterCount' => $stats['characterCount'],
            'totalMapsCompleted' => $stats['totalMapsCompleted'],
            'topLevel' => $stats['topLevel'],
            'createdAt' => $this->created_at->toIso8601String(),
            'updatedAt' => $this->updated_at->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    public function toPublicDetail(): array
    {
        $members = [];
        $roster = [];
        foreach ($this->members as $member) {
            $characters = [];
            $sorted = $member->install->characters
                ->sortByDesc(static fn (Character $character): array => [
                    $character->level ?? 0,
                    $character->last_synced_at?->getTimestamp() ?? 0,
                ]);
            foreach ($sorted as $character) {
                $character->setRelation('install', $member->install);
                $summary = $character->toPublicSummary();
                $characters[] = $summary + [
                    'accountNameVerified' => false,
                ];
                $roster[] = $summary + [
                    'accountNameVerified' => false,
                    'memberId' => $member->id,
                    'memberRole' => $member->role,
                ];
            }
            $members[] = [
                'id' => $member->id,
                'role' => $member->role,
                'accountName' => $member->install->account_name,
                'accountNameVerified' => false,
                'joinedAt' => $member->joined_at->toIso8601String(),
                'characters' => $characters,
            ];
        }

        usort($roster, static function (array $a, array $b): int {
            $levelDiff = ((int) ($b['level'] ?? 0)) <=> ((int) ($a['level'] ?? 0));
            if ($levelDiff !== 0) {
                return $levelDiff;
            }

            return strcmp((string) ($b['lastSyncedAt'] ?? ''), (string) ($a['lastSyncedAt'] ?? ''));
        });

        return $this->toPublicSummary() + [
            'members' => $members,
            'roster' => $roster,
        ];
    }

    /** @return array{memberCount: int, characterCount: int, totalMapsCompleted: int, topLevel: ?int} */
    private function rosterStats(): array
    {
        $characterCount = 0;
        $totalMaps = 0;
        $topLevel = null;

        foreach ($this->members as $member) {
            foreach ($member->install->characters as $character) {
                $characterCount++;
                if ($character->sharesGroup(UploadGroup::Areas)) {
                    $totalMaps += $character->maps_completed ?? 0;
                }
                if ($character->level !== null && ($topLevel === null || $character->level > $topLevel)) {
                    $topLevel = $character->level;
                }
            }
        }

        return [
            'memberCount' => $this->members->count(),
            'characterCount' => $characterCount,
            'totalMapsCompleted' => $totalMaps,
            'topLevel' => $topLevel,
        ];
    }
}
