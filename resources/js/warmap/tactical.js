export const colors = ['#83c9ed', '#f1bc77', '#b7da81'];
const background = '#161515', white = '#fff4e1', weak = '#ff9686', flip = '#d5b8f4';
const labels = { weak: 'Weak', siege: 'Siege', flip: 'Flipped' };
const offsets = [0, -1, 1];

function arrow(ctx, from, to, state) {
    const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx,dy);
    if (length < 44 || from.light < 1 || to.light < 1) return;
    for (const site of state.sites) {
        const t = Math.max(.29, Math.min(.72, ((site.cx - from.x) * dx + (site.cy - from.y) * dy) / (length * length)));
        if (Math.hypot(site.cx - from.x - t * dx, site.cy - from.y - t * dy) < site.r + 3) return;
    }
    for (const box of state.plates) {
        const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
        const t = Math.max(.29, Math.min(.72, ((x - from.x) * dx + (y - from.y) * dy) / (length * length)));
        const px = from.x + t * dx, py = from.y + t * dy;
        if (box.left - 4 < px && box.right + 4 > px && box.top - 4 < py && box.bottom + 4 > py) return;
    }
    ctx.save();
    ctx.translate(from.x, from.y);
    ctx.rotate(Math.atan2(dy,dx));
    const end = length * .72, width = Math.min(8, length*.1);
    ctx.beginPath();
    ctx.moveTo(length*.29, -width*.23);
    ctx.lineTo(end-1.1*width, -width*.23);
    ctx.lineTo(end-1.3*width, -width*.76);
    ctx.lineTo(end,0);
    ctx.lineTo(end-1.3*width,width*.76);
    ctx.lineTo(end-1.1*width,width*.23);
    ctx.lineTo(length*.29,width*.23);
    ctx.closePath();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = background;
    ctx.stroke();
    ctx.fillStyle = colors[from.castle.team];
    ctx.fill();
    ctx.restore();
}

function fits(state, left, top, right, bottom, site) {
    for (const box of state.plates) {
        if (left < box.right+3 && right > box.left-3 && bottom > box.top-3 && top < box.bottom+3) return false;
    }
    for (const other of state.sites) {
        if (site === other) continue;
        if (left < other.cx+other.r && right > other.cx-other.r && top < other.cy+other.r*.7 && bottom > other.cy-other.r*.7) return false;
        if (left < other.x+5 && right > other.x-5 && top < other.y+5 && bottom > other.y-8) return false;
    }
    return true;
}

function badge(ctx, mark, x, y, width) {
    const { type, castle, rank } = mark;
    ctx.fillStyle = background;
    if (type === 'weak' && !rank) {
        ctx.beginPath();
        ctx.moveTo(x-6,y-4);
        ctx.lineTo(x+6,y-4);
        ctx.lineTo(x,y+6);
        ctx.closePath();
        ctx.strokeStyle = background;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.fillStyle = weak;
        ctx.fill();
        return;
    }
    ctx.fillRect(x-width/2,y-10,width,20);
    ctx.fillStyle = type === 'rank' ? colors[castle.team] : type === 'flip' ? flip : weak;
    ctx.fillText(rank ? '#' + castle.index : labels[type], x, y);
}

function plate(ctx, mark, x, top, title) {
    const { castle, rank, type } = mark;
    const ink = colors[castle.team], health = castle.relative_strength < .25 ? weak : ink;
    const label = labels[type] ?? (rank ? 'Strength rank ' + rank : '');
    const left = x-73;
    ctx.fillStyle = background;
    ctx.fillRect(left, top, 146, 34 + (title ? 21 : 0));
    let y = top + 12;
    if (title) {
        ctx.fillStyle = white;
        ctx.fillText(castle.account,x,y,136);
        y += 21;
    }
    ctx.fillStyle = ink;
    ctx.fillText('#'+castle.index,left+22,y);
    ctx.fillStyle = health;
    ctx.fillText(Math.round(castle.relative_strength*100)+'%',left+66,y);
    ctx.fillStyle = white;
    ctx.textAlign = 'right';
    ctx.fillText(castle.commanders.toLocaleString(),left+139,y);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#534e48';
    ctx.fillRect(left+6,y+13,134,4);
    ctx.fillStyle = health;
    ctx.fillRect(left+6,y+13,134*castle.relative_strength,4);
    if (label) {
        ctx.fillStyle = type === 'rank' ? ink : type === 'flip' ? flip : weak;
        const width = rank ? 140 : 68;
        ctx.fillRect(x-width/2,y+22,width,20);
        ctx.fillStyle = background;
        ctx.fillText(label,x,y+32);
    }
}

function place(ctx, state, view, mark, close) {
    const { castle, rank, type } = mark;
    const site = state.sites[castle.slot];
    if (site.light < 1 || site.x < 0 || site.x > view.w || site.y < 0 || site.y > view.h) return;
    const small = view.w < 540;
    if (small && !close) {
        if (rank !== 1) return;
        ctx.beginPath();
        ctx.ellipse(site.x,site.y,site.d*.57,site.d*.27,0,0,Math.PI*2);
        ctx.lineWidth = 3;
        ctx.strokeStyle = background;
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = colors[castle.team];
        ctx.stroke();
        return;
    }
    const title = close && (castle === state.selected || castle.commanders >= 100);
    const width = close ? 146 : rank ? 38 : type === 'weak' ? 14 : 64;
    const height = close ? 34 + (title ? 21 : 0) + (rank || labels[type] ? 20 : 0) : width === 14 ? 14 : 20;
    const limit = view.h - (small ? 104 : 60);
    for (const side of offsets) {
        const x = Math.round(site.cx + side*(site.r+width/2+3));
        const bottom = Math.round(site.cy + (side ? height/2 : -site.r*.77-3));
        const top = bottom - height, left = x-width/2, right = x+width/2;
        if (top < 5 || bottom > limit || left < 4 || right > view.w-4) continue;
        if (!close && top < 105 && (left < 323 || right > view.w-240)) continue;
        if (!fits(state,left,top,right,bottom,site)) continue;
        const box = site.box ??= {};
        box.left = left;
        box.right = right;
        box.top = top;
        box.bottom = bottom;
        box.castle = castle;
        state.plates.push(box);
        if (close) plate(ctx,mark,x,top,title);
        else badge(ctx,mark,x,bottom-height/2,width);
        return;
    }
    if (type === 'flip' || type === 'siege') {
        const radius = site.r + 2;
        ctx.beginPath();
        ctx.arc(site.cx, site.cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = background;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = type === 'flip' ? flip : weak;
        ctx.lineWidth = 2.5;
        ctx.stroke();
    }
}

export function tactical(ctx, state, view) {
    const { marks, arrows } = state.map.tactics;
    const close = view.zoom > 49;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '650 14px system-ui';
    if (close && state.selected) {
        const selected = marks.find(mark => mark.castle === state.selected);
        if (selected) place(ctx,state,view,selected,true);
    }
    for (const mark of marks) {
        if (close ? mark.castle === state.selected : mark.type === 'castle') continue;
        place(ctx,state,view,mark,close);
    }
    if (view.w >= 540 || close) {
        for (const { castle, target, value } of arrows) {
            if (close || value > .5) arrow(ctx,state.sites[castle.slot],state.sites[target.slot],state);
        }
    }
    ctx.restore();
}
