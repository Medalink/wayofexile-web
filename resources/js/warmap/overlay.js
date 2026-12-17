import { radius } from './model.js';

const shapes = [
    new Path2D('M0 -10 10 0 0 10 -10 0Z'),
    new Path2D('M0 -10 9 8 0 4 -9 8Z'),
    new Path2D('M-5 -9H5L9 -5V5L5 9H-5L-9 5V-5Z'),
];

function marker(ctx, c, p, r, state) {
    const selected = c === state.selected || c === state.hover || c === state.plan.anchor;
    const highlighted = state.plan.targetSet.has(c) || state.plan.mine.has(c);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (!state.visible.has(c)) ctx.globalAlpha = .2;
    if (selected || highlighted || c.flags.UnderAttack) {
        ctx.beginPath();
        ctx.arc(0, 0, r + Math.min(3, r * .24), 0, Math.PI * 2);
        ctx.lineWidth = Math.min(4, r * .5);
        ctx.strokeStyle = '#101820';
        ctx.stroke();
        ctx.lineWidth = Math.min(2, r * .3);
        ctx.strokeStyle = c.flags.UnderAttack ? '#ff4233' : selected ? '#fff' : '#ffe48a';
        ctx.stroke();
    }
    ctx.scale(r / 10, r / 10);
    const shape = shapes[c.team];
    ctx.lineWidth = 4.4;
    ctx.strokeStyle = '#080e16';
    ctx.stroke(shape);
    ctx.fillStyle = '#121922';
    ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    ctx.fillStyle = c.marker;
    ctx.fillRect(-11, 10 - 22 * c.relative_strength, 22, 22);
    ctx.restore();
    ctx.lineWidth = r < 7 ? 2.5 : 1.7;
    ctx.strokeStyle = c.marker;
    ctx.stroke(shape);
    if (r >= 13 && c.relative_strength < .99) {
        ctx.fillStyle = '#080e16';
        ctx.fillRect(-10, 11, 20, 3);
        ctx.fillStyle = c.marker;
        ctx.fillRect(-9, 11.5, 18 * c.relative_strength, 2);
    }
    ctx.restore();
}

function effects(ctx, map, screen, zoom) {
    for (const { type, index, offset, to } of map.transitions) {
        if (type !== 'flipped' && type !== 'siege_started') continue;
        const progress = offset / map.effectDuration + .4;
        const cell = map.cells.find(c => c.index === index);
        const center = screen(map.byIndex.get(index));
        ctx.save();
        if (type === 'siege_started') {
            ctx.strokeStyle = '#ff674e';
            ctx.lineWidth = 3;
            ctx.globalAlpha = Math.sin(progress * Math.PI);
            ctx.beginPath();
            ctx.arc(center.x, center.y, radius(zoom, cell.nearest) + 20 * progress, 0, 2 * Math.PI);
            ctx.stroke();
        }
        if (type === 'flipped') {
            const shape = new Path2D();
            let left = Infinity, right = -Infinity;
            for (const polygon of cell.parts) {
                const start = screen(polygon[0]);
                shape.moveTo(start.x, start.y);
                for (const point of polygon) {
                    const { x, y } = screen(point);
                    shape.lineTo(x, y);
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                }
                shape.closePath();
            }
            ctx.clip(shape);
            const width = (right - left) * progress;
            ctx.fillStyle = map.data.stats.factions[to.faction].color;
            ctx.globalAlpha = .85;
            ctx.fillRect(left, 0, width, ctx.canvas.height);
            ctx.fillStyle = '#fff1d2';
            ctx.fillRect(left + width - 2, 0, 3, ctx.canvas.height);
        }
        ctx.restore();
    }
}

function connections(ctx, state, screen) {
    const route = state.route;
    if (!route && !state.selected) return;
    ctx.save();
    ctx.beginPath();
    if (route) {
        for (const point of route.points) {
            const p = screen(point);
            ctx.lineTo(p.x, p.y);
        }
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#0b1017';
        ctx.stroke();
    } else {
        const start = screen(state.selected);
        for (const other of state.selected.neighbors) {
            const end = screen(other);
            ctx.moveTo(start.x, start.y);
            ctx.lineTo(end.x, end.y);
        }
    }
    ctx.setLineDash(route ? [9, 5] : [2, 4]);
    ctx.lineWidth = route ? 4 : 1.35;
    ctx.strokeStyle = route ? '#ffca56' : '#ffefbe';
    ctx.stroke();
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

export function overlay(canvas, redraw) {
    const ctx = canvas.getContext('2d');
    const icons = new Map();
    for (const name of ['Bloodmoon', 'Templars']) {
        const image = new Image();
        image.onload = redraw;
        image.src = `/art/warmap/icon-${name.toLowerCase()}.webp`;
        icons.set(name, image);
    }
    return (state, { w, h, zoom, dpr }, screen) => {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.font = '600 14px system-ui';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = ctx.lineCap = 'round';
        if (!state.reducedMotion) effects(ctx, state.map, screen, zoom);
        connections(ctx, state, screen);
        const occupied = [];
        for (const { index, nearest } of state.map.cells) {
            const c = state.map.byIndex.get(index);
            const p = screen(c);
            if (p.x < -40 || p.y < -40 || p.x > w + 40 || p.y > h + 40) continue;
            const r = radius(zoom, nearest);
            marker(ctx, c, p, r, state);
            occupied.push({ x: p.x, y: p.y, width: 2 * r + 10, height: 2 * r + 14 });
            if (!state.visible.has(c) || nearest * zoom < 65) continue;
            for (const [name, image] of icons) {
                if (!c.flags[name] || !image.naturalWidth) continue;
                ctx.drawImage(image, p.x + (name === 'Templars' ? -r : r) - 10, p.y - r - 10, 20, 20);
            }
        }
        function label(c, text, awayFrom) {
            const p = screen(c);
            const width = ctx.measureText(text).width + 8;
            const offset = (radius(zoom) + 23) * (awayFrom?.y > c.y ? 1 : -1);
            for (const y of [p.y + offset, p.y - offset]) {
                if (p.x < width / 2 || p.x > w - width / 2 || y < 12 || y > h - 12) continue;
                if (occupied.some(b => Math.abs(b.x - p.x) * 2 < b.width + width && Math.abs(b.y - y) * 2 < b.height + 22)) continue;
                occupied.push({ x: p.x, y, width, height: 22 });
                ctx.lineWidth = 4;
                ctx.strokeStyle = '#0b1017';
                ctx.strokeText(text, p.x - width / 2 + 4, y);
                ctx.fillStyle = '#fff1d2';
                ctx.fillText(text, p.x - width / 2 + 4, y);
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
        if (hover) tooltip(ctx, hover, screen(hover), w, h);
    };
}
