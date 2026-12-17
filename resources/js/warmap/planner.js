import { origin } from './model.js';

const bearings = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');

function compass(x, y) {
    if (!x && !y) return 'Here';
    return bearings[(Math.round(Math.atan2(x, y) * 8 / Math.PI) + 16) % 16];
}

function blocks(n, direction) {
    return n && `${Math.abs(n)} block${Math.abs(n) === 1 ? '' : 's'} ${direction}`;
}

function priority(c) {
    return 100 * (1 - c.relative_strength) - 10 * Math.log10(1 + c.commanders)
        + (c.flags.UnderAttack ? 15 : 0) + (c.flags.Bloodmoon ? 10 : 0);
}

export function planner(map, faction, account, anchorIndex) {
    const tag = account.trim().toLowerCase();
    const mine = new Set(map.castles.filter(c => tag && c.account.toLowerCase().includes(tag)));
    const allies = map.castles.filter(c => c.faction === faction);
    const anchor = map.byIndex.get(anchorIndex);
    const nearest = Math.min(...map.castles.map(c => c.distanceFromOrigin));
    const atCamp = map.castles.filter(c => c.distanceFromOrigin === nearest);
    const fronts = new Set(allies.flatMap(c => [...c.neighbors].filter(n => n.faction !== faction)));
    const targets = faction ? (allies.length ? [...fronts] : atCamp) : [];
    targets.sort((a, b) => priority(b) - priority(a) || a.index - b.index);
    const targetSet = new Set(targets);
    const balance = map.atlas.castleBalance;
    const current = balance[allies.length].rarityBonusBps;
    const bonus = {
        count: allies.length, rarity: (current / 100).toFixed(2),
        gain: (((balance[allies.length + 1]?.rarityBonusBps ?? current) - current) / 100).toFixed(2),
    };

    function planAttack(index) {
        const target = map.byIndex.get(index);
        if (!target || !faction || target.faction === faction || anchor === target) return null;
        const fromCamp = !anchor && !allies.length;
        const distance = c => Math.hypot(target.x - c.x, target.y - c.y);
        const starts = anchor ? [anchor] : fromCamp ? atCamp : allies;
        const queue = starts.slice().sort((a, b) => distance(a) - distance(b));
        const previous = new Map(queue.map(c => [c, null]));
        for (const c of queue) {
            if (c === target) break;
            for (const next of c.neighbors) {
                if (previous.has(next)) continue;
                previous.set(next, c);
                queue.push(next);
            }
        }
        if (!previous.has(target)) return null;
        const points = [];
        for (let c = target; c; c = previous.get(c)) points.unshift(c);
        const path = points.map(c => c.index);
        if (fromCamp) points.unshift(origin);
        const dx = target.x - points[0].x;
        const dy = target.y - points[0].y;
        return {
            launchCastle: fromCamp ? null : points[0], target, points, path, hops: points.length - 1,
            dx, dy, compass: compass(dx, dy), distanceBlocks: distance(points[0]),
            offset: [blocks(dx, dx > 0 ? 'east' : 'west'), blocks(dy, dy > 0 ? 'north' : 'south')].filter(Boolean).join(', '),
            baseCompass: compass(target.x, target.y), baseDistanceBlocks: target.distanceFromOrigin, factionBonus: bonus,
        };
    }
    return { mine, allies, anchor, targets, targetSet, bonus, planAttack };
}
