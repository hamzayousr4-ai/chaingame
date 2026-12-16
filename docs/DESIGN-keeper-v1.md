# THE KEEPER (chaingame) — Design (v0.5)

**Pitch.** Side-on pixel-art wave survival. The hero has one weapon: a heavy chain with a scythe head. You don't press "attack". You hook things, and physics does the damage. Easy to operate, hard to master.
**Goal of this prototype.** Find out whether swinging the scythe and flinging enemies feels amazing with placeholder art. If it doesn't, we fix that before adding anything else.

## 1. Combat rules
| Rule | How it works in code |
|---|---|
| **One chain button, context-sensitive** | Launch the head toward your aim. What it hits decides what happens: **enemy** → connect (tension depends on weight), **iron ring** → anchor and swing, **wooden object** → pull or reposition, **bare stone** → bounce off and slide back. |
| **Damage = impact speed** | Scythe head vs enemy: damage scales with relative speed above a *slice threshold* (~180 px/s), so slow drags do 0. Enemies slammed into walls, ground, crates or each other take damage from their own impact speed. Spikes kill grunts and flyers instantly and do heavy damage to brutes. |
| **Weight decides who moves** | Every body has a mass. Chain tension is resolved by inverse mass: light enemies fly to you, heavy ones drag you to them, anchors (infinite mass) make you swing. |
| **Yank** | A sharp impulse down the chain, split by mass. Timing a yank at the peak of a swing (the speed is along the chain) adds a launch bonus. Short cooldown (~0.35 s). |
| **Tether (signature move)** | While hooked to A, press Tether and aim: your end of the chain flies off and pins to B. A and B are now linked by a free chain and you're unarmed until you recall (or it breaks after ~4 s / when stretched too far). Examples: tie a charging brute to the pillar so its own momentum slams it down; tie a flyer to a crate; tie two grunts together and let them clothesline each other. |
| **Traversal serves combat** | Swinging is for escaping, repositioning and dive attacks: releasing at speed carries your momentum, and landing on an enemy from a swing hurts it. No puzzles. |
| **Readability** | Visual language only. Iron rings = hookable anchors, wood grain = movable, red-tinged rows = spikes. Aim hint: a short dotted line (~40 px) plus a small tick when the line would hit something hookable. No glow. |

## 2. Hero
Run with acceleration and friction, coyote time, a jump buffer and variable-height jumps. 5 HP with short invulnerability after a hit, plus knockback. The chain is ~22 Verlet segments (max length is tunable). The hero is the base particle, so a taut chain really constrains the hero.
**Chain states:** `stowed → flying → hooked(target) → retracting`, plus `tethered`.
**Verbs:** launch, hold (stay hooked), release (let go; the chain goes slack and auto-retracts), reel/recall (pull in; with nothing hooked it snaps the chain home), yank, tether.

**Look (placeholder):** based on `art/reference/hero-idle.png`, the canonical idle pose. Spiky white hair with a stray strand on top, black face mask, cream scarf and shoulder mantle, dark tunic with a maroon sash and round buckles, fingerless gloves, baggy dark trousers, strapped boots. The chain hangs from his leading hand and pools on the ground. No cape in idle. The cape and sprite sheet in `art/reference/` are concepts only. The scythe head is not in the reference art yet.

## 3. Arena (one room, 480×270 internal pixels, scaled up in whole steps)
Ground floor, two floating ledges (left-high, right-low), a central stone pillar with an **iron ring** near the top, a solid wall on the right, a **spike pit** in the floor to the left of centre, and **2 wooden crates** (added so the movable-object and slam rules have something to act on). Enemies spawn from the screen edges and the top.

## 4. Enemies
| Enemy | Mass | HP | Behaviour | Intended counter |
|---|---|---|---|---|
| **Grunt** | 1 | 30 | Walks up, short windup, then a lunge swipe. Comes in groups. | Hook and yank it into you, slice it, or fling it into the pit or a wall. A thrown grunt hurts whatever it hits. |
| **Brute** | 7 | 160 | Slow. Telegraphed charge (windup ~0.8 s) that stuns it if it hits a wall. Scythe hits under high speed barely scratch it. | Hooking it drags *you* in, so use that for dive attacks. Better: tether it to the pillar or a crate mid-charge, or bait it into the wall or pit. |
| **Flyer** | 0.6 | 20 | Hovers out of reach, then dives at you along a telegraphed line. | Hook it and yank it into the ground or spikes, or tether it to a grunt. |

## 5. Waves (3 s breather between waves)
1. 4 grunts (teaches hook and yank)
2. 6 grunts + 2 flyers
3. 1 brute + 4 grunts (teaches tether and walls)
4. 1 brute + 3 flyers + 5 grunts
5. 2 brutes + 3 flyers + 8 grunts, staggered spawns

After wave 5: a "Cleared" screen with time and hits taken. R restarts.

## 6. Game feel
All collision feedback runs through the impact director (see v0.6): tiered hit-stop, directional camera kick, bursts, debris, chain recoil, impact poses and impact frames. Air-aim slow motion on right mouse / LT. Knockback along the impact normal. Pixel spark particles plus a brief flash on the hit enemy. Chain links clink when slack and go taut with a snap. All sound is generated live with WebAudio: whoosh (pitch follows head speed), clink, taut snap, slice, thud (scaled by impact), yank crack, spike hit, hurt, wave start and clear.

## 7. Controls
| Action | Keyboard + mouse | Controller |
|---|---|---|
| Move | A / D | Left stick |
| Jump | W / Space | A |
| Aim | Mouse | Right stick (falls back to left stick), with light aim assist: ~12° cone toward hookables |
| Launch / hold (release = let go) | Left mouse | RT |
| Reel / recall | Right mouse | LT |
| Yank | Shift | RB |
| Tether *(not in your mapping; my proposal)* | E | LB |
| Tuning panel / restart | T / R | Select / Start |

## 8. Tuning panel (T, hidden by default)
Sliders: chain length, chain weight, swing force (air control while hooked), yank strength, gravity and hit-stop scale. Also on the panel: reel speed, slice threshold and aim assist strength. Values are saved to `localStorage`, and a "copy values" button lets you paste a tune back to me.

## 9. Tech choice
**Plain JavaScript (ES modules) + Canvas 2D, no engine, no build step.** It's the right call here because the whole game *is* the chain physics, and we need direct control over it. Box2D-style engines (Matter.js, Planck) make ropes springy and hard to tune, and they don't do "mass decides who moves" or tethers out of the box.
- **Physics:** fixed 120 Hz step. Verlet particles for the chain with 10–12 constraint iterations. Swept circle-vs-box collision so the chain wraps around the pillar and ledge corners. Characters are boxes with velocities, joined to the chain by mass-weighted distance constraints.
- **Rendering:** low-res offscreen canvas (480×270) blown up with nearest-neighbour scaling for crisp pixels, plus a camera with shake.
- **Input:** keyboard, mouse and the Gamepad API (standard mapping).
- **Files:** `index.html`, `src/main.js`, and `src/core/` (loop, input, audio, camera, particles, math), `src/physics/` (verlet, collide), `src/game/` (hero, chain, enemies, arena, waves, combat), `src/ui/` (hud, tuning).
- **Hosting:** GitHub Pages from this repo (free) plus a private Claude artifact link for quick sharing.

## 10. Known risks (to watch in playtest)
- Fast chains can tunnel through thin geometry or jitter while wrapped. Mitigation: more sub-steps and thicker collision; this is the first thing to check.
- Mass-weighted tension can feel floaty if gravity and chain weight are off. That's why the tuning panel exists.
- Tether needs a 6th button. If it feels clumsy, the alternative is "double-tap launch while hooked".
- There are no touch controls, so it won't be playable on iPhone in this version.

