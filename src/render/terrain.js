// Per-biome terrain for generated levels, drawn pixel by pixel on the FINE grid
// (the level canvas is 2x: 16x16 pixels per 8 px cell). Collision is the grid;
// this only decides what the stone looks like, so each biome is a different
// material with its own construction, not the same bricks in another colour:
//   yard    packed earth with embedded rocks, grass caps, roots, eroded corners
//   bridge  big cut ashlar with bevels, paving slabs on top, iron railings
//   well    irregular wet cobbles, moss caps, slime and drips underneath
//   shaft   layered rock strata with fractures, gravel, stalactites, timber posts
//   rampart pale dressed limestone courses, flagstone tops, chipped undersides
//   hall    carved wall panels, polished checkered marble floors, carpet, corbels
// Rock darkens with its distance from open air, so a solid mass reads as volume.
import { ART, pixels, PILLARS } from './assets.js';
import { dressGround, plantBlades, GRASS_PALS } from './grass.js';
import { geologyFor, geologyView, rockPixel, placeFormations } from './geology.js';
const C = 16;   // fine pixels per cell
const SOLID = '#M-=x';

function hx(...c) { return c.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]); }
// cheap integer hash -> [0,1)
function h2(x, y, s = 0) { let n = (x * 374761393 + y * 668265263 + s * 982451653) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
function vnoise(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s);
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
// jittered-grid voronoi: nearest and second-nearest distance, and the id of the nearest cell
function voro(x, y, size, s) {
  const gx = Math.floor(x / size), gy = Math.floor(y / size);
  let d1 = 1e9, d2 = 1e9, id = 0, cx = 0, cy = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const px = (gx + i + 0.15 + 0.7 * h2(gx + i, gy + j, s)) * size, py = (gy + j + 0.15 + 0.7 * h2(gx + i, gy + j, s + 7)) * size;
    const d = Math.hypot(x - px, (y - py) * 1.25);
    if (d < d1) { d2 = d1; d1 = d; id = (gx + i) * 7919 + (gy + j); cx = px; cy = py; } else if (d < d2) d2 = d;
  }
  return { d1, d2, id, cx, cy };
}

// Weathering, on top of each material (Dec 16, from the user's paint-over target):
// ragged undersides and sides, chipped masonry tops, moss in the joints, ivy and
// moss curtains under every overhang and down wall faces, loose stones.
//   rag: [underside, sides, top] break-up depth in fine px; ivy: curtain colours
//   (null: none), ivyP: how thick the curtains are; moss: joint moss colour
const WEATHER = {
  forest: { rag: [6, 3, 0.12], ivy: [[30, 74, 84], [44, 100, 106], [99, 163, 156]], ivyP: 0.6, moss: [44, 102, 108] },
  yard: { rag: [6, 3, 0.12], ivy: [[38, 54, 40], [52, 72, 48], [70, 92, 58]], ivyP: 0.7, moss: [58, 74, 50] },
  bridge: { rag: [5, 3, 0.1], ivy: [[36, 56, 50], [52, 76, 64], [76, 104, 84]], ivyP: 0.68, moss: [54, 70, 62] },
  well: { rag: [6, 3, 0.12], ivy: [[30, 52, 42], [42, 70, 54], [88, 130, 104]], ivyP: 0.75, moss: [50, 80, 60] },
  shaft: { rag: [7, 3, 0.15], ivy: [[54, 40, 34], [70, 52, 42], [92, 72, 56]], ivyP: 0.35, moss: null },
  rampart: { rag: [4, 2, 0.08], ivy: [[40, 50, 44], [54, 66, 54], [72, 86, 66]], ivyP: 0.55, moss: [62, 70, 60] },
  hall: { rag: [3, 2, 0.04], ivy: null, ivyP: 0, moss: null },
};

export const MATS = {
  // the forest: deep teal earth, lit pale along its tops (the light is behind and above)
  forest: { smooth: true, body: 'earth', pal: hx('#13303a', '#16363f', '#193c46', '#1c424c'), rock: hx('#225861', '#286069', '#2c666c', '#1d4f60'),
    cap: 'grass', capPal: hx('#2c666c', '#407c82', '#69aba0', '#1d4f60'), under: 'roots', round: 6, erode: 0.3 },
  yard: { smooth: true, body: 'earth', pal: hx('#2a2026', '#33272c', '#3c2f33', '#46383a'), rock: hx('#4e4552', '#605564', '#7a6e7c', '#3a3240'),
    cap: 'grass', capPal: hx('#3f4a34', '#56603f', '#717a4c', '#2e3628'), under: 'roots', round: 6, erode: 0.35 },
  bridge: { body: 'ashlar', bw: 26, bh: 13, pal: hx('#323949', '#3a4254', '#434c60', '#2b3140'), mortar: hx('#151922')[0],
    cap: 'paving', capPal: hx('#5c6680', '#727e9a', '#8f9ab4', '#3c4458'), under: 'trim', round: 2, erode: 0.06 },
  well: { body: 'cobble', size: 9, pal: hx('#1f2a28', '#26332f', '#2e3c37', '#36463f', '#1a2422'), mortar: hx('#0b100f')[0],
    cap: 'moss', capPal: hx('#2f4a2e', '#3f5f38', '#557a44', '#22381f'), under: 'drips', round: 5, erode: 0.25 },
  shaft: { body: 'strata', pal: hx('#2c241f', '#352b24', '#3f332a', '#4a3c30', '#251e1a'),
    cap: 'gravel', capPal: hx('#5e4e40', '#7a6650', '#4a3c30', '#94806a'), under: 'stalactite', round: 4, erode: 0.3 },
  rampart: { body: 'ashlar', bw: 34, bh: 15, pal: hx('#4a4052', '#54495d', '#5f5368', '#433a4b'), mortar: hx('#221c27')[0],
    cap: 'flag', capPal: hx('#5c5264', '#6a5f72', '#7c7084', '#463d4e'), under: 'chips', round: 2, erode: 0.08 },
  hall: { body: 'panel', bw: 40, bh: 22, pal: hx('#2e1c22', '#36222a', '#402830', '#24161b'), mortar: hx('#120a0d')[0],
    cap: 'marble', capPal: hx('#5e3a46', '#3a2430', '#a2707c', '#2a1820'), under: 'corbel', round: 1, erode: 0 },
};

// drawTerrain runs the whole job at once; drawTerrainSteps yields between rows,
// so the next biome's terrain can be drawn a few milliseconds per frame while
// you play the current one (a join must not stall the game).
export function drawTerrain(canvas, L) {
  const it = drawTerrainSteps(canvas, L);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}
