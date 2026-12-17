<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Support\Warmap\CastleGraph;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\File;
use UnexpectedValueException;

final class ImportWarmapCapturesAction
{
    public function __construct(private readonly PersistWarmapSnapshotAction $persist) {}

    public function handle(string $directory): ImportWarmapCapturesResult
    {
        if (! is_dir($directory)) {
            throw new UnexpectedValueException('Choose a castle capture directory.');
        }

        $imported = $skipped = $events = 0;
        foreach (WarmapLeague::cases() as $league) {
            $captures = [];
            foreach (File::glob($directory.'/'.$league->value.'/*.json') as $path) {
                $data = json_decode(File::get($path), true, flags: JSON_THROW_ON_ERROR);
                if (! is_array($data['data'] ?? null) || ($data['league_slug'] ?? $league->value) !== $league->value) {
                    throw new UnexpectedValueException("Invalid castle capture in {$path}.");
                }

                $source = CastleGraph::timestamp($data['meta']['last_update'] ?? null);
                $fetched = isset($data['fetched_at']) ? CarbonImmutable::parse($data['fetched_at'], 'UTC')->utc() : $source;
                $captures[] = [$source, CastleGraph::normalizeCastles($data['data']), $fetched];
            }

            usort($captures, static fn (array $a, array $b): int => $a[0] <=> $b[0]);
            foreach ($captures as [$source, $castles, $fetched]) {
                $result = $this->persist->handle($league, $source, $castles, $fetched);
                $imported += (int) $result->created;
                $skipped += (int) ! $result->created;
                $events += $result->events;
            }
        }

        return new ImportWarmapCapturesResult($imported, $skipped, $events);
    }
}
