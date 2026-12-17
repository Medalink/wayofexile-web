export const outerRadius = 23.5;
export const bayRadius = 3.75;
const arcSegments = 96;
const halfCircle = Array.from({ length: arcSegments + 1 }, (_, i) => {
    const angle = Math.PI * i / arcSegments;
    return { x: Math.cos(angle), y: i === arcSegments ? 0 : Math.sin(angle) };
});
const zone = halfCircle.map(p => ({ x: p.x * outerRadius, y: p.y * outerRadius, from: 'rim' }));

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

function cutBay(polygon, castle) {
    const limit = bayRadius * Math.hypot(castle.x, castle.y);
    if (polygon.every(p => p.x * castle.x + p.y * castle.y >= limit)) return [polygon];

    const parts = [];
    for (let i = 1; i < halfCircle.length; i++) {
        const a = halfCircle[i - 1], b = halfCircle[i];
        let part = clip(polygon, a.y, -a.x, 0, null);
        part = clip(part, -b.y, b.x, 0, null);
        part = clip(part, -a.x - b.x, -a.y - b.y, -bayRadius * (1 + a.x * b.x + a.y * b.y), 'rim');
        if (part.length >= 3) parts.push(part);
    }
    return parts;
}

export function castleCell(castle, castles) {
    let region = zone;
    let nearest = Infinity;
    for (const other of castles) {
        if (castle === other) continue;
        const dx = other.x - castle.x, dy = other.y - castle.y;
        const distance = dx * dx + dy * dy;
        nearest = Math.min(nearest, distance);
        const limit = dx * castle.x + dy * castle.y + distance / 2;
        region = clip(region, dx, dy, limit, other);
    }

    const parts = cutBay(region, castle);
    const borders = [];
    for (const polygon of parts) {
        let a = polygon.at(-1);
        for (const b of polygon) {
            const other = b.from;
            if (other && (other === 'rim' || castle.index < other.index) && Math.hypot(b.x - a.x, b.y - a.y) > 1e-6) {
                const contested = other !== 'rim' && other.faction !== castle.faction;
                const color = other === 'rim' ? castle.color : contested ? '#ff8522' : '#0c151f';
                borders.push({ a, b, color, width: contested ? 2.8 : 1.15, rival: contested ? other.index : null });
            }
            a = b;
        }
    }
    const reach = Math.max(...parts.flat().map(p => Math.hypot(p.x - castle.x, p.y - castle.y)));
    return { index: castle.index, fill: castle.fill, parts, borders, nearest: Math.sqrt(nearest), reach };
}
