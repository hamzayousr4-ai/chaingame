// The hero: run, jump, aim. All attacking is done by the chain.
import { Body } from '../physics/body.js';
import { moveBody } from '../physics/collide.js';
import { CFG } from './config.js';
import { approach, clamp, norm, angleDiff } from '../core/math.js';
import { sfx } from '../core/audio.js';

export class Hero {
  constructor(world, x, y) {
    this.world = world;
    this.kind = 'hero';
    this.body = new Body(x, y, 10, 20, CFG.heroMass);
    this.facing = 1;
    this.swingDir = 1;
    this.hp = CFG.heroHP;
    this.inv = 0;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.jumping = false;
    this.aim = { x: 1, y: 0 };
    this.aimTarget = null;
    this.runPhase = 0;
    this.hurtFlash = 0;
    this.launchGlow = 0;
    this.dead = false;
    this.hitsTaken = 0;
    this.diveCD = 0;
    // presentation only: lean (shear), squash/stretch, pose timers, motion trail
    this.lean = 0;
    this.squash = 0;       // >0 squash (landing), <0 stretch (jump)
    this.throwPose = 0;
    this.yankPose = 0;
    this.fastFall = false;
    this.trail = [];
    this.wasGround = false;
    // little scarf tail, purely visual
    this.scarf = Array.from({ length: 4 }, () => ({ x: x, y: y, ox: x, oy: y }));
  }

  hand() {
    const b = this.body;
    return { x: b.x + this.facing * 4, y: b.y - 2 };
  }

  computeAim(input) {
    const h = this.hand();
    let ax, ay;
    if (input.device === 'pad') {
      if (input.aimStick.active) { ax = input.aimStick.x; ay = input.aimStick.y; }
      else { ax = this.facing; ay = -0.25; }
      // light aim assist toward hookables in a narrow cone
      const a0 = Math.atan2(ay, ax);
      let best = null, bestD = 0.21;
      for (const t of this.world.hookables()) {
        const d = Math.hypot(t.x - h.x, t.y - h.y);
        if (d > CFG.chainLength || d < 8) continue;
        const dd = Math.abs(angleDiff(a0, Math.atan2(t.y - h.y, t.x - h.x)));
        if (dd < bestD) { bestD = dd; best = t; }
      }
      if (best) {
        const a1 = Math.atan2(best.y - h.y, best.x - h.x);
        const a = a0 + angleDiff(a0, a1) * CFG.aimAssist;
        ax = Math.cos(a); ay = Math.sin(a);
      }
    } else {
      ax = input.mouse.x - h.x; ay = input.mouse.y - h.y;
    }
    const n = norm(ax, ay);
    if (n.l > 0) this.aim = { x: n.x, y: n.y };
  }

  update(dt, input) {
    const b = this.body, w = this.world, chain = w.chain;
    this.inv = Math.max(0, this.inv - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.launchGlow = Math.max(0, this.launchGlow - dt);
    this.diveCD = Math.max(0, this.diveCD - dt);
    this.throwPose = Math.max(0, this.throwPose - dt);
    this.yankPose = Math.max(0, this.yankPose - dt);
    this.squash *= Math.max(0, 1 - dt * 14);
    if (this.dead) { b.vx = approach(b.vx, 0, 600 * dt); b.vy += CFG.gravity * dt; return; }

    this.computeAim(input);
    const mx = input.moveX;
    const swinging = chain.state === 'hooked' && chain.heroAttached && !b.onGround && chain.pathLen >= chain.len * 0.97;

    if (swinging) {
      // Pump the swing: input pushes along the tangent of the rope.
      const p = chain.heroPivot();
      const r = norm(b.x - p.x, b.y - p.y);
      const tx = -r.y, ty = r.x;
      const at = mx * CFG.swingForce * tx;
      b.vx += tx * at * dt; b.vy += ty * at * dt;
    } else {
      const target = mx * CFG.heroRun;
      // A taut chain to something heavier drags you: feet slide instead of gripping.
      const dragged = chain.state === 'hooked' && chain.heroAttached && chain.pathLen >= chain.len * 0.98 &&
        chain.a.kind === 'body' && chain.a.body.mass > b.mass;
      const grip = dragged ? 0.15 : 1;
      const accel = (b.onGround ? (mx ? CFG.heroAccelGround : CFG.heroFriction) : CFG.heroAccelAir) * grip;
      // don't kill momentum in the air above run speed (launches, flings)
      if (b.onGround || Math.abs(b.vx) <= CFG.heroRun || Math.sign(target) !== Math.sign(b.vx)) {
        b.vx = approach(b.vx, target, accel * dt);
      }
    }
    b.vy += CFG.gravity * dt;
    // fast-fall dive: hold down in the air (not while hooked) to drop onto enemies
    this.fastFall = !b.onGround && input.moveY > 0 && !(chain.state === 'hooked' && chain.heroAttached);
    if (this.fastFall) b.vy = approach(b.vy, 640, 2600 * dt);
    if (b.vy > 900) b.vy = 900;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 950) { b.vx *= 950 / sp; b.vy *= 950 / sp; }

    // jump: buffered, coyote time, variable height, or jump off a swing
    this.coyote = b.onGround ? 0.1 : Math.max(0, this.coyote - dt);
    if (input.pressed.jump) this.jumpBuf = 0.12; else this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    if (this.jumpBuf > 0) {
      if (this.coyote > 0) {
        b.vy = -CFG.heroJump; this.coyote = 0; this.jumpBuf = 0; this.jumping = true; this.squash = -0.14;
        b.onGround = false; sfx.jump(); w.particles.dust(b.x, b.y + b.hh, 4);
      } else if (chain.state === 'hooked' && chain.heroAttached) {
        chain.release();
        b.vy = Math.min(b.vy, 0) - 180; this.jumpBuf = 0; this.jumping = false;
        sfx.jump();
      }
    }
    if (this.jumping && !input.held.jump && b.vy < -100) { b.vy *= 0.55; this.jumping = false; }
    if (b.vy >= 0) this.jumping = false;

    if (Math.abs(b.vx) > 60) this.swingDir = Math.sign(b.vx);
    const aimingChain = chain.state === 'out' || chain.state === 'hooked' || input.held.launch || input.pressed.launch || input.pressed.tether;
    const prevFacing = this.facing;
    if (aimingChain) this.facing = this.aim.x >= 0 ? 1 : -1;
    else if (mx) this.facing = Math.sign(mx);
    if (this.facing !== prevFacing) this.computeAim(input); // hand moved: re-aim from the new hand

    this.runPhase += Math.abs(b.vx) * dt * 0.09;

    // lean: into the run, along the rope while swinging, toward a throw, away on a yank
    let target = 0;
    if (swinging) {
      const p = chain.heroPivot();
      target = clamp(-(p.x - b.x) / Math.max(12, b.y - p.y), -0.7, 0.7);
    } else if (!b.onGround) target = clamp(-b.vx / 900, -0.35, 0.35);
    else target = clamp(-b.vx / 1300, -0.14, 0.14);
    if (this.throwPose > 0) target = -this.aim.x * 0.35;
    if (this.yankPose > 0) target = this.aim.x * 0.4;
    this.lean += (target - this.lean) * Math.min(1, dt * 14);
    // skid dust when reversing at speed
    if (b.onGround && mx && Math.sign(mx) !== Math.sign(b.vx) && Math.abs(b.vx) > 110 && Math.random() < dt * 30) w.particles.dust(b.x, b.y + b.hh, 1, 40);
  }

