import { project } from './projection.js';
import { names } from './model.js';

const heights = [.61, .71, .72];

export const hot = c => c.flags.UnderAttack || c.relative_strength < .25;

const a = {}, b = {};

function frontlinePositions(map, view, fronts) {
    let n = 0;
    for (const cell of map.cells) {
        for (const edge of cell.edges) {
            if (edge.kind !== 'rival' || edge.neighbor < cell.index) continue;
            project(view, edge.a.x, edge.a.y, 0, a);
            project(view, edge.b.x, edge.b.y, 0, b);
            const length = Math.hypot(a.x - b.x, a.y - b.y);
            if (length < 8) continue;
            const seed = cell.index * .73 + edge.neighbor * .47;
            const f = .5 + .18 * Math.sin(seed);
            const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
            if (x < -150 || y < -150 || x > view.w + 150 || y > view.h + 150) continue;
            const intense = hot(map.byIndex.get(cell.index)) || hot(map.byIndex.get(edge.neighbor));
            const width = Math.min(length * .94, a.scale * (intense ? 1.54 : .96));
            const angle = Math.atan2(b.y - a.y,b.x - a.x);
            const front = fronts[n++] ??= {};
            front.x = x;
            front.y = y;
            front.width = width;
            front.intense = intense;
            front.angle = angle;
            front.seed = seed;
        }
    }
    return n;
}

function fixtureDepth(view, front) {
    return Math.max(-1, front * Math.max(.014, view.perspective * .44) / Math.max(.05, 1 + front * view.perspective));
}

export function layout(state, view) {
    const { map, sites } = state;
    if (view.cos && view.fitStretch > 1.7) {
        const t = Math.max(0, Math.min(1, (view.zoom - view.fitZoom) / Math.max(1, 48 - view.fitZoom)));
        view.stretch = view.fitStretch + (1.7 - view.fitStretch) * t;
    }
    view.perspective = view.cos ? view.zoom / Math.max(view.focal, view.zoom * 6) : 0;
    state.frontCount = frontlinePositions(map, view, state.fronts ??= []);
    sites.length = map.cells.length;
    for (let i = 0; i < sites.length; i++) {
        const cell = map.cells[i], c = map.byIndex.get(cell.index);
        const s = sites[i] ??= {};
        s.castle = c;
        project(view, c.x, c.y, 0, s);
        const weight = Math.min(1, Math.log1p(c.commanders) / 8);
        const width = (1.55 + weight * 1.03) * (1.13 - .009 * c.y);
        s.size = Math.min(cell.nearest * .81, width);
        s.d = s.size * s.scale;
        const depth = (c.y - view.y) * view.cos;
        s.depth = fixtureDepth(view, depth - s.size * (view.cos ? .55 : 1));
        s.flagDepth = view.cos ? Math.max(-1, fixtureDepth(view, depth - s.size * .601) - view.flagBias) : -1;
        s.r = Math.max(view.w < 540 ? 4.6 : 8.5, Math.min(31, s.d * .2));
        s.cx = s.x - s.d * .12 + s.r * .88;
        s.cy = s.y - s.d * (view.cos ? heights[c.team] : .19) - s.r * .94;
        s.light = state.visible.has(c) ? 1 : .28;
        s.fire = s.siege = c.flags.UnderAttack ? 1 : 0;
        s.from = s.team = s.model = c.team;
        s.wipe = 1;
        s.sink = 0;
        s.phase = -1;
        if (state.reducedMotion) continue;
        for (const event of map.transitions) {
            if (event.index !== c.index) continue;
            if (event.type === 'siege_started' || event.type === 'siege_ended') {
                const fade = Math.max(0, Math.min(1, event.offset / (event.duration * .32)));
                s.siege = event.type === 'siege_started' ? fade : 1 - fade;
                s.fire = Math.max(s.siege, s.phase < 0 ? 0 : Math.sin(Math.PI * s.phase));
                continue;
            }
            if (event.type !== 'flipped' && event.type !== 'captured') continue;
            const phase = .4 + event.offset / event.duration;
            s.phase = phase;
            s.from = event.from ? names.indexOf(event.from.faction) : c.team;
            s.team = names.indexOf(event.to.faction);
            s.wipe = Math.min(1.08, Math.max(-.08, (phase - .4) * 2));
            if (phase < .36) {
                s.model = s.from;
                s.sink = Math.max(0, (phase - .13) / .23);
            } else if (phase < .62) {
                s.model = 3;
                s.sink = Math.max(0, .46 - 8 * Math.min(phase - .36, .62 - phase));
            } else {
                s.model = s.team;
                s.sink = Math.max(0, (.96 - phase) / .34);
            }
            s.fire = Math.max(s.fire, Math.sin(Math.PI * phase));
            s.cy += s.d * (view.cos ? .46 : .1) * Math.max(s.sink, s.model === 3 ? .7 : 0);
        }
    }
}
