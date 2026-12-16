// Geology: every run has its own cross-section of the earth, defined once in world
// space so it runs on unbroken through every level of the run, and different
// for every seed.
//
// The model, top to bottom:
//  - a soil profile that follows the actual ground surface (topsoil, then a
//    weathered transition into the rock beneath);
//  - a stratigraphic column chosen per seed: layers of different rock, each with
//    its own thickness that swells and pinches out sideways (lenses), its own
//    bedding, laminae and joint spacing; which rocks occur depends on depth
//    (soft clays and tills near the top, sandstones, shales, limestones and coal
//    below, granite and basalt deepest);
//  - the column is folded (two scales of folding), tilted, domain-warped so no
//    boundary is a clean curve, and broken by steep faults that offset every
//    layer they cross;
//  - things that belong to particular rocks: boulders in tills and conglomerates,
//    fossils in shales and limestones, solution cavities in limestone, mineral
//    veins along faults and in a fracture network, crystals and ore deep down.
//
// Rendering never shows raw noise: each pixel takes the biome's own painted ground
// texture and recolours it through the layer's hand-picked colour ramp (so the
// painted grain and stones stay, in the colours of that rock), and the small
// things (fossils, crystals, ore) are hand-drawn pixel sprites.
// Coordinates: fine pixels (two per game pixel), world space.

