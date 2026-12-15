// The living world: bats roost and take off when approached, rats flee and
// vanish into cracks, hard landings shake dust from the ceiling.
import './env.mjs';
const { World } = await import('../src/game/world.js');
const DT = 1 / 120, NO = { held: {}, pressed: {}, moveX: 0, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 0, y: 0 } };
let bad = 0;
const w = new World(); w.startRun('run', 'CRIT-1');
for (let d = 0; d < 6; d++) {
  if (d) w.nextBiome();
  const C = w.critters, hb = w.hero.body;
  let line = `${w.level.biome.padEnd(8)} bats ${String(C.bats.length).padStart(3)} rats ${String(C.rats.length).padStart(2)}`;
  if (!C.bats.length) { bad++; line += '  NO BATS'; }
  if (['well', 'shaft', 'hall'].includes(w.level.biome) && !C.rats.length) { bad++; line += '  NO RATS'; }
  // walk the hero to a roost: the bats there take off
  const b = C.bats[0];
  if (b) { hb.x = b.x; hb.y = b.y + 30; for (let i = 0; i < 30; i++) { w.hero.hp = 9; w.step(DT, NO); } if (b.st === 'roost') { bad++; line += '  bat did not take off'; } }
  // a rat flees and vanishes
  const r = C.rats[0];
  if (r) { hb.x = r.x - 20; hb.y = r.y - 10; for (let i = 0; i < 240; i++) { w.hero.hp = 9; w.step(DT, NO); } if (!r.gone) { bad++; line += '  rat did not flee'; } }
  // a hard landing near a ceiling sheds dust
  const before = C.dust.length; C.shake(hb.x, hb.y, 1);
  line += `  dust ${C.dust.length - before}`;
  console.log(line);
}
process.exitCode = bad ? 1 : 0;
console.log(bad ? `${bad} problems` : 'ok');
