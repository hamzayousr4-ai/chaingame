// Procedural levels, the Dead Cells way: a fixed order of biomes; inside each
// biome a concept graph (start -> combat / traversal rooms -> exit, plus
// optional branches) filled with hand-made room templates that fit; then
// validation, and a retry with the next sub-seed if anything fails.
//
// The output is a level in exactly the format the hand-made keep uses
// (solids, rings, spikes, crates, cages, gates, shrines, relics, encounters,
// decor), so the world, director, renderer and combat run it unchanged.
import { RNG, hashSeed } from './rng.js';
import { parseRoom, parsePiece, OPPOSITE, TILE, SOLID } from './room.js';
import { ROOMS } from './rooms.js';
import { PIECES } from './pieces.js';
import { SHAFT_OK } from './shaft-pairs.js';
import { GridMap, validateLevel } from './validate.js';
import { settle } from './settle.js';

// ---------- the world layout (fixed, hand-designed) ----------
export const BIOMES = [
  { id: 'yard', name: 'The Outer Yard', flow: 'R', len: [4, 5], tier: 1, branches: 1, outdoor: true, pieces: true },
  { id: 'bridge', name: 'The Broken Bridge', flow: 'R', len: [5, 5], tier: 2, branches: 1, outdoor: true, pieces: true, chasm: true },
  { id: 'well', name: 'The Well', flow: 'R', len: [4, 5], tier: 3, branches: 1, pieces: true },
  { id: 'shaft', name: 'The Shaft', flow: 'U', len: [4, 4], tier: 3, branches: 0, pieces: true },
  { id: 'rampart', name: 'The Rampart', flow: 'R', len: [5, 5], tier: 4, branches: 1, outdoor: true, pieces: true },
  { id: 'hall', name: "The Keeper's Hall", flow: 'R', len: [4, 4], tier: 5, branches: 1, end: 'boss', pieces: true },
];
// the open world: handmade areas, never part of a generated run
export const AREAS = [
  { id: 'forest', name: 'The Drowned Forest', flow: 'R', tier: 1, outdoor: true, pieces: true, chasm: true, world: true },
];

// ---------- templates (each also mirrored, so a hand-made room has two faces) ----------
function mirror(def) {
  const swap = { L: 'R', R: 'L' };
  return {
    ...def, id: def.id + '~m', mirrored: true,
    extra: def.extra && def.extra.map((d) => swap[d] || d),
    rows: def.rows.map((r) => r.split('').reverse().join('')),
  };
}
let LIB = null;
export function library() {
  if (LIB) return LIB;
  LIB = [];
  for (const def of ROOMS) {
    LIB.push(parseRoom(def));
    // single-side-door rooms keep their orientation (an exit faces the way you come in)
    const p = LIB[LIB.length - 1];
    const sides = p.doors.filter((d) => d.side === 'L' || d.side === 'R');
    const both = sides.some((d) => d.side === 'L') && sides.some((d) => d.side === 'R');
    if (both || sides.length === 0) LIB.push(parseRoom(mirror(def)));
  }
  for (const def of PIECES) LIB.push(parsePiece(def));
  return LIB;
}
// a biome's start and end are its joins when it has them (no portals): the old
// start/exit rooms only stand in where no join is authored
const pool = (biome, type) => {
  const all = library().filter((r) => r.type === type && (r.biomes.includes(biome) || r.biomes.includes('*')));
  const joins = all.filter((r) => r.join);
  if ((type === 'start' || type === 'exit') && joins.length) return joins;
  const B = [...BIOMES, ...AREAS].find((b) => b.id === biome);
  if (B && B.pieces && type !== 'treasure' && type !== 'elite') return all.filter((r) => r.piece);
  return all.filter((r) => !r.piece || r.join);
};
const baseId = (id) => id.replace('~m', '').replace(/\d+$/, '');

// ---------- open-air layout: set pieces joined floor to floor ----------
// The rhythm is authored: fights, crossings and one rest, never two of a kind
// in a row and never the same piece twice.
const RHYTHMS = {
  4: [['combat', 'traverse', 'rest', 'combat'], ['traverse', 'combat', 'rest', 'combat'], ['combat', 'rest', 'traverse', 'combat']],
  5: [['combat', 'traverse', 'rest', 'combat', 'traverse'], ['traverse', 'combat', 'traverse', 'rest', 'combat'],
    ['combat', 'traverse', 'combat', 'rest', 'traverse'], ['traverse', 'combat', 'rest', 'traverse', 'combat']],
};
// the Shaft: pieces stacked, each one's bottom opening under the last one's top
const VRHYTHMS = [['traverse', 'combat', 'rest', 'traverse'], ['traverse', 'combat', 'traverse', 'rest'], ['combat', 'traverse', 'rest', 'traverse'],
  ['traverse', 'combat', 'traverse', 'combat'], ['combat', 'traverse', 'combat', 'traverse']];
