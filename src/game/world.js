// The world owns every entity and runs one fixed physics step.
// Combat rules live here: damage = impact speed, spikes, dives, enemy attacks.
import { CFG } from './config.js';
import { buildArena } from './arena.js';
import { Body } from '../physics/body.js';
import { moveBody, overlapBox, raycast, segBox, segCircle, pointInBoxes } from '../physics/collide.js';
import { Hero } from './hero.js';
import { Chain } from './chain.js';
import { Enemy } from './enemies.js';
import { Waves } from './waves.js';
import { Impacts } from './impact.js';
import { Camera, HitStop, Particles } from '../core/fx.js';
import { approach, clamp, sign } from '../core/math.js';
import { sfx } from '../core/audio.js';

class Crate {
  constructor(x, y) {
    this.kind = 'crate';
    this.body = new Body(x, y, 16, 16, 3);
    this.selfBox = { x: 0, y: 0, w: 16, h: 16, mat: 'crate' };
    this.body.selfBox = this.selfBox;
    this.hooked = 0;
    this.flung = false;
    this.dead = false;
    this.syncBox();
  }
  syncBox() { this.selfBox.x = this.body.x - 8; this.selfBox.y = this.body.y - 8; }
}

const NO_INPUT = { held: {}, pressed: {}, moveX: 0, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 0, y: 0 } };

export class World {
  constructor() {
    this.camera = new Camera();
    this.hitstop = new HitStop();
    this.particles = new Particles();
    this.impacts = new Impacts(this);
    this.reset();
  }

  reset() {
    const a = buildArena();
    this.arena = a;
    this.staticSolids = a.solids;
    this.wrapSolids = a.solids.filter((s) => s.mat !== 'bound');
    // solids grown by the chain end's half-size, so the aim tick only shows when a throw really clears
    this.aimSolids = a.solids.map((s) => ({ x: s.x - 2, y: s.y - 2, w: s.w + 4, h: s.h + 4 }));
    this.rings = a.rings.map((r) => ({ ...r, kind: 'ring' }));
    this.spikes = a.spikes;
    this.crates = a.crateSpots.map((p) => new Crate(p.x, p.y));
    this.enemies = [];
    this.hero = new Hero(this, 320, 228);
    this.chain = new Chain(this);
    this.chain.reset();
    this.particles.list = [];
    this.waves = new Waves(this);
    this.state = 'title';   // title | play | dead
    this.time = 0;
    this.kills = 0;
    this.markers = [];
    this.events = [];
    this.attackers = new Set();  // enemies allowed to attack right now
    this.divers = new Set();     // flyers allowed to dive right now
    this.lastAttackStart = -9;
    this.debug = this.debug || false;
    this.banner = null;
    this.doorFx = {};      // door -> warning timer
    if (this.impacts) this.impacts.reset();
    this.timeScale = 1;
    this.slowmo = { k: 0, budget: CFG.slowmoMax, linger: 0, active: false };
  }

  startRun() {
    this.reset();
    this.state = 'play';
    this.waves.start();
  }

  // ---- spawning through the tower doorways (or out of the sky) ----
  doorWarn(door, t) {
    this.doorFx[door] = Math.max(this.doorFx[door] || 0, t);
  }
  spawnAtDoor(type, door, scale) {
    let x, y, side = 0;
    if (door === 'sky') { x = 150 + Math.random() * 180; y = -14; }
    else { const d = this.arena.doors[door]; x = d.x; y = d.y; side = d.side; }
    const e = this.spawnEnemy(type, x, y);
    if (door !== 'sky') { e.body.y = y - e.body.hh - 0.01; e.body.vx = -side * 50; e.body.onGround = true; }
    e.fade = 0.4;
    if (scale) {
      e.hp = e.maxHp = Math.round(e.maxHp * scale.hp);
      if (e.speed) e.speed *= scale.pace;
    }
    if (door !== 'sky') this.particles.dust(x - side * 4, y, 5, 30);
    return e;
  }

  solidsFor() { return this.staticSolids; }

