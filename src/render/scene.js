// Everything that isn't a character, built from the level data.
// Cool violet moonlight, chunky hand-shaded stone, red banners, warm light
// used sparingly. Works for any level: the keep and the endless arena.
//
// Layers (back to front):
//   painted backdrop (user art, scrolls slowly with the camera) + fog band
//   level stone + static decor      (pre-rendered once per level, world space)
//   animated decor: chains, lanterns, rings' chains, gates, cracked stone, shrines, relics
//   [entities drawn by Renderer]
//   motes, embers, additive lights, foreground foliage
import { BACKDROP, BACKDROP_W, BACKDROP_H } from './backdrop-data.js';
import { Layers, LOOKS } from './layers.js';
import { drawTerrainSteps } from './terrain.js';
import { onArt, preloadAll, drawProp, PROPS, PILLARS, ART } from './assets.js';
import { fineChain, F as FP, IRON } from './fine.js';

export const VW = 320, VH = 180;   // the view, in world units

export const SC = {
  stone: '#2a2033', stoneD: '#1e1626', mortar: '#110c17', stoneL: '#3f3149', stoneT: '#5f4b63', speck: '#33283d', stoneH: '#7c6479',
  ivy: '#241c2c', ivyL: '#33293c', leaf: '#46384f', grass: '#a8909f', grassD: '#6a5468',
  fg: '#0d0912', fog: '#6a5c80',
  banner: '#6a1c28', bannerL: '#8c2a38', bannerD: '#4a1018', emblem: '#d8b0a4',
  iron: '#7a7282', ironL: '#b6aebd', ironD: '#3a3341', ironDD: '#221c28',
  warm: '#ffcf8a', warmD: '#e08a4a',
};

// Per-biome stone (a full palette swap of the stone tones, not a wash):
// the Yard keeps the moonlit violet; the Bridge is cold blue-grey; the Well
// wet green-black with moss; the Shaft dusty brown; the Rampart pale
// weathered violet; the Hall old red-brown brick.
const SC_BASE = null;
export const STONE = {
  bridge: { stone: '#262a36', stoneD: '#1a1d27', mortar: '#0e1016', stoneL: '#373d4e', stoneT: '#56607a', speck: '#2c3140', stoneH: '#7c88a2', grass: '#8f9cb0', grassD: '#5a6478' },
  well: { stone: '#1f2726', stoneD: '#151b1b', mortar: '#0a0e0e', stoneL: '#2c3836', stoneT: '#45584f', speck: '#243030', stoneH: '#6d8a7c', grass: '#6a8a5e', grassD: '#3e5a3c', ivy: '#1a2a20', ivyL: '#24382a', leaf: '#34503a' },
  shaft: { stone: '#2a231f', stoneD: '#1d1815', mortar: '#0f0c0a', stoneL: '#3d332c', stoneT: '#5e4e40', speck: '#322a24', stoneH: '#8a735e', grass: '#8a7a62', grassD: '#5a4c3c' },
  rampart: { stone: '#2e2538', stoneD: '#211a29', mortar: '#130e18', stoneL: '#45384f', stoneT: '#685670', speck: '#372d40', stoneH: '#8e7a96' },
  hall: { stone: '#2e1d22', stoneD: '#211418', mortar: '#12090c', stoneL: '#432a30', stoneT: '#66404a', speck: '#372227', stoneH: '#94646e', grass: '#8a6a6a', grassD: '#5a4044' },
};
void SC_BASE;

// Per-biome look for generated runs: a light grade over the stone, and for
// indoor biomes the colours of the back wall.
export const BIOME_LOOK = {
  forest: { grade: 'rgba(60,140,140,0.03)' },
  yard: { grade: 'rgba(120,110,150,0.03)' },
  bridge: { grade: 'rgba(90,120,170,0.04)' },
  well: { grade: 'rgba(60,120,110,0.04)', indoor: true, back: '#15191b', backD: '#0e1113', backL: '#1d2427' },
  shaft: { grade: 'rgba(150,100,60,0.03)', indoor: true, back: '#1a1512', backD: '#110d0b', backL: '#241d18' },
  rampart: { grade: 'rgba(110,100,170,0.03)' },
  hall: { grade: 'rgba(150,50,70,0.04)', indoor: true, back: '#1c1219', backD: '#130c11', backL: '#2a1a24' },
};

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Dithered blend of a colour into an area, k(x,y) in 0..1. Transparent pixels stay transparent.
function tint(g, x0, y0, w, h, color, kfn) {
  // world coords in, applied per canvas pixel (the level canvas is 2x)
  const R = g.__R || 1;
  x0 *= R; y0 *= R; w *= R; h *= R;
  const kw = kfn; kfn = (x, y) => kw(x / R, y / R);
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
  w = Math.min(g.canvas.width - x0, Math.floor(w)); h = Math.min(g.canvas.height - y0, Math.floor(h));
  if (w <= 0 || h <= 0) return;
  const img = g.getImageData(x0, y0, w, h), c = hex(color);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4;
    if (img.data[p + 3] === 0) continue;
    const k = kfn(x + x0, y + y0);
    if (k <= 0) continue;
    // smooth, stepped shading (6 levels): reads as light falling off, not as a dither pattern
    const kk = Math.round(Math.min(1, k) * 6) / 6;
    img.data[p] += (c[0] - img.data[p]) * kk; img.data[p + 1] += (c[1] - img.data[p + 1]) * kk; img.data[p + 2] += (c[2] - img.data[p + 2]) * kk;
  }
  g.putImageData(img, x0, y0);
}

export class Scene {
  constructor() {
    this.levelId = null;
    preloadAll();
    onArt((biome) => { if (this.biome === biome || biome === '*props') this.levelId = null; this.job = null; });   // rebuild with the art
  }

  build(world) {
    this.levelId = world.level.id + ':' + world.levelSerial;
    if (!this.backdrop) { this.backdrop = new Image(); this.backdrop.src = BACKDROP; }
    if (!this.fogA) this.buildFog();
    if (!this.glowWarm) this.buildGlows();
    if (!this.scDefault) this.scDefault = { ...SC };
    // built ahead while the last biome was played (see prebuild): take it over
    const job = this.job;
    if (job && job.key === world.level.id) {
      while (!job.done) this.tick(1e9);
      this.job = null;
      this.biome = job.out.biome; this.layers = job.out.layers; this.level = job.out.level; this.fg = job.out.fg; this.fgArch = job.out.fgArch;
      Object.assign(SC, this.scDefault, STONE[world.level.biome] || {});
      return;
    }
    this.biome = world.level.biome || null;
    this.layers = world.level.biome && LOOKS[world.level.biome] ? new Layers(world.level) : null;
    // stone tones for this level (restored to the default for the classic keep and the arena)
    Object.assign(SC, this.scDefault, STONE[world.level.biome] || {});
    this.buildLevel(world);
  }

  // The next biome's backdrop and terrain, built a few milliseconds per frame
  // while you play this one, so crossing a join never stalls the game.
  prebuild(L) {
    if (!this.scDefault) this.scDefault = { ...SC };
    const out = { biome: L.biome || null };
    const self = this;
    const it = (function* () {
      out.layers = L.biome && LOOKS[L.biome] ? new Layers(L) : null;
      yield;
      yield* self.buildLevelSteps({ level: L, spikes: L.spikes }, out);
    })();
    this.job = { key: L.id, biome: L.biome, out, it, done: false };
  }
  tick(budgetMs) {
    const job = this.job;
    if (!job || job.done) return;
    const saved = { ...SC };
    Object.assign(SC, this.scDefault, STONE[job.biome] || {});
    const t0 = performance.now();
    while (performance.now() - t0 < budgetMs) { if (job.it.next().done) { job.done = true; break; } }
    Object.assign(SC, saved);
  }

