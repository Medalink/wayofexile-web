<?php

namespace App\Http\Requests;

use App\Models\WarmapRoomMember;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Validator;

class WarmapRoomRequest extends FormRequest
{
    protected const INDEX = ['required', 'integer:strict', 'between:0,99'];

    protected const COORDINATE = ['required', 'integer:strict', 'between:-32768,32767'];

    protected const NAME = ['required', 'string', 'min:1', 'max:24', 'not_regex:/[\p{Cc}\p{Cf}]/u'];

    /** @return array<string,mixed> */
    public function validationData(): array
    {
        $data = json_decode($this->getContent(), true);
        if (! is_array($data)) {
            return [];
        }
        if (is_string($data['displayName'] ?? null)) {
            $data['displayName'] = preg_replace('/^\p{Z}+|\p{Z}+$/u', '', $data['displayName']);
        }

        return $data;
    }

    /** @return array<string,mixed> */
    public function rules(): array
    {
        return [];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $fields = array_map(static fn (string $name) => Str::before($name, '.'), array_keys($this->rules()));
            foreach ($this->validationData() as $field => $value) {
                if (! in_array($field, $fields, true)) {
                    $validator->errors()->add('body', 'Unexpected room fields.');
                }
                if (is_string($value) && trim($value) === '') {
                    $validator->errors()->add('body', 'Room fields cannot be blank.');
                }
            }
        });
    }

    public function actor(): WarmapRoomMember
    {
        return $this->attributes->get(WarmapRoomMember::class);
    }
}
