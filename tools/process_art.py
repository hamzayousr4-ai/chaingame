# Turn generated images into game assets on the FINE pixel grid (the Keeper's
# density: 1 canvas pixel = half a world pixel). Every art pixel becomes exactly
# one game pixel, never stretched (DESIGN.md art rule). Steps per image:
#   key out the magenta background -> shrink by the image's own art-pixel size
#   (area average over opaque pixels only) -> snap colours to a small palette ->
#   remove near-black silhouette edges (no black outlines, ever) -> crisp alpha.
# Usage: python3 tools/process_art.py art/generated/yard/src art/generated/yard
import sys, json, os
import numpy as np
from PIL import Image
from collections import deque

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

def load(name):
    return np.asarray(Image.open(os.path.join(SRC, name)).convert('RGB')).astype(np.float32)

def magenta_alpha(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # magenta: strong red and blue, weak green
    m = (r > 150) & (b > 150) & (g < 110) & (np.abs(r - b) < 90)
    # edge pixels the generator blended into the magenta also go (they carry a pink cast)
    m |= ((r - g) > 70) & ((b - g) > 70) & ((r + b) > 250)
    return (~m).astype(np.float32)

def shrink(a, alpha, k, out_w=None, out_h=None):
    H, W = a.shape[:2]
    ow = out_w or int(round(W / k)); oh = out_h or int(round(H / k))
    rgb = np.zeros((oh, ow, 3), np.float32); al = np.zeros((oh, ow), np.float32)
    ys = np.linspace(0, H, oh + 1).astype(int); xs = np.linspace(0, W, ow + 1).astype(int)
    for j in range(oh):
        for i in range(ow):
            blk = a[ys[j]:ys[j + 1], xs[i]:xs[i + 1]]; wa = alpha[ys[j]:ys[j + 1], xs[i]:xs[i + 1]]
            cov = wa.mean()
            al[j, i] = cov
            if cov > 0:
                # the block's most typical opaque colour (median), not a blur
                px = blk[wa > 0.5].reshape(-1, 3)
                rgb[j, i] = np.median(px, axis=0) if len(px) else blk.reshape(-1, 3).mean(0)
    return rgb, (al > 0.5).astype(np.uint8)

def quantize(rgb, mask, n):
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    q = img.quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    return np.asarray(q).astype(np.float32)

def no_black_edges(rgb, mask):
    # any very dark pixel on the silhouette edge takes a darkened shade of the colour inside it
    H, W = mask.shape
    out = rgb.copy()
    lum = rgb @ np.array([0.3, 0.59, 0.11], np.float32)
    for y in range(H):
        for x in range(W):
            if not mask[y, x] or lum[y, x] > 22: continue
            edge = any(not (0 <= y + dy < H and 0 <= x + dx < W and mask[y + dy, x + dx]) for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            if not edge: continue
            inner = [rgb[y + dy, x + dx] for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= y + dy < H and 0 <= x + dx < W and mask[y + dy, x + dx] and lum[y + dy, x + dx] > 22]
            if inner: out[y, x] = np.mean(inner, axis=0) * 0.75
    return out

def despill(rgb, mask):
    # leftover magenta cast on cool palettes: pull red down toward the green-blue average
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    spill = (mask > 0) & ((r - g) > 14) & ((b - g) > 14) & (r > g + (b - g) * 0.35)
    out = rgb.copy()
    out[..., 0] = np.where(spill, g + (r - g) * 0.2, r)
    return out

def drop_spill_edges(rgb, mask):
    # fringe pixels with a pink cast on the silhouette edge are background bleed: drop them
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    spill = (mask > 0) & ((r - g) > 10) & ((b - g) > 10)
    m = mask.copy()
    for _ in range(2):
        edge = np.zeros_like(m, bool)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            edge |= np.roll(np.roll(m, dy, 0), dx, 1) == 0
        m = np.where(spill & edge & (m > 0), 0, m)
    return m

def save(rgb, mask, name):
    if SCALE.get('despill'): mask = drop_spill_edges(rgb, mask); rgb = despill(rgb, mask)
    a = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), (mask * 255).astype(np.uint8)])
    Image.fromarray(a, 'RGBA').save(os.path.join(OUT, name))
    return a.shape[1], a.shape[0]

manifest = {}
# art-pixel size per image (source px per game px); override in <src>/scales.json
SCALE = {'far': 3.0, 'mid': 4.5, 'near': 6.0, 'sky': 6.3, 'ground': None, 'edges': 6.0}
_sp = os.path.join(SRC, 'scales.json')
if os.path.exists(_sp): SCALE.update(json.load(open(_sp)))

