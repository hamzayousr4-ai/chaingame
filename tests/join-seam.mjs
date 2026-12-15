// Joins hand one biome over to the next with no cut: at the swap point the
// view must show exactly the same shapes in both levels (solid, open air,
// walled-in air), so the only change you can see is the art blending.
import './env.mjs';
const { generateBiome, BIOMES } = await import('../src/gen/generate.js');
const seeds = +(process.argv[2] || 6);
const kind = (c) => ('#M-=x:'.includes(c) ? 'S' : ',;'.includes(c) ? 'B' : 'A');
let bad = 0, checked = 0;
for (let s = 0; s < seeds; s++) {
  const seed = 'J' + s;
  const L = BIOMES.map((_, i) => generateBiome(seed, i));
  for (let i = 0; i + 1 < L.length; i++) {
    const A = L[i], B = L[i + 1], o = A.join.out, n = B.join.in;
    if (!o || !n || o.id !== n.id) { console.log(`${seed} ${A.biome}->${B.biome}: no join`); bad++; continue; }
    const zx = Math.floor(o.x / 8), zy = Math.floor(o.y / 8), dx = n.gx - o.gx, dy = n.gy - o.gy;
    // the view is 40 x 22.5 cells; allow the camera's lead and lag around the hero
    const RX = 27, RY = 15;
    let diff = 0, first = null;
    for (let y = zy - RY; y <= zy + RY; y++) for (let x = zx - RX; x <= zx + RX; x++) {
      const a = A.grid.rows[y]?.[x] ?? '#', b = B.grid.rows[y + dy]?.[x + dx] ?? '#';
      if (kind(a) !== kind(b)) { diff++; first = first || `${x - zx},${y - zy} '${a}' vs '${b}'`; }
    }
    checked++;
    if (diff) { bad++; console.log(`${seed} ${A.biome}->${B.biome} (${o.id}): ${diff} cells differ around the swap, first at ${first}`); }
  }
}
console.log(`joins checked: ${checked}, with a visible seam: ${bad}`);
process.exit(bad ? 1 : 0);
