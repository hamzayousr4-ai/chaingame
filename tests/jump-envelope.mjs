// Measure the hero's real jump arc in the actual physics (running jump, jump held).
import './env.mjs';
const { World, registerLevel } = await import('../src/game/world.js');
registerLevel('flat', () => ({ id: 'flat', mode: 'arena', w: 2000, h: 600, solids: [{ x: 0, y: 500, w: 2000, h: 100, mat: 'ground' }],
  gates: [], breakables: [], rings: [], spikes: [], crates: [], cages: [], doors: {}, shrines: [], relics: [], spawn: { x: 100, y: 490 }, encounters: [], hints: [], decor: {} }));
const DT = 1 / 120;
const run = (runup, holdJump) => {
  const w = new World(); w.reset('flat'); w.state = 'play';
  const hb = w.hero.body; const pts = [];
  for (let i = 0; i < 600; i++) {
    const jumping = i >= runup;
    const inp = { held: { jump: jumping && holdJump }, pressed: { jump: i === runup }, moveX: 1, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 0, y: 0 } };
    w.step(DT, inp);
    if (jumping) pts.push([hb.x, 500 - (hb.y + hb.hh)]);
    if (jumping && i > runup + 5 && hb.onGround) break;
  }
  return pts;
};
const pts = run(60, true);
const x0 = pts[0][0], maxH = Math.max(...pts.map((p) => p[1]));
console.log('max jump height (feet):', maxH.toFixed(1), 'px; total distance:', (pts[pts.length - 1][0] - x0).toFixed(1), 'px');
for (const r of [8, 16, 24, 32, 40, 48]) {
  const after = pts.filter((p) => p[1] >= r); if (!after.length) { console.log('rise', r, 'unreachable'); continue; }
  console.log('rise', r, 'px: feet above it from dx', (after[0][0] - x0).toFixed(0), 'to', (after[after.length - 1][0] - x0).toFixed(0));
}
