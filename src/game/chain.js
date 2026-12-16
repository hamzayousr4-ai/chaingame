// THE CHAIN.
//
// Two layers of simulation work together:
//
// 1. The rope constraint (this is what moves things). A chain has two ends.
//    Each end is either a free point (the scythe head, or the thrown hand-end
//    during a tether), a dynamic body (hero, enemy, crate) or a static anchor
//    (iron ring). Between the ends the chain can wrap around static corners
//    ("pivots"). The constraint keeps the total path length <= this.len and
//    splits every correction by inverse mass, so:
//      ring (mass inf) + hero  -> hero swings around the ring
//      grunt (1) + hero (3)    -> grunt moves 75% of the way
//      brute (7) + hero (3)    -> hero moves 70% of the way
//    Corrections are applied as position change AND velocity change, so
//    momentum carries: a yanked grunt that flies past you is caught by the
//    chain and swings around you like a flail.
//
// 2. The links (what you see). ~24 Verlet particles pinned between the two
//    ends, with gravity, one-sided distance constraints and world collision,
//    so a slack chain sags, drapes over the pillar and pools on the ground.
//    As the rope goes taut the links are pulled onto the exact rope path so
//    what you see is what the physics is doing.

import { CFG, HEADS } from './config.js';
import { Body } from '../physics/body.js';
import { moveBody, raycast, pointInBoxes, segCircle } from '../physics/collide.js';
import { norm, cross, clamp, smoothstep, angleDiff } from '../core/math.js';
import { sfx } from '../core/audio.js';

const LINKS = 24;          // total link particles incl. both ends
const MAX_CORR = 10;       // px per step, keeps big corrections stable

export class Chain {
  constructor(world) {
    this.world = world;
    this.head = new Body(0, 0, 4, 4, CFG.chainWeight);
    this.tail = new Body(0, 0, 4, 4, 0.6);
    this.state = 'stowed';
    this.len = CFG.stowLength;
    this.pathLen = 0;
    this.pivots = [];
    this.a = null;  // head end
    this.b = null;  // hand end
    this.age = 0;
    this.yankCD = 0;
    this.tetherTimer = 0;
    this.tetherTarget = 0;
    this.wasTaut = false;
    this.lx = new Float32Array(LINKS); this.ly = new Float32Array(LINKS);
    this.ox = new Float32Array(LINKS); this.oy = new Float32Array(LINKS);
    this.bladeFlip = 1;
    this.lastSlice = 0;
  }

  reset() {
    const h = this.world.hero.hand();
    this.head.x = h.x; this.head.y = h.y + 10; this.head.vx = 0; this.head.vy = 0;
    this.a = { kind: 'free', body: this.head };
    this.b = { kind: 'hero', body: this.world.hero.body };
    this.state = 'stowed';
    this.len = CFG.stowLength;
    this.pivots = [];
    for (let i = 0; i < LINKS; i++) { this.lx[i] = this.ox[i] = h.x; this.ly[i] = this.oy[i] = h.y + i; }
  }

  // ---------- end helpers ----------
  endPos(e) {
    if (e.kind === 'hero') return this.world.hero.hand();
    if (e.kind === 'static') return { x: e.x, y: e.y };
    if (e.kind === 'body') return { x: e.body.x + e.ox, y: e.body.y + e.oy };
    return { x: e.body.x, y: e.body.y };
  }
  endW(e) {
    if (e.kind === 'static') return 0;
    if (e.kind === 'hero' && (this.state === 'stowed' || this.state === 'retract')) return 0; // hero reels the chain in
    if (e.kind === 'hero' && this.state === 'out' && e.body.onGround) return e.body.invMass * 0.25; // planted feet
    // hooked enemies are easy to swing: in this game the swing is the attack
    if (e.kind === 'body' && e.ref && e.ref.type) return e.body.invMass * CFG.hookedLightness;
    return e.body.invMass;
  }
  applyEnd(e, dx, dy, dt) {
    if (e.kind === 'static' || (dx === 0 && dy === 0)) return 0;
    const b = e.body;
    const x0 = b.x, y0 = b.y;
    moveBody(b, dx, dy, this.world.solidsFor(b, e.ref));
    if (e.ref && e.ref.syncBox) e.ref.syncBox();
    const mx = b.x - x0, my = b.y - y0;
    b.vx += mx / dt; b.vy += my / dt;
    return Math.hypot(mx, my) / dt;
  }
  points() {
    return [this.endPos(this.a), ...this.pivots, this.endPos(this.b)];
  }
  measure(pts) {
    let L = 0;
    for (let i = 0; i < pts.length - 1; i++) L += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    return L;
  }
  // Point the hero swings around (first point on the chain from the hero).
  heroPivot() {
    const pts = this.points();
    return pts[pts.length - 2];
  }
  get heroAttached() { return this.b && this.b.kind === 'hero'; }
  get hookedTo() { return this.state === 'hooked' ? this.a.ref : null; }

  detachEnd(e) {
    if (e && e.kind === 'body' && e.ref && e.ref.hooked > 0) e.ref.hooked--;
  }

  // The chain has to come most of the way home before it can be thrown again.
  canRelaunch() {
    if ((this.sinceLaunch ?? 99) < CFG.throwCooldown) return false;
    if (this.state === 'stowed') return true;
    return this.state === 'retract' && this.len <= Math.max(CFG.stowLength + 6, CFG.chainLength * CFG.relaunchAt);
  }

