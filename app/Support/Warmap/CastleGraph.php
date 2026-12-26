<?php

namespace App\Support\Warmap;

use App\Enums\WarmapFaction;
use Carbon\CarbonImmutable;
use UnexpectedValueException;

/**
 * @phpstan-type Castle array{index:int,block_x:int,block_y:int,captured:string,faction:string,account:string,relative_strength:float,commanders:int,adjacent_castle_indices:list<int>,flags:array{UnderAttack:bool,Bloodmoon:bool,Templars:bool}}
 * @phpstan-type Enriched array{index:int,block_x:int,block_y:int,captured:string,faction:string,account:string,relative_strength:float,commanders:int,adjacent_castle_indices:list<int>,flags:array{UnderAttack:bool,Bloodmoon:bool,Templars:bool},frontline:bool,uncapturedNeighbors:list<int>,enemyNeighborCount:int,allyNeighborCount:int,distanceFromOrigin:float}
 * @phpstan-type FactionStats array{castles:int,commanders:int,underAttack:int,frontline:int,color:string,stronghold:string}
 * @phpstan-type Account array{account:string,castles:int,commanders:int}
 * @phpstan-type Stats array{factions:array<string,FactionStats>,totalCommanders:int,underAttackCount:int,bloodmoonCount:int,contestedEdges:int,frontlineCount:int,topAccounts:list<Account>,hotspots:list<Enriched>}
 * @phpstan-type Event array{castle_index:int,block_x:int,block_y:int,event_type:string,from_faction:?string,to_faction:string,from_account:?string,to_account:string,relative_strength:float,commanders:int,occurred_at:string}
 */
final class CastleGraph
{
    public const SLOTS = 100;

    /**
     * @param  array<mixed>  $raw
     * @return list<Castle>
     */
    public static function normalizeCastles(array $raw): array
    {
        if (! array_is_list($raw) || count($raw) > self::SLOTS) {
            throw new UnexpectedValueException('Invalid castle list.');
        }

        $castles = [];
        $seen = [];
        foreach ($raw as $row) {
            if (! is_array($row)) {
                throw new UnexpectedValueException('Invalid castle.');
            }

            $index = self::integer($row['index'] ?? null, 0, self::SLOTS - 1);
            $flags = $row['flags'] ?? null;
            if (isset($seen[$index]) || ! is_array($flags)) {
                throw new UnexpectedValueException("Invalid castle at index {$index}.");
            }
            $seen[$index] = true;

            foreach ($flags as $key => $flag) {
                if (! is_string($key) || ! is_bool($flag)) {
                    throw new UnexpectedValueException("Invalid flag at index {$index}.");
                }
            }

            if (($flags['Destroyed'] ?? false) === true) {
                continue;
            }

            $faction = $row['faction'] ?? null;
            $account = $row['account'] ?? null;
            $strength = $row['relative_strength'] ?? null;
            $neighbors = $row['adjacent_castle_indices'] ?? null;
            if (! is_string($faction) || WarmapFaction::tryFrom($faction) === null
                || ! is_string($account) || trim($account) === '' || mb_strlen($account) > 80 || str_contains($account, "\0")
                || (! is_float($strength) && ! is_int($strength)) || ! is_finite($strength) || $strength < 0 || $strength > 1
                || ! is_array($neighbors) || ! array_is_list($neighbors)) {
                throw new UnexpectedValueException("Invalid castle at index {$index}.");
            }

            $adjacent = [];
            foreach ($neighbors as $neighbor) {
                $id = self::integer($neighbor, 0, self::SLOTS - 1);
                if ($id === $index || isset($adjacent[$id])) {
                    throw new UnexpectedValueException("Invalid connection at index {$index}.");
                }
                $adjacent[$id] = $id;
            }

            $castles[$index] = [
                'index' => $index,
                'block_x' => self::integer($row['block_x'] ?? null, -32768, 32767),
                'block_y' => self::integer($row['block_y'] ?? null, -32768, 32767),
                'captured' => self::timestamp($row['captured'] ?? null)->toIso8601ZuluString(),
                'faction' => $faction,
                'account' => $account,
                'relative_strength' => (float) $strength,
                'commanders' => self::integer($row['commanders'] ?? null, 0, 2147483647),
                'adjacent_castle_indices' => array_values($adjacent),
                'flags' => [
                    'Templars' => $flags['Templars'] ?? false,
                    'UnderAttack' => $flags['UnderAttack'] ?? false,
                    'Bloodmoon' => $flags['Bloodmoon'] ?? $flags['BloodMoon'] ?? false,
                ],
            ];
        }

        return array_values($castles);
    }

    public static function timestamp(mixed $value): CarbonImmutable
    {
        if (! is_string($value) || ! CarbonImmutable::canBeCreatedFromFormat($value, 'Y-m-d\TH:i:s\Z')) {
            throw new UnexpectedValueException('Invalid castle timestamp.');
        }

        $date = CarbonImmutable::createFromFormat('Y-m-d\TH:i:s\Z', $value, 'UTC');
        if ($date === null || $date->toIso8601ZuluString() !== $value) {
            throw new UnexpectedValueException('Invalid castle timestamp.');
        }

        return $date;
    }

    private static function integer(mixed $value, int $min, int $max): int
    {
        if (! is_int($value) || $value < $min || $value > $max) {
            throw new UnexpectedValueException('Invalid castle integer.');
        }

        return $value;
    }

