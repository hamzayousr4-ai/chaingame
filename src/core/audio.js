// Generated sound effects with WebAudio. No audio files.
// Every sound is built from oscillators and filtered noise at play time, so
// pitch and loudness can follow the physics (head speed, impact speed).

let ctx = null, master = null, noiseBuf = null;
let muted = false;
let lowpass = null;
// Slow-motion muffles the mix a little (audio keeps playing at normal speed).
export function setSlowmo(k) { if (lowpass && ctx) lowpass.frequency.setTargetAtTime(20000 - 17500 * k, ctx.currentTime, 0.05); }
try { muted = localStorage.getItem('chaingame.muted') === '1'; } catch (e) { /* ignore */ }
export function isMuted() { return muted; }
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('chaingame.muted', m ? '1' : '0'); } catch (e) { /* ignore */ }
  if (master) master.gain.value = m ? 0 : 0.55;
}
const last = {};

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4;
  comp.attack.value = 0.003; comp.release.value = 0.12;
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.55;
  lowpass = ctx.createBiquadFilter(); lowpass.type = 'lowpass'; lowpass.frequency.value = 20000; lowpass.Q.value = 0.5;
  master.connect(lowpass); lowpass.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

function throttle(name, gap) {
  if (!ctx) return false;
  const t = ctx.currentTime;
  if (last[name] && t - last[name] < gap) return false;
  last[name] = t;
  return true;
}

function env(g, t, a, peak, decay) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
}

function noise(t, dur, type, freq, q, peak, attack = 0.002, freqEnd = null) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  const g = ctx.createGain();
  env(g, t, attack, peak, dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + attack + dur + 0.05);
}

function tone(t, type, f0, f1, dur, peak, attack = 0.002) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
  const g = ctx.createGain();
  env(g, t, attack, peak, dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + attack + dur + 0.05);
}

