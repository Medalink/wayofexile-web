import { radius } from './model.js';

export function overlay(canvas, redraw) {
    const ctx = canvas.getContext('2d');
    const controls = document.querySelectorAll('.war-controls, .war-compass, #map-status');
    let reserved = [];
    let overlayRevision = 0;
    let lastKey;
    function invalidate() {
        overlayRevision++;
        redraw();
    }
    const observer = new ResizeObserver(() => {
        reserved = Array.from(controls, el => ({
            x: el.offsetLeft, y: el.offsetTop,
            right: el.offsetLeft + el.offsetWidth, bottom: el.offsetTop + el.offsetHeight,
        }));
        invalidate();
    });
    observer.observe(canvas);
    for (const control of controls) observer.observe(control);
    const icons = new Map();
    for (const name of ['Bloodmoon', 'Templars']) {
        const image = new Image();
        image.onload = invalidate;
        image.src = `/art/warmap/icon-${name.toLowerCase()}.webp`;
        icons.set(name, image);
    }

    return (state, view, screen) => {
        const { w, h, zoom, dpr } = view;
        const key = [
            canvas.width, canvas.height, view.x, view.y, view.angle, zoom, state.starter, state.segments,
            state.selected, state.hover, state.plan.anchor, state.map.data, overlayRevision,
        ];
        if (lastKey && key.every((value, i) => value === lastKey[i])) return;
        lastKey = key;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.font = '600 14px system-ui';
        ctx.textBaseline = 'middle';
        const r = radius(zoom);
        const occupied = reserved.slice();
        function label(p, text, color, offset, force = false, side = false) {
            const width = Math.min(w - 12, ctx.measureText(text).width + 16);
            if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) return;
            const positions = [[-width / 2, offset], [-width / 2, -offset]];
            if (side) positions.push([12, 0], [-width - 12, 0]);
            for (const [dx, dy] of positions) {
                const x = Math.min(w - width - 5, Math.max(5, p.x + dx));
                const y = p.y + dy - 12;
                if (y < 3 || y > h - 27) continue;
                if (occupied.some(b => x < b.right && x + width > b.x && y < b.bottom && y + 24 > b.y)) continue;
                occupied.push({ x: x - 3, y: y - 3, right: x + width + 3, bottom: y + 27 });
                ctx.fillStyle = '#081017e8';
                ctx.beginPath();
                ctx.roundRect(x, y, width, 24, 4);
                ctx.fill();
                if (force) {
                    ctx.strokeStyle = color;
                    ctx.stroke();
                }
                ctx.fillStyle = color;
                ctx.fillText(text, x + 8, y + 12, width - 16);
                return;
            }
        }
        for (const c of state.map.castles) {
            const p = screen(c);
            if (state.flips?.has(c.index)) {
                ctx.strokeStyle = '#fff6a1';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(p.x, p.y, r + 9, 0, Math.PI * 2);
                ctx.stroke();
                ctx.lineWidth = 1;
            }
            if (!state.visible.has(c)) continue;
            for (const [name, image] of icons) {
                if (!c.flags[name] || !image.naturalWidth) continue;
                ctx.drawImage(image, p.x + (name === 'Templars' ? -r : r) - 10, p.y - r - 10, 20, 20);
            }
        }
        const route = state.route;
        if (route) {
            const step = (point, text) => label(screen(point), text, '#ffdf88', -r - 22, true);
            step(route.points[0], route.launchCastle ? 'Launch #' + route.launchCastle.index : 'Base Camp (0, 0)');
            step(route.target, 'Target #' + route.target.index);
            route.points.slice(1, -1).forEach((p, i) => step(p, 'Hop ' + (i + 1)));
        }
        const selected = state.selected;
        if (selected && (zoom >= 20 || selected.landmark || route)) {
            const text = selected.landmark ?? `#${selected.index} · ${selected.account} (${selected.x}, ${selected.y})`;
            label(screen(selected), text, '#dcffff', r + 23, true);
        }
        if (state.plan.anchor && state.plan.anchor !== route?.launchCastle) {
            label(screen(state.plan.anchor), 'Start #' + state.plan.anchor.index, '#a6f6ff', -r - 24, true);
        }
        if (state.starter) {
            const priority = ['Base Camp', 'White Gate', 'Vaal Ruins', 'Kingsmarch', 'Rathmire Castle'];
            const first = name => priority.includes(name) ? priority.indexOf(name) : priority.length;
            for (const n of state.map.landmarks.toSorted((a, b) => first(a.landmark) - first(b.landmark))) {
                const min = { basecamp: 0, kingsmarch: 22, waypoint: 32, gate: 34, story_castle: 38 };
                if (zoom >= (min[n.pin] ?? 36)) label(screen(n), n.landmark, n.color, 19, false, first(n.landmark) < priority.length);
            }
        }
        for (const c of state.map.castles) {
            if (c === selected || !state.visible.has(c) || zoom < 13 || (zoom < 42 && c.commanders < 500)) continue;
            label(screen(c), `#${c.index} · ${c.commanders.toLocaleString()}`, state.map.atlas.factions[c.faction].colorSoft, r + 20);
        }
        if (zoom >= 10) {
            for (const castle of state.map.castles) {
                const p = screen(castle);
                occupied.push({ x: p.x - r, y: p.y - r, right: p.x + r, bottom: p.y + r });
            }
            for (const d of [5, 10, 15, 20]) {
                for (const [x, y] of [[-d, 0], [d, 0], [0, d]]) {
                    if (state.starter && d === 5 && y === 0) continue;
                    label(screen({ x, y }), '(' + x + ', ' + y + ')', '#adbdc7', 14);
                }
            }
        }
        const c = state.hover;
        if (!c) return;
        const p = screen(c);
        const rows = c.landmark ? [c.landmark] : [
            `#${c.index}  ${c.faction}  (${c.x}, ${c.y})`, c.account,
            `${Math.round(c.relative_strength * 100)}% · ${c.commanders.toLocaleString()} commanders`,
        ];
        const width = Math.min(w - 12, Math.max(...rows.map(t => ctx.measureText(t).width)) + 28);
        const height = 20 + rows.length * 22;
        const x = Math.max(6, p.x + width + 26 < w ? p.x + 20 : p.x - width - 20);
        const y = Math.max(6, Math.min(h - height - 6, p.y - height / 2));
        ctx.fillStyle = '#0b151ef7';
        ctx.strokeStyle = c.color;
        ctx.beginPath();
        ctx.roundRect(x, y, width, height, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f3f7fc';
        rows.forEach((t, i) => ctx.fillText(t, x + 14, y + 21 + i * 22, width - 28));
    };
}
