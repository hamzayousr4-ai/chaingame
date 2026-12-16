// THE KEEP DIRECTOR: runs the main game's loop over the level data.
//   explore -> enter an area -> its enemies (on patrol) notice you -> fight,
//   maybe in waves -> area cleared: gates open, a shrine or relic appears ->
//   on to the next, harder area -> the Keeper's Hall -> the keep is held.
// Death sends you back to the last lit shrine; cleared areas stay cleared,
// the area you died in resets.
import { CFG } from './config.js';
import { sfx } from '../core/audio.js';
import { rand } from '../core/math.js';

const inside = (b, r, pad = 0) => b.x > r.x - pad && b.x < r.x + r.w + pad && b.y > r.y - pad && b.y < r.y + r.h + pad;

export const RELICS = {
  grip: { name: 'Iron Grip', sub: 'your yank hits harder' },
  links: { name: 'Long Links', sub: 'the chain reaches further' },
  heart: { name: 'Heart Vessel', sub: 'one more heart' },
};

export class KeepDirector {
  constructor(world) {
    this.world = world;
    const L = world.level;
    this.enc = L.encounters.map((e) => ({ ...e, state: 'idle', wave: 0, pending: 0, enemies: [] }));
    this.cleared = new Set();
    this.relicsTaken = new Set();
    this.hintsShown = new Set();
    this.hint = null;
    this.checkpoint = L.shrines.find((s) => s.lit) || L.shrines[0];
    // the open world remembers the last resting stone between sessions: start there
    if (L.world) {
      try {
        const saved = JSON.parse(localStorage.getItem('chaingame.world.' + L.biome) || 'null');
        const s = saved && L.shrines.find((q) => q.id === saved.stone);
        if (s) {
          for (const q of [...L.shrines, ...(world.shrines || [])]) if (saved.lit && saved.lit.includes(q.id)) q.lit = true;
          this.checkpoint = s;
          if (s !== L.shrines[0]) { const hb = world.hero.body; hb.x = s.x; hb.y = s.y - 10; world.chain.reset(); }
        }
      } catch (e) { /* storage unavailable */ }
    }
    this.deaths = 0;
    this.won = false;
    // the open world's creatures, on patrol where they were placed
    this.spawnFoes();
    // abilities lying in the world (until a creature carries them), unless already earned
    for (const G of L.gifts || []) if (!world.abilities[G.id]) world.pickups.push({ kind: 'ability', id: G.id, x: G.x, y: G.y - 8, baseY: G.y - 8, landed: true, t: 0 });
    // areas whose first wave stands on patrol are populated now; ambushes arrive when you enter
    for (const e of this.enc) if (this.patrolWave(e)) this.spawnWave(e, 0);
    this.applyGates(true);
  }

  patrolWave(e) { return e.waves[0].every((s) => s.patrol); }

  current() { return this.enc.find((e) => e.state === 'active') || null; }
  tier() { const e = this.current(); return e ? e.tier : 1; }
  areaOf(enemy) { return enemy.encounter ? enemy.encounter.area : null; }

  // ---- spawning ----
  spawnWave(e, i) {
    const w = this.world;
    for (const s of e.waves[i]) {
      let en;
      if (s.patrol) {
        en = w.spawnEnemy(s.type, s.x, s.y);
        if (s.type !== 'flyer') en.body.y = s.y - en.body.hh - 0.01;
        en.state = 'patrol';
        en.alerted = false;
        en.facing = Math.random() < 0.5 ? 1 : -1;
        en.patrol = s.patrol;
        en.home = { x: s.x, y: en.body.y };
      } else if (s.door) {
        const d = w.level.doors[s.door];
        w.doorWarn(s.door, 0.7);
        en = w.spawnEnemy(s.type, d.x, d.y);
        // step out of the doorway clear of the wall, whatever the body width
        en.body.x = d.side < 0 ? d.wall + en.body.hw + 1 : d.wall - en.body.hw - 1;
        en.body.y = d.y - en.body.hh - 0.01; en.body.vx = -d.side * 60; en.fade = 0.4;
        en.alerted = true; en.state = en.type === 'flyer' ? 'hover' : 'approach';
      } else if (s.drop) {
        en = w.spawnEnemy(s.type, rand(s.drop[0], s.drop[1]), s.drop[2]);
        en.fade = 0.3; en.alerted = true; en.state = 'approach';
        w.particles.dust(en.body.x, en.body.y, 4, 30);
      } else {
        en = w.spawnEnemy(s.type, rand(s.sky[0], s.sky[1]), s.sky[2]);
        en.fade = 0.4; en.alerted = true; en.state = 'hover';
      }
      en.encounter = e;
      if (s.breaker) en.breaker = true;
      e.enemies.push(en);
    }
  }

