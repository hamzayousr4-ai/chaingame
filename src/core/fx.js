// Game-feel helpers: camera shake (trauma model), hit-stop, particles.
import { rand } from './math.js';

export class Camera {
  constructor() { this.trauma = 0; this.ox = 0; this.oy = 0; this.t = 0; }
  shake(amount) { this.trauma = Math.min(1, this.trauma + amount); }
  update(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma * 7;
    // smooth noise-ish shake, rounded to whole pixels for crisp art
    this.ox = Math.round(s * Math.sin(this.t * 61.3) * Math.cos(this.t * 17.1));
    this.oy = Math.round(s * Math.sin(this.t * 47.9 + 1.3));
  }
}

export class HitStop {
  constructor() { this.t = 0; }
  add(seconds) { this.t = Math.max(this.t, seconds); }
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
