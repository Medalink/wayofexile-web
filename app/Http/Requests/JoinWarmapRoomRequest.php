<?php

namespace App\Http\Requests;

final class JoinWarmapRoomRequest extends WarmapRoomRequest
{
    /** @return array<string,mixed> */
    public function rules(): array
    {
        return [
            'displayName' => self::NAME,
            'inviteToken' => ['required', 'string', 'max:128'],
        ];
    }
}
