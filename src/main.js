// Boot: canvas scaling, fixed-step loop with hit-stop, input routing.
import { W, H } from './game/arena.js';
import { World } from './game/world.js';
import { Renderer } from './render/render.js';
import { Input } from './core/input.js';
import { UI } from './ui/ui.js';
import { initAudio } from './core/audio.js';
import { loadTuning } from './game/config.js';

loadTuning();

const screen = document.getElementById('screen');
const sctx = screen.getContext('2d');
const low = document.createElement('canvas');
const renderer = new Renderer(low);
const world = new World();
const ui = new UI(document.getElementById('ui'));

let scale = 1, offX = 0, offY = 0;
function resize() {
  const dpr = window.devicePixelRatio || 1;
  screen.width = Math.floor(window.innerWidth * dpr);
  screen.height = Math.floor(window.innerHeight * dpr);
  const fit = Math.min(screen.width / W, screen.height / H);
  scale = fit >= 1 ? Math.floor(fit) : fit;
  offX = Math.floor((screen.width - W * scale) / 2);
  offY = Math.floor((screen.height - H * scale) / 2);
  document.documentElement.style.setProperty('--frame-w', `${(W * scale) / dpr}px`);
  document.documentElement.style.setProperty('--frame-h', `${(H * scale) / dpr}px`);
}
window.addEventListener('resize', resize);
resize();

const input = new Input(screen, (cx, cy) => {
  const dpr = window.devicePixelRatio || 1;
  return { x: (cx * dpr - offX) / scale, y: (cy * dpr - offY) / scale };
});

let started = false;
function start() {
  if (started) return;
  started = true;
  initAudio();
  ui.hideStart();
  setTimeout(() => ui.help.classList.add('faded'), 9000);
}
input.onFirstInput = start;
document.getElementById('ui').addEventListener('mousedown', (e) => { if (e.target.closest('.start')) start(); });

const DT = 1 / 120;
let acc = 0, last = performance.now(), clock = 0;

function frame(now) {
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += real;
  input.poll();

  // UI presses are handled once per frame and cleared straight away
  if (input.pressed.tuning) ui.toggleTuning();
  if (input.pressed.help) ui.toggleHelp();
  if (input.pressed.debug) world.debug = !world.debug;
  if (input.pressed.restart) world.reset();
  delete input.pressed.tuning; delete input.pressed.help; delete input.pressed.debug; delete input.pressed.restart;

  if (started && !window.__game.paused) {
    world.hitstop.update(real);
    if (world.hitstop.active) {
      acc = 0; // frozen: input presses stay queued
    } else {
      acc += real;
      let steps = 0;
      while (acc >= DT && steps < 10) {
        world.step(DT, input);
        input.consume();
        acc -= DT; steps++;
        if (world.hitstop.active) { acc = 0; break; }
      }
    }
    world.particles.update(world.hitstop.active ? real * 0.15 : real, (x, y) => world.solidAt(x, y));
    world.camera.update(real);
  } else {
    input.consume();
  }

  renderer.draw(world, input, clock);
  sctx.imageSmoothingEnabled = false;
  sctx.fillStyle = '#07050a';
  sctx.fillRect(0, 0, screen.width, screen.height);
  sctx.drawImage(low, 0, 0, W, H, offX, offY, W * scale, H * scale);
  ui.update(world, real);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// handy for testing from the console
window.__game = { world, input, CFG: null, paused: false, step: (n = 1) => { for (let i = 0; i < n; i++) { world.step(DT, input); input.consume(); } } };
import('./game/config.js').then((m) => { window.__game.CFG = m.CFG; });
