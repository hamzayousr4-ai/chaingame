// Game-feel helpers: camera shake (trauma model), hit-stop, particles.
import { rand } from './math.js';

// Camera feedback: a small capped random shake (trauma) for chaos, and a
// directional "kick" that snaps the view along an impact and springs back,
// which reads as weight rather than wobble. Both round to whole pixels.
export class Camera {
  constructor() { this.trauma = 0; this.ox = 0; this.oy = 0; this.t = 0; this.kx = 0; this.ky = 0; this.kvx = 0; this.kvy = 0; this.scale = 1; }
  shake(amount) { this.trauma = Math.min(0.6, this.trauma + amount * 0.6 * this.scale); }
  kick(nx, ny, px) {
    const m = Math.min(5, px);
    this.kx = Math.max(-5, Math.min(5, this.kx + nx * m));
    this.ky = Math.max(-5, Math.min(5, this.ky + ny * m));
  }
  update(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    // critically damped spring back to centre
    const k = 260, c = 2 * Math.sqrt(k);
    this.kvx += (-k * this.kx - c * this.kvx) * dt; this.kvy += (-k * this.ky - c * this.kvy) * dt;
    this.kx += this.kvx * dt; this.ky += this.kvy * dt;
    const s = this.trauma * this.trauma * 5;
    this.ox = Math.round(s * Math.sin(this.t * 61.3) * Math.cos(this.t * 17.1) + this.kx);
    this.oy = Math.round(s * Math.sin(this.t * 47.9 + 1.3) + this.ky);
  }
}

// Hit-stop freezes the simulation only (never audio, rendering, particles or
// input). Requests take the max, never sum, and are capped.
export class HitStop {
  constructor() { this.t = 0; this.cap = 0.14; }
  add(seconds) { this.t = Math.max(this.t, Math.min(this.cap, seconds)); }
  get active() { return this.t > 0; }
  update(dt) { this.t = Math.max(0, this.t - dt); }
}

export class Particles {
  constructor() { this.list = []; }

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
      if (p.kind === 'debris' && solidAt(nx, ny)) {
        if (solidAt(p.x, ny)) { p.vy *= -0.35; p.vx *= 0.7; } else p.vx *= -0.4;
      } else { p.x = nx; p.y = ny; }
    }
  }
}
