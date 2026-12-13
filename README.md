# THE KEEPER — chain combat wave-survival

A side-on pixel-art wave-survival game where your only weapon is a heavy chain with a scythe head. One arena (the Moonlit Keep), endless waves of three enemy types, survive as long as you can.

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
| Tether | E (or middle mouse) | LB |
| Pause / tuning / debug / restart | Esc / T / G / R | Start / View / – / – |

## Tuning
Press **T** for sliders (chain length, weight, swing force, yank, gravity, hit-stop and more). Values save in your browser. **Copy values** puts them on your clipboard to paste back into a chat.

## Structure
```
index.html, style.css
src/main.js            boot, fixed 120 Hz loop, hit-stop
src/core/              input (kb/mouse/gamepad), audio (generated SFX), fx (shake, particles), math
src/physics/           body, collision queries
src/game/              config, arena, hero, chain, enemies, waves, world (combat rules)
src/render/            placeholder pixel art + renderer
src/ui/                HUD, banners, tuning panel
art/reference/         character reference images (hero-idle.png is canonical)
```
No engine and no build step: plain JavaScript modules and Canvas 2D.
