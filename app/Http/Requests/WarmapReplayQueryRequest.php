<?php

namespace App\Http\Requests;

use App\Enums\WarmapLeague;
use Illuminate\Foundation\Http\FormRequest;

final class WarmapReplayQueryRequest extends FormRequest
{
    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'league' => ['required', 'string', 'in:sc,hc,ssf,hcssf'],
            'hours' => ['sometimes', 'integer', 'min:1', 'max:87600', 'prohibits:window'],
            'markers' => ['sometimes', 'boolean', 'prohibits:hours'],
            'window' => ['sometimes', 'integer', 'min:0', 'max:253402300799'],
        ];
    }

    public function league(): WarmapLeague
    {
        return WarmapLeague::from($this->validated('league'));
    }

    public function hours(): int
    {
        return (int) $this->validated('hours', 24);
    }

    public function window(): ?int
    {
        $window = $this->validated('window');

        return $window === null ? null : (int) $window;
    }
}
