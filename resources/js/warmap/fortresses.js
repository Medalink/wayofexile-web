import { camps, wildernessSites } from './camp.js';
import { attributes, bind, lighting, program, projection, shade, texture } from './gpu.js';

const vertex = projection + lighting + `
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 tex;
layout(location=3) in vec4 instance;
layout(location=4) in vec2 status;
uniform bool shadow, foliage;
out vec2 uv;
out vec3 point, N, local;
out vec2 state;
void main() {
    local = pos;
    point = (pos - vec3(0., instance.w, 0.)) * instance.z + vec3(instance.x, 0., -instance.y);
    if (!shadow && foliage && lens.w == 0.) point.z -= pos.y * instance.z * .75;
    uv = tex;
    N = normal;
    state = status;
    gl_Position = shadow ? vec4(shadowPosition(point), 1.) : project(point);
}`;

const fragment = shade + `
in vec2 uv;
in vec3 point, N, local;
in vec2 state;
out vec4 frag;
uniform sampler2D albedo, detail;
uniform float time;
uniform bool scenery;
uniform vec4 lens;
void main() {
    vec4 c = texture(albedo,uv);
    if (quality == 2) {
        if (c.a < .4 || point.y < -.012) discard;
        float light = .84 + .73 * max(0.,dot(N,sun));
        frag = vec4(atmosphere(c.rgb*light*state.y,-point.z),1.);
        return;
    }
    vec3 n = normalize(N);
    vec3 a = dFdx(point), b = dFdy(point);
    vec2 x = dFdx(uv), y = dFdy(uv);
    vec3 u = cross(b,n), v = cross(n,a);
    vec3 t = u*x.x+v*y.x, h = u*x.y+v*y.y;
    float s = inversesqrt(max(max(dot(t,t),dot(h,h)),1e-16));
    vec3 m = normalAt(detail,uv);
    vec3 q = normalize(n*m.z+(t*m.x-h*m.y)*s*.78);
    if (c.a < .4 || point.y < -.012) discard;
    if (!gl_FrontFacing) q = -q;
    float diffuse = max(0.,dot(q,sun));
    float rim = pow(max(0.,dot(q,normalize(vec3(.36,.41,-.72)))),2.);
    float light = sunlight(point);
    vec3 key = vec3(1.17,1.03,.89)*diffuse*light;
    vec3 ambient = vec3(.49,.55,.68)+.17*q.y;
    vec3 sheen = vec3(.14,.12,.095)*pow(max(dot(q,normalize(sun+vec3(0.,.766,.643))),0.),12.)*light;
    float ao = .59+.41*smoothstep(0.,.36,local.y);
    vec3 d = local-vec3(0.,.54+.05*sin(time*14.),0.);
    vec3 glow = vec3(1.,.29,.04)*state.x*.62/(.22+12.*dot(d,d));
    vec3 col = (c.rgb*(ambient+key+glow*1.6)+rim*vec3(.18,.16,.13)+sheen)*ao;
    float bounce = max(0.,dot(q,vec3(-.24,.52,.81)));
    col += c.rgb * (vec3(.29,.28,.26) + vec3(.48,.41,.33)*bounce + vec3(.37,.21,.11)*rim);
    col += vec3(.13,.068,.036)*pow(1.-abs(q.z),4.);
    if (scenery) {
        col = mix(c.rgb * (.83+.33*diffuse), col, .27);
        if (lens.w > 0.) col = mix(col,vec3(.78,.65,.48),.6*smoothstep(7.,24.,-point.z));
    }
    frag = vec4(atmosphere(col*state.y,-point.z),1.);
}`;

const billboardVertex = projection + `
layout(location=3) in vec4 instance;
layout(location=4) in vec2 status;
uniform vec3 sprite;
out vec2 uv;
out float light;
void main() {
    uv = vec2(float(gl_VertexID & 1),float(gl_VertexID >> 1));
    vec2 offset = (uv - sprite.xy) / sprite.z;
    offset.y += instance.w;
    gl_Position = project(vec3(instance.x,0.,-instance.y));
    gl_Position.xy += offset * vec2(2.,-2.) * camera.z * instance.z / lens.xy;
    light = status.y;
}`;

const billboardFragment = `
in vec2 uv;
in float light;
uniform sampler2D albedo;
out vec4 frag;
void main() {
    vec4 color = texture(albedo,uv);
    if (color.a < .4) discard;
    frag = vec4(color.rgb*light,1.);
}`;

function shadowMap(gl) {
    const buffer = gl.createFramebuffer(), depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('War Map shadows unavailable');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { buffer, depth };
}

