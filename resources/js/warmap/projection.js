export const bounds = { left: -24.5, right: 24.5, near: -2.5, far: 23.5 };

export function lens(view, enabled) {
    view.focal = Math.max(600, view.w * 1.24);
    if (view.fitStretch && enabled === !!view.cos) return;
    const pitch = 33 * Math.PI / 180;
    view.sin = enabled ? Math.sin(pitch) : 1;
    view.cos = enabled ? Math.cos(pitch) : 0;
    view.stretch = enabled ? 1.7 : 1;
    view.fitStretch = view.stretch;
}

export function fit(view, points) {
    const { w, h, sin, cos } = view;
    const small = w < 540;
    const pad = points ? 76 : small ? 11 : 25;
    let top = Math.max(view.top + 12, !cos ? 24 : small ? 86 : 102);
    let bottom = view.bottom + 8;
    const min = points ? Math.min(...points.map(p => p.y)) : bounds.near;
    const max = points ? Math.max(...points.map(p => p.y)) : bounds.far;
    const left = points ? Math.min(...points.map(p => p.x)) : bounds.left;
    const right = points ? Math.max(...points.map(p => p.x)) : bounds.right;
    const depth = max - min;
    const maxScale = points && !view.top ? 90 : 49;
    let widthScale = Math.min(maxScale, (w - 2 * pad) / (right - left));
    if (points) {
        if (cos) view.fitStretch = view.stretch = 1.7;
        const flagClearance = cos ? 3.3 : 1.75;
        const baseClearance = 1.65;
        widthScale = Math.min(widthScale, (h - view.top - view.bottom - 30) / (depth * sin * view.stretch + flagClearance + baseClearance));
        top = view.top + 18 + flagClearance * widthScale;
        bottom = view.bottom + 12 + baseClearance * widthScale;
    }
    const height = Math.max(points ? 0 : 70, h - top - bottom);
    const perspective = (h / 2 - top) * cos / view.focal;
    if (cos && !points) {
        view.fitStretch = view.stretch = Math.min(small ? 4.1 : 2.2, Math.max(1, (height / (depth * widthScale) + perspective) / sin));
    }
    const vertical = sin * view.stretch;
    const scale = depth ? Math.min(widthScale, height / (depth * (vertical - perspective))) : widthScale;
    const nearLimit = (h / 2 - bottom) / (scale * vertical);
    const farLimit = depth - (h / 2 - top) * (1 + depth * scale * cos / view.focal) / (scale * vertical);
    const near = (nearLimit + farLimit) / 2;
    const zoom = scale / (1 + scale * near * cos / view.focal);
    if (!points) view.fitZoom = zoom;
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
