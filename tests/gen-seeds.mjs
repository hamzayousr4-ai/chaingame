// Generate many seeds for every biome; every level must validate.
import './env.mjs';
const { library, generateBiome, BIOMES } = await import('../src/gen/generate.js');
const N = +(process.argv[2] || 40);
const lib = library();
console.log(`templates: ${lib.length} (incl. mirrors)`);
let fails = 0; const usage = {};
for (let b = 0; b < BIOMES.length; b++) {
  const t0 = Date.now(); let ok = 0, attempts = 0, maxAtt = 0; const sizes = [];
  for (let i = 0; i < N; i++) {
    const seed = `T${i}`;
    try {
      const L = generateBiome(seed, b); ok++; attempts += L.gen.attempt; maxAtt = Math.max(maxAtt, L.gen.attempt);
      sizes.push(`${L.grid.W}x${L.grid.H}`);
      for (const r of L.gen.rooms) usage[r] = (usage[r] || 0) + 1;
    } catch (e) { fails++; if (fails < 6) console.log('FAIL', BIOMES[b].id, seed, e.message.slice(0, 400)); }
  }
  console.log(`${BIOMES[b].id.padEnd(8)} ok ${ok}/${N}  avg retries ${(attempts / Math.max(1, ok)).toFixed(1)} max ${maxAtt}  ${((Date.now() - t0) / N).toFixed(0)} ms/level  e.g. ${sizes.slice(0, 3).join(' ')}`);
}
if (process.argv[3] === 'usage') console.log(Object.entries(usage).sort().map(([k, v]) => `${k}:${v}`).join('  '));
process.exitCode = fails ? 1 : 0;
