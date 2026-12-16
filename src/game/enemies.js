// Three enemy types. Each is a physics body with a mass; the AI only sets
// intent (desired velocity, attacks). While stunned, hooked or flung the AI
// lets go and physics owns them, which is what makes flinging work.
//
// Behaviour rules (v0.3):
//  - Attack tokens: only a few enemies may wind up an attack at once (the
//    world's "director" hands them out). Everyone else circles at a distance.
//  - Grunts spread into slots, climb onto ledges, sometimes dodge a thrown
//    chain, and get knocked DOWN after being flung (then get back up).
//  - Brutes have an armoured front: scythe hits from the front clang off.
//    Hit them from behind/above, or stagger them (wall, spikes, tether snap)
//    to open the armour. They turn slowly and smash anything close in front.
//  - Flyers dodge fast swings, only one dives at a time, and a flyer hooked
//    mid-dive keeps its dive momentum and slams into the ground.
import { Body } from '../physics/body.js';
import { CFG } from './config.js';
import { approach, sign, rand, norm, clamp } from '../core/math.js';
import { sfx } from '../core/audio.js';
import { raycast } from '../physics/collide.js';

// Sizes are set against the Keeper (10x20 body, about 30 px tall drawn):
// a grunt is a hunched ghoul nearly his height, a brute stands taller and
// twice as wide, a flyer is small and light.
const TYPES = {
  grunt: { w: 12, h: 20, mass: 1, hp: 30, colors: ['#6e5a72', '#3b2e40', '#c43a3a', '#b8a8b0'] },
  brute: { w: 24, h: 32, mass: 7, hp: 100, colors: ['#8a828f', '#4a4350', '#c43a3a', '#2e2834'] },
  flyer: { w: 14, h: 10, mass: 0.6, hp: 20, colors: ['#5e4b66', '#2a2030', '#e05a4a', '#c9b4c2'] },
  // the Drowned Forest (each has its own mind: updateLeech, updateWidow)
  // Mire Leech: waits under the water, bursts out at you, falls back in. Yanked or flung
  // onto land it flops, helpless, and slides back to the water if left alone.
  leech: { w: 14, h: 9, mass: 0.9, hp: 22, colors: ['#2a4a46', '#101e1c', '#e8f4c8', '#6a8a7a'], aquatic: true },
  // Hanging Widow: lives on the underside of a branch. Drops on you, snatches your chain
  // when you swing close. Yank it off its branch: into the water it drowns. Carries Rend.
  widow: { w: 18, h: 12, mass: 2, hp: 60, colors: ['#1c2a2c', '#0c1416', '#d8f0e0', '#8a9e9a'], unique: true, drops: 'rend' },
};
const ATTACK_STATES = ['windup', 'lunge', 'smashWindup', 'telegraph'];

let NEXT_ID = 0;

export class Enemy {
  constructor(world, type, x, y) {
    const T = TYPES[type];
    this.id = NEXT_ID++;
    this.world = world;
    this.kind = T.base || type;
    this.type = T.base || type;          // how it thinks
    this.look = type;                    // what it is (and how it is drawn)
    this.unique = !!T.unique; this.drops = T.drops || null; this.aquatic = !!T.aquatic;
    this.body = new Body(x, y, T.w, T.h, T.mass);
    this.hp = this.maxHp = T.hp;
    this.colors = T.colors;
    this.state = 'spawn';
    this.timer = 0;
    this.stun = 0;
    this.flung = false;
    this.hooked = 0;
    this.sliceCD = 0;
    this.hitCD = 0;
    this.spikeCD = 0;
    this.dodgeCD = rand(0.5, 1.5);
    this.flash = 0;
    this.dead = false;
    this.facing = x < 240 ? 1 : -1;
    this.dir = this.facing;
    this.t = rand(0, 10);
    this.cd = rand(0.6, 1.6);
    this.diveTarget = null;
    this.attackActive = false;
    this.anim = 0;
    this.wasOwned = false;
    // personality: each grunt has its own pace, rhythm and comfort distance
    this.speed = T.speed ? rand(T.speed[0], T.speed[1]) : rand(56, 78);
    this.personal = rand(16, 46);
    this.rethink = rand(0.4, 1.4);
    this.hesitate = 0;
    this.turnTimer = 0;
    this.lastDodgeRoll = -1;
    this.downSide = 1;
    // awareness: enemies placed in the keep start on patrol and must notice you
    this.alerted = true;
    this.alertT = 0;
    this.patrol = null;
    this.patrolWait = 0;
    this.encounter = null;
    this.interrupted = 0;
  }

