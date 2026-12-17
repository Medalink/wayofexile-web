import { tactical, colors } from './tactical.js';
import { origin } from './model.js';
const circle = Math.PI * 2;
const neighborDash = [3, 5], routeDash = [9, 5], solid = [];

function marker(ctx, site, state, flat) {
    const { castle: c, cx: x, cy: y, r } = site;
    const selected = c === state.selected || c === state.hover || c === state.plan.anchor;
    const highlighted = state.plan.targetSet.has(c) || state.plan.mine.has(c);
    ctx.globalAlpha = site.light;
    if (flat) {
        ctx.fillStyle = colors[c.team];
        ctx.strokeStyle = '#201b16';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x-r, y+r*1.8);
        ctx.lineTo(x-r, y-r*.72);
        ctx.lineTo(x+r, y-r*.72);
        ctx.lineTo(x+r*.59, y);
        ctx.lineTo(x+r, y+r*.64);
        ctx.lineTo(x-r, y+r*.64);
        ctx.stroke();
        ctx.fill();
    }
    if (selected || highlighted || c.flags.UnderAttack) {
        const radius = Math.max(7, site.d * .54);
        ctx.beginPath();
        ctx.ellipse(site.x, site.y, radius, radius*.54, 0, 0, circle);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#151212';
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = c.flags.UnderAttack ? '#ff6542' : selected ? '#fff6da' : '#ffd770';
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}

function connections(ctx, state, screen) {
    const route = state.route;
    if (!route && !state.selected) return;
    ctx.save();
    if (state.selected) {
        const start = state.sites[state.selected.slot];
        ctx.beginPath();
        for (const other of state.selected.neighbors) {
            const end = state.sites[other.slot];
            ctx.moveTo(start.x, start.y);
            ctx.lineTo(end.x, end.y);
        }
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#38291799';
        ctx.stroke();
        ctx.setLineDash(neighborDash);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#eed7a6';
        ctx.stroke();
        ctx.setLineDash(solid);
    }
    if (route) {
        ctx.beginPath();
        for (const point of route.points) {
            const p = screen(point);
            ctx.lineTo(p.x, p.y);
        }
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#0b1017';
        ctx.stroke();
        ctx.lineWidth = 5;
        ctx.strokeStyle = state.map.data.stats.factions[state.faction].color;
        ctx.stroke();
        ctx.setLineDash(routeDash);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#ffefbe';
        ctx.stroke();
    }
    ctx.restore();
}

function tooltip(ctx, c, p, w, h) {
    const rows = [
        `#${c.index}  ${c.faction}  (${c.x}, ${c.y})`, c.account,
        `${Math.round(c.relative_strength * 100)}% · ${c.commanders.toLocaleString()} commanders`,
    ];
    const width = Math.min(w - 12, Math.max(...rows.map(t => ctx.measureText(t).width)) + 28);
    const height = 20 + rows.length * 22;
    const x = Math.max(6, Math.min(w - width - 6, p.x - width / 2));
    const y = p.y > height + 36 ? p.y - height - 30 : Math.min(h - height - 6, p.y + 30);
    ctx.fillStyle = '#0b151ef7';
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f3f7fc';
    rows.forEach((t, i) => ctx.fillText(t, x + 14, y + 21 + i * 22, width - 28));
}

export function overlay(canvas) {
    const ctx = canvas.getContext('2d');
    return (state, view, screen, flat) => {
        const { w, h, dpr } = view;
        state.plates.length = 0;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.font = '600 14px system-ui';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = ctx.lineCap = 'round';
        connections(ctx, state, screen);
        const occupied = state.labels;
        occupied.length = 0;
        for (const site of state.sites) {
            if (site.cx < -60 || site.cy < -60 || site.cx > w + 60 || site.cy > h + 60) continue;
            marker(ctx, site, state, flat);
            if (state.route || state.plan.anchor) occupied.push({ x: site.cx, y: site.cy, width: 2 * site.r + 8, height: 2 * site.r + 8 });
        }
        function label(c, text, awayFrom) {
            const p = screen(c);
            const width = ctx.measureText(text).width + 8;
            const offset = (Math.min(35, p.scale * .3) + 23) * (awayFrom?.y > c.y ? 1 : -1);
            for (let i = 0; i < 8; i++) {
                const side = i < 2 ? 0 : i % 2 ? 1 : -1;
                const x = p.x + side * (width / 2 + 12);
                const y = p.y + (i < 2 ? (i ? -offset : offset) : i < 4 ? 0 : i < 6 ? -25 : 25);
                if (x < width / 2 || x > w - width / 2 || y < 12 || y > h - (w < 540 ? 116 : 68)) continue;
                if (occupied.some(b => Math.abs(b.x - x) * 2 < b.width + width && Math.abs(b.y - y) * 2 < b.height + 22)) continue;
                occupied.push({ x, y, width, height: 22 });
                ctx.fillStyle = '#151413';
                ctx.fillRect(x - width / 2, y - 11, width, 22);
                ctx.fillStyle = '#fff1d2';
                ctx.fillText(text, x - width / 2 + 4, y);
                break;
            }
        }
        const { route, plan, hover } = state;
        if (route) {
            label(route.points[0], route.launchCastle ? 'Launch #' + route.launchCastle.index : 'Base Camp', route.points[1]);
            label(route.target, 'Target #' + route.target.index, route.points.at(-2));
            route.points.slice(1, -1).forEach((c, i) => label(c, 'Hop ' + (i + 1)));
        }
        if (plan.anchor && plan.anchor !== route?.launchCastle) label(plan.anchor, 'Start #' + plan.anchor.index);
        if (!route) {
            const p = screen(origin);
            if (w < 540 && view.zoom < 15) p.y += 18;
            ctx.fillStyle = '#211b17';
            ctx.fillRect(p.x-48,p.y-13,96,26);
            ctx.fillStyle = '#ffe1ae';
            ctx.fillText('Base Camp',p.x-37,p.y);
        }
        if (state.tactics && !route && !plan.anchor) tactical(ctx, state, view);
        if (hover) tooltip(ctx, hover, screen(hover), w, h);
    };
}
