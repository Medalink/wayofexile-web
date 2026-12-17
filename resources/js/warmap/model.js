export const names = ['Ezomyte', 'Maraketh', 'Karui'];
export const origin = { x: 0, y: 0 };
export const radius = zoom => Math.min(21, Math.max(5, zoom * 0.48));
export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

const pins = {
    ritual: '#eb8386', delirium: '#dad6ff', breach: '#d694ff', incursion: '#f9b983',
    abyss: '#a1e58a', gate: '#ffdb86', story_castle: '#99cdf5', basecamp: '#fff9cd',
    kingsmarch: '#ffe68f', waypoint: '#bfefe7', tower: '#bfa77c',
};

export function buildMap(atlas, data) {
    const scale = 7.8 / (atlas.bounds.maxY - atlas.bounds.minY);
    const camp = atlas.nodes.find(node => node.pin === 'basecamp');
    const projectX = x => (x - camp.x) * scale;
    const projectY = y => (camp.y - y) * scale;
    const { minX, minY, maxX, maxY } = atlas.starterTerrain;
    const terrain = [projectX(minX), projectY(minY), (maxX - minX) * scale, (minY - maxY) * scale];
    const nodes = atlas.nodes.map(n => ({
        ...n, x: projectX(n.x), y: projectY(n.y),
        landmark: n.area === 'Vaal Ruins' ? n.area : n.landmark,
        color: pins[n.pin] ?? '#859a9a',
    }));
    const landmarks = nodes.filter(n => n.landmark);
    const castles = data.castles.map(c => ({
        ...c, x: c.block_x, y: c.block_y, team: names.indexOf(c.faction),
        color: atlas.factions[c.faction].color, neighbors: new Set(),
    }));
    const byIndex = new Map(castles.map(c => [c.index, c]));
    const edges = [];
    for (const a of castles) {
        for (const index of a.adjacent_castle_indices) {
            const b = byIndex.get(index);
            if (!b || a.neighbors.has(b)) continue;
            a.neighbors.add(b);
            b.neighbors.add(a);
            edges.push({ a, b, kind: a.faction === b.faction ? 'allied' : 'contested' });
        }
        if (a.uncapturedNeighbors.length) {
            const r = a.distanceFromOrigin || 1;
            edges.push({ a, b: { x: a.x + a.x / r, y: a.y + a.y / r }, kind: 'frontierStub' });
        }
    }

    const buckets = new Map();
    for (const point of [...castles, ...landmarks]) {
        const key = `${Math.floor(point.x)},${Math.floor(point.y)}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(point);
    }
    function hit({ x, y }, range, starter) {
        let nearest = null;
        for (let i = Math.floor(x - range); i <= x + range; i++) {
            for (let j = Math.floor(y - range); j <= y + range; j++) {
                for (const point of buckets.get(`${i},${j}`) ?? []) {
                    if (point.landmark && !starter) continue;
                    const distance = Math.hypot(x - point.x, y - point.y);
                    if (distance < range) {
                        nearest = point;
                        range = distance;
                    }
                }
            }
        }
        return nearest;
    }
    const territory = new Float32Array(400);
    castles.forEach((c, i) => territory.set([c.x, c.y, c.team, c.relative_strength], i * 4));
    return { data, atlas, castles, byIndex, edges, nodes, landmarks, terrain, territory, hit };
}

export function matches(c, query, filters) {
    const factions = names.filter(name => filters.has(name));
    if (factions.length && !filters.has(c.faction)) return false;
    if (filters.has('siege') && !c.flags.UnderAttack) return false;
    if (filters.has('front') && !c.frontline) return false;
    if (filters.has('weak') && c.relative_strength >= 0.25) return false;
    const text = query.trim().toLowerCase();
    if (text.startsWith('#')) return text === '#' + c.index;
    if (text.includes(',')) return text.replaceAll(' ', '') === `${c.x},${c.y}`;
    return c.account.toLowerCase().includes(text);
}
