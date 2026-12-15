// Fuzz the camera: random play across the keep. The hero must never leave the view.
import './env.mjs';
const { World } = await import('../src/game/world.js');
let rs = 7; const rnd = () => ((rs = (rs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const DT = 1 / 120; let worstAll = 0, offFrames = 0, frames = 0;
const starts = [[60, 490], [300, 320], [700, 490], [1000, 490], [1060, 300], [940, 250], [600, 200], [200, 200], [760, 100]];
for (let run = 0; run < 60; run++) {
  const w = new World(); w.startRun('keep'); const d = w.director, hb = w.hero.body;
  const nClear = Math.floor(rnd() * 6);
  for (const e of d.enc) if ('ABCDEF'.indexOf(e.id) < nClear) { e.state = 'cleared'; d.cleared.add(e.id); }
  const [sx, sy] = starts[run % starts.length]; hb.x = sx; hb.y = sy; w.camera.snap(w);
  w.hero.hp = 999; w.hero.maxHp = 999;
  let inp = null, hold = 0, worst = 0;
  for (let i = 0; i < 120 * 12; i++) {
    if (hold-- <= 0) {
      hold = 10 + Math.floor(rnd() * 60);
      const mx = rnd() < 0.4 ? 0 : rnd() < 0.5 ? -1 : 1;
      const held = {}, pressed = {};
      if (rnd() < 0.35) { held.jump = true; pressed.jump = true; }
      if (rnd() < 0.3) { held.launch = true; pressed.launch = true; }
      if (rnd() < 0.15) { held.reel = true; pressed.reel = true; }
      if (rnd() < 0.1) pressed.yank = true;
      inp = { held, pressed, moveX: mx, moveY: rnd() < 0.1 ? 1 : 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 160 + (rnd() - 0.5) * 300, y: 30 + rnd() * 120 } };
    } else if (inp) inp = { ...inp, pressed: {} };
    w.hero.hp = 999;
    w.step(DT, inp); w.camera.follow(w, DT); w.camera.update(DT);
    if (i < 60) continue;           // let the camera settle from the teleport
    const y = hb.y - w.camera.y, x = hb.x - w.camera.x;
    const off = Math.max(0, -y + 8, y - 180 + 8, -x + 6, x - 320 + 6);   // body must stay fully on screen
    frames++; if (off > 0) offFrames++;
    worst = Math.max(worst, off);
  }
  worstAll = Math.max(worstAll, worst);
  if (worst > 0) console.log('run', run, 'start', sx, sy, 'cleared', nClear, 'worst off', worst.toFixed(1));
}
console.log(`frames off-screen: ${offFrames}/${frames}, worst ${worstAll.toFixed(1)} px`);
process.exitCode = worstAll > 0 ? 1 : 0;