  // ---- attack director: only a few enemies may commit to an attack at once ----
  // Not a queue: everyone presses in and attacks when ready. The director only
  // spaces attack starts apart and caps how many are mid-attack at once.
  maxAttackers() { return Math.min(5, 2 + Math.floor(Math.max(0, this.waves.current - 2) / 3)); }
  attackSpacing() { const n = Math.max(1, this.waves.current); return Math.max(0.25, 0.85 - (n - 1) * 0.06); }
  requestToken(e) {
    if (this.attackers.has(e)) return true;
    for (const a of this.attackers) if (a.dead) this.attackers.delete(a);
    if (this.attackers.size >= this.maxAttackers()) return false;
    if (this.time - (this.lastAttackStart ?? -9) < this.attackSpacing()) return false;
    this.attackers.add(e);
    this.lastAttackStart = this.time;
    return true;
  }
  requestDive(e) {
    if (this.divers.has(e)) return true;
    for (const a of this.divers) if (a.dead) this.divers.delete(a);
    if (this.divers.size >= 1) return false;
    this.divers.add(e);
    return true;
  }
  releaseToken(e) { this.attackers.delete(e); this.divers.delete(e); }

  // The static surface a body is standing on (or about to land on), if any.
  platformUnder(b) {
    let best = null;
    for (const s of this.staticSolids) {
      if (s.mat === 'bound') continue;
      if (b.x + b.hw <= s.x || b.x - b.hw >= s.x + s.w) continue;
      const gap = s.y - (b.y + b.hh);
      if (gap >= -2 && gap < 40 && (!best || s.y < best.y)) best = s;
    }
    return best;
  }

  hookables() {
    const out = [];
    for (const r of this.rings) out.push({ x: r.x, y: r.y, ref: r });
    for (const c of this.crates) out.push({ x: c.body.x, y: c.body.y, ref: c });
    for (const e of this.enemies) if (!e.dead) out.push({ x: e.body.x, y: e.body.y, ref: e });
    return out;
  }

  // What would the chain hit along the current aim? (for the short aim tick)
  aimTarget() {
    const h = this.hero.hand(), a = this.hero.aim, L = CFG.chainLength;
    const x1 = h.x + a.x * L, y1 = h.y + a.y * L;
    const wall = raycast(h.x, h.y, x1, y1, this.aimSolids);
    let tMax = wall ? wall.t : 1, best = null;
    for (const r of this.rings) {
      const t = segCircle(h.x, h.y, x1, y1, r.x, r.y, r.r + 3);
      if (t >= 0 && t <= tMax) { tMax = t; best = r; }
    }
    for (const c of [...this.crates, ...this.enemies]) {
      if (c.dead) continue;
      const t = segBox(h.x, h.y, x1, y1, c.body.box());
      if (t >= 0 && t <= tMax) { tMax = t; best = c; }
    }
    return best ? { ref: best, x: h.x + (x1 - h.x) * tMax, y: h.y + (y1 - h.y) * tMax } : null;
  }

  spawnEnemy(type, x, y) {
    const e = new Enemy(this, type, x, y);
    this.enemies.push(e);
    return e;
  }

