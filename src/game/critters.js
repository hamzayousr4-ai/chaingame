// The living world of a generated run: bats roosting under ceilings that burst
// away when you come close or something lands hard; rats in the interiors that
// scurry about and bolt for a crack when you approach; dust that falls from the
// ceiling on hard landings and heavy impacts. Purely atmospheric: nothing here
// touches combat. Drawn on the fine pixel grid (half a world pixel).
const T = 8;
function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const SOLIDC = '#M-=x:';

export class Critters {
  constructor(world) {
    this.world = world;
    this.bats = []; this.rats = []; this.dust = [];
    const L = world.level;
    if (!L.grid) return;
    const G = L.grid, rnd = seeded((L.depth || 0) * 131 + G.W * 7 + G.H);
    const at = (x, y) => (x < 0 || y < 0 || x >= G.W || y >= G.H ? '#' : G.rows[y][x]);
    const solid = (x, y) => SOLIDC.includes(at(x, y)) || at(x, y) === ' ';
    const indoor = ['well', 'shaft', 'hall'].includes(L.biome);
    // bats hang where a ceiling has open air under it
    let lastBat = -99;
    for (let x = 2; x < G.W - 2; x++) {
      if (x - lastBat < (indoor ? 14 : 26)) continue;
      for (let y = 2; y < G.H - 4; y++) {
        if (!solid(x, y - 1) || solid(x, y) || solid(x, y + 1) || solid(x, y + 2) || at(x, y - 1) === ':') continue;
        // outdoors the empty space beyond the level is sky, not a ceiling: no bats under it
        if (!indoor && at(x, y - 1) === ' ') break;
        if (rnd() < (indoor ? 0.35 : 0.18)) {
          const n = 1 + Math.floor(rnd() * 3);
          // every bat of the cluster under the stone (none past the ceiling's edge)
          for (let k = 0; k < n; k++) { const bx = x * T + 2 + k * 5; if (!solid(Math.floor(bx / T), y - 1) || (!indoor && at(Math.floor(bx / T), y - 1) === ' ')) break; this.bats.push({ x: bx, y: y * T + 1, st: 'roost', vx: 0, vy: 0, ph: rnd() * 6, t: 0 }); }
          lastBat = x;
        }
        break;
      }
    }
    // rats on interior floors
    if (indoor) {
      for (let x = 4; x < G.W - 4; x += 1) {
        if (rnd() > 0.035) continue;
        for (let y = 2; y < G.H - 2; y++) {
          if (!solid(x, y) && solid(x, y + 1) && !solid(x, y - 1) && at(x, y) !== '^') {
            if (L.spawn && Math.abs(x * T - L.spawn.x) < 80) break;
            this.rats.push({ x: x * T + 4, y: (y + 1) * T, home: x * T + 4, dir: rnd() < 0.5 ? -1 : 1, st: 'idle', t: rnd() * 2, gone: false });
            x += 12;
            break;
          }
        }
      }
    }
  }

  // something heavy happened at (x, y): dust falls from the ceiling above, bats nearby take off
  shake(x, y, power = 1) {
    const L = this.world.level, G = L.grid;
    if (!G) return;
    const cx = Math.floor(x / T);
    for (let k = -3; k <= 3; k++) {
      const col = cx + k;
      let yy = Math.floor(y / T) - 1;
      while (yy > 0 && !SOLIDC.includes(G.rows[yy]?.[col] ?? '#')) yy--;
      if (yy <= 0 || Math.floor(y / T) - yy > 22 || G.rows[yy][col] === ':') continue;
      const n = Math.round(1 + power * 2);
      for (let i = 0; i < n; i++) this.dust.push({ x: col * T + Math.random() * T, y: (yy + 1) * T, vy: 10 + Math.random() * 30, t: 1.2 + Math.random() });
    }
    for (const b of this.bats) if (b.st === 'roost' && Math.hypot(b.x - x, b.y - y) < 90 + power * 40) this.startle(b, x);
  }

  startle(b, fromX) {
    b.st = 'fly'; b.t = 0;
    b.vx = (b.x >= fromX ? 1 : -1) * (60 + Math.random() * 50); b.vy = -20 - Math.random() * 40;
  }