  // ---------- actions ----------
  launch(aim) {
    const hero = this.world.hero, h = hero.hand();
    this.detachEnd(this.a);
    const hb = hero.body;
    let sx = h.x + aim.x * 4, sy = h.y + aim.y * 4;
    if (pointInBoxes(sx, sy, this.world.staticSolids)) { sx = h.x; sy = h.y; }
    this.head.x = sx; this.head.y = sy;
    this.head.vx = aim.x * CFG.launchSpeed + hb.vx * 0.5;
    this.head.vy = aim.y * CFG.launchSpeed + hb.vy * 0.5;
    this.a = { kind: 'free', body: this.head };
    this.b = { kind: 'hero', body: hb };
    this.pivots = [];
    this.state = 'out';
    hero.throwPose = 0.14;
    this.launchId = (this.launchId || 0) + 1;
    this.sinceLaunch = 0;
    this.outTime = 0;
    this.flight = true;   // first straight throw: hooks what it hits instead of slicing
    // what you aimed at: an enemy or crate you pointed at past a ring isn't stolen by the ring
    const t = this.world.aimTarget();
    this.intended = t ? t.ref : null;
    this.age = 0;
    this.len = 4;
    sfx.whoosh(650);
    sfx.clink(0.6);
  }

  freeHead() {
    // Turn the head end back into a free point where it is now.
    if (this.a.kind !== 'free') {
      const p = this.endPos(this.a);
      this.head.x = p.x; this.head.y = p.y;
      if (this.a.kind === 'body') { this.head.vx = this.a.body.vx; this.head.vy = this.a.body.vy; }
      else { this.head.vx = 0; this.head.vy = 0; }
      if (pointInBoxes(this.head.x, this.head.y, this.world.staticSolids)) {
        const h = this.world.hero.hand(); this.head.x = h.x; this.head.y = h.y;
      }
      this.detachEnd(this.a);
      this.a = { kind: 'free', body: this.head };
    }
  }

  retract() {
    this.freeHead();
    this.state = 'retract';
  }

  release() {
    if (this.state !== 'hooked') return;
    sfx.release();
    this.retract();
  }

  // Drive a spike into stone at (x, y), facing out along (nx, ny). One at a time:
  // a new spike pulls the old one out.
  plant(x, y, nx, ny) {
    const w = this.world;
    w.rings = w.rings.filter((q) => !q.plant);
    const p = { x: x + nx * 1, y: y + ny * 1, r: 3, kind: 'ring', plant: true, nx, ny, t: 0 };
    // bitten into cracked bark: the anchor remembers it, so a yank can tear it out (Rend)
    if (this._plantBox && this._plantBox.mat === 'cracked') p.crack = this._plantBox;
    w.rings.push(p);
    this.hook(p);
    sfx.stone(420); sfx.clink(1);
    w.particles.chunks(x, y, nx, ny, ['#7c6479', '#5f4b63', '#a8909f'], 5, 120);
    w.camera.kick(-nx, -ny, 1);
    if (w.director) w.director.event('plant');
  }

  hook(target) {
    const pts = this.points();
    if (target.kind === 'ring') {
      this.a = { kind: 'static', x: target.x, y: target.y, ref: target };
    } else {
      const b = target.body;
      const ox = clamp(this.head.x - b.x, -b.hw + 1, b.hw - 1);
      const oy = clamp(this.head.y - b.y, -b.hh + 1, b.hh - 1);
      this.a = { kind: 'body', body: b, ref: target, ox, oy };
      target.hooked = (target.hooked || 0) + 1;
      if (target.kind === 'crate') {
        const k = this.head.mass / b.mass * 0.6;
        b.vx += this.head.vx * k; b.vy += this.head.vy * k;
      }
    }
    this.state = 'hooked';
    // allow a little over (wrapped paths) and ease it back in solve(), never snap
    this.len = clamp(this.measure(this.points()), 12, CFG.chainLength * 1.3);
    const w = this.world;
    w.impacts.hit({ kind: 'hook', x: this.head.x, y: this.head.y, nx: this.head.vx, ny: this.head.vy, speed: this.head.speed(), mass: target.body ? target.body.mass : 99, target: target.body ? target : null, source: 'chain' });
    w.particles.sparks(this.head.x, this.head.y, -this.head.vx, -this.head.vy, 5, 160);
    // a clear "got it": the target flashes and a body hook sounds heavier than a ring
    if (target.body) { target.flash = Math.max(target.flash || 0, 0.06); sfx.hookBody(); if (target.kind !== 'crate' && w.director) w.director.event('hookEnemy'); }
    else sfx.hook();
    w.particles.flash(this.head.x, this.head.y, 2);
    void pts;
  }