function layoutVertical(B, rng) {
  const types = ['start', ...rng.pick(VRHYTHMS), 'exit'];
  // only pieces that are known to stack cleanly on the one below (tools/shaft_pairs.mjs)
  const fits = (a, b) => !a || SHAFT_OK[a.id + '|' + b.id];
  const seq = [], used = new Set();
  const go = (i) => {
    if (i === types.length) return true;
    const cands = rng.shuffle(pool(B.id, types[i]).filter((t) => !used.has(baseId(t.id)) && (i === 0 || t.doors.some((d) => d.side === 'D')) && (i === types.length - 1 || t.doors.some((d) => d.side === 'U'))));
    for (const t of cands) {
      if (!fits(seq[i - 1], t)) continue;
      seq.push(t); used.add(baseId(t.id));
      if (go(i + 1)) return true;
      seq.pop(); used.delete(baseId(t.id));
    }
    return false;
  };
  if (!go(0)) return null;
  const placed = [];
  let x = 0, y = 0;
  seq.forEach((t, i) => {
    if (i > 0) {
      const p = placed[i - 1], up = p.t.doors.find((d) => d.side === 'U'), dn = t.doors.find((d) => d.side === 'D');
      // openings of any width: line up their middles
      x = p.x + Math.round(up.at + (up.w || 4) / 2 - dn.at - (dn.w || 4) / 2); y = p.y - t.H;
      p.dOut = up;
    }
    placed.push({ t, x, y, W: t.W, H: t.H, dIn: i ? t.doors.find((d) => d.side === 'D') : null, dOut: null, type: types[i], main: true, idx: i });
  });
  return placed;
}

function layoutPieces(B, rng) {
  if (B.flow === 'U') return layoutVertical(B, rng);
  const n = rng.int(B.len[0], B.len[1]);
  const types = ['start', ...rng.pick(RHYTHMS[n]), B.end === 'boss' ? 'boss' : 'exit'];
  const placed = [], used = new Set();
  let x = 0, y = 0;
  for (let i = 0; i < types.length; i++) {
    const cands = pool(B.id, types[i]).filter((t) => !used.has(baseId(t.id)) && (i === 0 ? true : t.sockets.L));
    if (!cands.length) return null;
    // of the two faces of a piece, prefer the one that keeps the level near its
    // starting height, so the landscape rolls instead of drifting off
    const byBase = new Map();
    for (const t of cands) { const k = baseId(t.id); if (!byBase.has(k)) byBase.set(k, []); byBase.get(k).push(t); }
    const base = rng.pick([...byBase.keys()]);
    const faces = rng.shuffle(byBase.get(base));
    let t = faces[0];
    if (i > 0 && faces.length > 1) {
      const drift = (f) => { const yy = y + (placed[i - 1].t.sockets.R.floor) - f.sockets.L.floor; return f.sockets.R ? Math.abs(yy + f.sockets.R.floor) : 0; };
      const best = faces.slice().sort((a, b) => drift(a) - drift(b))[0];
      if (rng.chance(0.75)) t = best;
    }
    if (i > 0) { const p = placed[i - 1]; x = p.x + p.W; y = p.y + p.t.sockets.R.floor - t.sockets.L.floor; }
    used.add(baseId(t.id));
    placed.push({ t, x, y, W: t.W, H: t.H, dIn: null, dOut: null, type: types[i], main: true, idx: i });
  }
  return placed;
}

// ---------- placement ----------
const overlaps = (a, list) => list.some((b) => a.x < b.x + b.W && a.x + a.W > b.x && a.y < b.y + b.H && a.y + a.H > b.y);

// put template t next to placed room p, joining p's door dOut to one of t's doors
function attach(p, dOut, t, dIn) {
  if (dOut.side === 'R') return { x: p.x + p.W, y: p.y + dOut.at - dIn.at };
  if (dOut.side === 'L') return { x: p.x - t.W, y: p.y + dOut.at - dIn.at };
  if (dOut.side === 'U') return { x: p.x + dOut.at - dIn.at, y: p.y - t.H };
  return { x: p.x + dOut.at - dIn.at, y: p.y + p.H };
}

function planTypes(B, rng) {
  const n = rng.int(B.len[0], B.len[1]);
  const mid = [];
  for (let i = 0; i < n; i++) {
    // pacing: mostly fights, a breather between them, and a shrine in long biomes
    if (i > 0 && mid[i - 1] === 'combat' && rng.chance(0.45)) mid.push('traverse');
    else mid.push('combat');
  }
  if (n >= 5 && B.flow === 'R') mid.splice(Math.floor(n / 2) + 1, 0, 'shrine');
  if (!mid.includes('combat')) mid[0] = 'combat';
  return ['start', ...mid, B.end === 'boss' ? 'boss' : 'exit'];
}

