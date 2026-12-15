import './env.mjs';
const { World } = await import('../src/game/world.js');
const w = new World(); w.startRun('keep');
const d = w.director;
// jump straight to the Shaft fight: mark A-C cleared, put the hero high on a shaft ledge
for (const e of d.enc) if ('ABC'.includes(e.id)) { e.state = 'cleared'; d.cleared.add(e.id); }
const hb = w.hero.body; hb.x = 1060; hb.y = 300; w.hero.facing = 1; w.camera.snap(w); hb.vx = 0; hb.vy = 0;
const NO = { held: {}, pressed: {}, moveX: 0, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 0, y: 0 } };
const DT = 1 / 120; let worst = 0;
for (let i = 0; i < 120 * 6; i++) {
  const inp = i > 120 && i < 165 ? { ...NO, moveX: -1 } : NO;  // walk off the ledge and drop to the Well floor
  w.step(DT, inp); w.camera.follow(w, DT); w.camera.update(DT);
  const sy = hb.y - w.camera.y; const off = sy < 0 ? -sy : sy > 180 ? sy - 180 : 0; worst = Math.max(worst, off);
  if (i % 60 === 0) console.log((i / 120).toFixed(1), 'hero y', hb.y.toFixed(0), 'cam y', w.camera.y.toFixed(0), 'area', d.current() && d.current().id, 'screenY', sy.toFixed(0));
}
console.log('worst px off-screen:', worst.toFixed(0));
