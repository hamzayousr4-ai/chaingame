// Camera on generated runs: random play from every room of every biome. The hero
// never leaves the view, and room reveals fire (and never take him off screen).
import './env.mjs';
const { World } = await import('../src/game/world.js');
let rs = 11; const rnd = () => ((rs = (rs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const DT = 1 / 120; let worst = 0, frames = 0, off = 0, reveals = 0, revealFrames = 0;
for (const seed of ['CAM1', 'CAM2']) {
  const w = new World(); w.startRun('run', seed);
  for (let d = 0; d < 6; d++) {
    if (d) w.nextBiome();
    const hb = w.hero.body; w.hero.maxHp = w.hero.hp = 999;
    for (const room of w.level.rooms) {
      hb.x = room.x + room.w * (0.2 + rnd() * 0.6); hb.y = room.y + 10; hb.vx = hb.vy = 0;
      let inp = null, hold = 0, sawReveal = false;
      for (let i = 0; i < 120 * 4; i++) {
        if (hold-- <= 0) {
          hold = 10 + Math.floor(rnd() * 50);
          const held = {}, pressed = {};
          if (rnd() < 0.35) { held.jump = true; pressed.jump = true; }
          if (rnd() < 0.25) { held.launch = true; pressed.launch = true; }
          inp = { held, pressed, moveX: rnd() < 0.3 ? 0 : rnd() < 0.5 ? -1 : 1, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 160 + (rnd() - 0.5) * 300, y: 30 + rnd() * 120 } };
        } else if (inp) inp = { ...inp, pressed: {} };
        w.hero.hp = 999;
        w.step(DT, inp); w.camera.follow(w, DT); w.camera.update(DT);
        if (w.camera.rv) { sawReveal = true; revealFrames++; }
        if (i < 60) continue;
        const y = hb.y - w.camera.y, x = hb.x - w.camera.x;
        const o = Math.max(0, -y + 8, y - 172, -x + 6, x - 314);
        frames++; if (o > 0) off++; worst = Math.max(worst, o);
      }
      if (sawReveal) reveals++;
    }
  }
}
console.log(`frames off-screen: ${off}/${frames}, worst ${worst.toFixed(1)} px; rooms that revealed: ${reveals} (${revealFrames} frames)`);
process.exitCode = worst > 0 || reveals === 0 ? 1 : 0;
