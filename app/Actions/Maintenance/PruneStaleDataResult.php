<?php

namespace App\Actions\Maintenance;

final readonly class PruneStaleDataResult
{
    public function __construct(
        public int $syncLogsDeleted,
        public int $linkCodesDeleted,
        public int $warmapEventsDeleted,
        public int $warmapSnapshotsDeleted,
        public int $warmapRoomsDeleted,
    ) {}
}
