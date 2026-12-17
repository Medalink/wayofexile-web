import { tactics } from './tactics.js';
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
    let end = left.early.length - 1;
    while (end >= 0 && left.early[end].at > t) end--;
    if (end < 0) return left;
    if (left.intermediate?.[end]) return left.intermediate[end];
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
    left.intermediate ??= [];
    left.intermediate[end] = { castles, geometry };
    return left.intermediate[end];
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
    const feed = window.events.map(event => ({ at: Date.parse(event.occurred_at) / 1000, event }));
    const flips = window.recentFlips?.slice() ?? [];
    for (const { at, event } of feed) {
        if (at > frames[0].at && event.event_type === 'flipped') flips.push({ index: event.castle_index, at });
    }
    return { frames, live, events, feed, flips, latest: Date.parse(live.meta.sourceUpdatedAt) / 1000 };
}

export function snapshot(live) {
    const at = Date.parse(live.meta.sourceUpdatedAt) / 1000 || 0;
    return timeline(live, { frames: [{ at, changes: live.castles, removed: [] }], events: live.events, recentFlips: live.recentFlips });
}

function prepare(live, owners, left, right) {
    const data = {
        ...live, castles: owners.castles, events: [],
        meta: { ...live.meta, sourceUpdatedAt: left.at ? iso(left.at) : null, castleCount: owners.castles.length },
    };
    const map = buildMap(data, owners.geometry.cells);
    owners.geometry.cells = map.cells;
    map.tactics = tactics(map.castles);
    map.transitions = [];
    map.columns = left.columns;
    const factions = Object.fromEntries(names.map(name => [name, { ...live.stats.factions[name], castles: 0, commanders: 0 }]));
    const accounts = new Map(), samples = [];
    let underAttackCount = 0;
    for (const castle of map.castles) {
        const faction = factions[castle.faction];
        faction.castles++;
        underAttackCount += Number(castle.flags.UnderAttack);
        const account = accounts.get(castle.account) ?? { account: castle.account, castles: 0, commanders: 0, order: accounts.size };
        account.castles++;
        accounts.set(castle.account, account);
        const from = left.byIndex.get(castle.index), next = right?.byIndex.get(castle.index);
        const interpolate = next && next !== from && from?.faction === next.faction && from.account === next.account;
        samples.push({ castle, account, faction, from, next: interpolate ? next : null });
    }
    const lords = [...accounts.values()];
    data.stats = { factions, hotspots: live.stats.hotspots, topAccounts: [], totalCommanders: 0, underAttackCount };
    return { map, samples, lords, effects: [] };
}

const byHoldings = (a, b) => b.castles - a.castles || b.commanders - a.commanders || a.order - b.order;

function interpolate(frame, fraction) {
    const { map, samples, lords } = frame;
    const { stats } = map.data;
    for (const name of names) stats.factions[name].commanders = 0;
    for (const lord of lords) lord.commanders = 0;
    stats.totalCommanders = 0;
    for (const { castle, account, faction, from, next } of samples) {
        if (next) {
            castle.relative_strength = from.relative_strength + (next.relative_strength - from.relative_strength) * fraction;
            castle.commanders = Math.round(from.commanders + (next.commanders - from.commanders) * fraction);
        }
        faction.commanders += castle.commanders;
        account.commanders += castle.commanders;
        stats.totalCommanders += castle.commanders;
    }
    lords.sort(byHoldings);
    for (let i = 0; i < Math.min(12, lords.length); i++) stats.topAccounts[i] = lords[i];
    map.fraction = fraction;
}

export function stateAt({ frames, live, events, feed, flips, latest }, time, effectDuration) {
    const t = Math.max(frames[0].at, Math.min(frames.at(-1).at, time));
    let i = frames.length - 1;
    while (i && frames[i].at > t) i--;
    const left = frames[i], right = frames[i + 1];
    const owners = ownership(left, t);
    const frame = owners.playback ??= prepare(live, owners, left, right);
    const { map, effects } = frame;
    interpolate(frame, right ? (t - left.at) / (right.at - left.at) : 0);
    map.time = t;
    map.data.historical = Boolean(latest) && Math.floor(t) !== latest;
    const rows = map.data.events;
    rows.length = 0;
    if (map.data.historical) {
        for (const item of feed) {
            if (item.at <= t) rows.push(item.event);
            if (rows.length === 40) break;
        }
    } else {
        for (const event of live.events) rows.push(event);
    }
    map.tactics.update(map, map.data.historical ? flips : live.recentFlips);
    map.transitions.length = 0;
    for (const change of events) {
        const duration = effectDuration(change);
        const offset = time - change.at;
        if (offset >= -.4 * duration && offset < .6 * duration) {
            const effect = effects[map.transitions.length] ??= {};
            Object.assign(effect, change);
            effect.offset = offset;
            effect.duration = duration;
            map.transitions.push(effect);
        }
    }
    return map;
}
