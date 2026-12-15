// Level validation on the tile grid. A generated level is only accepted if
// it passes every check here, so no seed can produce an unwinnable, unfair or
// leaky level.
//
// Movement model (tiles are 8 px; numbers are conservative versions of the
// hero's measured jump in tests/jump-envelope.mjs: 75 px high, ~115 px long):
//   stand: an open cell with solid under it and two open cells above (the hero is 20 px)
//   walk / step: to a neighbour at the same height or one cell up (the step-up is 9 px)
//   jump: up to 7 cells up with a horizontal reach that shrinks with height;
//         down any distance with a longer reach. The path must be open for the body.
//   ring: from a ring in chain range and line of sight, reach any standing spot near
//         it at or below about its height (swing, reel up and vault, or drop)
//   spike (secrets only): a planted spike in any stone works like a ring
// The main route must be possible with walk / jump / rings only; planted spikes
// are a mastery tool and only gate optional secrets.
import { SOLID } from './room.js';

const RISE_MAX = 7;
const reachUp = (rise) => (rise <= 2 ? 12 : rise <= 4 ? 11 : rise <= 6 ? 10 : 8);
// measured in the real physics (tests/reach-table.mjs), as dx between standing cells:
// up 0: 16, up 4: 15, up 7: 13, up 8: 13; down 4: 17, down 12: 19, down 24: 22.
// The model keeps 75-85% of that, so a level never asks for a perfect jump.
const reachDown = (drop) => Math.min(16, 12 + Math.floor(drop / 3));
const CHAIN_TILES = 16;      // throw reach (chain is 150 px = 18.75 cells)
const SWING_TILES = 12;      // where an anchor can put you

export class GridMap {
  constructor(W, H, cell) {
    this.W = W; this.H = H; this.cell = cell;
  }
  c(x, y) {
    if (y >= this.H && this.openBottom) return '.';          // the chasm under the bridge
    return x < 0 || y < 0 || x >= this.W || y >= this.H ? '#' : this.cell(x, y);
  }
  solid(x, y, openCracked = false) { const c = this.c(x, y); return c === 'x' ? !openCracked : SOLID.has(c); }
  col3(x, y, o) { return !this.solid(x, y, o) && !this.solid(x, y - 1, o) && !this.solid(x, y - 2, o); }
  // the hero is 10 px wide and a cell is 8: he fits only where two columns side by side are open
  clear(x, y, o) { return this.col3(x, y, o) && (this.col3(x - 1, y, o) || this.col3(x + 1, y, o)); }
  standing(x, y, o) { return this.clear(x, y, o) && this.solid(x, y + 1, o) && this.c(x, y) !== '^' && this.c(x, y + 1) !== ':'; }
  // straight line of open cells (for a thrown chain or a swing)
  los(x0, y0, x1, y1, o) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    for (let i = 1; i < n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
      if ((x !== x1 || y !== y1) && this.solid(x, y, o)) return false;
    }
    return true;
  }
}