export function* drawTerrainSteps(canvas, L) {
  const M0 = MATS[L.biome];
  if (!M0 || !L.grid) return false;
  // generated art for this biome: the body is its ground texture, the edges its pieces
  // (a biome whose art is still partial, backgrounds only, keeps its drawn terrain)
  const art = ART[L.biome] && ART[L.biome].man.ground ? ART[L.biome] : null;
  const M = art ? { ...M0, body: 'art', cap: 'art', under: 'art', erode: 0 } : M0;
  const GT = art ? pixels(art.img['ground.png']) : null;
  // geology (natural ground only): the run's cross-section of the earth, seen
  // through this level's window onto world space
  const GEO_BIOMES = { yard: { soil: true }, shaft: { soil: false } };
  const GEO_TEX = { clay: 2, sand: 2, sandstone: 2, shale: 3, limestone: 2, coal: 3, ironstone: 2 };
  const geo = GT && GEO_BIOMES[L.biome] && L.seed ? geologyView(geologyFor(L.seed), (L.origin || { x: 0 }).x, (L.origin || { y: 0 }).y, canvas.width, canvas.height) : null;
  // the painted texture's lightness as a rank 0..1 (so every ramp is used evenly)
  let texRank = null;
  if (geo) {
    const hist = new Uint32Array(256), n = GT.width * GT.height;
    for (let i = 0; i < n; i++) hist[Math.round(GT.data[i * 4] * 0.3 + GT.data[i * 4 + 1] * 0.59 + GT.data[i * 4 + 2] * 0.11)]++;
    texRank = new Float32Array(256); let acc = 0;
    for (let v = 0; v < 256; v++) { texRank[v] = Math.min(0.999, (acc + hist[v] / 2) / n); acc += hist[v]; }
  }
  const G = L.grid, W = G.W, H = G.H;
  // a secret (a hollow behind cracked bark) is painted as solid trunk until found
  const SEC = (L.secrets || []).map((S) => [S.x / 8, S.y / 8, S.x / 8 + S.w / 8, S.y / 8 + S.h / 8]);
  const inSecret = (x, y) => SEC.some(([a, b, c, d]) => x >= a && x < c && y >= b && y < d);
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? '#' : inSecret(x, y) ? '#' : G.rows[y][x]);
  const solidC = (x, y) => SOLID.includes(at(x, y));
  // cell depth from open air (BFS), capped
  const depth = new Uint8Array(W * H).fill(255), q = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!solidC(x, y)) { depth[y * W + x] = 0; q.push(x, y); }
  for (let i = 0; i < q.length; i += 2) {
    const x = q[i], y = q[i + 1], d = depth[y * W + x];
    if (d >= 6) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const k = ny * W + nx;
      if (depth[k] > d + 1) { depth[k] = d + 1; q.push(nx, ny); }
    }
  }
  // for every solid cell, the row where its column's solid run begins (the ground surface above it)
  const colTop = new Int32Array(W * H);
  for (let x = 0; x < W; x++) { let t = 0; for (let y = 0; y < H; y++) { if (!solidC(x, y) || at(x, y) === '=') t = y + 1; colTop[y * W + x] = t; } }
  const DV = new Float32Array((W + 2) * (H + 2)).fill(6);           // cell depth, padded by one cell
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) DV[(y + 1) * (W + 2) + x + 1] = solidC(x, y) ? Math.min(6, depth[y * W + x]) : 0;
  const depthSmooth = (X, Y) => {
    const fx = X / C + 0.5, fy = Y / C + 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * (W + 2) + i;
    if (i < 0 || j < 0 || i > W || j > H) return 6 * C;
    return ((DV[k] * (1 - u) + DV[k + 1] * u) * (1 - v) + (DV[k + W + 2] * (1 - u) + DV[k + W + 3] * u) * v) * C;
  };
  const g = canvas.getContext('2d');
  const img = g.getImageData(0, 0, canvas.width, canvas.height), D = img.data, CW = canvas.width, CH = canvas.height;
  const set = (x, y, c, a = 255) => { if (x < 0 || y < 0 || x >= CW || y >= CH) return; const i = (y * CW + x) * 4; D[i] = c[0]; D[i + 1] = c[1]; D[i + 2] = c[2]; D[i + 3] = a; };
  const clr = (x, y) => { if (x < 0 || y < 0 || x >= CW || y >= CH) return; D[(y * CW + x) * 4 + 3] = 0; };
  const shade = (c, k) => [Math.max(0, Math.min(255, c[0] * k)), Math.max(0, Math.min(255, c[1] * k)), Math.max(0, Math.min(255, c[2] * k))];
  const add = (c, v) => [Math.max(0, Math.min(255, c[0] + v)), Math.max(0, Math.min(255, c[1] + v)), Math.max(0, Math.min(255, c[2] + v * 1.1))];
  const pick = (pal, t) => pal[Math.min(pal.length - 1, Math.floor(t * pal.length))];
  const s0 = (L.depth || 0) * 101 + 17;
  const WX = WEATHER[L.biome] || WEATHER.rampart;

  // ---- 1. the body material, per fine pixel ----
  // ---- trees: cells that belong to a trunk are drawn as bark, not earth ----
  const trunkOf = new Int16Array(W * H).fill(-1);
  const TR = (L.trunks || []).map((t, k) => ({ k, cx0: Math.round(t.x / 8), cy0: Math.round(t.y / 8), cw: Math.round(t.w / 8), ch: Math.round(t.h / 8) }));
  for (const t of TR) for (let y = t.cy0; y < t.cy0 + t.ch && y < H; y++) for (let x = t.cx0; x < t.cx0 + t.cw && x < W; x++) if (x >= 0 && y >= 0) trunkOf[y * W + x] = t.k;
  const BARK = hx('#102a33', '#14303b', '#1a3f4a', '#1d4f60', '#225861', '#2c666c', '#407c82');
  // bark: long fibres running up the trunk, darker grooves between them, the odd knot,
  // moss on the shaded side, light along the left rim (the light is behind and above)
  const bark = (X, Y, t) => {
    const x0 = t.cx0 * C, wpx = t.cw * C, u = (X - x0) / wpx;
    const fib = vnoise(X / 2.4, Y / 22, s0 + 61 + t.k * 7) * 0.65 + vnoise(X / 6, Y / 60, s0 + 62 + t.k) * 0.35;
    let i = 1 + Math.floor(fib * 3.2);
    const groove = Math.abs(vnoise(X / 4.5, Y / 50, s0 + 63 + t.k) - 0.5);
    if (groove < 0.05) i = 0;
    else if (groove < 0.09) i = Math.max(0, i - 1);
    const kn = voro(X, Y * 0.5, 22, s0 + 64 + t.k);
    if (h2(kn.id, 3, s0 + 65) < 0.12 && kn.d1 < 3) i = kn.d1 < 1.6 ? 0 : 1;           // a knot
    if (u < 0.08) i = Math.min(6, i + 2); else if (u < 0.16) i = Math.min(6, i + 1);  // lit rim
    if (u > 0.82) i = Math.max(0, i - 1);                                              // shaded side
    let c = BARK[Math.min(6, i)];
    if (u > 0.55 && vnoise(X / 7, Y / 9, s0 + 66 + t.k) > 0.62) c = mixc(c, [44, 102, 108], 0.55);   // moss
    return c;
  };
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // the painted tree kit (tools/process_trees.py), when the biome has it
  const TK = art && art.man.trees ? Object.fromEntries(Object.entries(art.man.trees).map(([k, v]) => [k, { ...v, px: pixels(art.img[v.img]) }])) : null;
  // with the tree kit, a branch cell ('-') is drawn as a log growing from its trunk, not as earth
  const isBranch = (cx, cy) => !!TK && at(cx, cy) === '-';
  // a column of the painted bark section for a trunk wpx wide: the section's own
  // left and right edges stay at the trunk's edges, its middle repeats back and forth
  const stretchCol = (u, wpx, pw, inset) => {
    const half = Math.floor(pw / 2);
    if (u < half) return u;
    if (wpx - 1 - u < pw - half) return pw - (wpx - u);
    const m0 = inset, m1 = pw - inset, span = m1 - m0, k = (u - half) % (2 * span);
    return m0 + (k < span ? k : 2 * span - 1 - k);
  };
  const tkAt = (piece, x, y) => {
    if (x < 0 || y < 0 || x >= piece.w || y >= piece.h) return null;
    const i = (y * piece.w + x) * 4, d = piece.px.data;
    return d[i + 3] ? [d[i], d[i + 1], d[i + 2]] : null;
  };
  const barkArt = (X, Y, t) => {
    const B = TK.bark, wpx = t.cw * C, u = X - t.cx0 * C;
    // the section's edges at the trunk's edges; across the middle, the section's
    // centre columns repeat (not mirrored), each repeat slid up or down so no seam
    // or symmetry lines up
    const half = Math.floor(B.w / 2), m0 = 8, span = B.w - 16;
    let col, tile = 0;
    if (u < half) col = u;
    else if (wpx - 1 - u < B.w - half) col = B.w - (wpx - u);
    else { const k = u - half; tile = 1 + Math.floor(k / span); col = m0 + (k % span); }
    const v = ((Y - t.cy0 * C + t.k * 53 + tile * 71) % B.h + B.h) % B.h;
    // the section's ragged sides are moss tufts: inside the trunk, step inward to bark
    for (let k = 0; k < 6; k++) {
      const c = tkAt(B, col, v); if (c) return c;
      col += u < wpx / 2 ? 1 : -1;
    }
    return bark(X, Y, t);
  };
  const body = (X, Y) => {
    if (TR.length) { const k = trunkOf[Math.floor(Y / C) * W + Math.floor(X / C)]; if (k >= 0) return TK ? barkArt(X, Y, TR[k]) : bark(X, Y, TR[k]); }
    switch (M.body) {
      case 'earth': {
        const v = voro(X, Y, 8, s0);
        if (h2(v.id, 3, s0) < 0.3 && v.d1 < 3.6) {                  // an embedded rock, lit from the upper left
          const lit = (v.cx - X) + (v.cy - Y) > 1 ? 1 : 0;
          return add(pick(M.rock, h2(v.id, 5, s0)), lit ? 14 : v.d1 > 2.8 ? -10 : 0);
        }
        const n = vnoise(X / 5, Y / 4, s0) * 0.7 + h2(X, Y, s0) * 0.3;
        return pick(M.pal, n);
      }
      case 'cobble': {
        const v = voro(X, Y, M.size, s0);
        if (v.d2 - v.d1 < 1.3) return M.mortar;
        let c = pick(M.pal, h2(v.id, 1, s0));
        const lx = X - v.cx, ly = Y - v.cy;
        if (lx + ly < -3 && v.d2 - v.d1 > 2.2) c = add(c, 12);         // a rounded, lit shoulder
        else if (lx + ly > 3) c = add(c, -8);
        if (h2(v.id, 9, s0) < 0.35 && Math.abs(lx + 2) < 1 && Math.abs(ly + 2) < 1) c = [120, 150, 140];   // wet glint
        return c;
      }
      case 'ashlar': case 'panel': {
        const row = Math.floor(Y / M.bh), off = (row % 2) * (M.bw >> 1) + Math.floor(h2(row, 1, s0) * 5);
        const col = Math.floor((X + off) / M.bw), lx = (X + off) - col * M.bw, ly = Y - row * M.bh;
        if (lx === 0 || ly === 0) return M.mortar;
        let c = pick(M.pal, h2(col, row, s0));
        if (M.body === 'panel') {
          // a carved panel: a raised frame with a sunken field inside
          const inF = lx > 3 && ly > 3 && lx < M.bw - 3 && ly < M.bh - 3;
          if (inF) { c = shade(c, 0.82); if (lx === 4 || ly === 4) c = shade(c, 0.75); if (lx === M.bw - 4 || ly === M.bh - 4) c = add(c, 10); }
          else { if (ly === 1 || lx === 1) c = add(c, 12); if (ly === M.bh - 1 || lx === M.bw - 1) c = shade(c, 0.8); }
          return c;
        }
        if (ly === 1 || lx === 1) c = add(c, 13); else if (ly === M.bh - 1 || lx === M.bw - 1) c = add(c, -12);
        c = add(c, Math.floor((vnoise(X / 3, Y / 3, s0) - 0.5) * 10));
        if (h2(col, row, s0 + 3) < 0.07 && Math.abs(lx - ly * 1.4 - 4) < 0.7) c = M.mortar;   // a crack
        return c;
      }
      case 'strata': {
        const yy = Y + (vnoise(X / 24, Y / 30, s0) - 0.5) * 14, band = Math.floor(yy / 7), f = yy - band * 7;
        let c = pick(M.pal, h2(band, 2, s0));
        if (f < 1) c = shade(c, 0.7);                                   // a bedding plane
        else if (f < 2) c = add(c, 9);
        if (h2(Math.floor(X / 11), band, s0) < 0.12 && Math.abs((X % 11) - 5 - (f - 3) * 0.5) < 0.6) c = shade(c, 0.6);   // a fracture
        return add(c, Math.floor((h2(X, Y, s0) - 0.5) * 8));
      }
      case 'art': {
        const i = (((Y % GT.height) + GT.height) % GT.height * GT.width + (((X % GT.width) + GT.width) % GT.width)) * 4;
        const tex = [GT.data[i], GT.data[i + 1], GT.data[i + 2]];
        if (!geo) return tex;
        // the soil profile under the open ground: topsoil, then a ragged change to rock
        const cx = Math.floor(X / C), cy = Math.floor(Y / C);
        // the surface above, blended toward the neighbouring column's (no steps in the soil line)
        const fr = (X - cx * C) / C, nx = fr < 0.5 ? cx - 1 : cx + 1, wgt = Math.abs(fr - 0.5);
        const t0 = colTop[cy * W + cx], t1 = nx >= 0 && nx < W && solidC(nx, cy) ? colTop[cy * W + nx] : t0;
        const below = Y - (t0 * (1 - wgt) + t1 * wgt) * C;
        const soil = GEO_BIOMES[L.biome].soil ? geo.G.soil + (vnoise(X / 40, 3, s0 + 90) - 0.5) * 16 : 3;
        if (below < soil) return tex;
        if (below < soil + 12 && h2(X, Y, s0 + 91) > (below - soil) / 12) return tex;
        const sm = geo.sample(X, Y), k = (sm.L.ph * 97) | 0, st = GEO_TEX[sm.L.id] || 1;
        // sedimentary rock: the painted grains flattened along the bedding
        const tx = Math.floor((X + k * 3) / st), ty = Y + k;
        const j = ((((ty % GT.height) + GT.height) % GT.height) * GT.width + (((tx % GT.width) + GT.width) % GT.width)) * 4;
        const rc = rockPixel(geo, sm, texRank[Math.round(GT.data[j] * 0.3 + GT.data[j + 1] * 0.59 + GT.data[j + 2] * 0.11)]);
        const dk = Math.max(0.6, Math.min(1, 1 - (sm.gy - geo.G.ref - 80) / 900));   // the rock darkens slowly with (world) depth
        return [rc[0] * dk, rc[1] * dk, rc[2] * (dk * 0.9 + 0.1)];
      }
      default: return M.pal[0];
    }
  };

  // thin standing walls (at most 3 cells wide, with open air on both sides) read as masonry piers
  const pierPal = hx('#3e3546', '#463c4f', '#4f4458', '#38303f');
  const pierCache = new Map();
  const pier = (cx, cy) => {
    const k = cy * W + cx;
    if (pierCache.has(k)) return pierCache.get(k);
    let a = cx, b = cx;
    while (a > 0 && solidC(a - 1, cy) && cx - a < 4) a--;
    while (b < W - 1 && solidC(b + 1, cy) && b - cx < 4) b++;
    // (a heap banked against a back wall is part of that structure's ground, not a pier)
    const free = (x) => !solidC(x, cy) && !',;'.includes(at(x, cy));
    // (painted ground is never turned into a masonry post: a narrow heap of earth or
    // rock stays earth or rock; real pillars are drawn from the pillar sprites)
    const thin = !art && b - a + 1 <= 3 && free(a - 1) && free(b + 1) && at(cx, cy) === '#';
    // only tall pieces count (a column, not a ledge end): solid above or below too
    const r = thin && (solidC(cx, cy - 1) || solidC(cx, cy + 1));
    pierCache.set(k, r);
    return r;
  };

  // ---- 1b. the back walls of enclosed air: dressed masonry (,) and rock (;) ----
  // Tunnels, tower insides and caves are walled behind, so the sky never shows
  // through rock. Darker under the ceiling, like the light falls in from the openings.
  // with painted art, the dressed back wall takes the stone colour of the art's mid layer
  // (a vertical biome has no mid base colour: its back wall's own colour, lifted, stands in)
  const bwBase = art && art.man.back ? (art.man.mid.base || art.man.back.avg.map((v) => v * 1.25)) : null;
  const bwPal = bwBase ? [0.82, 0.9, 1, 1.1].map((k) => bwBase.map((v) => Math.round(v * k))) : pierPal;
  const bwMortar = bwBase ? bwBase.map((v) => Math.round(v * 0.45)) : [24, 19, 29];
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (cx === 0 && (cy & 3) === 0) yield;
    const ch = at(cx, cy);
    if (ch !== ',' && ch !== ';') continue;
    let k = 0; while (k < 4 && !solidC(cx, cy - 1 - k)) k++;
    const sideW = solidC(cx - 1, cy), sideE = solidC(cx + 1, cy);
    for (let py = 0; py < C; py++) for (let px = 0; px < C; px++) {
      const X = cx * C + px, Y = cy * C + py;
      let c;
      if (ch === ',') {
        const row = Math.floor(Y / 8), off = (row % 2) * 7 + Math.floor(h2(row, 4, s0) * 4), lx = (X + off) % 14, ly = Y % 8;
        c = lx === 0 || ly === 0 ? bwMortar : bwPal[Math.floor(h2(Math.floor((X + off) / 14), row, s0 + 21) * bwPal.length)];
        c = shade(c, 0.52);
        if (ly === 1 && lx !== 0) c = add(c, 6);
      } else c = shade(body(X, Y), 0.5);
      let f = k < 3 ? 0.62 + 0.12 * k + 0.1 * (py / C) : 1;
      if (sideW && px < 4) f *= 0.8 + px * 0.05;
      if (sideE && px > C - 5) f *= 0.8 + (C - 1 - px) * 0.05;
      set(X, Y, shade(c, f));
    }
  }

  // ---- landscape: where one stretch of ground steps a single cell up or down into
  // the next, the step is drawn as a smooth rounded slope instead of a block corner
  // (collision is unchanged: walkers already step up one cell). The upper cell is
  // carved above the curve, the air in front of the lower one filled below it.
  const ramps = [];
  const surfRuns = [];
  for (let cy = 1; cy < H; cy++) {
    let st = -1;
    for (let cx = 0; cx <= W; cx++) {
      const ok = cx < W && solidC(cx, cy) && at(cx, cy) !== '=' && at(cx, cy) !== 'M' && !isBranch(cx, cy) && !solidC(cx, cy - 1) && !':,;'.includes(at(cx, cy - 1)) && at(cx, cy - 1) !== ' ';
      if (ok && st < 0) st = cx;
      if (!ok && st >= 0) { surfRuns.push({ y: cy, x0: st, x1: cx - 1 }); st = -1; }
    }
  }
  if (M0.smooth) {
    const byStart = new Map(surfRuns.map((r) => [r.y * 4096 + r.x0, r]));
    for (const r of surfRuns) for (const dy of [-1, 1]) {
      const q = byStart.get((r.y + dy) * 4096 + r.x1 + 1);
      if (!q) continue;
      // the step face must be bare (nothing built on it, nothing in the way above the lower side)
      const T = Math.min(12, (r.x1 - r.x0 + 1) * C / 2, (q.x1 - q.x0 + 1) * C / 2);
      ramps.push({ xb: (r.x1 + 1) * C, T, yL: r.y * C, yR: q.y * C, left: r, right: q });
      r.linkR = true; q.linkL = true;
    }
  }
  // per fine column, the ramps that cross it (the lookup runs for every pixel)
  const rampCols = new Map();
  for (const k of ramps) for (let X = k.xb - k.T; X < k.xb + k.T; X++) { if (!rampCols.has(X)) rampCols.set(X, []); rampCols.get(X).push(k); }
  const rampAt = (X, Y) => {
    const list = rampCols.get(X);
    if (!list) return null;
    for (const k of list) {
      if (X < k.xb - k.T || X >= k.xb + k.T) continue;
      const y0 = Math.min(k.yL, k.yR), y1 = Math.max(k.yL, k.yR);
      if (Y < y0 - 1 || Y >= y1 + 1) continue;
      const t = (X + 0.5 - (k.xb - k.T)) / (2 * k.T), sm = t * t * (3 - 2 * t);
      return k.yL + (k.yR - k.yL) * sm;
    }
    return null;
  };
  L.ramps = ramps.map((k) => ({ xb: k.xb / 2, T: k.T / 2, yL: k.yL / 2, yR: k.yR / 2 }));

  // ---- 2. every solid cell, with depth, caps, undersides, rim light, rounding and erosion ----
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (cx % (geo ? 40 : 1000) === 0) yield;
    const ch = at(cx, cy);
    if (!SOLID.includes(ch) || ch === 'x' || isBranch(cx, cy)) continue;
    const oN = !solidC(cx, cy - 1) && at(cx, cy - 1) !== ':', oS = !solidC(cx, cy + 1), oW = !solidC(cx - 1, cy), oE = !solidC(cx + 1, cy);
    // an underside that rests on the masonry behind (a deck on its piers) is a joint, not
    // an exposed edge: it is not ragged, broken, rounded off or hung with roots and ivy
    const oSr = oS && !',;'.includes(at(cx, cy + 1));
    const dep = depth[cy * W + cx];
    if (ch === '=') { plank(cx, cy, oN, oS); continue; }
    for (let py = 0; py < C; py++) for (let px = 0; px < C; px++) {
      const X = cx * C + px, Y = cy * C + py;
      const rs = ramps.length ? rampAt(X, Y) : null;
      if (rs !== null && Y < rs) continue;                  // above a ramp's curve: open air
      // distance to the nearest open edge (in fine px) for the shading
      let e = 99;
      if (oN) e = Math.min(e, py); if (oS) e = Math.min(e, C - 1 - py); if (oW) e = Math.min(e, px); if (oE) e = Math.min(e, C - 1 - px);
      // (natural ground: distance from the air interpolated between cell centres, so the
      // shading has no block edges)
      const dist = geo ? Math.min(e, depthSmooth(X, Y)) : dep <= 1 ? (dep === 0 ? e : C + Math.min(e, 8)) : dep * C;
      // convex corners: round them off (into open air)
      const R = M.round;
      if (R) {
        const cornerOut = (ox, oy) => { const dx = ox - R, dy = oy - R; return dx < 0 && dy < 0 && dx * dx + dy * dy > R * R; };
        if (oN && oW && cornerOut(px, py)) continue;
        if (oN && oE && cornerOut(C - 1 - px, py)) continue;
        if (oSr && oW && cornerOut(px, C - 1 - py)) continue;
        if (oSr && oE && cornerOut(C - 1 - px, C - 1 - py)) continue;
      }
      // weathering: undersides and sides break up raggedly (the walking line stays nearly true)
      if (oSr && C - 1 - py < Math.floor(vnoise(X / 4, cy * 7 + 3, s0 + 31) * WX.rag[0])) continue;
      if (oW && !oN && px < Math.floor(vnoise(cx * 7 + 1, Y / 3, s0 + 32) * WX.rag[1])) continue;
      if (oE && !oN && C - 1 - px < Math.floor(vnoise(cx * 7 + 2, Y / 3, s0 + 33) * WX.rag[1])) continue;
      if (oN && py === 0 && h2(Math.floor(X / 2), cy, s0 + 34) < WX.rag[2]) continue;
      // masonry tops are broken: whole blocks chipped down a few pixels, in steps
      if (ch === 'M' && oN) { const blk = Math.floor((X + (cy % 2) * 7) / 14), cut = h2(blk, cy, s0 + 35) < 0.35 ? 2 + Math.floor(h2(blk, cy, s0 + 36) * 4) : 0; if (py < cut) continue; }
      if (ch === 'M' && (oW || oE) && dep === 0) {
        // ruined faces: whole stones missing from the edge, a course at a time
        const r = (oW ? px : C - 1 - px), course = Math.floor(Y / 10);
        const bite = h2(cx * 3 + (oW ? 1 : 2), course, s0 + 37) < 0.3 ? 4 + Math.floor(h2(cx, course, s0 + 53) * 6) : Math.floor(h2(cx, course, s0 + 54) * 2);
        if (r < bite) continue;
      }
      if (ch === 'M' && oSr && dep === 0) { const blk = Math.floor(X / 14); if (C - 1 - py < (h2(blk, cy, s0 + 55) < 0.3 ? 4 + Math.floor(h2(blk, cy, s0 + 56) * 5) : 0)) continue; }
      // organic biomes: the open faces are eroded and uneven
      if (M.erode && e === 0 && h2(X, Y, s0 + 11) < M.erode && !oN) continue;
      if (M.erode && oN && py === 0 && h2(Math.floor(X / 3), cy, s0 + 12) < M.erode * 0.5) continue;
      let c;
      if (ch === 'M' || (art && M0.body === 'earth' && pier(cx, cy))) {
        // a ruined masonry pier: cut blocks, lit edges, grey stone (not soil)
        const row = Math.floor(Y / 10), off = (row % 2) * 7, lx = (X + off) % 14, ly = Y % 10;
        c = lx === 0 || ly === 0 ? [34, 28, 40] : pierPal[Math.floor(h2(Math.floor((X + off) / 14), row, s0) * pierPal.length)];
        if (ly === 1 || lx === 1) c = add(c, 14); else if (ly === 9 || lx === 13) c = add(c, -10);
        // weathered: chipped block corners, moss creeping along the joints near the air
        if ((lx <= 1 || lx >= 12) && (ly <= 1 || ly >= 8) && h2(Math.floor((X + off) / 14), row, s0 + 38) < 0.4) c = [26, 21, 31];
        if (WX.moss && (lx === 0 || ly === 0) && e < 10 && h2(X >> 1, Y >> 1, s0 + 39) < 0.55) c = WX.moss;
      } else c = body(X, Y);
      // volume: darker the deeper inside the rock
      c = shade(c, geo ? 0.62 + 0.38 * Math.max(0, 1 - dist / 40) : 0.36 + 0.64 * Math.max(0, 1 - dist / 40));
      // moonlight from the upper left: lit open-left faces, shadowed open-right faces
      if (rs === null) {
        if (oW && px === 0) c = add(c, 18); else if (oW && px === 1) c = add(c, 7);
        if (oE && px === C - 1) c = shade(c, 0.75);
      }
      // the surface cap and the undersides (drawn as pieces instead when there is art)
      if (oN && py < 5 && M.cap !== 'art') c = capPixel(c, X, Y, py, cx);
      if (oS && py >= C - 3 && M.under !== 'art') c = underPixel(c, X, py);
      set(X, Y, c);
    }
    if (oN && M.cap !== 'art') capAbove(cx, cy);
    if (oSr && M.under !== 'art') hangBelow(cx, cy);
    if (oSr && WX.ivy) curtain(cx, cy);
    if (oN && (oW || oE) && WX.ivy && ch !== '=') faceVine(cx, cy, oW);
    // ivy grows over the tops of built walls and pillars, outdoors and in the cisterns
    if (ch === 'M' && oN && WX.moss && h2(cx, cy, s0 + 59) < 0.45) ivyMat(cx * C - 4, cy * C, C + 8, 18 + Math.floor(h2(cx, cy, s0 + 60) * 26));
  }

  // ivy and moss curtains under an overhang: clumps of strands, some long, some short
  function curtain(cx, cy) {
    if (at(cx, cy + 1) === ' ' || at(cx, cy) === '=') return;
    const x0 = cx * C, y1 = cy * C + C - Math.floor(WX.rag[0] / 2);
    if (vnoise(cx / 3, cy, s0 + 40) > WX.ivyP) return;                     // curtains come in patches
    for (let px = 0; px < C; px++) {
      const X = x0 + px;
      if (h2(X, cy, s0 + 41) < 0.3) continue;
      const len = 3 + Math.floor(h2(X, cy, s0 + 42) ** 2 * 28);
      let xx = X;
      for (let k = 0; k < len; k++) {
        if (solidC(Math.floor(xx / C), Math.floor((y1 + k) / C))) break;
        const col = k === len - 1 ? WX.ivy[2] : h2(xx, y1 + k, s0 + 43) < 0.3 ? WX.ivy[1] : WX.ivy[0];
        set(xx, y1 + k, col);
        if (k % 3 === 1 && h2(X, k, s0 + 44) < 0.6) {                    // a leaf: a little 2x2 blob, lit on top
          const lx = xx + (h2(X, k, s0 + 45) < 0.5 ? -1 : 1);
          set(lx, y1 + k, WX.ivy[2]); set(lx, y1 + k + 1, WX.ivy[1]); set(lx + (lx < xx ? -1 : 1), y1 + k + 1, WX.ivy[0]);
        }
        if (h2(X, k, s0 + 46) < 0.12) xx += h2(X, k, s0 + 47) < 0.5 ? -1 : 1;
      }
    }
  }
  // a mat of ivy over a wall face, thickest at the top, thinning out downward
  function ivyMat(X0, Y0, w, h) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = X0 + x, Y = Y0 + y;
      const k = vnoise(X / 6, Y / 5, s0 + 57) - y / h * 0.6;
      if (k < 0.45) continue;
      const cx = Math.floor(X / C), cy = Math.floor(Y / C);
      if (!solidC(cx, cy)) continue;                                   // only on stone
      const t = h2(X >> 1, Y >> 1, s0 + 58);
      set(X, Y, t < 0.2 ? WX.ivy[2] : t < 0.6 ? WX.ivy[1] : WX.ivy[0]);
    }
  }
  // ivy spilling over the top corner of a wall and down its face
  function faceVine(cx, cy, west) {
    if (h2(cx, cy, s0 + 48) > 0.5) return;
    const X0 = west ? cx * C - 1 : cx * C + C, len = 10 + Math.floor(h2(cx, cy, s0 + 49) * 50);
    let xx = X0;
    for (let k = 0; k < len; k++) {
      const Y = cy * C + 2 + k;
      if (solidC(Math.floor(xx / C), Math.floor(Y / C)) && !solidC(Math.floor((xx + (west ? 1 : -1)) / C), Math.floor(Y / C))) break;
      set(xx, Y, k % 5 === 0 ? WX.ivy[1] : WX.ivy[0]);
      if (k % 3 === 1) set(xx + (west ? -1 : 1), Y, WX.ivy[h2(cx, k, s0 + 50) < 0.5 ? 1 : 2]);
      if (h2(cx, k, s0 + 51) < 0.15) xx += west ? -1 : 1; else if (h2(cx, k, s0 + 52) < 0.1) xx += west ? 1 : -1;
    }
  }

  function capPixel(c, X, Y, py, cx) {
    const P = M.capPal;
    switch (M.cap) {
      case 'grass': { const edge = 2 + Math.floor(h2(X, 1, s0) * 2.5); return py < edge ? (py === 0 ? P[2] : P[h2(X, Y, s0) < 0.5 ? 1 : 0]) : py === edge ? P[3] : c; }
      case 'moss': { const edge = 1 + Math.floor(vnoise(X / 3, 0, s0) * 3.2); return py < edge ? (py === 0 ? P[2] : P[h2(X, Y, s0) < 0.4 ? 1 : 0]) : c; }
      case 'gravel': { if (py > 2) return c; const v = voro(X, Y, 3, s0 + 5); return v.d2 - v.d1 < 0.8 ? P[2] : py === 0 ? P[3] : P[h2(v.id, 2, s0) < 0.5 ? 0 : 1]; }
      case 'paving': case 'flag': {
        if (py > 3) return c;
        const seam = (X % (M.cap === 'flag' ? 22 : 15)) === 0;
        if (py === 3) return P[3];
        if (seam) return P[3];
        return py === 0 ? P[2] : py === 1 ? P[1] : P[0];
      }
      case 'marble': {
        if (py > 4) return c;
        if (py === 0) return P[2];
        if (py === 4) return P[3];
        return (Math.floor(X / 8) + (py > 2 ? 1 : 0)) % 2 ? P[0] : P[1];
      }
      default: return c;
    }
  }
  function underPixel(c, X, py) {
    switch (M.under) {
      case 'drips': return py >= C - 2 ? (h2(X, 3, s0) < 0.5 ? [40, 70, 58] : [30, 52, 44]) : c;    // a slime band
      case 'trim': case 'chips': return py === C - 1 ? shade(c, 0.6) : c;
      case 'corbel': return py === C - 1 ? shade(c, 0.55) : py === C - 2 ? add(c, 8) : c;
      default: return py === C - 1 ? shade(c, 0.7) : c;
    }
  }
  // things that rise above a surface into the air
  function capAbove(cx, cy) {
    const x0 = cx * C, y0 = cy * C, P = M.capPal;
    for (let px = 0; px < C; px++) {
      const X = x0 + px;
      if (M.cap === 'grass') {
        const r = h2(X, 7, s0);
        if (r < 0.45) { const hgt = 1 + Math.floor(h2(X, 8, s0) * 4), lean = h2(X, 9, s0) < 0.5 ? 0 : 1; for (let k = 1; k <= hgt; k++) set(X + (k > 2 ? lean : 0), y0 - k, k === hgt ? P[2] : P[1]); }
        if (r > 0.97) for (let k = 1; k <= 2; k++) set(X, y0 - k, [150, 120, 140]);          // a pale flower
      } else if (M.cap === 'moss') {
        if (h2(Math.floor(X / 4), 5, s0) < 0.4 && px % 4 !== 3) set(X, y0 - 1, P[1]);
      } else if (M.cap === 'gravel') {
        if (h2(X, 6, s0) < 0.12) set(X, y0 - 1, P[3]);
      } else if (M.cap === 'paving' || M.cap === 'flag') {
        if (h2(Math.floor(X / 3), 4, s0) < 0.05) { set(X, y0 - 1, P[0]); }                        // a loose chip
      }
    }
  }
  // things that hang below an overhang
  function hangBelow(cx, cy) {
    const x0 = cx * C, y1 = cy * C + C;
    if (at(cx, cy + 1) === ' ') return;
    for (let px = 1; px < C - 1; px++) {
      const X = x0 + px, r = h2(X, 21, s0);
      if (M.under === 'stalactite' && r < 0.09) { const len = 3 + Math.floor(h2(X, 22, s0) * 9); for (let k = 0; k < len; k++) { const half = Math.floor((1 - k / len) * 2); for (let w = -half; w <= half; w++) set(X + w, y1 + k, k < 2 ? M.pal[3] : M.pal[w === -half ? 3 : 1]); } }
      else if (M.under === 'drips' && r < 0.08) { const len = 2 + Math.floor(h2(X, 22, s0) * 5); for (let k = 0; k < len; k++) set(X, y1 + k, k === len - 1 ? [110, 150, 135] : [34, 58, 48]); }
      else if (M.under === 'roots' && r < 0.1) { let xx = X; const len = 4 + Math.floor(h2(X, 22, s0) * 10); for (let k = 0; k < len; k++) { set(xx, y1 + k, [52, 36, 34]); if (h2(X, k, s0) < 0.25) xx += h2(X, k + 50, s0) < 0.5 ? -1 : 1; } }
      else if (M.under === 'corbel' && (X % 24) === 6) { for (let k = 0; k < 5; k++) for (let w = 0; w < 6 - k; w++) set(X + w, y1 + k, k === 0 ? M.pal[2] : M.pal[1]); }
      else if (M.under === 'chips' && r < 0.12) set(X, y1, M.pal[3]);
    }
  }
  // timber scaffolding: two boards with grain and nails, shadowed underneath, a bracket under each end
  function plank(cx, cy, oN, oS) {
    const x0 = cx * C, y0 = cy * C, wood = hx('#4a342a', '#5c4234', '#6e5040', '#2e2018', '#8a6a52');
    for (let py = 0; py < 12; py++) for (let px = 0; px < C; px++) {
      const X = x0 + px, Y = y0 + py, board = py < 6 ? 0 : 1;
      let c = py === 0 ? wood[4] : py === 5 || py === 11 ? wood[3] : py === 6 ? wood[2] : wood[h2(Math.floor(X / 3), board, s0) < 0.5 ? 1 : 0];
      if (py > 0 && py < 5 && h2(X, Y, s0) < 0.12) c = wood[3];      // grain
      if (((X + board * 9) % 26 === 2 && (py === 2 || py === 8))) c = [170, 160, 150];   // nails
      set(X, Y, c);
    }
    for (let py = 12; py < C; py++) for (let px = 0; px < C; px++) clr(x0 + px, y0 + py);   // the boards are thinner than the cell
    if (!solidC(cx - 1, cy) || !solidC(cx + 1, cy)) {
      const bx = !solidC(cx - 1, cy) ? x0 + 3 : x0 + C - 6;
      for (let k = 0; k < 10; k++) { set(bx + (k >> 2), y0 + 12 + k, wood[3]); set(bx + 1 + (k >> 2), y0 + 12 + k, wood[0]); }
    }
    void oN; void oS;
  }
  // at the foot of a taller earth wall the ground sweeps up into it (a soft fillet),
  // so the cliff grows out of the slope instead of meeting it at a hard right angle
  if (M0.smooth) {
    const R = 9;
    for (const r of surfRuns) for (const side of [-1, 1]) {
      const cx = side < 0 ? r.x0 - 1 : r.x1 + 1, cy = r.y - 1;
      if (at(cx, cy) !== '#' || at(cx, cy - 1) !== '#') continue;     // a wall of earth at least two cells tall
      if (rampAt(side < 0 ? r.x0 * C : (r.x1 + 1) * C - 1, r.y * C) !== null) continue;
      const wallX = side < 0 ? r.x0 * C : (r.x1 + 1) * C, floorY = r.y * C;
      for (let dy = 0; dy < R; dy++) for (let dx = 0; dx < R; dx++) {
        const ox = R - dx, oy = R - dy;                               // outside the quarter circle centred out in the air
        if (ox * ox + oy * oy <= R * R) continue;
        const X = side < 0 ? wallX + dx : wallX - 1 - dx, Y = floorY - 1 - dy;
        if (D[(Y * CW + X) * 4 + 3]) continue;
        set(X, Y, shade(body(X, Y), 0.82));
      }
    }
  }
  // ---- pillars, drawn from the painted pillar sprites ----
  if (L.pillars && L.pillars.length && PILLARS.ready) drawPillars();
  // the ramps' lower halves: ground filled up to the curve
  for (const k of ramps) {
    const y1 = Math.max(k.yL, k.yR);
    for (let X = k.xb - k.T; X < k.xb + k.T; X++) {
      const sy = rampAt(X, y1 - 1);
      for (let Y = Math.ceil(sy); Y < y1; Y++) {
        if (D[(Y * CW + X) * 4 + 3]) continue;
        set(X, Y, shade(body(X, Y), 0.36 + 0.64 * Math.max(0, 1 - (Y - sy) / 40)));
      }
    }
  }
  // ---- trees: the climbable trunks keep their faces exactly where the collision is,
  // and everything else that makes them trees is drawn around them into open air:
  // a ragged bark edge, a hollow, limbs reaching out with leaves at their tips, and a
  // full crown on every trunk whose top is in view ----
  if (TR.length) trees();
  // where a trunk stands on the ground its roots flare out over it (no kit: drawn)
  for (const t of (TK ? [] : TR)) {
    const by = t.cy0 + t.ch;                                 // first row under the trunk
    const left = t.cx0 * C, right = (t.cx0 + t.cw) * C, gy = by * C;
    for (const [side, x0] of [[-1, left], [1, right - 1]]) {
      const gc = at(side < 0 ? t.cx0 - 1 : t.cx0 + t.cw, by - 1), floorBelow = solidC(side < 0 ? t.cx0 - 1 : t.cx0 + t.cw, by);
      // only onto open ground beside the trunk's foot
      let footY = -1;
      for (let yy = Math.min(H - 1, t.cy0 + t.ch - 1); yy > t.cy0; yy--) { const cx = side < 0 ? t.cx0 - 1 : t.cx0 + t.cw; if (solidC(cx, yy + 1) && !solidC(cx, yy)) { footY = (yy + 1) * C; break; } }
      void gc; void floorBelow;
      if (footY < 0) continue;
      const F = 14 + Math.floor(h2(t.k, side + 2, s0 + 67) * 10), HH = 18 + Math.floor(h2(t.k, side + 5, s0 + 68) * 14);
      for (let i = 0; i < F; i++) {
        const X = x0 + side * (i + 1), hgt = Math.round(HH * Math.pow(1 - i / F, 2.2));
        for (let k = 0; k < hgt; k++) {
          const Y = footY - 1 - k;
          if (X < 0 || X >= CW || Y < 0 || D[(Y * CW + X) * 4 + 3]) continue;
          set(X, Y, shade(bark(X, Y, t), 0.85 + 0.15 * (k / Math.max(1, hgt))));
        }
      }
    }
  }
  if (M0.smooth || geo) yield* underground();
  g.putImageData(img, 0, 0);

  function trees() {
    if (TK) return paintedTrees();
    proceduralTrees();
  }
  // the painted kit: roots where a trunk meets the ground, a crown on every trunk
  // whose top is in view, the canopy's underside over trunks that leave the top
  function paintedTrees() {
    branches();
    const empty = (X, Y) => X >= 0 && Y >= 0 && X < CW && Y < CH && !D[(Y * CW + X) * 4 + 3];
    const inTrunk = (X, Y, t) => X >= t.cx0 * C && X < (t.cx0 + t.cw) * C && Y >= t.cy0 * C && Y < (t.cy0 + t.ch) * C;
    const FOG = [104, 158, 156];
    let fogK = 0;
    const blit = (P, dx, dy, ok, flip = false, k = 1) => {
      for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) {
        const c = tkAt(P, flip ? P.w - 1 - x : x, y); if (!c) continue;
        const X = dx + x, Y = dy + y;
        if (!ok(X, Y)) continue;
        // foliage sits back in the mist, behind the playfield: shaded, then a share of fog
        const q = k === 1 ? c : shade(c, k), f = fogK;
        set(X, Y, f ? [q[0] + (FOG[0] - q[0]) * f, q[1] + (FOG[1] - q[1]) * f, q[2] + (FOG[2] - q[2]) * f] : q);
      }
    };
    // a canopy in proportion to its tree: overlapping crowns over an ellipse that
    // reaches down the trunk's upper part. Only open air is painted and the first
    // paint wins, so the lit crowns go down first (front) and the shadowed ones
    // behind and below them fill what is left.
    const crownMass = (cx, cy, wTot, hTot, seed) => {
      const P = TK.crown, rows = Math.max(2, Math.round(hTot / (P.h * 0.5))), spots = [];
      for (let r = 0; r < rows; r++) {
        const v = rows === 1 ? 0 : r / (rows - 1);                       // 0 top .. 1 bottom
        const wRow = wTot * Math.sqrt(Math.max(0.15, 1 - Math.pow(v * 1.1 - 0.15, 2)));
        const n = Math.max(1, Math.round(wRow / (P.w * 0.62)));
        for (let i = 0; i < n; i++) {
          const x = cx - wRow / 2 + (n === 1 ? wRow / 2 : (i / (n - 1)) * wRow) + (h2(seed, r * 9 + i, s0 + 200) - 0.5) * 30;
          const y = cy - hTot * 0.5 + v * hTot + (h2(seed, r * 9 + i + 50, s0 + 201) - 0.5) * 16;
          spots.push({ x, y, v, flip: h2(seed, r * 9 + i + 99, s0 + 202) < 0.5 });
        }
      }
      // front first: the upper, central crowns at full light, then the rest darker
      spots.sort((a, b) => (a.v + Math.abs(a.x - cx) / wTot * 0.6) - (b.v + Math.abs(b.x - cx) / wTot * 0.6));
      spots.forEach((p, i) => {
        const k = 1 - Math.min(0.32, (i / spots.length) * 0.4 + p.v * 0.12);
        blit(P, Math.round(p.x - P.w / 2), Math.round(p.y - P.h / 2), empty, p.flip, k);
      });
    };
    for (const t of TR) {
      const x0 = t.cx0 * C, x1 = (t.cx0 + t.cw) * C, top = t.cy0 * C, wpx = x1 - x0;
      // roots: the base piece, widened to the trunk, standing on the ground beside it
      let footY = -1;
      for (let yy = Math.min(H - 1, t.cy0 + t.ch - 1); yy > t.cy0; yy--) {
        const gnd = (x, y) => solidC(x, y) && !isBranch(x, y);   // real ground, not a branch
        if ((gnd(t.cx0 - 1, yy + 1) && !solidC(t.cx0 - 1, yy)) || (gnd(t.cx0 + t.cw, yy + 1) && !solidC(t.cx0 + t.cw, yy))) { footY = (yy + 1) * C; break; }
      }
      if (footY > 0) {
        const P = TK.base, [n0, n1] = P.neck, neck = n1 - n0 + 1;
        const outW = wpx + (P.w - neck), left = x0 - n0;
        for (let y = 0; y < P.h; y++) for (let u = 0; u < outW; u++) {
          // map: the left roots, the trunk part stretched to the trunk, the right roots
          let x;
          if (u < n0 + 6) x = u;
          else if (u >= outW - (P.w - n1 - 1) - 6) x = P.w - (outW - u);
          else x = n0 + 6 + stretchCol(u - n0 - 6, wpx - 12, neck - 12, 3);
          const c = tkAt(P, x, y); if (!c) continue;
          const X = left + u, Y = footY - P.h + 3 + y;
          if (empty(X, Y)) set(X, Y, c);           // roots outside the trunk only: the bark runs down into them
        }
      }
      const treeH = (Math.min(H, t.cy0 + t.ch) - t.cy0) * C;
      if (t.cy0 > 2) {
        // a crown in proportion: about three trunks wide, reaching from above the top
        // down the trunk's upper part
        // one crown sitting on the trunk, its lower third hanging around the trunk's
        // top; a trunk wider than half the crown gets a second, mirrored one beside it
        const P = TK.crown, two = wpx > P.w * 0.5;
        fogK = 0.12;
        const yC = Math.round(top - P.h * 0.66);
        if (two) {
          blit(P, Math.round(x0 + wpx * 0.25 - P.w / 2), yC, empty, false);
          blit(P, Math.round(x0 + wpx * 0.75 - P.w / 2), yC - 8, empty, true, 0.9);
        } else blit(P, Math.round((x0 + x1) / 2 - P.w / 2), yC, empty, (t.k % 2) === 1);
        fogK = 0;
      } else {
        // the canopy's underside, tiled across the trunk and well past it, its ends ragged
        const P = TK.canopy, span0 = x0 - 150, span1 = x1 + 150, L = span1 - span0;
        for (let X = Math.max(0, span0); X < Math.min(CW, span1); X++) {
          const u = (X - span0) / L, endK = Math.min(1, Math.min(u, 1 - u) * 6);   // fades to nothing at the ends
          const lim = Math.floor(P.h * endK * (0.75 + 0.25 * vnoise(X / 9, t.k, s0 + 190)));
          const pxc = ((X - span0 + t.k * 37) % (2 * P.w));
          const col = pxc < P.w ? pxc : 2 * P.w - 1 - pxc;
          for (let y = 0; y < Math.min(lim, P.h); y++) { const c = tkAt(P, col, y); if (c && empty(X, y)) set(X, y, c); }
        }
        // and crowns hanging just under it around the trunk, so the canopy has depth

      }
    }
  }
  // Branches: each run of branch cells is a log. Its top is the walking line; it is
  // thick and flared where it grows from a trunk and tapers to a rounded tip with a
  // few twigs. The bark is the painted section turned on its side (ridges along the
  // branch, the lit rim on top), with moss along the top and strands hanging under.
  function branches() {
    const empty = (X, Y) => X >= 0 && Y >= 0 && X < CW && Y < CH && !D[(Y * CW + X) * 4 + 3];
    const B = TK.bark, MOSS = hx('#2e7360', '#3d8467', '#5a9a72', '#86b783');
    const isTrunk = (cx, cy) => cx >= 0 && cx < W && cy >= 0 && cy < H && trunkOf[cy * W + cx] >= 0;
    for (let cy = 0; cy < H; cy++) {
      let x0 = -1;
      for (let cx = 0; cx <= W; cx++) {
        const on = cx < W && isBranch(cx, cy);
        if (on && x0 < 0) x0 = cx;
        if (on || x0 < 0) continue;
        const x1 = cx - 1; logRun(x0, x1, cy); x0 = -1;
      }
    }
    function logRun(c0, c1, cy) {
      const L = c0 * C, R = (c1 + 1) * C, top = cy * C, len = R - L;
      const rootL = isTrunk(c0 - 1, cy) || isTrunk(c0 - 1, cy + 1), rootR = isTrunk(c1 + 1, cy) || isTrunk(c1 + 1, cy + 1);
      // which way it grows: from the trunk side out; a run held at both ends is a bough
      const dir = rootL && !rootR ? 1 : rootR && !rootL ? -1 : 0;
      const seed = c0 * 7 + cy * 13;
      for (let X = L - 2; X < R + 2; X++) {
        const along = dir > 0 ? (X - L) / len : dir < 0 ? (R - X) / len : 0.35;   // 0 at the trunk, 1 at the tip
        const dBase = dir > 0 ? X - L : dir < 0 ? R - X : 99;
        let th = 32 - 14 * Math.max(0, Math.min(1, along));                        // thick at the trunk, thin at the tip
        th += 12 * Math.max(0, 1 - dBase / 26);                                   // the flare into the trunk
        th += (vnoise(X / 11, seed, s0 + 210) - 0.5) * 3;
        // the free tip rounds off over its last few pixels
        const dTip = dir > 0 ? R - X : dir < 0 ? X - L : 99;
        if (dir === 0) { if (X - L < 3 || R - X < 3) th *= 0.85; }
        let cut = 0;
        if (dTip < 10) cut = 10 - dTip;
        if (X < L || X >= R) { if (!(dir !== 0 && dTip < 0)) continue; }
        const y0 = top + Math.round(cut * cut / 14), y1 = top + Math.round(th - cut * 0.9);
        for (let Y = y0; Y <= y1; Y++) {
          if (!empty(X, Y)) continue;
          const v = (Y - top) / Math.max(4, th);                                  // 0 top .. 1 underside
          const bx = Math.max(0, Math.min(B.w - 1, Math.round(v * (B.w - 1))));
          const by = ((X + seed * 5) % B.h + B.h) % B.h;
          let c = tkAt(B, bx, by) || tkAt(B, Math.round(B.w / 2), by) || BARK[2];
          if (v > 0.72) c = shade(c, 0.78 - (v - 0.72) * 0.5);                      // the underside in shadow
          if (Y - y0 < 2) c = MOSS[Math.floor(h2(X >> 1, Y, s0 + 211) * 3)];          // moss along the walkable top
          set(X, Y, c);
        }
        // tufts of moss rising off the top here and there
        if (h2(X, cy, s0 + 212) < 0.18 && X >= L && X < R) for (let k = 1; k <= 1 + Math.floor(h2(X, cy, s0 + 213) * 3); k++) if (empty(X, y0 - k)) set(X, y0 - k, MOSS[1 + (k & 1)]);
        // moss hanging from the underside
        if (h2(X, cy, s0 + 214) < 0.06 && X >= L && X < R) {
          const n = 4 + Math.floor(h2(X, cy, s0 + 215) * 14);
          for (let k = 1; k <= n; k++) if (empty(X, y1 + k)) set(X, y1 + k, MOSS[k < n - 2 ? 0 : 1]);
        }
      }
      // twigs off the free tip, rising, each with a small cluster of leaves
      if (dir !== 0) {
        const tx = dir > 0 ? R - 6 : L + 5;
        for (let i = 0; i < 3; i++) {
          let x = tx, y = top + 4 + i * 3;
          const ang = -0.35 - i * 0.35, n = 10 + i * 4;
          for (let k = 0; k < n; k++) { x += dir * Math.cos(ang); y += Math.sin(ang); if (empty(Math.round(x), Math.round(y))) set(Math.round(x), Math.round(y), BARK[3]); }
          for (let a = 0; a < 14; a++) {
            const lx = Math.round(x + (h2(i, a, s0 + 216) - 0.5) * 8), ly = Math.round(y + (h2(i, a + 20, s0 + 217) - 0.6) * 6);
            if (empty(lx, ly)) set(lx, ly, MOSS[Math.floor(h2(i, a + 40, s0 + 218) * 4)]);
          }
        }
      }
    }
  }
  function proceduralTrees() {
    const LEAF = hx('#11363d', '#174649', '#1d5652', '#246459', '#2e7360', '#3d8467', '#5a9a72', '#86b783');
    const empty = (X, Y) => X >= 0 && Y >= 0 && X < CW && Y < CH && !D[(Y * CW + X) * 4 + 3];
    const put = (X, Y, c) => { if (empty(X, Y)) set(X, Y, c); };
    // a clump of leaves: a lumpy disc, lit from the upper left, dark underneath,
    // its edge broken into leaf tips, with a few bright leaves picked out
    const clump = (cx, cy, r, seed) => {
      const R = Math.ceil(r + 3);
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const a = Math.atan2(y, x), d = Math.hypot(x, y * 1.15);
        const edge = r * (0.82 + 0.18 * vnoise(Math.cos(a) * 2 + seed, Math.sin(a) * 2, s0 + 140)) + (vnoise((cx + x) / 3, (cy + y) / 3, s0 + 141) - 0.5) * 3;
        if (d > edge) continue;
        const lit = (-x * 0.55 - y * 0.85) / r;                         // light from up-left
        let t = 0.42 + lit * 0.35 + (vnoise((cx + x) / 4, (cy + y) / 4, s0 + 142) - 0.5) * 0.45;
        if (d > edge - 1.5) t -= 0.18;                                    // a darker rim where it turns away
        if (y > r * 0.35) t -= 0.2 * (y - r * 0.35) / r;                  // shade underneath
        if (h2(cx + x, cy + y, s0 + 143) < 0.03 && lit > 0) t += 0.35;    // a caught leaf
        put(cx + x, cy + y, LEAF[Math.max(0, Math.min(LEAF.length - 1, Math.floor(t * LEAF.length)))]);
      }
    };
    // a spray of foliage: several clumps, dark ones behind, lit ones in front
    const foliage = (cx, cy, r, seed, k) => {
      const n = 5 + Math.floor(r / 4);
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = h2(seed, i, s0 + 170) * Math.PI * 2, d = Math.sqrt(h2(seed, i + 50, s0 + 171)) * r;
        pts.push([cx + Math.cos(a) * d * 1.3, cy + Math.sin(a) * d * 0.8, (5 + h2(seed, i + 90, s0 + 172) * r * 0.55) * k]);
      }
      pts.sort((p, q) => q[1] - p[1]);                       // lower (shadowed) ones first
      for (const [x, y, rr] of pts) clump(Math.round(x), Math.round(y), rr, seed + x);
    };
    // a canopy: a broad mass of clumps over a half-ellipse, its underside ragged
    // and dark, with moss hanging from it
    const canopy = (cx, base, cw, hgt, seed) => {
      const n = Math.floor(cw * hgt / 380) + 8, pts = [];
      for (let i = 0; i < n; i++) {
        const u = h2(seed, i, s0 + 180) * 2 - 1, v = h2(seed, i + 300, s0 + 181);
        const halfw = cw * 0.5 * Math.sqrt(Math.max(0, 1 - v * v));       // narrower toward the top
        pts.push([cx + u * halfw, base - 8 - v * hgt * 0.95, 13 + h2(seed, i + 600, s0 + 182) * 11]);
      }
      // the drooping ends of the canopy, lower than its middle
      for (const sd of [-1, 1]) for (let j = 0; j < 3; j++) pts.push([cx + sd * cw * (0.42 + j * 0.05), base + 4 + j * 6, 10 + j * 2]);
      pts.sort((p, q) => q[1] - p[1]);
      for (const [x, y, r] of pts) clump(Math.round(x), Math.round(y), r, seed + i2(x));
      for (let i = 0; i < 12; i++) {
        const vx = Math.round(cx + (h2(seed, i, s0 + 183) - 0.5) * cw * 0.95);
        let vy = Math.round(base + 20); while (vy > 0 && empty(vx, vy)) vy--;
        if (vy <= 0) continue;
        const L2 = 6 + Math.floor(h2(seed, i, s0 + 184) * 22);
        for (let k = 1; k <= L2; k++) put(vx + Math.round(Math.sin(k / 4 + i) * 0.7), vy + k, LEAF[k < L2 - 4 ? 2 : 1]);
      }
    };
    const i2 = (x) => Math.round(x) % 97;
    // a limb: leaves the trunk, rises as it goes, tapering, bark lit on top
    const limb = (x0, y0, dir, len, rise, th, seed) => {
      let lastX = x0, lastY = y0;
      for (let i = 0; i <= len; i++) {
        const u = i / len, x = x0 + dir * i, y = y0 - rise * u * u - (vnoise(i / 9, seed, s0 + 150) - 0.5) * 3;
        const w = Math.max(1.5, th * (1 - u * 0.75));
        for (let k = -Math.ceil(w); k <= Math.ceil(w); k++) {
          const Y = Math.round(y + k), tt = (k + w) / (2 * w);
          if (Math.abs(k) > w) continue;
          put(Math.round(x), Y, BARK[Math.max(0, Math.min(6, Math.round(4.5 - tt * 4 + (h2(x, Y, s0 + 151) - 0.5))))]);
        }
        lastX = x; lastY = y;
      }
      return [Math.round(lastX), Math.round(lastY)];
    };
    for (const t of TR) {
      const x0 = t.cx0 * C, x1 = (t.cx0 + t.cw) * C, top = t.cy0 * C, bot = (t.cy0 + t.ch) * C, wpx = x1 - x0;
      // ragged bark: the silhouette swells out a pixel or two where the bark ridges are
      for (let Y = top + 4; Y < Math.min(CH, bot); Y++) {
        for (const [side, X0] of [[-1, x0 - 1], [1, x1]]) {
          const n = vnoise(Y / 7, side * 3 + t.k, s0 + 152);
          const out = n > 0.62 ? 2 : n > 0.45 ? 1 : 0;
          for (let k = 0; k < out; k++) put(X0 + side * k, Y, shade(bark(X0 - side * 2, Y, t), side < 0 ? 1.05 : 0.8));
        }
      }
      // limbs: one every so often up the trunk, alternating sides, into open air only
      const span = (bot - top) / C;
      const nL = Math.max(0, Math.floor(span / 9));
      for (let i = 0; i < nL; i++) {
        const side = (i + t.k) % 2 ? 1 : -1;
        const Y = Math.round(top + (bot - top) * (0.12 + 0.7 * (i + 0.5) / Math.max(1, nL)) + (h2(t.k, i, s0 + 155) - 0.5) * 30);
        const X = side < 0 ? x0 : x1 - 1;
        // only where the air beside the trunk is open for a good way
        let open = 0; for (let k = 2; k < 40; k++) if (empty(X + side * k, Y) && empty(X + side * k, Y - 10)) open++;
        if (open < 34) continue;
        const len = 34 + Math.floor(h2(t.k, i + 9, s0 + 156) * 28), th = 4 + Math.floor(wpx / 32);
        const [ex, ey] = limb(X + side, Y, side, len, 18 + h2(t.k, i, s0 + 157) * 14, th, t.k * 10 + i);
        // a fork near the tip, then a spray of leaf clumps around both ends
        const fx = Math.round(X + side * len * 0.65), fy = Math.round(Y - 10);
        const [gx, gy] = limb(fx, fy, side, Math.floor(len * 0.4), 16, Math.max(1.5, th * 0.45), t.k * 10 + i + 5);
        foliage(ex, ey - 4, 16, t.k * 31 + i, 0.9);
        foliage(gx, gy - 6, 12, t.k * 31 + i + 7, 0.8);
      }
      // the crown: every trunk spreads into a canopy at its top. One whose top is in
      // view carries a full rounded crown; one that runs off the top of the level
      // shows the underside of its canopy hanging down from the top edge.
      {
        const cx = (x0 + x1) / 2, cw = Math.max(130, wpx * 3.6);
        const inView = t.cy0 > 2;
        const base = inView ? top + 10 : 26 + h2(t.k, 3, s0 + 165) * 20;      // the canopy's underside
        const hgt = inView ? Math.min(top + 10, 120) : base + 10;               // up to the top of the level
        if (inView) {
          // limbs fanning up into it from the trunk's top
          limb(cx - 4, top + 8, -1, Math.floor(cw * 0.32), Math.min(hgt * 0.5, 40), 4 + wpx / 40, t.k + 30);
          limb(cx + 4, top + 8, 1, Math.floor(cw * 0.3), Math.min(hgt * 0.45, 36), 4 + wpx / 40, t.k + 31);
        } else {
          limb(x0, base + 30, -1, Math.floor(cw * 0.28), 26, 4 + wpx / 40, t.k + 32);
          limb(x1 - 1, base + 24, 1, Math.floor(cw * 0.26), 24, 4 + wpx / 40, t.k + 33);
        }
        canopy(cx, base, cw, hgt, t.k * 53 + 11);
      }    }
  }

  // ---- the ground below the grass is not one texture: moss creeps down from the
  // surface in pockets, roots reach into it, and larger stones sit buried at depth
  // (each stone lit from the upper left, rimmed darker, never cut by the air) ----
  function drawPillars() {
    const man = PILLARS.man.pillars;
    const TINT = { bridge: [[56, 64, 104], 0.45], well: [[46, 76, 104], 0.32], shaft: [[74, 56, 46], 0.18], rampart: [[70, 62, 80], 0.12], hall: [[72, 50, 62], 0.16] };
    const tint = TINT[L.biome];
    const isSolid = (ch) => SOLID.includes(ch);
    for (const P of L.pillars) {
      const cx0 = Math.round(P.x / 8), cy0 = Math.round(P.y / 8), cw = Math.round(P.w / 8), ch = Math.round(P.h / 8);   // cells
      const solid = P.kind === 'solid';
      // what it carries and what it stands on
      let carries = false; for (let k = 0; k < cw; k++) if (isSolid(at(cx0 + k, cy0 - 1))) carries = true;
      let stands = false; for (let k = 0; k < cw; k++) if (isSolid(at(cx0 + k, cy0 + ch)) || at(cx0 + k, cy0 + ch) === ' ') stands = true;
      const toBottom = cy0 + ch >= H;
      const pick = carries ? Math.floor(h2(cx0, cy0, s0 + 301) * 3) : 3;
      const sp = man[pick], px = PILLARS.px[pick].data, SW = sp.w;
      const X0 = cx0 * C + (cw * C) / 2 - sp.cx, Y0 = cy0 * C, HH = ch * C;
      const baseLen = sp.h - sp.base, capLen = sp.tile[0], tileLen = sp.tile[1] - sp.tile[0];
      const hasBase = stands && !toBottom;
      // the sprite row for each target row: capital from the top, base at the foot,
      // the shaft section repeated between
      const srcRow = (y) => {
        if (!carries && HH < sp.h) return sp.h - HH + y;                 // a short broken stump: its lower part
        if (hasBase && y >= HH - baseLen) return sp.base + (y - (HH - baseLen));
        if (y < capLen) return y;
        return sp.tile[0] + ((y - capLen) % tileLen);
      };
      const dark = solid ? 1 : 0.6;
      for (let y = 0; y < HH; y++) {
        const sy = srcRow(y), Y = Y0 + y;
        if (sy < 0 || sy >= sp.h || Y < 0 || Y >= CH) continue;
        // into the chasm the pillar fades into the dark below
        const fade = toBottom ? Math.max(0.15, 1 - Math.max(0, y - (HH - 90)) / 90) : 1;
        for (let x = 0; x < SW; x++) {
          const i = (sy * SW + x) * 4;
          if (px[i + 3] < 128) continue;
          const X = X0 + x;
          if (X < 0 || X >= CW) continue;
          const c2 = at(Math.floor(X / C), Math.floor(Y / C)), inBody = Math.floor(X / C) >= cx0 && Math.floor(X / C) < cx0 + cw;
          // never over other stone in front of it; a solid pillar keeps its niche
          if (!solid && isSolid(c2) && !(D[(Y * CW + X) * 4 + 3] === 0)) continue;
          if (solid && isSolid(c2) && !(inBody && c2 === 'M') && D[(Y * CW + X) * 4 + 3]) continue;
          if (solid && inBody && ',;'.includes(c2)) continue;
          let c = [px[i], px[i + 1], px[i + 2]];
          if (tint) c = [c[0] + (tint[0][0] - c[0]) * tint[1], c[1] + (tint[0][1] - c[1]) * tint[1], c[2] + (tint[0][2] - c[2]) * tint[1]];
          set(X, Y, shade(c, dark * fade));
        }
      }
    }
  }

  function* underground() {
    const opaque = (X, Y) => X >= 0 && Y >= 0 && X < CW && Y < CH && D[(Y * CW + X) * 4 + 3] > 0;
    const get = (X, Y) => { const i = (Y * CW + X) * 4; return [D[i], D[i + 1], D[i + 2]]; };
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const earthCell = (cx, cy) => at(cx, cy) === '#';
    // how far below the open sky each pixel's column surface is (for the moss band)
    const surfY = new Int32Array(CW).fill(-1);
    // 1. moss pockets: just under the surface, in patches, cooler and greener in shadow
    const mossD = [44, 62, 46], mossL = [70, 92, 56];
    for (const r of (M0.smooth ? surfRuns : [])) {
      if (at(r.x0, r.y) === 'M') continue;
      for (let X = r.x0 * C; X < (r.x1 + 1) * C; X++) {
        const sy = rampAt(X, r.y * C) ?? r.y * C;
        const reach = 3 + Math.floor(vnoise(X / 9, r.y, s0 + 70) * 22);       // pockets of different depth
        if (vnoise(X / 14, r.y * 3, s0 + 71) < 0.38) continue;                 // not everywhere
        for (let k = 2; k < reach; k++) {
          const Y = Math.ceil(sy) + k;
          if (!opaque(X, Y) || !earthCell(Math.floor(X / C), Math.floor(Y / C))) break;
          const t = 1 - k / reach, n = h2(X, Y, s0 + 72);
          if (n > 0.35 + t * 0.6) continue;                                    // ragged lower edge
          set(X, Y, mix(get(X, Y), n < 0.2 && k < 6 ? mossL : mossD, 0.6 * t + 0.3));
        }
      }
    }
    yield;
    // 2. roots: thin dark threads from the grass down into the soil
    for (const r of (M0.smooth ? surfRuns : [])) {
      if (at(r.x0, r.y) === 'M') continue;
      for (let X0 = r.x0 * C + 6 + Math.floor(h2(r.x0, r.y, s0 + 73) * 30); X0 < (r.x1 + 1) * C - 6; X0 += 26 + Math.floor(h2(X0, r.y, s0 + 74) * 60)) {
        let x = X0, y = Math.ceil(rampAt(X0, r.y * C) ?? r.y * C) + 3;
        const len = 8 + Math.floor(h2(X0, 1, s0 + 75) * 26);
        for (let k = 0; k < len; k++) {
          if (!opaque(x, y) || !earthCell(Math.floor(x / C), Math.floor(y / C))) break;
          set(x, y, k < len * 0.6 ? [52, 38, 36] : [64, 48, 42]);
          if (k % 3 === 2 && h2(x, k, s0 + 76) < 0.35) set(x + (h2(k, x, s0 + 77) < 0.5 ? -1 : 1), y, [44, 32, 32]);   // a side hair
          y++; if (h2(X0, k, s0 + 78) < 0.3) x += h2(k, X0, s0 + 79) < 0.5 ? -1 : 1;
        }
      }
    }
    yield;
    // 3. the geology's formations: cavities, boulders, fossils, crystals
    if (geo) {
      const rockAt = (X, Y) => { const cx = Math.floor(X / C), cy = Math.floor(Y / C); return opaque(X, Y) && at(cx, cy) === '#' && depth[cy * W + cx] >= 1 && Y - colTop[cy * W + cx] * C > 14; };
      const q = [];
      const it = placeFormations(geo, { CW, CH, isRock: rockAt, get, set, shade, yieldEvery: 40, tick: () => {} });
      for (let r = it.next(); !r.done; r = it.next()) yield;
      void q;
    }
  }

  // ---- 3. constructions that sit on the material (canvas is 1:1 fine pixels here) ----
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  const F = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  // surface runs: contiguous solid cells open above, on the same row
  const runs = [];
  for (let cy = 1; cy < H; cy++) {
    let s = -1;
    for (let cx = 0; cx <= W; cx++) {
      const ok = cx < W && solidC(cx, cy) && at(cx, cy) !== '=' && !isBranch(cx, cy) && !solidC(cx, cy - 1) && !':,;'.includes(at(cx, cy - 1)) && at(cx, cy - 1) !== ' ';
      if (ok && s < 0) s = cx;
      if (!ok && s >= 0) { runs.push({ y: cy, x0: s, x1: cx - 1 }); s = -1; }
    }
  }
  for (const r of runs) {
    const len = r.x1 - r.x0 + 1, top = r.y * C, a = r.x0 * C, b = (r.x1 + 1) * C;
    if (L.biome === 'bridge' && len >= 6) {                         // an iron railing along the span (behind you)
      for (let x = a + 6; x < b - 4; x += 14) { F(x, top - 12, '#2a2e38', 2, 12); F(x, top - 12, '#5a6270', 1, 12); }
      F(a + 6, top - 13, '#3a404c', b - a - 10, 2); F(a + 6, top - 13, '#6a7282', b - a - 10, 1);
    }
    if (L.biome === 'hall' && len >= 9) {                           // a carpet runner, red with a gold edge
      F(a + 10, top + 1, '#5a1822', b - a - 20, 3); F(a + 10, top + 1, '#8a2a34', b - a - 20, 1); F(a + 10, top + 4, '#a08040', b - a - 20, 1);
    }
    if (L.biome === 'yard' && len >= 4) {                           // a low bush now and then
      for (let x = a + 8 + (ramps.length ? 14 : 0); x < b - 12; x += 40 + Math.floor(h2(x, r.y, s0) * 60)) {
        if (h2(x, r.y, s0 + 1) < 0.5) continue;
        const w = 10 + Math.floor(h2(x, 2, s0) * 10);
        if (ramps.length && x + w > b - 16) continue;
        for (let k = 0; k < w; k++) { const hh = Math.round(Math.sin((k / w) * Math.PI) * (5 + h2(x, 3, s0) * 4)); F(x + k, top - hh, k < w / 3 ? '#56603f' : '#3f4a34', 1, hh); if (hh > 2) F(x + k, top - hh, '#717a4c', 1, 1); }
      }
    }
  }
  // timber posts braced against rock faces in the Shaft
  if (L.biome === 'shaft') {
    for (let cx = 1; cx < W - 1; cx++) for (let cy = 2; cy < H - 4; cy++) {
      if (!solidC(cx, cy) || solidC(cx + 1, cy) || h2(cx, cy, s0 + 40) > 0.08) continue;
      let n = 0; while (n < 6 && solidC(cx, cy + n) && !solidC(cx + 1, cy + n)) n++;
      if (n < 4) continue;
      const x = (cx + 1) * C, y = cy * C;
      F(x, y, '#3a2a20', 5, n * C); F(x, y, '#5c4234', 1, n * C); F(x + 4, y, '#24180f', 1, n * C);
      F(x - 3, y + 4, '#4a342a', 9, 3); F(x - 3, y + 4, '#6e5040', 9, 1);
      cy += n;
    }
  }
  if (art) placeArt(g, art, runs, L, at, solidC, s0, rampAt);
  g.restore();
  // secrets were painted as trunk (see at()); the scene erases that bark from the
  // terrain when the crack beside one is broken
  L.secretArt = (L.secrets || []).map((S) => ({ ...S, ctx: g, X0: (S.x / 8) * C, Y0: (S.y / 8) * C, Wp: (S.w / 8) * C, Hp: (S.h / 8) * C, alpha: 1 }));
  return true;
}

