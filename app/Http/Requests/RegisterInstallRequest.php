<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class RegisterInstallRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'appVersion' => ['required', 'string', 'max:32'],
            'platform' => ['required', 'string', 'max:32'],
        ];
    }
}
