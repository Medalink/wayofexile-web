<?php

namespace App\Actions\Warmap;

final readonly class WarmapWindow
{
    /**
     * @param  list<int>  $flips
     * @param  list<array{at:int,changes:list<array<string,mixed>>,removed:list<int>}>  $frames
     * @param  list<array<string,mixed>>  $events
     */
    public function __construct(
        public ?int $first,
        public ?int $last,
        public array $flips,
        public array $frames,
        public array $events,
    ) {}
}
