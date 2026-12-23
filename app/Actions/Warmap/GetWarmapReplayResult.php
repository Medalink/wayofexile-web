<?php

namespace App\Actions\Warmap;

use App\Support\Warmap\CastleGraph;

/**
 * @phpstan-import-type League from GetWarmapResult
 * @phpstan-import-type Enriched from CastleGraph
 * @phpstan-import-type Account from CastleGraph
 *
 * @phpstan-type Frame array{sourceUpdatedAt:string,castleCount:int,counts:array<string,int>,totalCommanders:int,underAttackCount:int,bloodmoonCount:int,topAccounts:list<Account>,castles:list<Enriched>}
 */
final readonly class GetWarmapReplayResult
{
    /**
     * @param  League  $league
     * @param  list<Frame>  $frames
     * @param  list<array<string,mixed>>  $events
     */
    public function __construct(
        public array $league,
        public int $hours,
        public int $frameCount,
        public array $frames,
        public array $events,
        public ?string $eventsSince = null,
        public bool $eventsTruncated = false,
    ) {}
}
