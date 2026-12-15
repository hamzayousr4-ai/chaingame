// Print a room with the spots reachable from its first door marked '*' (basic) or '+' (only with spikes).
import './env.mjs';
const { library } = await import('../src/gen/generate.js');
const { GridMap, buildGraph, reach } = await import('../src/gen/validate.js');
const t = library().find((r) => r.id === process.argv[2]);
const side = process.argv[3] || t.doors[0].side;
const d = t.doors.find((q) => q.side === side);
const G = new GridMap(t.W, t.H, (x, y) => t.rows[y][x]);
const rings = t.marks.filter((m) => m.c === 'o');
const s = d.side === 'D' ? { x: d.at - 1, y: t.H - 2 } : d.side === 'L' ? { x: 1, y: d.at + 3 } : d.side === 'R' ? { x: t.W - 2, y: d.at + 3 } : { x: d.at, y: 1 };
const B = buildGraph(G, rings, {}), F = buildGraph(G, rings, { spikes: true });
while (B.key(s.x, s.y) === undefined && s.y > 1) s.y--;
const rb = reach(B, [B.key(s.x, s.y)]), rf = reach(F, [F.key(s.x, s.y)]);
const out = t.rows.map((r) => r.split(''));
F.nodes.forEach((n, i) => { if (!n.anchor && rf[i] && out[n.y][n.x] === '.') out[n.y][n.x] = '+'; });
B.nodes.forEach((n, i) => { if (!n.anchor && rb[i] && (out[n.y][n.x] === '.' || out[n.y][n.x] === '+')) out[n.y][n.x] = '*'; });
console.log('start', s, B.key(s.x, s.y) !== undefined ? 'standable' : 'NOT standable');
console.log(out.map((r, y) => String(y).padStart(2) + ' ' + r.join('')).join('\n'));