  buildFog() {
    const c = canvas(VW * 2, 60), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = SC.fog; g.fillRect(0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const band = Math.sin((y / c.height) * Math.PI);
      const wave = 0.6 + 0.4 * Math.sin(x / 37) * Math.sin(x / 91 + 1);
      const k = band * wave * 0.55;
      img.data[(y * c.width + x) * 4 + 3] = k > BAYER[(y & 3) * 4 + (x & 3)] / 16 * 0.9 + 0.05 ? 255 : 0;
    }
    g.putImageData(img, 0, 0);
    this.fogA = c;
  }

  buildGlows() {
    const mk = (r, col, a) => {
      const c = canvas(r * 2, r * 2), g = c.getContext('2d');
      const grd = g.createRadialGradient(r, r, 0, r, r, r);
      grd.addColorStop(0, col.replace('A', a)); grd.addColorStop(0.45, col.replace('A', a * 0.35)); grd.addColorStop(1, col.replace('A', 0));
      g.fillStyle = grd; g.fillRect(0, 0, r * 2, r * 2);
      return c;
    };
    this.glowWarm = mk(42, 'rgba(255,190,120,A)', 0.42);
    this.glowSmall = mk(18, 'rgba(255,210,150,A)', 0.5);
    this.glowRed = mk(16, 'rgba(255,60,60,A)', 0.6);
    this.glowCool = mk(26, 'rgba(200,190,255,A)', 0.45);
  }

