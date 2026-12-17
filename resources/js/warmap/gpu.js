export function program(gl, vertex, fragment) {
    const handle = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, `#version 300 es
precision highp float;
` + source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(handle, shader);
        gl.deleteShader(shader);
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(handle));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS); i++) {
        const name = gl.getActiveUniform(handle, i).name;
        u[name.split('[')[0]] = gl.getUniformLocation(handle, name);
    }
    return view => {
        gl.useProgram(handle);
        if (u.camera) gl.uniform4f(u.camera, view.x, view.y, view.zoom, view.perspective);
        if (u.quality) gl.uniform1i(u.quality, view.quality);
        if (u.stretch) gl.uniform1f(u.stretch, view.stretch);
        if (u.lens) gl.uniform4f(u.lens, view.w, view.h, view.sin, view.cos);
        return u;
    };
}

export function bind(gl, location, unit, texture) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(location, unit);
}

export function attributes(gl, first, sizes, instanced = false, offset = 0) {
    const stride = sizes.reduce((sum, n) => sum + n, 0) * 4;
    for (const size of sizes) {
        gl.enableVertexAttribArray(first);
        gl.vertexAttribPointer(first, size, gl.FLOAT, false, stride, offset);
        if (instanced) gl.vertexAttribDivisor(first, 1);
        first++;
        offset += size * 4;
    }
}

export function texture(gl, image, ground = false) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const ext = ground && gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) {
        const limit = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
        gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(limit, 4));
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
}

export const projection = `
uniform vec4 camera, lens;
uniform float stretch;
vec4 project(vec3 point) {
    vec2 delta = point.xz - vec2(camera.x, -camera.y);
    float depth = dot(vec2(delta.y, point.y), -lens.wz);
    float w = 1. + depth * camera.w;
    vec2 xy = vec2(delta.x, point.y * lens.w - delta.y * lens.z * stretch);
    return vec4(xy * 2. * camera.z / lens.xy, depth * max(.014, camera.w * .44), w);
}
`;

export const lighting = `
const vec3 sun = vec3(-.76,.48,-.44);
vec3 atmosphere(vec3 color, float distance) {
    return mix(color, vec3(.81,.65,.52), .21 * smoothstep(5.,25.,distance));
}
vec3 normalAt(sampler2D map, vec2 uv) {
    vec2 xy = texture(map,uv).rg * 2. - 1.;
    return normalize(vec3(xy, sqrt(max(0., 1. - dot(xy,xy)))));
}
vec3 shadowPosition(vec3 p) {
    return vec3((p.xz + vec2(0.,12.) - p.y * sun.xz / sun.y) / vec2(27.,16.), -.22 * p.y);
}
`;

export const shade = lighting + `
uniform highp sampler2DShadow depth;
uniform int quality;
float sunlight(vec3 p) {
    vec3 q = shadowPosition(p) * .5 + .5;
    q.z -= .002;
    if (quality == 2) return .42 + .58 * texture(depth, q);
    float a = 0.;
    if (quality == 1) {
        for(int i=-1;i<=1;i+=2) for(int j=-1;j<=1;j+=2)
            a += texture(depth, q + vec3(vec2(i,j)/3072.,0.));
        return .42 + .58 * a / 4.;
    }
    for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++)
        a += texture(depth, q + vec3(vec2(i,j)/1100.,0.));
    return .42 + .58 * a / 9.;
}
`;
