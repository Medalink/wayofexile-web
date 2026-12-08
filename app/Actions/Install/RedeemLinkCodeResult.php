<?php

namespace App\Actions\Install;

final readonly class RedeemLinkCodeResult
{
    public function __construct(
        public bool $ok,
        public ?string $error,
        public ?string $accountName,
    ) {}
}
