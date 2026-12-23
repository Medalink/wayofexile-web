<?php

namespace App\Support;

/**
 * @phpstan-type GearKpi array{label: string, value: string}
 * @phpstan-type GearResist array{label: string, key: string, value: string, max: ?string, capped: bool}
 * @phpstan-type GearItem array{
 *     slot: string,
 *     name: string,
 *     base: string,
 *     itemClass: ?string,
 *     rarity: string,
 *     itemLevel: ?int,
 *     quality: ?int,
 *     sockets: ?string,
 *     corrupted: bool,
 *     properties: list<string>,
 *     requirements: list<string>,
 *     enchantMods: list<string>,
 *     implicitMods: list<string>,
 *     explicitMods: list<string>,
 *     mods: list<string>,
 * }
 * @phpstan-type GearSkill array{
 *     name: string,
 *     level: ?int,
 *     quality: ?int,
 *     weaponSet: ?int,
 *     supports: list<string>,
 *     dps: ?string,
 *     dpsLabel: string,
 *     dpsShare: ?string,
 *     speed: ?string,
 *     critChance: ?string,
 *     active: bool,
 * }
 * @phpstan-type GearView array{
 *     ascendancy: ?string,
 *     league: ?string,
 *     sourceUrl: ?string,
 *     runtimeVersion: ?string,
 *     activeSkillName: ?string,
 *     bossMode: ?string,
 *     kpis: list<GearKpi>,
 *     resists: list<GearResist>,
 *     items: list<GearItem>,
 *     skills: list<GearSkill>,
 *     passiveCount: int,
 *     weaponSetCounts: array<int, int>,
 * }
 */
final class GearSnapshotView
{
    /**
     * @param  array<string, mixed>  $gear
     * @return GearView
     */
    public static function from(array $gear): array
    {
        $pob = is_array($gear['pob'] ?? null) ? $gear['pob'] : [];
        $passives = is_array($gear['passiveGraphIds'] ?? null) ? $gear['passiveGraphIds'] : [];
        $rawSets = is_array($gear['passiveWeaponSets'] ?? null) ? $gear['passiveWeaponSets'] : [];
        $weaponSetCounts = [];
        foreach ($rawSets as $set) {
            if (! is_int($set)) {
                continue;
            }
            $weaponSetCounts[$set] = ($weaponSetCounts[$set] ?? 0) + 1;
        }
        ksort($weaponSetCounts);

        return [
            'ascendancy' => GearSnapshotSanitizer::nullableString($gear['ascendancy'] ?? null),
            'league' => GearSnapshotSanitizer::nullableString($gear['league'] ?? null),
            'sourceUrl' => Format::safeHttpsUrl($gear['sourceUrl'] ?? null),
            'runtimeVersion' => GearSnapshotSanitizer::nullableString($pob['runtimeVersion'] ?? null),
            'activeSkillName' => GearSnapshotSanitizer::nullableString($pob['activeSkillName'] ?? null),
            'bossMode' => GearSnapshotSanitizer::nullableString($pob['bossMode'] ?? null),
            'kpis' => self::buildKpis($pob),
            'resists' => self::buildResists($pob),
            'items' => self::buildItemViews(is_array($gear['equippedItems'] ?? null) ? $gear['equippedItems'] : []),
            'skills' => self::buildSkillViews(
                is_array($gear['equippedSkills'] ?? null) ? $gear['equippedSkills'] : [],
                is_array($pob['skillsDps'] ?? null) ? $pob['skillsDps'] : [],
            ),
            'passiveCount' => count($passives),
            'weaponSetCounts' => $weaponSetCounts,
        ];
    }

