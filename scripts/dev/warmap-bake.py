import base64
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

job = json.load(sys.stdin)
output = Path(__file__).resolve().parents[2] / 'public/art/warmap'
files = {}
payloads = {}
manifest = {
    'patch': job['patch'], 'files': files,
    'geometry': {
        'up': '+Y', 'camera': '+Z', 'pitchDegrees': 33, 'footprint': 1,
        'doubleSided': True, 'uvOrigin': 'top-left', 'wrap': 'repeat',
        'materialRanges': 'first and count in indices relative to indexOffset in bytes',
        'stride': 14, 'indexType': 'UNSIGNED_SHORT', 'byteOrder': 'little',
        'attributes': {
            'position': {'offset': 0, 'size': 3, 'type': 'HALF_FLOAT'},
            'normal': {'offset': 6, 'size': 3, 'type': 'BYTE', 'normalized': True},
            'uv': {'offset': 10, 'size': 2, 'type': 'HALF_FLOAT'},
        },
    },
    'normalEncoding': 'Linear RG tangent XY. Scale by 2 and subtract 1, then recover positive Z.',
    'ground': job['ground'],
    'spriteUnits': 'anchor and footprint are fractions of the square image from top left',
}


def encode(obj):
    return json.dumps(obj, separators=(',', ':'), ensure_ascii=False).encode()


def emit(path, data, kind, **details):
    payloads[path] = data
    files[path] = dict(kind=kind, format=path.split('.')[-1], bytes=len(data), **details)
    return path


def image(name):
    source = job['images'][name]
    data = bytearray(base64.b64decode(source['data']))
    if data[84:88] == b'DX10' and data[128] in (72, 99):
        data[128] -= 1
    im = Image.open(io.BytesIO(data)).convert('RGBA')
    if 'rect' in source:
        x, y, w, h = source['rect']
        assert x + w <= im.width and y + h <= im.height, name
        return im.crop((x, y, x + w, y + h))
    return im


def webp(name, im, kind, quality=88, lossless=False, **details):
    if name in job['images']:
        details['source'] = job['images'][name]['source']
    buffer = io.BytesIO()
    im.save(buffer, 'WEBP', quality=quality, lossless=lossless, method=6 if kind == 'interface' else 5)
    return emit(name + '.webp', buffer.getvalue(), kind, width=im.width, height=im.height, **details)


def atlas(name, keys, width):
    tiles = {key: image(key) for key in keys}
    x = y = bottom = 4
    rects = {}
    for key, tile in sorted(tiles.items(), key=lambda item: -item[1].height):
        if x + tile.width + 4 > width:
            x, y = 4, bottom + 8
        rects[key] = [x, y, tile.width, tile.height]
        bottom = max(bottom, y + tile.height)
        x += tile.width + 8
    sheet = Image.new('RGBA', (width, bottom + 4))
    for key, (x, y, w, h) in rects.items():
        sheet.paste(tiles[key], (x, y))
    sources = {key: {field: job['images'][key][field] for field in ('source', 'rect')} for key in keys}
    webp(name, sheet, 'atlas', quality=94, sources=sources, rects=rects, rectOrder='x,y,width,height')


def tile_edges(im):
    rgb = np.array(im, dtype=float)
    for axis in [0, 1]:
        band = rgb.swapaxes(0, axis)
        weight = np.linspace(.5, 0, 20)[:, None, None]
        delta = (band[:-21:-1] - band[:20]) * weight
        band[:20] += delta
        band[:-21:-1] -= delta
    return Image.fromarray(rgb.round().astype('uint8'))


def surface(material, size, ground=False):
    for role in ('albedo', 'normal'):
        if role not in material:
            continue
        name = material[role]
        im = image(name)
        if role == 'normal' or not material.get('cutout'):
            im = im.convert('RGB')
        im.thumbnail((size, size), Image.Resampling.LANCZOS)
        if ground:
            im = tile_edges(im)
        if role == 'normal':
            rgb = np.array(im, dtype=float)
            step = 16 if ground else 8
            rgb[:, :, :2] = 128 + np.round((rgb[:, :, :2] - 128) / step) * step
            rgb[:, :, 2] = 255
            im = Image.fromarray(rgb.clip(0, 255).astype('uint8'))
        material[role] = webp(name, im, 'ground' if ground else 'material', quality=83, lossless=role == 'normal')


