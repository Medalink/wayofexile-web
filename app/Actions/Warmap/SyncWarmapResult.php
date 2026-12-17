<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;

final readonly class SyncWarmapResult
{
    public function __construct(
        public WarmapLeague $league,
        public int $castles,
        public int $events,
        public bool $created,
    ) {}
}