  // ---- gates: closed if not yet opened by a cleared area, or sealed by an active one ----
  gateWanted(g) {
    if (g.slammed) return true;            // a join's portcullis, dropped behind you
    if (this.enc.some((e) => e.state === 'active' && e.closeOnEnter.includes(g.id))) return true;
    const opener = this.enc.filter((e) => e.opens.includes(g.id));
    if (!g.initiallyClosed) return false;
    return !opener.some((e) => this.cleared.has(e.id));
  }
  applyGates(instant) {
    const w = this.world;
    let changed = false;
    for (const g of w.gates) {
      const want = this.gateWanted(g);
      if (want !== g.closed) {
        g.closed = want; changed = true;
        if (!instant) {
          sfx.gate(want);
          w.camera.kick(0, want ? 1 : -1, want ? 2 : 1);
          w.particles.dust(g.x + g.w / 2, g.y + g.h, 6, 40);
          if (want) this.clearGateOverlap(g);
        }
      }
      if (instant) g.anim = g.closed ? 1 : 0;
    }
    if (changed) w.rebuildSolids();
  }
  // a gate slamming shut never traps the hero inside it: push him into the active room
  clearGateOverlap(g) {
    const hb = this.world.hero.body, e = this.current();
    if (hb.x + hb.hw <= g.x || hb.x - hb.hw >= g.x + g.w || hb.y + hb.hh <= g.y || hb.y - hb.hh >= g.y + g.h) return;
    const toRight = e ? e.area.x + e.area.w / 2 > g.x : hb.x > g.x + g.w / 2;
    hb.x = toRight ? g.x + g.w + hb.hw + 0.5 : g.x - hb.hw - 0.5;
  }

