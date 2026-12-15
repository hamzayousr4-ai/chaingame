// IMPACT DIRECTOR
// Every significant collision in combat goes through hit(). It rates the
// collision, picks a response tier and drives all the feedback from one place,
// so effects stay consistent, never stack, and are all configurable (CFG.fx*).
//
// Intensity (0..1) comes from three things:
//   - collision strength: the relative speed above a per-kind floor
//   - enemy weight:       heavier targets make the same speed land harder
//   - momentum:           speed x sqrt(mass) of what was moving
// Tiers:
//   light  (< 0.3)   a few sparks, a 1-frame flash, ~20 ms hit-stop, no shake
//   heavy  (< 0.7)   pixel burst + chips, chain recoil, impact pose, short stop, small directional kick
//   crush  (>= 0.7)  all of the above plus a high-contrast impact frame
//   env              body slammed into stone: chips of that stone, dust, a crack decal, impact pose, kick along the normal
// Rules: one response per (target, kind) per 0.12 s, hit-stop takes the max
// (never sums) and is damped if another stop just ended; impact frames have a
// cooldown so a combo doesn't strobe; shake is a capped directional kick.
import { CFG } from './config.js';
import { clamp, rand, norm } from '../core/math.js';
import { sfx } from '../core/audio.js';

const FLOOR = { slice: 180, stab: 0, dive: 330, body: 200, env: 220, whip: 280, spike: 0, armour: 200, hook: 0, kill: 0, wall: 250 };
// chips use the lit faces of each surface so they read against the wall they came from
const STONE = { tower: ['#7c6479', '#5f4b63', '#a8909f', '#3f3149'], ground: ['#7c6479', '#5f4b63', '#a8909f', '#3f3149'], ledge: ['#8a7088', '#6f5771', '#b49cab'],
  beam: ['#8a7088', '#6f5771', '#b49cab'], aqueduct: ['#7c6479', '#5f4b63', '#a8909f'], crate: ['#5a3a28', '#7a5236', '#9a6a46'], spike: ['#7a7282', '#b0303c'], pitfloor: ['#1e1626'] };

export class Impacts {
  constructor(world) {
    this.world = world;
    this.recent = new Map();   // dedup key -> seconds left
    this.frame = null;         // active impact frame (real time)
    this.frameCD = 0;          // real seconds until another impact frame may show
    this.decals = [];          // wall cracks (sim time)
    this.stopGap = 0;          // real seconds since the last hit-stop ended
  }

  reset() { this.recent.clear(); this.frame = null; this.frameCD = 0; this.decals = []; }

  intensity(o) {
    const floor = FLOOR[o.kind] ?? 200;
    const speed = Math.max(0, (o.speed || 0) - floor);
    const mass = o.mass || 1;
    const weight = clamp(0.8 + 0.25 * Math.sqrt(mass), 0.85, 1.6);     // heavier targets land harder
    const momentum = speed * Math.sqrt(o.moverMass || mass);              // what was moving, and how much of it
    let I = (speed / 620) * weight * 0.7 + (momentum / 1400) * 0.3;
    if (o.dmg) I = Math.max(I, Math.min(1, o.dmg / 70));
    if (o.kind === 'spike') I = Math.max(I, 0.75);
    if (o.kind === 'kill') I = Math.max(I, o.big ? 0.85 : 0.5);
    return clamp(I, 0, 1);
  }

