// Endless waves. Each wave gets a budget that grows with the wave number and
// spends it on enemies (grunt 1, flyer 1.6, brute 4.5). Unlocks and themes
// keep consecutive waves feeling different:
//   wave 2+: flyers   wave 3+: brutes   every 4th: "From above" (flyer-heavy)
//   every 5th: "Surge" (bigger budget)   every 7th: "Iron" (brute-heavy)
// Enemies arrive in small groups from the tower doorways with a pause
// between groups, so a wave has a rhythm instead of a single dump.
// Clearing a wave heals one heart and gives a short breather.
// After wave 6 enemies slowly toughen (HP, grunt pace).
import { sfx } from '../core/audio.js';
import { rand, pick } from '../core/math.js';
import { CFG } from './config.js';

const COST = { grunt: 1, flyer: 1.6, brute: 4.5 };

export function composeWave(n) {
  let theme = { key: 'mixed', label: '' };
  if (n >= 4 && n % 4 === 0) theme = { key: 'sky', label: 'From above' };
  if (n >= 7 && n % 7 === 0) theme = { key: 'iron', label: 'Iron' };
  if (n % 5 === 0) theme = { key: 'surge', label: 'Surge' };
  let budget = 3 + n * 1.7 + (theme.key === 'surge' ? 5 : 0);
  const maxBrutes = n < 3 ? 0 : 1 + Math.floor((n - 3) / 4) + (theme.key === 'iron' ? 1 : 0);
  const maxFlyers = n < 2 ? 0 : 1 + Math.floor(n / 3) + (theme.key === 'sky' ? 3 : 0);
  const list = [];
  let brutes = 0, flyers = 0;
  if (theme.key === 'iron' && maxBrutes > 0) { list.push('brute'); brutes++; budget -= COST.brute; }
  while (budget >= 1) {
    const opts = ['grunt', 'grunt', 'grunt'];
    if (flyers < maxFlyers && budget >= COST.flyer) opts.push('flyer', ...(theme.key === 'sky' ? ['flyer', 'flyer', 'flyer'] : []));
    if (brutes < maxBrutes && budget >= COST.brute) opts.push('brute', ...(theme.key === 'iron' ? ['brute'] : []));
    const t = pick(opts);
    list.push(t); budget -= COST[t];
    if (t === 'brute') brutes++;
    if (t === 'flyer') flyers++;
  }
  // shuffle, but keep brutes out of the very first group
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  if (list[0] === 'brute' && list.length > 1) { const k = list.findIndex((t) => t !== 'brute'); if (k > 0) [list[0], list[k]] = [list[k], list[0]]; }
  // schedule in groups
  const doors = ['floorL', 'floorR', 'balcL', 'balcR'];
  const gap = Math.max(1.3, 3.2 - n * 0.12);
  const queue = [];
  let t = 0, i = 0;
  while (i < list.length) {
    const size = Math.min(list.length - i, Math.floor(rand(1, 2 + Math.min(3, n / 3))) + 1);
    const door = pick(doors);
    for (let k = 0; k < size; k++, i++) {
      const type = list[i];
      const d = type === 'flyer' ? 'sky' : type === 'brute' ? pick(['floorL', 'floorR']) : door;
      queue.push({ type, door: d, at: t + k * 0.4 });
    }
    t += gap + size * 0.3;
  }
  return { theme, queue, count: list.length };
}

export class Waves {
  constructor(world) {
    this.world = world;
    this.index = 0;        // current wave number (0 before the first)
    this.phase = 'idle';   // idle (title) | rest | fight
    this.timer = 0;
    this.queue = [];
    this.clock = 0;
    this.theme = null;
    this.waveTotal = 0;
  }

  get current() { return this.index; }
  get remaining() { return this.queue.length + this.world.enemies.filter((e) => !e.dead).length; }

  start() { this.phase = 'rest'; this.timer = 1.0; this.index = 0; }

  // Enemies get tougher slowly after wave 6.
  scaling(n) {
    return { hp: Math.min(2, 1 + Math.max(0, n - 6) * 0.05), pace: Math.min(1.25, 1 + Math.max(0, n - 4) * 0.02) };
  }

  update(dt) {
    const w = this.world;
    if (w.state !== 'play' || this.phase === 'idle') return;
    if (this.phase === 'rest') {
      this.timer -= dt;
      if (this.timer <= 0) this.startWave(this.index + 1);
      return;
    }
    this.clock += dt;
    while (this.queue.length && this.queue[0].at <= this.clock) {
      const s = this.queue.shift();
      w.spawnAtDoor(s.type, s.door, this.scaling(this.index));
    }
    for (const s of this.queue) {
      if (!s.marked && s.at - this.clock < 0.7) { s.marked = true; w.doorWarn(s.door, 0.7); }
    }
    if (!this.queue.length && !w.enemies.some((e) => !e.dead)) {
      this.phase = 'rest';
      this.timer = 4;
      const hero = w.hero;
      const healed = hero.hp < hero.maxHp;
      if (healed) { hero.hp += 1; hero.healPulse = 1; }
      sfx.clear();
      w.banner = { text: `Wave ${this.index} cleared`, sub: healed ? '+1 heart' : '', t: 2.6, small: true };
    }
  }

  startWave(n) {
    this.index = n;
    this.phase = 'fight';
    this.clock = -1.4;
    const wave = composeWave(n);
    this.theme = wave.theme;
    this.queue = wave.queue.sort((a, b) => a.at - b.at);
    this.waveTotal = wave.count;
    this.world.banner = { text: `Wave ${n}`, sub: wave.theme.label, t: 2.2 };
    sfx.waveStart();
  }
}
