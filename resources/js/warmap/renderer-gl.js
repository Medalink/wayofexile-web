import { vertex, fragment } from './shaders.js';

function mesh(cells) {
    const values = [];
    function point(p, color, x = 0, y = 0) {
        values.push(p.x, p.y, x, y, color >> 16, color >> 8 & 255, color & 255);
    }
    for (const { fill, parts } of cells) {
        const color = parseInt(fill.slice(1), 16);
        for (const polygon of parts) {
            for (let i = 2; i < polygon.length; i++) {
                point(polygon[0], color);
                point(polygon[i - 1], color);
                point(polygon[i], color);
            }
        }
    }
    for (const { borders } of cells) {
        for (const { a, b, color, width } of borders) {
            const ink = parseInt(color.slice(1), 16);
            const scale = width / (2 * Math.hypot(b.x - a.x, b.y - a.y));
            const x = (b.x - a.x) * scale, y = (b.y - a.y) * scale;
            point(a, ink, -x - y, -y + x);
            point(a, ink, -x + y, -y - x);
            point(b, ink, x - y, y + x);
            point(b, ink, x - y, y + x);
            point(a, ink, -x + y, -y - x);
            point(b, ink, x + y, y - x);
        }
    }
    return new Float32Array(values);
}

export function rendererGL(gl) {
    const program = gl.createProgram();
    function compile(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
    }
    compile(gl.VERTEX_SHADER, vertex);
    compile(gl.FRAGMENT_SHADER, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const center = gl.getUniformLocation(program, 'center');
    const size = gl.getUniformLocation(program, 'size');
    const zoom = gl.getUniformLocation(program, 'zoom');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    const meshes = new WeakMap();
    let current, count;
    return (map, v) => {
        if (map.cells !== current) {
            if (!meshes.has(map.cells)) meshes.set(map.cells, mesh(map.cells));
            const data = meshes.get(map.cells);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            count = data.length / 7;
            current = map.cells;
        }
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(center, v.x, v.y);
        gl.uniform2f(size, v.w, v.h);
        gl.uniform1f(zoom, v.zoom);
        gl.drawArrays(gl.TRIANGLES, 0, count);
    };
}
