<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class HomeQueryRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return ['q' => ['nullable', 'string']];
    }
}
