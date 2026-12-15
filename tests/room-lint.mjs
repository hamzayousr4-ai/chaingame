// Lint every room template on its own: slots, rings, and that every door can
// reach every other door (basic movement), so assembled levels can't break.
import './env.mjs';
const { library } = await import('../src/gen/generate.js');
const { GridMap, buildGraph, reach } = await import('../src/gen/validate.js');
let bad = 0;
for (const t of library().filter((q) => !q.piece)) {   // set pieces are linted in place: tests/piece-lint.mjs
  if (t.mirrored) continue;
  const probs = [];
  // pad the room with 4 open cells on door sides, with a floor under side doors, so doors have a standing spot outside
  const P = 5, W = t.W + P * 2, H = t.H + P * 2;
  const g = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => {
    const rx = x - P, ry = y - P;
    if (rx >= 0 && ry >= 0 && rx < t.W && ry < t.H) return t.rows[ry][rx];
    return '#';
  }));
  const doorSpot = (d) => {
    if (d.side === 'L') { for (let k = 0; k < 4; k++) for (let x = 0; x < P; x++) g[P + d.at + k][x] = '.'; return { x: P - 2, y: P + d.at + 3 }; }
    if (d.side === 'R') { for (let k = 0; k < 4; k++) for (let x = P + t.W; x < W; x++) g[P + d.at + k][x] = '.'; return { x: P + t.W + 1, y: P + d.at + 3 }; }
    if (d.side === 'U') { for (let y = 0; y < P; y++) for (let k = -3; k < 7; k++) g[y][P + d.at + k] = y === P - 1 && (k < 0 || k > 3) ? '#' : y === P - 1 ? '.' : '.'; return { x: P + d.at - 1, y: P - 2, up: true }; }
    for (let y = P + t.H; y < H; y++) for (let k = 0; k < 4; k++) g[y][P + d.at + k] = y >= H - 2 ? '#' : '.'; return { x: P + d.at + 1, y: H - 3 };
  };
  const spots = t.doors.map((d) => ({ d, ...doorSpot(d) }));
  const G = new GridMap(W, H, (x, y) => g[y][x]);
  const rings = t.marks.filter((m) => m.c === 'o').map((m) => ({ x: m.x + P, y: m.y + P }));
  const basic = buildGraph(G, rings, {});
  const full = buildGraph(G, rings, { spikes: true, cracked: true });
  const pts = [...spots];
  for (const m of t.marks) if (m.c === 'P' || m.c === 'X') pts.push({ x: m.x + P, y: m.y + P, d: { side: m.c } });
  for (const s of pts) if (basic.key(s.x, s.y) === undefined) probs.push(`spot for ${s.d.side} (${s.x - P},${s.y - P}) not standable`);
  for (const a of pts) for (const b of pts) {
    if (a === b) continue;
    const ka = basic.key(a.x, a.y), kb = basic.key(b.x, b.y);
    if (ka === undefined || kb === undefined) continue;
    // the up-door spot outside is only an arrival point from above: test with full abilities for the treasure/branch case
    const extra = (t.extra || []).includes(a.d.side) || (t.extra || []).includes(b.d.side);
    const g2 = t.type === 'treasure' || t.type === 'elite' || extra ? full : basic;
    const r = reach(g2, [g2.key(a.x, a.y)]);
    if (!r[g2.key(b.x, b.y)]) probs.push(`${a.d.side} -> ${b.d.side} not connected`);
  }
  // everything you can reach inside must be able to leave by some door (full abilities)
  for (const m of t.marks) {
    const k = full.key(m.x + P, m.y + P);
    if ('$eE'.includes(m.c)) {
      if (m.c !== '$' && k === undefined) probs.push(`slot ${m.c} at ${m.x},${m.y} not on ground`);
    }
    if (m.c === 'a') for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (G.solid(m.x + P + dx, m.y + P + dy)) { probs.push(`air slot ${m.x},${m.y} cramped`); dy = dx = 9; }
    if (m.c === '$') { const any = pts.some((s) => { const r = reach(full, [full.key(s.x, s.y)]); return k !== undefined && r[k]; }); if (!any) probs.push(`reward ${m.x},${m.y} unreachable`); }
  }
  // entry fairness: no ground slot within 8 cells of any side door
  for (const s of spots) for (const m of t.marks) if ('eE'.includes(m.c) && (s.d.side === 'L' || s.d.side === 'R') && Math.hypot(m.x + P - s.x, m.y + P - s.y) < 8) probs.push(`slot ${m.c} ${m.x},${m.y} too close to door ${s.d.side}`);
  for (const r of rings) if (!basic.nodes.some((n) => !n.anchor && Math.hypot(n.x - r.x, n.y - 1 - r.y) <= 16 && G.los(n.x, n.y - 1, r.x, r.y))) probs.push(`ring ${r.x - P},${r.y - P} unusable`);
  // soft-lock check: every spot reachable from any door can reach some door
  const fromDoors = reach(full, pts.map((s) => full.key(s.x, s.y)));
  const rev = full.nodes.map(() => []); full.adj.forEach((l, i) => { for (const j of l) rev[j].push(i); });
  const canLeave = reach({ nodes: full.nodes, adj: rev }, pts.map((s) => full.key(s.x, s.y)));
  const traps = full.nodes.filter((n, i) => fromDoors[i] && !canLeave[i] && !n.anchor);
  if (traps.length) probs.push(`${traps.length} trap spots, e.g. ${traps[0].x - P},${traps[0].y - P}`);
  if (probs.length) { bad++; console.log(t.id.padEnd(14), [...new Set(probs)].join(' | ')); }
}
console.log(bad ? `${bad} rooms with problems` : 'all rooms OK');
process.exitCode = bad ? 1 : 0;
