function paths(cells) {
    const fills = new Map();
    const strokes = new Map();
    for (const { castle, parts, borders } of cells) {
        if (!fills.has(castle.fill)) fills.set(castle.fill, new Path2D());
        const shape = fills.get(castle.fill);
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

export function renderer2D(canvas) {
    const ctx = canvas.getContext('2d');
    const cache = new WeakMap();
    return (map, { w, h, dpr, x, y, zoom }) => {
        if (!cache.has(map)) cache.set(map, paths(map.cells));
        const { fills, strokes } = cache.get(map);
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
            ctx.lineWidth = width / zoom;
            ctx.stroke(path);
        }
    };
}
