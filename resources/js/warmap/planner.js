import { rarityPerCastle } from './routes.js';
import { chokePoints, defenses } from './strategy.js';
import { eligibility } from './eligibility.js';

function priority(c) {
    return 100 * (1 - c.relative_strength) - 10 * Math.log10(1 + c.commanders)
        + (c.flags.Bloodmoon ? 10 : 0);
}

export function planner(map, faction, account, anchorIndex, anchorFaction) {
    const tag = account.trim().toLowerCase();
    const mine = new Set(map.castles.filter(c => tag && c.account.toLowerCase() === tag));
    const allies = map.castles.filter(c => c.faction === faction);
    const pinned = map.byIndex.get(anchorIndex);
    const anchor = eligibility(pinned, faction, map).canPin && pinned.faction === anchorFaction ? pinned : null;
    const invalidStartReason = anchorIndex != null && !anchor
        ? `Start #${anchorIndex} ${pinned ? 'is no longer friendly' : 'is missing'}. Clear it or pin a friendly castle.` : null;
    const candidates = faction ? map.castles.filter(c => {
        const action = eligibility(c, faction, map);
        return allies.length ? action.kind === 'attack' : action.canAttack;
    }) : [];
    const nearest = allies.length ? null : Math.min(...candidates.map(c => c.distanceFromOrigin));
    const targets = allies.length ? candidates : candidates.filter(c => c.distanceFromOrigin === nearest);
    targets.sort((a, b) => priority(b) - priority(a) || a.index - b.index);
    const targetSet = new Set(targets);
    const strategy = chokePoints(map);
    const defense = defenses(allies, strategy);
    const locked = faction ? map.castles.filter(c => eligibility(c, faction, map).kind === 'locked') : [];
    const bonus = {
        count: allies.length, rarity: (allies.length * rarityPerCastle).toFixed(2),
        gain: (allies.length < map.data.meta.totalSlots ? rarityPerCastle : 0).toFixed(2),
    };

    return {
        castles: map.castles, faction, mine, allies, anchor, invalidStartReason, targets, targetSet, bonus,
        strategy, defense, locked,
    };
}
