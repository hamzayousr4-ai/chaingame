// Every number that shapes the feel lives here.
// The tuning panel (T) edits these live and saves them to localStorage.

export const DEFAULTS = {
  // --- exposed in the tuning panel ---
  chainLength: 150,     // px, max reach of the chain
  chainWeight: 1.05,    // mass of the scythe head (hero is 3)
  swingForce: 900,      // px/s^2 tangential push while swinging / whirling the head
  yankStrength: 520,    // px/s closing speed added by a yank
  gravity: 900,         // px/s^2
  hitStop: 1.0,         // multiplier on all hit-stop durations
  reelSpeed: 260,       // px/s rope shortening on reel
  sliceThreshold: 180,  // px/s relative speed below which the scythe does no damage
  aimAssist: 0.6,       // 0..1 controller aim pull toward hookables

  // --- internal (not on the panel yet) ---
  launchSpeed: 720,
  retractSpeed: 950,
  stowLength: 26,
  relaunchAt: 0.25,
  throwCooldown: 0.5,   // s between throws, so mashing can't machine-gun stabs
  stabCooldown: 1.2,    // s before the same enemy can be stab-damaged again     // chain must come back to this fraction of max length before it can be thrown again
  heroMass: 3,
  heroRun: 140,
  heroSprint: 215,      // top speed after running a while
  sprintBuild: 0.8,     // s of running to reach it
  slamSpeed: 820,       // px/s straight down
  barkHops: 5,          // climbing kicks up a trunk before you must touch ground
  heroAccelGround: 1500,
  heroAccelAir: 800,
  heroFriction: 1700,
  heroJump: 360,
  wallJumpX: 235,       // px/s sideways kick off a wall
  wallJumpY: 345,       // px/s upward
  heroHP: 5,
  sliceDamage: 0.12,      // damage per px/s above slice threshold
  impactThreshold: 170,   // px/s wall/ground impact before flung bodies take damage
  impactDamage: 0.45,
  bodyHitThreshold: 150,  // px/s relative speed for body-vs-body damage
  bodyHitDamage: 0.45,
  whiplashThreshold: 280, // px/s velocity removed by a tethered/anchored chain snap
  whiplashDamage: 0.5,
  diveSpeed: 330,
  hookedLightness: 1.8,   // hooked enemies swing as if this many times lighter (only collisions hurt, so swinging must be easy)
  tetherTighten: 0.55,
  // --- impact feedback (all on the tuning panel) ---
  fxShake: 1.0,          // screen kick strength
  fxDebris: 1.0,         // particle amount
  fxImpactFrames: 1,     // 1 = show high-contrast impact frames on crushing hits
  fxRecoil: 1.0,         // chain recoil / deformation strength
  fxHitStopMax: 0.14,    // s, ceiling on any single hit-stop
  // --- air-aim slow motion ---
  slowmoScale: 0.3,      // time scale while aiming in the air (1 = off)
  slowmoMax: 1.4,        // s of real time per airborne stretch
  tetherTime: 5,
  yankCooldown: 0.35,
};

const KEY = 'chaingame.tuning.v2';

export const CFG = { ...DEFAULTS };

export function loadTuning() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k of Object.keys(saved)) if (k in DEFAULTS) CFG[k] = saved[k];
  } catch (e) { /* storage unavailable: use defaults */ }
}

export function saveTuning() {
  const changed = {};
  for (const k of Object.keys(DEFAULTS)) if (CFG[k] !== DEFAULTS[k]) changed[k] = CFG[k];
  try { localStorage.setItem(KEY, JSON.stringify(changed)); } catch (e) { /* ignore */ }
}

export function resetTuning() {
  Object.assign(CFG, DEFAULTS);
  saveTuning();
}
