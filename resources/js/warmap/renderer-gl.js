import { effects } from './effects.js';
import { texture } from './gpu.js';
import { fortresses } from './fortresses.js';
import { ground } from './ground.js';

const base = '/art/warmap/';
export async function image(name) {
    const img = new Image();
    img.src = base + name;
    await img.decode();
    return img;
}

export async function rendererGL(gl, manifest, redraw) {
    const files = Object.entries(manifest.files);
    async function load(names) {
        const assets = {};
        await Promise.all(files.map(async ([key, file]) => {
            if (!names.includes(key.split(/[.-]/)[0])) return;
            if (file.kind === 'mesh') assets[key] = await (await fetch(base + key)).arrayBuffer();
            if (file.kind === 'ground' || file.kind === 'material') assets[key] = texture(gl, await image(key));
        }));
        return assets;
    }
    const factions = ['ezomyte', 'maraketh', 'karui'];
    const assets = await load([...factions, 'grass', 'forest', 'sand', 'hills']);
    const models = fortresses(gl, manifest, assets, factions);
    const terrain = ground(gl, assets, models.depth);
    const fx = effects(gl, manifest);
    let pending = true, props = true;
    async function loadProps() {
        const names = ['construction', 'catapult', 'tent'];
        Object.assign(assets, await load(names));
        models.install(names);
        redraw();
    }
    function loadEffects() {
        const names = ['fog1', 'fog3', 'smoke', 'torch', 'flame', 'embers', 'dust', 'shockwave', 'explosion', 'trail'];
        Promise.allSettled(names.map(async name => {
            fx.sheets[name] = texture(gl, await image(name + '.webp'));
        })).then(redraw);
    }
    return (state, view, time, changed) => {
        if (changed) models.update(state.sites, view);
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.clearColor(.028, .043, .061, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        terrain(state, view, time);
        fx.below(state, view, time);
        models.draw(view, time);
        fx.above(state, view, time);
        if (props) {
            props = false;
            requestAnimationFrame(() => loadProps().catch(error => console.warn('Siege art unavailable', error)));
        }
        if (pending && !state.reducedMotion) {
            pending = false;
            requestAnimationFrame(loadEffects);
        }
    };
}
