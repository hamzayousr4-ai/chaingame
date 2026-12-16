# Hero animation sheets -> one strip per animation at the game's fine-pixel scale.
# Each sheet is a grid of cells on magenta. Frames are cut, keyed, shrunk by a
# block-mode filter (each output pixel takes the most common colour of its block,
# so edges stay crisp: one art pixel = one fine pixel), quantised to one shared
# palette, and anchored by the feet (x = centre of the torso, y = lowest pixel).
# Usage: python3 tools/process_hero.py   (reads art/generated/hero/src/*.png + map below)
import json, os
from collections import Counter
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'art', 'generated', 'hero')
TARGET_H = 46            # standing hero height in fine px (hitbox is 40 + hair)
# sheet -> (cols, rows); anims: name -> (sheet, [(row, col), ...], fps, loop)
SHEETS = {'sheet1': [8] * 6, 'sheet1b': [6, 8, 8, 4, 4], 'sheet2': [4, 2, 3, 3, 3, 4], 'sheet3': [4, 5, 3, 4, 4, 3]}   # frames in each row
# the standing frame each sheet is scaled by (its height = TARGET_H)
REF = {'sheet1': [(0, c) for c in range(8)], 'sheet1b': [(0, c) for c in range(6)], 'sheet2': [(3, 2)], 'sheet3': [(0, 0)]}
ANIMS = {
  'idle':   ('sheet1b', [(0, c) for c in range(6)], 2.2, True),
  'run':    ('sheet1b', [(1, c) for c in range(8)], 12, True),
  'sprint': ('sheet1b', [(2, c) for c in range(8)], 15, True),
  'rise':   ('sheet2', [(0, c) for c in range(4)], 12, False),
  'apex':   ('sheet2', [(1, c) for c in range(2)], 6, True),
  'fall':   ('sheet2', [(2, c) for c in range(3)], 8, True),
  'land':   ('sheet2', [(3, c) for c in range(3)], 16, False),
  'wallSlide': ('sheet2', [(4, 0), (4, 1)], 5, True),
  'wallKick':  ('sheet2', [(5, c) for c in range(4)], 18, False),
  'skid':   ('sheet1b', [(3, c) for c in range(4)], 10, False),
  'slide':  ('sheet1b', [(4, c) for c in range(4)], 12, False),
  'throw':  ('sheet3', [(0, c) for c in range(4)], 16, False),
  'swing':  ('sheet3', [(1, c) for c in range(5)], 1, False),      # picked by swing angle, not time
  'zip':    ('sheet3', [(2, c) for c in range(3)], 10, False),
  'slamWind': ('sheet3', [(3, 0), (3, 1)], 14, False),
  'slam':   ('sheet3', [(3, 2)], 1, False),
  'slamLand': ('sheet3', [(3, 3)], 1, False),
  'mantle': ('sheet3', [(4, 2), (4, 3)], 12, False),
  'hurt':   ('sheet3', [(5, c) for c in range(3)], 12, False),
  'turn':   ('sheet1', [(4, c) for c in range(8)], 12, False),
  'idle2':  ('sheet1', [(5, c) for c in range(8)], 6, True),
}