export const sfx = {
  // Chain whoosh: pitch rises with head speed.
  whoosh(speed) {
    if (!throttle('whoosh', 0.11)) return;
    const t = ctx.currentTime;
    const k = Math.min(1, speed / 900);
    noise(t, 0.16 + 0.08 * k, 'bandpass', 500 + 1400 * k, 1.4, 0.12 + 0.22 * k, 0.03, 1800 + 2200 * k);
  },
  clink(vol = 0.5) {
    if (!throttle('clink', 0.045)) return;
    const t = ctx.currentTime;
    const f = 2100 + Math.random() * 900;
    tone(t, 'sine', f, f * 0.98, 0.09, 0.08 * vol);
    tone(t, 'sine', f * 1.63, f * 1.6, 0.06, 0.05 * vol);
    noise(t, 0.03, 'highpass', 5000, 0.7, 0.05 * vol);
  },
  hook() {
    const t = ctx.currentTime;
    tone(t, 'triangle', 900, 620, 0.08, 0.18);
    tone(t, 'sine', 2600, 2500, 0.12, 0.08);
    noise(t, 0.05, 'bandpass', 3000, 2, 0.12);
  },
  taut(strength) {
    if (!throttle('taut', 0.12)) return;
    const t = ctx.currentTime;
    const k = Math.min(1, strength / 600);
    tone(t, 'sine', 150, 70, 0.12, 0.25 * k + 0.08);
    noise(t, 0.04, 'bandpass', 2400, 3, 0.15 * k + 0.05);
    tone(t, 'square', 1800, 1700, 0.03, 0.03 * k);
  },
  slice(power) {
    const t = ctx.currentTime;
    const k = Math.min(1, power / 60);
    noise(t, 0.09 + 0.06 * k, 'highpass', 2500, 0.8, 0.25 + 0.2 * k, 0.001, 900);
    tone(t, 'sawtooth', 700 + 300 * k, 120, 0.12, 0.12 * k + 0.05);
    tone(t, 'sine', 90, 45, 0.14, 0.3 * k);
  },
  thud(impact) {
    if (!throttle('thud', 0.04)) return;
    const t = ctx.currentTime;
    const k = Math.min(1, impact / 700);
    tone(t, 'sine', 110 + 40 * k, 38, 0.18 + 0.1 * k, 0.25 + 0.4 * k);
    noise(t, 0.12, 'lowpass', 900, 0.8, 0.2 + 0.3 * k);
  },
  yank(good) {
    const t = ctx.currentTime;
    noise(t, 0.05, 'highpass', 3500, 1, 0.35);
    tone(t, 'square', 240, 90, 0.07, 0.12);
    if (good) {
      tone(t + 0.02, 'triangle', 1320, 1320, 0.25, 0.14);
      tone(t + 0.02, 'triangle', 1980, 1980, 0.3, 0.08);
    }
  },
  spike() {
    const t = ctx.currentTime;
    noise(t, 0.18, 'bandpass', 1600, 1.2, 0.35);
    tone(t, 'square', 320, 60, 0.18, 0.12);
  },
  hurt() {
    const t = ctx.currentTime;
    tone(t, 'square', 420, 110, 0.22, 0.16);
    noise(t, 0.12, 'lowpass', 1200, 1, 0.2);
  },
  enemyDie(big) {
    const t = ctx.currentTime;
    noise(t, big ? 0.4 : 0.2, 'lowpass', big ? 700 : 1400, 0.9, 0.35, 0.002, 120);
    tone(t, 'sawtooth', big ? 160 : 260, 40, big ? 0.4 : 0.2, 0.14);
  },
  charge() {
    const t = ctx.currentTime;
    tone(t, 'sawtooth', 70, 110, 0.6, 0.12, 0.2);
    noise(t, 0.5, 'lowpass', 300, 1, 0.12, 0.2);
  },
  screech() {
    const t = ctx.currentTime;
    tone(t, 'sawtooth', 1100, 1500, 0.25, 0.05, 0.05);
  },
  jump() {
    if (!throttle('jump', 0.08)) return;
    const t = ctx.currentTime;
    noise(t, 0.06, 'bandpass', 900, 1, 0.06);
  },
  land(v) {
    if (!throttle('land', 0.08)) return;
    const t = ctx.currentTime;
    noise(t, 0.06, 'lowpass', 600, 0.8, Math.min(0.2, v / 3000));
  },
  crush() {
    if (!throttle('crush', 0.25)) return;
    const t = ctx.currentTime;
    tone(t, 'sine', 70, 32, 0.35, 0.45);
    noise(t, 0.25, 'lowpass', 500, 0.9, 0.35, 0.001, 90);
    noise(t, 0.06, 'highpass', 4000, 0.8, 0.25);
  },
  scrape(speed) {
    if (!throttle('scrape', 0.09)) return;
    const t = ctx.currentTime;
    noise(t, 0.09, 'bandpass', 700 + Math.min(1, speed / 500) * 900, 0.9, 0.04 + Math.min(0.06, speed / 8000));
  },
  wallJump() {
    const t = ctx.currentTime;
    noise(t, 0.07, 'bandpass', 1200, 1.2, 0.14);
    tone(t, 'triangle', 300, 520, 0.08, 0.08);
  },
  waveStart() {
    const t = ctx.currentTime;
    tone(t, 'sawtooth', 110, 110, 0.5, 0.12, 0.05);
    tone(t + 0.25, 'sawtooth', 165, 165, 0.7, 0.12, 0.05);
    noise(t, 0.6, 'lowpass', 400, 1, 0.08, 0.1);
  },
  clear() {
    const t = ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.09, 'triangle', f, f, 0.35, 0.12));
  },
  // ---- v0.7 additions ----
  // stone impact: low body plus gritty debris rattle; wood: hollow knock; flesh: dull, short
  stone(impact) {
    if (!throttle('stone', 0.05)) return;
    const t = ctx.currentTime, k = Math.min(1, impact / 800);
    tone(t, 'sine', 90 + 30 * k, 34, 0.22 + 0.12 * k, 0.3 + 0.35 * k);
    noise(t, 0.16 + 0.1 * k, 'lowpass', 1400, 0.7, 0.22 + 0.25 * k);
    for (let i = 0; i < 3 + Math.round(4 * k); i++) noise(t + 0.03 + Math.random() * 0.18, 0.02, 'bandpass', 2400 + Math.random() * 2400, 3, 0.05 + 0.05 * k);
  },
  wood(impact) {
    if (!throttle('wood', 0.05)) return;
    const t = ctx.currentTime, k = Math.min(1, impact / 700);
    tone(t, 'triangle', 220, 140, 0.1, 0.2 + 0.2 * k);
    noise(t, 0.07, 'bandpass', 900, 2, 0.18 + 0.2 * k);
  },
  flesh(impact) {
    if (!throttle('flesh', 0.04)) return;
    const t = ctx.currentTime, k = Math.min(1, impact / 700);
    tone(t, 'sine', 140, 55, 0.12, 0.25 + 0.3 * k);
    noise(t, 0.06, 'lowpass', 700, 1, 0.2 + 0.2 * k);
  },
  release() {
    if (!throttle('release', 0.08)) return;
    const t = ctx.currentTime;
    noise(t, 0.05, 'highpass', 4200, 0.8, 0.08);
    tone(t, 'sine', 1800, 2600, 0.05, 0.04);
  },
  hookBody() {
    const t = ctx.currentTime;
    tone(t, 'triangle', 600, 300, 0.1, 0.2);
    noise(t, 0.06, 'lowpass', 1200, 1, 0.2);
    tone(t, 'sine', 2200, 2100, 0.1, 0.06);
  },
  alert() {
    if (!throttle('alert', 0.15)) return;
    const t = ctx.currentTime;
    tone(t, 'square', 880, 1320, 0.06, 0.05);
    tone(t + 0.06, 'square', 1320, 1320, 0.05, 0.04);
  },
  tell(big) {
    if (!throttle('tell', 0.1)) return;
    const t = ctx.currentTime;
    noise(t, big ? 0.3 : 0.18, 'bandpass', big ? 500 : 1500, 4, 0.08, 0.06, big ? 900 : 2600);
  },
  interrupt() {
    const t = ctx.currentTime;
    tone(t, 'square', 500, 180, 0.12, 0.1);
    noise(t, 0.08, 'bandpass', 2200, 2, 0.15);
    tone(t + 0.04, 'triangle', 1500, 900, 0.1, 0.06);
  },
  hardLand(v) {
    if (!throttle('hardLand', 0.15)) return;
    const t = ctx.currentTime, k = Math.min(1, (v - 400) / 500);
    tone(t, 'sine', 120, 45, 0.14, 0.12 + 0.18 * k);
    noise(t, 0.08, 'lowpass', 800, 0.8, 0.1 + 0.12 * k);
  },
  gate(closing) {
    const t = ctx.currentTime;
    for (let i = 0; i < 6; i++) noise(t + i * 0.045, 0.03, 'bandpass', 1800 + Math.random() * 800, 4, 0.06);
    if (closing) { tone(t + 0.28, 'sine', 80, 40, 0.3, 0.4); noise(t + 0.28, 0.2, 'lowpass', 600, 0.8, 0.3); tone(t + 0.28, 'square', 900, 860, 0.05, 0.05); }
    else tone(t, 'sawtooth', 60, 90, 0.6, 0.06, 0.1);
  },
  shrine() {
    const t = ctx.currentTime;
    [392, 523, 659].forEach((f, i) => tone(t + i * 0.12, 'sine', f, f, 0.9, 0.08, 0.02));
    noise(t, 0.6, 'bandpass', 3000, 2, 0.04, 0.2);
  },
  relic() {
    const t = ctx.currentTime;
    [659, 784, 988, 1318].forEach((f, i) => tone(t + i * 0.07, 'triangle', f, f, 0.6, 0.1));
    tone(t, 'sine', 110, 55, 0.6, 0.2);
  },
  snap() {
    const t = ctx.currentTime;
    tone(t, 'square', 1400, 300, 0.05, 0.08);
    noise(t, 0.05, 'highpass', 3000, 1, 0.2);
  },
  crumble() {
    const t = ctx.currentTime;
    tone(t, 'sine', 60, 28, 0.6, 0.5);
    noise(t, 0.7, 'lowpass', 900, 0.7, 0.4, 0.005, 200);
    for (let i = 0; i < 14; i++) noise(t + 0.05 + Math.random() * 0.6, 0.025, 'bandpass', 1500 + Math.random() * 3000, 3, 0.08);
  },
  tether() {
    const t = ctx.currentTime;
    tone(t, 'triangle', 500, 1400, 0.12, 0.1);
    noise(t, 0.08, 'bandpass', 2600, 2, 0.12);
  },
};

