export const vertex = `#version 300 es
layout(location=0) in vec4 point;
layout(location=1) in vec3 color;
uniform vec2 center;
uniform vec2 size;
uniform float zoom;
out vec3 ink;
void main() {
    vec2 pixel = (point.xy - center) * zoom + point.zw;
    gl_Position = vec4(pixel * 2. / size, 0., 1.);
    ink = color / 255.;
}`;

export const fragment = `#version 300 es
precision highp float;
in vec3 ink;
out vec4 outColor;
void main() {
    outColor = vec4(ink, 1.);
}`;