function layout(B, rng) {
  const types = planTypes(B, rng);
  const placed = [];
  const flowOut = B.flow, flowIn = OPPOSITE[B.flow];
  // depth-first with backtracking over template choices
  const tryAt = (i) => {
    if (i === types.length) return true;
    let cands = pool(B.id, types[i]);
    if (types[i] === 'traverse' && !cands.length) cands = pool(B.id, 'combat');
    if (types[i] === 'shrine' && !cands.length) return tryAt(i + 1);
    // prefer rooms not used yet in this biome (a room and its mirror count as one);
    // a repeat is only allowed when the pool runs out, and never the same face twice
    const base = (t) => t.id.replace('~m', '');
    const usedBase = new Set(placed.map((q) => base(q.t)));
    const shuffled = rng.shuffle(cands);
    const ordered = [...shuffled.filter((t) => !usedBase.has(base(t))), ...shuffled.filter((t) => usedBase.has(base(t)))];
    for (const t of ordered) {
      if (i > 0 && placed.some((q) => q.t.id === t.id)) continue;
      const last = i === types.length - 1;
      const ins = i === 0 ? [null] : t.doors.filter((d) => d.side === flowIn);
      const outs = last ? [null] : t.doors.filter((d) => d.side === flowOut);
      if (!ins.length || !outs.length) continue;
      for (const dIn of rng.shuffle(ins)) {
        for (const dOut of rng.shuffle(outs)) {
          let pos = { x: 0, y: 0 };
          if (i > 0) { const p = placed[i - 1]; pos = attach(p, p.dOut, t, dIn); }
          const box = { x: pos.x, y: pos.y, W: t.W, H: t.H };
          if (overlaps(box, placed)) continue;
          placed.push({ t, ...box, dIn, dOut, type: types[i], main: true, idx: i });
          if (tryAt(i + 1)) return true;
          placed.pop();
        }
      }
    }
    return false;
  };
  if (!tryAt(0)) return null;
  // branches: hang optional rooms off spare doors of mid-route rooms
  let want = B.branches;
  const spare = [];
  for (const p of placed) {
    if (p.type === 'start' || p.type === 'exit' || p.type === 'boss') continue;
    for (const d of p.t.doors) if (d !== p.dIn && d !== p.dOut) spare.push({ p, d });
  }
  for (const s of rng.shuffle(spare)) {
    if (want <= 0) break;
    const kinds = s.d.side === 'D' ? ['elite', 'treasure'] : ['treasure'];
    let done = false;
    for (const kind of rng.shuffle(kinds)) {
      for (const t of rng.shuffle(pool(B.id, kind))) {
        const dIn = t.doors.find((d) => d.side === OPPOSITE[s.d.side]);
        if (!dIn) continue;
        const pos = attach(s.p, s.d, t, dIn);
        const box = { x: pos.x, y: pos.y, W: t.W, H: t.H };
        if (overlaps(box, placed)) continue;
        // a vault under the floor hides behind cracked stone; one above is reached by the chain
        const seal = s.d.side === 'D' && kind === 'treasure' ? 'cracked' : null;
        placed.push({ t, ...box, dIn, type: kind, main: false, parent: s.p, parentDoor: s.d, seal });
        s.used = true; want--; done = true; break;
      }
      if (done) break;
    }
  }
  return placed;
}

// ---------- assembly: rooms -> one grid -> level data ----------
function compose(placed, B) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of placed) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + p.W); y1 = Math.max(y1, p.y + p.H); }
  const M = 3;   // a margin of open sky around the rooms
  const W = x1 - x0 + M * 2, H = y1 - y0 + M * 2;
  const g = Array.from({ length: H }, () => new Array(W).fill(' '));
  for (const p of placed) { p.gx = p.x - x0 + M; p.gy = p.y - y0 + M; }
  for (const p of placed) {
    for (let y = 0; y < p.H; y++) for (let x = 0; x < p.W; x++) g[p.gy + y][p.gx + x] = p.t.rows[y][x];
  }
  // seal doors that lead nowhere; seal secret doors with cracked stone
  const used = new Set();
  for (const p of placed) { if (p.dIn) used.add(p.dIn); if (p.dOut) used.add(p.dOut); if (p.parentDoor) used.add(p.parentDoor); }
  const doorCells = (p, d) => {
    const out = [];
    for (let k = 0; k < (d.w || 4); k++) {
      if (d.side === 'L') out.push([p.gx, p.gy + d.at + k]);
      if (d.side === 'R') out.push([p.gx + p.W - 1, p.gy + d.at + k]);
      if (d.side === 'U') out.push([p.gx + d.at + k, p.gy]);
      if (d.side === 'D') out.push([p.gx + d.at + k, p.gy + p.H - 1]);
    }
    return out;
  };
  for (const p of placed) {
    for (const d of p.t.doors) {
      if (!used.has(d)) for (const [x, y] of doorCells(p, d)) g[y][x] = p.t.rows[0][0] === ':' && d.side === 'U' ? ':' : '#';
    }
    if (p.seal === 'cracked') for (const [x, y] of doorCells(p.parent, p.parentDoor)) g[y][x] = 'x';
  }
  // the rooms sit in the world: indoors they are cut into solid rock; outdoors
  // the ground runs on under them and the sky stays open above
  if (B && !B.outdoor) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === ' ') g[y][x] = '#'; }
  else {
    const bottom = new Array(W).fill(-1);
    for (let x = 0; x < W; x++) for (let y = H - 1; y >= 0; y--) if (g[y][x] !== ' ') { bottom[x] = y; break; }
    for (let x = 0; x < W; x++) {
      let b = bottom[x];
      if (b >= 0 && g[b][x] === '.') continue;          // a chasm: open all the way down
      if (b < 0) { let k = 1; while (b < 0 && k < W) { b = Math.max(bottom[x - k] ?? -1, bottom[x + k] ?? -1); k++; } }
      for (let y = b + 1; y < H; y++) g[y][x] = '#';
    }
    if (B && B.chasm) for (let x = 0; x < W; x++) { const b = bottom[x]; if (b >= 0 && g[b][x] === '.') for (let y = b + 1; y < H; y++) g[y][x] = '.'; }
    // and the outer edges of the level are wall, so the camera never looks past the world
    for (let y = 0; y < H; y++) for (const x of [0, 1, 2, W - 3, W - 2, W - 1]) if (g[y][x] === ' ') g[y][x] = '#';
  }
  return { g, W, H };
}

