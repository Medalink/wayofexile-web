<?php

namespace App\Actions\Warmap;

use App\Enums\WarmapLeague;
use App\Models\WarmapSnapshot;
use App\Support\Warmap\WarmapSummary;
use Illuminate\Support\Facades\Cache;

final class GetWarmapSummaryAction
{
    public function handle(): ?WarmapSummary
    {
        $ttl = (int) config('wayofexile.warmap.cache_seconds');
        $cached = $ttl > 0 ? Cache::get('warmap:summary') : null;
        if (is_array($cached)) {
            return new WarmapSummary(...$cached);
        }

        $snapshot = WarmapSnapshot::forLeague(WarmapLeague::Sc)->latest('source_updated_at')
            ->first(['league_slug', 'source_updated_at', 'ezomyte_count', 'maraketh_count', 'karui_count', 'under_attack_count']);
        if ($snapshot === null) {
            return null;
        }

        $summary = new WarmapSummary(
            $snapshot->counts(),
            $snapshot->delta24h(),
            $snapshot->under_attack_count,
            $snapshot->source_updated_at->toIso8601ZuluString(),
        );

        if ($ttl > 0) {
            Cache::put('warmap:summary', get_object_vars($summary), $ttl);
        }

        return $summary;
    }
}
