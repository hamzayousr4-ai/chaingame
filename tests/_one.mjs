// node tests/_one.mjs biome startId pieceId... exitId   -> problems, and /tmp/one.png
import './env.mjs';
import fs from 'fs';
const gen = await import('../src/gen/generate.js');
const [biome, ...ids] = process.argv.slice(2);
const r = gen.debugPieces(biome, ids);
console.log(ids.join(' '), '->', r.problems.length ? r.problems.join('\n  ') : 'OK');
if (r.rows) fs.writeFileSync('/tmp/one.json', JSON.stringify([{ id: ids.join(' '), rows: r.rows }]));
