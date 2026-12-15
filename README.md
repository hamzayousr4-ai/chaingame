# THE KEEPER — chain combat action-platformer

A side-on pixel-art action-platformer where your only weapon is a heavy chain with a scythe head. Every run is generated from hand-made rooms across six biomes (add `?seed=ABCD-1234` to the address to replay a run); the original hand-built keep is still there as **Classic keep**. Climb a ruined keep area by area: patrolling enemies notice you, gates seal behind you, and clearing an area opens the way on, lights a shrine or reveals a relic (the tether, a longer chain, an extra heart). Finish the Keeper's Hall to hold the keep. Endless waves unlock as a side mode.

**Play:** open `index.html` through any static server (ES modules don't load from `file://`), e.g.
```
python3 -m http.server 8000   # then open http://localhost:8000
```
or use the GitHub Pages build linked in the repo description.

**Design:** see [DESIGN.md](DESIGN.md). Every future session starts from it.

## Controls
| | Keyboard + mouse | Controller |
|---|---|---|
| Move / jump / fast-fall | A D / W or Space / S | Left stick / A / stick down |
| Wall slide / wall jump | Hold into a wall in the air / jump | same |
| Aim | Mouse | Right stick (light aim assist) |
| Launch, hold, let go to release | Left mouse | RT |
| Reel / recall (in the air on the ring: zip + vault) | Right mouse | LT |
| Slow-mo aim (airborne, chain home: hold, then throw) | Right mouse | LT |
| Yank | Shift | RB |
| Tether (after the Iron Grip relic) | E (or middle mouse) | LB |
| Drive a spike (throw at stone): swing or tether from it | Left mouse at a wall/floor | RT |
| Drop a hanging cage | Hook it and yank, or throw through its chain | same |
| Copy a bug snapshot to the clipboard | F9 | – |
| Pause / tuning / debug / restart (endless) | Esc / T / G / R | Start / View / – / – |

In the keep, death sends you back to the last lit shrine. Hold the keep once to unlock **Endless waves** on the title screen (or open the page with `?endless`).

## Tuning
Press **T** for sliders (chain length, weight, swing force, yank, gravity, hit-stop and more). Values save in your browser. **Copy values** puts them on your clipboard to paste back into a chat.

## Structure
```
index.html, style.css
src/main.js            boot, fixed 120 Hz loop, hit-stop
src/core/              input (kb/mouse/gamepad), audio (generated SFX), fx (shake, particles), math
src/physics/           body, collision queries
src/game/              config, hero, chain, enemies, world (combat rules), impact (feedback director)
src/game/levels/       keep.js (the main level as data), arena.js (endless mode)
src/game/director.js   the keep's loop: encounters, gates, shrines, relics, hints, respawn
src/game/waves.js      endless waves
src/render/            scene (level art from data), renderer, enemyArt, chainArt, hud, keeper sprite
src/ui/                HUD, banners, tuning panel
art/reference/         reference art: keeper-sprite.png (the hero), backdrop-wide.png (the sky)
```
No engine and no build step: plain JavaScript modules and Canvas 2D.
