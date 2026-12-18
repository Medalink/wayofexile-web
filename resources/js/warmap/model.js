import { castleCell } from './cells.js';

export const names = ['Ezomyte', 'Maraketh', 'Karui'];
export const origin = { x: 0, y: 0 };

function readPreferences() {
    try { return JSON.parse(localStorage.getItem('warmap-prefs')) ?? {}; } catch {}
}

export function preferences() {
    const saved = readPreferences();
    let anchors = saved?.anchors ?? {};
    return {
        faction: names.includes(saved?.faction) ? saved.faction : '',
        account: typeof saved?.account === 'string' && saved.account.length <= 80 ? saved.account : '',
        anchor(slug) {
            const pin = (readPreferences()?.anchors ?? anchors)[slug];
            return Number.isInteger(pin?.index) && names.includes(pin.faction) ? pin : null;
        },
        save({ account, faction, anchorIndex, map, replaying }) {
            anchors = { ...(readPreferences()?.anchors ?? anchors) };
            if (!replaying) {
                const slug = map.data.league.slug;
                const start = map.byIndex.get(anchorIndex);
                if (start) anchors[slug] = { index: start.index, faction: start.faction };
                else delete anchors[slug];
            }
            try {
                localStorage.setItem('warmap-prefs', JSON.stringify({ account, faction, anchors }));
            } catch {}
        },
    };
}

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