// greedy rectangle merge of cells matching pred: rows into runs, runs stacked down
function rects(g, W, H, pred) {
  const out = [], open = new Map();
  for (let y = 0; y <= H; y++) {
    const runs = [];
    if (y < H) {
      let s = -1;
      for (let x = 0; x <= W; x++) {
        const ok = x < W && pred(g[y][x]);
        if (ok && s < 0) s = x;
        if (!ok && s >= 0) { runs.push([s, x - 1]); s = -1; }
      }
    }
    const next = new Map();
    for (const [a, b] of runs) {
      const k = a + ',' + b;
      if (open.has(k)) { const r = open.get(k); r.h++; next.set(k, r); open.delete(k); } else next.set(k, { x: a, y, w: b - a + 1, h: 1 });
    }
    for (const r of open.values()) out.push(r);
    open.clear();
    for (const [k, r] of next) open.set(k, r);
  }
  return out;
}

const ENEMY_COST = { grunt: 1, breaker: 1.4, flyer: 1.5, brute: 3.5 };

function buildEncounters(placed, B, depth, rng, G) {
  const enc = [], gates = [];
  let n = 0;
  for (const p of placed) {
    if (!['combat', 'elite', 'boss'].includes(p.type)) continue;
    const id = `${B.id}-${n++}`;
    const ground = [], heavy = [], air = [];
    for (const m of p.t.marks) {
      const gx = p.gx + m.x, gy = p.gy + m.y;
      if (m.c === 'e') ground.push({ gx, gy }); else if (m.c === 'E') heavy.push({ gx, gy }); else if (m.c === 'a') air.push({ gx, gy });
    }
    // budget: deeper biomes and later rooms get more; elites and bosses are set pieces
    let budget = 2.2 + depth * 0.9 + p.idx * 0.35 + rng.float(-0.4, 0.4);
    if (p.type === 'elite') budget = 99;
    const wave1 = [];
    const patrolOf = (gx, gy) => {
      let a = gx, b = gx;
      while (a > gx - 12 && G.standing(a - 1, gy)) a--;
      while (b < gx + 12 && G.standing(b + 1, gy)) b++;
      return [a * TILE + 6, (b + 1) * TILE - 6];
    };
    const addGround = (s, type, breaker) => {
      const x = s.gx * TILE + 4, y = (s.gy + 1) * TILE;
      wave1.push({ type, x, y, patrol: patrolOf(s.gx, s.gy), breaker: breaker || undefined });
    };
    const heavyFirst = p.type === 'elite' || p.type === 'boss' || (depth >= 1 && rng.chance(0.35 + depth * 0.1));
    if (heavyFirst && heavy.length) { const s = heavy[0]; addGround(s, 'brute'); budget -= ENEMY_COST.brute; }
    const slots = rng.shuffle([...ground.map((s) => ({ s, k: 'g' })), ...air.map((s) => ({ s, k: 'a' }))]);
    for (const { s, k } of slots) {
      if (p.type === 'elite') break;
      if (k === 'a') {
        if (depth < 1 && wave1.length >= 2) continue;   // the yard teaches the chain on ghouls first
        if (budget < ENEMY_COST.flyer) continue;
        wave1.push({ type: 'flyer', x: s.gx * TILE + 4, y: s.gy * TILE + 4, patrol: [s.gx * TILE - 40, s.gx * TILE + 48] });
        budget -= ENEMY_COST.flyer;
      } else {
        const breaker = depth >= 2 && rng.chance(0.25);
        const c = breaker ? ENEMY_COST.breaker : ENEMY_COST.grunt;
        if (budget < c) continue;
        addGround(s, 'grunt', breaker); budget -= c;
      }
    }
    if (!wave1.length) { const s = ground[0] || heavy[0]; if (s) addGround(s, 'grunt'); }
    const waves = [wave1];
    // ambush waves drop in from above in deeper rooms and always in the boss room
    const ax0 = (p.gx + 3) * TILE, ax1 = (p.gx + p.W - 3) * TILE, ay = (p.gy + 3) * TILE;
    if (p.type === 'boss') {
      waves.push([{ type: 'brute', drop: [ax0 + 40, ax1 - 60, ay] }, { type: 'flyer', sky: [ax0, ax1, ay] }, { type: 'flyer', sky: [ax0, ax1, ay] }]);
      waves.push([{ type: 'brute', drop: [ax0 + 40, ax1 - 60, ay] }, { type: 'grunt', drop: [ax0, ax1, ay], breaker: true }, { type: 'grunt', drop: [ax0, ax1, ay] }, { type: 'flyer', sky: [ax0, ax1, ay] }]);
    } else if (p.type === 'combat' && depth >= 1 && rng.chance(0.25 + depth * 0.1)) {
      const w2 = [];
      const k = 1 + Math.min(2, Math.floor(depth / 2));
      for (let i = 0; i < k; i++) w2.push(rng.chance(0.6) ? { type: 'grunt', drop: [ax0, ax1, ay] } : { type: 'flyer', sky: [ax0, ax1, ay] });
      waves.push(w2);
    }
    // locked chambers: some rooms seal their doors until cleared
    const seal = p.type !== 'combat' || rng.chance(0.4);
    const ids = [];
    if (seal) {
      for (const d of [p.dIn, p.dOut]) {
        if (!d || (d.side !== 'L' && d.side !== 'R')) continue;
        const gx = d.side === 'L' ? p.gx : p.gx + p.W - 1;
        const gid = `${id}-${d.side}`;
        gates.push({ id: gid, x: gx * TILE, y: (p.gy + d.at) * TILE, w: TILE, h: 4 * TILE, closed: false });
        ids.push(gid);
      }
    }
    p.encounter = id;
    let area = { x: (p.gx + 1) * TILE, y: (p.gy + 1) * TILE, w: (p.W - 2) * TILE, h: (p.H - 2) * TILE };
    // a set piece that seals (the throne room): its gates drop as you come in
    if (p.t.piece && p.t.seal) {
      p.t.seal.forEach(([sx, sy, sw, sh], k) => {
        const gid = `${id}-seal${k}`;
        gates.push({ id: gid, x: (p.gx + sx) * TILE, y: (p.gy + sy) * TILE, w: sw * TILE, h: sh * TILE, closed: false });
        ids.push(gid);
      });
    }
    if (p.t.piece && p.type !== 'boss') {
      const all = [...ground, ...heavy, ...air];
      const x0 = Math.max(p.gx, Math.min(...all.map((q) => q.gx)) - 10), x1 = Math.min(p.gx + p.W, Math.max(...all.map((q) => q.gx)) + 10);
      const y0 = Math.max(p.gy, Math.min(...all.map((q) => q.gy)) - 10), y1 = Math.min(p.gy + p.H, Math.max(...all.map((q) => q.gy)) + 4);
      area = { x: x0 * TILE, y: y0 * TILE, w: (x1 - x0) * TILE, h: (y1 - y0) * TILE };
    }
    enc.push({
      id, name: p.type === 'boss' ? B.name : null, kind: p.type,
      area,
      tier: B.tier, requires: [], closeOnEnter: ids, opens: [], final: p.type === 'boss', waves,
    });
  }
  return { enc, gates };
}

