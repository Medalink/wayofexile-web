import { project } from './projection.js';
import { sprites } from './sprites.js';

const cycle = n => n - Math.floor(n);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const sparkLimit = 3600;
const hot = c => c.flags.UnderAttack || c.relative_strength < .25;

export function effects(gl, manifest) {
    const { sheets, batch, draw } = sprites(gl, manifest);
    const fog = batch('fog1', 10, 5), mist = batch('fog3', 10, 5);
    const smoke = batch('smoke', 900), fire = batch('flame', 900, 2), torch = batch('torch', 500, 2);
    const glow = batch(null, 2400, 1), embers = batch('embers', 8400), trail = batch('trail', 400);
    const dust = batch('dust', 400), wave = batch('shockwave', 100, 3), blast = batch('explosion', 100, 3);
    const roads = batch(null, 600, 4), troops = batch(null, 1000, 6), sparks = batch(null, sparkLimit, 1);
    const surface = [fog, mist, roads, troops, sparks], sky = [smoke, dust, glow, wave, fire, torch, embers, trail, blast];
    const a = {}, b = {}, point = {};

    function battle(site, view, t) {
        const { x, d, castle: c, siege, phase } = site;
        const flip = phase >= 0;
        const collapse = flip ? Math.max(0, Math.min(1, (phase - .14) * 4, (1 - phase) * 3)) : 0;
        const y = site.y - d * (.44 - .28 * collapse);
        const strength = Math.max(siege, flip ? Math.sin(phase * Math.PI) : 0);
        const count = siege || flip ? 8 : 4;
        const flameStrength = strength * (1 - .6 * collapse);
        for (let i = 0; i < count; i++) {
            const k = cycle(t * .27 + i / count);
            const w = Math.max(12, d * (.32 + k * .58));
            smoke(x + d * (.53*k + .085*Math.sin(i*13)), y - d * (.16 + .77*k), w, w,
                .24 + .18*k, .22 + .18*k, .23 + .19*k, Math.min(1, 8*k)*Math.max(c.relative_strength < .25 ? .48 : 0, strength)*.85, k);
        }
        if (!siege && !flip) return;
        for (let i = 0; i < 10; i++) {
            const px = x + Math.cos(i * 3.81) * d * .21;
            const py = y + Math.sin(i * 3.81) * d * .108;
            const r = Math.max(9, d * (.32 + .11*Math.sin(i*38) + .05*Math.sin(6*t+i)));
            glow(px, py-r*.13, r*1.1, r*1.2, 1, .27, .02, .28*flameStrength);
            const flame = i % 3 ? fire : torch;
            flame(px, py-r*.26, r*1.25, r*1.18, 1,.62,.19,.77*flameStrength, t*.78+i*.36);
        }
        for (let i = 0; i < (54 >> view.quality); i++) {
            const k = cycle(t * (.37+.15*Math.sin(i)) + i*.617);
            const r = Math.max(2, d*(.008+.014*Math.sin(i)**2)*(1-k*.4));
            embers(x+d*(Math.sin(i*22)*.27+k*k*.22+Math.sin(i+7*t)*.023), y-d*(k*.78+.13*Math.sin(i)),
                r,r*1.4,1,.51,.12,(1-k*k)*strength,k);
        }
        if (flip) {
            const p = (phase - .12) / .74;
            if (p > 0 && p < 1) {
                wave(x,site.y,d*3.7,d*2.7,1,.68,.24,.93,p);
                dust(x,site.y,d*2.8,d*1.9,.93,.78,.59,.95,p);
                if (p < .6) blast(x,y,d*2.4,d*2.4,1,.57,.21,2,p/.6);
            }
        }
        if (!siege) return;
        const angle = Math.PI * 2 * (c.relative_strength * (1 - cycle(t * .72)) - .25);
        const radius = site.r + 4;
        glow(site.cx + Math.cos(angle) * radius, site.cy + Math.sin(angle) * radius,
            site.r * .84, site.r * .84, 1, .4, .035, siege);
        let j = 0;
        for (const rival of c.neighbors) {
            if (rival.faction === c.faction) continue;
            const k = cycle(t*.46 + j*.42);
            project(view, rival.x, rival.y, .24, point);
            const dx = point.x - x, dy = point.y - site.y;
            const arc = Math.min(Math.hypot(dx,dy)*.3,d*1.12);
            if (k < .74) {
                const f = k/.74, px = x + dx*(1-f), py = y + (dy+d*.31)*(1-f)-4*arc*f*(1-f);
                const angle = Math.atan2(dy+d*.31+4*arc*(1-2*f),dx);
                const len = Math.max(d*.58,25);
                trail(px+Math.cos(angle)*len*.4,py+Math.sin(angle)*len*.4,len,len*.21,1,.47,.13,siege,0,angle);
                glow(px,py,len*.23,len*.23,1,.53,.09,1.6*siege);
            } else {
                const p = (k-.74)/.26;
                dust(x,y,d*1.15,d*.93,.99,.79,.51,.84*siege,p);
                glow(x,y,d*.8,d*.8,1,.36,.09,(1-p)*siege);
            }
            if (++j === 3) break;
        }
    }

    function frontlines(map, view, t) {
        const scale = Math.min(1, view.zoom / 23);
        let total = 0;
        for (const cell of map.cells) {
            const c = map.byIndex.get(cell.index);
            for (const edge of cell.borders) {
                if (edge.rival === null) continue;
                project(view, edge.a.x, edge.a.y, 0, a);
                project(view, edge.b.x, edge.b.y, 0, b);
                edge.sparks = 0;
                if (Math.max(a.x,b.x)<0 || Math.min(a.x,b.x)>view.w || Math.max(a.y,b.y)<0 || Math.min(a.y,b.y)>view.h) continue;
                edge.intense = hot(c) || hot(map.byIndex.get(edge.rival));
                edge.sparks = Math.min(40, Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/(edge.intense ? 8 : 18)));
                total += edge.sparks;
            }
        }
        const share = Math.min(1, sparkLimit / total) / (1 << view.quality);
        let carry = .5;
        for (const cell of map.cells) {
            for (const edge of cell.borders) {
                if (!edge.sparks) continue;
                carry += edge.sparks * share;
                const count = Math.floor(carry);
                carry -= count;
                if (!count) continue;
                const intense = edge.intense;
                project(view, edge.a.x, edge.a.y, 0, a);
                project(view, edge.b.x, edge.b.y, 0, b);
                for (let i = 0; i < count; i++) {
                    const seed = i*7.14+cell.index*3.73+edge.rival;
                    const k = cycle(seed+t*(.5+.14*Math.sin(seed)));
                    const f = (i+cycle(seed*.683))/count;
                    const x = a.x+(b.x-a.x)*f + k*k*4, y = a.y+(b.y-a.y)*f;
                    const w = (intense ? 6 : 4) * (1-k*.5) * scale;
                    sparks(x,y-k*(intense ? 18 : 9)*scale,w,w*1.4,1,.44,.06,1.35*(1-k*k)*scale);
                }
            }
        }
    }

    function march(map, view) {
        for (const column of map.columns) {
            const { from, to, count } = column;
            project(view, from.block_x, from.block_y, 0, a);
            project(view, to.block_x, to.block_y, 0, b);
            const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy);
            const ink = parseInt(map.byIndex.get(from.index).color.slice(1),16);
            const n = Math.min(10,3+Math.floor(Math.log2(count))), w = clamp(a.scale*.082,2,10);
            const spacing = Math.min(length * .09, w * 1.8);
            const span = spacing * (n-1) / length;
            const angle = Math.atan2(dy,dx);
            roads((a.x+b.x)/2,(a.y+b.y)/2,length,w*2.2,.12,.08,.045,.46,0,angle);
            roads((a.x+b.x)/2,(a.y+b.y)/2,length,w*1.65,.62,.48,.29,.35,0,angle);
            for (let i=0; i<n; i++) {
                const f = map.fraction*(1+span)-i*spacing/length;
                if (f<0 || f>1) continue;
                const x = a.x+dx*f, y = a.y+dy*f;
                const stride = .07 * Math.sin(f*length/w*3.2+i);
                troops(x,y-w*(1.17+stride),w*1.8,w*2.85,(ink>>16)/255,(ink>>8&255)/255,(ink&255)/255,1);
            }
        }
    }

    function below(state, view, time) {
        if (!state.reducedMotion) {
            frontlines(state.map, view, time);
            march(state.map, view);
            for (let i=0;i<10;i+=1+view.quality) {
                const w = Math.min(view.w,view.h*2.1)*(.46+.09*(i%3));
                const x = (i%5)*view.w*.26 + Math.sin(time*.13+i*3.7)*view.w*.115;
                const y = (i<5 ? 0 : view.h) + Math.cos(time*.18+i*9)*view.h*.09;
                const cloud = i%2 ? fog : mist;
                cloud(x,y,w,w*.48,.63,.69,.8,.33);
            }
        }
        const route = state.route;
        if (route || state.selected) {
            const color = parseInt(state.map.data.stats.factions[state.faction]?.color.slice(1) ?? 'fff0ca', 16);
            let previous = route?.points[0] ?? state.selected;
            for (const next of route?.points ?? state.selected.neighbors) {
                if (next === previous) continue;
                project(view,previous.x,previous.y,0,a);
                project(view,next.x,next.y,0,b);
                const dx = b.x-a.x, dy = b.y-a.y, angle = Math.atan2(dy,dx), length = Math.hypot(dx,dy);
                const x = (a.x+b.x)/2, y = (a.y+b.y)/2;
                roads(x,y,length,route ? 10 : 3,.035,.026,.02,.93,0,angle);
                roads(x,y,length,route ? 6 : 1.3,(color>>16)/255,(color>>8&255)/255,(color&255)/255,.95,0,angle);
                if (route) {
                    for (let j=8;j<length;j+=17) roads(a.x+dx*j/length,a.y+dy*j/length,8,2,1,.96,.74,1,0,angle);
                    previous = next;
                }
            }
        }
        draw(view,surface);
    }

    function above(state, view, time) {
        if (state.reducedMotion) return;
        for (const site of state.sites) {
            const { x, y, d, castle: c } = site;
            if (x < -d*2 || y < -d || x>view.w+d*2 || y>view.h+d*2 || site.light<1) continue;
            const t = time+c.index*1.73;
            if (hot(c) || site.siege || site.phase >= 0) battle(site, view, site.phase >= 0 && !site.siege ? site.phase*2 : t);
            const w = clamp(d*.094,4,42);
            project(view,c.x+.16*site.size,c.y-.26*site.size,.48*site.size,point);
            glow(point.x,point.y,w*2,w*2,1,.37,.037,.67+.16*Math.sin(t*7));
            torch(point.x,point.y-w*.26,w,w*1.47,1,.68,.27,.85,t*.8);
        }
        draw(view,sky);
    }
    return { below, above, sheets };
}
