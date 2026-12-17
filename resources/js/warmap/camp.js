import { claimRadius } from './cells.js';

export function wildernessSites(cells) {
    const sites = [];
    let seed = 8732;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let cluster = 0; cluster < 112; cluster++) {
        const cx = 66 * random() - 33, cy = 31 * random() - 8;
        const rock = cluster % 4 === 0;
        const angle = random() * Math.PI;
        const count = rock ? 10 : 22;
        for (let j = 0; j < count; j++) {
            const along = (random() - .5) * (rock ? 7 : 4.5);
            const across = (random() - .5) * (rock ? 1.1 : 3.2);
            const x = cx + along * Math.cos(angle) - across * Math.sin(angle);
            const y = cy + along * Math.sin(angle) + across * Math.cos(angle);
            const distance = Math.min(1, (22 - y) / 6);
            const size = (1.65 + 1.65 * random()) * distance * (1 - Math.abs(along) * .16);
            if (distance < .4 || Math.hypot(x, y) < 3) continue;
            if (cells.some(c => (x - c.x) ** 2 + (y - c.y) ** 2 < (claimRadius + .95) ** 2)) continue;
            sites.push({ x, y, size, rock });
        }
    }
    return sites;
}

export function camps(sites, put) {
    for (const site of sites) {
        const { castle, size } = site;
        if (!castle.commanders || site.d < 18) continue;
        const count = Math.min(9, Math.ceil(Math.log2(castle.commanders + 1) * .7));
        for (let i = 0; i < count; i++) {
            const angle = .34 + i * 2.4 + castle.index * 1.61;
            const radius = size * (.58 + .035 * Math.sin(i * 13));
            const x = castle.x + Math.cos(angle) * radius, y = castle.y + Math.sin(angle) * radius;
            put(5, x, y, size * (.23 + .04 * Math.sin(i * 4)), 0, 0, site.light);
        }
    }
}
