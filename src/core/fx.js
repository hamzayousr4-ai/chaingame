// Game-feel helpers: camera shake (trauma model), hit-stop, particles.
import { rand } from './math.js';

// The camera. Position (x, y) is the top-left of the 320x180 view in world
// units. It follows the hero with a little look-ahead in the direction of
// travel, frames the floor he stands on (he sits a bit below centre so you
// see what's above), follows freely when he leaves a vertical comfort band,
// looks down when falling fast, stays inside the level, and frames the active
// encounter's area. On top of that: a small capped random shake (trauma) and a
// directional "kick" that snaps along an impact and springs back.
// ox/oy are the final draw offsets, rounded to whole canvas pixels (half world px).
export class Camera {
  constructor() { this.trauma = 0; this.ox = 0; this.oy = 0; this.t = 0; this.kx = 0; this.ky = 0; this.kvx = 0; this.kvy = 0; this.scale = 1;
    this.x = 0; this.y = 0; this.look = 0; this.lookY = 0; this.groundY = 0; this.vw = 320; this.vh = 180; }
  shake(amount) { this.trauma = Math.min(0.6, this.trauma + amount * 0.6 * this.scale); }
  kick(nx, ny, px) {
    const m = Math.min(5, px);
    this.kx = Math.max(-5, Math.min(5, this.kx + nx * m));
    this.ky = Math.max(-5, Math.min(5, this.ky + ny * m));
  }
  bounds(world) {
    const L = world.level;
    let x0 = 0, y0 = 0, x1 = L.w, y1 = L.h;
    const enc = world.director && world.director.current && world.director.current();
    const hb = world.hero.body;
    // frame the fight (keep the area's walls in view) only while the hero is in
    // or near that area. Unsealed areas (the Shaft, the Rampart) can be left
    // mid-fight by climbing or dropping, and the camera must go with him.
    if (enc) {
      const a = enc.area, m = 20, near = 40;
      const inside = hb.x > a.x - near && hb.x < a.x + a.w + near && hb.y > a.y - near && hb.y < a.y + a.h + near;
      if (inside) {
        x0 = Math.max(x0, a.x - m); x1 = Math.min(x1, a.x + a.w + m); y0 = Math.max(y0, a.y - m - 40); y1 = Math.min(y1, a.y + a.h + m + 30);
      }
    }
    // hard rule: whatever framing applies, the allowed box always contains the
    // hero with room around him, so he can never leave the screen
    const vw = this.vw, vh = this.vh;
    x0 = Math.min(x0, Math.max(0, hb.x - vw * 0.3)); x1 = Math.max(x1, Math.min(L.w, hb.x + vw * 0.3));
    y0 = Math.min(y0, hb.y - vh * 0.3); y1 = Math.max(y1, hb.y + vh * 0.3);
    return { x0, y0, x1, y1 };
  }
  target(world) {
    const hero = world.hero, hb = hero.body, vw = this.vw, vh = this.vh;
    const hooked = world.chain.state === 'hooked' && world.chain.heroAttached;
    if (hb.onGround || hooked || hero.wallSliding) this.groundY = hb.y;
    let ty = this.groundY - vh * 0.6;
    const sy = hb.y - this.y;
    if (sy < vh * 0.28) ty = Math.min(ty, hb.y - vh * 0.28);
    if (sy > vh * 0.72 || hb.vy > 250) ty = Math.max(ty, hb.y - vh * 0.6 + Math.min(40, Math.max(0, hb.vy - 250) * 0.12));
    const tx = hb.x + this.look - vw / 2;
    const B = this.bounds(world);
    const clampAxis = (v, lo, hi, size) => (hi - lo <= size ? (lo + hi - size) / 2 : Math.max(lo, Math.min(hi - size, v)));
    return { x: clampAxis(tx, B.x0, B.x1, vw), y: clampAxis(ty, B.y0, B.y1, vh), sy };
  }
  // First time into a boss room, an elite pit, a vault, or a room much bigger
  // than the screen: ease toward the room's centre so you see the space, hold,
  // then settle back on the hero. The on-screen clamp below still keeps him in frame.
  reveal(world, dt) {
    const L = world.level, hb = world.hero.body;
    if (!L.rooms) { this.rv = null; return { x: 0, y: 0 }; }
    if (this.rvLevel !== L) { this.rvLevel = L; this.rvSeen = new Set(); this.rv = null; }
    const room = L.rooms.find((r) => hb.x > r.x && hb.x < r.x + r.w && hb.y > r.y && hb.y < r.y + r.h);
    if (room && !this.rvSeen.has(room)) {
      this.rvSeen.add(room);
      const big = room.w > this.vw * 1.35 || room.h > this.vh * 1.35;
      if (['boss', 'elite', 'treasure'].includes(room.type) || (big && room.type === 'combat')) this.rv = { room, t: 0, dur: room.type === 'boss' ? 2.4 : 1.6 };
    }
    if (!this.rv) return { x: 0, y: 0 };
    const rv = this.rv; rv.t += dt;
    if (rv.t > rv.dur) { this.rv = null; return { x: 0, y: 0 }; }
    const u = rv.t / rv.dur, w = u < 0.3 ? u / 0.3 : u > 0.7 ? (1 - u) / 0.3 : 1, ease = w * w * (3 - 2 * w);
    const cx = rv.room.x + rv.room.w / 2, cy = rv.room.y + rv.room.h / 2;
    return { x: (cx - hb.x) * 0.6 * ease, y: (cy - hb.y) * 0.5 * ease };
  }
  follow(world, dt) {
    const hero = world.hero, hb = hero.body;
    const rvo = this.reveal(world, dt);
    const wantLook = Math.max(-46, Math.min(46, hb.vx * 0.22)) + hero.facing * 14;
    this.look += (wantLook - this.look) * Math.min(1, dt * 2.2);
    const T = this.target(world);
    const fastY = T.sy < this.vh * 0.2 || T.sy > this.vh * 0.8;
    const B = this.bounds(world), cl = (v, lo, hi, size) => (hi - lo <= size ? (lo + hi - size) / 2 : Math.max(lo, Math.min(hi - size, v)));
    const tx = rvo.x ? cl(T.x + rvo.x, 0, world.level.w, this.vw) : T.x, ty = rvo.y ? cl(T.y + rvo.y, B.y0, B.y1, this.vh) : T.y;
    this.x += (tx - this.x) * Math.min(1, dt * (rvo.x ? 2.5 : 5));
    this.y += (ty - this.y) * Math.min(1, dt * (rvo.y ? 2.5 : fastY ? 9 : 3.5));
    // never let the smoothing lag behind a very fast fall, rise or fling:
    // the hero's whole body stays at least a few pixels inside the frame
    const mx = 16, mt = 26, mb = 16;
    this.x = Math.max(hb.x + mx - this.vw, Math.min(hb.x - mx, this.x));
    this.y = Math.max(hb.y + mb - this.vh, Math.min(hb.y - mt, this.y));
  }
  snap(world) {
    this.look = world.hero.facing * 14; this.groundY = world.hero.body.y;
    const T = this.target(world); this.x = T.x; this.y = T.y;
    this.kx = this.ky = this.kvx = this.kvy = 0; this.trauma = 0;
  }
  update(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    const k = 260, c = 2 * Math.sqrt(k);
    this.kvx += (-k * this.kx - c * this.kvx) * dt; this.kvy += (-k * this.ky - c * this.kvy) * dt;
    this.kx += this.kvx * dt; this.ky += this.kvy * dt;
    const s = this.trauma * this.trauma * 5;
    const sx = s * Math.sin(this.t * 61.3) * Math.cos(this.t * 17.1) + this.kx;
    const sy = s * Math.sin(this.t * 47.9 + 1.3) + this.ky;
    this.ox = Math.round((-this.x + sx) * 2) / 2;
    this.oy = Math.round((-this.y + sy) * 2) / 2;
  }
}

