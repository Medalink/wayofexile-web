import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const patch = '1.0.0.5';
const toolkit = process.env.POE2_TREE_ART ?? 'E:/Dev/poe2-tree-art';
const resolve = createRequire(path.resolve(toolkit, 'package.json')).resolve;
const { FileLoader, toCdnUrl } = await import(pathToFileURL(resolve('pathofexile-dat/bundles.js')));
const { readDatFile, readColumn } = await import(pathToFileURL(resolve('pathofexile-dat/dat.js')));
const caches = [
    path.join(process.env.POE2_BUNDLE_CACHE ?? path.join(toolkit, 'cache/bundles'), patch),
    'E:/Dev/scratch/poe2-' + patch,
];
const output = path.resolve(import.meta.dirname, '../../public/art/warmap');
const files = await FileLoader.create({
    async fetchFile(name) {
        for (const cache of caches) {
            const file = path.join(cache, name.replaceAll('/', '@'));
            if (fs.existsSync(file)) return fs.readFileSync(file);
        }
        const response = await fetch(toCdnUrl(patch, name));
        if (!response.ok) throw new Error(name + ': ' + response.status);
        return new Uint8Array(await response.arrayBuffer());
    },
});

async function table(name) {
    const data = readDatFile('.datc64', await files.getFileContents('Data/Balance/' + name + '.datc64'));
    const column = (offset, type) => readColumn({ offset, type }, data);
    return {
        strings: (offset = 0) => column(offset, { string: {} }),
        integers: (offset, size = 4) => column(offset, { integer: { size, unsigned: true } }),
        foreign: (offset, array = false) => column(offset, { key: { foreign: true }, array }),
    };
}

const biomes = (await table('EndgameMapBiomes')).strings();
const pins = (await table('EndgameMapPins')).strings();
const areas = (await table('WorldAreas')).strings(8);
const worldAreas = (await table('EndgameMaps')).foreign(0);
const skills = await table('PassiveSkills');
const graphIds = skills.integers(48, 2);
const skillIds = skills.strings();
const labels = skills.strings(50);
const atlas = await table('EndgameMapAtlas');
const passives = atlas.foreign(0);
const maps = atlas.foreign(16, true);
const biomeIds = atlas.foreign(36, true);
const pinIds = atlas.foreign(104);
const atlasById = new Map(passives.map((skill, row) => [graphIds[skill], row]));

function appearance(skill, pin, area, label) {
    if (pin === 'BaseCamp') return ['basecamp', 'Base Camp'];
    if (pin === 'Kingsmarch') return ['kingsmarch', pin];
    const gate = skill.match(/^Atlas(White|Yellow|Red)Gate$/);
    if (gate) return ['gate', gate[1] + ' Gate'];
    if (pin === 'WaypointPin') return ['waypoint', label];
    if (skill.includes('Tower')) return ['tower', null];
    if (skill.startsWith('AtlasConquerersCastle')) return ['story_castle', label === 'Unclaimed Castle' ? area : label];
    if (skill.startsWith('AtlasConquerers')) return ['conqueror_mission', null];
    const hub = skill.match(/^AtlasLeague(Ritual|Delirium|Breach|Incursion|Abyss)Hub$/);
    if (hub) return [hub[1].toLowerCase(), hub[1]];
    if (['Ritual', 'Delirium', 'Breach', 'Incursion', 'Abyss'].includes(pin)) return [pin.toLowerCase(), null];
    if (/^(Precursor|Mothersoul)/.test(pin)) return ['precursor', null];
    return ['map', null];
}

const graph = Buffer.from(await files.getFileContents('metadata/atlasskillgraphs/endgamemaplayoutgraph.psg'));
const count = graph.readUInt32LE(17);
assert.equal(count, 717);
const nodes = [];
const connections = [];
const clean = (text) => text?.replace(/^\[DNT-UNUSED\]\s*/, '') || null;
let offset = 21;
while (nodes.length < count) {
    const x = graph.readFloatLE(offset);
    const y = graph.readFloatLE(offset + 4);
    assert.equal(graph.readUInt32LE(offset + 17), 1);
    const id = graph.readUInt32LE(offset + 21);
    const row = atlasById.get(id);
    assert.ok(row !== undefined, 'Unknown Atlas node ' + id);
    const skill = passives[row];
    const biome = biomes[biomeIds[row][0]] ?? null;
    const area = clean(areas[worldAreas[maps[row][0]]]);
    const [pin, landmark] = appearance(skillIds[skill], pins[pinIds[row]], area, clean(labels[skill]));
    nodes.push({ id, x, y, biome, pin, area, landmark });
    const links = graph.readUInt32LE(offset + 33);
    offset += 37;
    for (let i = 0; i < links; ++i, offset += 8) {
        connections.push([nodes.length - 1, graph.readUInt32LE(offset)]);
    }
}
assert.equal(offset, graph.length);
const indices = new Map(nodes.map(({ id }, i) => [id, i]));
assert.equal(indices.size, count);
const unique = new Map();
for (const [from, target] of connections) {
    const to = indices.get(target);
    assert.ok(to !== undefined && to !== from);
    const pair = [Math.min(from, to), Math.max(from, to)];
    unique.set(pair.join(','), pair);
}
const edges = [...unique.values()];
const xs = nodes.map(node => node.x);
const ys = nodes.map(node => node.y);
const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };

