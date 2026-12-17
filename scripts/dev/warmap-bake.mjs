import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const patch = '1.0.0.5';
const bundles = process.env.POE2_BUNDLES ?? 'F:/SteamLibrary/steamapps/common/Path of Exile 2/Bundles2';
const toolkit = process.env.POE2_TREE_ART ?? 'E:/Dev/poe2-tree-art';
const resolve = createRequire(path.resolve(toolkit, 'package.json')).resolve;
const load = name => import(pathToFileURL(resolve('pathofexile-dat/' + name + '.js')));
const { getFileInfo, readIndexBundle, decompressSliceInBundle, decompressedBundleSize } = await load('bundles');
const { readDatFile, readColumn } = await load('dat');
const { parseSpriteIndex } = await load('sprites');

function index(file, sha256, padding = 0) {
    const source = fs.readFileSync(path.join(bundles, file));
    assert.equal(createHash('sha256').update(source).digest('hex'), sha256, file + ' requires PoE2 ' + patch);
    const size = decompressedBundleSize(source);
    const data = Buffer.alloc(size + padding);
    decompressSliceInBundle(source, 0, data.subarray(0, size));
    return readIndexBundle(data);
}

const base = index('_.index.bin', '9602bed98e9179312edc077a0920d33fc4bb345caf34ca7cfb77f8a6d275f983');
const high = index('_.index.high.bin', 'ba1a1b4ecaec9b365ce7e8f0d6d043be00b945030d336ea509a641813e4afb1c', 4);

function read(name) {
    const info = ix => getFileInfo(name, ix.bundlesInfo, ix.filesInfo);
    const location = info(high) ?? info(base);
    assert.ok(location, name);
    const out = Buffer.alloc(location.size);
    decompressSliceInBundle(fs.readFileSync(path.join(bundles, location.bundle)), location.offset, out);
    return out;
}

function table(name) {
    const data = readDatFile('.datc64', read('data/balance/' + name + '.datc64'));
    const column = (offset, type) => readColumn({ offset, type }, data);
    return {
        text: offset => column(offset, { string: {} }),
        key: offset => column(offset, { key: { foreign: true } }),
        number: offset => column(offset, { integer: { size: 4, unsigned: true } }),
    };
}

const names = table('ConquerorsFactions');
const identity = table('EndgameMapContentVisualIdentity');
const colours = table('Colours');
const factions = {};
for (const id of ['Ezomyte', 'Maraketh', 'Karui', 'Vampire']) {
    const row = names.text(0).indexOf(id);
    const name = names.text(20)[row];
    const colour = names.key(44)[row];
    const icon = identity.text(8)[identity.text(0).indexOf('ConquerorsCastle' + id)];
    factions[name] = {
        id, name, stronghold: names.text(36)[row] || null, description: names.text(112)[row] || null,
        atlas: icon.split('Crown')[1],
        tableColor: '#' + Buffer.from([8, 12, 16].map(offset => colours.number(offset)[colour])).toString('hex'),
    };
}

const images = {};
function texture(name, source, rect) {
    images[name] = { data: read(source).toString('base64'), rect };
    return name;
}

const sprites = new Map(parseSpriteIndex(read('Art/UIImages1.txt')).map(sprite => [sprite.name, sprite]));
function sprite(name, key) {
    const source = sprites.get('Art/2DArt/UIImages/InGame/' + key);
    assert.ok(source, key);
    const { spritePath, left, top, width, height } = source;
    return texture(name, spritePath, [left, top, width, height]);
}

const markers = [];
const chrome = [];
const atlas = 'AtlasScreen/AtlasIconContent/AtlasIcon';
const panel = 'Conquerors/FactionPanel/4K/';
for (const { name, atlas: color } of Object.values(factions)) {
    markers.push(sprite('crown' + color, atlas + 'ContentCrown' + color));
    if (color === 'Red') continue;
    markers.push(sprite('attack' + color, atlas + 'ContentAttack' + color));
    chrome.push(sprite('title' + name, panel + 'PanelTitleBar' + name));
}
markers.push(sprite('cow', atlas + 'ContentCoW'));
markers.push(sprite('castle', 'Conquerors/Notifications/4K/NotificationIconCastle'));
for (const icon of ['Bloodmoon', 'Templars', 'Shield']) markers.push(sprite(icon.toLowerCase(), panel + 'Icon' + icon));
for (const type of ['', 'Advanced', 'Special', 'Passive', 'Corruption', 'Archon', 'Abyss']) {
    markers.push(sprite('frame' + type, atlas + 'Frame' + type));
}
for (const part of ['BottomLeft', 'BottomRight', 'Bottom', 'Left', 'Right', 'TopLeft', 'TopRight']) {
    chrome.push(sprite('frame' + part, 'CustomBorderFrames/CustomFrameConquerors' + part));
}
for (const part of ['Left', 'Middle', 'Right']) {
    chrome.push(sprite('title' + part, 'CustomBorderFrames/CustomTitleConquerors' + part));
}
chrome.push(sprite('divider', '4K/Divider'), sprite('worldDivider', '4K/WorldPanelDivider'),
    sprite('infoDivider', 'WorldMap/InfoPanelDivider'), sprite('questDivider', 'QuestMap/4K/QuestMapPanelDivider'));

