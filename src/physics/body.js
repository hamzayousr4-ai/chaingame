// A simple dynamic box: centre position, half-size, velocity and mass.
// Mass matters: chain tension and yanks are split by inverse mass, which is
// what makes light enemies fly to you and heavy ones drag you to them.

export class Body {
  constructor(x, y, w, h, mass) {
    this.x = x; this.y = y;
    this.hw = w / 2; this.hh = h / 2;
    this.vx = 0; this.vy = 0;
    this.setMass(mass);
    this.onGround = false;
    this.selfBox = null; // set when this body is also a solid (crates)
  }
  setMass(m) {
    this.mass = m;
    this.invMass = m === Infinity ? 0 : 1 / m;
  }
  get left() { return this.x - this.hw; }
  get top() { return this.y - this.hh; }
  box() { return { x: this.x - this.hw, y: this.y - this.hh, w: this.hw * 2, h: this.hh * 2 }; }
  speed() { return Math.hypot(this.vx, this.vy); }
}
