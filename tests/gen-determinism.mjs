// The same seed must always build the same level (runs can be replayed and shared).
import './env.mjs';
const { generateBiome, BIOMES } = await import('../src/gen/generate.js');
let bad = 0;
for (const seed of ['ABCD-1234', 'Q7', 'X']) for (let b = 0; b < BIOMES.length; b++) {
  const a = JSON.stringify(generateBiome(seed, b)), c = JSON.stringify(generateBiome(seed, b));
  if (a !== c) { bad++; console.log('differs:', seed, BIOMES[b].id); }
}
const d = JSON.stringify(generateBiome('ONE', 0).grid) !== JSON.stringify(generateBiome('TWO', 0).grid);
console.log(bad ? `${bad} seeds not reproducible` : 'every seed reproduces exactly', '| different seeds differ:', d);
process.exitCode = bad || !d ? 1 : 0;