    /**
     * @param  array<mixed>  $pob
     * @return list<GearKpi>
     */
    private static function buildKpis(array $pob): array
    {
        $kpis = [];
        $fullDps = GearSnapshotSanitizer::nullableFloat($pob['fullDps'] ?? null);
        $combinedDps = GearSnapshotSanitizer::nullableFloat($pob['combinedDps'] ?? null);
        if ($fullDps !== null && $fullDps > 0.0) {
            $kpis[] = [
                'label' => GearSnapshotSanitizer::nullableString($pob['dpsMetricLabel'] ?? null) ?? 'Full DPS',
                'value' => GearSnapshotSanitizer::compactNumber($fullDps),
            ];
        }
        if (($fullDps === null || $fullDps <= 0.0) && $combinedDps !== null) {
            $kpis[] = [
                'label' => GearSnapshotSanitizer::nullableString($pob['dpsMetricLabel'] ?? null) ?? 'Combined DPS',
                'value' => GearSnapshotSanitizer::compactNumber($combinedDps),
            ];
        }
        $map = [
            'totalGemDps' => 'Total gem DPS',
            'ehp' => 'Effective HP',
            'life' => 'Life',
            'energyShield' => 'Energy shield',
            'mana' => 'Mana',
            'spirit' => 'Spirit',
            'armour' => 'Armour',
            'evasion' => 'Evasion',
            'physMaxHit' => 'Phys max hit',
        ];
        foreach ($map as $key => $label) {
            $val = GearSnapshotSanitizer::nullableFloat($pob[$key] ?? null);
            if ($val !== null) {
                $kpis[] = ['label' => $label, 'value' => GearSnapshotSanitizer::compactNumber($val)];
            }
        }
        $block = GearSnapshotSanitizer::nullableFloat($pob['blockChance'] ?? null);
        if ($block !== null) {
            $kpis[] = ['label' => 'Block chance', 'value' => number_format($block, fmod($block, 1.0) !== 0.0 ? 1 : 0).'%'];
        }
        $move = GearSnapshotSanitizer::nullableFloat($pob['movementSpeedMod'] ?? null);
        if ($move !== null) {
            $kpis[] = ['label' => 'Move speed', 'value' => number_format(round($move * 100.0), 0).'%'];
        }
        $str = GearSnapshotSanitizer::nullableFloat($pob['strength'] ?? null);
        $dex = GearSnapshotSanitizer::nullableFloat($pob['dexterity'] ?? null);
        $int = GearSnapshotSanitizer::nullableFloat($pob['intelligence'] ?? null);
        if ($str !== null || $dex !== null || $int !== null) {
            $kpis[] = [
                'label' => 'STR / DEX / INT',
                'value' => ((int) round($str ?? 0)).' / '.((int) round($dex ?? 0)).' / '.((int) round($int ?? 0)),
            ];
        }

        return $kpis;
    }

    /**
     * @param  array<mixed>  $pob
     * @return list<GearResist>
     */
    private static function buildResists(array $pob): array
    {
        $defs = [
            ['key' => 'fire', 'label' => 'Fire', 'val' => 'fireRes', 'max' => 'fireResMax'],
            ['key' => 'cold', 'label' => 'Cold', 'val' => 'coldRes', 'max' => 'coldResMax'],
            ['key' => 'lightning', 'label' => 'Lightning', 'val' => 'lightningRes', 'max' => 'lightningResMax'],
            ['key' => 'chaos', 'label' => 'Chaos', 'val' => 'chaosRes', 'max' => 'chaosResMax'],
        ];
        $out = [];
        foreach ($defs as $def) {
            $val = GearSnapshotSanitizer::nullableFloat($pob[$def['val']] ?? null);
            if ($val === null) {
                continue;
            }
            $max = GearSnapshotSanitizer::nullableFloat($pob[$def['max']] ?? null);
            $out[] = [
                'label' => $def['label'],
                'key' => $def['key'],
                'value' => (int) round($val).'%',
                'max' => $max !== null ? (int) round($max).'%' : null,
                'capped' => $max !== null && $val >= $max,
            ];
        }

        return $out;
    }

