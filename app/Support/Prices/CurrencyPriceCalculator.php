<?php

namespace App\Support\Prices;

use Illuminate\Support\Str;

final class CurrencyPriceCalculator
{
    public const EXALTED_ID = 'Metadata/Items/Currency/CurrencyAddModToRare';

    public const DIVINE_ID = 'Metadata/Items/Currency/CurrencyModValues';

    public const CHAOS_ID = 'Metadata/Items/Currency/CurrencyRerollRare';

    private const SUPPORT_FACTOR = 2.0;

    private const SUPPORT_SHARE = 0.5;

    private const CHEAP_SOLID_MIN_UNITS = 50.0;

    private const CHEAP_SOLID_SUPPORT_SHARE = 0.7;

    private const QUOTE_BIAS_FACTOR = 2.0;

    public static function isPrivateLeague(string $league): bool
    {
        return preg_match('/\(PL\d+\)$/', trim($league)) === 1;
    }

    /**
     * When items[DIVINE_ID]['thin'] is true, divineInExalts is the deepest available
     * estimate from a thin source rather than a reliable market rate; prices converted
     * through that divine route inherit thin: true.
     *
     * @param  list<mixed>  $markets
     * @return list<array{league: string, slug: string, divineInExalts: float, chaosInExalts: ?float, items: array<string, array{ex: float, low: float, high: float, volume: float, thin: bool}>}>
     */
    public static function computeLeagues(array $markets, int $thinMinUnits, float $thinMinExVolume): array
    {
        /** @var array<string, list<array<string, mixed>>> $byLeague */
        $byLeague = [];
        foreach ($markets as $market) {
            if (! is_array($market)) {
                continue;
            }
            $league = is_string($market['league'] ?? null) ? trim($market['league']) : '';
            if ($league === '' || self::isPrivateLeague($league)) {
                continue;
            }
            $byLeague[$league][] = $market;
        }

        $results = [];
        foreach ($byLeague as $league => $leagueMarkets) {
            $computed = self::computeLeague($league, $leagueMarkets, $thinMinUnits, $thinMinExVolume);
            if ($computed !== null) {
                $results[] = $computed;
            }
        }

        return $results;
    }

    /**
     * @param  list<array<string, mixed>>  $markets
     * @return array{league: string, slug: string, divineInExalts: float, chaosInExalts: ?float, items: array<string, array{ex: float, low: float, high: float, volume: float, thin: bool}>}|null
     */
    private static function computeLeague(string $league, array $markets, int $thinMinUnits, float $thinMinExVolume): ?array
    {
        /** @var array<string, array<string, mixed>> $pairs */
        $pairs = [];
        /** @var array<string, true> $itemIds */
        $itemIds = [];

        foreach ($markets as $market) {
            $pair = $market['market_pair'] ?? null;
            if (! is_array($pair) || count($pair) !== 2) {
                continue;
            }
            $first = is_string($pair[0] ?? null) ? $pair[0] : '';
            $second = is_string($pair[1] ?? null) ? $pair[1] : '';
            if ($first === '' || $second === '' || $first === $second) {
                continue;
            }
            $pairs[$first.'|'.$second] = $market;
            $pairs[$second.'|'.$first] = $market;
            $itemIds[$first] = true;
            $itemIds[$second] = true;
        }

        $anchors = self::resolveAnchors($pairs, $thinMinUnits, $thinMinExVolume);
        if ($anchors === null) {
            return null;
        }

        $divEntry = $anchors['divEntry'];
        $chaosEntry = $anchors['chaosEntry'];
        $items = [];

        $anchorExVolume = 0.0;
        if ($anchors['divEx'] !== null) {
            $anchorExVolume += $anchors['divEx']['vQuote'];
        }
        if ($anchors['chaosEx'] !== null) {
            $anchorExVolume += $anchors['chaosEx']['vQuote'];
        }
        $items[self::EXALTED_ID] = [
            'ex' => 1.0,
            'low' => 1.0,
            'high' => 1.0,
            'volume' => $anchorExVolume,
            'thin' => false,
        ];

        $items[self::DIVINE_ID] = self::anchorOutput($divEntry);

        if ($chaosEntry !== null) {
            $items[self::CHAOS_ID] = self::anchorOutput($chaosEntry);
        }

        $routes = [
            ['quote' => self::EXALTED_ID, 'anchor' => 1.0, 'anchorThin' => false],
        ];
        if ($chaosEntry !== null) {
            $routes[] = ['quote' => self::CHAOS_ID, 'anchor' => $chaosEntry['rate'], 'anchorThin' => $chaosEntry['thin']];
        }
        $routes[] = ['quote' => self::DIVINE_ID, 'anchor' => $divEntry['rate'], 'anchorThin' => $divEntry['thin']];

        foreach (array_keys($itemIds) as $itemId) {
            if ($itemId === self::EXALTED_ID || $itemId === self::DIVINE_ID || $itemId === self::CHAOS_ID) {
                continue;
            }
            $priced = self::combineRoutePrices($pairs, $itemId, $routes, $thinMinUnits, $thinMinExVolume);
            if ($priced !== null) {
                $items[$itemId] = $priced;
            }
        }

        $slug = Str::slug($league);
        if ($slug === '') {
            return null;
        }

        ksort($items);

        return [
            'league' => $league,
            'slug' => $slug,
            'divineInExalts' => round($divEntry['rate'], 6),
            'chaosInExalts' => $chaosEntry !== null ? round($chaosEntry['rate'], 6) : null,
            'items' => $items,
        ];
    }

