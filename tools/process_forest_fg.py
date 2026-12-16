# The forest's foreground sheet: nine dark pieces on magenta (two trunks, two leafy
# branches, a broken post, three reed clumps, a fern). Each is keyed and shrunk to the
# game's pixel size; the first trunk also gives the bark: a section of its shaft that
# tiles both ways, laid over every climbable trunk in the playfield.
# Writes into art/generated/forest/ (fg_*.png, bark.png) and adds 'fg' and 'bark' to
# its manifest. Usage: python3 tools/process_forest_fg.py
import os, json
import numpy as np
from PIL import Image
from scipy.ndimage import label, find_objects
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(root, 'art/generated/forest_fg/src/sheet.png'); OUT = os.path.join(root, 'art/generated/forest')
S = 6
a = np.asarray(Image.open(SRC).convert('RGB')).astype(np.int32)
key = (a[..., 0] > 170) & (a[..., 1] < 110) & (a[..., 2] > 170)
lab, n = label(~key)
objs = [(i + 1, s) for i, s in enumerate(find_objects(lab)) if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) >= 2000]
# reading order on the sheet: by row band, then left to right
objs.sort(key=lambda o: (o[1][0].start // 300, o[1][1].start))
names = ['trunk_a', 'trunk_b', 'branch_a', 'branch_b', 'reeds_a', 'fern', 'reeds_b', 'reeds_c', 'post']
def shrink(sub, m):
    H, W = sub.shape[0] // S, sub.shape[1] // S
    rgb = np.zeros((H, W, 3), np.uint8); al = np.zeros((H, W), np.uint8)
    for j in range(H):
        for i in range(W):
            blk = m[j * S:(j + 1) * S, i * S:(i + 1) * S]
            if blk.mean() < 0.5: continue
            rgb[j, i] = np.median(sub[j * S:(j + 1) * S, i * S:(i + 1) * S][blk], 0); al[j, i] = 255
    rgb[..., 0] = np.minimum(rgb[..., 0], rgb[..., 1].astype(int) + 30)     # no magenta left on the rims
    rgb[..., 2] = np.minimum(rgb[..., 2], rgb[..., 1].astype(int) + 40)
    return rgb, al
man = json.load(open(os.path.join(OUT, 'manifest.json')))
man['fg'] = {}
pieces = {}
for (idx, s), name in zip(objs, names):
    sub = a[s]; m = lab[s] == idx
    rgb, al = shrink(sub, m)
    Image.fromarray(np.dstack([rgb, al])).save(os.path.join(OUT, f'fg_{name}.png'))
    man['fg'][name] = {'img': f'fg_{name}.png', 'w': int(rgb.shape[1]), 'h': int(rgb.shape[0])}
    pieces[name] = (rgb, al)
    print(name, rgb.shape[1], rgb.shape[0])
# the bark: the straight middle of the first trunk's shaft, cut to tile both ways
rgb, al = pieces['trunk_a']
H, W = al.shape
rows = range(int(H * 0.15), int(H * 0.7))
# the shaft's core: the columns solid in nearly every one of those rows
solid = (al[rows.start:rows.stop] > 0).mean(0)
core = np.flatnonzero(solid > 0.97)
x0, x1 = int(core[0]) + 1, int(core[-1])
y0, y1 = rows.start, rows.stop
tile = rgb[y0:y1, x0:x1].astype(int)
def cut(t, axis):
    n = t.shape[axis]; best, bi = 1e18, (0, n)
    for a0 in range(0, n // 5):
        for a1 in range(n - n // 5, n + 1):
            d = np.abs(np.take(t, a0, axis) - np.take(t, a1 - 1, axis)).sum()
            if d < best and a1 - a0 > n // 2: best, bi = d, (a0, a1)
    return bi
ya, yb = cut(tile, 0); tile = tile[ya:yb]
xa, xb = cut(tile, 1); tile = tile[:, xa:xb]
Image.fromarray(tile.astype(np.uint8)).save(os.path.join(OUT, 'bark.png'))
man['bark'] = {'img': 'bark.png', 'w': int(tile.shape[1]), 'h': int(tile.shape[0])}
print('bark', tile.shape[1], tile.shape[0])
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