## 10b. Art direction target (later, after gameplay is locked)
Reference: `art/reference/world-mood-target.png`. It's the look to aim for, but **less detailed**. Art waits until the movement, physics and enemy behaviour feel right.
- **Palette:** cool moonlit violet and plum, not the warm red dusk the prototype uses. A pale full moon is the main light. Deep red is kept for small accents (banners, spikes, enemy eyes). A warm lantern or brazier glow appears sparingly.
- **Depth:** 3–4 parallax layers. Near silhouettes of foliage and stone, a mid layer of ruined aqueduct arches and spires, layered fog bands, and the distant castle against the moon.
- **Set dressing:** crumbling brick with chunky edges, overhangs with hanging stalactite trim, chains and lanterns hanging from beams, torn red banners, ivy, a statue with a brazier. Hanging chains fit the theme, and they could later double as hookable anchors (iron rings stay the hookable language).
- **Hero:** matches `hero-idle.png` and already sits well in this scene.
- **"Less detailed" means:** fewer texture pixels per tile, flatter colour fields and a smaller palette per layer. Keep the silhouettes and the depth, and drop the noise. The gameplay layer must stay the most readable thing on screen.

## 11. Build log (v0.2, first playable, Dec 2026)
Changes made while building, after physics testing showed problems with the v0.1 rules:
- **Throw hooks, swing slices.** A thrown head flies at 720 px/s, so under the v0.1 rule every throw sliced grunts dead and "hook an enemy" never happened. Now the first straight throw *bites and connects* (5 stab damage). Slicing only applies once the chain is swinging, whipped by a yank or returning (returning slices do half damage).
- **Whirl control.** Holding launch with nothing hooked, the head follows your aim: it matches how fast you sweep the aim (a flick is a whip) and springs toward where you point. The chain gathers slack when the head comes in and pays back out when it pulls taut. Planted feet resist being dragged by the spin; in the air it pulls you.
- **Tether = leash or winch.** Tethered to an anchor (the ring) the chain only takes up slack, so a charging brute snaps it and takes damage. Tethered between two movable things it winches them together (tuning slider "tether winch"). Snap damage counts only speed *away* from the anchor that the chain kills, not the chain's own pull.
- **The ring sits on an iron post** above the pillar. Flush on top, almost every throw from the ground hit the stone first.
- **Aim tick is honest.** It's tested against walls grown by the chain end's size, and in tether mode it shows a red x when the far end can't reach.
- **Heavy drag.** A taut chain to anything heavier than you cuts your ground grip to 15%, so brutes really drag you.
- **Rope model.** A mass-weighted length constraint that wraps around static corners (pivots). It moves the bodies and transfers momentum. ~24 Verlet links pinned along it are what you see. They sag and drape when slack and snap onto the rope line when taut.

- **No spam.** Throws have a 0.5 s cooldown and the chain must be ~75% home before re-throwing. A stab damages the same enemy at most once per 1.2 s, and a quick tap's return trip doesn't slice. Mashing went from 75 to 10 damage per 2 s; damage should come from physics (flings, slams, swings), not clicking.
- **Chain:** 150 px, head mass 1.05 (playtest: slightly heavier felt better).

### v0.3: enemy behaviour + movement polish
- **Attack director (revised after playtest: "waiting felt unnatural"):** nobody queues. Every enemy presses in with its own speed, comfort distance and rhythm: it advances, hesitates, backs off after swinging and shuffles. It attacks whenever it's ready and in reach. The director only spaces attack *starts* apart (wave 1: 0.8 s → wave 5: 0.32 s) and caps how many are mid-attack (2–4 by wave). Flyers: 1 diver at a time. Standing still now gets you hit about every second.
- **Enemies never stand on each other** (no grunt towers), and grunts stop at the spike pit's lip unless they're jumping it (a charging brute still runs in: baiting it is a tactic).
- **Grunts:** spread out, climb onto ledges (straight up from the edge, then step across), and jump the pit cleanly. From wave 2 they sometimes hop back from a thrown chain (12–33% by wave). After being flung they're knocked **down** and get back up (about 0.8 s, harmless). When hooked they dig in and pull away; they lose, because they're light.
- **Brutes:** armoured front. Scythe hits from the front clang off and bounce the head. From behind or above: ×0.7. While **staggered** (wall, spikes, tether snap): ×1.25, the plate drops and the HP bar turns orange. They take 0.65 s to turn around, so getting behind them is a real opening. A close-range smash in front (2 damage) replaces walking into you.
- **Flyers:** sidestep fast scythe swings. A flyer hooked mid-dive keeps its dive momentum and slams into the ground (usually lethal).
- **Arena:** the pillar is now a broken pillar with a 40 px gap at its base. The solid version split the floor in two, and enemies could never cross.
- **Hero movement:** lean into runs, along the rope while swinging, toward throws and away on yanks. Squash on landing, stretch on jumps, afterimages above ~430 px/s.
- **New moves:** fast-fall (S / stick down in the air) for deliberate dive attacks. Zip: reel in the air while hooked to the ring to fly up fast, then vault over it. Reeling mid-swing speeds the swing up (a third of true angular-momentum gain). You can't reel past a corner the chain is wrapped on.

### v0.4: movement
- **Wall slide:** airborne, touching a wall (the side walls, the pillar or a ledge face) and holding into it caps the fall at 95 px/s. You face away from the wall with a hand braced on it.
- **Wall jump:** jump while sliding, or up to 0.12 s after leaving the wall. Kicks off at 235 px/s sideways and 345 px/s up. For 0.16 s, input back toward the wall is ignored so you actually leave it. Chained jumps off the *same* wall lose 28% height each (about 160 px max climb). Alternating walls or landing resets it.
- **Momentum slide:** landing or swinging in faster than run speed slides you along the floor (decel 380 px/s²) instead of stopping dead. Jumping out of a slide keeps the speed (+8%).
- **Auto-mantle:** pushing into a ledge whose lip is up to 13 px above your feet pops you onto it.
- **Jump arc:** fall gravity ×1.22, apex float ×0.55 while jump is held. Neither applies while on the chain, so swings stay physically true.
- **Arena:** a visible left wall replaces the invisible bound, so both sides can be wall-jumped. The left ledge moved 4 px right, and the left spawn is at x 26.

### v0.5: a proper game, "The Moonlit Keep"
- **Arena redesigned around the chain:** two towers whose inner faces are wall-jump walls, each with a balcony (y 152) and an overhanging beam (y 38–50). Three iron rings hang in a swing network: left (128,100) under the left beam, centre (240,96) from a broken aqueduct span, right (352,100). Each can be hooked from about 13 floor positions, and their swings cross the room. The spike pit (x 216–264) sits under the centre ring. Crates: one on the floor (x 160), one on the right balcony. Enemies step out of four tower doorways (floor and balcony on each side). Red eyes glow in a doorway 0.7 s before an enemy steps out. Flyers come from the sky.
- **Endless waves:** each wave has a budget of 3 + 1.7n (Surge +5), spent on grunts (1), flyers (1.6, from wave 2) and brutes (4.5, from wave 3). Themes: "From above" every 4th wave, "Surge" every 5th, "Iron" every 7th. Enemies arrive in groups with gaps that shrink as waves rise. Clearing a wave heals 1 heart, followed by a 4 s breather. After wave 6, enemy HP rises 5% per wave (capped at ×2) and grunts get a little faster. The attack director scales with the wave number. Personal bests (wave, kills, time) are saved locally.
- **Game shell:** title screen over the live arena, Esc / Start to pause (resume, restart, controls, sound), and a game-over card with your best. A subtle pixel-font HUD: hearts top-left, wave number and a dot per enemy left top-right, short fading banners.
- **Art:** the moonlit palette and set dressing from `art/reference/world-mood-target.png`: violet sky, big moon, drifting clouds, castle and aqueduct in layered fog with slight parallax, chunky stone with hanging trim, ivy, torn red banners, swaying lanterns and a brazier with warm light, a statue, dark foreground foliage, drifting motes. The hero sprite is the user's `art/reference/keeper-sprite.png`, used pixel-for-pixel for the head-to-hips (drawn chain removed). The legs are drawn in code in its colours so they animate. The game renders at **2× (960×540)** so the hero keeps that detail, while the world and physics stay 480×270 units. A stowed chain hangs behind the hero; a thrown one is drawn in front.
- **Next:** enemies still use the old simple sprites and should get the same art treatment.

