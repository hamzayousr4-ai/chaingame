// A real chain: heavy, elongated iron links that pass through each other,
// drawn at the hero's full 2x detail.
//
// What makes it read as a chain (and not beads):
//   - links are long racetrack ovals (about 2:1) with a slot-shaped hole
//   - they alternate face-on (you see the hole) and edge-on (a thick bar)
//   - the pitch is shorter than a link, so each edge-on link's ends sit inside
//     its neighbours' holes: they visibly interlock
//   - edge-on links are drawn first, face-on links over them, so a face-on
//     link's rim crosses the bar and the bar shows through its hole
// Moonlight from the upper left, a dark outline so it reads on stone and sky,
// and a hot white variant for the recoil flash. 32 angles, cached.

const N = 32, S = 26;
export const LINK_PITCH = 6.4;     // world px between link centres (a link is about 9.4)
const COL = { out: '#0c080f', hole: '#1c1622', dark: '#332d3b', mid: '#5c5566', lit: '#857e90', hi: '#bdb5c8' };
const HOT = { out: '#2a2028', hole: '#6a5a6a', dark: '#b8aab8', mid: '#e8dcea', lit: '#ffffff', hi: '#ffffff' };
const cache = new Map();

function build(type, idx, hot) {
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d');
  const C = hot ? HOT : COL;
  const th = (idx / N) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
  const lx = -0.55, ly = -0.83;                 // light from the upper left
  const A = 9.4, B = type === 0 ? 5.2 : 2.4;    // outer half-length / half-width, canvas px
  const T = 2.5;                                // wire thickness
  const cell = new Array(S * S).fill(0), shade = new Array(S * S).fill(null);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = x + 0.5 - S / 2, py = y + 0.5 - S / 2;
    const u = px * cs + py * sn, v = -px * sn + py * cs;   // u along the rope, v across
    // a racetrack shape: straight sides, round ends, like a forged link
    const du = Math.max(0, Math.abs(u) - (A - B));
    const r = Math.hypot(du, v);
    const nl = Math.hypot(du * Math.sign(u), v) || 1;
    let nx = du * Math.sign(u) / nl, ny = v / nl, inside;
    if (type === 0) {
      if (r < B - T) { cell[y * S + x] = 2; continue; }      // the hole
      inside = r <= B;
      if (r < B - T / 2) { nx = -nx; ny = -ny; }            // inner half of the wire faces inward
    } else inside = r <= B;
    if (!inside) continue;
    const wx = nx * cs - ny * sn, wy = nx * sn + ny * cs;
    const d = -(wx * lx + wy * ly);
    cell[y * S + x] = 1;
    shade[y * S + x] = d > 0.72 ? C.hi : d > 0.25 ? C.lit : d > -0.35 ? C.mid : C.dark;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = cell[y * S + x];
    if (v === 1) continue;
    let edge = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy;
      if (X >= 0 && Y >= 0 && X < S && Y < S && cell[Y * S + X] === 1) edge = true;
    }
    // dark outline outside; the hole only gets a thin rim, so whatever is behind shows through
    if (edge && v === 0) { g.fillStyle = C.out; g.fillRect(x, y, 1, 1); }
  }
  for (let i = 0; i < S * S; i++) if (shade[i]) { g.fillStyle = shade[i]; g.fillRect(i % S, Math.floor(i / S), 1, 1); }
  return c;
}

// type 0 = face-on link, 1 = edge-on link; angle in radians
export function linkSprite(type, angle, hot = false) {
  let idx = Math.round((angle / (Math.PI * 2)) * N) % N;
  if (idx < 0) idx += N;
  idx %= N / 2;   // symmetric under a half turn
  const key = type * 1000 + idx * 2 + (hot ? 1 : 0);
  let c = cache.get(key);
  if (!c) { c = build(type, idx, hot); cache.set(key, c); }
  return c;
}
export const LINK_SPRITE_SIZE = S;
