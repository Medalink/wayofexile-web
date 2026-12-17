import { buildMap, names } from './model.js';

export const iso = seconds => new Date(Math.floor(seconds) * 1000).toISOString().replace('.000Z', 'Z');

function changes(previous, castles, at) {
    const transitions = [];
    for (const to of castles) {
        const from = previous.get(to.index);
        if (from === to) continue;
        const add = type => transitions.push({ type, index: to.index, at, from, to });
        if (!from) {
            add('captured');
            continue;
        }
        if (from.faction !== to.faction) add('flipped');
        if (from.account !== to.account && from.faction === to.faction) add('owner_changed');
        if (from.relative_strength !== to.relative_strength) add('strength');
        if (from.commanders !== to.commanders) add('commanders');
        if (from.flags.UnderAttack !== to.flags.UnderAttack) add(to.flags.UnderAttack ? 'siege_started' : 'siege_ended');
    }
    return transitions;
}

export function timeline(live, window) {
    const frames = [];
    let previous;
    for (const { at, changes: updates, removed } of window.frames) {
        const byIndex = new Map(previous?.byIndex);
        for (const index of removed) byIndex.delete(index);
        for (const c of updates) byIndex.set(c.index, { ...byIndex.get(c.index), ...c });
        const castles = [...byIndex.values()];
        const transitions = previous ? changes(previous.byIndex, castles, at) : [];
        const sameCells = previous && !removed.length && updates.every(c =>
            c.faction === undefined && c.block_x === undefined && c.block_y === undefined);
        const cells = sameCells ? previous.cells : buildMap({ ...live, castles }).cells;
        const counts = Object.fromEntries(names.map(name => [name, castles.filter(c => c.faction === name).length]));
        const stamp = iso(at);
        const events = window.events.filter(e => e.occurred_at <= stamp).slice(0, 40);
        previous = { at, castles, byIndex, cells, transitions, counts, events };
        frames.push(previous);
    }
    return { frames, live };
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

export function stateAt({ frames, live }, time) {
    const t = Math.max(frames[0].at, Math.min(frames.at(-1).at, time));
    const i = frames.findLastIndex(frame => frame.at <= t);
    const left = frames[i], right = frames[i + 1];
    const progress = right ? (t - left.at) / (right.at - left.at) : 0;
    const castles = left.castles.map(c => {
        const next = right?.byIndex.get(c.index);
        if (!next || next === c || !progress) return c;
        return {
            ...c,
            relative_strength: c.relative_strength + (next.relative_strength - c.relative_strength) * progress,
            commanders: Math.round(c.commanders + (next.commanders - c.commanders) * progress),
        };
    });
    const historical = Boolean(live.meta.sourceUpdatedAt) && iso(t) !== live.meta.sourceUpdatedAt;
    const history = frames.slice(0, i + 1).map(f => ({ at: iso(f.at), counts: f.counts }));
    const map = buildMap({
        ...live, historical, castles, stats: stats(castles, live.stats.factions),
        meta: { ...live.meta, sourceUpdatedAt: left.at ? iso(left.at) : null, castleCount: castles.length },
        momentum24h: historical ? { history, delta: null } : live.momentum24h,
        events: historical ? left.events : live.events,
    }, left.cells);
    map.time = t;
    map.transitions = [];
    for (const change of right?.transitions ?? []) {
        const numeric = change.type === 'strength' || change.type === 'commanders';
        const sweep = 1 - (right.at - t) / Math.min(75, right.at - left.at);
        if (numeric || sweep >= 0) map.transitions.push({ ...change, progress: numeric ? progress : sweep });
    }
    return map;
}
