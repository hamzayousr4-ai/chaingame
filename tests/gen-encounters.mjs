// Generated encounters work in the real game loop: patrols stand on solid ground,
// sealing rooms close on entry and reopen when cleared, nobody falls out of the world.
import './env.mjs';
const { World } = await import('../src/game/world.js');
const { GridMap } = await import('../src/gen/validate.js');
const DT = 1 / 120;
const NO = { held: {}, pressed: {}, moveX: 0, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 0, y: 0 } };
let problems = 0, rooms = 0, sealed = 0, enemiesSeen = 0;
for (const seed of ['ENC1', 'ENC2', 'ENC3']) {
  const w = new World(); w.startRun('run', seed);
  for (let depth = 0; depth < 6; depth++) {
    if (depth > 0) w.nextBiome();
    const d = w.director;
    // every patrolling enemy settles on the ground within 2 s and stays in the world
    for (let i = 0; i < 240; i++) { w.hero.hp = 99; w.step(DT, NO); }
    for (const e of w.enemies) {
      enemiesSeen++;
      if (e.type !== 'flyer' && !e.body.onGround) { problems++; console.log('not grounded', w.level.name, e.type, e.body.x.toFixed(0), e.body.y.toFixed(0)); }
      if (e.body.y > w.level.h) { problems++; console.log('fell out', w.level.name, e.type); }
    }
    for (const enc of d.enc) {
      if (enc.final) continue;
      rooms++;
      // walk in: put the hero inside the area on the ground near its middle
      const a = enc.area, hb = w.hero.body, gr = w.level.grid, G = new GridMap(gr.W, gr.H, (x, y) => gr.rows[y][x]);
      // a standing spot inside the room, nearest its middle
      let best = null;
      for (let y = Math.floor(a.y / 8); y < (a.y + a.h) / 8; y++) for (let x = Math.floor(a.x / 8); x < (a.x + a.w) / 8; x++) {
        if (!G.standing(x, y)) continue;
        const dd = Math.abs(x * 8 - (a.x + a.w / 2)) + Math.abs(y * 8 - (a.y + a.h / 2));
        if (!best || dd < best.dd) best = { x, y, dd };
      }
      hb.x = best.x * 8 + 4; hb.y = (best.y + 1) * 8 - hb.hh - 0.01; hb.vx = hb.vy = 0;
      for (let i = 0; i < 360; i++) { w.hero.hp = 99; w.step(DT, NO); if (enc.state === 'active') break; }
      if (enc.state !== 'active') { problems++; console.log('did not engage', w.level.name, enc.id); continue; }
      if (enc.closeOnEnter.length) {
        sealed++;
        const shut = w.gates.filter((g) => enc.closeOnEnter.includes(g.id));
        if (!shut.every((g) => g.closed)) { problems++; console.log('gates did not seal', enc.id); }
      }
      // clear it: kill each wave as it arrives
      for (let i = 0; i < 120 * 20 && enc.state === 'active'; i++) {
        for (const en of enc.enemies) if (!en.dead) { en.hp = 0; w.damage(en, 999, en.body.x, en.body.y, 0, -1, 'body', { speed: 500, moverMass: 3 }); }
        w.hero.hp = 99; w.step(DT, NO);
      }
      if (enc.state !== 'cleared') { problems++; console.log('did not clear', w.level.name, enc.id, enc.state, enc.wave, enc.enemies.length); continue; }
      const stillShut = w.gates.filter((g) => enc.closeOnEnter.includes(g.id) && g.closed);
      if (stillShut.length) { problems++; console.log('gates stayed shut', enc.id); }
    }
  }
}
console.log(`rooms ${rooms}, sealed ${sealed}, enemies ${enemiesSeen}, problems ${problems}`);
process.exitCode = problems ? 1 : 0;
