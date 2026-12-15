// A run: one seed, the six biomes in order, each generated when you reach it.
// What carries from biome to biome: hearts, relic effects, kills and time.
import { generateBiome, BIOMES } from './generate.js';
import { randomSeed } from './rng.js';

export class Run {
  constructor(seed) {
    this.seed = (seed || randomSeed()).toUpperCase();
    this.depth = 0;
    this.cache = null;
  }
  get biome() { return BIOMES[this.depth]; }
  get last() { return this.depth >= BIOMES.length - 1; }
  level() {
    if (!this.cache || this.cache.depth !== this.depth) this.cache = generateBiome(this.seed, this.depth);
    return this.cache;
  }
  advance() { if (!this.last) this.depth++; return this.level(); }
}

// ?seed=ABCD-1234 in the address picks the seed (to replay or share a run)
export function seedFromUrl() {
  try { const m = /[?&]seed=([A-Za-z0-9-]+)/.exec(location.search); return m ? m[1] : null; } catch (e) { return null; }
}
