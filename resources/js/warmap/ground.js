import { attributes, bind, program, projection, shade } from './gpu.js';

const surface = shade + `
uniform sampler2D grass, forest, sand, grassN, forestN, sandN, hills;
uniform float time;
in vec2 world;
in vec3 center;
flat in vec4 owners;
out vec4 frag;

vec3 soil(float id, vec2 uv, vec2 hill) {
    vec3 color, normal, tint;
    if (id < .5) {
        color = texture(grass,uv).rgb;
        normal = normalAt(grassN,uv);
        tint = vec3(60.,126.,189.)/255.;
    } else if (id < 1.5) {
        color = texture(sand,uv).rgb * vec3(.64,.57,.51);
        normal = normalAt(sandN,uv);
        tint = vec3(255.,215.,112.)/255.;
    } else {
        color = texture(forest,uv).rgb;
        normal = normalAt(forestN,uv);
        tint = vec3(149.,188.,54.)/255.;
    }
    vec3 n = normalize(vec3(normal.x+hill.x*1.25,normal.z*.64,normal.y+hill.y*1.25));
    float luma = dot(color,vec3(.23,.63,.14));
    float key = max(0.,dot(n,sun));
    float contrast = clamp(.61 + 1.35 * luma, .56, 1.14);
    vec3 ground = mix(color * vec3(.88,.94,1.07), tint * (.22 + luma * 1.34), .49);
    return ground * (vec3(.49,.53,.6)+key*vec3(1.04,.94,.85)) * contrast;
}

void main() {
    vec2 p = vec2(world.x,-world.y);
    vec2 uv = p * .26;
    vec2 hill = normalAt(hills,p*.093).xy;
    vec3 color = soil(owners.x,uv,hill);
    float radius = length(world-center.xy);
    if (owners.x != owners.y) {
        float d = radius/center.z - owners.z;
        color = mix(color,soil(owners.y,uv,hill),1.-smoothstep(-.06,.06,d));
        color += vec3(1.,.67,.23)*exp(-abs(d)*48.);
    }
    float contact = 1.-.91*pow(max(0.,1.-pow(radius/(owners.w*.82),2.)),2.);
    float cloud = texture(hills,p*.045+time*vec2(.006,.003)).r;
    float sky = .59+.41*cloud+.15*hill.x;
    float shadow = sunlight(vec3(p.x,0.,p.y));
    frag = vec4(color * sky * (.42+.58*shadow) * contact,1.);
}`;

const border = projection + `
layout(location=0) in vec4 ends;
layout(location=1) in vec4 ink;
out vec3 color;
out float side;
flat out float contested;
void main(){
    vec4 a = project(vec3(ends.x,0.,-ends.y));
    vec4 b = project(vec3(ends.z,0.,-ends.w));
    vec2 dir = normalize((b.xy/b.w-a.xy/a.w)*lens.xy);
    float end = float(gl_VertexID>>1);
    side = float(gl_VertexID&1)*2.-1.;
    vec4 p = mix(a,b,end);
    p.xy += (vec2(-dir.y,dir.x)*side + dir*(end-.5)*.45)*ink.w*p.w/lens.xy;
    gl_Position = p;
    color = ink.rgb;
    contested = float(ink.w > 3.);
}`;

function geometry(map) {
    const points = [], lines = [];
    for (let slot = 0; slot < map.cells.length; slot++) {
        const cell = map.cells[slot];
        const castle = map.byIndex.get(cell.index);
        function point(p) {
            points.push(p.x, p.y, castle.x, castle.y, cell.reach, slot);
        }
        for (const polygon of cell.parts) {
            for (let i = 2; i < polygon.length; i++) {
                point(polygon[0]);
                point(polygon[i - 1]);
                point(polygon[i]);
            }
        }
        for (const { a, b, color, width, rival } of cell.borders) {
            const ink = parseInt(color.slice(1), 16);
            lines.push(a.x, a.y, b.x, b.y, (ink >> 16) / 255, (ink >> 8 & 255) / 255, (ink & 255) / 255,
                rival === null ? width : 9);
        }
    }
    return { points: new Float32Array(points), lines: new Float32Array(lines) };
}

export function ground(gl, assets, depth) {
    const terrain = program(gl, projection + `
        layout(location=0) in vec2 position;
        layout(location=1) in vec3 site;
        layout(location=2) in float castle;
        uniform vec4 cells[100];
        flat out vec4 owners;
        out vec3 center;
        out vec2 world;
        void main(){
            world = position;
            center = site;
            owners = cells[int(castle)];
            gl_Position = project(vec3(world.x,0.,-world.y));
        }`, surface);
    const edges = program(gl, border, `
        in vec3 color;
        in float side;
        flat in float contested;
        out vec4 frag;
        void main() {
            float d = abs(side);
            frag = contested > .5 ? vec4(mix(vec3(1.,.64,.085),vec3(.97,.165,.005),smoothstep(.07,.28,d)),1.-smoothstep(.16,.94,d))
                : vec4(color,.65);
        }`);
    const cache = new WeakMap(), cells = new Float32Array(400);
    function buffer(sizes, instanced) {
        const vao = gl.createVertexArray(), vbo = gl.createBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        attributes(gl, 0, sizes, instanced);
        return { vao, vbo };
    }
    const ground = buffer([2, 3, 1], false), borders = buffer([4, 4], true);
    const textures = ['grass', 'forest', 'sand', 'grassN', 'forestN', 'sandN', 'hills'].map(name =>
        [name, assets[name.replace('N', '') + (name.endsWith('N') || name === 'hills' ? '-normal' : '-albedo') + '.webp']]);
    let current, shape;
    return (state, view, time) => {
        if (current !== state.map.cells) {
            current = state.map.cells;
            if (!cache.has(current)) cache.set(current, geometry(state.map));
            shape = cache.get(current);
            gl.bindBuffer(gl.ARRAY_BUFFER, ground.vbo);
            gl.bufferData(gl.ARRAY_BUFFER, shape.points, gl.STATIC_DRAW);
            gl.bindBuffer(gl.ARRAY_BUFFER, borders.vbo);
            gl.bufferData(gl.ARRAY_BUFFER, shape.lines, gl.STATIC_DRAW);
        }
        for (let slot = 0; slot < state.sites.length; slot++) {
            const site = state.sites[slot], i = slot * 4;
            cells[i] = site.from;
            cells[i + 1] = site.team;
            cells[i + 2] = site.wipe;
            cells[i + 3] = site.size;
        }
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(ground.vao);
        const u = terrain(view);
        gl.uniform4fv(u.cells, cells);
        gl.uniform1f(u.time, time);
        for (let i = 0; i < textures.length; i++) bind(gl, u[textures[i][0]], i, textures[i][1]);
        bind(gl, u.depth, 7, depth);
        gl.drawArrays(gl.TRIANGLES, 0, shape.points.length / 6);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(borders.vao);
        edges(view);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.lines.length / 8);
        gl.bindVertexArray(null);
    };
}
