<?php

namespace App\Actions\Warmap;

final readonly class WarmapWindow
{
    /**
     * @param  list<array{at:int,changes:list<array<string,mixed>>,removed:list<int>}>  $frames
     * @param  list<array<string,mixed>>  $events
     * @param  list<int>|null  $flips
     * @param  list<array{index:int,at:int}>  $recentFlips
     */
    public function __construct(
        public ?int $first,
        public ?int $last,
        public array $frames,
        public array $events,
        public ?array $flips = null,
        public array $recentFlips = [],
        public ?int $flipCount = null,
    ) {}
}
