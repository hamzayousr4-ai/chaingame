// Three enemy types. Each is a physics body with a mass; the AI only sets
// intent (desired velocity, attacks). While stunned, hooked or flung the AI
// lets go and physics owns them, which is what makes flinging work.
import { Body } from '../physics/body.js';
import { CFG } from './config.js';
import { approach, sign, rand, norm, clamp } from '../core/math.js';
import { sfx } from '../core/audio.js';
import { PIT, GROUND_Y } from './arena.js';

const TYPES = {
  grunt: { w: 10, h: 14, mass: 1, hp: 30, sliceMul: 1, colors: ['#5d4652', '#3b2c35', '#c43a3a'] },
  brute: { w: 22, h: 26, mass: 7, hp: 160, sliceMul: 0.25, colors: ['#6d6670', '#3f3a42', '#c43a3a'] },
  flyer: { w: 12, h: 9, mass: 0.6, hp: 20, sliceMul: 1, colors: ['#4a3a4f', '#2a2030', '#e05a4a'] },
};

export class Enemy {
  constructor(world, type, x, y) {
    const T = TYPES[type];
    this.world = world;
    this.kind = type;
    this.type = type;
    this.body = new Body(x, y, T.w, T.h, T.mass);
    this.hp = this.maxHp = T.hp;
    this.sliceMul = T.sliceMul;
    this.colors = T.colors;
    this.state = 'spawn';
    this.timer = 0.0;
    this.stun = 0;
    this.flung = false;
    this.hooked = 0;
    this.sliceCD = 0;
    this.hitCD = 0;
    this.spikeCD = 0;
    this.flash = 0;
    this.dead = false;
    this.facing = x < 240 ? 1 : -1;
    this.dir = this.facing;
    this.t = rand(0, 10);
    this.cd = rand(0.5, 1.5);
    this.diveTarget = null;
    this.attackActive = false;
    this.anim = 0;
  }

  get hero() { return this.world.hero; }

  update(dt) {
    const b = this.body;
    this.t += dt;
    this.anim += dt;
    this.stun = Math.max(0, this.stun - dt);
    this.sliceCD = Math.max(0, this.sliceCD - dt);
    this.hitCD = Math.max(0, this.hitCD - dt);
    this.spikeCD = Math.max(0, this.spikeCD - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.cd = Math.max(0, this.cd - dt);
    this.attackActive = false;

    if (this.flung && b.speed() < 70 && (b.onGround || this.type === 'flyer')) this.flung = false;

    const physicsOwned = this.stun > 0 || this.flung || (this.hooked > 0 && this.type !== 'brute');
    if (this.type === 'flyer') this.updateFlyer(dt, physicsOwned);
    else {
      b.vy += CFG.gravity * dt;
      if (physicsOwned) {
        if (b.onGround) b.vx = approach(b.vx, 0, 700 * dt);
        if (this.state === 'charge') this.state = 'walk';
      } else if (this.type === 'grunt') this.updateGrunt(dt);
      else this.updateBrute(dt);
    }
    if (b.vy > 1000) b.vy = 1000;
  }

  // ---------------- grunt ----------------
  updateGrunt(dt) {
    const b = this.body, h = this.hero.body;
    const dx = h.x - b.x, dy = h.y - b.y;
    switch (this.state) {
      case 'spawn': if (b.onGround) this.state = 'walk'; break;
      case 'walk': {
        this.dir = sign(dx) || this.dir;
        this.facing = this.dir;
        b.vx = approach(b.vx, this.dir * 58, 500 * dt);
        if (b.onGround) {
          if (this.pitAhead()) { b.vy = -330; b.vx = this.dir * 120; }
          else if (dy < -40 && Math.abs(dx) < 70 && Math.random() < 0.9 * dt) { b.vy = -430; b.vx = this.dir * 80; }
        }
        if (Math.abs(dx) < 24 && Math.abs(dy) < 22 && this.cd <= 0 && !this.hero.dead) { this.state = 'windup'; this.timer = 0.42; }
        break;
      }
      case 'windup':
        b.vx = approach(b.vx, 0, 900 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'lunge'; this.timer = 0.22; b.vx = this.dir * 230; b.vy = Math.min(b.vy, -70); }
        break;
      case 'lunge':
        this.attackActive = true;
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'recover'; this.timer = 0.55; }
        break;
      case 'recover':
        if (b.onGround) b.vx = approach(b.vx, 0, 800 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'walk'; this.cd = rand(0.3, 0.9); }
        break;
      default: this.state = 'walk';
    }
  }

  pitAhead() {
    const b = this.body;
    const ahead = b.x + this.dir * (b.hw + 8);
    return b.y + b.hh >= GROUND_Y - 2 && ahead > PIT.x && ahead < PIT.x + PIT.w && !(b.x > PIT.x && b.x < PIT.x + PIT.w);
  }

