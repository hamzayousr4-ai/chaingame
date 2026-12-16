// Atmosphere for the open world's areas, drawn over the finished frame:
//  - still water at the water line, reflecting what stands above it (flipped,
//    tinted toward the deep colour, rippled in stepped bands, with a lit edge);
//  - shafts of light falling from the sky, breathing slowly;
//  - motes drifting in the light;
//  - fog lying low at the foot of the view, and a soft glow from the backlight.
// Screen space (fine pixels). Only for areas that have a look with `atmos`.

const ATMOS = {
  forest: {
    deep: [14, 50, 64], water: [21, 74, 97], edge: [195, 224, 175], shaft: [255, 253, 219], mote: [209, 249, 205],
    fog: [131, 182, 158], glow: [255, 253, 219],
  },
};
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function h2(x, y) { let n = (x * 374761393 + y * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }

export function drawAtmosphere(g, world, time, cam, RS, FW, FH) {
  const L = world.level, A = L && ATMOS[L.biome];
  if (!A) return;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const tq = Math.floor(time * 10) / 10;                      // stepped, like the pixel animation
  // --- light shafts: long soft beams leaning from the upper right, parallax with the camera
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const base = ((i * 173 + 60 - cam.x * 0.25 * RS) % (FW + 300) + FW + 300) % (FW + 300) - 150;
    const w = 18 + (i % 3) * 14, breathe = 0.035 + 0.025 * Math.sin(tq * 0.4 + i * 1.7);
    g.fillStyle = rgba(A.shaft, breathe);
    g.beginPath(); g.moveTo(base, 0); g.lineTo(base + w, 0); g.lineTo(base + w - 140, FH); g.lineTo(base - 140, FH); g.closePath(); g.fill();
  }
  // --- backlight glow toward the top of the view
  const glow = g.createLinearGradient(0, 0, 0, FH * 0.6);
  glow.addColorStop(0, rgba(A.glow, 0.07)); glow.addColorStop(1, rgba(A.glow, 0));
  g.fillStyle = glow; g.fillRect(0, 0, FW, FH * 0.6);
  g.globalCompositeOperation = 'source-over';
  // --- water: the frame above the water line, mirrored below it
  if (L.voidY != null) {
    const wy = Math.round((L.voidY + (cam.oy ?? -cam.y)) * RS);        // (cam.oy is the view's offset: minus its top, plus shake)
    if (wy < FH) {
      const top = Math.max(0, wy), h = FH - top, src = g.canvas;
      // a band at a time, each shifted a little: the ripple
      for (let y = 0; y < h; y += 2) {
        const sy = wy - 1 - y - (top - wy);
        if (sy < 0) break;
        const dx = Math.round(Math.sin(tq * 2 + y * 0.35) * (1 + y / 60));
        g.drawImage(src, 0, sy * (src.width / FW), src.width, 2 * (src.width / FW), dx, top + y, FW, 2);
      }
      // deepen toward the bottom, tinted to the water's colour
      const tint = g.createLinearGradient(0, top, 0, FH);
      tint.addColorStop(0, rgba(A.water, 0.55)); tint.addColorStop(1, rgba(A.deep, 0.85));
      g.fillStyle = tint; g.fillRect(0, top, FW, h);
      // the lit edge of the surface, broken by ripples
      for (let x = 0; x < FW; x += 2) if (h2(x + Math.floor(cam.x * RS) , Math.floor(tq * 3)) < 0.55) { g.fillStyle = rgba(A.edge, 0.55); g.fillRect(x, top, 2, 1); }
      // a few glints sliding on the water
      for (let i = 0; i < 14; i++) {
        const gx = ((i * 97 + tq * 12 * (1 + (i % 3))) % FW), gy = top + 4 + (i * 13) % Math.max(1, h - 6);
        g.fillStyle = rgba(A.edge, 0.25); g.fillRect(Math.round(gx), Math.round(gy), 3 + (i % 3) * 2, 1);
      }
    }
  }
  // --- motes drifting in the light
  for (let i = 0; i < 40; i++) {
    const px = ((h2(i, 1) * FW * 1.5 - cam.x * RS * (0.3 + h2(i, 2) * 0.7) + Math.sin(tq * 0.5 + i) * 10) % FW + FW) % FW;
    const py = ((h2(i, 3) * FH + tq * (3 + h2(i, 4) * 6) - cam.y * RS * 0.5) % FH + FH) % FH;
    g.fillStyle = rgba(A.mote, 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(tq * 1.3 + i * 2.1)));
    g.fillRect(Math.round(px), Math.round(py), 1, 1);
  }
  // --- low fog at the foot of the view
  const fog = g.createLinearGradient(0, FH * 0.7, 0, FH);
  fog.addColorStop(0, rgba(A.fog, 0)); fog.addColorStop(1, rgba(A.fog, 0.16));
  g.fillStyle = fog; g.fillRect(0, FH * 0.7, FW, FH * 0.3);
  g.restore();
}