// Build the movement graph. abilities: { spikes: bool, cracked: bool }
export function buildGraph(G, rings, abilities = {}) {
  const o = !!abilities.cracked;
  const nodes = [], id = new Map();
  for (let y = 0; y < G.H; y++) for (let x = 0; x < G.W; x++) {
    if (G.standing(x, y, o)) { id.set(y * G.W + x, nodes.length); nodes.push({ x, y }); }
  }
  const key = (x, y) => id.get(y * G.W + x);
  const adj = nodes.map(() => []);
  // body-clear L-shaped path: up the start column, across, down the target column
  // and headroom for the arc: covering dx cells at run speed takes t = dx*8/140 s,
  // which needs a rise of about g*t^2/8 above the higher floor (g = 900). Under a
  // low ceiling the hero bonks and falls short, so the arc's middle must be open.
  const headroom = (dx) => Math.min(8, Math.ceil((900 * ((dx * 8) / 140) ** 2) / 8 / 8));
  const pathClear = (a, b) => {
    const top = Math.min(a.y, b.y);
    for (let y = a.y; y >= top; y--) if (!G.clear(a.x, y, o)) return false;
    const dir = Math.sign(b.x - a.x);
    for (let x = a.x; x !== b.x; x += dir) if (!G.clear(x, top, o)) return false;
    for (let y = top; y <= b.y; y++) if (!G.clear(b.x, y, o)) return false;
    // only the distance not covered while rising (or while simply falling, on a drop) needs extra height
    const rise = a.y - b.y, n = Math.abs(b.x - a.x);
    const free = rise >= 0 ? rise : Math.floor((140 * Math.sqrt((2 * -rise * 8) / (900 * 1.22))) / 8);
    const K = headroom(Math.max(0, n - free));
    if (K > 0) for (let i = 1; i < n; i++) {
      const x = a.x + dir * i, k = Math.ceil(K * (1 - ((2 * i) / n - 1) ** 2));   // parabola: full height mid-jump
      for (let j = 1; j <= k; j++) if (G.solid(x, top - 2 - j, o)) return false;
    }
    return true;
  };
  // index standing nodes by column for jump search
  const byCol = new Map();
  nodes.forEach((n, i) => { if (!byCol.has(n.x)) byCol.set(n.x, []); byCol.get(n.x).push(i); });
  nodes.forEach((a, i) => {
    for (let dx = -18; dx <= 18; dx++) {
      const col = byCol.get(a.x + dx); if (!col) continue;
      for (const j of col) {
        if (j === i) continue;
        const b = nodes[j], rise = a.y - b.y;
        if (rise > RISE_MAX) continue;
        const ad = Math.abs(dx);
        if (rise >= 0 ? ad > reachUp(rise) : ad > reachDown(-rise)) continue;
        if (ad <= 1 && Math.abs(rise) <= 1) { adj[i].push(j); continue; }   // walk / step
        if (pathClear(a, b)) adj[i].push(j);
      }
    }
  });
  // anchors: rings (always), planted spikes in stone (if allowed)
  const anchors = rings.map((r) => ({ x: r.x, y: r.y }));
  if (abilities.spikes) {
    // a spike sits in the open cell in front of a stone face (so it only
    // works from that side of the wall); outside-the-rooms sky doesn't count
    const seen = new Set();
    for (let y = 0; y < G.H; y++) for (let x = 0; x < G.W; x++) {
      const c = G.c(x, y);
      if (c !== '#' && c !== '-' && c !== '=') continue;
      if ((x + y) % 2) continue;   // thin the set: neighbours give the same reach
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const ax = x + dx, ay = y + dy, k = ay * G.W + ax;
        if (G.solid(ax, ay, o) || G.c(ax, ay) === ' ' || seen.has(k)) continue;
        seen.add(k); anchors.push({ x: ax, y: ay, spike: true });
      }
    }
  }
  const standingCount = nodes.length;   // anchors link standing spots only: one spike at a time, no climbing spike to spike
  for (const an of anchors) {
    const from = [], to = [];
    nodes.forEach((n, i) => {
      if (i >= standingCount) return;
      const d = Math.hypot(n.x - an.x, n.y - 1 - an.y);
      if (d <= CHAIN_TILES && G.los(n.x, n.y - 1, an.x, an.y, o)) from.push(i);
      if (d <= SWING_TILES && n.y >= an.y - 2 && G.los(an.x, an.y, n.x, n.y - 1, o)) to.push(i);
    });
    if (!from.length || !to.length) continue;
    // hub node for the anchor: from -> hub -> to
    const hub = nodes.length; nodes.push({ x: an.x, y: an.y, anchor: true, spike: !!an.spike }); adj.push([]);
    for (const i of from) adj[i].push(hub);
    for (const j of to) adj[hub].push(j);
  }
  return { nodes, adj, key };
}

export function reach(graph, starts) {
  const seen = new Uint8Array(graph.nodes.length), q = [];
  for (const s of starts) if (s !== undefined && !seen[s]) { seen[s] = 1; q.push(s); }
  while (q.length) { const i = q.pop(); for (const j of graph.adj[i]) if (!seen[j]) { seen[j] = 1; q.push(j); } }
  return seen;
}
function reverse(graph) {
  const r = graph.nodes.map(() => []);
  graph.adj.forEach((l, i) => { for (const j of l) r[j].push(i); });
  return { nodes: graph.nodes, adj: r, key: graph.key };
}

