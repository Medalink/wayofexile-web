<?php

namespace App\Support\Warmap;

final readonly class WarmapSummary
{
    /**
     * @param  array<string,int>  $counts
     * @param  array<string,int>|null  $delta
     */
    public function __construct(
        public array $counts,
        public ?array $delta,
        public int $sieges,
        public string $updatedAt,
    ) {}
}
