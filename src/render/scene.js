// The Moonlit Keep: everything that isn't a character.
// Built after art/reference/world-mood-target.png, simplified: cool violet
// moonlight, layered castle silhouettes in fog, chunky stone, red banners,
// warm lantern light used sparingly.
//
// Layers (back to front):
//   sky + moon + stars        (static, tiny parallax)
//   clouds                    (drift)
//   far castle + aqueduct     (parallax 2%)
//   fog A                     (drift)
//   mid ruins                 (parallax 5%)
//   fog B (low)
//   arena stone + decor       (static, pre-rendered)
//   [entities drawn by Renderer]
//   foreground foliage, lights, vignette
import { W, H, GROUND_Y, WALL_L, WALL_R, PIT } from '../game/arena.js';

export const SC = {
  sky: ['#1b1527', '#211a2e', '#282036', '#30273f', '#393048', '#433953', '#4e435f', '#5a4e6b', '#665a77', '#716585'],
  moon: '#eee2de', moonS: '#d6c8cc', moonD: '#c2b2bb', moonGlow: '#8c7d9c',
  cloud: '#4a3f5d', cloudL: '#5d5173', cloudMoon: '#8a7c98',
  far: '#3e3450', farL: '#4a3f5c', farWin: '#6b4a52',
  mid: '#2a2236', midL: '#352c43',
  fog: '#6a5c80',
  stone: '#3a3042', stoneD: '#2a2231', mortar: '#211a27', stoneL: '#55485c', stoneT: '#796a80', speck: '#463b4f',
  ivy: '#2a2633', ivyL: '#3a3446', leaf: '#46405a',
  fg: '#120e17',
  banner: '#6a1c28', bannerL: '#8c2a38', bannerD: '#4a1018', emblem: '#d8b0a4',
  iron: '#7a7282', ironL: '#b6aebd', ironD: '#3a3341',
  warm: '#ffcf8a', warmD: '#e08a4a',
};

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Dithered blend of a colour into an area, k(x,y) in 0..1.
function tint(g, x0, y0, w, h, color, kfn) {
  const img = g.getImageData(x0, y0, w, h), c = hex(color);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = kfn(x + x0, y + y0);
    if (k <= 0) continue;
    // ordered dither so blends stay pixel-crisp
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] / 16;
    const kk = k > bayer * 0.6 + 0.2 ? Math.min(1, k * 1.2) : k * 0.5;
    const p = (y * w + x) * 4;
    img.data[p] += (c[0] - img.data[p]) * kk; img.data[p + 1] += (c[1] - img.data[p + 1]) * kk; img.data[p + 2] += (c[2] - img.data[p + 2]) * kk;
  }
  g.putImageData(img, x0, y0);
}

export class Scene {
  constructor() { this.built = false; this.t = 0; }

  build(world) {
    this.world = world;
    this.buildSky();
    this.buildClouds();
    this.buildFar();
    this.buildMid();
    this.buildFog();
    this.buildArena(world);
    this.buildForeground();
    this.buildGlows();
    this.built = true;
  }

