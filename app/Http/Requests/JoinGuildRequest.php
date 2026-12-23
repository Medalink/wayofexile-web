<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class JoinGuildRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'inviteCode' => ['required', 'string', 'max:64'],
        ];
    }
}
