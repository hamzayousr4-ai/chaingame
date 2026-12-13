# The Keeper — gameplay audit (v0.6, Dec 2026)

I went through the code and the game itself using scripted test runs and full-resolution captures. The question for each system was whether it is *satisfying*, not whether it works. Items are ordered by how much they hold the game back.

## P0 — why it doesn't feel like a game yet

### 1. Nothing to work toward
- **Problem:** endless waves in one room. Every wave plays in the same space, from the same four doors, with the same three rings. You see everything in the first 10 seconds. The only reward is +1 heart, and the only goal is a bigger number.
- **Cause:** v0.5 was a combat test room, and the wave director was then made the game.
- **Fix:**
  - Build a connected keep of about 4–6 screens with set encounters.
  - Gates seal the room until it is cleared.
  - Shrines act as checkpoints.
  - Relics (chain upgrades and hearts) open new routes and tools.
  - A cracked wall can only be broken by slamming something heavy into it.
  - A final encounter ends the run.
  - Endless waves stay as a side mode, unlocked by finishing the keep.

### 2. The camera never moves
- **Problem:** the arena fits the screen. There is no anticipation, nothing beyond the edge, and no vertical journey. Every enemy is always in view, so there is never a "what's up there?" moment.
- **Cause:** a single-screen 480×270 layout.
- **Fix:**
  - A level larger than the view.
  - A following camera that looks ahead of your movement, frames the ground you are standing on, and stays inside the level edges.
  - A wide painted backdrop with depth movement in both directions.

### 3. The Keeper and enemies are small and hard to read
- **Measured at 1080p:**

  | | World height | Height on screen | Share of screen height |
  |---|---|---|---|
  | Keeper | about 32 world px | 128 px | 12% |
  | Grunt | 14 world px | 56 px | 5% |
  | Flyer | 9 world px | 36 px | 3% |

  Grunts are under half the Keeper's height, so they read as pests rather than opponents. On the painted night sky, dark enemies disappeared (the flyer had to be outlined in v0.6).
- **Cause:** the view shows 480×270 world units. The enemies are simple world-resolution sprites, while the Keeper is drawn at double detail.
- **Fix:**
  - Show 320×180 world units (1.5× zoom), still rendered with sharp, even pixels (×2 internal, integer-scaled to the screen).
  - Grunts become hooded ghouls nearly the Keeper's height, at the same double detail.
  - Brutes become larger than him.
  - Every enemy gets a dark outline and a lit rim.

## P1 — systems that work but feel wrong

### 4. Impact frames read as a stutter
- **Problem:** a crushing hit freezes for 125 ms, then the impact frame adds another 90 ms freeze and blacks out the whole screen. That is about a fifth of a second of total freeze, which reads as lag. The silhouettes are scaled ×1.3 / ×1.18, which breaks the pixel grid (uneven pixels). The 1-pixel rays come from the fine detail layer and don't match the chunky world pixels.
- **Fix:**
  - Two short beats (2 + 2 frames, about 65 ms), with the freeze shortened instead of added to.
  - The high-contrast treatment is confined to a dithered disc around the hit, not the whole screen.
  - Silhouettes are drawn at true size on the pixel grid.
  - The burst is drawn from chunky hand-made pixel star shapes, in world pixels.

### 5. Enemies always know where you are
- **Problem:** everything spawns at a door and presses in at once. There is no patrol, no noticing you and no reaction to being surprised. Hooking a grunt mid-windup cancels the attack silently, so the best tactical move in the game has no feedback. Deaths are a puff of chunks.
- **Fix:**
  - Enemies placed in the level patrol.
  - They detect you through sight range and line of sight, show a "!" alert with a sound, then engage.
  - Hooking or hitting an enemy during its windup interrupts it with a visible stagger, a sound and a short opening.
  - Deaths become a short animation: knocked back, collapse, then break apart.

### 6. The environment is decoration plus three rings
- **Problem:** two crates, three rings and one spike pit. Walls only matter as wall-jump surfaces and things to slam into. Nothing can be broken or dropped.
- **Fix:**
  - Cracked walls that break when a heavy enough body or crate hits them. They hide routes and a relic.
  - Hanging cages on chains: cut the chain and the cage falls on whatever is below.
  - Portcullis gates during encounters.
  - Rings placed so traversal and combat use the same anchors.
  - Spike pits that you can recover from with the chain.

## P2 — good foundations that need finishing

### 7. Chain targeting
- **Problem:** the target marker is a 5-pixel cross. When a ring and an enemy are both near the aim line, the ring wins even if you aimed at the enemy. A successful hook gives sparks and a click, but nothing you would notice in a crowd.
- **Fix:**
  - Pick the target by angle first, then distance, with enemies preferred when the angles are close.
  - The marker becomes the corner brackets from slow-mo aim, always shown on the current target.
  - A hook gives a short white flash on the target and a heavier sound.

