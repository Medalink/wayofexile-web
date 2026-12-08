<?php

namespace App\Support;

final class Format
{
    public static function duration(?int $seconds): string
    {
        if ($seconds === null || $seconds < 0) {
            return '--';
        }
        $hours = intdiv($seconds, 3600);
        $minutes = intdiv($seconds % 3600, 60);
        $secs = $seconds % 60;
        if ($hours > 0) {
            return sprintf('%dh %02dm %02ds', $hours, $minutes, $secs);
        }
        if ($minutes > 0) {
            return sprintf('%dm %02ds', $minutes, $secs);
        }

        return sprintf('%ds', $secs);
    }

    public static function xpRate(?int $xpPerHour): string
    {
        if ($xpPerHour === null) {
            return '--';
        }
        if ($xpPerHour >= 1_000_000) {
            return number_format($xpPerHour / 1_000_000, 2).'M/h';
        }
        if ($xpPerHour >= 1_000) {
            return number_format($xpPerHour / 1_000, 1).'k/h';
        }

        return number_format($xpPerHour).'/h';
    }

    public static function safeHttpsUrl(mixed $url): ?string
    {
        if (! is_string($url)) {
            return null;
        }
        $trimmed = trim($url);
        if (! str_starts_with(strtolower($trimmed), 'https://')) {
            return null;
        }
        $parsed = parse_url($trimmed);
        if (! is_array($parsed) || ! isset($parsed['host']) || $parsed['host'] === '') {
            return null;
        }

        return $trimmed;
    }

    /**
     * @param  list<array<string, mixed>>  $bonuses
     * @return array<string, list<array<string, mixed>>>
     */
    public static function groupBonuses(array $bonuses): array
    {
        $grouped = [];
        foreach ($bonuses as $bonus) {
            $group = is_string($bonus['group'] ?? null) && $bonus['group'] !== '' ? $bonus['group'] : 'Campaign';
            $grouped[$group][] = $bonus;
        }

        return $grouped;
    }
}