  step(dt, input) {
    const inp = this.hero.dead ? NO_INPUT : input;
    if (this.state === 'play') this.time += dt;
    if (this.state === 'title') { this.hero.update(dt, inp); this.hero.move(dt); this.chain.control(dt, inp, this.hero.aim); this.chain.integrate(dt); this.chain.solve(dt); this.chain.updateLinks(dt); this.hero.updateScarf(dt); return; }

    // 1. intent and forces
    this.hero.update(dt, inp);
    this.chain.control(dt, inp, this.hero.aim);
    for (const e of this.enemies) e.update(dt);
    for (const c of this.crates) {
      c.body.vy += CFG.gravity * dt;
      if (c.body.onGround) c.body.vx = approach(c.body.vx, 0, 500 * dt);
    }

    // 2. move with collision
    this.hero.move(dt);
    for (const e of this.enemies) {
      const b = e.body, vx = b.vx, vy = b.vy;
      const r = moveBody(b, b.vx * dt, b.vy * dt, this.staticSolids, e.flung ? 0.3 : 0);
      b.onGround = r.hitY > 0;
      this.handleImpact(e, r, vx, vy);
    }
    for (const c of this.crates) {
      const b = c.body, vy = b.vy, vx0 = b.vx;
      const r = moveBody(b, b.vx * dt, b.vy * dt, this.staticSolids, 0.15);
      b.onGround = r.hitY > 0;
      if (r.hitY > 0 && vy > 200) { sfx.thud(vy * 0.6); this.particles.dust(b.x, b.y + 8, 4); }
      const cvin = Math.max(r.hitX ? Math.abs(vx0) : 0, r.hitY ? Math.abs(vy) : 0);
      if ((r.hitX || r.hitY) && c.flung && cvin > 260) this.impacts.hit({ kind: 'env', x: b.x, y: b.y, nx: r.hitX ? -r.hitX : 0, ny: r.hitY ? -r.hitY : 0, speed: cvin, mass: 3, material: 'crate', target: c });
      if (c.flung && b.speed() < 60) c.flung = false;
      c.syncBox();
    }
    this.chain.integrate(dt);

    // 3. chain constraint, wrapping, scythe contacts
    this.chain.solve(dt);

    // 4. contacts between bodies, hero, spikes
    this.bodyPairs(dt);
    this.heroContacts();
    this.spikeCheck();

    // 5. visuals, waves, cleanup
    this.chain.updateLinks(dt);
    this.hero.updateScarf(dt);
    this.waves.update(dt);
    for (const k of Object.keys(this.doorFx)) this.doorFx[k] = Math.max(0, this.doorFx[k] - dt);
    this.impacts.step(dt);
    for (const m of this.markers) m.t -= dt;
    this.markers = this.markers.filter((m) => m.t > 0);
    for (let i = this.enemies.length - 1; i >= 0; i--) if (this.enemies[i].dead) this.enemies.splice(i, 1);
  }

  handleImpact(e, r, vx, vy) {
    if (!r.hitX && !r.hitY) return;
    e.onImpact(r, vx);
    const vin = Math.max(r.hitX ? Math.abs(vx) : 0, r.hitY ? Math.abs(vy) : 0);
    if (e.flung && vin > CFG.impactThreshold) {
      const dmg = (vin - CFG.impactThreshold) * CFG.impactDamage;
      const nx = r.hitX ? -r.hitX : 0, ny = r.hitY ? -r.hitY : 0;
      const px = e.body.x - nx * e.body.hw, py = e.body.y - ny * e.body.hh;
      const box = (Math.abs(r.hitX ? vx : 0) >= Math.abs(r.hitY ? vy : 0) ? r.boxX : r.boxY) || r.boxX || r.boxY;
      this.damage(e, dmg, px, py, nx, ny, 'impact', { speed: vin, material: box ? box.mat : 'ground', moverMass: e.body.mass });
    }
  }

  // AIR-AIM SLOW MOTION
  // Airborne, chain ready, holding reel (RMB / LT): time eases down to
  // CFG.slowmoScale so a mid-air throw can be placed. Runs on REAL time, once
  // per rendered frame, so input and aim stay fully responsive. Each airborne
  // stretch has a budget (CFG.slowmoMax s); landing or hooking refills it. The
  // slowdown lingers briefly after the throw so the hit lands in slow motion.
  updateSlowmo(real, input) {
    const s = this.slowmo, hero = this.hero, ch = this.chain, hb = hero.body;
    if (hb.onGround || ch.state === 'hooked') s.budget = CFG.slowmoMax;
    const ready = ch.state === 'stowed' || (ch.state === 'retract' && ch.canRelaunch());
    const want = this.state === 'play' && !hero.dead && !hb.onGround && !hero.wallSliding && input.held.reel && ready && s.budget > 0 && CFG.slowmoScale < 1;
    if (s.active && !want && (ch.state === 'out')) s.linger = 0.22;   // just threw: hold it a moment
    s.active = want;
    if (want) s.budget -= real;
    s.linger = Math.max(0, s.linger - real);
    if (ch.state === 'hooked' || hb.onGround) s.linger = Math.min(s.linger, 0.06);
    const target = want || s.linger > 0 ? 1 : 0;
    s.k += (target - s.k) * Math.min(1, real * (target ? 14 : 7));
    if (s.k < 0.002) s.k = 0;
    this.timeScale = 1 - s.k * (1 - CFG.slowmoScale);
    return this.timeScale;
  }

