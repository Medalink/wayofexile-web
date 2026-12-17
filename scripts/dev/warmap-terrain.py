import base64
import io
import json
import sys

import numpy as np
from PIL import Image

source = json.load(sys.stdin)
bounds = source["starterTerrain"]
nodes = source["nodes"]
size = 1024
textures = {}
for name, encoded in source["ground"].items():
    image = Image.open(io.BytesIO(base64.b64decode(encoded)))
    textures[name] = image.convert("RGB")

def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def encode(pixels, budget):
    image = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8))
    for quality in (92, 86, 78, 65, 50, 35):
        out = io.BytesIO()
        image.save(out, "WEBP", quality=quality, method=6)
        if out.tell() <= budget:
            return base64.b64encode(out.getvalue()).decode()
    raise ValueError("Terrain exceeds asset budget")


def tile(image, period, extent=size):
    small = np.asarray(image.resize((period, period), Image.Resampling.BICUBIC), dtype=np.float32)
    repeats = (extent + period - 1) // period
    return np.tile(small, (repeats, repeats, 1))[:extent, :extent]


def normalize(a):
    return (a - a.mean()) / max(a.std(), .01)


rng = np.random.default_rng(717)
def noise(scale, extent=size):
    cells = rng.normal(size=(scale, scale)).astype(np.float32)
    return np.asarray(Image.fromarray(cells).resize((extent, extent), Image.Resampling.BICUBIC))


def relief(extent):
    normals = tile(textures["hills"], extent // 2, extent)
    return normalize(normals[:, :, 0] - normals[:, :, 1])


stone = normalize(tile(textures["grass"], 128, 512).mean(axis=2))
grain = stone * 2.3 + relief(512) * 3.3 + rng.normal(size=(512, 512)) * 4
grain = np.array([17, 26, 33]) + grain[:, :, None]
grain[-1] = grain[0]
grain[:, -1] = grain[:, 0]

colors = {
    "forest": (43, 81, 56), "grass": (102, 113, 65), "sand": (192, 145, 83),
    "swamp": (49, 88, 74), "mountain": (144, 156, 162), "incursion": (148, 90, 56),
    "breach": (97, 56, 111), "delirium": (92, 122, 144), "ritual": (43, 62, 45),
    "abyss": (164, 122, 68), "water": (14, 87, 100),
}
biomes = {
    "EzomyteCastle": "forest", "KaruiCastle": "grass", "MarakethCastle": "sand",
    "Desert": "sand", "BreachCity": "breach", "VaalCity": "incursion",
}
fields = {key: np.zeros((size, size), np.float32) for key in colors}
x = np.linspace(bounds["minX"], bounds["maxX"], size, dtype=np.float32)[None, :]
y = np.linspace(bounds["minY"], bounds["maxY"], size, dtype=np.float32)[:, None]
detail = sum(noise(k) * (32 / k) ** .56 for k in (32, 64, 128, 256, 512, 1024))
ridge = 1 - np.abs(detail)
wx = x + detail * 87
wy = y + noise(64) * 75 + noise(256) * 42
density = np.zeros_like(detail)
elevation = np.zeros_like(detail)
for n in nodes:
    kind = biomes.get(n["biome"], (n["biome"] or "grass").lower())
    if n["pin"] in colors:
        kind = n["pin"]
    ix, iy = x[0].searchsorted(n["x"]), y[:, 0].searchsorted(n["y"])
    area = np.s_[max(0, iy-105):iy+106, max(0, ix-105):ix+106]
    d2 = (wx[area] - n["x"])**2 + (wy[area] - n["y"])**2
    density[area] += np.exp(-d2 / (2 * 710**2))
    weight = np.exp(-d2 / (2 * 470**2))
    fields[kind][area] += weight * (3 if kind == "water" else 1 if n["biome"] or n["pin"] in colors else .18)
    if kind == "mountain" or n["pin"] == "basecamp":
        elevation[area] += weight * (2 if n["pin"] == "basecamp" else 1)

total = np.maximum(sum(fields.values()), .000001)
fields["water"] += total * smooth((y - 11800 + 100 * detail) / 1150) * 4
total = np.maximum(sum(fields.values()), .000001)
rgb = np.zeros((size, size, 3), np.float32)
for key, field in fields.items():
    field /= total
    if key == "water":
        continue
    sample = tile(textures[key], 192)
    texture = normalize(sample.mean(axis=2)) * .11 + normalize(tile(textures[key], 40).mean(axis=2)) * .09
    rgb += field[:, :, None] * (colors[key] * (1 + texture[:, :, None]) + (sample - sample.mean(axis=(0, 1))) * .5)

relief_map = relief(size)
peaks = smooth(elevation / 1.6)
height = elevation * 55 + (ridge * 9 + relief_map * 4) * (peaks * 2 + .55)
sy, sx = np.gradient(height)
shade = np.clip(1 + (sx + sy) * .095 + relief_map * .075 + detail * .06, .38, 1.65)
rgb += (peaks * smooth(ridge + .25) * 86)[:, :, None]
rgb *= shade[:, :, None]
water = fields["water"]
shore = smooth((water - .24) / .18) * smooth((.62 - water) / .17)
rgb += shore[:, :, None] * [88, 72, 42]
sea = np.array(colors["water"]) + (detail * 6 + (1 - water) * 78 + relief_map * 4)[:, :, None]
wet = smooth((water - .45) / .19)[:, :, None]
rgb = rgb * (1 - wet) + sea * wet

for n in nodes:
    if n["area"] in ("The Ziggurat Refuge", "Hilda's Campsite"):
        light = np.exp(-((x-n["x"])**2 + (y-n["y"])**2) / 280000)
        rgb += light[:, :, None] * ([170, 169, 152] if n["pin"] == "basecamp" else [140, 57, 9])

for gate in (n for n in nodes if n["pin"] == "gate"):
    length = 10800 if gate["landmark"] == "White Gate" else 2500
    u, v = x - gate["x"], y - gate["y"]
    fort = np.abs((u + 480) % 960 - 480) < 125
    band = (np.abs(u) < length) & (np.abs(v) < np.where(fort, 175, 92))
    brick = ((u + 80 * np.floor(v / 54)) % 165 < 24) | (v % 54 < 21)
    stone = 145 - 55 * brick + 23 * fort - .37 * v + 12 * detail
    rgb[band] = stone[band, None] * [1.06, .98, .84]
    rgb[(np.abs(u) < length) & (v > 92) & (v < 200) & ~fort] *= .52

alpha = smooth((density - .07) / 1.9)
alpha *= smooth(np.minimum.reduce([np.arange(size), np.arange(size)[::-1]]) / 75)
alpha *= smooth(np.minimum.reduce([np.arange(size), np.arange(size)[::-1]])[:, None] / 75)
terrain = np.dstack((rgb, np.round(alpha * 255)))
json.dump({"starter-terrain": encode(terrain, 180000), "terrain-grain": encode(grain, 35000)}, sys.stdout)
