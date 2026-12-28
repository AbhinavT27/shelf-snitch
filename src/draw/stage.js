// The big picture: the room, with labels stuck to it. Everything is drawn on
// one canvas, so what you see is exactly what a recording or a saved picture
// gets.
import { strips } from '../answer.js';
import { byGuilt, tape, tapeWidth, wobble } from './tape.js';

const PER_LETTER = 0.034; // seconds to punch one letter
const ease = (t) => 1 - (1 - t) ** 3;

/** What a label is made of: black strips for the thing, coloured ones for the punchline. */
export function layout(t, h) {
  const rows = [...strips(t.thing, 18).map((text) => ({ text, colour: 'black' })), ...strips(t.tape, 18).map((text) => ({ text, colour: byGuilt(t.guilt) }))];
  let y = 0, from = 0;
  for (const [i, r] of rows.entries()) { r.w = tapeWidth(r.text, h); r.x = (i ? 0.1 + wobble(r.text.length + i) * 0.5 : 0) * h; r.y = y; r.from = from; from += r.text.length; y += h * (rows[i + 1]?.colour !== r.colour ? 1.06 : 0.98); }
  const named = rows.filter((r) => r.colour === 'black').length;
  return { rows, letters: from, named, namedLetters: rows[named]?.from ?? from, w: Math.max(...rows.map((r) => r.x + r.w)), h: y, headW: Math.max(...rows.slice(0, named).map((r) => r.w)), headH: rows[named]?.y ?? y };
}

/** Draws the first `shown` letters of a label with its top left corner at 0, 0. */
export function drawLabel(g, l, h, shown = Infinity) {
  for (const r of l.rows) {
    const n = Math.min(r.text.length, shown - r.from); if (n <= 0) break;
    const strip = tape(r.text, r.colour, h * (g.scaleUp ?? 1)), part = n >= r.text.length ? 1 : (0.42 + n * 0.6) * h / r.w;
    g.save(); g.shadowColor = 'rgb(0 0 0 / .45)'; g.shadowBlur = h * 0.28 * (g.scaleUp ?? 1); g.shadowOffsetY = h * 0.1 * (g.scaleUp ?? 1);
    g.drawImage(strip, 0, 0, strip.width * part, strip.height, r.x, r.y, r.w * part, h); g.restore();
  }
}

export class Stage {
  /** `fixed` is { w, h, k } for a picture that is not on the page. */
  constructor(canvas, fixed) { this.canvas = canvas; this.fixed = fixed; this.g = canvas.getContext('2d'); this.labels = new Map(); this.onLetter = () => {}; this.tilt = 0; this.resize(); }

  resize() {
    const k = this.fixed?.k ?? Math.min(2, window.devicePixelRatio || 1), b = this.fixed ? { width: this.fixed.w, height: this.fixed.h } : this.canvas.getBoundingClientRect();
    this.w = Math.max(1, b.width); this.h = Math.max(1, b.height); this.k = k;
    this.canvas.width = Math.round(this.w * k); this.canvas.height = Math.round(this.h * k);
    this.size = Math.round(Math.max(23, Math.min(36, this.w * 0.0265))); // height of one strip
  }

  /** things: tidied things, in order. Labels already up stay up. */
  use(things) { this.things = things; for (const id of [...this.labels.keys()]) if (id >= things.length) this.labels.delete(id); }
  clear() { this.things = []; this.labels.clear(); }

  /** How a picture of w by h fills the stage, edge to edge. */
  fill(w, h) { const s = Math.max(this.w / w, this.h / h); return { s, x: (this.w - w * s) / 2, y: (this.h - h * s) / 2 }; }

