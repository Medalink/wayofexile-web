import { outerRadius } from './cells.js';

export function lens(view, enabled) {
    view.sin = enabled ? .76604444 : 1;
    view.cos = enabled ? .64278761 : 0;
    view.stretch = enabled ? Math.max(1, Math.min(view.w < 540 ? 1.85 : 1.45, (view.h - 90) * 2.9 / view.w)) : 1;
    view.focal = Math.max(950, view.w * 2.4, view.h * 2);
}

export function fit(view, points) {
    const { w, h, sin, cos } = view;
    const pad = points ? 76 : w < 540 ? 16 : 36;
    const top = points ? 88 : w < 540 ? 54 : 35;
    const bottom = points ? 78 : w < 540 ? 67 : 72;
    const min = points ? Math.min(...points.map(p => p.y)) : 0;
    const max = points ? Math.max(...points.map(p => p.y)) : outerRadius;
    const left = points ? Math.min(...points.map(p => p.x)) : -outerRadius;
    const right = points ? Math.max(...points.map(p => p.x)) : outerRadius;
    const depth = max - min;
    const yScale = sin * view.stretch;
    const projected = depth * (yScale - (h / 2 - top) * cos / view.focal);
    const scale = Math.min(90, (w - 2 * pad) / (right - left), (h - top - bottom) / projected);
    const near = points ? depth / 2 : Math.min((h / 2 - bottom) / (scale * yScale), depth / 2 + (top - bottom) / (2 * scale * yScale) + 1);
    const zoom = scale / (1 + scale * near * cos / view.focal);
    return { x: (left + right) / 2, y: min + near, zoom, perspective: cos ? zoom / view.focal : 0 };
}

export function project(v, x, y, height, target) {
    const dy = y - v.y;
    const k = v.zoom / Math.max(.05, 1 + (dy * v.cos - height * v.sin) * v.perspective);
    target.x = v.w / 2 + (x - v.x) * k;
    target.y = v.h / 2 - (dy * v.sin * v.stretch + height * v.cos) * k;
    target.scale = k;
    return target;
}

export function offset(v, p, zoom) {
    const dy = v.h / 2 - p.y;
    const inv = 1 / (v.sin * v.stretch - dy * v.cos / Math.max(v.focal, zoom * 6));
    return { x: (p.x - v.w / 2) * v.sin * v.stretch * inv / zoom, y: dy * inv / zoom };
}
