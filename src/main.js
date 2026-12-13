// Boot: canvas scaling, game modes (title / play / pause / over), the fixed
// 120 Hz simulation loop with hit-stop, and input routing.
import { W, H } from './game/arena.js';
import { World } from './game/world.js';
import { Renderer, RS } from './render/render.js';
import { Input } from './core/input.js';
import { UI } from './ui/ui.js';
import { initAudio, setSlowmo } from './core/audio.js';
import { loadTuning, CFG } from './game/config.js';

loadTuning();

const screen = document.getElementById('screen');
const sctx = screen.getContext('2d');
const low = document.createElement('canvas');
const renderer = new Renderer(low);
const world = new World();

let mode = 'title';            // title | play | pause | over
let deathTimer = 0;

const actions = {
  start() { if (mode === 'title') begin(); },
  resume() { if (mode === 'pause') setMode(world.state === 'title' ? 'title' : 'play'); },
  restart() { begin(); },
};
const ui = new UI(document.getElementById('ui'), actions);

function setMode(m) {
  mode = m;
  ui.setScreen(m === 'title' ? 'title' : m === 'pause' ? 'pause' : m === 'over' ? 'over' : 'none');
}
function begin() {
  initAudio();
  world.startRun();
  deathTimer = 0;
  setMode('play');
}

let scale = 1, offX = 0, offY = 0;
function resize() {
  const dpr = window.devicePixelRatio || 1;
  screen.width = Math.floor(window.innerWidth * dpr);
  screen.height = Math.floor(window.innerHeight * dpr);
  // integer scale of the 2x canvas when possible, so pixels stay even
  const fit = Math.min(screen.width / (W * RS), screen.height / (H * RS));
  scale = (fit >= 1 ? Math.floor(fit) : fit) * RS;   // world units -> screen pixels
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

const IDLE = { held: {}, pressed: {}, moveX: 0, moveY: 0, device: 'kbm', aimStick: { active: false }, mouse: { x: 400, y: 120 } };
const DT = 1 / 120;
let acc = 0, last = performance.now(), clock = 0;

function frame(now) {
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += real;
  input.poll();
  const p = input.pressed;

  // global keys
  if (p.tuning) ui.toggleTuning();
  if (p.debug) world.debug = !world.debug;
  if (mode === 'title') {
    if (p.pause) { setMode('pause'); ui.controls.classList.remove('hidden'); }
    else if (p.jump || p.launch || p.restart || p.yank || p.tether || p.reel) begin();
  } else if (mode === 'play') {
    if (p.pause) setMode('pause');
    else if (p.restart) begin();
  } else if (mode === 'pause') {
    if (p.pause) setMode(world.state === 'title' ? 'title' : 'play');
    else if (p.restart) begin();
  } else if (mode === 'over') {
    if (p.restart || p.pause || p.jump) begin();
  }
  for (const k of ['tuning', 'debug', 'pause', 'restart', 'help']) delete p[k];

  if (mode === 'play' || mode === 'title' || mode === 'over') {
    const inp = mode === 'play' ? input : IDLE;
    world.hitstop.update(real);
    const ts = mode === 'play' ? world.updateSlowmo(real, inp) : 1;
    setSlowmo(world.slowmo.k);
    if (world.hitstop.active) {
      acc = 0; // frozen: input presses stay queued
    } else {
      acc += real * ts;
      let steps = 0;
      while (acc >= DT && steps < 10 && !window.__game.paused) {
        world.step(DT, inp);
        if (inp === input) input.consume();
        acc -= DT; steps++;
        if (world.hitstop.active) { acc = 0; break; }
      }
    }
    if (mode !== 'play') input.consume();
    world.particles.update(world.hitstop.active ? real * 0.15 : real * world.timeScale, (x, y) => world.solidAt(x, y));
    world.camera.scale = CFG.fxShake;
    world.hitstop.cap = CFG.fxHitStopMax;
    world.camera.update(real);
    world.impacts.update(real, world.hitstop.active);
    if (world.banner) { world.banner.t -= real; if (world.banner.t <= 0) world.banner = null; }
    if (mode === 'play' && world.state === 'dead') {
      deathTimer += real;
      if (deathTimer > 1.4) { ui.showGameOver(world); mode = 'over'; }
    }
  } else input.consume();

  renderer.draw(world, input, clock);
  sctx.imageSmoothingEnabled = false;
  sctx.fillStyle = '#0b0810';
  sctx.fillRect(0, 0, screen.width, screen.height);
  sctx.drawImage(low, 0, 0, low.width, low.height, offX, offY, W * scale, H * scale);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// handy for testing from the console
window.__game = { world, input, CFG, renderer, paused: false, begin, setMode, get mode() { return mode; },
  step: (n = 1) => { for (let i = 0; i < n; i++) { world.step(DT, input); input.consume(); } } };
