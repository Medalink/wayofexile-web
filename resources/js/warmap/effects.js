import { hot } from './scene.js';
import { project } from './projection.js';
import { sprites } from './sprites.js';

const cycle = n => n - Math.floor(n);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const inks = [[.055,.49,.91], [.98,.48,.055], [.42,.78,.08]];

export function effects(gl, manifest) {
    const { sheets, batch, draw } = sprites(gl, manifest);
    const flags = batch(null, 100, 7), scorch = batch(null, 600, 5);
    const smoke = batch('smoke', 900), fire = batch('flame', 900, 2), torch = batch('torch', 500, 2);
    const glow = batch(null, 2400, 1), embers = batch('embers', 8400), trail = batch('trail', 400);
    const dust = batch('dust', 400), wave = batch('shockwave', 100, 3), blast = batch('explosion', 100, 3);
    const roads = batch(null, 600, 4), troops = batch(null, 1000, 6), sparks = batch(null, 3600, 1);
    const surface = [scorch, roads, troops, sparks], sky = [smoke, dust, wave, embers, trail, blast];
    const fixtures = [glow, fire, torch, flags];
    const a = {}, b = {}, point = {};

    function battle(site, view, t) {
        const { x, d, castle: c, siege, phase, depth } = site;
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
            glow(px, py-r*.13, r*1.1, r*1.2, 1, .27, .02, .28*flameStrength,0,0,depth);
            const flame = i % 3 ? fire : torch;
            flame(px, py-r*.26, r*1.25, r*1.18, 1,.62,.19,.77*flameStrength, t*.78+i*.36,0,depth);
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
                glow(px,py,len*.23,len*.23,1,.53,.09,1.6*siege,0,0,depth);
            } else {
                const p = (k-.74)/.26;
                dust(x,y,d*1.15,d*.93,.99,.79,.51,.84*siege,p);
                glow(x,y,d*.8,d*.8,1,.36,.09,(1-p)*siege,0,0,depth);
            }
            if (++j === 3) break;
        }
    }

    function frontlines(state, view, time) {
        for (let slot = 0; slot < state.frontCount; slot++) {
            const { x, y, width, intense, seed, angle } = state.fronts[slot];
            scorch(x,y,width*1.44,width*.73,.119,.077,.045,intense ? .68 : .41,seed,angle);
            if (state.reducedMotion) continue;
            const count = (intense ? 12 : 4) >> view.quality;
            for (let i = 0; i < count; i++) {
                const k = cycle(seed + i * .37 + time * (.67 + .11 * Math.sin(i)));
                const r = Math.min(intense ? 6 : 4.6, width*.13) * (1 - k*.68);
                const step = Math.sin(i*3.78+seed) * width * .22;
                sparks(x+step*Math.cos(angle)+k*k*6, y+step*Math.sin(angle)-k*width*.29,
                    r,r*1.22,1,.56,.16,(intense ? 2.1 : 1.6)*(1-k*k));
            }
            for (let j = 0; j < (intense ? 4 : 2); j++) {
                const k = cycle(time*.29 + seed + j*(intense ? .25 : .5));
                const size = width * (.54 + k * 1.09);
                smoke(x+width*k*.47, y-width*k*.85, size,size,.57,.51,.45,
                    (intense ? .72 : .5)*Math.sin(k*Math.PI),k);
            }
        }
    }

    function patrols(map, view, time) {
        if (view.zoom < 15) return;
        for (const castle of map.castles) {
            if (!castle.commanders) continue;
            for (const other of castle.neighbors) {
                if (other.index <= castle.index || castle.team !== other.team || !other.commanders) continue;
                if (view.zoom < 34 && castle.commanders + other.commanders < 55) continue;
                project(view,castle.x,castle.y,0,a);
                project(view,other.x,other.y,0,b);
                const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy);
                const x = (a.x+b.x)/2, y = (a.y+b.y)/2;
                if (x < -length || y < -length || x > view.w+length || y > view.h+length) continue;
                const w = Math.min(10,a.scale*.087);
                roads(x,y,length,w*1.6,.49,.34,.19,.43,0,Math.atan2(dy,dx));
                const ink = inks[castle.team];
                for (let j = 0; j < 3; j++) {
                    const angle = (time/8 + castle.index*.618 + other.index*.382 - j*.045)*Math.PI*2;
                    const f = .5 - .44*Math.cos(angle);
                    const lane = Math.sin(angle)*w*.67;
                    const px = a.x+dx*f-lane*dy/length, py = a.y+dy*f+lane*dx/length;
                    troops(px,py-w*(1.32+.1*Math.sin(time*12.57+j*3)),w*2,w*3.1,ink[0],ink[1],ink[2],1);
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
        frontlines(state, view, time);
        if (!state.reducedMotion) {
            patrols(state.map, view, time);
            march(state.map, view);
        }
        draw(view,surface);
    }

    function above(state, view, time) {
        for (const site of state.sites) {
            const { x, y, d, castle: c, depth } = site;
            if (x < -d*2 || y < -d || x>view.w+d*2 || y>view.h+d*2) continue;
            const ink = inks[site.phase >= 0 && site.phase < .4 ? site.from : site.team];
            const wFlag = site.r * 2;
            flags(site.cx,site.cy+wFlag*.18,wFlag,wFlag*1.34,ink[0],ink[1],ink[2],site.light,c.index*.61+time*2.094,0,site.flagDepth);
            if (state.reducedMotion || site.light < 1) continue;
            const t = time+c.index*1.73;
            if (hot(c) || site.siege || site.phase >= 0) battle(site, view, site.phase >= 0 && !site.siege ? site.phase*2 : t);
            if (d > 28 && c.commanders) {
                const size = clamp(d*.085, 3, 18);
                const px = site.x - d*.4, py = site.y + d*.22;
                glow(px,py,size*2.7,size*1.7,1,.38,.045,.64,0,0,depth);
                fire(px,py-size*.6,size*1.58,size*2.2,1,.72,.26,1.1,t,0,depth);
            }
            const w = clamp(d*.14,4,42);
            project(view,c.x+.16*site.size,c.y-.26*site.size,.48*site.size,point);
            glow(point.x,point.y,w*2,w*2,1,.37,.037,.67+.16*Math.sin(t*7),0,0,depth);
            torch(point.x,point.y-w*.26,w,w*1.47,1,.68,.27,.85,t*.8,0,depth);
        }
        draw(view,sky);
        draw(view,fixtures,true);
    }
    return { below, above, sheets };
}