  /**
   * One frame. `spots` gives, for each thing that is known, where it is on the
   * stage: { x, y, w, h } around its middle, or null. `free` is where labels
   * may go, `taken` are boxes inside it that something else covers, and `eye`
   * is the spot people look at: labels near it print their punchline.
   */
  draw(paint, spots, dt, { free = { x: 0, y: 0, w: this.w, h: this.h }, taken = [], eye = [free.x + free.w / 2, free.y + free.h / 2], all = false } = {}) {
    const { g, k, size } = this; g.setTransform(k, 0, 0, k, 0, 0); g.scaleUp = k; paint(g, this);
    const [cx, cy] = eye, up = [];
    this.things?.forEach((t, id) => {
      let l = this.labels.get(id);
      let s = spots[id];
      if (s && s.h > 60) { // only part of a big thing may be in the picture: go by that part
        const a = Math.max(free.y, s.y - s.h / 2), b = Math.min(free.y + free.h, s.y + s.h / 2); if (b > a) s = { ...s, y: (a + b) / 2, h: b - a };
      }
      const hidden = s && taken.some((t) => s.x > t.x - 8 && s.x < t.x + t.w + 8 && s.y > t.y - 8 && s.y < t.y + t.h + 8);
      const seen = s && !hidden && s.x > 12 && s.y > 12 && s.x < this.w - 12 && s.y < this.h - 12;
      if (!l) { if (!seen) return; l = { id, t, made: layout(t, size), size, shown: 0, dx: 0, dy: 0, alpha: 0, open: false, age: 0 }; this.labels.set(id, l); }
      if (l.size !== size) { l.made = layout(t, size); l.size = size; }
      l.alpha += ((seen ? 1 : 0) - l.alpha) * Math.min(1, dt * (seen ? 14 : 7));
      if (s) l.spot = s; l.seen = seen;
      if (!seen) { if (l.alpha < 0.02) { l.open = false; l.shown = 0; l.age = 0; l.dx = l.dy = 0; l.fresh = true; } if (l.alpha < 0.02) return; }
      l.age += dt;
      const far = Math.hypot((l.spot.x - cx) / free.w, (l.spot.y - cy) / free.h);
      l.far = far; if (all || far < 0.34) l.open = true;
      up.push(l);
    });
    // Too many punchlines at once is a mess: the ones furthest out fold up. So
    // do those that would lie on top of one that is nearer. The one that was pressed stays.
    if (!all) {
      const most = Math.max(2, Math.min(5, Math.round(free.w * free.h / 210000))), kept = [], near = (l) => (l.id === this.lit ? -1 : l.far - (l.wasOpen ? 0.06 : 0)), box = (l) => [l.spot.x - l.made.w / 2, l.spot.y + Math.min(l.spot.h * 0.22, 70) - l.made.h * 0.35];
      for (const l of [...up].sort((a, b) => near(a) - near(b))) {
        if (l.id === this.lit) l.open = true; if (!l.open) continue;
        const [x, y] = box(l), clash = kept.some((o) => { const [p, q] = box(o), w = Math.min(x + l.made.w, p + o.made.w) - Math.max(x, p), h = Math.min(y + l.made.h, q + o.made.h) - Math.max(y, q); return w > 0 && h > 0 && w * h > 0.3 * Math.min(l.made.w * l.made.h, o.made.w * o.made.h); });
        if (kept.length >= most || clash) l.open = false; else kept.push(l);
      }
      for (const l of up) l.wasOpen = l.open;
    }
    for (const l of up) {
      const goal = l.open ? l.made.letters : l.made.namedLetters, before = Math.floor(l.shown);
      l.shown = l.shown < goal ? Math.min(goal, l.shown + dt / PER_LETTER) : Math.max(goal, l.shown - dt / PER_LETTER * 3);
      if (Math.floor(l.shown) > before && l.seen) this.onLetter(l.shown >= goal);
      const opened = l.shown > l.made.namedLetters + 0.5;
      l.bw = opened ? l.made.w : l.made.headW; l.bh = opened ? l.made.h : l.made.headH;
    }
    this.settle(up, free, taken, dt);
    for (const l of up.sort((a, b) => (a.id === this.lit) - (b.id === this.lit) || b.far - a.far)) this.stick(l);
    this.up = up;
  }

