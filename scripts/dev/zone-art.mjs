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

const SITE_ACT_ART = { 'Act 4': 'act4sailing', Interlude: 'act4trade', 'To level 100': null };
const endgame = data.parts.findIndex((part) => part.from >= data.atlas_from);
const acts = data.parts.map((part, index) => {
    const art = part.name in SITE_ACT_ART ? SITE_ACT_ART[part.name] : part.art_key.slice('zone-'.length, -'.webp'.length);
    if (art !== null && !shipped.has(art)) {
        throw new Error(`${part.name}: public/art/zones/zone-${art}.webp is missing`);
    }
    const place = endgame >= 0 && index >= endgame ? data.parts[endgame].name : part.name;
    return { name: part.name, place, from: part.from, to: part.to, art };
});

const quote = (text) => (text === null ? 'null' : `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);
const actLines = acts.map((act) => `        ['name' => ${quote(act.name)}, 'place' => ${quote(act.place)}, 'from' => ${act.from}, 'to' => ${act.to}, 'art' => ${quote(act.art)}],`);
const lines = Object.entries(areas).map(([id, art]) => `        '${id}' => '${art}',`);
const body = `<?php

return [
    'atlas' => '${atlas}',
    'acts' => [
${actLines.join('\n')}
    ],
    'areas' => [
${lines.join('\n')}
    ],
];
`;
fs.writeFileSync(path.join(root, 'config', 'zone_art.php'), body);
console.log(`config/zone_art.php: ${acts.length} acts and ${lines.length} areas from patch ${data.patch}`);