const REWARDS = ['heart', 'grip', 'links'];

// Found words: remains of earlier Keepers and carved tablets. Kept spare and
// atmospheric on purpose, so they never contradict the story as it grows.
const LORE = {
  yard: ['A Keeper fell here. The chain did not.', 'The gate was built to keep the Keeper in.', 'Scratched into the stone: one more climb.'],
  bridge: ['They broke the bridge so nothing could cross. Something always does.', 'A chain rusted to the rail. No Keeper on the end of it.', 'Do not look down. Look for iron.'],
  well: ['Count the steps going down. They are never the same coming up.', 'Water remembers. So does iron.', 'Whoever drowned here kept hold of the chain.'],
  shaft: ['The bell rang once for every Keeper who climbed. It is silent now.', 'Trust the chain, not the rope.', 'Carved low on the beam: almost there.'],
  rampart: ['From the wall you can see the whole keep. It cannot see you yet.', 'The last watch ended. No one relieved it.', 'Their names were cut here. Most are worn away.'],
  hall: ['The throne is empty. The chair is not the throne.', 'Hold the hall and you hold the keep. Hold the keep and it holds you.', 'The last Keeper\'s chain hangs over the door. Waiting.'],
};

function build(B, biomeIndex, runSeed, placed, rng, lenient = false) {
    const { g, W, H } = compose(placed, B);
    const G = new GridMap(W, H, (x, y) => g[y][x]);
    G.openBottom = !!B.chasm;
    // gather markers
    const info = { rings: [], rewards: [], rooms: [], slots: [], spawn: null, exit: null, chasm: !!B.chasm, openTop: !!B.outdoor };
    let swap = null;
    const marks = [];
    for (const p of placed) {
      info.rooms.push({ id: p.t.id, x: p.gx, y: p.gy, W: p.W, H: p.H, main: p.main });
      // where you stand as you come in (just outside the door, as the room lint measures it)
      const entry = p.t.piece && p.t.sockets.L && p.idx > 0 ? { x: p.gx + 1, y: p.gy + p.t.sockets.L.floor - 1 } : p.t.piece && p.dIn ? { x: p.gx + p.dIn.at + 1, y: p.gy + p.H - 2 } : p.dIn && (p.dIn.side === 'L' ? { x: p.gx - 2, y: p.gy + p.dIn.at + 3 } : p.dIn.side === 'R' ? { x: p.gx + p.W + 1, y: p.gy + p.dIn.at + 3 } : p.dIn.side === 'D' ? { x: p.gx + p.dIn.at + 1, y: p.gy + p.H + 1 } : { x: p.gx + p.dIn.at - 1, y: p.gy - 2 });
      for (const m of p.t.marks) {
        const x = p.gx + m.x, y = p.gy + m.y;
        marks.push({ ...m, x, y, room: p });
        if (m.c === 'o') info.rings.push({ x, y, piece: !!p.t.piece });
        if (m.c === '$') info.rewards.push({ x, y });
        if (m.c === 'P') info.spawn = { x, y };
        if (m.c === 'X') info.exit = { x, y };
        if (m.c === 'Z' && p.type === 'exit') swap = { x, y };
        if ('eEa'.includes(m.c) && p.main) info.slots.push({ x, y, air: m.c === 'a', entry: p.type === 'start' ? null : entry });
      }
    }
    if (B.end === 'boss') {
      // the boss room has no exit: the goal is its far end
      const boss = placed.find((q) => q.type === 'boss'), hm = boss.t.marks.find((m) => m.c === 'T') || boss.t.marks.find((m) => m.c === 'E');
      info.exit = { x: boss.gx + hm.x, y: boss.gy + hm.y };
    }
    // purpose checks: a ring has to hang from something
    const bad = [];
    for (const r of info.rings.filter((q) => q.piece)) { let k = 1; while (k <= 12 && !G.solid(r.x, r.y - k)) k++; if (k > 12) bad.push(`ring at ${r.x},${r.y} hangs from nothing`); }
    if (bad.length && !lenient) return { problems: bad };
    const v = validateLevel(G, info);
    if (!v.ok && !lenient) return { problems: v.problems, g, spawn: info.spawn };
    if (lenient) info.problems = [...bad, ...(v.ok ? [] : v.problems)];
    const level = settle(toLevel(B, biomeIndex, runSeed, placed, g, W, H, G, marks, info, rng));
    level.join = joinInfo(placed, swap);
    return { level, g };
}

