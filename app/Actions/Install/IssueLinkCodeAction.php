<?php

namespace App\Actions\Install;

use App\Models\Install;
use App\Models\LinkCode;
use Illuminate\Support\Facades\DB;

final class IssueLinkCodeAction
{
    private const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    public function handle(Install $install): IssueLinkCodeResult
    {
        $code = 'WOX-'.$this->segment(4).'-'.$this->segment(4);
        $codeHash = hash('sha256', $code);
        $ttlMinutes = max(1, (int) config('wayofexile.link_code_ttl_minutes', 15));
        $now = now()->utc();
        $expiresAt = $now->copy()->addMinutes($ttlMinutes);

        DB::transaction(static function () use ($install, $codeHash, $now, $expiresAt): void {
            LinkCode::query()
                ->where('install_id', $install->id)
                ->whereNull('used_at')
                ->update(['used_at' => $now]);

            LinkCode::query()->create([
                'install_id' => $install->id,
                'code_hash' => $codeHash,
                'expires_at' => $expiresAt,
                'created_at' => $now,
            ]);

            $install->forceFill(['last_seen_at' => $now])->save();
        });

        return new IssueLinkCodeResult(
            code: $code,
            expiresAt: $expiresAt,
        );
    }

    private function segment(int $length): string
    {
        $max = strlen(self::ALPHABET) - 1;
        $output = '';
        for ($index = 0; $index < $length; $index++) {
            $output .= self::ALPHABET[random_int(0, $max)];
        }

        return $output;
    }
}
