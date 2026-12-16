// Living grass on the Yard's ground.
//  - built once per level from the surface (with its ramps): a darker, cooler,
//    lower-contrast layer of tufts behind the main grass edge, varied and flipped
//    grass cap pieces so no seam repeats, and the small things along a path:
//    pebbles, clover, worn dirt where feet have passed;
//  - and loose blades and flowers in front of the playfield, drawn after the
//    characters so their feet stand in the grass, swaying in a stepped wind with
//    their roots pinned, and bending away from anyone walking through them.
// Fine pixels throughout (two per game pixel).

function h2(x, y, s = 0) { let n = (x * 374761393 + y * 668265263 + s * 982451653) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

// blade colours: cool, dark roots; warmer, yellower tips (three tones)
const BLADE = [
  [[34, 50, 50], [56, 78, 54], [104, 116, 62]],
  [[38, 54, 48], [64, 86, 56], [122, 128, 70]],
  [[30, 44, 48], [50, 70, 54], [92, 108, 64]],
].map((t) => t.map(rgb));
const FLOWER = [['#e6d27a', '#fff0a8'], ['#b49ad8', '#d6c4f0'], ['#e4e0d4', '#ffffff'], ['#d88a8a', '#f2b4a8']];
const BACK = [[30, 40, 46], [38, 50, 52], [46, 60, 58]];
const DIRT = [[78, 60, 56], [92, 72, 64], [64, 50, 48]];
// the Drowned Forest: cool teal roots, pale sea-green tips, teal mud, pale flowers
const PALS = {
  forest: {
    blade: [
      [[22, 52, 56], [40, 92, 84], [96, 150, 118]],
      [[26, 58, 58], [48, 104, 90], [118, 166, 128]],
      [[20, 46, 52], [36, 84, 80], [84, 138, 112]],
    ].map((t) => t.map(rgb)),
    flower: [['#cfe8d8', '#ffffff'], ['#b4a8e0', '#d8d0f4'], ['#e8e0a8', '#fff4c8'], ['#9ed4c4', '#e0fff4']],
    back: [[22, 48, 54], [28, 58, 60], [36, 70, 68]],
    dirt: [[40, 62, 58], [48, 74, 66], [34, 52, 50]],
  },
};
export const GRASS_PALS = PALS;
let BIOME = null;
const pal = () => PALS[BIOME] || null;

// static dressing, drawn into the terrain canvas; returns the worn patches (no blades there)
export function dressGround(g, runs, surf, s0, layer, biome) {
  BIOME = biome; const P0 = pal(), BK = P0 ? P0.back : BACK, DT = P0 ? P0.dirt : DIRT;
  const worn = [];
  const F = (x, y, c, w = 1, h = 1) => { g.fillStyle = typeof c === 'string' ? c : rgb(c); g.fillRect(x, y, w, h); };
  for (const r of runs) {
    const a = r.a, b = r.b;
    if (layer === 'back') {
      // the back layer: short cool tufts standing a little above the main edge
      for (let X = a + 1; X < b - 1; X += 1 + Math.floor(h2(X, r.y, s0 + 1) * 2)) {
        const sy = Math.round(surf(X, r)), hh = 3 + Math.floor(h2(X, r.y, s0 + 2) ** 1.5 * 6);
        const lean = h2(X, r.y, s0 + 3) < 0.5 ? -1 : 1;
        for (let j = 0; j < hh; j++) F(X + (j > hh * 0.6 ? lean : 0), sy - 3 - j, BK[j < hh * 0.4 ? 0 : j < hh * 0.8 ? 1 : 2]);
      }
      continue;
    }
    // worn dirt: a bare patch every so often on longer stretches
    if (b - a > 90) {
      for (let X = a + 30 + Math.floor(h2(a, r.y, s0 + 4) * 80); X < b - 40; X += 140 + Math.floor(h2(X, r.y, s0 + 5) * 220)) {
        const w = 10 + Math.floor(h2(X, r.y, s0 + 6) * 16);
        worn.push([X, X + w]);
        for (let k = 0; k < w; k++) {
          const sy = Math.round(surf(X + k, r)), edge = Math.min(k, w - 1 - k);
          const th = edge < 2 ? 1 : 2 + (h2(X + k, r.y, s0 + 7) < 0.4 ? 1 : 0);
          for (let j = 0; j < th; j++) F(X + k, sy - 2 + j, DT[Math.floor(h2(X + k, j, s0 + 8) * 3)]);
          if (edge > 2 && h2(X + k, 1, s0 + 9) < 0.18) F(X + k, sy - 3, DT[1]);           // a lip of trodden soil
        }
      }
    }
    // pebbles and clover along the path
    for (let X = a + 6 + Math.floor(h2(a, r.y, s0 + 10) * 20); X < b - 6; X += 9 + Math.floor(h2(X, r.y, s0 + 11) * 34)) {
      if (worn.some(([p, q]) => X > p - 3 && X < q + 3)) continue;
      const sy = Math.round(surf(X, r)), roll = h2(X, r.y, s0 + 12);
      if (roll < 0.45) {                                   // a pebble, lit on top
        const w = 2 + Math.floor(h2(X, 3, s0 + 13) * 3);
        F(X, sy - 2, [74, 66, 78], w, 2); F(X, sy - 2, [104, 96, 106], w - 1, 1); F(X + w - 1, sy - 1, [52, 46, 58]);
      } else if (roll < 0.75) {                            // a clover cluster
        for (const [dx, dy, c] of [[0, -2, [52, 82, 50]], [1, -3, [70, 104, 60]], [2, -2, [52, 82, 50]], [1, -2, [40, 64, 44]], [3, -3, [62, 96, 56]]]) F(X + dx, sy + dy, c);
      }
    }
  }
  return worn;
}

// loose blades and flowers (sorted by x) for the live layer
export function plantBlades(runs, surf, worn, s0) {
  const xs = [], ys = [], hs = [], ks = [];
  for (const r of runs) for (let X = r.a + 2; X < r.b - 2; X += 2 + Math.floor(h2(X, r.y, s0 + 20) * 4)) {
    if (worn.some(([p, q]) => X >= p - 1 && X <= q + 1)) continue;
    const roll = h2(X, r.y, s0 + 21);
    let h = 4 + Math.floor(h2(X, r.y, s0 + 22) * 6), k = Math.floor(h2(X, 7, s0 + 23) * 3);
    if (roll < 0.14) h = 10 + Math.floor(h2(X, r.y, s0 + 24) * 6);                 // a tall blade (it hides a foot)
    else if (roll < 0.19) { h = 6 + Math.floor(h2(X, r.y, s0 + 25) * 5); k = 3 + Math.floor(h2(X, 9, s0 + 26) * FLOWER.length); }   // a flower
    xs.push(X); ys.push(Math.round(surf(X, r)) + 1); hs.push(h); ks.push(k);
  }
  const order = xs.map((_, i) => i).sort((p, q) => xs[p] - xs[q]);
  const pick = (arr, T) => T.from(order.map((i) => arr[i]));
  return { x: pick(xs, Int32Array), y: pick(ys, Int32Array), h: pick(hs, Uint8Array), k: pick(ks, Uint8Array), bend: new Float32Array(xs.length), tick: -1 };
}

// draw the live layer (world transform at game scale: a fine pixel is 0.5)
export function drawBlades(g, G, world, time, cam, viewW) {
  if (!G || !G.x.length) return;
  const x0 = (cam.x - 8) * 2, x1 = (cam.x + viewW + 8) * 2;
  let lo = 0, hi = G.x.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (G.x[m] < x0) lo = m + 1; else hi = m; }
  // stepped time, like the pixel animation (12 steps a second)
  const tick = Math.floor(time * 12), tq = tick / 12;
  if (tick !== G.tick) {
    const steps = Math.min(4, G.tick < 0 ? 1 : tick - G.tick);
    G.tick = tick;
    const bodies = [];
    const hb = world.hero.body;
    bodies.push(hb);
    for (const e of world.enemies) if (!e.dead && e.type !== 'flyer' && Math.abs(e.body.x - hb.x) < 260) bodies.push(e.body);
    for (let s = 0; s < steps; s++) for (let i = lo; i < G.x.length && G.x[i] < x1; i++) {
      let target = 0;
      for (const b of bodies) {
        const fx = b.x * 2, fy = (b.y + b.hh) * 2, dx = G.x[i] - fx;
        if (Math.abs(dx) > 20 || Math.abs(G.y[i] - fy) > 12) continue;
        const push = (1 - Math.abs(dx) / 20) * (4 + Math.min(5, Math.abs(b.vx || 0) / 25));
        target += (dx === 0 ? (b.vx >= 0 ? 1 : -1) : Math.sign(dx)) * push;
      }
      G.bend[i] += (Math.max(-8, Math.min(8, target)) - G.bend[i]) * (target ? 0.75 : 0.2);   // pushed over fast, springs back slowly
    }
  }
  for (let i = lo; i < G.x.length && G.x[i] < x1; i++) {
    const X = G.x[i], Y = G.y[i], h = G.h[i], k = G.k[i];
    // wind: two slow waves rolling across, the tips swaying, the roots still
    const wind = Math.sin(tq * 1.7 + X * 0.045) * 0.8 + Math.sin(tq * 0.8 + X * 0.012) * 0.7;
    const tip = wind * (h / 6) + G.bend[i];
    const pal = (G.pal ? G.pal.blade : BLADE)[k < 3 ? k : 1];
    for (let j = 1; j <= h; j++) {
      const f = j / h, off = Math.round(tip * f * f);
      g.fillStyle = f < 0.35 ? pal[0] : f < 0.75 ? pal[1] : pal[2];
      g.fillRect((X + off) / 2, (Y - j) / 2, 0.5, 0.5);
    }
    if (k >= 3) {
      const FL = G.pal ? G.pal.flower : FLOWER, fl = FL[(k - 3) % FL.length], off = Math.round(tip);
      g.fillStyle = fl[0]; g.fillRect((X + off - 1) / 2, (Y - h - 1) / 2, 1.5, 0.5); g.fillRect((X + off) / 2, (Y - h - 2) / 2, 0.5, 1.5);
      g.fillStyle = fl[1]; g.fillRect((X + off) / 2, (Y - h - 1) / 2, 0.5, 0.5);
    }
  }
}