### 8. Movement
- **What already works:** coyote time, jump buffering, variable jump height, wall slide and wall jump, auto-mantle, momentum slide, fast-fall, and squash and stretch. These are the healthiest systems in the game.
- **Weak spots:**
  - No landing dust scaled to the fall.
  - No run-start or turn dust.
  - The run reaches full speed very quickly (1500 px/s²), which feels slightly floaty-digital.
  - Nothing in the world rewards vertical movement.
- **Fix:**
  - Tune acceleration a little.
  - Add contact dust and a hard-landing sound and dip scaled to the fall.
  - The keep's vertical shaft gives movement a purpose.

### 9. Audio
- **What already works:** every core action has a generated sound.
- **Missing:**
  - chain release
  - enemy alert
  - grunt attack telegraph
  - breaking stone
  - gates
  - pickups and shrines
  - a distinct hard landing
- **Repetition:** "thud" is used for six different events, with only the pitch changed.
- **Fix:** add the missing sounds, and vary thuds by material and tier.

## P3

### 10. Onboarding
- **Problem:** the controls only appear in the pause menu, and nothing teaches the chain.
- **Fix:** the first area is a quiet yard with a ring over a gap and two patrolling grunts. Short hint lines appear the first time they are useful.


---

## Status after v0.7

**Done**
- **P0-1, a reason to keep going:** the connected keep has six encounters, gates, shrines, relics, a secret behind cracked stone, a final hall and a victory screen. Endless waves are now an unlockable side mode.
- **P0-2, camera:** a following camera in a level about 4 by 3 screens, with real vertical travel in the shaft and down through the rampart gap.
- **P0-3, scale:** 1.5x zoom. Enemies are resized and repainted at the Keeper's detail, with outlines and rim light.
- **P1-4, impact frames:** about 67 ms, inside the hit-stop, local to the hit, on the pixel grid.
- **P1-5, enemies:**
  - done: patrol, sight-based noticing with a "!", alerting allies, losing interest, visible interrupts, death animation
- **P1-6, environment:**
  - done: cracked stone, hanging cages, portcullis gates, spike chasm, ring placement checked for traversal
  - checked by scripted tests: every ledge hop in the shaft, both ways across the rampart gap, the chasm crossing by hook + jump + reel
- **P2-7:**
  - done: hook confirmation (flash and sound), always-on target brackets, ring highlight
- **P2-8:**
  - done: landing feedback by height, push-off and skid feedback
- **P2-9, audio:** the missing sounds were added and impacts now vary by material.
- **P3-10, onboarding:** contextual one-time hints.

**Partly done**
- **Chain targeting:** when a ring and an enemy are on the same line, the nearer one still wins. That is physically honest, but it may need an enemy preference on controller.
- **Movement:** acceleration values are unchanged. I left them alone until someone plays it.
- **Performance:** frame time is steady at 60 fps in normal fights at 1080p. A stress test with an impact frame every 0.4 s showed occasional spikes to about 30 ms (headless software rendering).

**Outstanding**
- No person has played the keep yet. Encounter difficulty, hint timing and camera feel need human hands.
- The flyer and brute would benefit from more animation frames, such as a turn and a hurt pose.
- Music is not started.


## v0.7.1 fixes
- **Chasm:** there is now a raised step at the chasm's edge, and the ring hangs a little higher. A plain swing from the step crosses with no reeling; the lowest point of the arc stays 24 px above the far floor. Hook + jump + reel still works and is faster.
- **Targeting:**
  - Mouse: the chain goes for whatever on the aim line is nearest the cursor, so a ring no longer steals a throw you pointed at an enemy behind it.
  - Controller: an enemy or crate on the line beats a ring.
- **Music:** generated, like the sound effects. A dark D-minor drone with slow bells while exploring; a heartbeat drum and low ostinato fade in during fights. It goes through the same mute and slow-motion filter.
- **More poses:** a hurt flinch for all three enemies, and a brute turn in which the shield swings across the body, so you can see the opening while it turns.
- **Bot playtest:** a scripted player using real inputs (aim, throw, yank, jump when threatened) ran every encounter. It found and fixed these bugs:
  - **Bridge:** reinforcements landed on the rampart and wandered off, so the area could never be cleared. They now drop through the rampart gap.
  - **Well:** reinforcements landed on the shaft ledges and stood above you. They now drop to the floor, and grunts on a ledge walk off the end to reach you below.
  - **Doorways:** brutes stepping out of a doorway could spawn inside the wall and fall out of the world. Spawns now clear the wall at any body width, in both modes.
  - **Safety valve:** an enemy that falls out of the world, or stays knocked out of its area for 6 s, is removed so progress never blocks.
- **Difficulty:** the bot cleared every area without taking damage. Aiming perfectly every time, it hooks and yank-flings everything on the first throw. That is a crude player, but it suggests the keep may be easy for anyone who learns the yank. Tune after a human run.