  // ---- awareness ----
  notice(delay = 0.45) {
    if (this.alerted) return;
    this.alerted = true;
    this.alertT = delay;
    this.alertMark = 0.8;
    this.state = 'alert';
    this.facing = sign(this.hero.body.x - this.body.x) || this.facing;
    sfx.alert();
    // the shout carries: nearby allies in the same area notice a beat later
    for (const o of this.world.enemies) {
      if (o === this || o.alerted || o.dead || o.encounter !== this.encounter) continue;
      if (Math.hypot(o.body.x - this.body.x, o.body.y - this.body.y) < 140) { o.alerted = true; o.alertT = delay + rand(0.15, 0.4); o.alertMark = 0.8; o.state = 'alert'; }
    }
  }
  canSee() {
    const b = this.body, h = this.hero.body, w = this.world;
    if (this.hero.dead) return false;
    const a = this.encounter ? this.encounter.area : null;
    if (a && !(h.x > a.x - 24 && h.x < a.x + a.w + 24 && h.y > a.y - 40 && h.y < a.y + a.h + 24)) return false;
    const dx = h.x - b.x, dy = h.y - b.y, d = Math.hypot(dx, dy);
    const range = this.type === 'flyer' ? 170 : 150;
    if (d > range) return false;
    const inFront = sign(dx) === this.facing || d < 46;
    if (!inFront && this.type !== 'flyer') return false;
    return !raycast(b.x, b.y - b.hh * 0.6, h.x, h.y - 6, w.staticSolids);
  }

  tug(dt) {
    const b = this.body, w = this.world, hb = this.hero.body;
    if (!(this.grip > 0)) { this.grip = 0.001; b.setMass(6); sfx.tell(true); if (w.director) w.director.event('breaker'); }
    this.grip += dt;
    this.state = 'tug'; this.attackActive = false; w.releaseToken(this);
    const dir = sign(hb.x - b.x) || this.facing;
    this.facing = dir;
    b.vx = approach(b.vx, -dir * 30, 900 * dt);      // digs in, leaning back
    // it hauls the chain: you get dragged toward it
    if (w.chain.state === 'hooked' && w.chain.heroAttached !== false) hb.vx = approach(hb.vx, -dir * 120, 500 * dt);
    if (this.grip > 1.4) {
      // it wins: you're wrenched off your feet toward it
      hb.vx = -dir * 330; hb.vy = -160; hb.onGround = false;
      w.chain.release();
      w.camera.kick(-dir, 0, 2.5);
      sfx.yank(false); sfx.hurt();
      this.endTug(); this.cd = 0.6;
    }
  }
  endTug() { this.grip = 0; this.body.setMass(1); if (this.state === 'tug') this.state = 'approach'; }
  // the hero yanked while it held on: it loses its grip and flies
  loseGrip() {
    if (!(this.grip > 0)) return false;
    this.endTug();
    this.stun = Math.max(this.stun, 1.0); this.flung = true;
    this.world.particles.sparks(this.body.x, this.body.y - 4, 0, -1, 10, 180);
    sfx.snap();
    return true;
  }

  heroInArea(pad = 40) {
    const a = this.encounter ? this.encounter.area : null, h = this.hero.body;
    return !a || (h.x > a.x - pad && h.x < a.x + a.w + pad && h.y > a.y - pad && h.y < a.y + a.h + pad);
  }

  // Hit or hooked mid-attack: the attack breaks, it staggers back. Readable and rewarding.
  interrupt() {
    if (!ATTACK_STATES.includes(this.state) || this.interrupted > 0) return false;
    const w = this.world, b = this.body;
    this.interrupted = 0.6;
    this.stun = Math.max(this.stun, this.type === 'brute' ? 1.0 : 0.7);
    this.attackActive = false;
    w.releaseToken(this);
    this.state = this.type === 'flyer' ? 'hover' : 'idle';
    b.vx = -this.facing * (this.type === 'brute' ? 60 : 130); if (this.type !== 'flyer') b.vy = Math.min(b.vy, -120);
    w.particles.ring(b.x, b.y - b.hh); w.particles.sparks(b.x, b.y - b.hh, 0, -1, 8, 150);
    w.hitstop.add(0.05);
    w.camera.kick(-this.facing, 0, 1.5);
    sfx.interrupt();
    return true;
  }

  get hero() { return this.world.hero; }
  get staggered() { return this.type === 'brute' && this.stun > 0; }

  // How much a scythe hit from (x,y) actually cuts. Brutes guard their front.
  sliceMultiplier(x, y) {
    if (this.type !== 'brute') return 1;
    if (this.staggered) return 1.25;
    const b = this.body;
    const fromFront = sign(x - b.x) === this.facing && y > b.y - b.hh + 5;
    return fromFront ? 0.06 : 0.7;
  }

  // Reach of the current attack (null = none). Brute smash reaches in front.
  attackBox() {
    if (!this.attackActive) return null;
    const b = this.body;
    if (this.type === 'brute' && this.state === 'smash') {
      return { x: this.facing > 0 ? b.x : b.x - b.hw - 20, y: b.y - b.hh, w: b.hw + 20, h: b.hh * 2 };
    }
    return b.box();
  }

