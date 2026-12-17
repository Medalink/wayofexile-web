export const terrainVertex = `
out vec2 uv;
void main() {
    uv = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
    gl_Position = vec4(uv, 0., 1.);
}`;

export const copyVertex = terrainVertex;
export const copyFragment = `
uniform sampler2D background;
void main() {
    outColor = texelFetch(background, ivec2(gl_FragCoord.xy), 0);
}`;

export const terrainFragment = `
in vec2 uv;
uniform sampler2D grain;
uniform sampler2D land;
uniform vec4 bounds;
uniform bool starter;
uniform vec4 castles[100];
uniform int count;
uniform vec3 colors[3];
void main() {
    vec2 p = center + transpose(rotation()) * (uv * size * .5 / zoom);
    float r = length(p);
    vec3 ink = texture(grain, p / 12.).rgb + vec3(.008, .017, .025);
    ink *= 1. - .24 * dot(uv,uv);
    float d1 = 1000., d2 = 1000.;
    int owner = 0, other = 0;
    float power = 0.;
    for (int i = 0; i < count; i++) {
        vec4 castle = castles[i];
        vec2 v = p - castle.xy;
        float d = dot(v,v);
        if (d < d1) {
            d2 = d1;
            other = owner;
            d1 = d;
            owner = int(castle.z);
            power = castle.w;
        } else if (d < d2) {
            d2 = d;
            other = int(castle.z);
        }
    }
    float dist = sqrt(d1);
    float wash = 1. - smoothstep(.7, 3.55, dist);
    ink += colors[owner] * wash * (.18 + .07 * power + .11 * exp(-dist));
    if (owner != other) {
        float seam = (sqrt(d2) - dist) * zoom;
        ink += vec3(1.,.69,.43) * wash * (.41 * exp(-seam * .8) + .13 * exp(-seam * .13));
    }
    float ring = abs(mod(r + 2.5, 5.) - 2.5);
    vec2 sector = abs(mod(p + 2.5, 5.) - 2.5);
    float grid = min(sector.x,sector.y);
    if (r > 2. && r < 22.) grid = min(grid, ring);
    if (p.y >= -.02) ink += vec3(.11,.12,.13) * (1. - smoothstep(.05,1.,grid * zoom));
    if (starter) {
        vec2 st = (p - bounds.xy) / bounds.zw;
        vec4 ground = texture(land, st);
        ink = mix(ink, ground.rgb * (1. - .5 * dot(st-.5,st-.5)), ground.a * .92);
    }
    outColor = vec4(ink, 1.);
}`;

export const atlasVertex = `
layout(location=0) in vec2 pos;
layout(location=1) in vec4 tint;
layout(location=2) in float lengthAlong;
out float along;
out vec4 paint;
void main() {
    gl_Position = vec4(rotation() * (pos - center) * zoom * 2. / size, 0., 1.);
    along = lengthAlong * zoom;
    gl_PointSize = dpr * (tint.a > .9 ? clamp(zoom * .26, 7., 22.) : clamp(zoom * .044, 1., 4.));
    paint = tint;
}`;

export const atlasFragment = `
in vec4 paint;
in float along;
uniform bool dots;
void main() {
    float alpha = paint.a;
    if (!dots) alpha *= (1. - smoothstep(1.,1.7,abs(mod(along,4.) - 2.))) * smoothstep(10.,45.,zoom);
    if (dots) {
        float d = length(gl_PointCoord - .5);
        alpha *= paint.a > .9 ? 1. - smoothstep(.1,.18,d) + .6 * exp(-d*6.) : 1. - smoothstep(.28,.5,d);
    }
    outColor = vec4(paint.rgb, alpha);
}`;

export const lineVertex = `
layout(location=0) in vec4 ends;
layout(location=1) in vec4 tint;
layout(location=2) in float kind;
out vec4 paint;
out vec2 local;
flat out float style;
void main() {
    vec2 delta = rotation() * (ends.zw - ends.xy) * zoom;
    float side = gl_VertexID % 2 == 0 ? -1. : 1.;
    float along = gl_VertexID < 2 ? 0. : 1.;
    float width = kind == 4. ? 10. : 3.;
    vec2 normal = vec2(-delta.y,delta.x) / max(.001, length(delta));
    vec2 pos = rotation() * (ends.xy - center) * zoom + delta * along + normal * side * width;
    gl_Position = vec4(pos * 2. / size, 0., 1.);
    local = vec2(along * length(delta), side * width);
    style = kind;
    paint = tint;
}`;

