// Up to six photos. One is on the stage at a time and drifts a little; drag to
// look around in it.
const VIEW = 1568;

export async function openPhoto(file) {
  let b; try { b = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return null; }
  if (Math.min(b.width, b.height) < 120) return null;
  // Drawing it again also drops everything hidden in the file, such as where it was taken.
  const k = Math.min(1, VIEW / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close?.();
  return { width: c.width, height: c.height, image: c };
}

export class Photos {
  constructor(views) { this.views = views; this.now = 0; this.t = 0; this.px = 0.5; this.py = 0.6; this.held = false; }
  get many() { return this.views.length; }
  go(n) { this.now = (n + this.many) % this.many; this.t = 0; this.px = 0.5; this.py = 0.6; this.held = false; }
  tick(dt) { if (!this.held) { this.t += dt; this.px = 0.5 - 0.5 * Math.cos(Math.min(this.t / 9, 1) * Math.PI * 2 + Math.PI / 2) ; } }
  drag(dx, dy) { this.held = true; const m = (v) => Math.max(0, Math.min(1, v)); if (this.over?.x > 1) this.px = m(this.px - dx / this.over.x); if (this.over?.y > 1) this.py = m(this.py - dy / this.over.y); }
  let() {}
  face(box, view) { if (view !== this.now) this.go(view); this.held = true; const v = this.views[view], m = (n) => Math.max(0, Math.min(1, n)); this.px = m((box[0] + box[2]) / 2 / v.width); this.py = m((box[1] + box[3]) / 2 / v.height); }
  paint(g, { w, h }) {
    const v = this.views[this.now], s = Math.max(w / v.width, h / v.height) * 1.04; this.s = s;
    this.over = { x: v.width * s - w, y: v.height * s - h }; this.x = -this.over.x * this.px; this.y = -this.over.y * this.py;
    g.drawImage(v.image, this.x, this.y, v.width * s, v.height * s);
  }
  spot(t) { if (t.view !== this.now) return null; const [a, b, c, d] = t.box, { s } = this; return { x: this.x + (a + c) / 2 * s, y: this.y + (b + d) / 2 * s, w: (c - a) * s, h: (d - b) * s }; }
  side(t) { return Math.sign(t.view - this.now); }
  stop() {}
}