  // meta: { speed, source: 'chain' | 'hero' | 'body', material }
  damage(e, dmg, x, y, dx, dy, kind, meta = {}) {
    if (e.dead || dmg < 0.5) return;
    e.hp -= dmg;
    e.flash = 0.1;
    this.events.push({ t: this.time, type: e.type, kind, dmg: Math.round(dmg), hp: Math.round(e.hp) });
    if (this.events.length > 50) this.events.shift();
    const ik = kind === 'impact' ? 'env' : kind;
    this.impacts.hit({ kind: ik, x, y, nx: dx, ny: dy, speed: meta.speed, mass: e.body.mass, moverMass: meta.moverMass,
      dmg, target: e, source: meta.source, material: meta.material, colors: e.colors });
    if (this.debug) this.markers.push({ kind: 'dmg', x, y: y - 6, v: Math.round(dmg), t: 0.8 });
    if (e.hp <= 0) this.kill(e);
  }

  kill(e) {
    if (e.dead) return;
    e.dead = true;
    this.releaseToken(e);
    const b = e.body;
    const big = e.type === 'brute';
    this.particles.chunks(b.x, b.y, b.vx, b.vy - 100, e.colors, Math.round((big ? 24 : 12) * CFG.fxDebris), big ? 220 : 170);
    this.particles.sparks(b.x, b.y, 0, -1, 8, 200);
    this.camera.shake(big ? 0.35 : 0.12);
    this.hitstop.add(Math.min(CFG.fxHitStopMax, (big ? 0.1 : 0.04) * CFG.hitStop));
    sfx.enemyDie(big);
    this.kills++;
    this.chain.onEntityRemoved(e);
  }

  whiplash(ent, dv) {
    if (!ent || ent.kind === 'crate' || ent.dead || ent.hitCD > 0) return;
    ent.hitCD = 0.2;
    ent.flung = true;
    ent.stun = Math.max(ent.stun, 1.0);
    const dmg = (dv - CFG.whiplashThreshold) * CFG.whiplashDamage;
    this.damage(ent, dmg, ent.body.x, ent.body.y, 0, -1, 'whip', { speed: dv, source: 'chain' });
    sfx.taut(dv);
  }

