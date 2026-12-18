<?php

namespace App\Http\Requests;

use App\Enums\WarmapFaction;
use App\Enums\WarmapLeague;
use App\Enums\WarmapRouteStrategy;
use App\Support\Warmap\Rooms\WarmapRoomPlan;
use Illuminate\Validation\Rule;

final class CreateWarmapRoomRequest extends WarmapRoomRequest
{
    /** @return array<string,mixed> */
    public function rules(): array
    {
        return [
            'displayName' => self::NAME,
            'league' => ['required', 'string', Rule::enum(WarmapLeague::class)],
            'faction' => ['required', 'string', Rule::enum(WarmapFaction::class)],
            'start' => ['nullable', 'integer:strict', 'between:0,99'],
            'strategy' => ['sometimes', 'string', Rule::enum(WarmapRouteStrategy::class)],
            'objectives' => ['sometimes', 'array', 'list', 'max:'.WarmapRoomPlan::MAX_OBJECTIVES],
            'objectives.*' => ['required', 'array:index,x,y'],
            'objectives.*.index' => [...self::INDEX, 'distinct:strict'],
            'objectives.*.x' => self::COORDINATE,
            'objectives.*.y' => self::COORDINATE,
        ];
    }
}
