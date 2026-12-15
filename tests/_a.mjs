import './env.mjs';
import fs from 'fs';
const gen = await import('../src/gen/generate.js');
const r = gen.debugAttempt(process.argv[2], +process.argv[3], +(process.argv[4] || 0));
console.log(r.rooms, r.problems);
fs.writeFileSync('/tmp/one.json', JSON.stringify([{ id: 'attempt', rows: r.rows }]));
