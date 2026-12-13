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
import { BACKDROP } from './backdrop-data.js';

export const SC = {
  sky: ['#1b1527', '#211a2e', '#282036', '#30273f', '#393048', '#433953', '#4e435f', '#5a4e6b', '#665a77', '#716585'],
  moon: '#eee2de', moonS: '#d6c8cc', moonD: '#c2b2bb', moonGlow: '#8c7d9c',
  cloud: '#4a3f5d', cloudL: '#5d5173', cloudMoon: '#8a7c98',
  far: '#3e3450', farL: '#4a3f5c', farWin: '#6b4a52',
  mid: '#2a2236', midL: '#352c43',
  fog: '#6a5c80',
  stone: '#2a2033', stoneD: '#1e1626', mortar: '#110c17', stoneL: '#3f3149', stoneT: '#5f4b63', speck: '#33283d', stoneH: '#7c6479',
  ivy: '#241c2c', ivyL: '#33293c', leaf: '#46384f', grass: '#a8909f', grassD: '#6a5468',
  fg: '#0d0912',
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
    this.backdrop = new Image();
    this.backdrop.src = BACKDROP;
    this.buildFog();
    this.buildArena(world);
    this.buildForeground();
    this.buildGlows();
    this.built = true;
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
    // Hand-shaded bricks: each brick gets its own tone, a lit top-left edge,
    // a shadowed bottom-right edge, the odd chipped corner, crack or missing
    // brick. Matches the chunky ruin stonework in the backdrop.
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
            if (roll < 0.025) {
              P(bx0, by0, '#0c0811', bx1 - bx0, by1 - by0);                 // missing brick
              P(bx0, by0, SC.stoneD, bx1 - bx0, 1);
            } else {
              const tone = roll < 0.3 ? SC.stone : roll < 0.55 ? SC.speck : roll < 0.8 ? SC.stoneD : roll < 0.9 ? '#251c2d' : SC.stone;
              P(bx0, by0, tone, bx1 - bx0, by1 - by0);
              if (rnd() < 0.7) P(bx0, by0, SC.stoneL, bx1 - bx0 - (rnd() < 0.5 ? 1 : 0), 1);   // lit top edge (not always)
              if (rnd() < 0.45) P(bx0, by0, SC.stoneL, 1, by1 - by0);                        // lit left edge
              P(bx0, by1 - 1, SC.stoneD, bx1 - bx0, 1);                     // shadowed bottom
              if (rnd() < 0.35) P(bx0 + 1 + Math.floor(rnd() * Math.max(1, bx1 - bx0 - 2)), by0 + 1 + Math.floor(rnd() * Math.max(1, by1 - by0 - 2)), SC.speck);
              if (rnd() < 0.25) P(bx1 - 1, by0, SC.mortar);                  // chipped corner
              if (rnd() < 0.12) {                                            // hairline crack
                let cx = bx0 + 2 + Math.floor(rnd() * Math.max(1, bx1 - bx0 - 4)), cy = by0 + 1;
                for (let k = 0; k < by1 - by0 - 1; k++) { P(cx, cy + k, SC.mortar); if (rnd() < 0.5) cx += rnd() < 0.5 ? 1 : -1; }
              }
              if (rnd() < 0.06) P(bx0 + 1, by0 + 1, SC.stoneH);              // a glint of moonlight
            }
          }
          x += bwi;
        }
      }
    };
    // pale grass tufts like the backdrop's
    const tuft = (x, y) => {
      const n = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const hgt = 2 + Math.floor(rnd() * 3);
        const lean = rnd() < 0.5 ? -1 : 1;
        for (let k = 0; k < hgt; k++) P(x + i * 2 - n + (k > hgt / 2 ? lean : 0), y - 1 - k, k > hgt - 2 ? SC.grass : SC.grassD);
      }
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
        bricks(x0, y0, x1 - x0, y1 - y0, 10, 6);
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
      bricks(x0, y0, x1 - x0, y1 - y0, s.mat === 'ground' ? 12 : 10, s.mat === 'ground' ? 7 : 5);
      // capstone: a lit, slightly lumpy top edge on walkable surfaces
      P(x0, s.y, SC.stoneT, x1 - x0, 1);
      P(x0, s.y + 1, SC.stoneL, x1 - x0, 1);
      for (let x = x0; x < x1; x++) { if (rnd() > 0.8) P(x, s.y + 2, SC.stoneL); if (rnd() > 0.93) P(x, s.y - 1, SC.stoneT, 1 + Math.floor(rnd() * 3), 1); }
      for (let x = x0 + 3; x < x1 - 3; x += 9 + Math.floor(rnd() * 20)) if (rnd() < 0.6) tuft(x, s.y);
      // crumbly ends on free-standing ledges and beams
      if (s.mat === 'ledge' || s.mat === 'beam') {
        const endX = s.x + s.w / 2 < W / 2 ? x1 - 1 : x0;
        const dir = s.x + s.w / 2 < W / 2 ? -1 : 1;
        for (let y = s.y; y < y1; y++) { const bite = Math.floor(rnd() * 3); for (let k = 0; k < bite; k++) g.clearRect(endX + dir * k, y, 1, 1); }
      }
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
    // grime: stone darkens toward the floor and under every overhang (ambient occlusion)
    const shade = (x0, y0, w, h, k) => tint(g, Math.max(0, x0), Math.max(0, y0), Math.min(W, x0 + w) - Math.max(0, x0), Math.min(H, y0 + h) - Math.max(0, y0), '#0a0610', k);
    shade(0, 150, WALL_L, GROUND_Y - 150, (x, y) => (y - 150) / (GROUND_Y - 150) * 0.45 * (g.getImageData ? 1 : 1));
    shade(WALL_R, 150, W - WALL_R, GROUND_Y - 150, (x, y) => (y - 150) / (GROUND_Y - 150) * 0.45);
    shade(0, GROUND_Y + 4, W, H - GROUND_Y - 4, (x, y) => Math.min(0.55, (y - GROUND_Y) / 40));
    for (const sld of world.staticSolids) {
      if (sld.mat !== 'ledge' && sld.mat !== 'beam') continue;
      // the wall just under a ledge sits in its shadow
      const tx = sld.x < W / 2 ? 0 : WALL_R, tw = sld.x < W / 2 ? WALL_L : W - WALL_R;
      shade(tx, sld.y + sld.h, tw, 14, (x, y) => 0.5 * (1 - (y - sld.y - sld.h) / 14));
    }
    // ivy creeping down the tower faces
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const fx = side < 0 ? WALL_L - 2 - Math.floor(rnd() * 10) : WALL_R + 1 + Math.floor(rnd() * 10);
        const fy = 20 + Math.floor(rnd() * 180), L = 10 + Math.floor(rnd() * 26);
        let vx = fx;
        for (let j = 0; j < L; j++) {
          P(vx, fy + j, j % 3 ? SC.ivy : SC.ivyL);
          if (rnd() < 0.3) P(vx + (rnd() < 0.5 ? -1 : 1), fy + j, SC.leaf);
          if (rnd() < 0.15) vx += rnd() < 0.5 ? -1 : 1;
        }
      }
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
    g.fillStyle = '#16101d'; g.fillRect(0, 0, W, H);
    // the backdrop drifts a few pixels against the hero for depth
    if (this.backdrop.complete) g.drawImage(this.backdrop, Math.round(-10 - px * 0.035), Math.round(-6 - py * 0.03));
    // a slow fog band drifting through the lower backdrop
    const fa = (t * 6) % (W * 2);
    g.globalAlpha = 0.55;
    g.drawImage(this.fogA, Math.round(-fa), 172); g.drawImage(this.fogA, Math.round(W * 2 - fa), 172);
    g.globalAlpha = 1;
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
