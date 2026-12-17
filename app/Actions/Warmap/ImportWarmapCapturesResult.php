<?php

namespace App\Actions\Warmap;

final readonly class ImportWarmapCapturesResult
{
    public function __construct(public int $imported, public int $skipped, public int $events) {}
}
