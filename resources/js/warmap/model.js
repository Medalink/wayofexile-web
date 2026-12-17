import { castleCell } from './cells.js';

export const names = ['Ezomyte', 'Maraketh', 'Karui'];
export const origin = { x: 0, y: 0 };
export const radius = (zoom, nearest = Infinity) => Math.min(21, zoom * .57 + 1.6, zoom * nearest * .39);

const fills = ['#174c75', '#82571d', '#873a32'];
const markers = ['#68bdff', '#ffca58', '#ff7966'];

export function buildMap(data, cells) {
    const castles = data.castles.map(c => {
        const team = names.indexOf(c.faction);
        return {
            ...c, x: c.block_x, y: c.block_y, team, neighbors: new Set(),
            color: data.stats.factions[c.faction].color, fill: fills[team], marker: markers[team],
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

    function hit({ x, y }, range) {
        let nearest = null;
        for (const castle of castles) {
            const distance = Math.hypot(x - castle.x, y - castle.y);
            if (distance < range) {
                nearest = castle;
                range = distance;
            }
        }
        return nearest;
    }
    return { data, castles, byIndex, cells, hit };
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
