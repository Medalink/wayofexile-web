import fs from 'node:fs';
import path from 'node:path';

const source = process.argv[2];
if (!source) {
    console.error('Usage: node scripts/dev/zone-art.mjs <path to wayofexile-core/data/poe2_data.json>');
    process.exit(2);
}

const root = path.resolve(import.meta.dirname, '..', '..');
const shipped = new Set(
    fs.readdirSync(path.join(root, 'public', 'art', 'zones'))
        .filter((file) => file.startsWith('zone-') && file.endsWith('.webp'))
        .map((file) => file.slice('zone-'.length, -'.webp'.length)),
);
const atlas = 'atlasloadingscreen';
const data = JSON.parse(fs.readFileSync(source, 'utf8'));

const areas = {};
for (const [id, area] of Object.entries(data.areas).sort(([a], [b]) => a.localeCompare(b))) {
    const art = typeof area.art_key === 'string' ? area.art_key.slice('zone-'.length, -'.webp'.length) : null;
    if (art === null || !shipped.has(art) || id.startsWith('Hideout') || id.startsWith('tier-')) {
        continue;
    }
    if (id.startsWith('Map') && art === atlas) {
        continue;
    }
    areas[id] = art;
}

const lines = Object.entries(areas).map(([id, art]) => `        '${id}' => '${art}',`);
const body = `<?php

return [
    'atlas' => '${atlas}',
    'areas' => [
${lines.join('\n')}
    ],
];
`;
fs.writeFileSync(path.join(root, 'config', 'zone_art.php'), body);
console.log(`config/zone_art.php: ${lines.length} areas from patch ${data.patch}`);
