<?php

namespace App\Support;

final readonly class DesktopDownload
{
    public function __construct(public string $url, public ?string $version) {}

    public static function from(?DesktopRelease $release): self
    {
        if ($release === null) {
            return new self((string) config('wayofexile.download_url'), null);
        }

        return new self($release->url, $release->version);
    }

    public function label(string $action = 'Download'): string
    {
        return $this->version === null ? $action : "{$action} v{$this->version}";
    }
}
