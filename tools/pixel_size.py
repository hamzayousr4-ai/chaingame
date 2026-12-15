# Estimate an image's art-pixel size: where the colour changes along rows and
# columns, those positions line up on a grid of period k. Score each candidate
# k by how tightly the change positions cluster in phase; take the smallest k
# that scores close to the best (multiples of k score well too).
import numpy as np
from PIL import Image
def pixel_size(path, lo=2.0, hi=10.0):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.int32)
    pos = []
    for arr in (a, a.transpose(1, 0, 2)):
        d = np.abs(np.diff(arr, axis=1)).sum(2) > 30
        for row in d[::5]:
            pos.append(np.flatnonzero(row) + 1)
    pos = np.concatenate(pos).astype(np.float64)
    ks = np.arange(lo, hi, 0.02); sc = []
    for k in ks:
        ph = 2 * np.pi * pos / k
        sc.append(np.hypot(np.cos(ph).mean(), np.sin(ph).mean()))
    sc = np.array(sc); best = sc.max()
    for k, s in zip(ks, sc):
        if s > 0.75 * best:
            # refine around the first strong peak
            w = (ks > k - 0.3) & (ks < k + 0.6)
            return float(ks[w][np.argmax(sc[w])]), float(best)
    return float(ks[np.argmax(sc)]), float(best)
if __name__ == '__main__':
    import sys
    for p in sys.argv[1:]: print(p, '%.2f (score %.3f)' % pixel_size(p))