// Wrap every sfx so calls before the context exists are silent no-ops.
for (const k of Object.keys(sfx)) {
  const f = sfx[k];
  sfx[k] = (...args) => { if (ctx && ctx.state === 'running') { try { f(...args); } catch (e) { /* ignore */ } } };
}


// ---------------- music ----------------
// Generated, like everything else: a dark D-minor drone with slow bell notes
// while you explore, and a pulsing low ostinato with a heartbeat drum that
// fades in when a fight starts. It goes through the same master bus, so mute
// and the slow-motion muffle apply to it too.
const SCALE = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0];   // D F G A C D F G
export const music = {
  on: false, intensity: 0, want: 0, next: 0, beat: 0, bus: null, fight: null, drone: [],
  start() {
    if (!ctx || this.on) return;
    this.on = true;
    this.bus = ctx.createGain(); this.bus.gain.value = 0.0001; this.bus.connect(master);
    this.bus.gain.setTargetAtTime(0.22, ctx.currentTime, 2);
    this.fight = ctx.createGain(); this.fight.gain.value = 0.0001; this.fight.connect(this.bus);
    // drone: D and A, slightly detuned, through a dark filter that breathes
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; f.Q.value = 2; f.connect(this.bus);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 160; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    for (const [fr, type, vol] of [[73.42, 'sawtooth', 0.12], [73.9, 'sawtooth', 0.1], [110, 'triangle', 0.12], [36.7, 'sine', 0.3]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = fr; g.gain.value = vol; o.connect(g); g.connect(f); o.start(); this.drone.push(o);
    }
    this.next = ctx.currentTime + 0.5;
    this.timer = setInterval(() => this.tick(), 100);
  },
  setIntensity(k) { this.want = k; },
  bell(t, fr, vol) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = fr; o2.type = 'sine'; o2.frequency.value = fr * 2.76;
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.bus);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    o.start(t); o2.start(t); o.stop(t + 3.3); o2.stop(t + 3.3);
  },
  thump(t, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); g.connect(this.fight); o.start(t); o.stop(t + 0.35);
  },
  pluck(t, fr, vol) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = fr; f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(220, t + 0.25);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(f); f.connect(g); g.connect(this.fight); o.start(t); o.stop(t + 0.35);
  },
  tick() {
    if (!ctx || ctx.state !== 'running') return;
    this.intensity += (this.want - this.intensity) * 0.08;
    this.fight.gain.setTargetAtTime(Math.max(0.0001, this.intensity * 0.9), ctx.currentTime, 0.3);
    const spb = 60 / 92 / 2;   // eighth notes at 92 bpm
    while (this.next < ctx.currentTime + 0.3) {
      const t = this.next, b = this.beat;
      // calm: an occasional bell from the scale
      if (b % 8 === 0 && Math.random() < (this.intensity > 0.5 ? 0.3 : 0.45)) this.bell(t, SCALE[Math.floor(Math.random() * SCALE.length)] * (Math.random() < 0.3 ? 2 : 1), 0.06);
      // fight: heartbeat drum and a low minor ostinato
      if (this.intensity > 0.05) {
        if (b % 8 === 0 || b % 8 === 3) this.thump(t, b % 8 === 0 ? 0.5 : 0.32);
        const pat = [73.42, 73.42, 87.31, 73.42, 98.0, 73.42, 87.31, 65.41];
        if (b % 2 === 0) this.pluck(t, pat[(b / 2) % 8] * (Math.floor(b / 32) % 2 ? 1.122 : 1), 0.09);
      }
      this.next += spb; this.beat++;
    }
  },
};
