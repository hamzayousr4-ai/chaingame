// The chain, drawn at the WORLD's pixel size (1 world px = a 2x2 block), in the
// same dark iron as the ring chains, lanterns and gates, so it belongs to the
// scene rather than sitting on top of it. Small interlocking links:
//   face-on: a 7x5 oval with a slot hole
//   edge-on: a 7x2 bar that runs through its neighbours' holes
// Moonlight (upper left) catches one side. No outline, no white.
// A strike briefly heats the links near the head to a dull pale iron.

const N = 16, S = 11;
export const LINK_PITCH = 4.6;   // world px between link centres
const COL = { dark: '#221c28', mid: '#433c4c', lit: '#6d6577', hi: '#8d8597' };
const HOT = { dark: '#5c5260', mid: '#8a8090', lit: '#b8aeba', hi: '#d6ccd4' };
const cache = new Map();

function build(type, idx, hot) {
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d');
  const C = hot ? HOT : COL;
  const th = (idx / N) * Math.PI, cs = Math.cos(th), sn = Math.sin(th);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = x + 0.5 - S / 2, py = y + 0.5 - S / 2;
    const u = px * cs + py * sn, v = -px * sn + py * cs;   // u along the rope, v across
    let on, hole = false;
    if (type === 0) {
      on = (u * u) / (3.5 * 3.5) + (v * v) / (2.3 * 2.3) <= 1;
      hole = Math.abs(u) < 1.7 && Math.abs(v) < 0.7;
    } else on = Math.abs(u) <= 3.4 && Math.abs(v) <= 0.95;
    if (!on || hole) continue;
    const k = -px * 0.55 - py * 0.83;   // how much this pixel faces the moon
    g.fillStyle = type === 1 ? (k > 0.6 ? C.lit : C.mid) : k > 1.2 ? C.hi : k > 0.2 ? C.lit : k > -0.8 ? C.mid : C.dark;
    g.fillRect(x, y, 1, 1);
  }
  return c;
}

// type 0 = face-on link, 1 = edge-on link; angle in radians
export function linkSprite(type, angle, hot = false) {
  let a = angle % Math.PI; if (a < 0) a += Math.PI;
  const idx = Math.round((a / Math.PI) * N) % N;
  const key = type * 1000 + idx * 2 + (hot ? 1 : 0);
  let c = cache.get(key);
  if (!c) { c = build(type, idx, hot); cache.set(key, c); }
  return c;
}
export const LINK_SPRITE_SIZE = S;
