// Unified input: keyboard + mouse and the Gamepad API (standard mapping).
// Game code reads actions, never raw keys:
//   held:    left, right, jump, launch, reel
//   pressed: jump, launch, reel, yank, tether, tuning, restart, debug, help
// "pressed" flags stay set until consume() is called after a sim step, so a
// press during hit-stop is never lost.

const KEYMAP = {
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyW: 'jump', Space: 'jump', ArrowUp: 'jump',
  ShiftLeft: 'yank', ShiftRight: 'yank',
  KeyE: 'tether',
  KeyT: 'tuning',
  KeyR: 'restart',
  KeyG: 'debug', F9: 'snapshot',
  KeyH: 'help',
  Escape: 'pause', KeyP: 'pause',
  KeyS: 'down', ArrowDown: 'down',
};

// Standard gamepad: 0 A, 4 LB, 5 RB, 6 LT, 7 RT, 8 Select/View, 9 Start/Menu
const PADMAP = { 0: 'jump', 4: 'tether', 5: 'yank', 6: 'reel', 7: 'launch', 8: 'tuning', 9: 'pause' };

export class Input {
  constructor(canvasEl, toInternal) {
    this.held = {};
    this.pressed = {};
    this.mouse = { x: 240, y: 135 };
    this.toInternal = toInternal;
    this.device = 'kbm';          // 'kbm' | 'pad'
    this.moveX = 0;
    this.moveY = 0;
    this.aimStick = { x: 0, y: 0, active: false };
    this.padPrev = {};
    this.onFirstInput = null;

    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      const a = KEYMAP[e.code];
      if (!a) return;
      e.preventDefault();
      if (!this.held[a]) this.pressed[a] = true;
      this.held[a] = true;
      this.device = 'kbm';
      this._first();
    });
    window.addEventListener('keyup', (e) => {
      const a = KEYMAP[e.code];
      if (a) this.held[a] = false;
    });
    canvasEl.addEventListener('mousemove', (e) => {
      const p = this.toInternal(e.clientX, e.clientY);
      this.mouse.x = p.x; this.mouse.y = p.y;
      this.device = 'kbm';
    });
    canvasEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const a = e.button === 0 ? 'launch' : e.button === 2 ? 'reel' : e.button === 1 ? 'tether' : null;
      if (!a) return;
      if (!this.held[a]) this.pressed[a] = true;
      this.held[a] = true;
      this.device = 'kbm';
      this._first();
    });
    window.addEventListener('mouseup', (e) => {
      const a = e.button === 0 ? 'launch' : e.button === 2 ? 'reel' : e.button === 1 ? 'tether' : null;
      if (a) this.held[a] = false;
    });
    canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => { this.held = {}; });
  }

  _first() {
    if (this.onFirstInput) { const f = this.onFirstInput; this.onFirstInput = null; f(); }
  }

  // Called once per frame before simulation.
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }

    let kx = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0);
    let ky = this.held.down ? 1 : 0;
    this.aimStick.active = false;

    if (pad) {
      const dz = (v) => (Math.abs(v) < 0.2 ? 0 : v);
      const lx = dz(pad.axes[0] || 0), ly = dz(pad.axes[1] || 0);
      const rx = dz(pad.axes[2] || 0), ry = dz(pad.axes[3] || 0);
      let anyPad = Math.abs(lx) > 0 || Math.abs(rx) > 0 || Math.abs(ry) > 0;
      const btn = (i) => {
        const b = pad.buttons[i];
        if (!b) return false;
        return i === 6 || i === 7 ? b.value > 0.35 : b.pressed;
      };
      for (const [i, a] of Object.entries(PADMAP)) {
        const down = btn(+i);
        if (down) anyPad = true;
        const was = this.padPrev[i];
        if (down && !was) { this.pressed[a] = true; this._first(); }
        if (down !== was) this.held[a] = down || (a === 'launch' && this._mouseLaunch);
        this.padPrev[i] = down;
      }
      if (anyPad) this.device = 'pad';
      if (this.device === 'pad') {
        if (Math.abs(lx) > 0) kx = lx;
        if (ly > 0.55) { ky = 1; if (!this._padDown) this.pressed.down = true; }
        this._padDown = ly > 0.55;
        const rmag = Math.hypot(rx, ry), lmag = Math.hypot(lx, ly);
        if (rmag > 0.3) this.aimStick = { x: rx / rmag, y: ry / rmag, active: true };
        else if (lmag > 0.3) this.aimStick = { x: lx / lmag, y: ly / lmag, active: true };
      }
    }
    this.moveX = Math.max(-1, Math.min(1, kx));
    this.moveY = ky;
  }

  consume() { this.pressed = {}; }
}