const factionsTable = await table('ConquerorsFactions');
const ids = factionsTable.strings();
const names = factionsTable.strings(20);
const strongholds = factionsTable.strings(36);
const descriptions = factionsTable.strings(112);
const colors = {
    Ezomyte: ['#5da9e9', '#addbff', '#204b72'],
    Maraketh: ['#e5b54f', '#ffe2a4', '#704814'],
    Karui: ['#e0634f', '#ffb4a8', '#762f26'],
};
const factions = {};
const icons = {
    'icon-bloodmoon': 'factionpanel/4k/iconbloodmoon',
    'icon-templars': 'factionpanel/4k/icontemplars',
    'icon-shield': 'factionpanel/4k/iconshield',
    'icon-castles': '4k/iconfactioncastles',
};
for (const [id, [color, colorSoft, colorDark]] of Object.entries(colors)) {
    const i = ids.indexOf(id);
    assert.ok(strongholds[i] && descriptions[i]);
    const banner = 'banner-' + id.toLowerCase();
    icons[banner] = 'portraits/4k/townportrait' + id.toLowerCase();
    factions[id] = {
        id, name: names[i], stronghold: strongholds[i], description: descriptions[i],
        color, colorSoft, colorDark, crest: '/art/warmap/' + banner + '.webp',
    };
}

const balance = await table('ConquerorsEndgameCastleBalance');
const defensePower = balance.integers(4);
const rarityBonusBps = balance.integers(20);
const castleBalance = balance.integers(0).map((castles, i) => {
    assert.equal(castles, i);
    return { castles, rarityBonusBps: rarityBonusBps[i], defensePower: defensePower[i] };
});
assert.equal(castleBalance.length, 101);

const dx = (bounds.maxX - bounds.minX) * .12;
const dy = (bounds.maxY - bounds.minY) * .12;
const starterTerrain = {
    url: '/art/warmap/starter-terrain.webp',
    minX: bounds.minX - dx, maxX: bounds.maxX + dx,
    minY: bounds.minY - dy, maxY: bounds.maxY + dy,
};
const terrainGrain = '/art/warmap/terrain-grain.webp';
const ground = {};
for (const name of ['grass', 'forest', 'sand', 'swamp', 'incursion', 'breach', 'delirium', 'ritual', 'abyss', 'mountain', 'hills']) {
    const texture = name === 'mountain' ? 'precursorcity/egm_rockmountain02_colour'
        : name === 'hills' ? 'ground/g_egm_hillsvalleys01_normal' : 'ground/g_egm_' + name + '01_colour';
    const file = 'art/models/terrain/worldmap/maps/textures/' + texture + '.dds';
    const dds = await files.tryGetFileContents(file) ?? (await files.getFileContents(file + '.header')).subarray(28);
    assert.equal(Buffer.from(dds.subarray(0, 4)).toString(), 'DDS ');
    ground[name] = Buffer.from(dds).toString('base64');
}
const baked = JSON.parse(execFileSync(process.env.PYTHON ?? 'python', [path.join(import.meta.dirname, 'warmap-terrain.py')], {
    input: JSON.stringify({ ground, nodes, starterTerrain }), windowsHide: true,
}));
const assets = new Map();
for (const [name, limit] of [['starter-terrain', 180000], ['terrain-grain', 35000]]) {
    const bytes = Buffer.from(baked[name], 'base64');
    assert.ok(bytes.length <= limit, name);
    assets.set(name + '.webp', bytes);
}
assets.set('atlas-core.json', Buffer.from(JSON.stringify({ patch, bounds, starterTerrain, terrainGrain, biomes, nodes, edges, factions, castleBalance })));
for (const [name, texture] of Object.entries(icons)) {
    const input = await files.getFileContents('art/textures/interface/2d/2dart/uiimages/ingame/conquerors/' + texture + '.dds');
    const image = execFileSync(process.env.PYTHON ?? 'python', ['-c', [
        'from PIL import Image',
        'import sys, io',
        'image = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGBA")',
        'image.thumbnail((280, 280), Image.Resampling.LANCZOS)',
        'image.save(sys.stdout.buffer, "WEBP", quality=88, method=6)',
    ].join('\n')], { input, windowsHide: true });
    assert.ok(image.length < 40000, name);
    assets.set(name + '.webp', image);
}
const bytes = [...assets.values()].reduce((total, asset) => total + asset.length, 0);
assert.ok(bytes < 615000);
fs.mkdirSync(output, { recursive: true });
for (const [name, content] of assets) fs.writeFileSync(path.join(output, name), content);
console.log(patch, nodes.length, 'nodes,', edges.length, 'edges,', assets.size, 'files,', bytes, 'bytes');