export function debugAttempt(runSeed, biomeIndex, attempt = 0) {
  const B = BIOMES[biomeIndex];
  const rng = new RNG(hashSeed(`${runSeed}|${B.id}|${attempt}`));
  const placed = B.pieces ? layoutPieces(B, rng) : layout(B, rng);
  if (!placed) return { problems: ['layout failed'] };
  const r = build(B, biomeIndex, runSeed, placed, rng);
  return { problems: r.problems || [], rows: r.level ? r.level.grid.rows : r.g.map((q) => q.join('')), rooms: placed.map((p) => p.t.id + '@' + p.gx + ',' + p.gy) };
}

// for authoring: one piece between its biome's start and exit
export function debugPieces(biomeId, ids) {
  const ALL = [...BIOMES, ...AREAS], bi = ALL.findIndex((q) => q.id === biomeId), B = ALL[bi];
  const rng = new RNG(1);
  const seq = ids.map((id) => library().find((t) => t.id === id));
  if (seq.some((t) => !t)) return { problems: ['unknown piece'] };
  const placed = []; let x = 0, y = 0;
  seq.forEach((t, i) => {
    if (i > 0 && B.flow === 'U') {
      const p = placed[i - 1], up = p.t.doors.find((d) => d.side === 'U'), dn = t.doors.find((d) => d.side === 'D');
      x = p.x + Math.round(up.at + (up.w || 4) / 2 - dn.at - (dn.w || 4) / 2); y = p.y - t.H; p.dOut = up;
    } else if (i > 0) { const p = placed[i - 1]; x = p.x + p.W; y = p.y + p.t.sockets.R.floor - t.sockets.L.floor; }
    placed.push({ t, x, y, W: t.W, H: t.H, dIn: B.flow === 'U' && i ? t.doors.find((d) => d.side === 'D') : null, dOut: null, type: i === 0 ? 'start' : i === seq.length - 1 ? (t.type === 'boss' ? 'boss' : 'exit') : t.type, main: true, idx: i });
  });
  const r = build(B, bi, 'DBG', placed, rng);
  return { problems: r.problems || [], spawn: r.spawn, rows: (r.level ? r.level.grid.rows : r.g && r.g.map((q) => q.join(''))) };
}

// A handmade area of the open world: one authored map run through the same pipeline
// as the generated levels (collision, rings, markers, decor, supports), the water
// line as its hazard. Checks are reported, not fatal: the map is the design.
export function buildArea(biomeId, def) {
  const ALL = [...BIOMES, ...AREAS], bi = ALL.findIndex((q) => q.id === biomeId), B = ALL[bi];
  const t = parsePiece({ id: def.id, type: 'rest', biomes: [biomeId], piece: true, edges: { L: 'wall', R: 'wall' }, rows: def.rows });
  const placed = [{ t, x: 0, y: 0, W: t.W, H: t.H, type: 'start', main: true, idx: 0, dIn: null, dOut: null }];
  const r = build(B, bi, 'world', placed, new RNG(hashSeed(def.id)), true);
  const L = r.level;
  L.id = 'world:' + def.id; L.mode = 'explore'; L.world = true;
  const M = placed[0].gy;                          // compose's margin above the map
  if (def.water != null) L.voidY = (def.water + M) * TILE + 2;
  // the trees (drawn as bark, not earth) and the foreground pieces, in level px
  // only the resting stone nearest where you wake starts lit; the rest light when touched
  if (L.spawn && L.shrines.length) {
    const near = L.shrines.reduce((a, b) => (Math.hypot(b.x - L.spawn.x, b.y - L.spawn.y) < Math.hypot(a.x - L.spawn.x, a.y - L.spawn.y) ? b : a));
    for (const sh of L.shrines) sh.lit = sh === near;
  }
  L.trunks = (def.trunks || []).map(([x0, y0, x1, y1]) => ({ x: (x0 + M) * TILE, y: (y0 + M) * TILE, w: (x1 - x0 + 1) * TILE, h: (y1 - y0 + 1) * TILE }));
  L.foes = (def.foes || []).map(([kind, x, y, x0, x1]) => ({ kind, x: (x + M) * TILE + 4, y: (y + M + 1) * TILE, x0: (x0 + M) * TILE + 4, x1: (x1 + M) * TILE + 4 }));
  L.gifts = (def.gifts || []).map(([id, x, y]) => ({ id, x: (x + M) * TILE + 4, y: (y + M) * TILE }));
  L.secrets = (def.secrets || []).map(([x0, y0, x1, y1]) => ({ x: (x0 + M) * TILE, y: (y0 + M) * TILE, w: (x1 - x0 + 1) * TILE, h: (y1 - y0 + 1) * TILE }));
  L.fgSprites = (def.fg || []).map(([kind, x, y, flip]) => ({ kind, x: (x + M) * TILE + 4, y: (y + M) * TILE, flip }));
  L.checks = r.level ? (r.problems || []) : [];
  return L;
}

