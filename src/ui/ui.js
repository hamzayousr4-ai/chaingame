import { HEADS } from '../game/config.js';
import { paintHead } from '../render/render.js';
import { bladeFor } from '../render/sprites.js';
// Menus (DOM, kept quiet): title, pause, controls, game over, and the hidden
// tuning panel. The in-game HUD is drawn in pixels by render/hud.js.
import { CFG, DEFAULTS, saveTuning, resetTuning } from '../game/config.js';
import { setMuted, isMuted } from '../core/audio.js';

const SLIDERS = [
  ['chainLength', 'Chain length', 60, 260, 1, 'px'],
  ['chainWeight', 'Chain weight (head mass)', 0.2, 3, 0.05, ''],
  ['swingForce', 'Swing force', 200, 2000, 10, ''],
  ['yankStrength', 'Yank strength', 150, 1200, 10, ''],
  ['gravity', 'Gravity', 400, 1600, 10, ''],
  ['hitStop', 'Hit-stop', 0, 3, 0.05, 'x'],
  ['reelSpeed', 'Reel speed', 60, 700, 10, ''],
  ['sliceThreshold', 'Slice threshold', 40, 500, 5, 'px/s'],
  ['aimAssist', 'Aim assist (pad)', 0, 1, 0.05, ''],
  ['tetherTighten', 'Tether winch (body-body)', 0.3, 1, 0.05, 'x'],
  ['fxShake', 'FX: screen kick', 0, 2, 0.05, 'x'],
  ['fxHitStopMax', 'FX: hit-stop ceiling', 0, 0.25, 0.01, 's'],
  ['fxDebris', 'FX: debris amount', 0, 2, 0.05, 'x'],
  ['fxRecoil', 'FX: chain recoil', 0, 2, 0.05, 'x'],
  ['fxImpactFrames', 'FX: impact frames (0 off)', 0, 1, 1, ''],
  ['slowmoScale', 'Air-aim time scale (1 off)', 0.1, 1, 0.05, 'x'],
  ['slowmoMax', 'Air-aim budget', 0.3, 4, 0.1, 's'],
];

const CONTROLS = `
  <div class="cols">
    <div><b>Keyboard + mouse</b>
      <p><i>A D</i> move &middot; <i>W / Space</i> jump &middot; <i>S</i> fast-fall</p>
      <p>Hold <i>left click</i> to throw and hold, let go to release</p>
      <p><i>Right click</i> reel in (in the air with the chain home: slow-mo aim) &middot; <i>Shift</i> yank &middot; <i>E</i> tether</p>
      <p><i>Esc</i> pause</p></div>
    <div><b>Controller</b>
      <p><i>L-stick</i> move &middot; <i>A</i> jump &middot; <i>R-stick</i> aim</p>
      <p>Hold <i>RT</i> to throw, let go to release</p>
      <p><i>LT</i> reel &middot; <i>RB</i> yank &middot; <i>LB</i> tether</p>
      <p><i>Start</i> pause</p></div>
  </div>
  <p class="tip">Hook a ring to swing; reel in mid-air to zip up and vault. Yank at the top of a swing to launch.
  Hold into a wall to slide, jump to kick off. Fling enemies into walls, spikes and each other.
  Brutes are armoured in front: hit them from behind or above, or stagger them first.</p>`;