  hit(o) {
    const w = this.world;
    const key = `${o.target ? o.target.id ?? o.target.kind : 'w'}:${o.kind}`;
    if (this.recent.get(key) > 0) return null;          // same collision already answered
    this.recent.set(key, 0.12);
    const I = this.intensity(o);
    const env = o.kind === 'env' || o.kind === 'wall' || o.kind === 'spike';
    const tier = env ? 'env' : I >= 0.7 ? 'crush' : I >= 0.3 ? 'heavy' : 'light';
    // heavy slams shake the room: dust from the ceiling, roosting bats take off
    if (w.critters && (tier === 'crush' || (env && I > 0.45))) w.critters.shake(o.x, o.y, I);
    const n = norm(o.nx || 0, o.ny || 0);
    const nx = n.l ? n.x : 0, ny = n.l ? n.y : -1;
    const P = w.particles, fx = CFG.fxDebris;

    // --- hit-stop: the max of what's asked, damped right after another stop ---
    let stop = tier === 'light' ? 0.02 : tier === 'heavy' ? 0.035 + 0.035 * I : tier === 'crush' ? 0.066 + 0.016 * I : 0.03 + 0.05 * I;
    if (o.kind === 'hook') stop = 0.02;
    if (this.stopGap < 0.08) stop *= 0.35;
    w.hitstop.add(Math.min(CFG.fxHitStopMax, stop * CFG.hitStop));

    // --- directional screen kick (no random rattle for light hits) ---
    const kick = tier === 'light' ? 0 : tier === 'heavy' ? 1.2 + 1.6 * I : tier === 'crush' ? 3.2 : 1.5 + 3 * I;
    if (kick) w.camera.kick(nx, ny, kick * CFG.fxShake);

    // --- particles by tier ---
    const x = o.x, y = o.y;
    if (tier === 'light') {
      P.sparks(x, y, nx, ny, Math.round(4 * fx), 150);
      P.flash(x, y, 1);
    } else if (tier === 'heavy' || tier === 'crush') {
      P.burst(x, y, nx, ny, Math.round((tier === 'crush' ? 14 : 9) * fx), 120 + 260 * I);
      P.sparks(x, y, nx, ny, Math.round((6 + 10 * I) * fx), 180 + 220 * I);
      if (o.colors) P.chunks(x, y, nx, ny, o.colors, Math.round((3 + 6 * I) * fx), 120 + 160 * I);
      P.flash(x, y, tier === 'crush' ? 3 : 2);
      P.ring(x, y);
    } else {
      // environmental: chips of the surface that was hit, a dust cloud, a crack
      const mat = STONE[o.material] || STONE.ground;
      P.chunks(x, y, nx, ny, mat, Math.round((5 + 10 * I) * fx), 90 + 200 * I);
      P.dust(x, y, Math.round((5 + 8 * I) * fx), 40 + 60 * I);
      P.spray(x, y, nx, ny, Math.round((6 + 10 * I) * fx), 60 + 140 * I);
      P.burst(x, y, nx, ny, Math.round((5 + 6 * I) * fx), 90 + 180 * I);
      P.flash(x, y, 2);
      if (o.material && o.material !== 'crate' && o.material !== 'spike' && I > 0.2) this.decals.push({ x, y, nx, ny, t: 4, len: 4 + Math.round(10 * I), seed: Math.random() * 1000 });
      if (this.decals.length > 12) this.decals.shift();
    }

    // --- impact pose on the struck body (held through the hit-stop) ---
    if (o.target && o.target.body && tier !== 'light') {
      o.target.pose = { t: env ? 0.16 : 0.12, nx, ny, amt: Math.min(1, 0.4 + I) };
      o.target.flash = Math.max(o.target.flash || 0, 0.08);
    }

    // --- chain recoil when the chain did the hitting ---
    if (o.source === 'chain' && tier !== 'light' && w.chain) w.chain.recoil(I, nx, ny);
    if (o.source === 'chain' && tier === 'light' && w.chain) w.chain.recoil(I * 0.5, nx, ny);

    // --- the impact frame: a high-contrast silhouette, only for crushing hits ---
    const frameWorthy = tier === 'crush' || (env && I > 0.75);
    if (frameWorthy && CFG.fxImpactFrames > 0 && this.frameCD <= 0) {
      // two beats of two frames each, played INSIDE the hit-stop (never added to it)
      this.frame = { t: 0, dur: 0.067, x, y, nx, ny, targets: o.target && o.target.body ? [o.target] : [], seed: Math.random() * 1000, I };
      this.frameCD = 0.6;
      w.hitstop.add(Math.min(CFG.fxHitStopMax, 0.067 * CFG.hitStop));
    }

    // --- sound by tier ---
    if (o.kind === 'slice') sfx.slice(10 + 60 * I);
    else if (o.kind === 'spike') sfx.spike();
    else if (o.kind === 'armour') { sfx.clink(1); sfx.clink(1); }
    else if (env) (o.material === 'crate' ? sfx.wood : sfx.stone)(300 + 500 * I);
    else if (o.kind === 'body' || o.kind === 'dive' || o.kind === 'whip') sfx.flesh(200 + 500 * I);
    else if (tier !== 'light') sfx.thud(200 + 400 * I);
    if (tier === 'crush') sfx.crush();
    return { tier, I };
  }

  // real-time bookkeeping (runs every frame, even during hit-stop)
  update(real, stopActive) {
    for (const [k, v] of this.recent) { if (v - real <= 0) this.recent.delete(k); else this.recent.set(k, v - real); }
    this.frameCD = Math.max(0, this.frameCD - real);
    this.stopGap = stopActive ? 0 : this.stopGap + real;
    if (this.frame) { this.frame.t += real; if (this.frame.t >= this.frame.dur) this.frame = null; }
  }

  // sim-time bookkeeping
  step(dt) {
    for (const d of this.decals) d.t -= dt;
    this.decals = this.decals.filter((d) => d.t > 0);
    for (const e of this.world.enemies) if (e.pose) { e.pose.t -= dt; if (e.pose.t <= 0) e.pose = null; }
  }
}

export { rand };