export function generateBiome(runSeed, biomeIndex) {
  const B = BIOMES[biomeIndex];
  const errors = [];
  for (let attempt = 0; attempt < 40; attempt++) {
    const rng = new RNG(hashSeed(`${runSeed}|${B.id}|${attempt}`));
    const placed = B.pieces ? layoutPieces(B, rng) : layout(B, rng);
    if (!placed) { errors.push('layout failed'); continue; }
    const r = build(B, biomeIndex, runSeed, placed, rng);
    if (!r.level) { errors.push(r.problems.join('; ')); continue; }
    const level = r.level;
    level.gen = { attempt, rooms: placed.map((p) => `${p.type}:${p.t.id}`), errors };
    return level;
  }
  throw new Error(`could not generate ${B.id} for seed ${runSeed}: ${errors.slice(-3).join(' | ')}`);
}

// where this biome hands over to the next (out) and takes over from the last (in)
function joinInfo(placed, swap) {
  const out = placed.find((p) => p.type === 'exit' && p.t.join), inn = placed.find((p) => p.type === 'start' && p.t.join);
  const j = {};
  if (out) j.out = { id: out.t.join, gx: out.gx, gy: out.gy, axis: out.t.swap, x: swap.x * TILE + 4, y: swap.y * TILE + 4 };
  if (inn) j.in = { id: inn.t.join, gx: inn.gx, gy: inn.gy };
  return j;
}