export const lineFragment = `
in vec4 paint;
in vec2 local;
flat in float style;
void main() {
    float d = abs(local.y);
    float alpha = 1. - smoothstep(.15, 1.25, d);
    if (style == 1.) alpha *= mod(local.x, 9.) < 5. ? 1. : .21;
    if (style == 2.) alpha *= mod(local.x, 5.) < 1.8 ? 1. : 0.;
    if (style == 3.) alpha = 1. - smoothstep(.6, 1.7, d);
    if (style == 4.) {
        float dash = mod(local.x - time * 35., 19.) < 11. ? 1. : .4;
        alpha = .5 * exp(-d * .32) + dash * (1. - smoothstep(1., 2.6, d));
    }
    outColor = vec4(paint.rgb, paint.a * alpha);
}`;

export const fortVertex = `
layout(location=0) in vec4 castle;
layout(location=1) in vec4 tint;
layout(location=2) in vec4 info;
uniform float radius;
out vec2 local;
flat out vec4 paint;
flat out vec4 stats;
flat out int team;
flat out float strength;
void main() {
    local = vec2(gl_VertexID % 2 == 0 ? -1. : 1., gl_VertexID < 2 ? -1. : 1.) * 2.5;
    gl_Position = vec4((rotation() * (castle.xy - center) * zoom + local * radius) * 2. / size, 0., 1.);
    paint = tint;
    stats = info;
    team = int(castle.z);
    strength = castle.w;
}`;

export const fortFragment = `
in vec2 local;
flat in vec4 paint;
flat in vec4 stats;
flat in int team;
flat in float strength;
uniform float radius;
float aa;
float ring(float d, float r, float width) {
    return 1. - smoothstep(width, width + aa, abs(d - r));
}
void main() {
    aa = .8 / radius;
    float d = length(local);
    vec2 q = abs(local);
    float angle = mod(atan(local.x,local.y) / 6.283185 + 1.,1.);
    float shape = q.x + q.y;
    if (team == 1) shape = max(q.x * 1.38, max(local.y + q.x * .85, -local.y - q.x * .55 + .34));
    if (team == 2) shape = max(max(q.x,q.y) * 1.18, (q.x + q.y) * .84);
    vec3 color = paint.rgb;
    float alpha = .42 * stats.x * exp(-max(0., d - 1.) * 2.6);
    if (stats.y > .5) {
        float pulse = fract(time * .65);
        float wave = ring(d,1.15 + pulse, .065) * (1. - pulse);
        color = mix(color, vec3(1.,.12,.18), .85);
        alpha += wave + .35 * exp(-abs(d - 1.2) * 3.);
    }
    if (d < 1.04) {
        alpha = 1.;
        color = vec3(.03,.055,.075);
        color += paint.rgb * ring(d,.91,.045) * .34;
        if (angle < strength) color += (paint.rgb + .35) * ring(d,.91,.058);
        float fill = 1. - smoothstep(.61,.61 + aa,shape);
        color = mix(color,paint.rgb * (1. + local.y * .45),fill);
        color += vec3(.55) * ring(shape,.61,.012);
        if (radius > 13. && q.x < .09 && local.y < .04 && local.y > -.27) color *= .25;
    }
    int flags = int(stats.w);
    if ((flags & 1) > 0 && min(q.x,q.y) < .13 && d > 1.08 && d < 1.52) {
        color = vec3(1.,.83,.51);
        alpha = 1.;
    }
    if ((flags & 2) > 0 && ring(d,1.16,.04) > .45) {
        color = vec3(1.,.8,.26);
        alpha = 1.;
    }
    if ((flags & 4) > 0 && ring(d,1.36,.046) > .4) {
        color = vec3(.62,.97,1.);
        alpha = 1.;
    }
    if (stats.z > .5 && length(local - vec2(.79,.8)) < .36 && length(local - vec2(.91,.9)) > .29) {
        color = vec3(1.,.18,.29);
        alpha = 1.;
    }
    outColor = vec4(color, clamp(alpha,0.,1.) * paint.a);
}`;
