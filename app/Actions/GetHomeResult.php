<?php

namespace App\Actions;

use App\Actions\Character\ListCharactersResult;
use App\Support\Warmap\WarmapSummary;

final readonly class GetHomeResult
{
    public function __construct(
        public ListCharactersResult $characters,
        public ?WarmapSummary $warmapSummary,
    ) {}
}
