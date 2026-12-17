import { project } from './projection.js';
import { names } from './model.js';

const heights = [.84569, .97568, .9831];

function separateCrowns(sites) {
    for (let i = 1; i < sites.length; i++) {
        const a = sites[i];
        for (let j = 0; j < i; j++) {
            const b = sites[j], min = a.r + b.r + 1;
            const dx = a.cx - b.cx, dy = a.cy - b.cy;
            if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
            const distance = Math.hypot(dx, dy);
            if (distance >= min || distance === 0) continue;
            const k = .5 * (min / distance - 1);
            a.cx += dx * k;
            b.cx -= dx * k;
            a.cy += dy * k;
            b.cy -= dy * k;
        }
    }
}

export function layout(state, view) {
    const { map, sites } = state;
    view.perspective = view.cos ? view.zoom / Math.max(view.focal, view.zoom * 6) : 0;
    const detail = Math.min(1, view.zoom / 18);
    const minimum = (view.w < 500 ? 6 : 8) * detail;
    sites.length = map.cells.length;
    for (let i = 0; i < sites.length; i++) {
        const cell = map.cells[i], c = map.byIndex.get(cell.index);
        const s = sites[i] ??= {};
        s.castle = c;
        project(view, c.x, c.y, 0, s);
        const weight = Math.min(1, Math.log1p(c.commanders) / 8);
        const natural = 1.44 + 1.15 * weight;
        const floor = (view.w < 540 ? 20 : 43) * (1 + .85 * weight);
        const ceiling = Math.min(cell.nearest * .91, 2.35 + weight * 1.25);
        s.size = Math.min(ceiling, Math.max(natural, floor / s.scale));
        s.d = s.size * s.scale;
        const space = cell.nearest * s.scale;
        s.r = Math.max(minimum, Math.min(32, s.d * .19, space * .3));
        const lift = (heights[c.team] * view.cos + .27 * view.sin) * s.d + s.r;
        const offset = Math.min(lift, Math.max(0, (space - 10 * detail) * .77));
        s.cx = s.x;
        s.cy = s.y - offset;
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
                const fade = Math.max(0, Math.min(1, event.offset / (map.effectDuration * .32)));
                s.siege = event.type === 'siege_started' ? fade : 1 - fade;
                s.fire = Math.max(s.siege, s.phase < 0 ? 0 : Math.sin(Math.PI * s.phase));
                continue;
            }
            if (event.type !== 'flipped' && event.type !== 'captured') continue;
            const phase = .4 + event.offset / map.effectDuration;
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
        }
    }
    if (view.zoom < 26) separateCrowns(sites);
}