  /** Pushes labels off each other and back onto the free part of the stage. */
  settle(up, free, taken, dt) {
    const gap = 8;
    for (const l of up) {
      const s = l.spot; // the lower edge of the thing, so the label does not hide it
      l.tx = s.x - l.bw / 2; l.ty = s.y + Math.min(s.h * 0.22, 70) - l.bh * 0.35;
    }
    const order = [...up].sort((a, b) => a.id - b.id);
    for (let n = 0; n < 14; n++) {
      for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) {
        const a = order[i], b = order[j];
        const ox = Math.min(a.tx + a.bw, b.tx + b.bw) - Math.max(a.tx, b.tx) + gap, oy = Math.min(a.ty + a.bh, b.ty + b.bh) - Math.max(a.ty, b.ty) + gap;
        if (ox <= 0 || oy <= 0) continue;
        if (ox < oy * 0.8) { const d = (a.spot.x <= b.spot.x ? -1 : 1) * ox / 2; a.tx += d; b.tx -= d; } else { const d = (a.spot.y <= b.spot.y ? -1 : 1) * oy / 2; a.ty += d; b.ty -= d; }
      }
      for (const l of order) for (const t of taken) {
        const ox = Math.min(l.tx + l.bw, t.x + t.w) - Math.max(l.tx, t.x) + gap, oy = Math.min(l.ty + l.bh, t.y + t.h) - Math.max(l.ty, t.y) + gap;
        if (ox <= 0 || oy <= 0) continue;
        // out by the shortest way that still ends up on the stage
        const right = l.spot.x >= t.x + t.w / 2, fits = right ? t.x + t.w + gap + l.bw < free.x + free.w : t.x - gap - l.bw > free.x, up = t.y - gap - l.bh > free.y;
        if (fits && (ox < oy * 2 || !up)) l.tx = right ? t.x + t.w + gap : t.x - gap - l.bw; else if (up) l.ty = t.y - gap - l.bh;
      }
      for (const l of order) { if (!l.seen) continue; l.tx = Math.max(free.x + 6, Math.min(free.x + free.w - l.bw - 6, l.tx)); l.ty = Math.max(free.y + 6, Math.min(free.y + free.h - l.bh - 6, l.ty)); }
    }
    for (const l of up) {
      const dx = l.tx - l.spot.x, dy = l.ty - l.spot.y;
      if (l.fresh !== false) { l.dx = dx; l.dy = dy; l.fresh = false; } else { const e = Math.min(1, dt * 7); l.dx += (dx - l.dx) * e; l.dy += (dy - l.dy) * e; }
      l.x = l.spot.x + l.dx; l.y = l.spot.y + l.dy;
    }
  }

  stick(l) {
    const { g, size } = this, s = l.spot, lean = (wobble(l.id + 1) - 0.5) * 0.1, mx = l.x + l.bw / 2, my = l.y + l.bh / 2;
    g.save(); g.globalAlpha = l.alpha;
    // a string back to the thing when the label had to move away
    const nx = Math.max(l.x, Math.min(l.x + l.bw, s.x)), ny = Math.max(l.y, Math.min(l.y + l.bh, s.y));
    if (Math.hypot(s.x - nx, s.y - ny) > 14) {
      g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.shadowColor = 'rgb(0 0 0 / .6)'; g.shadowBlur = 5 * this.k;
      g.beginPath(); g.moveTo(nx, ny); g.lineTo(s.x, s.y); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(s.x, s.y, 5, 0, 7); g.fill();
      g.shadowBlur = 0;
    }
    const drop = ease(Math.min(1, l.age / 0.16)), z = 1.35 - 0.35 * drop;
    g.translate(mx, my); g.rotate(lean); g.scale(z, z); g.translate(-l.bw / 2, -l.bh / 2);
    drawLabel(g, l.made, size, l.shown);
    if (l.id === this.lit) { g.lineWidth = 3; g.strokeStyle = '#ffd21f'; g.strokeRect(-5, -5, l.bw + 10, l.bh + 10); }
    g.restore();
  }

  /** The label under a point, or null. */
  at(x, y) { for (const l of [...(this.up ?? [])].sort((a, b) => a.far - b.far)) if (l.alpha > 0.5 && x > l.x - 6 && y > l.y - 6 && x < l.x + l.bw + 6 && y < l.y + l.bh + 6) return l.id; return null; }
}