  // ---------------- sky & moon ----------------
  buildSky() {
    const c = canvas(W + 16, H), g = c.getContext('2d', { willReadFrequently: true });
    const n = SC.sky.length;
    for (let y = 0; y < H; y++) {
      const f = Math.min(n - 1.001, (y / 230) * (n - 1));
      const i = Math.floor(f), t = f - i;
      for (let x = 0; x < c.width; x++) {
        const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] / 16;
        g.fillStyle = SC.sky[t > bayer ? i + 1 : i];
        g.fillRect(x, y, 1, 1);
      }
    }
    const rnd = seeded(3);
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(rnd() * c.width), y = Math.floor(rnd() * 120);
      g.fillStyle = rnd() > 0.85 ? '#b8acc8' : '#7d7192'; g.fillRect(x, y, 1, 1);
    }
    // moon: big and pale, the scene's key light
    const mx = 368, my = 60, r = 30;
    tint(g, mx - 80, my - 80, 160, 160, SC.moonGlow, (x, y) => { const d = Math.hypot(x - mx, y - my); return d < r ? 0 : Math.max(0, 1 - (d - r) / 70) * 0.5; });
    const rm = seeded(9);
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d > r) continue;
      let col = SC.moon;
      if (x + y > r * 0.9) col = SC.moonS;        // soft shading bottom-right
      if (d > r - 1.2) col = SC.moonS;
      g.fillStyle = col; g.fillRect(mx + x, my + y, 1, 1);
    }
    // soft maria (dark seas) instead of crater rings: a few dithered patches
    for (let i = 0; i < 6; i++) {
      const a = rm() * Math.PI * 2, rr = rm() * (r - 10), cr = 4 + rm() * 7;
      const cx = mx + Math.cos(a) * rr, cy = my + Math.sin(a) * rr;
      for (let y = -cr; y <= cr; y++) for (let x = -cr; x <= cr; x++) {
        const d = Math.hypot(x, y) / cr;
        const px = Math.round(cx + x), py = Math.round(cy + y);
        if (d > 1 || Math.hypot(px - mx, py - my) > r - 2) continue;
        if (d > 0.6 && ((px + py) & 1)) continue;          // dithered edge
        g.fillStyle = d < 0.5 ? SC.moonD : SC.moonS;
        g.fillRect(px, py, 1, 1);
      }
    }
    this.sky = c;
  }

  buildClouds() {
    const c = canvas(W * 2, 140), g = c.getContext('2d');
    const rnd = seeded(21);
    const puff = (x, y, w, h, col) => {
      for (let i = 0; i < w; i += 3) {
        const hh = Math.round(h * (0.4 + 0.6 * Math.sin((i / w) * Math.PI)) + rnd() * 2);
        g.fillStyle = col; g.fillRect(x + i, y + h - hh, 4, hh);
      }
    };
    for (let k = 0; k < 9; k++) {
      const x = Math.floor(rnd() * W * 2), y = 30 + Math.floor(rnd() * 80), w = 40 + Math.floor(rnd() * 70), h = 6 + Math.floor(rnd() * 8);
      puff(x, y, w, h, SC.cloud);
      puff(x + 6, y - 3, w - 12, h - 2, SC.cloudL);
      if (x + w > W * 2) { puff(x - W * 2, y, w, h, SC.cloud); puff(x + 6 - W * 2, y - 3, w - 12, h - 2, SC.cloudL); }
    }
    this.clouds = c;
  }

  // far castle with spires and the long aqueduct
  buildFar() {
    const c = canvas(W + 32, H), g = c.getContext('2d', { willReadFrequently: true });
    const rnd = seeded(5);
    g.fillStyle = SC.far;
    // aqueduct across the whole view
    const ay = 160;
    g.fillRect(0, ay, c.width, 8);
    for (let x = -10; x < c.width; x += 38) {
      g.fillRect(x, ay + 8, 8, H);
      for (let i = 0; i < 30; i++) {
        const t = (i / 30) * Math.PI, yy = ay + 8 + (1 - Math.sin(t)) * 0 + Math.sin(t) * 14;
        g.fillRect(x + 8 + i, ay + 8, 1, Math.max(0, 14 - Math.sin(t) * 14 + 1));
        void yy;
      }
    }
    // balustrade on the aqueduct
    for (let x = 0; x < c.width; x += 3) g.fillRect(x, ay - 3, 1, 3);
    g.fillRect(0, ay - 4, c.width, 1);
    // the castle: a cluster of spires, centred a little right of the moon
    const cx = 300;
    const block = (x, y, w, h) => g.fillRect(x, y, w, h);
    block(cx - 60, 110, 120, 60);
    block(cx - 30, 80, 60, 40);
    block(cx - 12, 46, 24, 40);
    const spire = (x, y, w, h) => { for (let i = 0; i < h; i++) { const ww = Math.max(1, Math.round(w * (1 - i / h))); g.fillRect(x + Math.round((w - ww) / 2), y - i, ww, 1); } };
    spire(cx - 12, 46, 24, 26);
    spire(cx - 34, 80, 12, 18); spire(cx + 22, 80, 12, 18);
    spire(cx - 60, 110, 14, 16); spire(cx + 46, 110, 14, 16);
    block(cx - 6, 18, 2, 6);
    // side towers
    for (const tx of [cx - 110, cx + 86]) { block(tx, 100, 22, 70); spire(tx, 100, 22, 20); }
    // battlements
    for (let x = cx - 60; x < cx + 60; x += 4) block(x, 106, 2, 4);
    // a few dim warm windows
    g.fillStyle = SC.farWin;
    for (let i = 0; i < 9; i++) g.fillRect(cx - 50 + Math.floor(rnd() * 100), 90 + Math.floor(rnd() * 60), 1, 2);
    // lit edge from the moon (left side of shapes facing the moon is lit)
    this.far = c;
  }

  buildMid() {
    const c = canvas(W + 64, H), g = c.getContext('2d');
    g.fillStyle = SC.mid;
    // broken arches marching across low in the background
    for (let x = 40; x < c.width; x += 110) {
      const top = 176 + ((x * 7) % 13);
      g.fillRect(x, top, 10, H);
      g.fillRect(x + 70, top + 4, 10, H);
      for (let i = 0; i <= 80; i++) {
        const t = (i / 80) * Math.PI;
        if (i > 56 && (x / 110) % 2 === 1) break; // some are broken
        g.fillRect(x + i, Math.floor(top - Math.sin(t) * 22), 1, 7);
      }
    }
    g.fillStyle = SC.midL;
    for (let x = 40; x < c.width; x += 110) g.fillRect(x, 176 + ((x * 7) % 13), 1, H);
    this.mid = c;
  }

  buildFog() {
    const mk = (h, density) => {
      const c = canvas(W * 2, h), g = c.getContext('2d', { willReadFrequently: true });
      tint(g, 0, 0, c.width, h, SC.fog, (x, y) => {
        const band = Math.sin((y / h) * Math.PI);
        const wave = 0.6 + 0.4 * Math.sin(x / 37) * Math.sin(x / 91 + 1);
        return band * wave * density;
      });
      return c;
    };
    this.fogA = mk(60, 0.55);
    this.fogB = mk(40, 0.35);
  }

  // ---------------- arena stone + decor (static) ----------------
  buildArena(world) {
    const c = canvas(W, H), g = c.getContext('2d');
    const rnd = seeded(11);
    const P = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), w, h); };
    const bricks = (x0, y0, w, h, bw, bh, ox = 0) => {
      P(x0, y0, SC.stone, w, h);
      for (let y = 0; y < h; y++) {
        const row = Math.floor((y + oyOf(y0)) / bh);
        if ((y + oyOf(y0)) % bh === 0) { P(x0, y0 + y, SC.mortar, w, 1); continue; }
        const off = (row % 2) * Math.floor(bw / 2) + ox;
        for (let x = 0; x < w; x++) if ((x + off) % bw === 0) P(x0 + x, y0 + y, SC.mortar);
      }
      for (let i = 0; i < (w * h) / 30; i++) P(x0 + Math.floor(rnd() * w), y0 + Math.floor(rnd() * h), rnd() > 0.5 ? SC.speck : SC.stoneD);
      // chipped brick faces: a lighter pixel at the top-left of some bricks
      for (let i = 0; i < (w * h) / 90; i++) P(x0 + Math.floor(rnd() * w), y0 + Math.floor(rnd() * h), SC.stoneL);
    };
    const oyOf = () => 0;
    const trim = (x0, x1, y) => {
      // hanging stalactite trim under beams and balconies (from the reference)
      for (let x = x0; x < x1; x += 1 + Math.floor(rnd() * 3)) {
        const d = rnd() < 0.18 ? 3 + Math.floor(rnd() * 5) : Math.floor(rnd() * 3);
        P(x, y, SC.stoneD, 2, d);
        if (d > 3) P(x, y + d, SC.mortar, 1, 1);
      }
    };
    const ivy = (x0, x1, y, hang) => {
      for (let x = x0; x < x1; x++) {
        if (rnd() < 0.45) P(x, y - 1 - Math.floor(rnd() * 2), rnd() > 0.5 ? SC.ivy : SC.ivyL);
        if (hang && rnd() < 0.12) {
          const L = 3 + Math.floor(rnd() * hang);
          for (let k = 0; k < L; k++) P(x + (k % 3 === 2 ? 1 : 0), y + k, k % 2 ? SC.ivyL : SC.ivy);
          P(x - 1, y + L - 1, SC.leaf);
        }
      }
    };

    for (const s of world.staticSolids) {
      if (s.mat === 'bound') continue;
      const x0 = Math.max(0, s.x), x1 = Math.min(W, s.x + s.w), y0 = Math.max(0, s.y), y1 = Math.min(H, s.y + s.h);
      if (x1 <= x0 || y1 <= y0) continue;
      if (s.mat === 'pitfloor') { P(x0, y0, '#140f18', x1 - x0, y1 - y0); continue; }
      if (s.mat === 'tower') {
        bricks(x0, y0, x1 - x0, y1 - y0, 12, 8);
        const face = s.side < 0 ? x1 - 1 : x0;
        P(face, y0, SC.stoneL, 1, y1 - y0);                       // moonlit inner edge
        P(s.side < 0 ? x1 - 2 : x0 + 1, y0, SC.stone, 1, y1 - y0);
        // arrow-slit windows high up
        for (const wy of [12, 98]) P((x0 + x1) / 2 - 1, wy, '#0e0a12', 3, 10);
        // chunky edge stones sticking out of the face
        for (let y = 60; y < GROUND_Y; y += 17 + Math.floor(rnd() * 12)) P(s.side < 0 ? x1 - 1 : x0 - 1, y, SC.stoneT, 2, 5);
        continue;
      }
      if (s.mat === 'aqueduct') {
        bricks(x0, y0, x1 - x0, y1 - y0, 14, 8);
        // the broken underside of the span: a jagged arch remnant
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
      bricks(x0, y0, x1 - x0, y1 - y0, s.mat === 'ground' ? 16 : 12, s.mat === 'ground' ? 8 : 6);
      // lit top edge on walkable surfaces
      P(x0, s.y, SC.stoneT, x1 - x0, 1);
      P(x0, s.y + 1, SC.stoneL, x1 - x0, 1);
      for (let x = x0; x < x1; x++) if (rnd() > 0.8) P(x, s.y + 2, SC.stoneL);
      if (s.mat === 'ledge' || s.mat === 'beam') {
        P(x0, y1 - 1, SC.stoneD, x1 - x0, 1);
        trim(x0 + 2, x1 - 2, y1);
        // end cap / corbel
        const endX = s.x < W / 2 ? x1 - 3 : x0;
        P(endX, s.y - 1, SC.stoneT, 3, s.h + 1);
        ivy(x0, x1, s.y, s.mat === 'beam' ? 10 : 6);
      }
      if (s.mat === 'ground') ivy(x0 + 4, x1 - 4, s.y, 0);
    }

    // doorways in the tower faces (enemies step out of the dark)
    for (const key of Object.keys(world.arena.doors)) {
      const d = world.arena.doors[key];
      const dx = d.side < 0 ? WALL_L - 14 : WALL_R + 2, top = d.y - 24;
      P(dx - 1, top - 1, SC.stoneT, 14, 1);
      for (let y = 0; y < 24; y++) {
        const inset = y < 5 ? [5, 3, 2, 1, 0][y] : 0;
        P(dx + inset, top + y, '#0b080e', 12 - inset * 2, 1);
      }
      P(dx - 1, top, SC.stoneL, 1, 24); P(dx + 12, top, SC.stoneD, 1, 24);
    }

    // spike pit
    const sp = world.spikes;
    P(sp.x, sp.y + sp.h - 2, '#3a1018', sp.w, 2);
    for (let x = sp.x + 1; x < sp.x + sp.w - 3; x += 5) {
      for (let k = 0; k < sp.h; k++) {
        const half = Math.floor((k / sp.h) * 2.5);
        P(x + 2 - half, sp.y + k, k < 2 ? '#b0303c' : k < 4 ? SC.ironL : SC.iron, half * 2 + 1, 1);
      }
    }
    // rubble along the floor
    for (let i = 0; i < 14; i++) {
      const rx = WALL_L + 6 + Math.floor(rnd() * (WALL_R - WALL_L - 12));
      if (rx > PIT.x - 6 && rx < PIT.x + PIT.w + 6) continue;
      const rw = 2 + Math.floor(rnd() * 4), rh = 1 + Math.floor(rnd() * 2);
      P(rx, GROUND_Y - rh, SC.stone, rw, rh); P(rx, GROUND_Y - rh, SC.stoneL, rw, 1);
    }
    const dec = world.arena.decor;
    // statue on the right balcony: a hooded figure leaning on a spear
    { const s = dec.statue, x = s.x - 7, y = s.y;
      P(x + 1, y - 4, SC.stoneD, 12, 4);                     // plinth
      P(x + 2, y - 26, SC.stone, 10, 22);                    // robe
      P(x + 3, y - 32, SC.stone, 7, 7); P(x + 4, y - 33, SC.stone, 5, 1);   // hood
      P(x + 5, y - 30, '#0e0a12', 3, 3);                     // face shadow
      P(x + 2, y - 26, SC.stoneL, 1, 22); P(x + 3, y - 32, SC.stoneL, 1, 6);
      P(x + 11, y - 40, SC.iron, 1, 38); P(x + 10, y - 43, SC.ironL, 3, 3); // spear
      P(x + 3, y - 18, SC.stoneD, 8, 1); P(x + 4, y - 10, SC.stoneD, 7, 1); }
    // brazier bowl (flame is animated, drawn per frame)
    { const b = dec.brazier; P(b.x - 5, b.y - 6, SC.ironD, 10, 3); P(b.x - 4, b.y - 3, SC.ironD, 1, 3); P(b.x + 3, b.y - 3, SC.ironD, 1, 3); P(b.x - 5, b.y - 6, SC.iron, 10, 1); }
    // banners hanging from the beams: torn deep red cloth with a star emblem
    for (const b of dec.banners) {
      const x = b.x - 7;
      P(x - 1, b.y, SC.ironD, 16, 2);
      for (let y = 0; y < b.h; y++) {
        const tear = y > b.h - 6 ? [0, 2, 4, 6, 8, 10, 12].filter((tx) => rnd() < (y - (b.h - 6)) / 6) : [];
        for (let xx = 0; xx < 14; xx++) {
          if (tear.includes(xx)) continue;
          P(x + xx, b.y + 2 + y, xx === 0 ? SC.bannerL : xx === 13 ? SC.bannerD : (xx + y) % 9 === 0 ? SC.bannerD : SC.banner);
        }
      }
      const ex = x + 7, ey = b.y + 16;
      P(ex, ey - 5, SC.emblem, 1, 11); P(ex - 5, ey, SC.emblem, 11, 1);
      P(ex - 2, ey - 2, SC.emblem, 5, 5); P(ex - 1, ey - 1, SC.banner, 3, 3); P(ex, ey, SC.emblem);
    }
    this.arena = c;
  }

  buildForeground() {
    // dark foliage silhouettes in the bottom corners, like the reference
    const c = canvas(W, H), g = c.getContext('2d');
    const rnd = seeded(31);
    const leafCluster = (cx, cy, r, n) => {
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
        const x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d * 0.8);
        g.fillStyle = rnd() > 0.82 ? '#1e1826' : SC.fg;
        g.fillRect(x, y, 3, 2); g.fillRect(x + 1, y - 1, 1, 1);
      }
    };
    leafCluster(10, 258, 26, 220);
    leafCluster(470, 262, 22, 180);
    leafCluster(36, 270, 14, 60);
    // a few hanging vines from the very top corners
    for (const vx of [6, 473]) {
      const L = 18 + Math.floor(rnd() * 30);
      for (let k = 0; k < L; k++) { g.fillStyle = SC.fg; g.fillRect(vx + (k % 5 === 4 ? 1 : 0), k, 1, 1); if (k % 4 === 0) g.fillRect(vx - 1, k, 3, 1); }
    }
    this.fg = c;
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
  }

  // ---------------- per frame ----------------
  drawBack(g, world, t, cam, RS = 1) {
    if (!this.built) this.build(world);
    const hero = world.hero.body;
    const px = (hero.x - W / 2), py = (hero.y - H / 2);
    g.setTransform(RS, 0, 0, RS, 0, 0);
    g.drawImage(this.sky, Math.round(-8 - px * 0.01), 0);
    const cx = (t * 3) % (W * 2);
    g.drawImage(this.clouds, Math.round(-cx), 0); g.drawImage(this.clouds, Math.round(W * 2 - cx), 0);
    g.drawImage(this.far, Math.round(-16 - px * 0.025), Math.round(-py * 0.01));
    const fa = (t * 5) % (W * 2);
    g.drawImage(this.fogA, Math.round(-fa), 150); g.drawImage(this.fogA, Math.round(W * 2 - fa), 150);
    g.drawImage(this.mid, Math.round(-32 - px * 0.06), Math.round(-py * 0.02));
    const fb = (t * 9) % (W * 2);
    g.drawImage(this.fogB, Math.round(-fb), 200); g.drawImage(this.fogB, Math.round(W * 2 - fb), 200);
    g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
    g.drawImage(this.arena, 0, 0);
    this.drawAnimatedDecor(g, world, t);
  }

  drawAnimatedDecor(g, world, t) {
    const P = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), w, h); };
    const dec = world.arena.decor;
    // hanging chains and lanterns sway a little
    const sway = (x, top, len, phase) => {
      let px = x, py = top;
      for (let k = 0; k < len; k += 2) {
        const off = Math.sin(t * 1.3 + phase) * (k / len) * 2;
        px = x + off; py = top + k;
        P(px, py, k % 4 ? SC.iron : SC.ironD);
      }
      return { x: px, y: py };
    };
    dec.hangingChains.forEach((c, i) => sway(c.x, c.top, c.len, i));
    this.lanternPos = dec.lanterns.map((l, i) => {
      const end = sway(l.x, l.top, l.len, i * 1.7 + 0.5);
      const x = Math.round(end.x), y = Math.round(end.y);
      P(x - 3, y + 1, SC.ironD, 7, 1); P(x - 2, y + 2, SC.ironD, 5, 7); P(x - 3, y + 9, SC.ironD, 7, 1);
      const flick = 0.85 + 0.15 * Math.sin(t * 13 + i) * Math.sin(t * 7.3 + i * 2);
      P(x - 1, y + 3, flick > 0.92 ? '#fff0c8' : SC.warm, 3, 5);
      P(x, y + 4, '#fff6dc', 1, 2);
      return { x, y: y + 5, flick };
    });
    // brazier flame
    const b = dec.brazier;
    for (let i = 0; i < 7; i++) {
      const fx = b.x - 3 + i, h = 3 + Math.round(3 * Math.abs(Math.sin(t * 9 + i * 1.7)) + (i === 3 ? 3 : 0));
      for (let k = 0; k < h; k++) P(fx, b.y - 7 - k, k > h - 2 ? '#ffe9b0' : k > h / 2 ? SC.warm : SC.warmD);
    }
    // ring support chains (visual): from beam / aqueduct down to each ring
    for (const r of world.rings) {
      for (let y = r.hangFrom; y < r.y - r.r; y += 2) P(r.x, y, (y / 2) % 2 ? SC.iron : SC.ironD);
    }
    // doorway warnings: red eyes in the dark
    for (const key of Object.keys(world.arena.doors)) {
      const k = world.doorFx[key] || 0;
      if (k <= 0) continue;
      const d = world.arena.doors[key];
      const dx = d.side < 0 ? WALL_L - 14 : WALL_R + 2;
      const on = Math.floor(t * 10) % 3 !== 0;
      if (on) { P(dx + 4, d.y - 13, '#ff4a40'); P(dx + 7, d.y - 13, '#ff4a40'); }
    }
  }

  drawFront(g, world, t, cam, RS = 1) {
    // embers from the brazier and drifting motes in the moonlight
    if (!this.motes) {
      const r = seeded(77);
      this.motes = Array.from({ length: 24 }, () => ({ x: r() * W, y: r() * H, s: 2 + r() * 6, p: r() * 10 }));
    }
    for (const m of this.motes) {
      const x = (m.x + t * m.s) % W, y = (m.y + Math.sin(t * 0.7 + m.p) * 6 - t * m.s * 0.3 + H * 4) % H;
      g.fillStyle = 'rgba(200,190,230,0.35)'; g.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
    const b = world.arena.decor.brazier;
    for (let i = 0; i < 4; i++) {
      const ph = (t * 0.6 + i * 0.27) % 1;
      g.fillStyle = ph < 0.6 ? SC.warm : SC.warmD;
      g.fillRect(Math.round(b.x - 2 + Math.sin(t * 3 + i) * 4), Math.round(b.y - 12 - ph * 40), 1, 1);
    }
    // lights (additive)
    g.globalCompositeOperation = 'lighter';
    for (const l of this.lanternPos || []) g.drawImage(this.glowWarm, l.x - 42, l.y - 42), g.globalAlpha = l.flick, g.drawImage(this.glowSmall, l.x - 18, l.y - 18), g.globalAlpha = 1;
    const bf = 0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 6.1);
    g.globalAlpha = bf; g.drawImage(this.glowWarm, b.x - 42, b.y - 52); g.globalAlpha = 1;
    for (const key of Object.keys(world.arena.doors)) {
      const k = world.doorFx[key] || 0;
      if (k <= 0) continue;
      const d = world.arena.doors[key];
      const dx = d.side < 0 ? WALL_L - 8 : WALL_R + 8;
      g.globalAlpha = Math.min(1, k * 2); g.drawImage(this.glowRed, dx - 16, d.y - 28); g.globalAlpha = 1;
    }
    g.globalCompositeOperation = 'source-over';
    g.setTransform(RS, 0, 0, RS, 0, 0);
    g.drawImage(this.fg, 0, 0);
  }
}
