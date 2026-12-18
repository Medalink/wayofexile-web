<?php

namespace App\Support\Warmap\Rooms;

use App\Enums\WarmapRoomOperation as Op;
use App\Enums\WarmapRoomOrderAction;
use App\Enums\WarmapRouteStrategy;
use Carbon\CarbonImmutable;
use Illuminate\Support\Str;

/**
 * @phpstan-type Objective array{index:int,x:int,y:int}
 * @phpstan-type Order array{id:string,castleIndex:int,x:int,y:int,action:string,memberId:?string,claimedUntil:?string,doneAt:?string}
 * @phpstan-type Plan array{version:1,snapshotAt:?string,start:?int,strategy:string,objectives:list<Objective>,orders:list<Order>}
 */
final class WarmapRoomPlan
{
    public const MAX_OBJECTIVES = 8;

    public const MAX_ORDERS = 24;

    private const CLAIM_MINUTES = 10;

    /** @param Plan $data */
    public function __construct(public private(set) array $data, private readonly CarbonImmutable $now)
    {
        foreach ($data['orders'] as $i => $order) {
            if ($order['claimedUntil'] !== null && $order['claimedUntil'] <= $now->toIso8601ZuluString()) {
                $this->release($i);
            }
        }
    }

    /**
     * @param  list<Objective>  $objectives
     * @return Plan
     */
    public static function initial(?string $snapshotAt, ?int $start, WarmapRouteStrategy $strategy, array $objectives): array
    {
        return [
            'version' => 1,
            'snapshotAt' => $snapshotAt,
            'start' => $start,
            'strategy' => $strategy->value,
            'objectives' => $objectives,
            'orders' => [],
        ];
    }

    public function forgetMember(string $memberId): void
    {
        foreach ($this->data['orders'] as $i => $order) {
            if ($order['memberId'] === $memberId) {
                $this->release($i);
            }
        }
    }

    /** @param array<string,mixed> $input */
    public function apply(Op $op, array $input, string $actor, bool $leader): void
    {
        if ($op->requiresLeader() && ! $leader) {
            throw new RoomException('leader_required');
        }

        match ($op) {
            Op::SetStart => $this->data['start'] = $input['start'],
            Op::SetStrategy => $this->data['strategy'] = $input['strategy'],
            Op::AddObjective => $this->addObjective($input['index'], $input['x'], $input['y']),
            Op::RemoveObjective => $this->removeObjective($input['index']),
            Op::ReorderObjectives => $this->reorder($input['indices']),
            Op::ClearObjectives => $this->data['objectives'] = [],
            Op::AddOrder => $this->addOrder($input['castleIndex'], $input['x'], $input['y'], WarmapRoomOrderAction::from($input['action'])),
            Op::RotateInvite => null,
            default => $this->editOrder($op, $input['orderId'], $input['memberId'] ?? null, $actor, $leader),
        };
    }

    private function addObjective(int $index, int $x, int $y): void
    {
        $objectives = $this->data['objectives'];
        if (count($objectives) >= self::MAX_OBJECTIVES || in_array($index, array_column($objectives, 'index'), true)) {
            throw new RoomException('invalid_objective');
        }
        $this->data['objectives'][] = compact('index', 'x', 'y');
    }

    private function removeObjective(int $index): void
    {
        $position = array_search($index, array_column($this->data['objectives'], 'index'), true);
        if ($position === false) {
            throw new RoomException('unknown_objective');
        }
        array_splice($this->data['objectives'], $position, 1);
    }

    /** @param list<int> $indices */
    private function reorder(array $indices): void
    {
        $byIndex = array_column($this->data['objectives'], null, 'index');
        if (count($indices) !== count($byIndex) || array_diff(array_keys($byIndex), $indices) !== []) {
            throw new RoomException('invalid_reorder');
        }
        $this->data['objectives'] = array_map(static fn (int $index) => $byIndex[$index], $indices);
    }

    private function addOrder(int $castleIndex, int $x, int $y, WarmapRoomOrderAction $action): void
    {
        if (count($this->data['orders']) >= self::MAX_ORDERS) {
            throw new RoomException('too_many_orders');
        }

        $this->data['orders'][] = [
            'id' => (string) Str::uuid(),
            'castleIndex' => $castleIndex,
            'x' => $x,
            'y' => $y,
            'action' => $action->value,
            'memberId' => null,
            'claimedUntil' => null,
            'doneAt' => null,
        ];
    }

    private function editOrder(Op $op, string $id, ?string $assignee, string $actor, bool $leader): void
    {
        $i = array_search($id, array_column($this->data['orders'], 'id'), true);
        if ($i === false) {
            throw new RoomException('unknown_order');
        }
        if ($op === Op::RemoveOrder) {
            array_splice($this->data['orders'], $i, 1);

            return;
        }

        $order = $this->data['orders'][$i];
        $owner = $order['memberId'];
        if ($order['doneAt'] === null && $owner === null
            && ($op === Op::RenewClaim || (! $leader && in_array($op, [Op::ReleaseClaim, Op::CompleteOrder], true)))) {
            throw new RoomException('claim_expired');
        }
        if (! $leader && $actor !== $owner) {
            if ($op !== Op::ClaimOrder) {
                throw new RoomException('own_claim_required');
            }
            if ($owner !== null) {
                throw new RoomException('already_claimed');
            }
        }
        if (($order['doneAt'] !== null) !== ($op === Op::ReopenOrder)) {
            throw new RoomException('invalid_order_state');
        }

        if ($op === Op::CompleteOrder) {
            $order['doneAt'] = $this->now->toIso8601ZuluString();
            $order['claimedUntil'] = null;
            $this->data['orders'][$i] = $order;

            return;
        }

        $memberId = match ($op) {
            Op::ClaimOrder => $actor,
            Op::RenewClaim => $owner,
            Op::AssignOrder => $assignee,
            Op::ReleaseClaim, Op::ReopenOrder => null,
            default => throw new RoomException('invalid_operation'),
        };
        if ($memberId !== null && $order['action'] === WarmapRoomOrderAction::Attack->value) {
            $this->checkAttack($i, $order['castleIndex'], $leader && $op === Op::AssignOrder);
        }
        $order['doneAt'] = null;
        $order['memberId'] = $memberId;
        $order['claimedUntil'] = $memberId === null ? null : $this->now->addMinutes(self::CLAIM_MINUTES)->toIso8601ZuluString();
        $this->data['orders'][$i] = $order;
    }

    private function checkAttack(int $position, int $castleIndex, bool $override): void
    {
        foreach ($this->data['orders'] as $i => $order) {
            if ($i === $position || $order['castleIndex'] !== $castleIndex || $order['action'] !== WarmapRoomOrderAction::Attack->value
                || $order['doneAt'] !== null || $order['claimedUntil'] === null) {
                continue;
            }
            if (! $override) {
                throw new RoomException('attack_claimed');
            }
            $this->release($i);
        }
    }

    private function release(int $i): void
    {
        $order = $this->data['orders'][$i];
        $order['memberId'] = null;
        $order['claimedUntil'] = null;
        $this->data['orders'][$i] = $order;
    }
}
