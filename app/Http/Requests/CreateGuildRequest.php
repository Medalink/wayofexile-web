<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class CreateGuildRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'min:2', 'max:64'],
            'tag' => ['nullable', 'string', 'min:1', 'max:12'],
            'description' => ['nullable', 'string', 'max:280'],
        ];
    }
}
