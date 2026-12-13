// Five waves that ramp up. Each entry: [type, spawn point, delay from wave start (s)].
import { sfx } from '../core/audio.js';
import { rand } from '../core/math.js';

const WAVES = [
  { name: 'Hook and yank', list: [
    ['grunt', 'left', 0.2], ['grunt', 'right', 0.8], ['grunt', 'left', 3.0], ['grunt', 'right', 3.6]] },
  { name: 'From above', list: [
    ['grunt', 'left', 0], ['grunt', 'right', 0.5], ['flyer', 'top', 1.5], ['grunt', 'leftLedge', 3],
    ['grunt', 'right', 4], ['flyer', 'top', 5], ['grunt', 'left', 6], ['grunt', 'rightLedge', 7]] },
  { name: 'The heavy one', list: [
    ['brute', 'right', 0.3], ['grunt', 'left', 1.5], ['grunt', 'left', 2.2], ['grunt', 'rightLedge', 5], ['grunt', 'leftLedge', 6]] },
  { name: 'Pressure', list: [
    ['brute', 'left', 0.3], ['grunt', 'right', 1], ['flyer', 'top', 1.8], ['grunt', 'right', 2.5], ['flyer', 'top', 4],
    ['grunt', 'leftLedge', 5], ['grunt', 'left', 6], ['flyer', 'top', 7], ['grunt', 'rightLedge', 8]] },
  { name: 'Everything', list: [
    ['brute', 'right', 0.3], ['grunt', 'left', 0.8], ['grunt', 'left', 1.4], ['flyer', 'top', 2.5], ['grunt', 'rightLedge', 3.5],
    ['brute', 'left', 6], ['grunt', 'right', 6.5], ['flyer', 'top', 7.5], ['grunt', 'leftLedge', 8.5], ['grunt', 'left', 9.5],
    ['flyer', 'top', 10.5], ['grunt', 'right', 11], ['grunt', 'rightLedge', 12]] },
];

const POINTS = {
  left: { x: 22, y: -16 }, right: { x: 432, y: -16 },
  leftLedge: { x: 80, y: -16 }, rightLedge: { x: 374, y: -16 },
};

export class Waves {
  constructor(world) {
    this.world = world;
    this.index = -1;
    this.total = WAVES.length;
    this.phase = 'rest';
    this.timer = 1.2;
    this.queue = [];
    this.clock = 0;
  }

  get current() { return this.index + 1; }
  get name() { return this.index >= 0 ? WAVES[this.index].name : ''; }
  get remaining() { return this.queue.length + this.world.enemies.filter((e) => !e.dead).length; }

  update(dt) {
    const w = this.world;
    if (w.state !== 'play') return;
    if (this.phase === 'rest') {
      this.timer -= dt;
      if (this.timer <= 0) this.startWave(this.index + 1);
    } else if (this.phase === 'fight') {
      this.clock += dt;
      while (this.queue.length && this.queue[0].at <= this.clock) {
        const s = this.queue.shift();
        w.spawnEnemy(s.type, s.x, s.y);
      }
      // telegraph spawns 0.6s before they appear
      for (const s of this.queue) {
        if (!s.marked && s.at - this.clock < 0.6) { s.marked = true; w.markers.push({ kind: 'spawn', x: s.x, y: s.type === 'flyer' ? 6 : 6, t: 0.6 }); }
      }
      if (!this.queue.length && !w.enemies.some((e) => !e.dead)) {
        if (this.index >= this.total - 1) { w.state = 'cleared'; sfx.clear(); w.banner = { text: 'CLEARED', sub: '', t: 99 }; }
        else { this.phase = 'rest'; this.timer = 3; sfx.clear(); w.banner = { text: `WAVE ${this.current} CLEARED`, sub: '', t: 2 }; }
      }
    }
  }

  startWave(i) {
    this.index = i;
    this.phase = 'fight';
    this.clock = -1.2; // banner time before the first spawn
    this.queue = WAVES[i].list.map(([type, at, delay]) => {
      const p = at === 'top' ? { x: rand(70, 400), y: -14 } : POINTS[at];
      return { type, x: p.x, y: p.y, at: delay, marked: false };
    }).sort((a, b) => a.at - b.at);
    this.world.banner = { text: `WAVE ${i + 1}`, sub: WAVES[i].name, t: 1.8 };
    sfx.waveStart();
  }
}