  // ---------------- brute ----------------
  updateBrute(dt) {
    const b = this.body, h = this.hero.body;
    const dx = h.x - b.x, dy = h.y - b.y;
    switch (this.state) {
      case 'spawn': if (b.onGround) { this.state = 'walk'; this.world.camera.shake(0.3); sfx.thud(500); } break;
      case 'walk':
        this.dir = sign(dx) || this.dir; this.facing = this.dir;
        if (b.onGround) b.vx = approach(b.vx, this.dir * 32, 300 * dt);
        if (b.onGround && this.pitAhead()) { b.vy = -300; b.vx = this.dir * 110; }
        if (b.onGround && Math.abs(dx) < 170 && Math.abs(dy) < 50 && this.cd <= 0 && !this.hero.dead) {
          this.state = 'windup'; this.timer = 0.8; sfx.charge();
        }
        break;
      case 'windup':
        b.vx = approach(b.vx, 0, 600 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'charge'; this.timer = 1.3; }
        break;
      case 'charge':
        this.attackActive = true;
        if (b.onGround) b.vx = approach(b.vx, this.dir * 420, 2400 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'recover'; this.timer = 0.8; this.cd = 2.5; }
        break;
      case 'recover':
        b.vx = approach(b.vx, 0, 900 * dt);
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'walk';
        break;
      default: this.state = 'walk';
    }
  }

  // Called by the world when this body hits a wall/ground.
  onImpact(r, vxIn) {
    if (this.type === 'brute' && this.state === 'charge' && r.hitX && Math.abs(vxIn) > 250) {
      this.state = 'recover'; this.timer = 0; this.stun = 1.6; this.cd = 2.5;
      this.body.vx = -sign(vxIn) * 120; this.body.vy = -160;
      this.world.damage(this, 25, this.body.x + sign(vxIn) * this.body.hw, this.body.y, -sign(vxIn), 0, 'wall');
      this.world.camera.shake(0.5);
      sfx.thud(800);
    }
    if (this.type === 'flyer' && this.state === 'dive' && (r.hitX || r.hitY)) {
      this.state = 'hover'; this.stun = 0.9; this.cd = rand(1.8, 3);
      this.world.particles.dust(this.body.x, this.body.y + 4, 5);
      sfx.thud(250);
    }
  }

  // ---------------- flyer ----------------
  updateFlyer(dt, physicsOwned) {
    const b = this.body, h = this.hero.body;
    if (physicsOwned) {
      // flaps against gravity while hooked, drops while stunned
      const lift = this.hooked > 0 && !this.flung ? 0.55 : this.stun > 0 ? 0.1 : 0.25;
      b.vy += CFG.gravity * (1 - lift) * dt;
      if (b.onGround) b.vx = approach(b.vx, 0, 500 * dt);
      if (this.state === 'dive') this.state = 'hover';
      return;
    }
    if (this.state === 'spawn') this.state = 'hover';
    if (this.state === 'hover') {
      const side = b.x < h.x ? -1 : 1;
      const tx = clamp(h.x + side * 55, 20, 430);
      const ty = Math.max(-10, h.y - 78 + Math.sin(this.t * 2.3) * 8);
      const d = norm(tx - b.x, ty - b.y);
      const sp = Math.min(115, d.l * 2.5);
      b.vx = approach(b.vx, d.x * sp, 420 * dt);
      b.vy = approach(b.vy, d.y * sp, 420 * dt);
      this.facing = sign(h.x - b.x) || 1;
      if (this.cd <= 0 && !this.hero.dead && Math.abs(b.y - h.y) > 30) {
        this.state = 'telegraph'; this.timer = 0.6; this.diveTarget = { x: h.x, y: h.y };
        sfx.screech();
      }
    } else if (this.state === 'telegraph') {
      b.vx = approach(b.vx, 0, 600 * dt); b.vy = approach(b.vy, -20, 600 * dt);
      this.diveTarget.x += (h.x - this.diveTarget.x) * Math.min(1, dt * 2);
      this.diveTarget.y += (h.y - this.diveTarget.y) * Math.min(1, dt * 2);
      this.timer -= dt;
      if (this.timer <= 0) {
        const d = norm(this.diveTarget.x - b.x, this.diveTarget.y - b.y);
        b.vx = d.x * 310; b.vy = d.y * 310;
        this.state = 'dive'; this.timer = 1.2;
      }
    } else if (this.state === 'dive') {
      this.attackActive = true;
      this.timer -= dt;
      if (this.timer <= 0) { this.state = 'hover'; this.cd = rand(2, 3.5); }
    } else this.state = 'hover';
  }

  attackDamage() { return this.type === 'brute' ? 2 : 1; }
}
