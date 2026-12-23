<?php

namespace App\Actions\Prices;

final readonly class SyncPricesResult
{
    public function __construct(
        public int $hour,
        public int $leagues,
        public int $items,
        public int $prunedHours,
        public bool $reachedEnd,
        public bool $upToDate = false,
        public int $hoursSynced = 0,
    ) {}
}