export class HitStop {
  constructor() { this.t = 0; this.cap = 0.14; }
  add(seconds) { this.t = Math.max(this.t, Math.min(this.cap, seconds)); }
  get active() { return this.t > 0; }
  update(dt) { this.t = Math.max(0, this.t - dt); }
}

export class Particles {
  constructor() { this.list = []; this.stains = []; }

  // blood: thick drops that fly, fall and leave a stain where they land (see update);
  // heavy (blunt) hits throw more, faster and in fatter drops
  blood(x, y, dirX, dirY, count, speed = 180, heavy = false) {
    const C = ['#8a0e14', '#b01822', '#5a080c', '#c8202a', '#6e0a10'];
    const base = Math.atan2(dirY, dirX);
    for (let i = 0; i < count; i++) {
      const a = base + (Math.random() - 0.5) * (heavy ? 2.4 : 1.6), v = speed * (0.35 + Math.random() * (heavy ? 1.1 : 0.8));
      this.spawn({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 1.6, max: 1.6,
        color: C[(Math.random() * C.length) | 0], grav: 820, drag: 0.7, size: heavy && Math.random() < 0.5 ? 2 : 1, kind: 'blood' });
    }
  }

  spawn(p) {
    if (this.list.length > 600) this.list.shift();
    this.list.push(p);
  }