    /**
     * @param  array<mixed>  $items
     * @return list<GearItem>
     */
    private static function buildItemViews(array $items): array
    {
        $out = [];
        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }
            $out[] = [
                'slot' => (string) ($item['slot'] ?? ''),
                'name' => (string) ($item['name'] ?? ''),
                'base' => (string) ($item['base'] ?? ''),
                'itemClass' => GearSnapshotSanitizer::nullableString($item['itemClass'] ?? null),
                'rarity' => (string) ($item['rarity'] ?? 'Normal'),
                'itemLevel' => GearSnapshotSanitizer::nullableInt($item['itemLevel'] ?? null),
                'quality' => GearSnapshotSanitizer::nullableInt($item['quality'] ?? null),
                'sockets' => GearSnapshotSanitizer::nullableString($item['sockets'] ?? null),
                'corrupted' => ! empty($item['corrupted']),
                'properties' => GearSnapshotSanitizer::stringList($item['properties'] ?? null),
                'requirements' => GearSnapshotSanitizer::stringList($item['requirements'] ?? null),
                'enchantMods' => GearSnapshotSanitizer::stringList($item['enchantMods'] ?? null),
                'implicitMods' => GearSnapshotSanitizer::stringList($item['implicitMods'] ?? null),
                'explicitMods' => GearSnapshotSanitizer::stringList($item['explicitMods'] ?? null),
                'mods' => GearSnapshotSanitizer::stringList($item['mods'] ?? null),
            ];
        }

        return $out;
    }

    /**
     * @param  array<mixed>  $skills
     * @param  array<mixed>  $skillsDps
     * @return list<GearSkill>
     */
    private static function buildSkillViews(array $skills, array $skillsDps): array
    {
        $validSkills = [];
        foreach ($skills as $skill) {
            if (is_array($skill)) {
                $validSkills[] = $skill;
            }
        }
        $validRows = [];
        foreach ($skillsDps as $row) {
            if (is_array($row)) {
                $validRows[] = $row;
            }
        }
        $matchedDps = self::matchSkillDpsRows($validSkills, $validRows);

        $out = [];
        foreach ($validSkills as $skillIdx => $skill) {
            $name = (string) ($skill['mainSkill'] ?? '');
            $stats = $matchedDps[$skillIdx] ?? [];
            $dps = GearSnapshotSanitizer::nullableFloat($stats['combinedDps'] ?? null);
            $label = 'Combined DPS';
            $minion = GearSnapshotSanitizer::nullableFloat($stats['minionDps'] ?? null);
            if (($dps === null || $dps <= 0.0) && $minion !== null && $minion > 0.0) {
                $dps = $minion;
                $label = 'Minion DPS';
            }
            $dot = GearSnapshotSanitizer::nullableFloat($stats['dotDps'] ?? null);
            if (($dps === null || $dps <= 0.0) && $dot !== null && $dot > 0.0) {
                $dps = $dot;
                $label = 'DoT DPS';
            }
            $share = GearSnapshotSanitizer::nullableFloat($stats['dpsSharePct'] ?? null);
            $speed = GearSnapshotSanitizer::nullableFloat($stats['speed'] ?? null);
            $crit = GearSnapshotSanitizer::nullableFloat($stats['critChance'] ?? null);
            $out[] = [
                'name' => $name,
                'level' => GearSnapshotSanitizer::nullableInt($skill['level'] ?? null),
                'quality' => GearSnapshotSanitizer::nullableInt($skill['quality'] ?? null),
                'weaponSet' => GearSnapshotSanitizer::nullableInt($skill['weaponSet'] ?? null),
                'supports' => GearSnapshotSanitizer::stringList($skill['supports'] ?? null),
                'dps' => $dps !== null && $dps > 0.0 ? GearSnapshotSanitizer::compactNumber($dps) : null,
                'dpsLabel' => $label,
                'dpsShare' => $share !== null && $share > 0.0 ? number_format($share, 1).'%' : null,
                'speed' => $speed !== null && $speed > 0.0 ? number_format($speed, 2).'/s' : null,
                'critChance' => $crit !== null && $crit > 0.0 ? number_format($crit, 1).'%' : null,
                'active' => ! empty($stats['active']),
            ];
        }

        return $out;
    }

    /**
     * @param  list<array<mixed>>  $skills
     * @param  list<array<mixed>>  $rows
     * @return array<int, array<mixed>>
     */
    private static function matchSkillDpsRows(array $skills, array $rows): array
    {
        $matched = [];
        $usedRows = [];

        foreach ($skills as $skillIdx => $skill) {
            $socketGroupIndex = GearSnapshotSanitizer::nullableInt($skill['socketGroupIndex'] ?? null);
            $skillName = strtolower(trim((string) ($skill['mainSkill'] ?? '')));
            if ($socketGroupIndex === null || $skillName === '') {
                continue;
            }
            foreach ($rows as $rowIdx => $row) {
                if (isset($usedRows[$rowIdx])) {
                    continue;
                }
                if (GearSnapshotSanitizer::nullableInt($row['index'] ?? null) !== $socketGroupIndex) {
                    continue;
                }
                if (! in_array($skillName, self::skillRowNames($row), strict: true)) {
                    continue;
                }
                $matched[$skillIdx] = $row;
                $usedRows[$rowIdx] = true;
                break;
            }
        }

        foreach ($skills as $skillIdx => $skill) {
            if (isset($matched[$skillIdx])) {
                continue;
            }
            $skillName = strtolower(trim((string) ($skill['mainSkill'] ?? '')));
            if ($skillName === '') {
                continue;
            }
            foreach ($rows as $rowIdx => $row) {
                if (isset($usedRows[$rowIdx])) {
                    continue;
                }
                if (! in_array($skillName, self::skillRowNames($row), strict: true)) {
                    continue;
                }
                $matched[$skillIdx] = $row;
                $usedRows[$rowIdx] = true;
                break;
            }
        }

        return $matched;
    }

    /**
     * @param  array<mixed>  $row
     * @return list<string>
     */
    private static function skillRowNames(array $row): array
    {
        $names = [];
        foreach (['name', 'label'] as $key) {
            $raw = GearSnapshotSanitizer::nullableString($row[$key] ?? null);
            if ($raw === null) {
                continue;
            }
            $lower = strtolower($raw);
            if (! in_array($lower, $names, strict: true)) {
                $names[] = $lower;
            }
        }

        return $names;
    }
}
