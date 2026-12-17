import { radius } from './model.js';

export function camera(stage, state, redraw, select) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let orient = new URL(location.href).searchParams.get('orient');
    if (!orient) {
        try { orient = localStorage.getItem('warmap-orient'); } catch {}
    }
    const view = { x: 0, y: 0, zoom: 1, w: 0, h: 0, angle: orient === 'north' ? 0 : Math.PI / 4 };
    let destination, last, fitted = true;
    function rotate(x, y, angle) {
        const c = Math.cos(angle), s = Math.sin(angle);
        return { x: c * x - s * y, y: s * x + c * y };
    }
    function screen(p) {
        const q = rotate(p.x - view.x, p.y - view.y, view.angle);
        return { x: view.w / 2 + q.x * view.zoom, y: view.h / 2 - q.y * view.zoom };
    }
    const offset = (p, z) => rotate((p.x - view.w / 2) / z, (view.h / 2 - p.y) / z, -view.angle);
    function world(p) {
        const q = offset(p, view.zoom);
        return { x: view.x + q.x, y: view.y + q.y };
    }
    const limit = z => Math.max(Math.min(view.w / 80, view.h / 80), Math.min(320, z));
    function focusWorld(x, y, zoom, instant = false) {
        fitted = false;
        destination = { x, y, zoom: limit(zoom) };
        last = performance.now();
        state.hover = null;
        if (instant || motion.matches) {
            Object.assign(view, destination);
            destination = null;
        }
        redraw();
    }
    function fitBounds(points, instant = false) {
        const all = (points ?? [...state.map.castles, ...state.map.nodes]).map(p => rotate(p.x, p.y, view.angle));
        const xs = all.map(p => p.x), ys = all.map(p => p.y);
        const left = Math.min(...xs), right = Math.max(...xs), top = Math.max(...ys), bottom = Math.min(...ys);
        const margin = points && points !== state.map.nodes ? 140 : 64;
        const z = Math.min((view.w - margin) / (right - left), (view.h - margin) / (top - bottom));
        const center = rotate((left + right) / 2, (top + bottom) / 2, -view.angle);
        focusWorld(center.x, center.y, Math.min(90, z), instant);
        fitted = !points;
    }
    function step(time) {
        if (!destination) return false;
        const ease = 1 - Math.exp(-Math.max(1, time - last) / 73);
        last = time;
        for (const key of ['x', 'y', 'zoom']) view[key] += (destination[key] - view[key]) * ease;
        if (motion.matches || (Math.hypot(view.x - destination.x, view.y - destination.y) * view.zoom < 0.25
            && Math.abs(view.zoom - destination.zoom) < 0.02)) {
            Object.assign(view, destination);
            destination = null;
        }
        return !!destination;
    }
    const resize = () => {
        view.w = stage.clientWidth;
        view.h = stage.clientHeight;
        view.dpr = Math.min(2, devicePixelRatio);
        if (fitted && view.w && view.h) fitBounds(null, true);
        redraw();
    };
    new ResizeObserver(resize).observe(stage);
    motion.addEventListener('change', redraw);
    resize();

    const pointers = new Map();
    let start;
    const position = e => {
        const rect = stage.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const hit = p => state.map.hit(world(p), Math.max(13, radius(view.zoom) + 4) / view.zoom, state.starter);
    const midpoint = () => {
        const [a, b = a] = pointers.values();
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    function move(from, to, factor, instant) {
        const fixed = world(from);
        const z = limit(view.zoom * factor);
        const q = offset(to, z);
        focusWorld(fixed.x - q.x, fixed.y - q.y, z, instant);
    }
    stage.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        stage.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, position(e));
        start = pointers.size === 1 ? position(e) : null;
    });
    stage.addEventListener('pointermove', e => {
        const p = position(e);
        if (!pointers.has(e.pointerId)) {
            state.hover = hit(p);
            stage.style.cursor = state.hover ? 'pointer' : 'grab';
            redraw();
            return;
        }
        const before = midpoint();
        pointers.set(e.pointerId, p);
        const after = midpoint();
        if (start && Math.hypot(start.x - p.x, start.y - p.y) > 5) start = null;
        move(before, after, after.span / before.span, true);
    });
    stage.addEventListener('pointerup', e => {
        if (pointers.delete(e.pointerId) && start) select(hit(position(e)));
        start = null;
    });
    stage.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); start = null; });
    stage.addEventListener('pointerleave', () => { state.hover = null; redraw(); });
    stage.addEventListener('wheel', e => {
        e.preventDefault();
        const p = position(e);
        move(p, p, Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0015)), true);
    }, { passive: false });
    stage.addEventListener('dblclick', e => move(position(e), position(e), 2, false));
    const zoom = factor => focusWorld(view.x, view.y, (destination?.zoom ?? view.zoom) * factor);
    stage.addEventListener('keydown', e => {
        const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
        const direction = directions[e.key];
        if (direction) {
            const q = rotate(...direction, -view.angle);
            focusWorld(view.x + q.x * 90 / view.zoom, view.y + q.y * 90 / view.zoom, view.zoom);
        } else if (e.key === '0') fitBounds();
        else if (e.key === 'Escape') select(null);
        else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 0.7 : 1.4);
        else return;
        e.preventDefault();
    });
    const button = document.querySelector('#orient');
    function orientation() {
        button.textContent = view.angle ? 'In-Game (-45°)' : 'North-Up';
        button.setAttribute('aria-pressed', !view.angle);
        document.querySelector('.war-compass').style.transform = 'rotate(' + -view.angle + 'rad)';
    }
    orientation();
    button.onclick = () => {
        view.angle = view.angle ? 0 : Math.PI / 4;
        orientation();
        const url = new URL(location.href);
        if (view.angle) url.searchParams.delete('orient');
        else url.searchParams.set('orient', 'north');
        history.replaceState(null, '', url);
        try { localStorage.setItem('warmap-orient', view.angle ? 'game' : 'north'); } catch {}
        if (fitted) fitBounds(null, true);
        redraw();
    };
    return { view, screen, motion, step, fitBounds, focusWorld, zoom };
}
