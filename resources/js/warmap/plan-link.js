import { names } from './model.js';
import { validObjectives } from './routes.js';
import { offsetFrom } from './finder.js';

const indexToken = /^(0|[1-9][0-9]?)$/;
const coordinate = value => /^(0|-?[1-9][0-9]{0,4})$/.test(value) && value >= -32768 && value <= 32767;

export function parsePlanFragment(hash) {
    if (typeof hash !== 'string' || hash.length > 256 || !hash.startsWith('#plan=v1.')) return null;
    const parts = hash.split('.');
    if (parts.length < 5 || parts.length > 7) return null;
    const [, faction, start, stops, strategy, epoch, coords] = parts;
    if (!names.includes(faction) || !['easy', 'short'].includes(strategy)) return null;
    if (start !== '-' && !indexToken.test(start)) return null;
    const tokens = stops.split('-');
    const objectives = tokens.map(Number);
    if (!tokens.every(i => indexToken.test(i)) || !validObjectives(objectives)) return null;
    if (epoch !== undefined && !/^[1-9][0-9]{0,9}$/.test(epoch)) return null;
    const checks = {};
    if (coords !== undefined) {
        const pairs = coords.split('~');
        if (pairs.length !== objectives.length) return null;
        for (const [i, pair] of pairs.entries()) {
            const values = pair.split('_');
            if (values.length !== 2 || !values.every(coordinate)) return null;
            checks[objectives[i]] = { x: Number(values[0]), y: Number(values[1]) };
        }
    }
    return {
        faction, anchorIndex: start === '-' ? null : Number(start), objectives, strategy, checks,
        snapshotEpoch: epoch ? Number(epoch) : null,
    };
}

export function serializePlanFragment(plan, map) {
    const { faction, anchorIndex, objectives, strategy } = plan;
    if (!validObjectives(objectives) || !objectives.length) return null;
    const epoch = Math.floor(Date.parse(map.data.meta.sourceUpdatedAt) / 1000);
    const coords = objectives.map(index => {
        const c = plan.checks?.[index] ?? map.byIndex.get(index);
        return c && `${c.x}_${c.y}`;
    });
    if (!coords.every(Boolean)) return null;
    const hash = ['#plan=v1', faction, anchorIndex ?? '-', objectives.join('-'), strategy, epoch, coords.join('~')].join('.');
    return parsePlanFragment(hash) ? hash : null;
}

export function stripPlanHash(url) {
    const clean = new URL(url);
    if (/^#(plan|room)=/.test(clean.hash)) clean.hash = '';
    return clean;
}

export function buildPlanUrl(locationHref, leagueSlug, plan, map) {
    const hash = serializePlanFragment(plan, map);
    if (!hash) return null;
    const url = new URL(locationHref);
    url.username = url.password = url.search = '';
    url.searchParams.set('league', leagueSlug);
    url.hash = hash;
    return url.href;
}

export function formatCallout(plan, routeSummary, map, shareUrl) {
    const stops = routeSummary.legs.map(leg => {
        const c = map.byIndex.get(leg.index);
        if (!c || leg.status === 'moved') return `#${leg.index} ${leg.status}`;
        const target = `#${c.index} ${c.account} (${c.x},${c.y})`;
        if (!leg.hops) return target + ' ' + leg.status;
        const start = leg.fromCamp ? 'Base Camp estimate' : '#' + leg.launchCastle.index;
        return `${leg.conditional ? 'Then ' : ''}${target} from ${start} · ${offsetFrom(leg.points[0], c).offsetText}`;
    });
    return [plan.faction, ...stops, shareUrl].join(' | ');
}
