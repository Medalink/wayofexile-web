<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class RedeemLinkCodeRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'code' => ['required', 'string', 'regex:/^[A-Za-z0-9-]{6,24}$/'],
            'account_name' => ['required', 'string', 'min:2', 'max:48', 'regex:/^[A-Za-z0-9_# .-]+$/'],
        ];
    }
}
