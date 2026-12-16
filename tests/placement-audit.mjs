// Placement audit: across many seeds and every biome, everything the generator
// places must sit where it belongs. Things that stand (shrines, statues, lore,
// walking enemies, braziers) stand on solid ground with clear air above and
// under both their feet, not on the edge of a drop or inside a wall, and not on
// a smoothed ramp (they would float or sink). Things that hang (lanterns,
// banners, chains, rings) hang from something solid through open air. Pickups
// are in open air near a floor. Breakables are made of breakable cells.
// Usage: node tests/placement-audit.mjs [seeds=40] [--list]
import { Run } from '../src/gen/run.js';
import { rampLinks, SMOOTH_BIOMES } from '../src/gen/settle.js';
const N = +(process.argv[2] || 40), LIST = process.argv.includes('--list');
const SOLID = '#-=xM';
const problems = {}; let levels = 0;
const note = (kind, L, o) => { (problems[kind] ||= []).push(`${L.seed}/${L.biome} @${Math.round(o.x)},${Math.round(o.y ?? o.top)}`); };

function rampsOf(L) {
  if (!SMOOTH_BIOMES.includes(L.biome)) return [];
  return rampLinks(L.grid.rows).map((k) => ({ x0: k.xb - k.T, x1: k.xb + k.T }));
}

for (let s = 0; s < N; s++) {
  const run = new Run('PA' + s);
  for (let d = 0; d < 6; d++) {
    let L; try { L = run.level(d); } catch (e) { (problems.generate ||= []).push(`PA${s}/${d} ${e.message}`); continue; }
    levels++;
    const G = L.grid;
    const cell = (x, y) => { const cx = Math.floor(x / 8), cy = Math.floor(y / 8); return cy < 0 || cy >= G.H || cx < 0 || cx >= G.W ? '#' : G.rows[cy][cx]; };
    const solid = (x, y) => SOLID.includes(cell(x, y));
    const ramps = rampsOf(L);
    const onRamp = (x, half) => ramps.some((r) => x + half > r.x0 && x - half < r.x1);
    // standing: floor under both feet, air above (headroom h px)
    const stand = (kind, o, half, h, ramp = true) => {
      for (const dx of [-half, 0, half]) {
        if (!solid(o.x + dx, o.y + 1)) return note(kind + ': overhangs an edge', L, o);
        for (let yy = 2; yy <= h; yy += 6) if (solid(o.x + dx, o.y - yy)) return note(kind + ': inside a wall or ceiling', L, o);
      }
      if (ramp && onRamp(o.x, half)) note(kind + ': on a ramp', L, o);
    };
    for (const o of L.shrines) stand('shrine', o, 7, 22);
    for (const o of L.lore) stand('lore ' + o.kind, o, 4, 10);
    for (const o of L.decor.statues || []) stand('statue', o, 9, 34);
    for (const o of L.decor.braziers || []) stand('brazier', o, 4, 14);
    for (const o of L.decor.candles || []) stand('candles', o, 2, 6);
    for (const o of L.decor.rubble || []) stand('rubble', o, 3, 4);
    for (const o of L.crates) stand('crate', { x: o.x, y: o.y + 8 }, 7, 14);
    for (const e of L.encounters) for (const w of e.waves) for (const o of w) {
      if (typeof o.x !== 'number' || typeof o.y !== 'number') continue;   // placed at run time (boss, ambush)
      if (o.type === 'flyer' || o.type === 'bat') { if (solid(o.x, o.y - 4)) note('flyer: inside a wall', L, o); continue; }
      stand('enemy ' + o.type, o, 3, 14, false);
    }
    // hanging: solid just above the top, open air along the length
    const hang = (kind, x, top, len) => {
      const o = { x, top };
      if (!solid(x, top - 2)) return note(kind + ': hangs from nothing', L, o);
      for (let yy = top + 2; yy < top + len; yy += 4) if (solid(x, yy)) return note(kind + ': runs through stone', L, o);
    };
    for (const o of L.decor.lanterns || []) hang('lantern', o.x, o.top, o.len + 10);
    for (const o of L.cages) hang('cage', o.x, o.top, o.len);
    for (const o of L.decor.hangingChains || []) hang('hanging chain', o.x, o.top, o.len);
    for (const o of L.decor.banners || []) hang('banner', o.x, o.y, o.h);
    for (const o of L.rings) { if (solid(o.x, o.y)) note('ring: inside stone', L, o); else if (o.hangFrom != null) hang('ring chain', o.x, o.hangFrom, o.y - o.hangFrom - 4); }
    for (const o of L.relics) {
      if (solid(o.x, o.y)) { note('relic: inside stone', L, o); continue; }
      let f = 0; while (f < 6 && !solid(o.x, o.y + 4 + f * 8)) f++;
      if (f >= 6) note('relic: floating far above any floor', L, o);
    }
    for (const b of L.breakables) for (let yy = b.y + 2; yy < b.y + b.h; yy += 8) for (let xx = b.x + 2; xx < b.x + b.w; xx += 8) if (cell(xx, yy) !== 'x') { note('breakable: not on breakable cells', L, b); yy = 1e9; break; }
  }
}
const total = Object.values(problems).reduce((a, v) => a + v.length, 0);
console.log(`levels checked: ${levels}, misplaced: ${total}`);
for (const [k, v] of Object.entries(problems).sort((a, b) => b[1].length - a[1].length)) console.log(`  ${v.length.toString().padStart(4)}  ${k}${LIST ? '\n        ' + v.slice(0, 6).join('\n        ') : ''}`);
process.exit(total ? 1 : 0);