def decode(model):
    data = base64.b64decode(model['data'])
    batches, layout, faces, vertices = struct.unpack_from('<HIII', data, 38)
    stride = {568: 24, 569: 28, 570: 28}[layout]
    offset = 52 + 8 * batches
    indices = np.frombuffer(data, '<u2', faces * 3, offset).reshape(-1, 3)
    assert indices.max() < vertices
    offset += faces * 6
    pos = np.ndarray((vertices, 3), '<f4', data, offset, (stride, 4)).astype(float)
    uv = np.ndarray((vertices, 2), '<f2', data, offset + 20, (stride, 2))
    assert np.isfinite(uv).all() and np.allclose(np.r_[pos.min(0), pos.max(0)], model['bounds'], atol=.01)
    if model['source'].endswith('/egm_foliageconifer01.fmt'):
        uv = uv.astype(float)
        crowns = [(0, 61, 140), (66, 161, 195), (165, 255, 195)]
        for (left, right, bottom), card, plane in zip(crowns, uv.reshape(3, 6, 2), pos.reshape(3, 6, 3), strict=True):
            across = (card[:, 0] - card[:, 0].min()) / np.ptp(card[:, 0])
            height = -card[:, 1] * 4
            card[:, 0] = (left + (right - left) * across) / 256
            card[:, 1] = (1 - height) * bottom / 256
            plane[:, 0] = plane[:, 0].mean() + (across - .5) * (right - left)
            plane[:, 1] = plane[:, 1].mean()
            plane[:, 2] = -height * bottom * .64
    angle = np.radians(model['angle'])
    c, s = np.cos(angle), np.sin(angle)
    pos = pos @ np.array([[c, 0, -s], [s, 0, c], [0, -1, 0]])
    center = (pos.min(0) + pos.max(0)) / 2
    center[1] = pos[:, 1].min()
    pos = (pos - center) / np.ptp(pos[:, [0, 2]], axis=0).max()
    if model['source'].endswith('/egmmountain01a.fmt'):
        rock, = model['materials']
        first = rock['first'] // 3
        indices = indices[first:first + rock['count'] // 3]
        rock['first'] = 0
    a, b, c = pos[indices].transpose(1, 0, 2)
    normals = np.zeros_like(pos)
    np.add.at(normals, indices, np.cross(b - a, c - a)[:, None, :])
    lengths = np.linalg.norm(normals, axis=1, keepdims=True)
    normals[lengths[:, 0] == 0] = [0, 1, 0]
    normals /= np.where(lengths == 0, 1, lengths)
    return pos, normals, uv, indices


def mesh(name, model):
    pos, normals, uv, indices = decode(model)
    vertices = np.zeros(len(pos), dtype=[('pos', '<f2', 3), ('normal', 'i1', 4), ('uv', '<f2', 2)])
    vertices['pos'] = pos
    vertices['normal'][:, :3] = np.round(normals * 127)
    vertices['uv'] = uv
    materials = model['materials']
    end = 0
    fortress = model['source'].endswith('_fortress.fmt')
    texture_size = 512 if fortress else 256
    for material in materials:
        assert material['first'] == end and material['count'] % 3 == 0
        end += material['count']
        surface(material, texture_size)
    assert end == indices.size
    meta = dict(vertices=len(pos), triangles=len(indices), indexOffset=vertices.nbytes,
                height=round(float(pos[:, 1].max()), 5), source=model['source'], materials=materials)
    if name == 'ezomyte':
        meta['view'] = 'Open back. Keep camera within 20 degrees of +Z toward the front.'
    if fortress and name != 'construction':
        meta['sprite'] = sprite(name, pos, uv, indices, materials)
    emit(name + '.bin', vertices.tobytes() + indices.tobytes(), 'mesh', **meta)


def sprite(name, pos, uv, indices, materials):
    pitch = np.radians(33)
    c, s = np.cos(pitch), np.sin(pitch)
    screen = pos @ np.array([[1, 0, 0], [0, -c, s], [0, s, c]])
    center = (screen[:, :2].min(0) + screen[:, :2].max(0)) / 2
    size = 1024
    scale = .96 / np.ptp(screen[:, :2], axis=0).max()
    screen[:, :2] = ((screen[:, :2] - center) * scale + .5) * size
    depth = np.full((size, size), -np.inf)
    rgba = np.zeros((size, size, 4), dtype='uint8')
    a, b, c = pos[indices].transpose(1, 0, 2)
    normals = np.cross(b - a, c - a)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
    shades = .73 + .72 * np.maximum(0, normals @ [-.55, .77, .32])
    for mat in materials:
        tex = np.asarray(Image.open(io.BytesIO(payloads[mat['albedo']])).convert('RGB'))
        first = mat['first'] // 3
        for f in range(first, first + mat['count'] // 3):
            ids = indices[f]
            pts = screen[ids]
            x0, y0 = pts[:, :2].min(0).astype(int)
            x1, y1 = pts[:, :2].max(0).astype(int) + 1
            a, b, c = pts
            u, v = (b - a)[:2]
            p, q = (c - a)[:2]
            det = u * q - v * p
            if abs(det) < .001:
                continue
            y, x = np.ogrid[y0:y1, x0:x1]
            x, y = x - a[0], y - a[1]
            i, j = (x * q - y * p) / det, (u * y - v * x) / det
            k = 1 - i - j
            z = a[2] * k + b[2] * i + c[2] * j
            region = depth[y0:y1, x0:x1]
            visible = (i >= 0) & (j >= 0) & (k >= 0) & (z > region)
            if not visible.any():
                continue
            region[visible] = z[visible]
            samples = (np.stack([k[visible], i[visible], j[visible]], axis=1) @ uv[ids]) % 1
            tx, ty = (samples * tex.shape[1::-1]).astype(int).T
            tile = rgba[y0:y1, x0:x1]
            tile[visible, :3] = np.minimum(255, tex[ty, tx] * shades[f])
            tile[visible, 3] = 255
    anchor = (.5 - center * scale).round(6).tolist()
    return webp(f'{name}-512', Image.fromarray(rgba).resize((512, 512), Image.Resampling.LANCZOS),
                 'sprite', quality=93, source=name + '.bin', anchor=anchor, footprint=round(float(scale), 6))


def effect(name, spec):
    im = image(name)
    cols, rows = spec['grid']
    if name == 'smoke' or name == 'dust':
        mask = im.getchannel('A') if name == 'smoke' else im.convert('L')
        im = Image.new('RGBA', im.size, 'white')
        im.putalpha(mask)
    if spec['blend'] == 'additive':
        im = im.convert('RGB')
    if cols > 1:
        cell = min(128, im.width // cols)
        im = im.resize((cell * cols, cell * rows), Image.Resampling.LANCZOS)
    webp(name, im, 'effect', **spec, frames=cols * rows, order='row-major from top left')


atlas('chrome', job['chrome'], 1536)
for key in job['portraits']:
    tile = image(key)
    tile.thumbnail((280, 280), Image.Resampling.LANCZOS)
    webp(key, tile, 'interface')
for model_name, model in job['models'].items():
    mesh(model_name, model)
for biome in job['ground'].values():
    surface(biome, 512, ground=True)
for effect_name, spec in job['effects'].items():
    effect(effect_name, spec)

payloads['manifest.json'] = encode(manifest)
total = sum(map(len, payloads.values()))
first = total - sum(entry['bytes'] for name, entry in files.items()
                    if entry['kind'] in ('sprite', 'effect') or name.startswith(('icon-', 'chrome.', 'tent', 'construction', 'catapult', 'pine', 'rock')))
print(len(payloads), 'files,', total, 'bytes,', first, 'first frame')
for kind in ('mesh', 'ground', 'material', 'effect', 'sprite', 'atlas', 'interface'):
    print(kind, sum(entry['bytes'] for entry in files.values() if entry['kind'] == kind))
assert first <= 3_000_000 and total <= 8_000_000
output.mkdir(exist_ok=True, parents=True)
for name, data in payloads.items():
    (output / name).write_bytes(data)
