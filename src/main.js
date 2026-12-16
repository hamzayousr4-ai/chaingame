// Boot: canvas scaling, game modes (title / play / pause / over), the fixed
// 120 Hz simulation loop with hit-stop, and input routing.
import { World } from './game/world.js';
import { Renderer, RS } from './render/render.js';
import { VW as W, VH as H } from './render/scene.js';
import { Input } from './core/input.js';
import { UI } from './ui/ui.js';
import { initAudio, setSlowmo, music } from './core/audio.js';
import { loadTuning, CFG } from './game/config.js';
import { seedFromUrl } from './gen/run.js';

loadTuning();

const screen = document.getElementById('screen');
const sctx = screen.getContext('2d');
const low = document.createElement('canvas');
const renderer = new Renderer(low);
const world = new World();
world.reset('keep');

let mode = 'title';            // title | play | pause | over
let deathTimer = 0;

const actions = {
  start(level) { if (mode === 'title') begin(level); },
  resume() { if (mode === 'pause') setMode(world.state === 'title' ? 'title' : 'play'); },
  restart() { begin(undefined, true); },
  title() { world.reset('keep'); setMode('title'); ui.showBest(); },
};
const ui = new UI(document.getElementById('ui'), actions);

function setMode(m) {
  mode = m;
  ui.setScreen(m === 'title' ? 'title' : m === 'pause' ? 'pause' : m === 'over' ? 'over' : 'none');
}
let lastLevel = 'run';
// begin('run') starts a new generated run (a fresh seed, or ?seed=); restart replays the same seed
function begin(level, sameSeed) {
  initAudio();
  music.start();
  lastLevel = level || lastLevel;
  const seed = lastLevel === 'run' ? (sameSeed && world.run ? world.run.seed : (!world.run ? seedFromUrl() : null)) : null;
  world.startRun(lastLevel, seed);
  if (lastLevel === 'run') world.flash(world.level.name, `seed ${world.run.seed}`, 2.6);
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
    else if (p.tether && ui.endlessOpen) begin('arena');
    else if (p.jump || p.launch || p.restart || p.yank || p.reel) begin('run');
  } else if (mode === 'play') {
    if (p.pause) setMode('pause');
    else if (p.restart && world.mode !== 'keep') begin();
  } else if (mode === 'pause') {
    if (p.pause) setMode(world.state === 'title' ? 'title' : 'play');
    else if (p.restart) begin(undefined, true);
  } else if (mode === 'over') {
    if (p.restart || p.pause || p.jump) {
      if (world.state === 'won') { world.reset('keep'); setMode('title'); ui.showBest(); }
      else begin();
    }
  }
  if (p.snapshot) {
    // F9: copy the game's state, to paste into a bug report
    const w = world, h = w.hero, b = h.body, c = w.chain;
    const snap = { mode, level: w.levelId, state: w.state, t: +w.time.toFixed(1),
      hero: { x: +b.x.toFixed(1), y: +b.y.toFixed(1), vx: +b.vx.toFixed(1), vy: +b.vy.toFixed(1), ground: b.onGround, wallDir: h.wallDir, slide: h.sliding, hp: h.hp, dead: h.dead, stuckT: h.stuckT },
      chain: { state: c.state, len: +c.len.toFixed(1), a: c.a.kind, ref: c.a.ref ? (c.a.ref.type || c.a.ref.kind) : null, pivots: c.pivots.length },
      time: { scale: w.timeScale, hitstop: w.hitstop.t, slowmo: w.slowmo.k },
      area: w.director && w.director.current() ? w.director.current().id : null,
      near: w.staticSolids.filter((s) => Math.abs(s.x + s.w / 2 - b.x) < s.w / 2 + 30 && Math.abs(s.y + s.h / 2 - b.y) < s.h / 2 + 30).map((s) => [s.mat, s.x, s.y, s.w, s.h]),
      enemies: w.enemies.filter((e) => Math.hypot(e.body.x - b.x, e.body.y - b.y) < 120).map((e) => [e.type, e.state, Math.round(e.body.x), Math.round(e.body.y), e.hooked, e.breaker ? 'B' : '']),
      events: w.events.slice(-8) };
    const txt = JSON.stringify(snap);
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => world.flash('State copied', 'paste it into the chat'), () => { console.log(txt); world.flash('State in the console', ''); });
  }
  for (const k of ['tuning', 'debug', 'pause', 'restart', 'help', 'snapshot']) delete p[k];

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
    if (!world.hitstop.active) world.camera.follow(world, real);
    world.camera.update(real);
    world.impacts.update(real, world.hitstop.active);
    world.lastDevice = input.device;
    // music: tense while a fight is on
    const fighting = mode === 'play' && (world.mode === 'keep' ? !!(world.director && world.director.current()) : world.waves.phase === 'fight');
    music.setIntensity(fighting ? 1 : 0);
    world.lockedTether = Math.max(0, (world.lockedTether || 0) - real);
    if (world.banner) { world.banner.t -= real; if (world.banner.t <= 0) world.banner = null; }
    if (mode === 'play' && world.state === 'dead') {
      deathTimer += real;
      if (deathTimer > 1.4) {
        deathTimer = 0;
        if (world.mode === 'keep' || world.mode === 'explore') world.director.respawn();
        else { ui.showGameOver(world); mode = 'over'; }
      }
    }
    if (mode === 'play' && world.exitReached) {
      world.exitReached = false;
      renderer.captureBack(world, clock);          // the old biome's look, to blend out of
      world.nextBiome();
      renderer.startBlend(world);
    }
    if (mode === 'play' && world.state === 'won') {
      deathTimer += real;
      if (deathTimer > 3.2) { deathTimer = 0; ui.showVictory(world); mode = 'over'; }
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
window.__game = { world, input, CFG, renderer, music, paused: false, begin, setMode, get mode() { return mode; },
  step: (n = 1) => { for (let i = 0; i < n; i++) { world.step(DT, input); input.consume(); } } };
