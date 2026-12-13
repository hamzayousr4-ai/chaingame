// DOM overlay: HUD, banners, help card, end screens and the hidden tuning panel.
import { CFG, DEFAULTS, saveTuning, resetTuning } from '../game/config.js';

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
];

export class UI {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="hud">
        <div class="hearts"></div>
        <div class="wave"></div>
      </div>
      <div class="banner hidden"><div class="b-title"></div><div class="b-sub"></div></div>
      <div class="end hidden"></div>
      <div class="help">
        <div class="help-title">CONTROLS <span>H to hide</span></div>
        <div class="cols">
          <div><b>Keyboard + mouse</b>
            <p>A / D move &middot; W / Space jump &middot; <i>S</i> fast-fall</p>
            <p>Mouse aim &middot; hold <i>left click</i> launch</p>
            <p>let go to release &middot; <i>right click</i> reel / recall</p>
            <p><i>Shift</i> yank &middot; <i>E</i> tether</p></div>
          <div><b>Controller</b>
            <p>L-stick move (down = fast-fall) &middot; R-stick aim</p>
            <p>hold <i>RT</i> launch &middot; let go to release</p>
            <p><i>LT</i> reel &middot; <i>RB</i> yank &middot; <i>LB</i> tether</p>
            <p><i>A</i> jump</p></div>
        </div>
        <p class="tip">Hold into a wall in the air to slide down it, jump to kick off. Land fast to slide; jump out of a slide to keep the speed. Hook the ring to swing; reel in mid-air to zip up and vault. Yank at the top of a swing to launch. Fling grunts into walls, spikes or each other. Brutes' fronts are armoured: hit them from behind or above, or stagger them first.</p>
        <p class="tip dim">T tuning &middot; G debug view &middot; R restart</p>
      </div>
      <div class="start">
        <div class="s-title">CHAIN</div>
        <div class="s-sub">combat prototype</div>
        <div class="s-cta">click or press any button</div>
      </div>
      <div class="tuning hidden">
        <div class="t-head">TUNING <span>T to close</span></div>
        <div class="t-rows"></div>
        <div class="t-btns"><button data-a="copy">Copy values</button><button data-a="reset">Reset</button></div>
        <div class="t-msg"></div>
      </div>`;
    this.hearts = root.querySelector('.hearts');
    this.wave = root.querySelector('.wave');
    this.banner = root.querySelector('.banner');
    this.end = root.querySelector('.end');
    this.help = root.querySelector('.help');
    this.start = root.querySelector('.start');
    this.tuning = root.querySelector('.tuning');
    this.buildTuning();
    this.lastHearts = -1;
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
  toggleHelp() {
    if (this.help.classList.contains('faded')) { this.help.classList.remove('faded', 'hidden'); return; }
    this.help.classList.toggle('hidden');
  }
  hideStart() { this.start.classList.add('hidden'); }

  update(world, dt) {
    const hero = world.hero;
    if (hero.hp !== this.lastHearts) {
      this.lastHearts = hero.hp;
      let h = '';
      for (let i = 0; i < 5; i++) h += `<i class="heart ${i < hero.hp ? '' : 'empty'}"></i>`;
      this.hearts.innerHTML = h;
    }
    const wv = world.waves;
    const t = world.time;
    const time = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    this.wave.textContent = wv.current > 0 ? `WAVE ${wv.current}/${wv.total}  ·  ${wv.remaining} LEFT  ·  ${time}` : time;

    if (world.banner) {
      world.banner.t -= dt;
      this.banner.classList.remove('hidden');
      this.banner.querySelector('.b-title').textContent = world.banner.text;
      this.banner.querySelector('.b-sub').textContent = world.banner.sub || '';
      if (world.banner.t <= 0) world.banner = null;
    } else this.banner.classList.add('hidden');

    if (world.state === 'dead' || world.state === 'cleared') {
      if (this.end.classList.contains('hidden')) {
        this.end.classList.remove('hidden');
        this.end.innerHTML = world.state === 'dead'
          ? `<div class="e-title">FALLEN</div><div class="e-sub">Wave ${wv.current} of ${wv.total} &middot; ${world.kills} killed &middot; ${time}</div><div class="e-cta">R / Start to try again</div>`
          : `<div class="e-title">ALL WAVES CLEARED</div><div class="e-sub">${time} &middot; ${world.kills} killed &middot; ${hero.hitsTaken} hits taken</div><div class="e-cta">R / Start to play again</div>`;
      }
      if (world.state === 'cleared') this.banner.classList.add('hidden');
    } else this.end.classList.add('hidden');
  }
}
