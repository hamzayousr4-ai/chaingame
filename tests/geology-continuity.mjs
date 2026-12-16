// Geology is defined in world space: two levels with different origins that see the
// same place must draw exactly the same rock there (layer, colour), every seed
// produces its own column, and the same seed always the same one.
import { geologyFor, geologyView, rockPixel } from '../src/render/geology.js';
let bad = 0, checked = 0;
for (const seed of ['A1', 'B7', 'QX', 'M44', 'W3', 'Z9']) {
  const G = geologyFor(seed);
  for (let t = 0; t < 4; t++) {
    const ax = Math.floor(Math.sin(t * 7 + seed.length) * 4000), ay = Math.floor(Math.cos(t * 5) * 900);
    const bx = ax + 37 + t * 211, by = ay - 23 + t * 97;               // game px; overlapping windows
    const A = geologyView(G, ax, ay, 1600, 1200), B = geologyView(G, bx, by, 1600, 1200);
    for (let k = 0; k < 4000; k++) {
      const X = 2 * (bx - ax) + Math.floor((k * 7919) % 900), Y = 2 * (by - ay) + 200 + Math.floor((k * 104729) % 700);
      const XB = X - 2 * (bx - ax), YB = Y - 2 * (by - ay);
      if (X < 0 || Y < 0 || X >= 1600 || Y >= 1200 || XB < 0 || YB < 0 || XB >= 1600 || YB >= 1200) continue;
      const sa = A.sample(X, Y), sb = B.sample(XB, YB); checked++;
      const ca = rockPixel(A, sa, 0.5), cb = rockPixel(B, sb, 0.5);
      if (sa.L !== sb.L || Math.abs(sa.d - sb.d) > 1e-3 || ca.join() !== cb.join()) bad++;
    }
  }
}
const cols = ['A1', 'B7', 'QX', 'M44'].map((s) => geologyFor(s).layers.slice(80, 100).map((l) => l.id).join(','));
const distinct = new Set(cols).size === cols.length;
console.log(`world-space pixels compared: ${checked}, mismatched: ${bad}; seeds give distinct columns: ${distinct}`);
process.exit(bad || !distinct ? 1 : 0);
