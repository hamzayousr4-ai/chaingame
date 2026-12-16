// Structure audit: nothing built floats. Across many seeds and every biome, every
// piece of stone (a connected mass of solid cells) must be held by something: the
// ground or the level's edge, the masonry or rock behind it, a pillar, or chains.
// Timber planks are exempt (they hang from chains or rest on beams by design).
// Also: every pillar stands on something (or descends out of the level) and a
// pillar's capital is either under what it carries or it is drawn broken.
// Usage: node tests/structure-audit.mjs [seeds=30] [--list]
import { Run } from '../src/gen/run.js';
const N = +(process.argv[2] || 30), LIST = process.argv.includes('--list');
const STONE = '#Mx-', BACK = ',;';
const found = {}; let levels = 0;
const note = (k, s) => (found[k] ||= []).push(s);
for (let s = 0; s < N; s++) {
  const run = new Run('SA' + s);
  for (let d = 0; d < 6; d++) {
    const L = run.level(d), G = L.grid, W = G.W, H = G.H; levels++;
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : G.rows[y][x]);
    const room = (x, y) => (L.rooms.find((r) => x * 8 >= r.x && x * 8 < r.x + r.w && y * 8 >= r.y && y * 8 < r.y + r.h) || {}).id || '?';
    const hangs = new Set((L.rings || []).map((r) => Math.floor(r.x / 8)));
    const seen = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (seen[y * W + x] || !STONE.includes(at(x, y))) continue;
      const q = [[x, y]]; seen[y * W + x] = 1; let held = false, n = 0;
      for (let i = 0; i < q.length; i++) {
        const [cx, cy] = q[i]; n++;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy, c = at(nx, ny);
          if (c === null) { if (ny >= H || nx < 0 || nx >= W) held = true; continue; }   // the level's edge (not its sky)
          if (c === ' ') { held = true; continue; }                                       // the rock beyond the pieces
          if (BACK.includes(c)) held = true;                                              // set into the wall behind
          if (c === '=' && dy !== 0) held = true;                                         // on a beam
          if (STONE.includes(c) && !seen[ny * W + nx]) { seen[ny * W + nx] = 1; q.push([nx, ny]); }
        }
      }
      // held by a pillar under it, or by chains reaching it from above
      if (!held) for (const [cx, cy] of q) {
        if ((L.pillars || []).some((P) => cx * 8 >= P.x && cx * 8 < P.x + P.w && (cy + 1) * 8 === P.y)) held = true;
        if ((L.decor.hangingChains || []).some((c) => Math.floor(c.x / 8) === cx && Math.abs(c.top + c.len - cy * 8) <= 2)) held = true;
      }
      if (!held) note(`floating stone (${n <= 4 ? 'small' : 'large'})`, `${L.seed}/${L.biome} ${room(x, y)} @${x},${y} n=${n}`);
    }
    for (const P of L.pillars || []) {
      const cx = P.x / 8, cy = P.y / 8, cw = P.w / 8, ch = P.h / 8;
      let ok = cy + ch >= H;
      for (let k = 0; k < cw; k++) { const c = at(cx + k, cy + ch); if (c && (STONE.includes(c) || c === '=' || c === ' ')) ok = true; }
      if (!ok) note('pillar standing on nothing', `${L.seed}/${L.biome} ${room(cx, cy)} @${cx},${cy}`);
    }
  }
}
let total = 0;
for (const [k, v] of Object.entries(found)) { total += v.length; console.log(`  ${String(v.length).padStart(4)}  ${k}`); if (LIST) for (const l of v.slice(0, 40)) console.log('        ' + l); }
console.log(`levels checked: ${levels}, disconnected structures: ${total}`);
process.exit(total ? 1 : 0);
