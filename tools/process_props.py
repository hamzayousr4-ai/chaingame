# Props sheet -> individual sprites on the FINE pixel grid (1 art pixel = 1 game
# pixel), keyed, palette-snapped, no black edges; named by where they sit on the sheet.
# Usage: python3 tools/process_props.py art/generated/props/src/props.png art/generated/props
import sys, os, json
import numpy as np
from PIL import Image
from collections import deque
sys.path.insert(0, os.path.dirname(__file__))
SRC, OUT = sys.argv[1], sys.argv[2]
import importlib.util
spec = importlib.util.spec_from_file_location('pa', os.path.join(os.path.dirname(__file__), 'process_art.py'))
# reuse the helpers without running process_art's main body
src = open(spec.origin).read().split('manifest = {}')[0]
ns = {}; exec(compile(src.replace("SRC, OUT = sys.argv[1], sys.argv[2]\nos.makedirs(OUT, exist_ok=True)", "SRC, OUT = '.', '.'"), 'pa', 'exec'), ns)
magenta_alpha, shrink, quantize, no_black_edges = ns['magenta_alpha'], ns['shrink'], ns['quantize'], ns['no_black_edges']

a = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
H, W = a.shape[:2]
# the crate must cover its 16x16 world box = 32x32 game pixels; its width on the sheet sets the scale
# key: pure magenta, plus only the blended fringe that actually touches it
# (so violet light and flames inside the art survive)
r_, g_, b_ = a[..., 0], a[..., 1], a[..., 2]
strict = (r_ > 200) & (b_ > 200) & (g_ < 90)
near = strict.copy()
for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (2, 0), (-2, 0), (0, 2), (0, -2)):
    near |= np.roll(np.roll(strict, dy, 0), dx, 1)
fringe = near & ((r_ - g_) > 90) & ((b_ - g_) > 90)
al = (~(strict | fringe)).astype(np.float32)
K = float(sys.argv[3]) if len(sys.argv) > 3 else 6.0
rgb, m = shrink(a, al, K)
rgb = no_black_edges(rgb, m)   # palettes are snapped per item below
oh, ow = m.shape
# group pixels into items (gaps of up to 3 px still count as one item: flames, drips)
lab = -np.ones((oh, ow), int); items = []
for y in range(oh):
    for x in range(ow):
        if not m[y, x] or lab[y, x] >= 0: continue
        q = deque([(y, x)]); lab[y, x] = len(items); pts = []
        while q:
            cy, cx = q.popleft(); pts.append((cy, cx))
            for dy in range(-3, 4):
                for dx in range(-3, 4):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < oh and 0 <= nx < ow and m[ny, nx] and lab[ny, nx] < 0: lab[ny, nx] = len(items); q.append((ny, nx))
        ys = [p[0] for p in pts]; xs = [p[1] for p in pts]
        items.append({'y0': min(ys), 'y1': max(ys) + 1, 'x0': min(xs), 'x1': max(xs) + 1, 'n': len(pts), 'id': len(items)})
items = [it for it in items if it['n'] > 15]
NAMES = {  # where each item sits on the 1254x1254 sheet (centre, source pixels)
    'crate': (170, 295), 'cage': (435, 220), 'lantern': (650, 230), 'lantern_off': (830, 230), 'banner': (1070, 230),
    'shrine_off': (150, 680), 'shrine': (370, 640), 'statue': (640, 630), 'relic_grip': (860, 560), 'relic_links': (1010, 555),
    'relic_heart': (1160, 555), 'candles': (995, 730), 'pipe': (330, 1020), 'exit': (850, 1040), 'tablet': (1135, 1060),
}
sx, sy = ow / W, oh / H
man = {}
for name, (cx, cy) in NAMES.items():
    tx, ty = cx * sx, cy * sy
    it = min(items, key=lambda i: (max(i['x0'] - tx, 0, tx - i['x1']) ** 2 + max(i['y0'] - ty, 0, ty - i['y1']) ** 2, -i['n']))
    sub = rgb[it['y0']:it['y1'], it['x0']:it['x1']].copy(); sm = (lab[it['y0']:it['y1'], it['x0']:it['x1']] == it['id']).astype(np.uint8) * m[it['y0']:it['y1'], it['x0']:it['x1']]
    sub = quantize(sub, sm, 20)       # each item keeps its own colours
    img = np.dstack([np.clip(sub, 0, 255).astype(np.uint8), sm * 255])
    Image.fromarray(img, 'RGBA').save(os.path.join(OUT, name + '.png'))
    man[name] = {'w': int(sub.shape[1]), 'h': int(sub.shape[0])}
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
print('scale', K, {k: (v['w'], v['h']) for k, v in man.items()})
