<?php

namespace App\Support;

final class GearSnapshotSanitizer
{
    /**
     * @param  array<string, mixed>|null  $gear
     * @return array<string, mixed>|null
     */
    public static function sanitize(?array $gear): ?array
    {
        if ($gear === null) {
            return null;
        }

        $clean = [];
        foreach (['ascendancy', 'league'] as $key) {
            $value = self::nullableString($gear[$key] ?? null);
            if ($value !== null) {
                $clean[$key] = $value;
            }
        }

        $sourceUrl = Format::safeHttpsUrl($gear['sourceUrl'] ?? null);
        if ($sourceUrl !== null) {
            $clean['sourceUrl'] = $sourceUrl;
        }

        if (is_array($gear['passiveGraphIds'] ?? null)) {
            $ids = [];
            foreach ($gear['passiveGraphIds'] as $id) {
                if (is_int($id) && $id >= 0) {
                    $ids[] = $id;
                }
            }
            $clean['passiveGraphIds'] = array_values(array_unique($ids));
        }

        if (is_array($gear['passiveWeaponSets'] ?? null)) {
            $sets = [];
            foreach ($gear['passiveWeaponSets'] as $graphId => $weaponSet) {
                if (is_int($weaponSet) && $weaponSet >= 1 && $weaponSet <= 3) {
                    $sets[(string) $graphId] = $weaponSet;
                }
            }
            if ($sets !== []) {
                $clean['passiveWeaponSets'] = $sets;
            }
        }

        if (is_array($gear['equippedItems'] ?? null)) {
            $clean['equippedItems'] = self::sanitizeItems($gear['equippedItems']);
        }

        if (is_array($gear['equippedSkills'] ?? null)) {
            $clean['equippedSkills'] = self::sanitizeSkills($gear['equippedSkills']);
        }

        if (is_array($gear['pob'] ?? null)) {
            $clean['pob'] = self::sanitizePob($gear['pob']);
        }

        return $clean;
    }

    /**
     * @param  array<string, mixed>  $gear
     * @return array<string, mixed>
     */
    public static function summary(array $gear): array
    {
        $pob = is_array($gear['pob'] ?? null) ? $gear['pob'] : [];
        $fullDps = self::nullableFloat($pob['fullDps'] ?? null);
        $combinedDps = self::nullableFloat($pob['combinedDps'] ?? null);
        $useFull = $fullDps !== null && $fullDps > 0.0;
        $dps = $useFull ? $fullDps : $combinedDps;
        $dpsLabel = self::nullableString($pob['dpsMetricLabel'] ?? null) ?? match (true) {
            $useFull => 'Full DPS',
            $combinedDps !== null => 'Combined DPS',
            default => null,
        };

        $out = [
            'equippedItemCount' => is_array($gear['equippedItems'] ?? null) ? count($gear['equippedItems']) : 0,
            'equippedSkillCount' => is_array($gear['equippedSkills'] ?? null) ? count($gear['equippedSkills']) : 0,
            'passiveCount' => is_array($gear['passiveGraphIds'] ?? null) ? count($gear['passiveGraphIds']) : 0,
        ];

        $ascendancy = self::nullableString($gear['ascendancy'] ?? null);
        if ($ascendancy !== null) {
            $out['ascendancy'] = $ascendancy;
        }
        if ($dps !== null) {
            $out['dps'] = $dps;
        }
        if ($dpsLabel !== null) {
            $out['dpsLabel'] = $dpsLabel;
        }
        foreach (['totalGemDps', 'ehp', 'fireRes', 'coldRes', 'lightningRes', 'chaosRes'] as $metric) {
            $value = self::nullableFloat($pob[$metric] ?? null);
            if ($value !== null) {
                $out[$metric] = $value;
            }
        }

        return $out;
    }

    public static function compactNumber(float $value): string
    {
        if ($value >= 1_000_000.0) {
            return number_format($value / 1_000_000.0, 2).'M';
        }
        if ($value >= 10_000.0) {
            return number_format($value / 1_000.0, 1).'k';
        }

        return number_format($value, $value < 100.0 && fmod($value, 1.0) !== 0.0 ? 1 : 0);
    }

    /** @return list<string> */
    public static function stringList(mixed $value): array
    {
        if (! is_array($value)) {
            return [];
        }
        $out = [];
        foreach ($value as $entry) {
            if (is_string($entry) && trim($entry) !== '') {
                $out[] = trim($entry);
            }
        }

        return $out;
    }

    public static function nullableString(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }

    public static function nullableInt(mixed $value): ?int
    {
        return is_int($value) ? $value : null;
    }

    public static function nullableFloat(mixed $value): ?float
    {
        if (is_int($value) || is_float($value)) {
            $float = (float) $value;

            return is_finite($float) ? $float : null;
        }
        if (is_string($value) && is_numeric($value)) {
            $float = (float) $value;

            return is_finite($float) ? $float : null;
        }

        return null;
    }

