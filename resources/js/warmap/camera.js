import { bounds, fit, lens, project, offset } from './projection.js';

export function camera(stage, state, redraw, select) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const view = { quality: 0, flagBias: 0, x: 0, y: 0, zoom: 1, w: 0, h: 0, sin: 1, cos: 0, perspective: 0 };
    let destination, last, fitted = true, fitPoints;
    function screen(p) {
        return project(view, p.x, p.y, 0, {});
    }
    function world(p) {
        const q = offset(view, p, view.zoom);
        return { x: view.x + q.x, y: view.y + q.y };
    }
    const limit = z => Math.max(Math.min(view.w / 80, view.h / 80), Math.min(320, z));
    function constrain(p) {
        const margin = .25 * Math.min(view.w, view.h / view.stretch) / p.zoom;
        p.x = Math.max(bounds.left - margin, Math.min(bounds.right + margin, p.x));
        p.y = Math.max(bounds.near - margin, Math.min(bounds.far + margin, p.y));
    }
    function focusWorld(x, y, zoom, instant = false) {
        fitted = false;
        destination = { x, y, zoom: limit(zoom) };
        constrain(destination);
        moveTo(instant);
    }
    function moveTo(instant) {
        last = performance.now();
        state.hover = null;
        if (instant || motion.matches) {
            Object.assign(view, destination);
            destination = null;
        }
        redraw();
    }
    function fitBounds(points, instant = false) {
        const stretch = view.stretch;
        const { x, y, zoom } = fit(view, points);
        fitted = true;
        fitPoints = points;
        destination = { x, y, zoom, stretch: view.stretch, fitStretch: view.fitStretch };
        view.stretch = view.fitStretch = stretch;
        moveTo(instant);
    }
    function fitVisible() {
        fitBounds(state.visible.size && state.visible.size < state.map.castles.length ? [...state.visible] : null);
    }
    function perspective(enabled) {
        lens(view, enabled);
        if (fitted) fitBounds(fitPoints, true);
        redraw();
    }
    function step(time) {
        if (!destination) return false;
        const ease = 1 - Math.exp(-Math.max(1, time - last) / 73);
        last = time;
        view.x += (destination.x - view.x) * ease;
        view.y += (destination.y - view.y) * ease;
        view.zoom += (destination.zoom - view.zoom) * ease;
        if (fitted) view.stretch = view.fitStretch += (destination.fitStretch - view.fitStretch) * ease;
        if (motion.matches || (Math.hypot(view.x - destination.x, view.y - destination.y) * view.zoom < 0.25
            && (!fitted || Math.abs(view.fitStretch - destination.fitStretch) < .001)
            && Math.abs(view.zoom - destination.zoom) < 0.02)) {
            Object.assign(view, destination);
            destination = null;
        }
        return !!destination;
    }
    const summary = stage.parentElement.querySelector('#tactical-summary');
    const footer = stage.parentElement.querySelector('.war-footer');
    const leaders = summary.querySelector('#leaders');
    let listOpen = leaders.open;
    function sampling() {
        const cap = 2 - .5 * view.quality;
        view.dpr = Math.min(cap, devicePixelRatio);
        view.samples = Math.max(1, Math.min(cap, Math.sqrt(3000000 / (view.w * view.h))));
    }
    const resize = () => {
        const rect = stage.getBoundingClientRect();
        const listChanged = view.top > 0 && listOpen !== leaders.open;
        listOpen = leaders.open;
        view.top = summary.hidden ? 0 : summary.getBoundingClientRect().bottom - rect.top;
        view.bottom = rect.bottom - footer.getBoundingClientRect().top;
        view.w = stage.clientWidth;
        view.h = stage.clientHeight;
        sampling();
        lens(view, !!view.cos);
        if (fitted && view.w && view.h) {
            fitBounds(fitPoints, !listChanged);
        } else {
            constrain(view);
            if (destination) constrain(destination);
        }
        redraw();
    };
    let resolution, pixelRatio;
    function watchResolution() {
        resolution?.removeEventListener('change', watchResolution);
        pixelRatio = devicePixelRatio;
        resolution = matchMedia('(resolution: ' + pixelRatio + 'dppx)');
        resolution.addEventListener('change', watchResolution);
        resize();
    }
    let lastFrame, startTime, frames, worst, slowWindows;
    function measure(time, ready) {
        if (!ready || state.paused || state.reducedMotion) {
            lastFrame = undefined;
            return;
        }
        const previous = lastFrame;
        lastFrame = time;
        if (previous === undefined || time - previous > 3000) {
            startTime = time + 1000;
            slowWindows = frames = worst = 0;
            return;
        }
        if (previous < startTime) {
            if (time >= startTime) startTime = time;
            return;
        }
        const gap = time - previous;
        frames++;
        worst = Math.max(worst, gap);
        const elapsed = time - startTime;
        if (elapsed < 1000) return;
        const threshold = view.quality === 2 ? 80 : 20;
        const slow = frames === 1 || elapsed - worst > threshold * (frames - 1);
        slowWindows = slow ? slowWindows + 1 : 0;
        if (slowWindows === 2) {
            if (view.quality === 2) return true;
            view.quality++;
            slowWindows = 0;
            sampling();
            redraw();
        }
        startTime = time;
        frames = worst = 0;
    }
    const viewport = new ResizeObserver(resize);
    for (const element of [stage, summary, footer]) viewport.observe(element);
    document.fonts.addEventListener('loadingdone', resize);
    setInterval(() => {
        if (!document.hidden && pixelRatio !== devicePixelRatio) watchResolution();
    }, 1000);
    motion.addEventListener('change', redraw);
    watchResolution();

    const pointers = new Map();
    let start;
    const position = e => {
        const rect = stage.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    function hit(p) {
        let best = Infinity, result = null;
        for (const site of state.sites) {
            const base = Math.hypot(p.x - site.x, p.y - site.y);
            const flag = Math.hypot(p.x - site.cx, p.y - site.cy);
            const score = Math.min(base, flag);
            if (score < best && (base <= Math.max(12, site.d * .55) || flag <= Math.max(10, site.r))) {
                best = score;
                result = site.castle;
            }
        }
        if (!result) {
            for (const box of state.plates) {
                if (p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom) return box.castle;
            }
        }
        return result;
    }
    const midpoint = () => {
        const [a, b = a] = pointers.values();
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    function move(from, to, factor, instant) {
        const fixed = world(from);
        const z = limit(view.zoom * factor);
        const q = offset(view, to, z);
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
        } else if (e.key === '0') fitVisible();
        else if (e.key === 'Escape') select(null);
        else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 0.7 : 1.4);
        else return;
        e.preventDefault();
    });
    return { view, screen, step, measure, perspective, fitBounds, fitVisible, zoom };
}
