import { castleCell } from './cells.js';

export const names = ['Ezomyte', 'Maraketh', 'Karui'];
export const origin = { x: 0, y: 0 };
const fills = ['#204766', '#836739', '#455e22'];

export function buildMap(data, cells) {
    const castles = data.castles.map(c => {
        const team = names.indexOf(c.faction);
        return {
            ...c, x: c.block_x, y: c.block_y, team, neighbors: new Set(),
            color: data.stats.factions[c.faction].color, fill: fills[team],
        };
    });
    cells ??= castles.map(c => castleCell(c, castles));
    const byIndex = new Map(castles.map(c => [c.index, c]));
    for (const a of castles) {
        for (const index of a.adjacent_castle_indices) {
            const b = byIndex.get(index);
            if (!b) continue;
            a.neighbors.add(b);
            b.neighbors.add(a);
        }
    }

    return { data, castles, byIndex, cells };
}

export function matches(c, query, filters) {
    const factions = names.filter(name => filters.has(name));
    if (factions.length && !filters.has(c.faction)) return false;
    if (filters.has('siege') && !c.flags.UnderAttack) return false;
    if (filters.has('front') && !c.frontline) return false;
    if (filters.has('weak') && c.relative_strength >= 0.25) return false;
    const text = query.trim().toLowerCase();
    if (text.startsWith('#')) return text === '#' + c.index;
    if (text.includes(',')) return text.replaceAll(' ', '') === `${c.x},${c.y}`;
    return c.account.toLowerCase().includes(text);
}
