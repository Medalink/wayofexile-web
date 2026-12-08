<?php

namespace App\Actions\Install;

final readonly class RegisterInstallResult
{
    public function __construct(
        public string $installId,
        public string $token,
    ) {}
}