  bodyPairs() {
    const list = [];
    for (const e of this.enemies) if (!e.dead) list.push(e);
    for (const c of this.crates) list.push(c);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const A = list[i], B = list[j];
        const fly = A.type === 'flyer' || B.type === 'flyer';
        if (fly && !A.flung && !B.flung) continue;
        const a = A.body, b = B.body;
        const ox = Math.min(a.x + a.hw, b.x + b.hw) - Math.max(a.x - a.hw, b.x - b.hw);
        const oy = Math.min(a.y + a.hh, b.y + b.hh) - Math.max(a.y - a.hh, b.y - b.hh);
        if (ox <= 0 || oy <= 0) continue;
        let nx = 0, ny = 0, pen;
        // enemies never stand on each other: unless something's flying, they only shove sideways
        const walkers = A.kind !== 'crate' && B.kind !== 'crate' && !A.flung && !B.flung;
        if (ox < oy || walkers) { nx = b.x > a.x ? 1 : b.x < a.x ? -1 : (A.id % 2 ? 1 : -1); pen = ox; } else { ny = b.y > a.y ? 1 : -1; pen = oy; }
        const W = a.invMass + b.invMass;
        if (W <= 0) continue;
        // positional separation, respecting walls
        moveBody(a, -nx * pen * a.invMass / W, -ny * pen * a.invMass / W, this.staticSolids);
        moveBody(b, nx * pen * b.invMass / W, ny * pen * b.invMass / W, this.staticSolids);
        if (A.syncBox) A.syncBox();
        if (B.syncBox) B.syncBox();
        const vrel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vrel >= 0) continue;
        const hard = (A.flung || B.flung) && -vrel > CFG.bodyHitThreshold;
        const e = hard ? 0.35 : 0;
        const jimp = -(1 + e) * vrel / W;
        a.vx -= jimp * a.invMass * nx; a.vy -= jimp * a.invMass * ny;
        b.vx += jimp * b.invMass * nx; b.vy += jimp * b.invMass * ny;
        if (hard) {
          const hit = -vrel - CFG.bodyHitThreshold;
          const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
          if (jimp * a.invMass > 120) { A.flung = true; if (A.kind !== 'crate') A.stun = Math.max(A.stun, 0.4); }
          if (jimp * b.invMass > 120) { B.flung = true; if (B.kind !== 'crate') B.stun = Math.max(B.stun, 0.4); }
          if (A.kind !== 'crate') this.damage(A, hit * CFG.bodyHitDamage * clamp(b.mass / a.mass, 0.3, 2), cx, cy, -nx, -ny, 'body', { speed: -vrel, moverMass: b.mass });
          if (B.kind !== 'crate') this.damage(B, hit * CFG.bodyHitDamage * clamp(a.mass / b.mass, 0.3, 2), cx, cy, nx, ny, 'body', { speed: -vrel, moverMass: a.mass });
          if (A.kind === 'crate' && B.kind === 'crate') sfx.thud(-vrel);
        }
      }
    }
  }

  heroContacts() {
    const hero = this.hero, hb = hero.body;
    if (hero.dead) return;
    const hbox = hb.box();
    for (const e of this.enemies) {
      if (e.dead) continue;
      const touching = overlapBox(hbox, e.body.box());
      const sp = hb.speed();
      // Dive attack: arrive fast from a swing, yank, fall or fast-fall.
      if (touching && !hb.onGround && sp > CFG.diveSpeed && hero.diveCD <= 0 && e.hitCD <= 0) {
        let dmg = (sp - CFG.diveSpeed) * 0.3 + 8;
        if (e.type === 'brute' && !e.staggered && hb.y > e.body.y - e.body.hh) dmg *= 0.4; // armour
        const k = hb.mass / (hb.mass + e.body.mass);
        e.body.vx += hb.vx * k * 0.9; e.body.vy += hb.vy * k * 0.5 - 80 * e.body.invMass;
        e.flung = true; e.stun = Math.max(e.stun, 0.5);
        e.hitCD = 0.25; hero.diveCD = 0.25; hero.inv = Math.max(hero.inv, 0.3);
        hb.vy = -260; hb.vx *= 0.4;
        hero.squash = 0.2;
        this.damage(e, dmg, (hb.x + e.body.x) / 2, (hb.y + e.body.y) / 2, hb.vx / (sp || 1), hb.vy / (sp || 1), 'dive', { speed: sp, source: 'hero', moverMass: hb.mass });
        continue;
      }
      const ab = e.attackBox();
      if (ab && overlapBox(hbox, ab) && e.stun <= 0 && !e.flung) {
        const dir = sign(hb.x - e.body.x) || e.facing;
        hero.hurt(e.attackDamage(), dir);
        if (e.type === 'flyer') { e.state = 'hover'; e.cd = 2.5; e.body.vy = -150; this.releaseToken(e); }
      }
    }
  }

  spikeCheck() {
    const s = this.spikes;
    for (const e of this.enemies) {
      if (e.dead || e.spikeCD > 0 || !overlapBox(e.body.box(), s)) continue;
      if (e.type === 'brute') {
        e.spikeCD = 0.8; e.stun = 1.2; e.flung = true;
        e.body.vy = -430; e.body.vx = (e.body.x < s.x + s.w / 2 ? -1 : 1) * 80;
        this.damage(e, 70, e.body.x, s.y, 0, -1, 'spike', { material: 'spike' });
      } else this.damage(e, 999, e.body.x, s.y, 0, -1, 'spike', { material: 'spike' });
      this.particles.debris(e.body.x, s.y, ['#a8323a', '#6e2a2e'], 8, 160);
    }
    const hb = this.hero.body;
    if (!this.hero.dead && overlapBox(hb.box(), s)) {
      this.hero.hurt(1, hb.x < s.x + s.w / 2 ? -1 : 1);
      hb.vy = -470;
    }
  }

  onHeroDeath() {
    this.state = 'dead';
    this.chain.retract();
    // personal bests
    try {
      const b = JSON.parse(localStorage.getItem('chaingame.best') || '{}');
      this.newBest = this.waves.current > (b.wave || 0);
      const nb = { wave: Math.max(b.wave || 0, this.waves.current), kills: Math.max(b.kills || 0, this.kills), time: Math.max(b.time || 0, Math.round(this.time)) };
      localStorage.setItem('chaingame.best', JSON.stringify(nb));
      this.best = nb;
    } catch (e) { this.best = null; }
  }

  solidAt(x, y) { return !!pointInBoxes(x, y, this.staticSolids); }
}
