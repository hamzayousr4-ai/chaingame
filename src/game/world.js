// The world owns every entity and runs one fixed physics step.
// Combat rules live here: damage = impact speed, spikes, dives, enemy attacks.
import { CFG, applyHead } from './config.js';
import { buildArena } from './levels/arena.js';
import { buildKeep } from './levels/keep.js';
import { KeepDirector } from './director.js';
import { Run } from '../gen/run.js';
import { buildForest } from '../world/areas.js';
import { Body } from '../physics/body.js';
import { moveBody, overlapBox, raycast, segBox, segCircle, pointInBoxes } from '../physics/collide.js';

const LEVELS = { arena: buildArena, keep: buildKeep, forest: buildForest, run: () => (CURRENT_RUN ? CURRENT_RUN.level() : buildKeep()) };
let CURRENT_RUN = null;
// generated levels (a run's biomes) register themselves here by id
export function registerLevel(id, build) { LEVELS[id] = build; }
// segment-segment intersection (for the scythe cutting a cage's chain)
function segX(ax, ay, bx, by, cx, cy, dx, dy) {
  const r1 = bx - ax, r2 = by - ay, s1 = dx - cx, s2 = dy - cy, den = r1 * s2 - r2 * s1;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((cx - ax) * s2 - (cy - ay) * s1) / den, u = ((cx - ax) * r2 - (cy - ay) * r1) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
import { Hero } from './hero.js';
import { Chain } from './chain.js';
import { Enemy } from './enemies.js';
import { Waves } from './waves.js';
import { Impacts } from './impact.js';
import { Critters } from './critters.js';
import { Camera, HitStop, Particles } from '../core/fx.js';
import { approach, clamp, sign } from '../core/math.js';
import { sfx } from '../core/audio.js';

// Crates (wood, mass 3) and hanging cages (iron, mass 5). A cage hangs from an
// anchor on a chain and is immovable while it hangs; cut the chain (throw the
// scythe through it, or hook the cage and yank) and it drops like a crate.
class Crate {
  constructor(x, y, hang) {
    this.kind = 'crate';
    this.cage = !!hang;
    const w = hang ? 16 : 16, h = hang ? 18 : 16;
    this.body = new Body(x, y, w, h, hang ? 5 : 3);
    this.hang = hang ? { ax: hang.x, ay: hang.top, len: hang.len, th: 0, w: 0 } : null;
    if (hang) { this.body.x = hang.x; this.body.y = hang.top + hang.len + h / 2; this.body.setMass(Infinity); }
    this.selfBox = { x: 0, y: 0, w, h, mat: 'crate' };
    this.body.selfBox = this.selfBox;
    this.hooked = 0;
    this.flung = false;
    this.dead = false;
    this.syncBox();
  }
  syncBox() { this.selfBox.x = this.body.x - this.body.hw; this.selfBox.y = this.body.y - this.body.hh; }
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

  reset(levelId = this.levelId || 'arena') {
    this.levelId = levelId;
    this.levelSerial = (this.levelSerial || 0) + 1;
    const L = LEVELS[levelId]();
    this.level = L;
    this.arena = L;   // older code reads doors/decor from here
    this.mode = L.mode;
    this.baseSolids = L.solids;
    this.gates = L.gates.map((g) => ({ ...g, initiallyClosed: !!g.closed, anim: g.closed ? 1 : 0, mat: 'gate' }));
    this.breakables = L.breakables.map((b) => ({ ...b, broken: false, mat: 'cracked', shake: 0 }));
    this.rebuildSolids();
    this.rings = L.rings.map((r) => ({ ...r, kind: 'ring' }));
    this.spikes = L.spikes;
    this.crates = L.crates.map((p) => new Crate(p.x, p.y));
    for (const c of L.cages) this.crates.push(new Crate(c.x, c.top + c.len, c));
    this.shrines = L.shrines.map((sh) => ({ ...sh }));
    this.relics = L.relics.map((r) => ({ ...r, taken: false }));
    this.enemies = [];
    this.hero = new Hero(this, L.spawn.x, L.spawn.y);
    this.chain = new Chain(this);
    this.chain.reset();
    this.critters = new Critters(this);
    this.particles.list = [];
    this.waves = new Waves(this);
    this.director = null;
    this.state = 'title';   // title | play | dead | won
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
    this.corpses = [];
    if (this.impacts) this.impacts.reset();
    this.timeScale = 1;
    this.slowmo = { k: 0, budget: CFG.slowmoMax, linger: 0, active: false };
    this.abilities = { tether: true };
    // the chain's head: chosen at the start in the open world, the Scythe elsewhere
    this.head = 'scythe';
    try { if (this.mode === 'explore') this.head = localStorage.getItem('chaingame.head') || 'scythe'; } catch (e) { /* ignore */ }
    applyHead(this.head);
    // abilities earned in the open world are kept between sessions
    try { Object.assign(this.abilities, JSON.parse(localStorage.getItem('chaingame.abilities') || '{}')); } catch (e) { /* storage unavailable */ }
    this.pickups = [];
    this.yankMul = 1;
    this.setChainBonus(0);
    this.safeSpot = null;
    this.camera.snap(this);
  }

  startRun(levelId, seed) {
    if ((levelId || this.levelId) === 'run') {
      const want = seed || (this.run && levelId === undefined ? this.run.seed : null);
      const old = this.run;
      this.run = new Run(want);
      if (old && old.seed === this.run.seed) this.run.levels = old.levels;      // same seed: same levels, no regeneration
      this.run.prepareAll();
      CURRENT_RUN = this.run;
    }
    else this.run = null;
    this.reset(levelId || this.levelId);
    this.state = 'play';
    if ((this.mode === 'keep' || this.mode === 'explore')) this.director = new KeepDirector(this);
    else this.waves.start();
    this.camera.snap(this);
  }

  // A run: step through the exit into the next biome. Hearts, relic effects,
  // kills and time carry over; the new biome is generated from the run's seed.
  nextBiome() {
    // where the hero is in the join he is crossing: the next level has the same
    // piece, so he carries on from the same spot in it, moving as he was
    const oldJoin = this.level.join && this.level.join.out;
    const ob = this.hero.body, cam = this.camera;
    const was = { x: ob.x, y: ob.y, vx: ob.vx, vy: ob.vy, facing: this.hero.facing, camX: cam.x, camY: cam.y, look: cam.look, groundY: cam.groundY };
    const h = this.hero, keep = { maxHp: h.maxHp, hp: h.hp, yankMul: this.yankMul, chainBonus: this.chainBonus || 0, kills: this.kills, time: this.time,
      hints: this.director ? this.director.hintsShown : null, relics: this.director ? this.director.relicsTaken : null, deaths: this.director ? this.director.deaths : 0 };
    this.run.advance();
    this.setChainBonus(0);
    this.reset('run');
    this.state = 'play';
    this.director = new KeepDirector(this);
    this.hero.maxHp = keep.maxHp; this.hero.hp = Math.min(keep.maxHp, keep.hp + 1);   // a breather between biomes: one heart back
    this.yankMul = keep.yankMul; this.setChainBonus(keep.chainBonus);
    this.kills = keep.kills; this.time = keep.time;
    if (keep.hints) this.director.hintsShown = keep.hints;
    if (keep.relics) this.director.relicsTaken = keep.relics;
    this.director.deaths = keep.deaths;
    const inJoin = this.level.join && this.level.join.in;
    this.joinDelta = null;
    if (oldJoin && inJoin && oldJoin.id === inJoin.id) {
      const dx = (inJoin.gx - oldJoin.gx) * 8, dy = (inJoin.gy - oldJoin.gy) * 8;
      const b = this.hero.body;
      b.x = was.x + dx; b.y = was.y + dy; b.vx = was.vx; b.vy = was.vy;
      this.hero.facing = was.facing;
      cam.x = was.camX + dx; cam.y = was.camY + dy; cam.look = was.look; cam.groundY = was.groundY + dy;
      cam.update(0);
      this.joinDelta = { dx, dy };
      this.flash(this.level.name, '', 2.4);
    } else {
      this.camera.snap(this);
      this.flash(this.level.name, `${this.run.depth + 1} / 6`, 2.4);
    }
  }

  // static solids = level stone + closed gates + unbroken cracked walls
  rebuildSolids() {
    const live = [...this.baseSolids, ...this.gates.filter((g) => g.closed), ...this.breakables.filter((b) => !b.broken)];
    this.staticSolids = live;
    // in the open world a branch ('ledge') is drawn as a log about twice as deep as its
    // walking surface: the chain wraps and drapes over the log you see, not the thin
    // box you stand on (one grown copy per ledge, kept so wrap pivots stay valid)
    this._chainBox = this._chainBox || new WeakMap();
    const deep = this.level && this.level.world;
    this.wrapSolids = live.filter((s) => s.mat !== 'bound').map((s) => {
      if (!deep || s.mat !== 'ledge') return s;
      let g = this._chainBox.get(s);
      if (!g) { g = { ...s, h: s.h + 8, src: s }; this._chainBox.set(s, g); }
      return g;
    });
    // grown by the chain end's half-size, so the aim tick only shows when a throw really clears
    this.aimSolids = live.map((s) => ({ x: s.x - 2, y: s.y - 2, w: s.w + 4, h: s.h + 4 }));
    if (this.chain && this.chain.pivots.length) this.chain.pivots = this.chain.pivots.filter((p) => !p.box || this.wrapSolids.includes(p.box));
  }

  // Long Links: the chain grows; CFG keeps the tuned base value
  setChainBonus(n) {
    const prev = this.chainBonus || 0;
    CFG.chainLength += n - prev;
    this.chainBonus = n;
  }

  tier() { return (this.mode === 'keep' || this.mode === 'explore') ? (this.director ? this.director.tier() : 1) : this.waves.current; }
  flash(text, sub = '', t = 1.6) { this.banner = { text, sub: sub || '', t, max: t }; }
  relicVisible(r) { return (this.mode === 'keep' || this.mode === 'explore') && (!this.director || this.director.relicAvailable(r)) && !this.inHiddenSecret(r.x, r.y); }
  // inside a secret whose crack is still whole: unseen
  inHiddenSecret(x, y) {
    for (const S of this.level.secrets || []) {
      if (x < S.x || x >= S.x + S.w || y < S.y || y >= S.y + S.h) continue;
      return !this.breakables.some((b) => b.broken && b.x + b.w >= S.x - 8 && b.x <= S.x + S.w + 8 && b.y + b.h >= S.y - 8 && b.y <= S.y + S.h + 8);
    }
    return false;
  }

  respawnHero(x, y) {
    const old = this.hero;
    this.hero = new Hero(this, x, y);
    this.hero.maxHp = old.maxHp;
    this.hero.hp = old.maxHp;
    this.hero.inv = 1;
    this.rings = this.rings.filter((q) => !q.plant);
    this.chain.reset();
    this.state = 'play';
    this.camera.snap(this);
  }

  // A falling cage lands on whatever is under it: damage by its speed.
  cageCrush(c) {
    const b = c.body;
    for (const e of this.enemies) {
      if (e.dead || e.hitCD > 0) continue;
      const eb = e.body;
      if (Math.abs(eb.x - b.x) > eb.hw + b.hw - 2) continue;
      const gap = (eb.y - eb.hh) - (b.y + b.hh);
      if (gap > 4 || gap < -12) continue;
      e.hitCD = 0.4; e.stun = Math.max(e.stun, 1.2); e.flung = true;
      eb.vy = 160; eb.vx += (eb.x >= b.x ? 1 : -1) * 90;
      this.damage(e, 20 + b.vy * 0.12, eb.x, eb.y - eb.hh, 0, 1, 'body', { speed: b.vy, moverMass: b.mass });
      b.vy = -b.vy * 0.25;
    }
  }

  flashSmall(text, x, y) { this.markers.push({ kind: 'text', text, x, y, t: 0.8 }); }

  // Dying bodies: fall under gravity, topple over, then burst into chunks.
  // Corpses stay where they fall: thrown by the killing blow, they come to rest on the
  // ground and bleed out into a pool (the renderer paints it). A corpse that sinks into
  // the water is gone; only the newest few dozen are kept.
  stepCorpses(dt) {
    for (const c of this.corpses) {
      const b = c.e.body;
      c.t += dt;
      if (c.rest) { c.pool = Math.min(c.poolMax, (c.pool || 0) + dt * 7); continue; }
      b.vy += CFG.gravity * dt * (c.e.type === 'flyer' ? 0.85 : 1);
      const r = moveBody(b, b.vx * dt, b.vy * dt, this.staticSolids, 0.2);
      if (r.hitY > 0) { b.vx = approach(b.vx, 0, 900 * dt); if (!c.landed) { c.landed = true; this.particles.blood(b.x, b.y + b.hh, 0, -1, 10, 90, false); sfx.thud(c.e.body.mass > 3 ? 300 : 160); } }
      if (c.landed && Math.abs(b.vx) < 8 && c.t > 0.4) { c.rest = true; c.poolMax = (c.e.crushed ? 11 : 7) + c.e.body.mass * 1.2; c.groundY = b.y + b.hh; }
      if (this.level.voidY && b.y > this.level.voidY) c.sunk = true;
    }
    this.corpses = this.corpses.filter((c) => !c.sunk);
    if (this.corpses.length > 40) this.corpses.splice(0, this.corpses.length - 40);
  }

  // A hanging cage drops: its chain was cut.
  cutCage(c, vx = 0) {
    if (!c.hang || c.cut) return;
    c.cut = true;
    c.body.setMass(5);
    c.body.vx = vx; c.body.vy = 40;
    c.flung = true;
    sfx.clink(1); sfx.snap();
    this.particles.sparks(c.hang.ax, c.body.y - c.body.hh - 4, 0, -1, 8, 160);
    if (this.director) this.director.event('cageCut');
  }

  // ---- chain abilities: dropped by enemies, picked up by touch ----
  static ABILITY = {
    rend: { name: 'REND', line: 'Bite into cracked bark, then yank to tear it out' },
  };
  dropAbility(id, x, y) {
    if (this.abilities[id] || this.pickups.some((p) => p.id === id)) return;
    this.pickups.push({ kind: 'ability', id, x, y, vy: -160, t: 0, landed: false });
    this.particles.sparks(x, y, 0, -1, 18, 180);
    sfx.shrine();
  }
  updatePickups(dt) {
    const hb = this.hero.body;
    for (const p of this.pickups) {
      p.t += dt;
      if (!p.landed) {
        // it pops up and falls to the nearest ground, then floats there
        p.vy += 500 * dt; p.y += p.vy * dt;
        if (p.vy > 0 && this.solidAt(p.x, p.y + 10)) { p.landed = true; p.baseY = Math.floor((p.y + 10) / 8) * 8 - 14; p.y = p.baseY; }
      } else p.y = p.baseY + Math.sin(p.t * 2.5) * 2;
      if (!this.hero.dead && Math.abs(hb.x - p.x) < 12 && Math.abs(hb.y - p.y) < 20) this.grantAbility(p);
    }
    this.pickups = this.pickups.filter((p) => !p.taken);
  }
  grantAbility(p) {
    p.taken = true;
    this.abilities[p.id] = true;
    try {
      const saved = JSON.parse(localStorage.getItem('chaingame.abilities') || '{}'); saved[p.id] = true;
      localStorage.setItem('chaingame.abilities', JSON.stringify(saved));
    } catch (e) { /* ignore */ }
    const A = World.ABILITY[p.id] || { name: p.id.toUpperCase(), line: '' };
    this.flash(A.name, A.line, 3.4);
    this.hitstop.add(0.12); this.camera.shake(0.3);
    this.particles.ring(p.x, p.y); this.particles.sparks(p.x, p.y, 0, -1, 24, 220);
    this.hero.launchGlow = 0.6;
    sfx.shrine();
  }

  // Something heavy hit cracked stone hard enough: it gives way.
  breakWall(b, x, y, nx, ny, momentum) {
    if (b.broken) return;
    b.broken = true;
    this.rebuildSolids();
    const P = this.particles;
    const bark = this.level.world, cols = bark ? ['#2e6c79', '#225861', '#1a3f4a', '#407c82', '#14303b'] : ['#7c6479', '#5f4b63', '#a8909f', '#3f3149', '#2a2033'];
    for (let i = 0; i < 4; i++) P.chunks(b.x + b.w / 2, b.y + 10 + i * (b.h - 20) / 3, -nx || 1, -ny - 0.3, cols, 10, 260);
    P.dust(b.x + b.w / 2, b.y + b.h - 6, 14, 90);
    P.spray(b.x + b.w / 2, b.y + b.h, 0, -1, 16, 160);
    this.impacts.hit({ kind: 'env', x, y, nx, ny, speed: 900, mass: 7, material: 'tower', big: true });
    this.camera.shake(0.45);
    sfx.crumble();
    this.flash(bark ? 'The bark tears away' : 'The wall gives way', null, 1.4);
    void momentum;
  }
  // check a body slamming into a breakable
  tryBreak(box, vin, mass, x, y, nx, ny) {
    if (!box || box.mat !== 'cracked' || box.broken) return;
    const m = vin * mass;
    if (m >= box.need) this.breakWall(box, x, y, nx, ny, m);
    else if (vin > 150) { box.shake = 0.12; sfx.thud(200 + vin * 0.3); if (this.director) this.director.event('crackTry'); }
  }

  // ---- spawning through the tower doorways (or out of the sky) ----
  doorWarn(door, t) {
    this.doorFx[door] = Math.max(this.doorFx[door] || 0, t);
  }
  spawnAtDoor(type, door, scale) {
    let x, y, side = 0;
    if (door === 'sky') { const sk = this.level.sky; x = sk.x0 + Math.random() * (sk.x1 - sk.x0); y = sk.y; }
    else { const d = this.arena.doors[door]; x = d.x; y = d.y; side = d.side; }
    const e = this.spawnEnemy(type, x, y);
    if (door !== 'sky') { const d = this.level.doors[door]; if (d.wall !== undefined) e.body.x = side < 0 ? d.wall + e.body.hw + 1 : d.wall - e.body.hw - 1; e.body.y = y - e.body.hh - 0.01; e.body.vx = -side * 50; e.body.onGround = true; }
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
  maxAttackers() { return Math.min(5, 2 + Math.floor(Math.max(0, this.tier() - 2) / 3)); }
  attackSpacing() { const n = Math.max(1, this.tier()); return Math.max(0.25, 0.85 - (n - 1) * 0.06); }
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

  // A hanging cage swings a little on its chain; a thrown scythe crossing the chain cuts it.
  updateCage(c, dt) {
    const H = c.hang, b = c.body;
    H.w += (-9.8 * Math.sin(H.th) * 30 / H.len - H.w * 0.8) * dt;
    H.th += H.w * dt;
    const r = H.len + b.hh;
    b.x = H.ax + Math.sin(H.th) * r; b.y = H.ay + Math.cos(H.th) * r;
    b.vx = 0; b.vy = 0;
    c.syncBox();
    const ch = this.chain, h = ch.head;
    if ((ch.state === 'out' || ch.state === 'retract') && h.speed() > 180) {
      const tx = H.ax + Math.sin(H.th) * H.len, ty = H.ay + Math.cos(H.th) * H.len;
      if (segX(h.x - h.vx * dt * 1.5, h.y - h.vy * dt * 1.5, h.x, h.y, H.ax, H.ay, tx, ty)) this.cutCage(c, h.vx * 0.15);
    }
  }

  hookables() {
    const out = [];
    for (const r of this.rings) out.push({ x: r.x, y: r.y, ref: r });
    for (const c of this.crates) out.push({ x: c.body.x, y: c.body.y, ref: c });
    for (const e of this.enemies) if (!e.dead && e.state !== 'submerged' && e.state !== 'rise') out.push({ x: e.body.x, y: e.body.y, ref: e });
    return out;
  }

  // What will the chain go for along the current aim? Everything the line
  // crosses before stone is a candidate. With a mouse, the one nearest the
  // cursor wins (you get what you point at, even past a ring); on a
  // controller, an enemy or crate on the line wins over a ring.
  aimTarget() {
    const h = this.hero.hand(), a = this.hero.aim, L = CFG.chainLength;
    const x1 = h.x + a.x * L, y1 = h.y + a.y * L;
    const wall = raycast(h.x, h.y, x1, y1, this.aimSolids);
    const tMax = wall ? wall.t : 1, cands = [];
    for (const r of this.rings) {
      const t = segCircle(h.x, h.y, x1, y1, r.x, r.y, r.r + 3);
      if (t >= 0 && t <= tMax) cands.push({ ref: r, t });
    }
    for (const c of [...this.crates, ...this.enemies]) {
      if (c.dead) continue;
      const t = segBox(h.x, h.y, x1, y1, c.body.box());
      if (t >= 0 && t <= tMax) cands.push({ ref: c, t });
    }
    if (!cands.length) return null;
    cands.sort((p, q) => p.t - q.t);
    let best = cands[0];
    const P = this.hero.aimPoint;
    if (P) {
      let bd = Infinity;
      for (const c of cands) {
        const cx = c.ref.body ? c.ref.body.x : c.ref.x, cy = c.ref.body ? c.ref.body.y : c.ref.y;
        const d = Math.hypot(cx - P.x, cy - P.y);
        if (d < bd) { bd = d; best = c; }
      }
    } else {
      const body = cands.find((c) => c.ref.body);
      if (body && best.ref.kind === 'ring') best = body;
    }
    return { ref: best.ref, x: h.x + (x1 - h.x) * best.t, y: h.y + (y1 - h.y) * best.t };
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

    this.critters.update(dt);
    // 1. intent and forces
    this.hero.update(dt, inp);
    this.chain.control(dt, inp, this.hero.aim);
    for (const e of this.enemies) e.update(dt);
    for (const c of this.crates) {
      if (c.hang && !c.cut) continue;
      c.body.vy += CFG.gravity * dt;
      if (c.body.onGround) c.body.vx = approach(c.body.vx, 0, 500 * dt);
    }

    // 2. move with collision
    this.hero.move(dt);
    this.checkVoid();
    if (this.pickups && this.pickups.length) this.updatePickups(dt);
    for (const e of this.enemies) {
      const b = e.body, vx = b.vx, vy = b.vy;
      const r = moveBody(b, b.vx * dt, b.vy * dt, this.staticSolids, e.flung ? 0.3 : 0, e.type !== 'flyer' && !e.flung && !e.hooked ? 9 : 0);
      b.onGround = r.hitY > 0;
      this.handleImpact(e, r, vx, vy);
    }
    for (const c of this.crates) {
      if (c.hang && !c.cut) { this.updateCage(c, dt); continue; }
      const b = c.body, vy = b.vy, vx0 = b.vx;
      const r = moveBody(b, b.vx * dt, b.vy * dt, this.staticSolids, 0.15);
      b.onGround = r.hitY > 0;
      if (r.hitY > 0 && vy > 200) { sfx.thud(vy * 0.6); this.particles.dust(b.x, b.y + 8, 4); }
      const cvin = Math.max(r.hitX ? Math.abs(vx0) : 0, r.hitY ? Math.abs(vy) : 0);
      if (r.hitX || r.hitY) {
        const box = r.hitX ? r.boxX : r.boxY;
        this.tryBreak(box, cvin, b.mass, b.x - (r.hitX || 0) * b.hw, b.y - (r.hitY || 0) * b.hh, r.hitX ? -r.hitX : 0, r.hitY ? -r.hitY : 0);
        if (c.cage && r.hitY > 0 && vy > 300) { this.particles.chunks(b.x, b.y + 8, 0, -1, ['#7a7282', '#3a3341', '#b6aebd'], 6, 140); sfx.clink(1); }
      }
      if ((r.hitX || r.hitY) && c.flung && cvin > 260) this.impacts.hit({ kind: 'env', x: b.x, y: b.y, nx: r.hitX ? -r.hitX : 0, ny: r.hitY ? -r.hitY : 0, speed: cvin, mass: 3, material: 'crate', target: c });
      if (c.cage && c.cut && b.vy > 150) this.cageCrush(c);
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
    if ((this.mode === 'keep' || this.mode === 'explore')) { if (this.director) this.director.update(dt); } else this.waves.update(dt);
    for (const b of this.breakables) b.shake = Math.max(0, b.shake - dt);
    for (const k of Object.keys(this.doorFx)) this.doorFx[k] = Math.max(0, this.doorFx[k] - dt);
    this.impacts.step(dt);
    this.stepCorpses(dt);
    for (const m of this.markers) m.t -= dt;
    this.markers = this.markers.filter((m) => m.t > 0);
    for (const e of this.enemies) if (!e.dead && e.body.y > this.level.h + 200) { e.dead = true; this.chain.onEntityRemoved(e); }
    for (let i = this.enemies.length - 1; i >= 0; i--) if (this.enemies[i].dead) this.enemies.splice(i, 1);
  }

  handleImpact(e, r, vx, vy) {
    if (!r.hitX && !r.hitY) return;
    e.onImpact(r, vx);
    const vin = Math.max(r.hitX ? Math.abs(vx) : 0, r.hitY ? Math.abs(vy) : 0);
    if (e.flung || (e.type === 'brute' && e.state === 'charge')) {
      const box = Math.abs(r.hitX ? vx : 0) >= Math.abs(r.hitY ? vy : 0) ? r.boxX || r.boxY : r.boxY || r.boxX;
      this.tryBreak(box, vin, e.body.mass, e.body.x - (r.hitX || 0) * e.body.hw, e.body.y - (r.hitY || 0) * e.body.hh, r.hitX ? -r.hitX : 0, r.hitY ? -r.hitY : 0);
    }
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
  // ONLY COLLISIONS HURT: the scythe itself (slice, stab) and the chain's
  // whip deal no damage. They still knock back, stun, interrupt and give full
  // feedback; the damage comes when what you moved hits stone, spikes or another body.
  damage(e, dmg, x, y, dx, dy, kind, meta = {}) {
    const harmless = kind === 'slice' || kind === 'stab' || kind === 'whip';
    if (e.dead || (!harmless && dmg < 0.5)) return;
    // blood: every real hit bleeds, scaled by the damage; blunt force (the Mauler, slams,
    // bodies smashed into stone) bursts it out in fat drops
    const blunt = kind === 'smash' || kind === 'slam' || kind === 'wall' || kind === 'impact' || kind === 'dive' || kind === 'body' || kind === 'whiplash' || (meta.source === 'chain' && this.head === 'mauler');
    { const n = Math.round(Math.min(40, 4 + dmg * (blunt ? 1.4 : 0.7)) * CFG.fxDebris), sp = blunt ? 240 : 170;
      this.particles.blood(x, y, dx || 0, (dy || 0) - 0.3, harmless && dmg < 3 ? Math.ceil(n * 0.4) : n, sp, blunt);
      if (blunt && dmg > 8) { this.hitstop.add(0.035 * CFG.hitStop); this.camera.shake(0.12); }
      e.lastBlunt = blunt; e.lastHitDir = { x: dx || 0, y: dy || 0 }; }
    if (harmless) { e.flash = 0.08; e.interrupt(); this.impacts.hit({ kind, x, y, nx: dx, ny: dy, speed: meta.speed, mass: e.body.mass, moverMass: meta.moverMass, dmg: Math.min(dmg, 30), target: e, source: meta.source, colors: e.colors }); return; }
    e.hp -= dmg;
    e.flash = 0.1;
    e.hurtT = 0.22;
    this.events.push({ t: this.time, type: e.type, kind, dmg: Math.round(dmg), hp: Math.round(e.hp) });
    if (this.events.length > 50) this.events.shift();
    const ik = kind === 'impact' ? 'env' : kind;
    this.impacts.hit({ kind: ik, x, y, nx: dx, ny: dy, speed: meta.speed, mass: e.body.mass, moverMass: meta.moverMass,
      dmg, target: e, source: meta.source, material: meta.material, colors: e.colors });
    if (this.debug) this.markers.push({ kind: 'dmg', x, y: y - 6, v: Math.round(dmg), t: 0.8 });
    if (dmg >= (e.type === 'brute' ? 14 : 3)) e.interrupt();
    if (e.hp <= 0) this.kill(e);
  }

  // The chasm under the bridge: falling in costs a heart and puts you back on
  // the last firm ground you stood on; an enemy flung in is gone.
  checkVoid() {
    const L = this.level, hb = this.hero.body;
    if (!L.voidY) return;
    if (hb.onGround && !this.hero.dead && this.solidAt(hb.x - 7, hb.y + hb.hh + 3) && this.solidAt(hb.x + 7, hb.y + hb.hh + 3)) this.safeSpot = { x: hb.x, y: hb.y };
    for (const e of this.enemies) if (!e.dead && !e.aquatic && e.body.y > L.voidY) { this.kill(e); this.particles.spray(e.body.x, L.voidY, 0, -1, 10, 140); }
    if (hb.y > L.voidY && !this.hero.dead) {
      this.hero.inv = 0;
      this.hero.hurt(1, 0);
      if (this.hero.dead) return;
      const s = this.safeSpot || L.spawn;
      hb.x = s.x; hb.y = s.y; hb.vx = 0; hb.vy = 0;
      this.chain.reset();
      this.camera.snap(this);
    }
  }

  kill(e) {
    if (e.dead) return;
    e.dead = true;
    this.releaseToken(e);
    const b = e.body;
    // the death itself: a burst of blood out of the body, gibs, and on a blunt kill a
    // crushing beat (longer hit-stop, a hard shake, the body flattened)
    { const blunt = !!e.lastBlunt, big = e.body.mass > 3, d = e.lastHitDir || { x: 0, y: -1 };
      const n = Math.round((blunt ? 70 : 40) * (big ? 1.5 : 1) * CFG.fxDebris);
      this.particles.blood(b.x, b.y, d.x, d.y - 0.4, n, blunt ? 300 : 210, true);
      this.particles.blood(b.x, b.y - 2, 0, -1, Math.round(n * 0.4), 160, blunt);
      this.particles.chunks(b.x, b.y, d.x, d.y - 0.5, ['#7a0c12', '#4a060a', '#b8a8a0', ...e.colors.slice(0, 2)], Math.round((blunt ? 14 : 7) * CFG.fxDebris), blunt ? 260 : 170);
      if (blunt) { this.hitstop.add(0.09 * CFG.hitStop); this.camera.shake(big ? 0.55 : 0.4); sfx.thud(big ? 520 : 360); }
      e.crushed = blunt && Math.random() < 0.85; }
    // a beaten creature of the open world: drop what it carried, and a unique one stays beaten
    if (e.drops) {
      // over water, what it carried washes up on the nearest dry ground
      let dx = b.x, dy = b.y - 8;
      if (this.level.voidY && b.y > this.level.voidY - 24) {
        const S = this.level.voidY;
        let best = null;
        for (let k = 0; k <= 320 && !best; k += 8) for (const sx of [b.x - k, b.x + k]) {
          for (let y = S - 160; y < S - 2; y += 4) if (this.solidAt(sx, y)) { if (!this.solidAt(sx, y - 6)) best = { x: sx, y: y - 14 }; break; }
          if (best) break;
        }
        if (best) { dx = best.x; dy = best.y; }
      }
      this.dropAbility(e.drops, dx, dy);
    }
    if (e.unique && e.foe !== undefined) {
      try { const k = 'chaingame.beaten.' + this.level.biome, a = JSON.parse(localStorage.getItem(k) || '[]'); if (!a.includes(e.foe)) a.push(e.foe); localStorage.setItem(k, JSON.stringify(a)); } catch (er) { /* ignore */ }
      this.flash(e.look === 'widow' ? 'THE HANGING WIDOW' : e.look.toUpperCase(), 'falls', 2.4);
    }
    const big = e.type === 'brute';
    // death plays out: the body is thrown, topples and breaks apart (see stepCorpses)
    this.corpses.push({ e, t: 0, side: sign(b.vx) || -e.facing, spin: 0 });
    b.vy = Math.min(b.vy, -120); b.vx = b.vx * 0.6 + (sign(b.vx) || -e.facing) * 40;
    this.particles.chunks(b.x, b.y, b.vx, b.vy - 100, e.colors, Math.round((big ? 10 : 5) * CFG.fxDebris), big ? 200 : 150);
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

  spikeCheck() { for (const s of this.spikes) this.spikeCheckOne(s); }
  spikeCheckOne(s) {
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
    if ((this.mode === 'keep' || this.mode === 'explore')) return;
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