### v0.6: backdrop, impact system, air-aim slow motion
- **Backdrop:** the user's painted backdrop (`art/reference/backdrop.png`) is the sky and distance layer (resampled to 500×282 world px, 48 colours, slight parallax, fog band in front). The arena stone is hand-shaded to sit at the same level of detail: irregular bricks with lit edges, chips, cracks and missing stones, lumpy capstones with pale grass, crumbled ledge ends, grime and ambient-occlusion toward the floor and under ledges, and ivy on the tower faces.
- **Impact director (`src/game/impact.js`):** every significant collision (scythe slice or stab, a flung body hitting stone, bodies hitting each other, a dive, an armour clang, spikes) goes through `impacts.hit()`. It rates intensity 0–1 from relative speed above a per-kind floor, the target's weight and the mover's momentum (speed × √mass). That picks one of four responses:
  - **light** (< 0.3): sparks, a 1-frame flash, about 20 ms of hit-stop, no shake.
  - **heavy** (< 0.7): pixel streak burst, chips in the enemy's colours, chain recoil, an impact pose (squash along the hit), 40–80 ms stop, and a small directional camera kick.
  - **crush** (≥ 0.7): all of heavy, plus a **two-beat impact frame**. The scene drops to near-black with white silhouettes of the Keeper, the chain and an exaggerated (×1.3, stretched along the hit) struck enemy, a jagged red/white pixel starburst and speed lines. Then the frame inverts for the second beat. About 75 ms in real time.
  - **env**: stone chips in that surface's lit tones, dust sprayed along the wall plane, a crack decal that fades over about 4 s, the impact pose, and a kick along the normal. Very hard slams also get the impact frame.
- **Rules:**
  - One response per (target, kind) per 0.12 s, so the same collision never answers twice.
  - Hit-stop takes the max and never sums. It is capped (`fxHitStopMax`) and damped to 35% if another stop ended within 80 ms.
  - Impact frames have a 0.6 s cooldown, so combos don't strobe.
  - Shake is a capped, spring-damped directional kick, with only a little random trauma for deaths and brute slams.
  - Hit-stop freezes the simulation only. Audio, particles (at 15%), camera, rendering and input keep running, and presses during a stop are queued.
- **Chain recoil:** on a chain hit, the links near the head get a backward kick and an alternating kink (Verlet offset), flash white for a couple of frames, and the blade jolts back.
- **Air-aim slow motion:**
  - **Trigger:** airborne (not wall-sliding) with the chain home, hold right mouse / LT.
  - **Ramp:** time eases to ×0.3 in about 0.1 s.
  - **Budget:** 1.4 s of real time per airborne stretch, refilled on landing or hooking.
  - **Aim:** while slowed, the aim shows a dotted line out to full chain length (stopping at stone) and lock-on brackets on the enemy the throw will connect with.
  - **After the throw:** the slowdown holds for 0.22 s so the hit lands in slow motion.
  - **Feedback:** a dithered vignette closes in, the mix is low-passed (never paused), and a thin bar under the Keeper shows the remaining budget.
  - **Timing:** slow motion scales the simulation's clock. Input and aim are read every rendered frame.
- **Tuning panel** gained: screen kick, hit-stop ceiling, debris amount, chain recoil, impact frames on/off, air-aim time scale (1 = off), air-aim budget.
- Flyers got a dark outline and a pale rim so they read against the painted sky and the moon.

### v0.7: the keep, a following camera, 1.5x scale, a real chain
Driven by the audit in [AUDIT.md](AUDIT.md): the game felt like a test room. Main changes:
- **The keep (main mode):** a connected level, 1240x580 world px (about 4 screens wide by 3 tall), climbed as one route. **A** Outer Yard → **B** Broken Bridge → **C** The Well → **D** The Shaft → **E** The Rampart → **F** The Keeper's Hall. Each area is a set encounter (`src/game/levels/keep.js`), run by `src/game/director.js`:
  - Enemies start on patrol and notice you by sight (range, facing and line of sight, inside their own area). They show a "!" with a sound and alert nearby allies. They lose interest if you leave their area.
  - Entering an area can seal the gate behind you. Ambush waves drop in from above, come out of doorways or fly in from the sky. Clearing an area opens its gates and lights its shrine or reveals its relic.
  - **Shrines** are checkpoints and a full heal. Death returns you to the last lit shrine; cleared areas stay cleared and the area you died in resets.
  - **Relics:** Iron Grip (the tether is locked until then), Long Links (+25 chain), and a Heart Vessel hidden behind **cracked stone**. Cracked stone breaks only under something heavy slammed into it: a flung brute, a thrown crate or a dropped cage. The Keeper can't break it himself.
  - **Hanging cages:** hook one and yank, or throw the scythe through its chain, and it drops. Its fall speed decides the damage.
  - One-line hints appear the first time they're useful, worded for keyboard or controller.
  - Finishing the hall holds the keep and unlocks Endless.
- **Camera:** the view is 320x180 world units. It looks ahead in the direction of travel, frames the floor you stand on, follows freely when you leave a comfort band, looks down on fast falls, stays inside the level, and frames the active area during a fight.
- **Scale:** the view went from 480x270 to 320x180, so the Keeper is 1.5x larger on screen. Rendering is 2x internally (640x360), integer-scaled to the screen with nearest-neighbour.
  - Enemies were resized against the Keeper: grunt 12x20, brute 24x32, flyer 14x10.
  - All three are now painted in code at the Keeper's detail (`src/render/enemyArt.js`), with outlines and moon rim light. The ghoul's blade rises in its windup. The brute's great shield **is** its armoured front, and it drops when staggered.
- **A real chain:** elongated racetrack links alternate face-on and edge-on and interlock (edge-on drawn under face-on) along the rope (`src/render/chainArt.js`). Links near the head flash on a strike.
- **Impact frames rebuilt:** about 67 ms in two beats, played inside the hit-stop instead of added to it, and confined to a dithered disc around the hit. Silhouettes are true size, bursts sit on the world pixel grid, and a red smear trails back along the hit. The old version was about 0.2 s of total freeze with off-grid scaling.
- **Enemies:**
  - Hitting or hooking an enemy mid-windup interrupts it: a stagger, "interrupted", a sound and an opening.
  - Death plays out: the body is thrown, topples, flickers and breaks apart.
  - Ledge sense works for any level: enemies jump short gaps, stop at spike drops and drop down after you when it's safe.
- **Feel:**
  - Landing feedback is scaled by fall height (dust, spray, a thump and a camera dip on hard landings), with push-off dust and skid sounds.
  - A hook flashes its target, and body hooks sound heavier than ring hooks.
  - Release sound; targeted rings brighten; enemy target brackets are always shown.
