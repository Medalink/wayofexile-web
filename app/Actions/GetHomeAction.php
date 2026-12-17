<?php

namespace App\Actions;

use App\Actions\Character\ListCharactersAction;
use App\Actions\Warmap\GetWarmapSummaryAction;

final class GetHomeAction
{
    public function __construct(
        private readonly ListCharactersAction $characters,
        private readonly GetWarmapSummaryAction $summary,
    ) {}

    public function handle(string $search): GetHomeResult
    {
        return new GetHomeResult(
            $this->characters->handle(search: $search !== '' ? $search : null, limit: 60),
            $this->summary->handle(),
        );
    }
}