    /**
     * @param  array<string, array<string, mixed>>  $pairs
     * @return array{
     *     divEx: ?array{rate: float, low: float, high: float, vItem: float, vQuote: float},
     *     chaosEx: ?array{rate: float, low: float, high: float, vItem: float, vQuote: float},
     *     divEntry: array{rate: float, low: float, high: float, vItem: float, usableEx: float, thin: bool},
     *     chaosEntry: ?array{rate: float, low: float, high: float, vItem: float, usableEx: float, thin: bool},
     * }|null
     */
    private static function resolveAnchors(array $pairs, int $thinMinUnits, float $thinMinExVolume): ?array
    {
        $divEx = self::pairStats($pairs, self::DIVINE_ID, self::EXALTED_ID);
        $chaosEx = self::pairStats($pairs, self::CHAOS_ID, self::EXALTED_ID);
        $divChaos = self::pairStats($pairs, self::DIVINE_ID, self::CHAOS_ID);

        $directDiv = null;
        if ($divEx !== null) {
            $directDiv = [
                'rate' => $divEx['rate'],
                'low' => $divEx['low'],
                'high' => $divEx['high'],
                'vItem' => $divEx['vItem'],
                'usableEx' => $divEx['vQuote'],
                'thin' => self::isThin($divEx['vItem'], $divEx['vQuote'], $thinMinUnits, $thinMinExVolume),
            ];
        }

        $indirectDiv = null;
        if ($divChaos !== null && $chaosEx !== null) {
            $divChaosExVolume = $divChaos['vQuote'] * $chaosEx['rate'];
            $indirectDiv = [
                'rate' => $divChaos['rate'] * $chaosEx['rate'],
                'low' => $divChaos['low'] * $chaosEx['rate'],
                'high' => $divChaos['high'] * $chaosEx['rate'],
                'vItem' => $divChaos['vItem'],
                'usableEx' => min($chaosEx['vQuote'], $divChaosExVolume),
                'thin' => self::isThin($divChaos['vItem'], $divChaosExVolume, $thinMinUnits, $thinMinExVolume)
                    || self::isThin($chaosEx['vItem'], $chaosEx['vQuote'], $thinMinUnits, $thinMinExVolume),
            ];
        }

        $divEntry = self::pickAnchor($directDiv, $indirectDiv);
        if ($divEntry === null) {
            return null;
        }

        $directChaos = null;
        if ($chaosEx !== null) {
            $directChaos = [
                'rate' => $chaosEx['rate'],
                'low' => $chaosEx['low'],
                'high' => $chaosEx['high'],
                'vItem' => $chaosEx['vItem'],
                'usableEx' => $chaosEx['vQuote'],
                'thin' => self::isThin($chaosEx['vItem'], $chaosEx['vQuote'], $thinMinUnits, $thinMinExVolume),
            ];
        }

        $indirectChaos = null;
        if ($divEx !== null && $divChaos !== null && $divChaos['rate'] > 0.0) {
            $rate = $divEx['rate'] / $divChaos['rate'];
            $low = $divChaos['high'] > 0.0 ? $divEx['rate'] / $divChaos['high'] : $rate;
            $high = $divChaos['low'] > 0.0 ? $divEx['rate'] / $divChaos['low'] : $rate;
            $divChaosExVolume = $divChaos['vItem'] * $divEx['rate'];
            $indirectChaos = [
                'rate' => $rate,
                'low' => min($low, $high),
                'high' => max($low, $high),
                'vItem' => $divChaos['vQuote'],
                'usableEx' => min($divEx['vQuote'], $divChaosExVolume),
                'thin' => self::isThin($divChaos['vQuote'], $divChaosExVolume, $thinMinUnits, $thinMinExVolume)
                    || self::isThin($divEx['vItem'], $divEx['vQuote'], $thinMinUnits, $thinMinExVolume),
            ];
        }

        $chaosEntry = self::pickAnchor($directChaos, $indirectChaos);

        return [
            'divEx' => $divEx,
            'chaosEx' => $chaosEx,
            'divEntry' => $divEntry,
            'chaosEntry' => $chaosEntry,
        ];
    }