function h2(x, y, s = 0) { let n = (x * 374761393 + y * 668265263 + s * 982451653) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
function vn(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s, oct = 3) { let t = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { t += vn(x * f, y * f, s + i * 17) * a; n += a; a *= 0.5; f *= 2.03; } return t / n; }
function vn1(x, s) { const xi = Math.floor(x), xf = x - xi, u = xf * xf * (3 - 2 * xf); return h2(xi, 0, s) + (h2(xi + 1, 0, s) - h2(xi, 0, s)) * u; }

// colour ramps, dark to light, in the game's dusk palette: shadows cooler and
// bluer, lights warmer
const hx = (...a) => a.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
export const LITH = {
  clay:         { tex: [2, 1, 3], ramp: hx('#281c22', '#36252a', '#463030', '#563c38', '#664840'), thick: [14, 34], lam: 0, joint: 0, boulder: 0.02 },
  till:         { tex: [1, 0, 4], ramp: hx('#241e26', '#33292f', '#433638', '#544642', '#66564e'), thick: [18, 44], lam: 0, joint: 0, boulder: 0.55, bsize: [4, 9] },
  sand:         { tex: [2, 1, 3], ramp: hx('#2a2228', '#3a2f32', '#4c3e3c', '#5e4e48', '#706054'), thick: [10, 24], lam: 4, joint: 0, boulder: 0 },
  sandstone:    { tex: [2, 1, 4], ramp: hx('#2a2128', '#3a2d32', '#4d3c3e', '#604c4a', '#745c56'), thick: [24, 64], lam: 7, joint: 34, boulder: 0, vein: 'quartz' },
  shale:        { tex: [3, 1, 3], ramp: hx('#1c1a24', '#26232f', '#322e3a', '#3e3946', '#4c4654'), thick: [12, 36], lam: 3, joint: 0, boulder: 0, fossil: 0.5 },
  limestone:    { tex: [2, 1, 3], ramp: hx('#28252f', '#36323e', '#46414e', '#57515f', '#686170'), thick: [30, 84], lam: 0, joint: 28, boulder: 0, cave: 1, fossil: 0.35, vein: 'calcite' },
  conglomerate: { tex: [1, 0, 4], ramp: hx('#262028', '#372e34', '#4a3e40', '#5c4e4c', '#706058'), thick: [18, 40], lam: 0, joint: 0, boulder: 0.4, bsize: [3, 6] },
  coal:         { tex: [3, 0, 3], ramp: hx('#0e0c12', '#16131a', '#1e1a22', '#28232c', '#38323c'), thick: [4, 10], lam: 2, joint: 0, boulder: 0 },
  ironstone:    { tex: [2, 1, 4], ramp: hx('#2a1618', '#3a1f1f', '#4c2a26', '#5e362e', '#704238'), thick: [4, 12], lam: 0, joint: 12, boulder: 0 },
  granite:      { tex: [1, 1, 3], ramp: hx('#242026', '#322c33', '#433b42', '#554b52', '#685c62'), thick: [70, 180], lam: 0, joint: 56, boulder: 0, speck: 0.05, vein: 'quartz', crystal: 0.5 },
  basalt:       { tex: [1, 0, 3], ramp: hx('#121420', '#1a1d2a', '#242836', '#2e3342', '#3c4252'), thick: [40, 110], lam: 0, joint: 12, column: true, boulder: 0, vein: 'copper', crystal: 0.3 },
};
const VEIN = { quartz: hx('#6e6878', '#a29aaa'), calcite: hx('#76707e', '#aaa2ae'), copper: hx('#2e6a66', '#5aa294'), iron: hx('#6a3424', '#a05a36'), gold: hx('#9a7a30', '#e0c060') };

// which rocks occur at which depth (fine px below the reference ground level)
function lithFor(depth, r) {
  const pickW = (opts) => { let t = 0; for (const [, w] of opts) t += w; let x = r() * t; for (const [id, w] of opts) { x -= w; if (x <= 0) return id; } return opts[0][0]; };
  // (the levels span about 300 px below the Yard's ground and 2000 above it, inside
  // the castle's hill, so the column changes within that range: soft deposits at
  // ground level, coal measures and sandstones above and below, a thick limestone
  // series higher in the hill, and old lava flows and granite at its crown)
  if (depth < -1900) return pickW([['basalt', 3], ['granite', 2], ['limestone', 1], ['ironstone', 0.6]]);
  if (depth < -800) return pickW([['limestone', 5], ['shale', 1.5], ['conglomerate', 1], ['sandstone', 1], ['ironstone', 0.5]]);
  if (depth < -60) return pickW([['sandstone', 4], ['shale', 3], ['coal', 1], ['conglomerate', 1.5], ['ironstone', 0.6], ['limestone', 1]]);
  if (depth < 140) return pickW([['clay', 3], ['till', 3], ['sand', 2], ['conglomerate', 1]]);
  if (depth < 420) return pickW([['sandstone', 3], ['shale', 3], ['limestone', 2], ['coal', 0.8], ['ironstone', 0.6]]);
  return pickW([['granite', 4], ['basalt', 3], ['limestone', 1]]);
}

// hand-drawn pixel sprites (palette letters: d dark, m mid, l light, h highlight)
const SPRITES = {
  ammonite: ['.mmm.', 'mlhlm', 'mldlm', 'mllmd', '.mmd.'],
  shell:    ['..m..', '.mlm.', 'mlhlm', 'dmmmd'],
  bone:     ['l....l', 'hmmmmh', 'l....l'],
  crystal:  ['..h..', '.hl.h', '.ll.l', 'hlmlm', 'dmmdd'],
  geode:    ['.dmmd.', 'dlhhld', 'mh..hm', 'mh..hm', 'dlhhld', '.dmmd.'],
  nodule:   ['.ml.', 'mhlm', 'dmmd'],
};

const CACHE = new Map();
export function geologyFor(seed) {
  if (CACHE.has(seed)) return CACHE.get(seed);
  let st = 0; for (const ch of String(seed) + ':geo') st = Math.imul(st ^ ch.charCodeAt(0), 2654435761) >>> 0;
  const r = () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const S = Math.floor(r() * 1e6);
  const G = {
    seed: S,
    ref: 640,                                                          // reference ground level (fine px, world)
    // two scales of folding, a regional tilt, and the warp that breaks every boundary up
    fold: { a1: 8 + r() * 46, l1: 700 + r() * 1400, p1: r() * 6.3, a2: 2 + r() * 12, l2: 140 + r() * 260, p2: r() * 6.3 },
    dip: (r() - 0.5) * 0.14,
    warp: { a: 5 + r() * 12, s: 70 + r() * 90, b: 1.5 + r() * 3 },
    soil: 22 + r() * 18,                                               // topsoil depth under the surface
    faults: [],
    layers: [],
    caveP: 0.35 + r() * 0.5,
    veinP: 0.4 + r() * 0.6,
    tint: (r() - 0.5) * 0.5,                                           // this world's slight colour cast
  };
  // steep faults across the world, each offsetting everything on its far side
  for (let x = -8000 + r() * 1500; x < 40000; x += 900 + r() * 2600) G.faults.push({ x, slope: (r() < 0.5 ? -1 : 1) * (0.12 + r() * 0.35), throw: (r() < 0.5 ? -1 : 1) * (6 + r() * 36), vein: r() < 0.55 });
  // the column, from high above the ground to far below
  let d = -4200, prev = '';
  while (d < 3200) {
    let id = lithFor(d, r); if (id === prev) id = lithFor(d, r);
    const L = LITH[id], t = (L.thick[0] + r() * (L.thick[1] - L.thick[0])) * (d < -60 ? 1.6 : 1);
    G.layers.push({ id, top: d, t, lens: r() < 0.22, sw: 0.25 + r() * 0.45, ph: r() * 100, jo: r() * 100, ramp: tintRamp(L.ramp, G.tint, r) });
    d += t; prev = id;
  }
  CACHE.set(seed, G);
  return G;
}
function tintRamp(ramp, tint, r) {
  // a slight per-world (and per-layer) shift: warmer or cooler, never a new palette
  const k = tint + (r() - 0.5) * 0.25;
  return ramp.map(([R, Gc, B]) => [Math.max(0, Math.min(255, R * (1 + k * 0.12))), Gc, Math.max(0, Math.min(255, B * (1 - k * 0.12)))]);
}

// one level's view of the run's geology: column tables precomputed for its span
export function geologyView(G, originX, originY, CW, CH) {
  const ox = originX * 2, oy = originY * 2;
  // per fine column: the fold/tilt offset
  const fold = new Float32Array(CW);
  for (let X = 0; X < CW; X++) {
    const gx = X + ox;
    // folds from smooth 1D noise (not sines: no period the eye can find), the small
    // folds fading in and out along the section
    const big = (vn1(gx / G.fold.l1 + G.fold.p1, G.seed + 61) - 0.5) * 2 + (vn1(gx / (G.fold.l1 * 0.37) + G.fold.p1, G.seed + 62) - 0.5) * 0.6;
    const small = (vn1(gx / G.fold.l2 + G.fold.p2, G.seed + 63) - 0.5) * 2 * vn1(gx / (G.fold.l2 * 6) + 3, G.seed + 64);
    fold[X] = G.fold.a1 * big + G.fold.a2 * 1.6 * small + G.dip * gx;
  }
  // the warp on a coarse grid (every 4 px), bilinear between
  // (rows of the grid are filled the first time they are needed, so the cost is
  // spread over the build instead of landing in one step)
  // (the grid is aligned to world space, so two levels that see the same place get
  // exactly the same values there)
  const WS = 4, i0 = Math.floor(ox / WS), j0 = Math.floor(oy / WS);
  const ww = Math.ceil(CW / WS) + 3, wh = Math.ceil(CH / WS) + 3, warp = new Float32Array(ww * wh), wrow = new Uint8Array(wh);
  const fillRow = (j) => {
    wrow[j] = 1;
    for (let i = 0; i < ww; i++) {
      const gx = (i + i0) * WS, gy = (j + j0) * WS;
      warp[j * ww + i] = (fbm(gx / G.warp.s, gy / (G.warp.s * 0.6), G.seed + 3) - 0.5) * 2 * G.warp.a + (vn(gx / 18, gy / 12, G.seed + 9) - 0.5) * 2 * G.warp.b;
    }
  };
  const warpAt = (X, Y) => {
    const fx = (X + ox) / WS - i0, fy = (Y + oy) / WS - j0, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * ww + i;
    if (!wrow[j]) fillRow(j);
    if (!wrow[j + 1]) fillRow(j + 1);
    return (warp[k] * (1 - u) + warp[k + 1] * u) * (1 - v) + (warp[k + ww] * (1 - u) + warp[k + ww + 1] * u) * v;
  };
  // faults: those far to the left only add their throw (prefix sums); near ones are tested
  const F = G.faults, pre = new Float32Array(F.length + 1);
  for (let k = 0; k < F.length; k++) pre[k + 1] = pre[k] + F[k].throw;
  const firstNear = (gx, m) => { let lo = 0, hi = F.length; while (lo < hi) { const md = (lo + hi) >> 1; if (F[md].x < gx - m) lo = md + 1; else hi = md; } return lo; };
  const throwAt = (gx, gy) => {
    const m = 0.45 * Math.abs(gy - G.ref) + 4;
    let k = firstNear(gx, m), t = pre[k];
    for (; k < F.length && F[k].x <= gx + m; k++) if (gx > F[k].x + F[k].slope * (gy - G.ref)) t += F[k].throw;
    return t;
  };
  const faultNear = (gx, gy) => {
    const m = 0.45 * Math.abs(gy - G.ref) + 4;
    for (let k = firstNear(gx, m); k < F.length && F[k].x <= gx + m; k++) { const dx = gx - (F[k].x + F[k].slope * (gy - G.ref)); if (dx > -3 && dx < 3) return { f: F[k], dx }; }
    return null;
  };
  // the layers this level can reach, and their boundaries per column: each
  // boundary undulates (layers swell and thin), lenses pinch right out
  let dmin = Infinity, dmax = -Infinity;
  for (let X = 0; X < CW; X += 16) { dmin = Math.min(dmin, oy - G.ref - fold[X]); dmax = Math.max(dmax, oy + CH - G.ref - fold[X]); }
  let tmin = 0, tmax = 0; for (const f of F) { tmin = Math.min(tmin, f.throw); tmax = Math.max(tmax, f.throw); }
  dmin -= 60 + Math.abs(pre[F.length]) + 200; dmax += 60 + Math.abs(pre[F.length]) + 200;
  const all = G.layers;
  let k0 = 0; while (k0 < all.length - 1 && all[k0 + 1].top < dmin) k0++;
  let k1 = k0; while (k1 < all.length - 1 && all[k1].top < dmax) k1++;
  const Ls = all.slice(k0, k1 + 1), nL = Ls.length;
  const B = new Float32Array(CW * nL), bcol = new Uint8Array(CW);   // B[X*nL + k] = top of layer k at column X
  const fillCol = (X) => {
    bcol[X] = 1;
    const gx = X + ox;
    for (let k = 0; k < nL; k++) {
      const L = Ls[k], up = k > 0 ? Ls[k - 1] : null;
      const amp = up ? Math.min(up.t, L.t) * L.sw * 0.45 : 0;
      B[X * nL + k] = L.top + (vn1(gx / 520 + L.ph, G.seed + 31) - 0.5) * 2 * amp;
    }
    // lenses: the layer's two boundaries close towards its middle
    for (let k = 1; k < nL - 1; k++) {
      const L = Ls[k];
      if (!L.lens) continue;
      const f = Math.max(0, Math.min(1.3, 0.25 + 1.6 * (vn1(gx / 300 + L.ph * 3, G.seed + 37) - 0.3)));
      const a = B[X * nL + k], b = B[X * nL + k + 1], c = (a + b) / 2, h = (b - a) / 2 * f;
      B[X * nL + k] = c - h; B[X * nL + k + 1] = c + h;
    }
    for (let k = 1; k < nL; k++) if (B[X * nL + k] < B[X * nL + k - 1]) B[X * nL + k] = B[X * nL + k - 1];
  };
  const sample = (X, Y) => {
    const Xc = X < 0 ? 0 : X >= CW ? CW - 1 : X;
    const gx = X + ox, gy = Y + oy;
    const d = gy - G.ref - fold[Xc] + warpAt(Xc, Y < 0 ? 0 : Y >= CH ? CH - 1 : Y) - throwAt(gx, gy);
    if (!bcol[Xc]) fillCol(Xc);
    let lo = 0, hi = nL - 1, base = Xc * nL;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (B[base + m] <= d) lo = m; else hi = m - 1; }
    return { d, li: lo, into: d - B[base + lo], L: Ls[lo], gx, gy };
  };
  return { G, sample, faultNear, ox, oy };
}