  sparks(x, y, dirX, dirY, count, speed = 260) {
    for (let i = 0; i < count; i++) {
      const a = Math.atan2(dirY, dirX) + rand(-0.9, 0.9);
      const s = rand(0.3, 1) * speed;
      this.spawn({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.12, 0.32), max: 0.32,
        color: Math.random() < 0.5 ? '#ffe9c4' : '#f2a65a', grav: 500, drag: 3, size: 1, kind: 'spark' });
    }
  }

  dust(x, y, count, spread = 30) {
    for (let i = 0; i < count; i++) {
      this.spawn({ x: x + rand(-4, 4), y, vx: rand(-spread, spread), vy: rand(-40, -5), life: rand(0.3, 0.6), max: 0.6,
        color: Math.random() < 0.5 ? '#5b4a54' : '#3f323a', grav: -10, drag: 4, size: Math.random() < 0.3 ? 2 : 1, kind: 'dust' });
    }
  }

  debris(x, y, colors, count, power = 160) {
    for (let i = 0; i < count; i++) {
      const a = rand(-Math.PI, 0);
      const s = rand(0.3, 1) * power;
      this.spawn({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.5, 1.1), max: 1.1,
        color: colors[i % colors.length], grav: 700, drag: 0.6, size: Math.random() < 0.4 ? 2 : 1, kind: 'debris' });
    }
  }

  // radial streaks: short pixel lines thrown out along (and around) the impact direction
  burst(x, y, dirX, dirY, count, speed = 240) {
    const base = Math.atan2(dirY, dirX);
    for (let i = 0; i < count; i++) {
      const a = (i % 3 === 0) ? base + rand(-0.5, 0.5) : rand(-Math.PI, Math.PI);
      const s = rand(0.5, 1) * speed;
      this.spawn({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.08, 0.18), max: 0.18,
        color: i % 4 === 0 ? '#ffffff' : '#ffe2c0', grav: 0, drag: 9, size: 1, kind: 'streak' });
    }
  }
  // solid chunks (stone chips, enemy bits) that tumble and bounce
  chunks(x, y, dirX, dirY, colors, count, power = 160) {
    for (let i = 0; i < count; i++) {
      const a = Math.atan2(dirY, dirX) + rand(-1.2, 1.2);
      const s = rand(0.35, 1) * power;
      this.spawn({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: rand(0.5, 1.2), max: 1.2,
        color: colors[i % colors.length], grav: 750, drag: 0.5, size: Math.random() < 0.45 ? 2 : 1, kind: 'debris' });
    }
  }
  // dust thrown along the surface plane (both ways), for wall and floor slams
  spray(x, y, nx, ny, count, speed = 120) {
    const tx = -ny, ty = nx;
    for (let i = 0; i < count; i++) {
      const dir = i % 2 ? 1 : -1, s = rand(0.4, 1) * speed;
      this.spawn({ x, y, vx: tx * dir * s + nx * rand(10, 50), vy: ty * dir * s + ny * rand(10, 50), life: rand(0.25, 0.5), max: 0.5,
        color: i % 3 ? '#8e7a8c' : '#c4b0bc', grav: 40, drag: 5, size: Math.random() < 0.3 ? 2 : 1 });
    }
  }
  // a 1-3 frame bright square at the contact point
  flash(x, y, size = 2) {
    this.spawn({ x, y, vx: 0, vy: 0, life: 0.05, max: 0.05, color: '#ffffff', grav: 0, drag: 0, size, kind: 'flash' });
  }

  ring(x, y, color = '#ffe9c4') {
    this.spawn({ x, y, vx: 0, vy: 0, life: 0.18, max: 0.18, color, grav: 0, drag: 0, size: 1, kind: 'ring' });
  }

  update(dt, solidAt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) { L.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (p.kind === 'blood' && solidAt(nx, ny)) {
        // it lands: a stain on what it hit (the renderer paints it for good)
        const floor = solidAt(p.x, ny) && !solidAt(nx, p.y);
        this.stains.push({ x: floor ? nx : p.x, y: floor ? p.y : ny, floor, c: p.color, size: p.size, vx: p.vx, vy: p.vy });
        if (this.stains.length > 400) this.stains.shift();
        L.splice(i, 1); continue;
      }
      if (p.kind === 'debris' && solidAt(nx, ny)) {
        if (solidAt(p.x, ny)) { p.vy *= -0.35; p.vx *= 0.7; } else p.vx *= -0.4;
      } else { p.x = nx; p.y = ny; }
    }
  }
}