  // ---- per step ----
  update(dt) {
    const w = this.world, hero = w.hero, hb = hero.body;
    if (this.won) return;
    for (const g of w.gates) g.anim += ((g.closed ? 1 : 0) - g.anim) * Math.min(1, dt * (g.closed ? 18 : 3));

    for (const e of this.enc) {
      // safety: an enemy that fell out of the world, or was knocked out of its
      // area and stays out, is gone (it never blocks the way on)
      if (e.state === 'active') for (const en of e.enemies) {
        const b = en.body, a = e.area, out = b.x < a.x - 50 || b.x > a.x + a.w + 50 || b.y < a.y - 80 || b.y > a.y + a.h + 50;
        en.strayT = out ? (en.strayT || 0) + dt : 0;
        if (b.y > w.level.h + 60 || en.strayT > 6) { en.dead = true; w.chain.onEntityRemoved(en); w.particles.dust(b.x, b.y, 8, 40); }
      }
      e.enemies = e.enemies.filter((en) => !en.dead);
      if (e.state === 'idle' && !hero.dead && e.requires.every((r) => this.cleared.has(r)) && inside(hb, e.area)) this.engage(e);
      if (e.state !== 'active') continue;
      if (e.enemies.length === 0 && e.pending <= 0) {
        if (e.wave + 1 < e.waves.length) {
          e.pending = 1.1;
          e.wave++;
        } else this.clear(e);
      }
      if (e.pending > 0) {
        e.pending -= dt;
        if (e.pending <= 0) { this.spawnWave(e, e.wave); sfx.waveStart(); }
      }
    }

    // shrines: touch to light (checkpoint, full heal)
    for (const s of w.shrines) {
      s.glow = Math.max(0, (s.glow || 0) - dt);
      if (!hero.dead && Math.abs(hb.x - s.x) < 12 && Math.abs(hb.y + hb.hh - s.y) < 6) {
        if (!s.lit || this.checkpoint !== s) {
          const first = !s.lit;
          s.lit = true; s.glow = 1;
          this.checkpoint = s;
          if (w.level.world) { try { localStorage.setItem('chaingame.world.' + w.level.biome, JSON.stringify({ stone: s.id, lit: w.shrines.filter((q) => q.lit).map((q) => q.id) })); } catch (e) { /* ignore */ } }
          if (hero.hp < hero.maxHp) { hero.hp = hero.maxHp; hero.healPulse = 1; }
          if (first) { sfx.shrine(); w.flash(w.level.world ? 'Resting stone' : 'Shrine lit', 'you will rise here'); w.particles.sparks(s.x, s.y - 10, 0, -1, 14, 120); }
        } else if (hero.hp < hero.maxHp) { hero.hp = hero.maxHp; hero.healPulse = 1; sfx.shrine(); }
      }
    }

    // relics
    for (const r of w.relics) {
      r.t = (r.t || 0) + dt;
      if (r.taken || !this.relicAvailable(r)) continue;
      if (!hero.dead && Math.abs(hb.x - r.x) < 12 && Math.abs(hb.y - r.y) < 18) this.takeRelic(r);
    }

    // a run's join: cross its swap point (deep inside the gatehouse, the well,
    // the climb) and the next biome takes over around you, with no cut
    const J = w.level.join && w.level.join.out;
    if (J && !this.exiting && !hero.dead) {
      const past = J.axis === 'x' ? hb.x - J.x : J.axis === 'y' ? hb.y - J.y : J.y - hb.y;
      const lined = J.axis === 'x' ? Math.abs(hb.y - J.y) < 56 : Math.abs(hb.x - J.x) < (J.axis === 'y' ? 48 : 64);
      // hand over once the next biome's art is ready; if it is still being built,
      // the join's own stretch carries on a few more steps, then it goes anyway
      if (lined && past > 0 && (w.nextReady !== false || past > 56)) { this.exiting = true; w.exitReached = true; }
    }
    // ...and the portcullis behind you drops once you are through
    for (const g of w.gates) {
      if (!g.slam || g.slammed || hero.dead) continue;
      const past = g.slam === 'x' ? hb.x > g.x + g.w + 28 : g.slam === 'y' ? hb.y > g.y + g.h + 40 : hb.y < g.y - 40;
      if (past) { g.slammed = true; this.applyGates(false); }
    }
    // a run's exit (old exit rooms, where no join is authored): step into it
    // (the open world has no exits: its areas run on into each other)
    const X = w.level.world || (w.level.join && w.level.join.out) ? null : w.level.exit;
    if (X && !this.exiting && !hero.dead && Math.abs(hb.x - X.x) < 10 && Math.abs(hb.y + hb.hh - X.y) < 10) { this.exiting = true; w.exitReached = true; sfx.shrine(); }

    // found words: stand by the remains or a tablet to read it (once per visit)
    for (const lo of w.level.lore || []) {
      const near = !hero.dead && Math.abs(hb.x - lo.x) < 14 && Math.abs(hb.y + hb.hh - lo.y) < 12;
      if (near && !lo.reading) { lo.reading = true; this.hint = { h: { kbm: lo.text, pad: lo.text, lore: true }, t: 4.5 }; }
      if (!near && Math.abs(hb.x - lo.x) > 40) lo.reading = false;
    }

    this.updateHints();
  }

  relicAvailable(r) { return !r.from || this.cleared.has(r.from); }

  engage(e) {
    const w = this.world;
    e.state = 'active';
    if (!this.patrolWave(e) && e.wave === 0 && e.enemies.length === 0) { this.spawnWave(e, 0); sfx.waveStart(); }
    if (e.closeOnEnter.length) this.applyGates(false);
    if (e.name) w.flash(e.name, null, 1.6);
    // a sealed room means they know you're here
    if (e.closeOnEnter.length) for (const en of e.enemies) en.notice(0.35);
  }

  clear(e) {
    const w = this.world;
    e.state = 'cleared';
    this.cleared.add(e.id);
    this.applyGates(false);
    sfx.clear();
    if (e.final) { this.win(); return; }
    const relic = w.relics.find((r) => r.from === e.id && !r.taken);
    if (e.name) w.flash(`${e.name}`, relic ? 'something glints nearby' : 'the way is open', 2);
    else if (relic) w.flash('', 'something glints nearby', 2);
    if (relic) w.particles.sparks(relic.x, relic.y, 0, -1, 16, 140);
  }

