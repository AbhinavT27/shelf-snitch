// The sample room: one very wide photo, with a pretend camera turning in it.

export class Room {
  constructor(image, { lens }) { this.image = image; this.lens = lens; this.yaw = -0.92; this.dip = 0.13; this.t = 7.6; this.held = false; this.speed = 0; }

  /** The camera drifts to and fro by itself until somebody takes hold of it. */
  tick(dt) {
    if (this.held) { this.yaw += this.speed * dt; this.speed *= Math.exp(-dt * 3.2); return; }
    this.t += dt; const u = this.t / 26, turn = (1 - Math.cos(u * 2 * Math.PI)) / 2;
    this.yaw = -0.92 + turn * 1.86; this.dip = 0.13 + 0.015 * Math.sin(this.t * 0.7);
  }
  drag(dx, dy) { this.held = true; this.yaw -= dx / this.f; this.dip -= dy / this.f; this.speed = 0; }
  let(vx) { this.speed = Math.max(-2, Math.min(2, -vx / this.f)); }
  /** Turns towards one thing. */
  face(box) { this.held = true; this.speed = 0; this.aim = ((box[0] + box[2]) / 2 - this.image.width / 2) / this.lens; }

  /** Paints what the camera sees, column by column, so that straight things look straight again. */
  paint(g, { w, h }, free) {
    const { image, lens } = this, tall = image.height / lens;
    // zoom so that the photo always reaches the top and the bottom
    this.f = Math.max(w / 2 / Math.tan(0.62), h / tall * 1.12);
    const half = Math.atan(w / 2 / this.f), most = image.width / 2 / lens - half - 0.01, slack = Math.max(0, tall / 2 - h / 2 / this.f - 0.005);
    if (this.aim !== undefined) { this.yaw += (this.aim - this.yaw) * 0.12; if (Math.abs(this.aim - this.yaw) < 0.004) this.aim = undefined; }
    this.yaw = Math.max(-most, Math.min(most, this.yaw)); this.dip = Math.max(-slack, Math.min(slack, this.dip));
    // nothing else covers `free`, so that is where the camera looks
    this.cx = w / 2; this.cy = h / 2 - this.dip * this.f;
    const step = Math.max(1.5, w / 480);
    for (let x = 0; x < w; x += step) {
      const a = Math.atan((x + step / 2 - this.cx) / this.f), b = Math.atan((x - this.cx) / this.f), c = Math.atan((x + step - this.cx) / this.f);
      const u = image.width / 2 + lens * (this.yaw + b), du = lens * (c - b), k = this.f / lens / Math.cos(a), H = image.height * k;
      g.drawImage(image, u, 0, du, image.height, x, this.cy - H / 2, step + 0.6, H);
    }
  }

  /** Where a thing is on the stage now. */
  spot({ box }) {
    const a = ((box[0] + box[2]) / 2 - this.image.width / 2) / this.lens - this.yaw; if (Math.abs(a) > 1.3) return null;
    const k = this.f / this.lens / Math.cos(a), x = this.cx + this.f * Math.tan(a);
    return { x, y: this.cy + ((box[1] + box[3]) / 2 - this.image.height / 2) * k, w: (box[2] - box[0]) * k, h: (box[3] - box[1]) * k };
  }
  /** -1 when it is off to the left, 1 when it is off to the right. */
  side({ box }) { return Math.sign(((box[0] + box[2]) / 2 - this.image.width / 2) / this.lens - this.yaw); }
  stop() {}
}
