import { castleCell } from './cells.js';

export const names = ['Ezomyte', 'Maraketh', 'Karui'];
export const origin = { x: 0, y: 0 };

let previous;

export function buildMap(data, cells) {
    const castles = data.castles.map((c, slot) => {
        const team = names.indexOf(c.faction);
        return {
            ...c, x: c.block_x, y: c.block_y, team, slot, neighbors: new Set(),
            color: data.stats.factions[c.faction].color,
        };
    });
    const byIndex = new Map(castles.map(c => [c.index, c]));
    if (!cells && previous?.length === castles.length && castles.every(({ index, x, y, team }, i) => {
        const cell = previous[i];
        return cell.index === index && cell.x === x && cell.y === y && cell.team === team;
    })) cells = previous;
    cells ??= castles.map(c => castleCell(c, castles, byIndex));
    previous = cells;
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