// Validate an assembled level grid. info: { spawn, exit, rewards[], rings[], rooms[], slots[] } in tiles.
export function validateLevel(G, info) {
  const problems = [];
  const basic = buildGraph(G, info.rings, {});
  const full = buildGraph(G, info.rings, { spikes: true, cracked: true });
  const sB = basic.key(info.spawn.x, info.spawn.y), sF = full.key(info.spawn.x, info.spawn.y);
  if (sB === undefined) problems.push('spawn is not a standing spot');
  const goal = info.exit;
  const gB = basic.key(goal.x, goal.y), gF = full.key(goal.x, goal.y);
  if (gB === undefined) problems.push('exit is not a standing spot');
  const rB = reach(basic, [sB]);
  // 1. the main route: spawn -> exit with basic movement only
  if (sB !== undefined && gB !== undefined && !rB[gB]) problems.push('exit not reachable with basic movement');
  // 2. no soft-locks: anywhere you can get to (even with spikes) can still get to the exit
  const rF = reach(full, [sF]);
  const back = reach(reverse(full), [gF]);
  let stuck = 0, stuckAt = null;
  full.nodes.forEach((n, i) => { if (rF[i] && !n.anchor && !back[i]) { stuck++; stuckAt = stuckAt || n; } });
  if (stuck) problems.push(`${stuck} reachable spots can't get back to the exit (first at ${stuckAt.x},${stuckAt.y})`);
  // 3. every reward reachable (spikes and heavy slams allowed)
  for (const r of info.rewards) {
    const k = full.key(r.x, r.y);
    if (k === undefined || !rF[k]) problems.push(`reward at ${r.x},${r.y} unreachable`);
  }
  // 4. every combat room on the main route is reachable with basic movement
  for (const room of info.rooms) {
    if (!room.main) continue;
    let any = false;
    basic.nodes.forEach((n, i) => { if (!any && rB[i] && !n.anchor && n.x > room.x && n.x < room.x + room.W - 1 && n.y > room.y && n.y < room.y + room.H - 1) any = true; });
    if (!any) problems.push(`main room ${room.id} not reachable`);
  }
  // 5. rings must be usable
  for (const r of info.rings) {
    const usable = basic.nodes.some((n) => !n.anchor && Math.hypot(n.x - r.x, n.y - 1 - r.y) <= CHAIN_TILES && G.los(n.x, n.y - 1, r.x, r.y));
    if (!usable) problems.push(`ring at ${r.x},${r.y} can't be reached by any throw`);
  }
  // 6. enemy slots: ground slots on standing spots, none right at the entrance
  for (const s of info.slots) {
    if (s.air) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (G.solid(s.x + dx, s.y + dy)) { problems.push(`air slot at ${s.x},${s.y} is cramped`); dy = dx = 9; }
    } else if (!G.standing(s.x, s.y)) problems.push(`enemy slot at ${s.x},${s.y} is not on the ground`);
    if (s.entry && Math.hypot(s.x - s.entry.x, s.y - s.entry.y) < 8) problems.push(`enemy slot at ${s.x},${s.y} is within 8 cells of the entrance`);
  }
  // 7. sealed: open space reachable from the spawn never touches the level's edge
  {
    const seen = new Uint8Array(G.W * G.H), st = [[info.spawn.x, info.spawn.y]];
    let leak = null;
    while (st.length && !leak) {
      const [x, y] = st.pop();
      if (x < 0 || y < 0 || x >= G.W || y >= G.H) continue;
      const k = y * G.W + x; if (seen[k]) continue; seen[k] = 1;
      if (G.solid(x, y, true)) continue;
      // open sky above an outdoor level and the chasm under the bridge are not leaks:
      // the frame closes the sky, and falling into the chasm returns you
      if ((y === 0 && info.openTop) || (y === G.H - 1 && info.chasm)) continue;
      if (x === 0 || y === 0 || x === G.W - 1 || y === G.H - 1) { leak = [x, y]; break; }
      st.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    if (leak) problems.push(`level leaks to the outside at ${leak[0]},${leak[1]}`);
  }
  return { ok: problems.length === 0, problems, stats: { standing: basic.nodes.filter((n) => !n.anchor).length } };
}
