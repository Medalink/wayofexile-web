import { origin } from './model.js';
import { eligibility } from './eligibility.js';
import { distanceFrom, offsetFrom } from './finder.js';

function priority(c) {
    return 100 * (1 - c.relative_strength) - 10 * Math.log10(1 + c.commanders)
        + (c.flags.Bloodmoon ? 10 : 0);
}

export function planner(map, faction, account, anchorIndex) {
    const tag = account.trim().toLowerCase();
    const mine = new Set(map.castles.filter(c => tag && c.account.toLowerCase() === tag));
    const allies = map.castles.filter(c => c.faction === faction);
    const pinned = map.byIndex.get(anchorIndex);
    const anchor = eligibility(pinned, faction, map).canPin ? pinned : null;
    const candidates = faction ? map.castles.filter(c => {
        const action = eligibility(c, faction, map);
        return allies.length ? action.kind === 'attack' : action.canAttack;
    }) : [];
    const nearest = allies.length ? null : Math.min(...candidates.map(c => c.distanceFromOrigin));
    const targets = allies.length ? candidates : candidates.filter(c => c.distanceFromOrigin === nearest);
    targets.sort((a, b) => priority(b) - priority(a) || a.index - b.index);
    const targetSet = new Set(targets);
    const rarityPerCastle = .25;
    const bonus = {
        count: allies.length, rarity: (allies.length * rarityPerCastle).toFixed(2),
        gain: (allies.length < map.data.meta.totalSlots ? rarityPerCastle : 0).toFixed(2),
    };

    function planAttack(index) {
        const target = map.byIndex.get(index);
        if (!eligibility(target, faction, map).canAttack) return null;
        const fromCamp = !allies.length;
        const distance = distanceFrom(target);
        const starts = anchor ? [anchor] : fromCamp ? targets : allies;
        const queue = starts.slice().sort((a, b) => distance(a) - distance(b));
        const previous = new Map(queue.map(c => [c, null]));
        for (const c of queue) {
            if (c === target) break;
            for (const next of c.neighbors) {
                if (previous.has(next) || eligibility(next, faction, map).kind === 'locked') continue;
                previous.set(next, c);
                queue.push(next);
            }
        }
        if (!previous.has(target)) return null;
        const points = [];
        for (let c = target; c; c = previous.get(c)) points.unshift(c);
        const path = points.map(c => c.index);
        if (fromCamp) points.unshift(origin);
        const offset = offsetFrom(points[0], target);
        const base = offsetFrom(origin, target);
        return {
            launchCastle: fromCamp ? null : points[0], target, points, path, hops: points.length - 1,
            dx: target.x - points[0].x, dy: target.y - points[0].y,
            compass: offset.compass, distanceBlocks: offset.distanceBlocks, offset: offset.offsetText,
            baseCompass: base.compass, baseDistanceBlocks: base.distanceBlocks, factionBonus: bonus,
        };
    }
    return { castles: map.castles, faction, mine, allies, anchor, targets, targetSet, bonus, planAttack };
}
