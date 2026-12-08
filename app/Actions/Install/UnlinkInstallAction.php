<?php

namespace App\Actions\Install;

use App\Models\Install;
use App\Models\LinkCode;
use Illuminate\Support\Facades\DB;

final class UnlinkInstallAction
{
    public function handle(Install $install): void
    {
        $now = now()->utc();

        DB::transaction(static function () use ($install, $now): void {
            LinkCode::query()
                ->where('install_id', $install->id)
                ->whereNull('used_at')
                ->update(['used_at' => $now]);

            $install->forceFill([
                'account_name' => null,
                'linked_at' => null,
                'last_seen_at' => $now,
            ])->save();
        });
    }
}
