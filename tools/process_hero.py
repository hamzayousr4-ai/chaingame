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
SHEETS = {'sheet1': [8] * 6, 'sheet1b': [6, 8, 8, 4, 4], 'sheet2': [4, 2, 3, 3, 3, 4]}   # frames in each row
# the standing frame each sheet is scaled by (its height = TARGET_H)
REF = {'sheet1': [(0, c) for c in range(8)], 'sheet1b': [(0, c) for c in range(6)], 'sheet2': [(3, 2)]}
ANIMS = {
  'idle':   ('sheet1b', [(0, c) for c in range(6)], 6, True),
  'run':    ('sheet1b', [(1, c) for c in range(8)], 12, True),
  'sprint': ('sheet1b', [(2, c) for c in range(8)], 15, True),
  'rise':   ('sheet2', [(0, c) for c in range(4)], 12, False),
  'apex':   ('sheet2', [(1, c) for c in range(2)], 6, True),
  'fall':   ('sheet2', [(2, c) for c in range(3)], 8, True),
  'land':   ('sheet2', [(3, c) for c in range(3)], 16, False),
  'wallSlide': ('sheet2', [(4, c) for c in range(3)], 6, True),
  'wallKick':  ('sheet2', [(5, c) for c in range(4)], 18, False),
  'skid':   ('sheet1b', [(3, c) for c in range(4)], 10, False),
  'slide':  ('sheet1b', [(4, c) for c in range(4)], 12, False),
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

sheets = {}
for name in SHEETS:
    sheets[name] = unwall(key(Image.open(os.path.join(ROOT, 'src', name + '.png'))))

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

def cell(sheet, r, c):
    x0, y0, x1, y1 = GRID[sheet][r][c]
    return sheets[sheet].crop((x0, y0, x1, y1))

# scale from the idle frames' height
SCALES = {}
for name, counts in SHEETS.items():
    hs = [bbox(cell(name, r, c))[3] - bbox(cell(name, r, c))[1] for r, c in REF[name]]
    SCALES[name] = (sum(hs) / len(hs)) / TARGET_H
print('source px per fine px:', {k: round(v, 2) for k, v in SCALES.items()})

def shrink(im, SCALE):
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
    return sample(best[1], best[2], False)

frames = {}
for a, (sh, cells, fps, loop) in ANIMS.items():
    frames[a] = [shrink(cell(sh, r, c), SCALES[sh]) for r, c in cells]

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
    fs = [q(f) for f in fs]
    W = sum(f.width for f in fs) + len(fs); H = max(f.height for f in fs)
    strip = Image.new('RGBA', (W, H)); x = 0; meta = []
    for f in fs:
        # anchor: torso centre (middle band of opaque columns), feet = bottom
        A = f.getchannel('A').load(); band = range(int(f.height * 0.3), int(f.height * 0.6))
        xs = [xx for yy in band for xx in range(f.width) if A[xx, yy]]
        ax = round(sum(xs) / len(xs)) if xs else f.width // 2
        strip.paste(f, (x, H - f.height))
        meta.append([x, H - f.height, f.width, f.height, ax])
        x += f.width + 1
    strip.save(os.path.join(ROOT, a + '.png'))
    _, _, fps, loop = ANIMS[a]
    man['anims'][a] = {'img': a + '.png', 'frames': meta, 'fps': fps, 'loop': loop}
json.dump(man, open(os.path.join(ROOT, 'manifest.json'), 'w'))
print('wrote', len(man['anims']), 'animations')
