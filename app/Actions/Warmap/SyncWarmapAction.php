<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Support\Warmap\CastleGraph;
use Illuminate\Support\Facades\Http;
use UnexpectedValueException;

final class SyncWarmapAction
{
    public function __construct(private readonly PersistWarmapSnapshotAction $persist) {}

    public function handle(WarmapLeague $league): SyncWarmapResult
    {
        $url = config('wayofexile.warmap.api_base_url').'/'.rawurlencode($league->apiName());
        $data = Http::timeout(config('wayofexile.warmap.sync_timeout_seconds'))
            ->acceptJson()->get($url)->throw()->json();
        if (! is_array($data['data'] ?? null)) {
            throw new UnexpectedValueException('Castle data is missing.');
        }

        $source = CastleGraph::timestamp($data['meta']['last_update'] ?? null);
        $castles = CastleGraph::normalizeCastles($data['data']);

        return $this->persist->handle($league, $source, $castles);
    }
}