// colour of one rock pixel: the painted texture's light and dark through the layer's
// ramp, its bedding, laminae, joints, speckle, and the veins and faults crossing it
export function rockPixel(view, s, texL) {
  const { L } = s, def = LITH[L.id], ramp = L.ramp, G = view.G;
  // a fault: its crack, mineral along it, crushed rock either side
  const fn = view.faultNear(s.gx, s.gy);
  if (fn) {
    const ad = Math.abs(fn.dx);
    if (ad < 0.8) return [ramp[0][0] * 0.6, ramp[0][1] * 0.6, ramp[0][2] * 0.6];
    if (fn.f.vein && ad < 2.2 && vn(s.gx / 5, s.gy / 7, G.seed + 141) > 0.42) return VEIN.calcite[h2(s.gx, s.gy, G.seed + 142) < 0.3 ? 1 : 0];
  }
  const [, lo, hi] = def.tex;
  let idx = lo + Math.min(hi - lo, Math.floor(texL * (hi - lo + 1)));
  if (fn && Math.abs(fn.dx) < 2.8 && h2(s.gx, s.gy, G.seed + 143) < 0.3) idx = Math.max(0, idx - 1);
  // bedding plane at the layer's top: a dark seam, then a lit lip
  if (s.into < 1.2) idx = Math.max(0, idx - 2);
  else if (s.into < 2.4) idx = Math.min(4, idx + 1);
  // laminae: fine broken lines through the layer
  if (def.lam && (s.into % def.lam) < 1 && vn(s.gx / 14, s.d / 4, G.seed + 41) > 0.55) idx = Math.max(0, idx - 1);
  // joints: cracks across the bedding, irregularly spaced (each joint's place jittered
  // within its slot), leaning a little, broken into lengths, never a grid
  if (def.joint) {
    const lean = (vn1(s.gx / 400 + L.ph, G.seed + 44) - 0.5) * 0.5;
    const jx = s.gx + L.jo + s.into * lean, slot = Math.floor(jx / def.joint);
    const pos = (0.15 + h2(slot, L.ph * 13 | 0, G.seed + 45) * 0.7) * def.joint, m = jx - slot * def.joint - pos;
    const present = h2(slot, 7, G.seed + 46) < (def.column ? 0.95 : 0.42);
    const on = present && vn(s.gx / 5, s.gy / 9, G.seed + 43) > (def.column ? 0.2 : 0.4);
    if (on && m >= 0 && m < 1) idx = Math.max(0, idx - 2);
    else if (on && m >= 1 && m < 2 && def.column) idx = Math.min(4, idx + 1);
    if (def.column && m > 2 && ((s.into + slot * 5) % 9) < 1) idx = Math.max(0, idx - 1);     // cross joints in the columns
  }
  // granite's speckle of dark and pale crystals
  if (def.speck && h2(s.gx, s.gy, G.seed + 47) < def.speck) idx = h2(s.gx, s.gy, G.seed + 48) < 0.5 ? 0 : 4;
  // the fracture network through the hard rocks, filled with mineral
  if (def.vein && s.into > 3) {
    const n = fbm(s.gx / 46, (s.gy + s.gx * 0.35) / 22, G.seed + 151, 2);
    if (Math.abs(n - 0.5) < 0.006 * G.veinP && vn(s.gx / 30, s.gy / 30, G.seed + 152) > 0.6) return VEIN[def.vein][h2(s.gx, s.gy, G.seed + 153) < 0.35 ? 1 : 0];
  }
  return ramp[idx];
}

