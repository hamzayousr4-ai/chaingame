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
console.log(`pieces checked: ${n}, with problems: ${bad}`);
process.exit(bad ? 1 : 0);
