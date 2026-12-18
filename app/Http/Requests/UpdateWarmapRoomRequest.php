<?php

namespace App\Http\Requests;

use App\Enums\WarmapRoomOperation as Op;
use App\Enums\WarmapRoomOrderAction;
use App\Enums\WarmapRouteStrategy;
use App\Support\Warmap\Rooms\WarmapRoomPlan;
use Illuminate\Validation\Rule;

final class UpdateWarmapRoomRequest extends WarmapRoomRequest
{
    /** @return array<string,mixed> */
    public function rules(): array
    {
        $op = $this->validationData()['op'] ?? null;
        $order = ['orderId' => ['required', 'string', 'uuid']];
        $coordinates = ['x' => self::COORDINATE, 'y' => self::COORDINATE];

        return [
            'revision' => ['required', 'integer:strict', 'min:1'],
            'op' => ['required', 'string', Rule::enum(Op::class)],
        ] + match (is_string($op) ? Op::tryFrom($op) : null) {
            Op::SetStart => ['start' => ['present', 'nullable', 'integer:strict', 'between:0,99']],
            Op::SetStrategy => ['strategy' => ['required', 'string', Rule::enum(WarmapRouteStrategy::class)]],
            Op::AddObjective => ['index' => self::INDEX] + $coordinates,
            Op::RemoveObjective => ['index' => self::INDEX],
            Op::ReorderObjectives => [
                'indices' => ['present', 'array', 'list', 'max:'.WarmapRoomPlan::MAX_OBJECTIVES],
                'indices.*' => [...self::INDEX, 'distinct:strict'],
            ],
            Op::AddOrder => [
                'castleIndex' => self::INDEX,
                'action' => ['required', 'string', Rule::enum(WarmapRoomOrderAction::class)],
            ] + $coordinates,
            Op::AssignOrder => $order + ['memberId' => ['present', 'nullable', 'string', 'uuid']],
            Op::RemoveOrder, Op::ClaimOrder, Op::ReleaseClaim, Op::RenewClaim, Op::CompleteOrder, Op::ReopenOrder => $order,
            Op::RotateInvite, Op::ClearObjectives, null => [],
        };
    }
}
