import { attributes, bind, program } from './gpu.js';

const vertex = `
layout(location=0) in vec4 box;
layout(location=1) in vec4 tint;
layout(location=2) in vec3 pose;
uniform vec4 lens;
uniform vec2 grid;
uniform sampler2D sheet;
out vec2 uv;
flat out vec2 cell;
flat out float lod, phase;
out vec4 color;
void main(){
    uv = vec2(float(gl_VertexID&1),float(gl_VertexID>>1));
    vec2 p = (uv-.5)*box.zw;
    float c = cos(pose.y), s = sin(pose.y);
    p = box.xy + mat2(c,s,-s,c)*p;
    gl_Position = vec4(p/ lens.xy * vec2(2.,-2.) + vec2(-1.,1.), pose.z, 1.);
    cell = vec2(mod(pose.x,grid.x),floor(pose.x/grid.x));
    vec2 texels = vec2(textureSize(sheet, 0)) / grid;
    lod = clamp(log2(max(texels.x / box.z, texels.y / box.w)), 0., 4.);
    color = tint;
    phase = pose.x;
}`;

const fragment = `
uniform sampler2D sheet;
uniform vec2 grid;
uniform int mode;
in vec2 uv;
flat in vec2 cell;
flat in float lod, phase;
in vec4 color;
out vec4 frag;

vec4 soldier(vec2 p) {
    vec3 brass = vec3(1.,.8,.42), iron = vec3(.23,.2,.18);
    float shaft = abs(p.x-.62+.14*p.y);
    if (shaft < .064 && p.y < .72) return vec4(brass*.75,1.);
    if (abs(p.y+.78)*.65+shaft < .14) return vec4(1.,.93,.75,1.);
    vec2 shield = (p-vec2(-.22,.33))*vec2(1.88,2.74);
    float radius = length(shield);
    if (radius < 1.) {
        float light = .78-.32*shield.x-.36*shield.y;
        vec3 metal = radius > .79 || radius < .26 ? brass : color.rgb*1.4;
        return vec4(metal*light,1.);
    }
    vec2 helm = (p-vec2(-.04,-.2))*vec2(2.65,4.2);
    if (length(helm)<1.) return vec4(helm.y > .24 ? iron : brass*(.93-.38*helm.x-.35*helm.y),1.);
    if (abs(p.x)<.5+p.y*.2 && p.y>-.06 && p.y<.72) return vec4(color.rgb*(.78-.5*p.x),1.);
    if (abs(abs(p.x)-.25)<.13 && p.y>.6 && p.y<.91) return vec4(iron,1.);
    float shadow = length((p-vec2(0.,.8))*vec2(1.,4.));
    return vec4(.05,.03,.01,.7*(1.-smoothstep(.3,1.,shadow)));
}

void main(){
    if (mode==7) {
        float x = uv.x, y = uv.y;
        float mast = abs(x-.06);
        vec3 gold = vec3(1.,.80,.42);
        if (mast < .025 || length((uv-vec2(.06,.065))*vec2(1.,1.34))<.054) {
            frag = vec4(mast < .012 ? gold : gold*.47,color.a);
            return;
        }
        float wave = sin(x*6.-phase)*.065*x+.05*x;
        float v = (y-.115-wave)*2.17;
        float tail = 1.-.23*(1.-abs(v*2.-1.));
        if (v<0. || v>1. || x<.06 || x>tail) discard;
        float fold = .89+.29*cos(x*10.-phase)+.08*cos(x*20.-phase);
        float rune = abs(x-.34)*1.75+abs(v-.5);
        vec3 cloth = min(min(v,1.-v),tail-x)<.046 || (rune<.31 && rune>.18) ? gold : color.rgb;
        frag = vec4(cloth*fold*1.13,color.a);
        return;
    }
    if (mode==5) {
        vec2 p = uv*2.-1.;
        float d = dot(p,p) + .11*sin(p.y*23.+phase)*cos(p.x*19.);
        frag = vec4(color.rgb,color.a*(1.-smoothstep(.02,.86,d)));
        return;
    }
    if (mode==6) {
        frag = soldier(uv*2.-1.);
        return;
    }
    vec2 delta = uv * 2. - 1.;
    vec2 inset = exp2(ceil(lod)) * .5 * grid / vec2(textureSize(sheet, 0));
    vec4 c = textureLod(sheet,(cell+clamp(uv,inset,1.-inset))/grid,lod);
    if(mode==1)c = vec4(1.,1.,1.,exp(-5.*dot(delta,delta)));
    if(mode==2)c = vec4(c.r*2.6,c.r*c.r*1.75,pow(c.r,4.)*.7,1.);
    if(mode==3)c = vec4(1.,1.,1.,max(c.r,c.b));
    if(mode==4)c = vec4(1.);
    if(mode==2) c.a *= 1.-smoothstep(.6,1.,max(abs(delta.x),abs(delta.y)));
    frag = c*color;
}`;

export function sprites(gl, manifest) {
    const use = program(gl, vertex, fragment);
    const buffer = gl.createBuffer();
    let bytes = 0, capacity = 0;
    const sheets = {};
    const white = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, white);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

    function batch(key, limit, mode = 0) {
        const file = manifest.files[key + '.webp'];
        const data = new Float32Array(limit * 11);
        const offset = bytes;
        bytes += data.byteLength;
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        attributes(gl, 0, [4, 4, 3], true, offset);
        gl.bindVertexArray(null);
        let count = 0;
        function add(x, y, w, h, r, g, b, alpha, phase = 0, angle = 0, depth = 0) {
            if (alpha <= 0 || count === limit) return;
            const i = count++ * 11;
            data[i] = x;
            data[i + 1] = y;
            data[i + 2] = w;
            data[i + 3] = h;
            data[i + 4] = r;
            data[i + 5] = g;
            data[i + 6] = b;
            data[i + 7] = alpha;
            data[i + 8] = file ? Math.floor((phase - Math.floor(phase)) * file.frames) : phase;
            data[i + 9] = angle;
            data[i + 10] = depth;
        }
        add.draw = view => {
            if (!count) return;
            const tex = file ? sheets[key] : white;
            if (tex) {
                const u = use(view);
                bind(gl, u.sheet, 0, tex);
                gl.uniform1i(u.mode, mode);
                gl.uniform2f(u.grid, file?.grid[0] ?? 1, file?.grid[1] ?? 1);
                gl.blendFunc(gl.SRC_ALPHA, file?.blend === 'additive' || mode === 1 ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
                gl.bindVertexArray(vao);
                gl.bufferSubData(gl.ARRAY_BUFFER, offset, data, 0, count * 11);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            }
            count = 0;
        };
        return add;
    }
    function draw(view, batches, occluded = false) {
        gl.enable(gl.BLEND);
        if (occluded) gl.enable(gl.DEPTH_TEST);
        else gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        if (capacity !== bytes) {
            gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STREAM_DRAW);
            capacity = bytes;
        }
        for (const batch of batches) batch.draw(view);
        gl.depthMask(true);
        gl.bindVertexArray(null);
    }
    return { sheets, batch, draw };
}