function toLevel(B, depth, runSeed, placed, g, W, H, G, marks, info, rng) {
  const T = TILE;
  // solids
  const solids = [];
  const stone = rects(g, W, H, (c) => c === '#' || c === 'M');
  for (const r of stone) {
    const box = { x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T };
    const topOpen = r.y > 0 && g[r.y - 1].slice(r.x, r.x + r.w).some((c) => !SOLID.has(c) && c !== ' ');
    box.mat = topOpen ? (r.h === 1 && r.y + 1 < H && g[r.y + 1].slice(r.x, r.x + r.w).every((c) => !SOLID.has(c)) ? 'ledge' : 'ground') : 'tower';
    solids.push(box);
  }
  for (const r of rects(g, W, H, (c) => c === '-')) solids.push({ x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T, mat: 'ledge' });
  for (const r of rects(g, W, H, (c) => c === '=')) solids.push({ x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T, mat: 'beam', wood: true });
  for (const r of rects(g, W, H, (c) => c === ':')) solids.push({ x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T, mat: 'bound' });
  // the outer frame (nothing should ever get there; validation checks it)
  solids.push({ x: -40, y: -40, w: W * T + 80, h: 40, mat: 'bound' }, { x: -40, y: H * T, w: W * T + 80, h: 40, mat: 'bound' },
    { x: -40, y: 0, w: 40, h: H * T, mat: 'bound' }, { x: W * T, y: 0, w: 40, h: H * T, mat: 'bound' });
  // upper boxes are drawn last so their edges sit over what's below
  solids.sort((a, b) => (b.y + b.h) - (a.y + a.h));
  const breakables = rects(g, W, H, (c) => c === 'x').map((r, i) => ({ id: `CR${i}`, x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T, need: 1250 }));
  // things hang from the nearest solid above
  const ceil = (x, y) => { let yy = y - 1; while (yy > 0 && !SOLID.has(g[yy][x]) && g[yy][x] !== 'x') yy--; return (yy + 1) * T; };
  const rings = [], crates = [], cages = [], shrines = [], relics = [], lore = [];
  const decor = { banners: [], lanterns: [], statues: [], braziers: [], hangingChains: [], windows: [], foliage: [], candles: [], pipes: [], rubble: [], water: [] };
  let si = 0, ri = 0, spawn = null, exit = null;
  const rewardsOrder = rng.shuffle(REWARDS);
  for (const m of marks) {
    const cx = m.x * T + 4, cy = m.y * T + 4, floor = (m.y + 1) * T;
    switch (m.c) {
      case 'o': rings.push({ x: cx, y: cy, r: 5, hangFrom: ceil(m.x, m.y) }); break;
      case 'c': crates.push({ x: cx, y: floor - 8 }); break;
      case 'u': { const top = ceil(m.x, m.y); cages.push({ x: cx, top, len: Math.max(12, cy - top - 9) }); break; }
      case 'S': shrines.push({ id: `S${si++}`, x: cx, y: floor, lit: m.room.type === 'start' }); break;
      case 'P': spawn = { x: cx, y: floor - 10 }; break;
      case 'X': exit = { x: cx, y: floor }; break;
      case '$': {
        const kind = m.room.type === 'elite' ? 'heart' : rewardsOrder[ri++ % rewardsOrder.length];
        relics.push({ id: `R${ri}-${m.x}`, kind, x: cx, y: floor - 18, from: m.room.type === 'elite' ? m.room.encounter : null });
        break;
      }
      case '?': { const lines = LORE[B.id] || LORE.yard; lore.push({ x: cx, y: floor, room: m.room.t.id, kind: lore.length % 2 ? 'tablet' : 'remains', text: lines[(lore.length + depth + hashSeed(runSeed)) % lines.length] }); break; }
      case 'L': { const top = ceil(m.x, m.y); decor.lanterns.push({ x: cx, top, len: Math.max(6, cy - top) }); break; }
      case 'b': decor.banners.push({ x: cx, y: ceil(m.x, m.y), h: 26 + (m.x % 3) * 4 }); break;
      case 'h': {
        // a chain from what is above; if a plank or cage hangs below within reach, it reaches down to it
        const top = ceil(m.x, m.y);
        let yy = m.y + 1; while (yy < m.y + 16 && yy < H && !SOLID.has(g[yy][m.x])) yy++;
        const len = yy < m.y + 16 && yy < H ? yy * T - top : 14 + (m.x % 4) * 6;
        decor.hangingChains.push({ x: cx, top, len });
        break;
      }
      case 'w': decor.windows.push({ x: cx - 1, y: cy - 4 }); break;
      case 'T': decor.statues.push({ x: cx, y: floor }); break;
      case 'n': decor.candles.push({ x: cx, y: floor }); break;
      case 'p': decor.pipes.push({ x: cx, y: cy }); break;
      case 'r': decor.rubble.push({ x: cx, y: floor }); break;
      case '~': decor.water.push({ x: m.x * T, y: floor - 3, w: T }); break;
      default: break;
    }
  }
  const spikes = rects(g, W, H, (c) => c === '^').map((r) => ({ x: r.x * T + 1, y: (r.y + r.h) * T - 9, w: r.w * T - 2, h: 9 }));
  const { enc, gates } = buildEncounters(placed, B, depth, rng, G);
  // elite rewards appear once the elite falls
  for (const r of relics) if (r.from) { const e = enc.find((q) => q.id === r.from); if (!e) r.from = null; }
  const hints = depth === 0 ? HINTS(placed) : [];
  // a join's portcullis: open as you come through, it drops once you are past it
  for (const p of placed) {
    if (p.type !== 'start' || !p.t.backGate) continue;
    const [bx, by, bw, bh] = p.t.backGate;
    gates.push({ id: 'join-back', x: (p.gx + bx) * T, y: (p.gy + by) * T, w: bw * T, h: bh * T, closed: false, slam: p.t.swap });
  }
  return {
    id: `run:${runSeed}:${depth}`, name: B.name, mode: 'keep', biome: B.id, depth, seed: runSeed,
    w: W * T, h: H * T, solids, gates, breakables, rings, spikes, crates, cages, doors: {},
    shrines, relics, spawn, exit, encounters: enc, hints, decor, lore,
    rooms: placed.map((p) => (p.t.piece
      ? { id: p.t.id, type: p.type, x: p.gx * T, y: p.gy * T, w: p.W * T, h: p.H * T }
      : { id: p.t.id, type: p.type, x: (p.gx + 1) * T, y: (p.gy + 1) * T, w: (p.W - 2) * T, h: (p.H - 2) * T })),
    voidY: B.chasm ? (H - 3) * T : null,
    // architecture in front of the playfield (silhouettes the hero passes behind)
    fgShapes: placed.flatMap((p) => (p.t.fg || []).map(([x0, y0, x1, y1, kind]) => ({ x: (p.gx + x0) * T, y: (p.gy + y0) * T, w: (x1 - x0 + 1) * T, h: (y1 - y0 + 1) * T, kind }))),
    // pillars, drawn from the pillar sprites over their cells (world px; 'solid' or 'back')
    pillars: placed.flatMap((p) => (p.t.pillars || []).map(([x0, y0, x1, y1, kind]) => ({ x: (p.gx + x0) * T, y: (p.gy + y0) * T, w: (x1 - x0 + 1) * T, h: (y1 - y0 + 1) * T, kind }))),
    grid: { W, H, rows: g.map((r) => r.join('')) },
  };
}

// first-biome hints, placed by the rooms they teach in
function HINTS(placed) {
  const r = (p) => ({ x: (p.gx + 1) * TILE, y: (p.gy + 1) * TILE, w: (p.W - 2) * TILE, h: (p.H - 2) * TILE });
  const start = placed[0], firstFight = placed.find((p) => p.type === 'combat');
  const out = [{ id: 'move', zone: r(start), kbm: 'A D move   W jump   S fall faster', pad: 'stick move   A jump' }];
  if (firstFight) {
    out.push({ id: 'chain', zone: r(firstFight), kbm: 'left click throw the chain   hold to stay hooked', pad: 'RT throw the chain   hold to stay hooked' });
  }
  out.push({ id: 'yank', event: 'hookEnemy', kbm: 'the blade only stuns: swing or yank them into stone', pad: 'the blade only stuns: swing or yank them into stone' });
  return out;
}