    /**
     * @param  array{rate: float, low: float, high: float, vItem: float, usableEx: float, thin: bool}|null  $direct
     * @param  array{rate: float, low: float, high: float, vItem: float, usableEx: float, thin: bool}|null  $indirect
     * @return array{rate: float, low: float, high: float, vItem: float, usableEx: float, thin: bool}|null
     */
    private static function pickAnchor(?array $direct, ?array $indirect): ?array
    {
        if ($direct === null) {
            return $indirect;
        }
        if ($indirect === null) {
            return $direct;
        }
        if (! $direct['thin']) {
            return $direct;
        }
        if (! $indirect['thin']) {
            return $indirect;
        }

        return $indirect['usableEx'] > $direct['usableEx'] ? $indirect : $direct;
    }

    /**
     * @param  array{rate: float, low: float, high: float, vItem: float, usableEx: float, thin: bool}  $entry
     * @return array{ex: float, low: float, high: float, volume: float, thin: bool}
     */
    private static function anchorOutput(array $entry): array
    {
        return [
            'ex' => round($entry['rate'], 6),
            'low' => round($entry['low'], 6),
            'high' => round($entry['high'], 6),
            'volume' => $entry['vItem'],
            'thin' => $entry['thin'],
        ];
    }

    /**
     * @param  array<string, array<string, mixed>>  $pairs
     * @param  list<array{quote: string, anchor: float, anchorThin: bool}>  $routes
     * @return array{ex: float, low: float, high: float, volume: float, thin: bool}|null
     */
    private static function combineRoutePrices(array $pairs, string $itemId, array $routes, int $thinMinUnits, float $thinMinExVolume): ?array
    {
        /** @var list<array{quote: string, ex: float, volume: float, quoteExVolume: float, anchor: float, anchorThin: bool, thin: bool}> $candidates */
        $candidates = [];
        /** @var list<array{quote: string, ex: float, volume: float, quoteExVolume: float, anchor: float, anchorThin: bool, thin: bool}> $eligible */
        $eligible = [];
        $totalTradedUnits = 0.0;

        foreach ($routes as $route) {
            $stats = self::pairStats($pairs, $itemId, $route['quote']);
            if ($stats === null) {
                continue;
            }
            $ex = $stats['rate'] * $route['anchor'];
            $quoteExVolume = $stats['vQuote'] * $route['anchor'];
            $thin = $route['anchorThin'] || self::isThin($stats['vItem'], $quoteExVolume, $thinMinUnits, $thinMinExVolume);
            $candidate = [
                'quote' => $route['quote'],
                'ex' => $ex,
                'volume' => $stats['vItem'],
                'quoteExVolume' => $quoteExVolume,
                'anchor' => $route['anchor'],
                'anchorThin' => $route['anchorThin'],
                'thin' => $thin,
            ];
            $candidates[] = $candidate;
            $totalTradedUnits += $stats['vItem'];
            if (! $route['anchorThin'] && $stats['vItem'] >= $thinMinUnits) {
                $eligible[] = $candidate;
            }
        }

        if ($candidates === []) {
            return null;
        }

        if ($eligible === []) {
            usort($candidates, static fn (array $a, array $b): int => ($b['volume'] <=> $a['volume']) ?: ($b['quoteExVolume'] <=> $a['quoteExVolume']));
            $deepest = $candidates[0];
            $ex = round($deepest['ex'], 6);

            return ['ex' => $ex, 'low' => $ex, 'high' => $ex, 'volume' => $deepest['volume'], 'thin' => true];
        }

        $consensus = self::filterBiasedQuoteRoutes($eligible);
        usort($consensus, static fn (array $a, array $b): int => $a['ex'] <=> $b['ex']);
        $consensusVolume = 0.0;
        foreach ($consensus as $entry) {
            $consensusVolume += $entry['volume'];
        }

        $median = self::weightedMedianEx($consensus, $consensusVolume);
        $low = $consensus[0]['ex'];
        $high = $consensus[count($consensus) - 1]['ex'];

        $supportingUnits = 0.0;
        $minSupported = $median / self::SUPPORT_FACTOR;
        $maxSupported = $median * self::SUPPORT_FACTOR;
        foreach ($candidates as $candidate) {
            if ($candidate['ex'] >= $minSupported && $candidate['ex'] <= $maxSupported) {
                $supportingUnits += $candidate['volume'];
            }
        }

        $hasLiquidSupport = false;
        foreach ($consensus as $entry) {
            if (! $entry['thin'] && $entry['ex'] >= $minSupported && $entry['ex'] <= $maxSupported) {
                $hasLiquidSupport = true;
                break;
            }
        }
        $solidByEx = $hasLiquidSupport && $supportingUnits > $totalTradedUnits * self::SUPPORT_SHARE;
        $solidByUnits = $supportingUnits >= self::CHEAP_SOLID_MIN_UNITS
            && $supportingUnits >= $totalTradedUnits * self::CHEAP_SOLID_SUPPORT_SHARE;
        $thin = ! $solidByEx && ! $solidByUnits;

        return [
            'ex' => round($median, 6),
            'low' => round($low, 6),
            'high' => round($high, 6),
            'volume' => $consensusVolume,
            'thin' => $thin,
        ];
    }

