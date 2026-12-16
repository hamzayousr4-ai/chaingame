// The open world's areas (handmade maps, built through the level pipeline).
import { buildArea } from '../gen/generate.js';
import { FOREST } from './forest-map.js';
let cache = null;
export function buildForest() {
  if (!cache) cache = buildArea('forest', FOREST);
  return cache;
}
