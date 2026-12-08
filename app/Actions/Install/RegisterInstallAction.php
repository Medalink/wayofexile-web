<?php

namespace App\Actions\Install;

use App\Models\Install;
use Illuminate\Support\Facades\DB;

final class RegisterInstallAction
{
    public function handle(string $appVersion, string $platform): RegisterInstallResult
    {
        $installId = 'wox_'.bin2hex(random_bytes(12));
        $token = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $token);

        DB::transaction(static function () use ($installId, $tokenHash, $appVersion, $platform): void {
            Install::query()->create([
                'install_id' => $installId,
                'token_hash' => $tokenHash,
                'app_version' => $appVersion,
                'platform' => $platform,
                'last_seen_at' => now()->utc(),
            ]);
        });

        return new RegisterInstallResult(
            installId: $installId,
            token: $token,
        );
    }
}