  // ---------------- level stone + static decor ----------------
  buildLevel(world) {
    const it = this.buildLevelSteps(world, this);
    while (!it.next().done);
  }
  *buildLevelSteps(world, out) {
    const L = world.level;
    // Built at 2x (same pixel density as the characters): shapes are laid out
    // in world pixels, then a fine pass adds half-pixel detail (H).
    const R = 2;
    const c = canvas(L.w * R, L.h * R), g = c.getContext('2d', { willReadFrequently: true });
    g.__R = R; g.setTransform(R, 0, 0, R, 0, 0);
    const rnd = seeded(11);
    const P = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), w, h); };
    const H = (x, y, col, w = 0.5, h = 0.5) => { g.fillStyle = col; g.fillRect(Math.round(x * 2) / 2, Math.round(y * 2) / 2, w, h); };
    // texture a rectangle in half-pixels: grain, pits and lit specks
    // shape a brick's face the way a pixel artist would: a lit upper-left
    // shoulder, a shadowed lower-right, then one or two deliberate marks
    // (a chip, a pitted patch, a hairline) instead of noise
    const lift = (hexc, d) => { const v = hex(hexc).map((q) => Math.max(0, Math.min(255, q + d))); return `rgb(${v[0]},${v[1]},${v[2]})`; };
    const grain = (x0, y0, w, h, base) => {
      const lit = lift(base, 12), shade = lift(base, -10);
      H(x0 + 0.5, y0 + 0.5, lit, Math.max(0.5, w * 0.55), 0.5);
      H(x0 + 0.5, y0 + 1, lit, Math.max(0.5, w * 0.25), 0.5);
      H(x0 + 0.5, y0 + 0.5, lit, 0.5, Math.max(0.5, h * 0.5));
      H(x0 + w * 0.45, y0 + h - 1, shade, w * 0.55 - 0.5, 0.5);
      H(x0 + w - 1, y0 + h * 0.4, shade, 0.5, h * 0.6 - 0.5);
      const marks = rnd() < 0.5 ? 1 : 2;
      for (let m = 0; m < marks; m++) {
        const r = rnd(), mx = x0 + 1 + rnd() * Math.max(0.5, w - 2.5), my = y0 + 1 + rnd() * Math.max(0.5, h - 2.5);
        if (r < 0.35) { H(mx, my, SC.mortar, 1, 0.5); H(mx + 0.5, my + 0.5, SC.stoneD); H(mx, my - 0.5, lit); }          // chip
        else if (r < 0.65) { H(mx, my, shade); H(mx + 1, my + 0.5, shade); H(mx + 0.5, my + 1, shade); H(mx + 0.5, my, lit); } // pits
        else if (r < 0.85) { let cx = mx; for (let k = 0; k < 4; k++) { H(cx, my + k * 0.5, SC.mortar); cx += rnd() < 0.5 ? 0.5 : 0; } } // hairline
        else { H(mx, my, SC.stoneT, 1, 0.5); }                                                                              // a bright fleck
      }
    };
    const solids = L.solids.filter((s) => s.mat !== 'bound');
    const solidAt = (x, y, except) => solids.some((s) => s !== except && x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);

    // Hand-shaded bricks: own tone per brick, lit top-left edge, shadowed
    // bottom, chips, hairline cracks, the odd missing brick and moon glint.
    const bricks = (x0, y0, w, h, bw, bh) => {
      P(x0, y0, SC.mortar, w, h);
      for (let r = 0, y = y0; y < y0 + h; r++, y += bh) {
        let x = x0 - ((r % 2) ? Math.floor(bw / 2) : 0) - Math.floor(rnd() * 3);
        while (x < x0 + w) {
          const bwi = bw - 2 + Math.floor(rnd() * 5);
          const bx0 = Math.max(x0, x), bx1 = Math.min(x0 + w, x + bwi - 1);
          const by0 = y, by1 = Math.min(y0 + h, y + bh - 1);
          if (bx1 - bx0 >= 1 && by1 - by0 >= 1) {
            const roll = rnd();
            if (roll < 0.025) { P(bx0, by0, SC.mortar, bx1 - bx0, by1 - by0); P(bx0, by0, SC.stoneD, bx1 - bx0, 1); }
            else {
              const tone = roll < 0.3 ? SC.stone : roll < 0.55 ? SC.speck : roll < 0.8 ? SC.stoneD : roll < 0.9 ? SC.speck : SC.stone;
              // the brick fills half the mortar gap, so mortar is a fine 1-pixel line
              g.fillStyle = tone; g.fillRect(bx0, by0, bx1 - bx0 + 0.5, by1 - by0 + 0.5);
              grain(bx0, by0, bx1 - bx0 + 0.5, by1 - by0 + 0.5, tone);
              // worn, rounded edges: half-pixel lit top and left, shadowed bottom and right
              if (rnd() < 0.8) H(bx0 + 0.5, by0, SC.stoneL, bx1 - bx0 - 0.5 - (rnd() < 0.4 ? 1 : 0), 0.5);
              if (rnd() < 0.5) H(bx0, by0 + 0.5, SC.stoneL, 0.5, by1 - by0 - 0.5);
              if (rnd() < 0.35) H(bx0 + 0.5, by0, SC.stoneT, 1 + rnd() * 2, 0.5);
              H(bx0 + 0.5, by1, SC.stoneD, bx1 - bx0, 0.5);
              H(bx1, by0 + 0.5, SC.stoneD, 0.5, by1 - by0);
              if (rnd() < 0.3) H(bx0, by0, SC.mortar); if (rnd() < 0.3) H(bx1, by1, SC.mortar);
              if (rnd() < 0.35) P(bx0 + 1 + Math.floor(rnd() * Math.max(1, bx1 - bx0 - 2)), by0 + 1 + Math.floor(rnd() * Math.max(1, by1 - by0 - 2)), SC.speck);
              if (rnd() < 0.25) P(bx1 - 1, by0, SC.mortar);
              if (rnd() < 0.12) {
                let cx = bx0 + 2 + Math.floor(rnd() * Math.max(1, bx1 - bx0 - 4)); const cy = by0 + 1;
                for (let k = 0; k < by1 - by0 - 1; k++) { P(cx, cy + k, SC.mortar); if (rnd() < 0.5) cx += rnd() < 0.5 ? 1 : -1; }
              }
              if (rnd() < 0.06) H(bx0 + 1, by0 + 1, SC.stoneH, 1, 0.5);
              if (rnd() < 0.08) { const mx = bx0 + 1 + rnd() * Math.max(1, bx1 - bx0 - 3); H(mx, by1 - 1, '#2f3a2e', 1.5, 0.5); H(mx + 0.5, by1 - 1.5, '#3e4a3a'); }   // a fleck of moss
            }
          }
          x += bwi;
        }
      }
    };
    const tuft = (x, y) => {
      const n = 3 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) {
        const hgt = 2 + Math.floor(rnd() * 4), lean = (rnd() - 0.5) * 0.6, bx = x + i - n / 2 + rnd() * 0.5;
        for (let k = 0; k < hgt * 2; k++) H(bx + lean * k, y - 0.5 - k * 0.5, k > hgt * 2 - 3 ? SC.grass : SC.grassD);
      }
    };
    const trim = (x0, x1, y) => {
      for (let x = x0; x < x1; x += 1 + Math.floor(rnd() * 3)) {
        const d = rnd() < 0.18 ? 3 + Math.floor(rnd() * 5) : Math.floor(rnd() * 3);
        P(x, y, SC.stoneD, 2, d);
        if (d > 3) P(x, y + d, SC.mortar, 1, 1);
      }
    };
    const ivy = (x0, x1, y, hang) => {
      for (let x = x0; x < x1; x++) {
        if (rnd() < 0.55) { const yy = y - 0.5 - Math.floor(rnd() * 3) * 0.5; H(x, yy, rnd() > 0.5 ? SC.ivy : SC.ivyL); H(x + 0.5, yy + 0.5, SC.leaf); }
        if (hang && rnd() < 0.12) {
          const n = 3 + Math.floor(rnd() * hang);
          for (let k = 0; k < n; k++) P(x + (k % 3 === 2 ? 1 : 0), y + k, k % 2 ? SC.ivyL : SC.ivy);
          P(x - 1, y + n - 1, SC.leaf);
        }
      }
    };
    const vine = (fx, fy, n) => {
      let vx = fx;
      for (let j = 0; j < n; j++) {
        H(vx, fy + j, j % 3 ? SC.ivy : SC.ivyL, 0.5, 1); H(vx + 0.5, fy + j + 0.5, SC.ivyL);
        if (rnd() < 0.4) { const lx = vx + (rnd() < 0.5 ? -1 : 1); H(lx, fy + j, SC.leaf, 1, 0.5); H(lx + 0.5, fy + j - 0.5, '#5a4a62'); }
        if (rnd() < 0.15) vx += rnd() < 0.5 ? -1 : 1;
      }
    };

    // generated levels: each biome's own material, drawn per pixel (terrain.js)
    const terr = yield* drawTerrainSteps(c, L);
    if (!terr) for (const s of solids) {
      const x0 = Math.max(0, s.x), x1 = Math.min(L.w, s.x + s.w), y0 = Math.max(0, s.y), y1 = Math.min(L.h, s.y + s.h);
      if (x1 <= x0 || y1 <= y0) continue;
      if (s.wood) {
        // timber scaffolding: a plank with grain, nail heads and a support strut
        P(x0, y0, '#3b2a24', x1 - x0, y1 - y0); P(x0, y0, '#6b4c3a', x1 - x0, 1); P(x0, y1 - 1, '#24170f', x1 - x0, 1);
        for (let x = x0; x < x1; x += 2 + Math.floor(rnd() * 5)) P(x, y0 + 2 + Math.floor(rnd() * 4), '#4c362c', 2 + Math.floor(rnd() * 4), 1);
        for (let x = x0 + 3; x < x1 - 2; x += 12) P(x, y0 + 3, '#9a8a7e');
        for (let x = x0 + 6; x < x1 - 4; x += 24) { P(x, y1, '#2e201a', 2, 10); P(x + 1, y1 + 9, '#2e201a', 6, 2); }
        continue;
      }
      const topOpen = !solidAt((x0 + x1) / 2, s.y - 1, s);
      const leftOpen = s.x > 0 && !solidAt(s.x - 1, (y0 + y1) / 2, s);
      const rightOpen = s.x + s.w < L.w && !solidAt(s.x + s.w, (y0 + y1) / 2, s);
      const botOpen = s.y + s.h < L.h && !solidAt((x0 + x1) / 2, s.y + s.h, s);
      if (s.mat === 'pitfloor') { P(x0, y0, '#140f18', x1 - x0, y1 - y0); continue; }
      if (s.mat === 'tower') {
        bricks(x0, y0, x1 - x0, y1 - y0, 10, 6);
        for (const [open, fx, out] of [[leftOpen, x0, -1], [rightOpen, x1 - 1, 1]]) {
          if (!open) continue;
          P(fx, y0, SC.stoneL, 1, y1 - y0);                     // moonlit edge
          P(fx - out, y0, SC.stone, 1, y1 - y0);
          for (let y = y0 + 20; y < y1 - 6; y += 17 + Math.floor(rnd() * 12)) P(out < 0 ? fx - 1 : fx, y, SC.stoneT, 2, 5);   // stones sticking out
        }
        if (topOpen) { P(x0, y0, SC.stoneT, x1 - x0, 1); for (let x = x0; x < x1; x += 3) if (rnd() < 0.5) P(x, y0 - 1, SC.stoneL, 2, 1); }
        if (botOpen) { P(x0, y1 - 1, SC.stoneD, x1 - x0, 1); trim(x0 + 1, x1 - 1, y1); }
        continue;
      }
      if (s.mat === 'aqueduct') {
        bricks(x0, y0, x1 - x0, y1 - y0, 14, 8);
        for (let x = x0; x < x1; x++) {
          const t = (x - x0) / (x1 - x0);
          const d = Math.floor(Math.sin(t * Math.PI) * 6 + rnd() * 3);
          P(x, y1 - 1, SC.stoneD, 1, 1);
          if (d > 0 && x > x0 + 6 && x < x1 - 6) g.clearRect(x, y1 - d, 1, d);
        }
        trim(x0, x1, y1);
        P(x0, y0, SC.stoneL, 1, y1 - y0); P(x1 - 1, y0, SC.stoneD, 1, y1 - y0);
        continue;
      }
      const ground = s.mat === 'ground' || s.mat === 'rampart';
      bricks(x0, y0, x1 - x0, y1 - y0, ground ? 12 : 10, ground ? 7 : 5);
      if (topOpen) {
        P(x0, s.y, SC.stoneT, x1 - x0, 1);
        P(x0, s.y + 1, SC.stoneL, x1 - x0, 1);
        H(x0, s.y, SC.stoneH, x1 - x0, 0.5);
        for (let x = x0; x < x1; x += 0.5) { const r = rnd(); if (r < 0.12) H(x, s.y + 0.5, SC.stoneD); else if (r < 0.18) H(x, s.y - 0.5, SC.stoneL); }
        for (let i = 0; i < (x1 - x0) / 10; i++) { const px = x0 + rnd() * (x1 - x0); H(px, s.y - 0.5, SC.stoneT, 1, 0.5); H(px + 0.5, s.y - 1, SC.stoneL); }
        for (let x = x0; x < x1; x++) { if (rnd() > 0.8) P(x, s.y + 2, SC.stoneL); if (rnd() > 0.93) P(x, s.y - 1, SC.stoneT, 1 + Math.floor(rnd() * 3), 1); }
        for (let x = x0 + 3; x < x1 - 3; x += 9 + Math.floor(rnd() * 20)) if (rnd() < 0.6) tuft(x, s.y);
        ivy(x0 + 2, x1 - 2, s.y, 0);
      }
      // the open ends of a slab crumble; walls of a ground block get a lit edge
      for (const [open, ex, dir] of [[leftOpen, x0, 1], [rightOpen, x1 - 1, -1]]) {
        if (!open) continue;
        if (s.mat === 'ledge' || s.mat === 'beam' || s.mat === 'rampart') {
          for (let y = s.y + 2; y < y1; y++) { const bite = Math.floor(rnd() * 3); for (let k = 0; k < bite; k++) g.clearRect(ex + dir * k, y, 1, 1); }
          P(dir > 0 ? ex : ex - 2, s.y - 1, SC.stoneT, 3, Math.min(s.h, 6));
        } else { P(ex, y0, SC.stoneL, 1, y1 - y0); }
      }
      if (botOpen && s.mat !== 'ground') { P(x0, y1 - 1, SC.stoneD, x1 - x0, 1); trim(x0 + 2, x1 - 2, y1); }
      if (s.mat === 'ledge' || s.mat === 'beam' || s.mat === 'rampart') ivy(x0, x1, s.y, s.mat === 'ledge' ? 6 : 10);
    }

    // doorways carved into wall faces (enemies step out of the dark)
    for (const d of Object.values(L.doors || {})) {
      const dx = d.side < 0 ? d.wall - 14 : d.wall + 2, top = d.y - 24;
      P(dx - 1, top - 1, SC.stoneT, 14, 1);
      for (let y = 0; y < 24; y++) { const inset = y < 5 ? [5, 3, 2, 1, 0][y] : 0; P(dx + inset, top + y, '#0b080e', 12 - inset * 2, 1); }
      P(dx - 1, top, SC.stoneL, 1, 24); P(dx + 12, top, SC.stoneD, 1, 24);
    }
    // arrow-slit windows
    for (const wdw of L.decor.windows || []) {
      H(wdw.x, wdw.y, '#0e0a12', 3, 10); H(wdw.x + 0.5, wdw.y - 0.5, '#0e0a12', 2, 0.5); H(wdw.x + 1, wdw.y - 1, '#0e0a12', 1, 0.5);
      H(wdw.x - 0.5, wdw.y + 10, SC.stoneT, 4, 0.5); H(wdw.x - 0.5, wdw.y, SC.stoneL, 0.5, 10); H(wdw.x + 3, wdw.y, SC.stoneD, 0.5, 10);
    }
    // spikes
    // spikes: iron stakes on the fine grid, lit on the moon side, stained at the tips, in a dark trough
    for (const sp of world.spikes) {
      H(sp.x, sp.y + sp.h - 2, '#2a0c12', sp.w, 2); H(sp.x, sp.y + sp.h - 2, '#4a1620', sp.w, 0.5);
      for (let x = sp.x + 1, i = 0; x < sp.x + sp.w - 3; x += 4, i++) {
        const hgt = sp.h * 2 - (i % 3 === 1 ? 3 : 0);          // in fine rows
        for (let k = 0; k < hgt; k++) {
          const half = Math.floor((k / hgt) * 3);               // 0..2 fine px either side
          const y = sp.y + sp.h - hgt / 2 + k / 2, col = k < 3 ? (k < 1 ? '#d04a52' : '#8a2430') : SC.iron;
          H(x + 1.5 - half * 0.5, y, col, half + 1, 0.5);
          H(x + 1.5 - half * 0.5, y, k < 3 ? col : SC.ironL, 0.5, 0.5);   // lit left edge
          if (half > 0) H(x + 1.5 + half * 0.5, y, k < 3 ? col : SC.ironD, 0.5, 0.5);
        }
      }
    }
    // rubble along walkable tops
    if (!terr) for (const s of solids) {
      if (s.mat !== 'ground' && s.mat !== 'rampart') continue;
      for (let i = 0; i < s.w / 34; i++) {
        const rx = s.x + 6 + Math.floor(rnd() * Math.max(1, s.w - 12));
        if (world.spikes.some((sp) => rx > sp.x - 8 && rx < sp.x + sp.w + 8)) continue;
        const rw = 2 + Math.floor(rnd() * 4), rh = 1 + Math.floor(rnd() * 2);
        P(rx, s.y - rh, SC.stone, rw, rh); P(rx, s.y - rh, SC.stoneL, rw, 1);
      }
    }
    // statues: a hooded figure leaning on a spear
    for (const st of L.decor.statues || []) {
      if (drawProp(g, 'statue', st.x, st.y, 'bottom', (st.x | 0) % 2 === 0)) continue;
      const x = st.x - 7, y = st.y;
      P(x + 1, y - 4, SC.stoneD, 12, 4); P(x + 2, y - 26, SC.stone, 10, 22);
      P(x + 3, y - 32, SC.stone, 7, 7); P(x + 4, y - 33, SC.stone, 5, 1); P(x + 5, y - 30, '#0e0a12', 3, 3);
      P(x + 2, y - 26, SC.stoneL, 1, 22); P(x + 3, y - 32, SC.stoneL, 1, 6);
      P(x + 11, y - 40, SC.iron, 1, 38); P(x + 10, y - 43, SC.ironL, 3, 3);
      P(x + 3, y - 18, SC.stoneD, 8, 1); P(x + 4, y - 10, SC.stoneD, 7, 1);
    }
    for (const b of L.decor.braziers || []) { P(b.x - 5, b.y - 6, SC.ironD, 10, 3); P(b.x - 4, b.y - 3, SC.ironD, 1, 3); P(b.x + 3, b.y - 3, SC.ironD, 1, 3); P(b.x - 5, b.y - 6, SC.iron, 10, 1); }
    // banners: torn deep red cloth with a star emblem
    for (const b of L.decor.banners || []) {
      if (drawProp(g, 'banner', b.x, b.y - 1, 'top')) continue;
      const x = b.x - 7;
      P(x - 1, b.y, SC.ironD, 16, 2);
      for (let y = 0; y < b.h; y++) {
        const tear = y > b.h - 6 ? [0, 2, 4, 6, 8, 10, 12].filter(() => rnd() < (y - (b.h - 6)) / 6) : [];
        for (let xx = 0; xx < 14; xx++) {
          if (tear.includes(xx)) continue;
          P(x + xx, b.y + 2 + y, xx === 0 ? SC.bannerL : xx === 13 ? SC.bannerD : (xx + y) % 9 === 0 ? SC.bannerD : SC.banner);
        }
      }
      const ex = x + 7, ey = b.y + 16;
      P(ex, ey - 5, SC.emblem, 1, 11); P(ex - 5, ey, SC.emblem, 11, 1);
      P(ex - 2, ey - 2, SC.emblem, 5, 5); P(ex - 1, ey - 1, SC.banner, 3, 3); P(ex, ey, SC.emblem);
    }
    // grime / ambient occlusion: floors darken with depth, walls toward their feet, everything under an overhang
    if (!terr) for (const s of solids) {
      if (s.mat === 'ground') tint(g, s.x, s.y + 4, s.w, s.h - 4, '#0a0610', (x, y) => Math.min(0.6, (y - s.y) / 40));
      if (s.mat === 'tower') { const top = s.y + s.h - 90; tint(g, s.x, top, s.w, 90, '#0a0610', (x, y) => Math.max(0, (y - top) / 90) * 0.45); }
      if (s.mat === 'ledge' || s.mat === 'beam' || s.mat === 'rampart' || s.mat === 'ground') {
        tint(g, s.x - 2, s.y + s.h, s.w + 4, 14, '#0a0610', (x, y) => 0.5 * (1 - (y - s.y - s.h) / 14));
      }
    }
    // ivy creeping down open wall faces
    if (!terr) for (const s of solids) {
      if (s.mat !== 'tower') continue;
      const n = Math.floor(Math.min(L.h, s.y + s.h) - Math.max(0, s.y)) / 60;
      for (let k = 0; k < n; k++) {
        const left = rnd() < 0.5;
        if (left && !(s.x > 0 && !solidAt(s.x - 1, s.y + s.h / 2, s))) continue;
        if (!left && !(s.x + s.w < L.w && !solidAt(s.x + s.w, s.y + s.h / 2, s))) continue;
        const fx = left ? s.x + 1 + Math.floor(rnd() * 6) : s.x + s.w - 2 - Math.floor(rnd() * 6);
        vine(fx, Math.max(0, s.y) + Math.floor(rnd() * Math.max(1, Math.min(L.h, s.y + s.h) - Math.max(0, s.y) - 30)), 10 + Math.floor(rnd() * 26));
      }
    }
    // found words: a fallen Keeper's remains, or a carved tablet (fine grid)
    for (const lo of L.lore || []) {
      const x = lo.x, y = lo.y;
      if (lo.kind === 'tablet' && drawProp(g, 'tablet', x, y)) continue;
      if (lo.kind === 'tablet') {
        H(x - 4, y - 9, SC.stoneD, 8, 9); H(x - 3.5, y - 9.5, SC.stoneL, 7, 0.5); H(x - 4, y - 9, SC.stoneL, 0.5, 9);
        for (let k = 0; k < 4; k++) H(x - 2.5, y - 7.5 + k * 1.5, SC.mortar, 2 + ((k * 7) % 4), 0.5);
        H(x - 4.5, y - 0.5, SC.stone, 9, 0.5);
      } else {
        // slumped against nothing: skull, ribs, a rusted chain coiled beside them
        H(x - 3, y - 3, '#bdb2a4', 2.5, 2); H(x - 2.5, y - 2, '#3a2e2a', 0.5, 0.5); H(x - 1.5, y - 2, '#3a2e2a', 0.5, 0.5); H(x - 3, y - 1, '#9e9284', 2, 1);
        for (let k = 0; k < 3; k++) H(x + 0.5 + k, y - 1.5, '#a89c8e', 0.5, 1.5);
        H(x + 0.5, y - 2, '#bdb2a4', 3, 0.5); H(x + 4, y - 0.5, '#bdb2a4', 2.5, 0.5);
        for (let k = 0; k < 5; k++) H(x + 1 + k * 1.2, y - 0.5 - (k % 2) * 0.5, k % 2 ? '#6a4a3a' : '#4a3a34', 1, 0.5);
      }
    }
    // candles, pipes, rubble (generated rooms)
    for (const cd of L.decor.candles || []) { if (drawProp(g, 'candles', cd.x, cd.y)) continue; P(cd.x - 4, cd.y - 3, '#d8cbb4', 2, 3); P(cd.x - 1, cd.y - 5, '#e6dcc6', 2, 5); P(cd.x + 2, cd.y - 2, '#cbbca4', 2, 2); }
    for (const pp of L.decor.pipes || []) { if (drawProp(g, 'pipe', pp.x, pp.y, 'center', pp.x % 16 < 8)) continue; P(pp.x - 6, pp.y - 2, '#3a3d3a', 12, 5); P(pp.x - 6, pp.y - 2, '#5f6660', 12, 1); P(pp.x - 2, pp.y + 3, '#2a2d2a', 4, 3); P(pp.x - 1, pp.y + 6, '#4a6a62', 2, 1); }
    for (const r of L.decor.rubble || []) { P(r.x - 5, r.y - 3, SC.stone, 6, 3); P(r.x - 5, r.y - 3, SC.stoneL, 6, 1); P(r.x + 1, r.y - 2, SC.stoneD, 4, 2); P(r.x - 2, r.y - 5, SC.speck, 3, 2); }
    // each biome has its own light: a soft grade over its stone
    if (L.biome && BIOME_LOOK[L.biome]) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = BIOME_LOOK[L.biome].grade; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'source-over';
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    out.level = c;

    // foreground foliage clusters (world space, drawn over entities)
    const f = canvas(L.w, L.h), fg = f.getContext('2d');
    const frnd = seeded(31);
    for (const cl of L.decor.foliage || []) {
      for (let i = 0; i < cl.n; i++) {
        const a = frnd() * Math.PI * 2, d = Math.sqrt(frnd()) * cl.r;
        const x = Math.round(cl.x + Math.cos(a) * d), y = Math.round(cl.y + Math.sin(a) * d * 0.8);
        fg.fillStyle = frnd() > 0.82 ? '#1e1826' : SC.fg;
        fg.fillRect(x, y, 3, 2); fg.fillRect(x + 1, y - 1, 1, 1);
      }
    }
    out.fg = f;
    out.fgArch = buildFgArch(L);
  }

  // ---------------- per frame ----------------
  drawBack(g, world, t, cam, RS) {
    if (this.levelId !== world.level.id + ':' + world.levelSerial) this.build(world);
    const L = world.level;
    if (this.layers) {
      // generated runs: layered parallax background on the fine pixel grid
      this.layers.drawBack(g, cam);
    } else {
    g.setTransform(RS, 0, 0, RS, 0, 0);
    g.fillStyle = '#16101d'; g.fillRect(0, 0, VW, VH);
    // the painted backdrop scrolls a quarter as fast as the camera (it's far away)
    const rangeX = Math.max(1, L.w - VW), rangeY = Math.max(1, L.h - VH);
    const BH = 200;   // the painting's own foreground floor is cropped away
    const travelX = BACKDROP_W - VW, travelY = BH - VH;
    const fx = Math.min(1, cam.x / rangeX), fy = Math.min(1, cam.y / rangeY);
    const bx = -Math.round(travelX * fx), by = -Math.round(Math.max(0, travelY) * fy) + Math.round((1 - fy) * 6);
    if (this.backdrop.complete) g.drawImage(this.backdrop, 0, 0, BACKDROP_W, BH, bx, by, BACKDROP_W, BH);
    g.fillStyle = '#1a1422'; g.fillRect(0, by + BH, VW, VH);
    // a thin veil of night air between the painting and the playfield, for depth
    g.fillStyle = 'rgba(22,14,32,0.28)'; g.fillRect(0, 0, VW, VH);
    // drifting fog band, a little lower the further down the keep you are
    const fa = (t * 6) % (VW * 2), fyb = Math.round(112 + fy * 30);
    g.globalAlpha = 0.5;
    g.drawImage(this.fogA, Math.round(-fa), fyb); g.drawImage(this.fogA, Math.round(VW * 2 - fa), fyb);
    g.globalAlpha = 1;
    }
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    // only the visible part of the level canvas
    const sx = Math.max(0, Math.floor(cam.x) - 2), sy = Math.max(0, Math.floor(cam.y) - 2);
    const sw = Math.min(L.w - sx, VW + 6), sh = Math.min(L.h - sy, VH + 6);
    g.drawImage(this.level, sx * 2, sy * 2, sw * 2, sh * 2, sx, sy, sw, sh);
    this.drawAnimatedDecor(g, world, t, cam);
  }

  drawAnimatedDecor(g, world, t, cam) {
    const P = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), w, h); };
    const L = world.level, dec = L.decor;
    const vis = (x, y, m = 40) => x > cam.x - m && x < cam.x + VW + m && y > cam.y - m - 60 && y < cam.y + VH + m;
    // brushing past (or swinging through) a hanging chain or lantern sets it swinging
    const hb = world.hero.body;
    this.swayKick = this.swayKick || new Map();
    const sway = (x, top, len, phase) => {
      const key = x * 10007 + top;
      let kick = this.swayKick.get(key) || { a: 0, v: 0 };
      if (Math.abs(hb.x - x) < 10 && hb.y + hb.hh > top && hb.y - hb.hh < top + len + 6 && Math.abs(hb.vx) > 60) kick.v += hb.vx * 0.004;
      kick.v += (-kick.a * 9 - kick.v * 1.6) * (1 / 60); kick.a += kick.v * (1 / 60);
      this.swayKick.set(key, kick);
      let px = x, py = top;
      for (let k = 0; k < len; k += 5) {
        const k2 = Math.min(len, k + 5);
        const o1 = (Math.sin(t * 1.3 + phase) * 2 + kick.a * 10) * (k / len), o2 = (Math.sin(t * 1.3 + phase) * 2 + kick.a * 10) * (k2 / len);
        fineChain(g, x + o1, top + k, x + o2, top + k2);
        px = x + o2; py = top + k2;
      }
      return { x: px, y: py };
    };
    (dec.hangingChains || []).forEach((c, i) => { if (vis(c.x, c.top)) sway(c.x, c.top, c.len, i); });
    this.lanternPos = [];
    (dec.lanterns || []).forEach((l, i) => {
      if (!vis(l.x, l.top + l.len)) return;
      const end = sway(l.x, l.top, l.len, i * 1.7 + 0.5);
      const x = Math.round(end.x), y = Math.round(end.y);
      const flick0 = 0.85 + 0.15 * Math.sin(t * 13 + i) * Math.sin(t * 7.3 + i * 2);
      if (drawProp(g, 'lantern', end.x, end.y, 'top')) { this.lanternPos.push({ x: end.x, y: end.y + 8, flick: flick0 }); return; }
      P(x - 3, y + 1, SC.ironD, 7, 1); P(x - 2, y + 2, SC.ironD, 5, 7); P(x - 3, y + 9, SC.ironD, 7, 1);
      const flick = 0.85 + 0.15 * Math.sin(t * 13 + i) * Math.sin(t * 7.3 + i * 2);
      P(x - 1, y + 3, flick > 0.92 ? '#fff0c8' : SC.warm, 3, 5); P(x, y + 4, '#fff6dc', 1, 2);
      this.lanternPos.push({ x, y: y + 5, flick });
    });
    for (const b of dec.braziers || []) {
      if (!vis(b.x, b.y)) continue;
      for (let i = 0; i < 7; i++) {
        const fx = b.x - 3 + i, h = 3 + Math.round(3 * Math.abs(Math.sin(t * 9 + i * 1.7)) + (i === 3 ? 3 : 0));
        for (let k = 0; k < h; k++) P(fx, b.y - 7 - k, k > h - 2 ? '#ffe9b0' : k > h / 2 ? SC.warm : SC.warmD);
      }
    }
    // ring support chains
    for (const r of world.rings) if (vis(r.x, r.y) && !r.plant && r.hangFrom < r.y - r.r) fineChain(g, r.x, r.hangFrom, r.x, r.y - r.r - 0.5);
    // cracked stone (breakable): rough blocks with a lit jagged crack running through
    for (const b of world.breakables) {
      if (b.broken || !vis(b.x, b.y)) continue;
      if (!b.art) b.art = world.level.world ? this.crackedBark(b) : this.crackedArt(b);
      g.drawImage(b.art, b.x, b.y, b.w, b.h);
      if (b.shake > 0) P(b.x, b.y, 'rgba(255,240,230,0.25)', b.w, b.h);
    }
    // portcullis gates: iron bars sliding up into the stone above
    for (const gt of world.gates) {
      if (!vis(gt.x, gt.y)) continue;
      const down = Math.round(gt.h * gt.anim);
      if (down <= 0) continue;
      const y1 = gt.y + down;
      // round iron bars (dark, mid, a lit edge) on the fine grid, riveted cross bands, pointed feet
      for (let x = gt.x + 1; x < gt.x + gt.w - 1; x += 3) {
        FP(g, x, gt.y, IRON.dark, 3, down * 2); FP(g, x, gt.y, IRON.mid, 2, down * 2); FP(g, x, gt.y, IRON.lit, 1, down * 2);
        FP(g, x, y1 - 0.5, IRON.mid, 3, 1); FP(g, x + 0.5, y1, IRON.lit, 1, 2); FP(g, x + 0.5, y1 + 1, IRON.mid, 1, 1);   // spiked foot
      }
      for (let y = y1 - 10; y > gt.y; y -= 14) {
        FP(g, gt.x, y, IRON.dark, gt.w * 2, 4); FP(g, gt.x, y, IRON.mid, gt.w * 2, 3); FP(g, gt.x, y, IRON.lit, gt.w * 2, 1);
        for (let x = gt.x + 1.5; x < gt.x + gt.w - 1; x += 3) FP(g, x, y + 0.5, IRON.hi);   // rivets
      }
    }
    // shrines: a stone bowl; lit ones burn pale
    for (const s of world.shrines) {
      if (!vis(s.x, s.y)) continue;
      if (drawProp(g, s.lit ? 'shrine' : 'shrine_off', s.x, s.y)) continue;
      P(s.x - 7, s.y - 4, SC.stoneD, 14, 4); P(s.x - 6, s.y - 8, SC.stone, 12, 4); P(s.x - 6, s.y - 8, SC.stoneT, 12, 1);
      P(s.x - 2, s.y - 4, SC.stoneL, 4, 4);
      if (s.lit) {
        for (let i = 0; i < 6; i++) {
          const fx = s.x - 3 + i, h = 3 + Math.round(3 * Math.abs(Math.sin(t * 8 + i * 1.9)) + (i === 2 || i === 3 ? 3 : 0) + (s.glow || 0) * 6);
          for (let k = 0; k < h; k++) P(fx, s.y - 9 - k, k > h - 2 ? '#ffffff' : k > h / 2 ? '#d6ccff' : '#8c7cd8');
        }
      } else { P(s.x - 3, s.y - 9, '#3a2f45', 6, 1); }
    }
    // water: a dark surface with a moving glint
    for (const wt of dec.water || []) {
      if (!vis(wt.x, wt.y)) continue;
      FP(g, wt.x, wt.y, '#1d3a3a', 16, 6); FP(g, wt.x, wt.y + 1, '#264a48', 16, 1);
      for (let k = 0; k < 16; k++) FP(g, wt.x + k * 0.5, wt.y + (Math.sin(t * 2.2 + (wt.x + k * 0.5) * 0.6) > 0.3 ? 0 : 0.5), '#3e6a66');   // a small swell
      const gx = ((t * 6 + wt.x * 0.37) % 8); FP(g, wt.x + gx, wt.y, '#a8d0c8', 2, 1);
    }
    // candle flames
    this.candlePos = [];
    (dec.candles || []).forEach((cd, i) => {
      if (!vis(cd.x, cd.y)) return;
      if (!PROPS.ready) { const f = Math.sin(t * 11 + i * 2.1) > 0.3 ? 1 : 0; P(cd.x, cd.y - 7 - f, '#ffd38a', 1, 2); P(cd.x - 3, cd.y - 4, '#ffc070'); P(cd.x + 3, cd.y - 3, '#ffc070'); }
      this.candlePos.push({ x: cd.x, y: cd.y - 6, k: 0.8 + 0.2 * Math.sin(t * 9 + i) });
    });
    // a run's exit: a stone archway with the next biome's pale light beyond it
    const X = L.world || (L.join && L.join.out) ? null : L.exit;   // the open world has no portals      // no archway where the biome hands over through a join
    if (X && vis(X.x, X.y) && PROPS.ready) {
      drawProp(g, 'exit', X.x, X.y);
      for (let i = 0; i < 5; i++) {                                // motes drifting up through the light
        const ph = (t * 0.5 + i * 0.2) % 1;
        g.fillStyle = ph < 0.8 ? '#f0eaff' : '#b8a8e0'; g.fillRect(Math.round((X.x - 6 + ((i * 7) % 12)) * 2) / 2, Math.round((X.y - 2 - ph * 18) * 2) / 2, 0.5, 0.5);
      }
    } else if (X && vis(X.x, X.y)) {
      const x = Math.round(X.x), y = Math.round(X.y);
      P(x - 10, y - 30, SC.stoneD, 20, 30);                       // the frame
      P(x - 10, y - 30, SC.stoneT, 20, 1); P(x - 10, y - 30, SC.stoneL, 1, 30); P(x + 9, y - 30, SC.mortar, 1, 30);
      for (let k = 0; k < 26; k++) {                               // the opening, rounded at the top
        const half = k < 4 ? [2, 4, 5, 6][k] : 7, row = y - 27 + k;
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + k * 0.35);
        P(x - half, row, k < 8 ? '#8f86c4' : pulse > 0.7 ? '#6d64a6' : '#5a5290', half * 2, 1);
      }
      P(x - 1, y - 26, '#d8d2ff', 2, 20);                         // a seam of light
      for (let i = 0; i < 4; i++) {                                // motes drifting up through it
        const ph = (t * 0.6 + i * 0.25) % 1;
        P(x - 5 + ((i * 7) % 11), y - 2 - ph * 24, ph < 0.8 ? '#e8e4ff' : '#9a92d0');
      }
    }
    // relics: a bobbing iron emblem, only once its area is cleared
    for (const r of world.relics) {
      if (r.taken || !world.relicVisible(r) || !vis(r.x, r.y)) continue;
      const y = Math.round(r.y + Math.sin((r.t || 0) * 3) * 2);
      if (!drawProp(g, 'relic_' + r.kind, r.x, r.y + Math.sin((r.t || 0) * 3) * 2, 'center')) this.drawRelic(P, r.kind, Math.round(r.x), y, t);
    }
    // a chain ability waiting to be picked up: a heavy iron link, turning, haloed
    for (const pk of world.pickups || []) {
      if (!vis(pk.x, pk.y)) continue;
      const x = Math.round(pk.x), y = Math.round(pk.y), turn = Math.abs(Math.cos(t * 2.2));
      const rw = Math.max(1, Math.round(5 * turn)), rh = 7;
      g.globalAlpha = 0.35 + 0.15 * Math.sin(t * 5);
      g.drawImage(this.glowCool, x - 26, y - 26);
      g.globalAlpha = 1;
      for (let a = 0; a < 28; a++) {
        const q = (a / 28) * Math.PI * 2, px = x + Math.cos(q) * rw, py = y + Math.sin(q) * rh;
        P(Math.round(px), Math.round(py), Math.cos(q) < -0.2 ? '#fff4d6' : Math.sin(q) > 0.3 ? '#6e6a78' : '#c9c4d4');
      }
      for (let i = 0; i < 3; i++) { const ph = (t * 0.8 + i / 3) % 1; P(x - 4 + i * 4, Math.round(y + 8 - ph * 22), ph < 0.7 ? '#fff4d6' : '#c9b48a'); }
    }
    // doorway warnings: red eyes in the dark
    for (const [key, d] of Object.entries(L.doors || {})) {
      const k = world.doorFx[key] || 0;
      if (k <= 0) continue;
      const dx = d.side < 0 ? d.wall - 14 : d.wall + 2;
      if (Math.floor(t * 10) % 3 !== 0) { P(dx + 4, d.y - 13, '#ff4a40'); P(dx + 7, d.y - 13, '#ff4a40'); }
    }
  }

  // cracked bark (the open world): a split in the trunk, the bark around it splintered
  // and lifting at the edges, the wood inside paler, deep dark at the bottom of the split
  crackedBark(b) {
    const c = canvas(b.w * 2, b.h * 2), g = c.getContext('2d');
    const rnd = seeded(b.x * 7 + b.y);
    const P = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const BK = ['#1b302c', '#223b34', '#2a473d', '#335445', '#3e624f'];
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const k = Math.floor((Math.sin(y * 0.35 + x * 0.9) * 0.5 + 0.5) * 3 + rnd() * 1.5);
      // the panel's sides are ragged so it sits in the trunk, not on it
      const e = Math.min(x, c.width - 1 - x);
      if (e < 2 && rnd() < 0.55) continue;
      P(x, y, BK[Math.min(4, k)]);
    }
    let x = Math.floor(c.width / 2);
    for (let y = 1; y < c.height - 1; y++) {
      x += rnd() < 0.3 ? -1 : rnd() < 0.45 ? 1 : 0; x = Math.max(4, Math.min(c.width - 5, x));
      const wdt = 1 + (y > 6 && y < c.height - 6 ? 2 : 1);
      P(x - wdt, y, '#8fb39a'); P(x - wdt + 1, y, '#5d8470', wdt - 1, 1);       // pale split wood, lit edge
      P(x, y, '#070e0c', 2, 1);                                               // the dark of the split
      P(x + 2, y, '#10201b');
      if (rnd() < 0.08) { const dir = rnd() < 0.5 ? -1 : 1; for (let k = 1; k < 6; k++) P(x + dir * k, y + k, '#10201b'); }
    }
    return c;
  }

  crackedArt(b) {
    // built 1:1 at the fine density: blocks with lit tops, a jagged lit crack and dust in it
    const c = canvas(b.w * 2, b.h * 2), g = c.getContext('2d');
    const rnd = seeded(b.x * 7 + b.y);
    const P = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    P(0, 0, SC.mortar, c.width, c.height);
    for (let y = 0, row = 0; y < c.height; y += 13, row++) for (let x = row % 2 ? -8 : 0; x < c.width; x += 17) {
      const x0 = Math.max(0, x), w = Math.min(16, c.width - x0);
      P(x0, y, rnd() < 0.5 ? SC.stone : SC.speck, w, 12);
      P(x0, y, SC.stoneL, w, 1); P(x0, y, SC.stoneL, 1, 12); P(x0, y + 11, SC.stoneD, w, 1);
      if (rnd() < 0.4) P(x0 + 3 + Math.floor(rnd() * 8), y + 3 + Math.floor(rnd() * 6), SC.stoneD, 2, 1);
    }
    let x = Math.floor(c.width / 2);
    for (let y = 3; y < c.height - 3; y++) {
      x += rnd() < 0.3 ? -1 : rnd() < 0.45 ? 1 : 0; x = Math.max(3, Math.min(c.width - 4, x));
      P(x, y, '#050307'); P(x + 1, y, '#8e7a8c');
      if (rnd() < 0.06) { const dir = rnd() < 0.5 ? -1 : 1; for (let k = 1; k < 9; k++) P(x + dir * k, y + k, '#050307'); }
    }
    return c;
  }

  drawRelic(P, kind, x, y, t) {
    const glint = Math.floor(t * 4) % 6 === 0;
    if (kind === 'heart') {
      const rows = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
      rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === '#') P(x - 3 + i, y - 3 + j, j < 2 && i < 3 ? '#ff7a7a' : '#c43a4a'); }));
    } else if (kind === 'grip') {
      // an iron gauntlet closing on a link
      P(x - 3, y - 3, SC.iron, 6, 6); P(x - 3, y - 3, SC.ironL, 6, 1); P(x - 4, y - 1, SC.iron, 1, 3); P(x + 3, y - 4, SC.ironL, 1, 4);
      P(x - 1, y + 3, '#d8c8ff', 3, 2);
    } else {
      // three long links
      for (let i = 0; i < 3; i++) { P(x - 4 + i * 3, y - 4 + i * 3, SC.ironL, 3, 2); P(x - 3 + i * 3, y - 3 + i * 3, SC.ironD, 1, 1); }
    }
    if (glint) P(x + 3, y - 4, '#ffffff');
  }

  drawFront(g, world, t, cam, RS) {
    // motes drifting in the moonlight (screen space, parallax-free; the open world has its own)
    g.setTransform(RS, 0, 0, RS, 0, 0);
    if (world.level.world) this.motes = [];
    if (!this.motes) {
      const r = seeded(77);
      this.motes = Array.from({ length: 22 }, () => ({ x: r() * VW, y: r() * VH, s: 2 + r() * 6, p: r() * 10 }));
    }
    g.fillStyle = 'rgba(200,190,230,0.35)';
    for (const m of this.motes) {
      const x = ((m.x + t * m.s - cam.x * 0.3) % VW + VW) % VW, y = ((m.y + Math.sin(t * 0.7 + m.p) * 6 - t * m.s * 0.3 - cam.y * 0.3) % VH + VH * 4) % VH;
      g.fillRect(Math.round(x * 2) / 2, Math.round(y * 2) / 2, 0.5, 0.5);
    }
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    // secrets: their bark cover (painted into the terrain) fades away once the crack beside them breaks
    for (const S of world.level.secretArt || []) {
      const open = world.breakables.some((b) => b.broken && b.x + b.w >= S.x - 8 && b.x <= S.x + S.w + 8 && b.y + b.h >= S.y - 8 && b.y <= S.y + S.h + 8);
      if (!open || S.alpha <= 0) continue;
      // fade the bark out of the terrain itself over half a second
      S.alpha = Math.max(0, S.alpha - 1 / 30);
      const c = S.ctx; c.save(); c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = S.alpha > 0 ? 0.14 : 1; c.fillRect(S.X0, S.Y0, S.Wp, S.Hp); c.restore();
    }
    const L = world.level;
    const vis = (x, y, m = 60) => x > cam.x - m && x < cam.x + VW + m && y > cam.y - m && y < cam.y + VH + m;
    for (const b of L.decor.braziers || []) {
      if (!vis(b.x, b.y)) continue;
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.6 + i * 0.27) % 1;
        g.fillStyle = ph < 0.6 ? SC.warm : SC.warmD;
        g.fillRect(Math.round(b.x - 2 + Math.sin(t * 3 + i) * 4), Math.round(b.y - 12 - ph * 40), 1, 1);
      }
    }
    // lights (additive)
    g.globalCompositeOperation = 'lighter';
    for (const c of this.candlePos || []) { g.globalAlpha = 0.55 * c.k; g.drawImage(this.glowSmall, c.x - 18, c.y - 18); g.globalAlpha = 1; }
    for (const l of this.lanternPos || []) { g.drawImage(this.glowWarm, l.x - 42, l.y - 42); g.globalAlpha = l.flick; g.drawImage(this.glowSmall, l.x - 18, l.y - 18); g.globalAlpha = 1; }
    for (const b of L.decor.braziers || []) { if (!vis(b.x, b.y)) continue; g.globalAlpha = 0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 6.1); g.drawImage(this.glowWarm, b.x - 42, b.y - 52); g.globalAlpha = 1; }
    for (const s of world.shrines) { if (!s.lit || !vis(s.x, s.y)) continue; g.globalAlpha = 0.7 + 0.3 * Math.sin(t * 5) + (s.glow || 0); g.drawImage(this.glowCool, s.x - 26, s.y - 38); g.globalAlpha = 1; }
    for (const r of world.relics) { if (r.taken || !world.relicVisible(r) || !vis(r.x, r.y)) continue; g.globalAlpha = 0.6 + 0.3 * Math.sin(t * 4); g.drawImage(this.glowCool, r.x - 26, r.y - 26); g.globalAlpha = 1; }
    for (const [key, d] of Object.entries(L.doors || {})) {
      const k = world.doorFx[key] || 0;
      if (k <= 0) continue;
      const dx = d.side < 0 ? d.wall - 8 : d.wall + 8;
      g.globalAlpha = Math.min(1, k * 2); g.drawImage(this.glowRed, dx - 16, d.y - 28); g.globalAlpha = 1;
    }
    g.globalCompositeOperation = 'source-over';
    const sx = Math.max(0, Math.floor(cam.x) - 2), sy = Math.max(0, Math.floor(cam.y) - 2);
    const sw = Math.min(L.w - sx, VW + 6), sh = Math.min(L.h - sy, VH + 6);
    if (sw > 0 && sh > 0) g.drawImage(this.fg, sx, sy, sw, sh, sx, sy, sw, sh);
    // foreground architecture: pillars, wall ends and rock in front of the play
    if (this.fgArch) {
      const fx = Math.max(0, Math.floor(cam.x) - 2), fy = Math.max(0, Math.floor(cam.y) - 2);
      const fw = Math.min(L.w - fx, VW + 6), fh = Math.min(L.h - fy, VH + 6);
      if (fw > 0 && fh > 0) g.drawImage(this.fgArch, fx * 2, fy * 2, fw * 2, fh * 2, fx, fy, fw, fh);
    }
    // the open world's foreground pieces: dark reeds, ferns, posts in front of the play
    const art = ART[L.biome];
    if (L.fgSprites && art && art.man.fg) {
      for (const f of L.fgSprites) {
        const e = art.man.fg[f.kind], im = e && art.img[e.img];
        if (!im || !vis(f.x, f.y, 80)) continue;
        const w = e.w / 2, h = e.h / 2, x = Math.round((f.x - w / 2) * 2) / 2, y = Math.round((f.y - h + 1) * 2) / 2;
        if (!f.flip) g.drawImage(im, x, y, w, h);
        else { g.save(); g.translate(x + w, y); g.scale(-1, 1); g.drawImage(im, 0, 0, w, h); g.restore(); }
      }
    }
    if (this.layers) { this.layers.drawFront(g, cam, t); g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS); }
  }
}