function mesh(gl, geometry, meta, bytes, limit) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    for (const target of [gl.ARRAY_BUFFER, gl.ELEMENT_ARRAY_BUFFER]) {
        gl.bindBuffer(target, gl.createBuffer());
        gl.bufferData(target, bytes, gl.STATIC_DRAW);
    }
    let i = 0;
    for (const a of Object.values(geometry.attributes)) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i++, a.size, gl[a.type], !!a.normalized, geometry.stride, a.offset);
    }
    const instances = gl.createBuffer(), data = new Float32Array(limit * 6);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    attributes(gl, 3, [4, 2], true);
    gl.bindVertexArray(null);
    return { vao, instances, data, meta, count: 0 };
}

export function fortresses(gl, manifest, assets, factions) {
    const model = program(gl, vertex, fragment);
    const caster = program(gl, vertex, `
        in vec2 uv;
        uniform sampler2D albedo;
        void main(){ if (texture(albedo, uv).a < .4) discard; }`);
    const { buffer, depth } = shadowMap(gl);
    const meshes = [];
    function install(names) {
        for (const name of names) {
            const key = name + '.bin';
            const limit = name === 'tent' ? 1000 : name === 'pine' || name === 'rock' ? 3850 : 100;
            meshes.push(mesh(gl, manifest.geometry, manifest.files[key], assets[key], limit));
        }
    }
    install(factions);
    let changed = true, billboard;
    function billboards(sources) {
        billboard = program(gl, billboardVertex, billboardFragment);
        sources.forEach((source, i) => {
            const { anchor, footprint } = manifest.files[factions[i] + '-512.webp'];
            meshes[i].sprite = { anchor, footprint, image: texture(gl, source) };
        });
    }
    function put(id, x, y, size, sink, fire, light) {
        const group = meshes[id], data = group.data;
        const i = group.count++ * 6;
        changed ||= data[i] !== Math.fround(x) || data[i + 1] !== Math.fround(y) || data[i + 2] !== Math.fround(size) || data[i + 3] !== Math.fround(sink);
        data[i] = x;
        data[i + 1] = y;
        data[i + 2] = size;
        data[i + 3] = sink;
        data[i + 4] = fire;
        data[i + 5] = light;
    }
    function draw(view, time, shadow = false) {
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        const distant = billboard && view.quality === 2 && view.cos && view.zoom <= 49;
        if (distant) {
            const u = billboard(view);
            for (let i = 0; i < factions.length; i++) {
                const { count, vao, sprite } = meshes[i];
                if (!count) continue;
                gl.bindVertexArray(vao);
                bind(gl, u.albedo, 0, sprite.image);
                gl.uniform3f(u.sprite, sprite.anchor[0], sprite.anchor[1], sprite.footprint);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            }
        }
        const u = (shadow ? caster : model)(view);
        gl.uniform1i(u.shadow, shadow);
        if (!shadow) {
            gl.uniform1f(u.time, time);
            bind(gl, u.depth, 2, depth);
        }
        for (const group of meshes) {
            if (!group.count || distant && group.sprite) continue;
            if (!shadow) {
                gl.uniform1i(u.foliage, group === meshes[6]);
                gl.uniform1i(u.scenery, group === meshes[6] || group === meshes[7]);
            }
            gl.bindVertexArray(group.vao);
            for (const mat of group.meta.materials) {
                bind(gl, u.albedo, 0, assets[mat.albedo]);
                if (!shadow) bind(gl, u.detail, 1, assets[mat.normal]);
                gl.drawElementsInstanced(gl.TRIANGLES, mat.count, gl.UNSIGNED_SHORT, group.meta.indexOffset + mat.first * 2, group.count);
            }
        }
        gl.bindVertexArray(null);
    }
    const wilds = new WeakMap();
    function update(sites, view, cells) {
        for (const group of meshes) group.count = 0;
        for (const site of sites) {
            const { castle: c, size, model, sink, fire, light } = site;
            if (view.quality === 2 && (site.x < -site.d || site.x > view.w + site.d || site.y < -site.d || site.y > view.h + site.d)) continue;
            put(meshes[model] ? model : c.team, c.x, c.y, size, sink, fire, light);
            if (site.siege > 0 && meshes[4]) {
                put(4, c.x + .8 * size, c.y - .42 * size, .42 * size, 1 - site.siege, 0, light);
                put(5, c.x - .8 * size, c.y - .4 * size, .4 * size, 1 - site.siege, 0, light);
            }
        }
        if (meshes[5]) camps(sites, put);
        if (meshes[7]) {
            if (!wilds.has(cells)) wilds.set(cells, wildernessSites(cells));
            for (const { rock, x, y, size } of wilds.get(cells)) {
                put(rock ? 7 : 6, x, y, size, rock ? .035 : .03, 0, rock ? .86 : 1.08);
            }
        }
        for (const group of meshes) {
            changed ||= group.count !== group.previous;
            group.previous = group.count;
            if (!group.count) continue;
            gl.bindBuffer(gl.ARRAY_BUFFER, group.instances);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, group.data, 0, group.count * 6);
        }
        if (!changed || view.quality === 2) return;
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.viewport(0, 0, 2048, 2048);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        draw(view, 0, true);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        changed = false;
    }
    return { install, billboards, update, draw, depth };
}
