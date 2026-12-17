const washes = ['#738574', '#b5945c', '#4d6835'];
const scale = 12, width = 56 * scale, height = 32 * scale;
const cx = width / 2, cy = 26 * scale;

function texture(ctx, source, fallback) {
    if (!source) return fallback;
    const pattern = ctx.createPattern(source, 'repeat');
    const tile = scale * 4 / source.width;
    pattern.setTransform(new DOMMatrix().scale(tile));
    return pattern;
}

function surface(w = width, h = height) {
    const layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    return layer.getContext('2d');
}

function materials(soils) {
    return washes.map((wash, i) => {
        const ctx = surface();
        ctx.fillStyle = texture(ctx, soils?.[i], wash);
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = .29;
        ctx.fillStyle = wash;
        ctx.fillRect(0, 0, width, height);
        return ctx.canvas;
    });
}

function terrain(cells, tiles, outline, layer) {
    const fills = washes.map(() => new Path2D());
    for (const { team, edges } of cells) {
        const shape = fills[team];
        shape.moveTo(edges[0].a.x, edges[0].a.y);
        for (const { b } of edges) shape.lineTo(b.x, b.y);
        shape.closePath();
    }
    const paint = surface();
    for (let i = 0; i < fills.length; i++) {
        outline.clearRect(-28, -6, 56, 32);
        outline.fill(fills[i]);
        layer.globalCompositeOperation = 'copy';
        layer.drawImage(tiles[i], 0, 0);
        layer.globalCompositeOperation = 'destination-in';
        layer.drawImage(outline.canvas, 0, 0, width, height);
        paint.drawImage(layer.canvas, 0, 0);
    }
    return paint.canvas;
}

export function renderer2D(canvas, art) {
    const ctx = canvas.getContext('2d');
    const ash = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    ash.addColorStop(0, '#24170e');
    ash.addColorStop(.53, '#291a1280');
    ash.addColorStop(1, '#301c0c00');
    const cache = new WeakMap();
    let textures, scrub, tiles, outline, layer;
    return (state, { w, h, dpr, x, y, zoom }) => {
        const cells = state.map.cells;
        if (!scrub || textures !== art.soils) {
            textures = art.soils;
            tiles = materials(textures);
            outline ??= surface(112, 64);
            outline.setTransform(2, 0, 0, -2, 56, 52);
            layer ??= surface();
            scrub = texture(ctx, textures?.[0], '#574f37');
        }
        const entry = cache.get(cells);
        if (!entry || entry.textures !== textures) cache.set(cells, { textures, land: terrain(cells, tiles, outline, layer) });
        const land = cache.get(cells).land;
        const ratio = zoom / scale;
        ctx.setTransform(dpr * ratio, 0, 0, dpr * ratio, (w / 2 - x * zoom) * dpr, (h / 2 + y * zoom) * dpr);
        const left = x * scale - w / (2 * ratio), top = -y * scale - h / (2 * ratio);
        ctx.fillStyle = scrub;
        ctx.fillRect(left, top, w / ratio, h / ratio);
        ctx.fillStyle = '#89653d64';
        ctx.fillRect(left, top, w / ratio, h / ratio);
        ctx.drawImage(land, -cx, -cy);
        ctx.fillStyle = ash;
        for (let i = 0; i < state.frontCount; i++) {
            const f = state.fronts[i];
            ctx.setTransform(dpr, 0, 0, dpr, f.x*dpr, f.y*dpr);
            ctx.rotate(f.angle);
            ctx.scale(f.width*.72, f.width*.36);
            ctx.globalAlpha = f.intense ? .76 : .47;
            ctx.fillRect(-1, -1, 2, 2);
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