  takeRelic(r) {
    const w = this.world, hero = w.hero;
    r.taken = true;
    this.relicsTaken.add(r.id);
    const info = RELICS[r.kind];
    if (r.kind === 'grip') w.yankMul = 1.35;
    if (r.kind === 'links') w.setChainBonus(25);
    if (r.kind === 'heart') { hero.maxHp += 1; hero.hp = hero.maxHp; hero.healPulse = 1; }
    sfx.relic();
    w.hitstop.add(0.06);
    w.camera.kick(0, -1, 2);
    w.particles.ring(r.x, r.y); w.particles.sparks(r.x, r.y, 0, -1, 20, 180);
    w.flash(info.name, info.sub, 2.4);
    this.event(`relic:${r.kind}`);
  }

  win() {
    const w = this.world;
    this.won = true;
    w.state = 'won';
    w.flash(w.run ? 'The Hall is taken' : 'The keep is held', w.run ? `seed ${w.run.seed}` : null, 3);
    try {
      const b = JSON.parse(localStorage.getItem('chaingame.keep') || '{}');
      const time = Math.round(w.time);
      const nb = { cleared: true, bestTime: b.bestTime ? Math.min(b.bestTime, time) : time, relics: Math.max(b.relics || 0, this.relicsTaken.size) };
      localStorage.setItem('chaingame.keep', JSON.stringify(nb));
      w.keepRecord = nb;
    } catch (err) { w.keepRecord = null; }
  }

  // the open world: creatures from the level file. A unique one that has been beaten
  // (saved) never returns; the rest return whenever you rise again.
  spawnFoes() {
    const w = this.world, L = w.level;
    if (!L.foes) return;
    let beaten = [];
    try { beaten = JSON.parse(localStorage.getItem('chaingame.beaten.' + L.biome) || '[]'); } catch (e) { /* none */ }
    for (const f of w.enemies) if (f.foe !== undefined) { f.dead = true; w.chain.onEntityRemoved(f); }
    w.enemies = w.enemies.filter((e) => !e.dead);
    L.foes.forEach((F, i) => {
      if (beaten.includes(i)) return;
      const e = w.spawnEnemy(F.kind, F.x, 0);
      e.body.y = F.kind === 'widow' ? F.y - 8 + e.body.hh : F.y - e.body.hh - 0.01;   // a widow hangs under its branch (the row given is just below it)
      e.foe = i; e.alerted = false; e.state = 'patrol'; e.patrol = [F.x0, F.x1]; e.patrolWait = Math.random();
    });
  }
  // ---- death: back to the last lit shrine ----
  respawn() {
    const w = this.world;
    this.deaths++;
    for (const e of this.enc) {
      if (e.state === 'cleared') continue;
      for (const en of e.enemies) { en.dead = true; w.chain.onEntityRemoved(en); }
      e.enemies = [];
      e.state = 'idle'; e.wave = 0; e.pending = 0;
      if (this.patrolWave(e)) this.spawnWave(e, 0);
    }
    w.enemies = w.enemies.filter((en) => !en.dead);
    w.attackers.clear(); w.divers.clear();
    this.applyGates(true);
    this.spawnFoes();
    const s = this.checkpoint;
    w.respawnHero(s.x, s.y - 10);
    w.flash('You rise again', null, 1.4);
  }

  // ---- hints: one line at a time, each shown once ----
  event(name) {
    const h = this.world.level.hints.find((x) => x.event === name);
    if (h) this.showHint(h);
  }
  showHint(h) {
    if (this.hintsShown.has(h.id)) return;
    this.hintsShown.add(h.id);
    this.hint = { h, t: 5 };
  }
  updateHints() {
    const w = this.world, hb = w.hero.body;
    if (this.hint) { this.hint.t -= 1 / 120; if (this.hint.t <= 0) this.hint = null; }
    if (this.hint && this.hint.t > 1.5) return;
    for (const h of w.level.hints) {
      if (!h.zone || this.hintsShown.has(h.id)) continue;
      if (h.after && !this.cleared.has(h.after)) continue;
      if (inside(hb, h.zone)) { this.showHint(h); break; }
    }
  }
}

export { inside };
void CFG;
