// The hero: run, jump, aim. All attacking is done by the chain.
import { Body } from '../physics/body.js';
import { moveBody } from '../physics/collide.js';
import { CFG, HEADS } from './config.js';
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
    this.maxHp = CFG.heroHP;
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
    // walls and momentum
    this.wallDir = 0;          // -1 wall on the left, 1 on the right, 0 none
    this.lastWallDir = 0;
    this.wallSliding = false;
    this.wallCoyote = 0;
    this.wallLock = 0;
    this.sliding = false;
    this.slideJumpWindow = 0;
    this.wallChain = 0;
    this.lastKickBox = null;
    this.wasGround = false;
    // movement overhaul: sprint build-up, slam, bark climbing, rolls, and the animation state
    this.runT = 0;             // s spent running one way on the ground
    this.slam = null;          // { phase: 'wind'|'drop', t }
    this.slamBounce = 0;       // jump window after a slam lands
    this.hops = 0;             // climbing kicks used since the ground
    this.roll = 0;             // landing roll timer
    this.anim = 'idle'; this.animT = 0; this.landT = 0; this.swingRelease = 0;
    // little scarf tail, purely visual
    this.scarf = Array.from({ length: 7 }, () => ({ x: x, y: y, ox: x, oy: y }));
  }

  // Never stay stuck. (1) If the body overlaps stone or a crate (a gate,
  // crate or cage shoved into you), push out the shortest way, preferring up.
  // (2) If you've been pushing a direction on the ground for a while, there's
  // no wall that way, and you haven't moved, hop free and let go of the chain.
  unstick(dt) {
    const b = this.body, w = this.world;
    for (const s of w.solidsFor(b, this)) {
      if (s.mat === 'bound') continue;
      const ox = Math.min(b.x + b.hw, s.x + s.w) - Math.max(b.x - b.hw, s.x);
      const oy = Math.min(b.y + b.hh, s.y + s.h) - Math.max(b.y - b.hh, s.y);
      if (ox <= 0.5 || oy <= 0.5) continue;   // touching is fine; only real overlap is fixed
      const up = b.y + b.hh - s.y;                 // lift onto it
      if (up <= oy && up < 14) b.y -= up + 0.01;
      else if (ox < oy) b.x += (b.x < s.x + s.w / 2 ? -ox : ox) + (b.x < s.x + s.w / 2 ? -0.01 : 0.01);
      else b.y += (b.y < s.y + s.h / 2 ? -oy : oy) + (b.y < s.y + s.h / 2 ? -0.01 : 0.01);
    }
    const mx = this._input ? this._input.moveX : 0;
    // a wall or crate right in front is a real block, not a glitch
    const ax = b.x + mx * (b.hw + 1.5);
    const blocked = w.solidsFor(b, this).some((q) => q.mat !== 'bound' && ax >= q.x && ax <= q.x + q.w && b.y + b.hh - 3 > q.y && b.y - b.hh + 3 < q.y + q.h);
    const pushing = mx !== 0 && b.onGround && !blocked && this.wallDir !== mx && !this.dead;
    if (this.stuckX === undefined) this.stuckX = b.x;   // (was never set if you held a direction from the spawn: a phantom hop after 0.6 s)
    if (pushing && Math.abs(b.x - this.stuckX) < 0.3) this.stuckT = (this.stuckT || 0) + dt;
    else { this.stuckT = 0; this.stuckX = b.x; }
    if (!pushing) this.stuckX = b.x;
    if (this.stuckT > 0.6) {
      this.stuckT = 0;
      b.y -= 2; b.vy = -180; b.vx = mx * 80; b.onGround = false;
      if (w.chain.state === 'hooked') w.chain.release();
      w.events.push({ t: w.time, type: 'hero', kind: 'unstuck', x: Math.round(b.x), y: Math.round(b.y) });
    }
  }

  // The chain is pulled from a steady point at the hero's side: what the physics
  // sees must not jump when the drawn pose changes (a swing pose puts the hands
  // overhead, 10 px higher: moving the rope's end with it yanked the hero about).
  // The chain leaves from his hand in the frame being shown. When the hand moves
  // (a new pose), the rope is lengthened or shortened by exactly how far the hand
  // moved along it (see easeGrip), so the hand moves and the body never feels it.
  hand() {
    const b = this.body, o = this.handOff;
    if (o) return { x: b.x + o.x, y: b.y + b.hh + o.y };
    return { x: b.x + this.facing * 4, y: b.y - 2 };
  }
  grip() { return this.hand(); }

  computeAim(input) {
    const h = this.hand();
    this.aimPoint = null;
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
      // the mouse is in view coordinates: add the camera to get world coordinates
      const cam = this.world.camera;
      ax = input.mouse.x + cam.x - h.x; ay = input.mouse.y + cam.y - h.y;
      this.aimPoint = { x: input.mouse.x + cam.x, y: input.mouse.y + cam.y };
    }
    const n = norm(ax, ay);
    if (n.l > 0) this.aim = { x: n.x, y: n.y };
  }

  update(dt, input) {
    const b = this.body, w = this.world, chain = w.chain;
    this.inv = Math.max(0, this.inv - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.launchGlow = Math.max(0, this.launchGlow - dt);
    this.healPulse = Math.max(0, (this.healPulse || 0) - dt);
    this.diveCD = Math.max(0, this.diveCD - dt);
    this.throwPose = Math.max(0, this.throwPose - dt);
    this.yankPose = Math.max(0, this.yankPose - dt);
    this.squash *= Math.max(0, 1 - dt * 14);
    if (this.dead) { b.vx = approach(b.vx, 0, 600 * dt); b.vy += CFG.gravity * dt; return; }

    this.computeAim(input);
    this._input = input;
    const mx = input.moveX;
    const hooked = chain.state === 'hooked' && chain.heroAttached;
    const swinging = hooked && !b.onGround && chain.pathLen >= chain.len * 0.97;
    this.wallLock = Math.max(0, this.wallLock - dt);
    this.slideJumpWindow = Math.max(0, this.slideJumpWindow - dt);

    // --- wall slide: airborne, against a wall, holding into it, falling ---
    this.wallSliding = !b.onGround && !hooked && this.wallDir !== 0 && mx === this.wallDir && b.vy > 0;
    if (!b.onGround && this.wallDir !== 0 && !hooked) { this.wallCoyote = 0.12; this.lastWallDir = this.wallDir; this.wallBoxCoyote = this.wallBox; }
    if (b.onGround || hooked) { this.wallChain = 0; this.lastKickBox = null; }
    else this.wallCoyote = Math.max(0, this.wallCoyote - dt);

    if (swinging) {
      // Pump the swing: input pushes along the tangent of the rope.
      const p = chain.heroPivot();
      const r = norm(b.x - p.x, b.y - p.y);
      const tx = -r.y, ty = r.x;
      const at = mx * CFG.swingForce * tx;
      b.vx += tx * at * dt; b.vy += ty * at * dt;
    } else {
      // after a wall jump, briefly ignore input back toward the wall so you actually leave it
      const mxEff = this.wallLock > 0 && mx === this.lastWallDir ? 0 : mx;
      // running builds to a sprint; turning, stopping or a wall resets it (the air keeps it)
      if (b.onGround) {
        if (mxEff && Math.sign(b.vx) === mxEff && Math.abs(b.vx) > CFG.heroRun * 0.85 && this.wallDir !== mxEff) this.runT += dt;
        else if (!mxEff || Math.sign(b.vx) !== mxEff) this.runT = 0;
      }
      const build = Math.min(1, this.runT / CFG.sprintBuild);
      const target = mxEff * (CFG.heroRun + (CFG.heroSprint - CFG.heroRun) * build * build);
      // A taut chain to something heavier drags you: feet slide instead of gripping.
      const dragged = hooked && chain.pathLen >= chain.len * 0.98 && chain.a.kind === 'body' && chain.a.body.mass > b.mass;
      const grip = dragged ? 0.15 : 1;
      const fast = Math.abs(b.vx) > Math.max(CFG.heroRun, Math.abs(target)) * 1.15;
      if (b.onGround && fast && Math.sign(mxEff) !== -Math.sign(b.vx)) {
        // momentum slide: landing or swinging in fast carries you along the floor
        this.sliding = true;
        b.vx = approach(b.vx, target, 380 * grip * dt);
        if (Math.random() < dt * 40) w.particles.dust(b.x - Math.sign(b.vx) * 3, b.y + b.hh, 1, 25);
        sfx.scrape(Math.abs(b.vx));
      } else {
        this.sliding = false;
        const accel = (b.onGround ? (mxEff ? CFG.heroAccelGround : CFG.heroFriction) : CFG.heroAccelAir) * grip;
        // don't kill momentum in the air above run speed (launches, flings, wall jumps)
        if (b.onGround || Math.abs(b.vx) <= CFG.heroRun || Math.sign(target) !== Math.sign(b.vx)) {
          b.vx = approach(b.vx, target, accel * dt);
        }
      }
    }
    if (b.onGround) this.sliding = this.sliding && b.onGround; else this.sliding = false;
    if (this.sliding) this.slideJumpWindow = 0.1;

    // --- gravity with a nicer arc (only when not on the chain, so swings stay true) ---
    let gMul = 1;
    if (!hooked) {
      if (b.vy > 0) gMul = 1.22;                                       // fall a bit faster than you rise
      if (this.jumping && input.held.jump && Math.abs(b.vy) < 70) gMul = 0.55;  // float at the apex
    }
    b.vy += CFG.gravity * gMul * dt;
    if (this.wallSliding) {
      b.vy = Math.min(b.vy, this.onBark(this.wallBox) ? 55 : 95);
      if (Math.random() < dt * 25) w.particles.dust(b.x + this.wallDir * b.hw, b.y - 4, 1, 10);
      sfx.scrape(160);
    }
    // fast-fall dive: hold down in the air (not while hooked) to drop onto enemies
    // slam: press down in the air. A beat of hang, then straight down hard.
    if (input.pressed.down && !b.onGround && !hooked && !this.slam && !this.wallSliding) {
      this.slam = { phase: 'wind', t: 0.09 }; b.vx *= 0.25; b.vy = -60; this.squash = 0.12; this.jumping = false;
      sfx.jump();
    }
    if (this.slam) {
      if (hooked || b.onGround && this.slam.phase === 'wind') this.slam = null;
      else if (this.slam.phase === 'wind') { b.vy = approach(b.vy, 0, 1200 * dt); b.vx *= Math.max(0, 1 - dt * 12); this.slam.t -= dt; if (this.slam.t <= 0) { this.slam.phase = 'drop'; this.squash = -0.3; } }
      else { b.vy = CFG.slamSpeed; b.vx = approach(b.vx, mx * 60, 600 * dt); if (Math.random() < dt * 50) w.particles.dust(b.x, b.y - b.hh, 1, 8); }
    }
    this.fastFall = !!(this.slam && this.slam.phase === 'drop');
    if (b.vy > 900) b.vy = 900;
    this.slamBounce = Math.max(0, this.slamBounce - dt);
    this.roll = Math.max(0, this.roll - dt);
    this.swingRelease = Math.max(0, this.swingRelease - dt);
    if (b.onGround) this.hops = 0;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 950) { b.vx *= 950 / sp; b.vy *= 950 / sp; }

    // --- jump: ground (buffered, coyote), wall jump, or jump off a swing ---
    this.coyote = b.onGround ? 0.1 : Math.max(0, this.coyote - dt);
    if (input.pressed.jump) this.jumpBuf = 0.12; else this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    if (this.jumpBuf > 0) {
      if (this.coyote > 0) {
        b.vy = -CFG.heroJump; this.coyote = 0; this.jumpBuf = 0; this.jumping = true; this.squash = -0.14;
        // a jump right out of a slam bounces you high; a jump at sprint goes long and a touch lower
        if (this.slamBounce > 0) { b.vy = -CFG.heroJump * 1.35; this.slamBounce = 0; w.particles.ring(b.x, b.y + b.hh); this.launchGlow = 0.3; }
        else if (this.runT > CFG.sprintBuild * 0.8) { b.vx *= 1.06; b.vy = -CFG.heroJump * 0.96; }
        // slide-jump: jumping out of a momentum slide keeps the speed and adds a little
        if (this.slideJumpWindow > 0) { b.vx *= 1.08; b.vy -= 30; w.particles.sparks(b.x, b.y + b.hh, 0, -1, 4, 90); }
        b.onGround = false; sfx.jump(); w.particles.dust(b.x, b.y + b.hh, 4);
      } else if (this.wallCoyote > 0 && !hooked && this.onBark(this.wallBoxCoyote) && mx === this.lastWallDir && this.hops < CFG.barkHops) {
        // climbing a trunk: holding into the bark, a jump is a kick straight up it
        this.hops++;
        b.vy = -330 * Math.pow(0.94, this.hops - 1); b.vx = -this.lastWallDir * 25;
        this.wallCoyote = 0; this.jumpBuf = 0; this.jumping = false; this.squash = -0.12; this.climbKick = 0.2;
        w.particles.dust(b.x + this.lastWallDir * b.hw, b.y + 4, 3, 30);
        sfx.wallJump();
      } else if (this.wallCoyote > 0 && !hooked) {
        const away = -this.lastWallDir;
        // chaining jumps off the SAME wall loses height each time; switching walls or landing resets it
        const sameWall = this.lastKickBox && this.lastKickBox === this.wallBoxCoyote;
        this.wallChain = sameWall ? this.wallChain + 1 : 0;
        this.lastKickBox = this.wallBoxCoyote;
        b.vx = away * CFG.wallJumpX; b.vy = -CFG.wallJumpY * Math.pow(0.72, this.wallChain);
        this.wallLock = 0.16; this.wallCoyote = 0; this.jumpBuf = 0; this.jumping = true;
        this.facing = away; this.squash = -0.16; this.wallKick = 0.12;
        w.particles.dust(b.x - away * b.hw, b.y + 2, 6, 50);
        sfx.wallJump();
      } else if (hooked) {
        // letting go of a swing keeps every bit of its speed, plus a little lift
        chain.release();
        const sp0 = Math.hypot(b.vx, b.vy);
        b.vx *= 1.1; b.vy = Math.min(b.vy, 0) - 180; this.jumpBuf = 0; this.jumping = false;
        this.swingRelease = 0.35; this.runT = sp0 > 300 ? CFG.sprintBuild : this.runT;
        if (sp0 > 300) { this.launchGlow = 0.25; w.particles.sparks(b.x, b.y, -Math.sign(b.vx), 0, 5, 140); }
        sfx.jump();
      }
    }
    if (this.jumping && !input.held.jump && b.vy < -100) { b.vy *= 0.55; this.jumping = false; }
    if (b.vy >= 0) this.jumping = false;
    this.wallKick = Math.max(0, (this.wallKick || 0) - dt);

    if (Math.abs(b.vx) > 60) this.swingDir = Math.sign(b.vx);
    const aimingChain = chain.state === 'out' || chain.state === 'hooked' || input.held.launch || input.pressed.launch || input.pressed.tether;
    const prevFacing = this.facing;
    if (aimingChain) this.facing = this.aim.x >= 0 ? 1 : -1;
    else if (this.wallSliding) this.facing = -this.wallDir;
    else if (this.wallLock > 0) { /* keep facing away from the wall we kicked off */ }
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
    if (this.sliding) target = clamp(b.vx / 900, -0.3, 0.3);   // lean back into a slide
    if (this.wallSliding) target = 0;
    if (this.throwPose > 0) target = -this.aim.x * 0.35;
    if (this.yankPose > 0) target = this.aim.x * 0.4;
    this.lean += (target - this.lean) * Math.min(1, dt * 14);
    // skid dust when reversing at speed
    this.skidding = b.onGround && mx && Math.sign(mx) !== Math.sign(b.vx) && Math.abs(b.vx) > 110;
    if (this.skidding && Math.random() < dt * 30) { w.particles.dust(b.x, b.y + b.hh, 1, 40); sfx.scrape(Math.abs(b.vx) * 0.6); }
    this.climbKick = Math.max(0, (this.climbKick || 0) - dt);
    this.landT = Math.max(0, this.landT - dt);
    this.mantleT = Math.max(0, (this.mantleT || 0) - dt);
    this.updateAnim(dt, swinging, hooked);
    this.easeGrip(dt);
  }

  // Move the grip toward the hand of the current frame, keeping the rope's far
  // end exactly where it was: the rope length changes by the hand's move along it.
  easeGrip(dt) {
    if (!this.handTarget) return;
    const t = this.handTarget, chain = this.world.chain;
    if (!this.handOff) { this.handOff = { x: t.x, y: t.y }; return; }
    const o = this.handOff, before = this.hand();
    const k = Math.sign(o.x) !== Math.sign(t.x) && Math.abs(t.x) > 2 ? 1 : Math.min(1, dt * 25);
    o.x += (t.x - o.x) * k; o.y += (t.y - o.y) * k;
    const after = this.hand();
    const live = chain.b && chain.b.kind === 'hero' && (chain.state === 'hooked' || chain.state === 'out' || chain.state === 'tethered' || chain.state === 'tetherOut');
    if (!live) return;
    const P = chain.heroPivot(), L = Math.hypot(P.x - before.x, P.y - before.y);
    if (L < 1) return;
    const ux = (P.x - before.x) / L, uy = (P.y - before.y) / L;
    chain.len = Math.max(4, chain.len - ((after.x - before.x) * ux + (after.y - before.y) * uy));
  }

  // Which animation the hero is in. The renderer plays frames of this name;
  // animT is the time since it began, so one-shots (land, kick) play from the start.
  updateAnim(dt, swinging, hooked) {
    const b = this.body, chain = this.world.chain;
    let a;
    if (this.dead) a = 'hurt';
    else if (this.hurtFlash > 0) a = 'hurt';
    else if (this.slam) a = this.slam.phase === 'wind' ? 'slamWind' : 'slam';
    else if (this.throwPose > 0) a = 'throw';
    else if (swinging) a = 'swing';
    else if (hooked && !b.onGround && chain.a.kind === 'static' && this._input && this._input.held.reel) a = 'zip';
    else if (this.wallSliding) a = 'wallSlide';
    else if (this.climbKick > 0) a = 'climb';
    else if (this.wallKick > 0) a = 'wallKick';
    else if (this.roll > 0) a = 'roll';
    else if ((this.mantleT || 0) > 0) a = 'mantle';
    else if (b.onGround) {
      if (this.slamBounce > 0) a = 'slamLand';
      else if (this.landT > 0) a = 'land';
      else if (this.sliding) a = 'slide';
      else if (this.skidding) a = 'skid';
      else if (Math.abs(b.vx) > CFG.heroRun * 1.15) a = 'sprint';
      else if (Math.abs(b.vx) > 20) a = 'run';
      else a = 'idle';
    } else if (b.vy < -120) a = 'rise';
    else if (b.vy < 120) a = 'apex';
    else a = 'fall';
    if (a !== this.anim) { this.anim = a; this.animT = 0; } else this.animT += dt;
  }

  // Is this wall a tree's bark (a trunk you can climb by kicks)?
  onBark(box) {
    const T = this.world.level && this.world.level.trunks;
    if (!box || !T) return false;
    const cx = box.x + box.w / 2, cy = this.body.y;
    return T.some((t) => cx >= t.x - 1 && cx <= t.x + t.w + 1 && cy >= t.y - 4 && cy <= t.y + t.h);
  }

  // A slam lands: a shockwave that throws nearby enemies up and stuns them.
  slamLand() {
    const b = this.body, w = this.world;
    this.slam = null; this.slamBounce = 0.22; this.squash = 0.35;
    w.camera.kick(0, 1, 3); w.camera.shake(0.35); w.hitstop.add(0.05 * CFG.hitStop);
    w.particles.ring(b.x, b.y + b.hh);
    w.particles.dust(b.x - 6, b.y + b.hh, 6, 90); w.particles.dust(b.x + 6, b.y + b.hh, 6, 90);
    if (w.critters) w.critters.shake(b.x, b.y, 1);
    sfx.hardLand(900);
    for (const e of w.enemies) {
      if (e.dead) continue;
      const dx = e.body.x - b.x, dy = e.body.y - b.y;
      const SL = (HEADS[w.head] || HEADS.scythe).slam;
      if (Math.abs(dx) > 44 * SL || Math.abs(dy) > 26 * SL) continue;
      const dir = Math.sign(dx) || 1;
      e.body.vx = dir * 170 * SL; e.body.vy = -260 * SL; e.stun = Math.max(e.stun || 0, 0.8 * SL);
      w.damage(e, 12 * SL, e.body.x, e.body.y + e.body.hh, dir, -1, 'slam', { speed: CFG.slamSpeed, source: 'hero', moverMass: b.mass });
    }
    w.events.push({ t: w.time, type: 'hero', kind: 'slam', x: Math.round(b.x), y: Math.round(b.y) });
  }

  move(dt) {
    const b = this.body, w = this.world;
    this.unstick(dt);
    const vyIn = b.vy;
    const r = moveBody(b, b.vx * dt, b.vy * dt, w.solidsFor(b, this), 0, w.chain.state === 'hooked' && w.chain.heroAttached ? 0 : 9);
    const ground = r.hitY > 0;
    if (ground && !this.wasGround && this.slam && this.slam.phase === 'drop') this.slamLand();
    else if (ground && !this.wasGround && vyIn > 380 && Math.abs(b.vx) > 150 && this._input && Math.sign(this._input.moveX) === Math.sign(b.vx)) {
      // a fast landing while running on: roll through it and keep the speed
      this.roll = 0.28; this.squash = 0.1; this.runT = Math.max(this.runT, CFG.sprintBuild * 0.7);
      w.particles.dust(b.x, b.y + b.hh, 4, 40); sfx.land(vyIn * 0.6);
    } else if (ground && !this.wasGround && vyIn > 120) {
      if (vyIn > 250) this.landT = Math.min(0.18, vyIn / 3000);
      // landing reads by height: a soft tap, a dust puff, or a hard landing with a dip and a thump
      this.squash = Math.min(0.32, vyIn / 2000);
      if (vyIn > 250) { sfx.land(vyIn); w.particles.dust(b.x, b.y + b.hh, Math.round(2 + vyIn / 90), 20 + vyIn / 12); }
      if (vyIn > 420) { if (w.critters) w.critters.shake(b.x, b.y, Math.min(1, (vyIn - 380) / 300)); sfx.hardLand(vyIn); w.particles.spray(b.x, b.y + b.hh, 0, -1, Math.round(vyIn / 80), 60 + vyIn / 8); w.camera.kick(0, 1, Math.min(2.5, (vyIn - 420) / 160)); }
    }
    // first step from standing: a little push-off puff
    if (ground && Math.abs(b.vx) > 40 && Math.abs(this.prevVx || 0) < 15) w.particles.dust(b.x - Math.sign(b.vx) * 4, b.y + b.hh, 2, 20);
    this.prevVx = b.vx;
    // afterimage trail when moving fast
    const sp = Math.hypot(b.vx, b.vy);
    const lastT = this.trail[this.trail.length - 1];
    if (sp > 430 && (!lastT || Math.hypot(b.x - lastT.x, b.y - lastT.y) > 9)) this.trail.push({ x: b.x, y: b.y, lean: this.lean, f: this.facing, t: 0.1 });
    for (const t of this.trail) t.t -= dt;
    while (this.trail.length && this.trail[0].t <= 0) this.trail.shift();
    if (this.trail.length > 3) this.trail.shift();
    b.onGround = ground || (this.wasGround && this.groundProbe());
    this.wasGround = b.onGround;
    this.probeWalls();
    this.tryMantle();
  }

  // Is there a wall face touching our left or right side? (invisible bounds don't count)
  probeWalls() {
    const b = this.body;
    this.wallDir = 0;
    this.wallBox = null;
    if (b.onGround) return;
    for (const s of this.world.staticSolids) {
      if (s.mat === 'bound') continue;
      const overlapY = Math.min(b.y + b.hh, s.y + s.h) - Math.max(b.y - b.hh, s.y);
      if (overlapY < 10) continue;
      if (Math.abs(b.x + b.hw - s.x) < 1.2) { this.wallDir = 1; this.wallBox = s; return; }
      if (Math.abs(b.x - b.hw - (s.x + s.w)) < 1.2) { this.wallDir = -1; this.wallBox = s; return; }
    }
  }

  // Forgiving ledge grab: pushing into a ledge whose lip is just above your
  // feet pops you up onto it instead of bonking against the side.
  tryMantle() {
    const b = this.body, w = this.world, inp = this._input;
    if (b.onGround || !inp || !inp.moveX || this.world.chain.state === 'hooked') return;
    const dir = Math.sign(inp.moveX);
    for (const s of w.staticSolids) {
      if (s.mat === 'bound' || s.mat === 'tower' || s.mat === 'aqueduct') continue;
      const face = dir > 0 ? s.x : s.x + s.w;
      if (Math.abs((b.x + dir * b.hw) - face) > 2) continue;
      const feet = b.y + b.hh;
      const lipAbove = feet - s.y;           // how far the feet are below the lip
      if (lipAbove > 0 && lipAbove < 13 && b.vy > -200) {
        // room to stand on top?
        const nx = b.x + dir * (b.hw + 2), ny = s.y - b.hh - 0.01;
        const box = { x: nx - b.hw, y: ny - b.hh, w: b.hw * 2, h: b.hh * 2 };
        if (w.staticSolids.some((o) => o !== s && box.x < o.x + o.w && box.x + box.w > o.x && box.y < o.y + o.h && box.y + box.h > o.y)) continue;
        b.x = nx; b.y = ny; b.vy = 0; b.vx = dir * Math.max(Math.abs(b.vx), 60);
        b.onGround = true; this.wasGround = true; this.squash = 0.12; this.mantleT = 0.17;
        w.particles.dust(b.x, b.y + b.hh, 3, 25);
        sfx.land(300);
        return;
      }
    }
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
    const nx = b.x - this.facing * 2, ny = b.y - 8;
    const s = this.scarf;
    s[0].x = nx; s[0].y = ny;
    for (let i = 1; i < s.length; i++) {
      const p = s[i];
      const vx = (p.x - p.ox) * 0.9, vy = (p.y - p.oy) * 0.9;
      p.ox = p.x; p.oy = p.y;
      p.x += vx - this.facing * 0.18 + Math.sin(this.world.time * 6 + i) * 0.06; p.y += vy + 0.03;
      const q = s[i - 1];
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1;
      p.x = q.x + dx / d * 2.6; p.y = q.y + dy / d * 2.6;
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