- **Audio:** added stone, wood and flesh impacts, release, heavier body hook, alert, attack tell, interrupt, hard landing, gates, shrine, relic, chain snap and crumbling stone.
- **Painted backdrop:** the user's wide backdrop (`art/reference/backdrop-wide.png`) scrolls at about a quarter of camera speed, with the painting's own foreground floor cropped away.

### v0.7.2: fitting the world
- The chain is now drawn at the world's pixel size, in the same dark iron as the ring chains, lanterns and gates: chunky 7x5 links with a slot hole and 7x2 edge-on links, lit only by the moon, with no outline and no white. The fine, bright version looked pasted on top of the scene.
- No UI labels over enemies. The "!" when an enemy notices you, and the "interrupted" text, are gone. The cues now live in the world: noticing is the eyes flaring with a turn and a short sound; an interrupt is the stagger pose, a spark ring, a short freeze and its own sound.

### v0.8: only collisions hurt
- The scythe (slice, stab) and the chain's whip deal **no damage**. They knock back, stun, interrupt and give full hit feedback. Damage only comes from collisions: walls and floors (`impactThreshold` 170, `impactDamage` 0.45), other bodies (`bodyHitThreshold` 150, `bodyHitDamage` 0.45), spikes, falling cages and dives.
- **Easier to swing:** hooked enemies weigh `hookedLightness` (1.8x) less on the chain. Brute HP is down from 160 to 100.
- **The tether is available from the start.** The Iron Grip relic now makes your yank 35% stronger.
- Bot check: every area still clears, and the bot now takes some damage (before it took none).

### v0.8.1: planted spikes (done)
A throw that bites into stone (above 200 px/s, any stone except gates) drives an iron spike there. It holds exactly like a ring: you can swing from it, reel up it, and tether enemies to it. Only one spike exists at a time: a new one pulls the old one out, and dying clears it. Tested by script: swinging across the chasm from a spike in the rampart underside, climbing the shaft by spiking the wall and reeling, and tethering a grunt to a spike in the floor.

### v0.8.2: the Chainbreaker (done)
The Chainbreaker is a grunt in rust-red rags. When you hook it, it grabs the chain, digs in and hauls you toward it (a tug of war).
- **Yank while it pulls:** it loses its grip and flies at you; swing it into stone.
- **Hold on for 1.4 s:** it wins, wrenching you off your feet toward it, and the chain comes loose.

There is one in the Well's second wave and one in the Hall's first group, plus a one-time hint. Both outcomes are tested by script.

### v0.8.5: generated enemy and chain art
`art/generated/sheet.jpg` was made with an image generator: a ghoul, a Chainbreaker, the shielded brute, a winged wraith and a chain strip, on green. The sprites were chroma-keyed, scaled to the Keeper's 2x density (ghoul about 27 world px tall, brute about 37), palette-reduced and outlined (`src/render/gen-sprites.js`). Each has one painted pose; the renderer poses it by transform (step bob, lean into windups and lunges, squash on impact, wing flap). The Chainbreaker's tug uses its own pose. The chain draws one link of the painted strip every 4.6 world px, turned to the rope. The code-painted sprites remain as a fallback while images load.
- **Next for art:** generate more poses per enemy (walk, attack, hurt) as consistent sheets, so animation is drawn rather than transformed.

### Art rule (from the user): no black outlines, ever
Nothing gets a black or near-black outline: not characters, enemies, the chain or props. `selOut()` in `render.js` recolours any near-black silhouette edge pixel to a darkened shade of the colour inside it. It runs on the Keeper, the generated sprites (twice) and the composed hero frame. The code-painted enemy fallback no longer outlines, and the cage and relic dark backings were removed. Any new art must follow this rule.

### TUESDAY PLAN (agreed with the user, Dec 14): make exploring feel good + a massive expansion
**STEP 0 on Tuesday: intensive research on what makes Dead Cells such a good pixel game, and what we can take from it.** Research properly (developer talks and postmortems by Motion Twin, interviews with the art lead Thomas Vasseur, GDC talks, design analyses) before building. Cover:
- **Art pipeline:** 3D models rendered to pixel art, normal-mapped lighting, palette, readability, animation timing.
- **Level design:** procedurally assembled hand-made rooms, biome identity, terrain shape, verticality, secrets.
- **Game feel:** movement, hit feedback, enemy telegraphs, camera.
- **Combat design:** weapons, enemy archetypes, difficulty curve.
- **Progression:** runs, unlocks, cells, scrolls, why "one more run" works.
- **Exploration and atmosphere:** sound, lighting, props, foreground layers.

