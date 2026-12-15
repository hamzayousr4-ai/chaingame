// End to end in a real browser: one run, crossing every join in turn. Each
// crossing must carry the hero on without a cut (no snap, no teleport): the
// level changes, he is still where the join put him, and the camera follows.
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:8765/?seed=' + (process.argv[2] || 'E2E1')); await p.waitForTimeout(1200);
await p.keyboard.press('Space'); await p.waitForTimeout(600);
let ok = true;
for (let k = 0; k < 5; k++) {
  const before = await p.evaluate(() => {
    const w = window.__game.world, J = w.level.join.out, b = w.hero.body;
    if (J.axis === 'x') { b.x = J.x - 40; b.y = J.y - 6; } else if (J.axis === 'y') { b.x = J.x; b.y = J.y - 40; } else { b.x = J.x; b.y = J.y + 20; }
    b.vx = 0; b.vy = 0; w.camera.snap(w);
    return { biome: w.level.biome, axis: J.axis };
  });
  if (before.axis === 'x') await p.keyboard.down('d');
  let after = null;
  for (let i = 0; i < 40 && !after; i++) {
    if (before.axis === 'y-') await p.evaluate(() => { window.__game.world.hero.body.vy = -260; });
    await p.waitForTimeout(60);
    after = await p.evaluate((was) => { const w = window.__game.world; return w.level.biome !== was ? { biome: w.level.biome, delta: w.joinDelta, hx: w.hero.body.x, hy: w.hero.body.y, cx: w.camera.x, cy: w.camera.y } : null; }, before.biome);
  }
  if (before.axis === 'x') await p.keyboard.up('d');
  const fine = after && after.delta && Math.abs(after.hx - after.cx - 160) < 120 && Math.abs(after.hy - after.cy - 90) < 90;
  console.log(before.biome, '->', after ? after.biome : '(no crossing)', fine ? 'seamless' : 'PROBLEM', after ? JSON.stringify(after.delta) : '');
  ok = ok && !!fine;
}
console.log('errors', errs.slice(0, 5));
await b.close();
process.exit(ok && !errs.length ? 0 : 1);
