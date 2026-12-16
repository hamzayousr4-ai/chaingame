// Every set piece, both faces, is checked in place: its biome's start, the
// piece, its biome's exit, assembled and run through the full level validator.
import './env.mjs';
const { library, debugPieces, BIOMES } = await import('../src/gen/generate.js');
let bad = 0, n = 0;
for (const B of BIOMES.filter((b) => b.pieces)) {
  const lib = library().filter((t) => t.piece && t.biomes.includes(B.id));
  const start = lib.find((t) => t.type === 'start' && t.join) || lib.find((t) => t.type === 'start');
  if (!start) continue;
  const exit = lib.find((t) => t.type === 'exit') || lib.find((t) => t.type === 'boss');
  for (const t of lib.filter((q) => q.type !== 'start' && q.type !== 'exit' && q.type !== 'boss')) {
    n++;
    const r = debugPieces(B.id, [start.id, t.id, exit.id]);
    if (r.problems.length) { bad++; console.log(`${t.id.padEnd(22)} ${r.problems.join('; ')}`); }
  }
  // the starts and exits themselves, around the simplest middle piece
  const mid = lib.find((q) => q.type === 'rest' || q.type === 'traverse');
  for (const s of lib.filter((q) => q.type === 'start')) { n++; const r = debugPieces(B.id, [s.id, mid.id, exit.id]); if (r.problems.length) { bad++; console.log(`${s.id.padEnd(22)} ${r.problems.join('; ')}`); } }
  for (const e of lib.filter((q) => q.type === 'exit' || q.type === 'boss')) { n++; const r = debugPieces(B.id, [start.id, mid.id, e.id]); if (r.problems.length) { bad++; console.log(`${e.id.padEnd(22)} ${r.problems.join('; ')}`); } }
}
// structure: a support standing behind (a pier's capital, back-wall masonry) is either
// wholly under the solid it holds up or wholly free; never half under a deck and half
// sticking out into the sky
{
  const M = await import('../src/gen/pieces.js');
  const P = M.PIECES || M.default, all = Array.isArray(P) ? P : Object.values(P);
  for (const p of all) {
    const R = p.rows, H = R.length, W = R[0].length, at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? '#' : R[y][x]);
    // pillars: their cells are exactly what they say (solid or behind), three wide
    const inPillar = (x, y) => (p.pillars || []).some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d);
    for (const [a, b, c, d, k] of p.pillars || []) {
      // (a solid pillar is all stone, bar a niche or a breakable; a pillar behind may
      // have stone and markers in front of it, but most of it is open to view)
      let wrong = 0, open = 0, n = 0;
      for (let y = b; y <= d; y++) for (let x = a; x <= c; x++) {
        const ch = at(x, y); n++;
        if (k === 'solid') { if (ch !== 'M' && !',x$'.includes(ch)) wrong++; }
        else if (ch === ',' || /[a-z$?]/i.test(ch) && ch !== 'M' && ch !== 'x') open++;
        else if (ch === '.') wrong++;
      }
      if (k !== 'solid' && open < n * 0.5) wrong++;
      if (wrong || c - a !== 2) { bad++; console.log(`${p.id.padEnd(22)} pillar at ${a},${b} has ${wrong} cells overwritten (or is not 3 wide)`); }
    }
    for (let y = 1; y < H; y++) for (let x = 0; x < W;) {
      if (inPillar(x, y)) { x++; continue; }
      if (at(x, y) !== ',') { x++; continue; }
      let e = x; while (at(e + 1, y) === ',') e++;
      let cov = 0, open = 0;
      for (let k = x; k <= e; k++) { if ('#-=xM'.includes(at(k, y - 1))) cov++; else if (at(k, y - 1) === '.') open++; }
      if (cov && open && e - x < 10) { bad++; console.log(`${p.id.padEnd(22)} support at ${x}-${e},${y} is half under the deck (${cov} under, ${open} open to the sky)`); }
      x = e + 1;
    }
  }
}
console.log(`pieces checked: ${n}, with problems: ${bad}`);
process.exit(bad ? 1 : 0);
