<?php

namespace App\Http\Requests;

use App\Enums\WarmapLeague;
use Illuminate\Foundation\Http\FormRequest;

final class WarmapQueryRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return ['league' => ['nullable', 'string', 'in:sc,hc,ssf,hcssf']];
    }

    public function league(): WarmapLeague
    {
        return WarmapLeague::fromInput($this->validated('league'));
    }
}
