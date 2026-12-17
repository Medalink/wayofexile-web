function paths(cells) {
    const fills = new Map();
    const strokes = new Map();
    for (const { fill, parts, borders } of cells) {
        if (!fills.has(fill)) fills.set(fill, new Path2D());
        const shape = fills.get(fill);
        for (const polygon of parts) {
            shape.moveTo(polygon[0].x, polygon[0].y);
            for (let i = 1; i < polygon.length; i++) shape.lineTo(polygon[i].x, polygon[i].y);
            shape.closePath();
        }
        for (const { a, b, color, width } of borders) {
            if (!strokes.has(color)) strokes.set(color, { path: new Path2D(), width });
            const { path } = strokes.get(color);
            path.moveTo(a.x, a.y);
            path.lineTo(b.x, b.y);
        }
    }
    return { fills, strokes };
}

export function renderer2D(canvas, art) {
    const ctx = canvas.getContext('2d');
    const cache = new WeakMap();
    return (state, { w, h, dpr, x, y, zoom }) => {
        const { map } = state;
        if (!cache.has(map.cells)) cache.set(map.cells, paths(map.cells));
        const { fills, strokes } = cache.get(map.cells);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.translate(w / 2 - x * zoom, h / 2 + y * zoom);
        ctx.scale(zoom, -zoom);
        for (const [color, shape] of fills) {
            ctx.fillStyle = color;
            ctx.fill(shape);
        }
        ctx.lineCap = 'square';
        for (const [color, { path, width }] of strokes) {
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(.8, width * Math.min(1.55, zoom / 24)) / zoom;
            ctx.stroke(path);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const site of state.sites) {
            const sprite = art.sprites?.[site.castle.team];
            if (!sprite) continue;
            const size = site.d * 1.18;
            ctx.globalAlpha = site.light;
            ctx.drawImage(sprite, site.x - size / 2, site.y - size * .64, size, size);
        }
        ctx.globalAlpha = 1;
    };
}
