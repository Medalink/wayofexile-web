const inactive = { actionable: false, canAttack: false, canMark: false, canPin: false, reason: null };
const friendly = { ...inactive, canPin: true };
const enemy = { ...inactive, actionable: true, canAttack: true };

export const markLabel = 'Mark of Silas candidate · Confirm in-game';

const attackable = (castle, faction) => castle.faction !== faction && !castle.flags.UnderAttack;

export function canSuggestAttack(fromCastle, toCastle) {
    return attackable(toCastle, fromCastle.faction);
}

export function eligibility(castle, faction, map) {
    if (!castle || !map.byIndex.has(castle.index)) {
        return { ...inactive, kind: 'uncaptured', label: 'Uncaptured · Route unavailable' };
    }
    if (!faction) return { ...friendly, kind: 'neutral', label: 'Pin as start' };
    if (castle.faction !== faction) {
        if (!attackable(castle, faction)) {
            return { ...inactive, kind: 'locked', label: 'Locked · Watch', reason: 'Another player holds the siege lock' };
        }
        const canMark = castle.frontline && !castle.flags.Bloodmoon;
        for (const neighbor of castle.neighbors) {
            if (neighbor.faction === faction) return { ...enemy, canMark, kind: 'attack', label: 'Plan attack' };
        }
        return { ...enemy, canMark, kind: 'approach', label: 'Plan approach' };
    }
    if (castle.flags.UnderAttack) {
        return { ...friendly, actionable: true, kind: 'defend_urgent', label: 'Defend urgently' };
    }
    if (castle.relative_strength < .25 || castle.flags.Bloodmoon || (castle.frontline && !castle.commanders) || castle.allyNeighborCount === 0) {
        return { ...friendly, actionable: true, kind: 'reinforce', label: 'Reinforce' };
    }
    return { ...friendly, kind: 'allied', label: 'Allied castle' };
}