    /**
     * @param  list<Castle>  $castles
     * @return array{castles:list<Enriched>,stats:Stats}
     */
    public static function enrich(array $castles): array
    {
        $byIndex = array_column($castles, null, 'index');
        $factions = [];
        foreach (WarmapFaction::cases() as $faction) {
            $factions[$faction->value] = [
                'castles' => 0, 'commanders' => 0, 'underAttack' => 0, 'frontline' => 0,
                'color' => $faction->color(), 'stronghold' => $faction->archetype(),
            ];
        }

        $accounts = $contested = $enriched = [];
        $commanders = $sieges = $bloodmoons = $frontline = 0;
        foreach ($castles as $castle) {
            $name = $castle['faction'];
            $account = $castle['account'];
            $enemies = $allies = 0;
            $unknown = [];
            foreach ($castle['adjacent_castle_indices'] as $neighbor) {
                if (! isset($byIndex[$neighbor])) {
                    $unknown[] = $neighbor;

                    continue;
                }
                if ($byIndex[$neighbor]['faction'] === $name) {
                    $allies++;

                    continue;
                }
                $enemies++;
                $index = $castle['index'];
                $contested[min($index, $neighbor).':'.max($index, $neighbor)] = true;
            }

            $enriched[] = $castle + [
                'frontline' => $enemies > 0,
                'uncapturedNeighbors' => $unknown,
                'enemyNeighborCount' => $enemies,
                'allyNeighborCount' => $allies,
                'distanceFromOrigin' => hypot($castle['block_x'], $castle['block_y']),
            ];

            $attack = (int) $castle['flags']['UnderAttack'];
            $sieges += $attack;
            $commanders += $castle['commanders'];
            $bloodmoons += (int) $castle['flags']['Bloodmoon'];
            $frontline += (int) ($enemies > 0);
            $standing = $factions[$name];
            $standing['castles']++;
            $standing['commanders'] += $castle['commanders'];
            $standing['underAttack'] += $attack;
            $standing['frontline'] += (int) ($enemies > 0);
            $factions[$name] = $standing;
            $accounts[$account] ??= ['account' => $account, 'castles' => 0, 'commanders' => 0];
            $accounts[$account]['castles']++;
            $accounts[$account]['commanders'] += $castle['commanders'];
        }

        $hotspots = $enriched;
        usort($hotspots, static fn (array $a, array $b): int => $b['commanders'] <=> $a['commanders']);
        usort($accounts, static fn (array $a, array $b): int => [$b['castles'], $b['commanders']] <=> [$a['castles'], $a['commanders']]);

        return [
            'castles' => $enriched,
            'stats' => [
                'factions' => $factions,
                'totalCommanders' => $commanders,
                'underAttackCount' => $sieges,
                'bloodmoonCount' => $bloodmoons,
                'contestedEdges' => count($contested),
                'frontlineCount' => $frontline,
                'topAccounts' => array_slice($accounts, 0, 12),
                'hotspots' => array_slice($hotspots, 0, 10),
            ],
        ];
    }

    /**
     * @param  list<Castle>|null  $previousCastles
     * @param  list<Castle>  $nextCastles
     * @return list<Event>
     */
    public static function diffSnapshots(?array $previousCastles, array $nextCastles, CarbonImmutable $occurredAt, CarbonImmutable $previousAt): array
    {
        if (! $previousCastles) {
            return [];
        }

        $previous = array_column($previousCastles, null, 'index');
        $events = [];
        foreach ($nextCastles as $castle) {
            $before = $previous[$castle['index']] ?? null;
            $types = [];
            $change = match (true) {
                $before === null => 'captured',
                $before['faction'] !== $castle['faction'] => 'flipped',
                $before['account'] !== $castle['account'] => 'owner_changed',
                default => null,
            };
            if ($change !== null) {
                $types[] = $change;
            }

            if ($before !== null && $before['flags']['UnderAttack'] !== $castle['flags']['UnderAttack']) {
                $types[] = $castle['flags']['UnderAttack'] ? 'siege_started' : 'siege_ended';
            }
            if ($before !== null && ! $before['flags']['Bloodmoon'] && $castle['flags']['Bloodmoon']) {
                $types[] = 'bloodmoon_started';
            }

            foreach ($types as $type) {
                $at = $occurredAt->toIso8601ZuluString();
                if (in_array($type, ['captured', 'flipped'], true)
                    && $castle['captured'] > $previousAt->toIso8601ZuluString() && $castle['captured'] <= $at) {
                    $at = $castle['captured'];
                }
                $events[] = self::event($type, $before, $castle, $at);
            }
        }

        return $events;
    }

    /**
     * @param  list<Castle>  $castles
     * @return list<Event>
     */
    public static function recentCaptures(array $castles): array
    {
        usort($castles, static fn (array $a, array $b): int => $b['captured'] <=> $a['captured']);

        return array_map(static fn (array $castle): array => self::event('captured', null, $castle, $castle['captured']), array_slice($castles, 0, 40));
    }

    /**
     * @param  Castle|null  $before
     * @param  Castle  $castle
     * @return Event
     */
    private static function event(string $type, ?array $before, array $castle, string $at): array
    {
        return [
            'castle_index' => $castle['index'],
            'block_x' => $castle['block_x'],
            'block_y' => $castle['block_y'],
            'event_type' => $type,
            'from_faction' => $before['faction'] ?? null,
            'to_faction' => $castle['faction'],
            'from_account' => $before['account'] ?? null,
            'to_account' => $castle['account'],
            'relative_strength' => $castle['relative_strength'],
            'commanders' => $castle['commanders'],
            'occurred_at' => $at,
        ];
    }
}
