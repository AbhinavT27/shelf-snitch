// Keeps labels on things while the camera moves.
//
// A "view" is one of the pictures that was sent off to be judged. Every label
// has a spot in one view. For each new camera frame the tracker works out
// which view the camera is looking at and how that view lies in the frame, so
// it can say where every spot is now.
import { STILL, join, move, movement, nudge, pairUp, undo } from './match.js';

/** How much of the frame a view covers, from 0 to 1, when H lays the view over the frame. */
export function cover(H, w, h) {
  const back = undo(H); let inside = 0;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) {
    const x = (i + 0.5) * w / 8, y = (j + 0.5) * h / 5, d = back[6] * x + back[7] * y + back[8], [u, v] = move(back, x, y);
    if (d > 0 && u >= 0 && v >= 0 && u <= w && v <= h) inside++;
  }
  return inside / 40;
}

export class Tracker {
  /** views: what find() gave for each view, in order. */
  constructor(views = []) {
    this.views = []; this.links = []; // links[a][b] takes a spot in view a to view b
    this.reset(); views.forEach((v) => this.add(v));
  }

  reset() { this.pose = null; this.main = -1; this.last = null; this.step = STILL; this.pairs = null; this.coasting = 0; this.turn = 0; this.spots = new Map(); }

  add(view) {
    const n = this.views.push(view) - 1; this.links.push([]); this.links[n][n] = STILL;
    for (let k = 0; k < n; k++) {
      const old = this.views[k], H = movement(view, old, pairUp(view, old), { least: 22 })?.H ?? (view.from?.view === old ? undo(view.from.H) : null);
      if (H) { this.links[n][k] = H; this.links[k][n] = undo(H); this.links[n][k].direct = this.links[k][n].direct = true; }
    }
    return n;
  }

  /** From view a to view b, through other views if they do not overlap. */
  link(a, b) {
    if (this.links[a][b]) return this.links[a][b];
    const from = new Map([[a, STILL]]), line = [a];
    while (line.length) {
      const at = line.shift();
      for (let k = 0; k < this.views.length; k++) if (this.links[at][k]?.direct && !from.has(k)) { from.set(k, join(this.links[at][k], from.get(at))); if (k === b) return from.get(k); line.push(k); }
    }
    return null;
  }

  /** How far the camera is tilted, to pass to find() for the next frame. */
  get tilt() { return this.pose ? Math.atan2(this.pose[3], this.pose[0]) : 0; }

  /** Takes the next frame. Returns true while it knows where the camera is looking. */
  frame(f) {
    const { last } = this; let step = null;
    if (last) step = movement(last, f, pairUp(last, f, { guess: this.step, near: 34 }), { slack: 2.2, tries: 120, least: 12 }) ?? movement(last, f, pairUp(last, f), { slack: 2.5, tries: 160 });
    this.last = f; this.step = step?.H ?? STILL; this.moved = step ? Math.hypot(...move(step.H, f.w / 2, f.h / 2).map((v, i) => v - [f.w, f.h][i] / 2)) : last ? 999 : 0;
    this.pairs = null;
    let found = null;
    if (this.pose && step) {
      const ahead = join(step.H, this.pose);
      // the view that covers most of what the camera sees now
      let main = this.main, most = cover(ahead, f.w, f.h) + 0.08, guess = ahead;
      for (let k = 0; k < this.views.length; k++) {
        const l = this.links[k][this.main]; if (k === this.main || !l?.direct) continue;
        const g = join(ahead, l), c = cover(g, f.w, f.h); if (c > most) { most = c; main = k; guess = g; }
      }
      found = this.look(main, f, guess);
      if (!found && main !== this.main) found = this.look(this.main, f, ahead);
      if (!found && this.coasting++ < 40) { this.pose = ahead; return true; }
    }
    // Lost, or the quick look failed: compare with a few whole views per frame.
    const fresh = !found;
    for (let k = 0; !found && k < Math.min(3, this.views.length); k++) found = this.look(k === 0 && this.main >= 0 ? this.main : this.turn++ % this.views.length, f);
    if (!found) { this.pose = null; this.spots.clear(); return false; }
    if (fresh) this.spots.clear();
    this.main = found.view; this.pose = found.H; this.pairs = found.pairs; this.coasting = 0;
    return true;
  }

  look(view, f, guess = null) {
    const v = this.views[view], pairs = pairUp(v, f, guess ? { guess, near: 26 } : {});
    const m = movement(v, f, pairs, { least: guess ? 14 : 20 });
    return m && { view, H: m.H, pairs };
  }

  /** Where a spot of a view is in the newest frame, or null. `id` keeps its movement smooth. */
  where(id, view, x, y) {
    if (!this.pose) return null;
    const l = this.link(view, this.main); if (!l) return null;
    const H = join(this.pose, l), d = H[6] * x + H[7] * y + H[8]; if (d <= 0.05) return null;
    let [X, Y] = move(H, x, y);
    if (view === this.main && this.pairs) { const [a, b] = nudge(this.views[view], this.last, this.pairs, H, x, y); X += a; Y += b; }
    // Carry the old spot along with the camera, then lean towards the new
    // measurement. That removes the shiver without falling behind.
    const old = this.spots.get(id);
    if (old) { const [a, b] = move(this.step, ...old); if (Math.hypot(X - a, Y - b) < 14) { X = a + (X - a) * 0.3; Y = b + (Y - b) * 0.3; } }
    this.spots.set(id, [X, Y]);
    return [X, Y];
  }
}

export const MOST_VIEWS = 6;

/** Decides, while you pan, which frames are worth keeping as views. */
export class Scout {
  constructor(most = MOST_VIEWS) { this.most = most; this.tracker = new Tracker(); this.recent = []; this.wait = 0; }
  get full() { return this.tracker.views.length >= this.most; }

  /**
   * Takes one frame. Gives { take, hint }: `take` when this frame should be
   * kept, `hint` when something stops a good picture: 'dark', 'fast' or 'plain'.
   */
  offer(f, sharp, light) {
    const t = this.tracker, known = t.frame(f);
    this.recent.push(sharp); if (this.recent.length > 10) this.recent.shift();
    const best = Math.max(...this.recent); // how sharp this part of the room gets
    let covered = 0;
    if (known) for (let k = 0; k < t.views.length; k++) { const l = t.link(k, t.main); if (l) covered = Math.max(covered, cover(join(t.pose, l), f.w, f.h)); }
    this.covered = covered;
    if (this.full) return { take: false, hint: null };
    if (light < 28) return { take: false, hint: 'dark' };
    if (f.n < 60) return { take: false, hint: 'plain' };
    const tall = f.h > f.w, fresh = covered < (tall ? 0.42 : 0.52); // a tall picture sees less of the room, so it needs bigger steps
    if (!fresh) { this.wait = 0; return { take: false, hint: t.moved > 26 && t.moved < 900 ? 'fast' : null }; }
    this.wait++;
    const calm = t.moved < 14, crisp = sharp > best * 0.8, late = covered < (tall ? 0.28 : 0.34);
    if ((calm && crisp) || (late && t.moved < 24 && sharp > best * 0.55) || this.wait > 45) { this.keep(f); return { take: true, hint: null }; }
    return { take: false, hint: this.wait > 8 ? 'fast' : null };
  }

  /** Keeps the frame that was just tracked. It remembers how it was reached, for when it hardly overlaps the last view. */
  keep(f) {
    const t = this.tracker; if (t.pose && t.main >= 0) f.from = { view: t.views[t.main], H: t.pose };
    t.main = t.add(f); t.pose = STILL; t.pairs = null; this.wait = 0;
  }
}
