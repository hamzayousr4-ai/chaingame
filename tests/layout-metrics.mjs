// Layout metrics: numbers for how a level is built, so "less repetitive" can be
// measured, not just eyeballed. Averages over N seeds per biome.
//   flat%    share of standing ground in level runs of 16+ cells (long flat strips)
//   longest  the longest level run of standing ground, in cells
//   heights  distinct standing heights used (rows with 3+ standing cells), per 100 columns
//   span     vertical span of standing ground, in cells
//   rings    rings per 100 columns (chain anchors in the architecture)
//   ceil%    indoors: share of ceiling in level runs of 12+ cells (flat ceilings)
//   routes   share of columns with two or more standing heights stacked (alternative routes)
import './env.mjs';
const { generateBiome, BIOMES } = await import('../src/gen/generate.js');
const { GridMap } = await import('../src/gen/validate.js');
const N = +(process.argv[2] || 8);
const rows = [];
for (let b = 0; b < BIOMES.length; b++) {
  const acc = { flat: 0, longest: 0, heights: 0, span: 0, rings: 0, ceil: 0, routes: 0 };
  for (let s = 0; s < N; s++) {
    const L = generateBiome('M' + s, b), R = L.grid.rows, W = L.grid.W, H = L.grid.H;
    const G = new GridMap(W, H, (x, y) => R[y][x]);
    G.openBottom = !!L.voidY;
    let stand = 0, inLong = 0, longest = 0, ymin = 1e9, ymax = -1e9;
    const perRow = new Map(), perCol = new Array(W).fill(0);
    for (let y = 1; y < H - 1; y++) {
      let run = 0;
      for (let x = 0; x <= W; x++) {
        const st = x < W && G.standing(x, y);
        if (st) { stand++; run++; perRow.set(y, (perRow.get(y) || 0) + 1); perCol[x]++; ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
        else { if (run >= 16) inLong += run; longest = Math.max(longest, run); run = 0; }
      }
    }
    // ceilings: open cells whose cell above is solid, in level runs (indoors only)
    let ceilCells = 0, ceilLong = 0;
    if (!BIOMES[b].outdoor) {
      for (let y = 1; y < H; y++) { let run = 0; for (let x = 0; x <= W; x++) { const c = x < W && !G.solid(x, y) && G.solid(x, y - 1) && R[y - 1][x] !== ' '; if (c) { ceilCells++; run++; } else { if (run >= 12) ceilLong += run; run = 0; } } }
    }
    acc.flat += inLong / stand; acc.longest += longest;
    acc.heights += [...perRow.values()].filter((n) => n >= 3).length / W * 100;
    acc.span += ymax - ymin; acc.rings += L.rings.length / W * 100;
    acc.ceil += ceilCells ? ceilLong / ceilCells : 0;
    acc.routes += perCol.filter((n) => n >= 2).length / W;
  }
  const f = (v, d = 0) => (v / N).toFixed(d);
  rows.push(`${BIOMES[b].id.padEnd(8)} flat% ${f(acc.flat * 100).padStart(3)}  longest ${f(acc.longest).padStart(3)}  heights/100 ${f(acc.heights, 1).padStart(4)}  span ${f(acc.span).padStart(3)}  rings/100 ${f(acc.rings, 2)}  ceil% ${f(acc.ceil * 100).padStart(3)}  routes% ${f(acc.routes * 100).padStart(3)}`);
}
console.log(rows.join('\n'));
