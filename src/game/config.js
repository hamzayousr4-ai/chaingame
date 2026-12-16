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

// ---- chain heads (the open world): chosen at the start, each with its own strengths.
// cfg: multipliers on the defaults above. cut: slice damage; knock: how far a hit throws;
// hooksEnemies: whether a thrown head catches enemies (the Mauler smashes them instead);
// slam: the hero's slam shockwave. None is better overall: each trades one thing for another.
export const HEADS = {
  scythe: {
    name: 'Scythe', line: 'A curved blade. Quick to throw, quick to return; cuts on fast swings.',
    pros: ['Fastest throws and recovery', 'Cuts', 'Hooks anything'], cons: ['Lighter knockback', 'Average swings'],
    cfg: { launchSpeed: 1.08, throwCooldown: 0.75, retractSpeed: 1.15 }, cut: 1, knock: 1, hooksEnemies: true, slam: 1,
    stats: { Damage: 3, Knockback: 2, Swing: 3, 'Throw speed': 5, Grip: 4, Slam: 3 },
  },
  hook: {
    name: 'Hook', line: 'An iron hook that never slips. Grab, drag and throw.',
    pros: ['Strongest swings', 'Drags enemies easily', 'Harder yanks and throws'], cons: ['Barely cuts'],
    cfg: { chainWeight: 0.86, swingForce: 1.22, yankStrength: 1.28, hookedLightness: 1.5, launchSpeed: 1.06 },
    cut: 0.3, knock: 0.8, hooksEnemies: true, slam: 1,
    stats: { Damage: 1, Knockback: 2, Swing: 5, 'Throw speed': 4, Grip: 5, Slam: 3 },
  },
  mauler: {
    name: 'Iron Mauler', line: 'A spiked iron ball. Slow and heavy; crushes and sends enemies flying.',
    pros: ['Crushing hits', 'Huge knockback', 'Bigger slam'], cons: ['Slow throw', 'Weaker swings', "Can't hook enemies"],
    cfg: { chainWeight: 2.2, launchSpeed: 0.66, retractSpeed: 0.62, throwCooldown: 1.5, swingForce: 0.85, sliceThreshold: 0.6, reelSpeed: 0.6 },
    zipRamp: false,                   // too heavy to zip: it hauls you in at a steady pace
    cut: 1.45, knock: 1.8, hooksEnemies: false, slam: 1.5,
    stats: { Damage: 5, Knockback: 5, Swing: 2, 'Throw speed': 1, Grip: 2, Slam: 5 },
  },
};
export function applyHead(id) {
  const keys = new Set(Object.values(HEADS).flatMap((h) => Object.keys(h.cfg)));
  for (const k of keys) CFG[k] = DEFAULTS[k];
  const H = HEADS[id] || HEADS.scythe;
  for (const [k, m] of Object.entries(H.cfg)) CFG[k] = DEFAULTS[k] * m;
}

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
