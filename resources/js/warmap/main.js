import { eligibility } from './eligibility.js';
import { copyText, describeCastleLocation } from './finder.js';
import { matches, preferences } from './model.js';
import { replay } from './replay.js';
import { planner } from './planner.js';
import { camera } from './camera.js';
import { layout } from './scene.js';
import { rendererGL, image, asset } from './renderer-gl.js';
import { renderer2D } from './renderer-2d.js';
import { overlay } from './overlay.js';
import { freshness, panels, showTab, standings } from './hud.js';

const $ = selector => document.querySelector(selector);
const stage = $('.war-stage');

function renderer(cam, redraw) {
    const canvas = $('#territory'), flat = $('#flat'), toggle = $('#perspective');
    const art = {}, labels = overlay($('#labels')), fallback = renderer2D(flat, art);
    const summary = $('#tactical-summary'), leaders = $('#leaders');
    let draw, narrow, enabled = true, version = 0;
    try { enabled = localStorage.getItem('warmap-view') !== '2D'; } catch {}
    function switchView() {
        const tilted = !!draw && enabled;
        toggle.setAttribute('aria-pressed', tilted);
        toggle.disabled = !draw;
        flat.hidden = !!draw;
        canvas.hidden = !draw;
        cam.perspective(tilted);
    }
    toggle.onclick = () => {
        enabled = !enabled;
        switchView();
        try { localStorage.setItem('warmap-view', enabled ? '3D' : '2D'); } catch {}
    };
    function loadSprites() {
        if (art.sprites) return;
        art.sprites = [];
        Promise.allSettled(['grass', 'sand', 'forest'].map(name => image(name + '-albedo.webp'))).then(results => {
            art.soils = results.map(result => result.value);
            redraw();
        });
        ['ezomyte', 'maraketh', 'karui'].forEach(async (name, i) => {
            try {
                art.sprites[i] = await image(name + '-512.webp');
                redraw();
            } catch {}
        });
    }
    function fallbackView(error) {
        if (error) console.warn('Using Canvas2D for the War Map', error);
        version++;
        draw = null;
        loadSprites();
        switchView();
    }
    async function load() {
        const token = ++version;
        try {
            const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, failIfMajorPerformanceCaveat: true });
            if (gl) {
                const bits = gl.getParameter(gl.DEPTH_BITS);
                cam.view.flagBias = bits < 24 ? 8 / (2 ** bits - 1) : 0;
                const current = () => token === version && !gl.isContextLost();
                const manifest = await (await asset('manifest.json')).json();
                const scene = await rendererGL(gl, manifest, redraw, current, fallbackView);
                if (!current()) return;
                draw = scene;
                switchView();
                return;
            }
        } catch (error) {
            if (token === version) fallbackView(error);
            return;
        }
        if (token === version) fallbackView();
    }
    canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        fallbackView();
    });
    canvas.addEventListener('webglcontextrestored', load);
    load();
    let ambience = 0, lastTime, ready = false;
    function prepare(time) {
        if (cam.measure(time, ready)) fallbackView();
    }
    function render(state, view, time, changed) {
        if (changed) {
            layout(state, view);
            const compact = view.w <= 720;
            if (compact !== narrow) leaders.open = !compact;
            narrow = compact;
            summary.hidden = !state.tactics || view.zoom > 49 || !!state.route || !!state.plan.anchor || !state.sites.length;
        }
        if (!state.paused) ambience += (time - (lastTime ?? time)) / 1000;
        else if (!state.frozen) ambience = state.map.time % 600;
        lastTime = state.paused ? null : time;
        ready = draw?.(state, view, state.reducedMotion ? 0 : ambience, changed);
        if (!draw && changed) fallback(state, view);
        if (changed) labels(state, view, cam.screen, !draw);
        return draw && state.sites.length && !state.reducedMotion && !state.paused;
    }
    return { prepare, render };
}