Write the findings as a doc for the user, then turn them into concrete changes for The Keeper (what fits our chain-and-collision identity, what doesn't) before starting the work below.

The user wants exploring the map to feel good, not just walking between fights. Why it's flat now:
- it's a single corridor of locked fight rooms
- there's one secret in the whole keep
- every room looks alike (same bricks, backdrop and light)
- nothing moves except enemies
- the ledges are just stairs

Planned, in order:
1. **Hidden side paths you reach with the chain:**
   - 4–6 visible-but-tricky secret alcoves, reached with spikes, swings and zips through gaps.
   - Real rewards: hearts, a stronger yank, longer slow-mo, lore.
2. **A distinct look for each area:**
   - its own light colour and a landmark (a broken bell in the Shaft, a flooded floor in the Well, a giant statue in the Hall)
   - so the keep is easy to remember and navigate
3. **A living world:**
   - bats bursting off ledges, dust falling on hard landings, rats scattering, flickering candles in alcoves
   - chains you can knock, banners that sway as you swing past
3a. **A real environment, not flat floors (user: "like Dead Cells: not just flat floors, an actual environment"). THE PRIORITY of the art pass:**
   - **Uneven ground:**
     - Floors rise and fall in steps, mounds, stairs, raised platforms, sunken pits and rubble heaps.
     - No long flat slabs; the silhouette of the terrain should be interesting on its own.
     - Physics: build terrain from many small boxes, give the hero and enemies an auto step-up for edges up to about 6–8 px, and add true slopes later if needed.
   - **Organic silhouettes:**
     - Broken, irregular edges on every surface: overhanging rock lips, stalactites, crumbled corners, roots poking out.
     - These are drawn over the collision boxes, so the shape reads as natural while collision stays simple.
   - **Rooms with structure:**
     - multi-level spaces, arches you walk under, alcoves, balconies, staircases, bridges, collapsed floors, pillars you pass behind
   - **Props integrated into the space:**
     - barrels, tables, bookcases, chains, candles, bones, weapon racks, gibbets, broken statues, scaffolding
     - some are solid or interactive (break them, pull them, swing them into enemies)
   - Each area gets its own terrain character: the yard (rubble and grass mounds), the bridge (broken arches and collapsed stone), the Well (wet stairs and pipes), the shaft (scaffolding), the rampart (crenellations and stairs), the Hall (pews, an altar, a throne dais).
   - This will need a level-building tool (a tile/terrain format in the level files) rather than hand-placed rectangles. Build that first.
3b. **Depth, not flat stone (user: "everything is just flat stone"):**
   - **Layers behind the playfield:** darker, slightly blurred-by-palette back walls with arches, broken windows showing sky, pillars and buttresses, scrolling in parallax between the stone and the backdrop. Rooms should feel like inside a building, not a wall pasted on the sky.
   - **Foreground layers:** dark silhouettes passing in front of the camera (pillars, hanging chains, rubble, vines) that scroll faster than the playfield.
   - **Thickness:** visible top faces and side bevels on ledges and walls, deep shadowed recesses and doorways, stone that has volume.
   - **Mixed materials:** timber scaffolding and beams, iron grates and railings, broken stained glass, rubble piles, roots, cloth, not only bricks.
   - **Light for depth:** moonlight shafts through gaps with dust in them, warm pools under lanterns, and atmospheric fog thickening with distance.
4. Then (also offered):
   - a camera reveal of a vista on first entry
   - ambient sound per area
   - optional found story (inscriptions, dead Keepers' notes)
   - a map that fills in as you explore
5. **"Massive game expansion":** more areas, enemies and progression. Scope to be decided with the user on Tuesday. Build on the pillars: only collisions hurt, planted spikes, tether, chain-aware enemies.

Also still open:
- Bring crates, gates, lanterns, statues and the shrine bowls up to the 2x detail of the stone (v0.8.4).
- Tune after the user plays (slam strength, sticky spikes, Chainbreaker timing).

## TUESDAY MEGA BUILD (Dec 15)

### M1. Research: what makes Dead Cells work, and what The Keeper takes from it
Sources: Sébastien Bénard's "hybrid approach" level design article (deepnight.net / Game Developer), Thomas Vasseur's "3D pipeline for 2D animation" and Gwenaël Massé's colour deep dive (Game Developer), Bénard's GDC 2019 talk coverage, the Edgar generator's Dead Cells example, the Dead Cells wiki (runes, blueprints).
- **Level generation is restrained.** The world map (order of biomes, where they connect) is fixed and hand-made. Each biome has its own *concept graph*: entrance and exit first, then special rooms (treasure, merchant), then combat/exploration rooms between them, with settings for length, number of special rooms, how labyrinthine it is and the minimum distance from entrance to exit. Each node is filled with a random hand-made room from that biome's pool that fits its position, door count and purpose; a misfit is retried with another room. Prison rooms never appear in the sewers.
  - **Keeper takes:** a fixed biome order (Yard, Bridge, Well, Shaft, Rampart, Hall), a per-biome graph (main path + branches), hand-made room templates per biome, retry-until-it-fits placement, then validation.
- **Enemy placement is a budget, with rules.** Monsters = combat tiles x density; dangerous monsters cost more; some can't share a platform; some need room to move.
  - **Keeper takes:** an encounter budget per room scaled by depth, enemy costs, slot rules (brutes need floor width, flyers need air, nothing spawns near the door you came in by).
- **Pacing alternates peaks and rests.** Rooms are purpose-built (combat, treasure, shop) and combat is short (Bénard's "two-second rule" per enemy).
  - **Keeper takes:** combat rooms alternate with traversal/rest rooms; shrines sit between biomes.
- **Art:** 3D models rendered to low-res pixel frames with normal maps, so lighting is dynamic and animation is cheap to redo. Animation is keyed with as few frames as read well, *then* interpolated. Colour: saturated, readable gameplay elements on darker, desaturated environments; warm light on what matters.
  - **Keeper takes:** we can't run a 3D pipeline here, but we keep the principle: key poses first, then in-betweens, consistent pixel density (the 2x grid), gameplay objects brighter than the set, per-biome light colour. Proper animated enemy sheets need generated art (prompts in the asset section below).
- **Progression:** runes are permanent and open new routes; blueprints found in a run become permanent only if you survive to spend cells on them; in-run items are temporary. "One more run" comes from new things entering the pool and from mastery.
  - **Keeper takes (later milestone):** permanent chain abilities as runes, run-only upgrades found in rooms, a kill score per run with personal bests per seed.

### M1. Audit of the existing game (v0.8.5)
| | Systems |
|---|---|
| **PRESERVE** | Chain physics (rope + Verlet links, wrapping, tether, planted spikes); hero movement (coyote, buffer, wall jump, mantle, slide); impact director and hit-stop; "only collisions hurt"; enemy roster and their counters (ghoul, Chainbreaker, shielded brute, wraith); the no-black-outline rule; generated audio; the fixed 120 Hz loop. |
| **IMPROVE** | Camera (fixed today: it could lose the hero when he left an unsealed fight area); enemy art (one painted pose each, posed by transforms); score (kills are counted but not shown or scored); stone rendering is one material everywhere. |
| **REPLACE** | Hand-placed rectangle levels as the *only* way to make levels: one fixed keep, so every run is identical. Replaced by generated levels from room templates (the hand-made keep stays as "Classic"). |
| **EXPAND** | The level data format (solids, rings, encounters, gates, shrines, relics): the generator outputs exactly this, so world, director, renderer and combat need no rewrite. The keep director (encounters, gates, shrines) runs generated encounters. Endless waves stay a side mode. |

**Risks found:**
- The level art is pre-rendered at 2x for the whole level, so one giant map would be too large. Each biome is its own generated level, linked by exits, the way Dead Cells chains biomes.
- Ground movement had no step-up, so uneven terrain would stop walkers at every 8 px step. Needed before terrain.
- Nothing measured the hero's real jump, so a validator would have guessed. It now measures it from the physics.

### Camera fix (Dec 15, pushed to main)
**Bug:** while a fight was active, the camera was boxed to that area. The Shaft and Rampart don't seal, so climbing or dropping out mid-fight left the hero off screen (up to 300 px, measured).

**Fix:**
- Fight framing now applies only while the hero is in or near the area.
- A hard rule keeps his whole body inside the frame.

`tests/camera-fuzz.mjs` plays 60 random runs (82,800 frames) and requires zero frames off screen.

### M2. Procedural generation (DONE, verified)
**Files:** `src/gen/` (`rng.js` seeds, `room.js` template format, `rooms.js` templates generated by `tools/rooms.py`, `generate.js` biome graphs + placement + assembly, `validate.js` validator, `run.js` the run).

**How a run is built:**
- **Biome order:** fixed. Yard → Bridge → Well → Shaft (builds upward) → Rampart → Hall (ends in the throne room).
- **Main route:** each biome lays one out (start, fights with breather rooms between, a shrine in long biomes, exit).
- **Rooms:** filled with hand-made templates from that biome's pool. Placement is depth-first and backtracks when a room doesn't fit. A room and its mirror count as one room.
- **Branches:**
  - vaults above, reached with the chain from a perch
  - vaults below, behind cracked stone (slam something heavy)
  - elite pits
- **Unused doors** are sealed.
- **Surroundings:** indoor biomes are cut into rock; outdoor ones get ground under them and keep the sky above.
- **Encounters** are built from enemy slots with a budget that grows with depth. Brutes cost 3.5, flyers 1.5, Chainbreakers 1.4, ghouls 1. Deeper rooms get ambush waves. Some rooms seal their doors until cleared (portcullis gates).
- **Output format:** identical to the hand-made keep, so world, director, renderer and combat run it unchanged.
- **Seeds:** `?seed=ABCD-1234` replays a run. Restart from pause replays the same seed; the title screen starts a new one.

**Validator (every level must pass, or the next sub-seed is tried):**
- The exit is reachable with basic movement (walk, jump, rings).
- No soft-locks: every spot you can reach, even with planted spikes, can still get to the exit.
- Rewards are reachable.
- Every main room is reachable.
- Every ring is usable.
- Enemy slots are on the ground and at least 8 cells from the entrance.
- The level can't leak to the outside.

**Movement model:** measured from the real physics, not guessed:
- `tests/reach-table.mjs` gives the hero's real reach. In validator cells, going up: 0 → 16, 4 → 15, 7–8 → 13. Going down: 4 → 17, 12 → 19.
- The model keeps 75–85% of that.
- It requires headroom for the arc (a ceiling makes you bonk and fall short).
- It requires two open columns for the 10 px body.

**Tests (all pass):**
- 1,200 of 1,200 levels valid (200 seeds × 6 biomes).
- **Route physics:** 652 of 652 jumps on 72 generated main routes performed in the real physics land (83 on another spot that still leads on).
- **Negative tests:** 8 of 8 broken levels are rejected.
- **Determinism:** the same seed builds an identical level.
- **Encounters in the game loop:** 56 rooms engage, seal, clear and reopen; all 183 enemies settle on the ground.
- **Browser:** an end-to-end run goes through all six exits to the victory screen with no console errors.

Run everything with `sh tests/run-all.sh`.

**Also fixed on the way:**
- **Step-up:** walkers (hero and enemies) now step up edges of 9 px or less, which uneven terrain needs.
- **Stuck watchdog bug:** after spawning or respawning while holding a direction, the hero did a phantom hop 0.6 s later.

**Known limits:**
- Ring swings on main routes (88 in the test set) are not simulated, only modelled.
- Pools are thin in places. The Hall and Well repeat a room (as its mirror) when long. About 6–8 more templates per biome would remove repeats.
- Death respawns at the biome's start shrine. Permadeath vs. shrines is a decision for the scoring milestone (M8).

### M3. Terrain, environments (DONE)
**Generated art pipeline (Dec 15):**
- **What the user generates:** images from prompts written per asset (the prompts are in the chat log; the sources are in `art/generated/*/src`).
- **What the pipeline does:** `tools/process_art.py` (biome art) and `tools/process_props.py` (the props sheet) make each image into game assets on the FINE grid:
  - measure the image's own art-pixel size and shrink it so one art pixel = one game pixel (never stretched)
  - key the magenta background (only pure magenta and the fringe touching it)
  - snap colours to a small palette per item
  - remove near-black silhouette edges
  - cut seamless wraps
  - recolour the yard's edge pieces from the ground texture's own palette, so they read as one material
- **Outer Yard:**
  - the sky's gradient rebuilt at full size, with moon, clouds and stars at true size
  - three parallax strips with atmospheric haze toward the sky's colour
  - a ground texture for all its earth
  - grass strips along every surface, rounded caps on exposed corners, roots under overhangs, vines down drops, rocks, rubble and bushes in the grass (`placeArt` in `terrain.js`)
  - thin standing walls drawn as ruined masonry piers
- **Props (all biomes):** crate (exactly its 16x16 box), cage, lantern, banner, shrine (lit and unlit), statue, relic icons, candles, pipe, exit archway, tablet (`drawProp` in `assets.js`). The old drawings stay as fallbacks while the images load.
- **Code-drawn at the fine density** (`fine.js` and render code):
  - rings (shaded torus) and planted spikes
  - all hanging chains, as interlocking links
  - portcullis gates in dark iron with riveted bands
  - spikes, water, arrow slits, cracked stone, wall cracks
  - particles (fine pixels, streaks and pluses, never a coarse square)
  - aim marks and lock-on brackets
  - the scythe blade (rasterised at 2x)
- **Not yet on the fine grid:**
  - the HUD and its pixel font
  - the impact-frame starbursts
  - Classic keep's painted backdrop and its brick stone (classic mode only)
- **Other biomes:** they use the code material renderer (`MATS` in `terrain.js`: ashlar with paving and railings, wet cobbles with moss and drips, rock strata with gravel, stalactites and timber posts, limestone courses, carved panels with marble and carpet) until their art is generated with the same six prompts.
- **Camera reveals:** the first time into a boss room, elite pit, vault, or a combat room much bigger than the screen, the camera eases toward the room's centre, holds, and settles back (`reveal` in `fx.js`). `tests/camera-fuzz-run.mjs` checks generated runs: 0 frames off screen, reveals fire.

**Done:**
- **Terrain shape comes from 41 hand-made templates** (77 with mirrors; 12 added in the second set). Features include:
  - mounds, a sunken lane, a raised ruin, a courtyard well-head
  - chasms with piers, a collapsed deck, pylons and arches
  - cisterns, a sluice under a hanging stone gate, wet stairs
  - zigzag scaffolds, a lift shaft
  - wall-walks with merlons, a gatehouse walkway, a breach with a rubble slope
  - pews, an altar, sarcophagi, a library with climbable bookcases and balconies, an ossuary, the throne dais
- **Layered backgrounds, Dead Cells-style** (`src/render/layers.js`), built and drawn on the fine pixel grid and scrolling in whole pixels:
  - **Outdoors:** a sky with moon, stars and cloud streaks (0.04), a distant castle skyline (0.12), an aqueduct and towers in fog (0.3), near ruins and dead trees (0.55).
  - **Indoors:** darkness, a deep colonnade with high windows and dithered light shafts (0.35), a near back wall with tall openings onto it (0.8).
  - **Foreground silhouettes** (1.3), kept to the top and bottom edges: grass, vines and rubble outdoors; ropes and beams in the Shaft; pipes and drips in the Well; chains and candelabra in the Hall.
  - A detail pass (`texturize`) gives every background structure brick courses, joints, a moonlit edge, shadowed faces and specks, scaled down with distance.
  - Classic keep keeps its painted backdrop.
- **Per-biome stone materials** (a full palette swap, not a wash): Yard moonlit violet, Bridge cold blue-grey, Well wet green-black with moss, Shaft dusty brown, Rampart pale weathered violet, Hall old red-brown brick. Timber scaffolding is drawn as wood.
- **A living world** (`src/game/critters.js`, fine grid):
  - Bats roost under ceilings and burst away when you come close or something lands hard.
  - Rats in the interiors scurry about and bolt into cracks.
  - Hard landings and heavy slams shake dust from the ceiling.
  - Hanging chains and lanterns swing when you brush past them.
  - Candles flicker with a glow; water has a moving glint.
- **Found words:** `?` spots become an earlier Keeper's remains or a carved tablet. Standing by one shows a short line, warmer than control hints and wrapped onto two lines when long. The lines are deliberately spare (`LORE` in `generate.js`) so they never contradict the story.
- **The exit** is an archway with pale light beyond it.


### Art rule (from the user, Dec 15): one pixel size, one level of detail, Dead Cells-style layered backgrounds
- **Every pixel on screen is the same size:** characters, enemies, chain, stone, props, decor, particles, UI art and every background layer. Nothing is scaled up, and no mix of coarse and fine pixels is allowed.
- **Everything has the same level of detail:** no element noticeably more or less detailed than its neighbours.
- **Backgrounds are multi-layered, like Dead Cells:**
  - a far sky / distant layer
  - one or two architecture layers (back walls, arches, towers) scrolling in parallax
  - the playfield
  - a foreground silhouette layer passing in front
  - Every layer is drawn on the same pixel grid, and layers snap to whole pixels as they scroll.
- **Where it stands today (audit, Dec 15).** The game renders a 640x360 canvas (2 canvas px per world px), and two pixel sizes are mixed:
  - **Fine grid (1 canvas px):** the hero, the generated enemy sprites and the brick detail on the stone.
  - **Coarse grid (2 canvas px = 1 world px):** the chain, crates, gates, lanterns, banners, statues, shrines, relics, the new generated-run decor (candles, pipes, water, rubble, the exit arch, the back wall), particles, and the painted backdrop (resampled to world pixels).
  - **The plan:** standardise on the fine grid, since the hero is already there. Redraw the coarse-grid art at that density, and rebuild the backdrop as parallax layers drawn on the fine grid.
- **When:** the art milestones (M3 finish, M10, M13). This rule applies to every new asset from now on.

### M3b. Terrain rebuild: crafted landscape, no portals (Dec 16, overnight)
The user's verdict on the room-box layouts: the art looks good, but the layout is "incredibly unnatural and not fun at all". They felt the same about all four of: just walking right, flat fights, nothing to find, too samey.

**Two rules from the user, which every change is checked against:**
1. "Every seed must look like a level that was meticulously crafted with purpose."
2. "I don't want portals that lead to new areas, I want the whole thing to feel like a proper environment."

**What changed.**
- **Yard, Bridge, Rampart, Well and Hall are built from set pieces, not rooms.** (The Shaft, which climbs vertically, still uses its rooms.)
  - A set piece is a hand-authored, multi-screen chunk of landscape, drawn with a small terrain kit in `tools/pieces.py`: ground profiles, slopes, crags, arches, masonry, back walls.
  - Its left and right edges are open sky above a floor (outdoors) or a passage through rock (indoors), so pieces join floor to floor. There are no boxes, ceilings or seam walls.
  - Each piece has a written purpose (its comment says what it is for) and one or two authored variants, and most can be mirrored. A seed picks among designed versions, never noise.
- **Rhythm is authored.** A level is a start, then 4–5 pieces in a fixed rhythm (fight, crossing, fight, rest, crossing…), then the join. A piece never repeats within a level, and no two of the same kind come in a row. Of a piece's two faces, the one that keeps the land near its starting height is preferred, so the landscape rolls instead of drifting off.
- **The pieces:**

  | Biome | Fights | Crossings | Rests |
  |---|---|---|---|
  | Yard | the bowl under the crag, the moat causeway, the roofless chapel, the graveyard and its crypt | the terraces with the cave under them, the ruined watchtower, the aqueduct (low road or high road), the cliff and its cave | the camp under the overhang |
  | Bridge | the open span, the great pylon, the fallen span, the guard post | the gantry scaffold, the lower walk, the rope walk between tower stumps | the toll house, the statue niche |
  | Rampart | the wall-walk between towers, the bastion, the inner court | the breach, the stairs, the crane | the watch room, the wall chapel |
  | Well | the vaulted cistern hall with its spiked channel, the pipe gallery under a catwalk, the great round cistern | the sluice dam with its walled-up drain, the stepped basins down into the dark | the dry alcove |
  | Hall | the statue gallery, the crypt under the broken floor | the library stacks with the reading room, the grand stair | the Keepers' chapel |

  The Hall ends in the throne room, which seals behind you until the fight is won.

- **No portals: the biomes are one place.** Each join is one authored piece that ends one biome and begins the next:

  | From | To | Join |
  |---|---|---|
  | Yard | Bridge | the gatehouse |
  | Bridge | Well | the well-house: you drop down its well |
  | Well | Shaft | the cistern climb |
  | Shaft | Rampart | the tower stair |
  | Rampart | Hall | the hall gate passage |

  - The same piece sits in both levels. You cross at its swap point Z, deep inside it, where everything in view is the same shape in both levels. The world swaps there with the hero carried over: position, speed, facing and camera, with no snap, fade or teleport.
  - The old biome's backdrop and terrain are held as a feathered frame and melt into the new biome's art over about a second.
  - A portcullis or grate closes behind you (`backGate`, slams once you are past).
  - The next biome is generated when the run starts, and its art is built a few milliseconds per frame while you play the current one (`Scene.prebuild` / `tick`, `drawTerrainSteps` yields between rows), so crossing does not stall.
  - The purple exit arch is no longer drawn where a join exists.
- **The chasm (Bridge).** Bridge pieces are open all the way down.
  - Falling in costs a heart and returns you to the last firm ground you stood on (`World.checkVoid`).
  - An enemy flung in is gone.
  - The validator treats the open bottom as the void, not as a leak.
- **New cells:**
  - `M`: built masonry (gatehouses, towers, houses), drawn as dressed stone in every biome.
  - `,` and `;`: enclosed air with a masonry or rock back wall (tunnels, tower insides, caves, background architecture such as aqueduct piers and chapel walls), so sky never shows through rock.
  - `Z`: a join's swap point.
  - A marker keeps the back wall behind it.

**How the bar is enforced.**
- **The generator rejects:** levels the full validator fails (reachability, soft-locks, rewards, enemy slots, leaks), and rings that hang from nothing.
- **`tests/piece-lint.mjs`:** every piece, both faces, assembled between its biome's start and exit and fully validated.
- **`tests/join-seam.mjs`:** around every swap point, the visible window (±27 x ±15 cells) must match cell for cell in both levels.
- **`tests/e2e-joins.mjs`:** a real browser runs Yard → Hall across all five joins, each one carrying the hero on with no cut.
- **By eye:** whole-level renders and in-game screenshots of every piece, which is how the floating crags, the shrine on the camp's roof and the dirt gatehouse floor were caught and fixed.
- **Still to judge with a human playtest:** whether every seed reads as crafted. The Shaft's interior is still room templates and is next in line; the indoor caverns' ceilings are mostly flat and could use more shaping.

### M3c. Environmental and level design renovation (Dec 16, user brief)
The brief: make the levels feel like an enormous, decaying castle, built from architecture rather than flat floors and rectangular platforms. Improve the layouts themselves, not just their looks.

**1. Audit: why it still read as a platformer.** Measured with `tests/layout-metrics.mjs` (8 seeds per biome, see the table below):
- **Long flat strips:** 61–76% of all standing ground lay in level runs of 16+ cells. The longest runs were about 100 cells, roughly 2.5 screens (the join tunnels and flat piece floors).
- **Almost no chain anchors:** 0.2–0.8 rings per 100 columns outside the Shaft. The chain, the core verb, had nothing to use in the architecture.
- **Flat indoor ceilings:** 69% of Well ceilings and 85% of Hall ceilings were in level runs. Carved rectangles read as boxes.
- **One route:** the Hall had alternative routes in 8% of columns.
- **The Shaft still used room boxes,** in 3–4 boxes stacked by 4-wide doors.

**2. What changed.**
- **The terrain kit (`tools/pieces.py`):**
  - `rough`: ground heaving and sinking by up to two cells, ramping one cell per column, never at joins, structures or anything placed on the ground.
  - `mound`: rubble heaps.
  - `stairs`: broken stone stairs, with steps missing.
  - `ceiling`: hanging stone and recesses, keeping headroom over the highest floor nearby.
  - `crag`: tapered rock.
  - `arch`: rounded openings.
  - `ruin_arch`: background legs with a solid lintel that carries a ring.
  - `hoist`: a beam from a tower top with a ring under it.
  - `fgshape`: foreground silhouettes (pillar, wall, arch, rock) drawn in front of the hero on the same fine grid (`Scene.fgArch`), dark and never solid.
- **The architecture pass** (one `@extra` per piece, applied before mirroring):
  - Ruined arches carry chain rings over the moat's gaps, the terraces' stake pit, the bridge holes and the fallen span.
  - Hoist beams and a raised battlement form an upper route on the rampart walk.
  - Balconies form an upper route in the Hall gallery, with rings to swing between them.
  - Rings hang under the Well's vaults and pipes and over the Hall's crypt, stair and library.
  - Uneven ground everywhere outdoors.
  - Shaped ceilings in every indoor piece and in the joins' masonry passages, both halves seeded alike so joins stay identical.
- **The Shaft is set pieces too.** It has seven vertical pieces: scaffold, bell chamber, collapse, mining gallery, chimney, cavern and ledge. They stack through wide openings, and the walls bulge and pinch.
  - `tools/shaft_pairs.mjs` validates every pair, writing `src/gen/shaft-pairs.js`; 268 of 306 pairs stack cleanly.
  - `layoutVertical` only stacks pairs that are known to fit, so Shaft seeds need no retries.
  - **Re-run `tools/shaft_pairs.mjs` after editing a Shaft piece.**
- **Joins no longer freeze.** The next biome's art builds ahead with a bigger budget near the join. If it isn't ready, the handover waits up to 56 px inside the join, then goes anyway. The sky is written straight to pixels (it took 250 ms of fillRects), so no build step blocks for long. The Shaft crossing went from 260 ms to about 110 ms in headless.

**3. Results** (`node tests/layout-metrics.mjs 8`, before → after):

| Biome | Flat ground % | Longest flat run | Rings / 100 cols | Flat ceilings % | Alternative routes % |
|---|---|---|---|---|---|
| Yard | 61 → 40 | 97 → 43 | 0.18 → 1.38 | | 43 → 51 |
| Bridge | 73 → 50 | 103 → 48 | 0.24 → 0.53 | | 35 → 40 |
| Well | 75 → 55 | 95 → 57 | 0.37 → 1.45 | 69 → 36 | 28 → 28 |
| Shaft | 27 → 21 | 45 → 45 | 3.95 → 3.30 | 33 → 29 | 62 → 70 |
| Rampart | 76 → 54 | 114 → 76 | 0.32 → 0.76 | | 33 → 37 |
| Hall | 64 → 43 | 104 → 33 | 0.78 → 2.17 | 85 → 24 | 8 → 14 |

All of the existing checks still pass after these changes:
- **Lint:** all 137 pieces pass piece-lint, and the join seam test passes.
- **Generation:** 120 seeds generate first try.
- **Physics:** 320 of 320 main-route jumps land in the real physics.
- **Camera:** the camera fuzz finds 0 off-screen frames.
- **Browser:** the end-to-end run crosses all five joins seamlessly, and the throne room wins the run.

**Still weak** (next, after a human playtest):
- The Well and Rampart still have a lot of flat floor, about 55%.
- The Bridge has few anchors.
- The Hall's alternative routes are still few.
- The foreground layer is used sparingly. It's a readability risk, so it's kept to edges and pillars.

### 1.0 requirements (current view)
1. M3 complete (above).
2. M4 world evolution (damage, light and hazard intensity rising with depth; contextual events).
3. M5–M7: chain expansion, enemy behaviour pass, at least 3 real bosses (the Hall throne room is currently a 3-wave set piece).
4. M8 kill score and run-end screen.
5. M9 progression (permanent chain runes, run upgrades).
6. M10 animated enemy sheets (needs generated art; prompts to be written then).
7. M11 audio per biome.
8. M12 expansion content.
9. M13 performance and release testing.
10. A human playtest of generated runs.

### NEXT ACTIONABLE TASK
On branch `tuesday`:
0. Get a human playtest of the rebuilt terrain and joins. Then give the Shaft the set-piece treatment (vertical pieces joined by their passage openings), and shape the indoor ceilings more.
1. Generate art for the other biomes, one at a time: the six prompts, the pipeline, then a check in the game.
2. Start M4, world evolution:
   - Damage and light rising with depth inside each biome.
   - Contextual events: collapsing paths, ambush patrols, optional elites, treasure chambers, hidden chain routes.
   - The validator must re-check any level an event changes.

Merge `tuesday` into main once a human has played a generated run.

### NEXT SESSION (handoff, agreed with the user)
1. ~~**Plant your own anchors**~~ (done in v0.8.1; the notes below are kept for reference):
   - A throw that hits stone (rather than an enemy or ring) sticks there.
   - It becomes an anchor exactly like a ring (`chain.hook` with a static end at the hit point): swing from it, and tether enemies to it.
   - Recall: let go plus right click pulls it free.
   - Only one planted anchor at a time.
   - Show a small embedded blade at the point.
   - Check `chain.contacts` (flight hitting a static solid) and the wrap logic.
   - Test: swing from a planted anchor across the chasm and up the shaft.
2. **Tether as the core verb:** already unlocked. Add a hint early in the Outer Yard. Check that a hooked enemy can be tethered to a planted anchor, a ring or another enemy, and that flinging one drags the other.
3. ~~**Chain-aware enemies, only slightly**~~ (done in v0.8.2): at most one new type, the **Chainbreaker**, a grunt variant that grabs your chain when hooked and pulls back (a tug of war). Yank at the right moment to win and fling it. Place one in the Well and one in the Hall.
4. Then: retune encounter difficulty after a human run, and add hints for the new verbs.

**Code map:** `src/gen/` (procedural runs, see M2 above), `tests/` (headless checks, `sh tests/run-all.sh`), `src/game/chain.js` (the chain, read its header first), `world.js` (step order + combat rules), `hero.js`, `enemies.js`, `waves.js`, `arena.js`, `config.js` (every tunable number), `impact.js` (impact director), `levels/` (level data), `director.js` (the keep's encounter loop), `render/` (`scene.js` level art built from data + backdrop, `enemyArt.js`, `chainArt.js`, `keeper.js` hero sprite data, `hud.js` pixel HUD, `render.js` entities), `ui/ui.js` (HUD + tuning panel). Debug view: G.

**Open questions for playtest:** does the whirl feel controllable on mouse vs stick; is the yank launch window (speed < 175 px/s at the top of a swing) too tight; are brutes too tanky to the scythe (×0.25).


## Landscape and placement pass (Dec 16)
- **Rolling Yard ground.** Where one stretch of ground steps a single cell up or down into the next, the renderer draws a smooth curve: the upper cell is carved above it, the air before the lower one filled below it, the grass laid along it column by column, and grounded hero/enemies drawn on the curve (`L.ramps`, `rampLift`). Collision is unchanged: walkers already step up one cell. Earth walls two cells or taller grow out of the ground with a soft fillet at their foot. Flag: `MATS.yard.smooth`; the ramp rule lives in `src/gen/settle.js` (`rampLinks`), shared by the renderer, the settle pass and the audit.
- **Settle pass** (`src/gen/settle.js`, run on every generated level): standing things (shrines, lore, statues, braziers, candles, rubble, walking enemies) slide along their floor to the nearest spot with both feet on stone and clear air above, and off the Yard's ramps; hanging things (lanterns, banners) are shortened to the air they hang in, moved, or left out.
- **Bats** no longer roost under the empty space past the Yard's edge (it is sky, not a ceiling).
- **tests/placement-audit.mjs** (in run-all): 40 seeds x 6 biomes, 0 misplaced (was 264 over 30 seeds).


## Geology (Dec 16)
Natural ground (the Yard's earth, the Shaft's rock) is drawn from a per-run geological model, `src/render/geology.js`, defined in world space: `Run.level` gives each level an `origin` from its joins, so the same world point always draws the same rock, whichever level shows it (tests/geology-continuity.mjs).
- **Soil profile** follows the real surface: topsoil (the painted texture as it was) with a ragged weathered change into rock.
- **Stratigraphic column** per seed, from 4200 px above the Yard's ground to 3200 below: clays, tills and sands at ground level; coal measures, sandstones, shales and ironstone above and below; a thick limestone series higher in the hill; basalt flows and granite at its crown (the Shaft climbs through it). Each layer swells and thins sideways; some are lenses that pinch out.
- **Structure:** irregular two-scale folding from 1D noise (no sine periods), a regional dip, a domain-warped boundary field on a world-aligned grid, and steep faults that offset every layer, their planes cracked, mineralised and crushed.
- **Per-rock character:** bedding seams with lit lips, laminae, irregular joints (columnar in basalt), granite speckle, a fracture network of veins (quartz, calcite, copper) in the hard rocks; patchy boulder deposits (faceted stones) in tills and conglomerates; fossils (hand-drawn sprites) in shale and limestone; solution cavities with stalactites in limestone; crystals, geodes and ore nodules in granite and basalt.
- **Rendering:** every rock pixel is the biome's painted ground texture recoloured through the layer's hand-picked 5-colour ramp (rank-mapped, flattened along the bedding for sediments); the rock darkens slowly with world depth; shading interpolates depth between cells (no block edges). Built lazily per row/column so the build stays sliced (worst step ~ the other biomes').
