import { effects } from './effects.js';
import { texture } from './gpu.js';
import { fortresses } from './fortresses.js';
import { ground } from './ground.js';

const base = '/art/warmap/';
export async function asset(name) {
    const response = await fetch(base + name);
    if (!response.ok) throw Error(name + ' returned ' + response.status);
    return response;
}

export async function image(name) {
    const img = new Image();
    img.src = base + name;
    await img.decode();
    return img;
}

export async function rendererGL(gl, manifest, redraw, current) {
    const files = Object.entries(manifest.files);
    async function load(names) {
        const assets = {};
        await Promise.all(files.map(async ([key, file]) => {
            if (!names.includes(key.split(/[.-]/)[0])) return;
            if (file.kind === 'mesh') assets[key] = await (await asset(key)).arrayBuffer();
            if (file.kind === 'ground' || file.kind === 'material') {
                const source = await image(key);
                if (current()) assets[key] = texture(gl, source, file.kind === 'ground');
            }
        }));
        return assets;
    }
    const factions = ['ezomyte', 'maraketh', 'karui'];
    const assets = await load([...factions, 'grass', 'forest', 'sand', 'hills']);
    if (!current()) return;
    const models = fortresses(gl, manifest, assets, factions);
    const terrain = ground(gl, assets, models.depth);
    const fx = effects(gl, manifest);
    let pending = true, props = true, loading = 0;
    function defer(task) {
        loading++;
        requestAnimationFrame(async () => {
            try {
                await task();
            } catch (error) {
                console.warn('War Map art unavailable', error);
            } finally {
                loading--;
                if (current()) redraw();
            }
        });
    }
    async function loadProps() {
        const names = ['construction', 'catapult', 'tent'];
        Object.assign(assets, await load(names));
        if (!current()) return;
        models.install(names);
    }
    function loadEffects(names) {
        return Promise.allSettled(names.map(async name => {
            const source = await image(name + '.webp');
            if (current()) fx.sheets[name] = texture(gl, source);
        }));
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
            defer(loadProps);
            defer(() => loadEffects(['fog1', 'fog3']));
        }
        if (pending && !state.reducedMotion) {
            pending = false;
            defer(() => loadEffects(['smoke', 'torch', 'flame', 'embers', 'dust', 'shockwave', 'explosion', 'trail']));
        }
        return loading === 0;
    };
}
