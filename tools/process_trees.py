# Forest tree kit -> fine-pixel pieces for the terrain painter.
# src/trunks.png: [bark section (tiles vertically), base with roots, top splitting into limbs]
# src/crown.png: one leafy crown. src/canopy.png: canopy underside, seamless left to right.
# Each is keyed off magenta and shrunk by its own pixel size (one art pixel = one fine
# pixel), sampling on the phase of the art's own grid that gives the cleanest blocks.
import json, os
import numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(__file__), '..', 'art', 'generated', 'trees')
PX = {'trunks': 5.7, 'crown': 6.5, 'canopy': 7.6}

def key(im):
    a = np.asarray(im.convert('RGBA')).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = (r > 140) & (b > 140) & (g < 120) & (np.abs(r - b) < 110)
    a[mag, 3] = 0
    # pink fringe on the edges: pull it toward the neighbouring greens
    fr = (a[..., 3] > 0) & (r > g + 25) & (b > g + 25)
    a[fr, 0] = a[fr, 1] - 10; a[fr, 2] = np.minimum(a[fr, 2], a[fr, 1] + 10)
    return np.clip(a, 0, 255)

def shrink(a, s):
    H, W = a.shape[:2]; best = None
    for py in range(int(s)):
        for px in range(int(s)):
            # cost: colour spread inside each block (sampled sparsely)
            ys = (py + np.arange(int((H - py) / s)) * s).astype(int); xs = (px + np.arange(int((W - px) / s)) * s).astype(int)
            c = a[ys][:, xs, :3]; c2 = a[np.minimum(H - 1, ys + int(s * 0.6))][:, np.minimum(W - 1, xs + int(s * 0.6)), :3]
            cost = np.abs(c - c2).sum()
            if best is None or cost < best[0]: best = (cost, px, py)
    _, px, py = best
    h, w = int((H - py) / s), int((W - px) / s)
    out = np.zeros((h, w, 4), np.uint8)
    for j in range(h):
        y0 = int(py + j * s); y1 = max(y0 + 1, int(py + (j + 1) * s))
        for i in range(w):
            x0 = int(px + i * s); x1 = max(x0 + 1, int(px + (i + 1) * s))
            blk = a[y0:y1, x0:x1].reshape(-1, 4)
            op = blk[blk[:, 3] > 0]
            if len(op) * 2 < len(blk): continue
            # the block's colour: the most common colour (quantised), averaged
            q = (op[:, :3] >> 3)
            keys, inv, cnt = np.unique(q, axis=0, return_inverse=True, return_counts=True)
            k = np.argmax(cnt); sel = op[inv.ravel() == k]
            out[j, i, :3] = sel[:, :3].mean(0); out[j, i, 3] = 255
    return out

def crop(a):
    ys, xs = np.where(a[..., 3] > 0)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

def pieces_by_columns(a, n):
    # split at the widest empty column gaps into n pieces
    filled = (a[..., 3] > 0).any(0); runs = []; s = None
    for i, f in enumerate(list(filled) + [False]):
        if f and s is None: s = i
        if not f and s is not None: runs.append([s, i]); s = None
    while len(runs) > n:
        k = min(range(len(runs) - 1), key=lambda j: runs[j + 1][0] - runs[j][1]); runs[k:k + 2] = [[runs[k][0], runs[k + 1][1]]]
    return [crop(a[:, x0:x1]) for x0, x1 in runs]

man = {}
src = lambda n: Image.open(os.path.join(ROOT, 'src', n + '.png'))
trunk = shrink(key(src('trunks')), PX['trunks'])
from scipy import ndimage
lab, n = ndimage.label(trunk[..., 3] > 0, structure=np.ones((3, 3)))
sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
big = sorted(np.argsort(sizes)[-3:] + 1, key=lambda k: np.where(lab == k)[1].min())   # left to right
parts = []
for k in big:
    m = lab == k; a = trunk.copy(); a[~m] = 0
    # keep small bits (moss tufts) sitting right against this piece
    grow = ndimage.binary_dilation(m, iterations=3)
    a[grow & (trunk[..., 3] > 0) & ~m] = trunk[grow & (trunk[..., 3] > 0) & ~m]
    parts.append(crop(a))
bark, base, top = parts
crown = crop(shrink(key(src('crown')), PX['crown']))
canopy = crop(shrink(key(src('canopy')), PX['canopy']))
import colorsys
def grade(a):
    # into the forest's light: greens turned toward teal, a little less saturated,
    # the darks pulled toward the deep teal of the playfield shadows
    out = a.copy(); h, w = a.shape[:2]
    for y in range(h):
        for x in range(w):
            if not a[y, x, 3]: continue
            r, g, b = a[y, x, :3] / 255
            H, S, V = colorsys.rgb_to_hsv(r, g, b)
            H = H + (0.47 - H) * 0.45; S *= 0.82; V = V * 0.95 + 0.02
            r, g, b = colorsys.hsv_to_rgb(H % 1, S, V)
            out[y, x, :3] = [int(r * 255), int(g * 255), int(b * 255)]
    return out
FOREST = os.path.join(ROOT, '..', 'forest')
for name, a in [('bark', bark), ('base', base), ('top', top), ('crown', crown), ('canopy', canopy)]:
    a = grade(a)
    Image.fromarray(a, 'RGBA').save(os.path.join(ROOT, name + '.png'))
    Image.fromarray(a, 'RGBA').save(os.path.join(FOREST, 'tree_' + name + '.png'))
    man[name] = {'img': name + '.png', 'w': int(a.shape[1]), 'h': int(a.shape[0])}
    print(name, a.shape[1], 'x', a.shape[0])
# where the trunk sits in the base and top pieces: the columns that line up with the bark
def span_at(a, row):
    xs = np.where(a[row, :, 3] > 0)[0]; return [int(xs.min()), int(xs.max())]
man['base']['neck'] = span_at(base, 1)            # the trunk's width where the base meets the bark
man['top']['neck'] = span_at(top, top.shape[0] - 2)
json.dump(man, open(os.path.join(ROOT, 'manifest.json'), 'w'))
# the forest's terrain painter loads them with the rest of the forest art
fm_path = os.path.join(FOREST, 'manifest.json'); fm = json.load(open(fm_path))
fm['trees'] = {k: dict(v, img='tree_' + v['img']) for k, v in man.items()}
json.dump(fm, open(fm_path, 'w'))
