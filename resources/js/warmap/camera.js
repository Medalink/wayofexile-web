import { outerRadius } from './cells.js';
import { radius } from './model.js';

export function camera(stage, state, redraw, select) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const view = { x: 0, y: 0, zoom: 1, w: 0, h: 0 };
    let destination, last, fitted = true;
    function screen(p) {
        return { x: view.w / 2 + (p.x - view.x) * view.zoom, y: view.h / 2 - (p.y - view.y) * view.zoom };
    }
    const offset = (p, z) => ({ x: (p.x - view.w / 2) / z, y: (view.h / 2 - p.y) / z });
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
        if (!points) {
            const top = 23, bottom = 67;
            const zoom = Math.min((view.w - 30) / (2 * outerRadius), (view.h - top - bottom) / outerRadius);
            focusWorld(0, outerRadius / 2 + (top - bottom) / (2 * zoom), zoom, instant);
            fitted = true;
            return;
        }
        const xs = points.map(p => p.x), ys = points.map(p => p.y);
        const left = Math.min(...xs), right = Math.max(...xs), top = Math.max(...ys), bottom = Math.min(...ys);
        const z = Math.min((view.w - 140) / (right - left), (view.h - 140) / (top - bottom));
        focusWorld((left + right) / 2, (top + bottom) / 2, Math.min(90, z), instant);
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
    const hit = p => state.map.hit(world(p), Math.max(13, radius(view.zoom) + 4) / view.zoom);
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
            const castle = hit(p);
            if (state.hover === castle) return;
            state.hover = castle;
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
            focusWorld(view.x + direction[0] * 90 / view.zoom, view.y + direction[1] * 90 / view.zoom, view.zoom);
        } else if (e.key === '0') fitBounds();
        else if (e.key === 'Escape') select(null);
        else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 0.7 : 1.4);
        else return;
        e.preventDefault();
    });
    return { view, screen, step, fitBounds, focusWorld, zoom };
}