const world = 'art/models/terrain/worldmap/maps/';
const models = {};
function mesh(name, file, angle) {
    const header = read(file + '.header');
    const materials = [];
    let offset = 77;
    for (let i = 0; i < header.readUInt32LE(69); i++) {
        const count = header.readUInt32LE(offset);
        const first = header.readUInt32LE(offset + 4);
        const length = header.readUInt32LE(offset + 8);
        offset += 16;
        const path = header.toString('utf8', offset, offset + length);
        offset += length;
        offset += 8 + header.readUInt32LE(offset);
        const material = JSON.parse(read(path).toString('utf16le').trim());
        const params = material.graphinstances.flatMap(graph => graph.custom_parameters ?? []);
        const maps = Object.fromEntries(params.map(param => [param.name, param.parameters[0]?.path]));
        const label = name + (i || '');
        const albedo = texture(label + '-albedo', maps.AlbedoMetallic ?? maps.AlbedoTransparency ?? maps.AlbedoTransparency_TEX);
        const normal = texture(label + '-normal', maps.NormalOcclusionGloss ?? maps.NormalGlossAO_TEX);
        materials.push({ path, first, count, albedo, normal, cutout: !maps.AlbedoMetallic });
    }
    models[name] = {
        source: file, angle, materials, data: read(file).toString('base64'),
        bounds: Array.from({ length: 6 }, (_, i) => header.readFloatLE(16 + 4 * i)),
    };
}

const pins = world + 'decorations/leagues/conquerors/';
for (const [id, angle] of Object.entries({ ezomyte: 136, maraketh: 130, karui: 122, construction: 32 })) {
    mesh(id, pins + id + '/egm_' + id + '_fortress.fmt', angle);
}
mesh('catapult', pins + 'general/egmcatapult_01.fmt', 135);
mesh('tent', pins + 'ezomyte/ezomytetentcluster02.fmt', 135);
mesh('brazier', 'art/models/terrain/leagues/conquerors/doodads/castles/vampire/vampirebrazier_01.fmt', 32);

const ground = {};
for (const biome of ['grass', 'forest', 'sand', 'swamp', 'rock']) {
    const stem = world + 'textures/' + (biome === 'rock' ? 'precursorcity/egm_rockmountain02' : 'ground/g_egm_' + biome + '01');
    ground[biome] = {
        albedo: texture(biome + '-albedo', stem + '_colour.dds'),
        normal: texture(biome + '-normal', stem + '_normal.dds'),
    };
}
ground.hills = { normal: texture('hills-normal', world + 'textures/ground/g_egm_hillsvalleys01_normal.dds') };

const effects = {};
const particles = 'art/particles/monster_particles/';
function effect(name, source, grid = 1, blend = 'additive') {
    texture(name, source + '.dds');
    effects[name] = { source, grid: Array.isArray(grid) ? grid : [grid, grid], blend };
}
effect('torch', 'art/particles/fxlib/fire_sim/fire_torch_01_7x7', 7);
effect('flame', 'art/microtransactions/on_kill/pillarofflame/texture/flame_6x6_col', 6);
effect('smoke', particles + 'act3_four/chimera/tex/smoke_8x8_dxt5', 8, 'alpha');
effect('embers', particles + 'act2_four/mastadonboss/textures/embers01_5x5', 5);
effect('sparks', particles + 'atlasofworldsbosses/crimsonpriest/textures/sparks01_5x5_dxt5', 5);
effect('dust', particles + 'league_legion/maraketh/boss/fx/dustimpact_8x8_dxt5', 8, 'alpha');
effect('shockwave', particles + 'league_blight/suicide_explosion/shockwave01_8x8_dxt5', 8);
effect('explosion', particles + 'atlasofworlds/theelder/lightningguardian/skillfx/lightning_strike/explosion02_25x1_add', [16, 1]);
effect('trail', particles + 'league_legion/eternalempire/epicburningarrow/flamingarrow/beam_trail_dxt1');
effect('fog1', 'art/textures/interface/gallows/desert/fog01_colour', 1, 'alpha');
effect('fog2', 'art/textures/interface/gallows/forest/fog02_colour', 1, 'alpha');
effect('fog3', 'art/models/interface/gallowscharacterselection/gallowtextures/fog03_colour', 1, 'alpha');
effect('fog4', 'art/models/interface/gallowscharacterselection/citytextures/fog04_colour', 1, 'alpha');

execFileSync(process.env.PYTHON ?? 'python', ['-B', path.join(import.meta.dirname, 'warmap-bake.py')], {
    input: JSON.stringify({ patch, images, factions, markers, chrome, models, ground, effects }),
    windowsHide: true, stdio: ['pipe', 'inherit', 'inherit'],
});