  update(dt) {
    const b = this.body, w = this.world;
    this.t += dt;
    this.anim += dt;
    this.stun = Math.max(0, this.stun - dt);
    this.sliceCD = Math.max(0, this.sliceCD - dt);
    this.hitCD = Math.max(0, this.hitCD - dt);
    this.spikeCD = Math.max(0, this.spikeCD - dt);
    this.dodgeCD = Math.max(0, this.dodgeCD - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.hurtT = Math.max(0, (this.hurtT || 0) - dt);
    this.fade = Math.max(0, (this.fade || 0) - dt);
    this.cd = Math.max(0, this.cd - dt);
    this.interrupted = Math.max(0, this.interrupted - dt);
    this.alertMark = Math.max(0, (this.alertMark || 0) - dt);
    this.attackActive = false;
    if (this.type === 'leech') return this.updateLeech(dt);
    if (this.type === 'widow') return this.updateWidow(dt);
    if (!this.alerted && (this.hooked > 0 || this.flung || this.stun > 0 || this.hp < this.maxHp)) this.notice(0.1);
    if (!this.alerted && this.canSee()) this.notice();
    // you left their area: after a while they lose interest and go back to patrolling
    if (this.alerted && this.patrol && !this.heroInArea()) { this.lostT = (this.lostT || 0) + dt; if (this.lostT > 3 && b.onGround !== false) { this.alerted = false; this.state = 'patrol'; this.lostT = 0; w.releaseToken(this); } }
    else this.lostT = 0;
    // hooked while winding up: the attack breaks
    if (this.hooked > 0 && ATTACK_STATES.includes(this.state) && this.type !== 'brute') this.interrupt();

    if (this.flung && b.speed() < 70 && (b.onGround || this.type === 'flyer')) this.flung = false;

    // a flyer hooked mid-dive keeps its momentum and becomes a projectile
    if (this.type === 'flyer' && this.hooked > 0 && this.state === 'dive') {
      this.state = 'hover'; this.flung = true; this.stun = 1.2;
      w.releaseToken(this);
    }

    // CHAINBREAKER: a grunt that grabs your chain when hooked and hauls on it.
    // Yank while it pulls to tear it free (it flies to you); let it pull for
    // 1.4 s and it wins, wrenching you off your feet toward it.
    if (this.breaker) {
      if (this.hooked > 0 && (this.grip > 0 || (this.stun <= 0.2 && b.speed() < 260))) { this.flung = false; this.stun = 0; b.vy += CFG.gravity * dt; this.tug(dt); return; }
      if (this.grip > 0) this.endTug();
    }
    const owned = this.stun > 0 || this.flung || (this.hooked > 0 && this.type !== 'brute');
    if (owned) {
      w.releaseToken(this);
      if (this.state === 'charge' || this.state === 'smash' || this.state === 'windup' || this.state === 'lunge' || this.state === 'dive' || this.state === 'telegraph') this.state = 'idle';
      this.wasOwned = this.wasOwned || this.flung || this.stun > 0.3;
      this.physicsOnly(dt);
      return;
    }
    if (this.wasOwned) {
      this.wasOwned = false;
      if (this.type === 'grunt') { this.state = 'down'; this.timer = 0.55; this.downSide = sign(b.vx) || this.downSide; }
      else if (this.type === 'brute') { this.state = 'recover'; this.timer = 0.4; }
      else { this.state = 'hover'; this.cd = Math.max(this.cd, 0.8); }
    }

    if (this.state === 'patrol' || this.state === 'alert') { this.updateCalm(dt); if (b.vy > 1000) b.vy = 1000; return; }
    if (this.type === 'flyer') this.updateFlyer(dt);
    else {
      b.vy += CFG.gravity * dt;
      if (this.type === 'grunt') this.updateGrunt(dt);
      else this.updateBrute(dt);
      this.pitGuard();
    }
    if (b.vy > 1000) b.vy = 1000;
  }

  // ---------------- Mire Leech ----------------
  updateLeech(dt) {
    const b = this.body, w = this.world, hb = this.hero.body, S = w.level.voidY;
    if (!this.home) this.home = { x: b.x };
    const owned = this.stun > 0 || this.flung || this.hooked > 0;
    const splash = () => { w.particles.spray(b.x, S, 0, -1, 8, 120); w.particles.dust(b.x, S, 3, 30); };
    const sink = () => { this.state = 'submerged'; this.cd = 1.4; b.vx = 0; b.vy = 0; b.y = S + 10; this.flung = false; this.stun = 0; splash(); };
    if (this.state === 'spawn' || this.state === 'patrol') { this.state = 'submerged'; b.y = S + 10; }
    if (this.state === 'submerged') {
      if (owned && this.hooked > 0) { this.state = 'leap'; b.y = S - 2; b.vy = -160; splash(); return; }   // hooked under the surface: hauled out
      b.vy = 0; b.y = S + 10;
      b.vx = approach(b.vx, Math.sin(this.t * 0.7) * 18 + (this.home.x - b.x) * 0.8, 120 * dt);
      const dx = hb.x - b.x;
      if (this.cd <= 0 && !this.hero.dead && Math.abs(dx) < 92 && hb.y < S && S - hb.y < 120) { this.state = 'rise'; this.timer = 0.5; this.facing = sign(dx) || 1; }
      return;
    }
    if (this.state === 'rise') {
      b.vy = 0; b.y = S + 6; b.vx = 0;
      if (Math.random() < dt * 30) w.particles.dust(b.x + rand(-6, 6), S, 1, 18);
      this.timer -= dt;
      if (this.timer <= 0) {
        // leap to where the hero is, high enough to reach him
        const h = Math.min(170, Math.max(40, S - hb.y + 24)), vy = -Math.sqrt(2 * CFG.gravity * h);
        const tUp = -vy / CFG.gravity;
        this.state = 'leap'; b.y = S - 2; b.vy = vy; b.vx = clamp((hb.x - b.x) / (tUp * 1.4), -260, 260);
        this.facing = sign(b.vx) || this.facing; splash(); sfx.jump();
      }
      return;
    }
    b.vy += CFG.gravity * dt;
    if (b.vy > 900) b.vy = 900;
    if (owned) { if (b.onGround) b.vx = approach(b.vx, 0, 700 * dt); if (b.y > S + 4 && b.vy > 0) sink(); return; }
    if (this.state === 'leap') {
      this.attackActive = b.vy < 300;
      if (b.y > S + 4 && b.vy > 0) { sink(); return; }
      if (b.onGround) { this.state = 'beached'; this.timer = 5; }
      return;
    }
    if (this.state === 'beached') {
      // flopping on land: small helpless hops, back toward the water after a while
      if (b.onGround) {
        b.vx = approach(b.vx, 0, 500 * dt);
        this.timer -= dt;
        if (Math.random() < dt * 1.6) { b.vy = -120; b.vx = (this.timer < 0 ? sign(this.home.x - b.x) || 1 : rand(-1, 1)) * 60; this.facing = sign(b.vx) || this.facing; }
      }
      if (b.y > S + 4 && b.vy > 0) sink();
    }
  }

  // ---------------- Hanging Widow ----------------
  updateWidow(dt) {
    const b = this.body, w = this.world, hero = this.hero, hb = hero.body, chain = w.chain;
    if (!this.nest) {
      // its branch: the underside it hangs from, and how far along it may creep
      this.nest = { y: b.y - b.hh, x0: this.patrol ? this.patrol[0] : b.x - 40, x1: this.patrol ? this.patrol[1] : b.x + 40 };
      this.state = 'hang';
    }
    const N = w.level.voidY ? w.level.voidY - 14 : Infinity;   // its thread never lowers it into the water
    this.snatchCD = Math.max(0, (this.snatchCD || 0) - dt);
    // yanked while hooked: torn off its branch, thread snapped, it falls
    if (this.flung && (this.state === 'hang' || this.state === 'tense')) { this.state = 'torn'; this.thread = false; w.flash('', 'torn from its branch', 1.2); }
    const atNest = () => { b.y = this.nest.y + b.hh; b.vy = 0; };
    if (this.state === 'hang') {
      this.thread = false;
      if (this.hooked > 0) { atNest(); b.vx = 0; return; }      // hooked: it clings, until you yank
      atNest();
      // creeps along the underside
      if (b.x <= this.nest.x0) this.facing = 1; else if (b.x >= this.nest.x1) this.facing = -1;
      b.vx = approach(b.vx, this.facing * 26, 200 * dt);
      const dx = hb.x - b.x, below = hb.y > b.y && hb.y - b.y < 150;
      // you swing close on your chain: it snatches the chain and you drop
      if (this.snatchCD <= 0 && chain.state === 'hooked' && chain.heroAttached && chain.a.kind === 'static' && Math.hypot(dx, hb.y - b.y) < 44) {
        chain.release(); hb.vy = Math.max(hb.vy, 60); this.snatchCD = 2.5; this.flash = 0.1;
        w.particles.sparks(b.x, b.y, 0, 1, 6, 120); sfx.clink(1); w.flash('', 'it snatched your chain', 1);
      }
      if (this.cd <= 0 && below && Math.abs(dx) < 16 && !hero.dead) { this.state = 'tense'; this.timer = 0.45; this.facing = sign(dx) || this.facing; }
      return;
    }
    if (this.state === 'tense') { atNest(); b.vx = 0; this.timer -= dt; if (this.timer <= 0) { this.state = 'drop'; this.thread = true; this.threadX = b.x; } return; }
    if (this.state === 'drop') {
      b.vx = 0; b.vy += CFG.gravity * 1.6 * dt; this.attackActive = true;
      if (b.y > N) { b.y = N; b.vy = 0; this.state = 'lurk'; this.timer = 0.6; }
      if (b.onGround) { this.state = 'lurk'; this.timer = 1.0; }
      return;
    }
    if (this.state === 'lurk') {
      b.vx = approach(b.vx, 0, 600 * dt);
      if (!b.onGround) b.vy = 0;
      this.timer -= dt;
      if (this.timer <= 0) this.state = 'climb';
      return;
    }
    if (this.state === 'climb') {
      // up its thread, back to the branch
      b.vx = 0; b.vy = -170; this.thread = true;
      if (b.y - b.hh <= this.nest.y + 1) { this.state = 'hang'; this.cd = 2; this.thread = false; atNest(); }
      return;
    }
    // torn off: no thread; physics owns it. Into the water it drowns (the world sees
    // to that); on the ground it is stunned, then walks back under its branch and climbs
    b.vy += CFG.gravity * dt;
    if (this.state === 'torn') {
      if (b.onGround && !this.hooked && b.speed() < 60) { this.state = 'down'; this.timer = 1.8; this.flung = false; }
      return;
    }
    if (this.state === 'down') {
      b.vx = approach(b.vx, 0, 600 * dt); this.timer -= dt;
      if (this.timer <= 0) this.state = 'return';
      return;
    }
    if (this.state === 'return') {
      const tx = clamp(b.x, this.nest.x0, this.nest.x1);
      if (Math.abs(tx - b.x) > 4 && b.onGround) { this.facing = sign(tx - b.x); b.vx = approach(b.vx, this.facing * 50, 400 * dt); if (this.gapAhead(this.facing)) { this.state = 'climb'; } }
      else this.state = 'climb';
    }
  }

  physicsOnly(dt) {
    const b = this.body;
    if (this.type === 'flyer') {
      // flaps against gravity while hooked, drops while stunned or flung
      const lift = this.hooked > 0 && !this.flung ? 0.55 : this.stun > 0 || this.flung ? 0.05 : 0.25;
      b.vy += CFG.gravity * (1 - lift) * dt;
      if (b.onGround) b.vx = approach(b.vx, 0, 500 * dt);
      return;
    }
    b.vy += CFG.gravity * dt;
    if (b.onGround) {
      b.vx = approach(b.vx, 0, 700 * dt);
      // a hooked grunt digs in and pulls away from you (it's light: you win)
      if (this.hooked > 0 && !this.flung && this.stun <= 0 && this.type === 'grunt') {
        const away = -sign(this.hero.body.x - b.x) || 1;
        b.vx = approach(b.vx, away * 45, 400 * dt);
        this.facing = -away;
      }
    }
  }

  // ---------------- calm: patrol and the moment of noticing ----------------
  updateCalm(dt) {
    const b = this.body, w = this.world;
    if (this.type !== 'flyer') b.vy += CFG.gravity * dt;
    if (this.state === 'alert') {
      // stop, turn to face you, a little start; then go
      this.facing = sign(this.hero.body.x - b.x) || this.facing;
      if (this.type === 'flyer') { b.vx = approach(b.vx, 0, 400 * dt); b.vy = approach(b.vy, -30, 400 * dt); }
      else if (b.onGround) { b.vx = approach(b.vx, 0, 900 * dt); if (this.alertT > 0.3 && this.type === 'grunt' && Math.random() < dt * 4) b.vy = -90; }
      this.alertT -= dt;
      if (this.alertT <= 0) { this.state = this.type === 'flyer' ? 'hover' : this.type === 'brute' ? 'walk' : 'approach'; this.cd = Math.max(this.cd, rand(0.2, 0.6)); }
      return;
    }
    // patrol between two points, pausing to look around at each end
    const [x0, x1] = this.patrol || [b.x - 20, b.x + 20];
    if (this.patrolWait > 0) {
      this.patrolWait -= dt;
      if (this.type === 'flyer') { b.vx = approach(b.vx, 0, 200 * dt); b.vy = approach(b.vy, Math.sin(this.t * 2) * 10, 200 * dt); }
      else if (b.onGround) b.vx = approach(b.vx, 0, 600 * dt);
      return;
    }
    const tx = this.facing > 0 ? x1 : x0;
    const sp = this.type === 'brute' ? 22 : this.type === 'flyer' ? 40 : this.speed * 0.45;
    if (this.type === 'flyer') {
      const ty = (this.home ? this.home.y : b.y) + Math.sin(this.t * 1.6) * 6;
      b.vx = approach(b.vx, this.facing * sp, 200 * dt); b.vy = approach(b.vy, (ty - b.y) * 2, 300 * dt);
    } else if (b.onGround) {
      this.dir = this.facing;
      b.vx = approach(b.vx, this.facing * sp, 400 * dt);
      if (this.gapAhead(this.facing)) { b.vx = 0; this.facing = -this.facing; this.patrolWait = rand(0.8, 1.6); return; }
    }
    if ((this.facing > 0 && b.x >= x1) || (this.facing < 0 && b.x <= x0)) { this.facing = -this.facing; this.patrolWait = rand(0.9, 1.8); }
  }

  // ---------------- shared helpers ----------------
  // What's under the floor just ahead? null = solid floor; otherwise the drop
  // depth, whether spikes wait below, and where the floor resumes (if close).
  gapAhead(dir) {
    const b = this.body, w = this.world, feet = b.y + b.hh;
    const x = b.x + dir * (b.hw + 5);
    if (w.solidAt(x, feet + 2)) return null;
    let drop = 999;
    for (let d = 6; d < 220; d += 6) if (w.solidAt(x, feet + d)) { drop = d; break; }
    const spikes = w.spikes.some((s) => x > s.x - 6 && x < s.x + s.w + 6 && s.y > feet - 4 && s.y < feet + 230);
    let landX = null;
    for (let k = 6; k <= 84; k += 4) {
      const xx = x + dir * k;
      if (w.solidAt(xx, feet + 2) && !w.solidAt(xx, feet - 6)) { landX = xx; break; }
    }
    return { drop, spikes, landX };
  }
  pitAhead() {
    if (!this.dir) return false;
    const g = this.gapAhead(this.dir);
    return !!(g && g.landX !== null && (g.spikes || g.drop > 40));
  }

  // At a ledge with no jump underway: stop at the lip, unless you're below
  // and the drop is safe (then they come down after you). A charging brute
  // ignores this on purpose: baiting it into spikes is a tactic.
  pitGuard() {
    const b = this.body;
    if (!b.onGround || this.state === 'charge' || b.vy < 0 || Math.abs(b.vx) < 1) return;
    const dir = sign(b.vx);
    const g = this.gapAhead(dir);
    if (!g) return;
    const heroBelow = this.hero.body.y > b.y + 24;
    if (!g.spikes && g.drop <= 170 && heroBelow) return;
    if (this.dir === dir && g.landX !== null && Math.abs(b.vx) > 100) return;
    b.vx = 0;
  }

  // Walk toward x, jumping the pit and climbing toward the hero's platform.
  walkTo(tx, speed, dt) {
    const b = this.body;
    const d = tx - b.x;
    this.dir = Math.abs(d) > 3 ? sign(d) : 0;
    if (b.onGround) b.vx = approach(b.vx, this.dir * speed, 600 * dt);
    // in the air: only steer to speed up, never brake (so pit jumps carry)
    else if (this.dir && sign(b.vx) !== -this.dir && Math.abs(b.vx) < speed) b.vx = approach(b.vx, this.dir * speed, 200 * dt);
    if (b.onGround && this.dir && this.pitAhead()) { const g = this.gapAhead(this.dir); const far = Math.abs(g.landX - b.x); b.vy = -340; b.vx = this.dir * Math.max(135, far * 1.9); }
    // hop over a crate in the way
    if (b.onGround && this.dir && this.type !== 'brute') {
      for (const c of this.world.crates) {
        const ahead = (c.body.x - b.x) * this.dir;
        if (ahead > 0 && ahead < b.hw + c.body.hw + 4 && Math.abs((c.body.y + c.body.hh) - (b.y + b.hh)) < 3) { b.vy = -300; b.vx = this.dir * Math.max(80, speed); break; }
      }
    }
  }

  // Simple platform-aware chase: if the hero stands on a ledge above us, go
  // to the nearest edge of that ledge and jump up onto it.
  chaseTarget() {
    const b = this.body, h = this.hero.body, w = this.world;
    const hp = w.platformUnder(h);
    const mine = w.platformUnder(b);
    if (hp && hp !== mine && h.y < b.y - 24) {
      const left = hp.x - b.hw - 3, right = hp.x + hp.w + b.hw + 3;
      // only edges you can actually stand beside (balconies are built into the towers)
      const free = (x) => !w.staticSolids.some((s) => s.mat !== 'bound' && x + b.hw > s.x && x - b.hw < s.x + s.w && b.y > s.y && b.y < s.y + s.h);
      const opts = [left, right].filter(free);
      if (!opts.length) return { x: h.x, climb: null };
      const edge = opts.reduce((a, c) => (Math.abs(b.x - c) < Math.abs(b.x - a) ? c : a));
      const rise = b.y + b.hh - hp.y;
      return { x: edge, climb: hp, rise, edge };
    }
    // you're below us: walk off the nearer end of our platform (pitGuard lets a safe drop through)
    if (mine && h.y > b.y + 30 && mine.mat !== 'ground') {
      const left = mine.x - b.hw - 2, right = mine.x + mine.w + b.hw + 2;
      const edge = Math.abs(h.x - left) < Math.abs(h.x - right) ? left : right;
      return { x: edge, climb: null };
    }
    return { x: h.x, climb: null };
  }

  separate(dt) {
    const b = this.body;
    for (const o of this.world.enemies) {
      if (o === this || o.dead || o.type === 'flyer') continue;
      const dx = b.x - o.body.x;
      if (Math.abs(dx) < 16 && Math.abs(b.y - o.body.y) < 14) b.vx += (sign(dx) || (this.id % 2 ? 1 : -1)) * 260 * dt;
    }
  }

  // A thrown chain heading at a grunt: sometimes it hops back out of the way.
  maybeDodge() {
    const ch = this.world.chain, b = this.body;
    if (this.dodgeCD > 0 || !b.onGround || ch.state !== 'out' || !ch.flight) return false;
    if (this.lastDodgeRoll === ch.launchId) return false;
    const h = ch.head;
    const dx = b.x - h.x, dy = b.y - h.y, dist = Math.hypot(dx, dy);
    if (dist > 60 || dist < 10) return false;
    if ((h.vx * dx + h.vy * dy) / dist < 300) return false;
    this.lastDodgeRoll = ch.launchId;
    const n = this.world.tier();
    const chance = n < 2 ? 0 : Math.min(0.35, 0.06 * n);
    if (Math.random() > chance) return false;
    const away = sign(b.x - this.hero.body.x) || 1;
    b.vx = away * 170; b.vy = -220;
    this.state = 'dodge'; this.timer = 0.35; this.dodgeCD = 2.5;
    this.world.particles.dust(b.x, b.y + b.hh, 3);
    return true;
  }

  // ---------------- grunt ----------------
  updateGrunt(dt) {
    const b = this.body, h = this.hero.body, w = this.world;
    const dx = h.x - b.x, dy = h.y - b.y, adx = Math.abs(dx);
    switch (this.state) {
      case 'spawn': if (b.onGround) this.state = 'approach'; break;
      case 'down':
        if (b.onGround) b.vx = approach(b.vx, 0, 900 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'getup'; this.timer = 0.25; }
        break;
      case 'getup':
        b.vx = approach(b.vx, 0, 900 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'approach'; this.cd = Math.max(this.cd, rand(0.3, 0.7)); }
        break;
      case 'dodge':
        this.timer -= dt;
        if (this.timer <= 0 && b.onGround) this.state = 'approach';
        break;
      case 'idle': case 'approach': case 'circle': {
        this.state = 'approach';
        if (this.maybeDodge()) break;
        this.facing = sign(dx) || this.facing;
        // every so often, change mind: new comfort distance, maybe a short hesitation
        this.rethink -= dt;
        if (this.rethink <= 0) {
          this.rethink = rand(0.9, 2.2);
          this.personal = rand(14, 48);
          if (Math.random() < 0.3) this.hesitate = rand(0.2, 0.5);
        }
        this.hesitate = Math.max(0, this.hesitate - dt);
        const tgt = this.chaseTarget();
        const sameLevel = Math.abs(dy) < 26;
        if (this.climbing && !b.onGround) {
          // mid-climb: go straight up, then step across once the feet clear the lip
          if (b.y + b.hh < this.climbing.y - 1) b.vx = approach(b.vx, this.climbDir * 90, 1400 * dt);
          else b.vx = approach(b.vx, 0, 900 * dt);
        } else if (tgt.climb) {
          this.climbing = null;
          this.walkTo(tgt.x, this.speed, dt);
          const clear = b.x - b.hw >= tgt.climb.x + tgt.climb.w || b.x + b.hw <= tgt.climb.x;
          if (b.onGround && clear && Math.abs(b.x - tgt.edge) < 4) {
            b.vy = -Math.sqrt(2 * CFG.gravity * (tgt.rise + 14));
            b.vx = 0;
            this.climbing = tgt.climb;
            this.climbDir = sign(tgt.climb.x + tgt.climb.w / 2 - b.x);
          }
        } else if (tgt.x !== h.x) {
          // heading for a ledge end to drop down to you
          this.climbing = null;
          this.walkTo(tgt.x, this.speed, dt);
        } else {
          this.climbing = null;
          // ready and in reach: try to start an attack (the director spaces them out)
          if (sameLevel && adx < 28 && Math.abs(dy) < 22 && this.cd <= 0 && !this.hero.dead && w.requestToken(this)) {
            this.state = 'windup'; this.timer = rand(0.38, 0.5); sfx.tell(false);
          } else if (this.hesitate > 0) {
            if (b.onGround) b.vx = approach(b.vx, 0, 500 * dt);
          } else {
            // press in to your own comfort distance (closer when ready to swing)
            const want = this.cd <= 0 ? 10 : this.personal;
            if (adx > want + 5) this.walkTo(h.x, this.speed, dt);
            else if (adx < want - 5) {
              const back = b.x - sign(dx) * 20;
              if (!this.gapAhead(-sign(dx))) this.walkTo(back, this.speed * 0.55, dt);
              else if (b.onGround) b.vx = approach(b.vx, 0, 500 * dt);
            } else if (b.onGround) b.vx = approach(b.vx, Math.sin(this.t * 3 + this.id) * 18, 300 * dt);
          }
        }
        this.separate(dt);
        break;
      }
      case 'windup':
        b.vx = approach(b.vx, 0, 900 * dt);
        this.facing = sign(dx) || this.facing;
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'lunge'; this.timer = 0.22; b.vx = this.facing * 230; b.vy = Math.min(b.vy, -70); sfx.whoosh(500); }
        break;
      case 'lunge':
        this.attackActive = true;
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'recover'; this.timer = 0.55; }
        break;
      case 'recover':
        if (b.onGround) b.vx = approach(b.vx, 0, 800 * dt);
        this.timer -= dt;
        if (this.timer <= 0) {
          this.state = 'approach'; this.cd = rand(0.7, 1.5); w.releaseToken(this);
          this.personal = rand(26, 50); this.rethink = rand(0.6, 1.2); // back off a little after swinging
        }
        break;
      default: this.state = 'approach';
    }
  }

  // ---------------- brute ----------------
  updateBrute(dt) {
    const b = this.body, h = this.hero.body, w = this.world;
    const dx = h.x - b.x, dy = h.y - b.y, adx = Math.abs(dx);
    // slow to turn around: getting behind a brute is a real opening
    const want = sign(dx) || this.facing;
    if (want !== this.facing && this.state !== 'charge' && this.state !== 'smash') {
      this.turnTimer += dt;
      if (this.turnTimer > 0.65) { this.facing = want; this.turnTimer = 0; }
    } else this.turnTimer = 0;
    switch (this.state) {
      case 'spawn': if (b.onGround) { this.state = 'walk'; w.camera.shake(0.3); sfx.thud(500); } break;
      case 'idle': case 'walk':
        this.state = 'walk';
        this.dir = this.facing;
        if (b.onGround) b.vx = approach(b.vx, (want === this.facing ? this.facing : 0) * 32, 300 * dt);
        if (b.onGround && this.pitAhead()) { b.vy = -300; b.vx = this.dir * 110; }
        if (b.onGround && !this.hero.dead && want === this.facing && Math.abs(dy) < 40 && this.cd <= 0) {
          if (adx < 34) {
            if (w.requestToken(this)) { this.state = 'smashWindup'; this.timer = 0.5; sfx.charge(); }
          } else if (adx < 190 && w.requestToken(this)) {
            this.state = 'windup'; this.timer = 0.8; sfx.charge();
          }
        }
        break;
      case 'smashWindup':
        b.vx = approach(b.vx, 0, 900 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'smash'; this.timer = 0.18; w.camera.shake(0.25); sfx.thud(600); w.particles.dust(b.x + this.facing * 16, b.y + b.hh, 6, 50); }
        break;
      case 'smash':
        this.attackActive = true;
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'recover'; this.timer = 0.7; this.cd = 1.4; }
        break;
      case 'windup':
        b.vx = approach(b.vx, 0, 600 * dt);
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'charge'; this.timer = 1.3; this.dir = this.facing; }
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
        if (this.timer <= 0) { this.state = 'walk'; w.releaseToken(this); }
        break;
      default: this.state = 'walk';
    }
  }

  // Called by the world when this body hits a wall/ground.
  onImpact(r, vxIn) {
    const w = this.world;
    if (this.type === 'brute' && this.state === 'charge' && r.hitX && Math.abs(vxIn) > 250) {
      this.state = 'recover'; this.timer = 0; this.stun = 1.6; this.cd = 2.5;
      this.body.vx = -sign(vxIn) * 120; this.body.vy = -160;
      w.damage(this, 25, this.body.x + sign(vxIn) * this.body.hw, this.body.y, -sign(vxIn), 0, 'wall', { speed: Math.abs(vxIn), material: r.boxX ? r.boxX.mat : 'tower', moverMass: this.body.mass });
    }
    if (this.type === 'flyer' && this.state === 'dive' && (r.hitX || r.hitY)) {
      this.state = 'hover'; this.stun = 0.9; this.cd = rand(1.8, 3);
      w.releaseToken(this);
      w.particles.dust(this.body.x, this.body.y + 4, 5);
      sfx.thud(250);
    }
  }

  // ---------------- flyer ----------------
  updateFlyer(dt) {
    const b = this.body, h = this.hero.body, w = this.world;
    if (this.state === 'spawn' || this.state === 'idle') this.state = 'hover';
    // dodge a fast scythe coming at us
    const ch = w.chain, hd = ch.head;
    if (this.state === 'hover' && this.dodgeCD <= 0 && ch.a.kind === 'free' && (ch.state === 'out' || ch.state === 'retract')) {
      const dx = b.x - hd.x, dy = b.y - hd.y, dist = Math.hypot(dx, dy);
      const sp = hd.speed();
      if (dist < 46 && sp > 330 && (hd.vx * dx + hd.vy * dy) / (dist || 1) > 200) {
        const n = norm(-hd.vy, hd.vx);
        const s = (n.x * dx + n.y * dy) >= 0 ? 1 : -1;
        b.vx += n.x * s * 230; b.vy += n.y * s * 230;
        this.dodgeCD = 1.6;
      }
    }
    if (this.state === 'hover') {
      const side = b.x < h.x ? -1 : 1;
      const A = this.encounter ? this.encounter.area : { x: 0, y: -40, w: w.level.w, h: w.level.h };
      const tx = clamp(h.x + side * (55 + (this.id % 3) * 14), A.x + 12, A.x + A.w - 12);
      const ty = Math.max(A.y + 6, h.y - 70 - (this.id % 2) * 16 + Math.sin(this.t * 2.3) * 8);
      const d = norm(tx - b.x, ty - b.y);
      const sp = Math.min(115, d.l * 2.5);
      b.vx = approach(b.vx, d.x * sp, 420 * dt);
      b.vy = approach(b.vy, d.y * sp, 420 * dt);
      this.facing = sign(h.x - b.x) || 1;
      if (this.cd <= 0 && !this.hero.dead && this.heroInArea(10) && Math.abs(b.y - h.y) > 30 && w.requestDive(this)) {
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
      if (this.timer <= 0) { this.state = 'hover'; this.cd = rand(2, 3.5); w.releaseToken(this); }
    } else this.state = 'hover';
  }

  attackDamage() { return this.type === 'brute' ? 2 : 1; }
}
