import { buildMap, names } from './model.js';

export const iso = seconds => new Date(Math.floor(seconds) * 1000).toISOString().replace('.000Z', 'Z');

function changes(previous, castles, at) {
    const transitions = [];
    for (const to of castles) {
        const from = previous.byIndex.get(to.index);
        if (from === to) continue;
        const add = (type, when = at) => transitions.push({ type, index: to.index, at: when, from, to });
        if (!from || from.faction !== to.faction) {
            const captured = Date.parse(to.captured) / 1000;
            add(from ? 'flipped' : 'captured', captured > previous.at && captured <= at ? captured : at);
        }
        if (from && from.flags.UnderAttack !== to.flags.UnderAttack) {
            add(to.flags.UnderAttack ? 'siege_started' : 'siege_ended');
        }
    }
    return transitions.sort((a, b) => a.at - b.at);
}

function transfers(previous, next) {
    const deltas = new Map(), columns = [];
    for (const [index, from] of previous) {
        const to = next.get(index);
        if (to?.faction !== from.faction || to.account !== from.account || from.flags.UnderAttack || to.flags.UnderAttack) continue;
        const delta = to.commanders - from.commanders;
        if (Math.abs(delta) >= 2) deltas.set(index, delta);
    }
    for (const [index, delta] of deltas) {
        if (delta >= 0) continue;
        const from = previous.get(index);
        let leaving = -delta;
        for (const other of from.adjacent_castle_indices) {
            const to = previous.get(other);
            if (to?.faction !== from.faction || !(deltas.get(other) >= 2)) continue;
            const count = Math.min(leaving, deltas.get(other));
            columns.push({ from, to, count });
            deltas.set(other, deltas.get(other) - count);
            leaving -= count;
            if (leaving < 2) break;
        }
    }
    return columns;
}

function ownership(left, t) {
    const end = left.early.findLastIndex(e => e.at <= t);
    if (end < 0) return left;
    if (left.intermediate?.end === end) return left.intermediate;
    const byIndex = new Map(left.byIndex);
    for (let i = 0; i <= end; i++) {
        const e = left.early[i];
        byIndex.set(e.index, e.from ? { ...e.to, flags: e.from.flags } : e.to);
    }
    const castles = [...byIndex.values()].map(c => {
        const adjacent = c.adjacent_castle_indices;
        const uncapturedNeighbors = adjacent.filter(i => !byIndex.has(i));
        const enemyNeighborCount = adjacent.filter(i => byIndex.has(i) && byIndex.get(i).faction !== c.faction).length;
        const allyNeighborCount = adjacent.length - enemyNeighborCount - uncapturedNeighbors.length;
        return { ...c, uncapturedNeighbors, enemyNeighborCount, allyNeighborCount, frontline: enemyNeighborCount > 0 };
    });
    const geometry = end === left.early.length - 1 && left.finalGeometry ? left.finalGeometry : {};
    left.intermediate = { end, castles, geometry };
    return left.intermediate;
}

export function timeline(live, window) {
    const frames = [], events = [];
    let previous;
    for (const { at, changes: updates, removed } of window.frames) {
        const byIndex = new Map(previous?.byIndex);
        for (const index of removed) byIndex.delete(index);
        for (const c of updates) byIndex.set(c.index, { ...byIndex.get(c.index), ...c });
        const castles = [...byIndex.values()];
        const geometryChanges = updates.filter(c =>
            c.faction !== undefined || c.block_x !== undefined || c.block_y !== undefined).length + removed.length;
        const geometry = previous && !geometryChanges ? previous.geometry : {};
        if (previous) {
            if (at - previous.at < 600) previous.columns = transfers(previous.byIndex, byIndex);
            const gap = changes(previous, castles, at);
            events.push(...gap);
            previous.early = gap.filter(e => e.at < at);
            if (previous.early.length === geometryChanges) previous.finalGeometry = geometry;
        }
        previous = { at, castles, byIndex, geometry, early: [], columns: [] };
        frames.push(previous);
    }
    return { frames, live, events, feed: window.events };
}

export function snapshot(live) {
    const at = Date.parse(live.meta.sourceUpdatedAt) / 1000 || 0;
    return timeline(live, { frames: [{ at, changes: live.castles, removed: [] }], events: live.events });
}

function stats(castles, palette) {
    const factions = Object.fromEntries(names.map(name => [name, {
        color: palette[name].color, stronghold: palette[name].stronghold, castles: 0, commanders: 0, underAttack: 0, frontline: 0,
    }]));
    const accounts = new Map();
    let totalCommanders = 0, underAttackCount = 0, bloodmoonCount = 0;
    for (const c of castles) {
        const faction = factions[c.faction];
        faction.castles++;
        faction.commanders += c.commanders;
        faction.underAttack += Number(c.flags.UnderAttack);
        faction.frontline += Number(c.frontline);
        totalCommanders += c.commanders;
        underAttackCount += Number(c.flags.UnderAttack);
        bloodmoonCount += Number(c.flags.Bloodmoon);
        const account = accounts.get(c.account) ?? { account: c.account, castles: 0, commanders: 0 };
        account.castles++;
        account.commanders += c.commanders;
        accounts.set(c.account, account);
    }
    const topAccounts = [...accounts.values()].sort((a, b) => b.castles - a.castles || b.commanders - a.commanders).slice(0, 12);
    const hotspots = castles.toSorted((a, b) => b.commanders - a.commanders).slice(0, 10);
    return { factions, totalCommanders, underAttackCount, bloodmoonCount, topAccounts, hotspots };
}

export function stateAt({ frames, live, events, feed }, time, effectDuration) {
    const t = Math.max(frames[0].at, Math.min(frames.at(-1).at, time));
    const i = frames.findLastIndex(frame => frame.at <= t);
    const left = frames[i], right = frames[i + 1];
    const owners = ownership(left, t);
    const fraction = right ? (t - left.at) / (right.at - left.at) : 0;
    const castles = owners.castles.map(c => {
        const before = left.byIndex.get(c.index), next = right?.byIndex.get(c.index);
        if (!next || next === before || !fraction || before?.faction !== next.faction || before.account !== next.account) return c;
        return {
            ...c,
            relative_strength: before.relative_strength + (next.relative_strength - before.relative_strength) * fraction,
            commanders: Math.round(before.commanders + (next.commanders - before.commanders) * fraction),
        };
    });
    const stamp = iso(t);
    const historical = Boolean(live.meta.sourceUpdatedAt) && stamp !== live.meta.sourceUpdatedAt;
    const map = buildMap({
        ...live, historical, castles, stats: stats(castles, live.stats.factions),
        meta: { ...live.meta, sourceUpdatedAt: left.at ? iso(left.at) : null, castleCount: castles.length },
        events: historical ? feed.filter(e => e.occurred_at <= stamp).slice(0, 40) : live.events,
    }, owners.geometry.cells);
    owners.geometry.cells = map.cells;
    map.time = t;
    map.columns = left.columns;
    map.fraction = fraction;
    map.transitions = [];
    for (const change of events) {
        const duration = effectDuration(change);
        const offset = time - change.at;
        if (offset >= -.4 * duration && offset < .6 * duration) {
            map.transitions.push({ ...change, offset, duration });
        }
    }
    return map;
}
