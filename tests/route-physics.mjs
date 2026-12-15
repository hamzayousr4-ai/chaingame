// Check the validator's movement model against the real physics: take the
// main route it found for a level and perform every jump on it with the real
// hero (with a run-up where the platform allows). Every jump must land.
import './env.mjs';
const { World, registerLevel } = await import('../src/game/world.js');
const { generateBiome, BIOMES } = await import('../src/gen/generate.js');
const { GridMap, buildGraph } = await import('../src/gen/validate.js');
const T = 8, DT = 1 / 120;
const seeds = +(process.argv[2] || 4);
let jumps = 0, fails = 0, ringEdges = 0, detours = 0; const failList = [];
const { reach: reachFrom } = await import('../src/gen/validate.js');
const only = process.env.BIOME;
for (let b = 0; b < BIOMES.length; b++) for (let si = 0; si < seeds; si++) {
  if (only && BIOMES[b].id !== only) continue;
  const L = generateBiome(`P${si}`, b);
  const rows = L.grid.rows, G = new GridMap(L.grid.W, L.grid.H, (x, y) => rows[y][x]);
  const rings = L.rings.map((r) => ({ x: Math.floor(r.x / T), y: Math.floor(r.y / T) }));
  const gr = buildGraph(G, rings, {});
  const sp = { x: Math.floor(L.spawn.x / T), y: Math.floor((L.spawn.y + 10) / T) - 1 };
  const ex = L.exit ? { x: Math.floor(L.exit.x / T), y: Math.floor(L.exit.y / T) - 1 } : null;
  if (!ex) continue;
  // BFS with parents; prefer walking edges by doing 0-1 BFS (walk = 0, jump/ring = 1)
  const s = gr.key(sp.x, sp.y), g = gr.key(ex.x, ex.y);
  const dist = new Array(gr.nodes.length).fill(Infinity), par = new Array(gr.nodes.length).fill(-1);
  const dq = [s]; dist[s] = 0;
  while (dq.length) {
    const i = dq.shift();
    for (const j of gr.adj[i]) {
      const a = gr.nodes[i], c = gr.nodes[j];
      const w = !a.anchor && !c.anchor && Math.abs(a.x - c.x) <= 1 && Math.abs(a.y - c.y) <= 1 ? 0 : 1;
      if (dist[i] + w < dist[j]) { dist[j] = dist[i] + w; par[j] = i; if (w) dq.push(j); else dq.unshift(j); }
    }
  }
  const path = []; for (let k = g; k !== -1; k = par[k]) path.unshift(gr.nodes[k]);
  registerLevel('phys', () => L);
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k], c = path[k + 1];
    if (a.anchor || c.anchor) { ringEdges++; continue; }
    if (Math.abs(a.x - c.x) <= 1 && Math.abs(a.y - c.y) <= 1) continue;
    jumps++;
    const dir = Math.sign(c.x - a.x) || 1;
    // a's platform (walkable run on its row) and c's platform
    const run = (n) => { let x0 = n.x, x1 = n.x; while (G.standing(x0 - 1, n.y)) x0--; while (G.standing(x1 + 1, n.y)) x1++; return [x0, x1]; };
    const [a0, a1] = run(a), [c0, c1] = run(c);
    const edge = dir > 0 ? a1 : a0;
    // take off from the edge facing the target, or a little before it, or from a itself
    const takeoffs = [...new Set([a.x, edge, edge - dir, edge - 2 * dir])].filter((x) => x >= a0 && x <= a1);
    let ok = false;
    for (const tx of takeoffs) {
      for (const [hold, rise1st] of [[1, false], [1, true], [0.5, false], [0.12, false]]) {
        const w = new World(); w.reset('phys'); w.state = 'play';
        const hb = w.hero.body;
        const startX = Math.max(a0, Math.min(a1, tx - dir * 6));
        hb.x = startX * T + 4; hb.y = (a.y + 1) * T - hb.hh - 0.01; hb.vx = 0; hb.vy = 0; hb.onGround = true;
        if (rise1st) { const ch = (x) => { for (let y = Math.min(a.y, c.y) - 2; y < a.y; y++) if (G.solid(x, y)) return true; return false; };
          hb.x = tx * T + 4 + (ch(tx + 1) && !ch(tx - 1) ? -2 : ch(tx - 1) && !ch(tx + 1) ? 2 : 0); }   // a player stands exactly there
        // land in the middle of the part of c's platform nearest us
        const aimX = c.x * T + 4;
        let jumped = false, t = 0;
        for (let i = 0; i < 120 * 3; i++) {
          // nudge into the opening: a 10 px body in 8 px cells sits a little off-centre next to a wall
          const colHit = (x) => { for (let y = Math.min(a.y, c.y) - 2; y < a.y; y++) if (G.solid(x, y)) return true; return false; };
          const tcx = tx * T + 4 + (colHit(tx + 1) && !colHit(tx - 1) ? -2 : colHit(tx - 1) && !colHit(tx + 1) ? 2 : 0);
          const atTake = rise1st ? Math.abs(hb.x - tcx) <= 1.5 && Math.abs(hb.vx) < 25 : dir > 0 ? hb.x >= tx * T + 2 : hb.x <= tx * T + 6;
          const press = !jumped && hb.onGround && atTake;
          if (press) jumped = true;
          if (jumped) t += DT;
          const d = aimX - hb.x;
          const below = hb.y + hb.hh > (c.y + 1) * T - 2 && hb.vy < -40;   // still rising toward the target's height
          const mx = !jumped ? (rise1st ? (Math.abs(hb.x - tcx) > 1 ? Math.sign(tcx - hb.x) : 0) : dir) : rise1st && below ? 0 : Math.abs(d) < 4 ? 0 : Math.sign(d);
          const inp = { held: { jump: jumped && t < 0.5 * hold + 0.05 }, pressed: { jump: press }, moveX: mx, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 0, y: 0 } };
          w.step(DT, inp);
          if (jumped && t > 0.1 && hb.onGround) break;
          if (!jumped && i > 240) break;
        }
        const fx = Math.floor(hb.x / T), fy = Math.floor((hb.y + hb.hh + 1) / T) - 1;
        if (hb.onGround && fy === c.y && fx >= c0 - 1 && fx <= c1 + 1) ok = true;
        // landing somewhere else is fine if it isn't back where we started and the target is still reachable from it
        else if (hb.onGround && !(fy === a.y && fx >= a0 - 1 && fx <= a1 + 1)) {
          const k = gr.key(fx, fy) ?? gr.key(fx + 1, fy) ?? gr.key(fx - 1, fy);
          if (k !== undefined) { const r = reachFrom(gr, [k]); if (r[gr.key(c.x, c.y)]) { ok = true; detours++; } }
        }
        if (ok) break;
      }
      if (ok) break;
    }
    if (!ok && process.env.DUMP && fails < +process.env.DUMP) {
      const x0 = Math.min(a.x, c.x) - 4, x1 = Math.max(a.x, c.x) + 4, y0 = Math.min(a.y, c.y) - 11, y1 = Math.max(a.y, c.y) + 2;
      console.log(`--- ${BIOMES[b].id} P${si} ${a.x},${a.y} -> ${c.x},${c.y}`);
      for (let y = y0; y <= y1; y++) { let r = ''; for (let x = x0; x <= x1; x++) r += x === a.x && y === a.y ? 'A' : x === c.x && y === c.y ? 'C' : G.c(x, y); console.log(r); }
    }
    if (!ok) { fails++; failList.push(`${BIOMES[b].id} P${si}: ${a.x},${a.y} -> ${c.x},${c.y} (rise ${a.y - c.y}, dx ${c.x - a.x})`); }
  }
}
console.log(`jumps on main routes: ${jumps}, landed: ${jumps - fails} (${detours} via another spot on the route), failed: ${fails}; ring edges (not simulated): ${ringEdges}`);
for (const f of failList.slice(0, 15)) console.log('  ', f);
process.exitCode = fails ? 1 : 0;
