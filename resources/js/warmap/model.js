import { castleCell } from './cells.js';

export const names = ['Ezomyte', 'Maraketh', 'Karui'];
export const origin = { x: 0, y: 0 };

function readPreferences() {
    try { return JSON.parse(localStorage.getItem('warmap-prefs')) ?? {}; } catch {}
}

export function preferences() {
    const saved = readPreferences();
    let latest = saved;
    return {
        faction: names.includes(saved?.faction) ? saved.faction : '',
        account: typeof saved?.account === 'string' && saved.account.length <= 80 ? saved.account : '',
        route(slug) {
            return (readPreferences() ?? latest)?.routes?.[slug];
        },
        anchor(slug) {
            const pin = (readPreferences() ?? latest)?.anchors?.[slug];
            return Number.isInteger(pin?.index) && names.includes(pin.faction) ? pin : null;
        },
        save(state, change) {
            const { account, faction, anchorIndex, anchorFaction, map, objectives, strategy, checks } = state;
            latest = readPreferences() ?? latest;
            const anchors = { ...latest?.anchors }, routes = { ...latest?.routes };
            const slug = map.data.league.slug;
            if (!state.replaying && (change === 'anchor' || change === 'plan')) {
                if (anchorIndex != null) anchors[slug] = { index: anchorIndex, faction: anchorFaction };
                else delete anchors[slug];
            }
            if (!state.replaying && (change === 'route' || change === 'plan')) routes[slug] = { objectives, strategy, checks };
            latest = { account, faction, anchors, routes };
            try {
                localStorage.setItem('warmap-prefs', JSON.stringify(latest));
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
