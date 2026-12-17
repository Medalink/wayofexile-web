<?php

namespace App\Actions\Warmap;

use App\Support\Warmap\CastleGraph;

/**
 * @phpstan-import-type Enriched from CastleGraph
 * @phpstan-import-type Stats from CastleGraph
 *
 * @phpstan-type League array{slug:string,name:string,label:string,shortLabel:string}
 * @phpstan-type Momentum array{delta:array<string,int>|null,history:list<array{at:string,counts:array<string,int>}>}
 */
final readonly class GetWarmapResult
{
    /**
     * @param  League  $league
     * @param  list<League>  $leagues
     * @param  array{sourceUpdatedAt:?string,fetchedAt:?string,castleCount:int,totalSlots:int,stale:bool}  $meta
     * @param  Stats  $stats
     * @param  Momentum  $momentum24h
     * @param  list<Enriched>  $castles
     * @param  list<array<string,mixed>>  $events
     * @param  list<array{index:int,at:int}>  $recentFlips
     */
    public function __construct(
        public array $league,
        public array $leagues,
        public array $meta,
        public array $stats,
        public array $momentum24h,
        public array $castles,
        public array $events,
        public array $recentFlips,
    ) {}
}
