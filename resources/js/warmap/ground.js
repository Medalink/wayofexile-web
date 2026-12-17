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
        color = texture(grass,uv).rgb * vec3(1.06,1.15,1.34);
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
    vec3 n = normalize(vec3(normal.x+hill.x,normal.z*.86,normal.y+hill.y));
    float luma = dot(color,vec3(.23,.63,.14));
    float key = max(0.,dot(n,sun));
    float contrast = clamp(.61 + 1.35 * luma, .56, 1.14);
    vec3 ground = mix(color, tint * (.22 + luma * 1.34), .23);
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
layout(location=1) in vec3 owner;
layout(location=2) in vec3 neighbor;
flat out vec3 leftInk, rightInk;
out float side;
flat out float core;
void main(){
    vec4 a = project(vec3(ends.x,0.,-ends.y));
    vec4 b = project(vec3(ends.z,0.,-ends.w));
    vec2 dir = normalize((b.xy/b.w-a.xy/a.w)*lens.xy);
    float end = float(gl_VertexID>>1);
    vec4 p = mix(a,b,end);
    float scale = clamp(camera.z / 24., .36, 1.55);
    float width = owner == neighbor ? max(.8,1.15*scale) : max(6.,12.*scale);
    core = max(.21, 2./width);
    side = (gl_VertexID&1)==1 ? 1. : (neighbor.r == 0. ? 0. : -1.);
    p.xy += (vec2(-dir.y,dir.x)*side*width + dir*(end-.5)*1.4)*p.w/lens.xy;
    gl_Position = p;
    leftInk = owner;
    rightInk = neighbor;
}`;

function rgb(color) {
    const ink = parseInt(color.slice(1), 16);
    return [(ink >> 16) / 255, (ink >> 8 & 255) / 255, (ink & 255) / 255];
}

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
        const owner = rgb(castle.color);
        for (const { a, b } of cell.borders) {
            const neighbor = b.from === 'rim' ? [0, 0, 0] : rgb(b.from.color);
            lines.push(a.x, a.y, b.x, b.y, ...owner, ...neighbor);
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
        flat in vec3 leftInk, rightInk;
        in float side;
        flat in float core;
        out vec4 frag;
        void main() {
            if (leftInk == rightInk) {
                frag = vec4(.047,.082,.122,.65);
                return;
            }
            float d = abs(side);
            vec3 ink = side > 0. ? leftInk : rightInk;
            float heat = rightInk.r == 0. ? 0. : 1.-smoothstep(core/6.,core,d);
            vec3 ember = mix(vec3(1.,.83,.39),vec3(1.,.24,.035),smoothstep(.0,core*(3./7.),d));
            frag = vec4(mix(ink,ember,heat),mix(.78,1.,heat)*(1.-smoothstep(.26,1.,d)));
        }`);
    const cache = new WeakMap(), cells = new Float32Array(400);
    function buffer(sizes, instanced) {
        const vao = gl.createVertexArray(), vbo = gl.createBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        attributes(gl, 0, sizes, instanced);
        return { vao, vbo };
    }
    const ground = buffer([2, 3, 1], false), borders = buffer([4, 3, 3], true);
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
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.lines.length / 10);
        gl.bindVertexArray(null);
    };
}