def key(im):
    im = im.convert('RGBA'); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if r > 150 and b > 150 and g < 110 and abs(r - b) < 90: px[x, y] = (0, 0, 0, 0)
            elif r > 120 and b > 120 and g < r - 60 and g < b - 60: px[x, y] = (0, 0, 0, 0)   # magenta fringe
            elif r > b + 20 and b > g + 30 and r > 140: px[x, y] = (min(r, (g + b) // 2 + 40), g, min(b, g + 30), a)  # despill pink edges
    return im

def bbox(im):
    return im.getchannel('A').point(lambda a: 255 if a > 0 else 0).getbbox()

def unwall(im):
    # a wall drawn as a thin dark vertical line: remove runs of dark pixels much
    # taller than any part of the figure, at most 4 px wide
    px = im.load(); W, H = im.size
    dark = lambda p: p[3] and p[0] + p[1] + p[2] < 170
    for x in range(W):
        y = 0
        while y < H:
            if dark(px[x, y]):
                y0 = y
                while y < H and dark(px[x, y]): y += 1
                if y - y0 > 60:
                    for yy in range(max(0, y0 - 50), min(H, y + 50)):
                        for dx in (-2, -1, 0, 1, 2):
                            if 0 <= x + dx < W and dark(px[x + dx, yy]) and not (0 <= x + dx + 3 < W and px[x + dx + 3, yy][3] and 0 <= x + dx - 3 and px[x + dx - 3, yy][3]):
                                px[x + dx, yy] = (0, 0, 0, 0)
            y += 1
    return im

def unledge(im):
    t = im.transpose(Image.Transpose.TRANSPOSE); unwall(t)
    return t.transpose(Image.Transpose.TRANSPOSE)

sheets = {}
for name in SHEETS:
    sheets[name] = unledge(unwall(key(Image.open(os.path.join(ROOT, 'src', name + '.png')))))

def bands(mask, axis, n):
    # split along an axis at the empty gaps: the n largest runs of filled lines
    W, H = mask.size; m = mask.load()
    L = H if axis == 1 else W
    filled = [any(m[x, i] if axis == 1 else m[i, x] for x in range(W if axis == 1 else H)) for i in range(L)]
    runs, start = [], None
    for i, f in enumerate(filled + [False]):
        if f and start is None: start = i
        if not f and start is not None: runs.append((start, i)); start = None
    # merge runs separated by tiny gaps (a stray pixel line) until n remain
    while len(runs) > n:
        k = min(range(len(runs) - 1), key=lambda j: runs[j + 1][0] - runs[j][1])
        runs[k:k + 2] = [(runs[k][0], runs[k + 1][1])]
    return runs

GRID = {}
for name, counts in SHEETS.items():
    im = sheets[name]; A = im.getchannel('A').point(lambda a: 255 if a > 0 else 0)
    rb = bands(A, 1, len(counts)); GRID[name] = []
    for (y0, y1), cols in zip(rb, counts):
        strip = A.crop((0, y0, im.width, y1))
        GRID[name].append([(x0, y0, x1, y1) for (x0, x1) in bands(strip, 0, cols)])

def figure_only(im):
    # keep the figure: the biggest connected blob and anything sizeable touching
    # near it; drop loose specks (speed lines, dust puffs, stars) and thin rope
    W, H = im.size; A = im.getchannel('A').load(); seen = [[0] * W for _ in range(H)]; comps = []
    for y in range(H):
        for x in range(W):
            if A[x, y] and not seen[y][x]:
                st, pts = [(x, y)], []; seen[y][x] = 1
                while st:
                    a, b = st.pop(); pts.append((a, b))
                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            u, v = a + dx, b + dy
                            if 0 <= u < W and 0 <= v < H and A[u, v] and not seen[v][u]: seen[v][u] = 1; st.append((u, v))
                comps.append(pts)
    if not comps: return im
    big = max(len(c) for c in comps); px = im.load()
    for c in comps:
        if len(c) < big * 0.25:
            for (a, b) in c: px[a, b] = (0, 0, 0, 0)
    return im

def unrope(im, scale):
    # a rope drawn above the hands (swing poses): trim top rows no wider than a rope
    W, H = im.size; px = im.load()
    for y in range(H):
        n = sum(1 for x in range(W) if px[x, y][3])
        if n == 0: continue
        if n > scale * 2.4: break
        for x in range(W): px[x, y] = (0, 0, 0, 0)
    return im

from PIL import ImageFilter
def unchain(im, scale, f=2.2):
    # The generator drew a coiled chain in his hand in nearly every frame; the game
    # draws the real chain, so it goes. The chain is a strand much thinner than any
    # limb: open the silhouette (erode then grow back) at about an arm's width, and
    # what disappears is thin. Thin parts that aren't scarf cream (the scarf tails
    # are thin too) and aren't hair (the top fifth) are removed.
    A = im.getchannel('A').point(lambda a: 255 if a else 0)
    k = max(3, int(scale * f) | 1)
    opened = A.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
    W, H = im.size; px = im.load(); O = opened.load(); M = A.load()
    b = A.getbbox()
    if not b: return im
    top = b[1] + (b[3] - b[1]) * 0.2
    cream = lambda p: p[0] > 150 and p[1] > 130 and p[0] - p[2] > 25 and p[1] - p[2] > 12
    for y in range(H):
        if y < top: continue
        for x in range(W):
            if M[x, y] and not O[x, y] and not cream(px[x, y]): px[x, y] = (0, 0, 0, 0)
    return im

def cell(sheet, r, c):
    x0, y0, x1, y1 = GRID[sheet][r][c]
    im = figure_only(sheets[sheet].crop((x0, y0, x1, y1)))
    sc = SCALES.get(sheet, 4.6)
    if sheet == 'sheet3' and r == 1: im = unrope(im, sc)
    f = 3.0 if (sheet == 'sheet1b' and r >= 3) else 2.2   # coils lying on the floor are fatter
    before = im.copy()
    out = figure_only(unchain(im, sc, f))
    # the hand: where the painted chain met the body. Take the biggest removed
    # piece (the coil; hair wisps and specks are small), and where it touches what
    # was kept, its topmost contact cluster is the grip (the coil hangs below it).
    B, O = before.getchannel('A').load(), out.getchannel('A').load(); W, H = out.size
    rem = [[bool(B[x, y] and not O[x, y]) for x in range(W)] for y in range(H)]
    seen = [[False] * W for _ in range(H)]; comps = []
    for y in range(H):
        for x in range(W):
            if rem[y][x] and not seen[y][x]:
                st, c = [(x, y)], []; seen[y][x] = True
                while st:
                    u, v = st.pop(); c.append((u, v))
                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            a2, b2 = u + dx, v + dy
                            if 0 <= a2 < W and 0 <= b2 < H and rem[b2][a2] and not seen[b2][a2]: seen[b2][a2] = True; st.append((a2, b2))
                comps.append(c)
    out.hand = None
    if comps:
        coil = max(comps, key=len)
        if len(coil) > sc * sc * 6:
            pts = [(x, y) for (x, y) in coil if 0 < x < W - 1 and 0 < y < H - 1 and any(O[x + dx, y + dy] for dx in (-1, 0, 1) for dy in (-1, 0, 1))]
            if pts:
                clusters = []
                for pt in sorted(pts, key=lambda q: q[1]):
                    for cl in clusters:
                        if any(abs(pt[0] - q[0]) <= 5 and abs(pt[1] - q[1]) <= 5 for q in cl): cl.append(pt); break
                    else: clusters.append([pt])
                bb = out.getchannel('A').getbbox()
                fy0, fy1 = bb[1] + (bb[3] - bb[1]) * 0.3, bb[1] + (bb[3] - bb[1]) * 0.7
                # torso centre: middle of the opaque columns at mid height
                mid = [x for y in range(int(bb[1] + (bb[3] - bb[1]) * 0.35), int(bb[1] + (bb[3] - bb[1]) * 0.55)) for x in range(W) if O[x, y]]
                tx = sum(mid) / len(mid) if mid else W / 2
                cen = lambda c: (sum(q[0] for q in c) / len(c), sum(q[1] for q in c) / len(c))
                ok = [c for c in clusters if len(c) >= 2 and fy0 <= cen(c)[1] <= fy1]
                if ok:
                    best = max(ok, key=lambda c: abs(cen(c)[0] - tx) + len(c) * 0.2)   # the arm's end, away from the torso
                    out.hand = cen(best)
    return out

# scale from the idle frames' height
SCALES = {}
def rawcell(sheet, r, c):
    x0, y0, x1, y1 = GRID[sheet][r][c]
    return figure_only(sheets[sheet].crop((x0, y0, x1, y1)))
for name, counts in SHEETS.items():
    hs = [bbox(rawcell(name, r, c))[3] - bbox(rawcell(name, r, c))[1] for r, c in REF[name]]
    SCALES[name] = (sum(hs) / len(hs)) / TARGET_H
print('source px per fine px:', {k: round(v, 2) for k, v in SCALES.items()})

def shrink(im, SCALE):
    full = im
    b = bbox(im); im = im.crop(b)
    src = im.load()
    # the art has its own pixel grid: try each phase of the sampling grid and keep
    # the one whose blocks are most uniform, so one source pixel maps to one fine pixel
    def sample(px, py, score_only):
        W, H = int((im.width - px) / SCALE) + 1, int((im.height - py) / SCALE) + 1
        out = None if score_only else Image.new('RGBA', (W, H)); o = None if score_only else out.load()
        bad = 0
        for y in range(H):
            for x in range(W):
                x0 = int(px + x * SCALE); y0 = int(py + y * SCALE)
                x1 = max(x0 + 1, int(px + (x + 1) * SCALE)); y1 = max(y0 + 1, int(py + (y + 1) * SCALE))
                cnt, n = Counter(), 0
                for yy in range(y0, min(y1, im.height)):
                    for xx in range(x0, min(x1, im.width)):
                        p = src[xx, yy]; n += 1
                        cnt[(p[0] >> 4, p[1] >> 4, p[2] >> 4) if p[3] else None] += 1
                if not n: continue
                q, k = cnt.most_common(1)[0]; bad += n - k
                if not score_only and q is not None:
                    # the block's real colour: average of the pixels in the winning bucket
                    pix = [src[xx, yy] for yy in range(y0, min(y1, im.height)) for xx in range(x0, min(x1, im.width)) if src[xx, yy][3] and (src[xx, yy][0] >> 4, src[xx, yy][1] >> 4, src[xx, yy][2] >> 4) == q]
                    o[x, y] = tuple(sum(c[i] for c in pix) // len(pix) for i in range(3)) + (255,)
        return bad if score_only else out
    best = min(((sample(px, py, True), px, py) for px in range(0, int(SCALE)) for py in range(0, int(SCALE))))
    out = sample(best[1], best[2], False)
    h = getattr(full, 'hand', None)
    out.hand = ((h[0] - b[0] - best[1]) / SCALE, (h[1] - b[1] - best[2]) / SCALE) if h else None
    return out

HAND_RULE = {'swing': 'top', 'zip': 'front', 'throw': 'front'}
def despeckle(f):
    # a lone pixel whose colour no neighbour shares is noise from the downscale:
    # it takes the most common colour around it (or goes, if it sticks out alone)
    px = f.load(); W, H = f.size; out = f.copy(); o = out.load()
    for y in range(H):
        for x in range(W):
            p = px[x, y]
            if not p[3]: continue
            nb = [px[x + dx, y + dy] for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)) if 0 <= x + dx < W and 0 <= y + dy < H]
            solid = [q for q in nb if q[3]]
            if len(solid) <= 1: o[x, y] = (0, 0, 0, 0); continue
            close = lambda q: abs(q[0] - p[0]) + abs(q[1] - p[1]) + abs(q[2] - p[2]) < 40
            if not any(close(q) for q in solid):
                o[x, y] = Counter(solid).most_common(1)[0][0]
    out.hand = getattr(f, 'hand', None)
    return out

area = lambda f: sum(1 for v in f.getchannel('A').tobytes() if v)
cells_cache = {}
def cellc(sh, r, c):
    if (sh, r, c) not in cells_cache: cells_cache[(sh, r, c)] = cell(sh, r, c)
    return cells_cache[(sh, r, c)]

# pass 1 at each sheet's scale; pass 2 rescales every animation so the body covers
# the same area as standing (the generator drew some rows smaller than others)
first = {a: [shrink(cellc(sh, r, c), SCALES[sh]) for r, c in cells] for a, (sh, cells, fps, loop) in ANIMS.items()}
A_IDLE = sum(area(f) for f in first['idle']) / len(first['idle'])
frames = {}
for a, (sh, cells, fps, loop) in ANIMS.items():
    k = (sum(area(f) for f in first[a]) / len(first[a]) / A_IDLE) ** 0.5
    if abs(k - 1) < 0.03: frames[a] = first[a]
    else: frames[a] = [shrink(cellc(sh, r, c), SCALES[sh] * k) for r, c in cells]
    frames[a] = [despeckle(f) for f in frames[a]]
    print(f'{a:10s} size x{1 / k:.2f}')

# one head per animation: the generator redraws the hair, mask and collar a little
# differently in every frame, which flickers when played. The best-drawn head of the
# animation (HEAD_REF) is laid onto every frame, at the spot that frame's own head
# matches it best, and the frame's old head pixels around it are cleared.
import numpy as np
HEAD_REF = {'run': 4, 'sprint': 4, 'skid': 0}
def head_of(f, frac=0.30):
    a = np.asarray(f).copy(); A = a[..., 3] > 0
    ys = np.where(A.any(1))[0]; y0 = ys[0]; y1 = y0 + int(round((ys[-1] - y0) * frac))
    h = a[y0:y1 + 1].copy()
    xs = np.where((h[..., 3] > 0).any(0))[0]
    return h[:, xs[0]:xs[-1] + 1], (xs[0], y0)
def put_head(f, head, ref_pos):
    a = np.asarray(f).astype(int).copy(); H, W = a.shape[:2]; hh, hw = head.shape[:2]
    best = None
    for dy in range(-5, 6):
        for dx in range(-6, 7):
            x0, y0 = ref_pos[0] + dx, ref_pos[1] + dy
            if x0 < 0 or y0 < 0 or x0 + hw > W or y0 + hh > H: continue
            reg = a[y0:y0 + hh, x0:x0 + hw]
            m = head[..., 3] > 0; n = reg[..., 3] > 0
            # agreement of silhouette and colour where both are filled
            cost = (m ^ n).sum() * 60 + np.abs(reg[..., :3] - head[..., :3].astype(int))[m & n].sum() / 3
            if best is None or cost < best[0]: best = (cost, x0, y0)
    if not best: return f
    _, x0, y0 = best
    out = a.copy(); m = head[..., 3] > 0
    # clear the old head: everything in the head box above the collar's lowest rows
    box = out[max(0, y0 - 2):y0 + hh - 2, max(0, x0 - 2):min(W, x0 + hw + 2)]
    box[..., 3] = 0
    reg = out[y0:y0 + hh, x0:x0 + hw]; reg[m] = head[m]
    im = Image.fromarray(out.astype('uint8'), 'RGBA'); im.hand = getattr(f, 'hand', None)
    return im
for a, ri in HEAD_REF.items():
    if a not in frames: continue
    ref = frames[a][ri]
    head, pos = head_of(ref)
    out = []
    for i, f in enumerate(frames[a]):
        if i == ri: out.append(f); continue
        # where this frame's head starts, from its own top
        _, fpos = head_of(f)
        out.append(put_head(f, head, fpos))
    frames[a] = out

# idle: the generated idle frames don't agree with each other pixel for pixel, so the
# idle is one clean standing frame breathing: the body above the belt sinks a pixel
# and rises again, the hair settles a beat later
def breathe(f):
    W, H = f.size; out = []
    belt = int(H * 0.45); hair = int(H * 0.22)
    for step in (0, 1, 1, 0):
        g = Image.new('RGBA', (W, H)); g.paste(f.crop((0, belt, W, H)), (0, belt))
        g.alpha_composite(f.crop((0, 0, W, belt)), (0, step))
        g.hand = (f.hand[0], f.hand[1] + step) if f.hand else None
        out.append(g)
    return out
frames['idle'] = breathe(frames['idle'][0])

# one shared palette for every frame, so the hero never shifts colour between poses
allpx = Image.new('RGBA', (sum(f.width for fs in frames.values() for f in fs), 64))
x = 0
for fs in frames.values():
    for f in fs: allpx.paste(f, (x, 0)); x += f.width
pal = allpx.convert('RGB').quantize(28, method=Image.Quantize.MEDIANCUT)
def q(f):
    rgb = f.convert('RGB').quantize(palette=pal, dither=Image.Dither.NONE).convert('RGB').convert('RGBA')
    rgb.putalpha(f.getchannel('A')); return rgb

man = {'anims': {}}
for a, fs in frames.items():
    hands = [f.hand for f in fs]
    fs2 = [q(f) for f in fs]
    for f, h in zip(fs2, hands): f.hand = h
    fs = fs2
    W = sum(f.width for f in fs) + len(fs); H = max(f.height for f in fs)
    strip = Image.new('RGBA', (W, H)); x = 0; meta = []
    for f in fs:
        # anchor: torso centre (middle band of opaque columns), feet = bottom
        A = f.getchannel('A').load(); band = range(int(f.height * 0.3), int(f.height * 0.6))
        xs = [xx for yy in band for xx in range(f.width) if A[xx, yy]]
        ax = round(sum(xs) / len(xs)) if xs else f.width // 2
        strip.paste(f, (x, H - f.height))
        # where the chain leaves the hand (fine px in the frame)
        rule = HAND_RULE.get(a, 'front')
        if rule == 'top':      # both hands overhead: the top of the figure
            ys = [yy for yy in range(f.height) if any(A[xx, yy] for xx in range(f.width))]; y0 = ys[0] + 1
            row = [xx for xx in range(f.width) if A[xx, y0]]; hand = (sum(row) / len(row), y0)
        elif rule == 'front' or not f.hand:   # the arm reaching forward: the front-most pixel of the upper body
            best = None
            for yy in range(int(f.height * 0.37), int(f.height * 0.56)):
                for xx in range(f.width - 1, -1, -1):
                    if A[xx, yy]:
                        if not best or xx > best[0]: best = (xx, yy)
                        break
            hand = best if rule == 'front' else (ax + 5, f.height * 0.55)
        else: hand = f.hand
        meta.append([x, H - f.height, f.width, f.height, ax, round(hand[0], 1), round(hand[1], 1)])
        x += f.width + 1
    # run cycles: keep the head level. A frame drawn shorter (legs tucked) is lifted
    # off the ground by the difference, so it reads as the airborne beat of a stride
    # instead of the whole body dropping; tall frames stay planted.
    if a in ('run', 'sprint'):
        hs = sorted(m[3] for m in meta); Hn = hs[int(len(hs) * 0.75)]
        for m in meta: m.append(max(0, min(4, Hn - m[3])))
    # a grip that jumps far from both neighbours is a misread: take their average
    if len(meta) >= 3:
        for i in range(len(meta)):
            p0, p1, p2 = meta[i - 1], meta[i], meta[(i + 1) % len(meta)]
            rel = lambda m: (m[5] - m[4], m[6] - m[3])     # from the anchor, from the feet
            a0, a1, a2 = rel(p0), rel(p1), rel(p2)
            d = lambda u, v: abs(u[0] - v[0]) + abs(u[1] - v[1])
            if d(a1, a0) > 10 and d(a1, a2) > 10 and d(a0, a2) < 10:
                p1[5] = round(p1[4] + (a0[0] + a2[0]) / 2, 1); p1[6] = round(p1[3] + (a0[1] + a2[1]) / 2, 1)
    strip.save(os.path.join(ROOT, a + '.png'))
    _, _, fps, loop = ANIMS[a]
    man['anims'][a] = {'img': a + '.png', 'frames': meta, 'fps': fps, 'loop': loop}
json.dump(man, open(os.path.join(ROOT, 'manifest.json'), 'w'))
print('wrote', len(man['anims']), 'animations')