// world-space objects near one level: boulders, fossils, crystals, cavities, veins
export function* placeFormations(view, ctx) {
  const { G, sample } = view;
  const { CW, CH, isRock, get, set, shade, yieldEvery } = ctx;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // a jittered world grid so placements continue across levels unchanged
  const grid = function* (cell, salt, fn) {
    const gx0 = Math.floor(view.ox / cell) - 1, gy0 = Math.floor(view.oy / cell) - 1;
    const gx1 = Math.floor((view.ox + CW) / cell) + 1, gy1 = Math.floor((view.oy + CH) / cell) + 1;
    let n = 0;
    for (let j = gy0; j <= gy1; j++) for (let i = gx0; i <= gx1; i++) {
      const X = Math.floor(i * cell + h2(i, j, G.seed + salt) * cell - view.ox), Y = Math.floor(j * cell + h2(j, i, G.seed + salt + 1) * cell - view.oy);
      if (X < 4 || Y < 4 || X >= CW - 4 || Y >= CH - 4) continue;
      fn(X, Y, i, j);
      if (++n % yieldEvery === 0) yield;
    }
  };
  const inside = (X, Y, rx, ry, pad = 3) => {
    for (const [dx, dy] of [[-rx - pad, 0], [rx + pad, 0], [0, -ry - pad], [0, ry + pad], [-rx, -ry], [rx, -ry], [-rx, ry], [rx, ry]]) if (!isRock(X + dx, Y + dy)) return false;
    return true;
  };

  // 1. cavities in limestone: lenses dissolved along the bedding, a dark hollow with
  // its roof dripping stalactites and a lit floor of fallen grit
  yield;
  yield* grid(90, 101, (X, Y) => {
    const s = sample(X, Y);
    if (!LITH[s.L.id].cave || h2(X + view.ox, Y + view.oy, G.seed + 102) > G.caveP * 0.5) return;
    const rx = 10 + Math.floor(h2(X, Y, G.seed + 103) * 22), ry = 4 + Math.floor(h2(Y, X, G.seed + 104) * 7);
    if (!inside(X, Y, rx + 4, ry + 4, 6)) return;
    const ramp = s.L.ramp, holeAt = (x, y) => {
      const q = ((x - X) / rx) ** 2 + ((y - Y) / ry) ** 2 + (vn((x + view.ox) / 5, (y + view.oy) / 4, G.seed + 105) - 0.5) * 0.5;
      return q < 1 && isRock(x, y);
    };
    for (let y = Y - ry - 2; y <= Y + ry + 2; y++) for (let x = X - rx - 2; x <= X + rx + 2; x++) {
      if (!holeAt(x, y)) continue;
      const up = holeAt(x, y - 1), dn = holeAt(x, y + 1), dep = (y - (Y - ry)) / (2 * ry);
      let c = mix(shade(ramp[0], 0.55), [12, 12, 22], 0.35 + 0.25 * (1 - dep));
      if (!dn) c = ramp[2];                                   // the lit floor
      else if (!holeAt(x, y + 2)) c = mix(c, ramp[1], 0.6);
      if (!up) c = shade(ramp[0], 0.7);                      // the roof's shadowed edge
      set(x, y, c);
      // stalactites from the roof, stalagmites from the floor
      if (!up && h2(x + view.ox, y, G.seed + 106) < 0.28) {
        const n = 2 + Math.floor(h2(x, y + view.oy, G.seed + 107) * 5);
        for (let k = 1; k <= n && holeAt(x, y + k); k++) set(x, y + k, k === n ? ramp[3] : ramp[2]);
      }
      if (!dn && h2(x + view.ox, y, G.seed + 108) < 0.18) {
        const n = 1 + Math.floor(h2(x, y + view.oy, G.seed + 109) * 3);
        for (let k = 1; k <= n && holeAt(x, y - k); k++) set(x, y - k, ramp[k === n ? 3 : 2]);
      }
    }
  });

  // 2. boulders in tills and conglomerates: faceted stones, each face lit by its own
  // angle to the light, darker rimmed, harder rock than the matrix around them
  yield;
  yield* grid(26, 111, (X, Y) => {
    const s = sample(X, Y), def = LITH[s.L.id];
    // boulders come in clusters and gaps (a patchy deposit), not an even sprinkle
    const patch = vn((X + view.ox) / 70, (Y + view.oy) / 40, G.seed + 119);
    if (!def.boulder || patch < 0.42 || h2(X + view.ox, Y + view.oy, G.seed + 112) > def.boulder * (patch - 0.2) * 2.2) return;
    const [b0, b1] = def.bsize || [4, 8];
    const rx = b0 + Math.floor(h2(X, Y, G.seed + 113) ** 2 * (b1 - b0 + 4)), ry = Math.max(3, Math.round(rx * (0.6 + h2(Y, X, G.seed + 114) * 0.35)));
    if (!inside(X, Y, rx, ry)) return;
    // harder rock than the matrix, but of the same world: mixed toward the layer's own colours
    const host = h2(X, Y, G.seed + 115) < 0.5 ? LITH.granite.ramp : LITH.sandstone.ramp;
    const ramp = host.map((c, i) => shade(mix(c, s.L.ramp[Math.min(4, i)], 0.6), 0.88));
    // facets: a handful of points, each pixel belongs to the nearest; a facet's
    // brightness comes from where its point sits (upper-left faces catch the light)
    const P = []; for (let k = 0; k < 5; k++) P.push([(h2(k, X, G.seed + 116) - 0.5) * rx * 1.6, (h2(k, Y, G.seed + 117) - 0.5) * ry * 1.6]);
    for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
      const q = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
      if (q > 1 + (vn((X + dx + view.ox) / 3, (Y + dy) / 3, G.seed + 118) - 0.5) * 0.3) continue;
      let best = 0, bd = 1e9; for (let k = 0; k < P.length; k++) { const e = (dx - P[k][0]) ** 2 + (dy - P[k][1]) ** 2; if (e < bd) { bd = e; best = k; } }
      const lit = -(P[best][0] / rx) - (P[best][1] / ry);
      let idx = lit > 0.6 ? 3 : lit > 0 ? 3 : lit > -0.6 ? 2 : 1;
      if (q > 0.8) idx = Math.max(0, idx - 2);
      set(X + dx, Y + dy, ramp[idx]);
    }
  });

  // 3. fossils in shale and limestone, lying along the bedding
  yield;
  yield* grid(44, 121, (X, Y) => {
    const s = sample(X, Y), def = LITH[s.L.id];
    if (!def.fossil || h2(X + view.ox, Y + view.oy, G.seed + 122) > def.fossil * 0.45) return;
    const names = ['ammonite', 'shell', 'shell', 'bone'];
    const spr = SPRITES[names[Math.floor(h2(X, Y, G.seed + 123) * names.length)]];
    if (!inside(X, Y, spr[0].length, spr.length, 2)) return;
    const pal = { d: s.L.ramp[1], m: s.L.ramp[3], l: mix(s.L.ramp[4], [220, 210, 200], 0.25), h: mix(s.L.ramp[4], [240, 232, 220], 0.45) };
    drawSprite(spr, X, Y, pal, set, h2(X, 1, G.seed + 124) < 0.5);
  });

  // 4. crystals, geodes and ore nodules deep down, in the hard rocks
  yield;
  yield* grid(60, 131, (X, Y) => {
    const s = sample(X, Y), def = LITH[s.L.id];
    if (!def.crystal || h2(X + view.ox, Y + view.oy, G.seed + 132) > def.crystal * 0.5) return;
    const roll = h2(X, Y, G.seed + 133);
    const spr = SPRITES[roll < 0.45 ? 'crystal' : roll < 0.7 ? 'geode' : 'nodule'];
    if (!inside(X, Y, spr[0].length, spr.length, 2)) return;
    const v = VEIN[def.vein === 'copper' ? 'copper' : h2(Y, X, G.seed + 134) < 0.2 ? 'gold' : 'quartz'];
    const pal = { d: s.L.ramp[0], m: v[0], l: mix(v[0], v[1], 0.5), h: v[1] };
    drawSprite(spr, X, Y, pal, set, false);
  });

}

function drawSprite(spr, X, Y, pal, set, flip) {
  const w = spr[0].length, h = spr.length;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const ch = spr[j][flip ? w - 1 - i : i];
    if (ch === '.') continue;
    set(X - (w >> 1) + i, Y - (h >> 1) + j, pal[ch]);
  }
}
