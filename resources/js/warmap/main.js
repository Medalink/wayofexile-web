import { buildMap, matches } from './model.js';
import { replay } from './replay.js';
import { planner } from './planner.js';
import { camera } from './camera.js';
import { rendererGL } from './renderer-gl.js';
import { renderer2D } from './renderer-2d.js';
import { overlay } from './overlay.js';
import { freshness, panels, showTab, standings } from './hud.js';

const $ = selector => document.querySelector(selector);
const stage = $('.war-stage');

function segments(state) {
    const result = state.map.edges.map(({ a, b, kind }) => {
        const focus = a === state.selected || b === state.selected;
        const active = state.visible.has(a) || state.visible.has(b);
        const style = focus ? 3 : { allied: 0, contested: 1, frontierStub: 2 }[kind];
        const tint = focus ? '#cbf4ff' : kind === 'contested' ? '#ffd3a7' : a.color;
        return { a, b, style, tint, alpha: active ? [.63,.91,.57,1][style] : .16 };
    });
    const points = state.route?.points ?? [];
    for (let i = 1; i < points.length; i++) {
        result.push({ a: points[i - 1], b: points[i], style: 4, tint: '#ffdf75', alpha: 1 });
    }
    return result;
}

function renderer(redraw, atlas) {
    const canvas = $('#terrain');
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) return renderer2D(canvas, atlas, redraw);
    let draw;
    function fallback() {
        const replacement = canvas.cloneNode();
        canvas.replaceWith(replacement);
        draw = renderer2D(replacement, atlas, redraw);
        redraw();
    }
    try {
        draw = rendererGL(gl, atlas, redraw);
        canvas.addEventListener('webglcontextlost', fallback, { once: true });
    } catch (error) {
        console.warn('Using Canvas2D for the Atlas', error);
        fallback();
    }
    return (...args) => draw(...args);
}

function start(atlas, initial) {
    const state = {
        map: buildMap(atlas, initial), faction: '', account: '', anchorIndex: null, filters: new Set(),
        starter: true, selected: null, hover: null,
    };
    let frame, inView = true;
    function redraw() {
        if (!frame && inView) frame = requestAnimationFrame(render);
    }
    const draw = renderer(redraw, atlas);
    const labels = overlay($('#labels'), redraw);
    const cam = camera(stage, state, redraw, point => select(point, false));
    new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        redraw();
    }).observe(stage);

    function render(time) {
        frame = null;
        if (!inView) return;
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
        const animated = !cam.motion.matches;
        draw(state, v, animated ? time / 1000 : 0, cam.screen);
        labels(state, v, cam.screen);
        const visible = c => {
            const p = cam.screen(c);
            return p.x > -45 && p.x < v.w + 45 && p.y > -45 && p.y < v.h + 45;
        };
        if (moving || animated && (state.route?.points.some(visible)
            || state.map.castles.some(c => c.flags.UnderAttack && visible(c)))) redraw();
    }

    function update() {
        state.plan = planner(state.map, state.faction, state.account, state.anchorIndex);
        state.route = state.plan.planAttack(state.selected?.index);
        state.visible = new Set(state.map.castles.filter(c => matches(c, $('#castle-search').value, state.filters)));
        state.segments = segments(state);
        panels(state);
        redraw();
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

    function load(map, reset) {
        state.map = map;
        state.hover = null;
        if (reset || !map.byIndex.has(state.anchorIndex)) state.anchorIndex = null;
        state.selected = !reset ? map.byIndex.get(state.selected?.index) : null;
        state.selected ??= map.byIndex.get(map.data.stats.hotspots[0]?.index);
        standings(map);
        update();
        if (reset) cam.fitBounds(null, true);
    }
    const timeline = replay(state, load);
    let pending = false;
    async function refresh(slug) {
        if (pending) return;
        timeline.close();
        pending = true;
        $('#replay').disabled = true;
        $('#refresh').disabled = true;
        $('.war-switch').setAttribute('aria-busy', 'true');
        $('#updated').textContent = 'Updating…';
        try {
            const response = await fetch('/api/v1/public/warmap?league=' + slug, { cache: 'no-store' });
            if (!response.ok) throw Error();
            const data = await response.json();
            load(buildMap(atlas, data), slug !== state.map.data.league.slug);
            const url = new URL(location.href);
            url.searchParams.set('league', slug);
            history.replaceState(null, '', url);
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
            update();
            showTab('attack');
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
        if (button.role === 'tab') showTab(button.getAttribute('aria-controls'));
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
    $('#castle-search').oninput = update;
    $('#castle-search').onkeydown = e => {
        if (e.key === 'Enter' && state.visible.size) select([...state.visible][0], true);
    };
    $('#refresh').onclick = () => refresh(state.map.data.league.slug);
    $('#collapse').onclick = () => expand($('#intel').hidden);
    $('#starter').onclick = () => {
        state.starter = !state.starter;
        $('#starter').setAttribute('aria-pressed', state.starter);
        if (!state.starter && state.selected?.landmark) select(null, false);
        redraw();
    };
    $('#fit').onclick = () => cam.fitBounds();
    $('#camp').onclick = () => {
        if (!state.starter) $('#starter').click();
        cam.fitBounds(state.map.nodes);
    };
    $('#zoom-in').onclick = () => cam.zoom(1.5);
    $('#zoom-out').onclick = () => cam.zoom(1 / 1.5);
    setInterval(() => { if (!pending && !state.replaying) freshness(state.map.data); }, 60000);
    load(state.map, true);
}

try {
    const response = await fetch('/art/warmap/atlas-core.json');
    if (!response.ok) throw Error();
    const atlas = await response.json();
    for (const el of document.querySelectorAll('.war-tools, .war-workspace, #refresh, #replay')) el.hidden = false;
    start(atlas, JSON.parse($('#warmap-data').textContent));
} catch (error) {
    $('#updated').textContent = 'Atlas unavailable. Reload to retry.';
    console.error(error);
}
