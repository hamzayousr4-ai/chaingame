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
import { PIT, GROUND_Y } from './arena.js';

const TYPES = {
  grunt: { w: 10, h: 14, mass: 1, hp: 30, colors: ['#86697a', '#5e4554', '#c43a3a'] },
  brute: { w: 22, h: 26, mass: 7, hp: 160, colors: ['#6d6670', '#3f3a42', '#c43a3a'] },
  flyer: { w: 12, h: 9, mass: 0.6, hp: 20, colors: ['#4a3a4f', '#2a2030', '#e05a4a'] },
};

let NEXT_ID = 0;

export class Enemy {
  constructor(world, type, x, y) {
    const T = TYPES[type];
    this.id = NEXT_ID++;
    this.world = world;
    this.kind = type;
    this.type = type;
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
    this.speed = rand(56, 78);
    this.personal = rand(16, 46);
    this.rethink = rand(0.4, 1.4);
    this.hesitate = 0;
    this.turnTimer = 0;
    this.lastDodgeRoll = -1;
    this.downSide = 1;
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
    this.fade = Math.max(0, (this.fade || 0) - dt);
    this.cd = Math.max(0, this.cd - dt);
    this.attackActive = false;

    if (this.flung && b.speed() < 70 && (b.onGround || this.type === 'flyer')) this.flung = false;

    // a flyer hooked mid-dive keeps its momentum and becomes a projectile
    if (this.type === 'flyer' && this.hooked > 0 && this.state === 'dive') {
      this.state = 'hover'; this.flung = true; this.stun = 1.2;
      w.releaseToken(this);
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

    if (this.type === 'flyer') this.updateFlyer(dt);
    else {
      b.vy += CFG.gravity * dt;
      if (this.type === 'grunt') this.updateGrunt(dt);
      else this.updateBrute(dt);
      this.pitGuard();
    }
    if (b.vy > 1000) b.vy = 1000;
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

  // ---------------- shared helpers ----------------
  pitAhead() {
    const b = this.body;
    const ahead = b.x + this.dir * (b.hw + 8);
    return b.y + b.hh >= GROUND_Y - 2 && ahead > PIT.x && ahead < PIT.x + PIT.w && !(b.x > PIT.x && b.x < PIT.x + PIT.w);
  }

  // Standing at the spike pit's edge and drifting toward it without a jump
  // underway (shuffling, being jostled): stop at the lip. A charging brute
  // ignores this on purpose: baiting it into the pit is a tactic.
  pitGuard() {
    const b = this.body;
    if (!b.onGround || this.state === 'charge' || b.vy < 0) return;
    const nextL = b.x - b.hw + b.vx / 60, nextR = b.x + b.hw + b.vx / 60;
    const overL = b.vx < 0 && nextL < PIT.x + PIT.w && b.x - b.hw >= PIT.x + PIT.w - 1;
    const overR = b.vx > 0 && nextR > PIT.x && b.x + b.hw <= PIT.x + 1;
    if ((overL || overR) && b.y + b.hh >= GROUND_Y - 2) {
      // keep the momentum only if this is a real pit jump about to happen
      if (!(this.dir && this.pitAhead() && Math.abs(b.vx) > 100)) b.vx = 0;
    }
  }

  // Walk toward x, jumping the pit and climbing toward the hero's platform.
  walkTo(tx, speed, dt) {
    const b = this.body;
    const d = tx - b.x;
    this.dir = Math.abs(d) > 3 ? sign(d) : 0;
    if (b.onGround) b.vx = approach(b.vx, this.dir * speed, 600 * dt);
    // in the air: only steer to speed up, never brake (so pit jumps carry)
    else if (this.dir && sign(b.vx) !== -this.dir && Math.abs(b.vx) < speed) b.vx = approach(b.vx, this.dir * speed, 200 * dt);
    if (b.onGround && this.dir && this.pitAhead()) { b.vy = -340; b.vx = this.dir * 135; }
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
    return { x: h.x, climb: null };
  }

  separate(dt) {
    const b = this.body;
    for (const o of this.world.enemies) {
      if (o === this || o.dead || o.type === 'flyer') continue;
      const dx = b.x - o.body.x;
      if (Math.abs(dx) < 14 && Math.abs(b.y - o.body.y) < 12) b.vx += (sign(dx) || (this.id % 2 ? 1 : -1)) * 260 * dt;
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
    const n = this.world.waves.current;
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
        } else {
          this.climbing = null;
          // ready and in reach: try to start an attack (the director spaces them out)
          if (sameLevel && adx < 26 && Math.abs(dy) < 22 && this.cd <= 0 && !this.hero.dead && w.requestToken(this)) {
            this.state = 'windup'; this.timer = rand(0.34, 0.46);
          } else if (this.hesitate > 0) {
            if (b.onGround) b.vx = approach(b.vx, 0, 500 * dt);
          } else {
            // press in to your own comfort distance (closer when ready to swing)
            const want = this.cd <= 0 ? 10 : this.personal;
            if (adx > want + 5) this.walkTo(h.x, this.speed, dt);
            else if (adx < want - 5) {
              const back = b.x - sign(dx) * 20;
              if (!(back > PIT.x - 6 && back < PIT.x + PIT.w + 6)) this.walkTo(back, this.speed * 0.55, dt);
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
        if (this.timer <= 0) { this.state = 'lunge'; this.timer = 0.22; b.vx = this.facing * 230; b.vy = Math.min(b.vy, -70); }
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
      const tx = clamp(h.x + side * (55 + (this.id % 3) * 14), 26, 430);
      const ty = Math.max(-10, h.y - 78 - (this.id % 2) * 16 + Math.sin(this.t * 2.3) * 8);
      const d = norm(tx - b.x, ty - b.y);
      const sp = Math.min(115, d.l * 2.5);
      b.vx = approach(b.vx, d.x * sp, 420 * dt);
      b.vy = approach(b.vy, d.y * sp, 420 * dt);
      this.facing = sign(h.x - b.x) || 1;
      if (this.cd <= 0 && !this.hero.dead && Math.abs(b.y - h.y) > 30 && w.requestDive(this)) {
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
