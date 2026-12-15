// Measure, in the real physics, how far (in 8 px cells) the hero can jump to
// land on a platform 'rise' cells higher (negative = lower), from a running start.
import './env.mjs';
const { World, registerLevel } = await import('../src/game/world.js');
const DT = 1 / 120, T = 8;
const out = {};
for (let rise = 8; rise >= -24; rise--) {
  let best = 0;
  for (let gap = 1; gap <= 24; gap++) {
    // floor A ends at x=400; platform B starts at 400 + gap*8, top at 500 - rise*8, 6 cells wide; deep pit between
    const bTop = 500 - rise * T, bx = 400 + gap * T;
    registerLevel('rt', () => ({ id: 'rt' + rise + '_' + gap, mode: 'arena', w: 1200, h: 1200,
      solids: [{ x: 0, y: 500, w: 400, h: 700, mat: 'ground' }, { x: bx, y: bTop, w: 64, h: 40, mat: 'ground' }, { x: -40, y: -400, w: 40, h: 1600, mat: 'bound' }],
      gates: [], breakables: [], rings: [], spikes: [], crates: [], cages: [], doors: {}, shrines: [], relics: [], spawn: { x: 300, y: 490 }, encounters: [], hints: [], decor: {} }));
    let ok = false;
    for (const off of [0, 2, 4, 6]) {
      const w = new World(); w.reset('rt'); w.state = 'play';
      const hb = w.hero.body; hb.x = 300; hb.y = 500 - hb.hh - 0.01; hb.onGround = true;
      let jumped = false;
      for (let i = 0; i < 600; i++) {
        const press = !jumped && hb.onGround && hb.x >= 400 - 5 - off;
        if (press) jumped = true;
        const mx = !jumped ? 1 : hb.x < bx + 24 ? 1 : hb.x > bx + 44 ? -1 : 0;
        w.step(DT, { held: { jump: jumped }, pressed: { jump: press }, moveX: mx, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 0, y: 0 } });
        if (jumped && hb.onGround && i > 5) break;
        if (hb.y > 1100) break;
      }
      if (hb.onGround && Math.abs(hb.y + hb.hh - bTop) < 2) { ok = true; break; }
    }
    if (ok) best = gap; else if (gap > best + 2) break;
  }
  out[rise] = best;
}
// gap = open cells between the edge cell you stand on and the first cell of the target platform
console.log(JSON.stringify(out));
