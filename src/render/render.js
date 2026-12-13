// Draws the world into a 480x270 canvas. Everything snaps to whole pixels.
import { W, H, GROUND_Y } from '../game/arena.js';
import { PAL, heroPixels, gruntPixels, bladeFor } from './sprites.js';
import { KEEPER_PAL, KEEPER_UPPER, KEEPER_HIP, KEEPER_CX } from './keeper.js';
import { Scene } from './scene.js';
import { drawHud } from './hud.js';

// The game renders at 2x the world resolution: the world (and all its tuned
// physics) stays 480x270 units; the hero is drawn at full 960x540 detail.
export const RS = 2;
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
    this.c = canvas; this.c.width = W * RS; this.c.height = H * RS;
    this.g = canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
    this.scene = new Scene();
    this.buildKeeper();
  }

  // ---------- frame ----------
  draw(world, input, time) {
    const g = this.g;
    this.world = world;
    const cam = world.camera;
    g.imageSmoothingEnabled = false;
    // scene.drawBack leaves the transform at world scale with camera shake applied
    this.scene.drawBack(g, world, time, cam, RS);
    this.drawRing(world);
    for (const c of world.crates) this.drawCrate(c);
    for (const e of world.enemies) {
      if (e.fade > 0) g.globalAlpha = Math.max(0.15, 1 - e.fade / 0.4);
      this.drawEnemy(e, time, world);
      g.globalAlpha = 1;
    }
    // a stowed chain hangs at his side, behind the body (like the art); a thrown one is in front
    const behind = world.chain.state === 'stowed' || world.chain.state === 'retract';
    if (behind) this.drawChain(world.chain);
    this.drawHero(world.hero, time);
    if (!behind) this.drawChain(world.chain);
    this.drawParticles(world);
    this.drawAim(world, input);
    if (world.debug) this.drawDebug(world);
    this.scene.drawFront(g, world, time, cam, RS);
    g.setTransform(RS, 0, 0, RS, 0, 0);
    drawHud(g, world, time);
    const hero = world.hero;
    if (hero.hurtFlash > 0) {
      g.fillStyle = `rgba(160,30,40,${hero.hurtFlash * 0.9})`;
      g.fillRect(0, 0, W, 2); g.fillRect(0, H - 2, W, 2); g.fillRect(0, 0, 2, H); g.fillRect(W - 2, 0, 2, H);
    }
  }

  px(x, y, c, w = 1, h = 1) { this.g.fillStyle = c; this.g.fillRect(Math.round(x), Math.round(y), w, h); }

  drawRing(world) {
    for (const r of world.rings) {
      for (let a = 0; a < 28; a++) {
        const t = (a / 28) * Math.PI * 2;
        const x = r.x + Math.cos(t) * r.r, y = r.y + Math.sin(t) * r.r;
        const lit = Math.sin(t) < -0.2 || Math.cos(t) < -0.6;
        this.px(Math.floor(x), Math.floor(y), lit ? PAL.ironL : PAL.iron);
      }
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

  // ---------------- the Keeper (hero), drawn at full 2x detail ----------------
  buildKeeper() {
    const mk = (flip, tintCol) => {
      const rows = KEEPER_UPPER, w = rows[0].length, h = rows.length;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d');
      rows.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === '.') return;
        g.fillStyle = tintCol || KEEPER_PAL[ch];
        g.fillRect(flip ? w - 1 - x : x, y, 1, 1);
      }));
      return c;
    };
    this.keeper = { r: mk(false), l: mk(true), wr: mk(false, '#ffffff'), wl: mk(true, '#ffffff'), tr: mk(false, '#8f7f96'), tl: mk(true, '#8f7f96') };
    this.hc = document.createElement('canvas'); this.hc.width = 56; this.hc.height = 64;
    this.hcg = this.hc.getContext('2d');
  }

  // Compose the hero into a 56x64 hi-res canvas, feet at the bottom centre.
  heroSprite(hero, mode) {
    const g = this.hcg, b = hero.body, f = hero.facing;
    g.clearRect(0, 0, 56, 64);
    const CX = 28, FEET = 63;
    const tint = mode === 'white' ? '#ffffff' : mode === 'trail' ? '#8f7f96' : null;
    const P = (x, y, c, w = 1, h = 1) => { g.fillStyle = tint || c; g.fillRect(f > 0 ? CX + x : CX - x - w, y, w, h); };
    const ground = b.onGround, ph = hero.runPhase;
    const sliding = hero.sliding, wall = hero.wallSliding, kick = hero.wallKick > 0;
    const running = ground && Math.abs(b.vx) > 20 && !sliding;
    const swinging = !ground && hero.world.chain.state === 'hooked' && hero.world.chain.heroAttached;
    const LEG = 18;                                   // hip to sole, hi-res px
    const crouch = sliding ? 6 : wall ? 2 : 0;
    const bob = running ? Math.round(Math.abs(Math.sin(ph)) * 1.5) : 0;
    const hipY = FEET - LEG + crouch + bob;
    const C = { pants: '#383037', fold: '#4b4049', dark: '#292127', out: '#0e0a0e', boot: '#231c21', bootL: '#836b6b', strap: '#c3b0a8', sole: '#0c080c' };
    // legs (back leg first)
    for (const [hx, off] of [[-3, Math.PI], [3, 0]]) {
      let fx = hx, fy = FEET;
      if (hero.dead) fx = hx + (off ? 4 : -2);
      else if (sliding) { fx = hx + (off ? 9 : 6); fy = FEET; }
      else if (wall) { fx = hx - (off ? 5 : 2); fy = off ? FEET - 2 : FEET - 6; }
      else if (kick) { fx = hx - (off ? 4 : 0); fy = FEET - 8; }
      else if (running) { fx = hx + Math.sin(ph + off) * 7; fy = FEET - Math.max(0, -Math.cos(ph + off)) * 5; }
      else if (hero.fastFall) { fx = hx + (off ? -1 : 1); fy = FEET - 2; }
      else if (swinging) { fx = hx - Math.sign(b.vx * f) * 3 + (off ? -2 : 2); fy = FEET - 1; }
      else if (!ground) { fx = hx + (off ? -3 : 3); fy = b.vy < 0 ? FEET - 6 + (off ? 2 : 0) : FEET - 2; }
      else fx = hx + (off ? -2 : 2);
      const back = off !== 0;
      const top = hipY, bottom = Math.round(fy) - 6;      // trousers end where the boot starts
      for (let y = top; y <= bottom; y++) {
        const t = (y - top) / Math.max(1, bottom - top);
        const cx = Math.round(hx + (fx - hx) * t);
        const wdt = t < 0.35 ? 5 : t < 0.78 ? 6 : 4;      // baggy at the knee, gathered at the shin
        P(cx - Math.floor(wdt / 2) - 1, y, C.out, 1, 1);
        P(cx - Math.floor(wdt / 2), y, back ? C.dark : C.pants, wdt, 1);
        P(cx - Math.floor(wdt / 2) + wdt, y, C.out, 1, 1);
        if (!back && t > 0.2 && t < 0.8 && (y % 3 === 0)) P(cx + 1, y, C.fold, 1, 1);
      }
      // strapped boot
      const bx = Math.round(fx), by = Math.round(fy);
      P(bx - 3, by - 6, C.boot, 5, 5);
      P(bx - 3, by - 5, C.bootL, 5, 1); P(bx - 1, by - 5, C.strap, 2, 1);
      P(bx - 3, by - 3, C.bootL, 5, 1); P(bx, by - 3, C.strap, 1, 1);
      P(bx - 3, by - 1, C.sole, 7, 1); P(bx + 2, by - 2, C.boot, 2, 1);
    }
    // upper body from the reference sprite
    const spr = tint === '#ffffff' ? (f > 0 ? this.keeper.wr : this.keeper.wl) : tint ? (f > 0 ? this.keeper.tr : this.keeper.tl) : (f > 0 ? this.keeper.r : this.keeper.l);
    const ux = f > 0 ? CX - KEEPER_CX : CX - (spr.width - 1 - KEEPER_CX);
    g.drawImage(spr, ux, hipY - KEEPER_HIP);
    // a gloved hand on the wall behind while wall-sliding
    if (wall) { P(-12, hipY - 14, '#231b22', 3, 3); P(-13, hipY - 13, '#3d3139', 1, 2); }
    return this.hc;
  }

  drawHero(hero, time) {
    const b = hero.body, g = this.g;
    const cam = this.world.camera;
    const blink = hero.inv > 0 && !hero.dead && Math.floor(time * 14) % 2 === 0;
    // a short scarf end fluttering behind, drawn at full 2x detail
    const half = (v) => Math.round(v * RS) / RS;
    for (let i = 1; i < 5; i++) {
      const s = hero.scarf[i];
      g.fillStyle = i < 2 ? '#b8ada2' : i < 4 ? '#8f8478' : '#6a6058';
      g.fillRect(half(s.x), half(s.y), (i < 3 ? 2 : 1) / RS, 1 / RS);
    }
    const sq = hero.squash, sy = 1 - sq, sx = 1 + sq * 0.6;
    const draw = (spr, x, y, lean, alpha) => {
      g.globalAlpha = alpha;
      // hi-res: drop to 1:1 screen pixels for the hero
      g.setTransform(sx, 0, -lean * sy, sy, Math.round((x + cam.ox) * RS), Math.round((y + cam.oy) * RS));
      g.drawImage(spr, -28, -64);
      g.setTransform(RS, 0, 0, RS, cam.ox * RS, cam.oy * RS);
      g.globalAlpha = 1;
    };
    if (hero.trail.length) {
      const spr = this.heroSprite(hero, 'trail');
      hero.trail.forEach((t, i) => draw(spr, t.x, t.y + b.hh, t.lean, 0.1 + i * 0.07));
    }
    if (blink) return;
    const spr = this.heroSprite(hero, hero.hurtFlash > 0.15 ? 'white' : null);
    draw(spr, b.x, b.y + b.hh, hero.lean, 1);
    if (hero.fastFall) { for (let i = 0; i < 3; i++) this.px(b.x - 4 + i * 4, b.y - 18 - i * 3, '#8f8896', 1, 4); }
    if (hero.launchGlow > 0) this.px(Math.round(b.x) - 1, Math.round(b.y) - 16, '#ffe9c4', 3, 1);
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