// Generated edge pieces along a level's shapes: grass strips tiled along every
// surface (their grass band on the surface line), rounded caps overhanging
// exposed corners, roots under overhangs, vines down cliff faces, and rocks,
// rubble and bushes sitting in the grass.
function placeArt(g, art, runs, L, at, solidC, s0, rampAt) {
  const E = art.man.edges, I = art.img;
  const put = (e, x, y, flip) => {
    const im = I[e.img];
    if (!flip) g.drawImage(im, Math.round(x), Math.round(y));
    else { g.save(); g.translate(Math.round(x) + e.w, Math.round(y)); g.scale(-1, 1); g.drawImage(im, 0, 0); g.restore(); }
  };
  const pick = (list, k) => list[Math.floor(h2(k, 77, s0) * list.length)];
  // living grass (smooth biomes): the runs in fine pixels with their surface curve
  const smooth = MATS[L.biome] && MATS[L.biome].smooth;
  const runsF = runs.map((r) => ({ a: r.x0 * C, b: (r.x1 + 1) * C, y: r.y, top: r.y * C }));
  const surf = (X, r) => rampAt(X, r.top) ?? r.top;
  if (smooth) dressGround(g, runsF, surf, s0, 'back', L.biome);           // behind the main edge
  for (const r of runs) {
    const top = r.y * C, a = r.x0 * C, b = (r.x1 + 1) * C;
    // grass along the whole run, its band on the surface line
    let x = a, k = 0;
    while (x < b) {
      const e = pick(E.grass, r.y * 131 + k++);
      const w = Math.min(e.w - 8, b - x);
      // on a ramp the grass is laid a column at a time along the curve
      let bent = false;
      for (let X = x; X < x + w && !bent; X++) { const sy = rampAt(X, top); if (sy !== null && Math.abs(sy - top) > 0.5) bent = true; }
      // variants: each piece of cap starts at a different point in its strip and is
      // sometimes mirrored, so the eye finds no repeating seam
      const sx0 = 4 + Math.floor(h2(x, r.y, s0 + 61) * Math.max(1, e.w - 8 - w)), flip = h2(x, r.y, s0 + 62) < 0.5;
      if (!bent && !flip) g.drawImage(I[e.img], sx0, 0, w, e.h, x, top - e.band, w, e.h);
      else for (let X = x; X < x + w; X++) {
        const sy = rampAt(X, top), yy = sy === null ? top : Math.round(sy);
        const sx = flip ? sx0 + (w - 1 - (X - x)) : sx0 + X - x;
        g.drawImage(I[e.img], sx, 0, 1, e.h, X, yy - e.band, 1, e.h);
      }
      x += w;
    }
    // exposed corners: a rounded cap overhanging the edge (not where the ground ramps on)
    const linkL = rampAt(a, top) !== null && rampAt(a - 1, top) !== null, linkR = rampAt(b - 1, top) !== null && rampAt(b, top) !== null;
    const openL = !solidC(r.x0 - 1, r.y) && !linkL, openR = !solidC(r.x1 + 1, r.y) && !linkR;
    if (openL && E.cap) { const e = pick(E.cap, r.y * 7 + r.x0); put(e, a - 7, top - e.band, false); }
    if (openR && E.cap) { const e = pick(E.cap, r.y * 7 + r.x1 + 1); put(e, b - e.w + 7, top - e.band, true); }
    // vines down a cliff face from an exposed corner
    if (E.vine) {
      if (openL && !solidC(r.x0 - 1, r.y + 1) && h2(r.x0, r.y, s0 + 5) < 0.45) { const e = pick(E.vine, r.x0); put(e, a - 2, top + 2, false); }
      if (openR && !solidC(r.x1 + 1, r.y + 1) && h2(r.x1, r.y, s0 + 6) < 0.45) { const e = pick(E.vine, r.x1); put(e, b - e.w + 2, top + 2, true); }
    }
    // things sitting in the grass
    if (b - a >= 48) {
      for (let px = a + 14 + Math.floor(h2(r.y, r.x0, s0) * 40); px < b - 24; px += 70 + Math.floor(h2(px, r.y, s0 + 2) * 90)) {
        const roll = h2(px, r.y, s0 + 3);
        const list = roll < 0.4 ? E.bush : roll < 0.75 ? E.rock : E.rubble;
        if (!list) continue;
        const e = pick(list, px);
        if (px + e.w > b - 4) continue;
        put(e, px, top - e.h + (list === E.bush ? 3 : 4), h2(px, 9, s0) < 0.5);
      }
    }
  }
  if (smooth) {
    const worn = dressGround(g, runsF, surf, s0, 'front', L.biome);
    L.grass = plantBlades(runsF, surf, worn, s0);
    L.grass.pal = GRASS_PALS[L.biome] || null;
  }
  // the Bridge's undersides are architecture (arch brackets), not roots: they spring in
  // pairs from either side of a pillar's capital, where the deck rests on it, and
  // nowhere else
  const ARCH_UNDER = L.biome === 'bridge';
  if (E.roots && ARCH_UNDER && L.pillars) {
    const SOL = '#M-=x';
    for (const P of L.pillars) {
      const cx0 = Math.round(P.x / 8), cy0 = Math.round(P.y / 8), cw = Math.round(P.w / 8);
      let carries = false; for (let k = 0; k < cw; k++) if (SOL.includes(at(cx0 + k, cy0 - 1))) carries = true;
      if (!carries) continue;
      const e = pick(E.roots, cx0 * 7 + cy0), top = cy0 * C - 2, half = 26;
      const mid = cx0 * C + (cw * C) / 2;
      // only where there is deck above and open air below for the bracket
      const okAt = (X) => SOL.includes(at(Math.floor(X / C), cy0 - 1)) && !SOL.includes(at(Math.floor(X / C), cy0));
      if (okAt(mid - half - e.w / 2)) put(e, mid - half - e.w, top, true);
      if (okAt(mid + half + e.w / 2)) put(e, mid + half, top, false);
    }
  }
  // roots under overhangs
  if (E.roots && !ARCH_UNDER) {
    const G = L.grid;
    for (let cy = 1; cy < G.H - 1; cy++) {
      let s = -1;
      for (let cx = 0; cx <= G.W; cx++) {
        // only under stone overhangs: never under timber planks
        const ok = cx < G.W && solidC(cx, cy) && at(cx, cy) !== '=' && !(art.man.trees && at(cx, cy) === '-') && !solidC(cx, cy + 1) && at(cx, cy + 1) !== ' ' && at(cx, cy + 1) !== ',' && at(cx, cy + 1) !== ';';
        if (ok && s < 0) s = cx;
        if (!ok && s >= 0) {
          const a = s * C, b = cx * C, y = (cy + 1) * C - 2;
          for (let px = a + 4 + Math.floor(h2(s, cy, s0) * 20); px < b - 16; px += 34 + Math.floor(h2(px, cy, s0 + 8) * 50)) {
            // the whole piece hangs within the underside it belongs to: never past its ends
            let e = pick(E.roots, px * 3 + cy);
            if (px + e.w > b - 2) e = E.roots.filter((q) => px + q.w <= b - 2).sort((p2, q) => q.w - p2.w)[0];
            if (!e) break;
            put(e, px, y, h2(px, cy, s0 + 9) < 0.5);
          }
          s = -1;
        }
      }
    }
  }
}
