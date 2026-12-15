# Parallax layers for a vertical biome (the Shaft): every image tiles on all four
# sides, so nothing is cropped to a skyline. Each is shrunk by its own art-pixel
# size, quantized, then cut where its first and last rows (and columns) match best,
# so the repeat joins where the image already continues.
# Usage: python3 tools/process_vertical.py art/generated/shaft/src art/generated/shaft
import sys, os, json
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
_lib = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'process_art.py')).read()
exec(_lib[:_lib.index('manifest = {}')])          # load, magenta_alpha, shrink, quantize, no_black_edges, save
SCALE = {'back': 6.0, 'far': 3.5, 'mid': 4.5, 'near': 6.0, 'despill': True}
if os.path.exists(os.path.join(SRC, 'scales.json')): SCALE.update(json.load(open(os.path.join(SRC, 'scales.json'))))
man_p = os.path.join(OUT, 'manifest.json')
manifest = json.load(open(man_p)) if os.path.exists(man_p) else {}

def best_cut(rgb, m, axis):
    n = rgb.shape[axis]; q = n // 6; best, bi = 1e18, (0, n)
    for a0 in range(0, q):
        r0 = np.take(rgb, a0, axis); m0 = np.take(m, a0, axis)
        for a1 in range(n - q, n + 1):
            r1 = np.take(rgb, a1 - 1, axis); m1 = np.take(m, a1 - 1, axis)
            # the row after the cut's end must continue into the first row
            d = (np.abs(r0 - r1).sum(-1) * (m0 & m1)).sum() + 220.0 * (m0 ^ m1).sum()
            if d < best: best, bi = d, (a0, a1)
    return bi

for name, keyed in (('back', False), ('far', True), ('mid', True), ('near', True)):
    p = os.path.join(SRC, name + '.png')
    if not os.path.exists(p): continue
    a = load(name + '.png'); al = magenta_alpha(a) if keyed else np.ones(a.shape[:2], np.float32)
    if keyed:
        # the generator's faded 'distant' structures are blends into the magenta: they go too
        # (the back wall gives the depth), keeping only what was painted solid
        r, g, b = a[..., 0], a[..., 1], a[..., 2]
        al = al * ~((g < 48) & (r > 95) & (b > 95) & ((r - g) > 60))
    rgb, m = shrink(a, al, SCALE[name])
    rgb = quantize(rgb, m, 24 if keyed else 28)
    if keyed:
        rgb = no_black_edges(rgb, m)
        # specks left where thin ropes were blended into the background
        from scipy.ndimage import label
        lab, n = label(m, structure=np.ones((3, 3)))
        sizes = np.bincount(lab.ravel())
        m = np.where((lab > 0) & (sizes[lab] < 10), 0, m).astype(np.uint8)
    y0, y1 = best_cut(rgb, m, 0); rgb, m = rgb[y0:y1], m[y0:y1]
    x0, x1 = best_cut(rgb, m, 1); rgb, m = rgb[:, x0:x1], m[:, x0:x1]
    if not keyed: SCALE_D = SCALE.pop('despill', None)
    w, h = save(rgb, m, name + '.png')
    if not keyed and SCALE_D: SCALE['despill'] = SCALE_D
    entry = {'w': w, 'h': h, 'tile': True}
    if not keyed: entry['avg'] = np.median(rgb.reshape(-1, 3), 0).astype(int).tolist()
    manifest[name] = entry
    print(name, w, h, 'cut', (y0, y1), (x0, x1))
manifest['vertical'] = True
json.dump(manifest, open(man_p, 'w'), indent=1)
