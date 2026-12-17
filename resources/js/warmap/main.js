import { matches } from './model.js';
import { replay } from './replay.js';
import { planner } from './planner.js';
import { camera } from './camera.js';
import { rendererGL } from './renderer-gl.js';
import { renderer2D } from './renderer-2d.js';
import { overlay } from './overlay.js';
import { freshness, panels, showTab, standings } from './hud.js';

const $ = selector => document.querySelector(selector);
const stage = $('.war-stage');

function renderer(redraw) {
    const canvas = $('#territory');
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: false });
    if (!gl) return renderer2D(canvas);
    let draw;
    function fallback() {
        const replacement = canvas.cloneNode();
        canvas.replaceWith(replacement);
        draw = renderer2D(replacement);
        redraw();
    }
    try {
        draw = rendererGL(gl);
        canvas.addEventListener('webglcontextlost', fallback, { once: true });
    } catch (error) {
        console.warn('Using Canvas2D for the War Map', error);
        fallback();
    }
    return (...args) => draw(...args);
}

function start(initial) {
    const state = {
        map: null, faction: '', account: '', anchorIndex: null, filters: new Set(),
        selected: null, hover: null,
    };
    let frame, inView = true;
    function redraw() {
        if (!frame && inView && !document.hidden) frame = requestAnimationFrame(render);
    }
    const draw = renderer(redraw);
    const labels = overlay($('#labels'), redraw);
    const cam = camera(stage, state, redraw, point => select(point, false));
    new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        if (!inView) timeline.suspend();
        redraw();
    }).observe(stage);

    function render(time) {
        frame = null;
        if (!inView || document.hidden) return;
        timeline.step(time);
        const moving = cam.step(time);
        const v = cam.view;
        if (!v.w || !v.h) return;
        for (const canvas of stage.children) {
            const width = Math.round(v.w * v.dpr), height = Math.round(v.h * v.dpr);
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
            }
        }
        draw(state.map, v);
        labels(state, v, cam.screen);
        if (moving) redraw();
    }

    function update(rendering = false) {
        state.plan = planner(state.map, state.faction, state.account, state.anchorIndex);
        state.route = state.plan.planAttack(state.selected?.index);
        state.visible = new Set(state.map.castles.filter(c => matches(c, $('#castle-search').value, state.filters)));
        panels(state);
        if (!rendering) redraw();
    }

    function expand(open) {
        $('#intel').hidden = !open;
        $('#collapse').setAttribute('aria-expanded', open);
        $('#collapse').textContent = open ? 'Hide panel' : 'Show panel';
    }

    function select(point, fly, tab = 'inspect') {
        state.selected = point;
        state.hover = null;
        expand(true);
        showTab(tab);
        update();
        if (tab === 'inspect') $('#inspect').scrollTop = 0;
        if (!fly || !point) return;
        if (matchMedia('(max-width: 960px)').matches) $('.war-map').scrollIntoView({ block: 'start' });
        if (state.route) cam.fitBounds(state.route.points);
        else cam.focusWorld(point.x, point.y, 65);
    }

    function load(map, reset = false, rendering = false) {
        state.map = map;
        state.hover = reset ? null : map.byIndex.get(state.hover?.index) ?? null;
        if (reset || (!state.replaying && !map.byIndex.has(state.anchorIndex))) state.anchorIndex = null;
        const selection = reset ? map.data.stats.hotspots[0]?.index : state.selected?.index;
        state.selected = map.byIndex.get(selection);
        standings(map);
        update(rendering);
        if (reset) cam.fitBounds(null, true);
    }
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
        const { league, filter, faction, owner, pin, castle } = button.dataset;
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
            update();
        }
        if (pin !== undefined) {
            state.anchorIndex = state.anchorIndex === Number(pin) ? null : Number(pin);
            showTab('attack');
            update();
            $('#attack').scrollTop = 0;
        }
        if (owner) {
            $('#castle-search').value = owner;
            update();
            cam.fitBounds(state.visible.size ? [...state.visible] : null);
        }
        if (castle !== undefined) {
            const tab = button.closest('#targets') && !button.closest('.war-brief') ? 'attack' : 'inspect';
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
    $('#my-account').oninput = e => { state.account = e.target.value; update(); };
    $('#castle-search').oninput = () => update();
    $('#castle-search').onkeydown = e => {
        if (e.key === 'Enter' && state.visible.size) select([...state.visible][0], true);
    };
    $('#refresh').onclick = () => refresh(state.map.data.league.slug);
    $('#collapse').onclick = () => expand($('#intel').hidden);
    $('#fit').onclick = () => cam.fitBounds();
    $('#zoom-in').onclick = () => cam.zoom(1.5);
    $('#zoom-out').onclick = () => cam.zoom(1 / 1.5);
    setInterval(() => { if (!pending && !state.replaying) freshness(state.map.data); }, 60000);
}

try {
    for (const el of document.querySelectorAll('.war-tools, .war-workspace, #refresh, #replay')) el.hidden = false;
    start(JSON.parse($('#warmap-data').textContent));
} catch (error) {
    $('#updated').textContent = 'War Map unavailable. Reload to retry.';
    console.error(error);
}
