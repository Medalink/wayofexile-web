import { bind, program, shade } from './gpu.js';

const landscape = shade + `
uniform sampler2D grass, sand, forest, hills;
uniform vec4 lens, camera;
uniform float stretch;
in vec2 ndc;
out vec4 frag;

float ridge(float x, float seed) {
    vec2 uv = vec2(x,seed);
    return texture(hills,uv*.92).r*.46 + texture(hills,uv*2.3).g*.27
        + texture(hills,uv*6.).g*.16 + texture(hills,uv*15.).r*.11;
}

vec3 sunset(float height) {
    float x = ndc.x * .5 + .5;
    float u = (x-.29) * lens.x;
    float altitude = height / 100.;
    float distance = length(vec2(u, height - 36.));
    vec2 p = vec2(x*1.15,altitude*.43);
    float clouds = texture(hills,p*.63).r*.6 + texture(hills,p+texture(hills,p*1.7).rg*.048).g*.4;
    float shade = smoothstep(.08,1.5,altitude+.6*clouds-.31);
    vec3 sky = mix(vec3(.99,.70,.46),vec3(.24,.23,.32),shade);
    sky += vec3(.73,.39,.14)*exp(-distance/190.);
    sky += vec3(.15,.096,.08)*(clouds-.5);
    sky = mix(sky, vec3(1.,.99,.84),1.-smoothstep(20.,21.5,distance));
    float far = 7.+67.*(ridge(x*1.32,.33)-.46) + 13.*sin(17.*x);
    float near = 1.+45.*(ridge(x*1.96,.71)-.46) + 8.*cos(32.*x);
    sky = mix(sky,vec3(.54,.37,.31) + sky*.22, .67*smoothstep(-1.,1.,far-height));
    return mix(sky,vec3(.47,.34,.31), .59*smoothstep(-1.,1.,near-height));
}

void main() {
    vec2 screen = ndc*lens.xy*.5;
    float distance = screen.y / (camera.z*lens.z*stretch-screen.y*lens.w*camera.w);
    vec2 world = camera.xy + vec2(screen.x*(1.+distance*lens.w*camera.w)/camera.z,distance);
    float horizon = max(26.,camera.y+6.);
    float delta = horizon-camera.y;
    float altitude = screen.y - delta*lens.z*stretch*camera.z/(1.+delta*lens.w*camera.w);
    float sky = lens.w == 0. ? 0. : smoothstep(-60.,10.,altitude);
    if (quality == 2) {
        vec3 grassland = textureLod(grass,vec2(world.x,-world.y)*.27,3.).rgb * vec3(1.23,1.07,.94);
        vec3 haze = mix(vec3(.92,.64,.42),vec3(.38,.31,.33),smoothstep(0.,135.,altitude));
        frag = vec4(mix(grassland,haze,sky),1.);
        return;
    }
    if (sky == 1.) {
        frag = vec4(sunset(altitude),1.);
        return;
    }
    vec2 p = vec2(world.x,-world.y);
    float grain = texture(hills,p*.23).g;
    float slope = texture(hills,p*.053).r*.61 + texture(hills,p*.104+grain*.048).g*.39;
    vec3 grassland = texture(grass,p*.27).rgb * vec3(1.31,1.15,1.04);
    vec3 scrub = texture(forest,p*.29).rgb * vec3(1.07,1.10,1.);
    vec3 rock = texture(sand,p*.17).rgb * vec3(.76,.75,.72);
    vec3 ground = mix(scrub,grassland,smoothstep(.36,.7,slope));
    ground = mix(ground,rock,.68*smoothstep(.5,.84,grain-.43*slope+.13));
    ground *= (.71+.56*grain)*(.46+.54*sunlight(vec3(p.x,0.,p.y)));
    if (lens.w > 0.) {
        ground = mix(ground,vec3(.84,.65,.47),.56*smoothstep(10.,27.,world.y));
        if (sky > 0.) ground = mix(ground,sunset(altitude),sky);
    }
    frag = vec4(ground,1.);
}`;

export function wilderness(gl, assets, depth) {
    const draw = program(gl, `
        out vec2 ndc;
        void main() {
            ndc = vec2(float(gl_VertexID & 1),float(gl_VertexID >> 1))*2.-1.;
            gl_Position = vec4(ndc,0.,1.);
        }`, landscape);
    return view => {
        const u = draw(view);
        bind(gl,u.grass,0,assets['grass-albedo.webp']);
        bind(gl,u.forest,1,assets['forest-albedo.webp']);
        bind(gl,u.sand,2,assets['sand-albedo.webp']);
        bind(gl,u.hills,3,assets['hills-normal.webp']);
        bind(gl,u.depth,4,depth);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    };
}
