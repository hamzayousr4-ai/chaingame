// A run: one seed, the six biomes in order, each generated when you reach it.
// What carries from biome to biome: hearts, relic effects, kills and time.
import { generateBiome, BIOMES } from './generate.js';
import { randomSeed } from './rng.js';

export class Run {
  constructor(seed) {
    this.seed = (seed || randomSeed()).toUpperCase();
    this.depth = 0;
    this.levels = {};
  }
  get biome() { return BIOMES[this.depth]; }
  get last() { return this.depth >= BIOMES.length - 1; }
  level(depth = this.depth) {
    if (!this.levels[depth]) this.levels[depth] = generateBiome(this.seed, depth);
    return this.levels[depth];
  }
  // the next biome, generated ahead (its art is built while you play this one)
  peek() { return this.last ? null : this.level(this.depth + 1); }
  // all six at once, when the run starts (behind the title, not mid-play)
  prepareAll() { for (let d = 0; d < BIOMES.length; d++) this.level(d); return this; }
  advance() { if (!this.last) this.depth++; return this.level(); }
}

// ?seed=ABCD-1234 in the address picks the seed (to replay or share a run)
export function seedFromUrl() {
  try { const m = /[?&]seed=([A-Za-z0-9-]+)/.exec(location.search); return m ? m[1] : null; } catch (e) { return null; }
}
