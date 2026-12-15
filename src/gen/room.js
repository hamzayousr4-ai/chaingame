// Room templates: hand-made rooms drawn as text on an 8 px grid.
// The generator only ever places whole templates, so every space the player
// walks through was designed by hand; only the arrangement is procedural.
//
// Legend (one character per 8x8 cell):
//   solid  # stone   - stone ledge   = timber (scaffold, beams)   x cracked stone (breaks under a heavy slam)
//          : open sky (invisible solid: keeps the player in, draws nothing)
//   air    . empty   ^ spikes (sit on the cell's floor)   ~ water surface (decor)
//   chain  o iron ring (anchor)   u hanging cage (drops when cut)   c crate
//   foes   e ground enemy slot   E heavy slot (brute / elite, needs floor)   a air slot (wraith)
//   run    P spawn   S shrine   X exit   $ reward (relic / treasure)   ? lore (inscription, a dead Keeper)
//   decor  L lantern   b banner   h hanging chain   w window   T statue   n candles   p pipe   r rubble
// Markers that stand on the ground (P S X $ ? e E c T n r) go in the cell just
// above the floor. Doors are gaps in the border: a side door is exactly 4 cells
// tall with solid floor under it; a top/bottom door is exactly 4 cells wide.
export const TILE = 8;

export const SOLID = new Set(['#', '-', '=', 'x', ':']);
const KNOWN = new Set([...'#-=x:.^~oucEeaPSX$?LbhwTnpr']);
export const DOOR = 4;

export function parseRoom(def) {
  const rows = def.rows;
  const H = rows.length, W = rows[0].length;
  const err = (m) => { throw new Error(`room ${def.id}: ${m}`); };
  rows.forEach((r, i) => { if (r.length !== W) err(`row ${i} is ${r.length} wide, expected ${W}`); });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!KNOWN.has(rows[y][x])) err(`unknown cell '${rows[y][x]}' at ${x},${y}`);
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? '#' : rows[y][x]);
  const solid = (x, y) => SOLID.has(at(x, y));

  // doors: runs of open cells along the border
  const doors = [];
  const runs = (len, open) => {
    const out = []; let s = -1;
    for (let i = 0; i <= len; i++) {
      const o = i < len && open(i);
      if (o && s < 0) s = i;
      if (!o && s >= 0) { out.push([s, i - 1]); s = -1; }
    }
    return out;
  };
  for (const [side, x] of [['L', 0], ['R', W - 1]]) {
    for (const [a, b] of runs(H, (y) => !solid(x, y))) {
      if (b - a + 1 !== DOOR) err(`side door ${side} at rows ${a}-${b} must be ${DOOR} tall`);
      if (!solid(x, b + 1)) err(`side door ${side} at rows ${a}-${b} needs a floor under it`);
      doors.push({ side, at: a, floor: b + 1 });
    }
  }
  for (const [side, y] of [['U', 0], ['D', H - 1]]) {
    for (const [a, b] of runs(W, (x) => !solid(x, y))) {
      if (a === 0 || b === W - 1) continue;           // corners belong to side doors
      if (b - a + 1 !== DOOR) err(`vertical door ${side} at cols ${a}-${b} must be ${DOOR} wide`);
      doors.push({ side, at: a });
    }
  }

  const marks = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = rows[y][x];
    if (!SOLID.has(c) && c !== '.') marks.push({ c, x, y });
  }
  for (const m of marks) {
    if ('PSX$?eEcTnr'.includes(m.c) && !solid(m.x, m.y + 1)) err(`'${m.c}' at ${m.x},${m.y} must stand on the floor`);
  }
  return { ...def, W, H, at, solid, doors, marks, weight: def.weight ?? 1 };
}

export const OPPOSITE = { L: 'R', R: 'L', U: 'D', D: 'U' };
