import { wilderness } from './wilderness.js';
import { attributes, bind, program, projection, shade } from './gpu.js';

const surface = shade + `
uniform sampler2D grass, forest, sand, grassN, forestN, sandN, hills;
uniform float time;
in vec2 world;
in vec3 center;
in float coverage;
flat in vec4 owners;
out vec4 frag;

vec3 soil(float id, vec2 uv, vec2 hill) {
    vec3 color, normal, tint;
    if (id < .5) {
        color = texture(grass,uv).rgb * vec3(1.27,1.27,1.23);
        normal = normalAt(grassN,uv);
        tint = vec3(.51,.61,.62);
    } else if (id < 1.5) {
        color = texture(sand,uv).rgb * vec3(.99,.90,.78);
        normal = normalAt(sandN,uv);
        tint = vec3(.91,.69,.39);
    } else {
        color = texture(forest,uv).rgb * vec3(.88,1.23,.86);
        normal = normalAt(forestN,uv);
        tint = vec3(.43,.67,.21);
    }
    vec3 n = normalize(vec3(normal.x+hill.x,normal.z,normal.y+hill.y));
    float light = max(0.,dot(n,sun));
    vec3 ground = mix(color, tint*(.29+dot(color,vec3(.41,.92,.27))), .045);
    return ground * (vec3(.72,.75,.77)+light*vec3(.80,.73,.64));
}

void main() {
    vec2 p = vec2(world.x,-world.y);
    vec2 uv = p * .26;
    if (quality == 2) {
        vec3 color = owners.y < .5 ? textureLod(grass,uv,3.).rgb * vec3(1.27,1.27,1.23)
            : owners.y < 1.5 ? textureLod(sand,uv,3.).rgb * vec3(.99,.90,.78)
            : textureLod(forest,uv,3.).rgb * vec3(.88,1.23,.86);
        float contact = smoothstep(0.,owners.w*.75,length(world-center.xy));
        frag = vec4(atmosphere(color*(.35+.65*contact),world.y),.88*smoothstep(0.,.85,coverage));
        return;
    }
    vec2 hill = normalAt(hills,p*.093).xy;
    vec3 color = soil(owners.x,uv,hill);
    float radius = length(world-center.xy);
    if (owners.x != owners.y) {
        float d = radius/center.z - owners.z;
        color = mix(color,soil(owners.y,uv,hill),1.-smoothstep(-.06,.06,d));
    }
    float contact = 1.-.91*pow(max(0.,1.-pow(radius/(owners.w*.82),2.)),2.);
    float cloud = texture(hills,p*.045+time*vec2(.006,.003)).r;
    float sky = .83+.28*cloud+.09*hill.x;
    float shadow = sunlight(vec3(p.x,0.,p.y));
    float grain = texture(hills,p*.37).r;
    float alpha = smoothstep(0.,.67+.31*grain+.24*hill.y,coverage) * (owners.y < .5 ? .79 : .93);
    frag = vec4(atmosphere(color*sky*(.45+.55*shadow)*(.31+.69*contact),world.y),alpha);
}`;

function geometry(cells) {
    const points = [];
    cells.forEach((cell, slot) => {
        function point(p, coverage) {
            points.push(p.x, p.y, cell.x, cell.y, cell.reach, slot, coverage);
        }
        const edges = cell.edges;
        for (let i = 0; i < edges.length; i++) {
            const { a, b, kind } = edges[i];
            const friendly = kind === 'friendly';
            const start = friendly && edges.at(i - 1).kind === 'friendly' ? 1 : 0;
            const end = friendly && edges[(i + 1) % edges.length].kind === 'friendly' ? 1 : 0;
            const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            point(cell, 1.7);
            point(a, start);
            point(middle, friendly ? 1 : 0);
            point(cell, 1.7);
            point(middle, friendly ? 1 : 0);
            point(b, end);
        }
    });
    return new Float32Array(points);
}

export function ground(gl, assets, depth) {
    const backdrop = wilderness(gl, assets, depth);
    const terrain = program(gl, projection + `
        layout(location=0) in vec2 position;
        layout(location=1) in vec3 site;
        layout(location=2) in float castle;
        layout(location=3) in float weight;
        out float coverage;
        uniform vec4 cells[100];
        flat out vec4 owners;
        out vec3 center;
        out vec2 world;
        void main(){
            world = position;
            center = site;
            coverage = weight;
            owners = cells[int(castle)];
            gl_Position = project(vec3(world.x,0.,-world.y));
        }`, surface);
    const cache = new WeakMap(), cells = new Float32Array(400);
    const vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    attributes(gl, 0, [2, 3, 1, 1]);
    gl.bindVertexArray(null);
    const textures = ['grass', 'forest', 'sand', 'grassN', 'forestN', 'sandN', 'hills'].map(name =>
        [name, assets[name.replace('N', '') + (name.endsWith('N') || name === 'hills' ? '-normal' : '-albedo') + '.webp']]);
    let current, shape;
    return (state, view, time) => {
        if (current !== state.map.cells) {
            current = state.map.cells;
            if (!cache.has(current)) cache.set(current, geometry(current));
            shape = cache.get(current);
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
            gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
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
        backdrop(view);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(vao);
        const u = terrain(view);
        gl.uniform4fv(u.cells, cells);
        gl.uniform1f(u.time, time);
        for (let i = 0; i < textures.length; i++) bind(gl, u[textures[i][0]], i, textures[i][1]);
        bind(gl, u.depth, 7, depth);
        gl.drawArrays(gl.TRIANGLES, 0, shape.length / 7);
        gl.bindVertexArray(null);
    };
}
