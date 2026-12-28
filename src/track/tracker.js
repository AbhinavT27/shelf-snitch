// Keeps labels on things while the camera moves.
//
// A "view" is one of the pictures that was sent off to be judged. Every label
// has a spot in one view. For each new camera frame the tracker works out
// which view the camera is looking at and how that view lies in the frame, so
// it can say where every spot is now.
import { STILL, again, around, join, move, movement, nudge, pairUp, undo } from './match.js';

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

  reset() { this.pose = null; this.main = -1; this.last = null; this.step = STILL; this.pairs = null; this.coasting = 0; this.turn = 0; this.spots = new Map(); this.parts = new Map(); this.wish = new Set(); this.side = null; this.count = 0; }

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
    const known = this.follow(f); this.side = null;
    // Labels that lost sight of their thing ask for their own view to be looked for, one view at a time.
    if (known && this.wish.size && this.count++ % 2 === 0) { const k = [...this.wish][this.count % this.wish.size]; if (k !== this.main) this.side = this.look(k, f); }
    this.wish.clear(); return known;
  }

  follow(f) {
    const { last } = this; let step = null, flow = null;
    if (last) {
      step = movement(last, f, flow = pairUp(last, f, { guess: this.step, near: 34 }), { slack: 2.2, tries: 120, least: 12 });
      if (!step) step = movement(last, f, flow = pairUp(last, f), { slack: 2.5, tries: 160 });
    }
    this.before = last; this.flow = step && flow;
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
      if (!found) {
        // Too different from every view by now, for example after walking round
        // a table. Keep counting steps, and look at one whole view per frame.
        this.coasting++; const back = this.coasting > 3 && this.look(this.turn++ % this.views.length, f);
        if (!back) { this.pose = ahead; return true; }
        this.main = back.view; this.pose = back.H; this.pairs = back.pairs; this.coasting = 0; return true;
      }
    }
    // Lost: compare with a few whole views per frame.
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

  /**
   * Where a spot of a view is in the newest frame: [x, y, sure], or null. `id` keeps its
   * movement smooth. One movement for the whole picture is only right while
   * the camera turns. Once it walks, near and far things part ways, so every
   * spot also looks for its own surroundings.
   */
  where(id, view, x, y) {
    if (!this.pose) return null;
    let far = null, turn = null; // where the whole picture says it is
    const l = this.side?.view === view ? this.side.H : this.link(view, this.main);
    if (l) {
      const H = l === this.side?.H ? l : join(this.pose, l), d = H[6] * x + H[7] * y + H[8];
      if (d > 0.05) { far = move(H, x, y); const [a, b] = move(H, x + 4, y), [c, e] = move(H, x, y + 4); turn = [(a - far[0]) / 4, (c - far[0]) / 4, (b - far[1]) / 4, (e - far[1]) / 4]; }
    }
    const old = this.spots.get(id); let own = null; // where it was, carried along with what is next to it
    if (old) { const [a, b] = move(this.step, old.x, old.y), [c, d] = this.flow ? nudge(this.before, this.last, this.flow, this.step, old.x, old.y) : [0, 0]; own = [a + c, b + d]; }
    let part = this.parts.get(id); if (!part) { part = around(this.views[view], x, y, 52); this.parts.set(id, part); }
    const shape = turn && Math.abs(turn[0] * turn[3] - turn[1] * turn[2]) > 0.15 && Math.hypot(...turn) < 4 ? turn : old?.turn ?? [1, 0, 0, 1];
    const f = this.last, near = (at) => at && at[0] > -40 && at[1] > -40 && at[0] < f.w + 40 && at[1] < f.h + 40;
    let seen = null;
    for (const [at, reach, trust] of [[own, 18, 1.25], [far, own ? 24 : 34, 1]]) {
      if (!near(at) || (at === far && own && Math.hypot(own[0] - far[0], own[1] - far[1]) < 8)) continue;
      const s = again(part, f, at[0], at[1], shape, reach); if (s && (!seen || s.w * trust > seen.w * seen.trust)) seen = { ...s, trust };
    }
    // Seen from the side a thing no longer looks like its picture. So each spot
    // also remembers how it looked a moment ago, and renews that now and then.
    let { now = null, age = 0 } = old ?? {}; let kept = null;
    if (!seen && now && near(own)) kept = again(now, f, own[0], own[1], [1, 0, 0, 1], 16);
    const hit = seen ?? kept; let at, since = hit ? 0 : (old?.since ?? 999) + 1;
    if (hit) at = own && Math.hypot(hit.x - own[0], hit.y - own[1]) < 14 ? [own[0] + (hit.x - own[0]) * (seen ? 0.35 : 0.6), own[1] + (hit.y - own[1]) * (seen ? 0.35 : 0.6)] : [hit.x, hit.y]; else at = own && since < 60 ? own : far;
    if (!at) { this.wish.add(view); this.spots.delete(id); return null; }
    if (hit && (!now || ++age > 12)) { now = around(f, at[0], at[1], 44); age = 0; }
    const sure = since < 20 || (view === this.main && this.coasting < 5); if (!seen) this.wish.add(view);
    this.spots.set(id, { x: at[0], y: at[1], since, turn: shape, now, age }); return [at[0], at[1], sure];
  }
}

export const MOST_VIEWS = 6;

/** Decides, while you pan, which frames are worth keeping as views. */
export class Scout {
  constructor(most = MOST_VIEWS) { this.most = most; this.tracker = new Tracker(); this.recent = []; this.wait = 0; this.rest = 99; }
  get full() { return this.tracker.views.length >= this.most; }

  /**
   * Takes one frame. Gives { take, hint }: `take` when this frame should be
   * kept, `hint` when something stops a good picture: 'dark', 'fast' or 'plain'.
   */
  offer(f, sharp, light) {
    const t = this.tracker, known = t.frame(f);
    this.rest++; this.recent.push(sharp); if (this.recent.length > 10) this.recent.shift();
    const best = Math.max(...this.recent); // how sharp this part of the room gets
    let covered = 0;
    if (known) for (let k = 0; k < t.views.length; k++) { const l = t.link(k, t.main); if (l) covered = Math.max(covered, cover(join(t.pose, l), f.w, f.h)); }
    this.covered = covered;
    if (this.full) return { take: false, hint: null };
    if (light < 28) return { take: false, hint: 'dark' };
    if (f.n < 60) return { take: false, hint: 'plain' };
    const tall = f.h > f.w, strange = known && t.coasting > 20, fresh = strange || covered < (tall ? 0.42 : 0.52); // a tall picture sees less of the room, so it needs bigger steps
    if (!fresh) { this.wait = 0; return { take: false, hint: t.moved > 26 && t.moved < 900 ? 'fast' : null }; }
    this.wait++; if (this.rest < 12) return { take: false, hint: null }; // never two of the same spot in a row
    const calm = t.moved < 14, crisp = sharp > best * 0.8, late = covered < (tall ? 0.28 : 0.34);
    if ((calm && crisp) || ((late || strange) && t.moved < 24 && sharp > best * 0.55) || this.wait > 45) { this.keep(f); return { take: true, hint: null }; }
    return { take: false, hint: this.wait > 8 ? 'fast' : null };
  }

  /** Keeps the frame that was just tracked. It remembers how it was reached, for when it hardly overlaps the last view. */
  keep(f) {
    const t = this.tracker; if (t.pose && t.main >= 0) f.from = { view: t.views[t.main], H: t.pose };
    t.main = t.add(f); t.pose = STILL; t.pairs = null; this.wait = 0; this.rest = 0;
  }
}
