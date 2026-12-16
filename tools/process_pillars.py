# The pillar sheet: four painted pillars on magenta (three whole, one crumbling).
# Each is keyed, shrunk to the game's pixel size, and split into its capital, a
# shaft section that repeats seamlessly, and its base, so a pillar of any height
# can be built from it. Usage: python3 tools/process_pillars.py
import os, json, sys
import numpy as np
from PIL import Image
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(root, 'art/generated/pillars/src/sheet.png'); OUT = os.path.join(root, 'art/generated/pillars')
S = 4                                                         # image px per art pixel
a = np.asarray(Image.open(SRC).convert('RGB')).astype(np.int32)
key = (a[..., 0] > 170) & (a[..., 1] < 110) & (a[..., 2] > 170) & (a[..., 0] - a[..., 1] > 90)
m = ~key
# remove magenta spill on the edges
cols = m.any(0); edges = np.flatnonzero(np.diff(cols.astype(int)))
man = {'scale': S, 'pillars': []}
for n, (x0, x1) in enumerate(zip(edges[::2], edges[1::2])):
    sub, sm = a[:, x0 + 1:x1 + 1], m[:, x0 + 1:x1 + 1]
    ys = np.flatnonzero(sm.any(1)); sub, sm = sub[ys[0]:ys[-1] + 1], sm[ys[0]:ys[-1] + 1]
    H, W = sm.shape[0] // S, sm.shape[1] // S
    rgb = np.zeros((H, W, 3), np.uint8); al = np.zeros((H, W), np.uint8)
    for j in range(H):
        for i in range(W):
            blk = sm[j * S:(j + 1) * S, i * S:(i + 1) * S]
            if blk.mean() < 0.5: continue
            px = sub[j * S:(j + 1) * S, i * S:(i + 1) * S][blk]
            rgb[j, i] = np.median(px, 0); al[j, i] = 255
    # no magenta tint left on the rims
    rim = al > 0
    rgb[rim, 0] = np.minimum(rgb[rim, 0], rgb[rim, 1].astype(int) + 60)
    rgb[rim, 2] = np.minimum(rgb[rim, 2], rgb[rim, 1].astype(int) + 60)
    widths = (al > 0).sum(1)
    shaftW = int(np.median(widths[H // 3: 2 * H // 3]))
    narrow = np.flatnonzero(widths <= shaftW + 3)
    capEnd = int(narrow[0]); baseStart = int(narrow[-1]) + 1
    # the repeating section: the longest stretch whose first and last rows match best
    best, cut = 1e18, (capEnd, baseStart)
    for t0 in range(capEnd, capEnd + 12):
        for t1 in range(baseStart - 12, baseStart):
            if t1 - t0 < 20: continue
            d = np.abs(rgb[t0].astype(int) - rgb[t1].astype(int)).sum() + 400 * ((al[t0] > 0) ^ (al[t1] > 0)).sum()
            if d < best: best, cut = d, (t0, t1)
    name = f'pillar_{n}.png'
    Image.fromarray(np.dstack([rgb, al])).save(os.path.join(OUT, name))
    cx = int(np.round(np.flatnonzero(al[cut[0]] > 0).mean()))
    man['pillars'].append({'img': name, 'w': W, 'h': H, 'cap': capEnd, 'tile': list(map(int, cut)), 'base': baseStart, 'shaftW': shaftW, 'cx': cx, 'broken': n == 3})
    print(name, W, H, 'capital to', capEnd, 'tile', cut, 'base from', baseStart, 'shaft', shaftW)
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
