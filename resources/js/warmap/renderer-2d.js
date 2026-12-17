import { radius } from './model.js';

const tau = Math.PI * 2;
const shapes = [
    [[0,-1],[1,0],[0,1],[-1,0]],
    [[0,-1],[.78,-.25],[.78,1],[0,.48],[-.78,1],[-.78,-.25]],
    Array.from({ length: 8 }, (_, i) => [Math.cos((i + .5) * tau / 8), Math.sin((i + .5) * tau / 8)]),
];

function line(ctx, a, b) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
}

function circle(ctx, p, r, color, width = 0, fraction = 1) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, -tau / 4, tau * (fraction - .25));
    if (width) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
        return;
    }
    ctx.fillStyle = color;
    ctx.fill();
}

function background(ctx, state, v, screen) {
    ctx.fillStyle = '#0c141a';
    ctx.fillRect(0, 0, v.w, v.h);
    const center = screen({ x: 0, y: 0 });
    for (const r of [5, 10, 15, 20]) circle(ctx, center, r * v.zoom, '#ffffff22', 1);
    line(ctx, { x: center.x, y: 0 }, { x: center.x, y: v.h });
    line(ctx, { y: center.y, x: 0 }, { y: center.y, x: v.w });
    for (const c of state.map.castles) {
        const p = screen(c);
        const r = 3.4 * v.zoom;
        const gradient = ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,r);
        gradient.addColorStop(0, c.color + '52');
        gradient.addColorStop(1, c.color + '00');
        circle(ctx, p, r, gradient);
    }
    if (!state.starter) return;
    const points = state.map.nodes.map(screen);
    ctx.strokeStyle = '#abbbae65';
    for (const [a,b] of state.map.atlas.edges) line(ctx, points[a], points[b]);
    state.map.nodes.forEach((n, i) => circle(ctx, points[i], n.landmark ? 3 : 1.2, n.color));
}

export function renderer2D(canvas) {
    const ctx = canvas.getContext('2d');
    const layer = document.createElement('canvas');
    let previous, model;
    return (state, v, time, screen) => {
        const key = [canvas.width, canvas.height, v.x, v.y, v.zoom, state.starter].join(',');
        if (model !== state.map || previous !== key) {
            layer.width = canvas.width;
            layer.height = canvas.height;
            const bg = layer.getContext('2d');
            bg.scale(v.dpr, v.dpr);
            background(bg, state, v, screen);
            previous = key;
            model = state.map;
        }
        ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
        ctx.drawImage(layer, 0, 0, v.w, v.h);
        for (const { a, b, style, alpha, tint } of state.segments) {
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.lineWidth = [1.4, 2, 1, 2, 4][style];
            ctx.strokeStyle = tint;
            ctx.setLineDash([[], [6,4], [2,3], [], [14,5]][style]);
            if (style === 4) {
                ctx.shadowBlur = 10;
                ctx.shadowColor = tint;
                ctx.lineDashOffset = -time * 35;
            }
            line(ctx, screen(a), screen(b));
            ctx.restore();
        }
        const r = radius(v.zoom);
        for (const c of state.map.castles) {
            const p = screen(c);
            ctx.save();
            ctx.globalAlpha = state.visible.has(c) ? 1 : .22;
            ctx.shadowColor = c.color;
            ctx.shadowBlur = Math.log10(c.commanders + 1) * 5;
            circle(ctx, p, r, '#10191e');
            ctx.shadowBlur = 0;
            circle(ctx, p, r, c.color + '60', 2);
            circle(ctx, p, r, c.color, 2, c.relative_strength);
            ctx.beginPath();
            for (const [x, y] of shapes[c.team]) ctx.lineTo(p.x + x * r * .68, p.y + y * r * .68);
            ctx.fillStyle = c.color;
            ctx.fill();
            if (c.flags.UnderAttack) circle(ctx, p, r * (1.25 + time * .65 % 1), '#ff445d', 2);
            if (state.plan.mine.has(c)) circle(ctx, p, r + 3, '#ffd460', 2);
            if (state.plan.targetSet.has(c)) {
                ctx.setLineDash([r * .45, r * .6]);
                circle(ctx, p, r + 4, '#ffe5a4', 2);
                ctx.setLineDash([]);
            }
            if ([state.selected, state.hover, state.plan.anchor].includes(c)) circle(ctx, p, r + 6, '#b8faff', 2);
            ctx.restore();
        }
    };
}
