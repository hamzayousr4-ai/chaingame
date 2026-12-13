// Draws the world into a 480x270 canvas. Everything snaps to whole pixels.
import { W, H, GROUND_Y } from '../game/arena.js';
import { PAL, heroPixels, gruntPixels, bladeFor } from './sprites.js';
import { CFG } from '../game/config.js';

const HERO_PX = heroPixels();
const GRUNT_PX = [gruntPixels(0), gruntPixels(1)];

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export class Renderer {
  constructor(canvas) {
    this.c = canvas; this.c.width = W; this.c.height = H;
    this.g = canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
    this.bg = null; this.static = null;
  }

  // ---------- pre-rendered layers ----------
  buildBackground() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const rnd = seeded(7);
    // dusk sky: banded with checker dithering between bands
    const stops = ['#0d090f', '#130c15', '#1a101b', '#22131f', '#2c1823', '#381d27', '#45232b', '#55292f', '#653234'];
    const bandH = 24;
    for (let y = 0; y < H; y++) {
      const f = Math.min(stops.length - 1.001, y / bandH);
      const i = Math.floor(f), t = f - i;
      for (let x = 0; x < W; x++) {
        const useNext = t > 0.5 ? ((x + y) % 2 === 0 || t > 0.8) : t > 0.3 && (x + y) % 4 === 0;
        g.fillStyle = stops[useNext ? i + 1 : i];
        g.fillRect(x, y, 1, 1);
      }
    }
    // low sun glow behind the ruins
    const img = g.getImageData(0, 0, W, H);
    const glow = hex('#8a4438');
    for (let y = 120; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot((x - 150) / 1.6, y - 222);
      let k = Math.max(0, 1 - d / 110);
      k = k * k * 0.55;
      if (((x * 7 + y * 13) % 5) / 5 > k * 4) continue;
      const p = (y * W + x) * 4;
      img.data[p] += (glow[0] - img.data[p]) * k; img.data[p + 1] += (glow[1] - img.data[p + 1]) * k; img.data[p + 2] += (glow[2] - img.data[p + 2]) * k;
    }
    g.putImageData(img, 0, 0);
    // a few stars
    g.fillStyle = '#4a3a48';
    for (let i = 0; i < 40; i++) g.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * 90), 1, 1);
    // far castle ruins
    const far = '#22141c';
    g.fillStyle = far;
    let x = -10;
    while (x < W) {
      const w = 18 + Math.floor(rnd() * 34);
      const top = 150 + Math.floor(rnd() * 40);
      g.fillRect(x, top, w, H - top);
      // battlements
      for (let bx = x; bx < x + w - 2; bx += 4) if (rnd() > 0.35) g.fillRect(bx, top - 3, 2, 3);
      // occasional tower
      if (rnd() > 0.6) {
        const tw = 10 + Math.floor(rnd() * 8), tx = x + Math.floor(rnd() * Math.max(1, w - tw));
        const tt = top - 26 - Math.floor(rnd() * 34);
        g.fillRect(tx, tt, tw, top - tt);
        for (let bx = tx; bx < tx + tw - 1; bx += 3) if (rnd() > 0.3) g.fillRect(bx, tt - 2, 2, 2);
        if (rnd() > 0.4) { g.fillStyle = '#5a3036'; g.fillRect(tx + Math.floor(tw / 2) - 1, tt + 8, 2, 4); g.fillStyle = far; }
      }
      x += w + Math.floor(rnd() * 10) - 4;
    }
    // nearer broken arches
    const mid = '#170d13';
    g.fillStyle = mid;
    for (let ax = 10; ax < W; ax += 92) {
      const top = 168 + Math.floor(rnd() * 14);
      const aw = 60, pw = 10;
      g.fillRect(ax, top, pw, H - top);
      g.fillRect(ax + aw, top + 6, pw, H - top);
      // arch curve (broken on one side sometimes)
      const broken = rnd() > 0.5;
      for (let i = 0; i <= aw + pw; i++) {
        const t = (i / (aw + pw)) * Math.PI;
        const yy = top - Math.sin(t) * 18;
        if (broken && i > (aw + pw) * 0.6) break;
        g.fillRect(ax + i, Math.floor(yy), 1, 6);
      }
    }
    // fog band
    const fog = hex('#3a2530');
    const fimg = g.getImageData(0, 200, W, 40);
    for (let y = 0; y < 40; y++) for (let xx = 0; xx < W; xx++) {
      const k = Math.sin((y / 40) * Math.PI) * 0.5;
      if (((xx + y * 3) % 4) / 4 > k * 1.6) continue;
      const p = (y * W + xx) * 4;
      fimg.data[p] += (fog[0] - fimg.data[p]) * k; fimg.data[p + 1] += (fog[1] - fimg.data[p + 1]) * k; fimg.data[p + 2] += (fog[2] - fimg.data[p + 2]) * k;
    }
    g.putImageData(fimg, 0, 200);
    this.bg = c;
  }

  buildStatic(world) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const rnd = seeded(11);
    const stone = { base: '#3b2e36', dark: '#2a2027', mortar: '#241b22', light: '#5c4a55', top: '#7a6670', speck: '#4d3d46' };
    for (const s of world.staticSolids) {
      if (s.mat === 'bound') continue;
      const x0 = Math.max(0, s.x), x1 = Math.min(W, s.x + s.w), y0 = Math.max(0, s.y), y1 = Math.min(H, s.y + s.h);
      if (s.mat === 'pitfloor') { g.fillStyle = '#140e12'; g.fillRect(x0, y0, x1 - x0, y1 - y0); continue; }
      g.fillStyle = stone.base; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      const bw = s.mat === 'pillar' ? 10 : s.mat === 'wall' ? 20 : 16, bh = s.mat === 'wall' ? 10 : 8;
      g.fillStyle = stone.mortar;
      for (let y = y0; y < y1; y++) {
        const row = Math.floor((y - s.y) / bh);
        if ((y - s.y) % bh === 0) { g.fillRect(x0, y, x1 - x0, 1); continue; }
        const off = (row % 2) * (bw / 2);
        for (let x = x0; x < x1; x++) if ((x - s.x + off) % bw === 0) g.fillRect(x, y, 1, 1);
      }
      g.fillStyle = stone.speck;
      for (let i = 0; i < ((x1 - x0) * (y1 - y0)) / 40; i++) g.fillRect(x0 + Math.floor(rnd() * (x1 - x0)), y0 + Math.floor(rnd() * (y1 - y0)), 1, 1);
      // lit top edge on walkable surfaces, shadowed underside
      if (s.mat !== 'wall') {
        g.fillStyle = stone.top; g.fillRect(x0, s.y, x1 - x0, 1);
        g.fillStyle = stone.light; g.fillRect(x0, s.y + 1, x1 - x0, 1);
        for (let x = x0; x < x1; x += 1) if (rnd() > 0.82) g.fillRect(x, s.y + 2, 1, 1);
      }
      if (s.mat === 'ledge') { g.fillStyle = stone.dark; g.fillRect(x0, s.y + s.h - 1, x1 - x0, 1); }
      if (s.mat === 'wall') { g.fillStyle = stone.light; g.fillRect(s.x + s.w / 2 < W / 2 ? s.x + s.w - 1 : s.x, y0, 1, y1 - y0); }
      if (s.mat === 'pillar') {
        g.fillStyle = stone.light; g.fillRect(s.x, s.y, 1, s.h); g.fillRect(s.x, s.y + 2, s.w, 1);
        g.fillStyle = stone.dark; g.fillRect(s.x + s.w - 1, s.y, 1, s.h);
        // cracks
        g.fillStyle = stone.mortar;
        let cx = s.x + 7, cy = s.y + 30;
        for (let i = 0; i < 14; i++) { g.fillRect(cx, cy, 1, 1); cy++; cx += rnd() > 0.5 ? 1 : -1; }
        // jagged broken base
        const by = s.y + s.h;
        for (let x = s.x; x < s.x + s.w; x++) {
          const d = Math.floor(rnd() * 4);
          g.fillStyle = stone.base; g.fillRect(x, by, 1, d);
          g.fillStyle = stone.dark; g.fillRect(x, by + d, 1, 1);
        }
        // rubble from the missing base, on the floor below
        for (let i = 0; i < 9; i++) {
          const rx = s.x - 8 + Math.floor(rnd() * (s.w + 16)), rw = 2 + Math.floor(rnd() * 4), rh = 1 + Math.floor(rnd() * 3);
          g.fillStyle = rnd() > 0.5 ? stone.base : stone.speck; g.fillRect(rx, GROUND_Y - rh, rw, rh);
          g.fillStyle = stone.light; g.fillRect(rx, GROUND_Y - rh, rw, 1);
        }
      }
    }
    // spike pit
    const sp = world.spikes;
    g.fillStyle = '#4a1c20'; g.fillRect(sp.x, sp.y + sp.h - 2, sp.w, 2);
    for (let x = sp.x + 1; x < sp.x + sp.w - 3; x += 5) {
      for (let k = 0; k < sp.h; k++) {
        const half = Math.floor((k / sp.h) * 2.5);
        g.fillStyle = k < 2 ? '#a8323a' : k < 4 ? PAL.ironL : PAL.ironD;
        g.fillRect(x + 2 - half, sp.y + k, half * 2 + 1, 1);
      }
    }
    this.static = c;
  }

  // ---------- frame ----------
  draw(world, input, time) {
    const g = this.g;
    if (!this.bg) this.buildBackground();
    if (!this.static) this.buildStatic(world);
    this.world = world;
    const cam = world.camera;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.bg, 0, 0);
    g.setTransform(1, 0, 0, 1, cam.ox, cam.oy);
    g.drawImage(this.static, 0, 0);
    this.drawRing(world);
    this.drawMarkers(world, time);
    for (const c of world.crates) this.drawCrate(c);
    for (const e of world.enemies) this.drawEnemy(e, time, world);
    this.drawHero(world.hero, time);
    this.drawChain(world.chain);
    this.drawParticles(world);
    this.drawAim(world, input);
    if (world.debug) this.drawDebug(world);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const hero = world.hero;
    if (hero.hurtFlash > 0) {
      g.fillStyle = `rgba(160,30,40,${hero.hurtFlash * 0.9})`;
      g.fillRect(0, 0, W, 2); g.fillRect(0, H - 2, W, 2); g.fillRect(0, 0, 2, H); g.fillRect(W - 2, 0, 2, H);
    }
  }

  px(x, y, c, w = 1, h = 1) { this.g.fillStyle = c; this.g.fillRect(Math.round(x), Math.round(y), w, h); }

  drawRing(world) {
    for (const r of world.rings) {
      const g = this.g;
      // iron post down into the pillar top
      this.px(r.x - 1, r.y + r.r - 1, PAL.ironDD, 3, 124 - (r.y + r.r) + 1);
      this.px(r.x - 1, r.y + r.r - 1, PAL.ironD, 1, 124 - (r.y + r.r) + 1);
      this.px(r.x - 3, 122, PAL.ironDD, 7, 2);
      for (let a = 0; a < 28; a++) {
        const t = (a / 28) * Math.PI * 2;
        const x = r.x + Math.cos(t) * r.r, y = r.y + Math.sin(t) * r.r;
        const lit = Math.sin(t) < -0.2 || Math.cos(t) < -0.6;
        this.px(Math.floor(x), Math.floor(y), lit ? PAL.ironL : PAL.iron);
      }
      void g;
    }
  }

  drawMarkers(world, time) {
    for (const m of world.markers) {
      if (m.kind === 'spawn') {
        const on = Math.floor(time * 16) % 2 === 0;
        if (on) { this.px(m.x - 2, 2, '#c43a3a', 5, 1); this.px(m.x - 1, 3, '#c43a3a', 3, 1); this.px(m.x, 4, '#c43a3a'); }
      }
    }
  }

  drawCrate(c) {
    const b = c.body, x = Math.round(b.x - 8), y = Math.round(b.y - 8);
    this.px(x, y, PAL.woodDD, 16, 16);
    this.px(x + 1, y + 1, PAL.wood, 14, 14);
    for (let i = 0; i < 3; i++) this.px(x + 1, y + 4 + i * 4, PAL.woodD, 14, 1);
    this.px(x + 1, y + 1, PAL.woodL, 14, 1);
    // diagonal brace
    for (let i = 0; i < 13; i++) this.px(x + 1 + i, y + 14 - i, PAL.woodD);
    if (c.hooked) this.px(x + 7, y - 1, PAL.ironL, 2, 1);
  }

  drawEnemy(e, time, world) {
    const b = e.body;
    const flash = e.flash > 0;
    if (e.type === 'grunt') {
      if (!this.gc) { this.gc = document.createElement('canvas'); this.gc.width = 16; this.gc.height = 16; this.gcg = this.gc.getContext('2d'); }
      const gg = this.gcg; gg.clearRect(0, 0, 16, 16);
      const lean = e.state === 'windup' ? -1 : e.state === 'lunge' ? 1 : 0;
      const moving = Math.abs(b.vx) > 10 && b.onGround;
      const frame = moving ? Math.floor(e.anim * 8) % 2 : 0;
      const crouch = e.state === 'getup' || e.state === 'dodge' || (e.state === 'windup' && Math.floor(e.anim * 10) % 2) ? 2 : 0;
      for (const [x, y, c] of GRUNT_PX[frame]) {
        const xx = e.facing > 0 ? x : 9 - x;
        const shift = y < 6 ? lean * e.facing : 0;
        let col = flash ? '#ffffff' : c;
        if (!flash && c === '#ff5a48' && e.state === 'windup' && Math.floor(time * 20) % 2) col = '#ffd0a0';
        gg.fillStyle = col; gg.fillRect(3 + xx + shift, 2 + y + (y < 10 ? crouch : 0), 1, 1);
      }
      const g = this.g;
      if (e.state === 'down') {
        // knocked flat: rotate the sprite 90 degrees onto the ground
        g.save(); g.translate(Math.round(b.x), Math.round(b.y + b.hh) - 4); g.rotate(e.downSide > 0 ? Math.PI / 2 : -Math.PI / 2);
        g.drawImage(this.gc, -8, -8); g.restore();
      } else g.drawImage(this.gc, Math.round(b.x - 8), Math.round(b.y + b.hh - 16));
      const ox = Math.round(b.x - 5), oy = Math.round(b.y + b.hh - 14);
      if (e.state === 'lunge') {
        for (let i = 0; i < 5; i++) this.px(ox + (e.facing > 0 ? 10 + i : -1 - i), oy + 4 + Math.abs(i - 2), '#e8dccb');
      }
    } else if (e.type === 'brute') {
      const stag = e.staggered;
      const x = Math.round(b.x - 11), y = Math.round(b.y - 13) + (stag ? 3 : 0);
      const f = e.facing;
      const W2 = (dx, dy, w, h, c) => this.px(f > 0 ? x + dx : x + 22 - dx - w, y + dy, flash ? '#ffffff' : c, w, h);
      const shake = e.state === 'windup' || e.state === 'smashWindup' ? (Math.floor(time * 30) % 2) : 0;
      const lean = e.state === 'charge' ? 2 : 0;
      const step = Math.abs(b.vx) > 10 ? Math.floor(e.anim * 6) % 2 : 0;
      W2(4, 18, 6, (stag ? 3 : 6) + step, '#3f3a42'); W2(13, 18, 6, (stag ? 4 : 7) - step, '#3f3a42');
      W2(3, stag ? 21 : 24, 7, 2, '#2a2428'); W2(12, stag ? 22 : 24, 7, 2, '#2a2428');
      W2(2 + lean + shake, 6, 18, 13, '#6d6670');
      W2(2 + lean + shake, 6, 18, 1, '#8a8290');
      W2(2 + lean + shake, 11, 18, 1, '#57505a');
      // armoured front: a heavy lighter plate on the side it faces (opens when staggered)
      if (!stag) { W2(16 + lean + shake, 5, 5, 15, '#9a929e'); W2(16 + lean + shake, 5, 5, 1, '#c9c2c8'); W2(20 + lean + shake, 6, 1, 13, '#57505a'); }
      else if (Math.floor(time * 8) % 2) { W2(17, 9, 2, 1, '#ffd0a0'); W2(15, 12, 1, 2, '#ffd0a0'); }
      W2(4 + lean + shake, 8, 1, 1, '#b0a8b4'); W2(13 + lean + shake, 8, 1, 1, '#b0a8b4');
      W2(0 + lean, 7, 4, 11, '#57505a');
      if (e.state === 'smashWindup') W2(14, -6, 5, 12, '#57505a');
      else if (e.state === 'smash') W2(20, 14, 8, 6, '#3f3a42');
      else W2(18 + lean, 7, 4, 11, '#57505a');
      W2(9 + lean * 2 + shake, 0, 9, 7, '#57505a');
      W2(9 + lean * 2 + shake, 0, 9, 1, '#8a8290');
      const eye = e.state === 'windup' || e.state === 'charge' || e.state === 'smashWindup' ? (Math.floor(time * 20) % 2 ? '#ffd0a0' : '#ff5a48') : stag ? '#5a3036' : '#c43a3a';
      W2(13 + lean * 2 + shake, 3, 4, 1, eye);
      if (e.hp < e.maxHp) {
        const w = Math.max(0, Math.round((e.hp / e.maxHp) * 20));
        this.px(x + 1, y - 4, '#1a1319', 20, 2); this.px(x + 1, y - 4, stag ? '#f2a65a' : '#a8323a', w, 2);
      }
    } else {
      const x = Math.round(b.x), y = Math.round(b.y);
      const up = Math.floor(e.anim * (e.state === 'telegraph' ? 20 : 10)) % 2;
      const c = flash ? '#ffffff' : '#4a3a4f', d = flash ? '#ffffff' : '#2a2030';
      this.px(x - 3, y - 2, c, 6, 5); this.px(x - 2, y - 3, c, 4, 1);
      this.px(x - 2 + (e.facing > 0 ? 2 : 0), y - 1, '#e05a4a', 1, 1); this.px(x + (e.facing > 0 ? 1 : -1), y - 1, '#e05a4a', 1, 1);
      for (let i = 1; i <= 4; i++) {
        const wy = up ? -i * 0.6 : i * 0.4;
        this.px(x - 3 - i, y - 1 + wy, d); this.px(x + 2 + i, y - 1 + wy, d);
        this.px(x - 3 - i, y + wy, '#3a2c40'); this.px(x + 2 + i, y + wy, '#3a2c40');
      }
      if (e.state === 'telegraph' && e.diveTarget) {
        const dx = e.diveTarget.x - x, dy = e.diveTarget.y - y, L = Math.hypot(dx, dy);
        for (let s = 6; s < L; s += 6) if (Math.floor(s / 6 + time * 12) % 2) this.px(x + dx * s / L, y + dy * s / L, '#a8323a');
      }
    }
    void world;
  }

  // The hero is drawn into a small offscreen sprite, then composited with a
  // shear (lean) and scale (squash/stretch) anchored at the feet.
  heroSprite(hero, white) {
    if (!this.hc) { this.hc = document.createElement('canvas'); this.hc.width = 24; this.hc.height = 30; this.hcg = this.hc.getContext('2d'); }
    const g = this.hcg, b = hero.body, f = hero.facing;
    g.clearRect(0, 0, 24, 30);
    const ox = 5, oy = 4;
    const P = (x, y, c, w = 1, h = 1) => { g.fillStyle = white ? (white === true ? '#ffffff' : white) : c; g.fillRect(f > 0 ? ox + x : ox + 14 - x - w, oy + y, w, h); };
    const ground = b.onGround, ph = hero.runPhase;
    const sliding = hero.sliding, wall = hero.wallSliding, kick = hero.wallKick > 0;
    const running = ground && Math.abs(b.vx) > 20 && !sliding;
    const swinging = !ground && hero.world.chain.state === 'hooked' && hero.world.chain.heroAttached;
    const crouch = sliding ? 3 : wall ? 1 : 0;     // upper body drops for slides
    for (const [hx, off] of [[5, 0], [8, Math.PI]]) {
      let fx = hx, fy = 23;
      if (hero.dead) fx = hx + (off ? 2 : -1);
      else if (sliding) { fx = hx + (off ? 4 : 2.5); fy = 23; }                 // legs out in front
      else if (wall) { fx = hx - (off ? 1 : 2.5); fy = off ? 20 : 22; }          // feet braced back on the wall
      else if (kick) { fx = hx - (off ? 0 : 2); fy = 19; }                       // tucked kick-off
      else if (running) { fx = hx + Math.sin(ph + off) * 3.2; fy = 23 - Math.max(0, -Math.cos(ph + off)) * 2.5; }
      else if (hero.fastFall) { fx = hx + (off ? 0.5 : -0.5); fy = 22; }
      else if (swinging) { const trailX = -Math.sign(b.vx * f) * 1.5; fx = hx + trailX + (off ? 1 : -1); fy = 23; }
      else if (!ground) { fx = hx + (off ? 1.5 : -1); fy = b.vy < 0 ? 20 + (off ? 0 : 1) : 22; }
      else fx = hx + (off ? 1 : -1);
      const col = off ? PAL.pantsS : PAL.pants;
      const hipY = 15 + crouch;
      for (let y = hipY; y <= Math.round(fy) - 3; y++) {
        const t = (y - hipY) / Math.max(1, fy - 3 - hipY);
        P(Math.round(hx + (fx - hx) * t) - 1, y, col, 3, 1);
      }
      if (Math.round(fy) - 3 < hipY) P(Math.round(fx) - 1, hipY, col, 3, 1);
      const bx = Math.round(fx), by = Math.round(fy);
      P(bx - 1, by - 2, PAL.bootL, 4, 1); P(bx - 1, by - 1, PAL.boot, 4, 2);
    }
    for (const [x, y, c] of HERO_PX) P(x, y + crouch, c);
    // hand braced on the wall behind while sliding down it
    if (wall) { P(0, 9 + crouch, PAL.glove, 2, 1); P(-1, 8 + crouch, PAL.glove, 1, 2); }
    // arm reaching up the rope while swinging / out toward a throw
    if (swinging || hero.throwPose > 0) for (let i = 0; i < 3; i++) P(11 + (i > 0 ? 1 : 0), 11 - i, PAL.glove);
    return this.hc;
  }

  drawHero(hero, time) {
    const b = hero.body, g = this.g;
    const footX = Math.round(b.x), footY = Math.round(b.y + b.hh);
    const cam = this.world.camera;
    const blink = hero.inv > 0 && !hero.dead && Math.floor(time * 14) % 2 === 0;
    // scarf tail behind
    for (let i = 1; i < hero.scarf.length; i++) {
      const s = hero.scarf[i];
      this.px(Math.round(s.x), Math.round(s.y), i < 3 ? PAL.scarf : PAL.scarfS, i < 2 ? 2 : 1, 1);
    }
    const sq = hero.squash, sy = 1 - sq, sx = 1 + sq * 0.6;
    const draw = (spr, x, y, lean, alpha) => {
      g.globalAlpha = alpha;
      g.setTransform(sx, 0, -lean * sy, sy, x + cam.ox, y + cam.oy);
      g.drawImage(spr, -12, -28);
      g.setTransform(1, 0, 0, 1, cam.ox, cam.oy);
      g.globalAlpha = 1;
    };
    // afterimages: tinted copies of the current pose at recent positions
    if (hero.trail.length) {
      const spr = this.heroSprite(hero, '#8f7f96');
      hero.trail.forEach((t, i) => draw(spr, Math.round(t.x), Math.round(t.y + b.hh), t.lean, 0.1 + i * 0.07));
    }
    if (blink) return;
    const spr = this.heroSprite(hero, hero.hurtFlash > 0.15);
    draw(spr, footX, footY, hero.lean, 1);
    if (hero.fastFall) { for (let i = 0; i < 3; i++) this.px(b.x - 4 + i * 4, b.y - 16 - i * 3, '#8f8896', 1, 4); }
    if (hero.launchGlow > 0) this.px(Math.round(b.x) - 1, Math.round(b.y) - 14, '#ffe9c4', 3, 1);
  }

  drawChain(chain) {
    const lx = chain.lx, ly = chain.ly, n = lx.length;
    // resample the link polyline every ~2.5px and alternate link shapes
    let carry = 0, k = 0;
    for (let i = n - 1; i > 0; i--) {
      const x0 = lx[i], y0 = ly[i], x1 = lx[i - 1], y1 = ly[i - 1];
      const L = Math.hypot(x1 - x0, y1 - y0);
      let s = carry;
      while (s < L) {
        const t = s / L, x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t);
        if (k % 2 === 0) { this.px(x - 1, y - 1, PAL.ironDD, 3, 3); this.px(x, y, PAL.ironL); }
        else this.px(x, y, PAL.iron);
        k++; s += 2.6;
      }
      carry = s - L;
    }
    // scythe head
    const h = chain.head;
    const ang = Math.atan2(h.y - ly[1], h.x - lx[1]);
    const spr = bladeFor(ang, chain.bladeFlip);
    this.g.drawImage(spr, Math.round(h.x - 20), Math.round(h.y - 20));
    if (chain.state === 'tetherOut' || chain.state === 'tethered') {
      const t = chain.b.kind === 'free' ? chain.tail : null;
      if (t) { this.px(t.x - 1, t.y - 1, PAL.iron, 3, 3); this.px(t.x, t.y, PAL.ironL); }
    }
  }

  drawParticles(world) {
    for (const p of world.particles.list) {
      if (p.kind === 'ring') {
        const r = (1 - p.life / p.max) * 10 + 2;
        for (let a = 0; a < 16; a++) {
          const t = (a / 16) * Math.PI * 2;
          this.px(p.x + Math.cos(t) * r, p.y + Math.sin(t) * r, p.color);
        }
        continue;
      }
      if (p.kind === 'spark' && p.life < p.max * 0.3 && Math.random() < 0.5) continue;
      this.px(p.x, p.y, p.color, p.size, p.size);
    }
    for (const m of world.markers) if (m.kind === 'dmg') {
      this.g.fillStyle = '#ffe9c4'; this.g.font = '8px monospace'; this.g.fillText(String(m.v), Math.round(m.x), Math.round(m.y - (0.8 - m.t) * 20));
    }
  }

  drawAim(world, input) {
    const hero = world.hero, chain = world.chain;
    if (hero.dead) return;
    const canLaunch = chain.canRelaunch();
    const tetherAim = chain.state === 'hooked';
    if (!canLaunch && !tetherAim) return;
    const h = hero.hand(), a = hero.aim;
    const col = tetherAim ? '#8f8896' : '#e8dccb';
    for (let i = 1; i <= 6; i++) {
      if (tetherAim && i % 2) continue;
      this.px(h.x + a.x * (6 + i * 6), h.y + a.y * (6 + i * 6), col);
    }
    const t = world.aimTarget();
    if (t && t.ref !== chain.a.ref) {
      const x = Math.round(t.x), y = Math.round(t.y);
      // tether: can the far end actually reach it from what we're hooked to?
      const A = chain.points()[0];
      const reach = !tetherAim || Math.hypot(t.x - A.x, t.y - A.y) <= CFG.chainLength;
      if (reach) { this.px(x - 2, y, col); this.px(x + 2, y, col); this.px(x, y - 2, col); this.px(x, y + 2, col); }
      else { this.px(x - 1, y - 1, '#a8323a'); this.px(x + 1, y + 1, '#a8323a'); this.px(x + 1, y - 1, '#a8323a'); this.px(x - 1, y + 1, '#a8323a'); }
    }
    void input;
  }

  drawDebug(world) {
    const g = this.g, ch = world.chain;
    const pts = ch.points();
    g.strokeStyle = '#3cf'; g.lineWidth = 1; g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x + 0.5, p.y + 0.5) : g.moveTo(p.x + 0.5, p.y + 0.5)));
    g.stroke();
    for (const p of ch.pivots) this.px(p.x - 1, p.y - 1, '#ff0', 3, 3);
    g.strokeStyle = '#0f8';
    const box = (b) => g.strokeRect(Math.round(b.x - b.hw) + 0.5, Math.round(b.y - b.hh) + 0.5, b.hw * 2, b.hh * 2);
    box(world.hero.body);
    for (const e of world.enemies) box(e.body);
    g.fillStyle = '#fff'; g.font = '8px monospace';
    g.fillText(`${ch.state} len ${ch.len.toFixed(0)} path ${ch.pathLen.toFixed(0)} piv ${ch.pivots.length}`, 4, 262);
    void GROUND_Y; void CFG;
  }
}