function fmtTime(s) { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

export class UI {
  constructor(root, actions) {
    this.root = root;
    this.actions = actions;
    root.innerHTML = `
      <div class="title screen">
        <div class="t-name">The Keeper</div>
        <div class="t-sub">climb the keep. take it back.</div>
        <div class="t-best"></div>
        <div class="t-cta">press any key or click to begin a run</div>
        <div class="menu t-modes"><button data-a="explore">Explore (new world)</button><button data-a="resetworld">Reset progress</button><button data-a="classic">Classic keep</button><button data-a="endless" class="t-endless">Endless waves</button></div>
        <div class="t-hint">Esc / Start: controls</div>
      </div>
      <div class="heads screen hidden">
        <div class="h-title">Choose your chain</div>
        <div class="h-rule"><i></i><b></b><i></i><b></b><i></i><b></b><i></i></div>
        <div class="h-sub">each is strongest at something different &middot; more are found in the world</div>
        <div class="menu h-cards">${Object.entries(HEADS).map(([id, H], n) => `
          <button data-a="head:${id}" class="h-card" data-head="${id}">
            <span class="h-key">${n + 1}</span>
            <canvas class="h-art" width="144" height="112"></canvas>
            <span class="h-name">${H.name}</span>
            <span class="h-line">${H.line}</span>
            <span class="h-stats">${Object.entries(H.stats).map(([k, v]) => `<span class="h-stat"><em>${k}</em><span class="h-pips">${'<i class="on"></i>'.repeat(v)}${'<i></i>'.repeat(5 - v)}</span></span>`).join('')}</span>
            <span class="h-pick">choose</span>
          </button>`).join('')}</div>
        <div class="menu h-back"><button data-a="title">Back</button></div>
      </div>
      <div class="pause screen hidden">
        <div class="p-title">Paused</div>
        <div class="menu">
          <button data-a="resume">Resume</button>
          <button data-a="restart">Restart</button>
          <button data-a="controls">Controls</button>
          <button data-a="sound">Sound: on</button>
        </div>
        <div class="controls hidden">${CONTROLS}</div>
      </div>
      <div class="over screen hidden">
        <div class="o-title">The Keeper fell</div>
        <div class="o-stats"></div>
        <div class="o-best"></div>
        <div class="menu"><button data-a="restart" class="o-again">Try again</button><button data-a="title">Title</button></div>
        <div class="o-hint">R / Start</div>
      </div>
      <div class="tuning hidden">
        <div class="t-head">TUNING <span>T to close</span></div>
        <div class="t-rows"></div>
        <div class="t-btns"><button data-a="copy">Copy values</button><button data-a="reset">Reset</button></div>
        <div class="t-msg"></div>
      </div>`;
    this.title = root.querySelector('.title');
    this.heads = root.querySelector('.heads');
    this.headArt = [...root.querySelectorAll('.h-card')].map((b) => ({ id: b.dataset.head, cv: b.querySelector('canvas'), card: b }));
    window.addEventListener('keydown', (e) => {
      if (this.screen !== 'heads') return;
      const k = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (k >= 0 && this.headArt[k]) { e.preventDefault(); this.onButton('head:' + this.headArt[k].id); }
    });
    this.pause = root.querySelector('.pause');
    this.over = root.querySelector('.over');
    this.tuning = root.querySelector('.tuning');
    this.controls = root.querySelector('.pause .controls');
    root.querySelectorAll('.menu button').forEach((b) => {
      b.addEventListener('mousedown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); this.onButton(b.dataset.a); });
    });
    this.title.addEventListener('mousedown', () => this.actions.start('run'));
    this.buildTuning();
    this.showBest();
    this.setScreen('title');
  }

  onButton(a) {
    if (a === 'resume') this.actions.resume();
    if (a === 'title') this.actions.title();
    if (a === 'endless') { if (this.endlessOpen) this.actions.start('arena'); }
    if (a === 'classic') this.actions.start('keep');
    if (a === 'explore') {
      // the first time into the open world, you choose the chain's head
      let head = null; try { head = localStorage.getItem('chaingame.head'); } catch (e) { /* ignore */ }
      if (head) this.actions.start('forest'); else this.setScreen('heads');
    }
    if (a && a.startsWith('head:')) {
      try { localStorage.setItem('chaingame.head', a.slice(5)); } catch (e) { /* ignore */ }
      this.setScreen('title');
      this.actions.start('forest');
    }
    if (a === 'resetworld') {
      // forget the open world's saves: resting stones, abilities, beaten creatures
      try { for (const k of Object.keys(localStorage)) if (k.startsWith('chaingame.world.') || k.startsWith('chaingame.beaten.') || k === 'chaingame.abilities' || k === 'chaingame.head') localStorage.removeItem(k); } catch (e) { /* ignore */ }
      location.reload();
    }
    if (a === 'restart') this.actions.restart();
    if (a === 'controls') this.controls.classList.toggle('hidden');
    if (a === 'sound') { setMuted(!isMuted()); this.pause.querySelector('[data-a="sound"]').textContent = `Sound: ${isMuted() ? 'off' : 'on'}`; }
  }

  showBest() {
    let b = {}, k = {};
    try { b = JSON.parse(localStorage.getItem('chaingame.best') || '{}'); k = JSON.parse(localStorage.getItem('chaingame.keep') || '{}'); } catch (e) { /* ignore */ }
    this.endlessOpen = !!k.cleared || /[?&]endless/.test(location.search);
    const parts = [];
    if (k.cleared) parts.push(`keep held in ${fmtTime(k.bestTime)}  ·  relics ${k.relics}/3`);
    if (b.wave) parts.push(`endless best: wave ${b.wave}`);
    this.title.querySelector('.t-best').textContent = parts.join('   ');
    const e = this.title.querySelector('.t-endless');
    e.textContent = this.endlessOpen ? 'Endless waves' : 'Endless waves: hold the keep to unlock';
    e.classList.toggle('locked', !this.endlessOpen);
  }
  selectedLevel() { return 'keep'; }

  showVictory(world) {
    const d = world.director;
    this.over.querySelector('.o-title').textContent = world.run ? 'The Hall is taken' : 'The keep is held';
    this.over.querySelector('.o-stats').textContent = world.run
      ? `${fmtTime(world.time)}  ·  ${world.kills} defeated  ·  ${d.deaths} falls  ·  relics ${d.relicsTaken.size}  ·  seed ${world.run.seed}`
      : `${fmtTime(world.time)}  ·  ${world.kills} defeated  ·  ${d.deaths} falls  ·  relics ${d.relicsTaken.size}/3`;
    const r = world.keepRecord;
    const best = this.over.querySelector('.o-best');
    best.textContent = r ? `best time ${fmtTime(r.bestTime)}  ·  endless waves unlocked` : '';
    best.classList.remove('new');
    this.over.querySelector('.o-again').textContent = 'Play again';
    this.setScreen('over');
  }

  // the picker's previews: each head drawn by the game's own code, moving as it would
  animateHeads() {
    const step = (ts) => {
      if (this.screen !== 'heads') { this.headAnim = null; return; }
      const t = ts / 1000;
      for (const { id, cv, card } of this.headArt) {
        const g = cv.getContext('2d'), hot = card.matches(':hover');
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
        // everything at 2x, so all three keep the same pixel size
        g.setTransform(2, 0, 0, 2, 0, 0); g.imageSmoothingEnabled = false;
        const sway = Math.sin(t * (hot ? 4 : 1.6) + id.length) * (hot ? 0.3 : 0.15);
        const hx = 46, hy = 30 + Math.sin(sway) * 8;
        // the chain coming in from the left: interlocking links, face-on and edge-on
        const n = 7, end = id === 'scythe' ? hx - 3 : hx - 12;
        for (let i = 0; i < n; i++) {
          const u = i / n, lx = 2 + (end - 2) * u, ly = 12 + (hy - 12) * u + Math.sin(u * Math.PI) * 5;
          if (i % 2 === 0) {
            for (let a = 0; a < 16; a++) { const q = a / 16 * Math.PI * 2; g.fillStyle = Math.sin(q) < -0.3 ? '#c9c4d4' : Math.sin(q) > 0.4 ? '#3a353e' : '#8d8790'; g.fillRect(Math.round(lx + Math.cos(q) * 3), Math.round(ly + Math.sin(q) * 2), 1, 1); }
          } else { g.fillStyle = '#5e5862'; g.fillRect(Math.round(lx - 2), Math.round(ly), 5, 1); g.fillStyle = '#a7a0a8'; g.fillRect(Math.round(lx - 2), Math.round(ly - 1), 4, 1); }
        }
        const ang = Math.atan2(hy - 12, hx - 12) * 0.6 + sway * 0.6;
        if (id === 'scythe') {
          const spr = bladeFor(ang, 1);
          g.drawImage(spr, Math.round(hx - 20), Math.round(hy - 20), 40, 40);
        } else {
          g.setTransform(2, 0, 0, 2, Math.round(hx) * 2, Math.round(hy) * 2);
          paintHead(g, id, ang, 1, t * (hot ? 1.6 : 0.6));
        }
      }
      this.headAnim = requestAnimationFrame(step);
    };
    this.headAnim = requestAnimationFrame(step);
  }

  setScreen(name) {
    this.screen = name;
    this.title.classList.toggle('hidden', name !== 'title');
    this.pause.classList.toggle('hidden', name !== 'pause');
    this.over.classList.toggle('hidden', name !== 'over');
    this.heads.classList.toggle('hidden', name !== 'heads');
    if (name === 'heads' && !this.headAnim) this.animateHeads();
    if (name !== 'pause') this.controls.classList.add('hidden');
    this.root.classList.toggle('interactive', name !== 'none');
  }

  showGameOver(world) {
    this.over.querySelector('.o-title').textContent = 'The Keeper fell';
    this.over.querySelector('.o-again').textContent = 'Try again';
    const wv = world.waves.current;
    this.over.querySelector('.o-stats').textContent = `wave ${wv}  ·  ${world.kills} defeated  ·  ${fmtTime(world.time)}`;
    const b = world.best;
    const best = this.over.querySelector('.o-best');
    best.textContent = world.newBest ? 'new best' : b ? `best: wave ${b.wave}` : '';
    best.classList.toggle('new', !!world.newBest);
    this.setScreen('over');
  }

  buildTuning() {
    const rows = this.tuning.querySelector('.t-rows');
    rows.innerHTML = '';
    this.inputs = {};
    for (const [key, label, min, max, step, unit] of SLIDERS) {
      const row = document.createElement('label');
      row.className = 't-row';
      row.innerHTML = `<span class="t-label">${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><span class="t-val"></span>`;
      const inp = row.querySelector('input'), val = row.querySelector('.t-val');
      const show = () => { val.textContent = `${(+CFG[key]).toFixed(step < 1 ? 2 : 0)}${unit}`; row.classList.toggle('changed', CFG[key] !== DEFAULTS[key]); };
      inp.value = CFG[key]; show();
      inp.addEventListener('input', () => { CFG[key] = +inp.value; show(); saveTuning(); });
      this.inputs[key] = { inp, show };
      rows.appendChild(row);
    }
    this.tuning.querySelector('[data-a="copy"]').onclick = () => {
      const out = {};
      for (const [k] of SLIDERS) out[k] = CFG[k];
      const text = JSON.stringify(out);
      const msg = this.tuning.querySelector('.t-msg');
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(
        () => { msg.textContent = 'Copied. Paste it into the chat.'; },
        () => { msg.textContent = text; });
    };
    this.tuning.querySelector('[data-a="reset"]').onclick = () => {
      resetTuning();
      for (const k of Object.keys(this.inputs)) { this.inputs[k].inp.value = CFG[k]; this.inputs[k].show(); }
    };
  }

  toggleTuning() { this.tuning.classList.toggle('hidden'); }
}