// Silhouettes drawn in front of the playfield, at the same fine density as
// everything else: very dark stone with faint courses and a moonlit rim, so
// they read as near architecture and never as ground you can stand on.
function buildFgArch(L) {
  if (!L.fgShapes || !L.fgShapes.length) return null;
  const c = canvas(L.w * 2, L.h * 2), g = c.getContext('2d');
  const h2 = (x, y) => { let n = (x * 374761393 + y * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const F = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  for (const s of L.fgShapes) {
    const x0 = s.x * 2, y0 = s.y * 2, W = s.w * 2, H = s.h * 2;
    if (s.kind === 'rock') {
      // a ragged rock mass: noisy edges, darker toward the inside
      for (let y = 0; y < H; y += 2) {
        const inL = Math.floor(h2(y >> 2, 1) * 6), inR = Math.floor(h2(y >> 2, 2) * 6);
        F(x0 + inL, y0 + y, W - inL - inR, 2, '#0c0911');
        F(x0 + inL, y0 + y, 2, 2, '#231c2c');
      }
      continue;
    }
    // a pillar in front: the painted pillar as a dark silhouette (the moonlit edge of
    // its stones still catching), from a capital or its broken top down to its base
    if (s.kind === 'pillar' && PILLARS.ready) {
      const sp = PILLARS.man.pillars[1], im = PILLARS.img[1], cap = sp.tile[0], tile = sp.tile[1] - sp.tile[0], base = sp.h - sp.base;
      const t = canvas(sp.w, H), tg = t.getContext('2d');
      tg.drawImage(im, 0, 0, sp.w, cap, 0, 0, sp.w, cap);
      for (let y = cap; y < H - base; y += tile) tg.drawImage(im, 0, sp.tile[0], sp.w, Math.min(tile, H - base - y), 0, y, sp.w, Math.min(tile, H - base - y));
      tg.drawImage(im, 0, sp.base, sp.w, base, 0, H - base, sp.w, base);
      tg.globalCompositeOperation = 'source-atop'; tg.fillStyle = 'rgba(12,9,18,0.86)'; tg.fillRect(0, 0, sp.w, H);
      g.drawImage(t, Math.round(x0 + W / 2 - sp.cx), y0);
      continue;
    }
    // masonry: a pillar keeps a base and a capital; a wall end is a plain block
    F(x0, y0, W, H, '#0e0a14');
    for (let y = 0; y < H; y += 12) {
      F(x0, y0 + y, W, 1, '#17111f');
      const off = (y / 12) % 2 ? 9 : 0;
      for (let x = off; x < W; x += 18) F(x0 + x, y0 + y, 1, 12, '#17111f');
    }
    F(x0, y0, 2, H, '#2a2234');                    // moonlit edge
    F(x0 + W - 1, y0, 1, H, '#07050a');
    if (s.kind === 'pillar') {
      F(x0 - 3, y0, W + 6, 6, '#120e19'); F(x0 - 3, y0, W + 6, 1, '#2a2234');
      F(x0 - 3, y0 + H - 6, W + 6, 6, '#120e19'); F(x0 - 3, y0 + H - 6, W + 6, 1, '#2a2234');
    }
    if (s.kind === 'arch') {
      // a frame: the middle is cut out with a rounded top
      const r = Math.max(4, Math.floor(W / 2) - 10), cx = x0 + W / 2, top = y0 + 10 + r;
      g.save(); g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.arc(cx, top, r, Math.PI, 0); g.lineTo(cx + r, y0 + H); g.lineTo(cx - r, y0 + H); g.closePath(); g.fill();
      g.restore();
    }
  }
  return c;
}