    /**
     * Drop chaos/divine routes biased upward by whole-unit trading when an eligible
     * exalt route prices the item below one unit of that quote currency.
     *
     * @param  non-empty-list<array{quote: string, ex: float, volume: float, quoteExVolume: float, anchor: float, anchorThin: bool, thin: bool}>  $eligible
     * @return non-empty-list<array{quote: string, ex: float, volume: float, quoteExVolume: float, anchor: float, anchorThin: bool, thin: bool}>
     */
    private static function filterBiasedQuoteRoutes(array $eligible): array
    {
        $exalt = null;
        foreach ($eligible as $entry) {
            if ($entry['quote'] === self::EXALTED_ID) {
                $exalt = $entry;
                break;
            }
        }
        if ($exalt === null) {
            return $eligible;
        }

        $kept = [];
        foreach ($eligible as $entry) {
            if ($entry['quote'] === self::EXALTED_ID) {
                $kept[] = $entry;

                continue;
            }
            if ($exalt['ex'] >= $entry['anchor'] || $entry['ex'] <= $exalt['ex'] * self::QUOTE_BIAS_FACTOR) {
                $kept[] = $entry;
            }
        }

        return $kept !== [] ? $kept : $eligible;
    }

    /**
     * @param  non-empty-list<array{quote: string, ex: float, volume: float, quoteExVolume: float, anchor: float, anchorThin: bool, thin: bool}>  $sorted
     */
    private static function weightedMedianEx(array $sorted, float $totalVolume): float
    {
        $half = $totalVolume / 2.0;
        $cumulative = 0.0;
        foreach ($sorted as $index => $entry) {
            $cumulative += $entry['volume'];
            if ($cumulative > $half) {
                return $entry['ex'];
            }
            if ($cumulative === $half && isset($sorted[$index + 1])) {
                return ($entry['ex'] + $sorted[$index + 1]['ex']) / 2.0;
            }
        }

        return $sorted[count($sorted) - 1]['ex'];
    }

    /**
     * @param  array<string, array<string, mixed>>  $pairs
     * @return array{rate: float, low: float, high: float, vItem: float, vQuote: float}|null
     */
    private static function pairStats(array $pairs, string $itemId, string $quoteId): ?array
    {
        $market = $pairs[$itemId.'|'.$quoteId] ?? null;
        if (! is_array($market)) {
            return null;
        }
        $volume = $market['volume_traded'] ?? null;
        if (! is_array($volume)) {
            return null;
        }
        $vItem = self::positiveFloat($volume[$itemId] ?? null);
        $vQuote = self::positiveFloat($volume[$quoteId] ?? null);
        if ($vItem === null || $vQuote === null) {
            return null;
        }

        $rate = $vQuote / $vItem;
        $ratios = [];
        foreach (['lowest_ratio', 'highest_ratio'] as $field) {
            $map = $market[$field] ?? null;
            if (! is_array($map)) {
                continue;
            }
            $rItem = self::positiveFloat($map[$itemId] ?? null);
            $rQuote = self::positiveFloat($map[$quoteId] ?? null);
            if ($rItem !== null && $rQuote !== null) {
                $ratios[] = $rQuote / $rItem;
            }
        }

        $low = $ratios !== [] ? min($ratios) : $rate;
        $high = $ratios !== [] ? max($ratios) : $rate;

        return [
            'rate' => $rate,
            'low' => $low,
            'high' => $high,
            'vItem' => $vItem,
            'vQuote' => $vQuote,
        ];
    }

    private static function positiveFloat(mixed $value): ?float
    {
        if (! is_numeric($value)) {
            return null;
        }
        $float = (float) $value;
        if (! is_finite($float) || $float <= 0.0) {
            return null;
        }

        return $float;
    }

    private static function isThin(float $itemVolume, float $quoteExVolume, int $thinMinUnits, float $thinMinExVolume): bool
    {
        return $itemVolume < $thinMinUnits || $quoteExVolume < $thinMinExVolume;
    }
}
