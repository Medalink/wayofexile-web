<?php

$refused = array_values(array_filter(
    array_map(
        static fn (string $group): string => strtolower(trim($group)),
        explode(',', (string) env('WAYOFEXILE_REFUSED_GROUPS', ''))
    ),
    static fn (string $group): bool => $group !== ''
));

$rawProxies = trim((string) env('WAYOFEXILE_TRUSTED_PROXIES', ''));
$trustedProxies = match ($rawProxies) {
    '' => null,
    '*' => '*',
    default => array_values(array_filter(
        array_map('trim', explode(',', $rawProxies)),
        static fn (string $entry): bool => $entry !== ''
    )),
};

$rawMaxSyncBytes = (int) env('WAYOFEXILE_MAX_SYNC_BYTES', 524288);
$maxSyncBytes = $rawMaxSyncBytes === 262144 ? 524288 : max(16384, $rawMaxSyncBytes);

return [
    'user_agent' => 'WayOfExile/web (contact: https://wayofexile.com)',
    'download_url' => (string) env('WAYOFEXILE_DOWNLOAD_URL', 'https://github.com/Medalink/wayofexile-app/releases/latest'),
    'link_code_ttl_minutes' => max(1, (int) env('WAYOFEXILE_LINK_CODE_TTL_MINUTES', 15)),
    'refused_groups' => $refused,
    'max_sync_bytes' => $maxSyncBytes,
    'max_characters_per_install' => max(1, (int) env('WAYOFEXILE_MAX_CHARACTERS_PER_INSTALL', 50)),
    'stats_cache_seconds' => max(0, (int) env('WAYOFEXILE_STATS_CACHE_SECONDS', 30)),
    'trusted_proxies' => $trustedProxies,
    'release' => [
        'api_url' => (string) env('WAYOFEXILE_RELEASE_API_URL', 'https://api.github.com/repos/Medalink/wayofexile-app/releases/latest'),
        'timeout_seconds' => max(2, (int) env('WAYOFEXILE_RELEASE_TIMEOUT_SECONDS', 5)),
        'auto_sync' => filter_var(env('WAYOFEXILE_RELEASE_AUTO_SYNC', true), FILTER_VALIDATE_BOOL),
    ],
    'warmap' => [
        'room_ttl_hours' => max(1, (int) env('WAYOFEXILE_WARMAP_ROOM_TTL_HOURS', 72)),
        'room_max_bytes' => max(1, (int) env('WAYOFEXILE_WARMAP_ROOM_MAX_BYTES', 8192)),
        'api_base_url' => rtrim((string) env('WAYOFEXILE_WARMAP_API_BASE_URL', 'https://web.poecdn.com/api/endgame-castles'), '/'),
        'cache_seconds' => max(0, (int) env('WAYOFEXILE_WARMAP_CACHE_SECONDS', 60)),
        'sync_timeout_seconds' => max(2, (int) env('WAYOFEXILE_WARMAP_SYNC_TIMEOUT_SECONDS', 10)),
        'auto_sync' => filter_var(env('WAYOFEXILE_WARMAP_AUTO_SYNC', true), FILTER_VALIDATE_BOOL),
    ],
    'prices' => [
        'api_base_url' => rtrim((string) env('WAYOFEXILE_PRICES_API_BASE_URL', 'https://web.poecdn.com/api/currency-exchange/poe2'), '/'),
        'timeout_seconds' => max(2, (int) env('WAYOFEXILE_PRICES_TIMEOUT_SECONDS', 20)),
        'retention_days' => max(1, (int) env('WAYOFEXILE_PRICES_RETENTION_DAYS', 7)),
        'max_hours_per_run' => max(1, (int) env('WAYOFEXILE_PRICES_MAX_HOURS_PER_RUN', 6)),
        'cache_seconds' => max(0, (int) env('WAYOFEXILE_PRICES_CACHE_SECONDS', 300)),
        'thin_min_units' => max(1, (int) env('WAYOFEXILE_PRICES_THIN_MIN_UNITS', 5)),
        'thin_min_ex_volume' => max(1, (int) env('WAYOFEXILE_PRICES_THIN_MIN_EX_VOLUME', 100)),
        'auto_sync' => filter_var(env('WAYOFEXILE_PRICES_AUTO_SYNC', true), FILTER_VALIDATE_BOOL),
    ],
    'rates' => [
        'room_create_per_hour' => max(1, (int) env('WAYOFEXILE_RATE_ROOM_CREATE_PER_HOUR', 5)),
        'room_join_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_ROOM_JOIN_PER_MINUTE', 10)),
        'room_read_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_ROOM_READ_PER_MINUTE', 20)),
        'room_read_ip_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_ROOM_READ_IP_PER_MINUTE', 60)),
        'room_mutate_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_ROOM_MUTATE_PER_MINUTE', 15)),
        'room_mutate_ip_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_ROOM_MUTATE_IP_PER_MINUTE', 45)),
        'register_per_hour' => max(1, (int) env('WAYOFEXILE_RATE_REGISTER_PER_HOUR', 20)),
        'sync_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_SYNC_PER_MINUTE', 30)),
        'link_code_per_hour' => max(1, (int) env('WAYOFEXILE_RATE_LINK_CODE_PER_HOUR', 20)),
        'link_redeem_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_LINK_REDEEM_PER_MINUTE', 10)),
        'public_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_PUBLIC_PER_MINUTE', 120)),
        'guild_create_per_hour' => max(1, (int) env('WAYOFEXILE_RATE_GUILD_CREATE_PER_HOUR', 10)),
        'guild_join_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_GUILD_JOIN_PER_MINUTE', 15)),
        'guild_mutate_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_GUILD_MUTATE_PER_MINUTE', 30)),
        'install_characters_per_minute' => max(1, (int) env('WAYOFEXILE_RATE_INSTALL_CHARACTERS_PER_MINUTE', 60)),
    ],
];
