export const claimRadius = 2.25;
const circle = Array.from({ length: 48 }, (_, i) => {
    const angle = Math.PI * i / 24;
    return { x: Math.cos(angle) * claimRadius, y: Math.sin(angle) * claimRadius };
});

function clip(polygon, dx, dy, limit, other) {
    if (!polygon.length) return polygon;
    let a = polygon.at(-1);
    let da = a.x * dx + a.y * dy - limit;
    let result;
    for (let i = 0; i < polygon.length; i++) {
        const b = polygon[i];
        const db = b.x * dx + b.y * dy - limit;
        if (da > 0 || db > 0) result ??= polygon.slice(0, i);
        if ((da > 0) !== (db > 0)) {
            const t = da / (da - db);
            result.push({
                x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
                from: da > 0 ? other : b.from,
            });
        }
        if (db <= 0 && result) result.push(b);
        a = b;
        da = db;
    }
    return result ?? polygon;
}

export function castleCell(castle, castles, byIndex) {
    const { index, x, y, team } = castle;
    let polygon = circle.map(p => ({ x: x + p.x, y: y + p.y, from: null }));
    let nearest = Infinity;
    for (const other of castles) {
        if (castle === other) continue;
        const dx = other.x - x, dy = other.y - y;
        const distance = dx * dx + dy * dy;
        nearest = Math.min(nearest, distance);
        if (distance >= 4 * claimRadius ** 2) continue;
        polygon = clip(polygon, dx, dy, dx * x + dy * y + distance / 2, other.index);
    }
    const edges = [];
    let a = polygon.at(-1);
    for (const b of polygon) {
        const neighbor = b.from;
        const kind = neighbor === null ? 'wilderness' : byIndex.get(neighbor).team === team ? 'friendly' : 'rival';
        if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-6) edges.push({ a, b, kind, neighbor });
        a = b;
    }
    const reach = Math.max(...polygon.map(p => Math.hypot(p.x - x, p.y - y)));
    return { index, x, y, team, edges, nearest: Math.sqrt(nearest), reach };
}
