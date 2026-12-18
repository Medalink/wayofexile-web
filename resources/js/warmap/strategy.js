import { rarityPerCastle } from './routes.js';

const byGraph = new WeakMap();

function splitAt(castle) {
    const visited = new Set([castle]), splitSizes = [];
    for (const neighbor of castle.neighbors) {
        if (visited.has(neighbor) || neighbor.faction !== castle.faction) continue;
        const group = [neighbor];
        visited.add(neighbor);
        for (const member of group) {
            for (const next of member.neighbors) {
                if (visited.has(next) || next.faction !== castle.faction) continue;
                group.push(next);
                visited.add(next);
            }
        }
        splitSizes.push(group.length);
    }
    if (splitSizes.length < 2) return { isChoke: false };
    splitSizes.sort((a, b) => b - a);
    const sizes = splitSizes.join(splitSizes.length === 2 ? ' and ' : ', ');
    return { isChoke: true, splitSizes, label: `Splits ${castle.faction} into groups of ${sizes}` };
}

export function chokePoints(map) {
    if (!byGraph.has(map)) byGraph.set(map, new Map(map.castles.map(c => [c.index, splitAt(c)])));
    return byGraph.get(map);
}

export function defenses(allies, strategy) {
    return allies.map(castle => {
        const reasons = [
            castle.flags.UnderAttack && 'Under attack',
            castle.flags.Bloodmoon && 'Bloodmoon',
            castle.relative_strength < .25 && 'Weak garrison',
            castle.frontline && !castle.commanders && 'Frontline without commanders',
            castle.allyNeighborCount === 0 && 'Isolated',
            strategy.get(castle.index).isChoke && 'Choke point',
            'Reserve',
        ];
        const rank = reasons.findIndex(Boolean);
        return { castle, rank, reason: reasons[rank], rarityLoss: -rarityPerCastle };
    }).sort((a, b) => a.rank - b.rank || a.castle.relative_strength - b.castle.relative_strength
        || a.castle.commanders - b.castle.commanders || a.castle.index - b.castle.index);
}
