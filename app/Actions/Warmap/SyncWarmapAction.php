<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Support\Warmap\CastleGraph;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;
use UnexpectedValueException;

final class SyncWarmapAction
{
    public function __construct(private readonly PersistWarmapSnapshotAction $persist) {}

    public function handle(WarmapLeague $league): SyncWarmapResult
    {
        $url = config('wayofexile.warmap.api_base_url').'/'.rawurlencode($league->apiName());
        $data = Http::timeout(config('wayofexile.warmap.sync_timeout_seconds'))
            ->withUserAgent((string) config('wayofexile.user_agent'))
            ->retry(2, 1000, static function (?Throwable $exception) use ($league): bool {
                if (! $exception instanceof ConnectionException) {
                    return false;
                }
                Log::warning("Retrying {$league->value} castle sync: {$exception->getMessage()}");

                return true;
            })
            ->acceptJson()->get($url)->throw()->json();
        if (! is_array($data['data'] ?? null)) {
            throw new UnexpectedValueException('Castle data is missing.');
        }

        $source = CastleGraph::timestamp($data['meta']['last_update'] ?? null);
        $castles = CastleGraph::normalizeCastles($data['data']);

        return $this->persist->handle($league, $source, $castles);
    }
}
