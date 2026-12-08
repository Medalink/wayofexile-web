<?php

namespace App\Actions\Upload;

final readonly class SyncUploadResult
{
    /** @param list<string> $refused */
    public function __construct(
        public bool $linked,
        public ?string $accountName,
        public array $refused,
        public ?string $characterSlug,
        public ?string $errorCode = null,
        public ?string $error = null,
    ) {}
}
