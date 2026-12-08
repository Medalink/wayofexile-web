<?php

namespace App\Actions\Install;

use Illuminate\Support\Carbon;

final readonly class IssueLinkCodeResult
{
    public function __construct(
        public string $code,
        public Carbon $expiresAt,
    ) {}
}
