import { origin } from './model.js';
import { offsetFrom } from './finder.js';

export const maxStops = 8;
export const rarityPerCastle = .25;

export function validObjectives(indices) {
    return Array.isArray(indices) && indices.length <= maxStops && new Set(indices).size === indices.length
        && indices.every(i => Number.isInteger(i) && i >= 0 && i < 100);
}

const compare = (a, b) => a.cost - b.cost || a.hops - b.hops || a.castle.index - b.castle.index;

function search(starts, target, friendly, strategy, fromCamp) {
    const queue = new Map(), visited = new Set();
    function visit(castle, previous) {
        if (visited.has(castle)) return;
        const enemy = !friendly.has(castle);
        if (enemy && castle.flags.UnderAttack) return;
        const penalty = enemy && strategy === 'easy'
            ? 2 + 4 * castle.relative_strength + Math.log10(1 + castle.commanders) : 0;
        const edge = previous || fromCamp ? 1 : 0;
        const entry = {
            castle, previous, cost: (previous?.cost ?? 0) + edge + penalty,
            hops: (previous?.hops ?? 0) + edge,
        };
        const prior = queue.get(castle);
        if (!prior || compare(entry, prior) < 0 ||
            (compare(entry, prior) === 0 && previous?.castle.index < prior.previous?.castle.index)) queue.set(castle, entry);
    }
    for (const castle of starts) visit(castle, null);
    while (queue.size) {
        let best;
        for (const entry of queue.values()) if (!best || compare(entry, best) < 0) best = entry;
        if (best.castle === target) return best;
        visited.add(best.castle);
        queue.delete(best.castle);
        for (const next of best.castle.neighbors) visit(next, best);
    }
}

export function routePlan(map, plan, objectives, strategy, checks = {}) {
    const { anchor, allies, targets, invalidStartReason } = plan;
    const friendly = new Set(allies);
    const starts = new Set(anchor ? [anchor] : allies);
    let totalEnemyCaptures = 0, totalHops = 0;
    function leg(index) {
        const target = map.byIndex.get(index);
        const conditional = totalEnemyCaptures > 0;
        const empty = {
            index, target, conditional, launchCastle: null, fromCamp: false, points: [], path: [], hops: 0,
            straightDistanceBlocks: null, enemyCaptures: 0, cost: null, legSteps: [],
        };
        if (!target) return { ...empty, status: 'missing' };
        const expected = checks[index];
        if (expected && (expected.x !== target.x || expected.y !== target.y)) {
            return { ...empty, status: 'moved', expected };
        }
        if (target.faction === plan.faction) return { ...empty, status: 'captured' };
        if (target.flags.UnderAttack) return { ...empty, status: 'locked' };
        if (invalidStartReason) return { ...empty, status: 'unreachable' };
        if (friendly.has(target)) return { ...empty, status: 'conditional', cost: 0 };
        const fromCamp = !starts.size;
        const result = search(fromCamp ? targets : starts, target, friendly, strategy, fromCamp);
        if (!result) return { ...empty, status: 'unreachable' };
        const points = [];
        for (let node = result; node; node = node.previous) points.unshift(node.castle);
        const path = points.map(c => c.index);
        const captures = points.filter(c => !friendly.has(c));
        for (const castle of captures) {
            friendly.add(castle);
            starts.add(castle);
        }
        if (fromCamp) points.unshift(origin);
        const legSteps = points.slice(1).map((to, i) => ({ from: points[i], to, ...offsetFrom(points[i], to) }));
        totalEnemyCaptures += captures.length;
        totalHops += result.hops;
        return {
            index, target, conditional, status: conditional ? 'conditional' : 'actionable',
            launchCastle: fromCamp ? null : points[0], fromCamp, points, path, hops: result.hops,
            straightDistanceBlocks: offsetFrom(points[0], target).distanceBlocks,
            enemyCaptures: captures.length, cost: result.cost, legSteps,
        };
    }
    const legs = objectives.map(leg);
    return {
        legs, nextActionable: legs.find(item => item.status === 'actionable'), totalEnemyCaptures, totalHops,
        rarityGain: totalEnemyCaptures * rarityPerCastle, invalidStartReason,
        preparation: 'Complete all connected Mission nodes. Bring Supplies, Gold and a Siege Weapon.',
    };
}