# ---------- parallax strips ----------
def strip(name, k, colors):
    a = load(name + '.png'); al = magenta_alpha(a)
    rgb, m = shrink(a, al, k)
    rgb = quantize(rgb, m, colors); rgb = no_black_edges(rgb, m)
    # seamless wrap: cut both ends at the columns where the skyline is lowest
    # (just the solid base), so the repeat joins on plain base and never shows
    H, W = m.shape
    top = np.array([np.argmax(m[:, x] > 0) if m[:, x].any() else H for x in range(W)])
    q = W // 6
    left = int(np.argmax(top[:q])); right = W - q + int(np.argmax(top[W - q:]))
    rgb, m = rgb[:, left:right], m[:, left:right]
    # the base row colour continues below the strip in game
    base = rgb[-1, rgb.shape[1] // 2].tolist()
    w, h = save(rgb, m, name + '.png')
    manifest[name] = {'w': w, 'h': h, 'base': [int(v) for v in base]}

# a vertical biome's layers tile both ways and come from process_vertical.py: keep
# what it wrote and only add the ground and edge pieces here
if SCALE.get('vertical'):
    _mp = os.path.join(OUT, 'manifest.json')
    if os.path.exists(_mp): manifest.update(json.load(open(_mp)))
else:
    strip('far', SCALE['far'], 20)
    strip('mid', SCALE['mid'], 24)
    strip('near', SCALE['near'], 24)

# ---------- indoors: a back wall image instead of a sky (kept whole, at its true pixel size) ----------
if SCALE.get('vertical'):
    sky_items = []
elif os.path.exists(os.path.join(SRC, 'back.png')):
    a = load('back.png')
    rgb, m = shrink(a, np.ones(a.shape[:2], np.float32), SCALE.get('back', 6.0))
    rgb = quantize(rgb, m, 24)
    save(rgb, m, 'back.png')
    manifest['back'] = {'w': int(rgb.shape[1]), 'h': int(rgb.shape[0]),
                        'top': np.median(rgb[:3].reshape(-1, 3), 0).astype(int).tolist(),
                        'bottom': np.median(rgb[-3:].reshape(-1, 3), 0).astype(int).tolist()}
    sky_items = []
else:
    # ---------- sky: rebuild the gradient at full size, keep moon / clouds / stars at their true size ----------
    a = load('sky.png'); H, W = a.shape[:2]
    k = SCALE['sky']
    rowmed = np.median(a, axis=1)                       # the gradient, per source row
    fh = 360
    stops = [rowmed[int(i * (H - 1) / 11)].astype(int).tolist() for i in range(12)]
    diff = np.abs(a - rowmed[:, None, :]).sum(2)
    objmask = (diff > 36).astype(np.float32)
    rgb, m = shrink(a, objmask, k)
    rgb = quantize(rgb, m, 16); rgb = no_black_edges(rgb, m)
    # pieces: connected components, each placed at its relative position on a 640x360 sky
    from collections import deque
    oh, ow = m.shape; seen = np.zeros_like(m); pieces = []
    for y in range(oh):
        for x in range(ow):
            if not m[y, x] or seen[y, x]: continue
            qd = deque([(y, x)]); seen[y, x] = 1; pts = []
            while qd:
                cy, cx = qd.popleft(); pts.append((cy, cx))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < oh and 0 <= nx < ow and m[ny, nx] and not seen[ny, nx]: seen[ny, nx] = 1; qd.append((ny, nx))
            ys = [p[0] for p in pts]; xs = [p[1] for p in pts]
            y0, y1, x0, x1 = min(ys), max(ys) + 1, min(xs), max(xs) + 1
            pieces.append((y0, y1, x0, x1, len(pts)))
    # every piece keeps its own size; only its position is spread over the 640x360 view
    ov_rgb = np.zeros((360, 640, 3), np.float32); ov_m = np.zeros((360, 640), np.uint8); sky_items = []
    for (y0, y1, x0, x1, n) in pieces:
        cx = (x0 + x1) / 2 / ow * 640; cy = (y0 + y1) / 2 / oh * 360
        X0, Y0 = int(round(cx - (x1 - x0) / 2)), int(round(cy - (y1 - y0) / 2))
        for y in range(y0, y1):
            for x in range(x0, x1):
                if m[y, x] and 0 <= Y0 + y - y0 < 360 and 0 <= X0 + x - x0 < 640:
                    ov_rgb[Y0 + y - y0, X0 + x - x0] = rgb[y, x]; ov_m[Y0 + y - y0, X0 + x - x0] = 1
        sky_items.append(n)
    save(ov_rgb, ov_m, 'sky_overlay.png')
    manifest['sky'] = {'stops': stops, 'overlay': 'sky_overlay.png'}

# ---------- ground texture (tiles) ----------
a = load('ground.png')
_gk = SCALE['ground'] or 1254 / 152
_gs = int(round(a.shape[1] / _gk))
rgb, m = shrink(a, np.ones(a.shape[:2], np.float32), _gk, _gs, _gs)
rgb = quantize(rgb, m, 20)
# make it wrap: blend nothing (pixel art); instead mirror-match by cutting where the
# left/right and top/bottom columns are most alike
def best_cut(arr, axis):
    n = arr.shape[axis]; best, bi = 1e18, n
    for c in range(n - 12, n + 1):
        a0 = np.take(arr, 0, axis=axis); a1 = np.take(arr, c - 1, axis=axis)
        d = np.abs(a0 - a1).sum()
        if d < best: best, bi = d, c
    return bi
cw = best_cut(rgb, 1); ch = best_cut(rgb, 0)
rgb = rgb[:ch, :cw]; m = m[:ch, :cw]
w, h = save(rgb, m, 'ground.png')
manifest['ground'] = {'w': w, 'h': h}

# the ground's palette, darkest to lightest (edge pieces are recoloured from it)
_g = np.asarray(Image.open(os.path.join(OUT, 'ground.png')).convert('RGB')).reshape(-1, 3).astype(np.float32)
_u = np.unique(_g, axis=0); _l = _u @ np.array([0.3, 0.59, 0.11])
GROUND_PAL = _u[np.argsort(_l)]
GROUND_L = np.sort(_l)

# ---------- edge pieces (sprite sheet -> components, sorted into kinds by row) ----------
a = load('edges.png'); al = magenta_alpha(a)
rgb, m = shrink(a, al, SCALE['edges'])
rgb = quantize(rgb, m, 24); rgb = no_black_edges(rgb, m)
oh, ow = m.shape; seen = np.zeros_like(m); comps = []
for y in range(oh):
    for x in range(ow):
        if not m[y, x] or seen[y, x]: continue
        qd = deque([(y, x)]); seen[y, x] = 1; pts = []
        while qd:
            cy, cx = qd.popleft(); pts.append((cy, cx))
            for dy in (-2, -1, 0, 1, 2):
                for dx in (-2, -1, 0, 1, 2):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < oh and 0 <= nx < ow and m[ny, nx] and not seen[ny, nx]: seen[ny, nx] = 1; qd.append((ny, nx))
        if len(pts) < 12: continue
        ys = [p[0] for p in pts]; xs = [p[1] for p in pts]
        comps.append([min(ys), max(ys) + 1, min(xs), max(xs) + 1])
comps.sort(key=lambda c: (c[0] + c[1]) / 2)
# group into rows by vertical centre
rows = []
for c in comps:
    cyc = (c[0] + c[1]) / 2
    if rows and abs(cyc - rows[-1][0]) < 10: rows[-1][1].append(c)
    else: rows.append([cyc, [c]])
kinds = SCALE.get('kinds') or ['grass', 'grass', 'grass', 'cap', 'roots', 'rock', 'bush']
edges = {}
for ri, (cyc, cs) in enumerate(rows):
    cs.sort(key=lambda c: c[2])
    for ci, (y0, y1, x0, x1) in enumerate(cs):
        kind = kinds[ri] if ri < len(kinds) else 'misc'
        if kind == 'bush' and (x1 - x0) < (y1 - y0) * 0.6: kind = 'vine'
        if kind == 'rock' and (x1 - x0) > 22: kind = 'rubble'
        sub, sm = rgb[y0:y1, x0:x1].copy(), m[y0:y1, x0:x1]
        # earth-coloured parts (everything that isn't green foliage) take the ground
        # texture's own colours, matched by brightness, so pieces and ground are one material
        cov0 = sm.mean(1); band0 = int(np.argmax(cov0 > 0.85)) if (cov0 > 0.85).any() else 0
        for yy in range(sub.shape[0]):
            if kind in ('bush', 'vine'): break                           # foliage keeps all its colours
            if kind in ('grass', 'cap') and yy < band0 + 3: continue     # the grass itself; only the soil fringe below is recoloured
            for xx in range(sub.shape[1]):
                if not sm[yy, xx]: continue
                r_, g_, b_ = sub[yy, xx]
                if g_ > b_ + 4 and g_ > r_ + 2: continue                 # foliage keeps its greens
                if r_ > 160 and g_ > 140: continue                       # pale flowers
                l = (0.3 * r_ + 0.59 * g_ + 0.11 * b_)
                sub[yy, xx] = GROUND_PAL[int(np.argmin(np.abs(GROUND_L - l)))]
        nm = f'{kind}_{len(edges.get(kind, []))}.png'
        w, h = save(sub, sm, nm)
        # for grass and caps: the row where the solid band begins (the surface line)
        cov = sm.mean(1)
        band = int(np.argmax(cov > 0.85)) if (cov > 0.85).any() else 0
        edges.setdefault(kind, []).append({'img': nm, 'w': w, 'h': h, 'band': band})
manifest['edges'] = edges
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
print(json.dumps({k: (v if k != 'edges' else {kk: len(vv) for kk, vv in v.items()}) for k, v in manifest.items() if k not in ('sky', 'back')}, indent=None))
print('sky pieces', len(sky_items))
