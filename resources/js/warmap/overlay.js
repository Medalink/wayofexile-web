const crowns = ['Blue', 'Yellow', 'Green'];
const circle = Math.PI * 2;

function marker(ctx, site, state, art) {
    const { castle: c, cx: x, cy: y, r } = site;
    const selected = c === state.selected || c === state.hover || c === state.plan.anchor;
    const highlighted = state.plan.targetSet.has(c) || state.plan.mine.has(c);
    ctx.globalAlpha = site.light;
    function ring(radius, color, width, fraction = 1) {
        ctx.beginPath();
        ctx.arc(x, y, radius, -Math.PI / 2, circle * (fraction - .25));
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
    }
    const crown = selected || highlighted || c.flags.UnderAttack ? 1 : Math.max(0, Math.min(1, (r - 4.75) / 1.5));
    if (crown < 1) {
        ctx.globalAlpha = site.light * (1 - crown);
        ring(r * .76, '#080a0d', 2);
        ctx.fillStyle = c.color;
        ctx.fill();
        if (!crown) {
            ctx.globalAlpha = 1;
            return;
        }
        ctx.globalAlpha = site.light * crown;
    }
    ring(r, '#070809', 3.5);
    ctx.fillStyle = '#0a1018';
    ctx.fill();
    if (art.markers) {
        function icon(name, px, py, size) {
            const rect = art.rects[name];
            ctx.drawImage(art.markers, rect[0], rect[1], rect[2], rect[3], px-size/2, py-size/2, size, size);
        }
        icon('crown' + crowns[c.team], x, y, r * 1.78);
        icon('frameAdvanced', x, y, r * 2.75);
        if (c.flags.UnderAttack) icon('attack' + crowns[c.team], x + r * 1.1, y - r * .8, r * 1.8);
        if (c.flags.Bloodmoon) icon('bloodmoon', x - r, y - r, Math.max(13, r));
        if (c.flags.Templars) icon('templars', x + r, y + r, Math.max(13, r));
    }
    if (selected || highlighted || c.flags.UnderAttack) {
        ring(r + 3, '#0b0b0e', 4);
        ring(r + 3, c.flags.UnderAttack ? '#ff5330' : selected ? '#fff6da' : '#ffd770', 2);
    }
    ring(r, '#15121a', Math.max(2.4, r * .13));
    ring(r, c.color, Math.max(1.6, r * .095), c.relative_strength);
    ctx.globalAlpha = 1;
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
    ctx.strokeStyle = route ? state.map.data.stats.factions[state.faction].color : '#ffefbe';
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

function frame(ctx, art, w, h) {
    function slice(name, x, y, width, height, mirror = false) {
        const rect = art.frame[name];
        if (mirror) {
            ctx.save();
            ctx.translate(0, h);
            ctx.scale(1, -1);
        }
        ctx.drawImage(art.chrome, rect[0], rect[1], rect[2], rect[3], x, y, width, height);
        if (mirror) ctx.restore();
    }
    slice('frameLeft', 0, 24, 9, h - 48);
    slice('frameRight', w - 9, 24, 9, h - 48);
    slice('frameBottom', 24, h - 9, w - 48, 9);
    slice('frameBottom', 24, h - 9, w - 48, 9, true);
    for (const mirror of [true, false]) {
        slice('frameBottomLeft', 0, h - 24, 24, 24, mirror);
        slice('frameBottomRight', w - 24, h - 24, 24, 24, mirror);
    }
}

export function overlay(canvas, art) {
    const ctx = canvas.getContext('2d');
    return (state, { w, h, dpr }, screen, flat) => {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.font = '600 14px system-ui';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = ctx.lineCap = 'round';
        if (flat) connections(ctx, state, screen);
        const occupied = [];
        for (const site of state.sites) {
            if (site.cx < -60 || site.cy < -60 || site.cx > w + 60 || site.cy > h + 60) continue;
            marker(ctx, site, state, art);
            if (state.route || state.plan.anchor) occupied.push({ x: site.cx, y: site.cy, width: 2 * site.r + 8, height: 2 * site.r + 8 });
        }
        function label(c, text, awayFrom) {
            const p = screen(c);
            const width = ctx.measureText(text).width + 8;
            const offset = (Math.min(35, screen(c).scale * .3) + 23) * (awayFrom?.y > c.y ? 1 : -1);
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
        if (art.chrome) frame(ctx, art, w, h);
        if (hover) tooltip(ctx, hover, screen(hover), w, h);
    };
}