    /**
     * @param  array<mixed>  $items
     * @return list<array<string, mixed>>
     */
    private static function sanitizeItems(array $items): array
    {
        $out = [];
        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }
            $slot = self::nullableString($item['slot'] ?? null);
            $rarity = self::nullableString($item['rarity'] ?? null);
            if ($slot === null || $rarity === null) {
                continue;
            }
            $row = [
                'slot' => $slot,
                'name' => self::nullableString($item['name'] ?? null) ?? '',
                'base' => self::nullableString($item['base'] ?? null) ?? '',
                'rarity' => $rarity,
                'corrupted' => ! empty($item['corrupted']),
            ];
            $row = self::copyStrings($row, $item, ['itemClass', 'artKey', 'sockets']);
            $row = self::copyInts($row, $item, ['itemLevel', 'quality']);
            foreach (['properties', 'requirements', 'enchantMods', 'implicitMods', 'explicitMods', 'mods'] as $listKey) {
                $list = self::stringList($item[$listKey] ?? null);
                if ($list !== []) {
                    $row[$listKey] = $list;
                }
            }
            $out[] = $row;
        }

        return $out;
    }

    /**
     * @param  array<mixed>  $skills
     * @return list<array<string, mixed>>
     */
    private static function sanitizeSkills(array $skills): array
    {
        $out = [];
        foreach ($skills as $skill) {
            if (! is_array($skill)) {
                continue;
            }
            $mainSkill = self::nullableString($skill['mainSkill'] ?? null);
            if ($mainSkill === null) {
                continue;
            }
            $row = self::copyInts(['mainSkill' => $mainSkill], $skill, ['level', 'quality', 'weaponSet', 'socketGroupIndex']);
            $row = self::copyStrings($row, $skill, ['artKey']);
            $supports = self::stringList($skill['supports'] ?? null);
            if ($supports !== []) {
                $row['supports'] = $supports;
            }
            if (is_array($skill['supportArtKeys'] ?? null)) {
                $keys = [];
                foreach ($skill['supportArtKeys'] as $entry) {
                    $keys[] = is_string($entry) ? trim($entry) : null;
                }
                $row['supportArtKeys'] = $keys;
            }
            $out[] = $row;
        }

        return $out;
    }

    /**
     * @param  array<mixed>  $pob
     * @return array<string, mixed>
     */
    private static function sanitizePob(array $pob): array
    {
        $clean = self::copyStrings([], $pob, ['runtimeVersion', 'activeSkillName', 'dpsMetricLabel', 'bossMode']);
        $clean = self::copyFloats($clean, $pob, [
            'combinedDps', 'fullDps', 'totalGemDps', 'ehp', 'life', 'energyShield',
            'mana', 'spirit', 'spiritUnreserved', 'armour', 'evasion', 'blockChance',
            'physMaxHit', 'fireRes', 'fireResMax', 'coldRes', 'coldResMax',
            'lightningRes', 'lightningResMax', 'chaosRes', 'chaosResMax',
            'strength', 'dexterity', 'intelligence', 'movementSpeedMod',
        ]);
        $clean = self::copyInts($clean, $pob, ['weaponSet', 'weaponSetCount']);
        if (array_key_exists('totalGemDpsIncomplete', $pob) && is_bool($pob['totalGemDpsIncomplete'])) {
            $clean['totalGemDpsIncomplete'] = $pob['totalGemDpsIncomplete'];
        }
        if (is_array($pob['skillsDps'] ?? null)) {
            $clean['skillsDps'] = self::sanitizeSkillsDps($pob['skillsDps']);
        }

        return $clean;
    }

    /**
     * @param  array<mixed>  $rows
     * @return list<array<string, mixed>>
     */
    private static function sanitizeSkillsDps(array $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            if (! is_array($row)) {
                continue;
            }
            $item = self::copyStrings([], $row, ['name', 'label', 'artKey']);
            $item = self::copyInts($item, $row, ['index', 'weaponSet', 'level', 'quality']);
            $item = self::copyFloats($item, $row, ['combinedDps', 'hitDps', 'dotDps', 'minionDps', 'averageDamage', 'speed', 'critChance', 'hitChance', 'manaCost', 'dpsSharePct']);
            foreach (['enabled', 'calculated', 'active', 'includeInFullDps'] as $key) {
                if (array_key_exists($key, $row) && is_bool($row[$key])) {
                    $item[$key] = $row[$key];
                }
            }
            $supports = self::stringList($row['supports'] ?? null);
            if ($supports !== []) {
                $item['supports'] = $supports;
            }
            $out[] = $item;
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $target
     * @param  array<mixed>  $source
     * @param  list<string>  $keys
     * @return array<string, mixed>
     */
    private static function copyStrings(array $target, array $source, array $keys): array
    {
        foreach ($keys as $key) {
            $val = self::nullableString($source[$key] ?? null);
            if ($val !== null) {
                $target[$key] = $val;
            }
        }

        return $target;
    }

    /**
     * @param  array<string, mixed>  $target
     * @param  array<mixed>  $source
     * @param  list<string>  $keys
     * @return array<string, mixed>
     */
    private static function copyInts(array $target, array $source, array $keys): array
    {
        foreach ($keys as $key) {
            if (is_int($source[$key] ?? null)) {
                $target[$key] = $source[$key];
            }
        }

        return $target;
    }

    /**
     * @param  array<string, mixed>  $target
     * @param  array<mixed>  $source
     * @param  list<string>  $keys
     * @return array<string, mixed>
     */
    private static function copyFloats(array $target, array $source, array $keys): array
    {
        foreach ($keys as $key) {
            $val = self::nullableFloat($source[$key] ?? null);
            if ($val !== null) {
                $target[$key] = $val;
            }
        }

        return $target;
    }
}
