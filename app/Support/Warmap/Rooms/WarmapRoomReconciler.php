<?php

namespace App\Support\Warmap\Rooms;

use App\Enums\WarmapFaction;
use App\Enums\WarmapLeague;
use App\Enums\WarmapRoomOrderAction as Action;
use App\Models\WarmapRoom;
use App\Models\WarmapRoomMember;
use App\Models\WarmapSnapshot;
use App\Support\Warmap\CastleGraph;
use Carbon\CarbonImmutable;

/** @phpstan-import-type Castle from CastleGraph */
final readonly class WarmapRoomReconciler
{
    /** @var array<int,Castle> */
    private array $castles;

    public ?string $latestSnapshotAt;

    public function __construct(WarmapLeague $league, private WarmapFaction $faction)
    {
        $snapshot = WarmapSnapshot::forLeague($league)->latest('source_updated_at')->first();
        $this->castles = array_column($snapshot->castles ?? [], null, 'index');
        $this->latestSnapshotAt = $snapshot?->source_updated_at->toIso8601ZuluString();
    }

    public function validateStart(?int $index): void
    {
        if ($index !== null && ($this->castles[$index]['faction'] ?? null) !== $this->faction->value) {
            throw new RoomException('invalid_start');
        }
    }

    /** @return array<string,mixed> */
    public function state(WarmapRoom $room): array
    {
        $plan = (new WarmapRoomPlan($room->plan, CarbonImmutable::now('UTC')))->data;
        foreach ($plan['objectives'] as $i => $objective) {
            $plan['objectives'][$i] += $this->status($objective['index'], $objective['x'], $objective['y'], Action::Attack);
        }
        foreach ($plan['orders'] as $i => $order) {
            $plan['orders'][$i] += $this->status($order['castleIndex'], $order['x'], $order['y'], Action::from($order['action']));
        }

        return [
            'id' => $room->id,
            'league' => $room->league_slug->value,
            'faction' => $room->faction->value,
            'revision' => $room->revision,
            'expiresAt' => $room->expires_at->toIso8601ZuluString(),
            'latestSnapshotAt' => $this->latestSnapshotAt,
            'plan' => $plan,
            'members' => $room->members->map(static fn (WarmapRoomMember $member) => $member->identity())->values()->all(),
        ];
    }

    /** @return array{status:string,bloodmoon:bool} */
    private function status(int $index, int $x, int $y, Action $action): array
    {
        $castle = $this->castles[$index] ?? null;
        if ($castle === null) {
            return ['status' => 'missing', 'bloodmoon' => false];
        }
        if ($castle['block_x'] !== $x || $castle['block_y'] !== $y) {
            return ['status' => 'moved', 'bloodmoon' => false];
        }

        $friendly = $castle['faction'] === $this->faction->value;
        $underAttack = $castle['flags']['UnderAttack'];
        $bloodmoon = $castle['flags']['Bloodmoon'];
        $status = match (true) {
            $action === Action::Scout => 'active',
            $action === Action::Defend && ! $friendly => 'lost',
            $action === Action::Defend => $underAttack ? 'under_attack' : 'active',
            $friendly => 'captured',
            $underAttack => 'locked',
            $action === Action::Mark && $bloodmoon => 'bloodmoon',
            default => 'active',
        };

        return compact('status', 'bloodmoon');
    }
}
