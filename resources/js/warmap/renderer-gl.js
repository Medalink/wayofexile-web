import { names, rgb, radius } from './model.js';
import * as shaders from './shaders.js';

const common = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;
uniform vec2 rot;
mat2 rotation() { return mat2(rot.x, rot.y, -rot.y, rot.x); }
uniform vec2 center;
uniform float zoom;
uniform float dpr;
uniform float time;
`;

function program(gl, name, layout = [], instanced = false) {
    const handle = gl.createProgram();
    function compile(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, common + source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(handle, shader);
        gl.deleteShader(shader);
    }
    compile(gl.VERTEX_SHADER, shaders[name + 'Vertex']);
    compile(gl.FRAGMENT_SHADER, 'out vec4 outColor; ' + shaders[name + 'Fragment']);
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(handle));
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const stride = layout.reduce((n, value) => n + value, 0);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    layout.forEach((width, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, width, gl.FLOAT, false, stride * 4, offset * 4);
        if (instanced) gl.vertexAttribDivisor(i, 1);
        offset += width;
    });
    const uniforms = new Map();
    function uniform(key) {
        if (!uniforms.has(key)) uniforms.set(key, gl.getUniformLocation(handle, key));
        return uniforms.get(key);
    }
    function use(v, time) {
        gl.useProgram(handle);
        gl.bindVertexArray(vao);
        gl.uniform2f(uniform('rot'), Math.cos(v.angle), Math.sin(v.angle));
        gl.uniform2f(uniform('size'), v.w, v.h);
        gl.uniform2f(uniform('center'), v.x, v.y);
        gl.uniform1f(uniform('zoom'), v.zoom);
        gl.uniform1f(uniform('dpr'), v.dpr);
        gl.uniform1f(uniform('time'), time);
        gl.uniform1f(uniform('radius'), radius(v.zoom));
    }
    function upload(values) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), instanced ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
        return values.length / stride;
    }
    return { use, upload, uniform };
}

export function rendererGL(gl, art, redraw) {
    const terrain = program(gl, 'terrain');
    const copy = program(gl, 'copy');
    const atlas = program(gl, 'atlas', [2, 4, 1]);
    const lines = program(gl, 'line', [4, 4, 1], true);
    const forts = program(gl, 'fort', [4, 4, 4], true);
    const cache = gl.createFramebuffer();
    const image = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, cache);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    let model, background, lineCount, revision, hover;
    let width, height, links;

    function texture(unit, source, wrap) {
        const handle = gl.createTexture();
        function bind() {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, handle);
        }
        bind();
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([16,24,32,0]));
        gl.activeTexture(gl.TEXTURE0);
        const bitmap = new Image();
        bitmap.onload = () => {
            bind();
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.activeTexture(gl.TEXTURE0);
            background = null;
            redraw();
        };
        bitmap.src = source;
    }
    texture(1, art.terrainGrain, gl.REPEAT);
    texture(2, art.starterTerrain.url, gl.CLAMP_TO_EDGE);

    function prepare(map) {
        model = map;
        background = null;
        const values = [];
        for (const [i, j] of map.atlas.edges) {
            const a = map.nodes[i], b = map.nodes[j];
            values.push(a.x, a.y, 1, .81, .46, .85, 0, b.x, b.y, 1, .81, .46, .85, Math.hypot(a.x-b.x, a.y-b.y));
        }
        links = values.length / 7;
        for (const n of map.nodes) values.push(n.x, n.y, ...rgb(n.color), n.landmark ? 1 : .7, 0);
        atlas.upload(values);
    }

    function drawBackground(state, v, time) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, cache);
        terrain.use(v, time);
        gl.uniform1i(terrain.uniform('grain'), 1);
        gl.uniform1i(terrain.uniform('land'), 2);
        gl.uniform1i(terrain.uniform('starter'), state.starter);
        gl.uniform4fv(terrain.uniform('bounds'), model.terrain);
        gl.uniform4fv(terrain.uniform('castles[0]'), model.territory);
        gl.uniform1i(terrain.uniform('count'), model.castles.length);
        gl.uniform3fv(terrain.uniform('colors[0]'), names.flatMap(n => rgb(model.atlas.factions[n].color)));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (state.starter) {
            atlas.use(v, time);
            gl.uniform1i(atlas.uniform('dots'), 0);
            gl.drawArrays(gl.LINES, 0, links);
            gl.uniform1i(atlas.uniform('dots'), 1);
            gl.drawArrays(gl.POINTS, links, model.nodes.length);
        }
    }

    function update(state) {
        const segments = [];
        for (const { a, b, tint, alpha, style } of state.segments) {
            segments.push(a.x, a.y, b.x, b.y, ...rgb(tint), alpha, style);
        }
        lineCount = lines.upload(segments);
        const markers = [];
        for (const c of model.castles) {
            const flags = Number(state.plan.targetSet.has(c)) + 2 * state.plan.mine.has(c)
                + 4 * (c === state.selected || c === state.hover || c === state.plan.anchor);
            markers.push(c.x, c.y, c.team, c.relative_strength, ...rgb(c.color), state.visible.has(c) ? 1 : .22,
                Math.log10(1 + c.commanders) / 3, +c.flags.UnderAttack, +c.flags.Bloodmoon, flags);
        }
        forts.upload(markers);
        revision = state.segments;
        hover = state.hover;
    }
    return (state, v, time) => {
        if (width !== gl.canvas.width || height !== gl.canvas.height) {
            width = gl.canvas.width;
            height = gl.canvas.height;
            gl.viewport(0, 0, width, height);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            background = null;
        }
        if (model !== state.map) prepare(state.map);
        const key = [v.x, v.y, v.zoom, v.angle, state.starter].join(',');
        if (background !== key) {
            drawBackground(state, v, time);
            background = key;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        copy.use(v, time);
        gl.disable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.enable(gl.BLEND);
        if (revision !== state.segments || hover !== state.hover) update(state);
        lines.use(v, time);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lineCount);
        forts.use(v, time);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, model.castles.length);
    };
}