  update(dt) {
    const hb = this.world.hero.body;
    for (const b of this.bats) {
      b.ph += dt * (b.st === 'fly' ? 22 : 1.5);
      if (b.st === 'roost') {
        if (Math.abs(b.x - hb.x) < 34 && Math.abs(b.y - hb.y) < 60) this.startle(b, hb.x);
        continue;
      }
      if (b.st === 'gone') continue;
      b.t += dt;
      b.vy += Math.sin(b.ph * 0.4) * 140 * dt - 10 * dt;      // fluttering, mostly up and away
      b.vx *= 1 + dt * 0.4;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.t > 4) b.st = 'gone';
    }
    for (const r of this.rats) {
      if (r.gone) continue;
      r.t -= dt;
      const near = Math.abs(r.x - hb.x) < 46 && Math.abs(r.y - (hb.y + hb.hh)) < 20;
      if (near && r.st !== 'flee') { r.st = 'flee'; r.dir = r.x >= hb.x ? 1 : -1; r.t = 1.2; }
      if (r.st === 'flee') {
        r.x += r.dir * 120 * dt;
        if (r.t <= 0 || this.world.solidAt(r.x + r.dir * 3, r.y - 2) || !this.world.solidAt(r.x + r.dir * 3, r.y + 2)) r.gone = true;   // into a crack
      } else if (r.st === 'run') {
        const nx = r.x + r.dir * 45 * dt;
        if (this.world.solidAt(nx + r.dir * 3, r.y - 2) || !this.world.solidAt(nx + r.dir * 3, r.y + 2) || Math.abs(nx - r.home) > 50) { r.dir = -r.dir; r.st = 'idle'; r.t = 0.5 + Math.random() * 2; }
        else r.x = nx;
        if (r.t <= 0) { r.st = 'idle'; r.t = 0.6 + Math.random() * 2.4; }
      } else if (r.t <= 0) { r.st = 'run'; r.t = 0.3 + Math.random() * 0.9; if (Math.random() < 0.4) r.dir = -r.dir; }
    }
    for (const d of this.dust) { d.vy = Math.min(70, d.vy + 60 * dt); d.y += d.vy * dt; d.x += Math.sin(d.y * 0.2) * 4 * dt; d.t -= dt; }
    this.dust = this.dust.filter((d) => d.t > 0 && !this.world.solidAt(d.x, d.y));
  }

  // world transform is set by the caller (RS world units with the camera)
  draw(g, cam, t) {
    const H = (x, y, c, w = 0.5, h = 0.5) => { g.fillStyle = c; g.fillRect(Math.round(x * 2) / 2, Math.round(y * 2) / 2, w, h); };
    const vis = (x, y) => x > cam.x - 20 && x < cam.x + 340 && y > cam.y - 20 && y < cam.y + 200;
    for (const b of this.bats) {
      if (b.st === 'gone' || !vis(b.x, b.y)) continue;
      if (b.st === 'roost') {
        // folded, hanging upside down: a small teardrop with a lit back and a red eye
        H(b.x - 1, b.y, '#4a3c52', 2.5, 0.5); H(b.x - 1, b.y + 0.5, '#2c2234', 2.5, 2); H(b.x - 1, b.y + 0.5, '#4a3c52', 0.5, 2);
        H(b.x - 0.5, b.y + 2.5, '#2c2234', 1.5, 0.5); H(b.x + 0.5, b.y + 2, '#d04a4a');
      } else {
        const up = Math.sin(b.ph) > 0, W = '#3a2e44', WL = '#5e4c68';
        H(b.x - 0.5, b.y - 0.5, '#2c2234', 1.5, 1); H(b.x - 0.5, b.y - 0.5, '#4a3c52', 1.5, 0.5); H(b.x + (b.vx > 0 ? 0.5 : -0.5), b.y - 0.5, '#d04a4a');
        const wy = up ? -1.5 : 0.5;
        H(b.x - 3.5, b.y + wy, W, 3, 0.5); H(b.x + 1, b.y + wy, W, 3, 0.5); H(b.x - 3.5, b.y + wy, WL, 1, 0.5); H(b.x + 3, b.y + wy, WL, 1, 0.5);
        H(b.x - 1.5, b.y + (up ? -1 : 0), W, 1, 0.5); H(b.x + 1, b.y + (up ? -1 : 0), W, 1, 0.5);
      }
    }
    for (const r of this.rats) {
      if (r.gone || !vis(r.x, r.y)) continue;
      const step = r.st !== 'idle' && Math.sin(t * 40) > 0 ? 0.5 : 0, d = r.dir;
      H(r.x - 2, r.y - 1.5 - step * 0.5, '#3a3036', 4, 1.5);                 // body
      H(r.x + d * 2, r.y - 1.5, '#3a3036', 1, 1); H(r.x + d * 2.5, r.y - 1.5, '#d07a8a');   // head, nose
      H(r.x - 2, r.y - 1.5, '#4a4046', 2, 0.5);                             // lit back
      H(r.x - d * 2.5 - (d < 0 ? 0 : 1.5), r.y - 0.5, '#6a4a52', 2, 0.5);   // tail
      H(r.x - 1, r.y, '#241c22', 0.5, 0.5); H(r.x + 1 + step, r.y, '#241c22', 0.5, 0.5);
    }
    for (const d of this.dust) if (vis(d.x, d.y)) H(d.x, d.y, d.t > 0.6 ? '#8e8090' : '#5e5266');
  }
}
