<?php

namespace App\Actions\Install;

use App\Models\Install;
use App\Models\LinkCode;
use Illuminate\Support\Facades\DB;

final class RedeemLinkCodeAction
{
    public function handle(string $rawCode, string $accountName): RedeemLinkCodeResult
    {
        $normalized = strtoupper(trim($rawCode));
        $trimmedAccount = trim($accountName);
        $codeHash = hash('sha256', $normalized);
        $now = now()->utc();

        return DB::transaction(static function () use ($codeHash, $trimmedAccount, $now): RedeemLinkCodeResult {
            $linkCode = LinkCode::query()
                ->where('code_hash', $codeHash)
                ->lockForUpdate()
                ->first();

            if (! $linkCode instanceof LinkCode) {
                return new RedeemLinkCodeResult(
                    ok: false,
                    error: 'Link code not found. Request a new code in Way of Exile Settings.',
                    accountName: null,
                );
            }

            if ($linkCode->used_at !== null) {
                return new RedeemLinkCodeResult(
                    ok: false,
                    error: 'This link code has already been used.',
                    accountName: null,
                );
            }

            if ($linkCode->expires_at->lte($now)) {
                return new RedeemLinkCodeResult(
                    ok: false,
                    error: 'This link code has expired. Generate a fresh code in the desktop app.',
                    accountName: null,
                );
            }

            $install = Install::query()
                ->whereKey($linkCode->install_id)
                ->lockForUpdate()
                ->first();

            if (! $install instanceof Install) {
                return new RedeemLinkCodeResult(
                    ok: false,
                    error: 'Desktop install could not be found.',
                    accountName: null,
                );
            }

            $linkCode->forceFill(['used_at' => $now])->save();
            $install->forceFill([
                'account_name' => $trimmedAccount,
                'linked_at' => $now,
                'last_seen_at' => $now,
            ])->save();

            return new RedeemLinkCodeResult(
                ok: true,
                error: null,
                accountName: $trimmedAccount,
            );
        });
    }
}
