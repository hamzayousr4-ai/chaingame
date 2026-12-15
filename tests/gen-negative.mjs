// The validator must reject broken levels. Each case breaks a valid level one way.
import './env.mjs';
const { GridMap, validateLevel } = await import('../src/gen/validate.js');
const base = [
  '##############################',
  '#............................#',
  '#............................#',
  '#............................#',
  '#............................#',
  '#............................#',
  '#............................#',
  '#............................#',
  '#.P.....................e..X.#',
  '##############################',
];
const run = (rows, extra = {}) => {
  const G = new GridMap(rows[0].length, rows.length, (x, y) => rows[y][x]);
  const find = (c) => { for (let y = 0; y < rows.length; y++) { const x = rows[y].indexOf(c); if (x >= 0) return { x, y }; } return null; };
  const slots = []; rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === 'e') slots.push({ x, y, entry: extra.entry || null }); }));
  return validateLevel(G, { spawn: find('P'), exit: find('X'), rings: extra.rings || [], rewards: extra.rewards || [], rooms: [], slots });
};
const cases = [
  ['valid level passes', base, {}, true],
  ['wall too high to jump blocks the exit', base.map((r, y) => (y >= 1 && y <= 8 ? r.slice(0, 15) + '#' + r.slice(16) : r)), {}, false],
  ['a 5-cell wall can be jumped', base.map((r, y) => (y >= 4 && y <= 8 ? r.slice(0, 15) + '#' + r.slice(16) : r)), {}, true],
  ['enemy slot next to the entrance fails', base, { entry: { x: 25, y: 8 } }, false],
  ['a hole in the outer wall leaks', base.map((r, y) => (y === 5 ? '.' + r.slice(1) : r)), {}, false],
  ['an unreachable reward fails', base.map((r, y) => (y === 2 ? r.slice(0, 10) + '$' + r.slice(11) : r)), { rewards: [{ x: 10, y: 2 }] }, false],
  ['a pit you can fall into but not leave fails', base.map((r, y) => (y === 9 ? r.slice(0, 10) + '..' + r.slice(12) : r)).concat([]).map((r, y, a) => r), {}, null],
];
// build the pit case properly: a 2-wide, 12-deep well in the floor
{
  const rows = base.slice(0, 9).concat(Array.from({ length: 24 }, () => '##########..##################'), ['##############################']);
  cases[6] = ['a pit deeper than the chain reaches is a trap', rows, {}, false];
}
let bad = 0;
for (const [name, rows, extra, want] of cases) {
  const v = run(rows, extra);
  const pass = v.ok === want;
  if (!pass) bad++;
  console.log(pass ? 'ok  ' : 'FAIL', name, v.ok ? '' : '-> ' + v.problems[0]);
}
process.exitCode = bad ? 1 : 0;

// and a 12-deep pit is escapable by planting a spike near the lip (so it is not a trap)
{
  const rows = base.slice(0, 9).concat(Array.from({ length: 12 }, () => '##########..##################'), ['##############################']);
  const v = run(rows, {});
  console.log(v.ok ? 'ok  ' : 'FAIL', 'a 12-deep pit can be climbed out of with a planted spike', v.ok ? '' : v.problems[0]);
  if (!v.ok) process.exitCode = 1;
}