  yank() {
    if (this.yankCD > 0) return;
    const w = this.world, hero = w.hero, hb = hero.body;
    // REND: the blade is bitten into cracked bark. With the ability, a yank tears the
    // bark out toward you; without it, the bark holds and only shakes
    if (this.state === 'hooked' && this.a.ref && this.a.ref.crack && !this.a.ref.crack.broken) {
      const crack = this.a.ref.crack;
      this.yankCD = CFG.yankCooldown; hero.yankPose = 0.18;
      if (w.abilities.rend) {
        const d = norm(hb.x - this.head.x, hb.y - this.head.y);
        w.breakWall(crack, this.head.x, this.head.y, -d.x, -d.y, 2000);
        w.hitstop.add(0.08 * CFG.hitStop);
        w.particles.sparks(this.head.x, this.head.y, d.x, d.y, 16, 260);
        this.release();
        hb.vx += d.x * 120; hb.vy += d.y * 60 - 60;
        sfx.yank(true);
      } else {
        crack.shake = 0.25; sfx.thud(320); sfx.yank(false);
        w.camera.shake(0.12);
        if (!w.rendHinted) { w.rendHinted = true; w.flash('', 'The bark holds. Something stronger could tear it.', 2.6); }
      }
      return;
    }
    // yanking a Chainbreaker that's hauling on the chain tears it loose (then the yank flings it)
    if (this.state === 'hooked' && this.a.ref && this.a.ref.breaker) this.a.ref.loseGrip();
    // yanking a hanging cage snaps its chain: it drops toward you
    if (this.state === 'hooked' && this.a.ref && this.a.ref.hang && !this.a.ref.cut) {
      const c = this.a.ref;
      w.cutCage(c, Math.sign(hb.x - c.body.x) * 140);
      c.body.vy = -60;
      hero.yankPose = 0.16; this.yankCD = CFG.yankCooldown;
      sfx.yank(false);
      return;
    }
    if (this.state === 'hooked' || this.state === 'out') hero.yankPose = 0.16;
    const Y = CFG.yankStrength * (w.yankMul || 1);
    if (this.state === 'hooked') {
      this.yankCD = CFG.yankCooldown;
      const pts = this.points();
      const A = pts[0], B = pts[pts.length - 1];
      const toPivot = norm(pts[pts.length - 2].x - B.x, pts[pts.length - 2].y - B.y);
      const toHero = norm(pts[1].x - A.x, pts[1].y - A.y);
      if (this.a.kind === 'static') {
        // Anchored: a yank at the peak of a swing launches you.
        const peak = !hb.onGround && hb.speed() < 175 && this.pathLen > this.len * 0.8;
        if (peak) {
          const fwd = hero.swingDir || hero.facing;
          const d = norm(toPivot.x * 0.55 + fwd * 0.75, toPivot.y * 0.55 - 0.6);
          hb.vx = d.x * Y * 1.45; hb.vy = d.y * Y * 1.45;
          this.release();
          w.particles.sparks(B.x, B.y, -d.x, -d.y, 14, 280);
          w.particles.ring(B.x, B.y);
          w.hitstop.add(0.05 * CFG.hitStop);
          w.camera.shake(0.25);
          sfx.yank(true);
          hero.launchGlow = 0.35;
          return;
        }
        hb.vx += toPivot.x * Y * 0.8; hb.vy += toPivot.y * Y * 0.8 - 60;
        sfx.yank(false);
        w.camera.shake(0.1);
        return;
      }
      // Body on the end: split the tug by inverse mass.
      const t = this.a.body;
      const wT = t.invMass, wH = hb.invMass, W = wT + wH;
      const V = Y * 1.3;
      const dT = norm(toHero.x, toHero.y - 0.35);
      const dH = norm(toPivot.x, toPivot.y - 0.25);
      t.vx += dT.x * V * wT / W; t.vy += dT.y * V * wT / W;
      hb.vx += dH.x * V * wH / W; hb.vy += dH.y * V * wH / W;
      if (wH / W > 0.5) hb.onGround = false;
      const ent = this.a.ref;
      if (ent && ent.kind !== 'crate') { ent.flung = true; ent.stun = Math.max(ent.stun || 0, 0.45); }
      if (ent && ent.kind === 'crate') ent.flung = true;
      w.particles.sparks(A.x, A.y, dT.x, dT.y, 8, 220);
      w.camera.shake(0.18);
      w.hitstop.add(0.03 * CFG.hitStop);
      sfx.yank(false);
    } else if (this.state === 'out') {
      // Free head: whip it back down the chain.
      this.yankCD = CFG.yankCooldown;
      const pts = this.points();
      const d = norm(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.head.vx += d.x * Y * 1.2; this.head.vy += d.y * Y * 1.2;
      this.flight = false;
      sfx.yank(false);
    }
  }

  startTether(aim) {
    if (this.state !== 'hooked') return;
    const hero = this.world.hero, h = hero.hand();
    this.tail.x = h.x; this.tail.y = h.y;
    this.tail.vx = aim.x * CFG.launchSpeed + hero.body.vx * 0.3;
    this.tail.vy = aim.y * CFG.launchSpeed + hero.body.vy * 0.3;
    this.b = { kind: 'free', body: this.tail };
    this.state = 'tetherOut';
    this.age = 0;
    this.len = CFG.chainLength;
    sfx.whoosh(700);
  }

  attachTail(target) {
    if (target.kind === 'ring') this.b = { kind: 'static', x: target.x, y: target.y, ref: target };
    else {
      const b = target.body;
      this.b = { kind: 'body', body: b, ref: target,
        ox: clamp(this.tail.x - b.x, -b.hw + 1, b.hw - 1), oy: clamp(this.tail.y - b.y, -b.hh + 1, b.hh - 1) };
      target.hooked = (target.hooked || 0) + 1;
    }
    this.state = 'tethered';
    this.len = Math.min(CFG.chainLength, this.measure(this.points()));
    // anchor tether = leash (take up slack only); body-to-body = winch them together
    const anchoredTether = this.a.kind === 'static' || this.b.kind === 'static';
    this.tetherTarget = Math.max(12, this.len * (anchoredTether ? 0.97 : CFG.tetherTighten));
    this.tetherTimer = CFG.tetherTime;
    const w = this.world;
    w.particles.sparks(this.tail.x, this.tail.y, -this.tail.vx, -this.tail.vy, 10, 200);
    w.hitstop.add(0.04 * CFG.hitStop);
    w.camera.shake(0.18);
    sfx.tether();
    sfx.hook();
  }

  endTether() {
    if (this.state !== 'tethered' && this.state !== 'tetherOut') return;
    // Whichever end is further from the hero becomes the head that flies home.
    const hero = this.world.hero, h = hero.hand();
    const pa = this.endPos(this.a), pb = this.endPos(this.b);
    const useB = Math.hypot(pb.x - h.x, pb.y - h.y) > Math.hypot(pa.x - h.x, pa.y - h.y);
    const far = useB ? pb : pa;
    this.detachEnd(this.a); this.detachEnd(this.b);
    this.head.x = far.x; this.head.y = far.y; this.head.vx = 0; this.head.vy = 0;
    if (pointInBoxes(far.x, far.y, this.world.staticSolids)) { this.head.x = h.x; this.head.y = h.y; }
    this.a = { kind: 'free', body: this.head };
    this.b = { kind: 'hero', body: hero.body };
    this.pivots = [];
    this.len = Math.hypot(this.head.x - h.x, this.head.y - h.y);
    this.state = 'retract';
  }

  onEntityRemoved(ent) {
    const isA = this.a && this.a.ref === ent, isB = this.b && this.b.ref === ent;
    if (!isA && !isB) return;
    if (this.state === 'tethered' || this.state === 'tetherOut') {
      if (isA) { this.a = { kind: 'static', x: ent.body.x, y: ent.body.y }; }
      if (isB) { this.b = { kind: 'static', x: ent.body.x, y: ent.body.y }; }
      this.endTether();
    } else if (isA) {
      this.head.x = ent.body.x; this.head.y = ent.body.y;
      this.head.vx = ent.body.vx * 0.5; this.head.vy = ent.body.vy * 0.5;
      this.a = { kind: 'free', body: this.head };
      this.state = 'retract';
    }
  }

  // Recoil: the chain jolts back from what it struck. Links near the head get
  // a backward kick and an alternating sideways kink (Verlet: offset the old
  // position), and flash bright for a couple of frames.
  recoil(I, nx, ny) {
    const k = CFG.fxRecoil * (2 + 7 * I);
    const px = -ny, py = nx;
    for (let i = 1; i < Math.min(11, this.lx.length - 1); i++) {
      const f = (1 - i / 11) * k;
      const side = (i % 2 ? 1 : -1) * 0.6;
      this.ox[i] = this.lx[i] + nx * f * 0.8 - px * f * side;
      this.oy[i] = this.ly[i] + ny * f * 0.8 - py * f * side;
    }
    this.flashT = 0.07 + 0.05 * I;
    this.recoilKick = { x: -nx * (1 + 2 * I), y: -ny * (1 + 2 * I), t: 0.06 };
  }

  // ---------- per-step ----------
  // Phase 1: read input, apply forces to free ends.
  control(dt, input, aim) {
    this.yankCD = Math.max(0, this.yankCD - dt);
    this.flashT = Math.max(0, (this.flashT || 0) - dt);
    if (this.recoilKick) { this.recoilKick.t -= dt; if (this.recoilKick.t <= 0) this.recoilKick = null; }
    this.age += dt;
    this.sinceLaunch = (this.sinceLaunch ?? 99) + dt;
    if (this.state === 'out' || this.state === 'hooked') this.outTime = (this.outTime || 0) + dt;
    const st = this.state;
    const held = input.held;

    // launch is buffered: a press while the chain is still coming home fires as soon as it can
    if (input.pressed.launch) {
      if (st === 'tethered' || st === 'tetherOut') this.endTether();
      else this.launchBuffer = 0.15;
    }
    this.launchBuffer = Math.max(0, (this.launchBuffer || 0) - dt);
    if (this.launchBuffer > 0 && held.launch && this.canRelaunch()) {
      this.launchBuffer = 0;
      this.launch(aim);
    }
    if (!held.launch) {
      if (this.state === 'out' && this.age > 0.06) this.retract();
      else if (this.state === 'hooked') this.release();
    }
    if (!held.reel) this.zipT = 0;
    if (input.pressed.reel && (this.state === 'tethered' || this.state === 'tetherOut')) this.endTether();
    if (held.reel) {
      if (this.state === 'hooked') {
        const hero = this.world.hero, hb = hero.body;
        const anchored = this.a.kind === 'static' && this.heroAttached;
        const zip = anchored && !hb.onGround;
        const before = this.len;
        // can't reel past a corner the chain is wrapped on
        const hh = hero.hand(), pv = this.heroPivot();
        const minLen = this.pivots.length ? this.pathLen - Math.hypot(hh.x - pv.x, hh.y - pv.y) + 14 : 14;
        // zip: reeling to an anchor in the air is fast, and gets faster as it goes
        this.zipT = zip ? (this.zipT || 0) + dt : 0;
        const ramp = (HEADS[this.world.head] || HEADS.scythe).zipRamp !== false;
        const zipK = zip ? (ramp ? 2 + 2.2 * Math.min(1, this.zipT / 0.22) : 1) : 1;
        this.len = Math.max(minLen, this.len - CFG.reelSpeed * zipK * dt);
        if (zip && this.zipT > 0.08 && Math.random() < dt * 40) this.world.particles.dust(hb.x, hb.y, 1, 30);
        if (anchored && before > this.len && this.pathLen >= before * 0.97) {
          // shorter radius, same angular momentum: reeling in mid-swing speeds you up
          const p = this.heroPivot();
          const r = norm(hb.x - p.x, hb.y - p.y);
          const tx = -r.y, ty = r.x;
          const vt = hb.vx * tx + hb.vy * ty;
          const k = (Math.min(1.03, before / this.len) - 1) * 0.3; // a third of true angular-momentum gain
          hb.vx += tx * vt * k; hb.vy += ty * vt * k;
        }
        if (anchored && this.len <= 20 && this.pivots.length === 0) {
          // arrive at the anchor: vault up and over it
          this.release();
          hb.vy = Math.min(hb.vy, -340);
          const sp = Math.hypot(hb.vx, hb.vy);
          if (sp > 430) { hb.vx *= 430 / sp; hb.vy *= 430 / sp; }
          this.zipT = 0; hero.launchGlow = 0.3;
          this.world.particles.sparks(hb.x, hb.y - 6, 0, -1, 6, 160);
          sfx.yank(true);
          hero.squash = -0.18;
        }
      } else if (this.state === 'out') this.retract();
    }
    if (input.pressed.yank) this.yank();
    if (input.pressed.tether && this.world.abilities.tether) this.startTether(aim);
    else if (input.pressed.tether) this.world.lockedTether = 1.2;

    // Whirl: holding the chain out, the head follows your aim. It matches the
    // speed you sweep the aim at (flick = whip) and springs toward where you
    // point when you hold still.
    const aimA = Math.atan2(aim.y, aim.x);
    const aimW = this.prevAim === undefined ? 0 : clamp(angleDiff(this.prevAim, aimA) / dt, -22, 22);
    this.prevAim = aimA;
    this.aimW = (this.aimW || 0) * 0.7 + aimW * 0.3;
    if (this.state === 'out' && held.launch && this.age > 0.1) {
      const h = this.world.hero.hand();
      const rx = this.head.x - h.x, ry = this.head.y - h.y;
      const r = Math.hypot(rx, ry);
      if (r > 16) {
        const cur = Math.atan2(ry, rx);
        const d = angleDiff(cur, aimA);
        const tx = -ry / r, ty = rx / r;
        const vt = this.head.vx * tx + this.head.vy * ty;
        const want = clamp((this.aimW * 1.15 + d * 5) * r, -1000, 1000);
        const maxA = CFG.swingForce * 1.8;
        const acc = clamp((want - vt) * 9, -maxA, maxA);
        this.head.vx += tx * acc * dt;
        this.head.vy += ty * acc * dt;
      }
    }

    // Free ends feel gravity and a little air drag.
    if (this.a.kind === 'free') {
      this.head.setMass(CFG.chainWeight);
      // a thrown head flies nearly straight (so the aim line tells the truth)
      this.head.vy += CFG.gravity * (this.state === 'out' && this.flight ? 0.2 : 1) * dt;
      const drag = 1 - 0.12 * dt;
      this.head.vx *= drag; this.head.vy *= drag;
      const s = this.head.speed();
      if (s > 1100) { this.head.vx *= 1100 / s; this.head.vy *= 1100 / s; }
    }
    if (this.b.kind === 'free') this.tail.vy += CFG.gravity * (this.age < 0.3 ? 0.2 : 1) * dt;
  }

  // Phase 2: move free ends with world collision.
  integrate(dt) {
    const w = this.world;
    // safety: a stowed or returning chain whose head got caught far from the
    // hand (a gate slammed between them, a respawn) snaps back to the hand
    if ((this.state === 'stowed' || this.state === 'retract') && this.a.kind === 'free') {
      const h = w.hero.hand();
      if (Math.hypot(this.head.x - h.x, this.head.y - h.y) > CFG.chainLength * 1.4) this.reset();
    }
    for (const [end, body] of [[this.a, this.head], [this.b, this.tail]]) {
      if (end.kind !== 'free') continue;
      const vBefore = body.speed();
      const r = moveBody(body, body.vx * dt, body.vy * dt, w.staticSolids, 0.3);
      body.onGround = r.hitY > 0;
      // PLANTED ANCHORS: a throw that bites into stone drives an iron spike there,
      // which holds like a ring: swing from it, tether things to it
      if (end === this.a && this.state === 'out' && this.flight && (r.hitX || r.hitY)) {
        const box = r.hitX ? r.boxX : r.boxY;
        const vin0 = Math.max(Math.abs(r.vx), Math.abs(r.vy));
        if (box && box.mat !== 'bound' && box.mat !== 'gate' && vin0 > 200) { this._plantBox = box; this.plant(body.x, body.y, r.hitX ? -r.hitX : 0, r.hitY ? -r.hitY : 0); this._plantBox = null; continue; }
      }
      if (r.hitX || r.hitY) {
        const vin = Math.max(Math.abs(r.vx), Math.abs(r.vy));
        if (vin > 120) {
          sfx.clink(Math.min(1, vin / 500));
          if (vin > 260) w.particles.sparks(body.x, body.y, -r.hitX || 0, -r.hitY || -1, 4, 140);
        }
        body.lastHitStatic = vin;
        if (r.hitY > 0) body.vx *= 0.75;
      } else body.lastHitStatic = 0;
      if (body.onGround) body.vx *= (1 - 6 * dt);
      void vBefore;
    }
    // A hooked head rides along with its target.
    if (this.a.kind !== 'free') { const p = this.endPos(this.a); this.head.x = p.x; this.head.y = p.y; }
  }

  // Phase 3: rope length rules, wrapping, constraint, contacts.
  solve(dt) {
    const pts0 = this.points();
    const path0 = this.measure(pts0);
    const st = this.state;
    if (st === 'out') {
      if (this.flight) this.len = clamp(Math.max(this.len, path0), 4, CFG.chainLength);
      // whirling: gather slack when the head comes in, pay out when it pulls taut
      else this.len = clamp(Math.min(this.len, path0 + 3) + 260 * dt, 30, CFG.chainLength);
      if (this.flight && (path0 >= CFG.chainLength - 1 || this.age > 0.45)) this.flight = false;
    }
    else if (st === 'retract') {
      this.len = Math.max(CFG.stowLength, Math.min(this.len, path0 + 2) - CFG.retractSpeed * dt);
      if (this.len <= CFG.stowLength + 0.5 && path0 < CFG.stowLength + 8) { this.state = 'stowed'; this.pivots = []; }
    } else if (st === 'stowed') this.len = CFG.stowLength;
    else if (st === 'tethered') {
      this.len = Math.max(this.tetherTarget, this.len - 320 * dt);
      this.tetherTimer -= dt;
      if (this.tetherTimer <= 0) { this.endTether(); return; }
    } else if (st === 'hooked' && this.len > CFG.chainLength) this.len = Math.max(CFG.chainLength, this.len - 300 * dt);

    this.updateWrap();

    // relative stretch speed before solving, for the "taut snap" feel
    const pts = this.points();
    const A = pts[0], B = pts[pts.length - 1];
    const nA = norm(A.x - pts[1].x, A.y - pts[1].y);
    const nB = norm(B.x - pts[pts.length - 2].x, B.y - pts[pts.length - 2].y);
    const vA = this.endVel(this.a), vB = this.endVel(this.b);
    const sep = vA.x * nA.x + vA.y * nA.y + vB.x * nB.x + vB.y * nB.y;

    let taut = false, dvA = 0, dvB = 0;
    for (let it = 0; it < 2; it++) {
      const r = this.solveOnce(dt);
      if (r) { taut = true; dvA = Math.max(dvA, r.dvA); dvB = Math.max(dvB, r.dvB); }
    }
    this.pathLen = this.measure(this.points());

    if (taut && !this.wasTaut && sep > 160 && st !== 'stowed' && st !== 'retract') {
      sfx.taut(sep);
      this.world.camera.shake(Math.min(0.25, sep / 2400));
      // a heavy chain jerking taut: a ripple down it, a kick of the view along the
      // rope, and on a hard snap a beat of hit-stop
      this.snapT = 0.2; this.snapAmp = Math.min(5, 1.5 + sep / 160);
      { const pv = this.heroPivot(), hh = this.world.hero.hand(), d = norm(pv.x - hh.x, pv.y - hh.y); this.world.camera.kick(d.x, d.y, Math.min(2, sep / 300)); }
      if (sep > 380) this.world.hitstop.add(0.025 * CFG.hitStop);
      const pv = this.heroPivot();
      if (sep > 300) this.world.particles.sparks(pv.x, pv.y, 0, -1, 3, 100);
    }
    this.wasTaut = taut;

    // Tether / anchor snaps hurt: speed AWAY from the anchor that the chain
    // kills (a charge, a fling) becomes damage. The chain's own pull doesn't.
    const anchored = st === 'tethered' || (st === 'hooked' && this.a.kind === 'static');
    if (anchored && taut) {
      const radA = vA.x * nA.x + vA.y * nA.y, radB = vB.x * nB.x + vB.y * nB.y;
      if (this.a.kind === 'body' && radA > CFG.whiplashThreshold) this.world.whiplash(this.a.ref, radA);
      if (this.b.kind === 'body' && radB > CFG.whiplashThreshold) this.world.whiplash(this.b.ref, radB);
    }
    void dvA; void dvB;

    this.contacts(dt);
  }

  endVel(e) {
    if (e.kind === 'static') return { x: 0, y: 0 };
    return { x: e.body.vx, y: e.body.vy };
  }

  solveOnce(dt) {
    const pts = this.points();
    const path = this.measure(pts);
    const C = path - this.len;
    if (C <= 0) return null;
    const A = pts[0], B = pts[pts.length - 1];
    const nA = norm(A.x - pts[1].x, A.y - pts[1].y);
    const nB = norm(B.x - pts[pts.length - 2].x, B.y - pts[pts.length - 2].y);
    const wA = this.endW(this.a), wB = this.endW(this.b);
    const W = wA + wB;
    if (W <= 0) return { dvA: 0, dvB: 0 };
    const c = Math.min(C, MAX_CORR);
    const dvA = this.applyEnd(this.a, -nA.x * c * wA / W, -nA.y * c * wA / W, dt);
    const dvB = this.applyEnd(this.b, -nB.x * c * wB / W, -nB.y * c * wB / W, dt);
    return { dvA, dvB };
  }

  // Wrap the rope around static corners, and unwrap when it swings back.
  updateWrap() {
    const solids = this.world.wrapSolids;
    const A = this.endPos(this.a), B = this.endPos(this.b);
    if (Math.hypot(A.x - B.x, A.y - B.y) < 4 && this.pivots.length === 0) return;

    const corner = (box, Q, E) => {
      const m = 1.5;
      const cs = [
        { x: box.x - m, y: box.y - m }, { x: box.x + box.w + m, y: box.y - m },
        { x: box.x - m, y: box.y + box.h + m }, { x: box.x + box.w + m, y: box.y + box.h + m },
      ];
      let best = null, bestL = Infinity;
      for (const c of cs) {
        if (raycast(Q.x, Q.y, c.x, c.y, solids) || raycast(c.x, c.y, E.x, E.y, solids)) continue;
        const L = Math.hypot(c.x - Q.x, c.y - Q.y) + Math.hypot(E.x - c.x, E.y - c.y);
        if (L < bestL) { bestL = L; best = c; }
      }
      return best;
    };

    // hand side
    for (let i = 0; i < 3 && this.pivots.length < 8; i++) {
      const Q = this.pivots.length ? this.pivots[this.pivots.length - 1] : A;
      const hit = raycast(Q.x, Q.y, B.x, B.y, solids);
      if (!hit) break;
      const c = corner(hit.box, Q, B);
      if (!c) break;
      c.s = Math.sign(cross(c.x - Q.x, c.y - Q.y, B.x - c.x, B.y - c.y));
      c.box = hit.box;
      this.pivots.push(c);
    }
    // head side
    for (let i = 0; i < 3 && this.pivots.length < 8; i++) {
      const R = this.pivots.length ? this.pivots[0] : B;
      const hit = raycast(A.x, A.y, R.x, R.y, solids);
      if (!hit) break;
      const c = corner(hit.box, A, R);
      if (!c) break;
      c.s = Math.sign(cross(c.x - A.x, c.y - A.y, R.x - c.x, R.y - c.y));
      c.box = hit.box;
      this.pivots.unshift(c);
    }
    // unwrap hand side
    while (this.pivots.length) {
      const n = this.pivots.length;
      const P = this.pivots[n - 1], Q = n > 1 ? this.pivots[n - 2] : A;
      const s = Math.sign(cross(P.x - Q.x, P.y - Q.y, B.x - P.x, B.y - P.y));
      if (s !== P.s && s !== 0 && !raycast(Q.x, Q.y, B.x, B.y, solids)) this.pivots.pop();
      else break;
    }
    // unwrap head side
    while (this.pivots.length) {
      const P = this.pivots[0], R = this.pivots.length > 1 ? this.pivots[1] : B;
      const s = Math.sign(cross(P.x - A.x, P.y - A.y, R.x - P.x, R.y - P.y));
      if (s !== P.s && s !== 0 && !raycast(A.x, A.y, R.x, R.y, solids)) this.pivots.shift();
      else break;
    }
  }

  // Scythe head and tether end touching things.
  contacts(dt) {
    const w = this.world;
    const st = this.state;
    if (this.a.kind === 'free' && (st === 'out' || st === 'retract')) {
      const h = this.head;
      const hs = h.speed();
      if (hs > 380) sfx.whoosh(hs);
      const hb = { x: h.x - 4, y: h.y - 4, w: 8, h: 8 };
      for (const e of w.enemies) {
        if (e.dead || e.sliceCD > 0) continue;
        const eb = e.body.box();
        if (!(hb.x < eb.x + eb.w && hb.x + hb.w > eb.x && hb.y < eb.y + eb.h && hb.y + hb.h > eb.y)) continue;
        const rvx = h.vx - e.body.vx, rvy = h.vy - e.body.vy;
        const rel = Math.hypot(rvx, rvy);
        const HD = HEADS[w.head] || HEADS.scythe;
        if (st === 'out' && this.flight && !HD.hooksEnemies) {
          // the Mauler doesn't bite: a thrown ball smashes into them and bounces off
          e.sliceCD = 0.2;
          const d = norm(rvx, rvy), imp = h.mass * rel * 0.5 * HD.knock;
          e.body.vx += d.x * imp * e.body.invMass; e.body.vy += d.y * imp * e.body.invMass - 60 * e.body.invMass;
          e.flung = true; e.stun = Math.max(e.stun, 0.5);
          w.damage(e, 6 + rel * 0.012 * HD.cut, h.x, h.y, d.x, d.y, 'smash', { speed: rel, source: 'chain', moverMass: h.mass });
          w.camera.shake(0.18); w.hitstop.add(0.04 * CFG.hitStop);
          h.vx *= -0.3; h.vy *= -0.3; this.flight = false;
          continue;
        }
        if (st === 'out' && this.flight) {
          // thrown straight: bite in and connect, with a small stab
          e.sliceCD = 0.12;
          // a stab only hurts once per enemy per stabCooldown: re-hooking still connects
          if (w.time - (e.lastStab ?? -99) >= CFG.stabCooldown) {
            e.lastStab = w.time;
            w.damage(e, 5, h.x, h.y, rvx / (rel || 1), rvy / (rel || 1), 'stab', { speed: rel, source: 'chain', moverMass: h.mass });
          }
          if (!e.dead) { this.hook(e); return; }
          continue;
        }
        // a quick tap's return trip doesn't slice: the chain must have been out a moment
        if (st === 'retract' && (this.outTime || 0) < 0.3) continue;
        if (rel > CFG.sliceThreshold) {
          const d = norm(rvx, rvy);
          const guard = e.sliceMultiplier(h.x, h.y);
          if (guard < 0.15) {
            // armour: the blade clangs off a brute's front
            e.sliceCD = 0.15;
            const n = norm(h.x - e.body.x, h.y - e.body.y);
            const vn = h.vx * n.x + h.vy * n.y;
            if (vn < 0) { h.vx -= 1.6 * vn * n.x; h.vy -= 1.6 * vn * n.y; }
            w.impacts.hit({ kind: 'armour', x: h.x, y: h.y, nx: n.x, ny: n.y, speed: rel, mass: e.body.mass, target: e, source: 'chain' });
            w.particles.sparks(h.x, h.y, n.x, n.y, 8, 260);
            continue;
          }
          const mul = (st === 'retract' ? 0.5 : 1) * guard;
          const dmg = (rel - CFG.sliceThreshold) * CFG.sliceDamage * mul * HD.cut;
          const imp = h.mass * rel * 0.6 * (st === 'retract' ? 0.5 : 1) * HD.knock;
          e.body.vx += d.x * imp * e.body.invMass;
          e.body.vy += d.y * imp * e.body.invMass - 40 * e.body.invMass;
          if (imp * e.body.invMass > 150) { e.flung = true; e.stun = Math.max(e.stun, 0.35); }
          e.sliceCD = 0.12;
          w.damage(e, dmg, h.x, h.y, d.x, d.y, 'slice', { speed: rel, source: 'chain', moverMass: h.mass });
          h.vx *= 0.82; h.vy *= 0.82;
          if (!e.dead && st === 'out' && HD.hooksEnemies && rel < CFG.sliceThreshold * 2.2) { this.hook(e); return; }
        } else if (st === 'out' && HD.hooksEnemies) { this.hook(e); return; }
      }
      if (st === 'out') {
        for (const r of w.rings) {
          if (this.flight && this.intended && this.intended !== r && this.intended.kind !== 'ring' && !this.intended.dead) continue;
          // swept test so a fast head can't skip past the ring between steps
          const t = segCircle(h.x - h.vx * dt, h.y - h.vy * dt, h.x, h.y, r.x, r.y, r.r + 5);
          if (t >= 0) { this.hook(r); return; }
        }
        for (const c of w.crates) {
          const cb = c.body.box();
          if (hb.x < cb.x + cb.w && hb.x + hb.w > cb.x && hb.y < cb.y + cb.h && hb.y + hb.h > cb.y) { this.hook(c); return; }
        }
      }
    }
    if (st === 'tetherOut') {
      const t = this.tail;
      const tb = { x: t.x - 4, y: t.y - 4, w: 8, h: 8 };
      const exclude = this.a.ref;
      const hit = (b) => tb.x < b.x + b.w && tb.x + tb.w > b.x && tb.y < b.y + b.h && tb.y + tb.h > b.y;
      for (const e of w.enemies) if (!e.dead && e !== exclude && hit(e.body.box())) { this.attachTail(e); return; }
      for (const c of w.crates) if (c !== exclude && hit(c.body.box())) { this.attachTail(c); return; }
      if (this.a.kind !== 'static') {
        for (const r of w.rings) if (segCircle(t.x - t.vx * dt, t.y - t.vy * dt, t.x, t.y, r.x, r.y, r.r + 5) >= 0) { this.attachTail(r); return; }
      }
      if (this.age > 0.5) this.endTether();
    }
    if (st === 'tethered') {
      const ra = this.a.ref, rb = this.b.ref;
      if ((ra && ra.dead) || (rb && rb.dead)) this.endTether();
    }
  }

  // Phase 4: visual links.
  updateLinks(dt) {
    const pts = this.points();
    const path = this.measure(pts);
    const n = LINKS;
    const lx = this.lx, ly = this.ly, ox = this.ox, oy = this.oy;
    const A = pts[0], B = pts[pts.length - 1];
    // heavy iron: slack links fall hard and settle slowly, without floating
    const g = CFG.gravity * (0.95 + 0.55 * Math.min(2, CFG.chainWeight)) * dt * dt;
    for (let i = 1; i < n - 1; i++) {
      const vx = (lx[i] - ox[i]) * 0.978, vy = (ly[i] - oy[i]) * 0.978;
      ox[i] = lx[i]; oy[i] = ly[i];
      lx[i] += vx; ly[i] += vy + g;
    }
    lx[0] = A.x; ly[0] = A.y; lx[n - 1] = B.x; ly[n - 1] = B.y;
    const rest = Math.max(0.5, this.len / (n - 1));
    const solids = this.world.wrapSolids || this.world.staticSolids;
    for (let it = 0; it < 10; it++) {
      for (let i = 0; i < n - 1; i++) {
        const dx = lx[i + 1] - lx[i], dy = ly[i + 1] - ly[i];
        const d = Math.hypot(dx, dy);
        if (d <= rest || d < 1e-6) continue;
        const k = (d - rest) / d;
        const wa = i === 0 ? 0 : 1, wb = i + 1 === n - 1 ? 0 : 1;
        const ws = wa + wb;
        if (!ws) continue;
        lx[i] += dx * k * wa / ws; ly[i] += dy * k * wa / ws;
        lx[i + 1] -= dx * k * wb / ws; ly[i + 1] -= dy * k * wb / ws;
      }
      if (it % 2 === 1) {
        for (let i = 1; i < n - 1; i++) {
          const s = pointInBoxes(lx[i], ly[i], solids);
          if (!s) continue;
          const dl = lx[i] - s.x, dr = s.x + s.w - lx[i], du = ly[i] - s.y, dd = s.y + s.h - ly[i];
          const m = Math.min(dl, dr, du, dd);
          if (m === du) { ly[i] = s.y - 0.1; ox[i] = lx[i] - (lx[i] - ox[i]) * 0.6; }
          else if (m === dd) ly[i] = s.y + s.h + 0.1;
          else if (m === dl) lx[i] = s.x - 0.1;
          else lx[i] = s.x + s.w + 0.1;
        }
      }
    }
    // Pull links onto the true rope path as it goes taut.
    const taut = smoothstep(0.86, 1.0, path / Math.max(1, this.len));
    if (taut > 0 && path > 1) {
      const segL = [];
      for (let i = 0; i < pts.length - 1; i++) segL.push(Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y));
      for (let i = 1; i < n - 1; i++) {
        let s = (i / (n - 1)) * path, j = 0;
        while (j < segL.length - 1 && s > segL[j]) { s -= segL[j]; j++; }
        const t = segL[j] > 0 ? Math.min(1, s / segL[j]) : 0;
        const tx = pts[j].x + (pts[j + 1].x - pts[j].x) * t, ty = pts[j].y + (pts[j + 1].y - pts[j].y) * t;
        lx[i] += (tx - lx[i]) * taut * 0.7; ly[i] += (ty - ly[i]) * taut * 0.7;
      }
    }
    // The snap: when the chain jerks taut, a ripple runs down it from the hand to the
    // head, sideways to the rope, dying as it goes
    if (this.snapT > 0) {
      this.snapT = Math.max(0, this.snapT - dt);
      const age = 0.2 - this.snapT, front = age / 0.2;            // 0..1 along the chain
      const P = norm(this.head.x - lx[n - 1], this.head.y - ly[n - 1]);
      for (let i = 1; i < n - 1; i++) {
        const u = 1 - i / (n - 1);                                 // 0 at the hand .. 1 at the head
        const d = u - front;
        if (Math.abs(d) > 0.18) continue;
        const k = Math.cos(d / 0.18 * Math.PI / 2) * this.snapAmp * (1 - front * 0.7);
        lx[i] += -P.y * k; ly[i] += P.x * k;
      }
    }
    // Blade faces the way it is travelling.
    const dx = this.head.x - lx[1], dy = this.head.y - ly[1];
    const c = cross(dx, dy, this.head.vx, this.head.vy);
    if (Math.abs(c) > 400) this.bladeFlip = c > 0 ? 1 : -1;
  }
}