function start(initial) {
    const prefs = preferences();
    const state = {
        map: null, faction: prefs.faction, account: prefs.account, anchorIndex: null, filters: new Set(), visible: new Set(),
        selected: null, selectedIndex: null, hover: null, sites: [], plates: [], labels: [], tactics: true,
    };
    $('#my-account').value = state.account;
    try { state.tactics = localStorage.getItem('warmap-tactics') !== 'off'; } catch {}
    $('#tactics').setAttribute('aria-pressed', state.tactics);
    $('#tactics').onclick = () => {
        state.tactics = !state.tactics;
        $('#tactics').setAttribute('aria-pressed', state.tactics);
        try { localStorage.setItem('warmap-tactics', state.tactics ? 'on' : 'off'); } catch {}
        standings(state.map, state.tactics);
        redraw();
    };
    $('#filters').onclick = () => {
        const tools = $('.war-tools');
        tools.hidden = !tools.hidden;
        $('#filters').setAttribute('aria-expanded', !tools.hidden);
    };
    let frame, inView = true, dirty = true;
    function redraw() {
        dirty = true;
        schedule();
    }
    function schedule() {
        if (!frame && inView && !document.hidden) frame = requestAnimationFrame(render);
    }
    const table = $('.war-map');
    function measureHeader() {
        const top = table.getBoundingClientRect().top + scrollY;
        table.style.setProperty('--map-top', top + 'px');
    }
    const header = new ResizeObserver(measureHeader);
    for (const row of document.querySelectorAll('.top, .war-header, .war-stats, .war-tools')) header.observe(row);
    document.fonts.addEventListener('loadingdone', measureHeader);
    const cam = camera(stage, state, redraw, point => select(point, false));
    const scene = renderer(cam, redraw);
    new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        if (!inView) timeline.suspend();
        redraw();
    }).observe(stage);

    function render(time) {
        frame = null;
        if (!inView || document.hidden) return;
        const before = state.map;
        timeline.step(time);
        scene.prepare(time);
        const moving = cam.step(time);
        const v = cam.view;
        if (!v.w || !v.h) return;
        if (dirty) for (const canvas of stage.children) {
            const scale = canvas.id === 'territory' ? v.samples : v.dpr;
            const width = Math.round(v.w * scale), height = Math.round(v.h * scale);
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
            }
        }
        const changed = dirty || state.map !== before;
        dirty = false;
        if (scene.render(state, v, time, changed)) schedule();
        if (moving) redraw();
    }

    function update(rendering = false) {
        if (!rendering || state.faction || state.plan?.castles !== state.map.castles) {
            state.plan = planner(state.map, state.faction, state.account, state.anchorIndex);
            if (!state.plan.anchor && state.anchorIndex != null) {
                state.anchorIndex = null;
                if (!state.replaying) prefs.save(state);
            }
        }
        state.route = state.plan.planAttack(state.selected?.index);
        const query = $('#castle-search').value;
        state.visible.clear();
        for (const castle of state.map.castles) {
            if (!query && !state.filters.size || matches(castle, query, state.filters)) state.visible.add(castle);
        }
        panels(state);
        if (!rendering) redraw();
    }

    function expand(open) {
        $('#intel').hidden = !open;
        $('#collapse').setAttribute('aria-expanded', open);
        $('#collapse').textContent = open ? 'Hide panel' : 'Show panel';
    }

    function select(point, fly, tab = 'inspect') {
        state.selectedIndex = point?.index;
        state.selected = point;
        state.hover = null;
        expand(true);
        showTab(tab);
        update();
        if (tab === 'inspect') $('#inspect').scrollTop = 0;
        if (!fly || !point) return;
        if (matchMedia('(max-width: 960px)').matches) $('.war-map').scrollIntoView({ block: 'start' });
        if (state.route) cam.fitBounds(state.route.points);
        else cam.fitBounds([point]);
    }

    function findCastles() {
        const [only] = state.visible;
        select(state.visible.size === 1 ? only : null, false);
        if (state.visible.size) cam.fitBounds([...state.visible]);
        if (matchMedia('(max-width: 960px)').matches) {
            $(state.visible.size === 1 ? '.war-map' : '#intel').scrollIntoView({ block: 'start' });
        }
    }

    function load(map, reset = false, rendering = false) {
        state.map = map;
        state.hover = reset ? null : map.byIndex.get(state.hover?.index) ?? null;
        if (!state.replaying) {
            const pin = prefs.anchors.get(map.data.league.slug);
            state.anchorIndex = pin?.index ?? null;
            if (pin && map.byIndex.get(pin.index)?.faction !== pin.faction) {
                state.anchorIndex = null;
                prefs.save(state);
            }
        }
        if (reset) state.selectedIndex = map.data.stats.hotspots[0]?.index;
        state.selected = map.byIndex.get(state.selectedIndex);
        standings(map, state.tactics);
        update(rendering);
        if (reset) cam.fitBounds(null, true);
    }
    expand(matchMedia('(max-width: 960px)').matches);
    const timeline = replay(state, initial, load, redraw);
    document.addEventListener('visibilitychange', () => {
        timeline.suspend();
        redraw();
    });
    let pending = false;
    async function refresh(slug) {
        if (pending) return;
        pending = true;
        $('#replay').disabled = true;
        $('#refresh').disabled = true;
        $('.war-switch').setAttribute('aria-busy', 'true');
        delete $('#updated').dataset.key;
        $('#updated').textContent = 'Updating…';
        try {
            const response = await fetch('/api/v1/public/warmap?league=' + slug, { cache: 'no-store' });
            if (!response.ok) throw Error();
            const data = await response.json();
            timeline.replace(data, slug !== state.map.data.league.slug);
        } catch {
            $('#updated').textContent = 'Update failed. Try again.';
        } finally {
            pending = false;
            $('#replay').disabled = false;
            $('.war-switch').removeAttribute('aria-busy');
            $('#refresh').disabled = false;
        }
    }

    $('.war').addEventListener('click', event => {
        const button = event.target.closest('button, [data-league]');
        if (!button) return;
        const { league, filter, faction, owner, pin, castle, copy, plan } = button.dataset;
        if (league) {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            return refresh(league);
        }
        if (filter) {
            if (state.filters.has(filter)) state.filters.delete(filter);
            else state.filters.add(filter);
            button.setAttribute('aria-pressed', state.filters.has(filter));
            update();
        }
        if (faction !== undefined) {
            state.faction = faction;
            prefs.save(state);
            update();
        }
        if (pin !== undefined) {
            const start = state.map.byIndex.get(Number(pin));
            if (!eligibility(start, state.faction, state.map).canPin) return;
            state.anchorIndex = state.plan.anchor === start ? null : start.index;
            if (!state.replaying) prefs.save(state);
            showTab('attack');
            update();
            $('#attack').scrollTop = 0;
        }
        if (copy && state.selected) {
            const location = describeCastleLocation(state.selected, state.map, state.plan);
            return copyText(copy === 'owner' ? location.ownerText : location.directionsText, button, $('#copy-fallback'));
        }
        if (plan !== undefined && state.selected) {
            select(state.selected, true, 'attack');
            $('#attack').scrollTop = 0;
            return;
        }
        if (owner) {
            $('#castle-search').value = owner;
            update();
            findCastles();
        }
        if (castle !== undefined) {
            const tab = button.matches('#targets .war-row') ? 'attack' : 'inspect';
            select(state.map.byIndex.get(Number(castle)), true, tab);
            if (tab === 'attack') $('#attack').scrollTop = 0;
        }
        if (button.role === 'tab') {
            showTab(button.getAttribute('aria-controls'));
            panels(state);
        }
    });
    $('.war-tabs').addEventListener('keydown', event => {
        const tabs = [...event.currentTarget.children];
        const index = tabs.indexOf(event.target);
        const next = { ArrowRight: (index + 1) % 3, ArrowLeft: (index + 2) % 3, Home: 0, End: 2 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        tabs[next].click();
        tabs[next].focus();
    });
    $('#my-account').oninput = e => {
        state.account = e.target.value;
        prefs.save(state);
        update();
    };
    $('#castle-search').oninput = () => update();
    $('#castle-search').onkeydown = e => {
        if (e.key === 'Enter' && !e.isComposing) findCastles();
    };
    $('#refresh').onclick = () => refresh(state.map.data.league.slug);
    $('#collapse').onclick = () => {
        expand($('#intel').hidden);
        panels(state);
    };
    $('#fit').onclick = cam.fitVisible;
    $('#zoom-in').onclick = () => cam.zoom(1.5);
    $('#zoom-out').onclick = () => cam.zoom(1 / 1.5);
    setInterval(() => { if (!pending && !state.replaying) freshness(state.map.data); }, 60000);
}

try {
    for (const el of document.querySelectorAll('.war-workspace, #refresh, #replay, #filters, #tactics, #collapse')) el.hidden = false;
    start(JSON.parse($('#warmap-data').textContent));
} catch (error) {
    $('#updated').textContent = 'War Map unavailable. Reload to retry.';
    console.error(error);
}