  move(dt) {
    const b = this.body, w = this.world;
    const vyIn = b.vy;
    const r = moveBody(b, b.vx * dt, b.vy * dt, w.solidsFor(b, this), 0);
    const ground = r.hitY > 0;
    if (ground && !this.wasGround && vyIn > 180) {
      this.squash = Math.min(0.3, vyIn / 2200);
      if (vyIn > 250) { sfx.land(vyIn); w.particles.dust(b.x, b.y + b.hh, vyIn > 550 ? 8 : 3, vyIn > 550 ? 70 : 30); }
      if (vyIn > 550) w.camera.shake(0.12);
    }
    // afterimage trail when moving fast
    const sp = Math.hypot(b.vx, b.vy);
    const lastT = this.trail[this.trail.length - 1];
    if (sp > 430 && (!lastT || Math.hypot(b.x - lastT.x, b.y - lastT.y) > 9)) this.trail.push({ x: b.x, y: b.y, lean: this.lean, f: this.facing, t: 0.1 });
    for (const t of this.trail) t.t -= dt;
    while (this.trail.length && this.trail[0].t <= 0) this.trail.shift();
    if (this.trail.length > 3) this.trail.shift();
    b.onGround = ground || (this.wasGround && this.groundProbe());
    this.wasGround = b.onGround;
  }

  groundProbe() {
    const b = this.body;
    if (b.vy < 0) return false;
    for (const s of this.world.solidsFor(b, this)) {
      if (b.x + b.hw > s.x && b.x - b.hw < s.x + s.w && Math.abs(b.y + b.hh - s.y) < 1.5) return true;
    }
    return false;
  }

  updateScarf(dt) {
    const b = this.body;
    const nx = b.x - this.facing * 2, ny = b.y - 6;
    const s = this.scarf;
    s[0].x = nx; s[0].y = ny;
    for (let i = 1; i < s.length; i++) {
      const p = s[i];
      const vx = (p.x - p.ox) * 0.9, vy = (p.y - p.oy) * 0.9;
      p.ox = p.x; p.oy = p.y;
      p.x += vx - this.facing * 0.15; p.y += vy + 0.04;
      const q = s[i - 1];
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1;
      p.x = q.x + dx / d * 2.5; p.y = q.y + dy / d * 2.5;
    }
  }

  hurt(dmg, dirX) {
    if (this.inv > 0 || this.dead) return false;
    const b = this.body, w = this.world;
    this.hp -= dmg;
    this.hitsTaken++;
    this.inv = 0.9;
    this.hurtFlash = 0.25;
    b.vx = clamp(dirX, -1, 1) * 230; b.vy = -210;
    w.hitstop.add(0.07 * CFG.hitStop);
    w.camera.shake(0.4);
    sfx.hurt();
    w.particles.sparks(b.x, b.y, dirX, -0.5, 8, 180);
    if (this.hp <= 0) { this.hp = 0; this.dead = true; w.onHeroDeath(); }
    return true;
  }
}
