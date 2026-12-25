<?php

namespace App\Support;

use UnexpectedValueException;

final readonly class DesktopRelease
{
    public const CACHE_KEY = 'desktop-release:latest';

    private const STABLE_TAG = '/^v?(\d+\.\d+\.\d+)$/D';

    private const URL_PREFIX = 'https://github.com/';

    public function __construct(public string $version, public string $url) {}

    /** @param array<mixed> $release */
    public static function fromGitHub(array $release): self
    {
        if (($release['draft'] ?? null) !== false || ($release['prerelease'] ?? null) !== false) {
            throw new UnexpectedValueException('Latest desktop release is a draft or prerelease.');
        }

        $tag = $release['tag_name'] ?? null;
        if (! is_string($tag) || preg_match(self::STABLE_TAG, $tag, $match) !== 1) {
            throw new UnexpectedValueException('Latest desktop release tag is not a stable version.');
        }

        $url = $release['html_url'] ?? null;
        if (! is_string($url) || ! str_starts_with($url, self::URL_PREFIX)) {
            throw new UnexpectedValueException('Latest desktop release URL is not on GitHub.');
        }

        return new self($match[1], $url);
    }

    public static function fromCache(mixed $cached): ?self
    {
        if (! is_array($cached) || ! is_string($cached['version'] ?? null) || ! is_string($cached['url'] ?? null)) {
            return null;
        }

        return new self($cached['version'], $cached['url']);
    }

    /** @return array{version: string, url: string} */
    public function toCache(): array
    {
        return ['version' => $this->version, 'url' => $this->url];
    }
}
